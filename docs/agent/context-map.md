# Context map

Jump table from domain to paths. API paths are under `apps/api/src/`, console paths under `apps/web/src/app/`.

| Domain | API | Console / store | Skill |
| --- | --- | --- | --- |
| Auth, tenants, settings | `auth/`, `tenants/`, `common/`, `turnstile/` (Cloudflare Turnstile guard) | `core/auth/`, `features/auth/`, `features/settings/` | security |
| Seller config, playground, quality score | `agents/` | `features/seller/`, `features/get-started/` | implement |
| Sales agent runtime + tools | `agent-runtime/` | — | implement |
| Stateful AI Sales Engine, durable channel inbox, read tools, semantic catalog/FAQ index and evaluation | `agent-runtime/sales-*`, `conversations/sales-gateway.service.ts`; operations `docs/ai-core/AI-SALES-ENGINE.md`; dataset `docs/agent/evals/` | existing Inbox / Playground | implement, data, security; personal `agopify-ai-sales-engine` |
| AI Core (hybrid evolution of sales-engine-v2: multi-model port, migration docs, mode alias `ai-core`) | `agent-runtime/`, `ai-models/`, `docs/ai-core/`; skill `.agents/skills/agopify-ai-core` | Seller / playground unchanged | implement; `agopify-ai-core` |
| AI Core conversation training (Understanding, multinicho gap matrix, golden evals) | `agent-runtime/conversation-understanding.ts`, `sales-state.ts`, `sales-response-validator.ts`, `docs/ai-core/UNDERSTANDING.md`, `docs/agent/evals/`; skill `.agents/skills/agopify-ai-core-training` | Playground / WhatsApp quality | `agopify-ai-core-training` + implement |
| Knowledge (FAQs, journeys) | `knowledge/` | `features/seller/` | implement |
| WhatsApp + Instagram chat channels (hub Canales) + Meta webhook + dual onboarding | `channels/` (`whatsapp-signup.service.ts`, `whatsapp-manual.service.ts`, `meta-signup.client.ts`); Instagram connect in `integrations/`; guide `docs/operations/WHATSAPP-ONBOARDING.md` | `features/channels/` (hub + WhatsApp), `features/instagram/` (panel), `features/integrations/` | security, data, ui |
| Inbox / conversations | `conversations/` | `features/messages/` | implement |
| TikTok LIVE sales, liquidation and reservations | `live/`, `checkout/`, `orders/settlement.ts` (stock transfer/payment); official OAuth adapter in `live/tiktok-*` | `features/live/`, integration registry; store universal `/live-checkout`; guide `docs/operations/TIKTOK-LIVE.md` | implement, data, security, ui; personal `agopify-tiktok-live` |
| WhatsApp service appointments | `appointments/` and `conversations/sales-gateway.service.ts` | `features/appointments/` in Console and buyer WhatsApp; [pilot](../ai-core/RESERVATIONS_PILOT.md) | ai-core, implement, data, security, ui |
| Catalog, sets, inventory, photo upload, catalog package import/export (`catalog-import.ts`, `catalog-export.ts`, `catalog-import.service.ts`) | `catalog/` | `features/catalog/` (`catalog-import.page`, `catalog-package.ts`, products export ZIP/CSV), `features/inventory/` | implement |
| Classification and variant combinations | `catalog/catalog-classification.ts`, `catalog/variant-options.ts`; optional `CatalogCategory` hierarchy and JSON schemas; audit `docs/reviews/CATALOG-COMMERCE-AUDIT.md` | `features/catalog/variant-combinations.ts`, progressive product editor; store `core/checkout-context.ts` | implement, data, security, ui |
| Orders + payments (flow B) | `orders/`, `payments/`, `checkout/` | `features/orders/`, `features/payments/`, commerce panel in `features/messages/` | security |
| Cart recovery and behavioral recommendations | `conversion/` (recovery outbox/worker, affinity ranking and optional Qdrant indexing) | console `features/store/conversion-settings.component.*`; store `components/{cart-recovery,recommendations}.component.*`; guide `docs/commerce/CONVERSION.md` | implement, data, security, aws, ui |
| Coupons | `coupons/` | `features/coupons/` | implement |
| Shipping, ubigeo, courier rates (business-wide, not gated by the store add-on) | `shipping/` (settings API), `storefront/shipping.ts` (pricing), `agent-runtime/delivery-plan.ts` (agent quote), `ubigeo/` | console `features/shipping/`; store `core/shipping.ts`, checkout pages | implement |
| Buyer notifications and return after paying (flow B) | `orders/order-notifications.service.ts`, `channels/channel-messenger.service.ts`, back URLs in `payments/payments.service.ts` | public `features/payment-result/` (`/payment/:state`) | security |
| Plans, limits, prepay, chat packs, AI cap (flow A) | `billing/` (`plan-catalog.ts` is the single source of prices and limits) | `features/billing/` | security |
| Plan integrations (web store add-on, custom domain, pixel/GA4, Instagram, team; dependencies in `INTEGRATION_REQUIRES` pause, never turn off, the dependent) | `integrations/` (state, custom domain + Cloudflare for SaaS), `team/`, `channels/` (Instagram); store gate in `storefront/storefront-public.service.ts` and `storefront.service.ts` | `features/integrations/` (activation + `integration-gate`), `features/{domain,tracking,instagram,team}/`, `features/auth/invite.page`, sidebar from `core/integrations/`; store `core/analytics.service.ts`, `components/consent-banner` | security |
| Commerce Integration Core (external Magento/Woo/… catalog sync; distinct from plan `integrations`) | `commerce-integrations/`; architecture `INTEGRATION_CORE_ARCHITECTURE.md`, gap `docs/architecture/INTEGRATION_CORE_GAP_ANALYSIS.md` | `features/commerce-integrations/`, marketplace cards in `features/integrations/` | implement, data, security |
| Metrics | `metrics/` | `features/metrics/` | implement |
| Tenant store | `storefront/` | console `features/store/`; app `apps/store/`; types `packages/contracts/` | implement |
| Store themes, release compatibility and updates | `storefront/{theme-release,store-templates,storefront-editor.service}.ts`; registry/contracts/schemas `packages/themes/`; guide `docs/themes/THEMES.md`, audit/report `docs/THEMES-{AUDIT,REPORT}.md` | compiled renderers `apps/store/src/app/templates/{classic via features,selecta,stride}/`; picker/manager/editor `features/store/`; SDK `scripts/{create-theme,theme-check,seal-theme-releases,build-theme-catalog}.mjs` | implement, ui, storefront-premium, data, security |
| Visual store editor (draft/publish, AI copilot) | `storefront/{storefront-editor,storefront-ai,store-templates,store-ai-text,store-ai-image}.ts` (`templateDraft`) | console `features/store/store-editor.page.*` + `template-editor.ts`; store `core/store-editor.ts` (postMessage bridge + directives) | store-editor, ui, security |
| Console assistant (memory + chat history per user×tenant) | `console-assistant/` + Prisma `ConsoleAssistantPreference` / `ConsoleAssistantConversation` | `core/api/console-assistant-api.service.ts`, `layout/console-assistant-layout.service.ts` (global float + dock host), `features/get-started/home-assistant.panel.*` | store-editor, data, security |
| Design system | — | `packages/ui/`, `packages/design-tokens/`, `apps/web/src/styles.scss`, semantic console utilities in `apps/web/src/tailwind.css`; acceptance scope in `docs/reviews/CONSOLE-UX-AUDIT.md` | ui |
| Marketing landing (commercial site) | — | `apps/web/src/app/features/marketing/`; brief `docs/product/MARKETING-LANDING-BRIEF.md` | ui |
| Schema / migrations | `apps/api/prisma/` | — | data |
| AWS media (S3 + CloudFront) and email (SES) | `catalog/media.service.ts`, `checkout/order-email.service.ts`, `config/env.validation.ts`, `infra/terraform/` (Terraform: bucket + CloudFront + SES + IAM + Cloudflare DNS) | — | aws |
| Docker / deploy | `Dockerfile`, `docker-compose.yml` (prod), `docker-compose.dev.yml`, `docker/nginx/`, `scripts/dev/docker.mjs`, `scripts/{deploy,bootstrap-host,backup,restore-backup}.sh`, `.env.production.example`, guide `docs/OPERATIONS.md` | — | — |

