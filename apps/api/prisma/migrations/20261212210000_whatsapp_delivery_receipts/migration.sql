ALTER TABLE "PaymentReminder" ADD COLUMN "externalMessageId" TEXT;

CREATE TABLE "WhatsAppDeliveryReceipt" (
  "channelId" TEXT NOT NULL REFERENCES "Channel"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "externalId" TEXT NOT NULL,
  "rank" INTEGER NOT NULL,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("channelId", "externalId")
);
CREATE INDEX "WhatsAppDeliveryReceipt_receivedAt_idx" ON "WhatsAppDeliveryReceipt"("receivedAt");
