# Alta de usuarios y accesos

Agopify tiene dos mundos de usuarios que nunca se mezclan:

- **Usuarios de un negocio**: entran a la consola (`app.agopify.com`) y solo ven los datos de su negocio.
- **Operadores de la plataforma**: el equipo de Agopify. Tienen una sesión aparte para la futura consola de operaciones y no usan los roles de los negocios.

Los compradores de las tiendas no tienen cuenta: compran como invitados.

| Usuario | Rol | Cómo se da de alta | Qué puede hacer |
| --- | --- | --- | --- |
| Dueño del negocio | `OWNER` | Registro público en la consola | Todo en su negocio: plan, integraciones, equipo, catálogo, ventas |
| Administrador del negocio | `ADMIN` (membresía) | Invitación del dueño o de otro administrador | Igual que el dueño, salvo que no puede quitar ni cambiar al dueño |
| Asesor | `AGENT` | Invitación | El día a día (chats y pedidos); no gestiona plan, integraciones, canales ni equipo |
| Superadmin de plataforma | `SUPERADMIN` | CLI en el servidor | Todo en la plataforma, incluida la gestión de operadores |
| Admin de plataforma | `ADMIN` (plataforma) | CLI en el servidor | Operación global sin dinero, operadores, credenciales ni borrado |

El `ADMIN` de un negocio y el `ADMIN` de plataforma son roles distintos: el primero vive en `Membership.role` y el segundo en `User.platformRole`. Ser administrador de un negocio no da ningún acceso a la plataforma.

## 1. Negocios: registro público

La persona entra a `/auth/register` y completa su nombre, correo y nombre del negocio, y acepta los términos. No necesita crear una contraseña.

- Se envía un código de seis dígitos. La cuenta, el negocio, la membresía `OWNER` y el vendedor IA inicial se crean en una sola transacción únicamente después de verificar el correo; entonces se inicia la sesión.
- El negocio empieza con 7 días de prueba del plan Inicia.
- Protecciones: Cloudflare Turnstile (acción `register`) y límite de 5 intentos por minuto por IP. Un correo solo puede tener una cuenta.
- API principal: `POST /api/v1/auth/register-code/request` y `/register-code/verify`. El endpoint anterior `/auth/register` conserva el contrato con contraseña para clientes existentes.

### Acceso sin contraseña

`/auth/login` muestra primero el acceso por código de correo. La opción **Prefiero usar mi contraseña** conserva el acceso tradicional. El código confirma también la titularidad del correo de una cuenta existente.

- Código válido durante 10 minutos, de un solo uso y con un máximo de cinco intentos. Los intentos fallidos se confirman en la base incluso si el acceso se rechaza.
- Reenvío después de 60 segundos y máximo de cinco solicitudes por correo por hora, además de los límites por IP y Turnstile. El reenvío invalida el código anterior.
- El código se almacena mediante HMAC con una clave del servidor y queda vinculado a su propósito y desafío; no se guarda ni se devuelve en claro.
- El mensaje de solicitud no revela si existe una cuenta. Los códigos de una acción no permiten completar otra.
- API: `POST /api/v1/auth/login-code/request` y `/login-code/verify`.

### Seguridad de la cuenta

- **Mi cuenta → Seguridad** (`/profile/security`) permite establecer la primera contraseña sin pedir una anterior. Se solicita un código al correo de la cuenta, vinculado a la sesión actual: dura 10 minutos, admite cinco intentos y se consume una sola vez. Reenvío tras 60 segundos y máximo de cinco solicitudes por cuenta por hora.
- Para cambiar una contraseña existente se comprueba la actual. Crear, cambiar y recuperar comparten una política de 15 a 128 caracteres Unicode, frases y espacios permitidos, sin reglas de composición ni caducidad periódica. Se rechazan contraseñas de la lista local de valores comunes; no se consulta una base externa de filtraciones.
- Las nuevas contraseñas se almacenan con scrypt versionado; las existentes en bcrypt siguen siendo válidas. No cambia el esquema de datos. El inicio de sesión continúa aceptando las contraseñas anteriores.
- Crear o cambiar cierra las otras sesiones de la cuenta, incluidas las de plataforma si las hubiera, y mantiene la sesión actual. Recuperar cierra todas. Se invalidan los enlaces de recuperación y los códigos pendientes de acceso y verificación; se intenta enviar un aviso por correo sin revertir el cambio si falla la entrega. Los tokens de acceso emitidos con identificador de sesión dejan de autorizar al revocarla.
- La pantalla muestra la sesión actual y las otras sesiones de negocio, permite cerrarlas individualmente o cerrar las demás, y distingue errores de actualización de una lista vacía.
- En **Plataforma → Negocios → detalle → Acceso de los miembros**, Superadmin puede enviar al miembro elegido un enlace de creación/restablecimiento. Requiere `accounts.recover`, motivo y confirmación; no permite escribir ni consultar contraseñas ni cambiar roles. Excluye cuentas con rol de plataforma.
- Los envíos administrativos comparten el límite por cuenta de recuperación (60 segundos entre solicitudes, cinco por hora), tienen límite por IP y registran solicitud, envío o fallo en auditoría. Solo se guarda el hash del motivo, sin correo, contraseña, código ni enlace.