## Discrepancies

- El roadmap señala la medición de envío desplegado como siguiente paso operativo. El historial de WhatsApp ya proyecta comprobantes firmados y conserva los 200 mensajes más recientes. La medición con réplicas y proveedores reales queda pendiente de un entorno representativo.

- El catálogo de temas conserva rubros editoriales en los manifiestos. La selección, publicación y render de Tienda web admiten todos los rubros y solo aplican las comprobaciones técnicas del release.

- Marketing conserva el acceso directo desde Crece cuando la API habilita la función, mientras la navegación omite el enlace para ese plan según `ConsoleShellLayout` y su prueba de navegación.

- Billing ofrece una prueba de 7 días de Inicia con sus mismos límites e integraciones, según `TRIAL_LIMITS` y `TRIAL_PLAN` en `apps/api/src/billing/plan-catalog.ts`. La constitución describe una prueba de Crece con cuota reducida.

- La brecha de identidad de §§47–49 se actualizó tras confirmar el vínculo verificable y revocable en `CustomerIdentityService` y su proyección en Mensajes. La memoria sigue perteneciendo a cada hilo.
- Clientes proyecta los pedidos web sin conversación como fichas independientes hasta que un administrador confirma un vínculo en `CustomersService`. Las coincidencias exactas de contacto solo generan sugerencias. Las decisiones se registran por negocio y par de pedidos.

