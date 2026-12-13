ALTER TABLE requirements ADD COLUMN IF NOT EXISTS pincode VARCHAR(6);
ALTER TABLE requirements ADD COLUMN IF NOT EXISTS address TEXT;

UPDATE requirements r
SET pincode = s.pincode,
    address = COALESCE(r.address, s.address)
FROM schools s
WHERE r.school_id = s.id
  AND r.pincode IS NULL
  AND s.pincode IS NOT NULL;
