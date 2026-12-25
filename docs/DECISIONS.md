# RBMTutorHire — Decision Register

| Item | Details |
| --- | --- |
| Product | RBMTutorHire — managed teacher-hiring marketplace, Delhi NCR |
| Doc set | `docs/` v1.1 |
| Derived from | `docs/PRD.md` v1.7, `docs/API.md` v1.14, `docs/SCHEMA.md` v1.14, `docs/TECHNOLOGY.md` v1.6, and the canonical sources pinned in those documents |
| Status | Final v1.13 — decision register for the approved docs set. It records decisions; it does not create new contract behaviour. |
| Owner | [owner — fill at sign-off] |
| Reviewers | [team — fill at sign-off] |
| Last change | 2026-12-26 - A25 approved dynamic admin RBAC, Team & Access lifecycle, admin audit log and shared admin message inbox |
| Previous change | 2026-12-25 - A24 approved rendered notification history, allowlisted deep links and in-app read/unread state; A23 approved month-banded experience levels and state-scoped multi-district admin source filters |

**One line:** one place to find every decision ID, its status, its owner and the document that owns the detail.

## 0. How to use this document

### 0.1 Authority

1. This is an index, not a contract. Product scope stays in `docs/PRD.md`; routes, guards, payloads and errors stay in `docs/API.md`; baseline table shape stays in `docs/SCHEMA.md`; stack, topology, delivery and operations stay in `docs/TECHNOLOGY.md`.
2. This register records decisions already made in those sources. If it conflicts with a source, the source wins and this register is corrected.
3. A new decision requires the owning source to change first, then an entry here. Do not use this file to invent a route, error code, status, field, permission or schema object.
4. Q-IDs are not assigned. This register uses the existing `A`, `D`, `O` and `ADR` IDs; do not renumber them. If Q-IDs are introduced later, they must be additive aliases, not replacements.

### 0.2 Status labels

| Label | Meaning |
| --- | --- |
| Decided | Owner decision is effective. |
| Transition | Direction is approved; a dated cutover or migration remains. |
| Open | Requires an owner decision before the affected feature ships. |
| Closed | The question is resolved; no further decision is needed. |
| Deferred | Explicitly out of Phase 1. |
| Superseded | Replaced by a named decision or document. |
| Historical | Retained for context; not active. |

### 0.3 ID scheme

| Series | Meaning | Source |
| --- | --- | --- |
| `A1`–`A13` | Technology decisions | `docs/TECHNOLOGY.md` §6.1 |
| `D1`, `D2`, `D9`, `D10` | Retained decision IDs | `docs/PRD.md` §10 and `docs/TECHNOLOGY.md` §6.1 |
| `O1`–`O6` | Open questions | `docs/TECHNOLOGY.md` §25.2 |
| `ADR-001`–`ADR-017` | Detailed architecture records | `docs/TECHNOLOGY.md` §26 |

**ID hygiene:** older documents used `D6` for two different questions. In `docs/API.md`, `D6` meant OTP rate-limit enforcement and is closed by S-07. In `docs/PRD.md`, `D6` meant the general rate limiter and is now `A12`. Do not reuse `D6`.

## 1. Product and commercial decisions

