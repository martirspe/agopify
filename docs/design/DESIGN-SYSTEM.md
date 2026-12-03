# Agopify — Design System Matrix

Esta es la matriz de implementación de la consola. El código de `packages/design-tokens` y `packages/ui` define los valores y contratos ejecutables. `PROJECT CONSTITUTION.md` define el branding; `UX-UI-MASTER-SYSTEM.md`, sección 75, contiene el protocolo UX/UI aportado por el usuario. No leer documentos completos para un cambio puntual: consultar las filas afectadas.

## Apariencia compartida

La web comercial, sus páginas legales y la consola ofrecen Claro, Oscuro y Sistema mediante `ds-appearance`. Cada clic del botón avanza entre Claro, Oscuro y Sistema, en ese orden. El nombre accesible anuncia la preferencia actual y el siguiente modo. El botón admite teclado y foco visible. En la consola, la fila «Apariencia» del menú de usuario muestra el modo actual y mantiene el menú abierto al cambiarlo. La cabecera pública usa la variante compacta y el acceso de consola la presenta como un botón circular de solo icono.

En el acceso oscuro, `--ds-appearance-border` refuerza el borde del selector compacto y `--ds-button-disabled-opacity` mantiene legibles los botones durante el envío y las cuentas regresivas. Al cargar la verificación de seguridad, `ds-turnstile` con tema automático usa el tema efectivo de la página si está disponible.

`appearance.js` se carga en la cabecera de ambas aplicaciones y aplica `data-theme` antes del primer render. Sistema sigue `prefers-color-scheme`. Una cookie funcional comparte la preferencia entre `agopify.com` y `app.agopify.com`; el almacenamiento local sirve de respaldo. Los estilos en `packages/design-tokens/appearance.scss` definen las superficies, el texto y los estados por modo. Los temas de tiendas de comerciantes mantienen sus contratos `--store-*`.

En oscuro, el fondo, el área de trabajo, la tarjeta y los menús elevados usan niveles de superficie distintos. Los bordes de campos y el foco tienen sus propios tokens y los estados seleccionados usan un par de fondo y texto. Los bordes decorativos conservan un contraste más suave.

## Fundamentos

La web pública usa acciones flotantes de contacto y retorno: WhatsApp fijo con color oficial y «Volver arriba» visible al superar la portada (o el primer tramo en páginas legales). El control usa safe areas, foco visible, movimiento reducido y los tokens `--ds-color-whatsapp` / `--ds-color-whatsapp-hover`.

Acciones de detalle: `ds-menu` admite `variant="button"` (borde y altura de control), `align="end"` (borde derecho alineado al activador) y `disabled` nativo. Los valores predeterminados preservan los consumidores existentes. Las acciones destructivas usan `data-danger`; en esta variante las filas tienen objetivo táctil de 44 px en móvil. Vendedores IA adopta esta composición en Gestionar y usa `ds-checkbox` en todos los booleanos, sin dimensiones locales que deformen pista y pulgar.

Vendedores IA compone el selector y estado del vendedor, navegación contextual vertical con selector móvil, pendientes enlazados y formularios con `console-field`. La vista previa del saludo vive en Personalidad. `ds-menu` agrupa acciones del vendedor y `ds-disclosure` organiza importación e instrucciones avanzadas. `ds-save-bar` apunta al mismo formulario en las seis secciones.

Detalle del vendedor: cabecera de identidad con inicial, estado guardado y resumen de instrucciones, conocimiento compartido y canales atendidos (incluye la asignación implícita del principal). Perfil reúne identidad, negocio y canales en un panel continuo; la navegación explica cada sección y muestra una vista previa del saludo con enlace a Personalidad. Los tokens compartidos `--ds-console-identity-size` y `--ds-console-detail-title-size` distinguen identidad y título de sección del toolbar denso, sin alterar la tipografía de otros consumidores. Controles, acciones, progreso y estados reutilizan los contratos existentes; en móvil se conserva el selector de sección.

### Storefront · Rosaline · Bold Modern

Tema independiente `agopify/rosaline`, renderer `rosaline@1`: [matriz, contratos y auditoría](ROSALINE-DESIGN-SYSTEM.md). Fundamentos aislados en `packages/design-tokens/rosaline.scss`, tipografías Anton/Geist locales, recursos limitados a la demo y estilos bajo `body.tpl-rosaline .ro-shell`. Reutiliza estado comercial y controles del motor; no componentes visuales de Selecta/Impulso. Licencia comercial y derechos de imágenes pendientes antes de distribuir a terceros.

### Storefront · Selecta · Bolsa

