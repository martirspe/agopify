import { createHmac } from 'node:crypto';
import { WooCommerceAdapter } from './woocommerce.adapter';

describe('WooCommerceAdapter checkout product verification', () => {
  it('shares the checkout deadline with variation reads and rejects incomplete results', async () => {
    const signal = new AbortController().signal;
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        Response.json({
          id: 9,
          name: 'Taza',
          type: 'variable',
          variations: [10],
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    try {
      await expect(
        new WooCommerceAdapter().fetchProductById(
          {
            tenantId: 'fixture',
            integrationId: 'fixture',
            baseUrl: 'https://93.184.216.34',
            credentials: {
              consumerKey: 'fixture-key',
              consumerSecret: 'fixture-secret',
            },
            configuration: {},
          },
          '9',
          signal,
        ),
      ).resolves.toBeNull();
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      for (const [, options] of fetchSpy.mock.calls) {
        expect(options).toMatchObject({ signal, redirect: 'error' });
      }
    } finally {
      fetchSpy.mockRestore();
    }
  });
});

describe('WooCommerceAdapter.verifyWebhook', () => {
  const adapter = new WooCommerceAdapter();

  it('accepts a valid HMAC signature', async () => {
    const body = Buffer.from('{"id":9}');
    const secret = 'whsec';
    const signature = createHmac('sha256', secret)
      .update(body)
      .digest('base64');
    const result = await adapter.verifyWebhook(
      {
        'x-wc-webhook-signature': signature,
        'x-wc-webhook-topic': 'product.updated',
        'x-wc-webhook-delivery-id': 'del-1',
      },
      body,
      { webhookSecret: secret },
    );
    expect(result.valid).toBe(true);
    expect(result.eventId).toBe('del-1');
    expect(result.eventType).toBe('product.updated');
  });

  it('rejects a bad signature', async () => {
    const result = await adapter.verifyWebhook(
      {
        'x-wc-webhook-signature': 'nope',
        'x-wc-webhook-delivery-id': 'del-2',
      },
      Buffer.from('{}'),
      { webhookSecret: 'whsec' },
    );
    expect(result.valid).toBe(false);
  });
});
