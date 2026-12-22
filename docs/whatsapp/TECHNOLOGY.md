# WhatsApp Broadcast Module — Technology

| Item | Details |
| --- | --- |
| Document | `docs/whatsapp/TECHNOLOGY.md` v1.11 |
| Status | v1.11 (2026-12-21) |
| Inherits | Express 5, Prisma 7, PostgreSQL, Next.js App Router, no Redis/BullMQ (`docs/TECHNOLOGY.md` §6, `docs/PRD.md` §9) |

**One line:** one Express process serves the API, checks webhook signatures on a raw-body path, and drips campaign sends from an in-process tick against Postgres. It has the same shape as the marketplace outbox.

## Doc set

Siblings in this module: `docs/whatsapp/README.md`, `docs/whatsapp/PRD.md`, `docs/whatsapp/SCREENS.md`, `docs/whatsapp/API.md`, `docs/whatsapp/SCHEMA.md`, `docs/whatsapp/TECHNOLOGY.md`, `docs/whatsapp/JOBS.md`, `docs/whatsapp/MESSAGES.md`, `docs/whatsapp/DECISIONS.md`, `docs/whatsapp/UI.md`.

## 0. How to read this document

This document owns how the module is built inside the existing apps. It does not repeat the stack, the middleware chain or the error handler. It says where the module plugs in and what it adds.

## 1. Module map

| Layer | New file(s) | Notes |
| --- | --- | --- |
| Routes | `apps/api/src/routes/whatsapp/webhook.ts`, `admin.ts`, `accounts.ts` | Webhook is public; admin router mounts at `/v1/admin/whatsapp` with `/accounts` mounted before it |
| Services | `apps/api/src/services/whatsapp/accounts.ts`, `account-context.ts`, `audiences.ts`, `audience-context.ts`, `graph.ts`, `webhook.ts`, `broadcast.ts`, `templates.ts`, `contacts.ts`, `conversations.ts`, `settings.ts`, `events.ts` | Business logic, no Express types; `account-context.ts` and `audience-context.ts` are `AsyncLocalStorage` contexts; `events.ts` is the in-process post-commit inbox event hub |
| Lib | `apps/api/src/lib/whatsapp-credentials.ts`, `csv.ts`, `phone.ts`, `meta-signature.ts` | AES-256-GCM credential encryption, CSV parser, E.164 normaliser, HMAC verifier |
| Dependency | `multer` | Parses the multipart CSV upload in memory, 5 MB limit (`W-D47`) |
| Contracts | `packages/contracts/src/whatsapp.ts` | Zod schemas shared with `apps/web` |
| Web | `apps/web/src/app/admin/whatsapp/**`, `apps/web/src/components/whatsapp/whatsapp-account-provider.tsx`, `whatsapp-account-switcher.tsx`, `whatsapp-account-dialog.tsx`, `whatsapp-audience-switcher.tsx`, `whatsapp-audience-manager.tsx`, `whatsapp-inbox-events.tsx`, `apps/web/src/lib/whatsapp-events.ts`, `apps/web/src/lib/api-client.ts` (additions) | Per `SCREENS.md`; the account provider resolves `?account=<id>` and `?audience=<id>`, scopes every API call and SSE URL, keeps the audience selection per account in session storage, and uses a full reload on switch; one ref-counted SSE subscriber invalidates the TanStack Query inbox keys |
| Env | `apps/api/src/config.ts`, `apps/api/.env.example` | §4 |

## 2. Mounting

### 2.1 Webhook before the JSON parser

The webhook needs the raw body for HMAC. `express.json` is applied globally at `apps/api/src/app.ts:53`, so the webhook router is mounted before that line, with `express.raw({ type: 'application/json', limit: '1mb' })` on its POST handler only:

```text
app.use(healthRouter)
app.use('/whatsapp/webhook', whatsappWebhookRouter)   // raw body inside this router
app.use(express.json(...))                            // existing line, unchanged
app.use('/v1/admin/whatsapp/accounts', whatsappAccountsRouter)
app.use('/v1/admin/whatsapp', adminWhatsAppRouter)
```

The admin account router is mounted before the general admin router so `W42`–`W44` are not captured by the module account middleware.

### 2.3 Brand account context and credentials

