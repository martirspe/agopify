import { OrdersService } from './orders.service';
import { PaymentsService } from '../payments/payments.service';
import type { ChatDraftEdit } from './chat-draft-edit';
import { CommerceSyncService } from '../commerce-integrations/commerce-sync.service';
import { normalizeExternalProduct } from '../commerce-integrations/product-normalizer';

describe('confirmed chat draft quantity', () => {
  const scope = { tenantId: 'tenant-a', conversationId: 'thread-a', orderId: 'order-a' };
  const quantityEdit: ChatDraftEdit = { kind: 'quantity', line: 1, quantity: 2 };
  const order = {
    code: '1001', channel: 'WHATSAPP', currency: 'PEN', updatedAt: new Date(0),
    conversation: { paymentRemindersIntervenedAt: null },
    delivery: { mode: 'PICKUP' },
    items: [{ id: 'line-a', productId: 'product-a', variantId: null, title: 'Cuaderno', quantity: 1 }],
  };
  const product = { id: 'product-a', name: 'Cuaderno', basePriceCents: 1000, stockUnlimited: false, stockQty: 3, variants: [] };
  let service: OrdersService;
  let tx: {
    $queryRaw: jest.Mock;
    order: { findFirst: jest.Mock; update: jest.Mock };
    product: { findMany: jest.Mock; findFirst: jest.Mock; updateMany: jest.Mock };
    storefront: { findUnique: jest.Mock };
    commerceIntegrationResource: { findMany: jest.Mock; findFirst: jest.Mock };
    orderItem: { findMany: jest.Mock };
    liveReservation: { findMany: jest.Mock };
    message: { findFirst: jest.Mock; create: jest.Mock };
  };

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn(),
      order: { findFirst: jest.fn().mockResolvedValue(order), update: jest.fn() },
      product: { findMany: jest.fn().mockResolvedValue([product]), findFirst: jest.fn(), updateMany: jest.fn() },
      storefront: { findUnique: jest.fn().mockResolvedValue({
        pickupEnabled: true, pickupAddress: 'Local central', deliveryEnabled: false,
      }) },
      commerceIntegrationResource: { findMany: jest.fn().mockResolvedValue([]), findFirst: jest.fn() },
      orderItem: { findMany: jest.fn().mockResolvedValue([]) },
      liveReservation: { findMany: jest.fn().mockResolvedValue([]) },
      message: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn() },
    };
    service = new OrdersService(
      { ...tx, $transaction: (callback: (client: typeof tx) => unknown) => callback(tx) } as never,
      {} as never, {} as never, {} as never, { publish: jest.fn() } as never, {} as never,
    );
  });

  describe('synchronized products', () => {
    const source = {
      id: 'source-a', externalId: 'remote-a', internalId: product.id, resourceType: 'PRODUCT',
      syncStatus: 'active', updatedAt: new Date(1), integrationId: 'integration-a',
      integration: { id: 'integration-a', tenantId: scope.tenantId, platform: 'MAGENTO',
        status: 'CONNECTED', updatedAt: new Date(1) },
    };
    const remote = {
      id: source.externalId, title: product.name, priceCents: 1000, currency: 'PEN',
      inventory: [{ isAvailable: true, availableQuantity: 3 }],
    };
    const fetchProductById = jest.fn();
    beforeEach(() => {
      const local = { ...product, currency: 'PEN', updatedAt: new Date(1) };
      tx.product.findFirst.mockResolvedValue(local);
      tx.product.findMany.mockResolvedValue([local]);
      tx.product.updateMany.mockImplementation(({ data }) => {
        local.basePriceCents = data.basePriceCents;
        return { count: 1 };
      });
      tx.commerceIntegrationResource.findMany.mockResolvedValue([source]);
      tx.commerceIntegrationResource.findFirst.mockResolvedValue(source);
      fetchProductById.mockReset().mockResolvedValue(remote);
      const prisma = {
        ...tx,
        $transaction: (work: Promise<unknown>[] | ((client: typeof tx) => unknown)) =>
          Array.isArray(work) ? Promise.all(work) : work(tx),
      };
      const sync = new CommerceSyncService(
        {} as never, prisma as never, { open: jest.fn() } as never,
        { get: () => ({
          descriptor: { connectable: true },
          capabilities: new Set(['products.read', 'pricing.read', 'inventory.read']),
          fetchProductById, normalizeProduct: normalizeExternalProduct,
        }) } as never, {} as never, {} as never,
      );
      service = new OrdersService(
        prisma as never, {} as never, {} as never, {} as never,
        { publish: jest.fn() } as never, {} as never, sync,
      );
    });

    it('checks a connected origin at quote and confirmation and commits once', async () => {
      const offer = await service.quoteChatDraftEdit(scope, quantityEdit);
      expect(offer?.totalCents).toBe(2000);
      const owned = jest.fn();
      expect(await service.confirmChatDraftEdit(scope, quantityEdit, offer!, Date.now() + 60_000, owned)).toBe(true);
      expect(fetchProductById).toHaveBeenCalledTimes(2);
      expect(fetchProductById).toHaveBeenCalledWith(expect.objectContaining({ tenantId: scope.tenantId }),
        source.externalId, expect.any(AbortSignal));
      expect(owned).toHaveBeenCalledTimes(1);
      expect(tx.order.update).toHaveBeenCalledTimes(1);
    });

    it('reprices before quoting and rejects an older confirmation when the price changes again', async () => {
      fetchProductById.mockResolvedValue({ ...remote, priceCents: 1200 });
      const offer = await service.quoteChatDraftEdit(scope, quantityEdit);
      expect(offer?.totalCents).toBe(2400);
      fetchProductById.mockResolvedValue({ ...remote, priceCents: 1400 });
      expect(await service.confirmChatDraftEdit(scope, quantityEdit, offer!, Date.now() + 60_000)).toBe('price_updated');
      expect(tx.order.update).not.toHaveBeenCalled();
      expect(tx.message.create).not.toHaveBeenCalled();
    });

    it('rechecks holds inside the transaction after the remote read', async () => {
      const offer = await service.quoteChatDraftEdit(scope, quantityEdit);
      tx.orderItem.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
        { productId: product.id, variantId: null, quantity: 2 },
      ]);
      expect(await service.confirmChatDraftEdit(scope, quantityEdit, offer!, Date.now() + 60_000)).toBe(false);
      expect(tx.order.update).not.toHaveBeenCalled();
    });

    it('checks the selected variant and combines repeated lines against the remote balance', async () => {
      const variant = { id: 'blue', combinationKey: 'Color=Azul', option1Name: 'Color',
        option1Value: 'Azul', priceCents: 1000, stockQty: 6, isAvailable: true };
      const local = { ...product, currency: 'PEN', updatedAt: new Date(1), variants: [variant] };
      tx.product.findFirst.mockResolvedValue(local);
      tx.product.findMany.mockResolvedValue([local]);
      const sku = { productId: product.id, variantId: variant.id, title: 'Cuaderno (Azul)' };
      tx.order.findFirst.mockResolvedValue({ ...order, items: [{ ...order.items[0], ...sku }] });
      const edit: ChatDraftEdit = { kind: 'add', sku, quantity: 2 };
      const externalVariant = { id: 'remote-blue', priceCents: 1000,
        options: [{ name: 'Color', value: 'Azul' }], inventory: remote.inventory };
      fetchProductById.mockResolvedValue({ ...remote, variants: [externalVariant] });
      const offer = await service.quoteChatDraftEdit(scope, edit);
      expect(offer?.totalCents).toBe(3000);
      tx.orderItem.findMany.mockResolvedValue([{ productId: product.id, variantId: variant.id, quantity: 1 }]);
      expect(await service.confirmChatDraftEdit(scope, edit, offer!, Date.now() + 60_000)).toBe(false);
      tx.orderItem.findMany.mockResolvedValue([]);
      fetchProductById.mockResolvedValue({ ...remote, variants: [] });
      expect(await service.quoteChatDraftEdit(scope, edit)).toBeNull();
      expect(tx.order.update).not.toHaveBeenCalled();
    });

    it('fails closed on missing inventory, insufficient stock, unavailable origin and ambiguous mappings', async () => {
      fetchProductById.mockResolvedValueOnce({ ...remote, inventory: [] })
        .mockResolvedValueOnce({ ...remote, inventory: [{ isAvailable: true, availableQuantity: 1 }] })
        .mockRejectedValueOnce(new Error('unavailable'));
      for (const attempt of [1, 2, 3]) {
        expect(await service.quoteChatDraftEdit(scope, quantityEdit)).toBeNull();
        expect(fetchProductById).toHaveBeenCalledTimes(attempt);
      }
      tx.commerceIntegrationResource.findMany.mockResolvedValue([source, { ...source, id: 'source-b' }]);
      expect(await service.quoteChatDraftEdit(scope, quantityEdit)).toBeNull();
      expect(fetchProductById).toHaveBeenCalledTimes(3);
    });
  });

  it('revalidates under the order lock and updates the existing line and audit message', async () => {
    const offer = await service.quoteChatDraftEdit(scope, quantityEdit);
    expect(offer).toMatchObject({ totalCents: 2000, lines: [{ quantity: 2 }] });
    expect(tx.order.update).not.toHaveBeenCalled();
    await expect(service.confirmChatDraftEdit(scope, quantityEdit, offer!, Date.now() + 60_000)).resolves.toBe(true);
    expect(tx.order.findFirst).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: scope.orderId, tenantId: scope.tenantId, conversationId: scope.conversationId,
        status: 'DRAFT', stockState: 'none', payments: { none: {} },
      }),
    }));
    expect(tx.order.update).toHaveBeenCalledWith({
      where: { id: scope.orderId, tenantId: scope.tenantId, conversationId: scope.conversationId },
      data: expect.objectContaining({
        totalCents: 2000,
        items: expect.objectContaining({ update: [{ where: { id: 'line-a' }, data: expect.objectContaining({
          quantity: 2, unitCents: 1000, totalCents: 2000,
        }) }] }),
      }),
    });
    expect(tx.message.create).toHaveBeenCalledTimes(1);
  });

  it.each(['price', 'stock', 'payment', 'operator', 'external catalog', 'expiry'] as const)(
    'refuses to apply an offer after a change in %s',
    async (changed) => {
      const offer = await service.quoteChatDraftEdit(scope, quantityEdit);
      switch (changed) {
        case 'price': tx.product.findMany.mockResolvedValue([{ ...product, basePriceCents: 1200 }]); break;
        case 'stock': tx.product.findMany.mockResolvedValue([{ ...product, stockQty: 1 }]); break;
        case 'payment': tx.order.findFirst.mockResolvedValue(null); break;
        case 'operator': tx.order.findFirst.mockResolvedValue({
          ...order, conversation: { paymentRemindersIntervenedAt: new Date(1) },
        }); break;
        case 'external catalog': tx.commerceIntegrationResource.findMany.mockResolvedValue([{
          id: 'external-a', internalId: product.id, resourceType: 'PRODUCT', syncStatus: 'active',
          integration: { tenantId: scope.tenantId, status: 'CONNECTED' },
        }]); break;
      }
      const expiresAt = Date.now() + (changed === 'expiry' ? -1 : 60_000);
      await expect(service.confirmChatDraftEdit(scope, quantityEdit, offer!, expiresAt)).resolves.toBe(false);
      expect(tx.order.update).not.toHaveBeenCalled();
      expect(tx.message.create).not.toHaveBeenCalled();
    },
  );

  it('replaces a selected line and reprices the other line without changing their identities', async () => {
    const pencil = { ...product, id: 'pencil', name: 'Lápiz', basePriceCents: 300 };
    const ruler = { ...product, id: 'ruler', name: 'Regla', basePriceCents: 500 };
    tx.product.findMany.mockResolvedValue([product, ruler]);
    tx.order.findFirst.mockResolvedValue({ ...order, items: [
      ...order.items, { id: 'line-b', productId: pencil.id, variantId: null, title: pencil.name, quantity: 2 },
    ] });
    const edit: ChatDraftEdit = { kind: 'replace', line: 2, sku: { productId: ruler.id, variantId: null, title: ruler.name } };
    const offer = await service.quoteChatDraftEdit(scope, edit);
    expect(offer).toMatchObject({
      totalCents: 2000, lines: [{ itemId: 'line-a', productId: product.id }, { itemId: 'line-b', productId: ruler.id, quantity: 2 }],
    });
    await expect(service.confirmChatDraftEdit(scope, edit, offer!, Date.now() + 60_000)).resolves.toBe(true);
    expect(tx.order.update.mock.calls[0][0].data.items.update).toMatchObject([
      { where: { id: 'line-a' }, data: { productId: product.id, unitCents: 1000 } },
      { where: { id: 'line-b' }, data: { productId: ruler.id, unitCents: 500 } },
    ]);
  });

  it('checks combined stock for repeated SKUs and refuses an empty order', async () => {
    const sku = { productId: product.id, variantId: null, title: product.name };
    await expect(service.quoteChatDraftEdit(scope, { kind: 'add', sku, quantity: 3 })).resolves.toBeNull();
    await expect(service.quoteChatDraftEdit(scope, { kind: 'remove', line: 1 })).resolves.toBeNull();
    const add: ChatDraftEdit = { kind: 'add', sku, quantity: 2 };
    const offer = await service.quoteChatDraftEdit(scope, add);
    expect(offer?.totalCents).toBe(3000);
    await expect(service.confirmChatDraftEdit(scope, add, offer!, Date.now() + 60_000)).resolves.toBe(true);
    expect(tx.order.update.mock.calls[0][0].data.items.create).toMatchObject([{ productId: product.id, quantity: 2 }]);
    tx.order.findFirst.mockResolvedValue({ ...order, items: [
      ...order.items, { ...order.items[0], id: 'line-b', quantity: 2 },
    ] });
    const remove: ChatDraftEdit = { kind: 'remove', line: 1 };
    const reduced = await service.quoteChatDraftEdit(scope, remove);
    await expect(service.confirmChatDraftEdit(scope, remove, reduced!, Date.now() + 60_000)).resolves.toBe(true);
    expect(tx.order.update.mock.calls[1][0].data.items.delete).toEqual([{ id: 'line-a' }]);
  });

  it('quotes the new destination, clears obsolete references and revalidates the courier rate', async () => {
    const rules = {
      pickupEnabled: true, pickupAddress: 'Local central', deliveryEnabled: true,
      shippingOriginUbigeo: '150122', carrierRates: { olva: [900, 900, 900, 900, 900] },
      freeShippingFromCents: null,
    };
    tx.storefront.findUnique.mockResolvedValue(rules);
    tx.order.findFirst.mockResolvedValue({
      ...order, delivery: { mode: 'OLVA', ubigeo: '150122', address: 'Calle anterior 10', reference: 'Referencia anterior', zone: 'Zona anterior' },
    });
    const edit: ChatDraftEdit = { kind: 'destination', districtCode: '150132', address: 'Av. Nueva 42' };
    const offer = await service.quoteChatDraftEdit(scope, edit);
    expect(offer).toMatchObject({ totalCents: 1900, shippingCents: 900 });
    expect(offer?.deliveryLabel).toContain('Av. Nueva 42');
    tx.storefront.findUnique.mockResolvedValueOnce({ ...rules, carrierRates: { olva: [1100, 1100, 1100, 1100, 1100] } });
    await expect(service.confirmChatDraftEdit(scope, edit, offer!, Date.now() + 60_000)).resolves.toBe(false);
    expect(tx.order.update).not.toHaveBeenCalled();
    await expect(service.confirmChatDraftEdit(scope, edit, offer!, Date.now() + 60_000)).resolves.toBe(true);
    expect(tx.order.update.mock.calls[0][0].data.delivery).toMatchObject({
      mode: 'OLVA', ubigeo: '150132', address: 'Av. Nueva 42', reference: null,
    });
    expect(tx.order.update.mock.calls[0][0].data.delivery).not.toHaveProperty('zone');
  });
});

