# RBMTutorHire — Product Requirements Document

| Item | Details |
| --- | --- |
| Product | RBMTutorHire — managed teacher-hiring marketplace, Delhi NCR |
| Doc set | `docs/` v1.1 |
| Derived from | `docs/API.md` v1.14, `docs/BUSINESS_RULES.md` v1.4, `docs/PERMISSIONS.md` v1.14, `docs/ADMIN_SOP.md` v1.8, `docs/MESSAGES.md` v1.11, `apps/api/prisma/migrations/0001_baseline/migration.sql` v9, `apps/api/prisma/seed.sql` v8, `docs/API_ERROR_SPECIFICATION.md` v2.14, `docs/TECHNOLOGY.md` v1.6, `docs/SCHEMA.md` v1.14, `docs/SCREENS.md` v2.6, `docs/DECISIONS.md` v1.13 (A25) |
| Status | Final v1.7 (dynamic admin RBAC, Team & Access, audit and admin inbox 2026-12-26; notification management 2026-12-22; school verification gate 2026-12-06; onboarding review loop 2026-12-05; signup/legal 2026-12-01) - product source of truth for scope, personas and rules. Contract truth lives in `SCHEMA.md`, `API.md` and `PERMISSIONS.md`; technology truth lives in `docs/TECHNOLOGY.md`. |
| Owner | [owner - fill at sign-off] |
| Reviewers | [team - fill at sign-off] |
| Last change | 2026-12-26 - admins have dynamic page-level roles (built-in Owner/Admin plus custom roles), Team & Access member/role lifecycle, append-only admin audit log with 2-year retention, and a shared-unread admin messages inbox; 25 notification template keys / 56 rows |

**One line:** approved schools publish a requirement; we send 2-4 verified, interested teachers within 48 hours; the teacher pays the placement commission and the school pays nothing.

## 0. How to read this document

### 0.1 Domain authority

This is a matrix, not a single ladder. Each domain has one truth:

| Domain | Truth |
| --- | --- |
| Product scope, personas, rules, metrics | **this file** |
| Tables, enums, constraints, indexes | `SCHEMA.md` + v9 baseline + committed Prisma migrations |
| Routes, guards, request/response, error codes | `API.md` + `docs/API_ERROR_SPECIFICATION.md` |
| Technology, stack, topology and operations | `docs/TECHNOLOGY.md` v1.6 |
| Roles and projections | `PERMISSIONS.md` |
| Pipeline, sourcing, commission lifecycle | `PIPELINE.md` |
| Notification keys, copy, channels | `MESSAGES.md` |
| Scheduled jobs | `JOBS.md` |
| Screens and visual design | `SCREENS.md` + `UI_DESIGN.md` |
| Build order and file maps | `docs/TECHNOLOGY.md` §24 |
| Decision history | `docs/DECISIONS.md` |
| Archived sources | `docs/_archive/` (read-only history) |
| WhatsApp broadcast module (separate product surface) | `docs/whatsapp/` — start at its `README.md` |

Rules:

1. This file never overrides a contract doc in its own domain. If the PRD and `API.md` disagree about a route, `API.md` wins for that route. If `SCHEMA.md` and the SQL disagree, the SQL wins until `SCHEMA.md` is corrected.
2. No document may invent a table, column, enum value, status, role or endpoint. New behaviour needs a decision record in `docs/DECISIONS.md` first.
3. Q-IDs are not assigned. `docs/DECISIONS.md` uses the existing A, D, O and ADR IDs; this file cites source sections and those IDs.

### 0.2 What this document is not

- Not a school-management system. There is no student, attendance, examination, timetable, fee-collection or parent entity. "Class" means a teaching level (6-12), not a room of students.
- Not a generic job board. There is no global teacher pool, no public candidate search, and no direct school-teacher contact.
- Not a payment gateway. Money is recorded manually.
- Not a native app. Teacher flows are responsive web; school flows are desktop-first web.
- Not a technical design. File trees, screens, schema and tests have their own docs.

### 0.3 Source conflicts resolved in this rewrite

| Conflict in the old set | Resolution in v1.0 | Authority |
| --- | --- | --- |
| `PRD_MVP` §9 lists "abuse" as a strike reason; `BUSINESS_RULES` §4.1 and the SQL CHECK allow four types: `no_show`, `direct_to_school`, `fake_documents`, `left_within_30_days`. | "Abuse" is **not** a strike type. It is handled by an admin ban with a reason. Flagged for owner confirmation in `docs/DECISIONS.md`. | `BUSINESS_RULES` + SQL |
| `PRD_MVP` F1.3 says a teacher is not requestable until admin approval; The retired teacher sketch said "there is no teacher approval gate". | The teacher account is usable after email confirmation, but the teacher is not requestable and not in the admin pool until `teachers.approval_status = 'approved'`. | `PRD_MVP` F1.3 + `BUSINESS_RULES` 4.2 |
| `PRD_MVP` §3.2 says "no job queue" while §10 requires a pending-row worker. | No Redis, BullMQ or broker. The notification outbox is a Postgres table drained by a worker; scheduled jobs run from systemd timers on the API host. | `PRD_MVP` §10 + `docs/TECHNOLOGY.md` v1.6 |
| `PRD_MVP` §3.2 says "scheduler daily"; §10 requires daily and hourly. | Both: daily business jobs plus hourly OTP cleanup. | `PRD_MVP` §10 + API 14 |
| The retired stack summary said "Express or NestJS" (open D1). | Express is the Phase 1 backend framework (owner decision in this rewrite, 2026-11-23). | Owner decision |

## 1. Brief

### 1.1 Overview

RBMTutorHire is a managed marketplace for teacher hiring. The platform team is the distributor, filter and bridge between schools and teachers:

1. A school posts a structured requirement: subject, class, district, salary range, experience, number of teachers.
2. The admin team searches the verified teacher pool, adds teachers to the requirement pool, and sends a request to selected teachers.
3. The teacher replies YES or NO on the website or by WhatsApp reply.
4. The admin sends interested teachers to the school.
5. The school selects, schedules interviews, tracks results, final-selects, and marks the teacher joined.
6. The teacher pays a placement commission of 30-50% of their first month's gross salary, minimum INR 6,000, only after the first salary is received and the 30-day retention rule is satisfied. The school pays zero.
7. A 30-day free replacement protects the school.

### 1.2 Problem

