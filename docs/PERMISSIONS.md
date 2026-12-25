# RBMTutorHire - Permissions and Access Control

| Item | Details |
| --- | --- |
| Product | RBMTutorHire - managed teacher-hiring marketplace, Delhi NCR |
| Doc set | `docs/` v1.1 |
| Derived from | `docs/PRD.md` v1.7, `docs/API.md` v1.14 (157 endpoint ids; 156 live), `docs/SCHEMA.md` v1.14, `docs/TECHNOLOGY.md` v1.6, `docs/DECISIONS.md` v1.13, `docs/BUSINESS_RULES.md` v1.4 and `docs/ADMIN_SOP.md` v1.8 |
| Status | Final v1.14 - permission and access-control specification for the approved docs set, including dynamic admin roles, fixed capabilities, team lifecycle, admin audit and shared admin message inbox. |
| Owner | Engineering |
| Reviewers | Product, Security |
| Last change | 2026-12-26 - dynamic admin RBAC: added 18 selectable admin page permissions and two fixed capabilities (`team_access`, `audit_log`); Owner and built-in Admin seed roles; per-admin role assignment, invite/direct creation, forced password change, suspend/reactivate/revoke, temporary-password reset and invite resend/cancel; `access_version` JWT invalidation; admin audit log and 2-year retention; shared admin message inbox. Added endpoints 139-157. |
| Scope | Identity, custom auth, dynamic admin roles, trust states, route authorisation, resource scope, field exposure, denial behaviour and acceptance cases |
| Contract source | `docs/API.md` v1.14 (157 endpoint ids; 156 live) |
| Product source | `docs/PRD.md` v1.7 |
| Data source | `apps/api/prisma/migrations/0001_baseline/migration.sql` v9 baseline; Prisma Migrate owns go-forward schema |

**One line:** who may call which operation, whose data they may see, and what a refusal must look like.

## 0. How to use this document

### 0.1 Authority and precedence

1. `docs/API.md` v1.14 owns routes, guards, status codes and error codes. Its 157 endpoint ids (156 live) use the endpoint numbers cited here.
2. `docs/API_ERROR_SPECIFICATION.md` v2.14 owns the envelope, guard order and error registry. `docs/API.md` 12.1 and 13 restate the contract; this document does not add a code.
3. `docs/PRD.md` v1.7 owns product scope and role intent.
4. `docs/SCHEMA.md` v1.14 and the committed Prisma migrations own table shape and database behaviour.
5. `docs/TECHNOLOGY.md` v1.6 owns stack, topology, delivery and operations.
6. This document is the consolidated role and access-control source. It replaces `AUTH_ROLES_RBAC.txt` v2.7. `docs/API.md` wins where its route table and this document differ.
7. `docs/DECISIONS.md` v1.13 records decision IDs and status. It is an index, not a contract.
8. This document consolidates the above into one access-control reference. It does not create a capability. A new capability requires the owning source to change first, then a decision entry.

### 0.2 Scope and non-goals

In scope:

- The three roles and their account states.
- Role and resource scoping for all 157 endpoint ids (156 live).
- Teacher, school and admin data exposure.
- Trust gates that change an authorisation outcome.
- Refusal semantics and acceptance cases.

Out of scope:

- UI navigation, visual masking and screen copy; those belong to `SCREENS.md` and `UI_DESIGN.md`.
- Pipeline transition details beyond who may invoke them; those belong to `PIPELINE.md`.
- Money formulas and lifecycle; those belong to `docs/API.md` 9 and `docs/BUSINESS_RULES.md`.
- SQL policies. There are no RLS policies in v9; this document describes service-layer enforcement.

### 0.3 Source notes and known gaps

| Item | Resolution |
| --- | --- |
| Retired AUTH v2.7 had no separate matrix rows for requirement update and status change. | `docs/API.md` 6.4 and 6.5 are authoritative: a school may update or change the status of its own requirement; an admin may update an open/on-hold requirement and may change any requirement's status. |
| Retired AUTH v2.7 said "Settings - CRUD" for admin. | There is no general settings route. The settings-shaped operations are 5.23 terms publish, 10.2-10.4 templates, 10.8-10.9 notification channel settings, and 5.15-5.27 master data, documents and onboarding events. Do not invent another settings endpoint. |
| Retired AUTH v2.7 said admin "Schools - manage RU" and "Teachers - CRUD". | There is no admin school-profile update route and no teacher create/delete route. Admin school operations are 7.9 verify, 7.10 block and 7.11 unblock. Admin teacher operations are 7.1-7.6 and 7.12-7.14. |
| Retired AUTH v2.7 said admin may read all notifications and redeliver. | Narrowed by the approved notification-management contract: admin may read its own in-app history through 10.1, the redacted delivery log through 10.10, and retry a retryable failed/cancelled email row through 10.11. There is no bulk retry, no WhatsApp/in-app retry and no `to_address`/`payload` exposure. |
| Retired AUTH v2.7 said admin may view agreement terms. | There is no admin GET terms route. 5.23 publishes and returns the published settings object; do not invent a separate read route. |
| Retired AUTH v2.7 said teacher messages are read/update. | A teacher can read their own thread (8.7) and mark a message seen (8.11). There is no teacher free-text send route; the admin is the messaging bridge. |
| API 6.3 said a cross-school requirement returns `403`. | Corrected to `404`, matching 12.1 and 14.2. `403` remains for a role outside school/admin. |
| API 8.21 said the school receives the new Commission summary. | Corrected to a non-financial acknowledgement. The school has no commission visibility; see 6.6. |
| PRD uses older source endpoint numbers in a few workflow lines. | This document uses `docs/API.md` numbering. `docs/API.md` is the contract. |
| A banned teacher has no dedicated send-refusal error code. | The teacher must be excluded from the pool and must not be sent a request. Do not invent `TEACHER_BANNED`; the exact refusal code is an open contract gap. See 11. |
| `SCHOOL_BLOCKED` is not assigned to the admin 8.1/8.12 actions. | Do not add the code. A blocked but approved school can still be sent a request or candidate by an admin; the school cannot act on it. This is a known source gap. |
| There are no RLS policies. | The API is the only database client. Every query must scope by the authenticated actor. A Prisma service role must not be exposed to a browser. |
| Admin audit trail. | `admin_audit_logs` (v1.14) records admin writes, sensitive reads, sign-in/out and generic admin mutation fallbacks with redacted before/after data, retained 2 years. S-29 is closed for admin actions; non-admin actions still rely on their dedicated history tables. |

## 1. Roles and identity

### 1.1 The three roles

| Role | Who | Account creation | Approval gate |
| --- | --- | --- | --- |
| Teacher | Individual teacher | Self-select through 4.1 register | `teachers.approval_status` must be `approved` before the teacher is requestable or pool-visible |
| School | School or academy | Self-select through 4.1 register | No account approval gate; usable after `profile_completed`; on `onboarding_version = 2`, approval gates publishing and sourcing |
| Admin | Platform operator | Invite, direct temporary-password creation or one-time operator bootstrap | No profile approval row; member status is tracked in `users.member_status` and the assigned role in `users.admin_role_id` |

- Exactly one role per user, stored in `users.role`.
- A user can self-select `teacher` or `school` at 4.1. A user can never self-select `admin`; `role = "admin"` is always `403 ADMIN_SELF_REGISTRATION`.
- Admin users are created through the Team & Access routes (4.5 or 7.15) by a caller with the fixed `team_access` capability, or by the one-time operator bootstrap. Every admin must be assigned one active `admin_roles` row; the built-in Owner role is seeded by migration and may also be held by promoted admins.
- Self-selection is not approval. A self-selected teacher remains `draft`, not requestable and not pool-visible until 7.3. A self-selected school may complete onboarding and save draft requirements after 5.9, but on `onboarding_version = 2` it cannot publish a requirement or receive candidates until 7.9 approves it.
- Role is read from `users.role` after loading the local row. It is never read from the JWT body, a header or the request body.

### 1.2 Authentication and identity resolution

- Auth is custom-owned. Passwords are Argon2id; access tokens are 15-minute HS256 JWTs; refresh tokens are 30-day opaque secrets stored as SHA-256 hashes in `auth_sessions` and rotated on every refresh. Reuse of a rotated token revokes the whole family.
- Auth routes are 1 register, 2 session, 3 verify-mobile, 4 resend-otp, 94 login, 95 refresh, 96 logout, 97 verify-email, 98 resend-verification, 99 forgot-password, 100 reset-password, 101 change-password and 102 invite accept. Route 97 activates the account and signs in; 103 is the public legal-document read.
- Every protected request verifies the JWT, loads `users` by the JWT `sub`, then checks account state, email verification and role. A token whose row no longer exists is `403 NO_LOCAL_ACCOUNT`.
- The access token stays in memory. The refresh cookie is `rbm_refresh`, `HttpOnly; Secure; SameSite=Lax; Path=/v1/auth`; cookie-bearing auth routes require an allowlisted `Origin`. CORS never uses `*` with credentials.
- WhatsApp OTP verifies the phone number for the WhatsApp channel. It is not a login channel; routes 3 and 4 require an authenticated user. A caller with an unverified number is not refused by a protected route. The worker skips WhatsApp sends until `whatsapp_verified = true`.
- Multiple concurrent sessions are allowed. There is no device or session cap in the MVP; a refresh-token reuse revokes only the affected token family, not every session for the user.
- Public routes do not use a local role. Internal routes do not use a JWT or local role; they use `X-Internal-Token`.

### 1.3 Account and trust states

These are separate axes. Do not collapse them into one status.

| Axis | Values | Meaning |
| --- | --- | --- |
| `users.account_status` | `draft`, `inactive`, `active`, `suspended` | Local account state for every role. A self-registered user starts `draft`; an invited admin starts `inactive`; a ban sets `suspended`. |
| `teachers.approval_status` | `draft`, `pending`, `approved`, `rejected` | Teacher review state. Only 5.7 submits to `pending`; only 7.3/7.4 write `approved`/`rejected`. |
| `teachers.account_status` | `inactive`, `active`, `suspended` | Teacher-specific account state. A ban sets `suspended`; approval sets `active`. |
| `schools.approval_status` | `draft`, `pending`, `approved`, `rejected` | School verification. 5.9 writes `pending`; only 7.9 writes `approved`/`rejected`; a critical edit reopens `draft`. |
| `schools.verification_required` | `true`, `false` | `true` when a critical profile or document change reopens review. |
| `schools.contact_phone_verified_at` / `contact_email_verified_at` | timestamp, null | Verified school contact channels; both are required by 5.9 on `onboarding_version = 2`. |
| `schools.is_active` | `true`, `false` | School block. `false` is a block, not a deletion and not a verification result. |
| `teachers.is_deleted` | `true`, `false` | Soft deletion. No HTTP route sets it in v2.9. |
| `teachers.strike_count` | integer | Three strikes trigger the same ban service as 4.6. The counter is not trigger-synced. |

