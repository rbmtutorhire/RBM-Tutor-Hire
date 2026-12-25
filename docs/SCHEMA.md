# RBMTutorHire — Database Schema

| Item | Details |
| --- | --- |
| Product | RBMTutorHire — managed teacher-hiring marketplace, Delhi NCR |
| Doc set | `docs/` v1.1 |
| Derived from | `apps/api/prisma/migrations/0001_baseline/migration.sql` v9 (27 baseline tables), `apps/api/prisma/seed.sql` v8 (15 template keys / 40 baseline rows), `docs/TECHNOLOGY.md` v1.6, `docs/API.md` v1.14, `docs/PIPELINE.md` v1.5, and the custom-auth/signup/onboarding/exact-pair/school-verification/admin-master/notification-management/email-delivery/pipeline-gap/requirement-master-options/experience-level-ranges/admin-rbac-audit migrations. |
| Status | Final v1.14 (dynamic admin RBAC, Team & Access roles and admin audit log 2026-12-26; notification read state 2026-12-25; experience month bands 2026-12-25; admin-managed requirement options 2026-12-25; strict single-request rule 2026-12-24; pipeline notes, resync history and notifications 2026-12-23) - reference for the v9 baseline schema and the approved migrations. The SQL baseline wins on current shape; Prisma Migrate owns go-forward schema per `docs/TECHNOLOGY.md` v1.6. |
| Owner | [owner — fill at sign-off] |
| Reviewers | [team — fill at sign-off] |
| Last change | 2026-12-26 - dynamic admin RBAC: `20261226100000_admin_rbac_audit` adds `admin_roles`, `admin_role_permissions` and `admin_audit_logs`, admin columns on `users` (`full_name`, `admin_role_id`, `member_status`, `must_change_password`, `access_version`, `revoked_at`), indexes, FKs, seeded Owner/Admin roles and backfill of existing admins to Admin; target is 46 tables and S-29 is resolved for admin actions. Prior: 2026-12-25 - notification history read state: `20261225130000_notification_history_read_state` adds nullable `notification_logs.read_at` for own in-app read/unread state (10.1/10.1a/10.1b); no new table, template or index. Target remains 43 tables. Prior: 2026-12-25 - experience month bands: `20261225120000_experience_level_ranges` adds nullable unique `experience_levels.min_months` (CHECK >= 0), deactivates legacy unconfigured rows and seeds six active yearly bands; teachers remain filtered by stored `teachers.experience_months`. Target remains 43 tables. Prior: 2026-12-25 - admin-managed requirement options: added `hiring_types` and `experience_levels` reference tables, seed defaults, canonicalisation of existing requirement snapshots and backfill of `2 years` to `2–5 years`; 43-table target. Prior: 2026-12-24 - strict single-request rule: `requirement_teachers` rows are never reused; 8.1 any-status duplicate returns `ALREADY_REQUESTED` and replacement uses a different teacher. Prior: 2026-12-23 - pipeline gap target: 41 marketplace tables adding `pipeline_status_history`; nullable `requirement_teachers.interview_notes` and `interview_feedback`; `teacher_selected` and `admin_interview_no_show` template rows (25 keys / 56 rows) and their per-role channel settings. The separate WhatsApp broadcast module tables in `docs/whatsapp/` are outside this marketplace count. |
| Previous change | 2026-12-23 - email delivery settings: 40 tables with singleton `email_delivery_settings` (global Resend/SES provider, sender and encrypted credentials); 2026-12-22 - notification management: 39 tables, role-level channel settings, then `notification_channel_settings.template_key` and per-type settings (S-08/S-10 closed); 2026-12-22 - `20261222120000_school_interview_response_template` adds `school_interview_response` email + in_app (23 keys / 52 rows); 2026-12-06 - admin master data (38 tables), school onboarding and verification (35 tables, 22/50 target) |

**One line:** PostgreSQL on AWS RDS, 27 baseline tables plus `auth_sessions`, `auth_tokens` and `auth_rate_events`, plus `legal_documents`, `user_consents` and `onboarding_events`, plus `teacher_class_subjects`, `school_documents`, `school_verification_history`, `boards`, `school_types`, `hiring_types`, `experience_levels`, `notification_channel_settings`, `email_delivery_settings`, `pipeline_status_history`, `admin_roles`, `admin_role_permissions` and `admin_audit_logs` for a 46-table marketplace target, UUID primary keys, `TEXT` + `CHECK` instead of PostgreSQL enums, one `experience_levels.min_months` unique band-start column, one `schools.updated_at` trigger, no RLS policies, and one teacher-paid commission per placement.

## 0. How to read this document

### 0.1 Authority and precedence

1. `apps/api/prisma/migrations/0001_baseline/migration.sql` v9 is the schema baseline and is applied as the initial Prisma migration (`0001_baseline`). The original v9 SQL is archived at `docs/archive/FINAL_DATABASE_CORRECTED_v2.sql` for historical reference; do not edit it. Prisma Migrate owns the go-forward schema per `docs/TECHNOLOGY.md` v1.6. This document explains the baseline; it does not replace it.
2. If this document and the baseline SQL disagree, the SQL wins until this document is corrected.
3. If a SQL comment and the SQL DDL disagree, the DDL wins. Several v9 comments overclaim what the database enforces; those are listed in §0.5 and §18.
4. `apps/api/prisma/seed.sql` v8 is the truth for reference data. It is not a fixture set and it is not idempotent.
5. Behaviour docs own behaviour: `API.md` owns routes and guards, `PIPELINE.md` owns transitions, `PERMISSIONS.md` owns projections, `JOBS.md` owns schedules, `MESSAGES.md` owns notification copy. This file owns shape only.
6. No application code may invent a table, column, enum value, status or index. A new schema object requires a new numbered migration and a `DECISIONS.md` entry first.
7. Q-IDs are not assigned. `docs/DECISIONS.md` records the A, D, O and ADR IDs; this file cites SQL sections and constraint names.

### 0.2 What this document is not

- Not an ORM model. The approved implementation uses Prisma Client; the Prisma schema and migrations are implementation artifacts. This file remains the human-readable reference for the v9 baseline.
- Not a migration runner. v9 is the initial `0001_baseline` migration; later changes go through Prisma Migrate and committed SQL migrations.
- Not an RLS policy document. v9 has no RLS policies; the approved server-only Prisma role uses `BYPASSRLS` or explicit permissive policies and is never exposed to the browser.
- Not a seed catalog. Seed content is summarised in §15; the SQL is the list.
- Not a state-machine specification. It lists allowed values; transition legality is service/API-enforced.
- Not a tax-invoice design. GST/TDS treatment is open (D2); the current invoice table is a billing record, not a GST-compliant tax invoice.
- Not a guarantee that every documented business rule is database-enforced. §11 lists what the database enforces; §18 lists what it does not.

### 0.3 Conventions

| Topic | Convention |
| --- | --- |
| Database | PostgreSQL 17 on AWS RDS, `public` schema. |
| Primary keys | `UUID PRIMARY KEY DEFAULT gen_random_uuid()` unless a table uses a composite key or an integer singleton key. |
| UUID function | `gen_random_uuid()` is built into PostgreSQL 13+. v9 does not run `CREATE EXTENSION`. On an older self-hosted PostgreSQL, enable `pgcrypto` first. |
| Enums | `TEXT` + `CHECK (col IN (...))`. There are no PostgreSQL `ENUM` types. Adding a value is a migration that replaces the CHECK, not `ALTER TYPE`. |
| Timestamps | `TIMESTAMP` without time zone. Store UTC by convention; render IST at the edge. The database does not enforce a timezone. |
| Calendar values | `DATE` for `issued_at`, `due_date`, `joined_on`, `interview_date`, `first_salary_date`, `payment_date`, `date_of_birth`. `TIME` for `interview_time`. |
| Money | `NUMERIC`, no precision/scale declared. INR is implicit; there is no currency column. |
| Rounding | The documented commission formula uses `ROUND(total_salary * commission_rate / 100)`, which rounds to whole rupees because no scale is supplied. Confirm this is intended before the first invoice. |
| Identifiers | UUIDs internally. Human-facing identifiers are `teacher_code`, `school_code`, `short_code` and `invoice_number`. |
| Nullability | A `DEFAULT` does not imply `NOT NULL`. Many status columns are nullable in v9; see S-01 in §18. |
| Naming | `snake_case`, plural table names. `"key"` is quoted in the notification tables. |
| Deletes | No hard-delete endpoints. Teachers are soft-deleted; schools are blocked; requirements are closed; master data is deactivated. Cascades exist for teacher profile children, class-subjects and a school's requirements; pipeline and message rows do not cascade. |
| Triggers | One trigger: `schools_set_updated_at` maintains `schools.updated_at` on update. `strike_count`, `source_count`, `commission_eligible` inputs and invoice numbers are still set by the service layer or generated columns. |
| RLS | None in v9. The API server is the only database client; the approved Prisma role is server-only. See §17. |
| Foreign keys | `NO ACTION` unless an `ON DELETE` action is stated. |
| Schema objects | v9 baseline: 27 tables, 0 views, 0 triggers, 0 functions, 0 sequences, 0 PostgreSQL enums, 0 RLS policies. Current schema after all documented migrations, including `20261225100000_requirement_master_options` (and excluding the separate WhatsApp module tables): 43 marketplace tables and 1 trigger. |

### 0.4 Baseline table inventory (27)

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 1 | `users` | Identity | `auth` | Baseline cross-role account row; target drops `auth_user_id` and stores local credentials. |
| 2 | `states` | Master data | `master-data` | State master. |
| 3 | `districts` | Master data | `master-data` | District master; the only matching geography. |
| 4 | `subjects` | Master data | `master-data` | Subject master. |
| 5 | `classes` | Master data | `master-data` | Teaching-level master. |
| 6 | `class_subjects` | Master data | `master-data` | Which subjects are valid for which classes. |
| 7 | `qualifications` | Master data | `master-data` | Qualification master. |
| 8 | `teachers` | Teacher | `profile` | Teacher profile, approval, trust and soft-delete state. |
| 9 | `teacher_districts` | Teacher | `profile` | 1-10 districts a teacher will work in. |
| 10 | `teacher_subjects` | Teacher | `profile` | Subjects a teacher teaches. |
| 11 | `teacher_classes` | Teacher | `profile` | Classes a teacher teaches; derived from `teacher_class_subjects`. |
| 11a | `teacher_class_subjects` | Teacher | `profile` | Exact class/subject pairs a teacher teaches. |
| 12 | `teacher_qualifications` | Teacher | `profile` | Teacher qualification rows. |
| 13 | `teacher_documents` | Teacher | `documents` | Private document metadata and verification state. |
| 14 | `teacher_verification_history` | Teacher | `teacher-admin` | Admin approval/rejection evidence. |
| 15 | `teacher_strikes` | Teacher | `teacher-admin` | The one 3-strike system. |
| 16 | `schools` | School | `profile` | School profile, verification and block state. |
| 17 | `requirements` | Demand | `requirements` | The central object: one subject, one class, one district, N seats. |
| 18 | `requirement_teachers` | Pipeline | `sourcing` + `pipeline` | One pipeline row per requirement and teacher. |
| 19 | `messages` | Pipeline | `messaging` | Per-candidate or requirement-level thread messages. |
| 20 | `otp_logs` | OTP | `otp` | WhatsApp OTP attempts only. |
| 21 | `notification_templates` | Notifications | `notifications` | Template registry and Meta approval state. |
| 22 | `notification_logs` | Notifications | `notifications` | Transactional outbox and delivery audit. |
| 23 | `commissions` | Money | `commissions` | One teacher-paid commission per placement. |
| 24 | `invoices` | Money | `invoices` | The payment record of truth and the single due date. |
| 25 | `invoice_number_counters` | Money | `invoices` | Per-year invoice sequence. |
| 26 | `teacher_agreement_acceptances` | Terms | `agreements` | Immutable evidence of the exact commission terms a teacher accepted. |
| 27 | `platform_settings` | Terms | `agreements` | Singleton row holding the currently published terms version. |

### 0.4.1 Target inventory after `0002_custom_auth` (29)

The 27 baseline tables remain. `0002_custom_auth` adds two tables and changes `users`; no other table is dropped.

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 28 | `auth_sessions` | Identity | `auth` | Refresh-session families; SHA-256 token hashes, rotation, revocation and expiry. |
| 29 | `auth_tokens` | Identity | `auth` | Single-use email verification, password reset and admin invite tokens. |

`users` changes in the same migration:

- Remove `auth_user_id`, `idx_users_auth_user_id` and `chk_role_requires_auth`.
- Add `password_hash TEXT`, `email_verified_at TIMESTAMPTZ`, `password_changed_at TIMESTAMPTZ`, `failed_login_attempts INTEGER NOT NULL DEFAULT 0`, `locked_until TIMESTAMPTZ`, `last_login_at TIMESTAMPTZ`.
- Replace the case-sensitive `email` unique constraint with `uq_users_email_lower UNIQUE (lower(email))`.
- Keep one row per login email; email is normalised to lower case by the service before insert/update.

### 0.4.2 Target inventory after `0004_signup_consents` (31)

The 29 tables above remain. `0004_signup_consents` adds two tables; no other table is dropped.

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 30 | `legal_documents` | Legal | `auth` | Immutable terms/privacy versions, URLs, effective dates and content hashes. |
| 31 | `user_consents` | Legal | `auth` | Per-user acceptance evidence for each legal document version. |

### 0.4.3 Target inventory after `0008_onboarding_improvements` (32)

The 31 tables above remain. `0008_onboarding_improvements` adds one table and changes `users`, `teacher_documents` and indexes; no other table is dropped.

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 32 | `onboarding_events` | Analytics | `onboarding` | PII-free funnel events for teacher onboarding. |

The same migration adds:

- `users.pending_mobile` and `users.pending_mobile_requested_at` for verified number changes.
- `teacher_documents.original_filename`, `mime_type`, `size_bytes`, `checksum_sha256` and `is_current`.
- A partial unique index on `teacher_documents(teacher_id, document_type) WHERE is_current = true`.
- Admin queue and onboarding-event indexes.
- `teacher_approved` and `teacher_rejected` email + in_app template rows.

### 0.4.4 Target inventory after `20261206041607_teacher_class_subjects` (33)

The 32 tables above remain. The pair migration adds one table and relation fields; no other table is dropped. Its generated SQL also dropped `idx_teacher_review_queue`; `20261206041848_restore_review_queue_index` restores the partial index, and the final schema keeps it.

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 33 | `teacher_class_subjects` | Teacher | `profile` | Exact class/subject pairs a teacher can teach; source of truth for teacher capability. |

The table has a composite primary key `(teacher_id, class_id, subject_id)` and a composite FK to `class_subjects(class_id, subject_id)`, so a disallowed pair cannot be stored.

### 0.4.5 Target inventory after school onboarding and verification (35)

The 33 tables above remain. The school-verification migration adds two tables, `schools` verification columns, `requirements.status` `draft` and contact-verification state; no table is dropped.

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 34 | `school_documents` | School | `school` | Optional private verification evidence for a school. |
| 35 | `school_verification_history` | School | `admin` | Append-only school verification decisions with actor and reason. |

The same migration adds:

- `schools.submitted_at`, `schools.verification_required`, `schools.rejection_reason` and `schools.onboarding_version`.
- `schools.contact_phone_verified_at`, `schools.contact_email_verified_at` and contact-email token hash/expiry/sent-at fields.
- The `draft` value on `requirements.status` and an index supporting owner draft reads.
- `admin_school_submitted` and `school_contact_verify` template rows for 22 keys / 50 rows.

Existing school rows are backfilled `onboarding_version = 1` and are not forced through the new gate.

### 0.4.6 Target inventory after admin master data (38)

The 35 tables above remain. `0007_auth_rate_events` adds `auth_rate_events`, which earlier inventories omitted, and `20261206080000_admin_master_data` adds two reference tables. `20261206081000_drop_school_type_check` drops the old `schools.school_type` CHECK; no table is dropped.

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 36 | `auth_rate_events` | Auth | `auth` | Postgres-backed login/OTP rate-limit events. |
| 37 | `boards` | Reference | `master` | Admin-managed school boards; active/display order; `schools.board_id` FK. |
| 38 | `school_types` | Reference | `master` | Admin-managed school types; active/display order; `schools.school_type_id` FK. |

The admin-master migration also adds:

- `is_active` and `display_order` to `states`, `districts`, `classes`, `subjects` and `qualifications`.
- `schools.board_id` and `schools.school_type_id` with `NO ACTION` FKs. The legacy `schools.board` and `schools.school_type` text columns remain as denormalised display caches.
- Seed rows for school types and boards, and a backfill from the legacy text values.
- `idx_schools_board_id` and `idx_schools_school_type_id`.
- `20261206070000_school_updated_at_trigger` adds the `schools_set_updated_at` trigger and function.

### 0.4.7 Template migration after admin master data (no table change)

`20261222120000_school_interview_response_template` inserts two `notification_templates` rows for `school_interview_response` (`email` and `in_app`, both `not_required`) for the school user audience. It adds no table, column, constraint or trigger. The target after this template migration is 23 notification keys / 52 rows (later raised to 25/56 by `20261223100000_pipeline_notes_history_notifications`).

### 0.4.8 Target inventory after notification management (39)

The 38 tables above remain. The approved notification-management migration adds one table, `notification_channel_settings`, and alters `notification_logs` for the worker lease and delivery-log/read indexes; no table is dropped. It does not add or change template rows.

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 39 | `notification_channel_settings` | Notifications | `notifications` | Admin-managed role-level enable switches for `email`, `in_app` and `whatsapp`. |

The migration also adds:

- Nine seed rows: `admin`, `teacher` and `school` x `email`, `in_app`, `whatsapp`, all `is_enabled = true`.
- `notification_logs.locked_until`, the claimable pending-row index, the `provider_ref` index, the `(user_id, created_at DESC)` history index and the `created_at DESC` admin-list index.
- No automatic cross-channel fallback row, no new notification status and no new template.

### 0.4.9 Target after email delivery settings (40)

`20261223090000_email_delivery_settings` adds one singleton table, `email_delivery_settings` (id = 1), holding the active provider (`resend` or `ses`), sender address, encrypted credential columns and `updated_by`/timestamps. It adds no seed row, template, index or trigger and changes no existing table. The target after this migration is 40 tables (later raised to 41 by `20261223100000_pipeline_notes_history_notifications`).

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 40 | `email_delivery_settings` | Notifications | `notifications` | Admin-managed global transactional email provider, sender and encrypted credentials. |

### 0.4.10 Target after pipeline gaps (41)

`20261223100000_pipeline_notes_history_notifications` adds two nullable columns to `requirement_teachers` (`interview_notes` and `interview_feedback`), creates `pipeline_status_history`, inserts four `notification_templates` rows (two keys x email/in_app) and seeds six per-type `notification_channel_settings` rows. It adds no other table, drops nothing and changes no trigger. The marketplace target after this migration is 41 tables (raised to 43 by `20261225100000_requirement_master_options`).

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 41 | `pipeline_status_history` | Pipeline | `pipeline` | Admin status-resync history (old/new status, actor, timestamp) for a `requirement_teachers` row. |

### 0.4.11 Target after requirement master options (43)

