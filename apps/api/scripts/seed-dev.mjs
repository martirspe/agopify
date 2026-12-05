import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const localDatabase = 'postgresql://postgres:postgres@localhost:5432/agopify?schema=public';
const dockerDatabase = 'postgresql://postgres:postgres@postgres:5432/agopify?schema=public';
const { NODE_ENV, APP_ENV, DATABASE_URL = localDatabase } = process.env;
const isDevelopment = [NODE_ENV, APP_ENV].every((mode) => mode === undefined || mode === 'development');
const isDockerDevelopment = NODE_ENV === 'development' && APP_ENV === 'development';

// Do not load dotenv or inherit a connection to another database.
if (!isDevelopment || !(DATABASE_URL === localDatabase || (isDockerDevelopment && DATABASE_URL === dockerDatabase))) {
  console.error('El seed solo se puede ejecutar con la configuración estándar de PostgreSQL de desarrollo.');
  process.exit(1);
}

const password = 'AgopifyDev2026!'; // Public fixture password for the local accounts.
const previousTenantNames = ['Negocio de prueba', 'Casa Norte'];
const tenant = { id: 'dev-seed-tenant', slug: 'negocio-de-prueba', name: 'Mi negocio' };
const owner = {
  id: 'dev-seed-owner',
  email: 'consola@example.test',
  fullName: 'Propietario de prueba',
};
const operators = [
  {
    id: 'dev-seed-superadmin',
    email: 'superadmin@example.test',
    fullName: 'Superadministrador de prueba',
    platformRole: 'SUPERADMIN',
  },
  {
    id: 'dev-seed-admin',
    email: 'platform-admin@example.test',
    fullName: 'Administrador de plataforma de prueba',
    platformRole: 'ADMIN',
  },
];
const products = [
  {
    id: 'dev-seed-product-taza',
    handle: 'taza-de-ceramica',
    name: 'Taza de cerámica',
    descriptionShort: 'Taza de cerámica esmaltada de 350 ml.',
    sku: 'DEMO-TAZA',
    basePriceCents: 2990,
    stockQty: 12,
    photo: 'taza.jpg',
    previousPhoto: '3322fe18be86e62c54201f828d3e27f7.jpg',
  },
  {
    id: 'dev-seed-product-cuaderno',
    handle: 'cuaderno-a5',
    name: 'Cuaderno A5',
    descriptionShort: 'Cuaderno de tapa dura con 80 hojas rayadas.',
    sku: 'DEMO-CUADERNO',
    basePriceCents: 2490,
    stockQty: 8,
    photo: 'cuaderno.jpg',
    previousPhoto: '6d7fb05f0eec8f920194fb5356fd5886.jpg',
  },
  {
    id: 'dev-seed-product-bolsa',
    handle: 'bolsa-de-lona',
    name: 'Bolsa de lona',
    descriptionShort: 'Bolsa reutilizable de lona de algodón.',
    sku: 'DEMO-BOLSA',
    basePriceCents: 3590,
    stockQty: 0,
    photo: 'bolsa.jpg',
    previousPhoto: '2db40c6835efe899207396f0fd62c983.jpg',
  },
];

const apiDir = fileURLToPath(new URL('../', import.meta.url));
const uploadsDir = resolve(apiDir, process.env.UPLOADS_DIR ?? 'uploads');
const publicBase = 'http://localhost:3100/api/v1';
const prisma = new PrismaClient({ datasourceUrl: DATABASE_URL });

async function prepareProduct({ photo, ...product }) {
  const bytes = await readFile(join(apiDir, 'seed-data', 'dev', photo));
  const filename = `${createHash('sha256').update(product.id).update(bytes).digest('hex').slice(0, 32)}.jpg`;
  await writeFile(join(uploadsDir, filename), bytes, { flag: 'wx' }).catch((error) => {
    if (error.code !== 'EEXIST') throw error;
  });
  return {
    ...product,
    media: { create: { url: `${publicBase}/media/${filename}`, alt: product.name } },
  };
}