Rules:

- A teacher can be `approved` and still be suspended or soft-deleted. The requestable state is approved AND not banned AND not deleted.
- A school can be `approved` and still be blocked. Verification gates publishing and admin sourcing; block gates the school's marketplace writes. They are orthogonal.
- A school can be blocked and still read its own requirements and pipeline; profile, contact-verification and document evidence writes remain allowed.
- A ban is local: `users.account_status = 'suspended'`, `teachers.is_banned = true`, `teachers.account_status = 'suspended'`, plus revocation of every `auth_sessions` row for the user in the same transaction. There is no provider call.
- Only teachers are banned through 4.6. Schools are blocked through 7.10/7.11. Admins are owner-managed.
- `users.is_banned` does not exist. Do not write it; S-02 is closed by A13.

### 1.4 Admin identity

- Admin accounts use `users.role = 'admin'`, `users.admin_role_id` (required for every active/invited admin), `users.member_status` in `invited | active | suspended | revoked`, `users.must_change_password`, `users.access_version` and `users.revoked_at`.
- Two built-in roles are seeded and cannot be archived: **Owner** (`builtin_key = 'owner'`, permanent full access) and **Admin** (`builtin_key = 'admin'`, all 18 page permissions plus both fixed capabilities). Multiple Owners are allowed, but at least one active Owner must remain.
- Team & Access can invite a member (7-day `admin_invite` token, `member_status = 'invited'`, `account_status = 'inactive'`) or create a member directly with a temporary password (`member_status = 'active'`, forced password change on first login).
- Existing admins remain usable with incomplete profiles. New and invited admins require a full name and unique mobile number. Email is immutable after creation.
- Every admin can read its own `admin` access block through 4.2 and its own `user` row through 5.1. Own name/mobile edits are through Team & Access rules only; there is no general admin self-edit route.
- Admin is not self-selectable and is never created by 4.1.
- A caller with `team_access` can reset another member's temporary password, forcing a password change and revoking sessions. Admin access-affecting changes increment `access_version`; stale JWTs carrying an older `av` claim are rejected with `401 AUTH_INVALID`.
- A member with `must_change_password = true` is blocked from admin APIs except 4.2 and 4.14; protected calls return `403 PASSWORD_CHANGE_REQUIRED`.

### 1.5 Deletion

- Teachers use soft deletion: `teachers.is_deleted` and `deleted_at`.
- No HTTP route sets teacher deletion. It is an operator/database action.
- A soft-deleted teacher is not editable, not requestable, not pool-visible and excluded from admin lists. Admin detail remains readable with `is_deleted: true`.
- Schools are blocked with `schools.is_active`, not deleted.
- Do not hard-delete a teacher, requirement or user with commissions, invoices or messages. Foreign keys block it; there is no purge endpoint.

## 2. Authorization model

### 2.1 Four checks

Every protected operation answers four questions in order:

1. **Role:** does `users.role` have this operation? A wrong role is `403 FORBIDDEN`.
2. **Scope:** does the caller own the resource or belong to the tenant? A resource the caller may not see is `404 NOT_FOUND`, never `403`.
3. **Trust state:** is the teacher approved, the school verified or blocked, the agreement current, the requirement open, the teacher banned or deleted?
4. **Transition:** is the requested stage or money move legal for the current row?

A caller cannot pass a check by sending a different role, owner id, `school_id`, `teacher_id`, `reason_source`, status, amount or rate. Those are derived server-side unless the endpoint explicitly accepts them.

### 2.2 Guard order

The order is part of the contract:

1. Verify the JWT. Missing, malformed, wrong audience or bad signature -> `401 AUTH_INVALID`; expired -> `401 AUTH_EXPIRED`.
2. Load the local `users` row by the JWT `sub`. No row -> `403 NO_LOCAL_ACCOUNT`.
3. Check account state and email verification. Suspended -> `403 ACCOUNT_SUSPENDED`; unverified -> `403 EMAIL_NOT_VERIFIED`.
4. For admins, check `member_status`, active `admin_role_id`, `access_version` against the JWT `av` (stale/missing -> `401 AUTH_INVALID`), forced password change (allowed only on 4.2/4.14, otherwise `403 PASSWORD_CHANGE_REQUIRED`), then the role's page permission or fixed capability (`403 FORBIDDEN`).
5. Check the role. Wrong role -> `403 FORBIDDEN`.
6. Check visibility and ownership. Invisible resource -> `404 NOT_FOUND`.
7. Check business gates: school approval, school contact verification for onboarding submit, teacher approval, current agreement, requirement open/published, school block, teacher ban/deletion. For pending-only admins, non-pending teacher targets are `404 NOT_FOUND`.
8. Validate the body. Invalid -> `400 VALIDATION_ERROR` with `fields[]`.
9. Check the state transition and money rules -> `409` with the specific code.
10. Write the business row and its notification outbox rows in one transaction; call external providers outside it.

Gates run before body validation. A refused send creates no row, mints no short code and increments no counter.

### 2.3 Ownership and scope keys

| Resource | Scope resolution |
| --- | --- |
| User / session | `users.id` = JWT `sub`; return only the caller's row |
| Teacher profile | `users.id -> teachers.user_id`; a teacher never resolves another teacher for a write |
| School profile | `users.id -> schools.user_id`; a school never resolves another school |
| Requirement | `requirements.school_id` = caller's school; admin is unscoped |
| Pipeline row | `requirement_teachers.id` plus the requirement's school and the shared-stage set |
| Message thread | `messages.requirement_id` and `messages.requirement_teacher_id`; caller must be the intended audience and, on a candidate thread, a participant |
| Commission | Teacher caller: `commissions.teacher_id` = caller's teacher id. Admin: unscoped. School: no access. |
| Invoice | Teacher caller: `invoices.teacher_id` = caller's teacher id. Admin: unscoped. School: no access. |
| In-app notification | `notification_logs.to_address` = caller's `users.id` as text; caller sees only own rows |
| Notification template | Admin only; no school or teacher read route |
| Notification channel settings | Admin only; role-level configuration only, no per-user or per-template write |
| Email delivery settings | Admin only; global single-provider configuration; reads return masked credentials only and never plaintext |
| Admin notification delivery log/retry | Admin only; filtered projection never includes `to_address`, `payload`, template body or provider bodies; retry only failed/cancelled email rows |
| Master data | Any authenticated local role may read; admin writes |
| Internal job / health | `X-Internal-Token`; no local role |

### 2.4 Denial semantics

| Status | Code | When |
| --- | --- | --- |
| 400 | `AUTH_TOKEN_INVALID` | Verification, reset or invite token is malformed, used or unknown |
| 400 | `AUTH_TOKEN_EXPIRED` | Email verification, reset or invite token past `expires_at` |
| 401 | `AUTH_INVALID` | Missing, malformed, wrong-audience or bad-signature JWT; wrong email/password is `INVALID_CREDENTIALS` |
| 401 | `AUTH_EXPIRED` | JWT past `exp`; client refreshes and retries |
| 403 | `NO_LOCAL_ACCOUNT` | Valid JWT with no local `users` row |
| 403 | `FORBIDDEN` | Wrong role, missing admin page permission or fixed capability, missing/wrong `X-Internal-Token`, or Meta verification token mismatch |
| 403 | `PASSWORD_CHANGE_REQUIRED` | Admin with a temporary password calls an admin route other than 4.2/4.14 |
| 403 | `EMAIL_NOT_VERIFIED` | Password login before email verification |
| 403 | `ACCOUNT_SUSPENDED` | Banned or otherwise suspended account |
| 403 | `ADMIN_SELF_REGISTRATION` | 4.1 posted `role = "admin"` |
| 404 | `NOT_FOUND` | Missing resource or a resource the caller may not see |
| 404 | `CANDIDATE_NOT_FOUND` | Teacher-targeted message has no candidate on the requirement; school candidate is outside the shared stage set |
| 409 | Specific code | Business gate or illegal transition, for example `SCHOOL_BLOCKED`, `SCHOOL_NOT_VERIFIED`, `TEACHER_NOT_APPROVED`, `AGREEMENT_REQUIRED`, `REQUIREMENT_CLOSED` |
| 429 | `ACCOUNT_LOCKED` | Five failed logins in 15 minutes; `Retry-After` |
| 429 | `RATE_LIMITED` | Auth, OTP or general rate limit |
| 500 | `INTERNAL_ERROR` | Unhandled failure; generic body plus request id |
| 502 | Infrastructure only | Upstream infrastructure failure; no active business error code |

- There is no `422`. Validation is `400 VALIDATION_ERROR`.
- Do not return `403` for another tenant's resource. It confirms the id exists. Return `404`.
- The only intended `403` for resource-like access is a wrong role, a missing local account or a missing internal token. Cross-tenant and out-of-stage resources are `404`.
- Error bodies never contain SQL, stack traces, file paths, constraint names, provider bodies or another user's PII.

### 2.5 Projections and field-level control

- Use separate projections for teacher, school and admin. Do not return an ORM row and hide fields in the client.
- Allowlists, not blocklists: a field is not exposed until `docs/API.md` 14 names it.
- Teacher-facing: own user/session, own teacher summary, own current documents with short-lived preview, own requests, own messages, own commissions, own invoices and own in-app notifications.
- School-facing: own school summary, own requirements, shared-stage pipeline cards, candidate placement profile (name, photo, subjects, classes, districts, experience, salary expectation, verification status), interview details, candidate thread, own messages and own notifications.
- Admin-facing: all teacher, school, requirement, pipeline, message, commission, invoice and template data, teacher and school document metadata with short-lived preview, school verification history, aggregate onboarding funnel, own in-app notifications, role-level notification channel settings, and the 10.10 delivery-log projection with 10.11 email retry. Admin requirement views exclude drafts. The delivery log never exposes `to_address` or `payload`.
- Never expose password hashes, OTP values, access/refresh tokens, auth token hashes, database credentials, private storage keys to schools, agreement IP/user-agent to schools, notification `to_address`/`payload` PII, stack traces, SQL or provider bodies.
- A teacher sees their own `strike_count` and `is_banned`, never the internal strike reasons or the identity of a reporting school. A no-show warning says what happened and the running count.
- A school sees a candidate only from `sent_to_school` onward and only on its own requirement. It never sees teacher documents, verification history, strikes, agreement terms, contact details, commission, invoices or another school's data.
- The school name is revealed to a teacher only at `joined`, through `teacher_joined_reveal` and the teacher request projection. `teacher_joined` is admin-facing and must not carry the school name.
- No API projection exposes teacher phone/email to a school or school contact details to a teacher. Messaging stays in-platform. A contact reveal needs a contract change.
- `onboarding_events.properties` is allowlisted and PII-free; the funnel returns aggregates only.

