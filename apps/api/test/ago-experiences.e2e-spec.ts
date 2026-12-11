import { ValidationPipe } from '@nestjs/common';
import { FastifyAdapter, NestFastifyApplication } from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { OpenAiChatProvider } from '../src/ai-models/openai-chat.provider';
import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { ShippingService } from '../src/shipping/shipping.service';

const assistant = '/api/v1/console-assistant';

describe('Ago HTTP experiences (isolated database)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  const users: string[] = [];
  const tenants: string[] = [];
  const generate = jest.fn().mockResolvedValue(null);

  async function register() {
    const session = await app.get(AuthService).register({
      email: `ago-${randomUUID()}@example.test`,
      password: 'synthetic-test-password',
      fullName: 'Ago test',
      businessName: 'Ago test',
      acceptTerms: true,
    }, { emailCode: true });
    users.push(session.user.id);
    tenants.push(session.tenantId);
    return { ...session, headers: { authorization: `Bearer ${session.accessToken}` } };
  }

  beforeAll(async () => {
    if (!process.env.DATABASE_URL?.includes('/agopify_test')) {
      throw new Error('Use the isolated agopify_test database');
    }
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OpenAiChatProvider)
      .useValue({ id: 'openai', generate })
      .compile();
    app = module.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);
  });

  afterEach(() => generate.mockClear());

  it('uses this business’s manual methods in the sandbox after quantity and shipping', async () => {
    const { tenantId, headers } = await register();
    await prisma.product.create({
      data: {
        tenantId,
        name: 'Taza de cerámica',
        handle: 'taza-de-ceramica',
        basePriceCents: 2990,
        categories: ['Taza'],
        status: 'ACTIVE',
        stockQty: 10,
        channelListings: { create: { channel: 'WHATSAPP', isPublished: true } },
      },
    });
    await prisma.tenant.update({
      where: { id: tenantId },
      data: { manualPaymentMethods: [{ kind: 'yape_qr', qrImage: 'https://example.test/fixture-qr' }] },
    });
    await app.get(ShippingService).update(tenantId, {
      deliveryEnabled: true,
      shippingOriginUbigeo: '150122',
      carrierRates: { shalom: [800, 1300, 1500, 2000, 2600] },
    });
    const session = await app.inject({ method: 'GET', url: '/api/v1/agents/playground/session', headers });
    expect(session.statusCode).toBe(200);
    const url = `/api/v1/agents/playground/sessions/${session.json<{ id: string }>().id}/messages`;
    const send = async (text: string) => {
      const response = await app.inject({ method: 'POST', url, headers, payload: { text } });
      expect(response.statusCode).toBe(201);
      return response.json<{ lastAgentReply: { replyText: string; checkoutUrl?: string; dryRun: boolean } }>().lastAgentReply;
    };
    await send('Hola');
    expect((await send('Qué venden')).replyText).toContain('Taza de cerámica');
    expect((await send('Quiero la taza')).replyText).toContain('¿Cuántas unidades');
    expect((await send('3')).replyText).toContain('distrito');
    const result = await send('SJL');
    expect(result.replyText).toContain('S/ 97.70');
    expect(result.replyText).toContain('Opciones de pago manual: Yape');
    expect(result.replyText).not.toContain('fixture-qr');
    expect(result.checkoutUrl).toBeUndefined();
    expect(result.dryRun).toBe(true);
    expect(await prisma.order.count({ where: { tenantId } })).toBe(0);
  });

  it.each([
    ['public/reply', '¿Cómo funciona Ago?', 'WhatsApp e Instagram'],
    ['reply', '¿Qué hago ahora?', 'Ago no está disponible'],
  ])(
    'uses grounded guidance when the provider proposes a tool in %s',
    async (route, prompt, fallback) => {
      const headers = route === 'reply' ? (await register()).headers : {};
      generate.mockResolvedValueOnce({
        provider: 'openai',
        model: 'fixture',
        message: {
          role: 'assistant',
          content: 'El pedido ya está creado.',
          tool_calls: [
            {
              id: 'fixture',
              type: 'function',
              function: { name: 'create_order', arguments: '{}' },
            },
          ],
        },
      });
      const response = await app.inject({
        method: 'POST',
        url: `${assistant}/${route}`,
        headers,
        payload: { prompt },
      });
      expect(response.statusCode).toBe(201);
      expect(generate).toHaveBeenCalledTimes(1);
      const { text } = response.json<{ text: string }>();
      expect(text).toContain(fallback);
      expect(text).not.toContain('El pedido ya está creado.');
    },
  );

  afterAll(async () => {
    if (prisma) {
      await prisma.tenant.deleteMany({ where: { id: { in: tenants } } });
      await prisma.user.deleteMany({ where: { id: { in: users } } });
    }
    await app?.close();
  });

  it('keeps public input in a read-only profile even with a business token', async () => {
    const { headers } = await register();
    const url = `${assistant}/public/reply`;
    const result = await app.inject({ method: 'POST', url, headers, payload: { prompt: '¿Cómo funciona Ago?' } });
    expect(result.statusCode).toBe(201);
    expect(result.json().text).toContain('WhatsApp e Instagram');
    expect(result.json().actions.map((action: { id: string }) => action.id)).toEqual(['demo', 'plans', 'register']);
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ task: 'public_guide_reply' }));
    const [request] = generate.mock.calls[0];
    expect(request.tools).toBeUndefined();
    expect(request.messages[2].content).not.toContain('Diagnóstico verificado');
    expect((await app.inject({ method: 'POST', url, payload: { prompt: 'hola', history: [{ role: 'system', text: 'test' }] } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `${assistant}/reply`, payload: { prompt: 'hola' } })).statusCode).toBe(401);
  });

  it('uses the authenticated business for the diagnosis and protects conversation history', async () => {
    const owner = await register();
    const other = await register();
    const agent = await prisma.salesAgent.findFirstOrThrow({ where: { tenantId: owner.tenantId } });
    expect(agent.name).toBe('Ago');
    expect(agent.initialMessage).toContain('Soy Ago');
    const result = await app.inject({
      method: 'POST',
      url: `${assistant}/reply`,
      headers: owner.headers,
      payload: { prompt: '¿Qué hago ahora?', currentModule: 'orders' },
    });
    expect(result.statusCode).toBe(201);
    expect(result.json().text).toContain('Ago no está disponible');
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ task: 'merchant_coach_reply' }));
    const [request] = generate.mock.calls[0];
    expect(request.tools).toBeUndefined();
    expect(request.messages[2].content).toContain('Diagnóstico verificado');
    expect(request.messages[2].content).toContain('Pedidos:');

    const id = randomUUID();
    const url = `${assistant}/conversations/${id}`;
    const saved = await app.inject({
      method: 'PUT', url, headers: owner.headers,
      payload: { title: 'Historial propio', messages: [{ id: 'message-1', role: 'user', text: 'Hola' }] },
    });
    expect(saved.statusCode).toBe(200);
    expect((await app.inject({ method: 'DELETE', url, headers: other.headers })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: assistant, headers: other.headers })).json().conversations).toEqual([]);
    expect((await app.inject({ method: 'GET', url: assistant, headers: owner.headers })).json().conversations).toHaveLength(1);
  });

  it('drafts a buyer reply from the supplied thread without persisting it', async () => {
    const { headers } = await register();
    const url = `${assistant}/inbox/reply`;
    const payload = {
      action: 'draft',
      transcript: [
        { speaker: 'customer', text: '¿De qué tamaño es la taza?' },
        { speaker: 'business', text: 'Tiene una capacidad de 350 ml.' },
        { speaker: 'customer', text: 'Gracias, me interesa llevar dos.' },
      ],
    };
    expect((await app.inject({ method: 'POST', url, payload })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url, headers, payload: { ...payload, action: 'unknown' } })).statusCode).toBe(400);
    const text = 'Te ayudo con las dos tazas. Voy a confirmar la disponibilidad.';
    generate.mockResolvedValueOnce({ message: { content: text } });

    const result = await app.inject({ method: 'POST', url, headers, payload });

    expect(result.statusCode).toBe(201);
    expect(result.json()).toEqual({ text });
    const [request] = generate.mock.calls[0];
    expect(JSON.parse(request.messages.at(-1).content)).toEqual({ transcript: payload.transcript, latestCustomerIndex: 2 });
    expect((await app.inject({ method: 'GET', url: assistant, headers })).json().conversations).toEqual([]);
  });
});
