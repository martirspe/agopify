ALTER TABLE "MarketingAutomationEvent" ADD COLUMN "facts" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "MarketingAutomationTrigger" ADD COLUMN "conditions" JSONB NOT NULL DEFAULT '{"mode":"ALL","rules":[]}';
ALTER TABLE "MarketingAutomationMatch" ADD COLUMN "evaluation" JSONB NOT NULL DEFAULT '{"passed":true,"checks":[]}';
