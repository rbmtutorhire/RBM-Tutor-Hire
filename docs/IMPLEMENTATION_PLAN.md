# Implementation Plan

Version: Final v1.9 (2026-12-26)

| Field | Value |
| --- | --- |
| Status | Delivery plan. Not a contract. Adds no route, field, permission, screen or template. |
| Scope | Phase 1 implementation for a solo developer using vertical slices, plus the dynamic admin RBAC/audit/inbox slices. |
| Target | 10-week MVP candidate and 14-week production launch. |
| Authority | `docs/API.md` owns routes and errors. `docs/SCREENS.md` owns screens. `docs/UI_DESIGN.md` owns visual rules. `docs/TECHNOLOGY.md` owns the stack. |
| Derived from | `docs/PRD.md` v1.7; `docs/SCREENS.md` v2.6; `docs/UI_DESIGN.md` v2.2; `docs/API.md` v1.14; `docs/PERMISSIONS.md` v1.14; `docs/PIPELINE.md` v1.5; `docs/JOBS.md` v1.8; `docs/MESSAGES.md` v1.11; `docs/SCHEMA.md` v1.14; `docs/DECISIONS.md` v1.13; `docs/TECHNOLOGY.md` v1.6; `docs/ADMIN_SOP.md` v1.8. |
| Contract artifacts | OpenAPI 3.1 and a Postman collection, both derived from the Markdown contract and checked in CI. |

## 0. How to use this plan

### 0.1 Rules

1. The contract documents win over this plan.
2. Do not invent a route, field, error code, screen or template to keep a week on schedule.
3. If a slice is blocked by an open decision, stop that slice and move to an independent slice.
4. A slice is done only when the API, UI, tests and deployment evidence are done.
5. Deploy to staging every week from Week 1. Do not wait for a big-bang deploy.
6. Keep `main` deployable.
7. Do not build an unsupported screen because it appears in an old sketch.
8. Do not use production data for testing.
9. Do not push a Postman collection to a shared workspace without explicit approval.
10. Do not describe an invoice as tax-compliant while D2 is open.

### 0.2 Capacity assumptions

- One full-stack developer.
- Five working days per week.
- Six productive hours per day.
- Twenty percent buffer for integration, review and rework.
- No parallel frontend and backend workstreams.
- External reviews and approvals are on the critical path.
- The estimate is a target, not a guarantee.

### 0.3 Capacity check

The 157-endpoint-id contract (156 live), screen inventory, 46 tables, 25 template keys, 101 error codes (97 active, 4 inactive) and 14-week launch are a large solo scope. The 10-week MVP is a working core-loop candidate, not a public launch. The 14-week launch is achievable only with frozen scope, early external approvals and a strict cut line. If the launch date is fixed and the scope is not cut, add capacity or extend the plan.

### 0.4 MVP and launch definitions

| Milestone | Definition |
| --- | --- |
| MVP candidate, end of Week 10 | Auth, teacher onboarding and approval, school onboarding, requirements, admin sourcing, teacher response, school pipeline, joined, basic commissions and invoices, in-app notifications, jobs and health. Internal UAT can start. |
| Production launch, end of Week 14 | All 156 live operations implemented, all required screens, OpenAPI and Postman suites green, accessibility and load checks passed, restore drill passed, alerts and runbooks active, launch signed off. |

### 0.5 Cut line

If the date slips, cut in this order:

1. Admin dashboard aggregates and non-critical cards.
2. Kanban polish and client-side filter refinements.
3. Non-critical empty-state illustrations.
4. Admin template editing UI, while keeping the API and seeded templates.
5. Invoice proof URL helper.

Do not cut:

- Auth, OTP, ban or role enforcement.
- School scope or privacy projections.
- Money correctness, invoice numbering or idempotency.
- Migrations S-07 and S-08 (the notification-management migration includes S-08).
- Backups, restore drill or health checks.
- Notification delivery gates, role channel settings or webhook dedupe.
- Accessibility basics.
- Secret handling or transport security.

## 1. Delivery model

### 1.1 Vertical slices

Each slice delivers a working journey through database, API, UI and tests.

| Slice | User outcome |
| --- | --- |
| S0 Foundation | A deployable skeleton with contracts, errors, health and CI |
| S1 Auth and account | A user can register, verify email, sign in, refresh, reset and verify mobile |
| S2 Teacher onboarding and approval | A teacher can reach `pending`; an admin can approve or reject |
| S3 School onboarding and requirements | A school can reach `pending`; an admin can verify; a school can create a requirement |
| S4 Sourcing and teacher response | An admin can send a request; a teacher can answer YES or NO |
| S5 School pipeline and joined | A school can select, interview, final-select and mark joined |
| S6 Money | An admin can confirm commission, issue invoice and mark paid; a teacher can read own money |
| S7 Notifications and operations | Templates, outbox, drain, webhook, jobs, health and in-app history |
| S8 Hardening and launch | Full tests, accessibility, load, restore, UAT and launch |

### 1.2 Contract-first, not contract-only

- Write or update the contract before the handler.
- Generate the OpenAPI document from the contract.
- Keep the Postman collection aligned with the OpenAPI document.
- Add examples and negative cases in the same change.
- Run contract checks before merging.
- Treat a contract change as a product change, not a test fix.

### 1.3 Build only the foundation needed

- Build the envelope, error factory, request id and health first.
- Build the Prisma baseline before the first business table is queried.
- Build the UI shell and tokens before the first role screen.
- Do not build a generic admin framework, a workflow engine or a custom design system.
- Use shadcn/ui components and extend them only where the design requires it.

### 1.4 No fake surfaces

- No sourced-pool screen.
- No bulk retry, WhatsApp retry or in-app retry screen; only the contracted 10.10 redacted delivery log and same-row email retry 10.11.
- No generic settings screen beyond notification channel settings 10.8-10.9.
- No admin agreement reader.
- No teacher create, delete or role-change screen.
- No document download.
- No fabricated unread badge; the bell badge uses server `unread_count` only (10.1).
- No drag-and-drop pipeline.
- No dashboard totals that are not composed from real API data.

## 2. Milestones

