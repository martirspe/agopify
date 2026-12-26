import type { WhatsAppDraftVariableBinding, WhatsAppTemplateDraftContent } from '../../core/api/marketing-api.service';

type LibraryVariable = [
  variable: string,
  example: string,
  source: WhatsAppDraftVariableBinding['source'],
];

interface LibraryTemplate {
  title: string;
  recommendation: string;
  restriction: string;
  draft: WhatsAppTemplateDraftContent;
}

function template(
  title: string,
  name: string,
  requestedCategory: 'MARKETING' | 'UTILITY',
  body: string,
  variables: LibraryVariable[],
  recommendation: string,
  restriction: string,
): LibraryTemplate {
  return {
    title, recommendation, restriction,
    draft: {
      name, language: 'es', requestedCategory, body,
      variableExamples: variables.map(([variable, value]) => ({ variable, value })),
      variableBindings: variables.map(([variable, , source]) => ({ variable, source })),
    },
  };
}

export const commercialTemplateLibrary: readonly LibraryTemplate[] = [
  template('Confirmación de pedido', 'confirmacion_pedido', 'UTILITY',
    'Recibimos tu pedido {{pedido}}. Te avisaremos cuando esté listo para el envío.',
    [['pedido', 'PED-1042', 'ORDER_CODE']],
    'Úsala después de registrar el pedido.', 'Limita el mensaje al pedido del destinatario.'),
  template('Confirmación de pago', 'confirmacion_pago', 'UTILITY',
    'Confirmamos el pago de {{importe}} correspondiente a tu pedido {{pedido}}. Gracias por tu compra.',
    [['importe', 'S/ 89.00', 'PAYMENT_AMOUNT'], ['pedido', 'PED-1042', 'ORDER_CODE']],
    'Comprueba que el pago esté confirmado.', 'Usa el importe del pago asociado al pedido.'),
  template('Pago pendiente', 'pago_pendiente', 'UTILITY',
    'El pago del pedido {{pedido}} sigue pendiente. Si ya pagaste, responde a este mensaje para ayudarte a verificarlo.',
    [['pedido', 'PED-1042', 'ORDER_CODE']],
    'Verifica el estado antes de preparar el recordatorio.', 'Omite el recordatorio si el pedido ya se pagó o se canceló.'),
  template('Actualización de pedido', 'actualizacion_pedido', 'UTILITY',
    'Tu pedido {{pedido}} está en preparación. Te avisaremos cuando tengamos novedades.',
    [['pedido', 'PED-1042', 'ORDER_CODE']],
    'Edita el texto para reflejar el estado real del pedido.', 'Usa el código del pedido del destinatario.'),
  template('Pedido enviado', 'pedido_enviado', 'UTILITY',
    'Tu pedido {{pedido}} salió a destino. El código de seguimiento es {{seguimiento}} para consultar el envío.',
    [['pedido', 'PED-1042', 'ORDER_CODE'], ['seguimiento', 'ENV-8125', 'SHIPMENT_TRACKING_CODE']],
    'Verifica que el transportista ya recibió el paquete.', 'Requiere un código de seguimiento del envío.'),
  template('Pedido entregado', 'pedido_entregado', 'UTILITY',
    'El pedido {{pedido}} figura como entregado. Si tienes alguna consulta sobre la entrega, responde a este mensaje.',
    [['pedido', 'PED-1042', 'ORDER_CODE']],
    'Úsala al recibir la confirmación de entrega.', 'Comprueba que la entrega corresponda al pedido del destinatario.'),
  template('Seguimiento de envío', 'seguimiento_envio', 'UTILITY',
    'Puedes consultar el estado de tu envío con el código {{seguimiento}} en el sitio del transportista.',
    [['seguimiento', 'ENV-8125', 'SHIPMENT_TRACKING_CODE']],
    'Puedes incluir el nombre del transportista si se conoce.', 'Usa el código asignado al envío del destinatario.'),
  template('Recuperación de carrito', 'recuperacion_carrito', 'MARKETING',
    'Dejaste {{unidades}} unidades en tu carrito de {{comercio}}. Si quieres retomar tu compra, responde a este mensaje.',
    [['unidades', '2', 'CART_QUANTITY'], ['comercio', 'Casa Lima', 'STORE_NAME']],
    'Comprueba que el carrito siga pendiente.', 'Requiere consentimiento promocional vigente.'),
  template('Reactivación de clientes', 'reactivacion_clientes', 'MARKETING',
    'Hola, {{cliente}}. En {{comercio}} tenemos novedades que podrían interesarte. Responde si quieres conocerlas.',
    [['cliente', 'Ana', 'CUSTOMER_NAME'], ['comercio', 'Casa Lima', 'STORE_NAME']],
    'Adapta el mensaje a clientes que compraron anteriormente.', 'Requiere consentimiento promocional vigente.'),
  template('Promoción', 'promocion_producto', 'MARKETING',
    'Tenemos una promoción para {{producto}} en {{comercio}}. Responde si quieres conocer las condiciones.',
    [['producto', 'Taza de cerámica', 'PRODUCT_NAME'], ['comercio', 'Casa Lima', 'STORE_NAME']],
    'Indica la vigencia y las condiciones de la promoción al personalizarla.', 'Requiere consentimiento promocional y una oferta vigente.'),
  template('Nuevo producto', 'nuevo_producto', 'MARKETING',
    'Ya puedes conocer {{producto}} en {{comercio}}. Responde si quieres ver más detalles.',
    [['producto', 'Taza de cerámica', 'PRODUCT_NAME'], ['comercio', 'Casa Lima', 'STORE_NAME']],
    'Personaliza el texto con un atributo comprobado del producto.', 'Requiere consentimiento promocional vigente.'),
  template('Reposición de inventario', 'reposicion_inventario', 'MARKETING',
    'Volvimos a tener {{producto}} en {{comercio}}. Responde si quieres consultar la disponibilidad.',
    [['producto', 'Taza de cerámica', 'PRODUCT_NAME'], ['comercio', 'Casa Lima', 'STORE_NAME']],
    'Comprueba el stock antes de anunciar la reposición.', 'Requiere consentimiento promocional vigente.'),
  template('Fidelización', 'fidelizacion_clientes', 'MARKETING',
    'Gracias por tu preferencia, {{cliente}}. Responde si quieres conocer los beneficios para clientes de {{comercio}}.',
    [['cliente', 'Ana', 'CUSTOMER_NAME'], ['comercio', 'Casa Lima', 'STORE_NAME']],
    'Detalla los beneficios vigentes al personalizarla.', 'Requiere consentimiento promocional vigente.'),
  template('Solicitud de valoración', 'solicitud_valoracion', 'UTILITY',
    '¿Cómo fue tu experiencia con el pedido {{pedido}}? Puedes compartir tu valoración respondiendo a este mensaje.',
    [['pedido', 'PED-1042', 'ORDER_CODE']],
    'Vincula la solicitud a un pedido entregado.', 'Limita la solicitud a la compra indicada y evita incentivos.'),
  template('Atención posventa', 'atencion_posventa', 'UTILITY',
    'Estamos disponibles para ayudarte con el pedido {{pedido}}. Responde a este mensaje si necesitas asistencia.',
    [['pedido', 'PED-1042', 'ORDER_CODE']],
    'Adapta el texto a la asistencia relacionada con la compra.', 'Limita el mensaje al pedido del destinatario.'),
  {
    title: 'Autenticación',
    recommendation: 'Reserva esta categoría para códigos de verificación de un solo uso.',
    restriction: 'Usa un botón para copiar el código y una caducidad en minutos. La vista previa usa un código de muestra.',
    draft: { name: 'codigo_verificacion', language: 'es', requestedCategory: 'AUTHENTICATION', body: '', otpButtonText: 'Copiar código', otpExpirationMinutes: 10 },
  },
];
