# Evolución del storefront

Inicio de la implementación según la [especificación maestra](MASTER_IMPLEMENTATION_SPEC.md). La [matriz del sistema de diseño](../design/DESIGN-SYSTEM.md) documenta los contratos visuales y la [guía de temas](../themes/THEMES.md) documenta los contratos del motor.

## Fase 0 · Auditoría inicial

Angular 22 renderiza por solicitud y resuelve el comercio por host. Tailwind 4.3 se integra con PostCSS, prefijo `tw:`, utilidades de origen explícito y tokens semánticos mediante `@theme inline`. Las hojas de presentación de Selecta, Impulso y Rosaline se cargan por renderer. El código común usa `--store-*` de `packages/design-tokens/storefront.scss`. Los shells aplican la configuración validada de cada comercio. Los datos y el estado de catálogo, PDP, carrito y checkout se consumen desde contratos compartidos. El editor usa secciones versionadas, borrador, preview firmado, publicación y rollback del motor existente.

| Tema | Evidencia y decisión |
| --- | --- |
| Clásica | Línea multipropósito y base de componentes comerciales. En la portada de demo, la imagen alta del bolso retrasa el titular en el ancho observado. Conservar y auditar su portada en la fase de colección. |
| Selecta | Dirección de belleza con serif editorial, paleta vino y panel de alto contraste sobre la fotografía. Tiene adaptadores y vistas propias que requieren verificación de paridad. Conservar su especialización. |
| Impulso | Candidato a insignia por tener identidad editorial propia y reutilizar catálogo, PDP, carrito, checkout y páginas legales. La portada previa acumulaba filas de cabecera y una imagen alta con texto superpuesto. El inicio también mantenía una cuadrícula independiente y adaptadores que repetían reglas de la tarjeta. |
| Rosaline | En la auditoría inicial, la hoja de referencia llegaba a 933,85 kB sin compresión. El tema se retiró después del catálogo y del build. |

Línea base del build de tienda: 483,43 kB iniciales, 136,16 kB de transferencia estimada, con aviso sobre el presupuesto inicial de 400 kB y otro aviso de 59 bytes en los estilos de `ds-rich-editor`. Cuatro portadas verificadas en navegador. La observación local sirve como línea base visual. LCP, INP y CLS requieren medición independiente.

## Fases 1 a 4 · Primera iteración

- Fundamentos. Foco y ancho mínimo de cuadrícula en tokens de storefront. La tarjeta compartida permite envolver palabras largas y consume los tokens de foco. Se mantienen las variables de marca y los ajustes del comercio.
- Componentes. Inicio de Impulso usa la cuadrícula y tarjeta ya disponibles. El catálogo conserva su búsqueda con estado de URL y filtros.
- Motor. Se mantienen los cuatro renderers, 12 releases sellados, ABI, secciones, presets y rutas comerciales. La entrega modifica presentación compilada y reutiliza el contrato existente.
- Impulso. Cabecera más corta, portada con CTA antes de la imagen en móvil y composición lateral en escritorio. Se conservan la imagen editable, el texto editable, los enlaces comerciales y la prioridad de carga de la imagen.
- Colecciones. La ruta de colecciones de las demos devolvía 404 al faltar su respuesta local. Las demos ahora derivan colecciones y productos de sus propios fixtures. Las vistas de listado y detalle comparten cuadrícula y jerarquía tipográfica de storefront.

## Validación de la iteración