Sistema transversal de Selecta: [matriz y gobierno](SELECTA-DESIGN-SYSTEM.md). Tokens de identidad en `packages/design-tokens/selecta.scss`; roles de componentes en `_selecta-system.scss`. Inicio y tienda comparten fuente/tamaño del producto, precio, fotografía y acciones; layouts editoriales solo definen composición.

Inicio de Selecta: portada editorial, navegación visual por hasta seis categorías (tiles cuadradas compactas con ancho tope) y una selección de hasta seis productos del catálogo cargado en grilla `auto-fill` boutique. No ofrece filtros ni carga incremental; los accesos llevan a `/tienda`, que reutiliza búsqueda, facetas, categorías, ordenación, cuadrícula/lista y paginación. En móvil, categorías en tres columnas y productos en dos, sin destacado a ancho completo. La composición `collection` y sus textos editables se conservan.

Anchos de Selecta: hero, cabecera y campaña editorial ocupan la pantalla. El contenido usa `--store-theme-width-wide` (1440 px) por defecto; la elección de contenedor del editor conserva prioridad. Ficha y compra limitan ese ancho mediante `--store-product-max-width` (1280 px) y `--store-commerce-max-width` (1200 px). Márgenes laterales derivados de `--ds-gutter`; texto del hero alineado al catálogo y footer con fondo completo.

Selecta también compone el inicio mediante `_selecta-editorial.scss`: fotografía panorámica con velo suave y panel de portada superpuesto, cabecera sticky translúcida, franja de confianza en columnas, categorías 4:5, colección de cuatro/tres/dos columnas y tarjetas verticales con badge/CTA del sistema, bloque de marca asimétrico, ficha con galería y compra sticky en escritorio, y pie en columnas. Identidad en `selecta.scss` (tipo hero, ritmo aéreo, radios suaves); sin nuevas fuentes, dependencias o reglas comerciales.

| Patrón | Contrato vigente |
| --- | --- |
| Identidad y composición | Selecta conserva la tipografía editorial y la paleta del merchant. `_selecta-layout.scss` compone selección y resumen lateral; a 900 px pasa a una columna y a 600 px reorganiza los subtotales bajo la información del producto. |
| Tokens | Tipografía `--store-type-*`, ritmo `--ds-space-*`, superficie `--store-surface`, miniaturas derivadas de `--store-recommendation-thumb` y ancho lateral `--store-summary-width`. Sin nuevas escalas ni componentes comerciales duplicados. |
| Producto y cantidades | Foto contenida, nombre enlazado, variante, precio unitario y subtotal. Grupo de cantidad con nombre por producto, botones táctiles, cantidad anunciada y retirada explícita. |
| Resumen y estados | Subtotal anunciado, costes pendientes explícitos y una acción principal. Selección inválida usa un botón nativo deshabilitado y explicación; bolsa vacía enlaza al catálogo. Las recomendaciones quedan después del área de compra. No cambia precios, inventario, checkout ni contratos del editor. |

### Seguridad de cuenta

Mi cuenta y Seguridad comparten `ProfilePage`, `ds-page-frame`, cabecera y navegación por rutas. Datos personales conserva `ds-save-bar`; Seguridad usa acciones locales para contraseña y sesiones. El estado de la cuenta decide entre Establecer contraseña (código de un solo uso y nueva clave) y Cambiar contraseña (clave actual). Campos nativos con autocompletado, mostrar/ocultar, errores asociados y estados de envío; sin nueva escala visual. Plataforma compone el selector de miembro y la solicitud de enlace mediante `ds-form-section`, `ds-select`, confirmación y feedback existentes.

### Plataforma

Operaciones (`apps/console`, `/platform/*`) compone `ds-page-header`, `ds-form-section`, `ds-select`, `ds-disclosure`, confirmaciones, banners y patrones de lista/métricas existentes. El login pertenece al módulo `auth`: las dos rutas renderizan `LoginPage`, `AuthShellComponent` y `auth-pages.scss`; contexto de ruta selecciona las capacidades y la sesión, sin duplicar páginas. `ConsoleSidebarComponent` es el único contenedor de sidebar: rail de escritorio y drawer móvil, con contenido de navegación recibido por plantilla; ambas sesiones lo consumen. `ConsoleWorkspaceComponent`, `ConsoleBrandRowComponent` y `ConsoleNavigationLinksComponent` se extraen del shell existente y son consumidos por negocio y plataforma. Los componentes no consultan sesiones: reciben grupos, estado activo/compacto y emiten navegación. Marco, rail, tooltips, iconos, búsqueda, menú de cuenta, drawer móvil y scroll usan los contratos de consola; salto al contenido y foco al cambiar de vista; estados de carga, error, vacío y éxito. Formularios de pago/cortesía y acceso de operadores revisan consecuencias antes de confirmar. Layout adaptable sin nuevas escalas de tokens. La web comercial permanece en `apps/web` y comparte únicamente paquetes de diseño, sin importar sesiones ni features privadas.

