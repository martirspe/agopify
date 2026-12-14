# Operación de Agopify

## Requisitos y alcance

Ejecuta los comandos npm desde la raíz del repositorio local con Node.js compatible con Angular 22 (`^22.22.3`, `^24.15.0` o `>=26.0.0`), npm y Docker con Compose v2. En producción, ejecuta Bash desde `/opt/agopify` en el VPS Linux con Git, Docker con Compose v2, `curl`, `flock` y acceso autorizado a Docker y a la configuración del host. El despliegue instala y configura nginx, firewall y TLS mediante el script del host. El VPS no necesita npm instalado en el host.

## Configuración

| Instalación | Plantilla | Archivo privado |
| --- | --- | --- |
| Desarrollo | [`.env.example`](../.env.example) | `apps/api/.env`, preparado por `npm run dev` o `npm run dev:api` |
| Producción | [`.env.production.example`](../.env.production.example) | `/opt/agopify/.env`, leído por Compose y los scripts de operación |

El [contrato de entorno](ENVIRONMENT.md) identifica los consumidores, los ajustes por proveedor y los nombres retirados. Conserva las claves de cifrado de cada instalación, incluidas las usadas en los registros existentes.

```bash
npm run env:templates:check
npm run env:check -w @agopify/api
```

El primer comando valida las plantillas públicas. El segundo compila la API y valida su entorno efectivo, incluido `apps/api/.env` si existe. Ejecútalo tras preparar el entorno local y desde una terminal sin variables de otro ambiente. En el VPS usa `bash scripts/deploy.sh check` para comprobar la configuración de Compose antes de activar cambios.

## Desarrollo y pruebas

```bash
npm ci
npm run dev
```

El lanzador prepara el entorno de la API, inicia PostgreSQL en Docker, genera Prisma, aplica las migraciones locales y carga la taxonomía. API y frontends se ejecutan en el host con recarga. El lanzador conserva el volumen local `agopify_pg`. Detén el stack Docker antes de pasar a procesos locales si estaba levantado en modo completo, para liberar también el puerto de la consola. Ctrl+C detiene las apps locales. PostgreSQL sigue disponible hasta `npm run docker:down`, que conserva los volúmenes.

| Superficie | Comando individual | Dirección local |
| --- | --- | --- |
| Web comercial | `npm run dev:web` | http://localhost:4200 |
| Consola de negocio y plataforma | `npm run dev:console` | http://localhost:4201 |
| API | `npm run dev:api` | http://localhost:3100/api/v1 · [Swagger](http://localhost:3100/docs) |
| Tienda pública | `npm run dev:store` | `http://{slug}.localhost:4300` para un negocio con tienda publicada |

Para una ejecución individual, arranca PostgreSQL con `npm run docker:up` y la API cuando el frontend la necesite. PostgreSQL usa el puerto 5432. `npm run dev:redis` inicia las cuatro apps y Redis. `npm run dev:all` añade Redis y Qdrant. Los procesos individuales aceptan `-- --redis` o `-- --vector` para apuntar a servicios que ya están en ejecución. `npm run dev:docker` ejecuta el stack completo en contenedores. Detén las apps locales antes de cambiar a ese modo. Usa `npm run docker:ps` y `npm run docker:logs` para inspeccionar Docker.

En desarrollo se pueden arrancar ambos servicios sin reiniciar las aplicaciones:

```powershell
docker compose -f docker-compose.dev.yml --profile redis --profile recommendations-vector up -d --wait redis qdrant
docker compose -f docker-compose.dev.yml exec -T redis redis-cli ping
(Invoke-WebRequest http://127.0.0.1:6333/readyz).StatusCode
```

Redis debe responder `PONG` y Qdrant, HTTP 200. El Compose de desarrollo publica ambos puertos en loopback. Para iniciar los procesos locales de Agopify conectados a esos servicios se usa `npm run dev:all`.

| Verificación | Comando |
| --- | --- |
| API unitaria | `npm run test -w @agopify/api -- --runInBand` |
| API unitaria y e2e aisladas | `npm run test:docker` |
| Línea base de la cola de Ago en Docker aislado | `npm run benchmark:ago-inbox` |
| Consola, web o tienda | `npm run test -w @agopify/console -- --watch=false` (usa `@agopify/web` o `@agopify/store` para las otras apps) |
| Compilación | `npm run build` o `npm run build:api`, `build:web`, `build:console`, `build:store` mediante npm |
| Separación de frontends | `npm run check:boundaries` y, tras compilar web y consola, `npm run check:frontend-runtime` |

`test:docker` crea una red, base y servicios de prueba temporales, sin exponer puertos ni usar la base de desarrollo. El runner retira la API temporal, PostgreSQL y Qdrant. Redis de pruebas puede seguir activo; consulta su estado con `npm run docker:ps`. CI verifica entorno, compila las cuatro apps y ejecuta suites unitarias, de temas, frontends y evaluaciones del agente. El workflow actual es de verificación y el despliegue se ejecuta desde el VPS. [Workflow de CI](../.github/workflows/ci.yml).

