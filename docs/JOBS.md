# Jobs Specification

Version: Final v1.8 (2026-12-26)

| Field | Value |
| --- | --- |
| Status | Final v1.8. This document owns recurring jobs, timers, internal job routes, the notification outbox drain, webhook retry behaviour and health signalling. |
| Scope | Daily and hourly internal jobs, endpoints 90-93, notification delivery processing, email provider runtime settings, role channel settings gate, WhatsApp webhook processing, process lifecycle and operational schedules. |
| One line | Postgres rows are the queue; two systemd timers call protected internal endpoints; the API process drains the outbox in-process; no job may invent a business transition or financial action. |
| Authority | `docs/API.md` owns routes, guards, payloads and errors. `docs/API_ERROR_SPECIFICATION.md` owns the envelope and error registry. This document owns recurring behaviour. |
| Derived from | `docs/API.md` v1.14; `docs/API_ERROR_SPECIFICATION.md` v2.14; `docs/PRD.md` v1.7; `docs/BUSINESS_RULES.md` v1.4; `docs/PERMISSIONS.md` v1.14; `docs/ADMIN_SOP.md` v1.8; `docs/MESSAGES.md` v1.11; `apps/api/prisma/migrations/0001_baseline/migration.sql` v9; `apps/api/prisma/seed.sql` v8; `docs/TECHNOLOGY.md` v1.6. |

## 0. How to use this document

### 0.1 Authority

1. `docs/API.md` sections 11.1-11.4 own endpoint numbers, guards, success bodies and registered errors for endpoints 90-93.
2. `docs/API.md` sections 10.1-10.2 own the WhatsApp webhook routes.
3. `docs/TECHNOLOGY.md` v1.6 owns the scheduler platform, timer names, current frequency, outbox design, observability and launch gates.
4. `docs/API_ERROR_SPECIFICATION.md` v2.14 owns the response envelope and error codes. `503` from readiness is a health signal, not a registered business error.
5. `docs/BUSINESS_RULES.md` owns the four canonical job intents. Where the current API is more specific, this document follows the API and records the difference.
6. `docs/PIPELINE.md` owns pipeline transition legality. The daily job may expire `sent` rows only; it may not create, resend or reject a candidate.
7. `docs/SCHEMA.md` v1.14 owns table shape and S-IDs (46-table target). v9 has no jobs table, no webhook event table and no outbox processing lock. The notification-management migration adds `notification_logs.locked_until` and the S-08 claim/provider/user/admin indexes; `20261223090000_email_delivery_settings` adds the email provider singleton; later requirement-option, notification-read-state and admin RBAC/audit migrations bring the target to 46 tables; S-07 remains a launch gate.
8. `docs/MESSAGES.md` will own final copy, channel availability and template governance. This document names events and delivery rules, not wording.
9. `docs/DECISIONS.md` owns A, D, O and ADR IDs. A new timer, route, error code, table or template requires a contract change.
10. `SYSTEM_ARCHITECTURE.md` v1.1 is superseded. It may explain old prose, but it never overrides current docs.

### 0.2 What this document is not

- Not a UI specification.
- Not a business action catalogue. Jobs do not approve users, source teachers, close requirements, confirm commissions, issue invoices or mark invoices paid.
- Not a message-copy specification.
- Not an implementation guide. It does not prescribe code structure, HTTP client libraries or cloud SDK usage.
- Not a promise that every prose promise has an implemented route. Section 12 records the gaps.
- Not a source of constants that the pinned contracts do not define.

### 0.3 Source conflicts and interpretations

| Item | Handling in this document |
| --- | --- |
| Older sources say Render Cron. | Superseded. Current jobs run through Ordinary systemd timers on the EC2 API host: `rbm-daily.timer` and `rbm-hourly.timer`. |
| Final stack says daily only. Current docs require daily and hourly. | Follow current docs. Daily is 02:00 IST; hourly is minute 5. |
| API says the hourly job deletes OTP rows and does not touch notifications. Technology says it also drains pending notifications and records job outcome. | Follow the API for endpoint effects and success body. The outbox drain is a separate process that may be invoked defensively; it is not a new notification business event. Outcome recording is log or metrics based because v9 has no jobs table. Flag in section 12. |
| `docs/BUSINESS_RULES.md` says re-evaluate `commission_eligible`. | `commission_eligible` is generated from `first_salary_received` and `retention_period_completed`. The job writes the source flags; it never writes the generated flag. |
| Older retention prose says only if the teacher is still active. | Follow current API: `joined_at <= now() - interval '30 days'`, `retention_period_completed = false`, and commission status not cancelled. No separate active check is defined. |
| Business wording says invoiced invoice past due. API says issued invoices with `due_date < current_date`. | Follow API. Flag the wording difference. |
| Technology lists invoice and commission reconciliation. | No predicate, route, count field, error, table, template or state transition exists. Do not implement or report a count until specified. |
| Technology says record job outcome. | v9 has no jobs table. Record outcomes in structured logs and scheduler or metrics state only. Do not add a table by implication. |
| Superseded architecture truncates OTP rows by `expires_at`. | Follow S-07: after migration, purge by `created_at < now() - interval '48 hours'`. `expires_at` controls code validity; `created_at` controls rate-evidence retention. |
| v9 `otp_logs` stores plaintext OTP and has no `created_at`. | S-07 is a launch gate. Until it ships, the hourly job is not a rate limiter. |
| Earlier prose promises an admin failed-notification view and manual redelivery. | Superseded by approved admin-only 10.10 redacted delivery log and 10.11 single email retry. No bulk/WhatsApp/in-app retry and no recipient address or payload exposure. |
| Older `ADMIN_SOP.txt` pointed to a stale `SYSTEM_ARCHITECTURE.md` section for job endpoints. | Resolved in `docs/ADMIN_SOP.md`; current internal job routes are API endpoints 90-93. |
| SQL comment says all 13 keys are seeded for all channels. | Stale. Baseline counts are 15 template keys / 40 rows; the current target is 25 keys / 56 rows (11 WhatsApp, 24 email, 21 in-app) after 3 auth, 2 approval-result, 2 school-verification, 1 school-interview-response and 2 pipeline-notification keys. Admin RBAC, audit and inbox add no template rows. |
| Strict 48-hour request response is prose; expiry is daily. | Follow API: a late response can still be accepted until the job changes the row. Strict gating needs a contract change. |