### 2.6 Write allowlists

Do not accept these from a caller unless the named endpoint explicitly owns them:

- `role` outside 4.1's `teacher`/`school` allowlist; `admin` is never accepted from register.
- `users.id`, `teacher_id`, `school_id`, `requirement_id` ownership fields for profile writes; resolve them from the token.
- `approval_status`, `approved_by`, `approved_at`, `rejection_reason`, `account_status`, `is_banned`, `banned_at`, `strike_count`, `is_deleted`, `deleted_at`, `teacher_code`, `user_id` through 7.6. Those have dedicated routes or no route.
- `reason_source`; derive it from the authenticated role.
- `short_code`, `expires_at`, `responded_at`; generated by the service.
- `commission_rate`, `commission_amount`, `min_commission`, `payer_role`, `agreement_acceptance_id`; copied or computed by 8.21.
- `invoice_number`, invoice `amount`, invoice `teacher_id`; generated or copied by 9.8.
- `seen_at`; set by 8.11.
- `reviewed_at`; set by 10.4 when approving a template.
- `verified_at`; set by 9.14, while `verified_by` is accepted and must resolve to an admin.
- `approval_status` for a school: 7.9 is the only writer of `approved` or `rejected`.
- `status` for a pipeline row: 8.22 is the only arbitrary-status route and it writes no money.
- `pending_mobile`, `pending_mobile_requested_at`, `is_current`, `original_filename`, `mime_type`, `size_bytes` and `checksum_sha256`; set by the document and change-mobile services, never accepted from a general profile patch.
- `onboarding_events.user_id`, `role`, `created_at` and server-emitted event names; the client may only record an allowlisted event through 5.27.
- Presigned preview URLs are minted server-side and never accepted from the client.

### 2.7 Route classes

| Class | Count | Auth |
| --- | --- | --- |
| Public | 14 | No bearer: 1, 88, 89, 92, 94, 95, 96, 97, 98, 99, 100, 102, 103, 115 |
| Bearer-token operations | 103 | 2-87, 101, 104-114 and 116-120 require a local row and role; 3/4 are authenticated |
| Internal-token | 3 | 90, 91, 93; no JWT role |
| Total | 120 | |

### 2.8 Dynamic admin roles and capabilities (v1.14)

Admin access is no longer a single flat role. Every admin row has one assigned `admin_roles` row. Effective access is returned by 4.2 as `admin`:

- `permissions`: the sorted allowlist of 18 page permissions selected for the role. The Owner role always resolves to all 18. Custom roles persist their selected rows in `admin_role_permissions`; at least one permission is required to save a custom role.
- `capabilities`: fixed non-selectable capabilities granted only to the Owner and built-in Admin roles: `team_access` and `audit_log`. Custom roles never receive either capability.
- `role_key`: `owner`, `admin` or `null` for a custom role. One role per admin. Archived roles cannot be assigned and invalidate access for any member still attached to them.

Selectable page permissions and the APIs they gate for an admin caller:

| Permission | Primary screen/area | Server-side gate |
| --- | --- | --- |
| `dashboard` | `/admin` dashboard | Screen visibility; tiles/links for other pages only render when those permissions exist |
| `teachers_pending` | Pending teachers review | 7.1-7.4, 7.12, 7.13 and admin teacher list/detail are accessible with `teachers` OR `teachers_pending`; `teachers_pending` alone applies strict pending-only scope |
| `teachers` | All teachers | With or without `teachers_pending`, grants full teacher list/detail and 4.6 ban, 7.5 strike, 7.6 correction across all statuses |
| `onboarding_funnel` | Onboarding funnel | 7.14 |
| `schools` | Schools list/detail and verification | 7.7-7.11 and school document preview |
| `requirements` | Requirements | Admin requirement create/update/status reads/writes; also allows 8.2 admin request list/detail with `pipeline` |
| `pipeline` | Requests/pipeline | 8.1, 8.12, 8.22 and admin request list/detail with `requirements` |
| `commissions` | Commissions | Screen and matching admin finance reads |
| `invoices` | Invoices | Screen and matching admin finance reads |
| `master_data` | Master data | 5.15-5.20 admin master writes/reads |
| `terms` | Terms | 5.23 publish |
| `templates` | Templates | 10.2-10.4 |
| `channel_settings` | Channel settings | 10.8-10.9 |
| `delivery_failures` | Delivery failures | 10.10-10.11 |
| `email_delivery` | Email delivery | 10.12-10.13 |
| `admin_notifications` | Admin notifications (own history) | 10.1, 10.1a and 10.1b when called by an admin |
| `admin_messages` | Admin messages inbox | 8.8, 8.9, 8.11 when called by an admin, plus inbox endpoints 156-157 |
| `whatsapp_marketing` | WhatsApp Marketing | All `/v1/admin/whatsapp*` module routes |

Rules:

- A missing page permission returns `403 FORBIDDEN` with the standard message; it does not hide only the UI. Screen visibility and server checks use the same catalog in `@rbm/contracts`.
- Teacher and school access is unchanged. For mixed routes (`requirements`, `school-documents`, `messages` PATCH seen, `/v1/notifications`, admin requests) the admin branch checks the matching page permission while teacher/school callers retain their original ownership gates.
- **Pending-only scope:** a caller with `teachers_pending` but without `teachers` can list only pending teachers and cannot inspect, approve, reject, preview or bulk-act on non-pending teachers. Hidden non-pending targets return `404 NOT_FOUND` (including bulk item failures) so existence is not leaked. `teachers` alone grants full access; having both permissions also grants full access.
- **Fixed capabilities are not selectable.** `team_access` gates 4.5 and all 7.15 team/role operations. `audit_log` gates 7.16 audit endpoints. Only Owner can edit the built-in Admin role's page permissions; nobody can edit the Owner role or rename/archive built-in roles.
- **Owner protection:** multiple Owners are allowed. Owner cannot suspend, revoke, reset-role or demote themselves; another Owner must act. No action may remove or deactivate the last active Owner (`409 LAST_OWNER_REQUIRED`). Admin cannot manage Owners or assign the Owner role (`403 FORBIDDEN`).
- **Token/session version:** admin JWT access tokens carry `av = users.access_version`. Any access-affecting change increments `access_version`; a token with a stale or missing `av` is `401 AUTH_INVALID` and the client must sign in or refresh to obtain a fresh session. Password change, password reset, role assignment, suspend/reactivate/revoke and invite acceptance are access-affecting changes.
- **Forced first password change:** direct creation, revoke/reactivate with a new temporary password and password reset set `must_change_password = true`. Until 4.14 succeeds, admin APIs other than 4.2 and 4.14 return `403 PASSWORD_CHANGE_REQUIRED`.

### 2.9 Role and team lifecycle (v1.14)

| Operation | Rules |
| --- | --- |
| Role read/create/update | `GET /v1/admin/roles` returns roles plus the shared page/fixed-capability catalog. Create requires a unique case-insensitive name (2-80 chars), optional description (<=500 chars) and at least one unique page permission. Built-in roles cannot be renamed or archived; Owner permissions are immutable; built-in Admin permissions/description are editable only by Owner. Custom role permission changes apply immediately and bump `access_version` for members of that role. |
| Role archive/restore | Archive is allowed only when no admin user is assigned to the role (`409 ROLE_IN_USE`). Archived roles remain readable in the role list for restore; restore clears `is_archived`. |
| Invite member | 4.5 or 7.15 `mode: "invite"` requires unique email, unique mobile, full name and active role. It creates `member_status = "invited"`, inactive account, 7-day single-use `admin_invite` token and audit entry. Invite requires the target role to be assignable by the caller. Resend rotates the token/expiry; cancel deletes the unaccepted user and pending logs to free email/mobile. |
| Direct create | 7.15 `mode: "direct"` additionally requires a temporary password (>=8 chars, not a common password), creates an active member with `must_change_password = true` and does not send email. The response returns the temporary password once. |
| Update | 7.15 PATCH edits full name, unique mobile or role. Email is immutable. Changing role enforces Owner assignment rules, blocks Admin assigning Owner and bumps `access_version` when role changes. |
| Suspend / reactivate | Suspend sets `member_status = "suspended"` and `account_status = "suspended"` and invalidates sessions; login and protected calls return `403 ACCOUNT_SUSPENDED`. Reactivate restores `active` status and increments `access_version` so old tokens stay stale. |
| Revoke / reactivate | Revoke requires an assignable active role and a new temporary password, sets `member_status = "revoked"`, `revoked_at`, `must_change_password = true` and invalidates sessions. A revoked member can sign in with that temporary password only after reactivation and must change it immediately. |
| Reset password | Requires a new temporary password, forces change on next sign-in and invalidates existing sessions. |
| Self/last-owner guards | Self suspend/revoke/reset/role-demotion returns `409 SELF_ACTION_NOT_ALLOWED`. Removing/suspending/revoking the last active Owner returns `409 LAST_OWNER_REQUIRED`. |

Error codes added for admin RBAC: `PASSWORD_CHANGE_REQUIRED` (403), `ROLE_NAME_EXISTS` (409), `ROLE_IN_USE` (409), `ROLE_ARCHIVED` (409), `LAST_OWNER_REQUIRED` (409), `SELF_ACTION_NOT_ALLOWED` (409) and `INVALID_MEMBER_TRANSITION` (409).

### 2.10 Audit log, retention and admin message inbox (v1.14)

- Admin writes and changes are recorded in `admin_audit_logs` with actor snapshots (`actor_user_id`, `actor_email`, `actor_name`), `action`, `category`, `entity_type`, `entity_id`, `summary`, redacted `before_data`/`after_data`, `ip_address`, `user_agent`, `request_id` and `created_at`. Sensitive keys (password/token/secret/authorization/cookie/hash/credential) are redacted; boolean flags such as `password_change_required` are preserved. Failed admin sign-ins, admin sign-out, self password changes, invite acceptance, sensitive reads (delivery log, email settings, teacher/school document previews, admin thread view) are audited. Read-only own notification state is not audited.
- Generic mutation fallback covers admin mutations outside `/v1/admin`; auth, notification read-state and audit-log routes are excluded to avoid noise or recursion.
- `audit_log` capability grants read-only `GET /v1/admin/audit-logs` and `GET /v1/admin/audit-logs/{id}`. Filters: `q`, `category`, `action`, `actor_user_id`, `entity_type`, `entity_id`, `date_from`, `date_to`, pagination. Audit rows are append-only from the API; there is no update/delete route.
- Audit rows are retained for 2 years and purged by the daily internal job; the job response includes `audit_logs_purged`.
- `admin_messages` grants the standalone admin inbox. `GET /v1/admin/messages/threads` lists existing requirement-level or candidate-level threads only (never empty threads), with requirement, school, teacher candidate, last message preview/time, last target role and shared admin `unread_count`. It supports `q`, `kind`, `unread`, `requirement_id`, `teacher_id` and pagination. `POST /v1/admin/messages/threads/seen` marks all admin-target messages in that thread seen; `POST /v1/admin/messages/threads` is not a route. Manual thread mark-seen only; opening a thread does not auto-mark it seen. Unread admin state is shared across admins through existing `messages.seen_at` for `to_role = "admin"`.

