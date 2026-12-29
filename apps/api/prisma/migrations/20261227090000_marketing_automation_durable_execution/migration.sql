CREATE TYPE "MarketingAutomationExecutionStatus" AS ENUM ('COMPLETED', 'WAITING', 'CANCELLED', 'EXPIRED');

ALTER TABLE "MarketingAutomationMatch"
    ADD COLUMN "executionStatus" "MarketingAutomationExecutionStatus" NOT NULL DEFAULT 'COMPLETED',
    ADD COLUMN "resumeAt" TIMESTAMPTZ(3),
    ADD COLUMN "checkpoint" JSONB,
    ADD CONSTRAINT "MarketingAutomationMatch_waiting_check" CHECK (
      ("executionStatus" = 'WAITING' AND "resumeAt" IS NOT NULL AND jsonb_typeof("checkpoint") = 'object' AND "checkpoint" IS NOT NULL)
      OR ("executionStatus" <> 'WAITING' AND "resumeAt" IS NULL AND "checkpoint" IS NULL)
    );

CREATE INDEX "MarketingAutomationMatch_resume_idx" ON "MarketingAutomationMatch"("executionStatus", "resumeAt");