| Milestone | Week | Outcome | Exit gate |
| --- | --- | --- | --- |
| M0 Readiness | 0 | Decisions, accounts and access ready | No unresolved launch-critical account or decision gate |
| M1 Foundation | 1 | Deployable skeleton | API deploys; envelope, errors, logging and health pass |
| M2 Auth core | 2-3 | Working custom auth | Register, verify email, login, refresh, logout, reset, invite and local ban pass against RDS |
| M3 Teacher onboarding | 4 | Teacher profile and admin approval | Teacher reaches `pending`; admin approves and rejects |
| M4 School and requirements | 5 | School profile, verification and requirements | School reaches `pending`; requirement CRUD works |
| M5 Sourcing and pipeline | 6 | Admin send through joined | Request gates, short code, expiry, school scope, transitions and commission creation pass |
| M6 Money | 7-8 | Commission and invoice lifecycle | Concurrent invoice creation is safe; paid invoice cannot cancel |
| M7 Notifications and ops | 9 | Outbox, webhook, jobs and in-app history | Provider outage leaves business writes committed; jobs double-run safely |
| M8 MVP UAT | 10 | Core loop frozen | Internal UAT signs off core journeys; P0 defects closed |
| M9 Hardening and UI | 11-12 | Admin surfaces, UI, accessibility, security and performance | Axe, security, load smoke and restore drill pass |
| M10 Staging rehearsal | 13 | Production-like deploy and rollback rehearsed | Deployment rehearsal and smoke pass |
| M11 Launch | 14 | Production launch and hypercare | Launch checklist signed off |

## 3. Weekly plan

| Week | Focus | Main work | Exit criteria |
| --- | --- | --- | --- |
| 0 | Readiness | Resolve D2, D10, O3-O6, replacement commission, joined rejection, OTP gate, salary guard, failed-notification scope and brand assets. Provision RDS, EC2, S3, Vercel, Resend, Meta, Sentry and domain. Freeze Phase 1 scope. | Accounts and credentials ready; owners named; launch-critical decisions scheduled; no code against an unresolved contract |
| 1 | Foundation | Scaffold monorepo. Add CI, lint, typecheck, tests and build. Add Prisma baseline, S-07/S-08 and 0002_custom_auth migrations. Add envelope, error registry, request id, logging, health and graceful shutdown. Add contracts package, OpenAPI skeleton and Postman collection skeleton. Add UI shell and tokens. | API deploys to staging; `/healthz` and readiness work; protected echo route passes envelope and error tests; ARM64 artifact smoke passes |
| 2 | Auth core | Custom auth: Argon2id register/login, JWT, refresh cookie, session family rotation, logout, email verification, password reset/change, admin invite accept and first-admin bootstrap. Build AUTH screens. | Teacher and school can register, verify email, sign in, refresh and reset; refresh reuse revokes the family; admin invite works |
| 3 | Auth hardening | OTP verify/resend, lockout, auth rate limits, email outbox templates and ban/session revocation. Add auth negative and retention tests. | OTP limits are Postgres-backed; five failures locks; ban revokes all sessions; auth emails are queued |
| 4 | Teacher slice | Master data reads. Teacher base, domain, locations, documents, complete and agreement read/accept. Admin teacher list, detail, approve, reject, strike and correction. Build teacher profile, documents and agreement screens; admin approvals and teacher detail. | Teacher reaches `pending`; admin approves and rejects; documents use presigned upload; agreement records exact terms and rate; no teacher contact leaks to schools |
| 5 | School and requirements | School onboarding, verified contacts, optional documents, draft/publish requirements. Admin school list, detail, verification history, preview, block and unblock. Build school wizard, requirements, draft/publish and verification states; admin schools and requirements. | School reaches `pending` after verified contacts; admin verifies or rejects; drafts stay private; publish requires approval; blocked school reads stay open and marketplace writes are refused |
| 6 | Sourcing and pipeline | Admin send request with short code and expiry; never resend an existing `(requirement, teacher)` pair. Teacher YES/NO. Send to school, school pipeline, select/reject, schedule, interview, no-show, final select, mark joined, resync, messages and seen. Build teacher requests; school pipeline; admin kanban. | Duplicate is `409 ALREADY_REQUESTED`; cross-school access is `404`; joined creates one commission; no school contact data appears |
| 7 | Money core | Commission list/detail, first salary, retention, confirm. Invoice create, list, detail, cancel, mark paid. Teacher commissions/invoices. Mark teacher left and cancel commission. Build admin and teacher money screens. | Concurrent invoice creation returns one number; cancel invoice returns commission to `confirmed`; paid invoice cannot cancel |
| 8 | Money edges and admin | Complete money edge cases, admin money lists and remaining admin screens. Build notification history and admin template screen. | Money edge tests pass; admin screens complete; no school money surface |
| 9 | Notifications and ops | Outbox insert/drain, template registry read/create/update, in-app history, WhatsApp webhook, daily/hourly jobs, health readiness. Add auth-token/session cleanup. | Provider failure leaves business writes committed; S-08 lease recovers; duplicate webhook is a no-op; jobs double-run safely |
| 10 | MVP freeze and UAT | Contract tests for all 156 live operations; Playwright critical journeys; axe checks. Freeze MVP. | Core loop frozen; contract suite green; UAT starts; P0 defects closed |
| 11 | UI and admin completion | Complete admin dashboard, master data, terms and remaining UI states. Close P1 defects. | Required screens complete; no critical axe violation; P0/P1 defects closed |
| 12 | Hardening | Security tests: IDOR, school scope, upload authorization, secret leakage, webhook signature and auth/OTP limits. Load smoke. Backup and restore drill. Staging UAT. | Security checks pass; load smoke meets targets; restore drill passes; UAT sign-off or dated defect list |
| 13 | Launch rehearsal | Production-like deployment, rollback, migration check, smoke tests and runbooks. Confirm DNS, SSL, alerts and on-call. Final content and legal review. | Deployment and rollback rehearsed; alerts fire; runbooks reviewed; launch go/no-go |
| 14 | Launch and hypercare | Production deploy. Smoke tests. Monitor errors, jobs, webhook and provider health. Fix launch defects. | Launch checklist complete; smoke tests pass; hypercare window active |

