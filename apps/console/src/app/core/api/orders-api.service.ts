import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom, Subject, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { ProductDto, ProductMediaDto } from './catalog-api.service';

export type OrderStatus =
  | 'DRAFT'
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'FULFILLING'
  | 'SHIPPED'
  | 'COMPLETED'
  | 'CANCELLED';

export type OrderListScope = 'orders' | 'drafts' | 'abandoned';

export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';

export type CustomOrderItem = {
  taxable: boolean;
  physical: boolean;
  weightGrams?: number;
};

export type OrderItemDto = {
  id: string;
  productId: string | null;
  variantId: string | null;
  title: string;
  quantity: number;
  unitCents: number;
  totalCents: number;
  product: { kind: 'PRODUCT' | 'SERVICE' } | null;
  fulfillment?: { customItem?: CustomOrderItem } | null;
};

export type PaymentDto = {
  id: string;
  status: PaymentStatus;
  provider: string;
  amountCents: number;
  currency: string;
  checkoutUrl: string | null;
  externalId: string | null;
  rawPayload?: { bank?: string; lastDigits?: string } | null;
  createdAt: string;
};

export type OrderDelivery = {
  mode: 'OLVA' | 'SHALOM' | 'PICKUP';
  label: string;
  address: string | null;
  district: string | null;
  province: string | null;
  department: string | null;
  reference: string | null;
  eta: string | null;
};

export type OrderDto = {
  id: string;
  code: string;
  internalNote?: { text: string } | null;
  shippingCents?: number;
  discountCents?: number;
  archivedAt?: string | null;
  preparationStartedAt?: string | null;
  shippedAt?: string | null;
  completedAt?: string | null;
  status: OrderStatus;
  channel: string;
  paymentState?: string | null;
  refundedCents?: number;
  expiresAt?: string | null;
  delivery: OrderDelivery | null;
  /** Buyer's preferred date for the services; the merchant confirms it in the chat. */
  serviceNote: string | null;
  trackingCode: string | null;
  currency: string;
  totalCents: number;
  customerName: string | null;
  customerPhone: string | null;
  conversationId: string | null;
  createdAt: string;
  updatedAt: string;
  items: OrderItemDto[];
  payments: PaymentDto[];
  conversation: {
    id: string;
    contactName: string | null;
    contactPhone: string | null;
    channel: { type: string; displayName: string | null };
  } | null;
};

export type CreateOrderPayload = {
  conversationId?: string;
  customerName?: string;
  customerPhone?: string;
  currency?: string;
  items: Array<{
    productId?: string;
    title: string;
    quantity: number;
    unitCents: number;
    customItem?: CustomOrderItem;
  }>;
  createPaymentLink?: boolean;
  sendLinkToChat?: boolean;
};

export type ProductOption = {
  id: string;
  name: string;
  basePriceCents: number;
  currency: string;
  isAvailable: boolean;
  sku?: string | null;
  stockQty?: number | null;
  stockUnlimited?: boolean;
  categories?: string[];
  collections?: ProductDto['collections'];
  kind?: ProductDto['kind'];
  variants?: ProductDto['variants'];
  tags?: string[];
  vendor?: string | null;
  media?: ProductMediaDto[];
};

@Injectable({ providedIn: 'root' })
export class OrdersApiService {
  private readonly http = inject(HttpClient);
  private readonly ordersChanged = new Subject<void>();
  readonly orderChanges = this.ordersChanged.asObservable();

  countNew() {
    return this.http.get<{ count: number }>(`${environment.apiBaseUrl}/orders/new-count`);
  }

  list(filters?: { status?: OrderStatus; tab?: 'new' | 'all'; q?: string; scope?: OrderListScope; hideArchived?: boolean }) {
    let params = new HttpParams();
    if (filters?.status) params = params.set('status', filters.status);
    if (filters?.tab) params = params.set('tab', filters.tab);
    if (filters?.q) params = params.set('q', filters.q);
    if (filters?.scope) params = params.set('scope', filters.scope);
    if (filters?.hideArchived) params = params.set('hideArchived', 'true');
    return firstValueFrom(
      this.http.get<OrderDto[]>(`${environment.apiBaseUrl}/orders`, { params }),
    );
  }