| Decision | Resolution | Status | Source |
| --- | --- | --- | --- |
| Product name | RBMTutorHire. | Decided | `docs/PRD.md` §10 |
| Commission payer | Teacher pays; school pays INR 0. | Decided | `docs/PRD.md` §10 |
| Commission rate | 30–50% of first-month gross; minimum INR 6,000; taken from the accepted agreement. | Decided | `docs/PRD.md` §10 |
| Commission eligibility | First salary received **and** 30-day retention completed. | Decided | `docs/PRD.md` §10 |
| Teacher leaves before first salary | No commission. | Decided | `docs/PRD.md` §10 |
| Teacher leaves within 30 days | One strike plus free manual re-source; the replacement carries no new commission. | Decided | `docs/PRD.md` §10 |
| Departure | Not a pipeline status. | Decided | `docs/PRD.md` §10 |
| Payout guard | Removed. | Decided | `docs/PRD.md` §10 |
| Invoice numbering | System-generated `RBM-INV-YYYY-NNNNNN`; per-year counter; concurrency-safe. | Decided | `docs/PRD.md` §10 |
| School-facing money surface | None; the school never sees a commission or invoice. | Decided | `docs/PRD.md` and `docs/API.md` |
| School identity reveal | The teacher does not see the school name before `joined`; `teacher_joined_reveal` is the only teacher template that may reveal it. | Decided | `docs/API.md` §16.1 |
| Ban | Local `users.account_status = 'suspended'` and `teachers` ban state, plus revocation of all `auth_sessions`. | Decided | `docs/API.md` §4.6 and `docs/TECHNOLOGY.md` §11.5 |
| Error contract | 101 registered codes, 97 active, 4 inactive (`AUTH_PROVIDER_ERROR`, `DUPLICATE_INVOICE_NUMBER`, `NOT_VERIFIED`, `PAYOUT_GUARD_BLOCKED`); `MEDIA_TOO_LARGE` is the only `422`; generic `500` never leaks internals. | Decided | `docs/API.md` and `docs/API_ERROR_SPECIFICATION.md` v2.14 |
| Signup and consent | Teacher/school registration is role-specific; email verification activates and signs in; terms and privacy versions are accepted and stored. | Decided 2026-12-01 | `docs/API.md` §4.1, §4.10, §5.24 and `docs/SCHEMA.md` §1.4 |

## 2. Technology decisions

