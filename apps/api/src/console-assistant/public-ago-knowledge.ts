import { firstPlanWith, INCLUDED_IN_ALL_PLANS, PLAN_CATALOG } from '../billing/plan-catalog';

const storePlan = firstPlanWith('store')?.name;

const publicTopics = {
  seller: 'Ago Atención atiende por WhatsApp e Instagram con tu catálogo de productos, precios y stock. Puedes ajustar su estilo y probar una conversación antes de activarlo.',
  store: [
    storePlan && `La tienda online está disponible a partir del plan ${storePlan}.`,
    'Puedes elegir una plantilla, editar la tienda y configurar las formas de entrega antes de publicarla.',
  ].filter(Boolean).join(' '),
  automation: 'Para empezar, carga productos, variantes, precios y stock. Conecta tu canal de venta y prueba Ago Atención. Desde la consola puedes consultar mensajes y pedidos, y vincular Mercado Pago para cobrar en tu cuenta.',
};

const plans = PLAN_CATALOG.map(({ name, priceLabel, description, highlights, note, integrations }) =>
  ({ name, priceLabel, description, highlights, note, integrations }));

export const PUBLIC_AGO_KNOWLEDGE = JSON.stringify({
  included: INCLUDED_IN_ALL_PLANS,
  plans,
  product: publicTopics,
});

export function publicAgoFallback(prompt: string): string {
  const question = prompt.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  if (/\b(?:tallas?|variantes?)\b/.test(question)) {
    return 'En el catálogo, crea el producto y registra cada talla como una variante. Revisa el precio y el stock de cada variante antes de probar una conversación con Ago Atención.';
  }
  if (/\b(?:planes?|precios?|cuesta)\b/.test(question)) {
    return `Estos son los planes publicados: ${plans.map(({ name, priceLabel }) => `${name} (${priceLabel})`).join(', ')}. Puedes ver sus diferencias en la sección de planes.`;
  }
  if (/\btienda\b/.test(question)) return publicTopics.store;
  if (/\b(?:automatizar|automatizacion)\b/.test(question)) return publicTopics.automation;
  if (/\b(?:vendedor|ago atencion)\b/.test(question)) return publicTopics.seller;
  return 'Agopify te ayuda a vender por WhatsApp e Instagram con Ago Atención conectado a tu catálogo. Puedo orientarte sobre Ago Atención, la tienda web y los planes publicados.';
}
