CREATE TYPE "MarketingExperimentGroup" AS ENUM ('A', 'B', 'CONTROL');

ALTER TABLE "MarketingCampaignSimulationRecipient"
  ADD COLUMN "experimentGroup" "MarketingExperimentGroup";

ALTER TABLE "WhatsAppDeliveryReceipt"
  ADD COLUMN "firstDeliveredAt" TIMESTAMP(3);

CREATE TABLE "MarketingExperimentExposure" (
  "tenantId" TEXT NOT NULL,
  "campaignId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "recipientKey" TEXT NOT NULL,
  "channelId" TEXT NOT NULL,
  "providerMessageId" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "referenceId" TEXT,
  CONSTRAINT "MarketingExperimentExposure_pkey" PRIMARY KEY ("tenantId", "campaignId", "revision", "recipientKey"),
  CONSTRAINT "MarketingExperimentExposure_assignment_fkey"
    FOREIGN KEY ("tenantId", "campaignId", "revision", "recipientKey")
    REFERENCES "MarketingCampaignSimulationRecipient"("tenantId", "campaignId", "revision", "recipientKey")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MarketingExperimentExposure_messageId_fkey"
    FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MarketingExperimentExposure_tenantId_referenceId_fkey"
    FOREIGN KEY ("tenantId", "referenceId") REFERENCES "MarketingReference"("tenantId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MarketingExperimentExposure_messageId_key" ON "MarketingExperimentExposure"("messageId");
CREATE UNIQUE INDEX "MarketingExperimentExposure_provider_key" ON "MarketingExperimentExposure"("channelId", "providerMessageId");
CREATE UNIQUE INDEX "MarketingExperimentExposure_reference_key" ON "MarketingExperimentExposure"("tenantId", "referenceId");
