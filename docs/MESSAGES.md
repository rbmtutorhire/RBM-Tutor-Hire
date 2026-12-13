# Messages Specification

Version: Final v1.4 (2026-12-06)

| Field | Value |
| --- | --- |
| Status | Final v1.4. This document owns message templates, channel variants, trigger mapping, recipient rules, copy rules, entity references and message-level privacy. |
| Scope | The 22 notification template keys and 50 channel rows after the school-verification migration (15 keys / 40 rows baseline, 3 auth keys, 2 approval-result keys, 2 school-verification keys), delivery-facing content rules and message gaps. |
| One line | Messages are transactional and role-scoped; the school name reaches a teacher only through `teacher_joined_reveal`; OTP values never enter in-app history or logs; a missing template is a gap, never an invitation to invent one. |
| Authority | `docs/API.md` owns routes, triggers, recipients and payload fields. `docs/JOBS.md` owns delivery mechanics. This document owns message content, channel presence and `entity_ref` identity. |
| Derived from | `apps/api/prisma/seed.sql` v8; `0003_auth_templates`; `0008_onboarding_improvements`; `docs/API_ERROR_SPECIFICATION.md` v2.7; `docs/BUSINESS_RULES.md` v1.2; `docs/ADMIN_SOP.md` v1.2; `docs/PRD.md` v1.5; `apps/api/prisma/migrations/0001_baseline/migration.sql` v9; `docs/API.md` v1.5 (125 endpoint ids; 124 live); `docs/PIPELINE.md` v1.2; `docs/JOBS.md` v1.4; `docs/TECHNOLOGY.md` v1.0; `docs/PERMISSIONS.md` v1.7; `docs/SCHEMA.md` v1.6. |

## 0. How to use this document

### 0.1 Authority

1. `docs/API.md` owns which route or job enqueues a message, who receives it and which fields are allowed in that audience's projection.
2. `docs/JOBS.md` owns the outbox, retry, fallback, lease, webhook and health mechanics.
3. `apps/api/prisma/seed.sql` v8 is the copy and channel baseline for 15 keys / 40 rows; `0003_auth_templates` adds three email-only auth keys; `0008_onboarding_improvements` adds two approval-result keys (email + in-app); school verification adds `admin_school_submitted` (email + in-app) and `school_contact_verify` (email) for 22/50.
4. This document owns the final message contract where the seed is incomplete or contradictory: channel presence, recipient fan-out, `entity_ref` identity, content rules, privacy rules and copy defects.
5. `docs/TECHNOLOGY.md` owns provider setup and `docs/JOBS.md` owns delivery mechanics. This document owns the template registry and records source conflicts against the current API and technology blueprint.
6. `docs/PERMISSIONS.md` owns projection limits. A message must not contain a field that the recipient role cannot read through the API.
7. `docs/PIPELINE.md` owns pipeline stage meaning and the school-name reveal boundary.
8. A new template key, channel row, variable, route, column or provider integration requires a contract change and a decision record. Do not add one by editing copy.
9. `SYSTEM_ARCHITECTURE.md` v1.1 is superseded and never overrides this document.

### 0.2 What this document is not

- Not the outbox worker specification. See `docs/JOBS.md`.
- Not the notification API contract. See `docs/API.md` sections 10 and 11.
- Not a UI copy deck for screens. See `SCREENS.md` and `UI_DESIGN.md`.
- Not a marketing or campaign specification.
- Not a promise that all seeded copy is approved for production. Unapproved WhatsApp copy remains `draft`.
- Not a route for viewing or resending failed notifications. No such route exists.

### 0.3 Source conflicts and interpretations

| Item | Handling in this document |
| --- | --- |
| A stale SQL comment says all 13 keys are seeded for all channels. | Stale. Baseline is 15 keys / 40 rows; target is 22 keys / 50 rows: 11 WhatsApp, 21 email, 18 in-app. |
| `otp_verification` is a WhatsApp template, but the worker skips recipients whose WhatsApp number is unverified. | This is a P0 contradiction. The verification message is intended for an unverified number. No exception is currently specified; do not silently bypass the gate. Section 12 records the blocker. |
| The seed contains an in-app `otp_verification` body with `{{otp}}`. | In-app history must never expose an OTP. Do not create or serve an in-app OTP row; remove or redact it before launch. |
| `teacher_new_request` is promised to include `personal_note`, but the seeded body does not contain it. | Seeded copy governs. Do not insert `personal_note` until the template is updated and re-approved. |
| `school_verification_result` is keyed by school id. A later, different verification decision would be suppressed. | School id alone is not a safe `entity_ref`. Use `<school_id>:<approval_status>` so an approval and a rejection coexist; a repeat of the same decision is intentionally idempotent. |
| `teacher_new_request`, `admin_teacher_response` and `otp_verification` have no specified `entity_ref`. | This document defines required per-send and per-code keys in section 8. A bare row or user id would suppress legitimate resends. |
| Older notification prose mentions a default reply to unknown WhatsApp text. | Current API and `docs/JOBS.md` say log and ignore with `200`. No auto-reply template exists. Do not send one. |
| Admin failure view and manual redelivery are promised in prose. | No route exists in the 124-live-operation contract. Do not promise a screen or action. |
| The reminder copy says “so your profile stays active”. | No automatic deactivation rule exists. The copy must not imply one; remove that clause before approval. |
| Invoice copy says “Payable by UPI/bank transfer”, while the API records cash, UPI, bank transfer or cheque. | Copy must not narrow the accepted methods. Use neutral payment instructions. |
| The approved-path school verification result still says “once your account is approved”. | The copy is not conditional. Rewrite or split it before production. |
| `teacher_commission_confirmed` fires in the trigger matrix but is omitted from the confirm-endpoint prose in `docs/API.md`. | This document keeps the template because the registry and trigger matrix include it. Flag the prose omission. |
| Admin messages address “admins” plural, but one `notification_logs` row has one `to_address`. | Fan out one row per active admin. Do not send a group message and do not assume a shared inbox. |
| `otp_verification` has an email row. | Email OTP is not used. Do not send the seeded email row; email verification uses `auth_verify_email`. |
| `teacher_joined` is admin-facing and has no school name. | Intentional. `teacher_joined_reveal` is the only teacher-facing template that names the school. |
| Date, time, money and enum formats are not fully pinned. | Section 5 defines content standards; exact display patterns still require copy approval. |
| `teacher_commission_reminder` says “is due” but the job selects past-due invoices. | Rewrite to “is overdue” or “was due” before approval. |

