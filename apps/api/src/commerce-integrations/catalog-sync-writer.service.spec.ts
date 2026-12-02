import { ProductStatus } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';
import { CatalogSyncWriterService } from './catalog-sync-writer.service';
import { normalizeExternalProduct } from './product-normalizer';

const context = {
  tenantId: 'tenant',
  integrationId: 'integration',
  platform: 'woocommerce',
} as const;
const lastSyncedAt = new Date('2026-01-01');

function setup(updatedAt: Date, descriptionShort: string) {
  const mapping = {
    id: 'mapping',
    internalId: 'product',
    lastSyncedAt,
    updatedAt: lastSyncedAt,
    metadata: { platform: 'woocommerce' },
  };
  const current = {
    id: 'product',
    updatedAt,
    name: 'Termo',
    descriptionShort,
    descriptionFull: '<p>Acero inoxidable.</p>',
    categories: [],
    basePriceCents: 1000,
    compareAtPriceCents: null,
    currency: 'PEN',
    brand: null,
    sku: null,
    stockUnlimited: true,
    stockQty: null,
    attributeValues: {},
    status: ProductStatus.ACTIVE,
  };
  const prisma = {
    commerceIntegrationResource: {
      findUnique: jest.fn().mockResolvedValue(mapping),
      update: jest.fn(),
    },
    product: {
      findFirst: jest.fn().mockResolvedValue(current),
      update: jest.fn(),
    },
    productVariant: { upsert: jest.fn() },
    productMedia: { findMany: jest.fn(), createManyAndReturn: jest.fn() },
    $transaction: jest.fn(),
  };
  const product = normalizeExternalProduct(
    {
      id: 'source',
      title: 'Termo',
      shortDescription: '<p>Acero inoxidable.</p>',
      description: '<p>Acero inoxidable.</p>',
      priceCents: 1000,
      variants: [
        { id: 'v1', options: [{ name: 'Color', value: '<b>Azul</b>' }] },
      ],
    },
    context,
  );
  const writer = new CatalogSyncWriterService(
    prisma as unknown as PrismaService,
  );
  return { prisma, writer, product, current, mapping };
}

describe('CatalogSyncWriterService', () => {
  it('returns imported gallery photos on a full sync while preserving merchant photos', async () => {
    const { prisma, writer, product } = setup(lastSyncedAt, 'Acero inoxidable.');
    const oldPhoto = { id: 'old-photo', url: 'https://shop.example.pe/old.png' };
    const legacyPhoto = { id: 'legacy-photo', url: 'https://shop.example.pe/legacy.png' };
    prisma.productMedia.findMany.mockResolvedValue([
      { ...oldPhoto, kind: 'image', sourceHash: 'ext:woocommerce:33' },
      { ...legacyPhoto, kind: 'image', sourceHash: null },
      { id: 'manual', url: 'https://cdn.example.pe/manual.webp', kind: 'image', sourceHash: null },
    ]);
    const result = await writer.upsertNormalizedProduct('tenant', 'integration', {
      ...product,
      images: [{ url: legacyPhoto.url }],
    });

    expect(result.importedPhotos?.map(({ id, url }) => ({ id, url }))).toEqual([oldPhoto, legacyPhoto]);
    expect(prisma.productMedia.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { productId: 'product', product: { tenantId: 'tenant' } },
    }));
    expect(prisma.productMedia.createManyAndReturn).not.toHaveBeenCalled();
  });

  it('updates legacy copy on a sync with identical price and stock and keeps the variant key', async () => {
    const { prisma, writer, product } = setup(
      lastSyncedAt,
      '<p>Acero inoxidable.</p>',
    );
    await expect(
      writer.upsertNormalizedProduct('tenant', 'integration', product),
    ).resolves.toEqual({ productId: 'product', operation: 'updated' });
    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'product', tenantId: 'tenant', updatedAt: lastSyncedAt },
        data: expect.objectContaining({
          descriptionShort: 'Acero inoxidable.',
          descriptionFull: 'Acero inoxidable.',
        }),
      }),
    );
    expect(prisma.productVariant.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          productId_combinationKey: {
            productId: 'product',
            combinationKey: 'Color=<b>Azul</b>',
          },
        },
        update: expect.objectContaining({ option1Value: 'Azul' }),
      }),
    );
  });

  it('preserves merchant text through cleanup and later source updates', async () => {
    const { prisma, writer, product, current, mapping } = setup(
      new Date('2026-01-02'),
      '<p>Texto del comercio</p>',
    );
    await writer.upsertNormalizedProduct('tenant', 'integration', product);
    const update = prisma.product.update.mock.calls[0][0].data;
    expect(update.descriptionShort).toBe('Texto del comercio');
    Object.assign(current, update);
    Object.assign(
      mapping,
      prisma.commerceIntegrationResource.update.mock.calls[0][0].data,
    );
    await writer.upsertNormalizedProduct('tenant', 'integration', {
      ...product,
      shortDescription: 'Texto nuevo del proveedor.',
      description: 'Acero inoxidable. Incluye funda.',
    });
    expect(prisma.product.update.mock.calls[1][0].data).toMatchObject({
      descriptionShort: 'Texto del comercio',
      descriptionFull: 'Acero inoxidable. Incluye funda.',
    });
  });
});
