# WhatsApp Broadcast Module — Schema

| Item | Details |
| --- | --- |
| Document | `docs/whatsapp/SCHEMA.md` v1.19 |
| Status | v1.19 (2026-12-21) |
| Database | Same PostgreSQL instance as the main schema. Prisma Migrate owns the migration. |
| Inherits | Conventions in `docs/SCHEMA.md` §0.3: UUID PKs from `gen_random_uuid()`, `TEXT` + `CHECK` instead of enums, `TIMESTAMP` without time zone |

**One line:** fourteen new tables, all prefixed `wa_`. No foreign key goes into or out of the marketplace tables. Every business table is scoped by `account_id` (`W-D99`) and contacts, imports, templates and campaigns are additionally owned by an audience inside that account (`W-D100`).

## Doc set

Siblings in this module: `docs/whatsapp/README.md`, `docs/whatsapp/PRD.md`, `docs/whatsapp/SCREENS.md`, `docs/whatsapp/API.md`, `docs/whatsapp/SCHEMA.md`, `docs/whatsapp/TECHNOLOGY.md`, `docs/whatsapp/JOBS.md`, `docs/whatsapp/MESSAGES.md`, `docs/whatsapp/DECISIONS.md`, `docs/whatsapp/UI.md`.

## 0. How to read this document

- Nothing here changes a main-set table. `notification_templates` and `notification_logs` stay as the marketplace notification registry and are not reused (`W-D6`).
- A contact is not a `teacher` or a `school`. There is no link column in v1; `PRD.md` WQ-2 defers any linkage.
- Money stays out of the schema: conversation cost is not metered. Per-recipient message cost is out of scope.
- Every table has `created_at TIMESTAMP NOT NULL DEFAULT now()`. `updated_at` exists only where marked and is maintained by Prisma.

## 1. Table inventory (14)

| # | Table | Purpose |
| --- | --- | --- |
| 1 | `wa_accounts` | Brand accounts, default flag, timezone and webhook key |
| 2 | `wa_contacts` | Imported phone list with tags, attributes, opt-in, suppression |
| 3 | `wa_imports` | One row per CSV import, with counts |
| 4 | `wa_templates` | Local copy of Meta message templates and their components |
| 5 | `wa_campaigns` | One broadcast: template, language, variable mapping, audience snapshot |
| 6 | `wa_campaign_recipients` | Frozen per-recipient send row, with `wamid` and a one-way status |
| 7 | `wa_conversations` | One thread per account + phone, with window and unread state |
| 8 | `wa_messages` | Inbound and outbound messages, media references, notes |
| 9 | `wa_number_health` | Quality rating and tier history, and the send-block flag |
| 10 | `wa_webhook_events` | One row per accepted webhook event; the dedupe key for redeliveries |
| 11 | `wa_outbound_queue` | Standalone system sends (STOP/START acknowledgements) waiting for the drip |
| 12 | `wa_settings` | One row per account: warnings, acknowledgement templates, send limits, credentials |
| 13 | `wa_tags` | Reusable tag registry per account, including tags with no active contacts |
| 14 | `wa_audiences` | Named audience inside an account, default flag and active flag (`W-D100`) |

**Account scoping (`W-D99`):** every table below `wa_accounts` has `account_id UUID NOT NULL`, defaults to the seeded default account during migration, and has a `RESTRICT` FK to `wa_accounts(id)`. A plain index on `account_id` exists on each. Uniqueness that was global becomes account-scoped: contact phone, tag PK, import running lock, template name/language/version and live pending/approved rows, conversation contact, and settings (one row per account). `wamid` and `webhook_key` uniqueness stays global. The default account is seeded as `RBMTutorHire` (`00000000-0000-4000-8000-000000000001`, `Asia/Kolkata`).

**Audience scoping (`W-D100`):** `wa_audiences` belongs to an account, and contacts, imports, templates and campaigns carry `audience_id UUID` with a `RESTRICT` FK to `wa_audiences(id)` and an `(account_id, audience_id)` index. Imports and campaigns require an audience; contacts and templates may be `NULL`, which means an unassigned inbound contact or an unassigned template. Conversations, messages, recipients and outbound-queue rows do not store `audience_id`: conversations follow their contact's current audience, while campaigns keep their own audience_id even if a contact is later moved. Phone, template name/version and tag uniqueness remain account-wide, not per-audience. The migration backfilled existing rows into each account's default `General` audience. Audience rows are never deleted; at least one active audience per account is enforced by the service, not by a database constraint.

## 1a. `wa_accounts`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `name` | TEXT | no | — | Trimmed, 1–80 chars, unique case-insensitively |
| `webhook_key` | TEXT | no | — | 64 lowercase hex chars, unique, server-generated |
| `timezone` | TEXT | no | `'Asia/Kolkata'` | IANA timezone name; drives per-account day boundaries |
| `is_default` | BOOLEAN | no | `FALSE` | Exactly one default enforced by partial unique index |
| `is_active` | BOOLEAN | no | `TRUE` | Inactive accounts block writes, sends and webhooks |
| `created_at` | TIMESTAMP | no | `now()` | |
| `updated_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `wa_accounts_pkey` | `PRIMARY KEY (id)` |
| `uq_wa_accounts_name` | `UNIQUE (name)` |
| `uq_wa_accounts_webhook_key` | `UNIQUE (webhook_key)` |
| `uq_wa_accounts_default` | `UNIQUE (is_default) WHERE is_default = TRUE` |
| `chk_wa_accounts_name` | `name = btrim(name) AND char_length(name) BETWEEN 1 AND 80` |
| `chk_wa_accounts_webhook_key` | `webhook_key ~ '^[a-f0-9]{64}$'` |
| `chk_wa_accounts_timezone` | `timezone = btrim(timezone) AND char_length(timezone) BETWEEN 1 AND 64` |
| `idx_wa_accounts_active_name` | `(is_active, name)` |

Accounts are never hard-deleted. Deactivation pauses `running` campaigns with `paused_reason = 'operator'`; reactivation does not auto-resume them. Changing the default clears the previous default in the same transaction.

## 1b. `wa_audiences`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `name` | TEXT | no | - | Trimmed, 1-80 chars; unique case-insensitively per account (service check) |
| `is_default` | BOOLEAN | no | `FALSE` | Exactly one default per account; cannot be changed through W46/W47 |
| `is_active` | BOOLEAN | no | `TRUE` | Inactive audiences are read-only for creation/moves and block sends |
| `created_at` | TIMESTAMP | no | `now()` | |
| `updated_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `wa_audiences_pkey` | `PRIMARY KEY (id)` |
| `uq_wa_audiences_account_name` | `UNIQUE (account_id, name)` (case-insensitive duplicate guard also enforced by the service) |
| `uq_wa_audiences_account_default` | `UNIQUE (account_id) WHERE is_default = TRUE` |
| `idx_wa_audiences_account_active` | `(account_id, is_active)` |
| `chk_wa_audiences_name` | `name = btrim(name) AND char_length(name) BETWEEN 1 AND 80` |

