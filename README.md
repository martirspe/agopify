# Agopify

Agopify ayuda a los negocios a vender por WhatsApp, Instagram y su propia tienda web. El monorepo contiene la API, la web comercial, la consola y la tienda pública.

## Inicio rápido

Instala una versión de Node.js compatible con Angular 22 (`^22.22.3`, `^24.15.0` o `>=26.0.0`), npm y Docker con Compose v2. Desde la raíz del repositorio:

```bash
npm ci
npm run dev
```

Abre la consola en http://localhost:4201 para registrar un negocio. La web comercial está en http://localhost:4200, Swagger en http://localhost:3100/docs y cada tienda en `http://{slug}.localhost:4300`.

Con el entorno local levantado, ejecuta `npm run seed:dev` en otra terminal para crear un negocio y acceder a la consola y a Plataforma con las [cuentas de prueba locales](docs/OPERATIONS.md#cuentas-de-prueba-locales).

- [Guía operativa](docs/OPERATIONS.md) para configuración, desarrollo, pruebas, despliegue y recuperación.
- [Contrato de entorno](docs/ENVIRONMENT.md) para plantillas, variables y sus consumidores.
- [Índice de documentación](docs/README.md) para arquitectura, producto, diseño y operación por dominio.
- [Constitución del producto](PROJECT%20CONSTITUTION.md) y [reglas del repositorio](AGENTS.md).
