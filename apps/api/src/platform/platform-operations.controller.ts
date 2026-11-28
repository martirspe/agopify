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
import { ApiTags } from '@nestjs/swagger';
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
  PlatformSuspensionDto,
} from './platform-operations.dto';

@ApiTags('platform-operations')
@PlatformPermissions()
@UseInterceptors(AuthResponseInterceptor)
@Controller('platform')
export class PlatformOperationsController {
  constructor(private readonly operations: PlatformOperationsService) {}
  @Get('overview') @PlatformPermissions('metrics.read') overview() {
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
  @Post('tenants/:id/activation')
  @PlatformPermissions('billing.grant')
  activate(
    @CurrentOperator() operator: PlatformOperator,
    @Param('id') id: string,
    @Body() dto: PlatformActivationDto,
  ) {
    return this.operations.activate(operator.userId, id, dto);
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
