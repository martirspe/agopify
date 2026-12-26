CREATE TYPE "MarketingCampaignRecurrence" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY');

ALTER TABLE "MarketingCampaign"
    ADD COLUMN "recurrence" "MarketingCampaignRecurrence",
    ADD COLUMN "remainingOccurrences" INTEGER,
    ADD CONSTRAINT "MarketingCampaign_recurrence_check" CHECK (
        ("recurrence" IS NULL AND "remainingOccurrences" IS NULL)
        OR ("recurrence" IS NOT NULL AND "scheduledAt" IS NOT NULL
            AND "remainingOccurrences" IS NOT NULL AND "remainingOccurrences" BETWEEN 1 AND 365)
    );
