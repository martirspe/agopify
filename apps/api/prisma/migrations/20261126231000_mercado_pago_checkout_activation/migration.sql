ALTER TABLE "MerchantPaymentAccount" ADD COLUMN "checkoutEnabled" BOOLEAN NOT NULL DEFAULT false;
UPDATE "MerchantPaymentAccount"
SET "checkoutEnabled" = true
WHERE "provider" = 'mercadopago' AND "verifiedAt" IS NOT NULL AND "webhookSecretEnc" IS NOT NULL;
