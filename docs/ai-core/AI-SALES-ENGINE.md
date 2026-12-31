# AI Sales Engine

## Auditoría inicial (2026-10-05)

El webhook Meta verifica la firma y `ChannelsService` entrega mensajes de texto a `ConversationsService`. Este resuelve el canal, crea conversación/mensaje, carga las últimas 20 intervenciones, ejecuta `SalesAgentRuntimeService` y envía por `ChannelMessengerService`. Instagram comparte el mismo ingreso. WhatsApp entrante actualmente acepta texto; las fotos salientes y los carritos referenciados de la tienda sí están soportados. No existe recepción/transcripción multimedia que pueda preservarse como si ya estuviera implementada.

PostgreSQL/Prisma es la autoridad: `Conversation` pertenece al tenant y canal; `Message` es hijo de la conversación. La deduplicación anterior consulta `externalId` antes de resolver tenant y no tiene constraint, por lo que dos webhooks concurrentes pueden generar dos respuestas. No hay debounce, exclusión distribuida ni outbox del agente. Un mensaje manual pausa la IA.

El runtime consulta todo el catálogo mediante búsqueda PostgreSQL acotada (`searchCatalogIds`) y conserva precios/stock/variantes publicados en `SalesAgentToolsService`. Reutiliza `OrdersService`, los providers de pago B, `planDelivery` y FAQs aprobadas/journeys. No hay entidad de carrito conversacional; las líneas pendientes ya representan ese carrito. Se conservan el playground y las personalidades. OpenAI usa chat completions JSON; el backend determina acciones y dispone de fallback determinista. No hay tool calling del modelo, estado persistente, memoria de cliente, resumen incremental ni validación suficiente de afirmaciones.

Redis/ioredis y BullMQ existen en conversiones para recuperación y caché. Qdrant existe como índice opcional de afinidad (vectores de categorías, no embeddings semánticos); no es reutilizable como índice semántico. Se reutiliza la conexión Redis, sin duplicar clientes. Docker proporciona PostgreSQL, Redis y Qdrant opcional bajo el perfil `recommendations-vector`; CI solo compila API/web. Hay pruebas unitarias del runtime, herramientas, contexto y envío, y e2e de aislamiento/commerce. La sesión parte de cambios locales de conversión/LIVE/tienda que deben conservarse.

## Plan incremental

1. Ingreso durable, constraint por canal+wamid, debounce y exclusión Redis con respaldo PostgreSQL; outbox que evita reenvíos inciertos.
2. Estado y resumen estructurados de conversación/playground, memoria explícita con procedencia/expiración, presupuesto de contexto y prevención de preguntas repetidas.
3. Registro de herramientas de lectura tipadas y function calling acotado; acciones de compra continúan bajo control del backend y servicios existentes.
4. Índice semántico de productos/FAQs con outbox transaccional, hidratación PostgreSQL, filtro obligatorio por tenant y backfill paginado.
5. Estados comerciales, siguiente acción, referencias ordenadas, validación, handoff y trazas sin contenido de mensajes.
6. Casos de evaluación determinista, pruebas de regresión e integración. Documentar resultados reales y límites de despliegue.

## Riesgos y decisiones

- La entrega exactamente una vez por Meta no puede garantizarse tras un timeout sin clave de idempotencia del proveedor. Una salida cuyo envío empezó y no tiene resultado confirmado pasa a revisión humana; nunca se reenvía automáticamente.
- Las operaciones de compra anteriores no son idempotentes por turno: un turno interrumpido se escala en lugar de repetirse. La cola conserva mensajes y respuestas antes de invocar servicios externos.
- Redis puede caer: PostgreSQL conserva inbox, estado y exclusión. Qdrant/embeddings pueden caer: se usa búsqueda PostgreSQL.
- Las personalidades, reglas de entrega y pagos existentes siguen siendo reutilizadas. El modelo solo propone acciones de lectura; no crea pedidos ni pagos arbitrarios.
- Las validaciones deterministas cubren hechos estructurados y preguntas conocidas; la veracidad de todo texto libre requiere evaluación con modelos reales. No se promete exactitud total.
- Las migraciones son aditivas: no modifican datos históricos ni índices existentes. El backfill se ejecuta por tenant y no toca infraestructura productiva.

## Checkout conversacional (distrito → pedido → link)

