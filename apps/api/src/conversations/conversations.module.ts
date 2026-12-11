import { Module } from '@nestjs/common';
import { AgentRuntimeModule } from '../agent-runtime/agent-runtime.module';
import { BillingModule } from '../billing/billing.module';
import { AppointmentsModule } from '../appointments/appointments.module';
import { CatalogModule } from '../catalog/catalog.module';
import { MetaWhatsAppModule } from '../channels/meta-whatsapp.module';
import { CheckoutModule } from '../checkout/checkout.module';
import { ConversationsController } from './conversations.controller';
import { ConversationsService } from './conversations.service';
import { SalesInfrastructureModule } from '../agent-runtime/sales-infrastructure.module';
import { SalesGatewayService } from './sales-gateway.service';
import { LeadScoringService } from '../agent-runtime/lead-scoring.service';
import { AiModelsModule } from '../ai-models/ai-models.module';

@Module({
  imports: [AgentRuntimeModule, AppointmentsModule, MetaWhatsAppModule, BillingModule, CatalogModule, CheckoutModule, SalesInfrastructureModule, AiModelsModule],
  controllers: [ConversationsController],
  providers: [ConversationsService, SalesGatewayService, LeadScoringService],
  exports: [ConversationsService],
})
export class ConversationsModule {}