Every account gets a `General` audience with `is_default = TRUE` when it is created; the migration seeds one per existing account and moves all existing contacts, imports, templates and campaigns into it. W45 lists audiences default-first then creation order. W46 creates an active non-default audience; W47 renames and/or activates/deactivates; W48 reassigns a template's `audience_id`. Deactivation is refused when it is the only active audience and otherwise pauses its `running` campaigns with `paused_reason = 'operator'` in the same transaction. Reactivation does not resume them. Audiences are never hard-deleted, and removing the last active audience is blocked by the service (`AUDIENCE_LAST_ACTIVE`).

## 2. `wa_contacts`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `audience_id` | UUID | yes | — | FK `wa_audiences(id)` `RESTRICT`; `NULL` = unassigned inbound contact (`W-D100`) |
| `phone_e164` | TEXT | no | — | Normalised `+<country><number>` |
| `full_name` | TEXT | yes | — | Max 100 chars (`W-D64`) |
| `email` | TEXT | yes | — | Lower-cased on write |
| `city` | TEXT | yes | — | Free text |
| `tags` | TEXT[] | no | `'{}'` | Lower-cased, trimmed, deduplicated on write; each tag max 40 chars (`W-D64`) |
| `attributes` | JSONB | no | `'{}'::jsonb` | Extra CSV columns, string values |
| `opt_in` | BOOLEAN | no | `FALSE` | |
| `opt_in_source` | TEXT | yes | — | `csv`, `manual`, `inbound_reply` |
| `is_suppressed` | BOOLEAN | no | `FALSE` | |
| `suppression_reason` | TEXT | yes | — | Required when `is_suppressed`; `opt_out`, `undeliverable` or `manual` |
| `first_seen_at` | TIMESTAMP | no | `now()` | |
| `last_inbound_at` | TIMESTAMP | yes | — | Mirrors `wa_conversations.last_inbound_at` |
| `archived_at` | TIMESTAMP | yes | — | Set by `W34`; hidden from active lists, tag counts and broadcasts; cleared by `W35` |
| `created_at` | TIMESTAMP | no | `now()` | |
| `updated_at` | TIMESTAMP | no | `now()` | |

Constraints and indexes:

| Name | Definition |
| --- | --- |
| `uq_wa_contacts_account_phone` | `UNIQUE (account_id, phone_e164)` |
| `idx_wa_contacts_account` | `(account_id)` |
| `idx_wa_contacts_account_audience` | `(account_id, audience_id)` |
| `chk_wa_contacts_phone` | `phone_e164 ~ '^\+[1-9][0-9]{7,14}$'` |
| `chk_wa_contacts_name_len` | `full_name IS NULL OR char_length(full_name) <= 100` |
| `chk_wa_contacts_optin_source` | `opt_in_source IS NULL OR opt_in_source IN ('csv','manual','inbound_reply')` |
| `chk_wa_contacts_suppression_reason` | `is_suppressed = FALSE OR suppression_reason IS NOT NULL` |
| `idx_wa_contacts_tags` | `GIN (tags)` |
| `idx_wa_contacts_optin_suppressed` | `(opt_in, is_suppressed)` |
| `idx_wa_contacts_name_trgm` | `GIN (full_name gin_trgm_ops)` when `pg_trgm` is enabled; otherwise a plain `(full_name)` index |
| `idx_wa_contacts_archived` | `(archived_at)` for the archived/active filter (`W34`) |

Columns added for sending guards (`W-D19`, `W-D20`, `W-D21`):

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `last_sent_at` | TIMESTAMP | yes | — | Any outbound message to this contact; used for the same-number gap and the marketing cap |
| `last_marketing_sent_at` | TIMESTAMP | yes | — | Last MARKETING template message delivered or read; used for the marketing cap (default 48 hours, `W-D86`) |
| `unanswered_marketing_count` | INTEGER | no | `0` | Marketing messages delivered since the last inbound reply; 5 or more excludes the contact from marketing audiences |
| `last_interaction_at` | TIMESTAMP | yes | — | Last inbound reply from the contact; drives pruning and the contact-list sort |

Who writes the sending-guard columns:

- The drip job (`W-J1`) sets `last_sent_at` when Meta accepts a send. `last_marketing_sent_at` and the `unanswered_marketing_count` increment are written by the webhook only when a MARKETING message first becomes `delivered` or `read` (`W-D86`), so a send that fails after acceptance does not count as exposure.
- The webhook sets `last_interaction_at = now()` and `unanswered_marketing_count = 0` on every inbound message.
- The webhook mirrors `last_inbound_at` onto the matching contact row.

| Constraint | Definition |
| --- | --- |
| `idx_wa_contacts_marketing_cap` | `(last_marketing_sent_at) WHERE is_suppressed = FALSE` |
| `idx_wa_contacts_engagement` | `(unanswered_marketing_count, last_interaction_at)` |

## 2a. `wa_tags`