- Navegador local. Portadas de Clásica, Selecta, Impulso y Rosaline comparadas. Portada nueva de Impulso inspeccionada en móvil y escritorio. En el barrido de tamaños solicitados de 320 a 2560 px, el navegador aplicó su escala y el DOM reportó anchos útiles de 334 a 2717 px, sin desplazamiento horizontal en la portada.
- Recorrido de demo. Catálogo, búsqueda de «zapatillas» con un resultado y consulta en la URL, drawer móvil de filtros con cierre por Escape, listado y detalle de colección, ficha con selección de talla M, carrito, checkout con resumen y pago deshabilitado, centro legal y pie. Alcance de teclado comprobado en filtros. Confirmación de pedido y Ago requieren otro entorno de prueba.
- `npm run build:store`, `npm run build:web`, `npx --no-install tsc -p apps/store/tsconfig.app.json --noEmit` y `git diff --check` correctos. Store no tiene un target de lint. `theme:check` validó 12 releases, `theme:test` pasó 14 pruebas, `theme:test:store` pasó 6 y la suite Angular de Store pasó 13, con la nueva regresión de colecciones.
- Build final de tienda: 483,35 kB iniciales y 136,15 kB de transferencia estimada. Persisten los dos avisos de presupuesto registrados en la línea base. Referencias consultadas para la composición de medios y la integración de tokens. [Dawn](https://www.shopify.com/blog/dawn-shopify-theme) · [Variables de tema de Tailwind](https://tailwindcss.com/docs/theme)

## Fase 4 · Pulido del recorrido de compra de Impulso

- **Catálogo.** La ruta de navegación y el acceso a colecciones comparten la cabecera de catálogo. Se conservan búsqueda, facetas, orden, paginación y modos cuadrícula/lista. Se verificó el cierre del panel de filtros por Escape.
- **Ficha.** La galería conserva el formato editorial en escritorio y usa una proporción 4:3 con ajuste contenido en móvil. Se comprobó la selección de talla M y que la ficha añade esa variante al carrito.
- **Carrito.** El resumen precede a recomendaciones en el DOM. En escritorio queda en una columna lateral. La línea usa el ancho de su contenedor para reorganizar cantidad y subtotal antes de que se comprima el nombre. Se verificó la corrección con un viewport de 906 px.
- **Checkout.** En móvil, el orden de lectura y teclado recorre datos, resumen con total y pago. En escritorio, el resumen permanece al lado del formulario. El total distingue recojo de envío. En la demo se comprobó el orden y el botón de pago deshabilitado con 334 px CSS útiles, sin desbordamiento horizontal.
- **Confirmación.** Impulso ofrece un ejemplo de pedido pagado que usa la página real de pedido y datos estáticos de solo lectura. La prueba verifica importe, rechazo sin el identificador de acceso de demo y bloqueo de la operación de pago. El navegador mostró total, recojo, continuación al catálogo y `noindex` en móvil.
- **Preview firmado.** En el iframe del editor local se verificaron Impulso, el modo editable, el vínculo entre la portada y el inspector y el selector de dispositivo con 384 px CSS en la vista móvil. El editor conservó el estado «Sin cambios pendientes».
- **Ago.** El asistente del editor recibió el contexto de Portada. Dos consultas de prueba devolvieron el estado de error del servicio de generación y el editor conservó el borrador. En el storefront del iframe se verificó el enlace al WhatsApp configurado sin enviar un mensaje. Queda pendiente una respuesta exitosa de Ago y la conversación completa por el canal comprador.
- **Pruebas.** Builds de Store y Web, comprobación de tipos y `git diff --check` correctos. Pasaron 14 pruebas Angular de Store, 14 de temas y 6 del runtime. El validador confirmó 12 releases. El build final de Store reportó 483,82 kB iniciales frente al presupuesto de 400 kB y mantuvo el aviso de 59 bytes en `ds-rich-editor`.

## Retiro de Rosaline

El catálogo activo queda con Clásica, Selecta e Impulso y sus nueve versiones. Se retiraron renderer, secciones, estilos, fuentes, imágenes, demo y selector de Rosaline. El modo de recuperación general renderiza Clásica cuando una selección guardada ya no existe.

Compilaron API, Web, Console y Store. Pasaron 57 pruebas enfocadas de API, consola, Store, catálogo de temas y runtime. La comprobación HTTP del build SSR devolvió 404 para la demo retirada y 200 para las tres demos vigentes.

La suite aislada de Docker pasó 713 pruebas unitarias y 234 de extremo a extremo. Jest reportó tres pruebas omitidas.

## Paridad de colecciones y carga inicial

Selecta registra las mismas rutas de listado y detalle que Clásica e Impulso. Las tres reutilizan la vista y la tarjeta existentes y cargan el componente al entrar en colecciones. El build de Store reportó 465,70 kB iniciales frente a los 483,57 kB registrados tras retirar Rosaline. El presupuesto de 400 kB sigue pendiente.

El SSR de las tres demos devolvió 200 para el listado y el detalle con productos, y 404 para una colección inexistente. Pasaron 30 pruebas de Store, temas y runtime, y se validaron nueve releases. El navegador local integrado estaba inaccesible para esta sesión, por lo que queda pendiente la revisión visual de este cambio.

## Selecta · refinamiento de portada, ficha y colecciones

La portada adapta su altura al contenido editable y mantiene la imagen cubriendo la composición en escritorio y tablet. La franja de compra distribuye sus mensajes según los disponibles. La ficha omite descripciones y beneficios exactamente iguales ya mostrados, sin descartar texto distinto ni alterar datos comerciales. El listado de colecciones usa el rol tipográfico y el radio de medios de Selecta.

En la demo local se inspeccionaron portada, catálogo, ficha, bolsa, pago y listado de colecciones. Se verificaron la categoría Perfumes con un producto, la búsqueda de «loción» con dos resultados, el avance de la galería y la adición a la bolsa con el total de S/ 159.00 en el pago de demostración. No se realizaron pedidos ni pagos. La revisión de inicio, catálogo, ficha, bolsa y pago a 340 px CSS efectivos no mostró desbordamiento horizontal del documento. También se revisó la portada a 817 px CSS efectivos y en escritorio. Los tamaños efectivos difirieron de los solicitados por la escala del navegador.

El incremento de cantidad en la bolsa actualizó el subtotal a S/ 318.00. Pasaron el build de Store, sus 14 pruebas Angular y las cinco pruebas del runtime de temas. El bundle inicial sigue en 465,70 kB frente al presupuesto de 400 kB y persiste el aviso de 59 bytes en `ds-rich-editor`.

El panel móvil de filtros se abrió con foco en el botón de cierre, filtró Perfumes hasta mostrar un producto y devolvió el foco al disparador al cerrar con Escape. Se corrigió el singular del contador del panel y el nombre accesible de la bolsa. El navegador confirmó «Mi bolsa, 1 producto» tras agregar un artículo. La comprobación visual del singular del botón de filtros sigue pendiente porque la segunda configuración de viewport no se aplicó tras reiniciar el servidor. El build y las 14 pruebas Angular pasaron nuevamente.

Quedan pendientes una revisión exhaustiva de todos los estados, contraste y tecnología asistiva, la comprobación del editor con contenido personalizado y pruebas con catálogos más extensos para paginación. La inspección realizada no acredita una auditoría completa de accesibilidad ni rendimiento.

## Selecta · pie de tienda

La identidad y las redes configuradas comparten un bloque. Los enlaces se agrupan por compra y políticas, y los créditos y la nota editable quedan en una franja inferior. Se conservan los campos del editor, los destinos legales y el enlace configurado al libro de reclamaciones. El año usa el valor ya disponible en el shell.

En la demo se inspeccionó el pie en escritorio y a 414 y 340 px CSS efectivos. No se observó desbordamiento horizontal en esos tamaños. Se comprobaron los enlaces de envíos y el acceso alternativo al libro de reclamaciones. La demo no incluye redes ni URL externa del libro, por lo que esas variantes y el preview firmado del editor no se verificaron visualmente.

Una segunda iteración da protagonismo editorial al mensaje del comercio e incorpora la navegación configurada y los canales de contacto disponibles. En la demo se inspeccionó el resultado a 340, 414 y 817 px CSS efectivos y en escritorio, sin desbordamiento horizontal. Se verificó el enlace de tienda. La navegación personalizada, el contacto, las redes y el preview firmado siguen pendientes de comprobación visual con datos que los incluyan.

## Siguiente unidad

Repetir la generación con el proveedor operativo y validar el recorrido comprador de Ago con un canal de prueba. Ampliar la matriz de estados y contrastes con configuración de comerciantes y medir rendimiento web. Evolucionar después biblioteca de secciones, controles del editor y colección de temas.
