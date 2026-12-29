BEGIN;

CREATE TABLE "MarketingReference" (
  "tenantId" TEXT NOT NULL REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "id" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "campaignId" TEXT,
  "triggerId" TEXT,
  "revision" INTEGER NOT NULL,
  "issuedBy" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("tenantId", "id"),
  CONSTRAINT "MarketingReference_source_check"
    CHECK (num_nonnulls("campaignId", "triggerId") = 1 AND "revision" > 0 AND "expiresAt" > "createdAt")
);

CREATE UNIQUE INDEX "MarketingReference_tenantId_tokenHash_key" ON "MarketingReference" ("tenantId", "tokenHash");
CREATE INDEX "MarketingReference_tenantId_campaignId_revision_idx" ON "MarketingReference" ("tenantId", "campaignId", "revision");
CREATE INDEX "MarketingReference_tenantId_triggerId_revision_idx" ON "MarketingReference" ("tenantId", "triggerId", "revision");

CREATE TABLE "MarketingOrderAttribution" (
  "orderId" TEXT PRIMARY KEY REFERENCES "Order" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "tenantId" TEXT NOT NULL,
  "referenceId" TEXT NOT NULL,
  CONSTRAINT "MarketingOrderAttribution_tenantId_referenceId_fkey"
    FOREIGN KEY ("tenantId", "referenceId") REFERENCES "MarketingReference" ("tenantId", "id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MarketingOrderAttribution_tenantId_referenceId_idx" ON "MarketingOrderAttribution" ("tenantId", "referenceId");

COMMIT;