## 1. Scope and invariants

1. Baseline is 15 template keys / 40 rows; after `0003_auth_templates` there are 18 keys / 43 rows; after `0008_onboarding_improvements` there are 20 keys / 47 rows; after school verification there are 22 keys / 50 rows.
2. Every baseline business key has an in-app row; the three auth keys are email-only; the two approval-result keys and `admin_school_submitted` have email and in-app rows; `school_contact_verify` is email-only.
3. Eleven keys have a WhatsApp row. All WhatsApp rows start `draft`. The three auth keys, the two approval-result keys, `admin_school_submitted` and `school_contact_verify` have no WhatsApp row.
4. Nineteen keys have an email row after `0005`. `admin_teacher_response` and the three auth keys differ: the former has no email row, the latter are email-only.
5. All email and in-app rows are `not_required` for template approval.
6. The five added keys are the only additions; no channel is added to an existing key.
7. No channel is added to a key by this document.
8. Messages are transactional. There are no campaigns, broadcasts, digests or marketing sends.
9. The business action commits before delivery. Provider failure never rolls back the action.
10. In-app delivery is unconditional. WhatsApp and email are subject to approval, verification and provider conditions.
11. A template is rendered from stored data, not from client-supplied copy.
12. Content must follow the receiving role's API projection. A message must not reveal a field that the role cannot read.
13. The school name is allowed in exactly three seeded bodies: `admin_new_requirement`, `admin_teacher_response` and `teacher_joined_reveal`.
14. `teacher_joined_reveal` is the only teacher-facing template allowed to name the school.
15. No message may contain a teacher phone or email to a school.
16. No message may contain school contact details to a teacher before or after joining.
17. No school message may contain commission, invoice, payment or payer data.
18. No message may contain an OTP value in in-app history, logs, error bodies or provider payload logs.
19. Unknown or malformed WhatsApp replies are acknowledged with `200`, logged and ignored. No auto-reply copy exists.
20. A template with `is_active = false` does not receive new sends. There is no template delete route.
21. No commission or invoice notification is sent to a teacher before `teacher_joined_reveal`. The signed agreement remains the primary disclosure and enforceable record.
22. There is no `invoice_numbered` template. A generated invoice number is returned by the API and is not a notification trigger.
23. A `wa.me` quick-reply link may prefill `YES <short_code>` or `NO <short_code>`, but it never replaces the website response path.

## 2. Template inventory

### 2.1 Counts

| Measure | Count |
| --- | --- |
| Template keys | 22 (15 baseline + 3 auth + 2 approval result + 2 school verification) |
| Seed rows | 50 (40 baseline + 3 auth + 4 approval result + 3 school verification) |
| WhatsApp rows | 11 |
| Email rows | 21 |
| In-app rows | 18 |
| WhatsApp rows starting `draft` | 11 |
| Email or in-app rows needing approval | 0 |

### 2.2 Key and channel matrix

| Key | WhatsApp | Email | In-app | Audience |
| --- | --- | --- | --- | --- |
| `admin_new_requirement` | No | Yes | Yes | Admin |
| `admin_school_submitted` | No | Yes | Yes | Admin |
| `school_verification_result` | No | Yes | Yes | School |
| `school_contact_verify` | No | Yes | No | School contact |
| `teacher_new_request` | Yes | Yes | Yes | Teacher |
| `admin_teacher_response` | Yes | No | Yes | Admin |
| `school_candidate_sent` | No | Yes | Yes | School |
| `teacher_interview_scheduled` | Yes | Yes | Yes | Teacher |
| `teacher_interview_result` | Yes | Yes | Yes | Teacher |
| `strike_warning` | Yes | Yes | Yes | Teacher |
| `teacher_joined` | No | Yes | Yes | Admin |
| `teacher_joined_reveal` | Yes | Yes | Yes | Teacher |
| `teacher_commission_confirmed` | Yes | Yes | Yes | Teacher |
| `teacher_invoice_issued` | Yes | Yes | Yes | Teacher |
| `teacher_payment_received` | Yes | Yes | Yes | Teacher |
| `teacher_commission_reminder` | Yes | Yes | Yes | Teacher |
| `teacher_approved` | No | Yes | Yes | Teacher |
| `teacher_rejected` | No | Yes | Yes | Teacher |
| `otp_verification` | Yes | Yes | Yes | User |
| `auth_verify_email` | No | Yes | No | User |
| `auth_reset_password` | No | Yes | No | User |
| `auth_admin_invite` | No | Yes | No | Invited admin |

