import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { isDeepStrictEqual } from 'node:util';
import { catalogContentFields, isCatalogFieldManagedBySource } from '../commerce-integrations/catalog-content-policy';
import {
  Prisma,
  ProductChannelKind,
  ProductKind,
  ProductStatus,
} from '@prisma/client';
import { PlanLimitsService } from '../billing/plan-limits.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ChannelListingDto,
  CreateProductDto,
  OptionDefinitionDto,
  ProductComponentInputDto,
  ProductExtrasDto,
  ProductVariantInputDto,
} from './dto/create-product.dto';
import {
  CollectionProductsDto,
  CreateCollectionDto,
  UpdateCollectionDto,
} from './dto/collection.dto';
import { InventoryUpdateDto } from './dto/inventory.dto';
import { ShippingPackageDto } from './dto/shipping-package.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { MediaService } from './media.service';
import { categorySchema, classificationDetails, validateAttributeValues } from './catalog-classification';
import {
  PRODUCT_RELATIONS_INCLUDE,
  presentProduct,
  slugifyHandle,
  type ChannelListingInput,
  type OptionDefinitionInput,
} from './product-visibility';
import { normalizeOptionValues } from './option-values';
import { combinationKey, MAX_VARIANTS, normalizeOption, variantOptions, type OptionRecord } from './variant-options';

const PRODUCT_INCLUDE = PRODUCT_RELATIONS_INCLUDE;

const MAX_MEDIA = 12;

type Tx = Prisma.TransactionClient;

type PhotoRefs = {
  media: { url: string }[];
  variants: { imageUrl: string | null }[];
};
const photoUrls = (product: PhotoRefs) => [
  ...product.media.map((item) => item.url),
  ...product.variants.flatMap((variant) =>
    variant.imageUrl ? [variant.imageUrl] : [],
  ),
];

