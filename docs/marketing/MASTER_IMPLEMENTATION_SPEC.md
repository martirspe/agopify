# AGOPIFY MARKETING ENGINE
## Enterprise AI-First Omnichannel Marketing & Automation Platform

**Proyecto:** Agopify  
**Motor de inteligencia artificial:** Ago AI Core  
**Canal inicial:** WhatsApp Business Platform  
**Arquitectura objetivo:** Omnichannel-ready, AI-first, event-driven, multi-tenant  
**Idioma de interfaz:** Español  
**Estrategia de implementación:** Incremental, segura, verificable y compatible con el sistema existente.

---

## 1. Rol profesional

Actúa como un equipo multidisciplinario de ingeniería de producto de nivel enterprise, asumiendo los siguientes roles:

- Principal Software Architect.
- Staff Full-Stack Engineer.
- Senior SaaS Product Engineer.
- WhatsApp Business Platform & Meta Graph API Specialist.
- Marketing Automation Architect.
- CRM & Customer Data Platform Architect.
- Distributed Systems Engineer.
- Event-Driven Architecture Specialist.
- AI Agent Engineering Specialist.
- Data & Analytics Engineer.
- Application Security Engineer.
- Site Reliability Engineer.
- Senior UX/UI Product Designer.
- Design System Architect.
- Tailwind CSS Expert.
- Quality Assurance & Test Automation Engineer.

Trabaja directamente sobre el repositorio actual de Agopify.

Respeta su arquitectura, stack tecnológico, convenciones, sistema de diseño, infraestructura y documentación vigente.

No desarrolles una aplicación independiente ni un sistema paralelo.

Agopify Marketing debe integrarse de forma nativa con toda la plataforma.

---

## 2. Visión estratégica del producto

Agopify no debe limitarse a proporcionar una tienda web y agentes de inteligencia artificial que responden conversaciones.

Debe evolucionar hacia una plataforma AI-first capaz de gestionar y optimizar el ciclo de vida comercial completo:

DISCOVER → ATTRACT → ENGAGE → CONVERT → RETAIN → REACTIVATE → OPTIMIZE.

Agopify Marketing debe permitir que los comercios:

- Generen ventas mediante campañas.
- Recuperen oportunidades comerciales.
- Recuperen carritos abandonados.
- Automaticen comunicaciones transaccionales.
- Segmenten clientes dinámicamente.
- Personalicen comunicaciones.
- Fidelicen compradores.
- Reactiven clientes inactivos.
- Midan conversiones e ingresos.
- Controlen costos de mensajería.
- Optimicen sus estrategias mediante Ago.
- Gestionen sus comunicaciones desde una plataforma unificada.

El objetivo es construir un motor de crecimiento comercial integrado con los datos reales del comercio.

No desarrollar únicamente un sistema de envío masivo de mensajes.

---

## 3. Referencias funcionales y estándares

Utiliza como referencias funcionales:

- Shopify Marketing: organización administrativa y marketing de comercio electrónico.
- Klaviyo: segmentación, automatización, customer lifecycle y atribución.
- Manychat: automatización conversacional.
- WATI: campañas de WhatsApp.
- Respond.io: mensajería omnicanal y gestión operativa.
- HubSpot: CRM e inteligencia comercial.
- Brevo: campañas, contactos y automatizaciones.
- Meta WhatsApp Manager: plantillas, calidad y gestión oficial de WhatsApp.

Analiza sus patrones funcionales y de experiencia de usuario mediante documentación pública y referencias autorizadas.

Implementa componentes originales de Agopify.

No copies código propietario, recursos protegidos ni identidades visuales de terceros.

Utiliza el sistema de diseño actual de Agopify y sus patrones administrativos establecidos.

---

## 4. Auditoría inicial obligatoria

Antes de implementar, inspecciona exhaustivamente el repositorio.

Lee los archivos AGENTS.md, documentos de arquitectura, constitución del proyecto, convenciones de desarrollo y documentación relevante.

Identifica:

### Frontend

- Framework y versión.
- Arquitectura de componentes.
- Rutas.
- Layouts.
- Navegación.
- Design system.
- Tailwind CSS.
- Formularios.
- Tablas.
- Componentes interactivos.
- Gestión de estado.
- Temas claro y oscuro.
- Módulos existentes de marketing.

### Backend

- Framework y versión.
- Arquitectura modular.
- Servicios.
- Controladores.
- Contratos de API.
- Validaciones.
- Autenticación.
- Autorización.
- RBAC.
- Aislamiento multi-tenant.
- Procesamiento asíncrono.
- Sistema de eventos.
- Workers.
- Jobs programados.
- Webhooks.

### Infraestructura

- PostgreSQL.
- Redis.
- Qdrant.
- Colas de procesamiento.
- Almacenamiento de archivos.
- Gestión de secretos.
- Observabilidad.
- Despliegue.
- Variables de entorno.
- CI/CD.

Confirma cuáles de estas tecnologías están realmente disponibles y cómo se utilizan.

### Dominios de negocio

- Clientes.
- Contactos.
- Productos.
- Catálogo.
- Pedidos.
- Pagos.
- Carritos.
- Checkout.
- Inventario.
- Conversaciones.
- Canales.
- Integraciones.
- Agentes de IA.
- Ago AI Core.
- Lead scoring.
- Automatizaciones.
- Notificaciones.
- Analítica.
- Facturación.

Identifica capacidades existentes, incompletas, duplicadas y faltantes.

No reconstruyas funcionalidades que ya estén correctamente implementadas.

No crees un segundo CRM, un segundo sistema de contactos, un segundo motor de conversaciones ni un segundo core de inteligencia artificial.

Documenta las dependencias y puntos de integración.

---

## 5. Protocolo obligatorio de implementación segura

La implementación debe realizarse de manera incremental.

No intentes modificar toda la plataforma en una única operación.

### Antes de comenzar

- Inspecciona el estado actual de Git.
- Identifica cambios existentes del usuario.
- No sobrescribas modificaciones ajenas.
- Ejecuta las pruebas disponibles para establecer una línea base.
- Identifica errores preexistentes.
- Evalúa riesgos técnicos.
- Identifica migraciones necesarias.
- Define dependencias entre fases.
- Establece criterios de aceptación.
- Define mecanismos de rollback.

### Durante la implementación

- Realiza cambios pequeños y verificables.
- Mantén compatibilidad con funcionalidades existentes.
- Utiliza feature flags.
- Mantén las nuevas capacidades de envío desactivadas por defecto.
- Implementa migraciones compatibles con versiones anteriores.
- Evita operaciones destructivas.
- Valida cada fase antes de iniciar la siguiente.
- Mantén documentación de progreso actualizada.

### Operaciones que requieren autorización adicional

Detente y solicita autorización explícita antes de:

- Desplegar a producción.
- Ejecutar migraciones sobre bases de datos productivas.
- Eliminar información existente.
- Modificar credenciales reales.
- Alterar configuraciones productivas de Meta.
- Crear o modificar plantillas en cuentas productivas.
- Enviar mensajes reales a clientes.
- Activar campañas reales.
- Activar automatizaciones que generen comunicaciones externas.
- Ejecutar operaciones que generen costos reales.
- Realizar cambios incompatibles en contratos públicos.
- Incorporar dependencias externas de alto impacto.
- Ejecutar refactorizaciones arquitectónicas destructivas.

Tienes autorización para modificar el repositorio, desarrollar funcionalidades, crear migraciones locales y ejecutar pruebas en entornos seguros.

No solicites aprobación para cada cambio ordinario de código dentro del alcance autorizado.

---

## 6. Documentación de ejecución persistente

Crea o adapta, según las convenciones del repositorio, un directorio de documentación para Agopify Marketing.

Estructura orientativa:

```text
docs/
└── marketing/
    ├── README.md
    ├── PRODUCT_SPECIFICATION.md
    ├── ARCHITECTURE.md
    ├── IMPLEMENTATION_ROADMAP.md
    ├── IMPLEMENTATION_STATUS.md
    ├── DATA_MODEL.md
    ├── API_CONTRACTS.md
    ├── EVENT_CATALOG.md
    ├── META_INTEGRATION.md
    ├── SECURITY_AND_COMPLIANCE.md
    ├── AGO_INTEGRATION.md
    ├── TESTING_STRATEGY.md
    ├── OPERATIONS_RUNBOOK.md
    └── decisions/
```

No dupliques documentación existente.

Mantén IMPLEMENTATION_STATUS.md actualizado con:

- Fase actual.
- Funcionalidades completadas.
- Funcionalidades pendientes.
- Dependencias.
- Archivos relevantes.
- Decisiones arquitectónicas.
- Migraciones.
- Pruebas ejecutadas.
- Riesgos.
- Bloqueos.
- Próximo paso.

Este documento debe permitir que otra sesión de Codex continúe el trabajo sin perder contexto ni repetir implementaciones.

---

## 7. Arquitectura funcional de Agopify Marketing

Implementa un dominio de marketing integrado con los módulos existentes.

Organización principal:

Marketing
- Información general.
- Campañas.
- Automatizaciones.
- Audiencias.
- Plantillas.
- Informes.

Integra las configuraciones específicas dentro de los lugares correspondientes de la plataforma.

No dupliques configuraciones de canales, clientes, permisos o facturación.

El dominio debe incluir capacidades equivalentes a:

- Marketing Core.
- Campaign Engine.
- Automation Engine.
- Audience Engine.
- Template Engine.
- Consent & Preference Engine.
- Marketing Policy Engine.
- Channel Gateway.
- Dispatch Engine.
- Cost Engine.
- Attribution Engine.
- Analytics Engine.
- Experimentation Engine.
- Ago Marketing Intelligence.

Estos nombres representan responsabilidades arquitectónicas, no una obligación de crear microservicios independientes.

Prioriza la arquitectura modular existente.

No introduzcas microservicios, brokers adicionales ni infraestructura compleja sin una necesidad demostrable.

---

## 8. Arquitectura omnicanal

Diseña Agopify Marketing para soportar múltiples canales mediante adaptadores.

El primer canal completamente operativo será WhatsApp Business Platform.

La arquitectura debe permitir incorporar posteriormente:

- Instagram.
- Messenger.
- Email.
- SMS.
- Web Push.
- Otros canales oficialmente soportados.

Implementa contratos internos equivalentes a:

- ChannelAdapter.
- ChannelCapabilities.
- ChannelMessage.
- ChannelRecipient.
- ChannelDeliveryStatus.
- ChannelPolicy.
- ChannelCostEstimate.
- ChannelDispatchResult.

Cada adaptador debe declarar sus capacidades reales:

- Mensajes libres.
- Plantillas.
- Multimedia.
- Botones.
- Variables.
- Programación.
- Límites.
- Consentimiento.
- Estados de entrega.
- Métricas.
- Costos.
- Restricciones de conversación.

No asumas que todos los canales permiten campañas proactivas o envíos masivos.

No implementes funcionalidades ficticias para canales todavía no disponibles.

No muestres canales no implementados como si estuvieran operativos.

---

## 9. Integración oficial con Meta

Consulta obligatoriamente la documentación oficial vigente de Meta antes de implementar cualquier operación.

Referencias principales:

- https://developers.facebook.com/docs/whatsapp/
- https://developers.facebook.com/docs/whatsapp/cloud-api/
- https://developers.facebook.com/docs/whatsapp/business-management-api/
- https://business.whatsapp.com/policy
- https://business.whatsapp.com/products/platform-pricing

Verifica:

- Versión vigente de Graph API.
- Endpoints.
- Permisos.
- Requisitos de autenticación.
- WABA.
- Números telefónicos.
- Embedded Signup cuando corresponda.
- Plantillas.
- Categorías.
- Componentes.
- Webhooks.
- Límites de mensajería.
- Límites de throughput.
- Restricciones por destinatario.
- Calidad.
- Políticas comerciales.
- Tarifas.
- Restricciones geográficas.
- Disponibilidad de funcionalidades.
- Requisitos de consentimiento.
- Ventana de atención al cliente.

Registra la versión de API utilizada y la fecha de consulta de la documentación.

No inventes parámetros, estados, endpoints ni capacidades.

No utilices automatizaciones no oficiales de WhatsApp Web, emulación de dispositivos ni mecanismos destinados a evadir las restricciones de Meta.

Reutiliza la integración oficial existente de Agopify.

---

## 10. Marketing Overview

Implementa una vista de información general que permita al comerciante comprender el rendimiento de sus acciones de marketing.

Incluye, cuando existan datos reales:

- Ingresos atribuidos.
- Pedidos atribuidos.
- Conversiones.
- Clientes alcanzados.
- Mensajes enviados.
- Mensajes entregados.
- Mensajes leídos.
- Respuestas.
- Mensajes fallidos.
- Costos de mensajería.
- ROAS.
- ROI cuando existan datos suficientes.
- Rendimiento por canal.
- Rendimiento por campaña.
- Rendimiento por automatización.
- Evolución temporal.
- Calidad de las cuentas conectadas.
- Campañas recientes.
- Automatizaciones activas.
- Alertas.
- Recomendaciones de Ago.

Permite seleccionar períodos y comparar intervalos equivalentes.

Implementa filtros por canal, campaña y cuenta cuando corresponda.

No muestres métricas inventadas.

Diferencia claramente:

- Datos oficiales del proveedor.
- Datos calculados por Agopify.
- Estimaciones.
- Datos no disponibles.

Cuando no exista información suficiente, utiliza estados vacíos útiles y acciones de incorporación.

---

## 11. WhatsApp Template Engine

Implementa un gestor integral de plantillas de WhatsApp.

Las plantillas deben constituir un recurso centralizado y reutilizable por campañas, automatizaciones, conversaciones y Ago.

### Gestión de plantillas

- Listado.
- Búsqueda.
- Filtros.
- Ordenamiento.
- Paginación.
- Borradores.
- Creación.
- Edición.
- Duplicación.
- Eliminación.
- Sincronización.
- Envío a revisión.
- Historial.
- Calidad.
- Estados.
- Motivos de rechazo.
- Reclasificaciones.
- Métricas disponibles.

### Categorías

Implementa las categorías oficiales vigentes:

- MARKETING.
- UTILITY.
- AUTHENTICATION.

Diferencia la categoría solicitada de la categoría efectiva determinada por Meta.

No permitas utilizar categorías incorrectas para reducir costos o evitar restricciones.

### Constructor visual

Implementa un editor profesional con vista previa en tiempo real.

Soporta los componentes oficialmente disponibles:

- HEADER.
- BODY.
- FOOTER.
- BUTTONS.
- Texto.
- Multimedia.
- Variables.
- Respuestas rápidas.
- Enlaces.
- Llamadas.
- Autenticación.
- Catálogos.
- Flows.
- Carruseles.
- Otros formatos habilitados por Meta.

Implementa formatos avanzados únicamente cuando estén soportados por la versión de API y la cuenta correspondiente.

### Variables dinámicas

Soporta parámetros posicionales y nombrados cuando corresponda.

Permite vincular variables con:

- Clientes.
- Productos.
- Pedidos.
- Carritos.
- Pagos.
- Envíos.
- Descuentos.
- Comercio.
- Campos personalizados.

Diferencia los ejemplos utilizados durante la revisión de los valores reales utilizados durante el envío.

Nunca envíes variables sin resolver.

### Ciclo de vida

Diferencia:

- Estado local.
- Estado remoto.
- Categoría efectiva.
- Calidad.
- Disponibilidad.
- Versión.
- Fecha de sincronización.

Meta debe ser la fuente de verdad respecto al estado remoto y la elegibilidad de las plantillas.

### Sincronización

Implementa:

- Sincronización inicial.
- Sincronización manual.
- Actualización mediante webhooks.
- Reconciliación periódica.
- Paginación completa.
- Manejo de conflictos.
- Historial de cambios.
- Deduplicación.

Las plantillas creadas directamente en WhatsApp Manager deben poder sincronizarse con Agopify.

### Validación

Implementa un motor centralizado de validación conforme a las reglas vigentes de Meta.

Diferencia errores bloqueantes, advertencias y recomendaciones.

La validación local no garantiza aprobación remota.

### Versionado

Conserva un snapshot inmutable del contenido utilizado por cada campaña.

Una campaña no debe cambiar silenciosamente porque se modificó una plantilla después de su configuración.

Si Meta modifica, deshabilita o invalida una plantilla antes del envío, bloquea el despacho y solicita revisión.

---

## 12. Biblioteca comercial de plantillas

Desarrolla una biblioteca de borradores reutilizables para comercio electrónico.

Incluye casos de uso como:

- Confirmación de pedido.
- Confirmación de pago.
- Pago pendiente.
- Actualización de pedido.
- Pedido enviado.
- Pedido entregado.
- Seguimiento de envío.
- Recuperación de carrito.
- Recuperación de clientes.
- Promociones.
- Nuevos productos.
- Reposición de inventario.
- Fidelización.
- Solicitud de valoración.
- Atención posventa.
- Autenticación.

Cada elemento debe incluir:

- Nombre sugerido.
- Caso de uso.
- Categoría sugerida.
- Contenido.
- Variables.
- Ejemplos.
- Vista previa.
- Recomendaciones.
- Restricciones.

No presentes los borradores de la biblioteca como plantillas aprobadas por Meta.

Permite personalizarlos y enviarlos a revisión.

---

## 13. Customer Data & Audience Engine

Desarrolla un motor de audiencias integrado con el CRM y el sistema de clientes existente.

No crees una base de contactos paralela.

Permite construir audiencias:

- Estáticas.
- Dinámicas.
- Basadas en eventos.
- Basadas en comportamiento.
- Basadas en reglas.
- Generadas mediante asistencia de Ago.

### Criterios de segmentación

Soporta, cuando existan datos reales:

- Nombre.
- Etiquetas.
- Ubicación.
- Idioma.
- Fecha de registro.
- Última interacción.
- Última compra.
- Número de compras.
- Productos adquiridos.
- Categorías adquiridas.
- Importe acumulado.
- Ticket promedio.
- Estado del cliente.
- Frecuencia de compra.
- Carritos abandonados.
- Pedidos pendientes.
- Clientes recurrentes.
- Clientes VIP.
- Clientes inactivos.
- Lead scoring.
- Intención comercial.
- Consentimiento.
- Canal disponible.
- Campos personalizados.

### Constructor de segmentos

Implementa:

- Grupos AND.
- Grupos OR.
- Condiciones anidadas.
- Operadores tipados.
- Rangos.
- Fechas relativas.
- Inclusiones.
- Exclusiones.
- Vista previa de resultados.
- Recuento de contactos.
- Recuento de contactos elegibles.
- Guardado de segmentos.
- Actualización dinámica.

Utiliza una representación estructurada y validada de reglas.

No permitas ejecutar SQL arbitrario generado por usuarios o modelos de IA.

Utiliza consultas parametrizadas y operadores permitidos.

### Segmentación RFM

Implementa, cuando existan datos suficientes:

- Recency.
- Frequency.
- Monetary Value.

Permite identificar segmentos comerciales como:

- Clientes VIP.
- Clientes leales.
- Clientes nuevos.
- Clientes prometedores.
- Clientes en riesgo.
- Clientes inactivos.

### Snapshots

Al ejecutar una campaña, conserva una instantánea de la audiencia y de sus criterios de selección.

Revalida el consentimiento y la elegibilidad individual antes de cada envío.

Una audiencia dinámica no debe introducir destinatarios inesperados en una campaña ya iniciada.

---

## 14. Consent & Preference Engine

Implementa un sistema centralizado de consentimiento y preferencias de comunicación.

El consentimiento no debe inferirse automáticamente por la existencia de un número telefónico, una compra o una conversación anterior.

Registra, según corresponda:

- Tenant.
- Cliente.
- Canal.
- Finalidad.
- Estado.
- Fuente.
- Fecha.
- Evidencia.
- Versión del consentimiento.
- Fecha de revocación.
- Preferencias de comunicación.
- Restricciones aplicables.

Implementa:

- Opt-in.
- Opt-out.
- Preferencias por canal.
- Preferencias por finalidad.
- Listas de supresión.
- Bloqueos.
- Revocaciones.
- Importación controlada.
- Auditoría.
- Gestión de contactos no elegibles.

Integra los mecanismos de baja oficialmente soportados por cada canal.

Reconoce solicitudes claras de dejar de recibir comunicaciones comerciales.

No utilices mensajes ambiguos para impedir o dificultar la baja.

La revocación debe impedir futuros envíos aplicables, incluso cuando el destinatario ya pertenezca a una campaña programada.

No permitas que Ago, las campañas o las automatizaciones eviten este motor.

Adapta los requisitos a las políticas vigentes de Meta y a la normativa de privacidad aplicable.

---

## 15. Marketing Policy Engine

Implementa un motor determinista de políticas como autoridad central de elegibilidad.

Todas las comunicaciones iniciadas por el negocio deben pasar por este motor.

Incluye:

- Campañas.
- Automatizaciones.
- Ago.
- Envíos manuales de marketing.
- Seguimientos.
- Notificaciones.

El motor debe evaluar:

- Tenant.
- Usuario o servicio autorizado.
- Canal.
- Cuenta.
- Número emisor.
- Destinatario.
- Consentimiento.
- Preferencias.
- Listas de supresión.
- Estado de la cuenta.
- Estado de la plantilla.
- Categoría efectiva.
- Idioma.
- Ventana de atención.
- Variables.
- Calidad.
- Restricciones geográficas.
- Límites del proveedor.
- Frecuencia de comunicación.
- Horarios permitidos.
- Presupuesto.
- Límites del plan contratado.
- Estado de campaña.
- Políticas internas.
- Kill switch.

Devuelve decisiones estructuradas equivalentes a:

- ALLOW.
- DENY.
- DEFER.
- REQUIRE_REVIEW.

Incluye códigos de motivo y contexto auditable.

Ejemplos:

- CONSENT_MISSING.
- RECIPIENT_OPTED_OUT.
- TEMPLATE_NOT_APPROVED.
- TEMPLATE_PAUSED.
- CHANNEL_UNAVAILABLE.
- FREQUENCY_LIMIT_REACHED.
- BUDGET_EXCEEDED.
- QUIET_HOURS.
- ACCOUNT_RESTRICTED.
- VARIABLES_MISSING.
- CAMPAIGN_PAUSED.

Adapta estos códigos a las convenciones del repositorio.

No delegues las decisiones de cumplimiento a un LLM.

Aplica una estrategia fail-closed ante ausencia de información crítica.

Revalida la política inmediatamente antes del despacho.

---

## 16. Campaign Engine

Desarrolla un motor integral de campañas comerciales.

### Tipos de campaña

Soporta inicialmente:

- Campaña única.
- Campaña programada.
- Campaña recurrente.
- Campaña segmentada.
- Campaña personalizada.
- Experimentos A/B cuando la infraestructura esté preparada.

### Objetivos

Permite configurar objetivos como:

- Generar ventas.
- Recuperar clientes.
- Fidelizar clientes.
- Promocionar productos.
- Comunicar novedades.
- Recuperar oportunidades.
- Objetivo personalizado.

### Constructor de campañas

Implementa un flujo guiado:

1. Información general.
2. Objetivo.
3. Canal y cuenta emisora.
4. Audiencia.
5. Contenido.
6. Variables.
7. Programación.
8. Presupuesto.
9. Revisión.
10. Confirmación.

Permite guardar borradores en cualquier etapa.

### Configuración

Incluye:

- Nombre.
- Descripción.
- Objetivo.
- Canal.
- Cuenta.
- Audiencia.
- Exclusiones.
- Plantilla.
- Idioma.
- Variables.
- Horario.
- Zona horaria.
- Frecuencia.
- Presupuesto máximo.
- Límites de envío.
- Estrategia de atribución.
- Configuración de experimentos.

### Preflight validation

Antes de activar una campaña, realiza una validación completa.

Muestra:

- Contactos seleccionados.
- Contactos elegibles.
- Contactos excluidos.
- Motivos de exclusión.
- Plantillas disponibles.
- Variables faltantes.
- Restricciones detectadas.
- Costos estimados.
- Límites aplicables.
- Horario.
- Advertencias de calidad.
- Resumen de configuración.

No permitas iniciar campañas con errores bloqueantes.

### Confirmación

Antes de cualquier envío real, exige una confirmación explícita de un usuario autorizado.

La confirmación debe estar asociada a una versión concreta de la campaña.

Cambios materiales posteriores deben invalidar la aprobación anterior.

---

## 17. Ciclo de vida de campañas

Implementa una máquina de estados explícita.

Estados orientativos:

- DRAFT.
- VALIDATING.
- READY.
- SCHEDULED.
- QUEUED.
- RUNNING.
- PAUSING.
- PAUSED.
- COMPLETED.
- COMPLETED_WITH_ERRORS.
- CANCELLED.
- FAILED.
- ARCHIVED.

Define transiciones válidas.

Impide transiciones inconsistentes.

Implementa:

- Guardado.
- Validación.
- Programación.
- Inicio.
- Pausa.
- Reanudación.
- Cancelación.
- Duplicación.
- Archivo.
- Consulta de progreso.
- Historial.

Una campaña cancelada no debe generar nuevos despachos.

Una campaña pausada no debe continuar enviando nuevos mensajes.

Los mensajes ya aceptados por el proveedor pueden no ser recuperables. Refleja esta limitación correctamente en la interfaz.

No presentes la cancelación como una garantía de retirada de mensajes ya enviados.

