ALTER TABLE "Order"
    ADD COLUMN "preparationStartedAt" TIMESTAMP(3),
    ADD COLUMN "shippedAt" TIMESTAMP(3),
    ADD COLUMN "completedAt" TIMESTAMP(3);
