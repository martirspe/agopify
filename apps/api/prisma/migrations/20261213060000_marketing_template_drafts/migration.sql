CREATE TYPE "MarketingTemplateCategory" AS ENUM ('MARKETING', 'UTILITY', 'AUTHENTICATION');

CREATE TABLE "MarketingTemplateDraft" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "requestedCategory" "MarketingTemplateCategory" NOT NULL,
  "body" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MarketingTemplateDraft_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketingTemplateDraft_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MarketingTemplateDraft_tenantId_name_language_key"
  ON "MarketingTemplateDraft" ("tenantId", "name", "language");
CREATE INDEX "MarketingTemplateDraft_tenantId_updatedAt_id_idx"
  ON "MarketingTemplateDraft" ("tenantId", "updatedAt", "id");