The reusable tag registry. `wa_contacts.tags` remains the per-contact assignment array; this table lets a tag exist with no active contacts, including after `W34` archives every contact carrying it.

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `tag` | TEXT | no | — | Part of composite PK; trimmed, lower-cased, 1–40 chars |
| `color` | TEXT | yes | `NULL` | Optional chip colour: `neutral`, `primary`, `success`, `warning`, `danger`, `info` or `accent` |
| `description` | TEXT | yes | `NULL` | Optional trimmed note, 1–120 chars |
| `created_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `wa_tags_pkey` | `PRIMARY KEY (account_id, tag)` |
| `wa_tags_tag_check` | `tag = lower(btrim(tag)) AND char_length(tag) BETWEEN 1 AND 40` |
| `wa_tags_color_check` | `color IS NULL OR color IN ('neutral', 'primary', 'success', 'warning', 'danger', 'info', 'accent')` |
| `wa_tags_description_check` | `description IS NULL OR char_length(btrim(description)) BETWEEN 1 AND 120` |

`W31` returns the union of this table and active-contact tags, including `color`, `description` and the archived-contact count. `W32` rename rewrites contacts and keeps one registry row; `W32` update changes only `color`/`description`; delete is allowed only when no active contact uses the tag and removes it from archived contacts too. `W33` stores `color`/`description` when creating a tag. `W06` and imports auto-register the normalized tags used on contacts.

## 3. `wa_imports`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `audience_id` | UUID | no | — | FK `wa_audiences(id)` `RESTRICT`; import target (`W-D100`) |
| `file_name` | TEXT | no | — | |
| `file_size_bytes` | INTEGER | no | — | |
| `mapping` | JSONB | no | — | Contact field → CSV header |
| `tags` | TEXT[] | no | `'{}'` | Tags applied to newly created contacts; trimmed, lower-cased and deduplicated (`W-D65`) |
| `rows_total` | INTEGER | no | — | Max 10,000 rows and 5 MB (`W-D60`) |
| `imported` | INTEGER | no | `0` | New contacts saved |
| `skipped` | INTEGER | no | `0` | Duplicate in file or already existing |
| `invalid` | INTEGER | no | `0` | Bad phone, missing name or malformed row |
| `rejected_sample` | JSONB | no | `'[]'::jsonb` | First 100 skipped or invalid rows |
| `status` | TEXT | no | `'running'` | `running`, `completed`, `partial`, `failed`; `partial` when anything was skipped or invalid |
| `created_at` | TIMESTAMP | no | `now()` | |
| `finished_at` | TIMESTAMP | yes | — | |

| Constraint | Definition |
| --- | --- |
| `chk_wa_imports_status` | `status IN ('running','completed','partial','failed')` |
| `uq_wa_imports_account_running` | `UNIQUE (account_id, status) WHERE status = 'running'` (one import at a time per account) |
| `idx_wa_imports_account_audience` | `(account_id, audience_id)` |

An import that has been `running` for more than 10 minutes with no `finished_at` is treated as crashed: the next import attempt first marks it `failed` and then proceeds. The lock never outlives 10 minutes.

## 4. `wa_templates`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `audience_id` | UUID | yes | — | FK `wa_audiences(id)` `RESTRICT`; `NULL` = unassigned template (`W-D100`) |
| `name` | TEXT | no | — | `^[a-z0-9_]{1,100}$` (`W-D64`) |
| `language` | TEXT | no | `'en_US'` | `en`, `en_US`, `hi` |
| `category` | TEXT | no | — | `MARKETING`, `UTILITY`, `AUTHENTICATION` |
| `status` | TEXT | no | `'draft'` | `draft`, `pending`, `approved`, `rejected`, `disabled` |
| `version` | INTEGER | no | `1` | Increments when a new version is created through W09 `based_on_template_id` |
| `header` | JSONB | yes | — | `{ type: 'text', text }` or null |
| `body` | TEXT | no | — | With `{{n}}` placeholders |
| `footer` | TEXT | yes | — | |
| `buttons` | JSONB | no | `'[]'::jsonb` | Up to 10 entries; `QUICK_REPLY`, `URL`, `PHONE_NUMBER`, `COPY_CODE` with per-type limits (`W-D70`) |
| `variable_count` | INTEGER | no | `0` | Highest contiguous placeholder |
| `meta_template_id` | TEXT | yes | — | Graph template id |
| `rejection_reason` | TEXT | yes | — | From Meta |
| `submitted_at` | TIMESTAMP | yes | — | |
| `approved_at` | TIMESTAMP | yes | — | |
| `last_synced_at` | TIMESTAMP | yes | — | |
| `created_at` | TIMESTAMP | no | `now()` | |
| `updated_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `uq_wa_templates_account_name_lang_version` | `UNIQUE (account_id, name, language, version)` |
| `uq_wa_templates_account_pending` | `UNIQUE (account_id, name, language) WHERE status = 'pending'` |
| `uq_wa_templates_account_approved` | `UNIQUE (account_id, name, language) WHERE status = 'approved'` |
| `uq_wa_templates_meta_id` | `UNIQUE (meta_template_id) WHERE meta_template_id IS NOT NULL` |
| `chk_wa_templates_status` | `status IN ('draft','pending','approved','rejected','disabled')` |
| `chk_wa_templates_category` | `category IN ('MARKETING','UTILITY','AUTHENTICATION')` |
| `chk_wa_templates_rejection` | `status <> 'rejected' OR rejection_reason IS NOT NULL` |
| `chk_wa_templates_approved_at` | `status <> 'approved' OR approved_at IS NOT NULL` |
| `idx_wa_templates_status` | `(status, category)` |
| `idx_wa_templates_account_audience` | `(account_id, audience_id)` |
At most one `pending` and one `approved` row may exist for a name and language within an account. The two may coexist while a new version waits for Meta review. `draft`, `rejected`, `disabled` rows may repeat. `TEMPLATE_NAME_TAKEN` for a create without `based_on_template_id` means a `pending` or `approved` row already exists for that name and language. On `W10` success, the new row becomes `pending` and the previous approved row stays `approved`. On `APPROVED` sync, the previous approved row becomes `disabled` and the new row becomes `approved` in the same transaction. On rejection of a `pending` row, if no approved row exists, the latest lower-version `disabled` row is restored to `approved` (`W-D51`). A disabled row is kept for history and is skipped by `W-J2`.

Meta `PAUSED` and `DISABLED` map to local `disabled`; `IN_APPEAL` maps to `pending`; a local `approved` row missing from Meta becomes `disabled` after one confirming sync (`W-D52`).