  setInternalNote(orderId: string, text: string) {
    return firstValueFrom(
      this.http.patch<{ text: string }>(`${environment.apiBaseUrl}/orders/${orderId}/internal-note`, { text }),
    );
  }

  setArchived(orderId: string, archived: boolean) {
    return firstValueFrom(
      this.http.patch<OrderDto>(`${environment.apiBaseUrl}/orders/${orderId}/archive`, { archived })
        .pipe(tap(() => this.ordersChanged.next())),
    );
  }

  get(orderId: string) {
    return firstValueFrom(
      this.http.get<OrderDto>(`${environment.apiBaseUrl}/orders/${orderId}`),
    );
  }

  create(payload: CreateOrderPayload) {
    return firstValueFrom(
      this.http.post<OrderDto>(`${environment.apiBaseUrl}/orders`, payload)
        .pipe(tap(() => this.ordersChanged.next())),
    );
  }

  createPaymentLink(orderId: string, sendLinkToChat = false) {
    return firstValueFrom(
      this.http.post<OrderDto>(
        `${environment.apiBaseUrl}/orders/${orderId}/payment-link`,
        { sendLinkToChat },
      ).pipe(tap(() => this.ordersChanged.next())),
    );
  }

  updateStatus(orderId: string, status: OrderStatus, trackingCode?: string) {
    return firstValueFrom(
      this.http.patch<OrderDto>(
        `${environment.apiBaseUrl}/orders/${orderId}/status`,
        trackingCode ? { status, trackingCode } : { status },
      ).pipe(tap(() => this.ordersChanged.next())),
    );
  }

  refundUnavailableInventory(orderId: string) {
    return firstValueFrom(
      this.http.post<OrderDto>(`${environment.apiBaseUrl}/orders/${orderId}/inventory-refund`, {})
        .pipe(tap(() => this.ordersChanged.next())),
    );
  }

  reconcileInventoryRefund(orderId: string) {
    return firstValueFrom(
      this.http.post<OrderDto>(`${environment.apiBaseUrl}/orders/${orderId}/inventory-refund/reconcile`, {})
        .pipe(tap(() => this.ordersChanged.next())),
    );
  }

  refundRemainingInventory(orderId: string, expectedRefundedCents: number) {
    return firstValueFrom(
      this.http.post<OrderDto>(
        `${environment.apiBaseUrl}/orders/${orderId}/inventory-refund/remaining`,
        { expectedRefundedCents },
      ).pipe(tap(() => this.ordersChanged.next())),
    );
  }

  /** Re-reads the Mercado Pago order (`ORD…`) and applies its result to the order. */
  reconcile(orderId: string, providerOrderId?: string) {
    return firstValueFrom(
      this.http.post<{ reference: string; providerStatus: string; detail: string | null }>(
        `${environment.apiBaseUrl}/orders/${orderId}/reconcile`,
        providerOrderId ? { providerOrderId } : {},
      ).pipe(tap(() => this.ordersChanged.next())),
    );
  }

  emailPreview(orderId: string) {
    return firstValueFrom(
      this.http.get<{ subject: string; html: string; status: string }>(
        `${environment.apiBaseUrl}/orders/${orderId}/email-preview`,
      ),
    );
  }

  getPaymentProvider() {
    return firstValueFrom(
      this.http.get<{
        provider: string;
        mockMode: boolean;
        configured: boolean;
      }>(`${environment.apiBaseUrl}/payments/provider`),
    );
  }

  simulatePayment(paymentId: string) {
    return firstValueFrom(
      this.http.post(
        `${environment.apiBaseUrl}/payments/${paymentId}/simulate`,
        {},
      ).pipe(tap(() => this.ordersChanged.next())),
    );
  }

  listProducts() {
    return firstValueFrom(
      this.http.get<ProductOption[]>(
        `${environment.apiBaseUrl}/catalog/products`,
      ),
    );
  }
}
