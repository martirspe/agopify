import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MarketingAutomationSimulationWorker } from '../src/marketing/marketing-automation-simulation.worker';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { CustomerIdentityService } from '../src/conversations/customer-identity.service';
import { RecommendationsService } from '../src/conversion/recommendations.service';
import { ConversionInfrastructure } from '../src/conversion/conversion-infrastructure.service';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { MarketingAutomationController } from '../src/marketing/marketing-automation.controller';
import { MarketingAutomationService } from '../src/marketing/marketing-automation.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Marketing automation events (isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
  const url = '/marketing/automations';
  const event = {
    type: 'ORDER_PAID',
    subjectKey: 'synthetic:order-001',
    occurredAt: '2026-12-26T12:00:00Z',
  };
  let app: NestFastifyApplication;
  let tenantId: string;
  let otherId: string;
  let basicId: string;

  beforeAll(async () => {
    const [database] = await prisma.$queryRaw<
      { name: string }[]
    >`SELECT current_database() AS name`;
    expect(database.name).toBe('agopify_test');
    const module = await Test.createTestingModule({
      controllers: [MarketingAutomationController],
      providers: [
        MarketingAutomationService,
        {
          provide: ConfigService,
          useValue: new ConfigService({
            MARKETING_AUTOMATION_DOMAIN_EVENTS_ENABLED: 'true',
          }),
        },
        { provide: PrismaService, useValue: prisma },
        { provide: PlanLimitsService, useValue: new PlanLimitsService(prisma) },
      ],
    }).compile();
    const adapter = new FastifyAdapter();
    adapter.getInstance().addHook('preHandler', (request, _reply, done) => {
      Object.assign(request, {
        user: {
          tenantId: request.headers['x-fixture-tenant'],
          membershipRole: request.headers['x-fixture-role'] ?? 'OWNER',
        },
      });
      done();
    });
    app = module.createNestApplication<NestFastifyApplication>(adapter);
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    await adapter.getInstance().ready();

    const tenants = await Promise.all(
      [true, true, false].map((grow) =>
        prisma.tenant.create({
          data: {
            slug: randomUUID(),
            name: 'Comercio sintético',
            planTrial: false,
            ...(grow && { planTier: 'GROW' }),
          },
          select: { id: true },
        }),
      ),
    );
    [tenantId, otherId, basicId] = tenants.map(({ id }) => id);
  });

  afterAll(async () => {
    await prisma.productComponent.deleteMany({ where: { set: { tenantId } } });
    await prisma.tenant.deleteMany({
      where: { id: { in: [tenantId, otherId, basicId].filter(Boolean) } },
    });
    await app?.close();
    await prisma.$disconnect();
  });

  const headers = (tenant = tenantId, role = 'OWNER') => ({
    'x-fixture-tenant': tenant,
    'x-fixture-role': role,
  });
  const trigger = (payload: Record<string, unknown>, tenant = tenantId) =>
    app.inject({
      method: 'POST',
      url: url + '/triggers',
      headers: headers(tenant),
      payload,
    });
  const emit = (
    payload: Record<string, unknown>,
    tenant = tenantId,
    role = 'OWNER',
  ) =>
    app.inject({
      method: 'POST',
      url: url + '/simulated-events',
      headers: headers(tenant, role),
      payload,
    });

  it('matches event types within the tenant and deduplicates concurrent replays', async () => {
    const first = await trigger({ name: 'Pago confirmado', type: event.type });
    expect(first.statusCode).toBe(201);
    const { id } = first.json<{ id: string }>();
    expect(
      (await trigger({ name: 'Carrito', type: 'CART_ABANDONED' })).statusCode,
    ).toBe(201);
    expect(
      (await trigger({ name: 'Otro comercio', type: event.type }, otherId))
        .statusCode,
    ).toBe(201);
    const input = { ...event, eventId: randomUUID(), schemaVersion: 1 };
    const deliveries = await Promise.all([
      emit(input),
      emit(input),
      emit(input),
    ]);
    for (const response of deliveries) {
      expect(response.statusCode).toBe(200);
      expect(response.json<unknown>()).toMatchObject({
        mode: 'SIMULATED',
        event: { ...input, occurredAt: '2026-12-26T12:00:00.000Z' },
        matchedTriggers: [{ id, name: 'Pago confirmado' }],
        dispatch: { decision: 'DENY', reason: 'DISPATCH_DISABLED' },
      });
    }
    expect(
      await prisma.marketingAutomationMatch.count({
        where: { tenantId, eventId: input.eventId },
      }),
    ).toBe(1);
    expect(
      (await trigger({ name: 'Disparador posterior', type: event.type }))
        .statusCode,
    ).toBe(201);
    expect((await emit(input)).json<unknown>()).toEqual(
      deliveries[0].json<unknown>(),
    );
    expect(
      (await emit({ ...input, subjectKey: 'synthetic:another-order' }))
        .statusCode,
    ).toBe(409);
    const detail = url + '/simulated-events/' + input.eventId;
    expect(
      (
        await app.inject({
          method: 'GET',
          url: detail,
          headers: headers(otherId),
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await app.inject({ method: 'GET', url: detail, headers: headers() })
      ).json<unknown>(),
    ).toEqual(deliveries[0].json<unknown>());
    const otherDelivery = await emit(input, otherId);
    expect(otherDelivery.statusCode).toBe(200);
    expect(otherDelivery.json<unknown>()).toMatchObject({
      matchedTriggers: [{ name: 'Otro comercio' }],
    });
    const list = await app.inject({
      method: 'GET',
      url: url + '/triggers',
      headers: headers(otherId),
    });
    expect(list.json<unknown>()).toMatchObject({
      items: [{ name: 'Otro comercio' }],
      nextCursor: null,
    });
  });

  it('authorizes custom names per tenant and accepts late events independently', async () => {
    const custom = {
      ...event,
      eventId: randomUUID(),
      type: 'CUSTOM',
      customName: 'demo.restock',
    };
    expect((await emit(custom)).statusCode).toBe(400);
    expect(
      (
        await trigger({
          name: 'Reposición',
          type: 'CUSTOM',
          customName: 'demo.restock',
        })
      ).statusCode,
    ).toBe(201);
    expect(
      (
        await trigger({
          name: 'Otro evento',
          type: 'CUSTOM',
          customName: 'demo.other',
        })
      ).statusCode,
    ).toBe(201);
    expect((await emit(custom, otherId)).statusCode).toBe(400);
    expect((await emit(custom)).json<unknown>()).toMatchObject({
      matchedTriggers: [{ name: 'Reposición' }],
    });
    const late = {
      ...custom,
      eventId: randomUUID(),
      occurredAt: '2026-12-25T12:00:00Z',
    };
    expect((await emit(late)).json<unknown>()).toMatchObject({
      matchedTriggers: [{ name: 'Reposición' }],
    });
    const unmatched = await emit({
      ...event,
      eventId: randomUUID(),
      type: 'SEGMENT_CHANGED',
    });
    expect(unmatched.statusCode).toBe(200);
    expect(unmatched.json<unknown>()).toMatchObject({ matchedTriggers: [] });
  });

  it('persists ALL and ANY decisions with missing and false facts', async () => {
    const type = 'PRODUCT_AVAILABLE';
    const all = await trigger({
      name: 'Todas las condiciones',
      type,
      conditions: {
        mode: 'ALL',
        rules: [
          { field: 'productAvailable', operator: 'EQ', value: true },
          { field: 'hasConsent', operator: 'NEQ', value: false },
          { field: 'frequencyCount', operator: 'LTE', value: 2 },
        ],
      },
    });
    const any = await trigger({
      name: 'Alguna condición',
      type,
      conditions: {
        mode: 'ANY',
        rules: [
          { field: 'hasConsent', operator: 'EQ', value: true },
          { field: 'localMinute', operator: 'GTE', value: 480 },
        ],
      },
    });
    expect([all.statusCode, any.statusCode]).toEqual([201, 201]);
    const allId = all.json<{ id: string }>().id;
    const anyId = any.json<{ id: string }>().id;
    const facts = {
      productAvailable: true,
      frequencyCount: 3,
      localMinute: 480,
    };
    const input = { ...event, type, eventId: randomUUID(), facts };
    const response = await emit(input);
    expect(response.statusCode).toBe(200);
    const result = response.json<{
      evaluations: unknown[];
      eligibleTriggers: { id: string }[];
    }>();
    expect(result.eligibleTriggers.map(({ id }) => id)).toEqual([anyId]);
    expect(result.evaluations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          trigger: { id: allId, name: 'Todas las condiciones' },
          passed: false,
          checks: [
            { field: 'productAvailable', operator: 'EQ', outcome: 'PASSED' },
            { field: 'hasConsent', operator: 'NEQ', outcome: 'MISSING' },
            { field: 'frequencyCount', operator: 'LTE', outcome: 'FAILED' },
          ],
        }),
        expect.objectContaining({
          trigger: { id: anyId, name: 'Alguna condición' },
          passed: true,
          checks: [
            { field: 'hasConsent', operator: 'EQ', outcome: 'MISSING' },
            { field: 'localMinute', operator: 'GTE', outcome: 'PASSED' },
          ],
        }),
      ]),
    );
    expect(response.json<unknown>()).toMatchObject({
      dispatch: { decision: 'DENY' },
    });
    const replay = await emit({
      ...input,
      facts: { localMinute: 480, frequencyCount: 3, productAvailable: true },
    });
    expect(replay.json<unknown>()).toEqual(response.json<unknown>());
    expect(
      (await emit({ ...input, facts: { ...facts, hasConsent: false } }))
        .statusCode,
    ).toBe(409);
    const ready = await emit({
      ...input,
      eventId: randomUUID(),
      facts: { ...facts, frequencyCount: 2, hasConsent: true },
    });
    expect(
      ready
        .json<{ eligibleTriggers: { id: string }[] }>()
        .eligibleTriggers.map(({ id }) => id)
        .sort(),
    ).toEqual([allId, anyId].sort());
  });

  it('validates condition operand types and the synthetic facts contract', async () => {
    const type = 'CHECKOUT_STARTED';
    for (const rule of [
      { field: 'orderStatus', operator: 'GTE', value: 'PAID' },
      { field: 'localMinute', operator: 'LTE', value: 1440 },
      { field: 'hasConsent', operator: 'EQ', value: 'true' },
      { field: 'frequencyCount', operator: 'EQ' },
      { field: 'unknownField', operator: 'EQ', value: true },
      null,
    ]) {
      expect(
        (
          await trigger({
            name: 'Condición inválida',
            type,
            conditions: { mode: 'ALL', rules: [rule] },
          })
        ).statusCode,
      ).toBe(400);
    }
    const input = { ...event, type, eventId: randomUUID() };
    for (const facts of [
      { frequencyCount: -1 },
      { orderStatus: 'UNKNOWN' },
      { localMinute: 12.5 },
      { phone: 'synthetic' },
      { hasConsent: null },
      [],
      null,
    ]) {
      expect((await emit({ ...input, facts })).statusCode).toBe(400);
    }
    expect(
      await prisma.marketingAutomationEvent.count({
        where: { tenantId, eventId: input.eventId },
      }),
    ).toBe(0);
  });

  it('simulates ordered actions using a virtual clock and preserves results on replay', async () => {
    const type = 'ORDER_DELIVERED';
    const actions = [
      { type: 'ADD_TAG', targetKey: 'synthetic:delivered' },
      { type: 'UPDATE_ATTRIBUTE', targetKey: 'customerTier', value: 'VIP' },
      { type: 'WAIT', minutes: 15 },
      {
        type: 'EVALUATE_CONDITION',
        conditions: {
          mode: 'ALL',
          rules: [{ field: 'customerTier', operator: 'EQ', value: 'VIP' }],
        },
      },
      { type: 'NOTIFY_OPERATOR', targetKey: 'synthetic:operator' },
      { type: 'ASSIGN_CONVERSATION', targetKey: 'synthetic:operator' },
      { type: 'ACTIVATE_AGO_TASK', targetKey: 'synthetic:follow-up' },
      { type: 'END' },
      { type: 'SEND_TEMPLATE', targetKey: 'synthetic:thanks' },
    ];
    const saved = await trigger({
      name: 'Después de la entrega',
      type,
      actions,
    });
    expect(saved.statusCode).toBe(201);
    const input = {
      ...event,
      eventId: randomUUID(),
      type,
      facts: { customerTier: 'NEW' },
    };
    const initial = await emit(input);
    expect(initial.statusCode).toBe(200);
    const detail = url + '/simulated-events/' + input.eventId;
    const control = () =>
      app.inject({
        method: 'POST',
        url: detail + '/control',
        headers: headers(),
        payload: { action: 'resume' },
      });
    expect(initial.json<unknown>()).toMatchObject({
      evaluations: [
        {
          executionStatus: 'WAITING',
          actionResults: [
            { position: 1, type: 'ADD_TAG' },
            { position: 2, type: 'UPDATE_ATTRIBUTE' },
            {
              position: 3,
              type: 'WAIT',
              resumesAt: '2026-12-26T12:15:00.000Z',
            },
          ],
        },
      ],
    });
    expect((await control()).json<unknown>()).toEqual(initial.json<unknown>());
    expect((await emit(input)).json<unknown>()).toEqual(
      initial.json<unknown>(),
    );

    await prisma.marketingAutomationMatch.updateMany({
      where: { tenantId, eventId: input.eventId },
      data: { resumeAt: new Date(Date.now() - 1_000) },
    });
    const config = new ConfigService({
      MARKETING_AUTOMATION_SIMULATION_WORKER_ENABLED: 'true',
    });
    const workers = [1, 2].map(
      () =>
        new MarketingAutomationSimulationWorker(
          config,
          new MarketingAutomationService(prisma, new PlanLimitsService(prisma)),
        ),
    );
    try {
      workers.forEach((worker) => worker.onApplicationBootstrap());
      await Promise.all([
        control(),
        ...workers.map((worker) => worker.reconcile()),
      ]);
    } finally {
      await Promise.all(workers.map((worker) => worker.onModuleDestroy()));
    }
    const delivery = await app.inject({
      method: 'GET',
      url: detail,
      headers: headers(),
    });
    expect(delivery.statusCode).toBe(200);
    expect(delivery.json<unknown>()).toMatchObject({
      dispatch: { decision: 'DENY' },
      evaluations: [
        {
          actionResults: [
            {
              position: 1,
              type: 'ADD_TAG',
              status: 'SIMULATED',
              targetKey: 'synthetic:delivered',
            },
            {
              position: 2,
              type: 'UPDATE_ATTRIBUTE',
              status: 'SIMULATED',
              value: 'VIP',
            },
            {
              position: 3,
              type: 'WAIT',
              status: 'SIMULATED',
              resumesAt: '2026-12-26T12:15:00.000Z',
            },
            {
              position: 4,
              type: 'EVALUATE_CONDITION',
              status: 'SIMULATED',
              evaluation: { passed: true },
            },
            {
              position: 5,
              type: 'NOTIFY_OPERATOR',
              status: 'SIMULATED',
              simulatedAt: '2026-12-26T12:15:00.000Z',
            },
            { position: 6, type: 'ASSIGN_CONVERSATION', status: 'SIMULATED' },
            { position: 7, type: 'ACTIVATE_AGO_TASK', status: 'SIMULATED' },
            { position: 8, type: 'END', status: 'SIMULATED' },
            {
              position: 9,
              type: 'SEND_TEMPLATE',
              status: 'SKIPPED',
              reason: 'FLOW_ENDED',
            },
          ],
        },
      ],
    });
    expect((await emit(input)).json<unknown>()).toEqual(
      delivery.json<unknown>(),
    );
    expect(
      await prisma.marketingAutomationMatch.count({
        where: { tenantId, eventId: input.eventId },
      }),
    ).toBe(1);
  });

  it('persists a second wait, allows cancellation and expires overdue runs', async () => {
    const type = 'SCHEDULED_DATE';
    expect(
      (
        await trigger({
          name: 'Dos esperas',
          type,
          actions: [
            { type: 'WAIT', minutes: 1 },
            { type: 'WAIT', minutes: 2 },
            { type: 'END' },
          ],
        })
      ).statusCode,
    ).toBe(201);
    const input = { ...event, type, eventId: randomUUID() };
    expect((await emit(input)).statusCode).toBe(200);
    const urlControl = url + '/simulated-events/' + input.eventId + '/control';
    const control = (action: string, tenant = tenantId) =>
      app.inject({
        method: 'POST',
        url: urlControl,
        headers: headers(tenant),
        payload: { action },
      });
    const due = new Date(Date.now() - 1_000);
    await prisma.marketingAutomationMatch.updateMany({
      where: { tenantId, eventId: input.eventId },
      data: { resumeAt: due },
    });
    expect((await control('resume')).json<unknown>()).toMatchObject({
      evaluations: [
        {
          executionStatus: 'WAITING',
          actionResults: [
            { position: 1 },
            { position: 2, resumesAt: '2026-12-26T12:03:00.000Z' },
          ],
        },
      ],
    });
    expect((await control('cancel', otherId)).statusCode).toBe(404);
    const cancelled = await control('cancel');
    expect(cancelled.json<unknown>()).toMatchObject({
      evaluations: [
        {
          executionStatus: 'CANCELLED',
          resumeAt: null,
          actionResults: [{ position: 1 }, { position: 2 }],
        },
      ],
    });
    expect((await control('resume')).json<unknown>()).toEqual(
      cancelled.json<unknown>(),
    );

    const expiredId = randomUUID();
    expect((await emit({ ...input, eventId: expiredId })).statusCode).toBe(200);
    await prisma.$executeRaw`
      UPDATE "MarketingAutomationMatch"
      SET "resumeAt" = ${due}, "checkpoint" = jsonb_set("checkpoint", '{expiresAt}', to_jsonb(${due.toISOString()}::text))
      WHERE "tenantId" = ${tenantId} AND "eventId" = ${expiredId}
    `;
    const expired = await app.inject({
      method: 'POST',
      url: url + '/simulated-events/' + expiredId + '/control',
      headers: headers(),
      payload: { action: 'resume' },
    });
    expect(expired.json<unknown>()).toMatchObject({
      evaluations: [
        {
          executionStatus: 'EXPIRED',
          resumeAt: null,
          actionResults: [{ position: 1 }],
        },
      ],
      dispatch: { decision: 'DENY' },
    });
  });

  it('blocks dispatch and skips subsequent steps when a send or condition stops the flow', async () => {
    const cases = [
      {
        type: 'ORDER_SHIPPED',
        send: 'SEND_TEMPLATE',
        facts: {},
        reason: 'CONSENT_REQUIRED',
      },
      {
        type: 'CONVERSATION_STARTED',
        send: 'SEND_MESSAGE',
        facts: { hasConsent: true },
        reason: 'SERVICE_WINDOW_REQUIRED',
      },
      {
        type: 'CONVERSATION_ABANDONED',
        send: 'SEND_MESSAGE',
        facts: { hasConsent: true, serviceWindowOpen: true },
        reason: 'DISPATCH_DISABLED',
      },
    ];
    for (const { type, send, facts, reason } of cases) {
      expect(
        (
          await trigger({
            name: 'Despacho simulado',
            type,
            actions: [
              { type: send, targetKey: 'synthetic:welcome' },
              { type: 'END' },
            ],
          })
        ).statusCode,
      ).toBe(201);
      const result = await emit({
        ...event,
        type,
        facts,
        eventId: randomUUID(),
      });
      expect(result.statusCode).toBe(200);
      expect(result.json<unknown>()).toMatchObject({
        dispatch: { decision: 'DENY' },
        evaluations: [
          {
            actionResults: [
              { type: send, status: 'BLOCKED', reason },
              { type: 'END', status: 'SKIPPED', reason },
            ],
          },
        ],
      });
    }

    const type = 'PAYMENT_PENDING';
    const conditions = {
      mode: 'ALL',
      rules: [{ field: 'hasConsent', operator: 'EQ', value: true }],
    };
    const group = await trigger({
      name: 'Condición inicial',
      type,
      conditions,
      actions: [{ type: 'END' }],
    });
    const step = await trigger({
      name: 'Condición en el flujo',
      type,
      actions: [{ type: 'EVALUATE_CONDITION', conditions }, { type: 'END' }],
    });
    expect([group.statusCode, step.statusCode]).toEqual([201, 201]);
    const result = (
      await emit({ ...event, type, eventId: randomUUID() })
    ).json<{
      evaluations: { trigger: { id: string }; actionResults: unknown[] }[];
    }>();
    const evaluations = new Map(
      result.evaluations.map((row) => [row.trigger.id, row.actionResults]),
    );
    expect(evaluations.get(group.json<{ id: string }>().id)).toMatchObject([
      { status: 'SKIPPED', reason: 'TRIGGER_CONDITIONS_NOT_MET' },
    ]);
    expect(evaluations.get(step.json<{ id: string }>().id)).toMatchObject([
      { evaluation: { passed: false } },
      { status: 'SKIPPED', reason: 'ACTION_CONDITIONS_NOT_MET' },
    ]);
  });

  it('rejects action parameters outside the simulated contract', async () => {
    for (const action of [
      { type: 'UNKNOWN' },
      { type: 'WAIT', minutes: 0 },
      { type: 'WAIT', minutes: 10, targetKey: 'synthetic:invalid' },
      { type: 'WAIT' },
      { type: 'END', value: true },
      { type: 'UPDATE_ATTRIBUTE', targetKey: 'email', value: true },
      { type: 'UPDATE_ATTRIBUTE', targetKey: 'variableFlag', value: 'true' },
      { type: 'NOTIFY_OPERATOR', targetKey: 'real-operator' },
      {
        type: 'SEND_MESSAGE',
        targetKey: 'synthetic:welcome',
        text: 'texto libre',
      },
    ]) {
      expect(
        (
          await trigger({
            name: 'Acción inválida',
            type: 'ORDER_PAID',
            actions: [action],
          })
        ).statusCode,
      ).toBe(400);
    }
  });

  it('pins waiting executions and event replays to immutable published versions', async () => {
    const type = 'TAG_ADDED';
    const v1 = {
      type,
      name: 'Versión uno',
      actions: [
        { type: 'WAIT', minutes: 1 },
        { type: 'ADD_TAG', targetKey: 'synthetic:v1' },
      ],
    };
    const created = await trigger({ ...v1, publish: false });
    expect(created.statusCode).toBe(201);
    const { id } = created.json<{ id: string }>();
    expect(created.json<unknown>()).toMatchObject({
      draftRevision: 1,
      publishedVersion: null,
    });
    const route = url + '/triggers/' + id;
    const publish = (draftRevision: number, tenant = tenantId) =>
      app.inject({
        method: 'POST',
        url: route + '/publish',
        headers: headers(tenant),
        payload: { draftRevision },
      });
    const version = (number: number, tenant = tenantId) =>
      app.inject({
        method: 'GET',
        url: route + '/versions/' + number,
        headers: headers(tenant),
      });
    const eventInput = { ...event, type, eventId: randomUUID() };
    expect(
      (await emit({ ...eventInput, eventId: randomUUID() })).json<unknown>(),
    ).toMatchObject({ matchedTriggers: [] });
    expect((await publish(1, otherId)).statusCode).toBe(404);
    const first = await Promise.all([publish(1), publish(1)]);
    for (const response of first) {
      expect(response.statusCode).toBe(200);
      expect(response.json<unknown>()).toMatchObject({ publishedVersion: 1 });
    }
    const v1Snapshot = (await version(1)).json<unknown>();
    expect(v1Snapshot).toMatchObject({ version: 1, ...v1 });
    expect((await version(1, otherId)).statusCode).toBe(404);
    const started = await emit(eventInput);
    expect(started.json<unknown>()).toMatchObject({
      evaluations: [
        {
          version: 1,
          executionStatus: 'WAITING',
          actionResults: [{ type: 'WAIT' }],
        },
      ],
    });

    const v2 = {
      name: 'Versión dos',
      type: 'LEAD_SCORE_UPDATED',
      actions: [{ type: 'ADD_TAG', targetKey: 'synthetic:v2' }],
    };
    const editDraft = (tenant = tenantId) =>
      app.inject({
        method: 'PUT',
        url: route + '/draft',
        headers: headers(tenant),
        payload: { ...v2, draftRevision: 1 },
      });
    expect((await editDraft(otherId)).statusCode).toBe(404);
    expect((await editDraft()).json<unknown>()).toMatchObject({
      draftRevision: 2,
      publishedVersion: 1,
    });
    expect((await editDraft()).statusCode).toBe(409);
    expect((await publish(1)).statusCode).toBe(409);
    const oldKind = await emit({ ...eventInput, eventId: randomUUID() });
    expect(oldKind.json<unknown>()).toMatchObject({
      evaluations: [{ version: 1, trigger: { name: v1.name } }],
    });
    const newEvent = { ...eventInput, type: v2.type, eventId: randomUUID() };
    expect(
      (await emit({ ...newEvent, eventId: randomUUID() })).json<unknown>(),
    ).toMatchObject({ matchedTriggers: [] });
    const next = await Promise.all([publish(2), publish(2)]);
    for (const response of next) {
      expect(response.statusCode).toBe(200);
      expect(response.json<unknown>()).toMatchObject({ publishedVersion: 2 });
    }
    expect(
      await prisma.marketingAutomationVersion.count({
        where: { tenantId, triggerId: id },
      }),
    ).toBe(2);
    expect((await version(1)).json<unknown>()).toEqual(v1Snapshot);
    expect((await version(2)).json<unknown>()).toMatchObject({
      version: 2,
      ...v2,
    });
    await expect(
      prisma.marketingAutomationVersion.updateMany({
        where: { tenantId, triggerId: id, version: 1 },
        data: { name: 'Mutación inválida' },
      }),
    ).rejects.toThrow('Published automation versions are immutable');

    expect(
      (await emit({ ...eventInput, eventId: randomUUID() })).json<unknown>(),
    ).toMatchObject({ matchedTriggers: [] });
    expect((await emit(newEvent)).json<unknown>()).toMatchObject({
      dispatch: { decision: 'DENY' },
      evaluations: [
        {
          version: 2,
          trigger: { name: v2.name },
          actionResults: [{ targetKey: 'synthetic:v2' }],
        },
      ],
    });
    await prisma.marketingAutomationMatch.updateMany({
      where: { tenantId, eventId: eventInput.eventId, triggerId: id },
      data: { resumeAt: new Date(Date.now() - 1000) },
    });
    const resumed = await app.inject({
      method: 'POST',
      url: url + '/simulated-events/' + eventInput.eventId + '/control',
      headers: headers(),
      payload: { action: 'resume' },
    });
    expect(resumed.json<unknown>()).toMatchObject({
      dispatch: { decision: 'DENY' },
      evaluations: [
        {
          version: 1,
          trigger: { name: v1.name },
          executionStatus: 'COMPLETED',
          actionResults: [
            { type: 'WAIT' },
            { type: 'ADD_TAG', targetKey: 'synthetic:v1' },
          ],
        },
      ],
    });
    expect((await emit(eventInput)).json<unknown>()).toEqual(
      resumed.json<unknown>(),
    );
  });

  it('creates isolated, unpublished drafts from the commercial recipe catalog', async () => {
    const recipes = url + '/recipes';
    const list = await app.inject({
      method: 'GET',
      url: recipes,
      headers: headers(),
    });
    expect(list.statusCode).toBe(200);
    expect(
      list.json<{ items: { key: string }[] }>().items.map(({ key }) => key),
    ).toEqual([
      'abandoned-cart',
      'order-confirmation',
      'payment-reminder',
      'shipment-tracking',
      'post-purchase',
      'customer-reactivation',
    ]);
    const draft = (key: string, tenant = tenantId, role = 'OWNER') =>
      app.inject({
        method: 'POST',
        url: `${recipes}/${key}/draft`,
        headers: headers(tenant, role),
      });
    expect((await draft('unknown')).statusCode).toBe(404);
    expect((await draft('abandoned-cart', tenantId, 'AGENT')).statusCode).toBe(
      403,
    );
    expect((await draft('abandoned-cart', basicId)).statusCode).toBe(403);

    const saved = await draft('abandoned-cart');
    expect(saved.statusCode).toBe(201);
    const row = saved.json<{ id: string }>();
    expect(saved.json<unknown>()).toMatchObject({
      tenantId,
      type: 'CART_ABANDONED',
      draftRevision: 1,
      publishedVersion: null,
      actions: [
        { type: 'WAIT', minutes: 60 },
        { type: 'SEND_TEMPLATE', targetKey: 'synthetic:abandoned-cart' },
        { type: 'END' },
      ],
    });
    const simulate = () =>
      emit({
        ...event,
        eventId: randomUUID(),
        type: 'CART_ABANDONED',
        facts: { cartStatus: 'ABANDONED', hasConsent: true },
      });
    const beforePublish = await simulate();
    expect(beforePublish.statusCode).toBe(200);
    expect(
      beforePublish.json<{ matchedTriggers: { id: string }[] }>()
        .matchedTriggers,
    ).not.toContainEqual(expect.objectContaining({ id: row.id }));

    const publish = (tenant: string) =>
      app.inject({
        method: 'POST',
        url: `${url}/triggers/${row.id}/publish`,
        headers: headers(tenant),
        payload: { draftRevision: 1 },
      });
    expect((await publish(otherId)).statusCode).toBe(404);
    expect((await publish(tenantId)).statusCode).toBe(200);
    const afterPublish = await simulate();
    expect(afterPublish.statusCode).toBe(200);
    const result = afterPublish.json<{
      evaluations: { trigger: { id: string } }[];
      dispatch: { decision: string };
    }>();
    expect(result.dispatch.decision).toBe('DENY');
    expect(
      result.evaluations.find(({ trigger }) => trigger.id === row.id),
    ).toMatchObject({
      executionStatus: 'WAITING',
      actionResults: [{ position: 1, type: 'WAIT' }],
    });
  });

  it('captures committed order transitions and evaluates them only in the domain simulator', async () => {
    const shipped = await trigger({
      name: 'Envío real en simulación',
      type: 'ORDER_SHIPPED',
      actions: [{ type: 'SEND_TEMPLATE', targetKey: 'synthetic:shipment' }],
    });
    expect(shipped.statusCode).toBe(201);
    const { id: triggerId } = shipped.json<{ id: string }>();
    const other = await trigger(
      { name: 'Otro comercio', type: 'ORDER_SHIPPED' },
      otherId,
    );
    expect(other.statusCode).toBe(201);

    await prisma.order.create({ data: { tenantId } });
    expect(
      await prisma.marketingAutomationEvent.count({
        where: { tenantId, domainEvent: true },
      }),
    ).toBe(0);
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL agopify.marketing_order_events = 'on'`;
        await tx.order.create({
          data: { tenantId, status: 'PENDING_PAYMENT' },
        });
        throw new Error('synthetic rollback');
      }),
    ).rejects.toThrow('synthetic rollback');
    expect(
      await prisma.marketingAutomationEvent.count({
        where: { tenantId, domainEvent: true },
      }),
    ).toBe(0);

    const order = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL agopify.marketing_order_events = 'on'`;
      const created = await tx.order.create({
        data: {
          tenantId,
          status: 'PENDING_PAYMENT',
          customerName: 'Synthetic buyer',
        },
      });
      for (const status of [
        'PAID',
        'SHIPPED',
        'SHIPPED',
        'COMPLETED',
      ] as const) {
        await tx.order.update({
          where: { id: created.id, tenantId },
          data: { status },
        });
      }
      await tx.order.create({ data: { tenantId: basicId, status: 'SHIPPED' } });
      const manual = await tx.order.create({ data: { tenantId: otherId } });
      await tx.order.update({
        where: { id: manual.id, tenantId: otherId },
        data: { status: 'CANCELLED' },
      });
      return created;
    });
    const scope = {
      tenantId,
      subjectKey: `order:${order.id}`,
      domainEvent: true,
    };
    const queued = await prisma.marketingAutomationEvent.findMany({
      where: scope,
    });
    expect(queued.map(({ type }) => type).sort()).toEqual([
      'ORDER_CREATED',
      'ORDER_DELIVERED',
      'ORDER_PAID',
      'ORDER_SHIPPED',
      'PAYMENT_PENDING',
    ]);
    expect(
      queued.every(({ domainPendingAt }) => domainPendingAt !== null),
    ).toBe(true);
    const shipment = queued.find(({ type }) => type === 'ORDER_SHIPPED')!;
    expect(shipment.facts).toEqual({ orderStatus: 'SHIPPED' });
    const manualEvents = await prisma.marketingAutomationEvent.findMany({
      where: { tenantId: otherId, domainEvent: true },
      select: { type: true, facts: true },
      orderBy: { type: 'asc' },
    });
    expect(manualEvents).toEqual([
      { type: 'ORDER_CREATED', facts: { orderStatus: 'CREATED' } },
      { type: 'ORDER_CANCELLED', facts: { orderStatus: 'CANCELLED' } },
    ]);

    const service = new MarketingAutomationService(
      prisma,
      new PlanLimitsService(prisma),
    );
    const disabled = new MarketingAutomationSimulationWorker(
      new ConfigService({
        MARKETING_AUTOMATION_SIMULATION_WORKER_ENABLED: 'true',
        MARKETING_AUTOMATION_DOMAIN_EVENTS_ENABLED: 'false',
      }),
      service,
    );
    await disabled.reconcile();
    expect(
      await prisma.marketingAutomationEvent.count({
        where: { ...scope, domainPendingAt: { not: null } },
      }),
    ).toBe(5);

    const config = new ConfigService({
      MARKETING_AUTOMATION_DOMAIN_EVENTS_ENABLED: 'true',
    });
    const first = new MarketingAutomationSimulationWorker(config, service);
    const second = new MarketingAutomationSimulationWorker(config, service);
    await Promise.all([first.reconcile(), second.reconcile()]);
    await first.reconcile();
    expect(
      await prisma.marketingAutomationEvent.count({
        where: {
          tenantId: { in: [tenantId, otherId, basicId] },
          domainPendingAt: { not: null },
        },
      }),
    ).toBe(0);
    const matches = await prisma.marketingAutomationMatch.findMany({
      where: { tenantId, eventId: shipment.eventId, triggerId },
    });
    expect(matches).toHaveLength(1);
    expect(matches[0]).toMatchObject({
      version: 1,
      executionStatus: 'COMPLETED',
      actionResults: [
        {
          type: 'SEND_TEMPLATE',
          status: 'BLOCKED',
          reason: 'CONSENT_REQUIRED',
        },
      ],
    });
    expect(
      await prisma.marketingAutomationMatch.count({
        where: { tenantId: basicId, event: { domainEvent: true } },
      }),
    ).toBe(0);
    expect(
      await prisma.marketingAutomationMatch.count({
        where: {
          tenantId,
          eventId: shipment.eventId,
          triggerId: other.json<{ id: string }>().id,
        },
      }),
    ).toBe(0);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: `${url}/simulated-events/${shipment.eventId}`,
          headers: headers(),
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (await emit({ ...event, eventId: shipment.eventId })).statusCode,
    ).toBe(409);
  });

  it('materializes abandonment once for an inactive saved cart and skips renewed, converted and revoked carts', async () => {
    const flow = await trigger({
      name: 'Carrito guardado inactivo',
      type: 'CART_ABANDONED',
      conditions: {
        mode: 'ALL',
        rules: [{ field: 'cartStatus', operator: 'EQ', value: 'ABANDONED' }],
      },
      actions: [{ type: 'SEND_TEMPLATE', targetKey: 'synthetic:cart' }],
    });
    expect(flow.statusCode).toBe(201);
    const triggerId = flow.json<{ id: string }>().id;
    const { publishedAt } =
      await prisma.marketingAutomationVersion.findUniqueOrThrow({
        where: {
          tenantId_triggerId_version: { tenantId, triggerId, version: 1 },
        },
      });
    await prisma.conversionSettings.create({
      data: { tenantId, recoveryEnabled: true, delaysMinutes: [15, 120] },
    });
    const cartData = () => ({
      tenantId,
      sessionHash: randomUUID(),
      items: [{ handle: 'synthetic-product', quantity: 1 }],
      email: 'synthetic@example.test',
      consentVersion: 'synthetic',
      lastActivityAt: new Date(publishedAt.getTime() - 15 * 60_000),
      expiresAt: new Date(Date.now() + 60 * 60_000),
    });
    const disabled = await prisma.recoveryCart.create({ data: cartData() });
    expect(disabled.marketingAbandonmentAt).toBeNull();
    const { idle, renewed, converted, revoked, expired } =
      await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL agopify.marketing_cart_events = 'on'`;
        const idle = await tx.recoveryCart.create({ data: cartData() });
        const renewed = await tx.recoveryCart.create({ data: cartData() });
        const converted = await tx.recoveryCart.create({ data: cartData() });
        const revoked = await tx.recoveryCart.create({ data: cartData() });
        const expired = await tx.recoveryCart.create({
          data: { ...cartData(), expiresAt: new Date(Date.now() - 60_000) },
        });
        const order = await tx.order.create({ data: { tenantId } });
        await tx.recoveryCart.update({
          where: { id: converted.id, tenantId },
          data: { orderId: order.id },
        });
        await tx.recoveryCart.update({
          where: { id: revoked.id, tenantId },
          data: { revokedAt: new Date() },
        });
        await tx.recoveryCart.update({
          where: { id: renewed.id, tenantId },
          data: { lastActivityAt: new Date() },
        });
        return { idle, renewed, converted, revoked, expired };
      });
    expect(idle.marketingAbandonmentAt?.getTime()).toBe(
      idle.lastActivityAt.getTime() + 15 * 60_000,
    );
    const service = new MarketingAutomationService(
      prisma,
      new PlanLimitsService(prisma),
    );
    const config = new ConfigService({
      MARKETING_AUTOMATION_DOMAIN_EVENTS_ENABLED: 'true',
    });
    const workers = [1, 2].map(
      () => new MarketingAutomationSimulationWorker(config, service),
    );
    await Promise.all(workers.map((worker) => worker.reconcile()));
    await workers[0].reconcile();

    const subjectKey = `cart:${idle.id}`;
    const rows = await prisma.marketingAutomationEvent.findMany({
      where: { tenantId, subjectKey },
      orderBy: { type: 'asc' },
    });
    expect(
      rows.map(({ type, facts, domainPendingAt }) => ({
        type,
        facts,
        domainPendingAt,
      })),
    ).toEqual([
      {
        type: 'CART_CREATED',
        facts: { cartStatus: 'ACTIVE' },
        domainPendingAt: null,
      },
      {
        type: 'CART_ABANDONED',
        facts: { cartStatus: 'ABANDONED' },
        domainPendingAt: null,
      },
    ]);
    const abandoned = rows[1];
    expect(abandoned.occurredAt).toEqual(idle.marketingAbandonmentAt);
    expect(
      await prisma.marketingAutomationMatch.findUnique({
        where: {
          tenantId_eventId_triggerId: {
            tenantId,
            eventId: abandoned.eventId,
            triggerId,
          },
        },
      }),
    ).toMatchObject({
      actionResults: [
        {
          type: 'SEND_TEMPLATE',
          status: 'BLOCKED',
          reason: 'CONSENT_REQUIRED',
        },
      ],
    });
    expect(
      await prisma.marketingAutomationEvent.count({
        where: {
          tenantId,
          type: 'CART_ABANDONED',
          subjectKey: {
            in: [disabled, renewed, converted, revoked, expired].map(
              ({ id }) => `cart:${id}`,
            ),
          },
        },
      }),
    ).toBe(0);
    expect(
      await prisma.marketingAutomationEvent.count({
        where: { tenantId, subjectKey: `cart:${disabled.id}` },
      }),
    ).toBe(0);
  });

  it('captures actual profile changes in the CRM without contact data or duplicate events', async () => {
    const flow = await trigger({
      name: 'Perfil actualizado',
      type: 'CUSTOMER_UPDATED',
      actions: [{ type: 'END' }],
    });
    const other = await trigger(
      { name: 'Otro perfil', type: 'CUSTOMER_UPDATED' },
      otherId,
    );
    expect(flow.statusCode).toBe(201);
    expect(other.statusCode).toBe(201);
    const channel = await prisma.channel.create({
      data: { tenantId, type: 'WHATSAPP', externalId: randomUUID() },
    });
    const disabled = await prisma.manualCustomer.create({
      data: { tenantId, name: 'Vista previa' },
    });
    const { customer, thread } = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL agopify.marketing_customer_events = 'on'`;
      const customer = await tx.manualCustomer.create({
        data: {
          tenantId,
          name: 'Cliente sintético',
          email: 'synthetic@example.test',
        },
      });
      const thread = await tx.conversation.create({
        data: {
          tenantId,
          channelId: channel.id,
          contactName: 'Perfil de chat',
        },
      });
      await tx.manualCustomer.update({
        where: { id: customer.id, tenantId },
        data: { name: customer.name },
      });
      await tx.manualCustomer.update({
        where: { id: customer.id, tenantId },
        data: { email: 'different@example.test' },
      });
      await tx.conversation.update({
        where: { id: thread.id, tenantId },
        data: { lastInboundAt: new Date() },
      });
      await tx.conversation.update({
        where: { id: thread.id, tenantId },
        data: { contactName: 'Perfil cambiado' },
      });
      return { customer, thread };
    });
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL agopify.marketing_customer_events = 'on'`;
        await tx.manualCustomer.update({
          where: { id: customer.id, tenantId },
          data: { name: 'Revertido' },
        });
        throw new Error('synthetic rollback');
      }),
    ).rejects.toThrow('synthetic rollback');

    const service = new MarketingAutomationService(
      prisma,
      new PlanLimitsService(prisma),
    );
    await service.consumeDomainEvents();
    for (const subjectKey of [
      `manual-${customer.id}`,
      `conversation-${thread.id}`,
    ]) {
      const events = await prisma.marketingAutomationEvent.findMany({
        where: { tenantId, subjectKey },
        orderBy: { type: 'asc' },
        include: { matches: { select: { triggerId: true, version: true } } },
      });
      expect(
        events.map(({ type, facts, matches, domainPendingAt }) => ({
          type,
          facts,
          matches,
          domainPendingAt,
        })),
      ).toEqual([
        {
          type: 'CUSTOMER_CREATED',
          facts: {},
          matches: [],
          domainPendingAt: null,
        },
        {
          type: 'CUSTOMER_UPDATED',
          facts: {},
          matches: [{ triggerId: flow.json<{ id: string }>().id, version: 1 }],
          domainPendingAt: null,
        },
      ]);
    }
    expect(
      await prisma.marketingAutomationEvent.count({
        where: { tenantId, subjectKey: `manual-${disabled.id}` },
      }),
    ).toBe(0);
  });

  it('isolates anonymous carts and rejects stale activity after checkout or consent withdrawal', async () => {
    const config = new ConfigService({
      JWT_ACCESS_SECRET: randomUUID(),
      REDIS_URL: '',
    });
    const infrastructure = new ConversionInfrastructure(config);
    const service = new RecommendationsService(
      prisma,
      infrastructure,
      {} as never,
    );
    const access = { tenantId, isPreview: false };
    const activity = {
      sessionId: randomUUID(),
      revision: 1,
      consent: true,
      action: 'ACTIVE' as const,
    };
    expect(await service.recordAnonymousCart(access, activity)).toEqual({
      recorded: false,
    });
    expect(
      await service.recordAnonymousCart(
        { ...access, isPreview: true },
        activity,
      ),
    ).toEqual({ recorded: false });
    expect(
      await service.recordAnonymousCart(access, {
        ...activity,
        consent: false,
      }),
    ).toEqual({ recorded: false });

    const cart = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL agopify.marketing_anonymous_cart_events = 'on'`;
      const producer = new RecommendationsService(
        tx as PrismaService,
        infrastructure,
        {} as never,
      );
      expect(await producer.recordAnonymousCart(access, activity)).toEqual({
        recorded: true,
      });
      expect(await producer.recordAnonymousCart(access, activity)).toEqual({
        recorded: false,
      });
      expect(
        await producer.recordAnonymousCart(
          { ...access, tenantId: otherId },
          activity,
        ),
      ).toEqual({ recorded: true });
      return tx.anonymousMarketingCart.findFirstOrThrow({
        where: { tenantId },
      });
    });
    expect(cart.sessionHash).not.toBe(activity.sessionId);
    const subjectKey = `anonymous-cart:${cart.id}`;
    const where = { tenantId, subjectKey };
    const flow = await trigger({
      name: 'Carrito anónimo',
      type: 'CART_ABANDONED',
      actions: [{ type: 'SEND_TEMPLATE', targetKey: 'synthetic:cart' }],
    });
    const version = await prisma.marketingAutomationVersion.findUniqueOrThrow({
      where: {
        tenantId_triggerId_version: {
          tenantId,
          triggerId: flow.json<{ id: string }>().id,
          version: 1,
        },
      },
    });
    await prisma.anonymousMarketingCart.update({
      where: { tenantId, id: cart.id },
      data: { abandonAt: version.publishedAt },
    });
    const engine = new MarketingAutomationService(
      prisma,
      new PlanLimitsService(prisma),
    );
    await Promise.all([
      engine.consumeDomainEvents(),
      engine.consumeDomainEvents(),
    ]);
    const events = await prisma.marketingAutomationEvent.findMany({
      where,
      orderBy: { type: 'asc' },
      include: { matches: true },
    });
    expect(events.map(({ type, facts }) => ({ type, facts }))).toEqual([
      { type: 'CART_CREATED', facts: { cartStatus: 'ACTIVE' } },
      { type: 'CART_ABANDONED', facts: { cartStatus: 'ABANDONED' } },
    ]);
    const match = events[1].matches.find(
      ({ triggerId }) => triggerId === flow.json<{ id: string }>().id,
    );
    expect(match?.actionResults).toMatchObject([
      { status: 'BLOCKED', reason: 'CONSENT_REQUIRED' },
    ]);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL agopify.marketing_anonymous_cart_events = 'on'`;
      const producer = new RecommendationsService(
        tx as PrismaService,
        infrastructure,
        {} as never,
      );
      await producer.recordAnonymousCart(access, { ...activity, revision: 2 });
      await producer.recordAnonymousCart(access, {
        ...activity,
        action: 'EMPTY',
        revision: 4,
      });
      expect(
        await producer.recordAnonymousCart(access, {
          ...activity,
          revision: 3,
        }),
      ).toEqual({ recorded: false });
    });
    expect(
      await prisma.anonymousMarketingCart.findFirstOrThrow({
        where: { tenantId },
      }),
    ).toMatchObject({
      active: false,
      abandonAt: null,
    });
    await service.recordAnonymousCart(access, {
      ...activity,
      action: 'FORGET',
      consent: false,
      revision: 5,
    });
    expect(await prisma.marketingAutomationEvent.count({ where })).toBe(0);
    expect(
      await prisma.anonymousMarketingCart.count({
        where: { tenantId: otherId, active: true },
      }),
    ).toBe(1);
    await infrastructure.onModuleDestroy();
  });

  it('emits profile changes only for eligible orders and effective identity links', async () => {
    const channels = await Promise.all(
      (['WHATSAPP', 'INSTAGRAM'] as const).map((type) =>
        prisma.channel.create({
          data: { tenantId, type, externalId: randomUUID() },
        }),
      ),
    );
    const [whatsapp, instagram] = await Promise.all(
      channels.map(({ id }) =>
        prisma.conversation.create({
          data: { tenantId, channelId: id, externalThreadId: randomUUID() },
        }),
      ),
    );
    const identity = new CustomerIdentityService(prisma);
    const link = await identity.begin(
      tenantId,
      'fixture',
      whatsapp.id,
      instagram.id,
    );
    const [first, second] = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL agopify.marketing_customer_events = 'on'`;
      const data = {
        tenantId,
        channel: 'WEB' as const,
        customerEmail: 'synthetic@example.test',
      };
      const first = await tx.order.create({ data });
      const second = await tx.order.create({
        data: { ...data, status: 'PENDING_PAYMENT' },
      });
      await tx.order.update({
        where: { tenantId, id: first.id },
        data: { status: 'PENDING_PAYMENT' },
      });
      await tx.order.update({
        where: { tenantId, id: first.id },
        data: { status: 'PAID' },
      });
      await tx.order.update({
        where: { tenantId, id: first.id },
        data: { emailStatus: 'preview' },
      });
      await tx.order.create({ data: { tenantId, status: 'PAID' } });
      await tx.order.create({
        data: { tenantId, status: 'PAID', conversationId: whatsapp.id },
      });
      await tx.customerIdentityLink.update({
        where: { tenantId, id: link.id },
        data: { whatsappConfirmedAt: new Date() },
      });
      await tx.customerIdentityLink.update({
        where: { tenantId, id: link.id },
        data: { instagramConfirmedAt: new Date() },
      });
      await tx.customerIdentityLink.update({
        where: { tenantId, id: link.id },
        data: { revokedAt: new Date() },
      });
      return [first, second];
    });
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL agopify.marketing_customer_events = 'on'`;
      const ids = [first.id, second.id].sort();
      const data = {
        tenantId,
        firstOrderId: ids[0],
        secondOrderId: ids[1],
        decidedBy: 'fixture',
      };
      await tx.customerOrderLink.create({
        data: { ...data, decision: 'DISMISSED' },
      });
      for (const decision of ['LINKED', 'LINKED', 'REVOKED']) {
        await tx.customerOrderLink.updateMany({
          where: data,
          data: { decision },
        });
      }
    });
    const engine = new MarketingAutomationService(
      prisma,
      new PlanLimitsService(prisma),
    );
    await engine.consumeDomainEvents();
    const events = await prisma.marketingAutomationEvent.findMany({
      where: {
        tenantId,
        domainEvent: true,
        subjectKey: {
          in: [
            `order-${first.id}`,
            `order-${second.id}`,
            `conversation-${whatsapp.id}`,
            `conversation-${instagram.id}`,
          ],
        },
      },
      select: {
        subjectKey: true,
        type: true,
        facts: true,
        domainPendingAt: true,
      },
    });
    expect(events).toHaveLength(12);
    expect(
      events.filter(({ type }) => type === 'CUSTOMER_CREATED'),
    ).toHaveLength(2);
    expect(
      events.filter(
        ({ subjectKey }) => subjectKey === `conversation-${instagram.id}`,
      ),
    ).toHaveLength(2);
    expect(
      events.every(
        ({ facts, domainPendingAt }) =>
          Object.keys(facts as object).length === 0 && domainPendingAt === null,
      ),
    ).toBe(true);
  });

  it('captures only committed availability transitions for listed products, variants and sets', async () => {
    const flow = await trigger({
      name: 'Reposición',
      type: 'PRODUCT_AVAILABLE',
      conditions: {
        mode: 'ALL',
        rules: [{ field: 'productAvailable', operator: 'EQ', value: true }],
      },
      actions: [{ type: 'SEND_TEMPLATE', targetKey: 'synthetic:restock' }],
    });
    expect(flow.statusCode).toBe(201);
    const data = {
      tenantId,
      name: 'Producto sintético',
      handle: randomUUID(),
      basePriceCents: 100,
      status: 'ACTIVE' as const,
      stockUnlimited: false,
      stockQty: 0,
      channelListings: {
        create: { channel: 'STORE' as const, isPublished: true },
      },
    };
    const piece = await prisma.product.create({ data });
    const set = await prisma.product.create({
      data: {
        ...data,
        handle: randomUUID(),
        components: { create: { componentId: piece.id, quantity: 2 } },
      },
    });
    const variantProduct = await prisma.product.create({
      data: {
        ...data,
        handle: randomUUID(),
        variants: { create: { priceCents: 100, stockQty: 0 } },
      },
      include: { variants: true },
    });
    const variant = variantProduct.variants[0];
    const unavailable = await prisma.product.create({
      data: { ...data, handle: randomUUID(), status: 'DRAFT' },
    });
    const where = {
      tenantId,
      type: 'PRODUCT_AVAILABLE' as const,
      domainEvent: true,
    };
    const update = (stockQty: number) =>
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL agopify.marketing_catalog_events = 'on'`;
        await tx.product.update({
          where: { tenantId, id: piece.id },
          data: { stockQty },
        });
      });
    await update(1);
    await update(2);
    await update(3);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL agopify.marketing_catalog_events = 'on'`;
      await tx.productVariant.update({
        where: { id: variant.id, product: { tenantId } },
        data: { stockQty: 2 },
      });
      await tx.product.update({
        where: { tenantId, id: unavailable.id },
        data: { stockQty: 3 },
      });
      await tx.product.update({
        where: { tenantId, id: piece.id },
        data: { stockQty: 0 },
      });
      await tx.product.update({
        where: { tenantId, id: piece.id },
        data: { stockQty: 2 },
      });
      await tx.productChannelListing.updateMany({
        where: { productId: piece.id, product: { tenantId } },
        data: { isPublished: false },
      });
      await tx.productChannelListing.updateMany({
        where: { productId: piece.id, product: { tenantId } },
        data: { isPublished: true },
      });
    });
    await expect(
      prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL agopify.marketing_catalog_events = 'on'`;
        await tx.product.update({
          where: { tenantId, id: unavailable.id },
          data: { status: 'ACTIVE' },
        });
        throw new Error('synthetic rollback');
      }),
    ).rejects.toThrow('synthetic rollback');
    const engine = new MarketingAutomationService(
      prisma,
      new PlanLimitsService(prisma),
    );
    await engine.consumeDomainEvents();
    const events = await prisma.marketingAutomationEvent.findMany({
      where,
      include: { matches: true },
    });
    expect(events.map(({ subjectKey }) => subjectKey).sort()).toEqual(
      [piece, set, variantProduct].map(({ id }) => `product:${id}`).sort(),
    );
    for (const row of events) {
      expect(row.facts).toEqual({ productAvailable: true });
      expect(
        row.matches.find(
          ({ triggerId }) => triggerId === flow.json<{ id: string }>().id,
        ),
      ).toMatchObject({
        actionResults: [{ status: 'BLOCKED', reason: 'CONSENT_REQUIRED' }],
      });
    }
    expect(
      await prisma.marketingCatalogChange.count({ where: { tenantId } }),
    ).toBe(0);
  });

  it('captures the first buyer message, score changes and a single unanswered conversation', async () => {
    const flow = await trigger({
      name: 'Puntuación comercial',
      type: 'LEAD_SCORE_UPDATED',
      conditions: {
        mode: 'ALL',
        rules: [{ field: 'leadScore', operator: 'GTE', value: 80 }],
      },
      actions: [{ type: 'END' }],
    });
    expect(flow.statusCode).toBe(201);
    const channel = await prisma.channel.create({
      data: { tenantId, type: 'WHATSAPP', externalId: randomUUID() },
    });
    const create = () =>
      prisma.conversation.create({
        data: { tenantId, channelId: channel.id, lastInboundAt: new Date() },
      });
    const [idle, answered, closed, sold, disabled] = await Promise.all(
      Array.from({ length: 5 }, create),
    );
    const inbound = {
      direction: 'INBOUND' as const,
      authorType: 'BUYER' as const,
      body: 'Synthetic',
    };
    await prisma.message.create({
      data: { ...inbound, conversationId: disabled.id },
    });
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL agopify.marketing_conversation_events = 'on'`;
      for (const thread of [idle, answered, closed, sold]) {
        await tx.message.create({
          data: { ...inbound, conversationId: thread.id },
        });
        await tx.message.create({
          data: {
            conversationId: thread.id,
            direction: 'OUTBOUND',
            authorType: 'SALES_AGENT',
            body: 'Synthetic',
          },
        });
      }
      await tx.message.create({
        data: { ...inbound, conversationId: answered.id },
      });
      await tx.conversation.update({
        where: { tenantId, id: closed.id },
        data: { status: 'CLOSED' },
      });
      await tx.conversation.update({
        where: { tenantId, id: sold.id },
        data: { markedAsSale: true },
      });
      const opportunity = await tx.salesOpportunity.create({
        data: { tenantId, conversationId: idle.id },
      });
      for (const score of [85, 85, 20]) {
        await tx.salesOpportunity.update({
          where: { tenantId, id: opportunity.id },
          data: { score },
        });
      }
    });
    const scheduled = await prisma.conversation.findMany({
      where: {
        tenantId,
        channelId: channel.id,
        marketingAbandonmentAt: { not: null },
      },
    });
    expect(scheduled.map(({ id }) => id)).toEqual([idle.id]);
    await prisma.conversation.update({
      where: { tenantId, id: idle.id },
      data: { marketingAbandonmentAt: new Date() },
    });
    const engine = new MarketingAutomationService(
      prisma,
      new PlanLimitsService(prisma),
    );
    await Promise.all([
      engine.consumeDomainEvents(),
      engine.consumeDomainEvents(),
    ]);
    await engine.consumeDomainEvents();
    const events = await prisma.marketingAutomationEvent.findMany({
      where: {
        tenantId,
        subjectKey: {
          in: [idle, answered, closed, sold, disabled].map(
            ({ id }) => `conversation-${id}`,
          ),
        },
      },
      include: { matches: true },
    });
    expect(
      events.filter(({ type }) => type === 'CONVERSATION_STARTED'),
    ).toHaveLength(4);
    expect(
      events.filter(({ type }) => type === 'CONVERSATION_ABANDONED'),
    ).toMatchObject([
      {
        subjectKey: `conversation-${idle.id}`,
        facts: {},
        domainPendingAt: null,
      },
    ]);
    const scores = events.filter(({ type }) => type === 'LEAD_SCORE_UPDATED');
    expect(scores).toHaveLength(2);
    for (const score of scores) {
      const match = score.matches.find(
        ({ triggerId }) => triggerId === flow.json<{ id: string }>().id,
      );
      expect(match?.evaluation).toMatchObject({
        passed: (score.facts as { leadScore: number }).leadScore === 85,
      });
    }
    expect(
      scores
        .map(({ facts }) => (facts as { leadScore: number }).leadScore)
        .sort(),
    ).toEqual([20, 85]);
  });

  it('rechecks a pending order after a wait and skips steps after payment', async () => {
    const flow = await trigger({
      name: 'Espera de pago vigente',
      type: 'PAYMENT_PENDING',
      conditions: {
        mode: 'ALL',
        rules: [{ field: 'orderStatus', operator: 'EQ', value: 'CREATED' }],
      },
      actions: [{ type: 'WAIT', minutes: 1 }, { type: 'END' }],
    });
    expect(flow.statusCode).toBe(201);
    const triggerId = flow.json<{ id: string }>().id;
    const order = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL agopify.marketing_order_events = 'on'`;
      return tx.order.create({ data: { tenantId, status: 'PENDING_PAYMENT' } });
    });
    const engine = new MarketingAutomationService(
      prisma,
      new PlanLimitsService(prisma),
    );
    await engine.consumeDomainEvents();
    const match = await prisma.marketingAutomationMatch.findFirstOrThrow({
      where: {
        tenantId,
        triggerId,
        event: { subjectKey: `order:${order.id}` },
      },
    });
    expect(match.executionStatus).toBe('WAITING');
    await prisma.order.update({
      where: { tenantId, id: order.id },
      data: { status: 'PAID' },
    });
    const key = { tenantId, triggerId, eventId: match.eventId };
    await prisma.marketingAutomationMatch.update({
      where: { tenantId_eventId_triggerId: key },
      data: { resumeAt: new Date() },
    });
    await engine.resumeDue({ tenantId, eventId: match.eventId }, true);
    expect(
      await prisma.marketingAutomationMatch.findUniqueOrThrow({
        where: { tenantId_eventId_triggerId: key },
      }),
    ).toMatchObject({
      executionStatus: 'COMPLETED',
      actionResults: [
        { type: 'WAIT', status: 'SIMULATED' },
        {
          type: 'END',
          status: 'SKIPPED',
          reason: 'TRIGGER_CONDITIONS_NOT_MET',
        },
      ],
    });
  });

  it('routes both outcomes, resumes at the linked goal and rejects invalid connections', async () => {
    const conditions = {
      mode: 'ALL',
      rules: [{ field: 'leadScore', operator: 'GTE', value: 70 }],
    };
    const kind = { type: 'CUSTOM', customName: 'demo.branch-goal' };
    const branch = { type: 'BRANCH', conditions, onTrue: 3, onFalse: 2 };
    const rest = [
      { type: 'ADD_TAG', targetKey: 'synthetic:follow-up', next: 4 },
      { type: 'WAIT', minutes: 1, next: 5 },
      { type: 'GOAL', goalName: 'Oportunidad calificada', conditions, next: 0 },
      { type: 'GOAL', goalName: 'Oportunidad calificada', conditions },
    ];
    for (const onFalse of [1, 3, 9]) {
      expect(
        (
          await trigger({
            ...kind,
            name: 'Inválido',
            actions: [{ ...branch, onFalse }, ...rest],
          })
        ).statusCode,
      ).toBe(400);
    }
    const flow = await trigger({
      ...kind,
      name: 'Ramas de calificación',
      actions: [branch, ...rest],
    });
    expect(flow.statusCode).toBe(201);
    const { id } = flow.json<{ id: string }>();
    const metrics = (tenant = tenantId) =>
      app.inject({
        method: 'GET',
        url: `${url}/triggers/${id}/versions/1/simulation-metrics`,
        headers: headers(tenant),
      });
    expect((await metrics(otherId)).statusCode).toBe(404);
    expect((await metrics()).json<unknown>()).toMatchObject({
      evaluated: 0,
      goalRate: null,
    });
    const low = await emit({
      ...event,
      ...kind,
      eventId: randomUUID(),
      facts: { leadScore: 20 },
    });
    expect(low.statusCode).toBe(200);
    expect(low.json<unknown>()).toMatchObject({
      evaluations: [
        {
          executionStatus: 'COMPLETED',
          actionResults: [
            { position: 1, destination: 2 },
            { position: 2 },
            { position: 4, goal: { reached: false } },
          ],
        },
      ],
      dispatch: { decision: 'DENY' },
    });
    const eventId = randomUUID();
    const high = await emit({
      ...event,
      ...kind,
      eventId,
      facts: { leadScore: 90 },
    });
    expect(high.statusCode).toBe(200);
    expect((await metrics()).json<unknown>()).toMatchObject({
      evaluated: 2,
      matched: 2,
      completed: 1,
      waiting: 1,
      goalEvaluated: 1,
      goalReached: 0,
      goalRate: 0,
    });
    expect(high.json<unknown>()).toMatchObject({
      evaluations: [
        {
          executionStatus: 'WAITING',
          actionResults: [
            { position: 1, destination: 3 },
            { position: 3, type: 'WAIT' },
          ],
        },
      ],
    });
    await prisma.marketingAutomationMatch.updateMany({
      where: { tenantId, eventId },
      data: { resumeAt: new Date() },
    });
    const resumed = await app.inject({
      method: 'POST',
      url: `${url}/simulated-events/${eventId}/control`,
      headers: headers(),
      payload: { action: 'resume' },
    });
    expect(resumed.statusCode).toBe(200);
    expect(resumed.json<unknown>()).toMatchObject({
      evaluations: [
        {
          executionStatus: 'COMPLETED',
          actionResults: [
            { position: 1 },
            { position: 3 },
            {
              position: 5,
              goal: { name: 'Oportunidad calificada', reached: true },
            },
          ],
        },
      ],
      dispatch: { decision: 'DENY' },
    });
    expect((await metrics()).json<unknown>()).toMatchObject({
      mode: 'SIMULATED',
      version: 1,
      evaluated: 2,
      completed: 2,
      waiting: 0,
      goalEvaluated: 2,
      goalReached: 1,
      goalRate: 0.5,
    });
  });

  it('schedules a domain event once and only consumes it when due', async () => {
    const flow = await trigger({
      type: 'SCHEDULED_DATE',
      name: 'Fecha de prueba',
      actions: [{ type: 'END' }],
    });
    expect(flow.statusCode).toBe(201);
    const eventId = randomUUID();
    const payload = {
      eventId,
      occurredAt: new Date(Date.now() + 60_000).toISOString(),
    };
    const schedule = (body = payload, tenant = tenantId, role = 'OWNER') =>
      app.inject({
        method: 'POST',
        url: url + '/scheduled-events',
        headers: headers(tenant, role),
        payload: body,
      });
    expect((await schedule(payload, tenantId, 'AGENT')).statusCode).toBe(403);
    expect((await schedule(payload, basicId)).statusCode).toBe(403);
    expect(
      (await schedule({ ...payload, occurredAt: '2020-01-01T00:00:00Z' }))
        .statusCode,
    ).toBe(400);
    const responses = await Promise.all([schedule(), schedule()]);
    for (const response of responses) {
      expect(response.statusCode).toBe(200);
      expect(response.json<unknown>()).toMatchObject({
        pending: true,
        dispatch: { decision: 'DENY' },
      });
    }
    expect(
      (
        await schedule({
          ...payload,
          occurredAt: new Date(Date.now() + 120_000).toISOString(),
        })
      ).statusCode,
    ).toBe(409);
    const engine = app.get(MarketingAutomationService);
    await engine.consumeDomainEvents();
    const where = { tenantId, eventId };
    expect(await prisma.marketingAutomationMatch.count({ where })).toBe(0);
    await prisma.marketingAutomationEvent.update({
      where: { tenantId_eventId: where },
      data: { domainPendingAt: new Date() },
    });
    await Promise.all([
      engine.consumeDomainEvents(),
      engine.consumeDomainEvents(),
    ]);
    expect(
      await prisma.marketingAutomationMatch.count({
        where: { ...where, triggerId: flow.json<{ id: string }>().id },
      }),
    ).toBe(1);
    expect((await schedule()).json<unknown>()).toMatchObject({
      pending: false,
    });
  });

  it('captures a single checkout start for the active anonymous cart and ignores stale revisions', async () => {
    const infrastructure = new ConversionInfrastructure(
      new ConfigService({ JWT_ACCESS_SECRET: randomUUID(), REDIS_URL: '' }),
    );
    const access = { tenantId, isPreview: false };
    const activity = {
      sessionId: randomUUID(),
      consent: true,
      action: 'CHECKOUT' as const,
    };
    const flow = await trigger({
      type: 'CHECKOUT_STARTED',
      name: 'Inicio de compra',
      actions: [{ type: 'SEND_TEMPLATE', targetKey: 'synthetic:checkout' }],
    });
    expect(flow.statusCode).toBe(201);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL agopify.marketing_anonymous_cart_events = 'on'`;
      const producer = new RecommendationsService(
        tx as PrismaService,
        infrastructure,
        {} as never,
      );
      await producer.recordAnonymousCart(access, {
        ...activity,
        revision: 1,
        action: 'ACTIVE',
      });
      await producer.recordAnonymousCart(access, { ...activity, revision: 2 });
      await producer.recordAnonymousCart(access, { ...activity, revision: 3 });
      await producer.recordAnonymousCart(access, {
        ...activity,
        revision: 4,
        action: 'EMPTY',
      });
      expect(
        await producer.recordAnonymousCart(access, {
          ...activity,
          revision: 3,
        }),
      ).toEqual({ recorded: false });
      expect(
        await producer.recordAnonymousCart(access, {
          ...activity,
          revision: 5,
        }),
      ).toEqual({ recorded: false });
    });
    await app.get(MarketingAutomationService).consumeDomainEvents();
    const events = await prisma.marketingAutomationEvent.findMany({
      where: { tenantId, type: 'CHECKOUT_STARTED', domainEvent: true },
      include: { matches: true },
    });
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      facts: { cartStatus: 'ACTIVE' },
      matches: [
        {
          actionResults: [{ status: 'BLOCKED', reason: 'CONSENT_REQUIRED' }],
        },
      ],
    });
    await infrastructure.onModuleDestroy();
  });

  it('rejects invalid events, unauthorized roles and plans without Marketing', async () => {
    const input = { ...event, eventId: randomUUID() };
    for (const invalid of [
      { type: 'UNKNOWN' },
      { schemaVersion: 2 },
      { subjectKey: 'order-001' },
      { occurredAt: '2026-02-30T12:00:00Z' },
      { occurredAt: '2026-12-26' },
      { eventId: 'not-a-uuid' },
      { customName: 'demo.other' },
      { tenantId: otherId },
      { payload: { phone: 'synthetic' } },
    ]) {
      expect((await emit({ ...input, ...invalid })).statusCode).toBe(400);
    }
    expect(
      (await trigger({ name: 'Evento sin nombre', type: 'CUSTOM' })).statusCode,
    ).toBe(400);
    expect((await emit(input, tenantId, 'AGENT')).statusCode).toBe(403);
    expect((await emit(input, basicId)).statusCode).toBe(403);
    expect(
      await prisma.marketingAutomationEvent.count({
        where: { eventId: input.eventId },
      }),
    ).toBe(0);
  });
});