- El apartado «Orders» de la constitución incluye Kanban. La consola usa una tabla en escritorio y una lista compacta en móvil.

- La auditoría inicial de `AI-SALES-ENGINE.md` describe el ingreso de WhatsApp antes del soporte de voz. El flujo actual de audio está documentado en su sección «Mensajes de voz de WhatsApp».

- La expectativa anterior de portada en `store-editor-ai.e2e-spec.ts` omitía `mode`. El DTO y el controlador conservan `rewrite` como valor predeterminado.

- En `theme-lifecycle.e2e-spec.ts`, elegir Stride desde ajustes prepara la versión vigente del catálogo. El recorrido de alta usa esa selección al importar su muestra; las actualizaciones históricas se prueban por separado con versiones fijadas.

- `conversion-isolation.e2e-spec.ts` asumía que `PUBLISHED` y la integración `store` bastaban para publicar. La ruta también exige un plan elegible en `storefront-availability.ts`; los fixtures declaran Crece.

- La sección 4.4 de la hoja técnica se corrigió tras contrastarla con `auth/jwt.strategy.ts`. El rol proviene de la membresía vigente y los tokens con `sid` requieren sesión activa.

- La tabla §2 de `INTEGRATION_CORE_GAP_ANALYSIS.md` precede a `commerce-integrations/`. Registry, normalizador, escritura de catálogo, sincronización y webhook ya tienen implementación. Verificar el adaptador y la capacidad concretos antes de ampliar el módulo.

- La auditoría histórica de AI Core de octubre sitúa la consola en `apps/web` y los proveedores en `agent-runtime/models/`. En el árbol actual se encuentran en `apps/console` y `apps/api/src/ai-models/`. Para trabajo nuevo consultar la [matriz vigente](../architecture/AGOPIFY_ARCHITECTURE_GAP_ANALYSIS.md).

- La consola de negocio y Operaciones usa Inter variable local para UI y títulos; la sección Identidad visual de la constitución recoge Manrope y Satoshi para la marca.

- La consola aplica un radio de 12 px a las tarjetas densas mediante `console-scope`; Inicio usa el radio de 20 px de `--ds-console-home-card-radius`.
- The local runner starts API, marketing, console and store. Prisma deploy applies `0001_init` plus subsequent migrations. The test runner cleans up PostgreSQL and Qdrant but can leave test Redis active.
- La bandeja conserva el estado de IA al enviar un mensaje manual. El operador toma el control con «Pausar IA» y el gateway verifica esa pausa antes de reservar o responder. Las referencias anteriores a la pausa automática al escribir describen otro comportamiento.
- El router de modelos vive en `apps/api/src/ai-models/` y atiende a Ventas, Ago Asistente y Ago Guía. El mapa inicial de `docs/ai-core/REPOSITORY_AUDIT.md` conserva la ubicación anterior bajo `agent-runtime/models/`.
- Ago Guía tiene una ruta pública limitada por frecuencia para orientación comercial. Para cobros de pedidos, `PaymentsService` resuelve la cuenta de Mercado Pago del negocio y el simulador se limita a entornos fuera de producción. Estos flujos actualizan el alcance público y la descripción del token de plataforma de la skill `agopify-security`.

