import type { BillingHistoryItem, BillingPaymentStatus } from '../../core/api/billing-api.service';

export const BILLING_STATUS_LABELS: Record<BillingPaymentStatus, string> = {
  SUCCEEDED: 'Pagado', PENDING: 'Pendiente', FAILED: 'Fallido', CANCELLED: 'Cancelado',
};

export function billingHistoryCsv(items: BillingHistoryItem[]): string {
  const cell = (value: string | number) => {
    const text = String(value);
    const safe = /^[=+\-@\t\r\n]/.test(text) ? `'${text}` : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + [
    ['Referencia', 'Fecha de creación', 'Concepto', 'Estado', 'Importe', 'Moneda', 'Pago de prueba'],
    ...items.map(item => [item.id, item.createdAt, item.description, BILLING_STATUS_LABELS[item.status],
      (item.amountCents / 100).toFixed(2), item.currency, item.simulated ? 'Sí' : 'No']),
  ].map(row => row.map(cell).join(',')).join('\r\n');
}