## 5. `wa_campaigns`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `audience_id` | UUID | no | — | FK `wa_audiences(id)` `RESTRICT`; campaign ownership, kept even if contacts move (`W-D100`) |
| `name` | TEXT | no | — | Max 100 chars (`W-D64`) |
| `template_id` | UUID | no | — | FK `wa_templates(id)`, `RESTRICT` |
| `template_name` | TEXT | no | — | Snapshot at creation |
| `language` | TEXT | no | — | Snapshot |
| `variable_mapping` | JSONB | no | `'[]'::jsonb` | `[{kind: 'body', position, source: 'fixed'|'field', value|field} | {kind: 'button', button_index, value}]` (`W-D71`) |
| `audience` | JSONB | no | — | The filter as submitted |
| `audience_total` | INTEGER | no | `0` | Snapshot count |
| `suppressed_excluded` | INTEGER | no | `0` | |
| `frequency_capped_excluded` | INTEGER | no | `0` | Dropped by the marketing cap (default 48 hours) |
| `ignored_excluded` | INTEGER | no | `0` | Dropped because `unanswered_marketing_count >= 5` |
| `non_opt_in_included` | INTEGER | no | `0` | |
| `include_non_opt_in` | BOOLEAN | no | `FALSE` | Acknowledgement flag |
| `status` | TEXT | no | `'draft'` | `draft`, `scheduled`, `running`, `paused`, `completed`, `cancelled`, `failed` |
| `scheduled_at` | TIMESTAMP | yes | — | Set, changed or cleared by start / reschedule / unschedule |
| `paused_reason` | TEXT | yes | — | `usage_guard`, `quality_guard`, `operator`; required while `status = 'paused'` |
| `paused_at` | TIMESTAMP | yes | — | Set when paused; `usage_guard` auto-resumes only when this is before today's 00:00 IST (`W-D50`) |
| `started_at` | TIMESTAMP | yes | — | |
| `completed_at` | TIMESTAMP | yes | — | |
| `cancelled_at` | TIMESTAMP | yes | — | |
| `retry_count` | INTEGER | no | `0` | Max 1 |
| `created_at` | TIMESTAMP | no | `now()` | |
| `updated_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `chk_wa_campaigns_status` | `status IN ('draft','scheduled','running','paused','completed','cancelled','failed')` |
| `chk_wa_campaigns_retry` | `retry_count BETWEEN 0 AND 1` |
| `chk_wa_campaigns_paused_reason` | `paused_reason IS NULL OR paused_reason IN ('usage_guard','quality_guard','operator')` |
| `chk_wa_campaigns_paused` | `status <> 'paused' OR paused_reason IS NOT NULL` |
| `chk_wa_campaigns_non_opt_in` | `non_opt_in_included = 0 OR include_non_opt_in = TRUE` |
| `idx_wa_campaigns_due` | `(status, scheduled_at) WHERE status IN ('scheduled','running')` |
| `idx_wa_campaigns_usage_pause` | `(paused_at) WHERE status = 'paused' AND paused_reason = 'usage_guard'` |
| `idx_wa_campaigns_account_audience` | `(account_id, audience_id)` |

A due `scheduled` campaign remains `scheduled` while quality blocks sending or `sends_today` is at least 75% of the cap; `waiting_reason` is derived in the API, not stored (`W-D50`). A campaign ends `failed` only when it has at least one recipient and every terminal recipient is `failed`; otherwise it ends `completed` (`W-D62`).

## 6. `wa_campaign_recipients`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `campaign_id` | UUID | no | — | FK `wa_campaigns(id)` `CASCADE` |
| `contact_id` | UUID | yes | — | FK `wa_contacts(id)` `SET NULL` (the snapshot keeps `phone_e164`) |
| `phone_e164` | TEXT | no | — | Snapshot |
| `full_name` | TEXT | yes | — | Snapshot |
| `variables` | JSONB | no | `'[]'::jsonb` | Filled values at creation: `{ body: string[], button: [{ button_index, value }] }` (`W-D71`) |
| `status` | TEXT | no | `'queued'` | `queued`, `sent`, `delivered`, `read`, `failed`, `cancelled`, `frequency_capped` |
| `status_rank` | SMALLINT | no | `0` | `queued 0, failed 4, cancelled 5, frequency_capped 6, sent 1, delivered 2, read 3` — see the one-way rule |
| `replied` | BOOLEAN | no | `FALSE` | |
| `wamid` | TEXT | yes | — | Meta message id |
| `error_code` | TEXT | yes | — | Meta error code |
| `error_message` | TEXT | yes | — | |
| `attempts` | INTEGER | no | `0` | Automatic attempts; max 5 (`W-D49`) |
| `retry_count` | INTEGER | no | `0` | Operator retries via W15; max 1 |
| `claimed_at` | TIMESTAMP | yes | — | Set when a worker claims the row; a claim older than 10 minutes is failed with `WA_SEND_UNKNOWN` instead of resent (`W-D84`) |
| `next_attempt_at` | TIMESTAMP | no | `now()` | Earliest time a retry may run (`W-D49`) |
| `queued_at` | TIMESTAMP | no | `now()` | |
| `sent_at` | TIMESTAMP | yes | — | |
| `status_at` | TIMESTAMP | yes | — | |
| `created_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `uq_wa_recipients_campaign_phone` | `UNIQUE (campaign_id, phone_e164)` |
| `uq_wa_recipients_campaign_contact` | `UNIQUE (campaign_id, contact_id) WHERE contact_id IS NOT NULL` |
| `uq_wa_recipients_wamid` | `UNIQUE (wamid) WHERE wamid IS NOT NULL` |
| `chk_wa_recipients_status` | `status IN ('queued','sent','delivered','read','failed','cancelled','frequency_capped')` |
| `chk_wa_recipients_rank` | `status_rank = CASE status WHEN 'queued' THEN 0 WHEN 'sent' THEN 1 WHEN 'delivered' THEN 2 WHEN 'read' THEN 3 WHEN 'failed' THEN 4 WHEN 'cancelled' THEN 5 WHEN 'frequency_capped' THEN 6 END` |
| `chk_wa_recipients_retry` | `retry_count BETWEEN 0 AND 1` |
| `chk_wa_recipients_attempts` | `attempts BETWEEN 0 AND 5` |
| `chk_wa_recipients_failed` | `status <> 'failed' OR (error_code IS NOT NULL)` |
| `idx_wa_recipients_due` | `(campaign_id, status, next_attempt_at) WHERE status = 'queued'` |
| `idx_wa_recipients_claim` | `(campaign_id, claimed_at) WHERE status = 'queued'` |
| `idx_wa_recipients_status` | `(campaign_id, status_rank)` |

