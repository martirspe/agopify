# Editor de productos de Agopify

Especificación de diseño e interacción para el alta y la edición manual desde Productos. Los requisitos de implementación están en las secciones 3–7. Las observaciones de Shopify corresponden al formulario de alta inspeccionado el 4 de diciembre de 2026. Los nombres y datos particulares de la tienda se omiten.

## 1. Shopify Admin · evidencia directa

### Geometría y densidad

Mediciones en píxeles CSS por rectángulos renderizados y estilos computados. Se midió la caja exterior del control cuando difiere del elemento editable. Los cambios de ancho se hicieron en el navegador integrado. Las coordenadas verticales variaban con el scroll y las expansiones.

| Muestra | Medición y distribución |
| --- | --- |
| 1075 × 893 | Columna principal de 603 px. La tarjeta comienza en x=92 y su contenido en x=108. El selector lateral comienza en x=743 y mide 280 px. El título de página empieza en x=92, y=64 antes del desplazamiento. La pila principal medía 1905 px en la toma inicial. |
| 1308 × 893 | Tarjeta inicial 760 × 588 px, padding 16 px y área interior 728 px. Pila principal 760 × 1851 px, gap 16 px. Área exterior medida 1228 px de ancho. |
| 1440 × 900 | Columna principal 760 px, lateral 312 px según el selector de 280 px más 16 px por lado. Separación resultante 32 px entre superficies. Reparto aproximado 71/29 excluyendo el gap. |
| 1024 × 768 | Principal 552 px. Lateral de 312 px calculado del mismo modo. Gap resultante 32 px y reparto aproximado 64/36. |
| 768 × 1024 | Una columna de 624 px. Estado, publicación y organización caen debajo de los bloques principales. |
| 390 × 844 | Una columna de 315 px en los controles de estado. Campo de título editable 259 px, selector Estado 315 × 52 px. La altura del selector de escritorio era 32 px. El umbral exacto entre una y dos columnas queda sin medir. |
| Tipografía | ShopifyInter computada. H1 26/32 px y peso 500. Algunos títulos visibles de sección 15/22 y 500. Envío y encabezados accesibles de otras secciones 13/20 y 500. Campos y texto base 13/20 y 400. Botón de subida 12/16 y 500. |
| Campos y acciones | Título exterior 571 × 30 px a 1075. Área editable 547 × 20 px. Etiqueta separada 6 px, padding horizontal 12 px. Toolbar: Color 40 × 24 px, separación medida 4 px entre controles del grupo. Subir nuevo 91,2 × 28 px, padding 6 × 12 px. Gestionar publicación 28 × 28 px. Iframe de descripción 571 × 150 px a 1075. |
| Forma y contorno | Campo de título y selector Estado radio 12 px, borde CSS 0 px y contorno visible por sombra de 1 px al 13 % negro. Dos sombras adicionales negras al 4 %, desplazamientos verticales de 2 y 3 px, difuminados de 3 y 4 px. Subir nuevo y Color usan radio de cápsula. La caja interior medida de información de producto tenía radio 0 y sombra ninguna. El radio de su superficie exterior queda sin confirmar. |
| Jerarquía de acciones | Encabezado con retorno a Productos. Acciones secundarias junto a su sección. La barra global de cambios pendientes mostró Descartar y Guardar tras editar. Descartar volvió a la lista. |

### Inventario de interacciones del formulario

Cada resultado describe la respuesta visible después de activar el control. «Parcial» identifica una rama con evidencia incompleta.

