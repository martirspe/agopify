import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { OrderChannel, OrderStatus, Prisma, ProductKind } from '@prisma/client';
import { CheckoutService } from '../checkout/checkout.service';
import { CommerceSyncService } from '../commerce-integrations/commerce-sync.service';
import type { CheckoutStockEvidence } from '../commerce-integrations/checkout-origin-stock';
import { OrderEmailService } from '../checkout/order-email.service';
import { InboxEventsService } from '../conversations/inbox-events.service';
import { PrismaService } from '../prisma/prisma.service';
import { MANUAL_REVIEW_STATE } from '../payments/dto/manual-payment.dto';
import { PaymentsService } from '../payments/payments.service';
import { OrderNotificationsService } from './order-notifications.service';
import {
  applyInventoryRefund,
  INVENTORY_REFUND_PENDING_STATE,
  INVENTORY_REVIEW_STATE,
  releaseOrder,
  settlePaidOrder,
} from './settlement';
import { lockStockProducts } from './stock';
import { fulfillmentSnapshot, readFulfillment } from './digital-access';
import { readChatDraftOffer, type ChatDraftEdit, type ChatDraftOffer, type ChatDraftScope } from './chat-draft-edit';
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
const DRAFT_ORIGIN_TIMEOUT_MS = 8_000;
const SYNCHRONIZED_HOLD_MS = 15 * 60_000;

export class SynchronizedOrderStockConflict extends ConflictException {
  constructor() {
    super('La disponibilidad cambió antes de crear el pedido.');
  }
}

// Compare the persisted JSON values independently of the runtime that hydrated them.
function sameDraftOffer(current: ChatDraftOffer, expected: ChatDraftOffer) {
  return isDeepStrictEqual(structuredClone(current), structuredClone(expected));
}

