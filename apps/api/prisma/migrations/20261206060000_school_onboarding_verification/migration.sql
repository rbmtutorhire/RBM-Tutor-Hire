ALTER TABLE "schools"
  ADD COLUMN "onboarding_version" INT DEFAULT 2,
  ADD COLUMN "verification_required" BOOLEAN DEFAULT false,
  ADD COLUMN "submitted_at" TIMESTAMPTZ(6),
  ADD COLUMN "rejection_reason" TEXT,
  ADD COLUMN "contact_phone_verified_at" TIMESTAMPTZ(6),
  ADD COLUMN "contact_email_verified_at" TIMESTAMPTZ(6),
  ADD COLUMN "contact_email_token_hash" TEXT,
  ADD COLUMN "contact_email_token_expires_at" TIMESTAMPTZ(6),
  ADD COLUMN "contact_email_token_sent_at" TIMESTAMPTZ(6);

UPDATE "schools" SET "onboarding_version" = 1 WHERE "onboarding_version" IS DISTINCT FROM 1;

UPDATE "schools"
SET "submitted_at" = COALESCE("updated_at", "created_at", now())
WHERE "approval_status" = 'pending' AND "submitted_at" IS NULL;

ALTER TABLE "schools"
  ADD CONSTRAINT "schools_onboarding_version_check"
  CHECK ("onboarding_version" IS NULL OR "onboarding_version" IN (1, 2));

CREATE UNIQUE INDEX "uq_school_contact_email_token"
  ON "schools" ("contact_email_token_hash")
  WHERE "contact_email_token_hash" IS NOT NULL;

CREATE INDEX "idx_school_review_queue"
  ON "schools" ("submitted_at")
  WHERE ("approval_status" = 'pending' AND "submitted_at" IS NOT NULL);

CREATE TABLE "school_documents" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "school_id" UUID NOT NULL,
  "document_type" TEXT NOT NULL,
  "file_url" TEXT NOT NULL,
  "original_filename" TEXT,
  "mime_type" TEXT,
  "size_bytes" BIGINT,
  "checksum_sha256" CHAR(64),
  "verification_status" TEXT DEFAULT 'pending',
  "remarks" TEXT,
  "verified_by" UUID,
  "verified_at" TIMESTAMPTZ(6),
  "is_current" BOOLEAN NOT NULL DEFAULT true,
  "uploaded_at" TIMESTAMPTZ(6) DEFAULT now(),
  CONSTRAINT "school_documents_school_id_fkey"
    FOREIGN KEY ("school_id") REFERENCES "schools" ("id") ON DELETE CASCADE,
  CONSTRAINT "school_documents_verified_by_fkey"
    FOREIGN KEY ("verified_by") REFERENCES "users" ("id"),
  CONSTRAINT "school_documents_document_type_check"
    CHECK ("document_type" IN (
      'registration_certificate',
      'board_recognition',
      'address_proof',
      'signatory_id'
    )),
  CONSTRAINT "school_documents_verification_status_check"
    CHECK ("verification_status" IS NULL OR "verification_status" IN ('pending', 'verified', 'rejected')),
  CONSTRAINT "school_documents_size_bytes_check"
    CHECK ("size_bytes" IS NULL OR "size_bytes" > 0),
  CONSTRAINT "school_documents_checksum_sha256_check"
    CHECK ("checksum_sha256" IS NULL OR "checksum_sha256" ~ '^[0-9a-f]{64}$')
);

CREATE UNIQUE INDEX "uq_school_document_current"
  ON "school_documents" ("school_id", "document_type")
  WHERE "is_current" = TRUE;

CREATE INDEX "idx_school_documents_school"
  ON "school_documents" ("school_id");

CREATE TABLE "school_verification_history" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "school_id" UUID NOT NULL,
  "admin_id" UUID,
  "previous_status" TEXT,
  "new_status" TEXT NOT NULL,
  "remarks" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "school_verification_history_school_id_fkey"
    FOREIGN KEY ("school_id") REFERENCES "schools" ("id") ON DELETE CASCADE,
  CONSTRAINT "school_verification_history_admin_id_fkey"
    FOREIGN KEY ("admin_id") REFERENCES "users" ("id"),
  CONSTRAINT "school_verification_history_new_status_check"
    CHECK ("new_status" IN ('draft', 'pending', 'approved', 'rejected'))
);

CREATE INDEX "idx_school_verification_history_school"
  ON "school_verification_history" ("school_id", "created_at" DESC);

CREATE INDEX "idx_requirements_school_status"
  ON "requirements" ("school_id", "status");

INSERT INTO "notification_templates" ("key", "channel", "subject", "body", "provider", "approval_status")
VALUES
  (
    'admin_school_submitted',
    'email',
    'School verification submitted',
    '{{school_name}} submitted school verification. Contact: {{contact_person}} ({{phone}}, {{email}}). Documents uploaded: {{document_count}}. Review: {{url}}',
    'resend',
    'not_required'
  ),
  (
    'admin_school_submitted',
    'in_app',
    NULL,
    '{{school_name}} submitted school verification. Contact: {{contact_person}} ({{phone}}, {{email}}). Documents uploaded: {{document_count}}. Review: {{url}}',
    'resend',
    'not_required'
  ),
  (
    'school_contact_verify',
    'email',
    'Verify your school contact email',
    'Verify {{email}} for {{school_name}} on RBMTutorHire. This link expires in 24 hours. {{url}}',
    'resend',
    'not_required'
  )
ON CONFLICT ("key", "channel") DO NOTHING;

UPDATE "notification_templates"
SET
  "body" = 'Hello, your school account on RBMTutorHire has been {{response}}. {{reason}} {{next_step}} {{url}}',
  "approval_status" = 'not_required'
WHERE "key" = 'school_verification_result';