The seeded `otp_verification` email and in-app rows are registry rows, not active Phase 1 delivery paths. The three auth keys are email-only and are enqueued by the auth endpoints through the outbox. The two approval-result keys are email + in-app and are enqueued by the admin approve/reject transaction through the outbox. `admin_school_submitted` is email + in-app to active admins; `school_contact_verify` is email-only to the saved school contact address. School contact phone OTP reuses `otp_verification` and is keyed by the `otp_logs` row.

## 3. Template catalogue

### 3.1 Trigger, recipient and identity

| Key | Trigger | Recipient | `entity_ref` | Content boundary |
| --- | --- | --- | --- | --- |
| `admin_new_requirement` | 6.1 create published requirement | Active admins, one row each | `<requirement_id>:<admin_id>` | May name the school |
| `admin_school_submitted` | 5.9 school submit | Active admins, one row each | `<school_id>:<school_verification_history_id>:<admin_id>` | School name, submitted time and document count |
| `school_verification_result` | 7.9 verify school | School user | `<school_id>:<approval_status>` | Decision result and admin note |
| `school_contact_verify` | 5.31 request contact-email verification | Saved school contact email | `<school_id>:<contact_email_token_sent_at>` | Verification link only; no school data |
| `teacher_new_request` | 8.1 send or re-source | Teacher | `<short_code>` | No school name; no school contact details |
| `admin_teacher_response` | 8.5 response or inbound webhook | Active admins, one row each | `<short_code>:response` | May name the school |
| `school_candidate_sent` | 8.12 share candidate | School user | `<requirement_teacher_id>` | Teacher placement profile only; no contact details |
| `teacher_interview_scheduled` | 8.17 schedule interview | Teacher | `<requirement_teacher_id>:<interview_date>:<interview_time>` | No school name |
| `teacher_interview_result` | 8.18 complete interview | Teacher | `<requirement_teacher_id>:<result>` | No school name |
| `strike_warning` | 8.19 no-show or 7.5 admin strike | Teacher | `<strike_id>` | No reporting school identity |
| `teacher_joined` | 8.21 mark joined | Active admins, one row each | `<requirement_teacher_id>` | No school name |
| `teacher_joined_reveal` | 8.21 mark joined | Teacher | `<requirement_teacher_id>` | School name allowed; no school contact details |
| `teacher_commission_confirmed` | 9.5 confirm commission | Teacher | `<commission_id>` | Rate, amount and terms |
| `teacher_invoice_issued` | 9.8 issue invoice | Teacher | `<invoice_id>` | Invoice number, amount and due date |
| `teacher_payment_received` | 9.14 mark paid | Teacher | `<invoice_id>` | Payment receipt; no school data |
| `teacher_commission_reminder` | 11.1 daily job | Teacher | `<invoice_id>:<YYYY-MM-DD>` | One reminder per invoice per date |
| `teacher_approved` | 7.3 or 7.12 approve teacher | Teacher | `<teacher_verification_history_id>` | Approval result; no admin identity |
| `teacher_rejected` | 7.4 or 7.12 reject teacher | Teacher | `<teacher_verification_history_id>` | Reason and resubmit path; no admin identity |
| `otp_verification` | 4.4 resend OTP | User | `<otp_log_id>` | Code and 10-minute validity only |
| `auth_verify_email` | 4.1 register or 4.11 resend verification | User | `<user_id>:<auth_token_id>` | Verification link/token; 24-hour validity |
| `auth_reset_password` | 4.12 forgot password | User | `<user_id>:<auth_token_id>` | Reset link/token; 1-hour validity |
| `auth_admin_invite` | 4.5 invite admin | Invited admin | `<user_id>:<auth_token_id>` | Invite link/token; 7-day validity |

`<requirement_teacher_id>` means the pipeline row id. `<short_code>` is the six-character request code. `<otp_log_id>` is the `otp_logs.id` row created for that code. `<teacher_verification_history_id>` is the decision row written by the approve/reject transaction, so each resubmission and decision can notify again. `<school_verification_history_id>` is the submission row written by 5.9, so each resubmission can notify again.

8.1 checks school verification before any write. An unapproved school creates no `requirement_teachers` row, so no `short_code` is minted and no `teacher_new_request` row is enqueued. The trigger is unreachable, not suppressed after enqueue.

### 3.2 Audience fan-out

| Audience | Fan-out rule |
| --- | --- |
| Teacher | One `notification_logs` row per teacher recipient per channel |
| School | One row per school user per channel |
| User | One row per user per OTP code |
| Admin | One row per active admin per channel; never one row with plural recipients |

Admin fan-out must not expose one admin's address to another. In-app rows use each admin's own `users.id` as `to_address`.

## 4. Channel and approval rules

### 4.1 Approval states

| Row type | Seed state | Delivery rule |
| --- | --- | --- |
| WhatsApp | `draft` | Do not call Meta until the specific template is approved |
| Email | `not_required` | Send through Resend when the recipient has an email |
| In-app | `not_required` | Insert history row; no provider call |

`is_active = false` stops new sends for that template. It does not delete history and does not create a new route.

### 4.2 WhatsApp gate

- Template must be approved.
- Recipient must have a WhatsApp-verified mobile.
- The template must be active.
- OTP is the exception that is currently undocumented; see section 10.
- If any gate fails, skip WhatsApp before the provider call. Use the email variant where one exists. If no email variant exists, leave only the in-app row.

### 4.3 Email gate

- Recipient must have an email.
- Email is the fallback for an unavailable or unapproved WhatsApp channel.
- `admin_teacher_response` has no email row. An admin with no WhatsApp receives only in-app.
- Email OTP is not used. Do not send the seeded `otp_verification` email row; email verification uses `auth_verify_email`.

### 4.4 In-app gate

