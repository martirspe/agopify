import {
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuthService } from './auth.service';
import { hashAuthToken } from './auth-actions.service';
import { GoogleStartDto } from './dto/auth.dto';

@Injectable()
export class GoogleAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  get available(): boolean {
    return Boolean(
      this.config.get<string>('GOOGLE_CLIENT_ID') &&
      this.config.get<string>('GOOGLE_CLIENT_SECRET') &&
      this.config.get<string>('GOOGLE_REDIRECT_URI'),
    );
  }

  private verifier(state: string): string {
    return createHmac(
      'sha256',
      this.config.getOrThrow<string>('JWT_ACCESS_SECRET'),
    )
      .update(`google-pkce:${state}`)
      .digest('base64url');
  }

  async start(
    dto: GoogleStartDto,
    userId?: string,
    sessionId?: string,
  ): Promise<{ url: string; state: string }> {
    if (!this.available)
      throw new ServiceUnavailableException(
        'El acceso con Google no está disponible.',
      );
    if (
      dto.businessName &&
      (!dto.fullName?.trim() ||
        dto.fullName.trim().length < 2 ||
        !dto.acceptTerms ||
        dto.businessName.trim().length < 2)
    )
      throw new BadRequestException(
        'Completa tus datos y acepta los términos.',
      );
    const state = randomBytes(48).toString('hex');
    // PKCE verifier is derived server-side; no provider credentials are persisted.
    await this.prisma.authAction.create({
      data: {
        tokenHash: hashAuthToken(state),
        purpose: 'google',
        userId,
        context: userId
          ? { sessionId: sessionId ?? null }
          : {
              businessName: dto.businessName?.trim() ?? null,
              fullName: dto.fullName?.trim() ?? null,
              acceptTerms: dto.acceptTerms ?? false,
            },
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.search = new URLSearchParams({
      client_id: this.config.getOrThrow<string>('GOOGLE_CLIENT_ID'),
      redirect_uri: this.config.getOrThrow<string>('GOOGLE_REDIRECT_URI'),
      response_type: 'code',
      scope: 'openid email profile',
      state,
      code_challenge: createHash('sha256')
        .update(this.verifier(state))
        .digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'select_account',
    }).toString();
    return { url: url.toString(), state };
  }

  async callback(code: string, state: string, cookieState?: string) {
    if (
      !this.available ||
      !cookieState ||
      state.length !== cookieState.length ||
      !timingSafeEqual(Buffer.from(state), Buffer.from(cookieState))
    )
      throw new BadRequestException(
        'La solicitud de Google venció. Vuelve a intentarlo.',
      );
    const action = await this.prisma.authAction.findUnique({
      where: { tokenHash: hashAuthToken(state) },
    });
    if (
      !action ||
      action.purpose !== 'google' ||
      action.consumedAt ||
      action.expiresAt <= new Date()
    )
      throw new BadRequestException('La solicitud de Google venció.');
    const claimed = await this.prisma.authAction.updateMany({
      where: { id: action.id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() },
    });
    if (claimed.count !== 1)
      throw new BadRequestException('La solicitud de Google ya fue utilizada.');
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: this.config.getOrThrow<string>('GOOGLE_CLIENT_ID'),
        client_secret: this.config.getOrThrow<string>('GOOGLE_CLIENT_SECRET'),
        redirect_uri: this.config.getOrThrow<string>('GOOGLE_REDIRECT_URI'),
        grant_type: 'authorization_code',
        code_verifier: this.verifier(state),
      }),
      signal: AbortSignal.timeout(8000),
    });
    const token: unknown = await tokenResponse.json();
    if (
      !tokenResponse.ok ||
      !token ||
      typeof token !== 'object' ||
      !('access_token' in token) ||
      typeof token.access_token !== 'string'
    )
      throw new BadRequestException('No pudimos validar el acceso con Google.');
    // Google validates its token at a fixed userinfo endpoint; never trust an unverified ID token.
    const response = await fetch(
      'https://openidconnect.googleapis.com/v1/userinfo',
      {
        headers: { Authorization: `Bearer ${token.access_token}` },
        signal: AbortSignal.timeout(8000),
      },
    );
    const identity = (await response.json()) as {
      sub?: unknown;
      email?: unknown;
      email_verified?: unknown;
    };
    if (
      !response.ok ||
      typeof identity.sub !== 'string' ||
      !identity.sub ||
      identity.sub.length > 255 ||
      typeof identity.email !== 'string' ||
      identity.email.length > 254 ||
      identity.email_verified !== true
    )
      throw new BadRequestException(
        'Google debe confirmar tu correo para continuar.',
      );
    const email = identity.email.toLowerCase();
    if (action.userId) {
      const userId = action.userId;
      const linkContext = action.context as { sessionId?: string } | null;
      const subject = identity.sub;
      await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
        if (
          !linkContext?.sessionId ||
          !(await tx.refreshToken.findFirst({
            where: {
              userId,
              sessionId: linkContext.sessionId,
              platform: false,
              revokedAt: null,
              expiresAt: { gt: new Date() },
            },
            select: { id: true },
          }))
        )
          throw new BadRequestException(
            'Vuelve a iniciar sesión antes de vincular Google.',
          );
        const account = await tx.user.findUnique({ where: { id: userId } });
        if (
          !account ||
          account.email !== email ||
          (account.googleSubject && account.googleSubject !== subject)
        )
          throw new ConflictException(
            'Elige la cuenta de Google con el mismo correo que usas en Agopify.',
          );
        await tx.user.update({
          where: { id: account.id },
          data: { googleSubject: subject, emailVerifiedAt: new Date() },
        });
      });
      return { linked: true as const };
    }
    const existing = await this.prisma.user.findUnique({
      where: { googleSubject: identity.sub },
      include: { memberships: { take: 1, orderBy: { createdAt: 'asc' } } },
    });
    if (existing) {
      const membership = existing.memberships[0];
      if (!membership)
        throw new BadRequestException(
          'Tu cuenta no tiene acceso a un negocio.',
        );
      return {
        tokens: await this.auth.issueTokens({
          userId: existing.id,
          email: existing.email,
          tenantId: membership.tenantId,
          membershipRole: membership.role,
        }),
      };
    }
    if (
      await this.prisma.user.findUnique({
        where: { email },
        select: { id: true },
      })
    )
      return { linkRequired: true as const };
    const context = action.context as {
      businessName?: string;
      fullName?: string;
      acceptTerms?: boolean;
    } | null;
    if (
      !context?.businessName ||
      !context.fullName ||
      context.acceptTerms !== true
    )
      return { signupRequired: true as const };
    return {
      tokens: await this.auth.register(
        {
          email,
          password: randomBytes(32).toString('hex'),
          fullName: context.fullName,
          businessName: context.businessName,
          acceptTerms: true,
        },
        { subject: identity.sub },
      ),
    };
  }
}