| ID | Decision | Status | Consequence |
| --- | --- | --- | --- |
| A1 | Prisma Migrate owns go-forward schema | Transition | v9 becomes `0001_baseline`; Prisma and committed SQL migrations must stay in sync |
| A2 | EC2 Mumbai plus Vercel | Decided | Full India compute and data residency; EC2 operations belong to the team |
| A3 | S3 retained for documents and images | Decided | One private bucket; no client-accessible object store |
| A4 | No Redis or broker in Phase 1 | Decided | Postgres outbox and in-process limits |
| A5 | TypeScript and Node.js 24 LTS | Decided | One language across web, API and shared contracts |
| A6 | Turborepo and pnpm monorepo | Decided | Shared contracts and one CI pipeline |
| A7 | TanStack Query, Tailwind, shadcn/ui, RHF and Zod | Decided | Client-side authenticated panels with shared validation |
| A8 | Vitest, Supertest, Playwright and k6 | Decided | Unit, API integration, browser and load coverage |
| A9 | Pino, Sentry and CloudWatch | Decided | Structured logs, error tracking and alarms |
| A10 | GitHub Actions with AWS OIDC and SSM | Decided | No long-lived AWS keys on GitHub |
| A11 | No PostgREST product access | Superseded by A13 | Client uses the API only; Prisma is the application data path |
| A12 | In-process general rate limiter | Decided for Phase 1 | Works on one instance; must move to shared storage before horizontal scaling |
| A13 | Custom auth on AWS RDS PostgreSQL | Decided 2026-11-30 | Argon2id, 15-minute JWT, rotating 30-day refresh sessions; no Supabase |
| A14 | Signup activation and legal consent | Decided 2026-12-01 | `draft` becomes `active` on email verification; `legal_documents`/`user_consents`; public `GET /v1/legal/current` |
| A15 | Teacher onboarding and review loop | Decided 2026-12-05 | Guided resumable wizard, verified mobile change, document manager with preview, bulk decisions with one shared rejection reason, 24-business-hour target, onboarding events and aggregate funnel |
| A16 | Exact teacher class-subject pairs | Decided 2026-12-06 | `teacher_class_subjects` is the source of truth; `teacher_subjects`/`teacher_classes` are derived unions; admin class + subject filters use the exact pair |
| A17 | School onboarding and verification gate | Decided 2026-12-06 | Prepare-only until approved; draft requirements; verified contact phone/email; optional documents; critical edits require re-review; full verification history; state-first district selectors; existing schools grandfathered |
| A18 | PIN-code location support | Deferred (Phase 2) | PIN code is a support layer, never a match key; matching stays district overlap. Phase 1 direction, pending `docs/API.md` and `docs/SCHEMA.md`: bulk-imported PIN master; validate the school PIN and auto-fill a locked district in onboarding (change PIN to change district); saved teacher home address and home PIN (required in onboarding); per-district launched flag; ignore postal Region/Circle/Division because they are coarser than district. Deferred: per-PIN geocoding (lat/lng) and distance/radius ranking. Data source (MVP): data.gov.in “All India Pincode Directory” CSV (`https://www.data.gov.in/sites/default/files/all_india_pin_code.csv`, downloaded with `Invoke-WebRequest -Uri ... -OutFile ... -UseBasicParsing`); import maps `statename/districtname/pincode/officename` to local `states/districts` and applies only safe 1:1 aliases (e.g. `Gurgaon -> Gurugram`). Renamed/split NCR districts (Shahdara, South East Delhi, Nuh, Palwal, Charkhi Dadri, Baghpat, Hapur, Shamli) were seeded from old parent-district rows (taluk/office rules plus one-time India Post lookups for the Delhi splits) and are now `is_launched=true`; these mappings are best-effort and should be replaced by an ops-reviewed district-accurate DoP extract. The reviewed NCR dataset is committed at `apps/api/prisma/data/ncr-pincodes.csv` and loaded with `pnpm --filter api exec tsx src/scripts/import-pincodes.ts --file apps/api/prisma/data/ncr-pincodes.csv --source dop_20251210`. Extension (2026-12-10): requirements store `pincode` and `address` per posting (multi-campus, defaulted from school); requirement PIN resolves and locks `district_id` like school. Location forms (school, teacher home, requirement) are PIN-first (type PIN → resolve → locked state/district); admin list filters remain state → district → area. |
| A19 | Notification delivery and management roadmap | Decided 2026-12-22 | First release uses in-app + email; web push is next; SMS is deferred and mobile verification continues through Meta WhatsApp. 8.6 notifies only the school user via `school_interview_response` on email + in-app with `entity_ref = <requirement_teacher_id>:interview:<accepted\|declined>`; no admin row. No automatic cross-channel fallback. The concrete approved contract is A20; future channels/providers still require contract and technology updates. |
| A21 | Global email delivery provider settings | Decided 2026-12-23 | Admin-only `GET`/`PUT /v1/admin/email-delivery-settings` (133-134) backed by singleton `email_delivery_settings`; one active provider (`resend` or `ses`), shared From address, AES-256-GCM encrypted Resend/SES credentials and masked reads. Outbox resolves settings at runtime, holds email rows `pending` without a provider call when the active provider is unconfigured, and never auto-falls back to the other provider. Pending rows and manual retries use the active provider; switching does not requeue failed rows. Target 134 endpoint ids (133 live), 40 tables, 50 codes (46 active); no template or notification-log change. |
| A22 | Requirement hiring-type and experience-level options | Decided 2026-12-25 | Admin-managed required `hiring_types` and `experience_levels` master lists with seeded defaults (`Full time`, `Part time`, `Contract`, `Visiting`; `Fresher`, `0–2 years`, `2–5 years`, `5+ years`). Requirement create/update requires valid active options; update may retain an unchanged saved inactive value. Public active-only reads are endpoints 135-136; maintenance uses generic admin master endpoints 21/22/123/124. Renaming syncs matching requirement snapshots in the same transaction; deactivation preserves existing snapshots and hides the option only from new selections. Target 136 endpoint ids (135 live), 43 tables; no new permission, error code or notification template. Source: `docs/API.md` §5.14c/§5.14d and `docs/SCHEMA.md` §2.8a/§2.8b. A23 supersedes its seeded experience defaults and reactivation behavior. |
| A24 | Notification history content, deep links and read state | Decided 2026-12-25 | Add nullable `notification_logs.read_at` via `20261225130000_notification_history_read_state` (migration name: `20261225130000_notification_history_read_state`) for own in-app read/unread state. `GET /v1/notifications` (84) returns eligible own in-app history (`sent`/`delivered`, non-null template key with existing template, excluding `otp_verification`) with rendered `title`/`body`, a server-allowlisted relative `deep_link` or null, `read_at`, pagination and total `unread_count`; raw payload, `to_address` and provider fields are never returned. Added idempotent own-history writes `PATCH /v1/notifications/{id}/read` (137) and `POST /v1/notifications/read-all` (138), allowed for blocked schools; non-owned or ineligible ids return `404 NOT_FOUND`. Deep links use only existing role routes: teacher `/teacher/requests/{requirement_teacher_id}` and `/teacher/profile`; school `/school/requirements/{requirement_id}/candidates/{requirement_teacher_id}` and `/school/profile`; admin existing admin routes; missing routes return null. Target 138 endpoint ids (137 live), 43 tables; no new template, role, permission or error code. Source: `docs/API.md` §10.1/§10.1a/§10.1b, `docs/SCHEMA.md` §8.2, `docs/SCREENS.md` §9.1. |
| A25 | Dynamic admin RBAC, Team & Access, audit log and admin message inbox | Decided 2026-12-26 | Add migration `20261226100000_admin_rbac_audit`: `admin_roles`, `admin_role_permissions`, `admin_audit_logs`, admin columns on `users` (`full_name`, `admin_role_id`, `member_status`, `must_change_password`, `access_version`, `revoked_at`), seeded permanent Owner and built-in Admin roles and backfill of existing admins to Admin. One role per admin; 18 page-level permissions plus fixed `team_access`/`audit_log` capabilities (Owner/Admin only); multiple Owners allowed with last-active-Owner and self-action guards; only Owner assigns Owner or edits built-in Admin permissions; built-in roles cannot be archived; custom roles archive only while unassigned (including revoked members) and restore. Team members support invite or direct temporary-password creation (name + unique mobile; email immutable), suspend/reactivate, revoke/reactivate with role + temporary password, password reset, invite resend/cancel; access-affecting changes bump `access_version`, JWT carries `av`, stale/revoked admin sessions return `AUTH_INVALID`, suspended returns `ACCOUNT_SUSPENDED`, and `must_change_password` blocks admin APIs except 4.2/4.14 with `403 PASSWORD_CHANGE_REQUIRED`. Endpoints 139-148 Team & Access members, 149-153 roles, 154-155 read-only audit log, 156-157 admin inbox. Admin writes, login/logout, failed login, sensitive reads and explicit mark-seen are audited with redacted before/after JSON and 2-year daily purged retention (`admin_audit_logs`); admin inbox lists existing conversations only with shared admin unread state via `messages.seen_at` and explicit 8.24/8.11 mark-seen. Invite/accept requires `full_name` and unique `mobile`; pending invite cancel deletes unaccepted user and notification logs. `ADMIN_OWNER_EMAIL` startup guard plus `admin:assign-owner` script ensures an active Owner. Target 157 endpoint ids (156 live), 46 tables, 101 error codes (97 active); no new notification template keys and no automatic cross-channel fallback. Source: `docs/API.md` 7.15-7.16/8.23-8.24, `docs/SCHEMA.md` 0.4.13/1.6, `docs/PERMISSIONS.md` 2.8-2.10, `docs/SCREENS.md` `SCR-A-27`-`SCR-A-29`. |
| A23 | Experience month bands and state-scoped multi-district sourcing | Decided 2026-12-25 | `experience_levels.min_months` is nullable unique with a 0–1200 check; creates and reactivations of unconfigured levels require it. Active defaults are `Fresher (less than 1 year)` 0, `1–2 years` 12, `2–3 years` 24, `3–4 years` 36, `4–5 years` 48 and `5+ years` 60; inactive legacy unconfigured levels retain labels and snapshots. Each band starts at its `min_months` and ends before the next active configured start; the highest is unbounded. Stored `teachers.experience_months` stays authoritative, null months are excluded, and admin filters accept active `experience_level_id` only. `GET /v1/admin/teachers` accepts repeated or scalar `district_ids` (1–100 unique UUIDs), which takes precedence over `district_id`, and matches commute districts only within the supplied `state_id`. Bulk source defaults state/district/experience from the requirement, clears districts on state change, treats none selected as all state districts, and blocks matched results until active levels resolve. No new route, role, permission, error code or notification template; target remains 136 endpoint ids (135 live) and 43 tables. Source: `docs/API.md` §5.14d/§5.15/§5.16/§7.1, `docs/SCHEMA.md` §0.4.12/§2.8b and `docs/SCREENS.md` `SCR-A-03`/`SCR-A-07`/`SCR-A-18`. |

