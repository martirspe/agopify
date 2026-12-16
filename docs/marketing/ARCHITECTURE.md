# Arquitectura de Agopify Marketing

## Auditoría inicial

| Superficie | Capacidad existente | Integración y brecha |
| --- | --- | --- |
| Consola | Angular 22, rutas privadas lazy, shell con navegación y filtros por rol, signals de Angular, servicios HTTP, formularios y listados del sistema de diseño. Tailwind y tokens semánticos compartidos para ambos temas. | Montar Marketing en `apps/console` y reutilizar `ds-page-frame`, `ds-page-header` y los estados del sistema. Las vistas de campañas y automatizaciones dependen de sus respectivos motores. |
| API | NestJS 11, Fastify, Swagger, validación global, JWT de negocio y membresía vigente en Prisma. `assertManager` restringe administración a OWNER y ADMIN. | Agregar el dominio en `apps/api/src/marketing`. Mantener separado el RBAC de operadores de plataforma. Refinar los permisos de aprobación y ejecución antes de habilitar operaciones con costo. |
| Clientes | `customers` proyecta perfiles desde conversaciones, pedidos y clientes manuales. `CustomerIdentityLink` enlaza hilos con evidencia. | Reutilizar la identidad existente. Una coincidencia de teléfono, un pedido o un vínculo entre canales carecen de autorización comercial por sí solos. Falta un registro de consentimiento comercial verificable por finalidad, canal y destinatario. |
| Preferencias y comunicaciones | `SalesCustomerMemory` guarda preferencias explícitas del hilo. `CustomerPreferenceChange` audita correcciones. `PaymentReminder` y `RecoveryCart` guardan autorizaciones de alcance específico. | Conservar finalidad y evidencia de cada autorización. Integrar supresión y revocación de Marketing con webhooks existentes cuando haya identidad y alcance inequívocos. |
| WhatsApp | `channels` ya maneja conexión manual y Embedded Signup, estados locales, credenciales y webhooks. `MetaWhatsAppClient` lista y envía plantillas y `WhatsAppDeliveryReceipt` refleja estados de entrega. | Reutilizar cliente, mensajero y verificación de webhooks. Falta catálogo local versionado, sincronización completa y evaluación de elegibilidad. El estado local de un número conectado solo describe la conexión. |
| Comercio | Catálogo, inventario, pedidos, checkout, carritos de recuperación, envíos y pagos ya operan en sus dominios. Integration Core normaliza fuentes externas. | Usar datos del comercio y cambios transaccionales como fuentes. Verificar disponibilidad e idempotencia de cada evento antes de exponerlo como trigger. |
| Conversiones y analítica | `conversion` tiene eventos y recuperación de carrito. `metrics` computa actividad de comercio. `billing` gestiona planes y límites. | Reutilizar evidencia y límites existentes. Faltan atribución de Marketing, reservas de presupuesto y conciliación de costos de mensajes. Los cobros del SaaS y los pedidos siguen separados. |
| Ago | `agent-runtime`, `ai-models` y `console-assistant` aportan orquestación, memoria, recuperación, herramientas y lead scoring. | Agregar herramientas tipadas al Ago existente después de contar con contratos de borrador y permisos. Las decisiones de elegibilidad quedan en código determinista. |
| Asincronía | PostgreSQL persiste recordatorios, recuperaciones y el outbox `SalesSearchJob`. Integraciones de comercio tienen BullMQ como capacidad instalada. Redis está disponible para locks y pub/sub, Qdrant para recuperación vectorial. | Reutilizar patrones observados. Falta un contrato durable de eventos de Marketing y un despacho compartido con prioridades, idempotencia, presupuestos y reconciliación. |
| Operación | Compose, CI de builds y pruebas aisladas, health checks, variables validadas y almacenamiento AWS S3/CloudFront con SES disponible para email. | La vista inicial requiere solo la API y PostgreSQL. Los servicios externos se incorporan por capacidad verificada y con autorización según el roadmap. |

El árbol de trabajo ya incluía cambios en clientes, conversaciones, recibos de WhatsApp y consola. La implementación inicial usa esas superficies sin sustituir sus cambios. El estado local de WhatsApp se proyecta con una consulta limitada a `Channel` por tenant, canal, estado e identificador del emisor presente. No se leen metadatos ni se consulta al proveedor.

## Contrato inicial

`GET /api/v1/marketing/overview` requiere JWT de negocio y membresía OWNER o ADMIN. El tenant se deriva de la sesión. La respuesta usa `Cache-Control: no-store`.

