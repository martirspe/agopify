import {
  BadRequestException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, randomBytes, randomInt } from 'crypto';
import { setTimeout as delay } from 'node:timers/promises';
import * as bcrypt from 'bcryptjs';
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
        memberships: { take: 1, select: { id: true } },
      },
    });
    if (
      !user ||
      !user.memberships.length ||
      (purpose === 'verify' && user.emailVerifiedAt)
    )
      return { message };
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
      if (recent) return null;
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
      void this.email
        .send(user.email, purpose, token)
        .catch(async () => {
          await this.prisma.authAction.updateMany({
            where: { id: action.id, consumedAt: null },
            data: { consumedAt: new Date() },
          });
        })
        .catch(() => undefined);
    }
    return { message };
  }

  async consume(
    token: string,
    purpose: 'reset' | 'verify',
    password?: string,
  ): Promise<{ message: string }> {
    if (password && Buffer.byteLength(password, 'utf8') > 72)
      throw new BadRequestException('Usa una contraseña de hasta 72 bytes.');
    const passwordHash = password ? await bcrypt.hash(password, 12) : undefined;
    await this.prisma.$transaction(async (tx) => {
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
      await tx.user.update({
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
            purpose: { in: ['reset', 'google'] },
            consumedAt: null,
          },
          data: { consumedAt: new Date() },
        });
      }
    });
    return {
      message:
        purpose === 'reset'
          ? 'Contraseña actualizada. Inicia sesión con tu nueva contraseña.'
          : 'Tu correo quedó confirmado.',
    };
  }
}
