import { createHash } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { InboxEventsService } from '../conversations/inbox-events.service';
import { PrismaService } from '../prisma/prisma.service';
import { OrderNotificationsService } from '../orders/order-notifications.service';
import { applyInventoryRefund, INVENTORY_REFUND_PENDING_STATE, INVENTORY_REVIEW_STATE, settlePaidOrder } from '../orders/settlement';
import { MANUAL_REVIEW_STATE } from './dto/manual-payment.dto';
import { MerchantAccountsService, MerchantCredentials } from './merchant-accounts.service';
import { MercadoPagoPaymentProvider } from './mercadopago.provider';
import { MockPaymentProvider } from './mock-payment.provider';
import { NormalizedWebhookEvent, PaymentProviderPort, type VerifiedRefund } from './payment-provider.port';

type CapturedPayment = {
  tenantId: string;
  id: string;
  provider: string;
  externalId: string;
  amountCents: number;
  currency: string;
};

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly accounts: MerchantAccountsService,
    private readonly mercadoPago: MercadoPagoPaymentProvider,
    private readonly mock: MockPaymentProvider,
    private readonly inboxEvents: InboxEventsService,
    private readonly notifications: OrderNotificationsService,
  ) {}

  /** The tenant's account when connected; the simulator only outside production. */
  async providerFor(
    tenantId: string,
  ): Promise<{ provider: PaymentProviderPort; credentials: MerchantCredentials | null }> {
    const credentials = await this.accounts.credentials(tenantId);
    if (credentials) {
      return { provider: this.mercadoPago, credentials };
    }
    if (this.accounts.simulatorAllowed()) {
      return { provider: this.mock, credentials: null };
    }
    throw new BadRequestException(
      'Conecta tu cuenta de Mercado Pago en Integraciones para generar links de pago.',
    );
  }

  async providerStatus(tenantId: string) {
    const account = await this.accounts.view(tenantId);
    const simulated = !account.connected && account.simulatorAvailable;
    return {
      provider: account.connected ? 'mercadopago' : simulated ? 'mock' : 'none',
      mockMode: simulated,
      configured: account.connected,
    };
  }

  async createCommerceCheckout(params: {
    tenantId: string;
    orderId: string;
    title: string;
    amountCents: number;
    currency: string;
  }) {
    const order = await this.prisma.order.findFirst({
      where: { id: params.orderId, tenantId: params.tenantId },
    });
    if (!order) {
      throw new NotFoundException('Pedido no encontrado.');
    }
    if (order.status === 'CANCELLED' || order.status === 'COMPLETED') {
      throw new BadRequestException('Este pedido ya está cerrado; no se puede generar un link de pago.');
    }
    if (params.amountCents <= 0) {
      throw new BadRequestException('El total del pedido debe ser mayor a cero.');
    }
    const { provider, credentials } = await this.providerFor(params.tenantId);

    const idempotencyKey = createHash('sha256')
      .update(
        `commerce:${provider.name}:${params.tenantId}:${params.orderId}:${params.amountCents}:${params.currency}`,
      )
      .digest('hex');
    const payment = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${params.orderId} AND "tenantId" = ${params.tenantId} FOR UPDATE`;
      const fresh = await tx.order.findFirstOrThrow({ where: { id: params.orderId, tenantId: params.tenantId } });
      if (fresh.paymentState === MANUAL_REVIEW_STATE ||
          fresh.paymentState === INVENTORY_REVIEW_STATE ||
          fresh.paymentState === INVENTORY_REFUND_PENDING_STATE ||
          (fresh.publicToken && fresh.paymentKey)) {
        throw new BadRequestException('Ya hay un pago en curso para este pedido.');
      }
      if (fresh.status !== 'DRAFT' && fresh.status !== 'PENDING_PAYMENT') {
        throw new BadRequestException('Este pedido ya no admite pagos.');
      }
      if (fresh.totalCents !== params.amountCents || fresh.currency !== params.currency) {
        throw new BadRequestException('El total del pedido cambió. Vuelve a generar el enlace con el pedido actualizado.');
      }
      const existing = await tx.payment.findUnique({ where: { idempotencyKey } });
      return existing ?? tx.payment.create({
        data: {
          tenantId: params.tenantId,
          orderId: params.orderId,
          flow: 'COMMERCE_CHECKOUT',
          provider: provider.name,
          status: 'PENDING',
          amountCents: params.amountCents,
          currency: params.currency,
          idempotencyKey,
        },
      });
    });
    if (payment.checkoutUrl && payment.status === 'PENDING') return payment;

    const webOrigin =
      this.config.get<string>('CORS_ORIGINS')?.split(',')[0]?.trim() ?? 'http://localhost:4200';
    const back = (state: 'success' | 'pending' | 'failure') => `${webOrigin}/payment/${state}`;
    const checkout = await provider.createCheckout(
      {
        idempotencyKey,
        orderId: params.orderId,
        paymentId: payment.id,
        title: params.title,
        amountCents: params.amountCents,
        currency: params.currency,
        notificationUrl: this.accounts.webhookUrl(params.tenantId),
        successUrl: back('success'),
        pendingUrl: back('pending'),
        failureUrl: back('failure'),
      },
      credentials,
    );

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${order.id} AND "tenantId" = ${params.tenantId} FOR UPDATE`;
      const updated = await tx.payment.updateMany({
        where: { id: payment.id, tenantId: params.tenantId, status: { not: 'SUCCEEDED' } },
        data: {
          provider: checkout.provider,
          externalId: checkout.externalId,
          checkoutUrl: checkout.checkoutUrl,
          rawPayload: checkout.raw as Prisma.InputJsonValue,
          status: 'PENDING',
        },
      });
      if (updated.count) {
        await tx.order.updateMany({
          where: { id: order.id, tenantId: params.tenantId, status: 'DRAFT' },
          data: { status: 'PENDING_PAYMENT' },
        });
      }
      return tx.payment.findUniqueOrThrow({ where: { id: payment.id, tenantId: params.tenantId } });
    });
  }

  async refundCapturedPayment(payment: CapturedPayment, refundedCents = 0): Promise<VerifiedRefund | null> {
    const keyParts = ['ago-inventory-refund', payment.tenantId, payment.id];
    if (refundedCents) keyParts.push('remaining', String(refundedCents));
    const input = {
      paymentId: payment.id,
      externalId: payment.externalId,
      amountCents: payment.amountCents,
      currency: payment.currency,
      refundedCents,
      idempotencyKey: createHash('sha256')
        .update(JSON.stringify(keyParts))
        .digest('hex'),
    };
    if (!refundedCents && payment.provider === this.mock.name && this.accounts.simulatorAllowed()) {
      return this.mock.refundPayment(input);
    }
    if (payment.provider !== this.mercadoPago.name) return null;
    try {
      const credentials = await this.accounts.credentials(payment.tenantId);
      return await this.mercadoPago.refundPayment(input, credentials);
    } catch {
      // A timeout can follow acceptance. The pending order and provider key survive the retry.
      return null;
    }
  }

  async reconcileInventoryRefund(payment: CapturedPayment) {
    if (payment.provider !== this.mercadoPago.name) {
      throw new BadRequestException('El pedido no tiene un reembolso pendiente de Mercado Pago.');
    }
    const { tenantId } = payment;
    const credentials = await this.accounts.credentials(tenantId);
    if (!credentials) throw new BadRequestException('Conecta la cuenta de Mercado Pago para consultar el reembolso.');
    const event = await this.mercadoPago.fetchPaymentEvent(payment.externalId, credentials).catch(() => {
      throw new BadRequestException('No se pudo verificar el reembolso en Mercado Pago. Vuelve a intentarlo.');
    });
    if (event.externalReference !== payment.id || event.externalId !== payment.externalId ||
        event.currency !== payment.currency || event.amountCents !== payment.amountCents) {
      throw new BadRequestException('Los datos del cobro no coinciden con Mercado Pago.');
    }
    if (event.refundedCents) await this.applyEvent(event, tenantId);
  }

  /** Checkout Pro notification (`type=payment`) for a tenant, already signature-checked. */
  async applyMercadoPagoPayment(
    tenantId: string,
    paymentId: string,
    credentials: MerchantCredentials,
  ) {
    const event = await this.mercadoPago.fetchPaymentEvent(paymentId, credentials);
    return this.applyEvent(event, tenantId);
  }

  async simulateMockPayment(tenantId: string, paymentId: string) {
    if (!this.accounts.simulatorAllowed()) {
      throw new BadRequestException('El pago simulado no está disponible.');
    }
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, tenantId, provider: 'mock', flow: 'COMMERCE_CHECKOUT' },
    });
    if (!payment) {
      throw new NotFoundException('Pago no encontrado.');
    }
    return this.applyEvent(
      this.mock.parseEvent({
        paymentId: payment.id,
        status: 'SUCCEEDED',
        externalId: payment.externalId,
      }),
      tenantId,
    );
  }

  getMockCheckoutPage(paymentId: string) {
    if (!this.accounts.simulatorAllowed()) {
      throw new NotFoundException();
    }
    return {
      provider: 'mock',
      paymentId,
      message:
        'Pago simulado. Usa "Simular pago" en Pedidos de la consola para completarlo en desarrollo.',
    };
  }

  private async applyEvent(event: NormalizedWebhookEvent, tenantId: string) {
    if (!event.externalReference && !event.externalId) {
      return { ok: true, ignored: true };
    }
    const orFilters: Prisma.PaymentWhereInput[] = [];
    if (event.externalReference) orFilters.push({ id: event.externalReference });
    if (event.externalId) orFilters.push({ externalId: event.externalId });

    const payment = await this.prisma.payment.findFirst({
      where: { tenantId, flow: 'COMMERCE_CHECKOUT', provider: event.provider, OR: orFilters },
      include: { order: { select: { conversationId: true } } },
    });
    if (!payment) {
      this.logger.warn('Payment notification for an unknown payment');
      return { ok: true, ignored: true };
    }
    const { updated, order, settled, idempotent } = await this.prisma.$transaction(async (tx) => {
      const conversationId = payment.order?.conversationId;
      if (conversationId && event.status === 'SUCCEEDED') {
        await tx.$queryRaw`SELECT id FROM "Conversation" WHERE id = ${conversationId} AND "tenantId" = ${tenantId} FOR NO KEY UPDATE`;
      }
      if (payment.orderId) {
        // Manual transitions take the order lock before touching payments or stock.
        await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${payment.orderId} AND "tenantId" = ${tenantId} FOR UPDATE`;
      }
      await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${payment.id} AND "tenantId" = ${tenantId} FOR UPDATE`;
      const current = await tx.payment.findUniqueOrThrow({ where: { id: payment.id, tenantId } });
      if (
        current.orderId && current.status === 'SUCCEEDED' && current.amountCents > 0 &&
        event.refundedCents && event.refundedCents <= current.amountCents &&
        event.amountCents === current.amountCents && event.currency === current.currency &&
        event.externalReference === current.id && event.externalId && event.externalId === current.externalId
      ) {
        const order = await tx.order.findFirst({
          where: { id: current.orderId, tenantId, currency: current.currency, paymentState: INVENTORY_REFUND_PENDING_STATE },
          include: { items: true },
        });
        if (order && order.totalCents === current.amountCents && await applyInventoryRefund(tx, order, {
          paymentId: current.id,
          amountCents: event.refundedCents, reference: `mercadopago:payment:${event.externalId}`,
        })) {
          return { updated: current, order, settled: false, idempotent: false };
        }
      }
      if (current.status === event.status || current.status === 'SUCCEEDED') {
        return { updated: current, order: null, settled: false, idempotent: true };
      }
      const next = await tx.payment.update({
        where: { id: current.id, tenantId },
        data: {
          status: event.status,
          externalId: event.externalId ?? current.externalId,
          rawPayload: event.raw as Prisma.InputJsonValue,
        },
      });
      if (current.orderId && event.status === 'SUCCEEDED') {
        const order = await tx.order.findUnique({
          where: { id: current.orderId, tenantId },
          include: { items: true },
        });
        if (order) {
          const settled = await settlePaidOrder(tx, order, `${event.provider}:${event.externalId ?? ''}`, true);
          return { updated: next, order, settled, idempotent: false };
        }
      }
      return { updated: next, order: null, settled: false, idempotent: false };
    });
    if (idempotent) return { ok: true, idempotent, paymentId: updated.id };
    if (order?.conversationId) {
      this.inboxEvents.publish(tenantId, order.conversationId, 'conversation');
      if (settled) await this.notifications.paymentConfirmed(tenantId, order.id);
    }
    return { ok: true, paymentId: updated.id, status: updated.status };
  }
}