@Injectable()
export class OrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly paymentsService: PaymentsService,
    private readonly checkout: CheckoutService,
    private readonly email: OrderEmailService,
    private readonly inboxEvents: InboxEventsService,
    private readonly notifications: OrderNotificationsService,
    @Optional() private readonly commerceSync?: CommerceSyncService,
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
      include: {
        ...ORDER_INCLUDE,
        ...(includeInternalNote ? { internalNote: { select: { text: true } } } : {}),
        events: {
          where: { refundedCents: { gt: 0 } },
          orderBy: { refundedCents: 'desc' },
          take: 1,
          select: { refundedCents: true },
        },
      },
    });
    if (!order) {
      throw new NotFoundException('Pedido no encontrado.');
    }
    const { events, ...detail } = order;
    return { ...detail, refundedCents: events[0]?.refundedCents ?? 0 };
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
    stockEvidence: CheckoutStockEvidence[] = [],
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

    const createDraft = (tx: Prisma.TransactionClient, draftHoldUntil?: Date) =>
      tx.order.create({
        data: {
          tenantId,
          conversationId: dto.conversationId,
          status: 'DRAFT',
          draftHoldUntil,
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
    let order;
    let created = true;
    try {
      if (stockEvidence.length) {
        const result = await this.prisma.$transaction(
          async (tx) => {
            await lockStockProducts(
              tx,
              tenantId,
              stockEvidence.map(({ selections }) => selections[0].productId),
            );
            if (idempotency) {
              const replay = await this.findChatReplay(
                tenantId,
                idempotency.checkoutKey,
                idempotency.requestHash,
                tx,
              );
              if (replay) return { order: replay, created: false };
            }
            for (const evidence of stockEvidence) {
              if (!(await this.commerceSync?.revalidateCheckoutStock(tx, tenantId, evidence))) {
                throw new SynchronizedOrderStockConflict();
              }
            }
            return {
              order: await createDraft(tx, new Date(Date.now() + SYNCHRONIZED_HOLD_MS)),
              created: true,
            };
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
        );
        order = result.order;
        created = result.created;
      } else {
        order = await createDraft(this.prisma);
      }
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

    if (created && dto.conversationId) {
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

    if (dto.createPaymentLink && (created || !order.payments[0]?.checkoutUrl)) {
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
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const existing = await tx.order.findUnique({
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

  async quoteChatDraftEdit(scope: ChatDraftScope, edit: ChatDraftEdit | null) {
    const signal = AbortSignal.timeout(DRAFT_ORIGIN_TIMEOUT_MS);
    let draft = await readChatDraftOffer(this.prisma, scope, edit);
    if (!draft?.offer.sources?.length) return draft?.offer ?? null;
    let verified = await this.verifyDraftOrigins(scope.tenantId, draft.offer, signal);
    if (verified === 'price_updated' && !signal.aborted) {
      const repriced = await readChatDraftOffer(this.prisma, scope, edit);
      if (!repriced || repriced.offer.revision !== draft.offer.revision ||
          repriced.offer.intervention !== draft.offer.intervention ||
          !isDeepStrictEqual(repriced.offer.sources, draft.offer.sources)) return null;
      draft = repriced;
      verified = await this.verifyDraftOrigins(scope.tenantId, draft.offer, signal);
    }
    if (!verified || verified === 'price_updated' || signal.aborted) return null;
    const current = await readChatDraftOffer(this.prisma, scope, edit);
    return current && isDeepStrictEqual(current.offer, draft.offer) ? current.offer : null;
  }

  private async verifyDraftOrigins(tenantId: string, offer: ChatDraftOffer, signal: AbortSignal) {
    if (!offer.sources?.length) return [];
    const sync = this.commerceSync;
    if (!sync || signal.aborted) return null;
    const results = await Promise.all(offer.sources.map(({ productId, sourceId }) =>
      sync.verifyDraftSelection(tenantId, sourceId, offer.lines
        .filter((line) => line.productId === productId)
        .map(({ variantId, quantity, unitCents }) => ({
          productId, variantId, quantity, unitCents, currency: offer.currency,
        })), signal, offer.orderId)));
    if (signal.aborted || results.some((result) => result === false)) return null;
    if (results.some((result) => result === 'price_updated')) return 'price_updated' as const;
    return results.filter((result) => typeof result === 'object');
  }

  async confirmChatDraftEdit(
    scope: ChatDraftScope, edit: ChatDraftEdit, expected: ChatDraftOffer, expiresAt: number,
    assertOwned?: () => Promise<void>,
  ) {
    const { tenantId, conversationId, orderId } = scope;
    if (!(expiresAt > Date.now())) return false;
    const signal = AbortSignal.timeout(DRAFT_ORIGIN_TIMEOUT_MS);
    const current = await readChatDraftOffer(this.prisma, scope, edit);
    if (!current || !sameDraftOffer(current.offer, expected)) return false;
    const verified = await this.verifyDraftOrigins(tenantId, current.offer, signal);
    if (verified === 'price_updated') return 'price_updated' as const;
    if (!verified) return false;
    if (verified.length) await assertOwned?.();
    try {
      const applied = await this.prisma.$transaction(async (tx) => {
        // Coordinate with operator pause and payment creation at their write boundaries.
        await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId} FOR SHARE`;
        await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} AND "tenantId" = ${tenantId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} AND "tenantId" = ${tenantId} AND "conversationId" = ${conversationId} FOR UPDATE`;
        // Serialize synchronized confirmations before reading the other drafts' holds.
        // Keep provider I/O outside the transaction and acquire products in a stable order.
        await lockStockProducts(tx, tenantId, verified.map(({ selections }) => selections[0].productId));
        const fresh = await readChatDraftOffer(tx, scope, edit, true);
        if (!(expiresAt > Date.now()) || !fresh || !sameDraftOffer(fresh.offer, expected)) return false;
        for (const evidence of verified) {
          if (signal.aborted || !await this.commerceSync?.revalidateCheckoutStock(tx, tenantId, evidence, orderId)) return false;
        }
        if (verified.length && signal.aborted) return false;
        if (!(expiresAt > Date.now())) return false;

        await tx.order.update({
          where: { id: orderId, tenantId, conversationId },
          data: {
            draftHoldUntil: verified.length ? new Date(Date.now() + SYNCHRONIZED_HOLD_MS) : null,
            subtotalCents: fresh.subtotalCents,
            shippingCents: fresh.offer.shippingCents,
            totalCents: fresh.offer.totalCents,
            delivery: fresh.delivery,
            items: {
              update: fresh.items.flatMap(({ itemId, data }) => itemId ? [{ where: { id: itemId }, data }] : []),
              create: fresh.items.flatMap(({ itemId, data }) => itemId ? [] : [data]),
              delete: fresh.removed,
            },
          },
        });
        await tx.message.create({
          data: {
            conversationId, direction: 'OUTBOUND', authorType: 'SYSTEM',
            body: `Cambio confirmado por el comprador en el pedido #${fresh.offer.orderRef} · ${fresh.offer.lines.length} línea(s)`,
            metadata: { orderId, kind: 'order_draft_updated', change: edit.kind },
          },
        });
        return true;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
      if (applied) this.inboxEvents.publish(tenantId, conversationId);
      return applied;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') return false;
      throw error;
    }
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

  async refundUnavailableInventory(
    tenantId: string,
    orderId: string,
    actor: { userId: string; membershipRole: string },
    action: 'request' | 'reconcile' | { expectedRefundedCents: number } = 'request',
  ) {
    if (!['OWNER', 'ADMIN'].includes(actor.membershipRole)) {
      throw new ForbiddenException('Solo el dueño o un administrador puede reembolsar este pedido.');
    }
    const payment = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} AND "tenantId" = ${tenantId} FOR UPDATE`;
      const order = await tx.order.findFirst({ where: { id: orderId, tenantId } });
      if (!order) throw new NotFoundException('Pedido no encontrado.');
      if (!order.draftHoldUntil || order.stockState !== 'none' ||
          !['WHATSAPP', 'INSTAGRAM'].includes(order.channel)) {
        throw new ConflictException('Este pedido no tiene un cobro en revisión de inventario.');
      }
      if (order.status === 'CANCELLED' && order.paymentState === 'refunded') return null;
      if (
        !['DRAFT', 'PENDING_PAYMENT'].includes(order.status) ||
        ![INVENTORY_REVIEW_STATE, INVENTORY_REFUND_PENDING_STATE].includes(order.paymentState ?? '')
      ) {
        throw new ConflictException('Este pedido no tiene un cobro en revisión de inventario.');
      }
      const captured = await tx.payment.findMany({
        where: { tenantId, orderId, flow: 'COMMERCE_CHECKOUT', status: 'SUCCEEDED' },
        take: 2,
      });
      const [charge] = captured;
      if (captured.length !== 1 || !charge?.externalId || charge.amountCents <= 0 ||
          charge.amountCents !== order.totalCents || charge.currency !== order.currency ||
          !['mercadopago', 'mock'].includes(charge.provider)) {
        throw new ConflictException('El cobro requiere conciliación antes de reembolsar.');
      }
      if (order.paymentState === INVENTORY_REVIEW_STATE) {
        if (action !== 'request') throw new ConflictException('El pedido aún no tiene una solicitud de reembolso.');
        const now = new Date();
        await tx.order.update({
          where: { id: orderId, tenantId },
          data: {
            paymentState: INVENTORY_REFUND_PENDING_STATE,
            refundCheckAt: charge.provider === 'mercadopago' ? new Date(now.getTime() + 60_000) : null,
            ...(order.draftHoldUntil > now ? { draftHoldUntil: now } : {}),
          },
        });
        await tx.paymentEvent.create({
          data: {
            orderId, status: INVENTORY_REFUND_PENDING_STATE,
            detail: `${charge.id}:${actor.userId}`,
          },
        });
      }
      const partial = await tx.paymentEvent.findFirst({
        where: { orderId, status: 'partially_refunded' },
        orderBy: { refundedCents: 'desc' },
        select: { refundedCents: true },
      });
      const capturedPayment = { ...charge, externalId: charge.externalId, conversationId: order.conversationId };
      if (typeof action === 'string') {
        return { ...capturedPayment, reconcileOnly: action === 'reconcile' || !!partial, refundedCents: 0 };
      }
      const refundedCents = partial?.refundedCents;
      if (charge.provider !== 'mercadopago' || !refundedCents || refundedCents >= charge.amountCents ||
          refundedCents !== action.expectedRefundedCents) {
        throw new ConflictException('El saldo del reembolso cambió. Consulta el pedido antes de confirmar.');
      }
      const request = await tx.paymentEvent.findFirst({
        where: {
          orderId, status: 'remaining_refund_requested',
          detail: { startsWith: `${charge.id}:${refundedCents}:` },
        },
        select: { id: true },
      });
      if (!request) {
        await tx.paymentEvent.create({
          data: { orderId, status: 'remaining_refund_requested', detail: `${charge.id}:${refundedCents}:${actor.userId}` },
        });
      }
      return { ...capturedPayment, reconcileOnly: false, refundedCents };
    });
    if (!payment) return this.getById(tenantId, orderId);

    if (payment.reconcileOnly) {
      await this.paymentsService.reconcileInventoryRefund(payment);
      return this.getById(tenantId, orderId);
    }
    const refund = await this.paymentsService.refundCapturedPayment(payment, payment.refundedCents);
    if (refund) {
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} AND "tenantId" = ${tenantId} FOR UPDATE`;
        const current = await tx.order.findFirstOrThrow({
          where: { id: orderId, tenantId }, include: { items: true },
        });
        await applyInventoryRefund(tx, current, {
          paymentId: payment.id,
          ...refund,
        });
      });
    }
    if (payment.conversationId) this.inboxEvents.publish(tenantId, payment.conversationId, 'conversation');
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
      if (dto.status === 'PAID' && order.conversationId) {
        await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${order.conversationId} AND "tenantId" = ${tenantId} FOR NO KEY UPDATE`;
      }
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} AND "tenantId" = ${tenantId} FOR UPDATE`;
      const fresh = await tx.order.findFirstOrThrow({ where: { id: order.id, tenantId }, include: ORDER_INCLUDE });
      this.assertTransition(fresh.status, dto.status);
      if (fresh.status === dto.status) return false;
      if (fresh.paymentState === INVENTORY_REFUND_PENDING_STATE ||
          (fresh.paymentState === INVENTORY_REVIEW_STATE && dto.status !== 'PAID')) {
        throw new ConflictException('Resuelve el cobro en revisión desde las acciones del pedido.');
      }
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
