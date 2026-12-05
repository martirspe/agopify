ALTER TABLE "Product" ADD COLUMN "shippingPackageId" TEXT, ADD COLUMN "countryOfOrigin" TEXT;
CREATE TABLE "ShippingPackage" (
 "id" TEXT NOT NULL, "tenantId" TEXT NOT NULL, "name" TEXT NOT NULL,
 "lengthMm" INTEGER NOT NULL, "widthMm" INTEGER NOT NULL, "heightMm" INTEGER NOT NULL,
 "weightGrams" INTEGER NOT NULL, "isDefault" BOOLEAN NOT NULL DEFAULT false,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "ShippingPackage_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "ShippingPackage_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "ShippingPackage_tenantId_idx" ON "ShippingPackage"("tenantId");
CREATE UNIQUE INDEX "ShippingPackage_one_default_per_tenant" ON "ShippingPackage"("tenantId") WHERE "isDefault" = true;