| Categoría | Fuente y decisión vigente |
| --- | --- |
| Marca | Lima `#CCFF00` e ink `#0B0D12` son colores de identidad. Los CTA principales de la consola toman el fondo de su navegación mediante `--ds-console-cta-bg` y usan texto claro en ambos temas. |
| Superficies y contenido | `bg`, `surface`, `surface-elevated`, `text-primary`, `text-secondary`, `border`, `divider`. Consola: canvas `#f1f1f1`, border `#e3e3e3`, sidebar `#ebebeb`. Features consumen nombres semánticos. |
| Área de trabajo de consola | `--ds-console-workspace-bg` define el fondo del marco de negocio, plataforma y editor de tienda en ambos temas. Las vistas dentro del marco dejan visible ese fondo y usan superficies semánticas para el contenido. |
| Feedback | `success`, `warning`, `danger`, `info` para fondo/señal; sus variantes `*-text` para textos legibles. `ds-banner` para avisos de página con tono y acción. |
| Foco y disabled | `focus-ring`, `disabled`, `overlay`; foco visible en teclado. Disabled conserva contexto y bloquea la operación. Overlay de modal: `--ds-color-overlay` + `--ds-overlay-blur` (8 px) en `modal-frame::backdrop`; se desactiva con `prefers-reduced-transparency`. |
| Tipografía | Marketing: Manrope UI / Satoshi display. Consola de negocio y operaciones: Inter variable local para UI y títulos. Cuerpo 13 px/400, enlaces del menú principal 13 px/450, etiquetas de grupo 12 px/500 y peso base de botones 500. Saludo de Inicio 28 px/500. Tablas e importes: números tabulares. |
| Espaciado | `space-1/2/3/4/5/6/8/10/12`: escala de 4 a 48 px. Formularios: separación habitual 16 px, grupos 12 px, etiqueta/campo 8 px. |
| Tamaños | `touch-target` 44 px en móvil/táctil; botones de 30 px y campos de 32 px en escritorio. `console-form-width`, `console-page-width` y anchos de navegación son tokens existentes. |
| Forma | Los botones de acción de la consola usan `radius-pill`. La cabecera tiene acciones de 30 px con zona táctil vertical ampliada. Los campos y las tarjetas densas usan 12 px. Las tarjetas de Inicio usan `--ds-console-home-card-radius` (20 px). |
| Elevación | Cards planas con borde; `shadow-sm` mínimo; `shadow-dropdown` para overlays. CTA dock a ancho completo; guardado contextual de editores usa cápsula flotante (`layout="capsule"`). |
| Movimiento | `motion-fast/base` y `ease-out`; respetar reduced motion. Movimiento solo para interacción, no para decoración persistente. |
| Responsive | Tailwind usa los breakpoints instalados y el breakpoint `console` existente. 40 rem para composición estrecha y 64 rem para el layout principal/lateral de Envíos. CSS de layout local permitido; nuevas escalas visuales locales no. Storefront: `--store-safe-*`, `--store-mobile-sticky-height`, `--store-mobile-fab-offset` y `--store-mobile-panel-padding` para safe areas, barras fijas y paneles compactos; no inventar offsets por plantilla. |
| Capas | Sticky: `--ds-z-sticky`. Dropdowns/dialogs existentes usan popover/dialog del navegador y su top layer. No inventar índices por feature; la normalización de capas de estilos heredados sigue pendiente. |

## Componentes y contratos

Todos se exportan desde `@agopify/ui`, son standalone y OnPush. Ninguno decide permisos, precios, guardado ni navegación comercial.

