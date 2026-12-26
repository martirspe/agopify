CREATE INDEX "Conversation_tenantId_createdAt_id_idx" ON "Conversation" ("tenantId", "createdAt", "id");
CREATE INDEX "CustomerIdentityLink_tenantId_createdAt_id_idx" ON "CustomerIdentityLink" ("tenantId", "createdAt", "id");
CREATE INDEX "ManualCustomer_tenantId_id_idx" ON "ManualCustomer" ("tenantId", "id");
CREATE INDEX "Order_tenantId_createdAt_id_idx" ON "Order" ("tenantId", "createdAt", "id");
