import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { Injectable } from '@nestjs/common';
import { Prisma, ProductChannelKind, ProductStatus } from '@prisma/client';
import {
  catalogShortDescription,
  cleanCatalogLabel,
  cleanCatalogText,
} from '../catalog/catalog-copy';
import { PrismaService } from '../prisma/prisma.service';
import type { NormalizedProduct } from './commerce-platform.types';
import { handleForExternalProduct } from './product-normalizer';

export type CatalogWriteResult = {
  operation: 'created' | 'updated' | 'unchanged';
  productId: string;
  importedPhotos?: Array<{ id: string; url: string }>;
};

function copyHash(value: string | string[] | null): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function jsonObject(
  value: Prisma.JsonValue | null | undefined,
): Prisma.JsonObject {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}

/**
 * Upserts a normalized external product into the existing unified Product catalog.
 * Manual products without a CommerceIntegrationResource mapping are never overwritten by external id alone.
 */
@Injectable()
export class CatalogSyncWriterService {
  constructor(private readonly prisma: PrismaService) {}

  async upsertNormalizedProduct(
    tenantId: string,
    integrationId: string,
    product: NormalizedProduct,
  ): Promise<CatalogWriteResult> {
    const existingMap =
      await this.prisma.commerceIntegrationResource.findUnique({
        where: {
          integrationId_resourceType_externalId: {
            integrationId,
            resourceType: 'PRODUCT',
            externalId: product.source.externalProductId,
          },
        },
      });

    const handle = handleForExternalProduct(
      product.source.platform,
      product.source.externalProductId,
      product.slug,
    );

    const stockUnlimited = product.availableQuantity == null;
    const status =
      product.status === 'active' && product.isAvailable
        ? ProductStatus.ACTIVE
        : ProductStatus.DRAFT;
    const incomingCopy = {
      name: product.title,
      descriptionShort: product.shortDescription ?? null,
      descriptionFull: product.description ?? null,
      brand: product.brand ?? null,
      categories: product.categories
        .map((category) => category.name)
        .slice(0, 20),
    };
    const lastImportedCopy = {
      name: copyHash(incomingCopy.name),
      descriptionShort: copyHash(incomingCopy.descriptionShort),
      descriptionFull: copyHash(incomingCopy.descriptionFull),
      brand: copyHash(incomingCopy.brand),
      categories: copyHash(incomingCopy.categories),
    };
    const metadata = {
      ...jsonObject(existingMap?.metadata),
      platform: product.source.platform,
      lastImportedCopy,
    } as Prisma.InputJsonObject;
    const commercialData = {
      basePriceCents: product.priceCents,
      compareAtPriceCents: product.compareAtPriceCents ?? null,
      currency: product.currency?.slice(0, 3).toUpperCase() || 'PEN',
      sku: product.sku ?? null,
      stockUnlimited,
      stockQty: stockUnlimited
        ? null
        : Math.max(0, product.availableQuantity ?? 0),
    };
    const attributes = JSON.parse(
      JSON.stringify(product.attributes),
    ) as Prisma.InputJsonObject;

    if (existingMap?.internalId) {
      const current = await this.prisma.product.findFirst({
        where: { id: existingMap.internalId, tenantId },
      });
      if (current) {
        const previousCopy = jsonObject(
          jsonObject(existingMap.metadata).lastImportedCopy,
        );
        const editedSinceSync =
          existingMap.lastSyncedAt !== null &&
          current.updatedAt > existingMap.lastSyncedAt;
        const wasEdited = (field: keyof typeof incomingCopy) =>
          typeof previousCopy[field] === 'string'
            ? copyHash(current[field]) !== previousCopy[field]
            : editedSinceSync;
        // Legacy mappings have no source baseline. Keep local text when an edit
        // happened after the last sync, and clean it with the same catalog rules.
        const copy = {
          name: wasEdited('name')
            ? (cleanCatalogLabel(current.name) ?? incomingCopy.name)
            : incomingCopy.name,
          descriptionFull: wasEdited('descriptionFull')
            ? cleanCatalogText(current.descriptionFull)
            : incomingCopy.descriptionFull,
          descriptionShort: wasEdited('descriptionShort')
            ? catalogShortDescription(
                cleanCatalogText(current.descriptionShort),
                null,
              )
            : incomingCopy.descriptionShort,
          brand: wasEdited('brand')
            ? cleanCatalogLabel(current.brand)
            : incomingCopy.brand,
          categories: wasEdited('categories')
            ? current.categories.flatMap((category) => {
                const label = cleanCatalogLabel(category);
                return label ? [label] : [];
              })
            : incomingCopy.categories,
        };
        const attributeValues = {
          ...jsonObject(current.attributeValues),
          ...attributes,
        } as Prisma.InputJsonObject;
        const commercialChanged =
          current.basePriceCents !== commercialData.basePriceCents ||
          current.stockQty !== commercialData.stockQty ||
          (current.status !== ProductStatus.ARCHIVED &&
            current.status !== status);
        const copyChanged = Object.entries(copy).some(
          ([field, value]) =>
            !isDeepStrictEqual(current[field as keyof typeof copy], value),
        );
        const attributesChanged = !isDeepStrictEqual(
          jsonObject(current.attributeValues),
          attributeValues,
        );
        const unchanged =
          !commercialChanged && !copyChanged && !attributesChanged;
        const update = {
          ...copy,
          ...(attributesChanged ? { attributeValues } : {}),
          ...(commercialChanged ? commercialData : {}),
          status:
            current.status === ProductStatus.ARCHIVED ? current.status : status,
        };
        await this.prisma.$transaction([
          ...(!unchanged
            ? [
                this.prisma.product.update({
                  where: {
                    id: current.id,
                    tenantId,
                    updatedAt: current.updatedAt,
                  },
                  data: update,
                }),
              ]
            : []),
          this.prisma.commerceIntegrationResource.update({
            where: {
              id: existingMap.id,
              tenantId,
              updatedAt: existingMap.updatedAt,
            },
            data: {
              lastSyncedAt: new Date(),
              externalUpdatedAt: product.source.externalUpdatedAt
                ? new Date(product.source.externalUpdatedAt)
                : null,
              metadata,
            },
          }),
        ]);
        if (product.variants.length) {
          await this.syncVariants(current.id, product);
        }
        const importedPhotos = await this.syncMedia(tenantId, current.id, product);
        return {
          operation: unchanged ? 'unchanged' : 'updated',
          productId: current.id,
          ...(importedPhotos.length ? { importedPhotos } : {}),
        };
      }
    }

    const created = await this.prisma.product.create({
      data: {
        tenantId,
        handle,
        ...incomingCopy,
        ...commercialData,
        attributeValues: attributes,
        status,
        // Imported products are sellable in chats right away; the store stays opt-in.
        channelListings: {
          create: (
            Object.values(ProductChannelKind) as ProductChannelKind[]
          ).map((channel) => {
            const isPublished =
              status === ProductStatus.ACTIVE &&
              channel !== ProductChannelKind.STORE;
            return {
              channel,
              isPublished,
              publishedAt: isPublished ? new Date() : null,
            };
          }),
        },
      },
    });

    await this.prisma.commerceIntegrationResource.upsert({
      where: {
        integrationId_resourceType_externalId: {
          integrationId,
          resourceType: 'PRODUCT',
          externalId: product.source.externalProductId,
        },
      },
      create: {
        tenantId,
        integrationId,
        resourceType: 'PRODUCT',
        externalId: product.source.externalProductId,
        internalId: created.id,
        externalUpdatedAt: product.source.externalUpdatedAt
          ? new Date(product.source.externalUpdatedAt)
          : null,
        lastSyncedAt: new Date(),
        metadata,
      },
      update: {
        internalId: created.id,
        metadata,
        lastSyncedAt: new Date(),
        externalUpdatedAt: product.source.externalUpdatedAt
          ? new Date(product.source.externalUpdatedAt)
          : null,
      },
    });

    if (product.variants.length) {
      await this.syncVariants(created.id, product);
    }
    const importedPhotos = await this.syncMedia(tenantId, created.id, product);
    return {
      operation: 'created',
      productId: created.id,
      ...(importedPhotos.length ? { importedPhotos } : {}),
    };
  }

