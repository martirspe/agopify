CREATE TYPE "MarketingExperimentMetric" AS ENUM ('CONVERSIONS', 'NET_REVENUE', 'REPLIES', 'BUTTON_INTERACTIONS');

ALTER TABLE "MarketingCampaign"
  ADD COLUMN "experimentDurationDays" INTEGER,
  ADD COLUMN "experimentPrimaryMetric" "MarketingExperimentMetric",
  ADD COLUMN "experimentSecondaryMetric" "MarketingExperimentMetric";

UPDATE "MarketingCampaign"
SET "experimentDurationDays" = 7, "experimentPrimaryMetric" = 'CONVERSIONS'
WHERE "experimentTemplateId" IS NOT NULL;

ALTER TABLE "MarketingCampaign"
  ADD CONSTRAINT "MarketingCampaign_experiment_measurement_check" CHECK (
    (
      "experimentTemplateId" IS NULL
      AND "experimentDurationDays" IS NULL
      AND "experimentPrimaryMetric" IS NULL
      AND "experimentSecondaryMetric" IS NULL
    )
    OR (
      "experimentTemplateId" IS NOT NULL
      AND "experimentDurationDays" IS NOT NULL
      AND "experimentDurationDays" BETWEEN 1 AND 90
      AND "experimentPrimaryMetric" IS NOT NULL
      AND ("experimentSecondaryMetric" IS NULL OR "experimentSecondaryMetric" <> "experimentPrimaryMetric")
    )
  );
