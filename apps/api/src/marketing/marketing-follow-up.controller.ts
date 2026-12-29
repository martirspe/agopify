import { Controller, Get, Header, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { MarketingFollowUpService } from './marketing-follow-up.service';

@ApiTags('marketing')
@ApiBearerAuth()
@Controller('marketing/follow-up')
export class MarketingFollowUpController {
  constructor(private readonly followUp: MarketingFollowUpService) {}

  @Get(':channelId')
  @Header('Cache-Control', 'no-store')
  review(
    @CurrentUser() user: AuthUserPayload,
    @Param('channelId') channelId: string,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede revisar el seguimiento.',
    );
    return this.followUp.review(user.tenantId, channelId);
  }
}
