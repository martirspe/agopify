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
import { catalogContentFields, followsCatalogSource, jsonObject, type CatalogContentMode } from './catalog-content-policy';
import type { NormalizedProduct } from './commerce-platform.types';
import { externalVariantKey, handleForExternalProduct } from './product-normalizer';

export type CatalogWriteResult = {
  operation: 'created' | 'updated' | 'unchanged';
  productId: string;
  importedPhotos?: Array<{ id: string; url: string }>;
};

function copyHash(value: string | string[] | null): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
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
    contentMode: CatalogContentMode = 'preserve',
  ): Promise<CatalogWriteResult> {
    const existingMap =
      await this.prisma.commerceIntegrationResource.findUnique({
        where: {
          tenantId,
          integrationId_resourceType_externalId: {
            integrationId,
            resourceType: 'PRODUCT',
            externalId: product.source.externalProductId,
          },
        },
      });
    const remoteUpdatedAt = product.source.externalUpdatedAt
      ? new Date(product.source.externalUpdatedAt)
      : null;
    const externalUpdatedAt = remoteUpdatedAt && Number.isFinite(remoteUpdatedAt.getTime())
      ? remoteUpdatedAt
      : existingMap?.externalUpdatedAt ?? null;
    if (existingMap?.internalId && existingMap.externalUpdatedAt && externalUpdatedAt &&
        externalUpdatedAt < existingMap.externalUpdatedAt) {
      return { operation: 'unchanged', productId: existingMap.internalId };
    }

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
    const previousMetadata = jsonObject(existingMap?.metadata);
    const observedFields = new Set(product.contentFields ?? catalogContentFields);
    const previousCopy = jsonObject(previousMetadata.lastImportedCopy);
    const lastImportedCopy = {
      ...previousCopy,
      ...Object.fromEntries([...observedFields].map(field => [field, copyHash(incomingCopy[field])])),
    };
    const metadata = {
      ...previousMetadata,
      platform: product.source.platform,
      lastImportedCopy,
      sourceCopy: {
        ...jsonObject(previousMetadata.sourceCopy),
        ...Object.fromEntries([...observedFields].map(field => [field, incomingCopy[field]])),
      },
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
        const editedSinceSync =
          existingMap.lastSyncedAt !== null &&
          current.updatedAt > existingMap.lastSyncedAt;
        const modifiedLocally = (field: keyof typeof incomingCopy) =>
          typeof previousCopy[field] === 'string'
            ? copyHash(current[field]) !== previousCopy[field]
            : editedSinceSync;
        const fieldModes = jsonObject(jsonObject(existingMap.metadata).contentFieldModes);
        const previouslyPreserved = jsonObject(jsonObject(existingMap.metadata).preservedCopy);
        const preserve = (field: keyof typeof incomingCopy) =>
          fieldModes[field] === 'local' ||
          (!followsCatalogSource(fieldModes[field], contentMode) &&
            (previouslyPreserved[field] === true || modifiedLocally(field)));
        // Historical imports sometimes stored HTML in plain fields. Clean only
        // those unversioned values; authored content must keep its formatting.
        const legacyCopy = {
          name: () => cleanCatalogLabel(current.name) ?? incomingCopy.name,
          descriptionFull: () => current.descriptionFull?.startsWith('<!--agopify:')
            ? current.descriptionFull
            : cleanCatalogText(current.descriptionFull),
          descriptionShort: () => catalogShortDescription(cleanCatalogText(current.descriptionShort), null),
          brand: () => cleanCatalogLabel(current.brand),
          categories: () => current.categories.flatMap(category => {
            const label = cleanCatalogLabel(category);
            return label ? [label] : [];
          }),
        };
        const copy = Object.fromEntries(catalogContentFields.map(field => {
          if (!observedFields.has(field)) return [field, current[field]];
          if (!preserve(field)) return [field, incomingCopy[field]];
          const legacy = fieldModes[field] !== 'local' && typeof previousCopy[field] !== 'string';
          return [field, legacy ? legacyCopy[field]() : current[field]];
        })) as typeof incomingCopy;
        const preservedCopy = Object.fromEntries(
          catalogContentFields.filter(field => observedFields.has(field)
            ? preserve(field) && (previouslyPreserved[field] === true || typeof previousCopy[field] === 'string' ||
              !isDeepStrictEqual(copy[field], incomingCopy[field]))
            : previouslyPreserved[field] === true).map(field => [field, true]),
        );
        const savedLocalCopy = { ...jsonObject(jsonObject(existingMap.metadata).savedLocalCopy) };
        for (const field of catalogContentFields) {
          if (observedFields.has(field) && !preserve(field) &&
              (modifiedLocally(field) || previouslyPreserved[field] === true) && current[field] !== undefined &&
              !isDeepStrictEqual(current[field], incomingCopy[field])) {
            savedLocalCopy[field] = current[field];
          }
        }
        const attributeValues = {
          ...jsonObject(current.attributeValues),
          ...attributes,
        } as Prisma.InputJsonObject;
        const commercialChanged =
          Object.entries(commercialData).some(([key, value]) =>
            !isDeepStrictEqual(current[key as keyof typeof commercialData], value),
          ) ||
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
              externalUpdatedAt,
              metadata: { ...metadata, preservedCopy, savedLocalCopy } as Prisma.InputJsonObject,
            },
          }),
          ...this.variantWrites(tenantId, current.id, product),
        ]);
        const importedPhotos = await this.syncMedia(tenantId, current.id, product);
        return {
          operation: unchanged ? 'unchanged' : 'updated',
          productId: current.id,
          ...(importedPhotos.length ? { importedPhotos } : {}),
        };
      }
    }

    const createProduct = (handle: string) => this.prisma.$transaction(async tx => {
      const result = await tx.product.create({ data: {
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
      }, select: { id: true } });
      const observed = {
        internalId: result.id,
        metadata,
        lastSyncedAt: new Date(),
        externalUpdatedAt,
      };
      if (existingMap) {
        await tx.commerceIntegrationResource.update({
          where: { id: existingMap.id, tenantId, updatedAt: existingMap.updatedAt },
          data: observed,
        });
      } else {
        await tx.commerceIntegrationResource.create({ data: {
          tenantId,
          integrationId,
          resourceType: 'PRODUCT',
          externalId: product.source.externalProductId,
          ...observed,
        } });
      }
      for (const write of this.variantWrites(tenantId, result.id, product, tx)) await write;
      return result;
    });
    const created = await createProduct(handle).catch((error: unknown) => {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) ||
          error.code !== 'P2002' || !isDeepStrictEqual(error.meta?.target, ['tenantId', 'handle'])) {
        throw error;
      }
      // Retry after rollback, keeping each connection's product and inventory separate.
      const sourceHash = copyHash([integrationId, product.source.externalProductId]);
      const suffix = `-${sourceHash.slice(0, 24)}`;
      return createProduct(`${handle.slice(0, 120 - suffix.length)}${suffix}`);
    });
    const importedPhotos = await this.syncMedia(tenantId, created.id, product);
    return {
      operation: 'created',
      productId: created.id,
      ...(importedPhotos.length ? { importedPhotos } : {}),
    };
  }

  private variantWrites(
    tenantId: string,
    productId: string,
    product: NormalizedProduct,
    db: Pick<Prisma.TransactionClient, 'productVariant'> = this.prisma,
  ) {
    return product.variants.slice(0, 100).map(variant => {
      const sourceOptions = variant.options.slice(0, 3);
      // Keep the original key so cleanup does not replace variants referenced by orders.
      const combinationKey = externalVariantKey(variant);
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
      return db.productVariant.upsert({
        where: {
          productId_combinationKey: { productId, combinationKey },
          product: { tenantId },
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
    });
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
