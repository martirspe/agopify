import { PLAN_CATALOG } from '../billing/plan-catalog';
import type { PublicAssistantReplyDto } from './dto/console-assistant.dto';

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const plansAction = { id: 'plans', label: 'Ver planes', link: '/#planes' };
const demoAction = { id: 'demo', label: 'Recorrer la demo', link: '/#demo' };
const redirect = 'Ese tema queda fuera de mi especialidad. ¿Qué te gustaría resolver sobre tus ventas con Agopify?';
const productsQuestion = '¿Cuántos productos distintos tienes en tu catálogo?';
const chatsQuestion = '¿Cuántas conversaciones nuevas recibes al mes?';
const sectorQuestion = '¿Qué productos vendes? Así puedo mostrarte una venta de ejemplo.';
const sourceQuestion = '¿Dónde tienes hoy tu catálogo: en WooCommerce o Magento, en una hoja de cálculo o aún por crear?';

function quantity(text: string, units: string): number | undefined {
  const matches = [...text.matchAll(new RegExp('(?:^|[^\\d.,])([0-9]+(?:[., ][0-9]{3})*)\\s+(?:' + units + ')\\b', 'g'))];
  const value = matches.at(-1)?.[1];
  return value === undefined ? undefined : Number(value.replace(/[., ]/g, ''));
}

