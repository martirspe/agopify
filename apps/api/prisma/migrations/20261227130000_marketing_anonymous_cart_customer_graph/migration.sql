BEGIN;

CREATE TABLE "AnonymousMarketingCart" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenantId" text NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "sessionHash" text NOT NULL,
  "revision" bigint NOT NULL DEFAULT 0,
  "active" boolean NOT NULL DEFAULT false,
  "abandonAt" timestamptz(3),
  "expiresAt" timestamptz(3) NOT NULL,
  CONSTRAINT "AnonymousMarketingCart_session_key" UNIQUE ("tenantId", "sessionHash")
);
CREATE INDEX "AnonymousMarketingCart_expiry_idx" ON "AnonymousMarketingCart" ("expiresAt");
CREATE INDEX "AnonymousMarketingCart_due_idx"
  ON "AnonymousMarketingCart" ("abandonAt", "id") WHERE "abandonAt" IS NOT NULL;

CREATE FUNCTION record_marketing_anonymous_cart(
  tenant_id text, session_hash text, client_revision bigint, cart_action text
) RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE
  cart "AnonymousMarketingCart"%ROWTYPE;
  capture_enabled boolean := current_setting('agopify.marketing_anonymous_cart_events', true) IS NOT DISTINCT FROM 'on';
  observed_at timestamptz(3) := clock_timestamp();
BEGIN
  IF cart_action NOT IN ('ACTIVE', 'EMPTY', 'FORGET') OR (cart_action = 'ACTIVE' AND NOT capture_enabled) THEN
    RETURN false;
  END IF;
  IF capture_enabled THEN
    INSERT INTO "AnonymousMarketingCart" ("tenantId", "sessionHash", "expiresAt")
    VALUES (tenant_id, session_hash, observed_at + interval '7 days')
    ON CONFLICT ("tenantId", "sessionHash") DO NOTHING;
  END IF;
  SELECT * INTO cart FROM "AnonymousMarketingCart"
  WHERE "tenantId" = tenant_id AND "sessionHash" = session_hash FOR UPDATE;
  IF NOT FOUND OR client_revision <= cart."revision" THEN RETURN false; END IF;

  UPDATE "AnonymousMarketingCart"
  SET "revision" = client_revision, "active" = cart_action = 'ACTIVE',
      "abandonAt" = CASE WHEN cart_action = 'ACTIVE' THEN observed_at + interval '15 minutes' END,
      "expiresAt" = observed_at + interval '7 days'
  WHERE id = cart.id AND "tenantId" = tenant_id;

  IF cart_action = 'ACTIVE' AND (NOT cart.active OR cart."expiresAt" <= observed_at) THEN
    PERFORM enqueue_marketing_activity_event(
      tenant_id, 'CART_CREATED', 'anonymous-cart:' || cart.id, '{"cartStatus":"ACTIVE"}'
    );
  ELSIF cart_action = 'FORGET' THEN
    DELETE FROM "MarketingAutomationEvent"
    WHERE "tenantId" = tenant_id AND "domainEvent"
      AND "subjectKey" = 'anonymous-cart:' || cart.id;
  END IF;
  RETURN true;
END;
$$;

CREATE FUNCTION materialize_marketing_anonymous_abandonments(batch_size integer) RETURNS bigint
LANGUAGE sql AS $$
  WITH expired AS (
    SELECT "tenantId", id FROM "AnonymousMarketingCart"
    WHERE "expiresAt" <= statement_timestamp()
    ORDER BY "expiresAt", id LIMIT batch_size FOR UPDATE SKIP LOCKED
  ), removed AS (
    DELETE FROM "AnonymousMarketingCart" cart USING expired
    WHERE cart."tenantId" = expired."tenantId" AND cart.id = expired.id
    RETURNING cart."tenantId", cart.id
  ), purged AS (
    DELETE FROM "MarketingAutomationEvent" event USING removed
    WHERE event."tenantId" = removed."tenantId" AND event."domainEvent"
      AND event."subjectKey" = 'anonymous-cart:' || removed.id
  ), due AS (
    SELECT "tenantId", id, "abandonAt" FROM "AnonymousMarketingCart"
    WHERE "abandonAt" <= statement_timestamp() AND "expiresAt" > statement_timestamp()
    ORDER BY "abandonAt", id LIMIT batch_size FOR UPDATE SKIP LOCKED
  ), cleared AS (
    UPDATE "AnonymousMarketingCart" cart SET "abandonAt" = NULL
    FROM due WHERE cart."tenantId" = due."tenantId" AND cart.id = due.id
    RETURNING cart."tenantId", cart.id, due."abandonAt"
  ), emitted AS (
    INSERT INTO "MarketingAutomationEvent"
      ("tenantId", "eventId", "type", "subjectKey", "facts", "occurredAt", "domainEvent", "domainPendingAt")
    SELECT "tenantId", gen_random_uuid()::text, 'CART_ABANDONED', 'anonymous-cart:' || id,
           '{"cartStatus":"ABANDONED"}'::jsonb, "abandonAt", true, statement_timestamp()
    FROM cleared RETURNING 1
  )
  SELECT count(*) FROM emitted;
$$;

CREATE FUNCTION marketing_owned_conversation(tenant_id text, thread_id text, expected_channel text DEFAULT NULL)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM "Conversation" thread
    JOIN "Channel" channel ON channel.id = thread."channelId" AND channel."tenantId" = tenant_id
    WHERE thread.id = thread_id AND thread."tenantId" = tenant_id
      AND (expected_channel IS NULL OR channel.type::text = expected_channel)
  );
