import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UseInterceptors,
} from '@nestjs/common';
import { AuthResponseInterceptor } from '../auth/auth-browser';
import { ApiBearerAuth, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import {
  CurrentOperator,
  PlatformPermissions,
} from './platform-permissions.decorator';
import type { PlatformOperator } from './platform-operator';
import { PlatformOperationsService } from './platform-operations.service';
import {
  PlatformActivationDto,
  PlatformListDto,
  PlatformOperatorDto,
  PlatformOverviewDto,
  PlatformSuspensionDto,
  PlatformRecoveryDto,
  PlatformTrialDto,
} from './platform-operations.dto';

@ApiTags('platform-operations')
@ApiBearerAuth()
@PlatformPermissions()
@UseInterceptors(AuthResponseInterceptor)
@Controller('platform')
export class PlatformOperationsController {
  constructor(private readonly operations: PlatformOperationsService) {}
  @ApiOkResponse({ type: PlatformOverviewDto })
  @Get('overview') @PlatformPermissions('metrics.read') overview(): Promise<PlatformOverviewDto> {
    return this.operations.overview();
  }
  @Get('tenants') @PlatformPermissions('tenants.read') tenants(
    @Query() query: PlatformListDto,
  ) {
    return this.operations.tenants(query);
  }
  @Get('tenants/:id') @PlatformPermissions('tenants.read') detail(
    @Param('id') id: string,
  ) {
    return this.operations.detail(id);
  }
  @Get('tenants/:id/payments')
  @PlatformPermissions('billing.read')
  tenantPayments(@Param('id') id: string, @Query() query: PlatformListDto) {
    return this.operations.payments(query, id);
  }
  @Get('tenants/:id/members')
  @PlatformPermissions('accounts.recover')
  members(@Param('id') id: string) { return this.operations.members(id); }

  @Post('tenants/:id/members/:userId/recovery')
  @PlatformPermissions('accounts.recover')
  @RateLimit('platform-account-recovery', 5)
  recoverMember(@CurrentOperator() operator: PlatformOperator, @Param('id') id: string, @Param('userId') userId: string, @Body() dto: PlatformRecoveryDto) {
    return this.operations.recoverMember(operator.userId, id, userId, dto.reason);
  }
  @Post('tenants/:id/activation')
  @PlatformPermissions('billing.grant')
  activate(
    @CurrentOperator() operator: PlatformOperator,
    @Param('id') id: string,
    @Body() dto: PlatformActivationDto,
  ) {
    return this.operations.activate(operator.userId, id, dto);
  }
  @Post('tenants/:id/trial')
  @PlatformPermissions('billing.grant')
  activateTrial(
    @CurrentOperator() operator: PlatformOperator,
    @Param('id') id: string,
    @Body() dto: PlatformTrialDto,
  ) {
    return this.operations.activateTrial(operator.userId, id, dto);
  }
  @Post('tenants/:id/suspension')
  @PlatformPermissions('tenants.suspend')
  suspend(
    @CurrentOperator() operator: PlatformOperator,
    @Param('id') id: string,
    @Body() dto: PlatformSuspensionDto,
  ) {
    return this.operations.suspend(operator.userId, id, dto);
  }
  @Get('payments') @PlatformPermissions('billing.read') payments(
    @Query() query: PlatformListDto,
  ) {
    return this.operations.payments(query);
  }
  @Get('operators') @PlatformPermissions('operators.manage') operators() {
    return this.operations.operators();
  }
  @Post('operators') @PlatformPermissions('operators.manage') changeOperator(
    @CurrentOperator() operator: PlatformOperator,
    @Body() dto: PlatformOperatorDto,
  ) {
    return this.operations.changeOperator(operator.userId, dto);
  }
  @Get('audit') @PlatformPermissions('audit.read') audit(
    @Query() query: PlatformListDto,
  ) {
    return this.operations.audit(query);
  }
}