- Schools posting a requirement drown in hundreds of irrelevant applications.
- Schools rely on word of mouth, brokers and unreliable walk-ins.
- Teachers on job boards get no structured, verified demand and no follow-through.
- Teachers have no single place where verified schools reach them with matching opportunities.
- Neither side has a trustworthy, pipeline-based process with a guarantee.

### 1.3 Solution

- Structured requirements, not open job ads.
- A manually verified teacher pool, not an open resume dump.
- An admin-curated shortlist of 2-4 verified, interested teachers within 48 hours.
- A per-(requirement, teacher) pipeline with explicit states, reasons and timestamps.
- A teacher-paid commission with a written, versioned agreement and a 30-day replacement guarantee.

### 1.4 Personas

| Persona | Who | Needs | Comfort |
| --- | --- | --- | --- |
| School admin | School owner, principal or recruiter | Fast, verified shortlists; zero admin overhead; desktop workflow | Desktop-first, moderate digital literacy |
| Teacher | Teacher looking for a school job | Relevant paid opportunities near their district; least friction; mobile | Mobile-first web; WhatsApp alerts |
| Platform admin/recruiter | Our team | Search the pool, send requests, move the pipeline, close commissions | Desktop admin console |
| System | Scheduler + notification worker | Expire requests, flag retention, remind, deliver messages | n/a |

### 1.5 Success criteria (MVP, first 90 days)

- 20 pilot schools posting requirements in Delhi NCR.
- 300-500 verified teachers onboarded (Class 6-10 Maths first).
- 15-20 completed placements.
- Requirement repeat rate above 50%.
- Invoices collected on time >= 90%.
- Every placement has a signed, versioned commission acceptance before the request was sent.

### 1.6 Assumptions

- Launch geography is Delhi NCR only: Delhi, Haryana and UP; 11 Delhi districts plus Gurugram, Faridabad, Noida, Gautam Buddha Nagar and Ghaziabad.
- `apps/api/prisma/seed.sql` seeds a superset of 30 districts; eligibility is district overlap >= 1, so out-of-ring rows are inert.
- Teachers use a responsive website (mobile-first); no native app in MVP.
- Schools use desktop web.
- Payments are collected manually (cash, UPI, bank transfer, cheque); no payment gateway.
- The admin team runs the pipeline manually in MVP.
- One requirement = N seats; the pipeline runs per (requirement, teacher) pair.
- The product name is resolved: **RBMTutorHire**. No placeholder remains.

### 1.7 Glossary

| Term | Meaning |
| --- | --- |
| Requirement | A school's need for N teachers: one subject, one class, one district, salary range, experience, count. The central object. |
| Seat | One filled position within a requirement. One requirement has N seats, N pipelines. |
| Pipeline | The status of one (requirement, teacher) pair. |
| Response | The teacher's YES/NO to a request. |
| Deal / Commission | The earnings record tied to one successful placement. The teacher pays it. |
| Commission payer | The teacher. The school has zero commission liability. |
| Commission eligible | First salary received AND 30-day retention completed. Two separate flags, never inferred from joining alone. |
| Invoice | A real billing record raised against a confirmed commission, payable by the teacher. At most one active invoice per commission. |
| Agreement | The teacher's explicit, versioned acceptance of the commission terms. Required before a teacher can be sent a request. |
| Expired | No teacher response within the 48-hour window. A status only; no penalty. |
| Replacement | A teacher leaves within 30 days; the same requirement is re-sourced manually and the replacement carries no new commission. Not a pipeline status. |

## 2. Governing rules

### 2.1 Identity and access

1. Auth is custom-owned on AWS RDS. Passwords are Argon2id; access tokens are 15-minute HS256 JWTs; refresh tokens are 30-day opaque secrets stored as SHA-256 hashes in `auth_sessions` and rotated on every refresh. There is no Supabase Auth.
2. Login is email + password only. The email must be verified before login; an unverified account gets `403 EMAIL_NOT_VERIFIED`.
3. The password is set at registration, never as a trailing in-app step. An invited admin sets it when accepting the invite; a directly created admin, a password-reset admin or a revoked-then-reactivated admin signs in with a temporary password and must change it before using admin APIs.
4. Mobile is verified by our WhatsApp OTP before any WhatsApp send. Mobile OTP is not a login channel.
5. A user self-selects `teacher` or `school` at registration. `admin` is never self-selectable (`403 ADMIN_SELF_REGISTRATION`); admins are provisioned only through Team & Access invite/direct-create flows (or legacy admin invite) and the migration-seeded Owner bootstrap/recovery path.
6. Role selection is not approval: a self-selected teacher is not requestable and not in the admin pool until an admin approves them. A self-selected school may complete onboarding and prepare draft requirements, but cannot publish or receive candidates until an admin approves it.
7. A ban is local: `users.account_status = 'suspended'`, `teachers.is_banned`, `teachers.account_status = 'suspended'`, plus revocation of every `auth_sessions` row for the user. There is no provider ban and no `users.is_banned`.
8. There is one ban route: `POST /v1/admin/users/{id}/ban` with `{ ban: true | false, reason }`. Unban is `ban: false`. The 3-strike automatic ban uses the same service. Unban does not restore sessions.
9. Mobile change re-verifies the new number; email change re-verifies the new address. (P1)
10. Admin access is dynamic and page-level: one role per admin from 18 page permissions plus fixed `team_access` and `audit_log` capabilities. Built-in Owner has full access and is permanent; built-in Admin gets all pages plus fixed capabilities; custom roles select at least one page. Only an Owner can assign/manage Owners or edit built-in Admin permissions. At least one active Owner must always remain, and no one may change their own role or suspend/reactivate/revoke/reset themselves. Access-affecting changes revoke sessions and invalidate stale tokens (`access_version`); email is fixed after admin creation.

### 2.2 School trust and data scope

