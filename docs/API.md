# RBMTutorHire — API Contract

| Item | Details |
| --- | --- |
| Product | RBMTutorHire — managed teacher-hiring marketplace, Delhi NCR |
| Doc set | `docs/` v1.1 |
| Derived from | API_SPECIFICATION v2.9 (retired 2026-11-30), `docs/API_ERROR_SPECIFICATION.md` v2.14, `apps/api/prisma/migrations/0001_baseline/migration.sql` v9, `apps/api/prisma/seed.sql` v8, `docs/TECHNOLOGY.md` v1.6 |
| Status | Final v1.14 (dynamic admin RBAC, Team & Access, audit log and shared admin message inbox 2026-12-26; notification history rendered content, safe deep links and read/unread state 2026-12-25; experience month bands and multi-district teacher filters 2026-12-25; admin-managed requirement options 2026-12-25; strict single-request rule 2026-12-24; pipeline notes, feedback, resync history and notifications 2026-12-23; email delivery settings 2026-12-23; notification management 2026-12-22; 8.6 school interview response 2026-12-22; PIN location errors 2026-12-18; admin master filters 2026-12-06; admin master data 2026-12-06; school onboarding and verification gate 2026-12-06; exact teacher class-subject pairs 2026-12-06; onboarding completion and review loop 2026-12-05; custom auth aligned 2026-11-30; signup/legal aligned 2026-12-01) — API source of truth for routes, guards, payloads, projections and errors. Custom auth supersedes the Supabase-era auth section; Prisma Migrate owns go-forward schema with v9 as the baseline. |
| Owner | [owner — fill at sign-off] |
| Reviewers | [team — fill at sign-off] |
| Last change | 2026-12-26 — dynamic admin RBAC: `20261226100000_admin_rbac_audit` adds `admin_roles`, `admin_role_permissions`, `admin_audit_logs` and admin columns on `users` (`full_name`, `admin_role_id`, `member_status`, `must_change_password`, `access_version`, `revoked_at`), seeding built-in Owner and Admin roles and backfilling existing admins to Admin. Added 19 endpoints (139-157): Team & Access members/roles, audit log reads and admin message inbox threads/mark-seen. 4.2 returns `admin.access`; admin JWTs carry `av`; forced temporary password change blocks admin APIs except 4.2/4.14; sensitive reads and admin writes are audited with redaction. Total is 157 ids, 156 live operations (endpoint 23 is reserved). Prior: 2026-12-25 — notification history rendered content, safe deep links and read/unread state: `20261225130000_notification_history_read_state` adds nullable `notification_logs.read_at`. `GET /v1/notifications` (84) now returns own visible in-app history as rendered `title`/`body` plus an allowlisted relative `deep_link`, `read_at`, pagination and `unread_count`; raw `payload` and OTP rows are never returned. Added `PATCH /v1/notifications/{id}/read` (137) and `POST /v1/notifications/read-all` (138). Total is 138 ids, 137 live operations (endpoint 23 is reserved). Prior: 2026-12-25 — experience month bands and multi-district teacher filters: `experience_levels.min_months` (0-1200, unique) defines active yearly bands (`Fresher (less than 1 year)` 0, `1–2 years` 12, `2–3 years` 24, `3–4 years` 36, `4–5 years` 48, `5+ years` 60); migration `20261225120000_experience_level_ranges` deactivates legacy unconfigured rows and configures `5+ years`. `GET /v1/admin/teachers` adds `experience_level_id` and repeatable `district_ids` (1-100 unique; state-scoped when combined with `state_id`). Prior: 2026-12-25 — admin-managed requirement options: added active hiring-type and experience-level master reads (endpoints 135-136), admin master types `hiring_type`/`experience_level`, required `hiring_type`/`experience_required` on 6.1/6.4 matching active options, inactive-current preservation on update, rename snapshot sync and migration backfill (`2 years` → `2–5 years`, hiring snapshots canonicalised). Total is 136 ids, 135 live operations (endpoint 23 is reserved). Prior: 2026-12-24 — 8.1 strict single-request rule: any existing `(requirement, teacher)` row, including rejected, expired and joined, is never reused or re-sent; every repeat returns `409 ALREADY_REQUESTED` and success is always `201`. Prior: 2026-12-23 — pipeline gap fixes: `PipelineCard` and `SchoolCandidateDetail` expose nullable `interview_notes` and `interview_feedback`; `AdminRequestCard` adds both plus persisted newest-first `status_history`; 8.15 enqueues `teacher_selected` and 8.19 enqueues `admin_interview_no_show` on email + in-app only; 8.22 records `pipeline_status_history` only when status changes. No new endpoint id was added. Prior: 2026-12-23 — email delivery settings: added admin-only `GET`/`PUT /v1/admin/email-delivery-settings` (endpoints 133-134) for one global Resend or Amazon SES provider, sender address and encrypted credentials; outbox email delivery uses runtime settings and leaves email rows `pending` when the active provider is unconfigured. Total is 134 ids, 133 live operations (endpoint 23 is reserved). Prior: 2026-12-22 — notification management: added role-level channel settings (`email`, `in_app`, `whatsapp`), admin delivery log and manual email retry (endpoints 129-132, 50 codes); 132 ids, 131 live operations; 2026-12-22 — 8.6 accept/decline enqueues school-only `school_interview_response` on email + in-app; added `GET /v1/school/requirements/{id}/messages` (endpoint 128) and `AdminRequestCard.stage_history`; 2026-12-18 — added `launched_only=true` to `GET /v1/master/districts` (5.11) so onboarding selectors can hide active unlaunched districts on the server; teacher onboarding locations now require `home_pincode` and `address` (5.4); 2026-12-10 — pincode area picker: added `GET /v1/master/pincodes?district_id=` (endpoint 127), aligned the PIN-resolve response to the nested contract, and added admin area filters (`home_pincode` on `/v1/admin/teachers`, `pincode` on `/v1/admin/schools`) |

**One line:** REST/JSON over HTTPS, 157 endpoint ids (156 live), custom auth, three roles with dynamic admin page permissions, teacher-paid commission, asynchronous outbox notifications, and no school-facing money surface.

## 0. How to read this document

### 0.1 Authority and precedence

1. This document is the sole route and guard source. `API_SPECIFICATION.txt` v2.9 was reconciled and retired on 2026-11-30; its custom-auth section is superseded by section 4. Do not add other routes, codes, statuses or permissions without updating this document.
2. `docs/API_ERROR_SPECIFICATION.md` v2.14 is the envelope and registry source (101 codes: 97 active, 4 inactive); this document is authoritative where the two differ, and both must be updated together for auth changes.
3. `apps/api/prisma/migrations/0001_baseline/migration.sql` v9 is the schema baseline and the source of the initial Prisma migration; `0002_custom_auth`, `0003_auth_templates`, `0004_signup_consents`, `0005_auth_verify_email_copy`, `0006_s07_otp`, `0007_auth_rate_events`, `0008_onboarding_improvements`, the school-verification migrations, `20261206080000_admin_master_data`, the school-interview-response migration, the notification-management migration, `20261223090000_email_delivery_settings`, `20261223100000_pipeline_notes_history_notifications`, `20261225100000_requirement_master_options`, `20261225120000_experience_level_ranges`, `20261225130000_notification_history_read_state` and `20261226100000_admin_rbac_audit` are the go-forward changes. Prisma Migrate owns the go-forward schema per `docs/TECHNOLOGY.md` v1.6. This document maps API fields to the v9 baseline plus those migrations.
4. Behaviour sources: `docs/PRD.md` v1.7 is the product source; `docs/BUSINESS_RULES.md` v1.4 owns pipeline/commission/strike rules, `docs/PERMISSIONS.md` v1.14 owns permissions, `docs/ADMIN_SOP.md` v1.8 owns operator remedies, and `docs/MESSAGES.md` v1.11 owns templates and copy.
5. `docs/TECHNOLOGY.md` v1.6 is the approved build blueprint. `SYSTEM_ARCHITECTURE.md` v1.1 was superseded on 2026-11-24 and is historical. Neither adds an endpoint, code or threshold; this document owns the contract.
6. No implementation may invent a route, error code, status value, field, transition or permission. A new one requires an update to this document and, where the schema changes, a migration plus a `DECISIONS.md` entry.
7. Q-IDs are not assigned. `docs/DECISIONS.md` records the A, D, O and ADR IDs; this document cites endpoint numbers, SQL constraint names and source sections.

### 0.2 What this document is not

- Not an OpenAPI file. It is the human-readable contract; an OpenAPI file may be generated from it later.
- Not an implementation guide. It does not prescribe Express controllers, ORM models or folder layout.
- Not a schema document. `SCHEMA.md` owns table shape; this file owns the wire contract.
- Not a template catalogue. `MESSAGES.md` owns final copy; this file owns when a template fires and who receives it.
- Not a promise that every business rule is database-enforced. §16 lists the gaps the service must enforce.

### 0.3 Source conflicts resolved here

These are the places where the source documents disagree. The resolution is part of this contract.

| Conflict | Resolution |
| --- | --- |
| `users.is_banned` is named by the API/auth/architecture but is absent from SQL v9. | The ban action writes `users.account_status = 'suspended'`, `teachers.is_banned = TRUE` and `teachers.account_status = 'suspended'`, then revokes all `auth_sessions` for that user. Do not write a non-existent `users.is_banned`. See S-02 in `SCHEMA.md`. |
| API 4.3 says school completion sets `approval_status = 'pending'`, then says only 6.5 writes `approval_status`. | 4.3 sets `pending`; 6.5 transitions to `approved` or `rejected`. Without the 4.3 write, the pending-verification queue never fills. |
| API 6.5 promised a school audit trail, but v9 `schools` had no `approved_by`, `approved_at` or `rejection_reason`, and there was no school verification history table. | Resolved by `school_verification_history` plus `schools.rejection_reason`, `submitted_at` and `verification_required`; 7.9 persists the actor, timestamp and reason. S-12 is closed. |
| API 4.2 uses `storage_key`; SQL v9 has `teacher_documents.file_url`. | The wire field is `storage_key`. Persist the private object key in `file_url`; never store a public URL. This is S-06. |
| `users` has no `full_name`; register accepts it. | Register creates the role profile row and stores the name there (`teachers.full_name` or `schools.name`). Admin invite accepts email only; there is no admin profile table. |
| Interview scheduling accepts `notes`; interview completion accepts `feedback`; SQL v9 lacked interview notes/feedback columns. | Resolved by `20261223100000_pipeline_notes_history_notifications`: nullable `requirement_teachers.interview_notes` and `interview_feedback` columns persist them. 8.17 stores notes; 8.18 stores feedback on both selected and rejected results and also stores rejection feedback in `reason`. School and admin cards expose both fields; teacher projections do not. |
| Send request accepts `personal_note`; SQL v9 has no column. | Include it in the `teacher_new_request` notification payload; do not persist it as a separate field. |
| Publish terms validates `min_commission >= 0`, while the business rule is INR 6,000. | The endpoint accepts `>= 0` per API v2.9; the INR 6,000 floor is a service/business gate and is not fully enforced by v9. See S-14 and D10. |
| `UNSUPPORTED_DOC_TYPE` is described as a file-content problem. | It means `doc_type` is outside the MVP allowlist (`photo`, `qualification_certificate`, `resume`). File bytes are never proxied or inspected by the API. |
| WhatsApp webhook dedupe is required, but v9 has no webhook event table. | Deduplicate by Meta message/event id against `notification_logs.provider_ref` and apply only monotonic status transitions; there is no separate event table. Duplicate or late events return `200` with no state change. See `docs/TECHNOLOGY.md` v1.6. |
| OTP limits are 3/hour and 5/day, but `otp_logs` has no `created_at`. | The approved S-07 pre-launch migration adds `created_at`, `kind` and `otp_hash`, with a `(user_id, created_at)` index; limits are computed from Postgres. OTP verification is not launch-ready until S-07 ships. See `docs/TECHNOLOGY.md` §25.3. |

### 0.4 Conventions

| Topic | Convention |
| --- | --- |
| Transport | HTTPS, JSON. `Content-Type: application/json` except GET and file uploads. |
| Base URL | `https://api.rbmtutorhire.com/v1` in production; `/v1` is part of the path. |
| Auth | Custom-issued access JWT in `Authorization: Bearer <token>`. The API owns sign-up, sign-in, refresh, sign-out, email verification and password reset. Refresh tokens are opaque, rotated and held in an httpOnly cookie. |
| Roles | `teacher`, `school`, `admin`. Exactly one role per user; role is loaded from `users.role`, never from the token or body. |
| IDs | UUID strings. Never expose an id to a caller who may not see the resource. |
| Timestamps | ISO 8601 UTC in requests/responses; render IST at the edge. SQL stores `TIMESTAMP` without time zone. |
| Dates | `YYYY-MM-DD`; times `HH:MM:SS` (24-hour). |
| Money | JSON number in INR; no currency field. Commission rate is a percentage (30-50), not a fraction. |
| Pagination | `page` default 1, `limit` default 50, maximum 200. Lists return `{ items, pagination }`. |
| Sorting | Newest-first by `created_at` unless a route states otherwise. |
| Errors | Exactly one `code` per response. Branch on `code`, never on `message`. |
| Request id | `X-Request-Id` on every response; also `request_id` in the body on 500. |
| No 422 | Business-rule violations are 409. Do not “improve” a 409 into a 422. |

### 0.5 Endpoint count

The contract has **157 endpoint ids** in ten groups (156 live; endpoint 23 is reserved):

| Group | Count | Section |
| --- | --- | --- |
| Auth and admin account actions | 16 | §4 |
| Profile, documents, master data, terms, legal and onboarding events | 46 | §5 |
| Requirements | 5 | §6 |
| Admin teacher/school trust and onboarding review | 14 | §7 |
| Admin Team & Access, roles and audit log | 17 | §7.15–§7.16 |
| Sourcing, requests and messages | 14 | §8.1–§8.12, §8.23–§8.24 |
| Pipeline | 11 | §8.13–§8.22 |
| Commissions and invoices | 16 | §9 |
| Notifications and webhooks | 14 | §10 |
| Internal jobs and health | 4 | §11 |

## 1. Overview

### 1.1 Product surface

The API serves three clients:

- Teacher web app: onboarding, agreement, requests, interviews, messages, own commission and invoices.
- School web app: profile, requirements, candidate pipeline, messages.
- Admin console: teacher verification, school verification/blocking, sourcing, pipeline overrides, commission and invoice operations, template approval, notification health.

The API is the only database client. The browser never talks to Postgres, PostgREST, S3, Meta or Resend directly, except the S3 presigned PUT/GET URLs minted by the API.

### 1.2 Role matrix

| Capability | Teacher | School | Admin |
| --- | --- | --- | --- |
| Own profile | read/update | read/update | read only |
| Teacher pool / search | — | — | full |
| Requirements | — | own create/read/update/close | all read/update/close |
| Pipeline | own response and interview response | shared stages of own requirements | send, resync, all reads |
| Messages | own threads | own requirement threads | all |
| Commission | own read only | — | record, confirm, cancel, invoice |
| Invoices | own read only | — | issue, cancel, mark paid |
| Master data | read | read | read/create/update/delete |
| Agreement terms | read/accept | — | publish |
| Notification templates | — | — | read/create/update |
| Notification channel settings | — | — | read/update |
| Notification delivery log | — | — | read/retry email |
| Ban / unban | — | — | yes |
| Notification log | own in-app | own in-app | own in-app |

The school has **no** commission or invoice permission, not even read. The teacher is the payer; the school pays INR 0.

### 1.3 Auth model

Custom auth owns credentials in the application database. The API:

1. Verifies its own HS256 access JWT on every protected request.
2. Loads `users` by the JWT `sub` (the local `users.id`).
3. Enforces the role and resource scope from the database row, never from the token body.
4. Checks email verification, account status and session revocation.
5. Owns password hashing, refresh rotation, password reset, email verification, admin invites and login lockout.

Passwords are stored only as Argon2id hashes. Refresh tokens are random opaque values, stored only as SHA-256 hashes in `auth_sessions`, rotated on every use, and sent in an httpOnly cookie. Access tokens are 15-minute HS256 JWTs returned in the body and held in memory by the web client, never in `localStorage`.

The auth surface is:

- Public: register, login, refresh, logout, verify-email, resend-verification, forgot-password, reset-password, invite accept.
- Authenticated: session, verify-mobile, resend-otp, change-password.
- Admin: invite an admin, ban or unban a teacher.

There is no `set-password` endpoint. A user sets the password at register, reset-password or invite accept.

### 1.4 Public and protected routes

Public: `POST /v1/auth/register`, `POST /v1/auth/login`, `POST /v1/auth/refresh`, `POST /v1/auth/logout`, `POST /v1/auth/verify-email`, `POST /v1/auth/resend-verification`, `POST /v1/auth/forgot-password`, `POST /v1/auth/reset-password`, `POST /v1/auth/invite/accept`, `GET /whatsapp/webhook`, `POST /whatsapp/webhook`, `GET /healthz`.

Internal-token: `POST /v1/internal/jobs/daily`, `POST /v1/internal/jobs/hourly`, `GET /v1/internal/health`.

Everything else requires a valid access JWT and a local `users` row. `verify-mobile` and `resend-otp` are authenticated because they act on the caller's own mobile.

## 2. Common contract

### 2.1 Success envelope

```json
{ "success": true, "data": {} }
```

- `success` is always `true`; never omit it.
- `data` is always present. An empty collection is `[]`, never `null`.
- `data: null` only with `204 No Content`, which sends no body.

### 2.2 Error envelope

