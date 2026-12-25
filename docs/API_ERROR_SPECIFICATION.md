# API ERROR & RESPONSE SPECIFICATION

Teacher-School Hiring Platform | RBMTutorHire

Version 2.14 | Status: ERROR CONTRACT CLOSED; ADMIN RBAC, TEAM & ACCESS, AUDIT AND INBOX ALIGNED 2026-12-26; NOTIFICATION HISTORY READ STATE ALIGNED 2026-12-25; EXPERIENCE MONTH BANDS ALIGNED 2026-12-25; REQUIREMENT MASTER OPTIONS ALIGNED 2026-12-25; STRICT SINGLE-REQUEST ALIGNED 2026-12-24; CUSTOM AUTH ALIGNED 2026-11-30; SIGNUP/LEGAL ALIGNED 2026-12-01; ONBOARDING ALIGNED 2026-12-05; SCHOOL VERIFICATION ALIGNED 2026-12-06; ADMIN MASTER DATA ALIGNED 2026-12-06; ADMIN MASTER FILTERS ALIGNED 2026-12-06; NOTIFICATION MANAGEMENT ALIGNED 2026-12-22. Routes and codes derive from `docs/API.md` v1.14, the sole API contract; `API_SPECIFICATION.txt` v2.9 was reconciled and retired on 2026-11-30. `apps/api/prisma/migrations/0001_baseline/migration.sql` v9 is the baseline, `docs/TECHNOLOGY.md` v1.6 is the approved blueprint, and `SYSTEM_ARCHITECTURE.md` v1.1 is superseded. Canonical registry `packages/contracts/src/error-codes.ts`: 101 codes (97 active, 4 inactive).

---

## 0. WHAT THIS DOCUMENT IS, AND WHAT IT IS NOT

This is a **machine-readable restatement of the error contract** owned by `docs/API.md` v1.14
§2.2 (envelope), §2.3 (statuses), §2.3a (request correlation), §3.11 (provider mapping),
§11 (code registry) and §11a (guard order).

At v1.0 this document had five gaps of its own — shapes the canonical spec never defined — all
marked `PROPOSED`. **They are now decided and merged into the retired API source at v2.8 and carried by `docs/API.md` v1.7.** This file
has no open items except one it is not permitted to close.

**It is the machine-readable restatement.** Where it and `docs/API.md` differ, `docs/API.md` wins.

### 0.1 Document set

| Document | Version | Status |
|---|---|---|
| `docs/API.md` | v1.14 | **AUTHORITATIVE for routes, guards, auth and codes.** 157 endpoint ids (156 live). |
| `docs/BUSINESS_RULES.md` | v1.4 | AUTHORITATIVE for *which* errors a rule raises. |
| `docs/PERMISSIONS.md` | v1.14 | AUTHORITATIVE for dynamic admin RBAC and who may trigger 403. |
| `docs/ADMIN_SOP.md` | v1.8 | AUTHORITATIVE for admin remedies. |
| `docs/PRD.md` | v1.7 | AUTHORITATIVE for the requirement a rule serves. |
| `docs/SCREENS.md` | v2.6 | AUTHORITATIVE for admin Team & Access, audit and inbox screens. |
| `docs/SCHEMA.md` | v1.14 | AUTHORITATIVE for the 46-table target schema. |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 | BASELINE where a CHECK is the enforcement point; Prisma Migrate owns go-forward schema. |
| `docs/TECHNOLOGY.md` | v1.6 | APPROVED build blueprint and schema authority. |
| `SYSTEM_ARCHITECTURE.md` | v1.1 | SUPERSEDED 2026-11-24; historical only. |
| `apps/api/prisma/seed.sql` | v8 | Template keys and seeded master data. |

### 0.2 The five gaps, and where each now lives

| # | Gap at v1.0 | Resolution | Now specified in |
|---|---|---|---|
| 1 | `"fields": []` with no element shape | **DECIDED** — `{ field, issue }`, all failing fields in one 400 | API §2.2 |
| 2 | No list/pagination response shape | **DECIDED** — `data = { items, pagination }` | API §2.2 |
| 3 | No 5xx codes registered at all | **DECIDED** — `INTERNAL_ERROR` (500) added; `UPSTREAM_UNAVAILABLE` **deliberately not added** | API §11 |
| 4 | `SCHOOL_BLOCKED` and `NOT_VERIFIED` had no raising endpoint | **DECIDED** — `SCHOOL_BLOCKED` assigned to the school writes; `NOT_VERIFIED` **retired** | API §8.0(c), §11 |
| 5 | No `request_id` anywhere | **DECIDED** — `X-Request-Id` on every response, plus in the error body on 500 | API §2.3a |

### 0.3 What was deliberately NOT changed

- **No business-rule `422`.** Business-rule violations are **409** (`INVALID_STAGE_TRANSITION`,
  `AGREEMENT_REQUIRED`, `SCHOOL_NOT_VERIFIED`, `COMMISSION_NOT_ELIGIBLE`). Do not "improve" a
  409 into a 422. The single 422 in the canonical registry is `MEDIA_TOO_LARGE`, raised only by
  the standalone WhatsApp module when an uploaded media file exceeds its size limit.
- **`COMMISSION_RANGE` stays 400**, not 409. §11 and §9.0 both said 400; v2.3 corrected it.
- **`DUPLICATE_INVOICE_NUMBER` stays RETIRED**, not deleted, so a v2.7 client still recognises it.
- **`PAYOUT_GUARD_BLOCKED` stays REMOVED.** No school receivable exists to guard.
- **`NOT_VERIFIED` is RETIRED, not deleted**, for the same compatibility reason.
- **Legacy business routes were not renumbered.** The custom-auth change adds 9 auth operations and changes endpoint 1 to `POST /v1/auth/register`; all other endpoint numbers are preserved. No business permission changed and no surviving code was renamed.

### 0.4 CHANGELOG

**v2.14 - admin RBAC, Team & Access, audit and inbox aligned 2026-12-26.** Re-pinned to API v1.14 (157 endpoint ids; 156 live), SCHEMA v1.14 (46 tables), PERMISSIONS v1.14, SCREENS v2.6, DECISIONS v1.13 (A25), TECHNOLOGY v1.6, JOBS v1.8 and ADMIN_SOP v1.8. Added 7 active codes: `PASSWORD_CHANGE_REQUIRED` (403), `ROLE_NAME_EXISTS` (409), `ROLE_IN_USE` (409), `ROLE_ARCHIVED` (409), `LAST_OWNER_REQUIRED` (409), `SELF_ACTION_NOT_ALLOWED` (409) and `INVALID_MEMBER_TRANSITION` (409). Guard order now covers stale admin sessions, forced password change and dynamic page/capability checks. Canonical registry corrected to **101 codes: 97 active, 4 inactive** (the prior 50/46 count restated only a subset and omitted the standalone WhatsApp module and admin codes; 4 inactive = 3 retired/removed plus `AUTH_PROVIDER_ERROR` per the shared catalog). Note: `AUTH_PROVIDER_ERROR` is inactive; `MEDIA_TOO_LARGE` is the single active 422.

**v2.13 - notification history read state aligned 2026-12-25.** Re-pinned to API v1.13 (138 endpoint ids; 137 live), SCHEMA v1.13 (43 tables), PERMISSIONS v1.13, DECISIONS v1.12 (A24), SCREENS v2.5 and MESSAGES v1.10. Invalid `page`/`limit` on 10.1 reuses `400 VALIDATION_ERROR`; malformed, non-owned or ineligible notification ids on 10.1a return `404 NOT_FOUND`; 10.1b is idempotent. No new error code: registry unchanged at 50 codes (46 active, 3 retired, 1 removed).

