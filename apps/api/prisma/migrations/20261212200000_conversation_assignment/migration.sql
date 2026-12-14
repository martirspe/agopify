ALTER TABLE "Conversation" ADD COLUMN "assigneeMembershipId" TEXT;

ALTER TABLE "Conversation" ADD CONSTRAINT "Conversation_assigneeMembershipId_fkey"
  FOREIGN KEY ("assigneeMembershipId") REFERENCES "Membership"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "Conversation_tenantId_assigneeMembershipId_idx"
  ON "Conversation"("tenantId", "assigneeMembershipId");
