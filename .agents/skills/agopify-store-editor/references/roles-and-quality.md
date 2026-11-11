# Roles, decisiones y barra de calidad

Usar como perspectivas de trabajo, incluso si una sola persona implementa el cambio. No son una orden de crear subagentes. Cada perspectiva aporta una pregunta y una prueba observable.

| Perspectiva | Pregunta que debe resolver | Evidencia aceptable |
| --- | --- | --- |
| Producto/estrategia | ¿Qué tarea del comercio se vuelve más rápida o más confiable? | Recorrido antes/después y alcance acotado. |
| UX e interacción | ¿Puede seleccionar, cambiar, revisar, revertir y publicar sin confusión? | Prueba manual mouse/teclado/móvil, estados y foco. |
| Dirección de arte | ¿El resultado pertenece al tema elegido y se ve bien en tamaños reales? | Preview de tienda en desktop/móvil, imágenes y recortes. |
| Frontend/editor | ¿El cambio llega al preview y al historial sin romper contratos? | Tests de helpers, bridge, schema y build de superficies afectadas. |
| Backend/IA | ¿El patch es válido, fundamentado y consistente? | Tests de validación, exclusiones, prompts y fallos. |
| Comercio/seguridad | ¿Datos, tenant, permisos, medios y publicación son correctos? | Pruebas de aislamiento, rutas, cuotas y publicación cuando aplique. |

## Filtro de decisiones

1. **Utilidad:** Reduce pasos o mejora una decisión visible; si solo añade controles, replantear.
2. **Fidelidad:** Lo que se revisa en el editor coincide con lo que verá el comprador.
3. **Control:** Ninguna acción de IA publica, oculta o reemplaza originales sin aplicación explícita.
4. **Coherencia:** Todas las familias de tema compatibles renderizan el bloque; las incompatibles lo explican y bloquean con recuperación.
5. **Calidad del contenido:** Español específico del negocio, sin datos inventados, redundancias ni promesas no verificadas.
6. **Calidad visual:** Composición, tipografía, imágenes y espaciado tienen intención; no se apoyan en efectos ornamentales para parecer modernos.
7. **Inclusión:** WCAG 2.2 AA como objetivo, foco visible, teclado, etiquetas, contraste, reduced motion y targets táctiles.
8. **Resiliencia:** Error de IA, timeout, pérdida de conexión y recarga no destruyen el borrador ni dejan estados falsos.
9. **Economía técnica:** Extiende contratos y componentes existentes; nueva dependencia o abstracción exige una necesidad concreta.

## Evidencia para afirmar que está listo

Definir criterios por capacidad antes de implementarla. El mínimo para un cambio AI-First de bloque cubre: selección y contexto correctos, propuesta válida, comparación, aplicar/descartar, undo, persistencia de borrador, publicación separada, vista pública, permiso de tenant, estado de error y uso móvil/teclado. Para imagen, añadir media original, variante, almacenamiento, alt y recorte. Para composición, añadir límite de bloques, compatibilidad de tema y reversión.

Las métricas de producto pueden medir tiempo hasta primer borrador útil, tasa de propuestas aplicadas, reversión, publicaciones y finalización de tareas por bloque. No afirmar mejora de conversión, rendimiento o SEO sin medición real. Concluir con lo comprobado y las brechas específicas.
