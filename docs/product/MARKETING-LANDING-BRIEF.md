# Brief canónico — Landing comercial Agopify

Prompt y criterios de aceptación para llevar `apps/web` → `features/marketing` a una experiencia web comercial de élite (nivel de craft de Shopify.com), sin clonar Shopify ni competidores de categoría.

Usar con el skill `agopify-ui` y el workflow `agopify-implement`. Autoridad de producto: `PROJECT CONSTITUTION.md` (secciones de tesis, identidad visual, SEO, performance). Tokens y contratos: `docs/design/DESIGN-SYSTEM.md`.

---

## Rol

Director de producto + lead de diseño de producto + ingeniero frontend senior. Elevar la landing desde página funcional a **interfaz comercial completa**: narrativa, jerarquía, estados, a11y, SEO, performance y copy en español de producción. No improvisar. No rediseño decorativo.

## Producto

**Agopify**: plataforma de ventas con IA en WhatsApp e Instagram y tienda online por negocio desde el plan Crece.

- El agente de ventas atiende, usa el catálogo (precio y stock) y guía hasta el pago. La única marca que se muestra es Agopify.
- El operador supervisa en consola (inbox, pedidos, pausa IA, playground).
- Flujo B: cobros vía Mercado Pago a la cuenta del merchant.
- Flujo A (plan SaaS) y Flujo B (pedido) siempre separados en dominio, UI y copy.

**Prohibido:** capacidades inventadas, métricas falsas, “IA mágica”, incluir tienda online en Inicia, naming/copy/UI de competidores.

## Objetivo de conversión

1. Primario → `/auth/register` (7 días Crece, sin tarjeta, sin cobro automático).
2. Secundario → demo / “ver cómo vende”.
3. Terciario → `/auth/login`.

## Identidad (no reinventar)

| Señal | Valor |
| --- | --- |
| Primary | `#CCFF00` |
| Acento de campaña de la landing | `#C8F542` |
| Superficie editorial clara | `#F5F5EE` |
| Ink / marketing bg | `#0B0D12` |
| Surface elevated | `#141822` |
| Accent | `#5B8CFF` |
| Display | Satoshi |
| UI | Manrope |
| Iconos | `ds-icon` (Lucide + logos oficiales) |

Consumir `--ds-*` / `--ds-marketing-*`. Search → reuse → compose → extend. Evitar look IA genérico (púrpura, cream+serif+terracota, glow spam, card grid vacío, emojis decorativos).

## Stack

Angular 22 standalone, `OnPush`, signals, prerender SSR en marketing. Verificar `npm run build:web` y specs de marketing. `CHANGELOG.md` → `[Unreleased]` si el cambio es product-relevant.

## Principios de composición

1. Una composición por viewport (no dashboard).
2. Marca primero: Agopify es señal hero-level.
3. Hero budget: marca + un H1 + una frase + un grupo CTA + una demo dominante.
4. Sin cards por defecto; card solo si hay interacción.
5. Una job por sección.
6. Ancla visual real (demo de venta), no solo gradientes.
7. Motion con propósito (2–3) + `prefers-reduced-motion`.
8. Mobile-first; CTAs críticos siempre alcanzables.

## Arco de secciones (implementado)

1. Navegación fija con registro, acceso y secciones clave.
2. «Del primer hola al pago»: mensaje y demo interactiva de recomendación, cobro y atención humana en el mismo hero (`#demo`).
3. Problema y resultado: lo que queda asociado a un pedido desde la consola (`#plataforma`).
4. Tienda online desde Crece: editor visual, dominio propio, carrito, cobro y selector de vistas de Selecta, Clásica e Impulso (`#tienda`).
5. Canales, pagos y catálogo externo verificados en código (`#producto`), con los pasos de configuración y publicación (`#como-funciona`).
6. Comparación por límites, preguntas frecuentes, cierre y pie de página.

Planes y FAQ: `marketing-content.ts` (Inicia 29 · Crece 79 featured · Escala 199 · Lidera 549).

## Diagnóstico y dirección

La portada anterior separaba la promesa de su prueba: primero una fotografía grande y luego la interacción. El ejemplo comparte pantalla con el titular: la conversación queda a un lado y el resultado de catálogo, pago o atención humana al otro. La misma compra vuelve en una vista de pedido. La tienda se presenta como otro canal para el mismo catálogo; la comparación por filas aclara dónde está incluida. En móvil se apilan el relato y el ejemplo y se mantienen juntos los límites de cada plan.

Referencias de criterio: presentación del producto y recorrido de compra ([Shopify](https://www.shopify.com/), [Stripe](https://stripe.com/)); interfaz reconocible como evidencia ([Linear](https://linear.app/), [Intercom](https://www.intercom.com/ai-chatbot)); jerarquía y ritmo ([Vercel](https://vercel.com/), [Framer](https://www.framer.com/)); problema de venta por conversación ([Funnelchat](https://funnelchat.com/)). La composición, el caso de compra y la identidad visual son propios de Agopify.

## Criterios de aceptación

- [ ] First viewport = una composición de marca + producto
- [ ] Agopify se reconoce en el logotipo; el hero evita repetir el nombre junto al logo
- [ ] Demo creíble en desktop y mobile
- [ ] Sin capacidades inventadas; la tienda online se incluye a partir de Crece
- [ ] Pricing/FAQ alineados al content canónico
- [ ] Solo tokens DS; Satoshi/Manrope; `ds-icon`
- [ ] CTAs a rutas reales de auth
- [ ] `build:web` + specs marketing OK
- [ ] Parece SaaS listo para vender, preferible al referente de categoría

## Frase guía

No redescores una landing. Construye la cara comercial de un producto que ya cierra ventas — con el craft de Shopify y la identidad propia de Agopify.
