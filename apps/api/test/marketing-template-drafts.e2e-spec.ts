import { ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import type { MarketingTemplateDraft } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { MarketingTemplateDraftsController } from '../src/marketing/marketing-template-drafts.controller';
import { MarketingTemplateDraftsService } from '../src/marketing/marketing-template-drafts.service';
import {
  TEMPLATE_REVIEW_SIMULATOR,
  type TemplateReviewSimulator,
} from '../src/marketing/marketing-template-review';
import type { TemplateResolutionResult } from '../src/marketing/marketing-variable-bindings';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Marketing template drafts (isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
  let app: NestFastifyApplication;
  let tenantId: string;
  const url = '/marketing/whatsapp/template-drafts';
  const reviewSimulator = {
    capabilities: jest.fn<
      ReturnType<TemplateReviewSimulator['capabilities']>,
      Parameters<TemplateReviewSimulator['capabilities']>
    >(),
    submit: jest.fn<
      ReturnType<TemplateReviewSimulator['submit']>,
      Parameters<TemplateReviewSimulator['submit']>
    >(),
  };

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
        { provide: TEMPLATE_REVIEW_SIMULATOR, useValue: reviewSimulator },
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

  it('submits the saved revision to a scoped simulator without changing drafts or the catalog', async () => {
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
      const [sender, sibling, foreign, offline] = await Promise.all(
        [owner.id, owner.id, other.id, owner.id].map((ownerId, index) =>
          prisma.channel.create({
            data: {
              tenantId: ownerId,
              type: 'WHATSAPP',
              healthStatus: index === 3 ? 'DISCONNECTED' : 'CONNECTED',
              externalId: String(920 + index),
              metadata: {
                phoneNumberId: String(920 + index),
                wabaId: '910',
                accessToken: 'synthetic-test-token',
              },
            },
          }),
        ),
      );
      const created = await app.inject({
        method: 'POST',
        url,
        payload: {
          name: 'confirmacion_pago',
          mediaHeader: 'IMAGE',
          language: 'es',
          requestedCategory: 'UTILITY',
          body: 'El pedido {{pedido}} ya está pagado.',
          footer: 'Gracias por tu compra.',
          buttons: [
            {
              type: 'URL_DYNAMIC',
              text: 'Consultar pedido',
              destination: 'https://tienda.example/pedidos/',
              exampleSuffix: 'pedido-42',
            },
          ],
          variableExamples: [{ variable: 'pedido', value: 'PED-42' }],
          variableBindings: [{ variable: 'pedido', source: 'ORDER_CODE' }],
        },
      });
      expect(created.statusCode).toBe(201);
      const initial = created.json<MarketingTemplateDraft>();
      const legacyUpdate = {
        name: initial.name,
        language: initial.language,
        requestedCategory: initial.requestedCategory,
        body: initial.body,
        header: null,
        revision: initial.revision,
      };
      const update = (payload: object) =>
        app.inject({
          method: 'PUT',
          url: `${url}/${initial.id}`,
          payload,
        });
      expect(
        (
          await update({
            ...legacyUpdate,
            header: 'Texto',
            mediaHeader: 'VIDEO',
          })
        ).statusCode,
      ).toBe(400);
      const preserved = await update(legacyUpdate);
      expect(preserved.statusCode).toBe(200);
      const draft = preserved.json<MarketingTemplateDraft>();
      expect(draft).toMatchObject({ header: null, mediaHeader: 'IMAGE' });
      const foreignDraft = await prisma.marketingTemplateDraft.create({
        data: {
          tenantId: other.id,
          name: 'privado',
          language: 'es',
          requestedCategory: 'UTILITY',
          body: 'Texto de prueba',
        },
      });
      const invalidDraft = await prisma.marketingTemplateDraft.create({
        data: {
          tenantId,
          name: 'incompleto',
          language: 'es',
          requestedCategory: 'MARKETING',
          body: 'Hola {{nombre}}.',
        },
      });
      const review = (
        channelId = sender.id,
        revision = draft.revision,
        role = 'OWNER',
        draftId = draft.id,
        extra = {},
      ) =>
        app.inject({
          method: 'POST',
          url: `${url}/${draftId}/review-simulation`,
          headers: { 'x-fixture-role': role },
          payload: { channelId, revision, ...extra },
        });

      expect(
        (await review(sender.id, draft.revision, 'AGENT')).statusCode,
      ).toBe(403);
      expect(
        (
          await review(sender.id, draft.revision, 'OWNER', draft.id, {
            tenantId: other.id,
          })
        ).statusCode,
      ).toBe(400);
      expect((await review(foreign.id)).statusCode).toBe(404);
      expect(
        (await review(sender.id, draft.revision, 'OWNER', foreignDraft.id))
          .statusCode,
      ).toBe(404);
      expect((await review(offline.id)).statusCode).toBe(409);
      expect((await review(sender.id, draft.revision + 1)).statusCode).toBe(
        409,
      );
      expect(
        (
          await review(
            sender.id,
            invalidDraft.revision,
            'OWNER',
            invalidDraft.id,
          )
        ).statusCode,
      ).toBe(422);
      expect(reviewSimulator.capabilities).not.toHaveBeenCalled();

      const withoutSimulator = new MarketingTemplateDraftsService(
        prisma,
        app.get(PlanLimitsService),
      );
      await expect(
        withoutSimulator.simulateReview(tenantId, draft.id, {
          channelId: sender.id,
          revision: draft.revision,
        }),
      ).rejects.toMatchObject({ status: 503 });

      reviewSimulator.capabilities.mockResolvedValueOnce({
        categories: ['MARKETING'],
        parameterFormats: ['POSITIONAL'],
        textButtons: false,
      });
      expect((await review()).statusCode).toBe(422);
      expect(reviewSimulator.submit).not.toHaveBeenCalled();

      reviewSimulator.capabilities.mockResolvedValue({
        categories: ['UTILITY'],
        parameterFormats: ['NAMED'],
        textButtons: true,
      });
      expect((await review()).statusCode).toBe(422);
      expect(reviewSimulator.submit).not.toHaveBeenCalled();

      reviewSimulator.capabilities.mockResolvedValue({
        categories: ['UTILITY'],
        parameterFormats: ['NAMED'],
        textButtons: true,
        dynamicUrlButtons: true,
        mediaHeaderFormats: ['VIDEO'],
      });
      expect((await review()).statusCode).toBe(422);
      expect(reviewSimulator.submit).not.toHaveBeenCalled();
      reviewSimulator.capabilities.mockResolvedValue({
        categories: ['UTILITY'],
        parameterFormats: ['NAMED'],
        textButtons: true,
        dynamicUrlButtons: true,
        mediaHeaderFormats: ['IMAGE'],
      });
      reviewSimulator.submit.mockRejectedValueOnce(
        new Error('synthetic upstream private diagnostic'),
      );
      const failure = await review();
      expect(failure.statusCode).toBe(502);
      expect(failure.body).not.toContain(
        'synthetic upstream private diagnostic',
      );

      const logicalSubmissions = new Set<string>();
      reviewSimulator.submit.mockImplementation(({ submissionKey }) => {
        logicalSubmissions.add(submissionKey);
        return Promise.resolve('PENDING');
      });
      const [first, retry] = await Promise.all([review(), review(sibling.id)]);
      expect(first.statusCode).toBe(200);
      expect(retry.statusCode).toBe(200);
      expect(first.headers['cache-control']).toBe('no-store');
      const receipt = first.json<unknown>();
      expect(retry.json<unknown>()).toEqual(receipt);
      expect(receipt).toEqual({
        mode: 'SIMULATED',
        revision: draft.revision,
        status: 'PENDING',
        simulationId: [...logicalSubmissions][0],
      });
      expect(logicalSubmissions.size).toBe(1);
      const history = await app.inject({
        method: 'GET',
        url: `${url}/${draft.id}/review-submissions`,
        headers: { 'x-fixture-role': 'OWNER' },
      });
      expect(history.statusCode).toBe(200);
      expect(history.json<unknown>()).toEqual([
        expect.objectContaining({
          revision: draft.revision,
          mode: 'SIMULATED',
          status: 'PENDING',
          remoteTemplateId: null,
          reconciledAt: null,
        }),
      ]);
      expect(JSON.stringify(history.json())).not.toContain('requestSnapshot');
      const persisted =
        await prisma.marketingTemplateReviewSubmission.findFirstOrThrow({
          where: { tenantId, submissionKey: [...logicalSubmissions][0] },
        });
      expect(persisted.requestSnapshot).toMatchObject({
        name: draft.name,
        language: draft.language,
        category: 'UTILITY',
        parameter_format: 'NAMED',
        components: [
          {
            type: 'HEADER',
            format: 'IMAGE',
            example: { header_handle: ['synthetic-review-image-v1'] },
          },
          { type: 'BODY', text: draft.body },
          { type: 'FOOTER', text: draft.footer },
          {
            type: 'BUTTONS',
            buttons: [
              {
                type: 'URL',
                text: 'Consultar pedido',
                url: 'https://tienda.example/pedidos/{{1}}',
                example: ['https://tienda.example/pedidos/pedido-42'],
              },
            ],
          },
        ],
      });
      expect(
        (
          await app.inject({
            method: 'GET',
            url: `${url}/${draft.id}/review-submissions`,
            headers: { 'x-fixture-role': 'AGENT' },
          })
        ).statusCode,
      ).toBe(403);
      expect(reviewSimulator.submit).toHaveBeenLastCalledWith({
        account: { tenantId, wabaId: '910' },
        submissionKey: [...logicalSubmissions][0],
        template: {
          name: draft.name,
          language: draft.language,
          requestedCategory: 'UTILITY',
          parameterFormat: 'NAMED',
          body: draft.body,
          header: null,
          mediaHeader: 'IMAGE',
          footer: draft.footer,
          buttons: draft.buttons,
          variableExamples: draft.variableExamples,
        },
      });
      expect(reviewSimulator.submit.mock.calls[0][0].submissionKey).toBe(
        [...logicalSubmissions][0],
      );

      await prisma.marketingTemplateDraft.update({
        where: { id: draft.id },
        data: { revision: { increment: 1 } },
      });
      reviewSimulator.submit.mockResolvedValueOnce('REJECTED');
      const rejected = await review(sender.id, draft.revision + 1);
      expect(rejected.statusCode).toBe(200);
      expect(rejected.json<unknown>()).toMatchObject({
        status: 'REJECTED',
        revision: draft.revision + 1,
      });
      expect(rejected.json<{ simulationId: string }>().simulationId).not.toBe(
        [...logicalSubmissions][0],
      );
      const updatedHistory = await app.inject({
        method: 'GET',
        url: `${url}/${draft.id}/review-submissions`,
        headers: { 'x-fixture-role': 'OWNER' },
      });
      expect(updatedHistory.json<{ revision: number }[]>()).toHaveLength(2);
      expect(updatedHistory.json<{ revision: number }[]>()[0].revision).toBe(
        draft.revision + 1,
      );
      const saved = await prisma.marketingTemplateDraft.findUniqueOrThrow({
        where: { id: draft.id },
      });
      expect(saved).toMatchObject({
        body: draft.body,
        revision: draft.revision + 1,
        variableBindings: draft.variableBindings,
      });
      expect(
        await prisma.marketingTemplateCatalog.count({ where: { tenantId } }),
      ).toBe(0);

      const remoteSubmission =
        await prisma.marketingTemplateReviewSubmission.create({
          data: {
            tenantId,
            wabaId: '910',
            draftId: draft.id,
            revision: draft.revision + 1,
            submissionKey: `remote-${randomUUID()}`,
            mode: 'REMOTE',
            status: 'PENDING',
            requestSnapshot: { name: draft.name, language: draft.language },
          },
        });
      const draftsService = app.get(MarketingTemplateDraftsService);
      expect(
        await draftsService.reconcileReviewSubmission(
          tenantId,
          'other-waba',
          remoteSubmission.submissionKey,
          'APPROVED',
          'remote-template-1',
        ),
      ).toBe(false);
      expect(
        await draftsService.reconcileReviewSubmission(
          tenantId,
          '910',
          remoteSubmission.submissionKey,
          'APPROVED',
          'remote-template-1',
        ),
      ).toBe(true);
      const reconciled =
        await prisma.marketingTemplateReviewSubmission.findUniqueOrThrow({
          where: { id: remoteSubmission.id },
        });
      expect(reconciled).toMatchObject({
        mode: 'REMOTE',
        status: 'APPROVED',
        remoteTemplateId: 'remote-template-1',
      });
      expect(reconciled.reconciledAt).toBeInstanceOf(Date);

      const otp = {
        name: 'codigo_verificacion',
        language: 'es',
        requestedCategory: 'AUTHENTICATION',
        body: '',
        otpButtonText: 'Copiar código',
        otpExpirationMinutes: 10,
      };
      for (const invalid of [{ otpExpirationMinutes: 91 }, { otp: '123456' }]) {
        expect(
          (
            await app.inject({
              method: 'POST',
              url,
              payload: { ...otp, ...invalid },
            })
          ).statusCode,
        ).toBe(400);
      }
      const createdOtp = await app.inject({
        method: 'POST',
        url,
        payload: otp,
      });
      expect(createdOtp.statusCode).toBe(201);
      const authDraft = createdOtp.json<MarketingTemplateDraft>();
      const reviewOtp = () =>
        review(sender.id, authDraft.revision, 'OWNER', authDraft.id);
      expect((await reviewOtp()).statusCode).toBe(422);
      reviewSimulator.capabilities.mockResolvedValue({
        categories: ['AUTHENTICATION'],
        parameterFormats: [],
        textButtons: false,
      });
      expect((await reviewOtp()).statusCode).toBe(200);
      const authSubmission =
        await prisma.marketingTemplateReviewSubmission.findFirstOrThrow({
          where: { tenantId, draftId: authDraft.id },
        });
      expect(authSubmission.requestSnapshot).toMatchObject({
        category: 'AUTHENTICATION',
        components: [
          { type: 'BODY', add_security_recommendation: true },
          { type: 'FOOTER', code_expiration_minutes: 10 },
          {
            type: 'BUTTONS',
            buttons: [
              { type: 'OTP', otp_type: 'COPY_CODE', text: 'Copiar código' },
            ],
          },
        ],
      });
      expect(JSON.stringify(authSubmission.requestSnapshot)).not.toContain(
        '123456',
      );

      const callsBeforePlanChange = reviewSimulator.submit.mock.calls.length;
      await prisma.tenant.update({
        where: { id: tenantId },
        data: { planTier: 'START' },
      });
      expect((await review(sender.id, draft.revision + 1)).statusCode).toBe(
        403,
      );
      expect(reviewSimulator.submit).toHaveBeenCalledTimes(
        callsBeforePlanChange,
      );
    } finally {
      await prisma.tenant.deleteMany({ where: { slug: { in: slugs } } });
    }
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
      const invalidDynamicLink = await app.inject({
        method: 'POST',
        url,
        payload: {
          ...draft,
          buttons: [
            {
              type: 'URL_DYNAMIC',
              text: 'Ver tienda',
              destination: 'https://example.test/?next=/',
              exampleSuffix: 'pedido-42',
            },
          ],
        },
      });
      expect(invalidDynamicLink.statusCode).toBe(400);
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
