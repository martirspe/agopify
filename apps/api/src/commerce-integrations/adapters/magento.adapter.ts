import { Injectable } from '@nestjs/common';
import { assertSafeStoreBaseUrl, storeOrigin } from '../safe-store-url';
import { normalizeExternalProduct } from '../product-normalizer';
import type {
  CommercePlatformAdapter,
  ConnectionValidationResult,
  ExternalProduct,
  ExternalStore,
  IntegrationContext,
  IntegrationCredentials,
  NormalizedProduct,
  PaginatedResult,
  PlatformCapability,
  PlatformDescriptor,
  ProductFetchOptions,
} from '../commerce-platform.types';

const CAPABILITIES: PlatformCapability[] = [
  'products.read',
  'products.incremental_sync',
  'products.variants',
  'products.media',
  'products.categories',
  'inventory.read',
  'pricing.read',
];

type MagentoProduct = {
  id: number;
  sku: string;
  name: string;
  type_id?: string;
  status?: number;
  visibility?: number;
  price?: number;
  updated_at?: string;
  extension_attributes?: {
    stock_item?: { qty?: number; is_in_stock?: boolean };
    category_links?: Array<{ category_id: string }>;
    configurable_product_options?: Array<{
      attribute_id: string;
      label: string;
      values?: Array<{ value_index: number }>;
    }>;
  };
  custom_attributes?: Array<{ attribute_code: string; value: string }>;
  media_gallery_entries?: Array<{
    id?: number;
    file?: string;
    label?: string;
    position?: number;
    disabled?: boolean;
    media_type?: string;
  }>;
};

type CatalogScope = { rest: string; stockId: number | null };

class MagentoRouteUnavailable extends Error {}

@Injectable()
export class MagentoAdapter implements CommercePlatformAdapter {
  readonly platform = 'magento' as const;
  readonly capabilities = new Set(CAPABILITIES);
  readonly descriptor: PlatformDescriptor = {
    id: 'magento',
    name: 'Magento / Adobe Commerce',
    category: 'E-commerce',
    version: '2.x',
    authenticationTypes: ['api_token', 'oauth1a'],
    capabilities: CAPABILITIES,
    connectable: true,
    requiredCredentialFields: ['baseUrl', 'accessToken'],
    summary:
      'Sincroniza el catálogo de Magento Open Source o Adobe Commerce mediante la REST API.',
  };

  async validateConnection(
    credentials: IntegrationCredentials,
    baseUrl?: string | null,
  ): Promise<ConnectionValidationResult> {
    const origin = await this.origin(credentials, baseUrl);
    let storeId = 'default';
    let storeName = origin.hostname;
    try {
      const store = await this.requestJson<Array<{ name?: string; code?: string }>>(
        origin,
        credentials,
        '/rest/V1/store/storeConfigs',
      );
      const first = Array.isArray(store) ? store[0] : null;
      storeId = first?.code ?? storeId;
      storeName = first?.name ?? storeName;
    } catch {
      await this.requestJson(
        origin,
        credentials,
        '/rest/V1/products?searchCriteria[pageSize]=1',
      );
    }
    return {
      ok: true,
      storeId,
      storeName,
      capabilities: CAPABILITIES,
    };
  }

  async getStoreInformation(context: IntegrationContext): Promise<ExternalStore> {
    const result = await this.validateConnection(context.credentials, context.baseUrl);
    return {
      id: result.storeId ?? 'default',
      name: result.storeName ?? 'Magento',
      url: context.baseUrl ?? undefined,
    };
  }

  async fetchProducts(
    context: IntegrationContext,
    options: ProductFetchOptions,
  ): Promise<PaginatedResult<ExternalProduct>> {
    const origin = await this.origin(context.credentials, context.baseUrl);
    const pageSize = Math.min(options.pageSize ?? 50, 100);
    const page = Number(options.cursor ?? '1') || 1;
    const params = new URLSearchParams();
    params.set('searchCriteria[pageSize]', String(pageSize));
    params.set('searchCriteria[currentPage]', String(page));
    if (options.updatedSince) {
      params.set('searchCriteria[filterGroups][0][filters][0][field]', 'updated_at');
      params.set(
        'searchCriteria[filterGroups][0][filters][0][value]',
        options.updatedSince,
      );
      params.set(
        'searchCriteria[filterGroups][0][filters][0][condition_type]',
        'gt',
      );
    }
    const signal = AbortSignal.timeout(15_000);
    const rest = this.catalogPath(context.credentials);
    const [scope, payload] = await Promise.all([
      this.catalogScope(origin, context.credentials, rest, signal),
      this.requestJson<{ items?: MagentoProduct[]; total_count?: number }>(
        origin, context.credentials, `${rest}/products?${params.toString()}`, signal,
      ),
    ]);
    const items: ExternalProduct[] = [];
    for (const item of payload.items ?? []) {
      items.push(
        await this.toExternalHydrated(origin, context.credentials, item, scope),
      );
    }
    const hasMore = page * pageSize < (payload.total_count ?? items.length);
    return {
      items,
      nextCursor: hasMore ? String(page + 1) : null,
      hasMore,
    };
  }