1. A school account completes onboarding version 2: profile, verified contact phone, verified contact email, optional documents and submission. It may prepare draft requirements while pending, but cannot publish or receive candidates until an admin approves it. Existing version 1 schools are grandfathered.
2. School verification gates **publishing and sourcing**, not registration. Until `schools.approval_status = 'approved'`, requirement publish and `7.1 send request` / `8.1 send to school` return `409 SCHOOL_NOT_VERIFIED`. Drafts remain owner-only and invisible to admins.
3. Verification is light-touch and batched: working phone, district, board, spot check. It is not the per-teacher evidence review. Verification history is retained.
4. The school is told the outcome by email + in-app. It is not a WhatsApp template. A rejection reason is shown to the school.
5. Critical edits (legal name, board, school type, address, district, phone, email, documents) reopen review; non-critical edits do not. Block and verify are orthogonal. `schools.is_active = false` is a block: it stops the school's marketplace writes (create/publish/change a requirement, send a message, or take any pipeline action) with `409 SCHOOL_BLOCKED`. Reads and profile/contact/document evidence writes stay open. Unblocking does not approve; approving does not unblock.
6. A school sees only candidates an admin sent to its own requirement, from `sent_to_school` onward. There is no global teacher pool and no teacher search.
7. A candidate id from another school, or one not yet sent, returns `404 NOT_FOUND`, never `403`. A 403 would confirm the candidate exists.
8. A school never sees documents, strike counts, strike reasons, commissions, invoices, teacher payout history, or teacher phone/email. Messaging stays in-platform; the API exposes no teacher contact details.
9. A school has no commission or invoice surface. Its liability is INR 0.

### 2.3 Teacher trust and visibility

1. A teacher account is usable after email confirmation, but the teacher is not requestable and not visible in the admin pool until `teachers.approval_status = 'approved'`.
2. Teacher approval is manual, with a reason on reject; every decision is logged in `teacher_verification_history`. A rejected teacher may correct the profile and resubmit to `pending`.
3. The teacher completes a guided, resumable wizard: mobile verification, personal details, subjects/classes, qualifications, locations, documents, agreement and review. All base fields except `about` are required; at least one qualification is required.
4. A teacher can upload, replace and preview current documents. Preview is short-lived; documents are never downloadable and per-document verification is not a Phase 1 surface.
5. Approval and rejection send email + in-app. The rejection copy carries a teacher-facing reason and a resubmit path; admin identity and internal notes are never shown.
6. The 24-business-hour review target is an operating goal. It is not an automated deadline and never auto-rejects.
7. Only approved, not banned, not deleted teachers appear in the pool and receive requests.
4. Before a teacher can be sent a request, they must accept the current commission terms. Without a current acceptance, `7.1` returns `409 AGREEMENT_REQUIRED`.
5. The agreement is versioned evidence: terms version, exact rate shown, minimum shown, text snapshot, timestamp, IP and user agent. A bare "I agree" is not acceptable evidence. Publishing a new version never rewrites a past acceptance.
6. The rate used for a commission is the rate the teacher accepted, not the current default. A commission cannot be created without an acceptance.
7. The teacher sees the request's subject, class, district, salary range, experience, number of seats, 48-hour expiry and short code. The school is **not named**.
8. The school name is revealed only at `joined`, in the `teacher_joined_reveal` message and the My Jobs screen.
9. The teacher never sees the pipeline, other teachers, admin logic or school contact details; the school name is revealed only at `joined`.
10. The teacher sees their own strike count, never the admin's strike reasons. A no-show reported by a school is an automatic system strike; the teacher is told the strike and the running count, never who issued it.
11. The teacher sees their own commission, invoice and payment status. The teacher is the payer.

### 2.4 Data and privacy

1. No Aadhaar in MVP. Documents are photo, qualification certificate and resume only. The schema allows more types for later; the app accepts only these three.
2. Documents and images live in one private S3 bucket, served by short-lived presigned URLs. A document URL is never public.
3. No API projection exposes teacher phone/email to a school or school contact details to a teacher; the school name is revealed to the teacher only after `joined`.
4. The admin is always the bridge. Teacher and school never communicate outside the platform channels.
5. PII-light: no ID numbers, no full bank details, no password or OTP in logs.
6. Signup requires acceptance of the current terms and privacy versions. `user_consents` stores immutable per-user evidence; publishing a new version never rewrites an old acceptance.
7. Soft-delete teachers (`teachers.is_deleted` + `deleted_at`); audit via `teacher_verification_history`, `notification_logs` and the admin audit log (`admin_audit_logs`, 2-year retention, secrets redacted).

### 2.5 Money

1. The school pays zero commission, ever. The platform never charges, invoices or deducts from a school.
2. The teacher is the sole commission payer: 30-50% of the first month's gross salary, minimum INR 6,000.
3. `commission_amount = GREATEST(ROUND(total_salary * commission_rate / 100), min_commission)`.
4. The salary basis is the documented gross salary recorded at mark-joined. The rate is the one the teacher accepted.
5. A commission is eligible only when **both** are true: `first_salary_received` (admin-recorded with a date) and `retention_period_completed` (teacher still active at the 30-day mark). Joining alone creates no payable obligation.
6. Commission statuses: `pending → confirmed → invoiced → paid`, or `cancelled`. `eligible` is not a status; it is a derived flag.
7. A teacher who leaves before their first salary owes nothing. The commission is cancelled with `left_before_first_salary` and kept for history.
8. A teacher who leaves within 30 days of joining gets one `left_within_30_days` strike. The requirement is then free to re-source, manually, on the same requirement; the replacement teacher carries no new commission.
9. Invoices are real rows, at most one active per commission (partial unique index), idempotent creation. The invoice number is system-generated: `RBM-INV-{YYYY}-{6-digit sequence within that year}`. The admin never types one.
10. An invoice becomes `paid` only with a verified payment: payment mode (cash, UPI, bank transfer, cheque), transaction reference and verifier.
11. `tax_treatment` is nullable and remains OPEN for the accountant/CA. No tax assumption is made anywhere.
12. All money writes are idempotent and audited; every commission/invoice state change records actor, timestamp and reason.
13. Overdue invoices are reminded daily to the teacher, never to the school.
14. Retention is recorded for the flywheel as `months_retained` at the 30-day eligibility check and the 60-day and 90-day follow-ups.

### 2.6 Time and state

1. A request expires 48 hours after it is sent. `expired` is a status only: no strike, no penalty.
2. `sourced` is an optional admin pool entry. Sending a request creates the row directly in `sent` and starts the 48-hour clock.
3. Requirement statuses: `open`, `on_hold`, `closed`.
4. Pipeline statuses (11): `sourced`, `sent`, `interested`, `sent_to_school`, `selected`, `interview_scheduled`, `interview_completed`, `final_selected`, `joined`, `rejected`, `expired`.
5. Interview statuses: `scheduled`, `completed`, `no_show`.
6. Teacher departure is **not** a pipeline status. There is no `replacement` value. Departure lives on the commission; re-sourcing is a manual admin action.
7. Declining a request or an interview is never a strike. Expiry is never a strike.