- In-app delivery is unconditional for an active template.
- `to_address` is the recipient `users.id` as text.
- `GET /v1/notifications` is history; it is not an unread inbox.
- No read or unread state exists in Phase 1.
- In-app OTP is forbidden. Do not insert an in-app OTP body because the history endpoint would expose the code.

### 4.5 Fallback order

1. WhatsApp when approved, active and verified.
2. Email when WhatsApp is unavailable, unapproved, unverified or fails, and an email row exists.
3. In-app always, subject to the OTP exclusion.
4. No SMS and no push notification in Phase 1.

## 5. Copy standards

### 5.1 Voice and structure

- Direct, transactional and plain.
- No marketing claims, urgency pressure or promises outside the contract.
- No emojis unless a later approved copy deck adds them.
- Use the recipient's name where the key provides it.
- State the next action only when the contract supports that action.
- Do not imply automatic approval, automatic deactivation, automatic confirmation or automatic payment.
- Do not say “profile stays active” unless an activation rule is added.

### 5.2 Money

- Salary range uses the seeded `Rs` form: `Rs <min> - <max>`.
- When no maximum salary exists, use the minimum only.
- Commission and invoice amounts use `INR`.
- Amounts are whole rupees in Phase 1.
- Never show a school a commission, invoice or payment amount.
- Never show a teacher another teacher's money data.

### 5.3 Dates and times

- Display in Asia/Kolkata.
- Do not expose UTC.
- Date, time and timestamp display patterns are not fully pinned; they must be approved with final copy.
- Interview messages must render the same date and time shown in the teacher projection.
- Reminder copy must say overdue or past due, not “is due”, because the daily job selects past-due invoices.

### 5.4 Enumerations

| Stored value | Display form |
| --- | --- |
| `no_show` | no-show |
| `direct_to_school` | direct-to-school application |
| `fake_documents` | document verification failure |
| `left_within_30_days` | left within 30 days |
| `selected` | selected |
| `rejected` | not selected |
| `approved` | approved |
| `rejected` school verification | not approved |

Do not expose raw database enum values when a clear display form exists.

### 5.5 URLs

- Teacher request URL is `https://app.rbmtutorhire.com/teacher/requests/{id}`.
- Optional quick-reply link: `https://wa.me/<business_number>?text=YES%20<short_code>`; it must not contain a token or secret.
- Admin and school URL formats are not specified. Do not invent them.
- A message may omit `{{url}}` when no approved destination exists.
- Never include a URL containing a token, OTP, secret or signed document link, except the three auth email keys, which use their single-use `verification_url`/`reset_url`/`invite_url` and must never be logged.

### 5.6 Placeholders

- `{{personal_note}}` is not in the seeded `teacher_new_request` body. Do not add it.
- `{{confirmed_at}}` is registry-only and used by no seeded body. Do not add it.
- Unknown placeholders must fail rendering; never send a literal `{{...}}`.
- A missing required variable fails the send. Do not substitute an empty string silently.

### 5.7 School name

- `admin_new_requirement` may name the school to admins.
- `admin_teacher_response` may name the school to admins.
- `teacher_joined_reveal` may name the school to the teacher after joining.
- `teacher_joined` must not name the school even though it is admin-facing.
- No other teacher-facing template may name the school.
- No template may include school contact person, phone or email.

### 5.8 Contact details and money

- No school message may include teacher phone or email.
- No teacher message may include school contact details.
- School messages may name the teacher but not expose contact details.
- No school message may include commission, invoice, payment, payer or rate data.
- No message may include password, bearer token, internal token, provider secret or signed document URL.

## 6. Privacy rules by recipient

| Recipient | May see | Must not see |
| --- | --- | --- |
| Teacher | Own request details before joining; own interview details; own strikes; own commission and invoice facts; own approval result and rejection reason; school name only after joining | School contact details; another teacher's data; admin identity; internal notes; admin audit data; raw OTP in history |
| School | Own requirement pipeline; candidate placement profile; own notifications | Teacher phone or email; teacher documents; strikes; agreement terms; commission, invoice or payment data |
| Admin | Operational facts needed for the action; school and teacher identity where the admin route allows it | Secrets; provider credentials; raw OTP history; full document URLs in logs |
| User during OTP | The code itself on the chosen delivery channel; 10-minute validity | Code in in-app history; code in logs; code in a URL; code in error details |

## 7. Copy anchors

These are the high-risk seeded messages. They are anchors, not permission to bypass approval.

**`teacher_new_request` WhatsApp**

> Hello {{teacher_name}}, you have a new teaching request for {{subject_name}} (Class {{class_name}}) in {{district_name}}. Salary {{salary}}. Reply YES {{short_code}} or NO {{short_code}} before {{expires_at}}. {{url}}

Rules: no school name; per-send `short_code`; fresh copy on every re-source.

**`teacher_joined` email and in-app**

> {{teacher_name}} joined for {{subject_name}} (Class {{class_name}}). Commission {{commission_amount}} is pending and becomes payable only after the first salary AND the 30-day retention period. {{url}}

Rules: admin audience; no school name; pending is not payable.

**`teacher_joined_reveal` WhatsApp**

> Congratulations {{teacher_name}}! You have joined {{school_name}} as a {{subject_name}} (Class {{class_name}}) teacher. Placement commission: YOU are responsible for it (the school pays none). It is {{commission_rate}}% of your first-month gross salary, minimum INR {{min_commission}}, and becomes payable only after you receive your first salary AND complete the 30-day retention period. Terms version {{terms_version}}. {{url}}

Rules: only teacher-facing school-name reveal; no school contact details.

**`admin_school_submitted` email and in-app**

