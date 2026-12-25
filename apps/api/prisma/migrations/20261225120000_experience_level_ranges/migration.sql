-- Admin-managed yearly experience bands for teacher filtering and requirement options.
-- Each configured level starts at min_months; the next higher min_months ends its range.

ALTER TABLE "experience_levels" ADD COLUMN "min_months" INTEGER;

CREATE UNIQUE INDEX "experience_levels_min_months_key" ON "experience_levels"("min_months");

ALTER TABLE "experience_levels"
ADD CONSTRAINT "experience_levels_min_months_nonnegative"
CHECK ("min_months" IS NULL OR "min_months" >= 0);

UPDATE "experience_levels"
SET "is_active" = false
WHERE "name" IN ('Fresher', '0–2 years', '2–5 years')
   OR ("is_active" = true AND "min_months" IS NULL);

INSERT INTO "experience_levels" ("name", "min_months", "display_order") VALUES
    ('Fresher (less than 1 year)', 0, 10),
    ('1–2 years', 12, 20),
    ('2–3 years', 24, 30),
    ('3–4 years', 36, 40),
    ('4–5 years', 48, 50),
    ('5+ years', 60, 60)
ON CONFLICT ("name") DO NOTHING;

UPDATE "experience_levels"
SET "min_months" = CASE "name"
        WHEN 'Fresher (less than 1 year)' THEN 0
        WHEN '1–2 years' THEN 12
        WHEN '2–3 years' THEN 24
        WHEN '3–4 years' THEN 36
        WHEN '4–5 years' THEN 48
        WHEN '5+ years' THEN 60
    END,
    "display_order" = CASE "name"
        WHEN 'Fresher (less than 1 year)' THEN 10
        WHEN '1–2 years' THEN 20
        WHEN '2–3 years' THEN 30
        WHEN '3–4 years' THEN 40
        WHEN '4–5 years' THEN 50
        WHEN '5+ years' THEN 60
    END,
    "is_active" = true
WHERE "name" IN (
    'Fresher (less than 1 year)',
    '1–2 years',
    '2–3 years',
    '3–4 years',
    '4–5 years',
    '5+ years'
);
