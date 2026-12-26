# Pipeline Specification

Version: Final v1.5 (2026-12-24)

| Field | Value |
| --- | --- |
| Status | Final v1.5. This document owns pipeline state, transition legality and stage semantics. |
| Scope | The 11-state requirement-teacher pipeline, transition guards, school visibility, rejection/no-show rules, notification events, interview notes/feedback and the reveal boundary. |
| One line | The pipeline is a legal-transition model; school verification and teacher approval gate sharing, the school name reaches the teacher only at `joined`, and no stage is inferred from UI copy. |
| Authority | `docs/API.md` owns routes, guards, payloads and errors. This document owns pipeline state and transition semantics. |
| Derived from | `docs/API.md` v1.14 (157 endpoint ids; 156 live); `docs/API_ERROR_SPECIFICATION.md` v2.14; `apps/api/prisma/migrations/0001_baseline/migration.sql` v9; `apps/api/prisma/seed.sql` v8; `docs/PRD.md` v1.7; `docs/BUSINESS_RULES.md` v1.4; `docs/PERMISSIONS.md` v1.14; `docs/ADMIN_SOP.md` v1.8; `docs/MESSAGES.md` v1.11; `docs/TECHNOLOGY.md` v1.6. |

## 0. How to use this document

### 0.1 Authority

1. `docs/API.md` is the route and guard truth. No section below adds a route, error code, request field or response field.
2. This document is the transition truth. A state move not listed in section 5 is illegal and returns `409 INVALID_STAGE_TRANSITION` where an API route applies.
3. `docs/SCHEMA.md` owns table shape. It documents the 11 status values, nullable fields, constraints and S-IDs. It does not enforce transition order.
4. `docs/PERMISSIONS.md` owns role scopes and projections. This document invokes those rules; it does not redefine them.
5. `docs/BUSINESS_RULES.md` owns the product and commercial intent. Where it disagrees with the API, this document records the conflict and follows the API unless stated otherwise.
6. `docs/JOBS.md` will own schedules and job internals. This document only names the pipeline effect of the expiry job.
7. `docs/MESSAGES.md` owns final notification copy. This document names which events fire and which template keys exist; it does not add templates.
8. `docs/TECHNOLOGY.md` owns the approved build blueprint. It does not add pipeline behaviour.
9. `docs/DECISIONS.md` records A, D, O and ADR IDs. New statuses, routes, codes or fields require a decision record and a contract update.
10. Endpoint numbers match `docs/API.md`. Older source numbers in the `.txt` files are not used here.

### 0.2 What this document is not

- Not an implementation guide. It does not prescribe Express controllers, ORM code, queues or folder layout.
- Not a UI specification. Screen names and visual masking belong in `SCREENS.md` and `UI_DESIGN.md`.
- Not a permission matrix. See `docs/PERMISSIONS.md`.
- Not a money lifecycle specification. See `docs/API.md` section 9 and `docs/BUSINESS_RULES.md` section 3.
- Not an audit log. The v9 baseline has no pipeline transition table and no `requirement_teachers.updated_at`; `pipeline_status_history` records admin resync changes only, so `stage_history` remains synthesised (S-30).
- Not a promise that every business sentence is implemented. Section 14 records the gaps.

### 0.3 Source conflicts and interpretations

| Item | Handling in this document |
| --- | --- |
| `docs/BUSINESS_RULES.md` says any stage may move to `rejected`. | The API is narrower. A school may reject only shared, pre-joined stages; a teacher may reject only from `sent` or `interview_scheduled`; a no-show is system-issued; an admin may set `rejected` only through 8.22, without a persisted reason. The matrix in section 5 governs. |
| `docs/PRD.md` ADM-3 says an admin adds a teacher to a requirement pool as `sourced`. | Resolved by 8.1a (`POST /v1/admin/requests/source`) and 8.1b (`POST /v1/admin/requests/{id}/send`): bulk source creates `sourced`, then a Sourced card is sent to `sent` with a short code and 48h expiry. |
| `docs/BUSINESS_RULES.md` 3.7 and 11.1, `docs/PRD.md` and API 9.15 say the replacement teacher carries no new commission. | API 8.21 creates a commission for every `final_selected -> joined` row. This is unresolved. Do not implement replacement-specific suppression until decided; section 8 follows 8.21 as written and flags the conflict. |
| API 8.16 calls a `joined` candidate a shared-stage row and also refuses an already terminal row. | This document treats `joined` as terminal success. A school cannot reject a joined row; post-join departure is a commission action through 9.15. Needs confirmation; recorded in API section 16.1. |
| `docs/BUSINESS_RULES.md` requires `salary_confirmed = true` at mark-joined; API 8.21 accepts a boolean. | Service must refuse `false`. With no dedicated code in the registry, use `400 VALIDATION_ERROR`. Flagged in section 14. |
| The 48-hour deadline is strict in prose, but the expiry job is daily and 8.5 gates only on `status = sent`. | Follow API: a row remains answerable until the job changes it. If a strict cutoff is required, 8.5 must check `expires_at`; that is a contract change. Flagged in section 14. |
| API 8.12 does not re-check `requirements.status = 'open'`. | Follow API as written. Closing a requirement after a teacher said YES does not cancel the row or prevent 8.12. Flag for confirmation. |
| 8.15 and 8.19 promise notifications. | Resolved by `20261223100000_pipeline_notes_history_notifications`: 8.15 enqueues `teacher_selected` (email + in-app to the teacher, no school name) and 8.19 enqueues `admin_interview_no_show` (email + in-app, one row per active admin). Neither key has a WhatsApp template. 8.6 is resolved by `school_interview_response` (email + in-app to the school user only). |
| API guard order names teacher ban/deletion, but 8.1 has no banned-teacher code and a banned teacher has no dedicated refusal code anywhere. | Exclude banned teachers from the pool and refuse the send as a state conflict. Do not invent `TEACHER_BANNED`. Flagged in section 14. |
| `stage_history` is synthesised, not stored; `status_history` is persisted for admin resync only. | Show only what surviving timestamps support and do not fabricate times or claim a complete audit trail. Admin resync history is read from `pipeline_status_history`. See S-30 and section 3.4. |