`20261225100000_requirement_master_options` adds two reference tables, `hiring_types` and `experience_levels`, each with a UUID PK, unique `name`, `is_active`, `display_order`, timestamps and an `(is_active, display_order, name)` index. It seeds four active defaults per table, maps existing `requirements.experience_required` `2 years` (trimmed, case-insensitive) to `2–5 years`, canonicalises existing requirement values to matching master names case-insensitively and adds any remaining distinct non-empty values as active options at `display_order = 100`. It adds no FK to `requirements`, no column to any existing table and no trigger. The marketplace target after all migrations is 43 tables.

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 42 | `hiring_types` | Reference | `master` | Admin-managed hiring types for requirement selection; active/display order; no requirement FK. |
| 43 | `experience_levels` | Reference | `master` | Admin-managed experience levels with optional unique `min_months` band start for requirement selection and teacher filtering; active/display order; no requirement FK. |

### 0.4.12 Experience month bands migration

`20261225120000_experience_level_ranges` adds `experience_levels.min_months INTEGER NULL` with a unique index and `CHECK (min_months IS NULL OR min_months >= 0)`. It adds no table, FK or trigger, so the target remains 43 tables. It deactivates legacy `Fresher`, `0–2 years`, `2–5 years` and any other active row with null `min_months`, inserts (`ON CONFLICT (name) DO NOTHING`) and configures six active bands: `Fresher (less than 1 year)` 0, `1–2 years` 12, `2–3 years` 24, `3–4 years` 36, `4–5 years` 48, `5+ years` 60. Existing requirement snapshots are not rewritten.

### 0.4.13 Target after admin RBAC and audit (`20261226100000_admin_rbac_audit`, 46)

`20261226100000_admin_rbac_audit` adds three tables and admin columns on `users`, seeds built-in Owner and Admin roles with all 18 page permissions (Owner and Admin receive the same page allowlist; fixed capabilities are role-checked by `builtin_key`), and backfills every existing admin to the built-in Admin role with `member_status` derived from account/token state. It adds no template rows, no notification setting rows, no trigger and no CHECK constraints. The marketplace target is 46 tables.

| # | Table | Domain | Owner module | Purpose |
| --- | --- | --- | --- | --- |
| 44 | `admin_roles` | Admin identity | `admin-rbac` | Built-in (`owner`, `admin`) and custom admin roles; unique name and builtin key; archive flag. |
| 45 | `admin_role_permissions` | Admin identity | `admin-rbac` | Page-permission allowlist per role; composite PK `(role_id, permission)`; fixed capabilities are not rows. |
| 46 | `admin_audit_logs` | Audit | `audit` | Redacted admin action/read evidence with actor, category, action, entity, before/after JSON, IP, user agent, request id and 2-year retention. |

### 0.5 Where v9 comments overclaim the DDL

These are not reasons to change the SQL in this document. They are reasons the service layer must not assume enforcement that is not there.

| Comment says | DDL actually says | Consequence |
| --- | --- | --- |
| "A commission can never be created without [an acceptance]." | `commissions.agreement_acceptance_id` is nullable; it is added by `ALTER TABLE` with no `NOT NULL`. | The service must require the acceptance; the database does not. |
| "All 13 keys are seeded." | Baseline `apps/api/prisma/seed.sql` seeds 15 keys / 40 rows; `0003_auth_templates` adds 3 email-only keys, `0008_onboarding_improvements` adds 2 email + in-app keys, school verification adds 2 keys / 3 rows, `20261222120000_school_interview_response_template` adds 1 key / 2 rows, and `20261223100000_pipeline_notes_history_notifications` adds 2 keys / 4 rows for 25 keys / 56 rows. | The baseline comment is stale; use the migration target 25/56. |
| "`min_commission` is the floor." | `commissions.min_commission NUMERIC DEFAULT 6000` is nullable and has no `>= 6000` check. | A commission can be created with a NULL or lower floor. |
| "Every cancellation records who, when and why." | `commissions` has `cancel_reason`, `cancelled_at`, `cancelled_by`; `invoices` has only `cancel_reason`. | Invoice cancellation has no actor or timestamp. |
| "`added_by = NULL` is legal for exactly one type: `no_show`." | `chk_strike_has_actor_or_reason` only requires `added_by` or `reason`, for any strike type. | A system strike can be recorded for any type if a reason is supplied. |
| "The system issues a strike only for no-show." | No constraint references `strike_type` and `added_by` together. | Service-only rule. |
| "`users.is_banned`" (PRD/architecture). | `users` has no `is_banned`; only `teachers.is_banned` exists. | Cross-role bans use `users.account_status = 'suspended'` plus `auth_sessions` revocation. |
| "`storage_key`" (architecture). | `teacher_documents.file_url` exists, not `storage_key`. | Treat the stored value as a private object reference, never a public URL. |
| "`commission_eligible` is the gate." | It is a generated boolean, but it is nullable and no CHECK ties `status = 'confirmed'` to it. | Service-only gate. |
| "`status` defaults to ..." | The status columns are nullable; an explicit NULL passes the CHECK. | Add `NOT NULL` in a hardening migration; see S-01. |

## 1. Identity

### 1.1 `users` (v9 baseline)

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `auth_user_id` | UUID | yes | — | Unique. Logical link to Supabase `auth.users.id`. NULL until bootstrap. |
| `role` | TEXT | no | — | `teacher`, `school`, `admin`. |
| `mobile` | TEXT | yes | — | Unique. WhatsApp number; no E.164 check. |
| `email` | TEXT | no | — | Unique. Login identity; case-sensitive as stored. |
| `is_active` | BOOLEAN | yes | `TRUE` | General account flag. |
| `whatsapp_verified` | BOOLEAN | yes | `FALSE` | Set by WhatsApp OTP. |
| `account_status` | TEXT | yes | `'draft'` | `draft`, `inactive`, `active`, `suspended`. |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |
| `updated_at` | TIMESTAMP | yes | `NOW()` | Not auto-updated; service sets it. |

Constraints and indexes:

- `chk_role_requires_auth`: `role <> 'admin' OR auth_user_id IS NOT NULL`.
- Unique: `auth_user_id`, `mobile`, `email`.
- `idx_users_auth_user_id` on `auth_user_id`.
- No `is_banned` column. See S-02.

Notes:

- `users` is the cross-role account row. A teacher or school profile is a separate row with a unique `user_id`.
- Supabase Auth owns passwords, email verification, sessions, refresh rotation, password reset and login lockout. There is no `password_hash`, no `sessions` table and no token storage in v9.
- `auth_user_id` is not a database FK to `auth.users`; it is a logical link. Do not add a cross-schema FK in application code.
- `account_status` is the cross-role ban marker. A ban must also call the Supabase admin API; the database cannot end a Supabase session.
- `email` is case-sensitive. Supabase may normalise addresses; this table does not. See S-25.
- `mobile` has no format or normalisation check. See S-25.

#### 1.1.1 Target `users` shape after `0002_custom_auth`

The v9 columns in ?1.1 are the baseline. After `0002_custom_auth`:

| Column | Type | Null | Notes |
| --- | --- | --- | --- |
| `id` | UUID | no | PK. |
| `email` | TEXT | no | Login identity; stored lower-case; `uq_users_email_lower UNIQUE (lower(email))`. |
| `email_verified_at` | TIMESTAMPTZ | yes | NULL until email verification succeeds. |
| `password_hash` | TEXT | yes | Argon2id. NULL only for an inactive admin invite awaiting acceptance. |
| `password_changed_at` | TIMESTAMPTZ | yes | Set on password creation/change. |
| `failed_login_attempts` | INTEGER | no | Default `0`; reset on successful login. |
| `locked_until` | TIMESTAMPTZ | yes | Set by the 5-failures-in-15-minutes lockout. |
| `last_login_at` | TIMESTAMPTZ | yes | Last successful login. |
| `role`, `mobile`, `is_active`, `whatsapp_verified`, `account_status`, `created_at`, `updated_at` | unchanged | - | `account_status` is `draft` until email verification, `active` after verification, and `suspended` on a ban. |

`auth_user_id` and its index/check are removed. There is still no `users.is_banned`.

#### 1.1.2 Target `users` shape after `0008_onboarding_improvements`

| Column | Type | Null | Notes |
| --- | --- | --- | --- |
| `pending_mobile` | TEXT | yes | New number awaiting OTP verification; unique when set. |
| `pending_mobile_requested_at` | TIMESTAMPTZ | yes | When the pending-number OTP was requested. |

A verified change moves `pending_mobile` into `mobile` and clears both pending columns in one transaction. A pending number is never shown to schools or admins as the current contact.

### 1.2 Auth boundary and ban state (v9 baseline)



- In v9, a valid Supabase token with no `users` row cannot act until `POST /v1/auth/bootstrap` creates the row. That is why `auth_user_id` is nullable. The custom-auth target removes this path.
- `admin` rows must have `auth_user_id`; self-registration cannot create an admin.
- A ban is two layers: local state plus the Supabase provider ban. The local state available in v9 is:
  - `users.account_status = 'suspended'`
  - `users.is_active = FALSE` if the flow chooses
  - `teachers.is_banned = TRUE` and `teachers.account_status = 'suspended'` for teachers
  - `schools.is_active = FALSE` and `schools.block_reason` for schools
- There is no `users.is_banned`, no `schools.is_banned` and no general `bans` table. The PRD wording is resolved by A13: use `users.account_status` plus `teachers.is_banned`; S-02 is closed.

### 1.3 Target auth tables (`0002_custom_auth`)

#### `auth_sessions`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `user_id` | UUID | no | - | FK `users(id)` `ON DELETE CASCADE`. |
| `family_id` | UUID | no | - | Refresh-family identifier; reuse revokes the family. |
| `refresh_token_hash` | TEXT | no | - | SHA-256 hex; never store the raw token. |
| `expires_at` | TIMESTAMPTZ | no | - | 30 days from family creation. |
| `revoked_at` | TIMESTAMPTZ | yes | - | Set on rotation, logout, password change/reset or ban. |
| `replaced_by_session_id` | UUID | yes | - | FK `auth_sessions(id)`; successor session on rotation. |
| `created_at` | TIMESTAMPTZ | no | `NOW()` | - |
| `last_used_at` | TIMESTAMPTZ | yes | - | Updated atomically on refresh. |
| `ip` | TEXT | yes | - | Request source; sensitive. |
| `user_agent` | TEXT | yes | - | Request agent; sensitive. |

Constraints and indexes: `auth_sessions_refresh_hash_key UNIQUE (refresh_token_hash)`; index `(user_id, expires_at)`; index `(family_id)`; `CHECK (expires_at > created_at)`. Same-family rotation updates the old row and inserts the successor; the raw refresh token exists only in the HttpOnly cookie.

#### `auth_tokens`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `user_id` | UUID | no | - | FK `users(id)` `ON DELETE CASCADE`. |
| `kind` | TEXT | no | - | `email_verification`, `password_reset`, `admin_invite`. |
| `token_hash` | TEXT | no | - | SHA-256 hex; never store the raw token. |
| `expires_at` | TIMESTAMPTZ | no | - | 24 hours / 1 hour / 7 days by kind. |
| `used_at` | TIMESTAMPTZ | yes | - | Set once on consumption; single-use. |
| `created_at` | TIMESTAMPTZ | no | `NOW()` | - |

Constraints and indexes: `auth_tokens_token_hash_key UNIQUE (token_hash)`; `CHECK (kind IN (...))`; index `(user_id, kind, expires_at)`. Tokens are purged after use or expiry by the hourly job. Auth emails are queued through `notification_logs`; no synchronous provider call in the auth transaction.

#### Ban and session revocation

A ban sets `users.account_status = 'suspended'`, `teachers.is_banned = TRUE` and `teachers.account_status = 'suspended'` for teachers, then revokes every active `auth_sessions` row for the user in the same transaction. Unban does not restore sessions. There is no provider-ban call and no `users.is_banned`.

### 1.4 Signup and legal tables (`0004_signup_consents`)

#### `legal_documents`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `document_type` | TEXT | no | - | `terms` or `privacy`; CHECK. |
| `version` | TEXT | no | - | Human-readable version, unique per type. |
| `url` | TEXT | no | - | Public document URL. |
| `content_hash` | TEXT | yes | - | SHA-256 of the published text; null only for placeholders. |
| `effective_at` | TIMESTAMPTZ | no | - | Current row is the greatest effective time not in the future. |
| `created_at` | TIMESTAMPTZ | no | `NOW()` | - |

Constraints and indexes: `UNIQUE (document_type, version)`; index `(document_type, effective_at DESC)`; `CHECK (document_type IN ('terms','privacy'))`. Rows are immutable; a new version is a new row added by migration or seed. No admin write path exists in Phase 1.

#### `user_consents`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `user_id` | UUID | no | - | FK `users(id)` `ON DELETE CASCADE`. |
| `legal_document_id` | UUID | no | - | FK `legal_documents(id)`; immutable evidence. |
| `accepted_at` | TIMESTAMPTZ | no | `NOW()` | - |
| `ip` | TEXT | yes | - | Request source; sensitive. |
| `user_agent` | TEXT | yes | - | Request agent; sensitive. |

Constraints and indexes: `UNIQUE (user_id, legal_document_id)`; index `(user_id)`; index `(legal_document_id)`. Registration writes one row for the current terms document and one for the current privacy document in the same transaction as the user. No update or delete path exists.

**Account lifecycle:** registration writes `users.account_status = 'draft'`. Email verification sets `email_verified_at`, `account_status = 'active'` and `last_login_at`, then creates the first session. Admin invites start `inactive` and become `active` on 4.15 acceptance. Suspension is the only ban state. Teacher `approval_status` and school `approval_status` remain capability gates and never substitute for `users.account_status`.

### 1.5 Onboarding analytics (`0008_onboarding_improvements`)

#### `onboarding_events`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `user_id` | UUID | no | — | FK `users(id)` `ON DELETE CASCADE`. |
| `role` | TEXT | no | — | `teacher`, `school` or `admin`; copied from the authenticated caller. |
| `teacher_id` | UUID | yes | — | FK `teachers(id)` `ON DELETE CASCADE`; set when the event belongs to a teacher profile. |
| `event_name` | TEXT | no | — | CHECK against the allowlist below. |
| `step` | TEXT | yes | — | Wizard step for step events; CHECK. |
| `properties` | JSONB | yes | `'{}'` | Allowlisted, PII-free keys only. |
| `created_at` | TIMESTAMPTZ | no | `NOW()` | Event time. |

Allowed `event_name`: `onboarding_started`, `step_viewed`, `step_saved`, `validation_error`, `document_upload_started`, `document_upload_failed`, `document_uploaded`, `agreement_accepted`, `submitted`, `approved`, `rejected`, `resubmitted`, `abandoned`. Allowed `step`: `mobile_verification`, `personal_details`, `subjects_classes`, `qualifications`, `locations`, `documents`, `agreement`, `review`, `status`. Events are append-only; there is no update or delete endpoint. `GET /v1/admin/onboarding/funnel` aggregates this table with current teacher state.

Indexes: `(event_name, created_at)`, `(user_id, created_at)`, `(teacher_id, created_at)`. Never store names, mobile numbers, emails, document filenames or free text in `properties`.

### 1.6 Admin roles, permissions and audit (`20261226100000_admin_rbac_audit`)

Admin columns added to `users` (all nullable except booleans/integer with defaults):

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `full_name` | TEXT | yes | - | Admin display name; existing admins may remain null. |
| `admin_role_id` | UUID | yes | - | FK `admin_roles(id)` `ON DELETE RESTRICT`; null for non-admins. Index `users_admin_role_id_idx`. |
| `member_status` | TEXT | yes | - | Service-checked `invited | active | suspended | revoked`; index `(role, member_status)`. |
| `must_change_password` | BOOLEAN | no | `false` | Blocks admin APIs except 4.2/4.14 until 4.14 succeeds. |
| `access_version` | INTEGER | no | `0` | Bumped on access-affecting changes; admin JWT carries `av`. |
| `revoked_at` | TIMESTAMPTZ | yes | - | Set when revoked; cleared on reactivation. |

