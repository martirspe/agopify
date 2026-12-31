import { randomBytes } from 'node:crypto';
import { CatalogService } from '../src/catalog/catalog.service';
import type { PlanLimitsService } from '../src/billing/plan-limits.service';
import type { MediaService } from '../src/catalog/media.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { reserveStock } from '../src/orders/stock';
import { CommerceIntegrationsService } from '../src/commerce-integrations/commerce-integrations.service';
import { CatalogSyncWriterService } from '../src/commerce-integrations/catalog-sync-writer.service';
import { normalizeExternalProduct } from '../src/commerce-integrations/product-normalizer';

/** Run only through test:docker, whose environment selects the isolated test database. */
const suite = process.env.RUN_ISOLATED_COMMERCE_TESTS === '1' ? describe : describe.skip;
suite('catalog commerce persistence (isolated PostgreSQL)', () => {
  const prisma = new PrismaService();
  const run = randomBytes(4).toString('hex');
  const tenants: string[] = [];
  let tenantId = '';
  let otherId = '';
  const catalog = new CatalogService(prisma, { assertCanCreateProduct: async () => undefined } as unknown as PlanLimitsService, { remove: async () => undefined } as unknown as MediaService);
  beforeAll(async () => {
    await prisma.$connect();
    const [{ name }] = await prisma.$queryRaw<{ name: string }[]>`SELECT current_database() AS name`;
    if (name !== 'agopify_test') throw new Error('Commerce persistence tests require the isolated agopify_test database.');
    for (const slug of [`commerce-${run}`, `commerce-other-${run}`]) {
      const tenant = await prisma.tenant.create({ data: { name: slug, slug, planTier: 'GROW', planTrial: false } });
      tenants.push(tenant.id);
    }
    [tenantId, otherId] = tenants;
  });
  afterAll(async () => {
    // Remove recipes before products because pieces use a restrictive FK.
    await prisma.productComponent.deleteMany({ where: { set: { tenantId: { in: tenants } } } });
    await prisma.tenant.deleteMany({ where: { id: { in: tenants } } });
    await prisma.$disconnect();
  });
  it('controls imported fields by tenant, authority and the displayed source version', async () => {
    const integration = await prisma.commerceIntegration.create({
      data: { tenantId, platform: 'WOOCOMMERCE', authenticationType: 'API_KEY', name: 'Tienda de prueba', encryptedCredentials: 'unused', syncSettings: { catalogContentMode: 'source' } },
    });
    const writer = new CatalogSyncWriterService(prisma);
    const integrations = new CommerceIntegrationsService(prisma, {} as never, {} as never, {} as never, {} as never);
    const origin = { tenantId, integrationId: integration.id, platform: 'woocommerce' as const };
    const first = normalizeExternalProduct({ id: '1', title: 'Título externo', priceCents: 1000 }, origin);
    const { productId } = await writer.upsertNormalizedProduct(tenantId, integration.id, first, 'source');
    const product = await catalog.getById(tenantId, productId);
    const policy = (await integrations.getProductContentPolicy(tenantId, productId))!;
    const actor = { userId: 'owner', tenantId, email: 'owner@example.test', membershipRole: 'OWNER' };
    const local = { field: 'name', mode: 'local', productVersion: product.updatedAt.toISOString(), sourceVersion: policy.sourceVersion.toISOString() } as const;
    await expect(integrations.getProductContentPolicy(otherId, productId)).resolves.toBeNull();
    await expect(integrations.updateProductContentPolicy({ ...actor, tenantId: otherId }, productId, local)).rejects.toThrow('origen conectado');
    await expect(integrations.updateProductContentPolicy({ ...actor, membershipRole: 'AGENT' }, productId, local)).rejects.toThrow('administrador');
    await expect(catalog.update(tenantId, productId, { name: 'Cambio local' })).rejects.toThrow('tienda externa');
    await integrations.updateProductContentPolicy(actor, productId, local);
    await catalog.update(tenantId, productId, { name: 'Mi título' });
    await writer.upsertNormalizedProduct(tenantId, integration.id, { ...first, title: 'Título actualizado', priceCents: 1200 }, 'source');
    const latest = await catalog.getById(tenantId, productId);
    expect(latest).toMatchObject({ name: 'Mi título', basePriceCents: 1200 });
    const external = { ...local, mode: 'source', productVersion: latest.updatedAt.toISOString() } as const;
    await expect(integrations.updateProductContentPolicy(actor, productId, external)).rejects.toThrow('cambiaron');
    const newPolicy = (await integrations.getProductContentPolicy(tenantId, productId))!;
    await integrations.updateProductContentPolicy(actor, productId, { ...external, sourceVersion: newPolicy.sourceVersion.toISOString() });
    expect(await catalog.getById(tenantId, productId)).toMatchObject({ name: 'Título actualizado' });
    const restoredFrom = (await integrations.getProductContentPolicy(tenantId, productId))!;
    const synchronized = await catalog.getById(tenantId, productId);
    expect(restoredFrom.fields.find(field => field.field === 'name')?.archivedLocalAvailable).toBe(true);
    await integrations.updateProductContentPolicy(actor, productId, {
      field: 'name', mode: 'restoreLocal',
      sourceVersion: restoredFrom.sourceVersion.toISOString(), productVersion: synchronized.updatedAt.toISOString(),
    });
    expect(await catalog.getById(tenantId, productId)).toMatchObject({ name: 'Mi título' });
  });
  it('creates, edits and reloads set pieces without changing identity or crossing tenants', async () => {
    const first = await catalog.create(tenantId, { name: 'Primera pieza', handle: 'first', basePriceCents: 1000 });
    const second = await catalog.create(tenantId, { name: 'Segunda pieza', handle: 'second', basePriceCents: 2000 });
    const set = await catalog.create(tenantId, { name: 'Set', handle: 'set', basePriceCents: 4000, components: [{ productId: first.id, quantity: 2 }] });
    const loaded = await catalog.getById(tenantId, set.id);
    expect(loaded.components[0].componentId).toBe(first.id);
    await catalog.update(tenantId, set.id, { components: [{ productId: second.id, quantity: 3 }] });
    const edited = await catalog.getById(tenantId, set.id);
    expect(edited.components).toHaveLength(1); expect(edited.components[0]).toMatchObject({ componentId: second.id, quantity: 3 });
    await expect(catalog.getById(otherId, set.id)).rejects.toThrow('no encontrado');
    await expect(catalog.update(tenantId, set.id, { components: [{ productId: 'missing', quantity: 1 }] })).rejects.toThrow('no existe');
    expect((await catalog.getById(tenantId, set.id)).components[0].componentId).toBe(second.id);
    await catalog.update(tenantId, set.id, { components: [] });
    expect((await catalog.getById(tenantId, set.id)).components).toHaveLength(0);
  });
  it('preserves variant IDs and values across edits and reserves their independent stock atomically', async () => {
    const options = ['Color', 'Talla', 'Material', 'Capacidad', 'Modelo'].map((name) => ({ name, value: 'A' }));
    const product = await catalog.create(tenantId, { name: 'Variantes', handle: 'variants', basePriceCents: 10000, stockUnlimited: true, variants: [{ options, priceCents: 9000, stockQty: 1, sku: `sku-${run}`, imageUrl: 'https://cdn.example/image.webp' }] });
    const variant = product.variants[0];
    const edited = await catalog.update(tenantId, product.id, { variants: [{ id: variant.id, options, priceCents: 9500, stockQty: 1, sku: `sku-${run}`, imageUrl: variant.imageUrl }] });
    expect(edited.variants[0]).toMatchObject({ id: variant.id, options, priceCents: 9500, stockQty: 1, imageUrl: variant.imageUrl });
    const competing = await Promise.allSettled([1, 2].map(() => prisma.$transaction((tx) => reserveStock(tx, tenantId, [{ productId: product.id, variantId: variant.id, quantity: 1 }]))));
    expect(competing.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect((await catalog.getById(tenantId, product.id)).variants[0].stockQty).toBe(0);
    await catalog.update(tenantId, product.id, { variants: [{ id: variant.id, options, priceCents: 9500, isAvailable: false, stockQty: 0 }] });
    expect((await catalog.getById(tenantId, product.id)).variants[0].isAvailable).toBe(false);
  });
  it('persists shipping selection and origin, isolates packages and keeps one default under concurrent changes', async () => {
    const input = {name:'Caja',lengthMm:220,widthMm:137,heightMm:42,weightGrams:100,isDefault:true};
    const first = await catalog.saveShippingPackage(tenantId,input);
    const second = await catalog.saveShippingPackage(tenantId,{...input,name:'Sobre',isDefault:false});
    const foreign = await catalog.saveShippingPackage(otherId,input);
    expect((await catalog.listShippingPackages(tenantId)).map(p => p.id)).not.toContain(foreign.id);
    await expect(catalog.saveShippingPackage(tenantId,input,foreign.id)).rejects.toThrow('Embalaje no encontrado');
    const product = await catalog.create(tenantId,{name:'Envío',handle:'shipping',basePriceCents:1000,shippingPackageId:first.id,countryOfOrigin:'PE'});
    expect(await catalog.getById(tenantId,product.id)).toMatchObject({shippingPackageId:first.id,countryOfOrigin:'PE'});
    await expect(catalog.update(tenantId,product.id,{shippingPackageId:foreign.id})).rejects.toThrow('El embalaje seleccionado');
    await catalog.update(tenantId,product.id,{shippingPackageId:second.id,countryOfOrigin:'CO'});
    expect(await catalog.getById(tenantId,product.id)).toMatchObject({shippingPackageId:second.id,countryOfOrigin:'CO'});
    await Promise.all([first,second].map(p => catalog.saveShippingPackage(tenantId,{...input,name:p.name},p.id)));
    expect((await catalog.listShippingPackages(tenantId)).filter(p => p.isDefault)).toHaveLength(1);
    await catalog.removeShippingPackage(tenantId,second.id);
    expect(await catalog.getById(tenantId,product.id)).toMatchObject({shippingPackageId:null,countryOfOrigin:'CO'});
    await expect(catalog.removeShippingPackage(tenantId,foreign.id)).rejects.toThrow('Embalaje no encontrado');
    expect((await catalog.listShippingPackages(otherId)).map(p => p.id)).toContain(foreign.id);
  });

});