## 1. Scope and invariants

1. The pipeline runs per `(requirement_id, teacher_id)` row, not per requirement. One requirement with N seats has N pipeline rows over time.
2. There are exactly 11 status values: `sourced`, `sent`, `interested`, `sent_to_school`, `selected`, `interview_scheduled`, `interview_completed`, `final_selected`, `joined`, `rejected`, `expired`.
3. Terminal states are `joined`, `rejected` and `expired`. `joined` is terminal success; `rejected` and `expired` are terminal exits.
4. `sourced` is an optional pool entry. It has no `expires_at` and no school visibility. No API route creates it and no API route moves it to `sent`; use 8.1 to create a delivered request.
5. Sending a request creates the row directly in `sent` and sets `expires_at = now() + 48h`. Delivery is the send; there is no separate delivery step.
6. A teacher can appear once per requirement. `UNIQUE (requirement_id, teacher_id)` exists, but both columns are nullable in v9 (S-04); the service must reject nulls and rely on the constraint as a backstop.
7. One `(requirement, teacher)` pair has at most one pipeline row for its lifetime. 8.1 never reuses or updates an existing row, whatever its status. Any repeat, including rejected or expired, returns `409 ALREADY_REQUESTED`.
8. Teacher departure is recorded on the commission through 9.15, then a replacement teacher is sourced manually through 8.1. The replacement must be a different teacher who has no existing row for the requirement.
9. There is no auto-source, no auto-replacement, no `replacement` status and no `left` status.
10. A school sees a candidate only from `sent_to_school` onward, plus its own rejected candidates. There is no global teacher pool and no school-side teacher search.
11. `reason_source` is always derived from the authenticated actor. It is never read from the request body.
12. No API projection exposes teacher phone or email to a school, school contact details to a teacher, teacher documents or strikes to a school, or commission data to a school.
13. The school name is revealed to the teacher only at `joined`, in `teacher_joined_reveal` and in the teacher request projection after the reveal.
14. The database does not enforce transition order, required fields per status, the 48-hour rule, the short-code alphabet, or one-row-per-send semantics. The service must enforce all of them.
15. Business writes and their notification inserts happen in one transaction; provider calls happen after commit and never fail the business action.

## 2. Status model

| Status | Meaning | School visibility | Terminal | Expiry clock |
| --- | --- | --- | --- | --- |
| `sourced` | Optional admin pool entry | No | No | None |
| `sent` | Request delivered to teacher, awaiting YES or NO | No | No | Yes, 48h from send |
| `interested` | Teacher replied YES | No | No | Cleared on reply |
| `sent_to_school` | Admin shared the candidate with the school | Yes | No | None |
| `selected` | School selected the candidate | Yes | No | None |
| `interview_scheduled` | Interview date, time and mode recorded | Yes | No | None |
| `interview_completed` | School recorded a completed interview | Yes | No | None |
| `final_selected` | School confirmed the intended hire | Yes | No | None |
| `joined` | School marked the teacher joined | Yes | Yes | None |
| `rejected` | Candidate exited with a reason | Yes only when `reason_source = school` | Yes | None |
| `expired` | Teacher did not answer before expiry | No | Yes | Deadline retained |

Notes:

- `sourced` is not a resting state for a delivered request.
- `sent_to_school` is the first school-visible stage and the first school notification.
- `joined` creates the commission but does not make it payable. See section 8.
- `expired` is a status only. It never creates a strike.

## 3. Visibility and projections

### 3.1 Teacher view

A teacher reads only their own request rows through 8.3 and 8.4.

Before `joined`:

- `school` is `null`.
- No school name, contact person, phone or email is present.
- Requirement subject, class, district, salary range and hiring type are visible.
- `short_code` is visible so the teacher can match the WhatsApp request.
- Interview details appear when scheduled.
- Rejection reason and `reason_source` appear when rejected.

At `joined`:

- `school` becomes `{ "name": "string" }`.
- The same reveal is sent through `teacher_joined_reveal`.
- Commission values are read through the commission endpoints, not through the pipeline card.

### 3.2 School view

A school reads through 8.13 and 8.14.

Visible:

- Own requirements only.
- Pipeline cards at `sent_to_school`, `selected`, `interview_scheduled`, `interview_completed`, `final_selected` and `joined`.
- Rejected candidates only when `reason_source = school`.
- Candidate placement profile: name, photo, subjects, classes, districts, experience, salary expectation and verification status.
- Interview detail, stored interview notes and feedback, synthesised `stage_history` and the candidate message thread.
- Own in-app notifications.

Not visible:

- `sourced`, `sent`, `interested`, `expired` or teacher/admin-rejected candidates.
- Another school's requirement or candidate. Return `404 NOT_FOUND`, never `403`.
- Teacher documents, verification history, strikes, agreement terms, commission, invoices or payout history.
- Teacher phone or email.

A blocked school keeps read access. Its enumerated writes return `409 SCHOOL_BLOCKED`.

### 3.3 Admin view

An admin reads all requests and pipeline cards through 8.2 and the admin dashboard. Admin cards may include school and teacher identities, documents, verification history, strikes, stored interview notes and feedback, and persisted admin resync `status_history`. Admin may correct status through 8.22, but 8.22 does not change money, reason fields, interview fields or rejection metadata.

### 3.4 Stage and resync history

`stage_history` is synthesised from surviving timestamps: `created_at`, `responded_at`, `rejected_at`, interview timing and `joined_on`.

Limitations:

- There is no `updated_at`; only admin resync changes are persisted in `pipeline_status_history`, not the full set of pipeline transitions (S-30).
- `sent_to_school`, `selected`, `interview_completed`, `final_selected` and `expired` have no dedicated transition timestamp.
- A status with no surviving time may be shown with a null time, but a time must never be fabricated.

Admin resync history:

- `pipeline_status_history` is written by 8.22 only when the existing status differs from the requested status. A same-status resync writes no history row.
- Each row stores `requirement_teacher_id`, nullable `previous_status`, `new_status`, nullable `changed_by` (the authenticated admin user), and `created_at`.
- `AdminRequestCard.status_history` returns this persisted history newest-first. It is separate from the synthesised `stage_history`.
- Moving away from `joined` or to `joined` through 8.22 records only status history; it does not create or cancel a commission or rewrite rejection, expiry or interview fields.