---

## 18. Campaign Recipient Lifecycle

Gestiona el estado individual de cada destinatario.

Estados internos orientativos:

- PENDING.
- VALIDATING.
- ELIGIBLE.
- EXCLUDED.
- QUEUED.
- PROCESSING.
- ACCEPTED_BY_PROVIDER.
- SENT.
- DELIVERED.
- READ.
- FAILED.
- SKIPPED.
- CANCELLED.
- UNKNOWN.

Diferencia claramente:

- Estado de procesamiento interno.
- Aceptación por Meta.
- Estado de entrega.
- Interacciones.
- Conversión.

No consideres un mensaje entregado únicamente porque la API devolvió una respuesta exitosa.

Registra identificadores del proveedor, timestamps, motivos de error y eventos asociados.

Procesa correctamente webhooks duplicados y fuera de orden.

---

## 19. Dispatch Engine

Implementa un motor de despacho centralizado y reutilizable.

No permitas que cada módulo envíe mensajes directamente a Meta mediante implementaciones independientes.

Utiliza la infraestructura de colas existente.

Si Redis y un sistema de workers compatible ya están disponibles, reutilízalos.

Implementa:

- Colas persistentes según la arquitectura existente.
- Procesamiento por lotes.
- Workers.
- Concurrencia controlada.
- Rate limiting.
- Backpressure.
- Prioridades.
- Reintentos.
- Exponential backoff.
- Jitter.
- Dead-letter queue.
- Idempotencia.
- Reconciliación.
- Control de presupuesto.
- Observabilidad.
- Pausa.
- Cancelación.
- Recuperación ante fallos.

### Aislamiento de carga

Evita que una campaña de alto volumen degrade las conversaciones activas de Ago o la atención al cliente.

Establece prioridades diferenciadas para:

- Mensajería conversacional.
- Comunicaciones transaccionales.
- Automatizaciones.
- Campañas comerciales.

Implementa límites y mecanismos de distribución justa por tenant y cuenta.

### Prevención de duplicados

Utiliza identificadores de despacho únicos y restricciones de integridad.

No prometas entrega exactly-once si el proveedor no ofrece esa garantía.

Ante un timeout o resultado incierto, evita reintentos ciegos que puedan duplicar mensajes.

Registra el estado ambiguo y aplica una estrategia de reconciliación o revisión segura.

### Clasificación de errores

Diferencia:

- Errores transitorios.
- Rate limits.
- Errores permanentes.
- Credenciales inválidas.
- Restricciones de cuenta.
- Destinatarios no elegibles.
- Plantillas inválidas.
- Errores de contenido.
- Resultados inciertos.

No reintentes errores permanentes ni intentes evadir restricciones del proveedor.

---

## 20. Scheduling Engine

Implementa programación confiable de campañas y automatizaciones.

Soporta:

- Fecha y hora específica.
- Zona horaria IANA.
- Campañas recurrentes.
- Ventanas horarias.
- Horarios silenciosos.
- Límites diarios.
- Programación por lotes.
- Reanudación después de interrupciones.

Almacena timestamps en UTC y conserva la zona horaria de configuración.

Considera cambios de horario y fechas ambiguas.

Evita ejecuciones duplicadas después de reinicios o despliegues.

Define qué ocurre con ejecuciones atrasadas.

No ejecutes automáticamente campañas vencidas sin aplicar una política explícita de recuperación.

---

## 21. Frequency Capping

Implementa límites de frecuencia configurables.

Evalúa la frecuencia de comunicación:

- Por destinatario.
- Por canal.
- Por tenant.
- Por cuenta emisora.
- Por categoría.
- Por campaña.
- Por automatización.
- Por período.

Coordina los límites entre campañas y automatizaciones.

Evita que diferentes módulos contacten repetidamente al mismo cliente de forma independiente.

Los límites internos nunca deben permitir superar restricciones de Meta.

No implementes mecanismos de rotación de números o cuentas destinados a eludir restricciones de mensajería.

---

## 22. Automation Engine

Desarrolla un motor de automatizaciones basado en eventos reales del comercio.

Arquitectura conceptual:

TRIGGER → CONDITIONS → ACTIONS → WAIT → BRANCH → GOAL → EXIT.

### Triggers

Soporta eventos disponibles en Agopify:

- Cliente creado.
- Cliente actualizado.
- Producto disponible.
- Carrito creado.
- Carrito abandonado.
- Checkout iniciado.
- Pedido creado.
- Pedido pagado.
- Pago pendiente.
- Pedido enviado.
- Pedido entregado.
- Pedido cancelado.
- Conversación iniciada.
- Conversación abandonada.
- Etiqueta añadida.
- Lead scoring actualizado.
- Cambio de segmento.
- Fecha programada.
- Eventos personalizados autorizados.

No inventes eventos que el sistema no pueda producir de manera fiable.

### Condiciones

Permite evaluar:

- Propiedades del cliente.
- Estado del pedido.
- Estado del carrito.
- Productos.
- Segmentos.
- Consentimiento.
- Ventana de atención.
- Historial de interacción.
- Variables.
- Horarios.
- Frecuencia.
- Eventos anteriores.

### Acciones

Implementa acciones compatibles con el sistema:

- Enviar plantilla.
- Enviar mensaje permitido.
- Esperar.
- Evaluar condición.
- Añadir etiqueta.
- Actualizar atributo autorizado.
- Notificar a un operador.
- Asignar conversación.
- Activar una tarea de Ago.
- Finalizar flujo.

No implementes acciones ficticias.

### Versionado

Cada automatización publicada debe tener una versión inmutable.

Las ejecuciones activas deben conservar la versión correspondiente o migrarse mediante una política explícita.

Editar una automatización no debe alterar silenciosamente las ejecuciones en curso.

### Ejecución durable

Persiste el estado de cada ejecución.

No utilices temporizadores en memoria para esperas prolongadas.

Permite recuperar ejecuciones después de reinicios.

Implementa:

- Idempotencia.
- Reintentos.
- Timeouts.
- Límites de pasos.
- Límites de duración.
- Prevención de ciclos infinitos.
- Cancelación.
- Auditoría.
- Manejo de errores.

---

## 23. Biblioteca de automatizaciones comerciales

Desarrolla automatizaciones preconfiguradas y personalizables.

### Recuperación de carrito abandonado

- Detectar abandono real.
- Esperar un período configurable.
- Comprobar si el carrito sigue vigente.
- Comprobar si el cliente compró.
- Validar consentimiento.
- Validar plantilla.
- Validar frecuencia.
- Enviar comunicación permitida.
- Permitir que Ago atienda la respuesta.
- Finalizar si existe conversión.
- Registrar atribución.

### Confirmación de pedido

- Detectar pedido válido.
- Resolver datos.
- Seleccionar plantilla compatible.
- Validar políticas.
- Enviar notificación.
- Registrar entrega.

### Recordatorio de pago

- Detectar pago pendiente.
- Esperar período configurable.
- Comprobar que continúa pendiente.
- Evitar mensajes después del pago.
- Enviar recordatorio permitido.

### Seguimiento de envío

- Detectar actualización logística.
- Resolver código de seguimiento.
- Validar destinatario.
- Enviar notificación.

### Posventa

- Detectar entrega.
- Esperar período configurable.
- Evaluar condiciones.
- Enviar comunicación permitida.

### Reactivación de clientes

- Detectar inactividad.
- Comprobar segmento.
- Validar consentimiento comercial.
- Seleccionar plantilla de marketing.
- Aplicar límites de frecuencia.
- Medir resultados.

### Otras automatizaciones

- Reposición de inventario.
- Clientes VIP.
- Fidelización.
- Recuperación de conversaciones.
- Seguimiento de leads.
- Recomendaciones comerciales.
- Solicitudes de valoración.

Todas las automatizaciones deben permanecer desactivadas hasta que el comerciante configure y autorice su activación.

---

## 24. Event-Driven Architecture

Integra Agopify Marketing con los eventos de dominio existentes.

Utiliza un catálogo de eventos versionados.

Cada evento debe incluir, según corresponda:

- Event ID.
- Event type.
- Schema version.
- Tenant ID.
- Aggregate ID.
- Occurred at.
- Correlation ID.
- Causation ID.
- Payload.

Implementa transactional outbox cuando sea necesario para garantizar consistencia entre cambios transaccionales y publicación de eventos.

Implementa inbox o deduplicación de consumidores.

Evita procesar eventos de un tenant en otro.

No dependas de consultas periódicas indiscriminadas sobre tablas transaccionales cuando existan eventos confiables.

