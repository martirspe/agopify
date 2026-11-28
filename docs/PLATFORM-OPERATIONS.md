# Operación de plataforma y frontends

## Superficies

| Aplicación | Desarrollo | Producción | Build |
| --- | --- | --- | --- |
| `apps/web` | localhost:4200 | agopify.com | `npm run build:web` |
| `apps/console` | localhost:4201 | app.agopify.com | `npm run build:console` |
| `apps/store` | {slug}.localhost:4300 | {slug}.agopify.com | `npm run build:store` |

`npm run dev` inicia API y los tres frontends. `dev:web`, `dev:console` y `dev:store` permiten trabajar por superficie. El sitio comercial conserva prerender, SEO, consentimiento y CAPI. La consola renderiza en cliente, publica `noindex` y no carga píxeles comerciales. Ambas aplicaciones comparten paquetes de UI/tokens y la API; no importan código fuente entre aplicaciones.

Los enlaces comerciales de registro/acceso apuntan directamente al origen de consola. Nginx dirige `CONSOLE_HOST` al servicio `console:4001` y el dominio raíz a `web:4000`; la API sigue disponible únicamente en el origen de consola. Las rutas privadas antiguas del dominio comercial conservan query al redirigir. Los enlaces legales de consola van al sitio comercial. Los orígenes de producción se definen en los entornos Angular, coherentes con los hosts de Compose.

## Primer operador

Compilar API y ejecutar el bootstrap interactivo desde la raíz:

```sh
npm run build:api
npm run create-admin -w @agopify/api
```

Producción: `docker compose exec api npm run create-admin`. Usar el prompt de contraseña oculto; nunca colocar contraseñas en argumentos ni historial del shell. El CLI continúa siendo la vía de recuperación. El primer operador debe ser Superadmin.

Acceso local: `http://localhost:4201/platform/login`. Producción: `https://app.agopify.com/platform/login`.

Admin consulta negocios, pagos, métricas y auditoría, y puede suspender/reactivar negocios. Superadmin además acredita pagos, otorga cortesías y gestiona operadores. Los permisos se verifican en API en cada petición; las sesiones de negocio no sirven en plataforma y viceversa. El último Superadmin no puede ser degradado ni revocado.

La sesión de plataforma usa un access token en memoria y una cookie HttpOnly independiente, Secure en producción y con SameSite=Lax. Login, refresh y logout de navegador comprueban el origen exacto de consola. Refresh rota una sola vez; cierre de sesión, cambio de rol o contraseña revocan el acceso mediante el identificador de sesión comprobado en base de datos.

## Registrar una transferencia

1. Comprobar el abono en la cuenta de empresa. La plataforma registra una verificación del operador; no consulta el banco.
2. Buscar el negocio en Operaciones → Negocios y abrir su ficha.
3. Elegir transferencia, plan, periodo, importe efectivamente recibido, fecha y referencia bancaria.
4. Usar una referencia con banco y número de operación, por ejemplo `BCP-12345678`. No incluir cuentas completas, nombres personales ni secretos en los motivos.
5. Revisar la vigencia calculada y confirmar. El pago, la actualización del plan y la auditoría se guardan en una transacción serializable con reintentos limitados.

La referencia normalizada es única en plataforma: repetir la misma operación devuelve el registro existente sin añadir otro periodo. Reutilizarla con otro negocio, plan o importe se rechaza. Si la ficha cambió desde su revisión, se exige actualizarla antes de acreditar otro pago. Los importes se almacenan en céntimos; esta versión acepta PEN.

Cada mes concede 30 días, siguiendo el catálogo existente. Mismo plan vigente: se añade al vencimiento actual, incluida la prueba. Plan vencido o cambio de plan: comienza al confirmar. El cambio de plan sustituye el periodo anterior, sin prorrateo automático; la revisión lo explica. La fecha del abono se conserva como evidencia y no retrocede la fecha de activación. Las cortesías exigen importe cero y una referencia propia; se identifican como cortesías en el historial y no representan ingresos.

El cliente consulta el plan activo y sus pagos desde su panel habitual. No se realiza otro cobro ni se activa renovación automática. Esta entrega no envía correos de confirmación, no emite comprobantes fiscales y no incorpora carga de archivos bancarios.

## Suspensión y auditoría

Suspender bloquea el acceso del negocio, las integraciones y la respuesta automática del agente. Conserva datos y fecha pagada; el tiempo de suscripción sigue transcurriendo. Reactivar restablece capacidades según el plan vigente. Un negocio suspendido debe reactivarse antes de registrar una activación.

Auditoría conserva operador, acción, destino, fecha, motivo y datos mínimos de la operación. El historial financiero expone campos permitidos y omite los payloads de proveedores. No hay acceso delegado a negocios ni eliminación de negocios en esta entrega.