- `wa_accounts` is the tenant boundary (`W-D99`). Every business query and write filters or stamps `account_id`.
- Operator requests resolve the optional `account_id` query parameter in the admin router middleware, defaulting to the default account, and run the handler inside `runWithWhatsappAccount(account, ...)` backed by `AsyncLocalStorage`. Services read the current account from that context.
- Non-GET operator requests on an inactive account return `409 ACCOUNT_INACTIVE`. Account-scoped reads and SSE remain available. Deactivation pauses running campaigns with `paused_reason = operator`.
- Webhooks resolve the account from `{webhook_key}` (or the default account for the legacy path) and run inside the same account context; inactive accounts answer `409 ACCOUNT_INACTIVE`.
- Jobs iterate active accounts and run each account's work in its own context. Account-specific settings, daily windows, warm-up and rate limiting use the account timezone.
- Credentials are encrypted with AES-256-GCM using `WHATSAPP_CREDENTIALS_KEY` (32 bytes base64 or 64 hex chars; required in production, development fallback only in non-production). Stored format is `enc:v1:<iv>:<tag>:<ciphertext>`. Legacy plaintext values remain readable and are encrypted at startup or on next save (`encryptLegacyWhatsappCredentials`).

- `GET /whatsapp/webhook` needs no body; it echoes `hub.challenge`.
- For a valid callback, the webhook handler never throws to the global error handler. It always answers `200 { received: true }`.
- The admin router sits next to `adminRouter` (`apps/api/src/app.ts:62`) and reuses the same admin auth middleware.

### 2.2 Router placement and CORS

The existing CORS allow-list (`apps/api/src/app.ts:44-52`) already covers the web app. Webhook calls come from Meta with no `Origin`, which `cors` allows for non-browser requests by default.

### 2.4 Audience context and isolation

- `wa_audiences` is the per-account work-stream boundary (`W-D100`), below the `wa_accounts` tenant boundary. Every account gets a default `General` audience; GET routes under W0 resolve the optional `audience_id` query parameter (validated as UUID, else `400 VALIDATION_ERROR`) or the account's default, reject cross-account/unknown ids with `404 AUDIENCE_NOT_FOUND`, and run the handler inside `runWithWhatsappAudience(audience, ...)` backed by `AsyncLocalStorage`.
- Audience-scoped work uses `getWhatsappAudienceId()` from the context: contact lists/details and imports, template lists/creation/new versions, campaign lists/creation/preview/actions and inbox lists. Settings, tags, accounts, template submit/sync/disable, campaign detail/recipients and audience management stay account-scoped. Row-id reads look up by `account_id`; moves and assignments explicitly validate both records belong to the same account.
- Services that change ownership or create owned rows call `assertActiveWhatsappAudience` / active-audience checks (`AUDIENCE_INACTIVE`), including contact add/import/move, template creation/new version/assignment, campaign create/preview/start/resume/retry, and template inbox sends. Deactivation in W47 atomically pauses that audience's `running` campaigns and sets the operator pause; campaign drip queries and resume automation filter on `target_audience.is_active = true` (`broadcast.ts`), so inactive audiences neither start due campaigns nor send.
- Accounts are still isolated by `account_id`; audience ids never replace account filters. Phone uniqueness remains `(account_id, phone_e164)`, and template live/version uniqueness remains per account, so a contact or template cannot be duplicated across audiences. Dashboard W23 stays account-wide and adds `audience_breakdown`; W17 accepts `inbox_scope` to select the default audience filter, all account threads or unassigned contacts.

## 3. Graph client

`services/whatsapp/graph.ts`

| Function | Graph call |
| --- | --- |
| `sendTemplate(phoneNumberId, to, templateName, language, components)` | `POST /{version}/{phone_number_id}/messages` with `type=template` |
| `sendText(phoneNumberId, to, body)` | `POST /{version}/{phone_number_id}/messages` with `type=text` |
| `sendMedia(phoneNumberId, to, kind, mediaId, caption)` | `POST /{version}/{phone_number_id}/messages` with `type=image|document` |
| `submitTemplate(wabaId, payload)` | `POST /{version}/{waba_id}/message_templates` |
| `listTemplates(wabaId)` | `GET /{version}/{waba_id}/message_templates?fields=id,name,status,category,language,rejected_reason,components` |
| `getMedia(mediaId)` / `downloadMedia(url)` | `GET /{media_id}`, then the returned URL |
| `uploadMedia(phoneNumberId, file)` | `POST /{version}/{phone_number_id}/media` |

Rules:

- Base URL is `https://graph.facebook.com/{version}`. The version resolves from the current account's `wa_settings.meta_graph_version`, then `META_GRAPH_VERSION`, then the default.
- Every call sends `Authorization: Bearer ${accessToken}`. The token resolves from the current account's `wa_settings.whatsapp_access_token`, then `WHATSAPP_ACCESS_TOKEN`. It is never logged, never returned in an error body, never sent to the browser, and the settings API returns only a masked suffix.
- Timeout is 15 s via `AbortSignal.timeout`. Retry once on `5xx` and network errors after 500 ms; never retry a `4xx`.
- Graph `error` objects become `{ code: error.code, message: error.message, type: error.type }`. They are stored as `error_code` / `error_message` on the recipient or surfaced as `META_*` module errors.
- A `429` from Graph opens a module-level back-off window (see `JOBS.md` W-J1) instead of failing the whole campaign.
- Errors are split into retryable and permanent (`W-D17`). Retryable: `130429`, `131048`, `131016`, and any `5xx`. Permanent: `131026`, `131047`, `132000`, `132012`, `131042`, `131056`. Only retryable errors back off; permanent ones fail the recipient and are never looped.
- Template submit (`W10`) keeps the previous approved row available while a new version is submitted. Graph is called first; on success the new row is `pending` and the old row stays approved. Approval in `W11`/`W-J2` promotes the new row and disables the old one in one transaction; rejection restores a previously disabled approved row when none is approved (`W-D51`). Submit is refused while an active campaign uses the old row or it is an acknowledgement template; campaigns and acknowledgement settings refuse an old approved version while a newer version is pending.

## 4. Configuration

Added to `environmentSchema` in `apps/api/src/config.ts`, and documented in `apps/api/.env.example`. Each value resolves **settings row → env var → default** (`W-D39`); credentials and sending limits are editable on `SCR-W-09`.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `WHATSAPP_PHONE_NUMBER_ID` | yes in production unless set in settings | — | Sender number id; webhook routing check |
| `WHATSAPP_WABA_ID` | yes in production unless set in settings | — | Template submission |
| `WHATSAPP_ACCESS_TOKEN` | yes in production unless set in settings | — | Permanent system-user token |
| `WHATSAPP_APP_SECRET` | yes in production unless set in settings | — | `X-Hub-Signature-256` verification |
| `WHATSAPP_VERIFY_TOKEN` | yes in production unless set in settings | — | Challenge handshake |
| `WHATSAPP_CREDENTIALS_KEY` | yes in production | — | AES-256-GCM key for credential encryption at rest (32 bytes base64 or 64 hex chars) |
| `WA_GRAPH_MODE` | no | `live` | `live` calls Graph; dev-only `simulator` returns deterministic message ids without credentials. Startup rejects `simulator` when `NODE_ENV=production`. |
| `META_GRAPH_VERSION` | no | `v21.0` | Graph version |
| `WA_SEND_RATE_PER_SECOND` | no | `30` | Token-bucket refill; Meta allows 80 per number, and the rest is headroom for replies |
| `WA_SEND_BURST` | no | `30` | Bucket capacity; equal to the refill rate so no one-second window can exceed 30 |
| `WA_DRIP_INTERVAL_MS` | no | `3000` | Campaign tick interval; one recipient per campaign per tick; range 1000–30000 (`W-D58`) |
| `WA_WINDOW_HOURS` | no | `24` | Customer-service window |
| `WA_SAME_NUMBER_MIN_GAP_SECONDS` | no | `5` | Minimum gap between two sends to the same number (`131056` guard) |
| `WA_MARKETING_CAP_HOURS` | no | `48` | Hours between marketing broadcasts to one contact (`W-D19`) |
| `WA_WARMUP_DAY1_CAP` | no | `200` | Sends allowed on the number's first day (`W-D21`) |
| `WA_WARMUP_DAY2_CAP` | no | `500` | Sends allowed on day 2 |
| `WA_WARMUP_MID_CAP` | no | `1000` | Sends allowed on days 3-7; the tier limit applies from day 8 |
| `WA_NUMBER_FIRST_USED_AT` | no | — | ISO date the 7-day ramp counts from; unset starts day 1 at the first successful send (`W-D45`) |

`superRefine` treats the five WhatsApp variables as optional because a settings row can supply them; production readiness is checked at runtime on first use, not only at startup. If a credential is absent from both settings and env, the module's routes return `503 WHATSAPP_NOT_CONFIGURED` and the webhook answers `503`.

