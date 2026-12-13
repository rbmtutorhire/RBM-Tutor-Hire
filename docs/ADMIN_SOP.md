# RBMTutorHire - Admin Operations Playbook

| Item | Details |
| --- | --- |
| Product | RBMTutorHire - managed teacher-hiring marketplace, Delhi NCR |
| Audience | Admin / owner: distributor, filter, quality gate and collections |
| Version | v1.2 (school verification gate, 2026-12-06) |
| Status | Draft - blocked on accountant review of GST/TDS (see section 12) |
| Contract sources | `docs/API.md` v1.5 (125 endpoint ids; 124 live), `docs/SCHEMA.md` v1.6, `docs/PRD.md` v1.5, `docs/PERMISSIONS.md` v1.7, `docs/MESSAGES.md` v1.4, `docs/JOBS.md` v1.4, `docs/PIPELINE.md` v1.2, `docs/DECISIONS.md` v1.6 |
| Data sources | `apps/api/prisma/migrations/0001_baseline/migration.sql` v9, `apps/api/prisma/seed.sql` v8 |
| Error source | `docs/API_ERROR_SPECIFICATION.md` v2.7 |

## 0. Authority and scope

This playbook describes the admin's daily operating procedure. It does not replace the API, schema, permissions or message contracts. When this file and a contract document disagree, the contract document wins.

- `docs/API.md` owns routes, guards, payloads, errors and state transitions.
- `docs/SCHEMA.md` owns tables, columns and invariants.
- `docs/PRD.md` owns product scope, personas and business rules.
- `docs/PERMISSIONS.md` owns access control.
- `docs/MESSAGES.md` owns template keys and channel rules.
- `docs/JOBS.md` owns scheduled and internal jobs.

The admin is the only role that sends a teacher to a school and manages the pipeline. The MVP runs with one admin (the owner); more admins are added through `POST /v1/admin/invites` (endpoint 5), and the invite is accepted through `POST /v1/auth/invite/accept` (endpoint 102).

All times are IST. All logins and money actions are audited.

## 1. Role and responsibilities

Admin = **Distributor + Filter + Quality Gate + Collections**.

- Collections are against the **teacher**, never the school. The school is never invoiced and never chased.
- The school pays zero. There is no school receivable, no school payout and no school-facing commission field.
- The admin approves teachers, verifies schools, sources candidates, manages the pipeline, records first salary and retention, confirms commissions, raises invoices, records payments and applies strikes.
- Ticketing, disputes and corrections are manual; the admin records every corrective action with a reason.

## 2. Daily routine

### 2.1 Morning (15 minutes)

- [ ] **Teacher approvals:** work the pending review queue and clear the oldest submissions first. The 24-business-hour target is a local operating goal, not a specification SLA; there is no auto-reject.
- [ ] **School verification queue:** review schools with `approval_status = 'pending'` and `submitted_at` set. Open the school detail to see verified contact state, documents and verification history. Check working phone, district, board and do a spot check. Until a school is verified, endpoints 46 and 57 and requirement publish return `409 SCHOOL_NOT_VERIFIED`: the school cannot publish requirements or receive a candidate. Clearing this queue is the highest-leverage morning task.
- [ ] **First-salary follow-ups:** placements past about 30 days with no first salary recorded. Ask the school and record the salary through endpoint 70. This gates all revenue.
- [ ] **New requirements:** review published requirements from approved schools and plan sourcing. Draft requirements are school-private and never appear in the admin queue.
- [ ] **Overdue invoices:** chase the **teacher**. `teacher_commission_reminder` fires daily. The school owes nothing.
- [ ] **Notification failures:** resend or fix the template. Check `approval_status` first. A template still in `draft` is skipped by design, with email silently carrying the load.

### 2.2 Evening (10 minutes)

- [ ] Approve or reject stragglers; resend stuck requests.
- [ ] Review eligible commissions that await confirmation: first salary and 30-day retention both met. Confirm through endpoint 72.
- [ ] Log notes for anything deferred to tomorrow.

`sent / no reply 48h -> expired` is automated by the daily job. Act manually only if the scheduled job did not run.

## 3. Teacher onboarding

### 3.1 Approval queue

Open the teacher review queue, filter by pending status and review age, and inspect the profile:

- Documents: photo, qualification certificate, resume. Preview only; there is no download and no per-document verification in Phase 1.
- Districts, subjects, classes and experience.
- Salary expectations.
- Name consistency and document readability.