> {{school_name}} submitted school verification. Contact: {{contact_person}} ({{phone}}, {{email}}). Documents uploaded: {{document_count}}. Review: {{url}}

Rules: admin audience only; may name the school; do not include teacher data or document contents.

**`school_contact_verify` email**

> Verify {{email}} for {{school_name}} on RBMTutorHire. This link expires in 24 hours. {{url}}

Rules: email-only; single-use link; no OTP value or other school data.

**`school_verification_result` email and in-app**

> Hello, your school account on RBMTutorHire has been {{response}}. {{reason}} {{next_step}} {{url}}

Rules: `next_step` is publish-after-approval for an approval and correct-and-resubmit for a rejection; the approved path must not say the account is awaiting approval, and the rejected path must not promise publishing.

**`teacher_commission_reminder` WhatsApp**

> Reminder: invoice {{invoice_no}} for {{amount}} is due on {{due_date}}. Please clear it so your profile stays active. {{url}}

Rules: change “is due” to overdue or past due; remove the profile-activation implication.

**`teacher_invoice_issued` WhatsApp and in-app**

> Invoice {{invoice_no}} for {{amount}} has been issued to you and is due on {{due_date}}. Payable by UPI/bank transfer. {{url}}

Rules: do not narrow payment methods. Match the API's accepted methods or use neutral instructions.

**`otp_verification` WhatsApp and email**

> Your {{channel}} verification code is {{otp}}. Valid for 10 minutes.

Rules: WhatsApp delivery gate is unresolved; the email row is not used; in-app must be excluded. Auth emails use their own keys.

**`auth_verify_email` email**

> Verify your RBMTutorHire email: {{verification_url}}. This link activates your account and signs you in. It expires in 24 hours. If you did not create an account, ignore this email.

Rules: email-only. The URL is the only approved token-bearing URL. Never log the token or URL.

**`auth_reset_password` email**

> Reset your RBMTutorHire password: {{reset_url}}. This link expires in 1 hour. If you did not request this, ignore this email.

Rules: email-only. Sending the email never confirms that the address exists. Never log the token or URL.

**`auth_admin_invite` email**

> You have been invited as an RBMTutorHire admin. Set your password: {{invite_url}}. This link expires in 7 days.

Rules: email-only. Single-use token; accepting the invite activates the admin. Never log the token or URL.

**`teacher_approved` email and in-app**

> Hello {{teacher_name}}, your teacher profile has been approved. You can now receive teaching requests. {{url}}

Rules: teacher audience; no admin identity; no school name; the in-app row is the durable record.

**`teacher_rejected` email and in-app**

> Hello {{teacher_name}}, your teacher profile needs changes before approval. Reason: {{rejection_reason}}. Update your profile and resubmit: {{url}}

Rules: teacher audience; one shared reason from the admin decision; no admin identity; no school name; reason is teacher-facing and must not contain internal notes.

**`admin_teacher_response` WhatsApp**

> {{teacher_name}} replied {{response}} to request from {{school_name}}. {{url}}

Rules: admin audience; school name allowed; no email fallback exists.

## 8. Entity references and dedupe

### 8.1 Required keys

| Key | Required `entity_ref` |
| --- | --- |
| `admin_new_requirement` | `<requirement_id>:<admin_id>` |
| `admin_school_submitted` | `<school_id>:<school_verification_history_id>:<admin_id>` |
| `school_verification_result` | `<school_id>:<approval_status>` |
| `school_contact_verify` | `<school_id>:<contact_email_token_sent_at>` |
| `teacher_new_request` | `<short_code>` |
| `admin_teacher_response` | `<short_code>:response` |
| `school_candidate_sent` | `<requirement_teacher_id>` |
| `teacher_interview_scheduled` | `<requirement_teacher_id>:<interview_date>:<interview_time>` |
| `teacher_interview_result` | `<requirement_teacher_id>:<result>` |
| `strike_warning` | `<strike_id>` |
| `teacher_joined` | `<requirement_teacher_id>` |
| `teacher_joined_reveal` | `<requirement_teacher_id>` |
| `teacher_commission_confirmed` | `<commission_id>` |
| `teacher_invoice_issued` | `<invoice_id>` |
| `teacher_payment_received` | `<invoice_id>` |
| `teacher_commission_reminder` | `<invoice_id>:<YYYY-MM-DD>` |
| `teacher_approved` | `<teacher_verification_history_id>` |
| `teacher_rejected` | `<teacher_verification_history_id>` |
| `otp_verification` | `<otp_log_id>` |
| `auth_verify_email` | `<user_id>:<auth_token_id>` |
| `auth_reset_password` | `<user_id>:<auth_token_id>` |
| `auth_admin_invite` | `<user_id>:<auth_token_id>` |

### 8.2 Dedupe rules

- A retry reuses the same `entity_ref`; it does not create a second notification.
- A new send needs a new key. Re-source produces a new `short_code`; OTP resend produces a new `otp_logs.id`.
- `teacher_joined` and `teacher_joined_reveal` are one per pipeline row; a repeat mark-joined returns `200` and does not duplicate them.
- `teacher_commission_confirmed` is one per commission.
- `teacher_invoice_issued` and `teacher_payment_received` are one per invoice.
- `teacher_commission_reminder` is one per invoice per calendar date.
- `strike_warning` is one per strike.
- `admin_new_requirement` is one per published requirement per active admin; the admin suffix prevents the unique index from collapsing fan-out rows. Drafts create no row.
- `admin_school_submitted` is one per submission per active admin; a resubmission creates a new history row and therefore a new notification.
- `school_verification_result` is one per school per decision (`approved` or `rejected`). Repeating the same decision is idempotent.
- `school_contact_verify` is one per contact-email verification request per second; the 60-second cooldown prevents collisions.
- `entity_ref` is nullable for ad-hoc rows, but every seeded transactional key above should supply one.