### Google, verificación y recuperación

- Google usa autorización del lado del servidor, PKCE y un estado de un solo uso vinculado al navegador. Un correo ya registrado no se vincula automáticamente: el usuario inicia sesión y elige **Vincular mi cuenta de Google** desde Mi cuenta → Seguridad, usando el mismo correo.
- Las cuentas nuevas de Google también requieren nombre, negocio y aceptación de términos. Un acceso no crea negocios de forma implícita.
- `/auth/verify-email` permite confirmar por código; los enlaces enviados al correo siguen funcionando. Las cuentas existentes conservan acceso mientras verifican su dirección.
- `/auth/forgot-password` solicita el enlace de recuperación; `/auth/reset-password` define la nueva contraseña. El enlace vence a los 20 minutos, se usa una vez y revoca todas las sesiones al consumirse. La nueva contraseña no inicia sesión automáticamente.
- Los enlaces llevan el token en el fragmento (`#token=…`), que no viaja al servidor en la URL. La pantalla lo retira del historial al leerlo. No se registran códigos, enlaces ni direcciones en logs de auth.

### Configuración y despliegue

`GET /api/v1/auth/config` publica solo los indicadores `google` y `email`. Un método sin configuración no simula accesos ni envíos.

- Correo real: `EMAIL_MODE=live`, `EMAIL_FROM` y la configuración existente de Amazon SES o Resend. En `preview` no se envían correos ni se publican códigos de desarrollo. Validar el remitente y la entrega antes de habilitar el registro por correo en producción.
- Google: configurar conjuntamente `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_REDIRECT_URI` en el servidor. Registrar el callback exacto `/api/v1/auth/google/callback` en Google Cloud. En producción usa el origen HTTPS de la consola (su proxy de API), igual a `CORS_ORIGINS`, para que la cookie quede en el host correcto.
- Aplicar las migraciones de auth y desplegar la API antes de la consola. Son aditivas y conservan usuarios y datos. El valor predeterminado de sesión en PostgreSQL permite convivir temporalmente con instancias antiguas de la API.
- El refresh del navegador se guarda en una cookie de host, `HttpOnly`, `SameSite=Lax` y `Secure` en producción. Las mutaciones que usan esa cookie exigen el `Origin` exacto de la consola. El token de acceso vive en memoria. Los tokens antiguos de `localStorage` se migran al restaurar la sesión y después se eliminan.
- La rotación se serializa entre pestañas mediante Web Locks. Reutilizar un refresh anterior revoca su familia. El cierre de sesión se comunica entre pestañas; un marcador local sin credenciales conserva la intención de cierre si falla la red.
- Los nuevos tokens de acceso incluyen una sesión verificable en la base y dejan de funcionar al revocarla. Los tokens emitidos antes del cambio, sin ese identificador, mantienen como máximo sus 15 minutos originales.

Verificación de auth: `npm run test:auth -w @agopify/web`; en la base aislada, suites `auth-codes.e2e-spec.ts` y `auth-lifecycle.e2e-spec.ts`. Nunca se envían correos reales durante estas pruebas.

## 2. Equipo de un negocio: invitaciones

Disponible desde el plan Crece, con la integración **Equipo** activada en Integraciones. Solo el dueño y los administradores pueden invitar.

1. En **Equipo** (`/app/team`) se ingresa el correo y el rol: administrador o asesor.
2. La consola muestra **una sola vez** un enlace de invitación para copiar y compartir (no se envía por correo). Es de un solo uso y vale 7 días; en la base solo se guarda su hash.
3. La persona abre el enlace (`/invite/:token`), escribe su nombre y una contraseña, y entra directamente al negocio.

Reglas:

- Los miembros más las invitaciones pendientes cuentan contra los usuarios del plan.
- El correo invitado no puede tener ya una cuenta en Agopify.
- Invitar de nuevo al mismo correo reemplaza la invitación anterior sin ocupar otro cupo.
- Una invitación pendiente se puede cancelar; el enlace deja de funcionar.
- Al cambiar el rol de un miembro se cierran sus sesiones.
- Al quitar a un miembro cuya única membresía era ese negocio, se elimina su cuenta y el correo queda libre para otra invitación.
- El rol del dueño no se puede cambiar ni quitar, y nadie puede cambiar su propio rol ni quitarse a sí mismo.

API: `GET /api/v1/team`, `POST /api/v1/team/invites`, `DELETE /api/v1/team/invites/:id`, `PATCH|DELETE /api/v1/team/members/:id`. Aceptación pública (con límite por IP y Turnstile): `GET|POST /api/v1/team/invites/accept/:token`.

### Mi perfil

Cualquier usuario del negocio (dueño, administrador o asesor) gestiona su propia cuenta en **Mi perfil** (`/app/profile`, desde su nombre al pie del menú):