Approve through endpoint 37 or bulk approve. The teacher enters the pool, becomes eligible for requests and receives `teacher_approved` by email + in-app. Reject through endpoint 38 with one reason, or bulk reject pending teachers with one shared reason; the reason is stored in teacher verification history and sent in `teacher_rejected`. The teacher may correct the profile and resubmit for manual review. Bulk results are per item; a non-pending item returns `ALREADY_EXISTS` and writes nothing. The 24-business-hour target is an operating goal, not an auto-reject deadline.

### 3.2 Quality signals

| Signal | Guidance |
| --- | --- |
| Highly preferred | NCR-local, qualification certificate present, clean resume history |
| Preferred | Active in 1-3 districts, subject/class match |
| Caution | Generic profile, photos only, frequent district churn |

Only approved and not banned teachers are requestable. Otherwise the API returns `409 TEACHER_NOT_APPROVED`. Deep verification is used only where the profile is doubtful.

## 4. Sourcing and requests

The admin searches the pool by subject, class, district, qualification, salary expectation and approval status. Review candidates in FIFO entry order unless a filter requires otherwise; do not game preference.

For each requirement:

1. Pick **3-6 best matches** and send one request to each through endpoint 46.
2. Sending creates the candidate row directly in `sent` and starts the 48-hour clock. There is no separate `sourced` step and no API route that creates `sourced`.
3. The teacher receives a WhatsApp request plus a short code and replies `YES <code>` or `NO <code>`.

**3-6 is not the promised shortlist.** The product promise is 2-4 verified, interested teachers within 48 hours. The admin invites 3-6 because not every invite is answered. If fewer than 2 reply yes within 48 hours, top up with another 3-6 before telling the school anything. Never pad a shortlist with uninterested teachers.

Reply handling:

- `YES` -> `interested`; next step is send-to-school through endpoint 57.
- `NO` or 48-hour no reply -> `rejected` or `expired`; no strike, no penalty.

A teacher appears once per requirement. A duplicate send to a live row is blocked with `409 ALREADY_REQUESTED`. Re-sending to a teacher previously rejected or expired on that requirement is allowed and reuses the existing row.

**Local operating rule, not enforced by the system:** do not send a teacher to more than two active requirements at once until they accept one. This avoids two live conversations the teacher cannot track. The API will not stop you.

## 5. Pipeline management

When a teacher replies interested, send the profile to the school through endpoint 57 (`sent_to_school`). The school reviews candidates on its requirement page.

- Nudge schools that hold candidates for 3+ days without selecting or rejecting. This is a local operating rule.
- School moves: select -> schedule interview -> complete -> final-select -> mark-joined.
- When the school reports an interview no-show, the system records `interview_status = no_show`, moves the candidate to `rejected` and issues the `no_show` strike in the same action with no admin actor. Do not apply a second strike.
- Corrections use `POST /v1/admin/pipeline/{id}/resync-status` (endpoint 67) with a reason. Never overwrite another party's move without confirmation from both sides.

## 6. Strikes and quality

There is one strike system and one threshold: **3 strikes = instant permanent ban**.

| Strike type | When it applies |
| --- | --- |
| `no_show` | Missed a scheduled interview; reported by the school; system-issued |
| `direct_to_school` | Teacher bypassed the platform to a school |
| `fake_documents` | Falsified or manipulated documents |
| `left_within_30_days` | Teacher left the placement within 30 days of joining |

Rules:

- Apply a strike through endpoint 39 with a reason. `strike_warning` goes out after strikes 1 and 2.
- On the third strike the ban is instant: remove the teacher from the pool, halt the active pipeline and note the profile.
- `no_show` is the only strike with no admin actor. If a no-show surfaces long afterwards, use endpoint 39 and say so in the reason. If an automatic strike looks wrong, correct the verification record; do not add or remove a second strike.
- `left_within_30_days` is issued by the admin after endpoint 82 returns `strike_required: true`. It uses the same counter and creates or preserves no payable commission.
- Never strike for declining a request, declining an interview or 48-hour expiry.
- Investigate `direct_to_school` carefully; ask both sides before striking.

**Banning is one local action:** `POST /v1/admin/users/{id}/ban` (endpoint 6) writes `users.account_status = 'suspended'`, `teachers.is_banned = TRUE`, `teachers.account_status = 'suspended'` and `teachers.banned_at`, then revokes all `auth_sessions`. There is no external provider call. Unban clears the flags, but old sessions stay revoked; the teacher must sign in again.

## 7. Collections (teacher-paid)

**The school pays nothing.** There is no school invoice, receivable or collection step. The teacher is the payer. The admin records every money action.

### 7.1 On join