## 4. Actors and authority

| Actor | Pipeline actions | Boundaries |
| --- | --- | --- |
| Admin | Send requests to teachers who have no existing row for the requirement through 8.1; share a candidate through 8.12; resync status through 8.22; read all requests; record departure through 9.15; issue strikes through 7.5 | No money amount or invoice number through pipeline routes. No persisted admin rejection reason. No route creates `sourced`. |
| Teacher | Read own requests; respond YES or NO through 8.5; accept or decline an interview through 8.6; read and mark own messages | No free-text send route. No pipeline overview. No school name before joined. No other candidate's data. |
| School | Read own pipeline; select, reject, schedule, complete, report no-show, final-select and mark joined through 8.15-8.21; write a school note through 8.10; mark a message seen through 8.11 | No global pool. No teacher contact details. No commission or invoice access. Writes are refused with `SCHOOL_BLOCKED` when blocked. |
| System jobs | Expire `sent` rows; mark 30-day retention; send reminders; drain notifications | Internal only. Jobs do not create candidates, confirm commissions or rewrite reasons. |
| Internal token | Internal health and job execution routes | Not a business role. Never used by teacher, school or admin clients. |

## 5. Transition matrix

An unlisted transition is illegal. Where an API route applies, an illegal move returns `409 INVALID_STAGE_TRANSITION`.

### 5.1 Entry and request response

| From | To | Actor | Route or job | Notes |
| --- | --- | --- | --- | --- |
| none | `sent` | Admin | 8.1 | New row. Creates `expires_at`, `short_code` and increments `source_count`. |
| `sourced` | `sent` | Admin | 8.1b | Sets `short_code`, `expires_at = now() + 48h`, increments `source_count` and enqueues `teacher_new_request`. |
| `sent` | `interested` | Teacher | 8.5 `yes` or inbound `YES <code>` | Sets `response = yes`, `responded_at`, clears `expires_at`. |
| `sent` | `rejected` | Teacher | 8.5 `no` or inbound `NO <code>` | Reason `declined by teacher`, `reason_source = teacher`; no strike. |
| `sent` | `expired` | System | Daily expiry job | `expires_at < now()`; no strike; job is idempotent. |

### 5.2 School-facing path

| From | To | Actor | Route | Notes |
| --- | --- | --- | --- | --- |
| `interested` | `sent_to_school` | Admin | 8.12 | First school-visible stage. Requires school and teacher approval. |
| `sent_to_school` | `selected` | School | 8.15 | Enqueues `teacher_selected` (email + in-app); no school name. |
| `selected` | `interview_scheduled` | School | 8.17 | Writes date, time, mode and `interview_status = scheduled`. |
| `interview_scheduled` | `interview_completed` | School | 8.18 with `result = selected` | Sets `interview_status = completed`. |
| `interview_completed` | `final_selected` | School | 8.20 | Final hiring intent. |
| `final_selected` | `joined` | School | 8.21 | Writes salary facts and creates the commission in `pending`. |

### 5.3 Rejection and exit paths

| From | To | Actor | Route | Notes |
| --- | --- | --- | --- | --- |
| `sent_to_school` | `rejected` | School | 8.16 | Reason required; `reason_source = school`. |
| `selected` | `rejected` | School | 8.16 | Reason required. |
| `interview_scheduled` | `rejected` | School | 8.16 | Reason required. |
| `interview_completed` | `rejected` | School | 8.16 | Reason required. |
| `final_selected` | `rejected` | School | 8.16 | Reason required; valid only before `joined`. |
| `joined` | `rejected` | School | None | Forbidden. Use 9.15 for departure. Treat `joined` as terminal. |
| `interview_scheduled` | `rejected` | School | 8.18 with `result = rejected` | Feedback stored as `reason`; `reason_source = school`. |
| `interview_scheduled` | `rejected` | School | 8.19 no-show | One automatic `no_show` strike in the same transaction. |
| `interview_scheduled` | `rejected` | Teacher | 8.6 `accept = false` | Reason `declined interview`; no strike. |
| any status | any status | Admin | 8.22 | Status-only correction. Records `pipeline_status_history` only when the status changes; reason is not persisted. Needs confirmation. |

### 5.4 In-stage and override actions

| From | To | Actor | Route | Notes |
| --- | --- | --- | --- | --- |
| `interview_scheduled` | `interview_scheduled` | Teacher | 8.6 `accept = true` | Confirms attendance; no status change; enqueues `school_interview_response` (email + in-app) to the school user only. |
| any of the 11 | any of the 11 | Admin | 8.22 | Bypasses the graph after verification. No reason, expiry, code, interview, rejection or money side effects. Records `pipeline_status_history` only when status changes. |
| `joined` | no pipeline change | Admin | 9.15 | Records departure on the commission; the old row is never reused. |

## 6. Endpoint stage rules

### 6.1 8.1 Send a request

Guards run in this order before body validation:

1. School `approval_status = approved` else `409 SCHOOL_NOT_VERIFIED`.
2. Teacher `approval_status = approved` else `409 TEACHER_NOT_APPROVED`.
3. Teacher not soft-deleted else `409 TEACHER_DELETED`.
4. Current agreement accepted else `409 AGREEMENT_REQUIRED`.
5. Requirement `status = open` else `409 REQUIREMENT_CLOSED`.
6. No existing row for the pair, regardless of status, else `409 ALREADY_REQUESTED`.

Send writes:

- `requirement_teachers.status = sent`.
- `expires_at = now() + 48h`.
- Unique six-character `short_code` from the unambiguous alphabet, excluding `O`, `0`, `I`, `1`, `S`, `5`.
- `requirements.source_count` incremented atomically.
- `teacher_new_request` enqueued to the teacher; no school name.

An existing row is never updated or re-sent, regardless of status. Rejected, expired and joined rows all return `409 ALREADY_REQUESTED` before body validation, with no new code, counter increment or notification. Success is always `201`; concurrency is resolved by `UNIQUE (requirement_id, teacher_id)` and the duplicate maps to `ALREADY_REQUESTED`.

