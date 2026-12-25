# RBMTutorHire - Business Rules

| Item | Details |
| --- | --- |
| Product | RBMTutorHire - managed teacher-hiring marketplace, Delhi NCR |
| Version | v1.4 (strict single-request rule, 2026-12-24) |
| Status | Draft - blocked on accountant review (D2) |
| Contract sources | `docs/API.md` v1.14 (157 endpoint ids; 156 live), `docs/SCHEMA.md` v1.14, `docs/PRD.md` v1.7, `docs/ADMIN_SOP.md` v1.8, `docs/PERMISSIONS.md` v1.14, `docs/MESSAGES.md` v1.11, `docs/JOBS.md` v1.8, `docs/PIPELINE.md` v1.5, `docs/DECISIONS.md` v1.13 |
| Data sources | `apps/api/prisma/migrations/0001_baseline/migration.sql` v9, `apps/api/prisma/seed.sql` v8 |
| Error source | `docs/API_ERROR_SPECIFICATION.md` v2.14 (101 codes: 97 active, 4 inactive) |

This is the canonical business-rule reference. `docs/API.md` and `docs/SCHEMA.md` remain authoritative for endpoint contracts and database shape. When this file and a contract document disagree, the contract wins.

## 1. Overview

The platform is a managed marketplace: a school posts a requirement, the admin sources 3-6 teachers to obtain a shortlist of 2-4 interested, verified teachers within 48 hours, and the teacher pays the placement commission after first salary and 30-day retention. The school pays zero.

Core properties:

- One admin (owner) runs the MVP; more admins join by invite.
- Pipeline and money outcomes are audited.
- Commission rate is evidence-backed by the teacher's accepted agreement.
- No default commission rate exists.
- No school receivable, payout or financial profile exists.

## 2. Pipeline state machine

The 11 statuses are:

`sourced -> sent -> interested -> sent_to_school -> selected -> interview_scheduled -> interview_completed -> final_selected -> joined | rejected | expired`

Any transition not listed here returns `409 INVALID_STAGE_TRANSITION`.

### 2.1 Allowed transitions

| From | To | Trigger |
| --- | --- | --- |
| `sourced` | `sent` | Not used by the send API; `sourced` is an optional pool state |
| `sent` | `interested` | Teacher replies YES |
| `sent` | `rejected` | Teacher replies NO; no strike |
| `sent` | `expired` | Daily job 48 hours after send; no strike |
| `interested` | `sent_to_school` | Admin sends profile to the school |
| `sent_to_school` | `selected` | School selects candidate |
| `sent_to_school` | `rejected` | School rejects with a reason |
| `selected` | `interview_scheduled` | School schedules interview |
| `interview_scheduled` | `interview_completed` | School marks interview done |
| `interview_scheduled` | `rejected` | School reports no-show, or teacher declines |
| `interview_completed` | `final_selected` | School final-selects |
| `final_selected` | `joined` | School marks joined with salary details |
| Any non-terminal state | `rejected` | School or admin rejects with reason, `reason_source` and `rejected_at` |
| Any state | Resynced state | Admin correction with a reason log |

Notes:

- `sourced` is optional and has no deadline. The send endpoint creates the row directly in `sent` and writes `expires_at = sent + 48h`.
- A delivered request can never miss the 48-hour expiry.
- Teacher departure is not a pipeline status. There is no `replacement` or `left` status.
- Re-sourcing is a manual admin action on the same requirement.

### 2.2 Guards on actions

