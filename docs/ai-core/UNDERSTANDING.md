# AI Core — Conversation Understanding

Deterministic layer that interprets the buyer turn **before** catalog search or LLM generation. Source of truth: `apps/api/src/agent-runtime/conversation-understanding.ts` (+ `resolveSalesReference` in `sales-state.ts`).

## Principle

Architecture priority #3: **determinism first** for references, yes/no to closing questions, and quantity. The model must not rediscover the catalog when state already holds a selection.

An explicit purchase or selection of a uniquely identified product already shown takes precedence over browsing its category. Ago asks for quantity when it still needs that detail. For eligible orders in PEN with no connected online provider, Ago displays configured transfer details and sends configured QR images on WhatsApp after the total is confirmed. The team verifies the payment. Playground and shadow preview the method names without exposing bank or QR details.

After Ago asks who a gift is for, a recipient reply opens a short list from the channel's sellable catalog. General product requests in an ongoing conversation show products directly. Phrases such as “haber muéstrame opciones” request a sample, and “ayúdame a ver alternativas” continues browsing while excluding products already shown. Browsing checks availability across batches of published products before reporting an empty result.

If an authorized external inventory check finds fewer units available, Ago offers the lower quantity after accounting for local holds. “Acepto las cantidades” adjusts the pending cart, and a separate confirmation triggers a fresh source check before the order. A payment-link request alone cannot accept the reduced quantity.

The public web guide uses the shared `AiModelRouter` with `public_guide_reply` and its own conversation rules in `console-assistant/public-ago-guidance.ts`. The guide uses the latest exchange to interpret a confirmation and the public plan catalog to compare limits. Buyer conversation state, catalog tools and checkout belong to the sales runtime. The public guide's multi-turn regressions run in `console-assistant.service.spec.ts`.

## Turn pipeline

1. `observeBuyer` — facts, intents, quantity, topic change  
2. `resolveSalesReference` — ordinals, bundle vs unit, color, price extremes, unique name fragments, “ese/este”  
3. `understandBuyerTurn` — pending seller ask, purchase confirmation, declines, option-pick cues  
4. Runtime pins `matches` to the selected/anchored product when buying or in `PRODUCT_SELECTED`  
5. LLM/deterministic reply — prompt forbids re-asking “qué producto buscas” if a product is already chosen  

**Open product need** (`isOpenProductNeed`: “quiero comprar un X”, “busco Y”, “necesito Z”, “quiero ver …”, “muéstrame productos de…”): starts catalog discovery and **releases** a stuck district ask. It must **not** resume a prior pending checkout / remembered district into an order. Singular “muéstrame el producto” is presentation of the current SKU (E5), not a new search. Anaphora checkout (“comprarlo”, “lo quiero”, “dame el link”) stays on the current SKU. A named SKU in the same phrase (“quiero comprar Perfume X”) may enter checkout; quoted shipping still asks confirmation before creating the order.

**Cancel / abandon** (`wantsCancelOrder`: “cancelar el pedido”, “ya no lo voy a comprar”): cancels an unpaid chat order (DRAFT / PENDING_PAYMENT) or hands off if already paid. Must never loop “Ya tienes un pedido pendiente” when the buyer is cancelling or starting a new catalog need.

## Pending seller asks

| Ask | Detected from last agent message |
| --- | --- |
| `prepare_purchase` | “¿te lo preparo/reserve?”, “para la compra”, payment link offer |
| `choose_option` | “¿cuál prefieres?” / “¿cuál te gusta?” |
| `district` | asks for distrito |

Affirmatives (`sí`, `dale`, `sí sólo uno`, `lo quiero`, …) against `prepare_purchase` ⇒ purchase confirmation. Soft declines (`no`, `no gracias después`, `luego`) clear the offer without checkout. Bare `sí` without a prepare-ask does **not** invent a purchase.

While district/checkout is pending, “quiero ver foto” / “muéstrame el producto” still sends the selected product image and re-asks the district — the presentation request is never ignored. FAQ questions use published knowledge. Discount / oferta / cupón questions use **only** active coupons in vigencia (`listActivePublishedDiscounts`) or a catalog sale price (`compareAt`); if none, the agent says there are no published active discounts — never invents %.

**Option selection and checkout (B7):** a product name or ordinal by itself shows a short catalog card. “Quiero el X” / “quiero esa” pins that SKU and asks “¿Te gustaría hacer el pedido?”. If the destination is already known and only the quantity is needed, Ago asks “¿Cuántas unidades te gustaría pedir?” and accepts direct replies such as “3 bolsas” or “2 pares”. A delivery inquiry can prompt for a district or return a quote. A district reply can complete checkout when confirmed purchase lines are already waiting for delivery. Standing alone, it supplies a destination for a quote.

**Shipping and payment blockers (E9).** A known district without a configured rate requires coordination with the team. If pickup is configured, offer it explicitly and keep the selected items and quantities while the buyer chooses. With shipping still unquoted, show the catalog subtotal and hand off before creating the order or a payment link. When the order has a verified total and only payment is unavailable, keep the registered order and hand off with its reference.

## Product references (recommended list only)

