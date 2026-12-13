INSERT INTO "notification_templates" ("key", "channel", "subject", "body", "provider", "approval_status")
VALUES
  (
    'auth_verify_email',
    'email',
    'Verify your RBMTutorHire email',
    'Verify your RBMTutorHire email: {{verification_url}}. This link expires in 24 hours. If you did not create an account, ignore this email.',
    'resend',
    'not_required'
  ),
  (
    'auth_reset_password',
    'email',
    'Reset your RBMTutorHire password',
    'Reset your RBMTutorHire password: {{reset_url}}. This link expires in 1 hour. If you did not request this, ignore this email.',
    'resend',
    'not_required'
  ),
  (
    'auth_admin_invite',
    'email',
    'You have been invited as an RBMTutorHire admin',
    'You have been invited as an RBMTutorHire admin. Set your password: {{invite_url}}. This link expires in 7 days.',
    'resend',
    'not_required'
  )
ON CONFLICT ("key", "channel") DO NOTHING;