#### `admin_roles`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `name` | TEXT | no | - | Unique `admin_roles_name_key`; service checks case-insensitive uniqueness. |
| `description` | TEXT | yes | - | Optional. |
| `builtin_key` | TEXT | yes | - | Unique `admin_roles_builtin_key_key`; `owner`, `admin` or null for custom roles. |
| `is_archived` | BOOLEAN | no | `false` | Built-ins cannot be archived; custom roles archive only when unassigned. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | - |
| `updated_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | Service-managed. |

Index `(is_archived, name)`. Seeded fixed ids: Owner `00000000-0000-4000-8000-000000000001`, Admin `00000000-0000-4000-8000-000000000002`.

#### `admin_role_permissions`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `role_id` | UUID | no | - | FK `admin_roles(id)` `ON DELETE CASCADE`; composite PK with `permission`. |
| `permission` | TEXT | no | - | One of the 18 page keys; service-validated, no DB CHECK. |

No rows represent fixed capabilities: `team_access` and `audit_log` are derived from `builtin_key IN ('owner','admin')`.

#### `admin_audit_logs`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `actor_user_id` | UUID | yes | - | FK `users(id)` `ON DELETE SET NULL`; survives actor deletion. |
| `actor_email` | TEXT | yes | - | Snapshotted actor email. |
| `actor_name` | TEXT | yes | - | Snapshotted admin full name. |
| `action` | TEXT | no | - | Dotted action key (e.g. `team.member_invited`). |
| `category` | TEXT | no | - | Service-validated closed category set. |
| `entity_type` | TEXT | yes | - | e.g. `admin_user`, `admin_role`, `teacher_document`, `message_thread`. |
| `entity_id` | TEXT | yes | - | String entity key, not a FK. |
| `summary` | TEXT | no | - | Human-readable, redacted summary. |
| `before_data` | JSONB | yes | - | Redacted snapshot; sensitive keys become `[redacted]`. |
| `after_data` | JSONB | yes | - | Redacted snapshot; booleans/null preserved. |
| `ip_address` | TEXT | yes | - | Request source; sensitive. |
| `user_agent` | TEXT | yes | - | Request agent; truncated/stored as text; sensitive. |
| `request_id` | TEXT | yes | - | Correlates with request logs. |
| `created_at` | TIMESTAMPTZ | no | `CURRENT_TIMESTAMP` | Retention clock; purged after 2 years by the daily job. |

Indexes: `(created_at DESC)`, `(category, created_at DESC)`, `(actor_user_id, created_at DESC)`, `(entity_type, entity_id)`. No update/delete API; only the daily retention purge deletes rows.

**Backfill:** existing admins receive the built-in Admin role; `member_status` is `active` for active accounts, `suspended` for suspended accounts, `invited` when a valid unused `admin_invite` token exists, otherwise `revoked` with `revoked_at`. Audit rows are written by the service in the same transaction as the business write (or immediately for reads); there is no DB trigger.

## 2. Location and master data

### 2.1 `states`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `name` | TEXT | no | — | Unique. |
| `is_active` | BOOLEAN | no | `TRUE` | Inactive states are hidden from public reads and new selections. |
| `display_order` | INT | no | `0` | Public order before `name`. |

### 2.2 `districts`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `state_id` | UUID | no | — | FK `states(id)` `ON DELETE CASCADE`. |
| `name` | TEXT | no | — | — |
| `is_active` | BOOLEAN | no | `TRUE` | Inactive districts are hidden from public reads and new selections. |
| `is_launched` | BOOLEAN | no | `FALSE` | `TRUE` when the marketplace serves this district. Independent of `is_active`; an active but not-yet-launched district stays selectable for master data but is not treated as a live service area. |
| `display_order` | INT | no | `0` | Public order before `name`. |

Constraints: `UNIQUE (state_id, name)`. Matching is district-level only; there is no city/locality table.

### 2.3 `subjects`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `name` | TEXT | no | — | Not unique at the database; the service rejects case-insensitive duplicates. |
| `is_active` | BOOLEAN | no | `TRUE` | Inactive subjects are hidden from public reads and class-subject pairs. |
| `display_order` | INT | no | `0` | Public order before `name`. |

### 2.4 `classes`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `name` | TEXT | no | — | Not unique at the database; the service rejects case-insensitive duplicates. "Class" means a teaching level, not a room of students. |
| `is_active` | BOOLEAN | no | `TRUE` | Inactive classes are hidden from public reads and class-subject pairs. |
| `display_order` | INT | no | `0` | Public order before `name`. |

### 2.5 `class_subjects`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `class_id` | UUID | no (PK part) | — | FK `classes(id)` `ON DELETE CASCADE`. |
| `subject_id` | UUID | no (PK part) | — | FK `subjects(id)` `ON DELETE CASCADE`. |

Constraints: composite PK `(class_id, subject_id)` blocks duplicate mappings. Admin-managed through API 4.5 after deployment; initial rows are seeded.

Index gap: the PK supports `class_id` lookups; there is no separate `subject_id` index. Low volume; see S-21.

### 2.6 `qualifications`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `category` | TEXT | no | — | Free text category. |
| `name` | TEXT | no | — | Unique. |
| `is_active` | BOOLEAN | no | `TRUE` | Inactive qualifications are hidden from public reads and new selections. |
| `display_order` | INT | no | `0` | Public order before `name`. |

### 2.7 `boards`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `name` | TEXT | no | — | Unique. |
| `is_active` | BOOLEAN | no | `TRUE` | Inactive boards are hidden from public reads and new school selections. |
| `display_order` | INT | no | `0` | Public order before `name`. |
| `created_at` | TIMESTAMP | no | `NOW()` | - |
| `updated_at` | TIMESTAMP | no | `NOW()` | Service-set on update; no trigger. |

### 2.8 `school_types`

Same shape as `boards`. `schools.school_type_id` references this table. The service rejects case-insensitive duplicate names even though only `name` is database-unique.

### 2.8a `hiring_types`

Added by `20261225100000_requirement_master_options`. Same shape as `boards` (UUID PK, unique `name`, `is_active`, `display_order`, `created_at`/`updated_at`, active/order/name index). No foreign key joins it to `requirements`; `requirements.hiring_type` stores the selected name snapshot and the service validates new or changed values against active rows.

Seed defaults: `Full time` (10), `Part time` (20), `Contract` (30), `Visiting` (40). Existing requirement values are canonicalised case-insensitively where they match a master name; unknown distinct values are inserted as active options at display order 100.

### 2.8b `experience_levels`

Added by `20261225100000_requirement_master_options`. Same shape and indexes as `boards`/`hiring_types`, plus `min_months INT NULL` with a unique index and `CHECK (min_months IS NULL OR min_months >= 0)` added by `20261225120000_experience_level_ranges`. No foreign key joins it to `requirements`; `requirements.experience_required` stores the selected name snapshot and the service validates new or changed values against active rows.

`min_months` defines the start of a teacher experience band based on stored `teachers.experience_months`. The service requires `min_months` (0–1200) when creating a level or reactivating an unconfigured level, rejects duplicate starting months, and retains the value on deactivation. The next higher configured `min_months` is the exclusive upper boundary; the highest configured band is unbounded. The column stays nullable because inactive legacy rows without a start must be preserved. Sequencing `experience_levels` does not assign bands to teachers and never rewrites `requirements.experience_required`.

Active seed defaults: `Fresher (less than 1 year)` (10, 0 months), `1–2 years` (20, 12), `2–3 years` (30, 24), `3–4 years` (40, 36), `4–5 years` (50, 48) and `5+ years` (60, 60). Existing `requirements.experience_required` values matching `2 years` (trimmed, case-insensitive) were backfilled to `2–5 years` by the earlier master-options migration; other legacy known master names were canonicalised and unknown distinct values remain as inactive saved options after the ranges migration. Existing `5+ years` is reused and configured at 60 months.

### 2.9 Master-data rules

- `boards`, `school_types`, `hiring_types`, `experience_levels`, `states`, `districts`, `subjects`, `classes`, `qualifications` and `class_subjects` are reference data. Seeds install the launch rows; admins maintain them through 5.15/5.16.
- `class_subjects` is the only mapping table; it is admin-managed through the API, never hand-edited after deployment.
- Every reference table except `class_subjects` has `is_active` and `display_order`. Public reads return active rows only, ordered by `display_order` then `name`.
- `districts.is_launched` marks serviceable districts. It is independent of `is_active`: an inactive district is hidden everywhere; an active but unlaunched district exists in master data but is not a live service area.
- Master rows are deactivated, not deleted. `DELETE` is not mounted for master rows. Deactivation hides a row from public reads and new selections but leaves it attached to existing schools, teachers and requirements.
- `class_subjects` rows can be added and removed; removing an inactive class or subject is still allowed. Public class-subject reads require both sides active.
- `subjects.name` and `classes.name` are not database-unique; the service rejects duplicates case-insensitively. `qualifications.name`, `boards.name`, `school_types.name`, `hiring_types.name`, `experience_levels.name` and configured `experience_levels.min_months` values are database-unique.
- `qualifications.category` is not constrained to a list.
- Renaming a board or school type updates `schools.board`/`schools.school_type` for attached schools in the same transaction; those text columns are display caches, and `board_id`/`school_type_id` are the source of truth.
- Renaming a hiring type or experience level updates matching `requirements.hiring_type` / `requirements.experience_required` snapshot rows in the same transaction. Deactivation leaves existing requirement snapshots unchanged; the requirement API allows an unchanged saved value on update even when that option is inactive, while any changed value must match an active option.
- Experience-level bands are derived from active configured `min_months` values at query time. A saved `requirements.experience_required` snapshot is not linked to teacher bands, and deactivating or reordering an experience level never rewrites teacher `experience_months`.

### 2.10 `pincodes`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `pincode` | TEXT | no | — | PK. 6-digit Indian PIN code, stored as text and validated as `^\d{6}$`. |
| `district_id` | UUID | no | — | FK `districts(id)`. Primary district mapping for validation/derivation. |
| `state_id` | UUID | no | — | FK `states(id)`. Denormalised from district for fast lookup; service validates consistency. |
| `locality` | TEXT | yes | — | Representative locality/post-office name for display; not a match key. |
| `is_active` | BOOLEAN | no | `TRUE` | Inactive PINs are not used for validation/suggestion. |
| `source` | TEXT | yes | — | Import source, e.g. `dop_20251210` (reviewed NCR dataset) or `api.postalpincode.in`. |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |
| `updated_at` | TIMESTAMP | yes | `NOW()` | — |

Constraints: PK on `pincode`; FK `district_id -> districts(id)` `ON DELETE RESTRICT`; FK `state_id -> states(id)` `ON DELETE RESTRICT`. Index on `district_id`.

Notes:

- Bulk-imported reference data; no runtime dependency on the free postal API. The free API fields used are `Pincode`, `District`, `State`, `Block`/`Name`, `DeliveryStatus`; `Region`/`Circle`/`Division` are ignored (postal admin hierarchy, coarser than district).
- Initial NCR import source: data.gov.in “All India Pincode Directory” CSV (`https://www.data.gov.in/sites/default/files/all_india_pin_code.csv`). Import maps `statename/districtname/pincode/officename` to local master rows and uses only safe 1:1 aliases (e.g. Gurgaon->Gurugram). The reviewed NCR dataset is committed at `apps/api/prisma/data/ncr-pincodes.csv` and loaded with `pnpm --filter api exec tsx src/scripts/import-pincodes.ts --file apps/api/prisma/data/ncr-pincodes.csv --source dop_20251210`.
- Renamed/split NCR districts (Shahdara, South East Delhi, Nuh, Palwal, Charkhi Dadri, Baghpat, Hapur, Shamli) are seeded from their old parent-district rows using taluk/office rules plus one-time India Post lookups for the Delhi splits. This is best-effort; replace those districts with an ops-reviewed district-accurate DoP extract when available, then re-run the import and re-verify counts.
- A PIN maps to one primary district in this table for onboarding validation. PIN is a support layer (validate, derive, suggest), never the matching key.
- Geocoding (lat/lng) and distance/radius ranking are deferred (A18 / Phase 2). No coordinates column is required for the Phase 1 MVP.

## 3. Teacher domain

### 3.1 `teachers`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `user_id` | UUID | yes | — | Unique. FK `users(id)` `ON DELETE CASCADE`. One teacher profile per user. |
| `teacher_code` | TEXT | no | — | Unique. Human-facing code; generation is service-side. |
| `full_name` | TEXT | no | — | — |
| `gender` | TEXT | yes | — | `male`, `female`, `other`. |
| `date_of_birth` | DATE | yes | — | — |
| `marital_status` | TEXT | yes | — | `single`, `married`, `divorced`, `widowed`. |
| `english_level` | TEXT | yes | — | `basic`, `intermediate`, `advanced`, `fluent`. |
| `has_conveyance` | BOOLEAN | yes | `FALSE` | — |
| `experience_months` | INT | yes | `0` | No non-negative check. |
| `expected_salary` | NUMERIC | yes | — | No positive check. |
| `salary_type` | TEXT | yes | — | `hourly`, `monthly`, `both`. |
| `about` | TEXT | yes | — | — |
| `current_step` | SMALLINT | yes | `1` | Onboarding step. |
| `profile_completion_percentage` | SMALLINT | yes | `0` | No 0-100 check. |
| `profile_completed` | BOOLEAN | yes | `FALSE` | Set by the profile-complete action. |
| `submitted_for_review_at` | TIMESTAMP | yes | — | — |
| `approval_status` | TEXT | yes | `'draft'` | `draft`, `pending`, `approved`, `rejected`. |
| `approved_by` | UUID | yes | — | FK `users(id)`. |
| `approved_at` | TIMESTAMP | yes | — | — |
| `rejection_reason` | TEXT | yes | — | — |
| `account_status` | TEXT | yes | `'inactive'` | `inactive`, `active`, `suspended`. |
| `strike_count` | INT | yes | `0` | Denormalised counter; no trigger keeps it in sync. |
| `is_banned` | BOOLEAN | yes | `FALSE` | Teacher-only ban marker. |
| `banned_at` | TIMESTAMP | yes | — | — |
| `last_active_at` | TIMESTAMP | yes | — | — |
| `is_deleted` | BOOLEAN | yes | `FALSE` | Soft delete. There is no `is_active` on teachers. |
| `deleted_at` | TIMESTAMP | yes | — | — |
| `agreement_terms_version` | TEXT | yes | — | Denormalised pointer only; the evidence is `teacher_agreement_acceptances`. |
| `agreement_accepted_at` | TIMESTAMP | yes | — | Denormalised pointer only. |
| `address` | TEXT | yes | — | Teacher's home address; required with `home_pincode` in onboarding (5.4). |
| `home_pincode` | TEXT | yes | — | 6-digit home PIN; required in onboarding (5.4) and validated against `pincodes`. Coarse location only; not used for matching. |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |
| `updated_at` | TIMESTAMP | yes | `NOW()` | Not auto-updated. |

Constraints:

- Unique: `user_id`, `teacher_code`.
- CHECKs: `gender`, `marital_status`, `english_level`, `salary_type`, `approval_status`, `account_status`.
- FKs: `user_id -> users(id) ON DELETE CASCADE`; `approved_by -> users(id)`.
- No CHECK ties `approval_status = 'approved'` to `approved_by`/`approved_at`, or `rejected` to `rejection_reason`. Service-only.
- No CHECK ties `strike_count >= 3` to `is_banned` or `account_status`. Service-only.

Notes:

- Teacher approval is manual. `profile_completed` only makes the profile ready for review; it does not approve.
- `draft` is an `approval_status`, not an `account_status`. Cross-role account state lives on `users.account_status`.
- A teacher who is not `approved`, or who is banned or deleted, is not requestable and not in the admin pool. The database does not enforce that projection.
- `agreement_terms_version` and `agreement_accepted_at` are a convenience pointer. Do not treat them as proof; the acceptance table is the evidence.
- The pending review queue is covered by `idx_teacher_review_queue` on `(approval_status, submitted_for_review_at) WHERE approval_status = 'pending'`; all-status filters still lack `(is_banned, is_deleted)`. See S-21.
- `teachers.experience_months` remains the source of truth for teacher experience. Admin experience-band filters derive their lower and exclusive upper bounds from active configured `experience_levels.min_months`; teachers with null `experience_months` are excluded from band filters. Teachers do not select an experience level.

### 3.2 `teacher_districts`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `teacher_id` | UUID | no | — | FK `teachers(id)` `ON DELETE CASCADE`. |
| `district_id` | UUID | no | — | FK `districts(id)` `ON DELETE CASCADE`. |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |

Constraints: `UNIQUE (teacher_id, district_id)`; `idx_teacher_district` on `district_id`.

Note: the 1-10 district limit is service-enforced; the database allows more.

### 3.3 `teacher_subjects`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `teacher_id` | UUID | no (PK part) | — | FK `teachers(id)` `ON DELETE CASCADE`. |
| `subject_id` | UUID | no (PK part) | — | FK `subjects(id)`. |

Constraints: composite PK `(teacher_id, subject_id)`; `idx_teacher_subject` on `subject_id`.

### 3.4 `teacher_classes`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `teacher_id` | UUID | no (PK part) | — | FK `teachers(id)` `ON DELETE CASCADE`. |
| `class_id` | UUID | no (PK part) | — | FK `classes(id)`. |

Constraints: composite PK `(teacher_id, class_id)`; `idx_teacher_class` on `class_id`.

`teacher_subjects` and `teacher_classes` are derived unions of `teacher_class_subjects`; they are retained for existing filters and summaries and are not independent teacher selections.

### 3.4a `teacher_class_subjects`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `teacher_id` | UUID | no (PK part) | - | FK `teachers(id)` `ON DELETE CASCADE`. |
| `class_id` | UUID | no (PK part) | - | Part of FK `(class_id, subject_id)` to `class_subjects`. |
| `subject_id` | UUID | no (PK part) | - | Part of FK `(class_id, subject_id)` to `class_subjects`. |

Constraints: composite PK `(teacher_id, class_id, subject_id)`; composite FK `(class_id, subject_id)` to `class_subjects(class_id, subject_id)` `ON DELETE CASCADE`; `idx_teacher_class_subject_pair` on `(class_id, subject_id)`; `idx_teacher_class_subject_subject` on `subject_id`.

This is the source of truth for teacher capability. The database rejects a class/subject pair that is not in `class_subjects`.

### 3.5 `teacher_qualifications`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `teacher_id` | UUID | yes | — | FK `teachers(id)` `ON DELETE CASCADE`. Nullable; see S-23. |
| `qualification_id` | UUID | yes | — | FK `qualifications(id)`. |
| `specialization` | TEXT | yes | — | — |
| `institute_name` | TEXT | yes | — | — |
| `board_university` | TEXT | yes | — | — |
| `passing_year` | INT | yes | — | No range check. |
| `percentage` | NUMERIC | yes | — | No 0-100 check. |

No unique constraint; a teacher can have multiple qualification rows. No index on `teacher_id`.

### 3.6 `teacher_documents`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `teacher_id` | UUID | yes | — | FK `teachers(id)` `ON DELETE CASCADE`. Nullable; see S-23. |
| `document_type` | TEXT | yes | — | 7 allowed values; MVP app accepts 3. |
| `file_url` | TEXT | no | — | Private object reference. The architecture's `storage_key` wording is stale; see S-06. |
| `verification_status` | TEXT | yes | `'pending'` | `pending`, `verified`, `rejected`. |
| `remarks` | TEXT | yes | — | — |
| `verified_by` | UUID | yes | — | FK `users(id)`. |
| `verified_at` | TIMESTAMP | yes | — | — |
| `uploaded_at` | TIMESTAMP | yes | `NOW()` | — |

`document_type` allowed values: `aadhaar`, `photo`, `qualification_certificate`, `resume`, `experience_letter`, `police_verification`, `demo_video`.

MVP upload set: `photo`, `qualification_certificate`, `resume`. Aadhaar is not collected in the MVP; the other types remain allowed for later phases. The app must reject other types even though the database accepts them.

No CHECK ties `verification_status = 'verified'` to `verified_by`/`verified_at`. Service-only. No index on `teacher_id`.

#### Target `teacher_documents` shape after `0008_onboarding_improvements`

`0008_onboarding_improvements` adds metadata and replacement state:

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `original_filename` | TEXT | yes | — | Client filename, display only; never trusted for storage. |
| `mime_type` | TEXT | yes | — | One of the allowlisted upload MIME types. |
| `size_bytes` | BIGINT | yes | — | Positive; checked against the type limit at presign and record time. |
| `checksum_sha256` | CHAR(64) | yes | — | Lowercase hex; optional integrity evidence. |
| `is_current` | BOOLEAN | no | `TRUE` | Only one current row per `(teacher_id, document_type)`. |

Index: `uq_teacher_document_current` on `(teacher_id, document_type) WHERE is_current = TRUE`. Replacing a document marks the prior row `is_current = FALSE` and inserts a new current row in the same transaction; history is retained. Legacy rows may have null metadata until replaced.

### 3.7 `teacher_verification_history`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `teacher_id` | UUID | yes | — | FK `teachers(id)` `ON DELETE CASCADE`. Nullable; see S-23. |
| `admin_id` | UUID | yes | — | FK `users(id)`. |
| `previous_status` | TEXT | yes | — | Free text; not constrained to the approval enum. |
| `new_status` | TEXT | yes | — | Free text. |
| `remarks` | TEXT | yes | — | — |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |

This is the teacher approval/rejection audit trail. There is no equivalent school verification history table. No index on `teacher_id`.

### 3.8 `teacher_strikes`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `teacher_id` | UUID | no | — | FK `teachers(id)` `ON DELETE CASCADE`. |
| `strike_type` | TEXT | yes | — | `no_show`, `direct_to_school`, `fake_documents`, `left_within_30_days`. Nullable; see S-01. |
| `reason` | TEXT | yes | — | — |
| `added_by` | UUID | yes | — | FK `users(id)`. NULL is intended for system-issued `no_show`. |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |

Constraint: `chk_strike_has_actor_or_reason` (`added_by IS NOT NULL OR reason IS NOT NULL`).

Notes:

- There is one strike system and one threshold: `strike_count >= 3` means a permanent ban. The database does not enforce the threshold or the counter.
- `expired` (48h no reply), declining a request and declining an interview are not strikes.
- `left_within_30_days` is a qualifying strike under the same policy. It never makes a commission payable.
- `added_by = NULL` is documented as system-only for `no_show`, but the CHECK permits it for any type if `reason` is present. Service-only; see S-18.
- There is no FK to the pipeline row or interview that caused the strike, so duplicate no-show strikes are prevented only by the service. See S-18.
- No index on `teacher_id`; counting strikes for a teacher scans. See S-21.

## 4. School domain

