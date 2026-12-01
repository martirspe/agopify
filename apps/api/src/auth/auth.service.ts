import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { hashPassword, verifyPassword } from './password-hash';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '@prisma/client';
import { LoginDto, RegisterDto } from './dto/auth.dto';
import { assertPasswordPolicy } from './password-policy';
import { LEGAL_TERMS_VERSION } from './legal-terms';
import { TRIAL_PLAN } from '../billing/plan-catalog';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(
    dto: RegisterDto,
    identity?: { subject: string } | { emailCode: true },
    transaction?: Prisma.TransactionClient,
  ) {
    if (!identity) assertPasswordPolicy(dto.password);
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
    });
    if (existing) {
      throw new ConflictException('Ya existe una cuenta con este correo.');
    }

    const passwordHash = await hashPassword(dto.password);
    const slug = this.buildSlug(dto.businessName);

    const createAccount = async (tx: Prisma.TransactionClient) => {
      const user = await tx.user.create({
        data: {
          email: dto.email.trim().toLowerCase(),
          passwordHash,
          ...(identity
            ? {
                ...('subject' in identity
                  ? { googleSubject: identity.subject }
                  : {}),
                emailVerifiedAt: new Date(),
                passwordLoginEnabled: false,
              }
            : {}),
          fullName: dto.fullName,
          termsVersion: LEGAL_TERMS_VERSION,
          termsAcceptedAt: new Date(),
        },
      });

      const tenant = await tx.tenant.create({
        data: {
          name: dto.businessName,
          slug: `${slug}-${user.id.slice(-6)}`,
          planTier: TRIAL_PLAN,
          planTrial: true,
        },
      });

      await tx.membership.create({
        data: {
          userId: user.id,
          tenantId: tenant.id,
          role: 'OWNER',
        },
      });

      await tx.salesAgent.create({
        data: {
          tenantId: tenant.id,
          name: 'Vendedor',
          companyName: dto.businessName,
          initialMessage: `¡Hola! Soy el vendedor IA de ${dto.businessName}. ¿En qué puedo ayudarte hoy?`,
          purchaseConfirmMessage:
            '¡Gracias por tu compra! Estamos procesando tu pedido.',
          handoffMessage:
            'Te conectaré con un agente humano para brindarte más ayuda.',
          communicationStyle: 'Amigable, cercano y conversacional',
          salesStyle: 'Consultiva, con foco en beneficios',
        },
      });

      return { user, tenant };
    };
    const result = await (
      transaction
        ? createAccount(transaction)
        : this.prisma.$transaction(createAccount)
    ).catch((error: unknown) => {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        throw new ConflictException('Ya existe una cuenta con este correo.');
      throw error;
    });

    return this.issueTokens(
      {
        userId: result.user.id,
        email: result.user.email,
        tenantId: result.tenant.id,
        membershipRole: 'OWNER',
      },
      transaction ?? this.prisma,
    );
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email.trim().toLowerCase() },
      include: { memberships: { take: 1, orderBy: { createdAt: 'asc' } } },
    });

    // Always perform the expensive comparison, including unknown or passwordless accounts.
    const valid = await verifyPassword(
      dto.password,
      user?.passwordHash ??
        '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW',
    );
    if (!user || !valid || user.passwordLoginEnabled === false) {
      throw new UnauthorizedException('Correo o contraseña incorrectos.');
    }

    const membership = user.memberships[0];
    if (!membership) {
      throw new UnauthorizedException(
        'Tu cuenta no tiene acceso a un negocio.',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} FOR UPDATE`;
      const current = await tx.user.findUnique({
        where: { id: user.id },
        select: { passwordHash: true, passwordLoginEnabled: true },
      });
      if (
        !current ||
        current.passwordHash !== user.passwordHash ||
        !current.passwordLoginEnabled
      )
        throw new UnauthorizedException('Vuelve a iniciar sesión.');
      return this.issueTokens(
        {
          userId: user.id,
          email: user.email,
          tenantId: membership.tenantId,
          membershipRole: membership.role,
        },
        tx,
      );
    });
  }

  async refresh(refreshToken: string) {
    const tokenHash = this.hashToken(refreshToken);
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: { memberships: { take: 1, orderBy: { createdAt: 'asc' } } },
        },
      },
    });

    if (!stored || stored.platform || stored.expiresAt < new Date()) {
      throw new UnauthorizedException(
        'La sesión venció. Vuelve a iniciar sesión.',
      );
    }
    if (stored.revokedAt) {
      await this.revokeSession(stored.userId, stored.sessionId);
      throw new UnauthorizedException(
        'La sesión ya fue renovada. Vuelve a iniciar sesión.',
      );
    }

    const membership = stored.user.memberships[0];
    if (!membership) {
      throw new UnauthorizedException(
        'Tu cuenta no tiene acceso a un negocio.',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${stored.userId} FOR UPDATE`;
      const claimed = await tx.refreshToken.updateMany({
        where: {
          id: stored.id,
          revokedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { revokedAt: new Date() },
      });
      if (claimed.count !== 1) return null;
      return this.issueTokens(
        {
          userId: stored.user.id,
          email: stored.user.email,
          tenantId: membership.tenantId,
          membershipRole: membership.role,
        },
        tx,
        {
          sessionId: stored.sessionId,
          device: stored.device,
          expiresAt: stored.expiresAt,
        },
      );
    });
    if (!result) {
      await this.revokeSession(stored.userId, stored.sessionId);
      throw new UnauthorizedException('La sesión ya no está disponible.');
    }
    return result;
  }

  async issueTokens(
    payload: {
      userId: string;
      email: string;
      tenantId: string;
      membershipRole: string;
    },
    db: Prisma.TransactionClient = this.prisma,
    session?: { sessionId: string; device: string; expiresAt: Date },
  ) {
    const sessionId = session?.sessionId ?? randomBytes(32).toString('hex');
    const accessToken = await this.jwt.signAsync(
      {
        sub: payload.userId,
        email: payload.email,
        tenantId: payload.tenantId,
        membershipRole: payload.membershipRole,
        sid: sessionId,
      },
      {
        secret: this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
        expiresIn: 60 * 15,
      },
    );

    const refreshToken = randomBytes(48).toString('hex');
    const refreshDays = Number(
      this.config.get<string>('JWT_REFRESH_EXPIRES_DAYS', '30'),
    );
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + refreshDays);

    await db.refreshToken.create({
      data: {
        userId: payload.userId,
        tokenHash: this.hashToken(refreshToken),
        expiresAt: session?.expiresAt ?? expiresAt,
        sessionId,
        device: session?.device ?? 'Navegador',
      },
    });

    return {
      accessToken,
      refreshToken,
      refreshExpiresAt: session?.expiresAt ?? expiresAt,
      tokenType: 'Bearer',
      expiresIn: '15m',
      tenantId: payload.tenantId,
      user: {
        id: payload.userId,
        email: payload.email,
        role: payload.membershipRole,
      },
    };
  }

  /** Ends one business session; possession of the refresh token is the proof. */
  async revokeRefreshToken(refreshToken: string): Promise<void> {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: this.hashToken(refreshToken) },
    });
    if (stored && !stored.platform)
      await this.revokeSession(stored.userId, stored.sessionId);
  }

  async describeSession(refreshToken: string, device: string): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: {
        tokenHash: this.hashToken(refreshToken),
        platform: false,
        revokedAt: null,
      },
      data: { device },
    });
  }

  async revokeSession(userId: string, sessionId: string): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      return (
        await tx.refreshToken.updateMany({
          where: { userId, sessionId, platform: false, revokedAt: null },
          data: { revokedAt: new Date() },
        })
      ).count;
    });
  }

  /** Ends every business session of the user except the one holding `keepRefreshToken`. */
  async revokeOtherSessions(
    userId: string,
    keepRefreshToken?: string,
    sessionId?: string,
  ): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      const current = keepRefreshToken
        ? await tx.refreshToken.findFirst({
            where: {
              userId,
              tokenHash: this.hashToken(keepRefreshToken),
              platform: false,
            },
            select: { sessionId: true },
          })
        : null;
      const keepSession = sessionId ?? current?.sessionId;
      const { count } = await tx.refreshToken.updateMany({
        where: {
          userId,
          platform: false,
          revokedAt: null,
          ...(keepSession ? { sessionId: { not: keepSession } } : {}),
        },
        data: { revokedAt: new Date() },
      });
      return count;
    });
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private buildSlug(name: string): string {
    const slug = name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .slice(0, 40)
      .replace(/^-+|-+$/g, '');
    // The slug becomes the store subdomain, so it must be a valid DNS label.
    return slug || 'tienda';
  }
}
