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

La consola incluye un catálogo editorial en `marketing-template-library.ts`. Quince modelos de texto incorporan categoría solicitada, ejemplos sintéticos y vínculos compatibles con el editor actual. El modelo de autenticación abre el editor de código de un solo uso con una caducidad inicial de diez minutos. La vista previa y la preparación del formulario se ejecutan en la consola. Guardar usa el contrato existente de borradores, con permisos, plan, aislamiento comercial y unicidad por nombre e idioma. La revisión local del borrador guardado conserva su flujo habitual.

El catálogo editorial no necesita migraciones. Para revertir este incremento, retirar el selector y el catálogo de la consola. Los borradores guardados desde un modelo se conservan como borradores ordinarios.

### Envío simulado de borradores a revisión

`POST /api/v1/marketing/whatsapp/template-drafts/:id/review-simulation` recibe `channelId` y `revision`. Reutiliza los permisos de dueño o administrador, el acceso a Marketing por plan y las verificaciones del borrador y del emisor de WhatsApp del comercio autenticado. La validación local bloqueante y las capacidades del simulador determinan si se puede presentar la categoría y el formato guardados.

El puerto `TEMPLATE_REVIEW_SIMULATOR` recibe la cuenta local, texto, botones y ejemplos de revisión. Los vínculos con registros del comercio y las credenciales del canal quedan fuera de la solicitud. La clave de simulación se deriva del comercio, el WABA, el borrador y la revisión. Los reintentos por emisores de la misma cuenta conservan esa clave y el simulador debe tratarla como una sola presentación lógica.

La respuesta sin caché contiene `mode: SIMULATED`, `revision`, `simulationId` y `status` simulado, `PENDING` o `REJECTED`. Un error del proveedor se convierte en 502 con un mensaje genérico. El módulo de la aplicación carece de un proveedor registrado para este puerto y devuelve 503 para solicitantes autorizados. El proveedor de prueba vive en la suite HTTP. La operación no modifica borradores, instantáneas, estados de Meta ni capacidades de despacho. La reversión consiste en retirar la ruta y el puerto. No se requiere migración.

### Persistencia y reconciliación de solicitudes de revisión

`MarketingTemplateReviewSubmission` conserva por comercio y WABA la clave lógica, el borrador y revisión de origen, el modo, el estado, una instantánea inmutable del contenido enviado y los identificadores remotos disponibles. La clave única por comercio hace idempotente el registro. Los reintentos de una simulación ya registrada devuelven su estado persistido. Si dos solicitudes completan la simulación en paralelo, PostgreSQL conserva la primera inserción por clave y ambas consultan el estado registrado. `GET /api/v1/marketing/whatsapp/template-drafts/:id/review-submissions` muestra el historial sin exponer la instantánea.

La operación interna de reconciliación solo actualiza solicitudes `REMOTE` que coincidan con comercio, WABA y clave, registra el estado y la fecha de conciliación, y no está expuesta como endpoint ni conectada a Meta. Los estados remotos quedan preparados para el siguiente adaptador. La migración aditiva `20261216010000_marketing_template_review_submissions` no modifica tablas existentes. Para revertir, retirar el historial y su servicio y eliminar la tabla nueva cuando ninguna instalación la utilice. El despacho y la integración remota continúan desactivados.

### Preparación local del payload de Meta

`toMetaTemplateCreatePayload` convierte el borrador validado a un cuerpo local para `POST /{WABA_ID}/message_templates`. Incluye categoría e idioma, texto de encabezado y cuerpo, ejemplos posicionales o nombrados y botones rápidos, URL fija y teléfono. El mismo cuerpo queda en `requestSnapshot` para que una futura integración no reconstruya la revisión desde un borrador que pudo cambiar. La función no realiza solicitudes HTTP. Los catálogos, Flows y carruseles siguen pendientes.