`wa_settings` (`SCHEMA.md` §14) stores per-account `promotional_words`, `short_link_domains`, `optout_words` (default `stop`, `unsubscribe`), `optin_words` (default `start`), the two acknowledgement template ids, every `WA_*` limit above, the five WhatsApp credentials and `meta_graph_version`. `drip_batch_size` does not exist (`W-D58`). `null` or an empty string means "fall back". Settings changes apply on the next tick or request without a redeploy. Each account resolves its own settings row, then env, then defaults; day boundaries use the account's timezone. Credentials are encrypted at rest with AES-256-GCM (`enc:v1:` format, `WHATSAPP_CREDENTIALS_KEY`), masked in `W29` and never returned in full.

## 5. Webhook processing

| Step | Where | Rule |
| --- | --- | --- |
| 1. Resolve & verify | route, `lib/meta-signature.ts` | Resolve the account by `{webhook_key}` (legacy path uses default), reject unknown keys `404` and inactive accounts `409`; `crypto.timingSafeEqual` over `sha256(hmac(account appSecret, rawBody))`; the secret resolves from that account's settings then env |
| 2. Parse | route | `JSON.parse` of the raw buffer; malformed → `400 VALIDATION_ERROR` |
| 3. Filter | route | `object === 'whatsapp_business_account'` and `metadata.phone_number_id` equals the account's configured id from settings or env |
| 4. Process | `services/whatsapp/webhook.ts` | Runs in the account context; one short transaction scoped by `account_id`; no Graph call, no S3 call |
| 5. Acknowledge | route | respond `200 { received: true }` once the transaction commits |

**No broker:** the webhook does not queue a general event row for a worker. It applies the event directly through `wa_webhook_events` (the dedupe key) and `wa_outbound_queue` (only for acknowledgement sends), but every write is short and safe to repeat:

1. The route applies the event through the service in one transaction: insert into `wa_webhook_events` (the real dedupe key), then an insert into `wa_messages` (inbound) or an update on both `wa_campaign_recipients` and `wa_messages` (status), plus counters.
2. A STOP/START acknowledgement is written to `wa_outbound_queue` in the same transaction; it is never sent inside the webhook (`W-D38`).
3. The transaction is cheap: no Graph call, no S3 call, no template lookup.
4. Media is left with `download_status = 'pending'` for `JOBS.md` W-J3, which does the slow fetch later.

A slow or failing Meta event therefore costs one short transaction, not a held request. `JOBS.md` owns everything slow.

If the transaction fails for any reason other than a constraint violation, the route answers `500` so Meta retries. Two constraint violations are handled by name: `uq_wa_webhook_events_key` means a redelivery and is answered `200`, and `uq_wa_messages_wamid` means the same message arrived twice and is also answered `200`. An unknown `wamid` on a status event is answered `502` so Meta redelivers after the send commits.

This keeps the acknowledgement down to milliseconds, and every side effect is idempotent by the event key and by `wamid`.

## 6. Sending and the drip worker

`services/whatsapp/broadcast.ts` owns:

- `claimBatch(campaignId, 1)` — selects one `queued` row with `next_attempt_at <= now()` and (`claimed_at IS NULL` or `claimed_at < now() - interval '10 minutes'`) `FOR UPDATE SKIP LOCKED`, sets `claimed_at = now()`, and fills in its variables. The Graph call happens outside the claim transaction to keep transactions short, and a successful call sets `status = 'sent'`, `wamid`, `sent_at` and `claimed_at = NULL` (`W-D48`).
- `tokenBucket` — a bucket owned by the scheduler leader process with the configured send rate (settings, then `WA_SEND_RATE_PER_SECOND`) and burst (settings, then `WA_SEND_BURST`). A `429` sets `blockedUntil = now + 60s`. Manual inbox sends use the same bucket.
- `drainQueue` in `services/whatsapp/broadcast.ts` — drains `wa_outbound_queue` for acknowledgement sends on the same tick. It uses the same rate and no `wa_campaign_recipients` row.
- Variable resolution — a `fixed` value or a `field` lookup on the snapshot contact. A null value becomes an empty string. `TEMPLATE_VARIABLES_MISMATCH` is raised only when the mapping itself is missing, never at send time.
- Limit resolution — every `WA_*` value resolves from the settings row first, then env, then the documented default, and is read per tick so a settings save applies without a restart.
- Retry scheduling — a retryable failure sets `next_attempt_at` to now plus 1, 2, 4, 8 or 16 minutes; the fifth failure is terminal. Manual `retry_failed` resets `attempts`, errors, claim and next time (`W-D49`).
- Daily guard — a due `scheduled` campaign waits while quality is blocked or usage is at least 75%; a `usage_guard` pause resumes at 00:00 IST; start/resume above 75% is refused (`W-D50`).

