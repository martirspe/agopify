# Integración de Reservas con calendarios externos

Agopify mantiene la disponibilidad y el estado de las citas. El primer conector proyectará las citas confirmadas a un calendario de Google creado para el negocio. La sincronización inicial va de Agopify al calendario. Una edición directa del evento externo no modifica la cita ni libera el horario. El formato [iCalendar](https://www.rfc-editor.org/rfc/rfc5545.html) queda como opción de portabilidad si se necesita una importación puntual.

## Conexión y privacidad

Un propietario o administrador inicia la conexión desde la agenda. La autorización OAuth debe comprobar que la sesión, el negocio y el actor coinciden con el intento original. El intento vence y se consume una sola vez. Tras el consentimiento, el backend conserva las credenciales cifradas por conexión y las excluye de las respuestas, las trazas y el contexto de Ago. La desconexión detiene el envío de cambios y permite revocar la autorización. Para el primer conector, evaluar el alcance `calendar.app.created` con un calendario dedicado. Google lo limita a los calendarios secundarios que crea la aplicación y sus eventos. [OAuth de Google](https://developers.google.com/identity/protocols/oauth2/web-server) · [Permisos de Calendar](https://developers.google.com/workspace/calendar/api/auth)

El evento externo contiene un título genérico y el intervalo de la cita. El código de reserva, el servicio comprado, las conversaciones y los datos de contacto permanecen en Agopify. La conexión indica qué calendario recibe los eventos y permite consultar el estado de sincronización desde la consola.

## Escrituras y recuperación

1. Crear un identificador interno estable para cada cita, incluso cuando cambie de horario. En la misma transacción que confirma, mueve o cancela, registrar la revisión que se debe sincronizar.
2. Un worker publica esa revisión mediante el adaptador de Google. Deriva un ID de evento válido y estable por cita y conexión. Antes de reintentar una creación cuyo resultado fue incierto, consulta el evento por ID y comprueba que corresponde a la misma cita. Procesa en orden por cita y evita que una revisión antigua revierta un cambio posterior. [Creación de eventos](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert) · [Consulta de eventos](https://developers.google.com/workspace/calendar/api/v3/reference/events/get)
3. La reprogramación actualiza el evento existente. La cancelación elimina la proyección del calendario. Un fallo externo deja pendiente la sincronización. El cliente conserva la respuesta respaldada por Agopify y el operador puede ver el estado y reintentar cuando proceda.

La consulta de disponibilidad externa se evaluará por separado. Google Calendar devuelve intervalos ocupados con `freeBusy`, y la creación del evento es otra operación. Si alguien puede editar la agenda externa entre ambas operaciones, se puede producir un cruce. Antes de usar un calendario externo como fuente de disponibilidad, el proveedor o el flujo administrativo debe garantizar la exclusividad del horario. Agopify sigue aplicando esa exclusividad en PostgreSQL. [Disponibilidad](https://developers.google.com/workspace/calendar/api/v3/reference/freebusy/query) · [Creación de eventos](https://developers.google.com/workspace/calendar/api/v3/reference/events/insert)

## Evidencia requerida

- Confirmar, reprogramar y cancelar desde los flujos habituales. Verificar un solo evento por cita y conexión, incluso ante reintentos, respuestas perdidas y dos workers.
- Rechazar una conexión o callback con negocio, actor, sesión o intento distintos. Verificar que una autorización revocada detiene la sincronización y ofrece recuperación al administrador.
- Verificar con respuestas simuladas los errores, los límites y la reconciliación sin usar cuentas reales. Validar después el consentimiento, la renovación y las operaciones en un calendario de pruebas autorizado.