`benchmark:ago-inbox` usa ese entorno aislado y ejecuta solo los escenarios de medición. Cada escenario siembra directamente el inbox durable con 256 mensajes sintéticos en 128 conversaciones de cuatro negocios. Las ráfagas comparan un worker con 4 y 8 plazas. El escenario sostenido introduce ocho conversaciones cada 500 ms durante 16 tandas y ejecuta dos instancias concurrentes del gateway con cuatro plazas cada una. Cada instancia tiene su propio contexto Nest, pool de PostgreSQL y cliente Redis dentro del mismo proceso Jest. Ambas comparten el almacenamiento aislado. El agente es determinista y el canal se simula.

Los workers ejecutan un ciclo cada 500 ms cuando el anterior termina a tiempo, con una ventana de silencio de 250 ms. Ambos buscan una conversación bloqueada durante los tres primeros ciclos del escenario sostenido. El ensayo exige progreso de otros negocios durante ese bloqueo, envíos de ambas instancias, un turno y un envío por conversación y consumo de cada mensaje.

Cada línea `AGO_INBOX_BENCHMARK` informa muestras, percentiles de espera elegible, latencia del runtime por cohorte, respuestas por réplica y rendimiento total en respuestas por segundo. La espera elegible termina cuando se crea el turno. `arrivalSpanMs` mide el intervalo entre la elegibilidad de la primera tanda y la última. `tailDrainMs` mide desde la última elegibilidad hasta la última respuesta persistida. Los resultados dependen del host y de la carga configurada.

Para una migración local, usa `npm run prisma:migrate -- --name <nombre_en_snake_case>` sobre la base de desarrollo. El historial incluye `0001_init` y migraciones posteriores. Agrega una migración para los cambios de esquema y conserva íntegro el historial aplicado. [Migraciones](../apps/api/prisma/migrations).

### Cuentas de prueba locales

Arranca el entorno con `npm run dev`. Cuando termine de aplicar las migraciones, abre otra terminal y ejecuta desde la raíz:

```bash
npm run seed:dev
```

Si usas `npm run dev:docker`, espera a que la API esté lista y ejecuta desde el host:

```bash
docker compose -f docker-compose.dev.yml exec -w /app api npm run seed:dev
```

