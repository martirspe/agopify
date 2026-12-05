import {
  catalogShortDescription,
  cleanCatalogLabel,
  cleanCatalogText,
} from '../catalog/catalog-copy';
import type {
  CommercePlatformId,
  ExternalProduct,
  NormalizedProduct,
} from './commerce-platform.types';

export function externalVariantKey(
  variant: NormalizedProduct['variants'][number],
): string {
  return (
    variant.options.slice(0, 3).map(({ name, value }) => `${name}=${value}`).join('|') ||
    variant.externalVariantId
  );
}

function cents(value: number | undefined, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.round(value));
}

function slugify(input: string): string {
  return (
    input
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'product'
  );
}

/** Maps an adapter ExternalProduct into the Integration Core canonical shape (integer cents). */
export function normalizeExternalProduct(
  product: ExternalProduct,
  context: {
    tenantId: string;
    integrationId: string;
    platform: CommercePlatformId;
  },
): NormalizedProduct {
  const title = cleanCatalogLabel(product.title);
  const description = cleanCatalogText(product.description);
  const variants = (product.variants ?? []).map((variant) => ({
    externalVariantId: variant.id,
    sku: variant.sku,
    title: cleanCatalogLabel(variant.title) ?? undefined,
    priceCents: cents(variant.priceCents, cents(product.priceCents)),
    compareAtPriceCents:
      variant.compareAtPriceCents !== undefined
        ? cents(variant.compareAtPriceCents)
        : product.compareAtPriceCents !== undefined
          ? cents(product.compareAtPriceCents)
          : undefined,
    options: variant.options ?? [],
    availableQuantity: variant.inventory?.[0]?.availableQuantity ?? null,
    isAvailable: variant.inventory?.[0]?.isAvailable ?? true,
  }));

  const isAvailable =
    product.inventory?.[0]?.isAvailable ??
    (variants.length ? variants.some((variant) => variant.isAvailable) : true);

  return {
    tenantId: context.tenantId,
    title: title ?? 'Producto',
    slug: product.slug?.trim() || slugify(product.title ?? ''),
    contentFields: [
      ...(title ? ['name'] as const : []),
      ...(product.description !== undefined ? ['descriptionFull'] as const : []),
      ...(product.shortDescription !== undefined || product.description !== undefined ? ['descriptionShort'] as const : []),
      ...(product.brand !== undefined ? ['brand'] as const : []),
      ...(product.categories !== undefined ? ['categories'] as const : []),
    ],
    description: description ?? undefined,
    shortDescription:
      catalogShortDescription(
        cleanCatalogText(product.shortDescription),
        description,
      ) ?? undefined,
    sku: product.sku,
    brand: cleanCatalogLabel(product.brand) ?? undefined,
    status:
      product.status === 'archived' || product.status === 'draft'
        ? product.status
        : 'active',
    currency: product.currency,
    priceCents: cents(product.priceCents),
    compareAtPriceCents:
      product.compareAtPriceCents !== undefined
        ? cents(product.compareAtPriceCents)
        : undefined,
    categories: (product.categories ?? []).flatMap((category) => {
      const name = cleanCatalogLabel(category.name);
      return name ? [{ id: category.id, name }] : [];
    }),
    images: (product.images ?? []).map((image, index) => ({
      externalId: image.id,
      url: image.url,
      altText: cleanCatalogLabel(image.alt) ?? undefined,
      position: image.position ?? index,
    })),
    variants,
    availableQuantity: product.inventory?.[0]?.availableQuantity ?? null,
    isAvailable,
    attributes: product.attributes ?? {},
    source: {
      integrationId: context.integrationId,
      platform: context.platform,
      externalProductId: product.id,
      externalSku: product.sku,
      externalUpdatedAt: product.updatedAt,
    },
  };
}

export function handleForExternalProduct(
  platform: CommercePlatformId,
  externalProductId: string,
  slug?: string,
): string {
  const base = slugify(slug || externalProductId);
  return `${platform}-${externalProductId}-${base}`.slice(0, 120);
}
