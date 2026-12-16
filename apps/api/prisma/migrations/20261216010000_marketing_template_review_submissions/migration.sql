CREATE TYPE "MarketingTemplateReviewMode" AS ENUM ('SIMULATED', 'REMOTE');

CREATE TYPE "MarketingTemplateReviewStatus" AS ENUM (
  'PENDING',
  'REJECTED',
  'APPROVED',
  'PAUSED',
  'DISABLED',
  'IN_APPEAL'
);

CREATE TABLE "MarketingTemplateReviewSubmission" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "wabaId" TEXT NOT NULL,
  "draftId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "submissionKey" TEXT NOT NULL,
  "mode" "MarketingTemplateReviewMode" NOT NULL,
  "status" "MarketingTemplateReviewStatus" NOT NULL,
  "requestSnapshot" JSONB NOT NULL,
  "remoteTemplateId" TEXT,
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reconciledAt" TIMESTAMP(3),
  CONSTRAINT "MarketingTemplateReviewSubmission_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketingTemplateReviewSubmission_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MarketingTemplateReviewSubmission_tenantId_submissionKey_key"
  ON "MarketingTemplateReviewSubmission"("tenantId", "submissionKey");
CREATE INDEX "MarketingTemplateReviewSubmission_tenantId_draftId_submittedAt_idx"
  ON "MarketingTemplateReviewSubmission"("tenantId", "draftId", "submittedAt" DESC);
CREATE INDEX "MarketingTemplateReviewSubmission_tenantId_wabaId_status_submittedAt_idx"
  ON "MarketingTemplateReviewSubmission"("tenantId", "wabaId", "status", "submittedAt");
