import { Module } from '@nestjs/common';
import { MarketingAutomationController } from './marketing-automation.controller';
import { MarketingAutomationService } from './marketing-automation.service';
import { MarketingAutomationSimulationWorker } from './marketing-automation-simulation.worker';
import { CustomersModule } from '../customers/customers.module';
import { MarketingAudienceController } from './marketing-audience.controller';
import { MarketingAudienceService } from './marketing-audience.service';
import { BillingModule } from '../billing/billing.module';
import { MetaWhatsAppModule } from '../channels/meta-whatsapp.module';
import { MarketingController } from './marketing.controller';
import { MarketingProductsController } from './marketing-products.controller';
import { MarketingFollowUpController } from './marketing-follow-up.controller';
import { MarketingFollowUpService } from './marketing-follow-up.service';
import { ConversionModule } from '../conversion/conversion.module';
import { StorefrontModule } from '../storefront/storefront.module';
import { MarketingService } from './marketing.service';
import { MarketingConsentController } from './marketing-consent.controller';
import { MarketingConsentService } from './marketing-consent.service';
import { MarketingConsentRetentionService } from './marketing-consent-retention.service';
import { MarketingControlsController } from './marketing-controls.controller';
import { MarketingControlsService } from './marketing-controls.service';
import { MarketingTemplateCatalogController } from './marketing-template-catalog.controller';
import { MarketingTemplateCatalogService } from './marketing-template-catalog.service';
import { MarketingTemplateDraftsController } from './marketing-template-drafts.controller';
import { MarketingTemplateDraftsService } from './marketing-template-drafts.service';

import { MarketingCampaignController } from './marketing-campaign.controller';
import { MarketingCampaignService } from './marketing-campaign.service';

import { ConversionInfrastructureModule } from '../conversion/conversion-infrastructure.module';
import { MarketingCampaignSimulationWorker } from './marketing-campaign-simulation.worker';

@Module({
  exports: [MarketingService, MarketingCampaignService],
  imports: [
    BillingModule,
    MetaWhatsAppModule,
    CustomersModule,
    ConversionInfrastructureModule,
    ConversionModule,
    StorefrontModule,
  ],
  controllers: [
    MarketingController,
    MarketingProductsController,
    MarketingFollowUpController,
    MarketingAudienceController,
    MarketingAutomationController,
    MarketingCampaignController,
    MarketingConsentController,
    MarketingControlsController,
    MarketingTemplateCatalogController,
    MarketingTemplateDraftsController,
  ],
  providers: [
    MarketingService,
    MarketingFollowUpService,
    MarketingAudienceService,
    MarketingAutomationService,
    MarketingAutomationSimulationWorker,
    MarketingCampaignService,
    MarketingCampaignSimulationWorker,
    MarketingConsentService,
    MarketingConsentRetentionService,
    MarketingControlsService,
    MarketingTemplateCatalogService,
    MarketingTemplateDraftsService,
  ],
})
export class MarketingModule {}