The school provides the documented gross salary; the platform records it. `mark-joined` (endpoint 66, school role) creates the commission in `pending` with `payer_role = 'teacher'`. Nothing is owed yet.

- Do not tell the teacher a commission is due.
- Do not raise an invoice.
- `teacher_joined_reveal` restates the teacher-paid rate, INR 6,000 minimum, first-salary condition and 30-day condition.

**The rate is not yours to set.** The commission copies the rate and minimum the teacher accepted through the current agreement (teacher endpoints 27 and 28; publish terms through endpoint 29). It records the acceptance it came from. If the rate is wrong, correct the agreement evidence and re-source; never edit `commission_rate` or invoice a rate the teacher did not accept. There is no default rate.

### 7.2 First salary - mandatory admin action

Commission is **not** eligible on joining.

1. Ask the school whether the teacher received their first salary.
2. Record amount and date through `POST /v1/admin/commissions/{id}/first-salary` (endpoint 70).
3. A commission with no first-salary record can never be confirmed.

This is the biggest silent revenue leak in the model. Track "awaiting first salary" explicitly.

### 7.3 After 30 days - retention

The daily job sets the 30-day retention flag for non-cancelled commissions whose `joined_at` is at least 30 days old. The current job contract does not perform a separate active check; if you know the teacher left, record the departure through endpoint 82 instead of letting retention complete. Once first salary and retention are both recorded, the commission is eligible, but eligibility does not confirm it. The admin confirms through endpoint 72; confirmation tells the teacher the amount is now owed.

If the job has not run, use `POST /v1/admin/commissions/{id}/retention-complete` (endpoint 71) only after verifying the retention condition, and record why.

### 7.4 Invoice

Create an invoice only for a **confirmed** commission through endpoint 75. One active invoice per commission; the endpoint is idempotent, so a repeat call returns the existing invoice.

- The system generates the number as `RBM-INV-{YYYY}-{6-digit}`, using the year of the issued date. The first 2026 invoice is `RBM-INV-2026-000001`; 2027 restarts at `-000001`.
- Read the number from the response. Never type, retype or reuse an invoice number.
- A missing number in the list is normal: a failed invoice returns its number to the pool. Do not hunt the gap or reuse a number by hand.
- The admin sets the due date, and the issued date only when backdating.
- The amount is the commission amount. Do not type it and do not round it up.
- The invoice due date is the only due date in the system; reminders and the overdue list read it.
- Cancelling a commission that is already invoiced and has a first-salary record is refused with `409 INVOICE_EXISTS`. Cancel the invoice first (endpoint 80), then the commission (endpoint 83).

### 7.5 Overdue tracking

Automatic reminders go to the **teacher** through `teacher_commission_reminder`. Follow up by phone.

- There is no late fee.
- There is no school consequence; the school owes nothing.
- Do not promise a school any consequence for non-payment.

### 7.6 Payment

Mark the **invoice** paid through endpoint 81 with:

- Payment mode: `cash`, `upi`, `bank_transfer` or `cheque`.
- Transaction reference.
- `paid_at`.
- `verified_by`: the admin who actually checked the payment. This is mandatory.

The database refuses `status = 'paid'` without a mode, reference, date and verifier. The commission is marked paid automatically. Never mark a commission paid directly and never mark an invoice paid without a verified payment.

### 7.7 Teacher leaves before first salary

No commission is owed.

1. Record the departure through endpoint 82 with `reason` and `months_retained`. For a pre-first-salary commission the endpoint cancels it and sets `left_before_first_salary` and `no_commission_reason`; no invoice is created.
2. Do not use the generic cancel endpoint 83 for a departure; it accepts only `reason` and does not capture the departure evidence.
3. Tell the teacher plainly that there is nothing to pay.

Cancellation always records `cancel_reason`, `cancelled_at` and `cancelled_by`; the reason is not optional. The same requirement may be re-sourced free of charge, and the replacement carries no new commission.

### 7.8 Teacher leaves after first salary or at any point

Use `POST /v1/admin/commissions/{id}/mark-teacher-left` (endpoint 82) with:

- `reason`
- `months_retained`

Outcome:

- Not yet confirmed: cancel the commission; no invoice.
- Already confirmed, invoiced or paid: the commission stands and remains collectable.
- Record `months_retained` in every case for the flywheel.

If the teacher left within 30 days of joining, endpoint 82 returns `strike_required: true`. Issue **one** `left_within_30_days` strike through endpoint 39. It never creates or preserves a payable commission.

