CREATE TABLE "OrderInternalNote" (
    "orderId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    CONSTRAINT "OrderInternalNote_pkey" PRIMARY KEY ("orderId")
);

ALTER TABLE "OrderInternalNote" ADD CONSTRAINT "OrderInternalNote_orderId_fkey"
    FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;
