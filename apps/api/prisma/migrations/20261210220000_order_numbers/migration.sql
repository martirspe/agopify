BEGIN;

-- Hold writes through the backfill and trigger installation.
LOCK TABLE "Order" IN ACCESS EXCLUSIVE MODE;

CREATE TABLE "OrderSequence" (
    "tenantId" TEXT NOT NULL,
    "lastNumber" BIGINT NOT NULL,
    CONSTRAINT "OrderSequence_pkey" PRIMARY KEY ("tenantId"),
    CONSTRAINT "OrderSequence_tenantId_fkey" FOREIGN KEY ("tenantId")
        REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- Clear the old references first so the final assignment cannot conflict with
-- a preexisting reference. Order IDs, tokens and timestamps are preserved.
UPDATE "Order" SET "code" = NULL WHERE "code" IS NOT NULL;

WITH numbered_orders AS (
    SELECT "id", 1000 + ROW_NUMBER() OVER (PARTITION BY "tenantId" ORDER BY "createdAt", "id") AS number
    FROM "Order"
)
UPDATE "Order" AS orders
SET "code" = numbered_orders.number::TEXT
FROM numbered_orders
WHERE orders."id" = numbered_orders."id";

INSERT INTO "OrderSequence" ("tenantId", "lastNumber")
SELECT "tenantId", 1000 + COUNT(*) FROM "Order" GROUP BY "tenantId";

ALTER TABLE "Order"
    ALTER COLUMN "code" SET DEFAULT '',
    ALTER COLUMN "code" SET NOT NULL;

CREATE FUNCTION assign_order_number() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
DECLARE
    next_number BIGINT;
BEGIN
    INSERT INTO "OrderSequence" ("tenantId", "lastNumber")
    VALUES (NEW."tenantId", 1001)
    ON CONFLICT ("tenantId") DO UPDATE
    SET "lastNumber" = "OrderSequence"."lastNumber" + 1
    RETURNING "lastNumber" INTO next_number;

    NEW."code" := next_number::TEXT;
    RETURN NEW;
END;
$$;

CREATE TRIGGER assign_order_number
BEFORE INSERT ON "Order"
FOR EACH ROW EXECUTE FUNCTION assign_order_number();

COMMIT;