- Send-to-school requires the teacher to be `interested` and approved.
- Mark-joined requires `salary_confirmed = true` and the documented first-month gross salary.
- Mark-joined creates the commission in `pending` only. It does not make it payable, confirm it or invoice it.
- Contract gap: API v2.9 accepts `salary_confirmed` as a boolean and does not explicitly reject `false`; the product rule requires `true`. Treat `false` as invalid even if the current endpoint accepts it.
- Contract gap: API v2.9 send-to-school (endpoint 57) does not re-check `requirements.status = 'open'`. The product rule still requires an open requirement.
- Joined is the only point where the school identity is revealed to the teacher.
- A teacher appears once per requirement: `UNIQUE (requirement_id, teacher_id)`.
- One `(requirement, teacher)` row is allowed for the row's lifetime. 8.1 never reuses or updates an existing row, including `rejected`, `expired` or `joined`; any repeat returns `409 ALREADY_REQUESTED`. A replacement must be a different teacher with no existing row for the requirement.
- A commission is created once per `(requirement, teacher)`.
- The commission state machine has exactly five states: `pending`, `confirmed`, `invoiced`, `paid`, `cancelled`.
- `eligible` is not a commission status. `commission_eligible` is a generated flag: `first_salary_received AND retention_period_completed`.
- Sending a request requires the teacher to have accepted the current commission terms; otherwise `409 AGREEMENT_REQUIRED`.

## 3. Commission rules (teacher-paid)

### 3.1 Who pays

- The school pays **zero**. The platform never charges, invoices or deducts from a school.
- The teacher is the sole commission payer.
- `payer_role = 'teacher'` for every new commission.
- Historical school-paid records are preserved with `payer_role = 'school'` and governed by the rules in force when they were created. Do not rewrite historical financial records.

### 3.2 Rate and amount

- Rate: 30-50% of the teacher's first-month gross salary per successful placement.
- The applicable rate is the rate the teacher accepted. There is no default rate.
- `commission_amount = GREATEST(ROUND(salary_amount * commission_rate / 100), min_commission)`.
- `min_commission = INR 6,000`.
- A rate outside 30-50 returns `400 COMMISSION_RANGE`.
- Salary basis is the documented gross salary recorded at `mark-joined`.
- At `mark-joined` the commission copies `commission_rate` and `min_commission` from the teacher's current agreement acceptance and records `agreement_acceptance_id`.
- The school cannot supply or influence the rate.

### 3.3 Eligibility

Joining does not make the commission payable. Both conditions must hold:

1. `first_salary_received = true` with `first_salary_date` recorded.
2. `retention_period_completed = true` at the 30-day mark.

`commission_eligible` is `GENERATED ALWAYS AS (first_salary_received AND retention_period_completed) STORED`. It is read-only to application code and is never a status or a third admin toggle.

Only an admin records first salary. A school has no commission or payment endpoint. The moment money becomes owed is `confirmed_at`, stamped when the admin confirms through endpoint 72.

### 3.4 Lifecycle

| State | Meaning |
| --- | --- |
| `pending` | Created at mark-joined; not yet owed and not shown as a demand |
| `confirmed` | Both eligibility conditions hold and the admin confirmed; money is now owed |
| `invoiced` | Exactly one active invoice exists |
| `paid` | Set only when the invoice is marked paid with verified payment |
| `cancelled` | Before paid, cancellation reason recorded; history retained |

- Confirm re-validates both conditions; otherwise `409 COMMISSION_NOT_ELIGIBLE`.
- A commission cannot become paid because an invoice was generated.
- Cancelling an invoice frees the commission to be re-invoiced.
- Every commission state change carries actor, timestamp and reason.

### 3.5 Teacher leaves before first salary

- No commission is owed and no invoice is created.
- Record the departure through endpoint 82; it cancels the commission and records `left_before_first_salary`, `no_commission_reason`, `cancel_reason`, `cancelled_at` and `cancelled_by`.
- Retain the row for history.
- The 30-day free re-source rule still applies.
- The `left_within_30_days` strike applies independently: a teacher can owe nothing and still hold a strike.

### 3.6 School payout guard

Removed. There is no school receivable to guard, and `409 PAYOUT_GUARD_BLOCKED` is not returned by requirement creation or admin request.

### 3.7 Invoice rules

