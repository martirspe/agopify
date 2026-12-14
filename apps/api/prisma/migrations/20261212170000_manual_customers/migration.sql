CREATE TABLE "ManualCustomer" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ManualCustomer_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ManualCustomer_tenantId_createdAt_idx" ON "ManualCustomer"("tenantId", "createdAt");
ALTER TABLE "ManualCustomer" ADD CONSTRAINT "ManualCustomer_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