### 2.7 WhatsApp Business ownership

The WhatsApp Business account and business number are owned and controlled by the company.

**Company owner responsibilities:** own the business account, own the number, own the templates, submit templates for Meta approval and record the resulting `approval_status`, and administer billing and the account.

**Developer responsibilities:** build the backend integration and API calls, enqueue messages, handle delivery and status callbacks, and implement the approved admin email retry and role channel settings. There is no automatic cross-channel fallback. The developer never assumes a template is approved.

## 3. Requirements

P0 = pilot must; P1 = should; P2 = later.

### 3.1 Authentication and accounts

| ID | Requirement | P |
| --- | --- | --- |
| AUTH-1 | Register as teacher or school: email, password, mobile and role; teacher adds full name; school adds school name and contact person; both accept the current terms and privacy versions. Registration creates the local account, role profile and consent evidence. Email verification activates the account and signs the user in; mobile is verified later via WhatsApp OTP. | P0 |
| AUTH-2 | Login with email + password, rotate a 30-day refresh session and issue a 15-minute access token. OTP is never a login channel. | P0 |
| AUTH-3 | Password reset by single-use email token; reset revokes all sessions. Change-password requires the current password. | P0 |
| AUTH-4 | Admin accounts are never self-selectable. Team & Access creates an admin by invite (7-day single-use email link; accepting sets password, requires full name + unique mobile and activates the account) or directly (temporary password, forced first-login change, no email). Email is read-only after creation; duplicate email/mobile returns `409 ALREADY_EXISTS`; pending invites can be resent or cancelled. | P0 |
| AUTH-5 | Ban/unban is local through one route and revokes all sessions; 3-strike auto-ban uses the same service. | P0 |
| AUTH-6 | Mobile change re-verifies the new number; email change re-verifies the new address. | P1 |
| AUTH-7 | WhatsApp OTP limits: 3/hour and 5/day per mobile, 60s resend. Login locks after five failures in 15 minutes for 15 minutes; auth/general limits per `API.md` §15.4. | P0 |

### 3.2 School features

| ID | Requirement | P |
| --- | --- | --- |
| SCH-1 | Register school: signup captures school name and contact person; complete the profile with phone, email, address, district, board and type. | P0 |
| SCH-2 | Post requirements immediately after profile complete; no account approval gate. | P0 |
| SCH-3 | School verification gates `7.1` and `8.1` with `409 SCHOOL_NOT_VERIFIED`; light-touch, batched, email + in-app outcome. | P0 |
| SCH-4 | Block/unblock with `409 SCHOOL_BLOCKED` on writes; reads stay open; block and verify orthogonal. | P0 |
| SCH-5 | Create requirement: subject, class, experience, salary range (min/max), district, number of teachers. One requirement = one subject + one class + one district. | P0 |
| SCH-6 | List requirements; per-requirement pipeline views: candidates, selected, interviews, final selected, joined. | P0 |
| SCH-7 | View candidates sent to the requirement; select or reject; reject reason required, `reason_source = 'school'` derived server-side. | P0 |
| SCH-8 | Schedule interview with date, time, mode (online/offline). | P0 |
| SCH-9 | Track interviews: scheduled, completed, no-show; mark completed, select, reject, no-show. | P0 |
| SCH-10 | Final select; mark joined. Mark-joined creates the commission in `pending`, never `confirmed`, and never raises an invoice. | P0 |
| SCH-11 | No commission or invoice surface; no school payment obligation; school liability INR 0. | P0 |
| SCH-12 | No global candidate pool, no teacher search; candidates only from `sent_to_school` onward. | P0 |

### 3.3 Teacher features

| ID | Requirement | P |
| --- | --- | --- |
| TCH-1 | Multi-step profile wizard: personal → teaching details → documents. Progress tracked. | P0 |
| TCH-2 | Mark 1-10 districts willing to work in; subjects, classes, qualifications. | P0 |
| TCH-3 | Upload photo, qualification certificate, resume. No Aadhaar. Private S3 only. | P0 |
| TCH-4 | Versioned commission agreement before any request; `409 AGREEMENT_REQUIRED` without it. | P0 |
| TCH-5 | Dashboard: new requests, awaiting reply, interviews, commission pending. | P0 |
| TCH-6 | Request detail: subject, class, district, salary range, experience, seats, 48h expiry, short code. No school name. | P0 |
| TCH-7 | Reply YES/NO on the website, or by WhatsApp reply `YES <code>` / `NO <code>`. | P0 |
| TCH-8 | My Responses: answered requests only, filtered as Interested / Not interested / Later (later stages shown as the stage); waiting requests stay in Teaching Requests. | P0 |
| TCH-9 | Interview page visible only at `interview_scheduled`; accept or decline. No school name. | P0 |
| TCH-10 | My Jobs: joined placements; school name revealed here for the first time. | P0 |
| TCH-11 | Own commission, invoice and payment status; accepted terms version and rate. | P0 |
| TCH-12 | No pipeline, other teachers, admin logic or school contact details; school identity only after `joined`. | P0 |

### 3.4 Admin features

