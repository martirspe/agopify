CREATE TABLE "MarketingTemplateQuality" (
  "tenantId" TEXT NOT NULL,
  "wabaId" TEXT NOT NULL,
  "remoteTemplateId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "score" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(6) NOT NULL,
  CONSTRAINT "MarketingTemplateQuality_score_check" CHECK ("score" IN ('GREEN', 'YELLOW', 'RED', 'UNKNOWN')),
  CONSTRAINT "MarketingTemplateQuality_pkey" PRIMARY KEY ("tenantId", "wabaId", "remoteTemplateId"),
  CONSTRAINT "MarketingTemplateQuality_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
