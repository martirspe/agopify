BEGIN;

CREATE TABLE "MarketingCatalogChange" (
  "tenantId" text NOT NULL,
  "productId" text NOT NULL,
  "transactionId" text NOT NULL,
  "wasAvailable" boolean NOT NULL,
  PRIMARY KEY ("tenantId", "productId", "transactionId")
);

CREATE FUNCTION marketing_product_available(tenant_id text, product_id text)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT 1 FROM "Product" product
    CROSS JOIN LATERAL (
      SELECT CASE WHEN count(*) = 0
        THEN product."stockUnlimited" OR product."stockQty" IS NULL OR product."stockQty" > 0
        ELSE bool_and(piece."tenantId" = tenant_id AND piece.status = 'ACTIVE'
          AND (piece."stockUnlimited" OR piece."stockQty" IS NULL OR piece."stockQty" >= part.quantity))
        END AS has_stock
      FROM "ProductComponent" part
      JOIN "Product" piece ON piece.id = part."componentId"
      WHERE part."setId" = product.id
    ) stock
    WHERE product."tenantId" = tenant_id AND product.id = product_id
      AND product.status = 'ACTIVE'
      AND EXISTS (SELECT 1 FROM "ProductChannelListing" listing
                  WHERE listing."productId" = product.id AND listing."isPublished")
      AND CASE WHEN EXISTS (SELECT 1 FROM "ProductVariant" variant WHERE variant."productId" = product.id)
        THEN EXISTS (SELECT 1 FROM "ProductVariant" variant
                     WHERE variant."productId" = product.id AND variant."isAvailable"
                       AND coalesce(variant."stockQty" > 0, stock.has_stock))
        ELSE stock.has_stock END
  );
$$;

-- Keep the first state across nested writes, including variant replacement and stock allocations.
CREATE FUNCTION track_marketing_catalog_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  affected text[];
  product_row record;
  component_tenant text;
BEGIN
  IF current_setting('agopify.marketing_catalog_events', true) IS DISTINCT FROM 'on' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_TABLE_NAME = 'Product' THEN
    IF TG_OP = 'INSERT' THEN
      INSERT INTO "MarketingCatalogChange" VALUES (NEW."tenantId", NEW.id, pg_current_xact_id()::text, false)
      ON CONFLICT DO NOTHING;
      RETURN NEW;
    END IF;
    affected := ARRAY[OLD.id];
    component_tenant := OLD."tenantId";
  ELSIF TG_TABLE_NAME = 'ProductComponent' THEN
    affected := ARRAY[OLD."setId", NEW."setId"];
  ELSE
    affected := ARRAY[OLD."productId", NEW."productId"];
  END IF;

  FOR product_row IN
    SELECT product."tenantId", product.id FROM "Product" product
    WHERE product.id = ANY(affected) OR (
      component_tenant IS NOT NULL AND EXISTS (
        SELECT 1 FROM "ProductComponent" part
        WHERE part."componentId" = ANY(affected) AND part."setId" = product.id
          AND product."tenantId" = component_tenant
      )
    )
    ORDER BY product.id FOR NO KEY UPDATE
  LOOP
    INSERT INTO "MarketingCatalogChange" ("tenantId", "productId", "transactionId", "wasAvailable")
    VALUES (product_row."tenantId", product_row.id, pg_current_xact_id()::text,
            marketing_product_available(product_row."tenantId", product_row.id))
    ON CONFLICT DO NOTHING;
  END LOOP;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE FUNCTION finish_marketing_catalog_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT NEW."wasAvailable" AND marketing_product_available(NEW."tenantId", NEW."productId") THEN
    PERFORM enqueue_marketing_activity_event(
      NEW."tenantId", 'PRODUCT_AVAILABLE', 'product:' || NEW."productId", '{"productAvailable":true}'
    );
  END IF;
  DELETE FROM "MarketingCatalogChange"
  WHERE "tenantId" = NEW."tenantId" AND "productId" = NEW."productId" AND "transactionId" = NEW."transactionId";
  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER "marketing_catalog_commit"
AFTER INSERT ON "MarketingCatalogChange" DEFERRABLE INITIALLY DEFERRED
FOR EACH ROW EXECUTE FUNCTION finish_marketing_catalog_change();

CREATE TRIGGER "marketing_catalog_product"
BEFORE INSERT OR UPDATE OF "status", "stockQty", "stockUnlimited" ON "Product"
FOR EACH ROW EXECUTE FUNCTION track_marketing_catalog_change();
CREATE TRIGGER "marketing_catalog_variant"
BEFORE INSERT OR DELETE OR UPDATE OF "productId", "stockQty", "isAvailable" ON "ProductVariant"
FOR EACH ROW EXECUTE FUNCTION track_marketing_catalog_change();
CREATE TRIGGER "marketing_catalog_listing"
BEFORE INSERT OR DELETE OR UPDATE OF "productId", "isPublished" ON "ProductChannelListing"
FOR EACH ROW EXECUTE FUNCTION track_marketing_catalog_change();
CREATE TRIGGER "marketing_catalog_component"
BEFORE INSERT OR DELETE OR UPDATE OF "setId", "componentId", "quantity" ON "ProductComponent"
FOR EACH ROW EXECUTE FUNCTION track_marketing_catalog_change();

ALTER TABLE "Conversation" ADD COLUMN "marketingAbandonmentAt" timestamptz(3);
CREATE INDEX "Conversation_marketing_abandonment_idx"
  ON "Conversation" ("marketingAbandonmentAt", "tenantId", id)
  WHERE "marketingAbandonmentAt" IS NOT NULL;

