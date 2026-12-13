-- CreateTable
CREATE TABLE "wa_contacts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "phone_e164" TEXT NOT NULL,
    "full_name" TEXT,
    "email" TEXT,
    "city" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "opt_in" BOOLEAN NOT NULL DEFAULT false,
    "opt_in_source" TEXT,
    "is_suppressed" BOOLEAN NOT NULL DEFAULT false,
    "suppression_reason" TEXT,
    "first_seen_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_inbound_at" TIMESTAMP(6),
    "last_sent_at" TIMESTAMP(6),
    "last_marketing_sent_at" TIMESTAMP(6),
    "unanswered_marketing_count" INTEGER NOT NULL DEFAULT 0,
    "last_interaction_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_imports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "file_name" TEXT NOT NULL,
    "file_size_bytes" INTEGER NOT NULL,
    "mapping" JSONB NOT NULL,
    "rows_total" INTEGER NOT NULL,
    "imported" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "invalid" INTEGER NOT NULL DEFAULT 0,
    "rejected_sample" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'running',
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMP(6),

    CONSTRAINT "wa_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_templates" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'en_US',
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "version" INTEGER NOT NULL DEFAULT 1,
    "header" JSONB,
    "body" TEXT NOT NULL,
    "footer" TEXT,
    "buttons" JSONB NOT NULL DEFAULT '[]',
    "variable_count" INTEGER NOT NULL DEFAULT 0,
    "meta_template_id" TEXT,
    "rejection_reason" TEXT,
    "submitted_at" TIMESTAMP(6),
    "approved_at" TIMESTAMP(6),
    "last_synced_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_campaigns" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" TEXT NOT NULL,
    "template_id" UUID NOT NULL,
    "template_name" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "variable_mapping" JSONB NOT NULL DEFAULT '[]',
    "audience" JSONB NOT NULL,
    "audience_total" INTEGER NOT NULL DEFAULT 0,
    "suppressed_excluded" INTEGER NOT NULL DEFAULT 0,
    "frequency_capped_excluded" INTEGER NOT NULL DEFAULT 0,
    "ignored_excluded" INTEGER NOT NULL DEFAULT 0,
    "non_opt_in_included" INTEGER NOT NULL DEFAULT 0,
    "include_non_opt_in" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "scheduled_at" TIMESTAMP(6),
    "paused_reason" TEXT,
    "paused_at" TIMESTAMP(6),
    "started_at" TIMESTAMP(6),
    "completed_at" TIMESTAMP(6),
    "cancelled_at" TIMESTAMP(6),
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_campaign_recipients" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campaign_id" UUID NOT NULL,
    "contact_id" UUID,
    "phone_e164" TEXT NOT NULL,
    "full_name" TEXT,
    "variables" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'queued',
    "status_rank" SMALLINT NOT NULL DEFAULT 0,
    "replied" BOOLEAN NOT NULL DEFAULT false,
    "wamid" TEXT,
    "error_code" TEXT,
    "error_message" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "claimed_at" TIMESTAMP(6),
    "next_attempt_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "queued_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(6),
    "status_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_campaign_recipients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_conversations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "contact_id" UUID NOT NULL,
    "phone_e164" TEXT NOT NULL,
    "is_open" BOOLEAN NOT NULL DEFAULT true,
    "unread_count" INTEGER NOT NULL DEFAULT 0,
    "last_inbound_at" TIMESTAMP(6),
    "last_message_at" TIMESTAMP(6),
    "last_message_preview" TEXT,
    "first_campaign_id" UUID,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversation_id" UUID NOT NULL,
    "direction" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "body" TEXT,
    "media_id" TEXT,
    "mime_type" TEXT,
    "file_name" TEXT,
    "storage_key" TEXT,
    "download_status" TEXT,
    "wamid" TEXT,
    "status" TEXT,
    "campaign_id" UUID,
    "template_id" UUID,
    "sent_by" TEXT,
    "sent_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_number_health" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "phone_number_id" TEXT NOT NULL,
    "quality_rating" TEXT,
    "messaging_limit_tier" TEXT,
    "throughput" INTEGER,
    "is_send_blocked" BOOLEAN NOT NULL DEFAULT false,
    "blocked_reason" TEXT,
    "checked_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_number_health_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_webhook_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "event_key" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "received_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_outbound_queue" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "conversation_id" UUID NOT NULL,
    "contact_id" UUID NOT NULL,
    "template_id" UUID,
    "variables" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "claimed_at" TIMESTAMP(6),
    "next_attempt_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "error_code" TEXT,
    "error_message" TEXT,
    "wamid" TEXT,
    "queued_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMP(6),
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_outbound_queue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wa_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "singleton" BOOLEAN NOT NULL DEFAULT true,
    "promotional_words" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "short_link_domains" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "optout_words" TEXT[] DEFAULT ARRAY['stop', 'unsubscribe']::TEXT[],
    "optin_words" TEXT[] DEFAULT ARRAY['start']::TEXT[],
    "optout_template_id" UUID,
    "optin_template_id" UUID,
    "send_rate_per_second" INTEGER,
    "send_burst" INTEGER,
    "drip_interval_ms" INTEGER,
    "window_hours" INTEGER,
    "same_number_min_gap_seconds" INTEGER,
    "marketing_cap_hours" INTEGER,
    "warmup_day1_cap" INTEGER,
    "warmup_day2_cap" INTEGER,
    "warmup_mid_cap" INTEGER,
    "warmup_started_at" TIMESTAMP(6),
    "whatsapp_phone_number_id" TEXT,
    "whatsapp_waba_id" TEXT,
    "whatsapp_access_token" TEXT,
    "whatsapp_app_secret" TEXT,
    "whatsapp_verify_token" TEXT,
    "meta_graph_version" TEXT,
    "updated_by" TEXT,
    "updated_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMP(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wa_settings_pkey" PRIMARY KEY ("id")
);