- One commission has at most one active (non-cancelled) invoice. Creation is idempotent: a repeat returns the existing invoice.
- Invoice number is system-generated: `RBM-INV-{YYYY}-{6-digit sequence}`, with the year taken from the issued date.
- The number is claimed transactionally from a per-year counter; concurrent invoices cannot collide, and a failed invoice returns its number to the pool.
- The admin never types, retypes or reuses an invoice number. Gaps in the sequence are normal.
- `invoices.due_date` is the single due date; the commission has no due date of its own.
- The amount is the commission amount, verified before insert.
- An invoice may be marked paid only with `payment_mode`, `transaction_ref` and `verified_by`; the payment date and verifier are mandatory.
- Cancelling a commission that is already invoiced and has a first-salary record is refused with `409 INVOICE_EXISTS`. Cancel the invoice first, then the commission.

### 3.8 Departure, strike and replacement

- If the joined teacher leaves within 30 days, the requirement is free to re-source on the same requirement.
- The replacement teacher carries no new commission.
- Contract gap: endpoint 66 creates a pending commission on every `final_selected -> joined` transition, and uniqueness is per `(requirement, teacher)`. A replacement would therefore receive a new commission. The product rule remains no new commission; do not implement a separate suppression path until the API contract is resolved.
- Outcomes:
  - Left before first salary: no commission owed.
  - Left after first salary, before confirmation: commission cancelled; no invoice.
  - Left after confirmation: commission stands and remains collectable.
- Leaving within 30 days is one qualifying `left_within_30_days` strike in the same 3-strike system. It never creates, preserves or increases a payable commission.
- Record departure through endpoint 82 with `reason` and `months_retained`; endpoint 82 reports `strike_required` when applicable.
- Re-source is manual on the same requirement. There is no auto-source, no new requirement and no replacement-chain table.
- A teacher who leaves after 30 days has no replacement obligation and no 30-day strike; record `months_retained` for the flywheel.

### 3.9 Tax

GST, TDS, withholding and other tax treatment are not decided here. `tax_treatment` remains nullable. This is a business sign-off gate, not a validation rule: no code path may reject an invoice solely for a NULL `tax_treatment`.

Teacher-paid collection may make the platform a withholding party. This is a different compliance shape from a B2B invoice and remains unresolved. Refer to the accountant/CA before the first real invoice.

### 3.10 Agreement and disclosure

The teacher agreement is the primary acceptance point for commission terms and is a required onboarding step.

Before accepting, the teacher must see in plain language:

- A placement commission applies.
- The teacher pays it; the school pays none.
- The 30-50% band and the exact rate applicable to that teacher.
- The INR 6,000 minimum.
- First salary must be received before commission becomes payable.
- The 30-day retention condition.
- Invoice and payment terms.

The exact rate is rendered into the text before acceptance. A teacher is never shown only a range and is never told a 40% default.

Live terms live in `platform_settings`. An admin publishes a new version through `POST /v1/admin/agreement/terms` (endpoint 29). No deploy is needed to change a rate.

Acceptance evidence stores the exact `terms_version`, rate, minimum, text snapshot, timestamp and IP/user-agent. A bare "I agree" with no stored version is not acceptable.

Publishing never rewrites history. A past acceptance stays tied to its version, rate, minimum and text. A new version applies to new placements after the teacher accepts it.

At mark-joined the commission copies the accepted rate and records `agreement_acceptance_id`. It never defaults to 40%.

Anti-bypass applies only to a teacher who was shown and accepted the applicable terms. A teacher without a current acceptance cannot be sent a request (`409 AGREEMENT_REQUIRED`).

`teacher_joined_reveal` restates the accepted rate, minimum and conditions at joined. It is a secondary restatement, not a substitute for the agreement.

## 4. Strikes and trust

### 4.1 Strike types

One strike system, one threshold: **3 strikes = automatic permanent ban**.

| Type | Meaning |
| --- | --- |
| `no_show` | Teacher missed a scheduled interview; system-issued by endpoint 64, which also rejects the candidate |
| `direct_to_school` | Teacher bypassed the platform to a school |
| `fake_documents` | False or manipulated documents |
| `left_within_30_days` | Teacher left within 30 days of joining |

Rules:

