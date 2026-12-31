# Estado de implementación

**Corte del 4 de diciembre de 2026.** Revisión de referencia `f4e952c`, rama `main`, con trabajo local previo en las cuatro aplicaciones. Para retomar, usar el árbol de trabajo y verificar los cambios con `git status`. El hash del commit por sí solo no reproduce ese árbol.

## Documentación y alcance

La [especificación maestra](../../AGOPIFY_EVOLUTION_MASTER_PLAN.md) conserva el adjunto íntegro. SHA-256 `27e67da7fea36fa2496205597055f4c19a5beb5e58e72ef1308000930243420d`. La [auditoría](AGOPIFY_ARCHITECTURE_GAP_ANALYSIS.md) cubre los 75 apartados por capacidad y registra las brechas comprobadas. La verificación exhaustiva de cada subrequisito, los ensayos de carga, las integraciones con proveedores reales y la restauración medida siguen abiertos. El [roadmap](AGOPIFY_IMPLEMENTATION_ROADMAP.md) define las dependencias.

Referencias modificadas en esta unidad:

- Entrada y navegación en `AGENTS.md`, `docs/README.md` y `docs/agent/context-map.md`.
- Límites entre dominios en `INTEGRATION_CORE_ARCHITECTURE.md` y `docs/ai-core/ARCHITECTURE.md`. Los informes históricos `docs/architecture/INTEGRATION_CORE_GAP_ANALYSIS.md` y `docs/ai-core/REPOSITORY_AUDIT.md` enlazan el estado vigente.
- Corrección sobre membresía y sesión en `docs/architecture/HOJA-TECNICA-AGOPIFY.md`. Comportamiento operativo en `docs/ai-core/RESILIENCE.md` y anuncio en `CHANGELOG.md`.

## Fase 1 · Suspensión y progreso del worker

**Problema.** `drain()` elegía las conversaciones más antiguas antes de consultar la suspensión en `process()`. Con concurrencia uno, un turno interrumpido de A podía ocupar cada lote, mientras los mensajes de B seguían pendientes.

**Cambio.** En `apps/api/src/conversations/sales-gateway.service.ts`, Prisma filtra la suspensión antes de limitar ambas consultas. La verificación al iniciar `process()` sigue protegiendo el acceso directo. En `apps/api/test/sales-engine.e2e-spec.ts`, una regresión ejerce la entrada normal del worker, observa el envío de B, comprueba que A conserva el mensaje y el turno, reactiva A y verifica la recuperación del turno interrumpido sin duplicar el envío.

**Impacto operativo.** Usa las relaciones existentes de PostgreSQL. No requiere migraciones, variables de entorno, claves Redis, trabajos BullMQ, colecciones Qdrant, eventos, contratos HTTP ni herramientas nuevas. Mantiene las decisiones de arquitectura existentes. No requiere ADR nuevo. La entrega de canal en las pruebas utiliza un transporte de prueba. El acceso a datos y el worker ejercen la infraestructura aislada real.

## Evidencia de este árbol de trabajo

| Comprobación | Resultado |
|---|---|
| Baseline previo de router: `npm run test -w @agopify/api -- ai-model.router.spec --runInBand` | 5/5 |
| Compilación: `npm run build:api` | Pasa |
| Typecheck de aplicación: `node_modules/.bin/tsc -p apps/api/tsconfig.build.json --noEmit --incremental false` | Pasa |
| Typecheck con tests: `node_modules/.bin/tsc -p apps/api/tsconfig.json --noEmit --incremental false` | 16 diagnósticos en cinco archivos de pruebas: sales-agent-runtime.service.spec, agents-mode-auth.spec, catalog-classification.spec, media.service.spec y team-invites.e2e-spec. Sin diagnóstico en los dos archivos del incremento |
| ESLint sin autofix sobre ambos archivos desde apps/api | Gateway 35 errores, E2E 63. Misma cantidad antes y después utilizando el contenido previo del checkout. Gate pendiente |
| `npm run eval:sales -w @agopify/api` | Pasa. 41 fixtures, 38 de runtime y 3 referencias a escenarios de integración |
| `npm run eval:ai-core-training -w @agopify/api` | 55/55 casos deterministas |
| Unitarias Docker: `npm run test:docker` | 654/654 en 89 suites |
| Integración y E2E Docker, misma ejecución | Pasa `sales-engine.e2e-spec.ts`, incluyendo concurrencia, aislamiento, reactivación, recuperación y no reenvío. Globalmente 144/169 pasan. Fallan 25 casos en seis suites: theme-lifecycle, store-editor-ai, conversion-isolation, team-invites, shipping y store-subdomain |
| Contraprueba con el código anterior | Con el gateway de `f4e952c` montado en modo lectura sobre el mismo checkout y una base aislada nueva: 143/169 pasan, 26 fallan. Al comparar por nombre, la única diferencia es la nueva regresión de suspensión. Con el gateway corregido el caso aislado vuelve a pasar. Los otros 25 fallos son reproducibles en ambas versiones |
| Builds web, console y store | Pasan los tres además de API. Consola emite avisos de presupuesto CSS. Tienda genera un bundle inicial de 432,97 kB frente al umbral de aviso de 400 kB |
| Temas y fronteras de frontend | Pasan `check:boundaries`, `theme:check`, 14 pruebas de temas, 6 de runtime de temas de la tienda y 3 de Meta CAPI |
| Pruebas Angular con `--watch=false` | Web 12/12, tienda 11/11 y consola 363/363. La primera ejecución de consola devolvió código 1. La repetición aislada pasó en las 52 suites, sin editar código entre ejecuciones. Causa del primer fallo sin determinar |
| `npm run check:frontend-runtime` | Pasa para marketing, consola, redirección, caché y noindex con servidores locales temporales. El primer intento dentro del sandbox agotó la espera de health |

## Redis y Qdrant en desarrollo

