import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { randomBytes, randomUUID } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { CatalogService } from '../src/catalog/catalog.service';
import { CheckoutService } from '../src/checkout/checkout.service';
import { ConsoleAssistantController } from '../src/console-assistant/console-assistant.controller';
import { ConsoleAssistantService } from '../src/console-assistant/console-assistant.service';
import {
  AttributionSource,
  MarketingService,
} from '../src/marketing/marketing.service';
import { MarketingController } from '../src/marketing/marketing.controller';
import { MarketingProductsController } from '../src/marketing/marketing-products.controller';
import { MarketingFollowUpController } from '../src/marketing/marketing-follow-up.controller';
import { recordWhatsAppConsent } from '../src/marketing/whatsapp-consent';
import { MarketingAutomationService } from '../src/marketing/marketing-automation.service';
import {
  attributeCheckout,
  referenceHash,
} from '../src/marketing/marketing-attribution';
import { OrdersService } from '../src/orders/orders.service';
import { PrismaService } from '../src/prisma/prisma.service';

/** Services are catalog items without stock or shipping; the preferred date is never a booking. */
describe('Services in the catalog and the web checkout (e2e)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let catalog: CatalogService;
  let checkout: CheckoutService;
  let orders: OrdersService;
  const run = randomBytes(3).toString('hex');
  const slugs = [`svc-${run}`, `svc-other-${run}`];
  let tenantId: string;
  let otherTenantId: string;
  let serviceId: string;
  let variantId: string;
  let goodId: string;

  const customer = {
    name: 'Ana Prueba',
    email: `ana-${run}@example.com`,
    phone: '987654321',
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    prisma = app.get(PrismaService);
    catalog = app.get(CatalogService);
    checkout = app.get(CheckoutService);
    orders = app.get(OrdersService);

    const tenants = await Promise.all(
      slugs.map((slug) =>
        prisma.tenant.create({
          data: {
            name: slug,
            slug,
            planTier: 'START',
            planTrial: false,
            planExpiresAt: new Date(Date.now() + 30 * 86_400_000),
            storefront: {
              create: {
                displayName: `Tienda ${slug}`,
                status: 'PUBLISHED',
                whatsappPhone: '51900000000',
                pickupEnabled: true,
                pickupAddress: 'Av. Larco 123, Miraflores',
              },
            },
            integrations: { create: { key: 'store' } },
          },
        }),
      ),
    );
    [tenantId, otherTenantId] = tenants.map((tenant) => tenant.id);

    const good = await catalog.create(tenantId, {
      handle: `polo-${run}`,
      name: 'Polo',
      basePriceCents: 5000,
      stockUnlimited: false,
      stockQty: 10,
      status: 'ACTIVE',
      channelListings: [
        { channel: 'STORE', isPublished: true },
        { channel: 'WHATSAPP', isPublished: true },
        { channel: 'INSTAGRAM', isPublished: true },
      ],
    });
    goodId = good.id;
  });

  afterAll(async () => {
    if (prisma) {
      await prisma.tenant.deleteMany({
        where: { id: { in: [tenantId, otherTenantId].filter(Boolean) } },
      });
    }
    await app?.close();
  });

  it('creates a service without stock even if stock is sent', async () => {
    const service = await catalog.create(tenantId, {
      handle: `limpieza-${run}`,
      name: 'Limpieza facial',
      basePriceCents: 8000,
      kind: 'SERVICE',
      durationMinutes: 60,
      serviceMode: 'onsite',
      stockUnlimited: false,
      stockQty: 3,
      status: 'ACTIVE',
      channelListings: [
        { channel: 'STORE', isPublished: true },
        { channel: 'WHATSAPP', isPublished: true },
        { channel: 'INSTAGRAM', isPublished: true },
      ],
      variants: [
        {
          option1Name: 'Duración',
          option1Value: '90 min',
          priceCents: 11000,
          stockQty: 2,
        },
      ],
    });
    serviceId = service.id;
    const stored = await prisma.product.findUniqueOrThrow({
      where: { id: serviceId },
      include: { variants: true },
    });
    expect(stored).toMatchObject({
      kind: 'SERVICE',
      stockUnlimited: true,
      stockQty: null,
      durationMinutes: 60,
    });
    expect(stored.variants.every((variant) => variant.stockQty === null)).toBe(
      true,
    );
    variantId = stored.variants[0].id;
  });

  it('keeps services out of sets and out of inventory', async () => {
    await expect(
      catalog.create(tenantId, {
        handle: `pack-${run}`,
        name: 'Pack',
        basePriceCents: 9000,
        components: [{ productId: serviceId, quantity: 1 }],
      }),
    ).rejects.toThrow(
      'Los servicios y productos digitales no pueden ser pieza de un set.',
    );
    await expect(
      catalog.update(tenantId, serviceId, {
        components: [{ productId: goodId, quantity: 1 }],
      }),
    ).rejects.toThrow('Un servicio no puede ser un set.');

    const rows = await catalog.inventory(tenantId);
    expect(JSON.stringify(rows)).not.toContain(serviceId);
    await expect(
      catalog.updateInventory(tenantId, {
        items: [{ productId: serviceId, stockQty: 5 }],
      }),
    ).rejects.toThrow('Los servicios y productos digitales no llevan stock.');
  });

  it('turning a product into a service drops its stock', async () => {
    const item = await catalog.create(tenantId, {
      handle: `asesoria-${run}`,
      name: 'Asesoría',
      basePriceCents: 4000,
      stockUnlimited: false,
      stockQty: 4,
    });
    await catalog.update(tenantId, item.id, {
      kind: 'SERVICE',
      serviceMode: 'online',
    });
    expect(
      await prisma.product.findUniqueOrThrow({ where: { id: item.id } }),
    ).toMatchObject({
      kind: 'SERVICE',
      stockUnlimited: true,
      stockQty: null,
      serviceMode: 'online',
    });
    await catalog.update(tenantId, item.id, { kind: 'PRODUCT' });
    expect(
      await prisma.product.findUniqueOrThrow({ where: { id: item.id } }),
    ).toMatchObject({
      kind: 'PRODUCT',
      durationMinutes: null,
      serviceMode: null,
    });
  });

  it('attributes a checkout once to a verified Marketing reference and counts only paid revenue', async () => {
    const marketing = app.get(MarketingService);
    const controller = app.get(MarketingController);
    const user = {
      tenantId,
      userId: 'owner',
      email: 'owner@example.test',
      membershipRole: 'OWNER',
    };
    const campaign = AttributionSource.Campaign;
    const automation = AttributionSource.Automation;
    const { id } = await prisma.marketingCampaign.create({
      data: { tenantId, name: 'Campaña' },
    });
    const flow = await prisma.marketingAutomationTrigger.create({
      data: { tenantId, name: 'Flujo', type: 'CART_CREATED' },
    });
    const issue = () => controller.issueReference(user, automation, flow.id, 1);
    await expect(
      controller.issueReference(user, campaign, id, 1),
    ).rejects.toThrow();
    await prisma.tenant.update({
      where: { id: tenantId },
      data: { planTier: 'GROW' },
    });
    try {
      expect(() =>
        controller.issueReference(
          { ...user, membershipRole: 'AGENT' },
          campaign,
          id,
          1,
        ),
      ).toThrow();
      await expect(issue()).rejects.toThrow();
      await expect(
        controller.issueReference(user, campaign, id, 2),
      ).rejects.toThrow();
      await expect(
        marketing.attribution(tenantId, campaign, flow.id),
      ).rejects.toThrow();
      await app
        .get(MarketingAutomationService)
        .publishTrigger(tenantId, flow.id, 1);
      const sender = await prisma.channel.create({
        data: {
          tenantId,
          type: 'WHATSAPP',
          externalId: '123',
          metadata: { phoneNumberId: '123', wabaId: '456' },
        },
      });
      const segment = await prisma.marketingAudience.create({
        data: { tenantId, name: 'Clientes', rules: {} },
      });
      await prisma.marketingCampaign.update({
        where: { id },
        data: {
          senderId: sender.id,
          audienceId: segment.id,
          templateId: '789',
          templateWabaId: '456',
        },
      });
      const direct = await controller.issueReference(user, campaign, id, 1, {
        variant: 'A',
      });
      await prisma.marketingCampaign.update({
        where: { id },
        data: {
          revision: 2,
          senderId: null,
          audienceId: null,
          templateId: null,
          templateWabaId: null,
        },
      });
      const foreignOrder = await prisma.order.create({
        data: { tenantId: otherTenantId },
      });
      await prisma.$transaction((tx) =>
        attributeCheckout(tx, foreignOrder, direct.token),
      );
      expect(
        await prisma.marketingOrderAttribution.findUnique({
          where: { orderId: foreignOrder.id },
        }),
      ).toBeNull();
      const version = await issue();
      const expired = await issue();
      await prisma.marketingReference.updateMany({
        where: { tenantId, tokenHash: referenceHash(expired.token) },
        data: {
          createdAt: new Date(Date.now() - 10 * 86400000),
          expiresAt: new Date(Date.now() - 86400000),
        },
      });
      const create = (
        marketingRef?: string,
        checkoutKey = randomUUID(),
        marketingContacts?: { token: string; observedAt: number }[],
      ) =>
        checkout.create(
          { tenantId, isPreview: false },
          {
            checkoutKey,
            marketingRef,
            marketingContacts,
            customer,
            acceptTerms: true,
            items: [{ handle: `limpieza-${run}`, variantId, quantity: 1 }],
          },
        );
      const key = randomUUID();
      const first = await create(direct.token, key);
      expect((await create(direct.token, key)).id).toBe(first.id);
      await expect(create(version.token, key)).rejects.toThrow();
      const earlier = Date.now() - 2 * 86400000;
      await prisma.marketingReference.updateMany({
        where: { tenantId, tokenHash: referenceHash(direct.token) },
        data: { createdAt: new Date(earlier - 1000) },
      });
      const second = await create(undefined, randomUUID(), [
        { token: direct.token, observedAt: earlier },
        { token: direct.token, observedAt: earlier },
        { token: version.token, observedAt: Date.now() },
      ]);
      await create(expired.token);
      await create(randomBytes(24).toString('base64url'));
      const report = () => marketing.attribution(tenantId, campaign, id);
      expect((await report()).items).toEqual([
        {
          revision: 1,
          currency: 'PEN',
          orders: 1,
          conversions: 0,
          grossCents: 0,
          refundedCents: 0,
          netCents: 0,
        },
      ]);
      await orders.updateStatus(tenantId, first.id, { status: 'PAID' });
      await orders.updateStatus(tenantId, second.id, { status: 'PAID' });
      const paid = [
        {
          revision: 1,
          currency: 'PEN',
          orders: 1,
          conversions: 1,
          grossCents: 11000,
          refundedCents: 0,
          netCents: 11000,
        },
      ];
      expect((await report()).items).toEqual(paid);
      const firstTouch = await marketing.attribution(
        tenantId,
        campaign,
        id,
        'FIRST_TOUCH',
        7,
      );
      expect(firstTouch.items).toEqual([
        { ...paid[0], assistedConversions: 0 },
      ]);
      const assisted = await marketing.attribution(
        tenantId,
        campaign,
        id,
        'LAST_TOUCH',
        7,
      );
      expect(assisted.items).toEqual([
        {
          ...paid[0],
          orders: 0,
          conversions: 0,
          grossCents: 0,
          netCents: 0,
          assistedConversions: 1,
        },
      ]);
      expect(
        (await marketing.attribution(tenantId, campaign, id, 'FIRST_TOUCH', 1))
          .items,
      ).toEqual([]);
      expect(
        (
          await marketing.attribution(
            tenantId,
            automation,
            flow.id,
            'LAST_TOUCH',
            7,
          )
        ).items,
      ).toEqual([{ ...paid[0], assistedConversions: 0 }]);
      expect(
        (await marketing.attribution(tenantId, automation, flow.id)).items,
      ).toEqual(paid);
      const providerId = 'ORD01J00000000000000000000000';
      await prisma.payment.create({
        data: {
          tenantId,
          orderId: second.id,
          flow: 'COMMERCE_CHECKOUT',
          status: 'SUCCEEDED',
          externalId: providerId,
          idempotencyKey: randomUUID(),
          amountCents: 11000,
        },
      });
      const refund = {
        id: providerId,
        external_reference: second.id,
        total_amount: '110.00',
        currency: 'PEN',
        status: 'refunded',
      };
      const partial = {
        ...refund,
        status: 'processed',
        status_detail: 'partially_refunded',
        total_refunded_amount: '12.35',
      };
      await Promise.all([
        checkout.applyProviderOrder(tenantId, partial),
        checkout.applyProviderOrder(tenantId, partial),
      ]);
      const adjustments = () =>
        prisma.paymentEvent.findMany({
          where: { orderId: second.id, status: 'partially_refunded' },
          select: { refundedCents: true },
          orderBy: { refundedCents: 'asc' },
        });
      expect(await adjustments()).toEqual([{ refundedCents: 1235 }]);
      const confirmed = {
        id: 'refund-1',
        amount: '12.35',
        status: 'processed',
      };
      await checkout.applyProviderOrder(tenantId, {
        ...partial,
        status_detail: 'refunded',
        total_refunded_amount: undefined,
        transactions: {
          refunds: [
            confirmed,
            confirmed,
            { id: 'refund-2', amount: '17.65', status: 'processed' },
            { id: 'refund-3', amount: '5.00', status: 'pending' },
          ],
        },
      });
      await checkout.applyProviderOrder(tenantId, partial);
      await checkout.applyProviderOrder(otherTenantId, {
        ...partial,
        total_refunded_amount: '40.00',
      });
      for (const amount of ['110.01', '30.123', '-1', 'not-a-number']) {
        await checkout.applyProviderOrder(tenantId, {
          ...partial,
          total_refunded_amount: amount,
        });
      }
      expect(await adjustments()).toEqual([
        { refundedCents: 1235 },
        { refundedCents: 3000 },
      ]);
      const adjusted = { ...paid[0], refundedCents: 3000, netCents: 8000 };
      expect(
        (await marketing.attribution(tenantId, automation, flow.id)).items,
      ).toEqual([adjusted]);
      expect(
        (await marketing.attribution(tenantId, campaign, id, 'FIRST_TOUCH'))
          .items,
      ).toEqual([{ ...adjusted, assistedConversions: 0 }]);
      expect(
        (
          await marketing.attribution(
            tenantId,
            automation,
            flow.id,
            'LAST_TOUCH',
          )
        ).items,
      ).toEqual([{ ...adjusted, assistedConversions: 0 }]);
      expect(
        (await marketing.attribution(tenantId, campaign, id, 'LAST_TOUCH'))
          .items,
      ).toEqual(assisted.items);
      expect(
        (await marketing.dashboard(tenantId, 'FIRST_TOUCH', 7, 30, 'variant'))
          .totals,
      ).toMatchObject([
        { grossCents: 11000, refundedCents: 3000, netCents: 8000 },
      ]);
      expect(
        (await marketing.dashboard(tenantId, 'DIRECT')).totals,
      ).toMatchObject([
        { grossCents: 22000, refundedCents: 3000, netCents: 19000 },
      ]);
      await checkout.applyProviderOrder(tenantId, refund);
      await checkout.applyProviderOrder(tenantId, refund);
      await checkout.applyProviderOrder(tenantId, partial);
      expect(
        await prisma.paymentEvent.count({
          where: { orderId: second.id, status: 'refunded' },
        }),
      ).toBe(1);
      const reversed = { ...paid[0], refundedCents: 11000, netCents: 0 };
      expect(
        (await marketing.attribution(tenantId, automation, flow.id)).items,
      ).toEqual([reversed]);
      expect(
        (await marketing.attribution(tenantId, campaign, id, 'FIRST_TOUCH', 7))
          .items,
      ).toEqual([{ ...reversed, assistedConversions: 0 }]);
      expect(
        (
          await marketing.attribution(
            tenantId,
            automation,
            flow.id,
            'LAST_TOUCH',
            7,
          )
        ).items,
      ).toEqual([{ ...reversed, assistedConversions: 0 }]);
      expect(
        (await marketing.attribution(tenantId, campaign, id, 'LAST_TOUCH', 7))
          .items,
      ).toEqual(assisted.items);
      expect(
        await prisma.marketingOrderAttribution.count({ where: { tenantId } }),
      ).toBe(2);
      await orders.updateStatus(tenantId, first.id, { status: 'CANCELLED' });
      expect((await report()).items).toEqual([]);
      const dashboard = await controller.dashboard(user, {
        model: 'LAST_TOUCH',
        days: 7,
      });
      expect(dashboard.totals).toMatchObject([
        {
          currency: 'PEN',
          orders: 1,
          conversions: 1,
          assistedConversions: 1,
          grossCents: 11000,
          refundedCents: 11000,
          netCents: 0,
        },
      ]);
      expect(dashboard.items).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            campaignId: id,
            name: 'Campaña',
            orders: 0,
            assistedConversions: 1,
            refundedCents: 0,
          }),
          expect.objectContaining({
            triggerId: flow.id,
            name: 'Flujo',
            orders: 1,
            refundedCents: 11000,
          }),
        ]),
      );
      const daily = await marketing.dashboard(
        tenantId,
        'FIRST_TOUCH',
        1,
        30,
        'day',
      );
      expect(daily.items).toMatchObject([
        {
          conversions: 1,
          assistedConversions: 0,
        },
      ]);
      expect(daily.items[0].day).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const [dimension, key] of [
        ['channel', 'WHATSAPP'],
        ['account', '456'],
        ['template', '456/789'],
        ['segment', segment.id],
        ['variant', 'A'],
      ] as const) {
        const result = await marketing.dashboard(
          tenantId,
          'FIRST_TOUCH',
          7,
          30,
          dimension,
        );
        expect(result.items).toEqual(
          expect.arrayContaining([
            expect.objectContaining({
              dimensionKey: key,
              orders: 1,
              refundedCents: 11000,
            }),
            expect.objectContaining({
              dimensionKey: null,
              orders: 0,
              assistedConversions: 1,
            }),
          ]),
        );
        expect(result.totals).toMatchObject([
          { orders: 1, refundedCents: 11000, netCents: 0 },
        ]);
      }
      expect((await marketing.dashboard(tenantId)).totals).toMatchObject([
        { netCents: 0, orders: 1 },
      ]);
      const comparison = await controller.comparison(user, { days: 7 });
      expect(comparison.current).toEqual([]);
      expect(comparison.previous).toEqual([]);
      const day = 86400000;
      expect(comparison.until.getTime() - comparison.since.getTime()).toBe(
        7 * day,
      );
      expect(
        comparison.since.getTime() - comparison.previousSince.getTime(),
      ).toBe(7 * day);
      await prisma.order.update({
        where: { id: second.id },
        data: { createdAt: comparison.since },
      });
      const updated = await controller.comparison(user, { days: 7 });
      expect(updated.current).toMatchObject([
        { orders: 1, refundedCents: 11000, netCents: 0 },
      ]);
      expect(updated.previous).toEqual([]);
      expect(() =>
        controller.comparison({ ...user, membershipRole: 'AGENT' }, {}),
      ).toThrow();
      expect(() =>
        controller.dashboard({ ...user, membershipRole: 'AGENT' }, {}),
      ).toThrow();
    } finally {
      await prisma.tenant.update({
        where: { id: tenantId },
        data: { planTier: 'START' },
      });
    }
  });

  it('checks out a services-only cart without delivery and keeps the preferred date', async () => {
    const order = await checkout.create(
      { tenantId, isPreview: false },
      {
        checkoutKey: randomUUID(),
        items: [{ handle: `limpieza-${run}`, variantId, quantity: 1 }],
        customer,
        serviceNote: '  Sábado por la mañana  ',
        acceptTerms: true,
      },
    );
    expect(order.delivery).toBeNull();
    expect(order.serviceNote).toBe('Sábado por la mañana');
    expect(order).toMatchObject({ shippingCents: 0, totalCents: 11000 });

    await orders.updateStatus(tenantId, order.id, { status: 'PAID' });
    await expect(
      orders.updateStatus(tenantId, order.id, {
        status: 'SHIPPED',
        trackingCode: 'X1',
      }),
    ).rejects.toThrow(
      'Este pedido no tiene nada que enviar: márcalo como entregado o realizado.',
    );
    const done = await orders.updateStatus(tenantId, order.id, {
      status: 'COMPLETED',
    });
    expect(done.status).toBe('COMPLETED');
  });

  it('requires delivery when the cart also has products, and drops the note without services', async () => {
    await expect(
      checkout.create(
        { tenantId, isPreview: false },
        {
          checkoutKey: randomUUID(),
          items: [
            { handle: `limpieza-${run}`, variantId, quantity: 1 },
            { handle: `polo-${run}`, quantity: 1 },
          ],
          customer,
          acceptTerms: true,
        },
      ),
    ).rejects.toThrow(new BadRequestException('Elige una forma de entrega.'));

    const order = await checkout.create(
      { tenantId, isPreview: false },
      {
        checkoutKey: randomUUID(),
        items: [{ handle: `polo-${run}`, quantity: 1 }],
        customer,
        delivery: { mode: 'PICKUP' },
        serviceNote: 'Mañana',
        acceptTerms: true,
      },
    );
    expect(order.delivery).toMatchObject({ mode: 'PICKUP' });
    expect(order.serviceNote).toBeNull();
  });

  it('sells a digital product without delivery and reveals its access only once paid', async () => {
    const ebook = await catalog.create(tenantId, {
      handle: `ebook-${run}`,
      name: 'Guía de skincare',
      basePriceCents: 2500,
      kind: 'DIGITAL',
      digitalAccessUrl: 'https://example.com/descarga/guia',
      digitalInstructions: 'Descarga el PDF.',
      stockUnlimited: false,
      stockQty: 3,
      status: 'ACTIVE',
      channelListings: [
        { channel: 'STORE', isPublished: true },
        { channel: 'WHATSAPP', isPublished: true },
        { channel: 'INSTAGRAM', isPublished: true },
      ],
    });
    expect(
      await prisma.product.findUniqueOrThrow({ where: { id: ebook.id } }),
    ).toMatchObject({ kind: 'DIGITAL', stockUnlimited: true, stockQty: null });

    const order = await checkout.create(
      { tenantId, isPreview: false },
      {
        checkoutKey: randomUUID(),
        items: [{ handle: `ebook-${run}`, quantity: 1 }],
        customer,
        acceptTerms: true,
      },
    );
    expect(order).toMatchObject({
      delivery: null,
      shippingCents: 0,
      digitalAccess: [],
    });
    expect(JSON.stringify(order)).not.toContain('example.com/descarga');

    await orders.updateStatus(tenantId, order.id, { status: 'PAID' });
    const paid = await checkout.get(
      { tenantId, isPreview: false },
      order.id,
      order.token,
    );
    expect(paid.digitalAccess).toEqual([
      {
        title: 'Guía de skincare',
        url: 'https://example.com/descarga/guia',
        instructions: 'Descarga el PDF.',
      },
    ]);
    await catalog.update(tenantId, ebook.id, {
      digitalAccessUrl: 'https://example.com/version-2',
    });
    await catalog.remove(tenantId, ebook.id);
    const preserved = await checkout.get(
      { tenantId, isPreview: false },
      order.id,
      order.token,
    );
    expect(preserved.digitalAccess).toEqual(paid.digitalAccess);
    expect(preserved.kinds).toContain('DIGITAL');
    await expect(
      orders.updateStatus(tenantId, order.id, {
        status: 'SHIPPED',
        trackingCode: 'X2',
      }),
    ).rejects.toThrow('Este pedido no tiene nada que enviar');
  });

  it('recommends only available published products from paid purchases in the current tenant', async () => {
    const products = app.get(MarketingProductsController);
    const user = {
      tenantId,
      userId: 'owner',
      email: 'owner@example.test',
      membershipRole: 'OWNER',
    };
    const seed = { handle: `polo-${run}` };
    await expect(products.recommend(user, seed)).rejects.toThrow('Tu plan');
    await prisma.tenant.update({
      where: { id: tenantId },
      data: { planTier: 'GROW' },
    });
    try {
      await expect(
        products.search({ ...user, membershipRole: 'AGENT' }, { q: 'Polo' }),
      ).rejects.toThrow();
      const create = (owner: string, handle: string, published: boolean) =>
        catalog.create(owner, {
          handle,
          name: 'Bolso de prueba',
          basePriceCents: 2500,
          stockUnlimited: false,
          stockQty: 4,
          status: 'ACTIVE',
          channelListings: [{ channel: 'STORE', isPublished: published }],
        });
      const bag = await create(tenantId, `bolso-${run}`, true);
      const hidden = await create(tenantId, `oculto-${run}`, false);
      const foreign = await create(otherTenantId, `ajeno-${run}`, true);
      const query = { q: 'Bolso' };
      expect(await products.search(user, query)).toEqual([
        expect.objectContaining({ handle: bag.handle, priceCents: 2500 }),
      ]);
      for (const { handle } of [hidden, foreign]) {
        await expect(products.recommend(user, { handle })).rejects.toThrow();
      }
      const order = await checkout.create(
        { tenantId, isPreview: false },
        {
          checkoutKey: randomUUID(),
          customer,
          acceptTerms: true,
          delivery: { mode: 'PICKUP' },
          items: [
            { ...seed, quantity: 1 },
            { handle: bag.handle, quantity: 1 },
          ],
        },
      );
      expect((await products.recommend(user, seed)).items).toEqual([]);
      await orders.updateStatus(tenantId, order.id, { status: 'PAID' });
      await prisma.product.update({
        where: { id: bag.id },
        data: { basePriceCents: 2900 },
      });
      expect((await products.recommend(user, seed)).items).toMatchObject([
        {
          reason: 'bought-together',
          product: { handle: bag.handle, priceCents: 2900 },
        },
      ]);
      await prisma.product.update({
        where: { id: bag.id },
        data: { stockQty: 0 },
      });
      expect((await products.recommend(user, seed)).items).toEqual([]);
      expect(await products.search(user, query)).toEqual([]);
      await expect(
        products.recommend(user, { handle: bag.handle }),
      ).rejects.toThrow('Producto no disponible');
    } finally {
      await prisma.tenant.update({
        where: { id: tenantId },
        data: { planTier: 'START' },
      });
    }
  });

  it('reviews live follow-up cases under sender and consent controls without consuming events', async () => {
    const followUp = app.get(MarketingFollowUpController);
    const user = {
      tenantId,
      userId: 'owner',
      email: 'owner@example.test',
      membershipRole: 'OWNER',
    };
    const channel = await prisma.channel.create({
      data: {
        tenantId,
        type: 'WHATSAPP',
        healthStatus: 'CONNECTED',
        externalId: randomUUID(),
        marketingPaused: false,
      },
    });
    const review = () => followUp.review(user, channel.id);
    await expect(review()).rejects.toThrow();
    await prisma.tenant.update({
      where: { id: tenantId },
      data: { planTier: 'GROW', marketingPaused: false },
    });
    try {
      expect(() =>
        followUp.review({ ...user, membershipRole: 'AGENT' }, channel.id),
      ).toThrow();
      await expect(
        followUp.review({ ...user, tenantId: otherTenantId }, channel.id),
      ).rejects.toThrow();
      const inactiveAt = new Date(Date.now() - 100 * 86400000);
      const contact = async (suffix: number, lastInboundAt = new Date()) => {
        const threadId = `5199999990${suffix}`;
        const thread = await prisma.conversation.create({
          data: {
            tenantId,
            channelId: channel.id,
            externalThreadId: threadId,
            lastInboundAt,
          },
        });
        const consent = (text: string, receivedAt: number) =>
          recordWhatsAppConsent(prisma, {
            tenantId,
            threadId,
            conversationId: thread.id,
            messageId: randomUUID(),
            receivedAt,
            text,
          });
        await consent(
          'Acepto recibir promociones por WhatsApp',
          Date.now() - 1000,
        );
        return { id: thread.id, consent };
      };
      const lead = await contact(1);
      const buyer = await contact(2);
      const inactive = await contact(3, inactiveAt);
      const synthetic = await contact(4);
      const related = await catalog.create(tenantId, {
        handle: `accesorio-${run}`,
        name: 'Accesorio',
        basePriceCents: 1200,
        stockUnlimited: true,
        status: 'ACTIVE',
        channelListings: [{ channel: 'STORE', isPublished: true }],
      });
      await prisma.product.updateMany({
        where: { tenantId, id: { in: [goodId, related.id] } },
        data: { categories: ['Complementos'] },
      });
      await prisma.salesOpportunity.create({
        data: { tenantId, conversationId: synthetic.id, score: 95 },
      });
      await prisma.marketingAutomationEvent.create({
        data: {
          tenantId,
          eventId: randomUUID(),
          type: 'LEAD_SCORE_UPDATED',
          subjectKey: `conversation-${synthetic.id}`,
          occurredAt: new Date(),
          facts: { leadScore: 95 },
        },
      });
      const order = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SET LOCAL agopify.marketing_conversation_events = 'on'`;
        await tx.salesOpportunity.create({
          data: { tenantId, conversationId: lead.id, score: 85 },
        });
        await tx.order.create({
          data: {
            tenantId,
            conversationId: inactive.id,
            status: 'COMPLETED',
            createdAt: inactiveAt,
          },
        });
        await tx.$executeRaw`SET LOCAL agopify.marketing_order_events = 'on'`;
        return tx.order.create({
          data: {
            tenantId,
            conversationId: buyer.id,
            status: 'COMPLETED',
            items: {
              create: {
                title: 'Polo',
                productId: goodId,
                unitCents: 5000,
                totalCents: 5000,
              },
            },
          },
        });
      });
      const cart = await prisma.anonymousMarketingCart.create({
        data: {
          tenantId,
          sessionHash: randomUUID(),
          active: true,
          expiresAt: new Date(Date.now() + 3600000),
        },
      });
      await prisma.marketingAutomationEvent.create({
        data: {
          tenantId,
          eventId: randomUUID(),
          type: 'CART_ABANDONED',
          domainEvent: true,
          subjectKey: `anonymous-cart:${cart.id}`,
          occurredAt: new Date(),
        },
      });
      const pending = () =>
        prisma.marketingAutomationEvent.count({
          where: { tenantId, domainPendingAt: { not: null } },
        });
      const before = await pending();
      const result = await review();
      expect(result.dispatch.decision).toBe('DENY');
      expect(result.carts).toBe(1);
      expect(result.product).toMatchObject({
        orderId: order.id,
        name: 'Accesorio',
        priceCents: 1200,
      });
      expect(result.items).toHaveLength(3);
      expect(result.items).toEqual(
        expect.arrayContaining([
          { kind: 'LEAD', conversationId: lead.id, score: 85 },
          {
            kind: 'POST_SALE',
            conversationId: buyer.id,
            orderId: order.id,
            code: order.code,
          },
          {
            kind: 'REACTIVATION',
            conversationId: inactive.id,
            lastPurchase: inactiveAt,
          },
        ]),
      );
      expect(JSON.stringify(result)).not.toContain('519999999');
      expect(await pending()).toBe(before);
      await lead.consent('baja', Date.now());
      await prisma.anonymousMarketingCart.update({
        where: { id: cart.id },
        data: { active: false },
      });
      await prisma.order.update({
        where: { id: order.id },
        data: { status: 'CANCELLED' },
      });
      const updated = await review();
      expect(updated.carts).toBe(0);
      expect(updated.items.map((item) => item.kind)).toEqual(['REACTIVATION']);
      await prisma.channel.update({
        where: { id: channel.id },
        data: { marketingPaused: true },
      });
      expect(await review()).toMatchObject({
        blocked: true,
        items: [],
        carts: 0,
        product: null,
      });
    } finally {
      await prisma.tenant.update({
        where: { id: tenantId },
        data: { planTier: 'START', marketingPaused: true },
      });
    }
  });

  it('runs only authorized marketing queries in the merchant assistant', async () => {
    const controller = app.get(ConsoleAssistantController);
    const assistant = app.get(ConsoleAssistantService);
    const fallback = jest.spyOn(assistant, 'reply').mockResolvedValue({
      text: 'Orientación general',
      status: '',
      bullets: [],
      actions: [],
    });
    const user = {
      tenantId,
      userId: 'owner',
      email: 'owner@example.test',
      membershipRole: 'OWNER',
    };
    const query = (prompt: string) => ({
      currentModule: 'marketing' as const,
      prompt,
    });
    try {
      expect(
        (await controller.reply(user, query('Resumen de marketing'))).actions,
      ).toEqual([]);
      await prisma.tenant.updateMany({
        where: { id: { in: [tenantId, otherTenantId] } },
        data: { planTier: 'GROW' },
      });
      await prisma.marketingCampaign.createMany({
        data: [
          { tenantId, name: 'Borrador del comercio' },
          { tenantId: otherTenantId, name: 'Borrador de otro comercio' },
        ],
      });
      const dto = query('¿Borradores de campaña?');
      const denied = await controller.reply(
        { ...user, membershipRole: 'AGENT' },
        dto,
      );
      expect(denied.actions).toEqual([]);
      const allowed = await controller.reply(user, dto);
      expect(allowed.bullets).toContain('Borrador del comercio');
      expect(allowed.bullets).not.toContain('Borrador de otro comercio');
      const results = await controller.reply(
        user,
        query('Resultados de marketing'),
      );
      expect(results.text).toContain('atribución directa');
      const unsupported = query('Borradores de campaña. Activa una campaña.');
      const guidance = await controller.reply(user, unsupported);
      expect(guidance.text).toContain('Elige una consulta de Marketing');
      expect(guidance.bullets).not.toContain('Borrador del comercio');
      const overview = jest.spyOn(app.get(MarketingService), 'overview');
      const config = jest
        .spyOn(app.get(ConfigService), 'get')
        .mockReturnValueOnce('false');
      try {
        const disabled = await controller.reply(user, dto);
        expect(disabled.text).toContain('está desactivada');
        expect(disabled.actions).toEqual([]);
        expect(overview).not.toHaveBeenCalled();
      } finally {
        config.mockRestore();
        overview.mockRestore();
      }
      expect(fallback).not.toHaveBeenCalled();
      await controller.reply(user, { prompt: 'Orienta mi negocio' });
      expect(fallback).toHaveBeenCalledWith(user.userId, tenantId, {
        prompt: 'Orienta mi negocio',
      });
    } finally {
      fallback.mockRestore();
      await prisma.tenant.updateMany({
        where: { id: { in: [tenantId, otherTenantId] } },
        data: { planTier: 'START' },
      });
    }
  });

  it('never sells another tenant service', async () => {
    await expect(
      checkout.create(
        { tenantId: otherTenantId, isPreview: false },
        {
          checkoutKey: randomUUID(),
          items: [{ handle: `limpieza-${run}`, quantity: 1 }],
          customer,
          acceptTerms: true,
        },
      ),
    ).rejects.toThrow('Un producto de tu carrito ya no está disponible.');
  });
});
