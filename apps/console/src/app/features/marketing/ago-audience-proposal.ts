type NumericField = 'paidOrders' | 'daysSincePurchase' | 'daysSinceActivity' | 'spend';
type Rule =
  | { field: NumericField; op: 'gte' | 'lte'; value: number; currency?: 'PEN' | 'USD' }
  | { field: 'pendingPayment'; value: boolean }
  | { field: 'channel' | 'name'; value: string }
  | { not: Rule };

const threshold = '(al menos|como maximo|mas de|menos de|hasta)';
const comparisons = {
  'al menos': { op: 'gte', offset: 0 },
  'como maximo': { op: 'lte', offset: 0 },
  'mas de': { op: 'gte', offset: 1 },
  'menos de': { op: 'lte', offset: -1 },
  hasta: { op: 'lte', offset: 0 },
} as const;

const quantities: { field: NumericField; pattern: RegExp }[] = [
  { field: 'paidOrders', pattern: new RegExp(`^(?:con )?${threshold} (\\d{1,8}) compras?(?: pagadas?)?$`) },
  { field: 'daysSincePurchase', pattern: new RegExp(`^(?:(?:ultima compra|compraron) hace )${threshold} (\\d{1,8}) dias?$`) },
  { field: 'daysSinceActivity', pattern: new RegExp(`^(?:ultima actividad hace|sin actividad durante) ${threshold} (\\d{1,8}) dias?$`) },
  { field: 'spend', pattern: new RegExp(`^(?:gastaron|gasto(?: acumulado)?) ${threshold} (s/\\.?|pen|usd) ?(\\d{1,8})(?:[.,](\\d{1,2}))?$`) },
];
const fieldLabels: Record<NumericField, string> = {
  paidOrders: 'Compras pagadas',
  daysSincePurchase: 'Días desde la última compra',
  daysSinceActivity: 'Días desde la última actividad',
  spend: 'Gasto acumulado',
};

function interpret(clause: string): { rule: Rule; label: string } | null {
  const normalized = clause.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
  if (normalized.startsWith('excluir ')) {
    const inner = interpret(clause.slice(8));
    return inner && !('not' in inner.rule) ? { rule: { not: inner.rule }, label: 'Excluir · ' + inner.label } : null;
  }
  const name = /^(?:nombre contiene) "([^"]{1,128})"$/i.exec(clause)?.[1].trim();
  if (name) return { rule: { field: 'name', value: name }, label: `Nombre contiene «${name}»` };
  const channel = /^(?:por |canal )?(whatsapp|instagram|tiktok(?: live)?)$/.exec(normalized)?.[1];
  if (channel) return { rule: { field: 'channel', value: channel.startsWith('tiktok') ? 'TIKTOK_LIVE' : channel.toUpperCase() }, label: clause };
  if (/^(?:con |sin )?pagos? pendientes?$/.test(normalized)) {
    return { rule: { field: 'pendingPayment', value: !normalized.startsWith('sin ') }, label: clause };
  }
  for (const { field, pattern } of quantities) {
    const match = pattern.exec(normalized);
    if (!match) continue;
    const { op, offset } = comparisons[match[1] as keyof typeof comparisons];
    const currency = field === 'spend' ? (match[2] === 'usd' ? 'USD' : 'PEN') : undefined;
    const amount = currency ? Number(match[3]) * 100 + Number((match[4] ?? '').padEnd(2, '0')) : Number(match[2]);
    const value = amount + offset;
    if (value < 0 || value > 2147483647) return null;
    const label = `${fieldLabels[field]} ${op === 'gte' ? '≥' : '≤'} ${currency ? (value / 100).toFixed(2) + ' ' + currency : value}`;
    return { rule: { field, op, value, ...(currency && { currency }) }, label };
  }
  return null;
}

export function proposeAudience(description: string) {
  const text = description.trim().replace(/\s+/g, ' ').replace(/\.$/, '')
    .replace(/[«»]/g, '"').replace(/^(?:clientes|personas|contactos)(?: que)?\s+/i, '');
  const parts = text.split(/\s+(y|o)\s+(?=(?:[^"]*"[^"]*")*[^"]*$)/i);
  const operators = new Set(parts.filter((_, index) => index % 2).map((part) => part.toLowerCase()));
  if (parts.length > 15 || operators.size > 1) {
    return { error: 'Usa hasta ocho condiciones y un solo conector (y u o). Puedes añadir grupos en el editor.' } as const;
  }
  const parsed = parts.filter((_, index) => index % 2 === 0).map(interpret);
  if (parsed.some((condition) => !condition)) {
    return { error: 'Hay condiciones sin interpretar. Revisa el texto o configura esas reglas en el editor.' } as const;
  }
  const conditions = parsed.filter(condition => condition !== null);
  const mode = operators.has('o') ? 'any' : 'all';
  return { mode, labels: conditions.map(({ label }) => label), rules: { [mode]: conditions.map(({ rule }) => rule) } } as const;
}
