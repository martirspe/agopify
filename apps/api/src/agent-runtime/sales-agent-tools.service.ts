import { Injectable, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, ProductChannelKind, ProductStatus, type ProductKind } from '@prisma/client';
import {
  cleanCatalogLabel,
  cleanCatalogText,
  truncateCatalogText,
} from '../catalog/catalog-copy';
import { CATALOG_CANDIDATES, maximumPrice, searchCatalogIds } from '../catalog/catalog-search';
import {
  channelProductWhere,
  conversationChannelKind,
  derivedIsAvailable,
  listingPublished,
} from '../catalog/product-visibility';
import { PrismaService } from '../prisma/prisma.service';
import { CommerceSyncService } from '../commerce-integrations/commerce-sync.service';
import type { CheckoutStockEvidence } from '../commerce-integrations/checkout-origin-stock';
import { OrderShipping, OrdersService, SynchronizedOrderStockConflict } from '../orders/orders.service';
import { draftSkuTitle, type ChatDraftEdit, type ChatDraftOffer, type ChatDraftScope } from '../orders/chat-draft-edit';
import { INVENTORY_REFUND_PENDING_STATE, INVENTORY_REVIEW_STATE, releaseOrder } from '../orders/settlement';
import { PaymentsService } from '../payments/payments.service';
import { MerchantAccountsService } from '../payments/merchant-accounts.service';
import type { ManualPaymentInstructions } from '@agopify/contracts';
import { SalesSearchService } from './sales-search.service';
import type { ShippingRules } from '../storefront/shipping';
import { variantOptions } from '../catalog/variant-options';
import {
  customDomainUrl,
  DEFAULT_STOREFRONT_URL_TEMPLATE,
  storefrontUrl,
} from '../storefront/storefront-host';
import {
  activeCustomDomain,
  isIntegrationActive,
} from '../integrations/integration-state';
import { normalizeText, PendingLine } from './conversation-context';
import type { DeliveryPlan } from './delivery-plan';
import {
  chatOrderCheckoutKey,
  computeOrderDraftHash,
} from './order-draft-hash';

export type DeliveryQuote = Extract<DeliveryPlan, { kind: 'quote' }>;

const REFERENCE_RATE_NOTE =
  'Tarifa referencial: la cobertura se coordina antes del despacho.';

const CURRENCY_SYMBOLS: Record<string, string> = { PEN: 'S/' };

/** "S/ 98.90": the amount as buyers write it in the chat. */
export function moneyLabel(currency: string, cents: number): string {
  return `${CURRENCY_SYMBOLS[currency] ?? currency} ${(cents / 100).toFixed(2)}`;
}

const SERVICE_MODE_LABELS: Record<string, string> = {
  onsite: 'en el local',
  home: 'a domicilio',
  online: 'en línea',
};

