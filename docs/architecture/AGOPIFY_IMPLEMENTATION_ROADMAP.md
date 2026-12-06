# Roadmap de evolución

Orden derivado del riesgo de perder o duplicar acciones comerciales. Las fases se corresponden con §68 del [plan maestro](../../AGOPIFY_EVOLUTION_MASTER_PLAN.md). Esfuerzo relativo por incremento, sujeto a la evidencia de la [matriz](AGOPIFY_ARCHITECTURE_GAP_ANALYSIS.md).

| Prioridad y fase | Unidad vertical y dependencia | Impacto / riesgo / esfuerzo | Evidencia de salida |
|---|---|---|---|
| P0 · 0 | Gate HTTP de conversión recuperado con tiendas elegibles para publicación | Alto / bajo / pequeño | E2E aprobado. El token funciona en la tienda emisora y se rechaza en otra tienda pública. La suite verifica stock, precio, recomendaciones y revocación |
| P0 · 0 | Gate de publicación de temas recuperado con tiendas elegibles y selección vigente al importar muestras | Alto / bajo / pequeño | 11/11 E2E. Borrador separado de la publicación, restauración con datos comerciales preservados, programación y aislamiento de vistas previas |
| P0 · 0 | Contrato HTTP del asistente del editor verificado con el modo de reescritura vigente | Medio / bajo / pequeño | 9/9 E2E. La propuesta filtra bloques restringidos, registra un uso y deja el borrador y la publicación intactos |
| P0 · 0–1 | Filtrar el trabajo de tenants suspendidos antes de limitar la cola de turnos y mensajes | Alto / bajo / pequeño | Con una plaza, B recibe respuesta y A conserva su pendiente hasta reactivación |
| P0 · 1 | Hacer elegibles los hilos listos durante una ráfaga en otra conversación. Incremento aplicado después del filtro de suspensión | Alto / medio / pequeño | Con una plaza, se atiende al hilo listo en el primer ciclo y se conserva el lote del comprador que sigue escribiendo |
| P0 · 1 | Recorrer los candidatos del mismo ciclo si otro worker mantiene el lock de la conversación más antigua. Incremento aplicado | Alto / medio / medio | Con concurrencia uno, el primer hilo libre avanza en el primer ciclo y el segundo en el siguiente. Se cubren el lease Redis y el bloqueo PostgreSQL |
| P1 · 2 | Matriz de cuatro entradas documentada. Rechazo de respuestas con herramientas aplicado a consola y guía pública | Alto / medio / medio | Regresiones HTTP de ambos perfiles y cobertura comercial existente de comprador y playground |
| P1 · 3 | Propagar una corrección de memoria persistente a respuestas y resumen al reconstruir el contexto | Alto / medio / medio | La proyección del prompt conserva el último dato confirmado tras perder caché, sin depender del historial reciente |
| P1 · 4 | Revalidar una selección pendiente con el catálogo local sincronizado al confirmar | Alto / alto / medio | El gateway usa el precio vigente y detiene la compra si la variante se agota o el producto se retira |
| P1 · 4 | Frescura de catálogo externo al crear un pedido de Ago | Alto / alto / medio | Un checkpoint reciente habilita la comprobación local. Los datos vencidos o un conector en error requieren verificación adicional |
| P1 · 4 | Verificación puntual del checkout mediante Integration Core | Alto / alto / medio | Lectura autorizada del origen y relectura del catálogo local. Cobertura de recuperación, timeout, precio, stock, variante retirada y desconexión |
| P1 · 4 | Reconfirmar una selección pendiente tras un cambio de precio sincronizado | Alto / alto / medio | Conservar selección y cantidades. Pedir aceptación explícita del nuevo precio antes de crear el pedido |
| P1 · 4 | Recuperar el carrito con disponibilidad parcial | Alto / alto / medio | Mostrar las líneas disponibles y conservar el carrito hasta que el comprador autorice continuar solo con ellas |
| P1 · 4 | Sustituir una variante agotada dentro del carrito | Alto / alto / medio | Mostrar variantes elegibles del mismo producto, conservar las demás líneas y exigir confirmación de la selección actualizada |
| P1 · 4 | Resolver cantidades con stock insuficiente | Alto / alto / medio | Ofrecer las unidades disponibles y volver a consultar el stock al aceptar. Confirmar el carrito ajustado antes del pedido |
| P1 · 4 | Sustituir una línea con otro producto | Alto / alto / medio | Conservar el resto del carrito, revalidar la alternativa y pedir confirmación de la oferta actualizada |
| P1 · 4 | Reconciliar el precio detectado solo en el origen | Alto / alto / medio | Aplicar el precio verificado mediante Integration Core y exigir aceptación de la nueva oferta antes del cobro |
| P1 · 4 | Reconciliar stock remoto y reservas locales en la confirmación comercial de Ago | Alto / alto / medio | Limitar la oferta al saldo local y al stock de origen neto de reservas. Exigir aceptación y volver a verificar antes del pedido |
| P2 · 5 | Siguiente unidad de Ago Core. Señales y scoring explicable por tenant. Depende de identidad, deduplicación y eventos definidos | Alto / medio / grande | Reprocesar una señal mantiene score, fecha, explicación e historial coherentes |
| P2 · 6–7 | Seguimiento desde una señal persistida, con autorización, cancelación y ventana de canal | Alto / alto / grande | Compra, opt-out o intervención humana cancelan el trabajo antes del envío |
| P2 · 8 | Mostrar explicación y cronología en inbox y perfil con permisos del negocio | Medio / medio / medio | E2E operador con lectura restringida y estados vacíos accesibles |
| Transversal · 9 | Medir regresiones, coste y latencia desde la primera unidad. Ensayar restauración antes de producción | Alto / medio / continuo | Dataset versionado, denominadores, SLO medido y ensayo de recuperación |
