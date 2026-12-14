import { Controller, Get, Header, HttpCode, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { MarketingTemplateCatalogService } from './marketing-template-catalog.service';

@ApiTags('marketing')
@ApiBearerAuth()
@Controller('marketing/whatsapp/:channelId/templates')
export class MarketingTemplateCatalogController {
  constructor(private readonly catalog: MarketingTemplateCatalogService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read the last synced WhatsApp template catalog' })
  inspect(
    @CurrentUser() user: AuthUserPayload,
    @Param('channelId') channelId: string,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede consultar las plantillas.',
    );
    return this.catalog.inspect(user.tenantId, channelId);
  }

  @Post('sync')
  @RateLimit('marketing-whatsapp-template-sync', 10)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Refresh the template catalog from the connected WhatsApp account',
  })
  sync(
    @CurrentUser() user: AuthUserPayload,
    @Param('channelId') channelId: string,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede sincronizar las plantillas.',
    );
    return this.catalog.sync(user.tenantId, channelId);
  }
}
