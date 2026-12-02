# apps/api — NestJS API

Global rules live in the root `AGENTS.md`. Data work: `agopify-data` skill. Auth/webhooks/payments/channels: `agopify-security` skill.

## Structure
- One Nest module per domain: `src/<domain>/{<domain>.module,.controller,.service}.ts` + `dto/`. New modules are registered in `src/app.module.ts`.
- Existing domains: `auth`, `tenants`, `agents` (+ playground, quality score), `agent-runtime` (sales agent + tools), `knowledge`, `catalog` (+ sets with shared stock in `orders/stock.ts`, inventory, photo upload), `channels` (Meta WhatsApp), `conversations`, `orders`, `payments`, `billing` (plans + limits), `metrics`, `storefront`, `coupons`, `checkout` (web store orders + Mercado Pago), `ubigeo` (INEI districts in `data/`, rebuilt with `scripts/compile-ubigeos.mjs`), `rate-limit`, `turnstile` (Cloudflare Turnstile guard + `@Turnstile(action)`), `platform` (Agopify staff: SUPERADMIN/ADMIN, separate sessions, audit log, `create-admin` CLI), `health`.
- Layering is controller → service → `PrismaService`. There is no repository or domain layer; do not introduce one for a single feature.

## Invariants
- Controllers stay thin and never inject `PrismaService`. They pass `user.tenantId` from `@CurrentUser()` as the first service argument.
- `JwtAuthGuard` is global (`APP_GUARD` in `auth/auth.module.ts`). Anonymous routes need `@Public()` and must verify the caller themselves (signature, preview token, host).
- Platform (cross-tenant) routes use `@PlatformPermissions(...)` from `platform/platform-permissions.decorator.ts`, never role checks, business tokens or `MembershipRole`. Permissions and the role map live in `platform/platform-permissions.ts`: add a permission there before using it, and keep money (`billing.grant`), operators, credentials and deletion out of `ADMIN`. Platform tokens are rejected on business routes and vice versa; platform roles are bootstrapped by `create-admin` and subsequently managed by Superadmin through the audited platform API, and platform actions are recorded with `PlatformAuditService` (no PII in metadata).
- Global `ValidationPipe` uses `whitelist` + `forbidNonWhitelisted` + `transform`: every body/query field needs a class-validator DTO or the request is rejected.
- Controllers carry `@ApiTags`; authenticated ones `@ApiBearerAuth()`. Swagger is the public API contract.
- New env vars: add to `src/config/env.validation.ts`, `.env.example` and `.env.production.example` with placeholder values only.
- Payment providers implement `payments/payment-provider.port.ts`; orders and billing never call a vendor directly. Mock provider is used when Mercado Pago credentials are empty.
- Sales agent / AI Core: `agent-runtime/` (durable path via `conversations/sales-gateway.service.ts`). LLM access goes through `AiModelsModule` in `ai-models/` (`AiModelRouter` + OpenAI adapter), shared with Ago; tools read catalog truth through `sales-agent-tools.service.ts`; deterministic fallback when the model is unavailable. Docs: `docs/ai-core/`, `docs/ai-core/AI-SALES-ENGINE.md`. Ago runs in `console-assistant/` with separate permissions.
- Public store payloads are typed in `packages/contracts`; change the contract and `storefront-mapper.ts` together.

## Tests
- Unit: `src/**/*.spec.ts` next to the source (jest `rootDir: src`). E2E: `test/*.e2e-spec.ts` (`test/storefront-isolation.e2e-spec.ts` is the tenant-isolation reference).
- Focused local unit tests: `npm run test -w @agopify/api -- <file-pattern>`. With `npm run dev:docker`, `docker compose -f docker-compose.dev.yml exec api npx jest <file-pattern>` is also available.
- Full suite: `npm run test:docker`. Build: `npm run build:api`.