| Control | Resultado observado |
| --- | --- |
| Formato de descripción | Menú con párrafo, seis niveles de encabezado y cita. |
| Color | Panel con pestañas texto/fondo, valor hexadecimal, muestras y dos controles de ajuste de color. Se inspeccionó la pestaña inicial. |
| Alineación | Izquierda, centro y derecha. |
| Controles adicionales | Enlace deshabilitado sin selección, imagen, video, tabla, dos listas, dos sangrías y borrar formato. Tabla abrió comandos de filas y columnas deshabilitados fuera de una tabla. Imagen abrió selector con Cancelar y Listo inicialmente deshabilitado. Video abrió diálogo para fragmento de incrustación. |
| Generar texto | Campo enfocado para instrucciones y Generar deshabilitado mientras está vacío. Se cerró sin enviar instrucciones. |
| Multimedia | Seleccionar existente abrió diálogo con búsqueda, cuadrícula de archivos y Listo deshabilitado sin selección. Tamaño del archivo abrió filtro mínimo/máximo en MB con Borrar deshabilitado al inicio. Parcial: se inspeccionó la zona de carga y su activador. El selector de archivos del sistema y la carga quedaron fuera de la prueba. |
| Categoría | Buscador y cuadrícula de categorías superiores. Parcial: se inspeccionó la lista raíz. |
| Precio | Precio de comparación abrió en línea el grupo compartido de comparación, unitario, impuestos y costo, con foco en comparación. Los otros activadores resumidos dejan de estar presentes al expandir el grupo. Se verificó el grupo compartido, sin aislar cada destino de foco desde el estado cerrado. |
| Precio unitario | Panel con cantidad total, unidad de referencia, Borrar, Cancelar y Listo deshabilitado al inicio. Se abrieron ambos selectores. El primero ofreció masa, volumen, longitud, superficie y artículo. Con gramos seleccionado, referencia ofreció mg, g y kg. |
| Inventario | Desactivar seguimiento retiró la cantidad. SKU expandió los detalles compartidos con código de barras y venta sin existencias. El control de códigos abrió un panel con filas y selector de tipo. Se abrió el tipo y mostró Personalizado, GTIN, UPC, EAN, ISBN, ASIN y NS-PID. |
| Envío | Desmarcar Producto físico ocultó los controles de envío. Paquete abrió lista con predeterminado, paquete guardado, alta y enlace de gestión. El alta abrió diálogo con Caja, Sobre, Embalaje blando, tres medidas, unidad, peso vacío, nombre y opción de predeterminado. Se canceló. |
| Unidades y aduanas | Se accionaron las unidades nativas. El árbol mostró cm/in y lb/oz/kg/g. País de origen reveló el selector nativo con lista de países. El campo de código SA se abrió como combobox. Parcial: sin consulta de resultados SA, selección de país ni comprobación visual del menú nativo. |
| Variantes | El activador abrió un buscador enfocado y acción para crear opción personalizada. Esta abrió nombre con combobox, primer valor, Eliminar, Listo y Agregar otra opción. El combobox de nombre se abrió. Al salir del nombre vacío apareció su error obligatorio. |
| Metacampos | La sugerencia abrió detalle con descripción, tipo y acciones de agregar o retirar. Agregar definición abrió un diálogo tras carga. El selector de tipo abrió búsqueda con familias y opciones recomendadas. Se cerró sin guardar definición. |
| SEO | Editar abrió en línea título para buscadores, metadescripción e identificador URL con prefijo y vista previa. Se observaron contadores 0/70 y 0/160. |
| Estado | Menú con Activo, Borrador y No listado, cada uno con explicación. Activo aparecía seleccionado inicialmente. Enter abrió desde el botón. Escape se probó y después el foco estaba en Estado. |
| Publicación | Gestionar abrió diálogo con búsqueda, canales disponibles y Listo deshabilitado al entrar. Todos los canales también se accionó y mostró transición de carga. Se comprobó Cancelar desde el diálogo de gestión. |
| Organización | Tipo, Proveedor, Colecciones y Etiquetas se abrieron por separado. Todos mostraron búsqueda. Proveedor tenía opción existente. Colecciones mostró resultado y acción de alta, cuya rama de creación quedó sin abrir en esta sesión. |
| Plantilla | Menú con un único valor predeterminado seleccionado. |

Se recorrió la página hasta SEO y Plantilla. Desde Título, Tab llevó a Generar texto y Shift+Tab al enlace previo. Escape se usó para cerrar capas temporales. El recorrido no establece una auditoría exhaustiva de foco, tiempos de animación, cierre exterior o contención de todos los diálogos. Quedan sin comprobar controles globales de cuenta, alertas, navegación y Sidekick fuera del formulario, así como ramas de segundo nivel entre ellas color de fondo, creación de colección y unidades del alta de embalaje. La prueba terminó con el formulario nuevo limpio. Las acciones definitivas de guardar, publicar y crear recursos persistentes quedaron sin ejecutar.

## 2. Consulta de Polaris

