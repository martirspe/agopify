import { randomUUID } from 'node:crypto';
import type { ChatDraftEdit, ChatDraftOffer, ChatDraftScope } from '../orders/chat-draft-edit';
import { normalizeText } from './conversation-context';
import { isPurchaseAffirmativeText } from './conversation-understanding';
import { matchDistrict } from './delivery-plan';
import type { OrderFollowUp } from './order-follow-up';
import { moneyLabel, type SalesAgentToolsService } from './sales-agent-tools.service';
import type { AgentReplyResult } from './sales-agent-runtime.service';
import type { SalesState } from './sales-state';

type ProductRequest = { kind: 'add'; name: string; quantity: number }
  | { kind: 'replace'; line: number; name: string };
type DraftRequest = Exclude<ChatDraftEdit, { kind: 'add' | 'replace' }>
  | ProductRequest | { kind: 'invalid' };

const editExamples = [
  'Para ajustar unidades, escribe «cambia la cantidad de la línea 1 a 2».',
  'Para editar productos, escribe «agrega 1 de Nombre del producto», «reemplaza la línea 1 por Nombre del producto» o «quita la línea 1». Incluye la variante entre paréntesis si corresponde.',
  'Para cambiar el destino, escribe «cambia la entrega a Distrito, Provincia | Dirección completa».',
];

export function draftConfirmationCode(text: string): string | undefined {
  return /^confirmo cambio ([a-f0-9]{8})[.!]?$/.exec(normalizeText(text))?.[1];
}

export function parseDraftEdit(text: string, itemCount: number): DraftRequest | null {
  const input = text.trim();
  const normalized = normalizeText(input);
  const quantity = /^cambia(?:r)? la cantidad(?: de la linea ([1-9]\d?))? a ([1-9]\d?)(?: unidades?)?[.!]?$/.exec(normalized);
  if (quantity) {
    if (!quantity[1] && itemCount !== 1) return { kind: 'invalid' };
    return { kind: 'quantity', line: Number(quantity[1] ?? 1), quantity: Number(quantity[2]) };
  }
  const single = /^quiero ([1-9]\d?) unidades? en total[.!]?$/.exec(normalized);
  if (single) return itemCount === 1
    ? { kind: 'quantity', line: 1, quantity: Number(single[1]) }
    : { kind: 'invalid' };
  const remove = /^(?:quita|elimina) la linea ([1-9]\d?)[.!]?$/.exec(normalized);
  if (remove) return { kind: 'remove', line: Number(remove[1]) };
  const replace = /^(?:reemplaza|cambia) la l[ií]nea ([1-9]\d?) por (.{1,160})$/iu.exec(input);
  if (replace) return { kind: 'replace', line: Number(replace[1]), name: replace[2].trim() };
  const add = /^(?:agrega|añade) ([1-9]\d?) de (.{1,160})$/iu.exec(input);
  if (add) return { kind: 'add', quantity: Number(add[1]), name: add[2].trim() };
  const destination = /^cambia(?:r)? (?:la entrega|el destino) a ([^|\r\n]{2,140})\|\s*([^|\r\n]{4,240})$/iu.exec(input);
  if (destination) {
    const district = matchDistrict(destination[1].trim()).district;
    return district
      ? { kind: 'destination', districtCode: district.code, address: destination[2].trim() }
      : { kind: 'invalid' };
  }
  if (/^cambia(?:r)? (?:la entrega|el destino)\b/.test(normalized)) return { kind: 'invalid' };
  return null;
}

function offerLines(offer: ChatDraftOffer) {
  return offer.lines.map(({ quantity, title, unitCents }, index) =>
    `${index + 1}. ${quantity} × ${title} · ${moneyLabel(offer.currency, unitCents)} por unidad`);
}