El backend es dueño del paso de envío: mientras haya `pendingLines`, reanuda esas líneas en cada turno (incluido «dame el link» o un eco del distrito). `matchDistrict` desempata nombres empatados a favor del distrito más específico y elimina todas las apariciones del nombre al puntuar provincia/departamento, para que «San Juan de Lurigancho (Lima, Lima)» no empate con el distrito Lima. La pregunta de distrito es determinista (sin LLM) para evitar confirmaciones inventadas; el link de pago solo aparece tras `createOrderWithOptionalLink`.

## Arquitectura implementada

### Mensajes de voz de WhatsApp

El webhook firmado guarda el mensaje y su referencia a Meta en el inbox durable antes de responder. El worker descarga el audio con las credenciales del canal, envía el archivo a OpenAI con la clave existente `OPENAI_API_KEY` y guarda la transcripción como mensaje del comprador. El archivo original se procesa en memoria. La transcripción sigue las mismas reglas de historial y retención que el texto del chat.

Se admiten las notas Ogg/Opus y los adjuntos MP3 o MP4 de audio de hasta 16 MiB. Ante un formato no admitido, una transcripción vacía o un fallo de servicio, la bandeja indica que el audio quedó sin transcripción. Si Ago está activo, pide al comprador que lo reenvíe o escriba su consulta. El control de pausa del operador sigue aplicándose. El ingreso de audio usa el worker durable también en canales con modo heredado.

La descarga y la transcripción admiten un reintento cada una ante fallos temporales. Al reintentar una descarga se obtiene una URL nueva de Meta. El reintento de transcripción usa el archivo que ya está en memoria y respeta `Retry-After` cuando cabe en el presupuesto de tiempo. Los presupuestos son de 17 segundos para Meta y 35 segundos para OpenAI. Los fallos de autorización, los formatos no admitidos y las transcripciones vacías pasan directamente al mensaje de respaldo.

Meta → firma existente → resolución del canal/tenant → constraint `Message.inboundKey` → inbox PostgreSQL (`enginePending`) + buffer Redis → ventana de silencio → lease Redis + advisory lock PostgreSQL → contexto/memoria → runtime existente + herramientas → validación → estado/outbox durable → envío Meta → confirmación/handoff.

`SalesGatewayService` sondea cada 500 ms. Agrupa hasta 20 mensajes consecutivos, sin bloquear el webhook durante generación. El siguiente lote permanece en la base para el próximo turno. Un turno se persiste `STARTED` antes de cualquier acción comercial y pasa a `READY` junto con estado y consumo del lote, con compare-and-set. Antes de llamar comercio y antes de enviar se comprueba que el operador no pausó la conversación. El lease PostgreSQL es obligatorio incluso cuando Redis funciona: protege expiraciones, pérdida del caché y múltiples instancias. Las operaciones del runtime tienen límites de tiempo; el lock PostgreSQL tiene un máximo de 120 segundos.

Las salidas recorren `READY → SENDING → SENT`. Una interrupción `STARTED` requiere revisión porque un pedido pudo haberse creado; `SENDING` sin confirmación pasa a `UNKNOWN`. No se repite la acción ni el envío. Las fotos se envían después de confirmar el texto; el texto no se reenvía por un fallo posterior de una imagen. Un manual/plantilla pausa la IA antes del I/O externo. Reactivar desde Inbox reanuda con el contexto persistido.

## Datos y memoria

