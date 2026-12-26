CREATE TABLE "MarketingAudience" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "rules" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "MarketingAudience_tenantId_updatedAt_idx" ON "MarketingAudience"("tenantId", "updatedAt");

CREATE TABLE "MarketingAudienceSnapshot" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "audienceId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "rules" JSONB NOT NULL,
  "customerKeys" TEXT[] NOT NULL,
  "eligibleRecipientKeys" TEXT[] NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "MarketingAudienceSnapshot_tenantId_audienceId_createdAt_idx" ON "MarketingAudienceSnapshot"("tenantId", "audienceId", "createdAt");
