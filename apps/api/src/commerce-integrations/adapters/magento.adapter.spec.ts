import { MagentoAdapter } from './magento.adapter';

describe('Magento configurable inventory', () => {
  it('reads stock for each child whose product payload omits quantity', async () => {
    const signal = new AbortController().signal;
    const children = [
      { id: 2, sku: 'blue-variant', name: 'Blue', price: 15.5, status: 1 },
      { id: 3, sku: 'red-variant', name: 'Red', price: 21, status: 2 },
      { id: 4, sku: 'green-variant', name: 'Green', price: 10, status: 1,
        extension_attributes: { stock_item: { qty: 4, is_in_stock: true } } },
    ];
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/store/websites')) return Response.json([{ id: 1, code: 'base' }]);
      if (path.includes('/stock-resolver/')) return Response.json({ message: 'Request does not match any route.' }, { status: 404 });
      if (path.endsWith('/products/notebook')) {
        return Response.json({ id: 1, sku: 'notebook', name: 'Notebook', type_id: 'configurable', status: 1 });
      }
      if (path.endsWith('/children')) return Response.json(children);
      if (path.endsWith('/stockItems/blue-variant')) return Response.json({ qty: 8, is_in_stock: true });
      if (path.endsWith('/stockItems/red-variant')) return Response.json({ qty: 5, is_in_stock: true });
      throw new Error('Unexpected fixture request');
    });
    try {
      const adapter = new MagentoAdapter();
      const product = await adapter.fetchProductById({
        tenantId: 'fixture', integrationId: 'fixture', baseUrl: 'https://93.184.216.34',
        credentials: { accessToken: 'fixture' }, configuration: {},
      }, 'notebook', signal);
      expect(product?.variants).toMatchObject([
        { id: 'blue-variant', priceCents: 1550, inventory: [{ availableQuantity: 8, isAvailable: true }] },
        { id: 'red-variant', priceCents: 2100, inventory: [{ availableQuantity: 5, isAvailable: false }] },
        { id: 'green-variant', priceCents: 1000, inventory: [{ availableQuantity: 4, isAvailable: true }] },
      ]);
      expect(fetchSpy).toHaveBeenCalledTimes(6);
      for (const [, options] of fetchSpy.mock.calls) expect(options?.signal).toBe(signal);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it.each([true, false])('resolves the website stock and never substitutes physical inventory (MSI readable %s)', async (readable) => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/store/websites')) return Response.json([{ id: 1, code: 'base' }, { id: 2, code: 'outlet' }]);
      if (path === '/rest/outlet/V1/store/storeConfigs') return Response.json([{ code: 'outlet', website_id: 2 }]);
      if (path === '/rest/outlet/V1/inventory/stock-resolver/website/outlet') return Response.json({ stock_id: 9 });
      if (path === '/rest/outlet/V1/products/notebook') return Response.json({ id: 1, sku: 'notebook', name: 'Notebook', type_id: 'configurable', status: 1 });
      if (path.endsWith('/children')) return Response.json([{ id: 2, sku: 'blue', name: 'Blue', price: 10, status: 1,
        extension_attributes: { stock_item: { qty: 25, is_in_stock: true } } }]);
      if (path === '/rest/outlet/V1/inventory/get-product-salable-quantity/blue/9') {
        return readable ? Response.json(2) : new Response(null, { status: 403 });
      }
      throw new Error('Unexpected fixture request');
    });
    try {
      const adapter = new MagentoAdapter();
      const context = {
        tenantId: 'fixture', integrationId: 'fixture', baseUrl: 'https://93.184.216.34',
        credentials: { accessToken: 'fixture', storeCode: 'outlet' }, configuration: {},
      };
      const signal = new AbortController().signal;
      const product = await adapter.fetchProductById(context, 'notebook', signal);
      expect(product?.variants?.[0].inventory).toEqual(
        readable ? [{ isAvailable: true, availableQuantity: 2 }] : [{ isAvailable: false }],
      );
      expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/stockItems/'))).toBe(false);
      expect(await adapter.fetchProductById({ ...context, credentials: { accessToken: 'fixture' } },
        'notebook', signal)).toBeNull();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
