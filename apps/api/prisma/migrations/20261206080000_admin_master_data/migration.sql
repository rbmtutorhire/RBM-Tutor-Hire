-- Admin-managed master data and school foreign keys.
-- Existing school text columns stay as denormalised display caches.

CREATE TABLE "boards" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "boards_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "boards_name_key" ON "boards"("name");
CREATE INDEX "boards_is_active_display_order_name_idx" ON "boards"("is_active", "display_order", "name");

CREATE TABLE "school_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "school_types_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "school_types_name_key" ON "school_types"("name");
CREATE INDEX "school_types_is_active_display_order_name_idx" ON "school_types"("is_active", "display_order", "name");

ALTER TABLE "states"
    ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "display_order" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "states_is_active_display_order_name_idx" ON "states"("is_active", "display_order", "name");

ALTER TABLE "districts"
    ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "display_order" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "districts_is_active_display_order_name_idx" ON "districts"("is_active", "display_order", "name");

ALTER TABLE "classes"
    ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "display_order" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "classes_is_active_display_order_name_idx" ON "classes"("is_active", "display_order", "name");

ALTER TABLE "subjects"
    ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "display_order" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "subjects_is_active_display_order_name_idx" ON "subjects"("is_active", "display_order", "name");

ALTER TABLE "qualifications"
    ADD COLUMN "is_active" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "display_order" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX "qualifications_is_active_display_order_name_idx" ON "qualifications"("is_active", "display_order", "name");

ALTER TABLE "schools"
    ADD COLUMN "school_type_id" UUID,
    ADD COLUMN "board_id" UUID;

INSERT INTO "school_types" ("name", "display_order") VALUES
    ('Government', 10),
    ('Private', 20),
    ('Semi-private', 30),
    ('International', 40)
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "boards" ("name", "display_order") VALUES
    ('CBSE', 10),
    ('ICSE', 20),
    ('IB', 30),
    ('IGCSE', 40),
    ('State Board', 50)
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "boards" ("name")
SELECT DISTINCT btrim("board")
FROM "schools"
WHERE "board" IS NOT NULL AND btrim("board") <> ''
ON CONFLICT ("name") DO NOTHING;

UPDATE "schools" AS s
SET "school_type_id" = st."id",
    "school_type" = st."name"
FROM "school_types" AS st
WHERE lower(btrim(s."school_type")) = lower(replace(st."name", '-', '_'));

UPDATE "schools" AS s
SET "board_id" = b."id",
    "board" = b."name"
FROM "boards" AS b
WHERE lower(btrim(s."board")) = lower(b."name");

ALTER TABLE "schools"
    ADD CONSTRAINT "schools_school_type_id_fkey"
    FOREIGN KEY ("school_type_id") REFERENCES "school_types"("id")
    ON DELETE NO ACTION ON UPDATE NO ACTION;

ALTER TABLE "schools"
    ADD CONSTRAINT "schools_board_id_fkey"
    FOREIGN KEY ("board_id") REFERENCES "boards"("id")
    ON DELETE NO ACTION ON UPDATE NO ACTION;

CREATE INDEX "schools_school_type_id_idx" ON "schools"("school_type_id");
CREATE INDEX "schools_board_id_idx" ON "schools"("board_id");
