ALTER TABLE "MarketingCampaign"
    ADD COLUMN "templateVariables" JSONB NOT NULL DEFAULT '[]',
    ADD COLUMN "headerMediaFormat" "MarketingTemplateMediaFormat",
    ADD COLUMN "headerMediaUrl" TEXT;