Se verificaron los perfiles existentes de `docker-compose.dev.yml` con Redis 7.4-alpine y Qdrant v1.19.1. Redis devolvió `PONG` en loopback:6379 y Qdrant HTTP 200 en `/readyz` de loopback:6333. Ambos contenedores quedaron detenidos, con volúmenes persistentes, según el alcance final. `npm run dev:all` inicia las aplicaciones locales con las URL de desarrollo y la infraestructura Docker correspondiente. La secuencia para levantar solo los dos servicios está en [Operaciones](../OPERATIONS.md#desarrollo-y-pruebas). La intervención en producción quedó fuera del alcance.

## Fase 1 · Progreso durante la ventana de silencio

**Segundo incremento de confiabilidad.** Se reprodujo la postergación entre conversaciones activas con la prueba `drains a quiet conversation` en `apps/api/test/sales-engine.e2e-spec.ts`. Se asignaron fechas deterministas a mensajes pendientes de dos tenants. El hilo más antiguo recibió un mensaje adicional y el otro completó su ventana de silencio. Antes de la corrección, el primer ciclo entregó cero respuestas frente a una esperada. En `SalesGatewayService.drain` la selección de nuevas conversaciones comprueba ahora que ningún mensaje pendiente esté dentro de la ventana. Se conserva la segunda comprobación bajo el lock. El cambio reutiliza las relaciones e índices de Message y las fechas persistidas. Verificar el plan y latencia con una cola representativa antes de fijar un SLO.

**Validación del segundo incremento.** Build y typecheck de la aplicación API aprobados. Typecheck incluyendo pruebas conserva los mismos 16 diagnósticos. ESLint conserva 35 errores en el gateway y 63 en el archivo E2E. Docker aislado: 654/654 unitarias y 145/170 E2E, incluyendo toda la suite de ventas con la nueva regresión. El comprador en ráfaga conserva ambos mensajes pendientes durante el primer ciclo y recibe una sola respuesta al habilitar el siguiente lote. Los 25 fallos globales continúan en las mismas seis suites del baseline. Redis y Qdrant de desarrollo permanecen detenidos.

## Fase 1 · Progreso bajo contención de una conversación

**Baseline.** En el árbol local de `f4e952c`, suspensión y debounce ya se verificaban antes de limitar el lote. `drain()` seguía recortando los candidatos antes de intentar el lock. Con concurrencia uno, la conversación libre de B recibió cero respuestas en el primer ciclo mientras A retenía el bloqueo de la más antigua. El fallo se reprodujo por separado con lease Redis y con la transacción de PostgreSQL todavía abierta después de perder el lease.

**Implementación.** `SalesGatewayService` asigna a cada plaza un candidato de una lista compartida. La plaza avanza al siguiente si el tenant dejó de ser elegible o no obtuvo el lock. Tras entrar como propietaria termina ese intento, incluso si encontró la bandeja vacía. El método público `process()` conserva su contrato. El mecanismo existente de exclusión, los locks por tenant y conversación y las transiciones persistidas de envío conservan su responsabilidad. No se introdujeron migraciones, configuración ni dependencias.

**Prueba focalizada.** En `sales-engine.e2e-spec.ts`, dos escenarios con Redis y PostgreSQL reales toman el lock de A en una transacción independiente. En la variante PostgreSQL se elimina solo la clave del fixture mientras su propietario sigue activo. Con una plaza, B recibe una respuesta en cada uno de los dos primeros ciclos, en conversaciones distintas. A conserva su mensaje, recibe una sola respuesta al liberar el lock y el ciclo siguiente no duplica el envío. Los dos escenarios pasan. El transporte del canal está simulado.

**Límite.** La garantía se refiere a candidatos del ciclo consultado. Si los 20 turnos de recuperación y las 100 conversaciones pendientes consultadas están ocupados, una conversación fuera de esa ventana deberá esperar. El resultado mide ciclos del worker en el escenario probado. La latencia bajo carga sostenida requiere medición en un entorno representativo.

**Validación del tercer incremento.** Pasaron el build de API, el typecheck de aplicación, `eval:sales` (38 casos de runtime y 3 referencias a integración) y el currículo (55/55). En Docker pasaron 654/654 unitarias y 147/172 E2E, incluida la suite de ventas completa (18 casos). Los 25 fallos E2E restantes coinciden por nombre con los del incremento anterior. El typecheck con archivos de prueba mantiene sus 16 diagnósticos y el lint sin autofix de los dos archivos conserva los 35 y 63 errores del baseline, respectivamente.

Archivos del incremento: `apps/api/src/conversations/sales-gateway.service.ts`, `apps/api/test/sales-engine.e2e-spec.ts`, `docs/ai-core/RESILIENCE.md`, los tres documentos de seguimiento en `docs/architecture/` y `CHANGELOG.md`.

## Reanudación

**Continuidad y cierre de conversaciones de Ago.** La selección conserva la referencia de la lista mostrada. Las objeciones de precio admiten una alternativa relacionada y más económica. El rechazo libera el borrador y las solicitudes de novedades se derivan al equipo. Pasaron la compilación, 163 pruebas unitarias, 63 escenarios de AI Core, 41 escenarios de ventas offline y 41 pruebas de integración en Docker. Las tres mediciones de rendimiento del inbox quedaron fuera de la ejecución. La siguiente unidad del plan sigue en la hoja de ruta.

**Recuperación de audios.** Meta y OpenAI tienen un reintento acotado por etapa. Meta renueva la URL temporal y OpenAI reutiliza el archivo en memoria. Pasaron el build, las 12 pruebas focalizadas de WhatsApp y los 33 casos E2E de ventas en Docker.

**Notas de voz de WhatsApp.** El inbox durable conserva la referencia de Meta hasta que el worker procesa el audio. El texto resultante queda en la bandeja y alimenta el turno comercial. Ante un fallo de transcripción, el worker solicita al comprador reenviar el audio o escribir la consulta si el agente está activo. Pasaron la compilación, 662 pruebas unitarias y los 33 casos E2E de ventas en Docker, incluidos los de voz, duplicados y pausa manual. La validación con cuentas reales de Meta y OpenAI queda pendiente.

**Validación de disponibilidad.** Pasaron build, typecheck de aplicación, 656 unitarias y los 21 casos de ventas E2E en ejecución aislada posterior. La primera ejecución global registró 151/177, con los 25 fallos de las seis suites del baseline y un conflicto en el fixture que intentaba registrar dos conectores de la misma plataforma para un negocio. Se corrigió la configuración del fixture y pasó la repetición de ventas. El typecheck con pruebas conserva 16 diagnósticos fuera de los archivos del incremento. ESLint focalizado reportó deuda de formato y tipos en los archivos afectados. `git diff --check` pasa.

**Fase 4 · Disponibilidad al confirmar.** Las líneas pendientes vuelven a resolver producto y variante en el catálogo vigente. Si la selección original dejó de estar disponible, la confirmación invalida ese checkout y ofrece alternativas. El estado deja de arrastrar las líneas y la selección anterior. La política de reservas y pagos del dominio comercial sigue aplicándose al crear un pedido válido. Las pruebas pasan por el escritor real de Integration Core y el gateway, con productos de prueba para el agotamiento de una variante y la retirada de un producto. El alcance es el estado sincronizado en PostgreSQL. La frescura del origen antes de sincronizar se mide aparte.

**Validación de compra.** Docker registró 656/656 unitarias y 150/175 E2E, incluida la nueva prueba de destino y precio en el motor de ventas. Las seis suites pendientes del baseline volvieron a fallar. Catalog-scale terminó en esta ejecución.

**Compra con memoria recuperada.** La regresión de `sales-engine.e2e-spec.ts` deja un checkout pendiente con estado conversacional anterior, guarda la corrección en la memoria de cliente de PostgreSQL y vacía su clave Redis. Sin mensajes históricos, el gateway procesa la confirmación, crea el pedido para el distrito corregido y usa el precio vigente de la variante. La suite de ventas pasa en Docker. El escenario acredita la lectura local del catálogo al comprar. Queda pendiente verificar el mismo contrato cuando una sincronización externa cambia el stock o la publicación.

**Verificación del incremento de memoria.** Pasaron build, typecheck de aplicación, 656/656 unitarias, 55/55 casos del currículo y la suite E2E del motor de ventas. Docker registró 149/174 E2E, con las seis suites fallidas del baseline y un timeout de hook en catalog-scale. La consulta de esa suite devolvió el candidato esperado. ESLint sin autofix reportó 3 errores en la política, 2 en su prueba unitaria y 63 en el archivo E2E.

**Fase 3 · Memoria y correcciones.** El merge de una corrección durable vigente actualizaba `customerFacts`, pero dejaba la respuesta anterior en `answeredQuestions`, que tiene prioridad al construir el bloque de hechos confirmados. Dos pruebas unitarias reprodujeron el desfase con destino y preferencia. Ahora el merge sincroniza la respuesta registrada y la entrada del resumen cuando existe. La prueba de integración guarda la corrección en PostgreSQL, borra la clave Redis y reconstruye el contexto sin historial, usando un estado conversacional anterior. Se conserva la precedencia de los hechos conversacionales más recientes. Sin migraciones.

**Fase 2 · Perfiles y herramientas.** Contrastados los cuatro puntos de entrada con sus servicios y pruebas. La matriz de permisos está en [AGO_EXPERIENCES.md](../ai-core/AGO_EXPERIENCES.md). El adaptador conserva el mensaje del proveedor, incluidos los `tool_calls`. El asistente de texto consumía directamente su `content`, incluso cuando el mensaje proponía una acción comercial. En `console-assistant.service.ts` ahora se descarta ese resultado antes de proyectarlo en la respuesta. El comprador sigue usando el registro de herramientas de ventas y el playground fija el modo de simulación. Sin migraciones ni cambios de contrato.

Los dos casos HTTP añadidos en `ago-experiences.e2e-spec.ts` inyectan una respuesta de proveedor que afirma haber creado un pedido junto con una llamada de herramienta. Ejercen el router real, la ruta pública y la ruta de consola autenticada. Verifican la respuesta de respaldo y la ausencia de la confirmación falsa. Este control se aplica a mensajes con propuestas estructuradas de herramienta. La veracidad de todas las afirmaciones en texto libre sigue siendo una cuestión de evaluación.

**Validación de perfiles.** Pasaron el build, el typecheck de aplicación, las 654 pruebas unitarias y toda la suite HTTP de experiencias de Ago con ambas regresiones. Docker registró 149/174 E2E. Los 25 fallos restantes corresponden a las mismas seis suites del corte anterior. El typecheck con pruebas conserva 16 diagnósticos fuera de los archivos del incremento. ESLint sin autofix conserva 99 errores en el servicio y 46 errores y un aviso en la prueba HTTP, comparados con el contenido previo normalizado a LF. `git diff --check` pasa para ambos archivos.

1. Priorizar Ago Core. El estado de la reconciliación de stock remoto y reservas locales figura en el último incremento de fase 4.
2. Continuar con perfiles, contexto y memoria según el roadmap. El scoring y los seguimientos dependen de datos y autorización.
3. Retomar los demás gates rojos del baseline después del trabajo de Ago Core. La aprobación de producción queda abierta.

## Fase 0 · Aislamiento en recuperación de carritos

El primer 404 de `conversion-isolation.e2e-spec.ts` ocurría al capturar el carrito. Los negocios del fixture heredaban Inicia (`START`), que carece de la integración de tienda en el catálogo de planes. La ruta usa `StorefrontPublicService.access` y solo expone la tienda publicada cuando la integración está activa y el plan la habilita. Se configuró Crece (`GROW`) en ambos fixtures para probar la ruta con tiendas públicas elegibles.

La prueba cruzada comprueba que la tienda B ofrece recuperación y que el token restaura el carrito en A. Las llamadas de restauración, revocación y actividad contra B deben recibir el 404 de autorización del enlace. El resto de la suite comprueba consentimiento, persistencia, revalidación de precio y stock, filtrado de recomendaciones y cancelación al revocar. El cambio se limita a la cobertura E2E.

**Validación.** En `agopify_test`, Jest E2E con `--runInBand --runTestsByPath test/conversion-isolation.e2e-spec.ts test/storefront-isolation.e2e-spec.ts` aprobó 15/15 (5 de conversión y 10 de tienda). Pasaron el build de API, el typecheck de aplicación y ESLint del archivo modificado. El typecheck con pruebas conserva los 16 diagnósticos documentados en otros archivos.

**Suite global.** `npm run test:docker` aprobó 655/656 pruebas unitarias. La conversión de AVIF en `media.service.spec.ts` agotó el límite de 5 s y el runner terminó antes de iniciar las E2E globales. La repetición serial del archivo de medios aprobó 15/15 en Docker. La validación global continúa pendiente. El siguiente gate del roadmap es publicación de temas.

## Fase 0 · Ciclo de publicación de temas

La reproducción inicial en `agopify_test` dio 1/11. Nueve casos usaban tiendas con el plan Inicia por defecto y quedaban fuera del editor o del escaparate. Los fixtures ahora declaran Crece. La primera repetición dio 10/11 y aisló el 400 del recorrido de alta por HTTP. Al elegir Stride desde ajustes se prepara su versión vigente; la prueba pedía después importar una muestra de la versión 1.1.0, sin ruta de migración desde la selección vigente. El recorrido ahora importa la muestra para la selección que devuelve el editor. Los casos con versiones fijadas conservan la cobertura de migración 1.0.0 → 1.1.0.

El alcance es la prueba E2E. Se ejercen la elegibilidad comercial, autenticación, revisión de borrador, vista previa firmada, publicación, restauración, programación y preservación de productos y pedidos. La verificación de vista previa usa la respuesta HTTP de la API. La inspección visual del iframe queda fuera de este corte.

**Validación.** En Docker con `agopify_test`, las suites `theme-lifecycle`, `storefront-isolation` y `conversion-isolation` aprobaron 26/26, incluidos los 11 casos de temas. Pasaron el build y el typecheck de aplicación de la API. `theme:check` validó 12 releases. `theme:test` aprobó 14/14 y `theme:test:store` 6/6. ESLint focalizado conserva deuda en el archivo, con 259 errores y 8 avisos frente a 266 errores y 8 avisos en el baseline. Sigue pendiente la corrida global.

## Fase 0 · Asistente del editor de tienda

La suite original aprobó 8/9 en `agopify_test`. El caso de reescritura de portada esperaba una respuesta anterior al campo `mode` del contrato. Ahora ejerce la ruta autenticada `POST /api/v1/store/editor/ai/page`, verifica `mode: rewrite` al omitir el modo y exige que la propuesta excluya las secciones y bloques restringidos. Comprueba en PostgreSQL que la generación deja intactos el borrador y el contenido público y registra un solo uso de texto. El proveedor se sustituye con una respuesta de prueba. La corrección se limita a la cobertura de la API.

**Validación.** Docker aislado aprobó 20/20 E2E entre `store-editor-ai` (9) y `theme-lifecycle` (11), y 18/18 unitarias de texto e imagen. Pasaron el build y el typecheck de aplicación de la API, ESLint del archivo modificado y `git diff --check`. La corrida global sigue pendiente.

## Fase 4 · Frescura de catálogo externo al confirmar una compra

Para un pedido nuevo, Ago consulta en PostgreSQL el vínculo del producto externo, su última fecha de sincronización y el estado del conector del mismo negocio. El umbral inicial es de 24 horas y se configura con `SALES_EXTERNAL_CATALOG_MAX_AGE_MINUTES`. Si el vínculo está inactivo, la fecha falta, está vencida o está en el futuro, o el conector no está conectado ni sincronizando, Ago comunica que no puede confirmar precio y disponibilidad y pausa la conversación para revisión humana. La traza persistida registra el motivo, el estado del conector y la edad en segundos. La ruta de pedidos conserva el control de precio, stock e idempotencia; un pedido existente puede reutilizarse.

La política se aplica al checkout automático en producción. La antigüedad corresponde al producto y su representación sincronizada, con una ventana posible de cambios remotos desde ese momento. El error del conector se simula con su estado persistido; no se conectó a un proveedor real. La consulta usa el índice por negocio e identificador interno. Sin migraciones ni cambios en los contratos HTTP.

**Validación.** El motor de ventas aprobó 24/24 E2E en Docker aislado con PostgreSQL, Redis y Qdrant. Los casos nuevos cubren una selección reciente que crea el pedido, una selección vencida y un conector en error que derivan sin crear el pedido. Las suites de herramientas y validación de entorno aprobaron 66/66 unitarias, incluida la falta de fecha de sincronización sin consulta al proveedor de pagos. Pasaron el build, el typecheck de aplicación, `eval:sales` (38 casos de runtime y 3 referencias a integración) y `git diff --check` focalizado. La corrida global sigue pendiente.

ESLint focalizado sigue reportando deuda de formato y tipos en archivos del incremento.

## Fase 4 · Verificación puntual del origen en el checkout de Ago

Integration Core usa el vínculo y las credenciales del mismo negocio para consultar el producto cuando el checkpoint local requiere verificación. Se admiten los adaptadores conectables que declaran lectura de producto, inventario y precio. Un conector con error puede acreditar recuperación con una lectura satisfactoria. Una conexión deshabilitada o que requiere autorización queda fuera de la consulta.

El checkout comparte un plazo de tres segundos para las verificaciones externas. La lectura del producto y de sus variantes respeta el mismo plazo. Las respuestas parciales de un producto con variantes se rechazan. Se comprueba que el vínculo y el conector sigan vigentes, se vuelve a leer el catálogo local, se conserva la selección y se exige coincidencia de precio y stock suficiente. Un cambio de precio, una variante retirada o el agotamiento derivan al equipo antes de crear el pedido. La verificación puntual es de solo lectura y mantiene la sincronización y sus checkpoints a cargo de Integration Core.

El alcance es un pedido nuevo de Ago. No se modifican el contrato HTTP, el esquema ni las variables de entorno. La evidencia de integración usa respuestas remotas simuladas. La siguiente unidad es reconciliar una oferta que cambió y pedir una nueva confirmación al comprador.

**Validación.** Pasaron 30/30 casos E2E de ventas y 101/101 unitarias focalizadas en Docker. El aumento de fixtures había llenado el lote de indexación de Qdrant en una ejecución intermedia. La prueba ahora prioriza exclusivamente el trabajo del producto que verifica y la repetición pasó. También pasaron el typecheck de aplicación, `eval:sales` y `git diff --check`. ESLint focalizado conserva deuda de formato en los archivos existentes. Sigue pendiente la corrida global y la comprobación con comercios externos reales.

## Fase 4 · Reconfirmación del precio sincronizado

Ago registra el precio unitario en las líneas pendientes nuevas. Cuando retoma esa selección y el catálogo local tiene otro precio, conserva producto, variante y cantidad, muestra la oferta vigente y espera una aceptación explícita. Un dato de envío o una solicitud de enlace no acepta el cambio. La creación del pedido conserva las verificaciones de catálogo y el control idempotente existentes. El estado previo sin cotización mantiene su lectura y comportamiento compatibles. No hay migración ni cambio de contrato HTTP.

La E2E usa el escritor real de Integration Core para cambiar el precio de la variante de 2 000 a 2 500 céntimos. Comprueba que confirmar la compra con la cotización anterior y luego repetir el distrito deja cero pedidos. El «sí» posterior crea el pedido con la misma variante al precio actualizado. Pasaron 34/34 E2E del motor en Docker aislado. Quedan abiertos la disponibilidad parcial y el cambio detectado únicamente en el origen remoto, que sigue el flujo de revisión humana.

Pasaron el build de API, 95/95 pruebas unitarias focalizadas y `git diff --check`. ESLint focalizado sigue reportando incidencias en los archivos del cambio. La corrida global queda pendiente.

## Fase 4 · Carrito parcialmente disponible

Ago coteja las líneas pendientes con el catálogo del canal y conserva el carrito original mientras el comprador decide. Presenta las líneas disponibles y solo retira las demás ante «solo lo disponible», si coincide el conjunto que acaba de ofrecer. Si cambia el conjunto, pide confirmación de nuevo. La operación continúa por el flujo de precio, envío y pedido existente. Sin migraciones ni cambios de contrato HTTP.

El incremento cubre retirar líneas que quedaron indisponibles. La sustitución dentro del carrito y la reducción de cantidades con stock insuficiente siguen pendientes.

**Validación.** Pasaron 35/35 casos E2E de ventas en Docker aislado, 95/95 unitarias focalizadas, el build de API y `git diff --check`. La regresión agota una de dos variantes con el escritor de Integration Core. Pedir el enlace deja cero pedidos y la aceptación explícita crea un pedido con una sola línea, la variante que sigue disponible. ESLint sigue reportando incidencias y la corrida global queda pendiente.

## Fase 4 · Sustitución de una variante en el carrito

Si una línea con variante se agota en un carrito parcialmente disponible, Ago propone hasta tres variantes del mismo producto que siguen disponibles y que no están ya en el carrito. La selección numérica se resuelve contra los identificadores ofrecidos, y se verifica otra vez su elegibilidad en el catálogo del canal. El comprador conserva las demás líneas y debe confirmar el carrito actualizado antes de crear el pedido. Se reutilizan el control de precio, la reserva transaccional de stock y la idempotencia. Sin migraciones ni cambios de contrato HTTP.

El alcance es la sustitución entre variantes del mismo producto. La sustitución entre productos y el ajuste de cantidades siguen pendientes.

**Validación.** Pasaron 36/36 casos E2E en Docker aislado, 95/95 unitarias focalizadas, el build de API y `git diff --check`. La regresión agota una variante con el escritor de Integration Core, conserva la segunda y elige una tercera a 3 000 céntimos. Pedir el enlace deja cero pedidos. La aceptación explícita crea un pedido con la variante elegida y la línea conservada. ESLint sigue reportando incidencias y la corrida global queda pendiente.

## Fase 4 · Ajuste de cantidades con stock insuficiente

Al retomar un carrito, Ago asigna el stock rastreado por variante o producto a las líneas en orden del carrito. Si el saldo es insuficiente, presenta las cantidades que puede ofrecer y conserva el carrito original. Una aceptación explícita solo aplica si la propuesta coincide con el catálogo vigente. Tras ajustar el carrito, Ago pide confirmar la compra y utiliza las comprobaciones existentes de precio, envío y reserva transaccional. Sin migraciones ni cambios de contrato HTTP.

La oferta anticipada cubre stock rastreado por variante o producto. Los conjuntos cuyos componentes comparten inventario conservan la comprobación transaccional de sus componentes al crear el pedido.

**Validación.** Pasaron 37/37 E2E en Docker aislado, 95/95 unitarias focalizadas, el build de API y `git diff --check`. La regresión solicita cuatro unidades con dos disponibles, sincroniza una nueva reducción a una unidad antes de aceptar y comprueba que Ago emite una propuesta nueva. El pedido se crea por una unidad tras aceptar la propuesta vigente y confirmar el carrito. ESLint sigue reportando incidencias y la corrida global queda pendiente.

## Fase 4 · Sustitución entre productos

El comprador puede pedir «alternativas para 1» para una línea agotada. Ago consulta el catálogo del negocio y canal, acota por categoría si la conoce y ofrece hasta tres productos físicos sin variantes en la moneda del carrito, con stock para la cantidad solicitada. Resuelve «cambia 1 por 1» contra los identificadores ofrecidos y revalida la alternativa. Conserva las otras líneas, muestra el subtotal actualizado y el total con envío cuando hay cotización, y pide confirmación antes de pasar al pedido. La reserva transaccional y la idempotencia conservan el control del pedido. Sin migraciones ni cambios de contrato HTTP.

El alcance es el carrito parcialmente disponible y el reemplazo por un producto físico simple. La elección de variantes de otro producto y la reconciliación de una divergencia remota siguen abiertas.

**Validación.** Pasaron 38/38 E2E en Docker aislado, 95/95 unitarias focalizadas, el build de API y `git diff --check`. La regresión reemplaza una variante agotada por otro producto a 3 200 céntimos, verifica que pedir el enlace deja cero pedidos y confirma que el pedido final conserva la otra línea. ESLint focalizado sigue reportando incidencias y la corrida global queda pendiente.

## Fase 4 · Reconciliación de precio remoto

Si el conector autorizado verifica otro precio para la misma selección y conserva stock suficiente, Integration Core actualiza el precio mediante una transacción serializable que verifica el vínculo, el negocio y el precio local previo. Ago relee el catálogo del canal, conserva las líneas, muestra el precio actualizado y exige aceptación explícita antes de crear el pedido. La verificación siguiente puede detectar otro cambio mientras espera al comprador.

El incremento escribe solo precios y mantiene el checkpoint de sincronización y los saldos de stock. Si falta inventario en el origen, se retiró la variante o la lectura es inconclusa, el equipo conserva la revisión. El siguiente trabajo debe conciliar inventario remoto con reservas locales.

**Validación.** Pasaron 38/38 E2E en Docker aislado, 98/98 unitarias focalizadas, el build de API y `git diff --check`. La prueba simula que el origen cambia el precio de S/ 20 a S/ 25, confirma el precio actualizado con stock local intacto y comprueba que pedir el enlace deja cero pedidos. El «sí» posterior vuelve a verificar el origen y crea el pedido a S/ 25. El lint focalizado sigue reportando incidencias. La corrida global y las pruebas con comercios externos reales quedan pendientes.

## Fase 4 · Reconciliación de cantidades y reservas locales

**Corte del 6 de diciembre de 2026.** El árbol ya contenía la reconciliación de precio remoto, el ajuste de cantidades con catálogo local y los cambios recientes de descubrimiento de Ago. Esta unidad extiende el chequeo remoto del checkout. Integration Core consulta el vínculo autorizado y lee catálogo y reservas del mismo negocio en una instantánea de PostgreSQL. Al saldo reportado por el origen le descuenta las líneas en estado `held` y las reservas de LIVE todavía pendientes de traslado a un pedido. Usa las asignaciones registradas cuando una reserva corresponde a un conjunto. Ago aplica además el límite del saldo local y distribuye cantidades repetidas en orden de carrito.

Ago conserva la selección hasta que el comprador responde «acepto las cantidades». El «sí» posterior exige otra lectura del origen aunque el checkpoint se haya renovado. Si queda menos stock, presenta la propuesta revisada. Si el conector pierde autorización, desaparece el vínculo o no puede verificar la selección, el equipo continúa la atención. La reconciliación de stock es de lectura. No escribe saldos, no mueve el checkpoint ni introduce una migración o un cambio HTTP. El flujo existente conserva la idempotencia del pedido y el aislamiento de los cobros.

**Operación.** Se reutilizan los conectores, el plazo de verificación, el estado durable de la conversación y la vía de derivación vigentes. No se requieren ADR, variables, claves Redis, trabajos BullMQ, colecciones Qdrant ni eventos nuevos. Los campos opcionales de las líneas pendientes son compatibles con conversaciones previas. Para desplegar, aplicar la versión de API por el proceso habitual y observar los resultados de verificación y derivación en un conector de prueba. Para revertir, volver a la versión previa de API sin revertir datos ni migraciones. Antes de retomar una propuesta externa vigente con la versión anterior, el equipo debe volver a confirmar sus cantidades, ya que esa versión no interpreta el marcador de verificación.

El intervalo entre verificar y crear un pedido sigue sujeto a cambios del origen y a concurrencia entre checkouts. La validación con proveedores reales y la medición en colas de alto volumen siguen abiertas. La siguiente unidad del roadmap centrada en Ago Core es el scoring explicable a partir de señales persistidas y deduplicadas por negocio.

**Evidencia.** El escenario nuevo de `sales-engine.e2e-spec.ts` usa PostgreSQL y el gateway reales con inventario de Magento simulado. Para un carrito de cuatro unidades, el origen informa cinco y hay dos reservadas. Ago ofrece tres y mantiene intacto el saldo local. Tras aceptar, el origen baja a cuatro y Ago ofrece dos incluso si el checkpoint acaba de renovarse. Solo crea el pedido después de aceptar la segunda propuesta y volver a confirmar.

| Comprobación | Resultado |
|---|---|
| Build y typecheck de aplicación de API | Aprobados |
| Entrenamiento de Ago Core y evaluación histórica | 57/57 deterministas. Evaluación histórica con 42 fixtures aprobada |
| Docker unitarias | 679/679 |
| Docker E2E global | 188/197. Pasa `sales-engine`, incluida la regresión. Los nueve fallos en invitaciones, envío y subdominios se reprodujeron previamente con el código anterior. `catalog-scale` registró un timeout de hook en la corrida global |
| Repetición Docker aislada | 43/43 entre `sales-engine` y `catalog-scale`, con 20 s de límite para los hooks |
| ESLint focalizado, entradas normalizadas a LF | Sigue pendiente. Frente a `HEAD`, runtime 453 → 459 y herramientas 93 → 95 incluyendo cambios locales previos. Verificación externa 53 → 70, stock 11 → 10, contexto 30 → 30 y E2E 154 → 154 |
| `git diff --check` | Aprobado |

## Ago Core · Intención de compra y cobro manual en chat

**Corte del 7 de diciembre de 2026.** Una compra explícita que identifica un solo producto presentado tiene prioridad sobre navegar su categoría. Ago pide la cantidad pendiente y calcula el envío con las reglas del negocio. Si falta una tarifa, sigue el flujo existente de coordinación de entrega antes de cobrar.

Para pedidos con un total positivo en PEN y sin Mercado Pago conectado, Ago consulta los medios manuales completos del negocio. Muestra sus nombres y deriva el envío de instrucciones y la verificación del abono al equipo. La simulación informa el paso sin abrir enlaces de cobro ni revelar cuentas o códigos QR. El reporte de abonos por el comprador conserva su recorrido existente en la tienda web.

La regresión HTTP del simulador compra tres tazas, resuelve «SJL», calcula S/ 97.70 y muestra Yape sin crear un pedido real. El entrenamiento determinista añade los casos E1 y E9 para selección y pago manual.

**Validación.** Pasaron el build de API, 101 unitarias focalizadas, 59 casos de entrenamiento y los 43 casos de la evaluación histórica. Docker aprobó 686 unitarias y 191/200 E2E, incluidas las suites de Ago y la regresión HTTP. Los nueve fallos globales corresponden a los casos previos de invitaciones, envío y subdominios.

### Instrucciones de cobro en WhatsApp

**Corte del 10 de diciembre de 2026.** Tras confirmar el total de un pedido elegible, Ago adjunta los QR configurados de Yape o Plin y muestra banco, titular, cuenta y CCI según lo que el negocio haya guardado. En canales sin envío de QR, el equipo coordina ese medio. El comprador puede compartir su comprobante por el chat para que el equipo verifique el abono. El simulador muestra los medios y conserva el aviso de prueba. La selección abreviada «quiero la bolsa» avanza a cantidad si identifica inequívocamente un producto presentado de esa categoría.

La integración con Meta usa la ruta de adjuntos existente. La imagen de cobro se decodifica en memoria y los datos de cuenta permanecen fuera del contexto que recibe el modelo. No hay cambios de esquema o de configuración. Pasaron el build, 118 unitarias focalizadas, 59 casos de entrenamiento y 45 E2E aisladas de ventas y experiencias de Ago. La entrega por Meta con una cuenta real queda pendiente.

## Fase 5 · Oportunidad y scoring inicial de Ago

**Corte del 10 de diciembre de 2026.** El contraste con el árbol vigente confirmó que el último incremento de cobro manual en chat ya estaba implementado y que faltaba un dominio persistente de oportunidad y score. Se añadió `SalesOpportunity` por conversación y `LeadScoreEvent` por señal y mensaje, ambos con negocio propietario. El gateway registra las señales al aceptar el turno, dentro de la misma transacción que guarda el estado. La oportunidad queda separada de la memoria permanente del cliente y el score no se comunica como probabilidad de compra ni habilita automatizaciones.

Las reglas v1 ponderan interés de producto, selección, checkout, intención explícita de compra y pedido creado. La intención explícita se detecta en los mensajes entrantes, no se deduce del estado de checkout. Cada tipo de señal suma una sola vez por oportunidad; la clave de negocio, mensaje y señal impide duplicar eventos. El historial conserva score anterior, posterior, puntos, versión y referencia al mensaje, sin copiar el cuerpo ni datos de contacto. La temperatura se deriva de los rangos del plan maestro. Las señales repetidas dejan intactos el score, la fecha y el historial. La transacción verifica que la conversación pertenece al negocio antes de escribir.

**Operación.** Migración aditiva `20261211010000_lead_scoring`; no hay backfill, variable de entorno, contrato HTTP, trabajo de cola ni colección Qdrant nuevos. La API previa puede convivir con las tablas nuevas. Para revertir comportamiento, volver a la versión previa de API; las tablas históricas pueden permanecer hasta una decisión posterior de retención. La siguiente unidad es corrección y replay reproducible con reglas configurables y ventanas de señal. Decay, dimensiones independientes y explicación en consola siguen pendientes.

**Verificación.** `npm run build:api` y 3/3 pruebas unitarias focalizadas aprobaron. Docker aislado aplicó las 29 migraciones, incluidas las tablas nuevas, y aprobó 694/694 unitarias. La suite E2E de ventas aprobó, incluido el caso nuevo de repetición de mensaje y rechazo de escritura cruzada. La primera corrida global aprobó 194/203 E2E; los nueve fallos corresponden a invitaciones, envío y subdominios, las mismas tres suites ya registradas en el baseline. La segunda corrida tras la última aserción del gateway confirmó 694/694 unitarias y 194/203 E2E, con los mismos nueve fallos en las mismas tres suites. La prueba de checkout de ventas aprobó y comprobó que el gateway creó oportunidad y eventos. La generación local de Prisma con motor falló por una DLL bloqueada en Windows; la generación sin motor y la generación normal en Docker aprobaron.

## Fase 5 · Reglas, correcciones y replay del score

**Corte del 10 de diciembre de 2026.** La unidad siguiente del roadmap era el recálculo reproducible del scoring inicial. El repositorio conservaba cambios locales de pedidos y consola; esta unidad no los altera. `SalesScoringPolicy` guarda ponderaciones y ventana por negocio. `LeadScoreEvent` identifica correcciones manuales mediante fuente, motivo, usuario y puntos originales. El replay ordena la evidencia persistida, aplica saturación por tipo de señal dentro de la ventana, conserva la entrada original de una corrección aun cuando el score toca un límite y recalcula antes/después, puntos, temperatura y versión. Cambiar una política vuelve a reproducir las oportunidades del negocio dentro de la transacción; el tiempo máximo se amplió a dos minutos para ese recorrido. No usa datos sensibles para ajustar el score ni lo presenta como probabilidad.

La API autenticada ofrece lectura de reglas, lectura de oportunidad e historial, actualización de reglas y corrección manual. Solo OWNER y ADMIN pueden modificar reglas o corregir. El negocio se deriva de la sesión. La corrección exige UUID idempotente y registra usuario y razón acotada; una repetición no añade eventos. El gateway conserva la escritura transaccional de señales. Una consulta o corrección de una conversación de otro negocio se rechaza. La migración `20261211030000_scoring_replay` es aditiva; no cambia contratos de tienda, pagos, Redis, Qdrant ni trabajos de cola. La API anterior tolera las nuevas columnas y tabla; revertir el comportamiento requiere volver a la versión previa de API, sin eliminar los registros históricos.

Quedan pendientes decay específico por ciclo de compra, dimensiones comerciales independientes, interfaz de explicación en consola y validación de escalabilidad para negocios con muchas oportunidades. La siguiente unidad del roadmap queda registrada allí.

**Validación.** La migración aditiva se aplicó en `agopify_test` junto a las migraciones existentes. Pasaron `npm run build:api`, 6/6 pruebas focalizadas de scoring y permisos, y 697/697 unitarias Docker. La corrida global aprobó 195/204 E2E, incluida la suite completa de ventas con corrección idempotente, cambio de reglas, replay y rechazo cruzado. Los nueve fallos restantes se concentran en las mismas tres suites del baseline: invitaciones, envío y subdominios. `git diff --check` focalizado aprobó. El 11 de diciembre, la prueba de colisión de UUID reveló que la primera política personalizada debía empezar en v2. Se corrigieron la numeración y la comparación de ponderaciones para que guardar los mismos valores sea idempotente. Después del ajuste, la suite aislada de ventas aprobó 40/40, incluida la colisión, el replay y el aislamiento.

## Fase 5 · Recencia y explicación de oportunidades en Mensajes

**Corte del 11 de diciembre de 2026.** La API calcula el score vigente al consultar la oportunidad. Usa la ventana configurada por negocio como unidad de tiempo. El interés pierde peso linealmente en una ventana. La selección y la solicitud de compra usan dos ventanas y la confirmación usa tres. Un pedido pendiente de pago protege la señal de confirmación. Los pedidos creados y los ajustes manuales conservan su peso. El cálculo usa una sola fecha de corte, conserva el historial de puntuaciones y evita renovar señales por arrastre del estado anterior en mensajes sin nueva evidencia.

Mensajes solicita la explicación al abrir Oportunidad. Presenta el score vigente, la temperatura, los puntos por señal y el motivo de las correcciones. Etapa, estado de oportunidad, historial de compras del hilo, sentimiento, prioridad y asignación se muestran por separado. El estado usa el pedido vinculado y el estado comercial. La prioridad usa reclamos y atención pendiente. El historial de compras está limitado a la conversación y el sentimiento se marca como desconocido cuando no hay evidencia de reclamo. La recencia no modifica el estado comercial, los hechos confirmados ni la asignación. La API conserva los campos existentes y añade la proyección vigente. No requiere migración ni tarea periódica.

Pasaron los builds de API y consola, 6 pruebas focalizadas de API y 25 pruebas de Mensajes. El validador de tipografía informa dos incidencias en productos fuera de esta unidad. La validación visual en navegador y la calibración con conversaciones reales quedan pendientes.

Docker aprobó 699/699 pruebas unitarias y 195/204 E2E. La suite de ventas pasó completa e incluyó la regresión de recencia con aislamiento entre negocios. Los nueve fallos globales corresponden a las tres suites del baseline de invitaciones, envío y subdominios.

## Fases 6–7 · Recordatorio de pago acordado por WhatsApp

**Corte del 11 de diciembre de 2026.** El código vigente ya calculaba la recencia y mostraba la explicación de oportunidades en Mensajes. La siguiente unidad del roadmap se acotó a un recordatorio por pedido de WhatsApp en estado pendiente de pago. El equipo lo programa por API autenticada tras acordarlo con el comprador. El ingreso firmado por Meta vincula el mensaje explícito al pedido que estaba activo al recibirlo. Una simulación, un mensaje de otro hilo o un consentimiento previo a la intervención humana carecen de validez para programar.

`PaymentReminder` guarda oportunidad, pedido, mensaje de consentimiento, fecha de Meta, operador, versión de política, hora, estado y motivo. PostgreSQL deduplica por pedido y mensaje de consentimiento. El sondeo reutiliza el lock de conversación y comprueba compra, respuesta posterior, baja, intervención, estado del plan y el canal, ventana y disponibilidad local. La transición persistente a `PROCESSING` precede al envío. Si Meta no confirma la aceptación, el registro pasa a `FAILED` y requiere revisión. El control de negocio se resuelve antes de enviar, con los datos vigentes en la última lectura.

**Operación.** Aplicar la migración aditiva `20261211040000_payment_reminders` antes de desplegar la API. En una reversión, volver a la API anterior y conservar la tabla para auditoría. Antes de reactivar el worker después de un rollback, revisar las tareas antiguas: la versión anterior podía continuar la conversación sin registrar algunas señales de cancelación del recordatorio. El [contrato de programación](../ai-core/AI-SALES-ENGINE.md#recordatorios-de-pago-por-whatsapp) documenta el consentimiento y la baja. La validación con Meta real, las plantillas fuera de ventana y la programación desde consola siguen abiertas. El roadmap prioriza ahora la explicación de la oportunidad en el perfil de cliente.

**Verificación.** Docker Desktop respondió con ejecución fuera del sandbox. Las 32 migraciones se aplicaron en PostgreSQL aislado y pasaron el build de API, la evaluación de ventas (43 fixtures) y 699/699 unitarias. La corrida global aprobó 195/204 E2E existentes, incluidas ventas y conexiones de WhatsApp. Persisten los nueve fallos del baseline en invitaciones, envío y subdominios. La nueva suite tuvo un error de sintaxis en la corrida global. Tras corregirlo, pasó 8/8 en una base aislada nueva. Probó el ingreso firmado, el rechazo de consentimiento simulado y de accesos cruzados, el envío único con dos workers, la cancelación por pago, baja, respuesta o intervención humana, la disponibilidad y la supresión de reenvíos inciertos. El transporte de WhatsApp se sustituyó en las pruebas.

## Fase 8 · Perfil comercial del cliente en Mensajes

**Corte del 11 de diciembre de 2026.** El contraste con el árbol de trabajo confirmó el recordatorio de pago y el panel Oportunidad. Mensajes incorpora **Perfil del cliente**, con la última interacción del comprador, los diez pedidos más recientes fuera de borrador, el historial reciente de recordatorios y la baja cuando corresponde. La explicación reutiliza el panel de oportunidad, distingue los puntos vigentes de la evolución registrada y conserva el acceso directo existente. La actividad y el score se solicitan al abrir el perfil, con reintentos independientes y descarte de respuestas de la conversación anterior.

La API autenticada añade `GET /api/v1/conversations/:conversationId/customer-profile`. Deriva el negocio de la sesión, restringe las relaciones al mismo hilo y limita los campos a fechas y datos comerciales visibles. La identidad queda limitada al hilo del canal. No requiere migración nueva ni modifica la entrega de recordatorios. En el despliegue, actualizar la API antes de la consola. La siguiente unidad es filtrar la bandeja por etapa y estado de oportunidad.

**Verificación.** Pasaron los builds de API y consola, los 27 escenarios de Mensajes y los 9 E2E de la suite aislada `payment-reminders`. La regresión HTTP comprueba sesión, acceso cruzado, separación entre hilos y perfil vacío. La consola verifica carga bajo demanda, errores recuperables y descarte de una respuesta anterior. La corrida completa de consola aprobó 428/432 pruebas. En la repetición focalizada pasó Métricas y persistieron dos fallos de Catálogo y uno de Vendedores IA, fuera de la unidad. El validador tipográfico conserva dos incidencias en Productos. La inspección visual quedó pendiente porque el acceso al navegador local no estaba disponible en este chat.

## Fase 8 · Filtros de oportunidad en Mensajes

**Corte del 11 de diciembre de 2026.** La bandeja permite combinar etapa, estado, canal, búsqueda por nombre o teléfono y los filtros de atención y ventas. La URL conserva la selección y «Limpiar filtros» restaura la vista general sin cerrar el hilo activo. La API valida etapa y estado, limita la consulta al negocio autenticado y aplica los filtros antes del máximo de 100 resultados. Los filtros comerciales seleccionan conversaciones con oportunidad registrada y usan la etapa del estado comercial y el pedido vinculado, o el pedido más reciente cuando el estado carece de vínculo. No se requiere migración. Para desplegar, actualizar la API antes de la consola.

**Verificación.** Pasaron los builds de API y consola, las 28 pruebas de Mensajes y los 10 E2E de la suite aislada de recordatorios. La regresión HTTP recupera una coincidencia antigua detrás de 101 oportunidades recientes, comprueba el aislamiento entre negocios y contrasta la etapa y el estado con el panel de oportunidad. La prueba de consola verifica restauración desde la URL, combinación de filtros y regreso a la vista general. La inspección visual en navegador queda pendiente.

## Fase 9 · Espera del inbox y latencia del runtime

**Corte del 11 de diciembre de 2026.** El commit `534011be` ya contenía los filtros de oportunidad y sus pruebas. El roadmap dejaba abierta la medición operativa, y el endpoint autenticado `GET /api/v1/agent-engine/metrics` solo devolvía resultados por estado, fallos de índice y el total de mensajes pendientes.

El endpoint añade el corte `asOf`, el conteo de hilos y mensajes elegibles y la mayor espera desde el fin de su ventana de silencio. Usa el mismo valor de configuración que el worker y excluye negocios suspendidos del conteo elegible. Los percentiles p50, p95 y p99 de latencia del runtime se calculan sobre trazas numéricas válidas de siete días, con número de muestras y valores nulos si faltan mediciones. Los campos anteriores conservan su contrato. Las consultas agregadas se restringen al negocio autenticado y no exponen trazas individuales. No requiere migración ni configuración nueva.

**Verificación.** Pasaron `npm run build:api`, `git diff --check` y 41/41 E2E de `sales-engine` en Docker aislado. El caso nuevo comprueba ráfagas, debounce cero, suspensión, alcance por negocio, ausencia de muestras y exclusión de datos inválidos o antiguos. Con tres muestras sintéticas obtiene p50 de 40 ms y p95 y p99 de 90 ms. Estas cifras verifican el cálculo. La siguiente unidad mide la cola bajo carga representativa y contención para establecer una línea base. Quedan abiertas la entrega por canal, el coste y el ensayo de restauración.

## Fase 9 · Línea base reproducible de la cola multitenant

**Corte del 11 de diciembre de 2026.** El commit `f4ddf895` ya exponía las métricas de espera y latencia. Faltaba un ensayo reproducible que hiciera competir a varios negocios por las mismas plazas de procesamiento. `npm run benchmark:ago-inbox` ejecuta dos escenarios optativos contra PostgreSQL, Redis y Qdrant aislados. Usa un worker, cuatro negocios, 128 conversaciones y 256 mensajes sintéticos por escenario. El transporte se simula y las respuestas se generan de forma determinista.

El ensayo compara cuatro y ocho plazas, registra la espera desde el fin de la ventana de silencio hasta la creación del turno y comprueba progreso de otros negocios con una conversación bloqueada durante tres ciclos. Valida que cada conversación tenga un turno enviado con sus dos mensajes y que la cola se vacíe. Los resultados se agregan por cohorte sin datos de contacto. El comando y las condiciones están en [Operaciones](../OPERATIONS.md#desarrollo-y-pruebas).

| Plazas | Muestras | Espera p50 | Espera p95 | Espera p99 | Drenado | Ciclos |
|---:|---:|---:|---:|---:|---:|---:|
| 4 | 128 | 7 689 ms | 15 179 ms | 15 674 ms | 15 766 ms | 32 |
| 8 | 128 | 3 618 ms | 7 569 ms | 7 574 ms | 7 629 ms | 16 |

**Verificación.** Pasaron el build, la validación del script y los 43 E2E de ventas, incluidos los dos escenarios de medición en Docker aislado. Se corrigió la preparación de la carga para intercalar las fechas de los negocios y registrar la recepción que exige la ventana del canal. Docker 29.9.3 disponía de 8 CPU y 7,68 GiB de RAM. La latencia p95 del runtime por negocio fue de 42 a 51 ms con cuatro plazas y de 35 a 38 ms con ocho, sobre 32 muestras por negocio en cada escenario. La línea base corresponde a una ráfaga sintética en un host local, con un único worker y proveedores simulados. Se conserva la configuración de producción. La siguiente unidad es medir carga sostenida y contención entre réplicas.

## Fase 9 · Carga sostenida y contención del gateway

**Corte del 11 de diciembre de 2026.** El commit `d31d2ee1` ya incluía las dos ráfagas. El mismo comando añade 16 tandas de ocho conversaciones cada 500 ms, con cuatro negocios, dos mensajes por conversación y dos instancias del gateway de cuatro plazas cada una. Las instancias se ejecutan en contextos Nest independientes dentro de Jest. Comparten PostgreSQL y Redis aislados mediante clientes separados. El runtime es determinista y el transporte está simulado. El ensayo comprueba que ambas instancias encuentran el hilo retenido durante los primeros tres ciclos, que los otros negocios avanzan durante el bloqueo y que cada mensaje se consume en el único turno y envío de su conversación.

| Configuración | Espera p50 | Espera p95 | Espera p99 | Respuestas/s | Drenado desde la última elegibilidad |
|---|---:|---:|---:|---:|---:|
| Ráfaga, 1 × 4 plazas | 7 702 ms | 15 188 ms | 15 678 ms | 8,15 | 15 710 ms |
| Ráfaga, 1 × 8 plazas | 3 618 ms | 7 571 ms | 7 576 ms | 16,79 | 7 624 ms |
| Sostenida, 2 × 4 plazas | 44 ms | 535 ms | 540 ms | 15,89 | 556 ms |

**Verificación.** Pasaron `npm run build:api` y los tres escenarios E2E de `npm run benchmark:ago-inbox` en Docker. En el escenario sostenido, las instancias enviaron 65 y 63 respuestas. Las tandas abarcaron 7 500 ms de elegibilidad. El mayor tiempo de espera fue 1 539 ms y el p95 del runtime por cohorte osciló entre 23 y 46 ms. Las ráfagas y la carga sostenida usan patrones de llegada distintos. Estas cifras registran el comportamiento local con 128 muestras por escenario. No hubo cambios de esquema, configuración de producción ni contrato HTTP.

**Siguiente unidad.** Instrumentar latencia y resultado de entrega por canal. La validación con réplicas desplegadas en procesos separados y proveedores reales sigue pendiente antes de definir SLO.

## Fase 9 · Latencia y resultado del envío principal por canal

**Corte del 11 de diciembre de 2026.** El árbol de trabajo ya incluía la línea base sostenida. El gateway ahora mide la llamada al transporte de WhatsApp o Instagram con un reloj monotónico. Guarda canal, duración y resultado en la traza del turno junto con el cambio de estado. Registra la aceptación del proveedor, una respuesta incierta o la falta de transporte. La falta de confirmación sigue enviando el turno a revisión y evita el reenvío automático. La traza de envío excluye contenido, destinatarios, credenciales y errores crudos del proveedor.

`GET /api/v1/agent-engine/metrics` incorpora `channelDelivery` con conteos, muestras y percentiles p50, p95 y p99 por canal. La consulta utiliza el negocio autenticado y la ventana de siete días. El alcance es el envío primario de texto o enlace de pago, incluido su fallback. La aceptación mide la respuesta del proveedor. Los estados de entrega al dispositivo, los adjuntos posteriores y los recordatorios requieren medición propia. No hay migración ni backfill. En un rollback, la API anterior puede seguir usando las trazas.

**Verificación.** Pasaron el build de API, 45 pruebas unitarias del runtime, la evaluación determinista de ventas y los 44 E2E de ventas en Docker aislado, incluidos los tres escenarios de carga. Las regresiones comprobaron aceptación en Instagram, resultado incierto en WhatsApp sin reenvío, aislamiento por negocio y exclusión de duraciones inválidas o antiguas.

**Siguiente unidad.** Obtener una línea base de envío con réplicas desplegadas y proveedores reales. Esa medición precede a cualquier SLO y requiere un entorno representativo.

## Fases 6–8 · Gestión de recordatorios de pago en Mensajes

**Corte del 11 de diciembre de 2026.** El árbol ya tenía las métricas de envío por canal, el servicio de recordatorios y el historial en el perfil. Se priorizó terminar el recorrido de atención en Mensajes. El equipo puede elegir una fecha y hora local y cancelar un recordatorio pendiente desde el perfil. Después de cada acción, la consola vuelve a consultar el estado y descarta los resultados de otro hilo.

El perfil autenticado añade `paymentReminderScheduling` con el identificador del consentimiento y el límite de envío cuando el pedido activo es elegible. El límite respeta el cierre de la ventana de WhatsApp y el vencimiento del pedido. El servidor vuelve a comprobar los datos al programar mediante la API existente. La cancelación depende del estado vigente y mantiene la protección contra envíos duplicados. No hay migración ni configuración nueva. Desplegar la API antes de la consola.

**Verificación.** Pasaron los builds de API y consola, 29 pruebas de Mensajes, 10 E2E de recordatorios en Docker aislado y `git diff --check`. La regresión comprueba la aparición de la opción tras el consentimiento firmado, el aislamiento, la programación y la cancelación. El validador tipográfico conserva dos incidencias en Productos. La verificación visual en navegador y el envío con una cuenta real quedan pendientes.

**Siguiente prioridad funcional.** Habilitar en Mensajes el registro explícito de la baja solicitada por el comprador mediante la API existente. La línea base de envío en un entorno desplegado continúa como trabajo operativo.

## Fases 6–8 · Baja de recordatorios en Mensajes

El perfil de una conversación de WhatsApp permite al equipo registrar la baja solicitada por el comprador. La API existente guarda la preferencia y cancela los recordatorios pendientes. La consola actualiza el perfil y muestra el resultado, con recuperación de errores y protección frente a cambios de conversación. La preferencia corresponde al hilo actual. No se requiere migración.

**Verificación.** El build de consola y las 29 pruebas existentes de Mensajes aprobaron. La interacción nueva y su presentación visual quedan pendientes de verificación específica.

## Fase 8 · Motivo de derivación en la oportunidad

Mensajes presenta el motivo disponible cuando el estado comercial está en atención humana. La API autenticada devuelve el motivo guardado en la conversación del negocio y la consola traduce los motivos conocidos. Para motivos desconocidos muestra una indicación general. La información aparece en el panel de oportunidad y en el perfil que lo reutiliza. No requiere migración. Para desplegar, actualizar la API antes de la consola.

**Verificación.** Pasaron los builds de API y consola y las 29 pruebas existentes de Mensajes. Quedan pendientes una regresión específica de los motivos y la inspección visual en navegador.

## Fases 5 y 8 · Corrección de puntuación en Mensajes

Los administradores pueden registrar un ajuste entero y su motivo en el panel de oportunidad. La consola usa la API de correcciones auditables existente, vuelve a cargar la explicación y conserva la clave de idempotencia al reintentar la misma solicitud. El servidor valida permisos, negocio y contenido. Las correcciones y su motivo quedan en el historial existente. No se requieren migraciones.

**Verificación.** Pasaron el build de consola y 30 pruebas de Mensajes. La regresión cubre un fallo de red seguido del reintento con la misma clave. La inspección visual en navegador queda pendiente.

## Fases 6–8 · Explicación del resultado de recordatorios

El perfil del cliente incluye el motivo persistido de cada recordatorio y lo presenta en español. Explica cancelaciones, vencimiento, falta de disponibilidad y envíos inciertos. Los motivos desconocidos ofrecen una indicación general de revisión. Se reutiliza el campo existente y se conserva el alcance por negocio y conversación.

**Verificación.** Pasaron los builds de API y consola, las 30 pruebas de Mensajes y la comprobación de espacios de Git. La inspección visual y la nueva proyección HTTP en Docker quedan pendientes de validación específica.

## Fase 8 · Siguiente paso comercial visible

El panel de oportunidad y el perfil que lo reutiliza muestran el siguiente paso guardado por Ago. La proyección autenticada usa el estado de la conversación y omite la recomendación cuando la etapa es ganada o perdida. La consola presenta los pasos conocidos con instrucciones en español. Esto permite al equipo identificar si falta comprender la necesidad, completar datos, confirmar selección, revisar el pago o continuar una derivación. No requiere migración.

**Verificación.** Pasaron los builds de API y consola y las 30 pruebas de Mensajes, incluida la visualización del siguiente paso. La inspección visual en navegador y una regresión HTTP específica quedan pendientes.

## Fases 5 y 8 · Configuración de reglas en Mensajes

Los administradores pueden consultar y modificar las cinco ponderaciones y la ventana de señales del negocio en el panel de oportunidad. La interfaz carga las reglas bajo demanda, valida rangos y valores enteros y explica que guardar recalcula las oportunidades del negocio. Se reutilizan la autorización y el replay transaccional de la API existente. La interfaz muestra carga, error recuperable, guardado y resultado. No se requieren migraciones.

**Verificación.** Pasaron el build de consola y 31 pruebas de Mensajes, incluida la carga y el guardado de ponderaciones editadas. Queda pendiente la inspección visual en navegador.

## Fase 8 · Última intervención del equipo en el perfil

El perfil comercial muestra la fecha de la última respuesta humana de la conversación. La consulta autenticada restringe el mensaje al hilo y al negocio y devuelve solo la fecha. Esto permite valorar la atención reciente junto a la última interacción del comprador. No requiere migración.

**Verificación.** Pasaron los builds de API y consola y `git diff --check`. La prueba E2E de la proyección fue actualizada, pero su ejecución en Docker y la inspección visual quedan pendientes.

## Fase 8 · Atención de oportunidades prioritarias

El panel de oportunidad permite marcar una conversación prioritaria como «Sin atender». Reutiliza la actualización autenticada de la conversación y refresca la bandeja y la explicación. La acción se oculta cuando el hilo ya tiene esa marca. No requiere una migración ni un endpoint nuevo.

**Verificación.** Pasaron el build de consola y las 31 pruebas existentes de Mensajes. La acción nueva y su presentación visual requieren una comprobación específica.

## Fase 8 · Cierre de la atención desde la oportunidad

El panel de oportunidad permite retirar la marca «Sin atender» cuando el equipo termina la revisión. La misma acción contextual sirve para marcar una oportunidad prioritaria y para cerrar esa marca. Se reutiliza la actualización de conversación autenticada y, tras guardar, se vuelven a consultar la bandeja y la prioridad. El control permanece disponible para cerrar la marca aunque la prioridad vigente haya cambiado. No requiere migración ni endpoint nuevo.

**Verificación.** Pasaron el build de consola, las 32 pruebas de Mensajes y `git diff --check`. La regresión nueva comprueba que cerrar la atención envía `markedUnattended: false` y vuelve a consultar la oportunidad. La inspección visual en navegador queda pendiente.

## Fase 8 · Próximo seguimiento en la bandeja

La bandeja muestra la fecha del recordatorio de pago programado más próximo de cada conversación. La consulta reutiliza la relación persistida, filtra por negocio y por estado `SCHEDULED` y solo proyecta el identificador y la fecha. Al cancelarse el recordatorio, deja de aparecer en la lista. El perfil conserva el historial completo. No se requieren migraciones.

**Verificación.** Pasaron los builds de API y consola, 10/10 E2E de recordatorios en Docker aislado y `git diff --check`. La regresión comprueba el indicador en la bandeja, el aislamiento entre negocios y su desaparición después de cancelar. La inspección visual en navegador queda pendiente.

## Fase 8 · Filtro de seguimientos programados

Mensajes añade «Con recordatorio» a los filtros combinables de la bandeja y lo conserva en la URL. La API autenticada limita la consulta a conversaciones del negocio con un recordatorio de pago en estado `SCHEDULED`. Aplica la condición antes del máximo de 100 resultados, también cuando se combinan filtros de oportunidad. Una cancelación retira el hilo del resultado. No requiere migración. Actualizar la API antes de la consola.

**Verificación.** Pasaron los builds de API y consola, las 32 pruebas de Mensajes y los 10 E2E de recordatorios en Docker aislado. Las regresiones comprobaron restauración del filtro desde la URL, aislamiento entre negocios y salida del resultado tras cancelar. La inspección visual en navegador queda pendiente.

## Fases 5 y 8 · Variación semanal de puntuación

El panel de oportunidad y el perfil muestran la variación en puntos de los últimos siete días. La API reconstruye la referencia a partir de las señales registradas hasta esa fecha y aplica las mismas reglas y protección de pago vigentes a ambos cortes. Las oportunidades sin señales en el corte anterior carecen de referencia y omiten la variación. El dato se calcula dentro de la consulta autenticada existente y no requiere migración.

**Verificación.** Pasaron los builds de API y consola, 32 pruebas de Mensajes y `git diff --check`. La regresión verifica la presentación de una variación negativa. Quedan pendientes la verificación HTTP específica del cálculo y la inspección visual en navegador.

## Fase 8 · Conversaciones y seguimientos en Inicio

Inicio muestra el número de conversaciones sin atender y con recordatorios programados, y enlaza a los filtros existentes de Mensajes. Cada recuento usa la consulta autenticada del negocio. Al alcanzar el límite de la bandeja se muestra «100+». Un fallo parcial conserva el recuento disponible y permite reintentar. No requiere cambios en la API.

**Verificación.** Pasaron el build de consola y las 15 pruebas de Inicio. Se acotó el selector de la prueba de configuración a su sección para distinguir sus tarjetas del nuevo panel. Queda pendiente la validación específica de navegación en navegador.

## Fase 8 · Oportunidades listas para comprar en Inicio

Inicio muestra el recuento y enlaza a «Listas para comprar» en Mensajes. La consulta autenticada usa la puntuación persistida para preseleccionar y reproduce las señales con las reglas y la caducidad vigentes antes del límite de la bandeja. Solo considera conversaciones y oportunidades abiertas. El recuento indica «100+» al alcanzar el límite. No requiere migraciones.

**Verificación.** Pasaron los builds de API y consola, 47 pruebas de Inicio y Mensajes y 11 E2E en Docker aislado. La regresión HTTP cubre una oportunidad elegible, una ganada, otra cuyo historial no alcanza el umbral y el aislamiento entre negocios. Queda pendiente verificar la navegación en navegador.

## Fase 8 · Inventario por revisar en Inicio

Inicio consulta el inventario autenticado del negocio y muestra cuántos productos o variantes coinciden con el criterio de stock bajo de Inventario. Ambas pantallas comparten la regla de tres unidades o menos para existencias limitadas. El enlace abre la lista filtrada, con las cantidades más bajas primero. El panel distingue carga, error recuperable e inventario sin alertas.

**Verificación.** Pasaron el build de consola, las 33 pruebas de Inicio e Inventario y `git diff --check`. La regresión comprueba el umbral, la exclusión de stock ilimitado y el enlace filtrado. Queda pendiente la inspección visual en navegador.

## Fase 8 · Integraciones comerciales por revisar en Inicio

Inicio consulta las conexiones comerciales del negocio mediante la API autenticada. Cuenta una vez cada conexión en error, que requiere renovar autorización o que sigue conectada con una última sincronización fallida o parcial. Excluye las desconectadas y enlaza al módulo donde se revisan los detalles. El panel distingue carga, ausencia de incidencias y error recuperable.

**Verificación.** Pasaron el build de consola y 17 pruebas de Inicio. La regresión verifica el recuento, la exclusión de conexiones desconectadas y el enlace al módulo. La inspección visual en navegador queda pendiente.

## Fase 8 · Resultados comerciales de Ago en Inicio

Inicio muestra los pedidos creados por Ago en chat durante los últimos siete días de Lima, cuántos de esos pedidos figuran pagados y su importe en la moneda del negocio. La API usa la clave de checkout de chat del propio negocio y conversación como evidencia y excluye borradores. El periodo parte de la fecha de creación del pedido. La proyección se añade al resumen autenticado de métricas y usa los estados de pago que aplica el resumen existente. No requiere migración. Desplegar la API antes de la consola.

**Verificación.** Pasaron los builds de API y consola, las 18 pruebas de Inicio, el E2E de métricas en Docker aislado y `git diff --check`. La regresión comprueba atribución, separación entre negocios y totales generales. La inspección visual en navegador queda pendiente.

## Fases 3 y 8 · Identidad verificada entre canales

Un administrador inicia el vínculo desde el perfil en Mensajes con una conversación reciente del otro canal. El comprador confirma el código de quince minutos en ambos hilos. Solo las entregas firmadas de WhatsApp e Instagram pueden confirmar el vínculo. El comando de confirmación queda fuera del historial entrante y del procesamiento de Ago. Se registra el hash, el operador, las fechas de confirmación y la revocación. Cada conversación admite un vínculo activo o pendiente. El perfil muestra el estado y permite revocarlo. Los pedidos, preferencias y memoria conservan sus propietarios originales.

Aplicar la migración aditiva `20261212010000_customer_identity_links` antes de desplegar la API y luego la consola. Para revertir, volver a las versiones anteriores y conservar la tabla. La selección en el perfil usa el listado reciente de hasta 100 conversaciones del canal opuesto. La API acepta cualquier par elegible del negocio.

**Verificación.** Pasaron los builds de API y consola, las 32 pruebas de Mensajes, los 12 E2E en Docker aislado y `git diff --check`. La regresión cubre firmas, simulaciones, confirmación parcial y completa, intentos duplicados, aislamiento entre negocios y revocación. Queda pendiente validar la interacción en navegador y con cuentas reales.

## Fases 3 y 8 · Preferencia explícita en el perfil de Mensajes

**Corte del 12 de diciembre de 2026.** Sobre `d31d2ee1` con cambios locales previos, se confirmó en código el vínculo entre WhatsApp e Instagram y la observabilidad local del envío. La medición con réplicas y proveedores reales del roadmap requiere un entorno desplegado representativo. Se avanzó la brecha funcional de preferencias del perfil (§§47–48).

El perfil muestra la última preferencia explícita vigente que Ago guardó para esa conversación. La API reutiliza la memoria durable de PostgreSQL, deriva la clave del canal y el hilo con el mismo método del runtime y comprueba el negocio de la sesión. La proyección devuelve el texto y la fecha de la preferencia. Respeta el vencimiento del registro y del hecho y mantiene separados los hilos vinculados. El perfil usa su carga bajo demanda y su reintento existentes.

El cambio es aditivo en `GET /api/v1/conversations/:conversationId/customer-profile`. Reutiliza el esquema y la configuración existentes. No requiere migración, backfill, evento, trabajo asíncrono ni cambio de infraestructura. Desplegar la API antes de la consola para mostrar la sección de inmediato. Para revertir la presentación, desplegar la consola anterior.

**Verificación.** Pasaron los builds de API y consola, 21 unitarias focalizadas de plantillas y memoria, las 33 pruebas de Mensajes y los 13 E2E de `payment-reminders` en Docker aislado con las 33 migraciones del árbol. El caso HTTP comprueba la proyección mínima, el aislamiento entre negocios e hilos y los dos vencimientos. La consola comprueba que la preferencia se muestra al recuperar la carga del perfil. Pasaron ESLint del servicio de memoria y `git diff --check`. El lint de los archivos de conversación y pruebas conserva fallos de formato, y el control de tipografía sigue señalando dos declaraciones previas en Productos. El build de consola conserva avisos de presupuesto. Queda pendiente la inspección visual en navegador.

La siguiente unidad funcional es corregir o retirar una preferencia con trazabilidad y verificar que el cambio llegue al contexto reconstruido de Ago. La medición de envío con proveedores reales continúa como trabajo operativo.

## Fases 3 y 8 · Corrección y retiro de preferencias

El perfil ya mostraba la preferencia vigente. El directorio manual de Clientes presente en el árbol cubre un flujo independiente. Mensajes ahora permite que un administrador actualice el texto o retire la preferencia vigente. La API comprueba el negocio, el hilo y la fecha de la preferencia abierta. El bloqueo de conversación coordina la escritura con Ago. Una transacción actualiza la memoria durable, el estado y el resumen estructurado, y registra operador, acción y fecha sin copiar el texto al registro de auditoría. Al reconstruir, el runtime contrasta Redis con PostgreSQL. El retiro afecta la memoria estructurada. Los mensajes originales siguen sujetos a la política de historial del hilo.

Aplicar la migración aditiva `20261212180000_customer_preference_changes`, luego desplegar API y consola. Se puede revertir el código conservando la tabla de auditoría y los cambios ya guardados. No requiere configuración nueva. La próxima unidad es mostrar la fuente de una preferencia cuando se pueda vincular con un mensaje del mismo hilo.

**Verificación.** Pasaron los builds de API y consola, 12 unitarias de memoria, 33 pruebas de Mensajes y 14 E2E con las 35 migraciones en Docker aislado. La regresión cubre el rechazo del rol de agente, el aislamiento entre negocios, el conflicto al usar una fecha anterior, la auditoría y la recuperación desde PostgreSQL con una copia antigua en Redis. Queda pendiente verificar en navegador las acciones del administrador.

## Fases 3 y 8 · Evidencia de preferencias en Mensajes

La lectura del perfil ya mostraba la preferencia vigente y el runtime guardaba una referencia al mensaje o al turno. El perfil ahora muestra el fragmento de la declaración y su fecha cuando puede identificar un único mensaje entrante del comprador dentro del mismo negocio e hilo. Reutiliza la regla de extracción del runtime. Las referencias incompletas, ambiguas o de otro hilo y las correcciones del operador dejan el perfil sin cita.

El contrato del perfil añade un campo opcional. Desplegar API y consola en ese orden. Para revertir la presentación, desplegar la consola anterior. La unidad no requiere migración ni configuración nueva. La próxima unidad funcional es validar el acceso consentido a preferencias entre hilos vinculados y definir cómo se resuelven los conflictos al consultar ambos.

**Verificación.** Pasaron los builds de API y consola, 12 unitarias de memoria, 33 pruebas de Mensajes y 14 E2E en Docker aislado. La prueba HTTP comprueba el fragmento mínimo, la exclusión de referencias ajenas y la ausencia de cita tras una corrección del operador. Se corrigió un nombre de icono inválido en Clientes que impedía compilar la consola. El build conserva los avisos de presupuesto y queda pendiente la inspección visual en navegador.

## Fases 3 y 8 · Preferencias compartidas con autorización entre canales

La verificación de identidad ya existía. El administrador puede solicitar un vínculo con permiso adicional para compartir preferencias. El comprador lo autoriza enviando `COMPARTIR PREFERENCIAS` con el código en ambos hilos antes de que expire. Solo las entradas firmadas confirman el permiso. Los vínculos anteriores conservan el alcance de identidad y para ampliarlo se revocan y emiten de nuevo.

La consulta autenticada muestra el valor, la fecha y el canal de la preferencia vigente del otro hilo. Revalida el vínculo después de consultar la memoria. Ambos valores permanecen visibles si difieren y la consola indica que la preferencia del hilo actual guía su atención. Las citas, el historial y las demás memorias quedan sujetos al alcance de cada hilo. La revocación corta las lecturas posteriores.

Aplicar `20261212190000_identity_preference_consent` antes de actualizar API y consola. Para revertir, desplegar las versiones anteriores y conservar la columna con el permiso registrado. La próxima unidad funcional es ampliar la gestión de oportunidades en la bandeja.

**Verificación.** Pasaron la migración y el build de API en Docker aislado, 14 E2E, el build de consola, 33 pruebas de Mensajes y `git diff --check`. Se comprobó la confirmación firmada en ambos canales, el rechazo del comando con alcance incorrecto, la separación de negocios, la presentación de preferencias discrepantes y el retiro del acceso al revocar. Queda pendiente la revisión visual en navegador y con cuentas reales de Meta.

## Fase 8 · Gestionar la atención desde la bandeja

La acción «Sin atender» ya existía en la conversación y su panel de oportunidad. Cada fila de Mensajes permite ahora marcar o retirar la atención mediante la actualización autenticada existente. La bandeja aplica el resultado después de confirmar el cambio en el servidor y se actualiza con los filtros vigentes. Al retirar la marca desde «Sin atender», la fila sale del listado. Un fallo conserva el estado anterior y permite reintentar.

El cambio se despliega con la consola y se revierte desplegando su versión anterior. La siguiente unidad funcional es evaluar la asignación de oportunidades al equipo a partir de las membresías del negocio.

**Verificación.** Pasaron el build de consola, las 34 pruebas de Mensajes y `git diff --check`. La regresión comprueba que la acción no abre la conversación, conserva el estado ante un fallo de guardado y retira la fila de la vista filtrada después del reintento y el cierre. El build mantiene avisos de presupuesto. El control de tipografía sigue señalando dos declaraciones previas de Productos. Queda pendiente la revisión visual en navegador.

## Fase 8 · Reparto de oportunidades al equipo

Mensajes permite a propietarios y administradores asignar, reasignar o liberar una conversación desde sus acciones. La bandeja y el encabezado muestran el responsable. Cada miembro encuentra su trabajo en «Asignadas a mí», un filtro combinable que usa el usuario de la sesión antes del límite de la bandeja y se conserva en la URL. El responsable puede consultar el contexto comercial, responder, quitar «Sin atender» y reactivar Ago mediante los controles existentes.

La asignación apunta a una membresía del mismo negocio. Eliminar la membresía libera la conversación por integridad referencial. La API publica el cambio en el flujo existente de eventos de bandeja. El alcance de la asignación es organizar la atención. La pausa y la reactivación de Ago conservan sus controles.

Aplicar `20261212200000_conversation_assignment` antes de actualizar API y consola. Para revertir, desplegar las versiones anteriores y conservar la columna y sus datos.

**Verificación final.** Pasaron los cuatro builds, 701 unitarias de API y los nuevos casos HTTP y de consola de asignación. La corrida E2E aislada aprobó 211, omitió 3 y registró 9 fallos en invitaciones, envío y subdominios, las mismas suites con fallos del baseline registrado. Consola aprobó 445/449 en la corrida global. Métricas pasó al repetir, Vendedor volvió a fallar en la comprobación del aviso y quedan dos pruebas de Productos en fallo. Pasaron las suites de web (12), tienda (11), temas (14), runtime de temas (6) y Meta CAPI (3). Queda pendiente el recorrido con usuarios y proveedores reales.

## Fases 7–9 · Confirmación de entrega de recordatorios de WhatsApp

El perfil de Mensajes distingue aceptación de WhatsApp, entrega, lectura y fallo de entrega. El ingreso usa los webhooks firmados existentes y valida la asociación con el canal. La referencia del proveedor permite correlacionar un estado incluso si llega antes de que el recordatorio guarde el resultado del envío. La lectura prevalece sobre la entrega y ambas prevalecen sobre un fallo tardío. Los estados no disparan reintentos.

El registro conserva el identificador de mensaje, el estado y la hora de recepción por canal. El worker elimina los comprobantes después de 30 días. Los recordatorios anteriores al cambio conservan su resultado original. Aplicar la migración `20261212210000_whatsapp_delivery_receipts` antes de actualizar API y consola. Para revertir, desplegar las versiones anteriores y conservar los datos.

Quedan el envío programado con plantillas aprobadas fuera de ventana, la confirmación de entrega para las demás respuestas y la validación con Meta real. La medición de producción y los ensayos de restauración requieren un entorno representativo.

**Verificación.** Pasaron el build de API, la migración y 24 E2E de recordatorios y WhatsApp manual en Docker aislado. La regresión comprueba la firma, la llegada del aviso antes de que el envío se guarde, el ocultamiento del identificador en el perfil y la precedencia frente a avisos tardíos. Pasaron el build de consola y las 35 pruebas de Mensajes. Queda pendiente confirmar la presentación en navegador y los estados con Meta real.

## Fase 7 · Recordatorio de pago con plantilla fuera de ventana

El comprador puede autorizar un recordatorio por siete días enviando «Autorizo un recordatorio de pago por WhatsApp en los próximos 7 días» desde el hilo del pedido. La API conserva el consentimiento corto de 24 horas, comprueba que el pedido existía al recibir el consentimiento y limita ambos plazos por el vencimiento del pedido. La hora elegida determina si se usa texto o plantilla. Un envío de texto que pierde su ventana vence.

Para programar fuera de ventana, la cuenta de WhatsApp del negocio debe disponer de una plantilla `UTILITY` llamada `agopify_recordatorio_pago`, de idioma `es`, con un solo componente de cuerpo. Su texto debe coincidir con `REMINDER_TEXT` de `payment-reminder-policy.ts`, incluido el mecanismo de baja. El worker verifica la aprobación al enviar, luego revalida consentimiento, pedido, stock, canal e intervención del equipo. Una plantilla que pierde aprobación produce «Omitido» y un motivo en el perfil. El resultado de entrega se consulta con los avisos firmados ya incorporados.

Desplegar API y consola. Se reutilizan almacenamiento, eventos y configuración del recordatorio existente. En una reversión, dejar que los recordatorios fuera de ventana se procesen o cancelarlos antes de volver a la API anterior. Pendiente de validación con una plantilla aprobada en Meta real.

**Verificación.** Pasaron los builds de API y consola, 35 pruebas de Mensajes y 26 E2E de recordatorios y conexión manual en Docker aislado. Las pruebas rechazan el consentimiento que antecede al pedido, comprueban el envío con una plantilla aprobada y verifican la omisión cuando Meta la pausa. Pasó `git diff --check`.

## Fases 8 y 9 · Estados de entrega en el historial de WhatsApp

El historial muestra entrega, lectura o fallo en mensajes salientes de Ago y del equipo al consultar o actualizar la conversación. La API cruza las referencias de los mensajes visibles con los avisos firmados que guarda para el mismo canal y negocio. El estado aparece cuando hay un aviso disponible dentro de los 30 días de retención. Se reutiliza la migración de comprobantes de WhatsApp.

El roadmap conserva la validación con Meta real, la revisión en navegador y la cobertura de estados para otros canales.

Pasaron el build de consola, 35 pruebas de Mensajes y el build de API con 26 E2E en Docker aislado. La regresión comprueba que el mismo identificador en un mensaje entrante no proyecta el estado del saliente y que otro negocio recibe 404. En Windows la regeneración local de Prisma quedó bloqueada al reemplazar su DLL.

## Fase 9 · Restauración atómica de PostgreSQL

El procedimiento de recuperación restaura PostgreSQL dentro de una sola transacción y se detiene ante cualquier error de `pg_restore`. Un fallo revierte los cambios de base de datos y mantiene detenido el stack para investigar. El manual de operaciones refleja el comportamiento.

Un ensayo aislado en PostgreSQL 16, sin red ni volumen persistente, verificó la recuperación de pedidos y sus referencias de pago sintéticos. Una dependencia de esquema provocó un error de restauración y la comprobación confirmó que los datos previos seguían disponibles. Al quitar la dependencia, la restauración recuperó los importes y la relación esperados.

El ensayo valida la restauración de la base. La recuperación de archivos, el arranque de aplicaciones y las mediciones de RPO y RTO requieren un entorno con un respaldo representativo.

## Fase 9 · Recuperación de la verificación global

Los casos de invitaciones y subdominios usan el plan Crece vigente. La prueba de permisos comprueba la revocación inmediata de la sesión anterior, el acceso con un token nuevo del rol de agente y la pérdida de acceso al retirar la membresía. El caso de compra usa un producto activo publicado en WhatsApp, transmite el estado de Ago entre turnos y comprueba el importe y la tarifa de envío del pedido.

En consola, el menú móvil del editor permite agregar productos con o sin enlace público. Las pruebas comprueban el límite vigente de descripción y el aviso de guardado de Vendedor mediante el servicio compartido. El caso de periodos de Métricas espera la respuesta simulada en lugar de consultar el estado mediante un temporizador.

El build de API y la corrida integral E2E en Docker aprobaron 28 suites, con 223 casos aprobados y 3 omitidos. Pasaron los casos que bloqueaban el corte anterior en invitaciones, envío y subdominios. El build de consola también aprobó.

La corrida completa de consola aprobó 450 pruebas en 56 archivos tras el ajuste de Métricas. Pasó `git diff --check`. Quedan las validaciones del roadmap con proveedores reales y el ensayo de restauración del servicio completo en un entorno representativo.

## Fase 9 · Comprobaciones del procedimiento de restauración

El script valida el archivo de medios antes de tocar el stack, exige que la detención de servicios se complete y espera las comprobaciones de salud al reiniciar Compose. La consola se detiene junto con el resto de las aplicaciones.

Pasaron la comprobación de sintaxis y cinco recorridos del script con archivos de prueba y Docker simulado. Se comprobaron el éxito, el rechazo de un archivo de medios ilegible y la propagación de fallos de detención, restauración y salud. Queda por ejecutar el procedimiento completo en un entorno aislado con un respaldo representativo y medir RPO y RTO.

## Fase 8 · Contexto reciente para la atención

El historial de Mensajes conserva los 200 mensajes más recientes y los devuelve en orden cronológico. Esto corrige la pérdida de contexto de compra y traspaso al superar el límite. Se mantiene la proyección de entrega de WhatsApp dentro del canal y negocio.

Pasaron el build de API, 18 E2E en Docker aislado y el entrenamiento determinista de Ago AI Core. La regresión comprueba que el último mensaje aparece aun cuando existen más de 200 registros y que otro negocio no puede consultar el hilo.

## Fases 2 y 9 · Versión del prompt en las trazas de Ago

**Corte del 24 de diciembre de 2026.** En `b63f53b`, con cambios locales de Marketing, se confirmó el límite de los 200 mensajes más recientes y la proyección de entrega de WhatsApp. La línea base de envío del roadmap sigue condicionada a réplicas y proveedores reales. Se avanzó la trazabilidad de prompts de los §§16 y 57 del plan maestro.

El runtime registra `trace.prompt` justo antes de entregar el prompt de respuesta comercial al router. Core y legado tienen identificadores propios y arrancan en la versión 1. La traza conserva la versión ante un fallo del proveedor o un rechazo de la respuesta. Si el runtime resuelve el turno sin llamar al router, omite el campo. El gateway reutiliza la persistencia de trazas. El dato contiene solo el identificador y la versión, sin texto del prompt ni datos del comprador.

El cambio se entrega con la API y se revierte desplegando su versión anterior. No requiere migración, backfill, variables de entorno ni cambios de infraestructura. La próxima unidad funcional es vincular las evaluaciones con esas versiones para aportar evidencia previa a su activación.

**Verificación.** Pasaron el build de API, las 728 pruebas unitarias de API en 98 suites, los 59 escenarios de `train:ai-core`, la evaluación determinista de ventas con 43 casos y `git diff --check`. Las regresiones cubren Core y legado, caída del proveedor, descarte de una respuesta con precio inventado y turnos con IA desactivada. `test:docker` quedó bloqueado porque Docker no está disponible. ESLint sigue señalando formato y reglas de tipado en líneas previas del runtime y su suite de herramientas.

## Fases 2 y 9 · Evaluación reproducible por versión del prompt

`eval:sales` conserva sus casos deterministas y añade cinco escenarios con el router de producción y un proveedor simulado. El informe registra por escenario la versión fijada en el dataset, la versión observada en `trace.prompt`, el resultado y los controles de generación y precio. El caso con IA desactivada comprueba que el runtime omita la versión y que el proveedor reciba cero llamadas. Una discrepancia hace fallar el gate existente de CI.

El cambio se limita al evaluador, su dataset y documentación. No requiere despliegue de API, migración ni configuración nueva. La evaluación con modelos reales y la aprobación de una versión para activación controlada siguen pendientes. La siguiente unidad registra esa decisión con referencias a la evidencia y a la versión de reversión.

**Verificación.** Pasó la compilación de API con `tsc --incremental false` y `eval:sales` aprobó los 40 casos deterministas del runtime y los cinco casos de prompt. Las tres referencias E2E conservan su tratamiento anterior. Una prueba negativa alteró en memoria la versión esperada de Core y confirmó la salida con código 1 para sus tres casos con generación. Pasaron la comprobación de sintaxis y `git diff --check`.

## Fases 2 y 9 · Aprobación y reversión de prompts comerciales

El manifiesto `sales-prompt-releases.ts` selecciona una versión por perfil y artefacto de API. Core y legado mantienen la versión 1 como línea base. Para activar una revisión posterior, el manifiesto exige identificar al revisor, la referencia de revisión, el dataset, la versión de los escenarios y sus identificadores. La versión de reversión debe ser anterior, estar disponible en el mismo perfil y conducir por revisiones aprobadas hasta la línea base. El runtime usa la respuesta determinista si la selección falla.

La revisión del repositorio autoriza el cambio. El control de CI `eval:sales` reproduce los casos y comprueba la evidencia declarada en el manifiesto. El informe incluye `promptEvaluation.approvals` por perfil. Para revertir se despliega el artefacto anterior o se reconstruye con la versión de reversión y sus casos correspondientes. El procedimiento está en [Evaluación](../ai-core/EVALUATION.md#approval-and-activation).

**Verificación.** Pasaron la generación de Prisma, la compilación de API con TypeScript, 18 pruebas de aprobación y herramientas, 40 casos deterministas, cinco escenarios con proveedor simulado y los dos controles de evidencia. La prueba de integración del runtime bloqueó una versión sin aprobación, envió las instrucciones de una versión 2 de prueba tras aprobarla y restableció la versión 1. Una prueba negativa en memoria confirmó que la evidencia obsoleta de Core hace fallar el evaluador aunque los cinco casos pasen.

La suite local de API aprobó 746 pruebas en 99 suites, incluidas las 18 del flujo. Pasó `git diff --check`. La ejecución de `test:docker` se interrumpió durante la instalación de dependencias tras perder respuesta del motor de Docker Desktop. La verificación E2E queda pendiente.

Quedan pendientes la evaluación con modelos reales y la activación por cohorte. La próxima unidad es registrar proveedor, modelo, versión del prompt y métricas de calidad de una evaluación real.

## Fases 2 y 9 · Evaluación comercial con modelos reales

El comando `npm run eval:sales:live` usa el router de producción y el adaptador de OpenAI con cuatro casos sintéticos versionados de precio, cambio de precio y stock en Core y legado. La traza conserva el proveedor y el modelo de la respuesta, incluso si Ago la descarta. El informe registra el modelo solicitado y el devuelto por el proveedor cuando está disponible. Cada ejecución completa guarda un JSON independiente en `.local/ai-evals/` con versión del dataset, versión del prompt, resultados por caso y métricas con denominadores por proveedor, modelo y prompt. Las respuestas deterministas quedan fuera de las métricas del modelo y hacen fallar el caso.

**Verificación.** Pasaron la compilación de API, 58 pruebas de API en cuatro suites, cuatro pruebas del evaluador con HTTP simulado, la regresión offline de 40 casos y cinco escenarios de prompt, los dos controles de aprobación, Prettier de los scripts nuevos y `git diff --check`. Se comprobó en memoria la escritura del informe del CLI y la exclusión de credenciales y contenido de los mensajes. CI ejecuta las pruebas con HTTP simulado.

**Pendiente.** La ejecución real terminó con código 1 antes de la primera llamada porque el proceso carece de `OPENAI_API_KEY`. Queda obtener la primera medición real y vincularla con la decisión de ampliación por cohortes. El [procedimiento de evaluación](../ai-core/EVALUATION.md#live-evaluation) documenta la configuración y los criterios de salida.

## Fases 2 y 9 · Aprobación de prompts por cohorte

Cada perfil admite una cohorte explícita de negocios en el manifiesto de API. La revisión registra el responsable, la referencia, el informe completo y su huella SHA-256. El evaluador permite medir una versión candidata sin cambiar la versión general. CI valida el informe y reproduce los escenarios offline de ambas versiones. Comprueba los casos, el proveedor, el modelo, los resultados individuales y los denominadores agregados. La revisión del repositorio acredita el origen del informe.

La versión de reversión debe coincidir con la versión general. Ago usa esta última fuera de la cohorte, ante evidencia inválida o si la configuración del modelo difiere de la evaluada. Si el proveedor devuelve otro modelo durante la generación, Ago usa la respuesta determinista. Para revertir se retira la cohorte y se despliega la API. [Procedimiento](../ai-core/EVALUATION.md#cohort-approval)

**Verificación.** Pasaron la compilación de API, 18 pruebas de API, cinco pruebas del evaluador con HTTP simulado, la evaluación offline, Prettier de los archivos revisados y `git diff --check`. La prueba activó Core 2 para un negocio, conservó Core 1 para otro y comprobó la reversión. Se rechazaron cambios de versión, proveedor simulado, casos faltantes, resultados fallidos, denominadores incorrectos y huella alterada. El control de CI falló con `cohort-approval:core` al alterar la huella en memoria aunque los casos offline pasaron.

**Pendiente en ese corte.** Las pruebas emplearon datos sintéticos y HTTP simulado. Core y legado conservaban la versión 1 sin cohortes configuradas. La primera activación de una versión candidata requiere un informe real y su revisión.

## Fases 2 y 9 · Primera medición real de los prompts comerciales

El 24 de diciembre de 2026 a las 19:02 de Lima se ejecutó `node --env-file=apps/api/.env scripts/ai/evaluate-sales-live.cjs` contra OpenAI con el modelo solicitado `gpt-4o-mini`. El proveedor devolvió `gpt-4o-mini-2024-07-18` en los cuatro casos del dataset `sales-live`, versión 1. Core 1 aprobó 3/3 y legado 1 aprobó 1/1. Las cuatro respuestas fueron aceptadas sin recurrir a la respuesta determinista.

| Métrica | Resultado | Muestras |
|---|---:|---:|
| Retención de contexto | 100 % | 4 |
| Exactitud de precio | 100 % | 4 |
| Exactitud de inventario | 100 % | 4 |
| Alucinaciones detectadas | 0 % | 4 |
| Preguntas repetidas | 0 % | 4 |
| Exactitud de derivación | 100 % | 4 |
| Exactitud de checkout | 100 % | 3 |
| Exclusión de precio anterior | 100 % | 1 |

Se verificó el código de salida 0, las identidades y resultados individuales y la huella SHA-256 del JSON. El informe local está en `.local/ai-evals/sales-live-f53096e1-c130-4b09-bb20-dc8feef68e96.json`, con huella `fdc5245105041fd5101c21c7e7627ecb40d0108883d139ee40a47a61a40960b5`. La muestra constituye la primera línea base real de los dos prompts vigentes. Las restantes métricas carecen de muestras en este dataset.

La primera medición real queda verificada. Core y legado siguen en versión 1. Para activar una cohorte se requiere evaluar una versión candidata y aprobar los negocios incluidos conforme al procedimiento de revisión. Queda pendiente la comparación en una cohorte desplegada.

## Fases 2 y 9 · Primera cohorte de desarrollo de Ago Core

El 24 de diciembre de 2026 se registró Core 2 con una instrucción explícita para responder consultas concretas de precio y stock con datos actuales del catálogo. La evaluación real aprobó 3/3 casos con OpenAI `gpt-4o-mini-2024-07-18`, igualando Core 1 en todas las métricas observadas. Informe `.local/ai-evals/sales-live-22f434ef-e4c8-442e-a5f1-00ac719049d6.json`, SHA-256 `beb774ef3991371957dc5ae862094efe6b9b27821bea0f3d7702f5bfe9361960`.

La base local estaba vacía. Con autorización del usuario se creó el negocio sintético `ago-cohort-dev-test`. Su cohorte se aprobó en el manifiesto y requiere `APP_ENV=development`. La versión general y de reversión es Core 1. Legado conserva su versión 1. El evaluador offline aprobó ambas versiones y el control de cohorte. Dos turnos sintéticos adicionales con el runtime real y OpenAI confirmaron Core 2 dentro de la cohorte y Core 1 fuera, ambos aceptados con precio correcto. Se verificó la reversión retirando la cohorte en memoria y la exclusión en producción.

La primera cohorte de desarrollo queda configurada. Continúa pendiente la medición sostenida con conversaciones reales y la evaluación de calidad más amplia antes de una ampliación productiva.

## Fases 2 y 9 · Ago Core como único motor y comparación de diálogos

Se retiró el envío síncrono anterior y el prompt `sales_reply.legacy`. Todas las entradas de mensajes pasan por el inbox durable de Ago Core, incluido el modo shadow de pruebas. La migración `20261224150000_retire_legacy_sales_runtime` convierte las configuraciones históricas de agentes en `ai_core`. El DTO y la configuración de entorno excluyen la opción retirada. Core 1 es la reversión de Core 2. Los historiales, estados comerciales y trazas antiguas se conservan.

La evaluación de diálogos reproduce dos conversaciones sintéticas de tres turnos, dos veces por versión, con el historial y estado acumulado. La primera ejecución real aprobó 10/12 turnos por versión y detectó un fallo al preguntar explícitamente por un producto nuevo después de consultar otro. Se corrigió la resolución de nombres completos en preguntas de producto y se añadió una regresión. En la repetición, Core 1 y Core 2 aprobaron 12/12 turnos cada uno con OpenAI `gpt-4o-mini-2024-07-18`. En cada versión hubo 10 muestras de precio y retención de contexto con valor 1, 12 de inventario con valor 1 y 12 de alucinaciones detectadas y preguntas repetidas con valor 0. Los 24 turnos usaron el modelo. Informe `.local/ai-evals/sales-dialogues-af3e293f-cc6c-456e-bce3-c68cc217d8b0.json`.

**Verificación.** Pasaron la compilación de API y consola, 44 pruebas focalizadas y cinco pruebas del evaluador. Las 57 migraciones se aplicaron en la base aislada y la suite de ventas aprobó 41 E2E, con tres benchmarks omitidos. Tras la corrección de referencias pasaron las 36 pruebas de ventas y la evaluación offline, incluida la aprobación de Core 2. La cohorte de desarrollo conserva su alcance. Antes de ampliarla se requiere una evaluación con conversaciones representativas y métricas operativas en un entorno desplegado.

La ejecución completa de API posterior a la corrección aprobó 748 pruebas unitarias en 99 suites. La migración se verificó en la base aislada; queda aplicarla al desplegar la API actualizada.

## Fase 9 · Carga del inbox después del retiro de Legacy

Se verificaron los tres escenarios optativos con PostgreSQL, Redis y Qdrant aislados. Cada escenario procesó 256 mensajes sintéticos de cuatro negocios y entregó 128 respuestas únicas mediante transporte simulado.

| Escenario | Réplicas × plazas | Espera elegible p95 | Espera máxima | Respuestas/s |
|---|---:|---:|---:|---:|
| Ráfaga | 1 × 4 | 22 112 ms | 22 662 ms | 5,57 |
| Ráfaga | 1 × 8 | 11 312 ms | 11 418 ms | 10,53 |
| Carga sostenida | 2 × 4 | 7 409 ms | 7 878 ms | 8,24 |

La carga sostenida aprobó al repetirla de forma aislada tras un error de conexión a PostgreSQL en el primer intento. Las réplicas entregaron 65 y 63 respuestas. La cola tardó 7 439 ms desde la última llegada elegible hasta la última entrega simulada. El ensayo mide el runtime determinista y el procesamiento local. Sigue pendiente medir la cohorte en un entorno desplegado con proveedores reales antes de ampliarla.

Se ejecutó el SQL de migración sobre una tabla temporal con cuatro configuraciones. El ensayo confirmó que convierte `legacy` a `ai_core` y conserva los registros `ai_core`, `shadow` e `inherit`. La transacción de prueba se revirtió.

## Fase 9 · Comparación de Core 1 y Core 2 por HTTP con OpenAI real

Se desplegó una API temporal en Docker con las 57 migraciones aplicadas en PostgreSQL aislado, Redis y Qdrant. Se comprobó la salud de la API y se ejecutaron dos diálogos sintéticos de tres turnos, repetidos dos veces por versión, mediante el playground HTTP autenticado. Cada diálogo usó un negocio sintético independiente. La lista de la cohorte se ajustó en memoria para seleccionar Core 2 mediante el mecanismo habitual de Ago. Las trazas confirmaron el prompt seleccionado y OpenAI devolvió `gpt-4o-mini-2024-07-18` en los 24 turnos.

| Versión | Turnos aprobados | Respuestas del modelo | Latencia HTTP p50 | Latencia HTTP p95 |
|---|---:|---:|---:|---:|
| Core 1 | 12/12 | 12/12 | 2 539 ms | 3 614 ms |
| Core 2 | 12/12 | 12/12 | 2 361 ms | 3 974 ms |

Se aprobó la comprobación de precios, referencias de inventario, objeción y continuidad según las anotaciones del escenario. En el primer ensayo ambas versiones aprobaron 10/12 porque el catálogo sintético tenía stock ilimitado. Se configuró stock finito de dos unidades y se repitió la comparación completa. Informe válido en `.local/ai-evals/sales-cohort-http-7ef84e86-b00a-422f-acb9-9fa5de9505c0.json`.

La muestra acredita paridad en los casos observados. La diferencia de latencia es descriptiva con 12 muestras por versión. El ensayo cubre la API desplegada en desarrollo y el proveedor real de IA. Queda pendiente medir tráfico representativo, cola y entregas reales de Meta antes de ampliar la cohorte a producción.

## Fase 9 · Métricas operativas por versión del prompt

El endpoint autenticado `GET /api/v1/agent-engine/metrics` añade `promptRuntime` y `promptDelivery` para comparar las versiones de Ago Core durante los últimos siete días del negocio. Incluye turnos, muestras y percentiles p50, p95 y p99 del runtime, y los resultados de envío por canal y versión. Los turnos sin identidad de prompt siguen contribuyendo a las métricas generales. La aceptación del envío representa el resultado del transporte registrado por el gateway.

**Verificación.** Pasaron la compilación de API y la regresión HTTP/servicio de métricas de ventas con las 58 migraciones en Docker aislado. La prueba distingue Core 1 y Core 2, canales, turnos sin versión y latencias inválidas, respeta el intervalo y comprueba los resultados vacíos. Se consultaron los recuentos de canales de la base de desarrollo y se obtuvieron cero conexiones. La medición de entregas reales está bloqueada hasta disponer de un canal Meta de prueba conectado y un destinatario autorizado. Las métricas de envío implementadas aquí se verificaron con datos sintéticos.

## Fase 9 · Preverificación del piloto de producción

Se consultó por SSH la API de producción y el servicio de límites del plan de Puro Perú. El negocio tiene un canal WhatsApp conectado, el plan Inicia activo y 4/100 conversaciones y 38/1 200 respuestas de IA consumidas en el periodo. El destinatario de prueba autorizado ya tiene una conversación con Ago habilitado, aunque su ventana de WhatsApp está cerrada. La API desplegada carece del registro compilado de versiones del prompt, por lo que no permite seleccionar ni acreditar Core 2. Se realizaron consultas de solo lectura. Quedan pendientes el despliegue controlado de la API con las versiones aprobadas y la apertura de la ventana mediante un mensaje del destinatario. Se propone un máximo de seis turnos comparables.

El 25 de diciembre de 2026 se publicó el commit `b477c20` y se comprobó que el servidor tenía disponible ese commit en `origin/main`. El destinatario abrió la ventana de WhatsApp y Ago estaba habilitado. El preflight oficial aprobó. `deploy.sh update` se detuvo antes de actualizar servicios por falta de acceso a `/opt/agopify/backups/.deploy.lock`: el directorio pertenece a root y la cuenta de despliegue carece de sudo no interactivo. Queda ejecutar la actualización con la cuenta autorizada que pueda adquirir ese bloqueo y respaldar la base. La comparación real permanece pendiente.

Tras corregir los permisos, el procedimiento oficial aplicó el commit `b477c20` y los contenedores quedaron saludables. Las comprobaciones internas de API, tienda y sitio comercial aprobaron. La etapa final de bootstrap del host requirió sudo interactivo y el script finalizó con código 1; la comprobación HTTPS de la ruta pública desde el servidor devolvió 403. Se confirmó Core 1 como versión general y Core 2 como candidato disponible. Producción utiliza `gpt-4.1-mini`, por lo que se ejecutó una evaluación adicional con este modelo. Core 1 y Core 2 aprobaron 3/3 casos c/u con `gpt-4.1-mini-2025-04-14`. Huellas de los informes: Core 1 `0dcb0297716c49b5ec4689b31b9e0fdf8577c923d52d84099a1e0543dc2574f8`, Core 2 `817535ab5775c6fda3c7060b57b42465a5260b5f624ff70136b875fb0f83fe1a`. Se incorporó la evidencia de producción al manifiesto y se conservó la evidencia de desarrollo. La activación sigue limitada a la conversación autorizada y exige la identidad del modelo evaluado.

El commit `1ef49b9` fue publicado y desplegado. Las comprobaciones internas de Docker aprobaron nuevamente y el bootstrap del host volvió a requerir sudo interactivo. Se verificó en la API desplegada el selector con la conversación real de prueba sin modificar su configuración: Core 1 para la línea base, Core 2 para la coincidencia exacta y Core 1 para otro hilo. La configuración de producción del piloto sigue desactivada. El último turno recibido en WhatsApp corresponde a la apertura de ventana y su envío fue aceptado por Meta, con latencia de transporte de 924 ms y respuesta determinista. El consumo de respuestas de IA seguía en 38/1 200. Se solicitó al destinatario una consulta de precio para registrar la línea base de Core 1 antes de activar Core 2.

## Fase 9 · Piloto real de WhatsApp en Puro Perú

El 25 de diciembre de 2026 se completó una comparación controlada de una consulta de precio por versión, enviada desde WhatsApp por el destinatario autorizado. La API registró turnos SENT con `sales_reply.core` 1 y 2, proveedor OpenAI y modelo `gpt-4.1-mini-2025-04-14`. Ambas respuestas superaron el validador y contenían el precio publicado de S/ 30. Meta aceptó ambos envíos con identificador externo. El destinatario confirmó la recepción de Core 2. El consumo pasó de 38 a 40 respuestas de IA sobre una cuota de 1 200. El número de conversaciones permaneció en 4 de 100.

| Métrica | Core 1 | Core 2 |
|---|---:|---:|
| Entrada a creación del turno | 2 041 ms | 2 402 ms |
| Latencia del runtime | 2 607 ms | 1 656 ms |
| Latencia del envío a Meta | 586 ms | 862 ms |
| Entrada a registro de salida | 5 344 ms | 5 017 ms |
| Precio esperado | Correcto | Correcto |
| Estado de envío | ACCEPTED | ACCEPTED |

El piloto se cerró eliminando las dos variables de selección temporal del entorno, recreando únicamente la API y verificando salud y Core 1 activo. Las latencias son descriptivas de una muestra por versión. Las pruebas funcionales y de carga previas complementan esta evidencia. La ampliación a otros negocios y una medición sostenida con tráfico representativo requieren una nueva decisión de activación.

## Fases 6 y 9 · Compra completa con Core 1 y Core 2

Se incorporó `scripts/ai/evaluate-sales-checkout.cjs` para reproducir una compra en el playground HTTP autenticado con PostgreSQL aislado. Por versión se consultó el precio con OpenAI `gpt-4.1-mini-2025-04-14`, se seleccionó el producto, se confirmaron tres unidades y se indicó el distrito. Los dos flujos aprobaron los cuatro turnos. Ago calculó S/ 89,70 de productos, S/ 8,00 de envío y S/ 97,70 de total, con pedido y enlace de pago simulados. Las comprobaciones de base de datos confirmaron cero pedidos y pagos persistidos y diez unidades de stock sin variación. Informe `.local/ai-evals/sales-checkout-e1c32564-2b47-4133-a429-87b1f4f1bef6.json`.

Pasaron además dos E2E del gateway durable con proveedor de pago simulado. Se verificaron el pedido y pago únicos ante reintento y el precio actualizado de variante y distrito corregido después de perder el estado Redis. Se ejecutaron las 58 migraciones en Docker aislado. Se conserva el alcance de la primera cohorte de producción hasta decidir su ampliación.

## Fase 9 · Ampliación controlada de Core 2 por negocio

Se añadió `AGO_CORE_PRODUCTION_TENANT_ID` para seleccionar Core 2 en un único negocio de producción, sujeto a la evidencia aprobada y al proveedor/modelo evaluados. La configuración queda desactivada por defecto. Se conserva la selección por conversación y la reversión a Core 1 al retirar la variable. Once pruebas del registro de versiones aprobaron, incluida la regresión de aislamiento entre negocios, ambiente, modelo, proveedor y reversión. La compilación de API y la evaluación offline de 43 casos aprobaron, incluida la evidencia de producción.

El 25 de diciembre de 2026 a las 16:38:59 UTC se activó Core 2 para Puro Perú en el despliegue `f953d0e`. Se verificó el selector dentro del contenedor de producción: versión 2 solamente para Puro Perú con OpenAI `gpt-4.1-mini-2025-04-14`, versión 1 para los otros dos negocios y versión 1 para Puro Perú al simular la retirada de la variable. La API recreada quedó saludable y la ruta pública de salud devolvió 200 desde fuera del VPS. El bootstrap del host pidió sudo interactivo y la consulta de la ruta pública desde el VPS devolvió 403.

Dos lecturas posteriores a la activación mostraron el plan activo, 4/100 conversaciones, 40/1 200 respuestas de IA y cero mensajes elegibles en cola. No se enviaron mensajes de prueba en esta ampliación. Todavía no hay turnos nuevos de Core 2 para medir latencia o entregas de Meta. La revisión operativa continuará con `promptRuntime` y `promptDelivery` cuando haya tráfico. Para revertir, retirar `AGO_CORE_PRODUCTION_TENANT_ID` del entorno de producción y recrear la API con `docker compose up -d --no-deps --no-build --force-recreate --wait api`.

## Fase 9 · Primera revisión de WhatsApp tras ampliar Core 2

Consulta de solo lectura del 25 de diciembre de 2026 a las 16:42:01 UTC. La cohorte de Puro Perú seguía activa. El corte en UTC confirmó cero turnos de WhatsApp desde la activación a las 16:38:59 UTC. La cuota observada seguía en 4/100 conversaciones y 40/1 200 respuestas de IA.

| Evidencia del piloto previo | Core 1 | Core 2 |
|---|---:|---:|
| Turnos con versión identificada | 1 | 1 |
| Latencia del runtime | 2 607 ms | 1 656 ms |
| Latencia de envío a Meta | 586 ms | 862 ms |
| Aceptados por Meta | 1/1 | 1/1 |
| Recibo de lectura de WhatsApp | 1/1 | 1/1 |

Se cruzó el mensaje saliente asociado a cada turno con su recibo de WhatsApp. Ambos tenían estado de lectura. Los doce turnos históricos sin identidad de prompt quedaron fuera de la comparación. El piloto observó 951 ms menos de runtime y 276 ms más de envío a Meta con Core 2. Con una muestra por versión, las diferencias son descriptivas. La comparación de la cohorte ampliada queda pendiente de nuevos turnos versionados de WhatsApp.

## Fase 9 · Recibos de WhatsApp por versión del prompt

El endpoint autenticado de métricas de Ago añade `promptWhatsAppReceipts`. Para cada versión, cruza cada turno de WhatsApp aceptado con el recibo del mensaje saliente principal mediante el identificador del turno y el canal del mismo negocio. Distingue entregados, leídos, fallidos y envíos sin recibo. Los estados son excluyentes y los envíos sin recibo siguen siendo observaciones sin resultado. Las consultas de latencia y recibos usan los mismos límites UTC explícitos.

La suite comercial en Docker aprobó 41 E2E, con tres benchmarks optativos omitidos. PostgreSQL se configuró con `America/Lima` y la consulta se verificó además con un envío por cada uno de los cuatro estados. La comprobación TypeScript del servicio aprobó. La compilación completa de la API aprobó tras verificar que el esquema de campañas contiene las referencias de selección, que la inspección del catálogo devuelve `wabaId` y que Prisma se regeneró con el esquema vigente.

El 25 de diciembre de 2026 se desplegó `1f47288` con respaldo previo y la API quedó saludable. La ruta pública de salud devolvió 200 y la de métricas devolvió 401 sin credenciales. El procedimiento oficial terminó con código 1 en el bootstrap del host porque sudo requiere una terminal. Los controles internos y las comprobaciones HTTPS posteriores aprobaron.

A las 17:14:26 UTC, la consulta al servicio desplegado devolvió un envío aceptado y leído de WhatsApp por versión en Puro Perú, sin fallos ni recibos ausentes entre esos turnos. El runtime fue de 2 607 ms para Core 1 y 1 656 ms para Core 2. El envío a Meta fue de 586 ms y 862 ms, respectivamente. Los dos turnos pertenecen al piloto previo. La cohorte de Core 2 seguía activa y todavía no registraba un turno nuevo de WhatsApp desde la ampliación.

El 26 de diciembre de 2026 a las 17:46:20 UTC se repitió la consulta en el despliegue `bd40f95`. La cohorte de Puro Perú seguía activa, con cero turnos nuevos de WhatsApp desde la ampliación y cero mensajes elegibles en cola. Las métricas seguían mostrando un envío aceptado y leído por versión, ambos del piloto. La comparación operativa posterior a la ampliación queda pendiente de tráfico nuevo.

### Consulta de prueba de WhatsApp del 26 de diciembre de 2026

A las 17:47:53 UTC se registró un turno de prueba en Puro Perú con la cohorte activa. El turno siguió la ruta determinista y su traza carece de versión de prompt. El runtime tomó 103 ms, Meta aceptó el envío en 1 045 ms y se registró un recibo de lectura. El turno acredita el envío por WhatsApp tras la ampliación. La comparación entre versiones requiere una consulta que use el prompt comercial.

La consulta de precio del Café Amazonas enviada el 26 de diciembre a las 17:50:55 UTC en el hilo autorizado produjo el primer turno de WhatsApp con Core 2 observado tras la ampliación. La traza registró el prompt comercial versión 2, el modelo configurado gpt-4.1-mini y estado SENT. El corte de verificación fue a las 17:51:42 UTC.

| Métrica | Core 1 (piloto) | Core 2 (cohorte ampliada) |
|---|---:|---:|
| Latencia del runtime | 2 607 ms | 2 537 ms |
| Latencia de envío a Meta | 586 ms | 629 ms |
| Resultado del envío | ACCEPTED | ACCEPTED |
| Último recibo de WhatsApp | Leído | Leído |

Core 2 registró 70 ms menos de runtime y 43 ms más de latencia de envío. Es una comparación descriptiva de un turno por versión para la misma consulta.

### Ampliación de la muestra real de WhatsApp en Puro Perú

Al corte del 26 de diciembre de 2026 a las 17:55:19 UTC, la cohorte activa acumulaba cuatro turnos de WhatsApp con prompt Core 2, tres de ellos nuevos desde la consulta de precio anterior. Los cuatro proceden del mismo hilo. Se excluyó el turno determinista sin versión. La línea base de Core 1 conserva un turno del piloto.

| Métrica | Core 1 (1 turno) | Core 2 (4 turnos) |
|---|---:|---:|
| Mediana del runtime | 2 607 ms | 1 995,5 ms |
| Rango del runtime | 2 607 ms | 1 855–2 537 ms |
| Mediana del envío a Meta | 586 ms | 578,5 ms |
| Rango del envío a Meta | 586 ms | 507–629 ms |
| Aceptados por Meta | 1/1 | 4/4 |
| Último recibo en estado leído | 1/1 | 4/4 |
| Fallidos o sin recibo al corte | 0 | 0 |

El último recibo del lote pasó de ausente a leído entre las dos consultas de verificación. La comparación es descriptiva por el tamaño desigual de las muestras y el uso de un solo hilo.

### Decisión sobre la versión predeterminada de Ago

Corte de producción del 26 de diciembre de 2026 a las 17:59:49 UTC. Desde la ampliación en Puro Perú se observaron ocho turnos de WhatsApp en el mismo hilo. Los cuatro turnos nuevos quedaron sin identidad de prompt y se excluyen de la comparación por versión. Los ocho envíos fueron aceptados y leídos. La muestra versionada conserva cuatro turnos de Core 2 con medianas de 1 995,5 ms de runtime y 578,5 ms de envío, frente a 2 607 ms y 586 ms en el turno de Core 1.

La evaluación offline aprobó 44 casos y validó la evidencia de producción de Core 2. Se mantiene Core 2 activo en Puro Perú y Core 1 como versión general y de reversión. La evidencia de WhatsApp cubre un solo hilo y un único turno de referencia de Core 1. Además, el selector de cohorte exige que la reversión aprobada coincida con la versión activa general y vincula el candidato al modelo evaluado. La promoción general requiere conservar ese control de modelo y la reversión a Core 1. Cambiar solo la versión activa del manifiesto no satisface ese contrato.

### Incidencia de consultas de catálogo con checkout pendiente

Se correlacionaron las consultas de stock y precio enviadas por el destinatario de prueba a las 17:59:42 y 17:59:53 UTC del 26 de diciembre. Ambas llegaron en etapa CHECKOUT y quedaron clasificadas como compra. Ago volvió a pedir el distrito mediante la ruta determinista, sin seleccionar un prompt versionado. Meta aceptó ambos envíos y registró lectura. La incidencia es de enrutamiento comercial y no suma evidencia de calidad para Core 2. Queda pendiente reproducir y corregir la prioridad de las consultas explícitas de catálogo durante un checkout, preservando el pedido en curso.

### Corrección de consultas de catálogo durante checkout

Las consultas independientes de precio y stock con una selección pendiente se contestan desde el catálogo vigente antes de reanudar la compra. El turno informativo conserva la selección, las líneas, las cantidades y el paso pendiente. También puede responder sobre otro producto sin sustituir la selección. La siguiente confirmación vuelve al checkout y pasa por las validaciones habituales. La respuesta informativa es determinista y no se contabiliza como muestra de un prompt versionado.

La regresión reproduce una consulta de precio durante la espera del distrito, seguida por la consulta de stock de otro producto. Comprueba que el checkout conserva sus datos, que las dos consultas no crean pedidos y que enviar el distrito después inicia una sola creación de pedido para el producto y las tres unidades originales. Pasaron la compilación TypeScript de la API con salida temporal y las suites focalizadas del runtime, el motor de ventas y el clasificador de intenciones. El flujo se probó localmente con catálogo y creación de pedido simulados. La verificación posterior al despliegue se registra a continuación.

El 26 de diciembre de 2026 se desplegó `a362592` en producción. La API, el proxy y los controles internos quedaron saludables, y la ruta pública de salud devolvió HTTP 200. El bootstrap del host pidió sudo interactivo. La lectura inicial del hilo autorizado confirmó una línea pendiente en CHECKOUT y ningún pedido registrado. Se tomó una huella de la selección y del paso pendiente para contrastar la continuidad tras ambas consultas de WhatsApp.

A las 18:26:12 UTC se verificaron los dos turnos reales en Puro Perú. El turno de las 18:25:42 respondió con el precio del Café Amazonas y el de las 18:25:57 con su disponibilidad. Ambos conservaron la etapa CHECKOUT y registraron recibo de lectura de WhatsApp. La huella de la selección, las líneas y el paso pendiente coincidió antes y después. No se solicitó el distrito en esas respuestas ni se registró un pedido durante la prueba.

### Solicitudes de cambio de pedido registrado

En el tramo final del hilo de prueba de Puro Perú, Ago creó un pedido, posteriormente consultó su estado y respondió con el resumen cuando el comprador preguntó por un cambio. La revisión encontró el pedido en estado DRAFT. Se amplió el reconocimiento de solicitudes explícitas de actualizar o editar. Ago informa que el equipo revisará el cambio, conserva el pedido y omite el enlace de pago en esa respuesta. La edición autónoma de pedidos registrados queda fuera de esta corrección.

La suite del runtime aprobó 56 pruebas, incluida la derivación para pedidos en DRAFT, PENDING_PAYMENT y PAID. La corrección se verificó localmente y queda pendiente de despliegue.

El 26 de diciembre de 2026 se desplegó `93062ae`. La API quedó saludable y HTTPS devolvió 200. El bootstrap del host requirió sudo interactivo. A las 18:39:23 UTC, Ago respondió por WhatsApp a la solicitud de actualizar el pedido de prueba de Puro Perú y derivó el hilo. El envío registró lectura y no incluyó enlace de pago. A las 18:40:14 UTC permanecía un único pedido DRAFT y coincidía la huella de sus líneas, importes, entrega y pagos. Ago quedó pausado en ese hilo tras la derivación.

El comprador indicó que necesita poder pedir un cambio concreto. La derivación actual reconoce la solicitud, pero todavía no guía la captura de producto, cantidad o entrega. Se mantiene pendiente ese flujo guiado y la edición confirmada de borradores que puedan modificarse de forma segura.

## Fases 6 y 8 · Guía para solicitar cambios de pedidos registrados

El 27 de diciembre de 2026, la revisión de `2632f41` con cambios locales previos de Marketing confirmó que la corrección `93062ae` seguía activa en el código y en sus pruebas. La ruta ya reconocía solicitudes de actualización y derivaba el hilo. La respuesta aún carecía de instrucciones para concretar el cambio.

La respuesta determinista del seguimiento de pedidos ahora indica qué información puede completar el comprador en el mismo chat. Puede describir qué producto agregar, quitar o sustituir, cuántas unidades quiere en total o el nuevo destino de entrega. El operador recibe la solicitud y sus detalles en el hilo existente. El traspaso conserva su motivo, la marca de atención y la configuración de pausa. La consulta se limita al negocio y al hilo y el turno omite el enlace de pago.

La compilación de la API aprobó. Pasaron 286 pruebas del runtime en 22 suites, incluidos los casos DRAFT, PENDING_PAYMENT y PAID. La evaluación offline aprobó 44 casos y acertó en los 34 casos con expectativa de derivación. Esta evaluación mide compatibilidad del runtime y precede a cualquier medición de uso de la nueva guía en un canal real.

La guía reutiliza el seguimiento determinista, el contrato de derivación y la persistencia de mensajes existentes. El alcance técnico se limita al código y las pruebas de la API y a la documentación, sin ADR, migraciones, variables de entorno, claves Redis, trabajos BullMQ, colecciones Qdrant, eventos ni herramientas nuevas.

La primera ejecución comercial aislada aprobó el traspaso nuevo. Detectó un fallo en la regresión de disponibilidad parcial: «solo lo disponible» entraba como consulta de stock y el checkout no creaba el pedido. Se corrigió la prioridad de esa aceptación cuando existe una oferta parcial pendiente. El checkout conserva la verificación de que las líneas disponibles coinciden con la oferta aceptada.

Tras la corrección volvieron a aprobar la compilación, las 286 pruebas del runtime y los 44 casos offline. Una prueba focalizada adicional verificó que consultar stock conserva la oferta parcial y que aceptarla envía solo las líneas ofrecidas al servicio de pedidos. La primera ejecución comercial registró 41 casos aprobados, un fallo de stock parcial y tres benchmarks omitidos. Quedó pendiente el resultado de la repetición comercial y de la suite general. Ambas superaron las migraciones y la carga de catálogo, pero Docker dejó de devolver resultados y tampoco completó las consultas de diagnóstico.

La entrega requiere únicamente desplegar el código de la API. Para verificarla en un entorno autorizado, solicitar un cambio en un pedido de prueba, comprobar la guía y el traspaso, enviar el detalle en el mismo chat y verificar que el equipo puede leerlo y que el pedido conserva sus datos. La reversión puede recuperar la versión anterior de la API. La siguiente unidad pendiente es la edición confirmada de borradores elegibles a través de Commerce Core.

## Fases 4 y 6 · Edición confirmada de cantidad en borradores

El punto de partida era una derivación de solo lectura. Ago ahora puede preparar una propuesta de cantidad para un pedido de chat en estado DRAFT de una sola línea física, publicada en catálogo local y con entrega cotizable. El comprador ve el precio unitario, el coste de entrega y el nuevo total. Un código válido durante 15 minutos liga la confirmación a esa propuesta. La oferta vive en el estado de conversación existente. Se descarta ante solicitudes posteriores y se conserva si el comprador contesta con una afirmación genérica, para indicar cómo confirmar el cambio exacto.

`OrdersService` aplica el cambio en la misma línea del pedido y registra la acción en el hilo en una transacción. Comprueba el negocio, el hilo, el estado del pedido, la revisión del borrador, cambios del operador, publicación, stock, precio y entrega. Reservas, pagos, instrucciones de pago manual ya enviadas, artículos externos, conjuntos, descuentos y otras excepciones se derivan al equipo. La creación de enlaces comprueba el importe vigente bajo el mismo bloqueo del pedido para evitar cobrar una cotización anterior. El runtime no genera un pago durante el cambio.

El incremento utiliza los contratos, tablas, locks de conversación y cotizador existentes. El rastro operativo se registra como acción determinista y mensaje de sistema. No requiere migración, configuración adicional, ADR, nuevos eventos, claves Redis, jobs, índices externos ni herramientas del modelo. El despliegue se limita a la API. Para revertir, recuperar la versión previa de la API y conservar las ediciones ya autorizadas.

La compilación de la API, 316 pruebas en 27 suites de runtime y pedidos, y los 44 casos de evaluación comercial offline aprobaron. Las regresiones cubren la confirmación específica, su vencimiento, el replay, los cambios de precio, stock y operador, la pérdida de elegibilidad y el rechazo de un importe obsoleto antes de crear un pago. Se añadió una regresión E2E que ejerce el gateway con una propuesta, una confirmación y una repetición. Docker Desktop siguió sin responder a la consulta de versión del motor, por lo que quedó pendiente ejecutar esa prueba con PostgreSQL, Redis y Qdrant.

Queda la validación en un canal real autorizado. La siguiente unidad amplía la edición a productos, carritos multilínea y destino de entrega. Estos casos requieren confirmación de la oferta completa y verificación de la autoridad del catálogo y del inventario.

## Fases 4 y 6 · Edición confirmada de productos, líneas y destino

Ago enumera las líneas del borrador para que el comprador pueda agregar un producto, sustituir o quitar una línea, ajustar sus unidades o indicar el nuevo distrito y dirección. Cada solicitud prepara una oferta del carrito completo con los precios, el envío y el total vigentes. El producto y la variante deben identificarse por su nombre publicado. Ante una coincidencia ambigua, Ago pide precisión y conserva el pedido.

Commerce Core aplica una operación por código vigente, con lectura del mismo negocio e hilo y bloqueos compartidos con el flujo de pago y la intervención del operador. La relectura cotiza todas las líneas, agrupa cantidades que consumen el mismo stock e invalida la oferta completa si su contenido o precio cambian. El cambio de destino valida el ubigeo y reemplaza la dirección y las referencias anteriores. Conserva el transportista cotizable de un envío existente. Para pasar de recojo a envío, el cotizador propone la tarifa disponible más baja. Los cambios aceptados actualizan el pedido original y se registran en el hilo en la misma transacción.

El incremento admite de una a doce líneas físicas de catálogo local publicado. Los borradores con compromisos de pago o reserva, descuentos, conjuntos y catálogo externo conservan la revisión humana. El despliegue requiere actualizar la API, sin migración. Los códigos emitidos con el formato anterior requieren una nueva propuesta. La reversión recupera la API anterior y conserva las ediciones autorizadas ya aplicadas.

La compilación de la API, 324 pruebas en 27 suites de runtime y pedidos y los 44 casos de evaluación comercial offline aprobaron. Las regresiones cubren comandos por línea, sustitución, alta y eliminación, stock acumulado, cambios de tarifa y de destino y confirmaciones repetidas. La prueba E2E recorre todos los tipos de edición en el gateway y comprueba un único pedido sin pagos. Su ejecución queda pendiente porque el motor Docker local no respondió en la comprobación de 15 segundos.

La siguiente unidad pendiente es la verificación del catálogo de origen mediante Integration Core para editar productos sincronizados. Queda verificar el recorrido comercial en un canal real autorizado.

## Fases 4 y 6 · Edición confirmada con productos sincronizados

Los borradores que antes se derivaban por tener artículos sincronizados ahora admiten la edición cuando Integration Core puede verificar la oferta completa. Commerce Core identifica los productos del negocio que permanecen en la propuesta y agrupa sus variantes por origen. Se consulta cada origen al cotizar y al confirmar, incluso con sincronización reciente. El presupuesto compartido es de tres segundos por comprobación. Se exige una correspondencia única, precio positivo y cantidad explícita. Una variante retirada, una conexión inaccesible o un saldo insuficiente derivan el caso al equipo.

El precio vigente se reconcilia mediante el mecanismo de checkout. Si cambia durante la confirmación, Ago vuelve a cotizar y emite un código nuevo. La lectura del proveedor ocurre antes de los bloqueos. Bajo bloqueo se vuelve a comprobar la titularidad, la revisión de la conexión, la publicación y la combinación de variante, los precios y el stock. Se descuentan del saldo remoto los pedidos con stock retenido y las reservas de ventas en vivo, y se aplica el límite del saldo local. La comprobación es puntual y la edición del borrador no reserva unidades en el proveedor.

Las pruebas usan Integration Core con un adaptador simulado y cubren la actualización de precios, la demanda acumulada por variante, la pérdida de disponibilidad, los orígenes ambiguos y las reservas concurrentes. Se añadió un escenario E2E de Magento simulado que recorre el gateway, cambia el precio y exige un segundo código. Su ejecución quedó pendiente porque Docker Desktop no respondió a la consulta de versión en 15 segundos. Queda pendiente la validación con proveedores reales.

El despliegue y la reversión se limitan a la API. La versión anterior deriva los pedidos sincronizados al equipo. Las ediciones confirmadas se conservan. El incremento reutiliza los contratos y las tablas existentes.

Pasaron 347 pruebas en 32 suites de runtime, pedidos e integraciones. Tras corregir el tipado de la comprobación de precio de variante, aprobaron la compilación de la API, las 16 pruebas focalizadas de edición de borradores y los 44 casos de evaluación comercial offline.

### Validación E2E de borradores y recuperación de Docker Desktop

El 27 de diciembre de 2026, Docker Desktop agotó los 120 segundos del reinicio al detener el motor. Se detuvo la distribución WSL `docker-desktop` y se inició Docker Desktop de nuevo. El motor volvió a responder con la versión 29.10.2. Se regeneró el cliente Prisma de la API de desarrollo para incorporar el esquema vigente. La comprobación de salud devolvió HTTP 200 y los servicios de desarrollo quedaron saludables.

La suite comercial se ejecutó en el proyecto temporal `agopify-draft-validation` con PostgreSQL, Redis y Qdrant aislados, migraciones y catálogo de prueba. El contenedor utilizó las dependencias de la API, incluida la versión 7.3.0 de `parse5`, y credenciales JWT efímeras. La ejecución de `test/sales-engine.e2e-spec.ts` con Jest en serie detectó cinco fallos. La comparación estricta de ofertas rechazaba propuestas equivalentes tras recuperar el estado de PostgreSQL. Commerce Core ahora compara ambas ofertas después de clonarlas en el mismo entorno. Los productos de prueba de edición interferían con las consultas del índice. Se trasladaron a un negocio y canal propios.

La repetición aprobó **45 casos E2E** y omitió tres benchmarks optativos. El caso de Magento simulado verificó cuatro lecturas del origen y un nuevo código al cambiar el precio. La primera confirmación conservó el borrador y la segunda aplicó dos unidades por S/ 24.00 en el pedido original. La nueva regresión de stock comprobó que, al bajar el saldo de cinco a una unidad, Ago derivó la solicitud y conservó la línea original sin pagos. También pasaron la edición multilínea, la recuperación de stock parcial y los casos del índice de búsqueda. La compilación de la API, las 79 pruebas focalizadas de runtime y pedidos y `git diff --check` aprobaron. Se retiraron los contenedores temporales. Queda pendiente la validación con proveedores reales.
### Validación con Magento y WooCommerce reales en laboratorio

Se instalaron Magento Open Source 2.3.1 y WooCommerce 11.4.1 en redes privadas de Docker con productos sintéticos y PostgreSQL aislado. Los adaptadores consultaron las API REST reales por HTTPS. El ejecutor temporal admitió únicamente los dos destinos privados del laboratorio y confió en sus certificados de prueba. La validación de URL de la aplicación conserva su configuración. Se recorrieron la importación, la propuesta y la confirmación con Integration Core y Commerce Core.

| Origen | Precio y stock iniciales | Cambio de precio | Caída del stock a una unidad |
|---|---|---|---|
| Magento 2.3.1 | S/ 15.50 y 8 unidades. Confirmó 2 por S/ 31.00 | S/ 18.25 por unidad. Nuevo código y 2 unidades por S/ 36.50 tras reconfirmar | Derivó la solicitud y conservó 1 unidad por S/ 18.25 |
| WooCommerce 11.4.1 | S/ 12.50 y 7 unidades. Confirmó 2 por S/ 25.00 | S/ 14.75 por unidad. Nuevo código y 2 unidades por S/ 29.50 tras reconfirmar | Derivó la solicitud y conservó 1 unidad por S/ 14.75 |

Las ofertas con precio anterior conservaron los borradores hasta la reconfirmación. Los casos comprobados generaron cero pagos. Se corrigió la dependencia de derivación del ejecutor temporal y se repitieron los dos escenarios de stock después de recuperar Docker Desktop. Se retiraron los contenedores, redes, volúmenes y credenciales efímeras del laboratorio. El alcance validado comprende productos simples con inventario numérico en las versiones indicadas.

### Validación con productos configurables y variables

Se verificaron dos variantes por producto en Magento Open Source 2.3.1 y WooCommerce 11.4.1, instalados en redes Docker privadas con productos sintéticos y PostgreSQL aislado. Las lecturas usaron los adaptadores reales por HTTPS y un ejecutor temporal limitado a los destinos privados del laboratorio. Las propuestas y confirmaciones se procesaron mediante Ago, Integration Core y Commerce Core.

En Magento, `configurable-products/{sku}/children` devolvió el precio de los hijos y omitió la cantidad. El adaptador ahora consulta `stockItems/{sku}` para cada hijo que carece de cantidad, con el mismo plazo de verificación. También excluye los hijos deshabilitados. El caso validado usa el inventario por defecto de la instalación de prueba.

| Origen | Variante elegida y segunda variante | Cambio de precio y reconfirmación | Caída del stock de la variante elegida |
|---|---|---|---|
| Magento configurable | S/ 15.50 con 8 unidades y S/ 21.00 con 4 unidades | S/ 18.25 por unidad, nuevo código y 2 unidades por S/ 36.50 | De 8 a 1. Ago derivó la solicitud y el borrador conservó 1 unidad por S/ 18.25 |
| WooCommerce variable | S/ 12.50 con 7 unidades y S/ 20.00 con 4 unidades | S/ 14.75 por unidad, nuevo código y 2 unidades por S/ 29.50 | De 7 a 1. Ago derivó la solicitud y el borrador conservó 1 unidad por S/ 14.75 |

Las cuatro comprobaciones conservaron la identidad de la variante elegida y registraron cero pagos. Pasaron la compilación de la API, 20 pruebas focalizadas y 44 casos de evaluación comercial offline. Se retiraron los recursos y las credenciales efímeras del laboratorio. Los servicios de desarrollo quedaron saludables.

### Validación de stock vendible por sitio web con Magento MSI

Se probó Magento Open Source 2.3.1 con Inventory Management activo en un laboratorio Docker aislado. Los sitios web principal y Outlet tenían stocks distintos y dos fuentes cada uno. El producto configurable tenía una variante azul a S/ 15.50 y otra roja a S/ 21.00. El adaptador consultó las API REST reales de MSI por HTTPS. El ejecutor temporal admitió solo el destino privado y su certificado de prueba. La confirmación recorrió Integration Core y Commerce Core mediante el servicio de edición de borradores.

| Sitio web | Azul en origen con reservas activas | Roja en origen | Resultado del borrador de dos unidades azules |
|---|---|---|---|
| Principal | 12 unidades en las fuentes y 3 reservadas en Magento. Saldo vendible de 9 | Saldo vendible de 7 | Edición confirmada por S/ 31.00 |
| Outlet | 5 unidades en las fuentes y 2 reservadas en Magento. Saldo vendible inicial de 3. Agopify tenía 1 unidad retenida localmente | Saldo vendible de 3 | La oferta se emitió con 2 unidades. Otra reserva de 2 en Magento redujo el saldo vendible a 1. Se rechazó la confirmación y se conservó 1 unidad por S/ 15.50 |

La variante roja de Outlet conservó sus tres unidades al cambiar las reservas de la azul. Ningún borrador generó pagos. El adaptador resuelve el sitio web de la vista de tienda y consulta el stock vendible de MSI por SKU. En conexiones con varios sitios web se indica `credentials.storeCode`. Ante un fallo de MSI, el precio y el stock clásicos no se usan para aprobar la edición. El plazo de tres segundos de los borradores se agotó en la primera ejecución. Se paralelizaron las lecturas independientes y se amplió el plazo de borradores a ocho segundos. Las lecturas de origen durante las cotizaciones y confirmaciones de la repetición tardaron entre 3.5 y 4.2 segundos en el laboratorio.

Pasaron la compilación de la API, 19 pruebas focalizadas y los 44 casos de evaluación comercial offline. Se retiraron los productos sintéticos, los contenedores, los volúmenes y las credenciales efímeras con el laboratorio.

### Validación E2E de Magento MSI desde el gateway de Ago

La suite comercial incorpora una regresión que envía la solicitud de edición y el código de confirmación por el gateway de Ago. Ejecuta Integration Core, el adaptador Magento y Commerce Core con PostgreSQL, Redis y Qdrant aislados. Las respuestas REST de MSI se controlan en la prueba. La validación contra Magento real se registró en la sección anterior.

Dos comercios de prueba representan las conexiones a los sitios principal y Outlet, cada uno con su propio `storeCode` y canal de Ago. El gateway emitió en ambos una propuesta de dos unidades azules por S/ 31.00. Una nueva reserva de Magento redujo el saldo vendible de Outlet de tres a dos. Con una unidad retenida en Agopify, solo quedaba una disponible para editar. El gateway rechazó la confirmación en Outlet y conservó el borrador de una unidad por S/ 15.50. En el sitio principal confirmó las dos unidades. La prueba también comprueba las consultas MSI por SKU y sitio web en importación, propuesta y confirmación, y registra cero pagos en ambos casos.

La primera ejecución detectó una limitación de catálogo al importar el mismo producto externo mediante dos conexiones Magento de un mismo comercio. Las dos importaciones generan el mismo `handle` y la segunda falla por la restricción de unicidad. Queda pendiente validar esa topología. La regresión reproduce la topología de comercios separados que se usó en el laboratorio MSI.

Pasaron 46 casos E2E y se omitieron tres benchmarks optativos. Docker Compose retiró los contenedores y la red del proyecto temporal al finalizar.

### Magento MSI con dos conexiones del mismo comercio

Integration Core conserva el handle de los productos importados existentes. Si una creación colisiona con la clave única de comercio y handle, revierte la transacción y reintenta con un sufijo estable derivado de la conexión y el identificador externo. El producto, sus variantes y la referencia a la conexión se escriben en la misma transacción. Las sincronizaciones posteriores actualizan el producto de su propia conexión y conservan su URL.

La regresión del gateway reúne los sitios principal y Outlet en un único comercio de prueba. El mismo SKU se importa dos veces, con dos referencias de Integration Core, dos handles y dos canales de WhatsApp. Volver a sincronizar cada conexión conserva el identificador y el handle de su producto. Cada borrador selecciona la variante azul del producto de su propia conexión. Las respuestas REST de Magento MSI se controlan en la prueba y PostgreSQL, Redis y Qdrant se ejecutan en Docker.

La propuesta de dos unidades por S/ 31.00 se emite en ambos canales. Una nueva reserva baja el saldo vendible de Outlet a dos unidades y una retención local deja una disponible. Ago deriva la confirmación de Outlet y conserva una unidad por S/ 15.50. En el canal principal aplica las dos unidades. Se comprueban las consultas MSI de ambas variantes para cada sitio al importar, proponer y confirmar. Los borradores no generan pagos.

Pasaron la compilación de la API, 13 pruebas focalizadas de Integration Core y 46 pruebas E2E comerciales. Se omitieron tres benchmarks optativos. Los contenedores y la red de pruebas se retiraron al finalizar.

### Validación E2E de dos conexiones con Magento MSI real

Se ejecutó el caso de edición de borradores de `sales-engine.e2e-spec.ts` desde el gateway de Ago con Magento Open Source 2.3.1 en una red privada de Docker. Una copia temporal de la prueba usó el adaptador real por HTTPS y registró las respuestas de Magento. El ejecutor admitió únicamente el origen privado del laboratorio y confió en su certificado de prueba. PostgreSQL, Redis y Qdrant estaban aislados.

Un comercio con dos canales de WhatsApp importó el configurable `msi-notebook` desde las conexiones `default` y `outlet`. Cada sitio tenía dos fuentes de inventario. La segunda importación resolvió la colisión de handle y la repetición de ambas sincronizaciones conservó los dos identificadores y sus URLs. Cada borrador apuntó a la variante azul de su propia conexión.

| Sitio y stock MSI | Azul en fuentes | Reservas azules en Magento | Azul vendible al proponer y confirmar | Roja vendible |
|---|---:|---:|---:|---:|
| Principal, stock 3 | 12 | 3 | 9 y 9 | 7 |
| Outlet, stock 4 | 5 | 2 y luego 3 | 3 y 2 | 3 |

El servicio de reservas de Magento registró una unidad azul adicional en Outlet entre la propuesta y la confirmación. Ago consultó ambas variantes por SKU y sitio web al importar, proponer y confirmar. En Outlet, la retención local de una unidad dejó una disponible. Ago derivó la solicitud y mantuvo el borrador de una unidad por S/ 15.50. En el canal principal confirmó dos unidades por S/ 31.00. Ambos pedidos registraron cero pagos.

Pasó el caso E2E focalizado con Magento real. Se retiraron los contenedores, la red y las credenciales temporales del laboratorio.

### Confirmaciones concurrentes de borradores con Magento MSI real

Dos conversaciones del mismo comercio y canal de WhatsApp solicitaron dos unidades de la variante azul de `msi-notebook`. Magento Open Source 2.3.1 tenía cinco unidades en dos fuentes del stock 3 del sitio principal y dos reservadas mediante el servicio de inventario. Su API REST devolvió tres unidades vendibles de la azul y siete de la roja. La prueba esperó a que ambas confirmaciones hubieran leído el origen antes de permitir la escritura.

Antes de la corrección, ambos borradores pasaron de una a dos unidades por S/ 31.00 cada uno. Los bloqueos compartidos permitían que las dos transacciones aprobaran cuatro unidades con tres disponibles. Ahora Commerce Core bloquea los productos sincronizados en orden estable tras consultar el origen. Dentro de la transacción vuelve a comprobar las retenciones y registra el cambio junto con una retención local de 15 minutos. Integration Core descuenta esas unidades del saldo vendible y de la proyección local. Al editar el mismo pedido excluye su propia retención. La retención vence por fecha y el pedido sigue siendo editable.

En la repetición, Ago confirmó dos unidades por S/ 31.00 en una conversación y derivó la otra al equipo. El segundo borrador conservó una unidad por S/ 15.50. Ningún pedido generó pagos. El comprador con la retención pudo cotizar tres unidades. La otra conversación recuperó la opción de cotizar dos tras simular el vencimiento. La protección abarca confirmaciones de borradores de Agopify sobre el mismo producto sincronizado. La reserva temporal se mantiene en Agopify.

La migración aditiva `20261229100000_synchronized_draft_hold` incorpora `Order.draftHoldUntil`. Se aplicó en la base aislada antes de regenerar Prisma. Pasaron la compilación de la API, 29 pruebas focalizadas, 47 pruebas comerciales E2E y el caso concurrente con Magento real por HTTPS. Se omitieron tres benchmarks optativos. La regresión permanente utiliza respuestas REST controladas. La ejecución con Magento real usó una copia temporal de la prueba y un certificado privado. Se retiraron los contenedores y la red del laboratorio.

### Retenciones de Ago en reservas de tienda y LIVE

Al retomar `main` en `7ae3da8`, nueve commits por delante de `origin/main`, el árbol local ya contenía la migración, la edición sincronizada y la prueba entre dos borradores. La brecha inmediata estaba en `reserveStock`: el descuento físico de tienda y LIVE solo comprobaba la proyección local y podía tomar unidades cubiertas por el borrador confirmado.

Commerce Core usa el mismo bloqueo de producto que la confirmación de Ago. Después de adquirirlo y dentro de la transacción, lee las retenciones del negocio vigentes al corte, las agrupa por saldo de producto o variante y suma las asignaciones de sets. El descuento atómico exige que queden las unidades retenidas. El conflicto habitual de stock revierte la operación. Las retenciones físicas ya redujeron la proyección y se excluyen de este cálculo.

La regresión comercial extiende el caso concurrente existente: con tres unidades proyectadas y dos retenidas por el borrador ganador, la reserva física de dos unidades falla. Al vencer la retención, la misma operación deja una unidad. Las pruebas unitarias cubren saldo compartido, asignaciones de sets y el orden de bloqueo y lectura.

**Verificación del 29 de diciembre de 2026.** Pasaron el build de la API, 23 pruebas focalizadas, la evaluación offline de ventas con 44 fixtures (41 de runtime y tres referencias de integración) y `git diff --check`. El lint focalizado pasó con la regla de formato desactivada tras corregir dos diagnósticos de tipos en la prueba. El lint completo de los archivos focalizados reportó formato y finales de línea. `npm run test:docker` construyó la imagen y quedó detenido en el contenedor de preparación, antes de iniciar PostgreSQL. La consulta independiente de estado de Docker también quedó sin respuesta. Se interrumpieron ambos comandos. La regresión PostgreSQL queda pendiente de ejecución.

La entrega usa la migración de retenciones ya registrada. Se despliega después de aplicarla mediante el proceso habitual. Para revertir, desplegar la API anterior dejando la columna aditiva en su lugar. El contrato HTTP y la configuración de despliegue siguen siendo los establecidos. Quedan pendientes la coordinación con el origen externo, con pedidos nuevos de Ago y con la liquidación de pedidos sin reserva. La siguiente unidad es extender la coordinación a la creación de pedidos nuevos de Ago dentro de Commerce Core.

### Recuperación de Docker y retención al crear pedidos sincronizados de Ago

El reinicio normal de Docker Desktop agotó su plazo. Se terminó únicamente la distribución WSL `docker-desktop`, se cerró Docker Desktop y se volvió a iniciar. El motor respondió y el entorno de desarrollo volvió a levantar sus contenedores. La verificación usó el proyecto temporal `agopify-inventory-test`, con PostgreSQL 16, Redis y Qdrant aislados. Se aplicaron 89 migraciones sobre `agopify_test`, incluida la que incorpora `draftHoldUntil`.

**Regresión pendiente verificada.** Con tres unidades proyectadas y dos comprometidas por una edición confirmada en Ago, PostgreSQL rechazó la reserva física de dos unidades. Tras vencer la retención, se aceptó la reserva de dos y quedó una unidad. El proveedor externo se controló con respuestas REST en la prueba.

**Incremento.** Commerce Core crea el pedido nuevo sincronizado y su retención de 15 minutos en la misma transacción. Usa el bloqueo de producto de la edición de borradores, tienda y LIVE. Integration Core comprueba las revisiones del recurso y la conexión, el precio y el saldo. Si el checkpoint está vigente usa la proyección local. Si se requirió verificar el origen, reutiliza su evidencia y vuelve a descontar las reservas adquiridas antes de obtener el bloqueo. La consulta al proveedor queda fuera de la transacción. Un conflicto deriva la compra y evita crear el pedido o su enlace de pago. Repetir la solicitud devuelve el pedido anterior con el mismo vencimiento.

Pasaron el build de API, 143 pruebas unitarias focalizadas, la evaluación de 44 fixtures comerciales y `git diff --check`. Pasaron 84 E2E de Ago, servicios, aislamiento de tienda y LIVE, con tres benchmarks optativos omitidos. El caso de concurrencia espera a que ambos compradores lleguen al punto de creación antes de permitir la escritura. Solo uno crea un pedido de dos unidades con retención vigente. Los demás casos cubren el checkpoint vigente, el conector recuperado mediante consulta al origen y el rechazo de la reserva física hasta que vence la retención.

El lint focalizado con formato desactivado conservó un diagnóstico previo en una conversión de tipo de cupones. El typecheck que incluye las pruebas conservó los diagnósticos de tipos en la preparación del benchmark de ventas. El build de producción de la API pasó.

Se retiraron los contenedores, la red y los volúmenes del proyecto temporal. PostgreSQL del entorno de desarrollo seguía saludable al cierre.

Para desplegar, aplicar primero la migración de retenciones existente y luego actualizar la API. La reversión recupera la versión anterior de API con la columna aditiva presente. No se añadieron migraciones, variables, trabajos, eventos ni contratos públicos. La siguiente unidad es coordinar la liquidación de pedidos sin reserva física con el saldo al vencimiento de la retención. Las escrituras externas de inventario siguen sujetas al origen.

### Liquidación de pedidos de Ago con retención vencida

Antes, la liquidación sin reserva física descontaba hasta el mínimo de cero y podía marcar el pedido pagado con inventario insuficiente. Commerce Core ahora asigna todas las unidades de los pedidos con retención temporal bajo el bloqueo de producto que usan Ago, tienda y LIVE. La retención del propio pedido se excluye del saldo comprometido. Las de otros pedidos vigentes se preservan. El registro de pago y la liquidación toman los bloqueos de conversación, pedido y pago antes de descontar existencias. La notificación repetida relee el estado persistido y omite una segunda liquidación.

Si falta inventario al acreditar un cobro externo, PostgreSQL revierte los descuentos parciales a un punto de restauración de la transacción. Conserva el pago acreditado y un evento de revisión de inventario. El pedido sigue fuera de preparación, Ago informa que el cobro se recibió y la consola permite confirmar el pedido después de reponer stock. Durante la revisión se bloquean los enlaces nuevos y no se programa otro recordatorio. La confirmación de un operador sin saldo devuelve un conflicto recuperable.

**Evidencia del 29 de diciembre de 2026.** El caso de ventas crea pedidos desde el gateway de WhatsApp, vence las dos retenciones y entrega en paralelo las aprobaciones de pago simuladas, incluida una repetida. Con una unidad comprometida por una tercera retención, solo se liquida el pedido que cabe en el saldo. El otro conserva un solo cobro acreditado y un solo evento de revisión. El stock de su segunda línea queda intacto. La prueba comprueba la respuesta de Ago al pedir un enlace, el rechazo sin saldo y la confirmación del mismo pedido después de reponer inventario. Los transportes y cobros externos fueron simulados.

Pasaron 104 E2E de ventas, recordatorios de pago, servicios, aislamiento de tienda y LIVE sobre PostgreSQL 16, Redis y Qdrant aislados. Se omitieron tres benchmarks optativos. Pasaron las compilaciones de API y consola, 140 pruebas unitarias focalizadas, la evaluación comercial de 44 fixtures y 37 pruebas de Pedidos en consola, incluida la confirmación desde el diálogo en el entorno de pruebas del componente. La consola conservó avisos de presupuesto de bundle y estilos. Se retiraron los contenedores, la red y los volúmenes temporales. PostgreSQL de desarrollo seguía saludable al cierre.

La entrega reutiliza la columna de retención y los campos existentes de pago y eventos. Desplegar la API antes que la consola para exponer el estado y la acción de confirmación. Una reversión de código no debe procesar los casos abiertos con el descuento anterior que saturaba a cero. Resolver los pedidos en revisión antes de revertir la API. La coordinación con el origen y la devolución de un cobro cuando el stock no se recupera siguen pendientes.

### Reembolso de pedidos de Ago sin reposición de inventario

Pedidos ofrece al dueño o administrador una acción de devolución íntegra para pedidos de WhatsApp e Instagram en revisión de inventario. La API exige un único cobro acreditado de ese negocio, con el importe y la moneda del pedido. Bajo bloqueo del pedido registra la solicitud, el pago elegido y el usuario que la inició. Desde ese punto quedan cerradas las acciones de cobro, liquidación y cancelación ordinaria.

Payments usa las credenciales de Mercado Pago del negocio para comprobar la referencia, el importe, la moneda y el estado del pago. Solicita la devolución íntegra fuera de la transacción, con la misma clave para todos los intentos del mismo cobro. Un resultado ambiguo deja el pedido pendiente. Una respuesta aprobada del proveedor o su notificación verificada de devolución íntegra cierra el pedido y registra una vez el importe devuelto. La devolución conserva el historial del cobro y no mueve inventario. Ago muestra el estado que consta en el pedido al responder al comprador.

Se puede reintentar desde Pedidos tras una respuesta incierta. Si el proveedor registra una devolución parcial o el cobro no coincide, el pedido requiere conciliación con el proveedor antes de cerrar la devolución. La entrega reutiliza `Order.paymentState` y `PaymentEvent`. Desplegar primero la API y luego la consola. Para revertir el código, conservar los intentos pendientes y conciliarlos con el proveedor antes de reabrir acciones sobre esos pedidos.

La ruta autenticada `POST /api/v1/orders/:orderId/inventory-refund` obtiene el negocio de la sesión y el importe del cobro acreditado. La consola permite filtrar por reembolso pendiente o confirmado. La prueba del componente recorre la confirmación, el reintento y el estado final con un cobro acreditado en el historial.

El caso E2E simula la pérdida de la respuesta después de que Mercado Pago acepte la devolución. Con una lectura desactualizada, dos reintentos concurrentes reutilizan la misma clave. Con una lectura actualizada, las notificaciones firmadas cierran el pedido. Se comprueba el rechazo de una firma inválida, el aislamiento entre negocios, el permiso del operador y la discrepancia de importe. La prueba verifica un único evento de devolución por 2 000 céntimos, el saldo de inventario y la respuesta de Ago. Las respuestas HTTP del proveedor son simuladas.

**Verificación del 29 de diciembre de 2026.** Pasaron 106 E2E en cinco suites sobre PostgreSQL 16, Redis y Qdrant aislados tras limpiar los productos de prueba que afectaban los conteos de búsqueda. Al ampliar la cobertura del webhook firmado, una prueba de edición de borradores agotó los cinco segundos durante la compilación concurrente. La repetición aislada de ventas con un límite de 30 segundos por caso aprobó los 49 casos, incluida la edición en 1,73 segundos. Se omitieron tres benchmarks optativos.

Pasaron 140 pruebas unitarias de API, 38 pruebas de Pedidos, la evaluación comercial con 44 fixtures, las compilaciones de API y consola y `git diff --check`. La compilación de consola aprobó con dos trabajadores tras un fallo del proceso de Node y conservó los avisos de presupuesto de estilos y bundle. Se retiraron los recursos del proyecto temporal y PostgreSQL de desarrollo seguía saludable.

[Contrato de reembolso de Mercado Pago](https://www.mercadopago.com.pe/developers/es/reference/online-payments/checkout-api-payments/create-refund/post)

### Conciliación de reembolsos pendientes y parciales de Ago

El dueño o administrador puede consultar el reembolso desde Pedidos mediante `POST /api/v1/orders/:orderId/inventory-refund/reconcile`. La API identifica el único cobro acreditado del negocio y consulta el pago con las credenciales del comercio. El operador no introduce identificadores externos ni importes. La consulta usa la lectura del pago de Mercado Pago y no solicita una devolución adicional.

La consulta y el webhook firmado verifican el identificador del pago, la referencia interna, la moneda y el importe original. Commerce Core comprueba la solicitud vinculada al cobro y serializa la actualización bajo el bloqueo del pedido. Registra una devolución parcial solo cuando el acumulado verificado excede el anterior. El pedido sigue pendiente hasta que el proveedor confirma el total. Una lectura atrasada, repetida o con un importe incompatible no reduce el acumulado. La devolución íntegra cierra el pedido una sola vez.

El detalle del pedido expone `refundedCents` a partir de los eventos existentes. Pedidos muestra el importe confirmado y el saldo pendiente. Ago comunica el importe parcial al comprador. Una vez registrada una devolución parcial, los reintentos se limitan a consultar el estado. La devolución del saldo restante se gestiona en Mercado Pago. El despliegue requiere actualizar la API antes de la consola. Antes de revertir, conciliar los casos abiertos para evitar reintentar una devolución íntegra sobre un cobro parcialmente devuelto.

**Verificación del 29 de diciembre de 2026.** En PostgreSQL 16, Redis y Qdrant aislados, el caso de WhatsApp simuló la pérdida de la respuesta del proveedor. Dos consultas y una notificación concurrentes registraron una sola devolución parcial de 525 céntimos. Una lectura atrasada de 300 conservó 525. La siguiente notificación elevó el acumulado a 1 000. La consulta y el webhook concurrentes de 2 000 cerraron el pedido una vez. Se comprobó una única solicitud de devolución al proveedor, el inventario, la respuesta de Ago, el rechazo por rol, el aislamiento entre negocios y la discrepancia de importe. Mercado Pago se simuló mediante respuestas HTTP.

La primera ejecución detectó una incompatibilidad entre los argumentos de la llamada y el servicio de conciliación. Se corrigió reutilizando el cobro validado. Pasaron 107 E2E de ventas, recordatorios, servicios, tienda y LIVE, con tres benchmarks optativos omitidos. Pasaron las 39 pruebas de Pedidos y las compilaciones de API y consola. La consola conserva avisos de presupuesto de estilos y bundle. Se retiraron los recursos temporales y PostgreSQL de desarrollo quedó saludable.

### Reembolso del saldo restante de Ago desde Pedidos

El dueño o administrador confirma el saldo mostrado en Pedidos. La ruta autenticada `POST /api/v1/orders/:orderId/inventory-refund/remaining` recibe el acumulado observado por el operador en `expectedRefundedCents`. Commerce Core comprueba la pertenencia al negocio, el cobro único, el estado del pedido y el último importe parcial bajo bloqueo del pedido. Un acumulado desactualizado devuelve conflicto. El importe a devolver se calcula en céntimos a partir del pago acreditado.

La solicitud se registra una vez por cobro y acumulado en `PaymentEvent`. La llamada externa ocurre fuera de la transacción. Payments verifica el pago con Mercado Pago antes de enviar el importe restante. Si la lectura difiere, aplica la conciliación y exige revisar el saldo. La clave de idempotencia distingue el reembolso inicial de la operación sobre el saldo. Los reintentos de un mismo saldo conservan la clave y el importe. La respuesta aprobada debe corresponder al pago y al importe solicitado. Si se pierde la respuesta, el pedido sigue pendiente hasta verificar el resultado. El cierre reutiliza la conciliación transaccional y preserva el historial del cobro y el inventario.

Desplegar la API antes de la consola. Para revertir, consultar las operaciones abiertas con el proveedor antes de retirar la acción. La consulta de reembolsos permanece disponible en la versión anterior.

**Verificación del 29 de diciembre de 2026.** En PostgreSQL 16 aislado, con Redis y Qdrant, se probó un cobro de 2 000 céntimos con 525 ya devueltos. El adaptador solicitó 1 475 céntimos. Dos confirmaciones simultáneas y el caso de pérdida de respuesta tras la aceptación reutilizaron la misma clave de saldo. El proveedor simulado registró una operación de saldo, y PostgreSQL conservó una solicitud y un cierre. Una lectura atrasada de 300 céntimos no provocó otro envío. Se verificaron los permisos, el aislamiento del negocio, el conflicto por acumulado desactualizado, el inventario y la respuesta de Ago.

Pasaron 109 E2E en cinco suites, 39 pruebas de Pedidos, 44 casos de evaluación comercial, las compilaciones de API y consola y `git diff --check`. Se omitieron tres benchmarks optativos. La consola conserva avisos de presupuesto de estilos y bundle. Se retiraron los recursos temporales y PostgreSQL de desarrollo seguía saludable.

[Contrato de reembolsos de Mercado Pago](https://www.mercadopago.com.pe/developers/es/reference/online-payments/checkout-api-payments/create-refund/post)

### Conciliación automática de reembolsos pendientes de Ago

La API revisa cada 30 segundos hasta diez pedidos de Ago con consulta vencida. Los reembolsos nuevos de Mercado Pago quedan disponibles para consulta al minuto de solicitarse. La migración programa los pedidos pendientes que ya existían. Antes de contactar al proveedor, la réplica actualiza de forma condicional la próxima consulta en PostgreSQL a cinco minutos. Otra réplica que lea la misma fila pierde esa actualización. Si el proceso se interrumpe o el proveedor falla, el pedido vuelve a ser elegible cuando vence el plazo.

La consulta usa las credenciales del negocio y el mismo servicio que Pedidos. Verifica el cobro acreditado y registra el importe acumulado confirmado. La devolución parcial conserva el pedido pendiente. La devolución íntegra cierra el pedido y elimina su próxima consulta. Una notificación tardía pasa por la misma validación transaccional. La tarea automática solo consulta a Mercado Pago.

Aplicar la migración `20261229150000_ago_refund_reconciliation` antes de actualizar la API. Si se revierte la API, la columna y su índice pueden permanecer para reanudar las consultas al volver a desplegar.

**Verificación.** Se aplicaron las 91 migraciones en PostgreSQL aislado. Dos instancias compitieron por un reembolso vencido y realizaron una sola consulta. Después de un HTTP 503, una ejecución inmediata conservó el plazo de reintento. Las siguientes consultas registraron 525 céntimos parciales y luego el total de 2 000 sin webhook. Una notificación firmada tardía conservó un único cierre. La prueba comprobó la respuesta de Ago y que el proveedor simulado recibió una sola solicitud de devolución, emitida por el operador.

Pasaron 110 E2E de ventas, recordatorios, servicios, tienda y LIVE. Se omitieron tres benchmarks optativos. Pasaron el lint del worker sin la regla de formato, `git diff --check` y la compilación de TypeScript de la API en una carpeta temporal. El comando habitual de compilación falló al limpiar el directorio `dist` del entorno de desarrollo.

#### Despliegue verificado en desarrollo

El 29 de diciembre de 2026 se detuvo la API de desarrollo. El volumen de dependencias carecía de Prisma y npm fallaba al resolver su registro. Se restauraron las dependencias del volumen desde la imagen local `agopify-dev:latest`. Con la API detenida, `prisma migrate deploy` aplicó las migraciones pendientes de evidencia de experimentos, segmentos de compra y conciliación automática de reembolsos. `prisma migrate status` confirmó las 91 migraciones aplicadas.

El proxy anterior `agopify-dev-api-loopback-1` ocupaba el puerto local 3100. Se dejó detenido y la API actualizada publicó directamente `127.0.0.1:3100`. El contenedor quedó saludable y `/api/v1/health` respondió HTTP 200. El proceso de desarrollo compiló y ejecutó `dist-watch`. El comando habitual `npm run build:api` volvió a generar `dist` correctamente con la API de desarrollo activa.

Una instancia de comprobación cargó el worker compilado del contenedor y se conectó al PostgreSQL de desarrollo. El arranque del worker seleccionó un único pedido sintético en revisión programada. La respuesta de Mercado Pago se simuló en esa instancia. Una consulta GET confirmó 2 000 céntimos devueltos sin webhook, canceló el pedido, eliminó la próxima consulta y escribió un único evento de cierre. La siguiente ejecución no consultó ese pedido. Se retiró el negocio sintético y sus registros.
