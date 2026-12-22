-- CreateTable
CREATE TABLE "wa_accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "webhook_key" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_accounts_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chk_wa_accounts_name" CHECK ("name" = btrim("name") AND char_length("name") BETWEEN 1 AND 80),
    CONSTRAINT "chk_wa_accounts_webhook_key" CHECK ("webhook_key" ~ '^[a-f0-9]{64}$'),
    CONSTRAINT "chk_wa_accounts_timezone" CHECK ("timezone" = btrim("timezone") AND char_length("timezone") BETWEEN 1 AND 64)
);

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_accounts_name" ON "wa_accounts"("name");

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_accounts_webhook_key" ON "wa_accounts"("webhook_key");

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_accounts_default" ON "wa_accounts"("is_default") WHERE (is_default = TRUE);

-- CreateIndex
CREATE INDEX "idx_wa_accounts_active_name" ON "wa_accounts"("is_active", "name");

-- Seed the default account. All existing rows are backfilled to this account.
INSERT INTO "wa_accounts" ("id", "name", "webhook_key", "timezone", "is_default", "is_active")
VALUES (
    '00000000-0000-4000-8000-000000000001',
    'RBMTutorHire',
    replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
    'Asia/Kolkata',
    TRUE,
    TRUE
);

-- Add account_id to every business table, backfill with the default account.
ALTER TABLE "wa_contacts" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "wa_tags" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "wa_imports" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "wa_templates" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "wa_campaigns" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "wa_campaign_recipients" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "wa_conversations" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "wa_messages" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "wa_number_health" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "wa_webhook_events" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "wa_outbound_queue" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "wa_settings" ADD COLUMN "account_id" UUID NOT NULL DEFAULT '00000000-0000-4000-8000-000000000001';

-- CreateIndex
CREATE INDEX "idx_wa_contacts_account" ON "wa_contacts"("account_id");
CREATE INDEX "idx_wa_tags_account" ON "wa_tags"("account_id");
CREATE INDEX "idx_wa_imports_account" ON "wa_imports"("account_id");
CREATE INDEX "idx_wa_templates_account" ON "wa_templates"("account_id");
CREATE INDEX "idx_wa_campaigns_account" ON "wa_campaigns"("account_id");
CREATE INDEX "idx_wa_recipients_account" ON "wa_campaign_recipients"("account_id");
CREATE INDEX "idx_wa_recipients_account_campaign" ON "wa_campaign_recipients"("account_id", "campaign_id");
CREATE INDEX "idx_wa_conversations_account" ON "wa_conversations"("account_id");
CREATE INDEX "idx_wa_messages_account" ON "wa_messages"("account_id");
CREATE INDEX "idx_wa_number_health_account" ON "wa_number_health"("account_id");
CREATE INDEX "idx_wa_webhook_events_account" ON "wa_webhook_events"("account_id");
CREATE INDEX "idx_wa_outbound_queue_account" ON "wa_outbound_queue"("account_id");
CREATE UNIQUE INDEX "uq_wa_settings_account" ON "wa_settings"("account_id");

-- Scope previously global uniqueness and singleton constraints to the account.
DROP INDEX "uq_wa_contacts_phone";
CREATE UNIQUE INDEX "uq_wa_contacts_account_phone" ON "wa_contacts"("account_id", "phone_e164");

ALTER TABLE "wa_tags" DROP CONSTRAINT "wa_tags_pkey";
ALTER TABLE "wa_tags" ADD CONSTRAINT "wa_tags_pkey" PRIMARY KEY ("account_id", "tag");

DROP INDEX "idx_wa_imports_running";
CREATE UNIQUE INDEX "uq_wa_imports_account_running" ON "wa_imports"("account_id", "status") WHERE (status = 'running');

DROP INDEX "uq_wa_templates_name_lang_version";
DROP INDEX "uq_wa_templates_pending";
DROP INDEX "uq_wa_templates_approved";
CREATE UNIQUE INDEX "uq_wa_templates_account_name_lang_version" ON "wa_templates"("account_id", "name", "language", "version");
CREATE UNIQUE INDEX "uq_wa_templates_account_pending" ON "wa_templates"("account_id", "name", "language") WHERE (status = 'pending');
CREATE UNIQUE INDEX "uq_wa_templates_account_approved" ON "wa_templates"("account_id", "name", "language") WHERE (status = 'approved');

DROP INDEX "uq_wa_conversations_contact";
CREATE UNIQUE INDEX "uq_wa_conversations_account_contact" ON "wa_conversations"("account_id", "contact_id");

DROP INDEX "uq_wa_settings_singleton";

-- AddForeignKey
ALTER TABLE "wa_contacts" ADD CONSTRAINT "wa_contacts_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_tags" ADD CONSTRAINT "wa_tags_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_imports" ADD CONSTRAINT "wa_imports_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_templates" ADD CONSTRAINT "wa_templates_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_campaigns" ADD CONSTRAINT "wa_campaigns_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_campaign_recipients" ADD CONSTRAINT "wa_campaign_recipients_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_conversations" ADD CONSTRAINT "wa_conversations_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_messages" ADD CONSTRAINT "wa_messages_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_number_health" ADD CONSTRAINT "wa_number_health_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_webhook_events" ADD CONSTRAINT "wa_webhook_events_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_outbound_queue" ADD CONSTRAINT "wa_outbound_queue_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "wa_settings" ADD CONSTRAINT "wa_settings_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "wa_accounts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
