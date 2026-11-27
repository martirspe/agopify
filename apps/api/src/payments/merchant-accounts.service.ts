import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthUserPayload } from '../common/types/auth-user';
import { decryptSecret, encryptSecret, parseCredentialsKey } from './credentials-cipher';
import { MercadoPagoError, mercadoPago } from './mercadopago.client';
import type { ManualBankAccount, ManualPaymentInstructions } from '@agopify/contracts';
import { ManualPaymentSettingsDto } from './dto/manual-payment.dto';
import { ConnectPaymentAccountDto } from './dto/payment-account.dto';

const PROVIDER = 'mercadopago';
const MANAGER_ROLES = ['OWNER', 'ADMIN'];

function bankDestination(account: ManualBankAccount): ManualBankAccount & { destinationId: string } {
  const identity = account.cci ?? JSON.stringify([account.bank.toLowerCase(), account.account]);
  const destinationId = createHash('sha256').update(identity).digest('hex');
  return { ...account, destinationId };
}

export type MerchantCredentials = {
  accessToken: string;
  webhookSecret: string | null;
  publicKey: string;
  liveMode: boolean;
};

export type PaymentAccountView = {
  provider: 'mercadopago';
  connected: boolean;
  checkoutEnabled: boolean;
  publicKey: string | null;
  liveMode: boolean;
  externalUserId: string | null;
  verifiedAt: Date | null;
  hasWebhookSecret: boolean;
  webhookUrl: string;
  /** Local development without credentials: payment links use the simulator. */
  simulatorAvailable: boolean;
  encryptionConfigured: boolean;
};

