import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { INVENTORY_REFUND_PENDING_STATE } from '../orders/settlement';
import { PrismaService } from '../prisma/prisma.service';
import { PaymentsService } from './payments.service';

const INTERVAL_MS = 30_000;
const RETRY_MS = 5 * 60_000;
const BATCH_SIZE = 10;

@Injectable()
export class InventoryRefundReconciliationWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(InventoryRefundReconciliationWorker.name);
  private timer?: NodeJS.Timeout;
  private pending?: Promise<void>;
  private stopped = false;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly payments: PaymentsService,
  ) {}

  onApplicationBootstrap() {
    if (this.config.get('NODE_ENV') === 'test') return;
    const tick = () => {
      void this.reconcile().catch(() => this.logger.warn('Inventory refund reconciliation unavailable'));
    };
    this.timer = setInterval(tick, INTERVAL_MS);
    this.timer.unref();
    tick();
  }

  async onModuleDestroy() {
    this.stopped = true;
    clearInterval(this.timer);
    await this.pending?.catch(() => undefined);
  }

  reconcile(): Promise<void> {
    this.pending ??= this.processDue().finally(() => {
      this.pending = undefined;
    });
    return this.pending;
  }

  private async processDue() {
    const now = new Date();
    const due = await this.prisma.order.findMany({
      where: {
        paymentState: INVENTORY_REFUND_PENDING_STATE,
        refundCheckAt: { lte: now },
        channel: { in: ['WHATSAPP', 'INSTAGRAM'] },
        status: { in: ['DRAFT', 'PENDING_PAYMENT'] },
        draftHoldUntil: { not: null },
        stockState: 'none',
      },
      orderBy: [{ refundCheckAt: 'asc' }, { id: 'asc' }],
      take: BATCH_SIZE,
      select: { id: true, tenantId: true, refundCheckAt: true, totalCents: true, currency: true },
    });
    for (const order of due) {
      if (this.stopped) break;
      // Claim before network I/O. A crash leaves the order eligible at the next check.
      const claim = await this.prisma.order.updateMany({
        where: {
          id: order.id, tenantId: order.tenantId, paymentState: INVENTORY_REFUND_PENDING_STATE,
          refundCheckAt: order.refundCheckAt,
        },
        data: { refundCheckAt: new Date(Date.now() + RETRY_MS) },
      });
      if (!claim.count) continue;
      try {
        const charges = await this.prisma.payment.findMany({
          where: { tenantId: order.tenantId, orderId: order.id, flow: 'COMMERCE_CHECKOUT', status: 'SUCCEEDED' },
          take: 2,
          select: { tenantId: true, id: true, provider: true, externalId: true, amountCents: true, currency: true },
        });
        const [charge] = charges;
        if (charges.length !== 1 || !charge?.externalId || charge.provider !== 'mercadopago' ||
            charge.amountCents <= 0 || charge.amountCents !== order.totalCents || charge.currency !== order.currency) continue;
        await this.payments.reconcileInventoryRefund({ ...charge, externalId: charge.externalId });
      } catch {
        this.logger.warn('Pending inventory refund could not be verified');
      }
    }
  }
}