## 4. Vertical slice detail

### 4.1 S0 Foundation

Screens: none.

Endpoints: 92, 93 and a protected echo route for contract tests.

Deliverables:

- Monorepo with `apps/web`, `apps/api`, `packages/contracts` and `packages/config`.
- CI with lint, typecheck, unit, integration, Prisma validate, build and secret scan.
- Prisma baseline from SQL v9.
- S-07 OTP migration and S-08 outbox claim migration.
- Envelope, error factory, registry, request id, logging and graceful shutdown.
- Health and readiness.
- OpenAPI skeleton and Postman collection skeleton.
- UI tokens, app shell and shared state components.
- Staging deploy path.

Gate: staging health passes; envelope and error contract tests pass; ARM64 artifact smoke passes.

### 4.2 S1 Auth and account

Screens: `SCR-AUTH-01` to `SCR-AUTH-08`.

Endpoints: 1-6 and 94-103.

Deliverables:

- Register, email verification, login, refresh rotation, logout and session.
- Password reset, change-password and admin invite accept.
- WhatsApp OTP verify and resend.
- Local ban/unban and session revocation.
- Auth screens and route guards.
- Auth/OTP limits, lockout and retention.

Gate: a teacher, school and invited admin can complete auth; email must be verified; refresh reuse revokes the family; OTP/limits are enforced; ban revokes sessions; no admin self-selection.

### 4.3 S2 Teacher onboarding and approval

Screens: `SCR-T-07`, `SCR-T-08`, `SCR-T-09`, `SCR-T-14`, `SCR-T-15`, `SCR-A-02`, `SCR-A-03`, `SCR-A-04`, `SCR-A-23`.

Endpoints: 5.1-5.7, 5.21-5.27, 7.1-7.6, 7.12-7.14.

Deliverables:

- Master data reads.
- Guided teacher wizard, profile completion and resume.
- Verified mobile change with pending number.
- Private document upload, list, replace and short-lived preview.
- Agreement read and accept.
- Admin teacher queue with filters, detail, document preview, bulk decisions, approval, rejection, strike and correction.
- Approval/rejection notifications and aggregate onboarding funnel.
- Teacher and admin screens.

Gate: teacher reaches `pending`; admin approves or rejects; document upload is private and preview-only; bulk decisions are idempotent; agreement records the exact terms and rate.

### 4.4 S3 School onboarding and requirements

Screens: `SCR-S-02`, `SCR-S-03`, `SCR-S-09`, `SCR-S-12`, `SCR-S-13`, `SCR-A-05`, `SCR-A-06`, `SCR-A-07`.

Endpoints: 5.8, 5.9, 5.29-5.37, 6.1-6.5, 7.7-7.11.

Deliverables:

- School profile, resumable onboarding, contact verification and optional documents.
- Admin school list, detail, verification history, preview, block and unblock.
- Requirement draft create, list, detail, update, publish and status.
- School and admin screens with state-first district selectors.

Gate: school reaches `pending` only after verified contacts; admin verifies; drafts stay private until an approved school publishes; blocked school reads stay open and marketplace writes are refused; requirement transitions work.

### 4.4a S3b School verification gate retrofit

Screens: `SCR-S-03`, `SCR-S-09`, `SCR-S-12`, `SCR-S-13`, `SCR-A-05`, `SCR-A-06`, `SCR-A-07`.

Endpoints: 5.8, 5.9, 5.29-5.37, 6.1-6.5, 7.7-7.11.

Deliverables:

- Migration: `school_documents`, `school_verification_history`, school contact/verification columns, `requirements.status='draft'`, backfill `onboarding_version=1`.
- Contracts: school summary/contact/document schemas, draft status, new error paths.
- API: 5.29-5.37, draft/publish rules, critical-edit reopening, 7.9 history writes.
- Web: school onboarding wizard, contact verification, document manager, draft/publish controls, admin history and preview.
- Existing schools remain grandfathered; only new registrations use `onboarding_version=2`.

Gate: a pending school can prepare drafts but cannot publish; an approved school can publish; a critical edit returns it to `draft`; admin decisions persist history and notify the school.

### 4.5 S4 Sourcing and teacher response

Screens: `SCR-T-01`, `SCR-T-02`, `SCR-T-03`, `SCR-T-04`, `SCR-A-08`, `SCR-A-09`.

Endpoints: 8.1-8.5.

Deliverables:

- Send request.
- Short code and 48-hour expiry.
- Strict single-request rule: any existing `(requirement, teacher)` row, regardless of status, returns `ALREADY_REQUESTED`.
- Admin request list.
- Teacher request list, detail and response.
- Teacher and admin screens.

Gate: send gates pass; any duplicate request for the pair is `409 ALREADY_REQUESTED`; teacher can answer once; expiry boundary is tested.

### 4.6 S5 School pipeline and joined

Screens: `SCR-S-01`, `SCR-S-04`, `SCR-S-05`, `SCR-S-06`, `SCR-S-07`, `SCR-S-08`, `SCR-S-10`, `SCR-T-05`, `SCR-T-13`, `SCR-A-10`, `SCR-A-11`, `SCR-A-12`.

Endpoints: 8.6-8.22.

Deliverables:

- Send to school.
- Mini pipeline and candidate card.
- Select, reject, schedule, complete, no-show, final select and mark joined.
- Admin resync.
- Teacher interview response.
- Message threads and seen.
- School, teacher and admin screens.

Gate: school scope is enforced; invalid transition is `409`; joined creates one commission; joined has no reject action; no contact leakage.

### 4.7 S6 Money

Screens: `SCR-T-06`, `SCR-T-10`, `SCR-T-11`, `SCR-A-13`, `SCR-A-14`, `SCR-A-15`, `SCR-A-16`.

Endpoints: 9.1-9.16.

Deliverables:

- Commission list and detail.
- First salary, retention and confirm.
- Invoice create, list, detail, cancel and mark paid.
- Teacher money reads.
- Mark teacher left and cancel commission.
- Admin and teacher money screens.

Gate: invoice numbering is concurrency-safe; cancel invoice returns commission to `confirmed`; paid invoice cannot cancel; teacher sees own data only; no school money surface.