  private async syncVariants(
    productId: string,
    product: NormalizedProduct,
  ): Promise<void> {
    for (const variant of product.variants.slice(0, 100)) {
      const sourceOptions = variant.options.slice(0, 3);
      // Keep the original key so cleanup does not replace variants referenced by orders.
      const combinationKey =
        sourceOptions
          .map((option) => `${option.name}=${option.value}`)
          .join('|') || variant.externalVariantId;
      const options = sourceOptions.flatMap((option) => {
        const name = cleanCatalogLabel(option.name);
        const value = cleanCatalogLabel(option.value);
        return name && value ? [{ name, value }] : [];
      });
      const optionData = {
        option1Name: options[0]?.name ?? null,
        option1Value: options[0]?.value ?? null,
        option2Name: options[1]?.name ?? null,
        option2Value: options[1]?.value ?? null,
        option3Name: options[2]?.name ?? null,
        option3Value: options[2]?.value ?? null,
        options: options as unknown as Prisma.InputJsonValue,
      };
      await this.prisma.productVariant.upsert({
        where: {
          productId_combinationKey: { productId, combinationKey },
        },
        create: {
          productId,
          sku: variant.sku ?? null,
          priceCents: variant.priceCents,
          isAvailable: variant.isAvailable,
          stockQty: variant.availableQuantity ?? null,
          ...optionData,
          combinationKey,
        },
        update: {
          ...optionData,
          sku: variant.sku ?? null,
          priceCents: variant.priceCents,
          isAvailable: variant.isAvailable,
          stockQty: variant.availableQuantity ?? null,
        },
      });
    }
  }

  private async syncMedia(
    tenantId: string,
    productId: string,
    product: NormalizedProduct,
  ): Promise<Array<{ id: string; url: string }>> {
    const images = product.images.slice(0, 12);
    if (!images.length) return [];
    const existing = await this.prisma.productMedia.findMany({
      where: { productId, product: { tenantId } },
      select: { id: true, kind: true, url: true, sourceHash: true },
    });
    if (existing.length) {
      // Legacy integrations saved the source URL directly, sometimes without an attachment ID.
      const sourceUrls = new Set(images.map((image) => image.url));
      const sourcePrefix = `ext:${product.source.platform}:`;
      return existing.filter((row) => row.kind === 'image' && (
        row.sourceHash?.startsWith(sourcePrefix) ||
        (row.sourceHash === null && sourceUrls.has(row.url))
      ));
    }
    return this.prisma.productMedia.createManyAndReturn({
      data: images.map((image, index) => ({
        productId,
        url: image.url,
        alt: image.altText ?? null,
        sortOrder: image.position ?? index,
        kind: 'image',
        sourceHash: image.externalId
          ? `ext:${product.source.platform}:${image.externalId}`
          : null,
      })),
      select: { id: true, url: true },
    });
  }
}