Block and ban notes:

- `SCHOOL_BLOCKED` is not assigned to this admin action. A blocked but approved school can be sent a request and then cannot act on it.
- There is no dedicated banned-teacher code. Banned teachers must be excluded from the pool; do not invent `TEACHER_BANNED`.

### 6.2 8.5 Teacher responds

- Own row only. Another teacher's row is `404 NOT_FOUND`.
- Requires current `status = sent`; otherwise `409 INVALID_STAGE_TRANSITION`.
- `yes` writes `status = interested`, `response = yes`, `responded_at = now()` and clears `expires_at`.
- `no` writes `status = rejected`, `response = no`, `reason = declined by teacher`, `reason_source = teacher`, `rejected_at = now()` and clears `expires_at`.
- No strike for either answer.
- The school is not notified at this stage. The admin receives `admin_teacher_response`.
- Inbound `YES <code>` and `NO <code>` through 10.6 apply the same service logic after resolving the unique code and matching the sender's mobile. Unknown codes, sender mismatch or non-`sent` rows are logged and ignored with `200`.

### 6.3 8.6 Interview response

- Requires current `status = interview_scheduled`; otherwise `409 INVALID_STAGE_TRANSITION`.
- `accept = true` leaves `status = interview_scheduled` and `interview_status = scheduled`. It is an acknowledgement, not a transition.
- `accept = false` writes `status = rejected`, `reason = declined interview`, `reason_source = teacher` and `rejected_at = now()`. No strike.
- Both accept and decline enqueue `school_interview_response` on email + in-app to the school user only, with `entity_ref = <requirement_teacher_id>:interview:<accepted|declined>`; no admin row is enqueued.

### 6.4 8.12 Share a candidate with the school

- Requires current `status = interested`; otherwise `409 INVALID_STAGE_TRANSITION`.
- Requires school `approval_status = approved`; otherwise `409 SCHOOL_NOT_VERIFIED`.
- Requires teacher `approval_status = approved`; otherwise `409 TEACHER_NOT_APPROVED`.
- Writes `status = sent_to_school`.
- Enqueues `school_candidate_sent` to the school. There is no teacher-facing template for this stage.
- Does not re-check requirement status. Flag for confirmation.
- Does not apply `SCHOOL_BLOCKED`; a blocked but approved school can be handed a candidate and then cannot act.

### 6.5 School pipeline writes

| Endpoint | Source stage | Required input | Atomic writes |
| --- | --- | --- | --- |
| 8.15 select | `sent_to_school` | None | `status = selected`; enqueues `teacher_selected` |
| 8.16 reject | Shared, pre-joined stage | Non-empty `reason` | `status = rejected`, reason, `reason_source = school`, `rejected_at` |
| 8.17 schedule | `selected` | `scheduled_at`, `mode`; optional `notes` | `status = interview_scheduled`, date, time, mode, `interview_status = scheduled`, `interview_notes` |
| 8.18 complete | `interview_scheduled` | `result`; optional `feedback` | `interview_completed` or `rejected`, `interview_status = completed`, `interview_feedback` |
| 8.19 no-show | `interview_scheduled` | None | `interview_status = no_show`, `rejected`, no-show strike; enqueues `strike_warning` and `admin_interview_no_show` |
| 8.20 final-select | `interview_completed` | None | `status = final_selected` |
| 8.21 mark-joined | `final_selected` | `joined_on`, `salary_confirmed`, `salary_amount` | `joined`, salary facts, commission |

Every school write:

- Resolves the school from `users.id -> schools.user_id`, never from the body.
- Returns `404 NOT_FOUND` when the requirement or candidate is out of scope, so ids cannot be probed.
- Returns `409 SCHOOL_BLOCKED` when the school is blocked.
- Returns `409 INVALID_STAGE_TRANSITION` when the stage is wrong or terminal.

Interview result rules:

- `result = selected` moves to `interview_completed`, sets `interview_status = completed` and stores optional feedback in `interview_feedback`.
- `result = rejected` moves to `rejected`, stores feedback in `reason` when provided and also in `interview_feedback` when provided, sets `reason_source = school` and `rejected_at`, and sets `interview_status = completed`.
- `interview_notes` stores the optional scheduling notes from 8.17; both fields are nullable on `requirement_teachers` and exposed on school pipeline cards, school candidate detail and admin request cards.

No-show rules:

- The strike is automatic because a no-show is a reported fact, not an admin judgement.
- In one transaction: set `interview_status = no_show`, `status = rejected`, `reason_source = school`, `rejected_at`, and insert one `teacher_strikes` row with `strike_type = no_show`, `added_by = NULL` and a reason naming the interview.
- Increment `teachers.strike_count` atomically. At 3, invoke the same ban service as 4.6.
- Enqueue `strike_warning` to the teacher without naming the reporting school.
- Enqueue `admin_interview_no_show` on email + in-app to every active admin, one row per admin, with `entity_ref = <requirement_teacher_id>:no_show:<admin_id>`. It may include the school, teacher, subject, class and strike count in the admin payload only.
- The third-strike ban sets local flags and revokes all `auth_sessions` rows in the same transaction. There is no provider call and no `AUTH_PROVIDER_ERROR`.
- The admin must not issue a second `no_show` strike for the same interview. A wrong record is corrected with a note in `teacher_verification_history`; the counter is not silently decremented. A repeat 8.19 returns `409 INVALID_STAGE_TRANSITION` and enqueues no notification.

### 6.6 8.21 Mark joined

Required input:

| Field | Rule |
| --- | --- |
| `joined_on` | `YYYY-MM-DD` |
| `salary_confirmed` | Boolean; service must require `true` |
| `salary_amount` | Number greater than 0; first-month documented gross salary in INR |

Writes:

- `status = joined`, `joined_on`, `salary_confirmed`, `salary_amount` and `joined_at = now()`.
- Commission in `pending` with `payer_role = teacher`.
- `commission_rate` and `min_commission` copied from the teacher's current acceptance.
- `agreement_acceptance_id` points at that acceptance.
- `commission_amount = GREATEST(ROUND(salary_amount * commission_rate / 100), min_commission)`.
- `first_salary_received = false`, `retention_period_completed = false`, `teacher_still_active = true`.

