# Auditoría de planes y estrategia comercial

12 de diciembre de 2026. Propuesta para aprobación. El inventario se basa en el repositorio y la comparación en las ofertas públicas de los proveedores. La disponibilidad por comercio depende de su configuración. El modelo económico usa escenarios hasta que existan costos y consumos de producción conciliados.

## Funcionalidades y alcance comercial

| Área | Capacidad observable en el código | Tratamiento comercial propuesto |
| --- | --- | --- |
| Ago vendedor | Perfil, conocimiento, simulador, atención en WhatsApp e Instagram Direct, consulta de catálogo y stock, preparación de pedidos y derivación al equipo | Base de todos los planes, con límites visibles de chats y respuestas. Conexión oficial, credenciales y elegibilidad del canal por cuenta del comercio |
| Operación de conversaciones | Bandeja, atención humana, filtros de compra y pendientes, asignación cuando hay equipo, historial y recordatorios de pago sujetos a política y plantilla | Bandeja, seguimiento y recordatorios transaccionales en todos. Colaboración desde Crece. Distinguir recordatorios de difusión promocional |
| Catálogo e inventario | Productos físicos, digitales y servicios, variantes, colecciones, existencias, stock bajo, importación y exportación | Base en todos. Mostrar qué ocupa la cuota e indicar que las variantes y el almacenamiento tienen costos operativos propios |
| Clientes y pedidos | Fichas, historial, preferencias, pedidos y borradores, estados de pago y entrega, pedidos abandonados | Base en todos. Reportar resultados de Ago como pedidos atribuidos y pagos confirmados según la métrica disponible |
| Cobros y entrega | Configuración de cobros del comercio, enlaces de pago, checkout, reglas de envío, recojo y entrega digital según el producto | Cobros por chat en todos y checkout web desde Crece. Mostrar proveedores, configuración y tarifas propias del comercio |
| Servicios y reservas | Horarios, profesionales y reservas, con flujo por WhatsApp para servicios habilitados | Reservas en todos como propuesta de valor para negocios de servicios. Verificar un flujo real antes de usarlo como reclamo destacado |
| Tienda, dominio y descuentos | Tienda por negocio, diseño y editor visual, catálogo, carrito y checkout, conexión de dominio y cupones | Desde Crece. La suscripción incluye conectar un dominio propio. El registro del dominio es un costo aparte. Separar edición visual de generación con IA |
| Medición y recuperación | Métricas operativas, atribución de pedidos de Ago, seguimiento web con Meta y Google, componentes de recuperación | Métricas operativas en todos. Seguimiento web desde Crece. Identificar los flujos de recuperación efectivamente habilitados antes de anunciarlos |
| IA de tienda y asistente de consola | Cuotas de texto e imágenes en el editor. El asistente de consola tiene rutas y control de frecuencia propios | Cuotas diferenciadas desde Crece para el editor. Asignar presupuesto propio al asistente antes de anunciar una cantidad mensual |
| TikTok LIVE | Campañas en vivo, ofertas, reservas y pedidos con gestión manual de la interacción | Desde Crece. Presentarlo como panel operativo para ventas en vivo |
| Catálogos externos | Magento y WooCommerce conectables. Shopify y PrestaShop están mapeados sin conexión disponible | Escala y Lidera como piloto con alcance definido. A medida para implantaciones complejas. Completar cuotas de sincronización antes de prometerlo como beneficio general |
| Marketing | Resumen, consentimiento y controles sujetos a habilitación. Despacho promocional bloqueado | Mantener envíos masivos y campañas promocionales fuera de la oferta |
| Equipo y administración | Acceso individual, invitaciones, roles, ajustes, seguridad y facturación. Operaciones internas tienen acceso independiente | Autogestión en todos, equipo desde Crece. Acotar soporte y puesta en marcha antes de ofrecer compromisos |