type InventoryRow = {
  productId: string;
  variantId: string | null;
  name: string;
  option: string | null;
  sku: string | null;
  imageUrl: string | null;
  stockUnlimited: boolean;
  stockQty: number | null;
  usedInSets: number;
};

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly planLimits: PlanLimitsService,
    private readonly media: MediaService,
  ) {}

  listShippingPackages(tenantId: string) {
    return this.prisma.shippingPackage.findMany({ where: { tenantId }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
  }

  async saveShippingPackage(tenantId: string, dto: ShippingPackageDto, id?: string) {
    if (!dto.name.trim()) throw new BadRequestException('El nombre es obligatorio.');
    return this.prisma.$transaction(async tx => {
      // Serialize default changes within the tenant.
      await tx.$queryRaw`SELECT "id" FROM "Tenant" WHERE "id" = ${tenantId} FOR UPDATE`;
      if (id && !await tx.shippingPackage.findFirst({ where: { id, tenantId } })) throw new NotFoundException('Embalaje no encontrado.');
      if (dto.isDefault) await tx.shippingPackage.updateMany({ where: { tenantId }, data: { isDefault: false } });
      const data = { ...dto, name: dto.name.trim() };
      return id ? tx.shippingPackage.update({ where: { id, tenantId }, data }) : tx.shippingPackage.create({ data: { ...data, tenantId } });
    });
  }

  async removeShippingPackage(tenantId: string, id: string) {
    return this.prisma.$transaction(async tx => {
      await tx.product.updateMany({ where: { tenantId, shippingPackageId: id }, data: { shippingPackageId: null } });
      const result = await tx.shippingPackage.deleteMany({ where: { id, tenantId } });
      if (!result.count) throw new NotFoundException('Embalaje no encontrado.');
      return { deleted: true };
    });
  }

  private async validateShippingPackage(tenantId: string, id?: string | null) {
    if (id && !await this.prisma.shippingPackage.findFirst({ where: { id, tenantId } })) throw new BadRequestException('El embalaje seleccionado no está disponible.');
  }

  async list(tenantId: string) {
    const products = await this.prisma.product.findMany({
      where: { tenantId },
      include: PRODUCT_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return products.map((product) => presentProduct(product));
  }

  /**
   * Lightweight taxonomy tree for the console picker (Shopify Admin pattern).
   * Attribute definitions are omitted here — use categoryById() after selection.
   */
  async categories() {
    const categories = await this.prisma.catalogCategory.findMany({
      select: { id: true, name: true, kind: true, parentId: true },
      orderBy: { name: 'asc' },
    });
    const byId = new Map(categories.map((row) => [row.id, row]));
    const parentsWithChildren = new Set(
      categories.map((row) => row.parentId).filter((id): id is string => Boolean(id)),
    );
    return categories.map((row) => {
      const path: { id: string; name: string }[] = [];
      let current: (typeof row) | undefined = row;
      const visited = new Set<string>();
      while (current && !visited.has(current.id) && path.length < 12) {
        visited.add(current.id);
        path.unshift({ id: current.id, name: current.name });
        current = current.parentId ? byId.get(current.parentId) : undefined;
      }
      return {
        id: row.id,
        name: row.name,
        kind: row.kind,
        parentId: row.parentId,
        path,
        attributes: [] as ReturnType<typeof categorySchema>['attributes'],
        hasChildren: parentsWithChildren.has(row.id),
      };
    });
  }

  /** Full category schema with inherited metafield definitions (after picker selection). */
  async categoryById(id: string) {
    const categories = await this.prisma.catalogCategory.findMany({ orderBy: { name: 'asc' } });
    return categorySchema(categories, id);
  }

  listCollections(tenantId: string) {
    return this.prisma.collection.findMany({
      where: { tenantId },
      include: { _count: { select: { products: true } } },
      orderBy: [{ sortOrder: 'asc' }, { title: 'asc' }],
    });
  }

  async getCollection(tenantId: string, id: string) {
    const collection = await this.requireCollection(tenantId, id);
    const products = await this.prisma.collectionProduct.findMany({
      where: { collectionId: id, product: { tenantId } },
      orderBy: [{ sortOrder: "asc" }, { productId: "asc" }],
      select: { productId: true },
    });
    return { ...collection, productIds: products.map(link => link.productId) };
  }

  private validateCollectionImage(tenantId: string, url?: string | null) {
    if (url != null && !this.media.isOwnUpload(tenantId, url)) {
      throw new BadRequestException("Selecciona una imagen subida desde tu negocio.");
    }
  }

  async createCollection(tenantId: string, dto: CreateCollectionDto) {
    this.validateCollectionImage(tenantId, dto.imageUrl);
    try {
      return await this.prisma.$transaction(async tx => {
        const collection = await tx.collection.create({
          data: {
            tenantId, handle: slugifyHandle(dto.handle), title: dto.title.trim(),
            description: dto.description?.trim() || null, imageUrl: dto.imageUrl,
            sortOrder: dto.sortOrder ?? 0, isPublished: dto.isPublished ?? true,
          },
        });
        if (dto.productIds) await this.replaceCollectionMembers(tx, tenantId, collection.id, dto.productIds);
        return collection;
      });
    } catch (error) {
      throw this.mapConflict(error);
    }
  }

  async updateCollection(tenantId: string, collectionId: string, dto: UpdateCollectionDto) {
    this.validateCollectionImage(tenantId, dto.imageUrl);
    await this.requireCollection(tenantId, collectionId);
    try {
      return await this.prisma.$transaction(async tx => {
        const collection = await tx.collection.update({
          where: { id: collectionId, tenantId },
          data: {
            handle: dto.handle === undefined ? undefined : slugifyHandle(dto.handle),
            title: dto.title?.trim(), imageUrl: dto.imageUrl,
            description: dto.description === undefined ? undefined : dto.description?.trim() || null,
            sortOrder: dto.sortOrder, isPublished: dto.isPublished,
          },
        });
        if (dto.productIds) {
          await this.replaceCollectionMembers(tx, tenantId, collectionId, dto.productIds);
        } else if (dto.title !== undefined) {
          const links = await tx.collectionProduct.findMany({ where: { collectionId, product: { tenantId } } });
          for (const link of links) await this.syncProductCategories(tx, tenantId, link.productId);
        }
        return collection;
      });
    } catch (error) {
      throw this.mapConflict(error);
    }
  }

  private async replaceCollectionMembers(tx: Tx, tenantId: string, collectionId: string, productIds: string[]) {
    const ids = [...new Set(productIds)];
    const owned = await tx.product.count({ where: { tenantId, id: { in: ids } } });
    if (owned !== ids.length) throw new BadRequestException('Algún producto no existe en este negocio.');
    const where = { collectionId, product: { tenantId } };
    const previous = await tx.collectionProduct.findMany({ where, select: { productId: true } });
    await tx.collectionProduct.deleteMany({ where });
    if (ids.length) await tx.collectionProduct.createMany({
      data: ids.map((productId, sortOrder) => ({ collectionId, productId, sortOrder })),
    });
    for (const id of [...new Set([...previous.map(link => link.productId), ...ids])].sort()) {
      await this.syncProductCategories(tx, tenantId, id);
    }
  }

  async removeCollection(tenantId: string, collectionId: string) {
    await this.requireCollection(tenantId, collectionId);
    await this.prisma.$transaction(async tx => {
      const links = await tx.collectionProduct.findMany({
        where: { collectionId, product: { tenantId } },
        select: { productId: true },
        orderBy: { productId: 'asc' },
      });
      await tx.collection.delete({ where: { id: collectionId, tenantId } });
      for (const { productId } of links) await this.syncProductCategories(tx, tenantId, productId);
    });
    return { deleted: true };
  }

  async setCollectionProducts(tenantId: string, collectionId: string, dto: CollectionProductsDto) {
    await this.requireCollection(tenantId, collectionId);
    return this.prisma.$transaction(async tx => {
      await tx.collection.update({ where: { id: collectionId, tenantId }, data: { updatedAt: new Date() } });
      await this.replaceCollectionMembers(tx, tenantId, collectionId, dto.productIds);
      return tx.collection.findFirstOrThrow({
        where: { id: collectionId, tenantId },
        include: { _count: { select: { products: true } } },
      });
    });
  }

  async changeStatus(tenantId: string, productId: string, status: ProductStatus) {
    await this.getById(tenantId, productId);
    return this.prisma.$transaction(async (tx) => {
      if (status !== ProductStatus.ACTIVE) {
        await tx.productChannelListing.updateMany({
          where: { productId },
          data: { isPublished: false, publishedAt: null },
        });
      }
      const product = await tx.product.update({
        where: { id: productId },
        data: { status },
        include: PRODUCT_INCLUDE,
      });
      return presentProduct(product);
    });
  }

  async replaceChannelListings(
    tenantId: string,
    productId: string,
    listings: ChannelListingInput[],
  ) {
    const product = await this.getById(tenantId, productId);
    return this.prisma.$transaction(async (tx) => {
      await this.writeChannelListings(tx, productId, product.status, listings, {
        rejectInactivePublish: true,
      });
      const updated = await tx.product.findFirstOrThrow({
        where: { id: productId, tenantId },
        include: PRODUCT_INCLUDE,
      });
      return presentProduct(updated);
    });
  }

  private assertVariants(variants: ProductVariantInputDto[] | undefined) {
    if (!variants) return;
    if (variants.length > MAX_VARIANTS) throw new BadRequestException(`Máximo ${MAX_VARIANTS} combinaciones por producto.`);
    const keys = new Set<string>();
    const skus = new Set<string>();
    const ids = new Set<string>();
    let axes: string | undefined;
    const labels = new Map<string, string>();
    for (const variant of variants) {
      if (!Number.isInteger(variant.priceCents) || variant.priceCents < 0 || variant.priceCents > 2147483647 ||
        (variant.stockQty != null && (!Number.isInteger(variant.stockQty) || variant.stockQty < 0 || variant.stockQty > 2147483647)))
        throw new BadRequestException('Los precios y el stock de variantes deben ser cantidades válidas, sin negativos.');
      const options = variantOptions(variant);
      const names = options.map((option) => normalizeOption(option.name));
      if (!options.length || options.length > 5 || options.some((option) => !option.name || !option.value || option.name.length > 60 || option.value.length > 200) || new Set(names).size !== names.length)
        throw new BadRequestException('Cada combinación necesita atributos distintos y valores completos.');
      const shape = JSON.stringify([...names].sort());
      if (axes !== undefined && axes !== shape) throw new BadRequestException('Todas las variantes deben usar los mismos atributos.');
      axes = shape;
      options.forEach((option) => { if (!labels.has(normalizeOption(option.name))) labels.set(normalizeOption(option.name), option.name); });
      variant.options = options.map((option) => ({ ...option, name: labels.get(normalizeOption(option.name))! }));
      const key = combinationKey(options);
      if (keys.has(key)) throw new BadRequestException('Hay combinaciones repetidas. Revisa sus atributos.');
      keys.add(key);
      const sku = variant.sku ? normalizeOption(variant.sku) : '';
      if (sku && skus.has(sku)) throw new BadRequestException('Cada variante debe tener un SKU distinto.');
      if (sku) skus.add(sku);
      if (variant.id && ids.has(variant.id)) throw new BadRequestException('Una variante aparece más de una vez.');
      if (variant.id) ids.add(variant.id);
    }
  }

  private async classificationData(tx: Tx, dto: ProductExtrasDto, kind: ProductKind, variants: OptionRecord[], previous?: { categoryId: string | null; attributeValues: Prisma.JsonValue | null; details?: Prisma.JsonValue | null }) {
    const categoryId = dto.categoryId === undefined ? previous?.categoryId : dto.categoryId;
    const categories = categoryId || previous?.categoryId ? await tx.catalogCategory.findMany() : [];
    const previousDefinitions = previous?.categoryId ? categorySchema(categories, previous.categoryId).attributes : [];
    const rawDetails = dto.details === undefined ? previous?.details : dto.details;
    if (!categoryId) {
      if (dto.attributeValues && Object.keys(dto.attributeValues).length) throw new BadRequestException('Elige una categoría para guardar sus características.');
      return dto.categoryId === undefined && dto.attributeValues === undefined ? {} : {
        categoryId: null, attributeValues: Prisma.DbNull,
        ...(previousDefinitions.length ? { details: classificationDetails(rawDetails, previousDefinitions, [], {}) ?? Prisma.DbNull } : {}),
      };
    }
    const schema = categorySchema(categories, categoryId);
    if (schema.kind !== kind) throw new BadRequestException('La categoría no corresponde al tipo de producto.');
    const old = previous?.categoryId === categoryId ? previous.attributeValues : null;
    const values = dto.attributeValues === undefined ? (old ?? {}) : (dto.attributeValues ?? {});
    const pairs = variants.flatMap(variantOptions);
    for (const pair of pairs) {
      const definition = schema.attributes.find((attribute) => normalizeOption(attribute.name) === normalizeOption(pair.name));
      // Only taxonomy attributes marked variant may back option axes (Shopify connect).
      if (definition && !definition.variant) {
        throw new BadRequestException(`El atributo ${pair.name} no permite esa variación.`);
      }
    }
    const attributes = validateAttributeValues(
      schema.attributes,
      values as Record<string, string | string[]>,
      pairs.map((pair) => pair.name),
    );
    return {
      categoryId,
      attributeValues: attributes as unknown as Prisma.InputJsonObject,
      details: classificationDetails(rawDetails, previousDefinitions, schema.attributes, attributes) ?? Prisma.DbNull,
    };
  }

  async create(tenantId: string, dto: CreateProductDto) {
    await this.validateShippingPackage(tenantId, dto.shippingPackageId);
    this.assertVariants(dto.variants);
    if (dto.variants?.some((variant) => variant.id)) throw new BadRequestException('Las variantes de un producto nuevo no deben tener un ID existente.');
    await this.planLimits.assertCanCreateProduct(tenantId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const kind = dto.kind ?? ProductKind.PRODUCT;
        const stockless = kind !== ProductKind.PRODUCT;
        const classification = await this.classificationData(tx, dto, kind, dto.variants ?? []);
        const status = this.resolveStatus(dto, ProductStatus.DRAFT);
        const listings = this.resolveListings(dto, []);
        this.assertDigitalAccess(kind, dto.digitalAccessUrl, status === ProductStatus.ACTIVE);
        const product = await tx.product.create({
          data: {
            tenantId,
            handle: dto.handle,
            name: dto.name,
            descriptionShort: dto.descriptionShort,
            descriptionFull: dto.descriptionFull,
            categories: [],
            basePriceCents: dto.basePriceCents,
            currency: dto.currency ?? 'PEN',
            status,
            stockUnlimited: stockless ? true : (dto.stockUnlimited ?? true),
            stockQty: stockless ? null : dto.stockQty,
            ...this.kindData(dto, kind),
            compareAtPriceCents: dto.compareAtPriceCents ?? null,
            costCents: dto.costCents ?? null,
            taxable: dto.taxable ?? true,
            brand: dto.brand?.trim() || null,
            vendor: dto.vendor?.trim() || null,
            tags: this.normalizeTags(dto.tags),
            ...this.shippingData(dto, kind),
            metafields: this.normalizeMetafields(dto.metafields),
            sortOrder: dto.sortOrder ?? 0,
            seoTitle: dto.seoTitle?.trim() || null,
            seoDescription: dto.seoDescription?.trim() || null,
            ...this.extrasData(dto),
            ...classification,
            variants: dto.variants?.length
              ? {
                  create: dto.variants.map((variant) =>
                    this.toVariantData(variant, stockless, dto.basePriceCents),
                  ),
                }
              : undefined,
          },
        });
        await this.writeOptionDefinitions(
          tx,
          product.id,
          this.resolveOptionDefinitions(dto.optionDefinitions, dto.variants),
        );
        await this.writeChannelListings(tx, product.id, status, listings, {
          rejectInactivePublish: true,
        });
        await this.writeCollectionMembership(
          tx,
          tenantId,
          product.id,
          dto.collectionIds,
          dto.categories,
        );
        await this.writeMedia(tx, product.id, dto);
        if (stockless)
          await this.assertStocklessShape(
            tx,
            product.id,
            kind,
            dto.components,
            0,
          );
        await this.writeComponents(
          tx,
          tenantId,
          product.id,
          dto.components,
          dto.variants?.length ?? 0,
        );
        const created = await tx.product.findUniqueOrThrow({
          where: { id: product.id },
          include: PRODUCT_INCLUDE,
        });
        return presentProduct(created);
      });
    } catch (error) {
      throw this.mapConflict(error);
    }
  }

  async update(tenantId: string, productId: string, dto: UpdateProductDto) {
    await this.validateShippingPackage(tenantId, dto.shippingPackageId);
    this.assertVariants(dto.variants);
    const before = await this.getById(tenantId, productId);
    if (dto.expectedUpdatedAt && Date.parse(dto.expectedUpdatedAt) !== before.updatedAt.getTime()) throw new ConflictException('El producto cambió mientras lo editabas. Vuelve a abrirlo antes de guardar.');
    const kind = dto.kind ?? before.kind;
    const stockless = kind !== ProductKind.PRODUCT;
    const nextStatus = this.resolveStatus(dto, before.status);
    this.assertDigitalAccess(
      kind,
      dto.digitalAccessUrl === undefined ? before.digitalAccessUrl : dto.digitalAccessUrl,
      nextStatus === ProductStatus.ACTIVE,
    );
    let updated;
    try {
      updated = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Product" WHERE "id" = ${productId} AND "tenantId" = ${tenantId} FOR UPDATE`;
        const current = await tx.product.findFirstOrThrow({ where: { id: productId, tenantId }, include: PRODUCT_INCLUDE });
        if (current.updatedAt.getTime() !== before.updatedAt.getTime()) throw new ConflictException('El producto cambió mientras lo editabas. Vuelve a abrirlo antes de guardar.');
        const changedContent = catalogContentFields.filter(field =>
          (field !== 'categories' || dto.collectionIds === undefined) &&
          dto[field] !== undefined && !isDeepStrictEqual(dto[field] || null, current[field] || null),
        );
        if (changedContent.length) {
          const sources = await tx.commerceIntegrationResource.findMany({
            where: { tenantId, internalId: productId, resourceType: 'PRODUCT', integration: { tenantId } },
            select: { metadata: true, integration: { select: { syncSettings: true } } },
          });
          if (sources.some(source => changedContent.some(field => isCatalogFieldManagedBySource(
            source.metadata, source.integration.syncSettings, field,
          )))) {
            throw new ConflictException('La tienda externa administra parte del contenido editado. Descarta esos cambios o elige conservar el campo en Agopify antes de editarlo.');
          }
        }
        const classification = await this.classificationData(tx, dto, kind, dto.variants ?? current.variants.map((variant) => ({ ...variant, options: variantOptions(variant), sku: variant.sku ?? undefined })), current);
        if (dto.variants) {
          await this.writeVariants(tx, productId, dto.variants, stockless, dto.basePriceCents ?? current.basePriceCents);
        } else if (stockless) {
          await tx.productVariant.updateMany({
            where: { productId },
            data: { stockQty: null },
          });
        }
        if (dto.basePriceCents !== undefined && !dto.variants) {
          await tx.productVariant.updateMany({ where: { productId, priceInherited: true }, data: { priceCents: dto.basePriceCents } });
        }
        const optionDefs = dto.optionDefinitions !== undefined || dto.variants
          ? this.resolveOptionDefinitions(
              dto.optionDefinitions,
              dto.variants ?? current.variants.map((variant) => ({
                ...variant,
                options: variantOptions(variant),
              })),
            )
          : undefined;
        if (optionDefs) await this.writeOptionDefinitions(tx, productId, optionDefs);
        const listings = this.resolveListings(dto, current.channelListings);
        if (
          dto.channelListings !== undefined ||
          dto.isPublishedOnStore !== undefined ||
          nextStatus !== current.status
        ) {
          await this.writeChannelListings(tx, productId, nextStatus, listings, {
            rejectInactivePublish:
              dto.channelListings !== undefined || dto.isPublishedOnStore === true,
          });
        }
        if (dto.collectionIds !== undefined || dto.categories !== undefined) {
          await this.writeCollectionMembership(
            tx,
            tenantId,
            productId,
            dto.collectionIds,
            dto.categories,
          );
        }
        await this.writeMedia(tx, productId, dto, true);
        const variantCount = dto.variants
          ? dto.variants.length
          : await tx.productVariant.count({ where: { productId } });
        if (stockless) {
          await this.assertStocklessShape(
            tx,
            productId,
            kind,
            dto.components,
            before.components.length,
          );
        }
        if (variantCount && (dto.components ?? current.components).length) throw new BadRequestException('Un set no puede tener variantes.');
        if (variantCount && await tx.productComponent.count({ where: { componentId: productId } })) throw new BadRequestException('Este producto es pieza de un set; quítalo del set antes de agregar variantes.');
        await this.writeComponents(
          tx,
          tenantId,
          productId,
          dto.components,
          variantCount,
        );

        return tx.product.update({
          where: { id: productId },
          data: {
            handle: dto.handle,
            name: dto.name,
            descriptionShort: dto.descriptionShort,
            descriptionFull: dto.descriptionFull,
            basePriceCents: dto.basePriceCents,
            currency: dto.currency,
            status: nextStatus,
            ...(stockless
              ? { stockUnlimited: true, stockQty: null }
              : {
                  stockUnlimited: dto.stockUnlimited,
                  stockQty: dto.stockQty === null ? null : dto.stockQty,
                }),
            ...this.kindData(dto, kind),
            compareAtPriceCents: dto.compareAtPriceCents,
            costCents: dto.costCents === undefined ? undefined : dto.costCents,
            taxable: dto.taxable,
            brand: this.optionalText(dto.brand),
            vendor: this.optionalText(dto.vendor),
            tags: dto.tags === undefined ? undefined : this.normalizeTags(dto.tags),
            ...this.shippingData(dto, kind, true),
            metafields:
              dto.metafields === undefined
                ? undefined
                : this.normalizeMetafields(dto.metafields),
            sortOrder: dto.sortOrder,
            seoTitle: this.optionalText(dto.seoTitle),
            seoDescription: this.optionalText(dto.seoDescription),
            ...this.extrasData(dto),
            ...classification,
          },
          include: PRODUCT_INCLUDE,
        });
      });
    } catch (error) {
      throw this.mapConflict(error);
    }
    const kept = new Set(photoUrls(updated));
    await this.releasePhotos(
      tenantId,
      photoUrls(before).filter((url) => !kept.has(url)),
    );
    return presentProduct(updated);
  }

  async getById(tenantId: string, productId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, tenantId },
      include: PRODUCT_INCLUDE,
    });
    if (!product) {
      throw new NotFoundException('Producto no encontrado.');
    }
    return presentProduct(product);
  }

  /** Order lines keep their title and price snapshot; set pieces must leave their sets first. */
  async remove(tenantId: string, productId: string) {
    const product = await this.prisma.product.findFirst({
      where: { id: productId, tenantId },
      select: {
        id: true,
        media: { select: { url: true } },
        variants: { select: { imageUrl: true } },
        _count: { select: { componentOf: true } },
      },
    });
    if (!product) {
      throw new NotFoundException('Producto no encontrado.');
    }
    const inSet = new ConflictException(
      'Este producto es pieza de un set. Quítalo del set antes de eliminarlo.',
    );
    if (product._count.componentOf > 0) throw inSet;
    try {
      await this.prisma.product.delete({ where: { id: product.id } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw inSet;
      }
      throw error;
    }
    await this.releasePhotos(tenantId, photoUrls(product));
    return { deleted: true };
  }

  /** Deletes stored photos no longer used by any product, variant or store setting of the tenant. */
  async releasePhotos(tenantId: string, urls: string[]) {
    if (!urls.length) return;
    const [media, variants, storefront] = await Promise.all([
      this.prisma.productMedia.findMany({
        where: { url: { in: urls }, product: { tenantId } },
        select: { url: true },
      }),
      this.prisma.productVariant.findMany({
        where: { imageUrl: { in: urls }, product: { tenantId } },
        select: { imageUrl: true },
      }),
      this.prisma.storefront.findUnique({ where: { tenantId } }),
    ]);
    const used = new Set<string | null>([
      ...media.map((m) => m.url),
      ...variants.map((v) => v.imageUrl),
    ]);
    const storeSettings = storefront ? JSON.stringify(storefront) : '';
    await this.media.remove(
      tenantId,
      urls.filter((url) => !used.has(url) && !storeSettings.includes(url)),
    );
  }

  /** Stock rows by SKU: products without variants and every variant of the others (services have no stock). */
  async inventory(tenantId: string) {
    const products = await this.prisma.product.findMany({
      where: { tenantId, kind: ProductKind.PRODUCT },
      select: {
        id: true,
        name: true,
        handle: true,
        sku: true,
        media: {
          where: { kind: { not: 'related' } },
          orderBy: { sortOrder: 'asc' },
          take: 1,
          select: { url: true },
        },
        stockUnlimited: true,
        stockQty: true,
        status: true,
        variants: {
          select: {
            id: true,
            sku: true,
            stockQty: true,
            option1Value: true,
            option2Value: true,
            option3Name: true,
            option3Value: true,
            options: true,
          },
        },
        _count: { select: { components: true, componentOf: true } },
      },
      orderBy: { name: 'asc' },
    });
    return products.flatMap((product): InventoryRow[] => {
      if (product._count.components > 0) return [];
      if (product.variants.length) {
        return product.variants.map((variant) => ({
          productId: product.id,
          variantId: variant.id,
          name: product.name,
          option:
            variantOptions(variant).map((option) => option.value)
              .join(' / ') || null,
          sku: variant.sku,
          imageUrl: product.media[0]?.url ?? null,
          stockUnlimited: product.stockUnlimited && variant.stockQty === null,
          stockQty: variant.stockQty,
          usedInSets: product._count.componentOf,
        }));
      }
      return [
        {
          productId: product.id,
          variantId: null,
          name: product.name,
          option: null,
          sku: product.sku,
          imageUrl: product.media[0]?.url ?? null,
          stockUnlimited: product.stockUnlimited,
          stockQty: product.stockQty,
          usedInSets: product._count.componentOf,
        },
      ];
    });
  }

  async updateInventory(tenantId: string, dto: InventoryUpdateDto) {
    await this.prisma.$transaction(async (tx) => {
      for (const row of dto.items) {
        const product = await tx.product.findFirst({
          where: { id: row.productId, tenantId },
          select: {
            id: true,
            kind: true,
            _count: { select: { components: true } },
          },
        });
        if (!product) throw new NotFoundException('Producto no encontrado.');
        if (product.kind !== ProductKind.PRODUCT) {
          throw new BadRequestException(
            'Los servicios y productos digitales no llevan stock.',
          );
        }
        if (product._count.components > 0) {
          throw new BadRequestException(
            'El stock de un set sale de sus piezas.',
          );
        }
        if (row.variantId) {
          const { count } = await tx.productVariant.updateMany({
            where: { id: row.variantId, productId: product.id },
            data: { stockQty: row.stockQty },
          });
          if (!count) throw new NotFoundException('Variante no encontrada.');
          if (row.stockQty !== null) {
            await tx.product.update({
              where: { id: product.id },
              data: { stockUnlimited: false },
            });
          }
        } else {
          await tx.product.update({
            where: { id: product.id },
            data:
              row.stockQty === null
                ? { stockUnlimited: true, stockQty: null }
                : { stockUnlimited: false, stockQty: row.stockQty },
          });
        }
      }
    });
    return this.inventory(tenantId);
  }

  private kindData(dto: ProductExtrasDto, kind: ProductKind) {
    const none = {
      durationMinutes: null,
      serviceMode: null,
      digitalAccessUrl: null,
      digitalInstructions: null,
    };
    if (kind === ProductKind.SERVICE) {
      return {
        ...none,
        kind,
        durationMinutes: dto.durationMinutes,
        serviceMode: dto.serviceMode,
      };
    }
    if (kind === ProductKind.DIGITAL) {
      return {
        ...none,
        kind,
        digitalAccessUrl: this.optionalText(dto.digitalAccessUrl),
        digitalInstructions: this.optionalText(dto.digitalInstructions),
      };
    }
    return { ...none, kind };
  }

  private assertDigitalAccess(kind: ProductKind, url: string | null | undefined, available: boolean) {
    if (kind === ProductKind.DIGITAL && available && !url?.trim()) {
      throw new BadRequestException('Agrega el enlace de acceso antes de ofrecer este producto digital.');
    }
  }

  /** Services and digital products have no stock of their own, so they can neither be a set nor a set piece. */
  private async assertStocklessShape(
    tx: Tx,
    productId: string,
    kind: ProductKind,
    components: ProductComponentInputDto[] | undefined,
    currentComponents: number,
  ) {
    const label =
      kind === ProductKind.DIGITAL ? 'un producto digital' : 'un servicio';
    if (
      (components ?? []).length > 0 ||
      (components === undefined && currentComponents > 0)
    ) {
      throw new BadRequestException(
        `${label.charAt(0).toUpperCase()}${label.slice(1)} no puede ser un set.`,
      );
    }
    const usedAsPiece = await tx.productComponent.count({
      where: { componentId: productId },
    });
    if (usedAsPiece > 0) {
      throw new BadRequestException(
        `Este producto es pieza de un set; no puede ser ${label}.`,
      );
    }
  }

  private extrasData(dto: ProductExtrasDto) {
    return {
      sku: this.optionalText(dto.sku),
      line: this.optionalText(dto.line),
      ...(dto.details !== undefined
        ? {
            details: dto.details
              ? (JSON.parse(JSON.stringify(dto.details)) as Prisma.JsonObject)
              : Prisma.DbNull,
          }
        : {}),
    };
  }

  /** `media` (with alt and captions) wins over the legacy `mediaUrls` list. */
  private async writeMedia(
    tx: Tx,
    productId: string,
    dto: Pick<CreateProductDto, 'media' | 'mediaUrls'>,
    replace = false,
  ) {
    const rows = dto.media
      ? dto.media.slice(0, MAX_MEDIA).map((item) => ({
          url: item.url.trim(),
          kind: item.kind ?? 'image',
          alt: item.alt?.trim() || null,
          caption: item.caption?.trim() || null,
        }))
      : dto.mediaUrls
        ? dto.mediaUrls
            .map((url) => url.trim())
            .filter(Boolean)
            .slice(0, MAX_MEDIA)
            .map((url) => ({ url, kind: 'image', alt: null, caption: null }))
        : null;
    if (!rows) return;
    if (replace) await tx.productMedia.deleteMany({ where: { productId } });
    if (rows.length) {
      await tx.productMedia.createMany({
        data: rows.map((row, index) => ({
          ...row,
          productId,
          sortOrder: index,
        })),
      });
    }
  }

  /** A set takes its pieces' stock: pieces are simple products of the same business. */
  private async writeComponents(
    tx: Tx,
    tenantId: string,
    productId: string,
    components: ProductComponentInputDto[] | undefined,
    variantCount: number,
  ) {
    if (components === undefined) return;
    const unique = new Map(components.map((c) => [c.productId, c.quantity]));
    if (unique.size !== components.length) {
      throw new BadRequestException(
        'Cada pieza del set debe aparecer una sola vez.',
      );
    }
    if (unique.has(productId)) {
      throw new BadRequestException('Un set no puede incluirse a sí mismo.');
    }
    if (unique.size) {
      if (variantCount > 0) {
        throw new BadRequestException(
          'Un set no puede tener variantes: el stock sale de sus piezas.',
        );
      }
      const usedAsPiece = await tx.productComponent.count({
        where: { componentId: productId },
      });
      if (usedAsPiece > 0) {
        throw new BadRequestException(
          'Este producto es pieza de otro set; no puede ser un set.',
        );
      }
      const pieces = await tx.product.findMany({
        where: { tenantId, id: { in: [...unique.keys()] } },
        select: {
          id: true,
          kind: true,
          _count: { select: { variants: true, components: true } },
        },
      });
      if (pieces.length !== unique.size) {
        throw new BadRequestException('Alguna pieza del set no existe.');
      }
      if (pieces.some((piece) => piece.kind !== ProductKind.PRODUCT)) {
        throw new BadRequestException(
          'Los servicios y productos digitales no pueden ser pieza de un set.',
        );
      }
      if (
        pieces.some(
          (piece) => piece._count.variants > 0 || piece._count.components > 0,
        )
      ) {
        throw new BadRequestException(
          'Las piezas deben ser productos simples (sin variantes ni sets).',
        );
      }
    }
    await tx.productComponent.deleteMany({ where: { setId: productId } });
    if (unique.size) {
      await tx.productComponent.createMany({
        data: [...unique].map(([componentId, quantity]) => ({
          setId: productId,
          componentId,
          quantity,
        })),
      });
    }
  }

  private mapConflict(error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
      return new ConflictException('Este producto o una variante están vinculados a otras ventas. Desactívalos antes de retirarlos.');
    }
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002'
    ) {
      return new ConflictException(
        'Ya tienes un producto con ese enlace. Usa otro.',
      );
    }
    return error;
  }

  private optionalText(value: string | null | undefined) {
    if (value === undefined) {
      return undefined;
    }
    return value?.trim() || null;
  }

  /** Variants sent with their id keep it, so carts, inventory rows and order lines stay linked. */
  private async writeVariants(
    tx: Tx,
    productId: string,
    variants: ProductVariantInputDto[],
    stockless: boolean,
    basePriceCents: number,
  ) {
    const keep = variants.flatMap((variant) => (variant.id ? [variant.id] : []));
    // Coordinate replacement with stock updates and order-line foreign keys.
    await tx.$queryRaw`SELECT "id" FROM "ProductVariant" WHERE "productId" = ${productId} ORDER BY "id" FOR UPDATE`;
    const owned = await tx.productVariant.count({ where: { productId, id: { in: keep } } });
    if (owned !== keep.length) throw new BadRequestException('Alguna variante ya no existe o pertenece a otro producto. Vuelve a abrir la ficha.');
    const reserved = await tx.productVariant.count({ where: { productId, id: { notIn: keep }, orderItems: { some: { order: { stockState: 'held' } } } } });
    if (reserved) throw new ConflictException('Hay variantes reservadas en pedidos pendientes. Desactívalas y espera a que se liberen antes de eliminarlas.');
    // Permit changing/swapping existing option values without transient uniqueness collisions.
    await tx.productVariant.updateMany({ where: { productId }, data: { combinationKey: null } });
    await tx.productVariant.deleteMany({
      where: { productId, id: { notIn: keep } },
    });
    const newVariants: Prisma.ProductVariantCreateManyInput[] = [];
    for (const variant of variants) {
      const data = this.toVariantData(variant, stockless, basePriceCents);
      if (variant.id) {
        const { count } = await tx.productVariant.updateMany({
          where: { id: variant.id, productId, ...(variant.expectedStockQty !== undefined ? { stockQty: variant.expectedStockQty } : {}) },
          data,
        });
        if (!count) throw new ConflictException('El stock de una variante cambió mientras editabas. Vuelve a abrir el producto para guardar con el stock actualizado.');
        continue;
      }
      newVariants.push({ productId, ...data });
    }
    if (newVariants.length) await tx.productVariant.createMany({ data: newVariants });
  }

  private toVariantData(variant: ProductVariantInputDto, stockless = false, basePriceCents = variant.priceCents) {
    const options = variantOptions(variant);
    return {
      options: options as Prisma.InputJsonValue,
      combinationKey: combinationKey(options),
      priceInherited: variant.priceInherited ?? false,
      sku: variant.sku?.trim() || null,
      option1Name: options[0]?.name ?? null,
      option1Value: options[0]?.value ?? null,
      option2Name: options[1]?.name ?? null,
      option2Value: options[1]?.value ?? null,
      option3Name: options[2]?.name ?? null,
      option3Value: options[2]?.value ?? null,
      imageUrl: variant.imageUrl?.trim() || null,
      priceCents: variant.priceInherited ? basePriceCents : variant.priceCents,
      isAvailable: variant.isAvailable ?? true,
      stockQty: stockless ? null : (variant.stockQty ?? null),
      metafields:
        variant.metafields === undefined
          ? undefined
          : this.normalizeMetafields(variant.metafields),
    };
  }

  private normalizeTags(tags: string[] | undefined): string[] {
    if (!tags?.length) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const raw of tags) {
      const tag = raw.trim().replace(/\s+/g, ' ');
      if (!tag) continue;
      const key = tag.toLocaleLowerCase('es');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tag.slice(0, 40));
      if (out.length >= 50) break;
    }
    return out;
  }

  private normalizeMetafields(
    raw: Array<{ key: string; namespace?: string; value: string }> | null | undefined,
  ): Prisma.InputJsonValue | typeof Prisma.DbNull {
    if (raw === null) return Prisma.DbNull;
    if (raw === undefined) return Prisma.DbNull;
    const rows = raw
      .map((item) => ({
        key: item.key.trim(),
        namespace: item.namespace?.trim() || undefined,
        value: item.value.trim(),
      }))
      .filter((item) => item.key && item.value)
      .slice(0, 50);
    return rows.length ? (rows as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
  }

  private shippingData(
    dto: {
      shippingPackageId?: string | null;
      countryOfOrigin?: string | null;
      weightGrams?: number | null;
      lengthMm?: number | null;
      widthMm?: number | null;
      heightMm?: number | null;
    },
    kind: ProductKind,
    partial = false,
  ) {
    if (kind !== ProductKind.PRODUCT) {
      return {
        shippingPackageId: null,
        countryOfOrigin: null,
        weightGrams: null,
        lengthMm: null,
        widthMm: null,
        heightMm: null,
      };
    }
    if (partial) {
      return {
        ...(dto.shippingPackageId !== undefined ? { shippingPackageId: dto.shippingPackageId } : {}),
        ...(dto.countryOfOrigin !== undefined ? { countryOfOrigin: dto.countryOfOrigin } : {}),
        ...(dto.weightGrams !== undefined ? { weightGrams: dto.weightGrams } : {}),
        ...(dto.lengthMm !== undefined ? { lengthMm: dto.lengthMm } : {}),
        ...(dto.widthMm !== undefined ? { widthMm: dto.widthMm } : {}),
        ...(dto.heightMm !== undefined ? { heightMm: dto.heightMm } : {}),
      };
    }
    return {
      shippingPackageId: dto.shippingPackageId ?? null,
      countryOfOrigin: dto.countryOfOrigin ?? null,
      weightGrams: dto.weightGrams ?? null,
      lengthMm: dto.lengthMm ?? null,
      widthMm: dto.widthMm ?? null,
      heightMm: dto.heightMm ?? null,
    };
  }

  private resolveStatus(
    dto: { status?: ProductStatus | string; isAvailable?: boolean },
    fallback: ProductStatus,
  ): ProductStatus {
    if (dto.status) return dto.status as ProductStatus;
    if (dto.isAvailable === true) return ProductStatus.ACTIVE;
    if (dto.isAvailable === false) return ProductStatus.DRAFT;
    return fallback;
  }

  private resolveListings(
    dto: {
      channelListings?: ChannelListingDto[];
      isPublishedOnStore?: boolean;
    },
    current: Array<{ channel: ProductChannelKind; isPublished: boolean }>,
  ): ChannelListingInput[] {
    if (dto.channelListings) {
      const byChannel = new Map<ProductChannelKind, boolean>();
      for (const row of dto.channelListings) {
        byChannel.set(row.channel as ProductChannelKind, row.isPublished);
      }
      return (Object.values(ProductChannelKind) as ProductChannelKind[]).map((channel) => ({
        channel: channel as ChannelListingInput['channel'],
        isPublished: byChannel.get(channel) ?? false,
      }));
    }
    const fromCurrent = (Object.values(ProductChannelKind) as ProductChannelKind[]).map((channel) => ({
      channel: channel as ChannelListingInput['channel'],
      isPublished: current.some((row) => row.channel === channel && row.isPublished),
    }));
    if (dto.isPublishedOnStore === undefined) return fromCurrent;
    return fromCurrent.map((row) =>
      row.channel === 'STORE'
        ? { ...row, isPublished: dto.isPublishedOnStore! }
        : row,
    );
  }

  private resolveOptionDefinitions(
    definitions: OptionDefinitionDto[] | undefined,
    variants: OptionRecord[] | undefined,
  ): OptionDefinitionInput[] {
    if (definitions?.length) {
      return definitions.map((definition) => ({
        name: definition.name.trim(),
        values: normalizeOptionValues(definition.values),
      })).filter((definition) => definition.name && definition.values.length);
    }
    const axes = new Map<string, { name: string; values: Map<string, string> }>();
    for (const variant of variants ?? []) {
      for (const option of variantOptions(variant)) {
        const key = normalizeOption(option.name);
        const axis = axes.get(key) ?? { name: option.name.trim(), values: new Map() };
        const valueKey = normalizeOption(option.value);
        if (!axis.values.has(valueKey)) axis.values.set(valueKey, option.value.trim());
        axes.set(key, axis);
      }
    }
    return [...axes.values()].map((axis) => ({
      name: axis.name,
      values: [...axis.values.values()].map((value) => ({ value })),
    }));
  }

  private async writeOptionDefinitions(
    tx: Tx,
    productId: string,
    definitions: OptionDefinitionInput[],
  ) {
    await tx.productOption.deleteMany({ where: { productId } });
    if (!definitions.length) return;
    await tx.productOption.createMany({
      data: definitions.map((definition, position) => ({
        productId,
        name: definition.name,
        position,
        values: definition.values as Prisma.InputJsonValue,
      })),
    });
  }

  private async writeChannelListings(
    tx: Tx,
    productId: string,
    status: ProductStatus,
    listings: ChannelListingInput[],
    opts: { rejectInactivePublish?: boolean } = {},
  ) {
    const canPublish = status === ProductStatus.ACTIVE;
    if (opts.rejectInactivePublish && !canPublish && listings.some((row) => row.isPublished)) {
      throw new BadRequestException(
        'Activa el producto antes de publicarlo en un canal de venta.',
      );
    }
    await tx.productChannelListing.deleteMany({ where: { productId } });
    const now = new Date();
    await tx.productChannelListing.createMany({
      data: (Object.values(ProductChannelKind) as ProductChannelKind[]).map((channel) => {
        const match = listings.find((row) => row.channel === channel);
        const isPublished = canPublish && !!match?.isPublished;
        return {
          productId,
          channel,
          isPublished,
          publishedAt: isPublished ? now : null,
        };
      }),
    });
  }

  private async writeCollectionMembership(
    tx: Tx,
    tenantId: string,
    productId: string,
    collectionIds: string[] | undefined,
    legacyTitles: string[] | undefined,
  ) {
    let ids = collectionIds;
    if (ids === undefined && legacyTitles !== undefined) {
      ids = [];
      for (const title of legacyTitles.map((value) => value.trim()).filter(Boolean)) {
        const handle = slugifyHandle(title);
        const existing = await tx.collection.findFirst({
          where: { tenantId, OR: [{ title }, { handle }] },
        });
        const collection =
          existing ??
          (await tx.collection.create({
            data: { tenantId, handle, title, isPublished: true },
          }));
        ids.push(collection.id);
      }
    }
    if (ids === undefined) return;
    const unique = [...new Set(ids)];
    if (unique.length) {
      const owned = await tx.collection.count({
        where: { tenantId, id: { in: unique } },
      });
      if (owned !== unique.length) {
        throw new BadRequestException('Alguna colección no existe en este negocio.');
      }
    }
    const existing = await tx.collectionProduct.findMany({
      where: { productId, collection: { tenantId } },
      select: { collectionId: true },
    });
    const existingIds = new Set(existing.map(link => link.collectionId));
    await tx.collectionProduct.deleteMany({
      where: { productId, collection: { tenantId }, collectionId: { notIn: unique } },
    });
    for (const collectionId of unique.filter(id => !existingIds.has(id)).sort()) {
      const { _max } = await tx.collectionProduct.aggregate({
        where: { collectionId },
        _max: { sortOrder: true },
      });
      await tx.collectionProduct.create({
        data: { collectionId, productId, sortOrder: (_max.sortOrder ?? -1) + 1 },
      });
    }
    await this.syncProductCategories(tx, tenantId, productId);
  }

  private async syncProductCategories(db: Tx | PrismaService, tenantId: string, productId: string) {
    const sources = await db.commerceIntegrationResource.findMany({
      where: { tenantId, internalId: productId, resourceType: 'PRODUCT', integration: { tenantId } },
      select: { metadata: true, integration: { select: { syncSettings: true } } },
    });
    if (sources.some(source => isCatalogFieldManagedBySource(
      source.metadata, source.integration.syncSettings, 'categories',
    ))) return;
    const links = await db.collectionProduct.findMany({
      where: { productId, product: { tenantId } },
      include: { collection: { select: { title: true } } },
      orderBy: { sortOrder: 'asc' },
    });
    await db.product.update({
      where: { id: productId, tenantId },
      data: { categories: links.map((link) => link.collection.title) },
    });
  }

  private async requireCollection(tenantId: string, collectionId: string) {
    const collection = await this.prisma.collection.findFirst({
      where: { id: collectionId, tenantId },
    });
    if (!collection) throw new NotFoundException('Colección no encontrada.');
    return collection;
  }
}