```json
{
  "success": false,
  "error": {
    "code": "COMMISSION_NOT_ELIGIBLE",
    "message": "Commission is not eligible yet: first salary not recorded, 30-day retention incomplete.",
    "fields": [
      { "field": "first_salary_received", "issue": "must be true" },
      { "field": "retention_period_completed", "issue": "must be true" }
    ]
  }
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `code` | always | Registered UPPER_SNAKE_CASE code. The contract. |
| `message` | always | Human-readable English, safe for a signed-in user. Never confirms whether an account or record exists. |
| `fields` | 400 only | Every failing field in one response. Omitted when there are no field-level problems. |
| `request_id` | 500 only | Correlates the failure with a server log line. |
| `details` | only `INVOICE_EXISTS` | `{ invoice_id, invoice_number }` so the admin can act on the remedy. No other code may carry `details`. |

`fields[]` element: `{ "field": "salary_max", "issue": "must be >= salary_min" }`. `field` is the request field name exactly as sent, with dots for nested paths. Never echo a password, token, OTP or full mobile; mask it (`98•••••21`). The sole echo exception is `COMMISSION_RATE_MISMATCH`, which returns both rates because neither is sensitive and the caller cannot act otherwise.

### 2.3 List envelope

```json
{
  "success": true,
  "data": {
    "items": [],
    "pagination": { "page": 1, "limit": 50, "total": 137, "total_pages": 3 }
  }
}
```

`pagination.page` and `pagination.limit` echo the effective values after clamping. `total` is the unpinned row count. `total_pages = ceil(total / limit)`.

Bounded reference lists (`/v1/master/*`, class-subjects) return `data: { items: [...] }` with no pagination object; they are not user-scale lists.

### 2.4 HTTP statuses

| Status | Meaning | Examples |
| --- | --- | --- |
| 200 | Success, including an idempotent repeat | existing invoice returned by 9.8 |
| 201 | Resource created | requirement created, invite created |
| 204 | Success, no body | — |
| 400 | Malformed or invalid input | `VALIDATION_ERROR`, `OTP_INVALID`, `COMMISSION_RANGE` |
| 401 | Not authenticated or token invalid/expired | `AUTH_INVALID`, `AUTH_EXPIRED`, `INVALID_CREDENTIALS` |
| 403 | Authenticated but lacks the capability, or account state refuses it | `FORBIDDEN`, `NO_LOCAL_ACCOUNT`, `ADMIN_SELF_REGISTRATION`, `EMAIL_NOT_VERIFIED`, `ACCOUNT_SUSPENDED` |
| 404 | Missing, or not visible to this caller | `NOT_FOUND`, `CANDIDATE_NOT_FOUND` |
| 409 | State conflict or business-rule refusal | `INVALID_STAGE_TRANSITION`, `AGREEMENT_REQUIRED`, `SCHOOL_NOT_VERIFIED`, `LEGAL_VERSION_OUTDATED`, `ONBOARDING_INCOMPLETE` |
| 429 | Rate limited or locked | `RATE_LIMITED`, `ACCOUNT_LOCKED` |
| 500 | Unhandled server fault | `INTERNAL_ERROR` |
| 502 | Infrastructure-level only | No active business code; do not invent one |

`404` is used instead of `403` for a resource the caller may not see. `403` is correct only for a capability the caller legitimately knows they lack.

### 2.5 Request correlation

Every response carries `X-Request-Id`. Generate a UUID if the request did not supply one; reuse the same value in the error body on 500 and in every log line for that request. It is a header plus an error field, not a fourth top-level envelope key.

### 2.6 Idempotency

| Operation | Repeat with identical data | Repeat with conflicting data |
| --- | --- | --- |
| `POST /v1/auth/register` | 409 `ALREADY_EXISTS`; register is not idempotent | ? |
| `POST /v1/me/teacher/agreement/accept` | 200, no second row (`UNIQUE teacher_id + terms_version`) | 409 `TERMS_VERSION_STALE` if the version is no longer current |
| `POST /v1/school/pipeline/{id}/mark-joined` | 200, no second commission (`UNIQUE requirement_id + teacher_id`) | — |
| `POST /v1/admin/commissions/{id}/first-salary` | 200, updates the same row | — |
| `POST /v1/admin/commissions/{id}/invoice` | 200 + existing active invoice; **must not claim a new number** | 409 `INVOICE_ALREADY_EXISTS` only if create is genuinely refused |
| `POST /v1/admin/invoices/{id}/mark-paid` | 200 | 409 `PAYMENT_CONFLICT` |
| `POST /v1/admin/requests` | 409 `ALREADY_REQUESTED`; one row per `(requirement, teacher)` pair, every status included | 409 `ALREADY_REQUESTED` |

### 2.7 Error guard order

When more than one guard could fire, return the first in this order:

1. Token valid? → 401 `AUTH_INVALID` / `AUTH_EXPIRED`.
2. Local account exists? → 403 `NO_LOCAL_ACCOUNT`.
3. Admin session valid? → revoked, not active, stale/missing JWT `av` or missing role gives 401 `AUTH_INVALID`; suspended gives 403 `ACCOUNT_SUSPENDED`; forced password change gives 403 `PASSWORD_CHANGE_REQUIRED` except on 4.2/4.14.
4. Email verified? → 403 `EMAIL_NOT_VERIFIED`.
5. Role/page/capability permission? → 403 `FORBIDDEN`.
6. Visible? → 404 `NOT_FOUND` / `CANDIDATE_NOT_FOUND` / `CLASS_NOT_FOUND` / `SUBJECT_NOT_FOUND`.
7. Gate? → 409 `SCHOOL_BLOCKED` (school writes only), `SCHOOL_NOT_VERIFIED`, `TEACHER_NOT_APPROVED`, `AGREEMENT_REQUIRED`, `REQUIREMENT_CLOSED`.
8. Body valid? → 400 `VALIDATION_ERROR`.
9. State allows this move? → 409 `INVALID_STAGE_TRANSITION`, `INVALID_MEMBER_TRANSITION`, `INVALID_COMMISSION_TRANSITION`, `COMMISSION_NOT_ELIGIBLE`, `COMMISSION_NOT_CONFIRMED`, `INVOICE_ALREADY_EXISTS`, `INVOICE_EXISTS`, `PAYMENT_CONFLICT`.

Gates run before body validation. 8.1's `SCHOOL_NOT_VERIFIED` check runs before any write, so a refused send creates no row, mints no `short_code` and increments no `source_count`. The ownership and stage checks in §8 run before any candidate payload is assembled.

### 2.8 Resource projections

These are the canonical wire shapes. Endpoint sections reference them.

**User / session**

```json
{
  "user_id": "uuid",
  "role": "teacher|school|admin",
  "email": "string",
  "mobile": "string|null",
  "whatsapp_verified": true,
  "email_verified": true,
  "account_status": "draft|inactive|active|suspended",
  "profile_completed": true
}
```

**Teacher summary (admin and teacher-safe)**

```json
{
  "teacher_id": "uuid",
  "teacher_code": "string",
  "full_name": "string",
  "gender": "male|female|other|null",
  "date_of_birth": "YYYY-MM-DD|null",
  "marital_status": "single|married|divorced|widowed|null",
  "english_level": "basic|intermediate|advanced|fluent|null",
  "has_conveyance": true,
  "experience_months": 0,
  "expected_salary": 0,
  "salary_type": "hourly|monthly|both|null",
  "about": "string|null",
  "current_step": 1,
  "approval_status": "draft|pending|approved|rejected",
  "submitted_for_review_at": "timestamp|null",
  "rejection_reason": "string|null",
  "account_status": "inactive|active|suspended",
  "contact": { "email": "string", "mobile": "string|null" },
  "strike_count": 0,
  "is_banned": false,
  "is_deleted": false,
  "subjects": [{ "id": "uuid", "name": "string" }],
  "classes": [{ "id": "uuid", "name": "string" }],
  "class_subjects": [{ "class_id": "uuid", "subject_id": "uuid" }],
  "districts": [{ "id": "uuid", "name": "string", "state_id": "uuid" }],
  "qualifications": [{ "id": "uuid", "name": "string", "category": "string", "specialization": "string|null", "institute_name": "string|null", "passing_year": 0, "percentage": 0 }]
}
```

`class_subjects` is the exact teaching set. `subjects` and `classes` are derived unions retained for existing filters and screens.

**Teacher detail (admin only)** adds `documents`, `verification_history`, `strikes`, `agreement` and `user` to the summary. It is never returned to a school.

**School summary**

```json
{
  "school_id": "uuid",
  "school_code": "string",
  "name": "string",
  "contact_person": "string|null",
  "phone": "string|null",
  "email": "string|null",
  "address": "string|null",
  "pincode": "string|null",
  "district_id": "uuid|null",
  "school_type_id": "uuid|null",
  "school_type": "string|null",
  "board_id": "uuid|null",
  "board": "string|null",
  "website": "string|null",
  "established_year": 0,
  "profile_completed": true,
  "approval_status": "draft|pending|approved|rejected",
  "onboarding_version": 1,
  "verification_required": false,
  "contact_phone_verified": false,
  "contact_email_verified": false,
  "submitted_at": "timestamp|null",
  "updated_at": "timestamp|null",
  "rejection_reason": "string|null",
  "is_active": true,
  "blocked_at": "timestamp|null",
  "block_reason": "string|null"
}
```

**Requirement**

```json
{
  "id": "uuid",
  "school_id": "uuid",
  "title": "string|null",
  "subject": { "id": "uuid", "name": "string" },
  "class": { "id": "uuid", "name": "string" },
  "district": { "id": "uuid", "name": "string", "state_id": "uuid" },
  "pincode": "string|null",
  "address": "string|null",
  "experience_required": "string|null",
  "salary_min": 0,
  "salary_max": 0,
  "hiring_type": "string|null",
  "extra_notes": "string|null",
  "number_of_teachers": 0,
  "status": "draft|open|on_hold|closed",
  "source_count": 0,
  "created_at": "timestamp",
  "updated_at": "timestamp|null"
}
```

**Teacher request (teacher-facing)** — no school name before `joined`:

```json
{
  "id": "uuid",
  "status": "sourced|sent|interested|sent_to_school|selected|interview_scheduled|interview_completed|final_selected|joined|rejected|expired",
  "response": "yes|no|null",
  "responded_at": "timestamp|null",
  "expires_at": "timestamp|null",
  "short_code": "string|null",
  "requirement": {
    "title": "string|null",
    "subject": { "id": "uuid", "name": "string" },
    "class": { "id": "uuid", "name": "string" },
    "district": { "id": "uuid", "name": "string" },
    "salary_min": 0,
    "salary_max": 0,
    "hiring_type": "string|null"
  },
  "interview": { "date": "YYYY-MM-DD|null", "time": "HH:MM:SS|null", "mode": "online|offline|null", "status": "scheduled|completed|no_show|null" },
  "school": null,
  "rejection": { "reason": "string|null", "reason_source": "teacher|school|admin|null", "rejected_at": "timestamp|null" }
}
```

When `status = joined`, `school` becomes `{ "name": "string" }` (the reveal). It is `null` at every earlier stage.

**Pipeline card (school-facing)** — field-minimised:

```json
{
  "id": "uuid",
  "status": "sent_to_school|selected|interview_scheduled|interview_completed|final_selected|joined|rejected",
  "teacher": {
    "full_name": "string",
    "photo_url": "string|null",
    "subjects": [{ "id": "uuid", "name": "string" }],
    "classes": [{ "id": "uuid", "name": "string" }],
    "districts": [{ "id": "uuid", "name": "string" }],
    "experience_months": 0,
    "expected_salary": 0,
    "salary_type": "hourly|monthly|both|null",
    "verification_status": "verified"
  },
  "interview": { "date": "YYYY-MM-DD|null", "time": "HH:MM:SS|null", "mode": "online|offline|null", "status": "scheduled|completed|no_show|null" },
  "interview_notes": "string|null",
  "interview_feedback": "string|null",
  "stage_history": [{ "status": "string", "at": "timestamp|null" }],
  "messages": [{ "id": "uuid", "sent_by_role": "teacher|school|admin", "message_body": "string", "sent_at": "timestamp", "seen_at": "timestamp|null" }]
}
```

No documents, verification history, strikes, agreement terms, commission or invoice data. No teacher contact details. No school identity (it is the caller).

**Commission**

```json
{
  "id": "uuid",
  "requirement_id": "uuid",
  "teacher_id": "uuid",
  "school_id": "uuid|null",
  "payer_role": "teacher|school",
  "total_salary": 0,
  "commission_rate": 0,
  "commission_amount": 0,
  "min_commission": 0,
  "status": "pending|confirmed|invoiced|paid|cancelled",
  "eligibility": {
    "first_salary_received": false,
    "first_salary_date": "YYYY-MM-DD|null",
    "retention_period_completed": false,
    "retention_completed_at": "timestamp|null",
    "commission_eligible": false,
    "confirmed_at": "timestamp|null",
    "confirmed_by": "uuid|null"
  },
  "payment": { "payment_date": "YYYY-MM-DD|null", "payment_mode": "cash|upi|bank_transfer|cheque|null", "transaction_ref": "string|null", "verified_at": "timestamp|null" },
  "agreement_acceptance_id": "uuid|null",
  "created_at": "timestamp",
  "updated_at": "timestamp|null"
}
```

**Invoice**

```json
{
  "id": "uuid",
  "commission_id": "uuid",
  "teacher_id": "uuid",
  "invoice_number": "RBM-INV-YYYY-NNNNNN",
  "amount": 0,
  "status": "issued|paid|cancelled",
  "issued_at": "YYYY-MM-DD",
  "due_date": "YYYY-MM-DD",
  "paid_at": "timestamp|null",
  "payment_mode": "cash|upi|bank_transfer|cheque|null",
  "transaction_ref": "string|null",
  "payment_proof_url": "string|null",
  "verified_by": "uuid|null",
  "verified_at": "timestamp|null",
  "cancel_reason": "string|null"
}
```

**Message**

```json
{
  "id": "uuid",
  "requirement_id": "uuid",
  "requirement_teacher_id": "uuid|null",
  "to_role": "teacher|school|admin",
  "sent_by": "uuid",
  "message_body": "string",
  "sent_at": "timestamp",
  "seen_at": "timestamp|null"
}
```

**Notification history item**

```json
{
  "id": "uuid",
  "channel": "in_app",
  "template_key": "string",
  "title": "string",
  "body": "string",
  "deep_link": "/relative/path|null",
  "status": "sent|delivered",
  "sent_at": "timestamp|null",
  "created_at": "timestamp",
  "read_at": "timestamp|null"
}
```

**Teacher document**

```json
{
  "id": "uuid",
  "document_type": "photo|resume|qualification_certificate",
  "original_filename": "string",
  "mime_type": "image/jpeg|image/png|application/pdf",
  "size_bytes": 0,
  "verification_status": "pending|verified|rejected",
  "is_current": true,
  "uploaded_at": "timestamp"
}
```

Only the current document of each type is returned in the teacher document list. A replacement marks the previous row `is_current = false`; history is not exposed to the teacher. `file_url`/`storage_key` is never returned.

**School document**

```json
{
  "id": "uuid",
  "document_type": "registration_certificate|board_recognition|address_proof|signatory_id",
  "original_filename": "string",
  "mime_type": "image/jpeg|image/png|application/pdf",
  "size_bytes": 0,
  "verification_status": "pending|verified|rejected",
  "is_current": true,
  "uploaded_at": "timestamp"
}
```

School documents are optional verification evidence. Only the current document of each type is returned to the school; an admin sees current and historical rows in the school detail. `storage_key` is never returned; previews are short-lived.

**Onboarding event**

```json
{
  "event_name": "onboarding_started|step_viewed|step_saved|validation_error|document_upload_started|document_upload_failed|document_uploaded|agreement_accepted|submitted|approved|rejected|resubmitted|abandoned",
  "step": "mobile_verification|personal_details|subjects_classes|qualifications|locations|documents|agreement|review|status",
  "properties": {},
  "created_at": "timestamp"
}
```

`properties` is an allowlisted, PII-free object. The server fills `user_id`, `role` and `created_at`; the client cannot set them.

### 2.9 Dates, money and identifiers

- All timestamps are UTC ISO 8601; the UI renders IST. No per-user timezone.
- `DATE` fields are calendar dates: `issued_at`, `due_date`, `joined_on`, `interview_date`, `first_salary_date`, `payment_date`, `date_of_birth`.
- `interview_time` is a time without time zone.
- All money is INR `NUMERIC`; commission rate is a percentage, 30-50.
- `commission_amount = GREATEST(ROUND(total_salary * commission_rate / 100), min_commission)` computed server-side. `ROUND` with no scale rounds to whole rupees.
- Human-facing identifiers: `teacher_code`, `school_code`, `short_code`, `invoice_number`. Everything else is a UUID returned only to authorised callers.

### 2.10 Admin page permissions and fixed capabilities

Every admin route requires an authenticated active admin and one of the page permissions below, or one of the fixed capabilities. The catalog, role rules and lifecycle are owned by `docs/PERMISSIONS.md` §2.8-2.10. `admin` in the endpoint index means "an admin role holding the listed permission/capability"; it is never a blanket bypass.

| Permission / capability | Admin surfaces and endpoints |
| --- | --- |
| `dashboard` | `/admin` dashboard visibility only; tiles/links render only when their own permission exists. |
| `teachers_pending` | 7.1-7.4, 7.12, 7.13 and admin teacher list/detail with `teachers`; alone it enforces strict pending-only scope and hides non-pending teachers as `404 NOT_FOUND`. |
| `teachers` | Full teacher list/detail, 4.6 ban, 7.5 strike and 7.6 correction across all statuses; also unlocks non-pending scope when combined with pending view. |
| `onboarding_funnel` | 7.14 onboarding funnel. |
| `schools` | 7.7-7.11, 7.13 teacher/school document preview and `/v1/school-documents` admin reads. |
| `requirements` | Admin requirement create/update/status reads (6.1-6.5 when called by admin) and 8.2 admin request list. |
| `pipeline` | 8.1, 8.2, 8.12, 8.22 admin request/pipeline routes. |
| `commissions` | Admin commission screens and matching finance reads/writes. |
| `invoices` | Admin invoice screens and matching finance reads/writes. |
| `master_data` | 5.15-5.20 admin master reads and writes. |
| `terms` | 5.23 publish commission terms. |
| `templates` | 10.2-10.4 notification templates. |
| `channel_settings` | 10.8-10.9 role channel notification settings. |
| `delivery_failures` | 10.10-10.11 admin delivery log and email retry. |
| `email_delivery` | 10.12-10.13 global email provider settings. |
| `admin_notifications` | 10.1, 10.1a and 10.1b when called by an admin (own in-app history). |
| `admin_messages` | 8.8, 8.9, 8.11 when called by an admin, plus 8.23-8.24 admin inbox. |
| `whatsapp_marketing` | All `/v1/admin/whatsapp*` module routes (accounts, contacts, templates, campaigns, inbox). |
| `team_access` (fixed) | 7.15 Team & Access members, roles and `/v1/admin/invites`. Never selectable for custom roles; Owner and built-in Admin only. |
| `audit_log` (fixed) | 7.16 audit log list/detail. Never selectable for custom roles; Owner and built-in Admin only. |

Shared supporting reads are gated by the permission of the page that needs them. Any admin route requiring a permission the caller lacks returns `403 FORBIDDEN`; a pending-only role targeting a non-pending teacher returns `404 NOT_FOUND`, never `403`, so the id is not an enumeration oracle.

## 3. Endpoint index

`Role` is the required authenticated role unless marked public/internal. Every protected route also requires a local `users` row.

| # | Method | Path | Role | Purpose |
| --- | --- | --- | --- | --- |
| 1 | POST | `/v1/auth/register` | public | Create a teacher or school account and local role row. |
| 2 | GET | `/v1/auth/session` | any | Who am I. |
| 3 | POST | `/v1/auth/verify-mobile` | any | Verify own WhatsApp OTP. |
| 4 | POST | `/v1/auth/resend-otp` | any | Resend own WhatsApp OTP. |
| 5 | POST | `/v1/admin/invites` | admin | Invite an admin. |
| 6 | POST | `/v1/admin/users/{id}/ban` | admin | Ban or unban a teacher. |
| 7 | GET | `/v1/me` | any | Own profile. |
| 8 | PUT | `/v1/me/teacher/base` | teacher | Teacher base details. |
| 9 | PUT | `/v1/me/teacher/domain` | teacher | Subjects, classes, qualifications. |
| 10 | PUT | `/v1/me/teacher/locations` | teacher | 1-10 districts, home address and home PIN. |
| 11 | POST | `/v1/me/teacher/documents/upload-url` | teacher | Mint a presigned upload. |
| 12 | POST | `/v1/me/teacher/documents` | teacher | Record an uploaded document. |
| 13 | POST | `/v1/me/teacher/complete` | teacher | Complete the profile; move to pending. |
| 14 | PUT | `/v1/me/school/profile` | school | School profile. |
| 15 | POST | `/v1/me/school/complete` | school | Complete the school profile; move to pending. |
| 16 | GET | `/v1/master/states` | any | States. |
| 17 | GET | `/v1/master/districts` | any | Districts, optionally by state or `launched_only`. |
| 18 | GET | `/v1/master/subjects` | any | Subjects. |
| 19 | GET | `/v1/master/classes` | any | Classes. |
| 20 | GET | `/v1/master/qualifications` | any | Qualifications. |
| 21 | POST | `/v1/admin/master/{type}` | admin | Create master data. |
| 22 | PUT | `/v1/admin/master/{type}/{id}` | admin | Update master data. |
| 23 | DELETE | `/v1/admin/master/{type}/{id}` | admin | Reserved; not implemented. Deactivate with 5.16. |
| 24 | GET | `/v1/admin/master/class-subjects` | admin | List class-subject mappings. |
| 25 | POST | `/v1/admin/master/class-subjects` | admin | Add a mapping. |
| 26 | DELETE | `/v1/admin/master/class-subjects/{class_id}/{subject_id}` | admin | Remove a mapping. |
| 27 | GET | `/v1/me/teacher/agreement/current` | teacher | Current terms and applicable rate. |
| 28 | POST | `/v1/me/teacher/agreement/accept` | teacher | Accept the exact terms/rate. |
| 29 | POST | `/v1/admin/agreement/terms` | admin | Publish new terms. |
| 30 | POST | `/v1/requirements` | school | Create a requirement. |
| 31 | GET | `/v1/requirements` | school/admin | List own/all requirements. |
| 32 | GET | `/v1/requirements/{id}` | school/admin | Requirement detail. |
| 33 | PUT | `/v1/requirements/{id}` | school/admin | Update a requirement. |
| 34 | PATCH | `/v1/requirements/{id}/status` | school/admin | Close, hold or reopen. |
| 35 | GET | `/v1/admin/teachers` | admin | Teacher pool/search. |
| 36 | GET | `/v1/admin/teachers/{id}` | admin | Teacher detail. |
| 37 | POST | `/v1/admin/teachers/{id}/approve` | admin | Approve a pending teacher. |
| 38 | POST | `/v1/admin/teachers/{id}/reject` | admin | Reject with reason. |
| 39 | POST | `/v1/admin/teachers/{id}/strike` | admin | Record a strike; 3 triggers ban. |
| 40 | PATCH | `/v1/admin/teachers/{id}` | admin | Manual profile correction. |
| 41 | GET | `/v1/admin/schools` | admin | School list/search. |
| 42 | GET | `/v1/admin/schools/{id}` | admin | School detail and backlog. |
| 43 | POST | `/v1/admin/schools/{id}/verify` | admin | Approve/reject school verification. |
| 44 | POST | `/v1/admin/schools/{id}/block` | admin | Block a school. |
| 45 | POST | `/v1/admin/schools/{id}/unblock` | admin | Unblock a school. |
| 46 | POST | `/v1/admin/requests` | admin | Send a teacher to a school requirement. |
| 47 | GET | `/v1/admin/requests` | admin | All requests. |
| 48 | GET | `/v1/teacher/requests` | teacher | Own requests. |
| 49 | GET | `/v1/teacher/requests/{id}` | teacher | Own request detail. |
| 50 | POST | `/v1/teacher/requests/{id}/respond` | teacher | YES/NO. |
| 51 | POST | `/v1/teacher/requests/{id}/interview-response` | teacher | Accept/decline interview. |
| 52 | GET | `/v1/teacher/requests/{id}/messages` | teacher | Own candidate thread. |
| 53 | POST | `/v1/admin/messages` | admin | Send a message. |
| 54 | GET | `/v1/admin/messages` | admin | Read a thread. |
| 55 | POST | `/v1/school/requirements/{id}/messages` | school | School note on own requirement. |
| 56 | PATCH | `/v1/messages/{id}/seen` | any | Mark a message seen. |
| 57 | POST | `/v1/admin/pipeline/{id}/send_to_school` | admin | Share a candidate with the school. |
| 58 | GET | `/v1/school/requirements/{requirement_id}/pipeline` | school | Mini pipeline for one requirement. |
| 59 | GET | `/v1/school/pipeline/{id}` | school | Candidate card, history and thread. |
| 60 | POST | `/v1/school/pipeline/{id}/select` | school | Select a candidate. |
| 61 | POST | `/v1/school/pipeline/{id}/reject` | school | Reject with reason. |
| 62 | POST | `/v1/school/pipeline/{id}/schedule-interview` | school | Schedule an interview. |
| 63 | POST | `/v1/school/pipeline/{id}/interview-complete` | school | Record interview result. |
| 64 | POST | `/v1/school/pipeline/{id}/interview-no-show` | school | Report no-show; system strike. |
| 65 | POST | `/v1/school/pipeline/{id}/final-select` | school | Final selection. |
| 66 | POST | `/v1/school/pipeline/{id}/mark-joined` | school | Mark joined; create commission. |
| 67 | POST | `/v1/admin/pipeline/{id}/resync-status` | admin | Correct pipeline status. |
| 68 | GET | `/v1/admin/commissions` | admin | All commissions. |
| 69 | GET | `/v1/admin/commissions/{id}` | admin | Commission detail. |
| 70 | POST | `/v1/admin/commissions/{id}/first-salary` | admin | Record first salary. |
| 71 | POST | `/v1/admin/commissions/{id}/retention-complete` | admin/internal | Set 30-day retention. |
| 72 | POST | `/v1/admin/commissions/{id}/confirm` | admin | Confirm eligibility. |
| 73 | GET | `/v1/teacher/commissions` | teacher | Own commissions. |
| 74 | GET | `/v1/teacher/commissions/{id}` | teacher | Own commission detail. |
| 75 | POST | `/v1/admin/commissions/{id}/invoice` | admin | Create an invoice. |
| 76 | GET | `/v1/admin/invoices` | admin | All invoices. |
| 77 | GET | `/v1/admin/invoices/{id}` | admin | Invoice detail. |
| 78 | GET | `/v1/teacher/invoices` | teacher | Own invoices. |
| 79 | GET | `/v1/teacher/invoices/{id}` | teacher | Own invoice detail. |
| 80 | POST | `/v1/admin/invoices/{id}/cancel` | admin | Cancel an invoice. |
| 81 | POST | `/v1/admin/invoices/{id}/mark-paid` | admin | Record verified payment. |
| 82 | POST | `/v1/admin/commissions/{id}/mark-teacher-left` | admin | Departure and replacement. |
| 83 | POST | `/v1/admin/commissions/{id}/cancel` | admin | Cancel a commission. |
| 84 | GET | `/v1/notifications` | any | Own rendered in-app notification history with unread count. |
| 85 | GET | `/v1/admin/notification-templates` | admin | Template registry. |
| 86 | POST | `/v1/admin/notification-templates` | admin | Create a template. |
| 87 | PUT | `/v1/admin/notification-templates/{id}` | admin | Update template/Meta approval. |
| 88 | GET | `/whatsapp/webhook` | public | Meta verification challenge. |
| 89 | POST | `/whatsapp/webhook` | public | Inbound WhatsApp and delivery events. |
| 90 | POST | `/v1/internal/jobs/daily` | internal | Daily jobs. |
| 91 | POST | `/v1/internal/jobs/hourly` | internal | Hourly OTP cleanup. |
| 92 | GET | `/healthz` | public | Liveness. |
| 93 | GET | `/v1/internal/health` | internal | Readiness and job health. |
| 94 | POST | `/v1/auth/login` | public | Email/password sign-in; returns access token and sets refresh cookie. |
| 95 | POST | `/v1/auth/refresh` | public | Rotate the refresh cookie and return a new access token. |
| 96 | POST | `/v1/auth/logout` | public | Revoke the current session family and clear the cookie. |
| 97 | POST | `/v1/auth/verify-email` | public | Consume an email-verification token. |
| 98 | POST | `/v1/auth/resend-verification` | public | Send a new verification email; generic success. |
| 99 | POST | `/v1/auth/forgot-password` | public | Send a password-reset email; generic success. |
| 100 | POST | `/v1/auth/reset-password` | public | Consume a reset token and set a new password. |
| 101 | POST | `/v1/auth/change-password` | any | Change own password with the current password. |
| 102 | POST | `/v1/auth/invite/accept` | public | Accept an admin invite and set the password. |
| 103 | GET | `/v1/legal/current` | public | Current terms and privacy versions, URLs and effective dates. |
| 104 | POST | `/v1/auth/change-mobile` | any | Start a verified mobile-number change. |
| 105 | GET | `/v1/me/teacher/documents` | teacher | List own current documents. |
| 106 | POST | `/v1/me/teacher/documents/{id}/preview-url` | teacher | Mint a short-lived preview URL for an own document. |
| 107 | POST | `/v1/admin/teachers/bulk` | admin | Bulk approve or reject teachers. |
| 108 | POST | `/v1/admin/teachers/{id}/documents/{document_id}/preview-url` | admin | Mint a short-lived admin preview URL. |
| 109 | POST | `/v1/me/onboarding/events` | teacher | Record an allowlisted onboarding event. |
| 110 | GET | `/v1/admin/onboarding/funnel` | admin | Read onboarding funnel counts. |
| 111 | GET | `/v1/master/class-subjects` | any authenticated | List valid class-subject pairs for onboarding. |
| 112 | POST | `/v1/me/school/contact/phone/request-otp` | school | Send a WhatsApp OTP to the saved school contact phone. |
| 113 | POST | `/v1/me/school/contact/phone/verify-otp` | school | Verify the saved school contact phone. |
| 114 | POST | `/v1/me/school/contact/email/request-verification` | school | Send a verification link to the saved school contact email. |
| 115 | POST | `/v1/me/school/contact/email/verify` | public | Consume the school contact email verification token. |
| 116 | POST | `/v1/me/school/documents/upload-url` | school | Mint a private upload URL for an optional school verification document. |
| 117 | POST | `/v1/me/school/documents` | school | Record an uploaded school verification document. |
| 118 | GET | `/v1/me/school/documents` | school | List own current school verification documents. |
| 119 | GET | `/v1/school-documents/{id}/preview-url` | school/admin | Preview an own school document or any school document as admin. |
| 120 | DELETE | `/v1/me/school/documents/{id}` | school | Remove a current school verification document without deleting history. |
| 121 | GET | `/v1/master/boards` | any authenticated | Active boards for school selection. |
| 122 | GET | `/v1/master/school-types` | any authenticated | Active school types for school selection. |
| 123 | GET | `/v1/admin/master` | admin | Read all master data for the admin console. |
| 124 | GET | `/v1/admin/master/{type}` | admin | Filtered, paginated master list with facets. |
| 125 | GET | `/v1/admin/master/class-subjects/grouped` | admin | Grouped, paginated class-subject mappings. |
| 126 | GET | `/v1/master/pincodes/{pincode}` | any authenticated | Resolve a 6-digit PIN to state/district/locality for validation and onboarding suggestion. |
| 127 | GET | `/v1/master/pincodes` | any authenticated | List active PINs for a district, with locality name, for the state/district/area picker. |
| 128 | GET | `/v1/school/requirements/{id}/messages` | school | Requirement-level notes visible to the own school. |
| 129 | GET | `/v1/admin/notification-settings` | admin | Read role-level channel settings. |
| 130 | PUT | `/v1/admin/notification-settings/{role}` | admin | Update one role's channel settings. |
| 131 | GET | `/v1/admin/notifications` | admin | Filterable delivery log without PII addresses or payloads. |
| 132 | POST | `/v1/admin/notifications/{id}/retry` | admin | Manually requeue one retryable email row. |
| 133 | GET | `/v1/admin/email-delivery-settings` | admin | Read global email provider settings with masked credentials. |
| 134 | PUT | `/v1/admin/email-delivery-settings` | admin | Update global email provider, sender or credentials. |
| 135 | GET | `/v1/master/hiring-types` | any authenticated | Active hiring types for requirement selection. |
| 136 | GET | `/v1/master/experience-levels` | any authenticated | Active experience levels for requirement selection. |
| 137 | PATCH | `/v1/notifications/{id}/read` | any | Mark one own in-app notification read. |
| 138 | POST | `/v1/notifications/read-all` | any | Mark all own unread in-app notifications read. |
| 139 | GET | `/v1/admin/team/members` | admin (`team_access`) | List/filter admin team members. |
| 140 | POST | `/v1/admin/team/members` | admin (`team_access`) | Invite or directly create an admin team member. |
| 141 | GET | `/v1/admin/team/members/{id}` | admin (`team_access`) | Read one admin team member. |
| 142 | PATCH | `/v1/admin/team/members/{id}` | admin (`team_access`) | Update a team member's name, mobile or role. |
| 143 | POST | `/v1/admin/team/members/{id}/suspend` | admin (`team_access`) | Suspend an admin member. |
| 144 | POST | `/v1/admin/team/members/{id}/reactivate` | admin (`team_access`) | Reactivate a suspended or revoked admin member. |
| 145 | POST | `/v1/admin/team/members/{id}/revoke` | admin (`team_access`) | Revoke an admin member with a new temporary password. |
| 146 | POST | `/v1/admin/team/members/{id}/reset-password` | admin (`team_access`) | Set a temporary password and force password change. |
| 147 | POST | `/v1/admin/team/members/{id}/resend-invite` | admin (`team_access`) | Rotate and resend a pending admin invite. |
| 148 | DELETE | `/v1/admin/team/members/{id}/invite` | admin (`team_access`) | Cancel a pending admin invite and delete the unaccepted user. |
| 149 | GET | `/v1/admin/roles` | admin (`team_access`) | List admin roles and the permission catalog. |
| 150 | POST | `/v1/admin/roles` | admin (`team_access`) | Create a custom admin role. |
| 151 | PATCH | `/v1/admin/roles/{id}` | admin (`team_access`) | Update a role's name, description or page permissions. |
| 152 | POST | `/v1/admin/roles/{id}/archive` | admin (`team_access`) | Archive an unassigned custom role. |
| 153 | POST | `/v1/admin/roles/{id}/restore` | admin (`team_access`) | Restore an archived role. |
| 154 | GET | `/v1/admin/audit-logs` | admin (`audit_log`) | Filter and paginate admin audit logs. |
| 155 | GET | `/v1/admin/audit-logs/{id}` | admin (`audit_log`) | Read one admin audit log with redacted before/after data. |
| 156 | GET | `/v1/admin/messages/threads` | admin (`admin_messages`) | List existing admin message threads with shared unread counts. |
| 157 | POST | `/v1/admin/messages/threads/seen` | admin (`admin_messages`) | Mark admin-target messages in a thread seen. |
| 158 | POST | `/v1/admin/requests/source` | admin (`pipeline`) | Add an approved teacher to the Sourced stage. |
| 159 | POST | `/v1/admin/requests/{id}/send` | admin (`pipeline`) | Send a Sourced card as a request. |

Endpoint numbers 94–102 were appended to preserve every existing endpoint id. Endpoint 103 is the public legal-document read. Endpoints 104–110 are the onboarding-improvement additions. Endpoint 111 is the class-subject master read. Endpoints 112–120 are the school onboarding and verification additions. Endpoints 121–125 are the admin master-data and filter additions. Endpoint 126 resolves one PIN; endpoint 127 lists a district's PINs. Endpoint 128 lists requirement-level notes visible to the school. Endpoints 129–132 are the notification-management additions. Endpoints 133–134 are the admin email-delivery-settings additions. Endpoints 135–136 are the public active hiring-type and experience-level master reads. Endpoints 137–138 are the notification-history read-state additions. Endpoints 139–153 are Team & Access members and roles; 154–155 are admin audit log reads; 156–157 are the shared admin message inbox. The auth group is 16 operations, the profile/master-data/terms/legal/onboarding group is 46, the admin RBAC/audit group is 17, and the contract total is 157 ids (156 live).

## 4. Auth and admin account actions

Custom auth owns credentials in the application database. Passwords are Argon2id hashes. Access tokens are 15-minute HS256 JWTs. Refresh tokens are 30-day opaque secrets, stored only as SHA-256 hashes in `auth_sessions`, rotated on every refresh and sent in an httpOnly cookie. A used or revoked refresh token is never accepted again; presenting one revokes the whole token family.

Every protected endpoint resolves the caller in this order: verify the JWT, load `users` by the JWT `sub`, then authorise from `users.role`. Role, ban state, email-verification state and account status are never read from the token body. A token whose `users` row no longer exists is `403 NO_LOCAL_ACCOUNT`.

`POST /v1/auth/register` and the new auth endpoints 94-102 are contract additions. They replace the Supabase-only flow; the old bootstrap endpoint is removed.

### 4.1 `POST /v1/auth/register` - create a teacher or school account

**Role:** public. **Endpoint:** 1.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `email` | string | yes | Valid email; normalised to lowercase; unique. |
| `password` | string | yes | 8-128 characters; rejected if it is a known common password. Never echoed or logged. |
| `role` | string | yes | `teacher` or `school` only. `admin` is always `403 ADMIN_SELF_REGISTRATION`; any other value is `400 VALIDATION_ERROR`. |
| `mobile` | string | yes | 10-digit Indian mobile; normalised before storage; unique. |
| `full_name` | string | teacher only | Required when `role = "teacher"`; non-empty. Stored in `teachers.full_name`. |
| `school_name` | string | school only | Required when `role = "school"`; non-empty. Stored in `schools.name`. |
| `contact_person` | string | school only | Required when `role = "school"`; non-empty. Stored in `schools.contact_person`. |
| `consents.terms_version` | string | yes | Must equal the current `legal_documents` row of type `terms`. |
| `consents.privacy_version` | string | yes | Must equal the current `legal_documents` row of type `privacy`. |

**Action:** creates one `users` row with `email`, Argon2id `password_hash`, `role`, `mobile`, `account_status = 'draft'`, `email_verified_at = NULL` and `whatsapp_verified = false`. It creates the matching role profile row in the same transaction:

- teacher: `teachers.full_name = full_name`, a generated unique `teacher_code`, `approval_status = 'draft'`, `account_status = 'inactive'`.
- school: `schools.name = school_name`, `schools.contact_person = contact_person`, a generated unique `school_code`, `profile_completed = false`, `approval_status = 'draft'`, `is_active = true`.

It writes one `user_consents` row for the current terms document and one for the current privacy document, then creates a single-use `auth_tokens` row of kind `email_verification` (24-hour expiry) and enqueues `auth_verify_email` through the notification outbox. The endpoint returns without waiting for Resend.

**Success:** `201` with `{ user_id, email, role, email_verified: false, account_status: "draft" }`.

**Errors:** `400 VALIDATION_ERROR` for role-specific fields, invalid role or a malformed consent object; `403 ADMIN_SELF_REGISTRATION`; `409 ALREADY_EXISTS` when the email or mobile is already registered; `409 LEGAL_VERSION_OUTDATED` when either consent version is missing, unknown or no longer current.

**Notes:** registration is the only public writer of `users.role = 'teacher'` or `'school'`. A teacher is not requestable or visible in the admin pool until `teachers.approval_status = 'approved'`. The only writers of `role = 'admin'` are 4.5 and the one-time operator bootstrap. Mobile is collected for WhatsApp but is not verified at registration; `whatsapp_verified` stays false. Consent rows are immutable evidence and are not overwritten by later policy versions.

### 4.2 `GET /v1/auth/session` - who am I

**Role:** authenticated, any role. **Endpoint:** 2.

**Success:** `200` with the User/session projection in §2.8. `profile_completed` is read from the caller's teacher or school row; for an admin it is `true` because no profile row exists. When `role = "admin"`, the projection also includes:

```json
"admin": {
  "role_id": "uuid",
  "role_name": "string",
  "role_key": "owner | admin | null",
  "is_owner": false,
  "permissions": ["dashboard", "teachers_pending"],
  "capabilities": ["team_access", "audit_log"],
  "must_change_password": false
}
```

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 ACCOUNT_SUSPENDED` for a suspended admin; `401 AUTH_INVALID` for a revoked, archived-role or stale-`av` admin token. 4.2 is one of the two routes allowed while `must_change_password = true`.

**Notes:** cheap replacement for a separate `/v1/auth/me`. It reads no request body and writes nothing. For admins, `permissions` is the effective sorted allowlist and `capabilities` contains only the fixed capabilities granted by the built-in Owner or Admin role.

### 4.3 `POST /v1/auth/verify-mobile` - verify the WhatsApp OTP

**Role:** authenticated, any role. **Endpoint:** 3.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `mobile` | string | yes | Must match the caller's own `users.mobile` or a pending `users.pending_mobile`. |
| `otp` | string | yes | Six-digit WhatsApp code; 10-minute expiry. |

**Success:** `200` with `{ whatsapp_verified: true }`.

**Errors:** `400 VALIDATION_ERROR`, `400 OTP_INVALID`, `400 OTP_EXPIRED`; `403 FORBIDDEN` if the mobile is not the caller's own or pending number; `429 RATE_LIMITED`.

**Writes:** marks the matching `otp_logs` row verified and sets `users.whatsapp_verified = true`. When the verified mobile is `users.pending_mobile`, it also sets `users.mobile = users.pending_mobile`, clears `pending_mobile` and `pending_mobile_requested_at`, and revokes every other session family for the user. The current access token remains valid until it expires.

**Limits:** three verify attempts per hour and five per day per mobile, shared with 4.4. Exceeding either limit invalidates the outstanding code. After the S-07 pre-launch migration, the limits are computed from Postgres using `otp_logs.created_at`, `kind` and `(user_id, created_at)`; they are not edge/Redis limits. Until S-07 ships, OTP verification is not launch-ready. See `docs/TECHNOLOGY.md` §25.3.

**Notes:** this is not a login channel. There is no email OTP. `whatsapp_verified` is a worker-side send gate, not an HTTP guard: no endpoint refuses an unverified caller, and `NOT_VERIFIED` is retired.

### 4.4 `POST /v1/auth/resend-otp` - resend the WhatsApp OTP

**Role:** authenticated, any role. **Endpoint:** 4.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `channel` | string | yes | Must be `whatsapp`. `email` is rejected. |
| `mobile` | string | yes | Must match the caller's own `users.mobile` or a pending `users.pending_mobile`. |

**Success:** `200` with `{ channel: "whatsapp", sent: true, expires_in: 600 }`.

**Errors:** `400 VALIDATION_ERROR`; `403 FORBIDDEN` if the mobile is not the caller's own or pending number; `429 RATE_LIMITED` for the 60-second cooldown or the hourly/daily cap.

**Side effects:** creates a new `otp_logs` row and enqueues the `otp_verification` WhatsApp template to the supplied own or pending number. The previous outstanding code is invalidated when a new code is issued or a limit is exceeded.

### 4.5 `POST /v1/admin/invites` - invite an admin

**Role:** admin with the fixed `team_access` capability. **Endpoint:** 5.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `email` | string | yes | Valid email; normalised to lowercase; no existing user. |
| `full_name` | string | yes | 1-200 trimmed characters. |
| `mobile` | string | yes | Valid unique Indian mobile number. |
| `admin_role_id` | uuid | yes | Must reference an active role the caller may assign; Admin cannot assign Owner. |

**Action:** creates the local `users` row with `role = 'admin'`, `account_status = 'inactive'`, `member_status = 'invited'`, the selected `admin_role_id`, `password_hash = NULL` and `email_verified_at = NULL`. It creates a single-use `auth_tokens` row of kind `admin_invite` (7-day expiry) and enqueues `auth_admin_invite` through the notification outbox. There is no admin profile table and no password in the invite request.

**Success:** `201` with `{ user_id, email, role: "admin", account_status: "inactive", full_name, mobile, admin_role_id, invite_expires_at }`.

**Errors:** `400 VALIDATION_ERROR`; `403 FORBIDDEN`; `409 ALREADY_EXISTS`.

**Notes:** this compatibility route is equivalent to 7.15 `POST /v1/admin/team/members` with `mode = "invite"`. Admin is invite-only or direct-created through Team & Access; 4.1 never creates an admin. The first admin is provisioned by the one-time operator bootstrap or `ADMIN_OWNER_EMAIL` promotion described in `docs/TECHNOLOGY.md` §11.7; it is not an HTTP route. Invite emails are asynchronous; a failed email never rolls back the admin row.

### 4.6 `POST /v1/admin/users/{id}/ban` - ban or unban a teacher

**Role:** admin. **Endpoint:** 6. `{id}` is the `users.id`, not the teacher profile id.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `ban` | boolean | yes | `true` bans; `false` unbans. |
| `reason` | string | yes when `ban = true` | Required and non-empty for a ban. |

**Ban action:** writes `users.account_status = 'suspended'`, `teachers.is_banned = TRUE`, `teachers.account_status = 'suspended'` and `teachers.banned_at`, then revokes every `auth_sessions` row for the user in the same transaction. There is no external provider call. There is no `users.is_banned` column in v9 (S-02); do not write one.

**Unban action:** clears `teachers.is_banned`, restores `users.account_status` and `teachers.account_status` to `active`, and leaves sessions revoked; the user must sign in again.

**Success:** `200` with `{ user_id, role, account_status, is_banned }`.

**Errors:** `400 VALIDATION_ERROR` when a ban has no reason; `404 NOT_FOUND`.

**Notes:** only teachers are banned here. Schools are blocked through `schools.is_active` (7.10-7.11); admins are owner-managed. The three-strike auto-ban and every manual ban use this same service, so no code path can leave a live session. `teachers.strike_count` is not trigger-synced (S-18); update it atomically with the strike.

### 4.7 `POST /v1/auth/login` - sign in with email and password

**Role:** public. **Endpoint:** 94.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `email` | string | yes | Valid email; normalised to lowercase. |
| `password` | string | yes | Never echoed or logged. |

**Success:** `200` with:

```json
{
  "access_token": "jwt",
  "token_type": "Bearer",
  "expires_in": 900,
  "user": { "user_id": "uuid", "role": "teacher", "email": "string", "email_verified": true }
}
```

The response sets `Set-Cookie: rbm_refresh=<opaque>; HttpOnly; Secure; SameSite=Lax; Path=/v1/auth; Max-Age=2592000`.

**Errors:** `400 VALIDATION_ERROR`; `401 INVALID_CREDENTIALS` for an unknown email or wrong password (one generic response); `403 EMAIL_NOT_VERIFIED`; `403 ACCOUNT_SUSPENDED` (including suspended or revoked admins); `429 ACCOUNT_LOCKED` after five failures in 15 minutes, with `Retry-After`; `429 RATE_LIMITED`.

**Notes:** login is email + password only. WhatsApp OTP is not a login channel. An admin login returns the same session shape; the admin access projection and `must_change_password` flag are read from 4.2. Admin access tokens carry `av = users.access_version`. The refresh cookie is accepted only by the auth endpoints. All cookie-bearing auth endpoints require an `Origin` header on the configured web-origin allowlist; CORS never uses `*` with credentials. The access token is held in memory, not `localStorage`.

### 4.8 `POST /v1/auth/refresh` - rotate the session

**Role:** public; requires the refresh cookie. **Endpoint:** 95.

**Success:** `200` with a new `access_token`, `expires_in`, and a rotated `rbm_refresh` cookie. The old token is marked replaced and can never be used again.

**Errors:** `401 AUTH_INVALID` for a missing, expired, revoked, replaced or unknown refresh token; `429 RATE_LIMITED`.

**Notes:** refresh tokens are single-use and belong to a family. Presenting a replaced or revoked token revokes the whole family and fails closed. A successful refresh does not extend the user's absolute 30-day session beyond the configured family lifetime.

### 4.9 `POST /v1/auth/logout` - sign out

**Role:** public; requires the refresh cookie. **Endpoint:** 96.

**Success:** `204` with no body; the current session family is revoked and the cookie is cleared.

**Errors:** none for a missing or already-revoked cookie; logout is idempotent.

### 4.10 `POST /v1/auth/verify-email` - consume a verification token

**Role:** public. **Endpoint:** 97.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `token` | string | yes | Opaque single-use token from the verification email. |

**Success:** `200` with:

```json
{
  "access_token": "jwt",
  "token_type": "Bearer",
  "expires_in": 900,
  "user": { "user_id": "uuid", "role": "teacher", "email": "string", "email_verified": true, "account_status": "active" },
  "next": "/onboarding/teacher"
}
```

The response sets `Set-Cookie: rbm_refresh=<opaque>; HttpOnly; Secure; SameSite=Lax; Path=/v1/auth; Max-Age=2592000`. `next` is `/onboarding/teacher` or `/onboarding/school`.

**Writes:** sets `users.email_verified_at`, `users.account_status = 'active'` and `users.last_login_at`, marks the token used, and creates a new `auth_sessions` family in one transaction. The session is the same shape as 4.7.

**Errors:** `400 AUTH_TOKEN_INVALID` for an unknown, used or tampered token; `400 AUTH_TOKEN_EXPIRED` after 24 hours; `403 ACCOUNT_SUSPENDED` if the account is suspended.

**Notes:** login is refused until this succeeds. Verification now signs the teacher or school in directly; the admin invite path remains 4.15. The endpoint is cookie-bearing, so it requires an allowed `Origin` header under §4.16. A used token cannot be replayed; the client must sign in normally after a successful verification if the cookie is unavailable.

### 4.11 `POST /v1/auth/resend-verification` - resend the verification email

**Role:** public. **Endpoint:** 98.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `email` | string | yes | Valid email. |

**Success:** `200` with `{ sent: true }`, whether or not the account exists. If an unverified account exists, old unused verification tokens are invalidated and `auth_verify_email` is enqueued.

**Errors:** `400 VALIDATION_ERROR`; `429 RATE_LIMITED` (3 per hour per email).

**Notes:** the response never reveals whether the email is registered.

### 4.12 `POST /v1/auth/forgot-password` - request a reset email

**Role:** public. **Endpoint:** 99.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `email` | string | yes | Valid email. |

**Success:** `200` with `{ sent: true }`, whether or not the account exists. If an active account exists, old unused reset tokens are invalidated and `auth_reset_password` is enqueued.

**Errors:** `400 VALIDATION_ERROR`; `429 RATE_LIMITED` (3 per hour per email).

**Notes:** the response never reveals whether the email is registered.

### 4.13 `POST /v1/auth/reset-password` - consume a reset token

**Role:** public. **Endpoint:** 100.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `token` | string | yes | Opaque single-use token from the reset email. |
| `new_password` | string | yes | 8-128 characters; validated like register. |

**Success:** `200` with `{ password_changed: true }`. Sets the new Argon2id hash, marks the token used, marks the email verified if it was not, revokes every session for the user and clears the refresh cookie.

**Errors:** `400 AUTH_TOKEN_INVALID`; `400 AUTH_TOKEN_EXPIRED` after 1 hour; `400 VALIDATION_ERROR`.

**Notes:** a reset link is valid once. A second use fails; the user must request a new email.

### 4.14 `POST /v1/auth/change-password` - change own password

**Role:** authenticated, any role. **Endpoint:** 101.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `current_password` | string | yes | Never echoed or logged. |
| `new_password` | string | yes | 8-128 characters; different from the current password. |

**Success:** `200` with `{ password_changed: true }`. Sets the new hash, revokes every session, clears the refresh cookie and requires a fresh sign-in. For an admin it also clears `must_change_password` and increments `access_version`, invalidating all earlier admin tokens; the password change is audited as `auth.password_changed`.

**Errors:** `400 VALIDATION_ERROR`; `401 INVALID_CREDENTIALS` when the current password is wrong; `403 PASSWORD_CHANGE_REQUIRED` does not block this route.

### 4.15 `POST /v1/auth/invite/accept` - accept an admin invite

**Role:** public. **Endpoint:** 102.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `token` | string | yes | Opaque single-use token from the admin invite email. |
| `password` | string | yes | 8-128 characters; validated like register. |
| `full_name` | string | yes for new invites | 1-200 trimmed characters. |
| `mobile` | string | yes for new invites | Valid unique Indian mobile number. |

**Success:** `200` with `{ user_id, email, role: "admin", account_status: "active" }`. Sets the Argon2id hash, marks the invite token used, sets `email_verified_at`, stores the verified profile fields, sets `member_status = "active"` and activates the admin. It also increments `access_version` so earlier tokens stay invalid. The client then signs in through 4.7.

**Errors:** `400 AUTH_TOKEN_INVALID`; `400 AUTH_TOKEN_EXPIRED` after 7 days; `400 VALIDATION_ERROR` (including a duplicate mobile field issue); `409 ALREADY_EXISTS` on a concurrent mobile collision; `409 ROLE_ARCHIVED` when the assigned role is archived.

### 4.16 Session transport

- Access token: HS256 JWT, issuer `rbm-api`, audience `rbm-web`, 15-minute expiry, `sub` = `users.id`. For admins only, the token also carries `av = users.access_version`; a missing or mismatched `av` returns `401 AUTH_INVALID`.
- Refresh token: 32 random bytes, base64url; store only `sha256(token)`; 30-day family lifetime.
- Cookie: `rbm_refresh`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/v1/auth`, no `Domain` attribute.
- CORS: allow only the configured web origins, with credentials. No `*`.
- CSRF: the refresh cookie is `SameSite=Lax` and every cookie-bearing route rejects a disallowed or missing `Origin`. No CSRF token header is required in Phase 1.
- Rotation: every refresh revokes the presented token and issues a replacement in the same family. Reuse of a replaced or revoked token revokes the family.
- Logout, ban, password reset and password change revoke sessions. Unban does not restore old sessions.

### 4.17 `POST /v1/auth/change-mobile` - start a verified mobile-number change

**Role:** authenticated, any role. **Endpoint:** 104.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `mobile` | string | yes | New number; normalised; not already used by another user. |

**Success:** `200` with `{ pending_mobile, otp_sent: true, expires_in: 600 }`.

**Errors:** `400 VALIDATION_ERROR`; `409 ALREADY_EXISTS` when the number belongs to another user; `429 RATE_LIMITED` for the 60-second cooldown or the hourly/daily cap.

**Writes:** sets `users.pending_mobile` and `users.pending_mobile_requested_at`, invalidates prior outstanding OTPs for the caller, and enqueues `otp_verification` to the new number. It does not change `users.mobile` or `whatsapp_verified`; 4.3 promotes the pending number only after OTP verification.

**Notes:** a teacher may change the number until approval. After approval, the same route remains available but the change requires re-verification and revokes every other session family. There is no admin-only mobile change route.

## 5. Profile, documents, master data and terms

The teacher profile is a wizard: 5.2 base, 5.3 domain, 5.4 locations, 5.5–5.6 documents, then 5.7 complete. Only 5.7 moves `teachers.approval_status` to `pending`; only 7.3 moves it to `approved` or 7.4 to `rejected`. The school profile is a resumable wizard: 5.8 identity and location, 5.29-5.32 verified contacts, 5.33-5.37 optional documents, then 5.9 submit. Only 5.9 moves `schools.approval_status` to `pending`; only 7.9 writes `approved` or `rejected`.

All profile writes resolve the teacher or school from the authenticated `users.id`, never from the body. A caller cannot write another user's profile.

Until a teacher submits 5.7 (`submitted_for_review_at` set) or a school submits 5.9 (`submitted_at` set), every operational teacher/school endpoint returns `409 ONBOARDING_INCOMPLETE`. Onboarding, `/v1/me`, `/v1/master/*`, `/v1/legal/*` and account settings remain available. A school critical edit or document change that clears `submitted_at` closes the gate again until it resubmits. Admins are never gated. The current implementation applies this guard to the requirement routes (6.1-6.5); the remaining operational groups of this contract follow the same rule.

### 5.1 `GET /v1/me` — own profile

**Role:** teacher, school or admin. **Endpoint:** 7.

**Success:** `200` with `{ user, teacher? , school? }`.

- `user` is the User/session projection in §2.8.
- `teacher` is the Teacher summary when the caller is a teacher.
- `school` is the School summary when the caller is a school. The summary includes `updated_at`, the last successful profile write.
- Admin returns `{ user }`; there is no admin profile row.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`.

### 5.2 `PUT /v1/me/teacher/base` — teacher base details

**Role:** teacher. **Endpoint:** 8.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `full_name` | string | yes | Non-empty. Wire name for `teachers.full_name`; API v2.9 calls it "name". |
| `gender` | string | yes | `male`, `female`, `other`. |
| `date_of_birth` | date | yes | `YYYY-MM-DD`; not in the future. |
| `marital_status` | string | yes | `single`, `married`, `divorced`, `widowed`. |
| `english_level` | string | yes | `basic`, `intermediate`, `advanced`, `fluent`. |
| `has_conveyance` | boolean | yes | No default at submit; send an explicit true or false. |
| `experience_months` | integer | yes | `>= 0`. |
| `expected_salary` | number | yes | INR; `> 0`. |
| `salary_type` | string | yes | `hourly`, `monthly`, `both`. |
| `about` | string | no | Free text. |

**Success:** `200` with the updated Teacher summary.

**Errors:** `400 VALIDATION_ERROR`; `401`; `403 FORBIDDEN`; `404 NOT_FOUND` if the teacher profile is missing; `409 TEACHER_DELETED` if soft-deleted.

**Notes:** this is a partial-update endpoint in practice: omitted optional fields keep their current values. All fields except `about` must be present before 5.7 can submit. It does not change approval or account status.

### 5.3 `PUT /v1/me/teacher/domain` — subjects, classes and qualifications

**Role:** teacher. **Endpoint:** 9.

```json
{
  "class_subjects": [
    {
      "class_id": "uuid",
      "subject_id": "uuid"
    }
  ],
  "qualifications": [
    {
      "qualification_id": "uuid",
      "specialization": "string|null",
      "institute_name": "string|null",
      "board_university": "string|null",
      "passing_year": 0,
      "percentage": 0
    }
  ]
}
```

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `class_subjects` | object[] | yes | At least one unique `(class_id, subject_id)` pair. Every pair must exist in `class_subjects`; duplicates are deduplicated. |
| `qualifications` | object[] | yes | At least one; replaces the teacher's qualification rows. Each `qualification_id` must exist. |

**Success:** `200` with the updated Teacher summary. `subjects`, `classes` and `class_subjects` are all returned; `subjects` and `classes` are derived unions of the exact pairs.

**Errors:** `400 VALIDATION_ERROR` when a pair is not allowed for its class; `404 NOT_FOUND` for an unknown qualification; `409 TEACHER_DELETED`.

**Notes:** `teacher_class_subjects` is the source of truth for what the teacher can teach. `teacher_subjects` and `teacher_classes` are derived for existing filters and summaries and must not be treated as independent selections. API v2.9 names `qualification_ids`; the schema stores per-qualification detail, so this contract uses a `qualifications` array that carries the id plus optional detail. A client that has only ids may send `{ "qualification_id": "uuid" }` objects. This is a contract addition; see §16.1.

### 5.4 `PUT /v1/me/teacher/locations` — commute districts

**Role:** teacher. **Endpoint:** 10.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `district_ids` | uuid[] | yes | 1–10 unique districts, across any states. |
| `home_pincode` | string | yes | 6-digit Indian PIN. Must exist in `pincodes`; stored as `teachers.home_pincode`. |
| `address` | string | yes | Home address, 1–1000 characters; stored as `teachers.address`. |

**Success:** `200` with the updated Teacher summary (`address` and `home_pincode` included).

**Errors:** `400 VALIDATION_ERROR` for zero, more than 10, duplicates or unknown district ids; a malformed or unknown `home_pincode` (unknown PIN error: `We couldn't find PIN code {pincode}. Check the 6 digits and try again.`); or a missing/too-long `address`; `409 TEACHER_DELETED`.

**Notes:** the database allows more than 10 districts; the service enforces the limit. Matching is district-level only. The teacher's home address and PIN are coarse profile location data and are not used for matching.

### 5.5 `POST /v1/me/teacher/documents/upload-url` — mint a private upload URL

**Role:** teacher. **Endpoint:** 11.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `doc_type` | string | yes | `photo`, `qualification_certificate` or `resume` only. |
| `original_filename` | string | yes | Non-empty; stored for display. |
| `mime_type` | string | yes | `image/jpeg` or `image/png` for `photo`; `application/pdf` for `resume`; `application/pdf`, `image/jpeg` or `image/png` for `qualification_certificate`. |
| `size_bytes` | integer | yes | `photo` <= 5 MB; `resume` <= 10 MB; `qualification_certificate` <= 10 MB. |

**Success:** `200` with `{ upload_url, storage_key, expires_in }`.

**Errors:** `400 VALIDATION_ERROR` for a missing filename, unsupported MIME type or oversize file; `400 UNSUPPORTED_DOC_TYPE` when `doc_type` is outside the MVP allowlist.

**Notes:** the bucket is private and the PUT is short-lived. The API never proxies or inspects file bytes. The returned `storage_key` is the only key this teacher may record in 5.6; it is persisted in `teacher_documents.file_url`, never a public URL (S-06). The schema accepts seven document types for later phases; the API accepts the three MVP types. Limits are validated at presign time and repeated at record time.

### 5.6 `POST /v1/me/teacher/documents` — record an uploaded document

**Role:** teacher. **Endpoint:** 12.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `doc_type` | string | yes | Same MVP allowlist as 5.5. |
| `storage_key` | string | yes | A key previously issued to this teacher by 5.5. |
| `original_filename` | string | yes | Same value used at presign. |
| `mime_type` | string | yes | Same value used at presign. |
| `size_bytes` | integer | yes | Same value used at presign and within the 5.5 limit. |

**Success:** `201` with the Teacher document projection.

**Errors:** `400 VALIDATION_ERROR`; `400 UNSUPPORTED_DOC_TYPE`; `403 FORBIDDEN` if the key was not issued to this teacher; `409 TEACHER_DELETED`.

**Notes:** the record starts `verification_status = 'pending'` and `is_current = true`. If a current document of the same `doc_type` exists, the prior row is marked `is_current = false` in the same transaction; only one current document per type exists. There is no teacher-facing endpoint to change `verification_status` or delete history. `storage_key` maps to `teacher_documents.file_url` in v9 (S-06).

### 5.7 `POST /v1/me/teacher/complete` — submit the profile for review

**Role:** teacher. **Endpoint:** 13. No body.

**Precondition:** the teacher has a current accepted commission agreement (5.22). The wizard's earlier steps are not individually gated, but this last step is.

**Success:** `200` with `{ profile_completed: true, approval_status: "pending" }`.

**Errors:** `400 VALIDATION_ERROR` if required profile sections are missing (including `address` and `home_pincode` from 5.4); `409 AGREEMENT_REQUIRED`; `409 TEACHER_DELETED`.

**Writes:** `teachers.profile_completed = true`, `teachers.submitted_for_review_at = now()`, `teachers.approval_status = 'pending'`, `teachers.rejection_reason = NULL`, and `teachers.current_step` to the review/status step. It does not approve the teacher and does not add them to the admin pool or make them requestable. A `rejected` teacher may correct the profile and call this again to return to `pending`; a `draft` teacher uses the same path. A resubmission writes a `teacher_verification_history` row and records a `resubmitted` onboarding event.

### 5.8 `PUT /v1/me/school/profile` — school profile

**Role:** school. **Endpoint:** 14.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `name` | string | yes | School name. |
| `contact_person` | string | no | — |
| `phone` | string | no | School contact number. |
| `email` | string | no | School contact email; not the login identity. |
| `address` | string | no | — |
| `pincode` | string | no | 6-digit Indian PIN. When present, must exist in `pincodes`; the server derives `district_id` from the resolved PIN and ignores a client-sent `district_id` that conflicts. |
| `district_id` | uuid | no | Must exist in active `districts`. When `pincode` is present, this is derived from the PIN and locked in onboarding. |
| `school_type_id` | uuid | no | Must reference an active `school_types` row. |
| `board_id` | uuid | no | Must reference an active `boards` row. |
| `school_type` | string | no | Legacy display cache only; new clients send `school_type_id`. |
| `board` | string | no | Legacy display cache only; new clients send `board_id`. |
| `website` | string | no | — |
| `established_year` | integer | no | — |

**Success:** `200` with the updated School summary.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND` for an unknown district.

**Notes:** the school is resolved from the token. New clients send `school_type_id` and `board_id`; the service writes the matching names into the legacy `school_type`/`board` display cache for existing readers and admin filters. On `onboarding_version = 2`, changing `phone` resets `contact_phone_verified_at`, and changing `email` resets `contact_email_verified_at`. A valid `pincode` resolves the district from the PIN master; onboarding treats district as PIN-locked (change PIN to change district). If an approved school changes a critical field (`name`, `board_id`, `school_type_id`, `address`, `district_id`, `phone`, `email`), the service sets `approval_status = 'draft'`, sets `verification_required = true`, clears `submitted_at`, and writes a `school_verification_history` row; publishing and admin sourcing then stop until 5.9 and 7.9 complete again. `contact_person`, `pincode`, `website` and `established_year` are non-critical and do not reopen review. Existing `onboarding_version = 1` schools keep the old semantics and are not forced into the new flow. This endpoint does not change `is_active`.

### 5.9 `POST /v1/me/school/complete` — complete the school profile

**Role:** school. **Endpoint:** 15. No body.

**Success:** `200` with `{ profile_completed: true, approval_status: "pending", account_status: "active", submitted_at: "timestamp", onboarding_version: 1|2 }`.

**Errors:** `400 VALIDATION_ERROR` if required school fields are missing or the saved contact phone/email are not verified; field errors name `phone` or `email`.

**Writes:** `schools.profile_completed = true`, `schools.approval_status = 'pending'`, `schools.submitted_at = now()`, `schools.verification_required = false`, `schools.rejection_reason = NULL`, and one `school_verification_history` row with `previous_status`, `new_status = 'pending'` and `remarks = 'submitted'`. It does not write `users.account_status`; email verification already activated the account. It does not approve the school and does not publish draft requirements.

**Notes:** required fields are `name`, `contact_person`, `phone`, `email`, `address`, `district_id`, `school_type_id` and `board_id`. On `onboarding_version = 2`, the saved contact phone and contact email must be verified first; documents are optional. A `rejected` or `draft` school may correct the profile and resubmit. Until 7.9 approves the school, 6.1 with `status = "open"`, 6.5 setting `open`, 8.1 send-request and 8.12 send-to-school return `409 SCHOOL_NOT_VERIFIED`. Existing `onboarding_version = 1` schools keep the contact-verification grandfathering, but completion now requires the `school_type_id` and `board_id` FKs; the migration backfills them from the legacy text values, and a v1 school with no legacy value must select both before completing.

### 5.10 `GET /v1/master/states` — states

**Role:** any authenticated role. **Endpoint:** 16.

**Success:** `200` with `data: { items: [{ id, name }] }`. Bounded reference list; no pagination object.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`.

### 5.11 `GET /v1/master/districts` - districts

**Role:** any authenticated role. **Endpoint:** 17. Optional query `state_id` and `launched_only` (`true` or `false`).

**Success:** `200` with `data: { items: [{ id, state_id, name, is_launched }] }`. Active districts only. When `launched_only=true`, active but unlaunched districts (`is_launched = false`) are excluded. Bounded reference list; no pagination object.

**Errors:** `400 VALIDATION_ERROR` for a malformed `state_id` or `launched_only`.

### 5.11a `GET /v1/master/pincodes/{pincode}` - resolve PIN

**Role:** any authenticated role. **Endpoint:** 126.

**Success:** `200` with `data: { pincode, state: { id, name }, district: { id, name, state_id }, locality_name, is_launched }`.

**Errors:** `400 VALIDATION_ERROR` for a malformed PIN (must be 6 digits); `404 NOT_FOUND` when the PIN is not in the master (message: `We couldn't find PIN code {pincode}. Check the 6 digits and try again.`).

**Notes:** a real PIN in a district with `is_launched = false` still returns `200` with `is_launched: false`; the client shows `We are not launched in {district} yet.` and does not treat it as an error.

### 5.11b `GET /v1/master/pincodes` - district PINs

**Role:** any authenticated role. **Endpoint:** 127. Required query `district_id`.

**Success:** `200` with `data: { items: [{ pincode, locality_name, is_launched }] }`, ordered by `pincode`. Bounded per district; no pagination object.

**Errors:** `400 VALIDATION_ERROR` for a missing or malformed `district_id`.

### 5.12 `GET /v1/master/subjects` — subjects

**Role:** any authenticated role. **Endpoint:** 18.

**Success:** `200` with `data: { items: [{ id, name }] }`. Bounded reference list.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`.

### 5.13 `GET /v1/master/classes` — classes

**Role:** any authenticated role. **Endpoint:** 19.

**Success:** `200` with `data: { items: [{ id, name }] }`. Bounded reference list. "Class" means a teaching level, not a room of students.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`.

### 5.14 `GET /v1/master/qualifications` — qualifications

**Role:** any authenticated role. **Endpoint:** 20.

**Success:** `200` with `data: { items: [{ id, name, category }] }`. Bounded reference list.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`.

### 5.14a `GET /v1/master/boards` — boards

**Role:** any authenticated role. **Endpoint:** 121.

**Success:** `200` with `data: { items: [{ id, name }] }`. Returns active boards only, ordered by `display_order` then `name`.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`.

### 5.14b `GET /v1/master/school-types` — school types

**Role:** any authenticated role. **Endpoint:** 122.

**Success:** `200` with `data: { items: [{ id, name }] }`. Returns active school types only, ordered by `display_order` then `name`.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`.

### 5.14c `GET /v1/master/hiring-types` — hiring types

**Role:** any authenticated role. **Endpoint:** 135.

**Success:** `200` with `data: { items: [{ id, name }] }`. Returns active hiring types only, ordered by `display_order` then `name`. Seed defaults are `Full time`, `Part time`, `Contract` and `Visiting`.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`.

### 5.14d `GET /v1/master/experience-levels` — experience levels

**Role:** any authenticated role. **Endpoint:** 136.

**Success:** `200` with `data: { items: [{ id, name }] }`. Returns active experience levels only, ordered by `display_order` then `name`. Seed defaults are `Fresher (less than 1 year)` (0 months), `1–2 years` (12), `2–3 years` (24), `3–4 years` (36), `4–5 years` (48) and `5+ years` (60). Active configured levels each have a non-null `min_months`; the next higher configured `min_months` is the exclusive upper boundary and the highest band is unbounded.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`.

### 5.15a `GET /v1/admin/master` — list all master data

**Role:** admin. **Endpoint:** 123.

**Success:** `200` with `data: { boards, school_types, hiring_types, experience_levels, states, districts, subjects, classes, qualifications, class_subjects }`. Each reference item is `{ id, name, is_active, display_order }`, plus nullable `min_months` for experience levels, `state_id` for districts, `is_launched` for districts and `category` for qualifications. Inactive rows are included for administration.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

### 5.15b `GET /v1/admin/master/{type}` — filtered, paginated master list

**Role:** admin. **Endpoint:** 124. `{type}` is `board`, `school_type`, `hiring_type`, `experience_level`, `state`, `district`, `subject`, `class` or `qualification`.

**Query:** `q` (trimmed, case-insensitive name contains, max 100); `status` = `all` (default) / `active` / `inactive`; `page` (default 1); `page_size` (default 50, max 100). `district` adds `state_id` (uuid). `qualification` adds `category` (trimmed, case-insensitive exact match, max 100).

**Success:** `200` with `data: { items, page, page_size, total, has_next, has_previous, facets? }`. Items use the 5.15a shape, ordered by `display_order`, then `name`, then `id`.

**Facets:** districts return `facets.states` as the full state list, each `{ id, name, is_active, display_order }`; qualifications return `facets.categories` as the distinct category strings. Facets are stable across `q` and `status`.

**Errors:** `400 VALIDATION_ERROR` for a bad `status`, non-positive page, page size above 100, malformed UUID, empty category or name search longer than 100; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

**Notes:** A well-formed but non-existent `state_id` returns an empty page. A page beyond the last page returns `items: []` with correct `total` and `has_previous`. Inactive rows are included when `status=all`.

### 5.15 `POST /v1/admin/master/{type}` — create master data

**Role:** admin. **Endpoint:** 21. `{type}` is `board`, `school_type`, `hiring_type`, `experience_level`, `state`, `district`, `subject`, `class` or `qualification`.

| Type | Body |
| --- | --- |
| `board` | `{ name, display_order?, is_active? }` |
| `school_type` | `{ name, display_order?, is_active? }` |
| `hiring_type` | `{ name, display_order?, is_active? }` |
| `experience_level` | `{ name, min_months, display_order?, is_active? }` |
| `state` | `{ name, display_order?, is_active? }` |
| `district` | `{ state_id, name, display_order?, is_active? }` |
| `subject` | `{ name, display_order?, is_active? }` |
| `class` | `{ name, display_order?, is_active? }` |
| `qualification` | `{ name, category, display_order?, is_active? }` |

**Success:** `201` with the created item.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND` for an unknown `state_id`; `409 ALREADY_EXISTS` when the name already exists in that list (case-insensitive). For `experience_level`, missing `min_months` on create, a value outside 0-1200, or an already-used starting month returns `400 VALIDATION_ERROR` on field `min_months`.

**Notes:** master data is reference data. New rows default `is_active = true` and `display_order = 0`. Names are unique per list in the service. Creating an `experience_level` requires `min_months`; each configured starting month is unique and defines the band start in stored `teachers.experience_months`, with the next higher configured start as the exclusive upper bound. Renaming a board or school type updates the denormalised `schools.board` / `schools.school_type` display cache for attached schools. Renaming a hiring type or experience level updates every matching `requirements.hiring_type` / `requirements.experience_required` snapshot in the same transaction. There is no hard delete; deactivate with 5.16. District, subject, class, qualification, hiring-type and experience-level rows remain attached to existing records after deactivation; existing requirements keep their saved option label.

### 5.16 `PUT /v1/admin/master/{type}/{id}` — update or deactivate master data

**Role:** admin. **Endpoint:** 22. Body is any subset of `{ name, state_id, category, min_months, is_active, display_order }`; at least one field must be supplied. `state_id` applies to districts, `category` to qualifications and `min_months` to experience levels.

**Success:** `200` with the updated item.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 ALREADY_EXISTS` when the new name collides case-insensitively. For `experience_level`, an out-of-range `min_months` (0-1200), a duplicate starting month, or reactivating an unconfigured level without `min_months` returns `400 VALIDATION_ERROR` on `min_months`.

**Notes:** set `is_active = false` to hide a row from the public master reads and from new selections without detaching it from existing schools, teachers or requirements. Renaming a board or school type cascades the display cache as in 5.15; renaming a hiring type or experience level updates the matching requirement snapshots. Deactivating a hiring type or experience level does not change any requirement. An inactive legacy experience level with null `min_months` may be renamed or reordered while remaining inactive; reactivating it requires a starting month. Deactivation retains `min_months` on the row, so a future reactivation must still satisfy unique starting months.

### 5.17 `DELETE /v1/admin/master/{type}/{id}` — reserved, not implemented

**Role:** admin. **Endpoint:** 23.

Master data is deactivated through 5.16 (`is_active = false`), never deleted. The route is not mounted; callers receive `404 NOT_FOUND` from the router. Class-subject mappings remain the only deletable master relation (5.20).

### 5.18 `GET /v1/admin/master/class-subjects` — list class-subject mappings

**Role:** admin. **Endpoint:** 24. Optional filters `class_id`, `subject_id`, plus `page` (default 1) and `page_size` (default 50, max 100).

**Success:** `200` with `data: { items: [{ class_id, subject_id }], page, page_size, total, has_next, has_previous }`. `total` counts mappings. Ordered by `class_id`, then `subject_id`.

**Errors:** `400 VALIDATION_ERROR` for a malformed UUID, non-positive page or page size above 100; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

**Notes:** A well-formed but non-existent filter returns an empty page. A page beyond the last page returns `items: []`.

### 5.18a `GET /v1/admin/master/class-subjects/grouped` — grouped mappings

**Role:** admin. **Endpoint:** 125. Optional filters `class_id`, `subject_id`, plus `page` (default 1) and `page_size` (default 50, max 100).

**Success:** `200` with `data: { classes: [{ id, name, is_active, display_order, subjects: [{ id, name, is_active, display_order }] }], page, page_size, total, has_next, has_previous }`. The page unit is a class, so `total` counts classes. Classes are ordered by `display_order`, then `name`; subjects within a class follow the same order.

**Notes:** Inactive classes and subjects are included and expose `is_active`. When `subject_id` is set, only classes mapped to that subject are returned and each group contains only that subject. A malformed UUID returns `400`; a well-formed but non-existent filter returns an empty page.

**Errors:** `400 VALIDATION_ERROR`; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

### 5.19 `POST /v1/admin/master/class-subjects` — add a mapping

**Role:** admin. **Endpoint:** 25.

| Field | Type | Required |
| --- | --- | --- |
| `class_id` | uuid | yes |
| `subject_id` | uuid | yes |

**Success:** `201` with `{ class_id, subject_id }`.

**Errors:** `400 VALIDATION_ERROR`; `404 CLASS_NOT_FOUND`; `404 SUBJECT_NOT_FOUND`; `409 CLASS_SUBJECT_EXISTS` when the composite primary key already has the pair.

**Notes:** never silently ignore a duplicate. Removing a class or subject cascades its mappings.

### 5.20 `DELETE /v1/admin/master/class-subjects/{class_id}/{subject_id}` — remove a mapping

**Role:** admin. **Endpoint:** 26.

**Success:** `204` with no body.

**Errors:** `404 NOT_FOUND`.

### 5.21 `GET /v1/me/teacher/agreement/current` — current commission terms

**Role:** teacher. **Endpoint:** 27.

**Success:** `200` with:

```json
{
  "terms_version": "string",
  "commission_rate_min": 30,
  "commission_rate_max": 50,
  "commission_rate_applicable": 40,
  "min_commission": 6000,
  "terms_text": "string",
  "accepted": false
}
```

The text is the rendered current terms and states the band, this teacher's exact applicable rate, that the teacher is the payer, that the school pays none, the INR 6,000 minimum, the first-salary condition, the 30-day retention condition and the invoice/payment terms. `accepted` is true when this teacher has accepted the current `terms_version`.

**Errors:** `401`; `403 FORBIDDEN`; `404 NOT_FOUND` if the teacher profile is missing.

### 5.22 `POST /v1/me/teacher/agreement/accept` — accept the exact terms and rate

**Role:** teacher. **Endpoint:** 28.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `terms_version` | string | yes | Must equal the current `platform_settings.terms_version`. |
| `commission_rate` | number | yes | Must equal the current `commission_rate_applicable`. A client cannot post its own rate. |

**Success:** `201` with the Agreement acceptance projection; an identical repeat returns `200` and creates no second row.

**Errors:** `400 VALIDATION_ERROR`; `400 COMMISSION_RATE_MISMATCH` (the only code that echoes both rates); `409 TERMS_VERSION_STALE` when the posted version is no longer current.

**Writes:** one `teacher_agreement_acceptances` row with `terms_version`, `commission_rate_shown`, `min_commission_shown`, `terms_text_snapshot`, `accepted_at`, `ip_address`, `user_agent`, `is_current = true`; the previous current acceptance for this teacher is superseded. It also updates the convenience pointers `teachers.agreement_terms_version` and `teachers.agreement_accepted_at`.

**Notes:** the accepted rate is the only rate that may ever be used for this teacher's commission. The unique key `(teacher_id, terms_version)` makes a double-tap idempotent. Publishing a new version never rewrites an old acceptance.

### 5.23 `POST /v1/admin/agreement/terms` — publish new commission terms

**Role:** admin. **Endpoint:** 29.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `terms_version` | string | yes | New, non-empty, not already published. |
| `commission_rate_min` | number | yes | `0 < min <= applicable`. |
| `commission_rate_max` | number | yes | `applicable <= max <= 100`. |
| `commission_rate_applicable` | number | yes | The exact rate quoted to every teacher who accepts this version. |
| `min_commission` | number | yes | `>= 0` per API v2.9; the INR 6,000 business floor is service-enforced, not fully DB-enforced (S-14/D10). |
| `terms_text` | string | yes | Non-empty rendered terms. |

**Success:** `200` with the published platform settings object.

**Errors:** `400 VALIDATION_ERROR`; `409 TERMS_BAND_INVALID`; `409 TERMS_VERSION_EXISTS`.

**Writes:** overwrites the singleton `platform_settings` row and sets `published_by` and `published_at`. It does not rewrite any existing `teacher_agreement_acceptances` row. Existing acceptances keep their original version, rate, minimum and text snapshot.

**Notes:** both ends of the 30–50 band are quotable. The database CHECK permits a wider band and a floor below 6,000; the service must reject a publish outside the commercial band and below the floor. The API v2.9 body validates `min_commission >= 0`, so a sub-floor publish is a known gap (S-14/D10), not a DB guarantee.

### 5.24 `GET /v1/legal/current` — current terms and privacy documents

**Role:** public. **Endpoint:** 103.

**Success:** `200` with the current `terms` and `privacy` rows:

```json
{
  "terms": { "version": "2026-12-01", "url": "/legal/terms", "effective_at": "2026-12-01T00:00:00Z", "content_hash": null },
  "privacy": { "version": "2026-12-01", "url": "/legal/privacy", "effective_at": "2026-12-01T00:00:00Z", "content_hash": null }
}
```

**Selection:** current means the row with the greatest `effective_at` that is not in the future, per `document_type`. Rows are immutable; a new version is a new row added by migration or seed.

**Errors:** `500 INTERNAL_ERROR` if either current document is missing. That is a deployment/configuration defect, not a caller error.

**Notes:** this endpoint exists so the signup form can display and submit the exact current versions required by 4.1. The placeholder URLs and null hashes in migration `0004_signup_consents` must be replaced with the real documents before launch. No authentication or PII is involved; a short public cache is acceptable.

### 5.25 `GET /v1/me/teacher/documents` — list own current documents

**Role:** teacher. **Endpoint:** 105.

**Success:** `200` with `{ items: [Teacher document] }`. Bounded by the three MVP document types; no pagination object.

**Errors:** `401`; `403 FORBIDDEN`; `404 NOT_FOUND` if the teacher profile is missing; `409 TEACHER_DELETED`.

**Notes:** only `is_current = true` rows are returned. The response never contains `storage_key` or a public URL. The teacher uses 5.26 for a short-lived preview URL.

### 5.26 `POST /v1/me/teacher/documents/{id}/preview-url` — preview an own document

**Role:** teacher. **Endpoint:** 106. No body.

**Success:** `200` with `{ preview_url, expires_in }`.

**Errors:** `404 NOT_FOUND` when the document does not exist, does not belong to the caller, or is not current; `409 TEACHER_DELETED`.

**Notes:** the URL is a short-lived presigned S3 GET, never persisted and never returned by 5.25. A teacher cannot preview another teacher's document.

### 5.27 `POST /v1/me/onboarding/events` — record an onboarding event

**Role:** teacher. **Endpoint:** 109.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `event_name` | string | yes | One of the onboarding event names in §2.8. |
| `step` | string | yes | One of the onboarding step names in §2.8. |
| `properties` | object | no | Allowlisted, PII-free keys only. |

**Success:** `204` with no body.

**Errors:** `400 VALIDATION_ERROR` for an unknown event or step or disallowed property; `403 FORBIDDEN`; `429 RATE_LIMITED`.

**Writes:** one `onboarding_events` row with `user_id` and `role` from the authenticated caller, never from the body. Server-side business actions may also write the same event names; the client must not duplicate a server-emitted event.

### 5.28 `GET /v1/master/class-subjects` - list valid class-subject pairs

**Role:** any authenticated user. **Endpoint:** 111.

**Success:** `200` with `data: { items: [{ class_id, subject_id }] }`. Bounded reference list; no pagination object.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`.

**Notes:** teachers use this to ask for classes first and then show only subjects valid for at least one selected class. The response contains ids only, no names. The admin-only mapping write routes remain 5.18-5.20.

### 5.29 `POST /v1/me/school/contact/phone/request-otp` - send school contact phone OTP

**Role:** school. **Endpoint:** 112. No body.

**Precondition:** `schools.phone` is saved and non-empty.

**Success:** `200` with `{ channel: "whatsapp", sent: true, expires_in: 600 }`.

**Errors:** `400 VALIDATION_ERROR` when the saved phone is missing; `403 FORBIDDEN`; `429 RATE_LIMITED` for the 60-second cooldown or the hourly/daily cap.

**Writes:** creates an `otp_logs` row with `kind = 'school_contact_phone'`, `user_id` and `mobile` from the authenticated school, and an OTP hash. Enqueues `otp_verification` to `schools.phone`. It does not mark the phone verified.

**Notes:** this verifies the school contact phone, which may differ from `users.mobile`. The code is six digits, valid for 10 minutes, and never returned by the API. Limits match 4.3/4.4: three verify attempts per hour and five per day per number, shared with the school-contact flow; exceeding a limit invalidates the outstanding code.

### 5.30 `POST /v1/me/school/contact/phone/verify-otp` - verify school contact phone

**Role:** school. **Endpoint:** 113.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `otp` | string | yes | Six-digit code issued by 5.29. |

**Success:** `200` with `{ contact_phone_verified: true }`.

**Errors:** `400 VALIDATION_ERROR`; `400 OTP_INVALID`; `400 OTP_EXPIRED`; `403 FORBIDDEN`; `429 RATE_LIMITED`.

**Writes:** marks the matching `otp_logs` row verified and sets `schools.contact_phone_verified_at = now()`. Verification does not by itself change `approval_status`; a phone change already reopened review at 5.8.

### 5.31 `POST /v1/me/school/contact/email/request-verification` - send school contact email link

**Role:** school. **Endpoint:** 114. No body.

**Precondition:** `schools.email` is saved and non-empty.

**Success:** `200` with `{ sent: true, expires_in: 86400 }`.

**Errors:** `400 VALIDATION_ERROR` when the saved email is missing or malformed; `403 FORBIDDEN`; `429 RATE_LIMITED` for the 60-second cooldown or the hourly cap.

**Writes:** stores a single-use SHA-256 token hash and 24-hour expiry on `schools`, and enqueues `school_contact_verify` to the saved contact email. It does not mark the email verified. A new request invalidates the prior outstanding token.

**Notes:** the token is bound to the current saved `schools.email`; changing the email at 5.8 clears the hash and expiry. This is separate from `users.email` verification.

### 5.32 `POST /v1/me/school/contact/email/verify` - consume school contact email token

**Role:** public. **Endpoint:** 115.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `token` | string | yes | Opaque single-use token from the contact verification email. |

**Success:** `200` with `{ contact_email_verified: true }`.

**Errors:** `400 VALIDATION_ERROR`; `400 AUTH_TOKEN_INVALID` for an unknown, used or superseded token; `400 AUTH_TOKEN_EXPIRED` after 24 hours.

**Writes:** sets `schools.contact_email_verified_at = now()` and clears the token hash, expiry and sent-at fields. Verification does not by itself change `approval_status`.

**Notes:** the link may be opened without a session. The endpoint returns no school data and never confirms whether an email address exists beyond the token result.

### 5.33 `POST /v1/me/school/documents/upload-url` - mint school document upload URL

**Role:** school. **Endpoint:** 116.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `doc_type` | string | yes | `registration_certificate`, `board_recognition`, `address_proof` or `signatory_id`. |
| `original_filename` | string | yes | Display name; never trusted for storage. |
| `mime_type` | string | yes | `image/jpeg`, `image/png` or `application/pdf`. |
| `size_bytes` | integer | yes | `> 0` and at most 10 MiB. |

**Success:** `200` with `{ upload_url, storage_key, expires_in }`.

**Errors:** `400 VALIDATION_ERROR`; `400 UNSUPPORTED_DOC_TYPE`; `403 FORBIDDEN`.

**Notes:** `storage_key` is a private object key issued to this school; it is never a public URL and must be recorded at 5.34. The upload URL is short-lived. School documents are optional evidence; the allowlist is deliberately narrower than the teacher document set.

### 5.34 `POST /v1/me/school/documents` - record a school document

**Role:** school. **Endpoint:** 117.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `doc_type` | string | yes | Same allowlist as 5.33. |
| `storage_key` | string | yes | A key previously issued to this school by 5.33. |
| `original_filename` | string | yes | Same value used at presign. |
| `mime_type` | string | yes | Same value used at presign. |
| `size_bytes` | integer | yes | Same value used at presign and within the 10 MiB limit. |

**Success:** `201` with the School document projection.

**Errors:** `400 VALIDATION_ERROR`; `400 UNSUPPORTED_DOC_TYPE`; `403 FORBIDDEN` if the key was not issued to this school.

**Notes:** the row starts `verification_status = 'pending'` and `is_current = true`. If a current document of the same type exists, the prior row is marked `is_current = false` in the same transaction; only one current row per type exists. On an approved `onboarding_version = 2` school, recording a document sets `approval_status = 'draft'`, `verification_required = true`, clears `submitted_at`, and writes a `school_verification_history` row; the school must resubmit. `storage_key` maps to `school_documents.file_url`; it is never returned.

### 5.35 `GET /v1/me/school/documents` - list own current school documents

**Role:** school. **Endpoint:** 118.

**Success:** `200` with `{ items: [School document] }`. Bounded by the four document types; no pagination object.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 FORBIDDEN`.

**Notes:** only current rows are returned; history is admin-only. `storage_key` and `file_url` are never returned.

### 5.36 `GET /v1/school-documents/{id}/preview-url` - preview a school document

**Role:** school (own current) or admin (any). **Endpoint:** 119.

**Success:** `200` with `{ preview_url, expires_in }`.

**Errors:** `403 FORBIDDEN`; `404 NOT_FOUND` when the document does not exist or is outside the caller's scope; a school may preview only its own current rows.

**Notes:** the URL is a short-lived presigned S3 GET, never persisted and never returned by 5.35. Admin preview is read-only; there is no per-document verification action. A school never sees another school's document; a cross-school document is `404`, never `403`.

### 5.37 `DELETE /v1/me/school/documents/{id}` - remove a current school document

**Role:** school. **Endpoint:** 120.

**Success:** `204` with no body.

**Errors:** `403 FORBIDDEN`; `404 NOT_FOUND` when the document does not exist, is not current or belongs to another school.

**Writes:** sets `is_current = false`; it does not delete the row or the stored object, so the admin history remains. On an approved `onboarding_version = 2` school, removal sets `approval_status = 'draft'`, `verification_required = true`, clears `submitted_at`, and writes a `school_verification_history` row.

**Notes:** documents are optional, so removing the last document does not block submission. The UI must warn that a document change reopens verification.

## 6. Requirements

One requirement is one subject + one class + one district + N seats. A school needing Maths for Class 9 and Maths for Class 10 creates two requirements. The pipeline runs per `(requirement, teacher)` row, not per requirement.

There is no commission or payout guard on the school side: the school is never charged. A blocked school keeps read access to its own requirements; only writes return `409 SCHOOL_BLOCKED`.

### 6.1 `POST /v1/requirements` — create a requirement

**Role:** school. **Endpoint:** 30.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `title` | string | yes | Non-empty. |
| `subject_id` | uuid | yes | Must exist. |
| `class_id` | uuid | yes | Must exist. |
| `pincode` | string | yes | 6-digit Indian PIN. Must exist in `pincodes`; the server derives and locks `district_id` from the resolved PIN. |
| `address` | string | no | Posting full address (max 255). May differ from the school profile (multi-campus). |
| `number_of_teachers` | integer | yes | `> 0`. |
| `salary_min` | number | yes | INR; `> 0`. |
| `salary_max` | number | no | INR; `>= salary_min` when present. |
| `experience_required` | string | yes | Must match an active `experience_levels.name` (max 200). |
| `hiring_type` | string | yes | Must match an active `hiring_types.name` (max 100). |
| `extra_notes` | string | no | Free text. |
| `status` | string | no | `draft` or `open`; defaults to `draft`. `open` requires an approved, unblocked school. |

**Success:** `201` with `{ id, status }`, where `status` is the created value.

**Errors:** `400 VALIDATION_ERROR`; `403 FORBIDDEN`; `404 NOT_FOUND` for an unknown subject or class; `400 VALIDATION_ERROR` for an unknown or malformed PIN (unknown PIN error: `We couldn't find PIN code {pincode}. Check the 6 digits and try again.`); `409 SCHOOL_BLOCKED`; `409 SCHOOL_NOT_VERIFIED` when `status = "open"` and the school is not approved; `409 DISTRICT_NOT_LAUNCHED` when `status = "open"` and the resolved PIN's district has `is_launched = false`.

**Writes:** `requirements` with `school_id` from the token, `district_id` derived from `pincode`, and `source_count = 0`. A `draft` row is owner-only and does not enqueue an admin notification. An `open` row enqueues `admin_new_requirement` to admins.

**Notes:** on `onboarding_version = 2`, a pending or rejected school may create and edit drafts but cannot publish until 7.9 approves it. Both `experience_required` and `hiring_type` are required and must name active admin-managed options; missing values return `400 VALIDATION_ERROR` for both fields (`Choose an experience level.`, `Choose a hiring type.`), and unknown or inactive options return field issues `Choose an experience level from the list.` / `Choose a hiring type from the list.`. The posting location can differ from the school profile (multi-campus); `pincode` derives and locks `district_id` (change PIN to change district). A draft is absent from every admin list and detail response; it becomes admin-visible only when 6.5 publishes it to `open`. The database permits null core fields and nonsensical amounts (S-05/S-32); the service must enforce the table above. `{{salary}}` in templates renders `"Rs salary_min - salary_max"`, or just `salary_min` when there is no max.

### 6.2 `GET /v1/requirements` — list requirements

**Role:** school (own) or admin (all). **Endpoint:** 31.

**Filters:** `status` (`draft`, `open`, `on_hold`, `closed`), `subject_id`, `state_id`, `district_id`, `pincode`, `page`, `limit`. `state_id` matches the requirement district's state; combine it with `district_id` to narrow to one district. `pincode` matches the requirement posting PIN (`requirements.pincode`) or, for backfilled/legacy rows, the requirement school's PIN. Pagination defaults and maximum are in §2.3.

**Success:** `200` with the list envelope in §2.2; `items` are Requirement summaries.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a teacher.

**Notes:** a blocked school keeps this read. A school sees its own drafts and published rows; an admin never sees drafts and sees all published rows. An admin `status = "draft"` filter returns an empty list rather than an error. A school never sees another school's requirements.

### 6.3 `GET /v1/requirements/{id}` — requirement detail

**Role:** school (own) or admin. **Endpoint:** 32.

**Success:** `200` with the Requirement projection in §2.8.

**Errors:** `404 NOT_FOUND` when the requirement does not exist or belongs to another school; `403 FORBIDDEN` for a role outside school/admin.

**Notes:** read, so a blocked school keeps access to its own detail. A school may read its own draft; an admin gets `404` for a draft because drafts are owner-only. A cross-school requirement is `404`, never `403`; see 12.1 and 14.2.

### 6.4 `PUT /v1/requirements/{id}` — update a requirement

**Role:** school (own `draft` or `open`) or admin (`open`/`on_hold`). **Endpoint:** 33.

**Body:** the same fields as 6.1 except `status`, including required `experience_required` and `hiring_type`. This is a full replacement of the editable requirement; omitted optional fields become `NULL`. `pincode` is required and resolves/locks `district_id` (a client-sent `district_id` is ignored). Status changes use 6.5.

**Success:** `200` with the updated Requirement projection.

**Errors:** `400 VALIDATION_ERROR` (including unknown/malformed PIN); `403 FORBIDDEN` for a role outside school/admin; `404 NOT_FOUND` when the requirement does not exist, belongs to another school, or is a draft viewed by an admin; `409 REQUIREMENT_CLOSED` when the requirement is closed; `409 SCHOOL_BLOCKED` for a school write while blocked; `409 SCHOOL_NOT_VERIFIED` when a school edits a published requirement without approval; `409 DISTRICT_NOT_LAUNCHED` when an open requirement is moved to a district with `is_launched = false`.

**Notes:** a school may update its own draft while pending or rejected, and its own open requirement only while approved. An admin may update an `open` or `on_hold` requirement, but not a closed or draft one. Both option fields must be present; a changed value must match an active hiring type or experience level, while an unchanged saved value is allowed even after that master option is deactivated. Request edits, including changing subject, class or PIN/district, never rewrite existing pipeline rows. `requirements.updated_at` is set by the service; v9 has no per-change actor or timestamp (S-29).

### 6.5 `PATCH /v1/requirements/{id}/status` — close, hold or reopen

**Role:** school (own) or admin. **Endpoint:** 34.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `status` | string | yes | `draft`, `open`, `on_hold` or `closed`. |

**Success:** `200` with the updated Requirement projection.

**Errors:** `400 VALIDATION_ERROR`; `403 FORBIDDEN` for a role outside school/admin; `404 NOT_FOUND` when the requirement does not exist, belongs to another school, or is a draft viewed by an admin; `409 SCHOOL_BLOCKED` for a school write while blocked; `409 SCHOOL_NOT_VERIFIED` when a school sets `open` without approval; `409 DISTRICT_NOT_LAUNCHED` when setting `open` for a requirement whose district has `is_launched = false`.

**Notes:** a school may set `draft` to unpublish its own published row, and may set `closed` at any time. Setting `open` from `draft`, `on_hold` or `closed` requires an approved, unblocked school; this is the explicit publish action. A draft remains owner-only and does not enqueue an admin notification when published. An admin may set `open`, `on_hold` or `closed` on non-draft rows but cannot set `draft`; draft rows are invisible to admins. The action changes only `requirements.status` and `updated_at`. It does not cancel existing pipeline rows or commissions, and it does not create a `closed_at`/actor record (v9 has none, S-29). A closed requirement refuses 6.4 updates and 8.1 new requests with `409 REQUIREMENT_CLOSED`; reopening restores both.

## 7. Admin teacher and school management

### 7.1 `GET /v1/admin/teachers` — teacher pool and search

**Role:** admin. **Endpoint:** 35.

**Filters:** `name`, `mobile`, `state_id`, `district_id`, `district_ids`, `home_pincode`, `subject_id`, `class_id`, `experience_level_id`, `status`, `approved`, `approval_status`, `submitted_before`, `sort`, `page`, `limit`.

- `name` is a case-insensitive partial match on `teachers.full_name`.
- `mobile` is a partial or exact match on the normalised mobile.
- `state_id` matches the state of any district in the teacher's commute mappings.
- `district_id` matches the teacher's commute mappings.
- `district_ids` accepts repeated query parameters (`district_ids=<uuid>&district_ids=<uuid>`), 1-100 unique district UUIDs. When combined with `state_id`, the district and state conditions must match the same commute-mapping row, so only districts in that state match. When both `district_ids` and `district_id` are supplied, `district_ids` is used.
- `home_pincode` matches the teacher's saved home PIN (`teachers.home_pincode`); teachers without a home PIN are excluded when it is supplied.
- `subject_id` and `class_id` match the teacher's mappings. When both are supplied, the filter requires one exact `teacher_class_subjects` pair; when only one is supplied, it matches that subject or class independently.
- `experience_level_id` matches an active `experience_levels` row with a configured `min_months`. It selects teachers whose stored `teachers.experience_months` is at least that starting month and below the next higher configured starting month (the highest configured band has no upper bound). Teachers with null `experience_months` are excluded. Inactive, unconfigured or unknown ids return `400 VALIDATION_ERROR` on `experience_level_id`.
- `status` filters `teachers.account_status` (`inactive`, `active`, `suspended`).
- `approved` is a boolean shorthand for `teachers.approval_status = 'approved'`. If both `status` and `approved` are supplied, both apply.
- `approval_status` filters the exact review state (`draft`, `pending`, `approved`, `rejected`) and is the server-side pending-queue filter.
- `submitted_before` is an ISO timestamp; used to find submissions older than the 24-business-hour SLA target.
- `sort` is `submitted_for_review_at:asc` for the oldest-pending queue or `created_at:desc` by default.

**Success:** `200` with the list envelope; `items` are Teacher summaries, including `contact`, `submitted_for_review_at`, `rejection_reason` and `current_step`.

**Errors:** `400 VALIDATION_ERROR` for malformed UUIDs, more than 100/duplicate `district_ids`, invalid pagination or an inactive/unconfigured/unknown `experience_level_id`; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

**Notes:** soft-deleted teachers are excluded from the list. The pool is admin-only; there is no teacher-facing browse-all-teachers endpoint. Unapproved teachers are visible to admins but not requestable.

### 7.2 `GET /v1/admin/teachers/{id}` — teacher detail

**Role:** admin. **Endpoint:** 36.

**Success:** `200` with `{ teacher, documents, strikes, verification_history, user }`.

- `teacher` is the Teacher summary, including `contact`, `submitted_for_review_at`, `rejection_reason` and `current_step`.
- `documents` are the teacher's current and superseded document records with metadata and `is_current`.
- `strikes` are the strike rows, newest first.
- `verification_history` is the approval/rejection/manual-edit trail, newest first.
- `user` is the admin-safe contact projection: `{ user_id, email, mobile, whatsapp_verified, account_status }`.

**Errors:** `404 NOT_FOUND`.

**Notes:** a soft-deleted teacher is still readable and carries `is_deleted: true`; use 7.6 only for edits, which refuses with `409 TEACHER_DELETED`. School verification has an equivalent audit trail through `school_verification_history`.

### 7.3 `POST /v1/admin/teachers/{id}/approve` — approve a pending teacher

**Role:** admin. **Endpoint:** 37. No body.

**Precondition:** `teachers.approval_status = 'pending'`. An already approved teacher returns `200` idempotently and writes no duplicate history. A `draft` or `rejected` teacher is refused; v2.9 registers no dedicated approval-state code, so this is a documented `409` gap (§16.1).

**Success:** `200` with the Teacher summary.

**Errors:** `404 NOT_FOUND`; `409` for a `draft` or `rejected` teacher (contract addition; an already approved teacher is idempotent `200`); `409 TEACHER_DELETED`.

**Writes:** `teachers.approval_status = 'approved'`, `approved_by = admin users.id`, `approved_at = now()`, `rejection_reason = NULL`, `teachers.account_status = 'active'`. Writes one `teacher_verification_history` row with the previous and new status and the admin as actor. It does not rewrite `users.account_status`; the auth account state is separate.

**Notes:** approval makes the teacher requestable and pool-visible. Enqueues `teacher_approved` to the teacher by email and in_app. A rejected teacher corrects the profile and resubmits through 5.7, which returns them to `pending`.

### 7.4 `POST /v1/admin/teachers/{id}/reject` — reject with a reason

**Role:** admin. **Endpoint:** 38.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `reason` | string | yes | Non-empty; shown to the teacher in the verification history/status. |

**Success:** `200` with the Teacher summary.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409` for a non-pending teacher (contract addition); `409 TEACHER_DELETED`.

**Writes:** `teachers.approval_status = 'rejected'`, `rejection_reason = reason`, `approved_by = admin users.id`, `approved_at = now()`, `teachers.account_status = 'inactive'`; writes one `teacher_verification_history` row. Enqueues `teacher_rejected` to the teacher by email and in_app with the reason. The teacher remains able to log in, correct the profile and resubmit through 5.7.

### 7.5 `POST /v1/admin/teachers/{id}/strike` — record a strike

**Role:** admin. **Endpoint:** 39.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `reason` | string | yes | Non-empty and specific. |
| `strike_type` | string | yes | `no_show`, `direct_to_school`, `fake_documents` or `left_within_30_days`. |

**Success:** `200` with `{ strike_id, strike_count, auto_banned }`.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 TEACHER_DELETED`.

**Writes:** one `teacher_strikes` row with `added_by = admin users.id`; increments `teachers.strike_count` atomically (v9 has no trigger, S-18). At a count of 3, invokes the same ban service as 4.6: `users.account_status`, `teachers.is_banned`, `teachers.account_status`, `banned_at` and session revocation. The strike endpoint itself never writes the ban inline.

**Notes:** `no_show` is normally recorded automatically by 8.19; use this endpoint for a no-show only when it was discovered later, and say so in the reason. Never duplicate an automatic no-show strike. `left_within_30_days` is issued here when 9.15 reports `strike_required`; 9.15 does not auto-strike. It never creates or preserves a payable commission. Never use a strike for expiry or for a teacher declining a request or interview. Enqueues `strike_warning` if that template is active.

### 7.6 `PATCH /v1/admin/teachers/{id}` — manual profile correction

**Role:** admin. **Endpoint:** 40.

**Writable fields:** the base profile fields in 5.2, the `class_subjects` pairs in 5.3 and `district_ids` in 5.4. Omitted fields keep their current values. Sending `class_subjects` replaces the exact pair set and derives the subject/class union rows.

**Not writable here:** `approval_status`, `approved_by`, `approved_at`, `rejection_reason`, `account_status`, `is_banned`, `banned_at`, `strike_count`, `is_deleted`, `deleted_at`, `teacher_code`, `user_id`. Approval, rejection, strikes and bans have dedicated endpoints; there is no teacher-deletion endpoint in the MVP, so this patch must not set `is_deleted`.

**Success:** `200` with the Teacher summary.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 TEACHER_DELETED`.

**Writes:** the corrected columns and one `teacher_verification_history` row with the admin as actor and `remarks` describing the correction. A hand-edited profile must leave a trace; do not update the teacher silently.

### 7.7 `GET /v1/admin/schools` — school list and search

**Role:** admin. **Endpoint:** 41.

**Filters:** `status`, `state_id`, `district_id`, `pincode`, `board`, `name`, `approval_status`, `page`, `limit`.

- `status` is `active` or `blocked`, mapping to `schools.is_active`.
- `state_id` matches the school district's state; combine it with `district_id` to narrow to one district.
- `pincode` matches the school's 6-digit PIN (`schools.pincode`).
- `approval_status` is `draft`, `pending`, `approved` or `rejected`.
- `name` is a case-insensitive partial match.
- `board` is an exact/partial match on the free-text board.

**Success:** `200` with the list envelope; `items` are School summaries.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

### 7.8 `GET /v1/admin/schools/{id}` — school detail and backlog

**Role:** admin. **Endpoint:** 42.

**Success:** `200` with `{ school, requirements, backlog }`.

- `school` is the School summary, including `submitted_at`, `verification_required` and `onboarding_version`.
- `documents` are the school's current and historical verification documents, newest first.
- `verification_history` is the school's `school_verification_history`, newest first, with decision, reason, admin id and timestamp.
- `requirements` are the school's published requirements, newest first; drafts are excluded.
- `backlog` is the active pipeline as Pipeline cards. "Active" means every status before `joined` plus `joined` rows that still have money work outstanding; `cancelled` and fully settled rows are excluded.

**Errors:** `404 NOT_FOUND`.

**Notes:** `approval_status` is part of the School summary. This is the admin view; the school sees its own summary but not admin-only history. A `draft` school with `submitted_at = NULL` has not entered the review queue; only `pending` rows with a submission timestamp are reviewable.

### 7.9 `POST /v1/admin/schools/{id}/verify` — approve or reject school verification

**Role:** admin. **Endpoint:** 43.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `approval_status` | string | yes | `approved` or `rejected`. |
| `reason` | string | yes when rejecting | Required and non-empty for a rejection; optional for approval. |

**Success:** `200` with the School summary.

**Errors:** `400 VALIDATION_ERROR` when a rejection has no reason; `404 NOT_FOUND`; `409 INVALID_STAGE_TRANSITION` when the school is not `pending` or has no submission.

**Writes:** `schools.approval_status`, `schools.rejection_reason`, `schools.verification_required = false`, and one `school_verification_history` row with `admin_id`, `previous_status`, `new_status`, `remarks = reason` and `created_at`. Enqueues `school_verification_result` to the school (email + in_app; not a Meta template). This is the only writer of `approved`/`rejected`; 5.9 writes only `pending`.

**Notes:** the actor, timestamp and reason are persisted in `school_verification_history`; S-12 is closed. On rejection, `schools.rejection_reason` is the school-facing reason shown on S-12; on approval it is cleared. Verification controls whether a school may publish requirements and whether an admin may send candidates; it does not block the school. A blocked school stays blocked whatever its `approval_status`, and unblocking does not approve it. Approving a school does not auto-publish its drafts or reopen its closed requirements.

### 7.10 `POST /v1/admin/schools/{id}/block` — block a school

**Role:** admin. **Endpoint:** 44.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `reason` | string | yes | Non-empty. |

**Success:** `200` with the School summary.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`.

**Writes:** `schools.is_active = false`, `schools.blocked_at = now()`, `schools.block_reason = reason`. It does not change `approval_status`. v9 has no `blocked_by` (S-29); log the admin actor.

**Notes:** a blocked school keeps read access: 5.1 (own profile), 6.2 and 6.3 (own requirements), 8.13 (own mini pipeline) and 8.14 (candidate card, history and thread). Its writes return `409 SCHOOL_BLOCKED`: 6.1 create requirement, 6.4 update requirement, 6.5 status change, 8.10 school message, 8.11 `PATCH /v1/messages/{id}/seen` for a school caller, and 8.15–8.21 select, reject, schedule, complete, no-show, final-select and mark-joined. School profile update/complete (5.8/5.9), contact verification (5.29-5.32) and school document writes (5.33-5.37) remain allowed while blocked; they are profile evidence, not marketplace actions. Existing requirements and pipeline rows are not deleted. 6.1 is refused for both `draft` and `open` creation while blocked. Admin pipeline actions are not school writes; 8.1 and 8.12 still check school approval, not block.

### 7.11 `POST /v1/admin/schools/{id}/unblock` — unblock a school

**Role:** admin. **Endpoint:** 45. No body.

**Success:** `200` with the School summary.

**Errors:** `404 NOT_FOUND`.

**Writes:** `schools.is_active = true`, `blocked_at = NULL`, `block_reason = NULL`. It does not change `approval_status`; an unapproved school is still refused at 8.1/8.12 with `409 SCHOOL_NOT_VERIFIED`.

### 7.12 `POST /v1/admin/teachers/bulk` — bulk approve or reject teachers

**Role:** admin. **Endpoint:** 107.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `action` | string | yes | `approve` or `reject`. |
| `teacher_ids` | uuid[] | yes | 1–100 unique teacher ids. |
| `reason` | string | yes when `action = reject` | One shared reason applied to every selected teacher. |

**Success:** `200` with `{ results: [{ teacher_id, status, error_code? }] }`. Each item reports its own outcome; one failed item does not roll back the others.

**Errors:** `400 VALIDATION_ERROR`; `403 FORBIDDEN` for a non-admin.

**Notes:** bulk approve is idempotent for already approved teachers and writes no duplicate history. Bulk reject rejects only `pending` teachers; a non-pending item returns `error_code = "ALREADY_EXISTS"` and writes nothing. Every decision writes the same `teacher_verification_history` row as 7.3/7.4 and enqueues the same `teacher_approved`/`teacher_rejected` email and in_app notification.

### 7.13 `POST /v1/admin/teachers/{id}/documents/{document_id}/preview-url` — preview a teacher document

**Role:** admin. **Endpoint:** 108. No body.

**Success:** `200` with `{ preview_url, expires_in }`.

**Errors:** `404 NOT_FOUND` when the teacher or document does not exist or the document does not belong to the teacher.

**Notes:** the URL is a short-lived presigned S3 GET. It is admin-only, never persisted, never sent to a school and never exposed in a list. Admin preview is allowed; there is no download action and no per-document verification action.

### 7.14 `GET /v1/admin/onboarding/funnel` — onboarding funnel counts

**Role:** admin. **Endpoint:** 110.

**Query:** `from`, `to` (ISO timestamps), optional `step`.

**Success:** `200` with `{ steps: [{ step, started, completed, dropped, conversion_rate }], totals: { started, submitted, approved, rejected, resubmitted } }`.

**Errors:** `400 VALIDATION_ERROR` for an invalid range or unknown step; `403 FORBIDDEN` for a non-admin.

**Notes:** counts are computed from `onboarding_events` and current teacher state. No PII is returned. A step's `started` count is the distinct teachers with a `step_viewed` event or that step's completion event, so a server-recorded save without a client view still counts; `completed` is the distinct teachers with the step's completion event. `conversion_rate` is a number from 0 to 1 or `null` when the denominator is zero; the client must not fabricate a percentage when it is `null`.

### 7.15 Admin Team & Access - members and roles

All routes in this subsection require an authenticated admin with the fixed `team_access` capability. A custom role never has that capability. All reads and writes are audited where state changes; writes fail with standard validation, guard and state codes.

**Shared member projection (`AdminTeamMember`):** `user_id`, `email`, `full_name` (nullable), `mobile` (nullable), `whatsapp_verified`, `member_status` (`invited | active | suspended | revoked`), `profile_complete` (full name and mobile present), `must_change_password`, `role: { id, name, builtin_key }`, `invite_expires_at` (nullable), `last_login_at` (nullable), `created_at`.

**Shared role projection (`AdminRole`):** `id`, `name`, `description`, `builtin_key` (`owner | admin | null`), `is_archived`, sorted `permissions` (18-key allowlist), `capabilities` (`team_access`, `audit_log`; built-ins only), `member_count` (all admins assigned to the role, including revoked), `can_edit`, `can_archive`.

#### 7.15.1 Team members

- `GET /v1/admin/team/members` (endpoint 139): query `q` (email/full name/mobile contains), `status`, `role_id`, `page` (default 1), `limit` (1-100, default 50). Success `200` `{ items: AdminTeamMember[], pagination }`, ordered newest first.
- `POST /v1/admin/team/members` (endpoint 140): body `{ mode: "invite" | "direct", email, full_name, mobile, admin_role_id, temporary_password? }`. Invite mode forbids `temporary_password` and returns `201` `{ member, invite_expires_at }` after enqueueing `auth_admin_invite`; direct mode requires `temporary_password` and returns `201` `{ member, temporary_password }` with an active member that must change password. Both return `400 VALIDATION_ERROR`, `403 FORBIDDEN` (including assigning Owner as non-Owner), `409 ALREADY_EXISTS` (email or mobile), `409 ROLE_ARCHIVED`. Direct creation sends no email.
- `GET /v1/admin/team/members/{id}` (endpoint 141): returns one `AdminTeamMember`; unknown/non-admin id is `404 NOT_FOUND`.
- `PATCH /v1/admin/team/members/{id}` (endpoint 142): body accepts `full_name?`, `mobile?`, `admin_role_id?`; at least one required. Email is immutable. Changing role obeys Owner assignment and last-Owner guards and bumps `access_version`; name/mobile edits apply to the existing profile. Errors `400 VALIDATION_ERROR`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 ALREADY_EXISTS`, `409 ROLE_ARCHIVED`, `409 LAST_OWNER_REQUIRED`.
- `POST /v1/admin/team/members/{id}/suspend` (endpoint 143): suspended member gets `member_status = "suspended"`, `account_status = "suspended"` and invalidated sessions. Self suspend is `409 SELF_ACTION_NOT_ALLOWED`; last active Owner is `409 LAST_OWNER_REQUIRED`.
- `POST /v1/admin/team/members/{id}/reactivate` (endpoint 144): reactivates suspended or revoked member, increments `access_version`. A revoked member still has `must_change_password = true` and the temporary password set at revoke.
- `POST /v1/admin/team/members/{id}/revoke` (endpoint 145): body `{ admin_role_id, temporary_password }`; sets `member_status = "revoked"`, `revoked_at`, `must_change_password = true`, assigned role and invalidates sessions. Self/last-owner rules apply; Admin cannot revoke an Owner.
- `POST /v1/admin/team/members/{id}/reset-password` (endpoint 146): body `{ temporary_password }`; sets temporary password, sets `must_change_password = true`, increments `access_version` and revokes sessions. Returns `{ user_id, password_reset: true }`.
- `POST /v1/admin/team/members/{id}/resend-invite` (endpoint 147): only `member_status = "invited"`; rotates the single-use `admin_invite` token/expiry and enqueues a fresh invite. Returns `{ member, invite_sent: true, invite_expires_at }`. Non-invited targets `409 INVALID_MEMBER_TRANSITION`; archived role `409 ROLE_ARCHIVED`.
- `DELETE /v1/admin/team/members/{id}/invite` (endpoint 148): cancels a pending invite, deletes the unaccepted admin user and its pending notification rows to free email/mobile; success `204` with no body. Non-invited targets `409 INVALID_MEMBER_TRANSITION`; unknown member `404 NOT_FOUND`.

#### 7.15.2 Roles

- `GET /v1/admin/roles` (endpoint 149): returns `{ items: AdminRole[], permission_catalog: { pages: [{ key, label }], fixed_capabilities: [{ key, label }] } }`. The catalog is the shared 18-page list plus `team_access` and `audit_log`; archived custom roles remain listed.
- `POST /v1/admin/roles` (endpoint 150): body `{ name, description?, permissions }`; name trimmed 2-80, unique case-insensitive (`409 ROLE_NAME_EXISTS`), at least one unique page permission (`400 VALIDATION_ERROR`). Returns `201` `AdminRole`. Fixed capabilities are never accepted in `permissions`.
- `PATCH /v1/admin/roles/{id}` (endpoint 151): body `{ name?, description?, permissions? }`, at least one field. Built-in Owner is immutable; built-in Admin name/description cannot change and only Owner may edit its permissions; custom roles editable, archived roles cannot be edited (`409 ROLE_ARCHIVED`). Permission changes bump `access_version` for members of that role and are audited. Errors `400`, `403`, `404`, `409 ROLE_NAME_EXISTS`, `409 ROLE_ARCHIVED`.
- `POST /v1/admin/roles/{id}/archive` (endpoint 152): built-in roles `403 FORBIDDEN`; custom role with any assigned admin, including revoked, `409 ROLE_IN_USE`; otherwise sets `is_archived = true` and returns `AdminRole`.
- `POST /v1/admin/roles/{id}/restore` (endpoint 153): restores an archived role and returns `AdminRole`.

### 7.16 Admin Audit Log

Both routes require an authenticated admin with the fixed `audit_log` capability (Owner or built-in Admin). There are no create/update/delete audit routes.

- `GET /v1/admin/audit-logs` (endpoint 154): query `q`, `category`, `action`, `actor_user_id`, `entity_type`, `entity_id`, `date_from`, `date_to`, `page` (default 1), `limit` (1-100, default 50). Returns `200` `{ items: AdminAuditLogSummary[], pagination }` newest first.
- `GET /v1/admin/audit-logs/{id}` (endpoint 155): returns `AdminAuditLogDetail`: `{ id, actor: { user_id, full_name, email }, action, category, entity_type, entity_id, summary, before_data, after_data, ip_address, user_agent, request_id, created_at }`. Sensitive data is redacted; `before_data`/`after_data` may be `null`. `404 NOT_FOUND` for unknown or malformed ids.
- Categories: `team`, `roles`, `security`, `teachers`, `schools`, `requirements`, `pipeline`, `commissions`, `invoices`, `master_data`, `terms`, `templates`, `notifications`, `messages`, `whatsapp`, `other`. Rows are retained for 2 years and purged by the daily job.

## 8. Requests, messaging and pipeline

Status flow:

```text
sourced -> sent -> interested -> sent_to_school -> selected
        -> interview_scheduled -> interview_completed -> final_selected -> joined
        -> rejected | expired
```

`requirement_teachers.status` has exactly 11 values: `sourced`, `sent`, `interested`, `sent_to_school`, `selected`, `interview_scheduled`, `interview_completed`, `final_selected`, `joined`, `rejected`, `expired`. `sourced` is an optional admin pool entry, never a resting state for a delivered request: 8.1 creates the row directly in `sent`, so the 48-hour deadline and the expiry job always apply.

The school scope rule is absolute on every `/v1/school/*` route:

1. The requirement must belong to the caller's school. Another school's requirement is `404 NOT_FOUND`, never `403`, because `403` confirms the id exists.
2. The candidate must be in the shared stage set: `sent_to_school`, `selected`, `interview_scheduled`, `interview_completed`, `final_selected`, `joined`, plus `rejected` only when `reason_source = 'school'`. A `sourced`, `sent`, `interested`, `expired` or teacher/admin-rejected candidate is invisible to every school.
3. A blocked school keeps reads and is refused every enumerated school write with `409 SCHOOL_BLOCKED`; the exact list is in 7.10. The school is resolved from `users.id -> schools.user_id`, never from the body.

`reason_source` is always derived from the authenticated caller's role (`teacher`, `school`, `admin`), never accepted from the body.

`stage_history` is synthesised from the surviving timestamps (`created_at`, `responded_at`, `rejected_at`, `interview_date`/`interview_time`, `joined_on`). The v9 baseline has no pipeline transition table and `requirement_teachers` has no `updated_at` (S-30); `pipeline_status_history` records admin 8.22 resync changes only. Neither `stage_history` nor `status_history` is a complete audit trail. `status_history` is exposed on admin request cards newest-first.

### 8.1 `POST /v1/admin/requests` — send a teacher to a requirement

**Role:** admin only. **Endpoint:** 46.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `requirement_id` | uuid | yes | Must exist. |
| `teacher_id` | uuid | yes | Must exist and be approved. |
| `personal_note` | string | no | Rendered into `teacher_new_request`; max 1,000 characters. |

**Guards, in order:** school `approval_status = 'approved'` (`409 SCHOOL_NOT_VERIFIED`); teacher `approval_status = 'approved'` (`409 TEACHER_NOT_APPROVED`); teacher not soft-deleted (`409 TEACHER_DELETED`); current agreement accepted (`409 AGREEMENT_REQUIRED`); requirement `status = 'open'` (`409 REQUIREMENT_CLOSED`); no existing row for this `(requirement, teacher)` pair, regardless of status (`409 ALREADY_REQUESTED`). These gates run before body validation, so a refused send creates no row, mints no short code, increments no counter and enqueues no notification.

**Action:** creates `requirement_teachers` directly in `status = 'sent'`, sets `expires_at = now() + 48h`, increments `requirements.source_count`, and generates a unique six-character `short_code` from the unambiguous alphabet (no `O/0`, `I/1`, `S/5`). Delivering the request is the send; there is no separate delivery step.

**No re-source of an existing teacher:** a row exists for at most one send per `(requirement, teacher)` pair, regardless of status. A `rejected`, `expired`, `joined` or any other existing row is never reused, updated or re-sent; 8.1 returns `409 ALREADY_REQUESTED`. To replace a candidate, record departure through 9.15 when the old row is `joined` and send a different approved teacher who has no existing row for the requirement. There is no auto-source.

**Success:** `201` with `{ id, status: "sent", short_code, expires_at }`.

**Errors:** `400 VALIDATION_ERROR`; `403 FORBIDDEN`; `404 NOT_FOUND`; `409 SCHOOL_NOT_VERIFIED`; `409 TEACHER_NOT_APPROVED`; `409 TEACHER_DELETED`; `409 AGREEMENT_REQUIRED`; `409 REQUIREMENT_CLOSED`; `409 ALREADY_REQUESTED`.

**Notification:** `teacher_new_request` to the teacher (WhatsApp + email + in_app), containing the salary range, district, short code and expiry but never the school name. The school is not notified at this stage; it is notified at 8.12. `personal_note` has no column in v9; it is rendered into the notification and is not persisted unless the service also writes a `messages` row (contract addition, §16.1).

**Block:** v2.9 does not assign `SCHOOL_BLOCKED` to this admin action; a blocked but approved school can still be sent a request. The block stops the school's own enumerated writes, not the admin's send. This is a source gap; do not add an unregistered code.

### 8.1a `POST /v1/admin/requests/source` — add a teacher to Sourced

**Role:** admin. **Endpoint:** 158.

Adds an approved teacher to a requirement's `sourced` pool. Same guards and duplicate rule as 8.1, but creates the row with `status = 'sourced'`, no `short_code`, no `expires_at`, no `source_count` increment and no notification.

**Success:** `201` with `{ id, status: "sourced" }`.

### 8.1b `POST /v1/admin/requests/{id}/send` — send a Sourced card

**Role:** admin. **Endpoint:** 159.

Moves a `sourced` row to `sent`. Requires the same school, teacher, agreement and requirement gates as 8.1 and the row must currently be `sourced`, else `409 INVALID_STAGE_TRANSITION`. Sets `short_code`, `expires_at = now() + 48h`, increments `source_count` and enqueues `teacher_new_request`.

**Success:** `201` with `{ id, status: "sent", short_code, expires_at }`.

### 8.2 `GET /v1/admin/requests` — all requests

**Role:** admin. **Endpoint:** 47.

**Filters:** `status`, `requirement_id`, `teacher_id`, `date_from`, `date_to`, `page`, `limit`. The date range filters `created_at`.

**Success:** `200` with the list envelope; `items` are Pipeline cards and `status_counts` gives the server total per pipeline status for the active filters (ignoring the status filter). The admin view may include the school and teacher identities. Admin request cards include nullable `interview_notes` and `interview_feedback` and persisted newest-first `status_history` (`{ previous_status, new_status, changed_by, created_at }`) alongside synthesised `stage_history`.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

### 8.3 `GET /v1/teacher/requests` — own requests

**Role:** teacher. **Endpoint:** 48.

**Success:** `200` with the list envelope; `items` are Teacher request projections:

```json
{
  "id": "uuid",
  "status": "sent",
  "response": null,
  "responded_at": null,
  "expires_at": "2026-11-25T10:00:00Z",
  "short_code": "ABC123",
  "requirement": {
    "title": "string|null",
    "subject": { "id": "uuid", "name": "string" },
    "class": { "id": "uuid", "name": "string" },
    "district": { "id": "uuid", "name": "string" },
    "salary_min": 30000,
    "salary_max": 40000,
    "hiring_type": "string|null"
  },
  "interview": null,
  "school": null,
  "rejection": { "reason": null, "reason_source": null, "rejected_at": null }
}
```

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-teacher.

**Notes:** the school name is never present in any teacher-facing request payload before `joined`: `school` is `null` until then and becomes `{ "name": "string" }` after the reveal. `short_code` is shown so the teacher can see the same code that arrived on WhatsApp. Only the teacher's own rows are returned.

### 8.4 `GET /v1/teacher/requests/{id}` — own request detail

**Role:** teacher. **Endpoint:** 49.

**Success:** `200` with the Teacher request projection in 8.3, including `interview` details when scheduled. No school name before `joined`; after `joined`, `school` is the revealed `{ "name": "string" }`. No other candidate's data.

**Errors:** `404 NOT_FOUND` when the row does not belong to the caller or does not exist.

### 8.5 `POST /v1/teacher/requests/{id}/respond` — YES or NO

**Role:** teacher. **Endpoint:** 50.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `response` | string | yes | `yes` or `no`. |

**Action:**

- `yes`: `status = 'interested'`, `response = 'yes'`, `responded_at = now()`, `expires_at = NULL`.
- `no`: `status = 'rejected'`, `response = 'no'`, `reason = 'declined by teacher'`, `reason_source = 'teacher'`, `rejected_at = now()`, `expires_at = NULL`. No strike and no penalty.

**Success:** `200` with the updated Teacher request projection.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 INVALID_STAGE_TRANSITION` when the request is not `sent` (already answered or expired).

**Notes:** the WhatsApp inbound path (§10.6) applies the same service logic. A response is ungated by school approval: a teacher already holding a live request must not meet `SCHOOL_NOT_VERIFIED` mid-flow. The source sentence that says this response notifies the school conflicts with the pre-send invisibility rule; this contract notifies the admin only at 8.5. The school is notified only when the teacher accepts or declines a scheduled interview at 8.6, by which point the candidate is in the shared stage set. The conflict is recorded in §16.1.

### 8.6 `POST /v1/teacher/requests/{id}/interview-response` — accept or decline the interview

**Role:** teacher. **Endpoint:** 51.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `accept` | boolean | yes | `true` confirms; `false` declines. |

**Action:** `accept = true` confirms the interview; `interview_status` stays `scheduled`. `accept = false` sets `status = 'rejected'`, `reason = 'declined interview'`, `reason_source = 'teacher'`, `rejected_at = now()`; no strike. In both cases one `school_interview_response` is enqueued to the school user on email and in-app with `entity_ref = <requirement_teacher_id>:interview:<accepted|declined>`. A repeated identical response is idempotent; a later opposite response creates distinct rows. The school is a valid recipient here because the candidate is already in the shared stage set. Admin notification is not part of 8.6. Email is skipped when the school user has no email address; the in-app row is unconditional.

**Success:** `200` with the updated Teacher request projection.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 INVALID_STAGE_TRANSITION` when the row is not `interview_scheduled`.

### 8.7 `GET /v1/teacher/requests/{id}/messages` — own candidate thread

**Role:** teacher. **Endpoint:** 52.

**Success:** `200` with `data: { items: Message[] }`, scoped by `messages.requirement_teacher_id` to the caller's own candidate row.

**Errors:** `404 NOT_FOUND` when the request is not the caller's.

**Notes:** a teacher sees only their own candidate conversation, never another candidate's messages on the same requirement. The payload has no `school_name` field; free-text bodies are stored as written and are not scanned.

### 8.8 `POST /v1/admin/messages` — send a message

**Role:** admin with the `admin_messages` page permission. **Endpoint:** 53.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `requirement_id` | uuid | yes | Must exist. |
| `requirement_teacher_id` | uuid | required when `to_role = "teacher"` | Must belong to `requirement_id`. |
| `to_role` | string | yes | `teacher` or `school`. |
| `message` | string | yes | Non-empty; max 2,000 characters. |

**Success:** `201` with the Message projection.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `404 CANDIDATE_NOT_FOUND` when a teacher-targeted message names a candidate that is not on the requirement.

**Notes:** a teacher only has threads on their own candidate row, so `requirement_teacher_id` is mandatory for `to_role = "teacher"`. For a message genuinely about the requirement as a whole (`to_role = "school"` broadcast), omit it; the row stores `requirement_teacher_id = NULL`. `teacher_id` is set on a candidate thread and null on a requirement-level thread. The message is stored in `messages`, not in `notification_logs`.

### 8.9 `GET /v1/admin/messages` — read a thread

**Role:** admin with the `admin_messages` page permission. **Endpoint:** 54.

**Query:** `requirement_id` required; `requirement_teacher_id` optional.

**Success:** `200` with `data: { items: Message[] }`, newest last. Omitting `requirement_teacher_id` lists every message on the requirement.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`.

### 8.10 `POST /v1/school/requirements/{id}/messages` — school note

**Role:** school. **Endpoint:** 55.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `requirement_teacher_id` | uuid | no | If present, the candidate must be in the shared stage set for this requirement. |
| `to_role` | string | yes | `teacher` or `admin`; never `school`. |
| `message` | string | yes | Non-empty; max 2,000 characters. |

**Success:** `201` with the Message projection.

**Errors:** `400 VALIDATION_ERROR`; `403 FORBIDDEN`; `404 NOT_FOUND` when the requirement is not the caller's; `404 CANDIDATE_NOT_FOUND` when the candidate is not in the shared set (the same response as a candidate on another school's requirement, so the endpoint cannot be used to probe ids); `409 SCHOOL_BLOCKED`.

**Notes:** this is a write, so a blocked school is refused. Omitting `requirement_teacher_id` writes a requirement-level note.

### 8.10a `GET /v1/school/requirements/{id}/messages` - own requirement-level notes

**Role:** school. **Endpoint:** 128.

**Success:** `200` with `data: { items: Message[] }`, newest last. Returns the caller's own requirement's requirement-level messages (`requirement_teacher_id IS NULL`) visible to the school: those addressed to `school` plus those authored by the school itself. Candidate thread messages are excluded; read those from 8.13/8.14.

**Errors:** `400 VALIDATION_ERROR`; `403 FORBIDDEN`; `404 NOT_FOUND` when the requirement is not the caller's; `409 ONBOARDING_INCOMPLETE` until school onboarding is submitted.

**Notes:** read, so a blocked school keeps access. A school-authored requirement-level note addressed to a teacher remains visible here even though no teacher can read it because it has no candidate thread.

### 8.11 `PATCH /v1/messages/{id}/seen` — mark a message seen

**Role:** teacher, school or admin. **Endpoint:** 56.

**Success:** `200` with the updated Message projection. A repeat with an existing `seen_at` returns the same row idempotently.

**Errors:** `404 NOT_FOUND` when the caller cannot read the thread; `409 SCHOOL_BLOCKED` for a school caller whose school is blocked; `403 FORBIDDEN` when an admin lacks the `admin_messages` page permission.

**Notes:** the caller must be the intended audience (`to_role`) and, on a candidate thread, a participant; otherwise return `404` rather than confirming the message exists. A teacher or admin caller is unaffected by a school block. Marking seen is a write for every role, but the block is a school lever, not a per-user one. An admin caller marks only their shared admin audience state: for `to_role = "admin"` messages, `seen_at` is shared across all admins.

### 8.12 `POST /v1/admin/pipeline/{id}/send_to_school` — share a candidate

**Role:** admin. **Endpoint:** 57. No body.

**Action:** `interested -> sent_to_school`. This is the only moment a candidate becomes visible to a school. Requires the requirement owner's `approval_status = 'approved'` (`409 SCHOOL_NOT_VERIFIED`) and the teacher `approval_status = 'approved'` (`409 TEACHER_NOT_APPROVED`). Invalid source stage is `409 INVALID_STAGE_TRANSITION`.

**Success:** `200` with the Pipeline card.

**Errors:** `404 NOT_FOUND`; `409 SCHOOL_NOT_VERIFIED`; `409 TEACHER_NOT_APPROVED`; `409 INVALID_STAGE_TRANSITION`.

**Notification:** `school_candidate_sent` to the school (email + in_app). v8 has no teacher-facing send-to-school template; do not invent one. The teacher sees the stage change in 8.3/8.4.

**Notes:** v2.9 does not assign `SCHOOL_BLOCKED` to this admin action; a blocked but approved school can be handed a candidate and then cannot act on it. That is a source gap, recorded in §16.1, not a reason to add an unregistered code.

### 8.13 `GET /v1/school/requirements/{requirement_id}/pipeline` — mini pipeline

**Role:** school. **Endpoint:** 58.

**Success:** `200` with `data: { items: Pipeline card[] }` for the caller's own requirement, shared stages only. No global teacher pool.

**Errors:** `404 NOT_FOUND` when the requirement is not the caller's.

**Notes:** read, so a blocked school keeps access. A candidate that is `sourced`, `sent`, `interested`, `expired`, or rejected by the teacher/admin is not in the list.

### 8.14 `GET /v1/school/pipeline/{id}` — candidate card, history and thread

**Role:** school. **Endpoint:** 59.

**Success:** `200` with `{ candidate, stage_history, interview, interview_notes, interview_feedback, messages }`.

- `candidate` is the placement profile: name, photo, subjects, classes, districts, experience, salary expectation and verification status.
- `stage_history` is the synthesised list in §8.
- `interview` is the interview detail when scheduled.
- `interview_notes` and `interview_feedback` are the persisted nullable values from 8.17/8.18.
- `messages` is the candidate thread.

**Errors:** `404 NOT_FOUND` when the requirement is not the caller's or the candidate is outside the shared stage set. The two failures are deliberately indistinguishable.

**Notes:** the school never sees documents, verification history, strikes, agreement terms, commission terms or any financial record. Read, so a blocked school keeps access.

### 8.15 `POST /v1/school/pipeline/{id}/select` — select a candidate

**Role:** school. **Endpoint:** 60. No body.

**Action:** `sent_to_school -> selected`. Enqueues `teacher_selected` (email + in-app only) to the teacher without revealing the school name; `entity_ref = <requirement_teacher_id>`. No WhatsApp row exists for this key.

**Success:** `200` with the Pipeline card.

**Errors:** `404 NOT_FOUND`; `409 SCHOOL_BLOCKED`; `409 INVALID_STAGE_TRANSITION`.

### 8.16 `POST /v1/school/pipeline/{id}/reject` — reject a candidate

**Role:** school. **Endpoint:** 61.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `reason` | string | yes | Non-empty. |

**Action:** any shared-stage candidate -> `rejected`; stores `reason`, `reason_source = 'school'` (derived, never from the body) and `rejected_at = now()`.

**Success:** `200` with the Pipeline card.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 SCHOOL_BLOCKED`; `409 INVALID_STAGE_TRANSITION` when the row is already terminal.

**Notes:** a school can reject only a candidate in its shared set; it cannot reject a candidate it has not been sent. Admin rejection has no dedicated route in v2.9: 8.22 can set `status = 'rejected'`, but its body is only `status`, so it cannot record the reason or set `reason_source = 'admin'`. This is a source gap recorded in §16.1; log the admin reason rather than adding an unregistered body field.

### 8.17 `POST /v1/school/pipeline/{id}/schedule-interview` — schedule an interview

**Role:** school. **Endpoint:** 62.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `scheduled_at` | timestamp | yes | Split into `interview_date` and `interview_time`. |
| `mode` | string | yes | `online` or `offline`. |
| `notes` | string | no | Free text. |

**Action:** `selected -> interview_scheduled`; sets `interview_date`, `interview_time`, `interview_mode`, `interview_status = 'scheduled'` and stores `notes` (or `NULL` when omitted) in `interview_notes`. Notifies the teacher with `teacher_interview_scheduled`; the school name stays hidden.

**Success:** `200` with the Pipeline card.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 SCHOOL_BLOCKED`; `409 INVALID_STAGE_TRANSITION`.

### 8.18 `POST /v1/school/pipeline/{id}/interview-complete` — record the interview result

**Role:** school. **Endpoint:** 63.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `result` | string | yes | `selected` or `rejected`. |
| `feedback` | string | no | Free text. |

**Action:** `interview_scheduled -> interview_completed` when `result = "selected"`; `interview_scheduled -> rejected` when `result = "rejected"`, with `reason_source = 'school'` and `rejected_at = now()`. Sets `interview_status = 'completed'`, persists `feedback` (or `NULL` when omitted) in `interview_feedback`, and for a rejection also stores it in `reason`. Notifies the teacher with `teacher_interview_result`.

**Success:** `200` with the Pipeline card.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 SCHOOL_BLOCKED`; `409 INVALID_STAGE_TRANSITION`.

**Notes:** both selected and rejected results persist the optional `feedback` in the nullable `interview_feedback` column. On rejection the same text is also copied to `reason`; selected results keep `reason` null. School pipeline cards, school candidate detail and admin cards expose `interview_notes` and `interview_feedback`; teacher projections do not.

### 8.19 `POST /v1/school/pipeline/{id}/interview-no-show` — report a no-show

**Role:** school. **Endpoint:** 64. No body.

**Action, in one transaction:** `interview_status = 'no_show'`; `status = 'rejected'`; `reason_source = 'school'`; `rejected_at = now()`; a system-issued `no_show` strike with `added_by = NULL` and a reason naming the interview. Increments `teachers.strike_count`; at 3, invokes the same ban service as 4.6. Enqueues `strike_warning` to the teacher (WhatsApp + email + in_app) without naming the reporting school. Enqueues `admin_interview_no_show` on email + in-app to every active admin, one row per admin, with `entity_ref = <requirement_teacher_id>:no_show:<admin_id>`; its admin payload may name the school and includes teacher, subject, class and strike count.

**Success:** `200` with `{ pipeline_id, status: "rejected", strike_id, strike_count, auto_banned }`.

**Errors:** `404 NOT_FOUND`; `409 SCHOOL_BLOCKED`; `409 INVALID_STAGE_TRANSITION`.

**Notes:** the strike is automatic because a no-show is a fact the school reported, not an admin judgement. The admin must not apply a second `no_show` strike for the same interview. A wrongly recorded no-show is corrected by a note in `teacher_verification_history`; the ban counter is not silently decremented.

### 8.20 `POST /v1/school/pipeline/{id}/final-select` — final selection

**Role:** school. **Endpoint:** 65. No body.

**Action:** `interview_completed -> final_selected`.

**Success:** `200` with the Pipeline card.

**Errors:** `404 NOT_FOUND`; `409 SCHOOL_BLOCKED`; `409 INVALID_STAGE_TRANSITION`.

### 8.21 `POST /v1/school/pipeline/{id}/mark-joined` — mark joined and create the commission

**Role:** school. **Endpoint:** 66.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `joined_on` | date | yes | `YYYY-MM-DD`. |
| `salary_confirmed` | boolean | yes | Whether the school confirmed the salary. |
| `salary_amount` | number | yes | INR; `> 0`; the first-month gross salary. |

**Action:** `final_selected -> joined`; sets `joined_on`, `salary_confirmed`, `salary_amount` and `joined_at = now()`. Creates the commission in `status = 'pending'` with:

- `commission_rate` and `min_commission` copied from the teacher's current `teacher_agreement_acceptances` row;
- `agreement_acceptance_id` pointing at that acceptance;
- `commission_amount = GREATEST(ROUND(salary_amount * commission_rate / 100), min_commission)`;
- `payer_role = 'teacher'`, `first_salary_received = FALSE`, `retention_period_completed = FALSE`, `teacher_still_active = TRUE`.

**Success:** `201` with the Pipeline card plus `{ commission_created: true, commission_status: "pending" }`; a repeat returns `200` with the existing acknowledgement and sends no duplicate reveal. The response carries no commission rate, amount, payer, invoice or other financial field; the school has no commission visibility. Admin reads the Commission through 9.2; the teacher reads it through 9.7.

**Errors:** `400 VALIDATION_ERROR`; `400 COMMISSION_RANGE` when the accepted rate is outside 30–50; `404 NOT_FOUND`; `409 SCHOOL_BLOCKED`; `409 INVALID_STAGE_TRANSITION`; `409 AGREEMENT_REQUIRED` when the teacher has no current acceptance.

**Notification:** `teacher_joined_reveal` to the teacher (WhatsApp + email + in_app), revealing the school identity and restating the exact accepted rate, minimum and conditions; `teacher_joined` to admins (email + in_app). This is the first moment the teacher may see the school name.

**Notes:** the school sends no rate and cannot influence the commission. Marking joined does not make the commission payable; eligibility needs the first salary and the 30-day retention. `commissions` is unique on `(requirement_id, teacher_id)`, so a repeated call cannot create a second commission. The school is never charged.

### 8.22 `POST /v1/admin/pipeline/{id}/resync-status` — manual correction

**Role:** admin. **Endpoint:** 67.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `status` | string | yes | Any of the 11 pipeline statuses. |

**Action:** admin override after verification. It is the only endpoint allowed to bypass the normal transition graph. It updates `requirement_teachers.status`; when the value changes, the same transaction inserts one `pipeline_status_history` row with `previous_status`, `new_status`, `changed_by = <authenticated admin user id>` and `created_at = now()`. A same-status call writes no history row. The application log records the attempt and actor.

**Success:** `200` with the refreshed Admin request card, including newest-first `status_history` entries `{ previous_status, new_status, changed_by, created_at }`.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`.

**Notes:** setting `joined` here does not create a commission; use 8.21. Moving away from `joined` does not cancel a commission; use 9.15 for a departure or 9.16 to cancel the commission. This endpoint is for status correction, not money. It does not rewrite `reason_source`, `rejected_at`, interview fields or any commission.

### 8.23 `GET /v1/admin/messages/threads` - admin inbox

**Role:** admin with the `admin_messages` page permission. **Endpoint:** 156.

**Query:** `q` (search requirement title, school name, teacher name or teacher code), `kind` (`requirement | candidate`), `unread` (`true | false`), `requirement_id`, `teacher_id`, `page` (default 1), `limit` (1-100, default 50).

**Success:** `200` with `{ items: AdminMessageInboxItem[], pagination }`, newest activity first. Each item has `requirement_teacher_id` (nullable pipeline row id; `null` for a requirement-level thread), `thread_kind`, `requirement: { id, title, status }`, `school: { id, name }`, `teacher: { id, teacher_code, full_name } | null`, `last_message_preview` (first 160 characters of the last message), `last_message_at`, `last_message_to_role` and `unread_count` (messages addressed to `admin` with `seen_at IS NULL`). `teacher.id` is the `teachers` profile id; use `requirement_teacher_id` with 8.9 and 8.24 to open or mark a candidate thread.

**Errors:** `400 VALIDATION_ERROR` for invalid filters; `403 FORBIDDEN` without the permission.

**Notes:** lists existing conversations only; it never creates a thread. `teacher_id` matches candidate threads for that teacher. Search and filters run in the backend. A thread key is `(requirement_id, requirement_teacher_id)` where a null candidate id is the requirement-level thread.

### 8.24 `POST /v1/admin/messages/threads/seen` - mark a thread seen

**Role:** admin with the `admin_messages` page permission. **Endpoint:** 157.

**Body:** `{ requirement_id, requirement_teacher_id? }`; omitting `requirement_teacher_id` targets the requirement-level thread.

**Success:** `200` with `{ requirement_id, requirement_teacher_id, marked_count, seen_at }`. Marks every message in that exact thread with `to_role = "admin"` and `seen_at IS NULL` using one shared `seen_at`; repeat calls are idempotent and return `marked_count = 0`, `seen_at = null`.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND` when the requirement or candidate does not exist; `403 FORBIDDEN` without the permission.

**Notes:** shared admin unread state is cleared for all admins; there is no automatic mark-seen. The action is audited as `messages.thread_marked_seen`.

## 9. Commissions and invoices

The teacher is the payer. The school is never charged, has no invoice, no receivable and no money endpoint. `payer_role = 'school'` appears only on historical rows created before the payer switch; never write it for a new commission.

Commission lifecycle:

```text
pending -> confirmed -> invoiced -> paid
   \________\________\________\-> cancelled (before paid)
```

Invoice lifecycle:

```text
issued -> paid
   \----> cancelled
```

Rules:

- `commission_amount = GREATEST(ROUND(total_salary * commission_rate / 100), min_commission)`. `ROUND` with no scale rounds to whole rupees. The amount is service-computed; the database has no formula check.
- A commission is created `pending` at 8.21 but is not owed. Eligibility requires BOTH `first_salary_received` AND `retention_period_completed`; `commission_eligible` is a generated column. Null inputs are treated as false by the service.
- `confirmed_at` is the moment money becomes owed; there is no `eligible_at`.
- The invoice amount is the commission's `commission_amount`; it is never taken from the request. Over-invoicing is prevented in the service, not by a cross-table CHECK.
- Invoice numbers are system-generated as `RBM-INV-{YYYY}-{6-digit sequence}`, where `YYYY` is the year of `issued_at`. The counter is `invoice_number_counters(year PK, last_seq)`, claimed in the same transaction as the invoice insert with `INSERT ... ON CONFLICT (year) DO UPDATE ... RETURNING last_seq`. A rolled-back invoice releases its number.
- At most one active (non-cancelled) invoice exists per commission. A repeat 9.8 returns the existing invoice with `200` and never claims a new number.
- A commission becomes `paid` only through 9.14; direct commission-to-paid is `409 INVALID_COMMISSION_TRANSITION`.
- Cancelling an issued invoice sets the invoice `cancelled`, returns its commission from `invoiced` to `confirmed` and clears `commissions.invoiced_at`. That transition is a contract decision because v9 does not encode it; it is what makes re-invoicing and the 9.16 “cancel invoice -> cancel commission” order work. Without it, the commission would stay invoiced with no active invoice and could never be re-invoiced.
- `tax_treatment` is a nullable placeholder. GST/TDS is undecided (D2); the current invoice is a billing record, not a GST-compliant tax invoice.

### 9.1 `GET /v1/admin/commissions` — all commissions

**Role:** admin. **Endpoint:** 68.

**Filters:** `status`, `school_id`, `teacher_id`, `eligible`, `date_from`, `date_to`, `page`, `limit`. The date range filters `created_at`; `eligible` filters `commission_eligible`.

**Success:** `200` with the list envelope; `items` are Commission projections, including the eligibility block.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

### 9.2 `GET /v1/admin/commissions/{id}` — commission detail

**Role:** admin. **Endpoint:** 69.

**Success:** `200` with `{ commission, invoices, teacher, school, agreement_acceptance }`.

- `commission` is the Commission projection.
- `invoices` are all invoices for the commission, including cancelled ones, newest first.
- `teacher` and `school` are summaries.
- `agreement_acceptance` is the acceptance row copied at 8.21.

**Errors:** `404 NOT_FOUND`.

### 9.3 `POST /v1/admin/commissions/{id}/first-salary` — record the first salary

**Role:** admin. **Endpoint:** 70.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `amount` | number | yes | INR; `> 0`. |
| `paid_on` | date | yes | `YYYY-MM-DD`. |

**Action:** sets `first_salary_received = TRUE`, `first_salary_amount`, `first_salary_date`, `first_salary_recorded_by = admin users.id` and `first_salary_recorded_at = now()`. It does not confirm the commission.

**Success:** `200` with the Commission projection.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 INVALID_COMMISSION_TRANSITION` when the commission is cancelled or paid.

**Notes:** idempotent: a repeat updates the same commission; it never creates a second commission. The unique key `(requirement_id, teacher_id)` is the structural guarantee.

### 9.4 `POST /v1/admin/commissions/{id}/retention-complete` — set the 30-day retention flag

**Role:** admin, or the internal scheduler service in 11.1. **Endpoint:** 71. No body.

**Action:** sets `retention_period_completed = TRUE` and `retention_completed_at = now()`. Re-evaluates `commission_eligible` (the generated column follows its inputs). It does not confirm the commission on its own.

**Success:** `200` with the Commission projection.

**Errors:** `404 NOT_FOUND`; `409 INVALID_COMMISSION_TRANSITION` when the commission is cancelled or paid.

**Notes:** idempotent. The internal scheduler uses the same service and must authenticate as an internal caller, not as a teacher or school.

### 9.5 `POST /v1/admin/commissions/{id}/confirm` — confirm the commission

**Role:** admin. **Endpoint:** 72. No body.

**Action:** `pending -> confirmed`. Re-validates `first_salary_received` AND `retention_period_completed` at the moment of transition. Requires the teacher's current accepted agreement. Sets `confirmed_at = now()` and `confirmed_by = admin users.id`.

**Success:** `200` with the Commission projection. An already confirmed commission returns `200` idempotently.

**Errors:** `404 NOT_FOUND`; `409 COMMISSION_NOT_ELIGIBLE` when either eligibility input is false (the response names the missing condition); `409 AGREEMENT_REQUIRED` when the teacher has no current acceptance; `409 INVALID_COMMISSION_TRANSITION` for any other source status.

**Notes:** confirmation is the moment the money is owed. `commission_eligible` is a derived flag, not a timestamp. The database does not tie `status = 'confirmed'` to `commission_eligible` (S-15); the service must.

### 9.6 `GET /v1/teacher/commissions` — own commissions

**Role:** teacher. **Endpoint:** 73.

**Success:** `200` with the list envelope; `items` are the caller's own Commission projections, including the eligibility block so the teacher can see what is still outstanding.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-teacher.

**Notes:** the teacher sees only their own commissions. The school is the employer, not the payer; no school financial data is exposed. A teacher-facing commission may show the school identity only after `joined`.

### 9.7 `GET /v1/teacher/commissions/{id}` — own commission detail

**Role:** teacher. **Endpoint:** 74.

**Success:** `200` with the caller's Commission projection and its invoices.

**Errors:** `404 NOT_FOUND` when the commission is not the caller's.

### 9.8 `POST /v1/admin/commissions/{id}/invoice` — create an invoice

**Role:** admin. **Endpoint:** 75.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `due_date` | date | yes | `YYYY-MM-DD`; `>= issued_at`. |
| `issued_at` | date | no | `YYYY-MM-DD`; defaults to today. The bill date and the invoice-number year. |

**Action:** `confirmed -> invoiced`. Creates one real `invoices` row with `amount = commissions.commission_amount`, `status = 'issued'`, `issued_at`, `due_date` and a system-generated `invoice_number`. Sets `commissions.status = 'invoiced'` and `commissions.invoiced_at = now()` in the same transaction. The counter row is claimed only on the insert path.

**Success:** `201` with the Invoice projection; a repeat returns `200` with the existing active invoice and does not claim a new number.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 COMMISSION_NOT_CONFIRMED`; `409 INVALID_COMMISSION_TRANSITION` when the commission is cancelled or paid; `409 INVOICE_ALREADY_EXISTS` for a defensive/race conflict that cannot return the existing row.

**Notification:** `teacher_invoice_issued` to the teacher (WhatsApp + email + in_app), with the invoice number, amount and due date.

**Notes:** the request never accepts `invoice_number`, `amount` or `teacher_id`. The invoice is a billing record, not a GST-compliant tax invoice; GST/TDS remains open (D2). `issued_at` is a DATE, not an event timestamp. The commission's payment fields mirror the invoice; the invoice is the system of record. `issued_by` does not exist; the system issues.

### 9.9 `GET /v1/admin/invoices` — all invoices

**Role:** admin. **Endpoint:** 76.

**Filters:** `status`, `teacher_id`, `commission_id`, `page`, `limit`.

**Success:** `200` with the list envelope; `items` are Invoice projections.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

### 9.10 `GET /v1/admin/invoices/{id}` — invoice detail

**Role:** admin. **Endpoint:** 77.

**Success:** `200` with `{ invoice, commission, teacher }`.

**Errors:** `404 NOT_FOUND`.

### 9.11 `GET /v1/teacher/invoices` — own invoices

**Role:** teacher. **Endpoint:** 78.

**Success:** `200` with the list envelope; `items` are the caller's own Invoice projections.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-teacher.

**Notes:** never another teacher's invoice and never any school financial data.

### 9.12 `GET /v1/teacher/invoices/{id}` — own invoice detail

**Role:** teacher. **Endpoint:** 79.

**Success:** `200` with the caller's Invoice projection and its Commission summary.

**Errors:** `404 NOT_FOUND` when the invoice is not the caller's.

### 9.13 `POST /v1/admin/invoices/{id}/cancel` — cancel an issued invoice

**Role:** admin. **Endpoint:** 80.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `reason` | string | yes | Non-empty. |

**Action:** `issued -> cancelled`; sets `invoices.status = 'cancelled'` and `invoices.cancel_reason = reason`. In the same transaction, returns the commission from `invoiced` to `confirmed` and clears `commissions.invoiced_at`. The partial unique index then allows a new active invoice.

**Success:** `200` with `{ invoice, commission }`. An already cancelled invoice returns `200` idempotently.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 INVALID_COMMISSION_TRANSITION` when the invoice is `paid` (a paid invoice needs a credit note, not a status flip) or the commission is not `invoiced`.

**Notes:** v9 has no `cancelled_at` or `cancelled_by` on `invoices` (S-11); only `cancel_reason` persists. Log the admin actor and timestamp to the application log. This endpoint is the required first step before 9.16 when the commission is invoiced and the first salary was received; it is also the path that makes a cancelled invoice re-invoiceable. The commission's `invoiced_at` clear is a contract decision, not a v9 column default.

### 9.14 `POST /v1/admin/invoices/{id}/mark-paid` — record a verified payment

**Role:** admin. **Endpoint:** 81.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `payment_mode` | string | yes | `cash`, `upi`, `bank_transfer` or `cheque`. |
| `transaction_ref` | string | yes | Non-empty. |
| `paid_at` | timestamp | yes | When the payment was received. |
| `verified_by` | uuid | yes | The `users.id` of the admin who checked the payment; must be an admin. |
| `payment_proof_url` | string | no | Optional private storage reference. |

**Action:** `issued -> paid`; sets `invoices.paid_at`, `payment_mode`, `transaction_ref`, `verified_by`, `verified_at = now()` and optional `payment_proof_url`. In the same transaction, sets the commission to `paid` and copies `payment_date` (the date of `paid_at`), `payment_mode`, `transaction_ref`, `verified_by` and `verified_at`.

**Success:** `200` with `{ invoice, commission }`. A repeat with identical data returns `200`; conflicting data returns `409 PAYMENT_CONFLICT`.

**Errors:** `400 VALIDATION_ERROR` when any required field is missing; `404 NOT_FOUND`; `409 PAYMENT_CONFLICT`; `409 INVALID_COMMISSION_TRANSITION` when the invoice is cancelled or the commission is not `invoiced`, or when `first_salary_received` is false (the DB guard `chk_no_pay_without_first_salary` must never be reached).

**Notification:** `teacher_payment_received` to the teacher (WhatsApp + email + in_app), with `entity_ref = invoice id` so a corrected re-entry reuses the same key. The send is enqueued, not awaited.

**Notes:** the amount is not in the request; it is the invoice's `amount`. `verified_by` is mandatory, not optional: an invoice without a verifier cannot be marked paid. The invoice is the system of record; the commission's payment fields are a mirror.

### 9.15 `POST /v1/admin/commissions/{id}/mark-teacher-left` — departure and replacement

**Role:** admin. **Endpoint:** 82.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `reason` | string | yes | Non-empty. |
| `months_retained` | integer | yes | `>= 0`; recorded for the flywheel. |

**Action:** sets `teacher_still_active = FALSE` and `months_retained`. The commission outcome depends on the state:

- left before the first salary: cancel the commission, set `left_before_first_salary = TRUE` and `no_commission_reason`; no invoice.
- left after the first salary but before confirmation: cancel the commission; no invoice.
- already confirmed, invoiced or paid: the commission stands as recorded and remains collectable; do not cancel it.
- if the departure is within 30 days of `joined_on`, the admin must issue ONE `left_within_30_days` strike through 7.5. This endpoint does not auto-strike; it returns `strike_required: true`.

**Success:** `200` with the Commission projection plus `{ strike_required, left_before_first_salary, no_commission_reason }`.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 INVALID_COMMISSION_TRANSITION` when the commission is already cancelled in a conflicting way.

**Notes:** the requirement stays with the school and is free to re-source. The old `joined` row is never reused; after this endpoint records the departure, send a replacement through 8.1. The replacement must be a different teacher with no existing row for the requirement, because 8.1 rejects any existing row, including rejected or expired, with `409 ALREADY_REQUESTED`. Re-sourcing is never automatic and never creates a new requirement or a new commission for the replacement. v9 has no departure-date column; the service uses the current date for the 30-day window and records `months_retained` as supplied. If a historical departure is recorded late, the admin must correct the commission explicitly; this is a contract gap (§16.1).

### 9.16 `POST /v1/admin/commissions/{id}/cancel` — cancel a commission

**Role:** admin. **Endpoint:** 83.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `reason` | string | yes | Non-empty. |

**Action:** any state before `paid` -> `cancelled`; sets `cancel_reason`, `cancelled_at = now()` and `cancelled_by = admin users.id`.

- `pending` or `confirmed`: cancel directly.
- `invoiced` with `first_salary_received = FALSE`: cancel the active invoice in the same transaction, clear `commissions.invoiced_at`, then cancel the commission. Nothing is owed.
- `invoiced` with `first_salary_received = TRUE`: refuse with `409 INVOICE_EXISTS` and return `{ invoice_id, invoice_number }`. The admin must cancel the invoice first (9.13), which returns the commission to `confirmed`, then call this endpoint. That is the only order that satisfies `chk_cancelled_before_first_salary_owes_nothing`.
- `paid`: refuse with `409 INVALID_COMMISSION_TRANSITION`; a paid commission is not cancellable.
- already `cancelled`: return `200` idempotently.

**Success:** `200` with the Commission projection.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; `409 INVOICE_EXISTS` with the active invoice identifiers; `409 INVALID_COMMISSION_TRANSITION` for `paid`.

**Notes:** `INVOICE_EXISTS` is deliberately different from `INVOICE_ALREADY_EXISTS`: 9.8 creates an invoice, this refuses to destroy one, and only this code carries `{ invoice_id, invoice_number }`. The auto-cancel of an active invoice when no first salary was received is a contract decision; v9 only permits the direct commission cancel and leaves the invoice otherwise dangling. Log it in §16.1.

## 10. Notifications, templates and WhatsApp

Notifications are a transactional outbox, not a queue. A business action inserts a `notification_logs` row with `status = 'pending'` inside its own transaction and returns. A worker drains it, resolves the template, checks `notification_templates.approval_status` and the recipient role's channel setting, renders, calls the provider and updates the row. No endpoint waits on Meta, Resend or S3, and a notification failure never fails the business action. Channels are independent: a failed, skipped or cancelled channel is never automatically replaced by another channel. Admin-only role settings, manual email retry and global email provider settings are in 10.8-10.13.

For `channel = 'in_app'`, `to_address` is the recipient `users.id` rendered as text. That convention is a contract addition because v9 leaves `to_address` NOT NULL with no in-app meaning (S-34).

`entity_ref` is per-send scoped, not a bare entity id:

- one-shot: `<entity_id>` (for example an invoice id);
- repeating: `<entity_id>:<bucket>` (for example an invoice id plus a date bucket for daily reminders);
- strike warning: `<strike_id>`;
- `NULL` means an ad-hoc send and is excluded from the uniqueness index.

`uq_notification_idempotency` is `(template_key, channel, entity_ref)` where `entity_ref IS NOT NULL`. A retry reuses the same key and does not send twice. A corrected re-entry uses the same `entity_ref` and therefore reuses the receipt.

### 10.1 `GET /v1/notifications` — own in-app history

**Role:** teacher, school, or admin with the `admin_notifications` page permission. **Endpoint:** 84.

**Query:** `page` (default 1), `limit` (default 50, maximum 200). Invalid values return `400 VALIDATION_ERROR`.

**Success:** `200` with `{ items, pagination, unread_count }`. `items` are Notification history items ordered by `COALESCE(created_at, sent_at) DESC, id DESC`, paginated. Only rows owned by the caller (`user_id`), with `channel = "in_app"`, `status IN ("sent","delivered")`, a non-null `template_key`, an existing template row and `template_key <> "otp_verification"` are eligible. `unread_count` is the total number of eligible rows for the caller with `read_at IS NULL`, not only the current page.

**Notification history item:**

```json
{
  "id": "uuid",
  "channel": "in_app",
  "template_key": "school_candidate_sent",
  "title": "Candidate shared",
  "body": "Rendered in-app template body",
  "deep_link": "/school/requirements/{requirement_id}/candidates/{requirement_teacher_id}",
  "status": "sent",
  "sent_at": "timestamp|null",
  "created_at": "timestamp",
  "read_at": "timestamp|null"
}
```

**Errors:** `400 VALIDATION_ERROR`; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` when an admin lacks `admin_notifications`.

**Notes:** a caller sees only their own `user_id` rows. `title` is the `notificationTypeCatalog` label for `template_key`; `body` is the `notification_templates.body` for `(template_key, "in_app")` rendered with the row's payload using the outbox placeholder rules. Raw `payload`, `to_address`, provider fields and OTP rows are never returned; do not log payload in full. `deep_link` is a safe relative path only when a target route exists for the recipient role: teacher `/teacher/requests/{requirement_teacher_id}` or `/teacher/profile`; school `/school/requirements/{requirement_id}/candidates/{requirement_teacher_id}` or `/school/profile`; admin only existing admin routes. For any other payload `url` or missing route the value is `null`; never return an absolute URL, scheme-relative URL or unbuilt route. Read state is stored in `notification_logs.read_at` (S-28); blocked schools may still read their history and mark it read.

### 10.1a `PATCH /v1/notifications/{id}/read` — mark one notification read

**Role:** teacher, school, or admin with the `admin_notifications` page permission. **Endpoint:** 137.

**Action:** set `read_at = COALESCE(read_at, now())` on one eligible history row owned by the caller. Already-read rows return `200` unchanged.

**Success:** `200` with the updated Notification history item.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` when an admin lacks `admin_notifications`; `404 NOT_FOUND` for a malformed id, a row not owned by the caller, or a row outside the eligible history filter (including OTP, email, WhatsApp, pending/failed/cancelled and template-less rows).

**Notes:** this changes read state only; it does not alter delivery status, sent_at, payload, template or message threads. A blocked school may mark its own notifications read because this is not a marketplace write.

### 10.1b `POST /v1/notifications/read-all` — mark all own history read

**Role:** teacher, school, or admin with the `admin_notifications` page permission. **Endpoint:** 138. No body.

**Action:** set `read_at = now()` on every eligible history row owned by the caller with `read_at IS NULL`. Idempotent.

**Success:** `200` with `{ "updated_count": 0, "unread_count": 0 }`. `updated_count` is the number of rows changed; `unread_count` is the remaining eligible unread total after the update.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` when an admin lacks `admin_notifications`.

**Notes:** only own in-app history rows are affected; email, WhatsApp, OTP and other users' rows are untouched. Blocked schools may call this endpoint.

### 10.2 `GET /v1/admin/notification-templates` — template registry

**Role:** admin with the `templates` page permission. **Endpoint:** 85.

**Filters:** `key`, `channel`, `approval_status`, `page`, `limit`.

**Success:** `200` with the list envelope; `items` are Notification template projections:

```json
{
  "id": "uuid",
  "key": "string",
  "channel": "whatsapp|email|in_app",
  "subject": "string|null",
  "body": "string",
  "is_active": true,
  "provider": "meta|resend|internal",
  "provider_ref": "string|null",
  "approval_status": "draft|pending|approved|rejected|not_required",
  "rejection_reason": "string|null",
  "reviewed_at": "timestamp|null"
}
```

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

**Notes:** 25 logical keys and 56 rows after the auth, approval-result, school-interview-response and pipeline-gap migrations; the baseline is 15/40. Only WhatsApp rows are submitted to Meta; email and in_app are `not_required`. A WhatsApp row cannot be `not_required`. A rejected template must carry `rejection_reason`; an approved one must carry `reviewed_at`. The worker skips an unapproved WhatsApp template and does not automatically enqueue or send an alternate channel. Approval state, not a provider error, is what gates WhatsApp delivery; role channel settings are checked separately under 10.8-10.9.

### 10.3 `POST /v1/admin/notification-templates` — create a template

**Role:** admin with the `templates` page permission. **Endpoint:** 86.

| Field | Type | Required | Rule |
| --- | --- | --- | --- |
| `key` | string | yes | One of the logical keys in 10.7. |
| `channel` | string | yes | `whatsapp`, `email` or `in_app`. |
| `subject` | string | required for `email` | Null for WhatsApp and in_app. |
| `body` | string | yes | Non-empty; placeholders are owned by `MESSAGES.md`. |
| `provider` | string | no | Defaults by channel: `meta`, `resend`, `internal`. |
| `provider_ref` | string | no | Meta template name for WhatsApp; not a per-send id. |
| `approval_status` | string | no | Defaults to `draft` for WhatsApp, `not_required` for email/in_app. |
| `rejection_reason` | string | required when rejected | Non-empty. |

**Success:** `201` with the Notification template projection.

**Errors:** `400 VALIDATION_ERROR`; `409 ALREADY_EXISTS` for a duplicate `(key, channel)`.

**Notes:** `reviewed_at` is set by the server when `approval_status = 'approved'` and is not client-supplied. `is_active` defaults to true. Do not create a second row for a key/channel pair.

### 10.4 `PUT /v1/admin/notification-templates/{id}` — update a template or Meta approval

**Role:** admin with the `templates` page permission. **Endpoint:** 87.

**Body:** `subject`, `body`, `is_active`, `provider`, `provider_ref`, `approval_status`, `rejection_reason`. `key` and `channel` are immutable.

**Success:** `200` with the updated Notification template projection.

**Errors:** `400 VALIDATION_ERROR`; `404 NOT_FOUND`; a rejected status without a reason or an approved status without a review timestamp is a validation error.

**Notes:** moving a WhatsApp row to `approved` sets `reviewed_at = now()` if it is absent. Moving to `rejected` requires a reason. `is_active = false` stops new sends but does not delete history. The schema has no `language`, Meta category, structured components or `reviewed_by` (S-09/S-13); do not pretend those fields exist.

### 10.5 `GET /whatsapp/webhook` — Meta verification challenge

**Role:** public, with the Meta verify token. **Endpoint:** 88.

**Query:** `hub.mode`, `hub.verify_token`, `hub.challenge`.

**Success:** `200` with the raw `hub.challenge` value as `text/plain`, no envelope. If `hub.mode = "subscribe"` and the token matches the configured secret, echo the challenge.

**Errors:** `403 FORBIDDEN` when `hub.mode` is not `subscribe` or the verify token does not match.

**Notes:** this is a provider handshake, not a JSON API response. It writes nothing.

### 10.6 `POST /whatsapp/webhook` — inbound messages and delivery events

**Role:** public, signature-verified. **Endpoint:** 89.

**Authentication:** `X-Hub-Signature-256` HMAC over the raw request body using the Meta app secret. A bad or missing signature is `403 FORBIDDEN` and changes no state.

**Inbound text:** `YES <code>` or `NO <code>`, where `<code>` is the six-character `requirement_teachers.short_code`. Resolve the row by the unique code, verify the WhatsApp sender matches that teacher's mobile, then apply the same service logic as 8.5. A code that does not resolve, a sender mismatch, or a row that is no longer `sent` is logged and ignored with `200`; do not reveal whether the code exists.

**Delivery events:** map Meta statuses to `notification_logs.status`: `sent -> sent`, `delivered -> delivered`, `failed -> failed`. Update `provider_ref` with the per-send provider id. A redelivered event is idempotent; dedupe by provider message id and status.

**Success:** `200` with a small acknowledgement body, for example `{ received: true }`. Meta retries non-2xx responses; return `200` for every authenticated, well-formed callback even when no local row matches.

**Errors:** `400 VALIDATION_ERROR` for malformed JSON; `403 FORBIDDEN` for a bad or missing signature. No other status is returned for an authenticated, well-formed callback.

**Notes:** the webhook is not a user-facing route and does not use the success envelope. It does not accept a caller-supplied role, teacher id or reason. `YES`/`NO` must produce exactly the same state as the website path; do not fork the transition logic.

### 10.7 Template keys and audience

| Key | Channels | Audience | Notes |
| --- | --- | --- | --- |
| `admin_new_requirement` | email, in_app | admins | New requirement. |
| `teacher_new_request` | WhatsApp, email, in_app | teacher | No school name. |
| `admin_teacher_response` | WhatsApp, in_app | admins | May name the school. |
| `otp_verification` | WhatsApp, in_app | user | WhatsApp only. Email OTP is not used; the in-app OTP body must be suppressed. |
| `school_candidate_sent` | email, in_app | school | Candidate shared at 8.12. |
| `admin_school_submitted` | email, in_app | admins | 5.9 school profile submitted. |
| `school_contact_verify` | email | saved school contact address | 5.31 contact email verification. |
| `school_verification_result` | email, in_app | school | 7.9 decision. |
| `school_interview_response` | email, in_app | school | 8.6 interview accept/decline; no admin row. |
| `teacher_approved` | email, in_app | teacher | 7.3 or 7.12 approval. |
| `teacher_rejected` | email, in_app | teacher | 7.4 or 7.12 rejection; carries the reason. |
| `strike_warning` | WhatsApp, email, in_app | teacher | One per strike; no school name. |
| `teacher_interview_scheduled` | WhatsApp, email, in_app | teacher | No school name. |
| `teacher_interview_result` | WhatsApp, email, in_app | teacher | No school name. |
| `teacher_selected` | email, in_app | teacher | 8.15 candidate selected; no school name. |
| `admin_interview_no_show` | email, in_app | admins | 8.19 no-show report, one row per active admin; may name the school. |
| `teacher_joined` | email, in_app | admins | Admin-facing; no school name. |
| `teacher_joined_reveal` | WhatsApp, email, in_app | teacher | The only teacher-facing key allowed to contain `school_name`. |
| `teacher_commission_confirmed` | WhatsApp, email, in_app | teacher | Fires at 9.5, not when flags become true. |
| `teacher_invoice_issued` | WhatsApp, email, in_app | teacher | 9.8. |
| `teacher_commission_reminder` | WhatsApp, email, in_app | teacher | Daily overdue reminder; scoped `entity_ref`. |
| `teacher_payment_received` | WhatsApp, email, in_app | teacher | 9.14; receipt. |
| `auth_verify_email` | email | user | 4.1 register or 4.11 resend verification. |
| `auth_reset_password` | email | user | 4.12 forgot password. |
| `auth_admin_invite` | email | invited admin | 4.5 invite an admin. |

`{{school_name}}` is allowed only in admin/school/internal templates and in `teacher_joined_reveal`. `teacher_joined` is admin-facing and must not carry the school name. There is no `school_new_request` and no `school_invoice_reminder`; both are retired/nonexistent.

### 10.8 `GET /v1/admin/notification-settings` — role channel settings

**Role:** admin with the `channel_settings` page permission. **Endpoint:** 129.

**Success:** `200`:

```json
{
  "data": {
    "items": [
      {
        "role": "admin",
        "channels": [
          { "channel": "email", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "in_app", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "whatsapp", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" }
        ]
      },
      {
        "role": "teacher",
        "channels": [
          { "channel": "email", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "in_app", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "whatsapp", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" }
        ]
      },
      {
        "role": "school",
        "channels": [
          { "channel": "email", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "in_app", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "whatsapp", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" }
        ]
      }
    ]
  }
}
```

Items are ordered `admin`, `teacher`, `school`; channels are ordered `email`, `in_app`, `whatsapp`. The projection has no pagination, ids, actor or user fields.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

**Notes:** settings are role-level, not per-user or per-template. Protected keys ignore them: `otp_verification`, `auth_verify_email`, `auth_reset_password`, `auth_admin_invite` and `school_contact_verify`. All other keys obey the recipient role's setting for the channel being sent. Existing WhatsApp template approval, recipient-verification and `is_active` gates still apply. There is no automatic cross-channel fallback; disabling one channel never creates another row.

### 10.9 `PUT /v1/admin/notification-settings/{role}` — update one role

**Role:** admin with the `channel_settings` page permission. **Endpoint:** 130.

Path `role` is one of `admin`, `teacher`, `school`. Body:

```json
{
  "channels": [
    { "channel": "email", "is_enabled": true },
    { "channel": "in_app", "is_enabled": true },
    { "channel": "whatsapp", "is_enabled": true }
  ]
}
```

**Validation:** `channels` must contain exactly `email`, `in_app` and `whatsapp`, once each; each `is_enabled` must be boolean. Unknown role, channel, duplicate, missing or extra channel returns `400 VALIDATION_ERROR` and changes nothing.

**Action:** update all three rows for the role in one transaction and set `updated_at = now()` on each. The update is idempotent.

**Success:** `200` with one item in the shape of 10.8 for the updated role.

**Errors:** `400 VALIDATION_ERROR`; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN`.

**Notes:** disabling a role/channel does not alter existing `sent` or `delivered` rows. It affects future enqueue checks and pending rows cancelled by the worker with `status = cancelled` and truncated `error_message = 'Channel disabled for role.'` before any provider call. Protected keys remain exempt. No alternate channel is enqueued and no existing WhatsApp template gate is bypassed.

### 10.10 `GET /v1/admin/notifications` — admin delivery log

**Role:** admin with the `delivery_failures` page permission. **Endpoint:** 131.

**Filters:** `status` (`pending`, `sent`, `delivered`, `failed`, `cancelled`); `channel` (`whatsapp`, `email`, `in_app`); `template_key` (exact string; unknown keys return an empty page); `role` (`admin`, `teacher`, `school`; matches the recipient `users.role`); `page`, `limit` per 2.3. Invalid enum values return `400 VALIDATION_ERROR`. Results are ordered `created_at DESC, id DESC`.

**Success:** `200` with the list envelope; items are:

```json
{
  "id": "uuid",
  "user_id": "uuid|null",
  "role": "admin|teacher|school|null",
  "template_key": "string|null",
  "channel": "whatsapp|email|in_app",
  "status": "pending|sent|delivered|failed|cancelled",
  "attempts": 0,
  "error_message": "string|null",
  "created_at": "timestamp",
  "sent_at": "timestamp|null",
  "can_retry": false
}
```

**Errors:** `400 VALIDATION_ERROR`; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN`.

**Notes:** never includes `to_address`, `payload`, template body or provider request/response bodies. `error_message` is the stored truncated delivery error; clients render it as plain text. `can_retry` is true only when the row is `email` with status `failed` or `cancelled`; the template exists, is active and has non-empty subject and body; the recipient role exists; and the key is protected or that role's `email` setting is enabled. WhatsApp and in-app rows are read-only in this slice and return `can_retry = false`.

### 10.11 `POST /v1/admin/notifications/{id}/retry` — manual email retry

**Role:** admin with the `delivery_failures` page permission. **Endpoint:** 132.

**Action:** requeue the same `notification_logs` row for email delivery: `status = pending`, `attempts = 0`, `error_message = null`, `provider_ref = null`, `sent_at = null`, `locked_until = null`. The row id, `entity_ref`, template key, channel, recipient and `created_at` do not change. No row is inserted and no other channel is enqueued.

**Success:** `200` with the updated delivery-log projection; `status = pending`, `attempts = 0`, `can_retry = false`.

**Errors:** `400 VALIDATION_ERROR` for an invalid id; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN`; `404 NOT_FOUND` for an unknown row; `409 NOTIFICATION_NOT_RETRYABLE` when the row is not retryable under 10.10's `can_retry` rules or a concurrent retry already requeued it.

**Notes:** retry uses only the same channel and template and never triggers automatic fallback. Requeue is conditional inside the transaction on the row still satisfying the retry prerequisites, so concurrent retries cannot both succeed. By the requested administration policy, in-app/WhatsApp rows and sent/delivered rows remain read-only.

### 10.12 `GET /v1/admin/email-delivery-settings` — global email provider settings

**Role:** admin with the `email_delivery` page permission. **Endpoint:** 133.

**Success:** `200`:

```json
{
  "provider": "resend",
  "from_address": "RBMTutorHire <no-reply@example.com>",
  "resend_api_key": { "configured": true, "masked": ".abcd" },
  "ses_region": null,
  "ses_access_key_id": { "configured": false, "masked": null },
  "ses_secret_access_key": { "configured": false, "masked": null },
  "is_configured": true,
  "sources": {
    "provider": "settings",
    "from_address": "settings",
    "resend_api_key": "settings",
    "ses_region": "default",
    "ses_access_key_id": "default",
    "ses_secret_access_key": "default"
  },
  "updated_at": "2026-12-23T12:00:00.000Z"
}
```

The response is wrapped in the standard `{ success: true, data }` envelope. `provider` is `resend` or `ses`. `sources` values are `settings`, `env` or `default`. Credentials are never returned in plaintext: each credential field is `{ configured, masked }`, with `masked` exposing at most the last four characters (`.abcd`) or `.` for very short values.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

**Notes:** one global row controls all transactional email. When the stored row or a field is empty, `from_address` falls back to `EMAIL_FROM` (source `env`) and `resend_api_key` falls back to `RESEND_API_KEY` (source `env`); SES region and credentials have no environment fallback. `provider` defaults to `resend` (source `default`) when no row exists. `is_configured` is computed for the active provider only: `from_address` plus `resend_api_key` for Resend, or `from_address` plus `ses_region`, `ses_access_key_id` and `ses_secret_access_key` for SES. It reports local configuration presence, not live provider verification. When `is_configured` is false the outbox worker makes no provider call and leaves email rows `pending`. Switching provider never requeues failed rows and never triggers automatic fallback; pending rows and manual retries use the provider active when the worker resolves settings.

### 10.13 `PUT /v1/admin/email-delivery-settings` — update global email provider settings

**Role:** admin with the `email_delivery` page permission. **Endpoint:** 134.

**Body:**

```json
{
  "provider": "ses",
  "from_address": "RBMTutorHire <no-reply@example.com>",
  "ses_region": "ap-south-1",
  "ses_access_key_id": "AKIA...",
  "ses_secret_access_key": "secret"
}
```

`provider` is required and is `resend` or `ses`. `from_address`, `resend_api_key`, `ses_region`, `ses_access_key_id` and `ses_secret_access_key` are optional. Omitted fields preserve their stored values. Explicit `null` (or an empty trimmed string) clears a field and restores environment fallback where one exists. Lengths are capped: `from_address` 3-320, `resend_api_key` 1-500, `ses_region` 3-32 matching `^[a-z0-9-]+$`, `ses_access_key_id` 1-256, `ses_secret_access_key` 1-500.

**Action:** upsert the singleton row (`id = 1`) with the supplied fields, encrypt supplied credential values with AES-256-GCM before storage, set `updated_at` and record `updated_by` from the authenticated admin. An already-encrypted stored value supplied unchanged is not double-encrypted when preserved. The admin log records only the admin id and provider, never credentials.

**Success:** `200` with the same masked projection as 10.12, reflecting the saved state.

**Errors:** `400 VALIDATION_ERROR`; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN`.

**Notes:** changing provider does not requeue failed rows or send through both providers. Stored credentials encrypted with a previous `EMAIL_CREDENTIALS_KEY` cannot be decrypted after key rotation unless re-entered through this endpoint. No endpoint tests provider connectivity or sends a test email.

## 11. Internal jobs and health

Internal routes authenticate with the shared secret header `X-Internal-Token`, never with an application bearer token and never with a teacher, school or admin role. A missing or wrong token is `403 FORBIDDEN`. The token is server-side only and must never appear in a client bundle, log or error body.

### 11.1 `POST /v1/internal/jobs/daily` — daily maintenance

**Role:** internal. **Endpoint:** 90. No body.

**Jobs, in one run:**

1. **Expire requests.** `requirement_teachers` rows with `status = 'sent'` and `expires_at < now()` become `expired`. No strike, no penalty. `expires_at` is left as the historical deadline.
2. **Complete retention.** Commissions with `joined_at <= now() - interval '30 days'`, `retention_period_completed = FALSE` and a non-cancelled status get `retention_period_completed = TRUE` and `retention_completed_at = now()`. This re-evaluates the generated `commission_eligible` column. It **never** auto-confirms a commission.
3. **Queue overdue reminders.** Issued invoices with `due_date < current_date` enqueue `teacher_commission_reminder` to the teacher with `entity_ref = '<invoice_id>:<YYYY-MM-DD>'`. Paid and cancelled invoices are skipped. The daily bucket makes a second run on the same day a no-op and a new day a new reminder.

**Success:** `200` with `{ job: "daily", started_at, finished_at, counts: { expired_requests, retention_completed, reminders_enqueued } }`.

**Errors:** `403 FORBIDDEN` for a missing or wrong `X-Internal-Token`; `500 INTERNAL_ERROR` if the job run fails.

**Notes:** every job is idempotent and safe to run twice. The daily job is required in the MVP: without it, `expired` is never set and no commission ever becomes confirmable. It never confirms, invoices or pays anything. It is called by a systemd timer on the API host, not by a queue. v9 has no jobs table; the run record is the scheduler's, not a new database table. See `docs/TECHNOLOGY.md` §14.

### 11.2 `POST /v1/internal/jobs/hourly` — hourly cleanup

**Role:** internal. **Endpoint:** 91. No body.

**Job:** after S-07, delete `otp_logs` rows whose `created_at < now() - interval '48 hours'`. The row is retained for rate evidence after the 10-minute `expires_at` validity ends. Until S-07 ships, do not use this job as a rate limiter. It does not touch users, requests or notifications.

**Success:** `200` with `{ job: "hourly", started_at, finished_at, counts: { otp_deleted, auth_tokens_deleted, auth_sessions_deleted } }`.

**Errors:** `403 FORBIDDEN` for a missing or wrong `X-Internal-Token`; `500 INTERNAL_ERROR` if the job run fails.

**Notes:** idempotent. A second run deletes nothing. After S-07, the OTP rate-limit window is computed from Postgres; deleting old rows is housekeeping, not the limiter.

### 11.3 `GET /healthz` — liveness

**Role:** public. **Endpoint:** 92.

**Success:** `200` with `{ success: true, data: { status: "ok" } }`.

**Errors:** none; a failed liveness check is a transport failure, not an API error.

**Notes:** liveness only; it does not prove the database or providers are reachable. No auth, no PII, no version or environment leakage. This is one of the few non-business success bodies; it still uses the success envelope.

### 11.4 `GET /v1/internal/health` — readiness and job health

**Role:** internal. **Endpoint:** 93.

**Success:** `200` when ready:

```json
{
  "success": true,
  "data": {
    "status": "ok",
    "checks": {
      "database": { "ok": true, "latency_ms": 12 },
      "last_daily_job_at": "2026-11-23T02:00:00Z",
      "pending_notifications": 0,
      "oldest_pending_notification_age_seconds": 0
    }
  }
}
```

**Degraded:** `503` with the same body and `status = "degraded"` when the database check fails, the last successful daily run is older than the expected window, or the oldest pending notification exceeds the drain threshold. `503` is a readiness signal, not a registered business error code.

**Errors:** `403 FORBIDDEN` for a missing or wrong `X-Internal-Token`.

**Notes:** readiness includes the last successful daily job timestamp and the oldest pending-notification age. v9 has no jobs table, so `last_daily_job_at` must come from the scheduler's run record or metrics store; do not invent a table for it. No secrets, connection strings or provider bodies are returned.

## 12. Cross-cutting behaviour

### 12.1 Guard order

Every protected request runs the same order. The order is part of the contract, not an implementation detail.

1. Verify the access JWT. Missing, malformed, wrong audience or bad signature -> `401 AUTH_INVALID`; expired -> `401 AUTH_EXPIRED`.
2. Load the local `users` row by the JWT `sub`. A valid token whose row was deleted -> `403 NO_LOCAL_ACCOUNT`.
3. Check account state and email verification. Suspended -> `403 ACCOUNT_SUSPENDED`; email not verified -> `403 EMAIL_NOT_VERIFIED`. For an admin, additionally require `member_status = "active"`, an active non-archived `admin_role_id`, and JWT `av` equal to `users.access_version`; revoked, invited or stale sessions -> `401 AUTH_INVALID`. A temporary-password admin (`must_change_password = true`) gets `403 PASSWORD_CHANGE_REQUIRED` on every route except 4.2 and 4.14.
4. Check the role and, for admins, the effective permission set. A role without permission -> `403 FORBIDDEN`. Admin routes accept either a page permission or a fixed capability; the catalog and mapping are in `docs/PERMISSIONS.md` §2.8.
5. Check resource visibility and ownership. A resource the caller may not see is `404 NOT_FOUND`, never `403`, so an id cannot be used as an enumeration oracle. For a pending-only admin role, non-pending teachers are hidden as `404 NOT_FOUND`.
6. Check business gates: school approval, teacher approval, agreement, requirement open, school block, teacher ban/deletion.
7. Validate the body. Missing or invalid fields -> `400 VALIDATION_ERROR` with `fields[]`.
8. Check the state transition and money rules -> `409` with the specific code.
9. Perform the write, audit it and enqueue notifications in one transaction; call external providers outside it. Generic audit fallback covers admin mutations outside `/v1/auth/*`, `/v1/notifications/*` and `/v1/admin/audit-logs`; explicit audits cover reads and sensitive actions named in `docs/PERMISSIONS.md` §2.10.

Gates run before body validation. A refused send must create no row, mint no short code and increment no counter; a teacher without current terms must be told `AGREEMENT_REQUIRED`, not that a note is too long.

### 12.2 Idempotency

| Action | Repeat behaviour |
| --- | --- |
| 4.1 register | Not idempotent; duplicate email or mobile is `409 ALREADY_EXISTS`. |
| 5.22 agreement accept | Unique `(teacher_id, terms_version)`; identical repeat `200`, no second row. |
| 8.1 send request | Any existing row for the pair, regardless of status including rejected/expired/joined, is `409 ALREADY_REQUESTED`; success is always `201`. |
| 8.5 teacher respond | Not idempotent; a second response is `409 INVALID_STAGE_TRANSITION`. |
| 8.21 mark joined | Unique `(requirement_id, teacher_id)`; repeat returns the existing commission and no duplicate reveal. |
| 9.8 create invoice | Returns the existing active invoice `200`; never claims a second number. |
| 9.13 cancel invoice | Already cancelled returns `200`; a paid invoice is refused. |
| 9.14 mark paid | Identical data `200`; conflicting data `409 PAYMENT_CONFLICT`. |
| 9.15 mark teacher left | Repeat applies the same departure facts; no duplicate strike is created by this endpoint. |
| 9.16 cancel commission | Already cancelled returns `200`. |
| 10.6 webhook | Dedupe by provider message id and status; a redelivered event applies once. |
| 11.1/11.2 jobs | Safe to run twice; the second run is a no-op for already-processed rows. |
| Notifications | `(template_key, channel, entity_ref)` uniqueness where `entity_ref` is non-null. |

### 12.3 Transactions and concurrency

- The business write and its `notification_logs` insert happen in one transaction. The worker drains after commit; the endpoint never waits on Meta or Resend.
- Invoice creation claims the counter and inserts the invoice and updates the commission in one transaction. A rollback releases the number.
- Invoice cancellation updates the invoice, returns the commission to `confirmed` and clears `invoiced_at` in one transaction.
- Mark-paid updates the invoice and commission in one transaction. The `chk_invoice_paid_requires_verification` and `chk_no_pay_without_first_salary` guards are the last line of defence, not the first.
- Commission cancellation with an active invoice and no first salary cancels the invoice and commission in one transaction.
- Mark-joined inserts the commission and updates the pipeline row in one transaction. The unique `(requirement_id, teacher_id)` key makes the repeat safe.
- Short-code generation is unique and retried on collision; never silently accept a duplicate.
- Strike insertion and `strike_count` increment are atomic. The counter is not trigger-synced (S-18).
- Notification workers claim rows through the approved S-08 `notification_logs.locked_until` lease and update in the same transaction; an expired lease is reclaimable. Two drainers must not double-send. See `docs/TECHNOLOGY.md` §25.3.
- A ban writes local state and revokes every session in the same transaction. There is no provider call and no partial provider state.
- An admin invite creates the local admin row and token, then enqueues the email. If the email fails, retry the notification; never leave a user who can authenticate without a role.
- Auth emails use the same outbox as other notifications; no auth endpoint waits on Resend.

### 12.4 Audit and timestamps

Persisted evidence:

- `teacher_verification_history` for approval, rejection and manual edits.
- `commissions.cancelled_at`/`cancelled_by` and `cancel_reason`.
- `invoices.verified_by`/`verified_at` and payment fields.
- `teacher_strikes.added_by` and reason.
- `teacher_agreement_acceptances` with the exact version, rate, minimum, text snapshot, IP and user agent.
- `notification_logs` as delivery audit.
- `admin_audit_logs` for admin actions, login/logout, failed login, sensitive reads, team/role changes and message thread views; redacted payloads; retained 2 years and purged by the daily job. It records the admin actor, IP, user agent and request id for actions that have no actor column on legacy tables (school block, requirement status).

Not persisted in v9; write to the application log and do not invent columns:

- invoice cancellation actor and timestamp (S-11);
- pipeline transition history (S-30);
- notification template reviewer (S-13).

`updated_at` is nullable and not trigger-maintained on several tables (S-31). Set it explicitly in every service update.

### 12.5 Soft delete and deletion

- Teachers use `teachers.is_deleted`/`deleted_at`; there is no `teachers.is_active`.
- A soft-deleted teacher is not editable (`409 TEACHER_DELETED`), not requestable, not pool-visible and excluded from admin lists. Admin detail remains readable with `is_deleted: true`.
- There is no HTTP route that sets `teachers.is_deleted` in v2.9; deletion is an operator/database action, not an MVP endpoint.
- Schools use `schools.is_active` as the block flag, not as deletion.
- Do not hard-delete a teacher, requirement or user with commissions, invoices or messages; the foreign keys block it. There is no purge endpoint in the MVP.

## 13. Error registry and guard order

The envelope and field rules are in §2.2. This registry is closed and mirrors `packages/contracts/src/error-codes.ts`: 101 codes, 97 active, 4 inactive (3 retired, 1 removed). The 44 WhatsApp module codes are active; `MEDIA_TOO_LARGE` is the single 422 exception and all other codes use the statuses below. Every code an endpoint raises appears here; no code is listed twice; every active code has at least one raiser. Do not invent a code at the handler. Every validation failure other than `MEDIA_TOO_LARGE` is `400 VALIDATION_ERROR`; there is no other `422`. A `500 INTERNAL_ERROR` returns a generic message and the request id, never a stack, SQL, path, constraint name or provider body.

### 13.1 Registry

| Code | HTTP | Raisers and meaning | State |
| --- | --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Any body/query validation failure; carries `fields[]`. 4.4 unsupported OTP channel; 6.1/6.4 requirement amounts; 7.9 rejection without reason; 8.8/8.10 message shape; 9.8 due date; 9.14 missing payment fields. | Active |
| `OTP_INVALID` | 400 | 4.3 wrong WhatsApp OTP. | Active |
| `OTP_EXPIRED` | 400 | 4.3 OTP past its 10-minute expiry. | Active |
| `RATE_LIMITED` | 429 | 4.3/4.4 OTP limits; 4.7/4.8/4.11/4.12 auth limits; any edge rate limit. | Active |
| `INVALID_CREDENTIALS` | 401 | 4.7 login: unknown email or wrong password (one generic response); 4.14 change-password with a wrong current password. | Active |
| `ALREADY_EXISTS` | 409 | 4.1 duplicate email or mobile; 4.5/4.15 invited email or mobile already exists; 7.15 duplicate member email/mobile; 10.3 duplicate template key/channel. | Active |
| `LEGAL_VERSION_OUTDATED` | 409 | 4.1 consent version missing, unknown or no longer current; client refetches 5.24 and resubmits. | Active |
| `INTERNAL_ERROR` | 500 | Unhandled exception. Generic body + `request_id`; cause logged server-side. | Active |
| `AUTH_INVALID` | 401 | Missing, malformed, wrong-audience or bad-signature access JWT; missing, expired, revoked, replaced or reused refresh token; revoked, invited or stale-`av` admin session. | Active |
| `AUTH_EXPIRED` | 401 | Access JWT past `exp`; client refreshes and retries. | Active |
| `EMAIL_NOT_VERIFIED` | 403 | 4.7 login before 4.10 verifies the email. | Active |
| `ACCOUNT_SUSPENDED` | 403 | 4.7 login for a suspended account. | Active |
| `ACCOUNT_LOCKED` | 429 | 4.7 five failed logins in 15 minutes; `Retry-After` names the unlock time. | Active |
| `AUTH_TOKEN_INVALID` | 400 | 4.10/4.13/4.15 unknown, used or tampered email/reset/invite token. | Active |
| `AUTH_TOKEN_EXPIRED` | 400 | 4.10 after 24 hours; 4.13 after 1 hour; 4.15 after 7 days. | Active |
| `NO_LOCAL_ACCOUNT` | 403 | Valid access token whose `users` row was deleted. Defensive; registration always creates the row. | Active |
| `AUTH_PROVIDER_ERROR` | 502 | Retired with Supabase. Auth emails are outbox deliveries; no auth endpoint waits on a provider. | Retired |
| `ADMIN_SELF_REGISTRATION` | 403 | 4.1 register posted `role = "admin"`. Admin is invite-only. | Active |
| `TEACHER_NOT_APPROVED` | 409 | 8.1 send request; 8.12 send-to-school when the teacher is not approved. | Active |
| `ALREADY_REQUESTED` | 409 | 8.1 any row already exists for this `(requirement, teacher)` pair, regardless of status; rejected and expired rows are not re-sourced. | Active |
| `REQUIREMENT_CLOSED` | 409 | 6.4 update; 8.1 send request when the requirement is not `open`. | Active |
| `INVALID_STAGE_TRANSITION` | 409 | 8.5, 8.6, 8.12, 8.15–8.21: illegal pipeline move. | Active |
| `COMMISSION_RANGE` | 400 | 8.21 mark-joined when the accepted rate is outside 30–50. | Active |
| `NOT_FOUND` | 404 | Missing resource or a resource the caller may not see (ownership/visibility returns 404, not 403); 10.11 unknown notification id. | Active |
| `FORBIDDEN` | 403 | Role/page/capability has no permission; Admin tries to manage an Owner or assign Owner; built-in role archive; internal route without a valid `X-Internal-Token`. | Active |
| `NOTIFICATION_NOT_RETRYABLE` | 409 | 10.11 row is not a retryable email failure under 10.10's prerequisites or was already requeued concurrently. | Active |
| `UNSUPPORTED_DOC_TYPE` | 400 | 5.5/5.6 `doc_type` outside `photo`, `qualification_certificate`, `resume`. | Active |
| `CLASS_NOT_FOUND` | 404 | 5.19 class-subject mapping references a missing class. | Active |
| `SUBJECT_NOT_FOUND` | 404 | 5.19 mapping references a missing subject. | Active |
| `CLASS_SUBJECT_EXISTS` | 409 | 5.19 composite mapping already exists. | Active |
| `COMMISSION_RATE_MISMATCH` | 400 | 5.22 posted rate is not the published applicable rate; the only code that echoes both rates. | Active |
| `TERMS_BAND_INVALID` | 409 | 5.23 publish outside the promised band. | Active |
| `TERMS_VERSION_EXISTS` | 409 | 5.23 `terms_version` is not new. | Active |
| `TEACHER_DELETED` | 409 | 5.2–5.7 teacher profile writes; 7.3–7.6 admin actions; 8.1 send request on a soft-deleted teacher. | Active |
| `AGREEMENT_REQUIRED` | 409 | 5.7 complete; 8.1 send; 8.21 mark-joined; 9.5 confirm when the teacher has no current acceptance. | Active |
| `TERMS_VERSION_STALE` | 409 | 5.22 posted version is no longer current. | Active |
| `COMMISSION_NOT_ELIGIBLE` | 409 | 9.5 confirm when first salary and/or 30-day retention is false; names the missing condition. | Active |
| `COMMISSION_NOT_CONFIRMED` | 409 | 9.8 invoice before confirmation. | Active |
| `INVALID_COMMISSION_TRANSITION` | 409 | 9.3/9.4/9.5/9.8/9.13/9.14/9.15/9.16 illegal money-state move, including direct commission-to-paid and cancelling a paid invoice. | Active |
| `INVOICE_ALREADY_EXISTS` | 409 | 9.8 create: an active invoice already exists and cannot be returned (defensive/race); a normal repeat returns `200` with the existing invoice. | Active |
| `INVOICE_EXISTS` | 409 | 9.16 cancel a commission with a live invoice; body carries `{ invoice_id, invoice_number }`; remedy is 9.13 first. | Active |
| `PAYMENT_CONFLICT` | 409 | 9.14 payment data conflicts with an existing recorded payment. | Active |
| `SCHOOL_NOT_VERIFIED` | 409 | 6.1 create with `status = "open"`; 6.4/6.5 publishing or editing a published requirement; 8.1 send request; 8.12 send-to-school when the requirement owner's `approval_status != 'approved'`. | Active |
| `ONBOARDING_INCOMPLETE` | 409 | Operational teacher/school routes before 5.7/5.9 set `submitted_for_review_at`/`submitted_at`. Onboarding, `/v1/me`, master, legal and account settings stay reachable. | Active |
| `SCHOOL_BLOCKED` | 409 | School writes only: 6.1, 6.4, 6.5, 8.10, 8.11 for a school caller, 8.15–8.21. Reads stay open. | Active |
| `DISTRICT_NOT_LAUNCHED` | 409 | Requirement publish gates: 6.1 `status = "open"`, 6.4 moving an open requirement to an unlaunched district, 6.5 setting `open` when the district has `is_launched = false`. Draft saves stay allowed. | Active |
| `CANDIDATE_NOT_FOUND` | 404 | 8.8 teacher-targeted message without a candidate on the requirement; 8.10 candidate outside the school's shared stage set. | Active |
| `PASSWORD_CHANGE_REQUIRED` | 403 | Admin with `must_change_password = true` calls anything except 4.2 or 4.14. | Active |
| `ROLE_NAME_EXISTS` | 409 | 7.15 role create/update with an existing name (case-insensitive). | Active |
| `ROLE_IN_USE` | 409 | 7.15 archive a custom role still assigned to any admin, including revoked members. | Active |
| `ROLE_ARCHIVED` | 409 | Assign, invite, resend, edit or accept an archived role. | Active |
| `LAST_OWNER_REQUIRED` | 409 | Suspend, revoke, demote or otherwise deactivate the last active Owner. | Active |
| `SELF_ACTION_NOT_ALLOWED` | 409 | Owner/Admin attempts self-suspend, self-revoke, self-password-reset or self-role-demotion. | Active |
| `INVALID_MEMBER_TRANSITION` | 409 | Resend/cancel a non-pending invite, or another disallowed team-member state change. | Active |
| `CONTACT_NOT_FOUND` | 404 | WhatsApp module contact id does not exist. | Active |
| `CONTACT_EXISTS` | 409 | WhatsApp module contact duplicates an existing phone. | Active |
| `TAG_NOT_FOUND` | 404 | WhatsApp module tag id does not exist. | Active |
| `TAG_ALREADY_EXISTS` | 409 | WhatsApp module tag name already exists. | Active |
| `TAG_IN_USE` | 409 | WhatsApp module tag cannot be deleted while referenced. | Active |
| `CONVERSATION_NOT_FOUND` | 404 | WhatsApp module conversation id does not exist. | Active |
| `TEMPLATE_NOT_FOUND` | 404 | WhatsApp module template id does not exist. | Active |
| `CAMPAIGN_NOT_FOUND` | 404 | WhatsApp module campaign id does not exist. | Active |
| `MESSAGE_NOT_FOUND` | 404 | WhatsApp module message id does not exist. | Active |
| `NOTE_NOT_FOUND` | 404 | WhatsApp module note id does not exist. | Active |
| `PHONE_IMMUTABLE` | 400 | WhatsApp module attempt to change a contact phone. | Active |
| `CSV_HEADER_MISMATCH` | 400 | WhatsApp contact CSV header does not match the expected columns. | Active |
| `PHONE_NOT_NORMALISABLE` | 400 | WhatsApp contact phone cannot be normalised to E.164. | Active |
| `IMPORT_IN_PROGRESS` | 409 | A conflicting WhatsApp CSV import is already running. | Active |
| `TEMPLATE_NAME_TAKEN` | 409 | WhatsApp template name already used. | Active |
| `TEMPLATE_NOT_DRAFT` | 409 | WhatsApp template is not in draft for the requested edit/submit action. | Active |
| `TEMPLATE_NOT_APPROVED` | 409 | WhatsApp send uses a template not approved by Meta. | Active |
| `TEMPLATE_NOT_DISABLEABLE` | 409 | WhatsApp template cannot be disabled in its current state. | Active |
| `TEMPLATE_VARIABLES_MISMATCH` | 409 | WhatsApp template variables do not match the payload example. | Active |
| `NON_OPT_IN_NOT_ACKNOWLEDGED` | 400 | WhatsApp campaign for non-opt-in contacts without acknowledgement. | Active |
| `CAMPAIGN_INVALID_TRANSITION` | 409 | WhatsApp campaign state change is not allowed. | Active |
| `CAMPAIGN_RETRY_EXHAUSTED` | 409 | WhatsApp campaign retry budget exhausted. | Active |
| `MEDIA_TOO_LARGE` | 422 | WhatsApp media exceeds the size limit (the only 422 code). | Active |
| `WHATSAPP_NOT_CONFIGURED` | 503 | WhatsApp module called before Meta configuration is complete. | Active |
| `WINDOW_CLOSED` | 409 | WhatsApp free-form reply outside the open 24-hour window. | Active |
| `CONTACT_SUPPRESSED` | 409 | WhatsApp send to a suppressed/opted-out contact. | Active |
| `MEDIA_EXPIRED` | 409 | WhatsApp media reference has expired. | Active |
| `MEDIA_TEMPLATE_UNSUPPORTED` | 400 | WhatsApp template media header type is unsupported. | Active |
| `SEND_BLOCKED` | 409 | WhatsApp send blocked by module policy/state. | Active |
| `DAILY_LIMIT_REACHED` | 409 | WhatsApp daily send limit reached. | Active |
| `TEMPLATE_IN_USE` | 409 | WhatsApp template is referenced by a campaign and cannot be removed. | Active |
| `FREQUENCY_CAP_EXCEEDED` | 409 | WhatsApp per-contact frequency cap exceeded. | Active |
| `META_SEND_FAILED` | 502 | Meta rejected or failed a WhatsApp send. | Active |
| `META_TEMPLATE_SUBMIT_FAILED` | 502 | Meta failed a WhatsApp template submission. | Active |
| `META_SYNC_FAILED` | 502 | Meta template/account sync failed. | Active |
| `META_TEMPLATE_NOT_VISIBLE` | 502 | Submitted WhatsApp template is not yet visible from Meta. | Active |
| `ACCOUNT_NOT_FOUND` | 404 | WhatsApp account id does not exist. | Active |
| `ACCOUNT_NAME_EXISTS` | 409 | WhatsApp account name already exists. | Active |
| `ACCOUNT_DEFAULT_REQUIRED` | 409 | WhatsApp account cannot be removed while it is the default. | Active |
| `ACCOUNT_INACTIVE` | 409 | WhatsApp account is inactive for the requested action. | Active |
| `AUDIENCE_NOT_FOUND` | 404 | WhatsApp audience id does not exist. | Active |
| `AUDIENCE_NAME_EXISTS` | 409 | WhatsApp audience name already exists. | Active |
| `AUDIENCE_INACTIVE` | 409 | WhatsApp audience is inactive for the requested action. | Active |
| `AUDIENCE_LAST_ACTIVE` | 409 | WhatsApp last active audience cannot be removed. | Active |
| `DUPLICATE_INVOICE_NUMBER` | 409 | Retired at v2.7. Was a client-supplied duplicate invoice number; unreachable once numbering became system-generated. Keep recognised; do not add to new handlers. | Retired |
| `NOT_VERIFIED` | 403 | Retired as an HTTP code. Was for an unverified caller; the WhatsApp gate is worker-side, not an HTTP guard. Keep recognised. | Retired |
| `PAYOUT_GUARD_BLOCKED` | 409 | Removed with the school-paid model. The school is never charged; no endpoint raises it. Do not re-add. | Removed |

### 13.2 Database constraint mapping

| Constraint / index | Contract response |
| --- | --- |
| `uq_users_email_lower` / `users_email_key` | 4.1 duplicate email or mobile is `409 ALREADY_EXISTS`; a race resolves the same way. |
| `auth_sessions_refresh_hash_key` | A hash collision is a service bug -> `500 INTERNAL_ERROR`; a duplicate token is never returned. |
| `auth_tokens_token_hash_key` | A hash collision is a service bug -> `500 INTERNAL_ERROR`; a used token is `400 AUTH_TOKEN_INVALID`. |
| `chk_invoice_paid_requires_verification` | 9.14 missing fields -> `400 VALIDATION_ERROR`; the DB guard is defence in depth. |
| `chk_no_pay_without_first_salary` | 9.14 pre-checks `first_salary_received` and returns `409 INVALID_COMMISSION_TRANSITION`; a direct DB violation is a service bug -> `500`. |
| `chk_cancelled_before_first_salary_owes_nothing` | 9.16 pre-checks and returns `409 INVOICE_EXISTS`; a direct DB violation is a service bug -> `500`. |
| `uq_invoice_active_per_commission` | 9.8 repeat returns the existing invoice `200`; a genuine conflict is `409 INVOICE_ALREADY_EXISTS`. |
| `chk_acceptance_rate_band` | 5.22 `400 COMMISSION_RATE_MISMATCH`; 8.21 `400 COMMISSION_RANGE`. |
| `chk_invoice_number_format` | System-generated only. A violation is a service bug -> `500`; never ask the client to fix a number. |
| `uq_agreement_current_per_teacher` | 5.22 repeat is `200`; a race resolves to the existing current acceptance. |
| `uq_notification_idempotency` | Worker/insert ignores a duplicate `(template_key, channel, entity_ref)`; never a client error. |
| Foreign keys on master data | Master data is deactivated, never deleted. A row in use stays attached to schools, teachers and requirements. Do not cascade a teacher/school/requirement with money or messages. |

### 13.3 Provider mapping

- Auth is local. Wrong email/password -> `401 INVALID_CREDENTIALS`; bad email/reset/invite token -> `400 AUTH_TOKEN_INVALID`/`AUTH_TOKEN_EXPIRED`; unverified email -> `403 EMAIL_NOT_VERIFIED`; suspended -> `403 ACCOUNT_SUSPENDED`; locked -> `429 ACCOUNT_LOCKED`. There is no auth provider error to map.
- Meta/Resend/S3: asynchronous. A provider failure updates the notification row to `failed` and does not fail the business action. There is no automatic cross-channel fallback and no `UPSTREAM_UNAVAILABLE` code; it was deliberately not added because no endpoint waits on those providers. Admin retry of an email failure is explicit through 10.11.
- Database: an unexpected constraint or connection failure is `500 INTERNAL_ERROR` with a request id; log the cause, never return it.

## 14. Field minimisation and exposure

Use allowlists, not blocklists. A new field is not exposed until this section names it.

### 14.1 Teacher-facing

Allowed: own User/session, own Teacher summary/detail, own requests (no school name before `joined`), own messages, own commissions, own invoices, own in-app notifications.

Not allowed: another teacher's data; the admin pool; school contact details before `joined`; school identity before `joined`; documents or verification history of anyone else; internal strike reasons or the identity of a reporting school; admin-only notes; commission/invoice data for another teacher.

The teacher may see their own `strike_count`, `is_banned`, warning notifications and ban effect. A no-show warning says what happened and the running count, never which school reported it. `teacher_joined_reveal` is the only teacher-facing template allowed to contain `school_name`; after `joined`, the teacher request projection may reveal the school name.

### 14.2 School-facing

Allowed: own School summary, own requirements, shared-stage pipeline cards, the candidate placement profile (name, photo, subjects, classes, districts, experience, salary expectation, verification status), interview details, the candidate thread, own messages and own in-app notifications.

Not allowed: any global teacher pool or search; teacher documents; teacher verification history; teacher strikes; teacher agreement terms; teacher contact details; any commission or invoice record; any other school's requirements, pipeline, messages or identity; the admin kanban.

A school sees a candidate only from `sent_to_school` onward and only on its own requirement. Another school's requirement or an out-of-stage candidate is `404`, not `403`. A blocked school keeps read access to its own data and is refused the enumerated writes in 7.10 with `409 SCHOOL_BLOCKED`.

### 14.3 Admin

Allowed: all teacher, school, requirement, pipeline, message, commission, invoice and template data, plus the admin-only filters and audit views. The admin delivery log and retry projection expose only 10.10's fields (never `to_address`, `payload` or provider bodies). Admin responses may include school names, teacher contact details, documents, verification history and strikes.

Admin-only data must not leak into teacher or school payloads through a shared serializer. Build separate projections; do not return an ORM row and hide fields in the client.

### 14.4 Public and internal

- Public: `GET /healthz`, the Meta challenge, the signed webhook, and the public auth endpoints in 1.4. No PII, no ids, no version/environment leakage.
- Internal: jobs and readiness. No teacher/school PII in the response. The `X-Internal-Token` is never returned or logged.
- Never expose: access/refresh tokens, OTP values, password hashes, JWT or cookie secrets, private storage keys to schools, agreement IP/user-agent, notification `to_address`/`payload` PII, stack traces, SQL, constraint names, provider bodies or internal file paths.

## 15. Rate limits

### 15.1 OTP

- 3 verify attempts per hour and 5 per day per mobile, shared by 4.3 verify and 4.4 resend.
- 60-second resend cooldown.
- Exceeding a limit invalidates the outstanding code and returns `429 RATE_LIMITED`.
- `Retry-After` should be set when the reset is known.
- The limits are computed from Postgres after the S-07 pre-launch migration adds `otp_logs.created_at`, `kind` and a `(user_id, created_at)` index. They are not edge/Redis limits, and OTP verification is not launch-ready until S-07 ships. See `docs/TECHNOLOGY.md` §25.3.

### 15.2 General API

Auth limits are defined in 15.4. For legacy business routes, v2.9 does not define per-endpoint business rate limits beyond OTP. Apply deployment-level edge limits if needed and return the registered `429 RATE_LIMITED`; do not invent a new 429 code or a per-route counter without a decision.

### 15.4 Auth

- Login: 10 attempts per 15 minutes per IP and per email; five failed password attempts for one account lock it for 15 minutes (`429 ACCOUNT_LOCKED`).
- Register: 5 per hour per IP.
- Refresh: 60 per hour per session family.
- Verify email resend and forgot password: 3 per hour per email.
- Verify-email, reset-password and invite accept: 10 attempts per hour per IP.
- Change password: 5 per hour per user.
- Login and password errors are generic; responses never confirm whether an email or password exists.
- Auth limits are application-level and, where a counter is durable, Postgres-backed. They do not depend on the notification provider.

### 15.3 Webhooks and internal routes

- Meta may retry; the webhook is idempotent by provider event id. Do not rate-limit a valid Meta retry into a permanent failure; a bad signature is `403` before any work.
- Internal jobs are called by cron with `X-Internal-Token`; they are not user-facing and have no per-user limit.
- Auth rate limits are application-level; enforce them at the API edge and in Postgres where documented. Do not rely on a provider.

## 16. Source conflicts, schema gaps and open decisions

### 16.1 Source conflicts and contract additions

| Item | Resolution |
| --- | --- |
| API v2.9 leaves many success bodies unspecified. | This document defines minimal bodies per endpoint. The routes, guards and error codes are unchanged. |
| API 4.2 names `qualification_ids`; the schema stores per-qualification detail. | The wire shape is a `qualifications` array carrying the id plus optional detail; an id-only object is valid. |
| `personal_note` has no column. | Render it into `teacher_new_request`; do not persist it as a separate field. An optional `messages` row is a contract addition, not a schema column. |
| Interview `notes` and completion `feedback` lacked columns. | Resolved by `20261223100000_pipeline_notes_history_notifications`: nullable `requirement_teachers.interview_notes` and `interview_feedback` columns. 8.17 stores notes; 8.18 stores feedback for both selected and rejected results and also puts rejection feedback in `reason`. School/admin cards expose both; teacher projections do not. |
| API says teacher response notifies the school, but the school scope rule hides the candidate before `send_to_school`. | 8.5 notifies the admin only; 8.12 is the first school notification. The source sentence is treated as applying to the interview response after the candidate is shared. |
| API says `send_to_school` notifies the teacher, but v8 has no teacher-facing template for that stage. | Enqueue `school_candidate_sent` to the school only; the teacher sees the stage in 8.3/8.4. Do not invent a template. |
| 8.21 said the school receives the new Commission summary, but a school has no commission permission. | Return the Pipeline card plus `{ commission_created: true, commission_status: "pending" }`; no rate, amount, payer or invoice data. Full commission stays admin/teacher only. |
| `SCHOOL_BLOCKED` is not assigned to the admin `send_to_school` action. | Do not add an unregistered code. A blocked but approved school can be handed a candidate and then cannot act; this is a source gap. |
| Approve/reject a non-pending teacher has no dedicated code. | Document a `409` state conflict; do not repurpose `TEACHER_NOT_APPROVED` or `INVALID_STAGE_TRANSITION`. |
| Ban duration is not specified in v2.9 and is not a request field. | The account stays suspended until an admin unbans it. There is no provider ban and no duration field. |
| Source says admin rejections use the same columns with `reason_source = 'admin'` via 8.9/our 8.22, but 8.22 accepts only `status` and does not write `reason` or `reason_source`. | 8.22 can set `status = 'rejected'`; the admin reason is logged, not persisted. Adding a reason field would be a contract addition and is not made here. |
| PRD ADM-3 says an admin can add a teacher to a requirement pool as `sourced`, but no API route creates a `sourced` row; 8.1 creates `sent` directly. | Do not invent a route. `sourced` is an optional schema state with no send path; use 8.1 to send. A pool action needs a contract decision. |
| `BUSINESS_RULES` 3.7/11.1 and API 9.15 say the replacement teacher carries no new commission, but 8.21 creates a commission for every `final_selected -> joined` row. | Unresolved. Do not implement replacement-specific commission suppression until decided; 8.21 remains unconditional. Flagged in `PIPELINE.md` 14. |
| 8.16 says any shared-stage row may be rejected, and the shared set includes `joined`; post-join departure is defined on the commission. | Treat `joined` as terminal for 8.16; do not reject a joined row. A post-join exit uses 9.15. Needs confirmation. |
| 8.15 and 8.19 promise notifications. | Resolved by `20261223100000_pipeline_notes_history_notifications`: 8.15 enqueues `teacher_selected` (email + in-app to the teacher, no school name) and 8.19 enqueues `admin_interview_no_show` (email + in-app, one row per active admin). Neither has a WhatsApp template. 8.6's interview acceptance/decline is resolved by `school_interview_response` (email + in-app to the school user only). |
| 8.12 re-checks school and teacher approval but not `requirements.status = 'open'`; a requirement closed after YES can still be shared. | Follow 8.12 as written; closing a requirement does not cancel existing rows. Re-checking is a contract change; flag for confirmation. |
| School verification promises an audit trail; v9 had no actor/reason columns or history table. | Resolved: 7.9 writes `school_verification_history` with actor, previous/new status, reason and timestamp; S-12 is closed. |
| Invoice cancellation promises an audit trail; v9 has only `cancel_reason`. | Log actor/timestamp to the application log. This is S-11. |
| Cancelling an invoice leaves the commission state undefined in v9. | The contract returns the commission to `confirmed` and clears `invoiced_at`; this makes re-invoicing and 9.16 possible. |
| Cancelling an invoiced commission with no first salary would leave an active invoice. | The contract cancels the active invoice in the same transaction, clears `invoiced_at`, then cancels the commission. |
| Health endpoints could use the envelope or a bare object. | They use the success envelope; the Meta challenge is raw text and the webhook acknowledgement is a small JSON object. |
| `notification_logs.to_address` is NOT NULL for `in_app`. | Convention: `to_address` is the recipient `users.id` as text. This is S-34. |
| Message and personal-note lengths are not specified. | Contract additions: message max 2,000 characters; personal note max 1,000. |
| `last_daily_job_at` has no jobs table. | Read it from the scheduler's run record or metrics store; do not invent a table. |
| `mark-teacher-left` has no departure-date column. | Use the current date for the 30-day window and record `months_retained` as supplied; a historical late entry needs an explicit correction. |
| `teacher_joined` and `teacher_joined_reveal` are easy to confuse. | `teacher_joined` is admin-facing and has no school name; `teacher_joined_reveal` is teacher-facing and is the only teacher template allowed to reveal the school. |
| `INVOICE_ALREADY_EXISTS` and `INVOICE_EXISTS` look like duplicates. | `INVOICE_ALREADY_EXISTS` refuses a second create; `INVOICE_EXISTS` refuses to cancel a commission with a live invoice and carries the invoice identifiers. |
| `users.is_banned` is named by the PRD but absent from v9. | Use `users.account_status = 'suspended'`, `teachers.is_banned` and session revocation. Do not write a non-existent column. |
| `source_count` and `strike_count` have no triggers. | Increment atomically in the service; the counters are denormalised. |
| `stage_history` is not stored; admin resync history is stored separately. | Synthesise `stage_history` from surviving timestamps; do not claim a complete audit trail. Expose persisted `status_history` on admin cards, newest-first. |
| `storage_key` vs `teacher_documents.file_url`. | Store the private object key in `file_url`; mint presigned URLs at read time; never store a public URL. |
| Email verification sets `users.account_status = 'active'`; school completion and teacher approval do not. | The school writes only its profile after activation; teacher approval makes the teacher requestable, while the auth account state is separate. |
| PRD says a teacher account is usable after email confirmation. | The custom-auth migration closes this: 4.10 sets `users.email_verified_at`, 4.7 refuses an unverified email, and local account state is now an HTTP gate. |
| The v2.9 `SCHOOL_BLOCKED` list does not include school profile update/complete (5.8/5.9). | Follow the enumerated list: those profile writes remain allowed while blocked; requirement creation, sourcing and pipeline writes are refused. |
| API v2.9 contains `POST /v1/auth/bootstrap`, `POST /v1/admin/teachers/{id}/suspend` and `GET /v1/school/commissions`. | Retired with the custom-auth and teacher-paid model: bootstrap is replaced by 4.1 registration and 4.5 invites; suspend is folded into 4.6 ban/unban; school commissions are removed because the school has no commission read. |
| Dynamic admin roles, Team & Access, audit log and admin message inbox were not in v2.9. | Added by `20261226100000_admin_rbac_audit` and endpoints 139-157: `admin_roles`, `admin_role_permissions`, `admin_audit_logs`, admin profile/lifecycle columns, fixed `team_access`/`audit_log` capabilities and 18 page keys. Owner is seeded as a permanent built-in role; Admin is seeded with all pages plus fixed capabilities. See 7.15-7.16, 8.23-8.24 and `docs/PERMISSIONS.md` §2.8-2.10. |
| Admin invite/accept needed profile and mobile for team identity. | 4.5 now requires `full_name` and unique `mobile` with `admin_role_id`; 4.15 accepts required-when-missing `full_name` and `mobile`, returns `400 VALIDATION_ERROR` for an in-use mobile, and bumps `access_version`. Legacy admins with incomplete profile may remain active. |

### 16.2 Schema gaps (S-01–S-34)

The full descriptions and recommended migrations are in `SCHEMA.md` section 18. API handling:

| ID | API impact and handling |
| --- | --- |
| S-01 | Nullable status/type columns. Service must always write an explicit value; do not rely on CHECK to reject NULL. |
| S-02 | No `users.is_banned`. Use `users.account_status`, `teachers.is_banned` and session revocation; never add a phantom field. |
| S-03 | `agreement_acceptance_id` nullable and not teacher-checked. Service requires it at 8.21 and verifies it belongs to the teacher and matches the rate. |
| S-04 | Nullable pipeline FKs. Service requires both ids; do not create orphan rows. |
| S-05 | Nullable requirement core. 6.1 requires school/subject/class/district; service validates. |
| S-06 | `file_url` vs `storage_key`. Wire field is `storage_key`; persist the private key; never a public URL. |
| S-07 | OTP table in v9 lacks `created_at`, stores plaintext, no index. The approved S-07 pre-launch migration adds `created_at`, `kind`, `otp_hash` and `(user_id, created_at)` with 48-hour retention; OTP verification is launch-gated until it ships. |
| S-08 | No notification processing lock in v9. The approved S-08 pre-launch migration adds `locked_until` plus claimable-row and `provider_ref` indexes; workers use the lease. |
| S-09 | No Meta `language`/`category`/components. WhatsApp go-live is blocked on a migration; do not invent fields. |
| S-10 | No `notification_logs(user_id, created_at)` index. History may scan; performance gap. |
| S-11 | Invoice cancellation lacks actor/timestamp. Log to the application log; only `cancel_reason` persists. |
| S-12 | Closed. School verification persists actor, reason, previous/new status and timestamp in `school_verification_history`; `schools` also carries `submitted_at`, `verification_required` and `rejection_reason`. |
| S-13 | Template approval lacks `reviewed_by`. Log the reviewer; `reviewed_at` persists. |
| S-14 | `platform_settings` does not enforce the 30–50 band or INR 6,000 floor. 5.23 service-validates; the DB is not the gate. |
| S-15 | No CHECK tying commission status to eligibility/invoice; `commission_eligible` can be NULL. 9.5/9.14 service-validate; treat NULL as false. |
| S-16 | `min_commission` nullable, no floor/formula/cancel checks. 8.21/9.16 service-enforce; keep one formula function. |
| S-17 | No `due_date >= issued_at`, no teacher/amount check on invoices. 9.8 service-validates due date and copies amount/teacher from the commission. |
| S-18 | `teacher_strikes` allows NULL actor for any type; no pipeline FK; counter not synced. Only `no_show` may have NULL `added_by`; increment atomically; do not duplicate no-show. |
| S-19 | Agreement snapshot nullable; floor not checked. 5.22 writes the snapshot and service-validates the floor/rate. |
| S-20 | Messages mostly nullable; requirement FK has no cascade. Service requires thread fields; do not hard-delete a requirement with messages. |
| S-21 | Missing indexes. Performance gap; do not change the contract. |
| S-22 | No CHECK tying teacher approval/ban evidence. 7.3–7.6 and 4.6 write consistently; service enforces. |
| S-23 | Nullable teacher FKs on documents/qualifications/history. Service requires the teacher; no orphan rows. |
| S-24 | Reference-data names are not database-unique; `is_active`/`display_order` are service-managed. 5.15/5.16 check names case-insensitively; deactivate instead of delete. |
| S-25 | Email case/mobile format not enforced. Normalise at sign-up/update; service validates the 10-digit mobile. |
| S-26 | No GST-compliant invoice fields. D2; do not issue a real tax invoice until resolved. |
| S-27 | No credit-note/refund table. A paid invoice cannot be reversed by 9.13; use the manual accounting process. |
| S-28 | Resolved for in-app read state by `20261225130000_notification_history_read_state`: `notification_logs.read_at` records read/unread and 10.1 returns `read_at`/`unread_count`; 10.1a/10.1b set it. `delivered_at` and `dismissed_at` remain absent; a `delivered` row has no distinct delivery timestamp. |
| S-29 | Resolved for admin actions by `admin_audit_logs` (`20261226100000_admin_rbac_audit`), including school block and requirement status changes, with 2-year retention and redaction. Legacy `schools`/`requirements` actor columns remain absent; history lives in the audit log, not on those tables. |
| S-30 | No pipeline `updated_at` and no full transition history. `stage_history` is synthesised; 8.22 records admin resync changes in `pipeline_status_history` and logs the attempt. |
| S-31 | `commissions`/`invoices` `updated_at` nullable, no trigger. Service sets it on every update. |
| S-32 | No salary/seat positivity or min<=max checks. 6.1 service-validates. |
| S-33 | No `issued_by`/`created_by`. Invoice/commission creation is system-generated; document the decision. |
| S-34 | `to_address` NOT NULL for in_app. Use the recipient `users.id` as text. |

### 16.3 Open decisions

| ID | Status | API consequence |
| --- | --- | --- |
| D2 — GST/TDS/withholding | Open; blocks the first real invoice | `tax_treatment` stays null; the invoice is a billing record, not a GST-compliant tax invoice. |
| D10 — INR 6,000 floor as a % cap | Open | The current floor is flat; a percentage cap needs service logic and possibly a new column. |
| S-02 — ban flag | Closed by A13 | Custom auth uses `users.account_status = 'suspended'` plus session revocation. There is no external auth-provider ban. |
| S-03 — acceptance evidence | Open | Backfill/`NOT NULL`/teacher consistency; the service already requires the acceptance. |
| S-06 — document storage | Open | Rename/add `storage_key`; the wire contract already uses it. |
| S-11/S-13 — audit actors | Open | Add invoice cancellation actor and template reviewer, or keep application-log audit. S-12 is closed by school verification history. |

D6 (OTP rate-limit enforcement), D9 (notification drain location) and S-07 (OTP storage) are closed by the approved blueprint. S-07 remains a required pre-launch migration in `docs/TECHNOLOGY.md` §25.3. S-08 is covered by the notification-management migration (`locked_until`, claimable/provider/user/admin indexes). `20261223090000_email_delivery_settings` adds the singleton provider table, and the later requirement-option, notification-read-state and admin RBAC/audit migrations bring the target to 46 tables; S-08 and notification management introduce no remaining schema gap.

## 17. Pins, references and changelog

### 17.1 Source pins

| Source | Version | Role |
| --- | --- | --- |
| `API_SPECIFICATION` (retired 2026-11-30) | v2.9 | Legacy route and guard source; fully reconciled into this document. |
| `docs/API_ERROR_SPECIFICATION.md` | v2.14 | Envelope, error registry and guard order; custom-auth, legal, onboarding, school-verification, master-data, PIN, notification-management, email-delivery, requirement-master-option, experience-band, notification-history and admin RBAC alignment. |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 | Schema baseline; source of the initial Prisma migration. |
| `apps/api/prisma/migrations/0004_signup_consents/migration.sql` | - | Legal documents and per-user consent evidence; placeholder terms/privacy rows. |
| `apps/api/prisma/migrations/0005_auth_verify_email_copy/migration.sql` | - | Updates the email-verification copy only; no schema or row-count change. |
| `apps/api/prisma/migrations/0006_s07_otp/migration.sql` | - | Replaces plaintext OTP storage with salted hashes and adds OTP event metadata. |
| `apps/api/prisma/migrations/0007_auth_rate_events/migration.sql` | - | Adds the Postgres-backed auth rate-limit event table. |
| `apps/api/prisma/migrations/0008_onboarding_improvements/migration.sql` | applied | Pending mobile, document metadata/current row, onboarding events and approval-result templates. |
| `apps/api/prisma/seed.sql` | v8 | Baseline reference data: 15 template keys / 40 rows. The auth and onboarding migrations add 5 keys / 7 rows, school verification adds 2 / 3, school interview response adds 1 / 2, and `20261223100000_pipeline_notes_history_notifications` adds 2 / 4, for 25 keys / 56 rows. |
| `apps/api/prisma/migrations/20261226100000_admin_rbac_audit/migration.sql` | applied | Dynamic admin roles/permissions, audit log, admin profile/lifecycle columns, seeded Owner and Admin roles, and backfill of existing admins to Admin. Adds 3 tables (46 total); no template rows changed. |
| `docs/PRD.md` | v1.7 | Product intent and NFRs. |
| `docs/BUSINESS_RULES.md` | v1.4 | Pipeline, commission, strike and replacement rules. |
| `docs/ADMIN_SOP.md` | v1.8 | Operator remedies, Team & Access/audit/inbox operations and daily checks. |
| `docs/TECHNOLOGY.md` | v1.6 | Approved build blueprint and schema authority. |
| `SYSTEM_ARCHITECTURE.md` | v1.1 | Superseded on 2026-11-24; historical. |
| `docs/SCHEMA.md` | v1.14 | Table shape, S-IDs and schema gaps (46 tables). |
| `docs/DECISIONS.md` | v1.13 | Decision register (including A25 dynamic admin RBAC, audit retention and shared admin inbox). |
| `docs/PERMISSIONS.md` | v1.14 | Access-control specification, dynamic admin RBAC and 157-endpoint-id permission matrix (156 live). |
| `docs/PIPELINE.md` | v1.5 | Pipeline state model, transition matrix and resync history. |
| `docs/JOBS.md` | v1.8 | Scheduled jobs, outbox drain, email provider runtime resolution, webhook processing, audit retention and health reference. |
| `docs/MESSAGES.md` | v1.11 | Message templates, channel presence, role settings and content rules (25 keys / 56 rows). |
| `docs/SCREENS.md` | v2.6 | Screen inventory, navigation and screen-to-API mapping (Team & Access, Audit Log, admin inbox and permission-aware admin shell). |
| `docs/UI_DESIGN.md` | v2.2 | Visual system, component rules and interaction standards. |
| `docs/API.md` | v1.14 | This contract. |


### 17.2 Changelog

**v1.14 - 2026-12-26 (dynamic admin RBAC, Team & Access, audit log and admin inbox)**

- Added migration `20261226100000_admin_rbac_audit`: `admin_roles`, `admin_role_permissions`, `admin_audit_logs`; admin columns `full_name`, `admin_role_id`, `member_status`, `must_change_password`, `access_version`, `revoked_at`; seeded permanent Owner and built-in Admin roles; existing admins backfilled to Admin. Schema target is 46 tables; templates remain 25 keys / 56 rows.
- Added endpoints 139-153 (7.15 Team & Access members/roles), 154-155 (7.16 audit log) and 156-157 (8.23-8.24 admin message inbox). Total is 157 endpoint ids (156 live; endpoint 23 reserved). Added 7 active error codes: `PASSWORD_CHANGE_REQUIRED`, `ROLE_NAME_EXISTS`, `ROLE_IN_USE`, `ROLE_ARCHIVED`, `LAST_OWNER_REQUIRED`, `SELF_ACTION_NOT_ALLOWED`, `INVALID_MEMBER_TRANSITION`; registry is 101 codes (97 active, 4 inactive).
- Admin pages use 18 page-level permissions plus fixed `team_access` and `audit_log` capabilities. 2.10 maps every admin surface; pending-only roles are strictly scoped and non-pending teacher targets return `404 NOT_FOUND`. JWT carries `av`; admin session, forced password change, role/capability and visibility guards are in 12.1.
- 4.5 invite requires `full_name`, unique `mobile` and `admin_role_id`. 4.15 accepts `full_name`/`mobile` when missing, returns `400 VALIDATION_ERROR` for an in-use mobile, and bumps `access_version`. Admin GET routes 7.1-7.14, 8.1-8.2, 8.8-8.12, 8.22-8.24, 9.x, 10.x and 5.15-5.23 are permission-gated per 2.10.
- Admin writes and sensitive reads are recorded in `admin_audit_logs` with redacted payloads and 2-year retention (`audit_logs_purged` daily job); generic fallback covers admin mutations outside auth/own notifications/audit routes. Admin inbox lists existing threads only, returns each thread's `requirement_teacher_id` (nullable) so candidate threads can be opened with 8.9/8.24, uses shared admin unread state and explicit thread/message mark-seen.
- `ADMIN_OWNER_EMAIL` startup guard ensures at least one active Owner or fails loudly; `admin:assign-owner` script supports explicit promotion.

**v1.13 - 2026-12-25 (notification history content, deep links and read state)**

- Added migration `20261225130000_notification_history_read_state`: nullable `notification_logs.read_at`. No new table, template, error code or role.
- 10.1 now returns eligible own in-app rows as rendered `title`/`body` plus an allowlisted relative `deep_link`, `status`, `sent_at`, `created_at`, `read_at`, `pagination` and total `unread_count`. Raw `payload`, `to_address`, provider fields and `otp_verification` rows are excluded.
- Added `PATCH /v1/notifications/{id}/read` (137) and `POST /v1/notifications/read-all` (138). Both are own-history read-state writes, idempotent and allowed for blocked schools; non-owned or ineligible ids return `404 NOT_FOUND`.
- Deep links are derived server-side from existing role routes only: teacher `/teacher/requests/{requirement_teacher_id}` and `/teacher/profile`; school `/school/requirements/{requirement_id}/candidates/{requirement_teacher_id}` and `/school/profile`; otherwise `null`. Missing routes never become links.
- Total is 138 endpoint ids (137 live; endpoint 23 reserved). Schema target remains 43 tables; notification templates remain 25 keys / 56 rows.

**v1.12 - 2026-12-25 (experience month bands and multi-district teacher filters)**

- Added `experience_levels.min_months` (nullable, unique, non-negative check) and migration `20261225120000_experience_level_ranges`. Active configured levels define month bands using stored `teachers.experience_months`; the next higher configured start is the exclusive upper bound.
- Replaced active seed defaults with `Fresher (less than 1 year)` (0), `1–2 years` (12), `2–3 years` (24), `3–4 years` (36), `4–5 years` (48) and `5+ years` (60). Legacy `Fresher`, `0–2 years`, `2–5 years` and other active unconfigured rows are deactivated without rewriting requirement snapshots; existing `5+ years` is configured at 60.
- Admin master experience-level create/update accepts `min_months` 0-1200; creation and reactivation of an unconfigured level require it and duplicate starts return `400 VALIDATION_ERROR` on `min_months`. Inactive unconfigured levels remain editable while inactive.
- `GET /v1/admin/teachers` adds `experience_level_id` (active configured level only; null `experience_months` excluded) and repeatable `district_ids` (1-100 unique, state-scoped when combined with `state_id`; `district_ids` wins if `district_id` is also supplied). No endpoint, permission, error code or template changed; total remains 136 endpoint ids (135 live).

**v1.11 - 2026-12-25 (admin-managed requirement options)**

- Added public active reads `GET /v1/master/hiring-types` (135) and `GET /v1/master/experience-levels` (136), ordered by `display_order` then `name`.
- Extended admin master data with `hiring_type` and `experience_level` types: list, filter, create, update/deactivate. Renaming either type updates matching `requirements.hiring_type` / `requirements.experience_required` snapshots in the same transaction; deactivation hides the option from new selections but leaves existing requirements unchanged.
- 6.1/6.4 now require `experience_required` (active `experience_levels.name`, max 200) and `hiring_type` (active `hiring_types.name`, max 100); missing or unknown options return `400 VALIDATION_ERROR` field issues. On update, an unchanged saved value is accepted even when that option is inactive.
- Added migration `20261225100000_requirement_master_options` and seed defaults: hiring types `Full time`, `Part time`, `Contract`, `Visiting`; experience levels `Fresher`, `0–2 years`, `2–5 years`, `5+ years`. Existing `2 years` maps to `2–5 years`; legacy hiring-type snapshots are canonicalised to master names and unknown distinct values are added as active options.
- Schema target is 43 tables; no notification template, error code or role changed. Total is 136 endpoint ids (135 live; endpoint 23 reserved).

**v1.10 - 2026-12-24 (strict single-request rule)**

- 8.1 now allows at most one `requirement_teachers` row per `(requirement, teacher)` pair for its lifetime. Any existing row, including `rejected`, `expired` and `joined`, is never reused, updated or re-sent and returns `409 ALREADY_REQUESTED`; success is always `201`. The duplicate and any-status row guard runs before body validation, and concurrent duplicate sends map to `ALREADY_REQUESTED` without a second row, source counter increment or notification.
- A replacement for a departed or declined teacher must be a different approved teacher with no existing row for the requirement. No endpoint, error code, schema change or notification template was added.

**v1.9 - 2026-12-23 (pipeline notes, feedback, resync history and notifications)**

- Added nullable `requirement_teachers.interview_notes` and `interview_feedback`; 8.17 persists optional scheduling `notes`, 8.18 persists optional `feedback` for both selected and rejected outcomes (rejections also retain it in `reason`). School pipeline cards, school candidate detail and admin request cards expose both fields; teacher projections do not.
- Added `pipeline_status_history` and `AdminRequestCard.status_history` newest-first entries `{ previous_status, new_status, changed_by, created_at }`; 8.22 writes one row only when the status actually changes and passes the authenticated admin id as `changed_by`. `stage_history` remains synthesised.
- 8.15 now enqueues `teacher_selected` (email + in-app to the teacher, no school name, `entity_ref = <requirement_teacher_id>`); 8.19 now enqueues `admin_interview_no_show` (email + in-app, one row per active admin, `entity_ref = <requirement_teacher_id>:no_show:<admin_id>`, may name the school). No WhatsApp templates were added and no automatic fallback exists.
- Added `20261223100000_pipeline_notes_history_notifications`; template inventory is 25 keys / 56 rows (11 WhatsApp, 24 email, 21 in-app) and schema target is 41 tables. No endpoint id, route, guard, error code or transition was added.

**v1.8 - 2026-12-23 (email delivery settings)**

- Added admin-only global email delivery settings `GET /v1/admin/email-delivery-settings` (133) and `PUT /v1/admin/email-delivery-settings` (134) backed by singleton `email_delivery_settings`: one active `resend` or `ses` provider, shared From address, encrypted credentials and masked reads. No credential is ever returned.
- Added `email_provider` (`resend` or `ses`) and `email_credential_source`/`email_delivery_source` projection rules for environment fallback; an incomplete SES configuration is not configured.
- Outbox email delivery resolves active settings at runtime, makes no provider call and leaves email rows `pending` when the active provider is unconfigured, and never falls back to the other provider or channel. Provider switch does not requeue failed rows; pending rows and manual retries use the active provider. Outbox worker always starts.
- Added `email_delivery_settings` target (40 tables) and migration `20261223090000_email_delivery_settings`; no template row or error code changed. Total is 134 endpoint ids (133 live; endpoint 23 is reserved) and 50 codes (46 active).

**v1.7 - 2026-12-22 (notification management)**

- Added admin-only role channel settings `GET /v1/admin/notification-settings` (129) and `PUT /v1/admin/notification-settings/{role}` (130) backed by `notification_channel_settings` seeded for `admin`, `teacher`, `school` × `email`, `in_app`, `whatsapp` (nine enabled rows). Five protected keys ignore settings.
- Added admin redacted delivery log `GET /v1/admin/notifications` (131) and same-row email-only retry `POST /v1/admin/notifications/{id}/retry` (132); `can_retry` reflects retryable failed/cancelled email rows; projection never includes `to_address`, `payload`, template body or provider bodies.
- Added `NOTIFICATION_NOT_RETRYABLE` (409) and documented `ONBOARDING_INCOMPLETE` in error restatement; registry is 50 codes (46 active). Worker cancels disabled pending rows with `Channel disabled for role.`, never auto-falls back, and S-08 schema changes are included in the notification-management migration. Total is 132 endpoint ids (131 live; endpoint 23 is reserved).
- `docs/API_ERROR_SPECIFICATION.md` v2.9 aligns the previously missing `ONBOARDING_INCOMPLETE` and adds `NOTIFICATION_NOT_RETRYABLE`; counts reconcile to 50/46.

**v1.6 - 2026-12-22 (8.6 school interview response)**

- 8.6 accept/decline now enqueues `school_interview_response` to the school user on email and in-app (`entity_ref = <requirement_teacher_id>:interview:<accepted|declined>`). The school is notified, not the admin; the template is one per response value and repeated identical responses are idempotent. Email is skipped if the school user has no email; in-app is unconditional.
- Added `GET /v1/school/requirements/{id}/messages` (endpoint 128): requirement-level notes visible to the caller's own school (addressed to school or authored by the school), excluding candidate threads. Blocked schools keep read access; unsubmitted schools receive `409 ONBOARDING_INCOMPLETE`. Total is 128 endpoint ids (127 live; endpoint 23 is reserved) and 47 codes.
- `AdminRequestCard` now includes `stage_history`, synthesised from surviving timestamps using shared stages only.

**v1.5 - 2026-12-06 (admin master filters)**

- Added 5.15b (endpoint 124) per-type server-side search, status, district state, qualification category and offset pagination with stable facets.
- Paginated 5.18 (endpoint 24) and added 5.18a (endpoint 125) grouped-by-class mappings; `total` counts classes for the grouped read and mappings for the flat read.
- Fixed page size at a default of 50 and a maximum of 100. Invalid filters return `400 VALIDATION_ERROR`; empty results return an empty page. Total is 125 endpoint ids (124 live; 23 is reserved) and 47 codes.

**v1.4 - 2026-12-06 (admin master data)**

- Added `boards` and `school_types` reference tables and active/order flags on states, districts, subjects, classes and qualifications.
- Added public active reads 5.14a/5.14b (endpoints 121-122) and admin master listing 5.15a (endpoint 123).
- 5.15/5.16 accept `board`, `school_type`, `is_active` and `display_order`; names are unique per list; master rows are deactivated, not deleted.
- School profile writes accept `board_id`/`school_type_id`; the School summary returns the ids and keeps the legacy text display caches.
- Renaming a board or school type cascades the denormalised school display cache. Total is 123 endpoint ids (122 live; 23 is reserved) and 47 codes.

**v1.3 - 2026-12-06 (school onboarding and verification gate)**

- Added 5.29-5.37 (endpoints 112-120): school contact phone OTP, contact email verification, optional school document upload/list/preview/remove, and admin/school preview.
- Added `draft` requirement status, draft-until-approved rules, explicit publish and `409 SCHOOL_NOT_VERIFIED` on 6.1/6.4/6.5.
- Added `schools.onboarding_version`, `verification_required`, `submitted_at`, `rejection_reason`, `updated_at` and verified-contact state to the School summary.
- Defined `onboarding_version = 2` critical-edit re-review, contact verification and optional document checklist; `onboarding_version = 1` schools are grandfathered.
- Added `school_verification_history`; 7.9 now persists actor, reason, previous/new status and timestamp. S-12 is closed.
- Added `admin_school_submitted` and `school_contact_verify`; template target is 22 keys / 50 rows. Total is 120 operations and 47 codes.

**v1.2 - 2026-12-06 (exact class-subject pairs)**

- Teacher summaries now return `class_subjects`; 5.3 requires at least one pair and no longer accepts `subject_ids`/`class_ids`.
- 7.6 accepts optional `class_subjects`; 7.1 matches the exact pair when both `class_id` and `subject_id` are supplied.
- `teacher_class_subjects` is the source of truth; `teacher_subjects` and `teacher_classes` are derived unions. No operation or error code was added; total remains 111 operations and 47 codes.

**v1.1 — 2026-12-05 (onboarding completion and review loop)**

- Added verified mobile change (4.17) and pending-number handling in 4.3/4.4.
- Added teacher document list and preview (5.25, 5.26), document metadata and replace semantics in 5.5/5.6.
- Added server-side pending queue filters, contact/rejection fields, bulk decisions and admin document preview (7.1, 7.2, 7.12, 7.13).
- Added onboarding events and funnel counts (5.27, 7.14) and the `onboarding_events` table.
- Added `teacher_approved` and `teacher_rejected` email + in_app templates; target is 20 keys / 47 rows.
- Required all base fields except `about` and at least one qualification before 5.7; resubmission clears `rejection_reason`.
- Added a teacher-readable class-subject reference read (5.28) for class-first onboarding.
- Total is 111 operations. `PERMISSIONS.md` v1.4 and `MESSAGES.md` v1.2 are updated with the new routes, permission matrix and template copy.

**v1.0 — 2026-12-01 (signup and legal consent)**

- Registration is role-specific: `full_name` for teachers; `school_name` and `contact_person` for schools.
- Added required `consents.terms_version` and `consents.privacy_version`; registration writes `user_consents` rows.
- Added `GET /v1/legal/current` (endpoint 103) and `legal_documents`; total is 103 operations.
- Email verification now activates the account and signs the teacher or school in automatically.
- Added `LEGAL_VERSION_OUTDATED` (409); registry is 47 codes (43 active, 3 retired, 1 removed).

**v1.0 — 2026-11-30 (custom auth)**

- Replaced Supabase Auth with application-owned email/password auth: 102 operations, 15 auth operations, endpoint 1 changed to `POST /v1/auth/register`, and endpoints 94-102 appended.
- Added JWT access tokens, rotating refresh sessions, email verification, password reset, change password, admin invite accept, resend verification and forgot password.
- Added `auth_sessions` and `auth_tokens`; removed `users.auth_user_id`; added password/verification/lockout timestamps.
- Added `EMAIL_NOT_VERIFIED`, `ACCOUNT_SUSPENDED`, `ACCOUNT_LOCKED`, `AUTH_TOKEN_INVALID` and `AUTH_TOKEN_EXPIRED`; retired `AUTH_PROVIDER_ERROR`. Registry is 46 codes (42 active, 3 retired, 1 removed).
- Ban, unban, admin invite, resend OTP and mobile verification now use local state and the notification outbox only.
- Auth emails use `auth_verify_email`, `auth_reset_password` and `auth_admin_invite`; no auth endpoint waits on Resend.

- Retired `API_SPECIFICATION.txt` v2.9 on 2026-11-30 after a full route/error audit; no route, code or payload changed. Source-only `bootstrap`, teacher `suspend` and school-commission endpoints are recorded in §16.1.

**v1.0 — 2026-11-24**

- Initial complete API contract: 93 operations across auth, profile/master data, requirements, admin trust, sourcing/messaging, pipeline, commissions/invoices, notifications/webhooks and internal jobs/health.
- Closed error registry: 41 codes (38 active, 2 retired, 1 removed); no `422`; guard order fixed in §12.1.
- Defined canonical projections in §2.8 and the field-minimisation allowlists in §14.
- Resolved source conflicts in §0.3 and §16.1, including `users.is_banned`, school verification audit, `storage_key`/`file_url`, `personal_note`, interview feedback, OTP limits and webhook dedupe.
- Defined the invoice-cancel transition (`invoiced -> confirmed`, clear `invoiced_at`) and the commission-cancel ordering (`INVOICE_EXISTS` -> cancel invoice -> cancel commission).
- Documented the pipeline-history limitation: `stage_history` is synthesised, not a full audit trail.
- Recorded all S-01–S-34 schema gaps and the then-open D2/D6/D9/D10 decisions.
- Approval alignment 2026-11-24: Prisma Migrate owns go-forward schema with v9 as the baseline; `SYSTEM_ARCHITECTURE.md` v1.1 superseded; D6/D9 closed; S-07/S-08 defined as pre-launch migrations in `docs/TECHNOLOGY.md` §25.3; `docs/DECISIONS.md` added. No route, code or payload changed.
- Clarified 6.3-6.5: a cross-school requirement returns `404`, matching 12.1/14.2; `403` remains for a wrong role. This removes a contradictory `403` on 6.3; no permission or capability changed.
- Clarified 8.21: the school receives a non-financial commission acknowledgement, not the Commission summary. This enforces the existing no-school-commission rule; the commission amount/rate/payer stay admin/teacher only.
- Pinned `docs/PERMISSIONS.md` v1.0 as the access-control specification; it records the 93-operation matrix and the known banned-send, blocked-admin-send and AUTH-extra-permission gaps. No route or capability changed.
- Recorded pipeline source gaps in 16.1: no `sourced`-pool route, replacement-commission contradiction, joined-rejection ambiguity, unbacked pipeline notifications and 8.12's missing requirement-open recheck. No route, code or payload changed.
- Pinned `docs/PIPELINE.md` v1.0 as the pipeline state and transition reference. No route, code or payload changed.
- Pinned `docs/JOBS.md` v1.0 as the scheduled jobs, outbox drain, webhook processing and health reference. No route, code or payload changed.
- Pinned `docs/MESSAGES.md` v1.0 as the message template and channel reference. No route, code or payload changed.
- Pinned `docs/SCREENS.md` v1.0 as the screen inventory, navigation and screen-to-API reference. No route, code or payload changed.
- Pinned `docs/UI_DESIGN.md` v1.0 as the visual system and component-styling reference. No route, code or payload changed.
- Reconciled `NOTIFICATION_INTEGRATION.txt` v2.7 into `docs/MESSAGES.md` v1.1 and `docs/TECHNOLOGY.md`; the source was retired after approval. No route, code or payload changed.
- Reconciled `AUTH_ROLES_RBAC.txt` v2.7 into `docs/PERMISSIONS.md` v1.1; the source was retired after approval. No route, code or payload changed.

### 17.3 Sign-off

| Role | Name | Date |
| --- | --- | --- |
| Owner | [fill at sign-off] | — |
| Engineering | [fill at sign-off] | — |
| Product | [fill at sign-off] | — |
| Accountant (D2) | [fill at sign-off] | — |

The contract is not cleared for the first real invoice until D2 (GST/TDS) is decided. Everything else is implementable against the pinned sources, with the service-enforced gaps in §16.