### 4.1 `schools`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `user_id` | UUID | yes | — | Unique. FK `users(id)` `ON DELETE CASCADE`. One school profile per user. |
| `name` | TEXT | no | — | — |
| `contact_person` | TEXT | yes | — | — |
| `phone` | TEXT | yes | — | — |
| `email` | TEXT | yes | — | Not unique; the login email is `users.email`. |
| `address` | TEXT | yes | — | — |
| `pincode` | TEXT | yes | — | 6-digit PIN. When provided, validated against `pincodes`; the server derives and locks `district_id` from the PIN master. |
| `district_id` | UUID | yes | — | FK `districts(id)`. |
| `school_code` | TEXT | no | — | Unique. Generation is service-side. |
| `school_type_id` | UUID | yes | — | FK `school_types(id)`; source of truth for the school type. |
| `school_type` | TEXT | yes | — | Denormalised display cache of `school_types.name`; the old enum CHECK is dropped. |
| `board_id` | UUID | yes | — | FK `boards(id)`; source of truth for the board. |
| `board` | TEXT | yes | — | Denormalised display cache of `boards.name`; no longer free text in the API. |
| `website` | TEXT | yes | — | — |
| `established_year` | INT | yes | — | No range check. |
| `profile_completed` | BOOLEAN | yes | `FALSE` | Makes the dashboard usable. |
| `approval_status` | TEXT | yes | `'draft'` | `draft`, `pending`, `approved`, `rejected`. |
| `onboarding_version` | INT | no | `2` | `1` = grandfathered legacy flow; `2` = verified-contact + gate flow. Existing rows are backfilled `1`. |
| `verification_required` | BOOLEAN | no | `FALSE` | `TRUE` when a critical edit or document change reopens review. |
| `submitted_at` | TIMESTAMP | yes | — | Set by 5.9; cleared when a critical edit reopens review. |
| `rejection_reason` | TEXT | yes | — | Last admin rejection reason; set by 7.9. |
| `contact_phone_verified_at` | TIMESTAMP | yes | — | Set by 5.30; cleared when `phone` changes on version 2. |
| `contact_email_verified_at` | TIMESTAMP | yes | — | Set by 5.32; cleared when `email` changes on version 2. |
| `contact_email_token_hash` | TEXT | yes | — | Single-use SHA-256 hash for 5.31; cleared on verification or email change. |
| `contact_email_token_expires_at` | TIMESTAMP | yes | — | 24-hour expiry. |
| `contact_email_token_sent_at` | TIMESTAMP | yes | — | Resend cooldown and audit. |
| `is_active` | BOOLEAN | yes | `TRUE` | Block flag, orthogonal to approval. |
| `blocked_at` | TIMESTAMP | yes | — | — |
| `block_reason` | TEXT | yes | — | — |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |
| `updated_at` | TIMESTAMP | yes | `NOW()` | Maintained by the `schools_set_updated_at` trigger. |

Constraints:

- Unique: `user_id`, `school_code`.
- CHECK: `approval_status`, `onboarding_version IN (1, 2)`. The old `school_type` CHECK is dropped.
- FK: `user_id -> users(id) ON DELETE CASCADE`; `district_id -> districts(id)`; `board_id -> boards(id)`; `school_type_id -> school_types(id)`. The master FKs are `NO ACTION`, so an in-use master row cannot be hard-deleted.
- Indexes: `idx_schools_board_id`, `idx_schools_school_type_id`.
- Partial index `idx_school_approval` on `approval_status` where `approval_status = 'pending'`, backing the admin verification queue.
- Partial index on `schools(submitted_at) WHERE approval_status = 'pending' AND submitted_at IS NOT NULL`, backing the reviewable queue.
- Partial unique index on `schools(contact_email_token_hash) WHERE contact_email_token_hash IS NOT NULL`.

Notes:

- A school account works once its profile is complete; on `onboarding_version = 2`, marketplace publishing is gated on approval, but onboarding and drafts work before approval.
- `approval_status` gates sourcing and publishing. Until it is `approved`, 6.1 with `status = 'open'`, 6.5 setting `open`, 8.1 send request and 8.12 send-to-school return `409 SCHOOL_NOT_VERIFIED`.
- `is_active = FALSE` is a block: it stops the school's marketplace writes, with `409 SCHOOL_BLOCKED`. Reads stay open, and profile/contact/document evidence writes remain allowed. Unblocking does not approve; approving does not unblock.
- There is no `schools.is_banned`. Block state is `is_active` + `blocked_at` + `block_reason`.
- `school_verification_history` supplies the actor/reason/previous-status audit trail; `schools.submitted_at` and `verification_required` drive the queue and re-review state. S-12 is closed.
- No CHECK requires `block_reason` when `is_active = FALSE`. Service-only.
- Existing rows are backfilled `onboarding_version = 1`; new registrations write `2`.
- A valid `pincode` maps to `pincodes.district_id`; onboarding locks `district_id` to the resolved PIN district. Existing rows with missing/invalid PINs are reported, not auto-changed.

### 4.2 `school_documents`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `school_id` | UUID | no | — | FK `schools(id)` `ON DELETE CASCADE`. |
| `document_type` | TEXT | no | — | `registration_certificate`, `board_recognition`, `address_proof`, `signatory_id`. |
| `file_url` | TEXT | no | — | Private object key; the wire field is `storage_key`. |
| `original_filename` | TEXT | yes | — | Display only; never trusted for storage. |
| `mime_type` | TEXT | yes | — | `image/jpeg`, `image/png` or `application/pdf`. |
| `size_bytes` | BIGINT | yes | — | Positive; at most 10 MiB. |
| `checksum_sha256` | CHAR(64) | yes | — | Optional lowercase hex integrity evidence. |
| `verification_status` | TEXT | yes | `'pending'` | `pending`, `verified`, `rejected`. |
| `remarks` | TEXT | yes | — | — |
| `verified_by` | UUID | yes | — | FK `users(id)`. |
| `verified_at` | TIMESTAMP | yes | — | — |
| `is_current` | BOOLEAN | no | `TRUE` | Only one current row per `(school_id, document_type)`. |
| `uploaded_at` | TIMESTAMP | yes | `NOW()` | — |

Constraints and indexes:

- FK: `school_id -> schools(id) ON DELETE CASCADE`; `verified_by -> users(id)`.
- CHECK: `document_type` allowlist, `verification_status`, `size_bytes > 0`.
- Partial unique index `uq_school_document_current` on `(school_id, document_type) WHERE is_current = TRUE`.
- Index on `school_id`.

Notes:

- Documents are optional verification evidence. Replacing a document marks the prior row `is_current = FALSE` and inserts a new current row; history is retained.
- There is no per-document verification endpoint. Admin sees metadata and can preview; `verification_status` is informational in Phase 1.
- `file_url` stores a private object key, never a public URL; previews are minted at read time.

### 4.3 `school_verification_history`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `school_id` | UUID | no | — | FK `schools(id)` `ON DELETE CASCADE`. |
| `admin_id` | UUID | yes | — | FK `users(id)`; `NULL` for a school submission. |
| `previous_status` | TEXT | yes | — | Approval status before the change. |
| `new_status` | TEXT | no | — | `pending`, `approved` or `rejected`; re-review writes `draft`. |
| `remarks` | TEXT | yes | — | Submission marker or admin reason. |
| `created_at` | TIMESTAMP | no | `NOW()` | — |

Constraints and indexes:

- FK: `school_id -> schools(id) ON DELETE CASCADE`; `admin_id -> users(id)`.
- CHECK: `new_status IN ('draft', 'pending', 'approved', 'rejected')`.
- Index on `(school_id, created_at DESC)`.

Notes:

- Append-only service contract; no update or delete route.
- 5.9 writes a `pending` submission row with `admin_id = NULL`; 7.9 writes the decision row with the admin id and reason.
- This table closes S-12.

## 5. Demand

### 5.1 `requirements`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `school_id` | UUID | yes | — | FK `schools(id)` `ON DELETE CASCADE`. Nullable; see S-05. |
| `title` | TEXT | yes | — | Optional. |
| `subject_id` | UUID | yes | — | FK `subjects(id)`. Nullable; see S-05. |
| `class_id` | UUID | yes | — | FK `classes(id)`. Nullable; see S-05. |
| `district_id` | UUID | yes | — | FK `districts(id)`. Nullable; see S-05. |
| `pincode` | TEXT | yes | — | 6-digit PIN. When provided, validated against `pincodes`; the server derives and locks `district_id` from the PIN master. |
| `address` | TEXT | yes | — | Posting location address (can differ from school profile). |
| `experience_required` | TEXT | yes | — | Admin-managed experience-level name snapshot. API requires a value matching an active `experience_levels.name` on create, or the unchanged saved value on update; max 200 in the API; no DB FK or CHECK. |
| `salary_min` | NUMERIC | yes | — | No positive or min<=max check. |
| `salary_max` | NUMERIC | yes | — | No positive check. |
| `hiring_type` | TEXT | yes | — | Admin-managed hiring-type name snapshot. API requires a value matching an active `hiring_types.name` on create, or the unchanged saved value on update; max 100 in the API; no DB FK, CHECK or enum. |
| `extra_notes` | TEXT | yes | — | — |
| `number_of_teachers` | INT | yes | — | No `> 0` check. |
| `status` | TEXT | yes | `'open'` | `draft`, `open`, `on_hold`, `closed`. New rows are written explicitly; API drafts are owner-only. |
| `source_count` | INT | yes | `0` | Denormalised send counter; no trigger. |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |
| `updated_at` | TIMESTAMP | yes | `NOW()` | Not auto-updated. |

Constraints:

- CHECK: `status`.
- FKs: `school_id -> schools(id) ON DELETE CASCADE`; `subject_id -> subjects(id)`; `class_id -> classes(id)`; `district_id -> districts(id)`.

Notes:

- One requirement is one subject + one class + one district + N seats. A school needing Maths for Class 9 and Maths for Class 10 creates two requirements.
- The pipeline runs per `(requirement, teacher)` row, not per requirement.
- `source_count` is the total number of requests sent for the requirement; the service increments it.
- A valid `pincode` maps to `pincodes.district_id`; requirement create/update locks `district_id` to the resolved PIN district (same as school). `address` is the posting location (may differ from the school profile; multi-campus). Existing rows were backfilled from the owning school's `pincode`/`address` where present; rows without a PIN must supply one before save/open.
- No index on `school_id`, `status` or `district_id`. School dashboards and the admin kanban scan. See S-21.
- The school-verification migration adds an index on `(school_id, status)` to support owner draft reads; broader dashboard indexes remain S-21.
- A `draft` row is visible only to its owning school. Admin list/detail queries must exclude `draft`; publishing moves it to `open`.
- No `created_by`, `closed_at` or `closed_by`; requirement status changes have no actor or timestamp beyond `updated_at`. See S-29.
- No CHECK prevents a closed requirement from receiving a new pipeline row; service-only.
- `experience_required` and `hiring_type` remain nullable `TEXT` in PostgreSQL; create/update validation, required-field errors, inactive-option preservation, rename synchronisation and max lengths are service rules. Master option renames update matching requirement snapshots in the same transaction.

## 6. Pipeline

### 6.1 `requirement_teachers`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `requirement_id` | UUID | yes | — | FK `requirements(id)` `ON DELETE CASCADE`. Nullable; see S-04. |
| `teacher_id` | UUID | yes | — | FK `teachers(id)` `ON DELETE CASCADE`. Nullable; see S-04. |
| `response` | TEXT | yes | — | `yes`, `no`. |
| `responded_at` | TIMESTAMP | yes | — | — |
| `status` | TEXT | yes | `'sourced'` | 11 values below. |
| `expires_at` | TIMESTAMP | yes | — | 48h deadline when sent; NULL while sourced or after response. |
| `reason` | TEXT | yes | — | Rejection/departure reason. |
| `reason_source` | TEXT | yes | — | `teacher`, `school`, `admin`. |
| `rejected_at` | TIMESTAMP | yes | — | — |
| `interview_date` | DATE | yes | — | — |
| `interview_time` | TIME | yes | — | — |
| `interview_mode` | TEXT | yes | — | `online`, `offline`. |
| `interview_status` | TEXT | yes | — | `scheduled`, `completed`, `no_show`. |
| `interview_notes` | TEXT | yes | — | Nullable notes persisted by schedule-interview (8.17). |
| `interview_feedback` | TEXT | yes | — | Nullable feedback persisted by complete-interview (8.18). |
| `joined_on` | DATE | yes | — | Set by mark-joined. |
| `salary_confirmed` | BOOLEAN | yes | `FALSE` | — |
| `salary_amount` | NUMERIC | yes | — | — |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |
| `short_code` | TEXT | yes | — | Unique. 6-character WhatsApp reply code; generated at send time. |

Status values: `sourced`, `sent`, `interested`, `sent_to_school`, `selected`, `interview_scheduled`, `interview_completed`, `final_selected`, `joined`, `rejected`, `expired`.

Constraints:

- CHECKs: `response`, `status`, `reason_source`, `interview_mode`, `interview_status`.
- `UNIQUE (requirement_id, teacher_id)`. Because both columns are nullable, multiple rows with NULLs are possible; see S-04.
- Unique: `short_code`.
- FKs: `requirement_id -> requirements(id) ON DELETE CASCADE`; `teacher_id -> teachers(id) ON DELETE CASCADE`.

Indexes:

- `idx_req_teacher_status` on `(requirement_id, status, response)`.
- `idx_req_teacher_expires` on `(status, expires_at)` for the 48h expiry job.
- No index on `teacher_id` alone. Teacher request lists scan. See S-21.

Notes:

- `POST /v1/admin/requests` creates the row directly in `sent`; the request delivery is the send. The 48h clock and expiry job therefore always apply.
- `sourced` is an optional admin pool entry and carries no `expires_at`.
- A teacher's YES/NO is stored in `response` as `yes`/`no`; `status` moves to `interested` on YES. Do not store "interested" in `response`.
- `short_code` is 6 characters from an unambiguous alphabet (no `O/0`, `I/1`, `S/5`). It is generated once at send; rows are never reused, so each `(requirement, teacher)` pair keeps one code. Collisions are retried, never silently accepted.
- One `(requirement, teacher)` pair has at most one row for its lifetime. 8.1 never reuses, updates or re-sends an existing row, including `rejected`, `expired` and `joined`; any repeat returns `409 ALREADY_REQUESTED`. Replacement must use a different teacher with no existing row for the requirement.
- Status is still overwritten in place; only `admin 8.22` status resync appends to `pipeline_status_history` when the status actually changes. Other transitions are not recorded in that table. See S-30.
- The database does not enforce transition legality, required fields per status, the 48h window, the 6-character alphabet, or the one-row-per-send semantics. All are service rules.

### 6.1a `pipeline_status_history`

Added by `20261223100000_pipeline_notes_history_notifications`.

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `requirement_teacher_id` | UUID | no | — | FK `requirement_teachers(id)` `ON DELETE CASCADE`. |
| `previous_status` | TEXT | yes | — | Old status when the admin resync changed it; nullable for a first observed state. |
| `new_status` | TEXT | no | — | Resulting status; same 11-value vocabulary as `requirement_teachers.status`. |
| `changed_by` | UUID | yes | — | FK `users(id)` `ON DELETE SET NULL`; authenticated admin actor for the resync. |
| `created_at` | TIMESTAMP(6) | no | `CURRENT_TIMESTAMP` | Append time. |

Constraints and indexes:

- `chk_pipeline_status_history_previous_status`: `previous_status` is NULL or one of the 11 pipeline statuses.
- `chk_pipeline_status_history_new_status`: `new_status` must be one of the 11 pipeline statuses.
- `idx_pipeline_status_history_row_created` on `(requirement_teacher_id, created_at DESC)` for newest-first history.
- `idx_pipeline_status_history_changed_by` on `(changed_by)`.

Notes:

- Rows are appended only by admin status resync (`POST /v1/admin/pipeline/{id}/resync-status`, 8.22) when the status differs from the stored value; a no-op resync writes no row.
- The table is intentionally not a full transition audit for teacher/school actions; see S-30.

### 6.2 `messages`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `teacher_id` | UUID | yes | — | FK `teachers(id)`. |
| `requirement_id` | UUID | yes | — | FK `requirements(id)`. |
| `requirement_teacher_id` | UUID | yes | — | FK `requirement_teachers(id)` `ON DELETE CASCADE`. Per-candidate thread when set. |
| `to_role` | TEXT | yes | — | `teacher`, `school`, `admin`. The reading side. |
| `sent_by` | UUID | yes | — | FK `users(id)`. The author. |
| `message_body` | TEXT | yes | — | — |
| `sent_at` | TIMESTAMP | yes | `NOW()` | — |
| `seen_at` | TIMESTAMP | yes | — | — |

Constraints: CHECK `to_role`.

Indexes:

- `idx_messages_thread` on `(requirement_teacher_id, sent_at)`.
- `idx_messages_requirement` on `(requirement_id, sent_at)`.

Notes:

- Thread scope is one candidate on one requirement when `requirement_teacher_id` is set. That is the normal case.
- `requirement_teacher_id = NULL` is a requirement-level thread, used for messages genuinely about the requirement (for example admin to school), not about one candidate.
- `to_role` is the audience, `sent_by` the author.
- All columns except `id` are nullable; `sent_at` has a default but an explicit NULL is still allowed. A row can have no teacher, no requirement, no thread, no audience, no author and no body. Service must validate; see S-20.
- `messages.requirement_id` references `requirements(id)` with no `ON DELETE` action. A requirement with messages cannot be hard-deleted, even though `requirement_teachers` cascades. See S-20.
- `messages` is chat, not the notification outbox. It has no channel, delivery status or read state per recipient. In-app notifications are `notification_logs`, not `messages`.

### 6.3 Pipeline relationship chain

`schools 1 -> N requirements 1 -> N requirement_teachers N <- 1 teachers`

`requirement_teachers 1 -> N messages` (per candidate)

`requirement_teachers 1 -> 0..1 commissions` (unique `requirement_id, teacher_id`)

## 7. OTP

### 7.1 `otp_logs`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `user_id` | UUID | yes | — | FK `users(id)`. Nullable. |
| `channel` | TEXT | yes | `'whatsapp'` | Only `whatsapp`. |
| `otp` | TEXT | yes | — | Plaintext in v9; the S-07 pre-launch migration replaces it with `otp_hash`. |
| `expires_at` | TIMESTAMP | yes | — | 10-minute expiry is service-set. |
| `verified` | BOOLEAN | yes | `FALSE` | — |

Constraints: CHECK `channel IN ('whatsapp')`.

Notes:

- This table is WhatsApp OTP only. There is no email OTP; email verification, password reset and admin invites use `auth_tokens` and the auth email templates.
- WhatsApp OTP verifies the mobile for the WhatsApp channel and sets `users.whatsapp_verified`; it is not a login channel.
- The documented rate limits are 3 verify attempts per hour and 5 per day per mobile, with a 60-second resend cooldown. v9 has no `created_at`; the S-07 pre-launch migration adds it with a `(user_id, created_at)` index, so the limits are computed from this table.
- v9 has no index on `user_id` or `expires_at`; the S-07 migration adds `(user_id, created_at)`.
- `otp` is stored as plaintext TEXT in v9. The S-07 pre-launch migration adds `otp_hash` (salted `scrypt`) and `kind` (`issued`/`verify_attempt`), retains rows 48 hours for rate evidence, and purges by `created_at`.
- v9 has no attempt counter or purpose column; S-07 adds `kind` for issued and verify-attempt rows.

## 8. Notifications

### 8.1 `notification_templates`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `"key"` | TEXT | no | — | Logical template key. Quoted identifier. |
| `channel` | TEXT | no | — | `whatsapp`, `email`, `in_app`. |
| `subject` | TEXT | yes | — | Email subject; NULL for WhatsApp/in-app. |
| `body` | TEXT | no | — | Template body with placeholders. |
| `is_active` | BOOLEAN | yes | `TRUE` | — |
| `provider` | TEXT | no | `'meta'` | `meta`, `resend`, `internal`. Set per channel in the seed. |
| `provider_ref` | TEXT | yes | — | Meta template name submitted/approved. Not a per-send ID. |
| `approval_status` | TEXT | no | `'draft'` | `draft`, `pending`, `approved`, `rejected`, `not_required`. |
| `rejection_reason` | TEXT | yes | — | Required when rejected. |
| `reviewed_at` | TIMESTAMP | yes | — | Required when approved. |

Constraints:

