/** Prerendered commercial summary of apps/api/src/billing/plan-catalog.ts. */
export const MARKETING_PLANS = [
  {
    name: 'Inicia',
    price: 29,
    description: 'Para tus primeras ventas con IA.',
    chats: '50',
    products: '25',
    seats: '1',
    onlineStore: false,
    prioritySupport: false,
    featured: false,
  },
  {
    name: 'Crece',
    price: 79,
    description: 'Para negocios que venden a diario.',
    chats: '400',
    products: '100',
    seats: '2',
    onlineStore: true,
    prioritySupport: false,
    featured: true,
  },
  {
    name: 'Escala',
    price: 199,
    description: 'Para equipos con más pedidos.',
    chats: '1 200',
    products: '300',
    seats: '5',
    onlineStore: true,
    prioritySupport: false,
    featured: false,
  },
  {
    name: 'Lidera',
    price: 549,
    description: 'Para comercios de alto volumen.',
    chats: '4 000',
    products: '1 000',
    seats: '15',
    onlineStore: true,
    prioritySupport: true,
    featured: false,
  },
] as const;

export const MARKETING_INCLUDED_IN_ALL = [
  'Agente de ventas para WhatsApp e Instagram',
  'Catálogo con precios y stock',
  'Enlaces de pago por chat',
  'Bandeja de mensajes y pedidos',
] as const;

export const MARKETING_QUESTIONS = [
  {
    question: '¿Cómo funciona la prueba gratis?',
    answer:
      'Tienes 7 días del plan Crece y hasta 100 conversaciones nuevas. Empiezas sin tarjeta ni cobros automáticos. Al terminar, elige un plan para seguir vendiendo con Agopify.',
  },
  {
    question: '¿Cómo recomienda productos el agente de ventas?',
    answer:
      'Usa el contexto de la conversación y consulta los precios, variantes y stock de tu catálogo. Puedes cargar productos desde la consola o importarlos desde un archivo.',
  },
  {
    question: '¿Puedo responder personalmente?',
    answer:
      'Sí. Al enviar un mensaje desde la bandeja, la IA se pausa en esa conversación. Puedes reactivarla cuando termines. También puedes ajustar su estilo y probarlo antes de activar tus canales.',
  },
  {
    question: '¿Cómo recibo el pago de mis clientes?',
    answer:
      'Vincula tu cuenta de Mercado Pago para enviar enlaces de pago desde el chat. Los métodos disponibles, como tarjeta o Yape, dependen de tu cuenta. El dinero llega a tu cuenta de Mercado Pago.',
  },
  {
    question: '¿Hay costos adicionales al plan?',
    answer:
      'El precio de tu plan se muestra en soles e incluye IGV. Las tarifas de mensajería de Meta y de procesamiento de Mercado Pago se pagan por separado a cada proveedor.',
  },
  {
    question: '¿Puedo cambiar de plan o ampliar mi capacidad?',
    answer:
      'Sí. Puedes cambiar de plan según tu volumen de conversaciones, productos y usuarios. También puedes consultar tu consumo y sumar paquetes de chats desde la consola.',
  },
  {
    question: '¿En qué planes está incluida la tienda online?',
    answer:
      'La tienda online está incluida desde Crece. Elige una plantilla, personalízala y activa tu tienda con el mismo catálogo que usa tu agente. Para vender, configura tus entregas y conecta tu cuenta de Mercado Pago.',
  },
] as const;
