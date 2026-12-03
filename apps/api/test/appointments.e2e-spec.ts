import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { createHmac, randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { ChannelMessengerService } from '../src/channels/channel-messenger.service';
import { SalesGatewayService } from '../src/conversations/sales-gateway.service';
import { PrismaService } from '../src/prisma/prisma.service';

const slotsUrl = '/api/v1/appointments/slots';
const setupUrl = '/api/v1/tenants/me/setup';
const secret = randomUUID();
const at = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

describe('WhatsApp appointments (isolated database)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let gateway: SalesGatewayService;
  let first: Awaited<ReturnType<typeof createBusiness>>;
  let second: Awaited<ReturnType<typeof createBusiness>>;
  const userIds: string[] = [];
  const tenantIds: string[] = [];

  async function createBusiness() {
    const session = await app.get(AuthService).register({
      email: `appointment-${randomUUID()}@example.test`,
      password: 'synthetic-test-password',
      fullName: 'Agenda Test',
      businessName: 'Agenda Test',
      acceptTerms: true,
    }, { emailCode: true });
    const { tenantId } = session;
    userIds.push(session.user.id);
    tenantIds.push(tenantId);
    const channel = await prisma.channel.create({
      data: { tenantId, type: 'WHATSAPP', externalId: randomUUID(), healthStatus: 'CONNECTED' },
    });
    const service = await prisma.product.create({
      data: {
        tenantId, handle: 'session', name: 'Sesión de prueba', kind: 'SERVICE', status: 'ACTIVE',
        durationMinutes: 45, basePriceCents: 8000,
        channelListings: { create: { channel: 'WHATSAPP', isPublished: true } },
      },
    });
    return { tenantId, channel, service, user: session.user, headers: { authorization: `Bearer ${session.accessToken}` } };
  }

  function createSlot(business: typeof first, startsAt: string = at(2), productId = business.service.id) {
    return app.inject({
      method: 'POST', url: slotsUrl, headers: business.headers,
      payload: { channelId: business.channel.id, productId, startsAt },
    });
  }

  async function inbound(business: typeof first, phone: string, text: string, id = randomUUID()) {
    const payload = JSON.stringify({ entry: [{ changes: [{ field: 'messages', value: {
      metadata: { phone_number_id: business.channel.externalId },
      messages: [{ id, from: phone, type: 'text', text: { body: text } }],
    } }] }] });
    const signature = createHmac('sha256', secret).update(payload).digest('hex');
    const response = await app.inject({
      method: 'POST', url: '/api/v1/webhooks/meta/whatsapp', payload,
      headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${signature}` },
    });
    expect(response.statusCode).toBe(201);
    const result = response.json().results[0];
    if (result.duplicate) return result;
    const conversation = await prisma.conversation.findFirstOrThrow({
      where: { tenantId: business.tenantId, channelId: business.channel.id, externalThreadId: phone },
    });
    await gateway.process(business.tenantId, conversation.id);
    return { ...result, conversationId: conversation.id };
  }

  async function lastReply(conversationId: string) {
    const reply = await prisma.message.findFirstOrThrow({
      where: { conversationId, direction: 'OUTBOUND', appointmentTurn: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return reply.body;
  }

  async function getOffer(business: typeof first, phone: string) {
    const { conversationId } = await inbound(business, phone, 'Quiero reservar una cita');
    const text = await lastReply(conversationId);
    const code = /Elegir reserva ([A-F0-9]{8})/.exec(text)?.[1];
    expect(code).toBeDefined();
    return { conversationId, code: code! };
  }

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('/agopify_test')) throw new Error('Use the isolated agopify_test database');
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter(), { rawBody: true });
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    const config = app.get(ConfigService);
    config.set('META_APP_SECRET', secret);
    config.set('SALES_ENGINE_MODE', 'sales-engine-v2');
    config.set('SALES_DEBOUNCE_MS', 0);
    config.set('OPENAI_API_KEY', '');
    jest.spyOn(app.get(ChannelMessengerService), 'sendText').mockImplementation(async () => ({
      ok: true, messageId: randomUUID(),
    }));
    await app.init();
    prisma = app.get(PrismaService);
    gateway = app.get(SalesGatewayService);
    first = await createBusiness();
    second = await createBusiness();
  }, 30_000);

  afterAll(async () => {
    if (prisma) {
      await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    jest.restoreAllMocks();
    await app?.close();
  });

  it('protects the agenda and rejects overlapping slots across concurrent requests', async () => {
    expect((await app.inject({ method: 'GET', url: slotsUrl })).statusCode).toBe(401);
    const optionsUrl = `${slotsUrl}/options`;
    expect((await app.inject({ method: 'GET', url: optionsUrl })).statusCode).toBe(401);
    const options = await app.inject({ method: 'GET', url: optionsUrl, headers: first.headers });
    expect(options.statusCode).toBe(200);
    expect(options.json().channels).toEqual([expect.objectContaining({ id: first.channel.id })]);
    expect(options.json().services).toEqual([expect.objectContaining({ id: first.service.id, durationMinutes: 45 })]);
    await prisma.membership.create({
      data: { tenantId: first.tenantId, userId: second.user.id, role: 'AGENT' },
    });
    const agent = await app.get(AuthService).issueTokens({
      tenantId: first.tenantId, userId: second.user.id, email: second.user.email, membershipRole: 'AGENT',
    });
    expect((await app.inject({
      method: 'GET', url: optionsUrl, headers: { authorization: `Bearer ${agent.accessToken}` },
    })).statusCode).toBe(403);
    expect((await app.inject({
      method: 'PATCH', url: setupUrl, headers: { authorization: `Bearer ${agent.accessToken}` },
      payload: { offerKind: 'SERVICE' },
    })).statusCode).toBe(403);
    expect((await createSlot(first, at(2), second.service.id)).statusCode).toBe(404);
    const startsAt = at(2);
    const results = await Promise.all([createSlot(first, startsAt), createSlot(first, startsAt)]);
    expect(results.map((result) => result.statusCode).sort()).toEqual([201, 409]);
    const slot = results.find((result) => result.statusCode === 201)!.json();
    expect(slot.timeZone).toBe('America/Lima');
    expect((await app.inject({ method: 'GET', url: slotsUrl, headers: second.headers })).json()).toEqual([]);
    expect((await app.inject({ method: 'DELETE', url: `${slotsUrl}/${slot.id}`, headers: second.headers })).statusCode).toBe(404);
    expect((await app.inject({ method: 'DELETE', url: `${slotsUrl}/${slot.id}`, headers: first.headers })).statusCode).toBe(204);
  });

  it('persists an isolated setup choice and preserves agenda access when a booked service is unpublished', async () => {
    const business = await createBusiness();
    const getSetup = () => app.inject({ method: 'GET', url: setupUrl, headers: business.headers });
    expect((await app.inject({ method: 'GET', url: setupUrl })).statusCode).toBe(401);
    expect((await getSetup()).json()).toMatchObject({ offerKind: null, hasBookableService: true, hasPhysicalProducts: false });
    for (const payload of [{ offerKind: 'INVALID' }, { offerKind: 'DIGITAL', tenantId: second.tenantId }]) {
      expect((await app.inject({ method: 'PATCH', url: setupUrl, headers: business.headers, payload })).statusCode).toBe(400);
    }
    expect((await app.inject({
      method: 'PATCH', url: setupUrl, headers: business.headers, payload: { offerKind: 'DIGITAL' },
    })).statusCode).toBe(200);
    expect((await getSetup()).json().offerKind).toBe('DIGITAL');
    expect((await app.inject({ method: 'GET', url: setupUrl, headers: second.headers })).json().offerKind).toBeNull();
    const created = await createSlot(business, at(20));
    expect(created.statusCode).toBe(201);
    expect((await getSetup()).json().hasOpenSlot).toBe(true);
    const phone = '51900000120';
    const { code, conversationId } = await getOffer(business, phone);
    await inbound(business, phone, `Elegir reserva ${code}`);
    await inbound(business, phone, `Confirmar reserva ${code}`);
    expect(await lastReply(conversationId)).toContain('Tu cita está confirmada');
    await prisma.product.update({ where: { id: business.service.id }, data: { status: 'DRAFT' } });
    expect((await getSetup()).json()).toMatchObject({ hasBookableService: false, hasOpenSlot: false, hasPendingBooking: true });
  });

  it('confirms one customer under concurrency and replays a committed confirmation safely', async () => {
    const created = await createSlot(first, at(3));
    expect(created.statusCode).toBe(201);
    const slotId = created.json().id;
    const phones = ['51900000101', '51900000102'];
    const offers = await Promise.all(phones.map((phone) => getOffer(first, phone)));
    const [offer] = offers;
    await inbound(first, phones[0], `Confirmar reserva ${offer.code}`);
    expect(await lastReply(offer.conversationId)).toContain('Primero elige');
    await Promise.all(offers.map(({ code }, index) => inbound(first, phones[index], `Elegir reserva ${code}`)));
    await inbound(first, phones[0], 'Sí, confirmo');
    expect(await lastReply(offer.conversationId)).toContain('usa el comando y el código');
    expect(await prisma.appointmentSlot.count({ where: { tenantId: first.tenantId, bookedAt: { not: null } } })).toBe(0);
    const ids = [randomUUID(), randomUUID()];
    await Promise.all(offers.map(({ code }, index) => inbound(first, phones[index], `Confirmar reserva ${code}`, ids[index])));
    const slot = await prisma.appointmentSlot.findFirstOrThrow({ where: { tenantId: first.tenantId, id: slotId } });
    expect(slot.bookedAt).not.toBeNull();
    const winner = offers.findIndex((entry) => entry.conversationId === slot.bookedConversationId);
    expect(winner).toBeGreaterThanOrEqual(0);
    const { code, conversationId } = offers[winner];
    const agenda = await app.inject({ method: 'GET', url: slotsUrl, headers: first.headers });
    expect(agenda.json()).toEqual([expect.objectContaining({ bookedConversationId: conversationId })]);
    expect(await lastReply(conversationId)).toContain('Tu cita está confirmada');
    expect(await lastReply(offers[1 - winner].conversationId)).toContain('no hay citas disponibles');
    expect(await inbound(first, phones[winner], `Confirmar reserva ${code}`, ids[winner])).toEqual({ duplicate: true });
    await inbound(first, phones[winner], `Confirmar reserva ${code}`);
    expect(await lastReply(conversationId)).toContain(`Código de reserva: ${code}`);
    expect(await prisma.appointmentSlot.count({ where: { tenantId: first.tenantId, bookedAt: { not: null } } })).toBe(1);
    expect(await prisma.order.count({ where: { tenantId: first.tenantId } })).toBe(0);
    expect(await prisma.payment.count({ where: { tenantId: first.tenantId } })).toBe(0);
  });

  it('requires a fresh offer after a price change and honors an operator pause', async () => {
    const created = await createSlot(second, at(4));
    expect(created.statusCode).toBe(201);
    const phone = '51900000103';
    const { conversationId, code } = await getOffer(second, phone);
    await inbound(second, phone, `Elegir reserva ${code}`);
    await prisma.product.updateMany({
      where: { id: second.service.id, tenantId: second.tenantId }, data: { basePriceCents: 9000 },
    });
    await inbound(second, phone, `Confirmar reserva ${code}`);
    const refreshed = await lastReply(conversationId);
    expect(refreshed).toContain('próximos horarios');
    const freshCode = /Elegir reserva ([A-F0-9]{8})/.exec(refreshed)?.[1];
    expect(freshCode).toBeDefined();
    expect(freshCode).not.toBe(code);
    await inbound(second, phone, `Elegir reserva ${freshCode}`);
    expect((await app.inject({
      method: 'PATCH', url: `/api/v1/conversations/${conversationId}`, headers: second.headers,
      payload: { agentEnabled: false },
    })).statusCode).toBe(200);
    await inbound(second, phone, `Confirmar reserva ${freshCode}`);
    expect(await prisma.appointmentSlot.count({ where: { tenantId: second.tenantId, bookedAt: { not: null } } })).toBe(0);
    expect(await lastReply(conversationId)).toContain('Para confirmar la cita');
  });

  it('moves a booking once, keeps its reference and reconciles cancellations in WhatsApp', async () => {
    const phones = ['51900000104', '51900000105'];
    const bookings = [];
    for (const [index, phone] of phones.entries()) {
      const created = await createSlot(first, at(5 + index));
      expect(created.statusCode).toBe(201);
      const offer = await getOffer(first, phone);
      await inbound(first, phone, `Elegir reserva ${offer.code}`);
      await inbound(first, phone, `Confirmar reserva ${offer.code}`);
      expect(await lastReply(offer.conversationId)).toContain('Tu cita está confirmada');
      bookings.push({ ...offer, phone, slotId: created.json().id });
    }
    const targetResponse = await createSlot(first, at(7));
    const otherTargetResponse = await createSlot(second, at(7));
    expect(targetResponse.statusCode).toBe(201);
    expect(otherTargetResponse.statusCode).toBe(201);
    const target = targetResponse.json();
    const alternate = otherTargetResponse.json();
    const change = (business: typeof first, id: string, action: 'reschedule' | 'cancel', targetSlotId?: string) =>
      app.inject({
        method: 'POST', url: `${slotsUrl}/${id}/${action}`, headers: business.headers,
        ...(targetSlotId ? { payload: { targetSlotId } } : {}),
      });
    const optionsUrl = `${slotsUrl}/${bookings[0].slotId}/reschedule-options`;
    expect((await app.inject({ method: 'GET', url: optionsUrl, headers: second.headers })).statusCode).toBe(404);
    const options = await app.inject({ method: 'GET', url: optionsUrl, headers: first.headers });
    expect(options.json()).toEqual([expect.objectContaining({ id: target.id })]);
    expect((await change(first, bookings[0].slotId, 'reschedule', alternate.id)).statusCode).toBe(409);

    const attempts = await Promise.all(bookings.map((booking) => change(first, booking.slotId, 'reschedule', target.id)));
    expect(attempts.map((response) => response.statusCode).sort()).toEqual([204, 409]);
    const winnerIndex = attempts.findIndex((response) => response.statusCode === 204);
    const winner = bookings[winnerIndex];
    const loser = bookings[1 - winnerIndex];
    const getSlot = (id: string) => prisma.appointmentSlot.findFirstOrThrow({
      where: { id, tenantId: first.tenantId },
    });
    const moved = await getSlot(winner.slotId);
    expect(moved).toMatchObject({ rescheduledToId: target.id, releasedByUserId: first.user.id });
    expect(await getSlot(loser.slotId)).toMatchObject({ releasedAt: null, rescheduledToId: null });
    expect(await getSlot(target.id)).toMatchObject({
      bookingCode: winner.code.toLowerCase(), bookedConversationId: winner.conversationId,
      bookedPriceCents: 8000,
    });
    expect((await change(first, winner.slotId, 'reschedule', target.id)).statusCode).toBe(204);
    await inbound(first, loser.phone, `Consultar reserva ${winner.code}`);
    expect(await lastReply(loser.conversationId)).toContain('No encontré una cita confirmada');
    await inbound(first, winner.phone, `Consultar reserva ${winner.code}`);
    const newDate = new Intl.DateTimeFormat('es-PE', {
      dateStyle: 'full', timeStyle: 'short', timeZone: target.timeZone,
    }).format(new Date(target.startsAt));
    expect(await lastReply(winner.conversationId)).toContain(newDate);

    expect((await change(second, target.id, 'cancel')).statusCode).toBe(404);
    expect((await change(first, winner.slotId, 'cancel')).statusCode).toBe(409);
    expect((await change(first, target.id, 'cancel')).statusCode).toBe(204);
    expect((await change(first, target.id, 'cancel')).statusCode).toBe(204);
    expect((await createSlot(first, target.startsAt)).statusCode).toBe(201);
    await inbound(first, winner.phone, `Consultar reserva ${winner.code}`);
    expect(await lastReply(winner.conversationId)).toContain('está cancelada');
    expect(await prisma.order.count({ where: { tenantId: first.tenantId } })).toBe(0);
  });

  it('allows parallel bookings with distinct professionals and preserves the chosen professional', async () => {
    const business = await createBusiness();
    const addProfessional = (owner: typeof business, displayName: string) => app.inject({
      method: 'POST', url: `${slotsUrl}/professionals`, headers: owner.headers, payload: { displayName },
    });
    const firstProfessional = await addProfessional(business, 'Ana Luz');
    const secondProfessional = await addProfessional(business, 'Lucía Mar');
    const foreignProfessional = await addProfessional(second, 'Ana Luz');
    for (const response of [firstProfessional, secondProfessional, foreignProfessional]) expect(response.statusCode).toBe(201);
    expect((await addProfessional(business, '  Ána  Luz  ')).statusCode).toBe(409);

    const create = (professionalId?: string) => app.inject({
      method: 'POST', url: slotsUrl, headers: business.headers,
      payload: { channelId: business.channel.id, productId: business.service.id, startsAt, professionalId },
    });
    const startsAt = at(10);
    const anaId = firstProfessional.json().id;
    const luciaId = secondProfessional.json().id;
    expect((await create(foreignProfessional.json().id)).statusCode).toBe(404);
    const slots = await Promise.all([create(anaId), create(anaId), create(luciaId)]);
    expect(slots.map((slot) => slot.statusCode).sort()).toEqual([201, 201, 409]);
    expect((await create()).statusCode).toBe(409);

    const phone = '51900000106';
    const { conversationId } = await inbound(business, phone, 'Reservar');
    const offers = await lastReply(conversationId);
    expect(offers).toContain('Ana Luz');
    const code = /Lucía Mar[^\n]+Elegir reserva ([A-F0-9]{8})/.exec(offers)?.[1];
    expect(code).toBeDefined();
    await inbound(business, phone, `Elegir reserva ${code}`);
    await inbound(business, phone, `Confirmar reserva ${code}`);
    expect(await lastReply(conversationId)).toContain('Lucía Mar');
    const reserved = await prisma.appointmentSlot.findFirstOrThrow({
      where: { tenantId: business.tenantId, bookedConversationId: conversationId },
    });
    expect(reserved.professionalId).toBe(luciaId);
    const options = await app.inject({
      method: 'GET', url: `${slotsUrl}/${reserved.id}/reschedule-options`, headers: business.headers,
    });
    expect(options.json()).toEqual([]);
  });
});