try {
  await mkdir(uploadsDir, { recursive: true });
  const catalog = await Promise.all(products.map(prepareProduct));
  await prisma.$transaction(async (tx) => {
    // Serialize seed runs so simultaneous invocations also create these fixtures once.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('agopify:seed:dev'))`;

    const existingTenant = await tx.tenant.findUnique({
      where: { id: tenant.id },
      select: { name: true },
    });
    if (!existingTenant) {
      await tx.tenant.create({
        data: {
          ...tenant,
          planTrial: false,
          planExpiresAt: null,
          memberships: {
            create: {
              role: 'OWNER',
              user: { create: { ...owner, passwordHash: await bcrypt.hash(password, 12) } },
            },
          },
          salesAgents: { create: { name: 'Ago', companyName: tenant.name } },
        },
      });
    } else if (previousTenantNames.includes(existingTenant.name)) {
      const renamed = await tx.tenant.updateMany({
        where: { id: tenant.id, name: existingTenant.name },
        data: { name: tenant.name },
      });
      if (renamed.count > 0) {
        await tx.salesAgent.updateMany({
          where: { tenantId: tenant.id, name: 'Ago', companyName: { in: previousTenantNames } },
          data: { companyName: tenant.name },
        });
      }
    }

    for (const { previousPhoto, ...product } of catalog) {
      const where = { id: product.id, tenantId: tenant.id };
      const existingProduct = await tx.product.findUnique({
        where,
        select: { media: { where: { kind: 'image' }, select: { id: true, url: true } } },
      });
      if (existingProduct) {
        const { url } = product.media.create;
        const mediaPath = new URL(url).pathname;
        const seedPhoto = existingProduct.media.find((image) =>
          image.url.endsWith(mediaPath) || image.url.endsWith(`/api/v1/media/${previousPhoto}`),
        );
        if (existingProduct.media.length === 0) {
          await tx.product.update({ where, data: { media: product.media } });
        } else if (seedPhoto && seedPhoto.url !== url) {
          await tx.product.update({
            where,
            data: { media: { update: { where: { id: seedPhoto.id }, data: { url } } } },
          });
        }
        continue;
      }

      await tx.product.create({
        data: {
          ...product,
          tenantId: tenant.id,
          status: 'ACTIVE',
          stockUnlimited: false,
          channelListings: { create: { channel: 'WHATSAPP', isPublished: true } },
        },
      });
    }

    const conversations = [
      {
        id: 'dev-seed-conversation',
        channelId: 'dev-seed-whatsapp',
        type: 'WHATSAPP',
        displayName: 'WhatsApp de ejemplo',
        contactName: 'Lucía (ejemplo)',
        messages: [
          'Hola, ¿de qué tamaño es la taza de cerámica?',
          '¡Hola, Lucía! La taza de cerámica tiene una capacidad de 350 ml.',
          '¡Gracias! Me interesa llevar dos.',
        ],
      },
      {
        id: 'dev-seed-instagram-conversation',
        channelId: 'dev-seed-instagram',
        type: 'INSTAGRAM',
        displayName: 'Instagram de ejemplo',
        contactName: 'Mateo (ejemplo)',
        messages: [
          '¡Hola! ¿El cuaderno A5 tiene hojas rayadas?',
          '¡Hola, Mateo! Sí, tiene 80 hojas rayadas y tapa dura.',
          '¡Perfecto! Quiero uno para regalar.',
        ],
      },
    ];
    for (const { id, channelId, type, displayName, contactName, messages } of conversations) {
      if (await tx.conversation.findUnique({
        where: { id, tenantId: tenant.id },
        select: { id: true },
      })) continue;
      const channel = await tx.channel.upsert({
        where: { id: channelId, tenantId: tenant.id },
        update: {},
        create: {
          id: channelId,
          tenantId: tenant.id,
          type,
          displayName,
          healthStatus: 'DISCONNECTED',
        },
      });
      const lastInboundAt = new Date();
      await tx.conversation.create({
        data: {
          id,
          tenantId: tenant.id,
          channelId: channel.id,
          contactName,
          agentEnabled: false,
          lastInboundAt,
          messages: {
            create: [
              {
                direction: 'INBOUND',
                authorType: 'BUYER',
                body: messages[0],
                createdAt: new Date(lastInboundAt.getTime() - 120_000),
              },
              {
                direction: 'OUTBOUND',
                authorType: 'SALES_AGENT',
                body: messages[1],
                createdAt: new Date(lastInboundAt.getTime() - 60_000),
              },
              {
                direction: 'INBOUND',
                authorType: 'BUYER',
                body: messages[2],
                createdAt: lastInboundAt,
              },
            ],
          },
        },
      });
    }

    for (const operator of operators) {
      if (await tx.user.findUnique({ where: { id: operator.id }, select: { id: true } })) continue;

      await tx.user.create({ data: { ...operator, passwordHash: await bcrypt.hash(password, 12) } });
      await tx.platformAuditLog.create({
        data: {
          action: 'operator.created',
          targetUserId: operator.id,
          metadata: { role: operator.platformRole, source: 'dev-seed' },
        },
      });
    }
  });

  console.log('Seed de desarrollo listo con cuentas de prueba, catálogo y conversaciones en Mensajes. Consulta docs/OPERATIONS.md para ver los accesos.');
} catch (error) {
  if (error.code === 'ENOENT') {
    console.error('Falta una fotografía incluida en apps/api/seed-data/dev.');
  } else if (error.code === 'P2002') {
    console.error('Un correo o identificador del seed ya está en uso. El seed no modificó los datos.');
  } else {
    console.error('No se pudo completar el seed. Comprueba que PostgreSQL de desarrollo esté activo y las migraciones aplicadas.');
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
