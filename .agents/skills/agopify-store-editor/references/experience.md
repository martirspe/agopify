# Experiencia objetivo: editar una tienda con intención

Leer para diseñar una capacidad nueva o una evolución amplia. Esto describe el **objetivo**, no funcionalidades ya entregadas. Confirmar el estado real en código antes de planificar.

## El recorrido de un bloque

La unidad de trabajo es el bloque visible en la tienda, no un formulario aislado. Clic o teclado selecciona el bloque, muestra su nombre y ofrece acciones según su schema: **Editar texto**, **Cambiar imagen**, **Diseñar con IA**, **Ajustar composición**, **Ocultar**. El control contextual debe ser sobrio, estable al mover el cursor y no tapar contenido; Inspector conserva los controles precisos. Selección en Structure, preview e Inspector permanece sincronizada, incluso si el bloque está en otra página.

### Texto

- Editar directamente cuando el campo sea breve y seguro; para texto largo, opciones, enlaces o contenido complejo, enfocar el campo del Inspector. Preservar semántica, límites y valor por defecto (`missing` ≠ `''`).
- Asistencia contextual con tareas claras: escribir desde datos reales, acortar, aclarar, variar tono, mejorar CTA, corregir y adaptar a una sección. Mostrar variantes legibles; conservar el original y señalar diferencias antes de aplicar.
- Usar contexto del bloque, campos vecinos, voz de marca y catálogo. Evitar frases genéricas, urgencia fabricada, repeticiones entre bloques y cambios de tono inesperados. Un cambio de página debe exhibir cada campo afectado.
- Dar control de longitud y tono con opciones acotadas; no convertir cada bloque en un editor de prompts. Permitir revertir en un paso y seguir editando manualmente el resultado.

### Imágenes y medios

- En un campo de imagen, ofrecer **usar media existente**, **subir** y **generar**. Si se propone edición de una imagen existente, la referencia debe ser el asset autorizado y la operación explícita: recortar/encuadrar, cambiar fondo, extender formato, retirar un elemento o producir variaciones. Distinguir generación nueva de edición real; no etiquetar un prompt de texto sin referencia como “editar imagen”.
- Mostrar variantes dentro del bloque real, en desktop y móvil, antes de aplicar. Exponer proporción, zona focal y recorte cuando el contrato del tema lo soporte. Mantener el original hasta aplicar; almacenar la variante mediante el pipeline de medios, nunca mediante URL externa arbitraria.
- Proteger la identidad del producto: no alterar marca, forma, color o características comerciales de una foto de producto sin un flujo explícito. Para fondos y escenas, preferir imágenes de estilo coherente con la familia de tema. Evitar texto incrustado salvo solicitud y capacidad verificable.
- Pedir o sugerir texto alternativo útil y editable; los elementos decorativos pueden tener alt vacío. Respetar dimensiones, formatos, permisos, cuotas y licencias de media. No borrar el original al reemplazarlo en un borrador.

### Estructura y presentación

- Agregar, duplicar, ocultar y reordenar solo tipos permitidos por el tema y `MAX_BLOCKS`. Una sugerencia de IA explica qué problema resuelve cada bloque y qué datos necesita. No insertar bloques vacíos que parezcan terminados.
- Ofrecer recetas de composición con secciones compatibles y contenido editable, no plantillas monolíticas generadas. Comparar el estado antes/después, incluyendo impacto en jerarquía y lectura móvil.
- Ajustes visuales son decisiones acotadas del tema (por ejemplo, alineación, densidad o variante cuando existan en schema). Mantener contenido, layout y presentación como cambios distinguibles para deshacer y revisar.

## IA integrada, no decorativa

La entrada de lenguaje natural traduce “haz este hero más claro” a una acción sobre la selección actual. Si la intención o el alcance son ambiguos, muestra el bloque y los campos que afectará antes de generar. El asistente puede sugerir el siguiente cambio de mayor impacto, pero el comercio decide si ejecutarlo. Las acciones rápidas y el chat llaman al mismo pipeline de patches; ninguna ruta escribe directamente sobre DOM o tienda publicada.

Para una creación amplia, partir de un **brief revisable**: objetivo de la tienda, público, propuesta de valor, voz, productos destacados, referencias visuales permitidas y restricciones. El sistema propone una dirección editorial y visual por secciones, indica qué datos faltan y genera un primer borrador consistente con el tema. El comercio puede ajustar una sección sin regenerar toda la página. Las sugerencias posteriores respetan las decisiones aceptadas y explican cuándo las contradicen.

Una propuesta incluye: intención interpretada, alcance, datos usados, campos/medios/layout afectados, vista previa, razones breves y acciones **Aplicar**, **Ajustar/Regenerar** o **Descartar**. Para cambios amplios, permitir revisar por bloque o grupo coherente. Los mensajes de error, cuota o conexión preservan borrador y original. No presentar puntuaciones de conversión o SEO inventadas.

## Sensación de producto premium

- Vista previa dominante con el mismo renderer que la tienda pública; desktop/móvil cambian viewport sin alterar el contenido. Selección y controles llegan rápido y no causan saltos de layout.
- Jerarquía tranquila, tipografía cuidada, acciones al alcance, estados comprensibles y microinteracciones funcionales. Evitar gradientes, glassmorphism, brillo y exceso de botones “IA” (`UX-UI-MASTER-SYSTEM` §54).
- El comercio siempre sabe qué está **sin guardar**, **guardado en borrador**, **pendiente de publicar**, **publicado** o **falló**. Historial, restauración y descarte explican su alcance antes de perder trabajo.
- El primer uso puede guiar desde catálogo/identidad hasta un primer borrador por secciones; no debe bloquear a quien llega para cambiar una sola frase o imagen.
- Operable con teclado, lector de pantalla y pantallas pequeñas; los paneles no bloquean el preview ni generan dos áreas de scroll confusas.

## Ejemplo de aceptación de un corte vertical

En un hero compatible: seleccionar la imagen → ver media actual y acciones → generar dos propuestas con contexto de marca o editar la imagen seleccionada si existe capacidad real → comparar en el hero de la tienda y viewport móvil → aplicar una al borrador con alt y recorte revisables → deshacer → recuperar el borrador tras recarga → publicar → comprobar resultado en host público. Cubrir error de generación, cuota, permiso, asset inválido y cierre del panel sin pérdida del original.