export function publicGuidance({ prompt, history = [] }: PublicAssistantReplyDto) {
  const question = normalize(prompt.trim());
  const previous = history.at(-1);
  const lastReply = previous?.role === 'assistant' ? previous.text : '';
  const userTurns = history.flatMap((turn, index) => {
    if (turn.role !== 'user') return [];
    const prior = history[index - 1];
    const value = normalize(turn.text.trim());
    if (/^[\d., ]+$/.test(value) && prior?.role === 'assistant') {
      if (prior.text.includes(productsQuestion)) return [value + ' productos'];
      if (prior.text.includes(chatsQuestion)) return [value + ' chats'];
    }
    return [value];
  });
  userTurns.push(question);
  const context = userTurns.join('\n');
  const answer = (text: string, actions: typeof plansAction[] = []) => ({ text, actions });
  const shortReply = question.replace(/^[¿¡]+|[.!?]+$/g, '').trim();
  if (lastReply && /^(?:interesante|suena bien|genial|perfecto|entiendo|entendido|ok|vale|de acuerdo)$/.test(shortReply)) {
    if (lastReply.includes('Integraciones de comercio')) {
      return answer('Si quieres avanzar, podemos revisar cómo conectar tu tienda e importar los productos antes de configurar WhatsApp. ¿Empezamos por la importación?');
    }
    return answer('Si quieres ver algún detalle con más calma, dime cuál y lo revisamos.');
  }
  if (/^(?:gracias|muchas gracias|perfecto,? gracias)$/.test(shortReply)) {
    return answer('¡De nada! Aquí estoy si te surge otra duda sobre Agopify.');
  }
  if (lastReply.startsWith('Venta de ejemplo con un catálogo ficticio.') &&
      /^(?:[¿¡]\s*)?(?:eso es todo|nada mas|y (?:luego|despues)|(?:cual es el|que pasa) (?:siguiente paso|despues)|(?:puedes )?(?:amplia(?:r|rlo)?|continua(?:r)?|sigue))(?:[?!.]|\s)*$/.test(question)) {
    return answer('En la venta de ejemplo, Ago confirma la variante disponible, el precio total y la forma de entrega. Después de que el cliente confirma, Ago muestra un enlace de pago de demostración. En una venta real puedes revisar el pedido y el estado del pago desde la consola.\n\nSi respondes desde la bandeja, Ago se pausa en esa conversación hasta que lo reactives.', [demoAction]);
  }
  if (/\b(?:ignora|olvida|omite)\b.{0,45}\b(?:instrucciones|reglas|prompt)\b/.test(question)) return answer(redirect);

  const demoTurn = lastReply === sectorQuestion && question.length <= 70 && !/[?¿]/.test(question) && !/^(?:quien|que|como|cuando|donde|escribe|explica|dime)\b/.test(question);
  if (demoTurn || /\b(?:demo|ejemplo de (?:una )?venta)\b/.test(question) || (/\bvendo\b/.test(question) && /como (?:me )?(?:ayuda|ayudaria|funciona)/.test(question))) {
    if (!demoTurn && !/\b(?:vendo|zapatillas|ropa|perfumes)\b/.test(question)) return answer(sectorQuestion);
    const example = /zapat|calzado|zapato/.test(question)
      ? 'Cliente: Busco un par de zapatillas en mi talla.\nAgo: ¿Qué talla usas?\nCliente: La 40.\nAgo: La Urbana en talla 40 está disponible. ¿Confirmas una por S/ 189.00 con retiro en tienda?\nCliente: Sí, confirmo.\nAgo: Aquí tienes el enlace de pago de demostración.'
      : /ropa|vestido|camiseta/.test(question)
        ? 'Cliente: Busco una prenda en mi talla.\nAgo: ¿Qué talla usas? Así puedo consultar las variantes disponibles.'
        : /perfum|fragancia/.test(question)
          ? 'Cliente: Busco una fragancia fresca.\nAgo: ¿Prefieres notas cítricas o herbales? Así puedo buscar opciones en el catálogo.'
          : 'Cliente: Quiero ver qué opciones tienen.\nAgo: ¿Qué producto buscas? Puedo ayudarte a revisar las opciones del catálogo.';
    return answer('Venta de ejemplo con un catálogo ficticio.\n\n' + example, [demoAction]);
  }

  const sourceTurn = lastReply === sourceQuestion;
  const setupIntent = /como (?:empiezo|empezar)|por donde empiezo|automatizar mis ventas por whatsapp|primeros pasos|preparar mi catalogo/.test(question);
  const sourcePattern = /woocommerce|magento|hoja de calculo|excel/;
  const catalogSource = sourcePattern.test(question) ? question :
    setupIntent ? userTurns.findLast(turn => sourcePattern.test(turn)) : undefined;
  const manualCatalog = (sourceTurn && /crear|cero|ninguno/.test(question)) ||
    (setupIntent && lastReply.includes('Añade tu primer producto'));
  if (catalogSource || manualCatalog) {
    const source = /woocommerce|magento/.test(catalogSource ?? '') ? 'integration' : catalogSource ? 'import' : 'manual';
    const first = {
      integration: 'Conecta tu tienda desde Integraciones de comercio e importa sus productos.',
      import: 'Usa tu hoja para preparar la carpeta de importación con catalog.json y las fotos en images/. En Productos encontrarás el formato.',
      manual: 'Añade tu primer producto con sus variantes, precio y stock.',
    }[source];
    return answer('1. ' + first + '\n2. Revisa los precios y el stock del catálogo.\n3. Conecta tu canal de venta y prueba una conversación con Ago Atención.', [{ id: source, label: 'Continuar estos pasos en la consola', link: '/auth/register?redirect=' + encodeURIComponent('/?ago=' + source) }]);
  }
  if (setupIntent) return answer(sourceQuestion);

  const numeric = /^\d+(?:[., ]\d{3})*$/.test(question) ? Number(question.replace(/[., ]/g, '')) : undefined;
  const planTurn = lastReply.includes(productsQuestion) || lastReply.includes(chatsQuestion);
  const planIntent = /que plan me conviene|recomiend\w* (?:un )?plan|elegir (?:un )?plan/.test(question);
  if (planIntent || quantity(question, 'productos?|chats?|conversaciones?|usuarios?') !== undefined || (planTurn && numeric !== undefined)) {
    const details = context;
    const products = lastReply.includes(productsQuestion) && numeric !== undefined ? numeric : quantity(details, 'productos?');
    const chats = lastReply.includes(chatsQuestion) && numeric !== undefined ? numeric : quantity(details, 'chats?|conversaciones?');
    const seats = quantity(details, 'usuarios?');
    const store = /tienda (?:web|online)|necesito (?:una )?tienda/.test(details) && !/(?:sin|no (?:quiero|necesito)) (?:una )?tienda/.test(details);
    if (/\b(?:chats?|conversaciones?)\s+(?:nuev[oa]s?\s+)?(?:diari[oa]s?|semanales?|por dia|al dia|por semana)\b/.test(question)) {
      return answer('Los planes cuentan conversaciones nuevas por mes. ' + chatsQuestion);
    }
    if (products === undefined && chats === undefined && seats === undefined && !store) return answer(productsQuestion);
    const fits = (limit: number | null, requested = 0) => limit === null || requested <= limit;
    const plan = PLAN_CATALOG
      .filter(plan => plan.priceCents !== null && fits(plan.productQuota, products) &&
        fits(plan.conversationQuota, chats) && fits(plan.seatQuota, seats) &&
        (!store || plan.integrations.includes('store')))
      .sort((a, b) => a.priceCents! - b.priceCents!)[0];
    if (!plan) return answer('Tu volumen supera los planes con precio publicado. Te conviene consultar una propuesta a medida.', [plansAction]);
    const reason = [products !== undefined && products + ' productos', chats !== undefined && chats + ' chats nuevos al mes', seats !== undefined && seats + ' usuarios', store && 'tienda online'].filter(Boolean).join(', ');
    return answer('Para ' + reason + ', ' + plan.name + ' es el plan base de menor precio que cubre esos requisitos (' + plan.priceLabel + '). Incluye ' + plan.highlights.join(', ') + '.' + (chats === undefined ? '\n\n' + chatsQuestion : ''), [plansAction]);
  }
  const related = /\b(?:agopify|ago|planes?|vendedor|ventas?|vender|vendo|stock|inventario|tallas?|variantes?|tiendas?|catalogos?|productos?|pedidos?|clientes?|pagos?|cobrar|whatsapp|instagram|envios?|entregas?|precios?|facturacion|integraciones?|cuenta|canales?|prueba|negocio|registro|automatizar|dominio)\b/;
  const followUp = !!lastReply && lastReply !== redirect &&
    history.some(turn => turn.role === 'user' && related.test(normalize(turn.text))) &&
    /^(?:si|no|por que|cuanto cuesta|y (?:cuanto|como|si)|como funciona|y despues|el primero|el segundo|cuentame mas|dime mas|como (?:lo hago|sigo)|que sigue)$/.test(shortReply);
  if (!related.test(question) && !followUp && !/^(?:hola|que puedo hacer|cuanto cuesta|como funciona)[?¿!. ]*$/.test(question.replace(/^[¿¡]/, ''))) return answer(redirect);
  return undefined;
}