- Edita su nombre. El correo es de solo lectura.
- Cambia su contraseña con la actual (mínimo 8 caracteres y máximo 72 bytes UTF-8, 5 intentos por minuto). Ese dispositivo sigue conectado y se revocan las demás sesiones del negocio. Una cuenta sin contraseña puede crearla por recuperación de correo.
- Ve las sesiones por navegador y tipo de dispositivo, identifica la actual y cierra una sesión concreta o todas las demás.
- Al cerrar sesión se revoca el refresh token de ese dispositivo en la API.

API: `GET|PATCH /api/v1/account/me`, `POST /api/v1/account/password`, `POST /api/v1/account/sessions/revoke-others`, `POST /api/v1/auth/logout`.

## 3. Operadores de la plataforma: CLI

El rol de plataforma solo se da con el script `create-admin`, ejecutado en el servidor. El registro público, las invitaciones de equipo y la API no pueden asignarlo.

### Primer superadmin

Después del primer deploy, crea al menos un SUPERADMIN (lo ideal son dos personas distintas, para no depender de una sola):

```bash
docker compose exec api npm run create-admin
```

En desarrollo:

```bash
docker compose -f docker-compose.dev.yml exec api npm run create-admin
```

El modo interactivo pide correo, rol, nombre y contraseña (oculta, con confirmación).

### Otros comandos

```bash
docker compose exec api npm run create-admin -- --role=ADMIN --email=ops@agopify.com --name="Ops"
docker compose exec api npm run create-admin -- --role=SUPERADMIN --email=ops@agopify.com   # cambiar rol
docker compose exec api npm run create-admin -- --email=ops@agopify.com --role=ADMIN --reset-password
docker compose exec api npm run create-admin -- --revoke --email=ops@agopify.com
docker compose exec api npm run create-admin -- --help
```

- La contraseña nunca va como argumento (`--password=` se rechaza). Para automatizar existen `CREATE_ADMIN_PASSWORD` o `--password-stdin`; en producción usa el modo interactivo para que no quede en el historial.
- Contraseña de operador: mínimo 12 caracteres, con letras y números.
- Si el correo ya tiene una cuenta de negocio, se le otorga el rol a esa misma cuenta; puede seguir usando su negocio con su sesión normal.
- Cambiar la contraseña cierra todas las sesiones del usuario; cambiar o quitar el rol cierra sus sesiones de plataforma.
- No se puede quitar ni bajar el rol al último SUPERADMIN.
- Cada cambio queda registrado en la tabla `PlatformAuditLog`, sin datos personales.

### Inicio de sesión de operadores

Los operadores entran por `POST /api/v1/platform/auth/login` (límite de 5 intentos por minuto y Turnstile con la acción `platform-login`). Esa sesión es independiente de la del negocio:

- El token de acceso dura 10 minutos y se renueva con `POST /api/v1/platform/auth/refresh` durante 12 horas.
- Un token de plataforma no funciona en la consola de negocios, y uno de negocio no funciona en `/platform/*`.
- El rol se consulta en la base de datos en cada request: al revocarlo, el acceso se corta en la siguiente petición.
- `GET /api/v1/platform/me` devuelve el rol y los permisos del operador.

### Permisos

Las rutas de plataforma piden permisos (definidos en `apps/api/src/platform/platform-permissions.ts`), no roles:

| Permiso | Para qué | ADMIN | SUPERADMIN |
| --- | --- | --- | --- |
| `tenants.read` | Ver negocios, tiendas, canales y su estado | Sí | Sí |
| `tenants.suspend` | Suspender o reactivar un negocio o su tienda | Sí | Sí |
| `tenants.delete` | Borrar un negocio y sus datos | No | Sí |
| `billing.read` | Ver cobros de planes | Sí | Sí |
| `billing.grant` | Cambiar planes, otorgar A medida, extender pruebas, reembolsos | No | Sí |
| `support.assist` | Sesión de asistencia auditada dentro de un negocio | Sí | Sí |
| `integrations.manage` | Credenciales globales (Meta, pagos, correo) | No | Sí |
| `metrics.read` | Métricas globales | Sí | Sí |
| `audit.read` | Leer la auditoría | Sí | Sí |
| `operators.manage` | Gestionar operadores desde la consola | No | Sí |

### Recuperación de acceso

Si se pierde la contraseña de un operador o no queda ningún SUPERADMIN con acceso, alguien con acceso al servidor usa la CLI: `--reset-password` para la contraseña o `--role=SUPERADMIN` para promover a otra persona. Es la vía de emergencia y se mantiene aunque exista la consola.

## 4. Próximamente: operadores desde la consola de operaciones

Cuando se lance la consola de operaciones, el día a día de los operadores pasará al navegador; la CLI queda para el primer SUPERADMIN y las emergencias. Requisito previo: MFA obligatorio para operadores.

- Un SUPERADMIN (`operators.manage`) invita por correo y rol, confirmando con su contraseña o un código MFA.
- El invitado recibe un enlace de un solo uso válido 48 horas, define su propia contraseña y activa su MFA. Nadie elige la contraseña de otra persona.
- Cambiar el rol o revocar a un operador se hace desde la consola, con la misma auditoría, cierre de sesiones y protección del último SUPERADMIN que la CLI.

Nunca se habilitará un "primer usuario registrado es admin", un asistente público de configuración ni un correo de superadmin definido por variable de entorno.
