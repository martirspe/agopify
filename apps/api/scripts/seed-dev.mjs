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
const tenant = { id: 'dev-seed-tenant', slug: 'negocio-de-prueba', name: 'Negocio de prueba' };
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

const prisma = new PrismaClient({ datasourceUrl: DATABASE_URL });

try {
  await prisma.$transaction(async (tx) => {
    // Serialize seed runs so simultaneous invocations also create these fixtures once.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('agopify:seed:dev'))`;

    if (!(await tx.tenant.findUnique({ where: { id: tenant.id }, select: { id: true } }))) {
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

  console.log('Seed de desarrollo listo. Consulta docs/OPERATIONS.md para ver los accesos de prueba.');
} catch (error) {
  if (error.code === 'P2002') {
    console.error('El correo o nombre del negocio de prueba ya está en uso. El seed no modificó los datos.');
  } else {
    console.error('No se pudo completar el seed. Comprueba que PostgreSQL de desarrollo esté activo y las migraciones aplicadas.');
  }
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
