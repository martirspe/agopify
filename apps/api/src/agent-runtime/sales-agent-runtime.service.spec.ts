import { ConfigService } from '@nestjs/config';
import { KnowledgeService } from '../knowledge/knowledge.service';
import { PrismaService } from '../prisma/prisma.service';
import { buildAgentContext, ConversationTurn } from './conversation-context';
import { describeProduct } from './catalog-reply';
import { SalesAgentRuntimeService } from './sales-agent-runtime.service';
import { CatalogProductView, SalesAgentToolsService } from './sales-agent-tools.service';
import { initialSalesState } from './sales-state';
import { createTestAiModelRouter } from '../ai-models/ai-model.test-utils';

const product: CatalogProductView = {
  id: 'product-1', handle: 'perfume-prueba', name: 'Perfume de prueba',
  descriptionShort: 'Té verde · 200 ml', basePriceCents: 8400, currency: 'PEN',
  categories: [], isAvailable: true, stockUnlimited: false, stockQty: 4,
  stockLabel: '4 en stock', priceLabel: 'S/ 84.00', isService: false,
  productUrl: null, imageUrl: 'https://example.com/product.jpg', variants: [],
};
const closeScript = 'Ante señales de compra, deja de mostrar opciones: confirma cuál se lleva y pide el distrito para calcular el envío. Si duda entre dos, pregunta cuál le gustó más.';

describe('catalog copy for chat', () => {
  it.each([
    ['Café Amazonas', 'Rodríguez de Mendoza Altura (msnm): 1600 Variedad: Typica, Caturra y Bourbon Proceso: Lavado Tueste: Medio Notas: Fruta madura, canela y vainilla',
      'Viene de Rodríguez de Mendoza y tiene notas de fruta madura, canela y vainilla.'],
    ['Café Cuzco', 'Quillabamba Altura (msnm): 1750 Variedad: Typica, Bourbon y Caturra Proceso: Lavado Tueste: Medio Notas: Durazno, caramelo, chocolate y miel',
      'Viene de Quillabamba y tiene notas de durazno, caramelo, chocolate y miel.'],
  ])('reads the notes before shortening the description of %s', (name, descriptionShort, expected) => {
    expect(describeProduct({ ...product, name, descriptionShort, priceLabel: 'S/ 30.00' }))
      .toBe(`${name} por S/ 30.00. ${expected}`);
  });

  it('preserves a regular description without adding punctuation after an ellipsis', () => {
    expect(describeProduct({ ...product, descriptionShort: 'Aroma fresco…' }))
      .toBe('Perfume de prueba por S/ 84.00. Aroma fresco…');
  });
});
const discoverScript = 'Antes de recomendar, descubre la necesidad del cliente y pregunta qué producto busca.';
const history: ConversationTurn[] = [
  { role: 'buyer', text: 'Busco un perfume' },
  { role: 'agent', text: 'Te recomiendo Perfume de prueba.', productIds: [product.id] },
];

