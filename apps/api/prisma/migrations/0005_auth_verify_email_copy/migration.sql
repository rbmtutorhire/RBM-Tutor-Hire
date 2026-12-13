UPDATE notification_templates
SET body = 'Verify your RBMTutorHire email: {{verification_url}}. This link activates your account and signs you in. It expires in 24 hours. If you did not create an account, ignore this email.'
WHERE key = 'auth_verify_email'
  AND channel = 'email';