### 8.3 Why bare ids fail

| Bare key | Failure |
| --- | --- |
| `requirement_teacher_id` for `teacher_new_request` | Suppresses a legitimate re-source send |
| `requirement_teacher_id` for `admin_teacher_response` | Suppresses a later response after re-source |
| `user_id` for `otp_verification` | Suppresses every OTP resend |
| `school_id` for `school_verification_result` | Suppresses a later different decision |

## 9. Delivery, fallback and failure

### 9.1 Transactional outbox

- The business transaction inserts one or more pending `notification_logs` rows.
- Commit happens before any provider call.
- The drain worker claims a bounded batch, renders the template, checks channel gates, sends and records the result.
- Provider failure never rolls back the business action.

### 9.2 Channel selection

| Situation | Selection |
| --- | --- |
| WhatsApp approved and recipient verified | Send WhatsApp |
| WhatsApp unapproved, unverified or inactive | Skip WhatsApp; use email if present |
| WhatsApp provider fails | Retry; then email fallback if present |
| No email variant | In-app only |
| In-app | Always inserted except OTP |

### 9.3 Content failures

- Missing required variable: fail the send, log the error, do not send literal placeholders.
- Missing template key: fail the send; do not synthesize copy.
- Template inactive: skip new sends; leave history.
- Provider rejects copy: mark failed and surface for operations; do not rewrite automatically.

### 9.4 OTP-specific handling

- WhatsApp OTP is the phone-verification path.
- The email OTP row is not used; email verification and reset are separate `auth_*` keys.
- In-app OTP must not be inserted or served.
- OTP content never appears in logs, error bodies or notification history.
- The 10-minute validity is part of the copy; do not extend it in words.
- The verified-recipient gate conflict is unresolved; see section 10.

### 9.5 Admin failure visibility

- `notification_logs` is the delivery audit.
- No admin route exists to browse failed notifications or redeliver them.
- Operations may inspect logs and provider dashboards; this is not a product surface.
- Do not promise a UI action or add a route by implication.

## 10. Gaps and unresolved copy decisions

| ID | Issue | Impact | Handling |
| --- | --- | --- | --- |
| 10.1 | OTP cannot pass the verified-recipient gate | Phone verification may be impossible through WhatsApp | P0. Decide an explicit OTP bootstrap exception or provide another verified path. Do not silently bypass. |
| 10.2 | In-app OTP body exposes `{{otp}}` | History endpoint could leak a valid code | P0. Exclude OTP from in-app; remove or redact the seed row before launch. |
| 10.3 | `school_verification_result` lacked a decision-scoped `entity_ref` | A later different decision could be suppressed | Resolved. Use `<school_id>:<approval_status>`; a same-status repeat stays idempotent. |
| 10.4 | `personal_note` is promised but absent from copy | API and message disagree | P1. Update template and re-approve, or remove the prose promise. |
| 10.5 | Unknown reply handling conflicts | A default reply is promised in old prose but no template exists | P1. Follow current API: `200`, log and ignore. |
| 10.6 | Admin failed-notification view and redelivery absent | Operations promise has no route | P1. Do not promise it; needs a contract change. |
| 10.7 | Reminder copy claims profile deactivation | False implication | P1. Remove the clause before approval. |
| 10.8 | Invoice copy narrows payment methods | Copy conflicts with API | P1. Use neutral payment instructions or list all accepted methods. |
| 10.9 | School verification approved copy still says “once approved” | Confusing or false on approved path | P2. Rewrite or split the copy. |
| 10.10 | `teacher_commission_confirmed` omitted from confirm prose | Trigger matrix and copy inventory disagree | P2. Keep the template; fix the prose. |
| 10.11 | Admin fan-out unspecified | Could produce group sends or missing admins | P2. One row per active admin; never expose addresses to other admins. |
| 10.12 | Email OTP row is unused | Duplicate or contradictory OTP emails | Closed. Do not send the seeded email OTP; use `auth_verify_email`/`auth_reset_password`. |
| 10.13 | Date, time, money and enum formats not fully pinned | Inconsistent rendering across channels | P2. Approve display patterns with final copy. |
| 10.14 | Non-teacher `{{url}}` formats absent | Admin and school messages may lack a valid destination | P2. Omit the URL until approved. |
| 10.15 | `teacher_interview_result` WhatsApp grammar is poor | Unprofessional copy | P3. Rewrite before approval. |
| 10.16 | `teacher_commission_reminder` says “is due” for a past-due selection | Factually wrong | P3. Rewrite to overdue or past due. |
| 10.17 | Stale 13-key comment in SQL | Misleads implementers | P3. Treat this document and seed counts as authoritative. |
| 10.18 | No language, category, components or reviewer columns | Meta audit trail incomplete | P2. Operational gap; no new table without a decision. |
| 10.19 | School name is in admin messages | Admin-only, not a school privacy leak | Keep; restrict to admin audience. |
| 10.20 | No `school_new_request` key | Schools first hear at candidate share | Intentional. Do not invent a key. |
| 10.21 | `school_invoice_reminder` is retired | Re-seeding would recreate a school money surface | Do not re-seed. |
| 10.22 | A template delete route does not exist | Deleting copy is not supported | Use `is_active = false`; keep history. |
| 10.23 | Approval-result copy is a v1.2 draft | Teacher-facing copy may change before launch | Owner approval required; no send until approved. |
| 10.24 | Email deliverability for approval results is unverified | Teacher may miss the result if email fails | In-app row is the durable record; email failure never rolls back the decision. |

