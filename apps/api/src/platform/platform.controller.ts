import { Body, Controller, Get, Post, Req, Res, UseInterceptors } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AuthBrowser, AuthResponseInterceptor } from '../auth/auth-browser';
import { UnauthorizedException } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { LoginDto, BrowserRefreshTokenDto as RefreshTokenDto } from '../auth/dto/auth.dto';
import { Public } from '../common/decorators/auth.decorators';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { Turnstile } from '../turnstile/turnstile.decorator';
import { PlatformAuthService } from './platform-auth.service';
import type { PlatformOperator } from './platform-operator';
import {
  CurrentOperator,
  PlatformPermissions,
} from './platform-permissions.decorator';

/** Agopify staff sessions. Separate from business sessions: neither token works on the other side. */
@ApiTags('platform')
@UseInterceptors(AuthResponseInterceptor)
@Controller('platform/auth')
export class PlatformAuthController {
  constructor(private readonly platformAuth: PlatformAuthService, private readonly browser: AuthBrowser) {}

  @Public()
  @RateLimit('platform-login', 5)
  @Turnstile('platform-login')
  @Post('login')
  async login(@Body() dto: LoginDto, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    if (this.browser.isBrowser(request)) this.browser.assertOrigin(request);
    return this.respond(await this.platformAuth.login(dto), request, reply);
  }

  @Public()
  @RateLimit('platform-refresh', 30)
  @Post('refresh')
  async refresh(@Body() dto: RefreshTokenDto, @Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    if (this.browser.isBrowser(request) || this.browser.cookie(request, 'agopify_platform_refresh')) this.browser.assertOrigin(request);
    const token = this.browser.cookie(request, 'agopify_platform_refresh') ?? dto.refreshToken;
    if (!token) throw new UnauthorizedException('La sesión terminó.');
    return this.respond(await this.platformAuth.refresh(token), request, reply);
  }

  @Public()
  @RateLimit('platform-logout', 30)
  @Post('logout')
  async logout(@Req() request: FastifyRequest, @Res({ passthrough: true }) reply: FastifyReply) {
    this.browser.assertOrigin(request);
    await this.platformAuth.logout(this.browser.cookie(request, 'agopify_platform_refresh'));
    this.browser.setPlatformRefresh(reply, '');
    return { success: true };
  }

  private respond(tokens: Awaited<ReturnType<PlatformAuthService['login']>>, request: FastifyRequest, reply: FastifyReply) {
    if (!this.browser.isBrowser(request)) return tokens;
    this.browser.setPlatformRefresh(reply, tokens.refreshToken);
    const { refreshToken: _refreshToken, ...response } = tokens;
    return response;
  }
}

@ApiTags('platform')
@PlatformPermissions()
@UseInterceptors(AuthResponseInterceptor)
@Controller('platform')
export class PlatformController {
  constructor(private readonly platformAuth: PlatformAuthService) {}

  @Get('me')
  me(@CurrentOperator() operator: PlatformOperator) {
    return this.platformAuth.me(operator.userId);
  }
}
