CREATE TABLE "CustomerOrderLink" (
  "tenantId" TEXT NOT NULL,
  "firstOrderId" TEXT NOT NULL,
  "secondOrderId" TEXT NOT NULL,
  "decision" TEXT NOT NULL CHECK ("decision" IN ('LINKED', 'DISMISSED', 'REVOKED')),
  "decidedBy" TEXT NOT NULL,
  "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("tenantId", "firstOrderId", "secondOrderId"),
  CHECK ("firstOrderId" COLLATE "C" < "secondOrderId" COLLATE "C"),
  FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
