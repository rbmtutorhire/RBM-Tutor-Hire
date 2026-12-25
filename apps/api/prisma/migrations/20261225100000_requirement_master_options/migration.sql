-- Admin-managed hiring type and experience options for school requirements.
-- Requirements keep denormalised text values, validated against active master rows.

CREATE TABLE "hiring_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "hiring_types_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "hiring_types_name_key" ON "hiring_types"("name");
CREATE INDEX "hiring_types_is_active_display_order_name_idx" ON "hiring_types"("is_active", "display_order", "name");

CREATE TABLE "experience_levels" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "experience_levels_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "experience_levels_name_key" ON "experience_levels"("name");
CREATE INDEX "experience_levels_is_active_display_order_name_idx" ON "experience_levels"("is_active", "display_order", "name");

INSERT INTO "hiring_types" ("name", "display_order") VALUES
    ('Full time', 10),
    ('Part time', 20),
    ('Contract', 30),
    ('Visiting', 40)
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "experience_levels" ("name", "display_order") VALUES
    ('Fresher', 10),
    ('0–2 years', 20),
    ('2–5 years', 30),
    ('5+ years', 40)
ON CONFLICT ("name") DO NOTHING;

UPDATE "requirements"
SET "experience_required" = '2–5 years'
WHERE lower(btrim("experience_required")) = '2 years';

UPDATE "requirements" AS r
SET "hiring_type" = h."name"
FROM "hiring_types" AS h
WHERE lower(btrim(r."hiring_type")) = lower(h."name");

UPDATE "requirements" AS r
SET "experience_required" = e."name"
FROM "experience_levels" AS e
WHERE lower(btrim(r."experience_required")) = lower(e."name");

INSERT INTO "hiring_types" ("name", "display_order")
SELECT DISTINCT btrim(r."hiring_type"), 100
FROM "requirements" AS r
WHERE r."hiring_type" IS NOT NULL
  AND btrim(r."hiring_type") <> ''
  AND NOT EXISTS (
      SELECT 1 FROM "hiring_types" AS h
      WHERE lower(h."name") = lower(btrim(r."hiring_type"))
  )
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "experience_levels" ("name", "display_order")
SELECT DISTINCT btrim(r."experience_required"), 100
FROM "requirements" AS r
WHERE r."experience_required" IS NOT NULL
  AND btrim(r."experience_required") <> ''
  AND NOT EXISTS (
      SELECT 1 FROM "experience_levels" AS e
      WHERE lower(e."name") = lower(btrim(r."experience_required"))
  )
ON CONFLICT ("name") DO NOTHING;
