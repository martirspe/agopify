# Piloto de Reservas por WhatsApp

Ago Atención puede ofrecer y confirmar citas desde la agenda interna de Agopify. El piloto usa una agenda por negocio y horarios publicados para un canal específico de WhatsApp. Los servicios elegibles están activos, publicados en WhatsApp, tienen una duración configurada y un precio de catálogo fijo. La publicación de un horario habilita el flujo en ese canal. Retirar los horarios disponibles detiene las nuevas ofertas y permite consultar confirmaciones ya registradas.

## Operación

En la consola, abre **Reservas** para publicar y retirar horarios, consultar citas confirmadas, reprogramarlas o cancelarlas. La agenda enlaza la cita con su conversación si el hilo sigue disponible. El formulario usa la hora de Lima (UTC−5) independientemente de la zona horaria del dispositivo. El listado respeta la zona de cada horario.

| Operación | Ruta |
| --- | --- |
| Consultar hasta 100 horarios futuros y sus reservas | `GET /api/v1/appointments/slots` |
| Consultar canales conectados y servicios elegibles | `GET /api/v1/appointments/slots/options` |
| Agregar un profesional con nombre visible | `POST /api/v1/appointments/slots/professionals` |
| Cargar un horario | `POST /api/v1/appointments/slots` |
| Retirar un horario disponible | `DELETE /api/v1/appointments/slots/{id}` |
| Consultar horarios compatibles | `GET /api/v1/appointments/slots/{id}/reschedule-options` |
| Reprogramar una cita usando `targetSlotId` | `POST /api/v1/appointments/slots/{id}/reschedule` |
| Cancelar una cita | `POST /api/v1/appointments/slots/{id}/cancel` |

La API requiere una sesión de propietario o administrador. La creación recibe `channelId`, `productId`, `startsAt` con un desfase horario explícito y, opcionalmente, `timeZone` y `professionalId`. La vista usa `America/Lima` de forma predeterminada. El servicio calcula la hora de fin y protege cada profesional contra horarios superpuestos. Los horarios sin asignar, incluidos los existentes antes de la migración, bloquean el intervalo para toda la agenda. Usa un nombre acordado para mostrar a clientes en WhatsApp. El cliente elige al profesional al seleccionar uno de los horarios ofrecidos. Un horario reservado conserva las condiciones aceptadas para que un cambio de catálogo no cambie la confirmación anterior.

La reprogramación usa un horario futuro y disponible del mismo servicio, canal, duración y profesional. Conserva el código y el precio confirmados. El horario anterior queda registrado y puede publicarse de nuevo. Cancelar también conserva el historial. La agenda registra quién hizo el cambio y ofrece **Avisar al cliente** para abrir la conversación. El equipo comunica el cambio desde allí, siguiendo las reglas vigentes de WhatsApp.

Para desplegar estos controles, aplica la migración y actualiza todas las instancias de la API antes de publicar la consola. La consulta del código requiere la versión de API que reconoce el estado vigente de la cita.

## Flujo implementado

1. El cliente escribe «Reservar» o «Quiero reservar una cita». Ago muestra hasta tres opciones de la agenda autorizada para el canal, con servicio, fecha, hora, zona, precio y código. La oferta vence tras diez minutos o al comenzar la cita. Si hay varias solicitudes en el mismo lote, pide que se envíen por separado.
2. El cliente escribe «Elegir reserva» con el código de una opción. Ago vuelve a comprobarla, resume los términos y pide «Confirmar reserva» con ese código. Elegir otro horario sustituye la elección anterior. La compra conserva su estado. Si tras una respuesta de Reservas llega una confirmación ambigua como «sí», Ago pide indicar qué se quiere confirmar.
3. Para confirmar, el backend bloquea la conversación, comprueba que la atención automática sigue activa y revalida la oferta, el servicio y el horario. La escritura condicional de PostgreSQL admite un solo cliente por horario. «Consultar reserva» seguido del código devuelve la fecha vigente o avisa si la cita fue cancelada. La consulta funciona en la conversación que hizo la reserva.
4. Si el horario fue retirado, reservado por otra persona o cambió el precio, Ago consulta opciones nuevas y pide otra confirmación. Ante un resultado indeterminado, pide consultar con el mismo código o recurrir al equipo. El gateway ya registra turnos interrumpidos y entregas pendientes de revisión.

## Límites y verificación

- El webhook, el canal y la sesión fijan el tenant. Los códigos están vinculados a la conversación. Un comprador no puede crear horarios y el modelo carece de herramientas para registrar citas.
- Ventas y Reservas comparten el gateway persistente y respetan el control «Pausar IA» de la bandeja. El historial y la memoria de Ventas excluyen los turnos de cita. Las citas registran precio informativo y no generan pedidos ni cobros.
- La traza guarda el resultado del flujo sin volcar mensajes, teléfonos ni códigos de cita a los logs. Los mensajes visibles en WhatsApp y los errores de agenda están en español. Los contratos, nombres del código y metadatos de operación están en inglés.
- Las [pruebas de integración](../../apps/api/test/appointments.e2e-spec.ts) ejercitan el webhook firmado, el aislamiento de la agenda, los conflictos de horarios, la confirmación repetida o simultánea, los cambios de precio, la pausa del operador y la consulta de citas movidas o canceladas.

La [integración con calendarios externos](CALENDAR_INTEGRATION.md) propone sincronizar primero las citas de Agopify con un calendario autorizado. La sincronización y el uso de disponibilidad externa quedan pendientes de implementación y validación.