| Categoría | Componente/patrón | Contrato y estados |
| --- | --- | --- |
| Acción | `ds-button` | `variant`: primary/secondary/ghost/danger; `type`, `disabled`, `block`, `label`; `form` opcional asocia el botón nativo a un formulario por ID. `console-cta-icon` ajusta la geometría para una acción de solo icono con nombre accesible, como Enviar en Ago. Fondo, foco, hover y estado deshabilitado provienen del componente. |
| Navegación con CTA | `a[dsLink]` | Enlace nativo con `href` o RouterLink y variantes primary/secondary/ghost. En consola comparte con `ds-button` la píldora de fondo sólido sin contorno interior, la tipografía y el foco. Las cabeceras y las barras de guardado usan su densidad compacta compartida. Conserva la apertura en otra pestaña. |
| Selección de acción | `ds-button` con `pressed` | Estado booleano opcional para aria-pressed en el botón nativo; usado por la demo comercial. No convierte el botón en un tab ni añade navegación de teclado distinta de la nativa. |
| Ícono | `ds-icon` | `name` tipado por registro, `size`; Lucide y logotipos oficiales, incluido Google a color. Íconos decorativos acompañan texto; acciones de solo ícono necesitan nombre accesible. |
| Dropdown | `ds-select` | Conserva el `select` y sus bindings. En escritorio con puntero fino y soporte para popover usa un combobox/listbox con búsqueda por teclado, Escape y marca de selección. En pantallas estrechas, dispositivos táctiles y SSR, el desplegable es nativo. La flecha decorativa y la de escritorio usan el mismo margen lateral. |
| Menú/panel | `ds-menu` | `mode`: menu (predeterminado, acciones con navegación de teclado) / panel (popover no modal con role dialog para campos y controles proyectados). Panel conserva teclado nativo y Tab; Escape/cierre explícito devuelve foco, salir con Tab cierra sin capturar foco. Foco inicial, límites del viewport y top layer nativo. Usar `ds-select` dentro del panel para valores; no presentar campos como menuitems. |
| Interruptor / checkbox | `ds-checkbox` y `_checkbox-control.scss` | Interruptor Admin Next (Preferencias): pista 32×16, thumb 12/inset 2, off `#b0b0b0` / on `#101010`, thumb blanco con borde suave; track+thumb separados. `variant`: panel (fila, switch a la derecha) / inline. Nativos en `.tw:console-scope` iguales; auth/tienda conservan casilla. Conserva FormControl y estados nativos. |
| Elección de acción | `ds-choice-card` | Botón nativo con `title`, `description` e `icon` requeridos, `disabled` opcional, `density`: comfortable (predeterminado) / compact (bibliotecas laterales), y salida `activate`. Para elegir un flujo concreto en vacío o diálogo; no representa selección persistente ni reemplaza checkboxes. Icono neutro, flecha de avance, foco visible, teclado nativo y altura mínima táctil. Tokens de superficie/borde/texto/espaciado compartidos; se apila según el contenedor. Consumido por Descuentos y biblioteca del editor de Tienda. |
| Sección/tarjeta | `ds-form-section` | `title` requerido, `description`, `icon`, `variant`: panel/plain; `density`: comfortable (predeterminado) / compact. Panel = card Admin Next (radio 20 px, sombra anillo, padding 16 px, título 13/500, descripción 13/400, ícono 20 sin tile). Compact reduce padding/gaps. Header + cuerpo + `[dsSectionActions]`. Plain sin chrome. Planes consume compact. |
| Cabecera de página | `ds-page-header` | Franja sticky de 52 px con fondo del área de trabajo. Al desplazar aparece solo el separador inferior. Título y migas usan texto de 13 px. El icono principal y el de volver miden 16 px, y el icono de la miga y los de acciones, 14 px. Botones, enlaces y menús comparten caja de 30 px con área táctil ampliada. `console-header-action-icon-mobile` usa la caja cuadrada compartida para acciones con icono y nombre accesible. |
| Borde al scroll | `dsStickyEdge` | Directiva: sonda + `IntersectionObserver` del scrollport; clase `ds-sticky-edge--scrolled` para mostrar el divider solo fuera del top. |
| Barra flotante de Ago | `app-assistant-composer` (`floating`) | Centrada al pie del marco de consola. Mide 378 × 52 px y se ajusta al ancho disponible. Acciones circulares de 28 px con 4 px de separación en escritorio y 44 px con puntero táctil. Reúne el menú del chat, dictado, voz y panel lateral. |
| Cajas de conversación | `app-assistant-composer` (`box` y `compact`), `styles/_chat-composer.scss` | Inicio, el panel de Ago, el editor de tienda, Mensajes y la prueba de Ago comparten contorno, sombra, tipografía y foco neutro. Las cajas conservan el espacio de escritura y los controles de cada conversación. |
| Consulta por voz | `app-chat-voice-button` | Botón circular de 28 px y objetivo táctil de 44 px. Abre una vista lateral ampliable con transcripción, pausa del micrófono, salida y envío explícito. Mensajes dirige la consulta al asistente de consola y mantiene el borrador del cliente. |
| Aviso de página | `ds-banner` | `tone`: info/success/warning/critical; `title` opcional; cuerpo proyectado; slot `[dsBannerAction]`. Borde izquierdo tonal; no sustituye toasts de operación. |
| Confirmación breve | `ds-toast` + `DsToastService` | Proveer el servicio por vista y llamar a `success(message)` al completar una acción. Muestra una confirmación durante cinco segundos, la anuncia con `role="status"` y mantiene el foco. Ubicar el host en el diálogo activo cuando la acción ocurre allí. Si coincide con las acciones de la cabecera, ajustar `--ds-toast-top-offset` en el host. Ajuste al ancho disponible y animación con el token de movimiento. Los avisos con instrucciones de recuperación permanecen en la vista. |
| Filtros de índice | `console-filter-bar`, `console-filter-search`, `console-filter-chip`, `console-filter-action` | `console-index-filter-toolbar` y `console-index-filter-controls` comparten el margen exterior y la separación entre controles. La búsqueda con chips en línea usa `console-search-interaction`. En `ds-menu`, `console-filter-menu` aplica el tamaño y los estados de la barra, con `console-filter-menu--icon` para un disparador de solo icono. Las acciones distinguen hover, foco visible, selección y expansión. `console-filter-action-applied` identifica los chips aplicados y `console-filter-footer` separa la acción de limpiar del listado. |
| Tabla índice | `console-index-table`, `console-index-toolbar`, `console-index-heading`, `console-index-pagination` | Superficie y separadores compartidos. `console-table` aplica la densidad a tablas nativas y `console-data-row` la aplica a los listados que se reorganizan en móvil. Importes y conteos usan `console-index-number`. Para tablas anchas, `console-table-scroll` compone una región desplazable con nombre accesible. Cada vista conserva los filtros, las acciones y las etiquetas de sus datos. |
| Estado de catálogo | `console-status-badge` | Fondo neutro por defecto, verde atenuado con `data-tone="positive"` y borde discreto con `data-tone="muted"`. El texto identifica el estado. |
| Índice abierto | `console-index-open`, `console-index-row-highlight`, `console-index-heading-compact`, `console-index-bulk-actions` | La fila resaltada oculta sus separadores contiguos sin desplazar el contenido. La cabecera conserva su altura al seleccionar. Las acciones masivas ocupan una sola línea y pasan al menú en pantallas estrechas. La selección se limita a la página visible y los registros que no se pudieron actualizar permanecen seleccionados. |
| Densidad del catálogo | `console-catalog-index`, `console-catalog-filter-toolbar`, `console-catalog-entry` | Productos e Inventario comparten un buscador y controles de 28 px, una separación de 8 px antes de la tabla y filas con altura mínima de 44 px en escritorio con puntero fino. En pantallas estrechas o táctiles se conserva la disposición adaptable. |
| Inventario | `ds-page-frame`, `ds-page-header`, `console-index-open`, `console-index-filter-controls` | Comparte con Productos el buscador, los chips en una línea y el panel de columnas. La fila completa se puede arrastrar, el tirador admite teclado y una vista previa acompaña el movimiento. El orden se aplica al soltar. Los filtros se muestran dentro del buscador. La paginación aparece cuando hay más de una página y los ajustes en línea conservan su barra de guardado. |
| Historial de facturación | `ds-page-header`, `console-filter-bar`, `ds-select`, `console-list-panel`, `console-data-row`, `ds-disclosure` | Flujo A en `/billing`: filtros y página en URL; concepto, referencia, fecha de creación, importe y estado. Lista adaptable con columnas compartidas, exportación explícita de página y acceso de propietarios/administradores incluso con el plan vencido. Carga, error recuperable, vacío y falta de permisos diferenciados. |
| FAQ/detalle opcional | `ds-disclosure` | `title` requerido, `group` opcional para acordeón nativo; contenido proyectado. Details/summary mantiene teclado y estado expandido sin ARIA duplicado; reduced motion. No poner acciones interactivas dentro del título. |
| CTA sticky | `ds-action-bar` | `placement` top/bottom y `layout` dock (predeterminado) / capsule (solo dirty explícito). Las acciones de página van en `ds-page-header` `[dsPageActions]`: controles de 30 px con zona táctil ampliada, 11 px de relleno horizontal e iconos de 14 px. La acción primaria usa el fondo del sidebar y una sombra exterior ligera. La acción principal de guardado se distingue por el fondo de la cápsula. |
| Guardado | `ds-save-bar` | Cápsula oscura centrada solo con dirty (`placement="top"` + `layout="capsule"`). No usar para CTAs de índice (Actualizar / Nueva…). |
| Feedback | `ds-empty-state`, `ds-banner`, `feedback-*` | Error recuperable, vacío con acción real, éxito y advertencia. No confundir fallo de carga con ausencia de datos. |
| Formularios | `console-field`, labels con utilities | Input nativo Admin Next: altura 32 px (44 px táctil), radio 12 px, sombra anillo; label 13/450; `aria-invalid` sustituye el ring por peligro. `ds-select` en consola comparte el mismo chrome. Asociar label/ayuda/error con IDs. |
| Datos/navegación | Utilities existentes | `console-list-panel`, `console-data-row`, `console-metric`, `console-filter-chip`, `console-filter-bar`, `console-index-table`, `console-list-skeleton`, navegación y sidebar. No crear versiones locales equivalentes. |
| Sidebar de consola | `console-navigation`, `console-nav-group`, `console-nav-divider`, `console-nav-label`, `console-rail-link`, `console-nav-chevron`, `console-nav-branch`, `console-nav-child` | Rail oscuro con búsqueda Ctrl K. En la consola de negocio, `parentPath` agrupa enlaces dentro de la misma sección. La rama de la página actual conserva sus filas al contraer o expandir el rail. Una guía vertical señala la jerarquía y el subenlace actual usa una superficie tenue con un indicador del color primario. La apertura y el giro del chevrón respetan la preferencia de movimiento reducido. En el rail contraído, los destinos visibles conservan sus iconos y tooltips. |
| Overlays | `dsModal`, `modal-frame`, confirmaciones existentes | Diálogos centrados con `dialog[dsModal]` + `tw:modal-frame` (backdrop oscurecido y difuminado). Gestión nativa de apertura/cierre y foco. Mantener bloqueo durante operaciones y retorno al origen. |