**v2.12 - experience month bands aligned 2026-12-25.** Re-pinned to API v1.12 (136 endpoint ids; 135 live), SCHEMA v1.12 (43 tables), PERMISSIONS v1.12 and DECISIONS v1.11 (A23). Creating an experience level or reactivating an unconfigured level without `min_months`, or supplying a start outside 0–1200 or duplicating an existing configured start, reuses `400 VALIDATION_ERROR` with a field-level `min_months` issue. Invalid `experience_level_id` and invalid or duplicate `district_ids` filters on 7.1 likewise reuse `400 VALIDATION_ERROR`; inactive levels, null teacher months and cross-state districts simply return no match or field failure rather than a new code. Registry unchanged: 50 codes (46 active, 3 retired, 1 removed).

**v2.11 - requirement master options aligned 2026-12-25.** Re-pinned to API v1.11 (136 endpoint ids; 135 live), SCHEMA v1.11 (43 tables), PERMISSIONS v1.11 and DECISIONS v1.10 (A22). Requirement create/update required hiring-type and experience-level validations reuse `400 VALIDATION_ERROR` with field-level `fields[]` issues; unknown/inactive options are field validation failures, not new codes. Public active-only reads are 135-136. Registry unchanged: 50 codes (46 active, 3 retired, 1 removed).

**v2.10 - strict single-request rule aligned 2026-12-24.** Re-pinned to API v1.10. `ALREADY_REQUESTED` now fires on 8.1 whenever any `requirement_teachers` row exists for the `(requirement, teacher)` pair, regardless of status, including rejected, expired and joined; rejected/expired rows are no longer re-sourced or reused. Registry unchanged: 50 codes (46 active, 3 retired, 1 removed).

**v2.9 - notification management aligned 2026-12-22.** Re-pinned to API v1.7 (132 endpoint ids; 131 live), SCHEMA v1.7 (39 tables), PERMISSIONS v1.8 and DECISIONS v1.8. Added `ONBOARDING_INCOMPLETE` (409), previously present in API but missing from this restatement, and `NOTIFICATION_NOT_RETRYABLE` (409) for 10.11. Removed automatic email fallback wording: role channel settings gate delivery, disabled pending rows are cancelled by the worker, and admin retry is email-only for the same row. Registry: 50 codes (46 active, 3 retired, 1 removed).

**v2.8 - PIN location errors aligned 2026-12-18.** Added `DISTRICT_NOT_LAUNCHED` (409) for 6.1/6.4/6.5 when publishing or moving an open requirement into a district with `is_launched = false`; draft saves stay allowed. 5.11a unknown PIN is `404 NOT_FOUND`; 6.1/6.4 unknown PIN is `400 VALIDATION_ERROR` on field `pincode`. Registry: 48 codes (44 active, 3 retired, 1 removed).

**v2.7 - admin master filters aligned 2026-12-06.** Re-pinned to API v1.5 (125 endpoint ids; 124 live), SCHEMA v1.6 (38 tables) and PERMISSIONS v1.7. Invalid filters return 400 `VALIDATION_ERROR` with field issues; empty and beyond-last pages return 200. No new error code. Registry unchanged: 47 codes (43 active, 3 retired, 1 removed).

**v2.6 - admin master data aligned 2026-12-06.** Re-pinned to API v1.4 (123 endpoint ids; 122 live) and SCHEMA v1.6 (38 tables). Admin master reads/writes reuse the existing 409 `ALREADY_EXISTS` and 404 codes; no new error code. Registry unchanged: 47 codes (43 active, 3 retired, 1 removed).

**v2.5 - school verification aligned 2026-12-06.** Re-pinned to API v1.3 (120 operations), SCHEMA v1.5 (35 tables), PERMISSIONS v1.5 and MESSAGES v1.4. `SCHOOL_NOT_VERIFIED` now covers 6.1/6.4/6.5 and 8.1/8.12 as well as the existing send gates; `INVALID_STAGE_TRANSITION` covers 7.9 when the school is not pending with a submission. No new error code. Registry unchanged: 47 codes (43 active, 3 retired, 1 removed).

**v2.4 - onboarding aligned 2026-12-05.** Re-pinned to API v1.1 (110 operations), SCHEMA v1.3 (32 tables) and PERMISSIONS v1.3. The onboarding additions reuse existing codes and introduce no new error code. Registry unchanged: 47 codes (43 active, 3 retired, 1 removed).

**v2.3 — signup/legal aligned 2026-12-01.** Added `LEGAL_VERSION_OUTDATED` (409) for 4.1
registration when a consent version is missing, unknown or stale; the client refetches 5.24 and
resubmits. Registry: 47 codes (43 active, 3 retired, 1 removed).

**v2.2 — custom auth aligned 2026-11-30.** Supabase is removed. Added `EMAIL_NOT_VERIFIED`,
`ACCOUNT_SUSPENDED`, `ACCOUNT_LOCKED`, `AUTH_TOKEN_INVALID` and `AUTH_TOKEN_EXPIRED`; retired
`AUTH_PROVIDER_ERROR`; moved `ALREADY_EXISTS` to the auth section; updated request correlation to
500 only; replaced the Supabase provider mapping with local-auth conditions; removed `AUTH_EXPIRED`'s
Supabase refresh wording; updated the Express 5 implementation sketch, guard order, constraints and
references. Registry: 46 codes (42 active, 3 retired, 1 removed).

**v2.1 — two defects in this file repaired, and one upstream change absorbed.** No code, status,
field shape or raiser changed except the single enumeration below. This file now restates
the retired API v2.9 source.
- **§5 `SCHOOL_BLOCKED` table: the read column named two writes** — "7.8 read a thread" and "8.7
  read stage history", both of which are `POST` routes already listed as writes in the same table.
  Corrected, with the reason written out so nobody re-derives it wrongly. No caller's behaviour
  changes: this was a self-contradicting description, not a guard.
- **§9 sample emitted `requestId`; the contract is `request_id`.** A service copied from the sample
  would have returned a body the contract does not describe. Fixed, and the log key aligned to
  `request_id` so one token correlates header, body and log line.
- **§9 also stated the header on the error path only.** API 2.3a requires `X-Request-Id` on *every*
  response, so the sample is now accompanied by the note that it belongs in middleware or an
  interceptor, generated once and reused. This is the defect most likely to have shipped silently,
  because a missing header on a 200 breaks no test that only asserts failures.
- **Absorbed from v2.9:** `PATCH /v1/messages/{id}/seen` is enumerated under `SCHOOL_BLOCKED` for a
  school caller. That is the only behaviour change in this version, and it closes a hole in the
  "every school write is refused" rule rather than moving a guard.

**v2.0 — first issue.** Five interface gaps of its own closed and merged into
the retired API source at v2.8: `fields[]` element shape, the list envelope, a registered 5xx,
`SCHOOL_BLOCKED` assignment, and `request_id`.

---

## 1. RESPONSE ENVELOPE

### 1.1 Success

```json
{ "success": true, "data": { } }
```

| Rule | Detail |
|---|---|
| `success` | Always `true`. Never omitted. |
| `data` | Always present. An empty collection is `[]`, never `null`. |
| `data: null` | Only for 204 No Content, which sends no body. |

### 1.2 Error

```json
{
  "success": false,
  "error": {
    "code": "COMMISSION_NOT_ELIGIBLE",
    "message": "Commission 9f2c… is not eligible yet: first salary not recorded, 30-day retention incomplete.",
    "fields": [
      { "field": "first_salary_received", "issue": "false" },
      { "field": "retention_period_completed", "issue": "false" }
    ]
  }
}
```

### 1.3 List endpoints — DECIDED at v2.8

```json
{
  "success": true,
  "data": {
    "items": [ ],
    "pagination": { "page": 1, "limit": 50, "total": 137, "total_pages": 3 }
  }
}
```