Lifecycle:

- The drip interval starts in `apps/api/src/server.ts` next to the existing outbox drain interval, and stops on shutdown like the outbox (`docs/TECHNOLOGY.md` §9.11).
- The number-health sync (`W-J6`) runs once at startup, then every 5 minutes. Until a check returns a non-`GREEN` rating, sending is allowed (`API.md` W24). Health is stale after 15 minutes (`W-D63`); when a health row exists and is stale, W-J1 skips campaign sends until a fresh check arrives (`W-D92`).
- One process only. Multi-process is out of scope (`docs/TECHNOLOGY.md` §A12 reasoning). If a second process is ever added, the `FOR UPDATE SKIP LOCKED` claim already makes the drip safe.
- The webhook is idempotent by `wamid` and status rank, so a duplicate delivery from Meta cannot double-count.

## 7. Inbound window and suppression

- The customer-service window is derived: `now() < last_inbound_at + window hours` (settings, then `WA_WINDOW_HOURS`). No column and no job are needed.
- `STOP` / `UNSUBSCRIBE` and stop-word button/list replies are handled in the webhook service, in the same transaction as the inbound insert (`W-D43`). The first STOP suppresses and sets `opt_in = false`; the acknowledgement is a `wa_outbound_queue` row, not a synchronous Graph call. `START` unsuppresses and sets `opt_in = true` and queues the opt-in acknowledgement. A repeated STOP sends nothing.

## 7b. Real-time inbox invalidation

The inbox uses authenticated Server-Sent Events (`W41`, `W-D97`) instead of WebSockets, because updates are one-way invalidation hints and natively reconnectable. `apps/api/src/services/whatsapp/events.ts` keeps an in-process set of subscribers keyed by `account_id` and open streams; services publish an `inbox.updated` event with the account's `account_id` only after the owning transaction commits, with `scope = 'inbox'` for list/summary/thread-visible changes and `scope = 'thread'` for thread-only changes. The stream resolves the optional `account_id` query parameter (default account when omitted) and delivers only that account's events. The route writes JSON `data:` frames, a `retry: 5000` hint, and a heartbeat comment every 15 s. It authenticates with the existing Bearer guard; tokens never appear in query strings, and `EventSource` is not used because it cannot send an `Authorization` header.

On the web side, `apps/web/src/lib/whatsapp-events.ts` owns one module-level, ref-counted stream using `fetch` streaming with Bearer auth, with the selected `account_id` in its URL. `WhatsappInboxEventsBridge` is mounted in `AppShell` for admin WhatsApp routes and invalidates `['admin','whatsapp','conversations']`, `['admin','whatsapp','summary']` and the matching thread query; on reconnect it invalidates all of those queries to recover missed events. Inbox and thread polling stay at 60 s while the stream is connected and drop to 10 s while connecting or disconnected; both run only while the tab is visible. A failed stream schedules exponential reconnect with jitter. The hub has no replay or `Last-Event-ID`; the durable source remains PostgreSQL and queries refetch from it. Because the hub is in-process, adding a second API instance requires replacing publish/subscribe with Redis Pub/Sub or PostgreSQL `LISTEN/NOTIFY` behind the same functions.

## 8. Media

- Inbound: the webhook stores `media_id` and `mime_type` with `download_status='pending'`. `JOBS.md` W-J3 calls `GET /{media_id}` for a temporary URL, downloads the file, and stores it in the existing S3 bucket (`docs/TECHNOLOGY.md` §15) under account-scoped key `wa/inbound/{account_id}/{conversation_id}/{message_id}`.
- A Meta `404` on the media id sets `download_status='expired'`. Download retries stop after 3 attempts.
- Stored inbound media is deleted after 30 days; the message stays with `storage_key = NULL` and `download_status = 'expired'` (`W-D61`).
- Outbound images and documents are deferred for the first release (`W-D32`). Templates with an image/video header are blocked with `MEDIA_TEMPLATE_UNSUPPORTED` (`W-D61`). No presign route is added now.

## 9. Failure handling

