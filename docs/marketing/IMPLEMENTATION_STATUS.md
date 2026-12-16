# Estado de implementación de Agopify Marketing

**14 de diciembre de 2026 · Fase 1 cerrada en local · Fase 2 en curso**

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
- Pasaron las cuatro pruebas unitarias del serializador, las 12 pruebas unitarias de Marketing, ESLint focalizado, el build de API y la validación del esquema Prisma. La prueba HTTP de persistencia fue ampliada para inspeccionar el payload guardado, pero sigue sin ejecutarse porque `npm run test:docker` fue bloqueado por el acceso al bloqueo de Buildx. La migración sigue pendiente de aplicación y verificación en PostgreSQL aislado.

## Pendiente y reanudación

La Fase 2 sigue abierta. El siguiente incremento local puede añadir formatos de plantilla avanzados al constructor y al serializador. Un adaptador de escritura contra Meta requerirá capacidad de reconciliar solicitudes inciertas tras fallos de red, y solo debe conectarse en infraestructura autorizada. La verificación con cuentas reales permanece pendiente. También faltan webhooks de estados remotos. Las bajas históricas sin reentrega firmada necesitan otra fuente verificable antes de cualquier conciliación. Mantener el despacho de Marketing desactivado durante el desarrollo y las pruebas.