| Condición | Resultado |
| --- | --- |
| Plan inactivo o incompatible | `200 { "enabled": false, "reason": "PLAN_REQUIRED" }`, sin consulta de canales. |
| Plan activo compatible | `200` con `enabled: true`, `whatsapp.connectedSenders` y `dispatch: { "decision": "DENY", "reason": "DISPATCH_DISABLED" }`. |
| Sesión ausente o inválida | `401`, por el guard JWT de negocio. |
| Rol AGENT | `403`. |

El conteo representa filas locales de números WhatsApp conectados. La vista enlaza a Canales para la operación existente. El valor de despacho del resumen es fijo.

## Consentimiento promocional de WhatsApp

Con un plan activo compatible, el webhook existente registra el alta explícita «Acepto recibir promociones por WhatsApp». En cualquier plan reconoce las bajas «STOP», «BAJA», «No quiero recibir promociones» y «No quiero recibir más promociones». Requiere el timestamp de un webhook con firma verificada. Los comandos aceptados quedan visibles en el hilo y se guardan junto al mensaje en una transacción, sin respuesta automática de Ago. Las bajas manuales permiten registrar otras solicitudes recibidas por el comercio.

- `GET /api/v1/marketing/conversations/:conversationId/whatsapp-consent` devuelve estado, fecha, fuente, versión y decisión de despacho. Requiere OWNER o ADMIN y usa `Cache-Control: no-store`.
- `POST /api/v1/marketing/conversations/:conversationId/whatsapp-consent/revoke` registra una baja con el actor autenticado y devuelve `204`. El tenant proviene de la membresía. Ambos recursos devuelven `404` si el hilo no resuelve un destinatario de WhatsApp del comercio y devuelven `403` para planes inactivos o incompatibles.
- `MarketingConsentEvent` es el historial y la fuente de estado. Usa finalidad `PROMOTIONAL`, versión 1 y una huella derivada del identificador de WhatsApp del hilo y del tenant. La huella es un dato seudonimizado. La misma identidad de WhatsApp comparte el estado entre números emisores del mismo comercio. La evidencia referencia el mensaje existente y no copia su cuerpo. Una baja prevalece ante empate de timestamps. Una compra, un teléfono manual y un enlace a Instagram no conceden permiso.
- El evaluador siempre devuelve `DENY`, con motivo `CONSENT_MISSING`, `RECIPIENT_OPTED_OUT` o `DISPATCH_DISABLED`. El plan habilita la captura de altas y la consulta administrativa. Las bajas verificadas se registran en cualquier plan y conservan la fecha original del webhook. La eliminación del comercio elimina sus eventos por la relación existente.
- Una reentrega firmada puede conciliar una baja histórica cuando el identificador del mensaje, el comercio, el emisor, el hilo y el texto coinciden con el mensaje entrante original del comprador. Se registra la fecha de la entrega original y se reutiliza la referencia existente como clave de deduplicación. La reentrega termina en la ruta de duplicados, sin recrear el mensaje, reactivar el agente ni responder. Los mensajes almacenados sin reentrega firmada carecen de evidencia suficiente para este mecanismo.

### Retención y borrado individual

- `DELETE /api/v1/marketing/conversations/{conversationId}/whatsapp-consent/evidence` devuelve 204 también al repetir el borrado. El dueño o administrador puede usarlo en cualquier plan. El servidor resuelve el destinatario de WhatsApp dentro del comercio autenticado y retira las referencias a conversación, mensaje y operador de los eventos promocionales de ese destinatario, incluidos los de otros emisores del comercio.
- El historial conserva la decisión, el momento, la fuente, las huellas seudonimizadas del destinatario y del identificador interno del mensaje, y la fecha de borrado. Mientras se conserve el mensaje original en Conversaciones, su huella impide que una reentrega reponga las referencias. Una baja conserva su efecto. Cuando el último evento es un alta cuya evidencia expiró o se borró, el estado pasa a desconocido. Una alta explícita nueva puede registrarse con evidencia propia. El borrado se limita a las referencias en Marketing. El mensaje en la bandeja y las copias de seguridad se rigen por sus propias políticas.
- `MARKETING_CONSENT_EVIDENCE_RETENTION_DAYS` admite de 0 a 3650. El valor 0 desactiva el barrido automático. Un valor positivo invalida las altas al alcanzar su plazo y ejecuta un barrido cada minuto, hasta 500 eventos por proceso y ciclo. PostgreSQL salta los lotes bloqueados por otra instancia. El borrado individual funciona en ambos modos.
- La migración `20261213040000_marketing_evidence_retention` conserva los registros y prepara la huella de deduplicación para la evidencia anterior. Desplegar todos los procesos con el lector y escritor nuevos antes de ejecutar borrados o configurar un plazo positivo. Para revertir el barrido, volver a 0 y conservar el esquema aditivo. El borrado de referencias es irreversible. Tras el primer borrado se debe conservar una versión del código compatible con el estado de evidencia borrada.

