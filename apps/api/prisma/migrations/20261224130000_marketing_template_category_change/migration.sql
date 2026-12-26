CREATE TABLE "MarketingTemplateCategoryChange" (
  "tenantId" TEXT NOT NULL,
  "wabaId" TEXT NOT NULL,
  "remoteTemplateId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "category" "MarketingTemplateCategory" NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "receivedAt" TIMESTAMP(6) NOT NULL,
  PRIMARY KEY ("tenantId", "wabaId", "remoteTemplateId"),
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