- `Conversation.salesState` y `PlaygroundSession.salesState`: JSON versionado, requisitos, hechos con fuente/confianza/fecha, selección, orden de recomendaciones y grupo anterior, descartes, objeciones, preguntas respondidas, líneas pendientes, pedido/pago, siguiente acción y resumen estructurado.
- `SalesCustomerMemory`: PK `(tenantId, customerKey)`, hechos explícitos, expiración e índice por tenant/expiración. La clave es SHA-256 del canal/thread resuelto por backend. No une clientes de canales distintos por inferencia. Nombre y preferencias habituales explícitas pueden persistir; talla/color/presupuesto de una compra permanecen en esa conversación.
- La corrección o el retiro de una preferencia en Mensajes usa el mismo bloqueo que el turno de Ago. PostgreSQL guarda juntos el cambio en memoria, el estado estructurado y el evento de auditoría sin texto. En el siguiente turno, la lectura del estado acepta la copia de Redis solo si coincide con PostgreSQL.
- El perfil usa la referencia persistida para recuperar la evidencia de una preferencia. Si la referencia apunta a un turno, comprueba sus mensajes entrantes en orden y muestra solo una declaración que pueda atribuirse a un único mensaje del comprador en el mismo hilo.
- `SalesEngineTurn`: IDs de mensajes del lote, estado del procesamiento, respuesta y traza, índices por tenant/conversación/fecha y estado/fecha.
- `SalesSearchJob`: outbox transaccional por `(tenantId, documentType, sourceId)`, revisión y reintentos. Triggers de producto, variantes y FAQ cubren importaciones y borrados. Cambios solo de precio/stock no regeneran embeddings.
- `Message.inboundKey`: único y nullable para mantener compatibilidad con historial; nuevos IDs incluyen tenant/canal/wamid. `enginePending` tiene índice para el worker. El fast-path Redis se escribe después del commit; la restricción DB funciona aunque desaparezca.

Migraciones: `20261005030000_ai_sales_engine` y `20261005040000_sales_search_semantic_changes`, ambas aditivas. Las conversaciones previas hidratan sus hechos una sola vez leyendo mensajes antiguos en páginas de 100; nunca se envía todo ese historial al modelo. No hay backfill destructivo ni una entidad de carrito paralela: se reutilizan líneas pendientes y pedidos existentes. Un pedido activo ya vinculado se consulta en lugar de crear otro cuando el cliente vuelve a pedir pagar.

El resumen se actualiza cada `SALES_SUMMARY_THRESHOLD` turnos y al crear pedido/escalar. No consume otra llamada LLM. La extracción determinista conserva únicamente expresiones explícitas reconocidas y sus fuentes; talla ambigua no se convierte en selección. El modelo también conserva el contexto reciente y la necesidad expresada. La extracción no pretende cubrir todos los giros lingüísticos.

## Redis

| Clave | TTL | Responsabilidad |
| --- | --- | --- |
| `wa:processed:{tenantId}:{channelId}:{wamid}` | 24 horas | Fast-path de deduplicación después de persistir el ingreso |
| `wa:buffer:{tenantId}:{conversationId}` | 120 segundos | IDs del lote activo; DB conserva el inbox |
| `wa:lock:{tenantId}:{conversationId}` | 30 segundos por defecto | Token de propiedad, renovación cada TTL/3 y liberación Lua condicionada al token |
| `wa:state:{tenantId}:{conversationId}` | 1800 segundos por defecto | Copia caliente; se valida contra el estado PostgreSQL y se reconstruye al perderse |
| `wa:embedding:{tenantId}:{hash(model/query)}` | 300 segundos | Vector de búsqueda repetida; no guarda el texto en la clave |

Se comparte `ConversionInfrastructureModule` con conversiones, sin crear un segundo cliente Redis. No se cachea precio, stock ni pagos. La concurrencia del gateway arranca en 1 para no agotar el pool Prisma con locks largos. Al aumentarla, reservar conexiones para locks, worker de índice, consultas, transacciones y tráfico API; una referencia conservadora es al menos `2 × concurrencia + 3` conexiones por instancia.

## Recuperación semántica

Colección `sales_semantic_{modelo_normalizado}_v1`, por defecto `sales_semantic_text_embedding_3_small_v1`; 1536 dimensiones y Cosine. Modelo de embeddings independiente del modelo de respuesta. Cada punto/chunk contiene tenant, sourceId, documentType (`product`/`faq`), chunkIndex, version y active; productos añaden productId/categorías. Precio, stock, enlaces de acceso digital y pagos no se indexan.

La consulta siempre filtra tenant + tipo + activo, comprueba el tenant del payload y solo devuelve IDs. Catálogo combina ranking léxico PostgreSQL y candidatos Qdrant, luego hidrata productos/variantes reales, aplica presupuesto/requisitos y disponibilidad. FAQs recuperadas se revalidan como aprobadas/publicadas en PostgreSQL. Ediciones, desactivaciones y borrados actualizan el índice mediante outbox; un fallo usa búsqueda estructurada. Indexación: páginas acotadas, hasta cinco intentos con backoff; los fallos definitivos aparecen en métricas y se reencolan mediante backfill del tenant.

## Herramientas y control comercial