## 1. Scope and invariants

1. There are two scheduled timers: daily and hourly.
2. There are two protected internal job endpoints: `POST /v1/internal/jobs/daily` and `POST /v1/internal/jobs/hourly`.
3. There are two health endpoints: public `GET /healthz` and internal `GET /v1/internal/health`.
4. Internal job and health routes authenticate with `X-Internal-Token`, never with a JWT or a teacher, school or admin role.
5. Internal tokens are server-only. They must never appear in a client bundle, log, error body, response payload or repository artifact.
6. Timers run on the API EC2 host in `ap-south-1` with host timezone `Asia/Kolkata`.
7. Both job endpoints are safe to run twice. Jobs use state predicates, not run flags.
8. A failed provider call never rolls back a business transaction. Business writes commit before provider delivery.
9. The notification outbox is the queue. There is no Redis, BullMQ or external broker in Phase 1.
10. No HTTP business endpoint waits on Meta, Resend or S3.
11. No job creates a commission, confirms a commission, issues an invoice, cancels an invoice, marks an invoice paid, approves a user, approves a school, closes a requirement, sources a teacher or changes a pipeline stage except expiry.
12. No job issues a strike.
13. No job sends a school money reminder.
14. There is no jobs table in v9. Last-success state comes from scheduler or metrics state.
15. There is no webhook event table in Phase 1. Webhook dedupe relies on `provider_ref` and monotonic state transitions.
16. S-07 is a pre-launch gate. S-08 is closed by the notification-management migration adding `locked_until`, claimable-row, provider-ref, user-history and admin-list indexes. Without S-07, OTP cleanup and rate evidence are not contract-correct.
17. Constants not defined in pinned sources are not business rules. This includes drain interval, batch size, provider timeout, retry delay values, `locked_until` lease duration, CI schedule times and S3 lifecycle duration.

## 2. Job and process inventory

| ID | Process | Trigger | Route or mechanism | Main effect |
| --- | --- | --- | --- | --- |
| J1 | Daily internal job | `rbm-daily.timer`, 02:00 IST | `POST /v1/internal/jobs/daily` | Expire requests, complete 30-day retention flags, queue overdue reminders, purge admin audit rows older than 2 years |
| J2 | Hourly internal job | `rbm-hourly.timer`, minute 5 | `POST /v1/internal/jobs/hourly` | Purge old OTP evidence after S-07; defensive drain catch-up and outcome logging |
| W1 | Notification outbox drain | Short in-process interval plus internal trigger | Internal process, no business route | Claim pending notifications, evaluate template activity and role channel settings, cancel disabled rows and deliver by WhatsApp, email or in-app |
| WH1 | WhatsApp webhook | Meta callback | `GET` and `POST /whatsapp/webhook` | Reply codes, delivery status callbacks, dedupe by provider reference |
| H1 | Public liveness | External probe | `GET /healthz` | Process liveness only |
| H2 | Internal readiness | Internal probe | `GET /v1/internal/health` | Database, daily freshness and notification backlog health |
| R1 | Graceful shutdown | `SIGTERM` | Process lifecycle | Stop new work, finish current batch, close Prisma, exit |
| R2 | CI scheduled workflows | GitHub Schedule | `nightly-backup`, `dependency-check` | Backup dump and dependency audit |
| R3 | Backup verification | Operational checklist | AWS RDS automated backups plus PITR/targeted restore | Restore into a clean RDS instance and record restore time |
| R4 | Storage and log retention | Provider lifecycle rules | S3 and CloudWatch | Incomplete upload cleanup, old artifact cleanup, 14-day log retention |
| R5 | Secret rotation | Deploy or exposure | SSM and environment file | Rotate internal and provider secrets, restart and verify health |
| R6 | Monitoring and alarms | CloudWatch and Sentry | Metrics thresholds | Alert on stale jobs, notification backlog, infrastructure and API health |

## 3. Daily internal job

### 3.1 Schedule, route and guard

| Field | Value |
| --- | --- |
| Timer | `rbm-daily.timer` |
| Schedule | Daily at 02:00 IST |
| Route | `POST /v1/internal/jobs/daily` |
| Endpoint number | 90 |
| Auth | `X-Internal-Token` |
| Request body | None |
| Success | `200` with job name, start time, finish time and counts |
| Errors | `403 FORBIDDEN` for a bad or missing token; `500 INTERNAL_ERROR` on job failure |

Success body:

```json
{
  "success": true,
  "data": {
    "job": "daily",
    "started_at": "ISO-8601 timestamp",
    "finished_at": "ISO-8601 timestamp",
    "counts": {
      "expired_requests": 0,
      "retention_completed": 0,
      "reminders_enqueued": 0,
      "audit_logs_purged": 0
    }
  }
}
```

No count field exists for reconciliation or outcome recording; `audit_logs_purged` is the admin audit-retention count. Do not add another without a contract change.

### 3.2 Expire unanswered requests