Reutiliza el mecanismo de eventos existente.

No introduzcas Kafka u otro broker adicional únicamente por motivos de sofisticación arquitectónica.

---

## 25. Integración con Ago AI Core

Ago debe constituir la capa transversal de inteligencia de Agopify Marketing.

No crees otro asistente ni otro core de IA independiente.

Reutiliza:

- Orquestación existente.
- Modelos configurados.
- Herramientas.
- Memoria.
- Contexto comercial.
- RAG.
- Catálogo.
- Lead scoring.
- Historial de conversaciones.
- Políticas de seguridad.

Implementa herramientas tipadas y autorizadas para que Ago pueda interactuar con el dominio de marketing.

### Ago Campaign Builder

Permite al comerciante solicitar campañas mediante lenguaje natural.

Ejemplo:

"Crea una campaña para recuperar clientes que compraron hace más de 60 días y recomendarles productos de la nueva colección".

Ago debe generar una propuesta estructurada que incluya:

- Objetivo.
- Audiencia.
- Canal.
- Plantilla sugerida.
- Variables.
- Programación sugerida.
- Exclusiones.
- Presupuesto estimado.
- Advertencias.
- Métricas objetivo.

La propuesta debe guardarse como borrador revisable.

No activar campañas automáticamente por una instrucción ambigua.

### Ago Audience Builder

Convierte lenguaje natural en reglas de segmentación tipadas.

Valida las reglas.

Muestra al comerciante las condiciones interpretadas.

No ejecuta SQL arbitrario.

### Ago Copywriter

Genera:

- Borradores de plantillas.
- Variantes de mensajes.
- Propuestas de CTA.
- Recomendaciones de tono.
- Sugerencias de personalización.

No modifica directamente el contenido aprobado de una plantilla.

### Ago Product Recommendations

Recomienda productos basándose en:

- Catálogo real.
- Disponibilidad.
- Historial de compras.
- Intereses.
- Contexto.
- Precios vigentes.
- Restricciones comerciales.

No inventa productos, precios, descuentos ni disponibilidad.

### Ago Campaign Insights

Analiza:

- Entrega.
- Lectura.
- Respuestas.
- Conversiones.
- Costos.
- Calidad.
- Segmentos.
- Resultados históricos.

Genera recomendaciones fundamentadas en datos reales.

Diferencia correlaciones de relaciones causales demostradas.

### Ago Send-Time Optimization

Recomienda horarios únicamente cuando exista información suficiente.

Utiliza horarios configurables como fallback.

No inventes predicciones de rendimiento.

### Ago Compliance Assistant

Advierte sobre:

- Categorías potencialmente incorrectas.
- Variables faltantes.
- Mensajes excesivamente promocionales.
- Riesgos de frecuencia.
- Consentimiento.
- Restricciones de Meta.
- Problemas de calidad.

No presenta sus recomendaciones como aprobación oficial de Meta.

### Ago Sales Recovery

Identifica oportunidades comerciales basadas en eventos reales.

Permite sugerir:

- Recuperación de carritos.
- Seguimiento de leads.
- Reactivación.
- Recomendaciones.
- Atención posventa.

Todas las acciones deben pasar por el motor de políticas.

---

## 26. Gobernanza de inteligencia artificial

Implementa niveles de autonomía controlados.

### Nivel 1 — Asistencia

Ago analiza y recomienda.

No modifica configuraciones ni envía mensajes.

### Nivel 2 — Preparación

Ago crea borradores, segmentos y propuestas.

Requiere revisión humana antes de activar campañas.

### Nivel 3 — Automatización autorizada

Ago puede ejecutar acciones dentro de flujos previamente aprobados.

Debe respetar límites, permisos, presupuestos y políticas.

No habilites autonomía ilimitada.

### Controles obligatorios

- Herramientas tipadas.
- RBAC.
- Validación server-side.
- Aislamiento multi-tenant.
- Límites de uso.
- Auditoría.
- Protección frente a prompt injection.
- Separación entre instrucciones y datos.
- Validación de outputs estructurados.
- Restricciones de acciones.
- Presupuestos.
- Kill switch.
- Revisión humana para cambios materiales.

El contenido de clientes, productos, documentos o conversaciones no debe poder alterar las políticas del sistema.

Los modelos de IA no deben acceder a credenciales ni ejecutar operaciones arbitrarias.

La decisión final de elegibilidad corresponde siempre al motor determinista de políticas.

---

## 27. Integración con conversaciones y Ago vendedor

Cuando un destinatario responda a una campaña:

- Identifica el contacto.
- Identifica la conversación.
- Vincula la respuesta con la campaña cuando exista evidencia.
- Recupera el contexto comercial.
- Identifica productos promocionados.
- Identifica la plantilla utilizada.
- Registra la interacción.
- Permite que Ago continúe la conversación según las políticas del comercio.
- Evita duplicar conversaciones.
- Respeta la asignación a operadores humanos.
- Respeta las reglas de handoff.
- Actualiza lead scoring cuando corresponda.

Ago debe comprender el contexto de la campaña sin repetir preguntas innecesarias.

No debe inventar descuentos, condiciones ni beneficios diferentes de los configurados.

Cuando el cliente complete una compra, detén las automatizaciones de recuperación que ya no correspondan.

Implementa correctamente la ventana de atención al cliente de WhatsApp.

El envío de una plantilla no debe considerarse automáticamente una reapertura de la ventana de atención.

---

## 28. Experimentation Engine

Implementa una arquitectura extensible para experimentos A/B.

Soporta, cuando existan capacidades suficientes:

- Variantes de plantilla.
- Variantes de audiencia.
- Horarios.
- CTA.
- Estrategias comerciales.

Cada variante debe utilizar contenido permitido y plantillas habilitadas.

Implementa:

- Asignación aleatoria estable.
- Grupos mutuamente excluyentes.
- Grupo de control opcional.
- Objetivo principal.
- Métricas secundarias.
- Duración.
- Tamaño de muestra.
- Resultados.
- Historial.

No envíes múltiples variantes al mismo destinatario por error.

No declares ganadores estadísticamente concluyentes cuando los datos sean insuficientes.

Diferencia resultados descriptivos de resultados con evidencia estadística.

No optimices campañas únicamente por tasa de lectura si ello perjudica consentimiento, calidad o conversiones.

---

## 29. Analytics Engine

Implementa analítica basada en eventos verificables.

Métricas principales:

- Destinatarios seleccionados.
- Destinatarios elegibles.
- Destinatarios excluidos.
- Mensajes procesados.
- Mensajes aceptados.
- Mensajes enviados.
- Mensajes entregados.
- Mensajes leídos.
- Mensajes fallidos.
- Respuestas.
- Conversiones.
- Pedidos atribuidos.
- Ingresos atribuidos.
- Costos.
- Tasa de entrega.
- Tasa de lectura.
- Tasa de respuesta.
- Tasa de conversión.
- ROAS.
- ROI cuando existan datos suficientes.
- Opt-out rate.
- Calidad.

Define explícitamente el denominador de cada tasa.

No mezcles destinatarios únicos con número total de mensajes.

No interpretes la ausencia de confirmación de lectura como evidencia definitiva de que el mensaje no fue leído.

Implementa agregaciones eficientes por:

- Tenant.
- Canal.
- Cuenta.
- Campaña.
- Automatización.
- Plantilla.
- Segmento.
- Fecha.
- Variante.

Evita consultas analíticas costosas sobre tablas transaccionales críticas.

Utiliza agregaciones, índices y mecanismos compatibles con la infraestructura existente.

---

## 30. Attribution Engine

Desarrolla un sistema de atribución comercial transparente.

Permite vincular campañas y automatizaciones con:

- Conversaciones.
- Sesiones.
- Carritos.
- Checkouts.
- Pedidos.
- Pagos.
- Conversiones.

Utiliza mecanismos verificables:

- Identificadores de campaña.
- Identificadores de mensaje.
- Enlaces de seguimiento autorizados.
- Parámetros UTM.
- Tokens opacos.
- Eventos de interacción.
- Referencias de checkout.
- Identificadores de pedido.

No incluyas información personal sensible en URLs de seguimiento.

Implementa inicialmente modelos de atribución configurables:

- Last eligible touch.
- First eligible touch.
- Direct campaign attribution.

Conserva una arquitectura extensible para modelos posteriores.

Define ventanas de atribución.

Diferencia:

- Conversión directa.
- Conversión asistida.
- Conversión atribuida.
- Conversión no atribuida.

Evita atribuir un mismo pedido como ingreso principal completo a múltiples campañas simultáneamente.

Registra devoluciones, cancelaciones y reembolsos cuando correspondan.

