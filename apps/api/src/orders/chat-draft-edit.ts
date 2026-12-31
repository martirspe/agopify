import { Prisma } from '@prisma/client';
import { cleanCatalogLabel } from '../catalog/catalog-copy';
import { channelProductWhere } from '../catalog/product-visibility';
import { variantOptions } from '../catalog/variant-options';
import { quoteShipping, shippingOptions } from '../storefront/shipping';
import { findUbigeo } from '../ubigeo/ubigeo';
import { fulfillmentSnapshot } from './digital-access';

export type ChatDraftScope = { tenantId: string; conversationId: string; orderId: string };
export type DraftSku = { productId: string; variantId: string | null; title: string };
export type ChatDraftEdit =
  | { kind: 'quantity'; line: number; quantity: number }
  | { kind: 'add'; sku: DraftSku; quantity: number }
  | { kind: 'replace'; line: number; sku: DraftSku }
  | { kind: 'remove'; line: number }
  | { kind: 'destination'; districtCode: string; address: string };

export type ChatDraftOffer = {
  orderId: string;
  orderRef: string;
  revision: string;
  intervention: string | null;
  lines: Array<DraftSku & { itemId: string | null; quantity: number; unitCents: number }>;
  shippingCents: number;
  totalCents: number;
  currency: string;
  deliveryLabel: string;
  sources?: { productId: string; sourceId: string; externalId: string; integrationId: string }[];
};

const MAX_LINES = 12;
const MAX_CENTS = 2_147_483_647;
const physicalSnapshot = fulfillmentSnapshot({ kind: 'PRODUCT', digitalAccessUrl: null, digitalInstructions: null });

export function draftSkuTitle(name: string, variant?: Parameters<typeof variantOptions>[0]) {
  const title = cleanCatalogLabel(name) ?? 'Producto';
  if (!variant) return title;
  const options = variantOptions(variant).map(({ value }) => cleanCatalogLabel(value)).filter(Boolean);
  return `${title} (${options.join(' / ') || 'Variante'})`;
}