Departure is not a pipeline status. Do not set `replacement` or `left` on the candidate. Re-sourcing is a manual action on the **same requirement**; it is never automatic and never creates a new requirement. Re-inviting a candidate previously rejected or expired on that requirement reuses their existing row.

### 7.9 Tax

Do not give the teacher or school tax advice. GST/TDS/withholding treatment for a teacher-paid commission is with the accountant (D2). No invoice is issued before that review is resolved.

## 8. School relations

Schools self-register and complete onboarding version 2: profile, verified contact phone, verified contact email, optional documents and submission. They may prepare draft requirements while pending. Approval is required before publishing or receiving candidates; existing version 1 schools are grandfathered.

**Verification gates publishing and placement.** Until the school is verified through endpoint 43:

- Requirement publish (`draft -> open`) returns `409 SCHOOL_NOT_VERIFIED`.
- Endpoint 46 (send request) returns `409 SCHOOL_NOT_VERIFIED` before any write.
- Endpoint 57 (send to school) returns `409 SCHOOL_NOT_VERIFIED`.

A stale verification queue therefore means a school that looks live cannot publish and receives no candidate. Critical edits reopen verification: legal name, board, school type, address, district, phone, email or documents. Non-critical edits do not.

**Two independent levers:**

| Lever | Field | Effect |
| --- | --- | --- |
| Verify | `schools.approval_status` | Allows publishing and sending candidates |
| Block | `schools.is_active` | Stops the school's marketplace writes |

Unblocking does not approve a school. Approving does not unblock it. A school asking to be unblocked is not automatically asking to be verified.

**Block behavior:** reasons are logged. A blocked school keeps read access to its own profile, requirements, mini pipeline, candidate card, history and thread. Its own marketplace writes return `409 SCHOOL_BLOCKED`: create/publish/update/close requirement, school note, mark message seen as a school caller, select, reject, schedule, complete, no-show, final-select and mark-joined. Profile update/complete, contact verification and document upload/list/preview/remove remain allowed so the school can clear the block. Existing requirements and pipeline rows are not deleted.

**Source gap:** `docs/API.md` v1.5 does not assign `SCHOOL_BLOCKED` to admin sends; an approved but blocked school can still be sent a request. Do not rely on block as a send gate, and do not invent a new error code.

**No school liability:** never quote a fee, raise an invoice or apply payment pressure. If a school offers to pay, explain that the platform charges the teacher, not the school.

**Privacy:** never expose another school's data. Never share teacher documents, strikes, verification history, agreement terms or financial records with a school; only the candidate card and placement information. A strike is a trust signal, not placement information.

**Salary disputes:** the documented gross salary at join is the source of truth.

## 9. Master data and commercial terms

- Keep districts, subjects, classes and qualifications tidy as NCR expands.
- Master-data changes affect new requests only. An existing requirement keeps the subject, class and salary it was created with; a late edit never rewrites a placement in flight.
- Manage class-subject mappings through the API, not SQL. Adding an existing mapping is rejected. Do not delete mappings in bulk to reset them; removing a class or subject removes its mappings.
- Publish commission terms through `POST /v1/admin/agreement/terms` (endpoint 29). A new `terms_version` changes what **new** teachers must accept; it never rewrites a past acceptance. A teacher who accepted keeps the rate they signed.
- Confirm the 30-50% band and the INR 6,000 minimum with the accountant before publishing. Never publish outside the promised band or below the floor.

## 10. Monitoring and health

| Signal | What to track |
| --- | --- |
| Pipeline funnel | All 11 statuses: `sourced`, `sent`, `interested`, `sent_to_school`, `selected`, `interview_scheduled`, `interview_completed`, `final_selected`, `joined`, `rejected`, `expired` |
| Approvals | Pending teacher count and time-to-approve |
| Collections | Pending (not owed), awaiting first salary, eligible-unconfirmed, invoiced, overdue, paid this month, revenue |
| Dead commissions | `left_before_first_salary` count; a rise signals early churn |
| Notifications | Failures, WhatsApp approval status and redeliveries |

- Watch `rejected` and `expired` as closely as `joined`; a funnel that stops at joined hides where candidates die.
- Track "awaiting first salary" explicitly. It is the biggest silent revenue leak.
- If one template has 3+ failures within an hour, investigate the template or account and alert yourself.

### 10.1 WhatsApp template approval

Approval state is recorded in the database, not in config.

1. Submit the template to Meta.
2. After approval, set `provider_ref` to the approved template name and `approval_status = 'approved'` under Notifications > Templates.
3. Until then the worker skips that WhatsApp template and falls back to email.

