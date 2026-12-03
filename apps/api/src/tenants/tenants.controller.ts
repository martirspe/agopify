import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/auth.decorators';
import { assertManager, MANAGER_ROLES } from '../common/roles';
import type { AuthUserPayload } from '../common/types/auth-user';
import { RateLimit } from '../rate-limit/rate-limit.decorator';
import { UpdateBusinessSetupDto } from './dto/update-business-setup.dto';
import { UpdateTenantDto } from './dto/update-tenant.dto';
import { TenantsService } from './tenants.service';

@ApiTags('tenants')
@ApiBearerAuth()
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenantsService: TenantsService) {}

  @Get('me')
  getMe(@CurrentUser() user: AuthUserPayload) {
    return this.tenantsService.getCurrent(user.tenantId);
  }

  @Get('me/setup')
  getSetup(@CurrentUser() user: AuthUserPayload) {
    return this.tenantsService.getSetup(user.tenantId, MANAGER_ROLES.includes(user.membershipRole));
  }

  @Patch('me/setup')
  @RateLimit('business-setup-update', 30)
  updateSetup(@CurrentUser() user: AuthUserPayload, @Body() dto: UpdateBusinessSetupDto) {
    assertManager(user, 'Solo propietarios y administradores pueden configurar los primeros pasos.');
    return this.tenantsService.updateSetup(user.tenantId, dto.offerKind);
  }

  @Patch('me')
  updateMe(
    @CurrentUser() user: AuthUserPayload,
    @Body() dto: UpdateTenantDto,
  ) {
    return this.tenantsService.updateCurrent(user.tenantId, dto);
  }
}
