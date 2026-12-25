# RBMTutorHire - Technology Blueprint

| Item | Details |
| --- | --- |
| Product | RBMTutorHire - managed teacher-hiring marketplace, Delhi NCR |
| Doc set | `docs/` v1.1 |
| Status | Approved v1.6 - 2026-12-26 (admin RBAC, Team & Access, audit and inbox); base v1.0 - 2026-11-24 with alignments through 2026-12-26. Supersedes `SYSTEM_ARCHITECTURE.md` v1.1. |
| Owner | Engineering |
| Approvers | Product, Engineering, Security |
| Last change | 2026-12-26 - dynamic admin RBAC, Owner bootstrap, audit fallback/retention, admin inbox and router-scoped permission guards; 157 endpoint ids (156 live), 46 tables, 101 codes (97 active). |
| Launch target | Phase 1 MVP, 0-10k users, 10-14 weeks, under USD 200/month infrastructure |
| Contract source | `docs/API.md` v1.14 |
| Product source | `docs/PRD.md` v1.7 |
| Data source | `apps/api/prisma/migrations/0001_baseline/migration.sql` v9 baseline; Prisma Migrate owns go-forward schema |
| Scope | End-to-end Phase 1 blueprint: web, API, data, integrations, infrastructure, CI/CD, security, observability and delivery |

## 0. How to use this document

### 0.1 Authority order

1. `docs/API.md` v1.14 is the sole API contract and the implementation reference for all 157 endpoint ids (156 live). It reconciles and retires `API_SPECIFICATION.txt` v2.9, whose Supabase-only auth model is superseded by section 4.
2. `docs/PRD.md` v1.7 owns product scope and business rules.
3. `docs/SCHEMA.md` v1.14 and the committed Prisma migrations own table shape and database behaviour.
4. This document owns stack choices, topology, repository layout, delivery process and operations.
5. `SYSTEM_ARCHITECTURE.md` v1.1 was superseded on 2026-11-24. It is historical and must not override this blueprint.
6. `docs/DECISIONS.md` v1.9 records decision IDs, status, owner and the owning source. It is an index, not a contract, and does not override this blueprint or any domain source.

`docs/BUSINESS_RULES.md` v1.4, `docs/PERMISSIONS.md` v1.14, `docs/ADMIN_SOP.md` v1.8 and `docs/MESSAGES.md` v1.11 remain behavioural sources for their domains. Where they conflict with `docs/API.md`, the API contract wins.

### 0.2 Schema authority transition

The approved document set treats SQL v9 as the schema baseline. Prisma Migrate owns the go-forward schema.

- `apps/api/prisma/migrations/0001_baseline/migration.sql` v9 is the baseline for the existing schema.
- Prisma Migrate is the go-forward schema authority.
- The v9 SQL is captured as the first baseline migration, not deleted.
- Prisma does not model every PostgreSQL object. `CHECK` constraints, generated columns, partial unique indexes and expression indexes stay in committed SQL migrations.
- A schema change is complete only when the Prisma model and the required SQL migration are both committed.
- The approval was applied on 2026-11-24: pins were updated in `docs/API.md`, `docs/SCHEMA.md`, `docs/PRD.md` and `docs/API_ERROR_SPECIFICATION.md`, and `SYSTEM_ARCHITECTURE.md` v1.1 was marked superseded.

### 0.3 Status labels

| Label | Meaning |
| --- | --- |
| Decided | Approved for implementation in this blueprint |
| Transition | Approved direction, with a dated cutover step |
| Open | Requires an owner decision before the affected feature ships |
| Deferred | Explicitly out of Phase 1 |

### 0.4 What this document is not

- It is not a second API contract. Route paths, payloads, guards, projections and error codes live in `docs/API.md`.
- It is not a second data dictionary. Table columns and constraints live in `docs/SCHEMA.md`.
- It does not authorise new fields, routes, statuses or error codes.
- It does not claim GST/TDS compliance, payment-gateway support or a mobile app in Phase 1.

## 1. Executive summary

RBMTutorHire is a managed marketplace that connects schools with vetted teachers. A teacher pays the commission; a school pays INR 0. The platform owns the pipeline, trust state, commission and invoice lifecycle, and asynchronous WhatsApp/email/in-app notifications.

Phase 1 is one Next.js web application, one Express API on a single AWS EC2 instance in Mumbai, AWS RDS PostgreSQL and application-owned authentication, one private S3 bucket, Resend for email, Meta WhatsApp Cloud API, and PostgreSQL-backed background work. There is no Redis, no external broker, no real-time channel and no mobile app.

### 1.1 Stack at a glance

| Layer | Choice |
| --- | --- |
| Language | TypeScript |
| Runtime | Node.js 24 LTS |
| Web | Next.js App Router, React, TanStack Query |
| UI | Tailwind CSS, shadcn/ui, React Hook Form, Zod |
| API | Express 5 |
| Data access | Prisma Client |
| Schema and migrations | Prisma Migrate plus committed SQL for objects Prisma cannot express |
| Database | AWS RDS PostgreSQL, Mumbai (`ap-south-1`) |
| Auth | Custom email/password auth: Argon2id, JWT access tokens, rotating refresh sessions, email verification, password reset |
| Object storage | AWS S3, Mumbai region, private bucket, presigned URLs |
| Email | Resend for all transactional email, including auth verification, reset and invite emails through the outbox |
| WhatsApp | Meta WhatsApp Cloud API |
| Notifications | Postgres transactional outbox drained in the API process |
| Jobs | systemd timers on EC2 calling protected internal endpoints |
| Web hosting | Vercel Pro |
| API hosting | One EC2 instance in `ap-south-1`, systemd, Caddy |
| CI/CD | GitHub Actions, AWS OIDC, SSM deployment, Vercel Git integration |
| Tests | Vitest, Supertest, Playwright, k6 |
| Observability | Pino, Sentry, CloudWatch Logs and alarms |
| Repository | Turborepo monorepo with pnpm |
| Launch budget | Under USD 200/month |

### 1.2 Non-negotiable outcomes

- All 156 live operations in `docs/API.md` are implemented with the documented guard order and error registry; endpoint 23 is reserved.
- The teacher-paid commission lifecycle is correct and idempotent.
- A school never sees a teacher identity before `joined`, never sees documents, strikes, agreements or money columns, and never pays a commission.
- Authentication credentials live only in the application database. Passwords are Argon2id hashes; sessions are server-side `auth_sessions` rows.
- WhatsApp and email delivery never block or fail a business transaction.
- Production data at rest lives in India: EC2, RDS and S3 in Mumbai.
- The launch remains operationally simple enough for a small team.

### 1.3 What changed from `SYSTEM_ARCHITECTURE.md` v1.1

| Topic | v1.1 | This blueprint |
| --- | --- | --- |
| Backend framework | Open, NestJS recommended | Express 5, decided 2026-11-23 |
| Database | Supabase Postgres | AWS RDS PostgreSQL in Mumbai |
| Auth | Supabase Auth | Custom auth: Argon2id, JWT and rotating refresh sessions |
| Schema authority | SQL v9 wins | Prisma Migrate owns go-forward schema; v9 becomes the baseline |
| API host | Render or EC2 | EC2 in Mumbai, single instance |
| Region | Not fixed | Data at rest and compute in India |
| Runtime | Node, version unstated | Node.js 24 LTS and TypeScript |
| Repository | Not specified | Turborepo monorepo with pnpm |
| Frontend data | Custom client layer | TanStack Query over a typed API client |
| UI stack | Not specified | Tailwind, shadcn/ui, React Hook Form, Zod |
| Tests | Strategy only | Vitest, Supertest, Playwright, k6 |
| Observability | Strategy only | Pino, Sentry, CloudWatch |
| Notification drain | D9 open | In-process drain plus internal job endpoints |
| Deployment | Render Cron and Git deploy | systemd timers, GitHub Actions, AWS OIDC and SSM |
| Old architecture doc | Authoritative | Superseded 2026-11-24 |

### 1.4 What does not change

- The API contract, 157 endpoint ids (156 live) and 101-code error registry; 97 codes are active.
- The 46-table target data model and its money invariants (27 baseline tables plus auth, legal, onboarding, exact-pair, school-verification, admin-master, notification-channel-settings, email-delivery-settings, requirement-master-option, notification-read-state and admin-rbac-audit tables).
- Custom auth as the only credential store; no Supabase.
- The Postgres outbox and the no-Redis Phase 1 constraint.
- Private S3 documents and images.
- The school scope rule, local ban with session revocation, and teacher-paid commission.
- No school-facing money surface.
- No real-time features in Phase 1.

## 2. Scope, constraints and assumptions

### 2.1 In scope

- Teacher, school and admin web panels.
- Registration, custom email verification, email/password sign-in, refresh, sign-out, password reset, WhatsApp mobile verification.
- Teacher profile wizard, documents, master data and commission agreement acceptance.
- School profile and requirements.
- Admin teacher approval, rejection, strikes and local ban with session revocation.
- Sourcing, teacher response, interview scheduling and school pipeline.
- Commission eligibility, confirmation, invoicing, payment and cancellation.
- Notification templates, outbox delivery, role channel settings, WhatsApp webhook and email-only manual retry.
- Daily and hourly internal jobs.
- Admin operational surfaces required by `docs/ADMIN_SOP.md`.
- Production deployment, backups, monitoring, runbooks and CI/CD.

### 2.2 Out of scope for Phase 1

- Native mobile apps.
- Real-time chat, WebSockets or server-sent events.
- Redis, BullMQ or an external message broker.
- Payment-gateway integration.
- GST/TDS-compliant tax invoicing. Decision D2 remains open.
- AI matching or automatic shortlisting.
- Interview calendar sync.
- Multi-city UI. The schema supports it; launch is Delhi NCR.
- Student, attendance, exam, fee or parent management.
- Ratings, referrals, payroll or benefits.
- Public teacher marketplace browsing.
- A teacher-deletion endpoint. Soft delete is an operator/database action only.

### 2.3 Constraints and priority order

| Constraint | Position |
| --- | --- |
| Security, money correctness and PII protection | First. Never traded for speed. |
| Contract correctness | Second. The API and schema contracts win. |
| Launch date | Third. 10-14 weeks. |
| Cost | Fourth. Under USD 200/month. |
| Scale | Fifth. Design for 0-10k users; grow when measured. |

The chosen posture is a balanced phased approach: ship the MVP quickly, harden auth, money and PII from day one, and defer scale work until measurements justify it.

### 2.4 Assumptions

- The team is 1-3 engineers with part-time product and design support.
- The workspace starts from documentation, not an existing implementation.
- An AWS account, a domain, an RDS PostgreSQL instance and a Meta business account are available.
- RDS PostgreSQL is used in production; staging uses a separate database instance or schema with no production PII.
- Resend is used for all transactional email, including auth email through the outbox.
- The launch is India-first and English-first.
- No production PII is copied into staging.

## 3. Architecture principles

1. **The database is the source of truth.** Application state, money state and audit evidence live in Postgres. Logs are diagnostic, not the system of record.
2. **The API is the only writer.** The browser never writes application tables. No PostgREST or direct client database access exists.
3. **Custom auth owns credentials.** The API verifies access JWTs, manages refresh sessions and owns sign-in, refresh, password reset and email verification.
4. **One API deployable.** The API process serves HTTP, drains the notification outbox and exposes internal job endpoints.
5. **No in-memory business state.** OTPs, OTP limit evidence and notifications are in Postgres. The general HTTP rate limiter is in-memory, is not a security boundary and must move to shared storage before a second instance. In-memory data must not be load-bearing.
6. **No external queue in Phase 1.** A pending `notification_logs` row is the queue. A partial index is the claim path.
7. **Money is database-guarded.** Unique constraints, generated columns and named `CHECK` constraints enforce the important invariants. Application code produces the correct 4xx before the database is reached.
8. **Field minimisation is enforced in queries.** School-facing repository functions physically cannot select documents, strikes, agreements or money columns.
9. **404 before 403 for invisible resources.** A caller cannot use an id as an enumeration oracle.
10. **Provider calls are outside transactions.** S3, Meta and Resend calls never run inside a database transaction. Auth email is an outbox row, not a synchronous provider call.
11. **The error registry is closed.** Handlers use known codes. No `422`; validation is `400 VALIDATION_ERROR`. A `500` never leaks a stack, SQL, path, constraint name or provider body.
12. **Boring technology wins.** Use managed services where they reduce operational load. Add infrastructure only when a measured threshold is crossed.

## 4. System context

### 4.1 Actors

| Actor | Capabilities |
| --- | --- |
| Teacher | Register, verify mobile, complete profile, accept terms, respond to requests, attend interviews, view commissions and invoices, read notifications |
| School | Register, complete profile, create requirements, review shared candidates, schedule interviews, select, reject, mark joined, message admin/teacher |
| Admin | Approve/reject teachers, record strikes, ban/unban, verify/block schools, source and send requests, manage pipeline, commissions, invoices, templates, notification channel settings and the redacted delivery log/email retry |
| Scheduler | Calls protected internal job endpoints on a schedule |
| Provider | AWS, S3, Resend, Meta and Sentry callbacks or APIs |

### 4.2 External systems

