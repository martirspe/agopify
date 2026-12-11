CREATE TABLE "SalesOpportunity" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "score" INTEGER NOT NULL DEFAULT 0,
  "temperature" TEXT NOT NULL DEFAULT 'UNQUALIFIED',
  "scoringVersion" INTEGER NOT NULL DEFAULT 1,
  "lastSignalAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SalesOpportunity_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "SalesOpportunity_conversationId_key" ON "SalesOpportunity"("conversationId");
CREATE UNIQUE INDEX "SalesOpportunity_tenantId_conversationId_key" ON "SalesOpportunity"("tenantId", "conversationId");
CREATE INDEX "SalesOpportunity_tenantId_score_idx" ON "SalesOpportunity"("tenantId", "score");
ALTER TABLE "SalesOpportunity" ADD CONSTRAINT "SalesOpportunity_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SalesOpportunity" ADD CONSTRAINT "SalesOpportunity_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "LeadScoreEvent" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "conversationId" TEXT NOT NULL,
  "opportunityId" TEXT NOT NULL,
  "messageId" TEXT NOT NULL,
  "signal" TEXT NOT NULL,
  "previousScore" INTEGER NOT NULL,
  "score" INTEGER NOT NULL,
  "points" INTEGER NOT NULL,
  "ruleVersion" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LeadScoreEvent_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LeadScoreEvent_tenantId_messageId_signal_key" ON "LeadScoreEvent"("tenantId", "messageId", "signal");
CREATE INDEX "LeadScoreEvent_tenantId_opportunityId_createdAt_idx" ON "LeadScoreEvent"("tenantId", "opportunityId", "createdAt");
ALTER TABLE "LeadScoreEvent" ADD CONSTRAINT "LeadScoreEvent_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeadScoreEvent" ADD CONSTRAINT "LeadScoreEvent_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LeadScoreEvent" ADD CONSTRAINT "LeadScoreEvent_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "SalesOpportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
