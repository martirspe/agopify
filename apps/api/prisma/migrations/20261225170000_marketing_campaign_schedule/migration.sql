ALTER TABLE "MarketingCampaign"
    ADD COLUMN "scheduledAt" TIMESTAMPTZ(3),
    ADD COLUMN "scheduleLocalDateTime" TEXT,
    ADD COLUMN "scheduleTimeZone" TEXT,
    ADD CONSTRAINT "MarketingCampaign_schedule_complete_check"
        CHECK (num_nonnulls("scheduledAt", "scheduleLocalDateTime", "scheduleTimeZone") IN (0, 3));
