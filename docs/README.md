# Documentación de Agopify

Empieza por la [guía operativa](OPERATIONS.md) para arrancar, probar, actualizar o recuperar el servicio. El [contrato de entorno](ENVIRONMENT.md) identifica la configuración de cada proceso.

## Operación por dominio

| Tarea | Guía |
| --- | --- |
| Alta, equipos y recuperación de acceso | [Usuarios y accesos](operations/USUARIOS.md) |
| Operadores, transferencias y suscripciones | [Consola de plataforma](operations/PLATFORM-OPERATIONS.md) |
| Webhooks, Mercado Pago, dominios, catálogo y medición | [Integraciones en producción](operations/PRODUCTION-INTEGRATIONS.md) |
| Infraestructura de medios y correo | [AWS con Terraform](operations/TERRAFORM.md) |
| Conectar canales | [WhatsApp](operations/WHATSAPP-ONBOARDING.md) · [TikTok LIVE](operations/TIKTOK-LIVE.md) |
| Mantener el motor de ventas | [Motor de ventas](ai-core/AI-SALES-ENGINE.md) · [Operación de AI Core](ai-core/OPERATIONS.md) |
| Encontrar un comando | [Índice de scripts](../scripts/README.md) |

## Arquitectura y producto

| Tema | Documentos |
| --- | --- |
| Evolución de Ago y comercio | [Especificación maestra](../AGOPIFY_EVOLUTION_MASTER_PLAN.md) · [Brechas y trazabilidad](architecture/AGOPIFY_ARCHITECTURE_GAP_ANALYSIS.md) · [Roadmap](architecture/AGOPIFY_IMPLEMENTATION_ROADMAP.md) · [Estado de implementación](architecture/AGOPIFY_IMPLEMENTATION_STATUS.md) |
| Reglas y alcance del producto | [Constitución](../PROJECT%20CONSTITUTION.md) · [Hoja técnica](architecture/HOJA-TECNICA-AGOPIFY.md) · [Historial de cambios](../CHANGELOG.md) |
| Catálogo e integraciones externas | [Arquitectura de Integration Core](../INTEGRATION_CORE_ARCHITECTURE.md) · [Guía de desarrollo](architecture/INTEGRATION_CORE_DEVELOPER.md) · [Análisis de brechas](architecture/INTEGRATION_CORE_GAP_ANALYSIS.md) |
| Comercio | [Catálogo para el vendedor IA](commerce/catalogo-ia.md) · [Conversión y recuperación](commerce/CONVERSION.md) · [Propuesta histórica de tienda](commerce/plan-tienda-web.md) |
| IA y ventas | [Arquitectura](ai-core/ARCHITECTURE.md) · [Conversación](ai-core/CONVERSATION_ENGINE.md) · [Memoria](ai-core/MEMORY_ENGINE.md) · [Herramientas](ai-core/TOOL_REGISTRY.md) · [Evaluación](ai-core/EVALUATION.md) · [Documentos de AI Core](ai-core/) |
| Web comercial | [Brief de la landing](product/MARKETING-LANDING-BRIEF.md) |

## Diseño y temas

- [Sistema de diseño](design/DESIGN-SYSTEM.md) y [criterios UX/UI](design/UX-UI-MASTER-SYSTEM.md).
- [Protocolo de implementación UI/UX a partir de referencias](engineering/UI_UX_IMPLEMENTATION_PROTOCOL.md).
- [Selecta](design/SELECTA-DESIGN-SYSTEM.md) y [Rosaline](design/ROSALINE-DESIGN-SYSTEM.md).
- [Contrato y creación de temas](themes/THEMES.md) y [recursos para demos](themes/template-demo-assets.md).

## Auditorías y material de trabajo

- Auditorías de [catálogo](reviews/CATALOG-COMMERCE-AUDIT.md), [consola](reviews/CONSOLE-UX-AUDIT.md) y [temas](reviews/THEMES-AUDIT.md). Los archivos de mediciones asociados están en [revisiones](reviews/).
- Evidencia de validación de [Rosaline](reviews/ROSALINE-VALIDATION.md) y [TikTok LIVE](reviews/TIKTOK-LIVE-VALIDATION.md). Consulta la fecha y el alcance de cada informe antes de usar sus conclusiones para decidir un despliegue.
- [Mapa de código y discrepancias](agent/context-map.md), [planes](agent/plans/), [evaluaciones](agent/evals/), [reportes](agent/reports/) y [referencias de skills](skills/).

Coloca nuevas guías en la carpeta que corresponda a la tarea del lector. Actualiza este índice y los enlaces afectados cuando muevas una guía. Los procedimientos comunes viven en la guía operativa, los nombres de variables en el contrato de entorno y los resultados fechados en sus informes.
