import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import {
  FastifyAdapter,
  NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test } from '@nestjs/testing';
import { randomBytes } from 'node:crypto';
import { AppModule } from '../src/app.module';
import { BillingService } from '../src/billing/billing.service';
import { currentPeriodStart } from '../src/billing/plan-catalog';
import { CouponsService } from '../src/coupons/coupons.service';
import { PlanLimitsService } from '../src/billing/plan-limits.service';
import { addPlanMonths } from '../src/billing/plan-period';
import type { AuthUserPayload } from '../src/common/types/auth-user';
import { PrismaService } from '../src/prisma/prisma.service';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Flow A: paid plans and chat packs are only granted by a confirmed payment of the same
 * tenant, exactly once. Runs without platform Mercado Pago credentials, so checkouts use the
 * simulator.
 */
describe('Plan billing (e2e)', () => {
  let app: NestFastifyApplication;
  let prisma: PrismaService;
  let billing: BillingService;
  let limits: PlanLimitsService;
  const run = randomBytes(3).toString('hex');
  const tenantIds: string[] = [];
  let owner: AuthUserPayload;
  let agent: AuthUserPayload;
  let otherOwner: AuthUserPayload;

  const user = (tenantId: string, membershipRole: string): AuthUserPayload => ({
    userId: `user-${run}`,
    email: `billing-${run}@example.test`,
    tenantId,
    membershipRole,
  });

  beforeAll(async () => {
    delete process.env.PLATFORM_MERCADOPAGO_ACCESS_TOKEN;
    delete process.env.PLATFORM_MERCADOPAGO_PUBLIC_KEY;
    delete process.env.PLATFORM_MERCADOPAGO_WEBHOOK_SECRET;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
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
    billing = app.get(BillingService);
    limits = app.get(PlanLimitsService);

    const a = await prisma.tenant.create({ data: { name: 'Plan A', slug: `plan-a-${run}` } });
    const b = await prisma.tenant.create({ data: { name: 'Plan B', slug: `plan-b-${run}` } });
    tenantIds.push(a.id, b.id);
    owner = user(a.id, 'OWNER');
    agent = user(a.id, 'AGENT');
    otherOwner = user(b.id, 'OWNER');
  });

  afterAll(async () => {
    if (prisma && tenantIds.length) {
      await prisma.tenant.deleteMany({ where: { id: { in: tenantIds } } });
    }
    await app?.close();
  });

  it('starts every business on a 7-day Inicia trial with Inicia limits', async () => {
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: owner.tenantId } });
    expect(tenant).toMatchObject({ planTier: 'START', planTrial: true });
    const expected = Date.now() + 7 * DAY_MS;
    expect(Math.abs((tenant.planExpiresAt?.getTime() ?? 0) - expected)).toBeLessThan(60_000);

    const usage = await limits.getUsage(owner.tenantId);
    expect(usage).toMatchObject({
      planStatus: 'TRIAL',
      conversationQuota: 50,
      aiReplyQuota: 750,
      productQuota: 25,
      seatQuota: 1,
    });
  });

  it('never switches to a paid plan or adds chats without a payment', async () => {
    await expect(billing.createCheckout(owner, { planTier: 'ENTERPRISE' })).rejects.toThrow(BadRequestException);
    await expect(billing.createCheckout(owner, { planTier: 'GROW', months: 2 })).rejects.toThrow(BadRequestException);
    await expect(billing.createCheckout(agent, { planTier: 'GROW' })).rejects.toThrow(ForbiddenException);
    await expect(billing.createCheckout(owner, { chatPackSize: 100 })).rejects.toThrow(BadRequestException);
    const tenant = await prisma.tenant.findUniqueOrThrow({ where: { id: owner.tenantId } });
    expect(tenant.planTrial).toBe(true);
  });

  it('isolates billing history by tenant and flow, paginates and omits private provider data', async () => {
    const tenant = await prisma.tenant.create({ data: { name: 'History', slug: `history-${run}` } });
    tenantIds.push(tenant.id);
    const historyOwner = user(tenant.id, 'OWNER');
    const createdAt = new Date('2026-01-01T00:00:00Z');
    await prisma.payment.createMany({ data: Array.from({ length: 26 }, (_, i) => ({
      tenantId: tenant.id, flow: 'BILLING_SUBSCRIPTION' as const,
      amountCents: 15990, currency: 'PEN', status: i === 0 ? 'FAILED' as const : 'SUCCEEDED' as const,
      planTier: 'GROW' as const, planMonths: 3, provider: 'mock',
      idempotencyKey: `history-${run}-${i}`, createdAt,
      rawPayload: { private: 'must not be returned' }, externalId: `provider-${i}`,
    })) });
    await prisma.payment.create({ data: {
      tenantId: tenant.id, flow: 'COMMERCE_CHECKOUT', amountCents: 100,
      idempotencyKey: `history-order-${run}`,
    } });
    const first = await billing.getHistory(historyOwner, { page: 1 });
    const second = await billing.getHistory(historyOwner, { page: 2 });
    expect(first.total).toBe(26);
    expect(first.items).toHaveLength(25);
    expect(second.items).toHaveLength(1);
    expect(new Set([...first.items, ...second.items].map(item => item.id)).size).toBe(26);
    expect(first.items[0]).toMatchObject({ amountCents: 15990, simulated: true });
    for (const item of first.items) {
      expect(item).not.toHaveProperty('rawPayload');
      expect(item).not.toHaveProperty('externalId');
      expect(item).not.toHaveProperty('idempotencyKey');
    }
    const failed = await billing.getHistory(historyOwner, { page: 1, status: 'FAILED' });
    expect(failed.total).toBe(1);
    expect(failed.items[0].status).toBe('FAILED');
    const other = await billing.getHistory(otherOwner, { page: 1 });
    expect(other.items.some(item => first.items.some(own => item.id === own.id))).toBe(false);
    await expect(billing.getHistory(user(tenant.id, 'AGENT'), { page: 1 })).rejects.toThrow(ForbiddenException);
  });

  it.each(['START', 'GROW'] as const)('shows an unpaid %s trial as Inicia and preserves its remaining days on payment', async (planTier) => {
    const planExpiresAt = new Date(Date.now() + 3 * DAY_MS);
    const tenant = await prisma.tenant.create({
      data: { name: 'Trial continuity', slug: `trial-${planTier.toLowerCase()}-${run}`, planTier, planTrial: true, planExpiresAt },
    });
    tenantIds.push(tenant.id);
    const trialOwner = user(tenant.id, 'OWNER');
    const overview = await billing.getOverview(tenant.id);
    expect(overview).toMatchObject({
      currentPlan: { id: 'START', name: 'Inicia' }, planStatus: 'TRIAL', currentPeriodEnd: planExpiresAt,
      usage: { planTier: 'START', conversationQuota: 50, productQuota: 25, seatQuota: 1, integrations: ['instagram'] },
    });
    const checkout = await billing.createCheckout(trialOwner, { planTier: 'START' });
    expect(checkout.amountCents).toBe(2_900);
    await billing.simulatePayment(trialOwner, checkout.paymentId);
    const paid = await prisma.tenant.findUniqueOrThrow({ where: { id: tenant.id } });
    expect(paid).toMatchObject({ planTier: 'START', planTrial: false });
    expect(paid.planExpiresAt).toEqual(addPlanMonths(planExpiresAt, 1));
    await billing.simulatePayment(trialOwner, checkout.paymentId);
    expect((await prisma.tenant.findUniqueOrThrow({ where: { id: tenant.id } })).planExpiresAt).toEqual(paid.planExpiresAt);
  });

  it('activates the plan once, only for the paying tenant', async () => {
    const checkout = await billing.createCheckout(owner, { planTier: 'GROW' });
    expect(checkout).toMatchObject({
      simulated: true,
      publicKey: null,
      amountCents: 7_900,
      currency: 'PEN',
      payerEmail: owner.email,
    });
    await expect(
      billing.pay(owner, checkout.paymentId, { method: 'yape', cardToken: 'token-de-prueba', phone: '111111111' }),
    ).rejects.toThrow(BadRequestException);
    await expect(billing.paymentStatus(otherOwner, checkout.paymentId)).rejects.toThrow(NotFoundException);
    await expect(billing.paymentStatus(owner, checkout.paymentId)).resolves.toEqual({ status: 'pending' });
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: checkout.paymentId } });
    expect(payment).toMatchObject({
      flow: 'BILLING_SUBSCRIPTION',
      planTier: 'GROW',
      planMonths: 1,
      amountCents: 7_900,
      status: 'PENDING',
    });
    expect((await billing.createCheckout(owner, { planTier: 'GROW' })).paymentId).toBe(checkout.paymentId);

    await expect(billing.simulatePayment(otherOwner, checkout.paymentId)).rejects.toThrow(
      NotFoundException,
    );

    const trial = await prisma.tenant.findUniqueOrThrow({ where: { id: owner.tenantId } });
    await expect(billing.simulatePayment(owner, checkout.paymentId)).resolves.toEqual({ status: 'active' });
    const first = await prisma.tenant.findUniqueOrThrow({ where: { id: owner.tenantId } });
    expect(first).toMatchObject({ planTier: 'GROW', planTrial: false });
    // Upgrading from the Inicia trial to Crece starts the paid period immediately.
    expect(first.planExpiresAt?.getTime()).toBeGreaterThan(trial.planExpiresAt?.getTime() ?? 0);
    expect(Math.abs((first.planExpiresAt?.getTime() ?? 0) - addPlanMonths(new Date(), 1).getTime())).toBeLessThan(60_000);
    expect(await limits.getUsage(owner.tenantId)).toMatchObject({
      planStatus: 'ACTIVE',
      conversationQuota: 400,
      aiReplyQuota: 6_000,
      productQuota: 100,
      couponQuota: 5,
      seatQuota: 2,
    });

    await expect(billing.simulatePayment(owner, checkout.paymentId)).resolves.toEqual({ status: 'active' });
    await expect(billing.paymentStatus(owner, checkout.paymentId)).resolves.toEqual({ status: 'active' });
    expect((await billing.createCheckout(owner, { planTier: 'GROW' })).paymentId).not.toBe(checkout.paymentId);
    const again = await prisma.tenant.findUniqueOrThrow({ where: { id: owner.tenantId } });
    expect(again.planExpiresAt).toEqual(first.planExpiresAt);

    const other = await prisma.tenant.findUniqueOrThrow({ where: { id: otherOwner.tenantId } });
    expect(other.planTrial).toBe(true);
  });

  it('charges a prepaid period with its discount and adds calendar months', async () => {
    const before = await prisma.tenant.findUniqueOrThrow({ where: { id: owner.tenantId } });
    const renewal = await billing.createCheckout(owner, { planTier: 'GROW', months: 3 });
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: renewal.paymentId } });
    expect(payment).toMatchObject({ planMonths: 3, amountCents: 22_500 });
    await billing.simulatePayment(owner, renewal.paymentId);
    const after = await prisma.tenant.findUniqueOrThrow({ where: { id: owner.tenantId } });
    expect(after.planExpiresAt).toEqual(addPlanMonths(before.planExpiresAt!, 3));
  });

  it('quotes and applies an annual renewal on the expiry anniversary', async () => {
    const year = new Date().getUTCFullYear() + 1;
    const end = new Date(Date.UTC(year, 11, 2, 15));
    const tenant = await prisma.tenant.create({
      data: { name: 'Annual renewal', slug: `annual-${run}`, planTier: 'START', planTrial: false, planExpiresAt: end },
    });
    tenantIds.push(tenant.id);
    const annualOwner = user(tenant.id, 'OWNER');
    const checkout = await billing.createCheckout(annualOwner, { planTier: 'START', months: 12 });
    const expected = new Date(Date.UTC(year + 1, 11, 2, 15));
    expect(checkout.estimatedPeriodEnd).toEqual(expected);
    expect((await prisma.tenant.findUniqueOrThrow({ where: { id: tenant.id } })).planExpiresAt).toEqual(end);
    await billing.simulatePayment(annualOwner, checkout.paymentId);
    expect((await prisma.tenant.findUniqueOrThrow({ where: { id: tenant.id } })).planExpiresAt).toEqual(expected);
  });

  it('adds paid chat packs to this month only, with their AI replies', async () => {
    const checkout = await billing.createCheckout(owner, { chatPackSize: 100 });
    const payment = await prisma.payment.findUniqueOrThrow({ where: { id: checkout.paymentId } });
    expect(payment).toMatchObject({ planTier: null, chatPackSize: 100, amountCents: 1_500 });
    await billing.simulatePayment(owner, checkout.paymentId);
    await billing.simulatePayment(owner, checkout.paymentId);
    expect(await limits.getUsage(owner.tenantId)).toMatchObject({
      extraChats: 100,
      conversationQuota: 500,
      aiReplyQuota: 7_500,
    });
  });

  it('stops using AI once the month cap is reached', async () => {
    await prisma.aiUsageMonth.upsert({
      where: { tenantId_periodStart: { tenantId: owner.tenantId, periodStart: currentPeriodStart() } },
      create: { tenantId: owner.tenantId, periodStart: currentPeriodStart(), replies: 7_499 },
      update: { replies: 7_499 },
    });
    expect(await limits.canUseAi(owner.tenantId)).toBe(true);
    await limits.recordAiReply(owner.tenantId);
    expect(await limits.canUseAi(owner.tenantId)).toBe(false);
  });

  it('caps active coupons by plan, counting reactivations', async () => {
    const coupons = app.get(CouponsService);
    const coupon = (code: string, isActive = true) =>
      coupons.create(owner.tenantId, { code, label: code, kind: 'PERCENT', value: 10, isActive });
    for (const code of ['UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO']) await coupon(`${code}${run}`);
    await expect(coupon(`SEIS${run}`)).rejects.toThrow(ForbiddenException);
    const paused = await coupon(`PAUSA${run}`, false);
    await expect(coupons.update(owner.tenantId, paused.id, { isActive: true })).rejects.toThrow(
      ForbiddenException,
    );
    await expect(
      coupons.update(owner.tenantId, paused.id, { label: 'Sigue pausado' }),
    ).resolves.toMatchObject({ isActive: false });
  });

  it('blocks new conversations, products and chat packs once the period ends', async () => {
    await prisma.tenant.update({
      where: { id: owner.tenantId },
      data: { planExpiresAt: new Date(Date.now() - 1000) },
    });
    const usage = await limits.getUsage(owner.tenantId);
    expect(usage).toMatchObject({ planStatus: 'EXPIRED', conversationQuota: 0, productQuota: 0, integrations: [] });
    await expect(limits.assertCanCreateProduct(owner.tenantId)).rejects.toThrow(ForbiddenException);
    await expect(limits.assertCanStartConversation(owner.tenantId)).rejects.toThrow(ForbiddenException);
    await expect(billing.createCheckout(owner, { chatPackSize: 100 })).rejects.toThrow(BadRequestException);
    expect(await billing.getOverview(owner.tenantId)).toMatchObject({
      planStatus: 'EXPIRED',
      planTrial: false,
    });
  });

  it('ends an expired trial with the first payment', async () => {
    await prisma.tenant.update({
      where: { id: otherOwner.tenantId },
      data: { planExpiresAt: new Date(Date.now() - 1000) },
    });
    expect(await billing.getOverview(otherOwner.tenantId)).toMatchObject({
      planStatus: 'EXPIRED',
      planTrial: true,
    });
    const checkout = await billing.createCheckout(otherOwner, { planTier: 'SCALE' });
    await billing.simulatePayment(otherOwner, checkout.paymentId);
    const usage = await limits.getUsage(otherOwner.tenantId);
    expect(usage).toMatchObject({ planTier: 'SCALE', planStatus: 'ACTIVE', productQuota: 300 });
  });

  it('rejects plan webhooks without a valid platform signature', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/webhooks/billing/mercadopago?type=payment&data.id=123',
      payload: { type: 'payment', data: { id: '123' } },
    });
    expect(response.statusCode).toBe(401);
    const order = await app.inject({
      method: 'POST',
      url: '/webhooks/billing/mercadopago?type=order&data.id=ORD01TEST',
      headers: { 'x-signature': `ts=1,v1=${'0'.repeat(64)}`, 'x-request-id': 'req-1' },
      payload: { type: 'order', data: { id: 'ORD01TEST' } },
    });
    expect(order.statusCode).toBe(401);
  });
});