export async function chatDraftReply(params: {
  text: string;
  scope: ChatDraftScope;
  channelId?: string | null;
  order: OrderFollowUp;
  state: SalesState;
  pending?: SalesState['draftEditProposal'];
  confirmation?: string;
  pauseOnHandoff: boolean;
  assertOwned: () => Promise<void>;
  tools: SalesAgentToolsService;
}): Promise<AgentReplyResult | null> {
  const { order, state, pending, confirmation, scope, tools, text } = params;
  const reply = (replyText: string, escalate = false): AgentReplyResult => ({
    replyText, escalate, orderId: order.id, orderRef: order.orderRef,
    usedCatalog: false, usedAi: false, pauseOnHandoff: params.pauseOnHandoff,
    tools: escalate ? [tools.escalateTrace('existing_order_review')] : [],
    images: [], trace: { lane: 'fast', validation: 'deterministic' },
  });
  const review = () => reply('El equipo revisará el cambio solicitado. Tu pedido sigue como está.', true);
  const propose = (edit: ChatDraftEdit, offer: ChatDraftOffer, notice?: string) => {
    const code = randomUUID().slice(0, 8);
    state.draftEditProposal = { edit, offer, code, expiresAt: Date.now() + 15 * 60_000 };
    return reply([
      notice, `Propuesta para tu pedido #${offer.orderRef}`, ...offerLines(offer),
      `Entrega: ${offer.deliveryLabel} · ${moneyLabel(offer.currency, offer.shippingCents)}. Total: ${moneyLabel(offer.currency, offer.totalCents)}.`,
      `Para aplicar el cambio, responde «Confirmo cambio ${code}» en los próximos 15 minutos.`,
    ].filter(Boolean).join('\n'));
  };
  const active = pending?.offer.orderId === order.id && pending.expiresAt > Date.now() && order.status === 'DRAFT';
  if (confirmation) {
    if (!active || pending.code !== confirmation) {
      return reply('Esa confirmación ya no está disponible. Pide un nuevo cambio para recibir otra propuesta.');
    }
    await params.assertOwned();
    const result = await tools.confirmChatDraftEdit(scope, pending.edit, pending.offer, pending.expiresAt, params.assertOwned);
    if (result === 'price_updated') {
      const revised = await tools.quoteChatDraftEdit(scope, pending.edit);
      if (!revised || revised.revision !== pending.offer.revision ||
          revised.intervention !== pending.offer.intervention) return review();
      return propose(pending.edit, revised, 'El precio cambió. Revisa el nuevo total antes de confirmar.');
    }
    if (!result) return review();
    const { orderRef, currency, totalCents } = pending.offer;
    return {
      ...reply(`Actualicé tu pedido #${orderRef}. Total: ${moneyLabel(currency, totalCents)}.`),
      tools: [{ name: 'update_order_draft', status: 'ok', summary: 'Cambio confirmado aplicado al borrador' }],
    };
  }
  if (active && isPurchaseAffirmativeText(text)) {
    state.draftEditProposal = pending;
    return reply(`Para aplicar la propuesta, responde «Confirmo cambio ${pending.code}».`);
  }
  const request = parseDraftEdit(text, order.items.length);
  const generic = /^(?:puedo |quiero )?(?:cambiar|actualizar|editar|modificar) (?:mi|el) pedido[?!.]?$/.test(normalizeText(text).replace(/^¿/, ''));
  if (!request && !generic) return null;
  if (order.status !== 'DRAFT') return request ? review() : null;
  if (!request || request.kind === 'invalid') {
    const current = await tools.quoteChatDraftEdit(scope, null);
    if (!current) return request ? review() : null;
    return reply(['Estos son los artículos de tu pedido:', ...offerLines(current), ...editExamples].join('\n'));
  }
  if (request.kind === 'quantity') {
    const item = order.items[request.line - 1];
    if (item?.quantity === request.quantity) return reply(`Tu pedido ya tiene ${item.quantity} × ${item.title} en la línea ${request.line}.`);
  }

  let edit: ChatDraftEdit;
  if (request.kind === 'add' || request.kind === 'replace') {
    const sku = await tools.findDraftEditSku(scope.tenantId, request.name, params.channelId);
    if (!sku) return reply('Indica el nombre exacto del producto y, si tiene opciones, la variante entre paréntesis. El pedido sigue como está.');
    edit = request.kind === 'add'
      ? { kind: 'add', sku, quantity: request.quantity }
      : { kind: 'replace', sku, line: request.line };
  } else {
    edit = request;
  }
  const offer = await tools.quoteChatDraftEdit(scope, edit);
  if (!offer) return review();
  return propose(edit, offer);
}
