import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DsNotifyDirective, DsButtonComponent, DsCheckboxComponent, DsFormSectionComponent, DsIconComponent } from '@agopify/ui';
import { messageFrom } from '../../core/api/api-error';
import { ManualBankAccount, ManualPaymentMethod, PaymentsApiService } from '../../core/api/payments-api.service';

const OPTIONS = [
  { kind: 'yape_qr', label: 'Yape por QR' },
  { kind: 'plin_qr', label: 'Plin por QR' },
  { kind: 'bank_transfer', label: 'Transferencia bancaria' },
] as const;

type MethodDraft = ManualPaymentMethod & {
  label: string;
  enabled: boolean;
  holder: string;
  bankAccounts: ManualBankAccount[];
};

@Component({
  selector: 'app-manual-payment-settings',
  imports: [DsNotifyDirective, FormsModule, DsButtonComponent, DsCheckboxComponent, DsFormSectionComponent, DsIconComponent],
  styleUrl: './manual-payment-settings.component.scss',
  templateUrl: './manual-payment-settings.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ManualPaymentSettingsComponent {
  private readonly api = inject(PaymentsApiService);
  private savedMethods: ManualPaymentMethod[] = [];
  readonly canManage = input.required<boolean>();
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly readingQr = signal(false);
  readonly loadFailed = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  readonly pending = signal(false);
  readonly methods = signal(this.toDrafts([]));

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.loadFailed.set(false);
    this.error.set('');
    try {
      this.savedMethods = await this.api.manualMethods();
      this.discardChanges();
    } catch {
      this.loadFailed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  async setQr(method: ManualPaymentMethod, event: Event): Promise<void> {
    const field = event.target as HTMLInputElement;
    const file = field.files?.[0];
    field.value = '';
    if (file) await this.readQr(method, file);
  }

  async dropQr(method: ManualPaymentMethod, event: DragEvent): Promise<void> {
    event.preventDefault();
    const file = event.dataTransfer?.files[0];
    if (file) await this.readQr(method, file);
  }

  private async readQr(method: ManualPaymentMethod, file: File): Promise<void> {
    if (!this.canManage() || this.saving() || this.readingQr()) return;
    if (!['image/png', 'image/jpeg'].includes(file.type) || file.size > 96_000) {
      this.error.set('Elige una imagen PNG o JPG de hasta 96 KB.');
      return;
    }
    this.readingQr.set(true);
    this.error.set('');
    this.success.set('');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = '';
      for (const byte of bytes) binary += String.fromCharCode(byte);
      method.qrImage = `data:${file.type};base64,${btoa(binary)}`;
      this.methods.update((methods) => [...methods]);
      this.markChanged();
    } catch {
      this.error.set('No pudimos abrir la imagen del QR.');
    } finally {
      this.readingQr.set(false);
    }
  }

  removeQr(method: MethodDraft): void {
    method.qrImage = undefined;
    this.markChanged();
  }

  addAccount(method: MethodDraft): void {
    if (method.bankAccounts.length >= 10) return;
    method.bankAccounts = [...method.bankAccounts, { holder: '', bank: '', account: '', cci: '' }];
    this.markChanged();
  }

  removeAccount(method: MethodDraft, account: ManualBankAccount): void {
    method.bankAccounts = method.bankAccounts.filter((entry) => entry !== account);
    this.markChanged();
  }

  markChanged(): void {
    this.pending.set(true);
    this.success.set('');
  }

  discardChanges(): void {
    this.methods.set(this.toDrafts(this.savedMethods));
    this.pending.set(false);
    this.error.set('');
    this.success.set('');
  }

  async save(): Promise<void> {
    if (!this.canManage() || this.saving() || this.readingQr()) return;
    this.error.set('');
    this.success.set('');
    const methods: ManualPaymentMethod[] = this.methods().filter(({ enabled }) => enabled)
      .map(({ kind, holder, bankAccounts, qrImage }) => kind === 'bank_transfer'
        ? {
            kind,
            bankAccounts: bankAccounts.map((account) => ({
              holder: account.holder.trim(), bank: account.bank.trim(),
              account: account.account?.replace(/[\s-]/g, '') || undefined,
              cci: account.cci?.replace(/[\s-]/g, '') || undefined,
            })),
          }
        : { kind, holder: holder.trim(), qrImage });
    if (methods.some((method) => method.kind === 'bank_transfer'
      ? !method.bankAccounts?.length || method.bankAccounts.some((account) => !account.holder || !account.bank || (!account.account && !account.cci))
      : !method.holder || !method.qrImage)) {
      this.error.set('Completa los datos de cada método de cobro habilitado.');
      return;
    }
    const accounts = methods.find(({ kind }) => kind === 'bank_transfer')?.bankAccounts ?? [];
    for (const [index, { account, cci }] of accounts.entries()) {
      if (account && !/^\d{6,24}$/.test(account)) {
        this.error.set(`Cuenta bancaria ${index + 1}: el número de cuenta debe tener entre 6 y 24 dígitos.`);
        return;
      }
      if (cci && !/^\d{20}$/.test(cci)) {
        this.error.set(`Cuenta bancaria ${index + 1}: el CCI debe tener 20 dígitos.`);
        return;
      }
    }
    this.saving.set(true);
    try {
      this.savedMethods = await this.api.saveManualMethods(methods);
      this.discardChanges();
      this.success.set('Cobros manuales guardados.');
    } catch (error) {
      this.error.set(messageFrom(error, 'No pudimos guardar los cobros manuales. Revisa los datos e inténtalo de nuevo.'));
    } finally {
      this.saving.set(false);
    }
  }

  private toDrafts(saved: ManualPaymentMethod[]): MethodDraft[] {
    return OPTIONS.map(({ kind, label }) => {
      const method = saved.find((item) => item.kind === kind);
      const bankAccounts = method?.bankAccounts ?? (method?.bank && method.holder
        ? [{ holder: method.holder, bank: method.bank, account: method.account, cci: method.cci }]
        : []);
      return { ...method, holder: method?.holder ?? '', bankAccounts: bankAccounts.map((account) => ({ ...account })), kind, label, enabled: Boolean(method) };
    });
  }
}