**One-way rule (enforced by the database):** every Meta status update is `UPDATE ... SET status=$s, status_rank=$r, status_at=$event_at WHERE id=$id AND status_rank < $r`, where `$event_at` is the Meta status timestamp with receipt time as fallback and future values clamped to receipt time (`W-D93`). A late `delivered` after `read` matches zero rows and does nothing.

The three sending-side outcomes rank above `read` so they always win over any Meta status. `failed` (4) is written by the sender for permanent errors and by `W-J1` when `attempts` reaches 5. `cancelled` (5) is written when a campaign is cancelled or, for `frequency_capped` (6), when the send-time cap check skips the row.

A retryable failure sets `next_attempt_at` to now plus 1, 2, 4, 8 or 16 minutes for attempts 1–5; after the fifth attempt the row is `failed` (`W-D49`). A claim (set `claimed_at`) older than 10 minutes is failed with `WA_SEND_UNKNOWN` (`attempts + 1`) instead of being resent, because Meta may already have accepted the message (`W-D84`); two workers cannot send the same claimed row (`W-D48`).

**The only way back down** is W15 `retry_failed`: for rows whose status is `failed` or `frequency_capped` and `retry_count < 1`, it sets `status='queued', status_rank=0`, increments `retry_count`, and resets `attempts=0`, `claimed_at=NULL`, `next_attempt_at=now()`, `error_code=NULL`, `error_message=NULL`, `wamid=NULL`, `sent_at=NULL` and `status_at=now()` (`W-D85`). This is a deliberate write that skips the one-way comparison; every other path uses it. The old `wa_messages` row keeps its own `wamid` and status history, and webhook status events only match recipients with `status_rank >= 1`.

## 7. `wa_conversations`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `contact_id` | UUID | no | — | FK `wa_contacts(id)` `RESTRICT` |
| `phone_e164` | TEXT | no | — | Copied here for sorting |
| `is_open` | BOOLEAN | no | `TRUE` | Operator-controlled; closing is manual |
| `unread_count` | INTEGER | no | `0` | |
| `last_inbound_at` | TIMESTAMP | yes | — | Window anchor |
| `last_message_at` | TIMESTAMP | yes | — | Any direction |
| `last_message_preview` | TEXT | yes | — | Max 160 chars |
| `first_campaign_id` | UUID | yes | — | FK `wa_campaigns(id)` `SET NULL` |
| `created_at` | TIMESTAMP | no | `now()` | |
| `updated_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `uq_wa_conversations_account_contact` | `UNIQUE (account_id, contact_id)` |
| `chk_wa_conversations_unread` | `unread_count >= 0` |
| `idx_wa_conversations_last` | `(last_message_at DESC NULLS LAST)` |
| `idx_wa_conversations_window` | `(last_inbound_at DESC NULLS LAST)` |

The customer-service window is derived, never stored as a flag: `window_expires_at = last_inbound_at + interval '<window_hours> hours'` (`window_hours` default 24, range 1–168). A null `last_inbound_at` means the window was never opened.

The inbox filter maps to these fields: `window_open` is `last_inbound_at > now() - interval '<window_hours> hours'`; `window_closed` is the opposite, including a null; `open` and `closed` use `is_open`.

## 8. `wa_messages`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `conversation_id` | UUID | no | — | FK `wa_conversations(id)` `CASCADE` |
| `direction` | TEXT | no | — | `inbound`, `outbound`, `note` |
| `kind` | TEXT | no | — | See `MESSAGES.md` §3 |
| `body` | TEXT | yes | — | Text or caption; notes use this column with a 1,000-char limit (`W-D64`) |
| `media_id` | TEXT | yes | — | Meta media id |
| `mime_type` | TEXT | yes | — | |
| `file_name` | TEXT | yes | — | |
| `storage_key` | TEXT | yes | — | Local object key; never a Meta URL |
| `download_status` | TEXT | yes | — | `pending`, `stored`, `failed`, `expired` |
| `download_attempts` | INTEGER | no | `0` | `W-J3` automatic attempts; the third failure marks the row `failed` |
| `download_error_code` | TEXT | yes | — | Internal media failure code, for example `MEDIA_TOO_LARGE` |
| `wamid` | TEXT | yes | — | Inbound and outbound message id |
| `status` | TEXT | yes | — | Outbound only: `sent`, `delivered`, `read`, `failed` |
| `error_code` | TEXT | yes | — | Meta failure code for an outbound `failed` row |
| `error_message` | TEXT | yes | — | Meta failure reason shown in the inbox |
| `campaign_id` | UUID | yes | — | FK `wa_campaigns(id)` `SET NULL` |
| `template_id` | UUID | yes | — | FK `wa_templates(id)` `SET NULL` |
| `buttons` | JSONB | no | `'[]'` | Resolved template-button snapshot captured at send time; `[]` for non-template rows and legacy rows without one |
| `sent_by` | TEXT | yes | — | Operator identity (`admin`) |
| `sent_at` | TIMESTAMP | no | `now()` | Meta timestamp for inbound and outbound; local time for notes; thread cursor |
| `created_at` | TIMESTAMP | no | `now()` | Row insert time |
| `updated_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `chk_wa_messages_direction` | `direction IN ('inbound','outbound','note')` |
| `chk_wa_messages_kind` | `kind IN ('text','image','document','audio','video','sticker','location','button_reply','list_reply','template','unsupported','note')` |
| `chk_wa_messages_download` | `download_status IS NULL OR download_status IN ('pending','stored','failed','expired')` |
| `chk_wa_messages_download_attempts` | `download_attempts >= 0` |
| `chk_wa_messages_status` | `status IS NULL OR status IN ('sent','delivered','read','failed')` |
| `chk_wa_messages_note` | `direction <> 'note' OR kind = 'note'` |
| `uq_wa_messages_wamid` | `UNIQUE (wamid) WHERE wamid IS NOT NULL` |
| `idx_wa_messages_thread` | `(conversation_id, sent_at DESC, id DESC)` |

