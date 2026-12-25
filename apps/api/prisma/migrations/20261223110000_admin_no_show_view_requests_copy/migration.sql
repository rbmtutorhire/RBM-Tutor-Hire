UPDATE "notification_templates"
SET "body" = '{{teacher_name}} did not attend the interview for {{subject_name}} (Class {{class_name}}) at {{school_name}}. Strike count: {{strike_count}}/3. View requests: {{url}}'
WHERE "key" = 'admin_interview_no_show'
  AND "channel" IN ('email', 'in_app');