Response:

- First call: `201` with the Pipeline card plus `commission_created: true` and `commission_status: pending`.
- Repeat: `200` with the existing acknowledgement and no duplicate reveal.
- No rate, amount, minimum, payer, invoice, due date or other financial field is returned to the school.

Errors include `400 VALIDATION_ERROR`, `400 COMMISSION_RANGE`, `404 NOT_FOUND`, `409 SCHOOL_BLOCKED`, `409 INVALID_STAGE_TRANSITION` and `409 AGREEMENT_REQUIRED`.

Notification:

- `teacher_joined_reveal` to the teacher reveals the school name and restates the accepted rate, minimum and conditions.
- `teacher_joined` to admins carries no school name.

### 6.7 8.22 Admin resync

- Accepts any of the 11 statuses.
- Is the only endpoint allowed to bypass the normal graph; use it only after verifying both sides.
- Updates `requirement_teachers.status` only. It does not write reason, rejection metadata, interview fields, expiry, short code or commission fields.
- When the status actually changes, inserts one `pipeline_status_history` row with `previous_status`, `new_status`, `changed_by` (the authenticated admin user) and `created_at`, in the same transaction as the status write. Repeating the same status writes no history row.
- The admin response is the refreshed Admin request card, including newest-first `status_history`; the route propagates the authenticated admin id as `changed_by`.
- Setting `joined` here does not create a commission. Use 8.21.
- Moving away from `joined` does not cancel a commission. Use 9.15 for departure or 9.16 to cancel the commission.
- Do not use it to fake a `sent` row: it does not set `expires_at` or `short_code`, so such a row escapes the expiry job.

### 6.8 9.15 Departure and replacement

- Operates on the commission, not the pipeline row.
- Sets `teacher_still_active = false` and `months_retained`.
- Left before first salary: cancels the commission, sets `left_before_first_salary = true` and `no_commission_reason`; no invoice.
- Left after first salary but before confirmation: cancels the commission; no invoice.
- Already confirmed, invoiced or paid: the commission stands and remains collectable.
- Within 30 days of `joined_on`: returns `strike_required: true`; the admin must issue one `left_within_30_days` strike through 7.5. 9.15 never auto-strikes.
- The old `joined` row is never reused.
- Re-source is manual through 8.1 to a different teacher who has no existing row for the requirement; the departed teacher cannot be sent again for that requirement. There is no new requirement and no auto-pick.
- The replacement-commission rule is unresolved; see section 14.1.

### 6.9 Daily expiry job

- Runs daily; `JOBS.md` will own the schedule.
- Selects rows with `status = sent` and `expires_at < now()`.
- Sets `status = expired`. It does not write a reason, strike or notification.
- Safe to run twice; an already expired row is a no-op.
- `expires_at` is written at send time, so a delivered request cannot miss the 48-hour window because of a missing deadline.
- Because 8.5 gates on status only, a late response can still be accepted before the job runs. Strict enforcement requires a contract change.

## 7. Rejection, strike and ban rules

| Exit | Actor or source | Reason source | Persisted reason | Strike |
| --- | --- | --- | --- | --- |
| Teacher says NO | Teacher, 8.5 | `teacher` | `declined by teacher` | None |
| Teacher declines interview | Teacher, 8.6 | `teacher` | `declined interview` | None |
| School rejects | School, 8.16 | `school` | Caller-supplied reason | None |
| Interview rejected | School, 8.18 | `school` | Feedback when supplied | None |
| Interview no-show | System from school report, 8.19 | `school` | Reason naming the interview | One `no_show`, automatic |
| Admin resync to rejected | Admin, 8.22 | Not written | Logged only | None |
| Expiry | System job | Not written | None | None |
| Left within 30 days | Admin, 9.15 then 7.5 | `admin` | Admin-supplied reason | One `left_within_30_days`, manual after 9.15 |

Rules:

- Valid strike types are `no_show`, `direct_to_school`, `fake_documents` and `left_within_30_days`. There is no `abuse` strike type.
- Expiry and declining a request or interview never strike.
- `added_by = NULL` is intended for system-issued `no_show`; S-18 says the CHECK is broader and the service must enforce the intent.
- Three strikes trigger the shared ban service: local account and teacher flags plus `auth_sessions` revocation.
- The teacher sees own `strike_count`, warning notifications and ban effect, never the reporting school's identity or internal strike reasons.

## 8. Joined state and commission boundary

| Topic | Rule |
| --- | --- |
| Payer | Teacher only. School pays INR 0 and has no invoice or receivable. |
| Rate | The rate the teacher accepted, copied from the current acceptance at mark-joined. |
| Amount | `GREATEST(ROUND(salary_amount * rate / 100), min_commission)`; whole rupees; min currently INR 6,000. |
| Status | `pending` only at join. Not owed, not confirmed, not invoiced. |
| Eligibility | Derived from `first_salary_received` and `retention_period_completed`; not a status. |
| Confirmation | Admin only, through 9.5, after both eligibility inputs are true. |
| Invoice | Admin only through 9.8; at most one active invoice per commission. |
| School access | None. No rate, amount, acceptance, invoice or payment field in any school projection. |
| Identity reveal | `teacher_joined_reveal` is the only teacher-facing template allowed to name the school. |
| Repeat join | Unique `(requirement_id, teacher_id)` prevents a second commission; repeat returns `200`. |

Departure outcomes are in section 6.8. The replacement-commission conflict is in section 14.1.

## 9. Notification events

Sending is asynchronous. The business write and `notification_logs` insert are in one transaction; the worker delivers after commit. A provider failure does not fail the pipeline action. An unapproved WhatsApp template is skipped before the provider call; channels are independent and there is no automatic cross-channel fallback. Role channel settings gate delivery and disabled pending rows are cancelled. `MESSAGES.md` owns final copy and `entity_ref` rules.

