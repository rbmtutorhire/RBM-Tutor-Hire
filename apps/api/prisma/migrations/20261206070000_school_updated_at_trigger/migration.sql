UPDATE "schools"
SET "updated_at" = COALESCE("updated_at", "created_at", now())
WHERE "updated_at" IS NULL;

ALTER TABLE "schools"
  ALTER COLUMN "updated_at" SET DEFAULT now(),
  ALTER COLUMN "updated_at" SET NOT NULL;

CREATE OR REPLACE FUNCTION set_schools_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW."updated_at" := COALESCE(NEW."updated_at", now());
  ELSE
    NEW."updated_at" := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS "schools_set_updated_at" ON "schools";

CREATE TRIGGER "schools_set_updated_at"
BEFORE INSERT OR UPDATE ON "schools"
FOR EACH ROW
EXECUTE FUNCTION set_schools_updated_at();