| System | Purpose | Failure behaviour |
| --- | --- | --- |
| Custom auth | Credentials, email verification, access JWT, refresh sessions | Internal to the API and Postgres. A failure is `500 INTERNAL_ERROR` or a registered 4xx; there is no auth provider to call. |
| AWS RDS PostgreSQL | All application state | API returns `500 INTERNAL_ERROR` with a request id. No silent fallback. |
| AWS S3 | Private documents and images | Presign is local and fails as `500 INTERNAL_ERROR`; object operations are client-side. No endpoint proxies file bytes. |
| Resend | All transactional email, including auth verification, reset and invite | Notification row goes to `failed`; no automatic alternate-channel fallback; the business action still commits. |
| Meta WhatsApp Cloud API | WhatsApp OTP and notifications, inbound replies, status callbacks | Non-approved or disabled-channel row is skipped/cancelled before the call; provider failure becomes `failed` with retries only on the same row/channel, no automatic email fallback. |
| Sentry | Error tracking | Loss of Sentry does not affect requests. |
| CloudWatch | Logs, metrics and alarms | Loss of shipping does not affect requests; alerting degrades. |

### 4.3 Context diagram

```text
Teacher / School / Admin
        |
        | HTTPS
        v
+-----------------------------+
| Vercel                      |
| Next.js web application     |
| app.rbmtutorhire.com        |
+--------------+--------------+
               |
               | HTTPS + Bearer JWT
               v
+-----------------------------+          +---------------------------+
| AWS EC2, ap-south-1         |          | AWS RDS PostgreSQL        |
| Caddy -> Express API        |--------->| Mumbai, private subnet    |
| /v1/*, /whatsapp/webhook    |          | app state + auth tables   |
| in-process outbox drain     |          +---------------------------+
| systemd timers              |
+----+-----------+------------+
     |           |
     |           +----------------------> Resend (email)
     |
     +----------------------------------> Meta WhatsApp Cloud API
     |
     +----------------------------------> AWS S3, private bucket
     |
     +----------------------------------> Sentry, CloudWatch
```

## 5. Runtime topology

### 5.1 Deployables

| Deployable | Host | Shape |
| --- | --- | --- |
| Web application | Vercel Pro | Next.js App Router, one origin, panels under `/auth`, `/teacher`, `/school`, `/admin` |
| API service | EC2, `ap-south-1` | Express 5, stateless HTTP, Prisma, in-process notification drain |
| Scheduler | EC2 systemd timers | Two timers call protected internal endpoints |
| Database | AWS RDS PostgreSQL, Mumbai | Managed Postgres, encrypted, automated backups |
| Auth | In-process API module | Argon2id, JWT and `auth_sessions`/`auth_tokens` in RDS |
| Object storage | AWS S3, Mumbai | One private bucket per environment |
| Logs and alarms | CloudWatch | EC2 logs, metric filters and alarms |
| Error tracking | Sentry | Backend and frontend projects |

### 5.2 Process model

The API process owns:

- HTTP routing and validation.
- Access JWT verification, refresh-session rotation and local role resolution.
- All business transactions through Prisma.
- The notification outbox drain loop.
- Internal job endpoints used by the timers.
- Health and readiness endpoints.

The process does not own:

- Session state in process memory; refresh sessions are database rows.
- Uploaded file bytes.
- A local queue.
- In-memory OTP state.
- In-memory rate-limit state that must survive a restart or a second instance.

### 5.3 Network path

```text
Browser
  -> HTTPS 443 -> Vercel
  -> HTTPS 443 -> Caddy on EC2
  -> 127.0.0.1:3000 -> Express
  -> RDS PostgreSQL, 5432 inside the VPC
  -> S3, Resend, Meta, Sentry over 443
```

Caddy terminates TLS for `api.rbmtutorhire.com`. The Node process listens only on loopback. Port 22 is closed. Administrative access uses AWS Systems Manager Session Manager.

### 5.4 Trust boundaries

| Boundary | Controls |
| --- | --- |
| Browser to API | HTTPS, access JWT, role lookup, account state, rate limit, CORS, body-size limit |
| Browser to S3 | Short-lived presigned URL only; no AWS credentials in the browser; private bucket |
| API to Postgres | Private credentials, parameterised Prisma queries, transaction boundaries per business action |
| API to providers | HTTPS, secrets from SSM, minimal payloads, no provider body returned to clients |
| Internet to webhook | HMAC signature, raw-body verification, provider-reference and state idempotency, no session |
| Scheduler to API | `X-Internal-Token`, endpoint not routable from browser panels |
| GitHub Actions to AWS | OIDC role, no long-lived AWS keys, SSM command scoped to the instance |

### 5.5 Environments

| Environment | Web | API | Database | Storage | Providers |
| --- | --- | --- | --- | --- | --- |
| Local | `next dev` | `tsx watch` | PostgreSQL 17 container | MinIO | Mailpit, mocked WhatsApp |
| Staging | Vercel preview or staging domain | Small EC2 in Mumbai | RDS PostgreSQL, separate instance | Separate S3 bucket | Resend staging, Meta test numbers |
| Production | Vercel production | Production EC2 in Mumbai | RDS PostgreSQL, Mumbai | Production S3 bucket | Live Resend and Meta |

Every environment has its own credentials, bucket, database and provider configuration. Production secrets never reach local, preview or staging.

### 5.6 Availability posture

Phase 1 runs one API instance and one database. The target is 99.5% internal availability, with a 99% minimum expectation. This is a single-AZ design. Recovery relies on fast redeploy, managed database backups and S3 versioning, not automatic failover.

Phase 2 adds a second instance and a load balancer only after measured need.

## 6. Technology decisions

### 6.1 Decision register

| ID | Decision | Status | Consequence |
| --- | --- | --- | --- |
| D1 | Express 5 backend | Decided 2026-11-23 | Manual middleware chain and one terminal error middleware |
| A12 | In-process general rate limiter | Decided for Phase 1 | Works on one instance; must move to shared storage before horizontal scaling |
| D9 | In-process drain plus internal job endpoints | Decided | One API deployable; cron and HTTP share one drain implementation |
| D2 | GST/TDS and `tax_treatment` | Open | First real invoice is a billing record, not a tax invoice |
| D10 | Whether the INR 6,000 floor is capped | Open | Floor is in force; no cap is implemented |
| A1 | Prisma Migrate owns go-forward schema | Transition | v9 becomes baseline migration; Prisma and SQL migrations must stay in sync |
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
| A13 | Custom auth on AWS RDS PostgreSQL | Decided 2026-11-30 | Argon2id passwords, 15-minute HS256 access JWT, 30-day rotating refresh sessions; no Supabase |

### 6.2 Why Express

Express 5 is the owner decision. It keeps the runtime small and makes the request pipeline explicit. The cost is that guard order, envelope handling and error mapping are written and tested by us rather than supplied by a framework.

Mitigations:

- One named middleware chain per route group.
- One terminal error middleware.
- One error factory backed by the registry.
- Table-driven tests that prove the first failing guard wins.
- No business logic in middleware.

### 6.3 Why Prisma

Prisma provides typed data access, explicit `select` projections and a migration workflow that a small team can operate. The contract requires explicit column lists and database-level constraints, so Prisma is used as a query layer, not as a place to hide SQL.

Rules:

- Prisma Client is used only inside repository modules.
- Complex reports and named-constraint-sensitive writes use `Prisma.sql` tagged raw queries.
- `include` is not used for school-facing or teacher-facing projections.
- `$queryRawUnsafe` and `$executeRawUnsafe` are prohibited.
- No Prisma call exists in a domain function or a controller.
- Prisma does not replace database constraints.
- Prisma Migrate owns migration history. Hand-written SQL migrations own `CHECK` constraints, generated columns, partial indexes and expression indexes.
- Prisma Client and the Prisma CLI used for migrations are generated or installed with the `linux-arm64-openssl-3.0.x` target for the EC2 runtime. The artifact is smoke-tested on the same architecture. Do not rely on an x64 laptop or runner producing the deployable engine.

### 6.4 Why EC2 in Mumbai

The data residency decision requires production data at rest in India, and the team wants compute there too. EC2 in `ap-south-1` provides that control at a predictable cost.

The trade-off is operational: patching, process supervision, TLS, deployment, backups and monitoring are ours. This blueprint keeps that surface small with one instance, systemd, Caddy and SSM.

## 7. Repository and delivery layout

### 7.1 Monorepo

```text
rbm/
  apps/
    web/                  Next.js App Router application
    api/                  Express API
      prisma/
        schema.prisma
        migrations/
  packages/
    contracts/            Shared Zod schemas, API types and error codes
    config/               Shared TypeScript, ESLint and Tailwind config
  infra/
    ec2/                  Bootstrap, Caddy, systemd and timer units
    scripts/              Deploy, backup and smoke-test scripts
  docs/
  pnpm-workspace.yaml
  turbo.json
  package.json
```

### 7.2 Package boundaries

| Package | May import | Must not import |
| --- | --- | --- |
| `apps/web` | `packages/contracts`, `packages/config` | API server code, Prisma client, server secrets |
| `apps/api` | `packages/contracts`, `packages/config`, Prisma client | Web components, browser APIs |
| `packages/contracts` | Zod and pure TypeScript | Database, Express, React, AWS SDK |
| `packages/config` | Tooling only | Application code |

`packages/contracts` holds request schemas, response types, error-code enums and shared constants. It must not hold secrets, database queries or server-only logic.

### 7.3 Working conventions

- Trunk-based development with short-lived branches.
- Pull request required for `main`.
- Squash merge.
- `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build` must pass before merge.
- Generated Prisma client is not committed.
- Migration SQL is reviewed like application code.
- No direct production database edits. Every schema change is a migration.

## 8. Frontend architecture

### 8.1 Application shape

Next.js App Router with four route areas:

| Area | Purpose | Rendering |
| --- | --- | --- |
| `/auth` | Register, sign in, verify email, verify mobile, forgot/reset password, admin invite accept | Client components for forms; static shell |
| `/teacher` | Dashboard, requests, interviews, commissions, invoices, profile, documents, agreement, notifications | Authenticated client panels |
| `/school` | Dashboard, requirements, pipeline, candidate detail, messages | Authenticated client panels, desktop-first |
| `/admin` | Approvals, schools, sourcing, pipeline, commissions, invoices, templates, notification settings and delivery failures | Authenticated client panels, desktop-first |

The API is a separate origin. The web app never imports API server code.

### 8.2 Authentication and route guards

- The web app calls the API's auth endpoints; no auth SDK or database client runs in the browser.
- Access token: 15-minute JWT held in memory, never `localStorage` or a non-httpOnly cookie.
- Refresh token: opaque, httpOnly `rbm_refresh` cookie scoped to `/v1/auth`; the browser never reads it.
- Fetch calls use `credentials: 'include'` for auth endpoints and `Authorization: Bearer <access token>` for protected calls.
- A client route guard redirects unauthenticated users to `/auth`; the API remains the authority.
- A `401 AUTH_INVALID` or `AUTH_EXPIRED` triggers one `POST /v1/auth/refresh`, then a retry; a failed refresh signs the user out.
- On a cold load, the client calls refresh once to recover the access token, then calls `GET /v1/auth/session`.
- Admin navigation, dashboard tiles and action buttons are derived from the live `admin.permissions` and `admin.capabilities` returned by `GET /v1/auth/session`, never from JWT claims or hardcoded role labels. A `403 PASSWORD_CHANGE_REQUIRED` sends an admin to the forced password-change screen; `403 FORBIDDEN` renders a permission-denied state.
- No database URL, JWT secret or provider secret is present in any `NEXT_PUBLIC_*` variable.

### 8.3 API client

One typed client in `apps/web/lib/api-client.ts`.

- Wraps `fetch`.
- Adds the bearer token.
- Unwraps `{ success, data }`.
- Converts `{ success: false, error }` into a typed `ApiError`.
- Carries `code`, `message`, `fields`, `details` and `request_id`.
- Retries only idempotent reads, once.
- Never retries a write automatically.
- Enforces the maximum `limit` of 200.
- Shows the request id for `500` and `502`.
- Branches on `code`, never on `message`.

### 8.4 Server state

TanStack Query owns server state.

- Lists fetch on mount.
- Lists refetch on window focus.
- Mutations invalidate the affected query keys.
- No Redux or global application store.
- Local component state handles UI-only concerns.
- Countdowns are computed from server timestamps; the server remains authoritative.
- Money, commission eligibility, invoice numbers and short codes are rendered exactly as returned.

Polling is limited to notifications and time-sensitive lists. There is no real-time channel.

### 8.5 Forms and validation

- React Hook Form for form state.
- Zod resolvers for validation.
- Request schemas come from `packages/contracts`.
- Client validation improves UX; the API validates again.
- Server `fields[]` entries map back to form fields.
- A `409` is shown as a state conflict, not as a generic error.
- A `500` or `502` shows the request id and a retry path.

### 8.6 UI system

- Tailwind CSS for layout and tokens.
- shadcn/ui for accessible primitives.
- Lucide icons.
- Mobile-first teacher flows.
- Desktop-first school and admin flows.
- WCAG 2.1 AA target: labels, keyboard access, focus states, contrast and error announcements.
- No custom design system in Phase 1.

### 8.7 File upload

1. Client requests a presigned upload URL from API 5.5.
2. Client `PUT`s the file directly to S3.
3. Client records the returned `storage_key` through API 5.6.
4. The API never proxies file bytes.
5. The bucket is private. The browser never receives AWS credentials.
6. The presigned URL expires quickly and is scoped to one object key.

### 8.8 Frontend security

- No `dangerouslySetInnerHTML` for user content.
- Terms text is displayed as text, not injected HTML.
- API errors are rendered as text.
- Access tokens are held in memory; refresh tokens are httpOnly cookies. Neither is logged.
- Sentry is configured to scrub tokens and personal data.
- Source maps are uploaded to Sentry, not served publicly.
- The web app sets a restrictive Content Security Policy at the Vercel layer.