## 3. Capability matrix

`own` means the caller's own record or tenant. `shared` means only the stages an admin has shared with the school. `-` means no access.

| Capability | Teacher | School | Admin |
| --- | --- | --- | --- |
| Register account | own | own | - |
| Sign in / refresh / sign out | own | own | own |
| Verify email / reset password | own | own | own |
| Read own session/profile | own | own | own |
| Edit own profile | own | own | - |
| Submit school onboarding | - | own | - |
| Verify school contact phone/email | - | own | - |
| Upload/list/preview/remove own school documents | - | own current | preview any |
| Change own mobile with re-verification | own | - | - |
| List/preview own current documents | own | - | - |
| Record allowlisted onboarding events | own | - | - |
| Read master data | yes | yes | yes |
| Write master data | - | - | yes |
| Read commission terms | own | - | no GET route; 5.23 returns the published state |
| Accept commission terms | own | - | - |
| Publish commission terms | - | - | yes |
| Search teacher pool | - | - | yes |
| Read full teacher profile/documents/history | - | - | yes |
| Preview teacher documents | - | - | yes |
| Approve/reject teacher | - | - | yes |
| Bulk approve/reject teachers | - | - | yes |
| Read onboarding funnel | - | - | aggregate only |
| Strike teacher | - | - | yes |
| Ban/unban teacher | - | - | yes |
| Verify/reject/block/unblock school | - | - | yes |
| Create requirement draft | - | own | - |
| Publish requirement | - | own, approved only | - |
| Read requirement | embedded request only | own, including drafts | all, published only |
| Update requirement | - | own draft/open, open requires approval | all, open/on-hold; never draft |
| Close/hold/reopen/draft requirement | - | own; `open` requires approval | all, non-draft |
| Send request to teacher | - | - | yes |
| Read all requests | - | - | yes |
| Read own request | own | - | - |
| Respond YES/NO | own | - | - |
| Accept/decline interview | own | - | - |
| Send candidate to school | - | - | yes |
| Read school mini pipeline | - | own, shared stages | all |
| Select/reject/schedule/complete/no-show/final-select/join | - | own, shared stages | via resync only for status |
| Manually resync pipeline status | - | - | yes |
| Send message | - | own requirement | all |
| Read message thread | own | own requirement, shared stages | all |
| Mark message seen | own audience | own audience | own audience |
| Read commission | own | - | all |
| Record first salary | - | - | yes |
| Set retention flag | - | - | yes (or internal 11.1) |
| Confirm commission | - | - | yes |
| Create/cancel/paid invoice | - | - | yes |
| Mark commission paid directly | - | - | never; only via 9.14 |
| Mark teacher left | - | - | yes |
| Cancel commission | - | - | yes |
| Read own invoices | own | - | all |
| Read in-app notifications | own | own | own |
| Manage notification templates | - | - | yes |
| Read/update notification channel settings | - | - | yes |
| Read/update email delivery settings | - | - | masked credential reads; write-only secrets |
| Read admin notification delivery log | - | - | redacted projection only |
| Retry notification delivery | - | - | failed/cancelled email only |
| Invite admin | - | - | yes |
| Run internal jobs/read readiness | - | - | internal token |

## 4. Route access matrix

`any local` means any authenticated user with a local `users` row. `school/admin` means both roles may call it, with different scope. `(own)` is enforced by ownership, not by the role alone.

### 4.1 Auth and account actions

| # | Method and path | Role | Scope and notes |
| --- | --- | --- | --- |
| 1 | `POST /v1/auth/register` | public | Creates teacher/school account, profile and email-verification token; `admin` is `403 ADMIN_SELF_REGISTRATION`; duplicate email/mobile is `409 ALREADY_EXISTS` |
| 2 | `GET /v1/auth/session` | any local | Own session; no body; no writes |
| 3 | `POST /v1/auth/verify-mobile` | any local | Own mobile; OTP possession; sets `whatsapp_verified`; not login |
| 4 | `POST /v1/auth/resend-otp` | any local | Own mobile; WhatsApp only; rate limits; no email OTP |
| 5 | `POST /v1/admin/invites` | admin | Creates inactive admin; only HTTP writer of `role = 'admin'` |
| 6 | `POST /v1/admin/users/{id}/ban` | admin | Teacher `users.id` only; local ban + session revocation; no school/admin ban |
| 94 | `POST /v1/auth/login` | public | Email/password; sets refresh cookie; returns access JWT |
| 95 | `POST /v1/auth/refresh` | public, cookie | Rotates refresh family; reuse revokes the family |
| 96 | `POST /v1/auth/logout` | public, cookie | Revokes the presented session; `204` |
| 97 | `POST /v1/auth/verify-email` | public | Single-use email token; activates account and signs in with a refresh cookie |
| 98 | `POST /v1/auth/resend-verification` | public | Always `{ sent: true }`; rate limited; no enumeration |
| 99 | `POST /v1/auth/forgot-password` | public | Always `{ sent: true }`; rate limited; no enumeration |
| 100 | `POST /v1/auth/reset-password` | public | Single-use reset token; revokes all sessions |
| 101 | `POST /v1/auth/change-password` | any local | Own account; current password; revokes other sessions |
| 102 | `POST /v1/auth/invite/accept` | public | Single-use admin invite token; sets password and activates |
| 104 | `POST /v1/auth/change-mobile` | teacher | Own mobile; pending number and OTP verification; 60-second cooldown; approval-state session revocation rule |

### 4.2 Profile, master data and terms

| # | Method and path | Role | Scope and notes |
| --- | --- | --- | --- |
| 7 | `GET /v1/me` | any local | Own user plus own teacher or school summary; admin returns `{ user }` only |
| 8 | `PUT /v1/me/teacher/base` | teacher | Own teacher; cannot change approval/account state |
| 9 | `PUT /v1/me/teacher/domain` | teacher | Own teacher; subjects/classes/qualifications |
| 10 | `PUT /v1/me/teacher/locations` | teacher | Own teacher; 1-10 districts; required home address and home PIN (active PIN) |
| 11 | `POST /v1/me/teacher/documents/upload-url` | teacher | Own documents; presigned private upload |
| 12 | `POST /v1/me/teacher/documents` | teacher | Own document record; key must have been issued to this teacher |
| 13 | `POST /v1/me/teacher/complete` | teacher | Own teacher; current agreement required; moves to `pending` |
| 14 | `PUT /v1/me/school/profile` | school | Own school; critical edits on `onboarding_version = 2` reopen review and reset contact verification |
| 15 | `POST /v1/me/school/complete` | school | Own school; requires verified contacts on `onboarding_version = 2`; moves school to `pending`; account is already active from email verification |
| 16 | `GET /v1/master/states` | any local | Read |
| 17 | `GET /v1/master/districts` | any local | Read |
| 18 | `GET /v1/master/subjects` | any local | Read |
| 19 | `GET /v1/master/classes` | any local | Read |
| 20 | `GET /v1/master/qualifications` | any local | Read |
| 21 | `POST /v1/admin/master/{type}` | admin | Create reference data |
| 22 | `PUT /v1/admin/master/{type}/{id}` | admin | Update or deactivate reference data |
| 23 | `DELETE /v1/admin/master/{type}/{id}` | reserved | Not mounted; master rows are deactivated through 22 |
| 24 | `GET /v1/admin/master/class-subjects` | admin | Read mapping |
| 25 | `POST /v1/admin/master/class-subjects` | admin | Create mapping |
| 26 | `DELETE /v1/admin/master/class-subjects/{class_id}/{subject_id}` | admin | Delete mapping |
| 121 | `GET /v1/master/boards` | any local | Read active boards |
| 122 | `GET /v1/master/school-types` | any local | Read active school types |
| 123 | `GET /v1/admin/master` | admin | Read all master data, including inactive rows |
| 124 | `GET /v1/admin/master/{type}` | admin | Filtered, paginated reference list with facets |
| 125 | `GET /v1/admin/master/class-subjects/grouped` | admin | Grouped, paginated class-subject mappings |
| 135 | `GET /v1/master/hiring-types` | any local | Read active hiring types for requirement selection |
| 136 | `GET /v1/master/experience-levels` | any local | Read active experience levels for requirement selection |
| 27 | `GET /v1/me/teacher/agreement/current` | teacher | Own current terms and applicable rate |
| 28 | `POST /v1/me/teacher/agreement/accept` | teacher | Own acceptance; posted rate must match the published applicable rate |
| 29 | `POST /v1/admin/agreement/terms` | admin | Publish version; never rewrites prior acceptances |
| 103 | `GET /v1/legal/current` | public | Current terms/privacy versions, URLs and effective dates; no PII |
| 105 | `GET /v1/me/teacher/documents` | teacher | Own current documents only; no storage key or public URL |
| 106 | `POST /v1/me/teacher/documents/{id}/preview-url` | teacher | Own current document; short-lived presigned GET |
| 109 | `POST /v1/me/onboarding/events` | teacher | Own allowlisted PII-free event; server sets user, role and time |
| 111 | `GET /v1/master/class-subjects` | any authenticated | Read-only valid class-subject pairs; ids only |
| 112 | `POST /v1/me/school/contact/phone/request-otp` | school | Own saved contact phone; WhatsApp OTP; rate limited |
| 113 | `POST /v1/me/school/contact/phone/verify-otp` | school | Own saved contact phone; OTP possession |
| 114 | `POST /v1/me/school/contact/email/request-verification` | school | Own saved contact email; single-use 24-hour token; rate limited |
| 115 | `POST /v1/me/school/contact/email/verify` | public | Single-use contact-email token; no session or PII |
| 116 | `POST /v1/me/school/documents/upload-url` | school | Own school; private presigned upload; allowlisted type/MIME/size |
| 117 | `POST /v1/me/school/documents` | school | Own school; key must have been issued to this school |
| 118 | `GET /v1/me/school/documents` | school | Own current documents only; no storage key |
| 119 | `GET /v1/school-documents/{id}/preview-url` | school/admin | School own current; admin any; short-lived preview |
| 120 | `DELETE /v1/me/school/documents/{id}` | school | Own current document; marks history, does not delete the object |

### 4.3 Requirements

