import { BadRequestException, HttpException, HttpStatus, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { MembershipRole } from '@prisma/client';
import { hashPassword, verifyPassword } from '../auth/password-hash';
import { assertPasswordPolicy } from '../auth/password-policy';
import { AuthEmailService } from '../auth/auth-email.service';
import { AuthService } from '../auth/auth.service';
import type { AuthUserPayload } from '../common/types/auth-user';
import { PrismaService } from '../prisma/prisma.service';
import { ChangePasswordDto, UpdateAccountDto } from './dto/account.dto';
import { hashAuthToken } from '../auth/auth-actions.service';

export type AccountProfile = {
  id: string;
  email: string;
  fullName: string | null;
  role: MembershipRole;
  business: { name: string };
  memberSince: Date;
  activeSessions: number;
  emailVerifiedAt: Date | null;
  googleLinked: boolean;
  passwordLoginEnabled: boolean;
};

@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly email: AuthEmailService,
    private readonly config: ConfigService,
  ) {}

  async profile(user: AuthUserPayload): Promise<AccountProfile> {
    const [membership, activeSessions] = await Promise.all([
      this.prisma.membership.findUnique({
        where: { tenantId_userId: { tenantId: user.tenantId, userId: user.userId } },
        select: {
          role: true,
          tenant: { select: { name: true } },
          user: { select: { id: true, email: true, fullName: true, createdAt: true, emailVerifiedAt: true, googleSubject: true, passwordLoginEnabled: true } },
        },
      }),
      this.prisma.refreshToken.count({
        where: { userId: user.userId, platform: false, revokedAt: null, expiresAt: { gt: new Date() } },
      }),
    ]);
    if (!membership) {
      throw new NotFoundException('No encontramos tu cuenta en este negocio.');
    }
    return {
      id: membership.user.id,
      email: membership.user.email,
      fullName: membership.user.fullName,
      role: membership.role,
      business: { name: membership.tenant.name },
      memberSince: membership.user.createdAt,
      activeSessions,
      emailVerifiedAt: membership.user.emailVerifiedAt,
      googleLinked: Boolean(membership.user.googleSubject),
      passwordLoginEnabled: membership.user.passwordLoginEnabled,
    };
  }

  async update(user: AuthUserPayload, dto: UpdateAccountDto): Promise<AccountProfile> {
    const fullName = dto.fullName.trim().replace(/\s+/g, ' ');
    if (fullName.length < 2) {
      throw new BadRequestException('Escribe tu nombre.');
    }
    await this.prisma.user.update({ where: { id: user.userId }, data: { fullName } });
    return this.profile(user);
  }

  private codeDigest(challenge: string, code: string): string {
    return createHmac('sha256', this.config.getOrThrow<string>('JWT_REFRESH_SECRET')).update(`account-password:${challenge}:${code}`).digest('hex');
  }

  async requestPasswordCode(user: AuthUserPayload) {
    if (!user.sessionId) throw new UnauthorizedException('Vuelve a iniciar sesión para establecer tu contraseña.');
    const challengeId = randomBytes(48).toString('hex');
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const action = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.userId} FOR UPDATE`;
      const account = await tx.user.findUnique({ where: { id: user.userId }, select: { passwordLoginEnabled: true, email: true } });
      if (!account || account.passwordLoginEnabled) throw new BadRequestException('Tu cuenta ya tiene contraseña. Usa Cambiar contraseña.');
      const active = await tx.refreshToken.findFirst({ where: { userId: user.userId, sessionId: user.sessionId, platform: false, revokedAt: null, expiresAt: { gt: new Date() } } });
      if (!active) throw new UnauthorizedException('La sesión terminó. Vuelve a iniciar sesión.');
      const recent = await tx.authAction.findFirst({ where: { userId: user.userId, purpose: 'account-password', createdAt: { gt: new Date(Date.now() - 60_000) } } });
      const hourly = await tx.authAction.count({ where: { userId: user.userId, purpose: 'account-password', createdAt: { gt: new Date(Date.now() - 3600_000) } } });
      if (recent || hourly >= 5) throw new HttpException('Espera antes de solicitar otro código.', HttpStatus.TOO_MANY_REQUESTS);
      await tx.authAction.updateMany({ where: { userId: user.userId, purpose: 'account-password', consumedAt: null }, data: { consumedAt: new Date() } });
      const created = await tx.authAction.create({ data: { userId: user.userId, purpose: 'account-password', tokenHash: hashAuthToken(challengeId), codeHash: this.codeDigest(challengeId, code), context: { sessionId: user.sessionId }, expiresAt: new Date(Date.now() + 10 * 60_000) } });
      return { id: created.id, email: account.email };
    });
    try { await this.email.sendCode(action.email, 'account-password', code); }
    catch (error) {
      await this.prisma.authAction.updateMany({ where: { id: action.id, consumedAt: null }, data: { consumedAt: new Date() } });
      throw error;
    }
    return { challengeId, expiresIn: 600, resendAfter: 60 };
  }

  /** Verification and credential mutation share a transaction; failed guesses commit their counter. */
  async changePassword(user: AuthUserPayload, dto: ChangePasswordDto) {
    assertPasswordPolicy(dto.newPassword);
    const account = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { passwordHash: true, passwordLoginEnabled: true, email: true },
    });
    if (!account) throw new NotFoundException('No encontramos tu cuenta.');
    if (account.passwordLoginEnabled && (!dto.currentPassword || !(await verifyPassword(dto.currentPassword, account.passwordHash)))) {
      throw new BadRequestException('Tu contraseña actual no es correcta.');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('La nueva contraseña debe ser distinta de la actual.');
    }
    const passwordHash = await hashPassword(dto.newPassword);
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.userId} FOR UPDATE`;
      const current = await tx.user.findUnique({ where: { id: user.userId }, select: { passwordHash: true, passwordLoginEnabled: true } });
      if (!current || current.passwordHash !== account.passwordHash || current.passwordLoginEnabled !== account.passwordLoginEnabled) throw new BadRequestException('Tu contraseña cambió. Vuelve a intentarlo.');
      const currentToken = dto.refreshToken ? await tx.refreshToken.findFirst({ where: { userId: user.userId, tokenHash: hashAuthToken(dto.refreshToken), platform: false }, select: { sessionId: true } }) : null;
      const keepSession = user.sessionId ?? currentToken?.sessionId;
      if (!keepSession) throw new UnauthorizedException('Vuelve a iniciar sesión para continuar.');
      const active = await tx.refreshToken.findFirst({ where: { userId: user.userId, sessionId: keepSession, platform: false, revokedAt: null, expiresAt: { gt: new Date() } } });
      if (!active) throw new UnauthorizedException('La sesión terminó. Vuelve a iniciar sesión.');
      if (!account.passwordLoginEnabled) {
        if (!dto.challengeId || !dto.code) return null;
        const action = await tx.authAction.findUnique({ where: { tokenHash: hashAuthToken(dto.challengeId) } });
        const context = action?.context as { sessionId?: string } | null;
        if (!action || action.userId !== user.userId || action.purpose !== 'account-password' || context?.sessionId !== keepSession || action.consumedAt || action.expiresAt <= new Date() || action.attempts >= 5 || !action.codeHash) return null;
        const valid = timingSafeEqual(Buffer.from(this.codeDigest(dto.challengeId, dto.code), 'hex'), Buffer.from(action.codeHash, 'hex'));
        await tx.authAction.update({ where: { id: action.id }, data: { attempts: { increment: 1 }, ...(valid || action.attempts >= 4 ? { consumedAt: new Date() } : {}) } });
        if (!valid) return null;
      }
      await tx.user.update({ where: { id: user.userId }, data: { passwordHash, passwordLoginEnabled: true, ...(!account.passwordLoginEnabled ? { emailVerifiedAt: new Date() } : {}) } });
      const revoked = await tx.refreshToken.updateMany({ where: { userId: user.userId, revokedAt: null, ...(keepSession ? { sessionId: { not: keepSession } } : {}) }, data: { revokedAt: new Date() } });
      await tx.authAction.updateMany({ where: { userId: user.userId, purpose: { in: ['reset', 'google', 'account-password', 'login-code', 'signup-code', 'verify-code'] }, consumedAt: null }, data: { consumedAt: new Date() } });
      return { revokedSessions: revoked.count };
    });
    if (!result) throw new BadRequestException('El código no es válido o venció. Solicita otro código si agotaste los cinco intentos.');
    return { ...result, notificationSent: await this.email.passwordChanged(account.email) };
  }

  async revokeOtherSessions(user: AuthUserPayload, refreshToken: string): Promise<{ revokedSessions: number }> {
    return { revokedSessions: await this.auth.revokeOtherSessions(user.userId, refreshToken, user.sessionId) };
  }

  async sessions(user: AuthUserPayload, refreshToken?: string) {
    const rows = await this.prisma.refreshToken.findMany({
      where: { userId: user.userId, platform: false, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { sessionId: true, device: true, createdAt: true, expiresAt: true, tokenHash: true },
      orderBy: { createdAt: 'desc' }, take: 100,
    });
    const currentHash = refreshToken ? hashAuthToken(refreshToken) : null;
    return rows.map(({ tokenHash, ...row }) => ({ ...row, current: user.sessionId ? row.sessionId === user.sessionId : tokenHash === currentHash }));
  }

  async revokeSession(user: AuthUserPayload, sessionId: string) {
    return { revokedSessions: await this.auth.revokeSession(user.userId, sessionId) };
  }
}
