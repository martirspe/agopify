BEGIN;

ALTER TABLE "MarketingConsentEvent"
  ALTER COLUMN "conversationId" DROP NOT NULL,
  ADD COLUMN "messageKey" TEXT,
  ADD COLUMN "evidenceErasedAt" TIMESTAMP(3);

UPDATE "MarketingConsentEvent"
SET "messageKey" = encode(sha256(convert_to("messageId", 'UTF8')), 'hex')
WHERE "messageId" IS NOT NULL;

ALTER TABLE "MarketingConsentEvent"
  DROP CONSTRAINT "MarketingConsentEvent_evidence_check",
  ADD CONSTRAINT "MarketingConsentEvent_evidence_check" CHECK (
    (
      "evidenceErasedAt" IS NULL AND "conversationId" IS NOT NULL AND (
        ("source" = 'WHATSAPP_INBOUND' AND "messageId" IS NOT NULL AND "actorId" IS NULL)
        OR ("source" = 'OPERATOR' AND "status" = 'REVOKED' AND "actorId" IS NOT NULL AND "messageId" IS NULL)
      )
    )
    OR (
      "evidenceErasedAt" IS NOT NULL AND "conversationId" IS NULL AND "messageId" IS NULL AND "actorId" IS NULL AND (
        ("source" = 'WHATSAPP_INBOUND' AND "messageKey" IS NOT NULL)
        OR ("source" = 'OPERATOR' AND "status" = 'REVOKED' AND "messageKey" IS NULL)
      )
    )
  );

CREATE UNIQUE INDEX "MarketingConsentEvent_tenantId_messageKey_key"
  ON "MarketingConsentEvent" ("tenantId", "messageKey");

CREATE INDEX "MarketingConsentEvent_retention_idx"
  ON "MarketingConsentEvent" ("occurredAt", "id")
  WHERE "evidenceErasedAt" IS NULL;

COMMIT;