@Injectable()
export class MerchantAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /** Production never falls back to the simulator. */
  simulatorAllowed(): boolean {
    return this.config.get<string>('NODE_ENV') !== 'production';
  }

  webhookUrl(tenantId: string): string {
    const base = (
      this.config.get<string>('PUBLIC_API_BASE_URL') ?? 'http://localhost:3000/api/v1'
    ).replace(/\/$/, '');
    return `${base}/webhooks/mercadopago/${tenantId}`;
  }

  async view(tenantId: string): Promise<PaymentAccountView> {
    const account = await this.prisma.merchantPaymentAccount.findUnique({
      where: { tenantId_provider: { tenantId, provider: PROVIDER } },
    });
    return {
      provider: PROVIDER,
      connected: Boolean(account?.verifiedAt),
      checkoutEnabled: account?.checkoutEnabled ?? false,
      publicKey: account?.publicKey ?? null,
      liveMode: account?.liveMode ?? false,
      externalUserId: account?.externalUserId ?? null,
      verifiedAt: account?.verifiedAt ?? null,
      hasWebhookSecret: Boolean(account?.webhookSecretEnc),
      webhookUrl: this.webhookUrl(tenantId),
      simulatorAvailable: this.simulatorAllowed(),
      encryptionConfigured: Boolean(this.key(false)),
    };
  }

  async connect(
    user: AuthUserPayload,
    dto: ConnectPaymentAccountDto,
  ): Promise<PaymentAccountView> {
    this.assertManager(user);
    const key = this.key(true);
    const existing = await this.prisma.merchantPaymentAccount.findUnique({
      where: { tenantId_provider: { tenantId: user.tenantId, provider: PROVIDER } },
    });
    const accessToken =
      dto.accessToken?.trim() ||
      (existing ? decryptSecret(key, existing.accessTokenEnc) : null);
    if (!accessToken) {
      throw new BadRequestException('Pega el Access Token de tu cuenta de Mercado Pago.');
    }

    let externalUserId: string;
    try {
      const me = await mercadoPago.me(accessToken);
      if (me.site_id && me.site_id !== 'MPE') {
        throw new BadRequestException(
          'La cuenta de Mercado Pago debe ser de Perú para cobrar en soles.',
        );
      }
      externalUserId = String(me.id);
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      if (error instanceof MercadoPagoError && (error.status === 401 || error.status === 403)) {
        throw new BadRequestException(
          'Mercado Pago rechazó el Access Token. Cópialo de nuevo desde Tus integraciones > Credenciales.',
        );
      }
      throw new ServiceUnavailableException(
        'No pudimos verificar la cuenta con Mercado Pago. Intenta de nuevo en unos minutos.',
      );
    }

    const webhookSecret = dto.webhookSecret?.trim();
    const data = {
      accessTokenEnc: encryptSecret(key, accessToken),
      webhookSecretEnc: webhookSecret
        ? encryptSecret(key, webhookSecret)
        : (existing?.webhookSecretEnc ?? null),
      publicKey: dto.publicKey.trim(),
      liveMode: dto.liveMode,
      externalUserId,
      verifiedAt: new Date(),
    };
    await this.prisma.merchantPaymentAccount.upsert({
      where: { tenantId_provider: { tenantId: user.tenantId, provider: PROVIDER } },
      create: { tenantId: user.tenantId, provider: PROVIDER, ...data },
      update: data,
    });
    return this.view(user.tenantId);
  }

  async setCheckoutAvailability(user: AuthUserPayload, enabled: boolean): Promise<PaymentAccountView> {
    this.assertManager(user);
    const result = await this.prisma.merchantPaymentAccount.updateMany({
      where: {
        tenantId: user.tenantId,
        provider: PROVIDER,
        ...(enabled && { verifiedAt: { not: null }, webhookSecretEnc: { not: null } }),
      },
      data: { checkoutEnabled: enabled },
    });
    if (!result.count) {
      throw new BadRequestException('Conecta una cuenta verificada y configura su clave de notificaciones.');
    }
    return this.view(user.tenantId);
  }

  async disconnect(user: AuthUserPayload): Promise<PaymentAccountView> {
    this.assertManager(user);
    await this.prisma.merchantPaymentAccount.deleteMany({
      where: { tenantId: user.tenantId, provider: PROVIDER },
    });
    return this.view(user.tenantId);
  }

  /** Decrypted credentials of a verified account, or null. Server-side only. */
  async credentials(tenantId: string): Promise<MerchantCredentials | null> {
    const account = await this.prisma.merchantPaymentAccount.findUnique({
      where: { tenantId_provider: { tenantId, provider: PROVIDER } },
    });
    if (!account?.verifiedAt) {
      return null;
    }
    const key = this.key(true);
    return {
      accessToken: decryptSecret(key, account.accessTokenEnc),
      webhookSecret: account.webhookSecretEnc
        ? decryptSecret(key, account.webhookSecretEnc)
        : null,
      publicKey: account.publicKey,
      liveMode: account.liveMode,
    };
  }

  /** Public key for the browser, only when online payments can be taken. */
  async publicCheckout(tenantId: string): Promise<{ publicKey: string; liveMode: boolean } | null> {
    const account = await this.prisma.merchantPaymentAccount.findUnique({
      where: { tenantId_provider: { tenantId, provider: PROVIDER } },
      select: { publicKey: true, liveMode: true, verifiedAt: true, webhookSecretEnc: true, checkoutEnabled: true },
    });
    if (!account?.verifiedAt || !account.webhookSecretEnc || !account.checkoutEnabled) {
      return null;
    }
    return { publicKey: account.publicKey, liveMode: account.liveMode };
  }

  async manualMethods(
    tenantId: string,
    db: Pick<Prisma.TransactionClient, 'tenant'> = this.prisma,
  ): Promise<ManualPaymentInstructions[]> {
    const tenant = await db.tenant.findUnique({
      where: { id: tenantId },
      select: { manualPaymentMethods: true },
    });
    const saved = (tenant?.manualPaymentMethods as ManualPaymentInstructions[] | null) ?? [];
    return saved.map((method) => {
      if (method.kind !== 'bank_transfer' || method.bankAccounts) return method;
      const { bank, holder, account, cci } = method;
      if (!bank || !holder) return method;
      return { kind: method.kind, bankAccounts: [bankDestination({ holder, bank, account, cci })] };
    });
  }

  async saveManualMethods(user: AuthUserPayload, dto: ManualPaymentSettingsDto) {
    this.assertManager(user);
    const methods = dto.methods.map(({ kind, holder, qrImage, bank, account, cci, bankAccounts }): ManualPaymentInstructions => {
      if (kind === 'bank_transfer') {
        const entries = bankAccounts ?? (bank && holder ? [{ bank, holder, account, cci }] : []);
        if (!entries.length || entries.some((entry) => !entry.bank.trim() || !entry.holder.trim() || (!entry.account && !entry.cci))) {
          throw new BadRequestException('Completa el banco, el titular y el número de cuenta o CCI de cada cuenta.');
        }
        const destinations = entries.map(({ bank, holder, account, cci }) =>
          bankDestination({ bank: bank.trim(), holder: holder.trim(), ...(account && { account }), ...(cci && { cci }) }),
        );
        if (new Set(destinations.map(({ destinationId }) => destinationId)).size !== destinations.length) {
          throw new BadRequestException('Hay cuentas bancarias repetidas.');
        }
        return { kind, bankAccounts: destinations };
      }
      if (!holder || !qrImage) throw new BadRequestException('Ingresa el titular y sube el QR de la cuenta de cobro.');
      return { kind, holder, qrImage };
    });
    await this.prisma.tenant.update({
      where: { id: user.tenantId },
      data: { manualPaymentMethods: methods },
    });
    return methods;
  }

  private assertManager(user: AuthUserPayload): void {
    if (!MANAGER_ROLES.includes(user.membershipRole)) {
      throw new ForbiddenException('Solo el dueño o un administrador puede cambiar los cobros.');
    }
  }

  private key(required: true): Buffer;
  private key(required: false): Buffer | null;
  private key(required: boolean): Buffer | null {
    const key = parseCredentialsKey(this.config.get<string>('PAYMENT_CREDENTIALS_KEY'));
    if (!key && required) {
      throw new ServiceUnavailableException(
        'Los cobros online no están configurados en el servidor (PAYMENT_CREDENTIALS_KEY).',
      );
    }
    return key;
  }
}
