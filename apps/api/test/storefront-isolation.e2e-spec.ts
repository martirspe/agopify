import { NotFoundException, ValidationPipe } from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { CheckoutService } from '../src/checkout/checkout.service';
import { OrdersService } from '../src/orders/orders.service';
import { MerchantAccountsService } from '../src/payments/merchant-accounts.service';
import { CatalogService } from '../src/catalog/catalog.service';
import { MediaService } from '../src/catalog/media.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createPreviewToken } from '../src/storefront/storefront-preview';
import { StorefrontService } from '../src/storefront/storefront.service';
import { CustomersService } from '../src/customers/customers.service';

/**
 * Runs against the development database. Every row is created under
 * throwaway tenants and removed (cascade) at the end.
 */
describe('Storefront tenant isolation (e2e)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  const run = randomBytes(3).toString('hex');
  const slugA = `iso-a-${run}`;
  const slugB = `iso-b-${run}`;
  const slugDraft = `iso-draft-${run}`;
  const tenantIds: string[] = [];
  let draftTenantId = '';
  let tenantAId = '';
  let tenantBId = '';

  const get = (url: string, headers: Record<string, string> = {}) =>
    app.inject({ method: 'GET', url, headers });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);

    const createStore = async (
      slug: string,
      status: 'PUBLISHED' | 'DRAFT',
      products: Array<{ handle: string; published: boolean; category: string }>,
    ) => {
      const tenant = await prisma.tenant.create({
        data: {
          name: slug,
          slug,
          planTier: 'GROW',
          planTrial: false,
          planExpiresAt: null,
          storefront: {
            create: { displayName: `Tienda ${slug}`, status, whatsappPhone: '51900000000' },
          },
          integrations: { create: { key: 'store' } },
          products: {
            create: products.map((item) => ({
              handle: item.handle,
              name: `Producto ${item.handle}`,
              basePriceCents: 1000,
              categories: [item.category],
              // Hidden-on-store products stay ACTIVE and sellable on chat; only STORE listing differs.
              status: 'ACTIVE' as const,
              channelListings: {
                create: [
                  {
                    channel: 'STORE' as const,
                    isPublished: item.published,
                    publishedAt: item.published ? new Date() : null,
                  },
                  { channel: 'WHATSAPP' as const, isPublished: true },
                  { channel: 'INSTAGRAM' as const, isPublished: true },
                ],
              },
            })),
          },
        },
      });
      tenantIds.push(tenant.id);
      return tenant.id;
    };

    tenantAId = await createStore(slugA, 'PUBLISHED', [
      { handle: 'a-visible', published: true, category: 'Solo A' },
      { handle: 'a-hidden', published: false, category: 'Oculta A' },
    ]);
    tenantBId = await createStore(slugB, 'PUBLISHED', [
      { handle: 'b-visible', published: true, category: 'Solo B' },
      { handle: 'b-hidden', published: false, category: 'Solo B' },
    ]);
    draftTenantId = await createStore(slugDraft, 'DRAFT', [
      { handle: 'draft-visible', published: true, category: 'Borrador' },
    ]);
  });

  afterAll(async () => {
    if (prisma && tenantIds.length) {
      await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    }
    await app?.close();
  });

  it('resolves only single-label hosts under the platform domain', async () => {
    const ok = await get(`/storefront/resolve?host=${slugA}.localhost:4300`);
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ slug: slugA, moved: false, primaryHost: null });
    expect((await get(`/storefront/resolve?host=${slugA}.evil.pe`)).statusCode).toBe(404);
    expect((await get(`/storefront/resolve?host=x.${slugA}.localhost`)).statusCode).toBe(404);
  });

  it('reviews web customer duplicates reversibly within the current tenant', async () => {
    const customers = app.get(CustomersService);
    const testTenants = await Promise.all(['review-a', 'review-b'].map(suffix =>
      prisma.tenant.create({ data: { name: suffix, slug: `${suffix}-${run}` } })));
    const [ownerId, foreignId] = testTenants.map(tenant => tenant.id);
    tenantIds.push(ownerId, foreignId);
    const data = { channel: 'WEB', status: 'PAID', customerEmail: 'duplicate@example.test' } as const;
    const [first, second, foreign] = await Promise.all([
      prisma.order.create({ data: { ...data, tenantId: ownerId } }),
      prisma.order.create({ data: { ...data, tenantId: ownerId } }),
      prisma.order.create({ data: { ...data, tenantId: foreignId } }),
    ]);
    const key = 'order-' + first.id;
    const pair: [string, string] = [first.id, second.id];
    await expect(customers.list(ownerId, { page: 1, segment: 'duplicates' })).resolves.toMatchObject({ total: 2 });
    await expect(customers.get(ownerId, key)).resolves.toMatchObject({
      orderCount: 1,
      duplicateReview: { candidates: [{ evidence: ['email'], match: { id: second.id } }], links: [] },
    });
    await expect(customers.decideOrderLink(ownerId, 'operator', [first.id, foreign.id], 'LINKED')).rejects.toBeInstanceOf(NotFoundException);
    await customers.decideOrderLink(ownerId, 'operator', pair, 'LINKED');
    await customers.decideOrderLink(ownerId, 'operator', [second.id, first.id], 'LINKED');
    await expect(customers.get(ownerId, key)).resolves.toMatchObject({ orderCount: 2, duplicateReview: { links: [expect.any(Object)] } });
    await expect(customers.get(ownerId, 'order-' + second.id)).resolves.toMatchObject({ orderCount: 2 });
    await customers.decideOrderLink(ownerId, 'operator', pair, 'REVOKED');
    await expect(customers.get(ownerId, key)).resolves.toMatchObject({ orderCount: 1, duplicateReview: { candidates: [], links: [] } });
  });

  it('lists only the published products and categories of the requested store', async () => {
    const store = (await get(`/storefront/${slugA}`)).json();
    expect(store.slug).toBe(slugA);
    expect(store.categories).toEqual(['Solo A']);

    const list = (await get(`/storefront/${slugA}/products`)).json();
    expect(list.items.map((item: { handle: string }) => item.handle)).toEqual(['a-visible']);
    expect(list.total).toBe(1);
  });

  it('publishes and removes the social image only for the store that owns the settings', async () => {
    const service = app.get(StorefrontService);
    const url = 'https://media.example.test/social.webp';
    const upload = jest.spyOn(app.get(MediaService), 'upload').mockResolvedValue({ url });
    const image = { contentType: 'image/webp' as const, data: 'dGVzdA==' };
    try {
      await service.update(tenantAId, { seoImage: image });
      expect(upload).toHaveBeenCalledWith(tenantAId, image);
      await service.update(tenantAId, { seoTitle: 'Novedades' });
      expect((await get(`/storefront/${slugA}`)).json().seoImageUrl).toBe(url);
      expect((await get(`/storefront/${slugB}`)).json().seoImageUrl).toBeNull();
      await service.update(tenantAId, { seoImage: null, seoTitle: null });
      expect((await get(`/storefront/${slugA}`)).json().seoImageUrl).toBeNull();
    } finally {
      upload.mockRestore();
    }
  });

  it('allocates order numbers per tenant across channels and rolls back unused numbers', async () => {
    const suffixes = ['a', 'b'];
    const [firstTenant, secondTenant] = await Promise.all(suffixes.map(async suffix => {
      const slug = `order-numbers-${suffix}-${run}`;
      const tenant = await prisma.tenant.create({ data: { name: slug, slug } });
      tenantIds.push(tenant.id);
      return tenant.id;
    }));
    const orders = app.get(OrdersService);
    const [draft, web, chat, other] = await Promise.all([
      orders.create(firstTenant, {
        items: [{ title: 'Artículo de prueba', quantity: 1, unitCents: 1000, customItem: { taxable: false, physical: false } }],
      }),
      prisma.order.create({ data: { tenantId: firstTenant, channel: 'WEB' } }),
      prisma.order.create({ data: { tenantId: firstTenant, channel: 'WHATSAPP' } }),
      prisma.order.create({ data: { tenantId: secondTenant } }),
    ]);
    expect([draft.code, web.code, chat.code].sort()).toEqual(['1001', '1002', '1003']);
    expect(other.code).toBe('1001');
    expect((await orders.list(firstTenant, { q: '#1001' })).map(order => order.code)).toEqual(['1001']);
    expect((await orders.list(secondTenant, { q: '1001' })).map(order => order.id)).toEqual([other.id]);

    await expect(prisma.$transaction(async tx => {
      await tx.order.create({ data: { tenantId: firstTenant } });
      throw new Error('Rollback test');
    })).rejects.toThrow('Rollback test');
    await expect(prisma.order.create({ data: { tenantId: firstTenant } })).resolves.toMatchObject({ code: '1004' });
  });

  it('lists only tenant-owned drafts and expired web checkouts in their respective views', async () => {
    const orders = app.get(OrdersService);
    const draft = await prisma.order.create({ data: { tenantId: tenantAId, status: 'DRAFT' } });
    const expiredWeb = { channel: 'WEB', status: 'CANCELLED', paymentState: 'expired' } as const;
    const abandoned = await prisma.order.create({ data: { tenantId: tenantAId, ...expiredWeb } });
    await prisma.order.createMany({ data: [
      { tenantId: tenantBId, status: 'DRAFT' },
      { tenantId: tenantBId, ...expiredWeb },
      { tenantId: tenantAId, ...expiredWeb, channel: 'TIKTOK_LIVE' },
      { tenantId: tenantAId, ...expiredWeb, paymentState: 'manual_expired' },
      { tenantId: tenantAId, ...expiredWeb, paymentState: null },
      { tenantId: tenantAId, ...expiredWeb, status: 'PENDING_PAYMENT', paymentState: null },
    ] });

    const drafts = await orders.list(tenantAId, { scope: 'drafts' });
    expect(drafts.map(order => order.id)).toEqual([draft.id]);
    expect((await orders.list(tenantAId, { scope: 'orders' })).every(order => order.status !== 'DRAFT')).toBe(true);
    const abandonedOrders = await orders.list(tenantAId, { scope: 'abandoned' });
    expect(abandonedOrders.map(order => order.id)).toEqual([abandoned.id]);
    await expect(orders.list(tenantAId, { scope: 'abandoned', q: 'sin-coincidencias' })).resolves.toEqual([]);

    const archived = await orders.setArchived(tenantAId, abandoned.id, true);
    expect(archived).toMatchObject({ status: 'CANCELLED', paymentState: 'expired', archivedAt: expect.any(Date) });
    await expect(orders.setArchived(tenantBId, abandoned.id, false)).rejects.toBeInstanceOf(NotFoundException);
    await expect(orders.list(tenantAId, { scope: 'abandoned', hideArchived: true })).resolves.toEqual([]);
    expect((await orders.list(tenantAId, { scope: 'abandoned' })).map(order => order.id)).toEqual([abandoned.id]);

    await expect(orders.setArchived(tenantAId, abandoned.id, false)).resolves.toMatchObject({ status: 'CANCELLED', archivedAt: null });
    expect((await orders.list(tenantAId, { scope: 'abandoned', hideArchived: true })).map(order => order.id)).toEqual([abandoned.id]);
  });

  it('preserves fulfillment milestones after completion and rejects cross-tenant changes', async () => {
    const orders = app.get(OrdersService);
    const order = await prisma.order.create({ data: { tenantId: tenantAId, status: 'PAID' } });
    await expect(orders.updateStatus(tenantBId, order.id, { status: 'FULFILLING' })).rejects.toBeInstanceOf(NotFoundException);
    const preparing = await orders.updateStatus(tenantAId, order.id, { status: 'FULFILLING' });
    expect(preparing.preparationStartedAt).toBeInstanceOf(Date);
    const completed = await orders.updateStatus(tenantAId, order.id, { status: 'COMPLETED' });
    expect(completed).toMatchObject({
      preparationStartedAt: preparing.preparationStartedAt,
      shippedAt: null,
      completedAt: expect.any(Date),
    });
    await expect(orders.updateStatus(tenantAId, order.id, { status: 'COMPLETED' })).resolves.toMatchObject({
      completedAt: completed.completedAt,
    });
  });

  it('keeps order notes scoped to the merchant and out of order lists', async () => {
    const orders = app.get(OrdersService);
    const order = await prisma.order.create({ data: { tenantId: tenantAId, status: 'PAID' } });

    await expect(orders.setInternalNote(tenantAId, order.id, '  Confirmar empaque  ')).resolves.toEqual({ text: 'Confirmar empaque' });
    await expect(orders.setInternalNote(tenantBId, order.id, 'Otra nota')).rejects.toBeInstanceOf(NotFoundException);
    await expect(orders.getById(tenantBId, order.id, true)).rejects.toBeInstanceOf(NotFoundException);
    await expect(orders.getById(tenantAId, order.id, true)).resolves.toMatchObject({ internalNote: { text: 'Confirmar empaque' } });
    expect(await orders.getById(tenantAId, order.id)).not.toHaveProperty('internalNote');
    expect((await orders.list(tenantAId, { scope: 'orders' })).find(candidate => candidate.id === order.id)).not.toHaveProperty('internalNote');
    await expect(orders.setInternalNote(tenantAId, order.id, '')).resolves.toEqual({ text: '' });
  });

  it('preserves custom draft item attributes through a tenant-scoped read', async () => {
    const orders = app.get(OrdersService);
    const customItem = { taxable: false, physical: true, weightGrams: 250 };
    const draft = await orders.create(tenantAId, {
      items: [{ title: 'Artículo personalizado', quantity: 2, unitCents: 1250, customItem }],
    });
    const saved = await orders.getById(tenantAId, draft.id);
    expect(saved.items).toEqual([expect.objectContaining({ fulfillment: { customItem }, totalCents: 2500 })]);
    await expect(orders.getById(tenantBId, draft.id)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('isolates manual payment reporting and settles a verified operation only once', async () => {
    const orders = app.get(OrdersService);
    const accounts = app.get(MerchantAccountsService);
    const owner = { userId: 'operator', tenantId: tenantAId, email: 'owner@example.test', membershipRole: 'OWNER' };
    const methods = [{
      kind: 'bank_transfer' as const,
      bankAccounts: [
        { holder: 'Comercio de prueba', bank: 'Banco de prueba', cci: '00000000000000000001' },
        { holder: 'Comercio de prueba', bank: 'Otro banco', account: '000002' },
      ],
    }];
    await expect(accounts.saveManualMethods({ ...owner, membershipRole: 'AGENT' }, { methods })).rejects.toThrow();
    const [configured] = await accounts.saveManualMethods(owner, { methods });
    const destinations = configured.bankAccounts!;
    expect(destinations).toHaveLength(2);
    const destinationId = destinations[1].destinationId;
    expect((await get(`/storefront/${slugA}`)).json().checkout.manualPaymentKinds).toEqual(['bank_transfer']);
    expect((await get(`/storefront/${slugB}`)).json().checkout.manualPaymentKinds).toBeUndefined();

    const createOrder = (publicToken: string) => prisma.order.create({
      data: {
        tenantId: tenantAId, channel: 'WEB', publicToken, totalCents: 1000,
        status: 'PENDING_PAYMENT', stockState: 'held', expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const token = randomBytes(24).toString('base64url');
    const order = await createOrder(token);
    const submit = (slug: string, id: string, accessToken: string, reference: string, account = destinationId) => app.inject({
      method: 'POST',
      url: `/storefront/${slug}/orders/${id}/manual-payment`,
      payload: { token: accessToken, method: 'bank_transfer', reference, destinationId: account },
    });
    expect((await submit(slugB, order.id, token, 'TEST-100')).statusCode).toBe(404);
    expect((await submit(slugA, order.id, randomBytes(24).toString('base64url'), 'TEST-100')).statusCode).toBe(404);
    expect((await submit(slugA, order.id, token, 'TEST-100', 'f'.repeat(64))).statusCode).toBe(409);
    const results = await Promise.all([
      submit(slugA, order.id, token, 'TEST-100'),
      submit(slugA, order.id, token, 'TEST-100'),
    ]);
    for (const result of results) {
      expect(result.statusCode).toBe(200);
      expect(result.json()).toMatchObject({ status: 'PENDING_PAYMENT', paymentState: 'manual_review' });
    }
    expect(await prisma.payment.count({ where: { orderId: order.id } })).toBe(1);
    await expect(orders.updateStatus(tenantAId, order.id, { status: 'PAID' }, { ...owner, membershipRole: 'AGENT' })).rejects.toThrow();
    await expect(orders.updateStatus(tenantAId, order.id, { status: 'PAID' }, owner)).resolves.toMatchObject({
      status: 'PAID',
      payments: [{ status: 'SUCCEEDED', amountCents: 1000, rawPayload: { confirmedBy: 'operator', bank: 'Otro banco', lastDigits: '0002' } }],
    });
    expect(await prisma.paymentEvent.count({ where: { orderId: order.id, status: 'paid' } })).toBe(1);

    const duplicateToken = randomBytes(24).toString('base64url');
    const duplicate = await createOrder(duplicateToken);
    expect((await submit(slugA, duplicate.id, duplicateToken, 'test-100')).statusCode).toBe(200);
    await expect(orders.updateStatus(tenantAId, duplicate.id, { status: 'PAID' }, owner)).rejects.toThrow('ya se confirmó');
    await prisma.order.update({ where: { id: duplicate.id }, data: { expiresAt: new Date(0) } });
    await app.get(CheckoutService).expireDue();
    expect(await prisma.order.findUnique({ where: { id: duplicate.id }, include: { payments: true } })).toMatchObject({
      status: 'CANCELLED', stockState: 'released', paymentState: 'manual_expired',
      payments: [{ status: 'CANCELLED' }],
    });
  });

  it('requires explicit checkout activation for a newly connected automatic account', async () => {
    const accounts = app.get(MerchantAccountsService);
    const owner = { userId: 'operator', tenantId: tenantBId, email: 'owner@example.test', membershipRole: 'OWNER' };
    const fixture = await prisma.merchantPaymentAccount.create({
      data: { tenantId: tenantBId, accessTokenEnc: 'test', publicKey: 'public-key', verifiedAt: new Date(), webhookSecretEnc: 'test' },
    });
    try {
      expect((await get(`/storefront/${slugB}`)).json().checkout.publicKey).toBeNull();
      await expect(accounts.setCheckoutAvailability({ ...owner, membershipRole: 'AGENT' }, true)).rejects.toThrow();
      await accounts.setCheckoutAvailability(owner, true);
      expect((await get(`/storefront/${slugB}`)).json().checkout.publicKey).toBe('public-key');
      await accounts.setCheckoutAvailability(owner, false);
      expect((await get(`/storefront/${slugB}`)).json().checkout.publicKey).toBeNull();
    } finally {
      await prisma.merchantPaymentAccount.delete({ where: { id: fixture.id } });
    }
  });

  it('never serves a product of another tenant or an unpublished one', async () => {
    expect((await get(`/storefront/${slugA}/products/b-visible`)).statusCode).toBe(404);
    expect((await get(`/storefront/${slugB}/products/a-visible`)).statusCode).toBe(404);
    expect((await get(`/storefront/${slugA}/products/a-hidden`)).statusCode).toBe(404);
    const detail = await get(`/storefront/${slugB}/products/b-visible`);
    expect(detail.statusCode).toBe(200);
    expect(detail.json().related).toEqual([]);
  });

  it('hides draft stores unless the preview token belongs to that tenant', async () => {
    expect((await get(`/storefront/${slugDraft}`)).statusCode).toBe(404);
    expect((await get(`/storefront/${slugDraft}/products`)).statusCode).toBe(404);

    const secret = process.env.JWT_ACCESS_SECRET as string;
    const own = createPreviewToken(secret, draftTenantId).token;
    const foreign = createPreviewToken(secret, tenantAId).token;

    const preview = await get(`/storefront/${slugDraft}`, { 'x-store-preview': own });
    expect(preview.statusCode).toBe(200);
    expect(preview.json().isPreview).toBe(true);
    expect(preview.headers['cache-control']).toBe('private, no-store');

    const wrong = await get(`/storefront/${slugDraft}`, { 'x-store-preview': foreign });
    expect(wrong.statusCode).toBe(404);
  });

  it('keeps store management behind authentication', async () => {
    expect((await get('/store')).statusCode).toBe(401);
  });

  it('shows available products in bulk only for the calling tenant', async () => {
    const view = await app.get(StorefrontService).showAvailableProducts(tenantBId);
    expect(view.publishedProducts).toBe(2);
    expect((await get(`/storefront/${slugB}/products/b-hidden`)).statusCode).toBe(200);
    expect((await get(`/storefront/${slugA}/products/a-hidden`)).statusCode).toBe(404);
  });

  it('deletes a product only inside the calling tenant', async () => {
    const catalog = app.get(CatalogService);
    const target = await prisma.product.findFirstOrThrow({
      where: { tenantId: tenantAId, handle: 'a-hidden' },
    });
    await expect(catalog.remove(tenantBId, target.id)).rejects.toThrow(NotFoundException);
    await expect(catalog.remove(tenantAId, target.id)).resolves.toEqual({ deleted: true });
    expect(await prisma.product.count({ where: { id: target.id } })).toBe(0);
  });

  it('filters the complete catalog, scopes facets and sorts by displayed variant prices', async () => {
    await prisma.product.createMany({ data: Array.from({ length: 52 }, (_, index) => ({
      tenantId: tenantAId, handle: `facet-${index}`, name: `Camisa ${index}`, basePriceCents: 9000 + index,
      status: 'ACTIVE' as const, brand: 'Marca A', categories: ['Moda > Mujer > Camisas'],
      details: { attributes: [{ name: 'Material', value: 'Algodón' }], benefits: ['Frescura'] },
    })) });
    const facetProducts = await prisma.product.findMany({ where: { tenantId: tenantAId, handle: { startsWith: 'facet-' } }, select: { id: true } });
    await prisma.productChannelListing.createMany({ data: facetProducts.flatMap(({ id }) =>
      (['STORE', 'WHATSAPP', 'INSTAGRAM'] as const).map((channel) => ({ productId: id, channel, isPublished: true, publishedAt: new Date() }))) });
    await prisma.product.updateMany({ where: { tenantId: tenantBId }, data: { brand: 'Solo otro negocio' } });
    const withVariants = await prisma.product.create({ data: {
      tenantId: tenantAId, handle: 'facet-variants', name: 'Camisa con opciones', basePriceCents: 99999,
      status: 'ACTIVE', brand: 'Marca A', categories: ['Moda > Mujer > Camisas'],
      channelListings: { create: [
        { channel: 'STORE', isPublished: true, publishedAt: new Date() },
        { channel: 'WHATSAPP', isPublished: true },
        { channel: 'INSTAGRAM', isPublished: true },
      ] },
      variants: { create: [
        { option1Name: 'Talla', option1Value: 'M', option2Name: 'Color', option2Value: 'Rojo', priceCents: 1500 },
        { option1Name: 'Talla', option1Value: 'L', option2Name: 'Color', option2Value: 'Azul', priceCents: 2000 },
      ] },
    } });
    const prefix = `/storefront/${slugA}/products`;
    const page = (await get(prefix + '?category=Moda&page=2')).json();
    expect(page.total).toBe(53);
    expect(page.items).toHaveLength(24);
    expect(page.facets.categories).toEqual(expect.arrayContaining([{ value: 'Moda', count: 53 }]));
    expect(page.facets.groups.find((group: { key: string }) => group.key === 'brand').values)
      .toEqual([{ value: 'Marca A', count: 53 }]);
    const ascending = (await get(prefix + '?category=Moda&sort=price-asc&maxPriceCents=1600')).json();
    expect(ascending.total).toBe(1);
    expect(ascending.items[0]).toMatchObject({ handle: withVariants.handle, priceCents: 1500 });
    const filters = (color: string) => encodeURIComponent(JSON.stringify([
      { key: 'variant:Talla', values: ['M'] }, { key: 'variant:Color', values: [color] },
    ]));
    expect((await get(prefix + '?filters=' + filters('Rojo'))).json().total).toBe(1);
    expect((await get(prefix + '?filters=' + filters('Azul'))).json().total).toBe(0);
    const specification = encodeURIComponent(JSON.stringify([{ key: 'attribute:Material', values: ['Algodón'] }]));
    expect((await get(prefix + '?filters=' + specification + '&q=Camisa')).json().total).toBe(52);
    expect((await get(`/storefront/${slugB}/products?filters=${specification}`)).json().total).toBe(0);
    expect((await get(prefix + '?filters=' + encodeURIComponent('[{"key":"tenantId","values":["x"]}]'))).statusCode).toBe(400);
  });
});
