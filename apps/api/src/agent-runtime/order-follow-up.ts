import { normalizeText } from './conversation-context';
import {
  isOpenProductNeed,
  parseBuyerQuantity,
} from './conversation-understanding';
import { matchDistrict } from './delivery-plan';
import { placeLabel } from './sales-agent-tools.service';

export type OrderFollowUp = {
  id: string;
  status: string;
  orderRef?: string;
  checkoutUrl?: string;
  totalLabel?: string;
  items: { productId?: string | null; title: string; quantity: number }[];
  destination: {
    district: string;
    province: string;
    department: string;
  } | null;
};

export function orderFollowUp(text: string, order: OrderFollowUp) {
  const normalize = (value: string) =>
    normalizeText(value)
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
  const message = normalize(text);
  const destination = order.destination;
  const location = destination ? placeLabel(destination) : null;
  const mentionsLocation =
    /\b(?:distrito|provincia|direccion|domicilio|vivo en|estoy en|envio|entrega|es en)\b/.test(
      message,
    );
  const place =
    mentionsLocation ||
    (message.split(' ').length <= 5 && !isOpenProductNeed(text))
      ? matchDistrict(text)
      : null;
  const confirmsLocation =
    destination &&
    ([
      destination.district,
      destination.province,
      destination.department,
      location!,
    ].some(
      (part) =>
        normalize(part) ===
        message.replace(
          /^(?:si|correcto|exacto)\s+|\s+(?:si|correcto|exacto)$/g,
          '',
        ),
    ) ||
      Boolean(
        place?.district &&
        normalize(place.district.district) ===
          normalize(destination.district) &&
        normalize(place.district.province) ===
          normalize(destination.province) &&
        normalize(place.district.department) ===
          normalize(destination.department),
      ));
  const change =
    /\b(?:cambia|cambiar|cambialo|cambiarlo|corrige|corregir|corregirlo|modifica|modificar|modificarlo|actualiza|actualizar|actualizalo|actualizarlo|edita|editar|editarlo|agrega|agregar|anade|anadir|quita|quitar|reemplaza|reemplazar|mejor (?:el|la) otr[oa])\b/.test(
      message,
    ) ||
    (parseBuyerQuantity(text) !== null &&
      /\b(?:\d{1,2}|un[oa]|dos|tres|cuatro|cinco|seis)(?: unidades?)?$/.test(
        message,
      ));
  const address =
    /\b(?:direccion|referencia|calle|avenida|jiron|pasaje|lote|dpto)\b/.test(
      message,
    ) &&
    (/\d/.test(text) || /\b(?:mi direccion|referencia)\b/.test(message));
  const otherLocation =
    destination &&
    !confirmsLocation &&
    Boolean(place?.district || place?.candidates.length);
  const paidClaim =
    /\b(?:pague|he pagado|ya hice el pago|ya realice el pago|pago realizado|adjunto (?:el )?comprobante)\b/.test(
      message,
    ) &&
    !/\bno (?:lo )?(?:pague|he pagado|hice el pago|realice el pago)\b/.test(
      message,
    );
  const paymentRequest =
    /\b(?:pagar|pago)\b/.test(message) ||
    (/\b(?:link|enlace)\b/.test(message) &&
      !/\b(?:producto|catalogo|tienda|foto)\b/.test(message));
  const paid = ['PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED'].includes(
    order.status,
  );
  const ref = order.orderRef ? ` #${order.orderRef}` : '';
  const status = paid
    ? `El pago de tu pedido${ref} está confirmado.`
    : `Tu pedido${ref} está pendiente de pago.`;
  const details = [
    status,
    ...order.items.map(({ title, quantity }) => `• ${quantity} × ${title}`),
    location && `Destino: ${location}.`,
    order.totalLabel && `Total: ${order.totalLabel}.`,
  ];
  const reply = (
    nextStep?: string,
    escalate = false,
    checkoutUrl?: string,
  ) => ({
    text: [...details, nextStep].filter(Boolean).join('\n'),
    escalate,
    checkoutUrl,
    orderRelated: Boolean(
      change ||
      address ||
      otherLocation ||
      confirmsLocation ||
      paidClaim ||
      paymentRequest ||
      /\b(?:pedido|orden|envio|despacho)\b/.test(message),
    ),
  });
  if (change || address || otherLocation) {
    return reply(
      change
        ? 'El equipo revisará el cambio solicitado y te confirmará por aquí si puede aplicarlo. Tu pedido sigue como está.'
        : 'El equipo revisará los datos que indicaste y te responderá por aquí.',
      true,
    );
  }
  if (paid) return reply();
  if (paidClaim) {
    return reply(
      'El pago aún no aparece acreditado. El equipo te ayudará a verificarlo.',
      true,
    );
  }
  if (paymentRequest) {
    return order.checkoutUrl
      ? reply(
          'Puedes completar el pago con este enlace.',
          false,
          order.checkoutUrl,
        )
      : reply('El equipo te ayudará a completar el pago.', true);
  }
  return reply(
    order.checkoutUrl ? 'Puedes pagar desde el enlace anterior.' : undefined,
  );
}
