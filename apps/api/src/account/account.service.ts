import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { MembershipRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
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

  /** Other devices are signed out; access tokens they already hold expire within 15 minutes. */
  async changePassword(user: AuthUserPayload, dto: ChangePasswordDto): Promise<{ revokedSessions: number }> {
    const account = await this.prisma.user.findUnique({
      where: { id: user.userId },
      select: { passwordHash: true },
    });
    if (!account || !(await bcrypt.compare(dto.currentPassword, account.passwordHash))) {
      throw new BadRequestException('Tu contraseña actual no es correcta.');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('La nueva contraseña debe ser distinta de la actual.');
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.userId} FOR UPDATE`;
      const current = await tx.user.findUnique({ where: { id: user.userId }, select: { passwordHash: true } });
      if (!current || current.passwordHash !== account.passwordHash) throw new BadRequestException('Tu contraseña cambió. Vuelve a intentarlo.');
      const currentToken = dto.refreshToken ? await tx.refreshToken.findFirst({ where: { userId: user.userId, tokenHash: hashAuthToken(dto.refreshToken), platform: false }, select: { sessionId: true } }) : null;
      const keepSession = user.sessionId ?? currentToken?.sessionId;
      await tx.user.update({ where: { id: user.userId }, data: { passwordHash, passwordLoginEnabled: true } });
      const revoked = await tx.refreshToken.updateMany({ where: { userId: user.userId, platform: false, revokedAt: null, ...(keepSession ? { sessionId: { not: keepSession } } : {}) }, data: { revokedAt: new Date() } });
      await tx.authAction.updateMany({ where: { userId: user.userId, purpose: { in: ['reset', 'google'] }, consumedAt: null }, data: { consumedAt: new Date() } });
      return { revokedSessions: revoked.count };
    });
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