Check all **11 WhatsApp templates** before go-live. The current inventory is **22 template keys / 50 channel rows** after the custom-auth, onboarding and school-verification migrations: 11 WhatsApp, 21 email and 18 in-app. The eleven non-WhatsApp keys are email and/or in-app by design; do not look for a Meta submission for them. The three auth email keys and the two approval-result keys also have no WhatsApp row.

The OTP verification message is the unresolved exception: `docs/MESSAGES.md` records a P0 contradiction because the recipient is not yet WhatsApp-verified. Do not bypass the verification gate until a decision is recorded.

## 11. Rules to never break

- Never reveal school identity to a teacher before `joined`; teacher templates never contain the school name.
- Never auto-approve teachers; approval is manual.
- Never strike for expiry or for declining a request or interview.
- Never set a `replacement` or `left` pipeline status. Record departure on the commission; re-source manually on the same requirement. Never auto-source.
- Never send a candidate to an unverified school. Never confuse block with verification.
- Never rely on a school block to stop an admin send; the current API does not gate that send.
- Never let a `left_within_30_days` strike create, preserve or increase a payable commission.
- Never chase commission from a teacher who left inside 30 days before their first salary.
- Never cancel a commission without `cancel_reason`, `cancelled_at` and `cancelled_by`.
- Never charge, invoice or imply a charge to a school. The school's liability is INR 0.
- Never send a request to a teacher who has not accepted the current commission agreement.
- Never confirm a commission before both first salary and 30-day retention are recorded.
- Never raise an invoice on an unconfirmed commission.
- Never mark a commission paid directly. Payment is recorded against the invoice and requires a mode, transaction reference and verifier.
- Never record commission from anything but the documented gross salary at join.
- Never send WhatsApp to a number with `whatsapp_verified = false`.
- Never give tax advice; refer to the accountant.
- Never ban by editing one table. Use endpoint 6 so sessions are revoked.

## 12. Open items

| Item | Status | Action |
| --- | --- | --- |
| GST/TDS/withholding on a teacher-paid commission | **Blocking** | Accountant/CA review (D2); no invoice before resolution |
| Invoice number format | Decided | System-generated `RBM-INV-{YYYY}-{6-digit}`; admin never types it |
| Payment-received receipt | Decided | Automatic on `mark-paid`; WhatsApp + email + in-app |
| WhatsApp template approval | **Blocking ops** | Submit 11 templates to Meta; set `provider_ref` and `approval_status = 'approved'` |
| Overdue follow-up script | Open | Write a 7+ day overdue **teacher** script; the school script no longer applies |

## 13. Approvals and pins

| Item | Details |
| --- | --- |
| Author | owner (unnamed - fill at sign-off) |
| Reviewers | team (unnamed - fill at sign-off) |
| Status | Draft - blocked on accountant review (section 12) |
| References | `docs/API.md` v1.5, `docs/SCHEMA.md` v1.6, `docs/PRD.md` v1.5, `docs/PERMISSIONS.md` v1.7, `docs/MESSAGES.md` v1.4, `docs/JOBS.md` v1.4, `docs/PIPELINE.md` v1.2, `docs/DECISIONS.md` v1.6, `docs/API_ERROR_SPECIFICATION.md` v2.7, `apps/api/prisma/migrations/0001_baseline/migration.sql` v9, `apps/api/prisma/seed.sql` v8 |

### 13.1 Conversion reconciliation

This Markdown was converted from the ADMIN_SOP v2.7 source and reconciled to the current contracts:

- Supabase ban steps were replaced with endpoint 6 and local session revocation.
- Old API section numbers were replaced with current endpoint numbers and paths.
- Template inventory moved from 15 keys / 11 WhatsApp to 22 keys / 50 rows, with 11 WhatsApp templates.
- Blocked-school behavior was aligned to `docs/API.md` v1.5: block stops marketplace writes but not profile/contact/document evidence writes, and does not gate admin sends or change verification.
- The funnel now names all 11 statuses, including optional `sourced`.

### 13.2 Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.2 | 2026-12-06 | School verification gate: verified contacts, optional documents, draft/publish, critical-edit re-review and verification history; counts to 120 operations and 22/50 templates. |
| v1.1 | 2026-12-05 | Onboarding review loop: document preview, bulk decisions, 24-business-hour SLA, approval/rejection templates; counts to 110 operations and 20/47 templates. |
| v1.0 | 2026-11-30 | Markdown conversion of the ADMIN_SOP v2.7 source; custom-auth ban, current endpoints, 18/43 templates and API v2.9 block behavior reconciled |
