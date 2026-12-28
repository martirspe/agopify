import type { WhatsAppTemplateDraftContent } from '../../core/api/marketing-api.service';
import { commercialTemplateLibrary } from './marketing-template-library';

const alternatives = {
  recuperacion_carrito: {
    tone: 'Servicial. Ofrece ayuda para retomar la compra y evita presionar.',
    body: '¿Quieres continuar tu compra? Hay {{unidades}} unidades en tu carrito de {{comercio}}. Podemos ayudarte a retomarla.',
    callsToAction: ['Retomar mi compra', 'Necesito ayuda'],
  },
  reactivacion_clientes: {
    tone: 'Cercano. Invita a conocer las novedades sin dar por hecho el interés.',
    body: 'Hola, {{cliente}}. Descubre qué hay de nuevo en {{comercio}}. Si te interesa, podemos contarte más por aquí.',
    callsToAction: ['Ver novedades', 'Quiero saber más'],
  },
  promocion_producto: {
    tone: 'Directo. Explica las condiciones de la oferta con datos que puedas comprobar.',
    body: '¿Estás buscando {{producto}}? Consulta la promoción de {{comercio}} y te contamos cómo aprovecharla.',
    callsToAction: ['Ver condiciones', 'Consultar promoción'],
  },
  nuevo_producto: {
    tone: 'Informativo. Destaca una característica comprobada y deja espacio para preguntas.',
    body: 'Conoce {{producto}} en {{comercio}}. Si tienes dudas, podemos ayudarte a ver si es lo que necesitas.',
    callsToAction: ['Conocer el producto', 'Hacer una consulta'],
  },
  reposicion_inventario: {
    tone: 'Claro. Confirma la disponibilidad antes de anunciarla.',
    body: '¿Seguías buscando {{producto}}? Volvió a estar disponible en {{comercio}}. Consulta las opciones por aquí.',
    callsToAction: ['Consultar stock', 'Ver opciones'],
  },
  fidelizacion_clientes: {
    tone: 'Agradecido. Reconoce la preferencia del cliente y explica los beneficios vigentes.',
    body: 'Gracias por volver, {{cliente}}. En {{comercio}} podemos contarte qué beneficios están disponibles para nuestros clientes.',
    callsToAction: ['Consultar beneficios', 'Quiero saber más'],
  },
} satisfies Record<string, { body: string; callsToAction: string[]; tone: string }>;

export const copywriterCases = commercialTemplateLibrary.filter(({ draft }) =>
  Object.hasOwn(alternatives, draft.name),
);

export function proposeCopy(useCase: string, suppliedDetail: string, includeCustomerName = false) {
  const model = copywriterCases.find(({ draft }) => draft.name === useCase);
  const detail = suppliedDetail.trim();
  if (!model || detail.length > 240 || /[{}]/.test(detail)) return null;
  const { draft, restriction } = model;
  const alternative = alternatives[useCase as keyof typeof alternatives];
  const named = draft.variableBindings?.some(({ source }) => source === 'CUSTOMER_NAME');
  const addGreeting = includeCustomerName && !named;
  const greeting = addGreeting ? 'Hola, {{cliente}}. ' : '';
  const variants = [draft.body, alternative.body].map((body, index): WhatsAppTemplateDraftContent => ({
    ...draft,
    name: `ago_${draft.name}_${index === 0 ? 'a' : 'b'}`,
    body: greeting + (detail ? `${body}\n\n${detail}` : body),
    ...(addGreeting && {
      variableExamples: [...draft.variableExamples ?? [], { variable: 'cliente', value: 'Ana' }],
      variableBindings: [...draft.variableBindings ?? [], { variable: 'cliente', source: 'CUSTOMER_NAME' }],
    }),
  }));
  return {
    variants,
    callsToAction: alternative.callsToAction,
    tone: alternative.tone,
    bindings: variants[0].variableBindings ?? [],
    restriction,
  };
}
