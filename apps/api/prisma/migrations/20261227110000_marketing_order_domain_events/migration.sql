BEGIN;

ALTER TABLE "MarketingAutomationEvent"
  ADD COLUMN "domainEvent" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "domainPendingAt" TIMESTAMPTZ(3);

CREATE INDEX "MarketingAutomationEvent_domain_pending_idx"
  ON "MarketingAutomationEvent" ("domainPendingAt", "tenantId", "eventId")
  WHERE "domainPendingAt" IS NOT NULL;

CREATE FUNCTION capture_marketing_order_event() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  observed_at timestamptz(3) := clock_timestamp();
  event_types "MarketingAutomationEventType"[] := ARRAY[]::"MarketingAutomationEventType"[];
  event_type "MarketingAutomationEventType";
  order_status text;
BEGIN
  IF current_setting('agopify.marketing_order_events', true) IS DISTINCT FROM 'on' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    event_types := array_append(event_types, 'ORDER_CREATED'::"MarketingAutomationEventType");
  ELSIF NEW."status" IS NOT DISTINCT FROM OLD."status" THEN
    RETURN NEW;
  END IF;

  CASE NEW."status"
    WHEN 'PENDING_PAYMENT' THEN
      event_types := array_append(event_types, 'PAYMENT_PENDING'::"MarketingAutomationEventType");
    WHEN 'PAID' THEN
      event_types := array_append(event_types, 'ORDER_PAID'::"MarketingAutomationEventType");
    WHEN 'SHIPPED' THEN
      event_types := array_append(event_types, 'ORDER_SHIPPED'::"MarketingAutomationEventType");
    WHEN 'COMPLETED' THEN
      event_types := array_append(event_types, 'ORDER_DELIVERED'::"MarketingAutomationEventType");
    WHEN 'CANCELLED' THEN
      event_types := array_append(event_types, 'ORDER_CANCELLED'::"MarketingAutomationEventType");
    ELSE NULL;
  END CASE;

  order_status := CASE NEW."status"
    WHEN 'DRAFT' THEN 'CREATED'
    WHEN 'PENDING_PAYMENT' THEN 'CREATED'
    WHEN 'FULFILLING' THEN 'PAID'
    WHEN 'COMPLETED' THEN 'DELIVERED'
    ELSE NEW."status"::text
  END;

  FOREACH event_type IN ARRAY event_types LOOP
    INSERT INTO "MarketingAutomationEvent"
      ("tenantId", "eventId", "type", "subjectKey", "facts", "occurredAt", "domainEvent", "domainPendingAt")
    VALUES
      (NEW."tenantId", gen_random_uuid()::text, event_type, 'order:' || NEW."id",
       jsonb_build_object('orderStatus', order_status), observed_at, true, observed_at);
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_order_event"
AFTER INSERT OR UPDATE OF "status" ON "Order"
FOR EACH ROW EXECUTE FUNCTION capture_marketing_order_event();

COMMIT;