| Failure | Behaviour |
| --- | --- |
| Graph 5xx / network | One retry; then the recipient is `failed` with `error_code`; the campaign continues |
| Graph 429 | Bucket blocked for 60 s, doubling to a 10-minute cap; `blockedUntil` is respected; the campaign stays `running` |
| Graph 400 (bad template variable) | Recipient `failed`; the campaign continues |
| DB down | Route answers 500; Meta retries; the drip pauses and resumes on the next tick |
| Config missing | `503 WHATSAPP_NOT_CONFIGURED`; the webhook answers 503 so Meta retries after configuration |

## 10. Security

- The token, app secret and verify token can live in env or in per-account `wa_settings` (`W-D39`, `W-D99`). Stored values are encrypted at rest with AES-256-GCM (`enc:v1:` format) using `WHATSAPP_CREDENTIALS_KEY`; legacy plaintext remains readable and is encrypted at startup or on next save. The Settings API returns only `configured` flags and a masked suffix, never the full value. They are never logged and never sent to the browser. Any error object is stripped of `Authorization` before logging.
- Rotating a credential is a settings save or an env change plus a redeploy, depending on its source.
- The webhook selects an account by unguessable `webhook_key` (or the default on the legacy path), then checks the signature with that account's app secret before any effect. A bad signature is `403` and writes nothing; an unknown key is `404`; an inactive account is `409` and writes nothing.
- Admin routes rely on the existing role check. No new permission. Settings is admin-only like every other route here.

## 11. Testing

| Layer | What |
| --- | --- |
| Unit | CSV parser (quotes, CRLF, BOM, ragged rows); phone normaliser; signature verifier; status-rank guard; variable resolver |
| Integration (`apps/api/test`) | Import → campaign → drip with a stubbed Graph client; webhook POST with a valid and an invalid signature; duplicate `wamid`; `delivered` after `read`; STOP/START queue and acknowledgement; settings values overriding env; masked credentials; multi-account CRUD/validation, contact isolation, credential encryption and keyed webhook resolution, default/deactivation lifecycle and campaign pausing (`whatsapp-accounts.test.ts`) |
| Contract | Zod schemas in `packages/contracts/src/whatsapp.ts` parse every fixture |
| Manual | 50-recipient broadcast to the operator's number per `PRD.md` §9 |

## 12. Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.0 | 2026-12-10 | Initial technology note. |
| v1.1 | 2026-12-10 | Throttle defaults lowered under 80 MPS; same-number gap, warm-up and marketing-cap vars; retryable vs permanent error classes. |
| v1.2 | 2026-12-10 | `WA_WARMUP_MID_CAP` for the 7-day ramp (`W-D21`); 75% usage guard (`W-D25`). |
| v1.3 | 2026-12-11 | Gap-closing pass: settings-first configuration with env fallback and masked credentials, `wa_settings`/`wa_outbound_queue` services, startup health sync, `multer` upload parser, outbound media deferred, queue drain on the drip tick, and corrected webhook event-table wording. |
| v1.4 | 2026-12-11 | Final pre-implementation pass: one 3-second send gap with no batch setting, 10-minute claims, 1/2/4/8/16-minute retries, daily guard and midnight auto-resume, template submit ordering, 5-minute health sync with 15-minute staleness, 3-try media download and 30-day media retention. |
| v1.5 | 2026-12-13 | Added `WA_GRAPH_MODE`: production stays on live Graph, while non-production can use the in-process simulator for Phase 1 send and webhook verification. |
| v1.6 | 2026-12-16 | Added W-D90: scheduler jobs run only on the instance holding a Postgres advisory lock. |
| v1.7 | 2026-12-16 | Added W-D92: stale number-health data blocks campaign sends until refreshed. |
| v1.8 | 2026-12-20 | Added W41 authenticated SSE inbox invalidation with post-commit in-process event publishing and one ref-counted web subscriber (`W-D97`). |
| v1.9 | 2026-12-20 | Updated template versioning (`W-D51`): a new version is pending alongside the approved row; approval promotes and disables, rejection restores a prior disabled row when no approved row exists. |
| v1.10 | 2026-12-20 | Added brand accounts (`W-D99`): per-account context, settings, credentials and webhook keys; AES-256-GCM credential encryption with `WHATSAPP_CREDENTIALS_KEY`; account-scoped SSE, media keys and jobs; account provider/switcher on the web. |
| v1.11 | 2026-12-21 | Added per-account audiences (`W-D100`): `audiences.ts`/`audience-context.ts`, optional `audience_id` context middleware, active-audience guards, audience-scoped queries and campaign filtering, W45–W48 routes, dashboard breakdown, inbox scope, and the web audience provider/switcher/manager. |