## Sticky CTA corporativo

Excepción: el editor visual de Tienda conserva su toolbar de cabecera sin `ds-action-bar` adicional. La configuración de Tienda concentra Guardar/Descartar/Publicar en una sola barra compartida.

Consola: cabecera sticky 52px (`ds-page-header`) full-bleed — índice con icono+título+acciones; detalle con back circular + migas `sección / vista`. Acciones a la derecha del toolbar (secundario/primario o `.ds-page-header__action-group` blanca) — Admin `.page-header` / `.actions` (gap 6px, acciones de 30 px con zona táctil vertical ampliada). Cápsula oscura (`ds-save-bar` / action-bar capsule) solo dirty y siempre visible mientras haya cambios, via `ds-page-frame` overlay (mismo patrón que Productos `publish-frame`). Canales (WhatsApp/Instagram) monta conectar/verificar en `[dsPageActions]`; Cobros utiliza la cápsula para guardar y verificar cambios de credenciales.

Tokens: `--ds-action-*`, `--ds-save-capsule-*`, `--ds-z-sticky`. Controles dock: `console-control-height` / 44 px táctil. Cápsula de consola: altura de 38 px y controles de 30 px. Bottom suma safe-area. Sin wrappers overflow que rompan sticky; sin Cancelar/Descartar sin handler.

