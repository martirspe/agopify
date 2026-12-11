import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OrderChannel, OrderStatus, Prisma, ProductKind } from '@prisma/client';
import { CheckoutService } from '../checkout/checkout.service';
import { OrderEmailService } from '../checkout/order-email.service';
import { InboxEventsService } from '../conversations/inbox-events.service';
import { PrismaService } from '../prisma/prisma.service';
import { MANUAL_REVIEW_STATE } from '../payments/dto/manual-payment.dto';
import { PaymentsService } from '../payments/payments.service';
import { OrderNotificationsService } from './order-notifications.service';
import { releaseOrder, settlePaidOrder } from './settlement';
import { fulfillmentSnapshot, readFulfillment } from './digital-access';
import {
  CreateOrderDto,
  CreatePaymentLinkDto,
  ReconcileOrderDto,
  UpdateOrderStatusDto,
} from './dto/orders.dto';

const ORDER_INCLUDE = {
  items: { include: { product: { select: { kind: true } } } },
  payments: {
    orderBy: { createdAt: 'desc' as const },
  },
  conversation: {
    select: {
      id: true,
      contactName: true,
      contactPhone: true,
      channel: { select: { type: true, displayName: true } },
    },
  },
} satisfies Prisma.OrderInclude;

/** True when no line is a physical product (services and digital products), so nothing is shipped. */
export const isNothingToShip = (
  items: Array<{ product: { kind: ProductKind } | null; fulfillment?: unknown }>,
) =>
  items.length > 0 &&
  items.every(
    (item) => ['SERVICE', 'DIGITAL'].includes(readFulfillment(item.fulfillment)?.kind ?? item.product?.kind ?? ''),
  );