  async fetchProductById(
    context: IntegrationContext,
    externalId: string,
    signal?: AbortSignal,
  ): Promise<ExternalProduct | null> {
    const origin = await this.origin(context.credentials, context.baseUrl);
    try {
      const rest = this.catalogPath(context.credentials);
      const [scope, item] = await Promise.all([
        this.catalogScope(origin, context.credentials, rest, signal),
        this.requestJson<MagentoProduct>(
          origin, context.credentials, `${rest}/products/${encodeURIComponent(externalId)}`, signal,
        ),
      ]);
      return await this.toExternalHydrated(origin, context.credentials, item, scope, signal);
    } catch {
      return null;
    }
  }

  normalizeProduct(
    product: ExternalProduct,
    context: Pick<IntegrationContext, 'tenantId' | 'integrationId'>,
  ): NormalizedProduct {
    return normalizeExternalProduct(product, {
      ...context,
      platform: this.platform,
    });
  }

  async disconnect(_context: IntegrationContext): Promise<void> {
    /* Magento token revocation is installation-specific; credentials are dropped locally. */
  }

  private async toExternalHydrated(
    origin: URL,
    credentials: IntegrationCredentials,
    item: MagentoProduct,
    scope: CatalogScope,
    signal?: AbortSignal,
  ): Promise<ExternalProduct> {
    const base = this.toExternal(item, origin);
    if (item.type_id !== 'configurable') {
      if (scope.stockId !== null) {
        base.inventory = [await this.msiInventory(origin, credentials, scope, item, signal)];
      }
      return base;
    }
    if (!item.sku) {
      if (signal) throw new Error('Checkout variants unavailable');
      return base;
    }
    try {
      const children = await this.requestJson<MagentoProduct[]>(
        origin,
        credentials,
        `${scope.rest}/configurable-products/${encodeURIComponent(item.sku)}/children`,
        signal,
      );
      if (signal && !children.length) throw new Error('No checkout variants');
      const optionLabels =
        item.extension_attributes?.configurable_product_options?.map(
          (option) => option.label,
        ) ?? [];
      base.variants = await Promise.all(children.map(async (child) => {
        const priceCents = Math.round(Number(child.price ?? 0) * 100);
        let stock = child.extension_attributes?.stock_item;
        if (scope.stockId === null && child.sku && typeof stock?.qty !== 'number') {
          const inventory = await this.requestJson<NonNullable<typeof stock>>(
            origin,
            credentials,
            `${scope.rest}/stockItems/${encodeURIComponent(child.sku)}`,
            signal,
          ).catch(() => undefined);
          if (inventory) stock = inventory;
        }
        const options = optionLabels
          .map((label) => {
            const code = label
              .toLowerCase()
              .replace(/\s+/g, '_');
            const value = child.custom_attributes?.find(
              (attr) =>
                attr.attribute_code === code ||
                attr.attribute_code === label.toLowerCase(),
            )?.value;
            return value ? { name: label, value: String(value) } : null;
          })
          .filter((entry): entry is { name: string; value: string } => Boolean(entry));
        return {
          id: String(child.sku || child.id),
          sku: child.sku,
          title: child.name,
          priceCents,
          options:
            options.length > 0
              ? options
              : [{ name: 'SKU', value: child.sku || String(child.id) }],
          inventory: scope.stockId !== null ? [await this.msiInventory(origin, credentials, scope, child, signal)] : [
            {
              quantity: stock?.qty,
              availableQuantity: stock?.qty,
              isAvailable: child.status !== 2 && Boolean(stock?.is_in_stock ?? true),
            },
          ],
        };
      }));
      if (base.variants.length) {
        base.priceCents = Math.min(
          ...base.variants.map((variant) => variant.priceCents ?? 0),
        );
        base.inventory = [
          {
            isAvailable: base.variants.some(
              (variant) => variant.inventory?.[0]?.isAvailable !== false,
            ),
          },
        ];
      }
    } catch {
      if (signal) throw new Error('Checkout variants unavailable');
      /* Keep configurable parent when children cannot be loaded. */
    }
    return base;
  }

  private catalogPath(credentials: IntegrationCredentials) {
    const storeCode = credentials.storeCode?.trim();
    if (storeCode && !/^[a-z][a-z0-9_]*$/i.test(storeCode)) throw new Error('Invalid Magento store code');
    return storeCode ? `/rest/${encodeURIComponent(storeCode)}/V1` : '/rest/V1';
  }

