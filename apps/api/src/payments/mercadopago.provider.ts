import { Injectable, Logger } from '@nestjs/common';
import type { MerchantCredentials } from './merchant-accounts.service';
import { mercadoPago, type MercadoPagoPayment } from './mercadopago.client';
import { cents } from './mercadopago-refunds';
import {
  CreateCheckoutInput,
  CreateCheckoutResult,
  NormalizedWebhookEvent,
  PaymentProviderPort,
  RefundPaymentInput,
} from './payment-provider.port';

/** Checkout Pro preferences charged to the tenant's own account. */
@Injectable()
export class MercadoPagoPaymentProvider extends PaymentProviderPort {
  readonly name = 'mercadopago';
  private readonly logger = new Logger(MercadoPagoPaymentProvider.name);

  async createCheckout(
    input: CreateCheckoutInput,
    credentials: MerchantCredentials | null,
  ): Promise<CreateCheckoutResult> {
    if (!credentials) {
      throw new Error('Mercado Pago credentials are required');
    }
    const payload = await mercadoPago
      .createPreference(
        credentials.accessToken,
        {
          items: [
            {
              id: input.orderId ?? input.paymentId,
              title: input.title,
              quantity: 1,
              unit_price: Number((input.amountCents / 100).toFixed(2)),
              currency_id: input.currency,
            },
          ],
          external_reference: input.paymentId,
          notification_url: input.notificationUrl,
          back_urls: {
            success: input.successUrl,
            pending: input.pendingUrl,
            failure: input.failureUrl,
          },
          auto_return: 'approved',
          metadata: { ...(input.orderId ? { orderId: input.orderId } : {}), paymentId: input.paymentId },
        },
        input.idempotencyKey,
      )
      .catch((error: unknown) => {
        this.logger.error(`Mercado Pago preference failed: ${String(error)}`);
        throw new Error('Mercado Pago checkout creation failed');
      });

    const checkoutUrl = payload.init_point ?? payload.sandbox_init_point ?? null;
    if (!payload.id || !checkoutUrl) {
      throw new Error('Mercado Pago response missing checkout URL');
    }
    return { provider: this.name, externalId: payload.id, checkoutUrl, raw: payload };
  }

  /** The webhook body is never trusted: the payment is fetched with the account token. */
  async fetchPaymentEvent(
    paymentId: string,
    credentials: MerchantCredentials,
  ): Promise<NormalizedWebhookEvent> {
    const payment = await mercadoPago.getPayment(credentials.accessToken, paymentId);
    return {
      provider: this.name,
      externalId: String(payment.id ?? paymentId),
      externalReference: payment.external_reference ?? null,
      status: mapPaymentStatus(payment.status),
      amountCents:
        typeof payment.transaction_amount === 'number'
          ? Math.round(payment.transaction_amount * 100)
          : undefined,
      currency: payment.currency_id,
      refundedCents: verifiedRefundCents(payment),
      raw: payment,
    };
  }

  async refundPayment(input: RefundPaymentInput, credentials: MerchantCredentials | null) {
    if (!credentials) return null;
    const payment = await mercadoPago.getPayment(credentials.accessToken, input.externalId);
    if (String(payment.id) !== input.externalId ||
        payment.external_reference !== input.paymentId ||
        payment.currency_id !== input.currency ||
        cents(payment.transaction_amount) !== input.amountCents) return null;
    const amountCents = verifiedRefundCents(payment);
    const previous = input.refundedCents ?? 0;
    if (amountCents && amountCents !== previous) {
      return { amountCents, reference: `mercadopago:payment:${input.externalId}` };
    }
    if (previous) {
      if (amountCents !== previous || previous >= input.amountCents) return null;
    } else if (payment.status !== 'approved' || payment.status_detail === 'partially_refunded' ||
               (payment.transaction_amount_refunded ?? 0) !== 0) return null;
    const balance = input.amountCents - previous;
    const refund = await mercadoPago.refundPayment(
      credentials.accessToken, input.externalId, input.idempotencyKey,
      previous ? balance : undefined,
    );
    if (refund.status !== 'approved' ||
        String(refund.payment_id) !== input.externalId ||
        cents(refund.amount) !== balance ||
        !/^\d{1,20}$/.test(String(refund.id))) return null;
    return { amountCents: input.amountCents, reference: `mercadopago:refund:${refund.id}` };
  }
}

function verifiedRefundCents(payment: MercadoPagoPayment): number | undefined {
  const total = cents(payment.transaction_amount);
  const amount = cents(payment.transaction_amount_refunded);
  if (!total || !amount) return undefined;
  if (payment.status === 'refunded' && amount === total) return amount;
  if (payment.status === 'approved' && payment.status_detail === 'partially_refunded' && amount < total) {
    return amount;
  }
  return undefined;
}

function mapPaymentStatus(status?: string): NormalizedWebhookEvent['status'] {
  switch (status) {
    case 'approved':
      return 'SUCCEEDED';
    case 'rejected':
    case 'charged_back':
      return 'FAILED';
    case 'cancelled':
      return 'CANCELLED';
    default:
      return 'PENDING';
  }
}