describe('sales agent buyer replies', () => {
  let runtime: SalesAgentRuntimeService;
  let tools: SalesAgentToolsService;
  let fetchMock: jest.SpyInstance;
  let findAgent: jest.Mock;
  let aiEnabled: boolean;

  it.each([
    ['Cuidado facial', 65],
    ['Café', 1],
    [null, 12],
  ])('opens a conversation before listing products (%s / %s)', async (category, total) => {
    aiEnabled = true;
    jest.spyOn(tools, 'catalogOverview').mockResolvedValue({
      total,
      categories: category ? [{ label: category, names: [category], count: total }] : [],
      storeUrl: null,
    });
    const showProducts = jest.spyOn(tools, 'browseProducts').mockResolvedValue({
      products: [product], remaining: 0,
    });
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Hola, ¿qué productos tienes?', salesState: initialSalesState(),
    });
    expect(reply.replyText).toBe('¡Hola! 👋 Soy Vendedor, el asistente virtual de nuestra tienda. ¿Buscas algo en particular o prefieres que te muestre algunas opciones?');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(showProducts).not.toHaveBeenCalled();

    const { history: guideHistory } = buildAgentContext([{
      authorType: 'SALES_AGENT', body: reply.replyText, metadata: { tools: reply.tools },
    }]);
    const sample = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Dale', history: guideHistory, salesState: reply.salesState,
    });
    expect(showProducts).toHaveBeenCalledTimes(1);
    expect(sample.replyText).toContain(product.priceLabel);
    expect(sample.replyText).not.toContain('¿Te gustaría hacer el pedido?');
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it('paginates categories only after an explicit request and leaves counts out', async () => {
    const labels = ['Hogar', 'Cocina', 'Oficina', 'Iluminación', 'Jardín', 'Organización'];
    jest.spyOn(tools, 'catalogOverview').mockResolvedValue({
      total: 24, categories: labels.map((label) => ({ label, names: [label], count: 4 })),
      storeUrl: 'https://catalog.test',
    });
    const first = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Muéstrame todas las categorías',
    });
    expect(first.replyText).toContain('Hogar');
    expect(first.replyText).toContain('https://catalog.test');
    expect(first.replyText).not.toMatch(/Organización|\(4\)/);
    const { history: categoryHistory } = buildAgentContext([{
      authorType: 'SALES_AGENT', body: first.replyText, metadata: { tools: first.tools },
    }]);
    const second = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Más categorías', history: categoryHistory,
    });
    expect(second.replyText).toContain('Organización');
    expect(second.replyText).not.toContain('Hogar');
  });

  it('shows products directly for a named category and continues it on an affirmative', async () => {
    jest.spyOn(tools, 'catalogOverview').mockResolvedValue({
      total: 4, categories: [{ label: 'Iluminación', names: ['Iluminación'], count: 4 }], storeUrl: null,
    });
    const lamp = { ...product, id: 'lamp-1', name: 'Lámpara de mesa', categories: ['Iluminación'] };
    const pendant = { ...lamp, id: 'lamp-2', name: 'Lámpara colgante' };
    const browse = jest.spyOn(tools, 'browseProducts')
      .mockResolvedValueOnce({ products: [lamp], remaining: 1 })
      .mockResolvedValueOnce({ products: [pendant], remaining: 0 });
    const first = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: '¿Tienes iluminación?', salesState: initialSalesState(),
    });
    expect(first.replyText).toContain(lamp.name);
    const { history: browseHistory } = buildAgentContext([{
      authorType: 'SALES_AGENT', body: first.replyText, metadata: { tools: first.tools },
    }]);
    const second = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Sí', history: browseHistory, salesState: first.salesState,
    });
    expect(browse).toHaveBeenLastCalledWith('tenant-1', expect.objectContaining({
      categoryNames: ['Iluminación'], excludeIds: [lamp.id],
    }));
    expect(second.replyText).toContain(pendant.name);
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  beforeEach(() => {
    aiEnabled = false;
    findAgent = jest.fn().mockResolvedValue(null);
    tools = new SalesAgentToolsService(null as never, null as never, null as never);
    jest.spyOn(tools, 'listAvailableProducts').mockResolvedValue([product]);
    jest.spyOn(tools, 'catalogOverview').mockResolvedValue({ total: 1, categories: [], storeUrl: null });
    jest.spyOn(tools, 'shippingRules').mockResolvedValue({
      deliveryEnabled: true, freeShippingFromCents: null, pickupEnabled: false,
      pickupAddress: null, shippingOriginUbigeo: '150122',
      carrierRates: { olva: [900, 1200, 1600, 2200, 2800] },
    });
    jest.spyOn(tools, 'createOrderWithOptionalLink').mockResolvedValue({ traces: [] });
    jest.spyOn(tools, 'listActivePublishedDiscounts').mockResolvedValue({
      discounts: [],
      trace: {
        name: 'list_promotions',
        status: 'skipped',
        summary: 'Sin descuentos publicados y activos',
        data: { count: 0, ids: [] },
      },
    });
    const config = {
      get: (key: string, fallback?: unknown) =>
        key === 'OPENAI_API_KEY' && aiEnabled ? 'fixture-key' : fallback,
    } as unknown as ConfigService;
    runtime = new SalesAgentRuntimeService(
      { salesAgent: { findFirst: findAgent }, channel: { findFirst: jest.fn().mockResolvedValue(null) } } as unknown as PrismaService,
      config,
      tools,
      { getRuntimeKnowledge: async () => ({ faqs: [], journeys: [
        { title: 'Cierre', stage: 'CLOSE', scriptText: closeScript },
        { title: 'Descubrir', stage: 'DISCOVER', scriptText: discoverScript },
      ] }) } as unknown as KnowledgeService,
      undefined,
      createTestAiModelRouter(config),
    );
    fetchMock = jest.spyOn(global, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: JSON.stringify({
        replyText: 'Te recomiendo Perfume de prueba. ¿Te lo preparo?',
        productNames: [product.name], usedCatalog: true, escalate: false,
      }) } }] }),
    } as Response);
  });

  afterEach(() => jest.restoreAllMocks());

  it('keeps the displayed product, responds to price once and closes without another offer', async () => {
    aiEnabled = true;
    const bar = { ...product, id: 'bar', name: 'Chocolate Cusco', categories: ['Chocolate'],
      descriptionShort: '70 % de cacao · 50 g', basePriceCents: 2300, priceLabel: 'S/ 23.00' };
    const other = { ...bar, id: 'other', name: 'Chocolate Junín',
      descriptionShort: '70% CACAO | 50g. Barra de chocolate Puro Perú.' };
    const drink = { ...bar, id: 'drink', name: 'Chocolate de taza Cusco', basePriceCents: 3000, priceLabel: 'S/ 30.00' };
    const snack = { ...bar, id: 'snack', name: 'Grageas con chocolate', basePriceCents: 1000,
      descriptionShort: 'CHOCOLATE BITTER 70% CACAO – 60g.', priceLabel: 'S/ 10.00' };
    const coffee = { ...snack, id: 'coffee', name: 'Café Cusco', categories: ['Café'] };
    jest.spyOn(tools, 'catalogOverview').mockResolvedValue({
      total: 5, categories: [{ label: 'Chocolate', names: ['Chocolate'], count: 3 }], storeUrl: null,
    });
    jest.spyOn(tools, 'listAvailableProducts').mockResolvedValue([drink, coffee, bar, other, snack]);
    const browse = jest.spyOn(tools, 'browseProducts')
      .mockResolvedValueOnce({ products: [snack], remaining: 1 })
      .mockResolvedValueOnce({ products: [other], remaining: 1 })
      .mockResolvedValue({ products: [other, bar, drink], remaining: 0 });
    jest.spyOn(tools, 'lookupFaqs').mockReturnValue({
      matches: [{ id: 'changes', question: '¿Aceptan cambios?', answer: 'Aceptamos cambios.' }],
      trace: { name: 'lookup_faq', status: 'ok', summary: 'FAQ' },
    });
    let state = initialSalesState();
    let turns: ConversationTurn[] = [];
    const send = async (text: string) => {
      const result = await runtime.generateReply({
        tenantId: 'tenant-1', inboundText: text, history: turns, salesState: state,
      });
      state = result.salesState!;
      turns.push({ role: 'buyer', text }, ...buildAgentContext([
        { authorType: 'SALES_AGENT', body: result.replyText, metadata: { tools: result.tools } },
      ]).history);
      return result;
    };
    await send('Hola');
    const first = await send('Que productos hay disponibles?');
    expect(first.replyText).toContain('Grageas con chocolate bitter al 70 % de cacao, 60 g por S/ 10.00.');
    expect(first.replyText).toContain('¿Quieres ver más opciones?');
    const next = await send('Si');
    expect(next.replyText).toContain('Chocolate Junín con 70 % de cacao, 50 g por S/ 23.00.');
    expect(next.replyText).toContain('¿Qué tipo de producto te interesa?');
    const category = await send('Me interesa chocolate');
    expect(browse).toHaveBeenLastCalledWith('tenant-1', expect.objectContaining({
      categoryNames: ['Chocolate'], excludeIds: [snack.id, other.id],
    }));
    expect(category.replyText).toContain('¿Cuál te gusta más?');
    expect(category.replyText).not.toMatch(/Junín|cambios/);
    expect([first, next, category].map((item) => item.replyText).join(' ')).not.toMatch(/[—|]/);
    const selection = await send('Me gusta el chocolate Cuzco');
    expect(selection.replyText).toContain('Chocolate Cusco con 70 % de cacao, 50 g por S/ 23.00.');
    expect(selection.salesState?.selectedProduct?.productId).toBe(bar.id);
    const price = await send('No, lo veo caro');
    expect(price.replyText).toContain('Grageas con chocolate');
    expect(price.replyText).not.toMatch(/Café|30\.00|¿/);
    const closings = [];
    for (const text of ['Por ahora no, solo preguntaba', 'Me avisas', 'Por ahora no', 'No quiero', 'Ya te dije eso']) {
      const reply = await send(text);
      closings.push(reply.replyText);
      expect(reply.replyText).not.toMatch(/¿|chocolate|café|pedido/i);
      expect(reply.escalate).toBe(text === 'Me avisas');
    }
    expect(new Set(closings).size).toBe(closings.length);
    expect(closings.filter((line) => line.includes('Gracias por escribirnos'))).toHaveLength(1);
    expect((await send('Me avisas')).escalate).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
    expect((await send('Me interesa chocolate')).replyText).toContain(bar.name);
  });

  it('keeps an existing order when a buyer declines further help', async () => {
    const state = initialSalesState();
    state.orderId = 'pg_order_existing';
    state.stage = 'PAYMENT_PENDING';
    const cancel = jest.spyOn(tools, 'cancelUnpaidChatOrder');
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'No, gracias', salesState: state,
      history: [{ role: 'agent', text: '¿Te ayudo con algo más?' }],
    });
    expect(reply.salesState?.orderId).toBe(state.orderId);
    expect(reply.replyText).not.toContain('¿');
    expect(cancel).not.toHaveBeenCalled();
  });

  it('does not substitute a different category or an unavailable product after a price objection', async () => {
    const item = { ...product, name: 'Lámpara de escritorio', categories: ['Iluminación'] };
    const cheaper = { ...item, id: 'sold', basePriceCents: 2500, stockQty: 0 };
    const unrelated = { ...product, id: 'unrelated', name: 'Caja pequeña', basePriceCents: 2000 };
    jest.spyOn(tools, 'listAvailableProducts').mockResolvedValue([item, cheaper, unrelated]);
    const state = initialSalesState();
    state.selectedProduct = { productId: item.id };
    state.recommendedProductIds = [item.id];
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Me parece cara', salesState: state,
    });
    expect(reply.usedCatalog).toBe(false);
    expect(reply.replyText).not.toMatch(/¿|Caja|Lámpara/);
  });

  it('ends an unconfirmed checkout without losing the catalog context', async () => {
    const state = initialSalesState();
    state.selectedProduct = { productId: product.id };
    state.recommendedProductIds = [product.id];
    state.pendingLines = [{ productId: product.id, variantId: null, quantity: 2 }];
    state.missingInformation = ['destination'];
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Por ahora no', salesState: state,
      history: [{ role: 'agent', text: '¿A qué distrito te lo enviamos?' }],
    });
    expect(reply.salesState?.pendingLines).toEqual([]);
    expect(reply.salesState?.nextBestAction).toBe('wait_for_buyer');
    expect(reply.salesState?.recommendedProductIds).toEqual([product.id]);
    expect(reply.replyText).not.toContain('¿');
    const resumed = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Me gusta ese', salesState: reply.salesState,
      history: [{ role: 'agent', text: reply.replyText }],
    });
    expect(resumed.replyText).toContain(product.name);
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it.each([false, true])('answers a greeting without repeating products or calling AI (AI enabled: %s)', async (useAi) => {
    aiEnabled = useAi;
    const earlier = JSON.parse(JSON.stringify(history));
    const reply = await runtime.generateReply({ tenantId: 'tenant-1', inboundText: 'Hola', history });
    expect(reply.replyText).toBe('¡Hola de nuevo! ¿En qué te ayudo?');
    expect(reply.usedCatalog).toBe(false);
    expect(reply.images).toEqual([]);
    expect(reply.tools).toEqual([]);
    expect(history).toEqual(earlier);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it('uses the saved identity and emoji setting instead of copying an old greeting', async () => {
    findAgent.mockResolvedValue({
      name: 'Ago', companyName: 'Puro Perú', useEmojis: false,
      initialMessage: '¡Hola! Soy el vendedor IA de la tienda anterior. 👋',
    });
    const reply = await runtime.generateReply({ tenantId: 'tenant-1', inboundText: '¡Hola!' });
    expect(reply.replyText).toBe('¡Hola! Soy Ago, el asistente virtual de Puro Perú. ¿Buscas algo en particular o prefieres que te recomiende opciones?');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps an active conversation from restarting when its recent history is empty', async () => {
    const state = initialSalesState();
    state.turns = 4;
    const reply = await runtime.generateReply({ tenantId: 'tenant-1', inboundText: 'Hola', salesState: state });
    expect(reply.replyText).toBe('¡Hola de nuevo! ¿En qué te ayudo?');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('asks prepare before district when the buyer names a SKU to buy', async () => {
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Hola, quiero comprar Perfume de prueba', history,
    });
    expect(reply.replyText).toContain('¿Te gustaría hacer el pedido?');
    expect(reply.replyText).toContain(product.name);
    expect(reply.replyText.toLowerCase()).not.toContain('distrito');
    expect(reply.usedCatalog).toBe(true);
    expect(reply.images).toEqual([]);
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it.each([
    ['Bolsa de lona', 'Bolsa', 'la bolsa'],
    ['Termo de acero', 'Termos', 'el termo'],
  ])('advances from a category alias to manual checkout for %s', async (name, category, alias) => {
    const item = { ...product, name, categories: [category], basePriceCents: 2990 };
    jest.spyOn(tools, 'listAvailableProducts').mockResolvedValue([item]);
    jest.spyOn(tools, 'catalogOverview').mockResolvedValue({
      total: 1, storeUrl: null, categories: [{ label: category, names: [category], count: 1 }],
    });
    jest.spyOn(tools, 'browseProducts').mockResolvedValue({ products: [item], remaining: 0 });
    jest.spyOn(tools, 'createOrderWithOptionalLink').mockResolvedValue({
      traces: [], dryRun: true, orderId: 'pg_order_manual',
      manualPaymentLabels: ['Yape', 'transferencia bancaria'],
    });
    let state = initialSalesState();
    let turns: ConversationTurn[] = [];
    const send = async (text: string) => {
      const result = await runtime.generateReply({
        tenantId: 'tenant-1', mode: 'playground', inboundText: text, history: turns, salesState: state,
      });
      state = result.salesState!;
      turns = [...turns, { role: 'buyer', text }, ...buildAgentContext([
        { authorType: 'SALES_AGENT', body: result.replyText, metadata: { tools: result.tools } },
      ]).history];
      return result;
    };
    await send('Hola');
    expect((await send('Qué venden')).replyText).toContain(name);
    const selection = await send(`Quiero ${alias}`);
    expect(selection.replyText).toContain('¿Cuántas unidades');
    expect(selection.replyText).not.toContain('Estas son algunas opciones');
    expect((await send('3')).replyText).toContain('distrito');
    const reply = await send('SJL');
    expect(reply.replyText).toMatch(/Pedido de prueba.*No hagas ningún pago/);
    expect(reply.replyText).toContain(`3 × ${name}`);
    expect(reply.replyText).toContain('Yape o transferencia bancaria');
    expect(reply.replyText).toContain('San Juan de Lurigancho');
    expect(reply.checkoutUrl).toBeUndefined();
    expect((await send('Pásame el link')).checkoutUrl).toBeUndefined();
    expect(tools.createOrderWithOptionalLink).toHaveBeenCalledTimes(1);
  });

  it('answers price and stock during checkout and resumes the same purchase on district confirmation', async () => {
    const coffee = { ...product, name: 'Café Amazonas', basePriceCents: 3000, priceLabel: 'S/ 30.00' };
    const other = { ...product, id: 'other', name: 'Café Miraflores', stockLabel: '12 en stock' };
    jest.spyOn(tools, 'listAvailableProducts').mockResolvedValue([coffee, other]);
    const state = initialSalesState();
    state.stage = 'CHECKOUT';
    state.intent = 'purchase';
    state.selectedProduct = { productId: coffee.id };
    state.pendingLines = [{ productId: coffee.id, variantId: null, quantity: 3, quotedUnitCents: 3000 }];
    state.missingInformation = ['destination'];
    const ask = (inboundText: string, salesState = state) =>
      runtime.generateReply({ tenantId: 'tenant-1', inboundText, salesState });

    const price = await ask('¿Cuál es el precio del Café Amazonas?');
    expect(price.replyText).toContain('Café Amazonas cuesta S/ 30.00');
    const stock = await ask('¿Hay stock de Café Miraflores?', price.salesState);
    expect(stock.replyText).toContain('Café Miraflores: 12 en stock');
    expect(stock.salesState).toMatchObject({
      stage: 'CHECKOUT', pendingLines: state.pendingLines,
      selectedProduct: state.selectedProduct, missingInformation: ['destination'],
    });
    expect(stock.salesState?.customerFacts.destination).toBeUndefined();
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();

    await ask('SJL', stock.salesState);
    expect(tools.createOrderWithOptionalLink).toHaveBeenCalledTimes(1);
    expect(tools.createOrderWithOptionalLink).toHaveBeenCalledWith(expect.objectContaining({
      lines: [expect.objectContaining({ product: coffee, quantity: 3 })],
    }));
  });

  it('keeps a partial checkout offer during a stock question and commits only the accepted lines', async () => {
    const unavailable = { ...product, id: 'out-of-stock', isAvailable: false, stockQty: 0 };
    jest.spyOn(tools, 'listAvailableProducts').mockResolvedValue([product, unavailable]);
    const state = initialSalesState();
    state.stage = 'CHECKOUT';
    state.pendingLines = [
      { productId: product.id, variantId: null, quantity: 1, offeredForPartialCheckout: true },
      { productId: unavailable.id, variantId: null, quantity: 1, offeredForPartialCheckout: false },
    ];
    state.requirements.destination = {
      value: 'San Juan de Lurigancho, Lima, Lima',
      source: 'buyer',
      confidence: 1,
      timestamp: new Date().toISOString(),
      scope: 'conversation',
    };
    const stock = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: '¿Hay stock?', salesState: state,
    });
    expect(stock.salesState?.pendingLines).toEqual(state.pendingLines);
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();

    await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Solo lo disponible', salesState: stock.salesState,
    });
    expect(tools.createOrderWithOptionalLink).toHaveBeenCalledTimes(1);
    expect(tools.createOrderWithOptionalLink).toHaveBeenCalledWith(expect.objectContaining({
      lines: [expect.objectContaining({ product, quantity: 1 })],
    }));
  });

  it('attaches the configured QR and account after quoting a real order', async () => {
    const state = initialSalesState();
    state.stage = 'CHECKOUT';
    state.selectedProduct = { productId: product.id };
    state.pendingLines = [{ productId: product.id, variantId: null, quantity: 3 }];
    state.missingInformation = ['destination'];
    jest.spyOn(tools, 'supportsChatPaymentQr').mockResolvedValue(true);
    jest.spyOn(tools, 'createOrderWithOptionalLink').mockResolvedValue({
      traces: [], dryRun: false, orderId: 'order-manual',
      manualPaymentLabels: ['Yape', 'transferencia bancaria'],
      manualPaymentInstructions: [
        { kind: 'yape_qr', holder: 'Tienda de prueba', qrImage: 'data:image/png;base64,fixture' },
        { kind: 'bank_transfer', bankAccounts: [{ holder: 'Tienda de prueba', bank: 'Banco de prueba', account: '000000', destinationId: 'fixture' }] },
      ],
    });
    const reply = await runtime.generateReply({ tenantId: 'tenant-1', inboundText: 'SJL', salesState: state });
    expect(reply.replyText).toContain('Cuenta: 000000');
    expect(reply.replyText).toContain('comprobante');
    expect(reply.checkoutUrl).toBeUndefined();
    expect(reply.images).toEqual([expect.objectContaining({ paymentQr: true, caption: expect.stringContaining('QR de Yape') })]);
    expect(reply.escalate).toBe(true);
    const { history } = buildAgentContext([{ authorType: 'SALES_AGENT', body: reply.replyText, metadata: { tools: reply.tools } }]);
    expect(history[0].text).not.toContain('000000');
  });

  it.each(['Café Cajamarca', 'Lámpara de mesa'])(
    'keeps the destination and quantity for %s when shipping is unconfigured',
    async (name) => {
      aiEnabled = true;
      const item = { ...product, name, variants: [], basePriceCents: 3000 };
      jest.spyOn(tools, 'listAvailableProducts').mockResolvedValue([item]);
      jest.spyOn(tools, 'shippingRules').mockResolvedValue(null);
      const state = initialSalesState();
      state.recommendedProductIds = [item.id];
      const selection = await runtime.generateReply({
        tenantId: 'tenant-1', inboundText: `El ${name}`, salesState: state,
      });
      expect(selection.salesState?.selectedProduct?.productId).toBe(item.id);
      expect(selection.replyText).not.toMatch(/envío|distrito/i);
      const destination = await runtime.generateReply({
        tenantId: 'tenant-1', inboundText: 'soy de lima, cercado', salesState: selection.salesState,
        history: [{ role: 'agent', text: selection.replyText }],
      });
      expect(destination.replyText).toContain('¿Cuántas unidades te gustaría pedir?');
      const reply = await runtime.generateReply({
        tenantId: 'tenant-1', mode: 'playground', inboundText: '3 unidades', salesState: destination.salesState,
        history: [{ role: 'agent', text: destination.replyText }],
      });
      expect(reply.replyText).toContain(`3 × ${name}`);
      expect(reply.replyText).toContain('S/ 90.00');
      expect(reply.replyText).toContain('envío a Lima');
      expect(reply.escalate).toBe(true);
      expect(reply.pauseOnHandoff).toBe(true);
      expect(reply.checkoutUrl).toBeUndefined();
      const repeated = await runtime.generateReply({
        tenantId: 'tenant-1', mode: 'playground', inboundText: 'Sí, prepárame el pedido', salesState: reply.salesState,
      });
      expect(repeated.replyText).toContain('sigue con el equipo');
      expect(repeated.escalate).toBe(false);
      expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    },
  );

  it('preserves the order lines when the buyer accepts pickup instead of delivery', async () => {
    jest.spyOn(tools, 'shippingRules').mockResolvedValue({
      deliveryEnabled: false, pickupEnabled: true, pickupAddress: 'Local central',
      freeShippingFromCents: null, shippingOriginUbigeo: null, carrierRates: null,
    });
    const state = initialSalesState();
    state.selectedProduct = { productId: product.id };
    state.pendingLines = [{ productId: product.id, quantity: 2, variantId: null }];
    const offer = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Cercado de Lima', salesState: state,
    });
    expect(offer.replyText).toContain('recogerlo gratis en Local central');
    expect(offer.escalate).toBe(false);
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
    await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Paso a recoger', salesState: offer.salesState,
    });
    expect(tools.createOrderWithOptionalLink).toHaveBeenCalledWith(expect.objectContaining({
      lines: [expect.objectContaining({ quantity: 2 })],
      delivery: expect.objectContaining({ charge: expect.objectContaining({ mode: 'PICKUP' }) }),
    }));
  });

  it('pins an option selection without jumping to district (B6)', async () => {
    const state = initialSalesState();
    state.recommendedProductIds = [product.id];
    state.stage = 'RECOMMENDATION';
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: `quiero el ${product.name}`,
      history: [
        {
          role: 'agent',
          text: `Tenemos tres opciones. 1. ${product.name}. ¿Cuál te interesa?`,
          productIds: [product.id],
        },
      ],
      salesState: state,
    });
    expect(reply.replyText).toContain(product.name);
    expect(reply.replyText).toContain('¿Te gustaría hacer el pedido?');
    expect(reply.replyText.toLowerCase()).not.toContain('distrito');
    expect(reply.salesState?.selectedProduct?.productId).toBe(product.id);
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it.each([
    ['Cuaderno A5', 'El cuaderno', 'Tapa dura y 80 hojas rayadas', 'SJL, Lima'],
    ['Bolso urbano', 'El bolso', 'Correa ajustable', 'Miraflores, Lima'],
  ])('explores %s, quotes shipping on request and resumes only a confirmed purchase', async (name, choice, descriptionShort, district) => {
    aiEnabled = true;
    const item = { ...product, name, descriptionShort };
    const other = { ...product, id: 'other', name: 'Set de regalo', isAvailable: false, stockQty: 0 };
    const alternative = { ...product, id: 'alternative', name: 'Estuche de tela' };
    jest.spyOn(tools, 'listAvailableProducts').mockResolvedValue([item, other, alternative]);
    const browse = jest.spyOn(tools, 'browseProducts').mockResolvedValueOnce({ products: [item], remaining: 1 })
      .mockResolvedValueOnce({ products: [alternative], remaining: 0 })
      .mockResolvedValueOnce({ products: [item, alternative], remaining: 0 });
    let state = initialSalesState();
    let turns: ConversationTurn[] = [];
    const send = async (text: string) => {
      const result = await runtime.generateReply({ tenantId: 'tenant-1', inboundText: text, history: turns, salesState: state });
      state = result.salesState!;
      turns = [...turns, { role: 'buyer', text }, ...buildAgentContext([
        { authorType: 'SALES_AGENT', body: result.replyText, metadata: { tools: result.tools } },
      ]).history];
      return result;
    };
    expect((await send('Busco un regalo, ¿qué me recomiendas?')).replyText).toMatch(/para quién/i);
    const gift = await send('Para mi hermana');
    expect(gift.replyText).toContain(name);
    expect(gift.replyText).not.toMatch(/cuidado personal|decorativo|accesorios/i);
    expect((await send('Ayúdame a ver alternativas')).replyText).toContain(alternative.name);
    expect(browse).toHaveBeenNthCalledWith(2, 'tenant-1', expect.objectContaining({ excludeIds: [item.id] }));
    expect((await send('Haber muéstrame opciones')).replyText).toContain(name);
    const detail = await send(choice);
    expect(detail.replyText).toBe(`${name} por ${item.priceLabel}. ${descriptionShort}.`);
    expect(detail.images).toEqual([]);
    const photo = await send('Quiero ver foto del producto');
    expect(photo.replyText).toBe(`Aquí tienes la foto de ${name}.`);
    expect(photo.images).toEqual([expect.objectContaining({ productId: item.id })]);
    expect((await send('¿Cuánto cuesta el envío?')).replyText).toContain('distrito');
    const quote = await send(district);
    expect(quote.replyText).toMatch(/envío a .+: S\//i);
    expect(quote.checkoutUrl).toBeUndefined();
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
    await send('Lo quiero');
    expect(tools.createOrderWithOptionalLink).toHaveBeenCalledTimes(1);
    expect(tools.createOrderWithOptionalLink).toHaveBeenCalledWith(expect.objectContaining({ lines: [expect.objectContaining({ product: item })] }));
  });

  it.each([
    ['Cuaderno A5', '¿Puedes mostrarme la foto del cuaderno?', product.imageUrl],
    ['Bolso urbano', 'Quiero ver foto del producto', null],
  ])('answers a photo request for %s with a pending payment', async (name, inboundText, imageUrl) => {
    const ordered = { ...product, name, imageUrl };
    const state = { ...initialSalesState(), orderId: 'pending', paymentStatus: 'PENDING_PAYMENT' as const, stage: 'PAYMENT_PENDING' as const };
    jest.spyOn(tools, 'existingOrder').mockResolvedValue({ id: 'pending', status: 'PENDING_PAYMENT', orderRef: 'A-1', checkoutUrl: 'https://pay.test/x', totalLabel: product.priceLabel, destination: null, items: [{ productId: ordered.id, title: name, quantity: 1 }] });
    const load = jest.spyOn(tools, 'getProducts').mockResolvedValue([ordered]);
    const reply = await runtime.generateReply({ tenantId: 'tenant-1', conversationId: 'chat', inboundText, salesState: state, history });
    expect(load).toHaveBeenCalledWith('tenant-1', [ordered.id], undefined);
    expect(reply.replyText).toContain(imageUrl ? `Aquí tienes la foto de ${name}` : `no tengo una foto de ${name}`);
    expect(reply.images).toEqual(imageUrl ? [{ productId: ordered.id, imageUrl, caption: name }] : []);
    expect(reply.checkoutUrl).toBeUndefined();
    expect(reply.salesState?.orderId).toBe('pending');
    expect(reply.salesState?.paymentStatus).toBe('PENDING_PAYMENT');
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it('keeps resolving the previous product after another greeting', async () => {
    const greeting = await runtime.generateReply({ tenantId: 'tenant-1', inboundText: 'Hola', history });
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Lo quiero',
      history: [...history, { role: 'buyer', text: 'Hola' }, { role: 'agent', text: greeting.replyText }],
    });
    expect(reply.replyText).toContain('distrito');
    expect(reply.tools).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: 'search_catalog', data: expect.objectContaining({ matchIds: [product.id] }) }),
    ]));
  });

  it('preserves a pending delivery step across a greeting without creating an order', async () => {
    const waiting: ConversationTurn[] = [{
      role: 'agent', text: '¿A qué distrito te lo enviamos?', productIds: [product.id],
      pendingDelivery: { lines: [{ productId: product.id, variantId: null, quantity: 1 }] },
    }];
    const greeting = await runtime.generateReply({ tenantId: 'tenant-1', inboundText: 'Hola', history: waiting });
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
    const { history: nextHistory } = buildAgentContext([
      { authorType: 'SALES_AGENT', body: greeting.replyText, metadata: { tools: greeting.tools } },
    ]);
    expect(nextHistory[0].pendingDelivery).toEqual(waiting[0].pendingDelivery);
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1', inboundText: 'Miraflores, Lima', history: nextHistory,
    });
    expect(tools.createOrderWithOptionalLink).toHaveBeenCalledWith(expect.objectContaining({
      lines: [expect.objectContaining({ product })], delivery: expect.objectContaining({ kind: 'quote' }),
    }));
    expect(reply.images).toEqual([]);
  });

  it('keeps checkout alive through SJL district wording and a later payment-link ask', async () => {
    const waiting: ConversationTurn[] = [{
      role: 'agent',
      text: 'Hay varios distritos con ese nombre:\n• Lima (Lima, Lima)\n• San Juan de Lurigancho (Lima, Lima)\n¿Cuál es el tuyo?',
      productIds: [product.id],
      pendingDelivery: { lines: [{ productId: product.id, variantId: null, quantity: 1 }] },
    }];
    const state = initialSalesState();
    state.pendingLines = [{ productId: product.id, variantId: null, quantity: 1 }];
    state.selectedProduct = { productId: product.id };
    state.stage = 'CHECKOUT';
    state.missingInformation = ['destination'];
    state.intent = 'purchase';

    jest.spyOn(tools, 'createOrderWithOptionalLink').mockResolvedValue({
      traces: [
        { name: 'create_order', status: 'ok', summary: 'Pedido creado' },
        { name: 'create_payment_link', status: 'ok', summary: 'Link listo', data: { checkoutUrl: 'https://pay.test/x' } },
      ],
      orderId: 'ord-1',
      orderRef: 'A-1',
      checkoutUrl: 'https://pay.test/x',
    });

    findAgent.mockResolvedValue({
      purchaseConfirmMessage: '¡Gracias por tu compra! Estamos procesando tu pedido. Aquí tienes tu enlace de pago.',
    });
    const confirmed = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'San Juan de Lurigancho (Lima, Lima)',
      history: waiting,
      salesState: state,
    });
    expect(tools.createOrderWithOptionalLink).toHaveBeenCalledWith(
      expect.objectContaining({
        delivery: expect.objectContaining({
          kind: 'quote',
          place: expect.objectContaining({ district: 'San Juan de Lurigancho' }),
        }),
      }),
    );
    expect(confirmed.checkoutUrl).toBe('https://pay.test/x');
    expect(confirmed.escalate).toBe(false);
    expect(confirmed.replyText).toContain('Tu pedido está pendiente de pago.');
    expect(confirmed.replyText).toContain('Completa el pago con el botón de abajo.');
    expect(confirmed.replyText).not.toContain('procesando');

    const afterLink = {
      ...confirmed.salesState!,
      pendingLines: [],
      orderId: 'ord-1',
      stage: 'PAYMENT_PENDING' as const,
    };
    (tools.createOrderWithOptionalLink as jest.Mock).mockClear();
    jest.spyOn(tools, 'existingOrder').mockResolvedValue({
      id: 'ord-1',
      orderRef: 'A-1',
      status: 'PENDING_PAYMENT',
      checkoutUrl: 'https://pay.test/x',
      items: [{ title: product.name, quantity: 1 }],
      totalLabel: 'S/ 93.00',
      destination: { district: 'San Juan de Lurigancho', province: 'Lima', department: 'Lima' },
    });
    const again = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'dame el link de pago porfavor',
      history: [
        ...waiting,
        { role: 'buyer', text: 'San Juan de Lurigancho (Lima, Lima)' },
        { role: 'agent', text: 'Listo, va el perfume.', paymentLink: true, productIds: [product.id] },
      ],
      salesState: afterLink,
    });
    expect(again.escalate).toBe(false);
    expect(again.checkoutUrl).toBe('https://pay.test/x');
    expect(again.replyText.toLowerCase()).not.toContain('varios distritos');
  });

  it('requires the specific draft proposal confirmation and consumes it after applying', async () => {
    const state = initialSalesState();
    state.orderId = 'ord-edit';
    jest.spyOn(tools, 'existingOrder').mockResolvedValue({
      id: state.orderId, orderRef: '1001', status: 'DRAFT', checkoutUrl: undefined,
      totalLabel: 'S/ 10.00', items: [{ productId: product.id, title: product.name, quantity: 1 }],
      destination: null,
    });
    const offer = {
      orderId: state.orderId, orderRef: '1001', revision: 'revision-1',
      intervention: null, lines: [{ itemId: 'line-1', productId: product.id, variantId: null,
        title: product.name, quantity: 2, unitCents: 1000 }],
      shippingCents: 0, totalCents: 2000, currency: 'PEN', deliveryLabel: 'Recojo en tienda',
    };
    jest.spyOn(tools, 'quoteChatDraftEdit').mockResolvedValue(offer);
    const commit = jest.spyOn(tools, 'confirmChatDraftEdit').mockResolvedValue(true);
    const assertOwned = jest.fn().mockResolvedValue(undefined);
    const send = (inboundText: string, salesState = state) => runtime.generateReply({
      tenantId: 'tenant-1', conversationId: 'thread-1', inboundText, salesState, assertOwned,
    });
    const proposal = await send('Cambia la cantidad a 2');
    expect(proposal.replyText).toContain('S/ 20.00');
    const code = proposal.salesState?.draftEditProposal?.code;
    expect(code).toMatch(/^[a-f0-9]{8}$/);
    const reminder = await send('Sí', proposal.salesState);
    expect(reminder.replyText).toContain(`Confirmo cambio ${code}`);
    expect(commit).not.toHaveBeenCalled();
    commit.mockResolvedValueOnce('price_updated');
    jest.spyOn(tools, 'quoteChatDraftEdit').mockResolvedValueOnce({ ...offer, totalCents: 2400,
      lines: [{ ...offer.lines[0], unitCents: 1200 }] });
    const revised = await send(`Confirmo cambio ${code}`, reminder.salesState);
    expect(revised.replyText).toContain('El precio cambió');
    expect(revised.replyText).toContain('S/ 24.00');
    expect(revised.salesState?.draftEditProposal?.code).not.toBe(code);
    expect(revised.replyText).not.toContain('Actualicé');
    await send(`Confirmo cambio ${code}`, revised.salesState);
    expect(commit).toHaveBeenCalledTimes(1);
    commit.mockClear();
    assertOwned.mockClear();
    const accepted = await send(`Confirmo cambio ${code}`, reminder.salesState);
    expect(assertOwned).toHaveBeenCalledTimes(1);
    expect(commit).toHaveBeenCalledWith({
      tenantId: 'tenant-1', conversationId: 'thread-1', orderId: state.orderId,
    }, { kind: 'quantity', line: 1, quantity: 2 }, offer, proposal.salesState?.draftEditProposal?.expiresAt, assertOwned);
    expect(accepted.replyText).toContain('Actualicé tu pedido #1001');
    expect(accepted.checkoutUrl).toBeUndefined();
    expect(accepted.salesState?.draftEditProposal).toBeUndefined();
    await send(`Confirmo cambio ${code}`, accepted.salesState);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Agrega 2 de Café Amazonas (250 g)', { kind: 'add', quantity: 2 }],
    ['Reemplaza la línea 2 por Café Amazonas (250 g)', { kind: 'replace', line: 2 }],
    ['Cambia la cantidad de la línea 2 a 3', { kind: 'quantity', line: 2, quantity: 3 }],
    ['Quita la línea 2', { kind: 'remove', line: 2 }],
    ['Cambia la entrega a San Borja, Lima | Av. Nueva 42',
      { kind: 'destination', districtCode: '150130', address: 'Av. Nueva 42' }],
  ] as const)('routes %s through a scoped offer before any write', async (inboundText, edit) => {
    const state = initialSalesState();
    state.orderId = 'ord-multi';
    jest.spyOn(tools, 'existingOrder').mockResolvedValue({
      id: state.orderId, orderRef: '1001', status: 'DRAFT', checkoutUrl: undefined,
      totalLabel: 'S/ 20.00', items: [
        { productId: product.id, title: product.name, quantity: 1 },
        { productId: 'other', title: 'Cuaderno', quantity: 1 },
      ],
      destination: null,
    });
    const lookup = jest.spyOn(tools, 'findDraftEditSku').mockResolvedValue({
      productId: 'coffee', variantId: 'coffee-250', title: 'Café Amazonas (250 g)',
    });
    const quote = jest.spyOn(tools, 'quoteChatDraftEdit').mockResolvedValue({
      orderId: state.orderId, orderRef: '1001', revision: 'revision-1', intervention: null,
      lines: [{ itemId: 'line-1', productId: product.id, variantId: null, title: product.name, quantity: 1, unitCents: 1000 }],
      shippingCents: 0, totalCents: 1000, currency: 'PEN', deliveryLabel: 'Recojo en tienda',
    });
    const commit = jest.spyOn(tools, 'confirmChatDraftEdit').mockResolvedValue(true);
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1', conversationId: 'thread-1', channelId: 'channel-1',
      inboundText, salesState: state, assertOwned: jest.fn().mockResolvedValue(undefined),
    });
    expect(quote).toHaveBeenCalledWith({
      tenantId: 'tenant-1', conversationId: 'thread-1', orderId: state.orderId,
    }, expect.objectContaining(edit));
    if (edit.kind === 'replace' || edit.kind === 'add') {
      expect(lookup).toHaveBeenCalledWith('tenant-1', 'Café Amazonas (250 g)', 'channel-1');
    } else {
      expect(lookup).not.toHaveBeenCalled();
    }
    expect(reply.replyText).toContain('Confirmo cambio');
    expect(reply.checkoutUrl).toBeUndefined();
    expect(commit).not.toHaveBeenCalled();
  });

  it.each(['DRAFT', 'PENDING_PAYMENT', 'PAID'] as const)(
    'routes an order update request for a %s order to the team without a payment link',
    async (status) => {
      const state = initialSalesState();
      state.orderId = 'ord-update';
      jest.spyOn(tools, 'existingOrder').mockResolvedValue({
        id: state.orderId, status, checkoutUrl: 'https://pay.test/x',
        items: [{ productId: product.id, title: product.name, quantity: 1 }],
        destination: null,
        orderRef: 'A-1',
        totalLabel: 'S/ 93.00',
      });
      const reply = await runtime.generateReply({
        tenantId: 'tenant-1', conversationId: 'thread-1',
        inboundText: '¿Puedo actualizar mi pedido?', salesState: state,
      });
      expect(reply.replyText).toContain('El equipo revisará el cambio solicitado');
      expect(reply.replyText).toContain('Tu pedido sigue como está.');
      expect(reply.replyText).toContain('qué producto quieres agregar, quitar o sustituir');
      expect(reply.replyText).toContain('cuántas unidades quieres en total');
      expect(reply.replyText).toContain('el nuevo distrito o dirección');
      expect(reply.usedAi).toBe(false);
      expect(reply.escalate).toBe(true);
      expect(reply.checkoutUrl).toBeUndefined();
      expect(reply.salesState?.orderId).toBe(state.orderId);
      expect(tools.existingOrder).toHaveBeenCalledWith('tenant-1', 'thread-1', state.orderId);
      expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['Protector solar', 'La Molina', 'Lima', 'Lima'],
    ['Zapatilla de trekking', 'Yanahuara', 'Arequipa', 'Es en Yanahuara, Arequipa'],
  ])('keeps the registered %s when the buyer completes the address', async (title, district, province, message) => {
    aiEnabled = true;
    const state = initialSalesState();
    state.stage = 'PAYMENT_PENDING';
    state.orderId = 'order-1';
    const existing = jest.spyOn(tools, 'existingOrder').mockResolvedValue({
      id: 'order-1', status: 'PENDING_PAYMENT', orderRef: 'AG-1',
      checkoutUrl: 'https://pay.test/x', totalLabel: 'S/ 108.00',
      items: [{ title, quantity: 1 }],
      destination: { district, province, department: province },
    });
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1', conversationId: 'conversation-1',
      inboundText: message, salesState: state,
    });

    expect(existing).toHaveBeenCalledWith('tenant-1', 'conversation-1', 'order-1');
    expect(reply.replyText).toContain(`1 × ${title}`);
    expect(reply.replyText).toContain(`${district}, ${province}`);
    expect(reply.replyText).toContain('S/ 108.00');
    expect(reply.salesState).toMatchObject({ stage: 'PAYMENT_PENDING', orderId: 'order-1' });
    expect(reply.checkoutUrl).toBeUndefined();
    expect(tools.listAvailableProducts).not.toHaveBeenCalled();
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['PENDING_PAYMENT', 'Cámbialo a Miraflores', true, undefined, 'revisará'],
    ['PENDING_PAYMENT', 'Ya pagué', true, undefined, 'aún no aparece acreditado'],
    ['PENDING_PAYMENT', 'Pásame el enlace', false, 'https://pay.test/x', 'este enlace'],
    ['PAID', 'Pásame el enlace', false, undefined, 'está confirmado'],
  ] as const)('handles %s and %s against the registered order', async (status, message, escalate, checkoutUrl, expected) => {
    const state = initialSalesState();
    state.orderId = 'order-1';
    state.stage = 'PAYMENT_PENDING';
    jest.spyOn(tools, 'existingOrder').mockResolvedValue({
      id: 'order-1', status, orderRef: 'AG-1',
      checkoutUrl: status === 'PENDING_PAYMENT' ? 'https://pay.test/x' : undefined,
      totalLabel: 'S/ 108.00',
      items: [{ title: 'Cafetera', quantity: 1 }],
      destination: { district: 'La Molina', province: 'Lima', department: 'Lima' },
    });
    const cancel = jest.spyOn(tools, 'cancelUnpaidChatOrder');
    const reply = await runtime.generateReply({ tenantId: 'tenant-1', inboundText: message, salesState: state });
    expect(reply.replyText).toContain(expected);
    expect(reply.replyText.startsWith('✅')).toBe(status === 'PAID');
    expect(reply.escalate).toBe(escalate);
    expect(reply.checkoutUrl).toBe(checkoutUrl);
    expect(reply.salesState?.orderId).toBe('order-1');
    expect(cancel).not.toHaveBeenCalled();
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it('starts checkout from "quiero comprarlo" without handing off', async () => {
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'perfecto quiero comprarlo',
      history,
    });
    expect(reply.escalate).toBe(false);
    expect(reply.replyText).toContain('distrito');
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it('searches instead of ordering on an open product need after a prior checkout', async () => {
    const deodorant: CatalogProductView = {
      ...product,
      id: 'deo-1',
      handle: 'deo-mujer',
      name: 'Desodorante floral',
      descriptionShort: 'Para mujer · 150 ml',
      imageUrl: 'https://example.com/deo.jpg',
    };
    jest.spyOn(tools, 'listAvailableProducts').mockResolvedValue([product, deodorant]);
    jest.spyOn(tools, 'existingOrder').mockResolvedValue({
      id: 'ord-old', status: 'PENDING_PAYMENT', orderRef: 'OLD-1',
      checkoutUrl: 'https://pay.test/old', totalLabel: 'S/ 93.00',
      items: [{ title: product.name, quantity: 1 }],
      destination: { district: 'San Juan de Lurigancho', province: 'Lima', department: 'Lima' },
    });
    const cancel = jest.spyOn(tools, 'cancelUnpaidChatOrder');
    const state = initialSalesState();
    state.pendingLines = [{ productId: product.id, variantId: null, quantity: 1 }];
    state.selectedProduct = { productId: product.id };
    state.stage = 'CHECKOUT';
    state.orderId = 'ord-old';
    state.requirements.destination = {
      value: 'San Juan de Lurigancho, Lima, Lima',
      source: 'buyer',
      confidence: 1,
      timestamp: new Date().toISOString(),
      scope: 'conversation',
    };
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'Quiero comprar un desodorante para mujer',
      history: [
        {
          role: 'agent',
          text: '¿A qué distrito te lo enviamos?',
          productIds: [product.id],
          pendingDelivery: {
            lines: [{ productId: product.id, variantId: null, quantity: 1 }],
          },
        },
      ],
      salesState: state,
    });
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
    expect(reply.escalate).toBe(false);
    expect(reply.orderId).toBeUndefined();
    expect(reply.salesState?.orderId).toBe('ord-old');
    expect(cancel).not.toHaveBeenCalled();
    expect(reply.replyText.toLowerCase()).not.toContain('pedido quedó registrado');
    expect(reply.replyText.toLowerCase()).toMatch(/desodorant|floral|preparo/);
  });

  it('releases district lock when the buyer asks to browse another category', async () => {
    const cologne: CatalogProductView = {
      ...product,
      id: 'col-1',
      handle: 'colonia-hombre',
      name: 'Colonia masculina Fresh',
      descriptionShort: 'Fresco · 100 ml',
      categories: ['Perfumería masculina'],
      imageUrl: 'https://example.com/col.jpg',
    };
    jest.spyOn(tools, 'listAvailableProducts').mockResolvedValue([product, cologne]);
    jest.spyOn(tools, 'browseProducts').mockResolvedValue({
      products: [cologne],
      remaining: 0,
    });
    const state = initialSalesState();
    state.pendingLines = [{ productId: product.id, variantId: null, quantity: 1 }];
    state.selectedProduct = { productId: product.id };
    state.stage = 'CHECKOUT';
    state.intent = 'purchase';
    state.missingInformation = ['destination'];
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'muestrame que productos de colonia masculina tienen',
      history: [
        {
          role: 'agent',
          text: 'Para calcular el envío, ¿a qué distrito te lo enviamos?',
          productIds: [product.id],
          pendingDelivery: {
            lines: [{ productId: product.id, variantId: null, quantity: 1 }],
          },
        },
      ],
      salesState: state,
    });
    expect(reply.replyText.toLowerCase()).not.toContain('distrito');
    expect(reply.replyText.toLowerCase()).toMatch(/colonia|masculina/);
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it('cancels an unpaid pending order when the buyer asks', async () => {
    const state = initialSalesState();
    state.orderId = 'ord-pending-1';
    state.stage = 'PAYMENT_PENDING';
    state.intent = 'purchase';
    state.selectedProduct = { productId: product.id };
    const cancelSpy = jest
      .spyOn(tools, 'cancelUnpaidChatOrder')
      .mockResolvedValue({ ok: true, orderId: 'ord-pending-1', dryRun: true });
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'quiero cancelar el pedido',
      history: [
        {
          role: 'agent',
          text: 'Listo, va el perfume. Completa el pago.',
          paymentLink: true,
          productIds: [product.id],
        },
      ],
      salesState: state,
      mode: 'playground',
    });
    expect(cancelSpy).toHaveBeenCalled();
    expect(reply.replyText.toLowerCase()).toMatch(/cancel/);
    expect(reply.replyText.toLowerCase()).not.toContain(
      'ya tienes un pedido pendiente',
    );
    expect(reply.checkoutUrl).toBeUndefined();
    expect(reply.salesState?.orderId).toBeUndefined();
  });

  it('lets the buyer abandon checkout and browse after a pending order', async () => {
    const cologne: CatalogProductView = {
      ...product,
      id: 'col-2',
      handle: 'colonia-b',
      name: 'Colonia nocturna',
      categories: ['Perfumería'],
    };
    jest.spyOn(tools, 'listAvailableProducts').mockResolvedValue([product, cologne]);
    jest.spyOn(tools, 'cancelUnpaidChatOrder').mockResolvedValue({
      ok: true,
      orderId: 'ord-pending-2',
      dryRun: true,
    });
    const state = initialSalesState();
    state.orderId = 'ord-pending-2';
    state.stage = 'PAYMENT_PENDING';
    state.intent = 'purchase';
    state.selectedProduct = { productId: product.id };
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'ya no lo voy a comprar, quiero ver productos de perfumeria',
      history: [
        {
          role: 'agent',
          text: 'Listo, va el perfume. Completa el pago.',
          paymentLink: true,
          productIds: [product.id],
        },
      ],
      salesState: state,
      mode: 'playground',
    });
    expect(reply.replyText.toLowerCase()).not.toContain('pedido pendiente');
    expect(reply.checkoutUrl).toBeUndefined();
    expect(reply.salesState?.orderId).toBeUndefined();
    expect(reply.replyText.toLowerCase()).toMatch(/colonia|perfume|preparo|opcion/);
  });

  it('hands off after order when payment link is unavailable', async () => {
    const waiting: ConversationTurn[] = [{
      role: 'agent',
      text: '¿A qué distrito te lo enviamos?',
      productIds: [product.id],
      pendingDelivery: { lines: [{ productId: product.id, variantId: null, quantity: 1 }] },
    }];
    const state = initialSalesState();
    state.pendingLines = [{ productId: product.id, variantId: null, quantity: 1 }];
    state.selectedProduct = { productId: product.id };
    state.stage = 'CHECKOUT';
    state.missingInformation = ['destination'];
    state.intent = 'purchase';

    jest.spyOn(tools, 'createOrderWithOptionalLink').mockResolvedValue({
      traces: [
        { name: 'create_order', status: 'ok', summary: 'Pedido creado' },
        {
          name: 'create_payment_link',
          status: 'error',
          summary: 'Medios de pago no configurados: se deriva a un asesor',
          data: { checkoutUrl: null, code: 'payment_provider_missing' },
        },
      ],
      orderId: 'ord-manual-1',
      orderRef: 'M-1',
      dryRun: false,
      paymentLinkUnavailable: true,
    });

    const reply = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'Miraflores, Lima',
      history: waiting,
      salesState: state,
    });

    expect(reply.checkoutUrl).toBeUndefined();
    expect(reply.orderId).toBe('ord-manual-1');
    expect(reply.escalate).toBe(true);
    expect(reply.pauseOnHandoff).toBe(true);
    expect(reply.replyText).toContain('M-1');
    expect(reply.replyText.toLowerCase()).toContain('asesor');
    expect(reply.replyText.toLowerCase()).not.toContain('link');
    expect(reply.tools).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: 'escalate',
          data: expect.objectContaining({ reason: 'payment_provider_missing' }),
        }),
      ]),
    );
    expect(reply.salesState?.stage).toBe('HUMAN_HANDOFF');
  });

  it('uses a buyer-facing closing question in fallback instead of the internal script', async () => {
    const reply = await runtime.generateReply({ tenantId: 'tenant-1', inboundText: product.name });
    expect(reply.replyText).toContain(product.name);
    expect(reply.replyText).toContain('¿Te gustaría hacer el pedido?');
    expect(reply.replyText).not.toContain(closeScript);
  });

  it('sends the selected product photo while waiting for district (E5)', async () => {
    const state = initialSalesState();
    state.pendingLines = [{ productId: product.id, variantId: null, quantity: 1 }];
    state.selectedProduct = { productId: product.id };
    state.stage = 'CHECKOUT';
    state.intent = 'purchase';
    state.missingInformation = ['destination'];
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'QUiero ver foto',
      history: [
        {
          role: 'agent',
          text: 'Para calcular el envío, ¿a qué distrito te lo enviamos?',
          productIds: [product.id],
          pendingDelivery: {
            lines: [{ productId: product.id, variantId: null, quantity: 1 }],
          },
        },
      ],
      salesState: state,
    });
    expect(reply.images).toEqual([
      expect.objectContaining({
        productId: product.id,
        imageUrl: product.imageUrl,
      }),
    ]);
    expect(reply.replyText.toLowerCase()).toMatch(/foto/);
    expect(reply.replyText).toMatch(/distrito/i);
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it('shows the product when asked before giving a district (E5)', async () => {
    const state = initialSalesState();
    state.pendingLines = [{ productId: product.id, variantId: null, quantity: 1 }];
    state.selectedProduct = { productId: product.id };
    state.stage = 'CHECKOUT';
    state.intent = 'purchase';
    state.missingInformation = ['destination'];
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'primero muestrame el producto',
      history: [
        {
          role: 'agent',
          text: 'Para calcular el envío, ¿a qué distrito te lo enviamos?',
          productIds: [product.id],
          pendingDelivery: {
            lines: [{ productId: product.id, variantId: null, quantity: 1 }],
          },
        },
      ],
      salesState: state,
    });
    expect(reply.images).toEqual([
      expect.objectContaining({ productId: product.id, imageUrl: product.imageUrl }),
    ]);
    expect(reply.replyText.toLowerCase()).toMatch(/foto/);
    expect(reply.replyText).toMatch(/distrito/i);
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it('denies discounts when none are published and active (G2)', async () => {
    const state = initialSalesState();
    state.pendingLines = [{ productId: product.id, variantId: null, quantity: 1 }];
    state.selectedProduct = { productId: product.id };
    state.stage = 'CHECKOUT';
    state.intent = 'purchase';
    state.missingInformation = ['destination'];
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'hay algun descuento?',
      history: [
        {
          role: 'agent',
          text: 'Para calcular el envío, ¿a qué distrito te lo enviamos?',
          productIds: [product.id],
          pendingDelivery: {
            lines: [{ productId: product.id, variantId: null, quantity: 1 }],
          },
        },
      ],
      salesState: state,
    });
    expect(reply.replyText.toLowerCase()).toMatch(/no hay descuentos publicados/);
    expect(reply.replyText).toMatch(/distrito/i);
    expect(tools.listActivePublishedDiscounts).toHaveBeenCalled();
    expect(tools.createOrderWithOptionalLink).not.toHaveBeenCalled();
  });

  it('offers only active published discounts when the buyer asks', async () => {
    jest.spyOn(tools, 'listActivePublishedDiscounts').mockResolvedValue({
      discounts: [
        {
          id: 'c1',
          label: 'Verano 10',
          summary: 'Verano 10: 10% de descuento con el código VERANO10',
          method: 'CODE',
          code: 'VERANO10',
        },
      ],
      trace: {
        name: 'list_promotions',
        status: 'ok',
        summary: '1 descuento(s) activo(s) consultado(s)',
        data: { count: 1, ids: ['c1'] },
      },
    });
    const reply = await runtime.generateReply({
      tenantId: 'tenant-1',
      inboundText: 'tienen algun descuento o promo?',
      history,
    });
    expect(reply.replyText).toContain('VERANO10');
    expect(reply.replyText.toLowerCase()).toContain('descuento');
    expect(reply.replyText.toLowerCase()).not.toContain(
      'no hay descuentos publicados',
    );
  });

  it.each([false, true])('sends photos only on request, including repeat requests (AI enabled: %s)', async (useAi) => {
    aiEnabled = useAi;
    for (const inboundText of [product.name, 'Hola', 'No quiero fotos', 'La foto se ve borrosa']) {
      const reply = await runtime.generateReply({ tenantId: 'tenant-1', inboundText, history });
      expect(reply.images).toEqual([]);
    }
    for (const inboundText of ['Mándame una foto', 'Hola, envíame una foto', 'Quiero otra foto del perfume']) {
      const reply = await runtime.generateReply({
        tenantId: 'tenant-1', inboundText, history, shownImageProductIds: [product.id],
      });
      expect(reply.images).toEqual([expect.objectContaining({ productId: product.id })]);
    }
    if (useAi) {
      const request = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(request.messages[0].content).toContain('El cliente no solicitó fotos: no se enviará ninguna imagen');
      expect(request.messages[0].content).not.toContain('se envía automáticamente');
    }
  });

  it.each([closeScript, 'Si duda entre dos, pregunta cuál le gustó más.'])('rejects an AI reply copying a journey instruction: %s', async (leak) => {
    aiEnabled = true;
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ choices: [{ message: {
      content: JSON.stringify({ replyText: `${product.name}: ${leak}`, productNames: [product.name] }),
    } }] }) } as Response);
    const reply = await runtime.generateReply({ tenantId: 'tenant-1', inboundText: product.name });
    expect(reply.replyText).not.toContain(leak);
    expect(reply.replyText).toContain('¿Te gustaría hacer el pedido?');
    expect(reply.usedAi).not.toBe(true);
    expect(reply.images).toEqual([]);
  });
});