Predicate:

- `requirement_teachers.status = sent`
- `expires_at < now()`

Write:

- `status = expired`

Rules:

- `expires_at` remains as the historical deadline.
- No reason is written.
- No strike is issued.
- No notification is sent.
- The row is never eligible for re-send through 8.1; the `(requirement, teacher)` pair is permanently closed and any replacement must use a different teacher.
- Supporting index is `idx_req_teacher_expires`.

This does not close the requirement and does not change the `sourced` pool concept.

### 3.3 Complete 30-day retention

Predicate:

- Commission joined date is at least 30 days old.
- `retention_period_completed = false`.
- Commission status is not cancelled.

Write:

- `retention_period_completed = true`
- `retention_completed_at = now()`

Rules:

- `commission_eligible` is generated from `first_salary_received` and `retention_period_completed`; it is derived, not written.
- The job never sets `status = confirmed`.
- The job never makes a commission payable or invoiced.
- Confirmation remains an admin act through endpoint 72 after both eligibility inputs are true.
- Endpoint 71, `POST /v1/admin/commissions/{id}/retention-complete`, shares the same service for a targeted manual action.

### 3.4 Queue overdue commission reminders

Predicate:

- Issued invoice.
- `due_date < current_date`.

Write:

- Insert or skip a `notification_logs` row for `teacher_commission_reminder`.
- Recipient is the teacher only.

Rules:

- Paid and cancelled invoices are skipped.
- The template key exists for WhatsApp, email and in-app.
- WhatsApp starts `draft` until admin approval.
- `entity_ref` is `<invoice_id>:<YYYY-MM-DD>`.
- The daily bucket makes a second run on the same day a no-op and a new day a new reminder.
- The job enqueues only. Actual delivery is performed by the outbox drain.

### 3.5 Invoice and commission reconciliation

- Current technology prose names reconciliation as a daily job item.
- No predicate, count, route, error, table, template or state transition is defined.
- Do not implement reconciliation behaviour from the word alone.
- Do not report a reconciliation count in the job response.
- Treat as an open specification gap in section 12.

### 3.6 Purge expired admin audit logs

- Runs after the reminder transaction and deletes `admin_audit_logs` rows where `created_at < now() - interval '2 years'` (`2 * 365 days`), returning `counts.audit_logs_purged`.
- Retention is fixed at 2 years; there is no configurable override and no endpoint to delete audit rows manually.
- The delete is independent of the other daily sub-jobs and is safe to repeat; a second run on the same day deletes only newly eligible rows. A failure returns the job failure (`500 INTERNAL_ERROR`) without exposing SQL.

### 3.7 Daily idempotency and failure behaviour

| Concern | Rule |
| --- | --- |
| Repeat run | Safe. Already expired rows keep `expired`; already retained commissions keep the flag; same-day reminders and reminder ids are deduped; audit purge deletes only rows past the 2-year cutoff. |
| Partial failure | Isolate each sub-job in its own transaction so one failed area does not corrupt another. |
| Generic failure | `500 INTERNAL_ERROR`; no SQL, path, stack, provider body or token in the response. |
| Failed timer | Log to journald and CloudWatch; last-success timestamp remains stale. |
| Manual fallback | Re-POST the internal endpoint with the token and inspect logs. |
| Alarm | Daily last success older than 26 hours. |

## 4. Hourly internal job

### 4.1 Schedule, route and guard

| Field | Value |
| --- | --- |
| Timer | `rbm-hourly.timer` |
| Schedule | Hourly at minute 5 |
| Route | `POST /v1/internal/jobs/hourly` |
| Endpoint number | 91 |
| Auth | `X-Internal-Token` |
| Request body | None |
| Success | `200` with job name, start time, finish time and cleanup counts |
| Errors | `403 FORBIDDEN` for a bad or missing token; `500 INTERNAL_ERROR` on job failure |

Success body:

```json
{
  "success": true,
  "data": {
    "job": "hourly",
    "started_at": "ISO-8601 timestamp",
    "finished_at": "ISO-8601 timestamp",
    "counts": {
      "otp_deleted": 0,
      "auth_tokens_deleted": 0,
      "auth_sessions_deleted": 0
    }
  }
}
```

### 4.2 OTP evidence purge

After S-07:

- Delete `otp_logs` rows with `created_at < now() - interval '48 hours'`.
- Keep 48 hours of rate evidence after the 10-minute code validity window.
- Do not purge live OTP validity by `created_at`; `expires_at` owns validity.
- Supporting index is on `(user_id, created_at)`.

Before S-07:

- v9 has no `otp_logs.created_at`, no `kind`, no hash and no supporting index.
- The hourly job must not be used as the rate limiter.
- Rate windows are computed from Postgres after S-07, not from in-memory state.

Rules:

- The job does not touch users, requests, commissions or invoices.
- It does not invalidate a still valid OTP by age alone.
- It does not write notification rows.
- It also deletes used/expired `auth_tokens` and expired/revoked `auth_sessions`; those deletes are independent of OTP retention.

### 4.3 Drain catch-up and outcome recording

Current conflict:

- API says the hourly job does not touch notifications.
- Technology says the hourly job drains pending notifications when the normal interval is delayed and records job outcome.

Position in this document:

- The outbox drain is a separate process described in section 5. It may be invoked defensively by the hourly trigger, but this adds no notification business event and no count field.
- Outcome recording means structured logs and scheduler or metrics state. There is no jobs table in v9.
- Do not add a `notifications_drained` count or a jobs table without a contract change.

### 4.4 Hourly idempotency and failure behaviour