## 9. Backend architecture

### 9.1 Runtime

- Node.js 24 LTS.
- Express 5.
- TypeScript with strict mode.
- Caddy terminates TLS and proxies to `127.0.0.1:3000`.
- systemd supervises the process.
- No Docker or container orchestration in Phase 1.

### 9.2 Layers

```text
transport        routes, middleware, validation, serialisation
guards           ordered named checks; no business writes
application      use cases; one method per business action
domain           pure rules, money math, state transitions
repositories     Prisma and tagged SQL; no provider calls
infrastructure   auth crypto/session, S3, Resend, Meta, drain, jobs, config, logging
```

Rules:

- Domain and repositories never import transport.
- No SQL or Prisma above the repository layer.
- Only application services own transaction boundaries.
- Only infrastructure clients call external providers.
- A module reads another module through its application service, not by writing its tables.

### 9.3 Request pipeline

Every protected request runs the same order:

1. Request id and structured logging.
2. Security headers, CORS and body-size limit.
3. Access JWT verification.
4. Local `users` lookup by the JWT `sub`; for admin tokens also verify JWT `av` equals live `users.access_version` and member is active/not invited/revoked (`401 AUTH_INVALID` when stale).
5. Account-state and email-verification check, forced-password-change check (`403 PASSWORD_CHANGE_REQUIRED`), then role check.
6. Admin access check: live role row + page permission or fixed capability (`team_access`, `audit_log`), then resource visibility and ownership check (pending-only admins see non-pending teachers as `404 NOT_FOUND`).
7. Business gates: school approval, teacher approval, agreement, requirement open, school block, teacher ban/deletion.
8. Request validation.
9. State-transition and money checks.
10. Transactional write plus notification enqueue.
11. Response envelope.
12. Terminal error middleware on any failure.

Gates run before body validation. A refused send creates no row, mints no short code and increments no counter.

### 9.4 Middleware chain

The API uses named middleware in an explicit order per route group.

| Middleware | Responsibility |
| --- | --- |
| `requestId` | Generates or accepts a request id, sets `X-Request-Id`, seeds the logger |
| `httpLogger` | Pino HTTP log with route, method, role, status and duration |
| `securityHeaders` | Helmet headers |
| `cors` | Allows only the configured web origins, with credentials; never `*` |
| `jsonBody` | JSON parser with a 1 MB limit |
| `rawWebhookBody` | Raw body for the WhatsApp webhook only |
| `authenticate` | Verifies the access JWT |
| `loadUser` | Loads the local `users` row and verifies admin `av` against `access_version` |
| `requireAdmin` / `requireCapability` | Admin member/suspension/forced-password checks plus live page-permission or fixed-capability check (`team_access`, `audit_log`) |
| `adminAudit` | After-response admin mutation fallback audit, excluding `/v1/auth/*`, `/v1/notifications/*`, `/v1/admin/audit-logs`; explicit service audits mark the request handled |
| `requestContext` | Async-local request metadata (`request_id`, actor, IP, audit id) used by audit and invite notifications |
| `requireRole` | Fixed role/capability check for teacher, school and admin routes |
| `requireVisible` | Ownership and scope check |
| `requireGate` | Named business gate |
| `validate` | Zod validation and `fields[]` mapping |
| `handler` | Controller to application service |
| `errorHandler` | Single terminal error mapper |

There is one error middleware. There is no per-route ad hoc error response.

### 9.5 Error handling

- `AppError` carries a registry code, HTTP status, safe message and optional details.
- The error factory accepts only registered codes.
- Prisma and provider errors are normalised before they reach the error middleware.
- Unknown errors become `500 INTERNAL_ERROR` with a generic message and request id.
- A named database constraint violation maps to the documented 4xx, never a leaked constraint name.
- `details` is emitted only for `INVOICE_EXISTS`.
- No stack, SQL, path, constraint name or provider body reaches a client.

### 9.6 Validation

- Zod schemas live in `packages/contracts`.
- The API validates after guard checks.
- `fields[]` uses JSON paths.
- Unknown fields are rejected.
- Query and path parameters are validated with the same discipline as bodies.
- No coercion that changes money, dates or ids silently.

### 9.7 Transactions

- One application service call owns one transaction.
- No network call runs inside a transaction.
- Invoice creation, counter claim and commission update share one transaction.
- Commission cancellation and invoice auto-cancellation share one transaction.
- Mark-joined and commission creation share one transaction.
- Notification enqueue is inside the business transaction; provider delivery is outside it.
- Transaction isolation defaults to Read Committed. Counter and state transitions use atomic SQL or row locks where required.

### 9.8 Idempotency

There is no generic idempotency-key table. Idempotency is expressed through business keys and constraints.

| Operation | Mechanism |
| --- | --- |
| Register | Duplicate email or mobile returns `409 ALREADY_EXISTS` |
| Refresh | One-time rotation; reuse revokes the session family |
| Logout | Idempotent `204` and clears the cookie |
| Send request | At most one row per requirement and teacher for its lifetime; any repeat, including rejected or expired, returns `409 ALREADY_REQUESTED` and rows are never reused |
| Teacher response | State transition only once |
| Mark joined | One commission per requirement and teacher |
| Create invoice | One active invoice per commission; repeat returns the existing invoice |
| Notification send | Unique per-send `entity_ref` |
| Job run | State predicates make a second run a no-op |

A retry must never claim a second invoice number, create a second commission or send a second notification for the same send key.

### 9.9 Module map

| Module | Owns |
| --- | --- |
| `auth` | `users`, `auth_sessions`, `auth_tokens`, register/login/refresh/logout, email verification, password reset, invites, ban, forced first-login password change |
| `admin-rbac` | `admin_roles`, `admin_role_permissions`, `admin_audit_logs`, Team & Access member/role lifecycle, live page/capability guards, Owner bootstrap |
| `admin-audit` | Append-only admin audit service, redaction, paginated audit reads, 2-year retention purge |
| `admin-messages` | Shared admin inbox reads, filter/search, explicit thread mark-seen and seen audit |
| `profile` | `teachers`, `schools`, profile joins |
| `documents` | `teacher_documents`, S3 keys |
| `master-data` | States, districts, subjects, classes, qualifications, mappings |
| `agreements` | Terms, acceptances, platform settings |
| `requirements` | School requirements |
| `teacher-admin` | Teacher approval, rejection, strikes |
| `sourcing` | Teacher requests, responses, interviews |
| `pipeline` | School pipeline, transitions, mark joined |
| `messaging` | Threads and seen state |
| `commissions` | Commission eligibility and lifecycle |
| `invoices` | Invoice numbering, issue, cancel, mark paid |
| `notifications` | Templates, logs, outbox drain |
| `otp` | WhatsApp OTP request and verification |
| `jobs` | Daily and hourly protected jobs |
| `webhooks` | Meta verification and inbound events |
| `platform` | Envelope, errors, request id, logging, rate limit, health |

### 9.10 Data-access rules

- Prisma only in repositories.
- Explicit `select` in every query.
- No `include` for external projections.
- School-facing projections are separate functions with an explicit allowlist.
- `Prisma.sql` tagged raw queries for complex joins, counters and row locks.
- No unsafe raw query APIs.
- `NUMERIC` for money; no floating-point money.
- Dates and timestamps are returned in the contract format.
- Generated columns are read-only.
- Every write checks the affected row count or relies on a unique constraint.

### 9.11 Graceful shutdown

On `SIGTERM`:

1. Stop accepting new connections.
2. Stop the drain timer.
3. Wait for in-flight requests and the current drain batch.
4. Close the Prisma connection.
5. Exit.

The systemd unit restarts on failure but not on a clean shutdown.

### 9.12 Health endpoints

| Endpoint | Purpose | Access |
| --- | --- | --- |
| `GET /healthz` | Liveness; process and event loop | Public, no secrets |
| `GET /v1/internal/health` | Readiness; database reachable, last daily run, oldest pending notification | Internal token |

The readiness response uses the success envelope. It does not expose secrets or stack traces.

## 10. Data architecture

### 10.1 Shape

Phase 1 has 46 tables at the current target: 27 baseline plus auth, legal, onboarding, exact-pair, school-verification, admin-master, `notification_channel_settings`, `email_delivery_settings`, pipeline-gap, requirement-option, notification-read-state and admin-rbac-audit tables (`admin_roles`, `admin_role_permissions`, `admin_audit_logs`). `0003_auth_templates` adds the three auth email rows, `0008_onboarding_improvements` adds the approval-result rows, school verification adds submission/contact rows, the admin-master migration seeds boards and school types, the school-interview-response migration adds its two template rows, the notification-management migration adds `locked_until`/indexes and nine role-channel settings, and `20261223090000_email_delivery_settings` adds the global email provider singleton:

- Identity and auth: `users`, `auth_sessions`, `auth_tokens`, `auth_rate_events`.
- Legal: `legal_documents`, `user_consents`.
- Teacher profile: `teachers`, districts, subjects, classes, qualifications, documents, verification history, strikes.
- School: `schools`, `school_documents`, `school_verification_history`.
- Reference: `boards`, `school_types`, `states`, `districts`, `subjects`, `classes`, `qualifications`, `class_subjects`.
- Demand: `requirements`.
- Pipeline: `requirement_teachers`.
- Messaging: `messages`.
- OTP: `otp_logs`.
- Notifications: templates, logs, `notification_channel_settings` and `email_delivery_settings`.
- Admin access and audit: `admin_roles`, `admin_role_permissions`, `admin_audit_logs`; admin columns on `users` (`full_name`, `admin_role_id`, `member_status`, `must_change_password`, `access_version`, `revoked_at`).
- Onboarding analytics: `onboarding_events`.
- Money: `commissions`, `invoices`, `invoice_number_counters`.
- Agreements and settings: acceptance and platform settings.
- Master data: states, districts, subjects, classes, mappings, qualifications.

`docs/SCHEMA.md` is the column reference. `stage_history` is synthesised from surviving timestamps; there is no pipeline-history table.

### 10.2 Schema transition

The transition is a planned cutover, not an ad hoc `db push`.

1. Freeze schema changes and tag the v9 SQL baseline.
2. Create a clean local PostgreSQL database from v9.
3. Introspect the database to produce the initial `schema.prisma`.
4. Review model names, column mappings, relations and unsupported fields.
5. Commit the v9 SQL as `0001_baseline` and mark it applied in each environment.
6. Use `prisma migrate dev --create-only` for new changes.
7. Hand-edit the generated migration for `CHECK`, generated columns, partial indexes and expression indexes.
8. Apply with `prisma migrate deploy`.
9. Apply the pre-launch hardening migration for S-07 in 25.3; S-08 is included in the notification-management migration.
10. The API and schema pins were updated on approval (2026-11-24).

The baseline migration is the only migration that is marked applied without being generated by Prisma.

### 10.3 Objects Prisma does not model

These remain in committed SQL migrations and are treated as part of the schema:

- Named `CHECK` constraints, including money and approval rules.
- `commission_eligible` generated column.
- Partial unique indexes, including one active invoice per commission.
- Partial indexes for pending notifications and approval states.
- Expression and filtered indexes.
- The `platform_settings` singleton check.
- Named constraints and indexes that Prisma does not generate.

Prisma schema drift is not the only drift that matters. The migration SQL and the database must also match.

### 10.4 Prisma rules

- `select` is mandatory for application projections.
- School-facing reads use dedicated functions, not shared models with post-serialisation filtering.
- `include` is allowed only inside a module when the full relation is part of the internal use case.
- `$transaction` is used for multi-write business actions.
- Raw SQL uses `Prisma.sql`; values are parameterised.
- No queries in controllers or domain functions.
- No lazy relation access that triggers N+1 queries in a list.
- Every list query has a stable sort and a bounded limit.

### 10.5 Connection management

- Runtime connects to RDS PostgreSQL over the private VPC network.
- Migrations use a direct connection from CI or the instance.
- The API uses one Prisma client per process with a bounded pool.
- No PgBouncer layer is required on one instance; add RDS Proxy only when connection measurements justify it.
- Pool size is bounded and monitored.
- No serverless connection explosion exists because the API is a long-lived process.
- Long transactions are avoided; provider calls are outside transactions.

### 10.6 Database error mapping

| Database event | Contract response |
| --- | --- |
| Unique business key | `409` with the specific registered code |
| `uq_users_email_lower` / `users_email_key` | 4.1 duplicate email or mobile is `409 ALREADY_EXISTS` |
| `auth_sessions_refresh_hash_key` / `auth_tokens_token_hash_key` | Hash collision is `500`; a used token is `400 AUTH_TOKEN_INVALID` |
| `chk_acceptance_rate_band` | API 5.22 `400 COMMISSION_RATE_MISMATCH`; API 8.21 `400 COMMISSION_RANGE`; a bypass is `500` |
| `chk_no_pay_without_first_salary` | API 9.14 pre-check `409 INVALID_COMMISSION_TRANSITION`; a direct violation is `500` |
| `chk_cancelled_before_first_salary_owes_nothing` | API 9.16 pre-check `409 INVOICE_EXISTS`; a direct violation is `500` |
| `chk_invoice_number_format` | `500 INTERNAL_ERROR`; system-generated value is wrong |
| `chk_invoice_paid_requires_verification` | API 9.14 pre-check `400 VALIDATION_ERROR`; a direct violation is `500` |
| `uq_invoice_active_per_commission` | Existing invoice `200`, or `409 INVOICE_ALREADY_EXISTS` |
| `uq_notification_idempotency` | Ignore duplicate; worker retry is a no-op |
| Foreign key refusal | `409` or `400` according to the operation; never a leaked constraint |
| Unexpected constraint or connection failure | `500 INTERNAL_ERROR` with a request id |

