import { HttpBackend, HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export type PlatformUser = {
  id: string;
  email: string;
  fullName?: string | null;
  platformRole: 'ADMIN' | 'SUPERADMIN';
  permissions: string[];
};
type Tokens = { accessToken: string; user: PlatformUser };
export type PlatformTenant = {
  id: string;
  name: string;
  slug: string;
  planTier: string;
  planTrial: boolean;
  planExpiresAt: string | null;
  suspendedAt: string | null;
  updatedAt: string;
  planStatus?: string;
};
export type PlatformPayment = {
  id: string;
  tenantId: string;
  provider: string;
  status: string;
  amountCents: number;
  currency: string;
  externalId: string | null;
  planTier: string | null;
  planMonths: number | null;
  createdAt: string;
  tenant: { name: string; slug: string };
};
export type PlatformAudit = {
  id: string;
  actorUserId: string | null;
  action: string;
  targetTenantId: string | null;
  targetUserId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
};
export type PlatformPage<T> = { items: T[]; total: number; page: number; pageSize: number };
export type PlatformDailyCount = { date: string; count: number };
export type PlatformOverview = {
  total: number;
  active: number;
  trials: number;
  expired: number;
  suspended: number;
  expiring: number;
  expirationsByDay?: PlatformDailyCount[];
  registrationsByDay?: PlatformDailyCount[];
};
export type PlatformMember = { role: 'OWNER' | 'ADMIN' | 'AGENT'; user: { id: string; fullName: string | null; email: string; passwordLoginEnabled: boolean; emailVerifiedAt: string | null } };
export type PlatformDetail = PlatformTenant & {
  channels: { id: string; type: string; healthStatus: string }[];
  usage: {
    conversationsUsed: number;
    conversationQuota: number | null;
    productsUsed: number;
    productQuota: number | null;
    seatsUsed: number;
    seatQuota: number | null;
  };
  plans: {
    id: string;
    name: string;
    extendsCurrent: boolean;
    replacesCurrent: boolean;
    periods: { months: number; label: string; expiresAt: string; totalCents: number | null }[];
  }[];
  trial: { planName: string; days: number; expiresAt: string; extendsCurrent: boolean };
};

/** Uses its own transport: merchant interceptors must never attach or refresh business credentials. */
@Injectable({ providedIn: 'root' })
export class PlatformApiService {
  private readonly http = new HttpClient(inject(HttpBackend));
  private readonly base = `${environment.apiBaseUrl}/platform`;
  private token: string | null = null;
  private refreshing: Promise<void> | null = null;
  readonly user = signal<PlatformUser | null>(null);
  can(permission: string) {
    return this.user()?.permissions.includes(permission) ?? false;
  }

  async turnstileSiteKey(): Promise<string | null> {
    const config = await firstValueFrom(
      this.http.get<{ siteKey: string | null }>(`${environment.apiBaseUrl}/turnstile/config`),
    );
    return config.siteKey;
  }

  async login(email: string, password: string, challenge?: string) {
    const result = await firstValueFrom(
      this.http.post<Tokens>(
        `${this.base}/auth/login`,
        { email, password },
        {
          withCredentials: true,
          headers: {
            'X-Requested-With': 'AgopifyConsole',
            ...(challenge ? { 'X-Turnstile-Token': challenge } : {}),
          },
        },
      ),
    );
    this.token = result.accessToken;
    this.user.set(result.user);
  }

  async restore(): Promise<void> {
    this.refreshing ??= firstValueFrom(
      this.http.post<Tokens>(
        `${this.base}/auth/refresh`,
        {},
        { withCredentials: true, headers: { 'X-Requested-With': 'AgopifyConsole' } },
      ),
    )
      .then((result) => {
        this.token = result.accessToken;
        this.user.set(result.user);
      })
      .finally(() => {
        this.refreshing = null;
      });
    return this.refreshing;
  }

  async logout() {
    await firstValueFrom(
      this.http.post(
        `${this.base}/auth/logout`,
        {},
        { withCredentials: true, headers: { 'X-Requested-With': 'AgopifyConsole' } },
      ),
    );
    this.token = null;
    this.user.set(null);
  }

  async request<T>(path: string, body?: unknown, retry = true): Promise<T> {
    if (!this.token) await this.restore();
    try {
      return await firstValueFrom(
        this.http.request<T>(body === undefined ? 'GET' : 'POST', `${this.base}/${path}`, {
          body,
          withCredentials: true,
          headers: { Authorization: `Bearer ${this.token}`, 'X-Requested-With': 'AgopifyConsole' },
        }),
      );
    } catch (error) {
      if (retry && error instanceof HttpErrorResponse && error.status === 401) {
        try {
          await this.restore();
        } catch (refreshError) {
          this.token = null;
          this.user.set(null);
          throw refreshError;
        }
        return this.request<T>(path, body, false);
      }
      throw error;
    }
  }
}

export const platformGuard: CanActivateFn = async () => {
  const api = inject(PlatformApiService);
  const router = inject(Router);
  try {
    await api.request<PlatformUser>('me').then((user) => api.user.set(user));
    return true;
  } catch {
    return router.parseUrl('/platform/login');
  }
};

export function platformError(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 401) return 'La sesión terminó. Vuelve a iniciar sesión en Operaciones.';
    if (error.status === 403) return 'Tu acceso no permite realizar esta operación.';
    const body: unknown = error.error;
    if (body && typeof body === 'object' && 'message' in body && typeof body.message === 'string')
      return body.message;
  }
  return 'No pudimos completar la operación. Revisa la conexión y vuelve a intentarlo.';
}