## 3. Retained decision IDs

| ID | Decision | Status | Source |
| --- | --- | --- | --- |
| D1 | Express 5 backend | Decided 2026-11-23 | `docs/TECHNOLOGY.md` §6.1 |
| D2 | GST/TDS and `tax_treatment` | Open; blocks the first real invoice only | `docs/PRD.md` §10 and `docs/TECHNOLOGY.md` §6.1 |
| D9 | In-process drain plus internal job endpoints | Decided | `docs/TECHNOLOGY.md` §6.1 |
| D10 | Whether the INR 6,000 floor is capped | Open; floor is in force | `docs/PRD.md` §10 and `docs/TECHNOLOGY.md` §6.1 |

## 4. O-series questions

| ID | Item | Status | Owner | Blocks |
| --- | --- | --- | --- | --- |
| O1 | Prisma cutover approval and pin update | Closed 2026-11-24 | Engineering | Nothing; pins were updated on approval |
| O2 | Ban duration value | Closed by A13 | - | Ban is indefinite until unban; no duration setting |
| O3 | PITR budget | Open | Owner | Recovery point objective |
| O4 | Meta template approval | Open | Operations | WhatsApp-primary delivery |
| O5 | Domain and DNS owner | Open | Owner | Production launch |
| O6 | Privacy policy and terms review | Open | Legal/Product | Public launch |

