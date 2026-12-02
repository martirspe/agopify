# Integraciones en producción

Usa la [guía operativa](../OPERATIONS.md#producción) para aplicar la configuración en el VPS. Para medios S3/CloudFront y correo SES, consulta [Terraform](TERRAFORM.md).

## Canales y webhooks

El alta autónoma de WhatsApp requiere Embedded Signup y los permisos indicados en la [guía de incorporación de WhatsApp](WHATSAPP-ONBOARDING.md).

Registra los webhooks desde la cuenta del proveedor:

- Meta (WhatsApp): `https://app.agopify.com/api/v1/webhooks/meta/whatsapp` con `META_VERIFY_TOKEN`.
- Mercado Pago (cobro de planes): `https://app.agopify.com/api/v1/webhooks/billing/mercadopago`, evento Order (Mercado Pago). Detalle en [Mercado Pago](#mercado-pago).
- Meta (Instagram): en la app de Meta, producto Instagram → Webhooks, URL `https://app.agopify.com/api/v1/webhooks/meta/instagram` con `META_VERIFY_TOKEN`, campo `messages`. Firma con `INSTAGRAM_APP_SECRET` (si falta, usa `META_APP_SECRET`).

## Mercado Pago

Hay dos configuraciones separadas que nunca se mezclan: el cobro de los planes de Agopify (lo que cada negocio te paga a ti) y el cobro de cada tienda (lo que el comprador le paga al negocio).

| | Planes de Agopify | Tienda de cada negocio |
|---|---|---|
| Cuenta de Mercado Pago | La tuya | La del negocio |
| Credenciales | `.env` (`PLATFORM_MERCADOPAGO_*`) | Consola del negocio → Cobros (cifradas en la base) |
| Webhook | `https://app.agopify.com/api/v1/webhooks/billing/mercadopago` | `https://app.agopify.com/api/v1/webhooks/mercadopago/{tenantId}` |
| Eventos | Order (Mercado Pago) | Order (Mercado Pago) y Pagos |
| Dónde se paga | En la consola, en Planes (tarjeta o Yape) | En la tienda, en la página del pedido (tarjeta o Yape); los links que envía el agente por chat abren Mercado Pago |

**Planes de Agopify.** El negocio paga sin salir de la consola: el formulario de tarjeta (Card Payment Brick) y Yape de Mercado Pago se muestran en Planes, y la API cobra con la Orders API en tu cuenta. En tu aplicación de Mercado Pago:

1. Tus integraciones → Credenciales: copia el Access Token a `PLATFORM_MERCADOPAGO_ACCESS_TOKEN` y la Public Key a `PLATFORM_MERCADOPAGO_PUBLIC_KEY`. Las credenciales de prueba también empiezan por `APP_USR-`: usa las de prueba o las de producción, pero las dos del mismo ambiente que el webhook.
2. Webhooks → Configurar notificaciones: URL `https://app.agopify.com/api/v1/webhooks/billing/mercadopago`, evento **Order (Mercado Pago)**. Guarda y copia la clave secreta a `PLATFORM_MERCADOPAGO_WEBHOOK_SECRET`.
3. `bash scripts/deploy.sh update`.

Sin las tres variables, comprar un plan pagado no está disponible en producción; el deploy falla si hay Access Token y clave secreta pero falta la Public Key. Para probar con credenciales de prueba, paga con las tarjetas de prueba de Mercado Pago (titular `APRO` aprobado, `OTHE` rechazado) o con Yape usando el celular `111111111`.

**Tiendas.** En el servidor solo hace falta `PAYMENT_CREDENTIALS_KEY`, que el primer deploy genera y que cifra las credenciales de cada negocio. No la cambies después: las cuentas ya conectadas dejarían de poder descifrarse. Cada negocio hace el resto desde su consola, en Cobros:

1. Crea una aplicación en su propia cuenta de Mercado Pago (debe ser de Perú).
2. Pega su Access Token y su Public Key.
3. En Webhooks de su aplicación pega la URL que muestra la consola (`…/webhooks/mercadopago/{tenantId}`), marca **Order (Mercado Pago)** y **Pagos**, guarda y pega la clave secreta en la consola.

Sin la clave secreta del webhook, la tienda no ofrece pago con tarjeta o Yape aunque el token sea válido.

En los dos casos el backend verifica la firma `x-signature`, ignora notificaciones repetidas y vuelve a consultar el estado real en Mercado Pago antes de marcar algo como pagado.

## Dominios propios de las tiendas (opcional)

Sin esto la integración «Dominio propio» aparece como «Próximamente» en producción.

1. Cloudflare → `agopify.com` → SSL/TLS → Custom Hostnames: activa Cloudflare for SaaS.
2. Crea `A customers` → IP del VPS **con nube naranja** y ponlo como Fallback Origin. Modo SSL de la zona: **Full** (el VPS responde con su certificado comodín).
3. En `.env`: `CLOUDFLARE_SAAS_ZONE_ID` (ID de zona), `CLOUDFLARE_SAAS_API_TOKEN` (token con `SSL and Certificates · Edit` sobre la zona) y `CUSTOM_DOMAIN_CNAME_TARGET=customers.agopify.com`.
4. `bash scripts/deploy.sh update`: el nginx del VPS pasa a aceptar cualquier dominio y lo envía a la tienda, que solo responde a dominios verificados.
5. Turnstile: añade el dominio de cada tienda a los hostnames del widget o el checkout en ese dominio fallará la verificación.

## Cargar el catálogo de una tienda real

No uses los scripts `apps/api/scripts/seed-*.mjs` en producción: copian fotos al disco del contenedor y se saltan el límite del plan.

1. Crea el negocio desde el registro normal y deja el plan con cupo suficiente (por ejemplo, Crece para hasta 100 productos).
2. En la consola: Productos → Exportar paquete (ZIP con `catalog.json` + fotos) si necesitas respaldo antes de un reset; o Importar catálogo arrastrando la carpeta del paquete (`catalog.json` + `images/`; Selecta está en `apps/api/seed-data/selecta`).
3. Revisa la vista previa (creados, actualizados, sin publicar, avisos), marca «Aplicar los ajustes de tienda del paquete» si quieres plantilla y envíos, e importa. Las fotos se suben a S3 y nada se guarda si falla.

Para volver a importar cuando cambie el catálogo, usa la misma carpeta: solo se suben las fotos nuevas y se respetan el precio, el stock y la publicación cambiados en la consola, salvo que elijas actualizarlos.

## Medición de la web pública y Meta CAPI (opcional)

Estas variables se configuran en el `.env` privado del VPS (`/opt/agopify/.env`), que lee Compose de producción. El stack de desarrollo no las pasa al servicio web; evita contaminar las cuentas de medición con tráfico local.

En `.env`, configura `GA4_MEASUREMENT_ID`, `META_PIXEL_ID` y `TIKTOK_PIXEL_ID` con los identificadores de tus propias cuentas. Para Meta Conversions API, crea un token de acceso para **el mismo conjunto de datos** del píxel y guárdalo únicamente como `META_CAPI_ACCESS_TOKEN`; nunca va al navegador. `META_CAPI_GRAPH_VERSION` fija la versión de Graph API para CAPI. Si tu aplicación exige `appsecret_proof`, configura también `META_CAPI_APP_SECRET`; el servidor calcula la firma HMAC. Este secreto pertenece a CAPI y puede diferir de `META_APP_SECRET` usado por los canales.

La web no carga píxeles ni envía eventos antes del consentimiento correspondiente. Pixel y CAPI comparten `event_id` para `PageView`, `Contact` y `SignupIntent`; el servidor admite solo rutas públicas, toma el consentimiento de la cookie y envía IP, agente de usuario y `_fbp`/`_fbc` cuando están disponibles. Nunca envía correo, teléfono, datos de cuenta, pagos ni conversaciones. El endpoint tiene límite de tamaño y frecuencia, y no incluye el token en la URL ni en registros.

Para probar, configura temporalmente `META_CAPI_TEST_EVENT_CODE` con el código de **Test Events** de Meta, despliega y acepta «Publicidad» en `https://agopify.com`. Verifica en Meta Events Manager que aparezcan el evento de navegador y el de servidor con el mismo ID y que se dedupliquen. Prueba también «Solo necesarias» y revocar publicidad: no deben generar eventos nuevos. Retira el código de prueba y vuelve a desplegar antes de medir campañas reales.