- Every strike carries a reason.
- Admin-issued strikes name the admin.
- `no_show` is the only strike with no actor (`added_by = NULL`). An admin may record one manually only when discovered later, and must never duplicate the automatic strike.
- On the third strike the ban is instant: no pool visibility, no new requests, existing pipeline halted.
- Expiry never increments strikes. Declining a request or interview never increments strikes.
- A `left_within_30_days` strike never creates, preserves or increases a payable commission.
- Banning uses `POST /v1/admin/users/{id}/ban` (endpoint 6), which writes the local suspension fields and revokes every `auth_sessions` row. There is no external auth-provider call.
- Unban clears the flags but does not restore old sessions; the teacher must sign in again.

### 4.2 Teacher approval and school verification

- Teacher approval is manual. Rejection requires a reason and is logged in `teacher_verification_history`.
- Approval and rejection send `teacher_approved` / `teacher_rejected` by email and in_app; the rejection copy carries the teacher-facing reason.
- A rejected teacher may correct and resubmit, returning to `approval_status = 'pending'`; manual review is repeated.
- The 24-business-hour review target is an operating goal, not an automated deadline. There is no auto-reject.
- Bulk approve is idempotent; bulk reject applies only to `pending` teachers and shares one reason. Partial failure is reported per item.
- Only approved and not-banned teachers are requestable.
- Contract gap: API v2.9 checks teacher approval and soft-delete at send request (endpoint 46) but does not check `teachers.is_banned`. Treat a banned teacher as ineligible even if the current endpoint does not reject it.
- Schools require admin approval for marketplace actions. New school accounts use onboarding version 2 and may prepare draft requirements while pending, but cannot publish or receive candidates until approved. Existing schools on version 1 are grandfathered.
- School verification gates both **publishing and sourcing**:
  - Endpoint 46 (send request) and endpoint 57 (send to school) return `409 SCHOOL_NOT_VERIFIED` until the school is approved.
  - Requirement publish (`draft -> open`) at endpoint 6.5 returns `409 SCHOOL_NOT_VERIFIED`; a pending school may still create and edit its own drafts.
  - Teacher responses at endpoints 50 and 51 are not gated; a live request must not fail mid-flow if school approval is later withdrawn.
- School onboarding requires a verified contact phone and contact email. Verification documents (registration certificate, board recognition, address proof, signatory ID) are optional. Admins preview but do not approve each document.
- Critical profile edits reopen review: legal name, board, school type, address, district, phone, email or documents. Non-critical edits do not.
- Verification is light-touch and batched: working phone, district, board, spot check. It is separate from the teacher evidence queue and keeps `school_verification_history`.
- Block (`schools.is_active`) and verification (`schools.approval_status`) are independent. Unblocking does not approve; approving does not unblock.
- A blocked school keeps reads and evidence writes (profile, contact, documents) and is refused marketplace writes with `409 SCHOOL_BLOCKED`.
- `docs/API.md` v1.14 does not assign `SCHOOL_BLOCKED` to admin sends: an approved but blocked school can still be sent a candidate. Do not invent a block gate; treat this as a source gap.

### 4.3 Role selection and school data scope

- A user self-selects teacher or school at registration. `admin` is never self-selectable and is created only by invite.
- Role selection is not approval: a new teacher is not requestable until approved; a school cannot publish or receive candidates until approved.
- Onboarding version 2 requires complete profile, verified contact phone and verified contact email before submission. The current implementation does not yet enforce this; the contract does.
- A school may read a candidate only when both hold:
  1. The requirement belongs to that school.
  2. The candidate is at `sent_to_school` or later, including the school's own rejections.
- Anything else returns `404`, not `403`, so an ID cannot be used to discover that a record exists.
- A school never sees teacher documents, strikes, verification history, agreement terms or financial records.

## 5. Location and sourcing