| Event | Route | Template key | Receiver | Notes |
| --- | --- | --- | --- | --- |
| Request sent | 8.1 | `teacher_new_request` | Teacher | No school name. Includes salary range, district, code and expiry. |
| Teacher replied | 8.5 or inbound code | `admin_teacher_response` | Admin | May name the school. |
| Candidate shared | 8.12 | `school_candidate_sent` | School | First school notification. |
| Interview scheduled | 8.17 | `teacher_interview_scheduled` | Teacher | No school name. |
| Interview result | 8.18 | `teacher_interview_result` | Teacher | No school name. |
| No-show strike | 8.19 | `strike_warning` | Teacher | One per strike; no school name. |
| Joined | 8.21 | `teacher_joined` | Admin | No school name; commission pending. |
| Joined reveal | 8.21 | `teacher_joined_reveal` | Teacher | Only teacher template allowed to name the school. |
| Selection | 8.15 | `teacher_selected` | Teacher | Email + in-app. No school name. |
| Interview accepted | 8.6 | `school_interview_response` | School | Email + in-app to the school user; no admin notice. |
| No-show admin notice | 8.19 | `admin_interview_no_show` | Admin | Email + in-app, one row per active admin. May name school. |
| Rejection | 8.16 and 8.18 rejected | None | Teacher | Teacher can see own rejection reason in 8.3 or 8.4. |
| Final select | 8.20 | None | Teacher | No seeded template. |
| Expiry | Daily job | None | Teacher | No template; status changes silently. |

Each row is delivered only on its own channel: channels are independent and there is no automatic cross-channel fallback. `teacher_selected` and `admin_interview_no_show` exist only as email and in-app rows; their settings rows for WhatsApp do not create a template and no WhatsApp message is sent.

Do not add a new template key or invent a channel to satisfy prose. Record any remaining gap instead.

## 10. Idempotency and concurrency

| Action | Repeat or race behaviour |
| --- | --- |
| 8.1 send | `UNIQUE (requirement_id, teacher_id)` and the any-status row guard make one send win; every duplicate or concurrent repeat returns `409 ALREADY_REQUESTED`. Success is always `201`. |
| 8.5 response | Not idempotent. A second response sees a non-`sent` status and returns `409 INVALID_STAGE_TRANSITION`. |
| 8.6 interview response | `accept = true` leaves the stage unchanged; school notification `entity_ref = <requirement_teacher_id>:interview:<accepted|declined>` prevents duplicate sends for the same response. `accept = false` makes the row terminal. No admin notification. |
| 8.15 through 8.20 | Each has a strict source stage; a repeat after the stage moved returns `409 INVALID_STAGE_TRANSITION`. |
| 8.19 no-show | A repeat after rejection returns `409` and must not create a second strike. |
| 8.21 mark joined | Commission uniqueness prevents a second commission; repeat returns `200` and no duplicate reveal. |
| 8.22 resync | Same status is a no-op state write and a no-op `status_history` write; a changed status inserts one history row. |
| 9.15 departure | Repeat applies the same facts and does not issue a duplicate strike. This endpoint never auto-strikes. |
| Expiry job | Safe to run twice; only `sent` rows with past deadlines are changed. |
| WhatsApp reply | Dedupe by provider message id; unknown or stale codes are ignored with `200`. |
| Notifications | Unique `(template_key, channel, entity_ref)` where `entity_ref` is non-null prevents duplicate delivery receipts. |

## 11. Errors used by pipeline routes

| HTTP | Code | Typical pipeline cause |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Missing reason, bad date, invalid mode, non-positive salary, `salary_confirmed = false` |
| 400 | `COMMISSION_RANGE` | Accepted rate outside 30-50 at mark-joined |
| 401 | `AUTH_INVALID`, `AUTH_EXPIRED` | Missing, malformed or expired bearer token |
| 403 | `NO_LOCAL_ACCOUNT`, `FORBIDDEN` | No local user row or wrong role |
| 404 | `NOT_FOUND`, `CANDIDATE_NOT_FOUND` | Unknown, cross-school or invisible candidate |
| 409 | `INVALID_STAGE_TRANSITION` | Illegal pipeline move or terminal stage |
| 409 | `ALREADY_REQUESTED` | Any pair row already exists on 8.1, regardless of status |
| 409 | `SCHOOL_NOT_VERIFIED` | School not approved at 8.1 or 8.12 |
| 409 | `TEACHER_NOT_APPROVED` | Teacher not approved at 8.1 or 8.12 |
| 409 | `TEACHER_DELETED` | Soft-deleted teacher at 8.1 |
| 409 | `AGREEMENT_REQUIRED` | No current teacher acceptance at 8.1 or 8.21 |
| 409 | `REQUIREMENT_CLOSED` | Closed requirement at 8.1 |
| 409 | `SCHOOL_BLOCKED` | Enumerated school write while blocked |
| 409 | `INVALID_COMMISSION_TRANSITION` | Conflicting departure or commission state |
| 500 | `INTERNAL_ERROR` | Third-strike ban transaction fails; no provider error code exists |

There is no `TEACHER_BANNED`, no `422`, and no admin-rejection reason code. Do not invent one.

## 12. Acceptance cases