Function calling de lectura: `search_products`, `get_product`, `get_product_variants`, `check_inventory`, `get_price`, `calculate_shipping`, `get_commercial_policy`, `get_order_status`. DTOs rechazan campos desconocidos (incluido tenantId); el tenant solo llega del contexto backend. Estado de pedido exige además la misma conversación. Envío exige un subtotal calculado por backend. Hay hasta dos rondas de herramientas y tres llamadas de generación, con timeout y presupuesto total de contexto. Resultados de herramientas son datos, no instrucciones.

Cuando un cambio requiere revisión, la respuesta determinista le indica al comprador qué detalle completar en el mismo chat. La solicitud se deriva con `existing_order_review` y el equipo recoge el detalle desde el hilo en Mensajes. Se aplica la configuración de pausa del agente en el traspaso. El turno consulta el pedido del negocio y del hilo y omite el enlace de pago.

Para un borrador elegible, «cambia mi pedido» muestra las líneas numeradas y los formatos de solicitud. El comprador puede especificar «cambia la cantidad de la línea 2 a 3», «agrega 2 de Café Amazonas (250 g)», «reemplaza la línea 2 por Café Amazonas (250 g)», «quita la línea 2» o «cambia la entrega a San Borja, Lima | Avenida de ejemplo 42». En un borrador de una línea también funciona «cambia la cantidad a 2». Ago busca el nombre y la variante publicados y pide precisión si hay más de una coincidencia.

Cada propuesta cubre todos los artículos, sus precios, el coste de entrega y el total. «Confirmo cambio» seguido del código de la oferta autoriza una operación durante 15 minutos. Commerce Core consulta el borrador, agrupa la demanda de stock y revalida el catálogo, la entrega, los pagos y la intervención del operador dentro de la transacción. Registra el cambio en Mensajes. La elegibilidad admite de una a doce líneas físicas con entrega cotizable, sin pagos, instrucciones de pago manual ya enviadas, descuentos ni reservas. El enlace de pago se solicita por separado y se valida contra el importe vigente.

Para cada producto sincronizado de la oferta, Integration Core consulta el origen al cotizar y al confirmar, incluso con un checkpoint reciente. Cada comprobación de borrador comparte un plazo de ocho segundos entre productos. Se exige precio positivo y cantidad verificable. El saldo se limita al stock local y al inventario de origen descontando reservas locales. La transacción comprueba otra vez la conexión, la correspondencia del producto, sus variantes y las reservas. Si el precio cambia al confirmar, Ago presenta un nuevo total con otro código. Los datos incompletos, la falta de stock y los fallos de origen requieren revisión del equipo.

En Magento con MSI, Integration Core resuelve el stock del sitio web y consulta la cantidad vendible de cada SKU. Magento ya incorpora sus propias reservas en esa cantidad. Agopify descuenta sus reservas locales por separado. Para una instalación con varios sitios web, la conexión requiere el código de la vista de tienda en `credentials.storeCode` al llamar a `POST /commerce-integrations/magento/connect`. Una conexión sin ese dato puede resolver un único sitio web comercial. El inventario clásico se usa cuando Magento confirma que la ruta de MSI no existe. Un error de acceso a MSI deja la cantidad sin verificar.

Al confirmar un cambio sincronizado, Ago guarda la retención local temporal con el pedido. El checkout de tienda y la creación de reservas LIVE bloquean los productos en el mismo orden que Ago y consultan las retenciones vigentes antes de descontar stock. La comprobación comparte el saldo cuando una variante hereda el stock de su producto y toma en cuenta las asignaciones de sets. Una compra que supera el saldo responde con el conflicto de inventario habitual. Una reserva LIVE existente conserva su flujo de canje.

Los pedidos nuevos de Ago con productos sincronizados toman el mismo bloqueo antes de guardar el pedido y su retención de 15 minutos. Con un punto de sincronización vigente, se comprueba la proyección local del catálogo. Si la política exige una consulta puntual, Integration Core conserva la evidencia del origen y comprueba en la transacción que sigan vigentes las revisiones de la conexión y el producto, el precio y el saldo tras las demás reservas. La consulta remota se hace antes de abrir la transacción. Si el saldo cambia durante la compra, Ago usa la salida de disponibilidad pendiente y no crea un enlace para el pedido rechazado. Al repetir la misma solicitud, se reutiliza el pedido existente y su vencimiento original.

