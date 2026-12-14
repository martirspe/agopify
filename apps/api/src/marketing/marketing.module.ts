import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { MetaWhatsAppModule } from '../channels/meta-whatsapp.module';
import { MarketingController } from './marketing.controller';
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

@Module({
  imports: [BillingModule, MetaWhatsAppModule],
  controllers: [
    MarketingController,
    MarketingConsentController,
    MarketingControlsController,
    MarketingTemplateCatalogController,
    MarketingTemplateDraftsController,
  ],
  providers: [
    MarketingService,
    MarketingConsentService,
    MarketingConsentRetentionService,
    MarketingControlsService,
    MarketingTemplateCatalogService,
    MarketingTemplateDraftsService,
  ],
})
export class MarketingModule {}
