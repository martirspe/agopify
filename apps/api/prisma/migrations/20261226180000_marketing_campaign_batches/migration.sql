ALTER TABLE "MarketingCampaign"
    ADD COLUMN "dailyLimit" INTEGER,
    ADD COLUMN "batchSize" INTEGER,
    ADD COLUMN "batchIntervalMinutes" INTEGER,
    ADD COLUMN "batchAnchor" TEXT,
    ADD COLUMN "batchProcessed" INTEGER NOT NULL DEFAULT 0,
    ADD CONSTRAINT "MarketingCampaign_batch_check" CHECK (
        ("dailyLimit" IS NULL OR ("scheduledAt" IS NOT NULL AND "dailyLimit" BETWEEN 1 AND 100000))
        AND (("batchSize" IS NULL AND "batchIntervalMinutes" IS NULL)
             OR ("scheduledAt" IS NOT NULL AND num_nonnulls("batchSize", "batchIntervalMinutes") = 2
                 AND "batchSize" BETWEEN 1 AND 1000 AND "batchIntervalMinutes" BETWEEN 1 AND 1440))
        AND (("batchAnchor" IS NULL AND "batchProcessed" = 0)
             OR ("batchAnchor" IS NOT NULL AND "batchProcessed" > 0
                 AND ("dailyLimit" IS NOT NULL OR "batchSize" IS NOT NULL)))
    );

CREATE TABLE "MarketingCampaignPendingRecipient" (
    "tenantId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "recipientKey" TEXT NOT NULL,
    PRIMARY KEY ("tenantId", "campaignId", "recipientKey"),
    FOREIGN KEY ("tenantId", "campaignId") REFERENCES "MarketingCampaign" ("tenantId", "id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MarketingCampaignSimulationRecipient_daily_idx"
    ON "MarketingCampaignSimulationRecipient" ("tenantId", "campaignId", "executedAt");
