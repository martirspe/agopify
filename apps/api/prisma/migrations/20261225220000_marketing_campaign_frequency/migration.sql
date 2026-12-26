ALTER TABLE "MarketingCampaign"
    ADD COLUMN "frequencyLimit" INTEGER,
    ADD CONSTRAINT "MarketingCampaign_frequencyLimit_check" CHECK ("frequencyLimit" BETWEEN 1 AND 100);

CREATE TABLE "MarketingCampaignSimulationRecipient" (
    "tenantId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "recipientKey" TEXT NOT NULL,
    "executedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "MarketingCampaignSimulationRecipient_pkey"
        PRIMARY KEY ("tenantId", "campaignId", "revision", "recipientKey"),
    CONSTRAINT "MarketingCampaignSimulationRecipient_simulation_fkey"
        FOREIGN KEY ("tenantId", "campaignId", "revision")
        REFERENCES "MarketingCampaignSimulation"("tenantId", "campaignId", "revision")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MarketingCampaignSimulationRecipient_frequency_idx"
    ON "MarketingCampaignSimulationRecipient" ("tenantId", "recipientKey", "executedAt");