-- CheckConstraints
ALTER TABLE "wa_contacts" ADD CONSTRAINT "chk_wa_contacts_phone" CHECK (phone_e164 ~ '^\+[1-9][0-9]{7,14}$');
ALTER TABLE "wa_contacts" ADD CONSTRAINT "chk_wa_contacts_name_len" CHECK (full_name IS NULL OR char_length(full_name) <= 100);
ALTER TABLE "wa_contacts" ADD CONSTRAINT "chk_wa_contacts_optin_source" CHECK (opt_in_source IS NULL OR opt_in_source IN ('csv','manual','inbound_reply'));
ALTER TABLE "wa_contacts" ADD CONSTRAINT "chk_wa_contacts_suppression_reason" CHECK (is_suppressed = FALSE OR suppression_reason IS NOT NULL);
ALTER TABLE "wa_imports" ADD CONSTRAINT "chk_wa_imports_status" CHECK (status IN ('running','completed','partial','failed'));
ALTER TABLE "wa_templates" ADD CONSTRAINT "chk_wa_templates_status" CHECK (status IN ('draft','pending','approved','rejected','disabled'));
ALTER TABLE "wa_templates" ADD CONSTRAINT "chk_wa_templates_category" CHECK (category IN ('MARKETING','UTILITY','AUTHENTICATION'));
ALTER TABLE "wa_templates" ADD CONSTRAINT "chk_wa_templates_rejection" CHECK (status <> 'rejected' OR rejection_reason IS NOT NULL);
ALTER TABLE "wa_templates" ADD CONSTRAINT "chk_wa_templates_approved_at" CHECK (status <> 'approved' OR approved_at IS NOT NULL);
ALTER TABLE "wa_campaigns" ADD CONSTRAINT "chk_wa_campaigns_status" CHECK (status IN ('draft','scheduled','running','paused','completed','cancelled','failed'));
ALTER TABLE "wa_campaigns" ADD CONSTRAINT "chk_wa_campaigns_retry" CHECK (retry_count BETWEEN 0 AND 1);
ALTER TABLE "wa_campaigns" ADD CONSTRAINT "chk_wa_campaigns_paused_reason" CHECK (paused_reason IS NULL OR paused_reason IN ('usage_guard','quality_guard','operator'));
ALTER TABLE "wa_campaigns" ADD CONSTRAINT "chk_wa_campaigns_paused" CHECK (status <> 'paused' OR paused_reason IS NOT NULL);
ALTER TABLE "wa_campaigns" ADD CONSTRAINT "chk_wa_campaigns_non_opt_in" CHECK (non_opt_in_included = 0 OR include_non_opt_in = TRUE);
ALTER TABLE "wa_campaign_recipients" ADD CONSTRAINT "chk_wa_recipients_status" CHECK (status IN ('queued','sent','delivered','read','failed','cancelled','frequency_capped'));
ALTER TABLE "wa_campaign_recipients" ADD CONSTRAINT "chk_wa_recipients_rank" CHECK (status_rank = CASE status WHEN 'queued' THEN 0 WHEN 'sent' THEN 1 WHEN 'delivered' THEN 2 WHEN 'read' THEN 3 WHEN 'failed' THEN 4 WHEN 'cancelled' THEN 5 WHEN 'frequency_capped' THEN 6 END);
ALTER TABLE "wa_campaign_recipients" ADD CONSTRAINT "chk_wa_recipients_retry" CHECK (retry_count BETWEEN 0 AND 1);
ALTER TABLE "wa_campaign_recipients" ADD CONSTRAINT "chk_wa_recipients_attempts" CHECK (attempts BETWEEN 0 AND 5);
ALTER TABLE "wa_campaign_recipients" ADD CONSTRAINT "chk_wa_recipients_failed" CHECK (status <> 'failed' OR (error_code IS NOT NULL));
ALTER TABLE "wa_conversations" ADD CONSTRAINT "chk_wa_conversations_unread" CHECK (unread_count >= 0);
ALTER TABLE "wa_messages" ADD CONSTRAINT "chk_wa_messages_direction" CHECK (direction IN ('inbound','outbound','note'));
ALTER TABLE "wa_messages" ADD CONSTRAINT "chk_wa_messages_kind" CHECK (kind IN ('text','image','document','audio','video','sticker','location','button_reply','list_reply','template','unsupported','note'));
ALTER TABLE "wa_messages" ADD CONSTRAINT "chk_wa_messages_download" CHECK (download_status IS NULL OR download_status IN ('pending','stored','failed','expired'));
ALTER TABLE "wa_messages" ADD CONSTRAINT "chk_wa_messages_status" CHECK (status IS NULL OR status IN ('sent','delivered','read','failed'));
ALTER TABLE "wa_messages" ADD CONSTRAINT "chk_wa_messages_note" CHECK (direction <> 'note' OR kind = 'note');
ALTER TABLE "wa_number_health" ADD CONSTRAINT "chk_wa_number_health_quality" CHECK (quality_rating IS NULL OR quality_rating IN ('GREEN','YELLOW','RED'));
ALTER TABLE "wa_number_health" ADD CONSTRAINT "chk_wa_number_health_blocked" CHECK (is_send_blocked = FALSE OR blocked_reason IS NOT NULL);
ALTER TABLE "wa_webhook_events" ADD CONSTRAINT "chk_wa_webhook_events_type" CHECK (event_type IN ('message','status'));
ALTER TABLE "wa_outbound_queue" ADD CONSTRAINT "chk_wa_outbound_queue_status" CHECK (status IN ('queued','sent','failed','cancelled'));
ALTER TABLE "wa_outbound_queue" ADD CONSTRAINT "chk_wa_outbound_queue_attempts" CHECK (attempts BETWEEN 0 AND 5);
ALTER TABLE "wa_settings" ADD CONSTRAINT "chk_wa_settings_rates" CHECK ((send_rate_per_second IS NULL OR send_rate_per_second BETWEEN 1 AND 80) AND (send_burst IS NULL OR send_burst BETWEEN 1 AND 80));
ALTER TABLE "wa_settings" ADD CONSTRAINT "chk_wa_settings_drip" CHECK (drip_interval_ms IS NULL OR drip_interval_ms BETWEEN 1000 AND 30000);
ALTER TABLE "wa_settings" ADD CONSTRAINT "chk_wa_settings_caps" CHECK ((marketing_cap_hours IS NULL OR marketing_cap_hours BETWEEN 1 AND 168) AND (window_hours IS NULL OR window_hours BETWEEN 1 AND 168));

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_contacts_phone" ON "wa_contacts"("phone_e164");

