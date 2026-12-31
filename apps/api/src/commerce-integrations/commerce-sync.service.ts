import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, Worker } from 'bullmq';
import type { ConnectionOptions } from 'bullmq';
import { Prisma } from '@prisma/client';
import Redis from 'ioredis';
import { MediaService } from '../catalog/media.service';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogSyncWriterService } from './catalog-sync-writer.service';
import { CommerceCredentialsService } from './commerce-credentials.service';
import type { CommercePlatformId } from './commerce-platform.types';
import { PlatformRegistryService } from './platform-registry.service';
import { externalVariantKey } from './product-normalizer';
import { catalogContentMode } from './catalog-content-policy';
import {
  checkoutHeldItems,
  checkoutLiveHolds,
  checkoutOriginQuantities,
  type CheckoutSelection,
  type CheckoutStockEvidence,
  type OriginStock,
  type VerifiedCheckoutOrigin,
} from './checkout-origin-stock';

type SyncJob = {
  tenantId: string;
  integrationId: string;
  executionId: string;
  syncType: 'INITIAL' | 'INCREMENTAL' | 'EVENT' | 'RECONCILIATION';
  externalProductId?: string;
};

type PhotoJob = {
  tenantId: string;
  photoId: string;
  sourceDigest: string;
};

const QUEUE = 'commerce-integration-sync';

function sourceDigest(url: string): string {
  return createHash('sha256').update(url).digest('hex');
}

