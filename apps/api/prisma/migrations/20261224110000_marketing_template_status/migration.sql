CREATE TABLE "MarketingTemplateStatus" (
  "tenantId" TEXT NOT NULL,
  "wabaId" TEXT NOT NULL,
  "remoteTemplateId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "reason" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(6) NOT NULL,
  CONSTRAINT "MarketingTemplateStatus_pkey" PRIMARY KEY ("tenantId", "wabaId", "remoteTemplateId"),
  CONSTRAINT "MarketingTemplateStatus_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