| Acceso | Correo de prueba | Rol |
| --- | --- | --- |
| [Consola de negocios](http://localhost:4201/auth/login) | `consola@example.test` | Propietario |
| [Plataforma](http://localhost:4201/platform/login) | `superadmin@example.test` | Superadministrador |
| [Plataforma](http://localhost:4201/platform/login) | `platform-admin@example.test` | Administrador |

La contraseña de prueba es `AgopifyDev2026!` para las tres cuentas. En la consola de negocios, elige **Usar contraseña**.

El seed crea **Mi negocio**, su agente Ago, la cuenta del propietario y dos cuentas de Plataforma. El negocio usa el plan Inicia sin vencimiento. En **Productos** aparecen una taza de cerámica y un cuaderno A5 con stock, y una bolsa de lona agotada. Los tres tienen precio en soles, una imagen de catálogo generada con fondo blanco y publicación para el catálogo de WhatsApp. [Origen de las imágenes](../apps/api/seed-data/dev/CREDITS.md).

El comando es manual e idempotente. Si ya ejecutaste el seed, repítelo para actualizar el nombre inicial y las imágenes de referencia del seed. El comando conserva las cuentas, los precios, el stock y las imágenes que hayas subido. Si un correo o identificador del seed ya pertenece a otro registro, la operación se revierte. Solo admite el PostgreSQL de desarrollo con la configuración estándar del repositorio.

Para probar el acceso, usa estas cuentas. Para probar el registro público, crea un negocio desde la consola. La [guía de usuarios](operations/USUARIOS.md) documenta el alta habitual de usuarios y operadores.

## Producción

Nginx del VPS recibe HTTP y HTTPS y pasa tráfico al nginx de Compose en `127.0.0.1:8082` por defecto. El dominio raíz sirve la web comercial, `app.agopify.com` sirve la consola y su API y los demás subdominios corresponden a tiendas. Los registros Cloudflare `A @` y `A *` apuntan al VPS en modo solo DNS.

### Primera instalación

Prepara un checkout autorizado de Agopify en `/opt/agopify` y verifica que el host y los registros DNS correspondan a la instalación. Solo si todavía no existe el archivo privado:

```bash
cd /opt/agopify
cp .env.production.example .env
chmod 600 .env
```

Completa `STORE_BASE_DOMAIN`, `CONSOLE_HOST`, `CERTBOT_EMAIL` y `CLOUDFLARE_API_TOKEN` con acceso a editar DNS de la zona. La [guía de integraciones](operations/PRODUCTION-INTEGRATIONS.md) cubre proveedores y dominios adicionales.

```bash
bash scripts/deploy.sh check
bash scripts/deploy.sh first
```

`check` valida sintaxis, nombres y configuración de Compose sin modificar servicios ni el archivo privado. En un primer arranque usa valores sintéticos para comprobar la interpolación de `POSTGRES_PASSWORD` y `PAYMENT_CREDENTIALS_KEY` si están vacías. `first` exige que el volumen `agopify_pgdata` no exista, genera secretos iniciales, construye el stack, aplica migraciones y configura el certificado de Let's Encrypt para el dominio raíz y sus subdominios. Tras verificar HTTPS, crea el primer Superadmin con la [guía de usuarios](operations/USUARIOS.md). Importa catálogos reales con la consola.

### Actualización y diagnóstico

Desde `/opt/agopify`, comprueba el estado del volumen, PostgreSQL, los backups y las claves del destino. Si hay cuentas TikTok conectadas, aplica el [procedimiento de corte de la clave](operations/TIKTOK-LIVE.md#corte-de-la-clave-de-cifrado) antes de activar la versión que lo exige. Verifica los [nombres retirados](ENVIRONMENT.md#corte-remoto-pendiente) en instalaciones anteriores.

```bash
bash scripts/deploy.sh check
bash scripts/deploy.sh update
bash scripts/deploy.sh status
bash scripts/deploy.sh logs
```

`update` requiere un checkout sin cambios en archivos versionados y el volumen existente. Toma un bloqueo, actualiza vía `git pull --ff-only`, exige respaldo, guarda referencias a las imágenes anteriores y construye secuencialmente antes de activar las nuevas. Comprueba el cifrado TikTok con la nueva imagen y aplica las migraciones pendientes al arrancar Compose. La recreación de réplicas únicas puede causar una interrupción breve. La construcción en el VPS desde Git es el flujo vigente durante la transición a artefactos inmutables. Las variantes históricas sin acción y con `--pull` siguen disponibles mientras se comprueban sus consumidores externos.

## Datos y recuperación

Haz un respaldo antes de una intervención sobre datos, credenciales o volúmenes. La actualización crea un respaldo sin medios locales. Para un respaldo operativo con medios del volumen `uploads`, mantén API y PostgreSQL en ejecución y usa:

```bash
bash scripts/backup.sh
```

El respaldo incluye un volcado lógico de PostgreSQL, el archivo privado, un manifiesto y los medios locales cuando la API está disponible. Los objetos S3, las imágenes Docker y el volumen físico de PostgreSQL se respaldan por separado según corresponda. El script guarda el archivo con permisos 600 en `backups/`, retiene 10 por defecto y actualiza `backups/latest.tar.gz`. Define la frecuencia periódica según la pérdida de datos tolerable y verifica una copia protegida fuera del VPS.

Para restaurar, selecciona un archivo confiable y compatible con el código y las imágenes del destino. Confirma el archivo y su manifiesto, guarda un respaldo de la instalación actual y programa una ventana sin escrituras, incluidos los operadores de consola. La restauración reemplaza datos y puede recuperar el archivo privado y los medios locales incluidos. Conserva las claves de cifrado que corresponden al volcado. Ensaya primero en un destino aislado.

```bash
bash scripts/restore-backup.sh backups/latest.tar.gz
```

El script comprueba que el archivo de medios se puede leer, pide confirmación y detiene nginx, tienda, web comercial, consola y API. Si falla la detención, interrumpe el procedimiento antes de modificar PostgreSQL. Restaura la base en una transacción y revierte los cambios si PostgreSQL devuelve un error. Después de restaurar los medios, Compose puede aplicar migraciones pendientes y espera hasta cinco minutos a que los servicios estén listos según sus comprobaciones de salud. Revisa datos, permisos y fotos en el entorno aislado antes de usarlo para atender clientes. Las migraciones permanecen aplicadas, por lo que debes verificar compatibilidad de esquema antes de volver a una imagen anterior.

## Verificación y fallos

El despliegue comprueba por nginx interno la salud de la API, una respuesta 200 del sitio comercial y una 404 para un subdominio de tienda desconocido. Completa la comprobación desde fuera del VPS tras `first`, `update` o una restauración:

```bash
curl -fsS -o /dev/null https://agopify.com/
curl -fsS -o /dev/null https://app.agopify.com/api/v1/health
```

Comprueba también el login de consola y una tienda publicada. Tras restaurar, verifica que el negocio, su catálogo y sus medios correspondan al respaldo elegido.

| Síntoma | Comprobación |
| --- | --- |
| Build interrumpido por memoria | Revisa RAM y swap del VPS antes de reintentar. |
| Migración o salud fallida | Consulta `docker compose logs --tail 100 migrate api nginx`, verifica el estado de la migración y prepara una corrección aditiva o una recuperación deliberada. |
| HTTPS devuelve otro sitio o falla el certificado | Revisa DNS, los nombres del certificado con `sudo certbot certificates` y la configuración de nginx. Ejecuta `sudo bash scripts/bootstrap-host.sh` desde el checkout autorizado solo para reparar el host. |
| Cloudflare deniega el acceso a la zona | Verifica que `CLOUDFLARE_API_TOKEN` permita editar DNS en la zona correspondiente. |

La ejecución real en el VPS, la validez de su configuración y el ensayo de restauración quedan pendientes de verificación en el destino.
