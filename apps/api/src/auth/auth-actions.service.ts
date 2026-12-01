import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
  HttpException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes, randomInt } from 'crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { hashPassword } from './password-hash';
import { assertPasswordPolicy } from './password-policy';
import { PrismaService } from '../prisma/prisma.service';
import { AuthEmailService } from './auth-email.service';

export const hashAuthToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');
const INVALID_LINK =
  'Este enlace venció o ya fue utilizado. Solicita uno nuevo.';

@Injectable()
export class AuthActionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly email: AuthEmailService,
  ) {}

  async request(
    email: string,
    purpose: 'reset' | 'verify',
  ): Promise<{ message: string }> {
    const [result] = await Promise.all([
      this.requestMail(email, purpose),
      delay(250 + randomInt(100)),
    ]);
    return result;
  }

  private async requestMail(
    email: string,
    purpose: 'reset' | 'verify',
    administrative?: { userId: string; tenantId: string },
  ): Promise<{ message: string }> {
    if (!this.email.available)
      throw new ServiceUnavailableException(
        'El envío de correos no está disponible en este momento.',
      );
    const message =
      purpose === 'reset'
        ? 'Si el correo corresponde a una cuenta, recibirás un enlace para restablecer tu contraseña.'
        : 'Si la cuenta necesita confirmar su correo, recibirás un enlace de verificación.';
    const user = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: {
        id: true,
        email: true,
        emailVerifiedAt: true,
        passwordLoginEnabled: true,
        platformRole: true,
        memberships: { ...(administrative ? { where: { tenantId: administrative.tenantId } } : {}), take: 1, select: { id: true } },
      },
    });
    if (
      !user ||
      !user.memberships.length ||
      (purpose === 'verify' && user.emailVerifiedAt) ||
      (administrative && (user.id !== administrative.userId || user.platformRole))
    ) {
      if (administrative) throw new NotFoundException('La cuenta no admite esta operación en este negocio.');
      return { message };
    }
    const token = randomBytes(48).toString('hex');
    const action = await this.prisma.$transaction(async (tx) => {
      // Serialize per-account issuance: IP throttling alone cannot prevent mailbox flooding.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`auth-mail:${user.id}`}))`;
      const recent = await tx.authAction.findFirst({
        where: {
          userId: user.id,
          purpose,
          createdAt: { gt: new Date(Date.now() - 60_000) },
        },
      });
      const hourly = await tx.authAction.count({ where: { userId: user.id, purpose, createdAt: { gt: new Date(Date.now() - 3600_000) } } });
      if (recent || hourly >= 5) {
        if (administrative) throw new HttpException('Ya se solicitó un enlace recientemente. Espera antes de reenviarlo.', HttpStatus.TOO_MANY_REQUESTS);
        return null;
      }
      await tx.authAction.updateMany({
        where: { userId: user.id, purpose, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      return tx.authAction.create({
        data: {
          userId: user.id,
          purpose,
          tokenHash: hashAuthToken(token),
          expiresAt: new Date(
            Date.now() + (purpose === 'reset' ? 20 * 60_000 : 24 * 3600_000),
          ),
        },
      });
    });
    if (action) {
      // Do not let provider latency reveal whether an email has an account.
      const delivery = this.email
        .send(user.email, purpose, token, purpose === 'reset' && !user.passwordLoginEnabled)
        .catch(async () => {
          await this.prisma.authAction.updateMany({
            where: { id: action.id, consumedAt: null },
            data: { consumedAt: new Date() },
          });
          throw new ServiceUnavailableException('No pudimos enviar el enlace. Inténtalo más tarde.');
        });
      if (administrative) await delivery;
      else void delivery.catch(() => undefined);
    }
    return { message };
  }

  /** Caller must authorize the member and record the support action before requesting delivery. */
  async administrativeReset(email: string, member: { userId: string; tenantId: string }) {
    await this.requestMail(email, 'reset', member);
    return { message: 'Enlace enviado al correo de la cuenta. Vence en 20 minutos y se puede usar una sola vez.' };
  }

  async consume(
    token: string,
    purpose: 'reset' | 'verify',
    password?: string,
  ): Promise<{ message: string }> {
    if (purpose === 'reset') assertPasswordPolicy(password ?? '');
    const passwordHash = password ? await hashPassword(password) : undefined;
    const recipient = await this.prisma.$transaction(async (tx) => {
      const action = await tx.authAction.findUnique({
        where: { tokenHash: hashAuthToken(token) },
      });
      if (
        !action?.userId ||
        action.purpose !== purpose ||
        action.consumedAt ||
        action.expiresAt <= new Date()
      )
        throw new BadRequestException(INVALID_LINK);
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${action.userId} FOR UPDATE`;
      const claim = await tx.authAction.updateMany({
        where: {
          id: action.id,
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { consumedAt: new Date() },
      });
      if (claim.count !== 1) throw new BadRequestException(INVALID_LINK);
      const changed = await tx.user.update({
        where: { id: action.userId },
        data:
          purpose === 'verify'
            ? { emailVerifiedAt: new Date() }
            : { passwordHash, passwordLoginEnabled: true },
      });
      if (purpose === 'reset') {
        await tx.refreshToken.updateMany({
          where: { userId: action.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.authAction.updateMany({
          where: {
            userId: action.userId,
            purpose: { in: ['reset', 'google', 'account-password', 'login-code', 'signup-code', 'verify-code'] },
            consumedAt: null,
          },
          data: { consumedAt: new Date() },
        });
      }
      return changed.email;
    });
    if (purpose === 'reset') await this.email.passwordChanged(recipient);
    return {
      message:
        purpose === 'reset'
          ? 'Contraseña actualizada. Inicia sesión con tu nueva contraseña.'
          : 'Tu correo quedó confirmado.',
    };
  }
}