Guardado contextual: «Cambios sin guardar · Descartar · Guardar», sin repetir el nombre de la pantalla. Inventario conserva el contador; Cobros usa «Guardar y verificar». Dominio, Medición y Cobros ya consumen la cápsula de `ds-page-frame`. Descartar restaura el último estado guardado localmente y se bloquea durante el guardado.

Ayuda contextual: mantener visibles etiquetas, errores y consecuencias necesarias para decidir. Las guías puntuales van en `ds-disclosure` cerca de la tarea; las condiciones y explicaciones extensas se agrupan detrás de una sola acción de ayuda y se muestran en `dialog[dsModal]`. Evitar párrafos que repiten títulos o estados. Nuevo pedido compone campos `console-field`, `ds-select` y `ds-checkbox`, resumen compacto sin sombra, cierre accesible y ayuda de cobro desplegable.

```html
<ds-save-bar
  placement="top"
  layout="capsule"
  formId="product-form"
  [pending]="editorPending()"
  [busy]="saving()"
  label="Guardar"
  pendingText="Cambios no guardados"
>
  <ds-button type="button" variant="ghost" (click)="discardEditorChanges()">Descartar</ds-button>
</ds-save-bar>

<ds-save-bar [pending]="form.dirty" [busy]="saving()" label="Guardar envíos" />
```

## Composición de formularios

Preferencia de densidad: aprovechar el ancho disponible en vistas de datos y comparación, con resúmenes compactos y separadores antes que una tarjeta por cada dato. Información esencial visible; condiciones y ayuda opcionales en disclosures. La variante compact conserva los tamaños compartidos de controles y foco. Comfortable sigue disponible para formularios que necesitan más separación. La adopción compact de esta corrección se limita a Planes; las demás vistas requieren revisión individual.

```html
<ds-form-section title="Entrega" description="Cómo recibe el cliente su pedido." icon="truck">
  <ds-checkbox description="Tarifas referenciales por distrito">
    <input type="checkbox" formControlName="deliveryEnabled" />
    Envío a domicilio
  </ds-checkbox>
  <label>Dirección<input class="tw:console-field" formControlName="address" /></label>
</ds-form-section>
<ds-disclosure title="¿Cuándo se aplica el envío gratis?" group="delivery-faq">
  Se calcula sobre el total después de descuentos.
</ds-disclosure>
```

## Tailwind y gobernanza

