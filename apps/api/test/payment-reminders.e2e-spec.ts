import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { createHmac, randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { SalesConversationLock } from '../src/agent-runtime/sales-lock.service';
import { SalesMemoryService } from '../src/agent-runtime/sales-memory.service';
import { initialSalesState, observeBuyer, readSalesState } from '../src/agent-runtime/sales-state';
import { ChannelMessengerService } from '../src/channels/channel-messenger.service';
import { MetaWhatsAppClient } from '../src/channels/meta-whatsapp.client';
import { ConversationsService } from '../src/conversations/conversations.service';
import { InboxEventsService } from '../src/conversations/inbox-events.service';
import { CustomerIdentityService } from '../src/conversations/customer-identity.service';
import { EXTENDED_REMINDER_CONSENT, PAYMENT_REMINDER_TEMPLATE_NAME, REMINDER_TEXT } from '../src/conversations/payment-reminder-policy';
import { PaymentRemindersService } from '../src/conversations/payment-reminders.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { MarketingConsentService } from '../src/marketing/marketing-consent.service';
import { MarketingService } from '../src/marketing/marketing.service';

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
    config.set('INSTAGRAM_APP_SECRET', secret);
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

  async function webhook(thread: string, text: string, signed = true, id = randomUUID(), receivedAt = Date.now(), replyTo?: string) {
    const payload = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: phoneNumberId },
      messages: [{
        id, from: thread, type: 'text', text: { body: text }, timestamp: String(Math.floor(receivedAt / 1000)),
        ...(replyTo && { context: { id: replyTo } }),
      }],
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

  it('counts signed WhatsApp receipts and explicit replies by sender without dispatch', async () => {
    const originalPlan = await prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { planTier: true, planTrial: true, planExpiresAt: true },
    });
    const metrics = () => app.get(MarketingService).messageMetrics(tenantId, channelId);
    const url = `/api/v1/marketing/whatsapp/${channelId}/message-metrics`;
    const thread = `51${randomUUID().replace(/\D/g, '').slice(0, 9)}`;
    const ids = Array.from({ length: 6 }, () => randomUUID());
    try {
      await prisma.tenant.update({
        where: { id: tenantId }, data: { planTier: 'GROW', planTrial: false, planExpiresAt: null },
      });
      expect((await app.inject({ method: 'GET', url, headers })).statusCode).toBe(403);
      expect(await metrics()).toMatchObject({ accepted: 0, deliveryRate: null, readRate: null, responseRate: null });
      const conversation = await prisma.conversation.create({
        data: { tenantId, channelId, externalThreadId: thread },
      });
      await prisma.message.createMany({
        data: [...ids, ids[0], null].map((externalId, index) => ({
          conversationId: conversation.id, direction: 'OUTBOUND', authorType: 'HUMAN_OPERATOR',
          externalId, body: 'Fixture', createdAt: new Date(Date.now() - (index === 5 ? 31 * 86400000 : 15000)),
        })),
      });
      const payload = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: {
        metadata: { phone_number_id: phoneNumberId },
        statuses: [
          { id: ids[0], status: 'read' }, { id: ids[0], status: 'failed' },
          { id: ids[1], status: 'delivered' }, { id: ids[2], status: 'sent' },
          { id: ids[3], status: 'failed' }, { id: ids[5], status: 'read' },
          { id: randomUUID(), status: 'read' },
        ],
      } }] }] });
      const signature = createHmac('sha256', secret).update(payload).digest('hex');
      const receipt = () => app.inject({
        method: 'POST', url: '/api/v1/webhooks/meta/whatsapp', payload,
        headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${signature}` },
      });
      expect((await receipt()).statusCode).toBe(201);
      expect((await receipt()).statusCode).toBe(201);
      const reply = (id: string, target: string, signed = true, age = 5000) =>
        webhook(thread, 'No quiero recibir más promociones', signed, id, Date.now() - age, target);
      const replyId = randomUUID();
      expect((await reply(replyId, ids[0])).statusCode).toBe(201);
      await reply(replyId, ids[0]);
      await reply(randomUUID(), ids[0]);
      await reply(randomUUID(), ids[4]);
      await reply(randomUUID(), ids[1], true, 20000);
      expect((await reply(randomUUID(), ids[1], false)).statusCode).toBe(401);
      await webhook(thread, 'No quiero recibir más promociones');
      const button = {
        id: randomUUID(), from: thread, type: 'button', button: { payload: 'offer' },
        context: { id: ids[0] }, timestamp: String(Math.floor(Date.now() / 1000)),
      };
      const buttons = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: {
        metadata: { phone_number_id: phoneNumberId },
        messages: [
          button,
          { ...button, id: randomUUID(), type: 'interactive', button: undefined,
            interactive: { type: 'button_reply', button_reply: { id: 'yes' } } },
          { ...button, id: randomUUID(), from: '51999999999' },
          { ...button, id: randomUUID(), context: { id: randomUUID() } },
          { ...button, id: randomUUID(), context: undefined },
          { ...button, id: randomUUID(), timestamp: '1000000000' },
        ],
      } }] }] });
      const click = (signed: boolean) => app.inject({
        method: 'POST', url: '/api/v1/webhooks/meta/whatsapp', payload: buttons,
        headers: {
          'content-type': 'application/json',
          ...(signed && { 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(buttons).digest('hex')}` }),
        },
      });
      expect((await click(false)).statusCode).toBe(401);
      expect((await metrics()).buttonReplies).toBe(0);
      expect((await click(true)).statusCode).toBe(201);
      expect((await click(true)).statusCode).toBe(201);
      expect(await metrics()).toMatchObject({
        buttonReplies: 2, buttonMessages: 1, buttonDelivered: 1, buttonRate: 0.5,
        accepted: 5, sent: 3, delivered: 2, read: 1, failed: 1, withoutReceipt: 1,
        replies: 3, replied: 2, repliedDelivered: 1, deliveryRate: 0.4, readRate: 0.5, responseRate: 0.5,
      });
      expect(send).not.toHaveBeenCalled();
    } finally {
      await prisma.tenant.update({ where: { id: tenantId }, data: originalPlan });
    }
  });

  it('records only signed promotional consent commands and does not send a reply', async () => {
    const originalPlan = await prisma.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: { planTier: true, planTrial: true, planExpiresAt: true },
    });
    const setPlan = (planTier: 'START' | 'GROW') =>
      prisma.tenant.update({ where: { id: tenantId }, data: { planTier, planTrial: false, planExpiresAt: null } });
    await setPlan('GROW');
    const thread = `51${randomUUID().replace(/\D/g, '').slice(0, 9)}`;
    const consent = 'Acepto recibir promociones por WhatsApp';
    try {
      expect((await webhook(thread, consent, false)).statusCode).toBe(401);
      const id = randomUUID();
      expect((await webhook(thread, consent, true, id, Date.now() - 5_000)).statusCode).toBe(201);
      expect((await webhook(thread, consent, true, id, Date.now() - 5_000)).statusCode).toBe(201);
      await setPlan('START');
      expect((await webhook(thread, 'No quiero recibir más promociones', false)).statusCode).toBe(401);
      expect((await webhook(thread, 'No quiero recibir más promociones')).statusCode).toBe(201);
      await setPlan('GROW');
      const conversation = await prisma.conversation.findFirstOrThrow({
        where: { tenantId, channelId, externalThreadId: thread },
      });
      const events = await prisma.marketingConsentEvent.findMany({
        where: { tenantId, conversationId: conversation.id },
        orderBy: { occurredAt: 'asc' },
        select: { status: true },
      });
      expect(events).toEqual([{ status: 'GRANTED' }, { status: 'REVOKED' }]);
      await expect(app.get(MarketingConsentService).inspect(tenantId, conversation.id))
        .resolves.toMatchObject({
          status: 'REVOKED',
          dispatch: { decision: 'DENY', reason: 'RECIPIENT_OPTED_OUT' },
        });
      expect(await prisma.message.count({
        where: { conversationId: conversation.id, direction: 'OUTBOUND' },
      })).toBe(0);
      expect(send).not.toHaveBeenCalled();
    } finally {
      await prisma.tenant.update({ where: { id: tenantId }, data: originalPlan });
    }
  });

  it('reconciles an existing promotional opt-out from a matching signed replay', async () => {
    const thread = `51${randomUUID().replace(/\D/g, '').slice(0, 9)}`;
    const externalId = randomUUID();
    const body = 'No quiero recibir más promociones';
    const receivedAt = Math.floor((Date.now() - 60_000) / 1000) * 1000;
    const conversation = await prisma.conversation.create({
      data: { tenantId, channelId, externalThreadId: thread },
    });
    const message = await prisma.message.create({
      data: { conversationId: conversation.id, externalId, body, direction: 'INBOUND', authorType: 'BUYER' },
    });
    const events = () => prisma.marketingConsentEvent.findMany({ where: { tenantId, messageId: message.id } });
    expect((await webhook(thread, body, false, externalId, receivedAt)).statusCode).toBe(401);
    expect((await webhook('51988888888', body, true, externalId, receivedAt)).statusCode).toBe(201);
    expect((await webhook(thread, 'BAJA', true, externalId, receivedAt)).statusCode).toBe(201);
    expect(await events()).toEqual([]);

    for (const attempt of await Promise.all([
      webhook(thread, body, true, externalId, receivedAt),
      webhook(thread, body, true, externalId, receivedAt),
    ])) {
      expect(attempt.statusCode).toBe(201);
    }
    expect(await events()).toEqual([expect.objectContaining({
      status: 'REVOKED', source: 'WHATSAPP_INBOUND', occurredAt: new Date(receivedAt),
    })]);
    expect(await prisma.message.count({ where: { conversationId: conversation.id } })).toBe(1);
    expect(send).not.toHaveBeenCalled();
  });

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

  it('requires signed confirmation from both channels and allows revocation', async () => {
    const { conversation, thread } = await fixture();
    const accountId = `instagram-${run}`;
    await prisma.tenant.update({ where: { id: tenantId }, data: { planTier: 'SCALE' } });
    await prisma.tenantIntegration.create({ data: { tenantId, key: 'instagram' } });
    const instagram = await prisma.channel.create({ data: { tenantId, type: 'INSTAGRAM', externalId: accountId } });
    const peer = await prisma.conversation.create({
      data: { tenantId, channelId: instagram.id, externalThreadId: 'identity-peer' },
    });
    const identities = app.get(CustomerIdentityService);
    await expect(identities.begin(tenantIds[1], userIds[1], conversation.id, peer.id)).rejects.toThrow('no disponibles');
    const identity = await identities.begin(tenantId, userIds[0], conversation.id, peer.id);
    await expect(identities.begin(tenantId, userIds[0], conversation.id, peer.id)).rejects.toThrow('vigente');
    const url = `/api/v1/conversations/${conversation.id}/identity-links`;
    expect((await app.inject({ method: 'GET', url, headers: otherHeaders })).json()).toEqual([]);
    const read = async () => (await app.inject({ method: 'GET', url, headers })).json()[0];
    expect(await read()).not.toHaveProperty('codeHash');
    expect((await webhook(thread, identity.command, false)).statusCode).toBe(401);
    await app.get(ConversationsService).ingestInboundWhatsApp({ phoneNumberId, fromPhone: thread, text: identity.command });
    expect((await read()).whatsappConfirmedAt).toBeNull();
    const inboundId = randomUUID();
    expect((await webhook(thread, identity.command, true, inboundId)).statusCode).toBe(201);
    expect((await webhook(thread, identity.command, true, inboundId)).statusCode).toBe(201);
    expect(await read()).toMatchObject({ whatsappConfirmedAt: expect.any(String), instagramConfirmedAt: null });
    const payload = JSON.stringify({ entry: [{ id: accountId, messaging: [{
      sender: { id: 'identity-peer' }, message: { mid: randomUUID(), text: identity.command },
    }] }] });
    const signature = createHmac('sha256', secret).update(payload).digest('hex');
    expect((await app.inject({
      method: 'POST', url: '/api/v1/webhooks/meta/instagram', payload,
      headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' },
    })).statusCode).toBe(201);
    expect(await read()).toMatchObject({ instagramConfirmedAt: expect.any(String) });
    expect(await prisma.message.count({ where: { conversationId: { in: [conversation.id, peer.id] } } })).toBe(0);
    await identities.revoke(tenantId, userIds[0], conversation.id, identity.id);
    expect(await read()).toMatchObject({ revokedAt: expect.any(String) });

    const memory = app.get(SalesMemoryService);
    await memory.saveCustomer(tenantId, memory.customerKey(instagram.id, 'identity-peer'),
      observeBuyer(initialSalesState(), 'Siempre prefiero sin azúcar.', 'buyer'));
    const profileUrl = `/api/v1/conversations/${conversation.id}/customer-profile`;
    const profile = async () => (await app.inject({ method: 'GET', url: profileUrl, headers })).json();
    const consent = await identities.begin(tenantId, userIds[0], conversation.id, peer.id, true);
    const wrongCommand = consent.command.replace('COMPARTIR PREFERENCIAS', 'VINCULAR');
    await webhook(thread, wrongCommand);
    expect(await read()).toMatchObject({ whatsappConfirmedAt: null });
    await webhook(thread, consent.command);
    expect(await profile()).not.toHaveProperty('linkedPreference');
    const consentPayload = JSON.stringify({ entry: [{ id: accountId, messaging: [{
      sender: { id: 'identity-peer' }, message: { mid: randomUUID(), text: consent.command },
    }] }] });
    const consentSignature = createHmac('sha256', secret).update(consentPayload).digest('hex');
    expect((await app.inject({
      method: 'POST', url: '/api/v1/webhooks/meta/instagram', payload: consentPayload,
      headers: { 'x-hub-signature-256': `sha256=${consentSignature}`, 'content-type': 'application/json' },
    })).statusCode).toBe(201);
    expect(await profile()).toMatchObject({
      explicitPreference: null,
      linkedPreference: { value: 'sin azúcar', channel: 'INSTAGRAM', statedAt: expect.any(String) },
    });
    await memory.saveCustomer(tenantId, memory.customerKey(channelId, thread),
      observeBuyer(initialSalesState(), 'Siempre prefiero con azúcar.', 'buyer'));
    expect(await profile()).toMatchObject({
      explicitPreference: { value: 'con azúcar' },
      linkedPreference: { value: 'sin azúcar' },
    });
    expect((await app.inject({ method: 'GET', url: profileUrl, headers: otherHeaders })).statusCode).toBe(404);
    await identities.revoke(tenantId, userIds[0], conversation.id, consent.id);
    expect(await profile()).not.toHaveProperty('linkedPreference');
  });

  it('assigns an inbox conversation to a current member and scopes the personal queue', async () => {
    const assigned = await fixture();
    const membership = await prisma.membership.findFirstOrThrow({ where: { tenantId, userId: userIds[0] } });
    const outsider = await prisma.membership.findFirstOrThrow({ where: { userId: userIds[1] } });
    const url = `/api/v1/conversations/${assigned.conversation.id}/assignment`;
    const assign = (assigneeId: string | null) => app.inject({ method: 'PATCH', url, headers, payload: { assigneeId } });
    expect((await assign(membership.id)).statusCode).toBe(403);
    await prisma.membership.update({ where: { id: membership.id }, data: { role: 'ADMIN' } });
    try {
      expect((await assign(outsider.id)).statusCode).toBe(404);
      expect((await assign(membership.id)).statusCode).toBe(200);
      const inbox = await app.inject({ method: 'GET', url: '/api/v1/conversations?assignedToMe=true', headers });
      expect(inbox.json()).toMatchObject([{ id: assigned.conversation.id, assignee: { id: membership.id } }]);
      const foreignInbox = await app.inject({
        method: 'GET', url: '/api/v1/conversations?assignedToMe=true', headers: otherHeaders,
      });
      expect(foreignInbox.json()).toEqual([]);
      expect((await assign(null)).statusCode).toBe(200);
      expect((await app.inject({
        method: 'GET', url: '/api/v1/conversations?assignedToMe=true', headers,
      })).json()).toEqual([]);
    } finally {
      await prisma.membership.update({ where: { id: membership.id }, data: { role: membership.role } });
    }
  });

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

  it('lists only open opportunities ready under current scoring rules', async () => {
    const ready = await fixture();
    const stale = await fixture();
    const won = await fixture();
    for (const candidate of [ready, stale, won]) {
      const opportunity = await prisma.salesOpportunity.update({
        where: { conversationId: candidate.conversation.id },
        data: { score: 90, temperature: 'READY_TO_BUY' },
      });
      await prisma.leadScoreEvent.create({
        data: {
          tenantId, opportunityId: opportunity.id, conversationId: candidate.conversation.id,
          messageId: randomUUID(), signal: 'MANUAL_CORRECTION', source: 'MANUAL',
          previousScore: 0, score: 90, points: 90, inputPoints: candidate === stale ? 40 : 90,
        },
      });
    }
    await prisma.order.update({ where: { id: won.order.id }, data: { status: 'PAID' } });
    const url = '/api/v1/conversations?readyToBuy=true&stage=PAYMENT_PENDING';
    const response = await app.inject({ method: 'GET', url, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json<Array<{ id: string }>>().map(row => row.id)).toEqual([ready.conversation.id]);
    expect((await app.inject({ method: 'GET', url, headers: otherHeaders })).json()).toEqual([]);
  });

  it('projects only this business and conversation in the customer profile', async () => {
    const customer = await fixture();
    const otherThread = await fixture();
    const url = `/api/v1/conversations/${customer.conversation.id}/customer-profile`;
    expect((await app.inject({ method: 'GET', url })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url, headers: otherHeaders })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url, headers })).json().paymentReminderScheduling).toBeNull();
    const consent = await requestConsent(customer);
    expect((await app.inject({ method: 'GET', url, headers })).json().paymentReminderScheduling)
      .toEqual({ consentMessageId: consent.id, closesAt: expect.any(String) });
    const scheduledResponse = await schedule(customer.url, consent.id);
    expect(scheduledResponse.statusCode).toBe(201);
    const reminder = scheduledResponse.json().id;
    await scheduled(otherThread);
    const inbox = await app.inject({ method: 'GET', url: '/api/v1/conversations', headers });
    expect(inbox.statusCode).toBe(200);
    const customerRow = inbox.json<Array<{ id: string; paymentReminders: Array<{ id: string }> }>>()
      .find(row => row.id === customer.conversation.id);
    expect(customerRow?.paymentReminders).toEqual([
      { id: reminder, scheduledAt: expect.any(String) },
    ]);
    expect((await app.inject({ method: 'GET', url: '/api/v1/conversations', headers: otherHeaders }))
      .json<Array<{ id: string }>>().some(row => row.id === customer.conversation.id)).toBe(false);
    const filtered = await app.inject({
      method: 'GET', url: '/api/v1/conversations?scheduledReminder=true', headers,
    });
    expect(filtered.json<Array<{ id: string }>>().map(row => row.id).sort())
      .toEqual([customer.conversation.id, otherThread.conversation.id].sort());
    expect((await app.inject({
      method: 'GET', url: '/api/v1/conversations?scheduledReminder=true', headers: otherHeaders,
    })).json()).toEqual([]);
    const response = await app.inject({ method: 'GET', url, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      lastInboundAt: expect.any(String),
      lastOperatorAt: null,
      explicitPreference: null,
      paymentRemindersOptedOutAt: null,
      orders: [{
        id: customer.order.id, code: expect.any(String), status: 'PENDING_PAYMENT',
        totalCents: 1000, currency: 'PEN', createdAt: expect.any(String),
      }],
      paymentReminders: [{ id: reminder, scheduledAt: expect.any(String), status: 'SCHEDULED', reason: null }],
      paymentReminderScheduling: null,
    });
    const cancelled = await app.inject({ method: 'POST', url: `${customer.url}/${reminder}/cancel`, headers });
    expect(cancelled.json()).toMatchObject({ status: 'CANCELLED' });
    const afterCancel = await app.inject({ method: 'GET', url: '/api/v1/conversations', headers });
    expect(afterCancel.json<Array<{ id: string; paymentReminders: unknown[] }>>()
      .find(row => row.id === customer.conversation.id)?.paymentReminders).toEqual([]);
    expect((await app.inject({
      method: 'GET', url: '/api/v1/conversations?scheduledReminder=true', headers,
    })).json<Array<{ id: string }>>().map(row => row.id)).toEqual([otherThread.conversation.id]);
    expect((await app.inject({ method: 'GET', url, headers })).json())
      .toMatchObject({ paymentReminders: [{ id: reminder, status: 'CANCELLED' }], paymentReminderScheduling: null });
    const emptyThread = await prisma.conversation.create({ data: { tenantId, channelId } });
    const empty = await app.inject({
      method: 'GET', url: `/api/v1/conversations/${emptyThread.id}/customer-profile`, headers,
    });
    expect(empty.json()).toEqual({
      lastInboundAt: null, lastOperatorAt: null, explicitPreference: null, paymentRemindersOptedOutAt: null, orders: [], paymentReminders: [], paymentReminderScheduling: null,
    });
  });

  it('shows only the current explicit preference stored for the requested thread', async () => {
    const customer = await fixture();
    const peer = await fixture();
    const memory = app.get(SalesMemoryService);
    const customerKey = memory.customerKey(channelId, customer.thread);
    const statedAt = new Date();
    const state = observeBuyer(
      initialSalesState(),
      'Siempre prefiero sin azúcar. Me llamo Cliente.',
      'fixture-buyer-message',
      statedAt,
    );
    await memory.saveCustomer(tenantId, customerKey, state);
    const profileUrl = (id: string) => `/api/v1/conversations/${id}/customer-profile`;
    const url = profileUrl(customer.conversation.id);
    const response = await app.inject({ method: 'GET', url, headers });
    expect(response.statusCode).toBe(200);
    expect(response.json().explicitPreference).toEqual({
      value: 'sin azúcar', statedAt: statedAt.toISOString(),
    });
    const evidenceMessage = await prisma.message.create({
      data: {
        conversationId: customer.conversation.id, authorType: 'BUYER', direction: 'INBOUND',
        body: 'Siempre prefiero sin azúcar. Esta parte no se muestra.',
      },
    });
    const peerMessage = await prisma.message.create({
      data: {
        conversationId: peer.conversation.id, authorType: 'BUYER', direction: 'INBOUND',
        body: 'Suelo comprar sin azúcar.',
      },
    });
    const turn = await prisma.salesEngineTurn.create({
      data: { tenantId, conversationId: customer.conversation.id, inboundIds: [evidenceMessage.id] },
    });
    state.customerFacts.explicitPreference.source = turn.id;
    const readPreference = async () => (await app.inject({ method: 'GET', url, headers })).json().explicitPreference;
    await memory.saveCustomer(tenantId, customerKey, state);
    expect(await readPreference()).toEqual({
      value: 'sin azúcar', statedAt: statedAt.toISOString(),
      evidence: { excerpt: 'Siempre prefiero sin azúcar', receivedAt: evidenceMessage.createdAt.toISOString() },
    });
    await prisma.salesEngineTurn.update({
      where: { id: turn.id }, data: { inboundIds: [evidenceMessage.id, peerMessage.id] },
    });
    expect(await readPreference()).not.toHaveProperty('evidence');
    state.customerFacts.explicitPreference.source = peerMessage.id;
    await memory.saveCustomer(tenantId, customerKey, state);
    expect(await readPreference()).not.toHaveProperty('evidence');
    state.customerFacts.explicitPreference.source = 'operator';
    await memory.saveCustomer(tenantId, customerKey, state);
    expect(await readPreference()).not.toHaveProperty('evidence');
    expect((await app.inject({ method: 'GET', url, headers: otherHeaders })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: profileUrl(peer.conversation.id), headers }))
      .json().explicitPreference).toBeNull();

    const where = { tenantId_customerKey: { tenantId, customerKey } };
    const expired = new Date(Date.now() - 1_000);
    await prisma.salesCustomerMemory.update({
      where,
      data: { facts: { explicitPreference: { ...state.customerFacts.explicitPreference, expiresAt: expired.toISOString() } } },
    });
    expect((await app.inject({ method: 'GET', url, headers })).json().explicitPreference).toBeNull();
    await memory.saveCustomer(tenantId, customerKey, state);
    await prisma.salesCustomerMemory.update({ where, data: { expiresAt: expired } });
    expect((await app.inject({ method: 'GET', url, headers })).json().explicitPreference).toBeNull();
  });

  it('audits preference changes and reconstructs state without restoring the removed fact', async () => {
    const customer = await fixture();
    const id = customer.conversation.id;
    const memory = app.get(SalesMemoryService);
    const key = memory.customerKey(channelId, customer.thread);
    const timestamp = new Date(Date.now() - 1000);
    const state = observeBuyer(initialSalesState(), 'Siempre prefiero sin azúcar.', 'buyer', timestamp);
    state.summary.confirmedFacts.explicitPreference = 'sin azúcar';
    await memory.saveCustomer(tenantId, key, state);
    await memory.cacheState(tenantId, id, state);
    const url = `/api/v1/conversations/${id}/customer-profile/preference`;
    const payload = { statedAt: timestamp.toISOString(), value: 'sin cafeína' };
    expect((await app.inject({ method: 'PATCH', url, headers, payload })).statusCode).toBe(403);
    await expect(memory.changeExplicitPreference(tenantIds[1], id, userIds[1], payload.statedAt, payload.value))
      .rejects.toThrow('Conversación no encontrada');
    await memory.changeExplicitPreference(tenantId, id, userIds[0], payload.statedAt, payload.value);
    const corrected = await memory.loadExplicitPreference(tenantId, channelId, customer.thread);
    expect(corrected?.value).toBe(payload.value);
    await expect(memory.changeExplicitPreference(tenantId, id, userIds[0], payload.statedAt, null))
      .rejects.toThrow('La preferencia cambió');
    await memory.changeExplicitPreference(tenantId, id, userIds[0], corrected!.statedAt, null);
    const persisted = await prisma.conversation.findFirstOrThrow({ where: { id, tenantId } });
    const restored = await memory.readState(tenantId, id, readSalesState(persisted.salesState));
    expect(restored.customerFacts.explicitPreference).toBeUndefined();
    expect(restored.answeredQuestions.explicitPreference).toBeUndefined();
    expect(restored.summary.confirmedFacts.explicitPreference).toBeUndefined();
    expect(await memory.loadExplicitPreference(tenantId, channelId, customer.thread)).toBeNull();
    const changes = await prisma.customerPreferenceChange.findMany({ where: { tenantId, conversationId: id } });
    expect(changes).toHaveLength(2);
    expect(changes.map(change => change.action).sort()).toEqual(['CORRECTED', 'REMOVED']);
    expect(changes.every(change => change.actorId === userIds[0])).toBe(true);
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
    const outboundId = randomUUID();
    send.mockResolvedValueOnce({ ok: true, messageId: outboundId });
    const receipt = (status: string, signed = true) => {
      const payload = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: {
        metadata: { phone_number_id: phoneNumberId },
        statuses: [{ id: outboundId, status }],
      } }] }] });
      return app.inject({
        method: 'POST', url: '/api/v1/webhooks/meta/whatsapp', payload,
        headers: {
          'content-type': 'application/json',
          ...(signed && { 'x-hub-signature-256': `sha256=${createHmac('sha256', secret).update(payload).digest('hex')}` }),
        },
      });
    };
    expect((await receipt('read', false)).statusCode).toBe(401);
    expect((await receipt('delivered')).statusCode).toBe(201);
    const receiptKey = { channelId: f.conversation.channelId, externalId: outboundId };
    const firstDelivery = await prisma.whatsAppDeliveryReceipt.findUniqueOrThrow({
      where: { channelId_externalId: receiptKey },
    });
    expect(firstDelivery.firstDeliveredAt).toBeInstanceOf(Date);
    await due(id);
    await Promise.all([worker.drain(), secondWorker.drain()]);
    await worker.drain();

    expect(reminderSends()).toHaveLength(1);
    expect(await prisma.paymentReminder.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SENT', consentMessageId: consent.id });
    expect(await prisma.message.count({ where: { conversationId: f.conversation.id, authorType: 'SALES_AGENT', body: REMINDER_TEXT } })).toBe(1);
    const profileUrl = `/api/v1/conversations/${f.conversation.id}/customer-profile`;
    const readDelivery = async () => (await app.inject({ method: 'GET', url: profileUrl, headers })).json().paymentReminders[0];
    expect(await readDelivery()).toMatchObject({ id, status: 'SENT', delivery: 'DELIVERED' });
    expect(await readDelivery()).not.toHaveProperty('externalMessageId');
    await receipt('read');
    await receipt('failed');
    await receipt('delivered');
    expect(await readDelivery()).toMatchObject({ delivery: 'READ' });
    expect(await prisma.whatsAppDeliveryReceipt.findUniqueOrThrow({
      where: { channelId_externalId: receiptKey },
    })).toMatchObject({ rank: 3, firstDeliveredAt: firstDelivery.firstDeliveredAt });
    const inbound = await prisma.message.create({
      data: { conversationId: f.conversation.id, externalId: outboundId, direction: 'INBOUND', authorType: 'BUYER', body: 'Consulta', createdAt: new Date(Date.now() + 1000) },
    });
    const conversationUrl = `/api/v1/conversations/${f.conversation.id}`;
    await prisma.message.createMany({
      data: Array.from({ length: 200 }, (_, index) => ({
        conversationId: f.conversation.id,
        direction: 'INBOUND',
        authorType: 'BUYER',
        body: 'Mensaje anterior',
        createdAt: new Date(Date.now() - 86_400_000 + index),
      })),
    });
    const history = await app.inject({ method: 'GET', url: conversationUrl, headers });
    expect(history.statusCode).toBe(200);
    const { messages } = history.json<{ messages: Array<{ id: string; direction: string; externalId: string }> }>();
    expect(messages).toHaveLength(200);
    expect(messages.at(-1)?.id).toBe(inbound.id);
    expect(messages.find(message => message.direction === 'OUTBOUND' && message.externalId === outboundId))
      .toMatchObject({ delivery: 'READ' });
    expect(messages.find(message => message.id === inbound.id)).not.toHaveProperty('delivery');
    expect((await app.inject({ method: 'GET', url: conversationUrl, headers: otherHeaders })).statusCode).toBe(404);
  });

  it.each(['APPROVED', 'PAUSED'])('uses only an approved payment template after the free-form window (%s)', async status => {
    const f = await fixture();
    const meta = app.get(MetaWhatsAppClient);
    const list = jest.spyOn(meta, 'listMessageTemplates').mockResolvedValue({
      ok: true, templates: [{
        id: 'template', name: PAYMENT_REMINDER_TEMPLATE_NAME, language: 'es', status, category: 'UTILITY',
        components: [{ type: 'BODY', text: REMINDER_TEXT }],
      }],
    });
    const sendTemplate = jest.spyOn(meta, 'sendTemplateMessage').mockResolvedValue({ ok: true, messageId: randomUUID() });
    const original = await prisma.channel.findUniqueOrThrow({ where: { id: channelId } });
    await prisma.channel.update({
      where: { id: channelId },
      data: { metadata: { phoneNumberId, accessToken: 'mock-transport', wabaId: '12345' } },
    });
    try {
      const externalId = randomUUID();
      expect((await webhook(f.thread, EXTENDED_REMINDER_CONSENT, true, externalId, Date.now() - 25 * 3_600_000)).statusCode).toBe(201);
      const consent = await prisma.message.findFirstOrThrow({ where: { externalId, conversationId: f.conversation.id } });
      expect((await schedule(f.url, consent.id)).statusCode).toBe(400);
      await prisma.order.update({ where: { id: f.order.id }, data: { createdAt: new Date(Date.now() - 26 * 3_600_000) } });
      const response = await schedule(f.url, consent.id);
      expect(response.statusCode).toBe(201);
      const { id } = response.json<{ id: string }>();
      await due(id);
      await worker.drain();
      expect(reminderSends()).toHaveLength(0);
      expect(sendTemplate).toHaveBeenCalledTimes(status === 'APPROVED' ? 1 : 0);
      expect(await prisma.paymentReminder.findUniqueOrThrow({ where: { id } })).toMatchObject(status === 'APPROVED'
        ? { status: 'SENT' }
        : { status: 'SKIPPED', reason: 'TEMPLATE_UNAVAILABLE' });
    } finally {
      list.mockRestore();
      sendTemplate.mockRestore();
      await prisma.channel.update({ where: { id: channelId }, data: { metadata: original.metadata ?? {} } });
    }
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