| Key | Rule |
|---|---|
| `items` | The page of records. `[]` when empty — never `null`. |
| `pagination.page` | Echoes the **effective** page after clamping. |
| `pagination.limit` | Echoes the effective limit after clamping to max 200 (API §2.1). |
| `pagination.total` | Unpinned row count for the whole filter, not the page. |
| `pagination.total_pages` | `ceil(total / limit)`. |
| sorting | Newest-first by `created_at` unless the endpoint states otherwise (API §13). |

**Why the echo matters:** a client that sends `limit=500` and renders `total_pages` must not
divide by 500. Echoing the clamped value means the client never has to know the max.

---

## 2. HTTP STATUS → MEANING

| Status | Meaning here | Example code |
|---|---|---|
| 200 | Success, incl. idempotent repeat | 9.6 repeat returns the existing invoice |
| 201 | Resource created | 5.1 requirement created |
| 204 | Success, no body | — |
| **400** | Malformed / invalid input | `VALIDATION_ERROR`, `OTP_INVALID`, `COMMISSION_RANGE` |
| **401** | Not authenticated, or token invalid/expired | `AUTH_INVALID`, `AUTH_EXPIRED`, `INVALID_CREDENTIALS` |
| **403** | Authenticated, lacks the capability, or account state refuses it | `FORBIDDEN`, `PASSWORD_CHANGE_REQUIRED`, `NO_LOCAL_ACCOUNT`, `ADMIN_SELF_REGISTRATION`, `EMAIL_NOT_VERIFIED`, `ACCOUNT_SUSPENDED` |
| **404** | Not found, **or not yours** | `NOT_FOUND`, `CANDIDATE_NOT_FOUND` |
| **409** | State conflict / business-rule violation | `INVALID_STAGE_TRANSITION`, `AGREEMENT_REQUIRED`, `LEGAL_VERSION_OUTDATED` |
| **422** | Upload too large (standalone WhatsApp module only) | `MEDIA_TOO_LARGE` |
| **429** | Rate limited or locked | `RATE_LIMITED`, `ACCOUNT_LOCKED` |
| **500** | Unhandled server fault | `INTERNAL_ERROR` |
| **502** | WhatsApp/Meta provider failures only | `META_SEND_FAILED`, `META_TEMPLATE_SUBMIT_FAILED`, `META_SYNC_FAILED`, `META_TEMPLATE_NOT_VISIBLE` |
| **503** | WhatsApp module not configured | `WHATSAPP_NOT_CONFIGURED` |

### 2.1 Rules already decided — restated so they are not re-litigated

1. **Business-rule violations are 409.** 422 is not used for business rules; the only active 422 is `MEDIA_TOO_LARGE` for oversized WhatsApp media uploads.
2. **Out-of-scope resources are 404, never 403** (§5).
3. **`AUTH_EXPIRED` is not a failure.** The client calls `POST /v1/auth/refresh` once and retries the original request; it does not send the user back to login unless refresh fails.
4. **`INVALID_CREDENTIALS` never reveals whether an account exists** (§4.2).
5. **`SCHOOL_NOT_VERIFIED` is 409, not 403.** A 403 would tell the admin the school exists but is
   unapproved — a different fact from "this action is refused".

---

## 3. THE `error` OBJECT CONTRACT

| Field | Type | Required | Meaning |
|---|---|---|---|
| `code` | string | **always** | Registered in §5. Machine-readable. Stable. Branch on this, never on `message`. |
| `message` | string | **always** | Human-readable English, safe to show a signed-in user. |
| `fields` | array | 400 only | Per-field validation detail (§4). Omitted when there are no field problems. |
| `request_id` | string | **500** | Correlates a user-reported failure to a server log line. |
| `details` | object | never | Named extra values needed to act. Registered on **exactly one** code — `INVOICE_EXISTS` (§5.6). |

### 3.1 Rules

1. **`code` is the contract. `message` is not.** Re-word a message freely; never parse it.
2. **`code` is UPPER_SNAKE_CASE.** No spaces, no hyphens, no leading digit.
3. **Exactly one `code` per response.** If several guards could fire, evaluate in §5.8 and return
   the first.
4. **`message` never confirms existence.** Not "no teacher with id 9f2c…" — that makes absence
   meaningful. Use "Teacher not found".
5. **Never return a raw provider error.** Map it (§6).
6. **`message` is written for a teacher or a school.** There is no developer-facing variant.
7. **An unhandled exception never becomes a 200.** It becomes a 500 with a generic message.
8. **`request_id` is never a fourth top-level envelope key.** It lives in the error body and in the
   `X-Request-Id` header, so the §2.2 envelope shape is unchanged.

### 3.2 Request correlation — DECIDED at v2.8

Every response carries `X-Request-Id`. The server generates a UUID when the request supplied none,
and returns it in that header on success and on failure. On a **500** it is also placed
inside the error body — those are the failures a user will report, and a header is not something
they can read off a screen. The same value is logged on every line of the request.

---

## 4. VALIDATION ERRORS

### 4.1 Element shape — DECIDED at v2.8

```json
"fields": [
  { "field": "mobile",          "issue": "must be 10 digits" },
  { "field": "salary_max",      "issue": "must be >= salary_min" },
  { "field": "commission_rate", "issue": "does not match the published applicable rate" }
]
```

| Key | Rule |
|---|---|
| `field` | The **request** field name exactly as the caller sent it (snake_case). Nested paths use dots: `address.pincode`. Never the database column name where the two differ. |
| `issue` | Short imperative description. Values are **not** echoed unless they are not sensitive. |

Three hard rules:

1. **Return every failing field in ONE 400** — not one error per field. A form with five bad inputs
   gets one response, not five round trips.
2. **Never echo a password, token, OTP or full mobile** into `issue`. Mask it: `98•••••21`.
3. **The sole exception is `COMMISSION_RATE_MISMATCH`** (4.6 accept), which echoes both rates. The
   caller cannot act on it otherwise, and neither value is sensitive. This is the only sanctioned
   echo in the system.

---

## 5. CODE REGISTRY

