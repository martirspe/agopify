import { PlanTier } from '@prisma/client';

/**
 * Optional features turned on from Integraciones; each plan lists the ones it includes. The sales
 * agent is the sold product. The web store and its measurement tools are included from Crece.
 */
export type IntegrationKey = 'store' | 'custom_domain' | 'instagram' | 'tracking' | 'team' | 'tiktok_live';

/** Limits of a plan; null means no fixed limit. */
export type PlanLimits = {
  /** New conversations the sales agent can start per calendar month. */
  conversationQuota: number | null;
  /** Agent replies written with OpenAI per calendar month; past it the agent answers without AI. */
  aiReplyQuota: number | null;
  /** Texts and sections written with AI in the store editor per calendar month. */
  aiTextQuota: number | null;
  /** Images generated with AI in the store editor per calendar month. */
  aiImageQuota: number | null;
  productQuota: number | null;
  /** Coupons active at the same time in the store. */
  couponQuota: number | null;
  /** Console users, owner included. */
  seatQuota: number | null;
  /** The store shows "Hecho con Agopify". */
  platformBadge: boolean;
  integrations: IntegrationKey[];
};

export type PlanDefinition = PlanLimits & {
  id: PlanTier;
  name: string;
  priceLabel: string;
  /** Monthly price in PEN cents (IGV included); null when it is quoted by the team. */
  priceCents: number | null;
  /** Who the plan is for, one line. */
  description: string;
  /** Extra line under the price (e.g. the trial). */
  note: string | null;
  highlights: string[];
};

/** TRIAL: Inicia with the trial limits. EXPIRED: trial or paid period ended without renewal. */
export type PlanStatus = 'TRIAL' | 'ACTIVE' | 'EXPIRED';

export type PlanState = PlanLimits & {
  plan: PlanDefinition;
  status: PlanStatus;
};

export type PrepayOption = {
  months: number;
  discountPercent: number;
  label: string;
};

export type ChatPackDefinition = {
  chats: number;
  aiReplies: number;
  priceCents: number;
};

/** Trial length; the database default of `Tenant.planExpiresAt` uses the same value. */
export const PLAN_TRIAL_DAYS = 7;
export const PLAN_CURRENCY = 'PEN';
/** Plan new businesses try; the database default of `Tenant.planTier` uses the same value. */
export const TRIAL_PLAN: PlanTier = 'START';

/** One payment for the selected period, without automatic renewal. */
export const PREPAY_OPTIONS: PrepayOption[] = [
  { months: 1, discountPercent: 0, label: 'Mensual' },
  { months: 3, discountPercent: 5, label: 'Trimestral' },
  { months: 6, discountPercent: 7, label: 'Semestral' },
  { months: 12, discountPercent: 10, label: 'Anual' },
];

/** Extra new chats for the current calendar month, each with its AI replies. */
export const CHAT_PACKS: ChatPackDefinition[] = [
  { chats: 100, aiReplies: 800, priceCents: 1_900 },
  { chats: 500, aiReplies: 4_000, priceCents: 7_900 },
  { chats: 1000, aiReplies: 8_000, priceCents: 14_900 },
];

/**
 * The seven-day trial has its own limits.
 */
export const TRIAL_LIMITS: PlanLimits = {
  conversationQuota: 50,
  aiReplyQuota: 750,
  aiTextQuota: 0,
  aiImageQuota: 0,
  productQuota: 25,
  couponQuota: 0,
  seatQuota: 1,
  platformBadge: true,
  integrations: ['instagram'],
};

/**
 * Shared value of every plan. Shown once (footnote / disclosure), never repeated
 * as per-card highlights — cards only list what changes between plans.
 */
export const INCLUDED_IN_ALL_PLANS = [
  'WhatsApp e Instagram con Ago',
  'Catálogo con precios y stock reales',
  'Links de pago (tarjeta y Yape) en el chat',
  'Pedidos y mensajes en la consola',
  'Inventario, clientes y métricas operativas',
  'Reservas por WhatsApp para servicios con horarios disponibles',
];

