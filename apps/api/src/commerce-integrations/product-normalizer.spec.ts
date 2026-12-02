import {
  handleForExternalProduct,
  normalizeExternalProduct,
} from './product-normalizer';

describe('product-normalizer', () => {
  it('normalizes money to integer cents and keeps source identity', () => {
    const normalized = normalizeExternalProduct(
      {
        id: '42',
        title: ' Camisa ',
        priceCents: 1999.4,
        status: 'active',
        inventory: [{ isAvailable: true, availableQuantity: 3 }],
      },
      { tenantId: 't1', integrationId: 'i1', platform: 'woocommerce' },
    );
    expect(normalized.priceCents).toBe(1999);
    expect(normalized.title).toBe('Camisa');
    expect(normalized.source.externalProductId).toBe('42');
    expect(normalized.isAvailable).toBe(true);
  });

  it('builds a stable external handle', () => {
    expect(handleForExternalProduct('magento', 'sku-1', 'Polo Azul')).toContain(
      'magento-sku-1',
    );
  });

  it('cleans imported copy without losing technical details or list structure', () => {
    const normalized = normalizeExternalProduct(
      {
        id: '42',
        title: ' <strong>Serie X</strong> &amp; accesorios ',
        description:
          '<!-- wp:paragraph --><p>Capacidad de 28&nbsp;L. Incluye funda.</p><ul><li>Acero inoxidable</li><li>USB-C</li></ul><script>discard()</script>[gallery ids="12"]',
        shortDescription: '&lt;p&gt;&amp;nbsp;&lt;/p&gt;',
        sku: 'X-28',
        categories: [{ id: '1', name: '<b>Hogar</b>' }],
        images: [
          { url: 'https://example.test/x.png', alt: 'Vista &amp; detalle' },
        ],
      },
      { tenantId: 't1', integrationId: 'i1', platform: 'woocommerce' },
    );
    expect(normalized).toMatchObject({
      title: 'Serie X & accesorios',
      description:
        'Capacidad de 28 L. Incluye funda.\n\n• Acero inoxidable\n• USB-C',
      shortDescription: 'Capacidad de 28 L.',
      sku: 'X-28',
      categories: [{ id: '1', name: 'Hogar' }],
      images: [
        { url: 'https://example.test/x.png', altText: 'Vista & detalle' },
      ],
    });
  });

  it('limits the explicit summary after cleaning and keeps full words', () => {
    const shortDescription = '<p>' + 'Algodón '.repeat(45) + '</p>';
    const product = normalizeExternalProduct(
      {
        id: '43',
        title: 'Serie X',
        shortDescription,
        description: 'Para temperaturas < 40 °C.',
      },
      { tenantId: 't1', integrationId: 'i1', platform: 'woocommerce' },
    );
    expect(product.shortDescription).toBe(
      'Algodón '.repeat(35).trimEnd() + '…',
    );
    expect(product.description).toBe('Para temperaturas < 40 °C.');
  });
});
