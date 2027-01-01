# Changelog

Historial de cambios relevantes de Agopify. El contenido más reciente aparece primero. Seguimos las convenciones de [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

## [Unreleased]

- La página principal enlaza a las demos interactivas de los tres temas y muestra capturas actualizadas. Las demos permiten abrir una ficha, el carrito, el pago de muestra, la confirmación y el centro legal.

- Los pies muestran las redes sociales del comercio como botones con etiqueta visible y foco de teclado.

- Impulso separa la franja de información de compra de la galería del producto y reagrupa sus elementos según el espacio disponible.

- Los temas aplican una escala tipográfica adaptable a títulos, tarjetas, precios y acciones. Los nombres de producto pueden ocupar más líneas cuando crece el texto.

- Los pies de Clásica, Selecta e Impulso organizan la identidad, la navegación y la información de compra en una composición compartida que se adapta a cada tema.

- Clásica, Selecta e Impulso tienen iconos de pestaña propios cuando el comercio usa el favicon predeterminado.

- Las casillas de Clásica, Selecta e Impulso comparten estados de interacción y adoptan el color y la forma del tema en filtros y checkout.

- La demo de Selecta incorpora fotografía editorial para la portada, las categorías y la campaña de cuidado. La portada entrega una imagen adaptada al ancho de pantalla. El catálogo de muestra usa productos ficticios con fotografía propia, títulos, descripciones y categorías de ejemplo.

- El carrito rápido alinea la foto con los datos y controles de cada producto. El selector de cantidad comparte los estados de interacción con la ficha de producto.

- Clásica, Selecta e Impulso muestran una vista rápida del carrito desde la cabecera, con productos, cantidades, subtotal y acceso al carrito completo.

- En Selecta, solo el botón del producto elegido muestra el estado de compra mientras se abre el pago.

- Las fichas de producto muestran las características disponibles sin repetir la descripción. Selecta reserva el desglose de piezas para los sets y omite los códigos internos del bloque descriptivo.

- Selecta simplifica la aceptación de términos y muestra la tarifa referencial de envío una sola vez. Las recomendaciones alinean fotos, precios y acciones según el espacio disponible.

- Las demos de tienda redirigen los enlaces antiguos del catálogo a su ruta canónica y conservan los parámetros de búsqueda y filtros.

- Selecta centra la navegación y la selección de inicio, alinea los precios y las acciones por fila, mejora el encuadre de las fotos y adapta los controles de compra y las páginas legales a pantallas estrechas.

- Impulso alinea precios, variantes y acciones del catálogo por fila, simplifica la selección en móvil y acorta los textos de portada.

- Selecta e Impulso refinan los acordeones del catálogo con cheurones y estados de filtro visibles.

- Selecta e Impulso muestran desplegables adaptados al tacto, con selección visible y opciones que se ajustan al ancho disponible.

- Impulso compacta la navegación y la búsqueda móvil, destaca la talla seleccionada y simplifica el catálogo y el resumen de compra.

- La demo de Impulso muestra las zapatillas en primer plano y conserva la vista lateral en la galería.

- La galería móvil de Impulso aprovecha el ancho de la ficha y muestra cada foto con su proporción original.

- Impulso muestra las fotos de producto completas, separa las imágenes editoriales del catálogo y simplifica el acceso por categoría.

- Impulso aligera los títulos y reserva la fotografía de portada para su campaña. La demo incorpora fotos propias para la camisa, el pantalón y la primera historia.

- Impulso alinea la navegación, la búsqueda y las cuadrículas editoriales, comparte los controles de tienda y muestra el estado de las preguntas frecuentes.

- Impulso refina la portada, la cuadrícula de productos y los resúmenes del carrito, checkout y pedido.

- Selecta mejora la jerarquía del estado y del resumen en la confirmación de pedido.

- Selecta incorpora un resumen desplegable en el checkout móvil y alinea los importes y controles de entrega y pago con el carrito.

- Selecta simplifica el resumen de la bolsa, adapta los controles de cantidad a pantallas pequeñas y respeta el stock de cada variante.

- Selecta prioriza el nombre, la galería y los controles de compra en su ficha de producto y adapta su composición a móvil y escritorio.

- El catálogo de Selecta alinea la cabecera y los filtros, muestra cuatro tarjetas por fila en pantallas amplias y compacta la búsqueda y los controles en móvil.

- Selecta reorganiza su inicio para dar prioridad al acceso a la tienda y a la fotografía editorial en móvil y escritorio.

- El borrador A/B estima cuántas observaciones evaluables necesita cada variante según la métrica principal y la diferencia mínima de interés.

- Ago consulta automáticamente en Mercado Pago los reembolsos pendientes y actualiza el pedido aunque no llegue el webhook.

- Pedidos permite al dueño o administrador reembolsar el saldo restante de un pedido de Ago después de una devolución parcial confirmada por Mercado Pago.

- El historial A/B muestra resultados por segmento de compra del CRM cuando la revisión reúne suficiente evidencia para las métricas elegidas.

- Pedidos permite consultar en Mercado Pago los reembolsos pendientes de Ago y muestra el importe devuelto y el saldo pendiente cuando la devolución es parcial.

- El informe A/B compara variantes en la misma franja y sugiere cuál volver a probar cuando la métrica principal mejora sin una caída de la secundaria.

- Pedidos permite reembolsar el cobro de Ago por falta de inventario y reintentar la misma devolución hasta que el proveedor la confirme.

- Los experimentos A/B sugieren franjas de envío para cada variante cuando sus métricas verificadas reúnen suficiente muestra comparable.

- Cuando vence una retención de Ago, el pedido vuelve a comprobar el inventario antes de liquidarse. Si el cobro ya se acreditó y faltan unidades, Pedidos permite revisar y confirmar la operación cuando haya stock.

- Las campañas A/B muestran por revisión las exposiciones confirmadas, las métricas observadas y la suficiencia descriptiva de cada grupo.

- Los pedidos nuevos de Ago con catálogo sincronizado comprueban el saldo al guardar y retienen las unidades durante 15 minutos.

- La tienda y las reservas LIVE respetan las unidades retenidas por Ago tras confirmar un cambio de borrador sincronizado.

- El historial A/B identifica la falta de exposiciones verificadas antes de comparar el rendimiento de los grupos.

- Los experimentos de campaña conservan el objetivo, las métricas elegidas y la ventana de medición en el historial de simulaciones.

- Los borradores de campaña guardan una segunda plantilla de Marketing y el porcentaje de control para la vista previa A/B.

- La validación simulada de campañas muestra la distribución de la audiencia elegible entre grupos A/B y un grupo de control opcional.

- La asistencia de Ago en Marketing usa comandos de solo lectura y tiene un interruptor de configuración independiente del despacho.

- El chat de Ago en Marketing permite a dueños y administradores consultar el resumen, los resultados atribuidos y los borradores de campaña de su comercio.

- Ago muestra oportunidades de seguimiento por emisor y un recuento de carritos abandonados del comercio. La revisión usa el consentimiento vigente y los estados actuales de pedidos y conversaciones.

- Ago reserva durante 15 minutos las unidades de productos sincronizados tras confirmar un cambio de borrador. Si dos compradores confirman a la vez, Ago comprueba el saldo antes de aplicar cada cambio.

- Ago recomienda productos del catálogo publicado desde los borradores de campaña y muestra su precio vigente y el motivo de cada sugerencia.

- Ago compara periodos completos por moneda y señala segmentos con pedidos pendientes de pago y plantillas de Marketing con calidad baja.

- Ago ofrece recomendaciones de revisión a partir del panel de Marketing, las métricas del emisor y la simulación de campaña.

- Ago Copywriter recomienda un tono por caso de uso y permite personalizar el saludo con el nombre del cliente.

- Ago Copywriter propone dos variantes de mensaje y llamadas a la acción para crear borradores revisables en el editor de WhatsApp.

- Ago convierte descripciones de audiencias en reglas revisables en el editor de Marketing.

- El constructor de Ago sugiere plantilla, fecha y presupuesto y admite objetivos de campaña combinados.

- La consola de Marketing convierte una descripción breve en una propuesta de campaña revisable con Ago.

- Marketing descuenta los reembolsos parciales confirmados de los ingresos netos atribuidos sin duplicar ajustes por reintentos.

- Marketing registra respuestas verificables de botones de WhatsApp y permite desglosar pedidos por canal, cuenta, plantilla, segmento y variante del enlace.

- Marketing incorpora un panel de resultados por origen, fecha y moneda con filtros de periodo y modelo de atribución.

- Un comercio puede sincronizar el mismo producto desde dos conexiones Magento. Cada conexión conserva su inventario y las importaciones existentes mantienen su URL.

- Los borradores con Magento MSI verifican el saldo vendible de cada variante en el stock asignado al sitio web de la tienda.

- Marketing muestra reversiones completas e ingresos netos atribuidos en los tres modelos de atribución.

- Marketing incorpora atribución de primer y último contacto, ventanas de uno a siete días y conversiones asistidas.

- Marketing vincula pedidos y conversiones pagadas de la tienda a campañas y automatizaciones mediante enlaces verificables de siete días.

- Marketing muestra los estados de WhatsApp y las respuestas con referencia explícita por emisor durante los últimos 30 días.

- Marketing muestra destinatarios únicos, procesamientos y costes simulados por campaña, además de coincidencias y objetivos por versión de automatización.

- Marketing incorpora eventos de inicio de checkout, etiquetas de clientes, cambios de segmento y fechas programadas al simulador de automatizaciones.

- Ago verifica en origen el precio y el stock de los productos sincronizados al proponer y confirmar cambios de un borrador. Si cambia el precio, solicita una nueva confirmación.

- El constructor de Marketing admite objetivos simulados y ramas que enlazan distintos pasos según el resultado de una condición.

- Ago permite agregar, sustituir o quitar productos, ajustar cantidades por línea y cambiar el destino de entrega en borradores elegibles. El comprador confirma el pedido completo con el total recalculado.

- La consola de Marketing incorpora un constructor visual para editar, publicar y simular automatizaciones.

- Ago prepara y aplica cambios de cantidad confirmados por el comprador en borradores de chat elegibles. El comprador ve el nuevo total antes de autorizarlo.

- Las automatizaciones simuladas de eventos de dominio comprueban las condiciones vigentes al reanudarse después de una espera.

- Marketing simula automatizaciones al recuperar disponibilidad de un producto, iniciar o abandonar una conversación y cambiar la puntuación de una oportunidad comercial.

- Marketing simula eventos de carritos anónimos con permiso opcional y cambios de perfiles del CRM derivados de pedidos y vínculos confirmados.

- Marketing puede simular automatizaciones a partir de carritos recuperables guardados o abandonados y de altas o cambios de perfil en el CRM.

- Marketing puede simular automatizaciones a partir de cambios confirmados en pedidos, con captura y procesamiento desactivados por defecto.

- Marketing ofrece seis automatizaciones preconfiguradas que los administradores pueden copiar a borradores editables para simulación.

- Cuando un comprador pide cambiar un pedido registrado, Ago le indica qué datos enviar en el mismo chat para que el equipo revise el producto, la cantidad o la entrega.
- Ago retoma el checkout cuando el comprador confirma «solo lo disponible» tras una oferta de stock parcial.

- La consola unifica Guardar y Descartar en una barra compartida que aparece al editar y se adapta al espacio disponible. Envíos muestra las opciones de entrega guardadas junto al formulario.

- Los ajustes de Envíos están en Configuración. El despacho y el seguimiento de cada compra se gestionan desde el detalle del pedido.

- Ago deriva al equipo las solicitudes de actualizar o editar pedidos existentes e informa al comprador que el cambio está por confirmar.

- Marketing permite editar borradores y publicar versiones inmutables de las automatizaciones simuladas. Cada ejecución conserva la versión con la que empezó.

- Las automatizaciones simuladas guardan su progreso durante las esperas y pueden reanudarse desde PostgreSQL tras reiniciar el worker.

- Marketing permite probar secuencias de acciones de automatización con datos sintéticos y consultar el resultado persistido de cada paso.

- Ago responde consultas de precio y stock durante el checkout y conserva la selección pendiente.

- Marketing evalúa condiciones de los disparadores con eventos sintéticos. El resultado distingue reglas cumplidas, incumplidas y datos ausentes, y muestra qué disparadores quedan habilitados para continuar.

- Marketing permite registrar disparadores y probarlos con eventos sintéticos. La API conserva las coincidencias por comercio y devuelve el mismo resultado ante entregas duplicadas.

- El worker de campañas simuladas recupera lotes pendientes a partir de PostgreSQL tras perder la cola y cierra los trabajos que ya tienen un resultado persistido.

- Ago describe los cafés con su origen y sus notas de sabor en una frase breve.

- Marketing permite fijar un cupo diario por campaña y programar lotes de destinatarios en modo simulado. La consola muestra el cupo utilizado, los pendientes y la próxima ejecución.

- Marketing permite configurar ventanas de envío y horarios silenciosos diarios en campañas simuladas. La vista previa y la ejecución respetan la zona horaria de la campaña y priorizan el horario silencioso.

- Ago presenta los productos con sus medidas y precios en frases breves. Al pasar del catálogo general a una categoría, muestra opciones nuevas y adapta la pregunta al contexto. En los cierres consecutivos evita repetir el agradecimiento.

- Marketing permite configurar campañas recurrentes diarias, semanales y mensuales en modo simulado.

- Marketing permite limitar las simulaciones de campaña por destinatario en 24 horas y muestra las exclusiones por frecuencia en la estimación.

- Ago conserva la opción elegida, distingue una categoría de un producto y ofrece una alternativa relacionada de menor precio cuando corresponde. Al recibir un rechazo, cierra la conversación sin insistir. Las solicitudes de novedades pasan al equipo.

- Marketing permite volver a poner en cola una simulación de campaña tras un fallo técnico y consultar su estado.

- Marketing permite pausar, reanudar y cancelar simulaciones de campañas programadas desde la consola.

- Marketing incorpora la ejecución automática de campañas programadas en modo simulado mediante BullMQ y Redis.

- Marketing permite ejecutar manualmente una simulación de campaña programada y consultar su resultado por revisión.

- Marketing permite guardar un presupuesto máximo por campaña y compararlo con una estimación de costes basada en destinatarios elegibles y una tarifa sintética.

- Marketing permite guardar y validar la fecha, la hora y la zona horaria de un borrador de campaña.

- El constructor de campañas permite configurar valores de plantilla y referencias multimedia, y revisar el texto resuelto en la validación simulada.

- El constructor de campañas de Marketing permite seleccionar el emisor, la audiencia y la plantilla, y validar el borrador mediante una simulación local.

- Las métricas de Ago distinguen por versión del prompt los envíos de WhatsApp entregados, leídos, fallidos y sin recibo.

- Marketing incorpora una API para guardar y editar borradores de campaña y agiliza la consulta de perfiles del CRM con pedidos paginados por fecha e identificador.

- Ago Core permite ampliar la versión del prompt aprobada a un negocio de producción mediante una configuración explícita y reversible.

- Marketing permite guardar audiencias estáticas con clientes del CRM y consulta la elegibilidad de WhatsApp por lotes.

- Marketing permite editar audiencias guardadas y crear segmentos con grupos AND/OR anidados y exclusiones.

- Ago Core procesa todos los mensajes mediante el inbox durable. La evaluación de conversaciones verifica el cambio explícito de producto con precios del catálogo vigente.

- Marketing sincroniza la categoría efectiva mediante webhooks firmados y empieza el motor de audiencias con reglas, vista previa y snapshots de clientes del CRM.

- Ago permite aprobar una versión del prompt comercial para negocios seleccionados mediante un informe de evaluación vinculado a la revisión y una versión de reversión.

- Marketing actualiza la calidad del catálogo de WhatsApp mediante webhooks firmados y conserva la última valoración ante duplicados y entregas fuera de orden.

- Marketing actualiza los estados de plantillas desde webhooks firmados de WhatsApp y protege el catálogo frente a entregas duplicadas y fuera de orden.

- Ago registra la aprobación de cada nueva versión del prompt comercial y comprueba su evidencia de evaluación y la versión disponible para reversión.

- Marketing incorpora plantillas de autenticación con copia de código, caducidad configurable y vista previa de OTP sintético.

- Marketing permite preparar encabezados de imagen, vídeo y documento con muestras sintéticas para la revisión simulada de plantillas.

- Las trazas de Ago identifican la versión del prompt comercial, incluso cuando la respuesta final se genera mediante reglas deterministas tras un fallo del modelo.

- Marketing permite preparar y previsualizar botones de WhatsApp con sufijo variable y guardarlos en solicitudes de revisión simuladas.

- Selecta organiza el pie de tienda en identidad, información de compra y políticas, con una composición adaptable y créditos separados.

- Selecta ajusta la portada y la franja de compra, unifica la presentación de colecciones y evita repetir descripciones idénticas en la ficha de producto.

- Marketing conserva las revisiones simuladas, muestra su historial y prepara el payload Meta de los borradores de texto sin realizar solicitudes externas.

- Selecta incorpora el listado y detalle de colecciones desde el catálogo. Las tres plantillas cargan la vista de colecciones al navegar a ella.

- La consola limita a 12 segundos la restauración de sesión, incluida la espera entre pestañas, para que una renovación detenida no bloquee el arranque.

- Todos los temas de Tienda web se pueden elegir y publicar con cualquier rubro. La cabecera usa acciones en cápsula y menús con iconos. El nombre del tema encabeza la vista previa y la biblioteca distingue la selección del acceso a la demo.

- «Ver tienda» es la acción principal de la cabecera de Temas. Los botones de guardado y las acciones de Tienda web muestran un indicador circular mientras se completan.

- Tienda web destaca la vista previa del diseño, da acceso a la configuración de su dirección y adapta las columnas de la biblioteca al espacio disponible. El rubro del negocio se configura en Preferencias.

- Se retiró Rosaline del catálogo, el editor y las demos. Si una tienda conserva una selección de ese tema, se muestra con el modo de recuperación de Clásica.

- Impulso acorta la galería móvil y reúne la navegación del catálogo. El carrito muestra el resumen antes de las recomendaciones y checkout coloca el total antes del pago en el orden de lectura. La demo permite revisar una confirmación de ejemplo.

- Impulso reorganiza la portada para que la acción de compra se lea antes de la fotografía en móvil. Inicio reutiliza la cuadrícula del storefront y el catálogo conserva una única búsqueda.

- Marketing incorpora un contrato de API para probar el envío de borradores de WhatsApp a revisión con un proveedor simulado.

- Marketing añade una biblioteca de modelos de WhatsApp con vista previa y ejemplos. Los modelos compatibles se pueden personalizar y guardar como borradores.

- El historial de Mensajes deja espacio entre la última burbuja y el área de escritura al llegar al final del chat.

- En Mensajes, la barra de desplazamiento recorre toda la altura de la lista de conversaciones y del historial.

- La bandeja de Mensajes ordena las conversaciones por la hora de su último mensaje, de más reciente a más antiguo.

- El menú lateral oculta Marketing en el plan Crece.

- Los tooltips de la consola usan forma de cápsula en una línea y esquinas redondeadas cuando el texto ocupa varias.

- El editor móvil de productos usa la cabecera para navegar, descartar y guardar cambios. La navegación inferior vuelve al salir del editor.

- La navegación inferior flotante usa el mismo tratamiento en las vistas móviles de la consola.

- Clientes detecta posibles duplicados entre compras web por coincidencia de contacto y permite confirmar, descartar o retirar vínculos.

- Ago integra la identidad y el selector del agente en una tarjeta de la consola con estados de actividad y controles compartidos.

- Marketing permite vincular variables de WhatsApp con datos del comercio y comprobar si se resuelven para una revisión y un contexto concretos.

- Los menús, selectores y secciones desplegables de la consola comparten el indicador de expansión del sistema de diseño.

- Perfil del cliente en Mensajes destaca la ficha y la actividad reciente y usa filas desplegables compactas del sistema de diseño.

- Marketing permite validar los borradores guardados de WhatsApp y corregir errores de texto y variables antes de solicitar revisión.

- Oportunidad y Perfil del cliente comparten la jerarquía visual y las secciones desplegables del sistema de diseño.

- Mensajes adapta los accesos de la cabecera al ancho del panel de conversación y alinea los márgenes del historial, el pedido y la respuesta.

- La cabecera de Mensajes separa los accesos a Oportunidad y Perfil del cliente de la fila de estado. El selector de responsable muestra la asignación guardada al abrirse.

- Mensajes agrupa intervenciones consecutivas, destaca las conversaciones pendientes y añade ayudas a las acciones de icono.

- Mensajes comparte el aviso de ventana cerrada entre canales y vuelve a distribuir las burbujas en todo el ancho del historial.

- Mensajes centra el historial para acercar las burbujas y muestra en la bandeja la fecha y hora del mensaje que acompaña el extracto.

- Mensajes reduce las etiquetas de la bandeja y reúne el aviso de WhatsApp con la selección de plantillas en una sola barra.

- Mensajes guarda el responsable de la conversación al seleccionarlo.

- La cabecera de Mensajes agrupa la identidad y el estado de atención. Perfil del cliente reutiliza los controles y secciones desplegables del sistema de diseño.

- TikTok LIVE se abre desde Canales. Durante una sesión operativa activa, el menú lateral muestra un acceso directo al panel de la sesión.

- Mensajes despeja la cabecera y organiza las opciones del cliente, la oportunidad y la conversación en paneles con secciones desplegables.

- Mensajes mejora los paneles de oportunidad y perfil, agrupa las acciones de conversación e incorpora un selector de plantillas de WhatsApp con vista previa. «Sin atender» se gestiona desde las acciones y aparece como etiqueta en la lista cuando está activo.

- Preferencias permite añadir, cambiar y quitar la imagen que aparece al compartir el enlace de inicio de la tienda.

- Los borradores de WhatsApp admiten botones y ejemplos de variables que se reflejan en la vista previa.

- El editor de borradores de WhatsApp permite añadir encabezado y pie de texto y previsualizar el mensaje mientras se edita.

- Marketing permite duplicar borradores de WhatsApp y eliminarlos con confirmación.

- Marketing adopta los paneles, selectores y avisos del sistema de diseño de la consola.

- Al guardar un producto publicado, el encabezado conserva la acción «Ver en tienda» mientras se actualiza la información de la tienda.

- Tienda web muestra solo Preferencias en su rama del menú principal. Identidad, datos legales, automatizaciones, dominio y analítica se encuentran en Preferencias, en el menú de acciones de la tienda y en el buscador.
- Preferencias muestra la visibilidad y una vista previa del enlace público que se actualiza al editar su título y descripción.

- Marketing permite crear y editar borradores locales de plantillas de WhatsApp con categoría solicitada y protección frente a ediciones simultáneas.

- El catálogo de plantillas de WhatsApp permite buscar por nombre, filtrar por estado y categoría y ordenar alfabéticamente.

- La consola de Marketing permite consultar y sincronizar las plantillas de WhatsApp de un emisor. Muestra el estado de revisión, la calidad disponible y la última actualización del catálogo.

- Marketing incorpora una API de sincronización manual del catálogo de plantillas de WhatsApp por comercio y cuenta.

- Agopify incorpora la lectura interna del catálogo de plantillas de WhatsApp con estados de revisión, categoría efectiva y calidad disponible.

- Marketing permite a dueños y administradores borrar las referencias de evidencia de consentimiento de un destinatario y admite retención automática configurable. Las bajas conservan su efecto.

- WhatsApp recupera bajas promocionales históricas cuando una reentrega firmada coincide con el mensaje original.

- Activar Píxel y Analytics mantiene un solo acceso a la analítica de la tienda. Métricas usa el ícono de gráfica de línea.

- Las acciones principales de la consola muestran íconos según su función con el estándar del sistema de diseño.

- El acceso a Marketing se habilita automáticamente con un plan activo compatible.

- Tu plan muestra un resumen de la suscripción. Cambiar plan abre la selección y la comparativa en una vista aparte.

- Planes destaca el total a pagar y mantiene visible la columna de conceptos al desplazar la comparativa.

- Las barras de desplazamiento verticales de la consola conservan un margen en ambos extremos del recorrido.

- WhatsApp conserva las bajas promocionales verificadas cuando la captura de altas de Marketing está desactivada.

- Marketing requiere un plan activo desde Crece para consultar emisores y administrar sus pausas de WhatsApp. La tabla de Planes muestra esta disponibilidad.

- Planes usa el encabezado y el menú de acciones compartidos con Productos, el selector de período de la consola y una comparativa directa de precios, cuotas e integraciones.

- Planes presenta la cotización a medida debajo de los planes de compra directa.

- Marketing permite consultar y gestionar desde la consola las pausas del comercio y de los emisores de WhatsApp.

- Marketing usa el marco de contenido y la sección compartida de la consola para su resumen de WhatsApp.

- Agopify actualiza los precios y packs de chats para nuevas compras y ajusta las cuotas de los planes superiores para el piloto. Los planes activos aplican el catálogo vigente y los packs ya acreditados conservan sus saldos. Planes aclara los cargos de WhatsApp Business y dominio propio.

- La consola permite comparar las funciones y los límites de cada plan, incluidas las integraciones y las cuotas de IA para la tienda.

- Marketing permite registrar y auditar pausas por comercio y emisor de WhatsApp desde la API. Ambos controles comienzan en pausa y los envíos siguen desactivados.

- El inicio de la consola reúne los pendientes en una sola lista y muestra los resultados de Ago cuando hay pedidos atribuidos.

- Mensajes carga los 200 mensajes más recientes de una conversación y los muestra en orden cronológico.

- Marketing registra la autorización y la baja explícitas de promociones por WhatsApp cuando se habilita la función. Los administradores pueden consultar el estado y registrar una baja desde la API.

- El menú móvil del editor de Productos permite agregar otro producto aunque el actual aún no tenga enlace público.

- Los administradores pueden consultar el estado de WhatsApp desde la nueva sección de Marketing cuando se habilita la vista. Los envíos de Marketing permanecen desactivados.

- Los mensajes salientes de WhatsApp muestran entrega, lectura o fallo en el historial de la conversación cuando hay confirmación del proveedor.

- El equipo puede programar un recordatorio de pago fuera de la ventana de 24 horas si el comprador autoriza el plazo y WhatsApp mantiene aprobada la plantilla de utilidad del negocio.

- El perfil de Mensajes distingue la aceptación del recordatorio por WhatsApp de su entrega, lectura o fallo de entrega.

- Los administradores pueden asignar, reasignar o liberar conversaciones de Mensajes. Cada miembro puede filtrar la bandeja por las conversaciones a su cargo.

- En Mensajes se puede marcar o quitar «Sin atender» desde la bandeja sin abrir la conversación.

- Mensajes puede mostrar la preferencia de otro canal cuando el comprador autoriza compartirla desde ambos hilos vinculados.

- El detalle de cliente destaca la última compra y sus artículos, reúne las acciones de contacto y conserva el historial de pedidos y conversaciones.

- El perfil de Mensajes muestra el fragmento y la fecha del mensaje que sustenta una preferencia cuando Ago puede identificar su origen en ese hilo.

- Los administradores pueden corregir o retirar una preferencia del cliente desde Mensajes. Ago incorpora el cambio a la memoria de ese hilo.

- «Limpiar filtros» usa el mismo tamaño de texto que las opciones del menú de filtros.

- Las barras de desplazamiento de los menús y filtros de la consola dejan espacio en los extremos del panel.

- El buscador de Clientes comparte el panel de vista de Productos para ordenar y configurar las columnas del directorio.

- La cabecera de Clientes permite agregar fichas manuales, exportar la página actual y actualizar el listado.

- La tabla de Clientes permite seleccionar registros de varias páginas, revisar la selección y exportarla a CSV desde el encabezado de acciones masivas.

- La ficha de Clientes comparte el layout de Borradores y reúne el resumen de compras, el contacto y una cronología con enlaces a pedidos y conversaciones.

- Clientes incorpora filtros de canal y orden por nombre, actividad o pedidos. El nombre del cliente abre su ficha.

- Clientes comparte con Productos la tabla de ancho completo, las filas y la paginación de la consola.

- Clientes reúne las conversaciones verificadas y los pedidos vinculados en fichas consultables desde Mensajes y Pedidos. El directorio permite buscar por contacto y filtrar por actividad de compra.

- Mensajes muestra el seguimiento comercial en Oportunidad. El perfil del cliente reúne su actividad, identidad, pedidos y recordatorios de pago.

- El selector de Descuentos muestra los cuatro beneficios en una cuadrícula de dos columnas en pantallas amplias y en una columna en móvil.

- El perfil del cliente en Mensajes muestra la preferencia explícita vigente que Ago registró en esa conversación y su fecha.

- En Productos, el acceso compacto para abrir un producto publicado en la tienda aparece al pasar el cursor por su fila o al navegar con el teclado. Usa el estado interactivo compartido de la consola y muestra el tooltip «Ver en la tienda online».
- El estado vacío de Descuentos usa el mismo icono que la cabecera de la sección.

- La consola usa claves y valores en inglés para los filtros y convierte los enlaces anteriores al abrirlos. Las etiquetas siguen en español.

- Mensajes conserva la lista visible mientras actualiza los resultados al aplicar filtros.

- Los estados vacíos de la consola comparten un icono superior compacto. Pedidos y Mensajes reutilizan el patrón del sistema de diseño.

- Mensajes reutiliza el buscador, el panel y los filtros removibles de Productos para buscar y filtrar conversaciones.

- Mensajes permite verificar y revocar vínculos de identidad entre conversaciones de WhatsApp e Instagram.

- Inicio muestra los pedidos creados por Ago en chat, cuántos están pagados y su importe en la moneda del negocio.

- Inicio muestra las conexiones comerciales que requieren atención y enlaza a Integraciones.

- Inicio muestra cuántos productos o variantes tienen stock bajo y abre Inventario con el filtro aplicado.

- Inicio muestra las oportunidades abiertas listas para comprar y enlaza a su filtro en Mensajes.

- Inicio muestra conversaciones sin atender y con recordatorios programados, con acceso directo a la bandeja filtrada.

- El panel de oportunidad muestra cuánto cambió la puntuación en los últimos siete días cuando existe historial comparable.

- La bandeja de Mensajes permite filtrar conversaciones con un recordatorio de pago programado.

- La bandeja de Mensajes muestra el próximo recordatorio de pago programado de cada conversación.

- Mensajes permite cerrar la marca «Sin atender» desde el panel de oportunidad al terminar la atención.

- Las oportunidades prioritarias en Mensajes pueden marcarse sin atender directamente desde su panel.

- El perfil del cliente muestra cuándo respondió por última vez el equipo en esa conversación.

- Los administradores pueden configurar las ponderaciones y la ventana de señales del negocio desde la oportunidad en Mensajes.

- La oportunidad en Mensajes muestra el siguiente paso comercial registrado por Ago para continuar la atención.

- El perfil del cliente explica por qué un recordatorio de pago se canceló, venció o requiere revisión.

- Los administradores pueden corregir la puntuación de una oportunidad desde Mensajes y registrar el motivo del ajuste.

- Mensajes muestra al equipo el motivo disponible cuando Ago deriva una oportunidad para atención humana.

- Mensajes permite registrar la baja solicitada por el cliente de los recordatorios de pago y cancela los recordatorios pendientes.

- Mensajes permite programar recordatorios de pago acordados por WhatsApp y cancelar los que siguen pendientes desde el perfil del cliente.

- La API operativa de Ago mide la latencia del envío principal y distingue aceptación, confirmación incierta y canal no disponible en WhatsApp e Instagram.

- La API operativa de Ago distingue la espera de las conversaciones listas para procesar de la latencia del agente e informa sus percentiles y número de muestras.

- Mensajes permite combinar la etapa y el estado de la oportunidad con el canal, la búsqueda y los filtros de atención y ventas.

- Mensajes incorpora un perfil del cliente con la explicación de la oportunidad, los últimos pedidos y los recordatorios de pago de la conversación.

- Ago permite al equipo programar un recordatorio de pago por WhatsApp cuando el comprador lo pide en el chat. El recordatorio se cancela si el comprador responde, se da de baja, paga el pedido o interviene un operador.

- Configuración reúne General, Equipo, Tu plan y Facturación en un panel con regreso a la pantalla anterior. El menú de usuario prioriza la cuenta, la seguridad y la apariencia, seguidas de ayuda y cierre de sesión.

- Tienda web despliega sus subsecciones dentro de la navegación principal de la consola.

- Tienda web reúne la visibilidad y los accesos de configuración en la cabecera, y acerca las opciones de diseño a la vista previa y la selección a cada tema de la biblioteca.

- Mensajes muestra la puntuación vigente de cada oportunidad, cómo cambia con la antigüedad de sus señales y qué prioridad de atención tiene.

- Ago permite corregir y recalcular el score de cada oportunidad con reglas y ventanas configurables por negocio; la API conserva la explicación de cada cambio y evita aplicar dos veces una corrección.

- El historial del pedido registra cuándo empezó la preparación, cuándo se envió o quedó listo para recoger y cuándo se completó.

- Ago registra por conversación una oportunidad comercial y señales de progreso deduplicadas, con score y temperatura calculados por reglas versionadas. La historia conserva el cambio de puntos y la referencia al mensaje sin copiar su contenido.

- Mensajes muestra de forma visible cuándo se cierra la ventana de respuesta y ofrece un acceso claro a las plantillas de WhatsApp.

- El historial del pedido agrupa los eventos por fecha y facilita la consulta del estado y la referencia de cada cobro.

- El detalle del pedido destaca el total, reúne cada acción con sus datos y mejora la lectura de artículos, contacto e historial en móvil.

- En Pedidos, Pendiente de confirmación y Por preparar identifican etapas del pedido. El estado del cobro se muestra en Pago, incluida la revisión manual en móvil.

- La página Descuentos ya no muestra el acceso de ayuda en la cabecera.

- Pedidos se muestra en una tabla en escritorio y una lista compacta en móvil.

- Los pedidos de cada negocio se numeran desde #1001 en la consola, la tienda, los correos y los chats. Los pedidos existentes reciben su número por orden de creación y conservan sus enlaces de seguimiento.

- El detalle del pedido usa las tarjetas compartidas de la consola para artículos, pago, cliente e historial.

- El detalle del pedido concentra las acciones de preparación junto al encabezado de artículos, ofrece un acceso para copiar el número de pedido y permite consultar los datos de cada registro de cobro desde el historial.

- El sidebar contraído muestra las subsecciones en paneles laterales accesibles con ratón y teclado. Los tooltips cortos usan bordes de cápsula y los paneles usan el radio compartido de los menús.

- El botón para contraer el sidebar y el contador de Pedidos se alinean con el extremo de la navegación expandida.

- La navegación de la consola muestra cuántos pedidos nuevos tiene el negocio y actualiza el contador al cambiar un pedido.

- Las tablas y los menús distinguen el hover neutro, la selección y el hover sobre una selección con tonos compartidos.

- Los encabezados de tabla, el foco de formularios y la pulsación de acciones principales usan los mismos roles cromáticos en claro y oscuro.

- La consola unifica los grises de navegación, tablas, formularios, modales y el asistente. El foco y las selecciones se distinguen del hover. Las acciones principales usan fondo negro en claro y blanco suave en oscuro.
- Los indicadores de éxito, advertencia, error e información comparten fondos y texto en listas, avisos y notificaciones de la consola.

- El selector de productos de los borradores permite combinar filtros del catálogo y buscar por datos de variantes, con la selección disponible al cambiar de búsqueda.

- El equipo puede agregar, editar y borrar la nota interna de un pedido desde la consola.

- El detalle del pedido reúne las acciones de preparación junto a los artículos y las de cobro junto al resumen de pago. Incluye confirmaciones para los cambios de estado, destino de entrega y un historial con los registros de cobro.

- El detalle del pedido y el editor de borradores comparten el ancho de contenido, las columnas y los márgenes en escritorio y móvil.

- El detalle del pedido muestra la acción principal en la cabecera y agrupa las demás en un menú de tres puntos con iconos. Los artículos y el resumen de pago adoptan los patrones del editor de borradores.

- Cada pedido abre en una página propia de la consola con enlace directo y regreso al listado de origen. El detalle muestra los artículos, el pago, el cliente y la actividad del pedido.

- El detalle de pedido reúne artículos, entrega y pago en la columna principal, con los datos del cliente al lado. Las acciones se agrupan en la cabecera y junto a los artículos.

- Los pedidos se pueden archivar y restaurar desde el detalle. «Ocultar archivados» los excluye del listado y conserva la preferencia en la URL.

- Pedidos tiene un botón independiente en la cabecera para alternar entre Lista y Tablero.

- Los paneles de visualización de Pedidos y Productos distinguen el hover, el menú abierto y el foco de teclado, con controles de columna compactos en escritorio.

- La vista rápida de artículos muestra el estado del pedido, la forma de entrega, miniaturas, cantidades y precios unitarios.

- Borradores y Pedidos abandonados usan el mismo índice de Pedidos, incluidos los filtros del buscador, el menú de orden y columnas y la exportación de la selección.

- Las acciones masivas de Pedidos comparten con Productos la altura de cabecera y los estilos de los botones y del selector. El panel de visualización reutiliza el submenú de ordenación y el control de columnas de Productos.

- La cabecera de Pedidos comparte con Productos los estilos de tabla y los indicadores de ordenación, con más espacio para el cliente y el estado.

- El buscador de Pedidos permite combinar filtros de estado del pedido, canal, estado del pago y forma de entrega. Los filtros aplicados aparecen como etiquetas removibles en el buscador.

- Pedidos muestra los filtros aplicados dentro del buscador con los componentes compartidos de Productos. La tabla permite consultar los artículos de un pedido y elegir el criterio y la dirección del orden.

- El listado de Pedidos muestra las acciones masivas en la cabecera al seleccionar filas y permite mostrar solo los pedidos seleccionados.

- Pedidos incorpora el índice compacto de la consola, columnas configurables, ordenación y exportación CSV de la vista o de la selección.

- Ago adjunta los QR de cobro configurados en WhatsApp y muestra los datos de transferencia al confirmar el total. El equipo verifica el comprobante.

- Ago continúa la compra cuando el comprador nombra una opción mostrada y pide la cantidad antes de cotizar el envío. Si los cobros manuales están configurados y no hay un proveedor en línea conectado, explica las opciones y deriva la coordinación al equipo. El simulador reproduce ese recorrido.

- El modal Probar a Ago usa la jerarquía tipográfica de la consola y diferencia el inicio de la conversación, los ejemplos y el campo de mensaje.

- Cobros usa la cápsula de guardado existente para descartar o guardar cambios en los métodos manuales y Mercado Pago.

- Corrige el guardado de transferencias bancarias con números de cuenta o CCI que contienen espacios o guiones. Si un número no es válido, indica qué cuenta debes revisar.

- El inicio de la consola destaca el siguiente paso de configuración, muestra el avance por tareas y reúne los pasos pendientes en una lista adaptada a móvil.

- Las opciones de Colecciones y Etiquetas se pueden marcar o desmarcar pulsando el texto o cualquier punto de la fila.

- Corrige la forma circular de las flechas en la edición de productos y mejora la lectura de las notificaciones con una tarjeta adaptada a cada tema.

- Mejora el contraste de los estados hover en botones, menús, filas y navegación en los temas claro y oscuro.

- El editor destaca «Ver en tienda» para productos publicados en una tienda activa y «Agregar producto» en los demás casos. Las flechas anterior y siguiente comparten un control de cabecera.

- El editor de productos permite ir al anterior o al siguiente según el orden del listado. Colecciones y Etiquetas muestran chips más compactos.

- El editor de productos separa las acciones de metacampos y de eliminación en los detalles de una variante. En móvil, el menú de descripción agrupa formato, inserción y listas en filas.

- Los artículos personalizados de un borrador guardan su condición de impuestos, si son físicos y su peso unitario cuando corresponde.

- Crear pedido mantiene visibles y bloqueados los productos ya añadidos al reabrir el selector. El precio unitario se puede ajustar desde la fila y actualiza el total del borrador.

- El selector de productos en pedidos muestra imágenes, disponibilidad y precio, permite filtrar y revisar la selección, y comparte los controles de catálogo con el formulario de artículos personalizados.

- El lateral de Crear pedido usa los desplegables compartidos para buscar clientes de pedidos anteriores, ingresar un contacto nuevo y consultar la moneda del pedido.

- El editor de pedidos concentra el resumen y los productos en la columna principal, agrupa los datos de contacto y mercado en un lateral y usa el dock compartido para guardar borradores.

- Crear pedido desde Pedidos o Borradores abre el mismo editor con búsqueda, selección múltiple, artículos personalizados y resumen de importes. El resultado se guarda en Borradores y el cobro se gestiona desde el detalle.

- Pedidos incorpora vistas para borradores y checkouts web vencidos, con búsqueda y acceso al detalle. Desde Borradores se pueden guardar pedidos manuales y gestionar el cobro después.

- Colecciones e Inventario comparten la barra de búsqueda compacta de Productos, añaden íconos a las opciones desplegables y reúnen las acciones secundarias bajo el botón circular de tres puntos.

- Inventario integra el filtro de stock en la búsqueda y permite exportar CSV con los resultados, la página o la selección actual. Colecciones permite restablecer el orden y las columnas sin borrar la búsqueda.

- Colecciones e Inventario adoptan tablas semánticas configurables con selección en cabecera y desplazamiento horizontal; ambas vistas permiten exportar CSV. Colecciones muestra selección manual y publicación en tienda, conserva orden y visibilidad de columnas en la URL y ofrece acciones masivas. Inventario mantiene la edición de existencias y permite ordenar los campos disponibles.

- El panel de Ago coloca el cursor en el campo de texto al abrir el chat. Hablar con Ago usa el mismo panel para controlar el micrófono, revisar la transcripción y confirmar el envío.

- Al abrir Ago desde su barra flotante, la barra baja antes de que aparezca el panel lateral y el espacio de trabajo se ajusta con la entrada del panel. Al cerrarlo, la barra reaparece después de que termine la salida del panel.

- El dock de guardado de Productos y la barra flotante de Ago se animan al aparecer y ocultarse. La barra de Ago se retira al abrir el chat lateral y vuelve al cerrarlo. Ambas superficies respetan la preferencia de movimiento reducido.

- El editor de Productos mantiene compacta la columna lateral en escritorio y unifica el ancho de los desplegables de Colecciones y Etiquetas.

- Los selectores de Colecciones y Etiquetas del editor de Productos muestran los valores y la acción de agregar dentro de un campo compacto, con casillas compartidas en el desplegable.

- La barra masiva de Productos permite mostrar solo las filas seleccionadas sin cambiar la búsqueda ni los filtros.

- La tabla de Productos conserva una cabecera de 31 px al seleccionar filas. El buscador usa fondos más sutiles para hover y menús abiertos.

- Cuando el catálogo externo informa menos unidades, Ago tiene en cuenta las reservas locales, ofrece la cantidad disponible y vuelve a verificarla antes de crear el pedido.

- La cabecera de selección de Productos usa acciones planas y compactas en una sola fila.

- Los selectores dentro de los paneles de catálogo usan controles compactos de 24 px y muestran los valores largos en una sola línea.

- Las acciones de cabecera de la consola conservan su altura visual en móvil. En Productos, «Agregar producto» queda a la derecha de «Más acciones».

- El buscador de Productos usa un cambio suave de fondo al recibir foco. En móvil, conserva una sola fila y agrupa las acciones de vista en un menú compacto.
- Pulsar el texto de un filtro con casilla marca o desmarca la opción sin cerrar el menú.

- Ago muestra productos disponibles al saber para quién es el regalo y entiende pedidos como «Ayúdame a ver alternativas» o «A ver, muéstrame opciones». El listado sigue buscando si los primeros productos publicados están agotados.

- El buscador de Productos unifica el espacio alrededor de los controles y distingue mejor el hover, el foco y los menús abiertos en ambos temas.

- Los filtros de selección múltiple del buscador usan la casilla compartida de Agopify.

- Productos muestra sugerencias de filtros al escribir y abre los valores de la opción elegida sin recortar el menú.
- Productos permite filtrar por marca, existencias registradas y ausencia de publicaciones en canales.

- El buscador de Productos destaca el foco y conserva espacio para escribir con nombres de vista largos. Las acciones masivas se adaptan al ancho disponible y siguen visibles al desplazar la tabla.

- El título «Columnas» se alinea a la izquierda en las opciones de vista del catálogo.

- Productos reúne búsqueda, filtros y columnas configurables en una tabla con orden por encabezado, selección por página y acceso a los canales publicados.

- Colecciones permite reordenar sus columnas con el mismo control de arrastre y teclado de Productos e Inventario.

- Las muestras del editor de descripción permiten ajustar el color con el selector abierto hasta pulsar «Aplicar color».
- El selector de embalaje identifica la opción elegida y separa las acciones de agregar y gestionar del listado.
- La vista HTML de la descripción incorpora números de línea, indicador de la línea activa y resaltado de sintaxis.

- Colecciones permite filtrar por publicación desde el buscador y comparte los controles de filtro con Productos e Inventario.

- El editor de descripción adapta la barra al ancho disponible, unifica los tooltips y añade color de texto y fondo, alineación con estado visible y edición de filas y columnas.

- Colecciones comparte la búsqueda, las filas seleccionables y la alineación de contenido de Productos.

- Al guardar cambios en un producto existente, la consola permanece en su editor.

- Los desplegables y sus listas internas usan la barra de desplazamiento general de la consola.

- Los menús desplegables aprovechan el ancho disponible y diferencian mejor búsqueda, foco, selección y paso del puntero.

- El panel lateral de Ago se puede redimensionar con el puntero o el teclado y ajusta el espacio de trabajo de la consola.

- Consola: los controles de chat y voz usan el color principal de texto para mejorar su contraste.

- Inicio de consola: el menú de Ago se ancla a la caja de chat y la fila de acciones se adapta al ancho disponible.

- Inicio muestra «Pedidos por atender» cuando hay pedidos recientes con acciones pendientes.

- Consola: los botones y enlaces de acción primarios y secundarios comparten el radio de píldora.

- Inicio abre con el chat de Ago. El tipo de producto se elige en el catálogo.

- Consola: los submenús de Pedidos, Productos y Ago alinean sus enlaces con el texto del módulo y resaltan la página activa.

- Consola: las confirmaciones breves de éxito ahora usan un toast compacto en cápsula con check verde.

- Los selectores de clasificación de productos distinguen el paso del puntero de la opción seleccionada.

- Productos, Inventario y Colecciones comparten el componente y los controles del listado de catálogo. Colecciones integra la cabecera, los menús y el guardado del sistema de diseño.

- Los menús de acciones usan un panel redondeado con un solo contorno, resaltan la opción actual y mantienen los selectores junto a su campo.

- Colecciones manuales con gestión desde Productos, portada, orden de productos y páginas públicas en la tienda.

- Los dropdowns anclados eliminan el contorno doble en la unión: mantienen el radio exterior del campo y usan una elevación difusa en lugar de una sombra con marco completo.

- El radio del panel `ds-menu` sigue el disparador de su variante; los selectores anclados igualan ancho, cierran los radios del borde de unión y comparten una sola línea de contorno al abrir.

- El scroll de `ds-menu` reserva espacio para no mover el contenido al aparecer, mantiene la barra inset respecto al borde redondeado y ofrece un pulgar más fino y discreto; el foco se desplaza suavemente y respeta movimiento reducido.

- Al crear un producto, el editor recomienda una categoría existente cuando el título o la descripción coinciden claramente con la taxonomía; puedes aplicarla o descartarla antes de guardar.

- `ds-menu` incorpora una composición reutilizable para dropdowns: secciones, encabezados y descripciones opcionales, separadores, filas de 44 px en móvil y tokens semánticos para ancho, altura, elevación y ritmo.

- Colecciones y etiquetas del editor de productos comparten `ds-chip-input`, con campo de valores, chips removibles y acción circular de agregar según el patrón del sistema de diseño.

- El editor enriquecido limita la altura de descripciones extensas, conserva el desplazamiento dentro del texto y reduce el espacio inicial bajo la cinta de opciones.
- La descripción breve admite hasta 300 caracteres con un campo más cómodo; los tooltips de la cinta mantienen una posición consistente también en el menú compacto.
- En pantallas pequeñas, la cinta del editor reúne todas sus acciones en «Más acciones»; en contenedores amplios se muestran todas las herramientas completas y los tooltips compactos permanecen dentro del panel.
- El botón para retirar piezas usa una caja circular del mismo alto que el campo de unidades. El editor reduce el relleno vertical y resalta la sintaxis en su vista HTML.

- El stock de un grupo con una sola variante se edita con `ds-quantity`; los controles de paginación aparecen solo cuando hay varias páginas y el pie resume el conteo con jerarquía compacta.

- Las filas de variantes reservan una columna para expandir grupos, mantienen «Detalles» alineado cuando hay varias combinaciones y unifican las acciones destructivas de texto con forma pill.

- Las opciones inferiores de Precio, Inventario y Envío usan el mismo desplegable de tarjeta con hover redondeado y entrada suave.

- Los botones de solo icono del editor de productos y otros formularios conservan su forma circular. País de origen reutiliza el disclosure de SKU y opciones, con el mismo disparador, hover y animación.
- El hover y el redondeado de los disclosures se funden al expandirse y contraerse para mantener las esquinas limpias.
- `ds-button` incorpora `danger-icon` para acciones destructivas de solo icono: conserva la forma circular y unifica color, hover y foco en toda la consola.
- El editor de productos y variantes reutiliza `ds-catalog-metafields-editor` para mantener iguales la lista, los campos y las acciones de metacampos.

- La consola suaviza la aparición de vistas, menús, diálogos y secciones desplegables según la preferencia de movimiento del dispositivo.

- Si intentas salir del editor de producto con cambios pendientes, la cápsula de guardado llama la atención y el borrador sigue abierto.

- La vista previa en buscadores presenta el resultado y su dirección en una tarjeta, con edición desplegable y contadores de caracteres.

- El peso ocupa el ancho disponible del bloque de envío, las dimensiones muestran los prefijos L, A y H e incluyen ayuda contextual y las opciones de los menús comparten el redondeado de su panel.

- Productos y embalajes admiten centímetros y pulgadas para las dimensiones, y kilogramos, gramos, onzas y libras para el peso.

- Los campos numéricos de consola comparten el control de aumento y disminución, con hover de fondo y foco neutro.

- La sincronización de productos conectados se gestiona desde Más acciones. Ver en tienda aparece cuando la tienda está activa y publicada y el producto está publicado en ese canal.

- El menú Más acciones del editor identifica cada opción con un icono. Permite abrir un producto nuevo y pide confirmación si hay cambios sin guardar.

- Los campos de la consola comparten un borde fino y visible, incluido el autocompletado en autenticación. Los errores de operación usan el toast compartido y se retiran los acentos laterales de la consola.

- Los interruptores de formularios, configuración y Ago comparten la misma pista, pulgar y estados de interacción del sistema de diseño.

- Los formularios y las selecciones de la consola comparten la casilla compacta del sistema de diseño, con estados de foco e indeterminado.

- Las conexiones de catálogo permiten seguir el contenido de la tienda externa o conservar las ediciones de Agopify. Las excepciones y la recuperación de valores se gestionan desde un panel plegable en la información del producto.

- Las vistas de autenticación unifican campos, avisos y botones según el sistema de diseño. Los botones de acción comparten el radio de cápsula y distinguen su jerarquía con el relleno, el borde o el texto.

- La cápsula de guardado usa los mismos estilos y estados de interacción en los formularios y en Inventario.

- El acceso a Detalles aparece en la misma fila que el nombre y la foto de cada variante. El panel organiza identificación y venta por un lado, y metacampos por el otro, con una columna en pantallas estrechas.

- La cinta del editor de producto muestra ayudas para sus herramientas y permite elegir párrafo, seis niveles de encabezado y cita en bloque.

- El campo de instrucciones de Ago crece con el texto y da más espacio a cada línea. Los botones de cierre y generación quedan al pie del editor de producto.

- El editor de descripción agrupa herramientas en un menú de tres puntos cuando la barra se queda sin espacio.
- Los botones de sumar y restar existencias tienen más contraste en los temas claro y oscuro.

- La galería de producto aprovecha el ancho disponible con una portada destacada, miniaturas alineadas y un recuadro para subir fotos.

- Los metacampos del producto se editan desde una sección visible con un formulario para agregar claves y valores.

- Envío permite gestionar embalajes por negocio, definir uno predeterminado y guardar el embalaje y el país de origen de cada producto.

- El editor de descripción de productos elimina el borde interior que aparecía al escribir.

- Las sugerencias de búsqueda de Productos se alinean con el inicio del input, incluso con filtros aplicados.

- Los botones compartidos de filtros conservan el radio pill al pasar el cursor y al abrir sus menús, incluidos Productos e Inventario.

- El stock del producto y de sus variantes comparte el mismo control de cantidad.
- Variantes resalta las filas seleccionadas y permite mostrar solo esa selección.

- Los grupos de variantes se pueden abrir o cerrar en conjunto y permiten aplicar un precio a todas sus combinaciones.

- La tabla de variantes permite seleccionar filas o grupos y aplicar cambios de precio, imagen y disponibilidad.

- En Variantes, las opciones cerradas resumen sus valores y la acción para agregar una opción ocupa toda la fila.

- Variantes se desactiva al eliminar la última opción, sin un control de activación separado.

- Las opciones de variantes y sus valores pueden reordenarse mediante arrastre o con las flechas del teclado.

- El editor de variantes resume los valores de cada opción, permite reabrir su edición y agrupa la búsqueda y los campos de precio y stock.

- En el editor de productos físicos, Envío agrupa largo, ancho y alto en una fila y alinea las unidades de medida junto a los campos.

- El encabezado de Inventario usa una etiqueta auxiliar a la izquierda del interruptor de seguimiento.

- La sección Multimedia de la publicación de productos centra las acciones dentro de la zona de arrastre, que resalta al pasar el cursor.

- La consola de negocios y la plataforma de operaciones comparten el menú de usuario.

- Cuando Ago verifica un nuevo precio en el origen externo, actualiza la selección y solicita la aceptación del comprador antes de crear el pedido.

- Inventario muestra el control de stock junto al encabezado y alinea la cantidad disponible. Envío agrupa las dimensiones del paquete y el peso en filas adaptables.

- Ago permite sustituir una línea agotada por otro producto elegible del catálogo y vuelve a pedir confirmación antes del cobro.

- Alinea el inicio del panel de estado con la cabecera del producto, compacta colecciones y etiquetas vacías y agrupa las acciones de fotos junto a Multimedia.

- Cuando se reduce el stock de un carrito pendiente, Ago muestra cuántas unidades quedan y espera la aceptación del comprador antes de ajustar el carrito.

- La ficha da prioridad al editor de descripción, las fotos y la categoría. La descripción breve sigue en la ficha y los productos publicados tienen acceso directo a su página en la tienda.

- En un carrito parcialmente disponible, Ago permite elegir otra variante del mismo producto, conserva las demás líneas y pide confirmar el carrito actualizado antes de crear el pedido.

- La ficha de producto ajusta sus columnas al espacio disponible, destaca la portada y el estado, y permite abrir cada opción de precio y enfocar el nombre al crear una variante.

- Si parte de un carrito se agota, Ago muestra qué líneas siguen disponibles y pide autorización antes de continuar con ellas.

- El editor permite reutilizar fotos del catálogo y editar el texto alternativo y la leyenda de la primera imagen de la galería.

- La cabecera del editor de productos permanece visible al desplazarse y muestra el título en la miga cuando sale de vista.

- La descripción breve aparece justo después del título y admite hasta 160 caracteres al escribirla o cambiarla. El editor agrupa precios adicionales, muestra el SKU bajo demanda y permite soltar imágenes para cargarlas.

- El editor de productos muestra el título antes de la ficha, separa los grupos de publicación y organización en el lateral y presenta la descripción breve en su propio bloque.

- El editor de productos permite buscar, seleccionar y crear colecciones y etiquetas desde sus selectores. El diálogo de publicación permite seleccionar todos los canales disponibles antes de guardar.

- La descripción breve para conversaciones se edita junto a la descripción principal dentro de la información del producto.

- Ago conserva la selección pendiente y pide confirmar de nuevo si su precio cambia antes de crear el pedido.

- La tarjeta de información de producto presenta título, descripción, multimedia y categoría en una composición más clara. La descripción breve para conversaciones tiene su propia sección.

- La búsqueda de categorías reconoce texto sin tildes y muestra la ruta de cada resultado para facilitar su selección.

- El selector de categoría permite navegar sus niveles desde toda la fila y muestra una lista más amplia. El editor de productos aprovecha más espacio en escritorio.

- La descripción de producto muestra las herramientas de formato e inserción en la barra del editor y permite generar un borrador con Ago dentro del mismo bloque.

- El editor de producto permite aplicar o cancelar cambios de canales antes de guardar y calcula la ganancia bruta y el margen a partir del precio y del costo por artículo.

- Al agregar un producto, las opciones de precio agrupan el precio anterior, el costo y el impuesto en un desplegable debajo del precio de venta.
- Los campos estándar de la consola mantienen texto de 13 px en móvil y escritorio. En modo táctil conservan un mínimo de 44 px de altura.
- Ago reintenta las descargas y transcripciones de notas de voz de WhatsApp ante fallos temporales antes de pedir al cliente que reenvíe el audio.

- La edición de productos separa el estado de la selección de canales, reúne los campos de organización y muestra la vista previa de buscadores antes de abrir sus ajustes.

- Los campos de texto, áreas de texto y selectores de la consola comparten tipografía, con ajustes para entrada táctil y texto de ejemplo legible en ambos temas.
- El dock móvil ajusta el ancho de sus grupos en pantallas estrechas y conserva objetivos táctiles de al menos 44 px.
- El dock móvil compartido flota sobre el contenido en la edición de productos, sin una franja detrás; eliminar producto queda solo en Más acciones.
- La cabecera de edición de producto deja ver la superficie del espacio de trabajo, sin una franja blanca propia.
- El editor de productos alinea SKU con inventario y unifica metacampos y SEO con el disclosure compartido, conservando sus contadores y estados desplegados.
- Las secciones de formulario compartidas admiten densidad compacta para grupos relacionados. El editor de productos expone el costo por artículo ya soportado y alinea precio, envío y variantes con la misma escala.
- El editor de productos reúne información, multimedia y categoría en una tarjeta y mantiene precio, inventario, envío, variantes, metacampos y SEO como bloques con sus acciones disponibles.

- El menú móvil mantiene a mano marca, búsqueda y cuenta, concentra el scroll en las secciones y amplía el drawer para dar más espacio a la navegación.
- El dock móvil alinea las dimensiones, posición centrada, separación y márgenes visibles del referente y conserva áreas táctiles amplias.
- La cápsula de guardado recupera el fondo negro, el botón blanco y las medidas compactas del sistema compartido.
- El selector de metacampos limita la altura de sus resultados y comparte el desplazamiento del selector de categorías.
- El editor de Productos alinea título, etiquetas y ayuda con la jerarquía tipográfica compartida y los campos estándar.
- Mensajes usa la misma barra de navegación móvil compartida que el resto de vistas; el panel de conversación cede su espacio para dejar el compositor accesible.
- En móvil, los campos de búsqueda de la consola usan el tamaño compacto de 13 px y conservan objetivos táctiles de 44 px.
- Nuevo pedido agrupa los datos del producto y del cliente, destaca el importe y deja las acciones visibles mientras se desplaza el formulario.
- Ago entiende notas de voz de WhatsApp, muestra la transcripción en la bandeja y continúa la conversación por texto.
- Las vistas con la barra flotante de Ago dejan más espacio entre el último contenido y el asistente al llegar al final.
- La consola hereda Inter desde la raíz y unifica la tipografía de controles, diálogos y estados vacíos con la escala de lectura compartida.
- Las cabeceras de la consola comparten un título compacto de 13 px en escritorio y móvil.
- El editor de descripción agrupa el formato, incorpora alineación y ofrece Deshacer y Rehacer desde Más herramientas.
- Las cabeceras de detalle unifican el tamaño de las migas. La consola aplica una escala común de pesos y valida que los módulos consuman la tipografía del sistema de diseño.
- El selector Estado del editor de Productos muestra una descripción por opción y una marca junto al estado seleccionado.
- La consola unifica la tipografía de Tailwind y los tamaños de los campos, filtros y selectores para evitar cambios de densidad entre vistas.
- La consola unifica los chevrones de selección y los menús circulares de tres puntos. El editor de descripción usa un foco neutro.
- La consola refuerza la jerarquía de títulos, secciones y texto de lectura, y amplía los controles táctiles en las pantallas compatibles.
- La prueba de Ago distingue el entorno de prueba, destaca los ejemplos y mejora la composición del chat en escritorio y móvil.
- Productos permite editar la descripción de tienda visualmente y consultar o editar su HTML desde la misma barra.
- Ago consulta el origen del producto al confirmar una compra con datos externos vencidos. Si el precio o la disponibilidad ya cambiaron, deriva la compra antes de generar el cobro.
- La descripción de productos admite enlaces, tachado y atajos de teclado para las acciones de formato.
- El editor de productos incorpora formato, vista previa y generación de borradores para la descripción de la tienda.
- Los desplegables y menús de acciones se abren con un fundido breve que respeta la preferencia de movimiento reducido.
- El selector de categoría en Productos limita la altura de los resultados y mantiene la búsqueda visible.
- Los diálogos de consola comparten superficie, borde, elevación y espaciado del sistema de diseño. Los desplegables comparten tokens y el editor de Productos reúne sus acciones secundarias en un menú.
- Ago deriva al equipo una compra de catálogo externo cuando el precio y la disponibilidad requieren una nueva verificación, antes de crear el pedido o generar el enlace de pago.
- Conexiones externas identifica los proveedores con sus marcas SVG y unifica la presentación de estados y acciones.
- La sección Cobros usa la misma terminología en la configuración manual y distingue el pago del cliente del abono que verifica el negocio.
- Descuentos reduce las explicaciones en el listado y el formulario y reúne la ayuda general en un único acceso de la cabecera. La consola usa texto en los botones de crear y añadir y el icono de tres puntos para Más acciones.
- Descuentos se abre en `/discounts`. El formulario se centra con el ancho de edición de la consola y coloca el resumen al lado cuando hay espacio.
- La consola unifica el estilo de las acciones primarias y secundarias en cabeceras, formularios y enlaces. Las opciones al crear un descuento recuperan el radio de tarjeta.
- Pedidos muestra el aviso de prueba junto al cobro y ofrece el historial en el estado vacío cuando hay pedidos anteriores.
- Pedidos concentra la búsqueda y las opciones de estado y vista en una barra compacta, y mejora la lectura de las filas móviles.
- Productos muestra Agregar producto como única acción directa y agrupa Inventario, Importar y las exportaciones en el menú de tres puntos. La cuadrícula se adapta al espacio disponible. Productos e Inventario muestran la búsqueda y los filtros en una sola fila móvil.
- La consola móvil muestra un solo título por página y hace flotar la barra inferior sobre el contenido en las páginas de desplazamiento general y mejora el contraste de los iconos al pasar el cursor.
- Ago avisa cuando la selección de un pedido pendiente dejó de estar disponible y ofrece buscar otras opciones.
- La consola de negocio incorpora una barra inferior móvil con accesos a Inicio, Pedidos, Productos, búsqueda, navegación completa y Ago.
- La consola móvil ofrece búsqueda desde la cabecera, reorganiza las acciones cuando falta ancho y reserva un espacio propio para Ago debajo del contenido.
- Ago usa la corrección más reciente del comprador al recuperar los datos confirmados de la conversación.
- Los desplegables de categoría y atributos del editor de productos usan el mismo panel que Productos e Inventario, con búsqueda, navegación por niveles y selección de valores accesibles por teclado.
- La guía pública y la consola de Ago recurren a su respuesta de respaldo si el proveedor propone una herramienta junto al texto de orientación.
- Si otro procesador ya está atendiendo una conversación, Ago puede responder al siguiente comprador disponible en ese mismo ciclo.
- Los mensajes y turnos pendientes de un negocio suspendido dejan la capacidad del procesador conversacional disponible para los negocios activos.
- Una conversación que ya está lista para recibir respuesta puede avanzar mientras otro comprador sigue enviando mensajes consecutivos.
- Ago retoma los datos de una comparación de planes, guía la puesta en marcha con el estado del negocio y responde consultas de recojo conservando la selección del comprador.
- Los avisos flotantes de la consola aparecen y se cierran con un fundido y un desplazamiento breve.
- La consola muestra el resultado de las operaciones en notificaciones flotantes con cierre manual, variantes por estado y una ubicación uniforme que evita mover el contenido.
- Ago usa el mismo nombre en la web, la consola y la atención por canales.
- Al cambiar de conversación, Mensajes mantiene la bandeja en su sitio y reserva el espacio de la cabecera, el historial y el campo de respuesta mientras carga el chat.
- Ago interpreta las respuestas breves a partir de la oferta o las opciones del turno anterior en web, consola y ventas. Si una confirmación deja varias opciones abiertas, pide aclaración.
- La ayuda de Mensajes se abre en el panel lateral principal de la consola, fuera de la bandeja, y conserva el contexto del chat activo.
- La consola estandariza sus botones y enlaces de acción con forma de píldora.
- Mensajes reutiliza el panel principal de Ago. Al cambiar de conversación, la ayuda abierta toma el nuevo contexto y retira la sugerencia anterior.
- Ago reconoce confirmaciones, rechazos y elecciones breves con reglas compartidas entre la web, la consola y los canales. Cada experiencia retoma la conversación según las opciones que presentó.
- Ayuda de Ago en Mensajes abre con un desplazamiento breve y un fundido en escritorio y móvil, respetando la preferencia de movimiento reducido.
- Ayuda de Ago en Mensajes redacta respuestas breves desde el último mensaje del cliente y usa el hilo para recuperar el producto y la cantidad. Si llegan mensajes nuevos, pide regenerar el borrador antes de insertarlo.
- Ayuda de Ago en Mensajes comparte la cabecera, la superficie y la tipografía del asistente de consola. Los controles de cierre de ventanas adoptan su forma circular.
- El asistente de la web continúa la conversación cuando confirmas una oferta, aprovecha los datos que ya diste al comparar planes y evita repetir la misma pregunta si falta una cifra exacta.
- Mensajes recupera el espacio de la barra flotante. Desde el chat abierto, Ayuda de Ago ofrece resúmenes y borradores que el operador puede revisar antes de enviar.
- Ago usa preguntas distintas para confirmar la intención de compra y pedir la cantidad, con frases que funcionan en cualquier catálogo.
- Ago conserva el producto, la cantidad y el destino al cerrar un pedido por chat. Si falta una tarifa de envío, ofrece el recojo habilitado o deriva la solicitud al equipo con el subtotal.
- La web comercial usa el verde lima original en las llamadas principales y mejora el contraste de los controles en claro y oscuro. El comparador mantiene filas uniformes y destaca la prueba de Inicia con su botón. La navegación suma un acceso directo a preguntas frecuentes y conserva el registro en pantallas estrechas.
- Los estados de carga de la consola y del catálogo público anticipan la estructura de tablas, formularios, conversaciones y tarjetas con skeletons adaptables.
- Los botones de autenticación recuperan su altura original y los campos mantienen un foco visible, incluso con autocompletado.
- El menú de cuenta de la consola agrupa el negocio y el perfil en una sola cabecera, con una sección propia para cerrar sesión.
- Los menús de opciones de la consola se ajustan al texto y permiten que las etiquetas largas ocupen más de una línea. Los buscadores de Productos e Inventario usan un fondo suave al enfocar. El menú de filtros de Productos distingue las opciones activas de las que están en reposo.
- Los campos de texto de la consola señalan el foco con una sombra suave o un cambio de fondo. El buscador global integra el campo en la cabecera y abre con el cursor listo para escribir.
- Cobros presenta los pagos manuales por método, con instrucciones breves para el cliente y los campos de QR o cuenta bancaria agrupados en cada opción.
- El buscador global de la consola abre directamente en el campo de búsqueda y usa tonos neutros. Ofrece categorías rápidas, un selector de filtros y un chip para quitar el filtro aplicado sin borrar la consulta. Incluye accesos a Pedidos y Envíos, navegación por teclado y estados de catálogo independientes.
- Al contraer o expandir la barra lateral, se mantienen el orden y las filas de la rama activa. Los iconos quedan anclados y el encabezado de cada grupo cede su espacio al separador en el mismo paso.
- La barra lateral usa márgenes laterales simétricos y conserva el eje de los iconos al contraerse.
- La búsqueda global del sidebar también encuentra las opciones de Configuración y Tienda web. Sus paneles dejan de mostrar un buscador separado. Los iconos de la barra contraída quedan centrados en sus filas.
- Inicio, Pedidos y Productos abren la navegación principal. Buscar y las filas del sidebar comparten sus bordes.
- El panel lateral de Configuración abre y cierra gradualmente. La búsqueda y las opciones usan la misma escala de iconos y texto que el menú principal.
- Los tooltips del sidebar mantienen su alineación durante el cambio de ancho y se pueden cerrar con Escape.
- Los submenús ceden su espacio gradualmente al cerrarse y los iconos de navegación conservan su eje al cambiar el ancho de la barra lateral.
- El botón de contraer se acerca al borde derecho del sidebar, y el control de navegación usa un realce circular.
- La barra lateral mantiene el mismo espacio antes de la primera opción y entre grupos al contraerse o expandirse.
- El buscador, las opciones y los submenús de la barra lateral comparten el mismo ancho.
- Los realces de la barra lateral usan esquinas de 11 px en enlaces, submenús y búsqueda.
- El acceso a los ajustes del negocio se llama «Configuración» en la barra lateral.
- Los accesos diarios de la consola forman un bloque continuo debajo de Buscar. Configurar a Ago y Conexiones conservan sus encabezados. La lupa comparte tamaño con los iconos del menú y la etiqueta Buscar se alinea con los enlaces.
- La barra lateral de la consola suaviza el realce de los iconos y la apertura de los submenús con transiciones que respetan la preferencia de movimiento reducido. Los enlaces conservan el mismo peso tipográfico al navegar y el indicador del submenú activo usa el color primario.
- Las cabeceras y migas de pan de la consola unifican el tamaño de sus iconos. Al desplazar el contenido aparece un separador inferior y se conserva el fondo.
- La navegación de negocios despliega submenús contextuales para Pedidos, Productos y Ago Atención y ofrece accesos directos en la barra contraída.
- Productos e Inventario alinean el inicio de la tabla a 8 px de la cabecera.
- La barra de filtros de Productos e Inventario se resalta como una sola superficie al pasar el cursor.
- El menú de conversación en Mensajes alinea sus opciones y distingue la creación de pedidos de los interruptores de estado.
- Las acciones de cada conversación en Mensajes comparten altura y alineación. El menú de gestión queda junto al control de atención automática.
- La consola de negocios y la plataforma comparten el fondo del área de trabajo. Los avatares de Mensajes omiten las etiquetas entre paréntesis al mostrar las iniciales.
- Todas las vistas de la consola muestran títulos de pestaña específicos con el separador « — » y la marca Agopify, incluidas las secciones de Ago y operaciones.
- El seed de desarrollo añade conversaciones de WhatsApp e Instagram en Mensajes para Casa Norte.
- Productos e Inventario reducen la altura del buscador y el espaciado de la tabla en escritorio.
- La bandeja de Mensajes alinea contacto, hora y vista previa en dos líneas, muestra el canal junto al avatar y reserva espacio para los estados cuando corresponden.
- Productos e Inventario permiten arrastrar toda la fila de una columna y ver una vista previa del movimiento. Aplicar filtros conserva la posición de la tabla.
- Los modales de consola y los desplegables compartidos usan un contorno suave basado en la caja de Ago.
- Los selectores de la consola y la tienda comparten el margen de la flecha, un panel compacto de escritorio y el desplegable nativo en pantallas estrechas y táctiles.
- Inventario conserva abierto su panel al arrastrar columnas y usa un solo tirador por fila, con soporte de teclado.
- Inventario y Productos comparten la presentación del buscador, las filas, la paginación y el icono de opciones de vista. El panel agrupa el orden, un filtro rápido y la visibilidad de las columnas.
- La consola unifica la tipografía de UI y títulos en Inter variable y ajusta los pesos de los botones y la navegación.
- Inventario agrupa el orden y las columnas en un panel compacto. Las columnas se pueden mostrar, ocultar y mover.
- El menú lateral muestra Resultados antes de la configuración de Ago y las conexiones, y coloca Envíos junto a Pedidos.
- Inventario permite fijar el stock disponible de varios productos y variantes de la página con una vista previa y un solo guardado.
- Inventario usa un icono de capas apiladas en sus accesos y retira el resumen de existencias y la ayuda sobre sets del pie de la vista.
- Inventario adopta el fondo, la cabecera y la lista compacta de Productos, con búsqueda y filtro de stock juntos y opciones de vista al alcance.
- El panel de Ago muestra «Recientes» en su cabecera y unifica los controles de memoria, ampliación y cierre.
- «Hablar con Ago» abre una vista de llamada con indicador de escucha, pausa de micrófono, transcripción y confirmación antes del envío.
- Los botones de acción secundarios de la cabecera conservan su forma de píldora y su tamaño al pasar el cursor.
- «Hablar con Ago» llega a Inicio, al panel, al editor de tienda, a Mensajes y a la prueba del agente. La lista de Mensajes mejora la lectura del contacto, la hora, el canal y el último mensaje.
- Las cajas de conversación de Inicio, el panel de Ago, el editor de tienda, Mensajes y la prueba de Ago comparten un contorno suave, una sombra ligera y un campo limpio al hacer clic.
- Inicio centra el saludo y Ago, adapta su espaciado vertical, unifica el redondeado de las tarjetas y mantiene el menú de Ago visible en pantallas estrechas.
- Se restaura el hover del sidebar de la rama principal.
- Los sidebars de negocio y plataforma comparten el control de búsqueda, con un hover de mayor contraste al expandir y un resaltado discreto al contraer.
- El sidebar de la consola unifica el espaciado, el centrado de iconos y los estados de selección y foco.
- Productos usa la insignia de estado compartida, con un verde suave para «Activo» y tonos neutros para borradores y archivados.
- La barra flotante de Ago ajusta el espaciado, el contorno y la sombra, con áreas de hover circulares de 28 px en escritorio. Permite incorporar texto de archivos, dictar, enviar una consulta por voz con respuesta hablada y abrir el panel lateral.
- Las acciones masivas de Productos permiten retirar publicaciones por canal, agregar o quitar etiquetas y colecciones, y eliminar productos con confirmación.
- Productos muestra el pie de paginación solo cuando los resultados ocupan más de una página.
- El editor de Productos ofrece acciones para abrir y compartir la ficha pública, duplicar como borrador, archivar y eliminar.
- La tabla de Productos suaviza los separadores y los oculta al seleccionar toda la página, con el mismo espaciado en todos los estados de selección.
- Productos alinea las casillas y los precios con los mismos márgenes de la tabla. Las casillas seleccionadas usan un fondo neutro y una marca de alto contraste.
- La selección de Productos usa casillas compactas del sistema, un fondo neutro y un menú de acciones compacto. Un espacio breve separa la cabecera y los resaltados de las filas.
- La barra de filtros de Productos usa el mismo espaciado alrededor de los controles y entre ellos.
- El hover de Productos funde los separadores contiguos con el fondo de la fila. La cabecera conserva su altura al mostrar las acciones masivas.
- Productos permite publicar la selección activa en WhatsApp, Instagram o la tienda web, conservando los canales ya publicados.
- Los controles de vista y orden del catálogo comparten el hover y el tamaño de los menús de filtros de la consola.
- Los filtros de Productos distinguen el hover, el foco de teclado y la selección. El resaltado de «Limpiar filtros» queda separado de la línea divisoria.
- Los botones de acción de la consola comparten tipografía, radio y altura de escritorio. Los controles táctiles conservan un área de interacción ampliada.
- Productos muestra la categoría configurada en el editor y distingue el resaltado de las filas de sus separadores.
- Productos permite seleccionar los registros de la página, exportar la selección, activarla, pasarla a borrador o archivarla.
- Productos abre con estado, búsqueda y orden en una sola barra. Las columnas del catálogo comparten la misma alineación. Las acciones de cabecera comparten altura y se ajustan a la longitud de sus etiquetas. En pantallas amplias se puede exportar el CSV desde la cabecera.
- Las tablas y los listados de la consola comparten cabeceras, densidad de filas, separadores y alineación de cifras.
- Los CTA de la consola reutilizan los componentes de botón y enlace. Esto incluye Publicar, Enviar en Ago, el aviso de prueba y el acceso al pago desde Mensajes.
- Inicio sitúa a Ago Asistente directamente sobre el área principal, con un saludo personalizado y ejemplos animados dentro del campo. Los pedidos por atender y las tareas de configuración se muestran en tarjetas adaptables.
- Descuentos presenta una acción para iniciar la primera promoción y reúne los cuatro beneficios en un selector. El listado permite buscar por nombre o código y filtrar por método con los criterios en el enlace.
- La barra lateral expandida aprovecha 198 px para cada enlace de navegación.
- La consola unifica la altura de línea de los textos, da más jerarquía a los importes y suaviza la sombra de los botones principales. Productos muestra filas más compactas en escritorio.
- Las acciones de cabecera usan píldoras de 28 px, texto de 12 px y una zona táctil vertical ampliada. En Productos, «Agregar producto» usa fondo negro y texto blanco.
- Inicio destaca los pedidos recientes por atender y enlaza con cada lista filtrada. La navegación reúne la configuración de Ago, y el detalle del pedido muestra el estado del cobro junto al total.
- Métricas del negocio: añade una vista de evolución diaria con seis indicadores, comparaciones con el período anterior al mismo corte horario y gráficos de pedidos y mensajes.
- Ago Atención actualiza el índice de búsqueda cuando un producto cambia de estado, para retirar los borradores y archivados de las recomendaciones.
- Consola de negocios: el área de trabajo usa un fondo gris suave y los paneles tienen esquinas más compactas.
- Ago Atención muestra alternativas disponibles tras una preferencia de regalo, responde con la ficha breve al elegir un producto, cotiza el envío sin generar un pedido y atiende las solicitudes de fotos aunque haya un pago pendiente.
- Inicio: Ago propone tres respuestas rápidas para elegir la primera oferta. La guía muestra el avance, destaca el siguiente paso y reúne las tareas pendientes en una lista. El acceso a Tu plan queda en el menú de cuenta.
- Integraciones: Conexiones externas muestra el estado guardado de WooCommerce y Magento para el negocio y distingue un fallo de consulta de una tienda sin conectar.
- Ago Atención: permite escribir el siguiente mensaje mientras llega una respuesta de prueba. Los ejemplos y reintentos conservan el borrador que se está editando.
- Ago Atención: rediseña la conversación de prueba con un modal más compacto, ejemplos de compra y detalles de la última respuesta. El campo de escritura permanece visible y separado del último mensaje. Muestra los atajos de teclado en escritorio y conserva el texto para volver a enviarlo si ocurre un error.
- Inicio: Ago guía la primera configuración según el negocio elija ofrecer un producto físico, un producto digital o un servicio. El menú muestra Inventario y Envíos cuando hay productos físicos, y Reservas cuando hay un servicio apto para citas o quedan citas pendientes.
- Plataforma: el resumen operativo muestra en Apache ECharts los negocios por estado, los vencimientos de los próximos siete días y los registros diarios de los últimos 30 días. El listado permite revisar los negocios por vencer en orden de vencimiento.
- Catálogo: las fotos importadas desde otras tiendas se copian en segundo plano al almacenamiento de Agopify como WebP optimizado. Una sincronización completa también procesa las fotos importadas que aún usan la URL de origen.
- Ago Atención: envía por WhatsApp las fotos de productos importados de WooCommerce que siguen alojadas en la tienda o su CDN.
- Desarrollo: añade `npm run seed:dev` para crear un negocio de prueba con tres productos de ejemplo y tres cuentas de acceso a la consola y a Plataforma.
- Planes: las nuevas activaciones y renovaciones usan meses calendario en la consola y en el pago en línea. El formulario muestra el vencimiento previsto y, en Plataforma, el importe de referencia. La prueba de Inicia conserva sus 7 días y se activa o extiende sin registrar pagos.
- Mensajes: corrige el recorte de los interruptores y el desplazamiento horizontal en el menú de la conversación. Muestra el ícono de WhatsApp a tamaño completo junto al nombre del canal.
- Mensajes: reorganiza la bandeja y el chat en escritorio y móvil. Agrupa el historial por fecha, destaca el estado de atención y el pedido vinculado, y conserva cada borrador al cambiar de conversación.
- Inicio: ajusta las recomendaciones de configuración al plan del negocio y presenta a Ago por su nombre.
- Conocimiento del negocio: se abre desde el grupo Negocio del menú lateral y reúne las preguntas y políticas compartidas por todos los agentes. Los enlaces anteriores llevan a la nueva página.
- Ago Atención: unifica las vistas de configuración con una cabecera de agente y una navegación adaptable. Perfil muestra el saludo en vivo y distingue la asignación directa de la atención predeterminada. Conocimiento separa la biblioteca de la edición. Actividad conserva el último resumen durante fallos de actualización y distingue volumen, tiempos de respuesta e incidencias. La conversación de prueba reúne ejemplos, chat y detalles de cada respuesta.
- Agentes: la bienvenida usa los nombres de Identidad y responde a la intención del comprador. La consola muestra una vista previa, una referencia opcional de bienvenida y un control de emojis.
- Conocimiento: permite editar el tema, la pregunta y la respuesta de una entrada existente, incluidas las plantillas añadidas, conservando su estado de publicación.
- Catálogo: las integraciones limpian títulos y descripciones al sincronizar. Ago usa texto legible en WhatsApp, incluso para fichas pendientes de volver a sincronizar.
- Consola: Mi cuenta distingue la identidad guardada, la edición del nombre y el acceso al negocio. Muestra el estado de verificación del correo y enlaza a Seguridad cuando está pendiente.
- Consola: reorganiza Seguridad del perfil en métodos de acceso, contraseña, sesiones y permisos del negocio. Identifica la sesión actual y conserva la lista anterior si falla una actualización.
- Reservas: organiza los próximos horarios por día, permite filtrar por estado y concentra la publicación y el alta de profesionales en un diálogo.
- Reservas: permite asignar profesionales a los horarios y ofrecer citas simultáneas con personas distintas. Ago muestra quién atiende cada opción en WhatsApp.
- Reservas: los propietarios y administradores pueden cancelar o reprogramar citas confirmadas desde la consola. Ago consulta el estado actualizado con el mismo código de reserva.
- Consola: los propietarios y administradores pueden publicar y retirar horarios en Reservas, consultar citas confirmadas y abrir su conversación de WhatsApp.
- Piloto de Ago Atención en WhatsApp: permite ofrecer horarios de servicios publicados y confirmar una cita con código. Los administradores del negocio pueden cargar, consultar y retirar horarios desde la API autenticada.
- Ago se presenta como Ago Asistente en la consola, Ago Guía en la web comercial y Ago Atención en la configuración de canales. La demo usa un catálogo ficticio, pregunta la talla y confirma variante, precio y entrega antes de mostrar el enlace de pago de demostración.
- Consola: Inicio se abre directamente en la raíz de la consola, también desde el registro y las guías de Ago.
- Consola: integra las acciones secundarias dentro de la tarjeta de autenticación.
- Consola: mejora el contraste en modo oscuro de los formularios, indicadores de pasos, controles de acceso y verificación de seguridad de autenticación.
- Consola: simplifica los textos de acceso, registro, invitaciones, verificación y recuperación de contraseña.
- Consola: al ingresar el correo de un registro pendiente en la misma pestaña, se retoma la verificación desde el inicio de sesión.
- Ago web usa hasta 40 mensajes recientes como contexto y reutiliza datos previos del catálogo al orientar sobre configuración y planes.
- Ago web conserva la conversación al recargar la pestaña y permite empezar una nueva desde la cabecera.
- Ago recomienda planes según el catálogo publicado, muestra ventas de ejemplo y permite continuar una guía de configuración al registrarse. Orienta las consultas públicas al uso comercial de Agopify.
- Consola: mejora la legibilidad del historial de facturación, sus filtros y los estados de pago en claro y oscuro.
- Consola: mejora las tarjetas, los enlaces y el contraste del Centro de ayuda en claro y oscuro.
- Consola: corrige el contraste del indicador de estado del dominio de la tienda en modo oscuro.
- Consola: mejora en modo oscuro la legibilidad de los primeros pasos, el asistente de Inicio y las cabeceras compartidas de cada sección.
- Apariencia oscura: mejora el contraste de texto, navegación, campos, menús, controles seleccionados y estados en la web y la consola.
- Web y consola: permite cambiar entre Claro, Oscuro y Sistema con un clic. La preferencia se comparte y se aplica desde la primera carga. En la consola se cambia desde el menú de usuario o desde el icono circular de la pantalla de acceso.
- Ago web: refina la bienvenida, las sugerencias y la conversación con una identidad visual coherente en claro y oscuro.
- Ago web: mejora el uso con teclado, lector de pantalla y teclado virtual. Distingue el estado de respuesta y conserva la pregunta cuando falla el envío.
- Ago web: compacta la cabecera y el pie para dar espacio a la conversación. Mejora la lectura de respuestas largas y el uso con movimiento reducido.
- Ago web: amplía la información sobre Vendedor IA, tienda y automatización, con respuestas para las cuatro preguntas sugeridas incluso cuando el modelo no está disponible.
- Web: corrige el acceso a la ruta pública de Ago en desarrollo y producción.
- Ago: la web comercial incorpora un panel en tema claro y oscuro con cuatro preguntas sugeridas. La consola adapta la respuesta al módulo abierto y al diagnóstico del negocio.
- Consola: muestra el logotipo de Google a color en el botón de inicio de sesión y registro.
- Consola: retira el enlace a Operaciones del inicio de sesión de clientes.
- Cuenta: añade Seguridad con creación de contraseña mediante código de un solo uso vinculado a la sesión, cambio con contraseña actual, contraseñas de 15–128 caracteres Unicode compatibles con bcrypt existente, avisos por correo y gestión de sesiones. Superadmin puede enviar un enlace al miembro del negocio mediante permiso específico y auditoría, sin asignarle una contraseña ni cambiar sus permisos.
- Plataforma: comparte el mismo componente de sidebar de la consola, incluido el drawer móvil; pule el resumen con seguimiento de suscripciones, métricas y accesos por permiso, y alinea filtros, listas y ancho de contenido con el sistema de diseño.
- Consola: unifica el acceso de negocios y Operaciones en el mismo módulo de autenticación y componente de login. Operaciones reutiliza el marco, marca, navegación y patrones visuales de la consola; elimina su login y estilos independientes.
- Plataforma: incorpora consola independiente para Admin/Superadmin con negocios, suscripciones, transferencias, cortesías, operadores y auditoría; activaciones transaccionales, referencias únicas, suspensión y sesiones propias.
- Arquitectura: separa la web comercial en `apps/web` y la consola en `apps/console`, con builds, procesos, Docker y enrutamiento por dominio independientes. Conserva API, tiendas y Design System compartidos.
- Facturación: pule el modal de pago con total destacado, período y ausencia de cobros automáticos, formulario de tarjeta alineado al diseño de consola y textos de seguridad específicos para tarjeta y Yape.
- Facturación: añade historial de pagos de planes y chats extra para propietarios y administradores, con estados, referencias, filtros, paginación y exportación CSV de la página visible. Conserva el acceso al historial con el plan vencido y distingue pagos de prueba y comprobantes fiscales.
- TikTok LIVE: separa el cifrado de tokens OAuth de la clave de pagos y añade un corte transaccional para conexiones existentes antes de actualizar el API.
- Correos: añade «Powered by MARRSO» con enlace a marrso.com en el pie compartido.
- Registro: permite retomar la verificación en la misma pestaña, informa fallos de envío y aclara que la cuenta se crea únicamente al verificar el correo.
- Desarrollo local: API, consola y tienda se ejecutan en el host con recarga nativa; Docker conserva PostgreSQL y los servicios opcionales, con alternativa de stack completo.
- Consola: al vencer el plan, la barra lateral conserva su navegación habitual.
- La tienda puede cobrar con Yape por QR, Plin por QR y transferencia bancaria. El comercio puede añadir varias cuentas bancarias en Cobros y verificar cada abono desde Pedidos. Los métodos manuales están disponibles al configurar una cuenta o QR. Los pagos automáticos aparecen primero en Cobros y en el checkout cuando están activos. Mercado Pago se activa y desactiva únicamente desde Integraciones y solo aparece en la vista principal de Cobros mientras está activo.
- Vendedores IA: sitúa las confirmaciones debajo de la cabecera para dejar libre el botón «Probar vendedor».
- Suscripción: renueva la comparación de planes con una cabecera compacta, importes destacados y listas de prestaciones.
- Consola: unifica las confirmaciones breves en Productos, Pedidos, Vendedores IA y el editor de tienda, y mantiene visibles los avisos que requieren atención.
- Vendedores IA: simplifica la cabecera del perfil y reúne las acciones de pausa y activación en su menú.
- Vendedores IA: mueve el interruptor de actividad a la cabecera del vendedor y señala los cambios pendientes de guardar.
- Vendedores IA: mejora la conversación de prueba con desplazamiento al último mensaje, estados de espera, envío con teclado y detalles de respuesta plegables.
- Vendedores IA: integra los ajustes opcionales de atención en Perfil y canales y ordena el formulario para separar identidad, negocio y canales.
- Vendedores IA: deja en la consola la identidad, los canales, el conocimiento y las indicaciones propias del negocio. Elimina perfiles, guiones y ajustes de mensajes que AI Core ya resuelve.
- AI Core: integra las técnicas de venta en el método común, también con instrucciones personalizadas, y elimina la selección de técnicas de la consola; conserva la derivación necesaria cuando el cliente la solicita o faltan datos fiables.
- Vendedores IA: reduce los pasos requeridos a contexto del negocio y políticas; mantiene la personalización opcional y fija los límites de catálogo, descuentos, envíos y pausa al derivar.
- Asistente: añade diagnóstico de preparación por negocio con pasos verificables y accesos a configuración; conserva contexto reciente de la conversación. La web pública incorpora un asesor de planes separado, limitado y basado en el catálogo vigente.
- Vendedores IA: unifica la cabecera entre secciones, alinea nombre y estado, simplifica la navegación y organiza Perfil en filas con campos y estados de canales más claros.
- Integraciones: presenta funciones y conexiones en listas compactas con estados y acciones alineados; prioriza funciones que requieren atención y deja los conectores futuros fuera de la vista inicial.
- Envíos: muestra la cabecera como ruta principal, sin miga ni regreso a Pedidos.
- Envíos: concentra las opciones de entrega en una columna y retira el resumen lateral y las explicaciones repetidas para priorizar la configuración.
- Interfaz: unifica las barras de desplazamiento en web, consola y tiendas con trazo delgado, pista transparente y sin flechas.
- Envíos: integra las aclaraciones en sus campos y retira el bloque de preguntas que interrumpía la configuración.
- Envíos: alinea la cabecera con el patrón compartido de Inventario, con regreso a Pedidos y navegación «Pedidos / Envíos».
- Envíos: reorganiza la configuración en paneles de entrega y recojo, alinea tarifas por distancia en filas y elimina la cabecera visual duplicada en móvil.
- Envíos: mejora la lectura de tarifas por distancia en pantallas estrechas, aclara la configuración guardada y vincula el error de distrito con su selector para lectores de pantalla.
- Organización: agrupa los scripts de desarrollo, temas, IA, datos y herramientas por función; actualiza comandos, Docker, imports y documentación. Conserva las rutas operativas de producción usadas por el VPS.
- Despliegue: `scripts/deploy.sh` concentra `check`, `first`, `update`, `status` y `logs`; valida y construye antes de activar, bloquea operaciones concurrentes y conserva imágenes en ejecución para intentar recuperación ante fallos de salud. La base de datos requiere recuperación separada si una migración falla.
- Planes: el pago anual aplica un descuento de 15%.
- Correos: diseño adaptable y coherente para acceso, pedidos, avisos al equipo y recuperación de carrito; jerarquía visual, vista previa, botones con enlace alternativo y pies claros para cada destinatario.
- Entorno: alinea CORS, GA4, Meta Pixel/CAPI y TikTok Pixel con nombres canónicos MARRSO; actualizar solo los nombres de esas claves en el `.env` del VPS antes del siguiente despliegue, conservando sus valores.
- Web pública: consentimiento configurable para analítica y publicidad, con carga diferida de Google Analytics 4, Meta Pixel y TikTok Pixel. Meta Conversions API comparte el `event_id` del píxel para deduplicar vistas y clics de registro/contacto, con token solo en el servidor y sin datos de cuenta; las preferencias se cambian desde la política de cookies y el pie.
- Web pública: acceso flotante a WhatsApp de Agopify y botón «Volver arriba» en la portada y las páginas legales, con posición adaptable y navegación por teclado.
- SEO: títulos públicos con « — », metadatos sociales y canonical específicos para páginas legales, datos de navegación estructurados, vista previa social completa de tiendas y exclusión de búsquedas, filtros y páginas de acceso del índice.
- Web pública: el footer simplifica sus enlaces legales; las condiciones de planes siguen disponibles desde Términos y el Centro legal.
- Web pública: Libro de Reclamaciones con icono de libro abierto de Lucide, razón social y acceso externo en una tarjeta adaptable debajo de la marca del footer, compartida con los pies de páginas legales.
- Web pública: Inicia recibe el destacado y el botón «Probar gratis» de la comparación de planes. Portada, cierre y metadatos anuncian explícitamente sus siete días de prueba sin tarjeta.
- Planes: el registro asigna Inicia explícitamente y las pruebas antiguas muestran el mismo plan y límites en la API y la consola, incluso al vencer. El pago de Inicia conserva los días restantes de prueba; los términos de planes anuncian Inicia de forma consistente.
- Auth: presentación y textos unificados en ingreso, registro, código, recuperación, verificación e invitaciones; pasos de alta, código más legible, confirmaciones con acciones claras y reenvío de recuperación con cuenta regresiva. Se conservan los formularios centrados, la aceptación legal breve y el crédito de MARRSO.
- Auth: aceptación legal simplificada a «Acepto los términos y la privacidad» en el registro y las invitaciones, con sus enlaces.
- Auth: formularios centrados en una sola columna, sin contenido lateral y con copyright y crédito Powered by MARRSO en el pie.
- Auth: acceso principal y registro sin contraseña con código de correo, verificación antes de crear el negocio, reenvío con cuenta regresiva, límites por correo/intentos y sugerencias de corrección de email. Recuperación por enlace, Google con vinculación explícita, sesiones por dispositivo, refresh en cookie HttpOnly y revocación inmediata de los nuevos tokens de acceso. Requiere migraciones aditivas; configurar correo real y Google para habilitar esos proveedores. Desarrollo: la compilación excluye `dist-watch` para conservar la recarga del API.
- WhatsApp / Mensajes: las plantillas se consultan en la cuenta real de la conversación y se revalida su aprobación al enviar fuera de las 24 horas. Se respetan idioma y variables, se muestran errores de Meta y se evitan registros de envío sin aceptación. La ventana para mensajes libres sigue cerrada hasta la respuesta del cliente; las plantillas con archivos o parámetros de encabezado/botones informan su limitación en el buzón.
- Legal: los enlaces de términos, privacidad y cookies usan las rutas cortas `/terminos`, `/privacidad` y `/cookies`, con redirección desde las anteriores.
- Planes: la prueba gratuita de siete días corresponde solo a Inicia; el alta y las pruebas existentes adoptan sus límites. Vendedores IA usa encabezados sin numeración en Perfil y canales, como sus demás vistas.
- Planes: la tienda web se comunica como función incluida desde Crece y la medición con Meta Pixel/GA4 también queda disponible desde Crece, incluida la prueba; Integraciones refleja esa disponibilidad.
- Consola / Planes: condiciones, reglas de pago y orientación sobre Cobros agrupadas en una ayuda contextual; la comparación conserva precio total y pago único visibles.
- Consola: ayuda de Dominio, Medición y Nuevo pedido bajo desplegables contextuales; instrucciones de Envíos y Cobros más breves.
- Consola: guardado con textos breves y acciones Guardar/Descartar; Envíos, Vendedores IA, Cobros y Medición restauran la configuración guardada al descartar.
- Consola / Pedidos: modal de creación con campos e interruptor compartidos, resumen compacto, importe alineado y cierre accesible; controles bloqueados mientras se crea el pedido.
- Consola / Dominio: guardado con la cápsula global centrada de detalles de producto, visible al editar y con acción para descartar cambios.
- Consola / Asistente: el menú del chat se cierra al pulsar fuera o Escape en todas sus vistas.
- Consola / Asistente: el menú del chat ofrece iniciar una conversación nueva y abrir las anteriores; deja de anunciar opciones que aún no están disponibles.
- Consola / Asistente: la caja de escritura en la vista completa queda centrada y con un ancho máximo acorde a la columna de conversación.
- Consola / Vendedores IA: espaciado uniforme en las opciones de longitud de respuesta, con radios centrados y sin márgenes nativos que desplacen el contenido.
- Consola / Vendedores IA: menú Gestionar con botón definido, alineación al extremo y acción destructiva diferenciada. Interruptores unificados con el componente compartido, conservando formularios, teclado y estados deshabilitados.
- Consola / Vendedores IA: cabecera centrada en la identidad del vendedor, resumen de su configuración y canales, navegación descriptiva y perfil en un panel continuo. El saludo se previsualiza desde Perfil y la conexión de canales tiene un acceso más claro.
- Consola / Vendedores IA: configuración organizada con navegación lateral y selector móvil, identidad y actividad, contexto del negocio, canales con estado y responsable, pendientes enlazados y vista previa junto a Personalidad. El guardado protege la salida y la prueba explica que usa la configuración guardada.
- Vendedor IA: orienta al comprador desde el primer mensaje, muestra opciones cuando el cliente quiere mirar y presenta categorías por páginas cuando se las pide.
- Vendedor IA: conserva los productos, el destino y el importe del pedido durante el pago, deriva los cambios al equipo y muestra recomendaciones más fáciles de comparar.
- Consola / Planes: al entrar con una suscripción vencida, propietarios y administradores pueden reactivarla desde una pantalla que destaca el último plan, compara alternativas y muestra el total por período. El pago permite consultar su estado y la confirmación muestra la nueva vigencia.
- Tiendas: el pie de cada plantilla identifica a la tienda y enlaza a Agopify.
- Deploy / catálogo: la migración de la taxonomía desacopla primero las categorías hijas antes de reemplazar el árbol, evitando que la FK autorreferente bloquee el arranque de producción.
- Marca: los pies de página muestran «© 2026 Agopify · Powered by MARRSO», con enlace a marrso.com.
- Legal: el Libro de Reclamaciones de Agopify apunta a `https://agopify.reclamofacil.com/`.
- Web comercial: nueva portada de Agopify con una venta interactiva, desde la consulta de stock hasta el pago o el traspaso al equipo. La tienda online se presenta desde el plan Crece, con un selector de plantillas reales y disponibilidad visible en la comparación de planes. Se actualizó la tarjeta para compartir con la marca Agopify.
- Web: jerarquía tipográfica más clara en la landing, con preguntas frecuentes y precios más legibles. Las barras de desplazamiento de página son finas y se adaptan a las superficies claras y oscuras.
- Desarrollo local: la API en modo watch compila en `dist-watch` para que `npm run build:api` no borre el archivo que está ejecutando Docker y deje la tienda sin respuesta.
- Editor de tienda: imágenes generadas por IA se revisan sobre la vista real y se comparan con la imagen actual antes de aplicarlas al borrador; se pueden regenerar o descartar sin alterar el contenido. La generación adapta su dirección visual a la plantilla. Acciones contextuales de texto e imagen desde la sección seleccionada; las instrucciones del asistente se dirigen al bloque o campo de imagen activo. Las propuestas de texto muestran el valor actual y el propuesto antes de aplicar. Las secciones de biblioteca se pueden duplicar con su contenido y deshacer.
- Tiendas: `/tienda` es la ruta pública canónica en todas las plantillas; enlaces, sitemap, menús y textos de compra usan «Tienda». Los enlaces antiguos redirigen permanentemente sin rutas duplicadas en las plantillas. Se publican versiones 1.2.0 de las cuatro plantillas sin alterar releases sellados.
- Editor de tienda: menú principal editable con hasta ocho enlaces internos, orden, eliminación y restauración del menú de plantilla; los cambios pasan por vista previa, borrador y publicación.
- Tiendas: el footer de todas las plantillas muestra «© 2026 [tienda] · Powered by Agopify» con enlace a agopify.com.
- Tiendas: las páginas visibles al comprador usan «tienda» en lugar de «catálogo»; se mantienen rutas y nombres técnicos existentes.
- Tienda / Impulso: portada editorial dividida entre mensaje e imagen en escritorio, composición móvil propia, jerarquía tipográfica reforzada, categorías visuales y cabecera adaptada al nombre de cada tienda.
- Consola / Inicio: el asistente deja de simular respuestas de navegación: consulta un merchant coach autenticado y separado del agente de ventas, con límite de espera y respuesta recuperable si el proveedor de IA no está disponible.
- Consola: en `app.agopify.com` las rutas canónicas ya no duplican el subdominio (`/products`, `/orders`, etc.).
- Consola / Productos: galería multimedia con ícono de portada semántico y un destino de reordenamiento más claro y suave al arrastrar imágenes.
- Consola / Productos: la ficha deja de mostrar el costo interno por artículo; los costos ya registrados se conservan al editar.
- Marca: el primario global de Agopify pasa a `#CCFF00` en los tokens compartidos, marketing, consola y tienda.
- Consola / Productos: chrome Publish al Admin Next medido — canvas del editor = workspace blanco (no `#f1f1f1`); `ds-page-header` transparente con `::before`/`::after` (relleno + hairline `rgb(0 0 0 / 7%)`) solo al scroll; cards con sombra Admin Next; miniaturas 100×100 / radio 14 px; título de producto 24/500.
- Consola / Productos: editor Publish al layout Shopify — Variantes antes de Precio; costo/impuesto, Envío (peso y L×A×H), metacampos libres de producto y variante, SEO con preview tipo Google, Proveedor y Etiquetas en el riel; persistencia en Product/Variant (tags, vendor, shipping, costCents, taxable, metafields).
- AI Core / Understanding (C2): al pedir un producto o “sólo el unitario” tras un set, ya no se recomienda siempre el pack ni unitarios ajenos del rubro. Se persiste `need` en “quiero comprar…”, la búsqueda standalone conserva tokens de familia del set rechazado, el pool de recomendación prioriza SKUs unitarios si el comprador no pidió pack, y sin tokens de búsqueda ya no se vuelca el top featured del catálogo entero (misma conversación nueva ≠ mismos productos).
- Consola / Importar catálogo: interruptores de opciones con `ds-checkbox` y pista apagada más visible (`#b0b0b0`) para que no se confundan con el fondo blanco.
- Productos / editor: metacampos de categoría al patrón Shopify Admin — card colapsable («Sandalias en Calzado»), filas con chips y swatch, «+ Agregar» / «+» compacto, basurero al limpiar, multi-picker con checkboxes («Entradas predeterminadas» + «Agregar entrada»), píldoras sugeridas; valores multi-entrada.
- Catálogo: taxonomía = Shopify Standard Product Taxonomy (es, v2025-12, 11 764 nodos) con anidación exacta; picker jerárquico «Buscar categorías / Volver a… / ›»; metafields heredados; remap de ids legacy.
- Selecta / inicio: categorías y productos en grilla boutique con anchos tope (`auto-fill`); hasta seis productos destacados; en móvil, categorías 3× y productos 2× sin tarjeta gigante a ancho completo.
- Selecta: fotos de producto a sangrado (`cover`, sin padding) en tarjetas, categorías y bloques de imagen; deja de verse el marco vacío alrededor del pack shot.
- Selecta: pulido editorial premium — tipografía y ritmo aéreos, radios suaves, hero con velo fotográfico y panel contrastado, cabecera sticky translúcida, franja de confianza en columnas, categorías 4:5, tarjetas/CTAs alineados al sistema y ficha con compra sticky en escritorio. Sin cambios de lógica comercial ni del editor.
- Deploy / nginx del VPS: tras un cambio de dominio, el bootstrap ya no da por bueno un lineage Let's Encrypt solo porque exista el directorio (`agopify-stores`); exige SANs que cubran `STORE_BASE_DOMAIN` y falla si apex/consola quedan sin HTTPS (si no, el `default_server` de otra app del VPS —p. ej. gohabix— responde el 443 y puede redirigir).
- Consola / rail: bloque de prueba alineado al Admin — Ajustes + cuenta encima de la hairline, texto/CTA de suscripción abajo del todo; hairline inset 20 px, tipografía medium 13/12, CTA píldora 184×30; un solo glow en el shell (sin capa duplicada en el rail), con fade continuo bajo el main.
- Móvil: pulido responsive en tienda, consola y marketing — safe areas (`--store-safe-*`), cabecera Selecta sin desborde, catálogo/carrito/checkout táctiles, FAB/consent/barra de compra con inset, filtros de Productos y padding del asistente flotante; landing a 320 px sin recortes.
- Consola: el glow del rail no se refuerza — se continúa con la misma receta solo en el hueco chrome bajo la esquina del main (máscara desde el borde del rail); composer del asistente con padding simétrico e interruptor/`ac__btn` excluidos del min-touch 44 px.
- Consola / asistente: cápsula flotante global estilo Sidekick en todas las vistas (excepto Inicio, donde vive el composer del hero); panel dock/full montado en el shell y persistente al navegar; título «Conversaciones» alineado al ícono de retroceso; hover del subnav de Tienda/Ajustes con el mismo chip redondeado que el menú principal del rail.
- Marketing / Landing: rediseño 2027 de plataforma de comercio con IA — hero con composición chat↔tienda, pilares (agentes + escaparate pronto), demo con chips simulados, ecosistema, beneficios, casos de uso, FAQ ampliado y SEO actualizado; sin claims inventados ni enlaces muertos; brief en `docs/product/MARKETING-LANDING-BRIEF.md`.
- Editor de Tienda: composición AI-first estilo Aloja/Lovable — toolbar de 48 px; vista web dominante; drawers Estructura/Propiedades; cápsula flotante `editor-float-chat` (40 px, avatar 28 px, tipografía 13/#616161, borde `#e3e3e3`, sombra en capas, `panelLeft`/`panelRight`) que se desvanece al abrir el dock. Chrome = hoja blanca de consola.
- Consola / asistente: composers de Inicio y panel dock alineados a la cápsula flotante (40 px pill); menú `+` abre hacia arriba en float/dock y hacia abajo en Inicio, sin recortes.
- Consola / asistente: panel derecho vuelve a composer en caja (~100 px, radio 20 px) con tokens pulidos; scrollbar del hilo fina (6 px, sin flechas ↑/↓).
- Consola / Inicio: composer del home en la misma caja; panel vacío con marca Agopify + «¿Por dónde empezamos?» hasta la primera interacción.
- Consola / asistente: Memoria y Conversaciones se guardan por usuario y negocio en el API (sincronizan entre navegadores); importa el historial local una sola vez; caché de dispositivo solo como acelerador.
- Consola / asistente: configuración de Memoria en el header del panel (popover + interruptor).
- Consola / asistente: header sin título ni divisor — Recientes / Memoria / cerrar; vista Conversaciones con chats guardados y lápiz para nuevo chat.
- Consola / asistente: Conversaciones con menú ··· (cambiar nombre / eliminar) al estilo Sidekick; popover de Memoria sin recorte.
- Consola / asistente: `app-assistant-composer` único (modos `compact` / `box`); contraste del botón Enviar alineado al flotante.
- Editor de Tienda (Fase B): copilot con propuesta antes de aplicar — «Rellenar vacíos» / «Crear página» (`mode=fillEmpty|rewrite`), preview con selección parcial Aplicar|Regenerar|Descartar; «Completar esta sección con IA» en el inspector; crear sección con IA también pasa por preview. El borrador no cambia hasta Aplicar.
- Editor de Tienda (Fase A): selección sincronizada Structure ↔ Preview ↔ Inspector (campo activo con `data-inspector-field` y resalte en el lienzo); Esc quita la selección (antes cierra IA/biblioteca); tras reconectar la vista se reaplica la selección; estados de carga/timeout del iframe más claros; `overscroll-behavior: contain` en lienzo y paneles para reducir scroll anidado en móvil.
- Consola / Tienda web: vista de temas al patrón Online Store de Shopify — cabecera con visibilidad + «Vista previa de la tienda», tarjeta de tema actual a ancho completo con «Editar tema», pie de borrador y biblioteca «Descubre temas» en rejilla limpia.
- Tienda / Temas: el borrador de plantilla ya se puede publicar desde la consola («Publicar diseño»); al guardar una plantilla el gestor se actualiza y el mensaje indica que hace falta publicarlo para verlo en la tienda. Sellos de releases `agopify/*` alineados tras el rebrand.
- Consola / Planes: vista de suscripción al chrome Admin — resumen con badge de estado y consumo en rejilla, período segmentado, cards de comparación (radio 20 px, precio jerárquico, CTA a ancho, features con hairlines) y acciones en `ds-page-header`.
- Consola / Productos: buscador del índice al patrón Admin «Buscar y filtrar» — un solo campo con chips de filtro inline, popover de dimensiones (Tipo / Inventario / Canal) y orden en menú lateral; sin selects sueltos.
- Docker dev: `npm run dev` incluye la tienda (`store` en `:4300`) junto con postgres, api y consola; Redis sigue opcional (`dev:redis` / `dev:all`).
- Rebrand completo a **Agopify**: marca visible, dominio `agopify.com`, paquetes npm `@agopify/*`, Docker (proyecto/contenedores/redes/volúmenes), Postgres (`agopify` / `agopify_test`), temas `agopify/*`, protocolos del editor, skills y docs. Identidad legal: MARRSO S.A.C.; Libro de Reclamaciones en `marrso.reclamofacil.com`.
- Consola / Productos: ficha de publicación alineada al Admin de Shopify — Multimedia primero, título grande sin cabecera de bloque, variantes con pill «Agregar opciones», riel con estado+punto, canales en filas suaves, organización en filas etiqueta|control y Colecciones aparte; sin «Agregar desde URL».
- Catálogo / Calzado: Color y Talla dejan de pedirse otra vez en «Datos de…» cuando hay variantes (patrón Shopify: son opciones de compra). Al elegir la categoría se activan ejes Color/Talla; cada valor de Color tiene selector de swatch `#rrggbb` que se muestra en la ficha de la tienda.
- Tienda: abrir un borrador sin vista previa ya no cae en Express `Cannot GET /` (home resuelve vacío y el SSR muestra «no disponible»); la consola tiene CTA fijo «Ver tienda» / «Abrir tienda» en cabecera y tarjeta de estado.
- Consola: `ds-select` ya no parte palabras en el listado — el panel crece al texto completo (≥ trigger, tope viewport) y las opciones van en una sola línea.
- Consola / Productos: buscador del índice reparado — un solo ring Admin (`console-filter-search`) sin `console-field` anidado ni altura touch forzada; mismo chrome en Inventario y Pedidos.
- Consola: cabecera de detalle alineada al Admin medido — back 28×28 (no 32 del touch-target), ícono/crumb 20, tipografía 13/500, gaps 12/4 y trail `sección / vista`.
- Consola / Productos: el CTA «Elegir fotos» vuelve a mostrar texto blanco — la tipografía de labels de `ds-form-section` ya no pinta las pastillas de acción.
- Planes: la prueba gratis pasa de 14 a 7 días (default de `Tenant.planExpiresAt`, `PLAN_TRIAL_DAYS` y copy de marketing/legal). Los negocios ya registrados conservan su fecha de fin.
- Consola: cabecera main unificada al chrome Admin — `ds-page-header` con back circular 28, migas `sección / vista` (icono en el crumb padre) e índices sin back; Productos editor, Inventario, Importar y Descuentos adoptan el contrato; cápsula sticky de guardado solo con dirty vía `ds-page-frame`.
- Consola: superficies de formulario más quietas — cards/choice sin borde tinta (hairline suave), campos con ring ligero + foco discreto, labels 13/400, disclosures densos; utility `console-choice` para tabs de hub.
- Consola: bloques/formularios al chrome Admin Next — `ds-form-section` y `console-card` con radio 20 px y sombra anillo; `console-field`/`ds-select` 32 px, radio 12 px y ring; tipografía de sección/label 13 px.
- Consola / Canales: CTAs de WhatsApp e Instagram en el sticky `ds-page-header` (Admin `.actions` / pastillas 28 px), sin dock oscuro en el cuerpo; formularios asociados por `form` id.
- Consola: interruptor Admin Next (Preferencias): pista 32×16, thumb 12/inset 2, off `#dddddd` / on `#101010`, thumb blanco plano; track+thumb en `ds-checkbox` y nativos `.tw:console-scope`.
- Consola: chrome de Productos extendido al resto — `ds-page-frame` (overlay de cápsula dirty) en formularios (ajustes, envíos, perfil, tienda, vendedor, inventario, descuentos); índices con header 52 px full-bleed y acciones a la derecha (sin cápsula ni descripción en la franja).
- Consola: Mensajes con cabecera flush arriba del inbox; Tienda/Ajustes sin franja vacía sobre el header en desktop; Canales con título/ícono alineados al rail (`radio`) y WhatsApp como sección del cuerpo.
- Consola: el `router-outlet` ya no recibe flex en páginas con `ds-page-frame`, así Descuentos/Inventario/Tienda mantienen el título flush arriba (sin hueco ~260 px).
- Consola · Mensajes: inbox integrado al sheet blanco (sin tarjeta flotante ni canvas gris de página); historial del hilo con clase propia; vacíos sin caja anidada; búsqueda/filtros y densidad alineadas al chrome de Productos.
- Consola · Ajustes: hover del buscador del submenú más contenido (idle/hover discretos; foco con borde suave, sin doble anillo).
- Consola: ícono de prueba/suscripción del rail colapsado alineado con Ajustes y el menú de cuenta (mismo chip 32×30 e icono 20).
- Consola: CTAs del `ds-page-header` en una sola fila (pastilla 28 px, gap 6 px), alineados al título; Productos con Inventario/Importar/Más acciones + Agregar producto.
- Consola: CTAs de cabecera unificados en todas las vistas (Métricas, LIVE, Tienda, Descuentos, Integraciones, Catálogo externo, Inventario, Importar…): secundario/ghost como pastilla blanca con borde; primario marca; iconos 14 px.
- Consola: ítems de `ds-menu` con estilo de fila Admin (hover, foco, disabled) — corrige «Más acciones» en Productos.
- Consola / Canales: hub de chat (WhatsApp + Instagram) en una sola entrada del rail; Instagram ya no inyecta ítem hermano; TikTok LIVE sigue como destino propio al activarse; `/app/instagram` redirige a Canales.
- Consola / Productos: «Eliminar producto» sale del header (ya no compite con Guardar) y queda como acción destructiva secundaria al pie del riel de organización.
- Consola / Productos: ficha de publicación con header completo sticky del main (ancho del panel, migas + volver) y overlay; cápsula de guardado centrada en ese header y fija al hacer scroll (geometría Admin), visible solo con cambios; Descartar restaura el último estado cargado.
- Consola / Productos: barra de guardado contextual en cápsula flotante centrada (solo con cambios; geometría Admin: 36 px, pill, Descartar/Guardar compactos), con Descartar que restaura el último estado cargado; sustituye la barra inferior del editor.
- Consola / Productos: índice al estilo Admin (vistas Todos/Activos/Borradores/Archivados, tabla densa con badges e iconos de canal, sin tarjetas métricas) y ficha con título+descripciones, Multimedia, Estado/Publicación/Organización en el riel.
- Consola: aviso de prueba gratis en el pie del riel (texto factual + CTA «Suscribirse»), sin banner invasivo en el contenido; los avisos de plan vencido o cuota siguen en el workspace.
- Consola / Productos: lista y editor alineados al patrón de ficha de producto (columna principal + riel de Estado / Publicación / Organización), con `ds-form-section`, barra de guardado y columnas Producto · Estado · Inventario · Canales · Precio; marca, SKU y línea en Organización.
- Catálogo: estado de producto (`DRAFT` / `ACTIVE` / `ARCHIVED`) separado de la publicación por canal (tienda web, WhatsApp, Instagram); opciones de variante como ejes (`ProductOption`) y colecciones de negocio de primer nivel (`Collection`). Migración `0003_product_status_channels` convierte los flags `isAvailable` / `isPublishedOnStore`. El agente solo ofrece productos activos publicados en el canal de la conversación; la tienda solo lista activos con canal tienda publicado.
- Consola / Inicio: asistente en hoja blanca fija paralela al frame principal (inset 4px, radio 16, ancho 356, gap 4px); al abrir arranca en dock; expandir cubre el panel main (íconos maximize/minimize).
- Consola / Inicio: Dictar en el composer (`mic` + barra Cancelar/waveform/Listo con Web Speech API en es-PE).
- Consola / Inicio: sugerencias solo con foco en el campo de escritura; menú + anclado al botón (home y panel del asistente).
- Consola / Inicio: feedback del chat con íconos copiar / me gusta / no me gusta (`copy`, `thumbsUp`, `thumbsDown`).
- Consola: panel de chat del inicio renombrado a `assistant-panel` / `HomeAssistantPanel`; docs y tokens sin nombres/clases de referencia de competidores (salvo conectores ecommerce por nombre de plataforma).
- Integration Core: infraestructura universal de conectores ecommerce (`commerce-integrations`) con registry, credenciales cifradas, sync asíncrono al catálogo unificado, webhooks WooCommerce y adaptadores Magento + WooCommerce (otros conectores mapeados en registry). Arquitectura: `INTEGRATION_CORE_ARCHITECTURE.md`.
- Catálogo externo: Magento hidrata hijos configurables y WooCommerce variaciones; consola con resumen, sync, webhooks, preferencias, historial/reintento y UX alineada al design system.
- Consola: tooltips del rail compacto (chip `#1a1a1a` + teclas CTRL/B·K); submenú contextual settings (240px); al abrir el submenú el rail queda en 60px y restaura la preferencia al salir; scrollbars sin flechas; atajo Ctrl+B.
- Consola / Inicio: menú + del asistente (234×, pad 4, r12, ítems 31, switch, tipografía 13/`#101010`).
- Consola: rail compacto (60; logo 40; search 32×36; ítems 32×30; divisores 16).
- Consola: el panel blanco (`console-frame`) fijo al viewport; scroll solo dentro del workspace.
- Consola: foco inset en campos; composers sin ring flotante; sin `!important` global de `:focus-visible`.
- Consola / Inicio: home con bienvenida, composer (radio 26px, Recientes/+/Dictar) y tarjetas de primeros pasos (producto→tema→pagos→dominio→envío + vendedor/WhatsApp/chat/pedido, Optimiza al final).
- Consola: menú de cuenta (popover blanco ~300px / radio 16); `tone=navigation` ya no pinta el panel con el gris del rail.
- Consola: tipografía Inter Variable; íconos del rail 16px; search pill 220×36; modal de búsqueda 648×480 (overlay `#000000b5`, radio 24).
- Consola: shell (rail `#0a0a0a`, frame 16px inset 4px, primario `#C8F542` solo en CTAs/logo); sidebar 220/60; empty de Pedidos sin filtros anidados.
- Dependencias: Jest 30.5.2 y override de `glob` ^13 eliminan los avisos deprecados de `glob`/`inflight` en `npm ci` (Docker/build); `allowScripts` aprueba Prisma, esbuild y nativos necesarios para el arranque.
- AI Core: preguntas de descuento/oferta/cupón solo responden con cupones activos y vigentes del negocio (o precio tachado del catálogo); si no hay, lo dice sin inventar promociones.
- AI Core: ciclo completo — “quiero el X” → ¿Te lo preparo? (no distrito); con distrito pendiente honra foto/producto y descuentos; browse de otra categoría libera el envío; “cancelar el pedido” / “ya no lo voy a comprar” cancela el pedido impago y no queda en bucle de “pedido pendiente” (B6/E5/E6/E7/G2 multinicho).
- Consola / Planes: vista de consumo y comparación alineada al design system; el formulario de pago del plan se abre en un modal centrado con fondo oscurecido y difuminado (`modal-frame`).
- AI Core: si el negocio no tiene medios de pago (Mercado Pago) para el link en el chat, el pedido se registra igual y se deriva a un asesor (`payment_provider_missing`); el agente ya no inventa ni promete el link ni agradece una compra sin cobro.
- AI Core: “quiero comprar un X” / “busco Y” abre búsqueda nueva y no reanuda un checkout anterior ni crea pedido con el distrito guardado; el cobro espera confirmación explícita.
- Conocimiento del negocio: los filtros de tema usan el chip de filtro de la consola (borde, radio y estado seleccionado del sistema), en lugar de pastillas locales.
- AI Core: referencias ordinales del comprador (“el último”, “el cuarto”, “me interesa el último”) se resuelven contra el orden de productos ya presentados, sin volver a pedir qué busca.
- AI Core: “sí, quiero uno” / “dale, lo quiero” tras “¿te lo preparo?” confirma la compra del producto ya seleccionado (cantidad “uno/una” incluida).
- AI Core: “el que viene sólo” elige el producto unitario frente al set; “sí, sólo uno” y un “sí” tras “¿te lo reserve/prepare?” avanzan el checkout sin perder la selección.
- AI Core Understanding: capa determinista unificada (`conversation-understanding`) para confirmaciones, cantidad, unitario vs set, fragmentos de nombre y anclaje del producto elegido; el fallback ya no pide “qué producto buscas” si hay selección; golden 34–36.
- AI Core: preferencia unitario vs set/kit/pack es agnóstica al rubro (“sólo la zapatilla”, “sólo el café”, “sin el kit”); el listado determinista deja de decir “Encontré esto en el catálogo”.
- AI Core: las recomendaciones y el browse no ofrecen productos agotados (stock 0), aunque el flag de catálogo siga activo; el modelo no puede inventar ni comentar ítems agotados al recomendar.
- AI Core: skill de entrenamiento conversacional multinicho (`agopify-ai-core-training`) con matriz de huecos, reglas sin vertical fijo y ciclo Collect→Diagnose→fix→Eval.
- AI Core: curriculum de entrenamiento automatizado (`npm run train:ai-core`) con matriz de huecos multinicho y reporte offline; integrado en CI.
- AI Core: decline suave (“no gracias después”), “sí” sin prepare no compra, distrito sin perder selección, y precio+envío multi-intent; curriculum B4/B5/E4/G1.
- AI Core: “quiero ver foto” con distrito pendiente envía la foto del SKU elegido y repregunta el distrito (E5 multinicho); curriculum + gate.
- AI Core: “cuál me recomiendas de todos / cuál es el mejor” elige entre opciones ya presentadas (best-first) sin reiniciar el discovery (multinicho).
- AI Core: rechazo de pack (no quiero solo / no hay solo / no quiero el pack) deja de reofrecer el set; prioriza unitarios multinicho.
- Config: `.env.example` / `.env.production.example` recortados a lo necesario para arrancar; features opcionales comentadas; knobs `SALES_*` de tuning viven en defaults de código (`SALES_ENGINE_MODE` default `ai-core`).
- Docker dev: `npm run dev` solo levanta postgres + api + consola; tienda y Redis van en perfiles (`dev:store`, `dev:redis`, `dev:all`). Guía de arranque en `README.md`.
- Catálogo: el export ZIP incluye fotos aunque la URL use otro host/puerto que el actual; el import avisa si sueltas el ZIP sin descomprimir o si falta la carpeta `images/`.
- Catálogo: el import vuelve a emparejar fotos bajo `images/products/…` con las rutas del `catalog.json` (antes se omitían todas al reimportar un paquete exportado).
- Consola: textos listos para producción (sin guía operativa, jerga interna ni copy de prueba en formularios y pantallas del merchant).
- Comercial: planes y marketing enfocados en el vendedor IA; la tienda web queda como «próximamente / acceso anticipado», sin promesa oficial en el precio del plan.
- Planes: lo común (WhatsApp, Instagram, catálogo, cobros) se muestra una sola vez; cada tarjeta solo lista capacidad (chats, productos, usuarios).
- AI Core v2: modo Sombra; carriles fast/standard/complex; respuestas a multi-pregunta (precio + talla + envío) sin inventar tarifas; golden set ampliado (escenarios A/C/D/G/H/J); motores por vendedor en consola.
- AI Core Stage 3 (memoria): dedupe de preguntas sobre hechos confirmados; memoria de cliente recurrente con merge tenant-scoped; cambio de tema que conserva hechos del cliente; golden 27–29.
- AI Core Stage 4 (ventas L2): `order_draft_hash` e idempotencia de pedidos de chat vía `Order.checkoutKey` (sin pedidos duplicados en reintentos); golden 30.
- AI Core Stage 5 (resiliencia): bloqueo de inyección de prompt; eventos de seguridad cross-tenant; fallback de modelo con degradación controlada; arreglo del playground para enviar mensajes de prueba; golden 31–33.
- AI Core Stage 6: eval offline en CI; dataset versionado; panel de actividad del vendedor (latencia, derivaciones, degradaciones) sin contenido de chats.
- AI Core Stage 7: migración progresiva sombra → canary → agentes seleccionados; estado de migración por tenant; auditoría de cambio de motor; rollback seguro documentado.
- AI Core Stage 8: endurecimiento — motor solo dueño/admin, límite de playground, sanitización de artefactos de pago en modo sombra.
- Playground fiel al canal: misma respuesta que WhatsApp/Instagram (fotos, pausa, copy); pedidos solo de prueba; checklist de prueba en producción.
- Nuevo vendedor arranca en blanco (valores por defecto); copiar del actual es opcional.
- Consola del vendedor: se quitan campos que no sumaban (estilo de venta, paleta de emojis, palabras a evitar, texto de objeciones) y se reducen las técnicas a 5 énfasis opcionales; el método base del runtime ya cubre el resto.
- Conocimiento del negocio: las FAQ se organizan por tema (envíos, cambios, pagos, horarios, negocio); plantillas de políticas sugeridas; el vendedor prioriza respuestas del tema correcto sin un RAG paralelo.
- Motor de ventas: AI Core es el camino de producto por defecto (`ai_core`); se retira de la consola el selector de motor y el panel de migración progresiva (sin clientes en producción aún).
- Base de datos: historial limpio de primer deploy — una sola `0001_init` (schema + búsqueda full-text + triggers + categorías). Sin baseline/ensure; reset documentado con `DROP SCHEMA` + `migrate deploy`.
- Playground: logs de fallo con código Prisma y hint sin PII; `messageId` único por turno de prueba.
- Productos: exportar paquete ZIP (`catalog.json` + fotos) listo para reimportar; el CSV filtrado se mantiene como exportación de lista.
- Productos: editor reorganizado en jerarquía (Identidad → Fotos → Precio → Inventario/entrega → Opciones → Descripción detallada); solo campos operativos para tienda y agente; precio tachado y publicación en el panel; sin ficha estructurada (FAQs, beneficios, etc.).
- Inbox: la IA ya no se pausa al mirar el chat en vivo ni al responder o enviar una plantilla. Solo «Pausar IA» (o «Pausar la IA al derivar») detiene las respuestas automáticas; fallos de turno marcan la conversación sin atender sin apagar el agente.
- Agente vendedor: cierre del hola al pago más estable. Resuelve distritos como «San Juan de Lurigancho (Lima, Lima)» sin empatar con el distrito Lima, reconoce «quiero comprarlo» / pedido de link de pago, reanuda el checkout pendiente en vez de volver a preguntar el distrito, y no deja que el modelo invente un distrito confirmado o un link antes de crear el pedido.
- WhatsApp: credenciales propias vuelven a quedar disponibles junto a «Conectar con Meta». En desarrollo, `http://localhost` ya no bloquea el formulario; `CHANNEL_CREDENTIALS_KEY` se genera en setup local y en `deploy.sh` cuando falta en producción; la disponibilidad manual no depende de Embedded Signup ni de una inyección opcional, y se puede cambiar de modalidad mientras Meta se prepara.
- Consola: Rosaline 1.1.0 disponible para todos los rubros en la selección de plantillas; mantiene el diseño Bold Modern y se guarda como borrador mediante el flujo existente.
- Tienda: nuevo tema independiente Rosaline (Bold Modern), con el marcado y CSS originales de home-bold-modern.html aislados por tema, tipografías e iconos locales, secciones configurables e interacciones Angular de menú, búsqueda, vista rápida, galería y carrito conectadas al motor existente. Demo aislada y release sellado; distribución comercial pendiente de verificar licencia y derechos de imágenes.
- Selecta: sistema visual transversal con tokens de identidad y roles compartidos para inicio, tienda, producto, bolsa, compra y legal. Unificados tipografía/precio de tarjetas, fotografía, superficies, botones, campos y foco; composición editorial separada de componentes. Matriz y reglas de evolución documentadas para evitar estilos aislados por página.
- Vista previa de plantillas: los filtros, ordenación y paginación ahora reciben los parámetros reales de la petición; antes la demo los ignoraba aunque la URL cambiara. Incluye pruebas de categoría y orden/precio con límite de página.
- Selecta: inicio editorial con tres productos y accesos por categoría; búsqueda, filtros, orden y paginación quedan en `/tienda`. Navegación, campañas y retornos desde producto/bolsa enlazan a la tienda. `/productos` y `/catalogo` redirigen conservando parámetros; canonical de Selecta actualizado y personalización del editor conservada.
- Selecta: portada y campaña editorial de borde a borde, cabecera con contenido alineado y catálogo de hasta 1440 px. Ficha limitada a 1280 px y bolsa/pago a 1200 px; se respetan los anchos del editor y los márgenes móviles.
- Selecta: nueva composición editorial con fotografía panorámica y panel de portada superpuesto, adaptación móvil con imagen antes del texto, colección de cuatro columnas y tarjetas verticales, bloque de marca asimétrico, galería y ficha refinadas y pie en columnas. Se conservan textos/imágenes del editor y colores del negocio; anclas de colección corregidas en demos y etiquetas de sets sin cantidades vacías.
- Selecta: bolsa con cabecera editorial, acceso al catálogo, variantes separadas y subtotales por producto. Resumen de compra con costes pendientes explícitos, recomendaciones después de la selección y controles de cantidad con nombres accesibles. Los productos no disponibles bloquean la acción con un botón nativo deshabilitado.
- Checkboxes: casilla negra con check verde unificada en consola, formularios de acceso y tiendas públicas, incluyendo controles nativos que usaban el check blanco del navegador. Superficie compartida con ds-checkbox, estado parcial, disabled, error y foco visibles; comportamiento nativo, semántica de switches, radios y contraste del sistema conservados.
- Consola: una sola barra flotante general por vista. Perfil muestra Guardar/Descartar al pie únicamente al editar datos personales; cambiar contraseña conserva su acción local y su formulario independiente. Tienda concentra guardar, descartar, vista previa y publicación en la misma barra superior, priorizando los cambios pendientes. Altura uniforme para botones normales y del CTA: compacta en escritorio y 44 px en móvil/táctil. Botones y barras compartidos admiten asociación nativa a formularios externos, sin duplicar guardados ni mezclar operaciones.
- Consola: sidebar de un solo nivel organizado por Ventas, Catálogo y tienda, Conexiones y Resultados, con Inventario como acceso directo. Secciones de Vendedor IA dentro de su módulo e importación desde Productos; nombres de páginas y accesos del buscador conservados. Cabeceras al expandir, separadores horizontales al contraer, iconos alineados, hover neutro y un único módulo activo. Transiciones suaves de ancho/etiquetas, movimiento reducido y navegación móvil accesible; retirados controles, estado y estilos de los submenús.
- Landing comercial: nueva composición de marca, ejemplo interactivo de recomendación/pago/atención humana, vista de tienda y comparación de planes. Navegación móvil y preguntas accesibles, CTA con enlaces nativos, condiciones comerciales revisadas, metadatos sociales, canonical, datos estructurados, robots y sitemap. Foto de producto propia optimizada; estilos de acciones compartidos y tokens de marketing centralizados.
- WhatsApp: dos modalidades disponibles desde Integraciones y Canales: autorización con Meta y app propia del negocio. Alta manual con credenciales cifradas, validación de permisos y número, webhook específico con firma del cliente y activación confirmada; cambio de modalidad mediante desconexión, diagnóstico y recuperación de fallos sin compartir secretos de Agopify.
- WhatsApp: conexión de cada negocio mediante Meta Embedded Signup con Graph API v26.0 por defecto, selección de números autorizados, activación con PIN cuando corresponde, suscripción automática, diagnóstico, reconexión y desconexión. Credenciales cifradas, sesiones de un solo uso y gestión restringida a dueños/administradores; sin solicitar secretos de Agopify al cliente.
- Planes: corregido el fallo de renderizado cuando el plan actual llega sin precios por período; se resuelven desde el catálogo. Consumo compacto, comparación adaptable al ancho y condiciones desplegables. Variante compact reutilizable de ds-form-section con tokens compartidos.
- Planes: consumo, comparación, paquetes y condiciones con componentes del Design System, sin stylesheet local. Total a pagar visible junto al equivalente mensual, selector de período compartido y barra de actualización/renovación. Checkout abierto y período preservados; compras repetidas bloqueadas, confirmación de prueba recuperable y fallos de actualización separados del resultado del pago. Contratos de facturación, céntimos y permisos conservados.
- Perfil: datos personales, contraseña, sesiones y acceso al negocio con componentes/campos y barras del Design System, sin stylesheet local. Descarte local del nombre, validación asociada y acciones bloqueadas durante solicitudes; guardados duplicados ignorados y borradores conservados al fallar. Consulta fallida de sesiones con aviso/reintento separado del éxito de contraseña/revocación. Permisos, campos de autenticación y contratos existentes conservados.
- Ajustes: información del negocio y configuración regional con secciones/campos del Design System, resumen guardado y barra corporativa Guardar/Descartar, sin stylesheet local. Validación de nombre después de recortar espacios, controles bloqueados al guardar, cambios conservados tras error y descarte local. Moneda existente preservada aunque no esté en la lista habitual; aviso de que cambiar la moneda no convierte importes.
- Métricas: ventas, conversaciones y atención pendiente organizadas con secciones/tarjetas y controles del Design System, sin stylesheet local. Período de 7/30 días en URL y barra de actualización/atención; últimos datos conservados tras fallo y respuestas antiguas ignoradas al cambiar período. Indicadores descritos según su cálculo real, atención actual independiente del período y vacío sin ocultar pedidos pagados o respuestas del vendedor.
- Integraciones: tarjetas, filtro de categoría, ayuda y acciones con Design System; resumen de funciones activas/en pausa y filtro persistido en URL. Fallo de carga con recuperación y sin estados falsamente disponibles; errores de consulta de TikTok separados del guardado exitoso. Protección de solicitudes repetidas y revalidación tras confirmar desactivación. Sin stylesheet local ni botones anidados en enlaces; funciones y cuentas conectadas diferenciadas.
- Cobros: estado de cuenta, entorno y notificaciones separados; formulario y ayuda con componentes del Design System, sin importar estilos de Tienda. Selector de entorno conserva valores booleanos, validación junto a credenciales y bloqueo durante verificación/desconexión. Datos conservados tras fallo y secretos limpiados al guardar; estados de prueba sin prometer cobros reales. Permisos, contratos y flujos de pago conservados.
- Canales: WhatsApp e Instagram con secciones/campos/ayuda del Design System, sin estilos importados de Tienda/Cobros ni controles locales. Validación asociada, bloqueo de solicitudes repetidas y controles durante conexión, borrador conservado tras error y credenciales limpiadas al guardar. Diagnóstico de WhatsApp recuperable y estado de Instagram distingue cuenta conectada de recepción habilitada. Contratos y permisos existentes conservados.
- Editor de Tienda: estructura, lienzo e inspector de selección separados; búsqueda de secciones y tipos de bloque, biblioteca compacta, contexto de selección y ayuda de atajos. Ctrl/Cmd+S guarda el borrador; actualización de vista previa protegida frente a duplicados y recuperación sin perder contenido. Paneles accesibles en móvil. Mantiene su barra superior original, sin sticky de acciones añadido.
- Tienda web y editor: secciones/campos/checklist y acciones con Design System, guardado con barra corporativa y descarte local, bloqueo durante operaciones y errores junto a los controles. Publicación exige resolver cambios de configuración pendientes; estado distingue tienda publicada de disponibilidad pública. Editor conserva su cabecera y acciones originales, autoguardado e historial, y protege publicación/programación/restauración frente a operaciones simultáneas.
- Descuentos: estado vacío con cuatro entradas por beneficio, selector de creación mediante tarjetas de acción compartidas, encabezado único y resumen vivo de importe, código, requisitos, usos y fechas. Secciones con contexto y ayuda desplegable. Checkboxes mantienen la marca verde sobre casilla ink, sin teñir el fondo de la fila ni del panel seleccionado.
- Descuentos: secciones, campos, checkboxes y estados reutilizan el Design System, sin depender de los estilos de Tienda/Cobros. Validación junto a código, importe, límites, selección y fechas; formulario bloqueado al guardar, protección frente a solicitudes y acciones duplicadas, borrador conservado tras errores y estado real de cambios pendientes. La lista adopta la respuesta guardada sin confundir fallos de recarga con fallos de guardado; resumen al final en móvil.
- Productos: editor con checkboxes y campos del Design System en disponibilidad, publicación, inventario, sets y variantes. Acciones/importación/feedback y filtros de tipo reutilizan estilos centrales. Formulario bloqueado durante guardado/eliminación, protección durante subida de imágenes y conservación del borrador al fallar; confirmación de creación sin inferir publicación o preparación comercial.
- Inventario: panel en el buscador para ordenar por producto/SKU/disponible, elegir dirección y ocultar columnas, con preferencias en URL y restablecimiento. Conserva ediciones y permite recuperar errores en columnas ocultas. Tarjetas de resumen restauradas sobre la lista según la preferencia del usuario. Popover de configuración reutilizable con controles nativos y gestión de foco/Escape.
- Inventario: filas compactas con columnas alineadas y resumen discreto, filtros en una sola franja y paginación de 25/50/100 registros con rango, límites y estado en URL. Las ediciones se conservan entre páginas y los errores ocultos se pueden localizar. Checkbox inline y composición de filas centralizados en el sistema de diseño.
- Inventario: miniatura de la imagen principal de cada producto, también en sus variantes, con carga diferida y fallback del Design System cuando falta la foto o falla su carga. La API selecciona una sola imagen por producto dentro del ámbito del negocio.
- Inventario: controles y barra sticky del Design System, lista adaptable a móvil, resumen de stock guardado y filtros persistentes en URL con limpieza individual. Cantidades inválidas señaladas sin conversión silenciosa; bloqueo de edición y guardados duplicados durante el envío, conservación de cambios tras errores y aviso de cambios ocultos por filtros. Retirados estilos locales de controles y dependencia visual de la página Tienda.
- Design System de consola: matriz de componentes y tokens documentada; checkboxes nativos con tratamiento de marca, secciones reutilizables, FAQs accesibles y CTA sticky compartido con estado/contexto, acciones secundarias y botón principal verde. Migración de diez barras existentes y del guardado de Vendedor IA/Envíos; Envíos reutiliza componentes y campos centrales. Prompt UX/UI consolidado con sección 75 y referencia permanente en AGENTS.md.
- Envíos: formulario ampliado con resumen de opciones guardadas, estado de cambios pendientes, carga con estructura y reintento. Validación junto a importes y distrito, controles bloqueados durante el guardado y protección frente a solicitudes duplicadas; estilos y controles con tokens del diseño.
- Pedidos: estados de pago visibles en tarjetas móviles y tablero, filtros que se quitan individualmente y tablero apilado en móvil. Acciones de diálogos adaptadas a pantallas pequeñas, estilos con tokens semánticos y etiqueta de proveedor sin inferir conexión desde el modo de prueba.
- Mensajes: chat más amplio, estados explícitos de IA activa y atención manual, recuperación de filtros sin cerrar la conversación y autoría del equipo en respuestas manuales. El compositor explica la pausa de IA, bloquea respuestas vacías y ofrece plantillas desplegables cuando la ventana de 24 horas está cerrada; historial y acciones adaptados a móvil y horizontal.
- Vendedor IA: formularios con más espacio y resumen compacto de configuración/saludo al costado (al final en móvil), títulos por sección, estado activo basado en la configuración guardada y errores de nombre junto al campo. La prueba distingue su contexto, ofrece reintento al fallar la apertura y conserva el editor de mensajes accesible en móvil; las consultas muestran etiquetas comprensibles.
- Inicio de consola: cabecera compacta, siguiente paso destacado y checklist legible con estados de pendiente/completado, acciones adaptadas a móvil y carga con estructura de página. El puntaje del vendedor utiliza el máximo real de la API.
- Consola: sidebar colapsado más estrecho, con controles centrados y búsqueda sin marco. El control usa los iconos Lucide PanelLeft para contraer y PanelRight para expandir.
- Console product editor and order detail: live product summary with actionable readiness checks, inline required-field errors and focus on the next missing value. Orders have a wider structured detail with persistent actions, loading/retry states and protection against stale detail responses. New orders show the product subtotal and reject invalid quantities. Removing a redundant dialog click handler restores submission from the actual create button; validation alerts clear when corrected.
- Console catalog and orders: visible operational summaries, stock-aware availability and sold-out quick view, removable catalog filters, list-shaped loading, distinct no-results recovery, and a unified list toolbar. Orders open as a readable list with mobile cards, URL-persisted search/status/view and debounced search; cancelled orders remain visible in the board. The detail offers payment-link actions only for draft or pending-payment orders.
- Seguridad del equipo: cada petición autenticada verifica la membresía y el rol vigentes; eliminar un miembro o reducir sus permisos deja de depender de la caducidad del token de acceso.
- Dependencias: parches de seguridad para Fastify, proxy-addr y js-yaml, conservando NestJS 11; CI instala el archivo de bloqueo y ejecuta también las pruebas unitarias de API.
- Tienda: «Comprar ahora» agrega la selección al carrito existente y espera su persistencia antes de abrir el checkout, conservando productos y variantes anteriores. Regresiones del carrito ejecutadas también en CI.
- Tienda web: la gestión del tema ahora reúne una vista previa accesible, ficha de versión y compatibilidad, estado del borrador, recuperación ante incompatibilidades, actualizaciones y opciones progresivas de capacidades y muestras. La selección y publicación continúan usando los contratos de temas existentes.
- Console UX/UI: semantic Tailwind utilities in the Angular web build, dark collapsible navigation around a rounded light workspace, a centered illustrated home and compact product rows. Desktop navigation uses 30 px rows with 16 px icons; touch navigation keeps 44 px targets, and the collapsed logo reveals its expand control on hover or keyboard focus without another row. The global sidebar now uses a compact 200 px column with deliberate 8 px group separation, while store/settings retain a 224 px contextual sidebar for long labels. Ajustes is limited to business administration and team; Envíos, Cobros, Canales and Integraciones remain direct operational destinations, and the plan CTA appears only on Inicio. Product editing uses a continuous main/aside form with sticky save actions and optional detail disclosures, preserving variants, sets and publication contracts. Descuentos sustituye la etiqueta de Cupones y permite reglas de producto, pedido, envío y compra X/obtén Y mediante código o aplicación automática. Sus selectores se mantienen dentro del viewport y Descuentos, Inventario, Ajustes, Envíos, Dominio, Medición, Cobros, WhatsApp e Instagram comparten acciones de guardado persistentes. Las tarjetas de inicio animan sus capas decorativas de forma sutil al hover o foco, respetando la preferencia de reducir movimiento. La migración aditiva `20261006201508_automatic_discounts` y la cotización del servidor mantienen la validación de uso, elegibilidad y prioridad del código sin mostrar el identificador interno de promociones automáticas al comprador. Shared native-modal keyboard behavior, responsive inbox master/detail, recoverable failures and truthful onboarding readiness; plan/payment controls reflect existing manager permissions. Includes regression coverage and a 29-route responsive audit with explicit functional coverage limits in `docs/reviews/CONSOLE-UX-AUDIT.md`.
- Store theme ecosystem v1: shared declarative manifests and sealed releases for Clásica, Selecta and Impulso; explicit renderer/editor/storefront/content compatibility and capabilities; selection, preset import and updates prepared as drafts, with transactional publication, revision conflicts, theme-aware snapshots and recovery presentation. Existing stores remain pinned to 1.0.0; opt-in 1.1.0 adds semantic colors, favicon, typography/container/spacing settings, navigation, footer and social links. Merchant content, branding and commerce records survive updates and theme switches. Includes starter/validator, lifecycle regressions, CI coverage and developer documentation in `docs/themes/THEMES.md`; acceptance results and known limits in `docs/THEMES-REPORT.md`.
- Catalog and checkout: hierarchical category schemas with inherited attributes, up to five variant axes and 500 generated combinations, preserved variant IDs, independent stock/SKU/image/price overrides and inherited prices. Product editing correctly restores set selectors. Buy now keeps the saved cart intact; paid cart orders consume only their captured quantities once. Store availability distinguishes publication from plan/integration pauses. Additive migration `20261005050000_catalog_classification_variants`; PostgreSQL acceptance checks and production incident diagnosis remain pending. See `docs/reviews/CATALOG-COMMERCE-AUDIT.md`.
- AI Sales Engine: durable WhatsApp/Instagram inbox, tenant-scoped idempotency, debounce, Redis leases fenced by PostgreSQL, structured sales state and summaries, explicit customer memory, bounded read-only function calling, semantic catalog/FAQ retrieval hydrated from PostgreSQL, transactional search outbox, response validation and privacy-safe turn traces. Interrupted commerce and uncertain sends pause for operator review; playground remains isolated and legacy mode stays available.
- TikTok LIVE · AI Seller: tenant activation, official Login Kit OAuth with encrypted refresh credentials, signed/idempotent deauthorization webhook, explicit capability restrictions, manual LIVE campaigns and liquidation offers, deterministic purchase intent, existing seller clarification, current product, atomic stock reservations, shared checkout/payment settlement and authenticated SSE operations/analytics panel. Additive migration `20261005020000_tiktok_live`; official LIVE comments/replies remain unsupported. See `docs/operations/TIKTOK-LIVE.md`.
- Conversion engines: opt-in email/WhatsApp cart recovery with expiring tenant-bound links, activity postponement, durable PostgreSQL outbox and BullMQ/Redis delivery; current-catalog cross-sell/upsell from real purchases and consented browsing, optional Qdrant affinity indexing, shared buyer widgets and a configuration/operation panel in Tienda web. Additive migration `20261005010000_conversion_engines`; deploy Redis, configure a separate verified recovery sender and an approved WhatsApp marketing template before activation. See `docs/commerce/CONVERSION.md`.

### UI refinements

- Selecta uses a compact desktop filter row, a single source of section spacing, a branded closing catalog card and an aligned checkout assurance block. Footer identity remains visible during checkout and at every breakpoint.

### Added

- Store template selection shows screenshots of Classic, Selecta and Impulso and opens their original designs in independent, responsive demos with bundled example photos/catalogs. Merchants can browse home, catalog, product, cart and a disabled checkout before selecting a template; demos do not read tenant products, create orders, collect payment data or replace merchant content. Preview links use the platform host even for stores with custom domains.
- Impulso (`stride`), an editable fashion and footwear storefront template: bold editorial hero, four-product selection, real catalog categories, available-product campaign, collection panels, merchant-supplied testimonials and factual purchase reassurance. Includes responsive styling throughout the existing product/cart/checkout/receipt journey, a recoverable featured-loading error, and console selection for the `moda` industry. A bounded product read shows real remaining units only when five or fewer are available. Discounts, payment methods and delivery copy use store/catalog settings; no fabricated scarcity, reviews or countdowns.
- Catalog facts and bounded AI retrieval: physical, digital and service forms include use cases, exclusions, compatibility, returns and digital license/access conditions, with type-specific completeness. Tenant-scoped PostgreSQL GIN search covers the full catalog and loads 12 candidates instead of a catalog window; the model receives up to 3 bounded product records and bounded history, with token usage in the trace. Public search is paginated, and Selecta resolves products beyond its 48-item featured collection. Digital fulfillment is snapshotted on order lines and delivered only after payment, preserving purchased access across product edits/deletion. Services request coordination without promising a booked slot. Local 10,000-product query-plan evidence and limitations: `docs/commerce/catalogo-ia.md`.
- Platform legal documents for Agopify (owner MARRSO S.A.C.), prerendered in the console app: Centro legal (`/legal`), Términos y Condiciones, Planes, Pagos y Reembolsos, Política de Privacidad, Política de Cookies, Acuerdo de Tratamiento de Datos (Agopify as processor of each business's buyer data) and Política de Uso Aceptable, with summary, numbered sections, table of contents and print to PDF. Owner data and the ReclamoFácil complaints book link live in `features/legal/legal-identity.ts`. The marketing footer links Términos, Privacidad, Cookies and Centro legal next to a "Libro de Reclamaciones" button and ends with "© year Agopify · Hecho en Perú"; the owner, RUC and address appear only inside the legal documents. The sign-in screens, the plan payment and Ayuda link to them too. Store footers (Classic and Selecta) no longer show the business name, RUC and address either, only "© year store name"; buyers find the seller identity in the store's Centro legal and terms. Signup and team invites now require an unticked consent checkbox (`acceptTerms`, rejected with 400 when missing) and store the accepted version and date on the user (`User.termsVersion` / `termsAcceptedAt`, migration `user_terms_acceptance`, additive; version in `auth/legal-terms.ts`)
- Payment link as a WhatsApp button. When the sales agent creates an order (flow B), the reply goes out as an interactive `cta_url` message: the order summary (with a bold "Resumen de tu pedido" heading and total) and the business confirmation message above a "Pagar pedido" button, with "Pedido <code>" in the footer, instead of a raw URL in the text. The URL never appears in the reply (the agent is told not to write it and it is removed if it does); Instagram, replies over Meta's 1 024-character limit or a rejected interactive message fall back to the text with the URL at the end. Mensajes shows the "Pagar pedido" button under the agent message and the playground previews it. Product photos now carry a caption with the name in bold, the price ("Desde" when variants cost differently) and "Disponible" or "Últimas N unidades" instead of the internal stock label
- Handoff alerts. When the sales agent hands a WhatsApp or Instagram conversation to a person, every member of the business team gets an email ("Un cliente quiere hablar con una persona") with a button to that conversation in Mensajes and whether the agent was paused. It is sent once per handoff (when the conversation becomes unattended), never includes the buyer's name, phone or messages, is not awaited by the channel webhook and follows `EMAIL_MODE` (nothing is sent in preview)
- Stores can be published without RUC. In Tienda web → Datos legales the merchant picks "Tengo RUC" (business name, RUC and fiscal address, as before) or "Aún no tengo RUC" (`Storefront.sellerType = INDIVIDUAL`): full name, DNI, a notification address and "district, province". The DNI and the notification address are never sent to the store or emails (`storefront/seller-identity.ts`); buyers see the name and the district in the footer, legal pages and order emails. The terms say the seller is a natural person without RUC and does not issue electronic receipts, and the privacy policy drops receipts and SUNAT. The publish checklist validates the identity by seller type. Existing stores stay as "Tengo RUC" (migration `storefront_seller_type`, additive)
- Mi perfil (`/app/profile`, `GET/PATCH /account/me`, `POST /account/password`, `POST /account/sessions/revoke-others`): every console user can see their name, email, role, business and member-since date, edit their name, change their password (current password required, rate limited to 5 per minute, with a strength guide in the form) and close the session on their other devices. Changing the password keeps this device signed in and ends every other business session; access tokens already issued expire within 15 minutes. The email is read-only. The sidebar footer now shows the user's avatar with initials, name and email linking to the profile, and "Mi perfil" is in the Ctrl+K palette. Logging out now also revokes the device's refresh token on the API (`POST /auth/logout`, rate limited) instead of only clearing the browser
- Services in the catalog (first stage, no schedule). A catalog item can be a "Servicio" (`Product.kind`, with an optional approximate duration and where it is done: "En el local", "A domicilio" or "En línea"). Services have no stock (always unlimited, variants included), are never shipped, cannot be a set or a set piece and are left out of Inventario. In the store they show their duration and place and are booked with "Reservar". A cart with only services skips delivery and shipping and asks for an optional preferred date (`Order.serviceNote`, up to 300 characters), which is shown in the order page, the confirmation email and Pedidos and is never a confirmed booking. Mixed carts still need a delivery, free-shipping coupons do not apply to services-only carts, and services-only orders cannot be marked as shipped: in Pedidos they go from "Marcar agendado" to "Marcar realizado". The sales agent presents services as such (no stock words, no delivery question) and never confirms a day or time; after the payment link it says the schedule is agreed afterwards. Catalog import does not read the item kind yet
- Store editor "Crear mi página con IA" (`POST /store/editor/ai/page`). From a short description of the business, it rewrites the texts of the built-in home sections and adds 2 to 4 distinct library blocks below the product grid, replacing the blocks the merchant had added (with a confirmation when there are any). It is applied to the draft as one undo step, and photos and section visibility are kept. It never writes the how-to-buy steps, which depend on the checkout settings, customer reviews, the gallery or the WhatsApp block. The same writing rules as the other assistants apply (no invented prices, promotions or reviews), and it uses one editor text of the plan
- Store editor "Crear con IA" on image fields (`POST /store/editor/ai/image`). It creates an ambiance photo for the cover, banner or "Imagen con texto" with `OPENAI_IMAGE_MODEL` (default `gpt-image-1-mini`, medium quality, landscape; portrait for the Selecta cover). The prompt forbids products, packaging, text, logos and recognizable faces; the merchant can only steer the scene, mood or colors. The gallery is excluded because it is meant for real photos of products, place or team. The photo is stored like an upload of the business (WebP, S3 or local) and applied as one undo step. Each photo uses one "imagen con IA" of the plan, a monthly cap separate from texts and agent replies, and the route is rate-limited to 5 per minute
- Store editor design options and two new library blocks. "Texto destacado", "Beneficios" and "Opiniones de clientes" take a background ("Sin fondo", "Suave", "Color de tu marca"). "Imagen con texto" can put the photo on the left or the right. Options are a new `choice` field kind in the editor contract, validated against their option list on the server. New blocks: "Llamado a la acción" (message plus a button to the products, brand background by default) and, in Classic, "Preguntas frecuentes", which shows the merchant's custom questions or answers built from the store settings (payments, delivery, pickup, returns). Those default answers now live in the shared `core/store-faq.ts` and are no longer Selecta-only
- Visual store editor (`/app/store/editor`, `GET /store/editor`, `PUT /store/editor/draft`, `POST /store/editor/publish|discard`): a full-screen workspace (outside the console sidebar) where the real store fills the screen (desktop or mobile width) and the merchant clicks any text to edit it in place, or an image to replace it (uploaded through the media service). A collapsible side panel lists the template sections as an accordion with the same fields, a "Texto sugerido" restore, and the Selecta FAQ editor. Changes autosave as a draft that only the merchant sees (preview token) until "Publicar cambios"; "Descartar" returns to the published version, and there is undo/redo. Works for Classic and Selecta; texts are kept when switching templates. Content is stored per section in `Storefront.templateContent` (published) and `templateDraft` (draft), sanitized on the server with per-field length limits and only the tenant's own uploads accepted as images. It replaces the old texts form in Tienda web, which now links to "Editar diseño". The store only allows being framed by the console origin (`STORE_EDITOR_ORIGIN`) and the console CSP allows the store subdomains in `frame-src`
- Store editor sections: the merchant can reorder the home sections (drag the handle or use the up/down arrows), hide the optional ones without losing their texts, and add sections from a per-template library ("Imagen con texto", "Texto destacado"; up to 8, repeatable and removable, with undo). The order is stored per template in `templateContent.layouts`; the default order is not saved, so stores without changes follow future template updates, and the server rejects unknown, duplicated or non-hideable entries and drops the texts of removed sections. The footer stays fixed and only its texts are editable
- Store editor "Estilo" tab: logo upload, main color (and accent color in Classic), font (Moderna, Editorial or Sencilla, with no extra downloads) and button corners (Classic), previewed live and published with the rest of the draft. Stored in `templateContent.theme`; a missing option keeps the template look (Classic follows the store colors and logo, Selecta its own palette and monogram). Logo and colors leave the Tienda web form, which now points to the editor, and the logo checklist step counts a logo chosen in the editor. The panel now opens the library and new sections in view
- Store editor library: new "Beneficios" (three reasons to buy), "Opiniones de clientes" (up to three quotes), "Botón de WhatsApp" (call to action to the sales WhatsApp; hidden in the store when no number is set) and "Galería de fotos" (three images) sections, available in every template and styled with the store theme
- Store editor beyond the home: "Anuncio superior" (top bar on every page; Selecta keeps its free shipping line until the merchant writes one, Classic shows it only when set, empty hides it) and "Página de producto" (WhatsApp button text and an optional purchase note next to the buy button, for delivery times or guarantees). Opening the product section shows one of the store products in the preview, and any home section brings the preview back to the home. Empty editable texts show a hint only inside the editor
- Store editor "Versiones" tab: the merchant can schedule the publication of the pending changes (5 minutes to 90 days ahead; later edits are included, discarding or undoing every change cancels it) and restore any of the last 20 published designs into the draft to review it before publishing. Every publish keeps the replaced design (the first one is the template before any edit) in the new `StorefrontVersion` table; an API sweep publishes due drafts every minute and claims the row so a manual and a scheduled publish never apply twice
- Store editor "Escribir con IA" (`POST /store/editor/ai/text`): every text field of the editor gets a writing assistant that proposes up to three texts ("Escribir", "Más corto", "Más vendedor", "Más cercano") or corrects spelling ("Corregir"), with an optional "qué quieres destacar" hint; the merchant picks one and it lands in the draft as one undo step. It only uses the store name, tagline, industry, published product names and categories and the other texts of the section; it never adds prices, discounts or amounts the merchant did not write (the server drops them) and only accepts text fields of the store template. It is a separate writing runtime, not the sales agent; each request uses one editor text of the plan, stops when the month is used, is rate limited, and the button is hidden when OpenAI is not configured
- Store editor "Crear con IA" (`POST /store/editor/ai/section`): in the section library the merchant describes the section in their words ("por qué comprar en mi tienda") and the assistant picks the library block that fits and writes all its texts, which are added below the selected section as one undo step (images keep the block defaults). Same data, rules and plan quota as "Escribir con IA"; it never writes "Opiniones de clientes" (invented reviews), nor promises guarantees or results, and fields with invented figures keep the block default
- Store editor AI has its own monthly caps per plan, apart from the sales agent replies: texts and sections (trial 100, Crece 300, Escala 1 000, Lidera 3 000) and images (10, 30, 100, 150); Inicia has no web store and no editor AI, the custom plan has no fixed cap, and chat packs only add agent replies. Counted in `AiUsageMonth.editorTexts` / `editorImages` and shown in Planes → "Tu uso"
- Web store as an add-on (`store` integration): the sales agent is the core product and the store is turned on from Integraciones only by businesses that need it. Included from Crece up and in the trial; Inicia and expired plans do not include it, so the store goes offline and the console shows "disponible desde el plan Crece" with a link to Planes. While it is off the store answers 404 on its subdomain and custom domain (catalog, product pages, sitemap and checkout included), store settings cannot be saved, published or previewed (`403`; unpublishing still works), the console hides Tienda web, Cupones, the "Visible en tienda" switch and the "En tienda web" badge. The sales agent keeps selling in chat exactly the same (catalog search, photos, prices, stock, orders and Mercado Pago payment links do not depend on the store); it only stops adding store links. Each add-on keeps its own switch and settings: custom domain and Meta Pixel/GA4 run on the store, so they need it on first (`requires` in `GET /integrations`) and while the store is off they are paused (`enabled: true`, new `active: false`; "En pausa" in the console) and resume by themselves with their domain and IDs when the store is turned back on. Instagram and Team never depend on it. Catalog, orders, coupons and store settings are kept, so turning it back on restores the store as it was. New businesses start with it off
- Payment confirmation to the buyer: when an order linked to a chat is paid (Mercado Pago webhook or marked paid in Pedidos), the buyer gets "¡Recibimos tu pago…! Tu pedido … quedó confirmado" on the same WhatsApp or Instagram chat, exactly once per order and only inside Meta's 24-hour window; it shows in Mensajes as a seller message. Sending goes through the new shared `ChannelMessengerService`
- Buyer return page after paying a chat order: Mercado Pago now returns to `/payment/success|pending|failure` (public, prerendered, `noindex`) instead of the console login, with a short status message and the hint to go back to the conversation. The page shows no order or business data taken from the URL
- Envíos (`/app/shipping`, `GET/PATCH /shipping`, `GET /shipping/ubigeos`): delivery modes, courier rates by distance, free shipping and pickup are business settings, available on every plan with or without the web store. The sales agent uses them before the payment link: it asks the buyer's district (offering pickup when available; same-name districts are disambiguated by province), quotes the cheapest configured courier with the free shipping threshold applied, and creates the order with `shippingCents` and the same delivery record as web orders, so the Mercado Pago link charges products plus shipping and the reply shows the breakdown. A message with a street number is kept as the delivery address; otherwise the buyer is asked for it after paying. With no delivery mode configured, no shipping is charged and the agent says delivery is coordinated in the chat. The playground and Mensajes show the new "Envío" step
- Catalog import from the console (Productos → Importar catálogo, `/app/products/import`, owner or admin): drop the package folder (`catalog.json` plus `images/`) and review what will happen before anything is saved: new and existing products, sets, what goes live on the web store, photos still to upload, plan quota and row-level errors or warnings (`POST /catalog/import/preview`). Importing uploads only missing photos through the normal media pipeline (WebP, S3 + CloudFront; `POST /catalog/import/media`) and writes products, photos and set pieces in one transaction (`POST /catalog/import`), so a failed import changes nothing. Re-importing updates texts and photos, skips photos already uploaded (matched by SHA-256, new `ProductMedia.sourceHash`) and keeps the price, stock and publication set in the console unless the merchant opts in to overwrite prices or stock. Optional "full catalog" mode unpublishes store products missing from the file or inactive in it (nothing is deleted), and an optional `store` block in the package applies template, free shipping, shipping origin, courier rates and store images without replacing what is already set. The Selecta seed data carries its store settings in that block, and the seed script stays a development tool
- Platform operators for Agopify staff, the base for the future global operations console: `SUPERADMIN` and `ADMIN` live in `User.platformRole`, separate from business memberships (a business `ADMIN` gets no platform access). They are granted, changed or revoked only with the `create-admin` CLI (`npm run create-admin -w @agopify/api`): the password never goes in argv, operator passwords need 12+ characters with letters and digits, the last `SUPERADMIN` cannot be demoted, password changes end every session and role changes end the platform sessions. Platform sessions are separate from business ones (`POST /platform/auth/login` with rate limit and Turnstile action `platform-login`, `POST /platform/auth/refresh`, `GET /platform/me`; 10-minute access tokens with their own audience and 12-hour refresh tokens): neither token nor refresh token works on the other side, and the role is read from the database on every request, so revoking it cuts access at once. Routes require permissions, not roles (`@PlatformPermissions('tenants.read')`): `SUPERADMIN` holds all of them; `ADMIN` reads businesses, billing (flow A), metrics and audit, suspends stores and opens support assists, but cannot change plans, manage operators or platform credentials, or delete businesses. Login and `GET /platform/me` return the operator's permissions so the console shows only allowed actions; a future role is one enum value plus one entry in `ROLE_PERMISSIONS`. Grants, role changes, revocations, password resets and platform logins are recorded in `PlatformAuditLog`. Migration `0017_platform_operators`
- Sales agent sells with an expert method in every chat: connect, understand the need with one question at a time, recommend 1 to 3 catalog options with a reason, handle objections with catalog and FAQ facts, close on buying signals with one concrete next step and offer at most one complement after the yes. Ethical sales psychology is built in (no fake urgency, invented scarcity or testimonials, no pressure after a "no"); "quedan pocas unidades" is only said when stock is 5 or less
- 13 switchable sales techniques grouped by stage (discover, persuade, close), an objections playbook written by the merchant and four starting profiles (consultive advisor, friendly expert, premium specialist, quick close) that set tone, style and techniques in one click. Existing agents start with discovery, benefits, objections, alternative close and cross-sell on
- Advanced prompt mode per agent: guided (compiled from the form) or a full custom prompt up to 12 000 characters, with "start from the guided prompt" and a read-only view of the final instructions (`GET /agents/:id/prompt`). Hard limits, WhatsApp formatting and catalog, stock and payment-link truth always apply on top of a custom prompt
- Several sales agents per business (up to 10): create from scratch or copying the current one, switch, delete (not the primary), and assign the channels each one answers (`GET/POST /agents`, `GET/PATCH/DELETE /agents/:id`, `PUT /agents/:id/channels`). Channels without an agent are answered by the primary agent; the playground tests the selected agent.
- Integraciones turns plan features on and off; each one shows its page in the console sidebar only while it is on and included in the plan (`GET /integrations`, `POST /integrations/:key/enable|disable`, owner or admin). Pages explain how to turn it on, or which plan includes it, when it is off.
- Custom domain (Crece and up): the merchant sets `www.sumarca.pe`, gets the CNAME (and TXT when needed) to create and checks it (`GET/PUT/DELETE /integrations/custom-domain`, `POST /integrations/custom-domain/verify`). Certificates are issued by Cloudflare for SaaS (`CLOUDFLARE_SAAS_ZONE_ID`, `CLOUDFLARE_SAAS_API_TOKEN`, `CUSTOM_DOMAIN_CNAME_TARGET`); outside production domains activate without it. Once active the store answers on the domain, its subdomain redirects there (302), and the agent links, store URL and Turnstile hostname check use it. nginx gets a default server for verified store domains
- Meta Pixel and GA4 in the store (Escala and up, `PUT /integrations/tracking`): nothing loads until the buyer accepts the new cookie banner (accept and reject with the same weight, decision can be changed from the legal pages); events page view, view item, add to cart, begin checkout and purchase (once per order, only when paid). The cookie policy lists `_ga` and `_fbp` only for stores that use them, and the CSP allows the Google and Meta hosts
- Instagram Direct (every plan): connect a professional account with its token (`GET /channels/instagram`, `POST /channels/instagram/connect`), signed webhook `GET/POST /webhooks/meta/instagram` (`INSTAGRAM_APP_SECRET`, falls back to `META_APP_SECRET`); the same sales agent answers DMs (text, replies split at 1 000 characters) and operator replies from Mensajes go back to Instagram. An account can only be connected to one business
- Team (Crece and up): invite people as admin or advisor with a single-use link valid for 7 days (only its hash is stored), change roles, remove members and cancel invitations (`/team`, public `GET/POST /team/invites/accept/:token` with rate limit and Turnstile); members plus pending invitations count against the plan's users. Console page `/invite/:token` creates the account and signs in
- Prepay and chat packs on the Plans page: pay 1, 3, 6 or 12 months at once with 0 / 5 / 10 / 17 % off (one payment, the days are added at the end of the current period), and buy 100, 500 or 1 000 extra chats for the current month (S/ 15, S/ 65, S/ 125; paid plans only)

### Changed

- Classic, Selecta and Stride share a complete catalog with hierarchical category paths, merchant-defined variant/specification/benefit facets, brand and price filters, URL persistence, mobile filter drawer and paginated server results. Catalog cards support secondary images, factual low-stock/benefit labels, quick variant selection, cart actions and direct checkout; price filtering and sorting use the displayed minimum variant price.
- Sales agent treats a bare greeting as a new greeting without repeating earlier product recommendations or clearing conversation history. Internal journey instructions are no longer copied into fallback replies, and AI replies that copy a journey instruction are rejected. Product photos require an explicit buyer request in both AI and fallback replies, including repeated photo requests; refusals do not send photos.
- Shared branded desktop dropdowns retain native mobile controls, Angular form binding, keyboard selection and dynamic/disabled options. Selecta preserves numbered checkout sections on one page, aligns the form reading edge, keeps mobile recommendation photos, combines explicit legal/shipping consent and corrects FAQ, filter, quantity/action and cart-action spacing.
- Classic storefront now follows a complete purchase funnel with product discovery, factual trust cues, buying guidance, FAQ and a closing catalog action. Both store templates share readable typography/spacing tokens, production Spanish actions and accurate order-status messages; empty testimonial sections are omitted from published pages.
- Classic and Selecta now collect contact, delivery, consent and card/Yape payment on a single checkout page. The shared payment engine preserves reservation/payment guards, requires explicit reconfirmation when the server changes the amount, shows the authoritative breakdown and allows cancelling an unpaid reservation to edit data. Receipts remain available after purchase and through existing order links.
- Responsive acceptance covers the public app, console and both storefronts. Mobile console subnavigation and editor device controls remain reachable; constrained grids, inventory search/touch controls, keyboard-accessible table scrolling, channel forms, coupons and Selecta legal cards fit narrow screens. The UI skill now includes reusable commerce-conversion and whole-app responsive audit references.
- The sales agent now reads the whole product sheet: the long description (trimmed), the product line and the store's offer price (only when it is above the current price, stated as published), and its catalog search also matches brand, line, long description and the published details (benefits, usage, notes), so "algo para piel seca" finds the product whose benefits say so
- Home page is now a full sales landing: section anchors in the header, "Cómo funciona" in four steps, eight feature cards, channels and payments (WhatsApp, Instagram, Mercado Pago with card and Yape, own domain), plan cards for Inicia, Crece, Escala and Lidera mirroring `plan-catalog.ts`, an FAQ with native accordions, a closing call to action and a footer. Sections live in `marketing-features` and `marketing-pricing` components to stay within the style budget
- Home page hero redesigned: two columns with honest proof points (real catalog prices and stock, agent pauses when the operator replies, 14-day trial), channel chips (WhatsApp, Instagram, web store) and an animated phone mockup of a full sale from greeting to confirmed Mercado Pago payment; colors only through `--ds-*` tokens and motion respects `prefers-reduced-motion`
- The 14-day trial is Crece as it is except where each use has a cost: 100 products (was 20), 5 active coupons (was 3), 2 users and no "Hecho con Agopify" badge, with 100 new chats, 100 AI texts and 10 AI images. Plans copy no longer contradicts itself: the Crece card shows "En prueba" during the trial and its note lists only what differs, the product quota reads "productos en tu catálogo" (it counts every product, published or not) in the cards, Tu uso and the limit error, and the expired-plan banner says the web store goes offline instead of claiming it keeps working
- Plans and the home page put the store AI editor up front: Crece, Escala and Lidera list the web store and "Diseña tu tienda con IA" before chat volume, Crece's description mentions designing the store with AI, and the home page mentions Instagram (no longer "muy pronto") and the AI-designed store. Lidera's monthly AI images go from 300 to 150 (rarely used, the most expensive editor cap); prices are unchanged
- Faster first load: the console's initial bundle drops from 605 kB to 365 kB and the store's from 433 kB to 367 kB. `ds-icon` renders the SVG nodes of the Lucide icons in use (`packages/ui/src/icon/ds-icons.ts`, generated with `npm run icons:sync`) instead of one compiled Lucide component per icon, and the Selecta template's CSS is a separate `selecta.css` that only Selecta stores download. The store server revalidates static files without a content hash in their name (`no-cache`) and keeps a one-year cache for hashed ones
- Plans and chat packs are paid inside the console instead of redirecting to Mercado Pago: Planes opens an inline checkout with Mercado Pago's Card Payment Brick and Yape, and the API charges it with the Orders API on Agopify's account (`POST /billing/checkout` now returns the pending payment with amount and public key; new `POST /billing/payments/:id/pay` and `GET /billing/payments/:id`; `POST /billing/checkout/confirm` removed). Each pending payment is one charge attempt with its own idempotency key, so retries and double clicks never charge twice; a declined card or Yape shows the reason and opens a fresh attempt in place. The plan webhook now handles `type=order` (signed, read back from Mercado Pago, amount checked, applied once) and still accepts `type=payment` for older Checkout Pro payments. New `PLATFORM_MERCADOPAGO_PUBLIC_KEY` (required with the token and webhook secret; the deploy fails without it) and the console CSP allows the Mercado Pago SDK. Deploy: set the public key and change the platform webhook event to Order (Mercado Pago). Store web checkout was already in place; payment links sent by the agent in chat keep opening Mercado Pago
- Shipping settings moved out of Tienda web: `PATCH /store` no longer accepts `deliveryEnabled`, `freeShippingFromCents`, `pickupEnabled`, `pickupAddress`, `shippingOriginUbigeo` or `carrierRates` (use `PATCH /shipping`), `GET /store/ubigeos` became `GET /shipping/ubigeos`, and the store page links to Envíos. Stored values are unchanged
- Console confirmations (deactivate integrations, disconnect Mercado Pago or Instagram, remove domain, delete products, coupons or sellers, remove team members, cancel invites, discard unsaved changes, replace the custom prompt) open a design-system modal (`ds-confirm-dialog` + `DsConfirmService` in `packages/ui`) instead of the browser's native `confirm()`: specific title, consequence, action-named buttons, red button for destructive actions, focus starts on Cancelar, closes with Escape or backdrop click. `ds-button` gains a `danger` variant and a visible focus ring
- AWS infrastructure moves from the CloudFormation template (`infra/aws/media-cdn.yaml`, removed) to Terraform in `infra/terraform/`: the same private media bucket, CloudFront with Origin Access Control and least-privilege API user, plus everything that was manual before: the SES domain identity with Easy DKIM, custom MAIL FROM, configuration set (TLS required, reputation metrics), bounce/complaint/reject alerts by SNS, account suppression list and reputation alarms, and the DNS records in Cloudflare (ACM validation, media CNAME, DKIM, MAIL FROM; DMARC optional so an existing record is never duplicated). One workspace per environment with state in S3 (`bootstrap/`). Deploy: requires 64-bit Terraform, `CLOUDFLARE_API_TOKEN` with DNS edit on the zone, then `terraform output -raw server_env` gives the API variables; SES production access and the API access key stay manual. Step-by-step operator guide (requirements, first deploy, day-to-day, upgrades, rollback, troubleshooting, imports) in `docs/operations/TERRAFORM.md`
- Plan lineup (flow A) renamed in growing order and resized to cost: Inicia S/ 29 (sales agent only: 50 chats, 25 products, 1 user, no web store or coupons), Crece S/ 79 (400 chats, web store, 100 products, 5 coupons, 2 users, custom domain, team), Escala S/ 199 (1 200 chats, 300 products, 20 coupons, 5 users, + pixel and Analytics), Lidera S/ 549 (4 000 chats, 1 000 products, unlimited coupons, 15 users) and A medida. Every plan caps AI replies at 15 per included chat; past the cap the agent keeps answering with catalog-based replies without OpenAI. The trial now lasts 14 days (was 30; database default for new businesses) and runs on Crece with 100 chats, 1 500 AI replies, 20 products, 3 coupons and 2 users. The console offers a free setup session over Zoom (Calendly link in `environment*.ts`): a card in Empezar until the business is ready to sell, and a banner with the days left during the trial. Tiers are renamed to `START`, `GROW`, `SCALE`, `LEAD`
- Database migrations squashed into a single `0001_init` generated from the schema (there were no businesses in production yet), including the later store, editor, versions, editor AI quota and services changes; their backfills only applied to existing stores and were dropped. That historical release required existing databases to be reset or baselined before deployment.
- Seller page split into six sections with their own URL (`/app/seller/profile|personality|sales|knowledge|rules|advanced`) and an agent switcher; the test chat is its own component
- Console sidebar reorganized by job: Empezar; Ventas (Vendedor IA with its sections as a collapsible submenu, Mensajes, Pedidos); Catálogo (Productos, Inventario, Cupones, Tienda web); Conexiones (Canales, Cobros, Integraciones); Resultados (Métricas); and Planes, Ajustes, Ayuda in the footer. The command palette also jumps to each seller section
- Plans page rewritten for clarity: quotas are called "chats nuevos" (a person writing for the first time; returning buyers do not count again), each plan has a one-line audience, the same item order and an action button with the plan name; features shared by every plan and the payment, WhatsApp cost and no-commission notes are listed once under the plans. Limit messages in the API and the console banner use the same wording and say what keeps working
- Plan lineup (flow A): three plans bought online plus a quoted one. Starter S/ 69 (300 conversations / month, 100 products, 3 active coupons, store with the Agopify badge), Pro S/ 179 (1 200 conversations, 500 products, 20 active coupons, no badge), Business S/ 449 (4 000 conversations, 2 000 products, unlimited coupons, no badge, priority support) and A medida (quoted, granted by the team; new `ENTERPRISE` tier). Business is now bought online; migration `0014_enterprise_plan` moves Business tenants granted without expiry to A medida. Active coupons are now limited per plan (creating or reactivating a coupon over the limit is refused with a Spanish message). The Plans page shows active coupons and explains that Meta bills WhatsApp messages directly to the business (1 000 free replies per number per month, then about S/ 0.10 each, Peru rates since 2026-10-01). The 30-day trial keeps 100 conversations, 20 products and 3 coupons, sized to stay inside Meta's free replies
- Plans (flow A): the Free plan is removed. Every new business starts a 30-day Starter trial with the former Free limits (100 conversations / month, 20 products); paying Starter during the trial adds the 30 paid days after the remaining trial days and unlocks the full Starter limits. When the trial or a paid period ends without renewal the plan is expired: the agent stops taking new conversations and new products are blocked until the business pays (existing chats, products and the store keep working). New prices: Starter S/ 69, Pro S/ 179, Business from S/ 499 (quoted). The console shows the trial end date, warns 7 days before it ends and when the plan expires; `PATCH /billing/plan` (switch to Free) is removed. Migration `0013_starter_trial` moves current Free businesses to a 30-day Starter trial starting on deploy
- WhatsApp sales agent keeps the conversation context: it receives the last 20 messages of the chat (also in the playground), greets only on its first reply, answers "gracias", "chau" or "ok" with a short closing instead of greeting again, and resolves follow-ups like "lo quiero" against the product it just recommended
- The agent only creates an order and payment link when the product is unambiguous; for "quiero comprar un perfume" with several matches it shows the options and asks, and for products with several variants it asks which one first
- Recommended products are sent with their photo on WhatsApp (converted to JPEG, the format WhatsApp accepts; each photo once per chat or when the buyer asks for it) and shown in the console thread
- Catalog browsing in chat never dumps the catalog: "quiero ver el catálogo" on a catalog with several categories answers with a summary by category (with counts and the store link when published) and asks what the buyer is looking for; a category ("¿tienen perfumes?") shows its first 3 products in the store's featured order with photos and how many remain; "ver más" continues with the next 3 not shown yet and says when there are no more. Product search now matches plurals ("cremas" finds "crema"), and the agent tells buyers "Disponible" instead of "Stock ilimitado"
- Replies are WhatsApp-formatted: Markdown links, double asterisks and headings are rewritten to plain text with full URLs
- Console inbox updates in real time (Server-Sent Events at `GET /conversations/stream`, ids only, scoped to the tenant): new buyer messages, agent replies, photos, operator messages, flag changes and payments linked to a chat appear without reloading; the open thread follows new messages and the stream reconnects on its own

### Security

- Cloudflare Turnstile on login, sign-up and store checkout (`TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`): the widget runs in Managed mode and only appears when Cloudflare needs an interaction; the API redeems each single-use token with Siteverify after the per-IP rate limit and checks the action and that it was solved on the console or on that same store. If Cloudflare cannot be reached the request is refused (503) instead of skipping the check. Without the keys the forms keep working with rate limits only. Deploy: create a Managed widget with the console host and `STORE_BASE_DOMAIN` as hostnames and set both variables; Cloudflare test keys are rejected in production
- Meta WhatsApp webhook: the signature is now checked over the exact raw body (re-serialized JSON broke valid signatures with accents or emojis), and in production a missing `META_APP_SECRET` rejects every inbound message instead of accepting unsigned ones. Deploy: set `META_APP_SECRET` before enabling WhatsApp
- The mock checkout page (`/payments/mock-checkout/:id`) answers 404 in production, like the payment simulator
- Dependencies: Angular 22.2.1 (store pins aligned with the console), `find-my-way`, `qs`, `fast-uri` and `brace-expansion` patched; `@fastify/static` 10 (required by the updated Nest Fastify adapter; with 9 the API failed to start); `npm audit --omit=dev` down from 13 high to 4 high, all requiring major upgrades (Nest 12 for Fastify, Prisma)

### Fixed

- Impulso development stylesheet delivery: restarted the store dev server to load the new non-injected `stride.css` entry and verified HTTP 200 with `text/css`. Documented the required restart after adding global stylesheet entries to `angular.json`; an already-running Angular dev server otherwise falls back to HTML for the missing asset.
- Sales agent QA pass on WhatsApp and the playground:
  - Prices read "S/ 98.90" instead of "PEN 98.90", and products with no stock read "Agotado".
  - The agent searches the whole catalog. It used to see only 40 products. Words of the product name now rank above loose description hits, and "¿eres un bot?" no longer matches products containing "botella".
  - Product facts (size, family, notes, benefits, usage) and the category reach the model, so it stops inventing details or offering a men's set for a girlfriend.
  - "Me lo separas", "lo llevo", a bare "sí" after "¿te lo preparo?", or the district alone after the agent asked for it now creates the order and payment link. This also works when several products were discussed and the buyer says "el set".
  - The order summary and payment button are appended by the system, so the model never writes amounts or promises a link it did not send.
  - "Surco", "SJL", "SMP" and similar district aliases resolve in Lima.
  - Complaints about an existing order escalate.
  - "¿Eres un bot?" gets an honest answer (the business's virtual assistant), offers a person and keeps selling instead of handing the chat over.
  - A photo request sends the photo of the product under discussion, never a sold-out one or an unrelated one.
- Card payments with live Mercado Pago credentials: the plan payment in the console and the order payment in the web store showed "No pudimos cargar el formulario de pago" because the Card Payment Brick rejects `create` without an `onReady` callback. Both now pass `onReady` and `onError`, which the SDK typings make required
- Envíos: the dispatch province and district selects stay disabled (and look disabled) until the previous level is chosen
- Envíos: the dispatch department and province no longer show "Elige…" after saving or reopening the page
- Saving the store settings failed with "heroImageUrl must be a URL address" when the logo, cover or banner was an image uploaded to local storage (`http://localhost…/media/…`): store image URLs now follow the same rule as product photos, and the error is in Spanish
- Production console and store containers crashed on start: `NG_TRUST_PROXY_HEADERS` in `docker-compose.yml` is now the list Angular SSR expects (`x-forwarded-host,x-forwarded-proto`) instead of `'true'`
- Production console called `http://localhost:3100` for the API: the production build now swaps in `environment.production.ts` (`/api/v1`)
- Console routes (`/app/**`) render in the browser (`RenderMode.Client`) instead of being prerendered with API calls at build time; marketing and auth pages stay prerendered
- Root `package.json` saved without BOM (Prisma and the Nest CLI failed to parse it on Windows)

### Changed

- Login and sign-up redesigned as a centered card with back link and brand mark: fields with icons, show/hide password, inline per-field errors (announced to screen readers, focus moves to the first invalid field), clear alerts for wrong credentials, rate limits, verification and lost connection, full-width submit with progress text. After signing in, the merchant returns to the console page that sent them to login (only `/app` paths)
- Production copy across the console: no development jargon (mock, smoke, playground, roadmap, waitlist, flujo A/B, handoff, env var instructions); WhatsApp diagnostics speak to the merchant; integrations categories in Spanish; product, order, payment and conversation API errors shown in the console are in Spanish
- Marketing and meta description no longer promise Instagram as available ("muy pronto")
- Console fonts are self-hosted (Satoshi 700 and Manrope in `apps/web/public/fonts`, Manrope preloaded): no requests to Fontshare or Google Fonts; the store's Manrope URL points to the current Google Fonts file (the old one returned 404)

### Removed

- Unused console placeholder page and unused dependencies (`@angular/cdk`, `supertest`, `@types/supertest`, `source-map-support`, `@eslint/eslintrc`)
- Flat Lima/province shipping rates (`LIMA`/`PROVINCE` modes and their `Storefront` columns): home delivery is priced only by ubigeo, with Olva/Shalom rates by distance from the store origin district; pickup stays. Past orders keep their saved delivery label

### Added

- Host nginx without the Cloudflare token: the bare domain, `www` and the console now get a Let's Encrypt certificate by HTTP-01 and their HTTPS server blocks, instead of falling back to another site's certificate on the shared VPS. Each host picks the certificate that covers it, port 80 always keeps the ACME path, and HSTS `includeSubDomains` is only sent once the wildcard exists.
- Production deployment guide (now `docs/OPERATIONS.md`): Cloudflare DNS and token, VPS preparation, `.env` reference, automatic and step-by-step manual deploy, Meta / Mercado Pago / Turnstile / AWS setup, updates and rollback, daily operations, backups with cron and troubleshooting.
- One-command VPS deploy, same pattern as gohabix (`bash scripts/deploy.sh`, `npm run deploy`): generates the database password, JWT secrets and `PAYMENT_CREDENTIALS_KEY` on first boot, validates `.env`, backs up the database before recreating, builds images one at a time, waits for health and, with sudo, installs the host nginx vhost (`scripts/bootstrap-host.sh`), opens ufw 80/443 and requests one Let's Encrypt wildcard certificate (domain + `*.domain`, console included when it is `app.<domain>`) by DNS-01 with `CLOUDFLARE_API_TOKEN`. One domain: marketing site on the bare domain (`www` redirects), stores on `{slug}.<domain>`, console on `app.<domain>`; sign-in, sign-up and the console only live on the console host (the bare domain redirects `/auth` and `/app` there, and the console root goes to the marketing site). Shares `/etc/nginx/conf.d/00-ssl-global.conf` with the other apps on the VPS. Backups with database, `.env` and product photos (`scripts/backup.sh`, `scripts/restore-backup.sh`). Deploy: DNS `A @` and `A *` to the VPS, `CERTBOT_EMAIL` and `CLOUDFLARE_API_TOKEN` in `.env`
- Store subdomain can be changed from Tienda web → "Dirección de la tienda" (`PATCH /store/subdomain`): 3–40 lowercase letters, digits or hyphens, platform names reserved, up to 3 changes per 30 days. Former subdomains stay with the store (`StoreSlugRedirect`, migration `0012`): the store server redirects them to the new address keeping the path, and no other store can claim them. Deploy: run migrations
- Product photos on Amazon S3 + CloudFront (`MEDIA_STORAGE=s3`, `MEDIA_S3_BUCKET`, `MEDIA_CDN_URL`, `AWS_REGION`): uploads keep the browser resize and server byte check, go to a private bucket under `media/{tenantId}/` with random immutable names (never overwritten) and are served by CloudFront. `local` stays the default, and photos uploaded before the switch keep being served from the volume
- Every uploaded photo is normalized on the server with `sharp`: camera orientation applied, longest side up to 1600 px, WebP quality 82, location and camera metadata removed; undecodable files are rejected. Safari uploads (JPEG) are stored as WebP too
- Photos removed from a product, or of a deleted product, are deleted from S3 when nothing else of the business uses them (other products, variants, store settings). Deploy: the app IAM policy needs `s3:DeleteObject` on `media/*`
- CloudFormation template `infra/aws/media-cdn.yaml` for the media CDN: private versioned bucket, CloudFront with Origin Access Control (HTTPS only, read-only, managed caching and security headers policies, HTTP/3, optional custom domain and WAF), bucket policy pinned to the distribution and the API's least-privilege IAM policy. The AWS audit script now also checks the CloudFront distribution configuration and that photos are cached at the edge
- The API refuses to start when `MEDIA_CDN_URL` points at an S3 endpoint or includes a path: photos are always served through CloudFront. The store preconnects to the photo domain so the first images load sooner
- Order emails through Amazon SES v2 (`EMAIL_PROVIDER=ses`, default; optional `SES_REGION`, `SES_CONFIGURATION_SET`) with a plain-text part and per-kind tags; Resend stays available with `EMAIL_PROVIDER=resend`. Deploy: with `EMAIL_MODE=live` the API now refuses to start without `EMAIL_FROM` and the provider settings (before, it silently stayed in preview); an existing Resend setup must add `EMAIL_PROVIDER=resend`
- Paid plans (flow A): Starter (S/ 79) and Pro (S/ 199) are bought from Planes with Agopify's own Mercado Pago account (`PLATFORM_MERCADOPAGO_ACCESS_TOKEN`, `PLATFORM_MERCADOPAGO_WEBHOOK_SECRET`), never the store's. A plan is granted only by a confirmed payment of that tenant (signed webhook `POST /webhooks/billing/mercadopago` or return confirmation, amount and currency checked, applied once) for 30 days; renewing the same plan adds the days, and an expired plan falls back to Free limits. `PATCH /billing/plan` only allows downgrading to Free; Business stays on request. Without credentials, development uses a simulated payment and production disables checkout. Deploy: set both variables and register the webhook URL in the Mercado Pago panel
- Delete a product from the console editor (`DELETE /catalog/products/:id`): it leaves the catalog, store and inventory; past order lines keep their snapshot, and set pieces must leave their sets first
- Lucide (`@lucide/angular`) as the only icon set of the console, marketing site and store templates, through the `ds-icon` registry; brand logos (WhatsApp) use their official SVG. Replaces Tabler, whose imperatively appended SVG was duplicated on SSR hydration (every icon showed twice)
- Selecta catalog seed (`apps/api/scripts/seed-selecta-catalog.mjs`) also sets free shipping from S/ 500, the shipping origin and the Olva/Shalom rates
- Selecta catalog seed synced with Selecta's latest products: Set Osadía Infinita (S/ 185.25) and Shampoo acondicionador Baby (S/ 21.00) now priced, Shampoo Triple Acción Vivo in 250 ml and the real photo of Solo Jabón en Barra. Re-running the seed prices and publishes products that were still loaded without price; prices set in the console are kept
- Selecta template parity: bag quantities capped by stock, live catalog prices in bag and checkout, coupon re-check on delivery changes, free shipping coupons rejected for pickup or orders that already ship free, pickup address revealed only after payment, "Consultar estado" on orders in review, refund and rejected payment titles, legacy Selecta URLs redirected, WhatsApp message with product codes and link, product JSON-LD with all photos
- Store payload exposes the shipping origin (`shipping.origin`) for buyer-facing copy
- Store templates by industry: the merchant picks the business industry and a template in Tienda; the first one, Selecta (Belleza y cuidado personal), brings the full Selecta storefront (home, product page, bag, checkout, order/payment page, legal center, 404) with editable texts per store
- Product sets with shared inventory (pieces per SKU, reserved and released with the set), set offers on the product page, complements in the bag and an order bump in checkout
- Coupons by product line, option to exclude sets, and campaign links (`?cupon=`) applied at checkout
- Courier rates by distance (Olva/Shalom) from the store origin ubigeo, with explicit acceptance of the reference rate by the buyer
- Order logistics: ready for pickup, delivered and tracking code in the console, order page and emails; payment reconciliation with the Mercado Pago reference and email preview
- Console Inventario page (stock per SKU) and product photo upload
- Rate limiting per client IP (HMAC-hashed, Postgres-backed) on store checkout, coupon preview, payment, order actions, login and register; 429 with a Spanish message
- Peruvian ubigeos (INEI 2025, 1 892 districts) in the store checkout: department → province → district selects; the server validates the district and that Lima Metropolitana/Callao use the Lima rate
- Web store checkout per tenant: Mercado Pago Card Brick and Yape with per-tenant encrypted credentials and webhook, stock reservation with 15-minute expiry, idempotent orders, coupons, shipping rules, order page and confirmation email
- Legal center per store (terms, privacy, cookies, shipping, returns, promotions) and publish requirements (legal identity, complaints book, contact email, delivery)
- Console pages Cobros (Mercado Pago account) and Cupones; WhatsApp sales agent understands web cart orders and links to product pages
- Help/Learn page (`/app/help`) with in-app guides and Ctrl+K hint
- Console command palette (Ctrl+K): quick nav + Connect WhatsApp + Test seller
- Plan quota enforcement (products + new conversations) with `/billing/usage` banner
- WhatsApp channel diagnostics API + actionable checks UI on Canales
- Inbox: Sale filter, URL-synced filters, commerce-in-thread panel (order + payment status)
- Knowledge module: FAQs + journey templates API (`/knowledge`), paste-import as draft with human approve
- Seller console: knowledge base, journey scripts, and hard agent limits (catalog-only / no fake discounts / no invented shipping)
- Sales-agent runtime tool `lookup_faq` + FAQ/journey context in LLM prompt and deterministic fallback
- Agent quality score now includes published FAQs and active journeys (max 240)

### Changed

- Console shell: Lucide icons in sidebar, Vender/Negocio groups, sticky branded rail, denser active states
- Project Constitution: competitive thesis — category parity is the floor; every module must ship a clear “one step beyond” wedge vs. YaVendió-class referents (no clone)

### Added

- Commerce Flow B: Payment Provider Port with Mercado Pago + mock provider, idempotent webhooks, and stock decrement on paid
- Orders API (`/orders`) with create-from-chat, payment-link generation, and status transitions
- Orders console: kanban/table views, detail drawer, mock “Simular pago”, and Create order from Messages inbox
- Seller console: configure sales-agent personality, welcome/handoff messages, quality score, and live greeting preview
- Agent quality score on `GET/PATCH /agents/primary` (0–200) with actionable missing-field hints
- Sales-agent runtime now applies personality, greeting, emoji/length tone, and respects `pauseOnHandoff` on escalate
- WhatsApp Cloud API channel connect, Meta webhook verify/receive, and local inbound simulation
- Conversations inbox API with Sale / Unattended / agent pause and 24h messaging window checks
- Minimal sales-agent runtime (catalog search + escalate + optional OpenAI fallback)
- Console UX for Channels and Messages (inbox split-view)
- Monorepo foundation (`apps/api`, `apps/web`) for Agopify
- NestJS + Fastify API with JWT auth, multi-tenant Prisma schema, health, tenants, agents, catalog modules
- Angular 22 zoneless SSR web app with Design System tokens and marketing/auth/console shells
- `.env.example`, root workspace scripts, and CI build workflow
