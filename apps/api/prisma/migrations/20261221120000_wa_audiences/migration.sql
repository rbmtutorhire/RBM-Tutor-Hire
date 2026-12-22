-- CreateTable
CREATE TABLE "wa_audiences" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001',
    "name" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_audiences_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_wa_audiences_name" CHECK ("name" = btrim("name") AND char_length("name") BETWEEN 1 AND 80)
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_audiences_account_name" ON "wa_audiences"("account_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_audiences_account_default" ON "wa_audiences"("account_id") WHERE (is_default = TRUE);

-- CreateIndex
CREATE INDEX "idx_wa_audiences_account_active" ON "wa_audiences"("account_id", "is_active");

-- AddForeignKey
ALTER TABLE "wa_audiences" ADD CONSTRAINT "wa_audiences_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- Seed the default General audience for every existing account.
INSERT INTO "wa_audiences" ("account_id", "name", "is_default", "is_active")
SELECT "id", 'General', TRUE, TRUE
FROM "wa_accounts"
ORDER BY "created_at" ASC;

-- Add audience ownership columns.
ALTER TABLE "wa_contacts" ADD COLUMN "audience_id" UUID;
ALTER TABLE "wa_imports" ADD COLUMN "audience_id" UUID;
ALTER TABLE "wa_templates" ADD COLUMN "audience_id" UUID;
ALTER TABLE "wa_campaigns" ADD COLUMN "audience_id" UUID;

-- Backfill all existing data into each account's default General audience.
UPDATE "wa_contacts" AS target
SET "audience_id" = audience."id"
FROM "wa_audiences" AS audience
WHERE audience."account_id" = target."account_id" AND audience."is_default" = TRUE;

UPDATE "wa_imports" AS target
SET "audience_id" = audience."id"
FROM "wa_audiences" AS audience
WHERE audience."account_id" = target."account_id" AND audience."is_default" = TRUE;

UPDATE "wa_templates" AS target
SET "audience_id" = audience."id"
FROM "wa_audiences" AS audience
WHERE audience."account_id" = target."account_id" AND audience."is_default" = TRUE;

UPDATE "wa_campaigns" AS target
SET "audience_id" = audience."id"
FROM "wa_audiences" AS audience
WHERE audience."account_id" = target."account_id" AND audience."is_default" = TRUE;

ALTER TABLE "wa_imports" ALTER COLUMN "audience_id" SET NOT NULL;
ALTER TABLE "wa_campaigns" ALTER COLUMN "audience_id" SET NOT NULL;

-- CreateIndex
CREATE INDEX "idx_wa_contacts_account_audience" ON "wa_contacts"("account_id", "audience_id");
CREATE INDEX "idx_wa_imports_account_audience" ON "wa_imports"("account_id", "audience_id");
CREATE INDEX "idx_wa_templates_account_audience" ON "wa_templates"("account_id", "audience_id");
CREATE INDEX "idx_wa_campaigns_account_audience" ON "wa_campaigns"("account_id", "audience_id");

-- AddForeignKey
ALTER TABLE "wa_contacts" ADD CONSTRAINT "wa_contacts_audience_id_fkey" FOREIGN KEY ("audience_id") REFERENCES "wa_audiences"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_imports" ADD CONSTRAINT "wa_imports_audience_id_fkey" FOREIGN KEY ("audience_id") REFERENCES "wa_audiences"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_templates" ADD CONSTRAINT "wa_templates_audience_id_fkey" FOREIGN KEY ("audience_id") REFERENCES "wa_audiences"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_campaigns" ADD CONSTRAINT "wa_campaigns_audience_id_fkey" FOREIGN KEY ("audience_id") REFERENCES "wa_audiences"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