| Concern | Rule |
| --- | --- |
| Repeat run | Safe. A second purge deletes nothing and does not reprocess old rows. |
| Partial failure | Keep the purge isolated from the defensive drain and logging. |
| Generic failure | `500 INTERNAL_ERROR`. |
| Success body | `otp_deleted`, `auth_tokens_deleted` and `auth_sessions_deleted` are defined. |
| Alert | No hourly-specific configured threshold is defined. Use logs and drain backlog alarms. |

## 5. Notification outbox drain worker

### 5.1 Design

- The queue is `notification_logs` rows with `status = pending`.
- Delivery happens inside the API process, outside the business transaction.
- No Redis, BullMQ or external broker is introduced.
- The worker must not block a business request on a provider call.
- The outbox worker always starts. Email delivery resolves the global `email_delivery_settings` row (with `EMAIL_FROM`/`RESEND_API_KEY` fallback) at runtime and uses only the active `resend` or `ses` provider; there is no automatic provider fallback.
- S-08 is satisfied by the notification-management migration adding `locked_until`, claimable-row, provider-ref, user-history and admin-list indexes.

### 5.2 State machine

| State | Meaning |
| --- | --- |
| `pending` | Business committed; delivery not yet attempted |
| `sent` | Provider accepted the message |
| `delivered` | Meta or provider callback confirmed delivery |
| `failed` | Final delivery failure after retries |
| `cancelled` | Superseded, disabled by role channel setting, or intentionally skipped send |

`read` is Phase 2 and is not part of Phase 1 delivery state handling.

### 5.3 Drain pass

1. Resolve global email delivery settings and select the active email provider sender (`resend` or `ses`); if unconfigured, email rows cannot be sent in this pass.
2. Claim a bounded pending batch with `FOR UPDATE SKIP LOCKED`, respecting `locked_until` lease recovery.
3. Set a short `locked_until` lease and commit the claim.
4. Render the template.
5. Check template activity, the recipient role's `notification_channel_settings` and channel-specific approval/verification gates. Protected keys (`otp_verification`, `auth_verify_email`, `auth_reset_password`, `auth_admin_invite`, `school_contact_verify`) bypass the role setting.
6. If the role/channel setting is disabled, set `status = cancelled`, `error_message = 'Channel disabled for role.'` (truncated to the column limit), clear the lease and make no provider call. Never create an alternate-channel row.
7. If an email row is claimed while the active email provider is unconfigured, clear the lease and leave the row `pending` without a provider call or attempt increment.
8. Send the row's existing channel outside the claim transaction using the active provider only.
9. Update `sent`, `failed` or `cancelled`.
10. Record `provider_ref` where a provider supplied one.
11. Apply provider retry policy to the same row and channel; never automatic cross-channel or cross-provider fallback.
12. Clear the lease.

Unspecified constants:

- Batch size.
- Drain interval.
- Provider timeout.
- Retry delay values.
- `locked_until` duration.

Do not invent these as contract values.

### 5.4 Channel rules

| Condition | Behaviour |
| --- | --- |
| Role channel disabled (non-protected key) | Cancel that pending row before provider call with `error_message = 'Channel disabled for role.'`; no alternate channel |
| Protected key with role channel disabled | Ignore role setting; existing approval/verification gates still apply |
| WhatsApp template not approved | Skip WhatsApp before provider call; no automatic email fallback |
| Recipient not WhatsApp verified | Skip WhatsApp; no automatic email fallback |
| Active email provider unconfigured | No provider call; release lease and leave the email row `pending`; no fallback to the other provider |
| Email provider fails | Mark failed; business action stands; email-only admin retry may be available through 10.11 |
| WhatsApp provider fails | Retry with backoff on same row/channel; no automatic email fallback and no admin retry |
| In-app pending | No provider call; insert/history eligibility follows role `in_app` setting unless protected |
| Duplicate send key | Ignore; do not send twice |
| Unknown or malformed WhatsApp reply | Log and ignore with `200`; no auto-reply template exists |

### 5.5 Retries, cancellation and manual retry

- Maximum automatic provider retry count is 2, using exponential backoff on the same row/channel.
- Retrying one send reuses the same `entity_ref`.
- Provider failure never rolls back the business action.
- `error_message` records failure or disabled-channel cancellation reason; never OTP/token/provider secret content.
- `provider_ref` records the provider id.
- A late provider callback does not overwrite a stronger state, including a cancelled row.
- Admin manual retry (10.11) is email-only for a failed/cancelled email row when `can_retry` is true. The worker/delivery service resets `status = pending`, `attempts = 0`, `error_message = null`, `provider_ref = null`, `sent_at = null`, `locked_until = null` on the same row/channel/template, never creates a new row and returns `409 NOTIFICATION_NOT_RETRYABLE` if not eligible or already requeued concurrently.
- Admin delivery log reads (10.10) and retry requests are API routes, not jobs and not internal-token routes.
- Changing the active email provider (10.13) does not requeue failed rows. Pending rows and manual retries use whichever provider is active when the drain or retry runs.

### 5.6 Idempotency and dedupe

- Per-send key is `(template_key, channel, entity_ref)`.
- A partial unique index applies where `entity_ref IS NOT NULL`.
- One-shot events use `<entity_id>`.
- Repeating events use `<invoice_id>:<YYYY-MM-DD>` or per-strike keys.
- The unique index dedupes retries of one send; it does not enforce one notification per entity forever.
- The notification-management migration adds `locked_until`, a claimable pending index, a `provider_ref` index, own-user history and admin-list indexes.

### 5.7 Observability

