CREATE TYPE "MarketingPurchaseSegment" AS ENUM ('no_purchase', 'first_purchase', 'returning');

ALTER TABLE "MarketingCampaignSimulationRecipient"
  ADD COLUMN "purchaseSegment" "MarketingPurchaseSegment";