| ID | Requirement | P |
| --- | --- | --- |
| ADM-1 | Dashboard: requirements today, pipeline counts, pending responses, commissions pending/overdue. | P0 |
| ADM-2 | Teacher review queue: list, search and filter by subject, class, district, qualification, salary expectation, approval status and review age; document preview. | P0 |
| ADM-3 | Add teacher to a requirement pool (`sourced`). | P0 |
| ADM-4 | Verify a school: approve or reject with reason; email + in-app outcome; pending-verification list. | P0 |
| ADM-5 | Send request to a teacher (`7.1`); gated by school verification; triggers WhatsApp + email + in-app. | P0 |
| ADM-6 | Kanban pipeline per requirement across the 11 statuses. | P0 |
| ADM-7 | Send to school (`8.1`); gated by school verification. | P0 |
| ADM-8 | Commissions: list/detail, record first salary, set 30-day retention flag, confirm, issue invoice, record verified payment. | P0 |
| ADM-9 | Departure and replacement: mark teacher inactive with reason; cancel or preserve commission per §2.5; re-source manually. | P0 |
| ADM-10 | Master data: states, districts, subjects, classes, class-subject mapping, qualifications. Managed via API, not SQL edits. Duplicate mappings rejected. | P0 |
| ADM-11 | Settings: notification templates, notification channel settings per role, site config and published commission terms. Publishing a new terms version never rewrites a past acceptance. | P0 |
| ADM-12 | School management: approve, reject, block, unblock; block and verify are separate levers. | P0 |
| ADM-13 | Teacher decisions: approve or reject with one reason; bulk approve/reject with per-item results; every decision logged and notified. | P0 |
| ADM-14 | Onboarding funnel: aggregate counts by step and status. No teacher PII and no named drill-down. | P1 |
| ADM-15 | Notification management: read role-level channel settings for `admin`, `teacher` and `school` across `email`, `in_app` and `whatsapp`; view redacted delivery failures; manually retry a retryable email row on the same log row. Protected verification keys ignore settings. No bulk, WhatsApp or in-app retry and no automatic fallback. | P0 |
| ADM-16 | Dynamic admin roles: list, create, edit, archive and restore custom roles with 18 page permissions; fixed `team_access` and `audit_log` badges are not selectable; built-in Owner is immutable; built-in Admin name/description locked and permissions editable only by Owner; custom role requires at least one page; archive only when member count is zero (including revoked members); archived roles cannot be assigned. | P0 |
| ADM-17 | Team & Access member management: search/list/filter/paginate; invite or direct-create; edit name/mobile/role; suspend, reactivate, revoke with role + temporary password, reset password; resend/cancel pending invites; self-action, last-active-Owner, archived-role and invalid-transition guards; forced password change for invited, directly created, reset and reactivated-from-revoked admins. Requires Owner or fixed `team_access`. | P0 |
| ADM-18 | Admin audit log: every admin write/change plus sensitive admin reads is recorded with actor, action, category, entity, before/after redacted metadata, IP, user agent and request id; no secrets/tokens/passwords in audit data; read-only paginated log with filters/detail; retained 2 years and purged by the daily job. Requires Owner or fixed `audit_log`. | P0 |
| ADM-19 | Admin messages inbox: list existing requirement/candidate message threads with search/filter/pagination, open a thread and explicitly mark it seen; admin recipients share unread state (`messages.seen_at` for `to_role = 'admin'`); new threads start only from requirement/candidate screens; inbox never changes pipeline stage. Requires Owner or `admin_messages`. | P0 |
| ADM-20 | Owner bootstrap and recovery: migration seeds Owner and Admin roles and backfills existing admins to Admin; API startup ensures an active Owner via existing active admin named by `ADMIN_OWNER_EMAIL`, failing loudly if none exists; operator command `admin:assign-owner` performs the same audited assignment. | P0 |
| ADM-21 | Permission-aware admin UI: navigation, dashboard and actions follow live `admin.permissions`/`admin.capabilities` from session; direct forbidden routes show permission-denied without data; pending-only admins see only pending teachers (`teachers_pending`), full teacher access requires `teachers`; WhatsApp Marketing is gated by `whatsapp_marketing`. | P0 |

### 3.5 Pipeline

| ID | Requirement | P |
| --- | --- | --- |
| PIPE-1 | One pipeline per (requirement, teacher) pair; 11 statuses; every transition validated server-side. | P0 |
| PIPE-2 | 48-hour response deadline; `expired` is silent, no strike. | P0 |
| PIPE-3 | Teacher YES moves `sent → interested` automatically; NO moves to `rejected` (`reason_source = 'teacher'`, no strike). | P0 |
| PIPE-4 | Admin moves `interested → sent_to_school`. | P0 |
| PIPE-5 | School moves `sent_to_school → selected / rejected`, `selected → interview_scheduled`, interview → `interview_completed` or no-show, then `final_selected`, then `joined`. | P0 |
| PIPE-6 | Interview no-show moves the candidate to `rejected` and records one system-issued `no_show` strike in the same action. | P0 |
| PIPE-7 | Admin may reject at any stage with a reason; `reason_source = 'admin'`. | P0 |
| PIPE-8 | Departure is not a status; re-sourcing is manual on the same requirement; the replacement carries no new commission. | P0 |

### 3.6 Commission and invoicing

| ID | Requirement | P |
| --- | --- | --- |
| COMM-1 | Teacher-paid only; school liability INR 0; no school commission endpoint. | P0 |
| COMM-2 | Rate 30-50%, taken from the accepted agreement; minimum INR 6,000; no default rate. | P0 |
| COMM-3 | Eligibility = first salary received AND 30-day retention completed; both tracked separately; `409 COMMISSION_NOT_ELIGIBLE` otherwise. | P0 |
| COMM-4 | Statuses `pending → confirmed → invoiced → paid`, or `cancelled`; no `eligible` status. | P0 |
| COMM-5 | One active invoice per commission; idempotent creation; system-generated number `RBM-INV-YYYY-NNNNNN`; format CHECK in SQL. | P0 |
| COMM-6 | Payment requires mode, transaction reference and verifier; an invoice never becomes paid merely by being issued. | P0 |
| COMM-7 | Teacher leaves before first salary: no commission owed; cancel with `left_before_first_salary`; keep history. | P0 |
| COMM-8 | Teacher leaves within 30 days: one `left_within_30_days` strike; free re-source on the same requirement; no new commission for the replacement. | P0 |
| COMM-9 | `tax_treatment` nullable; GST/TDS treatment OPEN with the accountant; no endpoint may reject a NULL tax treatment. | P0 |
| COMM-10 | Overdue invoice reminder daily to the teacher, not the school. | P0 |

### 3.7 Notifications

| ID | Requirement | P |
| --- | --- | --- |
| NOTIF-1 | 25 template keys / 56 channel rows: 11 WhatsApp, 24 email and 21 in-app. Delivery obeys the template/channel gates, recipient verification and admin role settings; protected keys (`otp_verification`, `auth_verify_email`, `auth_reset_password`, `auth_admin_invite`, `school_contact_verify`) ignore settings. Admin RBAC, audit and inbox add no template rows. | P0 |
| NOTIF-2 | Sending is asynchronous: a pipeline action inserts a `notification_logs` row in `pending` and returns; a worker delivers it. A notification failure never fails the business action. | P0 |
| NOTIF-3 | WhatsApp template approval state is tracked in `notification_templates.approval_status`; an unapproved template is skipped, not attempted. | P0 |
| NOTIF-4 | Channels are independent: no automatic cross-channel fallback. Disabled pending rows are cancelled before provider calls. Admin-only log 10.10 is redacted; same-row email retry 10.11 is allowed only when `can_retry` is true. | P0 |
| NOTIF-5 | Inbound WhatsApp maps `YES <code>` / `NO <code>` to the request via `requirement_teachers.short_code`, generated at send time. | P0 |
| NOTIF-6 | `notification_logs` records status (`pending`, `sent`, `delivered`, `failed`, `cancelled`), provider reference, attempts and a per-send `entity_ref` so daily reminders and repeat strike warnings are not deduplicated away. | P0 |
| NOTIF-7 | Daily reminders, 48-hour expiry, 30-day retention flag and overdue reminders run on the scheduler; OTP cleanup runs hourly. | P0 |
| NOTIF-8 | Admin-only role channel settings control `email`, `in_app` and `whatsapp` for `admin`, `teacher` and `school` (nine seeded enabled rows); no per-user or per-template override exists. | P0 |

