import { createHash, randomBytes } from 'node:crypto';
import { storefrontProductWhere } from '../catalog/product-visibility';
import { variantOptions } from '../catalog/variant-options';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Order, OrderItem, Prisma } from '@prisma/client';
import type {
  CouponPreviewResult,
  PublicLiveReservation,
  PublicOrder,
  PublicOrderStatus,
  ShippingMode,
  ShippingQuote,
  UbigeoDistrict,
} from '@agopify/contracts';
import { couponCustomerKey, CouponsService } from '../coupons/coupons.service';
import type { CouponLine } from '../coupons/coupon-engine';
import { releaseOrder, settlePaidOrder } from '../orders/settlement';
import { reserveStock, withAllocations } from '../orders/stock';
import { MANUAL_REVIEW_STATE } from '../payments/dto/manual-payment.dto';
import { MerchantAccountsService } from '../payments/merchant-accounts.service';
import { refundCents } from '../payments/mercadopago-refunds';
import {
  type MercadoPagoOrder,
  MercadoPagoError,
  isProviderOrderId,
  mercadoPago,
} from '../payments/mercadopago.client';
import { PrismaService } from '../prisma/prisma.service';
import { carrierQuotes, quoteShipping } from '../storefront/shipping';
import type { StoreAccess } from '../storefront/storefront-public.service';
import { findUbigeo } from '../ubigeo/ubigeo';
import { StorefrontPublicService } from '../storefront/storefront-public.service';
import {
  CheckoutItemDto,
  CouponPreviewDto,
  CreateCheckoutDto,
  PayOrderDto,
  ReportManualPaymentDto,
} from './dto/checkout.dto';
import { OrderEmailService } from './order-email.service';
import { ConfigService } from '@nestjs/config';
import { recoveryId, sessionHash } from '../conversion/recovery-token';
import { attributeCheckout } from '../marketing/marketing-attribution';
import { fulfillmentSnapshot, orderFulfillment } from '../orders/digital-access';
import { isIntegrationActive } from '../integrations/integration-state';
import { liveBusinessEvent, liveReservationId, lockLiveReservation, releasePendingLiveReservation, reservedLine } from '../live/live-reservations';

const RESERVATION_MS = 15 * 60_000;
const MANUAL_REVIEW_MS = 60 * 60_000;
const EXPIRY_SWEEP_MS = 60_000;

type FullOrder = Order & { items: OrderItem[] };

type DeliveryRecord = {
  mode: ShippingMode;
  label: string;
  address: string | null;
  ubigeo: string | null;
  district: string | null;
  province: string | null;
  department: string | null;
  reference: string | null;
  eta: string | null;
  free: boolean;
};

type ResolvedLine = {
  productId: string;
  variantId: string | null;
  title: string;
  handle: string;
  quantity: number;
  unitCents: number;
  totalCents: number;
  isService: boolean;
  /** Only physical products ship; services and digital products never do. */
  ships: boolean;
  fulfillment: Prisma.InputJsonObject;
  coupon: CouponLine;
};

const SERVICES_FREE_SHIPPING =
  'El envío gratis de este cupón aplica solo a productos con envío.';

const sha256 = (value: string) =>
  createHash('sha256').update(value).digest('hex');
const amount = (cents: number) => (cents / 100).toFixed(2);

/** A free shipping coupon must not be spent where shipping is already free. */
function assertFreeShippingCoupon(
  freeShippingFromCents: number | null,
  mode: ShippingMode | undefined,
  subtotalCents: number,
): void {
  if (mode === 'PICKUP') {
    throw new BadRequestException(
      'El envío gratis de este cupón aplica solo a entregas a domicilio.',
    );
  }
  if (
    freeShippingFromCents !== null &&
    freeShippingFromCents > 0 &&
    subtotalCents >= freeShippingFromCents
  ) {
    throw new BadRequestException(
      'Tu pedido ya tiene envío gratis. Guarda este cupón para otra compra.',
    );
  }
}

