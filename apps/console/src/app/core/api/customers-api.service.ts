import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { environment } from '../../../environments/environment';

export interface CustomerSummary {
  key: string;
  conversationId: string | null;
  latestOrderId: string | null;
  name: string | null;
  phones: string[];
  emails: string[];
  channels: string[];
  lastActivityAt: string;
  orderCount: number;
  paidOrderCount: number;
  totals: { currency: string; totalCents: number }[];
}

export interface CustomerDetail extends CustomerSummary {
  conversations: { id: string; channel: string; lastInboundAt: string | null }[];
  orders: { id: string; code: string; status: string; totalCents: number; currency: string; createdAt: string }[];
}

export interface CustomersPageResult {
  items: CustomerSummary[];
  total: number;
  page: number;
  pageSize: number;
}

@Injectable({ providedIn: 'root' })
export class CustomersApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/customers`;

  list(filters: { query: string; segment: string; page: number; channel: string; sort: string; direction: string }) {
    let params = new HttpParams().set('q', filters.query).set('segment', filters.segment).set('page', filters.page)
      .set('sort', filters.sort).set('direction', filters.direction);
    if (filters.channel) params = params.set('channel', filters.channel);
    return this.http.get<CustomersPageResult>(this.base, { params });
  }

  get(key: string) {
    return this.http.get<CustomerDetail>(`${this.base}/${encodeURIComponent(key)}`);
  }

  create(input: { name: string; phone?: string; email?: string }) {
    return this.http.post<CustomerSummary>(this.base, input);
  }
}
