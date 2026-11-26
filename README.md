# Agopify

Premium AI Sales Agents SaaS — WhatsApp/Instagram sales agents from greeting to payment.

Authority document: [`PROJECT CONSTITUTION.md`](./PROJECT%20CONSTITUTION.md) · Agent instructions: [`AGENTS.md`](./AGENTS.md)

## Stack

- **Web:** Angular 22 (standalone, signals, zoneless, SSR) + Design System tokens
- **API:** NestJS 11 + Fastify + Prisma + PostgreSQL + JWT/refresh
- **Payments (next):** Mercado Pago via payment provider port

## Structure

```
apps/api     NestJS API (`/api/v1`, Swagger at `/docs`)
apps/web     Angular console + marketing
apps/store   Tienda pública por tenant (SSR, `{slug}.dominio`)
packages/*   Design system, tokens y contratos compartidos
```

## Desarrollo (Docker)

Todo el día a día corre en Docker. No hace falta instalar Node ni Postgres en el host.

### Requisitos

- Docker Desktop (Compose v2) en marcha
- En la raíz del repo: `package.json` y `docker-compose.dev.yml` (para `npm run …`)

### Primer arranque / día a día

```bash
npm run dev
```

Interfaz operativa equivalente: `bash scripts/ops.sh dev setup`, `bash scripts/ops.sh dev up`, `bash scripts/ops.sh dev down`, `bash scripts/ops.sh dev logs` y `bash scripts/ops.sh dev check` (requiere Bash y Node en el equipo de desarrollo).

Eso:

1. Crea o completa `apps/api/.env` desde `.env.example` (secretos locales aleatorios si faltan).
2. Levanta Postgres + API + consola (`web`) + tienda (`store`).  
   `deps` es un one-shot (`npm ci` + Prisma generate) y sale; no queda un contenedor de más corriendo.
3. Aplica migraciones (`0001_init` en base vacía) y arranca Nest / Angular con recarga en caliente.

Cuando `docker compose ps` muestre `api`, `web` y `store` healthy:

| Qué | URL |
|-----|-----|
| Consola | http://localhost:4201 |
| API / health | http://localhost:3100/api/v1/health |
| Swagger | http://localhost:3100/docs |
| Tiendas | http://`{slug}`.localhost:4300 |
| Postgres (host) | `localhost:5432` — usuario/clave/db: `postgres` / `postgres` / `agopify` |

Usa siempre **`localhost`** (no `127.0.0.1` en el navegador): los puertos escuchan en loopback y los enlaces de Docker Desktop redirigen a `localhost`.

### Servicios opcionales

| Comando | Qué añade | Cuándo |
|---------|-----------|--------|
| `npm run dev:redis` | Redis | Recuperación / caché conversion; luego `REDIS_URL=redis://redis:6379/0` en `apps/api/.env` y reinicia el API |
| `npm run dev:all` | Igual que `dev:redis` (la tienda ya va en `dev`) | Alias cómodo |
| Profile `recommendations-vector` | Qdrant | Búsqueda semántica (sin él basta el full-text de Postgres) |

```bash
docker compose -f docker-compose.dev.yml --profile recommendations-vector up -d qdrant
# y en apps/api/.env: QDRANT_URL=http://qdrant:6333
```

### Comandos útiles

```bash
npm run docker:ps      # estado
npm run docker:logs    # api + web (añade store si lo levantaste: npm run docker:logs -- store)
npm run docker:down    # apaga el stack (incluye perfiles)
npm run test:docker    # unit + e2e en DB aislada agopify_test (stack core debe estar up)
```

### Configuración local

La API valida su configuración en `apps/api/src/config/env.validation.ts` antes de abrir el puerto. Compose fija `APP_ENV=development` y `NODE_ENV=development`; CI usa `test` para ambos y Compose de producción usa `production` para ambos. En un futuro staging, usar `APP_ENV=staging` y `NODE_ENV=production`. Una combinación contradictoria detiene el arranque. Los archivos `.env` activos son privados: `apps/api/.env` en desarrollo y `.env` en el VPS; no se copian credenciales entre instalaciones. Los ejemplos versionados son `.env.example` y `.env.production.example`.

Para validar la configuración de la API sin abrir el servidor: `npm run env:check -w @agopify/api` desde la raíz (lee `apps/api/.env`) o `npm run env:check` desde `apps/api`. En producción, Compose suministra las variables y la API valida antes de escuchar. `scripts/deploy.sh` conserva sus comprobaciones de host y Compose. El archivo `.env.production` no forma parte de los comandos documentados.

- Variables: `apps/api/.env` (plantilla: [`.env.example`](./.env.example)). Docker sobrescribe `PORT`, `DATABASE_URL`, `CORS_ORIGINS` y URLs públicas dentro del contenedor.
- El stack de desarrollo no pasa identificadores de medición al servicio web: GA4 y los píxeles de Meta/TikTok permanecen inactivos allí. El `.env` de la raíz lo usa Compose de producción; no sirve para activar medición en `npm run dev`.
- `OPENAI_API_KEY` opcional: sin clave el vendedor usa respuestas deterministas; con clave, playground y canales usan el modelo.
- Meta / Turnstile / Mercado Pago: solo si pruebas esas integraciones (ver comentarios en `.env.example`).

### Flujo habitual de código

- Guardar un archivo recarga API (Nest `--watch`) y consola (`ng serve` con sondeo; necesario en Docker Desktop/Windows).
- Tras cambiar `package.json` / lock: `npm run dev` otra vez para que `deps` rehaga `npm ci`.
- Migración nueva:  
  `docker compose -f docker-compose.dev.yml exec api npx prisma migrate dev --name <snake_case>`
- Una sola vez si vienes del stack Docker antiguo: `npm run docker:clean-legacy` (conserva el volumen de Postgres).
- Puertos distintos de selecta (3000/4200/5433): ambos stacks pueden correr a la vez.

### Usuarios en desarrollo

**No hace falta `create-admin` para usar la consola del negocio.** El registro público en http://localhost:4201 crea el negocio y su `OWNER`. Con eso pruebas vendedor, catálogo, playground, canales, etc.

`create-admin` solo crea **operadores de plataforma** (`SUPERADMIN` / `ADMIN` de Agopify), sesión distinta (`/platform/…`), para el backoffice global — no es el admin del tenant. En local solo si trabajas esa consola:

```bash
docker compose -f docker-compose.dev.yml exec api npm run create-admin
```

Detalle: [`docs/USUARIOS.md`](./docs/USUARIOS.md).

### Smoke rápido tras levantar

1. Consola → **Crear cuenta** (negocio) o login.
2. Completa el vendedor (Empezar / perfil).
3. **Playground** del vendedor: un saludo y una pregunta de catálogo.
4. (Opcional) Canales → simular mensaje entrante → Inbox → pedido / link de pago.

## Producción (Docker)

Guía completa: [`docs/DEPLOY.md`](./docs/DEPLOY.md).

```bash
cp .env.production.example .env   # dominio, CERTBOT_EMAIL y CLOUDFLARE_API_TOKEN
bash scripts/ops.sh prod check
bash scripts/ops.sh prod first             # instalación nueva, solo en /opt/agopify
bash scripts/ops.sh prod update            # instalación existente, solo en /opt/agopify
```

Fotos S3/CloudFront y SES (opcional): Terraform en `infra/terraform/`, guía en [`docs/TERRAFORM.md`](./docs/TERRAFORM.md).

## Build

```bash
npm run build
```