- Location is State -> District only. Teachers mark 1-10 districts.
- Matching priority uses district overlap with the requirement.
- NCR master includes Delhi's 11 administrative districts, Gurugram, Faridabad, Noida, Greater Noida, Gautam Buddha Nagar and Ghaziabad.
- `apps/api/prisma/seed.sql` also carries nearby non-NCR Haryana/UP districts as inert spares; overlap >= 1 prevents an out-of-area teacher from entering a shortlist.
- No teacher preference field exists. Admin sourcing is FIFO by sourced timestamp to avoid gaming.
- Matching is an admin judgement. The API enforces approval, agreement, requirement-open and duplicate-row guards; it does not enforce subject/class/experience overlap. Do not present matching as an API guarantee.

## 6. Notification rules

Every pipeline action enqueues a notification for the affected role.

- Delivery is asynchronous through the Postgres outbox. A provider failure never rolls back or fails the business action.
- WhatsApp is used only when `whatsapp_verified = true` and the template is approved in Meta. An unapproved template is skipped, not attempted.
- There is no automatic cross-channel fallback. A failed, skipped or cancelled channel is never replaced by another channel.
- Delivery also obeys the admin-only per-role channel settings (`email`, `in_app`, `whatsapp`) in 10.8-10.9. The protected keys `otp_verification`, `auth_verify_email`, `auth_reset_password`, `auth_admin_invite` and `school_contact_verify` ignore those settings.
- Disabled pending rows are cancelled by the worker before any provider call with `status = cancelled` and truncated `error_message = 'Channel disabled for role.'`; no alternate channel row is created.
- Admin-only manual retry (10.11) applies to the same failed/cancelled email row, channel and template only when `can_retry` is true; WhatsApp and in-app rows are read-only. The redacted delivery log is 10.10.
- Every business template key is also in-app. The three email-only auth keys are not. `admin_teacher_response` has no email row.
- Current inventory is 25 template keys / 56 channel rows: 11 WhatsApp, 24 email, 21 in-app (admin RBAC, audit and inbox add no template rows).
- `{{school_name}}` appears in exactly four of the 23 keys:
  - `admin_new_requirement`
  - `admin_teacher_response`
  - `teacher_joined_reveal`
  - `school_interview_response` (to the school's own user only)
- `teacher_joined` is the admin-facing notice and carries no school name. Do not confuse it with `teacher_joined_reveal`.
- School interview accept/decline (8.6) notifies only the school user on email + in-app, with `entity_ref = <requirement_teacher_id>:interview:<accepted|declined>`. No admin row is created; repeating the same response is idempotent and the opposite later response creates distinct rows.
- Inbound WhatsApp teacher replies use `YES <code>` / `NO <code>` mapped through `requirement_teachers.short_code`. Each new request row gets its own code; an existing `(requirement, teacher)` row is never re-sent.
- Unknown or malformed WhatsApp text is acknowledged with `200`, logged and ignored. No auto-reply template exists; do not send one.
- Repeating notifications are idempotent per send, not per entity. `notification_logs.entity_ref` is scoped to the send, for example `<invoice_id>:<date>` for a daily reminder or `<strike_id>` for a strike.
- The OTP verification message remains a P0 contradiction: the intended recipient is not yet WhatsApp-verified, and the worker gate skips it. No exception is defined; do not bypass the gate silently.

## 7. Auth and security rules

Authentication is application-owned custom auth on RDS.

- Login is email + password. WhatsApp OTP is never a login channel.
- Passwords are 8-128 characters, Argon2id hashes, rejected if common. Never echoed or logged.
- Email verification is required before login. Verification links are single-use, 24-hour tokens.
- Access token: HS256 JWT, 15 minutes, issuer `rbm-api`, audience `rbm-web`, `sub = users.id`.
- Refresh token: 32 random bytes, SHA-256 hash stored in `auth_sessions`, 30-day family lifetime, rotated on every use.
- Refresh cookie: `rbm_refresh`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/v1/auth`, no `Domain`.
- Reuse of a replaced or revoked refresh token revokes the family and fails closed.
- Logout, ban, password reset and password change revoke sessions. Unban does not restore old sessions.
- Password reset tokens last 1 hour; admin invites last 7 days; all are single-use.
- Admin invite creates an inactive admin with `password_hash = NULL`; acceptance activates the account. Admin is never self-registered.
- Login lockout: five failed password attempts in 15 minutes locks the account for 15 minutes (`429 ACCOUNT_LOCKED`).
- Rate limits: login 10 per 15 minutes per IP and per email; refresh 60 per hour per family; resend verification/forgot password 3 per hour per email; verify/reset/invite accept 10 per hour per IP; change password 5 per hour per user.
- General API rate limiting is an edge concern; no new per-route business counters are defined beyond OTP and auth.
- WhatsApp OTP is separate from auth email verification: 6-digit, 10-minute expiry, 3 attempts per hour and 5 per day, 60-second resend cooldown, stored in `otp_logs`.
- OTP codes are stored as hashes after the S-07 pre-launch migration; OTP verification is launch-gated until S-07 ships.
- A valid JWT with no local `users` row returns `403 NO_LOCAL_ACCOUNT`.
- Ban state and account status are never read from the token body; the API reloads the `users` row.

## 8. Data rules

- Teacher MVP documents: photo, qualification certificate, resume. Aadhaar is not collected in the MVP.
- Documents are stored privately in S3; metadata is in `teacher_documents`.
- Soft delete: teachers use `is_deleted` + `deleted_at`; there is no `teachers.is_active`. Schools use `is_active`. Users use `account_status` plus `is_active`.
- There is no `users.is_banned`; the ban service writes `users.account_status`, `teachers.is_banned`, `teachers.account_status` and `banned_at`.
- Audit tables keep history: strikes, verification, notification logs and pipeline history.
- IDs are UUIDs and are not exposed to unauthorized roles.
- Money is `NUMERIC`; no floats. Commission math runs on the server, never from client input.
- Email is stored lower-case with a unique lower-email constraint after the custom-auth migration.
- No RLS policies exist. Endpoint services enforce role, ownership and projection rules; do not assume database RLS.
- There is no hard-delete endpoint. School deletion is a block; requirement deletion is a close.

## 9. Background jobs

| Job | Schedule | Action |
| --- | --- | --- |
| Expire requests | Daily 02:00 IST | `sent` rows past `expires_at` -> `expired`; no strike |
| Retention | Daily 02:00 IST | Set `retention_period_completed` at the 30-day mark; generated eligibility follows; never auto-confirm |
| Commission reminders | Daily 02:00 IST | Overdue invoices -> `teacher_commission_reminder` to the teacher |
| OTP cleanup | Hourly | After S-07, delete `otp_logs` older than 48 hours; also purge used/expired auth tokens and sessions |

- Jobs are idempotent and log every action.
- The current retention job does not perform a separate active check. If a departure is known, record it through endpoint 82 instead of letting retention complete.
- The scheduler is mandatory: without the retention job no commission becomes eligible.
- `docs/JOBS.md` is the full job contract; internal routes are endpoints 90-93.

## 10. Commission math quick check

Illustration only. The real rate is the rate the teacher accepted.

| First-month gross | Rate | Calculated | Charged |
| --- | --- | --- | --- |
| INR 40,000 | 40% | INR 16,000 | INR 16,000 |
| INR 12,000 | 50% | INR 6,000 | INR 6,000 |
| INR 8,000 | 40% | INR 3,200 | INR 6,000 (floor) |

The INR 8,000 example means the teacher pays 75% of first salary. The floor is retained by decision and is materially harsher on a teacher than on a school. Revisit with the owner if complaints or volume make it a problem (D10).

## 11. Resolved decisions

- Departure/replacement: no auto-pick; admin restarts on the same requirement; free re-source; replacement carries no new commission; the replacement teacher must have no existing row on that requirement, and rejected/expired rows are never reused.
- Strike warnings: warning after strikes 1 and 2; third strike bans instantly with no grace period.
- Late fee: none. The school payout guard is removed.
- Commission payer: teacher.
- Eligibility: first salary AND 30-day retention.
- Teacher leaves before first salary: no commission, no invoice, no re-source fee.
- Minimum commission: retained at INR 6,000; rate band remains 30-50%; no default rate.
- Invoice numbering: system-generated; admin never types it.

## 12. Decision register

Closed:

- A rejected teacher may correct and resubmit immediately; manual re-approval each time.
- Replacement is manual on the same requirement, free, with no new commission.
- One `left_within_30_days` strike under the existing 3-strike policy.
- Teacher document set is photo, qualification certificate and resume; no Aadhaar.
- Invoice number format and series are generated as described in section 3.7.

Open:

| ID | Item | Status | Effect |
| --- | --- | --- | --- |
| D2 | GST/TDS/withholding for a teacher-paid commission | **Blocking** | CA review before the first real invoice; `tax_treatment` stays nullable |
| D10 | Whether the INR 6,000 floor should be capped as a percentage of salary | Open, non-blocking | Flat floor remains in force |

Do not add speculative items here.

## 13. Approvals and pins

| Item | Details |
| --- | --- |
| Author | owner (unnamed - fill at sign-off) |
| Reviewers | team (unnamed - fill at sign-off) |
| Status | Draft - blocked on accountant review (D2) |
| References | `docs/PRD.md` v1.7, `docs/API.md` v1.14 (157 endpoint ids; 156 live), `docs/SCHEMA.md` v1.14 (46 tables), `docs/ADMIN_SOP.md` v1.8, `docs/PERMISSIONS.md` v1.14, `docs/MESSAGES.md` v1.11 (25 keys / 56 rows), `docs/JOBS.md` v1.8, `docs/PIPELINE.md` v1.5, `docs/DECISIONS.md` v1.13 (A25), `docs/API_ERROR_SPECIFICATION.md` v2.14 (101 codes: 97 active, 4 inactive), `apps/api/prisma/migrations/0001_baseline/migration.sql` v9, `apps/api/prisma/seed.sql` v8 |

### 13.1 Conversion reconciliation

The Markdown was converted from the BUSINESS_RULES v2.8 source and reconciled to the current contracts:

- Supabase auth rules were replaced with the custom email/password, JWT and `auth_sessions` model.
- The stale "admin enters invoice number" line was corrected to the system-generated `RBM-INV-{YYYY}-{6-digit}` rule.
- Notification counts aligned to the current inventories (now 25 keys / 56 rows), including school submission, contact-email verification, school interview response and pipeline notifications, with unknown WhatsApp replies logged and ignored; admin RBAC, audit and inbox add no template rows.
- Old API section numbers were replaced with current endpoint numbers.
- Blocked-school behavior is aligned to the current contract: block stops enumerated school writes but does not gate admin sends.
- The retention job no longer claims a separate active check.
- Matching is labelled an admin judgement because the API does not enforce subject/class/experience overlap.

### 13.2 Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.4 (strict single-request rule) | 2026-12-24 | 8.1 rejects every existing `(requirement, teacher)` row with `ALREADY_REQUESTED`, including rejected and expired rows; no row reuse or re-send ever; replacement must be a different teacher. |
| v1.3 (notification management) | 2026-12-22 | Added role-level channel settings, protected keys, disabled-row cancellation, explicit no automatic fallback, redacted admin log and same-row email-only retry; no template or business rule change beyond notification delivery. |
| v1.2 (8.6 school interview response) | 2026-12-22 | School-only `school_interview_response` (email + in-app) added for 8.6 accept/decline; counts to 23/52; school-name exception extended for the school's own user. |
| v1.2 | 2026-12-06 | School verification gate: approved-only publishing/sourcing, verified contacts, optional documents, draft requirements, critical-edit re-review and verification history; counts to 120 operations and 22/50 templates. |
| v1.1 | 2026-12-05 | Onboarding review loop: approval/rejection notifications, bulk decisions, 24-business-hour target; counts to 110 operations and 20/47 templates. |
| v1.0 | 2026-11-30 | Markdown conversion of the BUSINESS_RULES v2.8 source; custom auth, current endpoints, invoice numbering, 18/43 notifications and API v2.9 behavior reconciled |