| # | Method and path | Role | Scope and notes |
| --- | --- | --- | --- |
| 30 | `POST /v1/requirements` | school | Own school; blocked school refused; defaults to `draft`; `open` requires approval; requires active hiring-type and experience-level selections |
| 31 | `GET /v1/requirements` | school/admin | School own including drafts; admin published only; teacher forbidden |
| 32 | `GET /v1/requirements/{id}` | school/admin | School own including draft; admin published only; draft or cross-school `404` |
| 33 | `PUT /v1/requirements/{id}` | school/admin | School own `draft` or approved `open`; admin `open`/`on_hold`; draft invisible to admin; closed `409 REQUIREMENT_CLOSED`; blocked school refused; unchanged inactive option may be kept |
| 34 | `PATCH /v1/requirements/{id}/status` | school/admin | School own; admin non-draft; blocked school refused; `open` requires approval; admin cannot set `draft` |

### 4.4 Admin trust and sourcing

| # | Method and path | Role | Scope and notes |
| --- | --- | --- | --- |
| 35 | `GET /v1/admin/teachers` | admin | Pool/search; soft-deleted excluded; server-side experience-band and state-scoped multi-district filters |
| 36 | `GET /v1/admin/teachers/{id}` | admin | Full teacher detail, documents, strikes, verification history |
| 37 | `POST /v1/admin/teachers/{id}/approve` | admin | Pending teacher only; idempotent if already approved |
| 38 | `POST /v1/admin/teachers/{id}/reject` | admin | Pending teacher only; reason required |
| 39 | `POST /v1/admin/teachers/{id}/strike` | admin | Reason and type; three strikes trigger the shared ban service |
| 40 | `PATCH /v1/admin/teachers/{id}` | admin | Manual profile correction only; approval/account/ban/strike/deletion fields are not writable |
| 41 | `GET /v1/admin/schools` | admin | All schools; filters include approval and block state |
| 42 | `GET /v1/admin/schools/{id}` | admin | School detail and backlog |
| 43 | `POST /v1/admin/schools/{id}/verify` | admin | Only writer of school `approved`/`rejected`; reason required on reject |
| 44 | `POST /v1/admin/schools/{id}/block` | admin | Sets `is_active = false`; does not change approval |
| 45 | `POST /v1/admin/schools/{id}/unblock` | admin | Sets `is_active = true`; does not approve |
| 46 | `POST /v1/admin/requests` | admin | Send request; school approved, teacher approved/not deleted/current agreement, requirement open, no existing row for the pair in any status |
| 47 | `GET /v1/admin/requests` | admin | All requests/pipeline cards |
| 107 | `POST /v1/admin/teachers/bulk` | admin | Bulk approve/reject; pending-only reject with one shared reason; per-item results |
| 108 | `POST /v1/admin/teachers/{id}/documents/{document_id}/preview-url` | admin | Teacher document preview; short-lived presigned GET; no download |
| 110 | `GET /v1/admin/onboarding/funnel` | admin | Aggregate step counts and conversion; no PII |

### 4.5 Teacher requests and threads

| # | Method and path | Role | Scope and notes |
| --- | --- | --- | --- |
| 48 | `GET /v1/teacher/requests` | teacher | Own requests only; no school name before `joined` |
| 49 | `GET /v1/teacher/requests/{id}` | teacher | Own only; another teacher's row is `404` |
| 50 | `POST /v1/teacher/requests/{id}/respond` | teacher | Own; only `sent`; YES/NO; NO is not a strike |
| 51 | `POST /v1/teacher/requests/{id}/interview-response` | teacher | Own; only `interview_scheduled`; accept/decline |
| 52 | `GET /v1/teacher/requests/{id}/messages` | teacher | Own candidate thread only |

### 4.6 Messaging

| # | Method and path | Role | Scope and notes |
| --- | --- | --- | --- |
| 53 | `POST /v1/admin/messages` | admin | To teacher or school; teacher target requires a candidate on the requirement |
| 54 | `GET /v1/admin/messages` | admin | Read any requirement thread |
| 55 | `POST /v1/school/requirements/{id}/messages` | school | Own requirement; candidate must be shared if supplied; to teacher/admin only; blocked refused |
| 56 | `PATCH /v1/messages/{id}/seen` | teacher/school/admin | Intended audience and, on a candidate thread, participant; school block applies to a school caller; teacher unrelated to a school block |
| 128 | `GET /v1/school/requirements/{id}/messages` | school | Own requirement-level notes only (to school or school-authored); candidate threads stay on 8.13/8.14; blocked read allowed; onboarding gate |

### 4.7 School pipeline and admin correction

| # | Method and path | Role | Scope and notes |
| --- | --- | --- | --- |
| 57 | `POST /v1/admin/pipeline/{id}/send_to_school` | admin | School approved and teacher approved; `interested -> sent_to_school`; first school visibility |
| 58 | `GET /v1/school/requirements/{requirement_id}/pipeline` | school | Own requirement; shared stages only; blocked school may read |
| 59 | `GET /v1/school/pipeline/{id}` | school | Own requirement and shared stage; both failures `404`; blocked school may read |
| 60 | `POST /v1/school/pipeline/{id}/select` | school | `sent_to_school -> selected`; blocked refused |
| 61 | `POST /v1/school/pipeline/{id}/reject` | school | Shared stage -> `rejected`; reason required; source derived; blocked refused |
| 62 | `POST /v1/school/pipeline/{id}/schedule-interview` | school | `selected -> interview_scheduled`; blocked refused |
| 63 | `POST /v1/school/pipeline/{id}/interview-complete` | school | `interview_scheduled -> interview_completed` or `rejected`; blocked refused |
| 64 | `POST /v1/school/pipeline/{id}/interview-no-show` | school | `interview_scheduled`; system `no_show` strike; blocked refused |
| 65 | `POST /v1/school/pipeline/{id}/final-select` | school | `interview_completed -> final_selected`; blocked refused |
| 66 | `POST /v1/school/pipeline/{id}/mark-joined` | school | `final_selected -> joined`; creates the pending commission server-side; blocked refused; response has no financial fields |
| 67 | `POST /v1/admin/pipeline/{id}/resync-status` | admin | Any of the 11 statuses; no commission creation/cancellation; no reason/source rewrite |

### 4.8 Commissions and invoices

| # | Method and path | Role | Scope and notes |
| --- | --- | --- | --- |
| 68 | `GET /v1/admin/commissions` | admin | All commissions |
| 69 | `GET /v1/admin/commissions/{id}` | admin | Commission plus invoices, teacher, school and acceptance |
| 70 | `POST /v1/admin/commissions/{id}/first-salary` | admin | Records first salary; does not confirm |
| 71 | `POST /v1/admin/commissions/{id}/retention-complete` | admin/internal | Sets retention; internal scheduler uses the same service |
| 72 | `POST /v1/admin/commissions/{id}/confirm` | admin | Requires both eligibility inputs and current agreement |
| 73 | `GET /v1/teacher/commissions` | teacher | Own only |
| 74 | `GET /v1/teacher/commissions/{id}` | teacher | Own only; another teacher's row is `404` |
| 75 | `POST /v1/admin/commissions/{id}/invoice` | admin | Requires confirmed; system number/amount |
| 76 | `GET /v1/admin/invoices` | admin | All invoices |
| 77 | `GET /v1/admin/invoices/{id}` | admin | Invoice, commission and teacher |
| 78 | `GET /v1/teacher/invoices` | teacher | Own only |
| 79 | `GET /v1/teacher/invoices/{id}` | teacher | Own only; another teacher's row is `404` |
| 80 | `POST /v1/admin/invoices/{id}/cancel` | admin | Issued only; returns commission to confirmed |
| 81 | `POST /v1/admin/invoices/{id}/mark-paid` | admin | Verifier must resolve to an admin; paid invoice and commission move together |
| 82 | `POST /v1/admin/commissions/{id}/mark-teacher-left` | admin | Departure; may report `strike_required`; never auto-strikes |
| 83 | `POST /v1/admin/commissions/{id}/cancel` | admin | Before paid only; invoice ordering rule applies |

### 4.9 Notifications, public and internal

| # | Method and path | Role | Scope and notes |
| --- | --- | --- | --- |
| 84 | `GET /v1/notifications` | any local | Own eligible in-app history only; rendered content, safe deep link, `read_at`, `unread_count`; no raw payload/OTP |
| 137 | `PATCH /v1/notifications/{id}/read` | any local | Own eligible history row only; idempotent read-state write; non-owned/ineligible returns `404` |
| 138 | `POST /v1/notifications/read-all` | any local | Mark all own eligible unread history rows read; idempotent |
| 85 | `GET /v1/admin/notification-templates` | admin | Read registry |
| 86 | `POST /v1/admin/notification-templates` | admin | Create template |
| 87 | `PUT /v1/admin/notification-templates/{id}` | admin | Update template or Meta approval; no delete route |
| 88 | `GET /whatsapp/webhook` | public | Meta verify token; raw challenge |
| 89 | `POST /whatsapp/webhook` | public | Meta HMAC signature; inbound YES/NO and delivery events |
| 90 | `POST /v1/internal/jobs/daily` | internal | `X-Internal-Token`; expiry, retention, reminders |
| 91 | `POST /v1/internal/jobs/hourly` | internal | `X-Internal-Token`; OTP cleanup |
| 92 | `GET /healthz` | public | Liveness only; no PII |
| 93 | `GET /v1/internal/health` | internal | `X-Internal-Token`; readiness and job health |
| 129 | `GET /v1/admin/notification-settings` | admin | Role-level channel settings; no pagination |
| 130 | `PUT /v1/admin/notification-settings/{role}` | admin | Update one role's `email`/`in_app`/`whatsapp` settings |
| 131 | `GET /v1/admin/notifications` | admin | Filtered delivery log; never `to_address`/`payload` |
| 132 | `POST /v1/admin/notifications/{id}/retry` | admin | Same-row email retry only; `409 NOTIFICATION_NOT_RETRYABLE` otherwise |
| 133 | `GET /v1/admin/email-delivery-settings` | admin | Global Resend/SES settings with masked credentials only |
| 134 | `PUT /v1/admin/email-delivery-settings` | admin | Update global provider, sender or write-only credentials |

## 5. Teacher permissions

### 5.1 Allowed

- Create own local account through 4.1 with role `teacher`; read own session/profile; read master data.
- Edit own teacher base, domain and locations; mint and record own private documents; list and preview own current documents.
- Change own mobile through 4.17 with OTP verification; after approval, other sessions revoke.
- Record allowlisted PII-free onboarding events for own journey.
- Read current commission terms and accept the current version/rate.
- Complete the profile, which submits to `pending`.
- Read own requests and own request detail. Before `joined`, the school is `null`; at `joined`, only the school name is revealed.
- Respond YES/NO to a live request; accept or decline an interview.
- Read own candidate thread and mark a message seen where the teacher is the intended audience.
- Read own commissions, own invoices and own in-app notifications.
- See own `strike_count` and `is_banned`, plus warning notifications and the ban effect.