-- CreateIndex
CREATE INDEX "idx_wa_contacts_tags" ON "wa_contacts" USING GIN ("tags");

-- CreateIndex
CREATE INDEX "idx_wa_contacts_optin_suppressed" ON "wa_contacts"("opt_in", "is_suppressed");

-- CreateIndex
CREATE INDEX "idx_wa_contacts_name_trgm" ON "wa_contacts"("full_name");

-- CreateIndex
CREATE INDEX "idx_wa_contacts_marketing_cap" ON "wa_contacts"("last_marketing_sent_at") WHERE (is_suppressed = FALSE);

-- CreateIndex
CREATE INDEX "idx_wa_contacts_engagement" ON "wa_contacts"("unanswered_marketing_count", "last_interaction_at");

-- CreateIndex
CREATE UNIQUE INDEX "idx_wa_imports_running" ON "wa_imports"("status") WHERE (status = 'running'::text);

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_templates_meta_id" ON "wa_templates"("meta_template_id") WHERE (meta_template_id IS NOT NULL);

-- CreateIndex
CREATE INDEX "idx_wa_templates_status" ON "wa_templates"("status", "category");

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_templates_name_lang_version" ON "wa_templates"("name", "language", "version");

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_templates_live" ON "wa_templates"("name", "language") WHERE (status IN ('pending','approved'));