@Injectable()
export class CommerceSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CommerceSyncService.name);
  private queue?: Queue<SyncJob | PhotoJob>;
  private worker?: Worker<SyncJob | PhotoJob>;
  private redis: Redis | null = null;
  private connection: ConnectionOptions | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly credentials: CommerceCredentialsService,
    private readonly registry: PlatformRegistryService,
    private readonly writer: CatalogSyncWriterService,
    private readonly media: MediaService,
  ) {}

  onModuleInit(): void {
    if (this.config.get<string>('NODE_ENV') === 'test') return;
    const url = this.config.get<string>('REDIS_URL');
    if (!url) return;
    const parsed = new URL(url);
    this.connection = {
      host: parsed.hostname,
      port: Number(parsed.port || 6379),
      username: parsed.username
        ? decodeURIComponent(parsed.username)
        : undefined,
      password: parsed.password
        ? decodeURIComponent(parsed.password)
        : undefined,
      db: Number(parsed.pathname.slice(1) || 0),
      ...(parsed.protocol === 'rediss:' ? { tls: {} } : {}),
    };
    this.redis = new Redis(url, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.redis.on('error', () =>
      this.logger.warn('Commerce sync Redis unavailable'),
    );
    this.queue = new Queue<SyncJob | PhotoJob>(QUEUE, {
      connection: { ...this.connection, maxRetriesPerRequest: 1 },
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 10_000 },
        removeOnComplete: 100,
        removeOnFail: { count: 200 },
      },
    });
    this.worker = new Worker<SyncJob | PhotoJob>(
      QUEUE,
      ({ data }) => 'photoId' in data ? this.copyPhoto(data) : this.process(data),
      { connection: this.connection, concurrency: 2 },
    );
    this.worker.on('error', () =>
      this.logger.warn('Commerce sync worker unavailable'),
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    this.redis?.disconnect();
  }

  async enqueue(job: SyncJob): Promise<void> {
    if (this.queue) {
      await this.queue.add(`${job.syncType}:${job.executionId}`, job, {
        jobId: job.executionId,
      });
      return;
    }
    // Without Redis (local/dev), run inline so connect→sync still works.
    await this.process(job);
  }

  /** Verify the authorized origin without replacing local stock or advancing the checkpoint. */
  async verifyCheckoutSelection(
    tenantId: string,
    sourceId: string,
    selections: CheckoutSelection[],
    signal: AbortSignal,
  ): Promise<VerifiedCheckoutOrigin | 'price_updated' | { availableQuantities: number[] } | false> {
    return this.verifyOriginSelection(tenantId, sourceId, selections, signal, false);
  }

  async verifyDraftSelection(
    tenantId: string,
    sourceId: string,
    selections: CheckoutSelection[],
    signal: AbortSignal,
    orderId: string,
  ): Promise<VerifiedCheckoutOrigin | 'price_updated' | false> {
    const result = await this.verifyOriginSelection(tenantId, sourceId, selections, signal, true, orderId);
    return typeof result === 'object' && 'availableQuantities' in result ? false : result;
  }

  /** Recheck evidence with the caller's catalog locks in place, without any provider I/O. */
  async revalidateCheckoutStock(
    tx: Prisma.TransactionClient,
    tenantId: string,
    evidence: CheckoutStockEvidence,
    orderId?: string,
  ): Promise<boolean> {
    const productId = evidence.selections[0]?.productId;
    if (!productId) return false;
    const { sourceId, sourceRevision, integrationId, integrationRevision } = evidence;
    await tx.$queryRaw`SELECT id FROM "CommerceIntegration" WHERE id = ${integrationId} AND "tenantId" = ${tenantId} FOR SHARE`;
    await tx.$queryRaw`SELECT id FROM "CommerceIntegrationResource" WHERE id = ${sourceId} AND "tenantId" = ${tenantId} FOR SHARE`;
    const source = await tx.commerceIntegrationResource.findFirst({
      where: {
        id: sourceId, tenantId, internalId: productId, updatedAt: sourceRevision,
        resourceType: 'PRODUCT', syncStatus: 'active',
        integration: {
          id: integrationId, tenantId, updatedAt: integrationRevision,
          status: { in: ['CONNECTED', 'SYNCING', 'ERROR'] },
        },
      },
      select: { id: true },
    });
    if (!source) return false;
    const local = await tx.product.findFirst({
      where: { id: productId, tenantId, status: 'ACTIVE' },
      select: {
        currency: true, basePriceCents: true, stockQty: true, stockUnlimited: true,
        variants: { select: { id: true, combinationKey: true, priceCents: true, stockQty: true } },
      },
    });
    if (!local || !evidence.selections.every((selection) => {
      const variant = local.variants.find(({ id }) => id === selection.variantId);
      return local.currency === selection.currency &&
        (selection.variantId
          ? !!variant &&
            (!('combinationKey' in selection) || variant.combinationKey === selection.combinationKey) &&
            (variant.priceCents ?? local.basePriceCents) === selection.unitCents
          : local.variants.length === 0 && local.basePriceCents === selection.unitCents);
    })) return false;
    const quantities = checkoutOriginQuantities(
      productId, local, evidence.selections,
      await checkoutHeldItems(tx, tenantId, productId, orderId),
      await checkoutLiveHolds(tx, tenantId, productId),
    );
    return quantities?.every((quantity, index) => quantity >= evidence.selections[index].quantity) ?? false;
  }

  private async verifyOriginSelection(
    tenantId: string,
    sourceId: string,
    selections: CheckoutSelection[],
    signal: AbortSignal,
    draft: boolean,
    orderId?: string,
  ): Promise<VerifiedCheckoutOrigin | 'price_updated' | { availableQuantities: number[] } | false> {
    const productId = selections[0]?.productId;
    if (!productId || signal.aborted) return false;
    try {
      const source = await this.prisma.commerceIntegrationResource.findFirst({
        where: {
          id: sourceId,
          tenantId,
          resourceType: 'PRODUCT',
          syncStatus: 'active',
          internalId: productId,
          integration: {
            tenantId,
            status: { in: ['CONNECTED', 'SYNCING', 'ERROR'] },
          },
        },
        include: { integration: true },
      });
      if (!source || signal.aborted) return false;
      const integration = source.integration;
      const adapter = this.registry.get(
        integration.platform.toLowerCase() as CommercePlatformId,
      );
      if (
        !adapter.descriptor.connectable ||
        !adapter.capabilities.has('products.read') ||
        !adapter.capabilities.has('pricing.read') ||
        !adapter.capabilities.has('inventory.read')
      )
        return false;

      const context = {
        tenantId,
        integrationId: integration.id,
        baseUrl: integration.baseUrl,
        credentials: this.credentials.open(integration.encryptedCredentials),
        configuration: (integration.configuration ?? {}) as Record<
          string,
          unknown
        >,
      };
      const listener = new AbortController();
      let external;
      try {
        external = await Promise.race([
          adapter.fetchProductById(context, source.externalId, signal),
          once(signal, 'abort', { signal: listener.signal }).then(() => null),
        ]);
      } finally {
        listener.abort();
      }
      if (!external || signal.aborted || external.id !== source.externalId)
        return false;
      const remote = adapter.normalizeProduct(external, context);
      if (remote.status !== 'active' || !remote.isAvailable) return false;

      const [currentSource, local, heldItems, liveHolds] =
        await this.prisma.$transaction(
          [
        this.prisma.commerceIntegrationResource.findFirst({
          where: {
            id: source.id,
            tenantId,
            internalId: productId,
            updatedAt: source.updatedAt,
            integration: { tenantId, updatedAt: integration.updatedAt },
          },
          select: { id: true },
        }),
        this.prisma.product.findFirst({
          where: { id: productId, tenantId, status: 'ACTIVE' },
          select: {
            currency: true,
            updatedAt: true,
            basePriceCents: true,
                stockQty: true,
                stockUnlimited: true,
            variants: {
                  select: {
                    id: true,
                    combinationKey: true,
                    priceCents: true,
                    stockQty: true,
                  },
            },
          },
        }),
            checkoutHeldItems(this.prisma, tenantId, productId, orderId),
            checkoutLiveHolds(this.prisma, tenantId, productId),
          ],
          { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
        );
      if (!currentSource || !local || signal.aborted) return false;
      if (
        source.externalUpdatedAt &&
        remote.source.externalUpdatedAt &&
        new Date(remote.source.externalUpdatedAt) < source.externalUpdatedAt
      )
        return false;
      const priceUpdates = new Map<string | null, { from: number; to: number }>();
      const originStocks: OriginStock[] = [];
      const matches = selections.every((selection) => {
        if (
          local.currency !== selection.currency ||
          (remote.currency && remote.currency !== selection.currency)
        )
          return false;
        const variant = local.variants.find(
          ({ id }) => id === selection.variantId,
        );
        if (selection.variantId && !variant) return false;
        const matchesByKey = variant
          ? remote.variants.filter(
              (candidate) =>
                externalVariantKey(candidate) === variant.combinationKey,
            )
          : [];
        if (draft && variant && matchesByKey.length !== 1) return false;
        const offer = variant
          ? matchesByKey[0]
          : remote.variants.length || local.variants.length
            ? undefined
            : remote;
        if (!offer?.isAvailable ||
            (variant?.priceCents ?? local.basePriceCents) !== selection.unitCents ||
            !Number.isSafeInteger(offer.priceCents) || offer.priceCents < 0 ||
            offer.priceCents > 2_147_483_647) return false;
        if (draft) {
          const rawPrice = variant
            ? external.variants?.find((row) => row.id === matchesByKey[0].externalVariantId)?.priceCents
            : external.priceCents;
          if (offer.availableQuantity == null || !rawPrice || !Number.isSafeInteger(rawPrice) ||
              rawPrice <= 0 || rawPrice !== offer.priceCents) return false;
        }
        originStocks.push({
          ...selection, combinationKey: variant?.combinationKey ?? null,
          reported: offer.availableQuantity ?? null,
        });
        if (offer.priceCents !== selection.unitCents) {
          // Adapters may normalize an omitted amount to zero.
          if (offer.priceCents === 0) return false;
          priceUpdates.set(selection.variantId, {
            from: selection.unitCents,
            to: offer.priceCents,
          });
        }
        return true;
      });
      if (!matches || signal.aborted) return false;
      const availableQuantities = checkoutOriginQuantities(productId, local, originStocks, heldItems, liveHolds);
      if (!availableQuantities) return false;
      if (
        availableQuantities.some(
          (quantity, index) => quantity < selections[index].quantity,
        )
      )
        return { availableQuantities };
      if (!priceUpdates.size) {
        return {
          sourceId: source.id, sourceRevision: source.updatedAt,
          integrationId: integration.id, integrationRevision: integration.updatedAt,
          selections: originStocks,
        };
      }
      await this.prisma.$transaction(async (tx) => {
        const current = await tx.commerceIntegrationResource.findFirst({
          where: {
            id: source.id,
            tenantId,
            updatedAt: source.updatedAt,
            internalId: productId,
            integration: { tenantId, updatedAt: integration.updatedAt },
          },
          select: { id: true },
        });
        if (!current || signal.aborted) throw new Error('Checkout source changed');
        for (const [variantId, price] of priceUpdates) {
          const productWhere = {
            tenantId,
            id: productId,
            updatedAt: local.updatedAt,
            status: 'ACTIVE' as const,
          };
          const changed = variantId
            ? await tx.productVariant.updateMany({
                where: {
                  id: variantId,
                  product: productWhere,
                  combinationKey: local.variants.find(({ id }) => id === variantId)?.combinationKey,
                  isAvailable: true,
                  priceCents: price.from,
                },
                data: { priceCents: price.to },
              })
            : await tx.product.updateMany({
                where: { ...productWhere, basePriceCents: price.from },
                data: { basePriceCents: price.to },
              });
          if (changed.count !== 1 || signal.aborted)
            throw new Error('Checkout offer changed');
        }
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      return 'price_updated';
    } catch {
      return false;
    }
  }

  private async enqueuePhotos(
    sync: SyncJob,
    photos: Array<{ id: string; url: string }> = [],
  ): Promise<void> {
    for (const photo of photos) {
      if (this.media.isOwnUpload(sync.tenantId, photo.url)) continue;
      const job: PhotoJob = {
        tenantId: sync.tenantId,
        photoId: photo.id,
        sourceDigest: sourceDigest(photo.url),
      };
      if (this.queue) {
        await this.queue.add('copy-product-photo', job, {
          jobId: `photo-${sync.executionId}-${job.photoId}`,
          priority: 10,
          removeOnComplete: true,
        });
      } else {
        try {
          await this.copyPhoto(job);
        } catch {
          this.logger.warn(`Could not copy imported photo id=${job.photoId}`);
        }
      }
    }
  }

  private async copyPhoto(job: PhotoJob): Promise<void> {
    const where = {
      id: job.photoId,
      kind: 'image',
      product: { tenantId: job.tenantId },
    };
    const photo = await this.prisma.productMedia.findFirst({
      where,
      select: { url: true },
    });
    if (!photo || sourceDigest(photo.url) !== job.sourceDigest) return;
    try {
      const url = await this.media.storeImportedPhoto(job.tenantId, photo.url);
      const updated = await this.prisma.productMedia.updateMany({
        where: { ...where, url: photo.url },
        data: { url },
      });
      if (!updated.count) await this.media.remove(job.tenantId, [url]);
    } catch {
      // BullMQ persists error details. Keep source URLs and provider errors out of Redis.
      throw new Error('No pudimos guardar la foto importada.');
    }
  }

  private async process(job: SyncJob): Promise<void> {
    const { tenantId, integrationId, executionId, syncType, externalProductId } =
      job;
    const startedAt = new Date();
    await this.prisma.commerceSyncExecution.updateMany({
      where: { id: executionId, tenantId },
      data: { status: 'RUNNING', startedAt },
    });
    await this.prisma.commerceIntegration.updateMany({
      where: { id: integrationId, tenantId },
      data: { status: 'SYNCING', lastError: null },
    });

    try {
      const integration = await this.prisma.commerceIntegration.findFirst({
        where: { id: integrationId, tenantId },
      });
      if (!integration) throw new Error('integration missing');

      const platform = integration.platform.toLowerCase() as CommercePlatformId;
      const adapter = this.registry.get(platform);
      const creds = this.credentials.open(integration.encryptedCredentials);
      const context = {
        tenantId,
        integrationId,
        baseUrl: integration.baseUrl,
        credentials: creds,
        configuration: (integration.configuration ?? {}) as Record<string, unknown>,
      };

      let created = 0;
      let updated = 0;
      let unchanged = 0;
      let failed = 0;
      let total = 0;
      let checkpoint: Record<string, unknown> = {};

      if (syncType === 'EVENT' && externalProductId) {
        const external = await adapter.fetchProductById(context, externalProductId);
        if (external) {
          total = 1;
          const normalized = adapter.normalizeProduct(external, {
            tenantId,
            integrationId,
          });
          const result = await this.writer.upsertNormalizedProduct(
            tenantId,
            integrationId,
            normalized,
            catalogContentMode(integration.syncSettings),
          );
          await this.enqueuePhotos(job, result.importedPhotos);
          if (result.operation === 'created') created += 1;
          else if (result.operation === 'updated') updated += 1;
          else unchanged += 1;
        }
      } else {
        let cursor: string | null = null;
        let pages = 0;
        const updatedSince =
          syncType === 'INCREMENTAL' && integration.lastSyncAt
            ? integration.lastSyncAt.toISOString()
            : null;
        do {
          const page = await adapter.fetchProducts(context, {
            cursor,
            pageSize: 50,
            updatedSince,
          });
          for (const item of page.items) {
            total += 1;
            try {
              const normalized = adapter.normalizeProduct(item, {
                tenantId,
                integrationId,
              });
              const result = await this.writer.upsertNormalizedProduct(
                tenantId,
                integrationId,
                normalized,
                catalogContentMode(integration.syncSettings),
              );
              await this.enqueuePhotos(job, result.importedPhotos);
              if (result.operation === 'created') created += 1;
              else if (result.operation === 'updated') updated += 1;
              else unchanged += 1;
            } catch (error) {
              failed += 1;
              this.logger.warn(
                `Sync item failed integration=${integrationId} external=${item.id}`,
              );
              void error;
            }
          }
          cursor = page.nextCursor ?? null;
          checkpoint = { cursor, pages: ++pages };
          if (pages >= 200) break;
        } while (cursor);
      }

      const completedAt = new Date();
      const status =
        failed > 0 && created + updated + unchanged > 0
          ? 'PARTIAL'
          : failed > 0
            ? 'FAILED'
            : 'COMPLETED';
      await this.prisma.commerceSyncExecution.update({
        where: { id: executionId },
        data: {
          status,
          completedAt,
          durationMs: completedAt.getTime() - startedAt.getTime(),
          totalItems: total,
          createdItems: created,
          updatedItems: updated,
          unchangedItems: unchanged,
          failedItems: failed,
          checkpoint: checkpoint as Prisma.InputJsonValue,
          errorSummary: failed ? `${failed} productos con error` : null,
        },
      });
      await this.prisma.commerceIntegration.updateMany({
        where: { id: integrationId, tenantId },
        data: {
          status: status === 'FAILED' ? 'ERROR' : 'CONNECTED',
          lastSyncAt: completedAt,
          lastError: status === 'FAILED' ? `${failed} productos con error` : null,
        },
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Error de sincronización';
      await this.prisma.commerceSyncExecution.updateMany({
        where: { id: executionId, tenantId },
        data: {
          status: 'FAILED',
          completedAt: new Date(),
          errorSummary: message.slice(0, 500),
        },
      });
      await this.prisma.commerceIntegration.updateMany({
        where: { id: integrationId, tenantId },
        data: { status: 'ERROR', lastError: message.slice(0, 500) },
      });
      throw error;
    }
  }
}
