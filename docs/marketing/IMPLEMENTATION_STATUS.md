# Estado de implementación de Agopify Marketing

**24 de diciembre de 2026 · Fase 1 cerrada en local · Fase 2 en curso**

El espacio de Marketing y sus controles de WhatsApp requieren un plan activo desde Crece y la habilitación de la función en Agopify. La consulta de consentimiento y el registro manual de bajas conservan el acceso desde Crece. El borrado individual de evidencia está disponible para dueños y administradores en cualquier plan. El despacho promocional permanece desactivado.

Fase 0 documentada en [Arquitectura](ARCHITECTURE.md). El orden y los criterios de salida se mantienen en la [especificación maestra](MASTER_IMPLEMENTATION_SPEC.md#46-roadmap-obligatorio-de-implementación).

## Implementado

- Módulo y API de resumen de solo lectura en `apps/api/src/marketing`. Usa RBAC de negocio y deriva el tenant de la sesión.
- Ruta y navegación de consola en `apps/console/src/app/features/marketing`. Muestra el número de emisores conectados y el estado de envíos, con estados de carga, error, acceso restringido y desactivación.
- El plan activo del comercio determina el acceso al resumen, el consentimiento y los controles. La comprobación usa el catálogo de planes existente. El despacho siempre devuelve `DENY`.
- Consentimiento promocional de WhatsApp sobre la identidad existente de la conversación. Incluye captura explícita desde el webhook firmado, baja manual con RBAC, auditoría y control de duplicados y eventos fuera de orden. La migración aditiva es `20261212220000_marketing_consent`. El contrato y la reversión se documentan en [Arquitectura](ARCHITECTURE.md#consentimiento-promocional-de-whatsapp).
- Controles por comercio y emisor de WhatsApp, inicialmente en pausa, con auditoría transaccional. La inspección combina el interruptor global del canal, las pausas, la suspensión del comercio, el estado local del número y el bloqueo fijo de despacho. Contrato y migración en [Arquitectura](ARCHITECTURE.md#controles-de-marketing-y-capacidades-de-whatsapp).
- Sin campañas activas, procesos de envío de Marketing, llamadas a proveedores o automatizaciones externas.

## Verificación

- Línea base anterior a los cambios. Build de API y consola aprobados. Dos pruebas de Clientes aprobadas. La consola ya advertía presupuestos de bundle y estilos.
- Los builds de API, web, consola y tienda terminaron. La primera compilación de consola detectó dos estados vacíos sin la entrada requerida `body`. Se corrigió y se verificó la compilación.
- Las 707 pruebas unitarias de API pasaron, incluidas las seis de Marketing. Pasaron el chequeo de tipos de API, ESLint del módulo y su prueba de integración, y las suites focalizadas de la página Marketing y la navegación de consola.
- Se actualizó la expectativa de navegación para incluir Marketing y la suite focalizada pasó. La última ejecución completa de consola registró 446 pruebas aprobadas y cuatro fallos fuera del incremento, dos de Productos, uno de guardado de perfil del vendedor y un timeout de Métricas.
- Los controles generales de consola tienen incidencias fuera de Marketing. `check:console-typography` señala dos declaraciones de Productos. `tsc --noEmit -p apps/console/tsconfig.app.json` señala errores en autenticación, Mensajes, simulador del vendedor y el servicio de notificaciones visuales. El build Angular sí pasó.
- Docker aplicó las 38 migraciones existentes en `agopify_test`. La prueba de Marketing pasó en la suite de integración y volvió a pasar con PostgreSQL temporal en un proyecto Docker separado. Verifica que el conteo distingue dos comercios y excluye números desconectados, sin identificador o de otro canal.
- La suite completa de integración terminó con 22 suites aprobadas y seis fallidas. Durante la ejecución se perdió la conexión a `test-postgres:5432`. Los controles generales de integración y consola quedan abiertos.

## Verificación del incremento de consentimiento

- Línea base de Marketing reejecutada antes de los cambios, seis pruebas aprobadas.
- Pasaron el build y el chequeo de tipos de API, 22 pruebas focalizadas de Marketing, Conversaciones y Canales, y ESLint en el módulo y las pruebas propias de Marketing.
- PostgreSQL temporal aplicó las 39 migraciones. Pasaron las dos pruebas de integración focalizadas de resumen y consentimiento. Cubren aislamiento, permisos, evidencia explícita, duplicados y precedencia de revocación.
- La prueba HTTP del webhook pasó en otro PostgreSQL temporal. Rechaza la petición sin firma, registra alta y baja firmadas, deduplica la entrega repetida y confirma cero mensajes salientes con transporte simulado.
- `npm run test:docker` terminó correctamente en esta ejecución. Pasaron 707 pruebas unitarias y 225 de integración, con tres omitidas. La suite general de API supera el fallo de conectividad de la ejecución anterior. Los resultados de consola corresponden al incremento previo.

## Verificación del incremento de controles

- Pasaron el build y el chequeo de tipos de API, ESLint de Marketing y 19 pruebas focalizadas de Marketing y configuración.
- `npm run test:docker` aplicó las 40 migraciones en PostgreSQL aislado. Pasaron 707 pruebas unitarias y 226 de integración, con tres omitidas. La prueba HTTP de controles verifica valores iniciales, rechazo de roles y emisores ajenos, validación booleana, auditoría bajo reintentos concurrentes y bloqueo de despacho con ambas pausas levantadas.
- Marketing usa el megáfono del registro compartido en navegación y página. Métricas conserva el gráfico de barras. Pasaron el build de consola con las advertencias de presupuesto ya registradas y 29 pruebas focalizadas de navegación y Marketing.

## Interfaz administrativa de pausas

- Marketing reutiliza el listado de Canales y la API auditada de controles. Los administradores eligen un emisor de WhatsApp, consultan los bloqueos y pueden cambiar la pausa del comercio o del emisor. La interfaz vuelve a consultar el servidor después de cada intento de escritura. La consulta de la pausa del comercio requiere seleccionar un emisor existente.
- Pasaron el build de consola, 29 pruebas focalizadas de consola y seis pruebas unitarias de Marketing en API. El chequeo global de tipografía continúa señalando dos reglas de Productos. El chequeo directo de TypeScript mantiene los errores registrados en autenticación, Mensajes, simulador del vendedor y notificaciones visuales. La revisión visual en navegador queda pendiente.

## Captura continua de bajas

- El webhook firmado conserva las bajas promocionales con Marketing desactivado. Al reactivar la consulta, la baja bloquea el despacho. El flujo reutiliza el historial existente y su deduplicación.
- Pasaron el build y el chequeo de tipos de API, 22 pruebas focalizadas y ESLint sobre la prueba actualizada del resumen. Se ajustó esa prueba a la dependencia existente de límites de plan.
- La suite Docker completa se detuvo al generar Prisma. La ejecución focalizada con las dependencias de la imagen aplicó las 41 migraciones existentes en PostgreSQL temporal y confirmó que la baja firmada se conserva, que la petición sin firma se rechaza y que se generan cero mensajes salientes.

## Acceso según el plan

- El resumen, los controles y la administración del consentimiento se habilitan desde Crece activo. Las bajas verificadas se conservan en cualquier plan. Pasaron el build de API, 29 pruebas unitarias focalizadas y 21 pruebas de integración en PostgreSQL temporal.

## Conciliación de bajas históricas

- La revisión de Fase 1 confirmó la navegación con acceso de administración, la API de resumen, el consentimiento por destinatario, los controles auditados y el bloqueo fijo de despacho. Las capacidades del emisor continúan basadas en su estado local.
- La ingesta concilia una baja histórica ante una reentrega firmada que coincide con el mensaje original. Aplica en cualquier plan. La escritura reutiliza el historial y su clave única, incluso ante reintentos concurrentes. No hay migración nueva ni cambios en los contratos públicos. La reversión consiste en retirar la rama de conciliación y conservar el historial registrado.
- Pasaron el build y el chequeo de tipos de código de producción de API, 51 pruebas focalizadas de API y 30 de Marketing y navegación en consola. El chequeo amplio de tipos sigue abierto por errores fuera del incremento en pruebas de agentes, catálogo, Sales Engine e invitaciones. ESLint reportó 21 incidencias preexistentes de formato en Marketing y sus pruebas, además de incidencias de formato y reglas en los archivos de Conversaciones y recordatorios.
- `npm run test:docker` aplicó las 41 migraciones existentes en PostgreSQL aislado. Pasaron 704 pruebas unitarias y 227 de integración, con tres omitidas. La nueva prueba HTTP rechazó una entrega sin firma, descartó coincidencias parciales y registró una sola baja ante dos reentregas concurrentes. Verificó la fecha original, un solo mensaje entrante y cero envíos con el transporte simulado.

## Retención, borrado y verificación de consola

- El dueño o administrador puede retirar las referencias de evidencia de un destinatario de WhatsApp mediante la API, incluso después de un cambio de plan. La baja conserva su efecto y una reentrega del mismo evento queda deduplicada. Las altas sin evidencia vigente pasan a desconocido. La migración `20261213040000_marketing_evidence_retention` y el contrato están en [Arquitectura](ARCHITECTURE.md#retención-y-borrado-individual).
- La retención automática admite un plazo de hasta 3650 días. La configuración de ejemplo deja el barrido desactivado con 0. No se aplicaron migraciones ni se cambiaron configuraciones en producción.
- Verificación en Edge con el build de consola y API simulada local. Tema claro y oscuro en 1440 × 1000 y 390 × 844. Las cuatro capturas se revisaron visualmente. El contenido no desborda horizontalmente y cada vista permitió cargar emisores, seleccionar un número, modificar la pausa y ver la confirmación con los envíos desactivados. Pasaron las 30 pruebas focalizadas de Marketing y navegación.
- Pasaron los cuatro builds del monorepo, el chequeo de tipos de producción de API, ESLint de Marketing y sus pruebas, y la validación de las plantillas de entorno. Se verificó además la migración sobre dos registros sintéticos existentes en PostgreSQL aislado. La migración completó la huella de deduplicación del mensaje y el borrado conservó la supresión de la baja.
- La primera integración de retención detectó que la restricción anterior exigía preservar las referencias de evidencia. La migración nueva valida ahora tanto el estado intacto como el borrado. La segunda ejecución completa de `npm run test:docker` aplicó las 42 migraciones y pasó 704 pruebas unitarias y 228 de integración, con tres omitidas. Las pruebas de consentimiento verificaron aislamiento entre comercios, roles, borrado idempotente incluso después de un cambio de plan, expiración y conservación de bajas y deduplicación.
- Los chequeos globales conservan incidencias preexistentes. TypeScript amplio de API señala pruebas de agentes, catálogo, Sales Engine e invitaciones. En consola se mantienen las advertencias de presupuesto, las reglas de tipografía de Productos y los errores directos de TypeScript de autenticación, Mensajes, simulador del vendedor y notificaciones visuales.

La Fase 1 cumple el criterio de salida en local. El resumen, el consentimiento y las pausas están aislados por comercio, el borrado y la retención son verificables, y el despacho real permanece bloqueado.

## Fase 2 · Adaptador de catálogo de plantillas

- El cliente Meta ya permite leer el catálogo del WABA con estados remotos, categoría efectiva, componentes, formato de variables, calidad y motivo de rechazo cuando estén disponibles. Se reutilizan la conexión, la versión de Graph y la paginación del cliente existente. La lectura de Conversaciones conserva el filtro de aprobadas.
- La consulta de catálogo devuelve el resultado completo o un error. Se reconstruyen las páginas en Graph, se bloquean redirecciones y se deduplica por ID remoto. Los fixtures locales cubren estados fuera de aprobación, paginación, respuestas inválidas y errores de permisos sin exponer el diagnóstico privado. El [contrato del adaptador](ARCHITECTURE.md#adaptador-de-catálogo-de-plantillas-de-whatsapp) documenta el límite de tiempo y las dependencias de autorización.
- Este incremento no requiere migraciones ni incorpora una ruta, sincronización automática o escritura en Meta. El adaptador se verificó con transporte simulado. No se consultaron cuentas reales ni se activaron envíos.
- Pasaron el build y el chequeo de tipos de producción de API, 23 pruebas focalizadas y las 707 pruebas unitarias locales. ESLint no detectó incidencias en las líneas modificadas. Los dos archivos completos conservan 67 incidencias previas.
- La suite Docker del adaptador aplicó las 42 migraciones y pasó 707 pruebas unitarias y 228 de integración, con tres omitidas.

## Fase 2 · Sincronización manual del catálogo

- Marketing expone consulta de la última instantánea y sincronización manual para dueños y administradores con plan desde Crece. Resuelve la cuenta de WhatsApp a partir de un canal conectado del comercio autenticado. La lectura de la instantánea es local y la sincronización usa el adaptador GET existente.
- La migración aditiva `20261213050000_marketing_template_catalog` guarda un catálogo por comercio y WABA con plantillas deduplicadas por ID remoto. Una respuesta exitosa reemplaza la instantánea completa. Los errores de Meta y las respuestas de sincronizaciones anteriores conservan la instantánea más reciente.
- El contrato informa que la API permite lectura local y sincronización manual y que el despacho permanece desactivado. [Contrato y reversión](ARCHITECTURE.md#sincronización-manual-del-catálogo)
- Pasaron el build de API, el chequeo de tipos de producción y el lint de los archivos nuevos. `npm run test:docker` generó Prisma y aplicó las 43 migraciones en PostgreSQL aislado. Pasaron 707 pruebas unitarias y 229 de integración, con tres omitidas. La nueva prueba HTTP verificó roles, aislamiento de dos comercios con el mismo WABA, catálogo compartido por emisores del mismo comercio, ausencia de credenciales en la respuesta, preservación ante fallo remoto y protección frente a respuestas fuera de orden. Meta se simuló localmente. No se realizaron operaciones productivas ni envíos.

## Fase 2 · Catálogo de plantillas en la consola

- La sección de Marketing reutiliza el selector de emisores para consultar el catálogo guardado y los controles de pausa. Muestra nombre, idioma, categoría efectiva, estado remoto, calidad y motivo de rechazo cuando están disponibles. La lista se amplía en grupos de 20.
- La selección consulta la instantánea local. «Sincronizar plantillas» ejecuta la operación manual existente. La sección indica última sincronización, primera consulta, catálogo vacío, carga, éxito y errores recuperables. Una sincronización fallida conserva la lista y la fecha visibles.
- Pasaron el build de consola, 31 pruebas focalizadas de Marketing y navegación, y las 455 pruebas de la suite completa en 56 archivos. Los chequeos directos de TypeScript y tipografía continúan señalando los problemas preexistentes de Autenticación, Mensajes, simulador del vendedor, notificaciones visuales y Productos. Siguen las advertencias de presupuesto conocidas.
- Se verificó el build de consola en Edge, en claro y oscuro a 1440 × 1000 y 390 × 844, con API local simulada. En las cuatro configuraciones se seleccionó un emisor, se recuperó una sincronización fallida y se revisó la lista con el despacho desactivado y sin desbordes horizontales. Este incremento no cambia el contrato del servidor ni requiere migraciones.

## Fase 2 · Búsqueda, filtros y orden del catálogo

- La consola busca por nombre con equivalencia entre espacios y guiones bajos e ignora mayúsculas y tildes. Combina estado y categoría efectiva y ordena por nombre en ambas direcciones. El conteo y la ampliación en grupos de 20 operan sobre los resultados filtrados.
- La consulta, los filtros y el orden se conservan en la URL. «Limpiar filtros» mantiene el orden elegido. La vista distingue un catálogo vacío de una búsqueda sin coincidencias. Los controles operan sobre el catálogo guardado, sin solicitar una sincronización.
- Pasaron el build de consola, 32 pruebas focalizadas y la suite completa de 456 pruebas en 56 archivos. En Edge con API local simulada se verificaron la restauración desde la URL, el orden, la búsqueda, la ausencia de coincidencias y la limpieza en temas claro y oscuro a 1440 × 1000 y 390 × 844, sin desbordes horizontales. Los chequeos globales de TypeScript y tipografía mantienen las incidencias preexistentes registradas. El incremento no modifica permisos, contratos de servidor ni migraciones.

## Fase 2 · Borradores locales de plantillas

- Dueños y administradores de comercios habilitados con plan activo desde Crece pueden listar, crear y editar borradores desde Marketing. El formulario permite preparar nombre, idioma, categoría solicitada y cuerpo de texto. Puede guardar el cuerpo vacío y conserva su contenido si falla una edición.
- La migración aditiva `20261213060000_marketing_template_drafts` aísla los borradores por comercio. La unicidad por nombre e idioma y la revisión del borrador protegen los guardados concurrentes. La preparación es independiente de un emisor y del catálogo remoto. [Contrato y reversión](ARCHITECTURE.md#borradores-locales-de-plantillas)
- Pasaron el chequeo de tipos de producción de API, ESLint de los archivos nuevos y cuatro pruebas focalizadas de Marketing. En Edge con API local simulada se verificó creación y edición en claro y oscuro, a 1440 × 1000 y 390 × 844, sin desbordes horizontales. Los chequeos globales de consola mantienen las incidencias preexistentes de tipografía y TypeScript registradas.
- Pasaron los cuatro builds y la suite completa de consola en 57 archivos. Docker aplicó las 44 migraciones en PostgreSQL aislado y pasaron 707 pruebas unitarias y 230 de integración, con tres omitidas. La prueba HTTP de borradores verificó roles, plan, validación de datos, unicidad por comercio, aislamiento, rechazo de una edición concurrente y separación del catálogo remoto. No se consultó Meta ni se realizaron envíos u operaciones en producción.

## Fase 2 · Duplicación y eliminación de borradores

- Duplicar abre el formulario de creación con los datos del original y un nombre sugerido editable. La copia se crea al guardar. Eliminar reutiliza el diálogo de confirmación de la consola y exige la revisión visible para evitar borrar una edición más reciente. El resumen, el catálogo remoto y las capacidades de despacho siguen bajo los contratos existentes.
- La API reutiliza los permisos de gestión de borradores, el alcance por comercio y la tabla local. El incremento no añade migraciones. [Contrato](ARCHITECTURE.md#borradores-locales-de-plantillas)
- Pasaron los builds de API y consola, el chequeo de tipos de producción de API, ESLint de los archivos de API tocados y las 459 pruebas de consola. La prueba de interfaz cubre copia, cancelación y confirmación del borrado. La verificación de este incremento se hizo mediante pruebas automatizadas. Los chequeos directos de TypeScript y tipografía de consola mantienen las incidencias preexistentes.
- Docker aplicó las 44 migraciones existentes en PostgreSQL aislado. Pasaron 707 pruebas unitarias y 230 de integración, con tres omitidas. La prueba HTTP verificó el rechazo por rol, revisión antigua y comercio ajeno, además del borrado exitoso y la respuesta al repetirlo. La prueba operó solo con datos sintéticos locales.

## Fase 2 · Constructor de texto y vista previa

- El formulario de borradores incorpora encabezado y pie opcionales y una vista previa en vivo de las tres partes de texto. La duplicación conserva las partes guardadas. El editor muestra los marcadores de variables como texto literal.
- La migración aditiva `20261213070000_marketing_draft_text_components` conserva los borradores existentes. Los clientes anteriores pueden seguir editando el cuerpo y omitir los campos nuevos. [Contrato](ARCHITECTURE.md#borradores-locales-de-plantillas)
- Pasaron la suite de consola con 459 pruebas, el chequeo de tipos de producción de API y ESLint focalizado. La prueba de interfaz comprobó la actualización en vivo de los tres campos. La revisión de este incremento en consola fue automatizada. Los chequeos globales de TypeScript y tipografía mantienen incidencias preexistentes fuera de Marketing.
- Pasaron los cuatro builds y la suite Docker con 707 pruebas unitarias y 230 de integración, con tres omitidas. Docker generó Prisma y aplicó las 45 migraciones en PostgreSQL aislado. La prueba HTTP verificó el límite de longitud y que un cliente anterior conserve encabezado y pie al editar el cuerpo. La generación directa en Windows reportó un bloqueo al reemplazar la DLL de Prisma. Todas las operaciones de prueba usaron datos locales.

## Fase 2 · Botones y ejemplos de variables

- El constructor local admite hasta tres botones de respuesta rápida, enlace HTTPS fijo o llamada internacional. La vista previa presenta sus etiquetas como elementos de muestra.
- Los ejemplos de variables posicionales y nombradas se guardan con el borrador. La vista previa sustituye los marcadores del encabezado y cuerpo que tienen ejemplo y muestra literalmente los demás. Duplicar conserva ambos conjuntos.
- La migración aditiva `20261213080000_marketing_draft_buttons_examples` inicializa listas vacías para los borradores existentes. Omitir una lista en una edición conserva su contenido y enviar una lista vacía lo retira. [Contrato](ARCHITECTURE.md#borradores-locales-de-plantillas)
- Pasaron los builds de API en Docker y consola en Windows, el chequeo de tipos de API en Docker, ESLint focalizado y 56 pruebas de Marketing y Productos en el reintento. La suite completa de consola registró 458 aprobadas y un timeout en Productos que pasó en el reintento. La revisión de la vista previa fue automatizada.
- La suite Docker general aprobó 707 pruebas unitarias, pero su ejecución de integración terminó con 27 suites fallidas. En un proyecto Docker separado se aplicaron las 47 migraciones y pasó la prueba HTTP de borradores. Verificó persistencia, compatibilidad con clientes anteriores y rechazo de enlaces HTTP. La ejecución general de integración sigue pendiente de una corrida limpia. Todas las pruebas usaron infraestructura local.

## Fase 2 · Validación local para revisión

- Se confirmó en el código que el incremento anterior ya persiste botones y ejemplos, conserva las listas al omitirlas en una edición y las reutiliza en la vista previa y la duplicación. Se reutilizó ese contrato sin migraciones adicionales.
- «Validar» consulta la revisión guardada y muestra errores bloqueantes, advertencias y recomendaciones. La consulta reutiliza los permisos de dueños y administradores, el plan y el alcance por comercio. Si la revisión cambió, la consola pide actualizar la lista. Se pueden seguir guardando borradores incompletos.
- Las reglas son locales y se aplican al constructor de texto actual. La consulta no modifica datos ni usa el proveedor. [Contrato, alcance y reversión](ARCHITECTURE.md#validación-local-de-borradores)
- Pasaron los cuatro builds, el chequeo de tipos de producción de API, ESLint focalizado, 15 pruebas focalizadas de API y las 464 pruebas de consola en 57 archivos. Docker aplicó las 47 migraciones y aprobó las 711 pruebas unitarias. La verificación de interfaz de este incremento fue automatizada. Los chequeos directos de tipografía y TypeScript de consola y el chequeo de tipos de API con pruebas reprodujeron los hallazgos previos fuera de Marketing.
- La corrida completa de `npm run test:docker` aprobó las 32 suites de integración, con 231 pruebas aprobadas y tres omitidas. Esto cierra la verificación general pendiente del incremento de botones y ejemplos. La prueba HTTP de borradores confirmó el resultado por revisión, la respuesta sin caché, el rechazo por rol y el aislamiento entre comercios. Las pruebas se ejecutaron con infraestructura local y datos sintéticos.

## Fase 2 · Vínculos de variables con fuentes del comercio

- El editor guarda, edita y duplica vínculos por variable independientes de los ejemplos de revisión. Admite nombre del cliente, datos de producto, pedido, carrito, pago, seguimiento, cupón, comercio y metacampos de producto.
- La comprobación contextual de solo lectura verifica la revisión guardada y los registros del comercio. Rechaza contextos incompatibles y pagos de suscripción. Informa variables resueltas, sin vínculo o con fuente no disponible, sin devolver los valores. El endpoint se verificó mediante pruebas HTTP. La selección de vínculos está en el editor y la comprobación de registros concretos se expone por API.
- La migración aditiva `20261214020000_marketing_draft_variable_bindings` inicializa los borradores existentes con una lista vacía y conserva los vínculos al editar desde clientes anteriores. [Contrato y reversión](ARCHITECTURE.md#vínculos-y-comprobación-por-contexto)
- Pasaron los cuatro builds, el chequeo de tipos de producción de API, ESLint focalizado y las 464 pruebas de consola en 57 archivos. Los chequeos globales de tipos de API con pruebas, tipos de consola y tipografía reprodujeron incidencias previas fuera de Marketing. La verificación del editor fue automatizada porque el navegador integrado no alcanzó el servidor simulado local.
- Docker generó Prisma, aplicó las 48 migraciones a `agopify_test` y aprobó las 711 pruebas unitarias. La generación directa de Prisma en Windows volvió a encontrar la DLL bloqueada. Las pruebas se ejecutaron con datos sintéticos y el despacho real siguió desactivado.
- La primera integración detectó campos monetarios obligatorios ausentes en una línea del pedido sintético y dos tiempos de espera en Seguridad de cuenta. Se corrigió el fixture y se repitieron las suites en una base aislada nueva. Pasaron las 32 suites en dos grupos, con 232 pruebas aprobadas y tres omitidas. Se verificaron las fuentes disponibles, los permisos, el aislamiento por comercio, la revisión obsoleta, los contextos incompatibles y la conservación de vínculos al editar desde clientes anteriores.

## Fase 2 · Biblioteca comercial de plantillas

- La sección de borradores ofrece quince modelos editables para operaciones de compra, seguimiento, recuperación, promociones y posventa. Cada opción muestra la categoría sugerida, la vista previa con ejemplos, una recomendación y una restricción de uso. Autenticación figura como caso de uso pendiente del formato de WhatsApp correspondiente.
- «Usar modelo» prepara un borrador nuevo con ejemplos y vínculos existentes. El usuario puede personalizarlo antes de guardar. La consola reutiliza los permisos, el alcance por comercio y la validación local de borradores. [Arquitectura y reversión](ARCHITECTURE.md#biblioteca-comercial-de-plantillas)
- La revisión del incremento previo confirmó en código la persistencia y la duplicación de vínculos, así como la comprobación contextual por revisión. La navegación oculta Marketing para Crece, aunque la API mantiene acceso desde ese plan cuando la función está habilitada. La discrepancia está registrada en el mapa de contexto.
- Pasaron los builds de consola y web, el lint de consola, las seis pruebas focalizadas y las 468 pruebas de consola en 57 archivos. El chequeo directo de tipos y el de tipografía reprodujeron las incidencias registradas fuera de Marketing. La revisión en navegador quedó pendiente por tiempo de espera al abrir el servidor simulado local. Este incremento es de consola y no añade migraciones.
- `npm run test:docker` generó Prisma y aplicó las 49 migraciones del repositorio en PostgreSQL aislado. Pasaron 713 pruebas unitarias y 233 de integración en las 32 suites, con tres omitidas. La nueva corrida confirmó los casos existentes de vínculos por contexto, roles, aislamiento comercial y bloqueo de despacho. No se realizaron comunicaciones reales ni operaciones productivas.

## Fase 2 · Envío simulado a revisión

- La API permite probar el envío de una revisión guardada mediante un proveedor simulado inyectado en la suite HTTP. Comprueba permisos, plan, revisión, emisor del comercio, validación local y capacidad simulada para la categoría y el formato. Los reintentos de una revisión para el mismo WABA comparten la clave de simulación.
- Los resultados pendientes y rechazados se identifican como simulaciones. El módulo de la aplicación devuelve 503 sin el proveedor de prueba. Este incremento no añade migraciones ni una acción en consola. El borrador, el catálogo y el bloqueo de despacho conservan su estado. [Contrato y reversión](ARCHITECTURE.md#envío-simulado-de-borradores-a-revisión)
- Pasaron el build y el chequeo de tipos de producción de API, ESLint y Prettier focalizados, y las ocho pruebas unitarias focalizadas. La integración HTTP pasó con datos sintéticos y PostgreSQL aislado. Verificó acceso, aislamiento, revisión obsoleta, validación bloqueante, capacidad simulada, reintentos concurrentes, resultados pendientes y rechazados, y errores sin diagnósticos privados.
- Docker aplicó las 49 migraciones existentes y aprobó las 713 pruebas unitarias. La corrida general de integración pasó 31 de 32 suites, con 233 pruebas aprobadas, tres omitidas y un fallo en `catalog-scale`. Al repetir Marketing y `catalog-scale` en una base aislada nueva pasaron las seis suites y las 12 pruebas seleccionadas. No hubo llamadas a Meta real ni operaciones productivas.

## Fase 2 · Persistencia y reconciliación de solicitudes de revisión

- Las presentaciones simuladas se guardan por comercio, WABA, borrador y revisión con clave idempotente, modo, estado e instantánea del contenido enviado. Un reintento devuelve el estado persistido. El historial por borrador omite la instantánea y queda limitado al dueño o administrador con el acceso vigente de Marketing.
- Se añadió un punto interno de reconciliación que solo actualiza solicitudes `REMOTE` con coincidencia de comercio, WABA y clave. Registra estado, identificador remoto y fecha. No hay ruta de reconciliación, llamadas a Meta ni proveedor remoto. La migración aditiva es `20261216010000_marketing_template_review_submissions`. [Contrato y reversión](ARCHITECTURE.md#persistencia-y-reconciliación-de-solicitudes-de-revisión).
- La prueba HTTP quedó ampliada para cubrir persistencia, historial, privacidad de la instantánea, RBAC y rechazo de una cuenta WABA distinta. La compilación de API, la validación del esquema Prisma y ESLint focalizado pasaron. La prueba unitaria focalizada pasó con cuatro casos y `git diff --check` no reportó errores.
- `npm run test:docker` no pudo iniciar porque Docker rechazó el acceso al bloqueo local de Buildx. La integración PostgreSQL no se ejecutó y la migración no se aplicó. No se consultaron cuentas reales, no se habilitó envío y no se realizaron operaciones productivas.

## Fase 2 · Preparación local del payload para Meta

- La auditoría confirmó que no hay en la API oficial una matriz consultable de categorías y formatos habilitados por WABA. El catálogo lista las plantillas existentes, por lo que no se infieren capacidades de cuenta a partir de sus resultados.
- `toMetaTemplateCreatePayload` arma el cuerpo oficial de creación para las funciones actuales del editor y guarda esa representación en la instantánea de cada revisión simulada. Cubre ejemplos posicionales y nombrados, encabezado y pie de texto, y los tres tipos de botón disponibles. Rechaza JSON persistido malformado y ejemplos que falten. No realiza solicitudes HTTP. Los formatos de autenticación, multimedia y componentes avanzados siguen pendientes.
- La documentación oficial consultada el 16 de diciembre de 2026 publica Graph API `v27.0`. El cliente de Agopify conserva el respaldo configurable `v26.0`; este cambio no altera la versión global ni valida cuentas reales. El POST de creación requiere modificar el WABA y el permiso `whatsapp_business_management`, así que no se conectó ni activó un adaptador remoto. [Detalle y fuentes](ARCHITECTURE.md#preparación-local-del-payload-de-meta).
- Pasaron las cuatro pruebas unitarias del serializador, las 12 pruebas unitarias de Marketing, ESLint focalizado, el build de API y la validación del esquema Prisma. La prueba HTTP de persistencia fue ampliada para inspeccionar el payload guardado. En esa corrida, el acceso al bloqueo de Buildx impidió ejecutar `npm run test:docker`. La aplicación de la migración y la integración se verificaron en el incremento siguiente.

## Fase 2 · Botones de enlace con sufijo variable

- Se verificó el incremento anterior en el código y por HTTP. La migración de solicitudes de revisión se aplicó en PostgreSQL 16 aislado. Las pruebas comprobaron persistencia e idempotencia, privacidad de la instantánea en el historial, aislamiento por comercio y WABA y actualización interna de solicitudes `REMOTE` mediante datos sintéticos.
- El constructor permite preparar un enlace con prefijo HTTPS y un ejemplo de sufijo para revisión. La consola muestra la URL de ejemplo como texto y conserva los campos al reabrir o duplicar. El serializador prepara `url` con `{{1}}` y `example` con la URL completa. La revisión simulada exige capacidad explícita para ese botón. El incremento reutiliza la lista de botones y no requiere migraciones. [Contrato y reversión](ARCHITECTURE.md#botones-de-enlace-con-sufijo-variable)
- Pasaron los cuatro builds del monorepo, el chequeo de tipos de producción de API, ESLint focalizado, la validación del esquema Prisma y el lint de consola en el reintento. Pasaron 727 pruebas unitarias de API y 470 de consola. El chequeo directo de tipos y el de tipografía de consola reprodujeron las incidencias ya registradas fuera de Marketing. Los builds de consola y tienda emitieron advertencias de presupuesto.
- Docker Desktop no estaba disponible en este equipo. Como alternativa se aplicaron las 50 migraciones en `agopify_test` sobre PostgreSQL 16 temporal, limitado a loopback y con datos sintéticos. El primer clúster heredó WIN1252 y no pudo aplicar la migración inicial. El segundo usó UTF-8 y aplicó las migraciones, pero su zona horaria local hizo fallar el caso de retención con un corte exacto. En un clúster nuevo con UTF-8 y UTC pasaron las cinco suites de integración de Marketing, ocho pruebas. La suite general de integración con Docker quedó pendiente.
- En Edge con API simulada se verificaron vista previa, guardado y reapertura en temas claro y oscuro a 390, 768 y 1440 px de ancho. Las seis configuraciones pasaron la comprobación de desbordamiento horizontal. Las comunicaciones y las operaciones de Meta permanecieron limitadas a simulaciones.

## Fase 2 · Encabezados multimedia simulados

- El constructor permite elegir texto, imagen, vídeo o documento. Para un formato multimedia muestra una tarjeta de ejemplo y conserva la selección al guardar, reabrir y duplicar. El serializador genera `HEADER.example.header_handle` con un identificador sintético fijo por formato. El simulador requiere que la cuenta de prueba declare el formato elegido. [Contrato y reversión](ARCHITECTURE.md#encabezados-multimedia-de-borradores)
- La migración aditiva `20261224090000_marketing_draft_media_header` conserva los encabezados existentes. La API y la base impiden combinar texto y multimedia. Una edición antigua con encabezado vacío conserva el formato multimedia, mientras una edición explícita puede quitarlo o sustituirlo.

- Pasaron los cuatro builds, el chequeo de tipos de producción de API, ESLint focalizado, la validación de Prisma y 732 pruebas unitarias de API, incluidas 24 de Marketing. Los chequeos directos de tipos y tipografía de consola reprodujeron los hallazgos conocidos fuera de Marketing.
- PostgreSQL 16 aislado aplicó las 51 migraciones. Una primera integración detectó un fallo en dos revisiones concurrentes. Se corrigió la inserción por clave única y, en una base nueva, pasaron las cinco suites de Marketing con ocho pruebas. La prueba HTTP también cubre la compatibilidad con ediciones anteriores y el rechazo de un formato que la cuenta simulada no admite.
- La primera corrida general de consola registró fallos fuera de Marketing durante las compilaciones concurrentes. Pasaron 86 pruebas focalizadas en el reintento, el lint de consola y las 470 pruebas de la suite completa con dos workers.
- La corrida inicial de `npm run test:docker` aplicó las 51 migraciones y cargó la taxonomía en la base de pruebas. El lanzador `npx jest` falló al resolver el ejecutable en el contenedor. Invocar el módulo de Jest directamente permitió pasar las unitarias. La primera ejecución de integración en Docker se detuvo con `ENOMEM` al leer el montaje de Windows. Una copia temporal en Linux dejó 26 suites bloqueadas durante la carga de dependencias. El siguiente reintento se detuvo para liberar recursos del stack local, así que la suite general de integración en Docker sigue abierta. La integración focalizada en PostgreSQL aislado sí pasó.
- Edge con API simulada verificó el cambio entre los tres formatos, la vista previa, el guardado y la reapertura. Se probaron 390, 768 y 1440 px en temas claro y oscuro, sin desbordamiento horizontal.

- El stack Docker de desarrollo usa PostgreSQL local, API en una red interna con un proxy limitado a loopback, web, consola y tienda. Marketing permanece desactivado y el correo funciona en modo de vista previa. La configuración local está en `node_modules/.cache/agopify-dev-local-only.yml` y queda fuera del control de versiones.

## Fase 2 · Plantillas de autenticación con OTP

- La biblioteca y el editor admiten autenticación con copia de código. La vista previa usa el ejemplo sintético `123456` y una recomendación de seguridad. El usuario puede editar la etiqueta y la caducidad, inicialmente de diez minutos. La validación exige entre 1 y 90 minutos enteros y bloquea componentes incompatibles.
- La migración `20261224100000_marketing_draft_otp` añade dos campos anulables. La revisión simulada comprueba la categoría y prepara el botón `COPY_CODE`, la recomendación y la caducidad. El ejemplo queda fuera del borrador y de la instantánea. Las pruebas usan datos locales sin solicitudes a Meta. [Contrato y reversión](ARCHITECTURE.md#autenticación-con-copia-de-código)
- Pasaron los builds de API y consola, la validación de Prisma, TypeScript de producción de API, ESLint focalizado, las 29 pruebas unitarias de Marketing en API y las cinco de consola. Los controles directos de tipografía y TypeScript de consola mantienen los hallazgos previos fuera de Marketing.

- Pasó el lint de consola. PostgreSQL 16 aislado aplicó las 52 migraciones. La primera corrida de integración tuvo un timeout de cinco segundos en la prueba de vínculos. En una base nueva y con 30 segundos por prueba pasaron las cinco suites de Marketing y sus ocho pruebas, incluida la revisión HTTP de OTP. La suite general de Docker sigue pendiente.

## Fase 2 · Estados de plantillas mediante webhooks firmados

- Las rutas existentes de WhatsApp procesan `message_template_status_update` con firma verificada. Se actualizan las plantillas conocidas y las revisiones remotas coincidentes. La ruta general ignora cuentas ambiguas y la manual comprueba el emisor autenticado. La migración `20261224110000_marketing_template_status` registra el último evento por comercio, cuenta e ID remoto. [Contrato y reversión](ARCHITECTURE.md#estados-de-plantillas-por-webhook-firmado)
- Las pruebas HTTP con firmas sintéticas verificaron el rechazo de firmas ausentes o incorrectas, el aislamiento por comercio y cuenta, la deduplicación concurrente, el orden temporal, la prioridad de una restricción frente a una aprobación en el mismo segundo y la conservación de una pausa durante la sincronización. Los datos de revisión simulada permanecieron intactos. No hubo solicitudes reales a Meta.
- PostgreSQL 16 aislado aplicó las 53 migraciones. La primera corrida detectó llamadas acumuladas en el simulador del catálogo. Se restablecieron los simuladores entre pruebas y pasaron las nueve pruebas de integración de Marketing en cinco suites. Pasaron el build de API, el chequeo de tipos de producción, la validación de Prisma y las 746 pruebas unitarias de API, incluidas las 33 focalizadas de Marketing y Canales. ESLint pasó en los archivos de Marketing y la prueba HTTP. En Canales, tras normalizar los finales de línea para la comprobación, quedaron 62 incidencias previas fuera de las líneas modificadas. La integración general en Docker sigue pendiente.

## Fase 2 · Calidad de plantillas mediante webhooks firmados

- Los webhooks de WhatsApp procesan `message_template_quality_update` con la firma y el alcance de cuenta existentes. El catálogo guarda `quality_score.score` para plantillas coincidentes. La migración `20261224120000_marketing_template_quality` conserva la última valoración por comercio, WABA e ID remoto. [Contrato y reversión](ARCHITECTURE.md#calidad-de-plantillas-por-webhook-firmado)
- Las pruebas HTTP verificaron firmas inválidas, cuentas ajenas, valores desconocidos, duplicados concurrentes y entregas fuera de orden. Una valoración anterior al último cambio de estado pudo actualizar la calidad porque ambos eventos se ordenan por separado. En un empate se mantuvo la valoración más restrictiva. La sincronización concurrente conservó tanto la pausa como la calidad baja. Se utilizó un proveedor simulado sin llamadas reales a Meta.
- PostgreSQL 16 aislado aplicó las 54 migraciones y pasaron las nueve pruebas de integración de Marketing. Pasaron el build de API, el chequeo de tipos de producción, la validación de Prisma, las 746 pruebas unitarias de API, incluidas las 40 focalizadas, y ESLint en Marketing y la prueba HTTP. Canales conserva 62 incidencias previas fuera de las líneas modificadas tras normalizar finales de línea para el chequeo. La integración general en Docker sigue pendiente.

## Fase 2 · Categoría efectiva mediante webhooks firmados

- La reclasificación actualiza la categoría efectiva del catálogo en la misma ruta firmada de WhatsApp. El orden se conserva por comercio, cuenta e ID remoto y la sincronización concurrente incorpora la reclasificación. La migración `20261224130000_marketing_template_category_change` se aplicó en una base aislada.
- Pasaron el build de API, los tipos de producción, la validación Prisma, ESLint focalizado, 40 pruebas unitarias focalizadas y nueve pruebas de integración de Marketing. La revisión simulada cubrió firmas inválidas, cuentas ajenas, duplicados, eventos antiguos y sincronización concurrente. [Contrato](ARCHITECTURE.md#reclasificación-de-plantillas)
- Los formatos avanzados que requieren integración externa, la compatibilidad real de los webhooks y la suite general de Docker quedan pendientes. El cierre del incremento local de categoría permite avanzar con el núcleo independiente de audiencias.

## Fase 3 · Motor inicial de audiencias

- La API administrativa incorpora creación, modificación con revisión, consulta, vista previa y snapshots de audiencias dinámicas. Reutiliza la agrupación de clientes existente. Las reglas permiten AND, OR, exclusiones y condiciones tipadas de compras, recencia, gasto por moneda, nombre, canal y pagos pendientes. La consola permite crear segmentos con coincidencia de todas o cualquier condición, consultar recuentos y guardar instantáneas.
- Los snapshots conservan las reglas, la revisión y claves de clientes y de destinatarios con consentimiento promocional vigente. La migración `20261224140000_marketing_audiences` añade las tablas aisladas por comercio. No se activó el despacho. [Contrato](ARCHITECTURE.md#motor-inicial-de-audiencias)

- PostgreSQL 16 aislado aplicó las 56 migraciones y aprobó las diez pruebas de integración de Marketing en seis suites. La nueva prueba HTTP verifica permisos, aislamiento, recuentos, revisión obsoleta, rechazo de reglas inválidas, consentimiento y conservación del snapshot tras una baja. Pasaron los builds de API y consola, TypeScript de producción de API, validación Prisma, ESLint focalizado, 33 pruebas unitarias de Marketing y Clientes y seis de consola. El build de consola conserva las advertencias de presupuesto previas. La comprobación visual en navegador y la integración general de Docker quedan abiertas.

## Fase 3 · Grupos anidados, exclusiones y edición

- El constructor permite elegir AND u OR en cada grupo, excluir condiciones, grupos o la raíz, y volver a abrir audiencias guardadas. La vista previa usa el árbol completo. El guardado de ediciones envía la revisión original y conserva el formulario si la API devuelve un conflicto. [Contrato](ARCHITECTURE.md#constructor-visual-de-segmentos-anidados)
- Pasaron el build y el lint de consola y las seis pruebas focalizadas. Edge con API simulada verificó reapertura, vista previa y guardado por revisión a 390, 768 y 1440 px en temas claro y oscuro. Los chequeos directos de TypeScript y tipografía mantienen las incidencias previas fuera de Marketing.

## Fase 3 · Audiencias estáticas y elegibilidad por lotes

- La consola permite buscar clientes del CRM y seleccionar los miembros de una audiencia estática. El guardado valida la pertenencia al comercio y deduplica hasta 1000 claves. La edición usa la revisión original y la vista previa y el snapshot consultan el consentimiento vigente. [Contrato](ARCHITECTURE.md#audiencias-estáticas-y-consultas-por-lotes)
- Las conversaciones y el último consentimiento se consultan en lotes de 250 bajo una lectura repetible. La agrupación inicial de perfiles sigue en memoria. La integración comprobó 251 miembros, duplicados, aislamiento, búsqueda paginada y conservación de la baja.
- Pasaron los builds de API y consola, TypeScript de API, ESLint focalizado, 33 pruebas unitarias de Marketing y Clientes, seis de consola y diez de integración de Marketing. PostgreSQL aislado aplicó las 57 migraciones del repositorio. El incremento reutiliza las tablas existentes. Los envíos reales siguen desactivados.

## Fase 3 · Agrupación del CRM por lotes

- Clientes y Marketing leen conversaciones, pedidos, clientes manuales y vínculos mediante cursores de 250 filas dentro de una transacción de lectura repetible. Los lotes alimentan la agrupación conforme llegan, sin acumular copias completas de las lecturas. Los grupos y las claves de identidad permanecen en memoria para resolver vínculos entre páginas.
- Pasaron el build de API, TypeScript de producción, 33 pruebas focalizadas de Marketing y Clientes y las diez pruebas de integración de Marketing. La prueba del CRM comprobó pedidos vinculados en páginas distintas. PostgreSQL aislado aplicó las 57 migraciones existentes. ESLint no detectó incidencias en la nueva agrupación y conserva hallazgos de formato fuera de ella.

## Fase 3 · Medición de rendimiento del CRM

- El benchmark usa PostgreSQL 16.16 aislado en Windows con Node.js 26.15.1 y un Ryzen 7 5700U. Carga dos comercios sintéticos de 15.000 y 45.000 perfiles con 20.000 y 60.000 pedidos respectivamente. Ejecuta un calentamiento y tres lecturas secuenciales por comercio. Cada lectura comprueba el recuento, claves únicas, el aislamiento y la agrupación de compras vinculadas entre páginas.
- Se mide `CustomersService.profiles` completo, incluidas las consultas y la agrupación. El delta de heap y el RSS al terminar cada llamada pueden variar con la recolección de basura y no representan picos de memoria.

| Perfiles | Resultado antes | Mediana con índices | Rango con índices | RSS al terminar con índices |
| ---: | ---: | ---: | ---: | ---: |
| 15.000 | 5,55 s | 3,07 s | 3,04–3,47 s | 250–270 MiB |
| 45.000 | Agotó los 30 s al leer pedidos | 20,98 s | 18,26–26,83 s | 294–300 MiB |

- La mediana para 15.000 perfiles bajó un 45 %. Los deltas de heap con índices fueron de −15 a 43 MiB y de −17 a 16 MiB, respectivamente. La muestra más lenta de 45.000 perfiles dejó 3,17 s de margen frente al límite de la transacción. La concurrencia se mide en el apartado siguiente. Quedan pendientes cargas representativas antes de establecer un objetivo de latencia.
- La migración `20261224160000_crm_profile_cursor_indexes` añade índices de tenant y cursor a conversaciones, vínculos de identidad, clientes manuales y pedidos. Los vínculos entre pedidos ya disponían de una clave primaria compatible. Se conservan el tamaño del lote y el límite de 30 segundos de la transacción.
- Para repetir la prueba, apunta `DATABASE_URL` a una instancia local aislada con la base `agopify_test`, aplica las migraciones y ejecuta desde `apps/api` `npx jest --config test/jest-e2e.json --runInBand --runTestsByPath test/crm-profile-volume.e2e-spec.ts` con `RUN_CRM_PROFILE_BENCHMARK=1` y `MARKETING_WHATSAPP_ENABLED=false`. La prueba crea y limpia sus propios comercios sintéticos. No se realizan llamadas a Meta ni se activan envíos reales.

- Pasaron el benchmark con ambos comercios, el build de API, TypeScript de producción, ESLint del benchmark, la validación del esquema Prisma, 33 pruebas unitarias de Marketing y Clientes y diez pruebas de integración de Marketing. PostgreSQL aislado aplicó las 58 migraciones. Los índices son aditivos y no cambian los contratos de Clientes y Marketing. Antes de aplicar la migración sobre tablas con tráfico, queda por medir el tiempo de creación de índices y el bloqueo de escrituras.

## Fase 3 · Concurrencia del CRM

- El benchmark de volumen incorpora el modo opcional `RUN_CRM_PROFILE_CONCURRENCY=1`, junto a las variables y la base aislada indicadas en el apartado anterior. Repite tres veces cada escenario de dos solicitudes de comercios distintos, dos del comercio de 45.000 perfiles y cuatro solicitudes repartidas entre ambos comercios. Las solicitudes comparten una instancia de Prisma y se lanzan simultáneamente.
- Cada lectura completada verifica los recuentos, las claves únicas, el aislamiento y las compras vinculadas. Se registran las latencias individuales, el tiempo de pared de cada escenario, el RSS del proceso al terminar y los errores de transacción o de conexión de Prisma. Los errores de validación y los errores inesperados hacen fallar la prueba. Al final se verifica la recuperación con una lectura individual.

| Escenario (tres repeticiones) | Lecturas completadas | Expiraciones P2028 | Latencia exitosa de 15.000 perfiles | Latencia exitosa de 45.000 perfiles |
| --- | ---: | ---: | ---: | ---: |
| Dos comercios | 5/6 | 1 | 3,96–5,13 s | 24,77–27,87 s |
| Dos lecturas del comercio grande | 2/6 | 4 | — | 26,36–27,28 s |
| Cuatro lecturas mixtas | 8/12 | 4 | 4,45–9,87 s | 28,36–29,78 s |

- Completaron 15 de 24 lecturas, incluidas las nueve del comercio de 15.000 perfiles y seis de las quince del comercio de 45.000. Las nueve expiraciones P2028 ocurrieron alrededor de los 30 segundos. El RSS al terminar los escenarios osciló entre 210 y 339 MiB. La lectura individual de recuperación pasó en 7,60 s. Se mantiene el límite de transacción de 30 segundos.
- La ejecución confirma el aislamiento de las lecturas completadas. La optimización y la repetición quedaron registradas en el apartado siguiente. La prueba registra las expiraciones previstas como resultados de capacidad.

- Quality gates aprobados: benchmark de concurrencia (una prueba), build de API, TypeScript de producción, ESLint del benchmark, 33 pruebas unitarias y diez pruebas de integración de Marketing. PostgreSQL aislado aplicó las 58 migraciones. El benchmark conserva los contratos de Clientes y Marketing, y el despacho real permaneció desactivado.

## Fase 3 · Optimización del cursor de pedidos

- El CRM pagina los pedidos con un límite exclusivo sobre la pareja `(createdAt, id)` y filtra por comercio mediante parámetros SQL. El cursor usa el índice compuesto existente. El orden descendente conserva el desempate por identificador y la prueba de volumen incluye pedidos con la misma fecha en páginas distintas.
- En el mismo benchmark sintético, las 24 lecturas finalizaron. Las 15 lecturas de 45.000 perfiles tardaron entre 14,06 y 19,26 s, frente a seis lecturas completadas y nueve expiraciones en la medición anterior. Las nueve lecturas de 15.000 perfiles tardaron entre 2,73 y 4,37 s. El RSS al terminar las rondas fue de 269 a 357 MiB. Se verificaron el aislamiento, la agrupación entre lotes y una lectura posterior de 2,24 s.

## Fase 4 · Borradores de campaña

- La API administrativa permite crear, listar, consultar y editar borradores con nombre, descripción y objetivo. El nombre es suficiente para guardar el primer paso. Los endpoints requieren el rol de dueño o administrador y un plan activo con acceso a Marketing.
- Se usa una revisión para resolver ediciones concurrentes. La migración `20261224170000_marketing_campaign_drafts` añade el estado inicial `DRAFT` y un índice de listado por comercio. El despacho real permanece desactivado.
- Pasaron el build de API, TypeScript, la validación y generación de Prisma, ESLint de los archivos nuevos, 33 pruebas unitarias y 11 pruebas de integración de Marketing. PostgreSQL aislado aplicó las 59 migraciones. La prueba HTTP verificó permisos, aislamiento, rechazo de activación por el DTO y dos ediciones concurrentes con una única revisión ganadora. ESLint de los archivos históricos de Clientes conserva incidencias fuera del cambio.

## Fase 4 · Selección y validación simulada de campañas

- La consola permite crear y reabrir un borrador, elegir la cuenta emisora de WhatsApp, la audiencia y una plantilla del catálogo local. Cambiar el emisor reinicia la plantilla. La migración `20261224180000_marketing_campaign_selection` añade referencias opcionales para conservar los borradores existentes. La API valida las referencias por comercio y vincula la plantilla a la cuenta de WhatsApp Business.
- `POST /marketing/campaigns/:id/simulate` comprueba la revisión guardada, la conexión y las pausas, el estado y la categoría de la plantilla y el consentimiento promocional para el canal elegido. Devuelve recuentos agregados de seleccionados, elegibles y excluidos, junto a incidencias y avisos de calidad. Los contenidos que requieren variables o medios quedan bloqueados hasta que el constructor pueda aportarlos.
- La simulación consulta únicamente datos locales, conserva el borrador, evita generar snapshots y responde con la decisión de despacho denegada. La configuración de variables y medios se describe en el apartado siguiente.

- Pasaron los builds de API y consola, TypeScript de API, ESLint focalizado, el lint de consola y la validación y generación de Prisma. PostgreSQL aislado aplicó las 60 migraciones. Pasaron 33 pruebas unitarias, 12 de integración de Marketing y siete de consola. La integración verificó aislamiento entre comercios y cuentas, consentimiento por emisor, pausa, revisión obsoleta y plantillas con variables. La consola conserva advertencias de presupuesto y el control global de tipografía señala dos incidencias preexistentes en `products.page.scss`. La interacción se verificó con un test de componente. Queda pendiente la revisión visual en navegador.

## Fase 4 · Variables y medios de campaña

- El constructor consulta las variables exigidas por la plantilla del catálogo local de la cuenta emisora. Permite guardar valores fijos para marcadores de encabezado y cuerpo y sufijos para botones URL dinámicos. Distingue los marcadores por componente, conserva los valores al reabrir el borrador y limpia el contenido heredado al cambiar de cuenta o plantilla.
- La migración `20261224190000_marketing_campaign_content` conserva los valores y la referencia HTTPS de encabezados de imagen, video o documento. La simulación comprueba el formato esperado y la sintaxis de la URL, y bloquea valores faltantes, ajenos o inválidos. La vista previa muestra el texto resuelto y el formato multimedia. La comprobación de medios es local y no descarga archivos.
- Las pruebas usan valores y URLs sintéticos. La simulación conserva el estado de borrador y la decisión de despacho denegada. Quedan pendientes la resolución personalizada por destinatario, la comprobación del archivo multimedia, los costes y la ejecución simulada. La programación puntual se describe en el apartado siguiente.

- Pasaron los builds de API y consola, TypeScript de API, ESLint focalizado, el lint de consola, la validación y generación de Prisma, 38 pruebas unitarias, 12 de integración y siete de consola. PostgreSQL aislado aplicó las 61 migraciones. El control global de tipografía mantiene dos incidencias en `products.page.scss` y el build conserva advertencias de presupuesto. La interacción se verificó con el test de componente. Queda pendiente la revisión visual en navegador.

## Fase 4 · Programación de campañas

- El constructor permite guardar, editar y quitar una programación de fecha y hora local con zona IANA. La consola sugiere `America/Lima` para una programación nueva y conserva la zona elegida al reabrir. La migración `20261225170000_marketing_campaign_schedule` guarda el instante UTC, la hora local original y la zona, con una restricción que exige los tres campos juntos.
- La API valida la fecha real, la zona y la conversión a UTC. Rechaza horas inexistentes o ambiguas por cambios de horario y nuevas programaciones en el pasado. La simulación muestra la hora local y UTC de la revisión guardada, y bloquea las programaciones vencidas o cuya conversión ya no coincide.
- La programación permanece asociada al borrador y el despacho sigue denegado. Las ventanas de envío y los horarios silenciosos se describen más adelante. La recurrencia y la recuperación de fechas vencidas se describen más adelante. La ejecución simulada manual se describe más adelante. El presupuesto por campaña se describe en el apartado siguiente.

- Pasaron los builds de API y consola, TypeScript de API, ESLint focalizado, lint de consola, validación y generación de Prisma, 51 pruebas unitarias, 12 de integración y siete de consola. PostgreSQL aislado aplicó las 62 migraciones. Los casos sintéticos verificaron cambio de día en UTC, desfases de 30 y 60 minutos durante transiciones, una zona con desfase fraccionario, relectura, conservación al editar, eliminación y vencimiento. El control global de tipografía mantiene dos incidencias en `products.page.scss` y el build conserva las advertencias de presupuesto. Queda pendiente la revisión visual en navegador.

## Fase 4 · Presupuesto y estimación de campaña

- El constructor permite guardar, editar y quitar un presupuesto máximo opcional en soles. La API valida céntimos enteros no negativos. La migración `20261225180000_marketing_campaign_budget` añade el importe al borrador y conserva las campañas existentes sin tope. Un presupuesto de cero bloquea cualquier estimación positiva.
- La simulación aplica la tarifa sintética versionada `WHATSAPP_MARKETING_PEN_TEST_V1` de 25 céntimos por destinatario elegible cuando la plantilla de Marketing está aprobada y la audiencia es evaluable. Muestra los destinatarios incluidos en el cálculo, la tarifa, el total, el presupuesto y el margen o exceso. El importe igual al tope pasa la validación de presupuesto y cualquier exceso la bloquea.
- El resultado identifica la fuente sintética y conserva el despacho denegado. Quedan pendientes las tarifas vigentes por mercado, los topes diarios y mensuales, las reservas concurrentes, el consumo y la reconciliación.

- Pasaron los builds de API y consola, TypeScript de API, ESLint focalizado, lint de consola, validación y generación de Prisma, 54 pruebas unitarias, 12 de integración y siete de consola. PostgreSQL aislado aplicó las 63 migraciones. La integración verificó el importe exacto para un destinatario elegible de dos seleccionados y bloqueó un exceso de un céntimo. También verificó la conservación al editar y la eliminación explícita del presupuesto. El control global de tipografía mantiene dos incidencias en `products.page.scss` y el build conserva advertencias de tamaño. Queda pendiente la revisión visual en navegador.

## Fase 4 · Ejecución simulada de campañas programadas

- La consola permite solicitar una ejecución simulada de la revisión guardada cuando llega la hora programada. La acción es manual y admite horarios pasados mediante una solicitud explícita. Una solicitud anticipada devuelve conflicto. La campaña conserva el estado de borrador.
- La API vuelve a evaluar la cuenta emisora, las pausas, la plantilla, la audiencia, el consentimiento y el presupuesto. La ejecución registra un resultado completado o bloqueado con recuentos agregados, motivos y coste sintético. Las ejecuciones bloqueadas registran cero destinatarios simulados.
- La migración `20261225190000_marketing_campaign_simulation` guarda una sola ejecución por comercio, campaña y revisión. El bloqueo de la fila y la clave compuesta evitan duplicados y escrituras sobre revisiones reemplazadas. Los reintentos de la misma revisión recuperan el resultado guardado. La consola consulta hasta 25 revisiones del historial. El despacho permanece denegado.

- Pasaron los builds de API y consola, TypeScript de API, ESLint focalizado, lint de consola, validación y generación de Prisma, 54 pruebas unitarias, 12 de integración y siete de consola. PostgreSQL aislado aplicó las 64 migraciones. La integración sintética verificó la ejecución anticipada, dos solicitudes simultáneas con un único resultado, el bloqueo por presupuesto, una revisión obsoleta, permisos y el aislamiento del historial. El control global de tipografía conserva dos incidencias de Catálogo. Queda pendiente la revisión visual en navegador.

## Fase 4 · Ejecución automática en modo simulado

- Al guardar una campaña con fecha futura, la API registra el trabajo pendiente en la misma transacción que el borrador. Una edición reemplaza la revisión pendiente y retirar la programación elimina el trabajo. La migración `20261225200000_marketing_campaign_simulation_queue` incorpora las programaciones futuras existentes. Las campañas ya vencidas al migrar conservan la ejecución manual.
- Con `MARKETING_CAMPAIGN_SIMULATION_WORKER_ENABLED=true` y Redis disponible, el worker revisa PostgreSQL al arrancar y cada diez segundos. Recupera hasta 50 trabajos vencidos por consulta y los distribuye en la cola BullMQ `marketing-campaign-simulation`. Los trabajos pendientes durante una interrupción se recuperan al volver a conectar. La cola transporta únicamente comercio, campaña y revisión.
- Cada worker procesa una simulación a la vez. La cola limita el procesamiento a dos trabajos por segundo y permite tres intentos con espera exponencial y variación aleatoria. La revisión y el vencimiento se verifican antes de ejecutar. El resultado y el cierre del trabajo se guardan juntos. Un bloqueo comercial queda en el historial con cero destinatarios simulados. Un fallo técnico que agota los intentos pasa a `FAILED` al reconciliar la cola.
- El worker reutiliza la validación y el historial de la ejecución manual. La opción viene desactivada por defecto y es independiente del despacho de WhatsApp, que sigue denegado.

- Pasaron el build de API, TypeScript de producción, ESLint focalizado, la validación y generación de Prisma, 54 pruebas unitarias y 13 de integración. PostgreSQL aislado aplicó las 65 migraciones. La primera prueba agotó el tiempo de conexión a Redis desde el entorno restringido. Tras comprobar la conectividad en el entorno autorizado, la integración con Redis 7.4 en Docker pasó dos veces. La última ejecución verificó que dos workers recuperan al arrancar una revisión vencida, descartan un trabajo obsoleto y reintentan un fallo transitorio sin duplicar el resultado. También se comprobó la espera antes de la hora prevista y la eliminación de la programación.

## Fase 4 · Pausa, reanudación y cancelación de simulaciones

- La consola permite pausar y reanudar una programación guardada y exige confirmación para cancelarla. La API `POST /marketing/campaigns/:id/simulation-control` exige un dueño o administrador con acceso a Marketing, la revisión actual y una acción `pause`, `resume` o `cancel`. La migración `20261225210000_marketing_campaign_controls` agrega los estados `PAUSED` y `CANCELLED`.
- Cada acción incrementa la revisión y actualiza la cola de PostgreSQL en la misma transacción. La pausa y la cancelación retiran el trabajo pendiente. La reanudación devuelve el borrador a `DRAFT` y recupera el horario original. Si la hora ya pasó, la reanudación explícita deja el trabajo disponible para el siguiente ciclo del worker.
- La ejecución manual y la automática comprueban la revisión y el estado bajo bloqueo de fila antes de registrar el resultado. Los trabajos antiguos de BullMQ se descartan. Una revisión con resultado registrado rechaza cambios de programación mediante estos controles. La cancelación es definitiva y conserva el historial. Los envíos reales permanecen desactivados.

- Pasaron los builds de API y consola, TypeScript de API, ESLint focalizado, lint de consola, validación y generación de Prisma, 54 pruebas unitarias, 13 de integración y siete de consola. PostgreSQL aislado aplicó las 66 migraciones. Los datos sintéticos verificaron permisos, aislamiento, pausa durante la validación, cancelación definitiva, rechazo de revisiones obsoletas y recuperación de una programación vencida por dos workers de Redis con un único resultado tras un reintento. El chequeo global de tipografía conserva dos incidencias en `products.page.scss` y el build de consola mantiene advertencias de tamaño. Queda pendiente la revisión visual en navegador.

## Fase 4 · Recuperación manual de fallos técnicos

- El listado y la ficha de campaña muestran el estado y la revisión del trabajo de simulación. Cuando el worker agota los intentos y registra `FAILED`, el dueño o administrador puede elegir «Reintentar simulación». «Recargar ejecuciones» consulta el estado y el historial. Una simulación bloqueada por reglas comerciales conserva su resultado y requiere corregir la configuración.
- La acción `retry` de `POST /marketing/campaigns/:id/simulation-control` exige un borrador programado y vencido, la revisión vigente, un trabajo fallido del comercio y ausencia de resultado. La transacción incrementa la revisión y devuelve el trabajo a `PENDING` conservando la fecha. El nuevo identificador de BullMQ permite procesarlo aunque Redis todavía conserve el fallo anterior. El worker habilitado vuelve a validar la campaña y el despacho permanece denegado.
- El reintento queda en cola hasta que el worker esté disponible. Las revisiones obsoletas, pausadas, canceladas, pendientes o con resultado registrado rechazan el reintento. La recuperación reutiliza las tablas existentes.

- Pasaron los builds de API y consola, TypeScript de API, ESLint focalizado, lint de consola, validación de Prisma, 54 pruebas unitarias, 13 de integración y ocho de consola. PostgreSQL aislado aplicó las 66 migraciones. Con Redis 7.4 y dos workers, tres errores sintéticos agotaron los intentos. Dos solicitudes concurrentes de recuperación devolvieron 200 y 409, con una sola nueva revisión y un único resultado. La prueba de consola verificó el reintento y la actualización del estado. El chequeo global de tipografía mantiene dos incidencias previas en `products.page.scss`. El build conserva advertencias de tamaño y queda pendiente la revisión visual en navegador.

## Fase 4 · Límites de frecuencia por destinatario

- El constructor permite fijar un máximo opcional de 1 a 100 simulaciones por destinatario en las últimas 24 horas. Cada campaña aplica su propio límite al historial de simulaciones completadas de Marketing por WhatsApp del mismo comercio, incluidos otros emisores. El intervalo excluye el instante de hace 24 horas e incluye el instante de evaluación.
- La migración `20261225220000_marketing_campaign_frequency` añade `frequencyLimit` y el registro de claves seudonimizadas por destinatario, campaña y revisión. Los borradores anteriores quedan sin límite. El recuento comienza con las nuevas ejecuciones, ya que el historial anterior solo contiene totales. La API devuelve recuentos agregados y mantiene las claves en el servidor.
- La validación filtra primero por consentimiento y luego por frecuencia. El presupuesto se calcula sobre los destinatarios restantes. La consola muestra las exclusiones por frecuencia y la simulación queda bloqueada con `CAMPAIGN_FREQUENCY_LIMIT` si todos alcanzaron el tope. Las vistas previas y las ejecuciones bloqueadas no consumen cupos.
- La ejecución manual y el worker comparten el mismo cálculo. PostgreSQL serializa por comercio la comprobación final y registra el resultado, los destinatarios y el cierre del trabajo en una transacción. Los reintentos de una revisión completada recuperan el resultado existente. El despacho real sigue desactivado.

- Pasaron los builds de API y consola, TypeScript de API, ESLint focalizado, lint de consola, validación y generación de Prisma, 54 pruebas unitarias, 13 de integración y ocho de consola. PostgreSQL aislado aplicó las 67 migraciones. Con datos sintéticos se verificaron los límites inválidos, el vencimiento de la ventana, la reducción del coste por exclusión parcial y dos campañas simultáneas que compartían el último cupo. Solo una lo consumió. El control global de tipografía mantiene dos incidencias previas en `products.page.scss`. El build conserva advertencias de tamaño y queda pendiente la revisión visual en navegador.

## Fase 4 · Campañas recurrentes en modo simulado

- El constructor admite repetición diaria, semanal o mensual con 2 a 365 fechas al crear la serie. El contador incluye la próxima fecha. La migración `20261225230000_marketing_campaign_recurrence` añade `recurrence` y `remainingOccurrences` a la programación existente. Los borradores anteriores conservan la ejecución puntual.
- Cada fecha mantiene la hora local y la zona IANA. El cálculo vuelve a resolver el instante UTC y omite meses sin el día elegido y horas inexistentes o ambiguas. Las fechas omitidas descuentan posiciones de la serie. Una fecha con más de una hora de retraso se registra como bloqueada por `SCHEDULE_MISSED` sin consumir cupos. El sistema busca la siguiente fecha futura y evita acumular ejecuciones atrasadas.
- El worker y la acción manual revalidan la campaña en cada fecha. La transacción guarda el resultado y, si corresponde, avanza la revisión y deja un único trabajo pendiente. La serie se detiene al agotar las fechas o ante un bloqueo comercial. Pausa, reanudación, cancelación y recuperación técnica utilizan los controles existentes. La consola muestra la próxima fecha y el historial de revisiones. El despacho real sigue denegado.

- Pasaron los builds de API y consola, TypeScript de API, ESLint focalizado, lint de consola, validación y generación de Prisma, 59 pruebas unitarias, 13 de integración y ocho de consola. PostgreSQL aislado aplicó las 68 migraciones. Con Redis y dos workers se verificaron la pausa y reanudación, la omisión de una fecha atrasada y el cierre de la serie. Las pruebas de calendario cubrieron cambios de horario y meses sin el día elegido.
- La recarga del historial actualiza la próxima fecha cuando el formulario está limpio y conserva las modificaciones locales pendientes. La prueba de consola cubre ambos casos. El control global de tipografía mantiene las dos incidencias previas de Catálogo en `products.page.scss`. El build conserva advertencias de tamaño. Queda pendiente la revisión visual en navegador.

## Fase 4 · Ventanas de envío y horarios silenciosos en modo simulado

- El constructor permite definir una ventana de envío y un horario silencioso diarios e independientes en la zona IANA de la campaña. Cada franja incluye la hora inicial, excluye la final y puede cruzar medianoche. El silencio prevalece cuando se superponen. La consola muestra las franjas en la vista previa.
- La API acepta `schedule.window` y `schedule.quietHours` con `start` y `end` distintos en formato HH:mm. Al retirar la programación se limpian ambas franjas. La migración `20261226090000_marketing_campaign_time_windows` añade cuatro campos opcionales y valida los pares en PostgreSQL. Los borradores previos conservan su programación.
- La vista previa comprueba la hora programada. La ejecución manual y el worker comprueban también la hora efectiva. Un bloqueo por `SCHEDULE_OUTSIDE_WINDOW` o `SCHEDULE_QUIET_HOURS` deja cero destinatarios simulados, conserva los cupos de frecuencia y detiene la serie. La política de fechas vencidas sigue aplicándose. El despacho real permanece desactivado.
- Con datos sintéticos pasaron 68 pruebas unitarias, 13 de integración y ocho de consola. Se verificaron los límites de las franjas, el cruce de medianoche, la hora repetida por cambio de horario, la limpieza de campos y un worker que llegó durante el silencio. PostgreSQL aislado aplicó 69 migraciones y la integración usó Redis temporal.
- Pasaron los builds de API y consola, TypeScript de API, ESLint focalizado, lint de consola y la validación y generación de Prisma. El build de consola conserva advertencias de tamaño. El control global de tipografía sigue fallando en `products.page.scss` (líneas 39 y 45). Queda pendiente la revisión visual en navegador.

## Fase 7 · Ago Campaign Insights

- Ago muestra recomendaciones en el informe del emisor cuando hay fallos confirmados, acuses pendientes, entregas sin lectura confirmada o entregas sin una respuesta vinculada. Usa los recuentos de la API del emisor y muestra el denominador cuando corresponde.
- El panel usa los totales y filtros vigentes para orientar la revisión de pedidos sin conversión pagada, reembolsos y simulaciones bloqueadas. En la simulación individual señala el exceso de presupuesto y las exclusiones por frecuencia.
- El análisis usa reglas deterministas de solo lectura. Las observaciones proceden del informe que el comerciante consultó y las recomendaciones remiten a controles y vistas existentes.
- Pasaron las 12 pruebas iniciales de consola de Marketing y el control de tipografía. Se verificó que los cambios de filtros retiran las recomendaciones anteriores y que los acuses y las interacciones se interpretan con sus recuentos.

## Fase 7 · Comparaciones históricas, calidad y segmentos

- El panel consulta `GET /marketing/dashboard/comparison` bajo demanda con el modelo y la ventana de atribución seleccionados. La API exige permisos de gestión y plan con Marketing. Reutiliza los cálculos de pedidos, conversiones y ajustes del panel para dos intervalos consecutivos de 7, 30 o 90 días completos en UTC. El día en curso queda fuera de la comparación.
- La consola compara ingresos netos y conversiones por moneda cuando hay al menos diez pedidos atribuidos en cada intervalo. El mínimo es una regla de presentación y la variación describe los datos observados. Los cambios de filtros invalidan el resultado.
- En el desglose por segmento, Ago señala los pedidos sin conversión pagada cuando el segmento está identificado y reúne al menos diez pedidos en la moneda correspondiente. En el catálogo del emisor señala las plantillas de Marketing con calidad roja registrada.
- Pasaron 43 pruebas de integración de Marketing y checkout, 13 de consola, los builds de API y consola, ESLint focalizado y tipografía. Se verificaron el límite entre periodos, el aislamiento por moneda, el mínimo de pedidos, los permisos y la limpieza al cambiar filtros. Se omitió la prueba de campañas con Redis. El build de consola conserva advertencias de tamaño. Los envíos permanecieron desactivados y se detuvo PostgreSQL temporal.

## Fase 7 · Recomendaciones de productos de Ago

- En un borrador editable, el comerciante busca un producto publicado, lo elige como referencia y consulta hasta cuatro sugerencias. Ago muestra el motivo y el precio vigente en la moneda del producto. Para precios variables indica el importe mínimo. Cambiar la búsqueda, la referencia o el borrador retira los resultados anteriores.
- `GET /marketing/products` reutiliza la búsqueda de la tienda y filtra por disponibilidad entre los primeros 20 resultados. `GET /marketing/products/recommendations` vuelve a comprobar el producto elegido y usa el motor de conversión en contexto de producto. El motor pondera compras conjuntas de los últimos 90 días, alternativas y afinidad de catálogo. La selección del comerciante expresa el interés de la campaña.
- Ambas consultas exigen un dueño o administrador con acceso a Marketing y usan el comercio de la sesión autenticada. La consulta es de revisión y conserva el borrador. Los envíos permanecieron desactivados.
- Pasaron 92 pruebas unitarias de Marketing y conversión, 44 de integración y 13 de consola. Se verificaron permisos, aislamiento, productos ocultos, compra pagada, precio actualizado, agotamiento y limpieza del panel. La prueba de campañas con Redis quedó omitida. Pasaron los builds de API y consola, ESLint focalizado, tipografía y revisión del diff. El build de consola conserva advertencias de tamaño. Se detuvo PostgreSQL temporal.

## Fase 7 · Seguimiento de Ago

- Al elegir un emisor de WhatsApp, el dueño o administrador con Marketing puede consultar `GET /marketing/follow-up/:channelId`. La revisión reutiliza los controles del emisor y la elegibilidad de audiencias. Las pausas, la suspensión del comercio y la desconexión bloquean la consulta. El despacho permanece denegado.
- Ago revisa hasta 20 sujetos recientes por tipo de evento de dominio en los últimos 30 días. Comprueba el estado actual de los carritos y muestra un recuento del comercio sin identificar compradores. Para las conversaciones abiertas con consentimiento vigente, prioriza la posventa de pedidos entregados, la reactivación y el seguimiento de leads con puntuación alta y sin pedidos. La reactivación usa el segmento inactivo del CRM y exige 90 días sin actividad.
- El panel muestra hasta 20 oportunidades por emisor, deduplica destinatarios y enlaza las conversaciones y los pedidos para revisión. Para el primer caso de posventa, el motor de conversión puede sugerir un producto disponible con precio actual. La consulta conserva la cola de eventos y excluye las simulaciones.
- Pasaron 96 pruebas unitarias, 45 de integración y 13 de consola. Se verificaron permisos, aislamiento, pausas, bajas, carritos inactivos, pedidos cancelados y cambios de emisor. La prueba de campañas con Redis quedó omitida. Se aplicó la migración pendiente de reservas de borradores en `agopify_test` y se repitió la integración. Se corrigieron los datos de prueba de pausas y reactivación. La consola superó el tiempo límite en una ejecución concurrente y pasó al repetirla. Pasaron los builds, ESLint focalizado, tipografía y revisión del diff. Persisten avisos de tamaño en consola. Se detuvo PostgreSQL temporal.

## Fase 7 · Herramientas autorizadas de Ago

- En el chat de Ago dentro de Marketing, «Herramientas de marketing» muestra los comandos «Resumen de marketing», «Resultados de marketing» y «Borradores de campaña». Las consultas reutilizan el resumen de emisores, el panel de atribución directa y la primera página de campañas. Los resultados de atribución mantienen el desglose por moneda.
- El servidor reconoce una lista cerrada de comandos y toma el rol y comercio de la sesión autenticada. Solo dueño o administrador con plan elegible puede consultar. Ago responde con datos verificados de solo lectura. El límite de uso del chat se aplica a los comandos y el servidor registra la herramienta, el comercio, el usuario y el resultado de la autorización.
- Pasaron 116 pruebas unitarias, 46 de integración y 13 de consola, además de builds, ESLint focalizado, tipografía y revisión del diff. La integración verificó alcance por comercio, restricciones por rol y plan, y que una instrucción adicional no ejecuta el comando. Se omitió una prueba de campañas con Redis y persisten los avisos de tamaño del build de consola. Se detuvo PostgreSQL temporal. El seguimiento se publicó en `ceffa3c` tras verificar sus migraciones y su prueba de integración en una base temporal nueva.

## Fase 7 · Gobernanza de IA de Ago

- El chat de Marketing opera en nivel de asistencia. Usa comandos deterministas de solo lectura y responde con las consultas disponibles cuando la solicitud no coincide con un comando. El chat aplica el límite de uso existente y exige un dueño o administrador con plan elegible. Los textos y resultados de Marketing se presentan directamente en la respuesta de la herramienta, fuera del contexto del modelo.
- `MARKETING_AGO_ASSISTANCE_ENABLED=false` detiene las consultas de Ago en Marketing antes de leer datos. El valor se valida al arrancar la API y, cuando se omite, las consultas de asistencia siguen disponibles. El registro de aplicación incluye nivel, herramienta, comercio, usuario y resultado, sin guardar el texto de la solicitud ni los datos consultados.
- La preparación de campañas, audiencias y plantillas usa los editores y requiere una acción explícita del comerciante para guardar. La revisión de plantillas y la ejecución de campañas y automatizaciones siguen en simulación. Se mantienen los controles de pausa, consentimiento, presupuesto y despacho denegado. La automatización autorizada con efectos externos queda pendiente de una habilitación posterior.
- Las herramientas autorizadas se publicaron en `d6ff84a`. Para gobernanza pasaron 130 pruebas unitarias, 46 de integración y 13 de consola. Se comprobó que el interruptor evita consultar datos y que el chat de Marketing no deriva solicitudes al modelo. Pasaron los builds, ESLint focalizado, tipografía y revisión del diff. Se omitió una prueba de campañas con Redis y el build de consola conserva advertencias de tamaño. Se detuvo PostgreSQL temporal.

## Cierre de la Fase 7 · Ago Marketing Intelligence

- El árbol de trabajo local cumple el criterio de salida en simulación. Se revisaron los constructores, Copywriter, Insights, recomendaciones, seguimiento y herramientas. Las consultas usan permisos y datos del comercio autenticado. Las propuestas requieren guardado explícito en los editores y el despacho se mantiene denegado.
- Pasaron los builds de API y consola con comprobación de tipos, ESLint focalizado, tipografía, revisión del diff, 155 pruebas unitarias, 46 de integración y 13 de consola. Prisma validó el esquema y confirmó las 86 migraciones aplicadas en `agopify_test`. Las pruebas de contrato cubrieron los comandos del asistente, los permisos de emisor, el consentimiento, la separación entre comercios y los resultados atribuidos. La prueba con Redis quedó omitida. El build de consola conserva advertencias de tamaño. La gobernanza se publicó en `be1f218`.

## Fase 8 · Vista previa de experimentos A/B

- El validador del borrador ofrece una distribución A/B opcional con una reserva de control del 0 %, 10 % o 20 %. Usa la revisión guardada y los destinatarios que superan la validación de la campaña, el consentimiento y la frecuencia. Al repetir la consulta con el mismo control, el grupo de cada destinatario se mantiene aunque cambie el orden de la muestra.
- El simulador muestra el tamaño de muestra y los recuentos de A, B y control. Los grupos son excluyentes y la API devuelve totales agregados. La vista previa conserva la estimación de coste de la campaña y no registra exposiciones ni resultados estadísticos.
- Pasaron 156 pruebas unitarias, 46 de integración y 13 de consola. Se verificaron estabilidad, deduplicación, aislamiento, porcentajes admitidos, bloqueo por pausa y ausencia de registros de ejecución. La integración pasó tras corregir un nombre duplicado en la prueba. Pasaron los builds, ESLint focalizado, tipografía y revisión del diff. Se omitió la prueba con Redis, se mantuvieron las advertencias de tamaño de consola y se detuvo PostgreSQL temporal. Esta entrega no requiere migraciones.

## Fase 8 · Variantes y grupo de control persistentes

- El borrador conserva la plantilla principal como variante A y permite guardar otra plantilla aprobada de Marketing del mismo emisor como variante B. El control admite 0 %, 10 % o 20 %. La configuración se guarda con la revisión de campaña. Omitirla en una actualización conserva los valores y retirar la variante B borra el control.
- El simulador lee el control guardado, vuelve a validar ambas plantillas y muestra el cuerpo renderizado de B junto a la distribución. En esta entrega ambas variantes comparten variables y encabezado. Una plantilla revocada o incompatible bloquea la validación. La estimación de coste mantiene como referencia la campaña completa.
- Se aplicó la migración `20261229110000_marketing_campaign_experiment` en PostgreSQL temporal. Los borradores existentes conservan sus valores y pueden seguir usando la vista previa A/B puntual.
- La vista previa A/B se publicó en `8b6a5d8` tras comprobar los tipos y ejecutar las pruebas de campañas y consola en la copia del índice. Para la configuración persistente pasaron 156 pruebas unitarias, 46 de integración y 13 de consola. Se verificaron el guardado, la restauración, las revisiones obsoletas, el control guardado y el bloqueo de una plantilla pausada. Pasaron los builds, ESLint focalizado, tipografía y revisión del diff. Se omitió una prueba con Redis, la consola conserva advertencias de tamaño y se detuvo PostgreSQL temporal.

## Pendiente y reanudación

Continuar la Fase 8 con objetivos y métricas del experimento, duración e historial. Después verificar criterios de suficiencia de muestra antes de recomendar una variante.

El motor de audiencias cumple el criterio de audiencias verificables y aisladas por comercio en las pruebas sintéticas. Quedan pendientes las cargas representativas y los segmentos comerciales predefinidos sobre las reglas de recencia, frecuencia y gasto. La Fase 4 comenzó con los borradores de campaña. La Fase 2 mantiene pendientes las capacidades externas y los formatos avanzados. La verificación de subida de muestras multimedia y la aceptación por Meta requieren una cuenta de prueba autorizada. Un adaptador de escritura contra Meta requerirá capacidad de reconciliar solicitudes inciertas tras fallos de red, y solo debe conectarse en infraestructura autorizada. La verificación con cuentas reales permanece pendiente. La compatibilidad de los eventos de estado con entregas reales sigue pendiente. Las bajas históricas sin reentrega firmada necesitan otra fuente verificable antes de cualquier conciliación. Mantener el despacho de Marketing desactivado durante el desarrollo y las pruebas.
