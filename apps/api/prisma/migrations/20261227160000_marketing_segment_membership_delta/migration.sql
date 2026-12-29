BEGIN;

CREATE OR REPLACE FUNCTION capture_marketing_segment_change() RETURNS trigger LANGUAGE plpgsql AS $$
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
    GROUP BY member HAVING count(DISTINCT entered) = 1
  ) changes;
  RETURN NEW;
END;
$$;

COMMIT;