These rows describe the application-level mapping. A raw constraint violation that bypasses the pre-check is a service bug and becomes `500 INTERNAL_ERROR`; the database is the last line of defence, not the first.

Prisma wrappers are normalised in the repository layer so the error middleware sees domain errors, not raw Prisma errors.

### 10.7 Database exposure and row-level security

There is no PostgREST, no anon key and no browser database client. The browser uses the API only.

Required controls:

- No direct database credentials in the web app or any `NEXT_PUBLIC_*` variable.
- The API uses a dedicated server-only database role; Prisma is the only data path.
- RDS is in a private subnet; the security group accepts 5432 only from the API instance and controlled operators.
- RLS is not relied on in Phase 1 because there is no direct client data path. Service-layer ownership and projection checks are the enforcement point.
- If a direct-client or BI data path is added later, enable RLS and explicit policies before exposing it.
- No public snapshot, no public database endpoint and no wildcard CORS.

### 10.8 Backups and retention

| Asset | Protection |
| --- | --- |
| AWS RDS PostgreSQL | Automated daily backups, 7-day retention; PITR is O3 and not assumed |
| Additional logical backup | Nightly `pg_dump` to S3, 30-day retention; run through SSM on the instance |
| S3 documents | Versioning, block public access, server-side encryption |
| Application artifacts | S3 versioned deploy bucket |
| Logs | CloudWatch retention of 14 days |
| Source code | GitHub |

Point-in-time recovery is deferred because of cost (O3). The RPO is up to 24 hours. A restore test is part of launch readiness.

### 10.9 Data minimisation

- The school projection never includes documents, strikes, agreements or money columns.
- The teacher projection hides school identity until `joined`.
- Logs mask mobile numbers and exclude OTPs, tokens, terms text, document URLs and provider bodies.
- Sentry scrubs request bodies and auth headers.
- Staging uses synthetic data.

## 11. Identity, auth and authorisation

### 11.1 Credential ownership

| Concern | Owner |
| --- | --- |
| Sign-up, sign-in, email verification, refresh, sign-out, password reset, change password, invite accept | API plus `users`, `auth_sessions` and `auth_tokens` |
| Role, profile state, mobile verification state, account state, ban flags | Application database |
| Admin invite | Admin 4.5 creates an inactive local admin and a 7-day token |
| First admin | One-time operator bootstrap in 11.7, not an HTTP route |
| WhatsApp OTP | API and `otp_logs` |

The API has no external auth provider. It owns the auth routes 1-6 and 94-102 in `docs/API.md` and
is the only writer of credentials and sessions.

### 11.2 Request authentication

1. Verify the access JWT signature, issuer, audience and expiry.
2. Load `users` by the JWT `sub`.
3. Reject a valid token whose row no longer exists as `403 NO_LOCAL_ACCOUNT`.
4. Refuse a suspended account with `403 ACCOUNT_SUSPENDED` and an unverified email with
   `403 EMAIL_NOT_VERIFIED`.
5. For admin tokens, verify JWT `av` equals live `users.access_version`: stale, revoked, invited or
   role-missing sessions return `401 AUTH_INVALID`; an admin with `must_change_password = true`
   gets `403 PASSWORD_CHANGE_REQUIRED` on every admin API except 4.2 session and 4.14
   change-password.
6. Authorise from `users.role` and the live `admin_role_permissions` rows (or fixed capabilities),
   never from the token body or JWT-embedded permissions.
7. Apply route capability, page-permission and resource scope checks.

Access tokens are HS256 JWTs: issuer `rbm-api`, audience `rbm-web`, 15-minute expiry,
`sub = users.id`. Admin tokens also carry `av`, the `users.access_version` at issuance. The signing
secret is at least 32 random bytes in SSM, never in the repository or the browser. Rotation uses a
short overlap window with the previous secret, or forces one sign-in.

Any access-affecting admin change (role change, permission edit, suspend, revoke, password reset,
invite acceptance, Owner backfill) increments `access_version` and revokes active sessions in the
same transaction. Suspension takes effect immediately through the live user lookup and
`access_version`, not after the access token expires.

Refresh tokens are opaque 32-byte values, stored only as SHA-256 hashes in `auth_sessions` and sent
in the `rbm_refresh` cookie. Every refresh rotates the token; presenting a replaced or revoked token
revokes the whole family. There is no JWKS endpoint and no provider introspection call.

### 11.3 Roles

| Role | Access |
| --- | --- |
| Teacher | Own profile, own requests, own messages, own commissions, own invoices, own notifications |
| School | Own profile, own requirements, own pipeline, own messages, own notifications |
| Admin (Owner) | Built-in Owner role; full access; only Owners can assign/manage Owners and edit built-in Admin permissions; multiple Owners allowed with a last-active-Owner guard |
| Admin (role-assigned) | Built-in Admin (all 18 pages plus fixed Team & Access and Audit Log capabilities) or a custom role with a subset of the 18 page keys; one role per member; fixed capabilities `team_access`/`audit_log` are not selectable for custom roles |

Admin permissions are page-level and checked live per request; a page permission also grants the
read-only supporting APIs that page needs. Admin routes never trust client-supplied permissions.
Team & Access and audit/inbox routes are scoped routers so the `/v1/admin` mount guard does not
intercept routes that require different capabilities. `docs/PERMISSIONS.md` v1.14 owns the matrix.

A teacher is requestable only when approved, not banned and not soft-deleted. A school must be
approved before it can receive candidates. A blocked school can read but cannot perform the blocked
writes.

### 11.4 School scope

Every school route resolves the caller's school and checks ownership before returning data. A foreign
resource returns `404 NOT_FOUND`, never `403`, so ids cannot be enumerated.

### 11.5 Ban and session revocation

Ban is local and single-layer:

- `users.account_status = 'suspended'`.
- `teachers.is_banned = TRUE`, `teachers.account_status = 'suspended'`, `teachers.banned_at`.
- Revoke every `auth_sessions` row for the user in the same transaction.

Future logins are refused with `403 ACCOUNT_SUSPENDED`; refresh fails because every family is
revoked. There is no provider call, no partial provider state and no `502`. The current access JWT
expires within 15 minutes at most; a ban never waits for that to block refresh or the next request.

Unban clears `teachers.is_banned` and restores active state, but does not restore revoked sessions.
The user must sign in again. There is no ban-duration field; the account stays suspended until an
admin unbans it.

Admin suspension uses the same immediate-revocation pattern: it sets `users.member_status =
'suspended'` and `account_status = 'suspended'`, increments `access_version`, revokes active
sessions and writes an audit row. Reactivation from `suspended` keeps the password; reactivation
from `revoked` requires an active assigned role, forces `must_change_password = true` and uses a
temporary password set at revoke time.

### 11.6 OTP

- WhatsApp only.
- Six digits.
- Ten-minute expiry.
- Three verification attempts per hour and five per day per mobile.
- Sixty-second resend cooldown.
- Shared limits for request and resend.
- OTP is never logged.
- `otp_logs` is the counter source.
- OTP comparison is timing-safe.

The v9 schema stores the OTP value and has no `created_at`. A required pre-launch S-07 migration adds
`created_at`, replaces the plaintext value with a salted `scrypt` hash, and adds a
`(user_id, created_at)` index. It also adds a `kind` column (`issued` or `verify_attempt`), so the
shared 3/hour and 5/day limits count both resends and verification attempts. Rows are retained for
48 hours for rate evidence and purged by `created_at`; `expires_at` only controls code validity. The
service computes the limits from Postgres, keyed by the local user whose mobile is unique. The deploy
invalidates any outstanding OTPs; they expire within ten minutes.

This closes the OTP rate-limit question recorded as D6 in `docs/API.md`. Until the S-07 migration
ships, OTP rate limits are not reliably enforceable and the feature is not launch-ready. Hashing is
not deferred to Phase 2.

### 11.7 Admin invite, first-admin bootstrap and Owner backfill

There is no public admin registration path. Admins are created through Team & Access (7.15,
endpoints 139-153) or legacy 4.5:

- **Invite mode** creates the local `users` row with `role = 'admin'`, `member_status = 'invited'`,
  `account_status = 'inactive'`, `password_hash = NULL`, the selected active role, and a 7-day
  single-use `admin_invite` token; it enqueues `auth_admin_invite`. Resend (147) cancels the prior
  pending invite token/notification and issues a fresh one. Cancel (148) deletes the unaccepted
  user and pending invite notification rows so email/mobile can be reused.
- **Direct mode** creates an active admin immediately with a temporary password,
  `must_change_password = true`, `access_version = 1`; no email is sent. The member must change
  the password before any admin API works.
- **Accept (4.15)** sets the password, requires `full_name` and unique `mobile` when missing, marks
  the email verified, activates the admin, increments `access_version`, consumes the token and
  audits the acceptance. Duplicate mobile is a field-level precheck (`400 VALIDATION_ERROR`); a
  concurrent collision maps to `409 ALREADY_EXISTS`. An archived assigned role returns
  `409 ROLE_ARCHIVED`.

`20261226100000_admin_rbac_audit` seeds built-in Owner and Admin roles and backfills existing
admins to the built-in Admin role. Owner is then ensured before the API starts listening by
`ensureAdminOwner`, using `ADMIN_OWNER_EMAIL`:

1. Migration/seed creates the Owner role (`00000000-0000-4000-8000-000000000001`) and built-in
   Admin role (`...0002`, all 18 page keys plus fixed capabilities).
2. Existing `role = 'admin'` rows without a role are backfilled to built-in Admin and retain
   access after signing in again.
3. On startup, if no active Owner exists, `ensureAdminOwner` promotes the configured active admin
   email (`ADMIN_OWNER_EMAIL`) to Owner, increments `access_version`, revokes sessions and writes
   `team.owner_backfilled` audit. If `ADMIN_OWNER_EMAIL` is unset or not an active admin, startup
   fails loudly.
4. Operators can run `pnpm --filter @rbm/api admin:assign-owner -- --email <email>` (or use
   `ADMIN_OWNER_EMAIL` as fallback) to assign Owner to an existing active admin. The command
   refuses an unknown or inactive admin and never writes the password or token to logs.

Rollout requires existing admins to sign in again because access tokens now carry `av`. There is
no first-admin password in an environment variable and no unaudited admin insert.

## 12. API contract implementation

### 12.1 Contract surface

`docs/API.md` contains 157 endpoint ids (156 live; 23 reserved) across custom auth, profile and master data, requirements, admin trust, school onboarding and documents, sourcing and messaging, pipeline, commissions and invoices, notifications, channel settings, email delivery settings, Team & Access (139-153), admin audit (154-155), admin inbox (156-157), legal, and internal jobs and health.

Implementation must match:

- Route method and path.
- Role.
- Guard order.
- Request fields and validation.
- Success status and body.
- Error codes and statuses.
- Projections and field minimisation.
- Pagination and idempotency rules.

### 12.2 Envelope

Success:

```json
{
  "success": true,
  "data": {}
}
```