`O` items are open questions. They are not the `A1`–`A14` technology decisions. `O1` and `O2` are closed; `O3`–`O6` remain open; `O6` still blocks launch until the placeholder legal documents are reviewed.

## 5. Closed, superseded and launch-gated items

| Item | Status | Resolution | Source |
| --- | --- | --- | --- |
| `D6` in `docs/API.md` (OTP rate-limit enforcement) | Closed | The S-07 pre-launch migration makes the limits Postgres-backed | `docs/API.md` §16.3 and `docs/TECHNOLOGY.md` §25.3 |
| `D6` in `docs/PRD.md` (general rate limiter) | Closed | Renamed `A12`; do not reuse `D6` | `docs/TECHNOLOGY.md` §6.1 |
| `O1` (Prisma approval and pins) | Closed | Approved 2026-11-24; all relevant pins updated | `docs/TECHNOLOGY.md` §25.2 |
| `SYSTEM_ARCHITECTURE.md` v1.1 | Superseded | Replaced by `docs/TECHNOLOGY.md` v1.0 on 2026-11-24 | `SYSTEM_ARCHITECTURE.md` banner |
| `D7`, `D8`, `D11` in the old architecture | Historical | Fixed in the canonical specs; retained for history | `SYSTEM_ARCHITECTURE.md` §17 |
| S-07 (OTP storage and window) | Launch gate | Pre-launch migration: hash, `created_at`, `kind`, index, 48-hour retention | `docs/TECHNOLOGY.md` §25.3 |
| S-08 (outbox claim lease) | Managed by notification-management migration | `locked_until`, claimable-row, `provider_ref`, user-history and admin-list indexes included in the notification-management migration | `docs/SCHEMA.md` §12 and `docs/TECHNOLOGY.md` §25.3 |

S-07 remains a launch gate. S-08 is covered by the notification-management migration contract. They do not add or change an API route, field or error code.

## 6. Architecture records

`ADR-001`–`ADR-017` are the detailed architecture decision records in `docs/TECHNOLOGY.md` §26. They are accepted or transitional there. The `A1`–`A13` table above is the concise decision index; this file does not create a second ADR series.

## 7. Approvals

| Role | Name | Date |
| --- | --- | --- |
| Owner | [fill at sign-off] | [fill] |
| Tech lead | [fill at sign-off] | [fill] |
| Accountant/CA | [fill at sign-off] | [fill] |
| Security reviewer | [fill at sign-off] | [fill] |

