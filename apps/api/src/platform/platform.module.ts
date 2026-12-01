import { AuthBrowser } from '../auth/auth-browser';
import { AuthModule } from '../auth/auth.module';
import { BillingModule } from '../billing/billing.module';
import { PlatformOperationsController } from './platform-operations.controller';
import { PlatformOperationsService } from './platform-operations.service';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformAuthService } from './platform-auth.service';
import { PlatformJwtStrategy } from './platform-jwt.strategy';
import {
  PlatformAuthController,
  PlatformController,
} from './platform.controller';

@Module({
  imports: [AuthModule, BillingModule, PassportModule, JwtModule.register({})],
  controllers: [PlatformOperationsController, PlatformAuthController, PlatformController],
  providers: [AuthBrowser, PlatformOperationsService, PlatformAuthService, PlatformAuditService, PlatformJwtStrategy],
  exports: [PlatformAuditService],
})
export class PlatformModule {}
