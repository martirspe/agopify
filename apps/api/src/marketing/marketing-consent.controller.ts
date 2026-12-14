import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { MarketingConsentService } from './marketing-consent.service';

@ApiTags('marketing')
@ApiBearerAuth()
@Controller('marketing/conversations/:conversationId/whatsapp-consent')
export class MarketingConsentController {
  constructor(private readonly consent: MarketingConsentService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Inspect promotional WhatsApp consent and dispatch decision',
  })
  inspect(
    @CurrentUser() user: AuthUserPayload,
    @Param('conversationId') id: string,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede consultar el consentimiento.',
    );
    return this.consent.inspect(user.tenantId, id);
  }

  @Post('revoke')
  @HttpCode(204)
  @ApiOperation({ summary: 'Record a promotional WhatsApp opt-out' })
  revoke(
    @CurrentUser() user: AuthUserPayload,
    @Param('conversationId') id: string,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede registrar la baja.',
    );
    return this.consent.revoke(user.tenantId, id, user.userId);
  }

  @Delete('evidence')
  @HttpCode(204)
  @ApiOperation({
    summary: 'Erase references to promotional WhatsApp consent evidence',
  })
  eraseEvidence(
    @CurrentUser() user: AuthUserPayload,
    @Param('conversationId') id: string,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede borrar la evidencia.',
    );
    return this.consent.eraseEvidence(user.tenantId, id);
  }
}