Failure:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "fields": []
  }
}
```

`details` is present only for `INVOICE_EXISTS`. No other code carries structured details.

### 12.3 Error registry

- Canonical catalog: 101 codes total (`packages/contracts/src/error-codes.ts`).
- 97 active, 4 inactive (`AUTH_PROVIDER_ERROR`, `DUPLICATE_INVOICE_NUMBER`, `NOT_VERIFIED`, `PAYOUT_GUARD_BLOCKED`).
- 18 selectable admin page permissions and 2 fixed capabilities (`team_access`, `audit_log`); admin page/capability failures are `403 FORBIDDEN`.
- Business-rule failures are 409. The single active 422 is `MEDIA_TOO_LARGE` for oversized standalone WhatsApp media uploads.
- Validation is `400 VALIDATION_ERROR`.
- `500 INTERNAL_ERROR` is generic.
- Inactive codes are never thrown.
- New codes require a contract change and a catalog/test update.

### 12.4 No public teacher deletion route

There is no HTTP endpoint that sets `teachers.is_deleted`. Soft deletion is an operator/database action. The generic teacher patch must not set deletion fields.

### 12.5 OpenAPI

Phase 1 uses `docs/API.md` as the canonical contract and shared Zod schemas for runtime validation. A generated OpenAPI document is deferred. If external consumers appear, generate it from the same schemas rather than hand-maintaining a second contract.

## 13. Notification architecture

### 13.1 Outbox

A business transaction inserts one or more `notification_logs` rows with `status = 'pending'`. This includes auth verification, reset and invite emails. The transaction commits before any provider call.

The API process drains pending rows on a short interval and through the internal job endpoints. The outbox drain always starts; email provider configuration is resolved at runtime from `email_delivery_settings` with environment fallback rather than disabling the worker. There is no Redis and no external broker.

### 13.2 Drain pass

1. Resolve the global email delivery settings (`email_delivery_settings` plus `EMAIL_FROM`/`RESEND_API_KEY` fallback) and select only the active provider (`resend` or `ses`). If the active provider is not configured, no email provider sender exists for this pass.
2. Claim a bounded batch of pending rows with `FOR UPDATE SKIP LOCKED`, using `locked_until` for lease recovery.
3. Set a short `locked_until` lease on each claimed row and commit the claim.
4. Render the template.
5. Check template activity, role channel settings (`notification_channel_settings`) and channel gates. The five protected keys bypass settings.
6. If the role/channel setting is disabled, set `status = cancelled` with truncated `error_message = 'Channel disabled for role.'`, clear the lease and make no provider call; never create an alternate-channel row.
7. For an email row when the active sender is unavailable, clear the lease and leave the row `pending`; make no provider call and increment no attempt.
8. Send the row's existing channel outside the claim transaction with the active provider only.
9. Update `sent`, `failed` or `cancelled`; stored provider errors are sanitised and truncated.
10. Record the provider reference.
11. Retry provider failure on the same row/channel only; no automatic cross-provider or cross-channel fallback.
12. Clear the lease.

Switching provider changes which provider future claims and manual retries use; it does not create alternate rows or requeue failed rows.

The notification-management migration adds `notification_logs.locked_until`, an index for claimable pending rows, an index on `provider_ref` for webhook callbacks, own-history and admin-list indexes, and `notification_channel_settings` with nine enabled role/channel seed rows, closing S-08. Admin 10.10 reads the redacted delivery log and 10.11 resets one eligible failed/cancelled email row to pending on the same row/channel/template; it never creates a new row.

A crashed process must not leave a row permanently claimed. An expired lease makes the row claimable again without a manual database edit.

### 13.3 Channel rules

| Situation | Behaviour |
| --- | --- |
| Role channel disabled (non-protected key) | Cancel pending row before provider call with `error_message = 'Channel disabled for role.'`; no alternate channel |
| Protected key | Ignore role setting; existing approval/verification gates still apply |
| WhatsApp template not approved | Skip WhatsApp before the provider call; no automatic email fallback |
| Recipient not WhatsApp-verified | Skip WhatsApp; no automatic email fallback |
| Active email provider unconfigured | No provider call; release lease and leave email rows `pending`; no fallback to the other provider |
| Email provider fails | Mark failed; business action stands; same-row email retry is available through 10.11 when prerequisites pass |
| WhatsApp provider fails | Retry with backoff on same row/channel; no automatic email fallback and no admin WhatsApp retry |
| In-app pending | No provider call; history eligibility follows role `in_app` setting unless protected |
| Duplicate send key | Ignore; do not send twice |

### 13.4 Templates

- 25 template keys and 56 seeded rows after `0003_auth_templates`, `0008_onboarding_improvements`, the school-verification migration, the school-interview-response migration and `20261223100000_pipeline_notes_history_notifications`. Admin RBAC, audit and inbox add no template rows.
- 11 WhatsApp, 24 email, 21 in-app. The 3 auth keys are email-only: `auth_verify_email`, `auth_reset_password`, `auth_admin_invite`. The 2 approval-result keys are email + in-app: `teacher_approved`, `teacher_rejected`. The 2 school-verification keys are `admin_school_submitted` (email + in-app) and `school_contact_verify` (email). `school_interview_response` is email + in-app to the school user only. `teacher_selected` and `admin_interview_no_show` are email + in-app.
- WhatsApp starts in `draft` until an admin approves it.
- `teacher_joined_reveal` is the only teacher-facing template allowed to contain the school name.
- `notification_logs.to_address` for `in_app` is the recipient `users.id` as text.
- Template content is seeded and managed by admin endpoints.

### 13.5 Webhook

- `GET /whatsapp/webhook` echoes the Meta challenge against the verify token.
- `POST /whatsapp/webhook` verifies `X-Hub-Signature-256` over the raw body.
- A `YES <code>` reply uses the same response service as the web route; only a row still in `sent` changes, so a duplicate or late reply is acknowledged with `200` and no state change.
- Delivery and status callbacks match `notification_logs.provider_ref`; updates are monotonic, so a late `sent` cannot overwrite `delivered`, a failure after delivery is ignored and a duplicate event is a no-op.
- A valid but unknown event is acknowledged without state change.

Phase 1 does not add a separate webhook event table. Idempotency comes from the provider reference and the guarded state transition. If Meta adds an event type with a non-idempotent side effect, add a dedicated dedupe table by migration.

### 13.6 Failure visibility

- Three or more failures on one template within an hour trigger an admin alert.
- A pending backlog older than the drain window triggers an alert.
- Admin-only 10.10 shows failed and other delivery rows through a redacted projection (id, user_id, role, template_key, channel, status, attempts, error_message, created_at, sent_at, `can_retry`) with server filters status/channel/template_key/role and pagination.
- The projection never returns `to_address`, `payload`, template body or provider bodies.
- Admin-only 10.11 retries one retryable failed/cancelled email row in place (same id/channel/template, reset status/attempts/error/provider_ref/sent_at/leased state, return `can_retry = false`); non-retryable or concurrently requeued rows return `409 NOTIFICATION_NOT_RETRYABLE`.
- There is no bulk retry, no WhatsApp retry and no in-app retry. Automatic provider retries reuse the same send key.

### 13.7 Notification management

- `notification_channel_settings` holds one row per `(role, channel)` for roles `admin`, `teacher`, `school` and channels `email`, `in_app`, `whatsapp`, seeded nine rows all enabled.
- Admin-only `GET /v1/admin/notification-settings` (10.8) returns rows ordered role `admin`, `teacher`, `school`, channel `email`, `in_app`, `whatsapp`. `PUT /v1/admin/notification-settings/{role}` (10.9) requires all three channels exactly once with boolean `is_enabled` and updates one role atomically.
- Protected keys ignore settings: `otp_verification`, `auth_verify_email`, `auth_reset_password`, `auth_admin_invite`, `school_contact_verify`.
- Admin-only 10.10/10.11 own the delivery log and email retry. No per-user or per-template setting or template delete route exists.
- The worker cancels pending rows whose non-protected role/channel is disabled before any provider call and never auto-falls back across channels. A failed/cancelled email row may be manually retried by admin only through 10.11.
- Admin-only 10.12/10.13 own the single global email delivery configuration: provider (`resend` or `ses`), shared From address and encrypted credentials. Reads return masked credentials only; no provider test-send route exists.
- Email delivery settings are resolved per drain; an unconfigured active provider pauses email sends by leaving rows `pending` without failing business actions or falling back to the other provider.

## 14. Scheduled jobs

### 14.1 Scheduler

Two systemd timers on EC2 call protected endpoints:

- Daily at 02:00 IST.
- Hourly at minute 5.

The token is read from the environment file. A missing or wrong token returns `403 FORBIDDEN`.

### 14.2 Daily job

- Expire unanswered `sent` requests after 48 hours.
- Set the 30-day retention state.
- Queue overdue commission reminders.
- Run invoice and commission reconciliation.
- Purge `admin_audit_logs` older than 2 years (`2 * 365 days`) and return `audit_logs_purged`.
- Never auto-confirm a commission.

### 14.3 Hourly job

- Purge OTP rows older than the 48-hour rate-evidence window.
- Drain pending notifications when the process interval is delayed.
- Record job outcome.

### 14.4 Idempotency

Every job run uses state predicates, not a run flag. Running a job twice in a row must be a no-op the second time.

### 14.5 Failure handling

- A failed timer run is logged to journald and CloudWatch.
- A failed daily run leaves the last-success timestamp stale.
- The readiness endpoint exposes the last successful daily run.
- An alarm fires when the daily run is older than expected.

## 15. Object storage

### 15.1 Bucket

One private S3 bucket per environment in Mumbai.

- Block all public access.
- Server-side encryption.
- Versioning enabled.
- CORS limited to the web origin and `PUT` and `GET`.
- Lifecycle rule for incomplete multipart uploads.
- No public bucket policy.
- No CloudFront distribution in Phase 1.

### 15.2 Access

- The API mints short-lived presigned URLs.
- The browser uploads directly to S3.
- The browser downloads through short-lived presigned URLs.
- The API never proxies file bytes.
- The API verifies object existence and metadata before recording a document.
- A `storage_key` is never a public URL.
- Documents and images share the bucket but use separate key prefixes.

### 15.3 Key conventions

```text
teachers/{teacher_id}/documents/{doc_type}/{uuid}
teachers/{teacher_id}/photo/{uuid}
schools/{school_id}/logo/{uuid}
```

Keys are opaque. Authorisation comes from the API, not from the key path.

### 15.4 Limits

- Presigned URL TTL: 10 minutes.
- Maximum upload size: 10 MB per object.
- Allowed document types: the three MVP types in `docs/API.md`.
- Allowed image types: JPEG, PNG and WebP.
- Content type is declared at presign time and checked on record.

No malware scanning exists in Phase 1. Documents are private and accessible only through authorised presigned URLs. Scanning is a Phase 2 hardening item.

## 16. Integrations

### 16.1 Custom auth

- Email/password sign-up and sign-in; email verification is required before login.
- Passwords are Argon2id hashes; 8-128 characters with common-password rejection.
- Access tokens are HS256 JWTs (15 minutes, issuer `rbm-api`, audience `rbm-web`).
- Refresh tokens are 32 random bytes, stored as SHA-256 hashes and rotated on every use.
- Refresh cookie: `rbm_refresh`, `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/v1/auth`.
- Verification, reset and invite emails are outbox rows rendered by the notification worker.
- Admin invite is local; the first admin uses the operator bootstrap in 11.7.
- No Supabase project, GoTrue service, service-role key or JWKS endpoint.

### 16.2 AWS RDS PostgreSQL

- Managed PostgreSQL 17 in `ap-south-1`, private subnet.
- Prisma is the application data path; migrations use a direct connection.
- Bounded connection pool in the API process; no PgBouncer on one instance.
- Automated daily backups with 7-day retention; nightly logical dump to S3.
- No public endpoint; security group allows the API instance and controlled operators only.
- No PostgREST and no direct browser access; RLS is not relied on in Phase 1 because there is no
  client database path.

### 16.3 S3

- Private bucket.
- Presigned upload and download.
- Versioning and encryption.
- IAM role on EC2 grants only the bucket actions the API needs.
- No long-lived AWS keys in application configuration for S3; SES email credentials are admin-managed encrypted database values, not environment config.

### 16.4 Email delivery (Resend or Amazon SES)

- All transactional email, including auth verification, reset and invite, uses one global active provider managed through admin 10.12-10.13: Resend or Amazon SES. There is no automatic provider fallback.
- Auth email is enqueued through the notification outbox; no synchronous auth-provider SMTP path.
- Runtime settings come from singleton `email_delivery_settings`. `from_address` falls back to `EMAIL_FROM`; the Resend key falls back to `RESEND_API_KEY`. SES region/access key/secret have no environment fallback and are stored encrypted. Credentials are encrypted with AES-256-GCM and masked on read.
- Resend call: `POST https://api.resend.com/emails` with `Authorization: Bearer <resolved key>` and JSON `{ from, to, subject, html, reply_to }`; acceptance is HTTP `202`.
- SES call: SESv2 `SendEmailCommand` with the configured region and credentials, `FromEmailAddress`, destination `ToAddresses`, simple HTML subject/body and reply-to when present. Region and credentials must be valid for the selected account.
- If the active provider is unconfigured, no provider call is made and email rows remain `pending`; the business action is unaffected. Provider failure marks the notification failed and never rolls back the business action.
- Verified sending domain/identity with SPF, DKIM and DMARC is an operator prerequisite. No inbound email webhook exists in Phase 1.

### 16.5 Meta WhatsApp Cloud API

- WhatsApp OTP and approved templates.
- The WABA, business number and templates are company-owned. Credentials are a long-lived system-user token, `WHATSAPP_PHONE_NUMBER_ID` and `WHATSAPP_APP_SECRET`.
- Send endpoint: `POST https://graph.facebook.com/v21.0/{phone_number_id}/messages`; keep the Graph API version configurable when Meta retires it.
- Template-based sends only. Free-form messages are allowed only as replies to a user-initiated message; Phase 1 has no free-form outbound path.
- WhatsApp categories are authentication for OTP and utility/transactional for request, interview, joined and warning messages.
- Webhook verification and signature validation.
- Template approval state is stored locally and gates sends.
- Test phone numbers are used in staging.
- Meta approval of the 11 WhatsApp templates is an operations task, not a code task.
- No automatic email fallback; channel rows follow role settings and their gates.
- Until Meta approval, WhatsApp rows are skipped and email/in-app rows continue according to role settings.

### 16.6 Sentry and CloudWatch

- Sentry for exceptions and release tracking.
- CloudWatch for logs, metrics and alarms.
- Pino JSON is the application log format.
- Request ids correlate logs, responses and Sentry events.

## 17. AWS infrastructure

### 17.1 Account and region

- One AWS account for Phase 1, with separate staging and production resources.
- Region: `ap-south-1` Mumbai.
- EC2, S3 and CloudWatch are in Mumbai.
- RDS production is in Mumbai, in a private subnet.
- Vercel serves the web shell and static assets; application data remains in India.

### 17.2 Compute

| Item | Choice |
| --- | --- |
| AMI | Ubuntu 24.04 LTS ARM64 |
| Instance | `t4g.small` for production, `t4g.small` or `t4g.micro` for staging |
| Storage | 20 GB gp3, encrypted |
| Network | Default VPC, public subnet, Elastic IP |
| Inbound | 80 and 443 only |
| SSH | Disabled; use SSM Session Manager |
| Process | systemd service |
| TLS | Caddy with automatic certificates |
| Firewall | Security group plus host firewall |

The instance is horizontally replaceable but not automatically redundant. A second instance is a Phase 2 change.

### 17.3 Instance roles

The EC2 instance role allows:

- Read the deploy artifact bucket.
- Read and write the document bucket.
- Read runtime secrets from SSM Parameter Store.
- Use SSM core.
- Write CloudWatch logs.
- Publish basic CloudWatch metrics if needed.

It does not allow:

- IAM administration.
- Access to other buckets.
- Access to unrelated SSM parameters.
- Long-lived access keys.

### 17.4 Process supervision

`rbm-api.service`:

- Runs as a dedicated non-root user.
- Reads `/etc/rbm/api.env`.
- Runs `node dist/server.js`.
- Restarts on failure.
- Starts after network.
- Has a graceful shutdown timeout.
- Uses systemd hardening options.
- Writes stdout and stderr to journald.

Caddy runs as a separate systemd service and proxies `api.rbmtutorhire.com` to `127.0.0.1:3000`.

### 17.5 Timers

`rbm-daily.timer` and `rbm-hourly.timer` run `curl` against the internal endpoints with the token from the environment file. They are ordinary systemd timers, not Render Cron.

### 17.6 Deployment artifact

- GitHub Actions builds the API in CI.
- The artifact contains compiled JavaScript, production dependencies, the Prisma client and the Prisma CLI used for migrations.
- The artifact is built on an ARM64 runner or a dedicated ARM64 build job and smoke-tested on ARM64 before promotion. Do not promote an x64-built artifact.
- The artifact is uploaded to a versioned S3 deploy bucket.
- The instance downloads it through SSM.
- Releases live under `/opt/rbm/releases/<sha>`.
- `/opt/rbm/current` is a symlink.
- A failed health check restores the previous symlink.

### 17.7 Networking and DNS

- Elastic IP for stable A records.
- `api.rbmtutorhire.com` points to the production Elastic IP.
- `staging-api.rbmtutorhire.com` points to staging.
- `app.rbmtutorhire.com` points to Vercel.
- Route 53 hosts the domain records.
- Caddy obtains and renews TLS certificates.
- Port 80 redirects to 443.

### 17.8 Patching and administration

- Unattended security upgrades for the OS.
- Monthly patch window for kernel and runtime updates.
- Node runtime upgraded only through CI and a release.
- Administrative access through SSM Session Manager.
- No public SSH key.
- CloudTrail management events enabled.
- GuardDuty is deferred until the budget or risk review requires it.

### 17.9 Cost model

| Item | Estimated monthly cost |
| --- | --- |
| Production EC2 `t4g.small` | USD 12 |
| Staging EC2 `t4g.small` | USD 12 |
| EBS, 20 GB each | USD 4 |
| Elastic IPs | USD 7 |
| S3 storage and requests | USD 5 |
| RDS production, `db.t4g.micro` + 20 GB gp3 | USD 20 |
| RDS staging, `db.t4g.micro` + 20 GB gp3 | USD 20 |
| Vercel Pro | USD 20 |
| Resend | USD 0-20 |
| Sentry | USD 0 |
| CloudWatch | USD 2 |
| Route 53 | USD 1 |
| Domain | USD 1 |
| Buffer, Meta WhatsApp and provider variance | USD 20-40 |
| Total | USD 120-180 |

Meta WhatsApp conversation fees are usage-based and sit inside the buffer; cap the monthly WhatsApp spend at USD 20 and review if template volume exceeds it. Stopping staging outside working hours lowers the compute cost. The budget assumes no PITR add-on (O3), no WAF, no NAT gateway and no paid observability platform. Custom auth removes the Supabase subscription but adds two RDS instances.

## 18. CI/CD and release

### 18.1 Pipelines

| Workflow | Trigger | Steps |
| --- | --- | --- |
| `ci` | Pull request and main | Install, lint, typecheck, unit tests, integration tests, Prisma validate, build |
| `deploy-web` | Vercel Git integration | Preview per pull request; production on main |
| `deploy-api-staging` | Main | Build artifact, upload artifact, unpack through SSM, migrate, switch, smoke test |
| `deploy-api-production` | Manual approval after staging | Build artifact, upload artifact, unpack through SSM, migrate, switch, smoke test |
| `nightly-backup` | Schedule | `pg_dump` to S3 with retention |
| `dependency-check` | Schedule | Audit and dependency updates |

### 18.2 Pull request gates

- Lint.
- Typecheck.
- Unit tests.
- Integration tests against an ephemeral Postgres service.
- Prisma schema validation and migration check.
- Production build.
- No secret scanning findings.
- No high-severity dependency vulnerability without an accepted exception.

Playwright runs on main and staging, not on every pull request, to keep feedback fast.

### 18.3 Deployment sequence

1. Build and test the API artifact on the target architecture.
2. Upload the artifact to S3.
3. Send an SSM command to download and unpack the artifact into a new release directory.
4. Run `prisma migrate deploy` against the target database through the direct connection, from CI or from the unpacked release on the instance. If the RDS security group blocks GitHub egress, use the SSM-on-instance path; do not open 5432 to the internet.
5. Switch the `current` symlink to the new release.
6. Restart `rbm-api`.
7. Poll `/healthz` and readiness.
8. Run a small smoke test.
9. On failure, switch back to the previous release and restart.
10. Record the release in Sentry.

Migrations are expand-and-contract. A migration must be backward-compatible with the previous application version for the duration of a deploy.

### 18.4 Rollback

- Application rollback: previous release symlink plus restart.
- Database rollback: forward fix or forward migration; no destructive down migration in production.
- If a migration is faulty, stop the deploy and ship a corrective migration.
- Restore from backup only for data loss, not for a normal code rollback.

### 18.5 Branching

- `main` is deployable.
- Feature branches are short-lived.
- Pull request required.
- Squash merge.
- Production deploy requires a GitHub Environment approval.

## 19. Configuration and secrets

### 19.1 Configuration sources

| Context | Source |
| --- | --- |
| Local API | `.env.local`, never committed |
| Local web | `.env.local`, public values only |
| CI | GitHub Environment variables and OIDC |
| Production API | SSM Parameter Store SecureString, rendered to `/etc/rbm/api.env` |
| Staging API | Separate SSM path |
| Vercel | Vercel environment variables |
| AWS RDS | RDS console and SSM; no client keys |

### 19.2 Secret classes

| Class | Examples |
| --- | --- |
| Public client configuration | API base URL, Sentry DSN |
| Server secrets | RDS URL and password, `AUTH_JWT_SECRET`, S3 access through the instance role, Resend fallback key, admin-entered Resend/SES credentials, `EMAIL_CREDENTIALS_KEY`, Meta tokens, internal job token |
| Build secrets | Sentry auth token, deploy role ARN |

Only public client configuration may use a `NEXT_PUBLIC_*` variable.

### 19.3 Rotation

- Provider keys rotate on a schedule and after any suspected exposure. Email provider credentials can be replaced through admin 10.13; rotating `EMAIL_CREDENTIALS_KEY` requires re-entering stored email credentials because there is no key-version column.
- RDS passwords rotate through RDS and SSM.
- The internal job token rotates with a deploy.
- The JWT signing secret rotates with a short overlap window; old tokens expire within 15 minutes.
- A rotation runbook exists and is tested in staging.

### 19.4 Auth configuration

Required server settings:

- `AUTH_JWT_SECRET` - at least 32 random bytes; SSM SecureString; never in the browser.
- `AUTH_JWT_ISSUER=rbm-api`.
- `AUTH_JWT_AUDIENCE=rbm-web`.
- `AUTH_ACCESS_TTL_SECONDS=900`.
- `AUTH_REFRESH_TTL_DAYS=30`.
- `AUTH_COOKIE_NAME=rbm_refresh`.
- `AUTH_WEB_ORIGINS` - comma-separated allowlist; no wildcard.
- `ADMIN_OWNER_EMAIL` - optional non-secret email of an existing active admin promoted to Owner at startup when no active Owner exists; if unset in that state, startup fails loudly. Operational fallback: `pnpm --filter @rbm/api admin:assign-owner -- --email <email>`.

There is no ban-duration setting. A ban is indefinite until an admin unbans the account.

## 20. Security and threat model

### 20.1 Assets

- Teacher and school personal data.
- Teacher documents.
- Authentication tokens, password hashes and JWT signing secrets.
- Commission and invoice records.
- Notification templates and provider credentials.
- Admin capabilities.

### 20.2 Threats and controls

| Threat | Control |
| --- | --- |
| Credential stuffing | Argon2id; per-email/IP auth limits; 5-failure lockout; admin invite-only |
| Stolen access token | 15-minute JWT, refresh rotation, session-family revocation on reuse, local account-state check |
| IDOR | Ownership checks; foreign resources return 404 |
| School sees teacher identity early | Server-side projection; `school_name` only after `joined`; contract tests |
| School sees documents or money | Dedicated school-facing queries; no shared serialiser |
| SQL injection | Prisma parameterisation; tagged raw SQL; no string concatenation |
| Webhook forgery or replay | HMAC over raw body; constant-time comparison; monotonic status updates and guarded response transitions |
| OTP abuse | Postgres counters after the S-07 migration; 60-second cooldown; 3/hour and 5/day per mobile |
| File upload abuse | Private bucket; presigned key scope; type and size limits; no public URL |
| Secret leakage | SSM and GitHub Environments; no secrets in client; log scrubbing |
| PII in logs | Mask mobile; exclude OTP, tokens, terms text, document URLs and provider bodies |
| Provider outage | Outbox retries on same row/channel; no automatic cross-channel fallback; business action stands |
| Direct database exposure | No client DB path; private RDS subnet; server-only role; no PostgREST |
| Dependency compromise | Lockfile, Dependabot, audit, minimal dependencies |
| EC2 compromise | No public SSH; SSM only; least-privilege instance role; patching; Sentry and CloudWatch |
| Database loss | RDS automated backups, nightly dumps, restore test |
| Invoice tampering | System-generated number; database format check; one active invoice; audit evidence |
| Commission tampering | Database constraints plus service checks; idempotent transitions |

### 20.3 Security headers and transport

- HTTPS only.
- HSTS at Caddy.
- Helmet on the API.
- CORS allowlist for the explicit web origins, with credentials; no wildcard.
- JSON body limit of 1 MB.
- Raw webhook body limit of 1 MB.
- `trust proxy` set for Caddy so client IPs are correct.
- No server banner or framework version in responses.

### 20.4 Data protection

- Production data at rest in India.
- S3 encryption and versioning.
- RDS encryption at rest (KMS).
- EBS encryption.
- Least-privilege database role.
- No production data in local or staging.
- Document URLs are short-lived and private.

### 20.5 Pre-launch security checklist

- No client database path; RDS accepts only the API role and controlled operators.
- No database URL or JWT secret in browser bundles.
- Access JWT audience, issuer, signature and expiry verified.
- Refresh cookie is HttpOnly, Secure and SameSite=Lax; Origin allowlist tested.
- Argon2id parameters and password policy tested; five-failure lockout tested.
- Session revocation tested on logout, ban, reset and change password.
- Webhook signature tested with bad and missing signatures.
- Rate limits tested.
- OTP limits tested.
- File upload type and size limits tested.
- No PII in logs or Sentry.
- Backups restored into a test project.
- Secrets rotated from any development values.
- Dependency audit reviewed.
- Admin routes tested with teacher and school tokens.
- School projection tested for identity leakage.

## 21. Observability and operations

### 21.1 Logs

- Pino JSON to stdout.
- CloudWatch agent 1.300070.0 or later ships logs directly from journald.
- Every line includes `request_id`, route, method, role, status, duration and error code when present.
- Passwords, tokens, OTPs, full mobile numbers, terms text, document URLs and provider bodies are never logged.
- Log retention is 14 days.

### 21.2 Errors

- Sentry captures backend exceptions and frontend errors.
- Releases are tagged with the git SHA.
- Source maps are uploaded for the web app.
- Request ids are attached to backend events.
- PII is scrubbed before sending.

### 21.3 Metrics and alarms

| Signal | Alarm |
| --- | --- |
| EC2 status check | Instance impaired |
| CPU | Above 70% for 15 minutes |
| Disk | Above 80% |
| Memory | Above 85% |
| API 5xx rate | Above 1% for 5 minutes |
| API latency | p95 above 1 second for 10 minutes |
| Pending notifications | Oldest pending above 10 minutes |
| Daily job | Last success older than 26 hours |
| SSL certificate | Expiry below 14 days |
| Uptime | External check fails twice |
| Sentry | New high-severity issue |

Alerts route to email and a team chat channel.

### 21.4 Health

- `/healthz` is a fast liveness check.
- `/v1/internal/health` checks the database, last daily run and oldest pending notification.
- The readiness endpoint is not public.

### 21.5 Runbooks

| Runbook | First action |
| --- | --- |
| API deploy failed | Check the SSM command output, migration log and health check; restore the previous symlink if needed |
| API 5xx spike | Check Sentry, CloudWatch logs and recent deploy; roll back if the spike correlates |
| Database unavailable | Check RDS status; do not retry writes blindly; keep the API up for health only |
| Notification backlog | Check provider status, drain logs and template approval; inspect claim leases and wait for expiry or clear one only after confirming no send is in flight |
| Daily job stale | Run the internal endpoint manually with the token; inspect the failure |
| Disk full | Clear old releases and logs; expand EBS; check retention |
| Certificate failure | Check Caddy logs and DNS; restart Caddy |
| Secret rotation | Update SSM, restart the API, verify health and a smoke request |
| Restore | Restore the RDS snapshot or nightly dump into a new instance; update the connection secret; run migrations; smoke test |

## 22. Performance, scaling and cost

### 22.1 Targets