- `notification_logs` is the delivery audit. The admin product view is the redacted 10.10 log; never expose `to_address`, `payload`, template body or provider bodies there.
- Structured logs include route or worker name, status, duration, request or batch id and error code.
- Never log OTPs, tokens, full mobile numbers, document URLs, terms text or provider bodies.
- Three or more failures on one template within an hour trigger an admin alert.
- Oldest pending notification above 10 minutes triggers an alarm.
- Stuck leases require operator inspection. Clear one only after confirming no send is in flight.

### 5.8 Gaps

- No bulk redelivery, WhatsApp retry or in-app retry route exists; only row-level email retry 10.11 is approved.
- No unfiltered all-role notification reader exists; only the redacted 10.10 delivery log and own history 10.1.
- No explicit drain interval, batch size, provider timeout or lease duration is pinned.
- WhatsApp template approval is operational, not a job side effect.

## 6. WhatsApp webhook processing

### 6.1 Routes

| Endpoint | Route | Auth | Purpose |
| --- | --- | --- | --- |
| 88 | `GET /whatsapp/webhook` | Meta verify token | Verification challenge |
| 89 | `POST /whatsapp/webhook` | `X-Hub-Signature-256` | Replies and delivery callbacks |

The webhook is public at the session level. It has no teacher, school or admin role and no JWT bearer token.

### 6.2 Verification and signature

- GET echoes the Meta challenge against the configured verify token.
- POST verifies `X-Hub-Signature-256` over the raw request body.
- Bad or missing signature returns `403 FORBIDDEN` and causes no state change.
- A live event must be used to confirm signature verification before launch.

### 6.3 Reply codes

- Accept `YES <code>` and `NO <code>`.
- Resolve `requirement_teachers.short_code`.
- Confirm the sender mobile matches the teacher mobile.
- Call the same response service as endpoint 8.5.
- Only a row still in `sent` changes.
- Duplicate, stale, mismatched or unresolvable replies are logged and acknowledged with `200`.
- There is no auto-reply template for malformed or unknown replies.

### 6.4 Delivery callbacks

- Map `sent` callback to `notification_logs.status = sent`.
- Map `delivered` callback to `delivered`.
- Map `failed` callback to `failed`.
- Update `provider_ref` with the provider id.
- Updates are monotonic: a late `sent` cannot overwrite `delivered`, a failure after delivery is ignored, and duplicate events are no-ops.
- Valid but unknown events are acknowledged with `200` and no state change.

### 6.5 Retry behaviour

- Meta retries non-2xx responses.
- Every authenticated, well-formed callback returns `200`, including unknown events.
- There is no internal webhook retry worker.
- Dedupe uses provider message or event id, `provider_ref` and guarded transitions.
- Phase 1 has no webhook event table.
- If a future Meta event has non-idempotent side effects, add a dedupe table by migration.

### 6.6 Gaps

- No dedicated webhook event table.
- The notification-management migration adds a `provider_ref` index to v9.
- Unknown or malformed replies have no template.
- No one-click retry route exists for failed webhook processing.

## 7. Health endpoints

### 7.1 Public liveness

| Field | Value |
| --- | --- |
| Endpoint | 92 |
| Route | `GET /healthz` |
| Auth | None |
| Success | `200` with `status = ok` |
| Errors | None; failure is transport level |
| DB effect | None |
| Leakage | No PII, version or environment details |

Liveness proves only that the process and event loop respond. It does not prove database or provider health.

### 7.2 Internal readiness

| Field | Value |
| --- | --- |
| Endpoint | 93 |
| Route | `GET /v1/internal/health` |
| Auth | `X-Internal-Token` |
| Success | `200` with database status, latency, last daily job, pending count and oldest pending age |
| Degraded | `503` with the same body and `status = degraded` |
| Errors | `403 FORBIDDEN` for bad token |

Readiness payload fields:

- `database.ok`
- `database.latency_ms`
- `last_daily_job_at`
- `pending_notifications`
- `oldest_pending_notification_age_seconds`

Degraded conditions:

- Database check fails.
- Last successful daily run is older than expected.
- Oldest pending notification exceeds the drain threshold.

`503` is a readiness signal, not a registered business error. The response must not expose secrets, connection strings or provider bodies.

## 8. Process lifecycle

| Event | Behaviour |
| --- | --- |
| Start | API process loads env, connects Prisma, starts routes and starts the in-process drain timer |
| Normal operation | Routes, transactions, JWT checks, outbox drain, internal jobs and health endpoints remain in the API process |
| `SIGTERM` | Stop accepting new connections; stop the drain timer; wait for in-flight requests and the current drain batch; close Prisma; exit |
| Failure | systemd restarts on failure but not on clean shutdown |
| Secrets | Internal token read from the environment file with mode 0600 |

The process owns no sessions, refresh tokens, uploaded bytes, local durable queue, in-memory OTP state or in-memory rate-limit state that must survive restart.

## 9. Other recurring and operational processes

### 9.1 CI workflows

| Workflow | Trigger | Purpose |
| --- | --- | --- |
| `ci` | Pull request and main | Install, lint, typecheck, unit and integration tests |
| `deploy-web` | Vercel Git integration | Preview per PR, production on main |
| `deploy-api-staging` | Main | Staging deploy |
| `deploy-api-production` | Manual approval after staging | Production deploy |
| `nightly-backup` | GitHub Schedule | `pg_dump` to S3 with retention |
| `dependency-check` | GitHub Schedule | Audit and dependency updates |

Exact cron times for the scheduled workflows are not specified. Playwright runs on main and staging, not every PR.

### 9.2 Backups and restore checks

