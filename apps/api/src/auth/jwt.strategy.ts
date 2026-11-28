import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthUserPayload } from '../common/types/auth-user';
import { PrismaService } from '../prisma/prisma.service';

type JwtPayload = {
  sub: string;
  email: string;
  tenantId?: string;
  membershipRole?: string;
  scope?: string;
  sid?: string;
};

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUserPayload> {
    // Platform tokens share the signing secret but never grant access to business routes.
    if (
      payload.scope ||
      !payload.sub ||
      !payload.tenantId ||
      !payload.membershipRole
    ) {
      throw new UnauthorizedException('Authentication required');
    }
    // Signed claims identify the membership; current database state grants access.
    const membership = await this.prisma.membership.findUnique({
      where: {
        tenantId_userId: { tenantId: payload.tenantId, userId: payload.sub },
      },
      select: { role: true, tenant: { select: { suspendedAt: true } }, user: { select: { email: true } } },
    });
    if (!membership) {
      throw new UnauthorizedException('Authentication required');
    }
    if (membership.tenant.suspendedAt) throw new ForbiddenException('El negocio está suspendido. Contacta con soporte.');
    if (payload.sid) {
      const active = await this.prisma.refreshToken.findFirst({
        where: { userId: payload.sub, sessionId: payload.sid, platform: false, revokedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true },
      });
      if (!active) throw new UnauthorizedException('La sesión terminó. Vuelve a iniciar sesión.');
    }
    return {
      userId: payload.sub,
      email: membership.user.email,
      tenantId: payload.tenantId,
      membershipRole: membership.role,
      ...(payload.sid ? { sessionId: payload.sid } : {}),
    };
  }
}
