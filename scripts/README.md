# Scripts

Ejecuta los comandos desde la raíz del repositorio. Los scripts de producción conservan sus rutas porque también pueden ser invocados desde el VPS.

| Ruta | Responsabilidad |
|---|---|
| `deploy.sh`, `backup.sh`, `restore-backup.sh`, `bootstrap-host.sh` | Despliegue y recuperación; ver [guía](../docs/OPERATIONS.md) |
| `dev/` | `local.mjs`: apps en el host; `docker.mjs`: infraestructura, alternativa completa y pruebas aisladas; preparación de plantillas `.env` |
| [`apps/api/scripts/seed-dev.mjs`](../apps/api/scripts/seed-dev.mjs) | `npm run seed:dev`: crea el negocio y las [cuentas de prueba locales](../docs/OPERATIONS.md#cuentas-de-prueba-locales) |
| `themes/` | Creación, catálogo, validación y referencias visuales de temas |
| `ai/` | Evaluaciones, entrenamiento y medición de recomendaciones |
| `data/` | Taxonomía y preparación de la migración inicial |
| `tools/` | Generación de iconos compartidos |
| `qa/check-frontend-boundaries.mjs` | Impide imports de código fuente entre web comercial y consola |
| `qa/check-frontend-runtime.mjs` | Comprueba por HTTP los builds de web y consola con procesos temporales, sin datos de clientes |
| `qa/` | Comprobación de nombres y grupos de las plantillas de entorno |

Los comandos públicos están en [`package.json`](../package.json). `scripts/deploy.sh` es la única entrada para `check`, `first`, `update`, `status` y `logs` en producción. Los scripts de backup, restauración y host son operaciones independientes que llama el despliegue cuando corresponde.