/** Delivery already priced on the server from the tenant's shipping settings (never from client input). */
export type OrderShipping = { cents: number; delivery: Prisma.InputJsonObject };

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentsService: PaymentsService,
    private readonly checkout: CheckoutService,
    private readonly email: OrderEmailService,
    private readonly inboxEvents: InboxEventsService,
    private readonly notifications: OrderNotificationsService,
  ) {}

  async list(
    tenantId: string,
    filters: {
      status?: OrderStatus;
      tab?: 'new' | 'all';
      q?: string;
      scope?: 'orders' | 'drafts' | 'abandoned';
      hideArchived?: boolean;
    },
  ) {
    const where: Prisma.OrderWhereInput = { tenantId };
    if (filters.hideArchived) where.archivedAt = null;

    if (filters.scope === 'drafts') {
      where.status = 'DRAFT';
    } else if (filters.scope === 'abandoned') {
      where.channel = 'WEB';
      where.status = 'CANCELLED';
      where.paymentState = 'expired';
    } else if (filters.tab === 'new') {
      where.status = { in: filters.scope === 'orders' ? this.newOrderStatuses : ['DRAFT', ...this.newOrderStatuses] };
    } else if (filters.status) {
      where.status = filters.status;
    }
    if (filters.scope === 'orders') where.NOT = { status: 'DRAFT' };

    if (filters.q) {
      const orderCode = filters.q.trim().replace(/^#/, '');
      where.OR = [
        ...(orderCode ? [{ code: { contains: orderCode } }] : []),
        { customerName: { contains: filters.q, mode: 'insensitive' } },
        { customerPhone: { contains: filters.q, mode: 'insensitive' } },
        { id: { contains: filters.q, mode: 'insensitive' } },
      ];
    }

    return this.prisma.order.findMany({
      where,
      include: ORDER_INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  private readonly newOrderStatuses: OrderStatus[] = ['PENDING_PAYMENT', 'PAID'];

  async countNew(tenantId: string) {
    const count = await this.prisma.order.count({
      where: { tenantId, archivedAt: null, status: { in: this.newOrderStatuses } },
    });
    return { count };
  }

  async setArchived(tenantId: string, orderId: string, archived: boolean) {
    await this.prisma.order.updateMany({
      where: { id: orderId, tenantId, archivedAt: archived ? null : { not: null } },
      data: { archivedAt: archived ? new Date() : null },
    });
    return this.getById(tenantId, orderId);
  }

  async setInternalNote(tenantId: string, orderId: string, text: string) {
    const note = { text: text.trim() };
    try {
      const updated = await this.prisma.order.update({
        where: { id: orderId, tenantId },
        data: { internalNote: { upsert: { create: note, update: note } } },
        select: { internalNote: { select: { text: true } } },
      });
      return { text: updated.internalNote?.text ?? '' };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        throw new NotFoundException('Pedido no encontrado.');
      }
      throw error;
    }
  }

  async getById(tenantId: string, orderId: string, includeInternalNote = false) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId },
      include: includeInternalNote ? { ...ORDER_INCLUDE, internalNote: { select: { text: true } } } : ORDER_INCLUDE,
    });
    if (!order) {
      throw new NotFoundException('Pedido no encontrado.');
    }
    return order;
  }

  /**
   * Backend-owned chat/console order create. Optional `idempotency` reuses
   * Order.checkoutKey + requestHash (same pattern as web checkout) so retries
   * and concurrent sales-engine turns never double-charge the same draft.
   */
  async create(
    tenantId: string,
    dto: CreateOrderDto,
    shipping?: OrderShipping,
    idempotency?: { checkoutKey: string; requestHash: string },
  ) {
    if (dto.conversationId) {
      const conversation = await this.prisma.conversation.findFirst({
        where: { id: dto.conversationId, tenantId },
      });
      if (!conversation) {
        throw new NotFoundException('Conversación no encontrada.');
      }
    }

    if (idempotency) {
      const replay = await this.findChatReplay(
        tenantId,
        idempotency.checkoutKey,
        idempotency.requestHash,
      );
      if (replay) {
        if (dto.createPaymentLink && !replay.payments[0]?.checkoutUrl) {
          return this.createPaymentLink(tenantId, replay.id, {
            sendLinkToChat: dto.sendLinkToChat ?? Boolean(dto.conversationId),
          });
        }
        return replay;
      }
    }

    const fulfillment = new Map<string, Prisma.InputJsonObject>();
    for (const item of dto.items) {
      if (item.customItem && (item.productId || item.variantId || (!item.customItem.physical && item.customItem.weightGrams != null))) {
        throw new BadRequestException('Los datos del artículo personalizado no coinciden con la línea del pedido.');
      }
      if (item.productId) {
        const product = await this.prisma.product.findFirst({
          where: { id: item.productId, tenantId },
        });
        if (!product) {
          throw new BadRequestException(
            'Algún producto del pedido ya no existe.',
          );
        }
        if (product.kind === 'DIGITAL' && !product.digitalAccessUrl) {
          throw new BadRequestException('Este producto digital aún no tiene su acceso disponible.');
        }
        fulfillment.set(product.id, fulfillmentSnapshot(product));
      }
    }

    const tenant = await this.prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
    });

    const currency = dto.currency ?? tenant.currency;
    const items = dto.items.map((item) => ({
      productId: item.productId,
      fulfillment: item.customItem ? {
        customItem: {
          taxable: item.customItem.taxable,
          physical: item.customItem.physical,
          ...(item.customItem.weightGrams != null ? { weightGrams: item.customItem.weightGrams } : {}),
        },
      } : item.productId ? fulfillment.get(item.productId) : undefined,
      variantId: item.variantId,
      title: item.title,
      quantity: item.quantity,
      unitCents: item.unitCents,
      totalCents: item.quantity * item.unitCents,
    }));
    const subtotalCents = items.reduce((sum, item) => sum + item.totalCents, 0);
    const shippingCents = shipping?.cents ?? 0;
    const totalCents = subtotalCents + shippingCents;

    let customerName = dto.customerName;
    let customerPhone = dto.customerPhone;
    let channel: OrderChannel = 'MANUAL';
    if (dto.conversationId) {
      const conversation = await this.prisma.conversation.findFirst({
        where: { id: dto.conversationId, tenantId },
        include: { channel: { select: { type: true } } },
      });
      customerName = customerName ?? conversation?.contactName ?? undefined;
      customerPhone = customerPhone ?? conversation?.contactPhone ?? undefined;
      channel = conversation?.channel.type ?? 'MANUAL';
    }

    let order;
    try {
      order = await this.prisma.order.create({
        data: {
          tenantId,
          conversationId: dto.conversationId,
          status: 'DRAFT',
          channel,
          currency,
          subtotalCents,
          shippingCents,
          totalCents,
          ...(shipping ? { delivery: shipping.delivery } : {}),
          ...(idempotency
            ? {
                checkoutKey: idempotency.checkoutKey,
                requestHash: idempotency.requestHash,
              }
            : {}),
          customerName,
          customerPhone,
          items: { create: items },
        },
        include: ORDER_INCLUDE,
      });
    } catch (error) {
      if (
        idempotency &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const replay = await this.findChatReplay(
          tenantId,
          idempotency.checkoutKey,
          idempotency.requestHash,
        );
        if (replay) {
          if (dto.createPaymentLink && !replay.payments[0]?.checkoutUrl) {
            return this.createPaymentLink(tenantId, replay.id, {
              sendLinkToChat: dto.sendLinkToChat ?? Boolean(dto.conversationId),
            });
          }
          return replay;
        }
      }
      throw error;
    }

    if (dto.conversationId) {
      await this.prisma.message.create({
        data: {
          conversationId: dto.conversationId,
          direction: 'OUTBOUND',
          authorType: 'SYSTEM',
          body: `Pedido creado · ${items.length} ítem(s) · ${(totalCents / 100).toFixed(2)} ${currency}`,
        },
      });
      this.inboxEvents.publish(tenantId, dto.conversationId);
    }

    if (dto.createPaymentLink) {
      return this.createPaymentLink(tenantId, order.id, {
        sendLinkToChat: dto.sendLinkToChat ?? Boolean(dto.conversationId),
      });
    }

    return order;
  }

  private async findChatReplay(
    tenantId: string,
    checkoutKey: string,
    requestHash: string,
  ) {
    const existing = await this.prisma.order.findUnique({
      where: { checkoutKey },
      include: ORDER_INCLUDE,
    });
    if (!existing) return null;
    if (existing.tenantId !== tenantId || existing.requestHash !== requestHash) {
      throw new BadRequestException(
        'Este borrador de pedido ya se registró con otros datos.',
      );
    }
    return existing;
  }

  async createPaymentLink(
    tenantId: string,
    orderId: string,
    dto: CreatePaymentLinkDto = {},
  ) {
    const order = await this.getById(tenantId, orderId);
    const payment = await this.paymentsService.createCommerceCheckout({
      tenantId,
      orderId: order.id,
      title: `Pedido #${order.code} · Agopify`,
      amountCents: order.totalCents,
      currency: order.currency,
    });

    if (dto.sendLinkToChat && order.conversationId && payment.checkoutUrl) {
      await this.prisma.message.create({
        data: {
          conversationId: order.conversationId,
          direction: 'OUTBOUND',
          authorType: 'SYSTEM',
          body: `Link de pago listo (${(order.totalCents / 100).toFixed(2)} ${order.currency}):\n${payment.checkoutUrl}`,
        },
      });
      this.inboxEvents.publish(tenantId, order.conversationId);
    }

    return this.getById(tenantId, orderId);
  }

  async updateStatus(
    tenantId: string,
    orderId: string,
    dto: UpdateOrderStatusDto,
    actor?: { userId: string; membershipRole: string },
  ) {
    const order = await this.getById(tenantId, orderId);
    this.assertTransition(order.status, dto.status);
    const trackingCode = dto.trackingCode?.trim() || null;
    if (order.status === dto.status) {
      if (
        dto.status === 'SHIPPED' &&
        trackingCode &&
        trackingCode !== order.trackingCode
      ) {
        await this.prisma.order.update({
          where: { id: order.id },
          data: { trackingCode },
        });
        return this.getById(tenantId, orderId);
      }
      return order;
    }
    if (dto.status === 'SHIPPED' && isNothingToShip(order.items)) {
      throw new BadRequestException(
        'Este pedido no tiene nada que enviar: márcalo como entregado o realizado.',
      );
    }
    const pickup =
      (order.delivery as { mode?: string } | null)?.mode === 'PICKUP';
    if (
      dto.status === 'SHIPPED' &&
      !pickup &&
      ['WEB', 'TIKTOK_LIVE'].includes(order.channel) &&
      !trackingCode
    ) {
      throw new BadRequestException(
        'Ingresa el código de seguimiento del envío.',
      );
    }

    const paidNow = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} AND "tenantId" = ${tenantId} FOR UPDATE`;
      const fresh = await tx.order.findFirstOrThrow({ where: { id: order.id, tenantId }, include: ORDER_INCLUDE });
      this.assertTransition(fresh.status, dto.status);
      if (fresh.status === dto.status) return false;
      if (fresh.paymentState === MANUAL_REVIEW_STATE) {
        if (!actor || !['OWNER', 'ADMIN'].includes(actor.membershipRole)) {
          throw new ForbiddenException('Solo el dueño o un administrador puede revisar pagos manuales.');
        }
        if (dto.status === 'PAID') {
          if (!fresh.expiresAt || fresh.expiresAt.getTime() <= Date.now() || fresh.stockState !== 'held') {
            throw new ConflictException('Venció la reserva. Coordina con el comprador antes de registrar un nuevo pedido.');
          }
          const payment = fresh.payments.find(({ idempotencyKey }) => idempotencyKey === fresh.paymentKey);
          if (!payment?.externalId || payment.status !== 'PENDING') {
            throw new ConflictException('No se encontró un pago manual pendiente para este pedido.');
          }
          const metadata = payment.rawPayload && typeof payment.rawPayload === 'object' && !Array.isArray(payment.rawPayload)
            ? payment.rawPayload
            : {};
          const operationKey = createHash('sha256')
            .update(JSON.stringify([tenantId, payment.provider, payment.externalId, metadata.destinationId ?? null]))
            .digest('hex');
          await tx.payment.update({
            where: { id: payment.id, tenantId },
            data: {
              status: 'SUCCEEDED',
              idempotencyKey: `manual-confirmed:${operationKey}`,
              rawPayload: { ...metadata, confirmedBy: actor.userId, confirmedAt: new Date().toISOString() },
            },
          });
        } else if (dto.status !== 'CANCELLED') {
          throw new ConflictException('Confirma el abono o cancela el pedido para cerrar la revisión.');
        }
      }
      if (dto.status === 'CANCELLED') {
        await releaseOrder(tx, fresh, 'Cancelado desde la consola');
      } else if (dto.status === 'PAID') {
        return settlePaidOrder(tx, fresh, 'Marcado como pagado en la consola');
      } else {
        const changedAt = new Date();
        await tx.order.update({
          where: { id: order.id, tenantId },
          data: {
            status: dto.status,
            ...(dto.status === 'FULFILLING' ? { preparationStartedAt: changedAt } : {}),
            ...(dto.status === 'SHIPPED' ? { shippedAt: changedAt } : {}),
            ...(dto.status === 'COMPLETED' ? { completedAt: changedAt } : {}),
            ...(dto.status === 'SHIPPED' && trackingCode
              ? { trackingCode }
              : {}),
          },
        });
      }
      return false;
    }).catch((error: unknown) => {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002' && order.paymentState === MANUAL_REVIEW_STATE) {
        throw new ConflictException('Ese número de operación ya se confirmó en otro pedido.');
      }
      throw error;
    });
    if (paidNow && order.channel === 'WEB') await this.email.sendConfirmation(order.id);
    if (order.conversationId) {
      this.inboxEvents.publish(tenantId, order.conversationId, 'conversation');
      if (paidNow)
        await this.notifications.paymentConfirmed(tenantId, order.id);
    }
    if (dto.status === 'SHIPPED' || dto.status === 'COMPLETED') {
      await this.email.sendLogistics(order.id);
    }
    return this.getById(tenantId, orderId);
  }

  reconcile(tenantId: string, orderId: string, dto: ReconcileOrderDto) {
    return this.checkout.reconcile(tenantId, orderId, dto.providerOrderId);
  }

  emailPreview(tenantId: string, orderId: string) {
    return this.email.preview(tenantId, orderId);
  }

  private assertTransition(from: OrderStatus, to: OrderStatus) {
    if (from === to) return;
    const allowed: Record<OrderStatus, OrderStatus[]> = {
      DRAFT: ['PENDING_PAYMENT', 'PAID', 'CANCELLED'],
      PENDING_PAYMENT: ['PAID', 'CANCELLED', 'DRAFT'],
      PAID: ['FULFILLING', 'SHIPPED', 'COMPLETED', 'CANCELLED'],
      FULFILLING: ['SHIPPED', 'COMPLETED', 'CANCELLED'],
      SHIPPED: ['COMPLETED', 'CANCELLED'],
      COMPLETED: [],
      CANCELLED: [],
    };
    if (!allowed[from].includes(to)) {
      throw new BadRequestException(
        `Invalid status transition from ${from} to ${to}`,
      );
    }
  }
}