## Despliegue

La migración `20261128000100_platform_suspension` agrega una columna nullable; el servicio `migrate` la aplica mediante `prisma migrate deploy`. No requiere reset ni elimina datos. Construir y desplegar el nuevo servicio `console` junto con API/web; CI compila las cuatro aplicaciones. Los límites opcionales de memoria/proceso de consola son `CONSOLE_MEMORY_LIMIT` y `CONSOLE_NODE_OPTIONS`.

`deploy.sh` incluye consola en construcción secuencial, salud y recuperación de imágenes. En la primera separación puede usar la imagen anterior combinada de web como imagen de recuperación de consola. Las migraciones no se revierten al recuperar imágenes. DNS, TLS y proveedores mantienen el origen existente `app.agopify.com`; no se crean credenciales de producción automáticamente.

## Verificación realizada — 28 de noviembre de 2026

- Builds individuales de API, web comercial, consola y tienda aprobados. La repetición conjunta encontró un EPERM del sandbox al copiar assets de tienda; el build de tienda pasó al repetirlo con acceso al workspace. Permanecen avisos de presupuesto de bundles y estilos existentes.
- E2E afectados: 40 pruebas aprobadas en cuatro suites (`platform-operators`, `billing-plans`, `auth-lifecycle`, `storefront-isolation`) sobre PostgreSQL aislado. Incluyen concurrencia de transferencias, referencias reutilizadas, revisión desactualizada, permisos, suspensión, cookies, logout y auditoría de operadores.
- API: 573 pruebas unitarias aprobadas en 84 suites al excluir `live-agent.spec.ts`. Esa suite tiene un fallo reproducible sobre `usedAi`; la ejecución completa inicial no fue aprobada. Las 14 pruebas focales de JWT/permisos pasan.
- Frontend: nueve pruebas de Operaciones/sesión/redirección aprobadas; nueve de web comercial, tres de Meta CAPI y once de tienda aprobadas.
- La ejecución amplia de consola dio 278 pruebas aprobadas y cuatro fallos en `console-shell.layout.spec.ts` e `inventory.page.spec.ts`. Se comprobó que esos tests y sus componentes son idénticos al código anterior a la separación. Los fallos esperan un atributo title, una clase de ancho, una etiqueta de ruta y otro selector de paginación; no se modificaron esas funcionalidades.
- La ejecución amplia de API e2e dio 121 pruebas aprobadas y 28 fallos en ocho suites de LIVE, búsqueda semántica, temas, editor, conversión y subdominios. No se presenta la suite general como aprobada.
- `check:boundaries`, validación de plantillas de entorno, Compose sin interpolar valores privados, `nginx -t` con hosts sintéticos, sintaxis Bash y `git diff --check` aprobados. El lockfile conserva todas las entradas de dependencias existentes; añade únicamente el workspace de consola y sus rutas equivalentes.
- `npm run check:frontend-runtime` verifica los builds por HTTP: sitio comercial, enlace de registro, redirección con query intacta, login de plataforma, noindex, no-store y robots. Usa procesos/puertos temporales y no requiere la base de datos. Está integrado en CI después de los builds.
- Revisión visual de escritorio/móvil pendiente: no hubo acceso autorizado al navegador. Las pruebas de componentes y la inspección de HTML no equivalen a una auditoría WCAG completa.

No se desplegó en producción ni se acreditó un pago real.

## Unificación visual y autenticación

`/auth/login` y `/platform/login` cargan el mismo `LoginPage` del módulo `features/auth`, con `AuthShellComponent`, campos, validación, control de contraseña y estilos comunes. El contexto de ruta selecciona el servicio de sesión y la acción de Turnstile. Operaciones conserva acceso por contraseña; no muestra registro público, Google, códigos de acceso ni recuperación de negocio que su API no admite. El resto de los flujos de auth continúa en el mismo módulo compartido, sin una implementación paralela de plataforma.

Los shells de negocio y Operaciones consumen `ConsoleWorkspaceComponent`, `ConsoleBrandRowComponent` y `ConsoleNavigationLinksComponent`, extraídos del diseño existente. Operaciones usa el mismo rail compacto, tooltips, menú de cuenta, drawer móvil, marco y scroll; formularios, métricas y listas consumen los patrones de consola. Se eliminaron `platform-login.page.*` y `platform.page.scss`.

Verificación de la unificación: 33 pruebas focales de auth, plataforma y componentes de consola aprobadas. La prueba adicional del shell de negocios conserva tres fallos previos (atributo title, clase del ancho contextual y etiqueta de ubicación); las diez restantes pasan tras la extracción. La revisión visual en navegador continúa pendiente y no se presenta como auditoría WCAG completada.
