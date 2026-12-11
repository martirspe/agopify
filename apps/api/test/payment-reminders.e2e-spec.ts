import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { createHmac, randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { SalesConversationLock } from '../src/agent-runtime/sales-lock.service';
import { initialSalesState } from '../src/agent-runtime/sales-state';
import { ChannelMessengerService } from '../src/channels/channel-messenger.service';
import { ConversationsService } from '../src/conversations/conversations.service';
import { InboxEventsService } from '../src/conversations/inbox-events.service';
import { REMINDER_TEXT } from '../src/conversations/payment-reminder-policy';
import { PaymentRemindersService } from '../src/conversations/payment-reminders.service';
import { PrismaService } from '../src/prisma/prisma.service';

describe('Agreed WhatsApp payment reminders (e2e)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let worker: PaymentRemindersService;
  let secondWorker: PaymentRemindersService;
  let send: jest.SpyInstance;
  let tenantId: string;
  let headers: { authorization: string };
  let otherHeaders: { authorization: string };
  let channelId: string;
  const run = randomUUID();
  const secret = randomUUID();
  const phoneNumberId = `reminders-${run}`;
  const tenantIds: string[] = [];
  const userIds: string[] = [];
  const consentText = 'Recuérdenme el pago por WhatsApp';

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), { rawBody: true });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    prisma = app.get(PrismaService);
    const config = app.get(ConfigService);
    if (!config.get<string>('DATABASE_URL')?.includes('/agopify_test?')) {
      throw new Error('Payment reminders require the isolated agopify_test database');
    }
    config.set('META_APP_SECRET', secret);
    config.set('SALES_ENGINE_MODE', 'sales-engine-v2');

    const jwt = app.get(JwtService);
    const createOperator = async (suffix: string) => {
      const tenant = await prisma.tenant.create({ data: { slug: `reminders-${run}-${suffix}`, name: `Fixture ${suffix}` } });
      tenantIds.push(tenant.id);
      const user = await prisma.user.create({
        data: { email: `${run}-${suffix}@test.example`, passwordHash: 'unused', passwordLoginEnabled: false },
      });
      userIds.push(user.id);
      await prisma.membership.create({ data: { tenantId: tenant.id, userId: user.id, role: 'AGENT' } });
      const token = jwt.sign(
        { sub: user.id, tenantId: tenant.id, membershipRole: 'AGENT' },
        { secret: config.getOrThrow<string>('JWT_ACCESS_SECRET'), expiresIn: '10m' },
      );
      return { tenant, headers: { authorization: `Bearer ${token}` } };
    };
    const merchant = await createOperator('a');
    tenantId = merchant.tenant.id;
    headers = merchant.headers;
    otherHeaders = (await createOperator('b')).headers;
    const channel = await prisma.channel.create({
      data: {
        tenantId, type: 'WHATSAPP', externalId: phoneNumberId, displayName: 'Fixture', healthStatus: 'CONNECTED',
        metadata: { phoneNumberId, accessToken: 'mock-transport' },
      },
    });
    channelId = channel.id;
    const messenger = app.get(ChannelMessengerService);
    send = jest.spyOn(messenger, 'sendText').mockImplementation(async () => ({ ok: true, messageId: randomUUID() }));
    worker = app.get(PaymentRemindersService);
    secondWorker = new PaymentRemindersService(prisma, config, app.get(SalesConversationLock), messenger, app.get(InboxEventsService));
  }, 30_000);

  afterAll(async () => {
    if (tenantIds.length) await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    if (userIds.length) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    jest.restoreAllMocks();
    await app?.close();
  });

  beforeEach(() => send.mockClear());

  async function webhook(thread: string, text: string, signed = true, id = randomUUID()) {
    const payload = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: phoneNumberId },
      messages: [{ id, from: thread, type: 'text', text: { body: text }, timestamp: String(Math.floor(Date.now() / 1000)) }],
    } }] }] });
    const signature = createHmac('sha256', secret).update(payload).digest('hex');
    return app.inject({
      method: 'POST', url: '/api/v1/webhooks/meta/whatsapp', payload,
      headers: {
        'content-type': 'application/json',
        ...(signed && { 'x-hub-signature-256': `sha256=${signature}` }),
      },
    });
  }

  async function fixture() {
    const thread = `51${randomUUID().replace(/\D/g, '').slice(0, 9)}`;
    const conversation = await prisma.conversation.create({
      data: { tenantId, channelId, externalThreadId: thread, contactPhone: thread, opportunity: { create: { tenantId } } },
    });
    const product = await prisma.product.create({
      data: { tenantId, handle: randomUUID(), name: 'Producto de prueba', basePriceCents: 1000, stockUnlimited: false, stockQty: 1, status: 'ACTIVE' },
    });
    const order = await prisma.order.create({
      data: {
        tenantId, conversationId: conversation.id, channel: 'WHATSAPP', status: 'PENDING_PAYMENT', totalCents: 1000,
        items: { create: { productId: product.id, title: 'Producto de prueba', quantity: 1, unitCents: 1000, totalCents: 1000 } },
      },
    });
    await prisma.conversation.update({
      where: { id: conversation.id }, data: { salesState: { ...initialSalesState(), stage: 'PAYMENT_PENDING', orderId: order.id } },
    });
    const url = `/api/v1/conversations/${conversation.id}/payment-reminders`;
    return { thread, conversation, order, url, product };
  }

  async function requestConsent(f: Awaited<ReturnType<typeof fixture>>) {
    const id = randomUUID();
    expect((await webhook(f.thread, consentText, true, id)).statusCode).toBe(201);
    return prisma.message.findFirstOrThrow({ where: { conversationId: f.conversation.id, externalId: id } });
  }

  const schedule = (url: string, consentMessageId: string, scheduledAt = new Date(Date.now() + 600_000).toISOString()) =>
    app.inject({ method: 'POST', url, headers, payload: { consentMessageId, scheduledAt } });

  async function scheduled(f: Awaited<ReturnType<typeof fixture>>) {
    const consent = await requestConsent(f);
    const response = await schedule(f.url, consent.id);
    expect(response.statusCode).toBe(201);
    return response.json<{ id: string }>().id;
  }

  const due = (id: string) => prisma.paymentReminder.update({
    where: { id }, data: { scheduledAt: new Date(Date.now() - 1000) },
  });

  const reminderSends = () => send.mock.calls.filter((call) => call[2] === REMINDER_TEXT);

  it('filters opportunity stage and status before the inbox limit, with channel, search and tenant scope', async () => {
    const matching = await fixture();
    const open = await fixture();
    const abandoned = await fixture();
    const instagram = await prisma.channel.create({
      data: { tenantId, type: 'INSTAGRAM', displayName: 'Instagram de prueba' },
    });
    const otherChannel = await fixture();
    const matchName = 'Lucía filtro de oportunidad';
    const oldest = new Date('2026-01-01T00:00:00Z');
    await prisma.conversation.update({ where: { id: matching.conversation.id }, data: { contactName: matchName, updatedAt: oldest } });
    await prisma.conversation.update({ where: { id: open.conversation.id }, data: { contactName: matchName } });
    await prisma.conversation.update({
      where: { id: abandoned.conversation.id },
      data: { contactName: matchName, status: 'CLOSED', salesState: { version: 999, stage: 'PAYMENT_PENDING' } },
    });
    await prisma.order.delete({ where: { id: abandoned.order.id } });
    await prisma.conversation.update({
      where: { id: otherChannel.conversation.id }, data: { contactName: matchName, channelId: instagram.id },
    });
    for (const f of [matching, otherChannel]) {
      await prisma.order.update({ where: { id: f.order.id }, data: { status: 'PAID' } });
      // A newer order must not replace the order explicitly linked in state.
      await prisma.order.create({ data: { tenantId, conversationId: f.conversation.id, status: 'PENDING_PAYMENT' } });
    }
    await prisma.conversation.createMany({
      data: Array.from({ length: 101 }, () => ({ tenantId, channelId, contactName: matchName })),
    });
    const newer = await prisma.conversation.findMany({
      where: { tenantId, channelId, contactName: matchName, externalThreadId: null },
      select: { id: true },
    });
    await prisma.salesOpportunity.createMany({
      data: newer.map(({ id }) => ({ tenantId, conversationId: id })),
    });

    const list = (query: string, auth = headers) => app.inject({
      method: 'GET', url: `/api/v1/conversations?${query}`, headers: auth,
    });
    const query = 'channelType=WHATSAPP&q=luc%C3%ADa&stage=PAYMENT_PENDING&opportunityStatus=WON';
    const result = await list(query);
    expect(result.statusCode).toBe(200);
    expect(result.json<{ id: string }[]>().map(row => row.id)).toEqual([matching.conversation.id]);
    expect((await list(query, otherHeaders)).json()).toEqual([]);
    expect((await list('stage=not-a-stage')).statusCode).toBe(400);
    expect((await list('opportunityStatus=not-a-status')).statusCode).toBe(400);
    expect((await list('stage=NEW&opportunityStatus=ABANDONED&q=luc%C3%ADa')).json()
      .map((row: { id: string }) => row.id)).toEqual([abandoned.conversation.id]);
    const detail = await app.inject({
      method: 'GET', url: `/api/v1/conversations/${matching.conversation.id}/scoring`, headers,
    });
    expect(detail.json().dimensions).toMatchObject({ stage: 'PAYMENT_PENDING', opportunityStatus: 'WON' });
  });

  it('projects only this business and conversation in the customer profile', async () => {
    const customer = await fixture();
    const otherThread = await fixture();
    const reminder = await scheduled(customer);
    await scheduled(otherThread);
    const url = `/api/v1/conversations/${customer.conversation.id}/customer-profile`;
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url, headers: otherHeaders })).statusCode).toBe(404);
    const response = await app.inject({ method: 'GET', url, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      lastInboundAt: expect.any(String),
      paymentRemindersOptedOutAt: null,
      orders: [{
        id: customer.order.id, code: expect.any(String), status: 'PENDING_PAYMENT',
        totalCents: 1000, currency: 'PEN', createdAt: expect.any(String),
      }],
      paymentReminders: [{ id: reminder, scheduledAt: expect.any(String), status: 'SCHEDULED' }],
    });
    const emptyThread = await prisma.conversation.create({ data: { tenantId, channelId } });
    const empty = await app.inject({
      method: 'GET', url: `/api/v1/conversations/${emptyThread.id}/customer-profile`, headers,
    });
    expect(empty.json()).toEqual({
      lastInboundAt: null, paymentRemindersOptedOutAt: null, orders: [], paymentReminders: [],
    });
  });

  it('requires trusted buyer evidence, enforces the tenant boundary and sends exactly once', async () => {
    const f = await fixture();
    expect((await webhook(f.thread, consentText, false)).statusCode).toBe(401);
    await app.get(ConversationsService).ingestInboundWhatsApp({
      phoneNumberId, fromPhone: f.thread, text: consentText, externalMessageId: 'sim-fixture',
    });
    const simulated = await prisma.message.findFirstOrThrow({
      where: { conversationId: f.conversation.id, externalId: 'sim-fixture' },
    });
    expect((await schedule(f.url, simulated.id)).statusCode).toBe(400);

    const consent = await requestConsent(f);
    expect(consent.enginePending).toBe(false);
    const scheduledAt = new Date(Date.now() + 600_000).toISOString();
    const payload = { consentMessageId: consent.id, scheduledAt };
    expect((await app.inject({ method: 'POST', url: f.url, payload })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: f.url, headers: otherHeaders, payload })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: f.url, headers, payload: { ...payload, tenantId } })).statusCode).toBe(400);
    expect((await schedule(f.url, consent.id, new Date(Date.now() + 86_400_000).toISOString())).statusCode).toBe(400);

    const first = await schedule(f.url, consent.id, scheduledAt);
    expect(first.statusCode).toBe(201);
    const id = first.json<{ id: string }>().id;
    const replay = await schedule(f.url, consent.id, scheduledAt);
    expect(replay.statusCode).toBe(201);
    expect(replay.json().id).toBe(id);
    expect((await app.inject({ method: 'GET', url: f.url, headers: otherHeaders })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `${f.url}/${id}/cancel`, headers: otherHeaders })).statusCode).toBe(404);
    await due(id);
    await Promise.all([worker.drain(), secondWorker.drain()]);
    await worker.drain();

    expect(reminderSends()).toHaveLength(1);
    expect(await prisma.paymentReminder.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SENT', consentMessageId: consent.id });
    expect(await prisma.message.count({ where: { conversationId: f.conversation.id, authorType: 'SALES_AGENT', body: REMINDER_TEXT } })).toBe(1);
  });

  it.each(['paid', 'settled payment', 'opt-out', 'reply', 'operator', 'pause then resume'] as const)(
    'cancels when the conversation or payment changes (%s)',
    async (event) => {
      const f = await fixture();
      const id = await scheduled(f);
      if (event === 'paid') {
        await prisma.order.update({ where: { id: f.order.id }, data: { status: 'PAID' } });
      } else if (event === 'settled payment') {
        await prisma.payment.create({ data: {
          tenantId, orderId: f.order.id, flow: 'COMMERCE_CHECKOUT', status: 'SUCCEEDED',
          amountCents: 1000, idempotencyKey: randomUUID(),
        } });
      } else if (event === 'opt-out' || event === 'reply') {
        expect((await webhook(f.thread, event === 'opt-out' ? 'BAJA' : 'Ya lo reviso')).statusCode).toBe(201);
      } else if (event === 'operator') {
        await app.get(ConversationsService).sendOperatorMessage(tenantId, f.conversation.id, 'Te atiende el equipo.');
      } else {
        await app.get(ConversationsService).updateFlags(tenantId, f.conversation.id, { agentEnabled: false });
        await app.get(ConversationsService).updateFlags(tenantId, f.conversation.id, { agentEnabled: true });
      }
      await due(id);
      await worker.drain();

      expect(reminderSends()).toHaveLength(0);
      const reason = {
        paid: 'ORDER_NO_LONGER_PENDING', 'settled payment': 'ORDER_NO_LONGER_PENDING',
        'opt-out': 'OPT_OUT', reply: 'BUYER_REPLIED', operator: 'HUMAN_INTERVENTION',
        'pause then resume': 'HUMAN_INTERVENTION',
      }[event];
      expect(await prisma.paymentReminder.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'CANCELLED', reason });
      if (event === 'opt-out') {
        const consent = await requestConsent(f);
        expect((await schedule(f.url, consent.id)).statusCode).toBe(400);
      }
    },
  );

  it('skips unavailable items and never retries an uncertain delivery', async () => {
    const unavailable = await fixture();
    const skippedId = await scheduled(unavailable);
    await prisma.product.update({ where: { id: unavailable.product.id }, data: { stockQty: 0 } });
    await due(skippedId);

    const uncertain = await fixture();
    const failedId = await scheduled(uncertain);
    await due(failedId);
    send.mockRejectedValueOnce(new Error('Provider response unavailable'));
    await worker.drain();
    await worker.drain();

    expect(reminderSends()).toHaveLength(1);
    expect(await prisma.paymentReminder.findUniqueOrThrow({ where: { id: skippedId } })).toMatchObject({ status: 'SKIPPED', reason: 'ITEMS_UNAVAILABLE' });
    expect(await prisma.paymentReminder.findUniqueOrThrow({ where: { id: failedId } })).toMatchObject({ status: 'FAILED', reason: 'DELIVERY_UNCONFIRMED' });
  });
});
