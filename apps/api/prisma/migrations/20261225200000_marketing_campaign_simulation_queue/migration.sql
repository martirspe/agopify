CREATE TYPE "MarketingCampaignSimulationJobStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED');

CREATE TABLE "MarketingCampaignSimulationJob" (
    "tenantId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "MarketingCampaignSimulationJobStatus" NOT NULL DEFAULT 'PENDING',
    CONSTRAINT "MarketingCampaignSimulationJob_pkey" PRIMARY KEY ("tenantId", "campaignId"),
    CONSTRAINT "MarketingCampaignSimulationJob_tenantId_campaignId_fkey"
        FOREIGN KEY ("tenantId", "campaignId") REFERENCES "MarketingCampaign"("tenantId", "id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MarketingCampaignSimulationJob_due_idx"
    ON "MarketingCampaignSimulationJob"("status", "dueAt", "campaignId");

INSERT INTO "MarketingCampaignSimulationJob" ("tenantId", "campaignId", "revision", "dueAt")
SELECT "tenantId", "id", "revision", "scheduledAt"
FROM "MarketingCampaign"
WHERE "status" = 'DRAFT' AND "scheduledAt" > CURRENT_TIMESTAMP;
