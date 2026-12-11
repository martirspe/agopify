CREATE TABLE "SalesScoringPolicy" (
  "tenantId" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1,
  "weights" JSONB NOT NULL,
  "windowDays" INTEGER NOT NULL DEFAULT 30,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SalesScoringPolicy_pkey" PRIMARY KEY ("tenantId")
);
ALTER TABLE "SalesScoringPolicy" ADD CONSTRAINT "SalesScoringPolicy_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeadScoreEvent" ADD COLUMN "source" TEXT NOT NULL DEFAULT 'AGENT';
ALTER TABLE "LeadScoreEvent" ADD COLUMN "reason" TEXT;
ALTER TABLE "LeadScoreEvent" ADD COLUMN "actorUserId" TEXT;
ALTER TABLE "LeadScoreEvent" ADD COLUMN "inputPoints" INTEGER;
ALTER TABLE "LeadScoreEvent" ADD COLUMN "initialPoints" INTEGER;
ALTER TABLE "LeadScoreEvent" ADD COLUMN "projectionVersion" INTEGER NOT NULL DEFAULT 1;
