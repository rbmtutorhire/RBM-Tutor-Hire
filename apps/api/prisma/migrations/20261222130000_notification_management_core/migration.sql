-- CreateTable
CREATE TABLE "notification_channel_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "role" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_channel_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_notification_channel_settings_role" CHECK ("role" IN ('admin', 'teacher', 'school')),
    CONSTRAINT "chk_notification_channel_settings_channel" CHECK ("channel" IN ('email', 'in_app', 'whatsapp'))
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_notification_channel_settings_role_channel" ON "notification_channel_settings"("role", "channel");

-- Seed all role/channel combinations as enabled.
INSERT INTO "notification_channel_settings" ("role", "channel", "is_enabled")
VALUES
    ('admin', 'email', true),
    ('admin', 'in_app', true),
    ('admin', 'whatsapp', true),
    ('teacher', 'email', true),
    ('teacher', 'in_app', true),
    ('teacher', 'whatsapp', true),
    ('school', 'email', true),
    ('school', 'in_app', true),
    ('school', 'whatsapp', true)
ON CONFLICT ("role", "channel") DO NOTHING;

-- S-08 / S-10 notification lease and lookup indexes.
ALTER TABLE "notification_logs" ADD COLUMN "locked_until" TIMESTAMP;

CREATE INDEX "idx_notification_logs_claimable" ON "notification_logs"("status", "created_at")
    WHERE "status" = 'pending' AND "locked_until" IS NULL;
CREATE INDEX "idx_notification_logs_provider_ref" ON "notification_logs"("provider_ref");
CREATE INDEX "idx_notification_logs_user_created" ON "notification_logs"("user_id", "created_at" DESC);
CREATE INDEX "idx_notification_logs_created" ON "notification_logs"("created_at" DESC);