CREATE FUNCTION capture_marketing_conversation_message() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  thread "Conversation"%ROWTYPE;
  incoming boolean := NEW.direction = 'INBOUND' AND NEW."authorType" = 'BUYER';
BEGIN
  IF NOT incoming AND NOT (NEW.direction = 'OUTBOUND' AND NEW."authorType" IN ('HUMAN_OPERATOR', 'SALES_AGENT')) THEN
    RETURN NEW;
  END IF;
  IF current_setting('agopify.marketing_conversation_events', true) IS DISTINCT FROM 'on'
     AND NOT EXISTS (SELECT 1 FROM "Conversation" WHERE id = NEW."conversationId" AND "marketingAbandonmentAt" IS NOT NULL) THEN
    RETURN NEW;
  END IF;
  SELECT * INTO thread FROM "Conversation" WHERE id = NEW."conversationId" FOR NO KEY UPDATE;
  IF NOT marketing_owned_conversation(thread."tenantId", thread.id) THEN RETURN NEW; END IF;
  IF current_setting('agopify.marketing_conversation_events', true) IS DISTINCT FROM 'on' THEN
    IF thread."marketingAbandonmentAt" IS NOT NULL THEN
      UPDATE "Conversation" SET "marketingAbandonmentAt" = NULL
      WHERE "tenantId" = thread."tenantId" AND id = thread.id;
    END IF;
    RETURN NEW;
  END IF;

  IF incoming AND NOT EXISTS (
    SELECT 1 FROM "Message" WHERE "conversationId" = thread.id AND id <> NEW.id
      AND direction = 'INBOUND' AND "authorType" = 'BUYER'
  ) THEN
    PERFORM enqueue_marketing_activity_event(thread."tenantId", 'CONVERSATION_STARTED', 'conversation-' || thread.id, '{}');
  END IF;
  UPDATE "Conversation"
  SET "marketingAbandonmentAt" = CASE
    WHEN NOT incoming AND thread.status = 'OPEN' AND NOT thread."markedAsSale"
       AND thread."lastInboundAt" IS NOT NULL
    THEN clock_timestamp() + interval '24 hours' END
  WHERE "tenantId" = thread."tenantId" AND id = thread.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_conversation_message"
AFTER INSERT ON "Message" FOR EACH ROW EXECUTE FUNCTION capture_marketing_conversation_message();

CREATE FUNCTION cancel_marketing_conversation_abandonment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."marketingAbandonmentAt" := NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_conversation_cancel"
BEFORE UPDATE OF "status", "markedAsSale", "lastInboundAt" ON "Conversation"
FOR EACH ROW WHEN (NEW."marketingAbandonmentAt" IS NOT NULL AND
  (NEW.status <> 'OPEN' OR NEW."markedAsSale" OR NEW."lastInboundAt" IS DISTINCT FROM OLD."lastInboundAt"))
EXECUTE FUNCTION cancel_marketing_conversation_abandonment();

CREATE FUNCTION materialize_marketing_conversation_abandonments(batch_size integer) RETURNS bigint
LANGUAGE sql AS $$
  WITH due AS (
    SELECT "tenantId", id, "marketingAbandonmentAt" FROM "Conversation"
    WHERE "marketingAbandonmentAt" <= statement_timestamp()
    ORDER BY "marketingAbandonmentAt", "tenantId", id
    LIMIT batch_size FOR UPDATE SKIP LOCKED
  ), cleared AS (
    UPDATE "Conversation" thread SET "marketingAbandonmentAt" = NULL
    FROM due WHERE thread."tenantId" = due."tenantId" AND thread.id = due.id
    RETURNING thread."tenantId", thread.id, thread.status, thread."markedAsSale", due."marketingAbandonmentAt"
  ), emitted AS (
    INSERT INTO "MarketingAutomationEvent"
      ("tenantId", "eventId", "type", "subjectKey", "facts", "occurredAt", "domainEvent", "domainPendingAt")
    SELECT "tenantId", gen_random_uuid()::text, 'CONVERSATION_ABANDONED', 'conversation-' || id,
           '{}', "marketingAbandonmentAt", true, statement_timestamp()
    FROM cleared WHERE status = 'OPEN' AND NOT "markedAsSale"
      AND marketing_owned_conversation("tenantId", id)
    RETURNING 1
  )
  SELECT count(*) FROM emitted;
$$;

CREATE FUNCTION capture_marketing_lead_score() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('agopify.marketing_conversation_events', true) = 'on'
     AND NEW.score BETWEEN 0 AND 100
     AND marketing_owned_conversation(NEW."tenantId", NEW."conversationId") THEN
    PERFORM enqueue_marketing_activity_event(
      NEW."tenantId", 'LEAD_SCORE_UPDATED', 'conversation-' || NEW."conversationId",
      jsonb_build_object('leadScore', NEW.score)
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "marketing_lead_score_created"
AFTER INSERT ON "SalesOpportunity" FOR EACH ROW WHEN (NEW.score <> 0)
EXECUTE FUNCTION capture_marketing_lead_score();
CREATE TRIGGER "marketing_lead_score_updated"
AFTER UPDATE OF "score" ON "SalesOpportunity" FOR EACH ROW WHEN (OLD.score IS DISTINCT FROM NEW.score)
EXECUTE FUNCTION capture_marketing_lead_score();

COMMIT;
