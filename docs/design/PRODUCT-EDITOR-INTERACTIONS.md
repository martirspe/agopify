# Interacciones del editor de productos

| Componente | Acción y evidencia en Shopify | Agopify antes del cambio | Corrección y verificación inicial |
| --- | --- | --- | --- |
| Estado, lateral | Apertura verificada. El menú presenta estados con explicación. | Selector compartido con descripción por opción. | Conservar estados propios. Equivalencia parcial. |
| Publicación, lateral | Apertura y Cancelar verificados. Diálogo con selección por canal y acción final deshabilitada al entrar. | Diálogo con borrador local y confirmación condicionada a cambios. | Incorporar cierre visible y selección global para los canales disponibles. Persistencia de Shopify sin verificar. |
| Categoría, información | Apertura verificada. Aparece un buscador. | Panel compartido con búsqueda y navegación por jerarquía. | Conservar taxonomía propia. Equivalencia parcial. |
| Colecciones y etiquetas, lateral | Apertura verificada. Cada activador muestra un campo de búsqueda. | Campos abiertos para crear valores, con chips para retirar. | Unificar los dos selectores con búsqueda, valores del catálogo y creación explícita. |
| Precio e inventario | Apertura directa de Precio de comparación y SKU verificada. Se revelan campos adicionales. | Precio adicional desplegable. SKU visible. Reglas propias para existencias. | Conservar el inventario propio. Precio unitario, códigos de barras y venta sin existencias requieren revisión de dominio. |
| Variantes | El botón de alta abre un buscador enfocado. | Editor de ejes y valores con agrupación, búsqueda e imágenes. | Mantener el editor real. Catálogo de opciones sugeridas sin verificar. |
| SEO | Editar muestra título, descripción y URL. | Editor desplegable con vista previa y los tres campos. | Conservar. Equivalencia parcial. |
| Multimedia y descripción | Se abrió el diálogo de archivos existentes y el menú de formato. | Carga de imágenes, asignación de portada y editor con asistente Ago. | El diálogo reutiliza fotos del catálogo y las agrega al borrador. El inspector permite editar la portada. Video y 3D siguen fuera del contrato. |
| Envío y metacampos | Controles visibles en el árbol de accesibilidad. Estados dinámicos sin verificar. | Peso, dimensiones, atributos y metacampos propios. | Conservar. Paquetes, origen, código arancelario y plantillas requieren revisar contratos. |
| Guardado | Resultado de guardar/publicar deliberadamente sin verificar. | Barra de cambios pendientes y guardado existente. | Conservar. |

## Resultado de esta iteración

- La composición del editor responde al ancho disponible del formulario. En escritorio usa dos columnas con proporción aproximada de 2:1; en móvil, una sola. La portada ocupa dos filas y dos columnas de la galería, y el estado aparece junto al título en edición. Las opciones de precio abren un panel compartido y enfocan el campo elegido. Al agregar una opción de variante, el foco pasa a su nombre.

- En la consola local se verificaron la búsqueda sin resultados, la selección conservada al filtrar, la incorporación al borrador, el inspector de la portada y la restauración de foco con Escape. También se revisó el diálogo en viewport móvil y tema oscuro. La prueba de navegador terminó sin guardar ni publicar productos.

- Colecciones y etiquetas comparten el panel de selección del editor. Los resultados provienen del catálogo cargado y de los valores del producto. En Shopify el buscador de colecciones muestra una acción de creación que abre un diálogo independiente. En Agopify la creación agrega el nombre al borrador del producto y conserva el contrato actual de colecciones.
- Shopify ocultó la cantidad al desactivar el seguimiento de inventario. Al desmarcar producto físico ocultó los controles de envío. Ambas acciones se verificaron directamente y se deshicieron con Descartar. Agopify controla el envío mediante el tipo de producto y mantiene el contrato de existencias limitadas o ilimitadas.
- En la consola, las pruebas de catálogo verifican filtrado sin tildes, selección local, foco inicial, navegación con flechas, cierre con Escape, restauración del foco y aplicación de la selección de canales. La apertura nativa de popovers y diálogos depende del navegador. Quedan pendientes las comparaciones visuales, dispositivos táctiles, tema oscuro y la verificación de guardado real en una instancia aislada.
- No se guardaron productos ni colecciones en Shopify. Los resultados de publicar y editar un producto existente permanecen sin verificar en Shopify.
- Multimedia adopta una altura mínima de 28 px para las acciones con puntero fino desde 768 px, a partir de la medición de referencia registrada. La consola conserva los objetivos táctiles y los formatos de imagen admitidos. La comprobación visual de este ajuste queda pendiente por falta de acceso al navegador integrado.
- Precio distingue el importe principal de la fila de accesos y de los detalles expandibles. Conserva los campos reales de comparación, impuesto y costo, con la moneda dentro de los importes. La captura de referencia también muestra precio por unidad de medida, sin equivalente en el contrato actual. La comparación visual en navegador queda pendiente.