The technology blueprint was approved on 2026-11-24. The remaining sign-offs above are placeholders and must be completed by people, not inferred from this register.

## 8. Pins

| Document | Version | Role |
| --- | --- | --- |
| `docs/DECISIONS.md` | v1.13 | This register |
| `docs/PRD.md` | v1.7 | Product scope and product decisions |
| `docs/API.md` | v1.14 | API contract |
| `docs/SCHEMA.md` | v1.14 | v9 baseline plus exact-pair, school-verification, admin-master, notification-management, email-delivery, requirement-master-option, experience-band, notification-read-state and admin-rbac-audit target schema (46 tables) |
| `docs/TECHNOLOGY.md` | v1.6 | Approved technology blueprint |
| `docs/PERMISSIONS.md` | v1.14 | Access-control specification |
| `docs/PIPELINE.md` | v1.5 | Pipeline state and transition reference |
| `docs/JOBS.md` | v1.8 | Scheduled jobs and recurring process reference |
| `docs/MESSAGES.md` | v1.11 | Message templates and channel reference |
| `docs/SCREENS.md` | v2.6 | Screen inventory and navigation reference |
| `docs/UI_DESIGN.md` | v2.2 | Visual system and component-styling reference |
| `docs/API_ERROR_SPECIFICATION.md` | v2.14 | Envelope and error registry; custom-auth, legal, onboarding, master-data, notification-management, email-delivery, requirement-master-option, experience-band, notification-history and admin-rbac alignment |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 | Baseline schema; initial Prisma migration |
| `apps/api/prisma/seed.sql` | v8 | Reference data; auth and onboarding migrations add 5 keys / 7 rows; school verification adds 2 keys / 3 rows; school interview response adds 1 key / 2 rows; `20261223100000_pipeline_notes_history_notifications` adds 2 keys / 4 rows for 25 keys / 56 rows; admin RBAC adds no template rows |
| `apps/api/prisma/migrations/20261222120000_school_interview_response_template/migration.sql` | applied | 8.6 school interview-response template rows |
| `docs/BUSINESS_RULES.md` | v1.4 | Pipeline, commission, strike and replacement rules |
| `docs/ADMIN_SOP.md` | v1.8 | Admin operations |
| `docs/whatsapp/` | v1.0 | Separate WhatsApp broadcast module doc set; it keeps its own `W-D` series, outside this register |

