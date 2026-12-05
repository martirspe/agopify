# Implementación UI/UX a partir de referencias

Aplica este protocolo cuando una tarea identifique una vista, componente o flujo de referencia mediante @, una pestaña, una captura o una URL. El entregable es una implementación funcional en Agopify acompañada de evidencia de verificación. Consulta la sección pertinente de la constitución del proyecto, las instrucciones locales y el [sistema de diseño](../design/DESIGN-SYSTEM.md). Para la consola, aplica también la sección 75 del [sistema UX/UI](../design/UX-UI-MASTER-SYSTEM.md).

## 1. Verificar el acceso

Abre la referencia indicada y confirma qué vista y estado puedes inspeccionar. Para una página en vivo, comprueba URL, título, autenticación y disponibilidad de capturas, desplazamiento, interacción, inspección del DOM, estilos computados y cambios de viewport. Continúa con las capacidades disponibles y documenta sus límites. Una captura permite estudiar el estado visible. Si la referencia es inaccesible o falta información indispensable para reproducir el flujo, solicita el acceso o material específico antes de modificar esa parte.

Limita la exploración de la referencia a operaciones de lectura y a interacciones temporales sin efectos persistentes. Detente antes de acciones que guarden, publiquen, eliminen, envíen, compren o modifiquen información real. Registra los pasos posteriores como pendientes de verificación. Prueba las operaciones completas en un entorno seguro de Agopify.

## 2. Inspeccionar la vista y sus flujos

- Recorre la página completa. Registra agrupaciones, jerarquía, densidad, alineación, columnas, espaciado, tipografía y comportamiento del scroll. Usa `getBoundingClientRect()` y `getComputedStyle()` donde estén disponibles y ayuden a explicar el patrón. Usa los tokens y dimensiones de Agopify al componer la vista.
- Abre los menús, selectores, filtros, popovers, modales, paneles y demás controles pertinentes. Comprueba anclaje, desbordamiento, scroll interno, selección, búsqueda, estados vacíos, cierre exterior, Escape y restauración de foco. En diálogos, comprueba el foco inicial, la contención del foco y el bloqueo del scroll de fondo.
- Recorre el flujo con ratón y teclado. Registra estado inicial, objetivo, acciones, respuestas, confirmación, cancelación y recuperación. Examina validaciones, campos condicionales, cambios sin guardar, carga y errores. Observa foco, hover, estados deshabilitados y preferencias de movimiento reducido.
- Comprueba cómo cambia el flujo en escritorio, tableta y móvil, y en los temas disponibles. Registra los estados y tamaños que observaste realmente.

En los controles relevantes, mide el activador y el panel abierto, el tamaño de las opciones, el espacio entre ambos y su posición cerca de los bordes. Revisa el reposicionamiento durante el scroll, la superposición, el foco inicial y el comportamiento con Tab, Shift+Tab, Enter, Espacio, Escape y flechas según el control. Registra las diferencias entre selección simple y múltiple, los estados sin resultados y la respuesta tras seleccionar. En formularios, comprueba la validación durante la entrada y al perder el foco, el formato de valores y la recuperación tras cancelar o fallar. Para transiciones que comuniquen cambios de estado, registra duración, retardo y curva cuando se puedan medir.

## 3. Auditar Agopify y aplicar los cambios

Ubica la ruta equivalente y revisa componentes, estilos, estado, formularios, permisos, servicios y contratos implicados. Mantén una matriz breve con la sección, el patrón observado, el estado actual, la brecha, el cambio y la evidencia. Marca cada observación como verificada directamente, parcialmente verificada, no verificable o no aplicable.

Registra en esa matriz el estado de implementación y el de verificación por separado. Empieza por la estructura, geometría y jerarquía, y continúa con los controles, estados y flujos. Ajusta el orden según las dependencias. Si la estructura HTML impide resolver una brecha, reconstruye el bloque afectado. Para diagnosticar conflictos CSS, identifica la declaración efectiva y revisa cascada, especificidad, orden de carga, variables, media queries y estilos heredados antes de corregirla.

