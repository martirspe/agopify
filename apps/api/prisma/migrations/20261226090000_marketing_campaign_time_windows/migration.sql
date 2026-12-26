ALTER TABLE "MarketingCampaign"
    ADD COLUMN "windowStart" TEXT,
    ADD COLUMN "windowEnd" TEXT,
    ADD COLUMN "quietStart" TEXT,
    ADD COLUMN "quietEnd" TEXT,
    ADD CONSTRAINT "MarketingCampaign_window_check" CHECK (
        num_nonnulls("windowStart", "windowEnd") = 0 OR
        ("scheduledAt" IS NOT NULL AND num_nonnulls("windowStart", "windowEnd") = 2
         AND "windowStart" <> "windowEnd"
         AND "windowStart" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         AND "windowEnd" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    ),
    ADD CONSTRAINT "MarketingCampaign_quiet_check" CHECK (
        num_nonnulls("quietStart", "quietEnd") = 0 OR
        ("scheduledAt" IS NOT NULL AND num_nonnulls("quietStart", "quietEnd") = 2
         AND "quietStart" <> "quietEnd"
         AND "quietStart" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
         AND "quietEnd" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    );
