BEGIN;

ALTER TABLE "AnonymousMarketingCart" ADD COLUMN "checkoutStarted" boolean NOT NULL DEFAULT false;

CREATE FUNCTION reset_marketing_checkout() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."checkoutStarted" := false;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_checkout_reset"
BEFORE UPDATE OF "active" ON "AnonymousMarketingCart"
FOR EACH ROW EXECUTE FUNCTION reset_marketing_checkout();

CREATE FUNCTION record_marketing_checkout_started(tenant_id text, session_hash text, client_revision bigint)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  cart "AnonymousMarketingCart"%ROWTYPE;
BEGIN
  IF current_setting('agopify.marketing_anonymous_cart_events', true) IS DISTINCT FROM 'on' THEN
    RETURN false;
  END IF;
  SELECT * INTO cart FROM "AnonymousMarketingCart"
  WHERE "tenantId" = tenant_id AND "sessionHash" = session_hash
    AND active AND "expiresAt" > clock_timestamp() FOR UPDATE;
  IF NOT FOUND OR client_revision <= cart.revision THEN RETURN false; END IF;
  UPDATE "AnonymousMarketingCart"
  SET revision = client_revision, "checkoutStarted" = true,
      "abandonAt" = clock_timestamp() + interval '15 minutes'
  WHERE "tenantId" = tenant_id AND id = cart.id;
  IF NOT cart."checkoutStarted" THEN
    PERFORM enqueue_marketing_activity_event(
      tenant_id, 'CHECKOUT_STARTED', 'anonymous-cart:' || cart.id, '{"cartStatus":"ACTIVE"}'
    );
  END IF;
  RETURN true;
END;
$$;

CREATE TABLE "MarketingCustomerTag" (
  "tenantId" text NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "customerKey" text NOT NULL,
  tag text NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("tenantId", "customerKey", tag)
);

CREATE FUNCTION capture_marketing_customer_tag() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('agopify.marketing_customer_events', true) = 'on' THEN
    PERFORM enqueue_marketing_activity_event(
      NEW."tenantId", 'TAG_ADDED', NEW."customerKey", jsonb_build_object('tag', NEW.tag)
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_customer_tag_added"
AFTER INSERT ON "MarketingCustomerTag"
FOR EACH ROW EXECUTE FUNCTION capture_marketing_customer_tag();

CREATE FUNCTION capture_marketing_segment_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  previous_keys text[];
BEGIN
  IF current_setting('agopify.marketing_segment_events', true) IS DISTINCT FROM 'on' THEN
    RETURN NEW;
  END IF;
  SELECT "customerKeys" INTO previous_keys
  FROM "MarketingAudienceSnapshot"
  WHERE "tenantId" = NEW."tenantId" AND "audienceId" = NEW."audienceId" AND id <> NEW.id
  ORDER BY "createdAt" DESC, id DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NEW; END IF;

  INSERT INTO "MarketingAutomationEvent"
    ("tenantId", "eventId", "type", "subjectKey", "facts", "occurredAt", "domainEvent", "domainPendingAt")
  SELECT NEW."tenantId", gen_random_uuid()::text, 'SEGMENT_CHANGED',
         'segment:' || NEW."audienceId" || ':' || member,
         jsonb_build_object('inSegment', entered), statement_timestamp(), true, statement_timestamp()
  FROM (
    SELECT member, bool_or(entered) AS entered
    FROM (
      SELECT unnest(previous_keys) AS member, false AS entered
      UNION ALL
      SELECT unnest(NEW."customerKeys"), true
    ) memberships
    GROUP BY member HAVING bool_or(entered) <> bool_and(entered)
  ) changes;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_segment_changed"
AFTER INSERT ON "MarketingAudienceSnapshot"
FOR EACH ROW EXECUTE FUNCTION capture_marketing_segment_change();

COMMIT;
