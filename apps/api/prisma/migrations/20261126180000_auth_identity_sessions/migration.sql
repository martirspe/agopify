-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "googleSubject" TEXT,
ADD COLUMN     "passwordLoginEnabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "RefreshToken" ADD COLUMN     "device" TEXT NOT NULL DEFAULT 'Dispositivo',
ADD COLUMN     "sessionId" TEXT;
UPDATE "RefreshToken" SET "sessionId" = "id" WHERE "sessionId" IS NULL;
ALTER TABLE "RefreshToken" ALTER COLUMN "sessionId" SET NOT NULL;

-- CreateTable
CREATE TABLE "AuthAction" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "tokenHash" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "context" JSONB,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuthAction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AuthAction_tokenHash_key" ON "AuthAction"("tokenHash");

-- CreateIndex
CREATE INDEX "AuthAction_userId_purpose_createdAt_idx" ON "AuthAction"("userId", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "AuthAction_expiresAt_idx" ON "AuthAction"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_googleSubject_key" ON "User"("googleSubject");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_sessionId_revokedAt_idx" ON "RefreshToken"("userId", "sessionId", "revokedAt");

-- AddForeignKey
ALTER TABLE "AuthAction" ADD CONSTRAINT "AuthAction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