`sent_at` holds the Meta timestamp for inbound and outbound rows and the local time for notes, and is what the thread cursor pages on, so a late webhook sorts into its true place. A new table, `wa_webhook_events`, gives the webhook its own dedupe key: `UNIQUE (event_key)` on a key built from the event type and payload ids, so a redelivery is rejected by the database rather than by the earlier lookup.

Inbound media files are kept for 30 days (`W-D61`). After that `W-J4` deletes the stored object, sets `storage_key = NULL` and `download_status = 'expired'`, and leaves the message row and its text metadata in place.

## 9. Relationships

```text
wa_accounts 1 - N wa_contacts              (account_id, RESTRICT)
wa_accounts 1 - N every other wa_ table    (account_id, RESTRICT)
wa_audiences 1 - N wa_contacts             (audience_id, RESTRICT; nullable for unassigned)
wa_audiences 1 - N wa_imports              (audience_id, RESTRICT)
wa_audiences 1 - N wa_templates            (audience_id, RESTRICT; nullable for unassigned)
wa_audiences 1 - N wa_campaigns            (audience_id, RESTRICT)
wa_contacts 1 - N wa_campaign_recipients   (contact_id, SET NULL)
wa_contacts 1 - 1 wa_conversations         (contact_id, RESTRICT)
wa_templates 1 - N wa_campaigns            (template_id, RESTRICT)
wa_campaigns 1 - N wa_campaign_recipients  (campaign_id, CASCADE)
wa_campaigns 1 - N wa_messages             (campaign_id, SET NULL)
wa_templates 1 - N wa_messages             (template_id, SET NULL)
wa_conversations 1 - N wa_messages         (conversation_id, CASCADE)
wa_conversations 1 - N wa_messages(notes)  (direction = 'note')
wa_conversations 1 - N wa_outbound_queue   (conversation_id, CASCADE)
wa_contacts 1 - N wa_outbound_queue        (contact_id, RESTRICT)
wa_templates 1 - N wa_outbound_queue       (template_id, SET NULL)
wa_templates 1 - N wa_settings             (optout_template_id / optin_template_id, SET NULL)
```

No FK connects any `wa_` table to `users`, `teachers`, `schools`, `requirements` or `notification_logs`.

## 10. Rules the database enforces

1. A phone number exists once per account in `wa_contacts`.
2. A contact appears once per campaign.
3. A `wamid` is unique across recipients and across messages.
4. A recipient status only goes up, so a late receipt never overwrites a newer one. `failed`, `cancelled` and `frequency_capped` rank above `read`; only W15 `retry_failed` moves a row back to `queued`, and only once.
5. Only one import may be `running` at a time per account; a stale lock expires after 10 minutes.
6. At most one template may be `pending` and at most one may be `approved` per account + name + language; both may coexist while a new version awaits Meta review.
7. A campaign that includes non-opted-in contacts must carry the acknowledgement.
8. A suppressed contact always has a reason.
9. An approved template is never changed in place. Editing a draft uses `PUT` while `status = 'draft'`; changing approved content creates a new `version`, and submitting it leaves the previous approved row `approved` while the new row is `pending`. On Meta approval the new row becomes `approved` and the previous approved row becomes `disabled`; on rejection of a pending row with no approved row, the latest lower-version `disabled` row is restored. Any edited content needs fresh Meta approval (`W-D51`).
10. A row with `is_send_blocked = TRUE` must carry a `blocked_reason`.
11. `sends_today` is derived, not stored: count `wa_messages` for that account with `direction = 'outbound'` and `sent_at` on or after 00:00 in the account's timezone. `daily_cap` is the warm-up cap or the health tier. All outbound kinds count (`W-D44`).
12. A claimed outbound-queue row older than 10 minutes may be claimed again; a stale claimed campaign recipient is failed as `WA_SEND_UNKNOWN` instead (`W-D84`). A retry is scheduled at `next_attempt_at` with 1/2/4/8/16-minute delays (`W-D48`, `W-D49`).
13. Contact names, tags, notes, template names, campaign names, inbox text and CSV size respect the limits in `W-D64`. The database enforces the name, note and campaign-name limits; the API enforces the rest.
14. Every account has exactly one default audience and at least one active audience (service-enforced). Audience names are unique case-insensitively per account. Imports and campaigns must belong to an audience; contacts and templates may be unassigned. Contacts, imports, templates and campaigns can reference only an audience in the same account (validated by the API). A contact's phone stays unique across the whole account, and template names/versions stay unique across the whole account, not per audience (`W-D100`).

## 11. `wa_number_health`

The number-level state the quality guard needs (`W-D18`). One row per check that changed a value, so history is kept; the latest row is the current state.

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `phone_number_id` | TEXT | no | — | Meta sender id |
| `quality_rating` | TEXT | yes | — | `GREEN`, `YELLOW`, `RED` |
| `messaging_limit_tier` | TEXT | yes | — | Meta tier name, as returned |
| `throughput` | INTEGER | yes | — | Messages per second Meta allows |
| `is_send_blocked` | BOOLEAN | no | `FALSE` | Set when the rating is anything other than `GREEN` |
| `blocked_reason` | TEXT | yes | — | Operator-visible reason |
| `checked_at` | TIMESTAMP | no | `now()` | |
| `created_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `chk_wa_number_health_quality` | `quality_rating IS NULL OR quality_rating IN ('GREEN','YELLOW','RED')` |
| `chk_wa_number_health_blocked` | `is_send_blocked = FALSE OR blocked_reason IS NOT NULL` |
| `idx_wa_number_health_latest` | `(phone_number_id, checked_at DESC)` |

Health rows older than 30 days are deleted by `W-J4` (`W-D61`). Health data is stale when the latest `checked_at` is older than 15 minutes (`W-D63`); this is derived in the API, not stored.

## 12. `wa_webhook_events`

Gives the webhook its own dedupe key, so two concurrent redeliveries cannot both be accepted (`TECHNOLOGY.md` §2.1).

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `event_key` | TEXT | no | — | Event type plus payload ids, e.g. `messages:status:wamid:status` |
| `event_type` | TEXT | no | — | `message`, `status` |
| `received_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `uq_wa_webhook_events_key` | `UNIQUE (event_key)` |
| `chk_wa_webhook_events_type` | `event_type IN ('message','status')` |