La documentación oficial consultada el 16 de diciembre de 2026 indica que crear una plantilla modifica el WABA y requiere `whatsapp_business_management`. La documentación publicada actualmente es Graph API `v27.0`, mientras el cliente existente mantiene `v26.0` como respaldo configurable. Este incremento no cambia esa configuración ni verifica credenciales o capacidades de cuentas reales. El catálogo consultable describe plantillas existentes, así que no se interpreta como una matriz de capacidades por cuenta. [Creación y parámetros de plantillas](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-hsm) · [Permisos y lectura del catálogo](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/) · [Versión más reciente y ciclo de vida de Graph API](https://developers.facebook.com/docs/graph-api/changelog/versions).

### Botones de enlace con sufijo variable

El editor guarda `URL_DYNAMIC` en la lista de botones existente, con `destination` como prefijo HTTPS terminado en `/` y `exampleSuffix` como muestra de un segmento de ruta. El prefijo excluye credenciales, consulta y fragmento. El sufijo de ejemplo admite letras ASCII, dígitos, guiones y guiones bajos. La consola compone la muestra como texto al editar y la conserva al duplicar. La API valida los campos al guardar.

El serializador local traduce el botón a `URL`, agrega `{{1}}` al final de `url` e incluye la URL completa de muestra en `example`. El sufijo pertenece al botón y es independiente de los marcadores y ejemplos de encabezado y cuerpo. El simulador requiere que la cuenta de prueba declare `dynamicUrlButtons`. La futura resolución del sufijo para despacho requiere un contrato propio. [Referencia de botones de Meta](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/)

El formato utiliza la columna JSON actual y conserva los botones fijos existentes. Para revertir la aplicación a una versión que desconozca `URL_DYNAMIC`, guardar previamente los borradores afectados con un enlace fijo o retirar el botón dinámico de esos borradores. Las instantáneas de las revisiones ya registradas conservan su contenido.

### Encabezados multimedia de borradores

`mediaHeader` admite `IMAGE`, `VIDEO` o `DOCUMENT`. El constructor representa la muestra sintética en la vista previa con el tipo de medio. Al guardar una selección multimedia se limpia el texto. La API rechaza un objeto con ambos formatos y PostgreSQL impide persistirlos juntos. Un cliente anterior que omita `mediaHeader` y envíe un encabezado vacío conserva el formato multimedia. Si envía texto, lo reemplaza. Enviar `mediaHeader: null` permite quitar el formato multimedia explícitamente.

Cada formato usa un identificador fijo de prueba en `HEADER.example.header_handle`. El simulador exige que la cuenta de prueba declare el formato. El editor no recibe URLs, archivos ni identificadores remotos, y el serializador no realiza cargas ni solicitudes HTTP. Los identificadores sintéticos solo sirven para la simulación. [Referencia de Meta sobre plantillas](https://developers.facebook.com/docs/graph-api/reference/whats-app-business-account/message_templates/)

La migración aditiva `20261224090000_marketing_draft_media_header` deja el campo nuevo en nulo para borradores existentes. Para revertir la aplicación, conservar la columna y la restricción y retirar o convertir previamente los encabezados multimedia de los borradores que una versión anterior vaya a editar.

### Autenticación con copia de código

El constructor de `AUTHENTICATION` usa una etiqueta de hasta 25 caracteres sin marcadores y una caducidad entera de 1 a 90 minutos. La vista previa en español muestra el ejemplo sintético `123456` y la recomendación de seguridad. La API valida la revisión guardada y bloquea la simulación si contiene texto personalizado, encabezados, pies, botones comunes, ejemplos de variables o vínculos. El simulador debe admitir la categoría.

La solicitud local incluye `BODY.add_security_recommendation`, `FOOTER.code_expiration_minutes` y un botón `OTP` de tipo `COPY_CODE`. El ejemplo queda en la consola y se excluye de la petición, la base de datos y el historial. [Ejemplo oficial de WhatsApp Cloud API](https://www.postman.com/meta/whatsapp-business-platform/documentation/wlk6lh4/whatsapp-cloud-api?entity=request-13382743-b662a241-2bc2-4f22-859c-0f6bff7348ff)

La migración `20261224100000_marketing_draft_otp` añade dos campos anulables y una restricción de caducidad. La edición conserva los ajustes omitidos y los limpia al cambiar de categoría. Los borradores antiguos de autenticación requieren revisión antes de simular. Para revertir, retirar la funcionalidad en la aplicación y conservar las columnas.

### Estados de plantillas por webhook firmado

El receptor de WhatsApp procesa `message_template_status_update` en entradas `whatsapp_business_account` tras verificar la firma del cuerpo original. La ruta general exige un único comercio con conexión válida para la cuenta y excluye conexiones manuales. La ruta manual exige coincidencia del emisor y la cuenta autenticados. El evento se aplica por ID remoto, nombre e idioma a la plantilla del catálogo y a solicitudes `REMOTE` identificadas, cuando el estado existe en su contrato. Las revisiones simuladas quedan fuera. El código de rechazo se conserva únicamente para `REJECTED`.

La migración `20261224110000_marketing_template_status` registra el último evento aceptado por comercio, WABA e ID remoto. La transacción usa los bloqueos de comercio y cuenta. Descarta duplicados, eventos anteriores a la última sincronización o al último estado y entregas sin correspondencia. En el mismo segundo prevalece un estado restrictivo frente a una aprobación y se conserva el primer estado restrictivo. El catálogo mantiene la fecha de sincronización manual. Cuando un webhook llega durante una consulta del catálogo, la respuesta incorpora el estado del evento para las plantillas coincidentes.

Las pruebas utilizan cuerpos sintéticos firmados localmente. La compatibilidad con entregas reales sigue pendiente. Para revertir, retirar la rama de ingesta y la combinación de estados en la sincronización, conservando la tabla y los estados registrados.

### Calidad de plantillas por webhook firmado

Las rutas de WhatsApp aceptan `message_template_quality_update` con el mismo alcance y verificación de firma que los cambios de estado. El receptor usa `new_quality_score` y admite `GREEN`, `YELLOW`, `RED` y `UNKNOWN`. La plantilla debe existir en el catálogo y coincidir en comercio, WABA, ID remoto, nombre e idioma. La consola lee el valor de `quality_score.score` al consultar el catálogo guardado.

La migración `20261224120000_marketing_template_quality` conserva la última valoración y las fechas de ocurrencia y recepción por plantilla. La transacción descarta entregas antiguas y duplicadas. Ante eventos del mismo segundo aplica la prioridad local `RED`, `UNKNOWN`, `YELLOW`, `GREEN`. El valor anterior declarado en el evento es informativo. La sincronización manual incorpora los cambios recibidos durante la consulta y mantiene el orden de los estados independiente del de la calidad.

Para revertir, retirar la rama de calidad y su combinación durante la sincronización. La tabla y los valores ya guardados se pueden conservar. El contrato se verificó con entregas sintéticas y la compatibilidad con el proveedor queda pendiente de pruebas autorizadas.

### Reclasificación de plantillas

El receptor de webhooks firmados añade `template_category_update` con `new_category`. El catálogo actualiza la categoría efectiva por comercio, WABA, ID, idioma y nombre. La migración `20261224130000_marketing_template_category_change` guarda el último evento, con orden independiente del estado y la calidad. En un empate conserva el primer valor. La sincronización incorpora los eventos recibidos durante la consulta. Las pruebas son sintéticas.

### Motor inicial de audiencias

La API administrativa `/marketing/audiences` reutiliza la agrupación de perfiles de Clientes, incluyendo identidades con vínculos verificados y pedidos. Admite grupos AND, OR y exclusiones, nombre, canal, pedidos pagados, recencia de compra y actividad, pagos pendientes y gasto por moneda. El árbol está limitado en profundidad y tamaño de grupo y se valida mediante operadores permitidos.

La vista previa devuelve recuentos y hasta 25 claves de clientes. La estimación de destinatarios se limita a conversaciones de WhatsApp conectadas con consentimiento promocional explícito vigente y deduplica la clave de destinatario. El snapshot guarda claves de clientes, claves elegibles, reglas y revisión. Los envíos siguen desactivados. La implementación utiliza la agregación actual del CRM en memoria, cuyo procesamiento por lotes es un trabajo pendiente de escalabilidad.

### Constructor visual de segmentos anidados

El editor de audiencias representa cada grupo con coincidencia de todas (AND) o cualquier condición (OR). La exclusión se aplica a condiciones y grupos con un nodo `not`. El constructor conserva el árbol al editar, admite hasta ocho hijos por grupo y verifica la profundidad máxima de cinco niveles del contrato existente, incluyendo exclusiones. Al guardar una audiencia existente envía su revisión mediante PUT. Un conflicto conserva el formulario y pide volver a consultar la lista.

### Audiencias estáticas y consultas por lotes

El campo `rules` admite una selección estática mediante `{ members: [...] }` en la raíz. La API acepta hasta 1000 claves, elimina duplicados y comprueba que los miembros pertenezcan al comercio al guardar. La vista previa y el snapshot intersectan la selección con los perfiles vigentes. Las audiencias dinámicas mantienen su contrato. La búsqueda paginada devuelve claves y nombres del CRM sin exponer teléfonos ni correos.

La comprobación de elegibilidad consulta conversaciones y consentimientos en lotes de 250 con una lectura repetible. PostgreSQL selecciona solo el último evento de cada destinatario y conserva la precedencia de la revocación. La agrupación inicial del CRM lee lotes de 250 por cursor dentro de una transacción de lectura repetible. Conserva en memoria los grupos y vínculos necesarios para resolver identidades y compras entre páginas. El incremento reutiliza las tablas existentes.

## Referencias funcionales

Consulta del 12 de diciembre de 2026. Shopify separa configuración, campañas e informes de atribución. Klaviyo ofrece segmentación por consentimiento de canal. Manychat modela automatizaciones con disparadores, condiciones y acciones. Agopify adopta estos patrones de dominio con navegación y componentes propios. [Shopify Marketing](https://help.shopify.com/en/manual/promoting-marketing/create-marketing) · [Segmentación de Klaviyo](https://help.klaviyo.com/hc/en-us/articles/19514751281307) · [Reglas de Manychat](https://help.manychat.com/en/articles/17742070-how-to-set-custom-rules-with-triggers-conditions-and-actions)

WhatsApp exige opt-in para contactar. La plataforma distingue la API de mensajería de la administración de activos y plantillas. El precio depende de mercado, categoría y entrega. El código existente usa `META_GRAPH_VERSION` con valor de respaldo `v26.0`. La capacidad real de una cuenta sigue pendiente de verificación en un entorno seguro autorizado. [Política de WhatsApp](https://whatsappbusiness.com/policy/) · [Documentación de la plataforma](https://developers.facebook.com/documentation/business-messaging/whatsapp/about-the-platform) · [Tarifas de WhatsApp](https://whatsappbusiness.com/products/platform-pricing/)

Para las fases posteriores, Wati separa entrega, lectura e interacción. Respond.io usa segmentos dinámicos del CRM para seleccionar destinatarios. HubSpot define el tipo de conversión en cada reporte de atribución. Brevo permite consultar bajas según el canal. Estos patrones informan los contratos de destinatarios, exclusiones y métricas del roadmap. [Analítica de Wati](https://support.wati.io/en/articles/11463454-how-to-view-campaign-analytics) · [Segmentos de Respond.io](https://respond.io/help/contacts/segments) · [Atribución de HubSpot](https://knowledge.hubspot.com/reports/create-attribution-reports?gn=1) · [Bajas en Brevo](https://help.brevo.com/hc/en-us/articles/9787985972498-View-your-unsubscribed-contacts)