it('rejects the stale checkout amount before creating a payment or calling the provider', async () => {
  const stale = { id: 'order-a', status: 'DRAFT', totalCents: 1000, currency: 'PEN' };
  const provider = { name: 'mock', createCheckout: jest.fn() };
  const tx = {
    $queryRaw: jest.fn(),
    order: { findFirstOrThrow: jest.fn().mockResolvedValue({ ...stale, totalCents: 2000 }) },
    payment: { findUnique: jest.fn(), create: jest.fn() },
  };
  const service = new PaymentsService({
    order: { findFirst: jest.fn().mockResolvedValue(stale) },
    $transaction: (callback: (client: typeof tx) => unknown) => callback(tx),
  } as never, {} as never, {} as never, {} as never, {} as never, {} as never, {} as never);
  jest.spyOn(service, 'providerFor').mockResolvedValue({ provider: provider as never, credentials: null });

  await expect(service.createCommerceCheckout({
    orderId: stale.id, tenantId: 'tenant-a', title: 'Pedido #1001',
    amountCents: stale.totalCents, currency: stale.currency,
  })).rejects.toThrow('El total del pedido cambió');
  expect(tx.payment.create).not.toHaveBeenCalled();
  expect(provider.createCheckout).not.toHaveBeenCalled();
});
