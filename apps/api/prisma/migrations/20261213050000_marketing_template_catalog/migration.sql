CREATE TABLE "MarketingTemplateCatalog" (
  "tenantId" TEXT NOT NULL,
  "wabaId" TEXT NOT NULL,
  "templates" JSONB NOT NULL,
  "syncStartedAt" TIMESTAMP(6) NOT NULL,
  "syncedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MarketingTemplateCatalog_pkey" PRIMARY KEY ("tenantId", "wabaId"),
  CONSTRAINT "MarketingTemplateCatalog_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