| Dimension | Target |
| --- | --- |
| API read p95 | Under 300 ms |
| API write p95 | Under 800 ms, excluding provider calls |
| Teacher search and pipeline load | Under 2 seconds at MVP volume |
| Web LCP | Under 2.5 seconds on a mid-range mobile connection |
| Availability | 99.5% internal target, 99% minimum |
| Error rate | Under 1% of requests |
| Notification drain | Under 60 seconds for normal volume |
| Recovery time | Under 30 minutes for a failed API release |
| Recovery point | Up to 24 hours |

### 22.2 Load assumptions

- 0-10k registered users.
- Hundreds of active requirements.
- Tens of concurrent admin users at peak.
- Notification volume driven by pipeline actions, not marketing.
- No large file downloads through the API.

### 22.3 Hot paths

- Teacher search and admin pool queries.
- Requirement pipeline lists.
- Teacher request lists.
- Commission and invoice lists.
- Pending notification drain.
- Daily expiry and reminder job.

Indexes exist for the documented hot paths. Add an index only for a measured query.

### 22.4 Scaling triggers

| Trigger | Response |
| --- | --- |
| CPU above 60% for 15 minutes | Resize the instance |
| Memory above 75% | Resize or investigate a leak |
| p95 above 800 ms | Profile queries and add an index |
| Pending backlog above 5 minutes | Increase drain frequency or isolate the worker |
| Database connections above 80% | Tune the pool or move to a larger RDS class |
| Need for a second API instance | Add an ALB and move the rate limiter to shared storage |
| Need for real-time features | Add a real-time channel, not a polling loop |
| Notification volume outgrows Postgres | Introduce BullMQ and Redis |

### 22.5 Cost guardrails

- One production EC2 and one small staging EC2.
- No NAT gateway in Phase 1.
- No WAF in Phase 1.
- No paid observability platform.
- No PITR add-on until the budget or risk review changes.
- S3 lifecycle rules for incomplete uploads and old artifacts.
- CloudWatch log retention of 14 days.
- Stop staging outside working hours when possible.

## 23. Testing and quality

### 23.1 Test layers

| Layer | Tool | Scope |
| --- | --- | --- |
| Unit | Vitest | Domain rules, money math, transitions, error mapping |
| API integration | Supertest plus Postgres | Envelope, guards, validation, transactions, constraints |
| Contract | Vitest | 157 endpoint ids (156 live), 101-code registry, projections, pagination |
| Browser | Playwright | Teacher, school and admin critical journeys |
| Load | k6 | Peak read and write paths |
| Accessibility | Playwright plus axe | Critical forms and tables |
| Migration | CI | Baseline, forward migration, schema/migration drift |
| Security | Targeted tests | Webhook, IDOR, rate limit, upload, secret leakage |

### 23.2 Required test matrices

- Every endpoint success and error shape.
- Every registry code; no retired code thrown.
- Guard order for requests that violate multiple guards.
- School scope and teacher identity leakage.
- Money idempotency and concurrency.
- Notification role-setting cancellation, protected-key bypass, no-fallback, same-row email retry, claim-lease expiry and dedupe.
- Job double-run no-op.
- Webhook bad signature, duplicate delivery event and duplicate inbound response.
- File upload authorisation.
- No stack, SQL, path or provider body in errors.

### 23.3 Test data

- Synthetic teachers, schools, requirements and commissions.
- No production PII.
- Seed data for master tables and notification templates.
- A deterministic clock or fixed dates where time matters.

### 23.4 Quality gates

- Unit and integration tests pass.
- Contract tests pass.
- No type errors.
- No lint errors.
- Prisma migration check passes.
- Playwright critical path passes on staging.
- Load smoke passes before launch.
- Accessibility check on core flows.
- Restore drill completed.

## 24. Build plan

The plan assumes 1-3 engineers and a frozen Phase 1 scope. If the deadline moves, cut admin polish and non-critical UI, not auth, money, security or backups.

| Week | Focus | Exit criteria |
| --- | --- | --- |
| 0 | Confirm decisions, AWS account, domain, RDS, Meta, Resend | Accounts and credentials ready; D2 owner named |
| 1 | Monorepo, CI, EC2 bootstrap, ARM64 artifact, Prisma baseline, envelope, error factory, request id, health | Protected echo route passes contract and registry tests on the target architecture |
| 2 | Custom auth core: `0002_custom_auth` + `0003_auth_templates`, Argon2id, register, login, refresh, logout, email verification, password reset, lockout | Auth flows and session rotation pass integration tests; no Supabase dependency |
| 3 | Resend verification, forgot/change password, admin invite/accept, first-admin CLI, mobile OTP, S-07 migration | Invite and bootstrap work; OTP limits are Postgres-backed; ban revokes sessions |
| 4 | Teacher profile, documents, master data, agreement, school profile | Teacher can reach `pending`; school can reach `pending` |
| 5 | Requirements, teacher approval, sourcing, short code, request expiry | Send gates and no-resend rules pass |
| 6 | Pipeline transitions, school scope, messaging | School gets 404 for foreign resources; invalid transition is 409 |
| 7 | Commissions, invoices, numbering, one-active-invoice | Concurrent invoice creation is safe; repeat returns existing |
| 8 | Commission cancel, mark-left, invoice cancel, mark paid | Money transitions and guards pass |
| 9 | Notifications, auth email templates, drain, notification-management migration/S-08 lease, role settings gate, webhook | Provider outage leaves business action committed; disabled rows cancel; an expired claim recovers |
| 10 | Jobs, admin surfaces, notification settings and redacted log/email retry | Daily and hourly jobs double-run safely; **MVP scope complete** |
| 11 | Frontend polish, error states, accessibility, mobile | Core journeys pass Playwright and axe |
| 12 | Staging UAT, load test, backup restore, deployment rehearsal | Runbooks and restore drill pass |
| 13 | Hypercare rehearsal, production deploy, smoke tests | Alerts active; rollback and restore rehearsed |
| 14 | Buffer, launch, hypercare | Launch signed off; production stable |

### 24.1 Definition of done

- All 156 live operations implemented; endpoint 23 is reserved.
- All endpoint sections have role, success and error behaviour.
- Registry and guard-order tests green.
- Money invariants tested under concurrency.
- Notification role settings/cancellation, protected-key bypass, no-fallback, same-row email retry, claim-lease recovery and webhook idempotency tested.
- OTP hashing, 48-hour retention and Postgres rate windows tested; outstanding OTPs invalidated at deploy.
- School identity and document leakage tests green.
- Production deployment, rollback and restore rehearsed.
- Backups and alerts active.
- No PII in logs or Sentry.
- Staging UAT signed off.
- Cost within budget.
- D2 remains visibly open; the invoice is not described as tax-compliant.

## 25. Risks and open decisions

### 25.1 Risks

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Single EC2 is a single point of failure | API outage | Fast redeploy, health checks, staging rehearsal, managed database backups |
| Prisma and SQL migration drift | Schema inconsistency | Baseline review, migration check in CI, integration tests against real Postgres |
| Prisma cannot model every constraint | Wrong 4xx or missed invariant | Hand-written SQL migrations and named-constraint mapping tests |
| x64 CI builds an ARM64-incompatible native artifact | API or migration CLI fails on the EC2 instance | ARM64 build runner, pinned engines and an ARM64 artifact smoke test |
| D2 tax decision delays invoicing | First real invoice blocked | Keep `tax_treatment` null; invoice remains a billing record |
| Meta template approval delays WhatsApp | WhatsApp rows remain undelivered until approved; other configured channels continue independently | Submit templates early; test email/in-app paths first; no automatic fallback |
| Auth email deliverability | Users cannot verify or reset | Verify Resend domain, monitor bounces, and test the outbox path before launch |
| OTP stored as plaintext and no rate window | Database exposure and OTP abuse risk | Required S-07 migration: salted hash, `created_at`, index; invalidate outstanding codes; launch gate |
| Rate limiter is per instance | Bypass after scaling | One instance in Phase 1; move to shared storage before a second instance |
| No malware scanning | Malicious upload risk | Private documents, type/size limits, no public URLs; add scanning in Phase 2 |
| No PITR | Up to 24-hour data loss | Daily backups and nightly dumps; test restore; revisit PITR |
| 10-14 week deadline | Scope pressure | Freeze scope; cut polish, not auth, security or money correctness |
| India region provider limits | Latency or service gaps | EC2, RDS and S3 in Mumbai; Vercel edge with data in India |
| GitHub cannot reach the direct database | Migration job fails | Run the migration on the instance through SSM; keep database network restrictions closed |

### 25.2 Open decisions

| ID | Item | Owner | Blocks |
| --- | --- | --- | --- |
| D2 | GST/TDS and `tax_treatment` | Accountant/CA | First real invoice only |
| D10 | Whether the INR 6,000 floor is capped | Owner | Nothing; floor is in force |
| O2 | Ban duration value | Closed by A13 | Ban is indefinite until unban; no duration setting |
| O3 | PITR budget | Owner | Recovery point objective |
| O4 | Meta template approval | Operations | WhatsApp-primary delivery |
| O5 | Domain and DNS owner | Owner | Production launch |
| O6 | Privacy policy and terms review | Legal/Product | Public launch |

`O` items are open questions. They are not the `A1`-`A12` technology decisions in 6.1. O1 (Prisma cutover approval and pin update) was closed on 2026-11-24.

### 25.3 Pre-launch hardening migrations

These are required before launch, not Phase 2 work. They are internal schema changes and do not add or change an API route, field or error code.

| Gap | Migration | Closes | Launch gate |
| --- | --- | --- | --- |
| S-07 | Add `otp_logs.created_at` and `kind` (`issued`/`verify_attempt`), replace plaintext OTP with a salted `scrypt` hash, add `(user_id, created_at)` index, retain rows for 48 hours and purge by `created_at` | OTP rate window, plaintext storage and verify-attempt counting | Limits are computed from Postgres; outstanding OTPs are invalidated |
| S-08 | Added by notification-management migration: `notification_logs.locked_until`, claimable-row index, `provider_ref` index, user-history/admin-list indexes and nine `notification_channel_settings` rows | Outbox processing lock and webhook lookup | A crashed drainer recovers through an expired lease; no manual claim reset |

## 26. ADR register

| ADR | Decision | Status | Primary consequence |
| --- | --- | --- | --- |
| ADR-001 | TypeScript on Node.js 24 LTS | Accepted | One language across web, API and contracts |
| ADR-002 | Express 5 | Accepted | Explicit middleware and error pipeline |
| ADR-003 | Prisma Client plus Prisma Migrate | Accepted | Typed queries; raw SQL for unsupported schema objects |
| ADR-004 | EC2 Mumbai plus Vercel | Accepted | India compute and simple web hosting; EC2 operations owned by the team |
| ADR-005 | AWS S3 for documents and images | Accepted | One private bucket and presigned access |
| ADR-006 | Supabase Auth and Postgres | Superseded by ADR-017 | Managed auth and database; no local password store |
| ADR-007 | Postgres outbox, no Redis | Accepted | No external broker; notification latency tied to drain |
| ADR-008 | In-process drain plus internal jobs | Accepted | One API deployable; cron and HTTP share one drain |
| ADR-009 | Turborepo and pnpm | Accepted | Shared contracts and one CI pipeline |
| ADR-010 | Next.js, TanStack Query and client panels | Accepted | Simple authenticated SPA-style panels with server contract |
| ADR-011 | Tailwind, shadcn/ui, RHF and Zod | Accepted | Fast accessible UI and shared validation |
| ADR-012 | Vitest, Supertest, Playwright and k6 | Accepted | Unit, API, browser and load coverage |
| ADR-013 | Pino, Sentry and CloudWatch | Accepted | Low-cost structured observability |
| ADR-014 | GitHub Actions with OIDC and SSM | Accepted | No long-lived AWS keys; deploy without public SSH |
| ADR-015 | No PostgREST product access | Superseded by ADR-017 | Client uses the API only; Prisma is the data path |
| ADR-016 | Schema authority transition to Prisma Migrate | Transition | v9 baseline; pins updated 2026-11-24 |
| ADR-017 | Custom auth on AWS RDS PostgreSQL | Accepted 2026-11-30 | Argon2id, JWT access tokens, rotating refresh sessions, RDS data residency; Supabase removed |

## 27. Appendices

### A. Environment variables