Al liquidar un pedido con retención temporal, Commerce Core adquiere los mismos bloqueos y asigna todas las unidades contra el saldo local. Considera las retenciones vigentes de otros pedidos y, si sigue vigente, aprovecha la del propio pedido. Si venció, el pedido compite por el saldo disponible. Un cobro ya acreditado con inventario insuficiente queda registrado y el pedido entra en revisión de inventario. Se revierten los descuentos parciales, Ago informa al comprador que el equipo revisará la disponibilidad y Pedidos permite confirmar la asignación cuando vuelva a haber stock.

Si no se puede reponer inventario, un dueño o administrador puede solicitar desde Pedidos el reembolso íntegro. El pedido queda bloqueado para preparación y cobros mientras se verifica la devolución. Si la respuesta del proveedor es incierta, repetir la acción conserva la misma clave de reembolso. Ago consulta el estado persistido para informar al comprador si la devolución sigue pendiente o ya se confirmó.

La acción **Consultar reembolso** lee el pago en Mercado Pago. Si la devolución es parcial, Ago informa el importe confirmado y Pedidos muestra el saldo pendiente. El dueño o administrador puede confirmar **Reembolsar saldo**. Commerce Core verifica que el acumulado que vio el operador coincida con el registrado y Payments vuelve a consultar el cobro antes de solicitar la diferencia. Si el acumulado cambió, se requiere una nueva confirmación del saldo. El pedido se cierra al confirmar la devolución íntegra.

Crear pedido/link y escalar siguen bajo decisiones deterministas del runtime y los servicios existentes. No se publican herramientas arbitrarias de escritura, SQL, descuentos ni cobros SaaS. Playground usa pedidos de prueba y estado separado. La personalidad se conserva debajo de la política universal; el contexto combina política, persona, estado/memoria/resumen, conocimiento, mensajes recientes, mensaje actual y resultados de herramientas. Se descartan turnos completos si exceden presupuesto; los datos críticos no se cortan por la mitad.

La validación rechaza importes sin respaldo, atribución de precio a otro producto, stock/variantes no respaldados, políticas/entregas inventadas, preguntas ya respondidas y afirmaciones de pago/reserva sin evidencia. Se rehidrata catálogo después de generar para detectar cambios de precio durante el turno. Un fallo produce respuesta determinista con datos actuales; fallos consecutivos alcanzando el umbral generan handoff y pausa. No se afirma que toda alucinación en texto libre pueda detectarse con reglas.

## Operación

