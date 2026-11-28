# Agopify

Web comercial: `apps/web` (localhost:4200). Consola de negocios y plataforma: `apps/console` (localhost:4201). Tiendas: `apps/store` (localhost:4300). Ver [operación de plataforma y separación de frontends](docs/PLATFORM-OPERATIONS.md).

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
scripts/     Operación, desarrollo y herramientas; ver scripts/README.md
```

## Desarrollo local

Node >= 22 compatible con Angular 22, npm y Docker Desktop (Compose v2).
Ejecuta desde la raíz:

```bash
npm ci
npm run dev
```

El comando prepara la configuración privada de la API, inicia PostgreSQL en Docker,
genera Prisma, aplica las migraciones y carga la taxonomía. Después ejecuta API,
consola y tienda en el host, con logs identificados y recarga nativa sin sondeo de Docker.
Conserva el volumen PostgreSQL existente (agopify_pg). Detén los otros proyectos
antes de arrancar: PostgreSQL conserva el puerto 5432 y la tienda usa 4300. Al pasar a este modo detiene
los contenedores de aplicaciones para liberar sus puertos; no elimina datos.

| Comando | Acción |
|---|---|
| `npm run dev` | Infraestructura y las tres apps locales |
| `npm run dev:api` | Solo API local, con preparación de Prisma y base |
| `npm run dev:web` | Solo consola local |
| `npm run dev:store` | Solo tienda local |
| `npm run dev:redis` | Las tres apps y Redis local en Docker |
| `npm run dev:all` | Las tres apps, Redis y Qdrant |
| `npm run docker:up` | Solo PostgreSQL |
| `npm run docker:down` | Detiene Docker sin borrar volúmenes |
| `npm run docker:logs` | Logs de infraestructura |
| `npm run docker:ps` | Estado de contenedores |
| `npm run dev:docker` | Alternativa: todas las apps en Docker |
| `npm run test:docker` | Unit + e2e con API, PostgreSQL, Redis y Qdrant temporales en red aislada |

Los comandos individuales requieren infraestructura disponible: primero ejecuta
`npm run docker:up`. Ctrl+C detiene los procesos locales; PostgreSQL sigue disponible.
Antes de usar `dev:docker`, detén las apps locales con Ctrl+C.

| Servicio | Dirección |
|---|---|
| Consola | http://localhost:4201 |
| API | http://localhost:3100/api/v1 |
| Swagger | http://localhost:3100/docs |
| Tienda | http://{slug}.localhost:4300 |
| PostgreSQL | localhost:5432 (postgres / postgres / agopify) |

### Configuración y cambios

Contrato de archivos y variables: [`docs/ENVIRONMENT.md`](./docs/ENVIRONMENT.md).

La configuración privada de desarrollo se mantiene en `apps/api/.env`; la raíz
`.env` corresponde a Compose de producción. El lanzador fija APP_ENV/NODE_ENV en
development, las URLs locales, CORS y DATABASE_URL sin reescribir credenciales.
La raíz `.env` conserva la configuración privada de producción para Compose;
`apps/api/.env` conserva la de desarrollo. Son instalaciones distintas y sus
claves de cifrado no se comparten. La medición de la web principal se configura
solo en el `.env` de producción, porque el servidor web local no la carga.
`dev:redis` y `dev:all` fijan REDIS_URL en localhost; `dev:all` también fija QDRANT_URL.
Para procesos individuales puedes pasar `-- --redis` o `-- --vector`.
Con servicios personalizados, usa direcciones accesibles desde el host en las variables
opcionales de `apps/api/.env` (no los nombres internos redis o qdrant).

Tras cambiar dependencias: `npm ci`. Migraciones nuevas: `npm run prisma:migrate -w @agopify/api -- --name <snake_case>`.
Validación de configuración: `npm run env:check -w @agopify/api`.
En modo Docker completo, las migraciones y dependencias se preparan dentro del contenedor.
Logs de apps Docker: `npm run docker:logs -- api web store`.
Las pruebas Docker preparan las dependencias y los secretos locales, aplican las
migraciones en una base temporal y retiran PostgreSQL, Redis y Qdrant al finalizar.
Los e2e se ejecutan en serie para reducir la presión de memoria del entorno local.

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
bash scripts/deploy.sh check
bash scripts/deploy.sh first             # instalación nueva, solo en /opt/agopify
bash scripts/deploy.sh update            # instalación existente, solo en /opt/agopify
```

Fotos S3/CloudFront y SES (opcional): Terraform en `infra/terraform/`, guía en [`docs/TERRAFORM.md`](./docs/TERRAFORM.md).

## Build

```bash
npm run build
```
