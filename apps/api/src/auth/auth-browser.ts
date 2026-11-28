import {
  ForbiddenException,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { FastifyReply, FastifyRequest } from 'fastify';

const REFRESH_COOKIE = 'agopify_refresh';
const STATE_COOKIE = 'agopify_google_state';

@Injectable()
export class AuthResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler) {
    context
      .switchToHttp()
      .getResponse<FastifyReply>()
      .header('Cache-Control', 'no-store')
      .header('Referrer-Policy', 'no-referrer');
    return next.handle();
  }
}

/** Host-only cookies; cookie mutations require the exact console Origin, including its port. */
@Injectable()
export class AuthBrowser {
  constructor(private readonly config: ConfigService) {}

  get consoleOrigin(): string {
    return this.config
      .get<string>('CORS_ORIGINS', 'http://localhost:4200')
      .split(',')[0]
      .trim();
  }

  isBrowser(request: FastifyRequest): boolean {
    return request.headers['x-requested-with'] === 'AgopifyConsole';
  }

  assertOrigin(request: FastifyRequest): void {
    if (request.headers.origin !== this.consoleOrigin) {
      throw new ForbiddenException(
        'El origen de la solicitud no está permitido.',
      );
    }
  }

  cookie(request: FastifyRequest, name = REFRESH_COOKIE): string | undefined {
    const part = request.headers.cookie
      ?.split(';')
      .map((v) => v.trim())
      .find((v) => v.startsWith(`${name}=`));
    const value = part?.slice(name.length + 1);
    return value && /^[a-f0-9]{64,128}$/.test(value) ? value : undefined;
  }

  refreshToken(
    request: FastifyRequest,
    bodyToken?: string,
  ): string | undefined {
    if (this.isBrowser(request) || this.cookie(request)) {
      this.assertOrigin(request);
      return this.cookie(request) ?? bodyToken;
    }
    return bodyToken;
  }

  setRefresh(reply: FastifyReply, token: string, expiresAt?: Date): void {
    const maxAge = expiresAt
      ? Math.max(0, Math.floor((expiresAt.getTime() - Date.now()) / 1000))
      : 30 * 86400;
    this.setCookie(reply, REFRESH_COOKIE, token, maxAge);
    reply.header('Cache-Control', 'no-store');
  }

  setPlatformRefresh(reply: FastifyReply, token: string): void {
    this.setCookie(reply, 'agopify_platform_refresh', token, token ? 12 * 3600 : 0);
  }

  clearRefresh(reply: FastifyReply): void {
    this.setCookie(reply, REFRESH_COOKIE, '', 0);
  }
  setState(reply: FastifyReply, state: string): void {
    this.setCookie(reply, STATE_COOKIE, state, 600);
  }
  state(request: FastifyRequest): string | undefined {
    return this.cookie(request, STATE_COOKIE);
  }
  clearState(reply: FastifyReply): void {
    this.setCookie(reply, STATE_COOKIE, '', 0);
  }

  device(request: FastifyRequest): string {
    const agent = request.headers['user-agent'] ?? '';
    const browser = /Edg\//.test(agent)
      ? 'Edge'
      : /Firefox\//.test(agent)
        ? 'Firefox'
        : /Chrome\//.test(agent)
          ? 'Chrome'
          : /Safari\//.test(agent)
            ? 'Safari'
            : 'Navegador';
    const device = /iPad|Tablet/i.test(agent)
      ? 'Tableta'
      : /Mobile|Android|iPhone/i.test(agent)
        ? 'Móvil'
        : 'Computadora';
    return `${browser} · ${device}`;
  }

  private setCookie(
    reply: FastifyReply,
    name: string,
    value: string,
    maxAge: number,
  ): void {
    const secure =
      this.config.get<string>('NODE_ENV') === 'production' ? '; Secure' : '';
    const cookie = `${name}=${value}; Path=/api/v1; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
    const existing = reply.getHeader('set-cookie');
    reply.header('set-cookie', [
      ...(Array.isArray(existing)
        ? existing
        : existing
          ? [String(existing)]
          : []),
      cookie,
    ]);
  }
}