-- CreateIndex
CREATE INDEX "idx_wa_campaigns_due" ON "wa_campaigns"("status", "scheduled_at") WHERE (status IN ('scheduled','running'));

-- CreateIndex
CREATE INDEX "idx_wa_campaigns_usage_pause" ON "wa_campaigns"("paused_at") WHERE (status = 'paused' AND paused_reason = 'usage_guard');

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_recipients_wamid" ON "wa_campaign_recipients"("wamid") WHERE (wamid IS NOT NULL);

-- CreateIndex
CREATE INDEX "idx_wa_recipients_due" ON "wa_campaign_recipients"("campaign_id", "status", "next_attempt_at") WHERE (status = 'queued');

-- CreateIndex
CREATE INDEX "idx_wa_recipients_claim" ON "wa_campaign_recipients"("campaign_id", "claimed_at") WHERE (status = 'queued');

-- CreateIndex
CREATE INDEX "idx_wa_recipients_status" ON "wa_campaign_recipients"("campaign_id", "status_rank");

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_recipients_campaign_phone" ON "wa_campaign_recipients"("campaign_id", "phone_e164");

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_recipients_campaign_contact" ON "wa_campaign_recipients"("campaign_id", "contact_id") WHERE (contact_id IS NOT NULL);

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_conversations_contact" ON "wa_conversations"("contact_id");

-- CreateIndex
CREATE INDEX "idx_wa_conversations_last" ON "wa_conversations"("last_message_at" DESC);

-- CreateIndex
CREATE INDEX "idx_wa_conversations_window" ON "wa_conversations"("last_inbound_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_messages_wamid" ON "wa_messages"("wamid") WHERE (wamid IS NOT NULL);

-- CreateIndex
CREATE INDEX "idx_wa_messages_thread" ON "wa_messages"("conversation_id", "sent_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "idx_wa_number_health_latest" ON "wa_number_health"("phone_number_id", "checked_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_webhook_events_key" ON "wa_webhook_events"("event_key");

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_outbound_queue_wamid" ON "wa_outbound_queue"("wamid") WHERE (wamid IS NOT NULL);

-- CreateIndex
CREATE INDEX "idx_wa_outbound_queue_due" ON "wa_outbound_queue"("status", "next_attempt_at") WHERE (status = 'queued');

-- CreateIndex
CREATE INDEX "idx_wa_outbound_queue_claim" ON "wa_outbound_queue"("claimed_at") WHERE (status = 'queued');

-- CreateIndex
CREATE UNIQUE INDEX "uq_wa_settings_singleton" ON "wa_settings"("singleton");

-- AddForeignKey
ALTER TABLE "wa_campaigns" ADD CONSTRAINT "wa_campaigns_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "wa_templates"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_campaign_recipients" ADD CONSTRAINT "wa_campaign_recipients_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "wa_campaigns"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_campaign_recipients" ADD CONSTRAINT "wa_campaign_recipients_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "wa_contacts"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_conversations" ADD CONSTRAINT "wa_conversations_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "wa_contacts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_conversations" ADD CONSTRAINT "wa_conversations_first_campaign_id_fkey" FOREIGN KEY ("first_campaign_id") REFERENCES "wa_campaigns"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_messages" ADD CONSTRAINT "wa_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "wa_conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_messages" ADD CONSTRAINT "wa_messages_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "wa_campaigns"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_messages" ADD CONSTRAINT "wa_messages_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "wa_templates"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_outbound_queue" ADD CONSTRAINT "wa_outbound_queue_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "wa_conversations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_outbound_queue" ADD CONSTRAINT "wa_outbound_queue_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "wa_contacts"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_outbound_queue" ADD CONSTRAINT "wa_outbound_queue_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "wa_templates"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_settings" ADD CONSTRAINT "wa_settings_optout_template_id_fkey" FOREIGN KEY ("optout_template_id") REFERENCES "wa_templates"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "wa_settings" ADD CONSTRAINT "wa_settings_optin_template_id_fkey" FOREIGN KEY ("optin_template_id") REFERENCES "wa_templates"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
