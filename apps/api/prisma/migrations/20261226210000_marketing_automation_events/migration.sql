CREATE TYPE "MarketingAutomationEventType" AS ENUM ('CUSTOMER_CREATED', 'CUSTOMER_UPDATED', 'PRODUCT_AVAILABLE', 'CART_CREATED', 'CART_ABANDONED', 'CHECKOUT_STARTED', 'ORDER_CREATED', 'ORDER_PAID', 'PAYMENT_PENDING', 'ORDER_SHIPPED', 'ORDER_DELIVERED', 'ORDER_CANCELLED', 'CONVERSATION_STARTED', 'CONVERSATION_ABANDONED', 'TAG_ADDED', 'LEAD_SCORE_UPDATED', 'SEGMENT_CHANGED', 'SCHEDULED_DATE', 'CUSTOM');

CREATE TABLE "MarketingAutomationEvent" (
    "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "eventId" TEXT NOT NULL,
    "type" "MarketingAutomationEventType" NOT NULL,
    "customName" TEXT NOT NULL DEFAULT '',
    "subjectKey" TEXT NOT NULL,
    "schemaVersion" INTEGER NOT NULL DEFAULT 1,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY ("tenantId", "eventId"),
    CONSTRAINT "MarketingAutomationEvent_custom_name_check" CHECK (("type" = 'CUSTOM') = ("customName" <> ''))
);

CREATE TABLE "MarketingAutomationTrigger" (
    "id" TEXT PRIMARY KEY,
    "tenantId" TEXT NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "name" TEXT NOT NULL,
    "type" "MarketingAutomationEventType" NOT NULL,
    "customName" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MarketingAutomationTrigger_custom_name_check" CHECK (("type" = 'CUSTOM') = ("customName" <> ''))
);

CREATE UNIQUE INDEX "MarketingAutomationTrigger_tenantId_id_key" ON "MarketingAutomationTrigger"("tenantId", "id");
CREATE INDEX "MarketingAutomationTrigger_tenantId_type_customName_idx" ON "MarketingAutomationTrigger"("tenantId", "type", "customName");

CREATE TABLE "MarketingAutomationMatch" (
    "tenantId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "triggerId" TEXT NOT NULL,
    PRIMARY KEY ("tenantId", "eventId", "triggerId"),
    FOREIGN KEY ("tenantId", "eventId") REFERENCES "MarketingAutomationEvent"("tenantId", "eventId") ON DELETE CASCADE ON UPDATE CASCADE,
    FOREIGN KEY ("tenantId", "triggerId") REFERENCES "MarketingAutomationTrigger"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "MarketingAutomationMatch_tenantId_triggerId_idx" ON "MarketingAutomationMatch"("tenantId", "triggerId");
