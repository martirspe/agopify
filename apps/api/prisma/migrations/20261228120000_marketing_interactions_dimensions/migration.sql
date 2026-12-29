BEGIN;

ALTER TABLE "MarketingReference"
  ADD COLUMN "channel" TEXT,
  ADD COLUMN "accountId" TEXT,
  ADD COLUMN "templateKey" TEXT,
  ADD COLUMN "segmentId" TEXT,
  ADD COLUMN "variant" TEXT CHECK ("variant" IN ('A', 'B'));

CREATE TABLE "WhatsAppButtonInteraction" (
  "channelId" TEXT NOT NULL REFERENCES "Channel" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "externalId" TEXT NOT NULL,
  "parentId" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("channelId", "externalId")
);

CREATE INDEX "WhatsAppButtonInteraction_channelId_parentId_idx"
  ON "WhatsAppButtonInteraction" ("channelId", "parentId");

COMMIT;