### 5.2 Denied

- The teacher pool, teacher search, another teacher's data or another candidate's thread.
- Another teacher's documents or preview URLs; the teacher document list is own-only and current-only.
- The onboarding funnel or any aggregate analytics; the client may record its own event but not read others.
- Setting `pending_mobile` or `is_current` directly; only the dedicated service writes them.
- School identity or contact details before `joined`; school contact details at any stage; the API exposes no school contact field.
- Admin logic, internal strike reasons, the identity of a reporting school, admin-only notes.
- Another teacher's commission, invoice or payment status.
- Creating or editing a requirement; sending a request; sending a candidate to a school; approving/rejecting a teacher; banning; changing a role; writing master data or templates.
- Setting approval/account state, `is_deleted`, `strike_count` or commission/invoice amounts.
- Sending a free-text message. The teacher can respond and mark seen; the admin is the messaging bridge.

### 5.3 Teacher-specific state rules

- A teacher is requestable only when `approval_status = 'approved'`, not banned and not deleted, with a current agreement. Joining the pool is not automatic.
- 5.7 submits to `pending`; only 7.3/7.4 decide. A rejected teacher may correct the profile and resubmit. The rejection reason is teacher-visible; admin notes are not.
- A teacher may change mobile until approval; after approval the change needs re-verification and revokes other session families.
- The teacher document list and preview are own-only; preview URLs are short-lived and never shared.
- A decline is never a strike. Expiry is never a strike. A no-show is an automatic system strike; the teacher is not told which school reported it.
- The teacher is the payer. The school is the employer, not the payer. The teacher sees only their own money records.

## 6. School permissions

### 6.1 Allowed

- Create own local account through 4.1 with role `school`; read own session/profile; read master data.
- Edit and complete own school profile. Completion sets `approval_status = 'pending'` and `users.account_status = 'active'`.
- Create requirements immediately after profile completion. School verification does not gate account use or requirement creation.
- Read own requirements; update own `open` requirement; close, hold or reopen own requirement.
- Read own mini pipeline and candidate cards from `sent_to_school` onward.
- Select, reject, schedule interviews, record interview results/no-shows, final-select and mark joined, but only on own requirements and shared-stage candidates.
- Send notes to the teacher or admin on own requirement threads; read own requirement threads; mark own-audience messages seen.
- Read own in-app notifications.
- At 8.21, trigger commission creation. The commission rate, minimum, amount and payer are computed server-side from the teacher's acceptance. The response is non-financial.

### 6.2 Denied

- Any global teacher pool or teacher search.
- Teacher documents, verification history, strikes, agreement terms, commission, invoices or payout history.
- Teacher phone/email or any contact details. The candidate card is a placement profile, not a contact record.
- Another school's requirements, pipeline, messages or identity.
- Teacher candidates before `sent_to_school`, or those rejected by the teacher/admin, or expired.
- Admin trust actions: approving/rejecting teachers, striking, banning, inviting admins.
- Master data, templates, commission terms, commissions or invoices.
- Setting a commission rate/amount, invoice number, payment status, `reason_source`, school approval or block state.

### 6.3 Shared-stage rule

A school sees a candidate only when all are true:

1. The requirement belongs to the school.
2. The pipeline row is in `sent_to_school`, `selected`, `interview_scheduled`, `interview_completed`, `final_selected` or `joined`.
3. A `rejected` row is visible only when `reason_source = 'school'`.

A `sourced`, `sent`, `interested`, `expired` or teacher/admin-rejected candidate is invisible. Another school's requirement, an out-of-stage candidate, and a nonexistent candidate all return the same `404`; do not use `403` or a distinct message.

### 6.4 School verification

- 5.9 writes `pending`; 7.9 is the only writer of `approved` or `rejected`.
- Verification gates admin actions 8.1 send-request and 8.12 send-to-school with `409 SCHOOL_NOT_VERIFIED`. It does not gate profile completion, requirement creation, or the school's own pipeline writes.
- Verification is orthogonal to block. Unblocking does not approve; approving does not unblock.
- A rejected/unverified school can still use its account and post requirements until an admin decides otherwise.

### 6.5 School block

Blocked means `schools.is_active = false`. The school is resolved from `users.id -> schools.user_id`; `is_active` is not read from the body.

Allowed reads:

- 5.1 own profile; 6.2/6.3 own requirements; 8.13 own mini pipeline; 8.14 own candidate card/history/thread; 10.1 own notifications.

Refused writes:

- 6.1 create requirement; 6.4 update requirement; 6.5 status change; 8.10 school note; 8.11 `PATCH /v1/messages/{id}/seen` for a school caller; 8.15-8.21 select, reject, schedule, complete, no-show, final-select, mark-joined. All return `409 SCHOOL_BLOCKED`.

Still allowed while blocked:

- 5.8 school profile update and 5.9 profile complete; these are not in the v2.9 blocked list.
- Admin actions 8.1 and 8.12 are not school writes; the block does not stop them. A blocked but approved school can be handed a request/candidate and cannot act on it. This is a known source gap.

### 6.6 School commission boundary

- The school has no commission or invoice permission, not even read.
- 8.21 creates the commission as a side effect of marking joined, but the school response carries only `commission_created` and `commission_status`; no rate, amount, payer, invoice or due date.
- The full commission is visible to admin through 9.2 and to the teacher through 9.7.
- The school cannot set the rate, minimum, amount, invoice number, payment mode, transaction reference or verifier.

### 6.7 School rejection and no-show

- A school may reject any shared-stage candidate with a reason. `reason_source` is derived as `school`, never accepted from the body.
- A school may report a no-show only at `interview_scheduled`. That creates one system `no_show` strike, rejects the candidate and may trigger the shared ban service at three strikes. The school cannot issue a strike directly.
- A school cannot reject a candidate before it is shared, and cannot reject another school's candidate.

## 7. Admin permissions

### 7.1 Allowed

- Read own user through 5.1; there is no admin profile row or admin self-edit.
- Teacher pool/search/detail; approve, reject, bulk decide, strike, manual profile correction; ban/unban teachers.
- Preview teacher documents through a short-lived URL; read aggregate onboarding funnel.
- School list/detail; verify, block, unblock. No admin school-profile edit.
- Send requests to teachers; send candidates to schools; read all requests and pipeline.
- Resync any pipeline status (8.22). This is a status correction only.
- Read all commissions/invoices; record first salary; set retention; confirm; create/cancel invoices; mark paid; mark teacher left; cancel commissions.
- Master data create/update/deactivate and class-subject mappings.
- Publish commission terms; manage notification templates and Meta approval.
- Invite admins.
- Read own in-app notifications.
- Read and update role-level notification channel settings through 10.8-10.9.
- Read masked and update global email delivery settings through 10.12-10.13; never read plaintext provider credentials.
- Read the redacted delivery log through 10.10 and retry failed/cancelled email rows through 10.11; never see `to_address` or `payload`.

### 7.2 Denied or constrained

- No admin self-profile edit. No route changes a user's role.
- No admin school-profile update. Verification and block are the only school admin writes.
- No teacher create route and no teacher delete route. Deletion is an operator/database action.
- No direct commission-to-paid move. 9.16 and 9.14 enforce the invoice path; direct paid is `409 INVALID_COMMISSION_TRANSITION`.
- No direct commission creation. 8.21 is the school action that creates it; 8.22 setting `joined` does not create a commission.
- No arbitrary invoice number, amount or teacher id. The invoice is derived from the commission.
- No payment without a verifier. `verified_by` is required and must resolve to an admin.
- No ban of a school or admin. Schools are blocked; admins are owner-managed.
- Notification management is admin-only and email-retry-only: no bulk retry, no WhatsApp or in-app retry, no per-user or per-template settings and no cross-channel fallback. Admin reads its own 10.1 history plus the 10.10 redacted log; the log never exposes `to_address` or `payload`.
- Email delivery settings are admin-only global configuration: no per-role provider, no automatic provider fallback, no test-send route and no plaintext credential retrieval.
- No template delete route. `is_active = false` stops new sends.
- No document download or per-document verification route. Preview only.
- No raw onboarding-event rows or named-teacher funnel drill-down; aggregate only.
- No audit actor for invoice cancellation, school verification, school block, requirement status, pipeline transitions or template review. Log the actor; do not claim schema coverage.

### 7.3 Admin money boundary

- Admin records first salary and retention; eligibility is still both inputs.
- Admin confirms; confirmation is the moment money is owed.
- Admin creates invoices and records verified payments. The invoice is the system of record; the commission mirrors it.
- Admin cancels an invoice to return the commission to `confirmed`; a paid invoice needs a credit note, not a status flip.
- Admin cancels a commission only before paid, with the invoice ordering rule.
- D2 GST/TDS stays open; the invoice is a billing record, not a GST-compliant tax invoice.

## 8. Data exposure matrix

`own` = own record; `shared` = school shared stages only; `summary` = placement profile without contact/docs; `none` = no access.

| Data | Teacher | School | Admin | Public/internal |
| --- | --- | --- | --- | --- |
| Own user/session | own | own | own | none |
| Other user identity/contact | none | none | yes | none |
| Teacher placement profile | own | shared summary | full | none |
| Teacher documents | own current list and preview | none | metadata and preview | none |
| Teacher verification history | own status/reason | none | full | none |
| Onboarding events/funnel | own event write only | none | aggregate funnel | none |
| Teacher strikes/reasons | own count/flag only | none | full | none |
| Teacher agreement/acceptance | own current | none | via commission detail | none |
| School profile | name only after `joined` | own | full | none |
| School contact | none | own | full | none |
| Requirement | embedded request subset | own | all | none |
| Pipeline stage/history | own request | shared stages | all | none |
| Message thread | own | own requirement threads | all | none |
| Commission | own | none | all | none |
| Invoice/payment | own | none | all | none |
| Notification template | none | none | all | none |
| Notification channel settings | none | none | all | none |
| Notification delivery log/retry projection | none | none | all (no `to_address`/`payload`) | none |
| Own in-app notification | own | own | own | none |
| Internal job/health | none | none | none | internal token |

## 9. Cross-cutting access rules

### 9.1 Teacher approval

- Approval makes the teacher requestable and pool-visible; it does not create the account or verify WhatsApp.
- 7.3/7.4 and 7.12 write the same decision and history rows; bulk reject uses one shared reason and per-item results.
- 8.1 send-request and 8.12 send-to-school require `teachers.approval_status = 'approved'`.
- A soft-deleted teacher is not requestable, not pool-visible and not editable.
- A banned teacher is not pool-visible or requestable. The API has no dedicated banned-send code; see 11.
- A rejected teacher keeps access, sees `rejection_reason`, corrects the profile and resubmits through 5.7.

