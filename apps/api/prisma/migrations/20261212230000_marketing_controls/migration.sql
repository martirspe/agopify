ALTER TABLE "Tenant" ADD COLUMN "marketingPaused" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Channel" ADD COLUMN "marketingPaused" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "MarketingControlChange" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "channelId" TEXT,
  "actorId" TEXT NOT NULL,
  "paused" BOOLEAN NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "MarketingControlChange_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "MarketingControlChange_tenantId_fkey" FOREIGN KEY ("tenantId")
    REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MarketingControlChange_tenantId_createdAt_idx"
  ON "MarketingControlChange" ("tenantId", "createdAt");