Evidencia interna. [Rutas de consola](../../apps/console/src/app/app.routes.ts), [módulos de API](../../apps/api/src/app.module.ts), [experiencias de Ago](../ai-core/AGO_EXPERIENCES.md), [ventas y reservas](../../apps/api/src/conversations/sales-gateway.service.ts), [Integraciones](../../apps/console/src/app/core/integrations/integrations-state.service.ts), [registro de conectores](../../apps/api/src/commerce-integrations/platform-registry.service.ts), [estado de Marketing](../marketing/IMPLEMENTATION_STATUS.md).

## Límites anteriores al cambio

| Plan | S/ al mes con IGV | Chats nuevos | Respuestas IA | Productos | Usuarios | Cupones activos | Textos / imágenes IA |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Inicia | 29 | 50 | 750 | 25 | 1 | 0 | 0 / 0 |
| Crece | 79 | 400 | 6 000 | 100 | 2 | 5 | 300 / 30 |
| Escala | 199 | 1 200 | 18 000 | 300 | 5 | 20 | 1 000 / 100 |
| Lidera | 549 | 4 000 | 60 000 | 1 000 | 15 | Sin límite fijo | 3 000 / 150 |
| A medida | Cotización | Sin límite fijo en el catálogo | Sin límite fijo | Sin límite fijo | Sin límite fijo | Sin límite fijo | Sin límite fijo |

- La prueba dura siete días, corresponde a Inicia y comparte sus límites. El prepago trimestral, semestral y anual tiene descuentos de 5 %, 10 % y 15 %. Los paquetes son de 100, 500 y 1 000 chats por S/ 15, S/ 65 y S/ 125. Añaden 15 respuestas por chat al saldo del mes.
- Los chats se cuentan por registros de conversación creados en el mes. Se trata de una unidad distinta del contacto activo mensual o de una sesión con IA. Los productos se cuentan por registros del catálogo, incluidos borradores. Los usuarios incluyen propietario e invitaciones pendientes vigentes. La cuenta de cupones usa el indicador de activo. El reinicio mensual usa la zona horaria del proceso.
- La cuota de respuestas es un saldo mensual compartido. También hay usos contabilizados en el simulador y sugerencias de LIVE. Verificar que el comportamiento al agotar la cuota sea consistente entre canales y que los mensajes queden accesibles para atención humana.
- El catálogo declara precio por cotización para A medida y deja sus cuotas sin tope fijo. Para venderlo con margen, acordar capacidad explícita y hacer que el sistema pueda aplicarla por cuenta.

[Catálogo ejecutable](../../apps/api/src/billing/plan-catalog.ts), [cálculo y aplicación de cuotas](../../apps/api/src/billing/plan-limits.service.ts).

## Riesgos que cambian la propuesta

