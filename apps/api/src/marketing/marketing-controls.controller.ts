import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean } from 'class-validator';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { MarketingControlsService } from './marketing-controls.service';

class SetMarketingPauseDto {
  @ApiProperty({ type: Boolean })
  @IsBoolean()
  paused!: unknown;
}

@ApiTags('marketing')
@ApiBearerAuth()
@Controller('marketing/controls')
export class MarketingControlsController {
  constructor(private readonly controls: MarketingControlsService) {}

  @Get('whatsapp/:channelId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Inspect WhatsApp marketing capabilities and dispatch blockers',
  })
  inspect(
    @CurrentUser() user: AuthUserPayload,
    @Param('channelId') channelId: string,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede consultar los controles de Marketing.',
    );
    return this.controls.inspect(user.tenantId, channelId);
  }

  @Put('tenant')
  @HttpCode(204)
  @ApiOperation({ summary: 'Set the tenant marketing pause' })
  setTenant(
    @CurrentUser() user: AuthUserPayload,
    @Body() input: SetMarketingPauseDto,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede modificar los controles de Marketing.',
    );
    return this.controls.setPaused(
      user.tenantId,
      user.userId,
      input.paused === true,
    );
  }

  @Put('whatsapp/:channelId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Set the WhatsApp sender marketing pause' })
  setSender(
    @CurrentUser() user: AuthUserPayload,
    @Param('channelId') channelId: string,
    @Body() input: SetMarketingPauseDto,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede modificar los controles de Marketing.',
    );
    return this.controls.setPaused(
      user.tenantId,
      user.userId,
      input.paused === true,
      channelId,
    );
  }
}
