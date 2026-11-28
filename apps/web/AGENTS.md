# apps/web — Commercial website

Public Angular marketing and legal pages, SSR/prerender on the bare domain. No login forms, private feature routes, session clients or merchant interceptors. Authentication and business/platform consoles belong in apps/console; public CTAs use environment.consoleUrl.

Use shared @agopify/ui and design tokens, standalone OnPush components, signals, built-in control flow, semantic HTML and accessible native controls. Preserve marketing SEO, consent and server-only CAPI secrets. No source imports across applications.

Verify: npm run build:web and npm run test -w @agopify/web -- --watch=false.