La documentación pública de App Home v2.0 presenta Page y Section para jerarquía, Grid y Query Container para distribución, y campos específicos para cantidades, dinero, búsqueda y carga. Su clasificación distingue un menú de acciones, un selector de valores, un popover anclado y un modal que bloquea el fondo. Agopify adopta estas responsabilidades como patrones de interacción y las implementa con Angular y su propio sistema. La documentación pública describe App Home y las medidas de la sección 1 proceden del Admin renderizado. [Índice de componentes de Polaris](https://shopify.dev/docs/api/app-home/latest/web-components) · [Query container](https://shopify.dev/docs/api/app-home/latest/web-components/layout-and-structure/query-container) · [Modal](https://shopify.dev/docs/api/app-home/latest/web-components/overlays/modal) · [Popover](https://shopify.dev/docs/api/app-home/latest/web-components/overlays/popover)

## 3. Agopify · composición y jerarquía propuestas

Entrada desde Productos de la consola. Reutilizar el editor de `ProductsPage`, sus servicios de catálogo y la navegación del shell. El equipo puede aplicar la composición en ese editor sin crear una ruta paralela. Mantener un único formulario para alta y edición. El resumen de visibilidad del encabezado muestra el estado del borrador mediante texto y el indicador compartido, incluso cuando cambia la distribución.

| Región y orden DOM | Contenido y acciones |
| --- | --- |
| Encabezado de ancho completo | Enlace «Productos», H1 «Nuevo producto» o «Editar producto» y resumen del estado. En móvil el resumen baja debajo del título. |
| Principal 1 · Identidad | Nombre requerido, categoría, descripción breve para ventas por chat cuando esté disponible en el contrato y descripción del producto. Toolbar compartida del editor, área editable con mínimo de 144 px. |
| Principal 2 · Fotos | Biblioteca y carga al inicio de la sección. Portada como primera miniatura, fotos restantes y acciones en inspector. Mostrar el límite real del catálogo y errores por archivo. |
| Principal 3 · Precio y existencias | Precio en moneda del catálogo, tipo de existencias y cantidad cuando aplica. SKU si corresponde al modo de producto. «Detalles de precio» contiene únicamente los campos secundarios vigentes. Mostrar comparación y costo por su etiqueta, separados del precio de venta. |
| Principal 4 · Variantes | Opciones y valores, combinaciones y acciones por variante. Mostrar el estado vacío con «Agregar opción». Con combinaciones, conservar búsqueda, agrupación, precio heredado, disponibilidad, fotos y paginación del editor existente. |
| Principal 5 · Entrega | Tipo de producto. Para físico, peso y dimensiones según el contrato y las unidades vigentes. Ocultar la logística física para otros tipos. |
| Principal 6 · Atributos y buscadores | Atributos de la categoría y metacampos disponibles mediante disclosures. Vista previa SEO y «Editar SEO» con título, descripción y URL. Mostrar límites 70/160/64 según campo. El cambio de nombre actualiza el identificador automático hasta que se edite explícitamente, sujeto al contrato de edición existente. |
| Lateral · Disponibilidad y organización | Panel «Disponibilidad» con selector de estado, resumen de canales y «Gestionar canales». Panel «Organización» con Tipo, Proveedor, Marca, Línea, Colecciones y Etiquetas según el catálogo. Alinear ambos paneles arriba. En una columna se colocan después de la región principal. |
| Acciones | Una barra compartida `ds-save-bar` con «Descartar cambios» y «Guardar producto». Derecha en escritorio. En móvil ocupa el ancho disponible por encima del dock. En formularios limpios su estado sigue el contrato compartido. |

Conservar estados disponibles del catálogo, existencias limitadas/ilimitadas, canales habilitados y derechos del comerciante. Los siguientes patrones de referencia quedan sin control específico hasta que exista contrato Agopify aplicable: comercio por unidad de medida, múltiples identificadores de barras, venta bajo cero, país de origen, código arancelario, alta de embalajes desde el producto, plantillas individuales, mercados, video y 3D. Las fotos del catálogo y los campos ya implementados se mantienen sobre sus flujos reales.

## 4. Geometría y tokens propuestos

Medidas a 100 % con raíz de 16 px. Usar rem a partir de los tokens para soportar preferencias de tamaño de texto. El sistema de tokens y el tema efectivo de la consola determinan colores de superficies, texto, acciones, error y foco.

| Decisión | Requisito |
| --- | --- |
| Marco | Ancho máximo del formulario 1200 px, centrado en el área disponible del shell. Gutter 24 px a partir de 1024 px de área, 16 px por debajo. Separación de cabecera a contenido 24 px. |
| Distribución | Consultar ancho interior útil del formulario. Desde 880 px, principal flexible y lateral fijo de 288 px con gap 24 px. A 1200 px, 888/288 px, equivalente a 75,5/24,5 % excluyendo gap. A 880 px, 568/288 px. Debajo de 880 px, una columna. La apertura de Ago puede cambiar el modo aunque el viewport permanezca igual. |
| Pila de tarjetas | Gap 24 px, padding interior 24 px. Reducir ambos a 16 px por debajo de 600 px de ancho útil. Entre campos 16 px y entre etiqueta y control 4 px. Entre control y ayuda o error 4 px. Mapeo a `--ds-space-6`, `--ds-space-4` y `--ds-space-1`. |
| Estructura de campo | Dos campos por fila si el espacio interior es ≥480 px, con gap 12 px. Peso y dimensiones usan hasta tres controles por fila desde 600 px de ancho interior. Por debajo de 480 px cada campo ocupa una fila. Textos largos envuelven y la altura crece con el contenido. |
| Tipografía | Usar `--ds-font-console` vigente, Inter. Título con `--ds-console-detail-title-size` (20–24 px) y peso 600, línea 32 px. Encabezado de tarjeta 15/22, 600. Texto, etiquetas y campos 13/20 con pesos 400 y 450 para etiquetas. Ayuda 12/16. Los inputs táctiles usan el token de 16 px. Usar utilidades tipográficas compartidas y sus variantes semánticas. |
| Alturas y áreas | Campo y acción secundaria 36 px en escritorio vía `--ds-console-control-height`. Controles accionables y filas de selector de al menos 44 px en contexto táctil. Primario 44 px mediante `--ds-action-control-height`. Padding horizontal de campo 12 px. Iconos 16 px centrados. Área activa de icono 36 × 36 px escritorio y 44 × 44 px táctil. |
| Superficies | Tarjeta con borde 1 px `--ds-border-width`, radio 16 px `--ds-radius-lg` y sin sombra. Campo con radio 8 px `--ds-radius-sm` y borde semántico de entrada. Menú radio 12 px `--ds-radius-md`, sombra `--ds-shadow-dropdown`. Diálogo radio 16 px en escritorio, sombra `--ds-shadow-lg`. Cierre circular del sistema. |
| Fotos | Sin fotos, zona de carga con altura mínima 128 px, borde discontinuo de 1 px y botones visibles. Con fotos, cuadrícula de cuatro columnas iguales desde 600 px de ancho interior y dos debajo, gap 12 px. Portada ocupa dos columnas solo desde 600 px. Miniaturas cuadradas, recorte centrado y etiqueta de portada. |
| Overlays | Panel de búsqueda del ancho del activador, con mínimo 240 px si cabe y máximo 360 px, margen al borde del viewport ≥12 px. Separación respecto al activador 4 px. Máximo alto de lista 280 px y desplazamiento interno. Modal de 512 px máximo, margen mínimo 16 px y cuerpo desplazable si sobrepasa el alto disponible. A ≤480 px de viewport, ocupar el ancho menos 32 px. Cabecera y acciones permanecen visibles. |
| Acciones fijas | Consumir offset de shell/dock y safe area del sistema. Añadir al área desplazable una reserva igual a la altura efectiva de la barra y su offset más 16 px. La barra y el dock nunca se solapan. Los dos botones pueden envolver y mantienen su orden. |

Jerarquía de capas del sistema, de abajo arriba: contenido, barra de guardado, popover, fondo modal, diálogo y feedback del diálogo. Usar la superficie elevada por tema. Mantener contraste mínimo 4,5:1 en texto normal y 3:1 en límites de controles y foco frente a colores adyacentes.

## 5. Componentes y contrato de interacción

| Composición | Contrato |
| --- | --- |
| Página y secciones | Marco y encabezado compartidos donde corresponda. `ds-form-section` para grupos principales, `ds-disclosure` para detalles, `console-field` para entradas y `ds-checkbox` para booleanos. Labels visibles, relación ID/for o nombre de grupo, y ayuda/error ligados mediante `aria-describedby`. |
| Selector simple | `ds-select` con valor nativo para enumeraciones breves. Para opciones con descripción, reutilizar el patrón de selector compartido que admite texto secundario. Mostrar valor seleccionado e indicador textual o iconográfico. |
| Categoría | Panel de búsqueda anclado. Buscar sin distinguir mayúsculas ni tildes, mostrar ruta de categoría al buscar y permitir volver un nivel desde la navegación jerárquica. Aplicar una selección y cerrar. Avisar si cambiarla afecta atributos y conservar valores compatibles. |
| Colecciones y etiquetas | `ds-menu` en modo panel, una búsqueda por activador y selección representada mediante chips con «Quitar {valor}». Mantener selección al filtrar. Para valores válidos sin coincidencia, «Agregar “{valor}”» al borrador según el contrato actual. Rechazar duplicados normalizados y mostrar «Sin coincidencias» cuando corresponda. |
| Canales | Abrir diálogo con copia temporal de selección. Mostrar filas elegibles con checkbox y selector global indeterminado cuando hay selección parcial. «Aplicar» habilitado solo con diferencia válida. Cancelar, cierre y Escape descartan esa copia. Aplicar actualiza resumen y borrador. Persistir a través del flujo de guardado vigente. |
| Biblioteca e inspector | Diálogo existente de selección de fotos, búsqueda y selección que sobrevive al filtro. «Agregar fotos» refleja selección elegible, descarta duplicados y respeta cupo. Inspector permite seleccionar portada o quitar foto del borrador. Proveer botones de reordenamiento si se admite arrastre. |
| Descripción y Ago | Editor compartido `ds-rich-editor` y renderizador `ds-rich-text` donde corresponda. Formato compatible con el serializador del catálogo. Toolbar con estado pulsado y etiquetas accesibles. Ago abre contexto de edición con aceptación explícita de la sugerencia cuando esa integración está habilitada. Preservar selección de texto al abrir herramienta contextual. |
| Inventario, entrega y variantes | Ocultar cantidad en modo ilimitado y logística al cambiar a un tipo sin envío. Mantener valores temporales al alternar y enviar solo los aplicables según el serializador. Al agregar opción, enfocar el nombre. Al confirmar valores, regenerar combinaciones conservando datos de coincidencias y avisar antes de retirar combinaciones editadas. Usar las reglas de disponibilidad y límites actuales. |
| SEO | La acción abre el formulario en línea y enfoca el título. Al cerrar vuelve el foco a «Editar SEO». Usar contadores visibles. La ruta y la vista previa se derivan del borrador normalizado con fallback de título y descripción del producto. |
| Guardado | `ds-save-bar` enlazada al mismo formulario. Validar con las reglas actuales, asociar errores con los controles, expandir el primer grupo inválido y enfocar su campo. Durante envío bloquear duplicados y anunciar «Guardando…». En error preservar el borrador y devolver el control al usuario. En éxito anunciar «Producto guardado» y actualizar el estado base con la respuesta. |

El estado de dominio pertenece a la página y a sus servicios. Separar modelo inicial, borrador, selección temporal de cada diálogo y estado de envío. Resolver permisos y disponibilidad al cargar. Los componentes visuales reciben valores tipados y emiten intención. La API sigue siendo la autoridad sobre permisos, validación, disponibilidad y moneda. Convertir importes con precisión de centavos enteros. Los fallos de red y datos vacíos se distinguen en carga, servicio de búsqueda, biblioteca y catálogos de opciones.

## 6. Accesibilidad, estados y microinteracciones

- El orden de Tab sigue el DOM. Enlace de retorno, principal, disponibilidad y organización, acciones. Mantener el orden al apilar. Usar scroll-margin suficiente para la cabecera y la barra fija. El indicador de foco tiene anillo de 2 px y separación de 2 px con el token de foco. La opción seleccionada tiene señal adicional al color.
- Botones y disclosures responden a Enter/Espacio. Los disclosures exponen `aria-expanded` y `aria-controls`. Para combobox con búsqueda usar foco en input y opción activa por teclado. Flechas recorren resultados, Enter elige y Escape cierra y devuelve el foco. Tab puede salir de popovers. Clic fuera cierra popovers sin aplicar una opción implícita.
- Modal con nombre accesible y fondo inerte. Enfocar búsqueda si es su acción inicial o el título enfocable si requiere lectura previa. Tab/Shift+Tab circulan dentro. Escape cierra primero la capa activa. Restaurar foco al activador o al control anterior si se retiró del DOM. Si hay edición temporal compleja, Esc sigue la misma regla que Cancelar.
- Hover, activo, seleccionado, error y disabled usan variantes compartidas. Deshabilitar nativamente acciones imposibles y mostrar motivo en texto próximo cuando sea necesario. En carga del formulario mantener la estructura con esqueletos y `aria-busy`. En error inicial mostrar «Volver a intentar». Para lista vacía ofrecer la acción contextual disponible.
- Transición propuesta de 120 ms para fondo/borde de controles y 160 ms para aparición por opacidad de paneles con curva ease-out. Foco, validación y borrado de mensajes no esperan animación. En movimiento reducido, duración 0 para ambas y scroll instantáneo. Evitar animar la altura del formulario cuando se muestran errores.
- Un error mantiene etiqueta, valor y mensaje específico. Al enviar, un resumen enlaza a campos inválidos si hay más de uno. Avisos de resultados y cambios de estado usan región viva cortés, sin anunciar cada tecla. Las acciones fallidas se anuncian con una única alerta. Evitar depender de hover para descubrir una acción.
- Salir con borrador modificado abre confirmación con «Seguir editando» y «Descartar cambios». En el alta un descarte confirmado vuelve al listado. En edición la acción explícita de descartar restablece los valores cargados y deja al usuario en el editor. Los cambios temporales de un modal cancelado no activan la barra.

## 7. Criterios de aceptación para implementación

| ID | Prueba y resultado esperado |
| --- | --- |
| A1 | Medir un ancho útil de 1200, 880 y 879 px. Verificar 888/288 y 568/288 px con gap 24 en los dos primeros casos, y una columna en el tercero. Abrir Ago y repetir el cambio de ancho sin recargar. |
| A2 | Ejecutar 1920 × 1080, 1440 × 900, 1366 × 768, 1280 × 800, 1024 × 768, 768 × 1024, 430 × 932, 390 × 844 y 360 × 800. Probar además reflujo a 320 px y zoom de 200 %. La página conserva lectura y acciones sin scroll horizontal. Una tabla ancha, si permanece como tabla, solo desplaza dentro de una región etiquetada. Guardar nunca cubre el último campo ni el dock. |
| A3 | En tema claro y oscuro medir input de 36 px en escritorio y objetivos táctiles de 44 px. Verificar contraste mediante valores computados y comprobar foco visible sobre cada superficie. Probar texto largo en español, imágenes faltantes y mensajes multilínea. |
| A4 | Solo con teclado, abrir cada selector, filtrar, navegar, seleccionar y salir. Abrir ambos diálogos, tabular en ambos sentidos, cerrar con Escape y confirmar restauración. Con lector de pantalla, verificar nombre, rol, valor, error y estado expandido. |
| A5 | Cambiar stock limitado a ilimitado y producto físico a otro tipo. Se retiran los campos dependientes, el foco permanece en el control de origen y el payload omite los datos inaplicables según el contrato. Volver al estado original recupera los valores temporales. |
| A6 | Cambiar canales, cancelar y reabrir. Debe aparecer la selección inicial. Cambiar de nuevo y aplicar. Deben cambiar el resumen y la barra sin una mutación de producto hasta Guardar. Probar selección global parcial y canal inelegible. |
| A7 | Crear opciones, editar una combinación y regenerar. La combinación que coincide conserva precio, SKU, stock y foto conforme al dominio. Buscar y paginar sin perder ediciones. Verificar la recuperación tras nombre vacío o duplicado. |
| A8 | Buscar fotos con cero resultados, seleccionar y volver a filtrar, aplicar, asignar portada y quitar. Simular error de carga y reintento. Verificar el límite de fotos, ausencia de duplicados y que Cancelar no incorpora la selección. |
| A9 | Abrir SEO, alcanzar los topes, editar el identificador y revisar actualización de la vista previa. Un identificador inválido se asocia a su campo. Guardar con campo inválido oculto abre su sección y lo enfoca. |
| A10 | Forzar error de red y respuesta inválida al guardar. Comprobar que el borrador permanece, que clic doble produce una única operación simultánea y que la respuesta exitosa limpia cambios pendientes. Verificar creación y edición reales solo en entorno de prueba aislado. |
| A11 | Probar rol sin permiso, carga inicial, lista vacía, pérdida de conexión y movimiento reducido. Comprobar mensajes distintos y recuperación por teclado. Revisar que solo se renderizan controles con una capacidad real de catálogo. |

Referencias internas de implementación: [Matriz del sistema de diseño](../design/DESIGN-SYSTEM.md), [Sistema UX/UI §75](../design/UX-UI-MASTER-SYSTEM.md#75-design-system-matrix--arquitectura-visual-obligatoria), [editor actual](../../apps/console/src/app/features/catalog/products.page.html), [tokens ejecutables](../../packages/design-tokens/tokens.scss) y [librería compartida](../../packages/ui/index.ts).
