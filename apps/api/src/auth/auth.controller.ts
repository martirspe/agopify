import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Req,
  Res,
  UnauthorizedException,
  UseInterceptors,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser, Public } from '../common/decorators/auth.decorators';
import type { AuthUserPayload } from '../common/types/auth-user';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { AuthBrowser, AuthResponseInterceptor } from './auth-browser';
import { AuthActionsService } from './auth-actions.service';
import { AuthEmailService } from './auth-email.service';
import { GoogleAuthService } from './google-auth.service';
import { EmailCodeService } from './email-code.service';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { Turnstile } from '../turnstile/turnstile.decorator';
import { AuthService } from './auth.service';
import {
  ActionTokenDto,
  EmailRequestDto,
  GoogleCallbackDto,
  GoogleStartDto,
  LoginDto,
  BrowserRefreshTokenDto as RefreshTokenDto,
  RegisterDto,
  ResetPasswordDto,
  PasswordlessRegisterDto,
  VerifyEmailCodeDto,
} from './dto/auth.dto';

@ApiTags('auth')
@UseInterceptors(AuthResponseInterceptor)
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly browser: AuthBrowser,
    private readonly actions: AuthActionsService,
    private readonly google: GoogleAuthService,
    private readonly email: AuthEmailService,
    private readonly codes: EmailCodeService,
  ) {}

  @Public()
  @Get('config')
  config() {
    return { google: this.google.available, email: this.email.available };
  }

  @Public()
  @RateLimit('auth-code-request', 5)
  @Turnstile('login')
  @Post('login-code/request')
  @HttpCode(200)
  requestLoginCode(@Body() dto: EmailRequestDto) {
    return this.codes.request(dto.email, 'login-code');
  }

  @Public()
  @RateLimit('auth-code-verify', 10)
  @Turnstile('login')
  @Post('login-code/verify')
  @HttpCode(200)
  async verifyLoginCode(
    @Body() dto: VerifyEmailCodeDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.browser.assertOrigin(req);
    const result = await this.codes.verify(dto, 'login-code');
    if ('verified' in result)
      throw new UnauthorizedException('No pudimos completar el acceso.');
    return this.present(result, req, reply);
  }

  @Public()
  @RateLimit('auth-register-code', 5)
  @Turnstile('register')
  @Post('register-code/request')
  @HttpCode(200)
  requestRegisterCode(@Body() dto: PasswordlessRegisterDto) {
    return this.codes.request(dto.email, 'signup-code', dto);
  }

  @Public()
  @RateLimit('auth-register-code-verify', 10)
  @Turnstile('register')
  @Post('register-code/verify')
  @HttpCode(200)
  async verifyRegisterCode(
    @Body() dto: VerifyEmailCodeDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.browser.assertOrigin(req);
    const result = await this.codes.verify(dto, 'signup-code');
    if ('verified' in result)
      throw new UnauthorizedException('No pudimos completar el registro.');
    return this.present(result, req, reply);
  }

  @RateLimit('auth-verification-code', 3)
  @Post('verification/code/request')
  @HttpCode(200)
  requestVerificationCode(@CurrentUser() user: AuthUserPayload) {
    return this.codes.request(user.email, 'verify-code');
  }

  @Public()
  @RateLimit('auth-verification-code-check', 10)
  @Post('verification/code/verify')
  @HttpCode(200)
  async verifyEmailCode(@Body() dto: VerifyEmailCodeDto) {
    await this.codes.verify(dto, 'verify-code');
    return { message: 'Tu correo quedó confirmado.' };
  }

  @Public()
  @RateLimit('auth-register', 5)
  @Turnstile('register')
  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    if (this.browser.isBrowser(req)) this.browser.assertOrigin(req);
    const tokens = await this.authService.register(dto);
    if (this.email.available)
      await this.actions.request(dto.email, 'verify').catch(() => undefined);
    return this.present(tokens, req, reply);
  }

  @Public()
  @RateLimit('auth-login', 10)
  @Turnstile('login')
  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    if (this.browser.isBrowser(req)) this.browser.assertOrigin(req);
    return this.present(await this.authService.login(dto), req, reply);
  }

  @Public()
  @RateLimit('auth-refresh', 60)
  @Post('refresh')
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const token = this.browser.refreshToken(req, dto.refreshToken);
    if (!token) throw new UnauthorizedException('Vuelve a iniciar sesión.');
    return this.present(await this.authService.refresh(token), req, reply);
  }

  @Public()
  @RateLimit('auth-logout', 30)
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Body() dto: RefreshTokenDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    const token = this.browser.refreshToken(req, dto.refreshToken);
    if (token) await this.authService.revokeRefreshToken(token);
    this.browser.clearRefresh(reply);
    reply.header('Cache-Control', 'no-store');
  }

  @Public()
  @RateLimit('auth-forgot', 5)
  @Turnstile('forgot_password')
  @Post('forgot-password')
  @HttpCode(200)
  forgot(@Body() dto: EmailRequestDto) {
    return this.actions.request(dto.email, 'reset');
  }

  @Public()
  @RateLimit('auth-reset', 5)
  @Turnstile('reset_password')
  @Post('reset-password')
  @HttpCode(200)
  reset(@Body() dto: ResetPasswordDto) {
    return this.actions.consume(dto.token, 'reset', dto.password);
  }

  @Public()
  @RateLimit('auth-verify', 10)
  @Post('verify-email')
  @HttpCode(200)
  verify(@Body() dto: ActionTokenDto) {
    return this.actions.consume(dto.token, 'verify');
  }

  @RateLimit('auth-verification-resend', 3)
  @Post('verification/resend')
  @HttpCode(200)
  resend(@CurrentUser() user: AuthUserPayload) {
    return this.actions.request(user.email, 'verify');
  }

  @Public()
  @RateLimit('auth-google', 10)
  @Turnstile('login')
  @Post('google/start')
  async googleStart(
    @Body() dto: GoogleStartDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.browser.assertOrigin(req);
    const result = await this.google.start(dto);
    this.browser.setState(reply, result.state);
    reply.header('Cache-Control', 'no-store');
    return { url: result.url };
  }

  @RateLimit('auth-google-link', 5)
  @Post('google/link')
  async googleLink(
    @CurrentUser() user: AuthUserPayload,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    this.browser.assertOrigin(req);
    const result = await this.google.start({}, user.userId, user.sessionId);
    this.browser.setState(reply, result.state);
    reply.header('Cache-Control', 'no-store');
    return { url: result.url };
  }

  @Public()
  @RateLimit('auth-google-register', 5)
  @Turnstile('register')
  @Post('google/register')
  googleRegister(
    @Body() dto: GoogleStartDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply,
  ) {
    return this.googleStart(dto, req, reply);
  }

  @Public()
  @RateLimit('auth-google-callback', 20)
  @Get('google/callback')
  async googleCallback(
    @Query() query: GoogleCallbackDto,
    @Req() req: FastifyRequest,
    @Res() reply: FastifyReply,
  ) {
    reply
      .header('Cache-Control', 'no-store')
      .header('Referrer-Policy', 'no-referrer');
    const state = this.browser.state(req);
    this.browser.clearState(reply);
    let destination = '/auth/login?google=failed';
    try {
      if (!query.error && query.code && query.state) {
        const result = await this.google.callback(
          query.code,
          query.state,
          state,
        );
        if ('tokens' in result && result.tokens) {
          await this.authService.describeSession(
            result.tokens.refreshToken,
            this.browser.device(req),
          );
          this.browser.setRefresh(
            reply,
            result.tokens.refreshToken,
            result.tokens.refreshExpiresAt,
          );
          destination = '/auth/google/callback';
        } else if ('linked' in result) destination = '/profile/security?google=linked';
        else if ('linkRequired' in result)
          destination = '/auth/login?google=link-required';
        else destination = '/auth/register?google=signup';
      }
    } catch {
      /* Do not include provider errors, identities or credentials in URLs. */
    }
    return reply.redirect(`${this.browser.consoleOrigin}${destination}`, 303);
  }

  private async present(
    tokens: Awaited<ReturnType<AuthService['issueTokens']>>,
    req: FastifyRequest,
    reply: FastifyReply,
  ) {
    reply.header('Cache-Control', 'no-store');
    if (!this.browser.isBrowser(req)) return tokens;
    this.browser.assertOrigin(req);
    await this.authService.describeSession(
      tokens.refreshToken,
      this.browser.device(req),
    );
    this.browser.setRefresh(
      reply,
      tokens.refreshToken,
      tokens.refreshExpiresAt,
    );
    const {
      refreshToken: _token,
      refreshExpiresAt: _expires,
      ...response
    } = tokens;
    return response;
  }
}