## 11. Acceptance cases

| ID | Scenario | Expected result |
| --- | --- | --- |
| AC-M01 | Inventory is counted | 22 keys, 50 rows, 11 WhatsApp, 21 email, 18 in-app |
| AC-M02 | Every key is checked for in-app | 15 baseline keys have an in-app row; 3 auth keys are email-only; 2 approval-result keys have email + in-app |
| AC-M03 | WhatsApp rows are inspected | All 11 start `draft` |
| AC-M04 | Email and in-app rows are inspected | All are `not_required` |
| AC-M05 | WhatsApp template is unapproved | WhatsApp skipped; email fallback used where present |
| AC-M06 | WhatsApp recipient is unverified | WhatsApp skipped; email used |
| AC-M07 | WhatsApp provider fails | Retry, then email fallback where present |
| AC-M08 | Email provider fails | Message failed; business action remains committed |
| AC-M09 | In-app message is queued | Row inserted with `to_address` equal to `users.id` text |
| AC-M10 | Retry of one send occurs | Same `entity_ref`; no duplicate delivery |
| AC-M11 | Daily reminder is queued twice on one date | One reminder for the invoice and date |
| AC-M12 | New date arrives for an overdue invoice | New reminder with the new date bucket |
| AC-M13 | Strike warning is queued twice for one strike | One send |
| AC-M14 | Payment received is queued twice for one invoice | One send |
| AC-M15 | Re-source sends a new request | New `short_code`; new `teacher_new_request` |
| AC-M16 | OTP is resent | New `otp_logs.id`; new code; no dedupe collision |
| AC-M17 | School verification changes decision | A later decision is not suppressed; needs decision-scoped id |
| AC-M18 | Teacher receives a request | No school name in the copy |
| AC-M19 | Admin receives a joined notice | `teacher_joined` has no school name |
| AC-M20 | Teacher receives a joined reveal | `teacher_joined_reveal` names the school |
| AC-M21 | School receives a candidate | No teacher phone or email |
| AC-M22 | Teacher receives interview copy | No school name |
| AC-M23 | School receives any money event | No commission, invoice or payment data |
| AC-M24 | Teacher receives a strike warning | No reporting school identity |
| AC-M25 | In-app history is read after OTP | No OTP value is present |
| AC-M26 | Logs are inspected after OTP | No OTP value is present |
| AC-M27 | Unknown WhatsApp reply arrives | `200`; logged; no auto-reply |
| AC-M28 | Malformed WhatsApp reply arrives | `200`; logged; no template failure |
| AC-M29 | Admin failed-notification view is requested | No route exists; request is not promised |
| AC-M30 | Template is inactive | New sends skipped; history retained |
| AC-M31 | Template delete is attempted | No route exists |
| AC-M32 | Placeholder is missing | Send fails; no literal `{{...}}` is sent |
| AC-M33 | `personal_note` is offered | Not rendered; seed copy governs |
| AC-M34 | `confirmed_at` is offered | Not rendered; no seeded body uses it |
| AC-M35 | Reminder is rendered | Copy says overdue or past due, not “is due” |
| AC-M36 | Profile deactivation is implied | No such implication is allowed |
| AC-M37 | Invoice copy is rendered | Does not claim only UPI or bank transfer |
| AC-M38 | School verification is approved | Copy does not say approval is still pending |
| AC-M39 | Admin fan-out is executed | One row per active admin; no shared address |
| AC-M40 | Email OTP path is inspected | Email OTP row is not used; auth emails use `auth_*` keys |
| AC-M41 | Teacher request URL is rendered | Matches the approved teacher request URL |
| AC-M42 | Admin or school URL is missing | Message omits it; no guessed URL |
| AC-M43 | `teacher_commission_confirmed` is triggered | Template exists and fires once per commission |
| AC-M44 | `school_new_request` is requested | No such key; school is first notified at candidate share |
| AC-M45 | `school_invoice_reminder` is requested | Retired; do not re-seed |
| AC-M46 | SQL key-count comment is read | 13-key comment is treated as stale |
| AC-M47 | Message contains a secret outside auth email | Rejected; no token, OTP or signed URL except auth action links |
| AC-M48 | School name is added to a non-reveal teacher template | Rejected by content review |
| AC-M49 | Teacher contact is added to a school template | Rejected by content review |
| AC-M50 | Message key is missing at send time | Send fails; no synthesized copy |
| AC-M51 | Teacher is approved | One `teacher_approved` email row and one in-app row; no admin identity |
| AC-M52 | Teacher is rejected | One `teacher_rejected` email row and one in-app row; reason matches the admin decision |
| AC-M53 | Teacher resubmits and is rejected again | New `teacher_verification_history_id`; new message; no dedupe collision |
| AC-M54 | Rejection reason contains internal notes | Rejected by content review; only teacher-facing reason is rendered |

## 12. Open items and risks