### 3.8 Data, operations and non-functional

| ID | Requirement | P |
| --- | --- | --- |
| DATA-1 | PostgreSQL on AWS RDS is the database; the SQL schema is the baseline and Prisma Migrate owns go-forward changes; seed data is versioned. | P0 |
| DATA-2 | Soft-delete teachers; audit verification and notifications; financial writes idempotent and DB-guarded. | P0 |
| DATA-3 | Private S3 bucket for documents and images; short-lived presigned URLs; no public bucket. | P0 |
| OPS-1 | Daily scheduler + hourly OTP cleanup; internal endpoints protected by a secret header; jobs idempotent. | P0 |
| OPS-2 | `/health` endpoint monitored; structured logs with no secrets, OTPs or full PII. | P0 |
| OPS-3 | Backups daily and restore-tested. | P0 |
| OPS-4 | Performance: teacher search and pipeline loads under 2 seconds at MVP volumes. Availability target 99%+. | P0 |

## 4. End-to-end flows

### W1 — Teacher registration to requestable

1. Register with email, password, mobile, full name and accepted terms/privacy versions (`POST /v1/auth/register`); the local user, draft teacher profile and consent evidence are created together.
2. Verify email (`POST /v1/auth/verify-email`); the account becomes active and the user is signed in and sent to onboarding.
3. Verify mobile with WhatsApp OTP. Until approval, a mobile change moves the new number to `pending_mobile`; the old verified number stays active until the new one is verified.
4. Accept the current commission terms (versioned evidence).
5. Complete the guided, resumable wizard: personal details, subjects/classes, qualifications, locations, documents, agreement and review. All base fields except `about` and at least one qualification are required; `profile_completed` sets `approval_status = 'pending'`.
6. Admin reviews the queue with document preview and approves, or rejects with one reason. Bulk approve/reject is available; bulk reject applies only to pending teachers and shares one reason.
7. Approval and rejection send email + in-app. The rejected teacher sees the reason, corrects the profile and resubmits to `pending`.
8. Only then is the teacher requestable and visible in the admin pool.

### W2 — School registration to posted requirement

1. Register with school name, contact person and accepted terms/privacy versions; verify email; the account becomes active and the user is signed in and sent to onboarding.
2. Verify mobile with WhatsApp OTP.
3. Complete the school profile.
4. Post a requirement immediately; `requirements.status = 'open'`.
5. Admin verifies the school (light-touch, batched).
6. Until approved, sourcing actions return `409 SCHOOL_NOT_VERIFIED`; the requirement itself is visible to the admin.

### W3 — Admin sources and sends a request

1. Admin searches the pool and adds a teacher to the requirement (`sourced`).
2. Admin sends the request (`7.1`): gated by school verification and the teacher's current agreement.
3. The row is created directly in `sent`; `expires_at = now() + 48h`; `short_code` generated.
4. WhatsApp + email + in-app are enqueued; the API returns without waiting for a provider.

### W4 — Teacher answers

1. Teacher opens the request on the website or replies `YES <code>` / `NO <code>` on WhatsApp.
2. YES → `interested`; NO → `rejected` with `reason_source = 'teacher'`; no strike either way.
3. No reply by `expires_at` → `expired`; no strike, no penalty.

### W5 — Pipeline to joined

1. Admin sends the interested teacher to the school (`8.1`); status `sent_to_school`.
2. School selects (`selected`) or rejects (reason required).
3. School schedules an interview (`interview_scheduled`).
4. Interview completed (`interview_completed`) or no-show (rejected + system strike).
5. School final-selects (`final_selected`).
6. School marks joined (`joined`); commission row created in `pending`.

### W6 — Commission and invoice

1. Admin records the first salary (amount + date) and the 30-day retention flag.
2. Only when both are true may the admin confirm the commission.
3. Admin issues exactly one active invoice; the number is system-generated.
4. Admin records a verified payment; the invoice becomes `paid`; the commission becomes `paid`.
5. A teacher who leaves before the first salary owes nothing.

### W7 — Teacher leaves

1. Admin marks the teacher inactive with a reason; departure is not a pipeline status.
2. If before first salary: commission cancelled, no invoice.
3. If within 30 days of joining: one `left_within_30_days` strike; the requirement is free to re-source manually; the replacement carries no new commission.

### W8 — Strike and ban

1. A no-show reported by the school creates one system strike and rejects the candidate in the same action.
2. Admin-issued strikes name the admin; every strike carries a reason.
3. At 3 strikes: automatic permanent ban through the one ban route; both layers are updated; the teacher loses pool visibility and new requests.
4. Declines and expiries never create strikes.

### W9 — School verification and blocking

1. School posts requirements while `approval_status = 'pending'`.
2. Admin verifies (approve or reject with reason); outcome by email + in-app.
3. A block (`is_active = false`) stops writes with `409 SCHOOL_BLOCKED`; reads stay open.
4. Unblocking does not approve; approving does not unblock.

## 5. Status model (summary)

| Object | Values | Notes |
| --- | --- | --- |
| `users.role` | teacher, school, admin | admin invite-only |
| `users.account_status` | draft, inactive, active, suspended | draft until email verification; suspended = ban |
| `teachers.approval_status` | draft, pending, approved, rejected | manual admin decision |
| `schools.approval_status` | draft, pending, approved, rejected | gates sourcing |
| `requirements.status` | open, on_hold, closed | |
| `requirement_teachers.status` | sourced, sent, interested, sent_to_school, selected, interview_scheduled, interview_completed, final_selected, joined, rejected, expired | 11 values |
| `requirement_teachers.response` | yes, no | null until answered |
| `requirement_teachers.interview_status` | scheduled, completed, no_show | |
| `commissions.status` | pending, confirmed, invoiced, paid, cancelled | |
| `invoices.status` | issued, paid, cancelled | |
| `notification_logs.status` | pending, sent, delivered, failed, cancelled | |
| `notification_templates.approval_status` | draft, pending, approved, rejected, not_required | |