- `UNIQUE ("key", channel)`.
- `chk_template_approval_recorded`: rejected requires `rejection_reason`.
- `chk_template_approved_reviewed`: approved requires `reviewed_at`.
- `chk_template_approval_channel`: a `whatsapp` row cannot be `not_required`.
- `idx_template_approval` on `("key", approval_status)`.

Notes:

- Every notification template row must be active for its channel to send; the outbox applies role/type channel settings for non-protected keys and does not fall back automatically to another channel.
- Email and in-app template rows are `not_required`. Email requires an active template with non-empty `subject` and `body`; in-app requires an active template with non-empty `body`; WhatsApp requires an active template with `approval_status = approved`.
- `provider` is set per channel in the seed: `meta` for WhatsApp, `resend` for email, `internal` for in-app. Do not rely on the column default for non-WhatsApp rows.
- The schema has no `language`, `category` (Meta marketing/utility/authentication), structured components (header/footer/buttons) or `reviewed_by`. These are needed for a real Meta submission/audit; see S-09 and S-13.
- No CHECK validates placeholder names in `body`; `MESSAGES.md` owns the variable contract.

### 8.2 `notification_logs`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `user_id` | UUID | yes | — | FK `users(id)`. |
| `channel` | TEXT | no | — | `whatsapp`, `email`, `in_app`. |
| `template_key` | TEXT | yes | — | Logical key; nullable for ad-hoc sends. |
| `to_address` | TEXT | no | — | Destination. See the in-app note below. |
| `payload` | JSONB | yes | — | Rendered variables/content snapshot. |
| `status` | TEXT | yes | `'pending'` | `pending`, `sent`, `delivered`, `failed`, `cancelled`. |
| `attempts` | INT | yes | `0` | Worker passes; no non-negative check. |
| `provider_ref` | TEXT | yes | — | Per-send provider ID (Meta message ID / Resend ID). |
| `error_message` | TEXT | yes | — | Truncate before writing. |
| `sent_at` | TIMESTAMP | yes | — | — |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |
| `entity_ref` | TEXT | yes | — | Per-send scoped key for idempotency. |
| `locked_until` | TIMESTAMP | yes | — | Added by the notification-management migration; worker claim lease (S-08). |
| `read_at` | TIMESTAMP | yes | — | Added by `20261225130000_notification_history_read_state`; when the recipient marked an eligible in-app row read. |

Constraints:

- Composite FK `(template_key, channel) -> notification_templates("key", channel)`. A template row must exist for the key+channel, including `in_app`.
- `idx_notification_logs_pending` on `(status, created_at)` where `status = 'pending'`, for backward-compatible pending scans.
- `idx_notification_logs_claimable` on `(status, created_at)` where `status = 'pending' AND locked_until IS NULL`, added by the notification-management migration for the drain.
- `idx_notification_logs_provider_ref` on `(provider_ref)` for webhook matching, added by the notification-management migration.
- `idx_notification_logs_status` on `(status, created_at)`.
- `idx_notification_logs_user_created` on `(user_id, created_at DESC)` for own in-app history.
- `idx_notification_logs_created` on `(created_at DESC)` for the admin delivery log.
- `uq_notification_idempotency` unique partial index on `(template_key, channel, entity_ref)` where `entity_ref IS NOT NULL`.

Notes:

- This table is both the transactional outbox and the delivery audit. A business action inserts a `pending` row inside its own transaction; a worker drains it. No endpoint blocks on Meta or Resend.
- `entity_ref` is a per-send scoped key, not a bare entity id:
  - one-shot: `<entity_id>` (for example an invoice id)
  - repeating: `<entity_id>:<bucket>` (for example an invoice id plus a date bucket for daily reminders)
  - strike warnings: `<strike_id>`
  - pipeline notifications: `teacher_selected` uses `<requirement_teacher_id>`; `admin_interview_no_show` uses `<requirement_teacher_id>:no_show:<admin_id>`, one per active admin
  - NULL means an ad-hoc send and is excluded from the unique index.
- `notification_logs.status` has no `processing` value. The `locked_until` lease is set on claim and cleared in the same worker transaction; an expired lease is reclaimable. Manual email retry clears `locked_until` when it requeues the same row.
- `to_address` is NOT NULL even for `in_app`. The convention is the recipient `users.id` rendered as text (documented in `API.md` §10).
- `notification_logs(user_id, created_at DESC)` supports own in-app history; `notification_logs(created_at DESC)` supports the admin delivery log. The notification-management migration adds both indexes.
- `notification_channel_settings` controls whether non-protected sends for a role/type/channel proceed. The worker cancels a pending row before the provider call with `status = cancelled` and truncated `error_message = 'Channel disabled for role.'`; it never inserts an alternate channel row. Protected keys ignore these settings.
- `read_at` records in-app read/unread state for own-history endpoints 10.1/10.1a/10.1b; 10.1 counts eligible rows with `read_at IS NULL` as unread. It is unrelated to delivery status. There is no `delivered_at` or `dismissed_at`; a `delivered` row has no distinct delivery timestamp. See S-28.
- `payload` is the per-send content snapshot. It may contain PII; treat it as sensitive and never return it from the admin or own-history projections.

### 8.3 `notification_channel_settings`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `role` | TEXT | no | — | CHECK `role IN ('admin','teacher','school')`. |
| `template_key` | TEXT | no | `''` | Empty string is the role-level default row; otherwise a notification type key. |
| `channel` | TEXT | no | — | CHECK `channel IN ('email','in_app','whatsapp')`. |
| `is_enabled` | BOOLEAN | no | `TRUE` | Role/type channel switch. |
| `updated_at` | TIMESTAMP(6) | no | `CURRENT_TIMESTAMP` | Set by the service on every update. |

Constraints and notes:

- `UNIQUE (role, template_key, channel)`; index `idx_notification_channel_settings_role_template` on `(role, template_key)`.
- `20261222130000_notification_management_core` seeded nine role/channel rows (`template_key = ''`): `admin`, `teacher`, `school` x `email`, `in_app`, `whatsapp`, all enabled.
- `20261222160000_notification_type_settings` added `template_key`, dropped the old `(role, channel)` unique index, and seeded per-type rows for 27 role/type pairs x 3 channels. `20261223100000_pipeline_notes_history_notifications` added two more pairs (`teacher`/`teacher_selected` and `admin`/`admin_interview_no_show`) x 3 channels. The current schema has 96 rows: 9 role defaults plus 87 per-type rows.
- `channel` is closed to `email`, `in_app`, `whatsapp` in this slice; web push and SMS require a later migration.
- Five protected keys ignore these settings: `otp_verification`, `auth_verify_email`, `auth_reset_password`, `auth_admin_invite` and `school_contact_verify`.
- Resolution for a non-protected key uses the specific `(role, template_key, channel)` row, falling back to the role default `(role, '', channel)` row when no per-type row exists.
- No user, template, actor or audit column; setting changes log the acting admin in the application log.
- Some per-type setting rows exist even where no template row exists for that channel; template availability is derived from live template state, not from settings existence.

### 8.4 `email_delivery_settings`

Singleton global transactional email configuration added by `20261223090000_email_delivery_settings`.

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | INTEGER | no | `1` | PK; CHECK `id = 1` enforces one row. |
| `provider` | TEXT | no | `'resend'` | CHECK `provider IN ('resend','ses')`. |
| `from_address` | TEXT | yes | — | Sender `From` header; falls back to `EMAIL_FROM` in the service. |
| `resend_api_key` | TEXT | yes | — | AES-256-GCM encrypted value (`enc:v1:` prefix). |
| `ses_region` | TEXT | yes | — | AWS region such as `ap-south-1`; no env fallback. |
| `ses_access_key_id` | TEXT | yes | — | AES-256-GCM encrypted value. |
| `ses_secret_access_key` | TEXT | yes | — | AES-256-GCM encrypted value. |
| `updated_by` | TEXT | yes | — | Admin `users.id` string recorded by the service; no FK. |
| `updated_at` | TIMESTAMP(6) | no | `CURRENT_TIMESTAMP` | Set by the service on update. |
| `created_at` | TIMESTAMP(6) | no | `CURRENT_TIMESTAMP` | Row creation time. |

Constraints and notes:

- No seed row. The API reads an absent row as provider `resend` with environment/default fields, and upserts `id = 1` on first save.
- Credentials are never stored in plaintext by the API; they are encrypted with `EMAIL_CREDENTIALS_KEY` (or the documented fallback key) and masked on read.
- `from_address` and `resend_api_key` may fall back to `EMAIL_FROM` and `RESEND_API_KEY`; SES values are database-only.
- An absent or unconfigured active provider does not block business writes: the outbox leaves email rows `pending` and makes no provider call.
- Changing/rotating the encryption key without re-entering credentials makes old encrypted values unreadable; there is no key-version column.

### 8.5 Template seed counts

- Baseline `apps/api/prisma/seed.sql` v8 seeds **15 keys / 40 rows** across `whatsapp`, `email` and `in_app`; `0003_auth_templates` adds `auth_verify_email`, `auth_reset_password` and `auth_admin_invite` for **18 keys / 43 rows**; `0008_onboarding_improvements` adds `teacher_approved` and `teacher_rejected` (email + in_app) for **20 keys / 47 rows**; school verification adds `admin_school_submitted` (email + in_app) and `school_contact_verify` (email) for **22 keys / 50 rows**; `20261222120000_school_interview_response_template` adds `school_interview_response` (email + in_app) for **23 keys / 52 rows**; `20261223100000_pipeline_notes_history_notifications` adds `teacher_selected` and `admin_interview_no_show` (each email + in_app) for **25 keys / 56 rows** (11 WhatsApp, 24 email, 21 in_app).
- The SQL comment saying "All 13 keys" is stale. Use 25/56 as the target after all migrations.
- WhatsApp rows are seeded `draft`; only an admin review can set `approved`. Email and in-app rows are `not_required`.
- `school_invoice_reminder` is a tombstone: never seed it, never send it. The school pays nothing.
- `otp_verification` email is not used for auth. WhatsApp OTP verifies mobile; email verification/password reset use the three dedicated auth email keys.
- `teacher_payment_received` is the payment receipt key; `entity_ref` is the invoice id, so a corrected re-entry reuses the key rather than sending a second receipt.
- `school_verification_result` is email + in-app only; it is not a Meta template.

## 9. Money and terms

### 9.1 `commissions`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `requirement_id` | UUID | no | — | FK `requirements(id)`. |
| `teacher_id` | UUID | no | — | FK `teachers(id)`. |
| `school_id` | UUID | yes | — | FK `schools(id)`. |
| `payer_role` | TEXT | no | `'teacher'` | `teacher`, `school`. `school` only on historical rows. |
| `total_salary` | NUMERIC | no | — | First-month gross salary. No positive check. |
| `commission_rate` | NUMERIC | no | — | 30-50. **No default**; must be the accepted rate. |
| `commission_amount` | NUMERIC | no | — | No positive or formula check. |
| `min_commission` | NUMERIC | yes | `6000` | Floor; nullable and no `>= 6000` check. See S-16. |
| `status` | TEXT | yes | `'pending'` | `pending`, `confirmed`, `invoiced`, `paid`, `cancelled`. |
| `first_salary_received` | BOOLEAN | yes | `FALSE` | Eligibility input 1. |
| `first_salary_amount` | NUMERIC | yes | — | — |
| `first_salary_date` | DATE | yes | — | — |
| `first_salary_recorded_by` | UUID | yes | — | FK `users(id)`. |
| `first_salary_recorded_at` | TIMESTAMP | yes | — | — |
| `retention_period_completed` | BOOLEAN | yes | `FALSE` | Eligibility input 2. |
| `retention_completed_at` | TIMESTAMP | yes | — | — |
| `commission_eligible` | BOOLEAN | yes (generated) | — | `GENERATED ALWAYS AS (first_salary_received AND retention_period_completed) STORED`. |
| `confirmed_at` | TIMESTAMP | yes | — | — |
| `confirmed_by` | UUID | yes | — | FK `users(id)`. |
| `payment_date` | DATE | yes | — | Informational mirror; the invoice is the system of record. |
| `payment_mode` | TEXT | yes | — | `cash`, `upi`, `bank_transfer`, `cheque`. |
| `transaction_ref` | TEXT | yes | — | — |
| `verified_by` | UUID | yes | — | FK `users(id)`. |
| `verified_at` | TIMESTAMP | yes | — | — |
| `joined_at` | TIMESTAMP | yes | — | — |
| `invoiced_at` | TIMESTAMP | yes | — | — |
| `notes` | TEXT | yes | — | — |
| `cancel_reason` | TEXT | yes | — | — |
| `cancelled_at` | TIMESTAMP | yes | — | — |
| `cancelled_by` | UUID | yes | — | FK `users(id)`. |
| `left_before_first_salary` | BOOLEAN | yes | `FALSE` | Teacher left before first salary; owes nothing. |
| `no_commission_reason` | TEXT | yes | — | — |
| `tax_treatment` | TEXT | yes | — | Undecided; D2. |
| `months_retained` | INT | yes | — | Flywheel. |
| `teacher_still_active` | BOOLEAN | yes | — | Flywheel. |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |
| `updated_at` | TIMESTAMP | yes | — | Not auto-updated. |
| `agreement_acceptance_id` | UUID | yes | — | FK `teacher_agreement_acceptances(id)`, added by `ALTER TABLE`. Nullable; see S-03. |

Constraints:

- `UNIQUE (requirement_id, teacher_id)`: one commission per placement.
- CHECK: `payer_role`, `commission_rate BETWEEN 30 AND 50`, `status`.
- `chk_no_pay_without_first_salary`: `status <> 'paid' OR first_salary_received`.
- `chk_confirmed_requires_timestamp`: `status <> 'confirmed' OR confirmed_at IS NOT NULL`.
- `chk_cancelled_before_first_salary_owes_nothing`: `status <> 'cancelled' OR NOT first_salary_received OR invoiced_at IS NULL`.
- FKs: `requirement_id -> requirements(id)`; `teacher_id -> teachers(id)`; `school_id -> schools(id)`; `first_salary_recorded_by`, `confirmed_by`, `cancelled_by`, `verified_by -> users(id)`; `agreement_acceptance_id -> teacher_agreement_acceptances(id)`.
- Indexes: `idx_commission_teacher` on `teacher_id`; `idx_commission_eligibility` on `(commission_eligible, status)`.

Notes:

- The teacher pays. The school is never charged and holds no receivable. `payer_role = 'school'` appears only on historical rows created before the payer switch; never write it for a new row.
- A commission is created `pending` at mark-joined but is not payable. Eligibility requires BOTH `first_salary_received` AND `retention_period_completed` (30 days). `commission_eligible` is the derived gate.
- `commission_rate` is NOT NULL with no default. The service must copy the rate the teacher actually accepted (`teacher_agreement_acceptances.commission_rate_shown`) at mark-joined, or the INSERT fails loudly. There is no safe default.
- `commission_amount = GREATEST(ROUND(total_salary * commission_rate / 100), min_commission)` is service-computed. `ROUND` with no scale rounds to whole rupees. Confirm this is intended.
- `agreement_acceptance_id` is nullable and is not checked against `teacher_id`. The service must require an acceptance, verify it belongs to the teacher, and verify the rate. See S-03.
- No CHECK ties `status = 'confirmed'` to `commission_eligible`. No CHECK ties `status = 'invoiced'` to an invoice or `status = 'paid'` to a paid invoice. Service-only; see S-15.
- No CHECK requires `cancel_reason`, `cancelled_at` or `cancelled_by` when `status = 'cancelled'`; no CHECK requires `no_commission_reason` when `left_before_first_salary = TRUE`. Service-only; see S-16.
- `chk_cancelled_before_first_salary_owes_nothing` blocks a direct cancel once the commission is invoiced and the first salary was received. Cancelling the invoice does not clear `commissions.invoiced_at`, so the commission remains blocked from direct cancellation. `API.md` must define whether a cancelled invoice leaves the commission at `invoiced` or returns it to `confirmed`; v9 does not encode that transition.
- `first_salary_received` and `retention_period_completed` are nullable. Because the generated expression uses `AND`, a NULL input can make `commission_eligible` NULL. See S-15.

### 9.2 `invoices`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `invoice_number` | TEXT | no | — | Unique. System-generated; format check below. |
| `commission_id` | UUID | no | — | FK `commissions(id)`. |
| `teacher_id` | UUID | no | — | FK `teachers(id)`. |
| `amount` | NUMERIC | no | — | Positive. |
| `issued_at` | DATE | no | — | Calendar date printed on the bill. |
| `due_date` | DATE | no | — | The single due date in the system. |
| `tax_treatment` | TEXT | yes | — | Undecided; D2. |
| `status` | TEXT | yes | `'issued'` | `issued`, `paid`, `cancelled`. |
| `paid_at` | TIMESTAMP | yes | — | — |
| `payment_mode` | TEXT | yes | — | `cash`, `upi`, `bank_transfer`, `cheque`. |
| `transaction_ref` | TEXT | yes | — | — |
| `payment_proof_url` | TEXT | yes | — | Optional in v9. |
| `verified_by` | UUID | yes | — | FK `users(id)`. |
| `verified_at` | TIMESTAMP | yes | — | — |
| `cancel_reason` | TEXT | yes | — | No `cancelled_at` or `cancelled_by`. |
| `notes` | TEXT | yes | — | — |
| `created_at` | TIMESTAMP | yes | `NOW()` | — |
| `updated_at` | TIMESTAMP | yes | — | Not auto-updated. |

Constraints:

- `chk_invoice_number_format`: `invoice_number ~ '^RBM-INV-[0-9]{4}-[0-9]{6}$'`.
- `UNIQUE (invoice_number)`.
- `chk_invoice_paid_requires_verification`: `status <> 'paid' OR (paid_at IS NOT NULL AND payment_mode IS NOT NULL AND transaction_ref IS NOT NULL AND verified_by IS NOT NULL)`.
- `chk_invoice_amount_positive`: `amount > 0`.
- CHECK: `status`, `payment_mode`.
- `uq_invoice_active_per_commission` unique partial index on `commission_id` where `status <> 'cancelled'`.
- `idx_invoice_teacher` on `teacher_id`; `idx_invoice_due_date` on `(due_date, status)`.
- FKs: `commission_id -> commissions(id)`; `teacher_id -> teachers(id)`; `verified_by -> users(id)`.

Notes:

- The invoice is the payment record of truth and the only due date. `commissions.due_date` was removed in v6; reminders and overdue reporting run off `invoices.due_date`.
- Invoice numbers are system-generated in the service, not by a trigger. See §9.3.
- One active invoice per commission. A cancelled invoice is excluded, so a re-issue is possible. A retried request hits the partial unique index and returns the existing invoice.
- `status = 'paid'` requires the verification fields. The commission is marked paid only through a verified invoice payment; the commission table is an informational mirror.
- There is no CHECK that `due_date >= issued_at`, that `teacher_id` matches `commission.teacher_id`, or that `amount` equals `commission.commission_amount`. Service-only; see S-17.
- There is no CHECK requiring `cancel_reason` when `status = 'cancelled'`, and no `cancelled_at`/`cancelled_by`. See S-11.
- There is no `issued_by`; the system issues. No billing address, GSTIN, HSN/SAC, taxable amount, CGST/SGST/IGST, place of supply or credit-note table. See S-26 and D2.
- `payment_proof_url` is optional even for a paid invoice. If proof is mandatory, add a CHECK.

### 9.3 `invoice_number_counters`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `year` | INTEGER | no | — | PK. CHECK `year BETWEEN 2000 AND 2999`. |
| `last_seq` | INTEGER | no | — | CHECK `last_seq >= 1`. Highest sequence claimed for the year. |
| `updated_at` | TIMESTAMP | yes | `NOW()` | — |

