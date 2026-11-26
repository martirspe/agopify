-- Older API instances omit this new column during a rolling deployment.
-- A database default keeps session creation compatible until all instances are updated.
ALTER TABLE "RefreshToken" ALTER COLUMN "sessionId" SET DEFAULT gen_random_uuid()::text;