export async function readChatDraftOffer(
  tx: Prisma.TransactionClient,
  scope: ChatDraftScope,
  edit: ChatDraftEdit | null,
  lockCatalog = false,
) {
  const { tenantId, conversationId, orderId } = scope;
  const order = await tx.order.findFirst({
    where: {
      id: orderId, tenantId, conversationId,
      channel: { in: ['WHATSAPP', 'INSTAGRAM'] },
      status: 'DRAFT', stockState: 'none', archivedAt: null,
      publicToken: null, expiresAt: null, paymentState: null, paymentKey: null,
      paymentMethod: null, paymentDetail: null, couponCode: null, discountCents: 0,
      payments: { none: {} }, events: { none: {} },
      tenant: { suspendedAt: null },
      conversation: { agentEnabled: true, status: 'OPEN', markedAsSale: false },
    },
    include: {
      items: { orderBy: { id: 'asc' } },
      conversation: { select: { paymentRemindersIntervenedAt: true } },
    },
  });
  if (!order || !order.items.length || order.items.length > MAX_LINES) return null;
  const lines: Array<DraftSku & { itemId: string | null; quantity: number }> = [];
  for (const item of order.items) {
    if (!item.productId || item.allocations) return null;
    lines.push({
      itemId: item.id, productId: item.productId, variantId: item.variantId,
      title: item.title, quantity: item.quantity,
    });
  }
  const target = edit && 'line' in edit ? lines[edit.line - 1] : undefined;
  if (edit && 'line' in edit && !target) return null;
  if (edit?.kind === 'quantity' && target) {
    if (target.quantity === edit.quantity) return null;
    target.quantity = edit.quantity;
  }
  if (edit?.kind === 'replace' && target) {
    if (target.productId === edit.sku.productId && target.variantId === edit.sku.variantId) return null;
    Object.assign(target, edit.sku);
  }
  if (edit?.kind === 'remove') lines.splice(edit.line - 1, 1);
  if (edit?.kind === 'add') lines.push({ ...edit.sku, itemId: null, quantity: edit.quantity });
  if (!lines.length || lines.length > MAX_LINES ||
      lines.some(({ quantity }) => !Number.isInteger(quantity) || quantity < 1 || quantity > 99)) return null;

  const currentDelivery = order.delivery;
  if (!currentDelivery || typeof currentDelivery !== 'object' || Array.isArray(currentDelivery)) return null;
  const savedMode = currentDelivery.mode;
  if (savedMode !== 'PICKUP' && savedMode !== 'OLVA' && savedMode !== 'SHALOM') return null;
  const savedDistrict = typeof currentDelivery.ubigeo === 'string' ? findUbigeo(currentDelivery.ubigeo) : null;
  const district = edit?.kind === 'destination' ? findUbigeo(edit.districtCode) : savedDistrict;
  const address = edit?.kind === 'destination'
    ? edit.address
    : typeof currentDelivery.address === 'string' ? currentDelivery.address : null;
  if (edit?.kind === 'destination' && (!district || address === null ||
      address.trim() !== address || address.length < 4 || address.length > 240 || /[\p{Cc}]/u.test(address))) return null;

  const manualPayment = await tx.message.findFirst({
    where: {
      conversationId, conversation: { tenantId }, authorType: 'SALES_AGENT',
      AND: [
        { metadata: { path: ['orderId'], equals: orderId } },
        { metadata: { path: ['tools'], array_contains: [
          { name: 'escalate', data: { reason: 'manual_payment_checkout' } },
        ] } },
      ],
    },
    select: { id: true },
  });
  if (manualPayment) return null;
  const retainedProductIds = [...new Set(lines.map(({ productId }) => productId))].sort();
  const selectedVariantIds = lines.flatMap(({ variantId }) => variantId ? [variantId] : []);
  if (lockCatalog) {
    await tx.$queryRaw`SELECT id FROM "Product" WHERE id IN (${Prisma.join(retainedProductIds)}) AND "tenantId" = ${tenantId} ORDER BY id FOR SHARE`;
    await tx.$queryRaw`SELECT v.id FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId" WHERE p.id IN (${Prisma.join(retainedProductIds)}) AND p."tenantId" = ${tenantId} ORDER BY v.id FOR SHARE OF v`;
    await tx.$queryRaw`SELECT l.id FROM "ProductChannelListing" l JOIN "Product" p ON p.id = l."productId" WHERE p.id IN (${Prisma.join(retainedProductIds)}) AND p."tenantId" = ${tenantId} ORDER BY l.id FOR SHARE OF l`;
    await tx.$queryRaw`SELECT id FROM "Storefront" WHERE "tenantId" = ${tenantId} FOR SHARE`;
  }
  const mappings = await tx.commerceIntegrationResource.findMany({
    where: {
      tenantId,
      OR: [
        { resourceType: 'PRODUCT', internalId: { in: retainedProductIds } },
        { resourceType: 'VARIANT', internalId: { in: selectedVariantIds } },
      ],
    },
    select: {
      id: true, externalId: true, integrationId: true, internalId: true,
      resourceType: true, syncStatus: true, integration: { select: { tenantId: true, status: true } },
    },
    orderBy: { id: 'asc' },
  });
  const productSources = new Map<string, (typeof mappings)[number]>();
  for (const mapping of mappings) {
    if (!mapping.internalId || mapping.integration.tenantId !== tenantId ||
        mapping.syncStatus !== 'active' ||
        !['CONNECTED', 'SYNCING', 'ERROR'].includes(mapping.integration.status)) return null;
    if (mapping.resourceType !== 'PRODUCT') continue;
    if (productSources.has(mapping.internalId)) return null;
    productSources.set(mapping.internalId, mapping);
  }
  for (const line of lines) {
    if (line.variantId && mappings.some((mapping) =>
      mapping.resourceType === 'VARIANT' && mapping.internalId === line.variantId &&
      mapping.integrationId !== productSources.get(line.productId)?.integrationId)) return null;
  }
  const products = await tx.product.findMany({
    where: {
      ...channelProductWhere(tenantId, order.channel === 'WHATSAPP' ? 'WHATSAPP' : 'INSTAGRAM'),
      id: { in: retainedProductIds }, status: 'ACTIVE', kind: 'PRODUCT',
      currency: order.currency, components: { none: {} },
    },
    select: {
      id: true, name: true, handle: true, stockUnlimited: true, stockQty: true,
      basePriceCents: true, variants: true,
    },
  });
  const byId = new Map(products.map((product) => [product.id, product]));
  const usedStock = new Map<string, number>();
  const priced: ChatDraftOffer['lines'] = [];
  for (const line of lines) {
    const product = byId.get(line.productId);
    if (!product) return null;
    const variant = product.variants.find(({ id }) => id === line.variantId);
    if (line.variantId ? !variant?.isAvailable : product.variants.length > 0) return null;
    if (draftSkuTitle(product.name, variant) !== line.title) return null;
    const stockKey = variant?.stockQty != null ? variant.id : product.id;
    const available = variant?.stockQty ?? (product.stockUnlimited ? null : product.stockQty ?? 0);
    const requested = (usedStock.get(stockKey) ?? 0) + line.quantity;
    if (available !== null && requested > available) return null;
    usedStock.set(stockKey, requested);
    const unitCents = variant?.priceCents ?? product.basePriceCents;
    if (unitCents < 0) return null;
    priced.push({ ...line, unitCents });
  }

  const rules = await tx.storefront.findUnique({
    where: { tenantId },
    select: { pickupEnabled: true, pickupAddress: true, deliveryEnabled: true,
      freeShippingFromCents: true, shippingOriginUbigeo: true, carrierRates: true },
  });
  if (!rules) return null;
  const subtotalCents = priced.reduce((sum, line) => sum + line.quantity * line.unitCents, 0);
  const shipping = savedMode === 'PICKUP' && edit?.kind === 'destination'
    ? shippingOptions(rules)
      .filter(({ mode }) => mode !== 'PICKUP')
      .flatMap(({ mode }) => quoteShipping(rules, mode, subtotalCents, false, district?.code) ?? [])
      .sort((a, b) => a.cents - b.cents)[0]
    : quoteShipping(rules, savedMode, subtotalCents, false, district?.code);
  if (!shipping) return null;
  const totalCents = subtotalCents + shipping.cents;
  if (!Number.isSafeInteger(totalCents) || totalCents > MAX_CENTS) return null;
  const pickup = shipping.mode === 'PICKUP';
  const deliveryLabel = pickup
    ? `Recojo en tienda · ${rules.pickupAddress}`
    : [shipping.label, address, district?.district, district?.province, district?.department].filter(Boolean).join(' · ');
  const offer: ChatDraftOffer = {
    orderId, orderRef: order.code, revision: order.updatedAt.toISOString(),
    intervention: order.conversation?.paymentRemindersIntervenedAt?.toISOString() ?? null,
    lines: priced, currency: order.currency, deliveryLabel, shippingCents: shipping.cents, totalCents,
    ...(productSources.size ? { sources: retainedProductIds.flatMap((productId) => {
      const source = productSources.get(productId);
      return source ? [{ productId, sourceId: source.id, externalId: source.externalId,
        integrationId: source.integrationId }] : [];
    }) } : {}),
  };
  const storedIds = new Set(priced.map(({ itemId }) => itemId));
  const original = new Map(order.items.map((item) => [item.id, item]));
  return {
    offer, subtotalCents,
    delivery: {
      ...(edit?.kind === 'destination' ? {} : currentDelivery),
      mode: shipping.mode, label: shipping.label, free: shipping.free,
      ...(pickup ? { eta: rules.pickupAddress } : {}),
      ...(edit?.kind === 'destination' ? {
        ubigeo: district?.code ?? null, district: district?.district ?? null,
        province: district?.province ?? null, department: district?.department ?? null,
        address, reference: null, eta: 'Tarifa referencial: la cobertura se coordina antes del despacho.',
      } : {}),
    } as Prisma.InputJsonObject,
    removed: order.items.filter(({ id }) => !storedIds.has(id)).map(({ id }) => ({ id })),
    items: priced.map(({ itemId, ...line }) => {
      const previous = itemId ? original.get(itemId) : undefined;
      const newSku = previous?.productId !== line.productId || previous?.variantId !== line.variantId;
      return {
        itemId,
        data: {
          ...line, totalCents: line.quantity * line.unitCents,
          ...(newSku ? { handle: byId.get(line.productId)?.handle, fulfillment: physicalSnapshot } : {}),
        },
      };
    }),
  };
}
