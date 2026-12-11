import type { ParamMap } from '@angular/router';
import type { OrderStatus } from '../../core/api/orders-api.service';

export const ORDER_COLUMNS = [
  { id: 'date', label: 'Fecha' },
  { id: 'customer', label: 'Cliente' },
  { id: 'channel', label: 'Canal' },
  { id: 'total', label: 'Total' },
  { id: 'payment', label: 'Pago' },
  { id: 'status', label: 'Estado del pedido' },
  { id: 'items', label: 'Artículos' },
  { id: 'delivery', label: 'Entrega' },
] as const;

export type OrderColumn = typeof ORDER_COLUMNS[number]['id'];

export const ORDER_FACETS = {
  canal: { label: 'Canal', icon: 'network', options: [
    { value: 'WEB', label: 'Tienda web' }, { value: 'WHATSAPP', label: 'WhatsApp' },
    { value: 'INSTAGRAM', label: 'Instagram' }, { value: 'MANUAL', label: 'Manual' },
    { value: 'TIKTOK_LIVE', label: 'TikTok LIVE' },
  ] },
  pago: { label: 'Estado del pago', icon: 'creditCard', options: [
    { value: 'SUCCEEDED', label: 'Pagado' }, { value: 'PENDING', label: 'Pendiente' },
    { value: 'manual_review', label: 'En revisión' }, { value: 'FAILED', label: 'Fallido' },
    { value: 'CANCELLED', label: 'Cancelado' }, { value: 'none', label: 'Sin registro' },
  ] },
  entrega: { label: 'Forma de entrega', icon: 'truck', options: [
    { value: 'PICKUP', label: 'Recojo' }, { value: 'OLVA', label: 'Olva' },
    { value: 'SHALOM', label: 'Shalom' }, { value: 'none', label: 'Sin entrega registrada' },
  ] },
} as const;

export type OrderFacet = keyof typeof ORDER_FACETS;
export const ORDER_FACET_KEYS = Object.keys(ORDER_FACETS) as OrderFacet[];
export type OrderFacets = Partial<Record<OrderFacet, string>>;

export function readOrderFacets(params: ParamMap): OrderFacets {
  const facets: OrderFacets = {};
  for (const key of ORDER_FACET_KEYS) {
    const value = params.get(key);
    if (value && ORDER_FACETS[key].options.some(option => option.value === value)) facets[key] = value;
  }
  return facets;
}

export function orderCsv(rows: readonly (readonly (string | number)[])[]): string {
  return rows.map(row => row.map(value => {
    const safe = typeof value === 'string' && /^[\s\uFEFF]*[=+@-]|^[\t\r\n]/u.test(value) ? "'" + value : String(value);
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n');
}

export type OrderListState = {
  tab: 'new' | 'all';
  query: string;
  status: OrderStatus | 'ALL';
};

const STATUSES: readonly string[] = ['DRAFT', 'PENDING_PAYMENT', 'PAID', 'FULFILLING', 'SHIPPED', 'COMPLETED', 'CANCELLED'];

export function readOrderList(params: ParamMap): OrderListState {
  const status = params.get('estado');
  return {
    tab: params.get('pestana') === 'todos' ? 'all' : 'new',
    query: (params.get('q') ?? '').slice(0, 200),
    status: status && STATUSES.includes(status) ? status as OrderStatus : 'ALL',
  };
}
