import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConsoleAssistantService } from './console-assistant.service';
import { firstPlanWith, PLAN_CATALOG } from '../billing/plan-catalog';

describe('ConsoleAssistantService', () => {
  const userId = 'user-1';
  const tenantId = 'tenant-1';

  it('reuses the catalog count after a channel question when the visitor returns to plans', async () => {
    const { service } = setup();
    const history = [
      { role: 'user' as const, text: 'Tengo 80 productos' },
      { role: 'assistant' as const, text: '¿Cuántas conversaciones nuevas recibes al mes?' },
      { role: 'user' as const, text: '¿Cómo funciona Instagram?' },
      { role: 'assistant' as const, text: 'Ago puede responder consultas en Instagram.' },
    ];
    const reply = await service.publicReply({ prompt: '¿Qué plan me recomiendas con 600 conversaciones al mes?', history });
    expect(reply.text).toContain('80 productos, 600 chats');
    expect(reply.text).not.toContain('¿Cuántos productos');
  });

  it('guides setup and opens the test once the profile is ready without a model call', async () => {
    const { service, models, prisma } = setup();
    prisma.product.count.mockResolvedValue(1);
    prisma.salesAgent.findMany.mockResolvedValue([{ companyDescription: 'Catálogo de cursos', initialMessage: 'Hola, soy Ago' }]);
    const first = await service.reply(userId, tenantId, { prompt: '¿Qué me falta para empezar?' });
    expect(first.actions[0]?.id).toBe('channel');
    const next = await service.reply(userId, tenantId, {
      prompt: '¿Cómo puedo probar Ago?',
      history: [{ role: 'assistant', text: first.text }],
    });
    expect(next.actions[0]?.link).toBe('/seller/profile');
    expect(models.generate).not.toHaveBeenCalled();
  });

  function setup(overrides?: {
    preference?: { memoryEnabled: boolean } | null;
    conversations?: Array<{
      id: string;
      title: string;
      messages: unknown;
      updatedAt: Date;
      userId?: string;
      tenantId?: string;
    }>;
  }) {
    const preference = overrides?.preference ?? null;
    const conversations = overrides?.conversations ?? [];
    const prisma = {
      tenant: { findUnique: jest.fn().mockResolvedValue({ name: 'Mi negocio' }) },
      product: { count: jest.fn().mockResolvedValue(0) },
      salesAgent: { findMany: jest.fn().mockResolvedValue([]) },
      channel: { count: jest.fn().mockResolvedValue(0) },
      playgroundSession: { count: jest.fn().mockResolvedValue(0) },
      consoleAssistantPreference: {
        findUnique: jest.fn().mockResolvedValue(preference),
        upsert: jest.fn().mockImplementation(({ create, update }) =>
          Promise.resolve({ memoryEnabled: update?.memoryEnabled ?? create.memoryEnabled }),
        ),
      },
      consoleAssistantConversation: {
        findMany: jest.fn().mockResolvedValue(conversations),
        findFirst: jest.fn().mockResolvedValue(conversations[0] ? { id: conversations[0].id } : null),
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: data.id,
            title: data.title,
            messages: data.messages,
            updatedAt: new Date('2026-01-02T00:00:00.000Z'),
          }),
        ),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            id: conversations[0]!.id,
            title: data.title,
            messages: data.messages ?? conversations[0]!.messages,
            updatedAt: new Date('2026-01-03T00:00:00.000Z'),
          }),
        ),
        deleteMany: jest.fn().mockResolvedValue({ count: conversations.length ? 1 : 0 }),
        count: jest.fn().mockResolvedValue(conversations.length),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };

    const models = { generate: jest.fn().mockResolvedValue(null) };
    const service = new ConsoleAssistantService(prisma as never, models as never);
    return { service, prisma, models };
  }

  it('uses a shared identity and keeps public requests independent of workspace data', async () => {
    const { service, prisma, models } = setup();
    const dto = { prompt: '  ¿Qué puedo hacer?  ' };

    await service.publicReply(dto);
    expect(prisma.tenant.findUnique).not.toHaveBeenCalled();
    expect(prisma.product.count).not.toHaveBeenCalled();
    expect(prisma.consoleAssistantConversation.findMany).not.toHaveBeenCalled();

    await service.reply(userId, tenantId, { ...dto, currentModule: 'orders' });
    const [publicRequest, workspaceRequest] = models.generate.mock.calls.map(([request]) => request);
    expect(publicRequest).toMatchObject({ task: 'public_guide_reply', totalTimeoutMs: 13000 });
    expect(workspaceRequest).toMatchObject({ task: 'merchant_coach_reply', totalTimeoutMs: 13000 });
    expect(publicRequest.tools).toBeUndefined();
    expect(workspaceRequest.tools).toBeUndefined();
    expect(publicRequest.messages[0]).toEqual(workspaceRequest.messages[0]);
    expect(publicRequest.messages[0].content).toContain('Eres Ago');
    const publicKnowledge = JSON.parse(publicRequest.messages[2].content);
    expect(publicKnowledge.plans.length).toBeGreaterThan(0);
    expect(publicKnowledge.product.store).toContain(firstPlanWith('store')!.name);
    expect(workspaceRequest.messages[2].content).toContain('Diagnóstico verificado: 1/5');
    expect(workspaceRequest.messages[2].content).toContain('Pedidos:');
    expect(publicRequest.messages[2].content).not.toContain('Diagnóstico verificado');
    expect(workspaceRequest.messages.at(-1)).toEqual({ role: 'user', content: '¿Qué puedo hacer?' });
    expect(prisma.tenant.findUnique).toHaveBeenCalledWith({
      where: { id: tenantId },
      select: { name: true, onboardingOfferKind: true },
    });
  });

  it.each([
    ['¡Dale!', 'Aclara cuáles son las opciones'],
    ['Mejor no', 'Respeta el rechazo'],
    ['La última', 'Retoma la opción elegida'],
    ['La tercera', 'Aclara cuáles son las opciones'],
  ])('uses the shared reading of %s without granting access to tools', async (prompt, expected) => {
    const { service, models } = setup();
    const previous = '¿Prefieres organizar el catálogo o conectar el canal primero?';
    await service.reply(userId, tenantId, { prompt, history: [{ role: 'assistant', text: previous }] });
    const [request] = models.generate.mock.calls[0];
    expect(request.tools).toBeUndefined();
    expect(request.messages[1].content).toContain(expected);
    expect(request.messages.filter((entry: { role: string }) => entry.role === 'system').map(
      (entry: { content: string }) => entry.content,
    ).join('\n')).not.toContain(previous);
    expect(request.messages.at(-2)).toEqual({ role: 'assistant', content: previous });
  });

  it('does not interpret a new request as a choice from an earlier reply', async () => {
    const { service, models } = setup();
    await service.reply(userId, tenantId, {
      prompt: 'Primero explícame cómo conectar WhatsApp',
      history: [{ role: 'assistant', text: '¿Prefieres ver el catálogo o los planes?' }],
    });
    expect(models.generate.mock.calls[0][0].messages[1].content).not.toContain('Retoma la opción elegida');
  });

  it('uses the order of a numbered list in the console', async () => {
    const { service, models } = setup();
    await service.reply(userId, tenantId, {
      prompt: 'La última',
      history: [{ role: 'assistant', text: '1. Cargar catálogo\n2. Revisar stock\n3. Conectar el canal\n¿Cuál prefieres?' }],
    });
    expect(models.generate.mock.calls[0][0].messages[1].content).toContain('opción número 3');
  });

  it.each([
    ['taza de cerámica', '¿De qué tamaño es?', 'Tiene una capacidad de 350 ml.', 'Te ayudo con las dos tazas. Voy a confirmar la disponibilidad.'],
    ['asesoría de inglés', '¿Cuánto dura la sesión?', 'Cada sesión dura 45 minutos.', 'Te ayudo con las dos sesiones. Voy a confirmar los horarios disponibles.'],
  ])('grounds inbox drafts in the latest customer turn for %s', async (offer, question, answer, draft) => {
    const { service, models, prisma } = setup();
    models.generate.mockResolvedValue({ message: { content: draft } });
    const transcript = [
      { speaker: 'customer' as const, text: `${offer}. ${question}` },
      { speaker: 'business' as const, text: answer },
      { speaker: 'customer' as const, text: 'Gracias, me interesa llevar dos.' },
    ];

    await expect(service.inboxReply({ action: 'draft', transcript })).resolves.toEqual({ text: draft });
    const [request] = models.generate.mock.calls[0];
    expect(request).toMatchObject({ temperature: 0.1, maxTokens: 180 });
    expect(request.messages.slice(0, -1).every((message: { role: string }) => message.role === 'system')).toBe(true);
    expect(request.messages[1].content).toContain('Escribe como el negocio, directamente al cliente');
    expect(request.messages[1].content).toContain('Conserva el producto, la variante y la cantidad');
    expect(JSON.parse(request.messages.at(-1).content)).toEqual({ transcript, latestCustomerIndex: 2 });
    expect(prisma.tenant.findUnique).not.toHaveBeenCalled();
    expect(prisma.consoleAssistantConversation.findMany).not.toHaveBeenCalled();
  });

  it.each([
    'Para completar tu compra, revisa que el precio y stock estén correctos en el catálogo y define las formas de entrega o recojo.',
    'Respuesta sugerida: Te ayudo con las dos unidades.',
    '¿Prefieres entrega? ¿Qué distrito?',
    'SIN_BORRADOR',
    'x'.repeat(261),
  ])('withholds unsuitable inbox drafts', async (content) => {
    const { service, models } = setup();
    models.generate.mockResolvedValue({ message: { content } });
    await expect(service.inboxReply({
      action: 'draft', transcript: [{ speaker: 'customer', text: 'Me interesa llevar dos.' }],
    })).resolves.toEqual({ text: null });
  });

  it('answers an operator question from the thread without using buyer draft instructions', async () => {
    const { service, models } = setup();
    models.generate.mockResolvedValue({ message: { content: 'Pidió dos unidades. Falta verificar disponibilidad.' } });
    const transcript = [
      { speaker: 'customer' as const, text: 'Me interesa llevar dos.' },
      { speaker: 'business' as const, text: 'Voy a verificar la disponibilidad.' },
    ];
    const question = '¿Qué quedó pendiente?';
    await expect(service.inboxReply({ action: 'question', transcript, question })).resolves.toEqual({
      text: 'Pidió dos unidades. Falta verificar disponibilidad.',
    });
    const [request] = models.generate.mock.calls[0];
    expect(request.messages[1].content).toContain('Responde al operador');
    expect(JSON.parse(request.messages.at(-1).content)).toEqual({ transcript, latestCustomerIndex: 0, question });
  });

  it.each([
    ['¿Quién es Spiderman?', 'Ese tema queda fuera de mi especialidad.'],
    ['¿Quién es Bulma?', '¿Qué te gustaría resolver sobre tus ventas con Agopify?'],
    ['Tengo 20 productos y 40 chats al mes', PLAN_CATALOG[0]!.name],
    ['Tengo 80 productos y necesito una tienda web', firstPlanWith('store')!.name],
    ['Tengo 9000 chats al mes', 'a medida'],
    ['¿Cómo funciona el Vendedor IA de Agopify?', 'WhatsApp e Instagram'],
    ['¿Cómo funciona Ago?', 'WhatsApp e Instagram'],
    ['¿Cómo puedo crear mi tienda web con Agopify?', firstPlanWith('store')!.name],
    ['¿Cómo puedo automatizar mis ventas con Agopify?', 'variantes, precios y stock'],
    ['¿Qué planes tiene Agopify y en qué se diferencian?', PLAN_CATALOG[0]!.priceLabel],
  ])('answers the public suggestion when the model is unavailable: %s', async (prompt, expected) => {
    const { service } = setup();
    const reply = await service.publicReply({ prompt });
    expect(reply.text).toContain(expected);
  });

  it('declines unrelated questions even after a commercial exchange and allows a relevant product reference', async () => {
    const { service, models } = setup();
    const history = [{ role: 'user' as const, text: '¿Cómo vendo por WhatsApp?' }];
    const unrelated = await service.publicReply({ prompt: '¿Quién es Spiderman?', history });
    expect(unrelated.actions).toEqual([]);
    expect(models.generate).not.toHaveBeenCalled();
    await service.publicReply({ prompt: 'Vendo disfraces de Spiderman. ¿Cómo organizo las tallas en el catálogo?' });
    expect(models.generate).toHaveBeenCalledTimes(1);
  });

  it('uses numeric follow-ups to compare the combined product and chat requirements', async () => {
    const { service } = setup();
    const history: Array<{ role: 'assistant' | 'user'; text: string }> = [];
    for (const prompt of ['¿Qué plan me conviene?', '80']) {
      const reply = await service.publicReply({ prompt, history });
      history.push({ role: 'user', text: prompt }, { role: 'assistant', text: reply.text });
    }
    const reply = await service.publicReply({ prompt: '30', history });
    expect(reply.text).toContain('80 productos, 30 chats');
    expect(reply.text).toContain(firstPlanWith('store')!.name);
  });

  it('continues the reported conversation through a plan choice without the model', async () => {
    const { service, models } = setup();
    const history: Array<{ role: 'assistant' | 'user'; text: string }> = [
      { role: 'user', text: 'Quiero saber como ayuda esto a mi negocio' },
      { role: 'assistant', text: 'Ago atiende a tus clientes con tu catálogo. ¿Quieres saber qué plan se ajusta mejor a tu volumen de ventas o qué canales usas para vender?' },
    ];
    const ask = async (prompt: string) => {
      const reply = await service.publicReply({ prompt, history });
      history.push({ role: 'user', text: prompt }, { role: 'assistant', text: reply.text });
      return reply.text;
    };
    expect(await ask('Si quiero saber')).toContain('¿Por cuál prefieres empezar?');
    expect(await ask('1ro')).toContain('¿Cuántos productos');
    expect(await ask('80')).toContain('conversaciones nuevas recibes al mes');
    expect(await ask('20 conversaciones al día')).not.toContain('¿Cuántas');
    expect(await ask('600')).toContain('80 productos, 600 chats');
    expect(models.generate).not.toHaveBeenCalled();
  });

  it.each([
    ['La primera', 'puede responder consultas'],
    ['La segunda', '¿Cuántos productos'],
    ['La tercera', '¿Por cuál prefieres empezar?'],
  ])('resolves %s against the order in the previous public offer', async (prompt, expected) => {
    const { service, models } = setup();
    const response = await service.publicReply({
      prompt,
      history: [{ role: 'assistant', text: '¿Quieres que te explique los canales o que comparemos los planes?' }],
    });
    expect(response.text).toContain(expected);
    expect(models.generate).not.toHaveBeenCalled();
  });

  it.each(['Vendo accesorios para mascotas', 'Vendo cursos de fotografía'])(
    'uses the last offer and stops prompting when the visitor lacks a number (%s)',
    async (business) => {
      const { service, models } = setup();
      const history: Array<{ role: 'assistant' | 'user'; text: string }> = [
        { role: 'user', text: business },
        { role: 'assistant', text: '¿Quieres que te recomiende un plan?' },
      ];
      const reply = await service.publicReply({ prompt: 'Sí, por favor', history });
      expect(reply.text).toContain('¿Cuántos productos');
      history.push({ role: 'user', text: 'Sí, por favor' }, { role: 'assistant', text: reply.text });
      const unsure = await service.publicReply({ prompt: 'No lo sé', history });
      expect(unsure.text).not.toContain('¿');
      expect(unsure.actions[0]?.id).toBe('plans');
      expect(models.generate).not.toHaveBeenCalled();
    },
  );

  it('keeps the new information when the model repeats its closing question', async () => {
    const { service, models } = setup();
    models.generate.mockResolvedValue({ message: { content: 'Puedes tomar la atención desde la consola. ¿Quieres saber más?' } });
    const reply = await service.publicReply({
      prompt: 'Sí, quiero saber más',
      history: [
        { role: 'user', text: 'Vendo por Instagram' },
        { role: 'assistant', text: 'Ago puede atender consultas. ¿Quieres saber más?' },
      ],
    });
    expect(reply.text).toBe('Puedes tomar la atención desde la consola.');
  });

  it('offers the demo for a shoe shop and a scoped setup handoff for WooCommerce', async () => {
    const { service } = setup();
    const demo = await service.publicReply({ prompt: 'Vendo zapatillas, ¿cómo me ayudaría?' });
    expect(demo.text).toContain('zapatillas en mi talla');
    expect(demo.text).toContain('catálogo ficticio');
    expect(demo.text).toMatch(/Ago: ¿Qué talla usas\?\nCliente: La 40\.\nAgo: La Urbana en talla 40 está disponible/);
    expect(demo.text).toMatch(/S\/ 189\.00 con retiro en tienda\?\nCliente: Sí, confirmo\.\nAgo: Aquí tienes el enlace de pago de demostración/);
    expect(demo.actions[0]?.link).toBe('/#demo');
    const guide = await service.publicReply({ prompt: 'Tengo WooCommerce y quiero vender por WhatsApp' });
    expect(guide.actions[0]?.link).toBe('/auth/register?redirect=%2F%3Fago%3Dintegration');
  });

  it('continues the sales example when the visitor asks if that is all', async () => {
    const { service } = setup();
    const demo = await service.publicReply({ prompt: 'Vendo zapatos, ¿cómo me ayudaría?' });
    const followUp = await service.publicReply({
      prompt: '¿Eso es todo?',
      history: [{ role: 'assistant', text: demo.text }],
    });
    expect(followUp.text).toContain('estado del pago');
    expect(followUp.actions[0]?.link).toBe('/#demo');
  });

  it('acknowledges interest in the Magento setup guide and suggests a relevant next step', async () => {
    const { service } = setup();
    const guide = await service.publicReply({ prompt: 'En Magento' });
    const reply = await service.publicReply({
      prompt: '¡Interesante!',
      history: [{ role: 'user', text: 'En Magento' }, { role: 'assistant', text: guide.text }],
    });
    expect(reply.text).toContain('¿Empezamos por la importación?');
    const setupReply = await service.publicReply({
      prompt: '¿Por dónde empiezo?',
      history: [{ role: 'user', text: 'Tengo mi catálogo en Magento' }],
    });
    expect(setupReply.actions[0]?.id).toBe('integration');
  });

  it('builds a tenant-scoped readiness diagnosis and keeps actionable links server-owned', async () => {
    const { service, prisma } = setup();
    const readiness = await service.getReadiness(tenantId);
    expect(readiness.completed).toBe(1);
    expect(readiness.steps.map((step) => step.id)).toEqual(['business', 'catalog', 'seller', 'channel', 'test']);
    expect(readiness.steps[1]?.action.link).toBe('/products');
    expect(prisma.product.count).toHaveBeenCalledWith({ where: { tenantId, status: 'ACTIVE' } });
    expect(prisma.channel.count).toHaveBeenCalledWith({ where: { tenantId, healthStatus: 'CONNECTED' } });
  });

  it('returns default memory and empty history when nothing is stored', async () => {
    const { service } = setup();
    await expect(service.getState(userId, tenantId)).resolves.toEqual({
      memoryEnabled: true,
      conversations: [],
    });
  });

  it('maps stored conversations for the current user and tenant', async () => {
    const { service } = setup({
      preference: { memoryEnabled: false },
      conversations: [
        {
          id: 'c-10000001',
          title: 'Portada',
          messages: [{ id: 'm1', role: 'user', text: 'Hola' }],
          updatedAt: new Date('2026-01-01T12:00:00.000Z'),
        },
      ],
    });
    const state = await service.getState(userId, tenantId);
    expect(state.memoryEnabled).toBe(false);
    expect(state.conversations).toEqual([
      {
        id: 'c-10000001',
        title: 'Portada',
        updatedAt: Date.parse('2026-01-01T12:00:00.000Z'),
        messages: [{ id: 'm1', role: 'user', text: 'Hola' }],
      },
    ]);
  });

  it('rejects empty conversation upserts', async () => {
    const { service } = setup();
    await expect(
      service.upsertConversation(userId, tenantId, 'c-10000001', {
        title: 'Vacía',
        messages: [],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates a conversation owned by the caller', async () => {
    const { service, prisma } = setup();
    const row = await service.upsertConversation(userId, tenantId, 'c-10000001', {
      title: 'Portada',
      messages: [{ id: 'm1', role: 'user', text: 'Hola' }],
    });
    expect(prisma.consoleAssistantConversation.create).toHaveBeenCalled();
    expect(row.id).toBe('c-10000001');
    expect(row.messages[0]?.text).toBe('Hola');
  });

  it('deletes only when the conversation belongs to the caller', async () => {
    const { service } = setup();
    await expect(service.deleteConversation(userId, tenantId, 'missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
