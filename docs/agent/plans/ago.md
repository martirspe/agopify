# Ago by Agopify

## Punto de partida

La web comercial envía sus turnos a `POST /console-assistant/public/reply`. Su historial vive en el componente de marketing. El contexto público reúne el catálogo de planes y la información publicada sobre el Vendedor IA, la tienda y la automatización. Cuando el modelo no devuelve texto, el servidor responde con orientación local para esos temas. El precio y el primer plan con tienda se resuelven desde el catálogo de facturación. La consola usa `POST /console-assistant/reply` con el usuario y el tenant resueltos por la API. El diagnóstico consulta el avance de configuración del negocio. Las conversaciones guardadas y las preferencias se gestionan por usuario y tenant mediante rutas propias.

Ambas rutas entran a `ConsoleAssistantService` y reutilizan `AiModelRouter`. La primera entrega consolida la identidad base de Ago, el armado de mensajes, el tiempo máximo de espera y la llamada al modelo. Cada ruta conserva su fuente, límites, acciones y respuesta HTTP. El runtime que atiende compradores permanece a cargo del vendedor IA.

La web muestra el panel de Ago en claro y oscuro con cuatro preguntas sugeridas, acciones del servidor con destinos permitidos y reintento. Al cerrar devuelve el foco al activador. La consola conserva su diseño y envía un módulo opcional validado contra una lista fija. La API añade una guía estática para ese módulo al diagnóstico existente. El módulo de navegación carece de autoridad para acceder a recursos.

```mermaid
flowchart LR
  Web[Web comercial] --> Public[Entrada pública]
  Console[Consola] --> Workspace[Entrada autenticada]
  Plans[Catálogo público] --> Public
  Readiness[Diagnóstico del tenant] --> Workspace
  Public --> Reply[Generación compartida de Ago]
  Workspace --> Reply
  Reply --> Router[AiModelRouter]
```

## Entregas siguientes

| Entrega | Alcance y verificación |
| --- | --- |
| Interfaz comercial | Mantener el diseño aprobado para la web y verificar claro y oscuro, móvil, teclado, foco y estados de error. |
| Contexto y conocimiento | Vincular módulos reales de consola con fuentes verificadas. Aplicar alcance por superficie, tenant y permisos antes de recuperar datos. Probar que cambiar de usuario o tenant invalida el contexto anterior y que la web solo recibe conocimiento público. |
| Contrato y streaming | Definir eventos tipados y mantener la respuesta JSON para los consumidores existentes durante la transición. Verificar cancelación, error parcial, fallback, límites y latencia hasta el primer contenido visible. |
| Capacidades operativas | Incorporar consultas de solo lectura mediante servicios existentes. Validar permisos en el servidor para cada operación. Cuando se habiliten escrituras, vincular la confirmación al usuario, tenant y argumentos, y hacerla de un solo uso. |
| Evaluación y despliegue | Medir calidad, latencia y coste por superficie sin registrar conversaciones. Validar ambos clientes antes de retirar rutas de compatibilidad y documentar el rollback de cada entrega que cambie el comportamiento en producción. |

Los contratos actuales devuelven respuestas completas en JSON. La memoria pública persistente, RAG nuevo, streaming, renderizado enriquecido y acciones operativas siguen como propuestas. La evolución de memoria requiere definir retención y controles de acceso antes de guardar datos adicionales.

## Operación de Ago

Si hace falta administrar Ago sin desplegar código, usar `/platform/ago` como pantalla de Operaciones. Empezar por una vista de solo lectura con el estado por superficie, la versión activa y métricas agregadas de latencia, errores y respuestas de respaldo. Incorporar edición únicamente para los ajustes que Operaciones deba cambiar, con permisos dedicados y registro de auditoría. Mantener el catálogo de planes como fuente de precios y los secretos de proveedores en la configuración del servidor.