No FKs. No `created_at`.

Number generation (service, one transaction):

1. `INSERT INTO invoice_number_counters (year, last_seq) VALUES (Y, 1) ON CONFLICT (year) DO UPDATE SET last_seq = invoice_number_counters.last_seq + 1 RETURNING last_seq;`
2. `INSERT INTO invoices (..., invoice_number, issued_at, ...) VALUES (..., 'RBM-INV-' || Y || '-' || lpad(seq::text, 6, '0'), ...);`

Properties:

- The year is the PK, so the per-year reset is structural; 2027 gets its own row starting at 1.
- `ON CONFLICT DO UPDATE` takes a row-level lock, so concurrent invoices serialise. The loser never reads the pre-increment value.
- The first invoice of a year is the plain INSERT path; `RETURNING` gives 1. One statement covers both cases.
- A rollback releases the claimed number with the invoice, so aborted invoices leave no gap. A gap in a committed series is normal; a duplicate is not.
- No trigger generates the number. API 9.6 must return the number it claimed in the same response.
- The format check is shape-only; it cannot know whether a sequence was skipped or reused. `UNIQUE` is the last line of defence.

### 9.4 `teacher_agreement_acceptances`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `teacher_id` | UUID | no | — | FK `teachers(id)` `ON DELETE CASCADE`. |
| `terms_version` | TEXT | no | — | The version the teacher accepted. |
| `commission_rate_shown` | NUMERIC | no | — | CHECK 30-50. The exact rate shown. |
| `min_commission_shown` | NUMERIC | no | — | The exact minimum shown; no `>= 6000` check. |
| `terms_text_snapshot` | TEXT | yes | — | The exact rendered terms; nullable in v9. See S-19. |
| `accepted_at` | TIMESTAMP | no | `NOW()` | — |
| `ip_address` | TEXT | yes | — | — |
| `user_agent` | TEXT | yes | — | — |
| `is_current` | BOOLEAN | yes | `TRUE` | At most one current per teacher. |
| `superseded_at` | TIMESTAMP | yes | — | — |

Constraints:

- `UNIQUE (teacher_id, terms_version)`: the same version accepted twice is a double-tap, not two acceptances.
- `uq_agreement_current_per_teacher` unique partial index on `teacher_id` where `is_current = TRUE`: at most one current acceptance per teacher.
- `chk_acceptance_rate_band`: `commission_rate_shown BETWEEN 30 AND 50`.

Notes:

- This table is the evidence, not a checkbox. It stores the exact version, rate, minimum, rendered text, timestamp, IP and user agent.
- Publishing a new version never rewrites an old acceptance. A teacher signed a specific text at a specific rate; that evidence survives every later publish.
- A teacher with no current accepted agreement cannot receive a request (`409 AGREEMENT_REQUIRED`).
- The accepted rate is the only rate the commission may use. `commissions.agreement_acceptance_id` records the acceptance (but is nullable; see S-03).
- No FK to `platform_settings.terms_version`; historical versions are not in `platform_settings`. That is intentional.
- No CHECK requires `terms_text_snapshot` when accepting, no CHECK requires `min_commission_shown >= 6000`, and no CHECK ties `is_current` to `superseded_at`. See S-19.
- No CHECK verifies that `commission_rate_shown` equals the platform's `commission_rate_applicable` at acceptance time. Service-only.

### 9.5 `platform_settings`

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | INTEGER | no | `1` | PK. CHECK `id = 1`; singleton. |
| `terms_version` | TEXT | no | — | The live version. |
| `commission_rate_min` | NUMERIC | no | `30` | CHECK `> 0`; not CHECK `>= 30`. |
| `commission_rate_max` | NUMERIC | no | `50` | — |
| `commission_rate_applicable` | NUMERIC | no | `40` | The rate quoted to every teacher who accepts this version. |
| `min_commission` | NUMERIC | no | `6000` | No `>= 6000` check. |
| `terms_text` | TEXT | no | — | Rendered terms text. |
| `published_by` | UUID | yes | — | FK `users(id)`. NULL only for the initial seeded version. |
| `published_at` | TIMESTAMP | no | `NOW()` | — |
| `updated_at` | TIMESTAMP | yes | `NOW()` | Not auto-updated. |

Constraints:

- `chk_platform_settings_singleton`: `id = 1`.
- `chk_terms_rate_band`: `commission_rate_min < commission_rate_max AND commission_rate_max <= 100`.
- `chk_terms_quoted_rate_in_band`: `commission_rate_applicable BETWEEN commission_rate_min AND commission_rate_max`.

Notes:

- One row only: the currently published terms version. Publishing is an admin API call that overwrites the row and bumps `terms_version`.
- History of published versions is not kept here; `teacher_agreement_acceptances` is the history, because each acceptance stored the exact version, rate, minimum and text.
- The 30-50% band and the INR 6,000 floor are not fully enforced here. The CHECK allows a band from just above 0 to 100 and a floor below 6,000. A publish request outside the commercial band is rejected by the service (`409 TERMS_BAND_INVALID`), not by the database. See S-14.
- `commission_rate_applicable` is the quoted rate, not a fallback. The rate actually used is whatever the teacher accepted and is copied to the commission.
- `published_by` is NULL for the initial seed row because it is installed by migration, not by a person. Every later publish should name the admin.

### 9.6 Money invariants summary

| Rule | Enforcement |
| --- | --- |
| Teacher pays; school owes INR 0 | `commissions.payer_role` default `teacher`; no school receivable table. Historical `school` rows only. |
| Commission rate is the accepted rate, 30-50% | `commission_rate NOT NULL`, CHECK 30-50, no default; acceptance evidence in `teacher_agreement_acceptances`; service copies it. |
| Commission amount formula | Service: `GREATEST(ROUND(total_salary * commission_rate / 100), min_commission)`. Not DB-enforced. |
| Commission eligible | Generated `first_salary_received AND retention_period_completed`. Nullable inputs can yield NULL. |
| No payment before first salary | `chk_no_pay_without_first_salary`. |
| Confirmed has a timestamp | `chk_confirmed_requires_timestamp`. |
| One commission per placement | `UNIQUE (requirement_id, teacher_id)`. |
| One active invoice per commission | Partial unique index where `status <> 'cancelled'`. |
| Invoice number shape | `chk_invoice_number_format` + `UNIQUE`. |
| Invoice paid has verification | `chk_invoice_paid_requires_verification`. |
| Invoice amount positive | `chk_invoice_amount_positive`. |
| Invoice due date is the only due date | `commissions.due_date` removed; `invoices.due_date` + `idx_invoice_due_date`. |
| Tax treatment | `tax_treatment` nullable on commissions and invoices; D2. |

### 9.7 Tax, GST/TDS and invoice completeness (D2)

`tax_treatment` is nullable and unset on both `commissions` and `invoices`. No code may require it. The first real invoice is blocked on the accountant's decision, not on the invoice-number format.

The current invoice table is a billing record, not a GST-compliant tax invoice. It lacks:

- teacher billing name/address and GSTIN (if applicable)
- place of supply
- HSN/SAC
- taxable amount and tax rate
- CGST/SGST/IGST split
- credit-note/refund table
- invoice line items

If the accountant requires any of these, add them in an additive migration and backfill before adding `NOT NULL`/CHECKs. Do not invent them in application code. See S-26 and S-27.

## 10. Relationships

| Parent | Child | Cardinality | Delete behaviour |
| --- | --- | --- | --- |
| `users` | `teachers` | 1 -> 0..1 | `ON DELETE CASCADE` via `teachers.user_id`. |
| `users` | `schools` | 1 -> 0..1 | `ON DELETE CASCADE` via `schools.user_id`. |
| `states` | `districts` | 1 -> N | `ON DELETE CASCADE`. |
| `districts` | `teacher_districts` | 1 -> N | `ON DELETE CASCADE`. |
| `districts` | `schools` | 1 -> N | `NO ACTION`. |
| `districts` | `requirements` | 1 -> N | `NO ACTION`. |
| `teachers` | `teacher_districts`, `teacher_subjects`, `teacher_classes`, `teacher_class_subjects`, `teacher_qualifications`, `teacher_documents`, `teacher_verification_history`, `teacher_strikes`, `teacher_agreement_acceptances` | 1 -> N | `ON DELETE CASCADE` where declared; see the table sections. |
| `class_subjects` | `teacher_class_subjects` | 1 -> N | `ON DELETE CASCADE` through the composite `(class_id, subject_id)` FK. |
| `teachers` | `requirement_teachers` | 1 -> N | `ON DELETE CASCADE`. |
| `teachers` | `commissions`, `invoices`, `messages` | 1 -> N | `NO ACTION`. A hard delete is blocked if rows exist. |
| `schools` | `requirements` | 1 -> N | `ON DELETE CASCADE`. |
| `requirements` | `requirement_teachers` | 1 -> N | `ON DELETE CASCADE`. |
| `requirements` | `commissions`, `messages` | 1 -> N | `NO ACTION`. A hard delete is blocked if rows exist. |
| `requirement_teachers` | `messages` | 1 -> N | `ON DELETE CASCADE` via `requirement_teacher_id`. |
| `requirement_teachers` | `pipeline_status_history` | 1 -> N | `ON DELETE CASCADE` via `requirement_teacher_id`. |
| `users` | `pipeline_status_history` | 1 -> N | `ON DELETE SET NULL` via `changed_by`; admin actor deleted leaves the history row. |
| `requirement_teachers` | `commissions` | 1 -> 0..1 | No FK to the pipeline row; unique `(requirement_id, teacher_id)` on commissions. |
| `commissions` | `invoices` | 1 -> 0..N | `NO ACTION`; one active invoice via partial unique index. |
| `users` | `notification_logs`, `otp_logs` | 1 -> N | `NO ACTION`. |
| `users` | `user_consents` | 1 -> N | `ON DELETE CASCADE` via `user_consents.user_id`. |
| `users` | `onboarding_events` | 1 -> N | `ON DELETE CASCADE` via `onboarding_events.user_id`. |
| `teachers` | `onboarding_events` | 1 -> N | `ON DELETE CASCADE` via nullable `onboarding_events.teacher_id`. |
| `legal_documents` | `user_consents` | 1 -> N | `NO ACTION`; a document version with evidence cannot be deleted. |
| `notification_templates` | `notification_logs` | 1 -> N | Composite FK on `("key", channel)`; `NO ACTION`. |
| `platform_settings` | `teacher_agreement_acceptances` | 1 -> N (logical) | No FK; linked by `terms_version`. |
| `users` | audit actor columns | 1 -> N | `NO ACTION` on `approved_by`, `verified_by`, `cancelled_by`, etc. |

Delete notes:

- There is no hard-delete endpoint. Teacher deletion is soft (`is_deleted`, `deleted_at`). School deletion is a block (`is_active = FALSE`). Requirement deletion is a close (`status = 'closed'`).
- If a purge is ever implemented, order matters: commissions and invoices block teacher/requirement deletes; messages with `requirement_id` block requirement deletes; audit actor FKs block user deletes.
- Master data in use cannot be deleted because child FKs are `NO ACTION`.

## 11. Database-enforced invariants

These are the constraints the database actually enforces. Do not re-implement them as weaker application checks; do not weaken them in a migration.

| Invariant | Mechanism |
| --- | --- |
| Every user has a unique lower-cased login email | `uq_users_email_lower UNIQUE (lower(email))`. |
| One refresh token hash per session | `auth_sessions_refresh_hash_key UNIQUE (refresh_token_hash)`. |
| One auth token hash per token row | `auth_tokens_token_hash_key UNIQUE (token_hash)`. |
| One version per legal document type | `legal_documents_document_type_version_key UNIQUE (document_type, version)`. |
| One consent per user and legal document | `user_consents_user_id_legal_document_id_key UNIQUE (user_id, legal_document_id)`. |
| One mobile per user, if set | `users.mobile UNIQUE`. |
| One pending mobile per user, if set | `users.pending_mobile UNIQUE`. |
| One current document per teacher and type | `uq_teacher_document_current` partial unique index. |
| One teacher profile per user | `teachers.user_id UNIQUE`. |
| One school profile per user | `schools.user_id UNIQUE`. |
| Teacher and school codes are unique | `teachers.teacher_code`, `schools.school_code`. |
| Role and status vocabularies | CHECKs on `users.role`, `users.account_status`, `teachers.approval_status`, `teachers.account_status`, `schools.approval_status`, `requirements.status`, `requirement_teachers.status`, `commissions.status`, `invoices.status`, `notification_logs.status`, `teacher_documents.verification_status`, `notification_templates.approval_status`. |
| Class-subject mapping is unique | Composite PK on `class_subjects`. |
| A teacher-district pair is unique | `UNIQUE (teacher_id, district_id)`. |
| A teacher-subject and teacher-class pair is unique | Composite PKs on `teacher_subjects`, `teacher_classes`. |
| A teacher class-subject pair is unique and valid | Composite PK and composite FK on `teacher_class_subjects`. |
| One pipeline row per requirement and teacher | `UNIQUE (requirement_id, teacher_id)` on `requirement_teachers` (nullable caveat S-04). |
| One commission per requirement and teacher | `UNIQUE (requirement_id, teacher_id)` on `commissions`. |
| Commission rate is 30-50 and never defaulted | `commission_rate NOT NULL`, CHECK 30-50, no default. |
| Commission eligibility is derived | `commission_eligible GENERATED ... STORED`. |
| No paid commission without first salary | `chk_no_pay_without_first_salary`. |
| Confirmed commission has a timestamp | `chk_confirmed_requires_timestamp`. |
| Cancel-before-first-salary guard | `chk_cancelled_before_first_salary_owes_nothing`. |
| Invoice number shape and uniqueness | `chk_invoice_number_format`, `UNIQUE (invoice_number)`. |
| One active invoice per commission | `uq_invoice_active_per_commission`. |
| Paid invoice has verification fields | `chk_invoice_paid_requires_verification`. |
| Invoice amount is positive | `chk_invoice_amount_positive`. |
| Invoice counter year and sequence | `year` PK CHECK 2000-2999, `last_seq >= 1`. |
| Accepted rate is 30-50 | `chk_acceptance_rate_band`. |
| One acceptance per teacher per version | `UNIQUE (teacher_id, terms_version)`. |
| One current acceptance per teacher | `uq_agreement_current_per_teacher`. |
| One live terms version | `chk_platform_settings_singleton`. |
| Quoted rate is inside the promised band | `chk_terms_rate_band`, `chk_terms_quoted_rate_in_band`. |
| Template key+channel is unique | `UNIQUE ("key", channel)`. |
| Rejected template has a reason | `chk_template_approval_recorded`. |
| Approved template has a review timestamp | `chk_template_approved_reviewed`. |
| WhatsApp template cannot be `not_required` | `chk_template_approval_channel`. |
| A notification send is idempotent per scoped key | `uq_notification_idempotency` partial unique index. |
| One channel setting per role, type and channel | `uq_notification_channel_settings_role_template_channel` UNIQUE on `(role, template_key, channel)`, with role/channel CHECKs. |
| Pipeline history statuses are valid | `chk_pipeline_status_history_previous_status` (NULL or 11 values) and `chk_pipeline_status_history_new_status`. |
| A system strike still carries evidence | `chk_strike_has_actor_or_reason`. |
| OTP channel is WhatsApp only | `otp_logs.channel` CHECK. |
| Document types are from the allowed list | `teacher_documents.document_type` CHECK. |
| Legal document types are terms or privacy | `legal_documents_document_type_check`. |
| School types are active master rows | `schools.school_type_id` FK plus API active checks; no `school_type` CHECK remains. |
| Pipeline response is YES/NO | `requirement_teachers.response` CHECK. |
| Interview mode/status vocabularies | `requirement_teachers.interview_mode`, `interview_status` CHECKs. |

Not enforced by the database (service-only): transition legality, required fields per status, 48h expiry, 6-character short-code alphabet, one send per request, 1-10 districts, 3-strike ban threshold, strike-count sync, 30-day retention, commission formula, acceptance belongs to teacher, invoice amount/teacher consistency, tax treatment, and all school/teacher projections.

## 12. Indexes

### 12.1 Explicit indexes

| Index | Table | Columns | Purpose |
| --- | --- | --- | --- |
| `uq_users_email_lower` | `users` | `lower(email)` | Login lookup; one account per normalised email. |
| `idx_auth_sessions_user` | `auth_sessions` | `user_id, expires_at` | Active-session lookup and revocation. |
| `idx_auth_sessions_family` | `auth_sessions` | `family_id` | Refresh-family reuse detection. |
| `idx_auth_tokens_user_kind` | `auth_tokens` | `user_id, kind, expires_at` | Verification/reset/invite lookup and cleanup. |
| `idx_legal_documents_current` | `legal_documents` | `document_type, effective_at DESC` | Current terms/privacy lookup. |
| `idx_user_consents_user` | `user_consents` | `user_id` | Consent history by user. |
| `idx_user_consents_document` | `user_consents` | `legal_document_id` | Consent evidence by document version. |
| `idx_school_approval` | `schools` | `approval_status` WHERE `approval_status = 'pending'` | Admin pending-verification queue. |
| `idx_messages_thread` | `messages` | `requirement_teacher_id, sent_at` | Per-candidate thread reads. |
| `idx_messages_requirement` | `messages` | `requirement_id, sent_at` | Requirement-level thread reads. |
| `idx_template_approval` | `notification_templates` | `"key", approval_status` | Template approval lookup. |
| `idx_notification_logs_pending` | `notification_logs` | `status, created_at` WHERE `status = 'pending'` | Legacy pending outbox scan. |
| `idx_notification_logs_claimable` | `notification_logs` | `status, created_at` WHERE `status = 'pending' AND locked_until IS NULL` | S-08 claimable outbox drain. |
| `idx_notification_logs_provider_ref` | `notification_logs` | `provider_ref` | Webhook callback matching. |
| `idx_notification_logs_status` | `notification_logs` | `status, created_at` | Status reporting. |
| `idx_notification_logs_user_created` | `notification_logs` | `user_id, created_at DESC` | Own in-app notification history (S-10). |
| `idx_notification_logs_created` | `notification_logs` | `created_at DESC` | Admin delivery log ordering. |
| `uq_notification_idempotency` | `notification_logs` | `template_key, channel, entity_ref` WHERE `entity_ref IS NOT NULL` | Per-send idempotency. |
| `uq_notification_channel_settings_role_template_channel` | `notification_channel_settings` | `role, template_key, channel` | One setting per role, key and channel (empty `template_key` is the role default). |
| `idx_notification_channel_settings_role_template` | `notification_channel_settings` | `role, template_key` | Lookup by role/type settings. |
| `idx_pipeline_status_history_row_created` | `pipeline_status_history` | `requirement_teacher_id, created_at DESC` | Newest-first status-resync history. |
| `idx_pipeline_status_history_changed_by` | `pipeline_status_history` | `changed_by` | Admin actor lookup. |
| `idx_commission_teacher` | `commissions` | `teacher_id` | Teacher commission list. |
| `idx_commission_eligibility` | `commissions` | `commission_eligible, status` | Eligibility queue. |
| `uq_invoice_active_per_commission` | `invoices` | `commission_id` WHERE `status <> 'cancelled'` | One active invoice per commission. |
| `idx_invoice_teacher` | `invoices` | `teacher_id` | Teacher invoice list. |
| `idx_invoice_due_date` | `invoices` | `due_date, status` | Overdue reminders. |
| `uq_agreement_current_per_teacher` | `teacher_agreement_acceptances` | `teacher_id` WHERE `is_current = TRUE` | One current acceptance. |
| `idx_teacher_district` | `teacher_districts` | `district_id` | District -> teachers. |
| `idx_req_teacher_status` | `requirement_teachers` | `requirement_id, status, response` | Requirement pipeline panel. |
| `idx_req_teacher_expires` | `requirement_teachers` | `status, expires_at` | 48h expiry job. |
| `idx_teacher_subject` | `teacher_subjects` | `subject_id` | Subject -> teachers. |
| `idx_teacher_class` | `teacher_classes` | `class_id` | Class -> teachers. |
| `idx_teacher_class_subject_pair` | `teacher_class_subjects` | `class_id, subject_id` | Exact pair -> teachers. |
| `idx_teacher_class_subject_subject` | `teacher_class_subjects` | `subject_id` | Subject -> teachers. |
| `idx_teacher_review_queue` | `teachers` | `approval_status, submitted_for_review_at` WHERE `approval_status = 'pending'` | Oldest-pending admin queue and SLA filter. |
| `uq_teacher_document_current` | `teacher_documents` | `teacher_id, document_type` WHERE `is_current = TRUE` | One current document per type. |
| `idx_teacher_documents_teacher` | `teacher_documents` | `teacher_id, uploaded_at DESC` | Teacher document list and admin detail. |
| `idx_onboarding_events_name` | `onboarding_events` | `event_name, created_at` | Funnel aggregation by event. |
| `idx_onboarding_events_user` | `onboarding_events` | `user_id, created_at` | Per-user onboarding trace. |
| `idx_onboarding_events_teacher` | `onboarding_events` | `teacher_id, created_at` | Per-teacher onboarding trace. |

