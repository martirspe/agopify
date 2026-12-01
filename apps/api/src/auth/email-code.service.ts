import {
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { AuthEmailService } from './auth-email.service';
import { hashAuthToken } from './auth-actions.service';
import { PasswordlessRegisterDto, VerifyEmailCodeDto } from './dto/auth.dto';
import { LEGAL_TERMS_VERSION } from './legal-terms';

type Purpose = 'login-code' | 'signup-code' | 'verify-code';
type CodeContext = {
  email: string;
  registration?: PasswordlessRegisterDto;
  termsVersion?: string;
};
const PURPOSES: Purpose[] = ['login-code', 'signup-code', 'verify-code'];
const INVALID_CODE =
  'El código no es válido o venció. Revisa el último correo o solicita otro código.';

/** Short codes use keyed hashes, durable attempt limits and atomic one-time consumption. */
@Injectable()
export class EmailCodeService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly email: AuthEmailService,
    private readonly config: ConfigService,
  ) {}

  private digest(value: string): string {
    return createHmac(
      'sha256',
      this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
    )
      .update(value)
      .digest('hex');
  }

  async request(
    email: string,
    purpose: Purpose,
    registration?: PasswordlessRegisterDto,
  ) {
    if (!this.email.available)
      throw new ServiceUnavailableException(
        'El envío de códigos no está disponible en este momento. Inténtalo más tarde o usa tu contraseña.',
      );
    const [response] = await Promise.all([
      this.issue(email.trim().toLowerCase(), purpose, registration),
      delay(250 + randomInt(100)),
    ]);
    return response;
  }

  private async issue(
    email: string,
    purpose: Purpose,
    registration?: PasswordlessRegisterDto,
  ) {
    const subjectHash = this.digest(`email-code:${email}`);
    const challengeId = randomBytes(48).toString('hex');
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const user = await this.prisma.user.findUnique({
      where: { email },
      select: { id: true, memberships: { take: 1, select: { id: true } } },
    });
    const context: CodeContext = {
      email,
      ...(registration
        ? { registration, termsVersion: LEGAL_TERMS_VERSION }
        : {}),
    };
    const action = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${subjectHash}))`;
      const recent = await tx.authAction.findFirst({
        where: { subjectHash, purpose: { in: PURPOSES } },
        orderBy: { createdAt: 'desc' },
      });
      const hourly = await tx.authAction.count({
        where: {
          subjectHash,
          purpose: { in: PURPOSES },
          createdAt: { gt: new Date(Date.now() - 3600_000) },
        },
      });
      if (
        (recent && recent.createdAt.getTime() > Date.now() - 60_000) ||
        hourly >= 5
      )
        throw new HttpException(
          'Espera antes de solicitar otro código. Puedes usar tu contraseña para entrar.',
          HttpStatus.TOO_MANY_REQUESTS,
        );
      await tx.authAction.updateMany({
        where: { subjectHash, purpose, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      return tx.authAction.create({
        data: {
          userId: user?.id,
          tokenHash: hashAuthToken(challengeId),
          subjectHash,
          purpose,
          codeHash: this.digest(`${purpose}:${challengeId}:${code}`),
          context: context as unknown as Prisma.InputJsonValue,
          expiresAt: new Date(Date.now() + 10 * 60_000),
        },
      });
    });
    // Keep response and timing identical for unknown accounts; never send codes for platform-only login.
    if ((purpose === 'signup-code' && !user) || user?.memberships.length) {
      const delivery = this.email
        .sendCode(email, purpose, code)
        .catch(async () => {
          await this.prisma.authAction.updateMany({
            where: { id: action.id, consumedAt: null },
            data: { consumedAt: new Date() },
          });
          throw new ServiceUnavailableException(
            'No pudimos enviar el código. Espera un minuto y vuelve a intentarlo.',
          );
        });
      // Signup must report delivery failures; login keeps its generic timing.
      if (purpose === 'signup-code') await delivery;
      else void delivery.catch(() => undefined);
    }
    return {
      challengeId,
      expiresIn: 600,
      resendAfter: 60,
      message:
        purpose === 'login-code'
          ? 'Si el correo tiene una cuenta, recibirás un código para entrar.'
          : 'Si puedes continuar con este correo, recibirás un código de verificación.',
    };
  }

  async verify(dto: VerifyEmailCodeDto, purpose: Purpose) {
    const tokenHash = hashAuthToken(dto.challengeId);
    const owner = await this.prisma.authAction.findUnique({ where: { tokenHash }, select: { userId: true } });
    const result = await this.prisma.$transaction(async (tx) => {
      // Credential changes revoke pending codes under this same user lock, before action locks.
      if (owner?.userId) await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${owner.userId} FOR UPDATE`;
      // Serialize every guess for this challenge; a failed guess must commit its attempt counter.
      await tx.$queryRaw`SELECT id FROM "AuthAction" WHERE "tokenHash" = ${tokenHash} FOR UPDATE`;
      const action = await tx.authAction.findUnique({ where: { tokenHash } });
      if (
        !action ||
        action.purpose !== purpose ||
        !action.codeHash ||
        action.consumedAt ||
        action.expiresAt <= new Date() ||
        action.attempts >= 5
      )
        return null;
      const actual = this.digest(`${purpose}:${dto.challengeId}:${dto.code}`);
      const valid = timingSafeEqual(
        Buffer.from(actual, 'hex'),
        Buffer.from(action.codeHash, 'hex'),
      );
      await tx.authAction.update({
        where: { id: action.id },
        data: {
          attempts: { increment: 1 },
          ...(!valid && action.attempts >= 4 ? { consumedAt: new Date() } : {}),
        },
      });
      if (!valid) return null;
      const context = action.context as unknown as CodeContext;
      if (!context?.email) return null;
      // The same account lock is shared by password changes, refresh and revocation.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`signup:${context.email}`}))`;
      const user = await tx.user.findUnique({
        where: { email: context.email },
        include: { memberships: { take: 1, orderBy: { createdAt: 'asc' } } },
      });
      if (user)
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
      await tx.authAction.update({
        where: { id: action.id },
        data: { consumedAt: new Date() },
      });
      if (
        !user &&
        purpose === 'signup-code' &&
        context.registration &&
        context.termsVersion === LEGAL_TERMS_VERSION
      ) {
        return this.auth.register(
          {
            ...context.registration,
            email: context.email,
            password: randomBytes(32).toString('hex'),
          },
          { emailCode: true },
          tx,
        );
      }
      if (!user?.memberships[0]) return null;
      await tx.user.update({
        where: { id: user.id },
        data: { emailVerifiedAt: new Date() },
      });
      if (purpose === 'verify-code') return { verified: true as const };
      const membership = user.memberships[0];
      return this.auth.issueTokens(
        {
          userId: user.id,
          email: user.email,
          tenantId: membership.tenantId,
          membershipRole: membership.role,
        },
        tx,
      );
    });
    if (!result) throw new UnauthorizedException(INVALID_CODE);
    return result;
  }
}
