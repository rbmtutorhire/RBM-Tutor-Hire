ALTER TABLE "requirements" DROP CONSTRAINT IF EXISTS "requirements_status_check";

ALTER TABLE "requirements"
  ADD CONSTRAINT "requirements_status_check"
  CHECK ("status" IN ('draft', 'open', 'on_hold', 'closed'));
