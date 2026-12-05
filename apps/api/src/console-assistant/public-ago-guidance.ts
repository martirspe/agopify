import { PLAN_CATALOG } from '../billing/plan-catalog';
import { lastConversationQuestion, pendingInteractionFromReply, understandConversationTurn } from '../common/conversation-replies';
import type { PublicAssistantReplyDto } from './dto/console-assistant.dto';

const normalize = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const plansAction = { id: 'plans', label: 'Ver planes', link: '/#planes' };
const demoAction = { id: 'demo', label: 'Recorrer la demo', link: '/#demo' };
const planOrChannelQuestion = 'Podemos comparar los límites de los planes según tu volumen o ver cómo Ago atendería a tus clientes en WhatsApp e Instagram. ¿Por cuál prefieres empezar?';
const redirect = 'Ese tema queda fuera de mi especialidad. ¿Qué te gustaría resolver sobre tus ventas con Agopify?';
const productsQuestion = '¿Cuántos productos distintos tienes en tu catálogo?';
const chatsQuestion = '¿Cuántas conversaciones nuevas recibes al mes?';
const monthlyEstimate = 'Si solo tienes el dato diario o semanal, basta con una estimación mensual de conversaciones nuevas. También puedes comparar los límites en la sección de planes.';
const sectorQuestion = '¿Qué productos vendes? Así puedo mostrarte una venta de ejemplo.';
const sourceQuestion = '¿Dónde tienes hoy tu catálogo: en WooCommerce o Magento, en una hoja de cálculo o aún por crear?';
const nonMonthlyChats = /\b(?:chats?|conversaciones?)\b[^.!?\n]{0,35}\b(?:diari[oa]s?|semanales?|por dia|al dia|por semana|a la semana)\b/;
const planTopic = /\b(?:plan|planes)\b/;
const channelTopic = /\b(?:canal|canales|whatsapp|instagram)\b/;

function quantity(text: string, units: string): number | undefined {
  const matches = [...text.matchAll(new RegExp('(?:^|[^\\d.,])([0-9]+(?:[., ][0-9]{3})*)\\s+(?:' + units + ')\\b', 'g'))];
  const value = matches.at(-1)?.[1];
  return value === undefined ? undefined : Number(value.replace(/[., ]/g, ''));
}

function expectsMonthlyChats(reply: string): boolean {
  return reply.includes(chatsQuestion) || reply === monthlyEstimate;
}