Implementa los flujos e interacciones equivalentes con una interfaz visualmente distinguible y original de Agopify. La referencia orienta las tareas, la ergonomía y los comportamientos. La composición, tipografía, dimensiones, iconografía y copy se resuelven con la identidad y el sistema de diseño propios. Cuando exista autorización explícita para reproducir el diseño de la referencia, respeta el alcance concedido y las reglas de producto del repositorio.

Busca, reutiliza, compón y extiende los componentes compartidos antes de crear otros. Usa los tokens semánticos y las convenciones de Tailwind y estilos vigentes. Corrige conflictos en su origen, comprueba los consumidores de los componentes compartidos y retira código obsoleto cuando hayas verificado que carece de consumidores. Conserva las operaciones reales, los textos en español, el acceso contextual a Ago, la persistencia, los contratos de API, los permisos y el aislamiento por tenant. Registra las brechas funcionales que requieran ampliar el alcance.

## 4. Renderizar, comparar y verificar

Por cada bloque, observa, implementa, renderiza, comprueba y corrige. Compara estados equivalentes con contenido, viewport, tema, zoom y scroll comparables. Usa capturas y mediciones para comprobar jerarquía, legibilidad, alineación y consistencia de Agopify. Si hay automatización de regresión visual, utiliza la versión aprobada de Agopify como base para detectar desviaciones.

Iguala también la densidad de píxeles cuando se pueda. Captura las secciones relevantes y los estados abiertos o dinámicos. Usa Playwright o la automatización disponible para repetir las interacciones y corregir las discrepancias comprobadas. Usa comparación lado a lado, superposición o diferencias de imagen cuando aporten evidencia y sean apropiadas para el diseño.

Cuando exista autorización explícita para reproducir el diseño y las reglas de Agopify lo permitan, mide las desviaciones en estados equivalentes. Usa como objetivos hasta 2 px para posición estructural y ancho de contenedor, y hasta 1 px para altura de controles, padding, gap, interlineado, radio, tamaño de iconos y alineación. Comprueba coincidencia en tamaño tipográfico y grosor de borde. Registra la medición y las excepciones por accesibilidad, localización, identidad o necesidades funcionales.

- Repite en Agopify las interacciones relevantes. Comprueba navegación por teclado, validación, listas y overlays abiertos, acciones masivas cuando correspondan, cancelación, feedback y recuperación ante errores.
- Prueba escritorio, tableta y móvil. Usa como matriz objetivo 1920 × 1080, 1440 × 900, 1366 × 768, 1280 × 800, 1024 × 768, 768 × 1024, 430 × 932, 390 × 844 y 360 × 800 cuando el entorno lo permita. Comprueba reorganización de contenido, controles táctiles, acciones fijas, scroll y desbordamiento horizontal.
- Valida los temas claro y oscuro de Agopify. Si la referencia solo tiene un tema, adapta el otro con tokens semánticos y registra la adaptación. Revisa los criterios aplicables de WCAG 2.2 AA, incluido contraste, semántica, etiquetas, foco visible, orden de tabulación, áreas interactivas y movimiento reducido. Registra las correcciones de accesibilidad y qué comprobaciones pudieron hacerse con tecnología de asistencia.
- Ejecuta primero las pruebas relevantes más acotadas y compila cada aplicación afectada. Usa las pruebas de integración o de navegador disponibles cuando aporten evidencia al flujo. Revisa los errores de consola y distingue los problemas preexistentes de las regresiones introducidas.

## 5. Entrega y cierre

Informa qué referencia se inspeccionó, qué vista se implementó, qué componentes, estructura e interacciones cambiaron, qué conflictos de estilos o código obsoleto se resolvieron y qué archivos se tocaron. Incluye evidencia visual e interactiva donde esté disponible, resultados de pruebas, temas y resoluciones comprobados, diferencias justificadas y limitaciones pendientes. Conserva las evidencias según las convenciones del repositorio y excluye capturas con datos privados, credenciales, cookies o tokens.

El trabajo queda verificado cuando se ha observado el flujo de referencia accesible, se ha renderizado y recorrido el flujo equivalente en Agopify y se han documentado las comprobaciones técnicas, visuales, interactivas y responsive realizadas. Identifica cualquier criterio pendiente y su motivo.