- AWS RDS PostgreSQL in Mumbai provides automated backups and PITR where enabled.
- `nightly-backup` writes a logical dump to S3 with retention.
- Restore checklist: confirm RDS automated backup/PITR; restore into a clean instance; run `prisma migrate deploy` if required; verify row counts for users, requirements, commissions and invoices; verify one document presigned URL; record restore time; destroy the test restore.
- Backup schedules are provider and CI settings, not business job routes.

### 9.3 Storage and log retention

- S3 lifecycle rules cover incomplete multipart uploads and old artifacts.
- CloudWatch log retention is 14 days.
- Exact S3 lifecycle durations are not specified.
- Staging EC2 should be stopped outside working hours when possible.

### 9.4 Secret rotation

- Internal job token rotates with a deploy.
- Provider keys rotate on a schedule or after exposure.
- Runbook: update SSM, restart API, verify health and smoke request.
- The internal token is never placed in a client bundle, log or response.

### 9.5 Monitoring thresholds

| Signal | Threshold |
| --- | --- |
| EC2 status | Impaired |
| CPU | Greater than 70 percent for 15 minutes |
| Disk | Greater than 80 percent |
| Memory | Greater than 85 percent |
| API 5xx | Greater than 1 percent for 5 minutes |
| API p95 | Greater than 1 second for 10 minutes |
| Oldest pending notification | Greater than 10 minutes |
| Daily job last success | Older than 26 hours |
| SSL expiry | Less than 14 days |
| Uptime | Two failed checks |
| Sentry | New high-severity issue |

Alerts go to email and team chat. Logs are Pino JSON to stdout and CloudWatch from journald. PII and secrets are scrubbed.

### 9.6 OTP windows are not jobs

- OTP is 6 digits and valid for 10 minutes.
- Rate windows are 3 per hour and 5 per day per mobile.
- Resend cooldown is 60 seconds.
- Email verification/password reset use `auth_tokens`; they write nothing to `otp_logs`.
- Rate counts are computed from Postgres after S-07, not from in-memory state.
- The hourly purge retains 48 hours of evidence after validity ends.

### 9.7 Manual operations are not jobs

- Admin daily routine covers approvals, school verification or blocking, sourcing, first-salary follow-ups, overdue invoices and notification failures.
- Expiry is scheduled; manual run is a fallback only when the timer has not run.
- A stale daily job is retried by re-POSTing the internal endpoint with the token and inspecting logs.
- No manual action may bypass the pipeline or commission contracts.

### 9.8 Explicit non-jobs

- No generic idempotency-key table.
- No auto-confirm commission.
- No auto-source teacher.
- No auto-close requirement.
- No auto-invoice.
- No auto-mark-paid.
- No late-fee or escalation job.
- No penalty for request expiry.
- No jobs table in v9.
- No webhook event table in Phase 1.
- No external broker in Phase 1.
- Invoice numbering is a database counter claimed inside the invoice transaction, not a job.

## 10. Errors used by job and health routes

| HTTP | Code | Cause |
| --- | --- | --- |
| 403 | `FORBIDDEN` | Missing or wrong internal token, or bad webhook signature |
| 500 | `INTERNAL_ERROR` | Job failure; generic response with no internal detail |
| 503 | Not a business error | Readiness degraded because of database, stale daily run or notification backlog |

Job routes do not use `422`, do not accept a business role and do not return validation details for internal tokens.

Webhook routes acknowledge authenticated, well-formed but unresolvable events with `200`. Bad signatures are `403`.

## 11. Acceptance cases

