ALTER TABLE "requirement_teachers"
ADD COLUMN "interview_notes" TEXT,
ADD COLUMN "interview_feedback" TEXT;

CREATE TABLE "pipeline_status_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "requirement_teacher_id" UUID NOT NULL,
    "previous_status" TEXT,
    "new_status" TEXT NOT NULL,
    "changed_by" UUID,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pipeline_status_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_pipeline_status_history_previous_status" CHECK (
        "previous_status" IS NULL OR "previous_status" IN (
            'sourced', 'sent', 'interested', 'sent_to_school', 'selected',
            'interview_scheduled', 'interview_completed', 'final_selected',
            'joined', 'rejected', 'expired'
        )
    ),
    CONSTRAINT "chk_pipeline_status_history_new_status" CHECK (
        "new_status" IN (
            'sourced', 'sent', 'interested', 'sent_to_school', 'selected',
            'interview_scheduled', 'interview_completed', 'final_selected',
            'joined', 'rejected', 'expired'
        )
    )
);

ALTER TABLE "pipeline_status_history"
ADD CONSTRAINT "pipeline_status_history_requirement_teacher_id_fkey"
FOREIGN KEY ("requirement_teacher_id") REFERENCES "requirement_teachers"("id")
ON DELETE CASCADE ON UPDATE NO ACTION;

ALTER TABLE "pipeline_status_history"
ADD CONSTRAINT "pipeline_status_history_changed_by_fkey"
FOREIGN KEY ("changed_by") REFERENCES "users"("id")
ON DELETE SET NULL ON UPDATE NO ACTION;

CREATE INDEX "idx_pipeline_status_history_row_created"
ON "pipeline_status_history"("requirement_teacher_id", "created_at" DESC);

CREATE INDEX "idx_pipeline_status_history_changed_by"
ON "pipeline_status_history"("changed_by");

INSERT INTO "notification_templates" (
  "key",
  "channel",
  "subject",
  "body",
  "provider",
  "approval_status"
)
VALUES
  (
    'teacher_selected',
    'email',
    'Your application was selected',
    'Hello {{teacher_name}}, your application for {{subject_name}} (Class {{class_name}}) has been selected by the school for the next step. Open your requests: {{url}}',
    'resend',
    'not_required'
  ),
  (
    'teacher_selected',
    'in_app',
    NULL,
    'Your application for {{subject_name}} (Class {{class_name}}) has been selected by the school for the next step. Open your requests: {{url}}',
    'internal',
    'not_required'
  ),
  (
    'admin_interview_no_show',
    'email',
    'Interview no-show reported',
    '{{teacher_name}} did not attend the interview for {{subject_name}} (Class {{class_name}}) at {{school_name}}. Strike count: {{strike_count}}/3. View details: {{url}}',
    'resend',
    'not_required'
  ),
  (
    'admin_interview_no_show',
    'in_app',
    NULL,
    '{{teacher_name}} did not attend the interview for {{subject_name}} (Class {{class_name}}) at {{school_name}}. Strike count: {{strike_count}}/3. View details: {{url}}',
    'internal',
    'not_required'
  )
ON CONFLICT ("key", "channel") DO NOTHING;

INSERT INTO "notification_channel_settings" ("role", "template_key", "channel", "is_enabled")
SELECT settings.role, settings.template_key, channels.channel, true
FROM (
    VALUES
        ('teacher', 'teacher_selected'),
        ('admin', 'admin_interview_no_show')
) AS settings(role, template_key)
CROSS JOIN (
    VALUES ('email'), ('in_app'), ('whatsapp')
) AS channels(channel)
ON CONFLICT ("role", "template_key", "channel") DO NOTHING;
