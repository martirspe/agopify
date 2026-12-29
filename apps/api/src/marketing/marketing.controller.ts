import {
  Controller,
  Body,
  Get,
  Header,
  Param,
  ParseEnumPipe,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import {
  AttributionSource,
  MarketingService,
  type DashboardDimension,
  dashboardDimensions,
  type AttributionModel,
} from './marketing.service';

class AttributionQuery {
  @IsOptional()
  @IsIn(['DIRECT', 'FIRST_TOUCH', 'LAST_TOUCH'])
  model?: AttributionModel;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  windowDays?: number;
}

class ReferenceOptions {
  @IsOptional()
  @IsIn(['A', 'B'])
  variant?: 'A' | 'B';
}

class DashboardQuery extends AttributionQuery {
  @IsOptional()
  @Type(() => Number)
  @IsIn([7, 30, 90])
  days?: number;

  @IsOptional()
  @IsIn(dashboardDimensions)
  dimension?: DashboardDimension;
}

@ApiTags('marketing')
@ApiBearerAuth()
@Controller('marketing')
export class MarketingController {
  constructor(private readonly marketing: MarketingService) {}

  @Post('attribution/:source/:id/:revision/references')
  @Header('Cache-Control', 'no-store')
  issueReference(
    @CurrentUser() user: AuthUserPayload,
    @Param('source', new ParseEnumPipe(AttributionSource))
    source: AttributionSource,
    @Param('id') id: string,
    @Param('revision', ParseIntPipe) revision: number,
    @Body() options: ReferenceOptions = {},
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede generar referencias.',
    );
    return this.marketing.issueReference(
      user.tenantId,
      user.userId,
      source,
      id,
      revision,
      options.variant,
    );
  }

  @Get('attribution/:source/:id')
  @Header('Cache-Control', 'no-store')
  attribution(
    @CurrentUser() user: AuthUserPayload,
    @Param('source', new ParseEnumPipe(AttributionSource))
    source: AttributionSource,
    @Param('id') id: string,
    @Query() query: AttributionQuery,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede consultar la atribución.',
    );
    return this.marketing.attribution(
      user.tenantId,
      source,
      id,
      query.model,
      query.windowDays,
    );
  }

  @Get('dashboard')
  @Header('Cache-Control', 'no-store')
  dashboard(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: DashboardQuery,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede consultar el panel.',
    );
    return this.marketing.dashboard(
      user.tenantId,
      query.model,
      query.windowDays,
      query.days,
      query.dimension,
    );
  }

  @Get('dashboard/comparison')
  @Header('Cache-Control', 'no-store')
  comparison(
    @CurrentUser() user: AuthUserPayload,
    @Query() query: DashboardQuery,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede comparar resultados.',
    );
    return this.marketing.comparison(
      user.tenantId,
      query.model,
      query.windowDays,
      query.days,
    );
  }

  @Get('whatsapp/:channelId/message-metrics')
  @Header('Cache-Control', 'no-store')
  messageMetrics(
    @CurrentUser() user: AuthUserPayload,
    @Param('channelId') channelId: string,
  ) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede ver Marketing.',
    );
    return this.marketing.messageMetrics(user.tenantId, channelId);
  }

  @Get('overview')
  @Header('Cache-Control', 'no-store')
  @ApiUnauthorizedResponse({ description: 'Business authentication required' })
  @ApiForbiddenResponse({ description: 'Manager role required' })
  @ApiOkResponse({
    description: 'Marketing workspace and dispatch status',
    schema: {
      oneOf: [
        {
          type: 'object',
          required: ['enabled'],
          properties: {
            enabled: { type: 'boolean', enum: [false] },
            reason: { type: 'string', enum: ['PLAN_REQUIRED'] },
          },
        },
        {
          type: 'object',
          required: ['enabled', 'whatsapp', 'dispatch'],
          properties: {
            enabled: { type: 'boolean', enum: [true] },
            whatsapp: {
              type: 'object',
              required: ['connectedSenders'],
              properties: {
                connectedSenders: { type: 'integer', minimum: 0 },
              },
            },
            dispatch: {
              type: 'object',
              required: ['decision', 'reason'],
              properties: {
                decision: { type: 'string', enum: ['DENY'] },
                reason: { type: 'string', enum: ['DISPATCH_DISABLED'] },
              },
            },
          },
        },
      ],
    },
  })
  overview(@CurrentUser() user: AuthUserPayload) {
    assertManager(
      user,
      'Solo el dueño o un administrador puede ver Marketing.',
    );
    return this.marketing.overview(user.tenantId);
  }
}
