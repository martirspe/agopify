BEGIN;

ALTER TABLE "AppointmentSlot"
  ADD COLUMN "releasedAt" TIMESTAMP(3),
  ADD COLUMN "releasedByUserId" TEXT,
  ADD COLUMN "rescheduledToId" TEXT;

ALTER TABLE "AppointmentSlot"
  ADD CONSTRAINT "AppointmentSlot_consistent_release" CHECK (
    ("releasedAt" IS NULL AND "releasedByUserId" IS NULL AND "rescheduledToId" IS NULL)
    OR ("releasedAt" IS NOT NULL AND "releasedByUserId" IS NOT NULL AND "bookedAt" IS NOT NULL
      AND ("rescheduledToId" IS NULL OR "rescheduledToId" <> "id"))
  );

CREATE UNIQUE INDEX "AppointmentSlot_terminal_booking_key"
  ON "AppointmentSlot" ("tenantId", "bookedConversationId", "bookingCode")
  WHERE "rescheduledToId" IS NULL AND "bookingCode" IS NOT NULL;
DROP INDEX "AppointmentSlot_booking_replay_key";

COMMIT;