## Controles de Marketing y capacidades de WhatsApp

Con un plan activo compatible, propietarios y administradores pueden consultar `GET /api/v1/marketing/controls/whatsapp/:channelId` y cambiar la pausa con `PUT /api/v1/marketing/controls/tenant` o `PUT /api/v1/marketing/controls/whatsapp/:channelId`. Las escrituras reciben `{ "paused": true | false }` y responden `204`. La sesión fija el comercio y el actor. Un emisor de otro comercio u otro tipo devuelve `404`.

El contrato declara finalidad promocional, consentimiento explícito y exigencia de plantilla aprobada. No acredita que un número, una cuenta o una plantilla de Meta esté habilitada para una operación real. La inspección devuelve el estado de las dos pausas y un listado de bloqueos de despacho. `MARKETING_WHATSAPP_ENABLED=false` agrega el bloqueo de canal. La suspensión del comercio y la falta de conexión local agregan sus propios motivos. El bloqueo fijo `DISPATCH_DISABLED` siempre está presente, incluso al levantar las pausas. La captura de consentimiento es independiente de las pausas.

La migración aditiva `20261212230000_marketing_controls` agrega una pausa predeterminada a `Tenant` y `Channel`. Cada cambio efectivo y su auditoría se escriben en la misma transacción. Repetir el mismo estado no duplica eventos. La pérdida de acceso por plan conserva el estado de los controles y la auditoría.

## Dependencias y decisiones para los próximos incrementos

