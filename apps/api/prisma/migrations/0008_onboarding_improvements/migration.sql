ALTER TABLE "users"
  ADD COLUMN "pending_mobile" TEXT,
  ADD COLUMN "pending_mobile_requested_at" TIMESTAMPTZ(6);

CREATE UNIQUE INDEX "users_pending_mobile_key"
  ON "users" ("pending_mobile")
  WHERE "pending_mobile" IS NOT NULL;

ALTER TABLE "teacher_documents"
  ADD COLUMN "original_filename" TEXT,
  ADD COLUMN "mime_type" TEXT,
  ADD COLUMN "size_bytes" BIGINT,
  ADD COLUMN "checksum_sha256" CHAR(64),
  ADD COLUMN "is_current" BOOLEAN NOT NULL DEFAULT true;

WITH ranked AS (
  SELECT
    "id",
    row_number() OVER (
      PARTITION BY "teacher_id", "document_type"
      ORDER BY "uploaded_at" DESC NULLS LAST, "id" DESC
    ) AS row_number
  FROM "teacher_documents"
  WHERE "teacher_id" IS NOT NULL AND "document_type" IS NOT NULL
)
UPDATE "teacher_documents" AS document
SET "is_current" = false
FROM ranked
WHERE document."id" = ranked."id"
  AND ranked.row_number > 1;

CREATE UNIQUE INDEX "uq_teacher_document_current"
  ON "teacher_documents" ("teacher_id", "document_type")
  WHERE "is_current" = TRUE;

CREATE INDEX "idx_teacher_documents_teacher"
  ON "teacher_documents" ("teacher_id", "uploaded_at" DESC);

ALTER TABLE "teacher_documents"
  ADD CONSTRAINT "teacher_documents_size_bytes_check"
  CHECK ("size_bytes" IS NULL OR "size_bytes" > 0),
  ADD CONSTRAINT "teacher_documents_checksum_sha256_check"
  CHECK ("checksum_sha256" IS NULL OR "checksum_sha256" ~ '^[0-9a-f]{64}$');

CREATE INDEX "idx_teacher_review_queue"
  ON "teachers" ("approval_status", "submitted_for_review_at")
  WHERE "approval_status" = 'pending';

CREATE TABLE "onboarding_events" (
  "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "role" TEXT NOT NULL,
  "teacher_id" UUID,
  "event_name" TEXT NOT NULL,
  "step" TEXT,
  "properties" JSONB DEFAULT '{}'::jsonb,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT "onboarding_events_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE,
  CONSTRAINT "onboarding_events_teacher_id_fkey"
    FOREIGN KEY ("teacher_id") REFERENCES "teachers" ("id") ON DELETE CASCADE,
  CONSTRAINT "onboarding_events_role_check"
    CHECK ("role" IN ('teacher', 'school', 'admin')),
  CONSTRAINT "onboarding_events_event_name_check"
    CHECK (
      "event_name" IN (
        'onboarding_started',
        'step_viewed',
        'step_saved',
        'validation_error',
        'document_upload_started',
        'document_upload_failed',
        'document_uploaded',
        'agreement_accepted',
        'submitted',
        'approved',
        'rejected',
        'resubmitted',
        'abandoned'
      )
    ),
  CONSTRAINT "onboarding_events_step_check"
    CHECK (
      "step" IS NULL OR "step" IN (
        'mobile_verification',
        'personal_details',
        'subjects_classes',
        'qualifications',
        'locations',
        'documents',
        'agreement',
        'review',
        'status'
      )
    )
);

CREATE INDEX "idx_onboarding_events_name"
  ON "onboarding_events" ("event_name", "created_at");

CREATE INDEX "idx_onboarding_events_user"
  ON "onboarding_events" ("user_id", "created_at");

CREATE INDEX "idx_onboarding_events_teacher"
  ON "onboarding_events" ("teacher_id", "created_at");

INSERT INTO "notification_templates" ("key", "channel", "subject", "body", "provider", "approval_status")
VALUES
  (
    'teacher_approved',
    'email',
    'Your teacher profile is approved',
    'Hello {{teacher_name}}, your teacher profile has been approved. You can now receive teaching requests. {{url}}',
    'resend',
    'not_required'
  ),
  (
    'teacher_approved',
    'in_app',
    NULL,
    'Hello {{teacher_name}}, your teacher profile has been approved. You can now receive teaching requests. {{url}}',
    'internal',
    'not_required'
  ),
  (
    'teacher_rejected',
    'email',
    'Your teacher profile needs changes',
    'Hello {{teacher_name}}, your teacher profile needs changes before approval. Reason: {{rejection_reason}}. Update your profile and resubmit: {{url}}',
    'resend',
    'not_required'
  ),
  (
    'teacher_rejected',
    'in_app',
    NULL,
    'Hello {{teacher_name}}, your teacher profile needs changes before approval. Reason: {{rejection_reason}}. Update your profile and resubmit: {{url}}',
    'internal',
    'not_required'
  )
ON CONFLICT ("key", "channel") DO NOTHING;