### 9.2 Commission agreement

- A current acceptance is required at 5.7 complete, 8.1 send, 8.21 mark-joined and 9.5 confirm.
- The rate used is the teacher's accepted rate, never a default or a school-supplied rate.
- Publishing a new terms version never rewrites an old acceptance.
- A missing current acceptance is `409 AGREEMENT_REQUIRED`.

### 9.3 School verification and block

- Verification gates 8.1 and 8.12, not account use or 6.1.
- Block gates the school writes in 6.5, not admin sourcing and not school reads.
- Block and verification are orthogonal.

### 9.4 Requirement state

- A closed requirement refuses 6.4 updates and 8.1 new requests with `409 REQUIREMENT_CLOSED`.
- A school may reopen through 6.5; an admin may too.
- Changing subject/class/district does not rewrite existing pipeline rows.

### 9.5 Pipeline stage

- Only 8.22 may bypass the normal transition graph. It changes status only.
- A school can act only on its own requirement and only from the shared stage set.
- A teacher can respond only on their own row and only at the legal stage.
- `stage_history` is synthesised; it is not a complete audit trail.

### 9.6 Money

- The school has no commission/invoice permission. The teacher reads own records. Admin writes.
- 8.21 creates `pending`; it does not confirm, invoice or pay.
- 9.5 is the earliest confirmation. 9.8 creates an invoice. 9.14 is the only paid path.
- The 30-day retention job never auto-confirms.

### 9.7 Messaging and contact

- Admin can message teacher/school; school can message teacher/admin on own requirement; teacher can read and mark seen but cannot send free text.
- A message recipient must be an intended audience and, on a candidate thread, a participant.
- School records `to_role` never `school`.
- No API projection exposes teacher phone/email to a school or school contact details to a teacher. The school name is revealed only at `joined`.

### 9.8 Notifications and templates

- A caller reads only own eligible in-app rows through 10.1, receiving rendered `title`/`body`, a server-allowlisted relative `deep_link` or null, `read_at` and total `unread_count`; the raw payload, `to_address`, provider fields and `otp_verification` rows are never exposed.
- A caller may set `read_at` only on own eligible rows through 10.1a or 10.1b; non-owned or ineligible ids return `404`. Blocked schools retain notification read-state writes. Read state never changes delivery status or another channel's row.
- Admin manages templates and Meta approval. The worker skips unapproved WhatsApp templates and does not automatically enqueue or send another channel.
- Admin reads and updates role-level settings through 10.8-10.9. The five protected keys `otp_verification`, `auth_verify_email`, `auth_reset_password`, `auth_admin_invite` and `school_contact_verify` ignore role channel settings.
- Admin reads the delivery log through 10.10 and retries failed/cancelled email rows through 10.11. The projection never includes `to_address`, `payload`, template body or provider request/response bodies. WhatsApp/in-app rows and sent/delivered rows are read-only; no bulk retry exists.
- Admin reads masked and updates global email delivery settings through 10.12-10.13. The active provider is single (`resend` or `ses`) with no automatic fallback; credentials are write-only in the API response and encrypted in storage.
- `teacher_joined_reveal` is the only teacher-facing template allowed to contain `school_name`.
- `teacher_joined` is admin-facing and must not contain the school name.
- `teacher_approved` and `teacher_rejected` go to the teacher by email and in_app; the rejection template carries the reason.

### 9.9 Public and internal routes

- Public: 1, 88, 89, 92, 94, 95, 96, 97, 98, 99, 100, 102, 103. The webhook uses Meta token/signature; auth routes use credentials or a single-use token; 103 returns public legal metadata; no local role.
- Internal: 90, 91, 93. `X-Internal-Token` only; never a JWT or local role.
- No public/internal route returns PII, secrets, ids or environment details.

### 9.10 Onboarding analytics

- A teacher may record only their own allowlisted PII-free event through 5.27; the server sets `user_id`, `role` and `created_at`.
- Admins read aggregate funnel counts only; there is no endpoint to list raw events or join them to a named teacher.
- Never put names, mobile numbers, emails, filenames or free text in `properties`.

### 9.11 No database RLS

- The API is the only database client. Do not expose database credentials or a client-side query API for table access.
- The API uses a server-only least-privilege RDS role; it is never exposed to the browser.
- Every query must scope by the authenticated actor. There is no database-level tenant isolation in v9.
- 404 is preferred over 403 for a resource the caller may not see.

## 10. Acceptance cases

These are cases for the test suite. They are not run by this document.

| ID | Case | Expected |
| --- | --- | --- |
| AC-01 | No bearer token on a protected route | `401 AUTH_INVALID` |
| AC-02 | Expired token | `401 AUTH_EXPIRED` |
| AC-03 | Valid JWT, no local row | `403 NO_LOCAL_ACCOUNT` |
| AC-04 | 4.1 posts `role = "admin"` | `403 ADMIN_SELF_REGISTRATION` |
| AC-05 | 4.1 posts an unknown role | `400 VALIDATION_ERROR` |
| AC-06 | Teacher calls `/v1/admin/*` | `403 FORBIDDEN` |
| AC-07 | School calls `/v1/teacher/*` | `403 FORBIDDEN` |
| AC-08 | Teacher reads another teacher's request | `404 NOT_FOUND` |
| AC-09 | School reads another school's requirement | `404 NOT_FOUND` |
| AC-10 | School reads a candidate before `sent_to_school` | `404 NOT_FOUND` |
| AC-11 | School reads a teacher/admin-rejected candidate | `404 NOT_FOUND` |
| AC-12 | Blocked school attempts 6.1, 6.4, 6.5, 8.10 or 8.15-8.21 | `409 SCHOOL_BLOCKED` |
| AC-13 | Blocked school reads 6.2, 6.3, 8.13 or 8.14 | `200` |
| AC-14 | Blocked school updates/completes profile 5.8/5.9 | `200` |
| AC-15 | Unverified school is sent a request or candidate | `409 SCHOOL_NOT_VERIFIED` |
| AC-16 | Unapproved teacher is sent a request | `409 TEACHER_NOT_APPROVED` |
| AC-17 | Teacher without current agreement is sent/marked joined/confirmed | `409 AGREEMENT_REQUIRED` |
| AC-18 | Soft-deleted teacher is edited or sent | `409 TEACHER_DELETED` (where documented) |
| AC-19 | Teacher reads another teacher's commission or invoice | `404 NOT_FOUND` |
| AC-20 | School calls any commission or invoice route | `403 FORBIDDEN` |
| AC-21 | Teacher attempts any commission/invoice write | `403 FORBIDDEN` |
| AC-22 | Admin attempts direct commission-to-paid | `409 INVALID_COMMISSION_TRANSITION` |
| AC-23 | School marks joined with a client-supplied commission rate | The client value cannot influence the commission; the accepted rate is used |
| AC-24 | School marks joined | Response has no rate, amount, payer or invoice data |
| AC-25 | School pipeline card includes teacher phone/email | Must fail the exposure test; no contact field |
| AC-26 | Teacher request before `joined` includes school name | Must fail; `school` is `null` until `joined` |
| AC-27 | Message caller is not the intended audience | `404 NOT_FOUND` |
| AC-28 | School note targets `to_role = "school"` | `400 VALIDATION_ERROR` |
| AC-29 | Webhook has a bad/missing Meta signature | `403 FORBIDDEN` |
| AC-30 | Internal route has a bad/missing `X-Internal-Token` | `403 FORBIDDEN` |
| AC-31 | Any validation failure | `400 VALIDATION_ERROR`, never `422` |
| AC-32 | Unhandled database/provider failure | `500 INTERNAL_ERROR`; 502 is infrastructure-only; no internals |
| AC-33 | Admin bans a school or admin through 4.6 | `404 NOT_FOUND` (teacher target only) |
| AC-34 | Admin self-registers or an unpermitted admin changes a role | 4.1 `403 ADMIN_SELF_REGISTRATION`; role changes require `team_access` and obey Owner guards |
| AC-35 | Teacher sends a free-text message | No route exists; a teacher send endpoint must not be added without a contract change |
| AC-36 | Password login before email verification | `403 EMAIL_NOT_VERIFIED` |
| AC-37 | Suspended user calls a protected route | `403 ACCOUNT_SUSPENDED` |
| AC-38 | Five failed logins in 15 minutes | `429 ACCOUNT_LOCKED` with `Retry-After` |
| AC-39 | Rotated refresh token is presented again | Family revoked; `401 AUTH_INVALID` |
| AC-40 | Used email-verification/reset/invite token is presented again | `400 AUTH_TOKEN_INVALID` |
| AC-41 | Forgot-password/resend-verification for an unknown email | `200 { sent: true }`; no enumeration |
| AC-42 | Non-admin calls invite route 5 | `403 FORBIDDEN` |
| AC-43 | Admin invite accept sets password | Admin becomes `active`; invite token is single-use |
| AC-44 | Banned teacher has an access token issued before the ban | `403 ACCOUNT_SUSPENDED`; no session remains |
| AC-45 | Teacher lists own documents | Only current rows; no storage key or public URL |
| AC-46 | Teacher previews another teacher's document | `404 NOT_FOUND` |
| AC-47 | Admin bulk-approves an already approved teacher | Idempotent `200`; no duplicate history |
| AC-48 | Admin bulk-rejects a non-pending teacher | Per-item `ALREADY_EXISTS`; that row writes nothing |
| AC-49 | Admin reads the onboarding funnel | Aggregate counts only; no PII or teacher ids |
| AC-50 | Teacher changes mobile | New number is pending until OTP; verified contact does not change early |
| AC-51 | Client posts `user_id`/`role` to 5.27 | Server ignores it and uses the authenticated caller |
| AC-52 | Teacher or school calls 10.8-10.13 | `403 FORBIDDEN` |
| AC-53 | Admin fetches 10.10 | `200`; no `to_address`, `payload`, template body or provider body fields |
| AC-54 | Admin retries a sent/delivered/in-app/WhatsApp row | `409 NOTIFICATION_NOT_RETRYABLE`; row unchanged |
| AC-55 | Admin retries a retryable failed/cancelled email row | Same row id/channel/entity ref requeued `pending`; no alternate channel and no new row |
| AC-56 | Admin fetches 10.12 | `200`; credentials are `{ configured, masked }` only, never plaintext |
| AC-57 | Admin updates 10.13 with credentials | Stored encrypted; response masks values; supplied non-secret fields persist; omitted fields stay unchanged |
| AC-58 | Admin with only `admin_messages` calls 7.15 team routes or 7.16 audit routes | `403 FORBIDDEN`; fixed capabilities are not selectable in custom roles |
| AC-59 | Admin with `teachers_pending` only opens, approves or bulk-acts on a non-pending teacher | `404 NOT_FOUND` or per-item failure; approved teacher is not revealed |
| AC-60 | Admin with `teachers` opens or edits any teacher | `200`; `teachers` grants full scope even without `teachers_pending` |
| AC-61 | Member signs in with a temporary password | 4.2 returns `admin.must_change_password = true`; other admin routes `403 PASSWORD_CHANGE_REQUIRED`; 4.14 succeeds and bumps `access_version` |
| AC-62 | Admin's role permissions change while they hold a JWT | Old token `401 AUTH_INVALID`; fresh login returns new permissions |
| AC-63 | Owner suspends/revokes/demotes self | `409 SELF_ACTION_NOT_ALLOWED` |
| AC-64 | Owner action would leave zero active Owners | `409 LAST_OWNER_REQUIRED`; no write |
| AC-65 | Admin attempts to assign Owner or edit built-in Admin role | `403 FORBIDDEN`; only Owner may assign Owner or edit built-in Admin permissions |
| AC-66 | Role still assigned to any admin, including revoked | Archive returns `409 ROLE_IN_USE`; reassign first |
| AC-67 | Non-`team_access` admin calls any team/role or 4.5 invite route | `403 FORBIDDEN` |
| AC-68 | Non-`audit_log` admin calls audit endpoints | `403 FORBIDDEN`; audit data is read-only to Owners/Admin |
| AC-69 | Admin reads audit detail created by team creation | Sensitive values redacted; request/actor metadata present; no password or token |
| AC-70 | Admin inbox lists threads | Only threads with existing messages; shared unread count is admin-wide; mark-seen clears only admin-target messages in that thread |
| AC-71 | Admin with `whatsapp_marketing` calls WhatsApp module routes | Allowed; without it `403 FORBIDDEN` |
| AC-72 | Admin reads or marks own notification history without `admin_notifications` | `403 FORBIDDEN`; own notification read-state changes are not audited |

