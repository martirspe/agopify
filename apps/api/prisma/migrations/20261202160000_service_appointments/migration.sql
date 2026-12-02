-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "appointmentTurn" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "AppointmentSlot" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "channelId" TEXT,
    "productId" TEXT,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "timeZone" TEXT NOT NULL,
    "withdrawnAt" TIMESTAMP(3),
    "bookedAt" TIMESTAMP(3),
    "bookedConversationId" TEXT,
    "bookingCode" TEXT,
    "bookedServiceName" TEXT,
    "bookedPriceCents" INTEGER,
    "bookedCurrency" TEXT,

    CONSTRAINT "AppointmentSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppointmentOffer" (
    "tenantId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "slotId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "selectedAt" TIMESTAMP(3),
    "serviceName" TEXT NOT NULL,
    "priceCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,

    CONSTRAINT "AppointmentOffer_pkey" PRIMARY KEY ("tenantId","conversationId","code")
);

-- CreateIndex
CREATE INDEX "AppointmentSlot_tenantId_startsAt_idx" ON "AppointmentSlot"("tenantId", "startsAt");

-- CreateIndex
CREATE INDEX "AppointmentSlot_tenantId_channelId_startsAt_idx" ON "AppointmentSlot"("tenantId", "channelId", "startsAt");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentSlot_booking_replay_key" ON "AppointmentSlot"("tenantId", "bookedConversationId", "bookingCode");

-- CreateIndex
CREATE INDEX "AppointmentOffer_slotId_idx" ON "AppointmentOffer"("slotId");

-- AddForeignKey
ALTER TABLE "AppointmentSlot" ADD CONSTRAINT "AppointmentSlot_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentSlot" ADD CONSTRAINT "AppointmentSlot_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "Channel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentSlot" ADD CONSTRAINT "AppointmentSlot_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentSlot" ADD CONSTRAINT "AppointmentSlot_bookedConversationId_fkey" FOREIGN KEY ("bookedConversationId") REFERENCES "Conversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentOffer" ADD CONSTRAINT "AppointmentOffer_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentOffer" ADD CONSTRAINT "AppointmentOffer_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentOffer" ADD CONSTRAINT "AppointmentOffer_slotId_fkey" FOREIGN KEY ("slotId") REFERENCES "AppointmentSlot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AppointmentSlot" ADD CONSTRAINT "AppointmentSlot_valid_interval"
  CHECK ("endsAt" > "startsAt");

ALTER TABLE "AppointmentSlot" ADD CONSTRAINT "AppointmentSlot_consistent_booking"
  CHECK (("bookedAt" IS NULL AND "bookingCode" IS NULL AND "bookedConversationId" IS NULL
    AND "bookedServiceName" IS NULL AND "bookedPriceCents" IS NULL AND "bookedCurrency" IS NULL)
  OR ("bookedAt" IS NOT NULL AND "bookingCode" IS NOT NULL AND "withdrawnAt" IS NULL
    AND "bookedServiceName" IS NOT NULL AND "bookedPriceCents" IS NOT NULL
    AND "bookedPriceCents" >= 0 AND "bookedCurrency" IS NOT NULL));