- Account password setup/change/reset and password registration now use versioned native scrypt to support 15–128 Unicode characters without bcrypt truncation; legacy bcrypt (including invitation/operator creation) remains verifiable. The data skill’s bcrypt-only guidance predates this compatibility path.

- Frontends are now independent: apps/web owns marketing/legal; apps/console owns business/auth/platform operations. Older console paths under apps/web refer to apps/console. Platform roles can also be managed by an authenticated Superadmin via the audited API; create-admin remains bootstrap/recovery.

- Billing trials use Inicia (`START`) for seven days with Inicia limits; the constitution's Crece trial description is outdated. Existing unpaid trials resolve as Inicia without changing their expiry or paid plans.

- Business console routes live at the root (`/products`, `/orders`, `/profile`), despite older `/app/*` examples. Auth return paths now follow the executable route table. Browser sessions restore through an HttpOnly refresh cookie, with in-memory access tokens and passwordless email codes; existing API clients retain their bearer/refresh response contract.

- El brief comercial usa `#C8F542` como acento de campaña de la landing; el token global de marca sigue siendo `#CCFF00` según el sistema compartido.

- Consola chrome: page actions live in `ds-page-header` `[dsPageActions]` (right); dark capsule is only `ds-save-bar` when dirty. `ds-action-bar` defaults to dock.

- Console `/app` uses a dark rail (`#0a0a0a`), light nav text, white rounded frame 16px, 13px page titles, Inter and flat bordered cards, with Agopify brand primary `#CCFF00`. Marketing and tenant store keep full Agopify identity. Identifiers, classes and product names must not copy competitor admin chrome.
- AI Core architecture docs describe a greenfield multi-provider brain; the repository already ships that substrate as `sales-engine-v2` / mode alias `ai-core`. Evolve `agent-runtime` in place — do not add a parallel Nest app or duplicate commerce services. Multi-model beyond OpenAI remains incremental (`ai-models/`).
- Constitution pause-on-human-reply: Inbox no longer pauses the sales agent when an operator sends a free-form message or template. `agentEnabled` flips only via «Pausar IA» / «Reactivar IA» (and optional pause-on-handoff). Engine turn failures mark the thread unattended for review without pausing the agent.
  - An operator reply cancels scheduled payment reminders in the thread. The reminder policy also rejects consent that predates the recorded intervention.
- All storefront renderers use `/tienda` as the public product-discovery route. The sitemap, editor menu and sales-agent links use that canonical path; the store server issues permanent redirects from previously shared URLs without duplicate page renderers. Technical catalog identifiers still describe inventory and search internals.
- WhatsApp supports Embedded Signup v4 and customer-owned apps with encrypted credentials and connection-scoped signed callbacks. Manual mode requires a registered Cloud API phone and confirmed app webhook; it does not bypass provider approvals or initiate coexistence. Legacy production connections remain readable until reconnection. Coexistence depends on Meta eligibility/configuration, not a merchant-selected label.
- Billing overview currentPlan has no prepay array; only plans contains period prices. The console contract now reflects this and resolves current-plan renewal prices from the catalog.
- The user's compact-sidebar refinement sets 30 px navigation rows for desktop fine pointers; mobile/coarse-pointer navigation retains the 44 px DS touch floor. The density value lives in `packages/design-tokens`, with a single Tailwind composition for expanded and collapsed navigation.
- Console information architecture uses a 200 px global operations sidebar and 224 px contextual sidebars for Store and Settings. Business administration and team remain under Settings; Shipping, payments, channels and integrations are direct operational destinations, while plan access belongs to the account menu/header.
- The product editor now uses the user's requested continuous main/aside composition rather than the previous four-step presentation; catalog contracts and variant/set validation are unchanged. Console chrome follows the supplied visual references with Agopify tokens; `docs/reviews/CONSOLE-UX-AUDIT.md` records rendered coverage.
- LIVE campaigns now exist in `live/` and use tenant-owned durable analytics events; they do not provide general marketing campaigns. Login Kit does not grant LIVE comment/reply access. Real-time LIVE reuses authenticated inbox SSE with durable event/stock polling, and expiration reuses the checkout sweep.
- Webhooks (Meta, Mercado Pago) are processed synchronously in the request; queues/DLQ are PLANNED.
  - AI Sales Engine v2 now durably captures WhatsApp/Instagram text and generates/sends asynchronously with PostgreSQL inbox/outbox plus Redis leases. Legacy channel mode and payment webhooks remain synchronous; ambiguous sends require human review rather than automatic retry.
