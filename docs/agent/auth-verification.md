# Verificación de auth — 26 de noviembre de 2026

## Referencias locales inspeccionadas

| Referencia | Código revisado | Adaptación a Agopify |
| --- | --- | --- |
| Reclamo Fácil | `apps/dashboard/src/app/features/auth/pages/{login,register,verify-email,forgot-password,reset-password}.page.*`, `server/src/services/loginOtpService.js`, `server/src/controllers/authController.js` | Acceso principal por código, registro sin contraseña, reenvío con cuenta regresiva, máximo de intentos, HMAC y consumo atómico. |
| Habix | `apps/web/src/app/features/auth/{login-page,register-page,verify-email-page}.component.*`, `apps/api/src/auth/{auth.controller,auth.service}.ts`, `core/utils/auth-feedback.ts` | Alternativa con contraseña, sugerencias de corrección de correo, continuidad del destino, estados recuperables, verificación por código o enlace y sesiones por dispositivo. |

Se conservan la identidad, los roles y el modelo de negocios de Agopify. No se trasladan los perfiles inmobiliarios, créditos, referidos, partners ni reglas comerciales de los referentes. La vinculación de Google a un correo existente requiere una sesión explícita; no se hereda una vinculación automática por coincidencia de dirección.

## Resultado del alcance

- Login principal por código y contraseña como alternativa; registro sin campo de contraseña.
- El registro por correo crea cuenta, negocio, membresía y vendedor únicamente después de confirmar el código.
- Códigos de seis dígitos: 10 minutos, cinco intentos, reenvío después de 60 segundos, cinco solicitudes por correo/hora y verificación concurrente de un solo uso.
- HMAC por propósito y desafío. No se guardan códigos en claro ni se devuelven códigos de desarrollo.
- Enlaces de recuperación y verificación con tokens en fragmentos de URL; recuperación revoca sesiones y no inicia una sesión automáticamente.
- Google por authorization code + PKCE + estado vinculado al navegador. Sesiones del navegador con refresh HttpOnly y access token en memoria.
- Sesiones individuales, cierre de otros dispositivos, rechazo de replay y comprobación de revocación en los nuevos JWT.
- Corregida la entrada de `dist-watch` en la compilación del API; el modo watch no debe compilar su propia salida.

## Evidencia

| Comprobación | Resultado |
| --- | --- |
| `npm run build:api` | Correcto. |
| `npm run build:web` | Correcto; advertencias de tamaño de bundle y estilos ya presentes en catálogo/get-started. |
| `npm run build:store` | Correcto al repetir fuera del sandbox tras un `EPERM` al crear una carpeta de salida; advertencia de bundle. |
| Jest de `auth`, `account`, `env.validation` | 7 suites, 32 pruebas correctas. |
| `npm run test:auth -w @agopify/web` | 7 archivos, 31 pruebas correctas; incluye limpieza y foco del código al reenviar, y recuperación con destinatario y cuenta regresiva. |
| E2E aisladas `auth-codes` + `auth-lifecycle` | 2 suites, 15 pruebas correctas; correo simulado, sin envíos externos. |
| Navegador local | Comprobados login por código, cambio a contraseña, registro sin contraseña, recuperación, enlace incompleto y verificación. Revisadas capturas de ingreso y registro en escritorio; sin desbordamiento horizontal en los formularios de registro y recuperación al comprobar el ancho móvil. La captura móvil no estuvo disponible; no se afirma una auditoría completa de accesibilidad. |
| API local tras reinicio | `/api/v1/auth/config` devuelve el contrato nuevo. |

Las migraciones son aditivas y fueron aplicadas a desarrollo y a `agopify_test`. No se reseteó la base de desarrollo. `migrate dev --create-only` detectó un checksum y un índice divergentes de migraciones previas; el SQL nuevo se generó comparando los esquemas, se revisó y se aplicó con `migrate deploy`.

## Límites de la comprobación global

- `npm run test:docker`: 78 suites unitarias correctas y una falla de `live/live-agent.spec.ts` (`usedAi`); 529 pruebas correctas y una fallida en esa ejecución. El comando no llegó a e2e porque termina al fallar unitarias.
- E2E global ejecutada por separado: 12 suites correctas, 7 fallidas y 2 omitidas; 88 pruebas correctas, 31 fallidas y 13 omitidas. Se observaron timeouts del motor de ventas y expectativas de envíos/tienda. Las dos suites específicas de auth pasaron. No se declara verde la suite global ni se modifican dominios ajenos para ocultar esos resultados.
- La suite completa de consola no compila por imports de `features/catalog/commerce-checkout.spec.ts` hacia rutas inexistentes de la tienda. El comando `test:auth` utiliza un tsconfig acotado para probar el alcance de auth y perfil sin omitir esos fallos en el informe global.

## Configuración pendiente fuera del código

La API de desarrollo informa `google=false` y `email=false`. El correo real y Google siguen desactivados; no se leyeron archivos de secretos ni se trasladaron credenciales desde los proyectos de referencia. Para usarlos hay que completar la configuración descrita en `docs/operations/USUARIOS.md`. Las pruebas validan el contrato y las medidas de seguridad con proveedores simulados; no sustituyen la comprobación de entrega real ni el callback real de Google. No se desplegó a producción.
