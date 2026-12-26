CREATE TYPE "MarketingTemplateMediaFormat" AS ENUM ('IMAGE', 'VIDEO', 'DOCUMENT');

ALTER TABLE "MarketingTemplateDraft"
  ADD COLUMN "mediaHeader" "MarketingTemplateMediaFormat",
  ADD CONSTRAINT "MarketingTemplateDraft_header_exclusive_check"
    CHECK ("header" IS NULL OR "mediaHeader" IS NULL);