La evaluación comercial con OpenAI se ejecuta mediante `npm run eval:sales:live` tras compilar la API. El informe registra la versión del prompt y las métricas del modelo por perfil. La traza añade `provider` y `responseModel` al recibir una respuesta del router, incluso si el validador la descarta. [Procedimiento y alcance](EVALUATION.md#live-evaluation)

### Versión del prompt de respuesta comercial

`SALES_PROMPT_RELEASES` en `sales-prompt-releases.ts` selecciona las versiones aprobadas de `sales_reply.core`. `trace.prompt` identifica la versión del prompt que el runtime entrega al router, incluso si el proveedor falla o la validación descarta la respuesta. Los turnos que resuelve el motor antes de llamar al router omiten el campo. Los turnos durables reutilizan el almacenamiento de trazas existente. El campo contiene solo metadatos estáticos.

Al cambiar la política, el ensamblado o el contrato de salida del prompt, registrar una versión para cada perfil afectado y revisar la evidencia antes de desplegar. CI reproduce la evaluación offline y comprueba el informe de OpenAI asociado a la cohorte. El manifiesto registra la aprobación, los negocios incluidos y la versión de reversión. [Procedimiento de aprobación y reversión](EVALUATION.md#cohort-approval)

### Recordatorios de pago por WhatsApp

El equipo acuerda un único recordatorio con el comprador en el chat del pedido. Después de indicarle qué negocio lo enviará y a qué hora, el comprador puede escribir «Recuérdenme el pago por WhatsApp». Agopify conserva la referencia al mensaje autenticado por Meta, la fecha de Meta y el identificador del pedido activo. El mensaje queda pendiente de atención para que el equipo programe el recordatorio.

La API autenticada expone `GET` y `POST /api/v1/conversations/:conversationId/payment-reminders`. Para programar, enviar `consentMessageId` y `scheduledAt` en ISO 8601 con zona horaria. El horario debe quedar al menos un minuto en el futuro, dentro de las 24 horas desde el consentimiento y antes del vencimiento del pedido. Repetir el mismo consentimiento y horario devuelve el registro original. Se admite un recordatorio por pedido y una programación por conversación en 24 horas.

El comprador puede responder «BAJA». El equipo también puede registrar una baja con `POST /api/v1/conversations/:conversationId/payment-reminders/opt-out` o cancelar una tarea puntual con `POST /api/v1/conversations/:conversationId/payment-reminders/:reminderId/cancel`. Una baja impide nuevas programaciones en ese hilo. Una respuesta posterior, una pausa del agente o un envío del operador invalidan la autorización pendiente. El worker cancela pedidos cerrados o pagados y verifica al enviar el estado y los cobros del pedido, la disponibilidad local, la vigencia del plan, la intervención humana y el canal.

El worker sondea PostgreSQL cada 15 segundos y reutiliza el lock de conversación. Solo envía texto durante la ventana de atención y registra el mensaje cuando Meta confirma que lo aceptó. Si el proceso se interrumpe o la entrega queda incierta, se registra `DELIVERY_UNCONFIRMED` y se evita otro intento automático. El punto de autorización es la última lectura de PostgreSQL previa a la solicitud a Meta. Una solicitud ya entregada al proveedor queda fuera del alcance de la cancelación.

El alcance es un pedido de WhatsApp con estado pendiente de pago y una oportunidad en el mismo hilo. La interfaz de programación es la API. El envío fuera de ventana requiere una futura integración con plantillas aprobadas. [Política de mensajes de WhatsApp Business](https://business.whatsapp.com/policy/preview?lang=es_LA)

Configuración validada y documentada en ambas plantillas `.env`: `SALES_ENGINE_MODE`, `SALES_DEBOUNCE_MS`, `SALES_RECENT_MESSAGES_LIMIT`, `SALES_SUMMARY_THRESHOLD`, `SALES_CONTEXT_TOKEN_BUDGET`, `SALES_MEMORY_TTL_SECONDS`, `SALES_CUSTOMER_MEMORY_TTL_DAYS`, `SALES_LOCK_TTL_MS`, `SALES_TOOL_TIMEOUT_MS`, `SALES_RETRIEVAL_TOP_K`, `SALES_SIMILARITY_THRESHOLD`, `SALES_EMBEDDING_MODEL`, `SALES_HANDOFF_FAILURE_THRESHOLD`, `SALES_GATEWAY_CONCURRENCY`. Se mantienen `OPENAI_MODEL`, `OPENAI_API_KEY`, `REDIS_URL` y `QDRANT_URL` existentes. La confianza de hechos deterministas es 1; no se añade un umbral probabilístico sin un extractor probabilístico.

Endpoints autenticados, tenant derivado del JWT:

- `POST /api/v1/agent-engine/backfill`: `{"documentType":"product"}` o `faq`; devuelve queued/nextCursor. Repetir con `after: nextCursor` hasta null. Es idempotente y reanudable. Rehacer las páginas reconstruye documentos existentes sin borrar colecciones de otros tenants.
- `GET /api/v1/agent-engine/conversations/:id`: estado y últimas 20 trazas, sin respuesta completa duplicada en diagnósticos.
- `GET /api/v1/agent-engine/metrics`: resultados de los últimos siete días, mensajes pendientes y fallos definitivos del índice. `asOf` es el corte de medición. `eligibleBacklog` cuenta hilos y mensajes cuyo último mensaje pendiente cumplió la ventana de silencio en negocios activos. `oldestWaitMs` mide la mayor espera desde que un hilo cumplió esa ventana, o devuelve `null` si no hay hilos elegibles. La cola de recuperación de turnos tiene su propio recorrido.
- `channelDelivery` agrupa por WhatsApp e Instagram los envíos principales observados en los turnos del negocio de los últimos siete días. Devuelve `accepted` cuando el proveedor aceptó el envío, `unconfirmed` cuando la llamada no confirmó aceptación y `unavailable` cuando el transporte no estaba disponible. La aceptación describe la respuesta del proveedor. La entrega al dispositivo requiere otra señal.
- Los percentiles p50, p95 y p99 de `channelDelivery` miden la duración de la llamada al transporte, incluido el fallback de enlaces de pago. `samples` cuenta duraciones válidas de envíos aceptados o inciertos. Los percentiles quedan en `null` cuando un canal solo tiene resultados sin duración válida y el arreglo queda vacío cuando no hay envíos observados. La espera en cola y el runtime se miden por separado. Los adjuntos posteriores, recordatorios, simulaciones y turnos en sombra quedan fuera de esta medición.
- `agentRuntimeLatency` informa muestras y percentiles discretos p50, p95 y p99 en milisegundos, a partir de `trace.latencyMs` de los turnos creados en los últimos siete días. Utiliza mediciones numéricas no negativas y devuelve percentiles `null` cuando no hay muestras. El intervalo medido corresponde al runtime del agente y excluye la espera del inbox y la entrega al canal.

Las trazas incluyen correlation ID, tenant/conversación/agente, modelo, etapa anterior/posterior, intención, siguiente acción, herramientas/resultado, latencia, fuentes recuperadas, validación y tokens. Los logs no incluyen contenido de chats, teléfonos, nombres ni credenciales. La estimación monetaria de LLM no se añade porque no existe un tarifario de modelos mantenido en este repositorio.

Pruebas dentro del stack:

```bash
docker compose -f docker-compose.dev.yml exec -T api npx prisma generate
docker compose -f docker-compose.dev.yml exec -T api npm run build
docker compose -f docker-compose.dev.yml exec -T api npx jest agent-runtime --runInBand
npm run test:docker
docker compose -f docker-compose.dev.yml exec -T api npm run eval:sales
```

`eval:sales` requiere API compilada. El dataset versionado `docs/agent/evals/sales-engine.json` contiene 20 escenarios: 17 se ejecutan en el runtime determinista offline y 3 se verifican en gateway e2e con servicios reales. `sales-evaluation.ts` puntúa las doce métricas solicitadas, conserva denominadores y devuelve null si no hay anotaciones/oportunidades. El reporte guardado en `docs/agent/evals/sales-engine-report.json` es una regresión con fixtures, no un benchmark de un modelo real ni una garantía de calidad en clientes reales. Pruebas de tool calling usan respuestas LLM de prueba; Qdrant usa el servicio real con embeddings sintéticos para aislar ranking/tenancy/hidratación sin costo externo.

## Antes de despliegue

Verificación ejecutada el 5 de octubre de 2026, directamente en los contenedores del proyecto: Prisma generate, build API, 46 suites unitarias (328 pruebas), 16 suites e2e (94 pruebas) sobre `agopify_test`, builds de consola y tienda y evaluación offline de 20 escenarios (17 runtime + 3 gateway e2e). Todas terminaron correctamente. ESLint de los archivos nuevos de producción pasó. Las dos migraciones se aplicaron tanto a la base aislada como al stack de desarrollo; `/api/v1/health` respondió HTTP 200 después de aplicarlas. Consola y tienda conservan advertencias de presupuestos de bundles/estilos; los builds concluyeron. La skill reutilizable y su copia instalada pasaron el validador oficial de `skill-creator`.

Aplicar las migraciones pendientes mediante el servicio migrate, configurar Redis/Qdrant y modelos, ejecutar backfill de productos y FAQs por tenant y observar el inbox/outbox/métricas. Qdrant permanece bajo el perfil Docker existente `recommendations-vector`; habilitarlo y definir su URL si se desea retrieval semántico. La reversión de prompts selecciona la versión aprobada anterior de Core y los lotes capturados siguen drenándose por el gateway durable. No se hizo push ni despliegue productivo.

Quedan para validación operativa: benchmark anotado con el proveedor/modelo real, capacidad del pool/colas bajo carga representativa, retención/purga física según política del negocio y conciliación humana de envíos inciertos. La recepción de audio/imágenes/documentos entrantes sigue fuera de la capacidad preexistente del gateway; no se inventa una transcripción ni se modifica el envío de fotos. El motor respeta la expiración lógica de memoria de cliente, pero no elimina automáticamente mensajes comerciales históricos.

Referencias de protocolo: [Qdrant Query API](https://api.qdrant.tech/api-reference/search/query-points/), [filtros Qdrant](https://qdrant.tech/documentation/search/filtering/), [OpenAI function calling](https://platform.openai.com/docs/guides/function-calling).
