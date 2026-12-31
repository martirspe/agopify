import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

/** Units of a set piece taken for one order line. */
export type Allocation = { productId: string; quantity: number };

export type StockLine = {
  productId: string | null;
  variantId: string | null;
  quantity: number;
  /** Snapshot of the set pieces taken at reservation (OrderItem.allocations). */
  allocations?: Prisma.JsonValue | Allocation[] | null;
};

export function stockAllocationSnapshot(
  value: StockLine['allocations'],
): Allocation[] | null {
  if (!Array.isArray(value)) return null;
  const rows = (value as unknown[]).filter(
    (row): row is Allocation =>
      typeof row === 'object' &&
      row !== null &&
      typeof (row as Allocation).productId === 'string' &&
      Number.isInteger((row as Allocation).quantity) &&
      (row as Allocation).quantity > 0,
  );
  return rows.length ? rows : null;
}

/**
 * Lines of products sold as sets become their pieces. A stored snapshot wins over the
 * current recipe so a set edited after the sale returns exactly what was taken.
 */
export async function withAllocations<T extends StockLine>(
  tx: Prisma.TransactionClient,
  lines: T[],
): Promise<Array<T & { allocations: Allocation[] | null }>> {
  const pending = lines.filter(
    (line) => line.productId && !stockAllocationSnapshot(line.allocations),
  );
  const recipes = pending.length
    ? await tx.productComponent.findMany({
        where: { setId: { in: pending.map((line) => line.productId as string) } },
        select: { setId: true, componentId: true, quantity: true },
        orderBy: { componentId: 'asc' },
      })
    : [];
  return lines.map((line) => {
    const stored = stockAllocationSnapshot(line.allocations);
    if (stored) return { ...line, allocations: stored };
    const pieces = recipes.filter((row) => row.setId === line.productId);
    return {
      ...line,
      allocations: pieces.length
        ? pieces.map((row) => ({ productId: row.componentId, quantity: row.quantity * line.quantity }))
        : null,
    };
  });
}

/** Set lines are replaced by one product-level line per piece. */
async function expand(tx: Prisma.TransactionClient, lines: StockLine[]): Promise<StockLine[]> {
  return (await withAllocations(tx, lines)).flatMap((line): StockLine[] =>
    line.allocations
      ? line.allocations.map((a) => ({ productId: a.productId, variantId: null, quantity: a.quantity }))
      : [line],
  );
}

/**
 * Stock lives on the variant when the variant tracks it, otherwise on the product.
 * Products with `stockUnlimited` are never tracked.
 */
async function target(
  tx: Prisma.TransactionClient,
  line: StockLine,
  tenantId?: string,
) {
  if (!line.productId) return null;
  const product = await tx.product.findUnique({
    where: { id: line.productId, tenantId },
    select: { id: true, stockUnlimited: true, stockQty: true },
  });
  if (!product) return null;
  if (line.variantId) {
    const variant = await tx.productVariant.findFirst({
      where: { id: line.variantId, productId: product.id },
      select: { id: true, stockQty: true },
    });
    if (variant?.stockQty != null) return { kind: 'variant' as const, id: variant.id };
  }
  if (product.stockUnlimited) return null;
  return product.stockQty != null ? { kind: 'product' as const, id: product.id } : null;
}

export function activeDraftHold(
  tenantId: string,
  now: Date,
): Prisma.OrderWhereInput {
  return {
    tenantId,
    stockState: 'none',
    status: { in: ['DRAFT', 'PENDING_PAYMENT'] },
    archivedAt: null,
    draftHoldUntil: { gt: now },
  };
}

export async function lockStockProducts(
  tx: Prisma.TransactionClient,
  tenantId: string,
  productIds: string[],
) {
  if (!productIds.length) return;
  await tx.$queryRaw`SELECT id FROM "Product" WHERE "tenantId" = ${tenantId} AND id IN (${Prisma.join(productIds)}) ORDER BY id FOR NO KEY UPDATE`;
}

export class InsufficientStockConflict extends ConflictException {
  constructor() {
    super('No quedan suficientes unidades. Actualiza tu carrito.');
  }
}

/** Atomically takes units while preserving other orders' active draft holds. */
export async function reserveStock(
  tx: Prisma.TransactionClient,
  tenantId: string,
  lines: StockLine[],
  settlingOrderId?: string,
) {
  const expanded = await expand(tx, lines);
  const productIds = [
    ...new Set(expanded.flatMap(({ productId }) => (productId ? [productId] : []))),
  ];
  if (!productIds.length) return;
  await lockStockProducts(tx, tenantId, productIds);
  const holds = await tx.orderItem.findMany({
    where: {
      order: {
        ...activeDraftHold(tenantId, new Date()),
        ...(settlingOrderId ? { id: { not: settlingOrderId } } : {}),
      },
      OR: [
        { productId: { in: productIds } },
        ...productIds.map((productId) => ({
          allocations: { array_contains: [{ productId }] },
        })),
      ],
    },
    select: { productId: true, variantId: true, quantity: true, allocations: true },
  });
  const heldByTarget = new Map<string, number>();
  for (const hold of holds) {
    const pieces = stockAllocationSnapshot(hold.allocations);
    const heldLines = pieces
      ? pieces.map(({ productId, quantity }) => ({
          productId,
          quantity,
          variantId: null,
        }))
      : [hold];
    for (const line of heldLines) {
      if (!line.productId || !productIds.includes(line.productId)) continue;
      const where = await target(tx, line, tenantId);
      if (!where) continue;
      const key = `${where.kind}:${where.id}`;
      heldByTarget.set(key, (heldByTarget.get(key) ?? 0) + line.quantity);
    }
  }
  for (const line of expanded) {
    const where = await target(tx, line, tenantId);
    if (!where) continue;
    const held = heldByTarget.get(`${where.kind}:${where.id}`) ?? 0;
    const condition = { id: where.id, stockQty: { gte: line.quantity + held } };
    const data = { stockQty: { decrement: line.quantity } };
    const { count } =
      where.kind === 'variant'
        ? await tx.productVariant.updateMany({ where: condition, data })
        : await tx.product.updateMany({ where: condition, data });
    if (count === 0) {
      throw new InsufficientStockConflict();
    }
  }
}

export async function restoreStock(tx: Prisma.TransactionClient, lines: StockLine[]) {
  for (const line of await expand(tx, lines)) {
    const where = await target(tx, line);
    if (!where) continue;
    const data = { stockQty: { increment: line.quantity } };
    if (where.kind === 'variant') {
      await tx.productVariant.update({ where: { id: where.id }, data });
    } else {
      await tx.product.update({ where: { id: where.id }, data });
    }
  }
}

/** For orders paid without a prior reservation (agent or manual): never below zero. */
export async function consumeStock(tx: Prisma.TransactionClient, lines: StockLine[]) {
  for (const line of await expand(tx, lines)) {
    const where = await target(tx, line);
    if (!where) continue;
    if (where.kind === 'variant') {
      await tx.$executeRaw`UPDATE "ProductVariant" SET "stockQty" = GREATEST("stockQty" - ${line.quantity}, 0) WHERE "id" = ${where.id}`;
    } else {
      await tx.$executeRaw`UPDATE "Product" SET "stockQty" = GREATEST("stockQty" - ${line.quantity}, 0) WHERE "id" = ${where.id}`;
    }
  }
}