$$;

CREATE FUNCTION capture_marketing_order_customer() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  prior_key text;
  current_key text;
BEGIN
  IF current_setting('agopify.marketing_customer_events', true) IS DISTINCT FROM 'on' THEN RETURN NEW; END IF;

  IF TG_OP = 'UPDATE' THEN
    IF (NEW.status, NEW."conversationId", NEW."customerName", NEW."customerPhone", NEW."customerEmail",
        NEW."totalCents", NEW.currency, NEW.channel)
      IS NOT DISTINCT FROM
       (OLD.status, OLD."conversationId", OLD."customerName", OLD."customerPhone", OLD."customerEmail",
        OLD."totalCents", OLD.currency, OLD.channel) THEN RETURN NEW; END IF;
    IF OLD.status <> 'DRAFT' THEN
      IF marketing_owned_conversation(OLD."tenantId", OLD."conversationId") THEN
        prior_key := 'conversation-' || OLD."conversationId";
      ELSIF coalesce(nullif(OLD."customerName", ''), nullif(OLD."customerPhone", ''), nullif(OLD."customerEmail", '')) IS NOT NULL THEN
        prior_key := 'order-' || OLD.id;
      END IF;
    END IF;
  END IF;

  IF NEW.status <> 'DRAFT' THEN
    IF marketing_owned_conversation(NEW."tenantId", NEW."conversationId") THEN
      current_key := 'conversation-' || NEW."conversationId";
    ELSIF coalesce(nullif(NEW."customerName", ''), nullif(NEW."customerPhone", ''), nullif(NEW."customerEmail", '')) IS NOT NULL THEN
      current_key := 'order-' || NEW.id;
    END IF;
  END IF;

  IF prior_key IS NOT NULL AND prior_key IS DISTINCT FROM current_key THEN
    PERFORM enqueue_marketing_activity_event(NEW."tenantId", 'CUSTOMER_UPDATED', prior_key, '{}');
  END IF;
  IF current_key IS NOT NULL THEN
    IF current_key = 'order-' || NEW.id AND current_key IS DISTINCT FROM prior_key THEN
      PERFORM enqueue_marketing_activity_event(NEW."tenantId", 'CUSTOMER_CREATED', current_key, '{}');
    ELSE
      PERFORM enqueue_marketing_activity_event(NEW."tenantId", 'CUSTOMER_UPDATED', current_key, '{}');
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_order_customer_event"
AFTER INSERT OR UPDATE OF "status", "conversationId", "customerName", "customerPhone", "customerEmail",
  "totalCents", "currency", "channel" ON "Order"
FOR EACH ROW EXECUTE FUNCTION capture_marketing_order_customer();

CREATE FUNCTION capture_marketing_identity_customer() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  verified boolean;
  was_verified boolean := false;
BEGIN
  IF current_setting('agopify.marketing_customer_events', true) IS DISTINCT FROM 'on' THEN RETURN NEW; END IF;
  verified := NEW."revokedAt" IS NULL AND NEW."whatsappConfirmedAt" IS NOT NULL AND NEW."instagramConfirmedAt" IS NOT NULL;
  IF TG_OP = 'UPDATE' THEN
    was_verified := OLD."revokedAt" IS NULL AND OLD."whatsappConfirmedAt" IS NOT NULL AND OLD."instagramConfirmedAt" IS NOT NULL;
  END IF;
  IF verified IS DISTINCT FROM was_verified
     AND marketing_owned_conversation(NEW."tenantId", NEW."whatsappId", 'WHATSAPP')
     AND marketing_owned_conversation(NEW."tenantId", NEW."instagramId", 'INSTAGRAM') THEN
    PERFORM enqueue_marketing_activity_event(NEW."tenantId", 'CUSTOMER_UPDATED', 'conversation-' || NEW."whatsappId", '{}');
    PERFORM enqueue_marketing_activity_event(NEW."tenantId", 'CUSTOMER_UPDATED', 'conversation-' || NEW."instagramId", '{}');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_identity_customer_event"
AFTER INSERT OR UPDATE OF "whatsappConfirmedAt", "instagramConfirmedAt", "revokedAt" ON "CustomerIdentityLink"
FOR EACH ROW EXECUTE FUNCTION capture_marketing_identity_customer();

CREATE FUNCTION capture_marketing_linked_order_customer() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  was_linked boolean := false;
BEGIN
  IF current_setting('agopify.marketing_customer_events', true) IS DISTINCT FROM 'on' THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN was_linked := OLD.decision = 'LINKED'; END IF;
  IF was_linked IS DISTINCT FROM (NEW.decision = 'LINKED')
     AND (SELECT count(*) FROM "Order"
          WHERE "tenantId" = NEW."tenantId" AND id IN (NEW."firstOrderId", NEW."secondOrderId")
            AND channel = 'WEB' AND "conversationId" IS NULL AND status <> 'DRAFT') = 2 THEN
    PERFORM enqueue_marketing_activity_event(NEW."tenantId", 'CUSTOMER_UPDATED', 'order-' || NEW."firstOrderId", '{}');
    PERFORM enqueue_marketing_activity_event(NEW."tenantId", 'CUSTOMER_UPDATED', 'order-' || NEW."secondOrderId", '{}');
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_linked_order_customer_event"
AFTER INSERT OR UPDATE OF "decision" ON "CustomerOrderLink"
FOR EACH ROW EXECUTE FUNCTION capture_marketing_linked_order_customer();

COMMIT;