- Ordinals: primero…quinto, último (slot-stable if a product was deactivated)  
- Bundle vs unit (cualquier rubro): “el que viene sólo”, “quiero sólo…”, “quiero solo”, “sólo el \<producto\>”, “X solo”, “no quiero el set/pack”, “sin el kit”. Tras rechazar un pack, la búsqueda conserva tokens de familia del set/need (p. ej. línea del nombre) y **no** sustituye la query por un hint genérico de categoría (“perfume”) que devolvería unitarios ajenos. Si el comprador no pidió combo, el pool de recomendación prioriza/deja solo SKUs unitarios cuando existen. Detección de pack por nombre/categoría genérica (`set|kit|pack|combo|paquete|bundle|…`), no por industria.  
- Open product need (“quiero comprar un X”, “busco Y”) **persiste** `requirements.need` desde el primer turno para continuidad standalone y rediscovery.  
- “el más barato / más caro”, “el otro”, color  
- Unique token of the message present in exactly one recommended name (vocabulario del catálogo del tenant)  
- “me interesa / me gusta / prefiero / ese / este” with a single current option or prior selection  
- Seller pick: “cuál me recomiendas de todos”, “cuál es el mejor”, “tú cuál eliges” → keep recommended list, pick the first (best-first), never restart discovery  


Missing IDs never shift an ordinal onto another product.

## Runtime guards

- F3. En fichas con origen, altitud y notas de sabor, Ago lee las notas antes de acortar la descripción y presenta el origen y los sabores en una frase.

- F3. Al pasar de una lista general a una categoría, Ago excluye las referencias ya mostradas en la consulta actual. Solo una invitación explícita a ver más productos permite continuar con un «sí». Las descripciones reúnen los datos de la ficha en frases breves y conservan el nombre comercial, las medidas y el precio publicado.

- A4 y B4. Ago distingue la consulta por una categoría de la preferencia por un producto mostrado. Si una variante ortográfica con s o z identifica una única opción de la lista, conserva su referencia. Ante una objeción de precio, puede mostrar una alternativa relacionada, disponible y de menor precio en la misma moneda.
- B4. «Por ahora no», «solo preguntaba» y «no quiero» cierran la consulta incluso después de una pregunta abierta. Ago libera el borrador de compra, conserva las referencias del catálogo y espera otro mensaje. La cancelación de un pedido registrado requiere una solicitud explícita. «Me avisas» deriva la solicitud de novedades al equipo mediante el flujo de atención humana.

- F4. El primer turno usa la identidad actual del agente y del negocio. Un saludo aislado abre con una pregunta breve sin invocar el modelo. Si hay una consulta, se resuelve en el mismo turno. El texto de bienvenida guardado orienta el tono del modelo y no reemplaza la identidad. Los emojis del runtime se limitan a la presentación y a la confirmación verificada de un pago, según la preferencia del agente.

- F2. A general catalog enquiry opens with one question. An affirmative response to that offer opens a short product page. Category navigation is opt-in and paginated, and a gift enquiry without a recipient gets one focused question.
- F2. A gift preference uses matches from the catalog first and fills the page with available products. An explicit request for alternatives continues with products the buyer has yet to see. A request for available products opens a product page directly.
- A8. A shared family phrase can narrow the previous options to a comparison, with current catalog prices and descriptions in their original order.
- E8. After order creation, payment and delivery follow-ups use the registered order scoped to the tenant and conversation. Province-only confirmations preserve the quoted district. Conflicting delivery details, requested edits, and unverified payment claims go to an operator. Explicit browsing may continue without changing an unpaid order.
- E5. A photo request can use the existing order’s product IDs, including during pending payment. The runtime sends only the referenced image from the tenant catalog and keeps the order state. It says when an image is missing or asks the buyer to identify the product when necessary.
- The payment CTA is issued with a deterministic pending-payment summary. The paid acknowledgement follows the authoritative order status.

- After confirmation, `selectedProduct` / single context product wins over a fresh search.  
- Deterministic empty-catalog fallback must not say “cuéntame qué producto buscas” when a selection exists.  
- Prompt: if `salesState.selectedProduct` is set, continue checkout (quantity / district / confirm), never restart discovery.

## Evaluation

Golden cases in `docs/agent/evals/sales-engine.json` (ordinals, “sí quiero uno”, “sí sólo uno”). Unit specs: `conversation-understanding.spec.ts`, `processing-lanes.spec.ts`, `sales-engine.spec.ts`.

**Training gate (preferred over manual chat):** `npm run train:ai-core` runs the multinicho gap curriculum in `docs/agent/evals/ai-core-training.json` and writes `ai-core-training-report.json`. Add a case there for every new Understanding gap before closing the fix.

## Extending

Add patterns in `conversation-understanding.ts` or `resolveSalesReference` with a focused unit test and a golden case. Prefer deterministic rules for Spanish sales deixis; do not teach the LLM to invent products or prices.

**Training workflow (multinicho):** `.agents/skills/agopify-ai-core-training` — Collect → Diagnose → Deterministic fix → Prompt/validator guard → Golden eval. Gap curriculum in that skill’s `references/gap-matrix.md`. Never ship vertical-only rules.
