ALTER TABLE "Order" ADD COLUMN "refundCheckAt" TIMESTAMP(3);

UPDATE "Order"
SET "refundCheckAt" = CURRENT_TIMESTAMP
WHERE "paymentState" = 'inventory_refund_pending'
  AND "channel" IN ('WHATSAPP', 'INSTAGRAM')
  AND "stockState" = 'none'
  AND "draftHoldUntil" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "Payment" p
    WHERE p."orderId" = "Order".id AND p."tenantId" = "Order"."tenantId"
      AND p."flow" = 'COMMERCE_CHECKOUT' AND p."provider" = 'mercadopago'
      AND p."status" = 'SUCCEEDED'
  );

CREATE INDEX "Order_paymentState_refundCheckAt_id_idx"
  ON "Order" ("paymentState", "refundCheckAt", "id");
