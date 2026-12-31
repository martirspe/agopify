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

`MARKETING_CAMPAIGN_SIMULATION_WORKER_ENABLED` habilita la ejecución automática de simulaciones de campañas programadas. Acepta `true` o `false` y requiere `REDIS_URL`. El valor predeterminado es `false`. El despacho real permanece desactivado.

`MARKETING_AUTOMATION_DOMAIN_EVENTS_ENABLED` habilita el consumo de eventos de dominio y la reanudación de sus esperas simuladas en el worker de Marketing. Su valor predeterminado es `false`. La captura en PostgreSQL está desactivada por defecto. Las pruebas aisladas habilitan el ajuste correspondiente con `SET LOCAL` dentro de la transacción de escritura. Los ajustes son `agopify.marketing_order_events`, `agopify.marketing_cart_events`, `agopify.marketing_anonymous_cart_events`, `agopify.marketing_customer_events`, `agopify.marketing_catalog_events` y `agopify.marketing_conversation_events`, todos con valor `'on'` para activar la captura. El despacho sigue denegado.

`agopify.marketing_segment_events` habilita en PostgreSQL la comparación de instantáneas de audiencia. El inicio del checkout usa `agopify.marketing_anonymous_cart_events` y la asignación de etiquetas usa `agopify.marketing_customer_events`. La programación de fechas exige `MARKETING_AUTOMATION_DOMAIN_EVENTS_ENABLED=true`. Todos los productores están desactivados por defecto.

`MARKETING_CONSENT_EVIDENCE_RETENTION_DAYS` configura el plazo en días para las referencias de evidencia promocional de WhatsApp. Acepta de 0 a 3650. El valor predeterminado 0 desactiva el barrido automático. Consulta [retención y borrado individual](marketing/ARCHITECTURE.md#retención-y-borrado-individual).

Las claves `PAYMENT_CREDENTIALS_KEY`, `CHANNEL_CREDENTIALS_KEY`, `INTEGRATION_CREDENTIALS_KEY` y `TIKTOK_CREDENTIALS_KEY` protegen datos distintos. La activación de TikTok OAuth requiere sus tres claves de cliente y la clave de cifrado propia; consulta [el corte de cuentas existentes](operations/TIKTOK-LIVE.md#corte-de-la-clave-de-cifrado). `PLATFORM_MERCADOPAGO_*` cobra planes de Agopify; los cobros del comercio usan credenciales cifradas por negocio. `SES_REGION` puede diferir de `AWS_REGION`. `CORS_ORIGINS` admite una lista; `PUBLIC_API_BASE_URL` incluye `/api/v1`. Estos nombres conservan conceptos distintos del catálogo MARRSO.

La web principal lee `GA4_MEASUREMENT_ID`, `META_PIXEL_ID`, `META_CAPI_*` y `TIKTOK_PIXEL_ID` solo desde el servicio SSR web en producción. `META_CAPI_ACCESS_TOKEN` y `META_CAPI_APP_SECRET` nunca se entregan al navegador. El desarrollo local no carga esas claves de `.env.example`; las pruebas de la web usan fixtures sintéticos. Los ajustes `SALES_*` de las plantillas muestran los valores predeterminados de sus consumidores y permiten reproducir pruebas locales; un valor privado explícito se conserva cuando se usa para una prueba.

## Corte remoto pendiente

En el VPS, compara los nombres de `/opt/agopify/.env` con la plantilla de producción antes de actualizar. Si el archivo usa nombres retirados, renombra cada clave conservando su valor y elimina duplicados.

| Nombre retirado | Nombre actual |
| --- | --- |
| `CORS_ORIGIN` | `CORS_ORIGINS` |
| `MARKETING_GA4_ID` | `GA4_MEASUREMENT_ID` |
| `MARKETING_META_PIXEL_ID` | `META_PIXEL_ID` |
| `MARKETING_META_CAPI_ACCESS_TOKEN` | `META_CAPI_ACCESS_TOKEN` |
| `MARKETING_META_APP_SECRET` | `META_CAPI_APP_SECRET` |
| `MARKETING_META_GRAPH_VERSION` | `META_CAPI_GRAPH_VERSION` |
| `MARKETING_META_CAPI_TEST_EVENT_CODE` | `META_CAPI_TEST_EVENT_CODE` |
| `MARKETING_TIKTOK_PIXEL_ID` | `TIKTOK_PIXEL_ID` |

`PUBLIC_API_URL` representa un origen. `PUBLIC_API_BASE_URL` incluye `/api/v1`. Conserva el nombre que corresponda al consumidor.

Desde `/opt/agopify`, ejecuta `bash scripts/deploy.sh check`. Verifica las claves de cifrado y el respaldo de la base antes de seguir la [actualización en el VPS](OPERATIONS.md#actualización-y-diagnóstico).

## Frescura del catálogo en Ago

`SALES_EXTERNAL_CATALOG_MAX_AGE_MINUTES` acepta entre 1 y 10 080 minutos y usa 1 440 por defecto. Se aplica al crear un pedido nuevo de Ago con productos vinculados a Integration Core. El valor mide la antigüedad desde la última verificación del producto en la sincronización.