/** How quotas and third-party costs work. */
export const PLAN_NOTES = [
  'La cuota de chats cuenta las conversaciones nuevas del mes. Los mensajes que llegan a una conversación existente no consumen otro chat.',
  'Las respuestas con IA tienen su propia cuota mensual, compartida por las conversaciones, el simulador y las sugerencias de LIVE. Al agotarla, Ago usa respuestas básicas cuando el flujo lo permite.',
  'La suscripción de Agopify no incluye los cargos de WhatsApp Business de Meta. Se aplican las tarifas vigentes según el país del destinatario, el tipo de mensaje y las condiciones de la cuenta del negocio.',
  'Puedes conectar un dominio propio en los planes con tienda. El registro y la renovación del dominio se pagan al proveedor del dominio.',
  'El dinero de tus ventas llega a tu cuenta de Mercado Pago. Agopify no cobra comisión por venta.',
  'Los precios incluyen IGV.',
];

export const PLAN_CATALOG: PlanDefinition[] = [
  {
    id: 'START',
    name: 'Inicia',
    priceLabel: 'S/ 39 / mes',
    priceCents: 3_900,
    conversationQuota: 100,
    aiReplyQuota: 1200,
    aiTextQuota: 0,
    aiImageQuota: 0,
    productQuota: 50,
    couponQuota: 0,
    seatQuota: 1,
    platformBadge: true,
    integrations: ['instagram'],
    description: 'Poco volumen. Ideal para probar Ago.',
    note: `${PLAN_TRIAL_DAYS} días gratis · sin tarjeta · 50 chats en la prueba`,
    highlights: [
      '100 chats / mes',
      '50 productos',
      '1 usuario',
    ],
  },
  {
    id: 'GROW',
    name: 'Crece',
    priceLabel: 'S/ 99 / mes',
    priceCents: 9_900,
    conversationQuota: 350,
    aiReplyQuota: 3_500,
    aiTextQuota: 150,
    aiImageQuota: 8,
    productQuota: 150,
    couponQuota: 10,
    seatQuota: 3,
    platformBadge: false,
    integrations: ['store', 'instagram', 'custom_domain', 'tracking', 'team', 'tiktok_live'],
    description: 'El plan para vender todos los días.',
    note: null,
    highlights: [
      '350 chats / mes',
      '150 productos',
      '3 usuarios',
      'Tienda web con dominio propio y medición',
    ],
  },
  {
    id: 'SCALE',
    name: 'Escala',
    priceLabel: 'S/ 249 / mes',
    priceCents: 24_900,
    conversationQuota: 900,
    aiReplyQuota: 8_500,
    aiTextQuota: 400,
    aiImageQuota: 20,
    productQuota: 400,
    couponQuota: 25,
    seatQuota: 6,
    platformBadge: false,
    integrations: ['store', 'instagram', 'custom_domain', 'team', 'tracking', 'tiktok_live'],
    description: 'Más capacidad para tu catálogo y tu equipo.',
    note: null,
    highlights: [
      '900 chats / mes',
      '400 productos',
      '6 usuarios',
    ],
  },
  {
    id: 'LEAD',
    name: 'Lidera',
    priceLabel: 'S/ 599 / mes',
    priceCents: 59_900,
    conversationQuota: 2_200,
    aiReplyQuota: 20_000,
    aiTextQuota: 900,
    aiImageQuota: 40,
    productQuota: 1_000,
    couponQuota: 60,
    seatQuota: 12,
    platformBadge: false,
    integrations: ['store', 'instagram', 'custom_domain', 'team', 'tracking', 'tiktok_live'],
    description: 'Alto volumen y soporte prioritario.',
    note: null,
    highlights: [
      '2 200 chats / mes',
      '1 000 productos',
      '12 usuarios',
      'Soporte prioritario',
    ],
  },
  {
    id: 'ENTERPRISE',
    name: 'A medida',
    priceLabel: 'Según tu volumen',
    priceCents: null,
    conversationQuota: null,
    aiReplyQuota: null,
    aiTextQuota: null,
    aiImageQuota: null,
    productQuota: null,
    couponQuota: null,
    seatQuota: null,
    platformBadge: false,
    integrations: ['store', 'instagram', 'custom_domain', 'team', 'tracking', 'tiktok_live'],
    description: 'Límites y acompañamiento a tu medida.',
    note: null,
    highlights: [
      'Chats, productos y usuarios según tu negocio',
      'Acompañamiento para configurar tu vendedor',
    ],
  },
];

