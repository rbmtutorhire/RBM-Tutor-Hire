-- School types are now admin-managed rows, not a fixed text allowlist.
ALTER TABLE "schools" DROP CONSTRAINT IF EXISTS "schools_school_type_check";