### 4.8 S7 Notifications and operations

Screens: `SCR-T-12`, `SCR-S-11`, `SCR-A-22`, `SCR-A-17`, `SCR-A-24`, `SCR-A-25`.

Endpoints: 10.1-10.11, 88-93.

Deliverables:

- Outbox insert and drain with role channel settings, protected-key bypass and disabled-row cancellation.
- Template registry.
- In-app history, redacted admin delivery log and same-row email-only retry.
- Admin role channel settings and delivery-failures screens.
- WhatsApp webhook.
- Daily and hourly jobs.
- Readiness and job health.
- Notification history and template screens.

Gate: provider failure does not roll back business writes; claim lease recovers; webhook duplicates are no-ops; jobs double-run safely; no automatic cross-channel fallback; admin log never exposes `to_address`, `payload` or provider bodies.

### 4.9 S8 Hardening and launch

Screens: all.

Endpoints: all 156 live (endpoint 23 reserved).

Deliverables:

- Full contract suite.
- Playwright and axe.
- Security tests.
- Load smoke.
- Backup and restore.
- Deployment and rollback rehearsal.
- Runbooks and launch checklist.

Gate: all launch checklist items pass or have a signed exception.

### 4.10 S9 Dynamic admin RBAC, Team & Access, audit and inbox

Screens: `SCR-A-27` Team & Access members, `SCR-A-28` Roles & permissions, `SCR-A-29` Audit log, `SCR-A-12` Admin inbox, plus permission-aware admin shell/dashboard and `SCR-AUTH-07` forced password change.

Endpoints: 139-157 (Team & Access 139-153, audit 154-155, admin inbox 156-157), plus 4.2/4.14 forced-change behavior and `GET /v1/auth/session` permission projection.

Delivered in ordered phases:

| Phase | Scope | Status |
| --- | --- | --- |
| 0 | Contracts, schema/migration `20261226100000_admin_rbac_audit`, docs synchronization (`API.md` v1.14, `SCHEMA.md` v1.14, `PERMISSIONS.md` v1.14, `SCREENS.md` v2.6, `DECISIONS.md` v1.13, `UI_DESIGN.md` v2.2, `JOBS.md` v1.8, `MESSAGES.md` v1.11, `ADMIN_SOP.md` v1.8, `TECHNOLOGY.md` v1.6, `API_ERROR_SPECIFICATION.md` v2.14, `PRD.md` v1.7, `PIPELINE.md` v1.5, `BUSINESS_RULES.md` v1.4) | Complete |
| 1 | Shared RBAC/audit contracts; Prisma migration; Owner/Admin seeds and backfill; JWT `av`; `must_change_password`; dynamic guards; invite/direct member lifecycle; role CRUD/archive/restore; audit service, fallback middleware and sensitive-read audits; admin inbox shared seen state; audit retention in daily job; API/contract tests | Complete and verified (contracts 46 tests, API 214 tests, typecheck, lint) |
| 2 | Team & Access members `SCR-A-27` and Roles & permissions `SCR-A-28` UI; permission-aware admin shell/nav/dashboard; forced password change screen; audit log UI `SCR-A-29`; admin inbox UI `SCR-A-12`; admin notifications under dynamic permissions; WhatsApp Marketing permission handling | Not started |
| 3 | Full audit coverage final review and Audit Log UI acceptance at 360/390/768/1024/1440 px and 200% zoom | Complete |
| 4 | Admin notification screens under dynamic page permissions (`templates`, `channel_settings`, `email_delivery`, `delivery_failures`, `admin_notifications`) | Not started |
| 5 | Admin messages inbox UI/product acceptance, explicit mark-seen and shared unread state | Complete |
| 6 | WhatsApp permission handling on `/admin/whatsapp` and module APIs, then full verification (`pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, E2E) | Not started |

Gate: existing admins are forced to sign in again after rollout; Owner backfill via `ADMIN_OWNER_EMAIL`/`admin:assign-owner` works; last-active-Owner and self-action guards hold; built-in Admin editing is Owner-only; custom roles with no page permission are rejected; pending-only admins see non-pending teachers as `404`; forced-change admins get `403 PASSWORD_CHANGE_REQUIRED` outside 4.2/4.14; stale sessions get `401 AUTH_INVALID`; audit rows redact secrets and purge after 2 years; admin inbox requires `admin_messages` and shares admin unread state without changing pipeline state.

## 5. Work breakdown

Sizes are S, M or L. They are relative, not calendar promises.

### 5.1 Foundation

| ID | Task | Size | Depends | Week |
| --- | --- | --- | --- | --- |
| FND-01 | Scaffold monorepo and package boundaries | M | None | 1 |
| FND-02 | Add CI, lint, typecheck, test, build and secret scan | M | FND-01 | 1 |
| FND-03 | Add environment and secret loading for local and staging | S | FND-01 | 1 |
| FND-04 | Create Prisma baseline from SQL v9 | L | FND-01 | 1 |
| FND-05 | Add S-07 OTP migration and S-08 outbox claim migration | M | FND-04 | 1 |
| FND-06 | Add envelope, error factory, registry, request id and guard order | M | FND-01 | 1 |
| FND-07 | Add logging, Sentry, health, readiness and shutdown | M | FND-06 | 1 |
| FND-08 | Add shared contracts package | M | FND-06 | 1 |
| FND-09 | Add OpenAPI skeleton and lint | M | FND-08 | 1 |
| FND-10 | Add Postman collection skeleton and environment | M | FND-09 | 1 |
| FND-11 | Add UI tokens, shell, navigation and shared states | L | FND-01 | 1-2 |
| FND-12 | Add integration test harness with ephemeral Postgres | M | FND-04 | 1 |
| FND-13 | Add staging deploy and ARM64 artifact smoke | L | FND-02, FND-04 | 1-2 |

### 5.2 Auth

| ID | Task | Size | Depends | Week |
| --- | --- | --- | --- | --- |
| AUT-01 | Configure Resend domain, auth email templates and redirects | M | M0 | 2 |
| AUT-02 | Implement Argon2id register/login, JWT issue/verify and local user resolution | L | FND-06, AUT-01 | 2 |
| AUT-03 | Implement auth_sessions, refresh rotation/reuse detection, logout and session | L | AUT-02 | 2 |
| AUT-04 | Implement email verification, resend, reset and change-password | L | AUT-02 | 2-3 |
| AUT-05 | Implement admin invite/accept, first-admin bootstrap, ban/unban and session revocation | L | AUT-02 | 3 |
| AUT-08 | Implement OTP verify/resend, lockout and auth rate limits | L | AUT-02 | 3 |
| AUT-06 | Build AUTH screens and route guards | L | FND-11, AUT-03 | 2-3 |
| AUT-07 | Add auth, OTP, refresh-reuse, lockout and ban tests | L | AUT-03, AUT-04, AUT-05, AUT-08 | 3 |

### 5.3 Teacher onboarding and approval

| ID | Task | Size | Depends | Week |
| --- | --- | --- | --- | --- |
| TCH-01 | Add master data reads and seed checks | S | FND-04 | 3 |
| TCH-02 | Implement teacher base, domain and locations | M | TCH-01 | 3 |
| TCH-03 | Implement document presign and register | M | FND-03, FND-04 | 3 |
| TCH-04 | Implement teacher complete and pending transition | S | TCH-02, TCH-03 | 3 |
| TCH-05 | Implement agreement read and accept | M | TCH-01 | 3 |
| TCH-06 | Implement admin teacher list, detail, approve, reject, strike and correction | L | TCH-04 | 3 |
| TCH-07 | Build teacher wizard, profile, documents and agreement screens | L | FND-11, TCH-02, TCH-03, TCH-05 | 3 |
| TCH-08 | Build admin review queue, document preview, bulk decisions and detail screens | L | FND-11, TCH-06 | 3 |
| TCH-09 | Add teacher approval and privacy tests | M | TCH-06, TCH-08 | 3 |
| TCH-10 | Implement verified mobile change and pending-number state | M | AUT-04, TCH-02 | 3 |
| TCH-11 | Implement teacher document list, replace and short-lived preview | M | TCH-03 | 3 |
| TCH-12 | Implement admin bulk decisions, preview and onboarding funnel | L | TCH-06 | 3 |
| TCH-13 | Add onboarding event writes, resume state and completion tests | M | TCH-04, TCH-12 | 3 |

### 5.4 School onboarding and requirements

| ID | Task | Size | Depends | Week |
| --- | --- | --- | --- | --- |
| SCH-01 | Implement school profile and complete with critical-edit reopening | M | FND-04 | 4 |
| SCH-02 | Implement admin school list, detail, verify, history, block and unblock | L | SCH-01 | 4 |
| SCH-03 | Implement requirement draft/open create, list, detail, update, publish and status | L | FND-04, SCH-01 | 4 |
| SCH-04 | Build school profile, onboarding wizard, requirements and verification screens | L | FND-11, SCH-01, SCH-03 | 4 |
| SCH-05 | Build admin schools, history, requirements and preview screens | L | FND-11, SCH-02, SCH-03 | 4 |
| SCH-06 | Add school scope, block, draft/publish and requirement tests | M | SCH-02, SCH-03, SCH-05 | 4 |
| SCH-07 | Add school verification migration and `onboarding_version` backfill | M | FND-04 | 4 |
| SCH-08 | Implement contact phone OTP and contact email token verification | M | SCH-07 | 4 |
| SCH-09 | Implement school document upload, record, list, preview and remove | L | SCH-07 | 4 |
| SCH-10 | Add school-verification contracts, Zod schemas and error paths | M | SCH-07 | 4 |
| SCH-11 | Add draft/publish UI and critical-edit re-review messaging | M | SCH-04, SCH-03 | 4 |
| SCH-12 | Add school onboarding, contact, document and verification-history tests | L | SCH-08, SCH-09, SCH-11 | 4 |

### 5.5 Sourcing and response

| ID | Task | Size | Depends | Week |
| --- | --- | --- | --- | --- |
| SRC-01 | Implement admin send request with short code and expiry | L | SCH-03, TCH-04 | 5 |
| SRC-02 | Implement admin request list | M | SRC-01 | 5 |
| SRC-03 | Implement teacher request list and detail | M | SRC-01 | 5 |
| SRC-04 | Implement teacher YES and NO response | M | SRC-03 | 5 |
| SRC-05 | Build teacher requests, detail and admin send screens | L | FND-11, SRC-01, SRC-03 | 5 |
| SRC-06 | Add send gates, no-resend and 48-hour tests | M | SRC-01, SRC-04 | 5 |

### 5.6 Pipeline and joined

| ID | Task | Size | Depends | Week |
| --- | --- | --- | --- | --- |
| PIP-01 | Implement send to school | M | SRC-04 | 6 |
| PIP-02 | Implement school mini pipeline and candidate card | L | PIP-01 | 6 |
| PIP-03 | Implement select, reject, schedule, complete, no-show and final select | L | PIP-02 | 6 |
| PIP-04 | Implement mark joined and commission creation | L | PIP-03 | 6 |
| PIP-05 | Implement admin resync | M | PIP-03 | 6 |
| PIP-06 | Implement teacher interview response | S | PIP-03 | 6 |
| PIP-07 | Implement message threads and seen | M | PIP-02 | 6 |
| PIP-08 | Build school pipeline and candidate screens | L | FND-11, PIP-02, PIP-03 | 6 |
| PIP-09 | Build admin kanban, send-to-school and messages screens | L | FND-11, PIP-01, PIP-05 | 6 |
| PIP-10 | Add school scope, transition and joined tests | L | PIP-03, PIP-04, PIP-09 | 6 |

### 5.7 Money

| ID | Task | Size | Depends | Week |
| --- | --- | --- | --- | --- |
| MON-01 | Implement commission list and detail | M | PIP-04 | 7 |
| MON-02 | Implement first salary, retention and confirm | M | MON-01 | 7 |
| MON-03 | Implement invoice create, list, detail, cancel and mark paid | L | MON-02 | 7 |
| MON-04 | Implement teacher commission and invoice reads | M | MON-01, MON-03 | 7 |
| MON-05 | Implement mark teacher left and cancel commission | M | MON-01 | 7 |
| MON-06 | Build admin commission, invoice and teacher money screens | L | FND-11, MON-03, MON-04 | 7 |
| MON-07 | Add money concurrency and idempotency tests | L | MON-03, MON-05 | 7 |

### 5.8 Notifications and operations

| ID | Task | Size | Depends | Week |
| --- | --- | --- | --- | --- |
| NOT-01 | Implement outbox insert and template lookup | M | FND-05 | 8 |
| NOT-02 | Implement drain, claim lease, role channel gate and disabled-row cancellation | L | NOT-01 | 8 |
| NOT-03 | Implement WhatsApp webhook verification and events | L | NOT-02 | 8 |
| NOT-04 | Implement in-app notification history | S | NOT-01 | 8 |
| NOT-05 | Implement template registry read, create and update | M | NOT-01 | 8 |
| NOT-06 | Implement daily and hourly jobs | L | NOT-02 | 8 |
| NOT-07 | Implement readiness and job health | M | NOT-06 | 8 |
| NOT-08 | Build notification history and template screens | L | FND-11, NOT-04, NOT-05 | 8 |
| NOT-09 | Add outbox, webhook, job and health tests | L | NOT-02, NOT-03, NOT-06 | 8 |
| NOT-10 | Implement admin notification settings, redacted delivery log and email retry | L | NOT-01, NOT-05 | 8 |

### 5.9 Hardening and launch

| ID | Task | Size | Depends | Week |
| --- | --- | --- | --- | --- |
| HRD-01 | Complete contract tests for all 156 live operations | L | All slices | 10 |
| HRD-02 | Add Playwright critical journeys | L | All slices | 9 |
| HRD-03 | Add axe checks to core forms and tables | M | HRD-02 | 9 |
| HRD-04 | Add security tests for IDOR, scope, upload, secrets and webhook | L | All slices | 10 |
| HRD-05 | Run load smoke and tune hot paths | M | HRD-04 | 10 |
| HRD-06 | Run backup and restore drill | M | Production-like staging | 10 |
| HRD-07 | Run staging UAT and close P0 and P1 defects | L | HRD-01, HRD-02 | 10 |
| HRD-08 | Rehearse deployment, rollback and smoke tests | M | HRD-07 | 11 |
| HRD-09 | Finalize runbooks, alerts and on-call | M | HRD-08 | 11 |
| HRD-10 | Complete launch checklist and go/no-go | S | HRD-08, HRD-09 | 11 |
| HRD-11 | Production launch and hypercare | M | HRD-10 | 12 |

## 6. API contract artifacts

### 6.1 OpenAPI

- Path: `contracts/openapi/rbm.v1.yaml`.
- Version: OpenAPI 3.1.
- Authority: `docs/API.md` remains the human contract.
- Scope: all 156 live operations (endpoint 23 reserved), security schemes, envelopes, error codes, examples and pagination.
- Check: lint, schema validation and a diff check in CI.
- Rule: a route change updates the Markdown contract and OpenAPI in the same pull request.
- Rule: no undocumented route is allowed in implementation.
- Rule: no example may include real PII or secrets.

### 6.2 Postman collection

- Path: `postman/RBMTutorHire.phase1.collection.yaml`.
- Environment: `postman/environments/local.yaml` and `staging.yaml`.
- Secrets: tokens and test credentials use Postman secret variables or an untracked local environment.
- Folders: Auth, Teacher, School, Admin, Money, Notifications, Internal, Negative cases.
- Assertions: envelope, status, error code, request id, role denial, scope denial and key invariants.
- Rule: generate the initial collection from OpenAPI, then add journey assertions by hand.
- Rule: keep the collection in Git and review changes.
- Rule: run a smoke subset on pull requests and the full collection on main and staging.
- Rule: publishing to a shared Postman workspace requires explicit approval.
- Rule: no production data in the collection.

### 6.3 Contract test matrix

| Area | Required checks |
| --- | --- |
| Envelope | Success and error shape for every operation |
| Errors | Every active registry code; no retired code thrown |
| Guards | Auth, role, local account, ban, school scope and block order |
| Validation | `400 VALIDATION_ERROR`; no `422` |
| Projections | Teacher, school and admin allowlists |
| Pagination | Page, limit and total behaviour |
| Idempotency | Register, agreement, send request, joined, invoice, cancel, paid, webhook |
| Money | Concurrency, one active invoice, invoice number sequence |
| Jobs | Double-run no-op, claim lease and readiness |
| Webhook | Bad signature, duplicate delivery and duplicate inbound response |

## 7. Environments and deployment

### 7.1 Local

- API and web run with `pnpm dev`.
- Local Postgres via Docker for integration tests.
- Local PostgreSQL/container where practical; RDS-compatible Postgres in CI.
- Resend, Meta and S3 use staging sandboxes when local emulation is unreliable.
- No production credentials on a developer machine.
- Seed data is synthetic.

### 7.2 Staging

- Separate RDS instance/database, S3 bucket, Resend configuration and Meta test number.
- API on the target ARM64 architecture.
- Web preview deployment.
- Full migrations and smoke tests.
- Postman full collection.
- Playwright and axe.
- No production PII.

### 7.3 Production

- Vercel web.
- One EC2 API and worker in Mumbai.
- AWS RDS PostgreSQL and custom auth.
- Private S3.
- Resend and Meta.
- CloudWatch and Sentry.
- Deploy only after staging and manual approval.
- Expand-and-contract migrations.
- Rollback by previous release symlink and restart.
- No destructive down migration.

### 7.4 Deployment cadence

- Week 1 onward: API staging deploy on every merge to main.
- Week 2 onward: web preview per pull request.
- Week 4 onward: weekly staging smoke with the Postman collection.
- Week 10: MVP UAT deployment.
- Week 13: production rehearsal.
- Week 14: production launch.

## 8. Test and quality gates

### 8.1 Every pull request

- Lint.
- Typecheck.
- Unit tests.
- Integration tests.
- Contract tests for changed operations.
- Prisma validate and migration check.
- Production build.
- Secret scan.
- Postman smoke subset.
- No high-severity dependency vulnerability without an exception.

### 8.2 Every slice

- Endpoint success and error tests.
- Role and scope denial tests.
- UI happy path and empty, loading, error and conflict states.
- Playwright journey for the slice.
- Axe check for new forms and tables.
- No PII in logs.
- Staging deploy and smoke.

### 8.3 Before launch

- All 156 live operations contract-tested.
- Full Postman collection green on staging.
- Playwright critical journeys green.
- Axe checks green on core flows.
- Load smoke meets the approved targets.
- Restore drill passes.
- Deployment and rollback rehearsed.
- Security checklist complete.
- Alerts fire.
- Runbooks reviewed.
- Launch sign-off recorded.

## 9. Decision gates and blockers

| Gate | Decision or blocker | Needed by | Action if unresolved |
| --- | --- | --- | --- |
| G-01 | O2 ban duration | Week 1 | Use a documented staging default; do not launch without a value |
| G-02 | O4 Meta template approval | Week 0 submission; Week 10 launch check | Keep WhatsApp templates `draft` and skip that channel; no automatic fallback, separate email row only if enabled and present |
| G-03 | O5 domain and DNS owner | Week 0; Week 13 launch check | Staging only; do not launch |
| G-04 | O6 privacy and terms review | Week 13 | Do not launch public sign-up |
| G-05 | D2 GST and TDS | Before first real invoice | Keep `tax_treatment` null; do not claim tax compliance |
| G-06 | Replacement commission conflict | Before Week 6 | Do not implement suppression; follow 8.21 and flag |
| G-07 | Joined rejection ambiguity | Before Week 6 | Treat joined as terminal; confirm before release |
| G-08 | OTP verified-recipient gate | Before Week 2 OTP UI | Do not silently bypass; resolve or block OTP launch |
| G-09 | In-app OTP exposure | Before Week 10 notifications | Do not ship an OTP in in-app history |
| G-10 | `salary_confirmed` true-only guard | Before Week 7 | Follow the API as written; flag the missing guard |
| G-11 | Failed-notification surface | Resolved by approved notification management | Build 10.10 redacted log and 10.11 email-only same-row retry; no bulk, WhatsApp or in-app retry |
| G-12 | Brand assets | Week 1 | Use the placeholder wordmark and monogram |
| G-13 | `school_verification_result` entity ref | Before Week 10 | Do not invent an id; resolve or skip the template |
| G-14 | 8.12 requirement-open recheck | Before Week 6 | Follow the API; do not add a check |
| G-15 | 48-hour expiry race | Before Week 5 | Follow status-only gate; document the race |
| G-16 | Banned teacher send | Before Week 5 | Exclude from pool; do not invent an error code |
| G-17 | Blocked admin send | Before Week 5 | Follow 8.1 and 8.12; do not add a block guard |
| G-18 | AUTH extra permissions | Before Week 4 | Do not build extra routes or screens |
| G-19 | No RLS | Ongoing | Enforce scope in the service layer and test it |
| G-20 | Prisma and ARM64 compatibility | Week 1 | Do not promote an x64 artifact |
| G-21 | Auth email deliverability | Week 2 | Use Resend SMTP and verify the domain |
| G-22 | PITR budget | Week 10 | Launch with daily backups and a tested restore; record the RPO |
| G-23 | Meta template copy approval | Week 0 to Week 10 | Keep drafts and skip WhatsApp; no automatic fallback |
| G-24 | Accessibility audit | Week 9 to Week 10 | Do not claim WCAG compliance without evidence |

## 10. Launch checklist

### 10.1 Contract and data

- [ ] All 156 live operations implemented; endpoint 23 is reserved.
- [ ] 101 error codes accounted for; no inactive code thrown.
- [ ] 46 tables and S-07/S-08 migrations applied (S-08 included in the notification-management migration; admin RBAC/audit adds the latest tables).
- [ ] 25 template keys and 56 seeded rows accounted for.
- [ ] OpenAPI matches `docs/API.md`.
- [ ] Postman collection matches the contract.
- [ ] No undocumented route.

### 10.2 Security and privacy

- [ ] School scope and teacher identity leakage tests pass.
- [ ] No teacher contact details to schools.
- [ ] No school contact details to teachers.
- [ ] School name hidden until joined.
- [ ] No school money surface.
- [ ] No PII in logs or Sentry.
- [ ] Secrets only in approved stores.
- [ ] Upload authorization tested.
- [ ] Webhook signature tested.
- [ ] Rate limits tested.
- [ ] Ban and blocked-school behaviour tested.

### 10.3 Money

- [ ] Commission floor and rate calculation tested.
- [ ] Invoice numbering concurrency tested.
- [ ] One active invoice per commission.
- [ ] Cancel invoice returns commission to `confirmed`.
- [ ] Paid invoice cannot cancel.
- [ ] Mark paid conflict tested.
- [ ] D2 remains visibly open; invoice is not described as tax-compliant.

### 10.4 Notifications and jobs

- [ ] Provider failure does not roll back business writes.
- [ ] Role channel settings gate delivery; protected keys ignore them; no automatic cross-channel fallback.
- [ ] Disabled pending rows cancel with `Channel disabled for role.`; WhatsApp templates remain draft and are skipped.
- [ ] Admin log is redacted and email-only same-row retry works; non-email/ineligible rows return `409 NOTIFICATION_NOT_RETRYABLE`.
- [ ] Webhook duplicates are no-ops.
- [ ] Inbound YES and NO only affect `sent` rows.
- [ ] Claim lease recovers.
- [ ] Daily and hourly jobs double-run safely.
- [ ] Readiness reports jobs and database.
- [ ] No in-app OTP exposure.

### 10.5 UI and accessibility

- [ ] Teacher core journey works at 360 pixels.
- [ ] School and admin tables work at 1024 pixels and above.
- [ ] Keyboard navigation works.
- [ ] Focus is visible.
- [ ] Axe checks pass on core flows.
- [ ] Reduced motion is respected.
- [ ] Error, empty, loading and conflict states exist.
- [ ] No unsupported screen or action is present.
- [ ] No fake totals or filters.

### 10.6 Operations

- [ ] Production deploy rehearsed.
- [ ] Rollback rehearsed.
- [ ] Backup and restore drill passed.
- [ ] Alerts active.
- [ ] Runbooks reviewed.
- [ ] On-call owner named.
- [ ] Domain and SSL active.
- [ ] Cost within budget.
- [ ] Hypercare window agreed.

## 11. Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Solo capacity is below the 14-week scope | Delay or quality loss | Freeze scope, use the cut line, add capacity if the date is fixed |
| External approvals arrive late | WhatsApp and launch blocked | Submit Meta templates in Week 0; keep WhatsApp rows draft/skipped; no automatic fallback; track O4 |
| D2 stays open | First real invoice blocked | Keep `tax_treatment` null; separate billing record from tax invoice |
| Replacement commission conflict | Wrong money outcome | Gate G-06 before money slice; do not guess |
| OTP gate or in-app exposure unresolved | Security and privacy defect | Gate G-08 and G-09; block launch if unresolved |
| Prisma baseline drift | Wrong schema or failed migration | Review baseline, run migration checks, use real Postgres in CI |
| ARM64 artifact mismatch | API fails on EC2 | Build and smoke on target architecture |
| Single EC2 failure | API outage | Fast redeploy, health checks, backups, staging rehearsal |
| Auth email deliverability | Users cannot confirm email | Configure Resend SMTP early and test |
| No RLS | Cross-tenant leak if service scope is wrong | Service-layer scope tests and projections; plan RLS later |
| No PITR | Up to 24-hour data loss | Daily backups, nightly dumps, tested restore; revisit O3 |
| Accessibility found late | Rework near launch | Axe and keyboard checks per slice, not only at the end |
| Load limits unknown | Launch instability | Load smoke in Week 10 and fix hot paths |
| Admin surface creep | Solo time lost | Follow `SCREENS.md`; do not build unsupported surfaces |

## 12. Pins and change log

### 12.1 Pins

| Document | Version | Role |
| --- | --- | --- |
| `docs/IMPLEMENTATION_PLAN.md` | v1.9 | This delivery plan |
| `docs/SCREENS.md` | v2.6 | Screen inventory and states |
| `docs/UI_DESIGN.md` | v2.2 | Visual system and components |
| `docs/API.md` | v1.14 (157 endpoint ids; 156 live) | Routes, guards, payloads and errors |
| `docs/PERMISSIONS.md` | v1.14 | Dynamic admin RBAC, role scopes and projections |
| `docs/PIPELINE.md` | v1.5 | Pipeline states and transitions |
| `docs/JOBS.md` | v1.8 | Jobs, outbox, webhook, audit retention and health |
| `docs/MESSAGES.md` | v1.11 | Templates and channel rules (25 keys / 56 rows) |
| `docs/SCHEMA.md` | v1.14 | v9 baseline and 46-table target schema |
| `docs/TECHNOLOGY.md` | v1.6 | Approved stack and deployment blueprint |
| `docs/DECISIONS.md` | v1.13 | Decision register |
| `docs/PRD.md` | v1.7 | Product requirements |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 | Baseline schema |
| `apps/api/prisma/seed.sql` | v8 | Template and reference data |
| `docs/BUSINESS_RULES.md` | v1.4 | Pipeline, commission and strike rules |
| `docs/ADMIN_SOP.md` | v1.8 | Operator remedies and Team & Access/audit/inbox operations |
| `docs/API_ERROR_SPECIFICATION.md` | v2.14 | Envelope and 101-code registry (97 active, 4 inactive) |
| `SYSTEM_ARCHITECTURE.md` | v1.1 | Superseded; historical only |

### 12.2 Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.9 (admin RBAC, Team & Access, audit and inbox phases) | 2026-12-26 | Added S9 slice 4.10 with phases 0-6, status (Phases 0-6 complete; lint, typecheck, tests and build pass) and gates; re-pinned API v1.14 (157/156), SCHEMA v1.14 (46 tables), PERMISSIONS v1.14, SCREENS v2.6, UI_DESIGN v2.2, JOBS v1.8, MESSAGES v1.11, DECISIONS v1.13, TECHNOLOGY v1.6, ADMIN_SOP v1.8 and error spec v2.14. |
| v1.8 (strict single-request rule) | 2026-12-24 | 8.1 never reuses a `(requirement, teacher)` row; any repeat including rejected/expired returns `ALREADY_REQUESTED`; updated sourcing deliverables, gate and SRC-06. No route, field or code changed. |
| v1.7 (notification management) | 2026-12-22 | Added S7 role settings, redacted delivery log and email-only retry; 132 endpoint ids (131 live), 39 tables, 23 template keys / 52 rows and 50 error codes; removed automatic fallback and closed the failed-notification surface gate. |
| v1.6 (admin master filters) | 2026-12-06 | Added admin master filtering: server-side search/status/context, 50-row pagination, stable facets and grouped class-subject mappings; 125 endpoint ids (124 live). |
| v1.5 (admin master data) | 2026-12-06 | Added admin-managed boards and school types, active/order flags on reference data, deactivate-only master writes and school board/type IDs; 123 endpoint ids (122 live), 38 tables. |
| v1.4 (school verification) | 2026-12-06 | Added S3b school verification gate: verified contacts, optional documents, draft/publish requirements, critical-edit re-review and admin history; 120 operations, 35 tables, 22 templates. |
| v1.2 (onboarding) | 2026-12-05 | Added the guided teacher wizard, mobile change, document preview, bulk decisions and onboarding funnel to S2; 110 operations, 32 tables, 20 templates. |
| v1.1 (signup/legal) | 2026-12-01 | Role-specific signup, legal consent and activation-on-verify; 103 operations, 31 tables, 47 codes. |
| v1.1 (custom auth) | 2026-11-30 | 10-week MVP / 14-week launch; custom auth tasks replace Supabase; 102 operations, 29 tables, 46 codes and 18 templates. |
| v1.0 | 2026-11-25 | Initial implementation plan. Sets a solo, vertical-slice, 8-week MVP and 12-week launch sequence; adds OpenAPI and Postman artifacts, weekly milestones, work breakdown, decision gates, test gates, launch checklist and risks. Adds no route, field, permission, screen or template. |
