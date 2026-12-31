import {
  BadRequestException, ConflictException, Injectable, Logger, NotFoundException,
  OnModuleDestroy, OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { readSalesState } from '../agent-runtime/sales-state';
import { SalesConversationLock } from '../agent-runtime/sales-lock.service';
import { resolvePlanState } from '../billing/plan-catalog';
import { ChannelMessengerService } from '../channels/channel-messenger.service';
import { asWhatsAppMetadata } from '../channels/whatsapp-metadata';
import { PrismaService } from '../prisma/prisma.service';
import { SchedulePaymentReminderDto } from './dto/payment-reminder.dto';
import { InboxEventsService } from './inbox-events.service';
import { EXTENDED_REMINDER_WINDOW_MS, readReminderConsent, REMINDER_TEXT, WHATSAPP_WINDOW_MS } from './payment-reminder-policy';

const MIN_DELAY_MS = 60_000;
const PROCESSING_TIMEOUT_MS = 120_000;
const RECEIPT_RETENTION_MS = 30 * 24 * 60 * 60_000;

const conversationInclude = {
  channel: true,
  tenant: { select: { suspendedAt: true, planTier: true, planTrial: true, planExpiresAt: true } },
  opportunity: { select: { id: true, tenantId: true } },
} satisfies Prisma.ConversationInclude;

type ReminderConversation = Prisma.ConversationGetPayload<{ include: typeof conversationInclude }>;

@Injectable()
export class PaymentRemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentRemindersService.name);
  private timer?: NodeJS.Timeout;
  private busy = false;
  private stopped = false;
  private nextReceiptCleanupAt = 0;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly locks: SalesConversationLock,
    private readonly messenger: ChannelMessengerService,
    private readonly inboxEvents: InboxEventsService,
  ) {}

  onModuleInit(): void {
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => {
      void this.drain().catch(() => this.logger.warn('Payment reminder worker unavailable'));
    }, 15_000);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
  }

  async list(tenantId: string, conversationId: string) {
    await this.conversation(this.prisma, tenantId, conversationId);
    return this.prisma.paymentReminder.findMany({
      where: { tenantId, conversationId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async schedulingOption(tenantId: string, conversationId: string) {
    const conversation = await this.conversation(this.prisma, tenantId, conversationId);
    const { orderId } = readSalesState(conversation.salesState);
    if (conversation.channel.type !== 'WHATSAPP' || !orderId ||
        conversation.opportunity?.tenantId !== tenantId) return null;
    const scope = { tenantId, conversationId };
    const latest = await this.prisma.message.findFirst({
      where: { conversationId, conversation: { tenantId }, direction: 'INBOUND' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    if (!latest) return null;
    const evidence = await this.evidence(this.prisma, conversation, latest.id);
    const now = new Date();
    if (!evidence || evidence.orderId !== orderId || this.ineligibility(conversation, evidence, now)) return null;
    const [order, recent] = await Promise.all([
      this.pendingOrder(this.prisma, scope, orderId),
      this.recentReminder(this.prisma, scope, orderId, now),
    ]);
    if (!order || recent || evidence.consentAt.getTime() < Math.floor(order.createdAt.getTime() / 1000) * 1000) return null;
    const closesAt = new Date(Math.min(
      evidence.consentAt.getTime() + (evidence.extended ? EXTENDED_REMINDER_WINDOW_MS : WHATSAPP_WINDOW_MS),
      order.expiresAt?.getTime() ?? Infinity,
    ));
    return closesAt.getTime() > now.getTime() + MIN_DELAY_MS
      ? { consentMessageId: latest.id, closesAt, ...(evidence.extended && { templateAfter: new Date(evidence.consentAt.getTime() + WHATSAPP_WINDOW_MS) }) }
      : null;
  }

  async schedule(tenantId: string, conversationId: string, userId: string, dto: SchedulePaymentReminderDto) {
    const scheduledAt = new Date(dto.scheduledAt);
    const result = await this.locks.run(tenantId, conversationId, async () =>
      this.prisma.$transaction(async (tx) => {
        const conversation = await this.conversation(tx, tenantId, conversationId);
        const scope = { tenantId, conversationId };
        const existing = await tx.paymentReminder.findFirst({
          where: { ...scope, consentMessageId: dto.consentMessageId },
        });
        if (existing) {
          if (existing.scheduledAt.getTime() !== scheduledAt.getTime()) {
            throw new ConflictException('Este consentimiento ya se usó para programar un recordatorio.');
          }
          return existing;
        }
        const now = new Date();
        const evidence = await this.evidence(tx, conversation, dto.consentMessageId);
        const state = readSalesState(conversation.salesState);
        const opportunity = conversation.opportunity;
        if (!evidence || !opportunity || opportunity.tenantId !== tenantId || evidence.orderId !== state.orderId) {
          throw new BadRequestException('El comprador debe pedir el recordatorio por WhatsApp en la conversación del pedido.');
        }
        const reason = this.ineligibility(conversation, evidence, now);
        if (reason || !Number.isFinite(scheduledAt.getTime()) ||
            scheduledAt.getTime() < now.getTime() + MIN_DELAY_MS ||
            scheduledAt.getTime() >= evidence.consentAt.getTime() + (evidence.extended ? EXTENDED_REMINDER_WINDOW_MS : WHATSAPP_WINDOW_MS)) {
          throw new BadRequestException('Elige una hora dentro del plazo autorizado por el comprador.');
        }
        const order = await this.pendingOrder(tx, scope, evidence.orderId);
        if (!order || evidence.consentAt.getTime() < Math.floor(order.createdAt.getTime() / 1000) * 1000 ||
            (order.expiresAt && order.expiresAt <= scheduledAt)) {
          throw new BadRequestException('El pedido debe seguir pendiente de pago a la hora del recordatorio.');
        }
        const recent = await this.recentReminder(tx, scope, order.id, now);
        if (recent) throw new ConflictException('Ya existe un recordatorio para este pedido o se programó uno en las últimas 24 horas.');
        return tx.paymentReminder.create({
          data: {
            ...scope, opportunityId: opportunity.id, orderId: order.id,
            consentMessageId: dto.consentMessageId, consentAt: evidence.consentAt,
            scheduledAt, scheduledBy: userId,
          },
        });
      }),
    );
    if (!result) throw new ConflictException('La conversación está en uso. Intenta programar el recordatorio en unos segundos.');
    return result;
  }

  async optOut(tenantId: string, conversationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const conversation = await this.conversation(tx, tenantId, conversationId);
      await tx.conversation.updateMany({
        where: { id: conversationId, tenantId, paymentRemindersOptedOutAt: null },
        data: { paymentRemindersOptedOutAt: new Date() },
      });
      await this.cancelPending(tx, tenantId, conversation.id, 'OPT_OUT');
      return { optedOut: true };
    });
  }

  async cancel(tenantId: string, conversationId: string, id: string) {
    const where = { tenantId, conversationId, id };
    await this.prisma.paymentReminder.updateMany({
      where: { ...where, status: 'SCHEDULED' },
      data: { status: 'CANCELLED', reason: 'OPERATOR_CANCELLED' },
    });
    const reminder = await this.prisma.paymentReminder.findFirst({ where });
    if (!reminder) throw new NotFoundException('Recordatorio no encontrado.');
    if (reminder.status === 'PROCESSING') {
      throw new ConflictException('El recordatorio ya está en proceso de envío.');
    }
    return reminder;
  }

  async cancelPending(tx: Prisma.TransactionClient, tenantId: string, conversationId: string, reason: string) {
    await tx.paymentReminder.updateMany({
      where: { tenantId, conversationId, status: 'SCHEDULED' },
      data: { status: 'CANCELLED', reason },
    });
  }

  async recordIntervention(tenantId: string, conversationId: string) {
    await this.prisma.$transaction(async (tx) => {
      await tx.conversation.updateMany({
        where: { id: conversationId, tenantId },
        data: { paymentRemindersIntervenedAt: new Date() },
      });
      await this.cancelPending(tx, tenantId, conversationId, 'HUMAN_INTERVENTION');
    });
  }

  async drain(): Promise<void> {
    if (this.busy || this.stopped) return;
    this.busy = true;
    try {
      const now = new Date();
      if (now.getTime() >= this.nextReceiptCleanupAt) {
        this.nextReceiptCleanupAt = now.getTime() + 60 * 60_000;
        await this.prisma.whatsAppDeliveryReceipt.deleteMany({
          where: { receivedAt: { lt: new Date(now.getTime() - RECEIPT_RETENTION_MS) } },
        }).catch(() => this.logger.warn('WhatsApp receipt cleanup unavailable'));
      }
      // An interrupted provider request may already have been accepted. Never resend it.
      await this.prisma.paymentReminder.updateMany({
        where: { status: 'PROCESSING', updatedAt: { lt: new Date(now.getTime() - PROCESSING_TIMEOUT_MS) } },
        data: { status: 'FAILED', reason: 'DELIVERY_UNCONFIRMED' },
      });
      await this.prisma.paymentReminder.updateMany({
        where: {
          status: 'SCHEDULED',
          order: { OR: [
            { status: { not: 'PENDING_PAYMENT' } },
            { archivedAt: { not: null } },
            { paymentState: { in: ['inventory_review', 'inventory_refund_pending'] } },
          ] },
        },
        data: { status: 'CANCELLED', reason: 'ORDER_NO_LONGER_PENDING' },
      });
      const due = await this.prisma.paymentReminder.findMany({
        where: { status: 'SCHEDULED', scheduledAt: { lte: now } },
        orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
        select: { id: true, tenantId: true, conversationId: true },
        take: 25,
      });
      for (const reminder of due) {
        if (this.stopped) break;
        try {
          await this.locks.run(reminder.tenantId, reminder.conversationId, async (assertOwned) => {
            await assertOwned();
            await this.deliver(reminder);
          });
        } catch {
          this.logger.warn('Payment reminder processing unavailable');
        }
      }
    } finally {
      this.busy = false;
    }
  }

  private async deliver(where: { id: string; tenantId: string; conversationId: string }) {
    const claimed = await this.prisma.paymentReminder.updateMany({
      where: { ...where, status: 'SCHEDULED', scheduledAt: { lte: new Date() } },
      data: { status: 'PROCESSING' },
    });
    if (!claimed.count) return;
    const reminder = await this.prisma.paymentReminder.findFirstOrThrow({ where });
    const freeFormEndsAt = reminder.consentAt.getTime() + WHATSAPP_WINDOW_MS;
    const usesTemplate = reminder.scheduledAt.getTime() >= freeFormEndsAt;
    const initialChannel = usesTemplate
      ? (await this.conversation(this.prisma, where.tenantId, where.conversationId)).channel
      : null;
    const approved = initialChannel
      ? await this.messenger.paymentReminderTemplate(initialChannel).catch(() => null)
      : null;
    const authorization = await this.prisma.$transaction(async (tx) => {
      const conversation = await this.conversation(tx, where.tenantId, where.conversationId);
      const evidence = await this.evidence(tx, conversation, reminder.consentMessageId);
      const order = await this.pendingOrder(tx, where, reminder.orderId);
      const now = new Date();
      const rejection = this.ineligibility(conversation, evidence, now);
      if (rejection) return rejection;
      if (usesTemplate && !evidence?.extended) return 'WINDOW_CLOSED';
      if (usesTemplate && (!approved || initialChannel?.id !== conversation.channel.id ||
          initialChannel.updatedAt.getTime() !== conversation.channel.updatedAt.getTime())) return 'TEMPLATE_UNAVAILABLE';
      if (!order || evidence?.orderId !== reminder.orderId ||
          evidence.consentAt.getTime() !== reminder.consentAt.getTime() ||
          evidence.consentAt.getTime() < Math.floor(order.createdAt.getTime() / 1000) * 1000 ||
          (order.expiresAt && order.expiresAt <= now) ||
          conversation.opportunity?.id !== reminder.opportunityId ||
          conversation.opportunity.tenantId !== where.tenantId ||
          readSalesState(conversation.salesState).orderId !== reminder.orderId) return 'ORDER_NO_LONGER_PENDING';
      if (!await this.hasAvailableItems(tx, where.tenantId, order.id)) return 'ITEMS_UNAVAILABLE';
      return conversation;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    if (typeof authorization === 'string') {
      await this.prisma.paymentReminder.updateMany({
        where: { ...where, status: 'PROCESSING' },
        data: {
          status: authorization === 'WINDOW_CLOSED' ? 'EXPIRED' :
            ['CHANNEL_UNAVAILABLE', 'PLAN_UNAVAILABLE', 'ITEMS_UNAVAILABLE', 'TEMPLATE_UNAVAILABLE'].includes(authorization) ? 'SKIPPED' : 'CANCELLED',
          reason: authorization,
        },
      });
      return;
    }
    const recipient = this.messenger.recipientOf(authorization.channel, authorization);
    const endsAt = usesTemplate ? reminder.consentAt.getTime() + EXTENDED_REMINDER_WINDOW_MS : freeFormEndsAt;
    if (!recipient || Date.now() >= endsAt) {
      await this.prisma.paymentReminder.updateMany({
        where: { ...where, status: 'PROCESSING' },
        data: { status: 'EXPIRED', reason: 'WINDOW_CLOSED' },
      });
      return;
    }

    const send = await (usesTemplate && approved
      ? this.messenger.sendPaymentReminderTemplate(approved, recipient)
      : this.messenger.sendText(authorization.channel, recipient, REMINDER_TEXT)).catch(() => null);
    const externalId = send?.ok ? send.messageId : undefined;
    await this.prisma.$transaction(async (tx) => {
      const result = await tx.paymentReminder.updateMany({
        where: { ...where, status: 'PROCESSING' },
        data: externalId ? { status: 'SENT', externalMessageId: externalId } : { status: 'FAILED', reason: 'DELIVERY_UNCONFIRMED' },
      });
      if (result.count && externalId) {
        await tx.message.create({
          data: {
            conversationId: where.conversationId,
            direction: 'OUTBOUND', authorType: 'SALES_AGENT', body: REMINDER_TEXT, externalId,
            metadata: { paymentReminderId: where.id },
          },
        });
      }
    });
    if (externalId) this.inboxEvents.publish(where.tenantId, where.conversationId);
  }

  private async conversation(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    const conversation = await tx.conversation.findFirst({ where: { id, tenantId }, include: conversationInclude });
    if (!conversation) throw new NotFoundException('Conversación no encontrada.');
    return conversation;
  }

  private async evidence(tx: Prisma.TransactionClient, conversation: ReminderConversation, id: string) {
    const message = await tx.message.findFirst({
      where: {
        id, conversationId: conversation.id, conversation: { tenantId: conversation.tenantId },
        direction: 'INBOUND', authorType: 'BUYER',
      },
      select: { body: true, metadata: true, createdAt: true },
    });
    const consent = message && readReminderConsent(message);
    if (!message || !consent) return null;
    const responded = await tx.message.findFirst({
      where: {
        id: { not: id }, conversationId: conversation.id, conversation: { tenantId: conversation.tenantId },
        OR: [{ direction: 'INBOUND' }, { authorType: 'HUMAN_OPERATOR' }],
        createdAt: { gte: message.createdAt },
      },
      select: { id: true },
    });
    return { ...consent, recordedAt: message.createdAt, responded: Boolean(responded) };
  }

  private ineligibility(
    conversation: ReminderConversation,
    evidence: { consentAt: Date; recordedAt: Date; responded: boolean; extended: boolean } | null,
    now: Date,
  ): string | undefined {
    if (conversation.paymentRemindersOptedOutAt) return 'OPT_OUT';
    if (!conversation.agentEnabled || conversation.status !== 'OPEN' || conversation.markedAsSale ||
        ['HUMAN_HANDOFF', 'WON', 'LOST'].includes(readSalesState(conversation.salesState).stage) ||
        (evidence && conversation.paymentRemindersIntervenedAt && conversation.paymentRemindersIntervenedAt >= evidence.recordedAt)) {
      return 'HUMAN_INTERVENTION';
    }
    if (!evidence || evidence.responded) return 'CONSENT_SUPERSEDED';
    if (evidence.consentAt > now || now.getTime() >= evidence.consentAt.getTime() +
        (evidence.extended ? EXTENDED_REMINDER_WINDOW_MS : WHATSAPP_WINDOW_MS)) return 'WINDOW_CLOSED';
    if (conversation.channel.type !== 'WHATSAPP' || conversation.channel.tenantId !== conversation.tenantId ||
        conversation.channel.healthStatus !== 'CONNECTED' || !conversation.contactPhone ||
        !asWhatsAppMetadata(conversation.channel.metadata)) return 'CHANNEL_UNAVAILABLE';
    if (resolvePlanState(conversation.tenant, now).status === 'EXPIRED') return 'PLAN_UNAVAILABLE';
    return undefined;
  }

  private pendingOrder(
    tx: Prisma.TransactionClient,
    scope: { tenantId: string; conversationId: string },
    id: string,
  ) {
    return tx.order.findFirst({
      where: {
        id, tenantId: scope.tenantId, conversationId: scope.conversationId,
        channel: 'WHATSAPP', status: 'PENDING_PAYMENT', archivedAt: null,
        totalCents: { gt: 0 }, stockState: { not: 'released' },
        OR: [{ paymentState: null }, { paymentState: { notIn: ['processing', 'review', 'inventory_review', 'inventory_refund_pending'] } }],
        payments: { none: { tenantId: scope.tenantId, flow: 'COMMERCE_CHECKOUT', status: 'SUCCEEDED' } },
      },
      select: { id: true, expiresAt: true, createdAt: true },
    });
  }

  private recentReminder(
    tx: Prisma.TransactionClient,
    scope: { tenantId: string; conversationId: string },
    orderId: string,
    now: Date,
  ) {
    return tx.paymentReminder.findFirst({
      where: {
        ...scope,
        OR: [{ orderId }, { createdAt: { gte: new Date(now.getTime() - WHATSAPP_WINDOW_MS) } }],
      },
      select: { id: true },
    });
  }

  private async hasAvailableItems(tx: Prisma.TransactionClient, tenantId: string, orderId: string) {
    const items = await tx.orderItem.findMany({
      where: { orderId, order: { tenantId } },
      select: {
        quantity: true, variantId: true, productId: true,
        variant: { select: { productId: true, isAvailable: true, stockQty: true } },
        product: { select: { tenantId: true, status: true, stockQty: true, stockUnlimited: true,
          components: { select: { quantity: true, component: { select: { id: true, tenantId: true,
            status: true, stockQty: true, stockUnlimited: true } } } } } },
      },
    });
    const stock = new Map<string, number>();
    const take = (id: string, available: number, quantity: number) => {
      const remaining = (stock.get(id) ?? available) - quantity;
      stock.set(id, remaining);
      return remaining >= 0;
    };
    return items.length > 0 && items.every(({ product, productId, variant, variantId, quantity }) => {
      if (!product || !productId || product.tenantId !== tenantId || product.status !== 'ACTIVE') return false;
      if (variantId && (!variant?.isAvailable || variant.productId !== productId)) return false;
      if (product.components.length) {
        return product.components.every(({ component, quantity: units }) =>
          component.tenantId === tenantId && component.status === 'ACTIVE' &&
          (component.stockUnlimited || take(component.id, component.stockQty ?? 0, units * quantity)),
        );
      }
      if (variantId && variant?.stockQty != null) return take(variantId, variant.stockQty, quantity);
      return product.stockUnlimited || take(productId, product.stockQty ?? 0, quantity);
    });
  }
}
