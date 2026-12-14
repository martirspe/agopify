ALTER TABLE "MarketingTemplateDraft"
  ADD COLUMN "buttons" JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN "variableExamples" JSONB NOT NULL DEFAULT '[]';