| ID | Item | Impact | Handling |
| --- | --- | --- | --- |
| 12.1 | OTP verified-recipient exception | P0 delivery blocker | Decide explicit exception before launch |
| 12.2 | In-app OTP redaction | P0 privacy blocker | Remove or exclude before launch |
| 12.3 | School verification `entity_ref` | Resolved | `<school_id>:<approval_status>` |
| 12.4 | `personal_note` mismatch | P1 content mismatch | Update template or remove promise |
| 12.5 | Unknown reply default | P1 source conflict | Keep no-op behaviour |
| 12.6 | Admin failure and redelivery route | P1 missing surface | Do not promise; needs contract change |
| 12.7 | Reminder deactivation claim | P1 false copy | Rewrite before approval |
| 12.8 | Invoice payment-method narrowing | P1 false copy | Rewrite before approval |
| 12.9 | Approved-path verification copy | P2 confusing copy | Rewrite or split |
| 12.10 | Commission-confirmed prose omission | P2 documentation defect | Fix prose; keep template |
| 12.11 | Admin fan-out ambiguity | P2 delivery defect | One row per active admin |
| 12.12 | Email OTP duplication | Closed | Email OTP row is unused; auth emails are separate |
| 12.13 | Formatting standards | P2 consistency | Approve display patterns |
| 12.14 | Non-teacher URLs | P2 missing destination | Omit until approved |
| 12.15 | Interview result grammar | P3 quality | Rewrite before approval |
| 12.16 | Reminder tense | P3 factual copy | Rewrite to overdue or past due |
| 12.17 | Stale 13-key SQL comment | P3 documentation defect | Treat this doc as authoritative |
| 12.18 | Meta template audit fields | P2 operational gap | Track outside the schema until decided |
| 12.19 | School-name presence in admin copy | Intentional but sensitive | Restrict to admin audience |
| 12.20 | No school new-request key | Intentional | Do not invent |
| 12.21 | Retired school invoice reminder | Money-surface risk | Do not re-seed |
| 12.22 | Approval-result copy approval | P1 launch blocker | Approve `teacher_approved` and `teacher_rejected` before send |
| 12.23 | Approval-result email deliverability | P2 delivery gap | In-app is authoritative; monitor failures |

## 13. Approvals, pins and change log

### 13.1 Approvals

| Role | Name | Date |
| --- | --- | --- |
| Owner | [fill at sign-off] | [fill] |
| Product | [fill at sign-off] | [fill] |
| Operations | [fill at sign-off] | [fill] |

### 13.2 Pins

| Document | Version | Role |
| --- | --- | --- |
| `docs/MESSAGES.md` | v1.4 | This document |
| `docs/API.md` | v1.5 (125 endpoint ids; 124 live) | Routes, triggers, recipients and projections |
| `docs/JOBS.md` | v1.4 | Outbox, retries, webhooks and health |
| `docs/PIPELINE.md` | v1.2 | Pipeline events and school-name reveal boundary |
| `docs/SCREENS.md` | v1.7 | Screen inventory and notification surfaces |
| `docs/UI_DESIGN.md` | v1.6 | Visual system and component-styling reference |
| `docs/PERMISSIONS.md` | v1.7 | Audience projections and privacy |
| `docs/SCHEMA.md` | v1.6 | v9 baseline plus onboarding, verification and admin-master target schema |
| `docs/TECHNOLOGY.md` | v1.0 | Approved providers and delivery blueprint |
| `docs/DECISIONS.md` | v1.6 | Decision register |
| `apps/api/prisma/seed.sql` | v8 | Copy and channel baseline |
| `apps/api/prisma/migrations/0008_onboarding_improvements/migration.sql` | planned | Approval-result template rows |
| `docs/API_ERROR_SPECIFICATION.md` | v2.7 | Error envelope |
| `docs/BUSINESS_RULES.md` | v1.2 | Notification and OTP rules |
| `docs/PRD.md` | v1.5 | Product notification constraints |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 | Template and log schema |
| `SYSTEM_ARCHITECTURE.md` | v1.1 | Superseded; historical only |

### 13.3 Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.4 (school verification) | 2026-12-06 | Added `admin_school_submitted` (email + in-app) and `school_contact_verify` (email) for 22 keys / 50 rows. School contact phone OTP reuses `otp_verification`. Added submission/contact `entity_ref`s and updated the verification-result copy for the publish gate. |
| v1.3 (school entity refs) | 2026-12-06 | Scoped `admin_new_requirement` to `<requirement_id>:<admin_id>` so fan-out to multiple admins survives the idempotency index. Resolved `school_verification_result` to `<school_id>:<approval_status>`. No template, channel or row count changed. |
| v1.2 (onboarding) | 2026-12-05 | Added `teacher_approved` and `teacher_rejected` (email + in-app); target 20 keys / 47 rows. Added approval-result copy anchors, history-scoped `entity_ref`, privacy, gaps and acceptance cases. |
| v1.1 (signup/legal copy) | 2026-12-01 | `auth_verify_email` now tells the user the link activates the account and signs them in. No key, channel or row count changed. |
| v1.1 (notification source reconciliation) | 2026-11-30 | Reconciled `NOTIFICATION_INTEGRATION.txt` v2.7; this document is the surviving template registry, provider setup remains in `docs/TECHNOLOGY.md` and delivery mechanics in `docs/JOBS.md`. Added commission-before-joined, invoice-number notification and quick-reply rules. No key, channel or row count changed. |
| v1.1 (custom auth) | 2026-11-30 | Added three email-only auth templates (`auth_verify_email`, `auth_reset_password`, `auth_admin_invite`); target 18 keys / 43 rows. Email OTP is unused; auth action links are the only approved token URLs. |
| v1.0 (ui design alignment) | 2026-11-25 | Pinned `docs/UI_DESIGN.md` v1.0 as the visual system and component-styling reference. No template, channel or content rule changed. |
| v1.0 (screens alignment) | 2026-11-25 | Pinned `docs/SCREENS.md` v1.0 as the screen inventory and notification-surface reference. No template, channel or content rule changed. |
| v1.0 | 2026-11-25 | Initial messages specification. Defines the 15-key and 40-row inventory, channel matrix, per-template triggers and recipients, entity references, copy standards, privacy rules, OTP exclusions, accepted gaps and 50 acceptance cases. Adds no template, channel, route, column or provider. |