Derived from `docs/API.md` §13 for business codes and §4 for custom auth, plus the shared catalog `packages/contracts/src/error-codes.ts` (`ERROR_STATUS`, `ACTIVE_ERROR_CODES`, `INACTIVE_ERROR_CODES`).
**101 codes in the canonical catalog: 97 active, 4 inactive.** Inactive = `AUTH_PROVIDER_ERROR`, `DUPLICATE_INVOICE_NUMBER`, `NOT_VERIFIED`, `PAYOUT_GUARD_BLOCKED` (the shared catalog's single inactive list; earlier prose called three "retired" and one "removed"). No duplicates.

Every active code has at least one named raiser. Earlier sections below restate the business/auth subset; §5.10b and §5.10c cover the admin RBAC and standalone WhatsApp codes that the earlier 50-code restatement omitted. Section/changelog counts older than v2.14 are historical and do not describe the current registry.

### 5.1 Authentication / session (custom-owned)

The auth routes and their numbering are owned by `docs/API.md` §4. Legacy references to a bootstrap
or provider-owned session in v2.9 do not apply.

| Code | Status | Raised when |
|---|---|---|
| `AUTH_INVALID` | 401 | Access token missing, malformed, wrong audience, bad signature, or admin session is stale/revoked/invited/missing-role (JWT `av` differs from `users.access_version`); refresh token missing, expired, revoked, replaced or unknown |
| `AUTH_EXPIRED` | 401 | Access token past `exp`. Client calls 4.8 refresh once and retries |
| `INVALID_CREDENTIALS` | 401 | 4.7 wrong email/password; 4.14 wrong current password. One generic response |
| `NO_LOCAL_ACCOUNT` | 403 | Valid access token whose `users` row was deleted. Defensive; registration always creates the row |
| `ADMIN_SELF_REGISTRATION` | 403 | 4.1 register posted `role = "admin"`. Admin is invite-only |
| `EMAIL_NOT_VERIFIED` | 403 | 4.7 login before 4.10 verifies the email |
| `ACCOUNT_SUSPENDED` | 403 | 4.7 login or request for a suspended account, including a suspended admin member |
| `ACCOUNT_LOCKED` | 429 | 4.7 five failed logins in 15 minutes; `Retry-After` names the unlock time |
| `AUTH_TOKEN_INVALID` | 400 | 4.10/4.13/4.15 unknown, used or tampered email/reset/invite token |
| `AUTH_TOKEN_EXPIRED` | 400 | 4.10 after 24 hours; 4.13 after 1 hour; 4.15 after 7 days |
| `ALREADY_EXISTS` | 409 | 4.1 duplicate email or mobile; 4.5/7.15.1 Admin Team create or invite duplicate email or mobile; 4.15 invite accept concurrent mobile collision; 10.3 duplicate template key/channel |
| `LEGAL_VERSION_OUTDATED` | 409 | 4.1 consent version missing, unknown or no longer current; client refetches 5.24 and resubmits |
| `PASSWORD_CHANGE_REQUIRED` | 403 | Admin with `must_change_password = true` (invited acceptance, direct create, password reset, revoked/reactivated) calls any admin API except 4.2 `GET /v1/auth/session` and 4.14 change-password |

### 5.2 General

| Code | Status | Raised when |
|---|---|---|
| `VALIDATION_ERROR` | 400 | Missing or invalid fields. Carries `fields[]` (§4.1) |
| `FORBIDDEN` | 403 | Authenticated caller lacks the endpoint's fixed role, dynamic admin page permission, or fixed admin capability (`team_access` / `audit_log`) |
| `NOT_FOUND` | 404 | Resource missing, **or belongs to another school** (§5.7) |
| `RATE_LIMITED` | 429 | Rate limit hit |

### 5.3 5xx — closed at v2.8

There is exactly **one active 5xx code**:

| Code | Status | Notes |
|---|---|---|
| `INTERNAL_ERROR` | 500 | Unhandled exception. Generic message + `request_id`; cause logged only. |

**502 is not a business code.** `AUTH_PROVIDER_ERROR` is retired because there is no auth provider:
the database is RDS and auth is application-owned. A reverse proxy or load balancer may emit a 502
when the API is unreachable, but that response is infrastructure-level and must not be modelled as
`AUTH_PROVIDER_ERROR` or `UPSTREAM_UNAVAILABLE`.

**`UPSTREAM_UNAVAILABLE` (502) was considered and deliberately NOT registered.** No endpoint waits
on Meta, Resend or S3; auth verification, reset and invite emails also go through the outbox. A
pipeline or auth action writes a `notification_logs` row with `status = 'pending'` inside its own
transaction and returns. A provider failure is a failed row and nothing more — it never rolls back
the action that enqueued it.

A registered code with no raiser is exactly what produced gaps 4 and 5. If a future endpoint
genuinely blocks on another provider, register a code for it *then*.

### 5.4 Commission terms (4.6 accept / 4.6a publish)

| Code | Status | Raised when |
|---|---|---|
| `COMMISSION_RATE_MISMATCH` | 400 | Posted `commission_rate` ≠ published `commission_rate_applicable` |
| `TERMS_BAND_INVALID` | 409 | Publish: quoted rate outside the promised band |
| `TERMS_VERSION_EXISTS` | 409 | Publish: `terms_version` is not new |
| `TERMS_VERSION_STALE` | 409 | Accept: posted version is not the current one |
| `AGREEMENT_REQUIRED` | 409 | Teacher has not accepted the **current** terms |

### 5.5 Pipeline & sourcing

| Code | Status | Raised when |
|---|---|---|
| `INVALID_STAGE_TRANSITION` | 409 | Illegal pipeline move |
| `TEACHER_NOT_APPROVED` | 409 | Teacher not approved yet |
| `ALREADY_REQUESTED` | 409 | Any row exists for this (requirement, teacher) pair, regardless of status including rejected, expired and joined |
| `REQUIREMENT_CLOSED` | 409 | Requirement is not open (5.4) |
| `SCHOOL_NOT_VERIFIED` | 409 | **6.1/6.4/6.5** requirements and **8.1/8.12** send gates, school `approval_status != 'approved'` |
| `SCHOOL_BLOCKED` | 409 | School blocked (`is_active = false`). See below |
| `DISTRICT_NOT_LAUNCHED` | 409 | 6.1/6.4/6.5 requirement publish gates when the resolved district has `is_launched = false`; draft saves stay allowed |
| `CANDIDATE_NOT_FOUND` | 404 | Candidate id not in the caller's shared stage set (§5.7) |
| `UNSUPPORTED_DOC_TYPE` | 400 | 4.2 upload: type is not png/jpg or pdf |
| `ONBOARDING_INCOMPLETE` | 409 | Operational teacher/school routes before 5.7/5.9 set `submitted_for_review_at`/`submitted_at`; onboarding, `/v1/me`, master, legal and account settings remain reachable |

**`SCHOOL_BLOCKED` — assigned at v2.8.** It was registered with no endpoint raising it.

| Raises `SCHOOL_BLOCKED` | Does **not** |
|---|---|
| 5.1 create requirement | 5.2 list requirements *(read)* |
| 5.4 update requirement | 5.3 requirement detail *(read)* |
| 5.5 change requirement status | 8.2 list pipeline for one requirement *(read)* |
| 7.8 school messages (`POST .../messages`) | 8.2 `GET /v1/school/pipeline/{id}` — card, stage history, thread *(read)* |
| 8.3 select · 8.4 reject | `PATCH /v1/messages/{id}/seen` **when the caller is a school** *(a write — added at v2.9; see below)* |
| 8.5 schedule interview | |
| 8.6 interview-complete · no-show | |
| 8.7 final-select · 8.8 mark-joined | |

**CORRECTED at v2.1 (this table was wrong in v2.0).** Its read column named "7.8 read a thread" and
"8.7 read stage history". Both labels were false: 7.8 is `POST /v1/school/requirements/{id}/messages`
and 8.7 is `POST /v1/school/pipeline/{id}/final-select`, and the same table already listed both as
writes two rows above. Reading a stage history or a thread happens inside `GET
/v1/school/pipeline/{id}` (8.2), which is why there is one read entry for both. The retired API v2.9 source
8.0(c) carried the same mislabelling and was corrected at v2.9; this file derives from it and now
agrees. **Behaviour is unchanged for every caller the rule already covered** — this fixes a
description that contradicted itself, it does not move a guard.

**`PATCH /v1/messages/{id}/seen` is new to the write column.** It is a school-reachable PATCH, so
under "every school write is refused" it had to be a raiser; v2.8 left the hole open. A blocked
school now gets 409 `SCHOOL_BLOCKED` there. Teacher and admin callers are unaffected, because
`is_active` is a school lever. Marking a message seen is not a pipeline, trust or money action, so
nothing the school is entitled to do while blocked is lost.

**Writes are refused; reads stay open.** PRD F4.7 scopes `is_active = false` to "stops sourcing +
requirement creation" — it stops the school *acting*. It does not hide the school from its own
history. A blocked school that cannot read its own requirements cannot work out what it was blocked
for, or ask the admin to undo it. Resolve the school **from the token** (`users.id → schools.user_id`),
never from the body.

Block and verification stay orthogonal: a blocked school is blocked whatever its `approval_status`,
and block does not change approval. Admin sends are not block-gated, so an approved but blocked school
can still be sent a candidate; do not use `SCHOOL_NOT_VERIFIED` for block.

**`ALREADY_REQUESTED` fires whenever any row exists.** 8.1 never reuses or re-sends an existing
`(requirement, teacher)` row, whatever its status. Rejected, expired and joined rows all return
`409 ALREADY_REQUESTED`; a replacement must be a different teacher.

### 5.6 Commission & invoice (teacher-paid)

| Code | Status | Raised when |
|---|---|---|
| `COMMISSION_RANGE` | **400** | Rate outside 30–50. **400, not 409** |
| `COMMISSION_NOT_ELIGIBLE` | 409 | First salary not received **and/or** 30-day retention incomplete |
| `COMMISSION_NOT_CONFIRMED` | 409 | Cannot invoice before the commission is confirmed |
| `INVALID_COMMISSION_TRANSITION` | 409 | Illegal commission move, **including direct → paid** |
| `INVOICE_ALREADY_EXISTS` | 409 | 9.6 create genuinely refused — an active invoice exists |
| `INVOICE_EXISTS` | 409 | 9.12 cancel refused — commission has a live invoice |
| `PAYMENT_CONFLICT` | 409 | Payment data conflicts with an already-recorded payment |
| `TEACHER_DELETED` | 409 | 6.4 manual override on a soft-deleted teacher |

**`INVOICE_ALREADY_EXISTS` vs `INVOICE_EXISTS` — not a typo.** Different refusals:

- `ALREADY_EXISTS` = *create* refused.
- `INVOICE_EXISTS` = *cancel* refused, and the **only** code permitted to carry `details`:

```json
{ "code": "INVOICE_EXISTS",
  "message": "Cancel invoice RBM-INV-2026-000042 first, then cancel the commission.",
  "details": { "invoice_id": "…", "invoice_number": "RBM-INV-2026-000042" } }
```

`docs/ADMIN_SOP.md` section 7.4 names this same code. The remedy is always "cancel the invoice (9.8) first".

### 5.7 404 vs 403 — the decision procedure

This is the most consequential rule in the document. Getting it wrong turns a UUID into an
enumeration oracle.

> **A resource the caller may not see returns `404`, not `403`.**

`403` answers "this exists, you just can't have it". Given for ids the caller did not legitimately
receive, an id becomes a probe.

**School scope (API 8.0) — all three checks, on reads and writes:**

```
(a) OWNERSHIP   requirement belongs to the caller's school -> else 404 NOT_FOUND
(b) STAGE       candidate is in the shared set             -> else 404 CANDIDATE_NOT_FOUND
(c) BLOCK       school blocked?                            -> refuse WRITES with 409
```

Shared stage set: `sent_to_school`, `selected`, `interview_scheduled`, `interview_completed`,
`final_selected`, `joined`, **plus `rejected` only when `reason_source = 'school'`** — their own
rejection, which they should see in their history.

Never visible to any school: `sourced`, `sent`, `interested`, `expired`, and `rejected` by the
teacher or by an admin. There is no global teacher pool for a school to browse.

**Field minimisation on top of (a)+(b).** A school sees name, photo, subjects, classes, districts,
experience, salary expectation, verification status. It never sees documents, verification history,
strikes, agreement terms, or any commission/financial record. A strike is a trust signal about the
teacher, not placement information — a school acting on it would be a school punishing a teacher.

**403 is correct only for a capability the caller legitimately knows they lack:** `FORBIDDEN`,
`PASSWORD_CHANGE_REQUIRED`, `NO_LOCAL_ACCOUNT`, `ADMIN_SELF_REGISTRATION`, `EMAIL_NOT_VERIFIED`,
`ACCOUNT_SUSPENDED`, and a bad `X-Internal-Token` on §14.

**Dynamic admin page visibility (v2.14).** An admin page/endpoint the caller has no page permission or fixed capability for is `403 FORBIDDEN`; the caller legitimately knows their own permission set from `GET /v1/auth/session`. A pending-only admin addressing a teacher that is not pending gets `404 NOT_FOUND` (`Teacher not found.`), not `403`, so the admin cannot enumerate non-pending teacher ids.

### 5.8 Guard evaluation order

```
1. token valid?            -> 401 AUTH_INVALID / AUTH_EXPIRED
   (admin: JWT av == users.access_version, not invited/revoked; stale -> 401 AUTH_INVALID)
2. local account exists?   -> 403 NO_LOCAL_ACCOUNT
3. account state?          -> 403 ACCOUNT_SUSPENDED / EMAIL_NOT_VERIFIED
   (admin must_change_password -> 403 PASSWORD_CHANGE_REQUIRED except 4.2/4.14)
4. role has permission?    -> 403 FORBIDDEN
   (admin: page permission OR fixed capability team_access / audit_log)
5. visible?                -> 404 NOT_FOUND / CANDIDATE_NOT_FOUND / CLASS_NOT_FOUND
   (pending-only admin + non-pending teacher -> 404 NOT_FOUND)
6. block / gate?           -> 409 SCHOOL_BLOCKED (writes only) / SCHOOL_NOT_VERIFIED
                              / TEACHER_NOT_APPROVED / AGREEMENT_REQUIRED / REQUIREMENT_CLOSED
                              / ONBOARDING_INCOMPLETE / DISTRICT_NOT_LAUNCHED
7. body valid?             -> 400 VALIDATION_ERROR
8. state allows this move? -> 409 INVALID_STAGE_TRANSITION / INVALID_COMMISSION_TRANSITION
                              / COMMISSION_NOT_ELIGIBLE / COMMISSION_NOT_CONFIRMED
                              / INVOICE_ALREADY_EXISTS / INVOICE_EXISTS / PAYMENT_CONFLICT
                              / NOTIFICATION_NOT_RETRYABLE
                              / ROLE_NAME_EXISTS / ROLE_IN_USE / ROLE_ARCHIVED
                              / LAST_OWNER_REQUIRED / SELF_ACTION_NOT_ALLOWED
                              / INVALID_MEMBER_TRANSITION
```

Admin checks run against the live user/role rows, not JWT-embedded permissions: access changes bump `access_version`, forcing stale sessions to `401 AUTH_INVALID`, and suspend/reactivate/revoke/reactivate force a password change. Pending-only teacher enumeration is hidden at step 5 before body validation.

Gates sit at step 6, **before** body validation, and that order is load-bearing in three places:

- **7.1's `SCHOOL_NOT_VERIFIED` check runs before any write**, so a refused send creates no
  `requirement_teachers` row, mints no `short_code` and increments no `source_count`. The send *is*
  the insert here — a guard placed after it would leak a row and a live 48h deadline on every
  refusal.
- **7.1's `AGREEMENT_REQUIRED` check precedes the body check**, so a teacher who has not accepted
  current terms is told that, not "your `personal_note` is too long".
- **`INVOICE_EXISTS` is reached only after the invoice lookup**, because its `details` body names
  the invoice that caused the refusal.

**5 before 7:** validating the body of a resource the caller may not see leaks that it exists.
**8.0's checks run before any candidate payload is assembled**, so a refused school call never
reveals a stage, name or document.

### 5.9 Master data

| Code | Status | Raised when |
|---|---|---|
| `CLASS_NOT_FOUND` | 404 | 4.5 mapping references a non-existent class |
| `SUBJECT_NOT_FOUND` | 404 | 4.5 mapping references a non-existent subject |
| `CLASS_SUBJECT_EXISTS` | 409 | 4.5 mapping already exists (composite PK) |

### 5.10 OTP (ours — WhatsApp only)

| Code | Status | Raised when |
|---|---|---|
| `OTP_INVALID` | 400 | Wrong code |
| `OTP_EXPIRED` | 400 | Past its 10-minute expiry |

**There is no email OTP.** WhatsApp OTP is used only for mobile verification; email verification and
password reset are token links handled by 4.10/4.13. `otp_logs` is written only for WhatsApp.

### 5.10a Notification management (10.8-10.11)

| Code | Status | Raised when |
|---|---|---|
| `NOTIFICATION_NOT_RETRYABLE` | 409 | 10.11 retry when the row is not a retryable failed/cancelled email row under 10.10 `can_retry` prerequisites, or a concurrent retry already requeued it |

Admin-only 10.8-10.11 require `admin` plus the documented admin page permission/capability; callers without it return `403 FORBIDDEN`. Invalid settings body or query filters return `400 VALIDATION_ERROR`; unknown retry id returns `404 NOT_FOUND`. The 10.10 projection never returns `to_address`, `payload`, template bodies or provider request/response bodies.

### 5.10b Admin RBAC, Team & Access, audit and inbox (7.15-7.16, 8.23-8.24)

All Team & Access/audit/inbox routes require an active admin; custom roles need the matching fixed capability (`team_access` or `audit_log`), and inbox routes need `admin_messages`. Missing permission is `403 FORBIDDEN`.

| Code | Status | Raised when |
|---|---|---|
| `PASSWORD_CHANGE_REQUIRED` | 403 | Forced-password-change admin calls any admin API other than 4.2 session and 4.14 change-password |
| `ROLE_NAME_EXISTS` | 409 | Create/update admin role with a name already used by another role |
| `ROLE_IN_USE` | 409 | Archive a custom role still assigned to any user, including revoked members |
| `ROLE_ARCHIVED` | 409 | Edit an archived role; assign/invite/create a member with an archived role; accept an invite whose role is archived; resend an invite or reactivate a revoked member whose assigned role is archived |
| `LAST_OWNER_REQUIRED` | 409 | Demote, suspend or revoke an active Owner when no other active Owner remains |
| `SELF_ACTION_NOT_ALLOWED` | 409 | Member targets their own account for role change, suspend, reactivate, revoke or temporary-password reset |
| `INVALID_MEMBER_TRANSITION` | 409 | Suspend a non-active member; reactivate a member who is not suspended/revoked; revoke a member who is not active/suspended; reset password for a member who is not active/suspended; resend or cancel an invitation that is not pending (`invited` + `inactive`) |

Reused codes in this area: invalid query/body/role key/page permission → `400 VALIDATION_ERROR` with `fields[]`; unknown role/member/audit/inbox record or non-admin target → `404 NOT_FOUND`; pending-only admin accessing a non-pending teacher → `404 NOT_FOUND` (`Teacher not found.`), not `403`; create/invite duplicate email or mobile and 4.15 invite-accept race → `409 ALREADY_EXISTS` (precheck duplicate mobile at 4.15 is field-level `400 VALIDATION_ERROR`); editing the Owner role, a non-Owner editing built-in Admin or attempting to change its name/description, archiving a built-in role, or a non-Owner assigning/managing an Owner → `403 FORBIDDEN`; stale/revoked/invited/missing-role admin session → `401 AUTH_INVALID`; suspended admin → `403 ACCOUNT_SUSPENDED`.

### 5.10c Standalone WhatsApp module

These 44 active codes belong to the single-tenant WhatsApp module (`docs/whatsapp/`). They are part of the canonical 101-code catalog and are listed here for completeness; route-level detail lives in `docs/API.md` §7 (`/v1/admin/whatsapp/*`) and `docs/whatsapp/`.

| Code | Status | Raised when |
|---|---|---|
| `WHATSAPP_NOT_CONFIGURED` | 503 | Module/account is not configured for the operation |
| `META_SEND_FAILED` | 502 | Meta send call fails |
| `META_TEMPLATE_SUBMIT_FAILED` | 502 | Meta template submission fails |
| `META_SYNC_FAILED` | 502 | Meta template/account sync fails |
| `META_TEMPLATE_NOT_VISIBLE` | 502 | Submitted template is not visible in Meta after submission |
| `MEDIA_TOO_LARGE` | 422 | Uploaded media exceeds the size limit (single 422 in catalog) |
| `PHONE_IMMUTABLE` | 400 | Attempt to change an existing contact's phone number |
| `CSV_HEADER_MISMATCH` | 400 | CSV import header does not match the required columns |
| `PHONE_NOT_NORMALISABLE` | 400 | CSV phone value cannot be normalised to E.164 |
| `NON_OPT_IN_NOT_ACKNOWLEDGED` | 400 | Non-opt-in import/campaign submitted without the required acknowledgement |
| `MEDIA_TEMPLATE_UNSUPPORTED` | 400 | Media header supplied for a template that does not support it |
| `CONTACT_NOT_FOUND` | 404 | Unknown WhatsApp contact |
| `CONTACT_EXISTS` | 409 | Contact phone already exists |
| `CONTACT_SUPPRESSED` | 409 | Contact is suppressed/opted out |
| `TAG_NOT_FOUND` | 404 | Unknown contact tag |
| `TAG_ALREADY_EXISTS` | 409 | Duplicate tag name |
| `TAG_IN_USE` | 409 | Delete tag still attached to contacts |
| `CONVERSATION_NOT_FOUND` | 404 | Unknown conversation |
| `MESSAGE_NOT_FOUND` | 404 | Unknown message |
| `NOTE_NOT_FOUND` | 404 | Unknown conversation note |
| `TEMPLATE_NOT_FOUND` | 404 | Unknown local WhatsApp template |
| `TEMPLATE_NAME_TAKEN` | 409 | Template name already used |
| `TEMPLATE_NOT_DRAFT` | 409 | Edit/delete non-draft template |
| `TEMPLATE_NOT_APPROVED` | 409 | Send/use template not approved by Meta |
| `TEMPLATE_NOT_DISABLEABLE` | 409 | Disable template that cannot be disabled |
| `TEMPLATE_IN_USE` | 409 | Delete template still referenced by campaign/flow |
| `TEMPLATE_VARIABLES_MISMATCH` | 409 | Variables do not match template placeholders |
| `CAMPAIGN_NOT_FOUND` | 404 | Unknown campaign |
| `CAMPAIGN_INVALID_TRANSITION` | 409 | Illegal campaign lifecycle move |
| `CAMPAIGN_RETRY_EXHAUSTED` | 409 | Campaign retry budget exhausted |
| `IMPORT_IN_PROGRESS` | 409 | Conflicting contact import already running |
| `WINDOW_CLOSED` | 409 | Free-form message outside the open 24-hour customer window |
| `MEDIA_EXPIRED` | 409 | Referenced media is expired/unavailable |
| `SEND_BLOCKED` | 409 | Send refused by module safety/blocking rule |
| `DAILY_LIMIT_REACHED` | 409 | Daily send limit reached |
| `FREQUENCY_CAP_EXCEEDED` | 409 | Per-contact frequency cap exceeded |
| `ACCOUNT_NOT_FOUND` | 404 | Unknown WhatsApp business account |
| `ACCOUNT_NAME_EXISTS` | 409 | Duplicate account name |
| `ACCOUNT_DEFAULT_REQUIRED` | 409 | Removing/defaulting the account would leave no valid default |
| `ACCOUNT_INACTIVE` | 409 | Operation on inactive account |
| `AUDIENCE_NOT_FOUND` | 404 | Unknown saved audience |
| `AUDIENCE_NAME_EXISTS` | 409 | Duplicate audience name |
| `AUDIENCE_INACTIVE` | 409 | Operation on inactive audience |
| `AUDIENCE_LAST_ACTIVE` | 409 | Deactivating/deleting the last active audience |

### 5.11 Retired and removed — do not use

| Code | Status | Why |
|---|---|---|
| `NOT_VERIFIED` | 403 | **RETIRED at v2.8.** Had **no raiser**. The obvious one — refusing a caller whose phone is unverified — would break a teacher browsing the site before verifying their number. The `whatsapp_verified` gate lives at the worker: **the worker skips an unverified recipient** (§10.4, §10.5). If an endpoint ever needs to refuse on verification state, register a code with a named raiser rather than reviving this one silently. |
| `DUPLICATE_INVOICE_NUMBER` | 409 | **RETIRED at v2.7.** Unreachable: no client supplies a number. Kept listed so a v2.7 client recognises it. The column `UNIQUE` stays as defence in depth. |
| `PAYOUT_GUARD_BLOCKED` | 409 | **REMOVED.** No school receivable exists. 5.1 never returns it. |
| `AUTH_PROVIDER_ERROR` | 502 | **RETIRED at v2.2.** Supabase is removed. Auth is local; auth emails are outbox deliveries. No auth endpoint waits on a provider. |
| `REFRESH_INVALID` / `REFRESH_REVOKED` | — | **NOT SEPARATE CODES.** Custom refresh exists, but a bad, expired, revoked or replaced refresh token returns `401 AUTH_INVALID`. Do not add new refresh codes. |
| any other `422` code | — | **422 is not used for business rules.** Use 409. The only active 422 is `MEDIA_TOO_LARGE` (WhatsApp media upload), not a business-rule conflict. |

---

## 6. PROVIDER ERROR MAPPING

Never return a provider error verbatim. Map it.

### 6.1 Custom auth (local)

There is no auth provider to map. The API owns password verification, JWT issuance and token
storage.

| Local condition | Our response |
|---|---|
| Access token missing, malformed, wrong audience or bad signature | 401 `AUTH_INVALID` |
| Access token expired | 401 `AUTH_EXPIRED` |
| Refresh token missing, expired, revoked, replaced or unknown | 401 `AUTH_INVALID` |
| Wrong email/password; wrong current password | 401 `INVALID_CREDENTIALS` *(never reveal existence)* |
| Email not verified | 403 `EMAIL_NOT_VERIFIED` |
| Account suspended | 403 `ACCOUNT_SUSPENDED` |
| Five failed logins in 15 minutes | 429 `ACCOUNT_LOCKED` with `Retry-After` |
| Unknown, used or tampered email/reset/invite token | 400 `AUTH_TOKEN_INVALID` |
| Expired email/reset/invite token | 400 `AUTH_TOKEN_EXPIRED` |
| Duplicate email/mobile/invite | 409 `ALREADY_EXISTS` |

### 6.2 Meta / Resend / S3 — not in the response path

Per §10.5, **no endpoint waits on a provider.** Therefore:

- **A provider failure never fails the business action.** The `notification_logs` row goes to
  `failed`; nothing rolls back.
- **Auth emails are outbox deliveries.** Verification, password reset and admin invite enqueue
  `auth_verify_email`, `auth_reset_password` and `auth_admin_invite`; a failed email never rolls back
  registration, reset or invite.
- **Role channel settings gate worker delivery.** Disabled pending rows are cancelled before any provider call with `status = cancelled` and truncated `error_message = 'Channel disabled for role.'`; protected keys (`otp_verification`, `auth_verify_email`, `auth_reset_password`, `auth_admin_invite`, `school_contact_verify`) ignore the settings.
- **There is no automatic cross-channel fallback.** The worker never enqueues or sends another channel when the configured row fails or is disabled. Admin manual retry (10.11) reuses the same email row/channel/template; WhatsApp and in-app rows are read-only.
- **An unapproved WhatsApp template is skipped, not attempted.** `notification_templates.approval_status`
  is the gate — not a provider error at send time.
- **An unverified recipient is skipped, not refused.** This is where the retired `NOT_VERIFIED`
  constraint now lives.
- **S3** surfaces only through 4.2's `UNSUPPORTED_DOC_TYPE`, or a pre-signed-URL problem. Pre-signing
  is a local cryptographic operation, so it makes no network call. The API never proxies file bytes
  and never sees file content.

---

## 7. NEVER LEAK

| Never in a response | Why |
|---|---|
| Stack traces, file paths, line numbers | Attack surface |
| Raw SQL, constraint names, Postgres error text | Schema disclosure. A `chk_*` violation becomes its registered 4xx, **never a 500** |
| Auth internals / Meta / Resend / S3 error bodies | §6. Never return a password hash, JWT secret, refresh token, OTP or token hash |
| `to_address`, `payload`, template body or provider bodies from the admin delivery log | 10.10 returns only the approved redacted projection and `can_retry` |
| "No teacher with id 9f2c…" | Makes absence meaningful. §7 |
| `schools.approval_status` to a non-admin | Leaks the verification pipeline |
| Documents, strikes, or financials to a school | §5.7 field minimisation |
| Commission/invoice data to a school | The school has **no** commission permission at all, not even read |
| Another teacher's records | Teacher-scoped queries only |
| The school name to a teacher before `joined` | Identity is revealed only at `teacher_joined_reveal` |

**The school-name rule is a data leak, not an error code**, but it has bitten implementers: no
teacher-facing payload anywhere (7.3, 7.4, and every notification except `teacher_joined_reveal`)
may contain `{{school_name}}`.

---

## 8. IDEMPOTENT REPEATS — 200 vs 409

Several endpoints are idempotent, and the spec distinguishes "repeat is fine" from "genuinely
refused". Getting these apart is a correctness requirement, not a nicety.

| Endpoint | Repeat, identical data | Repeat, conflicting data |
|---|---|---|
| 4.1 register | Not idempotent | 409 `ALREADY_EXISTS` (duplicate email or mobile) |
| 4.7 login | New session family each time | 401 `INVALID_CREDENTIALS` |
| 4.8 refresh | One-time rotation | 401 `AUTH_INVALID` on reuse; family revoked |
| 4.9 logout | **204** even if already revoked | — |
| 5.22 agreement accept | **200**, no second row (`UNIQUE teacher_id + terms_version`) | — |
| 8.8 mark-joined | **200**, no second commission (`UNIQUE requirement_id + teacher_id`) | — |
| 9.2 first-salary | **200**, updates same row | — |
| 9.6 invoice | **200** + existing invoice. **Must not claim a new number** | — |
| 9.9 mark-paid | **200** | 409 `PAYMENT_CONFLICT` |
| 10.11 retry notification | **200** requeues same row; repeat while pending or non-retryable returns 409 | 409 `NOTIFICATION_NOT_RETRYABLE` |

**9.6 is the sharpest edge.** Idempotency takes priority over numbering. Check for an existing
active invoice *before* claiming a sequence value, or claim it inside a transaction that rolls back
on the unique index. Either way, **a retried 9.6 must leave `invoice_number_counters`
byte-identical.** `INVOICE_ALREADY_EXISTS` fires only when create is *genuinely* refused — which,
given the idempotent path, is rare. It is not the normal outcome of a retry.

---

## 9. IMPLEMENTATION MAPPING (Express 5 / TypeScript)

Suggested, so all handlers raise codes identically. Consistency is the point; the exact classes are
not mandated. This replaces the earlier NestJS sketch, which conflicts with the approved Express 5
stack.

```ts
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: number,
    readonly details?: object,
  ) { super(message); }
}

throw new DomainError('SCHOOL_NOT_VERIFIED', 'School is awaiting verification', 409);
```

```ts
// One error boundary. Handlers never build an envelope by hand.
import type { ErrorRequestHandler } from 'express';

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  const requestId = String(req.headers['x-request-id'] ?? req.requestId);
  res.setHeader('X-Request-Id', requestId);

  if (err instanceof DomainError) {
    return res.status(err.status).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details && { details: err.details }),
      },
    });
  }

  if (err instanceof QueryFailedError) {
    return mapDatabaseConstraint(err); // registered 4xx code, never a leaked constraint
  }

  logger.error({ request_id: requestId, err }); // full cause, server-side only
  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_ERROR',
      message: 'Something went wrong. Please try again.',
      request_id: requestId,
    },
  });
};
```

**The field name is `request_id`, not `requestId`.** The header is `X-Request-Id`. The log key is
`request_id` too, so one token correlates header, body and log line.

**Set the header on SUCCESS as well.** Use middleware before routing, read the same value in the
error boundary, and generate it only when the inbound request did not supply one. Never generate it
twice.

### 9.1 Validation

`class-validator` failures become **one** `400 VALIDATION_ERROR` with every failing field in
`fields[]`. Map `ConstraintViolation` → the §4.1 shape. **Do not let Nest's default validation
response escape** — it does not use this envelope.

### 9.2 Database constraints are 4xx, not 500

Business names are verified against `apps/api/prisma/migrations/0001_baseline/migration.sql` v9; auth names are the target
in `docs/SCHEMA.md` after migration `0002_custom_auth`.

| Constraint | → |
|---|---|
| `chk_invoice_paid_requires_verification` (L856) | 400 `VALIDATION_ERROR` — missing verifier fields |
| `chk_cancelled_before_first_salary_owes_nothing` (L795) | 409 `INVOICE_EXISTS` *(the §9.12 refusal)* |
| `uq_invoice_active_per_commission` (L875) | 409 `INVOICE_ALREADY_EXISTS` |
| `uq_users_email_lower` / `users_email_key` | 409 `ALREADY_EXISTS` |
| `auth_sessions_refresh_hash_key` / `auth_tokens_token_hash_key` | `500 INTERNAL_ERROR` for a hash collision; a used token is `400 AUTH_TOKEN_INVALID` |
| `chk_acceptance_rate_band` (L970) | 400 `COMMISSION_RANGE` |
| `chk_invoice_number_format` (L823) | 400 `VALIDATION_ERROR` — an **internal bug**, not a caller error |
| `uq_agreement_current_per_teacher` (L974) | **200** — a repeat accept is idempotent |

**A constraint violation must never reach the client as a 500.** The user did nothing wrong.

---

## 10. OPEN ITEMS

| # | Item | Status |
|---|---|---|
| 1 | GST / TDS / withholding treatment | **OPEN — accountant. Cannot be closed by a specification.** See below. |
| 2 | Pre-launch verification: RDS connectivity, Argon2id/JWT secrets, auth-session revocation on ban, and the Meta webhook signature against a live event | **OPEN — one-time check** (`AUTH_ROLES_RBAC` §7, `docs/TECHNOLOGY.md` §11.7) |

Everything else in this document is decided. There are no `PROPOSED` markers left.

### 10.1 On GST/TDS — what *can* be stated, and what cannot

This is a **compliance fact, not an interface decision**, so it is the one item no specification can
close. What can be stated precisely, so that nobody mistakes it for a code problem:

- **It is NOT technically blocking.** `tax_treatment` is nullable on **both** `commissions`
  (schema L759) and `invoices` (schema L839), with no `NOT NULL` and no `CHECK`. Nothing in the
  schema prevents an invoice being created, issued or marked paid while `tax_treatment IS NULL`,
  and **no endpoint may reject it for that reason.**
- **It IS a business sign-off gate.** "BLOCKING" means the owner will not issue a real first bill
  until the accountant answers. It is a human decision, and it lives outside the API by design.
- **Why it was deferred rather than assumed.** Inventing a tax treatment to unblock a sprint would
  put a fabricated compliance claim on a real bill, and would then have to be rewritten across
  issued invoices. The nullable column exists precisely so the decision can be applied *later*
  without rewriting financial history — the opposite of what guessing would have bought.
- **When the answer arrives:** write `tax_treatment` on new invoices, backfill existing rows if the
  CA requires it, and add a `CHECK` or `NOT NULL` only at that point. **No migration is needed for
  the write, and no endpoint changes.**

---

## 11. REFERENCES

| Document | Version |
|---|---|
| `docs/API.md` | v1.14 (157 endpoint ids, 156 live; admin Team & Access 7.15 endpoints 139-153; audit log 7.16 endpoints 154-155; admin inbox 8.23-8.24 endpoints 156-157; admin permission map 2.10; notification history 10.1/10.1a/10.1b; notification management §10.8-§10.11) |
| `docs/DECISIONS.md` | v1.13 (A13/ADR-017 custom auth; A14 signup/legal; A15 onboarding; A17 school verification; A20 notification management; A21 email delivery; A22 requirement master options; A23 experience month bands and multi-district filters; A24 notification history read state and deep links; A25 dynamic admin RBAC, Team & Access, audit and admin inbox) |
| `docs/SCHEMA.md` | v1.14 (46-table target including `admin_roles`, `admin_role_permissions` and `admin_audit_logs`; auth, legal, onboarding, school-verification, admin-master, notification-management, email-delivery, requirement-master-option, experience-band, notification-read-state and admin-rbac-audit schema) |
| `docs/PERMISSIONS.md` | v1.14 |
| `docs/SCREENS.md` | v2.6 (admin Team & Access `SCR-A-27`/`SCR-A-28`, audit log `SCR-A-29`, inbox `SCR-A-12`) |
| `docs/BUSINESS_RULES.md` | v1.4 |
| `docs/ADMIN_SOP.md` | v1.8 |
| `docs/PRD.md` | v1.7 |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 (baseline; Prisma Migrate owns go-forward) |
| `apps/api/prisma/migrations/20261226100000_admin_rbac_audit/migration.sql` | applied (admin roles, role permissions, audit logs and admin user columns) |
| `docs/TECHNOLOGY.md` | v1.6 (approved build blueprint; owns logging, metrics and alerts) |
| `apps/api/prisma/seed.sql` | v8 |
| `packages/contracts/src/error-codes.ts` | canonical error catalog: 101 codes (97 active, 4 inactive) |
| `SYSTEM_ARCHITECTURE.md` | v1.1 (superseded 2026-11-24; historical) |

Sections of the retired API v2.9 source restated above: §2.1 pagination params · §2.2 envelope,
`fields[]`, list envelope, never-leak · §2.3 statuses and the 404-vs-403 rule · §2.3a request
correlation · §4.2 documents · §4.5 master data ·
§4.6 / 4.6a agreement · §4.7 agreement gate · §5.1–5.5 requirements · §6.4 teacher override ·
§7.1 send request · §7.8 school messages and PATCH seen · §8.0 school scope (a)(b)(c)(d) ·
§8.1–8.8 pipeline · §9.0–9.13 commissions and invoices · §10.4–10.5 notifications · §11 registry ·
§11a guard order · §12 rate limits · §14 internal jobs.

---

**Document status: Complete.** All five interface gaps closed at API v2.8; the
two defects in this file repaired at v2.1 against API v2.9; custom auth aligned at v2.2 on 2026-11-30;
legal aligned at v2.3 on 2026-12-01; onboarding aligned at v2.4 on 2026-12-05; school verification aligned at v2.5 on 2026-12-06; admin master data aligned at v2.6 on 2026-12-06; admin master filters aligned at v2.7 on 2026-12-06; PIN location errors aligned at v2.8 on 2026-12-18; notification management aligned at v2.9 on 2026-12-22; strict single-request aligned at v2.10 on 2026-12-24; requirement master options aligned at v2.11 on 2026-12-25; experience month bands and multi-district filters aligned at v2.12 on 2026-12-25; notification history read state aligned at v2.13 on 2026-12-25; admin RBAC, Team & Access, audit, inbox and canonical registry counts aligned at v2.14 on 2026-12-26. One item (§10.1, GST/TDS) remains open and is not a specification's to close. The canonical registry is 101 codes: 97 active, 4 inactive (`packages/contracts/src/error-codes.ts`).