Marketing consume los tokens `--ds-marketing-*` de ancho, tipografía, ritmo de secciones, líneas y superficies. Los CTA usan a[dsLink]; las acciones de la demo usan ds-button. Las variables de fondo/borde/texto secundarios y `--ds-button-padding-inline` permiten composición sobre la superficie oscura. Las preguntas reutilizan ds-disclosure con los tokens de contenido de marketing. La navegación móvil usa details/summary nativos, conserva la activación del enlace antes del cierre y devuelve el foco al summary con Escape.

La landing comercial usa los tokens semánticos de fondo, superficie y texto en claro y oscuro. Las llamadas principales usan el verde lima de marca (`#CCFF00`) con texto oscuro en ambos temas. El punto de la marca y el indicador de la demo reutilizan el mismo color. Los enlaces y estados seleccionados usan texto semántico, y la portada, la muestra de tienda y el cierre llevan un matiz suave de lima. `--ds-marketing-paper` da fondo a historias de operación, planes y FAQ. Satoshi reserva la escala de campaña para el H1, con una escala común para títulos de sección y cierre y otra para subtítulos. Manrope usa 16 px para cuerpo, 14 px para controles secundarios y 13 px para datos auxiliares. `ds-disclosure` recibe la tipografía de marketing mediante `--ds-disclosure-title-font`, `--ds-disclosure-body-size` y `--ds-disclosure-body-leading`. La demo y el selector de plantillas usan `ds-button` con `aria-pressed` para exponer la selección y anuncian el cambio de contenido. La entrada de cada resultado de la demo respeta `prefers-reduced-motion`. Los planes usan filas de superficie uniforme y separadores horizontales. El botón primario identifica la prueba de Inicia. Los límites y la disponibilidad de la tienda se reorganizan en móvil. El pie tiene su propio landmark fuera de `main`.

La web usa barras de desplazamiento finas en el documento, con colores según la superficie de marca y los colores del sistema en modo de alto contraste. Los paneles de la consola usan el estilo de su superficie.

Tailwind 4 se integra mediante `apps/web/src/tailwind.css`, prefijo `tw:` y `@theme inline` conectado a los tokens. Mantener clases estáticas y semánticas; CSS compartido cuando proyección, estados nativos o interacción lo requieren. CSS de feature se limita a composición propia del dominio.

Antes de crear: buscar → reutilizar → componer → extender → definir contrato en esta matriz → implementar en packages → validar → consumir. No crear nuevas familias de controles ni duplicar el sistema en marketing/tienda. La tienda conserva sus tokens `--store-*`; cambios en packages requieren compilar web y store.

La matriz representa lo implementado y los gaps reales, no un catálogo ficticio: aún existen estilos heredados de features por migrar. No se declara conformidad WCAG completa sin auditoría visual, contraste y tecnología asistiva.

## Adopción y evidencia

Inicio alinea el saludo, Ago y el tipo de oferta sobre el eje del área principal. El espacio superior responde a la altura de la ventana y se reduce cuando hay poco ancho. En móvil, el compositor y las tarjetas comparten los mismos márgenes. Las tarjetas usan el radio de consola de 20 px. El compositor multilínea de Ago tiene una altura mínima de 104 px y un radio de 24 px. El campo vacío puede mostrar dos ejemplos contextuales con un solo fundido. Los ejemplos se ocultan al escribir y se mantienen estáticos con movimiento reducido. Los pasos pendientes y los estados con pedidos por atender se adaptan al ancho efectivo del contenido. El siguiente paso y su acción permanecen destacados por separado.

Descuentos compone el índice con `console-index-table`, `console-filter-bar` y `ds-select`. El nombre, código y método filtran el conjunto cargado y se conservan en la URL. El primer descuento se inicia desde `ds-empty-state` y usa el mismo selector de beneficios que la acción de cabecera. El resultado sin coincidencias conserva la búsqueda y los filtros. Las filas se adaptan al ancho del índice, incluido el espacio junto al panel de Ago.

Booleanos de consola: interruptor Admin Next de Shopify (`ds-checkbox` + nativos en `.tw:console-scope`); auth y tienda pública conservan casilla. Sin cambios en bindings ni handlers.

Sidebar de un solo nivel: nueve pruebas de navegación aprobadas y build web aprobado. Revisión en consola local: 14 iconos sobre el mismo eje horizontal (diferencia 0 px), cuatro separadores en el rail, sin desbordes ni listas anidadas. Inventario abre directamente; importación desde Productos y seis secciones internas de Vendedor IA operativas con módulo activo y nombre de página correctos. Drawer móvil a 390 px: targets de 44 px, sin desbordes y cierre al elegir Inventario. Movimiento reducido usa los tokens existentes; no se declara auditoría WCAG completa.

