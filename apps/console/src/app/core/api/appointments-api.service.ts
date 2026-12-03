import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom, type Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import { TenantsApiService } from './tenants-api.service';

export type AppointmentTimeSlot = {
  id: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
};

export type AppointmentSlot = AppointmentTimeSlot & {
  bookedAt: string | null;
  bookingCode: string | null;
  bookedConversationId: string | null;
  bookedServiceName: string | null;
  bookedPriceCents: number | null;
  bookedCurrency: string | null;
  releasedAt: string | null;
  rescheduledToId: string | null;
  product: { name: string } | null;
  channel: { displayName: string | null } | null;
  professional: AppointmentProfessional | null;
};

type AppointmentProfessional = { id: string; displayName: string };

export type AppointmentSlotOptions = {
  channels: Array<{ id: string; displayName: string | null }>;
  services: Array<{
    id: string;
    name: string;
    durationMinutes: number;
  }>;
  professionals: AppointmentProfessional[];
};

type CreateAppointmentSlot = {
  channelId: string;
  productId: string;
  startsAt: string;
  timeZone: string;
  professionalId?: string;
};

@Injectable({ providedIn: 'root' })
export class AppointmentsApiService {
  private readonly http = inject(HttpClient);
  private readonly tenants = inject(TenantsApiService);
  private readonly baseUrl = `${environment.apiBaseUrl}/appointments/slots`;

  list(): Promise<AppointmentSlot[]> {
    return firstValueFrom(this.http.get<AppointmentSlot[]>(this.baseUrl));
  }

  options(): Promise<AppointmentSlotOptions> {
    return firstValueFrom(this.http.get<AppointmentSlotOptions>(`${this.baseUrl}/options`));
  }

  create(slot: CreateAppointmentSlot): Promise<AppointmentSlot> {
    return this.saveSetupChange(this.http.post<AppointmentSlot>(this.baseUrl, slot));
  }

  createProfessional(displayName: string): Promise<AppointmentProfessional> {
    return firstValueFrom(this.http.post<AppointmentProfessional>(`${this.baseUrl}/professionals`, { displayName }));
  }

  withdraw(slotId: string): Promise<void> {
    return this.saveSetupChange(this.http.delete<void>(`${this.baseUrl}/${encodeURIComponent(slotId)}`));
  }

  rescheduleOptions(slotId: string): Promise<AppointmentTimeSlot[]> {
    return firstValueFrom(this.http.get<AppointmentTimeSlot[]>(`${this.baseUrl}/${encodeURIComponent(slotId)}/reschedule-options`));
  }

  reschedule(slotId: string, targetSlotId: string): Promise<void> {
    return this.saveSetupChange(this.http.post<void>(`${this.baseUrl}/${encodeURIComponent(slotId)}/reschedule`, { targetSlotId }));
  }

  cancel(slotId: string): Promise<void> {
    return this.saveSetupChange(this.http.post<void>(`${this.baseUrl}/${encodeURIComponent(slotId)}/cancel`, {}));
  }

  private saveSetupChange<T>(request: Observable<T>): Promise<T> {
    return firstValueFrom(request.pipe(tap(() => this.tenants.notifySetupChanged())));
  }
}