1. **Imágenes del editor.** El código usa `gpt-image-1-mini` por defecto y OpenAI informa que lo retiró el 1 de diciembre de 2026. Agopify admite configurar otro modelo. Validar el modelo activo, la generación de extremo a extremo y el costo por imagen antes de publicar la cuota como disponible. [Editor de tienda](../../apps/api/src/storefront/storefront-ai.service.ts), [retiro del modelo](https://developers.openai.com/api/docs/models/gpt-image-1-mini?site_locale=en).
2. **Costo por respuesta frente a costo por turno.** El contador de respuestas no mide por sí mismo tokens, llamadas auxiliares, reintentos, audio ni la longitud del contexto. Medir costo por turno y por negocio, con p50 y p95, antes de asumir que todo consumo cabe en una tarifa unitaria. El asistente de consola tiene límites de frecuencia y requiere una verificación separada de presupuesto mensual. [Controles de consumo](../../apps/api/src/billing/plan-limits.service.ts), [rutas del asistente](../../apps/api/src/console-assistant/console-assistant.controller.ts).
3. **Cobertura de cuotas.** La creación manual de catálogo valida la cuota y la importación masiva la consulta. El escritor de Integration Core crea productos por otra ruta y no se encontró el mismo control en esa ruta. Confirmar con pruebas de sincronización, cambios de plan y concurrencia. Los controles de IA consultan antes de la operación y contabilizan después, por lo que hace falta validar el tope con solicitudes simultáneas. [Escritor de sincronización](../../apps/api/src/commerce-integrations/catalog-sync-writer.service.ts), [importación](../../apps/api/src/catalog/catalog-import.service.ts).
4. **Costo total del cliente.** Mostrar por separado la suscripción Agopify, los cargos WhatsApp de Meta y la comisión sobre cobros del comercio. Evitar cifras fijas de Meta en el texto del plan y referir a la tabla vigente por país y categoría. Cuantificar escenarios de mensajes de servicio y plantillas antes de publicar una calculadora. [Tarifas de WhatsApp Business](https://whatsappbusiness.com/products/platform-pricing/), [preguntas frecuentes de Meta](https://whatsappbusiness.com/es-la/resources/faq/).

## Economía del catálogo anterior

Modelo ilustrativo por cuenta y mes. Precio al cliente con IGV de 18 %. Ingreso sin IGV = precio / 1,18. Comisión de cobro supuesta = (3,49 % del pago + S/ 1 por transacción) × 1,18, usada como referencia conservadora de caja. Aplicar la tarifa contratada del flujo de facturación real y revisar el tratamiento del crédito fiscal. Costo unitario supuesto de IA en soles: S/ 0,004 por respuesta, S/ 0,003 por texto y S/ 0,15 por imagen. La imagen usa un supuesto de estrés para el reemplazo del modelo. [SUNAT](https://orientacion.sunat.gob.pe/3053-concepto-tasa-y-operaciones-gravadas-igv-empresas), [tarifa pública de referencia de Mercado Pago](https://www.mercadopago.com.pe/herramientas-para-vender/check-out), [precios de modelos de OpenAI](https://developers.openai.com/api/docs/pricing).

| Plan | Ingreso mensual sin IGV | Saldo al 35 % | Saldo al 70 % | Saldo al 100 % | Saldo anual al 100 % | Saldo anual al 100 % si se duplica el costo de respuestas |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Inicia | S/ 24,58 | S/ 21,15 | S/ 20,10 | S/ 19,20 | S/ 16,78 | S/ 13,78 |
| Crece | S/ 66,95 | S/ 52,23 | S/ 41,94 | S/ 33,12 | S/ 24,64 | S/ 0,64 |
| Escala | S/ 168,64 | S/ 127,77 | S/ 96,27 | S/ 69,27 | S/ 46,28 | −S/ 25,72 |
| Lidera | S/ 465,25 | S/ 346,44 | S/ 251,42 | S/ 169,97 | S/ 104,65 | −S/ 135,35 |

El saldo resta comisión de cobro e IA. Todavía debe cubrir nube, base de datos, Redis, búsqueda, medios, tráfico, correo, soporte, devoluciones y otros costos directos. El anual aplica 15 % de descuento y reparte el cargo fijo de una transacción entre 12 meses. Los porcentajes son escenarios de uso simultáneo de las tres cuotas. Incluso antes de esos otros costos, el anual actual queda por debajo de una meta propuesta de 40 % de contribución, al uso máximo, en Escala y Lidera. Si se duplica el costo efectivo por respuesta, ambos quedan con saldo negativo.

## Competidores y decisión comercial

| Oferta | Qué anuncia | Decisión para Agopify |
| --- | --- | --- |
| YaleAtiendo | S/ 54,90, 109,90 y 249,90 al mes, con 200, 1 000 y 2 500 conversaciones de IA. Tienda desde entrada. El proveedor indica precios sin IGV y cargos de Meta aparte. [Planes](https://yaleatiendo.com/pricing) · [base tributaria publicada](https://yaleatiendo.com/blog/cuanto-cuesta-chatbot-whatsapp-peru) | Es la referencia local más cercana. Mostrar cómo se completa el pedido con cobro y dar opción de probar la tienda durante la prueba cuando el costo y los permisos estén controlados. |
| yavendió! | Light anuncia US$ 4,99 al mes, 150 conversaciones y 5 productos. Pro anuncia US$ 99/mes con prepago trimestral, 1 500 conversaciones, tienda y cargos de WhatsApp según condiciones. [Oferta Perú](https://yavendio.com/pe/) | Inicia necesita dar valor a un catálogo real. Evaluar los 100 chats propuestos con un piloto y posicionar Crece alrededor de la venta por chat y tienda. |
| Mugi | Publica un plan Crece de S/ 299 mensual con agente autónomo y alcance de equipo y líneas. Destaca cobros locales y operación de envíos. [Oferta pública](https://mugi.chat/) | Probar efectivamente pago, pedido y entrega en demostraciones para Perú. Documentar qué métodos están disponibles por comercio. |
| Whaticket | Desde US$ 49 por mes, mínimo de tres usuarios, opciones según número y tipo de conexión; el configurador muestra 2 000 respuestas de IA en la base. [Planes](https://whaticket.com/PRECIOS/) | Contrastar el costo de un equipo pequeño y el tipo de conexión. Priorizar el catálogo compartido y el pedido confirmado como argumento de compra. |
| Leadsales | CRM de ventas con bandeja y embudos. API oficial, campañas y oferta comercial de IA sujetas al plan. [Planes](https://leadsales.io/precios/) | Mantener visibles la asignación y el seguimiento. Evaluar demanda de campañas antes de invertir en cerrar esa brecha. |
| Respond.io y Wati | Respond.io publica Growth a US$ 159/mes con flujos y agentes, medido por contactos activos. Wati destaca automatización, bandeja y flujos conectados a Shopify. [Respond.io](https://respond.io/pricing) · [Wati](https://www.wati.io/pricing/) | Usar como referencia de equipos que crecen. Cobrar puesta en marcha y soporte complejo según alcance. Priorizar Magento y WooCommerce donde haya clientes, antes de ofrecer más conectores. |

Los contadores publicados son distintos. Para una comparación comercial, simular un negocio con el mismo número de usuarios y canales, mezcla de chats nuevos y recurrentes, mensajes por chat, pedidos, tipo de conexión, impuestos y condición de prepago. La investigación compara lo que cada proveedor anuncia públicamente. La equivalencia de flujos y la calidad de atención requieren pruebas prácticas.

## Oferta provisional para pilotear

El catálogo de facturación aplica estos precios y cuotas para las nuevas compras. El prepago trimestral, semestral y anual ofrece 5 %, 7 % y 10 %, respectivamente. Cada comercio paga sus cargos aplicables de WhatsApp Business a Meta. Los medios de la plataforma se presupuestan en S3 y CloudFront dentro del modelo de MARRSO. Los límites del catálogo se aplican a las suscripciones activas y a las nuevas altas. Los packs acreditados conservan su saldo. Los conectores en piloto y las condiciones de soporte requieren validación operativa antes de incorporarse a la oferta.

Precios mensuales con IGV. Cuotas de respuestas dimensionadas de forma independiente del número de chats. El tope de imágenes queda condicionado a la prueba del proveedor y al costo medido.

| Plan | Precio | Chats / respuestas al mes | Productos / usuarios | Cupones activos | Textos / imágenes al mes | Diferenciador |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Inicia | S/ 39 | 100 / 1 200 | 50 / 1 | 0 | 0 / 0 | Ago en chat, catálogo, stock, pedidos, cobros, seguimiento, reservas y métricas operativas |
| Crece | S/ 99 | 350 / 3 500 | 150 / 3 | 10 | 150 / 8 | Tienda, checkout web, dominio propio, medición, colaboración y panel de LIVE |
| Escala | S/ 249 | 900 / 8 500 | 400 / 6 | 25 | 400 / 20 | Más capacidad y equipo. Piloto de un conector Magento o WooCommerce con sincronización acotada y puesta en marcha cotizada |
| Lidera | S/ 599 | 2 200 / 20 000 | 1 000 / 12 | 60 | 900 / 40 | Volumen, soporte prioritario con horario y alcance definidos, y conectores habilitados según el piloto |
| A medida | Cotización | Compromiso negociado | Compromiso negociado | Según acuerdo | Según acuerdo | Integración y acompañamiento presupuestados, cuotas exigibles y condiciones explícitas de exceso |

Con descuento anual candidato de 10 %, cuotas consumidas al 100 % y los costos variables ilustrativos que se detallan abajo, la contribución estimada es S/ 17,40 (58,5 %), S/ 42,09 (55,7 %), S/ 112,39 (59,2 %) y S/ 265,86 (58,2 %) respectivamente. Si se duplica el costo por respuesta, baja a 42,4 %, 37,2 %, 41,3 % y 40,7 %. La meta de 40 % sobre ingresos sin IGV es un criterio propuesto para el piloto. La contribución debe cubrir costos fijos, adquisición y obligaciones fiscales antes de que MARRSO obtenga utilidad.

- **Prueba.** Conservar siete días sin tarjeta y el límite vigente de 50 chats durante el piloto. Medir conexión, catálogo cargado y primer pedido atribuido. Probar acceso guiado a la tienda en un grupo acotado cuando estén resueltos el costo y la activación.
- **Extras.** Probar packs prepagados de 100 chats y 800 respuestas por S/ 19, 500 y 4 000 por S/ 79, o 1 000 y 8 000 por S/ 149. Mantener saldo y vencimiento visibles. Vender horas de implantación, migración o sincronización especial por alcance. Separar los paquetes del costo de Meta.
- **Avisos de uso.** Mostrar consumo y fecha de reinicio, alertar al 70 % y 90 %, y explicar qué sigue operativo al 100 %. Medir si conviene agregar un paquete separado de respuestas para negocios con muchos clientes recurrentes.
- **Migración.** Pilotear con altas nuevas. Aplicar el catálogo vigente a las suscripciones activas y comunicar las nuevas cuotas. La aprobación de la propuesta precede cualquier cambio.

## Rentabilidad para MARRSO

La infraestructura descrita en el repositorio usa un VPS con nginx y Docker para las aplicaciones, PostgreSQL, Redis y Qdrant. Los medios se almacenan en S3 y se entregan por CloudFront. Cloudflare administra el DNS de la configuración documentada. Amazon SES entrega correo transaccional y SNS sirve para alertas. Conciliar la infraestructura desplegada, la configuración comercial contratada y las facturas por ambiente. [Operaciones](../OPERATIONS.md) · [Infraestructura de medios, email y DNS](../operations/TERRAFORM.md).

| Costo | Qué incluir y cómo asignarlo |
| --- | --- |
| VPS y datos | CPU, RAM, discos, PostgreSQL, Redis, Qdrant, tráfico, IP, entornos no productivos y margen para aumentar capacidad. Registrar la base fija y el incremento de capacidad cuando se añaden cuentas. Contar cada servicio una sola vez cuando viene incluido en el VPS. |
| S3 y CloudFront | GB-mes de medios, versiones no vigentes y copias, operaciones de escritura y lectura, solicitudes de CDN, egreso por región, recuperaciones e invalidaciones cuando apliquen. Asignar por uso medido o por un indicador documentado, y conciliar con el total facturado. [Amazon S3](https://aws.amazon.com/s3/pricing/) · [CloudFront](https://aws.amazon.com/cloudfront/pricing/) |
| Cloudflare y dominios | Suscripción realmente contratada, productos y sobrecargos facturados, DNS bajo la configuración real, renovaciones del dominio Agopify y dominios propios de MARRSO imputables al producto. Prorratear renovaciones anuales. El coste de registro de dominios de clientes va en su evaluación salvo que MARRSO lo incluya por contrato. [Planes de Cloudflare](https://www.cloudflare.com/plans/) · [Cloudflare Registrar](https://www.cloudflare.com/products/registrar/) |
| OpenAI y otros proveedores de IA | Tokens de entrada, caché y salida por modelo, reintentos, embeddings, audio, imágenes, editor, simulador, asistente de consola y público. Imputar las pruebas al costo de adquisición y separar llamadas cobradas que no acaban en una respuesta visible. Conciliar USD/PEN e impuestos aplicables. [Precios de OpenAI](https://developers.openai.com/api/docs/pricing) |
| Correo, observabilidad y continuidad | SES, SNS, adjuntos, registros, métricas, alertas, retención, backups fuera del VPS y ensayos de restauración. Asignar el consumo por cuenta y el mínimo contratado al presupuesto fijo. [Amazon SES](https://aws.amazon.com/ses/pricing/) |
| Facturación y riesgo | Comisión del cobro de la suscripción, contracargos, devoluciones, descuentos, impuestos y tipo de cambio. Conciliar contra liquidaciones. Si MARRSO subsidia Meta, dominios o integraciones de un cliente, cargar ese subsidio a la cuenta. |
| Personal y operación | Horas cargadas de soporte, implementación, mantenimiento, ingeniería, seguridad, herramientas, contabilidad y administración. Separar horas imputables al cliente de trabajo fijo. Cobrar migraciones y servicios a medida por un alcance acordado. |
| Adquisición y retención | Publicidad, comisiones comerciales, demos, horas de ventas y consumo de pruebas. Medir CAC por canal y plan, cancelaciones, renovación y recuperación de la inversión por cohorte. Si se deduce adquisición del resultado mensual, evitar volver a cargar el mismo gasto en los costos fijos. |

### Escenario de operación ilustrativo

Los importes en soles son supuestos reemplazables por facturas y tiempos reales. El gasto fijo mensual de ejemplo es **S/ 3 200**, distribuido en VPS y capacidad base (350), respaldos y continuidad (200), Cloudflare y base de CDN (100), dominios propios (50), observabilidad y herramientas (100), ingeniería y mantenimiento (1 500), administración (500) y operación comercial fija (400). La puesta en marcha y el soporte imputable por cliente se tratan como variables.

| Costo variable adicional por cuenta y mes | Inicia | Crece | Escala | Lidera |
| --- | ---: | ---: | ---: | ---: |
| S3 y CloudFront por uso incremental | 0,50 | 2,00 | 5,00 | 15,00 |
| SES, SNS y correo incremental | 0,10 | 0,40 | 1,00 | 3,00 |
| Soporte y operación por cuenta | 3,00 | 8,00 | 16,00 | 40,00 |
| Reserva para uso de otros recursos, incidencias y reembolsos | 2,40 | 3,60 | 8,00 | 22,00 |
| Total adicional al cobro de la suscripción y al uso de IA modelado | **6,00** | **14,00** | **30,00** | **80,00** |

Con una mezcla hipotética de 40 % Inicia, 40 % Crece, 15 % Escala y 5 % Lidera, el catálogo candidato deja **S/ 53,95 de contribución media por cuenta y mes**, con prepago anual y uso completo. Cubrir S/ 3 200 de costos fijos requiere **60 cuentas pagadoras activas**. Si se duplica el costo efectivo por respuesta, la contribución media cae a S/ 37,33 y se requieren **86 cuentas**. Ambos umbrales se calculan antes de CAC variable, impuestos sobre la utilidad y saltos de capacidad. Recalcular cuando cambie la mezcla, el costo por turno o el tamaño del VPS. Para incorporar adquisición al escenario mensual, sumar al numerador los costos variables de adquisición del mes. Para evaluar cada cohorte, comparar el CAC con la contribución acumulada durante la permanencia observada.

## Rentabilidad para el negocio cliente

**Valor neto mensual** = margen de pedidos incrementales atribuibles + ahorro operativo comprobado − suscripción − cargos incrementales de canales − extras − dominio mensualizado − implementación y trabajo adicional mensualizados. Calcular el margen por pedido después de mercadería, descuentos, devoluciones, subsidios de entrega y comisión de la pasarela. Contar como incrementales los pedidos que superan una línea base comparable. En reservas, usar la contribución de citas efectivamente atendidas. Valorar el tiempo ahorrado al costo cargado por hora.

Ejemplo para Perú con los precios candidatos mensuales. Ticket de S/ 100 y S/ 30 de margen directo antes de pasarela. Con una comisión ilustrativa equivalente a 3,49 % + S/ 1 + IGV, quedan **S/ 24,70 por pedido**. Se usa 35 % de la cuota de chats, 75 % atendidos por WhatsApp, seis mensajes salientes por chat de WhatsApp y un cargo supuesto de S/ 0,10 por mensaje facturable. El escenario base supone que se factura el 50 % de esos mensajes y el exigente, el 100 %. Se incluyen S/ 10 al mes por dominio propio donde hay tienda, como ejemplo de prorrateo. Utilizar el tarifario y los cargos efectivos por comercio, ventana y categoría, incluidos mensajes a contactos recurrentes. [Mercado Pago Perú](https://www.mercadopago.com.pe/herramientas-para-vender/check-out) · [Tarifas de WhatsApp Business](https://whatsappbusiness.com/products/platform-pricing/).

| Plan | Costo mensual base del cliente | Pedidos incrementales para cubrirlo | Pedidos requeridos si se factura todo el volumen modelado |
| --- | ---: | ---: | ---: |
| Inicia | S/ 46,88 | 2 | 3 |
| Crece | S/ 136,56 | 6 | 7 |
| Escala | S/ 329,88 | 14 | 17 |
| Lidera | S/ 782,25 | 32 | 39 |

El ejemplo excluye horas ahorradas, servicios de implementación y extras. Cada negocio debe introducir su margen, costo de atención y volumen. Para una tienda con S/ 10 de contribución por pedido, Crece requeriría 14 pedidos incrementales en el escenario base. Para un negocio con S/ 24,70 por pedido que ahorra S/ 50 al mes en trabajo medido, requeriría 4. Un plan se recomienda si el valor observado o demostrado durante la prueba supera el costo total y el negocio tiene demanda suficiente para aprovecharlo.

### Condiciones propuestas para aprobar el lanzamiento

- **MARRSO:** alcanzar la meta de contribución con facturas reales, verificar el consumo p95 y el salto de capacidad de infraestructura, y mantener resultado operativo positivo en el escenario aprobado después de costos fijos y adquisición. Revisar la recuperación por cohorte y el flujo de caja de planes anuales.
- **Clientes:** demostrar valor neto positivo en los segmentos objetivo con pedidos o reservas pagadas, ahorro de atención y cargos efectivos del canal. Registrar resultados por perfil, incluidos comercios de ticket bajo y baja frecuencia. Presentar la cuota, los cargos de terceros y el costo estimado antes de la compra.
- **Precio y alcance:** ajustar el precio, las cuotas o el acompañamiento si alguno de los dos lados no cumple. Luego pedir aprobación del catálogo definitivo para la consola.

## Validación antes de publicar

1. Conciliar un mes de facturas y telemetría agregada por plan. Incluir tokens y audio, imágenes, cómputo, almacenamiento, egreso, correo, comisión de cobro, soporte, reembolsos y uso de prueba. Simular CAC y retención aparte para validar recuperación y utilidad.
2. Comprobar el alcance real de cuotas y activaciones en pruebas de integraciones, canales, uso concurrente, agotamiento y renovación. Verificar el proveedor de imágenes vigente y el flujo de soporte prioritario.
3. Pilotear la propuesta y comparar conversión, primer pedido pagado, satisfacción, presión de cuota y contribución. Ajustar precios o capacidades con esos datos.
4. Tras aprobación, aplicar primero el catálogo, controles y comunicación en consola. La publicación comercial en la web requiere confirmación aparte.
