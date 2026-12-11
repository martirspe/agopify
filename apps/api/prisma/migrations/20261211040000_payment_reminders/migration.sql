-- CreateEnum
CREATE TYPE "PaymentReminderStatus" AS ENUM ('SCHEDULED', 'PROCESSING', 'SENT', 'CANCELLED', 'SKIPPED', 'FAILED', 'EXPIRED');

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "paymentRemindersIntervenedAt" TIMESTAMP(3),
ADD COLUMN     "paymentRemindersOptedOutAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "PaymentReminder" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "consentMessageId" TEXT NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "scheduledBy" TEXT NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "status" "PaymentReminderStatus" NOT NULL DEFAULT 'SCHEDULED',
    "reason" TEXT,
    "policyVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentReminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReminder_consentMessageId_key" ON "PaymentReminder"("consentMessageId");

-- CreateIndex
CREATE INDEX "PaymentReminder_tenantId_conversationId_createdAt_idx" ON "PaymentReminder"("tenantId", "conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentReminder_status_scheduledAt_idx" ON "PaymentReminder"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "PaymentReminder_status_updatedAt_idx" ON "PaymentReminder"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReminder_tenantId_orderId_key" ON "PaymentReminder"("tenantId", "orderId");

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "SalesOpportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReminder" ADD CONSTRAINT "PaymentReminder_consentMessageId_fkey" FOREIGN KEY ("consentMessageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;
