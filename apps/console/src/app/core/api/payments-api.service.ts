import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

export type PaymentAccountView = {
  provider: 'mercadopago';
  connected: boolean;
  checkoutEnabled: boolean;
  publicKey: string | null;
  liveMode: boolean;
  externalUserId: string | null;
  verifiedAt: string | null;
  hasWebhookSecret: boolean;
  webhookUrl: string;
  simulatorAvailable: boolean;
  encryptionConfigured: boolean;
};

export type ManualPaymentKind = 'yape_qr' | 'plin_qr' | 'bank_transfer';
export type ManualBankAccount = {
  holder: string;
  bank: string;
  account?: string;
  cci?: string;
};

export type ManualPaymentMethod = {
  kind: ManualPaymentKind;
  holder?: string;
  bankAccounts?: ManualBankAccount[];
  qrImage?: string;
  bank?: string;
  account?: string;
  cci?: string;
};

export type ConnectPaymentAccountPayload = {
  accessToken?: string;
  publicKey: string;
  webhookSecret?: string;
  liveMode: boolean;
};

@Injectable({ providedIn: 'root' })
export class PaymentsApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}/payments/account`;

  private readonly manualMethodsUrl = `${environment.apiBaseUrl}/payments/manual-methods`;

  manualMethods(): Promise<ManualPaymentMethod[]> {
    return firstValueFrom(this.http.get<ManualPaymentMethod[]>(this.manualMethodsUrl));
  }

  saveManualMethods(methods: ManualPaymentMethod[]): Promise<ManualPaymentMethod[]> {
    return firstValueFrom(this.http.put<ManualPaymentMethod[]>(this.manualMethodsUrl, { methods }));
  }

  get(): Promise<PaymentAccountView> {
    return firstValueFrom(this.http.get<PaymentAccountView>(this.base));
  }

  connect(payload: ConnectPaymentAccountPayload): Promise<PaymentAccountView> {
    return firstValueFrom(this.http.put<PaymentAccountView>(this.base, payload));
  }

  setCheckoutAvailability(enabled: boolean): Promise<PaymentAccountView> {
    return firstValueFrom(this.http.put<PaymentAccountView>(`${this.base}/checkout`, { enabled }));
  }

  disconnect(): Promise<PaymentAccountView> {
    return firstValueFrom(this.http.delete<PaymentAccountView>(this.base));
  }
}
