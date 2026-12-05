CREATE UNIQUE INDEX "ShippingPackage_tenantId_id_key" ON "ShippingPackage"("tenantId", "id");
ALTER TABLE "Product" ADD CONSTRAINT "Product_tenantId_shippingPackageId_fkey" FOREIGN KEY ("tenantId", "shippingPackageId") REFERENCES "ShippingPackage"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