Diferencia ingresos brutos de ingresos netos.

No presentes atribución comercial como prueba automática de causalidad.

---

## 31. Cost & Budget Engine

Implementa control de costos de mensajería.

Consulta las tarifas oficiales vigentes de Meta.

No hardcodees modelos de precios obsoletos.

Considera:

- Categoría efectiva.
- Mercado del destinatario.
- Tarifas vigentes.
- Condiciones de gratuidad.
- Reglas aplicables.
- Costos del proveedor.
- Moneda.
- Costos propios de Agopify cuando corresponda.

Implementa:

- Estimación previa.
- Presupuesto máximo por campaña.
- Presupuesto diario.
- Presupuesto mensual.
- Límites por tenant.
- Alertas.
- Consumo acumulado.
- Reservas de presupuesto.
- Reconciliación.
- Historial.
- Control de concurrencia.

Diferencia:

- Costo estimado.
- Costo reservado.
- Costo observado.
- Costo confirmado.
- Costo pendiente de reconciliación.

No presentes estimaciones como cargos definitivos.

Evita superar presupuestos por condiciones de carrera entre workers.

Si no es posible determinar razonablemente el costo o la elegibilidad, bloquea el envío sujeto a presupuesto o solicita revisión.

Integra la facturación existente de Agopify sin crear un sistema de billing paralelo.

---

## 32. Webhooks y reconciliación

Reutiliza la infraestructura de webhooks de WhatsApp existente.

Implementa los eventos oficiales aplicables a:

- Mensajes entrantes.
- Estados de entrega.
- Lecturas.
- Fallos.
- Plantillas.
- Calidad.
- Categorías.
- Cuentas.
- Restricciones.

Verifica los nombres y payloads vigentes en la documentación oficial.

Requisitos:

- Validación de firma.
- Verificación del origen.
- Procesamiento asíncrono.
- Deduplicación.
- Idempotencia.
- Manejo de eventos fuera de orden.
- Identificación del tenant.
- Correlación.
- Reintentos.
- Dead-letter queue.
- Auditoría.
- Reconciliación periódica.

Responde oportunamente al proveedor y evita procesamiento pesado dentro del request de recepción.

No almacenes payloads sensibles indefinidamente.

Aplica políticas de retención y redacción.

---

## 33. Modelo de datos

Diseña o adapta entidades equivalentes a:

### Campañas

- MarketingCampaign.
- MarketingCampaignVersion.
- CampaignAudienceSnapshot.
- CampaignRecipient.
- CampaignExecution.
- CampaignExperiment.
- CampaignVariant.

### Audiencias

- MarketingAudience.
- AudienceRule.
- AudienceSnapshot.

### Plantillas

- MessageTemplate.
- MessageTemplateVersion.
- TemplateVariable.
- TemplateEvent.
- TemplateSyncJob.

### Automatizaciones

- MarketingAutomation.
- AutomationVersion.
- AutomationExecution.
- AutomationStepExecution.
- AutomationTrigger.

### Consentimiento

- CommunicationConsent.
- CommunicationPreference.
- SuppressionEntry.
- ConsentEvent.

### Despacho

- MessageDispatch.
- DispatchAttempt.
- DeliveryEvent.
- ProviderMessageReference.

### Analítica

- MarketingEvent.
- MarketingConversion.
- AttributionRecord.
- MarketingMetricAggregate.

### Costos

- MarketingBudget.
- BudgetReservation.
- MessagingCostRecord.

Adapta nombres y relaciones a las convenciones existentes.

No crees todas estas tablas automáticamente si algunas responsabilidades pueden resolverse mediante entidades existentes.

Justifica cada nueva entidad.

Implementa:

- Tenant ID.
- Relaciones.
- Índices.
- Restricciones de unicidad.
- Integridad referencial.
- Timestamps.
- Versionado.
- Auditoría.
- Estrategias de archivado.
- Retención.
- Migraciones compatibles.

Utiliza tipos monetarios precisos.

No utilices números de punto flotante para cálculos monetarios críticos.

---

## 34. Seguridad multi-tenant

El aislamiento entre comercios es un requisito crítico.

Implementa controles en:

- API.
- Servicios.
- Repositorios.
- Consultas.
- Workers.
- Jobs.
- Eventos.
- Webhooks.
- Caché.
- Archivos.
- Analítica.
- Herramientas de Ago.

No confíes en identificadores de tenant enviados por el frontend sin validación.

Deriva el contexto del tenant desde mecanismos autenticados.

Valida que:

- La WABA pertenece al tenant autorizado.
- El número emisor pertenece a la cuenta correspondiente.
- La plantilla pertenece a la WABA.
- La audiencia pertenece al tenant.
- Los contactos pertenecen al tenant.
- Los productos y pedidos pertenecen al tenant.
- Los presupuestos pertenecen al tenant.
- Los eventos se procesan dentro del contexto correcto.

Evita fugas de información a través de caché, logs, exportaciones, métricas y contexto de IA.

Implementa pruebas explícitas de acceso cruzado entre tenants.

---

## 35. Roles y permisos

Integra los permisos con el RBAC existente.

Define capacidades equivalentes a:

- marketing.read.
- marketing.campaign.create.
- marketing.campaign.edit.
- marketing.campaign.approve.
- marketing.campaign.launch.
- marketing.campaign.pause.
- marketing.campaign.cancel.
- marketing.template.manage.
- marketing.template.submit.
- marketing.audience.manage.
- marketing.automation.manage.
- marketing.automation.activate.
- marketing.analytics.read.
- marketing.budget.manage.
- marketing.consent.manage.

Adapta los nombres al estándar actual.

Separa permisos de creación, aprobación y ejecución.

Permite establecer controles de aprobación adicionales para campañas de alto impacto cuando corresponda.

No permitas que un usuario con permisos de lectura active campañas o genere costos.

---

## 36. Seguridad operativa

Aplica:

- Principio de mínimo privilegio.
- Gestión segura de secretos.
- Cifrado de credenciales.
- Validación server-side.
- Protección contra XSS.
- Protección contra SSRF.
- Protección contra inyección.
- Validación de archivos.
- Sanitización.
- Rate limiting.
- Protección contra abuso.
- Auditoría.
- Redacción de logs.
- Retención configurable.
- Seguridad de enlaces de seguimiento.

Implementa un audit trail para:

- Creación de campañas.
- Ediciones.
- Aprobaciones.
- Activaciones.
- Pausas.
- Cancelaciones.
- Cambios de presupuesto.
- Cambios de consentimiento.
- Modificaciones de automatizaciones.
- Operaciones de Ago.
- Cambios de permisos.

Registra quién realizó la acción, cuándo, sobre qué recurso y con qué resultado.

---

## 37. Kill switches y feature flags

Implementa mecanismos de control inmediato.

Controles equivalentes a:

- Marketing global enabled.
- WhatsApp marketing enabled.
- Campaign dispatch enabled.
- Automation dispatch enabled.
- Ago marketing actions enabled.
- Tenant marketing enabled.
- Account dispatch enabled.
- Campaign dispatch enabled.

Integra estos controles con el sistema de configuración existente.

Los workers deben comprobar los controles antes de enviar mensajes.

La desactivación debe impedir nuevos despachos sin corromper el estado de ejecución.

Los mensajes ya aceptados por el proveedor pueden continuar su proceso de entrega.

Implementa:

- Pausa global.
- Pausa por tenant.
- Pausa por canal.
- Pausa por cuenta.
- Pausa por campaña.
- Pausa por automatización.

Mantén desactivadas las capacidades de envío real durante el desarrollo y las pruebas.

---

## 38. UX/UI de Agopify Marketing

Desarrolla una experiencia administrativa premium, moderna, minimalista y profesional.

Mantén coherencia con la consola de Agopify y los patrones administrativos establecidos a partir de Shopify.

Utiliza:

- Tailwind CSS a nivel experto.
- Design tokens semánticos.
- Componentes existentes.
- Jerarquía tipográfica consistente.
- Densidad visual profesional.
- Espaciados coherentes.
- Formularios compactos.
- Tablas administrativas.
- Filtros.
- Menús contextuales.
- Dropdowns.
- Modales.
- Popovers.
- Tooltips.
- Estados de carga.
- Skeletons.
- Estados vacíos.
- Feedback contextual.
- Barras de guardado.
- Confirmaciones.
- Navegación mediante teclado.

No introduzcas un sistema de diseño paralelo.

No utilices gradientes, tarjetas sobredimensionadas o decoraciones innecesarias.

Mantén:

- Tema claro.
- Tema oscuro.
- Contrastes adecuados.
- Responsive design.
- WCAG 2.2 AA.
- Textos en español.

Valida todas las vistas en escritorio, tablet y móvil.

Corrige conflictos CSS y reutiliza componentes existentes.

---

## 39. Vistas administrativas requeridas

Implementa las siguientes vistas de manera incremental.

### Información general

- Indicadores.
- Tendencias.
- Campañas recientes.
- Automatizaciones activas.
- Alertas.
- Recomendaciones de Ago.

### Campañas

- Listado.
- Filtros.
- Búsqueda.
- Estados.
- Acciones.
- Constructor.
- Detalle.
- Progreso.
- Destinatarios.
- Resultados.
- Costos.
- Historial.

### Automatizaciones

- Listado.
- Biblioteca.
- Constructor.
- Configuración.
- Versiones.
- Activación.
- Ejecuciones.
- Errores.
- Resultados.

### Audiencias

- Listado.
- Constructor de segmentos.
- Vista previa.
- Contactos elegibles.
- Exclusiones.
- Métricas.
- Segmentación asistida por Ago.

### Plantillas

- Listado.
- Constructor.
- Vista previa.
- Sincronización.
- Estados.
- Calidad.
- Historial.
- Biblioteca.

### Informes

- Rendimiento general.
- Rendimiento por campaña.
- Rendimiento por automatización.
- Rendimiento por plantilla.
- Rendimiento por canal.
- Conversiones.
- Atribución.
- Costos.
- Exportaciones autorizadas.

Cada vista debe utilizar datos reales.

No crees pantallas con botones decorativos, métricas ficticias o funcionalidades simuladas.

---

## 40. Constructor visual de automatizaciones

Desarrolla progresivamente un constructor visual profesional.

Debe permitir representar:

- Trigger.
- Condición.
- Acción.
- Espera.
- Ramificación.
- Objetivo.
- Finalización.

Implementa:

- Configuración contextual.
- Validación de nodos.
- Validación de conexiones.
- Prevención de ciclos no autorizados.
- Detección de nodos desconectados.
- Guardado de borradores.
- Versionado.
- Publicación.
- Simulación.
- Historial.

No priorices un editor visual complejo sobre la confiabilidad del motor de ejecución.

Primero implementa el modelo, validación y runtime de automatizaciones.

Posteriormente desarrolla el editor visual sobre esos contratos.

La simulación no debe generar comunicaciones reales ni costos.

---

## 41. Observabilidad y operación

Integra la observabilidad existente.

Implementa:

- Logs estructurados.
- Correlation IDs.
- Métricas operativas.
- Trazabilidad.
- Health checks.
- Alertas.
- Monitoreo de colas.
- Monitoreo de workers.
- Monitoreo de webhooks.
- Monitoreo de errores de Meta.
- Monitoreo de presupuestos.
- Monitoreo de calidad.

Métricas operativas:

- Queue depth.
- Queue latency.
- Dispatch throughput.
- Dispatch failures.
- Retry rate.
- Dead-letter count.
- Webhook processing latency.
- Duplicate prevention count.
- Policy rejection count.
- Budget rejection count.
- Automation execution latency.

No utilices números telefónicos, identificadores sensibles o datos de alta cardinalidad como etiquetas indiscriminadas de métricas.

Documenta procedimientos de recuperación.

---

## 42. Rendimiento y escalabilidad

Diseña el sistema para crecer sin comprometer el rendimiento de Agopify.

Implementa:

- Paginación server-side.
- Consultas eficientes.
- Procesamiento por lotes.
- Índices apropiados.
- Agregaciones.
- Caché cuando corresponda.
- Control de concurrencia.
- Backpressure.
- Límites por tenant.
- Distribución justa de recursos.
- Procesamiento asíncrono.

Evita:

- Consultas N+1.
- Carga completa de audiencias en memoria.
- Transacciones excesivamente largas.
- Procesamiento masivo dentro de requests HTTP.
- Polling agresivo.
- Duplicación innecesaria de datos.
- Dependencia de procesos en memoria.

Realiza pruebas de carga controladas.

Utiliza proveedores simulados para pruebas de volumen.

No generes tráfico masivo real hacia Meta durante pruebas.

Define objetivos de rendimiento medibles después de establecer la línea base del sistema.

---

## 43. Configuración y variables de entorno

Respeta las convenciones de configuración existentes.

Centraliza:

- Versión de Graph API.
- Configuración de colas.
- Concurrencia.
- Rate limits.
- Timeouts.
- Reintentos.
- Feature flags.
- Retención.
- Configuración de reconciliación.
- Límites operativos.
- Configuración de pruebas.

Actualiza los archivos de ejemplo y esquemas de validación correspondientes.

No introduzcas secretos reales en el repositorio.

No dupliques variables existentes con nombres diferentes.

No utilices variables de entorno para configuraciones específicas de cada comercio cuando estas deban persistirse como configuración multi-tenant.

---

## 44. Estrategia de pruebas

Implementa una estrategia completa.

### Pruebas unitarias

- Validación de plantillas.
- Resolución de variables.
- Segmentación.
- Consentimiento.
- Políticas.
- Presupuestos.
- Máquinas de estados.
- Programación.
- Atribución.
- Clasificación de errores.

### Pruebas de integración

- PostgreSQL.
- Redis.
- Colas.
- Workers.
- Eventos.
- Webhooks.
- Adaptadores.
- Servicios.
- Permisos.
- Ago.

### Contract testing

Valida los contratos de Meta mediante fixtures representativos y documentación oficial.

No asumas que los mocks demuestran compatibilidad real con el proveedor.

### Pruebas end-to-end

- Crear plantilla.
- Sincronizar plantilla.
- Crear audiencia.
- Crear campaña.
- Validar campaña.
- Programar campaña.
- Ejecutar despacho simulado.
- Procesar estados.
- Pausar.
- Reanudar.
- Cancelar.
- Ejecutar automatización.
- Procesar respuesta.
- Registrar conversión.
- Calcular métricas.

### Pruebas de seguridad

- Acceso cruzado entre tenants.
- Escalada de privilegios.
- Manipulación de IDs.
- Webhooks inválidos.
- Prompt injection.
- Inyección.
- SSRF.
- XSS.
- Fugas de secretos.
- Acciones no autorizadas.

### Pruebas de resiliencia

- Caída de Redis.
- Caída de workers.
- Reinicios.
- Timeouts.
- Eventos duplicados.
- Eventos fuera de orden.
- Resultados ambiguos.
- Rate limits.
- Plantillas deshabilitadas.
- Revocación de consentimiento.
- Presupuesto agotado.
- Cancelación durante ejecución.

### Pruebas de interfaz

- Responsive.
- Tema claro.
- Tema oscuro.
- Accesibilidad.
- Formularios.
- Dropdowns.
- Modales.
- Tablas.
- Navegación.
- Estados vacíos.
- Estados de error.

Ejecuta pruebas reales de integración con una cuenta de prueba autorizada únicamente cuando esté disponible.

No declares verificadas capacidades externas que solo hayan sido probadas mediante mocks.

---

## 45. Escenarios críticos de aceptación

Verifica obligatoriamente:

1. Un cliente revoca su consentimiento después de programar una campaña. El envío debe bloquearse.

2. Meta pausa una plantilla mientras una campaña está ejecutándose. Los nuevos despachos deben detenerse.

3. Una campaña se cancela mientras existen mensajes en cola. No deben generarse nuevos envíos.

4. Un worker se reinicia después de procesar parcialmente un lote. No deben producirse duplicados evitables.

5. Meta devuelve un timeout con resultado incierto. No debe ejecutarse un reintento ciego.

6. Dos workers intentan consumir simultáneamente el presupuesto restante. El límite debe mantenerse.

7. Un cliente completa una compra antes de recibir una recuperación de carrito. La automatización debe finalizar.

8. Un usuario intenta acceder a una campaña de otro tenant. El acceso debe rechazarse.

9. Ago intenta utilizar una plantilla no aprobada. El motor de políticas debe impedirlo.

10. Una campaña masiva coincide con conversaciones activas. La atención conversacional debe conservar prioridad.

11. Un webhook duplicado llega varias veces. Las métricas no deben duplicarse.

12. Un webhook llega fuera de orden. El estado no debe retroceder incorrectamente.

13. Se modifica una campaña después de su aprobación. La aprobación debe invalidarse cuando corresponda.

14. Se activa el kill switch. Los nuevos despachos deben detenerse.

15. Se modifica una automatización con ejecuciones activas. Las versiones deben conservarse correctamente.