@Injectable()
export class CheckoutService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CheckoutService.name);
  private sweep?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly coupons: CouponsService,
    private readonly accounts: MerchantAccountsService,
    private readonly storefront: StorefrontPublicService,
    private readonly email: OrderEmailService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    this.sweep = setInterval(() => {
      this.expireDue().catch((error: unknown) =>
        this.logger.error(`Expiry sweep failed: ${(error as Error).message}`),
      );
    }, EXPIRY_SWEEP_MS);
    this.sweep.unref();
  }

  onModuleDestroy(): void {
    if (this.sweep) clearInterval(this.sweep);
  }

  async liveReservation(access: StoreAccess, token: string): Promise<PublicLiveReservation> {
    this.assertLive(access);
    const id = liveReservationId(this.config.getOrThrow<string>('JWT_ACCESS_SECRET'), access.tenantId, token);
    if (!id || !(await isIntegrationActive(this.prisma, access.tenantId, 'tiktok_live'))) throw new NotFoundException('Esta reserva LIVE venció o no está disponible en esta tienda.');
    const row = await this.prisma.liveReservation.findFirst({ where: { id, tenantId: access.tenantId, expiresAt: { gt: new Date() }, status: { in: ['PENDING', 'CHECKED_OUT', 'CONVERTED'] } }, include: { order: { include: { items: true } } } });
    if (!row) throw new NotFoundException('Esta reserva LIVE ya no está disponible.');
    const line = reservedLine(row.line);
    return { expiresAt: row.expiresAt.toISOString(), line: { handle: line.handle, name: line.title, variantId: line.variantId, variantLabel: null, quantity: line.quantity, unitCents: line.unitCents, currency: 'PEN', imageUrl: null }, order: row.order ? await this.view(row.order) : null };
  }

  async previewCoupon(
    access: StoreAccess,
    dto: CouponPreviewDto,
  ): Promise<CouponPreviewResult> {
    const lines = await this.resolveLines(
      this.prisma,
      access.tenantId,
      dto.items,
    );
    const quote = await this.coupons.quote(this.prisma, access.tenantId, {
      code: dto.code,
      lines: lines.map((line) => line.coupon),
      email: dto.email,
    });
    if (quote.freeShipping) {
      if (!lines.some((line) => line.ships))
        throw new BadRequestException(SERVICES_FREE_SHIPPING);
      const storefront = await this.prisma.storefront.findUniqueOrThrow({
        where: { tenantId: access.tenantId },
      });
      assertFreeShippingCoupon(
        storefront.freeShippingFromCents,
        dto.mode,
        lines.reduce((sum, line) => sum + line.totalCents, 0),
      );
    }
    return {
      code: quote.coupon.code,
      label: quote.coupon.label,
      discountCents: quote.discountCents,
      freeShipping: quote.freeShipping,
    };
  }

  async quoteCarriers(
    access: StoreAccess,
    ubigeo: string,
  ): Promise<ShippingQuote[]> {
    if (!findUbigeo(ubigeo))
      throw new BadRequestException('Selecciona un distrito válido.');
    const storefront = await this.prisma.storefront.findUniqueOrThrow({
      where: { tenantId: access.tenantId },
    });
    return carrierQuotes(storefront, ubigeo);
  }

  async create(
    access: StoreAccess,
    dto: CreateCheckoutDto,
  ): Promise<PublicOrder> {
    this.assertLive(access);
    const checkout = await this.storefront.checkout(access.tenantId);
    if (checkout.mode !== 'online') {
      throw new ConflictException('Esta tienda recibe pedidos por WhatsApp.');
    }
    if (dto.liveReservationToken && !checkout.publicKey && !checkout.simulator) {
      throw new ConflictException('El pago en línea para esta reserva no está disponible.');
    }
    const email = dto.customer.email.trim().toLowerCase();
    const requestHash = sha256(
      JSON.stringify({
        items: dto.items.map((i) => [
          i.handle,
          i.variantId ?? null,
          i.quantity,
        ]),
        customer: { ...dto.customer, email },
        delivery: dto.delivery ?? null,
        serviceNote: dto.serviceNote?.trim() || null,
        coupon: dto.couponCode?.trim().toUpperCase() || null,
        ...(dto.liveReservationToken ? { liveReservation: dto.liveReservationToken } : {}),
        ...(dto.marketingRef && !dto.liveReservationToken ? { marketingRef: dto.marketingRef } : {}),
        ...(dto.marketingContacts && !dto.liveReservationToken ? {
          marketingContacts: dto.marketingContacts.map(({ token, observedAt }) => [token, observedAt]),
        } : {}),
      }),
    );
    const replay = await this.findReplay(
      access.tenantId,
      dto.checkoutKey,
      requestHash,
    );
    if (replay) return this.view(replay);
    const place = dto.delivery
      ? this.deliveryPlace(
          dto.delivery.mode,
          dto.delivery.ubigeo,
          dto.delivery.acknowledgeRate,
        )
      : null;

    const storefront = await this.prisma.storefront.findUniqueOrThrow({
      where: { tenantId: access.tenantId },
    });

    try {
      const order = await this.prisma.$transaction(
        async (tx) => {
          const reservationId = dto.liveReservationToken ? liveReservationId(this.config.getOrThrow<string>('JWT_ACCESS_SECRET'), access.tenantId, dto.liveReservationToken) : null;
          if (dto.liveReservationToken && !reservationId) throw new ConflictException('La reserva LIVE venció o no corresponde a esta tienda.');
          if (reservationId && !(await isIntegrationActive(this.prisma, access.tenantId, 'tiktok_live'))) throw new ForbiddenException('Las compras LIVE están pausadas en esta tienda.');
          const live = reservationId ? await lockLiveReservation(tx, access.tenantId, reservationId) : null;
          if (live?.status === 'CHECKED_OUT' && live.orderId) {
            const existing = await tx.order.findFirst({ where: { id: live.orderId, tenantId: access.tenantId }, include: { items: true } });
            if (existing?.checkoutKey === dto.checkoutKey && existing.requestHash === requestHash) return existing;
            throw new ConflictException('Esta reserva ya tiene un pedido. Abre el pedido para continuar.');
          }
          if (live && (live.status !== 'PENDING' || live.expiresAt <= new Date())) throw new ConflictException('Esta reserva LIVE ya no está disponible.');
          if (live && (dto.couponCode || dto.recoveryToken)) throw new BadRequestException('El precio LIVE no se combina con cupones ni carritos de recuperación.');
          const lines = await this.resolveLines(
            tx,
            access.tenantId,
            dto.items,
          );
          const snapshot = live ? reservedLine(live.line) : null;
          if (snapshot) {
            const line = lines[0];
            if (lines.length !== 1 || !line || line.productId !== snapshot.productId || line.variantId !== snapshot.variantId || line.quantity !== snapshot.quantity || !line.ships) throw new ConflictException('El carrito debe coincidir con el producto y las unidades de la reserva LIVE.');
            line.unitCents = snapshot.unitCents;
            line.totalCents = snapshot.totalCents;
            line.title = snapshot.title;
            line.coupon.unitCents = snapshot.unitCents;
          }
          const subtotalCents = lines.reduce(
            (sum, line) => sum + line.totalCents,
            0,
          );
          const coupon = dto.couponCode?.trim()
            ? await this.coupons.quote(
                tx,
                access.tenantId,
                {
                  code: dto.couponCode,
                  lines: lines.map((l) => l.coupon),
                  email,
                },
                { lock: true },
              )
            : await this.coupons.automaticQuote(
                tx,
                access.tenantId,
                { lines: lines.map((l) => l.coupon), email },
                { lock: true },
              );
          const shipsGoods = lines.some((line) => line.ships);
          const hasServices = lines.some((line) => line.isService);
          if (coupon?.freeShipping) {
            if (!shipsGoods)
              throw new BadRequestException(SERVICES_FREE_SHIPPING);
            assertFreeShippingCoupon(
              storefront.freeShippingFromCents,
              dto.delivery?.mode,
              subtotalCents,
            );
          }
          const discountCents = coupon?.discountCents ?? 0;
          let delivery: DeliveryRecord | null = null;
          let shippingCents = 0;
          if (shipsGoods) {
            if (!dto.delivery)
              throw new BadRequestException('Elige una forma de entrega.');
            const shipping = quoteShipping(
              storefront,
              dto.delivery.mode,
              subtotalCents - discountCents,
              coupon?.freeShipping ?? false,
              place?.code,
            );
            if (!shipping) {
              throw new BadRequestException(
                'Elige una forma de entrega disponible.',
              );
            }
            const pickup = shipping.mode === 'PICKUP';
            shippingCents = shipping.cents;
            delivery = {
              mode: shipping.mode,
              label: shipping.label,
              address: pickup ? null : (dto.delivery.address?.trim() ?? null),
              ubigeo: place?.code ?? null,
              district: place?.district ?? null,
              province: place?.province ?? null,
              department: place?.department ?? null,
              reference: dto.delivery.reference?.trim() || null,
              eta: pickup
                ? storefront.pickupAddress
                : 'Tarifa referencial: la cobertura se coordina antes del despacho.',
              free: shipping.free,
            };
          }
          const stocked = await withAllocations(tx, snapshot ? lines.map((line) => ({ ...line, allocations: snapshot.allocations })) : lines);
          if (!live) await reserveStock(tx, access.tenantId, stocked);
          const order = await tx.order.create({
            data: {
              tenantId: access.tenantId,
              channel: live ? 'TIKTOK_LIVE' : 'WEB',
              conversationId: live?.conversationId ?? null,
              status: 'PENDING_PAYMENT',
              currency: 'PEN',
              subtotalCents,
              discountCents,
              shippingCents,
              totalCents: subtotalCents - discountCents + shippingCents,
              couponCode:
                coupon?.coupon.method === 'CODE' ? coupon.coupon.code : null,
              customerName: dto.customer.name.trim(),
              customerEmail: email,
              customerPhone: dto.customer.phone,
              customerDocument: dto.customer.document ?? null,
              delivery: delivery ?? Prisma.DbNull,
              serviceNote: hasServices
                ? dto.serviceNote?.trim() || null
                : null,
              checkoutKey: dto.checkoutKey,
              requestHash,
              publicToken: randomBytes(24).toString('base64url'),
              stockState: 'held',
              expiresAt: live?.expiresAt ?? new Date(Date.now() + RESERVATION_MS),
              items: {
                create: stocked.map((line) => ({
                  productId: line.productId,
                  fulfillment: line.fulfillment,
                  variantId: line.variantId,
                  title: line.title,
                  handle: line.handle,
                  quantity: line.quantity,
                  unitCents: line.unitCents,
                  totalCents: line.totalCents,
                  ...(line.allocations
                    ? { allocations: line.allocations }
                    : {}),
                })),
              },
              ...(coupon
                ? {
                    redemption: {
                      create: {
                        couponId: coupon.coupon.id,
                        customerKey:
                          coupon.customerKey ?? couponCustomerKey(email),
                        discountCents,
                      },
                    },
                  }
                : {}),
            },
            include: { items: true },
          });
          if (live) {
            await tx.liveReservation.updateMany({ where: { id: live.id, tenantId: access.tenantId, status: 'PENDING' }, data: { status: 'CHECKED_OUT', orderId: order.id } });
            await liveBusinessEvent(tx, live, 'live_checkout_created');
          }
          if (!live && (dto.marketingRef || dto.marketingContacts?.length)) {
            await attributeCheckout(tx, order, dto.marketingRef, dto.marketingContacts);
          }
          if (dto.anonymousCart && !live) {
            const hash = sessionHash(
              this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
              access.tenantId,
              dto.anonymousCart.sessionId,
            );
            await tx.$queryRaw`
              SELECT record_marketing_anonymous_cart(
                ${access.tenantId}, ${hash}, ${dto.anonymousCart.revision}::bigint, 'EMPTY'
              )
            `;
          }
          if (dto.recoveryToken) {
            const cartId = recoveryId(this.config.getOrThrow<string>('JWT_ACCESS_SECRET'), access.tenantId, dto.recoveryToken);
            if (!cartId) throw new BadRequestException('El enlace de recuperación venció. Vuelve al carrito para continuar.');
            await tx.recoveryCart.updateMany({ where: { id: cartId, tenantId: access.tenantId, orderId: null, revokedAt: null }, data: { orderId: order.id, email: null, phone: null, emailConsentAt: null, whatsappConsentAt: null } });
            await tx.recoveryDelivery.updateMany({ where: { cartId, tenantId: access.tenantId, status: 'PENDING' }, data: { status: 'CANCELLED' } });
          }
          return order;
        },
        { timeout: 15_000 },
      );
      return this.view(order);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const rawTarget = error.meta?.target;
        const target = typeof rawTarget === 'string' ? rawTarget : Array.isArray(rawTarget) ? rawTarget.filter((value): value is string => typeof value === 'string').join(',') : '';
        if (target.includes('checkoutKey')) {
          const raced = await this.findReplay(
            access.tenantId,
            dto.checkoutKey,
            requestHash,
          );
          if (raced) return this.view(raced);
        }
      }
      throw error;
    }
  }

  async get(
    access: StoreAccess,
    orderId: string,
    token: string,
  ): Promise<PublicOrder> {
    let order = await this.owned(access.tenantId, orderId, token);
    if (
      order.status === 'PENDING_PAYMENT' &&
      this.isExpired(order) &&
      (!order.paymentKey || order.paymentState === MANUAL_REVIEW_STATE)
    ) {
      await this.expire(order.id);
      order = await this.owned(access.tenantId, orderId, token);
    } else if (
      order.paymentState === 'processing' ||
      order.paymentState === 'review'
    ) {
      order = (await this.refreshFromProvider(order)) ?? order;
    }
    return this.view(order);
  }

  async cancel(
    access: StoreAccess,
    orderId: string,
    token: string,
  ): Promise<PublicOrder> {
    const order = await this.owned(access.tenantId, orderId, token);
    await this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, order.id);
      const fresh = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: true },
      });
      if (fresh.status !== 'PENDING_PAYMENT') {
        throw new ConflictException('Este pedido ya no se puede cancelar.');
      }
      if (fresh.paymentKey) {
        throw new ConflictException(
          'El pago ya fue enviado. Espera su resultado.',
        );
      }
      await releaseOrder(tx, fresh, 'Cancelado por el comprador');
    });
    return this.view(await this.owned(access.tenantId, orderId, token));
  }

  async reportManualPayment(
    access: StoreAccess,
    orderId: string,
    dto: ReportManualPaymentDto,
  ): Promise<PublicOrder> {
    this.assertLive(access);
    const reference = dto.reference.toUpperCase();
    const fingerprint = sha256(JSON.stringify([dto.method, reference, dto.destinationId ?? null]));
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} AND "tenantId" = ${access.tenantId} FOR UPDATE`;
      const order = await tx.order.findFirst({
        where: { id: orderId, tenantId: access.tenantId, publicToken: dto.token, channel: 'WEB' },
        include: { items: true },
      });
      if (!order) throw new NotFoundException('Pedido no encontrado.');
      if (order.paymentKey === `manual:${order.id}` && order.paymentHash === fingerprint) return order;
      if (
        order.status !== 'PENDING_PAYMENT' || order.stockState !== 'held' ||
        !order.expiresAt || this.isExpired(order) || order.totalCents <= 0 || order.currency !== 'PEN'
      ) {
        throw new ConflictException('Este pedido ya no admite pagos manuales.');
      }
      const pendingPayment = await tx.payment.findFirst({
        where: { tenantId: order.tenantId, orderId: order.id, status: 'PENDING', flow: 'COMMERCE_CHECKOUT' },
        select: { id: true },
      });
      if (order.paymentKey || pendingPayment) {
        throw new ConflictException('Ya hay un pago en curso para este pedido.');
      }
      const methods = await this.accounts.manualMethods(access.tenantId, tx);
      const method = methods.find(({ kind }) => kind === dto.method);
      if (!method) {
        throw new ConflictException('Este medio de pago ya no está disponible. Contacta con la tienda si ya pagaste.');
      }
      const bankAccounts = method.bankAccounts ?? [];
      const destination = dto.destinationId
        ? bankAccounts.find(({ destinationId }) => destinationId === dto.destinationId)
        : bankAccounts.length === 1 ? bankAccounts[0] : undefined;
      if (method.kind === 'bank_transfer' && !destination) {
        throw new ConflictException('Selecciona una cuenta vigente. Contacta con la tienda si ya hiciste la transferencia.');
      }
      const paymentKey = `manual:${order.id}`;
      await tx.payment.create({
        data: {
          tenantId: order.tenantId,
          orderId: order.id,
          flow: 'COMMERCE_CHECKOUT',
          provider: dto.method,
          status: 'PENDING',
          amountCents: order.totalCents,
          currency: order.currency,
          externalId: reference,
          idempotencyKey: paymentKey,
          ...(destination && { rawPayload: {
            destinationId: destination.destinationId,
            bank: destination.bank,
            lastDigits: (destination.account ?? destination.cci)?.slice(-4) ?? '',
          } }),
        },
      });
      await tx.paymentEvent.create({ data: { orderId: order.id, status: MANUAL_REVIEW_STATE } });
      return tx.order.update({
        where: { id: order.id, tenantId: order.tenantId },
        data: {
          paymentKey,
          paymentHash: fingerprint,
          paymentMethod: dto.method,
          paymentState: MANUAL_REVIEW_STATE,
          paymentDetail: null,
          expiresAt: new Date(Date.now() + MANUAL_REVIEW_MS),
        },
        include: { items: true },
      });
    });
    return this.view(updated);
  }

  async pay(
    access: StoreAccess,
    orderId: string,
    dto: PayOrderDto,
  ): Promise<PublicOrder> {
    this.assertLive(access);
    const credentials = await this.accounts.credentials(access.tenantId);
    if (!credentials?.webhookSecret) {
      throw new ConflictException('Esta tienda no tiene pagos online activos.');
    }
    const available = await this.accounts.publicCheckout(access.tenantId);
    const { token, ...payment } = dto;
    const fingerprint = sha256(JSON.stringify(payment));
    const claim = await this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const order = await tx.order.findFirst({
        where: {
          id: orderId,
          tenantId: access.tenantId,
          publicToken: token,
          channel: { in: ['WEB', 'TIKTOK_LIVE'] },
        },
        include: { items: true },
      });
      if (!order) throw new NotFoundException('Pedido no encontrado.');
      if (order.paymentKey) {
        if (
          order.paymentKey !== dto.paymentKey ||
          order.paymentHash !== fingerprint
        ) {
          throw new ConflictException(
            'Ya hay un pago en curso. Espera su resultado.',
          );
        }
        return { order, send: false };
      }
      if (!available) {
        throw new ConflictException('Mercado Pago no está activo para esta tienda.');
      }
      if (order.status !== 'PENDING_PAYMENT') {
        throw new ConflictException('Este pedido ya no admite pagos.');
      }
      if (this.isExpired(order)) {
        throw new ConflictException(
          'La reserva venció. Vuelve a armar tu carrito.',
        );
      }
      const linkPayment = await tx.payment.findFirst({
        where: { tenantId: order.tenantId, orderId: order.id, status: 'PENDING', flow: 'COMMERCE_CHECKOUT' },
        select: { id: true },
      });
      if (linkPayment) throw new ConflictException('Ya hay un enlace de pago para este pedido.');
      const updated = await tx.order.update({
        where: { id: order.id },
        data: {
          paymentKey: dto.paymentKey,
          paymentHash: fingerprint,
          paymentMethod: dto.method,
          paymentState: 'processing',
          paymentDetail: null,
        },
        include: { items: true },
      });
      await tx.payment.create({
        data: {
          tenantId: access.tenantId,
          orderId: order.id,
          flow: 'COMMERCE_CHECKOUT',
          provider: 'mercadopago',
          status: 'PENDING',
          amountCents: order.totalCents,
          currency: order.currency,
          idempotencyKey: `web:${dto.paymentKey}`,
        },
      });
      return { order: updated, send: true };
    });

    if (!claim.send) {
      const refreshed = await this.refreshFromProvider(claim.order);
      return this.view(refreshed ?? claim.order);
    }

    const order = claim.order;
    const total = amount(order.totalCents);
    const yape = dto.method === 'yape';
    const body = {
      type: 'online',
      processing_mode: 'automatic',
      external_reference: order.id,
      total_amount: total,
      description: `Pedido #${order.code}`,
      payer: {
        email: order.customerEmail,
        ...(dto.identificationType && dto.identificationNumber
          ? {
              identification: {
                type: dto.identificationType,
                number: dto.identificationNumber,
              },
            }
          : {}),
        ...(yape
          ? {
              entity_type: 'individual',
              phone: { area_code: '51', number: dto.phone },
            }
          : {}),
      },
      transactions: {
        payments: [
          {
            amount: total,
            payment_method: {
              id: yape ? 'yape' : dto.paymentMethodId,
              type: yape ? 'debit_card' : dto.paymentType,
              token: dto.cardToken,
              installments: 1,
            },
          },
        ],
      },
    };
    try {
      const providerOrder = await mercadoPago.createOrder(
        credentials.accessToken,
        body,
        dto.paymentKey,
      );
      await this.prisma.payment.updateMany({
        where: { idempotencyKey: `web:${dto.paymentKey}` },
        data: { externalId: providerOrder.id },
      });
      await this.applyProviderOrder(access.tenantId, providerOrder);
    } catch (error) {
      if (
        error instanceof MercadoPagoError &&
        error.status >= 400 &&
        error.status < 500
      ) {
        await this.rejectAttempt(
          order.id,
          dto.paymentKey,
          'Mercado Pago rechazó el pago. Revisa los datos o usa otro medio.',
        );
      } else if (!(error instanceof ConflictException)) {
        this.logger.warn(
          `Payment for order ${order.id} needs review: ${(error as Error).message}`,
        );
        await this.prisma.order.updateMany({
          where: { id: order.id, paymentState: 'processing' },
          data: { paymentState: 'review' },
        });
      }
    }
    return this.view(await this.owned(access.tenantId, orderId, token));
  }

  /** Development only: pays a web order without credentials. */
  async simulatePayment(
    access: StoreAccess,
    orderId: string,
    token: string,
  ): Promise<PublicOrder> {
    const checkout = await this.storefront.checkout(access.tenantId);
    if (!checkout.simulator) {
      throw new ForbiddenException(
        'El pago simulado solo existe en desarrollo.',
      );
    }
    const order = await this.owned(access.tenantId, orderId, token);
    if (order.status !== 'PENDING_PAYMENT' || this.isExpired(order)) {
      throw new ConflictException('Este pedido ya no admite pagos.');
    }
    const settled = await this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, order.id);
      const fresh = await tx.order.findUniqueOrThrow({
        where: { id: order.id },
        include: { items: true },
      });
      if (fresh.status !== 'PENDING_PAYMENT' || fresh.paymentKey || this.isExpired(fresh)) {
        throw new ConflictException('Este pedido ya no admite pagos simulados.');
      }
      await tx.order.update({
        where: { id: fresh.id },
        data: { paymentMethod: 'simulator' },
      });
      return settlePaidOrder(tx, fresh, 'simulator');
    });
    if (settled) await this.email.sendConfirmation(order.id);
    return this.view(await this.owned(access.tenantId, orderId, token));
  }

  /**
   * Applies the real state of an Orders API order. Called after creating it, when the
   * buyer polls and from the signed webhook. Idempotent.
   */
  async applyProviderOrder(
    tenantId: string,
    providerOrder: MercadoPagoOrder,
  ): Promise<void> {
    if (!isProviderOrderId(providerOrder.id)) return;
    let paidNow = false;
    await this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, providerOrder.external_reference);
      const order = await tx.order.findFirst({
        where: {
          id: providerOrder.external_reference,
          tenantId,
          channel: { in: ['WEB', 'TIKTOK_LIVE'] },
        },
        include: { items: true },
      });
      if (!order || order.paymentState === MANUAL_REVIEW_STATE) return;
      const attempt = await tx.payment.findFirst({
        where: { tenantId, orderId: order.id, flow: 'COMMERCE_CHECKOUT', provider: 'mercadopago', externalId: providerOrder.id },
      });
      if (!attempt) return;

      const amountMatches =
        Number(providerOrder.total_amount) === order.totalCents / 100 &&
        (!providerOrder.currency || providerOrder.currency === order.currency) &&
        attempt.amountCents === order.totalCents && attempt.currency === order.currency;
      const paid =
        providerOrder.status === 'processed' &&
        providerOrder.status_detail === 'accredited' &&
        Number(
          providerOrder.total_paid_amount ?? providerOrder.total_amount,
        ) ===
          order.totalCents / 100;
      const failed = ['failed', 'canceled', 'cancelled', 'expired'].includes(
        providerOrder.status,
      );
      const reversing = ['refunded', 'charged_back', 'chargeback', 'partially_refunded'].includes(
        providerOrder.status,
      ) || ['partially_refunded', 'refunded'].includes(providerOrder.status_detail ?? '');
      const detail =
        providerOrder.status_detail?.slice(0, 100) ?? providerOrder.status;

      if (!amountMatches) {
        this.logger.error(
          `Amount mismatch for order ${order.id} / ${providerOrder.id}`,
        );
        await tx.order.update({
          where: { id: order.id },
          data: { paymentState: 'review' },
        });
        return;
      }

      if (paid) {
        await tx.payment.update({
          where: { id: attempt.id },
          data: { status: 'SUCCEEDED' },
        });
        if (order.status === 'CANCELLED') {
          await tx.order.update({
            where: { id: order.id },
            data: { paymentState: 'paid_late', paymentDetail: detail },
          });
          await tx.paymentEvent.create({
            data: {
              orderId: order.id,
              status: 'paid_late',
              detail: `Pago tras cancelar: ${providerOrder.id}`,
            },
          });
          return;
        }
        paidNow = await settlePaidOrder(
          tx,
          order,
          `mercadopago:${providerOrder.id}`,
        );
        return;
      }

      if (reversing) {
        const amount = refundCents(providerOrder, order.totalCents);
        if (!amount || attempt.status !== 'SUCCEEDED') return;
        const previous = await tx.paymentEvent.findFirst({
          where: {
            orderId: order.id,
            OR: [{ status: 'refunded' }, { refundedCents: { gte: amount } }],
          },
          select: { id: true },
        });
        if (previous) return;
        const full = amount === order.totalCents;
        if (full) {
          await tx.order.update({
            where: { id: order.id },
            data: { paymentState: 'refunded', paymentDetail: detail },
          });
        }
        await tx.paymentEvent.create({
          data: {
            orderId: order.id, status: full ? 'refunded' : 'partially_refunded',
            refundedCents: amount, detail,
          },
        });
        return;
      }

      if (failed) {
        await tx.payment.update({
          where: { id: attempt.id },
          data: { status: 'FAILED' },
        });
        if (
          order.status === 'PENDING_PAYMENT' &&
          order.paymentKey === attempt.idempotencyKey.replace(/^web:/, '')
        ) {
          await tx.order.update({
            where: { id: order.id },
            data: {
              paymentKey: null,
              paymentHash: null,
              paymentState: 'rejected',
              paymentDetail: detail,
            },
          });
          await tx.paymentEvent.create({
            data: { orderId: order.id, status: 'rejected', detail },
          });
        }
        return;
      }

      if (order.status === 'PENDING_PAYMENT') {
        await tx.order.update({
          where: { id: order.id },
          data: { paymentState: 'processing', paymentDetail: detail },
        });
      }
    });
    if (paidNow)
      await this.email.sendConfirmation(providerOrder.external_reference);
  }

  /**
   * Console reconciliation: re-reads a Mercado Pago order (the `ORD…` reference shown in
   * the merchant's MP account, or the last attempt) and applies it like the webhook.
   */
  async reconcile(tenantId: string, orderId: string, providerOrderId?: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId, channel: { in: ['WEB', 'TIKTOK_LIVE'] } },
      select: { id: true, totalCents: true, currency: true, paymentState: true },
    });
    if (!order)
      throw new NotFoundException(
        'Solo se concilian pedidos de la tienda web.',
      );
    if (order.paymentState === MANUAL_REVIEW_STATE) {
      throw new ConflictException('Este pedido tiene un pago manual en revisión.');
    }
    const reference =
      providerOrderId?.trim() ||
      (
        await this.prisma.payment.findFirst({
          where: { tenantId, orderId: order.id, provider: 'mercadopago', externalId: { not: null } },
          orderBy: { createdAt: 'desc' },
          select: { externalId: true },
        })
      )?.externalId;
    if (!reference)
      throw new BadRequestException(
        'Este pedido no tiene intentos de pago. Ingresa la referencia ORD.',
      );
    if (!isProviderOrderId(reference))
      throw new BadRequestException('La referencia debe empezar con ORD.');
    const credentials = await this.accounts.credentials(tenantId);
    if (!credentials)
      throw new ConflictException(
        'Conecta tu cuenta de Mercado Pago para conciliar.',
      );
    let providerOrder: MercadoPagoOrder;
    try {
      providerOrder = await mercadoPago.getOrder(
        credentials.accessToken,
        reference,
      );
    } catch {
      throw new BadRequestException(
        'Mercado Pago no encontró esa referencia en tu cuenta.',
      );
    }
    if (providerOrder.external_reference !== order.id) {
      throw new BadRequestException(
        'Esa referencia de Mercado Pago pertenece a otro pedido.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, order.id);
      const fresh = await tx.order.findFirstOrThrow({ where: { id: order.id, tenantId } });
      if (fresh.paymentState === MANUAL_REVIEW_STATE) {
        throw new ConflictException('Este pedido tiene un pago manual en revisión.');
      }
      const known = await tx.payment.findFirst({
        where: { tenantId, orderId: order.id, provider: 'mercadopago', externalId: reference },
      });
      if (known) return;
      await tx.payment.create({
        data: {
          tenantId,
          orderId: order.id,
          flow: 'COMMERCE_CHECKOUT',
          status: 'PENDING',
          amountCents: order.totalCents,
          currency: order.currency,
          externalId: reference,
          idempotencyKey: `reconcile:${reference}`,
        },
      });
    });
    await this.applyProviderOrder(tenantId, providerOrder);
    return {
      reference,
      providerStatus: providerOrder.status,
      detail: providerOrder.status_detail ?? null,
    };
  }

  /** Releases reservations whose time ran out and no payment is in flight. */
  async expireDue(): Promise<number> {
    const liveDue = await this.prisma.liveReservation.findMany({ where: { status: 'PENDING', orderId: null, expiresAt: { lte: new Date() } }, select: { id: true, tenantId: true }, take: 100, orderBy: { expiresAt: 'asc' } });
    for (const row of liveDue) {
      await this.prisma.$transaction(async (tx) => {
        const fresh = await lockLiveReservation(tx, row.tenantId, row.id);
        if (fresh.expiresAt <= new Date()) await releasePendingLiveReservation(tx, fresh, 'EXPIRED');
      });
    }
    const due = await this.prisma.order.findMany({
      where: {
        status: 'PENDING_PAYMENT',
        stockState: 'held',
        expiresAt: { lt: new Date() },
        OR: [{ paymentKey: null }, { paymentState: MANUAL_REVIEW_STATE }],
      },
      select: { id: true },
      take: 50,
    });
    for (const { id } of due) await this.expire(id);
    return due.length + liveDue.length;
  }

  private async expire(orderId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await this.lockOrder(tx, orderId);
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { items: true },
      });
      if (
        !order ||
        order.status !== 'PENDING_PAYMENT' ||
        (order.paymentKey && order.paymentState !== MANUAL_REVIEW_STATE) ||
        !this.isExpired(order)
      ) {
        return;
      }
      if (order.paymentState === MANUAL_REVIEW_STATE) {
        await releaseOrder(tx, order, 'Venció el plazo de revisión del pago', 'manual_expired');
      } else {
        await releaseOrder(tx, order, 'Reserva vencida', 'expired');
      }
    });
  }

  private async rejectAttempt(
    orderId: string,
    paymentKey: string,
    detail: string,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.payment.updateMany({
        where: { idempotencyKey: `web:${paymentKey}` },
        data: { status: 'FAILED' },
      });
      await tx.order.updateMany({
        where: { id: orderId, paymentKey },
        data: {
          paymentKey: null,
          paymentHash: null,
          paymentState: 'rejected',
          paymentDetail: detail,
        },
      });
      await tx.paymentEvent.create({
        data: { orderId, status: 'rejected', detail },
      });
    });
  }

  private async refreshFromProvider(
    order: FullOrder,
  ): Promise<FullOrder | null> {
    const attempt = await this.prisma.payment.findFirst({
      where: {
        tenantId: order.tenantId,
        orderId: order.id,
        provider: 'mercadopago',
        externalId: { not: null },
        status: 'PENDING',
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!attempt?.externalId) return null;
    const credentials = await this.accounts.credentials(order.tenantId);
    if (!credentials) return null;
    try {
      await this.applyProviderOrder(
        order.tenantId,
        await mercadoPago.getOrder(credentials.accessToken, attempt.externalId),
      );
    } catch (error) {
      this.logger.warn(
        `Could not refresh order ${order.id}: ${(error as Error).message}`,
      );
      return null;
    }
    return this.prisma.order.findUnique({
      where: { id: order.id },
      include: { items: true },
    });
  }

  private async resolveLines(
    db: Prisma.TransactionClient | PrismaService,
    tenantId: string,
    items: CheckoutItemDto[],
  ): Promise<ResolvedLine[]> {
    const merged = new Map<string, CheckoutItemDto>();
    for (const item of items) {
      const key = `${item.handle}::${item.variantId ?? ''}`;
      const current = merged.get(key);
      merged.set(key, {
        ...item,
        quantity: (current?.quantity ?? 0) + item.quantity,
      });
    }
    const handles = [...new Set(items.map((item) => item.handle))];
    const products = await db.product.findMany({
      where: { ...storefrontProductWhere(tenantId), handle: { in: handles } },
      include: { variants: true, _count: { select: { components: true } } },
    });
    const lines: ResolvedLine[] = [];
    for (const item of merged.values()) {
      const product = products.find((p) => p.handle === item.handle);
      if (!product) {
        throw new ConflictException(
          'Un producto de tu carrito ya no está disponible. Actualiza tu carrito.',
        );
      }
      if (product.currency !== 'PEN') {
        throw new BadRequestException('Solo se aceptan productos en soles.');
      }
      if (product.kind === 'DIGITAL' && !product.digitalAccessUrl) {
        throw new ConflictException('Este producto digital aún no tiene su acceso disponible.');
      }
      if (item.quantity > 20) {
        throw new BadRequestException('Máximo 20 unidades por producto.');
      }
      let unitCents = product.basePriceCents;
      let title = product.name;
      let variantId: string | null = null;
      if (product.variants.length) {
        const variant = product.variants.find((v) => v.id === item.variantId);
        if (!variant || !variant.isAvailable) {
          throw new ConflictException(
            `Elige una opción disponible de «${product.name}».`,
          );
        }
        const label = variantOptions(variant).map((option) => option.value)
          .join(' / ');
        unitCents = variant.priceCents;
        title = label ? `${product.name} · ${label}` : product.name;
        variantId = variant.id;
      } else if (item.variantId) {
        throw new ConflictException(
          'Un producto de tu carrito cambió. Actualiza tu carrito.',
        );
      }
      lines.push({
        productId: product.id,
        variantId,
        title: title.slice(0, 200),
        handle: product.handle,
        quantity: item.quantity,
        unitCents,
        totalCents: unitCents * item.quantity,
        isService: product.kind === 'SERVICE',
        ships: product.kind === 'PRODUCT',
        fulfillment: fulfillmentSnapshot(product),
        coupon: {
          handle: product.handle,
          categories: product.categories,
          brand: product.brand,
          line: product.line,
          isSet: product._count.components > 0,
          unitCents,
          quantity: item.quantity,
        },
      });
    }
    return lines;
  }

  private async findReplay(
    tenantId: string,
    checkoutKey: string,
    requestHash: string,
  ) {
    const existing = await this.prisma.order.findUnique({
      where: { checkoutKey },
      include: { items: true },
    });
    if (!existing) return null;
    if (
      existing.tenantId !== tenantId ||
      existing.requestHash !== requestHash
    ) {
      throw new ConflictException(
        'Esta compra ya se registró con otros datos. Recarga la página.',
      );
    }
    return existing;
  }

  private async owned(
    tenantId: string,
    orderId: string,
    token: string,
  ): Promise<FullOrder> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, tenantId, publicToken: token, channel: { in: ['WEB', 'TIKTOK_LIVE'] } },
      include: { items: true },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado.');
    return order;
  }

  private async lockOrder(tx: Prisma.TransactionClient, orderId: string) {
    await tx.$queryRaw`SELECT id FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  }

  private assertLive(access: StoreAccess) {
    if (access.isPreview) {
      throw new ForbiddenException('Publica tu tienda para recibir pedidos.');
    }
  }

  private isExpired(order: Pick<Order, 'expiresAt'>): boolean {
    return Boolean(order.expiresAt && order.expiresAt.getTime() <= Date.now());
  }

  /** Home deliveries need a real district and the buyer's acceptance of the reference rate. */
  private deliveryPlace(
    mode: ShippingMode,
    ubigeo: string | undefined,
    acknowledgeRate: boolean | undefined,
  ): UbigeoDistrict | null {
    if (mode === 'PICKUP') return null;
    const place = ubigeo ? findUbigeo(ubigeo) : null;
    if (!place) {
      throw new BadRequestException(
        'Selecciona el departamento, la provincia y el distrito.',
      );
    }
    if (acknowledgeRate !== true) {
      throw new BadRequestException(
        'Acepta la tarifa referencial del envío para continuar.',
      );
    }
    return place;
  }

  private async view(order: FullOrder): Promise<PublicOrder> {
    const { kinds, digitalAccess } = await orderFulfillment(
      this.prisma,
      order.tenantId,
      order,
    );
    const delivery = order.delivery
      ? (order.delivery as Partial<DeliveryRecord>)
      : null;
    const address = delivery
      ? [
          delivery.address,
          delivery.district,
          delivery.province,
          delivery.department,
        ]
          .filter(Boolean)
          .join(', ')
      : '';
    const manualPaymentMethods =
      order.channel === 'WEB' && order.status === 'PENDING_PAYMENT' && !order.paymentKey &&
      !this.isExpired(order) && order.totalCents > 0 && order.currency === 'PEN'
        ? await this.accounts.manualMethods(order.tenantId)
        : [];
    return {
      ...(manualPaymentMethods.length && { manualPaymentMethods }),
      id: order.id,
      code: order.code,
      token: order.publicToken ?? '',
      status: order.status as PublicOrderStatus,
      paymentState: order.paymentState,
      paymentDetail:
        order.paymentState === 'rejected' ? order.paymentDetail : null,
      currency: order.currency,
      items: order.items.map((item) => ({
        title: item.title,
        handle: item.handle,
        quantity: item.quantity,
        unitCents: item.unitCents,
        totalCents: item.totalCents,
      })),
      subtotalCents: order.subtotalCents,
      discountCents: order.discountCents,
      couponCode: order.couponCode,
      shippingCents: order.shippingCents,
      totalCents: order.totalCents,
      customer: {
        name: order.customerName ?? '',
        email: order.customerEmail ?? '',
        phone: order.customerPhone ?? '',
      },
      delivery: delivery
        ? {
            mode: delivery.mode ?? 'PICKUP',
            label: delivery.label ?? '',
            address: address || null,
            eta: delivery.eta ?? null,
          }
        : null,
      serviceNote: order.serviceNote,
      kinds,
      digitalAccess,
      trackingCode: order.trackingCode,
      expiresAt: order.expiresAt?.toISOString() ?? null,
      cancelReason: order.cancelReason,
      createdAt: order.createdAt.toISOString(),
    };
  }
}
