ALTER TABLE "Tenant" ALTER COLUMN "planTier" SET DEFAULT 'START';

-- Existing unpaid trials adopt Inicia while retaining their original expiry date.
UPDATE "Tenant"
SET "planTier" = 'START'
WHERE "planTrial" = true AND "planTier" = 'GROW';