Plus implicit indexes for every PK and UNIQUE constraint.

### 12.2 Index gaps

These are not blockers at pilot scale but will show up as sequential scans. See S-21.

| Missing index | Query it would serve |
| --- | --- |
| `requirements(school_id, status, created_at)` | School dashboard requirement list. |
| `requirements(status, district_id, created_at)` | Admin kanban / matching by district. |
| `requirement_teachers(teacher_id, status, created_at)` | Teacher request list. The unique `(requirement_id, teacher_id)` does not help a teacher-only lookup. |
| `teachers(is_banned, is_deleted)` | Admin all-status pool filters outside the pending queue. |
| `teacher_strikes(teacher_id, created_at)` | Strike count/history. |
| `teacher_verification_history(teacher_id, created_at)` | Approval history. |
| `teacher_qualifications(teacher_id)` | Profile read. |
| `otp_logs(user_id, created_at)` / `otp_logs(expires_at)` | OTP verify/rate-limit and cleanup. `created_at` is missing entirely. |
| `messages(seen_at)` / `messages(to_role)` | Unread counts, if added. |
| `class_subjects(subject_id)` | Subject -> classes. Low volume. |
| `schools(district_id)` | School search. Low volume. |
| `subjects.name` / `classes.name` uniqueness | Duplicate master data prevention. Not an index gap alone; a data rule. |

## 13. State values stored

The database stores these values and rejects anything else. It does not enforce transition order. Transition rules live in `API.md` and `PIPELINE.md`.

| Field | Allowed values | Default | Notes |
| --- | --- | --- | --- |
| `users.role` | `teacher`, `school`, `admin` | — | `admin` is invite-only. |
| `users.account_status` | `draft`, `inactive`, `active`, `suspended` | `draft` | Cross-role account state. |
| `teachers.approval_status` | `draft`, `pending`, `approved`, `rejected` | `draft` | Manual review. |
| `teachers.account_status` | `inactive`, `active`, `suspended` | `inactive` | Teacher account state. |
| `schools.approval_status` | `draft`, `pending`, `approved`, `rejected` | `draft` | Gates sourcing. |
| `requirements.status` | `open`, `on_hold`, `closed` | `open` | — |
| `requirement_teachers.response` | `yes`, `no` | — | Teacher's answer. |
| `requirement_teachers.status` | `sourced`, `sent`, `interested`, `sent_to_school`, `selected`, `interview_scheduled`, `interview_completed`, `final_selected`, `joined`, `rejected`, `expired` | `sourced` | 11 pipeline states. |
| `requirement_teachers.reason_source` | `teacher`, `school`, `admin` | — | Derived from the acting role. |
| `requirement_teachers.interview_mode` | `online`, `offline` | — | — |
| `requirement_teachers.interview_status` | `scheduled`, `completed`, `no_show` | — | — |
| `commissions.payer_role` | `teacher`, `school` | `teacher` | `school` historical only. |
| `commissions.status` | `pending`, `confirmed`, `invoiced`, `paid`, `cancelled` | `pending` | `eligible` is not a status. |
| `commissions.payment_mode` | `cash`, `upi`, `bank_transfer`, `cheque` | — | — |
| `invoices.status` | `issued`, `paid`, `cancelled` | `issued` | — |
| `invoices.payment_mode` | `cash`, `upi`, `bank_transfer`, `cheque` | — | — |
| `notification_templates.channel` | `whatsapp`, `email`, `in_app` | — | — |
| `notification_templates.provider` | `meta`, `resend`, `internal` | `meta` | Set per channel in seed. |
| `notification_templates.approval_status` | `draft`, `pending`, `approved`, `rejected`, `not_required` | `draft` | WhatsApp cannot be `not_required`. |
| `notification_logs.channel` | `whatsapp`, `email`, `in_app` | — | — |
| `notification_logs.status` | `pending`, `sent`, `delivered`, `failed`, `cancelled` | `pending` | No `processing` state. |
| `notification_channel_settings.role` | `admin`, `teacher`, `school` | — | Role-level settings only. |
| `notification_channel_settings.channel` | `email`, `in_app`, `whatsapp` | — | Web push/SMS excluded from this slice. |
| `email_delivery_settings.provider` | `resend`, `ses` | `resend` | Global transactional email provider. |
| `email_delivery_settings.id` | `1` only | `1` | Singleton CHECK. |
| `teacher_documents.document_type` | `aadhaar`, `photo`, `qualification_certificate`, `resume`, `experience_letter`, `police_verification`, `demo_video` | — | MVP app accepts 3. |
| `legal_documents.document_type` | `terms`, `privacy` | — | Current row is the latest effective version per type. |
| `teacher_documents.verification_status` | `pending`, `verified`, `rejected` | `pending` | — |
| `onboarding_events.event_name` | `onboarding_started`, `step_viewed`, `step_saved`, `validation_error`, `document_upload_started`, `document_upload_failed`, `document_uploaded`, `agreement_accepted`, `submitted`, `approved`, `rejected`, `resubmitted`, `abandoned` | — | PII-free funnel only. |
| `onboarding_events.step` | `mobile_verification`, `personal_details`, `subjects_classes`, `qualifications`, `locations`, `documents`, `agreement`, `review`, `status` | — | Required only for step events. |
| `teacher_strikes.strike_type` | `no_show`, `direct_to_school`, `fake_documents`, `left_within_30_days` | — | No `abuse`; no `expired`. |
| `messages.to_role` | `teacher`, `school`, `admin` | — | Audience. |
| `otp_logs.channel` | `whatsapp` | `whatsapp` | WhatsApp only. |

## 14. Money, time and identifiers

### 14.1 Money

- All amounts are `NUMERIC` with no currency column. INR is implicit.
- `commission_amount = GREATEST(ROUND(total_salary * commission_rate / 100), min_commission)`.
- `ROUND` with no scale rounds to whole rupees. If paise are required, change the formula; the database does not enforce either choice.
- `commission_rate` is a percentage, 30-50, not a fraction. `40` means 40%.
- `min_commission` is the floor. In v9 it is nullable on `commissions` and not checked `>= 6000` anywhere. The seed and defaults use 6,000.
- `total_salary` is first-month gross, not annual and not net.
- The school is never charged. There is no school receivable, payout, wallet or school invoice table.
- Payment is recorded manually. There is no payment gateway, no Stripe table and no webhook event table.
- The invoice is the payment record of truth; the commission's payment columns are an informational mirror.
- `tax_treatment` is a nullable placeholder. See D2.

### 14.2 Time

- `TIMESTAMP` columns are without time zone. Store UTC; render IST at the edge.
- `DATE` columns are calendar dates: `issued_at`, `due_date`, `joined_on`, `interview_date`, `first_salary_date`, `payment_date`, `date_of_birth`.
- `interview_time` is `TIME` without time zone.
- `accepted_at`, `published_at`, `sent_at`, `created_at`, `updated_at` are timestamps.
- There is no timezone column and no per-user timezone. IST is the only operational timezone.
- `schools.updated_at` is maintained by `schools_set_updated_at`. Every other `updated_at` is service-set; many are nullable with no default (`commissions`, `invoices`).

### 14.3 Identifiers

- All internal IDs are UUIDs from `gen_random_uuid()`. No serial IDs, no sequences.
- `users.id` is the only account identifier. `0002_custom_auth` removes `auth_user_id`; there is no external provider UUID.
- `teachers.user_id` and `schools.user_id` are unique: one profile per user.
- Human-facing codes:
  - `teachers.teacher_code` — unique, NOT NULL; generation service-side.
  - `schools.school_code` — unique, NOT NULL; generation service-side.
  - `requirement_teachers.short_code` — unique, nullable until send; 6 characters from an unambiguous alphabet; generated once at send and never refreshed because rows are never reused.
  - `invoices.invoice_number` — `RBM-INV-{YYYY}-{6-digit sequence}`; system-generated via `invoice_number_counters`.
- No `public_id` or slug columns. Do not expose raw UUIDs beyond authorised API responses.

## 15. Migrations and seed

### 15.1 Fresh install

1. Apply all migrations with `pnpm --filter @rbm/api db:deploy`; the marketplace chain is `0001_baseline` through `0008_onboarding_improvements`, the school/pincode/address migrations through `20261218120000_teacher_address`, then `20261222120000_school_interview_response_template`, `20261222130000_notification_management_core`, `20261222160000_notification_type_settings`, `20261223090000_email_delivery_settings` and `20261223100000_pipeline_notes_history_notifications`. The separate WhatsApp module applies its own migrations in the same database.
2. Apply `apps/api/prisma/seed.sql` v8 with `pnpm --filter @rbm/api db:seed`. The admin-master migration seeds boards, school types and the reference-data order/active defaults; it does not replace the baseline seed.
3. Verify 41 marketplace tables (excluding the separate WhatsApp module), 1 trigger and 25 notification keys / 56 rows; verify the 96 `notification_channel_settings` rows (9 role defaults plus 87 per-type rows) seeded enabled. `email_delivery_settings` has no seed row.
4. Do not run the seed twice. It has no `ON CONFLICT`, `TRUNCATE` or idempotency guard; a second run violates unique constraints.

### 15.2 Seed content

- States and districts: Delhi, Haryana and UP; a superset of the launch geography. Delhi has 11 administrative districts; Haryana and UP blocks include NCR and nearby districts. Eligibility is district overlap >= 1, so out-of-ring rows are inert.
- `qualifications`, `classes`, `subjects`, `class_subjects`: reference data for onboarding, with `is_active` and `display_order` defaults.
- `boards` and `school_types`: admin-managed school reference data; the admin-master migration seeds CBSE, ICSE, IB, IGCSE and State Board, plus Government, Private, Semi-private and International, and backfills existing schools.
- `notification_templates`: 15 baseline keys / 40 rows, plus 3 auth email keys after `0003_auth_templates`, 2 approval-result keys after `0008_onboarding_improvements`, 2 school-verification keys after the school migration, 1 school-interview-response key after `20261222120000_school_interview_response_template`, and 2 pipeline-notification keys after `20261223100000_pipeline_notes_history_notifications` (25 keys / 56 rows); WhatsApp `draft`, email/in-app `not_required`; provider set per channel.
- `notification_channel_settings`: nine role/default rows seeded by `20261222130000_notification_management_core`, per-type rows added by `20261222160000_notification_type_settings` (27 role/type pairs x 3 channels) and `20261223100000_pipeline_notes_history_notifications` (2 pairs x 3 channels), all `is_enabled = true`; 96 rows at target.
- `email_delivery_settings`: no seed row; created on first admin save via the API.
- `platform_settings`: one initial version with the 30-50 band, 40% applicable rate, INR 6,000 minimum and rendered terms. `published_by` is NULL because the row is installed by the seed.
- No users, teachers, schools, requirements, commissions or invoices are seeded. The seed is reference data, not fixtures.
- `school_invoice_reminder` is a tombstone: never seed it, never send it.

### 15.3 Migration rules

- Every schema change is a new Prisma Migrate migration; objects Prisma cannot express stay in the same committed migration as SQL. Do not use `prisma db push`.
- Additive first. When the GST/TDS answer arrives, write `tax_treatment` on new invoices, backfill if required, and only then add `NOT NULL`/CHECKs. No endpoint changes either way.
- Never rewrite history: historical financial rows keep `payer_role = 'school'` and remain governed by the rules in force when created.
- No down migrations; roll forward with a new migration.
- Do not hand-edit `class_subjects` after deployment; use the admin API.
- `schools_set_updated_at` is the only trigger. It exists because `schools.updated_at` is a non-null contract field. Do not add triggers that duplicate service logic; any new trigger needs a decision record and a migration.
- `0002_custom_auth` order: add users columns, backfill `email` to lower case, drop `auth_user_id`/`idx_users_auth_user_id`/`chk_role_requires_auth`, add `uq_users_email_lower`, create `auth_sessions` and `auth_tokens`, then revoke all existing sessions (none exist in a fresh install).
- `0003_auth_templates` adds the three email-only auth templates and their `notification_templates` rows; it changes no existing template.
- `0004_signup_consents` creates `legal_documents` and `user_consents`, inserts placeholder terms/privacy rows version `2026-12-01`, and changes no existing table. Real document URLs and hashes replace the placeholders before launch.
- `0008_onboarding_improvements` adds `users.pending_mobile`/`pending_mobile_requested_at`, document metadata and `is_current` with the current-row partial unique index, the admin review-queue index, `onboarding_events` and its indexes, and the `teacher_approved`/`teacher_rejected` template rows. It does not delete existing teacher documents; where legacy duplicate current rows exist, it keeps only the newest current row per type and leaves null metadata until replacement.
- `20261222130000_notification_management_core` creates `notification_channel_settings` with role/channel CHECKs and a unique `(role, channel)`, seeds nine enabled role defaults, adds `notification_logs.locked_until`, the claimable/provider-ref/user-history/admin-list indexes, and changes no template or provider configuration. It closes S-08 and S-10.
- `20261222160000_notification_type_settings` adds `template_key` (NOT NULL default `''`), replaces the `(role, channel)` unique index with `uq_notification_channel_settings_role_template_channel` on `(role, template_key, channel)`, adds the role/template lookup index and seeds 81 per-type rows for 27 role/type pairs x 3 channels.
- `20261223090000_email_delivery_settings` creates singleton `email_delivery_settings` with `id = 1` and provider CHECKs; it adds no seed row, template or index and changes no existing table.
- `20261223100000_pipeline_notes_history_notifications` adds nullable `requirement_teachers.interview_notes` and `interview_feedback`; creates `pipeline_status_history` with status CHECKs, FKs (`ON DELETE CASCADE` to pipeline rows, `SET NULL` to users) and two indexes; inserts four template rows (`teacher_selected` and `admin_interview_no_show`, email + in_app, `not_required`); and seeds six enabled per-type channel-setting rows.
- `20261225130000_notification_history_read_state` adds nullable `notification_logs.read_at` (`TIMESTAMP(6)`); no table, template, index or backfill. It closes the in-app read-state part of S-28; `delivered_at`/`dismissed_at` remain absent.
- No down migration: roll forward with a corrective migration.

- No RLS policies in Phase 1. The API is the only database client; tenant scoping, role checks and response projections are service-layer. Adding direct client access or RLS requires a security design and a new decision.

## 16. Scheduled jobs and schema impact

`JOBS.md` owns schedules and endpoints. This table is the schema view.

| Job | Tables and indexes | What it writes | Guard |
| --- | --- | --- | --- |
| 48h request expiry | `requirement_teachers(status, expires_at)` via `idx_req_teacher_expires` | `status = 'expired'` for `status = 'sent'` and `expires_at < now()` | No strike, no penalty, no response. |
| 30-day retention | `commissions(joined_at, retention_period_completed)`; no dedicated index | `retention_period_completed = TRUE`, `retention_completed_at` | Never auto-confirms; `commission_eligible` becomes true only when first salary is also true. |
| Invoice overdue reminders | `invoices(due_date, status)` via `idx_invoice_due_date`; `notification_logs` idempotency | `notification_logs` pending rows with a per-day `entity_ref` bucket | Never marks paid; never changes commission status. |
| OTP cleanup | `otp_logs(created_at)` after S-07 | Delete rows older than 48 hours by `created_at` | Hourly; `expires_at` controls code validity, `created_at` controls rate retention. |
| Notification drain | `notification_logs` claimable-row index after S-08 | `pending -> sent -> delivered/failed/cancelled`, `attempts`, `provider_ref`; `locked_until` lease | No endpoint waits; retries reuse `entity_ref`; an expired lease is reclaimable. |
| Strike/ban | `teacher_strikes`, `teachers.strike_count`, `teachers.is_banned`, `users.account_status` | Strike row, counter, ban flags | 3-strike ban is an action, not a scheduled job; no trigger keeps the counter in sync (S-18). |

The scheduler must never auto-confirm a commission, auto-source a requirement, auto-close a requirement, or auto-mark an invoice paid. Those are human actions.

## 17. Security and access

- **API-only.** The Express API is the only database client. Do not expose database credentials, PostgREST or a client-side query API. No RLS policies exist in Phase 1; the API role is server-only. If direct client access is ever added, RLS must be designed first.
- **Database role.** The API and worker use a dedicated least-privilege RDS role over TLS. Credentials live in SSM/Secrets Manager and never reach the browser.
- **Credentials in our tables.** `users.password_hash` is Argon2id; `auth_sessions.refresh_token_hash` and `auth_tokens.token_hash` are SHA-256 hashes. Raw passwords and raw tokens are never stored or logged.
- **Ban revokes sessions.** Set local state and revoke all `auth_sessions` rows for the user in the same transaction. Unban does not restore sessions.
- **PII.** `users.email`/`mobile`, `teacher_documents.file_url`/`original_filename`, `messages.message_body`, `notification_logs.to_address`/`payload`, `otp_logs.otp` (v9) / `otp_logs.otp_hash` (after S-07) and `teacher_agreement_acceptances.ip_address`/`user_agent` are sensitive. Never log them in full. Documents are private; presigned URLs are short-lived and never school-facing. `onboarding_events.properties` must stay PII-free and allowlisted.
- **OTP.** `otp_logs.otp` is plaintext in v9. The S-07 pre-launch migration replaces it with a salted `scrypt` hash and adds `created_at`/`kind`, so the documented limits are computed from Postgres.
- **Admin audit.** `admin_audit_logs` records admin writes, login/logout, failed login, sensitive reads and message thread views with redacted before/after JSON, actor snapshot, IP, user agent and request id; retention is 2 years via the daily purge. It is admin-action evidence, not a trigger-based database audit of direct SQL or non-admin writes. Money actions also keep their actor/timestamp columns; school verification keeps `school_verification_history`.
- **Admin roles.** `admin_roles`/`admin_role_permissions` store dynamic page permissions; fixed capabilities (`team_access`, `audit_log`) derive from built-in Owner/Admin roles. `users.access_version` plus `member_status`, `must_change_password` and `revoked_at` gate admin sessions. Legacy admins may have null `full_name`/`mobile`; new/invited admins require both.
- **No DB-level tenant isolation.** Every query must scope by the authenticated actor. A school must never read another school's requirement, candidate or message. A 404 is preferred over a 403 for a candidate the caller may not see.
- **No `is_banned` on users.** Use `users.account_status = 'suspended'` plus `teachers.is_banned` for teachers. Do not add `users.is_banned` in application code.