| ID | Scenario | Expected result |
| --- | --- | --- |
| AC-P01 | Admin sends a new teacher to an open requirement | Row created in `sent`, code and 48h expiry set, `source_count` incremented |
| AC-P02 | Admin sends to an unapproved school | `409 SCHOOL_NOT_VERIFIED`; no row, code or counter change |
| AC-P03 | Admin sends a teacher without current agreement | `409 AGREEMENT_REQUIRED`; no write |
| AC-P04 | Admin sends the same pair twice | Second call `409 ALREADY_REQUESTED`; the original row is unchanged |
| AC-P05 | Admin sends a teacher whose row is rejected | `409 ALREADY_REQUESTED`; rejected row unchanged, no new code or notification |
| AC-P06 | Admin sends a teacher whose row is expired | `409 ALREADY_REQUESTED`; expired row unchanged, no new code or notification |
| AC-P07 | Admin sends a teacher whose old row is joined | `409 ALREADY_REQUESTED`; use 9.15 and send a different teacher through 8.1 |
| AC-P08 | Teacher replies YES while `sent` | `interested`, response `yes`, expiry cleared |
| AC-P09 | Teacher replies NO while `sent` | `rejected`, reason source `teacher`, no strike |
| AC-P10 | Daily job finds a `sent` row past expiry | `expired`; no strike and no reason |
| AC-P11 | Teacher replies after the job expired the row | `409 INVALID_STAGE_TRANSITION` |
| AC-P12 | Admin shares an `interested` candidate | `sent_to_school`; school notified; teacher not notified by template |
| AC-P13 | Admin shares a candidate from `sent` | `409 INVALID_STAGE_TRANSITION` |
| AC-P14 | School opens a candidate at `sent` or `interested` | `404 NOT_FOUND` |
| AC-P15 | School opens another school's requirement | `404 NOT_FOUND` |
| AC-P16 | School selects at `sent_to_school` | `selected` |
| AC-P17 | School rejects with an empty reason | `400 VALIDATION_ERROR` |
| AC-P18 | School rejects a shared pre-joined candidate | `rejected`, source `school`, reason and timestamp stored |
| AC-P19 | School rejects a joined row | Refused; joined is terminal |
| AC-P20 | School schedules at `selected` | `interview_scheduled` with date, time and mode |
| AC-P21 | School completes interview with selected result | `interview_completed` |
| AC-P22 | School completes interview with rejected result | `rejected`, source `school`, feedback in reason |
| AC-P23 | School reports a no-show | `rejected`, `interview_status = no_show`, one system strike |
| AC-P24 | School reports a second no-show on the same row | `409 INVALID_STAGE_TRANSITION`; no second strike |
| AC-P25 | Teacher declines interview | `rejected`, source `teacher`, no strike |
| AC-P26 | Teacher accepts interview | Stage stays `interview_scheduled`; no new template key |
| AC-P27 | School final-selects at `interview_completed` | `final_selected` |
| AC-P28 | School marks joined with `salary_confirmed = false` | Refused with `400 VALIDATION_ERROR` |
| AC-P29 | School marks joined from `final_selected` | `joined`; pending commission created; no financial fields in response |
| AC-P30 | School repeats mark-joined | `200`; no second commission and no duplicate reveal |
| AC-P31 | School reads a joined request from a teacher account | Teacher sees `school.name` only now |
| AC-P32 | School reads a candidate at `sent_to_school` | No phone, email, documents, strikes, agreement or commission fields |
| AC-P33 | Blocked school reads its pipeline | `200` with shared stages |
| AC-P34 | Blocked school calls 8.15 through 8.21 | `409 SCHOOL_BLOCKED` |
| AC-P35 | Admin resyncs status | Status changes; one history row with old/new status, admin actor and timestamp; no expiry, code, reason, interview or money side effect |
| AC-P36 | Admin resyncs to `joined` | No commission is created; history row records the admin override; use 8.21 for a real join |
| AC-P37 | Admin marks a teacher left before first salary | Commission cancelled; `strike_required` follows the 30-day rule; no auto-strike |
| AC-P38 | Admin issues the 30-day strike after 9.15 | One `left_within_30_days` strike; no new commission by this action |
| AC-P39 | Stage history is read | Synthesised `stage_history` fabricates no timestamps; admin `status_history` returns only persisted resync rows newest-first |
| AC-P40 | Notification worker sees an unapproved WhatsApp template | WhatsApp skipped before provider call; no automatic cross-channel fallback; business state unchanged |
| AC-P41 | School schedules with notes or completes with feedback | `interview_notes` and `interview_feedback` persist as nullable columns; feedback is stored on both selected and rejected results |
| AC-P42 | School selects at `sent_to_school` | One `teacher_selected` outbox row each for email and in-app to the teacher; payload does not contain the school name |
| AC-P43 | School reports a no-show | One `admin_interview_no_show` email row and one in-app row per active admin; WhatsApp is not enqueued; entity ref is `<requirement_teacher_id>:no_show:<admin_id>` |

## 13. Data fields written by stage

| Stage or action | Fields written on `requirement_teachers` |
| --- | --- |
| 8.1 send | `status`, `expires_at`, `short_code`, `created_at` |
| 8.5 YES | `status`, `response`, `responded_at`; clears `expires_at` |
| 8.5 NO | `status`, `response`, `reason`, `reason_source`, `rejected_at`; clears `expires_at` |
| 8.12 | `status` |
| 8.15 | `status` |
| 8.16 | `status`, `reason`, `reason_source`, `rejected_at` |
| 8.17 | `status`, `interview_date`, `interview_time`, `interview_mode`, `interview_status`, `interview_notes` |
| 8.18 | `status`, `interview_status`, `interview_feedback`; on rejection also `reason`, `reason_source`, `rejected_at` |
| 8.19 | `status`, `interview_status`, `reason_source`, `rejected_at` plus a `teacher_strikes` row |
| 8.20 | `status` |
| 8.21 | `status`, `joined_on`, `salary_confirmed`, `salary_amount`, `joined_at` plus commission fields |
| Expiry job | `status` |
| 8.22 | `status`; plus one `pipeline_status_history` row when the value changes (or a no-op when unchanged) |

No stage writes `updated_at` because the column does not exist. No pipeline route writes `reason_source` from the body. `interview_notes` is written only by 8.17 and `interview_feedback` by 8.18; neither is overwritten by 8.22. The columns are nullable so omitted inputs clear to `NULL` on those actions.

## 14. Open items and risks

