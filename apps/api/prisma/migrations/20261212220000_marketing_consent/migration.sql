CREATE TYPE "MarketingConsentStatus" AS ENUM ('GRANTED', 'REVOKED');
CREATE TYPE "MarketingConsentSource" AS ENUM ('WHATSAPP_INBOUND', 'OPERATOR');

CREATE TABLE "MarketingConsentEvent" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "recipientKey" TEXT NOT NULL,
  "channel" "ChannelType" NOT NULL,
  "purpose" TEXT NOT NULL,
  "status" "MarketingConsentStatus" NOT NULL,
  "source" "MarketingConsentSource" NOT NULL,
  "version" INTEGER NOT NULL,
  "conversationId" TEXT NOT NULL,
  "messageId" TEXT,
  "actorId" TEXT,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketingConsentEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketingConsentEvent_tenantId_fkey" FOREIGN KEY ("tenantId")
    REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "MarketingConsentEvent_evidence_check" CHECK (
    ("source" = 'WHATSAPP_INBOUND' AND "messageId" IS NOT NULL AND "actorId" IS NULL)
    OR ("source" = 'OPERATOR' AND "status" = 'REVOKED' AND "actorId" IS NOT NULL AND "messageId" IS NULL)
  )
);
CREATE UNIQUE INDEX "MarketingConsentEvent_tenantId_messageId_key" ON "MarketingConsentEvent" ("tenantId", "messageId");
CREATE INDEX "MarketingConsentEvent_recipient_timeline_idx" ON "MarketingConsentEvent"
  ("tenantId", "recipientKey", "channel", "purpose", "occurredAt" DESC, "status" DESC);
