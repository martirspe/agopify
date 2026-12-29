ALTER TABLE "MarketingCampaign"
  ADD COLUMN "experimentTemplateId" TEXT,
  ADD COLUMN "experimentControlPercent" INTEGER,
  ADD CONSTRAINT "MarketingCampaign_experiment_config_check" CHECK (
    ("experimentTemplateId" IS NULL AND "experimentControlPercent" IS NULL)
    OR (
      "experimentTemplateId" IS NOT NULL
      AND "templateId" IS NOT NULL
      AND "senderId" IS NOT NULL
      AND "experimentTemplateId" <> "templateId"
      AND btrim("experimentTemplateId") <> ''
      AND "experimentControlPercent" IS NOT NULL
      AND "experimentControlPercent" IN (0, 10, 20)
    )
  );
