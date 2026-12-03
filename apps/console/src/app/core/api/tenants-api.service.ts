import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom, Subject } from 'rxjs';
import { environment } from '../../../environments/environment';
import type { ProductKind } from './catalog-api.service';

export type BusinessSetup = {
  offerKind: ProductKind | null;
  canManage: boolean;
  hasPhysicalProducts: boolean;
  hasBookableService: boolean;
  hasOpenSlot: boolean;
  hasPendingBooking: boolean;
};

export type TenantDto = {
  id: string;
  name: string;
  slug: string;
  country: string;
  currency: string;
  planTier: string;
  createdAt: string;
  updatedAt: string;
};

export type UpdateTenantPayload = Partial<{
  name: string;
  country: string;
  currency: string;
}>;

@Injectable({ providedIn: 'root' })
export class TenantsApiService {
  private readonly http = inject(HttpClient);
  private readonly setupChanged = new Subject<void>();
  readonly setupChanges = this.setupChanged.asObservable();
  private readonly base = `${environment.apiBaseUrl}/tenants/me`;

  getSetup() {
    return this.http.get<BusinessSetup>(`${this.base}/setup`);
  }

  async chooseOffer(offerKind: ProductKind): Promise<void> {
    await firstValueFrom(this.http.patch(`${this.base}/setup`, { offerKind }));
    this.notifySetupChanged();
  }

  notifySetupChanged(): void {
    this.setupChanged.next();
  }

  getMe(): Promise<TenantDto> {
    return firstValueFrom(this.http.get<TenantDto>(this.base));
  }

  updateMe(payload: UpdateTenantPayload): Promise<TenantDto> {
    return firstValueFrom(this.http.patch<TenantDto>(this.base, payload));
  }
}
