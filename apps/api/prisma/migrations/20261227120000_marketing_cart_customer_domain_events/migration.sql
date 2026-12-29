BEGIN;

ALTER TABLE "RecoveryCart" ADD COLUMN "marketingAbandonmentAt" TIMESTAMPTZ(3);

CREATE INDEX "RecoveryCart_marketing_abandonment_idx"
  ON "RecoveryCart" ("marketingAbandonmentAt", "tenantId", "id")
  WHERE "marketingAbandonmentAt" IS NOT NULL;

CREATE FUNCTION enqueue_marketing_activity_event(
  tenant_id text,
  event_type "MarketingAutomationEventType",
  subject_key text,
  facts jsonb
) RETURNS void LANGUAGE sql AS $$
  INSERT INTO "MarketingAutomationEvent"
    ("tenantId", "eventId", "type", "subjectKey", "facts", "occurredAt", "domainEvent", "domainPendingAt")
  SELECT tenant_id, gen_random_uuid()::text, event_type, subject_key,
         facts, observed_at, true, observed_at
  FROM (SELECT clock_timestamp() AS observed_at) AS observed;
$$;

CREATE FUNCTION schedule_marketing_cart_abandonment() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  delay_minutes integer;
BEGIN
  IF current_setting('agopify.marketing_cart_events', true) IS DISTINCT FROM 'on' THEN
    NEW."marketingAbandonmentAt" := NULL;
    RETURN NEW;
  END IF;

  IF NEW."orderId" IS NOT NULL OR NEW."revokedAt" IS NOT NULL THEN
    NEW."marketingAbandonmentAt" := NULL;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW."lastActivityAt" IS NOT DISTINCT FROM OLD."lastActivityAt" THEN
      RETURN NEW;
    END IF;
  END IF;

  SELECT "delaysMinutes"[1] INTO delay_minutes FROM "ConversionSettings"
  WHERE "tenantId" = NEW."tenantId" AND "recoveryEnabled";

  NEW."marketingAbandonmentAt" := NULL;
  IF delay_minutes IS NOT NULL THEN
    NEW."marketingAbandonmentAt" :=
      (NEW."lastActivityAt" AT TIME ZONE 'UTC') + make_interval(mins => delay_minutes);
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION capture_marketing_cart_created() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('agopify.marketing_cart_events', true) = 'on' THEN
    PERFORM enqueue_marketing_activity_event(
      NEW."tenantId", 'CART_CREATED', 'cart:' || NEW."id", '{"cartStatus":"ACTIVE"}'
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_cart_schedule"
BEFORE INSERT OR UPDATE OF "lastActivityAt", "orderId", "revokedAt", "expiresAt" ON "RecoveryCart"
FOR EACH ROW EXECUTE FUNCTION schedule_marketing_cart_abandonment();

CREATE TRIGGER "marketing_cart_created"
AFTER INSERT ON "RecoveryCart"
FOR EACH ROW EXECUTE FUNCTION capture_marketing_cart_created();

CREATE FUNCTION materialize_marketing_cart_abandonments(batch_size integer) RETURNS bigint
LANGUAGE sql AS $$
  WITH due AS (
    SELECT cart."tenantId", cart."id", cart."orderId", cart."revokedAt", cart."expiresAt",
           (cart."lastActivityAt" AT TIME ZONE 'UTC')
             + make_interval(mins => settings."delaysMinutes"[1]) AS abandon_at,
           statement_timestamp() AS checked_at
    FROM "RecoveryCart" cart
    LEFT JOIN "ConversionSettings" settings
      ON settings."tenantId" = cart."tenantId" AND settings."recoveryEnabled"
    WHERE cart."marketingAbandonmentAt" <= statement_timestamp()
    ORDER BY cart."marketingAbandonmentAt", cart."tenantId", cart."id"
    LIMIT batch_size FOR UPDATE OF cart SKIP LOCKED
  ), checked AS (
    SELECT *, "orderId" IS NULL AND "revokedAt" IS NULL
      AND ("expiresAt" AT TIME ZONE 'UTC') > checked_at
      AND abandon_at IS NOT NULL AS eligible
    FROM due
  ), cleared AS (
    UPDATE "RecoveryCart" cart
    SET "marketingAbandonmentAt" =
      CASE WHEN checked.eligible AND checked.abandon_at > checked.checked_at
        THEN checked.abandon_at END
    FROM checked
    WHERE (cart."tenantId", cart."id") = (checked."tenantId", checked."id")
    RETURNING cart."tenantId", cart."id", checked.abandon_at, checked.checked_at,
              checked.eligible
  ), emitted AS (
    INSERT INTO "MarketingAutomationEvent"
      ("tenantId", "eventId", "type", "subjectKey", "facts", "occurredAt", "domainEvent", "domainPendingAt")
    SELECT "tenantId", gen_random_uuid()::text, 'CART_ABANDONED', 'cart:' || "id",
           '{"cartStatus":"ABANDONED"}'::jsonb, abandon_at, true, checked_at
    FROM cleared
    WHERE eligible AND abandon_at <= checked_at
    RETURNING 1
  )
  SELECT count(*) FROM emitted;
$$;

CREATE FUNCTION capture_marketing_customer_event() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  event_type "MarketingAutomationEventType";
BEGIN
  IF current_setting('agopify.marketing_customer_events', true) IS DISTINCT FROM 'on' THEN
    RETURN NEW;
  END IF;

  IF TG_TABLE_NAME = 'Conversation' THEN
    IF NOT EXISTS (SELECT 1 FROM "Channel" WHERE id = NEW."channelId" AND "tenantId" = NEW."tenantId") THEN
      RETURN NEW;
    END IF;
  END IF;

  event_type := CASE WHEN TG_OP = 'INSERT' THEN 'CUSTOMER_CREATED' ELSE 'CUSTOMER_UPDATED' END;
  PERFORM enqueue_marketing_activity_event(
    NEW."tenantId", event_type, TG_ARGV[0] || NEW."id", '{}'::jsonb
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_manual_customer_event"
AFTER INSERT ON "ManualCustomer"
FOR EACH ROW EXECUTE FUNCTION capture_marketing_customer_event('manual-');

CREATE TRIGGER "marketing_manual_customer_updated"
AFTER UPDATE OF "name", "phone", "email" ON "ManualCustomer"
FOR EACH ROW
WHEN ((NEW."name", NEW."phone", NEW."email") IS DISTINCT FROM (OLD."name", OLD."phone", OLD."email"))
EXECUTE FUNCTION capture_marketing_customer_event('manual-');

CREATE TRIGGER "marketing_conversation_customer_event"
AFTER INSERT ON "Conversation"
FOR EACH ROW EXECUTE FUNCTION capture_marketing_customer_event('conversation-');

CREATE TRIGGER "marketing_conversation_customer_updated"
AFTER UPDATE OF "contactName", "contactPhone" ON "Conversation"
FOR EACH ROW
WHEN ((NEW."contactName", NEW."contactPhone") IS DISTINCT FROM (OLD."contactName", OLD."contactPhone"))
EXECUTE FUNCTION capture_marketing_customer_event('conversation-');

COMMIT;
