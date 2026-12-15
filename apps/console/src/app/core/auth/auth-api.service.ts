import { Injectable, Injector, DestroyRef, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ConsoleAssistantApiService } from '../api/console-assistant-api.service';

export type AuthTokensResponse = {
  accessToken: string;
  refreshToken?: string;
  tenantId: string;
  user: { id: string; email: string; role: string };
};

export type MembershipRole = 'OWNER' | 'ADMIN' | 'AGENT';

export type InvitePreview = {
  businessName: string;
  email: string;
  role: MembershipRole;
};
export type EmailCodeChallenge = {
  challengeId: string;
  expiresIn: number;
  resendAfter: number;
  message: string;
};

const ACCESS_KEY = 'agopify.accessToken';
const REFRESH_KEY = 'agopify.refreshToken';
const SIGNED_OUT_KEY = 'agopify.signedOut';
const TURNSTILE_HEADER = 'X-Turnstile-Token';
const SESSION_REFRESH_TIMEOUT_MS = 12_000;

@Injectable({ providedIn: 'root' })
export class AuthApiService {
  private readonly http = inject(HttpClient);
  private readonly injector = inject(Injector);
  readonly isAuthenticated = signal(false);
  private refreshInFlight: Promise<AuthTokensResponse> | null = null;
  private turnstileConfig: Promise<string | null> | null = null;
  private accessToken: string | null = null;
  private tenantId: string | null = null;
  private generation = 0;
  private channel: BroadcastChannel | null = null;
  private signedOutHere = false;
  readonly options = { withCredentials: true, headers: { 'X-Requested-With': 'AgopifyConsole' } };

  constructor() {
    try {
      if (typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined') {
        this.channel = new BroadcastChannel('agopify.auth');
        this.channel.onmessage = (event: MessageEvent<unknown>) => {
          if (event.data === 'logout' || event.data === 'account-changed') {
            this.clear();
            if (event.data === 'logout') this.markSignedOut();
            // Hard navigation also clears all tenant-owned in-memory feature state.
            window.location.assign('/auth/login');
          }
        };
      }
    } catch {
      /* Storage partitioning can disable cross-tab messaging. */
    }
    inject(DestroyRef).onDestroy(() => this.channel?.close());
  }