| ID | Scenario | Expected result |
| --- | --- | --- |
| AC-J01 | Daily timer fires with a valid token | `200` with daily counts and timestamps |
| AC-J02 | Daily endpoint called without a token | `403 FORBIDDEN`; no job work |
| AC-J03 | Daily endpoint called with a bad token | `403 FORBIDDEN`; no job work |
| AC-J04 | Two `sent` rows are past expiry | Both become `expired`; no reason or strike is written |
| AC-J05 | Daily job runs twice on the same rows | Second run does not rewrite already expired rows |
| AC-J06 | A teacher replies after expiry | 8.5 returns `409 INVALID_STAGE_TRANSITION` |
| AC-J07 | Commission is 30 days old with first salary received | Retention flag set; commission stays pending |
| AC-J08 | Commission is 30 days old without first salary | Retention flag set; generated eligibility stays false |
| AC-J09 | Daily job tries to confirm a commission | Not permitted; no status change |
| AC-J10 | Cancelled commission reaches 30 days | Retention predicate skips it |
| AC-J11 | Issued invoice is past due | Same-day `teacher_commission_reminder` enqueued once |
| AC-J12 | Daily job runs twice on the same due date | No duplicate reminder for the same `entity_ref` |
| AC-J13 | New day arrives and invoice is still due | New reminder key with the new date bucket |
| AC-J14 | Paid or cancelled invoice is past due | No reminder |
| AC-J15 | Daily job reports reconciliation | Not implemented; no count field is invented |
| AC-J16 | Daily run fails | Logs to journald and CloudWatch; last-success timestamp stays stale |
| AC-J17 | Daily last success is older than 26 hours | Alarm fires |
| AC-J18 | Operator re-POSTs the daily endpoint | Same predicates apply; safe repeat |
| AC-J19 | Hourly timer fires with a valid token | `200` with OTP/auth cleanup counts |
| AC-J20 | OTP row is older than 48 hours after S-07 | Row deleted |
| AC-J21 | OTP row is younger than 48 hours | Row retained even if close to code expiry |
| AC-J22 | Hourly job runs before S-07 | Not used as rate limiter; purge contract is not active |
| AC-J23 | Outbox has pending rows | Drain claims a bounded batch with a lease |
| AC-J24 | Two drainers claim the same pending rows | `FOR UPDATE SKIP LOCKED` plus lease prevents double send |
| AC-J25 | WhatsApp template is not approved | WhatsApp skipped; no automatic email fallback |
| AC-J26 | Recipient is not WhatsApp verified | WhatsApp skipped; no automatic email fallback |
| AC-J27 | WhatsApp provider fails | Retried twice on same row/channel; no email fallback and no admin retry |
| AC-J28 | Email provider fails | Notification marked failed; business action remains committed; 10.11 email retry available when prerequisites pass |
| AC-J29 | In-app pending with role setting enabled | No provider call; state moves without external delivery |
| AC-J30 | Duplicate send key is seen | Existing delivery is reused; no second send |
| AC-J31 | Three template failures occur in one hour | Admin alert fires |
| AC-J32 | Oldest pending notification exceeds 10 minutes | Alarm fires |
| AC-J33 | Stuck claim lease is found | Operator confirms no send in flight before clearing it |
| AC-J34 | GET webhook receives a valid challenge | Challenge echoed |
| AC-J35 | POST webhook has a bad signature | `403 FORBIDDEN`; no state change |
| AC-J36 | Teacher sends `YES <code>` from the correct mobile | Same service as 8.5 moves `sent` to `interested` |
| AC-J37 | Teacher sends `NO <code>` from the correct mobile | Same service as 8.5 moves `sent` to `rejected` |
| AC-J38 | Code already answered or sender mismatches | Log and ignore with `200` |
| AC-J39 | Delivery callback arrives after a stronger state | Monotonic rule prevents downgrade |
| AC-J40 | Unknown but authenticated callback arrives | `200`; no state change |
| AC-J41 | Malformed reply arrives | Log and ignore; no invented auto-reply template |
| AC-J42 | `GET /healthz` is called | `200` with `status = ok`; no DB claim |
| AC-J43 | Internal health sees a stale daily run | `503 degraded` with health body |
| AC-J44 | Internal health sees an old pending backlog | `503 degraded` with health body |
| AC-J45 | Internal health sees a healthy database and fresh daily run | `200` with health body |
| AC-J46 | `SIGTERM` arrives during a drain batch | New work stops; current batch finishes; Prisma closes; process exits |
| AC-J47 | Role channel setting is disabled while a row is pending | Row cancelled before provider call with `error_message = 'Channel disabled for role.'`; no alternate-channel row |
| AC-J48 | Protected key has role setting disabled | Existing approval/verification path proceeds; role setting ignored |
| AC-J49 | Admin reads 10.10 delivery log | Redacted projection only; no `to_address`, `payload`, template body or provider bodies |
| AC-J50 | Admin retries eligible failed/cancelled email | Same row reset pending with attempts/error/provider ref/sent/lock cleared; no new row |
| AC-J51 | Active email provider is unconfigured | No provider call; email row lease released and row stays `pending`; no other provider or channel attempted |
| AC-J52 | Admin switches email provider while an email row is pending | Next drain uses only the newly active provider; no new row and no fallback to the prior provider |
| AC-J51 | Admin retries pending, sent, delivered, WhatsApp or in-app row | `409 NOTIFICATION_NOT_RETRYABLE`; row unchanged |

## 12. Open items and risks

| ID | Item | Impact | Handling |
| --- | --- | --- | --- |
| 12.1 | Scheduler platform conflict | Old sources say Render Cron | Use current systemd timers; Render Cron is historical only |
| 12.2 | Hourly job contents conflict | API and technology disagree about notification drain and outcome recording | Follow API contract; treat drain as separate; flag for confirmation |
| 12.3 | Invoice and commission reconciliation undefined | Technology names a job with no contract | Do not implement or report counts until specified |
| 12.4 | Job outcome has no table | Technology says record outcome | Use logs and metrics; no jobs table by implication |
| 12.5 | Drain interval and batch size undefined | Operational tuning missing | Do not treat as business rule; pin before launch |
| 12.6 | Provider timeout and retry delay values undefined | Failure behaviour incomplete | Use only API error contract behaviour; pin values before launch |
| 12.7 | `locked_until` duration undefined | Lease duration is operational configuration | S-08 migration adds the column; duration still needs configuration |
| 12.8 | S-07 launch gate | OTP rate evidence and purge cannot work on v9 | Complete migration before launch |
| 12.9 | S-08 migration implementation | v9 has no claim lock or provider index until the notification-management migration is applied | Implement and verify migration before launch |
| 12.10 | Bulk redelivery and WhatsApp/in-app retry are unsupported | Admin surface is limited to redacted 10.10 log and same-row email 10.11 retry | Keep the approved routes; do not invent bulk or cross-channel retry |
| 12.11 | Webhook event table absent | Dedupe relies on provider reference and monotonic state | Accept for Phase 1; add by migration only if new events need it |
| 12.12 | Unknown reply has no template | No auto-reply for malformed code | Log and ignore with `200` |
| 12.13 | Strict 48h versus daily expiry | Late responses can be accepted before job runs | Accept MVP behaviour or change 8.5 to check `expires_at` |
| 12.14 | Retention predicate conflict | Older prose adds active-teacher check | Follow API predicate; needs confirmation if active check is required |
| 12.15 | Reminder invoice wording conflict | Invoiced versus issued | Follow API predicate; needs confirmation |
| 12.16 | Generated eligibility wording | Prose says re-evaluate generated flag | Write source flags only; generated column derives automatically |
| 12.17 | Stale SQL comment | SQL says 13 keys for all channels | Authoritative target is 23 keys and 52 rows; baseline is 15/40 |
| 12.18 | Stale SOP cross-reference | Points to wrong superseded section | Use current API endpoints 90-93 |
| 12.19 | CI schedule times undefined | Backup and dependency check times not pinned | Keep as CI configuration, not contract |
| 12.20 | S3 lifecycle duration undefined | Retention duration not pinned | Keep as provider configuration, not contract |

