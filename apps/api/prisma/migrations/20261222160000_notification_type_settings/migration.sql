-- Add per-notification-type channel settings while keeping the existing
-- role/channel rows (template_key = '') as defaults for future template keys.
ALTER TABLE "notification_channel_settings"
ADD COLUMN "template_key" TEXT NOT NULL DEFAULT '';

DROP INDEX "uq_notification_channel_settings_role_channel";

CREATE UNIQUE INDEX "uq_notification_channel_settings_role_template_channel"
ON "notification_channel_settings"("role", "template_key", "channel");

CREATE INDEX "idx_notification_channel_settings_role_template"
ON "notification_channel_settings"("role", "template_key");

INSERT INTO "notification_channel_settings" ("role", "template_key", "channel", "is_enabled")
SELECT settings.role, settings.template_key, channels.channel, true
FROM (
    VALUES
        ('admin', 'admin_new_requirement'),
        ('admin', 'admin_school_submitted'),
        ('admin', 'admin_teacher_response'),
        ('admin', 'teacher_joined'),
        ('admin', 'auth_reset_password'),
        ('admin', 'auth_admin_invite'),
        ('school', 'school_verification_result'),
        ('school', 'school_interview_response'),
        ('school', 'school_candidate_sent'),
        ('school', 'school_contact_verify'),
        ('school', 'otp_verification'),
        ('school', 'auth_verify_email'),
        ('school', 'auth_reset_password'),
        ('teacher', 'teacher_new_request'),
        ('teacher', 'teacher_interview_scheduled'),
        ('teacher', 'teacher_interview_result'),
        ('teacher', 'strike_warning'),
        ('teacher', 'teacher_joined_reveal'),
        ('teacher', 'teacher_commission_confirmed'),
        ('teacher', 'teacher_invoice_issued'),
        ('teacher', 'teacher_payment_received'),
        ('teacher', 'teacher_commission_reminder'),
        ('teacher', 'teacher_approved'),
        ('teacher', 'teacher_rejected'),
        ('teacher', 'otp_verification'),
        ('teacher', 'auth_verify_email'),
        ('teacher', 'auth_reset_password')
) AS settings(role, template_key)
CROSS JOIN (
    VALUES ('email'), ('in_app'), ('whatsapp')
) AS channels(channel)
ON CONFLICT ("role", "template_key", "channel") DO NOTHING;