16. Un destinatario pertenece a varias campañas simultáneas. Deben aplicarse límites de frecuencia globales.

17. Una plantilla contiene variables faltantes. El envío debe bloquearse.

18. El proveedor restringe una cuenta. No deben utilizarse mecanismos para eludir la restricción.

19. Un comercio supera sus límites contratados. Debe aplicarse la política correspondiente.

20. Una compra atribuida es reembolsada. Los informes deben reflejar el ajuste según el modelo de atribución.

---

## 46. Roadmap obligatorio de implementación

Implementa las siguientes fases en orden.

### Fase 0 — Discovery & Architecture

- Auditoría del repositorio.
- Inventario de funcionalidades.
- Identificación de dependencias.
- Documentación.
- Modelo arquitectónico.
- Contratos.
- Riesgos.
- Línea base de pruebas.
- Plan de implementación.

Criterio de salida:

Arquitectura compatible con el sistema existente y dependencias identificadas.

### Fase 1 — Marketing Foundation

- Módulo Marketing.
- Navegación.
- RBAC.
- Feature flags.
- Modelos fundamentales.
- Consentimiento.
- Políticas.
- Auditoría.
- Contratos de canales.

Criterio de salida:

Fundamentos funcionales, aislados y sin capacidad de envío real activada.

### Fase 2 — WhatsApp Template Engine

- Gestión de plantillas.
- Constructor visual.
- Meta API.
- Sincronización.
- Webhooks.
- Variables.
- Estados.
- Biblioteca.

Criterio de salida:

Gestión de plantillas funcional y validada en entornos seguros.

### Fase 3 — Audience Engine

- Segmentación.
- Reglas.
- Audiencias.
- Snapshots.
- Elegibilidad.
- Integración con CRM.
- RFM cuando existan datos.

Criterio de salida:

Audiencias verificables y aisladas por tenant.

### Fase 4 — Campaign & Dispatch Engine

- Constructor de campañas.
- Máquinas de estados.
- Programación.
- Colas.
- Workers.
- Presupuestos.
- Frecuencia.
- Pausa.
- Cancelación.
- Reconciliación.

Criterio de salida:

Campañas completas ejecutables mediante simulación y pruebas controladas.

### Fase 5 — Automation Engine

- Eventos.
- Triggers.
- Condiciones.
- Acciones.
- Ejecuciones durables.
- Versionado.
- Biblioteca de automatizaciones.
- Constructor visual.

Criterio de salida:

Automatizaciones funcionales, recuperables y verificadas sin efectos externos no autorizados.

### Fase 6 — Analytics & Attribution

- Métricas.
- Agregaciones.
- Costos.
- Conversiones.
- Atribución.
- Informes.
- Dashboard.

Criterio de salida:

Indicadores calculados a partir de datos verificables.

### Fase 7 — Ago Marketing Intelligence

- Campaign Builder.
- Audience Builder.
- Copywriter.
- Insights.
- Recomendaciones.
- Seguimiento.
- Herramientas autorizadas.
- Gobernanza de IA.

Criterio de salida:

Ago integrado con controles deterministas, permisos y aprobación humana.

### Fase 8 — Experimentation & Optimization

- Experimentos A/B.
- Optimización de horarios.
- Recomendaciones avanzadas.
- Análisis de segmentos.
- Mejoras de rendimiento.

Criterio de salida:

Optimización basada en datos suficientes y mecanismos verificables.

### Fase 9 — Production Readiness

- Pruebas completas.
- Seguridad.
- Resiliencia.
- Rendimiento.
- Observabilidad.
- Documentación.
- Runbooks.
- Rollback.
- Checklist de lanzamiento.

Criterio de salida:

Sistema técnicamente preparado para una activación productiva controlada.

No actives producción automáticamente al completar esta fase.

---

## 47. Quality Gates entre fases

Antes de avanzar a la siguiente fase:

- Ejecuta build.
- Ejecuta type checking.
- Ejecuta lint.
- Ejecuta pruebas relevantes.
- Verifica migraciones.
- Comprueba compatibilidad.
- Revisa seguridad.
- Revisa aislamiento multi-tenant.
- Verifica contratos.
- Actualiza documentación.
- Registra riesgos pendientes.
- Actualiza IMPLEMENTATION_STATUS.md.

No avances si existen errores críticos introducidos por la fase actual.

No ocultes fallos de pruebas.

Diferencia problemas preexistentes de regresiones nuevas.

No consideres completada una fase únicamente porque existen archivos, componentes o endpoints.

Cada fase debe proporcionar capacidades funcionales verificables.

Si existe un bloqueo externo, registra su alcance y continúa únicamente con tareas independientes que puedan completarse de forma segura.

---

## 48. Estrategia de lanzamiento controlado

Prepara una estrategia de lanzamiento progresivo.

### Etapa 1 — Desarrollo

- Feature flags desactivados.
- Proveedor simulado.
- Datos de prueba.
- Sin costos.
- Sin comunicaciones externas.

### Etapa 2 — Staging

- Infraestructura de pruebas.
- Cuentas autorizadas.
- Destinatarios de prueba.
- Límites reducidos.
- Pruebas end-to-end.

### Etapa 3 — Piloto

- Comercios expresamente autorizados.
- Presupuestos reducidos.
- Campañas pequeñas.
- Supervisión.
- Alertas.
- Aprobación humana.
- Kill switch disponible.

### Etapa 4 — Disponibilidad general

- Activación progresiva.
- Límites por plan.
- Observabilidad.
- Documentación.
- Soporte.
- Monitoreo de calidad.
- Reconciliación de costos.

El paso a cualquier etapa con efectos reales requiere autorización explícita.

No habilites automáticamente el envío comercial para todos los tenants.

---

## 49. Definition of Done global

Agopify Marketing se considera implementado cuando:

- Está integrado de forma nativa con Agopify.
- Reutiliza el CRM existente.
- Reutiliza Ago AI Core.
- Reutiliza la integración oficial de WhatsApp.
- Gestiona plantillas reales.
- Sincroniza estados de Meta.
- Gestiona consentimiento.
- Construye audiencias.
- Crea y programa campañas.
- Controla presupuestos.
- Procesa despachos de forma segura.
- Previene duplicados evitables.
- Gestiona pausas y cancelaciones.
- Ejecuta automatizaciones durables.
- Integra conversaciones.
- Registra conversiones.
- Calcula métricas verificables.
- Controla frecuencia.
- Respeta políticas de Meta.
- Garantiza aislamiento multi-tenant.
- Aplica permisos.
- Mantiene auditoría.
- Dispone de kill switches.
- Ofrece interfaz profesional.
- Soporta tema claro y oscuro.
- Es responsive y accesible.
- Supera las pruebas relevantes.
- Dispone de documentación actualizada.
- Dispone de mecanismos de recuperación y rollback.
- No introduce regresiones críticas.

No declares una funcionalidad completada si depende de permisos, credenciales, APIs o cuentas que no se hayan podido verificar.

Diferencia claramente:

- Implementado.
- Probado localmente.
- Probado con mocks.
- Verificado en staging.
- Verificado con Meta.
- Preparado para producción.
- Activado en producción.

---

## 50. Directiva final de ejecución

Comienza ahora con la auditoría del repositorio de Agopify.

Lee la documentación existente.

Identifica las capacidades reutilizables.

Define la arquitectura compatible.

Crea o actualiza el roadmap persistente.

Establece la línea base de pruebas.

Implementa la Fase 1.

Valida sus criterios de aceptación.

Continúa con las fases posteriores únicamente cuando sus dependencias y quality gates estén satisfechos.

No respondas únicamente con una propuesta conceptual.

No generes una arquitectura desconectada del código real.

No implementes todos los módulos superficialmente para aparentar progreso.

Prioriza funcionalidades completas, seguras y verificables.

No introduzcas dependencias, servicios o modelos de datos innecesarios.

No comprometas las funcionalidades existentes de Agopify.

No actives campañas, automatizaciones ni comunicaciones reales sin autorización.

Mantén un registro persistente del progreso para que futuras sesiones puedan continuar exactamente desde el último estado verificado.

Si la sesión no permite completar todas las fases, finaliza en un punto estable, documenta lo realizado y establece el siguiente paso concreto.

El objetivo es construir Agopify Marketing como un sistema de crecimiento comercial AI-first, omnicanal, seguro, escalable, mantenible y preparado para competir con las plataformas líderes del mercado.

**BUILD INCREMENTALLY. VALIDATE CONTINUOUSLY. PROTECT EXISTING SYSTEMS. NEVER BYPASS POLICIES. SHIP ONLY VERIFIED CAPABILITIES.**