# Entorno de Agopify

## Frontends independientes

`apps/web` sirve marketing en localhost:4200 y `apps/console` las sesiones de negocio/plataforma en localhost:4201. `CORS_ORIGINS` continúa apuntando al origen de consola. Ago llama a su ruta pública en el mismo origen. El proxy de desarrollo usa localhost:3100 y Compose fija `AGO_DEV_API_ORIGIN` para llegar al servicio API interno. Nginx publica esa ruta en producción. Compose dirige el sitio comercial y consola a servicios independientes; `PUBLIC_CONSOLE_URL` se fija en el proceso SSR web para redirigir enlaces antiguos. Las URLs de CTAs se definen en los entornos Angular.

## Archivos y consumidores

| Archivo | Uso |
| --- | --- |
| `.env.example` | Plantilla de desarrollo del API; `npm run dev` crea `apps/api/.env` y genera claves locales vacías. |
| `apps/api/.env` | Único archivo privado del API local; Nest lo carga desde su directorio. |
| `.env.production.example` | Plantilla autónoma para `/opt/agopify/.env`. |
| `.env` | Archivo privado de Compose de producción en cada instalación; `deploy.sh`, API y servicios del stack lo consumen. |

No se usa `.env.production`: el archivo local duplicado se consolidó en `.env`. Los valores de desarrollo y producción pertenecen a instalaciones distintas. Los archivos privados están ignorados por Git; no copies claves de cifrado entre instalaciones.

## Modos y validación

`scripts/dev/local.mjs`, Compose y CI fijan `APP_ENV` y `NODE_ENV`. Producción usa ambos en `production`; staging, si se habilita, usa `APP_ENV=staging` y `NODE_ENV=production`. Las plantillas no fijan el modo. El esquema del API está en [`apps/api/src/config/env.validation.ts`](../apps/api/src/config/env.validation.ts); comprueba formato, grupos condicionales y nombres retirados antes de atender tráfico.

Desde la raíz, ejecuta `npm run env:templates:check` para comprobar nombres, duplicados, secretos activos y grupos de las dos plantillas. Para el archivo privado local, ejecuta `npm run env:check -w @agopify/api`. En el VPS, `bash scripts/deploy.sh check` valida la configuración de Compose antes de desplegar; `update` comprueba además el corte de la clave TikTok. Los secretos no aparecen en las salidas de estos controles.

Compose deriva `DATABASE_URL`, `CORS_ORIGINS`, `PUBLIC_API_BASE_URL` y `STOREFRONT_URL_TEMPLATE` en producción. El lanzador local fija las versiones accesibles desde el host. `STORE_API_URL`, `STORE_ALLOWED_HOSTS` y `STORE_EDITOR_ORIGIN` pertenecen al SSR de tienda y los fijan los lanzadores o Compose. Los límites `*_MEMORY_LIMIT` y `*_NODE_OPTIONS` son ajustes del host productivo, no secretos de API.

## Proveedores y nombres

Las claves `PAYMENT_CREDENTIALS_KEY`, `CHANNEL_CREDENTIALS_KEY`, `INTEGRATION_CREDENTIALS_KEY` y `TIKTOK_CREDENTIALS_KEY` protegen datos distintos. La activación de TikTok OAuth requiere sus tres claves de cliente y la clave de cifrado propia; consulta [el corte de cuentas existentes](TIKTOK-LIVE.md#corte-de-la-clave-de-cifrado). `PLATFORM_MERCADOPAGO_*` cobra planes de Agopify; los cobros del comercio usan credenciales cifradas por negocio. `SES_REGION` puede diferir de `AWS_REGION`. `CORS_ORIGINS` admite una lista; `PUBLIC_API_BASE_URL` incluye `/api/v1`. Estos nombres conservan conceptos distintos del catálogo MARRSO.

La web principal lee `GA4_MEASUREMENT_ID`, `META_PIXEL_ID`, `META_CAPI_*` y `TIKTOK_PIXEL_ID` solo desde el servicio SSR web en producción. `META_CAPI_ACCESS_TOKEN` y `META_CAPI_APP_SECRET` nunca se entregan al navegador. El desarrollo local no carga esas claves de `.env.example`; las pruebas de la web usan fixtures sintéticos. Los ajustes `SALES_*` de las plantillas muestran los valores predeterminados de sus consumidores y permiten reproducir pruebas locales; un valor privado explícito se conserva cuando se usa para una prueba.

## Corte remoto pendiente

Antes de actualizar cada VPS, compara solo los **nombres** de `/opt/agopify/.env` con `.env.production.example`, comprueba que no haya duplicados ni `CORS_ORIGIN` o prefijos `MARKETING_*` retirados, conserva cada valor al renombrar y ejecuta `bash scripts/deploy.sh check`. Verifica allí las claves de cifrado y el backup de la base antes de `update`. La configuración remota, Docker Engine, restauración y salud posterior no quedan verificados por las pruebas locales.