/** "Servicio · 60 min · a domicilio": what the agent may state about a service, nothing more. */
export function serviceLabel(
  durationMinutes: number | null,
  mode: string | null,
): string {
  return [
    'Servicio',
    durationMinutes ? `${durationMinutes} min aprox.` : null,
    mode ? SERVICE_MODE_LABELS[mode] : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

const FACT_LIST_KEYS = [
  'useCases',
  'exclusions',
  'compatibility',
  'highlights',
  'benefits',
  'usage',
  'notes',
  'contents',
  'requirements',
] as const;
const FACT_TEXT_KEYS = [
  'returns',
  'digitalFormat',
  'license',
  'accessDuration',
  'size',
  'family',
  'intensity',
  'audience',
  'warranty',
  'coverage',
  'cancellation',
] as const;
const FACT_PAIR_KEYS = [
  { key: 'attributes', first: 'name', second: 'value' },
  { key: 'faqs', first: 'question', second: 'answer' },
] as const;
const FAQ_MAX_CHARS = 600;
const FACT_MAX_ITEMS = 20;
const FACT_MAX_CHARS = 400;
const DESCRIPTION_FULL_MAX_CHARS = 5000;

/** Buyer-facing product details as published on the store page, trimmed for the prompt. */
export function productFacts(details: unknown): Record<string, string | string[]> | undefined {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return undefined;
  const source = details as Record<string, unknown>;
  const text = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim().slice(0, FACT_MAX_CHARS) : null;
  const facts: Record<string, string | string[]> = {};
  for (const key of FACT_TEXT_KEYS) {
    const value = typeof source[key] === 'string' && source[key].trim() ? source[key].trim() : null;
    if (value) facts[key] = value;
  }
  for (const key of FACT_LIST_KEYS) {
    const items = Array.isArray(source[key])
      ? (source[key] as unknown[]).map(text).filter((item): item is string => Boolean(item))
      : [];
    if (items.length) facts[key] = ['requirements', 'exclusions', 'compatibility'].includes(key) ? items : items.slice(0, FACT_MAX_ITEMS);
  }
  const scent = Array.isArray(source.scent)
    ? (source.scent as unknown[]).flatMap((item) => {
        const entry = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
        const name = text(entry.name);
        const description = text(entry.description);
        return name ? [description ? `${name}: ${description}` : name] : [];
      })
    : [];
  if (scent.length) facts.scent = scent.slice(0, FACT_MAX_ITEMS);
  for (const { key, first, second } of FACT_PAIR_KEYS) {
    const items = Array.isArray(source[key])
      ? (source[key] as unknown[]).flatMap((item) => {
          const entry = item && typeof item === 'object' ? (item as Record<string, unknown>) : {};
          const a = text(entry[first]);
          const b = typeof entry[second] === 'string' ? entry[second].trim() : '';
          const limit = key === 'faqs' ? FAQ_MAX_CHARS : FACT_MAX_CHARS;
          return a && b ? [`${a}: ${b.slice(0, limit)}`] : [];
        })
      : [];
    if (items.length) facts[key] = items.slice(0, key === 'faqs' ? 10 : 20);
  }
  return Object.keys(facts).length ? facts : undefined;
}

/** Words the merchant says buyers use for the product; they weigh like its name in searches. */
export function productKeywords(details: unknown): string[] {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return [];
  const keywords = (details as Record<string, unknown>).keywords;
  return Array.isArray(keywords)
    ? keywords.filter((item): item is string => typeof item === 'string' && Boolean(item.trim())).slice(0, 20)
    : [];
}

export function placeLabel(place: {
  district: string;
  province: string;
}): string {
  return place.district === place.province
    ? place.district
    : `${place.district}, ${place.province}`;
}

/**
 * Product references written by the store: `Ref: P-{handle}` on product pages and
 * `• {qty} × {name} — {total} [P-{handle}:{variantId}]` per cart line.
 */
const CART_LINE =
  /^\s*•\s*(\d{1,3})\s*[×x]\s.*\[P-([a-z0-9][a-z0-9-]{0,99})(?::([a-z0-9]{10,40}))?\]\s*$/gim;
const PRODUCT_REF = /\bP-([a-z0-9][a-z0-9-]{0,99})/gi;
const MAX_REFS = 10;
/** Someone to talk to, as buyers name it. Matched against normalized text (lowercase, no accents). */
const HUMAN_TARGET =
  '(?:(?:una?|algun|alguna)\\s+)?(?:persona|humano|humana|ser humano|asesor|asesora|agente|operador|operadora|encargado|encargada|alguien|vendedor real|vendedora real)\\b';
const HUMAN_REQUEST = [
  new RegExp(`\\b(?:hablar|conversar|comunicarme|comunicar|contactarme|contactar|chatear|atenderme|atiendame)\\s+(?:con|por)\\s+${HUMAN_TARGET}`),
  new RegExp(`\\b(?:pasame|comunicame|conectame|derivame|transfiereme|comunicarme)\\s+(?:con|a)\\s+${HUMAN_TARGET}`),
  /\b(?:quiero|necesito|prefiero|me atiende|me puede atender|me atienda)\s+(?:un|una|algun|alguna)\s+(?:persona|humano|asesor|asesora|agente|operador|operadora|encargado|encargada)\b/,
  /\b(?:persona real|ser humano|atencion humana|atencion personalizada|agente humano|asesor humano|asesora humana|un humano)\b/,
  /\bno\s+quiero\s+(?:hablar\s+con\s+)?(?:un\s+)?(?:bot|robot)\b/,
  /\bhay alguien(?:\s+ahi)?\s*\??$/,
];
/** Words that say what the buyer wants to do, not which product they mean. */
const STOPWORDS = new Set([
  'hola',
  'buenas',
  'buenos',
  'dias',
  'tardes',
  'noches',
  'gracias',
  'quiero',
  'queria',
  'quisiera',
  'comprar',
  'compro',
  'comprarlo',
  'comprarla',
  'busco',
  'buscando',
  'necesito',
  'tienes',
  'tienen',
  'tiene',
  'hay',
  'venden',
  'vendes',
  'para',
  'por',
  'como',
  'cuanto',
  'cuesta',
  'precio',
  'una',
  'uno',
  'unos',
  'unas',
  'los',
  'las',
  'del',
  'que',
  'con',
  'sin',
  'este',
  'esta',
  'ese',
  'esa',
  'eso',
  'algo',
  'mas',
  'favor',
  'porfa',
  'interesa',
  'ver',
  'pedido',
  'pagar',
  'link',
  'pago',
  'foto',
  'fotos',
  'imagen',
  'eres',
  'bot',
  'robot',
  'humano',
  // Packing deixis — must not bias lexical/tsquery toward "solo" hits in copy
  'solo',
  'solamente',
  'unicamente',
  'nada',
  'unitario',
  'individual',
]);

/** Words that ask to browse the catalog rather than naming what to look for. */
const BROWSE_WORDS = new Set([
  'catalogo',
  'producto',
  'productos',
  'opcion',
  'opciones',
  'muestrame',
  'muestra',
  'ensename',
  'mostrar',
  'otros',
  'otras',
  'otro',
  'otra',
  'siguiente',
  'siguientes',
  'recomiendame',
  'recomienda',
  'recomiendas',
  'recomendacion',
  'recomendaciones',
  'ofrecen',
  'todo',
  'todos',
  'disponible',
  'disponibles',
  'modelos',
]);
const BROWSE_PAGE_SIZE = 3;
const BROWSE_BATCH_SIZE = 50;
/** A word of the product name weighs more than one found in its description or categories. */
const NAME_HIT_SCORE = 3;
/** Same "featured" order as the web store. */
const FEATURED_ORDER = [
  { sortOrder: 'asc' as const },
  { updatedAt: 'desc' as const },
];
const PRODUCT_VIEW_INCLUDE = {
  variants: true,
  channelListings: { select: { channel: true, isPublished: true } },
  components: {
    select: {
      quantity: true,
      component: {
        select: {
          status: true,
          stockUnlimited: true,
          stockQty: true,
          channelListings: { select: { channel: true, isPublished: true } },
        },
      },
    },
  },
  media: {
    where: { kind: 'image' },
    orderBy: { sortOrder: 'asc' as const },
    take: 1,
    select: { url: true },
  },
};

function queryTokens(text: string): string[] {
  return normalizeText(text)
    .split(/\s+/)
    .map((token) => token.replace(/[^\p{L}\p{N}]/gu, ''))
    .filter((token) => token.length > 2 && !STOPWORDS.has(token));
}

/** Singular candidates so "perfumes" meets "perfume" and "colores" meets "color". */
function wordForms(word: string): string[] {
  const forms = [word];
  if (word.length > 3 && word.endsWith('s')) forms.push(word.slice(0, -1));
  if (word.length > 4 && word.endsWith('es')) forms.push(word.slice(0, -2));
  return forms;
}

function sameWord(a: string, b: string): boolean {
  const forms = wordForms(b);
  return wordForms(a).some((form) => forms.includes(form));
}

function wordsOf(text: string): string[] {
  return normalizeText(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 2 && !STOPWORDS.has(word));
}

export type CatalogOverview = {
  total: number;
  /** Categories by product count; `names` keeps every spelling stored for that category. */
  categories: Array<{ label: string; names: string[]; count: number }>;
  /** Published web store, or null when it is not public. */
  storeUrl: string | null;
};

export type BrowseRequest =
  | { kind: 'more' }
  | { kind: 'category'; category: CatalogOverview['categories'][number] }
  | { kind: 'categories' }
  | { kind: 'more-categories' }
  | { kind: 'sample' }
  | { kind: 'gift' }
  | { kind: 'catalog' };

export type OrderLine = {
  product: CatalogProductView;
  variant?: CatalogProductView['variants'][number];
  quantity: number;
};

export type ProductRef = {
  handle: string;
  variantId: string | null;
  quantity: number;
  /** True when it comes from a cart line, i.e. the buyer sent a full order. */
  fromCart: boolean;
};

/** `shadow` = AI Core evaluation without customer send or live commerce. */
export type AgentRuntimeMode = 'production' | 'playground' | 'shadow';

export type AgentToolName =
  | 'search_catalog'
  | 'get_product_availability'
  | 'lookup_faq'
  | 'list_promotions'
  | 'create_order'
  | 'create_payment_link'
  | 'quote_shipping'
  | 'escalate'
  /** Playground / audit: product photo that Meta would send after the text. */
  | 'send_product_image';
// Read tools and backend state traces share the existing audit contract.

/** Buyer-facing snapshot of a coupon that is active and inside its date window. */
export type PublishedDiscountView = {
  id: string;
  label: string;
  /** One-line Spanish summary the agent may quote (no invented %). */
  summary: string;
  method: 'CODE' | 'AUTOMATIC';
  /** Present only for CODE coupons the buyer can type at checkout. */
  code: string | null;
};

export type AgentToolTrace = {
  name: AgentToolName | 'select_variant' | 'search_products' | 'get_product' | 'get_price' | 'check_inventory' | 'get_product_variants' | 'calculate_shipping' | 'get_commercial_policy' | 'get_order_status' | 'update_order_draft';
  status: 'ok' | 'error' | 'skipped';
  summary: string;
  data?: Record<string, unknown>;
};

export type CatalogProductView = {
  id: string;
  handle: string;
  name: string;
  brand?: string | null;
  descriptionShort: string | null;
  /** Long store description, trimmed for the prompt. */
  descriptionFull?: string | null;
  /** Product line inside the brand. */
  line?: string | null;
  /** Merchant-written facts (size, notes, usage...): the only product details the seller may state. */
  facts?: Record<string, string | string[]>;
  /** Search synonyms; never shown to the buyer. */
  keywords?: string[];
  /** Rank from the tenant-wide indexed search, before loading this bounded candidate. */
  searchRank?: number;
  basePriceCents: number;
  /** Struck-through price shown in the store, only when it is above the current price. */
  compareAtPriceLabel?: string | null;
  currency: string;
  categories: string[];
  isAvailable: boolean;
  stockUnlimited: boolean;
  stockQty: number | null;
  stockLabel: string;
  priceLabel: string;
  /** Services are booked and paid without shipping; the business confirms the schedule. */
  isService: boolean;
  /** Digital products are never shipped: the access is sent once the payment is confirmed. */
  isDigital?: boolean;
  /** Product page in the published store, or null when the store is not public. */
  productUrl: string | null;
  /** Main product photo (first gallery image, else the first variant image). */
  imageUrl: string | null;
  variants: Array<{
    id: string;
    label: string;
    priceCents: number;
    priceLabel: string;
    stockLabel: string;
    stockQty?: number | null;
    isAvailable: boolean;
  }>;
};

@Injectable()
export class SalesAgentToolsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersService: OrdersService,
    private readonly config: ConfigService,
    @Optional() private readonly payments?: PaymentsService,
    @Optional() private readonly semantic?: SalesSearchService,
    @Optional() private readonly commerceSync?: CommerceSyncService,
    @Optional() private readonly accounts?: MerchantAccountsService,
  ) {}

  /**
   * Flow B checkout link is available when Mercado Pago is connected,
   * or the non-production mock provider is allowed.
   */
  async canCreatePaymentLink(tenantId: string): Promise<boolean> {
    if (!this.payments) return true;
    const status = await this.payments.providerStatus(tenantId);
    return status.provider !== 'none';
  }

  private async manualCheckout(tenantId: string) {
    const methods = await this.accounts?.manualMethods(tenantId);
    if (!methods?.length) return [];
    const provider = await this.payments?.providerStatus(tenantId);
    if (provider?.provider === 'mercadopago') return [];
    return methods.flatMap((method) => {
      switch (method.kind) {
        case 'yape_qr':
          return method.qrImage ? [{ label: 'Yape', method }] : [];
        case 'plin_qr':
          return method.qrImage ? [{ label: 'Plin', method }] : [];
        case 'bank_transfer':
          return method.bankAccounts?.some((account) => account.account || account.cci)
            ? [{ label: 'transferencia bancaria', method }] : [];
        default:
          return [];
      }
    });
  }

  async supportsChatPaymentQr(tenantId: string, channelId?: string | null): Promise<boolean> {
    return (await this.channelKind(tenantId, channelId)) === ProductChannelKind.WHATSAPP;
  }

  extractProductRefs(text: string): ProductRef[] {
    const refs = new Map<string, ProductRef>();
    for (const match of text.matchAll(CART_LINE)) {
      const handle = match[2].toLowerCase();
      const variantId = match[3] ?? null;
      refs.set(`${handle}:${variantId ?? ''}`, {
        handle,
        variantId,
        quantity: Math.min(Math.max(Number(match[1]), 1), 99),
        fromCart: true,
      });
    }
    for (const match of text.matchAll(PRODUCT_REF)) {
      const handle = match[1].toLowerCase();
      if (![...refs.values()].some((ref) => ref.handle === handle)) {
        refs.set(`${handle}:`, {
          handle,
          variantId: null,
          quantity: 1,
          fromCart: false,
        });
      }
    }
    return [...refs.values()].slice(0, MAX_REFS);
  }

  /**
   * Search the full tenant catalog in PostgreSQL, then load only bounded candidates
   * and the buyer's explicit references. Prices and stock are never cached.
   */
  async listAvailableProducts(
    tenantId: string,
    referencedHandles: string[] = [],
    contextIds: string[] = [],
    inboundText = '',
    channelId?: string | null,
  ): Promise<CatalogProductView[]> {
    const channel = await this.channelKind(tenantId, channelId);
    const visible = channelProductWhere(tenantId, channel);
    const tokens = queryTokens(inboundText).filter((token) => !BROWSE_WORDS.has(token));
    const [lexicalIds, semanticIds] = await Promise.all([searchCatalogIds(this.prisma, tenantId, tokens, {
      status: ProductStatus.ACTIVE,
      channel,
      maxPriceCents: maximumPrice(inboundText),
    }), this.semantic?.candidates(tenantId, inboundText, 'product') ?? Promise.resolve([])]);
    const ids = [...new Set([...lexicalIds, ...semanticIds])].sort((a, b) => {
      const rank = (id: string) => [lexicalIds, semanticIds].reduce((sum, list) => sum + (list.includes(id) ? 1 / (60 + list.indexOf(id)) : 0), 0);
      return rank(b) - rank(a);
    });
    const pinned = [
      ...(referencedHandles.length
        ? [{ handle: { in: referencedHandles } }]
        : []),
      ...(contextIds.length ? [{ id: { in: contextIds } }] : []),
    ];
    // Without query tokens, do not dump the featured slice of the whole catalog —
    // that made every new chat recommend the same top products. Pin context only;
    // browse uses browseProducts / catalogOverview instead.
    const [products, referenced, base] = await Promise.all([
      tokens.length
        ? this.prisma.product.findMany({
            where: { ...visible, id: { in: ids } },
            include: PRODUCT_VIEW_INCLUDE,
            take: CATALOG_CANDIDATES,
            orderBy: FEATURED_ORDER,
          })
        : Promise.resolve([]),
      pinned.length
        ? this.prisma.product.findMany({
            where: { ...visible, OR: pinned },
            include: PRODUCT_VIEW_INCLUDE,
            take: 40,
          })
        : Promise.resolve([]),
      this.storeBase(tenantId),
    ]);
    const byId = new Map(
      [...referenced, ...products].map((product) => [product.id, product]),
    );
    const maxPrice = maximumPrice(inboundText);
    return [...byId.values()]
      .map((product) => ({
        ...this.toStoreView(product, base),
        ...(ids.includes(product.id)
          ? { searchRank: ids.length - ids.indexOf(product.id) }
          : {}),
      }))
      .filter((product) => {
        const pinned =
          contextIds.includes(product.id) ||
          referencedHandles.includes(product.handle);
        // Stock-zero rows can keep DB isAvailable=true; never feed them to recommenders.
        if (!pinned && !product.isAvailable) return false;
        if (
          !pinned &&
          maxPrice !== undefined &&
          product.basePriceCents > maxPrice
        ) {
          return false;
        }
        return true;
      });
  }

  /** Hydration for function calls/references; a vector payload never supplies facts. */
  async getProducts(tenantId: string, ids: string[], channelId?: string | null): Promise<CatalogProductView[]> {
    const channel = await this.channelKind(tenantId, channelId);
    const [rows, base] = await Promise.all([
      this.prisma.product.findMany({ where: { ...channelProductWhere(tenantId, channel), id: { in: ids.slice(0, 12) } }, include: PRODUCT_VIEW_INCLUDE }),
      this.storeBase(tenantId),
    ]);
    return rows.map((row) => this.toStoreView(row, base));
  }

  async findDraftEditSku(tenantId: string, title: string, channelId?: string | null) {
    const channel = await this.channelKind(tenantId, channelId);
    const base = title.replace(/\s+\([^()]+\)$/, '');
    const products = await this.prisma.product.findMany({
      where: {
        ...channelProductWhere(tenantId, channel), kind: 'PRODUCT',
        OR: [...new Set([title, base])].map((name) => ({ name: { equals: name, mode: 'insensitive' } })),
      },
      select: { id: true, name: true, variants: true },
      take: 13,
    });
    if (products.length > 12) return null;
    const matches = products.flatMap((product) => {
      const variants = product.variants.length ? product.variants : [null];
      return variants.flatMap((variant) => {
        const skuTitle = draftSkuTitle(product.name, variant ?? undefined);
        return normalizeText(skuTitle) === normalizeText(title)
          ? [{ productId: product.id, variantId: variant?.id ?? null, title: skuTitle }]
          : [];
      });
    });
    return matches.length === 1 ? matches[0] : null;
  }

  quoteChatDraftEdit(scope: ChatDraftScope, edit: ChatDraftEdit | null) {
    return this.ordersService.quoteChatDraftEdit(scope, edit);
  }

  confirmChatDraftEdit(scope: ChatDraftScope, edit: ChatDraftEdit, offer: ChatDraftOffer, expiresAt: number,
    assertOwned?: () => Promise<void>) {
    return this.ordersService.confirmChatDraftEdit(scope, edit, offer, expiresAt, assertOwned);
  }

  async existingOrder(tenantId: string, conversationId: string | null | undefined, orderId: string) {
    if (!conversationId) return null;
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId, conversationId },
      select: {
        id: true, code: true, status: true, totalCents: true, currency: true,
        expiresAt: true, delivery: true, paymentState: true,
        events: {
          where: { status: 'partially_refunded' },
          orderBy: { refundedCents: 'desc' },
          take: 1,
          select: { refundedCents: true },
        },
        items: { orderBy: { id: 'asc' }, select: { productId: true, title: true, quantity: true } },
        payments: {
          where: { tenantId, flow: 'COMMERCE_CHECKOUT' },
          take: 1,
          orderBy: { createdAt: 'desc' },
          select: { status: true, checkoutUrl: true },
        },
      },
    });
    if (!order) return null;
    const delivery = order.delivery && typeof order.delivery === 'object' && !Array.isArray(order.delivery)
      ? order.delivery
      : null;
    const payment = order.payments[0];
    const inventoryReview = order.paymentState === INVENTORY_REVIEW_STATE;
    const refundPending = order.paymentState === INVENTORY_REFUND_PENDING_STATE;
    const refunded = order.status === 'CANCELLED' && order.paymentState === 'refunded';
    const canPay = order.status === 'PENDING_PAYMENT' &&
      !inventoryReview &&
      !refundPending &&
      (!order.expiresAt || order.expiresAt.getTime() > Date.now()) &&
      payment?.status === 'PENDING';
    return {
      id: order.id, status: order.status, orderRef: order.code,
      ...(inventoryReview ? { inventoryReview } : {}),
      ...(refundPending || refunded ? { refundState: refundPending ? 'pending' as const : 'refunded' as const } : {}),
      ...(refundPending && order.events[0]?.refundedCents ? {
        partialRefundLabel: moneyLabel(order.currency, order.events[0].refundedCents),
      } : {}),
      checkoutUrl: canPay ? payment.checkoutUrl ?? undefined : undefined,
      totalLabel: moneyLabel(order.currency, order.totalCents),
      items: order.items,
      destination: delivery && typeof delivery.district === 'string' &&
        typeof delivery.province === 'string' && typeof delivery.department === 'string'
        ? { district: delivery.district, province: delivery.province, department: delivery.department }
        : null,
    };
  }

  /**
   * Active coupons inside their vigencia window — the only discounts the seller may offer.
   * Product sale prices (compareAt) stay on each catalog row, not here.
   */
  async listActivePublishedDiscounts(
    tenantId: string,
    now = new Date(),
  ): Promise<{ discounts: PublishedDiscountView[]; trace: AgentToolTrace }> {
    const rows = await this.prisma.coupon.findMany({
      where: {
        tenantId,
        isActive: true,
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        ],
      },
      orderBy: [{ method: 'asc' }, { updatedAt: 'desc' }],
      take: 12,
    });
    const discounts = rows.map((coupon) => ({
      id: coupon.id,
      label: coupon.label,
      summary: this.couponSummary(coupon),
      method: coupon.method as 'CODE' | 'AUTOMATIC',
      code: coupon.method === 'CODE' ? coupon.code : null,
    }));
    return {
      discounts,
      trace: {
        name: 'list_promotions',
        status: discounts.length ? 'ok' : 'skipped',
        summary: discounts.length
          ? `${discounts.length} descuento(s) activo(s) consultado(s)`
          : 'Sin descuentos publicados y activos',
        data: {
          count: discounts.length,
          ids: discounts.map((d) => d.id),
        },
      },
    };
  }

  private couponSummary(coupon: {
    kind: string;
    value: number;
    label: string;
    method: string;
    code: string;
    buyQuantity: number | null;
    getQuantity: number | null;
    note: string | null;
  }): string {
    const benefit =
      coupon.kind === 'PERCENT'
        ? `${coupon.value}% de descuento`
        : coupon.kind === 'FIXED'
          ? `${moneyLabel('PEN', coupon.value)} de descuento`
          : coupon.kind === 'FREE_SHIPPING'
            ? 'envío gratis'
            : coupon.kind === 'BUY_X_GET_Y'
              ? `lleva ${coupon.buyQuantity ?? 0} y obtén ${coupon.getQuantity ?? 0}`
              : coupon.label;
    const how =
      coupon.method === 'CODE'
        ? `con el código ${coupon.code}`
        : 'automático al comprar';
    const note = coupon.note?.trim() ? ` (${coupon.note.trim()})` : '';
    return `${coupon.label}: ${benefit} ${how}${note}`;
  }

  /**
   * Cancel an unpaid chat order (DRAFT / PENDING_PAYMENT) when the buyer asks.
   * Playground/shadow dry-run IDs are acknowledged without a DB write.
   */
  async cancelUnpaidChatOrder(params: {
    tenantId: string;
    conversationId?: string | null;
    orderId: string;
    mode: AgentRuntimeMode;
  }): Promise<
    | { ok: true; orderId: string; dryRun?: boolean }
    | { ok: false; paid?: boolean }
    | null
  > {
    if (params.mode === 'playground' || params.mode === 'shadow') {
      return { ok: true, orderId: params.orderId, dryRun: true };
    }
    if (!params.conversationId) return null;
    const order = await this.prisma.order.findFirst({
      where: {
        id: params.orderId,
        tenantId: params.tenantId,
        conversationId: params.conversationId,
      },
      include: { items: true },
    });
    if (!order) return null;
    if (['PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED'].includes(order.status)) {
      return { ok: false, paid: true };
    }
    if (order.status === 'CANCELLED') return { ok: true, orderId: order.id };
    if (!['DRAFT', 'PENDING_PAYMENT'].includes(order.status)) {
      return { ok: false };
    }
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} AND "tenantId" = ${params.tenantId} FOR UPDATE`;
      const fresh = await tx.order.findFirstOrThrow({
        where: { id: order.id, tenantId: params.tenantId },
        include: { items: true },
      });
      if ([INVENTORY_REVIEW_STATE, INVENTORY_REFUND_PENDING_STATE].includes(fresh.paymentState ?? '')) {
        return { ok: false, paid: true } as const;
      }
      if (['DRAFT', 'PENDING_PAYMENT'].includes(fresh.status)) {
        await releaseOrder(tx, fresh, 'Cancelado por el comprador en el chat');
      } else if (fresh.status !== 'CANCELLED') {
        return { ok: false, paid: true } as const;
      }
      return { ok: true, orderId: fresh.id } as const;
    });
  }

  /** Category counts of the whole available catalog, used to summarize it instead of listing it. */
  async catalogOverview(tenantId: string, channelId?: string | null): Promise<CatalogOverview> {
    const channel = await this.channelKind(tenantId, channelId);
    const [rows, storeUrl] = await Promise.all([
      this.prisma.$queryRaw<Array<{ total: number; categories: Array<{ label: string; names: string[]; count: number }> }>>(Prisma.sql`
        WITH available AS (
          SELECT categories FROM "Product" p
          WHERE p."tenantId" = ${tenantId} AND p.status = 'ACTIVE'::"ProductStatus"
            AND EXISTS (
              SELECT 1 FROM "ProductChannelListing" l
              WHERE l."productId" = p.id AND l.channel = ${channel}::"ProductChannelKind" AND l."isPublished" = true)
        ), facets AS (
          SELECT lower(translate(trim(category), 'áéíóúüñ', 'aeiouun')) AS key,
            min(trim(category)) AS label, array_agg(DISTINCT category) AS names, count(*)::int AS count
          FROM available CROSS JOIN LATERAL (SELECT DISTINCT unnest(categories) AS category) c
          WHERE trim(category) <> '' GROUP BY key
        )
        SELECT (SELECT count(*)::int FROM available) AS total,
          coalesce((SELECT jsonb_agg(to_jsonb(facets) - 'key' ORDER BY facets.count DESC, facets.label) FROM facets), '[]'::jsonb) AS categories`),
      this.storeBase(tenantId),
    ]);
    return {
      total: rows[0]?.total ?? 0,
      categories: rows[0]?.categories ?? [],
      storeUrl,
    };
  }

  /**
   * Whether the buyer asks to browse ("ver la tienda", "tienen perfumes?", "ver más")
   * rather than naming a product. Any extra descriptive word ("perfume floral") keeps the
   * regular search, which ranks by those words.
   */
  browseRequest(text: string, overview: CatalogOverview): BrowseRequest | null {
    const normalized = normalizeText(text)
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
      .replace(/^(?:hola+|buenas(?: tardes| noches)?|buenos dias|buen dia)\s+/, '')
      .replace(/^(?:a ver|haber)\s+(?=muestrame\b|ensename\b)/, '')
      .replace(/\bq\b/g, 'que')
      .replace(/\s+por favor$/, '');
    const tokens = queryTokens(normalized).filter(
      (token) => !BROWSE_WORDS.has(token),
    );
    if (/^(?:(?:que|cuales) categorias(?: (?:hay|tienes|tienen|manejan|ofrecen))?|(?:quiero ver|ver|muestrame|ensename|dime|lista) (?:todas )?(?:las )?categorias|todas las categorias|(?:que|cuales) (?:tipos|clases) de productos (?:hay|tienes|tienen))$/.test(normalized)) {
      return { kind: 'categories' };
    }
    if (/^(?:(?:solo|solamente) estoy (?:mirando|viendo|curioseando)|estoy (?:mirando|curioseando)|(?:si |dale )?(?:muestrame|ensename|dame)(?: (?:algo|algunas opciones|algunos productos|opciones|productos|lo que tienes))?|quiero ver (?:el catalogo|algunas opciones|algunos productos|productos|opciones)|(?:el )?catalogo(?: completo)?|(?:recomiendame|sugiereme) algo)$/.test(normalized)) {
      return { kind: 'sample' };
    }
    if (/^(?:(?:busco|quiero|necesito|recomiendame) (?:algo para regalar|un regalo)(?: que me recomiendas)?|es para regalar|para regalar|es un regalo)$/.test(normalized)) {
      return { kind: 'gift' };
    }
    if (/^(?:que (?:tienes|tienen|hay) disponibles?|(?:(?:dame|muestrame|ensename|quiero ver|ayudame a ver|ver) )?(?:las |otras )?alternativas)$/.test(normalized)) {
      return { kind: normalized.endsWith('alternativas') ? 'more' : 'sample' };
    }
    if (/^(?:(?:quiero ver|muestrame|ensename) )?mas categorias$/.test(normalized)) {
      return { kind: 'more-categories' };
    }
    if (
      /\b(ver mas|mas opciones|otr[oa]s|que mas (tienen|hay)|mas productos|siguientes)\b/.test(
        normalized,
      ) && !tokens.length
    ) {
      return { kind: 'more' };
    }
    const scored = overview.categories
      .map((category) => {
        const words = category.names.flatMap(wordsOf);
        return {
          category,
          hits: tokens.filter((token) =>
            words.some((word) => sameWord(token, word)),
          ),
        };
      })
      .filter((item) => item.hits.length > 0)
      .sort(
        (a, b) =>
          b.hits.length - a.hits.length || b.category.count - a.category.count,
      );
    const best = scored[0];
    if (best && tokens.every((token) => best.hits.includes(token))) {
      return { kind: 'category', category: best.category };
    }
    // "muéstrame el producto" is presentation of the current SKU, not a catalog dump.
    if (/\b(?:el|la|ese|esta|este|esa)\s+producto\b/.test(normalized)) {
      return null;
    }
    const asksCatalog =
      /\b(productos?|catalogo|que (tienen|venden|hay|ofrecen)|recomiend\w*|opciones|muestrame|ensename)\b/.test(
        normalized,
      );
    return asksCatalog && !tokens.length ? { kind: 'catalog' } : null;
  }

  /**
   * Next products to present while browsing, in the store's featured order, skipping the
   * ones already shown in this chat. `remaining` counts what is left after this page.
   */
  async browseProducts(
    tenantId: string,
    options: { categoryNames?: string[]; excludeIds?: string[]; channelId?: string | null },
  ): Promise<{ products: CatalogProductView[]; remaining: number }> {
    const channel = await this.channelKind(tenantId, options.channelId);
    const where = {
      ...channelProductWhere(tenantId, channel),
      ...(options.categoryNames?.length
        ? { categories: { hasSome: options.categoryNames } }
        : {}),
      ...(options.excludeIds?.length
        ? { id: { notIn: options.excludeIds } }
        : {}),
    };
    const base = await this.storeBase(tenantId);
    const products: CatalogProductView[] = [];
    let cursor: string | undefined;
    // Look for one extra sellable product so unavailable rows cannot create a false next page.
    while (products.length <= BROWSE_PAGE_SIZE) {
      const rows = await this.prisma.product.findMany({
        where,
        include: PRODUCT_VIEW_INCLUDE,
        orderBy: [...FEATURED_ORDER, { id: 'asc' }],
        take: BROWSE_BATCH_SIZE,
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      });
      products.push(...rows.map((product) => this.toStoreView(product, base))
        .filter((product) => product.isAvailable));
      if (rows.length < BROWSE_BATCH_SIZE) break;
      cursor = rows[rows.length - 1].id;
    }
    return {
      products: products.slice(0, BROWSE_PAGE_SIZE),
      remaining: products.length > BROWSE_PAGE_SIZE ? 1 : 0,
    };
  }

  private async storeBase(tenantId: string): Promise<string | null> {
    const storefront = await this.prisma.storefront.findUnique({
      where: { tenantId },
      select: { status: true, tenant: { select: { slug: true } } },
    });
    if (storefront?.status !== 'PUBLISHED') return null;
    if (!(await isIntegrationActive(this.prisma, tenantId, 'store')))
      return null;
    const template =
      this.config.get<string>('STOREFRONT_URL_TEMPLATE') ??
      DEFAULT_STOREFRONT_URL_TEMPLATE;
    const domain = await activeCustomDomain(this.prisma, tenantId);
    return (
      domain
        ? customDomainUrl(template, domain)
        : storefrontUrl(template, storefront.tenant.slug)
    ).replace(/\/$/, '');
  }

  /** Conversation channel -> catalog channel; no channel (playground) behaves as WhatsApp. */
  private async channelKind(tenantId: string, channelId?: string | null): Promise<ProductChannelKind> {
    if (!channelId) return ProductChannelKind.WHATSAPP;
    const channel = await this.prisma.channel.findFirst({
      where: { id: channelId, tenantId },
      select: { type: true },
    });
    return conversationChannelKind(channel?.type);
  }

  private toStoreView(
    product: Omit<Parameters<SalesAgentToolsService['toView']>[0], 'isAvailable' | 'components'> & {
      status: ProductStatus;
      channelListings: Array<{ channel: ProductChannelKind; isPublished: boolean }>;
      components?: Array<{
        quantity: number;
        component: { status: ProductStatus; stockUnlimited: boolean; stockQty: number | null };
      }>;
    },
    base: string | null,
  ): CatalogProductView {
    return {
      ...this.toView({
        ...product,
        isAvailable: derivedIsAvailable(product.status),
        components: product.components?.map((row) => ({
          quantity: row.quantity,
          component: {
            isAvailable: derivedIsAvailable(row.component.status),
            stockUnlimited: row.component.stockUnlimited,
            stockQty: row.component.stockQty,
          },
        })),
      }),
      productUrl:
        base && listingPublished(product.channelListings, ProductChannelKind.STORE)
          ? `${base}/producto/${encodeURIComponent(product.handle)}`
          : null,
    };
  }

  searchCatalog(
    inboundText: string,
    products: CatalogProductView[],
    refs: ProductRef[] = [],
  ): { matches: CatalogProductView[]; trace: AgentToolTrace } {
    const query = normalizeText(inboundText);
    const tokens = queryTokens(inboundText);
    const referenced = refs
      .map((ref) => products.find((product) => product.handle === ref.handle))
      .filter((product): product is CatalogProductView => Boolean(product))
      .filter((product, index, list) => list.indexOf(product) === index);

    if (referenced.length) {
      return {
        matches: referenced,
        trace: {
          name: 'search_catalog',
          status: 'ok',
          summary: `Productos referenciados: ${referenced.map((item) => item.name).join(', ')}`,
          data: {
            matchIds: referenced.map((item) => item.id),
            count: referenced.length,
            byReference: true,
          },
        },
      };
    }

    // Recommendations never surface sold-out SKUs (DB flag may still be true with 0 stock).
    // Explicit cart/refs above keep the referenced row so checkout can say it is exhausted.
    const sellable = products.filter((product) => product.isAvailable);
    const scored = sellable
      .map((product) => {
        const nameWords = wordsOf(
          [product.name, product.brand ?? '', ...(product.keywords ?? [])].join(' '),
        );
        const haystack = normalizeText(
          [
            product.name,
            product.handle,
            product.brand ?? '',
            product.line ?? '',
            product.descriptionShort ?? '',
            product.descriptionFull ?? '',
            ...Object.values(product.facts ?? {}).flat(),
            product.categories.join(' '),
            ...product.variants.flatMap((variant) => [
              variant.label,
              variant.priceLabel,
            ]),
          ].join(' '),
        );
        const score = tokens.reduce((acc, token) => {
          if (nameWords.some((word) => sameWord(token, word))) {
            return acc + NAME_HIT_SCORE;
          }
          return wordForms(token).some((form) => haystack.includes(form))
            ? acc + 1
            : acc;
        }, 0);
        return { product, score: score + (product.searchRank ?? 0) / CATALOG_CANDIDATES };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score);
    const best = scored[0]?.score ?? 0;
    let matches = scored
      .filter((item) => item.score * 2 >= best)
      .slice(0, 3)
      .map((item) => item.product);

    const asksCatalog =
      /tienda?|catalogo|que\s+tienen|que\s+venden|recomend/.test(query);
    if (!matches.length && asksCatalog && sellable.length && tokens.every((token) => BROWSE_WORDS.has(token))) {
      matches = sellable.slice(0, 3);
    }

    return {
      matches,
      trace: {
        name: 'search_catalog',
        status: matches.length ? 'ok' : 'skipped',
        summary: matches.length
          ? `Tienda: ${matches.map((item) => item.name).join(', ')}`
          : 'Sin coincidencias en la tienda',
        data: {
          matchIds: matches.map((item) => item.id),
          count: matches.length,
          browseFallback: Boolean(!tokens.length || asksCatalog),
        },
      },
    };
  }

  getAvailability(product: CatalogProductView): AgentToolTrace {
    const variantSummary = product.variants.length
      ? ` · variantes: ${product.variants
          .slice(0, 3)
          .map((variant) => `${variant.label} (${variant.priceLabel})`)
          .join(', ')}`
      : '';
    return {
      name: 'get_product_availability',
      status: 'ok',
      summary: `${product.name}: ${product.priceLabel} · ${product.stockLabel}${variantSummary}`,
      data: {
        productId: product.id,
        priceCents: product.basePriceCents,
        currency: product.currency,
        stockUnlimited: product.stockUnlimited,
        stockQty: product.stockQty,
        isAvailable: product.isAvailable,
        variants: product.variants,
      },
    };
  }

  lookupFaqs(
    inboundText: string,
    faqs: Array<{
      id: string;
      question: string;
      answer: string;
      tags: string[];
      topic?: string | null;
    }>,
    retrievedIds: string[] = [],
  ): {
    matches: Array<{ id: string; question: string; answer: string }>;
    trace: AgentToolTrace;
  } {
    const query = inboundText.toLowerCase();
    const tokens = query
      .split(/\s+/)
      .map((token) => token.replace(/[^\p{L}\p{N}]/gu, ''))
      .filter((token) => token.length > 2);
    const topicHint = this.inferFaqTopic(query);

    const scored = faqs
      .map((faq) => {
        const haystack =
          `${faq.topic ?? ''} ${faq.question} ${faq.answer} ${faq.tags.join(' ')}`.toLowerCase();
        const score = tokens.reduce(
          (acc, token) => (haystack.includes(token) ? acc + 1 : acc),
          0,
        );
        const questionBoost = tokens.some((token) =>
          faq.question.toLowerCase().includes(token),
        )
          ? 2
          : 0;
        const topicBoost =
          topicHint && faq.topic === topicHint ? 3 : 0;
        return {
          faq,
          score:
            score +
            questionBoost +
            topicBoost +
            (retrievedIds.includes(faq.id) ? 5 : 0),
        };
      })
      .filter((item) => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)
      .map((item) => ({
        id: item.faq.id,
        question: item.faq.question,
        answer: item.faq.answer,
      }));

    return {
      matches: scored,
      trace: {
        name: 'lookup_faq',
        status: scored.length ? 'ok' : 'skipped',
        summary: scored.length
          ? `FAQs: ${scored.map((item) => item.question).join(' · ')}`
          : 'Sin FAQs relevantes',
        data: {
          matchIds: scored.map((item) => item.id),
          count: scored.length,
        },
      },
    };
  }

  /** Order lines for referenced cart items, priced from the catalog (never from the message). */
  orderLinesFromRefs(
    refs: ProductRef[],
    products: CatalogProductView[],
  ): OrderLine[] {
    return refs
      .filter((ref) => ref.fromCart)
      .flatMap((ref) => {
        const product = products.find((item) => item.handle === ref.handle);
        if (!product) return [];
        const variant = ref.variantId
          ? product.variants.find((item) => item.id === ref.variantId)
          : undefined;
        if (ref.variantId && !variant) return [];
        return [{ product, variant, quantity: ref.quantity }];
      });
  }

  /** The business's shipping settings; they apply with or without the store add-on. */
  async shippingRules(tenantId: string): Promise<ShippingRules | null> {
    return this.prisma.storefront.findUnique({
      where: { tenantId },
      select: {
        deliveryEnabled: true,
        freeShippingFromCents: true,
        pickupEnabled: true,
        pickupAddress: true,
        shippingOriginUbigeo: true,
        carrierRates: true,
      },
    });
  }

  subtotalCents(lines: OrderLine[]): number {
    return lines.reduce(
      (sum, line) =>
        sum +
        Math.max(1, line.quantity) *
          (line.variant?.priceCents ?? line.product.basePriceCents),
      0,
    );
  }

  /** Lines a previous turn left waiting for delivery, re-read from the current catalog. */
  orderLinesFromPending(
    pending: PendingLine[],
    products: CatalogProductView[],
  ): OrderLine[] {
    const lines = pending.flatMap((line): OrderLine[] => {
      const product = products.find((item) => item.id === line.productId);
      if (!product?.isAvailable) return [];
      const variant = line.variantId
        ? product.variants.find((item) => item.id === line.variantId)
        : undefined;
      if (line.variantId && !variant?.isAvailable) return [];
      return [{ product, variant, quantity: line.quantity }];
    });
    return lines.length === pending.length ? lines : [];
  }

  /** Allocate tracked units across lines in cart order, including shared product stock. */
  availablePendingQuantities(lines: OrderLine[]): number[] {
    const remaining = new Map<string, number>();
    return lines.map(({ product, variant, quantity }) => {
      if (product.isService || product.isDigital) return quantity;
      const variantStock = variant?.stockQty;
      const stock = variantStock ?? (product.stockUnlimited ? null : product.stockQty);
      if (stock == null) return quantity;
      const key = variant && variantStock != null
        ? `variant:${variant.id}`
        : `product:${product.id}`;
      const available = remaining.get(key) ?? Math.max(0, stock);
      const allocated = Math.min(quantity, available);
      remaining.set(key, available - allocated);
      return allocated;
    });
  }

  /** Trace of the delivery step; an `ask` stores the lines so the next turn can finish the order. */
  deliveryTrace(plan: DeliveryPlan, lines: OrderLine[]): AgentToolTrace {
    const currency = lines[0]?.product.currency ?? 'PEN';
    if (plan.kind === 'quote') {
      const where = plan.place ? ` a ${placeLabel(plan.place)}` : '';
      return {
        name: 'quote_shipping',
        status: 'ok',
        summary: `${plan.charge.label}${where}: ${plan.charge.free ? 'gratis' : moneyLabel(currency, plan.charge.cents)}`,
        data: {
          mode: plan.charge.mode,
          cents: plan.charge.cents,
          free: plan.charge.free,
          ubigeo: plan.place?.code ?? null,
        },
      };
    }
    if (plan.kind === 'unavailable') {
      return {
        name: 'quote_shipping',
        status: 'skipped',
        summary: 'No hay una tarifa de envío para el distrito indicado',
        data: { ubigeo: plan.place.code },
      };
    }
    if (plan.kind === 'ask') {
      return {
        name: 'quote_shipping',
        status: 'skipped',
        summary: plan.candidates.length
          ? 'Distrito con varios homónimos: se pidió distrito y provincia'
          : 'Se pidió el distrito de entrega para cotizar el envío',
        data: {
          awaitingDelivery: true,
          lines: lines.map((line) => ({
            productId: line.product.id,
            variantId: line.variant?.id ?? null,
            quantity: Math.max(1, line.quantity),
            quotedUnitCents: line.variant?.priceCents ?? line.product.basePriceCents,
          })),
        },
      };
    }
    return {
      name: 'quote_shipping',
      status: 'skipped',
      summary:
        'Sin formas de entrega configuradas: la entrega se coordina en el chat',
    };
  }

  async createOrderWithOptionalLink(params: {
    tenantId: string;
    mode: AgentRuntimeMode;
    lines: OrderLine[];
    conversationId?: string | null;
    customerName?: string | null;
    customerPhone?: string | null;
    createPaymentLink: boolean;
    delivery?: DeliveryQuote;
    channelId?: string | null;
    assertOwned?: () => Promise<void>;
    verifyExternalProductIds?: string[];
  }): Promise<{
    traces: AgentToolTrace[];
    orderId?: string;
    /** Reference the buyer sees for the order (code or short id). */
    orderRef?: string;
    checkoutUrl?: string;
    orderDraftHash?: string;
    dryRun: boolean;
    replayed?: boolean;
    externalCatalogUnverified?: boolean;
    externalCatalogPriceUpdated?: boolean;
    manualPaymentLabels?: string[];
    manualPaymentInstructions?: ManualPaymentInstructions[];
    externalCatalogQuantityOffer?: {
      quantities: number[];
      verifiedProductIds: string[];
    };
    /** Link was requested but no provider/credentials (or generation failed). */
    paymentLinkUnavailable?: boolean;
  }> {
    const lines = params.lines.map((line) => ({
      ...line,
      quantity: Math.max(1, line.quantity),
      unitCents: line.variant?.priceCents ?? line.product.basePriceCents,
      title: line.variant
        ? `${line.product.name} (${line.variant.label})`
        : line.product.name,
    }));
    const shipping = params.delivery
      ? this.orderShipping(params.delivery)
      : undefined;
    const totalCents =
      lines.reduce((sum, line) => sum + line.quantity * line.unitCents, 0) +
      (shipping?.cents ?? 0);
    const currency = lines[0].product.currency;
    const label = lines
      .map((line) => `${line.quantity}× ${line.title}`)
      .join(', ');
    const conversationId = params.conversationId?.trim() || null;
    const orderDraftHash = conversationId
      ? computeOrderDraftHash({
          tenantId: params.tenantId,
          conversationId,
          currency,
          lines: lines.map((line) => ({
            productId: line.product.id,
            variantId: line.variant?.id ?? null,
            quantity: line.quantity,
            unitCents: line.unitCents,
          })),
          shippingCents: shipping?.cents ?? 0,
          districtCode: params.delivery?.place?.code ?? null,
        })
      : undefined;
    const idempotency =
      conversationId && orderDraftHash
        ? {
            checkoutKey: chatOrderCheckoutKey(
              params.tenantId,
              conversationId,
              orderDraftHash,
            ),
            requestHash: orderDraftHash,
          }
        : undefined;

    if (params.mode === 'playground' || params.mode === 'shadow') {
      const manualPaymentLabels = params.createPaymentLink && currency === 'PEN' && totalCents > 0
        ? (await this.manualCheckout(params.tenantId)).map(({ label }) => label)
        : [];
      const fakeOrderId = `pg_order_${(orderDraftHash ?? lines[0].product.handle).slice(0, 16)}`;
      const fakeUrl = params.createPaymentLink && !manualPaymentLabels.length
        ? `https://playground.local/checkout/${fakeOrderId}`
        : undefined;
      const traces: AgentToolTrace[] = [
        {
          name: 'create_order',
          status: 'ok',
          summary: `Pedido de prueba (no guarda en Pedidos): ${label}`,
          data: {
            dryRun: true,
            orderId: fakeOrderId,
            totalCents,
            currency,
            orderDraftHash: orderDraftHash ?? null,
          },
        },
      ];
      if (fakeUrl) {
        traces.push({
          name: 'create_payment_link',
          status: 'ok',
          summary: 'Link de pago de prueba (no es un cobro real)',
          data: { dryRun: true, checkoutUrl: fakeUrl },
        });
      }
      return {
        traces,
        orderId: fakeOrderId,
        checkoutUrl: fakeUrl,
        orderDraftHash,
        dryRun: true,
        ...(manualPaymentLabels.length ? { manualPaymentLabels } : {}),
      };
    }

    try {
      const before = idempotency
        ? await this.prisma.order.findFirst({
            where: {
              checkoutKey: idempotency.checkoutKey,
              tenantId: params.tenantId,
            },
            select: { id: true },
          })
        : null;
      const stockEvidence: CheckoutStockEvidence[] = [];
      if (!before) {
        const sources = await this.prisma.commerceIntegrationResource.findMany({
          where: {
            tenantId: params.tenantId,
            resourceType: 'PRODUCT',
            internalId: { in: lines.map((line) => line.product.id) },
            integration: { tenantId: params.tenantId },
          },
          select: {
            id: true,
            internalId: true,
            syncStatus: true,
            lastSyncedAt: true,
            updatedAt: true,
            integration: { select: { id: true, status: true, updatedAt: true } },
          },
        });
        const now = Date.now();
        const required = params.verifyExternalProductIds ?? [];
        if (
          required.some(
            (id) => !sources.some((source) => source.internalId === id),
          )
        ) {
          return { externalCatalogUnverified: true, dryRun: false, traces: [] };
        }
        const availableQuantities = this.availablePendingQuantities(lines);
        const maxAgeMinutes =
          this.config.get<number>('SALES_EXTERNAL_CATALOG_MAX_AGE_MINUTES') ??
          1440;
        const needsVerification = sources.filter((source) => {
          const age = source.lastSyncedAt
            ? now - source.lastSyncedAt.getTime()
            : Infinity;
          return (
            required.includes(source.internalId ?? '') ||
            source.syncStatus !== 'active' ||
            !['CONNECTED', 'SYNCING'].includes(source.integration.status) ||
            age < 0 ||
            age > maxAgeMinutes * 60_000
          );
        });
        const signal = AbortSignal.timeout(3000);
        for (const source of sources) {
          const lineIndexes = lines.flatMap((line, index) =>
            line.product.id === source.internalId ? [index] : [],
          );
          const selections = lineIndexes.map((index) => {
            const line = lines[index];
            return {
              productId: line.product.id,
              variantId: line.variant?.id ?? null,
              quantity: line.quantity,
              unitCents: line.unitCents,
              currency: line.product.currency,
            };
          });
          if (!needsVerification.includes(source)) {
            stockEvidence.push({
              sourceId: source.id,
              sourceRevision: source.updatedAt,
              integrationId: source.integration.id,
              integrationRevision: source.integration.updatedAt,
              selections,
            });
            continue;
          }
          const verified =
            selections.length > 0 &&
            !signal.aborted &&
            (await this.commerceSync?.verifyCheckoutSelection(
              params.tenantId,
              source.id,
              selections,
              signal,
            ));
          if (verified === 'price_updated') {
            return {
              dryRun: false,
              externalCatalogPriceUpdated: true,
              traces: [{
                name: 'create_order',
                status: 'skipped',
                summary: 'Precio externo actualizado. Se requiere confirmación.',
                data: { code: 'external_catalog_price_updated' },
              }],
            };
          }
          if (verified && typeof verified === 'object') {
            // Hydrate again through the conversation channel before trusting the local offer.
            const current = await this.getProducts(
              params.tenantId,
              [selections[0].productId],
              params.channelId,
            );
            const currentLines = this.orderLinesFromPending(
              selections,
              current,
            );
            if (
              !signal.aborted &&
              currentLines.length === selections.length &&
              currentLines.every(
                (line, index) =>
                  (line.variant?.priceCents ?? line.product.basePriceCents) ===
                    selections[index].unitCents &&
                  line.product.currency === selections[index].currency,
              )
            ) {
              const currentQuantities =
                this.availablePendingQuantities(currentLines);
              lineIndexes.forEach((index, position) => {
                availableQuantities[index] = Math.min(
                  availableQuantities[index],
                  currentQuantities[position],
                  'availableQuantities' in verified
                    ? verified.availableQuantities[position]
                    : selections[position].quantity,
                );
              });
              if ('selections' in verified) stockEvidence.push(verified);
              continue;
            }
          }
          return {
            externalCatalogUnverified: true,
            dryRun: false,
            traces: [
              {
                name: 'create_order',
                status: 'skipped',
                summary: 'Disponibilidad externa pendiente de verificación',
                data: {
                  code: 'external_catalog_unverified',
                  sourceStatus: source.integration.status,
                  syncAgeSeconds: source.lastSyncedAt
                    ? Math.floor((now - source.lastSyncedAt.getTime()) / 1000)
                    : null,
                },
              },
            ],
          };
        }
        if (sources.length) await params.assertOwned?.();
        if (
          needsVerification.length &&
          availableQuantities.some(
            (quantity, index) => quantity < lines[index].quantity,
          )
        ) {
          return {
            dryRun: false,
            externalCatalogQuantityOffer: {
              quantities: availableQuantities,
              verifiedProductIds: [
                ...new Set(
                  needsVerification.flatMap((source) =>
                    source.internalId ? [source.internalId] : [],
                  ),
                ),
              ],
            },
            traces: [
              {
                name: 'create_order',
                status: 'skipped',
                summary:
                  'La cantidad disponible cambió. Se requiere confirmación.',
                data: { code: 'external_catalog_quantity_changed' },
              },
            ],
          };
        }
      }
      const manualCheckout = params.createPaymentLink && currency === 'PEN' && totalCents > 0
        ? await this.manualCheckout(params.tenantId)
        : [];
      const manualPaymentLabels = manualCheckout.map(({ label }) => label);
      const paymentsReady = params.createPaymentLink && !manualPaymentLabels.length
        ? await this.canCreatePaymentLink(params.tenantId)
        : false;
      const createPaymentLink = params.createPaymentLink && paymentsReady;
      const order = await this.ordersService.create(
        params.tenantId,
        {
          conversationId: conversationId ?? undefined,
          customerName: params.customerName ?? undefined,
          customerPhone: params.customerPhone ?? undefined,
          currency,
          items: lines.map((line) => ({
            productId: line.product.id,
            ...(line.variant ? { variantId: line.variant.id } : {}),
            title: line.title,
            quantity: line.quantity,
            unitCents: line.unitCents,
          })),
          createPaymentLink,
          sendLinkToChat: false,
        },
        shipping,
        idempotency,
        ...(stockEvidence.length ? [stockEvidence] as const : []),
      );
      const replayed = Boolean(before && before.id === order.id);

      const payment = order.payments?.[0];
      const checkoutUrl = payment?.checkoutUrl ?? undefined;
      const paymentLinkUnavailable =
        params.createPaymentLink && !checkoutUrl && !manualPaymentLabels.length;
      const traces: AgentToolTrace[] = [
        {
          name: 'create_order',
          status: 'ok',
          summary: replayed
            ? `Pedido reutilizado (mismo borrador): ${label}`
            : `Pedido creado: ${label}`,
          data: {
            dryRun: false,
            orderId: order.id,
            totalCents: order.totalCents,
            currency: order.currency,
            orderDraftHash,
            replayed,
          },
        },
      ];

      if (params.createPaymentLink && !manualPaymentLabels.length) {
        traces.push({
          name: 'create_payment_link',
          status: checkoutUrl ? 'ok' : 'error',
          summary: checkoutUrl
            ? replayed
              ? 'Link de pago existente reutilizado'
              : 'Link de pago generado para el comprador'
            : paymentsReady
              ? 'No se pudo generar el link de pago'
              : 'Medios de pago no configurados: se deriva a un asesor',
          data: {
            dryRun: false,
            paymentId: payment?.id,
            checkoutUrl: checkoutUrl ?? null,
            replayed,
            code: checkoutUrl
              ? null
              : paymentsReady
                ? 'payment_link_failed'
                : 'payment_provider_missing',
          },
        });
      }

      return {
        traces,
        orderId: order.id,
        orderRef: order.code,
        checkoutUrl,
        orderDraftHash,
        dryRun: false,
        replayed,
        ...(!checkoutUrl && manualPaymentLabels.length &&
          (order.status === 'DRAFT' || order.status === 'PENDING_PAYMENT') ? {
          manualPaymentLabels,
          manualPaymentInstructions: manualCheckout.map(({ method }) => method),
        } : {}),
        ...(paymentLinkUnavailable ? { paymentLinkUnavailable: true } : {}),
      };
    } catch (error) {
      return {
        ...(error instanceof SynchronizedOrderStockConflict
          ? { externalCatalogUnverified: true }
          : {}),
        traces: [
          {
            name: 'create_order',
            status: 'error',
            summary:
              error instanceof Error
                ? `No se pudo crear el pedido: ${error.message}`
                : 'No se pudo crear el pedido',
          },
        ],
        dryRun: false,
      };
    }
  }

  /** Same delivery record as web store orders, so Orders and fulfillment read both alike. */
  private orderShipping(quote: DeliveryQuote): OrderShipping {
    const pickup = quote.charge.mode === 'PICKUP';
    return {
      cents: quote.charge.cents,
      delivery: {
        mode: quote.charge.mode,
        label: quote.charge.label,
        address: pickup ? null : quote.address,
        ubigeo: quote.place?.code ?? null,
        district: quote.place?.district ?? null,
        province: quote.place?.province ?? null,
        department: quote.place?.department ?? null,
        reference: null,
        eta: pickup ? quote.pickupAddress : REFERENCE_RATE_NOTE,
        free: quote.charge.free,
      },
    };
  }

  /** Cheap topic hint so shipping/returns questions prefer matching FAQ buckets. */
  private inferFaqTopic(query: string): string | null {
    if (/\b(envi[oa]|delivery|despacho|courier|olva|shalom|provincia)\b/.test(query)) {
      return 'SHIPPING';
    }
    if (/\b(devoluci|cambio|cambiar|reembolso|garant[ií]a)\b/.test(query)) {
      return 'RETURNS';
    }
    if (/\b(pago|yape|tarjeta|transferencia|cobro|mercadopago)\b/.test(query)) {
      return 'PAYMENTS';
    }
    if (/\b(horario|atienden|abierto|cierran)\b/.test(query)) {
      return 'HOURS';
    }
    if (/\b(qui[eé]nes son|donde quedan|ubicaci[oó]n|tienda f[ií]sica)\b/.test(query)) {
      return 'ABOUT';
    }
    return null;
  }

  escalateTrace(reason: string): AgentToolTrace {
    return {
      name: 'escalate',
      status: 'ok',
      summary: `Escalado a humano: ${reason}`,
      data: { reason },
    };
  }

  /** Explicit requests only: "persona" or "humano" alone also appear in product questions. */
  wantsHuman(text: string): boolean {
    return HUMAN_REQUEST.some((pattern) => pattern.test(normalizeText(text)));
  }

  /** A complaint about an order already placed: the team must follow it up, the seller cannot. */
  isOrderComplaint(text: string): boolean {
    const normalized = normalizeText(text);
    return (
      /\bpedido\b/.test(normalized) &&
      /\b(no\s+(me\s+)?(llega|llego|ha\s+llegado)|todavia\s+no\s+llega|demora|retras\w*|lleg[oa]\s+(mal|rot[oa]|incomplet[oa]|abiert[oa]|equivocad[oa])|reclamo)\b/.test(
        normalized,
      )
    );
  }

  wantsPurchase(text: string): boolean {
    return /\b(?:comprar(?:lo|la|los|las)?|hacer\s+(un|el|mi|este)\s+pedido|pagar(?:lo|la)?|checkout|link\s+de\s+pago|(?:pasa|pasame|manda|mandame|envia|enviame|dame)\s+(?:el\s+)?link|quiero(?:\s+(?:solo|solamente))?\s+(un[oa]|\d{1,2}|dos|tres|cuatro|ese|este|esa|esta|el|la)|(?:solo|solamente)\s+(un[oa]|\d{1,2}|dos|tres|cuatro)|lo\s+quiero|la\s+quiero|l[oa]\s+(llevo|compro|pido)|(separ|reserv|apart)(a|as|ame|alo|ala|amelo|amela|ar)|me\s+l[oa]\s+(separas|reservas|envias|mandas)|al\s+toke|de\s+una|ya\s+pues)\b/.test(
      normalizeText(text),
    );
  }

  /**
   * The single product the buyer named without ambiguity: a store reference, or a word
   * of the message that appears in exactly one product name ("zentro", not "perfume").
   */
  identifyProduct(
    text: string,
    products: CatalogProductView[],
    refs: ProductRef[] = [],
  ): CatalogProductView | null {
    const exact = products.filter((product) => normalizeText(text).includes(normalizeText(product.name)));
    if (exact.length === 1) return exact[0];
    const referenced = new Set(
      refs
        .map((ref) => products.find((product) => product.handle === ref.handle))
        .filter(Boolean),
    );
    if (referenced.size) {
      return referenced.size === 1
        ? ([...referenced][0] as CatalogProductView)
        : null;
    }
    const names = products.map((product) => ({
      product,
      words: wordsOf(product.name),
    }));
    const hits = new Set<CatalogProductView>();
    for (const token of queryTokens(text)) {
      const owners = names.filter((item) =>
        item.words.some((word) => sameWord(token, word)),
      );
      if (owners.length === 1) hits.add(owners[0].product);
    }
    return hits.size === 1 ? [...hits][0] : null;
  }

  private toView(product: {
    id: string;
    handle: string;
    name: string;
    brand?: string | null;
    descriptionShort: string | null;
    descriptionFull?: string | null;
    line?: string | null;
    details?: unknown;
    basePriceCents: number;
    compareAtPriceCents?: number | null;
    currency: string;
    categories: string[];
    isAvailable: boolean;
    stockUnlimited: boolean;
    stockQty: number | null;
    kind?: ProductKind;
    durationMinutes?: number | null;
    serviceMode?: string | null;
    media?: Array<{ url: string }>;
    components?: Array<{ quantity: number; component: { isAvailable: boolean; stockUnlimited: boolean; stockQty: number | null } }>;
    variants?: Array<{
      options?: Prisma.JsonValue | null;
      id: string;
      option1Name: string | null;
      option1Value: string | null;
      option2Name: string | null;
      option2Value: string | null;
      option3Value?: string | null;
      priceCents: number;
      isAvailable: boolean;
      stockQty: number | null;
      imageUrl?: string | null;
    }>;
  }): CatalogProductView {
    const isService = product.kind === 'SERVICE';
    const isDigital = product.kind === 'DIGITAL';
    const stockless = isService || isDigital;
    const units = stockless ? Number.POSITIVE_INFINITY
      : product.components?.length ? Math.min(...product.components.map(({ quantity, component }) =>
        !component.isAvailable ? 0 : component.stockUnlimited || component.stockQty === null
          ? Number.POSITIVE_INFINITY : Math.floor(component.stockQty / Math.max(quantity, 1))))
        : product.stockUnlimited || product.stockQty === null ? Number.POSITIVE_INFINITY : product.stockQty;
    const stockLabel = isService
      ? serviceLabel(
          product.durationMinutes ?? null,
          product.serviceMode ?? null,
        )
      : isDigital
        ? 'Producto digital · acceso por enlace tras el pago'
        : !Number.isFinite(units)
        ? 'Disponible'
        : units > 0
          ? `${units} en stock`
          : 'Agotado';
    const variants = (product.variants ?? [])
      .filter((variant) => variant.isAvailable)
      .map((variant) => {
        const parts = variantOptions(variant)
          .map((option) => cleanCatalogLabel(option.value))
          .filter(Boolean);
        return {
          id: variant.id,
          label: parts.join(' / ') || 'Variante',
          priceCents: variant.priceCents,
          priceLabel: moneyLabel(product.currency, variant.priceCents),
          stockQty: stockless ? null : variant.stockQty,
          stockLabel:
            isService || isDigital
            ? stockLabel
            : variant.stockQty == null
              ? stockLabel
              : `${variant.stockQty} en stock`,
          isAvailable: product.isAvailable && (stockless || (variant.stockQty === null ? units > 0 : variant.stockQty > 0)),
        };
      });
    const basePriceCents = variants.length ? Math.min(...variants.map((variant) => variant.priceCents)) : product.basePriceCents;
    const priceLabel = moneyLabel(product.currency, basePriceCents);
    const isAvailable = product.isAvailable && (product.variants?.length ? variants.some((variant) => variant.isAvailable) : units > 0);
    return {
      id: product.id,
      handle: product.handle,
      name: cleanCatalogLabel(product.name) ?? 'Producto',
      brand: cleanCatalogLabel(product.brand),
      descriptionShort: truncateCatalogText(cleanCatalogLabel(product.descriptionShort), 280),
      descriptionFull: truncateCatalogText(cleanCatalogText(product.descriptionFull), DESCRIPTION_FULL_MAX_CHARS),
      line: product.line ?? null,
      facts: productFacts(product.details),
      keywords: productKeywords(product.details),
      basePriceCents,
      compareAtPriceLabel:
        product.compareAtPriceCents &&
        product.compareAtPriceCents > product.basePriceCents
          ? moneyLabel(product.currency, product.compareAtPriceCents)
          : null,
      currency: product.currency,
      categories: product.categories.flatMap((category) => {
        const label = cleanCatalogLabel(category);
        return label ? [label] : [];
      }),
      isAvailable,
      stockUnlimited: product.stockUnlimited,
      stockQty: product.stockQty,
      stockLabel: !stockless && product.variants?.length ? (isAvailable ? 'Disponible en variantes' : 'Agotado') : stockLabel,
      priceLabel,
      isService,
      isDigital,
      productUrl: null,
      imageUrl:
        product.media?.[0]?.url ??
        product.variants?.find((variant) => variant.imageUrl)?.imageUrl ??
        null,
      variants,
    };
  }
}