## 9. Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.13 (dynamic admin RBAC, audit and inbox) | 2026-12-26 | Added A25: dynamic admin roles/permissions, permanent Owner and built-in Admin seeds, Team & Access lifecycle, access-version session gating and forced first-password change, admin audit log with redaction/2-year retention, shared admin message inbox, required invite name/mobile, `ADMIN_OWNER_EMAIL` startup guard, 19 new endpoints (157/156), 46 tables, 101/97 error codes. Re-pinned API v1.14, SCHEMA v1.14, error spec v2.14, PERMISSIONS v1.14, SCREENS v2.6, UI_DESIGN v2.2, ADMIN_SOP v1.8, TECHNOLOGY v1.6, JOBS v1.8 and MESSAGES v1.11. |
| v1.12 (notification history and read state) | 2026-12-25 | Added A24: rendered own in-app history, allowlisted relative deep links, `notification_logs.read_at`, `unread_count` and 10.1a/10.1b mark-read operations. No new template, role, permission or error code; re-pinned API v1.13 (138/137), SCHEMA v1.13, error spec v2.13, PERMISSIONS v1.13, SCREENS v2.5, MESSAGES v1.10, UI_DESIGN v2.1 and ADMIN_SOP v1.7. |
| v1.11 (experience month bands and multi-district sourcing) | 2026-12-25 | Added A23: unique experience-level `min_months` 0–1200, six active yearly bands, inactive legacy unconfigured rows, preserved teacher/requirement semantics, admin experience-band filters, state-scoped `district_ids`, and state-first multi-district Bulk source behavior. No new route, permission, error code or notification template. Re-pinned API v1.12 (136/135), SCHEMA v1.12, error spec v2.12, PERMISSIONS v1.12, SCREENS v2.4 and ADMIN_SOP v1.6. |
| v1.10 (requirement master options) | 2026-12-25 | Added A22: admin-managed required `hiring_types` and `experience_levels` with seeded defaults, public active-only reads 135-136, generic admin CRUD, transactional rename snapshot synchronization, inactive saved-option preservation and 43-table target; no new permission, error code or notification template. Re-pinned API v1.11 (136/135), SCHEMA v1.11, error spec v2.11, PERMISSIONS v1.11, SCREENS v2.3, ADMIN_SOP v1.5, TECHNOLOGY v1.5, PIPELINE v1.5, JOBS v1.7 and MESSAGES v1.9. |
| v1.9 (email delivery settings) | 2026-12-23 | Added A21: global admin-managed `email_delivery_settings`, one active Resend/SES provider, encrypted masked credentials, runtime outbox selection, unconfigured hold as `pending` with no fallback and no requeue on switch; pinned API v1.8 (134/133), SCHEMA v1.8 (40 tables), error spec v2.9 (50/46), PERMISSIONS v1.9, SCREENS v2.2, JOBS v1.6, MESSAGES v1.6 and TECHNOLOGY v1.4. |
| v1.7 (notification roadmap) | 2026-12-22 | Added A19: 8.6 school-only `school_interview_response` (email + in-app), first-release in-app + email with web push next, SMS deferred, recorded failures without automatic cross-channel fallback, and admin-only per-role channel settings. Pins aligned to `MESSAGES.md` v1.5 and `SCREENS.md` v2.0. |
| v1.7 (PIN location) | 2026-12-09 | Added A18: PIN code as a support layer, with Phase 1 validation/find/launched direction pending API and schema; geocoding and distance/radius ranking deferred to Phase 2. No contract behaviour added. |
| v1.6 (admin master filters) | 2026-12-06 | Aligned pins to API v1.5 (125 endpoint ids; 124 live), PERMISSIONS v1.7, SCREENS v1.7, UI_DESIGN v1.6 and JOBS v1.4. No decision changed. |
| v1.5 (school gate) | 2026-12-06 | Added A17 school onboarding and verification gate; updated counts to 120/35/47. |
| v1.4 (exact pairs) | 2026-12-06 | Added A16 exact teacher class-subject pairs; updated counts to 111/33/47. |
| v1.3 (onboarding) | 2026-12-05 | Added A15 teacher onboarding and review loop; updated counts to 110/32/47 and pinned v1.3/v1.2/v1.1 docs. |
| v1.2 (signup/legal) | 2026-12-01 | Added A14 signup activation and legal consent; role-specific registration, `legal_documents`/`user_consents`, `GET /v1/legal/current`; updated counts to 103/31/47. |
| v1.1 (custom auth) | 2026-11-30 | Added A13/ADR-017: AWS RDS PostgreSQL and custom auth; superseded A11/ADR-006; closed O2; updated ban, error counts, pins and 102/29/46 targets. |
| v1.0 (ui design alignment) | 2026-11-25 | Added `docs/UI_DESIGN.md` v1.0 to pins after the UI design review. No decision changed. |
| v1.0 (screens alignment) | 2026-11-25 | Added `docs/SCREENS.md` v1.0 to pins after the screens review. No decision changed. |
| v1.0 (messages alignment) | 2026-11-25 | Added `docs/MESSAGES.md` v1.0 to pins after the messages review. No decision changed. |
| v1.0 (jobs alignment) | 2026-11-25 | Added `docs/JOBS.md` v1.0 to pins after the jobs review. No decision changed. |
| v1.0 (pipeline alignment) | 2026-11-25 | Added `docs/PIPELINE.md` v1.0 to pins after the pipeline review. No decision changed. |
| v1.0 (permissions alignment) | 2026-11-25 | Added `docs/PERMISSIONS.md` v1.0 to pins after the access-control review. No decision changed. |
| v1.0 | 2026-11-24 | Initial decision register. Records product and commercial decisions, A1–A12 technology decisions, retained D-series IDs, O1–O6, the D6 ID collision, superseded and launch-gated items, approvals and pins. No new contract behaviour. |
