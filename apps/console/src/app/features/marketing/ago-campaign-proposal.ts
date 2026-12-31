import type { MarketingCampaignObjective } from '../../core/api/marketing-api.service';

const intents: { objective: MarketingCampaignObjective; name: string; pattern: RegExp }[] = [
  { objective: 'WIN_BACK_CUSTOMERS', name: 'Recuperar clientes', pattern: /\b(recuperar clientes|reactivar|inactivos|volver a comprar)\b/ },
  { objective: 'RECOVER_OPPORTUNITIES', name: 'Recuperar oportunidades', pattern: /\b(carritos?|abandonad[oa]s?|oportunidades)\b/ },
  { objective: 'BUILD_LOYALTY', name: 'Fidelizar clientes', pattern: /\b(fidelizar|fidelidad|recompensar)\b/ },
  { objective: 'PROMOTE_PRODUCTS', name: 'Promocionar productos', pattern: /\b(promocionar|promocion|coleccion|recomendar)\b/ },
  { objective: 'ANNOUNCE_NEWS', name: 'Comunicar novedades', pattern: /\b(anunciar|novedades|lanzamiento)\b/ },
  { objective: 'GENERATE_SALES', name: 'Generar ventas', pattern: /\b(vender|ventas|compras)\b/ },
];

export function proposeCampaign(brief: string, now = new Date()) {
  const description = brief.trim();
  const normalized = description.replace(/["«][^"»]+["»]/g, '').toLowerCase()
    .normalize('NFD').replace(/\p{M}/gu, '');
  const matches = intents.map(({ pattern, ...intent }) => ({ ...intent, index: normalized.search(pattern) }))
    .filter(({ index }) => index >= 0).sort((a, b) => a.index - b.index);
  const intent = matches[0];
  const amount = normalized.match(/\b(?:presupuesto|maximo|hasta|tope)[^\d\n]{0,20}(?:s\/\.?|pen)\s*(\d{1,7}(?:[.,]\d{1,2})?)(?![\d.,])/);
  const date = normalized.match(/\b(\d{4}-\d{2}-\d{2})[t ](\d{2}:\d{2})\b/);
  const lima = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' });
  const tomorrow = `${lima.format(new Date(now.getTime() + 86_400_000))}T10:00`;
  const requested = date ? `${date[1]}T${date[2]}` : null;
  const instant = requested ? new Date(requested + '-05:00') : null;
  const validDate = instant && instant.getTime() > now.getTime() &&
    new Date(instant.getTime() - 5 * 3600000).toISOString().slice(0, 16) === requested;
  return {
    name: intent?.name ?? 'Campaña por revisar',
    objective: intent?.objective ?? null,
    description,
    secondaryObjectives: matches.slice(1).map(({ name }) => name),
    budget: amount ? Number(amount[1].replace(',', '.')).toFixed(2) : '',
    localDateTime: requested ? (validDate ? requested : null) : tomorrow,
    templateName: description.match(/\bplantilla\s+["«]([^"»]+)["»]/i)?.[1]?.trim(),
    senderName: description.match(/\bemisor\s+["«]([^"»]+)["»]/i)?.[1]?.trim(),
  };
}
