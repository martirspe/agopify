ALTER TABLE "MarketingTemplateDraft"
  ADD COLUMN "otpButtonText" TEXT,
  ADD COLUMN "otpExpirationMinutes" INTEGER,
  ADD CONSTRAINT "MarketingTemplateDraft_otp_expiration_check"
    CHECK ("otpExpirationMinutes" IS NULL OR "otpExpirationMinutes" BETWEEN 1 AND 90);
