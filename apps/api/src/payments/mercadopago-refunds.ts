import type { MercadoPagoOrder } from './mercadopago.client';

export function cents(value: unknown): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(value));
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

/** The provider returns a snapshot. Only final refunds contribute to its cumulative amount. */
export function refundCents(
  order: MercadoPagoOrder,
  total: number,
): number | null {
  const partial =
    order.status_detail === 'partially_refunded' ||
    order.status === 'partially_refunded';
  const terminal = ['refunded', 'charged_back', 'chargeback'].includes(
    order.status,
  );
  const reversed =
    terminal ||
    (order.status === 'processed' && order.status_detail === 'refunded');
  if (!reversed && !partial) return null;
  if (
    partial &&
    !['processed', 'refunded', 'partially_refunded'].includes(order.status)
  )
    return null;

  const refunds = order.transactions?.refunds;
  let amount =
    order.total_refunded_amount === undefined
      ? null
      : cents(order.total_refunded_amount);
  if (order.total_refunded_amount !== undefined && amount === null) return null;
  if (refunds !== undefined) {
    if (!Array.isArray(refunds)) return null;
    const confirmed = new Map<string, number>();
    for (const refund of refunds) {
      if (
        !refund ||
        !['processed', 'approved', 'refunded'].includes(refund.status)
      )
        continue;
      const value = cents(refund.amount);
      if (!value || typeof refund.id !== 'string' || !refund.id.trim())
        return null;
      if (confirmed.has(refund.id) && confirmed.get(refund.id) !== value)
        return null;
      confirmed.set(refund.id, value);
    }
    const sum = [...confirmed.values()].reduce((acc, value) => acc + value, 0);
    if (amount !== null && amount !== sum) return null;
    amount = sum;
  }
  if (amount === null && terminal && !partial) return total;
  if (!amount || amount > total || (partial && amount === total)) return null;
  return amount;
}
