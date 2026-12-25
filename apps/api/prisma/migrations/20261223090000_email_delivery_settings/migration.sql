-- Global admin-managed transactional email delivery settings.
-- Singleton row (id = 1); provider credentials are encrypted by the API.
CREATE TABLE "email_delivery_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "provider" TEXT NOT NULL DEFAULT 'resend',
    "from_address" TEXT,
    "resend_api_key" TEXT,
    "ses_region" TEXT,
    "ses_access_key_id" TEXT,
    "ses_secret_access_key" TEXT,
    "updated_by" TEXT,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_delivery_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "email_delivery_settings_singleton_check" CHECK ("id" = 1),
    CONSTRAINT "email_delivery_settings_provider_check" CHECK ("provider" IN ('resend', 'ses'))
);
