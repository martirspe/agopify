import { UnprocessableEntityException } from '@nestjs/common';
import type { MarketingTemplateDraft, Prisma } from '@prisma/client';
import { readRecoveryItems } from '../conversion/recovery.service';
import { templateMarkerPattern } from './marketing-template-validation';
import {
  readBindings,
  type DraftVariableBindingDto,
  type TemplateResolutionContextDto,
  type TemplateResolutionResult,
} from './marketing-variable-bindings';

function metafieldValue(
  metafields: Prisma.JsonValue | undefined,
  key?: string,
  namespace?: string,
) {
  if (!key || !Array.isArray(metafields)) return;
  const matches = metafields.flatMap((row) =>
    row &&
    typeof row === 'object' &&
    !Array.isArray(row) &&
    row.key === key &&
    (row.namespace ?? '') === (namespace ?? '') &&
    typeof row.value === 'string'
      ? [row.value]
      : [],
  );
  if (matches.length === 1) return matches[0];
}

function amount(cents: number, currency: string) {
  if (!/^[A-Z]{3}$/u.test(currency)) return;
  return new Intl.NumberFormat('es-PE', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);
}

function invalidContext(): never {
  throw new UnprocessableEntityException(
    'Los registros no están disponibles o no pertenecen al mismo contexto.',
  );
}

export async function checkVariableResolution(
  db: Prisma.TransactionClient,
  tenantId: string,
  draft: Pick<
    MarketingTemplateDraft,
    'revision' | 'header' | 'body' | 'variableBindings'
  >,
  context: TemplateResolutionContextDto,
): Promise<TemplateResolutionResult> {
  const {
    conversationId,
    manualCustomerId,
    productId,
    orderId,
    cartId,
    paymentId,
  } = context;
  if (
    (paymentId && !orderId) ||
    (cartId && (orderId || conversationId || manualCustomerId)) ||
    (manualCustomerId && (conversationId || orderId))
  )
    invalidContext();

  const [tenant, conversation, customer, product, order, cart] =
    await Promise.all([
      db.tenant.findFirst({
        where: { id: tenantId, suspendedAt: null },
        select: { name: true },
      }),
      conversationId &&
        db.conversation.findFirst({
          where: {
            id: conversationId,
            tenantId,
            channel: { tenantId, type: 'WHATSAPP' },
          },
          select: { contactName: true },
        }),
      manualCustomerId &&
        db.manualCustomer.findFirst({
          where: { id: manualCustomerId, tenantId },
          select: { name: true },
        }),
      productId &&
        db.product.findFirst({
          where: { id: productId, tenantId, status: 'ACTIVE' },
          select: { name: true, handle: true, metafields: true },
        }),
      orderId &&
        db.order.findFirst({
          where: {
            id: orderId,
            tenantId,
            ...(conversationId && { conversationId }),
            ...(productId && { items: { some: { productId } } }),
          },
          select: {
            code: true,
            customerName: true,
            totalCents: true,
            currency: true,
            trackingCode: true,
            couponCode: true,
            payments: {
              where: {
                tenantId,
                id: paymentId ?? '',
                flow: 'COMMERCE_CHECKOUT',
              },
              select: { amountCents: true, currency: true },
            },
          },
        }),
      cartId &&
        db.recoveryCart.findFirst({
          where: {
            id: cartId,
            tenantId,
            revokedAt: null,
            orderId: null,
            expiresAt: { gt: new Date() },
          },
          select: { items: true },
        }),
    ]);
  if (
    !tenant ||
    (conversationId && !conversation) ||
    (manualCustomerId && !customer) ||
    (productId && !product) ||
    (orderId && !order) ||
    (cartId && !cart)
  )
    invalidContext();

  const cartItems = cart ? readRecoveryItems(cart.items) : [];
  const cartQuantity = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  if (
    cart &&
    (!Array.isArray(cart.items) ||
      cartItems.length !== cart.items.length ||
      cartItems.some(
        (item) => !Number.isSafeInteger(item.quantity) || item.quantity < 1,
      ) ||
      !Number.isSafeInteger(cartQuantity))
  )
    invalidContext();
  if (
    cart &&
    product &&
    !cartItems.some((item) => item.handle === product.handle)
  )
    invalidContext();
  const payment = order ? order.payments[0] : undefined;
  if (paymentId && !payment) invalidContext();

  const values: Record<
    Exclude<DraftVariableBindingDto['source'], 'PRODUCT_METAFIELD'>,
    string | null | undefined
  > = {
    CUSTOMER_NAME:
      (order && order.customerName) ||
      (conversation && conversation.contactName) ||
      (customer && customer.name),
    PRODUCT_NAME: product ? product.name : undefined,
    ORDER_CODE: order ? order.code : undefined,
    ORDER_TOTAL: order ? amount(order.totalCents, order.currency) : undefined,
    CART_QUANTITY: cartQuantity ? String(cartQuantity) : undefined,
    PAYMENT_AMOUNT: payment
      ? amount(payment.amountCents, payment.currency)
      : undefined,
    SHIPMENT_TRACKING_CODE: order ? order.trackingCode : undefined,
    DISCOUNT_CODE: order ? order.couponCode : undefined,
    STORE_NAME: tenant.name,
  };
  const bindings = readBindings(draft.variableBindings);
  const parts = [draft.header ?? '', draft.body];
  const keys = new Set(
    parts.flatMap((text) =>
      [...text.matchAll(templateMarkerPattern())].map((match) => match[1]),
    ),
  );
  const variables = [...keys].map((variable) => {
    const binding = bindings.get(variable);
    if (!binding) return { variable, status: 'UNBOUND' as const };
    const value =
      binding.source === 'PRODUCT_METAFIELD'
        ? metafieldValue(
            product ? product.metafields : undefined,
            binding.key,
            binding.namespace,
          )
        : values[binding.source];
    return {
      variable,
      status:
        value?.trim() && !/[\0\r\n]/u.test(value)
          ? ('RESOLVED' as const)
          : ('SOURCE_UNAVAILABLE' as const),
    };
  });
  return {
    revision: draft.revision,
    ready:
      parts.every(
        (text) => !/[{}]/u.test(text.replace(templateMarkerPattern(), '')),
      ) && variables.every((variable) => variable.status === 'RESOLVED'),
    variables,
  };
}
