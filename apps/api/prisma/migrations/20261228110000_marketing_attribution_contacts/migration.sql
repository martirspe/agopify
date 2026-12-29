CREATE TABLE "MarketingOrderContact" (
  "orderId" TEXT NOT NULL REFERENCES "MarketingOrderAttribution" ("orderId") ON DELETE CASCADE ON UPDATE CASCADE,
  "tenantId" TEXT NOT NULL,
  "referenceId" TEXT NOT NULL,
  "observedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("orderId", "referenceId", "observedAt"),
  FOREIGN KEY ("tenantId", "referenceId") REFERENCES "MarketingReference" ("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MarketingOrderContact_origin_idx"
  ON "MarketingOrderContact" ("tenantId", "referenceId", "orderId");
