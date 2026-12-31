import { ConflictException } from '@nestjs/common';
import { Order, OrderItem, Prisma } from '@prisma/client';
import { MANUAL_REVIEW_STATE } from '../payments/dto/manual-payment.dto';
import { consumeStock, InsufficientStockConflict, reserveStock, restoreStock, withAllocations } from './stock';
import {
  releaseLiveOrder,
  settleLiveReservation,
} from '../live/live-reservations';

type SettlementOrder = Pick<
  Order,
  | 'id'
  | 'tenantId'
  | 'paymentState'
  | 'paymentKey'
  | 'status'
  | 'stockState'
  | 'draftHoldUntil'
  | 'conversationId'
  | 'totalCents'
  | 'currency'
  | 'code'
> & {
  channel?: Order['channel'];
  items: Pick<
    OrderItem,
    'id' | 'productId' | 'variantId' | 'quantity' | 'allocations'
  >[];
};

export const INVENTORY_REVIEW_STATE = 'inventory_review';
export const INVENTORY_REFUND_PENDING_STATE = 'inventory_refund_pending';

/** The caller holds the order lock. Provider snapshots are cumulative, never additive. */
export async function applyInventoryRefund(
  tx: Prisma.TransactionClient,
  order: SettlementOrder,
  refund: { paymentId: string; amountCents: number; reference: string },
): Promise<boolean> {
  if (order.paymentState !== INVENTORY_REFUND_PENDING_STATE ||
      order.stockState !== 'none' ||
      refund.amountCents <= 0 || refund.amountCents > order.totalCents) return false;
  const claim = await tx.paymentEvent.findFirst({
    where: {
      orderId: order.id, status: INVENTORY_REFUND_PENDING_STATE,
      detail: { startsWith: `${refund.paymentId}:` },
    },
    select: { id: true },
  });
  if (!claim) return false;
  if (refund.amountCents < order.totalCents) {
    const previous = await tx.paymentEvent.findFirst({
      where: { orderId: order.id, refundedCents: { gte: refund.amountCents } },
      select: { id: true },
    });
    if (previous) return false;
    await tx.paymentEvent.create({
      data: {
        orderId: order.id,
        status: 'partially_refunded',
        refundedCents: refund.amountCents,
        detail: refund.reference,
      },
    });
    return true;
  }
  await releaseOrder(tx, order, 'Inventario no disponible', 'refunded', refund);
  return true;
}

/**
 * Applies a confirmed payment once: reserved units become sold (unreserved ones are
 * consumed), the coupon use is confirmed and the conversation is marked as a sale.
 */
export async function settlePaidOrder(
  tx: Prisma.TransactionClient,
  order: SettlementOrder,
  detail?: string,
  paymentCaptured = false,
): Promise<boolean> {
  if (order.paymentState === INVENTORY_REFUND_PENDING_STATE ||
      ['PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED', 'CANCELLED'].includes(order.status)) {
    return false;
  }
  if (order.stockState === 'none' && order.draftHoldUntil) {
    // A provider-confirmed payment must survive a stock conflict, even for a multiline order.
    if (paymentCaptured) await tx.$executeRaw`SAVEPOINT ago_payment_stock`;
    const stocked = await withAllocations(tx, order.items);
    try {
      await reserveStock(tx, order.tenantId, stocked, order.id);
    } catch (error) {
      if (!(error instanceof InsufficientStockConflict)) throw error;
      if (!paymentCaptured) {
        throw new ConflictException('El pedido ya no tiene unidades suficientes. Revisa el inventario antes de confirmar el pago.');
      }
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT ago_payment_stock`;
      await tx.$executeRaw`RELEASE SAVEPOINT ago_payment_stock`;
      if (order.paymentState !== INVENTORY_REVIEW_STATE) {
        await tx.order.update({
          where: { id: order.id, tenantId: order.tenantId },
          data: { paymentState: INVENTORY_REVIEW_STATE },
        });
        await tx.paymentEvent.create({
          data: { orderId: order.id, status: INVENTORY_REVIEW_STATE, detail: detail?.slice(0, 100) },
        });
      }
      return false;
    }
    if (paymentCaptured) await tx.$executeRaw`RELEASE SAVEPOINT ago_payment_stock`;
    for (const item of stocked) {
      if (item.allocations) {
        await tx.orderItem.update({
          where: { id: item.id },
          data: { allocations: item.allocations },
        });
      }
    }
  } else if (order.stockState === 'none') {
    await consumeStock(tx, order.items);
  }
  await tx.couponRedemption.updateMany({
    where: { orderId: order.id, status: 'HELD' },
    data: { status: 'CONFIRMED' },
  });
  await tx.order.update({
    where: { id: order.id },
    data: {
      status: 'PAID',
      stockState: order.stockState === 'released' ? 'released' : 'sold',
      paymentState: null,
      ...(detail ? { paymentDetail: detail.slice(0, 100) } : {}),
    },
  });
  await tx.paymentEvent.create({
    data: { orderId: order.id, status: 'paid', detail: detail?.slice(0, 100) },
  });
  if (order.channel === 'TIKTOK_LIVE')
    await settleLiveReservation(tx, order.id);
  if (order.conversationId) {
    await tx.conversation.update({
      where: { id: order.conversationId },
      data: { markedAsSale: true },
    });
    await tx.message.create({
      data: {
        conversationId: order.conversationId,
        direction: 'OUTBOUND',
        authorType: 'SYSTEM',
        body: `Pago confirmado · pedido #${order.code} · ${(order.totalCents / 100).toFixed(2)} ${order.currency}`,
      },
    });
  }
  return true;
}

/** Returns reserved or sold units; an unpaid coupon use is freed (paid ones stay counted). */
export async function releaseOrder(
  tx: Prisma.TransactionClient,
  order: SettlementOrder,
  reason: string,
  paymentState?: string,
  refund?: { amountCents: number; reference: string },
): Promise<void> {
  if (order.paymentState === MANUAL_REVIEW_STATE && order.paymentKey) {
    await tx.payment.updateMany({
      where: { tenantId: order.tenantId, orderId: order.id, idempotencyKey: order.paymentKey, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    paymentState ??= 'manual_cancelled';
  }
  if (order.channel === 'TIKTOK_LIVE')
    await releaseLiveOrder(tx, order.id, paymentState === 'expired');
  if (order.stockState === 'held' || order.stockState === 'sold') {
    await restoreStock(tx, order.items);
  }
  await tx.couponRedemption.updateMany({
    where: { orderId: order.id, status: 'HELD' },
    data: { status: 'RELEASED' },
  });
  await tx.order.update({
    where: { id: order.id },
    data: {
      status: 'CANCELLED',
      stockState: order.stockState === 'none' ? 'none' : 'released',
      cancelReason: reason,
      ...(paymentState ? { paymentState } : {}),
      ...(refund ? { paymentDetail: refund.reference, refundCheckAt: null } : {}),
    },
  });
  await tx.paymentEvent.create({
    data: {
      orderId: order.id,
      status: paymentState ?? 'cancelled',
      detail: refund?.reference ?? reason,
      refundedCents: refund?.amountCents,
    },
  });
}
