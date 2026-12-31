import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Prisma } from '@prisma/client';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { createHmac, randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import Redis from 'ioredis';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { OrdersService } from '../src/orders/orders.service';
import { PaymentsService } from '../src/payments/payments.service';
import { InventoryRefundReconciliationWorker } from '../src/payments/inventory-refund-reconciliation.worker';
import { MerchantAccountsService } from '../src/payments/merchant-accounts.service';
import { reserveStock } from '../src/orders/stock';
import { ConversationsService } from '../src/conversations/conversations.service';
import { SalesGatewayService } from '../src/conversations/sales-gateway.service';
import { LeadScoringService } from '../src/agent-runtime/lead-scoring.service';
import { DEFAULT_SIGNAL_POINTS } from '../src/agent-runtime/lead-scoring';
import { SalesAgentRuntimeService } from '../src/agent-runtime/sales-agent-runtime.service';
import { MetaWhatsAppClient } from '../src/channels/meta-whatsapp.client';
import { OpenAiTranscriptionService } from '../src/ai-models/openai-transcription.service';
import { WHATSAPP_AUDIO_RETRY, WHATSAPP_AUDIO_UNREADABLE } from '../src/conversations/whatsapp-audio';
import { SalesConversationLock } from '../src/agent-runtime/sales-lock.service';
import { SalesMemoryService } from '../src/agent-runtime/sales-memory.service';
import { CatalogSyncWriterService } from '../src/commerce-integrations/catalog-sync-writer.service';
import { CommerceSyncService } from '../src/commerce-integrations/commerce-sync.service';
import { CommerceCredentialsService } from '../src/commerce-integrations/commerce-credentials.service';
import { MagentoAdapter } from '../src/commerce-integrations/adapters/magento.adapter';
import { normalizeExternalProduct } from '../src/commerce-integrations/product-normalizer';
import {
  knownFactsPromptBlock,
  mergeCustomerMemory,
} from '../src/agent-runtime/memory-policy';
import {
  SalesSearchService,
  pointId,
} from '../src/agent-runtime/sales-search.service';
import { SalesAgentToolsService } from '../src/agent-runtime/sales-agent-tools.service';
import { SalesEngineOpsService } from '../src/agent-runtime/sales-engine-ops.service';
import { ChannelMessengerService } from '../src/channels/channel-messenger.service';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { OrderEmailService } from '../src/checkout/order-email.service';
import { ConversionInfrastructure } from '../src/conversion/conversion-infrastructure.service';
import {
  initialSalesState,
  observeBuyer,
} from '../src/agent-runtime/sales-state';

/** Real PostgreSQL/Redis/Qdrant, isolated DB, synthetic embedding fixture, no external sends/charges. */
describe('AI Sales Engine integration (e2e)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let conversations: ConversationsService;
  let gateway: SalesGatewayService;
  let config: ConfigService;
  let redis: Redis;
  let tenantA: string,
    tenantB: string,
    draftTenant: string,
    draftChannel: string,
    channelA: string,
    channelB: string,
    productA: string,
    productB: string;
  let send: jest.SpyInstance;
  const run = randomBytes(6).toString('hex');
  let number = 0;
  const phoneA = `sales-phone-${run}-a`,
    phoneB = `sales-phone-${run}-b`,
    draftPhone = `sales-phone-${run}-draft`;
  const webhookSecret = randomBytes(32).toString('hex');
  const webhook = (channel: 'whatsapp' | 'instagram', body: object, signed = true) => {
    const payload = JSON.stringify(body);
    const signature = createHmac('sha256', webhookSecret).update(payload).digest('hex');
    return app.inject({
      method: 'POST',
      url: `/webhooks/meta/${channel}`,
      payload,
      headers: {
        'content-type': 'application/json',
        ...(signed ? { 'x-hub-signature-256': `sha256=${signature}` } : {}),
      },
    });
  };
  const inbound = (
    thread: string,
    text: string,
    id = `${run}-${number++}`,
    phoneNumberId = phoneA,
  ) =>
    conversations.ingestInboundWhatsApp({
      phoneNumberId,
      fromPhone: thread,
      text,
      externalMessageId: id,
    });
  const vector = Array<number>(1536).fill(0);
  vector[0] = 1;
  const nativeFetch = global.fetch;
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
      { rawBody: true },
    );
    await app.init();
    prisma = app.get(PrismaService);
    config = app.get(ConfigService);
    if (!config.get<string>('DATABASE_URL')?.includes('/agopify_test?'))
      throw new Error(
        'Sales e2e requires the isolated agopify_test database',
      );
    config.set('SALES_ENGINE_MODE', 'sales-engine-v2');
    config.set('SALES_DEBOUNCE_MS', 0);
    config.set('OPENAI_API_KEY', '');
    config.set('INTEGRATION_CREDENTIALS_KEY', randomBytes(32).toString('hex'));
    config.set('META_APP_SECRET', webhookSecret);
    config.set('INSTAGRAM_APP_SECRET', webhookSecret);
    conversations = app.get(ConversationsService);
    gateway = app.get(SalesGatewayService);
    const tenant = async (suffix: string) =>
      prisma.tenant.create({
        data: {
          slug: `sales-${run}-${suffix}`,
          name: `Fixture ${suffix}`,
          channels: {
            create: {
              type: 'WHATSAPP',
              externalId: suffix === 'a' ? phoneA : phoneB,
              displayName: 'Fixture',
              healthStatus: 'CONNECTED',
            },
          },
          products: {
            create: {
              handle: 'shoe',
              name: `Zapatilla negra ${suffix}`,
              categories: ['Zapatillas'],
              basePriceCents: 15000,
              stockUnlimited: false,
              stockQty: 2,
              status: 'ACTIVE',
              channelListings: {
                create: [
                  { channel: 'STORE', isPublished: true, publishedAt: new Date() },
                  { channel: 'WHATSAPP', isPublished: true },
                  { channel: 'INSTAGRAM', isPublished: true },
                ],
              },
              variants: {
                create: {
                  option1Name: 'Talla',
                  option1Value: '40',
                  priceCents: 15000,
                  stockQty: 2,
                },
              },
            },
          },
        },
        include: { channels: true, products: true },
      });
    const a = await tenant('a'),
      b = await tenant('b');
    const drafts = await prisma.tenant.create({
      data: {
        slug: `sales-${run}-draft`, name: 'Draft fixture',
        channels: { create: {
          type: 'WHATSAPP', externalId: draftPhone, displayName: 'Fixture', healthStatus: 'CONNECTED',
        } },
      },
      include: { channels: true },
    });
    draftTenant = drafts.id;
    draftChannel = drafts.channels[0].id;
    tenantA = a.id;
    tenantB = b.id;
    channelA = a.channels[0].id;
    channelB = b.channels[0].id;
    productA = a.products[0].id;
    productB = b.products[0].id;
    send = jest
      .spyOn(app.get(ChannelMessengerService), 'sendText')
      .mockImplementation(async () => ({
        ok: true,
        messageId: `out-${number++}`,
      }));
    jest
      .spyOn(app.get(ChannelMessengerService), 'sendPaymentLink')
      .mockImplementation(async () => ({
        ok: true,
        messageId: `out-${number++}`,
      }));
    jest
      .spyOn(app.get(PlanLimitsService), 'assertCanStartConversation')
      .mockResolvedValue();
    jest.spyOn(app.get(PlanLimitsService), 'canUseAi').mockResolvedValue(false);
    jest
      .spyOn(app.get(OrderEmailService), 'sendHandoffAlert')
      .mockResolvedValue(undefined as never);
    redis = new Redis('redis://redis:6379/15', { maxRetriesPerRequest: 1 });
    Object.defineProperty(app.get(ConversionInfrastructure), 'redis', {
      value: redis,
    });
  }, 30000);
  afterAll(async () => {
    config?.set('OPENAI_API_KEY', '');
    if (prisma && tenantA)
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantA, tenantB, draftTenant] } },
      });
    jest.restoreAllMocks();
    await app?.close();
  });
  beforeEach(() => send?.mockClear());

  const benchmark = process.env.RUN_AGO_INBOX_BENCHMARK === '1' ? it : it.skip;
  benchmark.each([
    { replicas: 1, slots: 4, load: 'burst' },
    { replicas: 1, slots: 8, load: 'burst' },
    { replicas: 2, slots: 4, load: 'sustained' },
  ])('benchmarks multitenant inbox ($load, $replicas replicas, $slots slots each)', async ({ replicas, slots, load }) => {
    const tenantIds: string[] = [];
    const threadsPerTenant = 32;
    const tickMs = 500;
    const debounceMs = 250;
    const threadsPerWave = load === 'sustained' ? 2 : threadsPerTenant;
    const waveCount = threadsPerTenant / threadsPerWave;
    let replica: NestFastifyApplication | undefined;
    let producer: Promise<void> | undefined;
    let replicaSend: jest.SpyInstance | undefined;
    const previousSlots = config.get('SALES_GATEWAY_CONCURRENCY', 1);
    const previousDebounce = config.get('SALES_DEBOUNCE_MS', 0);
    config.set('SALES_GATEWAY_CONCURRENCY', slots);
    config.set('SALES_DEBOUNCE_MS', debounceMs);
    try {
      const gateways = [gateway];
      const locks = [app.get(SalesConversationLock)];
      if (replicas === 2) {
        const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
        replica = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
        await replica.init();
        const replicaConfig = replica.get(ConfigService);
        replicaConfig.set('SALES_ENGINE_MODE', 'sales-engine-v2');
        replicaConfig.set('SALES_GATEWAY_CONCURRENCY', slots);
        replicaConfig.set('SALES_DEBOUNCE_MS', debounceMs);
        jest.spyOn(replica.get(PlanLimitsService), 'canUseAi').mockResolvedValue(false);
        replicaSend = jest.spyOn(replica.get(ChannelMessengerService), 'sendText')
          .mockImplementation(async () => ({ ok: true, messageId: `replica-out-${number++}` }));
        Object.defineProperty(replica.get(ConversionInfrastructure), 'redis', {
          value: new Redis('redis://redis:6379/15', { maxRetriesPerRequest: 1 }),
        });
        gateways.push(replica.get(SalesGatewayService));
        locks.push(replica.get(SalesConversationLock));
      }
      const cohorts = [];
      for (let index = 0; index < 4; index++) {
        const tenant = await prisma.tenant.create({
          data: {
            slug: `bench-${run}-${slots}-${index}`, name: 'Inbox benchmark',
            channels: { create: { type: 'WHATSAPP', displayName: 'Benchmark', healthStatus: 'CONNECTED' } },
          },
          include: { channels: { select: { id: true } } },
        });
        tenantIds.push(tenant.id);
        const threads = await prisma.conversation.createManyAndReturn({
          data: Array.from({ length: threadsPerTenant }, (_, thread) => ({
            tenantId: tenant.id, channelId: tenant.channels[0].id,
            contactPhone: `fixture-${index}-${thread}`, externalThreadId: `fixture-${thread}`,
          })),
          select: { id: true, contactPhone: true },
        });
        cohorts.push({ tenantId: tenant.id, threads });
      }
      const held = cohorts[0].threads[0].id;
      const readyTimes = new Map<string, number>();
      const enqueueWave = async (wave: number) => {
        const pendingAt = new Date();
        const offset = wave * threadsPerWave;
        const waveReadyTimes = new Map<string, number>();
        const data = cohorts.flatMap(({ threads }, cohortIndex) => threads
          .slice(offset, offset + threadsPerWave).flatMap(({ id }, threadIndex) => {
            // Interleave tenants in the oldest-first candidate order.
            const at = pendingAt.getTime() - (threadsPerWave - threadIndex) * cohorts.length + cohortIndex;
            waveReadyTimes.set(id, at + debounceMs);
            return ['Hola', '¿Me pueden ayudar?'].map((body, index) => ({
              conversationId: id, authorType: 'BUYER', direction: 'INBOUND',
              enginePending: true, body, createdAt: new Date(at - (1 - index)),
            }));
          }));
        await prisma.$transaction([
          prisma.conversation.updateMany({
            where: { id: { in: [...waveReadyTimes.keys()] } },
            data: { lastInboundAt: pendingAt },
          }),
          prisma.message.createMany({ data }),
        ]);
        for (const [id, readyAt] of waveReadyTimes) readyTimes.set(id, readyAt);
      };
      await enqueueWave(0);
      const ops = app.get(SalesEngineOpsService);
      const [owner] = locks;
      const startedAt = Math.max(...readyTimes.values());
      await delay(Math.max(0, startedAt - Date.now()));
      let cycles = 0;
      const tick = async () => {
        const started = Date.now();
        await Promise.all(gateways.map(worker => worker.drain()));
        cycles++;
        return Math.max(0, tickMs - (Date.now() - started));
      };
      const initial = await Promise.all(tenantIds.map(id => ops.metrics(id)));
      expect(initial.reduce((sum, metric) => sum + metric.eligibleBacklog.conversations, 0))
        .toBe(threadsPerWave * cohorts.length);
      const contended = await owner.run(cohorts[0].tenantId, held, async () => {
        const attempts = locks.map(lock => jest.spyOn(lock, 'run'));
        try {
          producer = (async () => {
            for (let wave = 1; wave < waveCount; wave++) {
              await delay(Math.max(0, startedAt + wave * tickMs - debounceMs - Date.now()));
              await enqueueWave(wave);
            }
          })();
          // Attach a rejection handler while the two workers run. Await the result below.
          void producer.catch(() => undefined);
          for (let cycle = 0; cycle < 3; cycle++) await delay(await tick());
          for (const attempt of attempts) {
            expect(attempt.mock.calls.some(([, conversationId]) => conversationId === held)).toBe(true);
          }
        } finally {
          attempts.forEach(attempt => attempt.mockRestore());
        }
        expect(await prisma.salesEngineTurn.count({ where: { conversationId: held } })).toBe(0);
        expect(await prisma.salesEngineTurn.count({
          where: { tenantId: { in: tenantIds.slice(1) }, status: 'SENT' },
        })).toBeGreaterThan(0);
        return true;
      });
      expect(contended).toBe(true);
      const remaining = () => prisma.message.count({
        where: { enginePending: true, conversation: { tenantId: { in: tenantIds } } },
      });
      const expectedThreads = threadsPerTenant * cohorts.length;
      while (readyTimes.size < expectedThreads || await remaining()) {
        if (cycles >= 64) throw new Error('Inbox benchmark did not drain within 64 cycles');
        await delay(await tick());
      }
      await producer;
      const turns = await prisma.salesEngineTurn.findMany({
        where: { tenantId: { in: tenantIds } },
        select: { tenantId: true, conversationId: true, createdAt: true, updatedAt: true, status: true, inboundIds: true },
      });
      expect(turns).toHaveLength(expectedThreads);
      expect(new Set(turns.map(turn => turn.conversationId)).size).toBe(expectedThreads);
      const inbound = await prisma.message.findMany({
        where: { direction: 'INBOUND', conversation: { tenantId: { in: tenantIds } } },
        select: { id: true, conversationId: true, enginePending: true },
      });
      const turnsByThread = new Map(turns.map(turn => [turn.conversationId, turn]));
      expect(turns.every(turn => turn.status === 'SENT' && turn.inboundIds.length === 2)).toBe(true);
      expect(inbound).toHaveLength(expectedThreads * 2);
      expect(inbound.every(message =>
        !message.enginePending && turnsByThread.get(message.conversationId)?.inboundIds.includes(message.id),
      )).toBe(true);
      const calls = [send.mock.calls, ...(replicaSend ? [replicaSend.mock.calls] : [])];
      const recipients = calls.flat().map(([, recipient]) => recipient as string);
      expect(recipients.sort()).toEqual(cohorts.flatMap(({ threads }) =>
        threads.map(({ contactPhone }) => contactPhone),
      ).sort());
      expect(calls.every(worker => worker.length > 0)).toBe(true);
      const summarize = (sample: typeof turns) => {
        const waits = sample.map(turn => turn.createdAt.getTime() - readyTimes.get(turn.conversationId)!).sort((a, b) => a - b);
        expect(waits[0]).toBeGreaterThanOrEqual(0);
        const percentile = (p: number) => waits[Math.ceil(waits.length * p) - 1];
        return { samples: waits.length, p50Ms: percentile(0.5), p95Ms: percentile(0.95), p99Ms: percentile(0.99), maxMs: waits.at(-1) };
      };
      const byTenant = await Promise.all(tenantIds.map(async (id, index) => ({
        cohort: index + 1,
        eligibleWait: summarize(turns.filter(turn => turn.tenantId === id)),
        runtime: (await ops.metrics(id)).agentRuntimeLatency,
      })));
      expect(byTenant.map(({ runtime }) => runtime.samples)).toEqual(tenantIds.map(() => threadsPerTenant));
      const lastReplyAt = Math.max(...turns.map(turn => turn.updatedAt.getTime()));
      const lastEligibleAt = Math.max(...readyTimes.values());
      const elapsedMs = lastReplyAt - startedAt;
      console.info('AGO_INBOX_BENCHMARK', JSON.stringify({
        load, replicas, slots, tickMs, debounceMs, cycles, waveCount, threadsPerWave,
        repliesByReplica: calls.map(worker => worker.length),
        arrivalSpanMs: lastEligibleAt - startedAt,
        tailDrainMs: lastReplyAt - lastEligibleAt,
        repliesPerSecond: turns.length * 1000 / elapsedMs,
        elapsedMs,
        inboundMessages: expectedThreads * 2, replies: turns.length, eligibleWait: summarize(turns), byTenant,
      }));
    } finally {
      await producer?.catch(() => undefined);
      replicaSend?.mockRestore();
      await replica?.close();
      config.set('SALES_GATEWAY_CONCURRENCY', previousSlots);
      config.set('SALES_DEBOUNCE_MS', previousDebounce);
      await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    }
  }, 120_000);

  it('persists an isolated lead score once for a replayed buyer signal', async () => {
    const thread = `lead-score-${run}`;
    await inbound(thread, 'Quiero comprar este producto');
    const conversation = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantA, externalThreadId: thread },
    });
    const message = await prisma.message.findFirstOrThrow({
      where: { conversationId: conversation.id, direction: 'INBOUND' },
    });
    const state = initialSalesState();
    state.selectedProduct = { productId: productA };
    state.intent = 'purchase';
    const scoring = app.get(LeadScoringService);
    try {
      await prisma.$transaction((tx) => scoring.record(tx, tenantA, conversation.id, message.id, state, true));
      const first = await prisma.salesOpportunity.findFirstOrThrow({
        where: { tenantId: tenantA, conversationId: conversation.id },
      });
      expect(first.score).toBe(45);
      await prisma.$transaction((tx) => scoring.record(tx, tenantA, conversation.id, message.id, state, true));
      const replay = await prisma.salesOpportunity.findFirstOrThrow({
        where: { tenantId: tenantA, conversationId: conversation.id },
      });
      expect(replay.score).toBe(first.score);
      expect(replay.lastSignalAt).toEqual(first.lastSignalAt);
      expect(await prisma.leadScoreEvent.count({ where: { tenantId: tenantA, opportunityId: first.id } })).toBe(2);
      const correctionId = '00000000-0000-4000-8000-000000000001';
      await scoring.correct(tenantA, conversation.id, 'operator-fixture', -8, 'Ajuste comprobado', correctionId);
      const corrected = await scoring.correct(tenantA, conversation.id, 'operator-fixture', -8, 'Ajuste comprobado', correctionId);
      expect(corrected?.score).toBe(37);
      expect(corrected?.events).toHaveLength(3);
      await expect(scoring.correct(tenantA, conversation.id, 'operator-fixture', 5, 'Otro ajuste', correctionId))
        .rejects.toThrow('La clave de corrección ya se usó');
      expect(corrected?.events.at(-1)).toEqual(expect.objectContaining({ source: 'MANUAL', reason: 'Ajuste comprobado', points: -8 }));
      await scoring.configure(tenantA, { ...DEFAULT_SIGNAL_POINTS, PRODUCT_SELECTED: 20 }, 30);
      const recalculated = await scoring.get(tenantA, conversation.id);
      expect(recalculated?.score).toBe(42);
      expect(recalculated?.events.map((event) => event.score)).toEqual([20, 50, 42]);
      expect(recalculated?.events.every((event) => event.ruleVersion === 1 && event.projectionVersion === 2)).toBe(true);
      await scoring.configure(tenantA, { ...DEFAULT_SIGNAL_POINTS, PRODUCT_SELECTED: 20 }, 30);
      expect((await scoring.getPolicy(tenantA))?.version).toBe(2);
      await prisma.leadScoreEvent.updateMany({
        where: { tenantId: tenantA, opportunityId: first.id, source: 'AGENT' },
        data: { createdAt: new Date(Date.now() - 90 * 86_400_000) },
      });
      expect(await scoring.get(tenantA, conversation.id)).toMatchObject({
        score: 42,
        currentScore: 0,
        currentTemperature: 'UNQUALIFIED',
        dimensions: { opportunityStatus: 'OPEN', customerLifecycle: 'PROSPECT' },
      });
      await expect(scoring.get(tenantB, conversation.id)).rejects.toThrow('Conversación no encontrada');
      await expect(prisma.$transaction((tx) => scoring.record(tx, tenantB, conversation.id, message.id, state, true)))
        .rejects.toThrow('Conversación no encontrada');
      await expect(scoring.correct(tenantB, conversation.id, 'operator-fixture', 5, 'Ajuste comprobado', '00000000-0000-4000-8000-000000000002'))
        .rejects.toThrow('Conversación no encontrada');
      expect(await prisma.salesOpportunity.count({ where: { tenantId: tenantB, conversationId: conversation.id } })).toBe(0);
    } finally {
      await scoring.configure(tenantA, DEFAULT_SIGNAL_POINTS, 30);
      await prisma.conversation.deleteMany({ where: { tenantId: tenantA, id: conversation.id } });
    }
  });

  it.each(['transcribed', 'unreadable', 'paused'] as const)(
    'processes a signed WhatsApp voice note through the durable inbox (%s)',
    async (scenario) => {
      const thread = `audio-${scenario}`;
      const externalId = `wamid.audio-${run}-${scenario}`;
      const transcript = '¿Tienes zapatillas negras en talla 40?';
      const channel = await prisma.channel.findUniqueOrThrow({ where: { id: channelA } });
      await prisma.channel.update({
        where: { id: channelA },
        data: { metadata: { phoneNumberId: phoneA, accessToken: 'meta-fixture' } },
      });
      const audio = new File(['ogg fixture'], 'audio.ogg', { type: 'audio/ogg' });
      const download = jest.spyOn(app.get(MetaWhatsAppClient), 'downloadAudio').mockResolvedValue(audio);
      const transcribe = jest.spyOn(app.get(OpenAiTranscriptionService), 'transcribe');
      if (scenario === 'unreadable') transcribe.mockRejectedValue(new Error('fixture outage'));
      else transcribe.mockResolvedValue(transcript);
      const runtime = jest.spyOn(app.get(SalesAgentRuntimeService), 'generateReply');
      const payload = { entry: [{ changes: [{ field: 'messages', value: {
        metadata: { phone_number_id: phoneA },
        messages: [{ type: 'audio', id: externalId, from: thread, audio: { id: '123' } }],
      } }] }] };
      try {
        expect((await webhook('whatsapp', payload, false)).statusCode).toBe(401);
        expect((await webhook('whatsapp', payload)).statusCode).toBeLessThan(300);
        expect((await webhook('whatsapp', payload)).statusCode).toBeLessThan(300);
        expect(download).not.toHaveBeenCalled();
        const conversation = await prisma.conversation.findFirstOrThrow({
          where: { tenantId: tenantA, channelId: channelA, externalThreadId: thread },
        });
        if (scenario === 'paused') {
          await prisma.conversation.update({ where: { id: conversation.id }, data: { agentEnabled: false } });
        }
        await Promise.all([
          gateway.process(tenantA, conversation.id),
          gateway.process(tenantA, conversation.id),
        ]);
        expect(download).toHaveBeenCalledTimes(1);
        expect(download).toHaveBeenCalledWith('123', expect.objectContaining({ phoneNumberId: phoneA }));
        const messages = await prisma.message.findMany({ where: { conversationId: conversation.id, direction: 'INBOUND' } });
        expect(messages).toEqual([expect.objectContaining({
          body: scenario === 'unreadable' ? WHATSAPP_AUDIO_UNREADABLE : transcript,
          enginePending: false,
          metadata: { source: 'whatsapp_audio', unreadable: scenario === 'unreadable' },
        })]);
        if (scenario === 'transcribed') {
          expect(runtime).toHaveBeenCalledWith(expect.objectContaining({ inboundText: transcript, tenantId: tenantA }));
        } else {
          expect(runtime).not.toHaveBeenCalled();
        }
        if (scenario === 'unreadable') expect(send).toHaveBeenCalledWith(expect.anything(), thread, WHATSAPP_AUDIO_RETRY);
        if (scenario === 'paused') expect(send).not.toHaveBeenCalled();
      } finally {
        download.mockRestore();
        transcribe.mockRestore();
        runtime.mockRestore();
        await prisma.channel.update({
          where: { id: channelA },
          data: { metadata: channel.metadata === null ? Prisma.DbNull : channel.metadata },
        });
        await prisma.conversation.deleteMany({ where: { channelId: channelA, externalThreadId: thread } });
      }
    },
  );

  it('drains an active tenant while an older suspended inbox and interrupted turn wait', async () => {
    await inbound('suspended-worker', 'Hola');
    const waiting = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantA, externalThreadId: 'suspended-worker' },
    });
    const message = await prisma.message.findFirstOrThrow({
      where: { conversationId: waiting.id, enginePending: true },
    });
    const interrupted = await prisma.salesEngineTurn.create({
      data: {
        tenantId: tenantA,
        conversationId: waiting.id,
        inboundIds: [message.id],
      },
    });
    await prisma.tenant.update({
      where: { id: tenantA },
      data: { suspendedAt: new Date() },
    });
    const concurrency = config.get<number>('SALES_GATEWAY_CONCURRENCY', 1);
    config.set('SALES_GATEWAY_CONCURRENCY', 1);
    try {
      await inbound('active-worker', 'Hola', undefined, phoneB);
      await gateway.drain();
      expect(
        await prisma.salesEngineTurn.count({
          where: {
            tenantId: tenantB,
            conversation: { externalThreadId: 'active-worker' },
            status: 'SENT',
          },
        }),
      ).toBe(1);
      expect(
        await prisma.salesEngineTurn.findUniqueOrThrow({
          where: { id: interrupted.id },
          select: { status: true },
        }),
      ).toEqual({ status: 'STARTED' });
      expect(
        await prisma.message.findUniqueOrThrow({
          where: { id: message.id },
          select: { enginePending: true },
        }),
      ).toEqual({ enginePending: true });
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      config.set('SALES_GATEWAY_CONCURRENCY', concurrency);
      await prisma.tenant.update({
        where: { id: tenantA },
        data: { suspendedAt: null },
      });
    }
    await gateway.drain();
    expect(
      await prisma.salesEngineTurn.findUniqueOrThrow({
        where: { id: interrupted.id },
        select: { status: true },
      }),
    ).toEqual({ status: 'FAILED' });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('drains a quiet conversation while an older conversation is still receiving messages', async () => {
    await inbound('ongoing-burst', 'Hola');
    await inbound('quiet-thread', 'Hola', undefined, phoneB);
    const burst = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantA, externalThreadId: 'ongoing-burst' },
    });
    const quiet = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantB, externalThreadId: 'quiet-thread' },
    });
    const now = Date.now();
    for (const [conversationId, age] of [
      [burst.id, 120_000],
      [quiet.id, 90_000],
    ] as const) {
      await prisma.message.updateMany({
        where: { conversationId, enginePending: true },
        data: { createdAt: new Date(now - age) },
      });
    }
    await inbound('ongoing-burst', 'Busco zapatillas');
    const concurrency = config.get<number>('SALES_GATEWAY_CONCURRENCY', 1);
    config.set('SALES_DEBOUNCE_MS', 10_000);
    config.set('SALES_GATEWAY_CONCURRENCY', 1);
    try {
      await gateway.drain();
      expect(
        await prisma.salesEngineTurn.count({
          where: {
            tenantId: tenantB,
            conversationId: quiet.id,
            status: 'SENT',
          },
        }),
      ).toBe(1);
      expect(
        await prisma.message.count({
          where: { conversationId: burst.id, enginePending: true },
        }),
      ).toBe(2);
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      config.set('SALES_DEBOUNCE_MS', 0);
      config.set('SALES_GATEWAY_CONCURRENCY', concurrency);
    }
    await gateway.drain();
    expect(
      await prisma.salesEngineTurn.count({
        where: { tenantId: tenantA, conversationId: burst.id, status: 'SENT' },
      }),
    ).toBe(1);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('reports eligible queue age and sampled runtime latency without mixing tenants', async () => {
    const tenant = await prisma.tenant.create({ data: { name: 'Ops fixture', slug: `ops-${run}` } });
    const debounce = config.get<number>('SALES_DEBOUNCE_MS', 0);
    config.set('SALES_DEBOUNCE_MS', 10_000);
    try {
      const channel = await prisma.channel.create({
        data: { tenantId: tenant.id, type: 'WHATSAPP', displayName: 'Ops fixture' },
      });
      const quiet = await prisma.conversation.create({ data: { tenantId: tenant.id, channelId: channel.id } });
      const burst = await prisma.conversation.create({ data: { tenantId: tenant.id, channelId: channel.id } });
      const latestQuiet = new Date(Date.now() - 60_000);
      const recent = new Date();
      const pendingDates = [new Date(latestQuiet.getTime() - 60_000), latestQuiet, latestQuiet, recent];
      await prisma.message.createMany({
        data: [quiet.id, quiet.id, burst.id, burst.id].map((conversationId, index) => ({
          conversationId, direction: 'INBOUND', authorType: 'BUYER', body: 'fixture',
          enginePending: true, createdAt: pendingDates[index],
        })),
      });
      const priorWeek = new Date(Date.now() - 8 * 86_400_000);
      await prisma.salesEngineTurn.createMany({
        data: [15, 40, 90, '1000', -1, 2000].map((latencyMs, index) => ({
          id: `ops-turn-${run}-${index}`,
          tenantId: tenant.id, conversationId: quiet.id, inboundIds: [], status: 'SENT',
          trace: {
            latencyMs,
            ...(index !== 3 ? { prompt: { id: 'sales_reply.core', version: index < 2 ? 1 : 2 } } : {}),
            channelDelivery: {
              channel: index === 4 ? 'INSTAGRAM' : 'WHATSAPP',
              outcome: index === 4 ? 'UNAVAILABLE' : index === 2 ? 'UNCONFIRMED' : 'ACCEPTED',
              latencyMs,
            },
          },
          createdAt: index === 5 ? priorWeek : latestQuiet,
        })),
      });
      await prisma.message.createMany({
        data: [0, 1, 2, 3, 5].map((index) => ({
          conversationId: quiet.id,
          direction: 'OUTBOUND',
          authorType: 'SALES_AGENT',
          body: 'fixture',
          externalId: `ops-external-${run}-${index}`,
          metadata: { engineTurnId: `ops-turn-${run}-${index}` },
        })),
      });
      await prisma.whatsAppDeliveryReceipt.createMany({
        data: [0, 2, 3, 5].map((index) => ({
          channelId: channel.id,
          externalId: `ops-external-${run}-${index}`,
          rank: 3,
        })),
      });
      const ops = app.get(SalesEngineOpsService);
      const result = await ops.metrics(tenant.id);
      expect(result.pendingMessages).toBe(4);
      expect(result.eligibleBacklog).toEqual({
        conversations: 1, messages: 2,
        oldestWaitMs: result.asOf.getTime() - latestQuiet.getTime() - 10_000,
      });
      expect(result.agentRuntimeLatency).toEqual({ samples: 3, p50Ms: 40, p95Ms: 90, p99Ms: 90 });
      expect(result.channelDelivery).toEqual([
        { channel: 'INSTAGRAM', accepted: 0, unconfirmed: 0, unavailable: 1, samples: 0, p50Ms: null, p95Ms: null, p99Ms: null },
        { channel: 'WHATSAPP', accepted: 3, unconfirmed: 1, unavailable: 0, samples: 3, p50Ms: 40, p95Ms: 90, p99Ms: 90 },
      ]);
      expect(result.promptRuntime).toEqual([
        { promptVersion: 1, turns: 2, samples: 2, p50Ms: 15, p95Ms: 40, p99Ms: 40 },
        { promptVersion: 2, turns: 2, samples: 1, p50Ms: 90, p95Ms: 90, p99Ms: 90 },
      ]);
      expect(result.promptDelivery).toEqual([
        { promptVersion: 1, channel: 'WHATSAPP', accepted: 2, unconfirmed: 0, unavailable: 0, samples: 2, p50Ms: 15, p95Ms: 40, p99Ms: 40 },
        { promptVersion: 2, channel: 'INSTAGRAM', accepted: 0, unconfirmed: 0, unavailable: 1, samples: 0, p50Ms: null, p95Ms: null, p99Ms: null },
        { promptVersion: 2, channel: 'WHATSAPP', accepted: 0, unconfirmed: 1, unavailable: 0, samples: 1, p50Ms: 90, p95Ms: 90, p99Ms: 90 },
      ]);
      expect(result.promptWhatsAppReceipts).toEqual([
        { promptVersion: 1, accepted: 2, delivered: 0, read: 1, failed: 0, withoutReceipt: 1 },
      ]);
      await prisma.whatsAppDeliveryReceipt.updateMany({
        where: { channelId: channel.id, externalId: `ops-external-${run}-0` },
        data: { rank: 2 },
      });
      await prisma.whatsAppDeliveryReceipt.create({
        data: { channelId: channel.id, externalId: `ops-external-${run}-1`, rank: 1 },
      });
      expect((await ops.metrics(tenant.id)).promptWhatsAppReceipts).toEqual([
        { promptVersion: 1, accepted: 2, delivered: 1, read: 0, failed: 1, withoutReceipt: 0 },
      ]);

      config.set('SALES_DEBOUNCE_MS', 0);
      expect((await ops.metrics(tenant.id)).eligibleBacklog).toMatchObject({ conversations: 2, messages: 4 });
      await prisma.tenant.update({ where: { id: tenant.id }, data: { suspendedAt: new Date() } });
      const suspended = await ops.metrics(tenant.id);
      expect(suspended.pendingMessages).toBe(4);
      expect(suspended.eligibleBacklog).toEqual({ conversations: 0, messages: 0, oldestWaitMs: null });
      await prisma.salesEngineTurn.deleteMany({ where: { tenantId: tenant.id } });
      expect((await ops.metrics(tenant.id)).agentRuntimeLatency)
        .toEqual({ samples: 0, p50Ms: null, p95Ms: null, p99Ms: null });
      expect((await ops.metrics(tenant.id)).channelDelivery).toEqual([]);
      expect((await ops.metrics(tenant.id)).promptRuntime).toEqual([]);
      expect((await ops.metrics(tenant.id)).promptDelivery).toEqual([]);
      expect((await ops.metrics(tenant.id)).promptWhatsAppReceipts).toEqual([]);
    } finally {
      config.set('SALES_DEBOUNCE_MS', debounce);
      await prisma.tenant.delete({ where: { id: tenant.id } });
    }
  });

  it.each(['redis', 'postgres'])(
    'drains another tenant while the oldest conversation has a live %s lock',
    async (fence) => {
      const thread = `held-${fence}`;
      await inbound(thread, 'Hola');
      await inbound(thread, 'Hola', undefined, phoneB);
      await inbound(`${thread}-later`, 'Hola', undefined, phoneB);
      const oldest = await prisma.conversation.findFirstOrThrow({
        where: { tenantId: tenantA, externalThreadId: thread },
      });
      const available = await prisma.conversation.findFirstOrThrow({
        where: { tenantId: tenantB, externalThreadId: thread },
      });
      await prisma.message.updateMany({
        where: { conversationId: oldest.id, enginePending: true },
        data: { createdAt: new Date(Date.now() - 60_000) },
      });
      await prisma.message.updateMany({
        where: { conversationId: available.id, enginePending: true },
        data: { createdAt: new Date(Date.now() - 30_000) },
      });
      const concurrency = config.get<number>('SALES_GATEWAY_CONCURRENCY', 1);
      config.set('SALES_GATEWAY_CONCURRENCY', 1);
      try {
        const owner = app.get(SalesConversationLock);
        await owner.run(tenantA, oldest.id, async () => {
          if (fence === 'postgres') {
            await redis.del(`wa:lock:${tenantA}:${oldest.id}`);
          }
          await gateway.drain();
          expect(
            await prisma.salesEngineTurn.count({
              where: {
                tenantId: tenantB,
                conversationId: available.id,
                status: 'SENT',
              },
            }),
          ).toBe(1);
          expect(send).toHaveBeenCalledTimes(1);
          await gateway.drain();
          expect(
            await prisma.salesEngineTurn.count({
              where: { tenantId: tenantA, conversationId: oldest.id },
            }),
          ).toBe(0);
          expect(
            await prisma.message.count({
              where: { conversationId: oldest.id, enginePending: true },
            }),
          ).toBe(1);
          expect(send).toHaveBeenCalledTimes(2);
        });
        await gateway.drain();
        expect(
          await prisma.salesEngineTurn.count({
            where: {
              tenantId: tenantA,
              conversationId: oldest.id,
              status: 'SENT',
            },
          }),
        ).toBe(1);
        await gateway.drain();
        expect(send).toHaveBeenCalledTimes(3);
      } finally {
        config.set('SALES_GATEWAY_CONCURRENCY', concurrency);
      }
    },
  );

  it('D/E: concurrent rapid messages and duplicate wamid produce one reply', async () => {
    const id = `${run}-duplicate`;
    const body = { entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: phoneA },
      messages: [{ id, from: 'burst', type: 'text', text: { body: 'Hola' } }],
    } }] }] };
    expect((await webhook('whatsapp', body, false)).statusCode).toBe(401);
    const captures = await Promise.all([
      webhook('whatsapp', body),
      webhook('whatsapp', body),
    ]);
    expect(captures.map((response) => response.statusCode)).toEqual([201, 201]);
    expect(captures.filter((response) => response.json().results[0].duplicate)).toHaveLength(1);
    await inbound('burst', 'quiero zapatillas');
    await inbound('burst', 'negras');
    await inbound('burst', 'talla 40');
    const conversation = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantA, externalThreadId: 'burst' },
    });
    await Promise.all([
      gateway.process(tenantA, conversation.id),
      gateway.process(tenantA, conversation.id),
    ]);
    expect(
      await prisma.salesEngineTurn.findMany({
        where: { tenantId: tenantA, conversationId: conversation.id },
        select: { status: true, trace: true },
      }),
    ).toEqual([expect.objectContaining({ status: 'SENT' })]);
    expect(send).toHaveBeenCalledTimes(1);
    const stored = await prisma.conversation.findFirstOrThrow({
      where: { id: conversation.id, tenantId: tenantA },
    });
    expect(
      (stored.salesState as { requirements: { size: { value: string } } })
        .requirements.size.value,
    ).toBe('40');
    expect(
      await prisma.message.count({
        where: { conversationId: conversation.id, direction: 'INBOUND' },
      }),
    ).toBe(4);
    expect(
      await prisma.salesEngineTurn.count({
        where: {
          tenantId: tenantA,
          conversationId: conversation.id,
          status: 'SENT',
        },
      }),
    ).toBe(1);
  });

  it('routes verified Instagram direct messages through the same durable engine', async () => {
    const accountId = `instagram-${run}`;
    const senderId = `sender-${run}`;
    const tenant = await prisma.tenant.create({
      data: { slug: accountId, name: 'Instagram fixture', planTier: 'SCALE' },
    });
    try {
      const channel = await prisma.channel.create({
        data: { tenantId: tenant.id, type: 'INSTAGRAM', externalId: accountId, healthStatus: 'CONNECTED', displayName: 'Fixture' },
      });
      await prisma.tenantIntegration.create({ data: { tenantId: tenant.id, key: 'instagram' } });
      const body = { entry: [{ id: accountId, messaging: [{
        sender: { id: senderId },
        message: { mid: `mid-${run}`, text: 'Hola' },
      }] }] };

      expect((await webhook('instagram', body, false)).statusCode).toBe(401);
      expect((await webhook('instagram', body)).statusCode).toBe(201);
      expect((await webhook('instagram', body)).json().results).toEqual([{ duplicate: true }]);
      const conversation = await prisma.conversation.findFirstOrThrow({
        where: { tenantId: tenant.id, channelId: channel.id, externalThreadId: senderId },
      });
      await gateway.process(tenant.id, conversation.id);
      expect(await prisma.salesEngineTurn.count({
        where: { tenantId: tenant.id, conversationId: conversation.id, status: 'SENT' },
      })).toBe(1);
      expect((await app.get(SalesEngineOpsService).metrics(tenant.id)).channelDelivery)
        .toEqual([expect.objectContaining({ channel: 'INSTAGRAM', accepted: 1, samples: 1 })]);
    } finally {
      await prisma.tenant.delete({ where: { id: tenant.id } });
    }
  });

  it('creates one order and one buyer payment when a WhatsApp checkout message is retried', async () => {
    await prisma.storefront.create({
      data: { tenantId: tenantA, displayName: 'Fixture A', pickupEnabled: true, pickupAddress: 'Local central' },
    });
    const phone = '51900000040';
    const body = { entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: phoneA },
      messages: [{
        id: `${run}-checkout`,
        from: phone,
        type: 'text',
        text: { body: 'Quiero comprar Zapatilla negra a talla 40, paso a recoger' },
      }],
    } }] }] };
    expect((await webhook('whatsapp', body)).statusCode).toBe(201);
    const conversation = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantA, channelId: channelA, externalThreadId: phone },
    });
    await gateway.process(tenantA, conversation.id);
    expect((await webhook('whatsapp', body)).json().results).toEqual([{ duplicate: true }]);
    await gateway.process(tenantA, conversation.id);

    const orders = await prisma.order.findMany({
      where: { tenantId: tenantA, conversationId: conversation.id },
      include: { payments: true, items: true },
    });
    expect(orders).toHaveLength(1);
    const opportunity = await prisma.salesOpportunity.findFirstOrThrow({
      where: { tenantId: tenantA, conversationId: conversation.id },
      include: { events: true },
    });
    expect(opportunity.score).toBeGreaterThan(0);
    expect(opportunity.events.length).toBeGreaterThan(0);
    expect(opportunity.events.every((event) => event.tenantId === tenantA && event.ruleVersion === opportunity.scoringVersion)).toBe(true);
    expect(orders[0].checkoutKey).toBeTruthy();
    expect(orders[0].items).toEqual([expect.objectContaining({ productId: productA, quantity: 1 })]);
    expect(orders[0].payments).toEqual([expect.objectContaining({
      amountCents: 15000,
      provider: 'mock',
      checkoutUrl: expect.stringContaining('/payments/mock-checkout/'),
    })]);
  });
  it('uses the corrected district and current variant price at checkout after losing Redis state', async () => {
    await prisma.storefront.create({
      data: {
        tenantId: tenantB,
        displayName: 'Fixture B',
        shippingOriginUbigeo: '150122',
        carrierRates: {
          olva: [900, 1200, 1600, 2200, 2800],
          shalom: [800, 1300, 1500, 2000, 2600],
        },
      },
    });
    const thread = '51900000041';
    await inbound(thread, 'Lo quiero, pásame el link', undefined, phoneB);
    const conversation = await prisma.conversation.findFirstOrThrow({
      where: {
        tenantId: tenantB,
        channelId: channelB,
        externalThreadId: thread,
      },
    });
    const variant = await prisma.productVariant.findFirstOrThrow({
      where: { productId: productB },
    });
    const previous = observeBuyer(
      initialSalesState(),
      'Vivo en Miraflores, Lima',
      'previous',
      new Date(0),
    );
    previous.stage = 'CHECKOUT';
    previous.pendingLines = [
      { productId: productB, variantId: variant.id, quantity: 1 },
    ];
    const corrected = observeBuyer(
      previous,
      'Mi distrito es San Borja, Lima',
      'correction',
      new Date(),
    );
    const memory = app.get(SalesMemoryService);
    await memory.saveCustomer(
      tenantB,
      memory.customerKey(channelB, thread),
      corrected,
    );
    await prisma.conversation.update({
      where: { id: conversation.id, tenantId: tenantB },
      data: { salesState: JSON.parse(JSON.stringify(previous)) as Prisma.InputJsonValue },
    });
    await redis.del(`wa:state:${tenantB}:${conversation.id}`);
    await prisma.productVariant.update({
      where: { id: variant.id },
      data: { priceCents: 17000 },
    });
    await gateway.process(tenantB, conversation.id);
    const order = await prisma.order.findFirstOrThrow({
      where: { tenantId: tenantB, conversationId: conversation.id },
      include: { items: true },
    });
    expect(order.delivery).toMatchObject({ district: 'San Borja' });
    expect(order.items).toEqual([
      expect.objectContaining({ productId: productB, unitCents: 17000 }),
    ]);
    expect(send).not.toHaveBeenCalled();
  });

  it.each([
    'sold out',
    'unpublished',
    'stale',
    'source error',
    'fresh',
    'source recovered',
    'synchronized price changed',
    'partially sold out',
    'replace sold-out variant',
    'replace with another product',
    'quantity shortage',
    'remote price changed',
    'remote stock changed',
    'remote quantity with local holds',
    'remote variant removed',
    'remote timeout',
    'source disconnected',
  ] as const)(
    'revalidates a pending purchase when the synchronized selection is %s',
    async (change) => {
      const integration = await prisma.commerceIntegration.create({
        data: {
          tenantId: tenantB,
          platform: change === 'sold out' ? 'WOOCOMMERCE' : 'MAGENTO',
          name: `Fixture ${change}`,
          status: change === 'source disconnected'
            ? 'DISCONNECTED'
            : change === 'source error' || change === 'source recovered'
              ? 'ERROR'
              : 'CONNECTED',
          authenticationType: 'API_KEY',
          encryptedCredentials: app.get(CommerceCredentialsService).seal({
            accessToken: 'synthetic-fixture',
          }),
        },
      });
      const writer = app.get(CatalogSyncWriterService);
      const source = {
        id: 'fixture-external',
        title: change === 'sold out' ? 'Termo' : `Cuaderno ${change}`,
        priceCents: 2000,
        variants: [
          {
            id: 'a',
            options: [{ name: 'Color', value: 'Azul' }],
            inventory: [
              {
                isAvailable: true,
                availableQuantity:
                  change === 'remote quantity with local holds' ? 8 : 2,
              },
            ],
          },
          {
            id: 'b',
            options: [{ name: 'Color', value: 'Verde' }],
            inventory: [{ isAvailable: true, availableQuantity: 2 }],
          },
          ...(change === 'replace sold-out variant'
            ? [{
                id: 'c',
                options: [{ name: 'Color', value: 'Rojo' }],
                priceCents: 3000,
                inventory: [{ isAvailable: true, availableQuantity: 2 }],
              }]
            : []),
        ],
      };
      const scope = {
        tenantId: tenantB,
        integrationId: integration.id,
        platform: change === 'sold out' ? 'woocommerce' : 'magento',
      } as const;
      const imported = await writer.upsertNormalizedProduct(
        tenantB,
        integration.id,
        normalizeExternalProduct(source, scope),
      );
      const variant = await prisma.productVariant.findFirstOrThrow({
        where: { productId: imported.productId, option1Value: 'Azul' },
      });
      if (change === 'remote quantity with local holds') {
        await prisma.$transaction([
          prisma.productVariant.update({
            where: { id: variant.id, product: { tenantId: tenantB } },
            data: { stockQty: { decrement: 2 } },
          }),
          prisma.order.create({
            data: {
              tenantId: tenantB,
              channel: 'WEB',
              stockState: 'held',
              items: {
                create: {
                  productId: imported.productId,
                  variantId: variant.id,
                  title: 'Cuaderno',
                  quantity: 2,
                  unitCents: 2000,
                  totalCents: 4000,
                },
              },
            },
          }),
        ]);
      }
      const thread = {
        'sold out': '51900000042',
        unpublished: '51900000043',
        stale: '51900000044',
        'source error': '51900000045',
        fresh: '51900000046',
        'source recovered': '51900000047',
        'synchronized price changed': '51900000053',
        'partially sold out': '51900000054',
        'replace sold-out variant': '51900000055',
        'replace with another product': '51900000057',
        'quantity shortage': '51900000056',
        'remote price changed': '51900000048',
        'remote variant removed': '51900000049',
        'remote timeout': '51900000050',
        'remote stock changed': '51900000051',
        'remote quantity with local holds': '51900000058',
        'source disconnected': '51900000052',
      }[change];
      await inbound(
        thread,
        'Lo quiero, pásame el link. Envío a San Borja, Lima',
        undefined,
        phoneB,
      );
      const conversation = await prisma.conversation.findFirstOrThrow({
        where: {
          tenantId: tenantB,
          channelId: channelB,
          externalThreadId: thread,
        },
      });
      const state = initialSalesState();
      state.stage = 'CHECKOUT';
      state.pendingLines = [
        {
          productId: imported.productId,
          variantId: variant.id,
          quantity:
            change === 'quantity shortage' ||
            change === 'remote quantity with local holds'
              ? 4
              : 1,
          ...(change === 'synchronized price changed'
            ? { quotedUnitCents: variant.priceCents }
            : {}),
        },
      ];
      const remainingVariant = change === 'partially sold out' ||
        change === 'replace sold-out variant' || change === 'replace with another product'
        ? await prisma.productVariant.findFirstOrThrow({
            where: { productId: imported.productId, option1Value: 'Verde' },
          })
        : null;
      if (remainingVariant) {
        state.pendingLines.push({
          productId: imported.productId,
          variantId: remainingVariant.id,
          quantity: 1,
        });
      }
      await prisma.conversation.update({
        where: { id: conversation.id, tenantId: tenantB },
        data: {
          salesState: JSON.parse(
            JSON.stringify(state),
          ) as Prisma.InputJsonValue,
        },
      });
      const changed =
        change === 'sold out' || change === 'partially sold out' ||
          change === 'replace sold-out variant' || change === 'replace with another product'
          ? {
              ...source,
              variants: [
                {
                  ...source.variants[0],
                  inventory: [{ isAvailable: false, availableQuantity: 0 }],
                },
                ...source.variants.slice(1),
              ],
            }
          : change === 'unpublished'
            ? { ...source, status: 'draft' as const }
            : change === 'synchronized price changed'
              ? {
                  ...source,
                  variants: [
                    { ...source.variants[0], priceCents: 2500 },
                    source.variants[1],
                  ],
                }
              : null;
      if (changed) {
        await writer.upsertNormalizedProduct(
          tenantB,
          integration.id,
          normalizeExternalProduct(changed, scope),
        );
      }
      if (change === 'stale' || change.startsWith('remote')) {
        await prisma.commerceIntegrationResource.updateMany({
          where: {
            tenantId: tenantB,
            integrationId: integration.id,
            internalId: imported.productId,
          },
          data: { lastSyncedAt: new Date(0) },
        });
      }
      const lookup = jest.spyOn(app.get(MagentoAdapter), 'fetchProductById');
      lookup.mockImplementation(async (_context, _id, signal) => {
        if (change === 'source recovered') return source;
        if (change === 'remote timeout') {
          return new Promise<null>((resolve) =>
            signal?.addEventListener('abort', () => resolve(null), { once: true }),
          );
        }
        if (change === 'remote price changed') {
          return {
            ...source,
            variants: [
              { ...source.variants[0], priceCents: 2500 },
              source.variants[1],
            ],
          };
        }
        if (change === 'remote stock changed') {
          return {
            ...source,
            variants: [
              {
                ...source.variants[0],
                inventory: [{ isAvailable: false, availableQuantity: 0 }],
              },
              source.variants[1],
            ],
          };
        }
        if (change === 'remote quantity with local holds') {
          return {
            ...source,
            variants: [
              {
                ...source.variants[0],
                inventory: [{ isAvailable: true, availableQuantity: 5 }],
              },
              source.variants[1],
            ],
          };
        }
        if (change === 'remote variant removed') {
          return { ...source, variants: [source.variants[1]] };
        }
        return null;
      });
      try {
        await gateway.process(tenantB, conversation.id);
        expect(lookup).toHaveBeenCalledTimes(
          ['sold out', 'partially sold out', 'replace sold-out variant', 'replace with another product', 'quantity shortage', 'unpublished', 'fresh', 'source disconnected', 'synchronized price changed'].includes(change)
            ? 0
            : 1,
        );
      } finally {
        lookup.mockRestore();
      }
      const shouldOrder = change === 'fresh' || change === 'source recovered';
      expect(
        await prisma.order.count({
          where: { tenantId: tenantB, conversationId: conversation.id },
        }),
      ).toBe(shouldOrder ? 1 : 0);
      if (change === 'remote quantity with local holds') {
        const answer = async (text: string) => {
          await inbound(thread, text, undefined, phoneB);
          await gateway.process(tenantB, conversation.id);
        };
        const orderWhere = {
          tenantId: tenantB,
          conversationId: conversation.id,
        };
        expect(send).toHaveBeenLastCalledWith(
          expect.anything(),
          expect.anything(),
          expect.stringContaining('3 de 4 disponibles'),
        );
        expect(
          (
            await prisma.productVariant.findFirstOrThrow({
              where: { id: variant.id, product: { tenantId: tenantB } },
            })
          ).stockQty,
        ).toBe(6);
        await answer('Pásame el link');
        expect(await prisma.order.count({ where: orderWhere })).toBe(0);
        await answer('Acepto las cantidades');
        expect(await prisma.order.count({ where: orderWhere })).toBe(0);
        await prisma.commerceIntegrationResource.updateMany({
          where: {
            tenantId: tenantB,
            integrationId: integration.id,
            internalId: imported.productId,
          },
          data: { lastSyncedAt: new Date() },
        });
        const retry = jest
          .spyOn(app.get(MagentoAdapter), 'fetchProductById')
          .mockResolvedValue({
            ...source,
            variants: [
              {
                ...source.variants[0],
                inventory: [{ isAvailable: true, availableQuantity: 4 }],
              },
              source.variants[1],
            ],
          });
        try {
          await answer('Sí');
          expect(await prisma.order.count({ where: orderWhere })).toBe(0);
          expect(send).toHaveBeenLastCalledWith(
            expect.anything(),
            expect.anything(),
            expect.stringContaining('2 de 3 disponibles'),
          );
          await answer('Acepto las cantidades');
          await answer('Sí');
          expect(retry).toHaveBeenCalledTimes(2);
          const order = await prisma.order.findFirstOrThrow({
            where: orderWhere,
            include: { items: true },
          });
          expect(order.items).toEqual([
            expect.objectContaining({
              variantId: variant.id,
              quantity: 2,
              unitCents: 2000,
            }),
          ]);
        } finally {
          retry.mockRestore();
        }
        return;
      }
      if (change === 'remote price changed') {
        expect(send).toHaveBeenLastCalledWith(
          expect.anything(), expect.anything(),
          expect.stringContaining('¿Confirmas el pedido con estos precios?'),
        );
        const updated = await prisma.productVariant.findFirstOrThrow({
          where: { id: variant.id, product: { tenantId: tenantB } },
        });
        expect(updated.priceCents).toBe(2500);
        expect(updated.stockQty).toBe(variant.stockQty);
        await inbound(thread, 'Pásame el link', undefined, phoneB);
        await gateway.process(tenantB, conversation.id);
        expect(await prisma.order.count({
          where: { tenantId: tenantB, conversationId: conversation.id },
        })).toBe(0);
        const retry = jest.spyOn(app.get(MagentoAdapter), 'fetchProductById')
          .mockResolvedValue({
            ...source,
            variants: [
              { ...source.variants[0], priceCents: 2500 },
              source.variants[1],
            ],
          });
        try {
          await inbound(thread, 'Sí', undefined, phoneB);
          await gateway.process(tenantB, conversation.id);
          expect(retry).toHaveBeenCalledTimes(1);
        } finally {
          retry.mockRestore();
        }
        const order = await prisma.order.findFirstOrThrow({
          where: { tenantId: tenantB, conversationId: conversation.id },
          include: { items: true },
        });
        expect(order.items).toEqual([
          expect.objectContaining({ variantId: variant.id, unitCents: 2500 }),
        ]);
        return;
      }
      if (change === 'replace with another product') {
        const alternative = await prisma.product.create({
          data: {
            tenantId: tenantB,
            handle: 'replacement-simple',
            name: 'Libreta de reemplazo',
            basePriceCents: 3200,
            stockUnlimited: false,
            stockQty: 2,
            status: 'ACTIVE',
            channelListings: { create: { channel: 'WHATSAPP', isPublished: true } },
          },
        });
        const answer = async (text: string) => {
          await inbound(thread, text, undefined, phoneB);
          await gateway.process(tenantB, conversation.id);
        };
        await answer('Alternativas para 1');
        expect(send).toHaveBeenLastCalledWith(
          expect.anything(), expect.anything(),
          expect.stringContaining(alternative.name),
        );
        await answer('Cambia 1 por 1');
        expect(send).toHaveBeenLastCalledWith(
          expect.anything(), expect.anything(),
          expect.stringContaining('Subtotal de productos:'),
        );
        await answer('Pásame el link');
        expect(await prisma.order.count({
          where: { tenantId: tenantB, conversationId: conversation.id },
        })).toBe(0);
        await answer('Sí');
        const order = await prisma.order.findFirstOrThrow({
          where: { tenantId: tenantB, conversationId: conversation.id },
          include: { items: true },
        });
        expect(order.items).toHaveLength(2);
        expect(order.items).toEqual(expect.arrayContaining([
          expect.objectContaining({ productId: alternative.id, unitCents: 3200 }),
          expect.objectContaining({ variantId: remainingVariant?.id, quantity: 1 }),
        ]));
        return;
      }
      if (change === 'quantity shortage') {
        expect(send).toHaveBeenLastCalledWith(
          expect.anything(), expect.anything(),
          expect.stringContaining('2 de 4 disponibles'),
        );
        await writer.upsertNormalizedProduct(
          tenantB, integration.id, normalizeExternalProduct({
            ...source,
            variants: [
              { ...source.variants[0], inventory: [{ isAvailable: true, availableQuantity: 1 }] },
              source.variants[1],
            ],
          }, scope),
        );
        await inbound(thread, 'Acepto las cantidades', undefined, phoneB);
        await gateway.process(tenantB, conversation.id);
        expect(send).toHaveBeenLastCalledWith(
          expect.anything(), expect.anything(),
          expect.stringContaining('1 de 4 disponibles'),
        );
        await inbound(thread, 'Acepto las cantidades', undefined, phoneB);
        await gateway.process(tenantB, conversation.id);
        expect(await prisma.order.count({
          where: { tenantId: tenantB, conversationId: conversation.id },
        })).toBe(0);
        await inbound(thread, 'Sí', undefined, phoneB);
        await gateway.process(tenantB, conversation.id);
        const order = await prisma.order.findFirstOrThrow({
          where: { tenantId: tenantB, conversationId: conversation.id },
          include: { items: true },
        });
        expect(order.items).toEqual([
          expect.objectContaining({ variantId: variant.id, quantity: 1 }),
        ]);
        return;
      }
      if (change === 'replace sold-out variant') {
        expect(send).toHaveBeenCalledWith(
          expect.anything(),
          expect.anything(),
          expect.stringContaining('cambia 1 por 1'),
        );
        await inbound(thread, 'Cambia 1 por 1', undefined, phoneB);
        await gateway.process(tenantB, conversation.id);
        expect(send).toHaveBeenLastCalledWith(
          expect.anything(),
          expect.anything(),
          expect.stringContaining('¿Confirmas este carrito?'),
        );
        await inbound(thread, 'Pásame el link', undefined, phoneB);
        await gateway.process(tenantB, conversation.id);
        expect(await prisma.order.count({
          where: { tenantId: tenantB, conversationId: conversation.id },
        })).toBe(0);
        await inbound(thread, 'Sí', undefined, phoneB);
        await gateway.process(tenantB, conversation.id);
        const order = await prisma.order.findFirstOrThrow({
          where: { tenantId: tenantB, conversationId: conversation.id },
          include: { items: true },
        });
        const red = await prisma.productVariant.findFirstOrThrow({
          where: { productId: imported.productId, option1Value: 'Rojo' },
        });
        expect(order.items).toHaveLength(2);
        expect(order.items).toEqual(expect.arrayContaining([
          expect.objectContaining({ variantId: red.id, quantity: 1, unitCents: 3000 }),
          expect.objectContaining({ variantId: remainingVariant?.id, quantity: 1 }),
        ]));
        return;
      }
      if (remainingVariant) {
        expect(send).toHaveBeenCalledWith(
          expect.anything(),
          expect.anything(),
          expect.stringContaining('solo lo disponible'),
        );
        await inbound(thread, 'Pásame el link', undefined, phoneB);
        await gateway.process(tenantB, conversation.id);
        expect(await prisma.order.count({
          where: { tenantId: tenantB, conversationId: conversation.id },
        })).toBe(0);
        await inbound(thread, 'Solo lo disponible', undefined, phoneB);
        await gateway.process(tenantB, conversation.id);
        const order = await prisma.order.findFirstOrThrow({
          where: { tenantId: tenantB, conversationId: conversation.id },
          include: { items: true },
        });
        expect(order.items).toEqual([
          expect.objectContaining({ variantId: remainingVariant.id, quantity: 1 }),
        ]);
        return;
      }
      if (change === 'synchronized price changed') {
        expect(send).toHaveBeenCalledWith(
          expect.anything(),
          expect.anything(),
          expect.stringContaining('¿Confirmas el pedido con estos precios?'),
        );
        await inbound(thread, 'San Borja, Lima', undefined, phoneB);
        await gateway.process(tenantB, conversation.id);
        expect(await prisma.order.count({
          where: { tenantId: tenantB, conversationId: conversation.id },
        })).toBe(0);
        await inbound(thread, 'Sí', undefined, phoneB);
        await gateway.process(tenantB, conversation.id);
        const order = await prisma.order.findFirstOrThrow({
          where: { tenantId: tenantB, conversationId: conversation.id },
          include: { items: true },
        });
        expect(order.items).toEqual([
          expect.objectContaining({ variantId: variant.id, unitCents: 2500 }),
        ]);
        return;
      }
      if (shouldOrder) {
        const order = await prisma.order.findFirstOrThrow({
          where: { tenantId: tenantB, conversationId: conversation.id },
        });
        expect(order.draftHoldUntil?.getTime()).toBeGreaterThan(Date.now());
        expect(await prisma.productVariant.findUniqueOrThrow({
          where: { id: variant.id },
        })).toMatchObject({ stockQty: 2 });
        if (change === 'fresh') {
          // Competing orders and physical reservations use the same two units.
          const lines = [{ productId: imported.productId, variantId: variant.id, quantity: 2 }];
          await expect(prisma.$transaction((tx) => reserveStock(tx, tenantB, lines)))
            .rejects.toThrow('No quedan suficientes unidades');
          await prisma.order.update({
            where: { id: order.id, tenantId: tenantB },
            data: { draftHoldUntil: new Date(0) },
          });
          const green = await prisma.productVariant.findFirstOrThrow({
            where: { productId: imported.productId, option1Value: 'Verde' },
          });
          const competingLines = [
            { productId: imported.productId, variantId: green.id, quantity: 1 },
            ...lines,
          ];
          const competitors = await Promise.all(['51900000090', '51900000091'].map(async (buyer) => {
            await inbound(buyer, 'Lo quiero, pásame el link. Envío a San Borja, Lima', undefined, phoneB);
            const competing = await prisma.conversation.findFirstOrThrow({
              where: { tenantId: tenantB, channelId: channelB, externalThreadId: buyer },
            });
            await prisma.conversation.update({
              where: { id: competing.id, tenantId: tenantB },
              data: { salesState: { ...state, pendingLines: competingLines } },
            });
            return competing.id;
          }));
          const ordersService = app.get(OrdersService);
          const create = ordersService.create.bind(ordersService);
          let release!: () => void;
          const ready = new Promise<void>((resolve) => { release = resolve; });
          let attempts = 0;
          const barrier = jest.spyOn(ordersService, 'create').mockImplementation(async (...args) => {
            if (++attempts === 2) release();
            await Promise.race([ready, delay(10_000, undefined, { ref: false })]);
            return create(...args);
          });
          try {
            await Promise.all(competitors.map((id) => gateway.process(tenantB, id)));
          } finally {
            barrier.mockRestore();
          }
          expect(attempts).toBe(2);
          const competingOrders = await prisma.order.findMany({
            where: { tenantId: tenantB, conversationId: { in: competitors } },
            include: { items: true, payments: true },
          });
          expect(competingOrders).toHaveLength(1);
          expect(competingOrders[0].items).toHaveLength(2);
          expect(competingOrders[0].items).toEqual(expect.arrayContaining([
            expect.objectContaining({ productId: imported.productId, variantId: variant.id, quantity: 2 }),
            expect.objectContaining({ variantId: green.id, quantity: 1 }),
          ]));
          expect(competingOrders[0].draftHoldUntil?.getTime()).toBeGreaterThan(Date.now());
          const other = competingOrders[0];
          const initialPayment = await prisma.payment.findFirstOrThrow({
            where: { orderId: order.id, tenantId: tenantB, provider: 'mock' },
          });
          const activeHold = await prisma.order.create({
            data: {
              tenantId: tenantB,
              draftHoldUntil: new Date(Date.now() + 60_000),
              items: { create: { ...lines[0], quantity: 1, unitCents: 2000, totalCents: 2000, title: 'Retención vigente' } },
            },
          });
          await prisma.order.update({
            where: { id: other.id, tenantId: tenantB },
            data: { draftHoldUntil: new Date(0) },
          });
          const payments = app.get(PaymentsService);
          const otherPayment = other.payments[0];
          const approve = (id: string) => payments.simulateMockPayment(tenantB, id);
          await Promise.all([approve(initialPayment.id), approve(otherPayment.id), approve(otherPayment.id)]);
          const [settled, review] = await Promise.all([order.id, other.id].map((id) =>
            prisma.order.findUniqueOrThrow({
              where: { id, tenantId: tenantB },
              include: { payments: true, events: true },
            }),
          ));
          expect(settled).toMatchObject({ status: 'PAID', stockState: 'sold', paymentState: null });
          expect(review).toMatchObject({ status: 'PENDING_PAYMENT', stockState: 'none', paymentState: 'inventory_review' });
          expect(review.payments).toEqual([expect.objectContaining({ status: 'SUCCEEDED' })]);
          expect(review.events.map(({ status }) => status)).toEqual(['inventory_review']);
          expect(settled.events.filter(({ status }) => status === 'paid')).toHaveLength(1);
          expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } }))
            .toMatchObject({ stockQty: 1 });
          expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: green.id } }))
            .toMatchObject({ stockQty: 2 });
          await expect(ordersService.createPaymentLink(tenantB, other.id)).rejects.toThrow('Ya hay un pago en curso');
          const reviewedConversation = await prisma.conversation.findUniqueOrThrow({
            where: { id: other.conversationId!, tenantId: tenantB },
          });
          await inbound(reviewedConversation.externalThreadId!, 'Pásame el link para pagar', undefined, phoneB);
          await gateway.process(tenantB, reviewedConversation.id);
          expect(send.mock.calls.at(-1)?.[2]).toContain('No necesitas volver a pagar');
          await expect(ordersService.updateStatus(tenantB, other.id, { status: 'PAID' }))
            .rejects.toThrow('no tiene unidades suficientes');
          await prisma.order.update({
            where: { id: activeHold.id, tenantId: tenantB },
            data: { draftHoldUntil: new Date(0) },
          });
          await prisma.productVariant.update({
            where: { id: variant.id, product: { tenantId: tenantB } },
            data: { stockQty: { increment: 1 } },
          });
          expect(await ordersService.updateStatus(tenantB, other.id, { status: 'PAID' }))
            .toMatchObject({ status: 'PAID', stockState: 'sold', paymentState: null });
          expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: variant.id } }))
            .toMatchObject({ stockQty: 0 });
          expect(await prisma.productVariant.findUniqueOrThrow({ where: { id: green.id } }))
            .toMatchObject({ stockQty: 1 });
        }
        return;
      }
      expect(send).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.stringContaining(
          change === 'sold out' || change === 'unpublished'
            ? 'Tu selección ya no está disponible'
            : 'no puedo confirmar el precio y la disponibilidad',
        ),
      );
    },
    10_000,
  );

  it('does not execute a turn before the configured quiet window', async () => {
    await inbound('debounce', 'Hola');
    const conversation = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantA, externalThreadId: 'debounce' },
    });
    config.set('SALES_DEBOUNCE_MS', 10000);
    await gateway.process(tenantA, conversation.id);
    expect(send).not.toHaveBeenCalled();
    config.set('SALES_DEBOUNCE_MS', 0);
    await gateway.process(tenantA, conversation.id);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it('tenant/channel message namespaces allow the same wamid without cross-tenant dedup', async () => {
    const id = `${run}-shared`;
    await inbound('shared', 'Hola', id);
    await inbound('shared', 'Hola', id, phoneB);
    expect(
      await prisma.message.count({
        where: { externalId: id, direction: 'INBOUND' },
      }),
    ).toBe(2);
    await expect(
      app
        .get(SalesEngineOpsService)
        .diagnose(
          tenantB,
          (
            await prisma.conversation.findFirstOrThrow({
              where: { tenantId: tenantA, externalThreadId: 'shared' },
            })
          ).id,
        ),
    ).rejects.toThrow('Conversación no encontrada');
  });
  it('PostgreSQL fences concurrent owners even after a Redis lease expires', async () => {
    const locks = app.get(SalesConversationLock);
    let enter!: () => void, release!: () => void;
    const entered = new Promise<void>((r) => {
      enter = r;
    });
    const finish = new Promise<void>((r) => {
      release = r;
    });
    const first = locks.run(tenantA, 'fence', async () => {
      enter();
      await finish;
      return 'first';
    });
    await entered;
    await redis.del(`wa:lock:${tenantA}:fence`);
    expect(
      await locks.run(tenantA, 'fence', async () => 'second'),
    ).toBeUndefined();
    release();
    expect(await first).toBe('first');
    expect(await redis.get(`wa:lock:${tenantA}:fence`)).toBeNull();
  });
  it('Redis ownership-safe release cannot delete a replacement lease', async () => {
    const locks = app.get(SalesConversationLock);
    await locks.run(tenantA, 'replacement', async () => {
      await redis.set(`wa:lock:${tenantA}:replacement`, 'other', 'EX', 30);
    });
    expect(await redis.get(`wa:lock:${tenantA}:replacement`)).toBe('other');
    await redis.del(`wa:lock:${tenantA}:replacement`);
  });
  // Draft edits introduce their own products and must not change the search fixtures.
  const draftInbound = (thread: string, text: string) => inbound(thread, text, undefined, draftPhone);
  it('confirms draft quantity, additions, replacements, removal and delivery without a duplicate write', async () => {
    const thread = '51900000060';
    await draftInbound(thread, 'Cambia la cantidad a 3');
    const conversation = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: draftTenant, channelId: draftChannel, externalThreadId: thread },
    });
    await prisma.storefront.upsert({
      where: { tenantId: draftTenant },
      create: { tenantId: draftTenant, displayName: 'Draft fixture', pickupEnabled: true, pickupAddress: 'Local central' },
      update: { pickupEnabled: true, pickupAddress: 'Local central' },
    });
    const product = await prisma.product.create({
      data: {
        tenantId: draftTenant, handle: 'draft-edit-fixture', name: 'Cuaderno',
        basePriceCents: 2500, stockUnlimited: false, stockQty: 5, status: 'ACTIVE',
        channelListings: { create: { channel: 'WHATSAPP', isPublished: true } },
      },
    });
    const order = await prisma.order.create({
      data: {
        tenantId: draftTenant, conversationId: conversation.id, channel: 'WHATSAPP',
        subtotalCents: 2500, totalCents: 2500, delivery: { mode: 'PICKUP' },
        items: { create: { productId: product.id, title: product.name, quantity: 1, unitCents: 2500, totalCents: 2500 } },
      },
      include: { items: true },
    });
    await prisma.conversation.update({
      where: { id: conversation.id, tenantId: draftTenant },
      data: { salesState: { ...initialSalesState(), orderId: order.id } },
    });
    await gateway.process(draftTenant, conversation.id);
    expect(await prisma.order.findUnique({ where: { id: order.id }, include: { items: true } })).toEqual(order);
    const proposal = await prisma.message.findFirstOrThrow({
      where: { conversationId: conversation.id, authorType: 'SALES_AGENT' },
    });
    expect(proposal.body).toContain('3 × Cuaderno');
    expect(proposal.body).toContain('S/ 75.00');
    const confirmation = /Confirmo cambio [a-f0-9]{8}/.exec(proposal.body)?.[0];
    expect(confirmation).toBeDefined();
    expect((await prisma.conversation.findFirstOrThrow({
      where: { tenantId: draftTenant, id: conversation.id },
    })).salesState).toMatchObject({ draftEditProposal: { offer: { orderId: order.id } } });
    await draftInbound(thread, confirmation!);
    await gateway.process(draftTenant, conversation.id);
    expect(send.mock.calls.at(-1)?.[2]).toContain('Actualicé tu pedido');
    await draftInbound(thread, confirmation!);
    await gateway.process(draftTenant, conversation.id);
    expect(await prisma.order.findUnique({ where: { id: order.id }, include: { items: true, payments: true } }))
      .toMatchObject({ status: 'DRAFT', totalCents: 7500, stockState: 'none', payments: [],
        items: [{ id: order.items[0].id, quantity: 3, unitCents: 2500, totalCents: 7500 }],
      });
    expect(await prisma.message.count({
      where: { conversationId: conversation.id, authorType: 'SYSTEM',
        metadata: { path: ['kind'], equals: 'order_draft_updated' },
      },
    })).toBe(1);

    const [ruler, pencil] = await Promise.all([
      prisma.product.create({ data: {
        tenantId: draftTenant, handle: 'draft-edit-ruler', name: 'Regla de prueba',
        basePriceCents: 800, status: 'ACTIVE',
        channelListings: { create: { channel: 'WHATSAPP', isPublished: true } },
      } }),
      prisma.product.create({ data: {
        tenantId: draftTenant, handle: 'draft-edit-pencil', name: 'Lápiz de prueba',
        basePriceCents: 500, status: 'ACTIVE',
        channelListings: { create: { channel: 'WHATSAPP', isPublished: true } },
      } }),
    ]);
    await prisma.storefront.update({
      where: { tenantId: draftTenant },
      data: { deliveryEnabled: true, shippingOriginUbigeo: '150122', freeShippingFromCents: null,
        carrierRates: { olva: [900, 900, 900, 900, 900] },
      },
    });
    const confirmEdit = async (request: string, expectedText: string) => {
      send.mockClear();
      await draftInbound(thread, request);
      await gateway.process(draftTenant, conversation.id);
      const text = send.mock.calls.at(-1)?.[2] ?? '';
      expect(text).toContain(expectedText);
      const code = /Confirmo cambio [a-f0-9]{8}/.exec(text)?.[0];
      expect(code).toBeDefined();
      await draftInbound(thread, code!);
      await gateway.process(draftTenant, conversation.id);
    };
    await confirmEdit('Agrega 2 de Regla de prueba', '2 × Regla de prueba');
    const lineNumber = async (productId: string) =>
      (await prisma.orderItem.findMany({ where: { orderId: order.id }, orderBy: { id: 'asc' } }))
        .findIndex((item) => item.productId === productId) + 1;
    await confirmEdit(`Reemplaza la línea ${await lineNumber(ruler.id)} por Lápiz de prueba`, '2 × Lápiz de prueba');
    await confirmEdit('Cambia la entrega a San Borja, Lima | Av. de prueba 42', 'Av. de prueba 42');
    await confirmEdit(`Quita la línea ${await lineNumber(product.id)}`, 'S/ 19.00');

    expect(await prisma.order.findUnique({ where: { id: order.id }, include: { items: true, payments: true } }))
      .toMatchObject({
        status: 'DRAFT', stockState: 'none', totalCents: 1900, shippingCents: 900, payments: [],
        delivery: { district: 'San Borja', address: 'Av. de prueba 42' },
        items: [{ productId: pencil.id, quantity: 2, unitCents: 500 }],
      });
  });

  it.each(['price', 'stock'] as const)('revalidates synchronized draft %s at the origin before applying an edit', async (change) => {
    const thread = change === 'price' ? '51900000061' : '51900000062';
    const integration = await prisma.commerceIntegration.create({
      data: {
        tenantId: draftTenant, platform: 'MAGENTO', name: `Draft ${change} fixture`,
        status: 'CONNECTED', authenticationType: 'API_KEY',
        encryptedCredentials: app.get(CommerceCredentialsService).seal({ accessToken: 'synthetic-fixture' }),
      },
    });
    const source = {
      id: `draft-${change}-fixture`, title: `Libreta de prueba ${change}`, priceCents: 1000,
      inventory: [{ availableQuantity: 5, isAvailable: true }],
    };
    const imported = await app.get(CatalogSyncWriterService).upsertNormalizedProduct(
      draftTenant, integration.id, normalizeExternalProduct(source, {
        tenantId: draftTenant, integrationId: integration.id, platform: 'magento',
      }),
    );
    await prisma.storefront.upsert({
      where: { tenantId: draftTenant },
      create: { tenantId: draftTenant, displayName: 'Draft fixture', pickupEnabled: true, pickupAddress: 'Local central' },
      update: { pickupEnabled: true, pickupAddress: 'Local central' },
    });
    await draftInbound(thread, 'Cambia la cantidad a 2');
    const conversation = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: draftTenant, channelId: draftChannel, externalThreadId: thread },
    });
    const order = await prisma.order.create({
      data: {
        tenantId: draftTenant, conversationId: conversation.id, channel: 'WHATSAPP',
        subtotalCents: 1000, totalCents: 1000, delivery: { mode: 'PICKUP' },
        items: { create: { productId: imported.productId, title: source.title,
          quantity: 1, unitCents: 1000, totalCents: 1000 } },
      },
    });
    await prisma.conversation.update({
      where: { id: conversation.id, tenantId: draftTenant },
      data: { salesState: { ...initialSalesState(), orderId: order.id } },
    });
    const lookup = jest.spyOn(app.get(MagentoAdapter), 'fetchProductById').mockResolvedValue(source);
    const process = async () => {
      await gateway.process(draftTenant, conversation.id);
      const text = send.mock.calls.at(-1)?.[2] ?? '';
      return /Confirmo cambio [a-f0-9]{8}/.exec(text)?.[0];
    };
    try {
      const original = await process();
      expect(original).toBeDefined();
      lookup.mockResolvedValue(change === 'price'
        ? { ...source, priceCents: 1200 }
        : { ...source, inventory: [{ availableQuantity: 1, isAvailable: true }] });
      await draftInbound(thread, original!);
      const revised = await process();
      const where = { id: order.id, tenantId: draftTenant, conversationId: conversation.id };
      expect(await prisma.order.findFirstOrThrow({ where })).toEqual(order);
      if (change === 'stock') {
        expect(revised).toBeUndefined();
        expect(send.mock.calls.at(-1)?.[2]).toContain('El equipo revisará el cambio');
        expect(await prisma.conversation.findFirstOrThrow({
          where: { id: conversation.id, tenantId: draftTenant },
        })).toMatchObject({ markedUnattended: true, agentEnabled: false });
        expect(await prisma.order.findFirstOrThrow({ where, include: { items: true, payments: true } }))
          .toMatchObject({ items: [{ quantity: 1 }], payments: [] });
        expect(lookup).toHaveBeenCalledTimes(2);
        return;
      }
      expect(send.mock.calls.at(-1)?.[2]).toContain('El precio cambió');
      expect(revised).toBeDefined();
      expect(revised).not.toBe(original);
      expect(send.mock.calls.at(-1)?.[2]).toContain('S/ 24.00');
      await draftInbound(thread, revised!);
      await process();
      expect(await prisma.order.findFirstOrThrow({ where, include: { items: true, payments: true } }))
        .toMatchObject({ totalCents: 2400, payments: [], items: [{ quantity: 2, unitCents: 1200 }] });
      // Initial quote, stale confirmation, revised quote and final confirmation.
      expect(lookup).toHaveBeenCalledTimes(4);
    } finally {
      lookup.mockRestore();
    }
  });

  it.each(['website', 'concurrent'] as const)('revalidates Magento MSI draft stock (%s)', async (scenario) => {
    const origin = 'https://93.184.216.34';
    const sku = 'msi-notebook';
    const title = 'Cuaderno MSI';
    const children = [
      { id: 2, sku: 'msi-blue', name: 'Azul', status: 1, price: 15.5,
        extension_attributes: { stock_item: { qty: 90, is_in_stock: true } } },
      { id: 3, sku: 'msi-red', name: 'Rojo', status: 1, price: 21,
        extension_attributes: { stock_item: { qty: 90, is_in_stock: true } } },
    ];
    const blueReservations = { base: scenario === 'concurrent' ? 9 : 3, outlet: 2 };
    const channels = {
      default: `sales-phone-${run}-msi-default`,
      outlet: `sales-phone-${run}-msi-outlet`,
    };
    const reads: string[] = [];
    const rest = jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      if (url.origin !== origin) return nativeFetch(input, init);
      reads.push(url.pathname);
      if (url.pathname === '/rest/V1/store/websites') {
        return Response.json([{ id: 1, code: 'base' }, { id: 2, code: 'outlet' }]);
      }
      const match = /^\/rest\/(default|outlet)\/V1(\/.*)$/.exec(url.pathname);
      if (!match) throw new Error('Unexpected Magento request');
      const [, store, path] = match;
      const website = store === 'default' ? 'base' : 'outlet';
      const stock = website === 'base' ? 3 : 4;
      if (path === '/store/storeConfigs') {
        return Response.json([{ code: store, website_id: website === 'base' ? 1 : 2 }]);
      }
      if (path === `/inventory/stock-resolver/website/${website}`) return Response.json({ stock_id: stock });
      if (path === `/products/${sku}`) return Response.json({ id: 1, sku, name: title, status: 1, type_id: 'configurable' });
      if (path === `/configurable-products/${sku}/children`) return Response.json(children);
      if (path === `/inventory/get-product-salable-quantity/msi-blue/${stock}`) {
        return Response.json((website === 'base' ? 12 : 5) - blueReservations[website]);
      }
      if (path === `/inventory/get-product-salable-quantity/msi-red/${stock}`) return Response.json(website === 'base' ? 7 : 3);
      throw new Error('Unexpected Magento inventory endpoint');
    });
    let fixtureTenantId: string | undefined;
    try {
      const tenant = await prisma.tenant.create({
        data: {
          slug: `sales-${run}-msi`, name: 'MSI fixture',
          channels: {
            create: Object.entries(channels).map(([displayName, externalId]) => ({
              type: 'WHATSAPP', externalId, displayName, healthStatus: 'CONNECTED',
            })),
          },
          storefront: { create: { displayName: 'MSI fixture', pickupEnabled: true, pickupAddress: 'Local central' } },
        },
        include: { channels: true },
      });
      fixtureTenantId = tenant.id;
      const prepare = async (storeCode: keyof typeof channels) => {
        const tenantId = tenant.id;
        const phone = channels[storeCode];
        const channel = tenant.channels.find(({ externalId }) => externalId === phone)!;
        const credentials = { accessToken: 'synthetic-fixture', storeCode };
        const integration = await prisma.commerceIntegration.create({
          data: {
            tenantId, platform: 'MAGENTO', name: `MSI ${storeCode}`, baseUrl: origin,
            status: 'CONNECTED', authenticationType: 'API_KEY',
            encryptedCredentials: app.get(CommerceCredentialsService).seal(credentials),
          },
        });
        const adapter = app.get(MagentoAdapter);
        const context = { tenantId, integrationId: integration.id, baseUrl: origin, credentials, configuration: {} };
        const external = await adapter.fetchProductById(context, sku);
        expect(external?.variants?.map(({ inventory }) => inventory?.[0]?.availableQuantity))
          .toEqual(storeCode === 'default' ? [12 - blueReservations.base, 7] : [3, 3]);
        const writer = app.get(CatalogSyncWriterService);
        const normalized = adapter.normalizeProduct(external!, context);
        const imported = await writer.upsertNormalizedProduct(tenantId, integration.id, normalized);
        expect(imported.operation).toBe('created');
        const productWhere = { id: imported.productId, tenantId };
        const { handle } = await prisma.product.findUniqueOrThrow({ where: productWhere });
        expect(await writer.upsertNormalizedProduct(tenantId, integration.id, normalized))
          .toMatchObject({ operation: 'unchanged', productId: imported.productId });
        expect(await prisma.product.findUniqueOrThrow({ where: productWhere })).toMatchObject({ handle });
        const blue = await prisma.productVariant.findFirstOrThrow({
          where: { productId: imported.productId, combinationKey: 'SKU=msi-blue' },
        });
        if (storeCode === 'outlet') {
          await prisma.$transaction([
            prisma.productVariant.update({ where: { id: blue.id }, data: { stockQty: { decrement: 1 } } }),
            prisma.order.create({ data: { tenantId, stockState: 'held', items: { create: {
              productId: imported.productId, variantId: blue.id, title: `${title} (msi-blue)`,
              quantity: 1, unitCents: 1550, totalCents: 1550,
            } } } }),
          ]);
        }
        return { tenantId, phone, channel, blue, handle, imported };
      };
      const propose = async (store: Awaited<ReturnType<typeof prepare>>, thread: string) => {
        const { tenantId, phone, channel, blue, handle, imported } = store;
        await inbound(thread, 'Cambia la cantidad a 2', undefined, phone);
        const conversation = await prisma.conversation.findFirstOrThrow({
          where: { tenantId, channelId: channel.id, externalThreadId: thread },
        });
        const order = await prisma.order.create({
          data: {
            tenantId, conversationId: conversation.id, channel: 'WHATSAPP',
            subtotalCents: 1550, totalCents: 1550, delivery: { mode: 'PICKUP' },
            items: { create: { productId: imported.productId, variantId: blue.id, title: `${title} (msi-blue)`,
              quantity: 1, unitCents: 1550, totalCents: 1550 } },
          },
        });
        await prisma.conversation.update({
          where: { id: conversation.id, tenantId },
          data: { salesState: { ...initialSalesState(), orderId: order.id } },
        });
        await gateway.process(tenantId, conversation.id);
        const proposal = send.mock.calls.at(-1)?.[2] ?? '';
        expect(proposal).toContain('2 × Cuaderno MSI (msi-blue)');
        expect(proposal).toContain('S/ 31.00');
        const code = /Confirmo cambio [a-f0-9]{8}/.exec(proposal)?.[0];
        expect(code).toBeDefined();
        return { tenantId, phone, thread, conversation, order, blue, handle, code: code! };
      };
      const main = await prepare('default');
      const base = await propose(main, '51900000063');
      if (scenario === 'concurrent') {
        const other = await propose(main, '51900000065');
        const drafts = [base, other];
        for (const draft of drafts) await inbound(draft.thread, draft.code, undefined, draft.phone);

        // Both turns must finish their origin checks before either can commit.
        const sync = app.get(CommerceSyncService);
        const verify = sync.verifyDraftSelection.bind(sync);
        let release!: () => void;
        const ready = new Promise<void>(resolve => { release = resolve; });
        let completed = 0;
        const barrier = jest.spyOn(sync, 'verifyDraftSelection').mockImplementation(async (...args) => {
          const evidence = await verify(...args);
          if (++completed === 2) release();
          await Promise.race([ready, delay(10_000, undefined, { ref: false })]);
          return evidence;
        });
        try {
          await Promise.all(drafts.map(({ conversation }) => gateway.process(tenant.id, conversation.id)));
        } finally {
          barrier.mockRestore();
        }
        expect(completed).toBe(2);
        const orders = await prisma.order.findMany({
          where: { tenantId: tenant.id, id: { in: drafts.map(({ order }) => order.id) } },
          include: { items: true, payments: true }, orderBy: { totalCents: 'asc' },
        });
        expect(orders.map(({ totalCents }) => totalCents)).toEqual([1550, 3100]);
        expect(orders.map(({ items }) => items[0].quantity)).toEqual([1, 2]);
        expect(orders.every(({ payments, items }) => !payments.length && items[0].variantId === base.blue.id)).toBe(true);
        expect(await prisma.conversation.count({ where: { tenantId: tenant.id, markedUnattended: true } })).toBe(1);
        const [rejected, winner] = orders;
        expect(rejected.draftHoldUntil).toBeNull();
        expect(winner.draftHoldUntil!.getTime()).toBeGreaterThan(Date.now());
        const webLines = [{ productId: base.blue.productId, variantId: base.blue.id, quantity: 2 }];
        const reserveWebStock = () => prisma.$transaction((tx) => reserveStock(tx, tenant.id, webLines));
        await expect(reserveWebStock()).rejects.toThrow('No quedan suficientes unidades');
        const tools = app.get(SalesAgentToolsService);
        const quote = (order: typeof winner, quantity: number) => tools.quoteChatDraftEdit(
          { tenantId: tenant.id, conversationId: order.conversationId!, orderId: order.id },
          { kind: 'quantity', line: 1, quantity },
        );
        // The winner may resize its own hold. A different draft must wait for expiry.
        expect(await quote(winner, 3)).toMatchObject({ totalCents: 4650 });
        await prisma.conversation.update({
          where: { id: rejected.conversationId!, tenantId: tenant.id },
          data: { agentEnabled: true, markedUnattended: false, status: 'OPEN' },
        });
        expect(await quote(rejected, 2)).toBeNull();
        await prisma.order.update({
          where: { id: winner.id, tenantId: tenant.id }, data: { draftHoldUntil: new Date(0) },
        });
        expect(await quote(rejected, 2)).toMatchObject({ totalCents: 3100 });
        await reserveWebStock();
        expect(await prisma.productVariant.findUniqueOrThrow({
          where: { id: base.blue.id },
        })).toMatchObject({ stockQty: 1 });
        return;
      }
      const outlet = await propose(await prepare('outlet'), '51900000064');
      expect(base.blue.productId).not.toBe(outlet.blue.productId);
      expect(base.handle).toBe('magento-msi-notebook-cuaderno-msi');
      expect(outlet.handle).toMatch(new RegExp(`^${base.handle}-[a-f0-9]{24}$`));
      expect(await prisma.product.count({ where: { tenantId: tenant.id, sku } })).toBe(2);
      // MSI still reports two salable units. The separate local hold leaves only one.
      blueReservations.outlet += 1;
      for (const draft of [outlet, base]) {
        await inbound(draft.thread, draft.code, undefined, draft.phone);
        await gateway.process(draft.tenantId, draft.conversation.id);
        const committed = draft === base;
        expect(send.mock.calls.at(-1)?.[2]).toContain(committed ? 'Actualicé tu pedido' : 'El equipo revisará el cambio');
        expect(await prisma.order.findFirstOrThrow({
          where: { id: draft.order.id, tenantId: draft.tenantId }, include: { items: true, payments: true },
        })).toMatchObject({
          totalCents: committed ? 3100 : 1550, payments: [],
          items: [{ variantId: draft.blue.id, quantity: committed ? 2 : 1, unitCents: 1550 }],
        });
        expect(await prisma.conversation.findFirstOrThrow({
          where: { id: draft.conversation.id, tenantId: draft.tenantId },
        })).toMatchObject({ markedUnattended: !committed, agentEnabled: committed });
      }
      for (const [store, stock] of [['default', 3], ['outlet', 4]]) {
        for (const variant of ['msi-blue', 'msi-red']) {
          expect(reads.filter((path) => path === `/rest/${store}/V1/inventory/get-product-salable-quantity/${variant}/${stock}`))
            .toHaveLength(3);
        }
      }
      expect(reads.some((path) => path.includes('/stockItems/'))).toBe(false);
    } finally {
      rest.mockRestore();
      if (fixtureTenantId) await prisma.tenant.delete({ where: { id: fixtureTenantId } });
    }
  });

  it.each(['stale', 'updated', 'partial', 'balance', 'balance-retry', 'automatic'] as const)('refunds a captured expired Ago order exactly once after a lost response (%s provider snapshot)', async (snapshot) => {
    const suffix = { stale: '120', updated: '121', partial: '122', balance: '123', 'balance-retry': '124', automatic: '125' }[snapshot];
    const balanceScenario = snapshot === 'balance' || snapshot === 'balance-retry';
    const thread = `51900000${suffix}`;
    const providerId = `700000${suffix}`;
    await inbound(thread, '¿Cuál es el estado de mi pedido?');
    const conversation = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantA, channelId: channelA, externalThreadId: thread },
    });
    const product = await prisma.product.create({
      data: {
        tenantId: tenantA, name: 'Producto sin reposición', handle: `refund-${snapshot}-${run}`,
        status: 'ACTIVE', stockQty: 0, stockUnlimited: false, basePriceCents: 2000,
      },
    });
    const order = await prisma.order.create({
      data: {
        tenantId: tenantA, conversationId: conversation.id, channel: 'WHATSAPP',
        status: 'PENDING_PAYMENT', draftHoldUntil: new Date(0),
        totalCents: 2000, subtotalCents: 2000,
        items: { create: { productId: product.id, title: product.name, quantity: 1, unitCents: 2000, totalCents: 2000 } },
      },
    });
    const payment = await prisma.payment.create({
      data: {
        tenantId: tenantA, orderId: order.id, flow: 'COMMERCE_CHECKOUT', provider: 'mercadopago',
        amountCents: 2000, currency: 'PEN', idempotencyKey: `${run}-refund-${snapshot}`,
      },
    });
    await prisma.conversation.update({
      where: { id: conversation.id, tenantId: tenantA },
      data: { salesState: { ...initialSalesState(), stage: 'PAYMENT_PENDING', orderId: order.id } },
    });
    const actor = await prisma.user.create({
      data: {
        email: `refund-${snapshot}-${run}@example.test`, passwordHash: 'fixture',
        memberships: { create: [{ tenantId: tenantA, role: 'AGENT' }, { tenantId: tenantB, role: 'ADMIN' }] },
      },
    });
    const token = (tenantId: string) => new JwtService().sign(
      { sub: actor.id, tenantId, membershipRole: 'ADMIN' },
      { secret: config.getOrThrow<string>('JWT_ACCESS_SECRET') },
    );
    const refund = (tenantId = tenantA, reconcile = false) => app.inject({
      method: 'POST', url: `/orders/${order.id}/inventory-refund${reconcile ? '/reconcile' : ''}`,
      headers: { authorization: `Bearer ${token(tenantId)}` },
    });
    const remaining = (expectedRefundedCents: number, tenantId = tenantA) => app.inject({
      method: 'POST', url: `/orders/${order.id}/inventory-refund/remaining`,
      headers: { authorization: `Bearer ${token(tenantId)}` },
      payload: { expectedRefundedCents },
    });
    const credentials = { accessToken: 'synthetic-refund-key', webhookSecret, publicKey: 'fixture', liveMode: false };
    const notify = (requestId: string, signed = true) => {
      const ts = String(Date.now());
      const signature = createHmac('sha256', credentials.webhookSecret)
        .update(`id:${providerId};request-id:${requestId};ts:${ts};`).digest('hex');
      return app.inject({
        method: 'POST', url: `/webhooks/mercadopago/${tenantA}`,
        payload: { type: 'payment', data: { id: providerId } },
        headers: {
          'x-request-id': requestId,
          'x-signature': `ts=${ts},v1=${signed ? signature : '0'.repeat(64)}`,
        },
      });
    };
    const account = jest.spyOn(app.get(MerchantAccountsService), 'credentials').mockResolvedValue(credentials);
    const providerKeys: string[] = [];
    const issuedRefunds = new Map<string, number>();
    let reportedAmount = 20;
    let cumulative = 0;
    let paymentReads = 0;
    let providerUnavailable = false;
    const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (input, init) => {
      const url = new URL(String(input));
      if (url.origin !== 'https://api.mercadopago.com') return nativeFetch(input, init);
      expect(init?.headers).toMatchObject({ Authorization: 'Bearer synthetic-refund-key' });
      if (url.pathname === `/v1/payments/${providerId}`) {
        paymentReads++;
        if (providerUnavailable) return new Response(null, { status: 503 });
        const amount = snapshot === 'updated' && issuedRefunds.size > 0 ? 20 : cumulative;
        return Response.json({
          id: Number(providerId), external_reference: payment.id, currency_id: 'PEN',
          transaction_amount: reportedAmount, transaction_amount_refunded: amount,
          status: amount === 20 ? 'refunded' : 'approved',
          status_detail: amount > 0 && amount < 20 ? 'partially_refunded' : undefined,
        });
      }
      expect(url.pathname).toBe(`/v1/payments/${providerId}/refunds`);
      expect(init?.method).toBe('POST');
      const balance = init?.body !== '{}';
      if (balance) {
        expect(balanceScenario).toBe(true);
        expect(init?.body).toBe('{"amount":14.75}');
      }
      const idempotencyKey = new Headers(init?.headers).get('X-Idempotency-Key')!;
      expect(idempotencyKey).toMatch(/^[0-9a-f]{64}$/);
      providerKeys.push(idempotencyKey);
      if (!issuedRefunds.has(idempotencyKey)) {
        issuedRefunds.set(idempotencyKey, balance ? 42002 : 42001);
        if (!balance || snapshot === 'balance-retry') {
          throw new Error('Simulated lost refund response after acceptance');
        }
      }
      return Response.json({
        id: issuedRefunds.get(idempotencyKey), payment_id: Number(providerId), amount: balance ? 14.75 : 20, status: 'approved',
      });
    });
    try {
      expect((await notify(`${run}-${snapshot}-capture`, false)).statusCode).toBe(401);
      expect((await notify(`${run}-${snapshot}-capture`)).statusCode).toBe(200);
      expect((await refund()).statusCode).toBe(403);
      expect((await refund(tenantB)).statusCode).toBe(404);
      expect((await refund(tenantA, true)).statusCode).toBe(403);
      expect((await refund(tenantB, true)).statusCode).toBe(404);
      expect((await remaining(525)).statusCode).toBe(403);
      expect((await remaining(525, tenantB)).statusCode).toBe(404);
      expect(providerKeys).toHaveLength(0);
      await prisma.membership.update({
        where: { tenantId_userId: { tenantId: tenantA, userId: actor.id } }, data: { role: 'ADMIN' },
      });
      reportedAmount = 19;
      expect((await refund()).json()).toMatchObject({ paymentState: 'inventory_refund_pending' });
      expect((await refund(tenantA, true)).statusCode).toBe(400);
      expect(providerKeys).toHaveLength(0);
      reportedAmount = 20;
      const pending = await refund();
      expect(pending.statusCode).toBe(201);
      expect(pending.json()).toMatchObject({ status: 'PENDING_PAYMENT', paymentState: 'inventory_refund_pending' });
      await expect(app.get(OrdersService).updateStatus(tenantA, order.id, { status: 'PAID' }))
        .rejects.toThrow('Resuelve el cobro en revisión');
      await expect(app.get(OrdersService).createPaymentLink(tenantA, order.id))
        .rejects.toThrow('Ya hay un pago en curso');

      if (snapshot === 'automatic') {
        const worker = app.get(InventoryRefundReconciliationWorker);
        const replica = new InventoryRefundReconciliationWorker(config, prisma, app.get(PaymentsService));
        const makeDue = () => prisma.order.update({
          where: { id: order.id, tenantId: tenantA },
          data: { refundCheckAt: new Date(0) },
        });
        const readsBeforeDue = paymentReads;
        await worker.reconcile();
        expect(paymentReads).toBe(readsBeforeDue);
        await makeDue();
        providerUnavailable = true;
        const readsBeforeFailure = paymentReads;
        await Promise.all([worker.reconcile(), replica.reconcile()]);
        expect(paymentReads).toBe(readsBeforeFailure + 1);
        await worker.reconcile();
        expect(paymentReads).toBe(readsBeforeFailure + 1);
        providerUnavailable = false;
        cumulative = 5.25;
        await makeDue();
        await worker.reconcile();
        expect(await app.get(OrdersService).getById(tenantA, order.id))
          .toMatchObject({ paymentState: 'inventory_refund_pending', refundedCents: 525 });
        cumulative = 20;
        await makeDue();
        const readsBeforeCompletion = paymentReads;
        await Promise.all([worker.reconcile(), replica.reconcile()]);
        expect(paymentReads).toBe(readsBeforeCompletion + 1);
        expect(await app.get(OrdersService).getById(tenantA, order.id))
          .toMatchObject({ status: 'CANCELLED', paymentState: 'refunded', refundedCents: 2000, refundCheckAt: null });
        await worker.reconcile();
        expect(paymentReads).toBe(readsBeforeCompletion + 1);
        expect((await notify(`${run}-late-refund`)).statusCode).toBe(200);
        expect(providerKeys).toHaveLength(1);
      }
      if (balanceScenario) {
        cumulative = 5.25;
        expect((await refund(tenantA, true)).json()).toMatchObject({ refundedCents: 525 });
        expect((await remaining(300)).statusCode).toBe(409);
        cumulative = 3;
        expect((await remaining(525)).json()).toMatchObject({ refundedCents: 525 });
        expect(providerKeys).toHaveLength(1);
        cumulative = 5.25;
        if (snapshot === 'balance-retry') {
          expect((await remaining(525)).json()).toMatchObject({
            paymentState: 'inventory_refund_pending', refundedCents: 525,
          });
        }
        const confirmations = await Promise.all([remaining(525), remaining(525)]);
        expect(confirmations.map(({ statusCode }) => statusCode)).toEqual([201, 201]);
        expect((await remaining(525)).json()).toMatchObject({ paymentState: 'refunded', refundedCents: 2000 });
        expect(new Set(providerKeys.slice(1)).size).toBe(1);
        expect(providerKeys[1]).not.toBe(providerKeys[0]);
        const count = providerKeys.length;
        expect((await remaining(525)).json()).toMatchObject({ status: 'CANCELLED' });
        expect(providerKeys).toHaveLength(count);
      }
      if (snapshot === 'partial') {
        const reconcile = () => refund(tenantA, true);
        expect((await reconcile()).json()).toMatchObject({ paymentState: 'inventory_refund_pending', refundedCents: 0 });
        cumulative = 5.25;
        const observations = await Promise.all([reconcile(), reconcile(), notify(`${run}-partial-1`)]);
        expect(observations.map(({ statusCode }) => statusCode)).toEqual([201, 201, 200]);
        expect(observations[0].json()).toMatchObject({ refundedCents: 525, status: 'PENDING_PAYMENT' });
        cumulative = 3;
        expect((await refund()).json()).toMatchObject({ refundedCents: 525 });
        cumulative = 10;
        expect((await notify(`${run}-partial-2`)).statusCode).toBe(200);
        expect((await reconcile()).json()).toMatchObject({ refundedCents: 1000 });
        expect(providerKeys).toHaveLength(1);
        await inbound(thread, '¿Cuánto me devolvieron?');
        await gateway.process(tenantA, conversation.id);
        expect(send.mock.calls.at(-1)?.[2]).toContain('devolución parcial');
        cumulative = 20;
        const closed = await Promise.all([reconcile(), notify(`${run}-partial-final`)]);
        expect(closed[0].json()).toMatchObject({ paymentState: 'refunded', refundedCents: 2000 });
        expect(closed[1].statusCode).toBe(200);
      }
      if (snapshot === 'updated') {
        const notifications = await Promise.all([notify(`${run}-refund-1`), notify(`${run}-refund-2`)]);
        expect(notifications.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
        expect((await notify(`${run}-refund-1`)).json()).toMatchObject({ duplicate: true });
        expect(await prisma.order.findUniqueOrThrow({ where: { id: order.id, tenantId: tenantA } }))
          .toMatchObject({ status: 'CANCELLED', paymentState: 'refunded' });
      }
      const results = await Promise.all([refund(), refund()]);
      for (const result of results) {
        expect(result.statusCode).toBe(201);
        expect(result.json()).toMatchObject({ status: 'CANCELLED', paymentState: 'refunded', stockState: 'none' });
      }
      const after = providerKeys.length;
      expect(snapshot === 'stale' || balanceScenario ? after > 1 : after === 1).toBe(true);
      expect(issuedRefunds.size).toBe(balanceScenario ? 2 : 1);
      expect((await refund()).json()).toMatchObject({ status: 'CANCELLED', paymentState: 'refunded' });
      expect(providerKeys).toHaveLength(after);
      const events = await prisma.paymentEvent.findMany({ where: { orderId: order.id } });
      expect(events).toHaveLength(snapshot === 'partial' || balanceScenario ? 5 : snapshot === 'automatic' ? 4 : 3);
      expect(events.filter(({ status }) => status === 'remaining_refund_requested')).toHaveLength(balanceScenario ? 1 : 0);
      expect(events.filter(({ status }) => status === 'partially_refunded')
        .map(({ refundedCents }) => refundedCents).sort()).toEqual(snapshot === 'partial' ? [1000, 525] : balanceScenario || snapshot === 'automatic' ? [525] : []);
      expect(events).toEqual(expect.arrayContaining([
        expect.objectContaining({ status: 'inventory_review' }),
        expect.objectContaining({ status: 'inventory_refund_pending' }),
        expect.objectContaining({ status: 'refunded', refundedCents: 2000 }),
      ]));
      expect(await prisma.payment.findUniqueOrThrow({ where: { id: payment.id } }))
        .toMatchObject({ status: 'SUCCEEDED' });
      expect(await prisma.product.findUniqueOrThrow({ where: { id: product.id } })).toMatchObject({ stockQty: 0 });
      await inbound(thread, '¿Ya confirmaron el reembolso?');
      await gateway.process(tenantA, conversation.id);
      expect(send.mock.calls.at(-1)?.[2]).toContain('Se confirmó el reembolso');
    } finally {
      fetchMock.mockRestore();
      account.mockRestore();
      await prisma.$transaction([
        prisma.webhookEvent.deleteMany({ where: { tenantId: tenantA, providerId } }),
        prisma.payment.delete({ where: { id: payment.id, tenantId: tenantA } }),
        prisma.order.delete({ where: { id: order.id, tenantId: tenantA } }),
        prisma.product.delete({ where: { id: product.id, tenantId: tenantA } }),
        prisma.conversation.delete({ where: { id: conversation.id, tenantId: tenantA } }),
        prisma.user.delete({ where: { id: actor.id } }),
      ]);
    }
  });

  it('guides a registered order change and keeps the buyer detail in the paused thread', async () => {
    const thread = '51900000059';
    await inbound(thread, '¿Puedo actualizar mi pedido?');
    const conversation = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantA, channelId: channelA, externalThreadId: thread },
    });
    const orderWhere = { tenantId: tenantA, conversationId: conversation.id };
    const order = await prisma.order.create({
      data: {
        ...orderWhere,
        channel: 'WHATSAPP',
        status: 'DRAFT',
        subtotalCents: 15000,
        totalCents: 15000,
        items: {
          create: {
            productId: productA,
            title: 'Zapatilla negra',
            quantity: 1,
            unitCents: 15000,
            totalCents: 15000,
          },
        },
      },
      include: { items: true, payments: true },
    });
    await prisma.conversation.update({
      where: { id: conversation.id, tenantId: tenantA },
      data: { salesState: { ...initialSalesState(), orderId: order.id } },
    });

    await gateway.process(tenantA, conversation.id);
    const reply = await prisma.message.findFirstOrThrow({
      where: { conversationId: conversation.id, direction: 'OUTBOUND' },
    });
    expect(reply.body).toContain('cuántas unidades quieres en total');
    expect(reply.body).toContain('el nuevo distrito o dirección');
    expect(await prisma.conversation.findUnique({ where: { id: conversation.id } }))
      .toMatchObject({ markedUnattended: true, agentEnabled: false, status: 'PAUSED' });

    const detail = 'Quiero 2 unidades de la zapatilla negra';
    await inbound(thread, detail);
    await gateway.process(tenantA, conversation.id);
    expect(await prisma.message.count({
      where: { conversationId: conversation.id, direction: 'INBOUND', body: detail },
    })).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(await prisma.order.findMany({
      where: orderWhere,
      include: { items: true, payments: true },
    })).toEqual([order]);
  });

  it('paused conversations and operator takeover suppress the automatic reply', async () => {
    await inbound('paused', 'Busco zapatillas');
    const c = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantA, externalThreadId: 'paused' },
    });
    await conversations.updateFlags(tenantA, c.id, { agentEnabled: false });
    await gateway.process(tenantA, c.id);
    expect(send).not.toHaveBeenCalled();
    expect(
      await prisma.message.count({
        where: { conversationId: c.id, enginePending: true },
      }),
    ).toBe(0);
  });
  it('uncertain sends and interrupted actions are never blindly retried', async () => {
    await inbound('uncertain', 'Hola');
    const c = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantA, externalThreadId: 'uncertain' },
    });
    send.mockResolvedValueOnce({ ok: false, error: 'fixture-timeout' });
    await gateway.process(tenantA, c.id);
    await gateway.process(tenantA, c.id);
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      await prisma.salesEngineTurn.count({
        where: { tenantId: tenantA, conversationId: c.id, status: 'UNKNOWN' },
      }),
    ).toBe(1);
    const uncertain = await prisma.salesEngineTurn.findFirstOrThrow({
      where: { tenantId: tenantA, conversationId: c.id },
    });
    expect(uncertain.trace).toMatchObject({
      errorCode: 'delivery_uncertain',
      channelDelivery: { channel: 'WHATSAPP', outcome: 'UNCONFIRMED', latencyMs: expect.any(Number) },
    });
    expect(uncertain.trace).not.toHaveProperty('channelDelivery.error');
    // Delivery failures mark the thread for review but do not pause the agent;
    // only Inbox "Pausar IA" (or pause-on-handoff) flips agentEnabled.
    expect(
      (
        await prisma.conversation.findFirstOrThrow({
          where: { id: c.id, tenantId: tenantA },
        })
      ).agentEnabled,
    ).toBe(true);
    expect(
      (
        await prisma.conversation.findFirstOrThrow({
          where: { id: c.id, tenantId: tenantA },
        })
      ).markedUnattended,
    ).toBe(true);
    await inbound('interrupted', 'Hola');
    const interrupted = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: tenantA, externalThreadId: 'interrupted' },
    });
    const message = await prisma.message.findFirstOrThrow({
      where: { conversationId: interrupted.id },
    });
    await prisma.salesEngineTurn.create({
      data: {
        tenantId: tenantA,
        conversationId: interrupted.id,
        inboundIds: [message.id],
        status: 'STARTED',
      },
    });
    send.mockClear();
    await gateway.process(tenantA, interrupted.id);
    expect(send).not.toHaveBeenCalled();
  });
  it('customer memory is explicit, expiring and tenant-scoped; Redis loss reconstructs state', async () => {
    const memory = app.get(SalesMemoryService);
    const key = memory.customerKey(channelA, 'customer');
    const state = observeBuyer(
      initialSalesState(),
      'Me llamo Ana. Siempre prefiero perfumes florales',
      'm1',
    );
    await memory.saveCustomer(tenantA, key, state);
    expect((await memory.loadCustomer(tenantA, key)).name.value).toBe('Ana');
    expect(await memory.loadCustomer(tenantB, key)).toEqual({});
    await redis.set(
      `wa:state:${tenantA}:memory`,
      JSON.stringify({ ...state, turns: 99 }),
      'EX',
      30,
    );
    expect(await memory.readState(tenantA, 'memory', state)).toEqual(state);
    await redis.del(`wa:state:${tenantA}:memory`);
    expect(await memory.readState(tenantA, 'memory', state)).toEqual(state);
    const corrected = observeBuyer(
      state,
      'Me llamo Elena.',
      'm2',
      new Date(Date.now() + 1_000),
    );
    await memory.saveCustomer(tenantA, key, corrected);
    await redis.del(`wa:state:${tenantA}:memory`);
    const restored = mergeCustomerMemory(
      await memory.readState(tenantA, 'memory', state),
      await memory.loadCustomer(tenantA, key),
    );
    expect(knownFactsPromptBlock(restored)).toContain('name: Elena');
    expect(knownFactsPromptBlock(restored)).not.toContain('name: Ana');
    await redis.del(`wa:state:${tenantA}:memory`);
    await prisma.salesCustomerMemory.updateMany({
      where: { tenantId: tenantA, customerKey: key },
      data: { expiresAt: new Date(0) },
    });
    expect(await memory.loadCustomer(tenantA, key)).toEqual({});
  });
  it('G/I: real Qdrant candidates are tenant-filtered and prices hydrate from PostgreSQL', async () => {
    config.set('QDRANT_URL', 'http://qdrant:6333');
    config.set('OPENAI_API_KEY', 'fixture-embedding-only');
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockImplementation(async (input, init) => {
        if (String(input) === 'https://api.openai.com/v1/embeddings')
          return {
            ok: true,
            json: async () => ({ data: [{ embedding: vector }] }),
          } as Response;
        return nativeFetch(input, init);
      });
    const search = app.get(SalesSearchService);
    const flushFixtureProduct = async () => {
      // Other fixtures may have filled the worker's bounded batch.
      const job = await prisma.salesSearchJob.updateMany({
        where: { tenantId: tenantA, documentType: 'product', sourceId: productA },
        data: { availableAt: new Date(0) },
      });
      expect(job.count).toBe(1);
      await search.flush();
    };
    try {
      const page = await search.backfill(tenantA, 'product');
      expect(page.queued).toBe(1);
      await flushFixtureProduct();
      const candidates = await search.candidates(
        tenantA,
        'zapatillas para caminar',
        'product',
      );
      expect(candidates).toContain(productA);
      expect(candidates).not.toContain(productB);
      // Stale/hostile vector payload contains a false price; the serving path ignores it.
      const changed = await nativeFetch(
        `http://qdrant:6333/collections/${search.collection}/points?wait=true`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            points: [
              {
                id: pointId(tenantA, 'product', productA),
                vector,
                payload: {
                  tenantId: tenantA,
                  sourceId: productA,
                  documentType: 'product',
                  active: true,
                  priceCents: 1,
                },
              },
            ],
          }),
        },
      );
      expect(changed.ok).toBe(true);
      const tools = app.get(SalesAgentToolsService);
      const products = await tools.listAvailableProducts(
        tenantA,
        [],
        [],
        'zapatillas para caminar',
      );
      expect(products.find((p) => p.id === productA)?.basePriceCents).toBe(
        15000,
      );
      expect(products.some((p) => p.id === productB)).toBe(false);
      await prisma.product.updateMany({
        where: { tenantId: tenantA, id: productA },
        data: { basePriceCents: 16000 },
      });
      await prisma.productVariant.updateMany({
        where: { product: { tenantId: tenantA, id: productA } },
        data: { priceCents: 16000 },
      });
      expect(
        (await tools.getProducts(tenantA, [productA]))[0].basePriceCents,
      ).toBe(16000);
      await prisma.product.updateMany({
        where: { tenantId: tenantA, id: productA },
        data: { status: 'DRAFT' },
      });
      expect(await tools.getProducts(tenantA, [productA, productB])).toEqual(
        [],
      );
      await flushFixtureProduct();
      expect(
        await search.candidates(tenantA, 'zapatillas', 'product'),
      ).not.toContain(productA);
      await prisma.product.updateMany({
        where: { tenantId: tenantA, id: productA },
        data: { status: 'ACTIVE' },
      });
      await flushFixtureProduct();
      expect(await search.candidates(tenantA, 'zapatillas', 'product')).toContain(productA);
      // Remove test points only, never a shared collection.
      await nativeFetch(
        `http://qdrant:6333/collections/${search.collection}/points/delete?wait=true`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filter: {
              should: [
                { key: 'tenantId', match: { value: tenantA } },
                { key: 'tenantId', match: { value: tenantB } },
              ],
            },
          }),
        },
      );
    } finally {
      fetchSpy.mockRestore();
      config.set('OPENAI_API_KEY', '');
      await prisma.product.updateMany({
        where: { tenantId: tenantA, id: productA },
        data: { status: 'ACTIVE', basePriceCents: 15000 },
      });
      await prisma.productVariant.updateMany({
        where: { product: { tenantId: tenantA, id: productA } },
        data: { priceCents: 15000 },
      });
    }
  }, 30000);
  it('semantic index outbox rolls back with writes and ignores price/stock-only changes', async () => {
    const product = await prisma.product.create({
      data: {
        tenantId: tenantA,
        handle: 'index-outbox-fixture',
        name: 'Index outbox fixture',
        status: 'ACTIVE',
        basePriceCents: 15000,
        stockQty: 2,
      },
    });
    const productWhere = { tenantId: tenantA, id: product.id };
    const jobWhere = { tenantId: tenantA, sourceId: product.id, documentType: 'product' };
    const revision = async () => (await prisma.salesSearchJob.findFirstOrThrow({ where: jobWhere })).revision;
    try {
      const initialRevision = await revision();
      await prisma.product.updateMany({
        where: productWhere,
        data: { stockQty: 1, basePriceCents: 15100 },
      });
      expect(await revision()).toBe(initialRevision);
      await expect(
        prisma.$transaction(async (tx) => {
          await tx.product.updateMany({
            where: productWhere,
            data: { name: 'Rolled back semantic change' },
          });
          throw new Error('fixture rollback');
        }),
      ).rejects.toThrow('fixture rollback');
      expect(await revision()).toBe(initialRevision);
      await prisma.product.updateMany({
        where: productWhere,
        data: { descriptionShort: 'Semantic update' },
      });
      expect(await revision()).toBe(initialRevision + 1);
      await prisma.product.updateMany({ where: productWhere, data: { status: 'ARCHIVED' } });
      expect(await revision()).toBe(initialRevision + 2);
    } finally {
      await prisma.$transaction([
        prisma.product.deleteMany({ where: productWhere }),
        prisma.salesSearchJob.deleteMany({ where: jobWhere }),
      ]);
    }
  });
  it('approved FAQ retrieval is isolated, refreshes on edit and removes unpublished sources', async () => {
    const faqA = await prisma.knowledgeFaq.create({
      data: {
        tenantId: tenantA,
        question: '¿Cómo funcionan los cambios?',
        answer: 'Cambios dentro de siete días con comprobante.',
        reviewStatus: 'APPROVED',
        isPublished: true,
      },
    });
    await prisma.knowledgeFaq.create({
      data: {
        tenantId: tenantB,
        question: '¿Cómo funcionan los cambios?',
        answer: 'Condiciones de otro negocio.',
        reviewStatus: 'APPROVED',
        isPublished: true,
      },
    });
    config.set('QDRANT_URL', 'http://qdrant:6333');
    config.set('OPENAI_API_KEY', 'fixture-embedding-only');
    const fetchSpy = jest
      .spyOn(global, 'fetch')
      .mockImplementation(async (input, init) =>
        String(input) === 'https://api.openai.com/v1/embeddings'
          ? ({
              ok: true,
              json: async () => ({ data: [{ embedding: vector }] }),
            } as Response)
          : nativeFetch(input, init),
      );
    const search = app.get(SalesSearchService);
    try {
      await search.backfill(tenantA, 'faq');
      await search.flush();
      expect(
        await search.candidates(tenantA, 'política de cambios', 'faq'),
      ).toEqual([faqA.id]);
      await prisma.knowledgeFaq.updateMany({
        where: { tenantId: tenantA, id: faqA.id },
        data: { isPublished: false },
      });
      await search.flush();
      expect(
        await search.candidates(tenantA, 'política de cambios', 'faq'),
      ).toEqual([]);
    } finally {
      fetchSpy.mockRestore();
      config.set('OPENAI_API_KEY', '');
      await nativeFetch(
        `http://qdrant:6333/collections/${search.collection}/points/delete?wait=true`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filter: {
              should: [
                { key: 'tenantId', match: { value: tenantA } },
                { key: 'tenantId', match: { value: tenantB } },
              ],
            },
          }),
        },
      );
    }
  }, 30000);
  it('backfill is paginated, resumable and tenant-scoped', async () => {
    await prisma.product.createMany({
      data: Array.from({ length: 101 }, (_, i) => ({
        tenantId: tenantA,
        handle: `backfill-${i}`,
        name: `Fixture ${i}`,
        basePriceCents: 1000,
      })),
    });
    const search = app.get(SalesSearchService);
    const first = await search.backfill(tenantA, 'product');
    expect(first.queued).toBe(100);
    expect(first.nextCursor).not.toBeNull();
    const second = await search.backfill(tenantA, 'product', first.nextCursor!);
    expect(second.queued).toBe(2);
    expect(second.nextCursor).toBeNull();
    expect(
      await prisma.salesSearchJob.count({
        where: { tenantId: tenantA, sourceId: productB },
      }),
    ).toBe(0);
  });
});