## 18. Known gaps and hardening backlog

These are documented, not fixed. Each fix is a new migration and a `DECISIONS.md` entry. Priority: P0 before the first production write, P1 before pilot scale, P2 later.

| ID | Gap | Impact | Recommended fix | Priority |
| --- | --- | --- | --- | --- |
| S-01 | Status/type columns are nullable, including `users.account_status`, `teachers.approval_status`, `teachers.account_status`, `schools.approval_status`, `requirements.status`, `requirement_teachers.status`, `commissions.status`, `invoices.status`, `notification_logs.status`, `teacher_documents.verification_status`, `teacher_strikes.strike_type` and `otp_logs.channel`. | An explicit NULL bypasses the CHECK; a row can have no state. | Add `NOT NULL` to every status/type column that must always have a value, after a data audit. | P0 |
| S-02 | `users.is_banned` is named by the PRD and architecture but absent from SQL v9. Only `teachers.is_banned` exists. | Closed by A13. | Use `users.account_status = 'suspended'` plus `teachers.is_banned`; no `users.is_banned` is added. | Closed |
| S-03 | `commissions.agreement_acceptance_id` is nullable, and the FK does not ensure the acceptance belongs to the commission's teacher. | A commission can be created without evidence; a wrong teacher's acceptance can be linked. | Backfill, add `NOT NULL`, and enforce teacher/version match in the service; consider a composite FK. | P0 |
| S-04 | `requirement_teachers.requirement_id` and `teacher_id` are nullable; `UNIQUE` with NULLs allows duplicate orphan rows. | Orphan pipeline rows; duplicate prevention fails for NULLs. | Add `NOT NULL`; audit existing rows. | P0 |
| S-05 | `requirements.school_id`, `subject_id`, `class_id`, `district_id` are nullable. | A requirement can exist without a school or matching attributes. | Add `NOT NULL` for the core fields; audit existing rows. | P0 |
| S-06 | `teacher_documents.file_url` vs the architecture's `storage_key`; the column name implies a URL, not an object key. | A public URL could be stored; presigning needs a key. | Standardise on a private object key (rename/add `storage_key`), mint presigned URLs at read time. | P0 |
| S-07 | `otp_logs` has no `created_at`, stores `otp` plaintext, and has no `user_id`/`expires_at` index. | The 3/hour and 5/day limits cannot be computed; OTPs are exposed; cleanup scans. | Approved S-07 pre-launch migration: add `created_at`, `kind`, `otp_hash` (salted `scrypt`) and `(user_id, created_at)`; retain 48 hours and purge by `created_at`. | P0 |
| S-08 | `notification_logs` has no `processing`/lock state in v9. | Two drainers can double-send unless they use row locks. | Closed by the approved notification-management migration: adds `locked_until`, a claimable-row index and a `provider_ref` index; workers claim through the lease. | Closed |
| S-09 | `notification_templates` has no `language`, Meta `category`, or structured components. | Meta template submission/send needs these; body-only is insufficient for some templates. | Add `language`, `category` and optional `components JSONB` before WhatsApp go-live. | P1 |
| S-10 | `notification_logs` has no `user_id` index in v9. | In-app notification history scans. | Closed by the approved notification-management migration: adds `idx_notification_logs_user_created` on `(user_id, created_at DESC)`. | Closed |
| S-11 | `invoices` cancellation has only `cancel_reason`; no `cancelled_at`/`cancelled_by`; no CHECK requiring a reason. | Invoice cancellation is not auditable to the standard the PRD states. | Add `cancelled_at`, `cancelled_by`, and a CHECK for reason when cancelled. | P1 |
| S-12 | Closed. `schools` now has `submitted_at`, `verification_required` and `rejection_reason`; `school_verification_history` stores actor, previous/new status, reason and timestamp. | School verification decisions are auditable. | Implemented by the school-verification migration. | Closed |
| S-13 | `notification_templates` has no `reviewed_by`; approval actor is not stored. | Meta approval audit is incomplete. | Add `reviewed_by` and set it with `reviewed_at`. | P2 |
| S-14 | `platform_settings` does not enforce the 30-50 band or the INR 6,000 floor (`commission_rate_min` only `> 0`; `commission_rate_max <= 100`; `min_commission` unchecked). | A published version can make every acceptance/commission fail or set a sub-floor minimum. | Add CHECKs for `min >= 30`, `max <= 50`, `min_commission >= 6000` after a data audit. | P1 |
| S-15 | `commissions` has no CHECK tying `status = 'confirmed'` to `commission_eligible`, no CHECK tying `invoiced`/`paid` to an invoice, and `commission_eligible` can be NULL. | A service bug can confirm/pay before eligibility; the derived gate is not a gate. | Add `NOT NULL` to the two inputs and CHECKs for confirmed/paid; keep the invoice as the payment source. | P1 |
| S-16 | `commissions.min_commission` is nullable; no CHECK `>= 6000`; no CHECK on `commission_amount` formula/positive; no CHECK requiring cancel fields. | A commission can be under-floored, miscomputed or cancelled without evidence. | Add NOT NULL/CHECKs after a data audit; keep the formula in one service function. | P1 |
| S-17 | `invoices` has no CHECK `due_date >= issued_at`; no DB check that `teacher_id` matches the commission's teacher or that `amount` equals `commission_amount`. | A wrong-teacher or wrong-amount invoice is possible; due date can precede issue. | Add `due_date >= issued_at`; enforce teacher/amount in the service, or add a composite FK/trigger if justified. | P1 |
| S-18 | `teacher_strikes` allows `added_by = NULL` for any type with a reason; no FK to the pipeline row/interview; `strike_count` is not trigger-synced. | System-only no-show is not enforced; duplicate no-show strikes are possible; the counter can drift. | Add a CHECK `added_by IS NOT NULL OR strike_type = 'no_show'`; add `requirement_teacher_id`; update the counter atomically in the service. | P1 |
| S-19 | `teacher_agreement_acceptances.terms_text_snapshot` is nullable; `min_commission_shown` has no `>= 6000` check; no `is_current`/`superseded_at` consistency check. | The evidence can be incomplete; the floor can be wrong; current state can contradict the timestamp. | Add NOT NULL for the snapshot, a floor CHECK, and a consistency CHECK. | P1 |
| S-20 | `messages` columns are mostly nullable; `messages.requirement_id` has no cascade, so a requirement with messages cannot be hard-deleted. | Empty/orphan messages; delete order surprises. | Add NOT NULL for the thread's required fields; add `ON DELETE CASCADE` or `SET NULL` for `requirement_id`. | P2 |
| S-21 | Missing indexes, including `requirements(school_id, status)`, `requirements(status, district_id)`, `requirement_teachers(teacher_id)`, `teacher_qualifications(teacher_id)`, `teacher_strikes(teacher_id)`, `teacher_verification_history(teacher_id)` and `otp_logs(user_id, created_at)`. The notification-management migration adds notification history/admin-list indexes; `0008_onboarding_improvements` adds the pending review-queue, current-document and onboarding-event indexes. | Sequential scans on remaining dashboards and jobs. | Add the remaining indexes in one migration after measuring. | P1/P2 |
| S-22 | No CHECK ties teacher approval to `approved_by`/`approved_at`/`rejection_reason`; no CHECK ties `is_banned`/`strike_count >= 3`/`account_status`. | Approval and ban states can contradict their evidence. | Add CHECKs or enforce in one service transaction; add a ban history if needed. | P2 |
| S-23 | `teacher_documents.teacher_id`, `teacher_qualifications.teacher_id` and `teacher_verification_history.teacher_id` are nullable. | Orphan documents/qualifications/history. | Add `NOT NULL` after a data audit. | P1 |
| S-24 | `subjects.name` and `classes.name` are not database-unique; only `is_active`/`display_order` were added. | Duplicate master names remain possible if writes bypass the service; in-use rows cannot be hard-deleted. | Service rejects case-insensitive duplicates; add unique indexes after a data dedupe. | Partially closed |
| S-25 | `users.email` is case-sensitive; `users.mobile` has no E.164/format check. | Email casing is fixed by `0002_custom_auth`; mobile format remains service-only. | `uq_users_email_lower` plus lower-case normalisation; validate E.164 in the service. | Partially closed |
| S-26 | No GST-compliant invoice fields: billing name/address, GSTIN, place of supply, HSN/SAC, taxable amount, CGST/SGST/IGST, line items. | The first real invoice cannot be tax-compliant. | Additive migration after the accountant decision (D2). | P1 (blocked) |
| S-27 | No credit-note/refund table; a paid invoice can only be cancelled by status. | Reversing a paid invoice has no accounting record. | Add a credit-note/refund table or document the manual accounting process (D2). | P2 |
| S-28 | In-app read state resolved by `20261225130000_notification_history_read_state` adding `notification_logs.read_at`; `delivered_at` and `dismissed_at` remain absent. | Delivery time and dismissal are not modelled; a `delivered` row has no distinct delivery timestamp. In-app read/unread is modelled. | Closed for read state; add `delivered_at`/`dismissed_at` only if needed. | Closed (read state) |
| S-29 | Admin actions resolved by `admin_audit_logs` (migration `20261226100000_admin_rbac_audit`), including school block and requirement status actor evidence with 2-year retention. `schools` still has no `blocked_by` and `requirements` no status-actor column; pipeline transitions are still overwritten except admin resync history. | Legacy tables still lack direct actor columns; admin evidence lives in the audit log, not those rows. | Keep audit-log writes in the same transaction as the admin write; do not assume direct SQL is audited. | Closed for admin audit |
| S-30 | `requirement_teachers` has no `updated_at`; only admin 8.22 resync history is persisted in `pipeline_status_history`. Other transitions are overwritten in place and only selected timestamps survive. | Pipeline history is partially lost; stage history remains synthesised, not a complete audit trail. | Add `updated_at` and, if full audit is required, append every transition to a history table. | P2 (partially closed) |
| S-31 | `commissions` and `invoices` `updated_at` are nullable with no default; no trigger updates them. | Stale `updated_at` unless the service remembers. | Set `updated_at` in every service update, or add a trigger with a decision. | P2 |
| S-32 | `requirements.salary_min`/`salary_max` have no positivity or min<=max checks; `number_of_teachers` has no `> 0` check; `commissions.total_salary` has no positivity check. | Nonsensical amounts/seats can be stored. | Add CHECKs after a data audit. | P1 |
| S-33 | `invoices` has no `issued_by`; `commissions` has no `created_by`. | Issuance/creation actor is not recorded. | System-generated issuance may not need it; document the decision, or add actor columns. | P2 |
| S-34 | `notification_logs.to_address` is NOT NULL for `in_app`. | The in-app channel needs a fake address or a convention. | Define the convention in `MESSAGES.md`, or make it nullable for in-app. | P2 |

## 19. Open decisions affecting schema

| Item | Status | Schema impact |
| --- | --- | --- |
| D2 — GST/TDS/withholding and tax treatment | Open; blocks the first real invoice | `tax_treatment` is nullable. May need billing address/GSTIN, HSN/SAC, taxable amount, tax split, credit notes (S-26, S-27). Additive migration. |
| D10 — INR 6,000 floor cap as % of first salary | Open | Current `min_commission` is a flat floor. A percentage cap needs service logic and possibly a new column. |
| S-03 — acceptance evidence | New; register in `DECISIONS.md` | Backfill + `NOT NULL` + teacher/version consistency. |
| S-06 — document storage key | New; register in `DECISIONS.md` | Rename/add `storage_key`; ensure private object references. |
| S-11/S-13 — audit actors | New; register in `DECISIONS.md` | Add invoice cancellation actor and template reviewer. S-12 is closed by `school_verification_history`. |
| S-14 — commercial band/floor checks | New; register in `DECISIONS.md` | Add CHECKs after a data audit. |
| S-15/S-16/S-17 — money invariants | New; register in `DECISIONS.md` | Add CHECKs for eligibility, floor, due date, cancellation evidence. |
| S-18 — strike integrity | New; register in `DECISIONS.md` | Add system-only no-show CHECK, pipeline FK, counter strategy. |

Until these are decided, the service layer must enforce the documented rule and the database must not be assumed to enforce it.

D6 (rate-limit enforcement), D9 (notification drain location) and S-07 (OTP storage) are closed by the approved blueprint. S-07 remains a required pre-launch migration in `docs/TECHNOLOGY.md` §25.3; S-08 is closed by the notification-management migration.

## 20. Version pins and change log

### 20.1 Pins

| Document | Version |
| --- | --- |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 (27 tables; baseline) |
| `apps/api/prisma/seed.sql` | v8 (15 template keys, 40 rows) |
| `docs/PRD.md` | v1.7 |
| `docs/BUSINESS_RULES.md` | v1.4 |
| `docs/ADMIN_SOP.md` | v1.8 |
| `docs/API_ERROR_SPECIFICATION.md` | v2.14 |
| `docs/API.md` | v1.14 (157 endpoint ids, 156 live) |
| `docs/TECHNOLOGY.md` | v1.6 |
| `docs/DECISIONS.md` | v1.13 (decision register) |
| `docs/PERMISSIONS.md` | v1.14 (access-control reference) |
| `docs/PIPELINE.md` | v1.5 (pipeline state and transition reference) |
| `docs/JOBS.md` | v1.8 (scheduled jobs and recurring process reference) |
| `docs/MESSAGES.md` | v1.11 (message templates and channel reference) |
| `docs/SCREENS.md` | v2.6 (screen inventory and navigation reference) |
| `docs/UI_DESIGN.md` | v2.2 (visual system and component-styling reference) |
| `SYSTEM_ARCHITECTURE.md` | v1.1 (superseded 2026-11-24) |

### 20.2 Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.14 (admin RBAC and audit) | 2026-12-26 | `20261226100000_admin_rbac_audit` adds `admin_roles`, `admin_role_permissions` and `admin_audit_logs` (46-table target), admin columns on `users` (`full_name`, `admin_role_id`, `member_status`, `must_change_password`, `access_version`, `revoked_at`) with indexes/FKs, seeds built-in Owner and Admin roles with the 18 page permissions, and backfills existing admins to Admin. Closes S-29 for admin actions. No template, setting, trigger or CHECK change. |
| v1.13 (notification read state) | 2026-12-25 | `20261225130000_notification_history_read_state` adds nullable `notification_logs.read_at` for own in-app read/unread state used by 10.1/10.1a/10.1b; no table, template, index or backfill; target remains 43 tables; partially closes S-28. |
| v1.12 (experience month bands) | 2026-12-25 | `20261225120000_experience_level_ranges` adds nullable unique `experience_levels.min_months` with non-negative check, deactivates legacy active unconfigured levels while preserving snapshots, and seeds/configures six active yearly bands. Stores no band on teachers; target remains 43 tables. |
| v1.11 (requirement master options) | 2026-12-25 | Added 43-table target, `hiring_types` and `experience_levels` reference tables with seed defaults, case-insensitive snapshot canonicalisation, `2 years` -> `2–5 years` backfill, unknown legacy values preserved as active options at display order 100, and service-only validation notes on `requirements`. No requirement FK, notification template, error code or baseline edit. |
| v1.10 (strict single-request rule) | 2026-12-24 | Documented that `requirement_teachers` rows are never reused or re-sent; `short_code` is generated once; 8.1 rejects any existing `(requirement, teacher)` row with `ALREADY_REQUESTED`. No SQL migration or schema change. |
| v1.9 (pipeline gaps) | 2026-12-23 | Added 41-table marketplace target, `pipeline_status_history`, nullable `requirement_teachers.interview_notes`/`interview_feedback`, four pipeline notification template rows (25 keys / 56 rows), per-type settings rows (96 total) and S-30 partial closure. Documented the two-step notification settings migration and excluded separate WhatsApp module tables from the count. |
| v1.8 (email delivery settings) | 2026-12-23 | Added 40-table target and singleton `email_delivery_settings` (`provider` CHECK, encrypted credential columns, `updated_by`/timestamps) for admin 10.12-10.13 settings and runtime email delivery. No seed row, template, trigger or baseline edit. |
| v1.7 (notification management) | 2026-12-22 | Added 39-table target, `notification_channel_settings` (nine seeded role/channel rows) and `notification_logs.locked_until` plus claim/provider-ref/user/admin-list indexes. Closed S-08 and S-10. No template or SQL baseline edit. |
| v1.6 (8.6 school interview response) | 2026-12-22 | `20261222120000_school_interview_response_template` adds two `notification_templates` rows (`school_interview_response` email + in_app) for 23 keys / 52 rows. No table, column or trigger change. |
| v1.6 (admin master data) | 2026-12-06 | Added 38-table target, `boards`/`school_types`, active/order columns on reference data, `schools.board_id`/`school_type_id` FKs with text display caches, the `schools.updated_at` trigger, and the dropped school-type CHECK. S-24 partially closed. No SQL baseline edit. |
| v1.5 (school verification) | 2026-12-06 | Added 35-table target, `school_documents`, `school_verification_history`, `schools` contact/verification columns, `draft` requirement status and 22/50 template target; closed S-12. Existing schools backfill `onboarding_version = 1`. No SQL baseline edit. |
| v1.4 (exact pairs) | 2026-12-06 | Added `teacher_class_subjects` with a composite FK to `class_subjects`; teacher subject/class rows are derived unions. Restored `idx_teacher_review_queue` after the generated pair migration dropped it. 33-table target. No SQL baseline edit. |
| v1.3 (onboarding) | 2026-12-05 | Added 32-table target, `onboarding_events`, `users.pending_mobile`, document metadata/current-row replacement, review-queue/onboarding indexes and the 20/47 template target. No SQL baseline edit. |
| v1.2 (signup/legal) | 2026-12-01 | Added 31-table target, `legal_documents`/`user_consents`, role-specific registration, consent evidence and activation-on-verify. No SQL baseline edit. |
| v1.1 (custom auth) | 2026-11-30 | Added 29-table target, `auth_sessions`/`auth_tokens`, users credential/lower-email changes, 18/43 template target, S-02 closed and S-25 partially closed. No SQL baseline edit. |
| v1.0 (ui design alignment) | 2026-11-25 | Pinned `docs/UI_DESIGN.md` v1.0 as the visual system and component-styling reference; no SQL changes. |
| v1.0 (screens alignment) | 2026-11-25 | Pinned `docs/SCREENS.md` v1.0 as the screen inventory and navigation reference; no SQL changes. |
| v1.0 (messages alignment) | 2026-11-25 | Pinned `docs/MESSAGES.md` v1.0 as the message template and channel reference; no SQL changes. |
| v1.0 (jobs alignment) | 2026-11-25 | Pinned `docs/JOBS.md` v1.0 as the scheduled jobs and recurring process reference; no SQL changes. |
| v1.0 (pipeline alignment) | 2026-11-25 | Pinned `docs/PIPELINE.md` v1.0 as the pipeline state and transition reference; no SQL changes. |
| v1.0 (permissions alignment) | 2026-11-25 | Pinned `docs/PERMISSIONS.md` v1.0 as the access-control reference; no SQL changes. |
| v1.0 (approval alignment) | 2026-11-24 | Prisma Migrate owns go-forward schema with v9 as the baseline; `SYSTEM_ARCHITECTURE.md` v1.1 superseded; S-07/S-08 remediation specified; `docs/DECISIONS.md` added. No SQL changes. |
| v1.0 | 2026-11-23 | Initial VN2-style schema document from SQL v9 and seed v8. Documents all 27 tables, constraints, indexes, relationships, seed counts and hardening gaps. No SQL changes. |
