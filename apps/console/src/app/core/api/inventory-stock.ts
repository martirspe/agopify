import type { InventoryRow } from './catalog-api.service';

export function isLowStock(row: InventoryRow): boolean {
  return !row.stockUnlimited && (row.stockQty ?? 0) <= 3;
}
