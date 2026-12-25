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
    'school_interview_response',
    'email',
    'Interview response: {{teacher_name}}',
    'Hello {{school_name}}, {{teacher_name}} has {{response}} the interview for {{requirement_title}}. View the pipeline: {{url}}',
    'resend',
    'not_required'
  ),
  (
    'school_interview_response',
    'in_app',
    NULL,
    'Hello {{school_name}}, {{teacher_name}} has {{response}} the interview for {{requirement_title}}. View the pipeline: {{url}}',
    'internal',
    'not_required'
  )
ON CONFLICT ("key", "channel") DO NOTHING;
