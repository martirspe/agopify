import type { WhatsAppTemplateDraftContent } from '../../core/api/marketing-api.service';
import { commercialTemplateLibrary } from './marketing-template-library';

const alternatives = {
  recuperacion_carrito: {
    body: '¿Quieres continuar tu compra? Hay {{unidades}} unidades en tu carrito de {{comercio}}. Podemos ayudarte a retomarla.',
    callsToAction: ['Retomar mi compra', 'Necesito ayuda'],
  },
  reactivacion_clientes: {
    body: 'Hola, {{cliente}}. Descubre qué hay de nuevo en {{comercio}}. Si te interesa, podemos contarte más por aquí.',
    callsToAction: ['Ver novedades', 'Quiero saber más'],
  },
  promocion_producto: {
    body: '¿Estás buscando {{producto}}? Consulta la promoción de {{comercio}} y te contamos cómo aprovecharla.',
    callsToAction: ['Ver condiciones', 'Consultar promoción'],
  },
  nuevo_producto: {
    body: 'Conoce {{producto}} en {{comercio}}. Si tienes dudas, podemos ayudarte a ver si es lo que necesitas.',
    callsToAction: ['Conocer el producto', 'Hacer una consulta'],
  },
  reposicion_inventario: {
    body: '¿Seguías buscando {{producto}}? Volvió a estar disponible en {{comercio}}. Consulta las opciones por aquí.',
    callsToAction: ['Consultar stock', 'Ver opciones'],
  },
  fidelizacion_clientes: {
    body: 'Gracias por volver, {{cliente}}. En {{comercio}} podemos contarte qué beneficios están disponibles para nuestros clientes.',
    callsToAction: ['Consultar beneficios', 'Quiero saber más'],
  },
} satisfies Record<string, { body: string; callsToAction: string[] }>;

export const copywriterCases = commercialTemplateLibrary.filter(({ draft }) =>
  Object.hasOwn(alternatives, draft.name),
);

export function proposeCopy(useCase: string, suppliedDetail: string) {
  const model = copywriterCases.find(({ draft }) => draft.name === useCase);
  const detail = suppliedDetail.trim();
  if (!model || detail.length > 240 || /[{}]/.test(detail)) return null;
  const { draft, restriction } = model;
  const alternative = alternatives[useCase as keyof typeof alternatives];
  const variants = [draft.body, alternative.body].map((body, index): WhatsAppTemplateDraftContent => ({
    ...draft,
    name: `ago_${draft.name}_${index === 0 ? 'a' : 'b'}`,
    body: detail ? `${body}\n\n${detail}` : body,
  }));
  return { variants, callsToAction: alternative.callsToAction, restriction };
}
