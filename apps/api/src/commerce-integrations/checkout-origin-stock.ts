import type { Prisma } from '@prisma/client';
import { reservedLine } from '../live/live-reservations';
import {
  activeDraftHold,
  stockAllocationSnapshot,
  type StockLine,
} from '../orders/stock';

export type CheckoutSelection = {
  productId: string;
  variantId: string | null;
  quantity: number;
  unitCents: number;
  currency: string;
};

export type OriginStock = CheckoutSelection & {
  combinationKey: string | null;
  reported: number | null;
};

export type VerifiedCheckoutOrigin = {
  sourceId: string;
  sourceRevision: Date;
  integrationId: string;
  integrationRevision: Date;
  selections: OriginStock[];
};

export type CheckoutStockEvidence = Omit<VerifiedCheckoutOrigin, 'selections'> & {
  selections: Array<CheckoutSelection | OriginStock>;
};

export function checkoutHeldItems(
  tx: Prisma.TransactionClient, tenantId: string, productId: string, orderId?: string,
) {
  return tx.orderItem.findMany({
    where: {
      order: {
        tenantId,
        OR: [
          { stockState: 'held' },
          { ...activeDraftHold(tenantId, new Date()), id: { not: orderId } },
        ],
      },
      OR: [{ productId }, { allocations: { array_contains: [{ productId }] } }],
    },
    select: { productId: true, variantId: true, quantity: true, allocations: true, order: { select: { stockState: true } } },
  });
}

export function checkoutLiveHolds(tx: Prisma.TransactionClient, tenantId: string, productId: string) {
  return tx.liveReservation.findMany({
    where: {
      tenantId, status: 'PENDING', orderId: null,
      OR: [{ offer: { tenantId, productId } },
        { line: { path: ['allocations'], array_contains: [{ productId }] } }],
    },
    select: { line: true },
  });
}

type LocalStock = {
  stockUnlimited: boolean;
  stockQty: number | null;
  variants: Array<{ id: string; stockQty: number | null }>;
};

export function checkoutOriginQuantities(
  productId: string,
  local: LocalStock,
  selections: Array<CheckoutSelection | OriginStock>,
  heldItems: Array<StockLine & { order?: { stockState: string } }>,
  liveHolds: Array<{ line: Prisma.JsonValue }>,
): number[] | null {
  const trackedVariants = new Set(local.variants.filter(({ stockQty }) => stockQty != null).map(({ id }) => id));
  const held = new Map<string | null, number>();
  const drafts = new Map<string | null, number>();
  for (const line of [...heldItems, ...liveHolds.map(({ line }) => reservedLine(line))]) {
    const pieces = stockAllocationSnapshot(line.allocations);
    const variantId = !pieces && line.variantId && trackedVariants.has(line.variantId) ? line.variantId : null;
    const quantity = pieces
      ? pieces.filter((piece) => piece.productId === productId).reduce((sum, piece) => sum + piece.quantity, 0)
      : line.productId === productId ? line.quantity : 0;
    held.set(variantId, (held.get(variantId) ?? 0) + quantity);
    // Draft holds are logical. Ordinary holds already reduced the local projection.
    if ('order' in line && line.order?.stockState === 'none') {
      drafts.set(variantId, (drafts.get(variantId) ?? 0) + quantity);
    }
  }

  const capacity = new Map<string | null, number>();
  const stockKeys: Array<string | null> = [];
  for (const selection of selections) {
    const variant = local.variants.find(({ id }) => id === selection.variantId);
    if (selection.productId !== productId || (selection.variantId && !variant)) return null;
    const stockKey = variant?.stockQty != null ? variant.id : null;
    const heldQuantity = held.get(stockKey) ?? 0;
    const localStock = variant?.stockQty ?? (local.stockUnlimited ? null : local.stockQty);
    const reported = 'reported' in selection ? selection.reported : undefined;
    if (reported === null && (localStock != null || heldQuantity > 0)) return null;
    if (reported != null && (!Number.isSafeInteger(reported) || reported < 0)) return null;
    const remoteBalance = reported == null ? Infinity : reported - heldQuantity;
    const localBalance = localStock == null ? Infinity : localStock - (drafts.get(stockKey) ?? 0);
    const balance = Math.max(0, Math.min(remoteBalance, localBalance));
    capacity.set(stockKey, Math.min(capacity.get(stockKey) ?? Infinity, balance));
    stockKeys.push(stockKey);
  }
  return selections.map(({ quantity }, index) => {
    const key = stockKeys[index];
    const balance = capacity.get(key)!;
    const available = Math.min(balance, quantity);
    capacity.set(key, balance - available);
    return available;
  });
}
