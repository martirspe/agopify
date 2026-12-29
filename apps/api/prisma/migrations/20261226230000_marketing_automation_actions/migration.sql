ALTER TABLE "MarketingAutomationTrigger" ADD COLUMN "actions" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "MarketingAutomationMatch" ADD COLUMN "actionResults" JSONB NOT NULL DEFAULT '[]';