- Rate limiting covers store checkout endpoints and auth login/register (`apps/api/src/rate-limit/`); webhooks and AI endpoints are not limited yet (PLANNED). Login, sign-up and store checkout also require a Cloudflare Turnstile token when `TURNSTILE_SECRET_KEY` is set (`apps/api/src/turnstile/`, widget `ds-turnstile` in `packages/ui`); coupon preview and order actions rely on the rate limit and the order capability token.
- Product photos (`catalog/media.service.ts`) go to S3 + CloudFront with `MEDIA_STORAGE=s3`, or to the local volume (`UPLOADS_DIR`, default); the `/media/:file` route keeps serving pre-S3 uploads. Uploads are normalized to WebP with `sharp`; unused S3 photos are deleted on product update/delete. AVIF variants (on-the-fly service behind CloudFront) are PLANNED. AWS setup: `agopify-aws` skill.
- Order emails (`checkout/order-email.service.ts`) send through Amazon SES (default) or Resend when `EMAIL_MODE=live`; SES bounce/complaint SNS processing is PLANNED (rely on the SES account suppression list).
- Constitution modules `campaigns`, `analytics`, `coach` do not exist; `metrics` is the analytics module. The `integrations` API module covers plan features only. External e-commerce connectors live in `commerce-integrations/` (Integration Core); Magento and WooCommerce are the first connectable adapters; other platforms may appear as registry-mapped stubs.
- Business access tokens resolve the current tenant/user membership on every authenticated request; removal denies access and role changes apply without waiting for token expiration. Refresh tokens are also revoked by team changes.
- Constitution layering (Domain/Application/Infrastructure; `shared`/`design-system` folders in web) is not how the code is organised: API is controller → service → Prisma per module; the design system lives in `packages/`.
- Buyer payments (flow B) use per-tenant encrypted Mercado Pago credentials (`payments/merchant-accounts.service.ts`); without them the store runs in simulator mode.
- `docs/commerce/plan-tienda-web.md` is a proposal written before `apps/store` existed; when it disagrees with the code, the code wins.
- Shipping settings are business-wide (console `/settings/shipping`, used by the agent and the store) but their columns still live on the `Storefront` row, created on first use by `storefront/storefront-row.ts`.
- CI builds API, web and store, installs the lockfile with `npm ci`, and runs API unit, theme/schema/runtime, console and store Angular tests. API/database E2E remains local Docker verification on the isolated test database.
- Product and Selecta home purchase buttons add to the saved cart and await persistence before checkout. Explicit direct-selection URLs and LIVE checkout remain route-scoped.
- Constitution catalog “disponibilidad booleana” is implemented as `Product.status` (DRAFT/ACTIVE/ARCHIVED) plus per-channel `ProductChannelListing` (STORE/WHATSAPP/INSTAGRAM). Public/agent `isAvailable` is computed sellability; merchant collection labels are `Collection` + denormalized `Product.categories`.
- Themes v1 are declarative packages over reviewed compiled platform renderers, with pinned ABI/releases and additive migration; no arbitrary plugin execution or free-form page builder. Legacy built-in content keys remain shared across presentations; snapshots without identity cannot reconstruct their original template. See `docs/themes/THEMES.md`.

- Conversion uses Redis/BullMQ for recovery and optional Qdrant for catalog affinity; PostgreSQL remains authoritative. PostGIS is not used: neither recovery nor recommendations needs geolocation. Webhook ingestion remains synchronous.
