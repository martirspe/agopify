ALTER TABLE "AuthAction"
ADD COLUMN "subjectHash" TEXT,
ADD COLUMN "codeHash" TEXT,
ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "AuthAction_subjectHash_purpose_createdAt_idx" ON "AuthAction"("subjectHash", "purpose", "createdAt");
