ALTER TABLE "PaymentEvent"
  ADD COLUMN "refundedCents" INTEGER,
  ADD CONSTRAINT "PaymentEvent_refund_amount_check"
    CHECK ("refundedCents" IS NULL OR ("refundedCents" > 0 AND status IN ('refunded', 'partially_refunded')));
