import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { MarketingTemplateDraftsController } from '../src/marketing/marketing-template-drafts.controller';
import { MarketingTemplateDraftsService } from '../src/marketing/marketing-template-drafts.service';
import type { TemplateResolutionResult } from '../src/marketing/marketing-variable-bindings';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Marketing template drafts (isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
  let app: NestFastifyApplication;
  let tenantId: string;
  const url = '/marketing/whatsapp/template-drafts';

  beforeAll(async () => {
    const [database] = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(database.name).toBe('agopify_test');
    const module = await Test.createTestingModule({
      controllers: [MarketingTemplateDraftsController],
      providers: [
        MarketingTemplateDraftsService,
        PlanLimitsService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    const adapter = new FastifyAdapter();
    adapter.getInstance().addHook('preHandler', (request, _reply, done) => {
      Object.assign(request, {
        user: {
          tenantId,
          userId: 'fixture',
          membershipRole: request.headers['x-fixture-role'] ?? 'OWNER',
        },
      });
      done();
    });
    app = module.createNestApplication<NestFastifyApplication>(adapter);
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    await adapter.getInstance().ready();
  });

  afterAll(async () => {
    await app?.close();
    await prisma.$disconnect();
  });

  it('checks saved bindings against related tenant records without returning their values', async () => {
    const slugs = [randomUUID(), randomUUID()];
    try {
      const [owner, other] = await Promise.all(
        slugs.map((slug) =>
          prisma.tenant.create({
            data: {
              slug,
              name: 'Comercio de prueba',
              planTier: 'GROW',
              planTrial: false,
            },
          }),
        ),
      );
      tenantId = owner.id;
      const product = await prisma.product.create({
        data: {
          tenantId,
          handle: 'bolso',
          name: 'Bolso de prueba',
          status: 'ACTIVE',
          basePriceCents: 2990,
          metafields: [{ key: 'material', namespace: 'ficha', value: 'Lona' }],
        },
      });
      const outsider = await prisma.product.create({
        data: {
          tenantId: other.id,
          handle: product.handle,
          name: 'Ajeno',
          status: 'ACTIVE',
          basePriceCents: 100,
        },
      });
      const channel = await prisma.channel.create({
        data: { tenantId, type: 'WHATSAPP' },
      });
      const conversation = await prisma.conversation.create({
        data: {
          tenantId,
          channelId: channel.id,
          contactName: 'Cliente de prueba',
        },
      });
      const unrelated = await prisma.conversation.create({
        data: { tenantId, channelId: channel.id },
      });
      const order = await prisma.order.create({
        data: {
          tenantId,
          conversationId: conversation.id,
          totalCents: 2500,
          couponCode: 'PRUEBA',
          trackingCode: 'TRACK-TEST',
          items: {
            create: {
              productId: product.id,
              title: product.name,
              unitCents: 2990,
              totalCents: 2990,
            },
          },
        },
      });
      const payment = await prisma.payment.create({
        data: {
          tenantId,
          orderId: order.id,
          flow: 'COMMERCE_CHECKOUT',
          amountCents: 2500,
          idempotencyKey: randomUUID(),
        },
      });
      const billingPayment = await prisma.payment.create({
        data: {
          tenantId,
          orderId: order.id,
          flow: 'BILLING_SUBSCRIPTION',
          amountCents: 100,
          idempotencyKey: randomUUID(),
        },
      });
      const context = {
        conversationId: conversation.id,
        productId: product.id,
        orderId: order.id,
        paymentId: payment.id,
      };
      const variableBindings = [
        { variable: 'comercio', source: 'STORE_NAME' },
        { variable: 'cliente', source: 'CUSTOMER_NAME' },
        { variable: 'producto', source: 'PRODUCT_NAME' },
        { variable: 'pedido', source: 'ORDER_CODE' },
        { variable: 'total', source: 'ORDER_TOTAL' },
        { variable: 'importe', source: 'PAYMENT_AMOUNT' },
        { variable: 'rastreo', source: 'SHIPMENT_TRACKING_CODE' },
        { variable: 'cupon', source: 'DISCOUNT_CODE' },
        {
          variable: 'material',
          source: 'PRODUCT_METAFIELD',
          key: 'material',
          namespace: 'ficha',
        },
      ];
      const draft = {
        name: 'contexto',
        language: 'es_PE',
        requestedCategory: 'UTILITY',
        body: variableBindings
          .map((binding) => `Dato {{${binding.variable}}}.`)
          .join(' '),
        variableExamples: [{ variable: 'importe', value: 'S/ 10' }],
      };
      const create = (bindings: unknown) =>
        app.inject({
          method: 'POST',
          url,
          payload: { ...draft, variableBindings: bindings },
        });
      expect(
        (await create([{ variable: 'cliente', source: 'CUSTOMER_PHONE' }]))
          .statusCode,
      ).toBe(400);
      expect(
        (await create([variableBindings[0], variableBindings[0]])).statusCode,
      ).toBe(400);
      expect(
        (await create([{ variable: 'material', source: 'PRODUCT_METAFIELD' }]))
          .statusCode,
      ).toBe(400);
      const created = await create(variableBindings);
      expect(created.statusCode).toBe(201);
      const { id } = created.json<{ id: string }>();
      const resolve = (payload: object, revision = 1, role = 'OWNER') =>
        app.inject({
          method: 'POST',
          url: `${url}/${id}/resolution`,
          payload: { revision, ...payload },
          headers: { 'x-fixture-role': role },
        });
      const resolved = await resolve(context);
      expect(resolved.statusCode).toBe(200);
      expect(resolved.headers['cache-control']).toBe('no-store');
      expect(resolved.json<unknown>()).toEqual({
        revision: 1,
        ready: true,
        variables: variableBindings.map(({ variable }) => ({
          variable,
          status: 'RESOLVED',
        })),
      });
      const orderOnly = (
        await resolve({ orderId: order.id })
      ).json<TemplateResolutionResult>();
      expect(orderOnly.ready).toBe(false);
      expect(orderOnly.variables).toContainEqual({
        variable: 'importe',
        status: 'SOURCE_UNAVAILABLE',
      });
      expect(orderOnly.variables).toContainEqual({
        variable: 'material',
        status: 'SOURCE_UNAVAILABLE',
      });
      expect((await resolve(context, 1, 'AGENT')).statusCode).toBe(403);
      expect((await resolve(context, 2)).statusCode).toBe(409);
      expect(
        (await resolve({ ...context, tenantId: other.id })).statusCode,
      ).toBe(400);
      expect(
        (await resolve({ ...context, productId: outsider.id })).statusCode,
      ).toBe(422);
      expect(
        (await resolve({ ...context, conversationId: unrelated.id }))
          .statusCode,
      ).toBe(422);
      expect(
        (await resolve({ ...context, paymentId: billingPayment.id }))
          .statusCode,
      ).toBe(422);
      const manualCustomer = await prisma.manualCustomer.create({
        data: { tenantId, name: 'Cliente manual de prueba' },
      });
      const manual = (
        await resolve({ manualCustomerId: manualCustomer.id })
      ).json<TemplateResolutionResult>();
      expect(manual.ready).toBe(false);
      expect(manual.variables).toContainEqual({
        variable: 'cliente',
        status: 'RESOLVED',
      });
      expect(
        (await resolve({ ...context, manualCustomerId: manualCustomer.id }))
          .statusCode,
      ).toBe(422);
      tenantId = other.id;
      expect((await resolve(context)).statusCode).toBe(404);
      tenantId = owner.id;

      const edit = (revision: number, changes: object = {}) =>
        app.inject({
          method: 'PUT',
          url: `${url}/${id}`,
          payload: { ...draft, revision, ...changes },
        });
      const compatible = await edit(1);
      expect(compatible.statusCode).toBe(200);
      expect(compatible.json<unknown>()).toMatchObject({ variableBindings });
      expect((await resolve(context, 2)).json<unknown>()).toMatchObject({
        ready: true,
      });
      const cart = await prisma.recoveryCart.create({
        data: {
          tenantId,
          sessionHash: randomUUID(),
          consentVersion: 'test',
          expiresAt: new Date(Date.now() + 60_000),
          items: [{ handle: product.handle, quantity: 2 }],
        },
      });
      const cartDraft = await edit(2, {
        body: 'Unidades: {{cantidad}}.',
        variableBindings: [{ variable: 'cantidad', source: 'CART_QUANTITY' }],
      });
      expect(cartDraft.statusCode).toBe(200);
      expect(
        (
          await resolve({ cartId: cart.id, productId: product.id }, 3)
        ).json<unknown>(),
      ).toMatchObject({
        ready: true,
        variables: [{ variable: 'cantidad', status: 'RESOLVED' }],
      });
      expect(
        (await resolve({ cartId: cart.id, orderId: order.id }, 3)).statusCode,
      ).toBe(422);
      await prisma.recoveryCart.update({
        where: { id: cart.id },
        data: { revokedAt: new Date() },
      });
      expect((await resolve({ cartId: cart.id }, 3)).statusCode).toBe(422);
      expect(
        (
          await edit(3, {
            body: 'Unidades: {{cantidad}}.',
            variableBindings: [],
          })
        ).statusCode,
      ).toBe(200);
      expect((await resolve({}, 4)).json<unknown>()).toMatchObject({
        ready: false,
        variables: [{ variable: 'cantidad', status: 'UNBOUND' }],
      });
    } finally {
      await prisma.tenant.deleteMany({ where: { slug: { in: slugs } } });
    }
  });

  it('validates local drafts, isolates tenants and rejects lost updates', async () => {
    const slugs = [randomUUID(), randomUUID()];
    try {
      const [owner, other] = await Promise.all(
        slugs.map((slug) =>
          prisma.tenant.create({
            data: { slug, name: slug, planTier: 'GROW', planTrial: false },
          }),
        ),
      );
      tenantId = owner.id;
      const draft = {
        name: 'oferta',
        language: 'es_PE',
        requestedCategory: 'MARKETING',
        body: '',
      };
      expect(
        (
          await app.inject({
            method: 'POST',
            url,
            payload: draft,
            headers: { 'x-fixture-role': 'AGENT' },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (
          await app.inject({
            method: 'POST',
            url,
            payload: { ...draft, tenantId: other.id },
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.inject({
            method: 'POST',
            url,
            payload: { ...draft, name: 'Oferta' },
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.inject({
            method: 'POST',
            url,
            payload: { ...draft, footer: 'x'.repeat(61) },
          })
        ).statusCode,
      ).toBe(400);
      const invalidLink = await app.inject({
        method: 'POST',
        url,
        payload: {
          ...draft,
          buttons: [
            {
              type: 'URL',
              text: 'Ver tienda',
              destination: 'http://example.test',
            },
          ],
        },
      });
      expect(invalidLink.statusCode).toBe(400);
      const created = await app.inject({
        method: 'POST',
        url,
        payload: {
          ...draft,
          header: 'Hola',
          footer: 'Gracias',
          buttons: [
            {
              type: 'URL',
              text: 'Ver tienda',
              destination: 'https://example.test',
            },
          ],
          variableExamples: [{ variable: 'nombre', value: 'Ana' }],
        },
      });
      expect(created.statusCode).toBe(201);
      const { id, revision } = created.json<{ id: string; revision: number }>();
      expect(revision).toBe(1);
      const validate = (role = 'OWNER') =>
        app.inject({
          method: 'GET',
          url: `${url}/${id}/validation`,
          headers: { 'x-fixture-role': role },
        });
      expect((await validate('AGENT')).statusCode).toBe(403);
      const validation = await validate('ADMIN');
      expect(validation.statusCode).toBe(200);
      expect(validation.headers['cache-control']).toBe('no-store');
      expect(validation.json<unknown>()).toEqual({
        revision: 1,
        valid: false,
        parameterFormat: null,
        issues: [
          { severity: 'ERROR', field: 'body', code: 'BODY_REQUIRED' },
          {
            severity: 'RECOMMENDATION',
            field: 'variableExamples',
            code: 'UNUSED_VARIABLE_EXAMPLES',
          },
        ],
      });
      expect(
        (await app.inject({ method: 'POST', url, payload: draft })).statusCode,
      ).toBe(409);

      tenantId = other.id;
      expect((await validate()).statusCode).toBe(404);
      expect(
        (await app.inject({ method: 'GET', url })).json<unknown>(),
      ).toEqual([]);
      const edit = (body: string) =>
        app.inject({
          method: 'PUT',
          url: `${url}/${id}`,
          payload: { ...draft, body, revision },
        });
      expect((await edit('Texto ajeno')).statusCode).toBe(404);
      expect(
        (await app.inject({ method: 'POST', url, payload: draft })).statusCode,
      ).toBe(201);

      tenantId = owner.id;
      const writes = await Promise.all([
        edit('Primera edición'),
        edit('Otra edición'),
      ]);
      expect(writes.map((response) => response.statusCode).sort()).toEqual([
        200, 409,
      ]);
      const [saved] = (await app.inject({ method: 'GET', url })).json<
        { revision: number; requestedCategory: string }[]
      >();
      expect(saved).toMatchObject({
        id,
        revision: 2,
        requestedCategory: 'MARKETING',
        header: 'Hola',
        footer: 'Gracias',
        buttons: [
          {
            type: 'URL',
            text: 'Ver tienda',
            destination: 'https://example.test',
          },
        ],
        variableExamples: [{ variable: 'nombre', value: 'Ana' }],
      });
      expect(saved).not.toHaveProperty('effectiveCategory');
      expect((await validate()).json<unknown>()).toMatchObject({
        revision: 2,
        valid: true,
      });
      const remove = (revision: number, role = 'OWNER') =>
        app.inject({
          method: 'DELETE',
          url: `${url}/${id}?revision=${revision}`,
          headers: { 'x-fixture-role': role },
        });
      expect((await remove(2, 'AGENT')).statusCode).toBe(403);
      expect((await remove(1)).statusCode).toBe(409);
      tenantId = other.id;
      expect((await remove(2)).statusCode).toBe(404);
      tenantId = owner.id;
      expect((await remove(2)).statusCode).toBe(204);
      expect((await remove(2)).statusCode).toBe(404);
      expect(
        await prisma.marketingTemplateCatalog.count({ where: { tenantId } }),
      ).toBe(0);
      await prisma.tenant.update({
        where: { id: tenantId },
        data: { planTier: 'START' },
      });
      expect((await app.inject({ method: 'GET', url })).statusCode).toBe(403);
    } finally {
      await prisma.tenant.deleteMany({ where: { slug: { in: slugs } } });
    }
  });
});