export function getPlanDefinition(tier: PlanTier): PlanDefinition {
  return PLAN_CATALOG.find((plan) => plan.id === tier) ?? PLAN_CATALOG[1];
}

/** Paid plans bought online (the custom plan is quoted by the team). */
export function isPurchasable(plan: PlanDefinition): plan is PlanDefinition & { priceCents: number } {
  return plan.priceCents !== null && plan.priceCents > 0;
}

export function findPrepayOption(months: number): PrepayOption | undefined {
  return PREPAY_OPTIONS.find((option) => option.months === months);
}

export function findChatPack(chats: number): ChatPackDefinition | undefined {
  return CHAT_PACKS.find((pack) => pack.chats === chats);
}

/** Total of a prepaid period, rounded to whole soles. */
export function prepayTotalCents(monthlyCents: number, option: PrepayOption): number {
  const total = (monthlyCents * option.months * (100 - option.discountPercent)) / 100;
  return Math.round(total / 100) * 100;
}

/** Start of the calendar month quotas count from (server time, as the usage counters). */
export function currentPeriodStart(now = new Date()): Date {
  const start = new Date(now);
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  return start;
}

function limitsOf(source: PlanLimits): PlanLimits {
  return {
    conversationQuota: source.conversationQuota,
    aiReplyQuota: source.aiReplyQuota,
    aiTextQuota: source.aiTextQuota,
    aiImageQuota: source.aiImageQuota,
    productQuota: source.productQuota,
    couponQuota: source.couponQuota,
    seatQuota: source.seatQuota,
    platformBadge: source.platformBadge,
    integrations: [...source.integrations],
  };
}

/**
 * The plan and limits that apply now. There is no free plan: once the trial or the paid
 * period ends, new conversations, AI replies, new products and integrations (the web store
 * included) stop until the tenant pays. Current team members keep their access.
 */
export function resolvePlanState(
  tenant: { planTier: PlanTier; planTrial: boolean; planExpiresAt: Date | null; suspendedAt?: Date | null },
  now = new Date(),
): PlanState {
  const plan = getPlanDefinition(tenant.planTrial ? TRIAL_PLAN : tenant.planTier);
  if (tenant.suspendedAt || (tenant.planExpiresAt && tenant.planExpiresAt <= now)) {
    const base = tenant.planTrial ? TRIAL_LIMITS : plan;
    return {
      plan,
      status: 'EXPIRED',
      ...limitsOf(base),
      conversationQuota: 0,
      aiReplyQuota: 0,
      aiTextQuota: 0,
      aiImageQuota: 0,
      productQuota: 0,
      platformBadge: true,
      integrations: [],
    };
  }
  if (tenant.planTrial) {
    return { plan, status: 'TRIAL', ...limitsOf(TRIAL_LIMITS) };
  }
  return { plan, status: 'ACTIVE', ...limitsOf(plan) };
}

export function planAllows(state: PlanState, key: IntegrationKey): boolean {
  return state.integrations.includes(key);
}

export function planIncludesMarketing(tier: PlanTier): boolean {
  return tier !== 'START';
}

/** Cheapest purchasable plan that includes an integration, for upgrade hints. */
export function firstPlanWith(key: IntegrationKey): PlanDefinition | undefined {
  return PLAN_CATALOG.find((plan) => isPurchasable(plan) && plan.integrations.includes(key));
}
