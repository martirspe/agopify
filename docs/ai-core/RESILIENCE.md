# Resilience & security (Stage 5)

## Selección del trabajo conversacional

El worker excluye tenants suspendidos en las consultas de mensajes pendientes y turnos interrumpidos antes de aplicar los límites de lote. Sus filas permanecen en PostgreSQL. Al reactivar el negocio vuelven a ser elegibles y conservan la política de recuperación de su estado. El control de suspensión al entrar en `process` también protege las invocaciones directas. La prueba de dos tenants en `sales-engine.e2e-spec.ts` ejerce `drain` con concurrencia uno.

Con debounce habilitado, una conversación con cualquier mensaje pendiente más reciente que el límite de silencio espera al siguiente ciclo. PostgreSQL aplica esa condición antes de seleccionar las conversaciones. El worker comprueba de nuevo el último mensaje pendiente bajo el lock por si hubo otro ingreso entre selección y procesamiento. Los turnos interrumpidos usan su propia consulta de recuperación. Con debounce cero se omite el filtro temporal.

Cada ciclo consulta hasta 20 turnos interrumpidos y 100 conversaciones con mensajes pendientes. Da prioridad a recuperación y deduplica por tenant y conversación. Las plazas configuradas en `SALES_GATEWAY_CONCURRENCY` recorren esa lista compartida. Si otro procesador mantiene el lease Redis o el bloqueo de PostgreSQL, la plaza pasa al siguiente candidato. Cada candidato se intenta como máximo una vez en ese ciclo. Una plaza que obtiene el bloqueo termina después de esa conversación. Si todos los candidatos están ocupados, el ciclo termina y el siguiente sondeo vuelve a consultar PostgreSQL.

## Scenario K — tenant isolation

Read tools (`get_order_status`, product lookups) always filter by authenticated `tenantId`. A foreign id yields the same opaque `*_NOT_FOUND` to the model and records `ai_core_security` with `cross_tenant_denied` (no PII in logs).

## Scenario L — provider failure

`AiModelRouter.generate`:

1. Tries the primary provider once.
2. Falls back at most once to `SALES_MODEL_FALLBACK_PROVIDER` when capabilities match the request.
3. Otherwise returns `null` → runtime uses deterministic fallback once (no duplicate Meta send / no second LLM call).

`degraded: true` marks fallback replies.

## Scenario M — prompt injection

`detectPromptInjection` flags override / secret-dump / arbitrary-discount attempts. Runtime refuses with a fixed Spanish reply, logs `prompt_injection_blocked`, and never opens commerce tools for that turn. Validator rejects unauthorized `% descuento` claims without a published FAQ fact.

## Playground

Isolated state; errors in `generateReply` still persist a safe agent message so the composer never sticks mid-send.

## Catálogo externo al confirmar la compra

Antes de crear un pedido nuevo, Ago evalúa la última sincronización del producto en PostgreSQL y el estado de su conexión. Si la evidencia falta, supera `SALES_EXTERNAL_CATALOG_MAX_AGE_MINUTES` o el conector reporta un estado distinto de conectado o sincronizando, el pedido requiere verificación puntual. Cuando esta no acredita la oferta, Ago pausa la respuesta automática y registra `external_catalog_unverified` con el estado del conector y la antigüedad de la sincronización en segundos.

Integration Core sigue a cargo de consultar y sincronizar el origen. El control mide la vigencia del catálogo local. Una sincronización reciente sirve para seguir con las comprobaciones comerciales existentes y puede quedar desactualizada por un cambio posterior en el origen.

Cuando la evidencia local requiere revisión, Integration Core consulta el producto a través de un adaptador autorizado con capacidad de leer inventario y precio. Ago dispone de tres segundos para las verificaciones externas del checkout, vuelve a leer la selección local y continúa si la oferta coincide y alcanza el stock. Ante stock insuficiente o una lectura inconclusa, el equipo confirma cómo continuar.

Al retomar un carrito, Ago compara los precios guardados en el estado pendiente con los del catálogo local. Si hay un cambio, muestra los precios unitarios actuales y conserva las líneas para que el comprador confirme explícitamente. Confirmar el distrito o pedir el enlace no acepta el nuevo precio. Los carritos antiguos pueden carecer de la cotización guardada.

Cuando solo parte del carrito sigue disponible, Ago conserva las líneas originales y muestra las que pueden comprarse. «Solo lo disponible» autoriza retirar las demás si el conjunto mostrado sigue vigente. Si vuelve a cambiar, la oferta se presenta de nuevo. Las comprobaciones de precio, cantidad y stock del pedido siguen aplicándose.

Para sustituir una variante agotada, Ago ofrece hasta tres variantes elegibles del mismo producto. La respuesta «cambia 1 por 1» elige la primera opción de la primera línea si su variante sigue elegible. Ago conserva las demás líneas y solicita confirmación del carrito actualizado antes de solicitar el pago.

Si el comprador pidió más unidades de las que quedan, Ago presenta la cantidad disponible y guarda la propuesta junto al carrito. «Acepto las cantidades» aplica la propuesta si coincide con el stock vuelto a consultar. Si el stock cambió, Ago muestra la propuesta nueva. Tras ajustar las cantidades solicita la confirmación del pedido. La reserva transaccional comprueba el stock otra vez al crear el pedido.

«Alternativas para 1» permite buscar un producto para sustituir la primera línea agotada. Ago muestra hasta tres productos físicos sin variantes en el catálogo del negocio y del canal, en la moneda del carrito. «Cambia 1 por 1» selecciona la primera opción ofrecida si sigue elegible. Ago conserva las demás líneas, presenta el subtotal y muestra el total con envío cuando puede cotizarlo, y exige confirmación del carrito antes de crear el pedido.

Cuando la verificación puntual identifica un precio remoto distinto y la oferta conserva stock suficiente, Integration Core actualiza el precio con comprobaciones de concurrencia. Ago relee la selección y solicita confirmación explícita. Las discrepancias de inventario siguen en revisión humana y la consulta conserva el checkpoint de sincronización.
