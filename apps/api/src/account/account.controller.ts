import { Body, Controller, Delete, Get, Param, Patch, Post, Req, UseInterceptors } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';
import { AuthBrowser, AuthResponseInterceptor } from '../auth/auth-browser';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/auth.decorators';
import type { AuthUserPayload } from '../common/types/auth-user';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { AccountService } from './account.service';
import { ChangePasswordDto, RevokeSessionsDto, UpdateAccountDto } from './dto/account.dto';

@ApiTags('account')
@UseInterceptors(AuthResponseInterceptor)
@ApiBearerAuth()
@Controller('account')
export class AccountController {
  constructor(private readonly account: AccountService, private readonly browser: AuthBrowser) {}

  @Get('me')
  profile(@CurrentUser() user: AuthUserPayload) {
    return this.account.profile(user);
  }

  @Patch('me')
  update(@CurrentUser() user: AuthUserPayload, @Body() dto: UpdateAccountDto) {
    return this.account.update(user, dto);
  }

  @RateLimit('account-password', 5)
  @Post('password')
  changePassword(@CurrentUser() user: AuthUserPayload, @Body() dto: ChangePasswordDto, @Req() req: FastifyRequest) {
    return this.account.changePassword(user, { ...dto, refreshToken: this.browser.refreshToken(req, dto.refreshToken) });
  }

  @Post('password/code')
  @RateLimit('account-password-code', 5)
  requestPasswordCode(@CurrentUser() user: AuthUserPayload, @Req() req: FastifyRequest) {
    this.browser.refreshToken(req);
    return this.account.requestPasswordCode(user);
  }

  @Post('sessions/revoke-others')
  @RateLimit('account-revoke-others', 5)
  revokeOtherSessions(@CurrentUser() user: AuthUserPayload, @Body() dto: RevokeSessionsDto, @Req() req: FastifyRequest) {
    return this.account.revokeOtherSessions(user, this.browser.refreshToken(req, dto.refreshToken) ?? '');
  }

  @Get('sessions')
  sessions(@CurrentUser() user: AuthUserPayload, @Req() req: FastifyRequest) {
    return this.account.sessions(user, this.browser.cookie(req));
  }

  @RateLimit('account-session-revoke', 20) @Delete('sessions/:id')
  revokeSession(@CurrentUser() user: AuthUserPayload, @Param('id') id: string) { return this.account.revokeSession(user, id); }
}