Rows older than 7 days are deleted by `W-J4`.

## 13. `wa_outbound_queue`

Standalone system sends that are not campaign recipients (`W-D38`). The webhook writes a queued row; `W-J7` sends it and stores the resulting `wa_messages` row.

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT` |
| `conversation_id` | UUID | no | — | FK `wa_conversations(id)` `CASCADE` |
| `contact_id` | UUID | no | — | FK `wa_contacts(id)` `RESTRICT` |
| `template_id` | UUID | yes | — | FK `wa_templates(id)` `SET NULL` |
| `variables` | JSONB | no | `'[]'::jsonb` | Filled `{{n}}` values |
| `status` | TEXT | no | `'queued'` | `queued`, `sent`, `failed`, `cancelled` |
| `attempts` | INTEGER | no | `0` | Retry attempts; max 5 (`W-D49`) |
| `claimed_at` | TIMESTAMP | yes | — | Worker claim; 10-minute stale lock (`W-D48`) |
| `next_attempt_at` | TIMESTAMP | no | `now()` | Earliest retry time (`W-D49`) |
| `error_code` | TEXT | yes | — | |
| `error_message` | TEXT | yes | — | |
| `wamid` | TEXT | yes | — | Meta message id after a successful send |
| `queued_at` | TIMESTAMP | no | `now()` | |
| `sent_at` | TIMESTAMP | yes | — | |
| `created_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `chk_wa_outbound_queue_status` | `status IN ('queued','sent','failed','cancelled')` |
| `chk_wa_outbound_queue_attempts` | `attempts BETWEEN 0 AND 5` |
| `uq_wa_outbound_queue_wamid` | `UNIQUE (wamid) WHERE wamid IS NOT NULL` |
| `idx_wa_outbound_queue_due` | `(status, next_attempt_at) WHERE status = 'queued'` |
| `idx_wa_outbound_queue_claim` | `(claimed_at) WHERE status = 'queued'` |

The queue is only used for acknowledgements in v1. Manual inbox sends remain synchronous on `W19`. A terminal queue row is deleted 7 days after `sent_at` or its last update (`W-D61`). Retryable failures use the same 1/2/4/8/16-minute schedule; a claim older than 10 minutes is eligible again.

## 14. `wa_settings`

One row per account holds module configuration (`W-D39`, `W-D99`). A column that is `NULL` or an empty string falls back to the matching env var, then the documented default. Settings and credentials are resolved for the account selected in the API request or by the account's webhook key.

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK |
| `account_id` | UUID | no | default account | FK `wa_accounts(id)` `RESTRICT`; unique, one settings row per account |
| `singleton` | BOOLEAN | no | `TRUE` | Retained for historical compatibility; uniqueness is now per `account_id` |
| `promotional_words` | TEXT[] | no | `'{}'` | Warning list (`W-D24`) |
| `short_link_domains` | TEXT[] | no | `'{}'` | Warning list (`W-D24`) |
| `optout_words` | TEXT[] | no | `'{stop,unsubscribe}'` | Exact-message opt-out words, lower-case (`W-D59`) |
| `optin_words` | TEXT[] | no | `'{start}'` | Exact-message opt-in words, lower-case (`W-D59`) |
| `optout_template_id` | UUID | yes | — | FK `wa_templates(id)` `SET NULL`; approved UTILITY |
| `optin_template_id` | UUID | yes | — | FK `wa_templates(id)` `SET NULL`; approved UTILITY |
| `send_rate_per_second` | INTEGER | yes | — | Overrides `WA_SEND_RATE_PER_SECOND` |
| `send_burst` | INTEGER | yes | — | Overrides `WA_SEND_BURST` |
| `drip_interval_ms` | INTEGER | yes | — | Overrides `WA_DRIP_INTERVAL_MS`; one campaign recipient per tick |
| `window_hours` | INTEGER | yes | — | Overrides `WA_WINDOW_HOURS` |
| `same_number_min_gap_seconds` | INTEGER | yes | — | Overrides `WA_SAME_NUMBER_MIN_GAP_SECONDS` |
| `marketing_cap_hours` | INTEGER | yes | — | Overrides `WA_MARKETING_CAP_HOURS` |
| `warmup_day1_cap` | INTEGER | yes | — | Overrides `WA_WARMUP_DAY1_CAP` |
| `warmup_day2_cap` | INTEGER | yes | — | Overrides `WA_WARMUP_DAY2_CAP` |
| `warmup_mid_cap` | INTEGER | yes | — | Overrides `WA_WARMUP_MID_CAP` |
| `warmup_started_at` | TIMESTAMP | yes | — | Overrides `WA_NUMBER_FIRST_USED_AT` |
| `whatsapp_phone_number_id` | TEXT | yes | — | Overrides env |
| `whatsapp_waba_id` | TEXT | yes | — | Overrides env |
| `whatsapp_access_token` | TEXT | yes | — | Overrides env; never returned in full |
| `whatsapp_app_secret` | TEXT | yes | — | Overrides env; never returned in full |
| `whatsapp_verify_token` | TEXT | yes | — | Overrides env; never returned in full |
| `meta_graph_version` | TEXT | yes | — | Overrides `META_GRAPH_VERSION` |
| `updated_by` | TEXT | yes | — | Admin identity |
| `updated_at` | TIMESTAMP | no | `now()` | |
| `created_at` | TIMESTAMP | no | `now()` | |

| Constraint | Definition |
| --- | --- |
| `uq_wa_settings_account` | `UNIQUE (account_id)` |
| `chk_wa_settings_rates` | `(send_rate_per_second IS NULL OR send_rate_per_second BETWEEN 1 AND 80) AND (send_burst IS NULL OR send_burst BETWEEN 1 AND 80)` |
| `chk_wa_settings_drip` | `drip_interval_ms IS NULL OR drip_interval_ms BETWEEN 1000 AND 30000` |
| `chk_wa_settings_caps` | `(marketing_cap_hours IS NULL OR marketing_cap_hours BETWEEN 1 AND 168) AND (window_hours IS NULL OR window_hours BETWEEN 1 AND 168)` |