1. Completar los fundamentos con un contrato de identidad de destino resuelto por el servidor, consentimiento con historial auditable y revocación, políticas que denieguen ante evidencia ausente y controles por tenant y canal. Validar la consulta con dos tenants en PostgreSQL y cualquier migración en la base aislada.
2. Implementar plantillas usando la conexión oficial y correlación WABA existentes. Revisar la versión, permisos, webhooks y contratos oficiales de cada operación antes de implementar cambios. Versionar el contenido y distinguir el estado local, el estado remoto y la categoría efectiva.
3. Construir audiencias sobre clientes y datos comerciales. Validar reglas tipadas y congelar snapshots. Volver a evaluar el consentimiento antes de cada despacho.
4. Desarrollar campañas y simulación sobre plantillas y audiencias verificadas. Incorporar cola durable, límites, reserva de presupuesto, pausas y reconciliación de resultados inciertos antes de un envío real. Las automatizaciones dependen del mismo evaluador y de eventos fiables.
5. Incorporar atribución y costos con evidencia de eventos, luego Ago, experimentos y preparación para producción según [el roadmap maestro](MASTER_IMPLEMENTATION_SPEC.md#46-roadmap-obligatorio-de-implementación).

## Adaptador de catálogo de plantillas de WhatsApp

- `MetaWhatsAppClient.listMessageTemplateCatalog` consulta el nodo de plantillas del WABA mediante GET. Reutiliza la versión de Graph, el token y la prueba de aplicación del cliente existente. La operación de gestión requiere `whatsapp_business_management`. [Listado del WABA en Graph API](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates)
- El catálogo conserva identificador, idioma, componentes, formato de parámetros, categoría efectiva y estado remoto. También solicita calidad, motivo de rechazo y última modificación cuando Meta los devuelve. Las páginas se reconstruyen en el host de Graph, con cursores y sin seguir redirecciones. El adaptador deduplica por ID remoto y falla ante datos inválidos, cursores repetidos o ausentes y errores del proveedor. El recorrido tiene un límite de 60 segundos. [Campos de plantillas en Graph API](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-hsm)
- Conversaciones usa `listMessageTemplates`, con filtro de aprobadas. Las pruebas sustituyen el transporte y usan credenciales sintéticas.

### Sincronización manual del catálogo

- `GET /api/v1/marketing/whatsapp/{channelId}/templates` devuelve la última instantánea o un catálogo vacío con `syncedAt: null`. `POST` en la misma ruta con sufijo `/sync` consulta Meta mediante GET y devuelve la instantánea vigente. Ambas rutas requieren un plan desde Crece activo y rol de dueño o administrador. El servidor toma el comercio de la sesión y el WABA y las credenciales del canal conectado. El cliente recibe plantillas, fecha y capacidades de la operación. La sincronización aplica el límite de solicitudes de la API.
- La migración aditiva `20261213050000_marketing_template_catalog` crea una instantánea por comercio y WABA. Cada lectura remota completa reemplaza la instantánea en una escritura atómica con protección frente a respuestas fuera de orden. Los emisores del mismo WABA comparten la instantánea dentro del comercio. Un fallo remoto deja la instantánea anterior disponible. Antes de escribir se vuelve a verificar la conexión.
- La reversión consiste en retirar las rutas y conservar la tabla aditiva. El indicador `liveDispatch` de la respuesta vale `false`.

### Borradores locales de plantillas

- `buttons` admite hasta tres entradas de tipo `QUICK_REPLY`, `URL` o `PHONE_NUMBER`, con etiqueta de hasta 25 caracteres. Enlaces y llamadas requieren destino fijo HTTPS o número internacional. `variableExamples` admite hasta 50 pares únicos de variable y valor de ejemplo. Se comparten por nombre entre encabezado y cuerpo para la vista previa. Estos valores se guardan en el borrador y se usan como muestras visuales. La migración `20261213080000_marketing_draft_buttons_examples` agrega listas con valor inicial vacío y permite revertir el código conservando los datos.

- El editor permite preparar encabezado y pie de texto opcionales, de hasta 60 caracteres en una línea, y previsualiza ambos junto con el cuerpo. La migración `20261213070000_marketing_draft_text_components` agrega columnas anulables. En una edición, omitir un campo conserva su valor y enviar vacío o `null` lo retira. La vista previa muestra el texto literal, incluidos los marcadores de variables.

- Duplicar abre el formulario existente con el contenido del original y propone un nombre terminado en `_copia`. El guardado reutiliza `POST` y crea un borrador independiente. `DELETE /api/v1/marketing/whatsapp/template-drafts/{id}?revision={revision}` elimina el borrador confirmado dentro del comercio autenticado. Devuelve 204 al eliminar, 409 si cambió la revisión y 404 si el borrador ya no está disponible en ese comercio.

- `GET` y `POST /api/v1/marketing/whatsapp/template-drafts` listan y crean borradores. `PUT /api/v1/marketing/whatsapp/template-drafts/{id}` edita un borrador con la revisión leída por el cliente. El dueño o administrador accede con plan activo desde Crece y comercio habilitado. La sesión aporta el comercio y el cliente aporta nombre, idioma, categoría solicitada y cuerpo de texto. El cuerpo puede guardarse vacío mientras se prepara.
- La migración aditiva `20261213060000_marketing_template_drafts` guarda los borradores en una tabla propia. El nombre por idioma es único dentro del comercio. La actualización compara la revisión y devuelve 409 si otra escritura ya la avanzó. Un borrador ajeno devuelve 404. La reversión quita las rutas y conserva la tabla.
- El borrador pertenece al comercio y puede prepararse antes de conectar un emisor. El catálogo remoto sigue siendo la fuente de categoría efectiva y estado de revisión en Meta. La validación local cubre estructura básica y límites de esta edición de texto. El constructor de componentes, la validación de envío a revisión y las operaciones remotas pertenecen a incrementos posteriores.

### Validación local de borradores

`GET /marketing/whatsapp/template-drafts/:id/validation` exige los mismos permisos, plan y alcance por comercio que la edición. Devuelve `revision`, `valid`, `parameterFormat` e `issues` con severidad, campo y código. Un ID de otro comercio devuelve 404. La consola comprueba la revisión antes de mostrar el resultado.

El motor comprueba cuerpo vacío, sintaxis de marcadores, secuencia posicional por componente, mezcla de formatos, límite de variables del encabezado, marcadores en pie y botones y cobertura de ejemplos. Advierte sobre variables en los extremos del cuerpo y recomienda retirar ejemplos sin uso. El formato de autenticación requiere un constructor específico. El resultado describe la revisión local guardada y la aprobación depende de Meta. [Referencia de componentes y formatos de Meta](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-hsm)

La validación no modifica el borrador, el catálogo, ni el estado de despacho. No requiere migraciones ni credenciales. Para revertir, retirar la acción de consola y la ruta de validación.

### Vínculos y comprobación por contexto

La migración aditiva `20261214020000_marketing_draft_variable_bindings` agrega `variableBindings` a los borradores con una lista vacía por defecto. Cada vínculo guarda la variable y la fuente permitida. Una clave repetida en encabezado y cuerpo comparte el vínculo, como ocurre con los ejemplos. Los metacampos guardan además clave y espacio de nombres opcional. Omitir la lista en una edición conserva los vínculos y enviar una lista vacía los retira. La duplicación copia los vínculos y la vista previa sigue usando `variableExamples`. Revertir a la versión anterior de la aplicación conserva la columna y sus datos.

| Fuente | Contexto local |
| --- | --- |
| Nombre del comercio | Comercio autenticado |
| Nombre del cliente | Nombre de compra del pedido, conversación de WhatsApp vinculada o ficha manual independiente |
| Nombre y metacampo de producto | Producto activo, contenido en el pedido o carrito si se proporcionan |
| Código, total, seguimiento y cupón | Pedido indicado y sus datos guardados |
| Unidades del carrito | Carrito vigente de recuperación sin pedido asociado |
| Importe del pago | Pago comercial indicado, asociado al pedido indicado |

`POST /marketing/whatsapp/template-drafts/:id/resolution` es de solo lectura. Recibe `revision` y, según la fuente, `conversationId`, `manualCustomerId`, `productId`, `orderId`, `cartId` o `paymentId`. Usa el tenant de la sesión, los permisos y el plan de borradores, y una lectura consistente de la revisión y sus registros. Devuelve 409 si cambió la revisión y 422 si falta un registro solicitado, pertenece a otro comercio o la combinación de registros es incompatible. Los carritos y las fichas manuales se comprueban como contextos independientes de pedidos y conversaciones, porque esos vínculos no son verificables en el modelo actual.

La respuesta sin caché contiene `revision`, `ready` y `variables` con `RESOLVED`, `UNBOUND` o `SOURCE_UNAVAILABLE`. `ready` se limita a los marcadores del encabezado y cuerpo y a su resolución en el contexto suministrado. La respuesta omite los valores de los registros y la comprobación nunca utiliza ejemplos como sustitutos. La validación de revisión, el consentimiento y la política de envío siguen siendo condiciones independientes.

### Biblioteca comercial de plantillas

La consola incluye un catálogo editorial en `marketing-template-library.ts`. Quince modelos de texto incorporan categoría solicitada, ejemplos sintéticos y vínculos compatibles con el editor actual. Autenticación se muestra como un caso de uso pendiente del formato específico. La vista previa y la preparación del formulario se ejecutan en la consola. Guardar usa el contrato existente de borradores, con permisos, plan, aislamiento comercial y unicidad por nombre e idioma. La revisión local del borrador guardado conserva su flujo habitual.

El catálogo editorial no necesita migraciones. Para revertir este incremento, retirar el selector y el catálogo de la consola. Los borradores guardados desde un modelo se conservan como borradores ordinarios.

### Envío simulado de borradores a revisión

`POST /api/v1/marketing/whatsapp/template-drafts/:id/review-simulation` recibe `channelId` y `revision`. Reutiliza los permisos de dueño o administrador, el acceso a Marketing por plan y las verificaciones del borrador y del emisor de WhatsApp del comercio autenticado. La validación local bloqueante y las capacidades del simulador determinan si se puede presentar la categoría y el formato guardados.

El puerto `TEMPLATE_REVIEW_SIMULATOR` recibe la cuenta local, texto, botones y ejemplos de revisión. Los vínculos con registros del comercio y las credenciales del canal quedan fuera de la solicitud. La clave de simulación se deriva del comercio, el WABA, el borrador y la revisión. Los reintentos por emisores de la misma cuenta conservan esa clave y el simulador debe tratarla como una sola presentación lógica.

La respuesta sin caché contiene `mode: SIMULATED`, `revision`, `simulationId` y `status` simulado, `PENDING` o `REJECTED`. Un error del proveedor se convierte en 502 con un mensaje genérico. El módulo de la aplicación carece de un proveedor registrado para este puerto y devuelve 503 para solicitantes autorizados. El proveedor de prueba vive en la suite HTTP. La operación no modifica borradores, instantáneas, estados de Meta ni capacidades de despacho. La reversión consiste en retirar la ruta y el puerto. No se requiere migración.

### Persistencia y reconciliación de solicitudes de revisión

`MarketingTemplateReviewSubmission` conserva por comercio y WABA la clave lógica, el borrador y revisión de origen, el modo, el estado, una instantánea inmutable del contenido enviado y los identificadores remotos disponibles. La clave única por comercio hace idempotente el registro. Los reintentos de una simulación ya registrada devuelven su estado persistido. `GET /api/v1/marketing/whatsapp/template-drafts/:id/review-submissions` muestra el historial sin exponer la instantánea.

La operación interna de reconciliación solo actualiza solicitudes `REMOTE` que coincidan con comercio, WABA y clave, registra el estado y la fecha de conciliación, y no está expuesta como endpoint ni conectada a Meta. Los estados remotos quedan preparados para el siguiente adaptador. La migración aditiva `20261216010000_marketing_template_review_submissions` no modifica tablas existentes. Para revertir, retirar el historial y su servicio y eliminar la tabla nueva cuando ninguna instalación la utilice. El despacho y la integración remota continúan desactivados.

### Preparación local del payload de Meta

`toMetaTemplateCreatePayload` convierte el borrador validado a un cuerpo local para `POST /{WABA_ID}/message_templates`. Incluye categoría e idioma, texto de encabezado y cuerpo, ejemplos posicionales o nombrados y botones rápidos, URL fija y teléfono. El mismo cuerpo queda en `requestSnapshot` para que una futura integración no reconstruya la revisión desde un borrador que pudo cambiar. La función no realiza solicitudes HTTP. Las plantillas de autenticación, encabezados multimedia y componentes avanzados siguen sin soporte.

La documentación oficial consultada el 16 de diciembre de 2026 indica que crear una plantilla modifica el WABA y requiere `whatsapp_business_management`. La documentación publicada actualmente es Graph API `v27.0`, mientras el cliente existente mantiene `v26.0` como respaldo configurable. Este incremento no cambia esa configuración ni verifica credenciales o capacidades de cuentas reales. El catálogo consultable describe plantillas existentes, así que no se interpreta como una matriz de capacidades por cuenta. [Creación y parámetros de plantillas](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-hsm) · [Permisos y lectura del catálogo](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/) · [Versión más reciente y ciclo de vida de Graph API](https://developers.facebook.com/docs/graph-api/changelog/versions).

## Referencias funcionales

Consulta del 12 de diciembre de 2026. Shopify separa configuración, campañas e informes de atribución. Klaviyo ofrece segmentación por consentimiento de canal. Manychat modela automatizaciones con disparadores, condiciones y acciones. Agopify adopta estos patrones de dominio con navegación y componentes propios. [Shopify Marketing](https://help.shopify.com/en/manual/promoting-marketing/create-marketing) · [Segmentación de Klaviyo](https://help.klaviyo.com/hc/en-us/articles/19514751281307) · [Reglas de Manychat](https://help.manychat.com/en/articles/17742070-how-to-set-custom-rules-with-triggers-conditions-and-actions)

WhatsApp exige opt-in para contactar. La plataforma distingue la API de mensajería de la administración de activos y plantillas. El precio depende de mercado, categoría y entrega. El código existente usa `META_GRAPH_VERSION` con valor de respaldo `v26.0`. La capacidad real de una cuenta sigue pendiente de verificación en un entorno seguro autorizado. [Política de WhatsApp](https://whatsappbusiness.com/policy/) · [Documentación de la plataforma](https://developers.facebook.com/documentation/business-messaging/whatsapp/about-the-platform) · [Tarifas de WhatsApp](https://whatsappbusiness.com/products/platform-pricing/)

Para las fases posteriores, Wati separa entrega, lectura e interacción. Respond.io usa segmentos dinámicos del CRM para seleccionar destinatarios. HubSpot define el tipo de conversión en cada reporte de atribución. Brevo permite consultar bajas según el canal. Estos patrones informan los contratos de destinatarios, exclusiones y métricas del roadmap. [Analítica de Wati](https://support.wati.io/en/articles/11463454-how-to-view-campaign-analytics) · [Segmentos de Respond.io](https://respond.io/help/contacts/segments) · [Atribución de HubSpot](https://knowledge.hubspot.com/reports/create-attribution-reports?gn=1) · [Bajas en Brevo](https://help.brevo.com/hc/en-us/articles/9787985972498-View-your-unsubscribed-contacts)
