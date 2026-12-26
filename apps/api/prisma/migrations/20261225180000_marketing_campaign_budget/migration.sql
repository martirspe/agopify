ALTER TABLE "MarketingCampaign"
    ADD COLUMN "budgetCents" INTEGER,
    ADD CONSTRAINT "MarketingCampaign_budget_nonnegative_check"
        CHECK ("budgetCents" >= 0);