Credentials are encrypted at rest with AES-256-GCM (`enc:v1:` format, `W-D99`); legacy plaintext rows remain readable and are encrypted at startup or on the next save. `W29` returns `configured` flags and masked suffixes only; `W30` accepts replacements.

## 15. Migration plan

| Migration | Contents |
| --- | --- |
| `20261210_wa_broadcast` | Creates `wa_contacts`, `wa_imports`, `wa_templates`, `wa_campaigns`, `wa_campaign_recipients`, `wa_conversations`, `wa_messages`, `wa_number_health`, `wa_webhook_events`, `wa_outbound_queue`, `wa_settings`, with all constraints and indexes above. No data migration. |
| `20261210_wa_broadcast` (same file, optional `pg_trgm`) | `CREATE EXTENSION IF NOT EXISTS pg_trgm;` and the trigram index, only when the operator has the privilege. Otherwise the fallback plain index ships. |
| `20261212_wa_import_tags` | Adds `wa_imports.tags TEXT[] NOT NULL DEFAULT '{}'` for `W-D65`. No data migration. |
| `20261212100000_wa_tags` | Creates `wa_tags` with its primary key and tag check for `W-D67`. No data migration. |
| `20261212110000_wa_contacts_archive` | Adds `wa_contacts.archived_at` and `idx_wa_contacts_archived` for `W-D67`. No data migration. |
| `20261213120000_wa_media_download_attempts` | Adds `wa_messages.download_attempts`, `download_error_code` and `chk_wa_messages_download_attempts` for `W-J3`. No data migration. |
| `20261213130000_wa_message_errors` | Adds `wa_messages.error_code` and `error_message` so the inbox can show why an outbound send failed. No data migration. |
| `20261213140000_wa_tag_metadata` | Adds `wa_tags.color` and `description` with `wa_tags_color_check` and `wa_tags_description_check` for tag metadata. No data migration. |
| `20261220120000_wa_message_buttons` | Adds `wa_messages.buttons JSONB NOT NULL DEFAULT '[]'` for the resolved template-button snapshot. No data migration. |
| `20261220140000_wa_accounts` | Creates `wa_accounts`, seeds the default `RBMTutorHire` account, adds `account_id` to all twelve business tables, backfills existing rows to the default account, scopes unique/lock constraints per account, and adds account indexes/FKs (`W-D99`). |

Rules:

- One migration, forward only; no change to any main-set table.
- `prisma migrate dev` locally, `prisma migrate deploy` in each environment.
- No down migration. To roll back, restore from backup.

## 16. Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.0 | 2026-12-10 | Initial seven-table design. |
| v1.1 | 2026-12-10 | Added `wa_number_health` and contact send-guard columns for the frequency cap, engagement pruning and warm-up. |
| v1.2 | 2026-12-11 | Anti-ban and throughput pass: recipient status ranks and `retry_count`, campaign `paused_reason`, and contact guard indexes. |
| v1.3 | 2026-12-11 | Bug audit: template versioning and the unique live index, single-import lock timeout, and the webhook event-type constraint. |
| v1.4 | 2026-12-11 | Gap-closing pass: added `wa_messages.sent_at`, removed the `submitted` template status, changed the live template rule to `pending`/`approved`, added `wa_outbound_queue` and `wa_settings`, and expanded the migration to eleven tables. |
| v1.6 | 2026-12-12 | Added wa_imports.tags and the 20261212_wa_import_tags migration for import tags (W-D65). |
| v1.7 | 2026-12-12 | No schema change. W32 rewrites or removes tags in the existing `wa_contacts.tags` array; `wa_imports.tags` stays historical (`W-D66`). |
| v1.8 | 2026-12-12 | Added the `wa_tags` registry and `wa_contacts.archived_at` plus its index; twelve tables (`W-D67`). |
| v1.9 | 2026-12-13 | Documented `W-D71` JSONB shapes: body/button entries in `wa_campaigns.variable_mapping` and body/button snapshots in `wa_campaign_recipients.variables`. No DDL change. |
| v1.10 | 2026-12-13 | Added `wa_messages.download_attempts` and `download_error_code` for `W-J3` automatic media retries. |
| v1.11 | 2026-12-13 | Added `wa_messages.error_code` and `error_message` so failed outbound messages surface Meta's reason in the inbox. |
| v1.12 | 2026-12-13 | Added `wa_tags.color` and `wa_tags.description` with their checks for tag metadata and W31/W32/W33. |
| v1.13 | 2026-12-16 | Campaign recipients: a claim older than 10 minutes is failed with `WA_SEND_UNKNOWN` instead of being resent (`W-D84`). |
| v1.14 | 2026-12-16 | `retry_failed` also clears `wamid` and `sent_at` and resets `status_at`; status webhooks only match recipients with `status_rank >= 1` (`W-D85`). |
| v1.15 | 2026-12-16 | Marketing exposure (`last_marketing_sent_at`, `unanswered_marketing_count`) is recorded on first `delivered`/`read`, not on send acceptance (`W-D86`). |
| v1.5 | 2026-12-11 | Final pre-implementation pass: `claimed_at` and `next_attempt_at`, campaign `paused_at`, partial-import counts with `updated` removed, template name/status notes, 30-day health/media retention, 15-minute health staleness, 7-day queue purge, opt-out/opt-in word lists, `drip_batch_size` removed, window/cap ranges 1–168, and input limits. |
| v1.16 | 2026-12-20 | Added `wa_messages.buttons` for the resolved template-button snapshot stored at send time. |
| v1.17 | 2026-12-20 | Split the template live unique index into separate `pending` and `approved` partial indexes so an approved version and a pending new version can coexist (`W-D51`). |
| v1.18 | 2026-12-20 | Added `wa_accounts` (13 tables) and `account_id` scoping on all business tables, per-account constraints/indexes, one settings row per account, encrypted credentials, and migration `20261220140000_wa_accounts` (`W-D99`). |
| v1.19 | 2026-12-21 | Added `wa_audiences` (14 tables) and `audience_id` ownership on contacts (nullable), imports, templates (nullable) and campaigns, with indexes, FKs and `20261221120000_wa_audiences` backfill into each account's default `General` audience (`W-D100`). |

