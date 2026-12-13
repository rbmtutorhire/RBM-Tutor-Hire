ALTER TABLE "districts"
  ADD COLUMN IF NOT EXISTS "is_launched" BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE "teachers"
  ADD COLUMN IF NOT EXISTS "home_pincode" TEXT;

CREATE TABLE IF NOT EXISTS "pincodes" (
  "pincode" TEXT NOT NULL,
  "district_id" UUID NOT NULL,
  "state_id" UUID NOT NULL,
  "locality" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT TRUE,
  "source" TEXT,
  "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "pincodes_pkey" PRIMARY KEY ("pincode"),
  CONSTRAINT "pincodes_district_id_fkey" FOREIGN KEY ("district_id") REFERENCES "districts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "pincodes_state_id_fkey" FOREIGN KEY ("state_id") REFERENCES "states"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
  CONSTRAINT "pincodes_pincode_format" CHECK ("pincode" ~ '^[0-9]{6}$')
);

CREATE INDEX IF NOT EXISTS "idx_pincodes_district" ON "pincodes"("district_id");
CREATE INDEX IF NOT EXISTS "idx_pincodes_state" ON "pincodes"("state_id");

CREATE INDEX IF NOT EXISTS "idx_districts_launched" ON "districts"("is_launched") WHERE "is_launched" = TRUE;
