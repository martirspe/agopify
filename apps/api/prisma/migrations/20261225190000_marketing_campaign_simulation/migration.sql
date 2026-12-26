CREATE TYPE "MarketingCampaignSimulationStatus" AS ENUM ('COMPLETED', 'BLOCKED');

ALTER TABLE "MarketingCampaign"
    ADD CONSTRAINT "MarketingCampaign_tenantId_id_key" UNIQUE ("tenantId", "id");

CREATE TABLE "MarketingCampaignSimulation" (
    "tenantId" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "scheduledAt" TIMESTAMPTZ(3) NOT NULL,
    "executedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "MarketingCampaignSimulationStatus" NOT NULL,
    "result" JSONB NOT NULL,
    CONSTRAINT "MarketingCampaignSimulation_pkey" PRIMARY KEY ("tenantId", "campaignId", "revision"),
    CONSTRAINT "MarketingCampaignSimulation_tenantId_campaignId_fkey"
        FOREIGN KEY ("tenantId", "campaignId") REFERENCES "MarketingCampaign"("tenantId", "id")
        ON DELETE CASCADE ON UPDATE CASCADE
);