| Variable | Scope | Secret | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | API | No | Runtime mode |
| `PORT` | API | No | Loopback port, default 3000 |
| `APP_ORIGINS` | API | No | Comma-separated allowed web origins |
| `API_ORIGIN` | Web | No | API base URL |
| `NEXT_PUBLIC_APP_ENV` | Web | No | Admin environment badge: maps `local`, `staging` and `production` to Local, Staging and Production; another trimmed label up to 24 characters shows as entered; blank, unset or too long falls back to `Admin console`. Inlined at build time. |
| `DATABASE_URL` | API | Yes | RDS PostgreSQL connection string |
| `DIRECT_URL` | CI and API | Yes | Direct RDS migration connection |
| `AUTH_JWT_SECRET` | API | Yes | HS256 signing secret, 32+ bytes |
| `AUTH_JWT_ISSUER` | API | No | `rbm-api` |
| `AUTH_JWT_AUDIENCE` | API | No | `rbm-web` |
| `AUTH_ACCESS_TTL_SECONDS` | API | No | 900 |
| `AUTH_REFRESH_TTL_DAYS` | API | No | 30 |
| `AUTH_COOKIE_NAME` | API | No | `rbm_refresh` |
| `AUTH_WEB_ORIGINS` | API | No | Cookie-bearing route Origin allowlist |
| `AUTH_WEB_BASE_URL` | API | No | Base URL for auth email links; defaults to the first allowed origin |
| `ADMIN_OWNER_EMAIL` | API | No | Existing active admin promoted to Owner at startup when no active Owner exists; startup fails if absent in that state |
| `AWS_REGION` | API | No | `ap-south-1` |
| `S3_BUCKET` | API | No | Private document bucket |
| `S3_PRESIGN_TTL_SECONDS` | API | No | Presigned URL lifetime |
| `RESEND_API_KEY` | API | Yes | Resend fallback credential when no stored key exists |
| `EMAIL_FROM` | API | No | Fallback verified From address |
| `EMAIL_CREDENTIALS_KEY` | API | Yes | AES-256-GCM key for stored email provider credentials; falls back to the WhatsApp credential key when unset |
| `WHATSAPP_ACCESS_TOKEN` | API | Yes | Meta Graph API |
| `WHATSAPP_PHONE_NUMBER_ID` | API | No | Meta sender |
| `WHATSAPP_APP_SECRET` | API | Yes | Webhook HMAC |
| `WHATSAPP_VERIFY_TOKEN` | API | Yes | Webhook challenge |
| `INTERNAL_JOB_TOKEN` | API | Yes | Internal job and readiness |
| `SENTRY_DSN` | API | No | Backend error tracking |
| `NEXT_PUBLIC_SENTRY_DSN` | Web | No | Frontend error tracking |
| `LOG_LEVEL` | API | No | Pino level |
| `RATE_LIMIT_WINDOW_MS` | API | No | General limiter window |
| `RATE_LIMIT_MAX` | API | No | General limiter maximum |

### B. Ports and paths

| Item | Value |
| --- | --- |
| Public HTTPS | 443 |
| HTTP redirect | 80 |
| API loopback | 127.0.0.1:3000 |
| SSH | Closed |
| API health | `/healthz` |
| API readiness | `/v1/internal/health` |
| WhatsApp webhook | `/whatsapp/webhook` |
| API prefix | `/v1` |
| Releases | `/opt/rbm/releases/<sha>` |
| Current release | `/opt/rbm/current` |
| API env file | `/etc/rbm/api.env` |

### C. EC2 bootstrap checklist

- Ubuntu 24.04 LTS ARM64.
- Encrypted 20 GB gp3 volume.
- Elastic IP attached.
- Security group allows 80 and 443 only.
- IMDSv2 required.
- SSM agent running.
- Instance role attached.
- `timedatectl set-timezone Asia/Kolkata`.
- 2 GB swap enabled.
- Unattended security upgrades enabled.
- Caddy installed and configured.
- Node.js 24 and pnpm installed.
- `rbm` user created.
- `/etc/rbm/api.env` rendered with mode 0600.
- `rbm-api.service` enabled.
- Daily and hourly timers enabled.
- CloudWatch agent configured.
- CloudTrail enabled.
- First deploy and smoke test complete.

### D. Backup and restore checklist

- Confirm RDS automated backup and retention are enabled.
- Confirm last nightly dump exists in S3.
- Restore the dump into a clean RDS instance.
- Run `prisma migrate deploy` if required.
- Verify row counts for users, requirements, commissions and invoices.
- Verify one document presigned URL works.
- Record restore time in the operations log.
- Destroy the test restore after verification.

### E. Production launch checklist

- All CI gates green.
- All 156 live endpoints covered by contract tests; endpoint 23 is reserved.
- Staging UAT signed off.
- Security checklist complete.
- Secrets rotated and stored in SSM.
- DNS and TLS verified.
- Meta webhook verified.
- Resend domain verified.
- Auth email delivery tested through the outbox and Resend.
- Backups and restore tested.
- Alerts delivered to the team.
- Rollback rehearsed.
- Cost within budget.
- D2 still marked open.
- Hypercare owner named.

### F. Document pins

| Document | Version | Role |
| --- | --- | --- |
| `docs/PRD.md` | v1.7 | Canonical product source |
| `docs/API.md` | v1.14 | API contract (157 endpoint ids, 156 live) |
| `docs/DECISIONS.md` | v1.13 | Decision register (includes A25 admin RBAC/Team/Audit/inbox) |
| `docs/PERMISSIONS.md` | v1.14 | Access-control specification; dynamic admin RBAC matrix |
| `docs/PIPELINE.md` | v1.5 | Pipeline state and transition reference |
| `docs/JOBS.md` | v1.8 | Scheduled jobs and recurring process reference (includes audit retention) |
| `docs/MESSAGES.md` | v1.11 | Message templates and channel reference (25 keys / 56 rows) |
| `docs/SCREENS.md` | v2.6 | Screen inventory and navigation reference (Team & Access, audit, inbox) |
| `docs/UI_DESIGN.md` | v2.2 | Visual system and component-styling reference |
| `docs/API_ERROR_SPECIFICATION.md` | v2.14 | Envelope and error registry; 101 codes (97 active, 4 inactive) including admin RBAC and WhatsApp module |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 | Baseline schema; Prisma Migrate owns go-forward |
| `apps/api/prisma/migrations/20261226100000_admin_rbac_audit/migration.sql` | applied | Admin roles, role permissions, audit logs and admin user columns |
| `docs/SCHEMA.md` | v1.14 | Schema reference (46-table target) |
| `docs/BUSINESS_RULES.md` | v1.4 | Business rules |
| `docs/ADMIN_SOP.md` | v1.8 | Admin operations |
| `SYSTEM_ARCHITECTURE.md` | v1.1 | Superseded 2026-11-24 |

## 28. Change log

**v1.6 - 2026-12-26 (admin RBAC, Team & Access, audit and inbox)**

- Added dynamic admin RBAC: `admin_roles`, `admin_role_permissions`, `admin_audit_logs` and admin columns on `users`; 18 page permissions plus fixed `team_access`/`audit_log` capabilities; one role per member; last-active-Owner and self-action guards.
- Admin JWTs carry `av` matching `users.access_version`; access-affecting changes increment `access_version`, revoke sessions and force password change where specified. Forced-change admins receive `403 PASSWORD_CHANGE_REQUIRED` outside 4.2/4.14.
- Added Team & Access APIs 139-153, admin audit reads 154-155 and admin inbox 156-157; router-scoped guards for `/team`, `/roles`, `/audit-logs`, notification management and inbox.
- Added explicit service audits plus fallback middleware audit for admin mutations outside `/v1/auth/*`, `/v1/notifications/*` and `/v1/admin/audit-logs`; redaction preserves boolean/null metadata; daily job purges audit rows older than 2 years (`JOBS.md` v1.8).
- Replaced first-admin invite-only bootstrap prose with migration-seeded Owner/Admin roles, `ADMIN_OWNER_EMAIL` startup backfill and `admin:assign-owner`; documented invite vs direct create and invite cancellation/cleanup.
- Target 46 tables, 157 endpoint ids (156 live), 101 error codes (97 active, 4 inactive); re-pinned API v1.14, SCHEMA v1.14, PERMISSIONS v1.14, SCREENS v2.6, DECISIONS v1.13, JOBS v1.8, MESSAGES v1.11, UI_DESIGN v2.2, ADMIN_SOP v1.8 and error spec v2.14.

**v1.5 - 2026-12-24 (strict single-request rule)**

- 8.1 allows at most one `requirement_teachers` row per `(requirement, teacher)` pair; rejected, expired and joined rows are never reused and return `409 ALREADY_REQUESTED`. Replacement must be a different teacher. No endpoint, table or code changed.

**v1.4 - 2026-12-23 (email delivery settings)**

- Added admin-managed global email provider settings (`email_delivery_settings`, endpoints 133-134): one active provider (`resend` or `ses`), shared From address and AES-256-GCM encrypted credentials with masked reads.
- Outbox email delivery now resolves runtime settings; an unconfigured active provider leaves email rows `pending` with no provider call and no cross-provider fallback. The outbox worker always starts.
- Added target 40 tables, 134 endpoint ids (133 live) and `EMAIL_CREDENTIALS_KEY`; no template or error-code change.

**v1.3 - 2026-12-22 (notification management)**

- Added role channel settings (`notification_channel_settings`, nine enabled seed rows) for admin/teacher/school across email/in_app/WhatsApp with five protected keys and no automatic cross-channel fallback.
- Added admin 10.10 redacted delivery log and 10.11 same-row email-only retry; pending rows disabled by settings are cancelled by the outbox with `Channel disabled for role.`.
- Included S-08 (`locked_until`, claimable/provider/user/admin indexes) in the notification-management migration; target 39 tables, 132 endpoint ids (131 live) and 50 codes (46 active).

**v1.2 - 2026-12-22 (8.6 school interview response)**

- Added `school_interview_response` (email + in-app, school user only) for 8.6 accept/decline; target 23 keys / 52 rows. No provider, schema or delivery-mechanism change.

**v1.2 - 2026-12-06 (admin master filters)**

- Added per-type server-side master filtering with stable facets and 50/100 pagination, paginated flat mappings and a grouped class-subject read; target 125 endpoint ids (124 live).
- No schema, error-code or job change.

**v1.1 - 2026-12-06 (admin master data)**

- Added `boards` and `school_types`, active/order flags on reference data, school board/type FKs and the `schools.updated_at` trigger; target 38 tables.
- Added public board/school-type reads, admin master listing and deactivate-only master writes; target 123 endpoint ids (122 live).
- No new error codes or job behaviour.

**v1.0 - 2026-12-06 (school verification gate)**

- Added `school_documents` and `school_verification_history`; target 35 tables.
- Added verified contacts, optional documents, draft/publish requirements and critical-edit re-review; target 120 operations.
- Added `admin_school_submitted` and `school_contact_verify`; target 22 keys / 50 rows.

**v1.0 - 2026-12-05 (onboarding review loop)**

- Added `onboarding_events`; target 32 tables.
- Added verified mobile change, document preview, bulk decisions, approval/rejection templates and aggregate funnel; target 110 operations.
- Added `teacher_approved` and `teacher_rejected` email + in_app rows; target 20 keys / 47 rows.

**v1.0 - 2026-12-01 (signup/legal)**

- Added role-specific signup fields and required terms/privacy consent.
- Added `legal_documents` and `user_consents`; target 31 tables.
- Email verification now activates the account and creates the first session.
- Added public `GET /v1/legal/current`; target 103 operations and 47 error codes.

**v1.0 - 2026-11-30 (custom auth)**

- Replaced Supabase Auth and Postgres with AWS RDS PostgreSQL and application-owned auth.
- Added `auth_sessions` and `auth_tokens`; target 29 tables, 102 operations, 46 error codes.
- Added Argon2id passwords, 15-minute HS256 access JWT, rotating 30-day refresh sessions and the `rbm_refresh` cookie.
- Added email verification, resend verification, forgot/reset/change password and admin invite accept.
- Added one-time operator bootstrap for the first admin; no first-admin password in configuration.
- Changed ban to local state plus session revocation; no external provider call.
- Added 3 auth email templates; target 18 keys / 43 rows.
- Moved the launch target to 10-14 weeks and under USD 200/month.

**v1.0 - 2026-11-24**

- Approved on 2026-11-24; `SYSTEM_ARCHITECTURE.md` v1.1 was marked superseded.
- Applied the approval by updating the schema-authority pins in `docs/API.md`, `docs/SCHEMA.md`, `docs/PRD.md` and `docs/API_ERROR_SPECIFICATION.md`.
- Added `docs/DECISIONS.md` v1.0 as the decision register and pin.
- Pinned `docs/PERMISSIONS.md` v1.0 as the access-control specification; no architecture or stack change.
- Pinned `docs/PIPELINE.md` v1.0 as the pipeline state and transition reference; no architecture or stack change.
- Pinned `docs/JOBS.md` v1.0 as the scheduled jobs and recurring process reference; no architecture or stack change.
- Pinned `docs/MESSAGES.md` v1.0 as the message template and channel reference; no architecture or stack change.
- Pinned `docs/SCREENS.md` v1.0 as the screen inventory and navigation reference; no architecture or stack change.
- Pinned `docs/UI_DESIGN.md` v1.0 as the visual system and component-styling reference; no architecture or stack change.
- Reconciled `NOTIFICATION_INTEGRATION.txt` v2.7 into `docs/MESSAGES.md` v1.1, this document and `docs/JOBS.md`; the source was retired after approval. No architecture or stack change.
- Reconciled `AUTH_ROLES_RBAC.txt` v2.7 into `docs/PERMISSIONS.md` v1.1; the source was retired after approval. No architecture or stack change.
- Created the end-to-end Phase 1 technology blueprint.
- Closed D1 to Express 5 and D9 to in-process drain plus internal job endpoints.
- Recorded the Prisma Migrate transition from the SQL v9 baseline.
- Selected TypeScript, Node.js 24 LTS, Turborepo, pnpm and Prisma.
- Selected Next.js, TanStack Query, Tailwind, shadcn/ui, React Hook Form and Zod.
- Selected EC2 Mumbai plus Vercel, private S3, Supabase Mumbai and India data residency.
- Selected Pino, Sentry, CloudWatch, GitHub Actions, AWS OIDC and SSM deployment.
- Closed the OTP rate-limit question with a Postgres-backed S-07 migration and closed the outbox claim gap with S-08.
- Set the launch target to 8-12 weeks and under USD 150/month.
- Deferred Redis, BullMQ, real-time, payment gateway, PITR and malware scanning.
- Documented the 93-operation contract, 41-code registry and 27-table data model dependencies.
