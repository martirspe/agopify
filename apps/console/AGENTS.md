# apps/console — Angular business console + platform operations

Global rules live in the root `AGENTS.md`. UI/design-system work: `agopify-ui` skill. Visual store editor (`features/store/store-editor.*`, AI copilot, draft/publish): `agopify-store-editor`.

## Structure
- `src/app/core/api/*-api.service.ts`: one HTTP service per API domain (`HttpClient` + `firstValueFrom`, base URL from `environments/`). Console response types are declared in these services; only store types live in `packages/contracts`.
- `src/app/core/auth/`: guard, interceptor (JWT + refresh), auth API.
- `src/app/features/<feature>/<name>.page.{ts,html,scss}`: one routed page per feature, lazy routes in `app.routes.ts`.
- `src/app/layout/console-shell.layout.*`: console shell (sidebar, Ctrl+K palette).
- Every route uses `RenderMode.Client`; private pages never call the API at build time. The console has independent builds and deployment on CONSOLE_HOST. Public marketing/legal pages belong in apps/web; never import source across apps.

## Angular conventions (match existing pages)
- Standalone components, `ChangeDetectionStrategy.OnPush`, `inject()`, signals/`computed`; `effect()` only when unavoidable.
- Built-in control flow (`@if`, `@for` with `track`, `@switch`, `@defer`); no NgModules, no `*ngIf`/`*ngFor`.
- Separate `templateUrl`/`styleUrl` files; no inline styles; no `any`; strict TypeScript.
- RxJS only for real streams (router events, realtime); HTTP calls are awaited as promises like the existing services.
- Filters that are counted, cleared or deep-linked live in the URL query params (inbox and orders already do this).

## Surfaces
- Platform operations (`/platform/*`): independent HttpOnly session, permission-based API; never use merchant session credentials.
- Console (`/app/*`): light, dense, operable; every page has loading, empty, error and success states.

## Verify
- `npm run build:console` (also what `npm run lint` runs for web).
- `npm run test -w @agopify/console` (Vitest; coverage is minimal, so add a spec when logic is non-trivial).