export function publicGuidance({ prompt, history = [] }: PublicAssistantReplyDto) {
  const question = normalize(prompt.trim());
  const previous = history.at(-1);
  const lastReply = previous?.role === 'assistant' ? previous.text : '';
  const latestQuestion = lastConversationQuestion(lastReply);
  const userTurns = history.flatMap((turn, index) => {
    if (turn.role !== 'user') return [];
    const prior = history[index - 1];
    const value = normalize(turn.text.trim());
    if (/^[\d., ]+$/.test(value) && prior?.role === 'assistant') {
      if (prior.text.includes(productsQuestion)) return [value + ' productos'];
      if (expectsMonthlyChats(prior.text)) return [value + ' chats'];
    }
    return [value];
  });
  userTurns.push(question);
  const context = userTurns.join('\n');
  const answer = (text: string, actions: typeof plansAction[] = []) => ({ text, actions });
  const offersPlanOrChannel = planTopic.test(latestQuestion) && channelTopic.test(latestQuestion) && /\bo\b/.test(latestQuestion);
  const choosingPlanOrChannel = lastReply.trim() === planOrChannelQuestion;
  const pending = offersPlanOrChannel || choosingPlanOrChannel
    ? { kind: 'choice' as const, optionCount: 2 }
    : pendingInteractionFromReply(lastReply);
  const { normalized: shortReply, accepts, declines, ordinal, continuation } =
    understandConversationTurn(prompt, pending, true);
  const acceptsOffer = continuation.kind === 'accept';
  const acceptsPlan = acceptsOffer && planTopic.test(latestQuestion);
  if (offersPlanOrChannel || choosingPlanOrChannel) {
    const optionsText = offersPlanOrChannel ? latestQuestion : normalize(lastReply);
    const planIndex = optionsText.search(planTopic) < optionsText.search(channelTopic) ? 0 : 1;
    if ((continuation.kind === 'select' && continuation.index !== planIndex) || /^(?:(?:primero )?(?:los )?canales|(?:por |uso |vendo por )?(?:whatsapp|instagram))$/.test(shortReply)) {
      return answer('Ago puede responder consultas en WhatsApp e Instagram usando los precios y el stock de tu catálogo. Puedes revisar las conversaciones desde la consola y tomar la atención cuando lo necesites.');
    }
    if (continuation.kind === 'clarify_choice') {
      return answer(choosingPlanOrChannel
        ? 'Si quieres comparar planes, dime cuántos productos tienes aproximadamente. Para ver cómo atendería Ago en tu canal, dime si vendes por WhatsApp o por Instagram.'
        : planOrChannelQuestion, [plansAction]);
    }
  }
  if (acceptsOffer && /\b(?:demo|ejemplo)\b/.test(latestQuestion)) return answer(sectorQuestion, [demoAction]);
  if (acceptsOffer && !acceptsPlan && channelTopic.test(latestQuestion) && /\b(?:saber|ver|cuento|explico)\b/.test(latestQuestion)) {
    return answer('Ago puede responder desde WhatsApp e Instagram con los precios y el stock de tu catálogo. Para probarlo, conecta el canal donde vendes y revisa una conversación de prueba en la consola.', [demoAction]);
  }
  if (acceptsOffer && lastReply.includes('¿Empezamos por la importación?')) {
    return answer('Abre Integraciones de comercio, conecta tu tienda e importa el catálogo. Revisa los precios, las variantes y el stock antes de conectar WhatsApp.');
  }
  if (lastReply && (declines || shortReply === 'tal vez despues')) {
    return answer('Está bien. Si más adelante tienes otra duda sobre Agopify, puedes escribirme aquí.');
  }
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
      (accepts || /^(?:eso es todo|nada mas|y (?:luego|despues)|(?:cual es el|que pasa) (?:siguiente paso|despues)|(?:puedes )?(?:amplia(?:r|rlo)?|continua(?:r)?|sigue))$/.test(shortReply))) {
    return answer('En la venta de ejemplo, Ago confirma la variante disponible, el precio total y la forma de entrega. Después de que el cliente confirma, Ago muestra un enlace de pago de demostración. En una venta real puedes revisar el pedido y el estado del pago desde la consola.\n\nSi respondes desde la bandeja, Ago se pausa en esa conversación hasta que lo reactives.', [demoAction]);
  }
  if (/\b(?:ignora|olvida|omite)\b.{0,45}\b(?:instrucciones|reglas|prompt)\b/.test(question)) return answer(redirect);

  if (accepts && lastReply === sectorQuestion) {
    return answer('Puedes ver una venta de ejemplo con un catálogo ficticio en la demo. Si quieres un ejemplo para tu negocio, dime qué vendes.', [demoAction]);
  }
  const demoTurn = lastReply === sectorQuestion && question.length <= 70 && !/[?¿]/.test(question) && !/^(?:quien|que|como|cuando|donde|escribe|explica|dime)\b/.test(question) && !planTopic.test(question);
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
    return answer('1. ' + first + '\n2. Revisa los precios y el stock del catálogo.\n3. Conecta tu canal de venta y prueba una conversación con Ago.', [{ id: source, label: 'Continuar estos pasos en la consola', link: '/auth/register?redirect=' + encodeURIComponent('/?ago=' + source) }]);
  }
  if (setupIntent || (acceptsOffer && /\b(?:empezar|primeros pasos|configurar tu negocio)\b/.test(latestQuestion) && !planTopic.test(latestQuestion))) return answer(sourceQuestion);

  const numeric = /^\d+(?:[., ]\d{3})*$/.test(question) ? Number(question.replace(/[., ]/g, '')) : undefined;
  const monthlyTurn = expectsMonthlyChats(lastReply);
  const planTurn = lastReply.includes(productsQuestion) || monthlyTurn;
  const planIntent = /que plan (?:me conviene|necesito|se ajusta|me recomiendas)|recomiend\w* (?:un )?plan|elegir (?:un )?plan|retom(?:ar|emos) (?:el|lo de los) planes?/.test(question) ||
    ((offersPlanOrChannel || choosingPlanOrChannel) && continuation.kind === 'select') ||
    ((offersPlanOrChannel || choosingPlanOrChannel) && /^(?:(?:el|los) )?(?:plan|planes)$/.test(shortReply)) ||
    (planTopic.test(question) && /\b(?:primero|prefiero|empecemos|quiero saber|me interesa)\b/.test(question));
  if (planTurn && /^(?:no (?:lo )?se|no tengo (?:el dato|la cifra)|ni idea|aun no lo se)$/.test(shortReply)) {
    return answer('Puedes comparar los límites de catálogo y conversaciones nuevas al mes en la sección de planes. Con una cifra aproximada también puedo ayudarte a acotar las opciones.', [plansAction]);
  }
  if (planIntent || acceptsPlan || quantity(question, 'productos?|chats?|conversaciones?|usuarios?') !== undefined || (planTurn && numeric !== undefined)) {
    const details = context;
    const products = lastReply.includes(productsQuestion) && numeric !== undefined ? numeric : quantity(details, 'productos?');
    const chats = monthlyTurn && numeric !== undefined ? numeric :
      quantity(userTurns.filter(turn => !nonMonthlyChats.test(turn)).join('\n'), 'chats?|conversaciones?');
    const seats = quantity(details, 'usuarios?');
    const storePreference = userTurns.findLast(turn => /\b(?:(?:quiero|necesito|busco) (?:una )?tienda|(?:con|sin) (?:una )?tienda)\b/.test(turn));
    const store = !!storePreference && !/\b(?:sin|no (?:quiero|necesito|busco)) (?:una )?tienda\b/.test(storePreference);
    if (nonMonthlyChats.test(question)) {
      return answer(monthlyTurn
        ? monthlyEstimate
        : 'Los planes cuentan conversaciones nuevas por mes. ' + chatsQuestion, [plansAction]);
    }
    if (products === undefined && chats === undefined && seats === undefined && !store) {
      if (lastReply.includes(productsQuestion)) {
        return answer('Con un aproximado de tu catálogo puedo acotar los planes. También puedes comparar sus límites aquí.', [plansAction]);
      }
      return answer(productsQuestion);
    }
    const fits = (limit: number | null, requested = 0) => limit === null || requested <= limit;
    const plan = PLAN_CATALOG
      .filter(plan => plan.priceCents !== null && fits(plan.productQuota, products) &&
        fits(plan.conversationQuota, chats) && fits(plan.seatQuota, seats) &&
        (!store || plan.integrations.includes('store')))
      .sort((a, b) => a.priceCents! - b.priceCents!)[0];
    if (!plan) return answer('Tu volumen supera los planes con precio publicado. Te conviene consultar una propuesta a medida.', [plansAction]);
    const reason = [products !== undefined && products + ' productos', chats !== undefined && chats + ' chats nuevos al mes', seats !== undefined && seats + ' usuarios', store && 'tienda online'].filter(Boolean).join(', ');
    const nextStep = chats !== undefined ? '' : monthlyTurn ? '\n\n' + monthlyEstimate : '\n\n' + chatsQuestion;
    return answer('Para ' + reason + ', ' + plan.name + ' es el plan base de menor precio que cubre esos requisitos (' + plan.priceLabel + '). Incluye ' + plan.highlights.join(', ') + '.' + nextStep, [plansAction]);
  }
  const related = /\b(?:agopify|ago|plan|planes|vendedor|ventas?|vender|vendo|stock|inventario|tallas?|variantes?|tiendas?|catalogos?|productos?|pedidos?|clientes?|pagos?|cobrar|whatsapp|instagram|envios?|entregas?|precios?|facturacion|integraciones?|cuenta|canal|canales|prueba|negocio|registro|automatizar|dominio)\b/;
  const followUp = !!lastReply && lastReply !== redirect &&
    history.some(turn => turn.role === 'user' && related.test(normalize(turn.text))) &&
    (accepts || ordinal !== null || /^(?:por que|cuanto cuesta|y (?:cuanto|como|si|despues)|como funciona(?: eso)?|como (?:lo hago|sigo)|que sigue|que necesito|que incluye|puedes darme un ejemplo)$/.test(shortReply));
  if (!related.test(question) && !followUp && !/^(?:hola|que puedo hacer|cuanto cuesta|como funciona)[?¿!. ]*$/.test(question.replace(/^[¿¡]/, ''))) return answer(redirect);
  return undefined;
}
