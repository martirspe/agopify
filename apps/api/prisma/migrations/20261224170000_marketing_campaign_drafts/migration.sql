CREATE TYPE "MarketingCampaignObjective" AS ENUM (
    'GENERATE_SALES', 'WIN_BACK_CUSTOMERS', 'BUILD_LOYALTY', 'PROMOTE_PRODUCTS',
    'ANNOUNCE_NEWS', 'RECOVER_OPPORTUNITIES', 'CUSTOM'
);

CREATE TYPE "MarketingCampaignStatus" AS ENUM ('DRAFT');

CREATE TABLE "MarketingCampaign" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "objective" "MarketingCampaignObjective",
    "status" "MarketingCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketingCampaign_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "MarketingCampaign_tenantId_fkey" FOREIGN KEY ("tenantId")
        REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MarketingCampaign_tenantId_updatedAt_id_idx"
    ON "MarketingCampaign"("tenantId", "updatedAt" DESC, "id");