  /** Access tokens only live in memory; legacy storage is read only for refresh migration. */
  syncFromStorage(): void {
    this.isAuthenticated.set(Boolean(this.getAccessToken()));
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  getTenantId(): string | null {
    return this.tenantId;
  }

  getRefreshToken(): string | null {
    try {
      return typeof localStorage === 'undefined' ? null : localStorage.getItem(REFRESH_KEY);
    } catch {
      return null;
    }
  }

  /** Turnstile site key for login and sign-up; `null` when the API does not require a challenge. */
  turnstileSiteKey(): Promise<string | null> {
    this.turnstileConfig ??= firstValueFrom(
      this.http.get<{ siteKey: string | null }>(`${environment.apiBaseUrl}/turnstile/config`),
    )
      .then((config) => config.siteKey)
      .catch(() => {
        this.turnstileConfig = null;
        return null;
      });
    return this.turnstileConfig;
  }

  async register(
    payload: {
      email: string;
      password: string;
      fullName: string;
      businessName: string;
      acceptTerms: boolean;
    },
    turnstileToken?: string,
  ): Promise<AuthTokensResponse> {
    const response = await firstValueFrom(
      this.http.post<AuthTokensResponse>(
        `${environment.apiBaseUrl}/auth/register`,
        payload,
        this.challenge(turnstileToken),
      ),
    );
    this.persist(response);
    this.channel?.postMessage('account-changed');
    return response;
  }

  async login(
    payload: {
      email: string;
      password: string;
    },
    turnstileToken?: string,
  ): Promise<AuthTokensResponse> {
    const response = await firstValueFrom(
      this.http.post<AuthTokensResponse>(
        `${environment.apiBaseUrl}/auth/login`,
        payload,
        this.challenge(turnstileToken),
      ),
    );
    this.persist(response);
    this.channel?.postMessage('account-changed');
    return response;
  }

  /**
   * Rotate access+refresh tokens. Single-flight so parallel 401s share one refresh
   * (API revokes the previous refresh token on each successful refresh).
   */
  async refreshSession(explicitSignIn = false): Promise<AuthTokensResponse> {
    if (!explicitSignIn && this.signedOut()) throw new Error('Session ended');
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    const generation = this.generation;
    const deadline = Date.now() + SESSION_REFRESH_TIMEOUT_MS;
    const lockWait = new AbortController();
    const rotate = () => {
      if (generation !== this.generation) throw new Error('Session changed');
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error('Session refresh timed out');
      return firstValueFrom(
        this.http.post<AuthTokensResponse>(
          `${environment.apiBaseUrl}/auth/refresh`,
          { refreshToken: this.getRefreshToken() ?? undefined },
          this.options,
        ).pipe(timeout(remaining)),
      ).then((response) => {
        if (generation !== this.generation) throw new Error('Session changed');
        this.persist(response);
        return response;
      });
    };
    // Cookies are shared across tabs: serialize rotations across the entire console origin.
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    const lockTimer = locks ? setTimeout(() => lockWait.abort(), SESSION_REFRESH_TIMEOUT_MS) : undefined;
    this.refreshInFlight = (
      locks ? locks.request('agopify.refresh', { signal: lockWait.signal }, rotate) : rotate()
    ).finally(() => {
      clearTimeout(lockTimer);
      this.refreshInFlight = null;
    });

    return this.refreshInFlight;
  }

  /** Business and email behind an invitation link, before creating the account. */
  previewInvite(token: string): Promise<InvitePreview> {
    return firstValueFrom(
      this.http.get<InvitePreview>(
        `${environment.apiBaseUrl}/team/invites/accept/${encodeURIComponent(token)}`,
      ),
    );
  }

  async acceptInvite(
    token: string,
    payload: { fullName: string; password: string; acceptTerms: boolean },
    turnstileToken?: string,
  ): Promise<AuthTokensResponse> {
    const response = await firstValueFrom(
      this.http.post<AuthTokensResponse>(
        `${environment.apiBaseUrl}/team/invites/accept/${encodeURIComponent(token)}`,
        payload,
        this.challenge(turnstileToken),
      ),
    );
    this.persist(response);
    this.channel?.postMessage('account-changed');
    return response;
  }

  /** Role in the current business, read from the access token (the API enforces it anyway). */
  role(): MembershipRole | null {
    const token = this.getAccessToken();
    const payload = token?.split('.')[1];
    if (!payload) return null;
    try {
      const json = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as {
        membershipRole?: string;
      };
      return json.membershipRole === 'OWNER' ||
        json.membershipRole === 'ADMIN' ||
        json.membershipRole === 'AGENT'
        ? json.membershipRole
        : null;
    } catch {
      return null;
    }
  }

  isManager(): boolean {
    const role = this.role();
    return role === 'OWNER' || role === 'ADMIN';
  }

  /**
   * Clears this device at once; the returned promise settles when the API has revoked the
   * refresh token (or after a short timeout), so callers can await it before a hard navigation.
   */
  logout(): Promise<void> {
    const refreshToken = this.getRefreshToken();
    this.clear();
    this.markSignedOut();
    this.channel?.postMessage('logout');
    try {
      this.injector.get(ConsoleAssistantApiService).clearLocal();
    } catch {
      /* store may be unavailable during teardown */
    }
    return firstValueFrom(
      this.http
        .post<void>(
          `${environment.apiBaseUrl}/auth/logout`,
          { refreshToken: refreshToken ?? undefined },
          this.options,
        )
        .pipe(timeout(3000)),
    ).catch(() => undefined);
  }

  private challenge(token?: string) {
    return {
      ...this.options,
      headers: { ...this.options.headers, ...(token ? { [TURNSTILE_HEADER]: token } : {}) },
    };
  }

  private persist(response: AuthTokensResponse): void {
    this.accessToken = response.accessToken;
    this.tenantId = response.tenantId;
    this.signedOutHere = false;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(ACCESS_KEY);
        localStorage.removeItem(REFRESH_KEY);
        localStorage.removeItem(SIGNED_OUT_KEY);
      }
    } catch {
      /* Session cookies and in-memory access do not require browser storage. */
    }
    this.isAuthenticated.set(true);
  }

  private clear(): void {
    this.generation++;
    this.accessToken = null;
    this.tenantId = null;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(ACCESS_KEY);
        localStorage.removeItem(REFRESH_KEY);
      }
    } catch {
      /* Storage can be disabled. */
    }
    this.isAuthenticated.set(false);
  }

  async ensureSession(): Promise<boolean> {
    if (this.signedOut()) return false;
    if (this.accessToken) return true;
    try {
      await this.refreshSession();
      return true;
    } catch {
      return false;
    }
  }

  private signedOut(): boolean {
    try {
      return (
        this.signedOutHere ||
        (typeof localStorage !== 'undefined' && localStorage.getItem(SIGNED_OUT_KEY) === '1')
      );
    } catch {
      return this.signedOutHere;
    }
  }

  private markSignedOut(): void {
    this.signedOutHere = true;
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(SIGNED_OUT_KEY, '1');
    } catch {
      /* Keep the intent in memory when storage is disabled. */
    }
  }

  config(): Promise<{ google: boolean; email: boolean }> {
    return firstValueFrom(
      this.http.get<{ google: boolean; email: boolean }>(`${environment.apiBaseUrl}/auth/config`),
    );
  }

  requestLoginCode(email: string, token?: string): Promise<EmailCodeChallenge> {
    return firstValueFrom(
      this.http.post<EmailCodeChallenge>(
        `${environment.apiBaseUrl}/auth/login-code/request`,
        { email },
        this.challenge(token),
      ),
    );
  }

  async verifyLoginCode(challengeId: string, code: string, token?: string): Promise<void> {
    const response = await firstValueFrom(
      this.http.post<AuthTokensResponse>(
        `${environment.apiBaseUrl}/auth/login-code/verify`,
        { challengeId, code },
        this.challenge(token),
      ),
    );
    this.persist(response);
    this.notifyAccountChange();
  }

  requestRegisterCode(
    payload: { fullName: string; businessName: string; email: string; acceptTerms: boolean },
    token?: string,
  ): Promise<EmailCodeChallenge> {
    return firstValueFrom(
      this.http.post<EmailCodeChallenge>(
        `${environment.apiBaseUrl}/auth/register-code/request`,
        payload,
        this.challenge(token),
      ),
    );
  }

  async verifyRegisterCode(challengeId: string, code: string, token?: string): Promise<void> {
    const response = await firstValueFrom(
      this.http.post<AuthTokensResponse>(
        `${environment.apiBaseUrl}/auth/register-code/verify`,
        { challengeId, code },
        this.challenge(token),
      ),
    );
    this.persist(response);
    this.notifyAccountChange();
  }

  requestVerificationCode(): Promise<EmailCodeChallenge> {
    return firstValueFrom(
      this.http.post<EmailCodeChallenge>(
        `${environment.apiBaseUrl}/auth/verification/code/request`,
        {},
      ),
    );
  }
  verifyVerificationCode(challengeId: string, code: string): Promise<{ message: string }> {
    return firstValueFrom(
      this.http.post<{ message: string }>(
        `${environment.apiBaseUrl}/auth/verification/code/verify`,
        { challengeId, code },
      ),
    );
  }

  requestReset(email: string, token?: string): Promise<{ message: string }> {
    return firstValueFrom(
      this.http.post<{ message: string }>(
        `${environment.apiBaseUrl}/auth/forgot-password`,
        { email },
        this.challenge(token),
      ),
    );
  }

  resetPassword(token: string, password: string, challenge?: string): Promise<{ message: string }> {
    return firstValueFrom(
      this.http.post<{ message: string }>(
        `${environment.apiBaseUrl}/auth/reset-password`,
        { token, password },
        this.challenge(challenge),
      ),
    );
  }

  verifyEmail(token: string): Promise<{ message: string }> {
    return firstValueFrom(
      this.http.post<{ message: string }>(`${environment.apiBaseUrl}/auth/verify-email`, { token }),
    );
  }

  resendVerification(): Promise<{ message: string }> {
    return firstValueFrom(
      this.http.post<{ message: string }>(`${environment.apiBaseUrl}/auth/verification/resend`, {}),
    );
  }

  async googleStart(
    payload: { businessName?: string; fullName?: string; acceptTerms?: boolean } = {},
    token?: string,
  ): Promise<void> {
    const { url } = await firstValueFrom(
      this.http.post<{ url: string }>(
        `${environment.apiBaseUrl}/auth/google/${payload.businessName ? 'register' : 'start'}`,
        payload,
        this.challenge(token),
      ),
    );
    window.location.assign(url);
  }

  notifyAccountChange(): void {
    this.channel?.postMessage('account-changed');
  }

  async linkGoogle(): Promise<void> {
    const { url } = await firstValueFrom(
      this.http.post<{ url: string }>(
        `${environment.apiBaseUrl}/auth/google/link`,
        {},
        this.options,
      ),
    );
    window.location.assign(url);
  }
}