| ID | Item | Impact | Handling |
| --- | --- | --- | --- |
| 14.1 | Replacement commission conflict | API 8.21 creates a commission for every joined teacher; business and 9.15 say the replacement carries none | P0. Do not implement suppression until decided. Needs owner decision and contract update. |
| 14.2 | No `sourced` pool route | PRD ADM-3 cannot be implemented with current routes; 8.1 sends directly to `sent` | P0. Do not invent a route. Add a decision before exposing pool management. |
| 14.3 | Admin rejection has no persisted reason | 8.22 body has only `status`; `reason_source = admin` cannot be stored | P1. Log the reason now. Add a route field only with a contract change. |
| 14.4 | Joined rejection ambiguity | Literal 8.16 wording includes `joined`; this doc treats joined as terminal | P1. Confirm; until then forbid school rejection after joined. |
| 14.5 | Pipeline templates | Resolved by `20261223100000_pipeline_notes_history_notifications`: `teacher_selected` and `admin_interview_no_show` seeded on email + in-app only | P1. No WhatsApp row; no automatic fallback. |
| 14.6 | Strict 48h versus daily job | A late response can be accepted before the job runs | P1. Either accept as MVP behaviour or add an `expires_at` gate to 8.5. |
| 14.7 | `salary_confirmed = false` | API accepts a boolean; business requires true | P1. Service refuses false with `400 VALIDATION_ERROR`; confirm the code. |
| 14.8 | Banned teacher direct send | No dedicated code; guard order names ban but 8.1 error list does not | P1. Exclude from pool; do not invent a code. |
| 14.9 | 8.12 does not re-check requirement open | A closed requirement can still receive a shared candidate | P2. Follow API; decide whether to add a guard. |
| 14.10 | S-04 nullable FKs | Duplicate orphan rows are possible in v9 | P2. Service must reject null requirement and teacher ids. |
| 14.11 | S-18 strike integrity | Duplicate no-show strikes and counter drift are possible in v9 | P2. Atomic increment and service-side duplicate check; no trigger exists. |
| 14.12 | Partial transition history | `pipeline_status_history` records admin resync only; `stage_history` is not a complete audit trail | P2. Other transitions still rely on surviving timestamps; add full history only with a contract decision and migration. |
| 14.13 | Counters have no triggers | `source_count` and `strike_count` can drift | P2. Increment atomically in the service. |
| 14.14 | Interview notes and feedback | Resolved: nullable `requirement_teachers.interview_notes` and `interview_feedback` columns added | P2. School and admin cards expose both; no arbitrary extra columns. |
| 14.15 | 9.15 has no departure-date column | Historical late entry uses current date for the 30-day window | P2. Admin must correct explicitly. |
| 14.16 | Admin sends to blocked schools | 8.1 and 8.12 do not assign `SCHOOL_BLOCKED` | P2. Known source gap; school cannot act afterwards. |
| 14.17 | D2 and D10 | Tax treatment and floor cap are commercial, not pipeline states | Keep tax null and the floor in force until decided. |

## 15. Approvals, pins and change log

### 15.1 Approvals

| Role | Name | Date |
| --- | --- | --- |
| Owner | [fill at sign-off] | [fill] |
| Product | [fill at sign-off] | [fill] |
| Engineering | [fill at sign-off] | [fill] |

### 15.2 Pins

| Document | Version | Role |
| --- | --- | --- |
| `docs/PIPELINE.md` | v1.5 | This document |
| `docs/PRD.md` | v1.7 | Product scope and business requirements |
| `docs/BUSINESS_RULES.md` | v1.4 | Pipeline, commission and strike rules |
| `docs/ADMIN_SOP.md` | v1.8 | Operator remedies |
| `docs/JOBS.md` | v1.8 | Scheduled jobs, expiry job and recurring process reference |
| `docs/MESSAGES.md` | v1.11 | Message templates, channel presence and content rules |
| `docs/SCREENS.md` | v2.6 | Screen inventory, navigation and screen-to-API mapping |
| `docs/UI_DESIGN.md` | v2.2 | Visual system and component-styling reference |
| `docs/API.md` | v1.14 (157 endpoint ids; 156 live) | Routes, guards, payloads and errors |
| `docs/PERMISSIONS.md` | v1.14 | Roles, scopes and projections |
| `docs/SCHEMA.md` | v1.14 (46-table target) | v9 baseline plus approved target schema and migrations |
| `docs/TECHNOLOGY.md` | v1.6 | Approved technology blueprint |
| `docs/DECISIONS.md` | v1.13 | Decision register |
| `docs/API_ERROR_SPECIFICATION.md` | v2.14 | Envelope and 101-code error registry |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 | Baseline schema |
| `apps/api/prisma/seed.sql` | v8 | Reference data |

### 15.3 Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.5 (strict single-request rule) | 2026-12-24 | 8.1 never reuses a `requirement_teachers` row. Any existing pair row, including rejected, expired and joined, returns `409 ALREADY_REQUESTED`; rejected/expired to sent transitions removed; replacement must be a different teacher. No new state, route or code. |
| v1.4 (pipeline gaps) | 2026-12-23 | Added persisted `interview_notes` (8.17) and `interview_feedback` (8.18); admin 8.22 resync now writes `pipeline_status_history` when status changes and returns newest-first `status_history`; seeded `teacher_selected` and `admin_interview_no_show` email + in-app notifications with no WhatsApp rows. No new endpoint or status changed. |
| v1.3 (notification management) | 2026-12-22 | Aligned notification delivery to role channel settings, disabled-row cancellation and explicit no automatic cross-channel fallback; updated shared pins and removed email-fallback promises. No pipeline transition changed. |
| v1.2 (8.6 school interview response) | 2026-12-22 | Documented `school_interview_response` (email + in-app to the school user) and its per-response `entity_ref` for 8.6 accept/decline. No stage transition changed; no admin notification. |
| v1.1 (onboarding alignment) | 2026-12-05 | Pins aligned to the onboarding review loop and approval-result notifications. No pipeline transition changed. |
| v1.0 (ui design alignment) | 2026-11-25 | Pinned `docs/UI_DESIGN.md` v1.0 as the visual system and component-styling reference. No transition or permission changed. |
| v1.0 (screens alignment) | 2026-11-25 | Pinned `docs/SCREENS.md` v1.0 as the screen inventory and navigation reference. No transition or permission changed. |
| v1.0 (messages alignment) | 2026-11-25 | Pinned `docs/MESSAGES.md` v1.0 as the message template and channel reference. No transition or permission changed. |
| v1.0 (jobs alignment) | 2026-11-25 | Pinned `docs/JOBS.md` v1.0 as the expiry job and recurring process reference. No transition or permission changed. |
| v1.0 | 2026-11-25 | Initial pipeline specification. Defines the 11-state model, transition matrix, school visibility, rejection and no-show rules, mark-joined effects, departure path, notification events, acceptance cases and open source conflicts. Adds no route, status, error code or template. |
