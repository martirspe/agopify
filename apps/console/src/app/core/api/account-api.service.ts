import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';
import { type MembershipRole } from '../auth/auth-api.service';

export type AccountProfile = {
  id: string;
  email: string;
  fullName: string | null;
  role: MembershipRole;
  business: { name: string };
  memberSince: string;
  activeSessions: number;
  emailVerifiedAt: string | null;
  googleLinked: boolean;
  passwordLoginEnabled: boolean;
};
export type AccountSession = { sessionId: string; device: string; createdAt: string; expiresAt: string; current: boolean };

@Injectable({ providedIn: 'root' })
export class AccountApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/account`;

  /** Last profile read or saved; the console shell and the profile page share it. */
  readonly profile = signal<AccountProfile | null>(null);

  async load(): Promise<AccountProfile> {
    return this.remember(await firstValueFrom(this.http.get<AccountProfile>(`${this.base}/me`)));
  }

  async update(fullName: string): Promise<AccountProfile> {
    return this.remember(
      await firstValueFrom(this.http.patch<AccountProfile>(`${this.base}/me`, { fullName })),
    );
  }

  /** This device stays signed in; every other session is closed. */
  changePassword(currentPassword: string | undefined, newPassword: string, verification?: { challengeId: string; code: string }): Promise<{ revokedSessions: number; notificationSent?: boolean }> {
    return firstValueFrom(
      this.http.post<{ revokedSessions: number }>(`${this.base}/password`, {
        currentPassword,
        newPassword,
        ...verification,
      }),
    );
  }

  requestPasswordCode(): Promise<{ challengeId: string; expiresIn: number; resendAfter: number }> {
    return firstValueFrom(this.http.post<{ challengeId: string; expiresIn: number; resendAfter: number }>(`${this.base}/password/code`, {}));
  }

  revokeOtherSessions(): Promise<{ revokedSessions: number }> {
    return firstValueFrom(
      this.http.post<{ revokedSessions: number }>(`${this.base}/sessions/revoke-others`, {
      }),
    );
  }

  sessions(): Promise<AccountSession[]> { return firstValueFrom(this.http.get<AccountSession[]>(`${this.base}/sessions`)); }
  revokeSession(id: string): Promise<{ revokedSessions: number }> { return firstValueFrom(this.http.delete<{ revokedSessions: number }>(`${this.base}/sessions/${encodeURIComponent(id)}`)); }

  private remember(profile: AccountProfile): AccountProfile {
    this.profile.set(profile);
    return profile;
  }
}
