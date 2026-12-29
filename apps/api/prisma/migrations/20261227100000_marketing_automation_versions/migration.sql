ALTER TABLE "MarketingAutomationTrigger"
    ADD COLUMN "draftRevision" INTEGER NOT NULL DEFAULT 1,
    ADD COLUMN "publishedVersion" INTEGER;

CREATE TABLE "MarketingAutomationVersion" (
    "tenantId" TEXT NOT NULL,
    "triggerId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "draftRevision" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "type" "MarketingAutomationEventType" NOT NULL,
    "customName" TEXT NOT NULL,
    "conditions" JSONB NOT NULL,
    "actions" JSONB NOT NULL,
    "publishedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("tenantId", "triggerId", "version"),
    FOREIGN KEY ("tenantId", "triggerId") REFERENCES "MarketingAutomationTrigger"("tenantId", "id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "MarketingAutomationVersion_revision_key"
    ON "MarketingAutomationVersion" ("tenantId", "triggerId", "draftRevision");
CREATE INDEX "MarketingAutomationVersion_kind_idx" ON "MarketingAutomationVersion" ("tenantId", "type", "customName");

INSERT INTO "MarketingAutomationVersion" (
    "tenantId", "triggerId", "version", "draftRevision", "name", "type", "customName", "conditions", "actions", "publishedAt"
)
SELECT "tenantId", "id", 1, 1, "name", "type", "customName", "conditions", "actions", "createdAt"
FROM "MarketingAutomationTrigger";

UPDATE "MarketingAutomationTrigger" SET "publishedVersion" = 1;
ALTER TABLE "MarketingAutomationTrigger"
    ADD CONSTRAINT "MarketingAutomationTrigger_published_fkey"
    FOREIGN KEY ("tenantId", "id", "publishedVersion") REFERENCES "MarketingAutomationVersion"("tenantId", "triggerId", "version")
    ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "MarketingAutomationMatch" ADD COLUMN "version" INTEGER;
UPDATE "MarketingAutomationMatch" SET "version" = 1;
ALTER TABLE "MarketingAutomationMatch"
    ALTER COLUMN "version" SET NOT NULL,
    ADD CONSTRAINT "MarketingAutomationMatch_publication_fkey"
    FOREIGN KEY ("tenantId", "triggerId", "version") REFERENCES "MarketingAutomationVersion"("tenantId", "triggerId", "version")
    ON DELETE NO ACTION ON UPDATE NO ACTION;

CREATE INDEX "MarketingAutomationMatch_version_idx" ON "MarketingAutomationMatch" ("tenantId", "triggerId", "version");
DROP INDEX "MarketingAutomationMatch_tenantId_triggerId_idx";
DROP INDEX "MarketingAutomationTrigger_tenantId_type_customName_idx";

CREATE FUNCTION reject_marketing_automation_version_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Published automation versions are immutable';
END;
$$;

CREATE TRIGGER "MarketingAutomationVersion_immutable"
    BEFORE UPDATE ON "MarketingAutomationVersion"
    FOR EACH ROW EXECUTE FUNCTION reject_marketing_automation_version_update();