Revisión final de teclado: Enter expande/contrae y conserva el foco; Tab alcanza el buscador; Escape devuelve el foco al cerrar búsqueda. Menú de cuenta operable con flechas y Escape. En móvil, Tab/Shift+Tab circulan dentro del drawer y cerrar navegación o búsqueda devuelve foco a Abrir navegación. Sin cambios de comportamiento adicionales. Captura final indisponible en el navegador integrado; validación por imagen pendiente.

Planes: cabecera Admin con acciones, resumen de plan (`console-card` + badge de estado + consumo en rejilla con divisores), selector de período segmentado, cards con precio jerárquico y CTA a ancho completo, y paquetes de chats. La prueba gratuita de siete días corresponde a Inicia; tienda web y medición con Meta Pixel/GA4 se incluyen desde Crece pagado, con activación propia de las integraciones. Con un plan vencido, la cabecera de reactivación presenta el impacto y coloca la comparación primero, con el último plan destacado. El consumo anterior se consulta en `ds-disclosure`; condiciones y ayuda se abren desde una sola acción junto al comparador, en un diálogo. Precio total y pago único quedan visibles en la decisión. El pago abre `app-plan-checkout` en `dialog[dsModal]` + `modal-frame` y muestra el importe de la sesión emitida por la API. El estado de un intento pendiente se consulta desde Planes al finalizar la espera del diálogo.

Perfil compone identidad/formularios/sesiones con ds-form-section, console-field, ds-button, ds-save-bar, ds-disclosure y ds-empty-state, sin stylesheet local. Una sola barra al pie general para datos personales pendientes, asociada al formulario por ID; contraseña mantiene una acción secundaria dentro de su sección y su formulario independiente. Tienda usa una sola barra superior para Guardar/Descartar o Publicar/Despublicar según haya cambios. Veintiuna pruebas de Perfil, Tienda y componentes compartidos aprobadas; builds web y store aprobados. Navegador: barra única al editar/descartar, formularios asociados correctamente, sin desbordes a 390 px; botones normales y del CTA de 32 px en escritorio (cápsula de 40 px) y 44 px en móvil. Captura de Perfil revisada con una sola barra compacta. Store conserva la advertencia previa de presupuesto inicial (415,16 kB frente a 400 kB).

Ajustes consume ds-form-section, ds-select, console-field, ds-disclosure y ds-save-bar, sin stylesheet local. Resumen de configuración guardada y comparación de valores para cambios pendientes; descarte local, fieldset bloqueado al guardar y moneda guardada fuera de lista preservada. Cinco pruebas añadidas a la existente (seis en total); ejecución/build web pendientes por límite del revisor automático y revisión visual pendiente por bloqueo del navegador.

Métricas compone `ds-page-header`, `ds-form-section`, `ds-select`, `ds-disclosure` y `ds-empty-state`. Los indicadores comparan períodos con el mismo corte en hora de Lima. Los gráficos ECharts se cargan bajo demanda y las cifras exactas de la serie diaria también se consultan en una tabla. El selector de 7/30 días vive en la URL. Durante la actualización o si falla la consulta se conservan los últimos datos con sus fechas. Atención pendiente muestra la situación al cargar el panel.

Integraciones reutiliza ds-form-section, ds-select, ds-disclosure, ds-empty-state, ds-action-bar y console-metric. Retira su stylesheet de filtros/tarjetas/status y compone con utilities centrales. Categoría en query params; funciones habilitadas separadas de conexiones externas. Seis tests añadidos, build web y ejecución pendientes por el límite del revisor automático; revisión visual pendiente por bloqueo de navegador.

Cobros compone estado, formulario y ayuda con ds-form-section, ds-select, console-field, ds-disclosure y ds-action-bar; no importa estilos de Tienda ni su stylesheet heredado. Estado de cuenta guardada separado del entorno seleccionado en el borrador. Siete pruebas añadidas y build web pendientes por bloqueo de revisión automática; sin aceptación visual mientras el navegador siga bloqueado. El stylesheet heredado de Cobros se conserva para Dominio, Medición y Equipo.

Barra compartida aplicada a Producto, Inventario, Descuentos, WhatsApp, Instagram, Cobros, Dominio, Medición, Ajustes y Tienda; Vendedor IA y Envíos usan `ds-save-bar`. Envíos compone checkbox, sección, disclosure y campos DS. Se conservan handlers, tipos de botón, permisos y operaciones de cada consumidor.

Tests de componentes verifican contrato con Angular forms, label, disabled, mixed, submit y busy; tests de Envíos verifican recuperación y guardado. Navegador bloqueado por política de URL en esta sesión: quedan pendientes capturas, medidas de sticky en scroll real, contraste visual y revisión móvil de esta migración. El resto de estilos heredados se migra por sección contra esta matriz.
