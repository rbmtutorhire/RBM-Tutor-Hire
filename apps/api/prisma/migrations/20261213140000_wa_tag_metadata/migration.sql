-- AlterTable
ALTER TABLE "wa_tags" ADD COLUMN "color" TEXT;
ALTER TABLE "wa_tags" ADD COLUMN "description" TEXT;

-- CheckConstraints
ALTER TABLE "wa_tags" ADD CONSTRAINT "wa_tags_color_check" CHECK (
    "color" IS NULL OR "color" IN ('neutral', 'primary', 'success', 'warning', 'danger', 'info', 'accent')
);
ALTER TABLE "wa_tags" ADD CONSTRAINT "wa_tags_description_check" CHECK (
    "description" IS NULL OR char_length(btrim("description")) BETWEEN 1 AND 120
);
