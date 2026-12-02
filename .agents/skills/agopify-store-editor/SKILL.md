---
name: agopify-store-editor
description: Diseña e implementa la evolución AI-First del editor visual de tiendas de Agopify: edición contextual de cada bloque, texto e imagen con IA, composición guiada, preview real y borradores seguros. Úsalo para editor de tienda, copilot de contenido, inspector, bloques editables o solicitudes de llevar el editor al siguiente nivel; no para pulir solo la tienda pública.
---

# Agopify — editor de tienda AI-First

## Misión

Convertir la intención de un comercio en una tienda distintiva y publicable mediante este ciclo: **seleccionar un bloque → expresar un cambio o editarlo directamente → revisar la propuesta sobre la tienda real → aplicar al borrador → publicar conscientemente**. La calidad premium se demuestra con control, precisión visual y resultados útiles, no con un lienzo libre, adornos de IA o una lista interminable de controles.

El editor es un producto guiado por IA, pero la edición manual de cada campo sigue siendo inmediata. El asistente comparte el composer/panel de Inicio; la vista previa de la tienda conserva el protagonismo. Structure organiza, Inspector precisa y el asistente propone. Ninguna región debe duplicar la función de otra.

## Autoridad y límites

- Leer `apps/web/AGENTS.md`, `apps/store/AGENTS.md` y solo las secciones pertinentes de `PROJECT CONSTITUTION.md`, `docs/design/UX-UI-MASTER-SYSTEM.md` (§37–40, §44, §49, §54) y `docs/design/DESIGN-SYSTEM.md`. El código verificable prevalece sobre referencias obsoletas; registrar discrepancias en `docs/agent/context-map.md`.
- Mantener el modelo declarativo de Agopify: `TEMPLATE_SECTIONS`, `HOME_BLOCKS`, layouts, temas/versiones y opciones acotadas. No introducir HTML/CSS/JS arbitrario, posicionamiento libre ni ejecutables de terceros para el comercio.
- Vista previa = storefront SSR real dentro del iframe autorizado con `?editor=`. El bridge tipado y las claves `section.field` conectan selección, cambios y navegación. No crear un renderer paralelo.
- Separar contenido, composición y presentación. IA y controles manuales producen cambios estructurados, validados, reversibles y aplicados al borrador; publicar es otra acción.
- Los hechos comerciales provienen del catálogo y la configuración. Nunca inventar precio, stock, envío, métodos de pago, testimonios, certificaciones o condiciones legales. No reutilizar el runtime del agente de WhatsApp/Instagram.
- Copy visible en español; código e identificadores en inglés. Respetar el diseño de la consola (`--ds-*`) y la identidad de cada tema de tienda (`--store-*`).

## Roles de trabajo

Asignar estas **perspectivas de revisión**, no personas o subagentes obligatorios. Una implementación pequeña puede cubrirlas en una sola pasada; una evolución amplia debe resolver sus decisiones antes de construir:

| Rol | Decide y verifica |
| --- | --- |
| Dirección de producto y experiencia del comercio | Trabajo que se simplifica, alcance, progresión de funciones, claridad de borrador/publicación. |
| Diseño de interacción y accesibilidad | Selección en canvas, edición contextual, jerarquía, teclado, móvil, estados, WCAG 2.2 AA. |
| Dirección de arte de storefront | Resultado visual por familia de tema, recortes, ritmo, tipografía, densidad y coherencia entre bloques. |
| Ingeniería de editor y contratos | Schema, bridge, historial, preview, versionado, compatibilidad de temas y rendimiento. |
| Ingeniería de IA y evaluación | Intenciones, contexto permitido, patches, exclusiones, calidad de texto/imagen y fallos observables. |
| Comercio, seguridad y datos | Veracidad comercial, permisos, aislamiento por tenant, tokens, media, cuotas y publicación segura. |

Para decisiones concretas y criterios de aceptación, leer [roles-and-quality.md](references/roles-and-quality.md).

## Referencias según la tarea

| Necesidad | Leer |
| --- | --- |
| Diseñar una experiencia nueva o una mejora amplia | [experience.md](references/experience.md), luego [evolution.md](references/evolution.md) |
| Cambiar schemas, bridge, borradores o temas | [architecture.md](references/architecture.md) |
| Texto, imagen o composición asistidos por IA | [ai-copilot.md](references/ai-copilot.md) |
| Verificar una implementación | [verification.md](references/verification.md) y [roles-and-quality.md](references/roles-and-quality.md) |

Skills complementarios solo cuando su superficie se toca: `agopify-ui` (consola y DSM), `agopify-storefront-premium` (arte/CRO de la tienda), `agopify-security` (tokens, endpoints, medios), `agopify-data` (persistencia/Prisma), `agopify-implement` (cambio de producto general).

## Flujo para solicitudes de evolución

1. **Diagnosticar la experiencia actual.** Reproducir el recorrido del comercio y distinguir lo implementado de la idea propuesta. Identificar el bloque, la tarea y el punto de fricción; no comenzar por un catálogo de funciones.
2. **Definir el resultado premium.** Describir el recorrido completo para mouse, teclado y móvil; incluir estados vacíos, carga, errores, cuotas, deshacer, borrador y publicación. Definir qué se verá en la tienda real antes de aplicar.
3. **Elegir un corte vertical.** Conectar schema → API/IA si aplica → contrato → storefront → editor → prueba. Preferir una capacidad completa para un bloque o familia representativa antes de extenderla a todos los temas.
4. **Validar el patch.** Campos, tipos, longitudes, permisos, compatibilidad de tema, datos comerciales y medios se verifican del lado del servidor; el cliente aplica mediante helpers de historial. Cambios multifield muestran diff y permiten aceptar partes coherentes cuando sea útil.
5. **Verificar la experiencia.** Correr builds/tests de superficies afectadas, revisar la vista previa real y los estados de interacción. Registrar cambios visibles en `CHANGELOG.md` → `[Unreleased]`. Informar límites observados sin atribuirles paridad o calidad visual no comprobada.

Si la petición es solo crear un plan o skill, entregar un marco ejecutable y criterios de aceptación; no modificar el producto sin que lo pidan.