  private async catalogScope(
    origin: URL,
    credentials: IntegrationCredentials,
    rest: string,
    signal?: AbortSignal,
  ): Promise<CatalogScope> {
    const storeCode = credentials.storeCode?.trim();
    const [websites, configs] = await Promise.all([
      this.requestJson<Array<{ id: number; code: string }>>(
        origin, credentials, '/rest/V1/store/websites', signal,
      ),
      storeCode ? this.requestJson<Array<{ code: string; website_id: number }>>(
        origin, credentials, `${rest}/store/storeConfigs`, signal,
      ) : [],
    ]);
    const storefronts = websites.filter(({ id }) => id > 0);
    let website = storefronts.length === 1 ? storefronts[0] : undefined;
    if (storeCode) {
      const store = configs.find(({ code }) => code === storeCode);
      website = storefronts.find(({ id }) => id === store?.website_id);
    }
    if (!website?.code) throw new Error('Magento sales channel unavailable');
    try {
      const stock = await this.requestJson<{ stock_id: number }>(
        origin, credentials, `${rest}/inventory/stock-resolver/website/${encodeURIComponent(website.code)}`, signal,
      );
      if (!Number.isSafeInteger(stock.stock_id) || stock.stock_id <= 0) throw new Error('Invalid Magento stock');
      return { rest, stockId: stock.stock_id };
    } catch (error) {
      if (error instanceof MagentoRouteUnavailable) return { rest, stockId: null };
      throw error;
    }
  }

  private async msiInventory(
    origin: URL,
    credentials: IntegrationCredentials,
    scope: CatalogScope,
    product: MagentoProduct,
    signal?: AbortSignal,
  ) {
    if (product.status === 2 || !product.sku) return { isAvailable: false, availableQuantity: 0 };
    try {
      const quantity = await this.requestJson<number>(
        origin, credentials,
        `${scope.rest}/inventory/get-product-salable-quantity/${encodeURIComponent(product.sku)}/${scope.stockId}`,
        signal,
      );
      if (!Number.isFinite(quantity)) return { isAvailable: false };
      const availableQuantity = Math.max(0, Math.floor(quantity));
      return { isAvailable: availableQuantity > 0, availableQuantity };
    } catch {
      // A failed MSI request cannot authorize any quantity from the legacy stock endpoint.
      return { isAvailable: false };
    }
  }

  private toExternal(item: MagentoProduct, origin: URL): ExternalProduct {
    const description = item.custom_attributes?.find(
      (attr) => attr.attribute_code === 'description',
    )?.value;
    const shortDescription = item.custom_attributes?.find(
      (attr) => attr.attribute_code === 'short_description',
    )?.value;
    const stock = item.extension_attributes?.stock_item;
    const priceCents = Math.round(Number(item.price ?? 0) * 100);
    return {
      id: String(item.sku || item.id),
      title: item.name,
      sku: item.sku,
      description,
      shortDescription,
      status: item.status === 1 ? 'active' : 'draft',
      priceCents,
      updatedAt: item.updated_at,
      images: (item.media_gallery_entries ?? [])
        .filter((entry) => entry.file && !entry.disabled)
        .map((entry, index) => ({
          id: entry.id != null ? String(entry.id) : undefined,
          url: `${storeOrigin(origin)}/media/catalog/product${entry.file}`,
          alt: entry.label ?? undefined,
          position: entry.position ?? index,
        })),
      inventory: [
        {
          quantity: stock?.qty,
          availableQuantity: stock?.qty,
          isAvailable: Boolean(stock?.is_in_stock ?? true),
        },
      ],
      attributes: {
        typeId: item.type_id,
        visibility: item.visibility,
        magentoId: item.id,
      },
      raw: item,
    };
  }

  private async origin(
    credentials: IntegrationCredentials,
    baseUrl?: string | null,
  ): Promise<URL> {
    const raw = baseUrl || credentials.baseUrl;
    if (!raw) throw new Error('baseUrl required');
    return assertSafeStoreBaseUrl(raw);
  }

  private async requestJson<T>(
    origin: URL,
    credentials: IntegrationCredentials,
    path: string,
    signal = AbortSignal.timeout(15_000),
  ): Promise<T> {
    const token = credentials.accessToken;
    if (!token) throw new Error('accessToken required');
    const response = await fetch(`${storeOrigin(origin)}${path}`, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      redirect: 'error',
      signal,
    });
    if (!response.ok) {
      if (response.status === 404 && path.includes('/inventory/stock-resolver/')) {
        const body = await response.json().catch(() => null) as { message?: string } | null;
        if (body?.message === 'Request does not match any route.') throw new MagentoRouteUnavailable();
      }
      throw new Error(`Magento HTTP ${response.status}`);
    }
    return (await response.json()) as T;
  }
}
