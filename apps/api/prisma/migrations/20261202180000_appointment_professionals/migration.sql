CREATE TABLE "AppointmentProfessional" (
  "id" TEXT NOT NULL,
  "tenantId" TEXT NOT NULL,
  "displayName" TEXT NOT NULL,
  "nameKey" TEXT NOT NULL,
  CONSTRAINT "AppointmentProfessional_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AppointmentProfessional_tenantId_fkey"
    FOREIGN KEY ("tenantId") REFERENCES "Tenant" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AppointmentProfessional_tenantId_id_key"
  ON "AppointmentProfessional" ("tenantId", "id");
CREATE UNIQUE INDEX "AppointmentProfessional_tenantId_nameKey_key"
  ON "AppointmentProfessional" ("tenantId", "nameKey");

ALTER TABLE "AppointmentSlot" ADD COLUMN "professionalId" TEXT;
ALTER TABLE "AppointmentSlot" ADD CONSTRAINT "AppointmentSlot_tenantId_professionalId_fkey"
  FOREIGN KEY ("tenantId", "professionalId") REFERENCES "AppointmentProfessional" ("tenantId", "id")
  ON DELETE NO ACTION ON UPDATE CASCADE;
CREATE INDEX "AppointmentSlot_tenantId_professionalId_startsAt_idx"
  ON "AppointmentSlot" ("tenantId", "professionalId", "startsAt");
