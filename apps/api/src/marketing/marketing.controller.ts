import { Controller, Get, Header } from '@nestjs/common';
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
import { MarketingService } from './marketing.service';

@ApiTags('marketing')
@ApiBearerAuth()
@Controller('marketing')
export class MarketingController {
  constructor(private readonly marketing: MarketingService) {}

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
