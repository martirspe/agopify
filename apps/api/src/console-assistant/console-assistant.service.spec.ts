import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ConsoleAssistantService } from './console-assistant.service';
import { firstPlanWith, PLAN_CATALOG } from '../billing/plan-catalog';

describe('ConsoleAssistantService', () => {
  const userId = 'user-1';
  const tenantId = 'tenant-1';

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
    ['¿Quién es Spiderman?', 'Ese tema queda fuera de mi especialidad.'],
    ['¿Quién es Bulma?', '¿Qué te gustaría resolver sobre tus ventas con Agopify?'],
    ['Tengo 20 productos y 40 chats al mes', PLAN_CATALOG[0]!.name],
    ['Tengo 80 productos y necesito una tienda web', firstPlanWith('store')!.name],
    ['Tengo 9000 chats al mes', 'a medida'],
    ['¿Cómo funciona el Vendedor IA de Agopify?', 'WhatsApp e Instagram'],
    ['¿Cómo funciona Ago Atención?', 'WhatsApp e Instagram'],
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