## 13. Approvals, pins and change log

### 13.1 Approvals

| Role | Name | Date |
| --- | --- | --- |
| Owner | [fill at sign-off] | [fill] |
| Engineering | [fill at sign-off] | [fill] |
| Operations | [fill at sign-off] | [fill] |

### 13.2 Pins

| Document | Version | Role |
| --- | --- | --- |
| `docs/JOBS.md` | v1.8 | This document |
| `docs/API.md` | v1.14 | Endpoints 88-93, admin audit 7.16, admin inbox 8.23-8.24, notification log/retry 10.10-10.11, email delivery settings 10.12-10.13 and error contract |
| `docs/PIPELINE.md` | v1.5 | Pipeline transitions and expiry boundary |
| `docs/MESSAGES.md` | v1.11 | Message templates, channel presence, role settings and content rules |
| `docs/SCREENS.md` | v2.6 | Screen inventory, navigation and screen-to-API mapping |
| `docs/UI_DESIGN.md` | v2.2 | Visual system and component-styling reference |
| `docs/PERMISSIONS.md` | v1.14 | Internal token boundary, dynamic admin RBAC and role exclusions |
| `docs/PRD.md` | v1.7 | Product constraints |
| `docs/SCHEMA.md` | v1.14 | v9 baseline plus verification, admin-master, notification-management, email-delivery, pipeline-gap, requirement-options, notification-read-state and admin-rbac-audit target schema (46 tables) |
| `docs/TECHNOLOGY.md` | v1.6 | Timers, outbox, observability and launch gates |
| `docs/DECISIONS.md` | v1.13 | Decision register |
| `docs/API_ERROR_SPECIFICATION.md` | v2.14 | Envelope and error registry |
| `docs/BUSINESS_RULES.md` | v1.4 | Canonical job intents |
| `docs/ADMIN_SOP.md` | v1.8 | Manual remedies |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 | Baseline schema |
| `apps/api/prisma/seed.sql` | v8 | Template keys and seeded rows |
| `SYSTEM_ARCHITECTURE.md` | v1.1 | Superseded; historical only |

### 13.3 Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.8 (admin RBAC and audit retention) | 2026-12-26 | Daily job adds `audit_logs_purged` for purging `admin_audit_logs` older than 2 years; inventory and idempotency updated. No new timer, route or template. Re-pinned API v1.14, SCHEMA v1.14, error spec v2.14, PERMISSIONS v1.14, SCREENS v2.6, MESSAGES v1.11, UI_DESIGN v2.2, TECHNOLOGY v1.6, DECISIONS v1.13 and ADMIN_SOP v1.8. |
| v1.7 (strict single-request rule) | 2026-12-24 | Documented that an expired `requirement_teachers` row cannot be re-sent through 8.1; the pair is permanently ineligible and replacement requires a different teacher. No job behavior or route changed. |
| v1.6 (email delivery settings) | 2026-12-23 | Added runtime Resend/SES active-provider resolution from `email_delivery_settings`, unconfigured-provider hold as `pending` with no provider call or fallback, and provider-switch semantics; no timer or job route added. |
| v1.5 (notification management) | 2026-12-22 | Closed S-08 migration dependency in the target schema; added role channel settings gate, protected-key bypass, cancellation of disabled pending rows and explicit no automatic cross-channel fallback; documented redacted admin log 10.10 and same-row email-only retry 10.11. No job route added. |
| v1.4 (admin master filters) | 2026-12-06 | Pins aligned to API v1.5 (125 endpoint ids; 124 live), PERMISSIONS v1.7 and error spec v2.7. No job behaviour changed. |
| v1.3 (admin master data) | 2026-12-06 | Pins aligned to API v1.4 (123 endpoint ids; 122 live) and SCHEMA v1.6 (38 tables). No job behaviour changed. |
| v1.0 (ui design alignment) | 2026-11-25 | Pinned `docs/UI_DESIGN.md` v1.0 as the visual system and component-styling reference. No job behaviour changed. |
| v1.0 (screens alignment) | 2026-11-25 | Pinned `docs/SCREENS.md` v1.0 as the screen inventory and navigation reference. No job behaviour changed. |
| v1.2 (8.6 school interview response) | 2026-12-22 | Pins and template counts aligned to 23/52 after adding `school_interview_response` (email + in-app); no job behaviour changed. |
| v1.2 (school verification) | 2026-12-06 | Pins and template counts aligned to 22/50 and 120 operations; submission/contact-verification messages use the existing outbox drain. No job behaviour changed. |
| v1.1 (onboarding alignment) | 2026-12-05 | Pins and template counts aligned to 20/47 and 110 operations; approval-result messages use the existing outbox drain. No job behaviour changed. |
| v1.1 (custom auth) | 2026-11-30 | Hourly job now also cleans `auth_tokens` and `auth_sessions`; auth email templates raise target to 18/43; RDS backup/restore wording. |
| v1.0 (messages alignment) | 2026-11-25 | Pinned `docs/MESSAGES.md` v1.0 as the message template and channel reference. No job behaviour changed. |
| v1.0 | 2026-11-25 | Initial jobs specification. Defines the two internal job endpoints, systemd timers, expiry, retention flag completion, overdue reminders, notification outbox drain, WhatsApp webhook processing, health endpoints, process lifecycle, operational schedules, acceptance cases and open conflicts. Adds no route, error code, table, template or job side effect. |