Full definitions and constraints: `SCHEMA.md`.

## 6. Notification keys (summary)

| Event | Key | Channels | Recipient |
| --- | --- | --- | --- |
| New requirement | `admin_new_requirement` | Email + InApp | Admin |
| School submitted | `admin_school_submitted` | Email + InApp | Admin |
| School account reviewed | `school_verification_result` | Email + InApp | School |
| School contact verify | `school_contact_verify` | Email | Saved school contact |
| School interview response | `school_interview_response` | Email + InApp | School |
| Teacher receives request | `teacher_new_request` | WhatsApp + Email + InApp | Teacher |
| Teacher replies YES/NO | `admin_teacher_response` | WhatsApp + InApp | Admin |
| Sent to school | `school_candidate_sent` | Email + InApp | School |
| Teacher approved/rejected | `teacher_approved`, `teacher_rejected` | Email + InApp | Teacher |
| Interview scheduled | `teacher_interview_scheduled` | WhatsApp + Email + InApp | Teacher |
| Interview result | `teacher_interview_result` | WhatsApp + Email + InApp | Teacher |
| Interview no-show (system strike) | `strike_warning` | WhatsApp + Email + InApp | Teacher |
| Joined (commission pending) | `teacher_joined` | Email + InApp | Admin |
| Joined — identity + terms reveal | `teacher_joined_reveal` | WhatsApp + Email + InApp | Teacher |
| Commission confirmed | `teacher_commission_confirmed` | WhatsApp + Email + InApp | Teacher |
| Invoice issued | `teacher_invoice_issued` | WhatsApp + Email + InApp | Teacher |
| Payment received | `teacher_payment_received` | WhatsApp + Email + InApp | Teacher |
| Invoice past due | `teacher_commission_reminder` | WhatsApp + Email + InApp | Teacher, daily |
| Mobile OTP | `otp_verification` | WhatsApp + InApp | User |
| Verify email | `auth_verify_email` | Email | User |
| Reset password | `auth_reset_password` | Email | User |
| Admin invite | `auth_admin_invite` | Email | Invited admin |

The 25 keys / 56 rows are 11 WhatsApp, 24 email and 21 in-app. `admin_teacher_response` is the only key with no email variant. Delivery has no automatic cross-channel fallback and obeys the admin role channel settings; protected verification keys ignore those settings. Full copy, channel matrix and placeholders: `MESSAGES.md`.

## 7. Success metrics (track from day 1)

| Metric | Target | Denominator |
| --- | --- | --- |
| sent → interested | >= 30% | `sent` rows |
| interested → sent_to_school | tracked | `interested` rows |
| sent_to_school → selected | >= 50% | `sent_to_school` rows |
| selected → joined | >= 80% | `selected` rows |
| 48h expiry rate | tracked | `sent` rows |
| Avg days requirement → joined | <= 30 | joined rows |
| Requirement repeat rate | >= 50% | schools with >= 2 requirements |
| Cost per placement (admin hours) | tracked weekly | placements |
| Invoices collected on time | >= 90% | invoices due |

## 8. Launch

Go/no-go before the pilot:

- Accountant/CA sign-off on GST/TDS treatment; the first real invoice is blocked until then.
- Meta WhatsApp template approval and DLT approval.
- All P0 requirements pass; zero critical or high defects.
- Private S3 bucket and presigned URLs verified.
- Daily backup and restore tested.
- Staff dry run covers: register → approve → post requirement → source → send → YES → sent_to_school → interview → joined → commission → invoice → paid.
- Pilot metrics baseline recorded.

Build order is not repeated here. See `docs/TECHNOLOGY.md` §24. Phase 1 is 0-10k users.

Phase 2 direction is not committed. Candidates are: WhatsApp template flows at higher volume, Redis or a broker when caching or rate limiting outgrows Postgres, matching signals and an AI "most likely to be hired" shortlist, verification-as-a-service, payroll and benefits, multi-city expansion, and licensing the operating model to other agencies.

## 9. Out of scope (Phase 1)

- Payment gateway or automated collection.
- Teacher mobile app.
- In-app school-teacher chat or calling.
- Interview calendar sync.
- Redis, BullMQ or broker.
- AI shortlisting or auto-matching.
- Multi-city UI (schema supports it; launch is NCR).
- Student or school management: attendance, exams, timetable, fees, parents.
- Ratings, referrals, payroll, benefits.
- WhatsApp flows at higher volume (Phase 2).
- Native push notifications.

## 10. Decisions and open items

Resolved (recorded here and in `docs/DECISIONS.md`; technology detail is in `docs/TECHNOLOGY.md` §6.1):

- Product name: RBMTutorHire.
- Commission payer: teacher; school INR 0.
- Commission rate: 30-50% of first-month gross, minimum INR 6,000, from the accepted agreement.
- Eligibility: first salary received AND 30-day retention completed.
- Teacher leaves before first salary: no commission.
- Teacher leaves within 30 days: one strike + free manual re-source; replacement carries no new commission.
- Departure is not a pipeline status.
- Payout guard: removed.
- Invoice numbering: system-generated `RBM-INV-YYYY-NNNNNN`, per-year counter, concurrency-safe.
- Backend framework: Express (owner decision, 2026-11-23; recorded in `docs/TECHNOLOGY.md` §6.1).
- Notification delivery: Postgres outbox + in-process drain; no Redis or broker.
- General rate limit: in-process for the single Phase 1 instance (`A12`); move to shared storage before a second instance.
- Schema authority: Prisma Migrate owns go-forward schema; SQL v9 is the baseline.

Open:

| ID | Item | Owner | Blocks |
| --- | --- | --- | --- |
| D2 | GST/TDS/withholding on a teacher-paid commission; `tax_treatment` stays nullable | Accountant/CA | First real invoice only |
| D10 | Whether the INR 6,000 floor should be capped as a percentage of first salary | Owner | Nothing; the floor is in force |

## 11. Approvals and pins

Derived from:

- `docs/API.md` v1.14 (157 endpoint ids; 156 live)
- `docs/BUSINESS_RULES.md` v1.4
- `docs/PERMISSIONS.md` v1.14
- `docs/ADMIN_SOP.md` v1.8
- `docs/MESSAGES.md` v1.11
- `apps/api/prisma/migrations/0001_baseline/migration.sql` v9
- `apps/api/prisma/seed.sql` v8
- `apps/api/prisma/migrations/20261226100000_admin_rbac_audit/migration.sql` (applied)
- `docs/API_ERROR_SPECIFICATION.md` v2.14 (101 codes: 97 active, 4 inactive)
- `docs/TECHNOLOGY.md` v1.6 (approved build blueprint and technology authority)
- `docs/DECISIONS.md` v1.13 (decision register, including A25)
- `docs/PIPELINE.md` v1.5 (pipeline state and transition reference)
- `docs/JOBS.md` v1.8 (scheduled jobs and recurring process reference)
- `docs/SCREENS.md` v2.6 (screen inventory and navigation reference)
- `docs/UI_DESIGN.md` v2.2 (visual system and component-styling reference)
- `docs/SCHEMA.md` v1.14 (46-table target schema)
- `SYSTEM_ARCHITECTURE.md` v1.1 (superseded 2026-11-24; historical)

Sign-off:

| Role | Name | Date |
| --- | --- | --- |
| Owner | [fill] | [fill] |
| Tech lead | [fill] | [fill] |
| Accountant/CA | [fill] | [fill] |

## Appendix — Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.7 (dynamic admin RBAC, Team & Access, audit and inbox) | 2026-12-26 | Added dynamic admin roles (built-in Owner/Admin + custom page-level roles), fixed `team_access`/`audit_log` capabilities, Team & Access invite/direct-create and member/role lifecycle, forced first-login password change, Owner bootstrap/recovery, append-only admin audit log with 2-year retention, shared-unread admin messages inbox and permission-aware admin UI. Updated AUTH-4 and admin rules; aligned notification inventory to 25 keys / 56 rows (11 WhatsApp, 24 email, 21 in-app); re-pinned all sources. |
| v1.6 (notification management) | 2026-12-22 | Added admin role channel settings, redacted delivery log and same-row email-only retry; no automatic cross-channel fallback; template inventory aligned to 23 keys / 52 rows. |
| v1.5 (school verification gate) | 2026-12-06 | School onboarding v2, verified contacts, optional documents, draft/publish requirements, approved-only sourcing and critical-edit re-review. |
| v1.4 (onboarding review loop) | 2026-12-05 | Guided resumable teacher wizard, document manager with preview, verified mobile change, bulk review decisions, approval/rejection notifications, 24-business-hour target and aggregate funnel. |
| v1.3 (signup/legal) | 2026-12-01 | Role-specific signup with school contact, required terms/privacy consent, activation and auto-login on email verification; mobile verification moved after onboarding. Updates AUTH-1, SCH-1, W1/W2 and data privacy. |
| v1.2 (source merge) | 2026-11-30 | Merged remaining `PRD_MVP.txt` v1.11 detail into this document: `months_retained` 30/60/90-day flywheel checkpoints, WhatsApp Business account/number/template ownership split and the full uncommitted Phase 2 direction. No Phase 1 requirement changed. |
| v1.1 (custom auth) | 2026-11-30 | Replaced Supabase Auth with AWS RDS custom auth: local credentials, email verification, JWT/refresh sessions, password reset, admin invite accept and local ban/session revocation. Updated AUTH-1 to AUTH-7, W1/W2, DATA-1 and auth emails. |
| v1.0 (ui design alignment) | 2026-11-25 | Pinned `docs/UI_DESIGN.md` v1.0 as the visual system and component-styling reference. Records placeholder branding, trust-first navy and teal, light mode, English-only copy, density rules and accessibility standards. Product scope unchanged. |
| v1.0 (screens alignment) | 2026-11-25 | Pinned `docs/SCREENS.md` v1.0 as the screen inventory and navigation reference. Records role areas, gates, global states, unsupported surfaces and open UI gaps. Product scope unchanged. |
| v1.0 (messages alignment) | 2026-11-25 | Pinned `docs/MESSAGES.md` v1.0 as the message template and channel reference. Records the 15-key inventory, channel rules, privacy boundaries and open message gaps. Product scope unchanged. |
| v1.0 (jobs alignment) | 2026-11-25 | Pinned `docs/JOBS.md` v1.0 as the scheduled jobs and recurring process reference. Records timers, internal job routes, outbox drain, webhook handling and health signals. Product scope unchanged. |
| v1.0 (pipeline alignment) | 2026-11-25 | Pinned `docs/PIPELINE.md` v1.0 as the pipeline state and transition reference. Records the 11-state model, school visibility, joined/commission boundary and open pipeline source gaps. Product scope unchanged. |
| v1.0 (permissions alignment) | 2026-11-25 | Pinned `docs/PERMISSIONS.md` v1.0 as the access-control reference. Confirms no teacher contact details to schools, no school contact details to teachers, school name only after `joined`, and no school-facing commission fields. Product scope unchanged. |
| v1.0 (approval alignment) | 2026-11-24 | Technology blueprint approved; Prisma Migrate owns go-forward schema with v9 as the baseline; `SYSTEM_ARCHITECTURE.md` v1.1 superseded; D6/D9 closed; `docs/DECISIONS.md` added; contact exposure clarified to match `docs/API.md` §14 (no teacher phone/email to schools; school name only after `joined`). Product scope unchanged. |
| v1.0 | 2026-11-23 | VN2-style rewrite. Product scope unchanged; source conflicts resolved per §0.3; Express recorded as the backend decision; Q-IDs not assigned; decision log pending. |
| v1.11 | 2026-10 | Pin-only bump; API v2.9 repairs; F4.7 unchanged. |
| v1.10 | 2026-10 | Pin-only bump; block/approval orthogonality and tax treatment clarified. |
| v1.9 | 2026-10 | Invoice numbering decided. |
| v1.8 | 2026-10 | School verification gates 7.1 and 8.1. |
| v1.7 | 2026-10 | Superseded by v1.8. |
| v1.6 | 2026-10 | F3.5 written; event table matched to seed; phantom reference removed. |
| v1.5 | 2026-10 | School verification added; non-authoritative docs named. |
| v1.4 | 2026-10 | F1.3 role self-selection clarified; school data scope stated. |
| v1.3 | 2026-10 | Auth/RBAC registration order corrected. |
| v1.2 | 2026-10 | Notification contract corrected: async outbox, Meta approval, short code. |
| v1.1 | 2026-10 | Commission switched from school-paid to teacher-paid. |
