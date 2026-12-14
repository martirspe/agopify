CREATE TABLE "CustomerIdentityLink" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "whatsappId" TEXT NOT NULL REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "instagramId" TEXT NOT NULL REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "codeHash" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "whatsappConfirmedAt" TIMESTAMP(3),
    "instagramConfirmedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "revokedBy" TEXT
);

CREATE UNIQUE INDEX "CustomerIdentityLink_tenantId_codeHash_key" ON "CustomerIdentityLink"("tenantId", "codeHash");
CREATE INDEX "CustomerIdentityLink_tenantId_whatsappId_idx" ON "CustomerIdentityLink"("tenantId", "whatsappId");
CREATE INDEX "CustomerIdentityLink_tenantId_instagramId_idx" ON "CustomerIdentityLink"("tenantId", "instagramId");