## 11. Open items and risks

| Item | Impact | Handling |
| --- | --- | --- |
| Banned teacher has no dedicated send-refusal code | A direct 8.1/8.12 send to a banned teacher has no registered code | Exclude banned teachers from the pool and refuse the send as a state conflict; do not invent `TEACHER_BANNED`. Needs a contract decision. |
| `SCHOOL_BLOCKED` is not assigned to admin 8.1/8.12 | A blocked but approved school can receive a request/candidate | Do not add the code; the school cannot act on it. Documented source gap. |
| O2 ban duration | Closed by A13 | Ban is indefinite until unban; no duration setting |
| O4 Meta template approval | WhatsApp delivery depends on approved templates | Submit early; no automatic email fallback in the first release; admin can inspect template state |
| S-02 no `users.is_banned` | Closed by A13; ban uses `users.account_status`, `teachers.is_banned` and `auth_sessions` revocation | Never write a phantom `users.is_banned` column |
| S-29 admin audit | General admin audit log now exists (v1.14) with 2-year retention | Do not add update/delete routes; never store plaintext secrets in audit data |
| No RLS | A missed service filter is a cross-tenant leak | API-only access; separate projections; tenant-scope every query; test AC-08 to AC-11 |
| D2/D10 | Tax treatment and floor cap are commercial, not RBAC | Do not use them to grant/deny a role; keep `tax_treatment` null and the floor in force |
| Retired AUTH matrix extra permissions | Settings CRUD, template delete, teacher create/delete, admin school-profile update and admin agreement read have no routes. Notification settings/log/retry and email delivery settings are limited to the approved 10.8-10.13 admin routes | Follow the API; do not build the extra surfaces without a contract change |
| Bulk decision partial failure | 7.12 is per-item, not all-or-nothing | Show per-row results; never report a single success for the batch |
| Pending mobile uniqueness | A pending number must not collide with another verified or pending number | Reject with `409 ALREADY_EXISTS`; do not expose which account owns it |
| Funnel PII | Events are easy to over-collect | Allowlist properties; aggregate only; never add a raw-event admin list without a contract change |

## 12. Approvals, pins and change log

### 12.1 Approvals

| Role | Name | Date |
| --- | --- | --- |
| Owner | [fill at sign-off] | [fill] |
| Product | [fill at sign-off] | [fill] |
| Security reviewer | [fill at sign-off] | [fill] |

### 12.2 Pins

| Document | Version | Role |
| --- | --- | --- |
| `docs/PERMISSIONS.md` | v1.14 | This document |
| `docs/PRD.md` | v1.7 | Product scope and role intent |
| `docs/API.md` | v1.14 (157 endpoint ids; 156 live) | API contract and endpoint numbering |
| `docs/SCHEMA.md` | v1.14 | v9 baseline plus approved migrations through `20261226100000_admin_rbac_audit` |
| `docs/PIPELINE.md` | v1.5 | Pipeline states and transition reference |
| `docs/JOBS.md` | v1.8 | Scheduled jobs, audit retention and recurring process reference |
| `docs/MESSAGES.md` | v1.11 | Message templates and channel reference |
| `docs/SCREENS.md` | v2.6 | Screen inventory and navigation reference |
| `docs/UI_DESIGN.md` | v2.2 | Visual system and component-styling reference |
| `docs/TECHNOLOGY.md` | v1.6 | Approved technology blueprint |
| `docs/DECISIONS.md` | v1.13 | Decision register |
| `docs/API_ERROR_SPECIFICATION.md` | v2.14 | Envelope, guard order and 101-code error registry |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 | Baseline schema |
| `docs/BUSINESS_RULES.md` | v1.4 | Pipeline, commission, strike and notification rules |
| `docs/ADMIN_SOP.md` | v1.8 | Operator remedies and Team & Access/audit/inbox operations |
| `apps/api/prisma/seed.sql` | v8 | Reference data |

### 12.3 Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.14 (dynamic admin RBAC) | 2026-12-26 | Added 18 page permissions and fixed `team_access`/`audit_log` capabilities, built-in Owner/Admin roles, team/role lifecycle, forced first password change, `access_version` invalidation, audit log and shared admin message inbox (endpoints 139-157; 157 ids, 156 live). |
| v1.13 (notification history read state) | 2026-12-25 | 10.1 returns rendered in-app content, safe relative deep links, `read_at` and total `unread_count`; added 10.1a/10.1b own-history mark-read operations (138 endpoint ids, 137 live). No raw payload, OTP or provider exposure; blocked schools keep read-state writes. No new role. |
| v1.12 (experience month bands and multi-district filters) | 2026-12-25 | Admin-only teacher pool endpoint 35 adds active experience-band and repeatable state-scoped district filters; admin experience-level master writes validate unique starting months. No new route, role, permission or field exposure. |
| v1.11 (requirement master options) | 2026-12-25 | Added read-only active master endpoints 135-136 for every local role; requirement create/update requires valid active hiring-type and experience-level options, with unchanged inactive values allowed on update. No new role or write permission. |
| v1.10 (strict single-request rule) | 2026-12-24 | 8.1 permission now requires no existing `(requirement, teacher)` row in any status; rejected, expired and joined rows are never reused. No role or permission added. |
| v1.9 (email delivery settings) | 2026-12-23 | Added admin-only global email delivery settings 10.12-10.13 with masked credential reads and write-only updates; 134 endpoint ids (133 live); no teacher or school access and no plaintext credential projection. |
| v1.8 (notification management) | 2026-12-22 | Added admin-only role channel settings (10.8-10.9), redacted delivery log (10.10) and same-row email-only retry (10.11); 132 endpoint ids (131 live); no teacher or school access to settings/log/retry and no `to_address`/`payload` projection. |
| v1.7 (admin master filters) | 2026-12-06 | Added per-type filtered/paginated reads and the grouped class-subject read to the 125-endpoint-id route matrix (124 live). Admin-only; no new role or permission. |
| v1.6 (admin master data) | 2026-12-06 | Added board/school-type reads and admin master list, deactivate-only master semantics and the 123-endpoint-id route matrix (122 live). No new role. |
| v1.5 (school verification) | 2026-12-06 | Added school onboarding/contact/document capabilities, draft requirement visibility and publish gates, admin school verification history/preview, and the 120-operation route matrix. No new role. |
| v1.4 (exact pairs) | 2026-12-06 | Aligned teacher capability with `teacher_class_subjects`; exact admin class + subject filters require the pair. Reconciled the contract total to 111 operations, including `GET /v1/master/class-subjects`. No role or permission changed. |
| v1.3 (onboarding) | 2026-12-05 | Added 110-operation scope: change-mobile, own document list/preview, admin document preview, bulk decisions, onboarding events and aggregate funnel. Clarified current-only document access, pending-mobile writes and rejection-reason visibility. |
| v1.0 (ui design alignment) | 2026-11-25 | Pinned `docs/UI_DESIGN.md` v1.0 as the visual system and component-styling reference. No access rule changed. |
| v1.0 (screens alignment) | 2026-11-25 | Pinned `docs/SCREENS.md` v1.0 as the screen inventory and navigation reference. No access rule changed. |
| v1.0 (messages alignment) | 2026-11-25 | Pinned `docs/MESSAGES.md` v1.0 as the message template and channel reference. No access rule changed. |
| v1.0 (jobs alignment) | 2026-11-25 | Pinned `docs/JOBS.md` v1.0 as the scheduled jobs and recurring process reference. No access rule changed. |
| v1.0 (pipeline alignment) | 2026-11-25 | Pinned `docs/PIPELINE.md` v1.0 as the pipeline state and transition reference. No access rule changed. |
| v1.1 (permissions source reconciliation) | 2026-11-30 | Retired `AUTH_ROLES_RBAC.txt` v2.7 after audit; this document now owns the role and access rules. Added the multi-device rule and removed stale source pins. No role, route or capability changed. |
| v1.2 (signup/legal) | 2026-12-01 | Added public legal read 103, auto-login on verify-email, and clarified that school completion does not activate `users.account_status`; total is 103 operations. |
| v1.1 (custom auth) | 2026-11-30 | Custom auth: 102 operations, 15 auth operations, custom JWT/refresh cookie, email verification, password reset, invite accept and local ban/session revocation. Superseded Supabase auth. |
| v1.0 (validation) | 2026-11-25 | Structural validation passed: 93 route rows, 35 acceptance cases, 0 table issues and 0 C0 control characters. Clarified the admin notification/terms gaps and the bearer-local-row count; no access rule changed. |
| v1.0 | 2026-11-24 | Initial permission and access-control specification. Consolidates the three roles, trust states, 93-operation route matrix, ownership scope, field exposure, denial semantics and acceptance cases. Records the cross-school `404` clarification, the non-financial 8.21 school response, the no-contact-details rule and the known banned-send/AUTH-extra-permission gaps. Adds no route or capability. |
