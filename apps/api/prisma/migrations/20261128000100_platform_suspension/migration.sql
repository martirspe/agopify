-- Administrative suspension is independent from the paid subscription period.
ALTER TABLE "Tenant" ADD COLUMN "suspendedAt" TIMESTAMP(3);
