# WhatsApp Broadcast Module — Jobs

| Item | Details |
| --- | --- |
| Document | `docs/whatsapp/JOBS.md` v1.16 |
| Status | v1.16 (2026-12-21) |
| Inherits | In-process scheduling and shutdown rules from `docs/TECHNOLOGY.md` §9.11 and §14, `docs/JOBS.md` |

**One line:** six loops — campaign drip, standalone outbound queue, template sync, media fetch, retention purge and number health. They start with the server and stop with it, and run per active brand account. Each one is safe to repeat and safe to miss a tick.

## Doc set

Siblings in this module: `docs/whatsapp/README.md`, `docs/whatsapp/PRD.md`, `docs/whatsapp/SCREENS.md`, `docs/whatsapp/API.md`, `docs/whatsapp/SCHEMA.md`, `docs/whatsapp/TECHNOLOGY.md`, `docs/whatsapp/JOBS.md`, `docs/whatsapp/MESSAGES.md`, `docs/whatsapp/DECISIONS.md`, `docs/whatsapp/UI.md`.

## 0. How to read this document

- Jobs run inside the API process, like the marketplace outbox drain. There is no external scheduler, no systemd timer and no broker.
- Only one API instance runs these loops: it holds the Postgres session advisory lock `pg_try_advisory_lock(724100101)` on a dedicated connection (`W-D90`). Other instances retry every 5 seconds and run nothing until they acquire the lock. If the lock connection drops or the leader stops, the lock is released and another instance takes over. The in-process token bucket, rate-limit backoff and `dripRunning` guard are therefore used by the leader only.
- Each job is a class with `start()`, `tick()` and `stop()`. `tick()` never throws out of the interval; it logs and returns.
- A missed tick is not an error. Nothing here depends on exact timing except the drip, which simply resumes on the next tick.
- All jobs are registered in `apps/api/src/server.ts` next to the existing outbox start/stop.
- Every job iterates active `wa_accounts` in creation order and runs each account's work inside `runWithWhatsappAccount` (`W-D99`). Inactive accounts are skipped, so nothing sends, syncs or fetches for them. Rate limits, settings, warm-up, health and day boundaries are per account; the drip's per-account cadence uses that account's `drip_interval_ms`.
- Campaign sends additionally respect audience state (`W-D100`): W47 pauses an audience's running campaigns with `paused_reason = 'operator'` and W-J1 only auto-resumes `usage_guard` campaigns whose audience is active. W-J1 selects due `scheduled` campaigns only when their `wa_campaigns.audience_id` points to an active audience in the same account, and claims running recipients only for active-audience campaigns. Inactive-audience campaigns stay untouched until reactivated; reactivation never auto-resumes paused campaigns. Other jobs (outbound queue, template sync, media, purge, health) remain account-level; per-account jobs are not split per audience.

## W-J1. Campaign drip

| Item | Value |
| --- | --- |
| Interval | `WA_DRIP_INTERVAL_MS` (default **3000 ms**, range 1000–30000) |
| Batch | **one** recipient per running campaign per tick (`W-D58`); `WA_DRIP_BATCH_SIZE` is removed |
| Trigger | Campaign `status = 'running'` and `scheduled_at <= now()` whose owning audience is active; due `scheduled` campaigns in active audiences start only when safe. One recipient per running campaign per tick, per account. |
| Rate | Token bucket with the configured rate (default 30/s) and burst (default 30) — never more than 30 leaves the bucket in any one second, and Meta allows 80 per number |
| Same number | `WA_SAME_NUMBER_MIN_GAP_SECONDS` (5) — distance from the last send to the same contact |
| Frequency cap | One marketing broadcast per contact per configured marketing cap (default 48 hours, `W-D19`, `W-D57`); contacts who ignored the last 5 marketing broadcasts are excluded (`W-D20`) |
| Warm-up | `WA_WARMUP_DAY1_CAP` (200) days 1, `WA_WARMUP_DAY2_CAP` (500) day 2, `WA_WARMUP_MID_CAP` (1000) days 3-7, then the tier limit (`W-D21`); day 1 starts at the first successful send when no start date is set (`W-D45`) |
| Usage guard | Pause the campaign when sends today reach 75% of the day's cap (`W-D25`); at 100% every campaign is paused and manual inbox replies continue (`W-D44`) |

All `WA_*` values above resolve from the account's settings row first, then env, then the default, and are re-read each tick. Daily boundaries (midnight auto-resume, usage cap, warm-up day) use the account's timezone.

Algorithm:

1. Resume every `paused` campaign in the current account with `paused_reason = 'usage_guard'` and `paused_at` before today's 00:00 in the account timezone: set `running`, `paused_reason = NULL`, `paused_at = NULL`. `quality_guard` and `operator` pauses never auto-resume (`W-D50`). Only campaigns whose owning audience is active are resumed.
2. `SELECT id FROM wa_campaigns WHERE status = 'scheduled' AND scheduled_at <= now() AND account_id = current AND audience_id IN (active audiences) FOR UPDATE SKIP LOCKED`. For each, if `is_send_blocked` is true or `sends_today` is at least 75% of the daily cap, leave it `scheduled`; the API derives `waiting_reason` (`quality_guard` or `usage_guard`). Otherwise set `running` and `started_at = now()` (`W-D50`). Campaigns in an inactive audience remain `scheduled` and are skipped until reactivated.
3. If a `wa_number_health` row exists and its latest `checked_at` is older than 15 minutes, treat health as blocked (`W-D92`): log a warning, skip scheduled promotion and every campaign send this tick, and leave campaign status unchanged. If no health row exists, sending stays allowed as before. For each `running` campaign, if `sends_today` is at least 75% of the daily cap, set it `paused` with `paused_reason = 'usage_guard'` and `paused_at = now()`, then skip it; if `is_send_blocked`, skip it (`W-J6` owns the quality pause). Otherwise fail every `queued` recipient whose `claimed_at` is older than 10 minutes (`status='failed'`, rank 4, `attempts + 1`, `claimed_at=NULL`, `error_code='WA_SEND_UNKNOWN'`) without sending it again (`W-D84`), then claim **one** `queued` recipient with `next_attempt_at <= now()` and `claimed_at IS NULL` `FOR UPDATE SKIP LOCKED`; set `claimed_at = now()` (`W-D48`). Skip a recipient whose contact received a send less than the same-number gap ago; clear its claim and leave it `queued` for the next tick.
4. Fill in the variables from the recipient snapshot. Skip any recipient whose contact is now suppressed and mark it `failed` with `CONTACT_SUPPRESSED`; skip one whose contact is now archived and mark it `failed` with `CONTACT_ARCHIVED` (`W-D88`); skip a MARKETING recipient that now breaks the configured marketing cap and mark it `frequency_capped` (`W-D19`, `W-D57`), and one with 5 unanswered marketing sends as `frequency_capped` too (`W-D20`). The cap is re-checked here, not only when the campaign is created.
5. Call `sendTemplate`. On success, set `status='sent'`, `status_rank=1`, `sent_at`, `wamid`, `claimed_at=NULL`, insert the outbound `wa_messages` row with its own `sent_at`, set `wa_contacts.last_sent_at`, open or attach a conversation, and count the send toward today's cap. `last_marketing_sent_at` and `unanswered_marketing_count` are not written here: the webhook updates them when the message first reaches `delivered`/`read` (`W-D86`). The success write also accepts a `queued`, `cancelled` or `WA_SEND_UNKNOWN` row, so a slow call that succeeds after cancel or stale-failure is still recorded. If no warm-up start date is stored, set it to this first successful send (`W-D45`).
6. On a Graph failure, set `error_code`, `error_message`, `attempts + 1` and `claimed_at=NULL`. A permanent error fails the recipient at once (`status='failed'`, rank 4). A retryable error (`130429`, `131048`, `131016`, `5xx`) keeps it `queued` and sets `next_attempt_at` to now plus 1, 2, 4, 8 or 16 minutes for attempts 1–5 (`W-D49`). When `attempts` reaches 5 the recipient is failed with `WA_MAX_ATTEMPTS`.
7. When no `queued` recipients are left, set the campaign `completed` with `completed_at` (clearing `paused_reason`/`paused_at`); set it `failed` instead only when at least one recipient exists and every terminal recipient is `failed` (`W-D62`). The same all-failed rule is applied by the status webhook when a later Meta failure makes every recipient failed, moving a `running`, `paused` or `completed` campaign to `failed` (`W-D95`). This also applies to a `paused` campaign, including when it was paused while its last send was in flight or already had no queued rows, so it cannot stay paused at 100% (`W-D89`).

Guards:

- A `429` or `130429` from Graph sets `blockedUntil = now + 60s`, doubling on each repeat up to 10 minutes. The tick returns without marking anything failed.
- When the day's warm-up cap is reached, the account's tick returns; `usage_guard` pauses resume after 00:00 in that account's timezone (`W-D50`).
- When `sends_today` reaches 75% of the day's cap, every `running` campaign in that account is set to `paused` with `paused_reason = 'usage_guard'` and `paused_at = now()` (`W-D25`, `W-D50`). It resumes automatically after 00:00 in the account timezone. Starting or resuming by hand while usage is at or above 75% is refused with `409 DAILY_LIMIT_REACHED`.
- When the day's cap itself is reached, no further campaign send is claimed and running campaigns pause. Manual inbox replies and queued acknowledgements still count and are still allowed (`W-D44`).
- A due `scheduled` campaign never starts while quality is blocked or usage is at or above 75%; it stays `scheduled` and shows a waiting badge (`W-D50`).
- A claim older than 10 minutes is failed as `WA_SEND_UNKNOWN` and never resent automatically, because Meta may already have accepted the message; check Meta message logs before `retry_failed` (`W-D84`). A retry waits for `next_attempt_at` (`W-D49`).
- A `131026` bounce suppresses the contact automatically with reason `undeliverable` (`W-D22`). A failed delivery does not count as marketing exposure; only the first `delivered`/`read` status does (`W-D86`).
- The webhook can arrive before step 4 commits (a very fast `sent` status). The outbound message and the `wamid` are written in the same transaction as `status='sent'`, so a normal webhook finds the row. If the webhook arrives first, it is answered `502` and Meta redelivers after the commit (`API.md` WH-POST).
- `pause` stops new claims; sends already in flight finish. `cancel` sets every `queued` recipient to `cancelled` (rank 5) with `error_code = 'CAMPAIGN_CANCELLED'` (visible to the operator) and sets the campaign to `cancelled`. The drip re-checks that a claimed recipient is still `queued` immediately before calling Graph, so a cancelled row is skipped. A send already issued to Meta when cancel commits is still recorded as `sent` with its `wamid`, outbound message and contact counters, rather than being lost (`W-D82`).

## W-J2. Template status sync

| Item | Value |
| --- | --- |
| Interval | every 15 minutes while any template is `pending`; once a day otherwise |
| Batch | one Graph list call per WABA, for each active account |

1. `listTemplates(wabaId)`.
2. For each local row with a `meta_template_id`, map Meta `APPROVED` → `approved`, `REJECTED` → `rejected`, `PENDING` → `pending`, `PAUSED`/`DISABLED` → `disabled`, `IN_APPEAL` → `pending`; an unknown status keeps the local value and is logged (`W-D52`). Update `rejection_reason`, `approved_at` and `last_synced_at` when they changed. When a row becomes `approved`, the previous approved row for the same name and language becomes `disabled` in the same transaction. When a `pending` row becomes `rejected` and no approved row exists for that name and language, restore the latest lower-version `disabled` row to `approved` (`W-D51`).
3. A local `pending` row that is missing from Meta for more than 24 hours is logged, not failed. A local `approved` row missing from Meta becomes `disabled` after one confirming sync. The manual `W11` surfaces the pending case as `502 META_TEMPLATE_NOT_VISIBLE` with a retry-after-a-minute message (`W-D73`).
4. A `409`/`502` from Graph is logged, and the job retries on the next interval.

## W-J3. Inbound media fetch

| Item | Value |
| --- | --- |
| Interval | every 30 seconds |
| Batch | 20 messages with `download_status = 'pending'` older than 5 seconds |

1. `getMedia(media_id)` gives a temporary URL, then download the bytes. Max 16 MB; anything larger is marked `failed` with `error_code = 'MEDIA_TOO_LARGE'`.
2. Store in S3 with key `wa/inbound/{account_id}/{conversation_id}/{message_id}`; set `storage_key` and `download_status = 'stored'`.
3. A `404` from Meta means `expired`, because Meta does not serve old media.
4. Any other failure increments `download_attempts` and retries on the next tick. After **3 attempts** the row is `failed`. A terminal `MEDIA_TOO_LARGE` failure also stores `download_error_code = 'MEDIA_TOO_LARGE'`. The inbox offers a manual retry (W22). A media file older than 30 days is deleted by `W-J4` (`W-D61`).

## W-J4. Retention purge

| Item | Value |
| --- | --- |
| Interval | daily at 02:30 in each account's timezone |
| Scope | `wa_messages` older than 24 months and their S3 objects; inbound media files older than **30 days** (message rows stay, `storage_key = NULL`, `download_status = 'expired'`); `wa_number_health` rows older than **30 days**; terminal `wa_outbound_queue` rows older than **7 days**; `wa_webhook_events` older than 7 days; `wa_imports.rejected_sample` older than 90 days reset to `[]`; `wa_imports` older than 24 months |

1. Delete the S3 objects first, then the rows or columns, in pages of 500.
2. Conversations, contacts and message bodies are never purged before 24 months; media files are purged at 30 days (`W-D61`).
3. A suppressed contact's suppression record is never purged.

## W-J5. Scheduled campaign promotion

This is part of W-J1 step 1, not a separate job. It is listed here so nobody goes looking for one.

## W-J6. Number health sync

| Item | Value |
| --- | --- |
| Interval | once at startup, then every **5 minutes** |
| Store | `wa_number_health` gains one row when a value changed (`SCHEMA.md` §11) |

1. Call Graph `GET /{phone_number_id}?fields=quality_rating,messaging_limit_tier,throughput`.
2. Write a new `wa_number_health` row when any value changed.
3. Read the numeric tier from Meta if present; otherwise map `TIER_1K`→1000, `TIER_10K`→10000, `TIER_100K`→100000, `TIER_UNLIMITED`→null.
4. If `quality_rating` is anything other than `GREEN` (`YELLOW`, `RED` or null), pause every `running` campaign in that account with `paused_reason = 'quality_guard'` and set `is_send_blocked` (`W-D18`). Nothing auto-resumes. Until the first check returns non-`GREEN`, sends are allowed.
5. Reset warm-up caps only from the stored start date; the ramp never restarts on its own.
6. The same logic runs on demand through W25, which the operator can press from `SCR-W-08`.

## W-J7. Standalone outbound queue

| Item | Value |
| --- | --- |
| Interval | same tick as W-J1 (default 3000 ms) |
| Batch | up to the remaining token-bucket capacity per tick |
| Trigger | rows in the current account's `wa_outbound_queue` with `status = 'queued'`, `next_attempt_at <= now()`, and (`claimed_at IS NULL` or `claimed_at < now() - interval '10 minutes'`) |

1. Claim rows `FOR UPDATE SKIP LOCKED`, set `claimed_at = now()`, and use the same token bucket as W-J1. Outbound queue rows keep the 10-minute stale reclaim; the fail-as-unknown rule in `W-D84` applies only to campaign recipients.
2. Send the stored approved template and variables. The queue does not create a `wa_campaign_recipients` row.
3. On success set `status = 'sent'`, `sent_at`, `wamid`, `claimed_at = NULL`, insert the outbound `wa_messages` row, and count it toward today's cap.
4. A permanent Graph error sets `status = 'failed'` with `error_code` and `claimed_at = NULL`; a retryable one increments `attempts`, clears the claim and sets `next_attempt_at` to now plus 1, 2, 4, 8 or 16 minutes. After 5 attempts it is `failed` (`W-D49`).
5. STOP/START acknowledgements are enqueued here by the webhook transaction, never sent from the webhook (`W-D38`).

Resuming or starting a campaign while `is_send_blocked` is true is refused with `409 SEND_BLOCKED`; the API checks it on W12, W15 and W19. Starting or resuming at or above 75% of the daily cap is refused with `409 DAILY_LIMIT_REACHED`. Until quality returns to `GREEN`, pause and resume cannot lift the quality block (`W-D50`).

## 1. Failure matrix

| Job | If it fails | Effect | Recovery |
| --- | --- | --- | --- |
| W-J1 | tick logs, next tick retries | Sends slow down | Automatic; `429` backs off |
| W-J7 | tick logs, next tick retries | Acknowledgements are delayed | Automatic; after 5 attempts the row is `failed` |
| W-J2 | tick logs | Approval status is stale | Manual `Sync status` on the row (W11) |
| W-J3 | tick logs | Media placeholder stays | Manual retry (W22) |
| W-J4 | tick logs | Disk use grows | Next daily run |
| W-J6 | tick logs | Blocked state is stale; when a health row exists and is older than 15 minutes, W-J1 skips campaign sends until a fresh check arrives (`W-D92`) | Next interval |

## 2. Observability

- Each job logs one structured line per tick with `job`, `processed`, `failed` and `duration_ms`; per-account errors include `wa_account_id`.
- `GET /v1/admin/whatsapp/summary` (W23) returns `running_campaigns`, `templates_pending`, `quality_rating`, `messaging_limit_tier` and `sends_today`, plus `stale` when a running campaign has made no progress for 10 minutes and `health_stale` when the latest health check is older than 15 minutes (`W-D63`).

## 3. Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.0 | 2026-12-10 | Initial jobs. |
| v1.1 | 2026-12-10 | Drip gains same-number pacing, frequency cap and warm-up caps; retryable vs permanent errors; new W-J6 number health sync. |
| v1.2 | 2026-12-10 | Warm-up runs over 7 days; 75% usage guard pauses campaigns (`W-D25`). |
| v1.3 | 2026-12-11 | Bug-audit fixes: retry cap at 5 attempts, send-time cap re-check, `frequency_capped` and `cancelled` ranks, guard columns written on success, `131026` suppression reason, `502` for an early webhook, health-sync steps, webhook-event purge. |
| v1.4 | 2026-12-11 | Gap-closing pass: startup health sync and tier mapping, settings-first limits, warm-up start at first send, 100% daily-cap pause, `submitted` removed from template sync, and new `W-J7` outbound queue for acknowledgements. |
| v1.5 | 2026-12-11 | Final pre-implementation pass: one 3-second send gap, 10-minute claims, 1/2/4/8/16-minute retries, scheduled-campaign waiting and midnight usage auto-resume, template status mapping, 3-try media download, 30-day media and health retention, 7-day queue purge, failed-campaign rule, and health staleness. |
| v1.6 | 2026-12-13 | Manual `W11` now reports a pending row missing from Meta as `META_TEMPLATE_NOT_VISIBLE`, matching the W-J2 24-hour pending rule (`W-D73`). |
| v1.6 | 2026-12-13 | W-J3 documented against `download_attempts` and `download_error_code`, including terminal `MEDIA_TOO_LARGE` and the 3-attempt cap. |
| v1.7 | 2026-12-16 | W-J1 fails a stale campaign claim as `WA_SEND_UNKNOWN` instead of resending it, and records a slow success after cancel or stale-failure (`W-D82`, `W-D84`). |
| v1.8 | 2026-12-16 | Marketing exposure is counted by the webhook on first delivery instead of at send acceptance (`W-D86`). |
| v1.9 | 2026-12-16 | W-J1 re-checks archive before each send and fails an archived contact's recipient with `CONTACT_ARCHIVED` (`W-D88`). |
| v1.10 | 2026-12-16 | W-J1 completes a paused campaign once no queued recipients remain (`W-D89`). |
| v1.11 | 2026-12-16 | Scheduler loops run only on the API instance holding a Postgres advisory lock (`W-D90`). |
| v1.12 | 2026-12-16 | W-J1 treats health data older than 15 minutes as blocked and skips campaign sends (`W-D92`). |
| v1.13 | 2026-12-16 | Webhook failures re-evaluate the campaign and mark it failed when every recipient failed (`W-D95`). |
| v1.14 | 2026-12-20 | W-J2 applies template approval by disabling the previous approved row and restores the latest lower-version disabled row when a pending version is rejected and no approved row exists (`W-D51`). |
| v1.15 | 2026-12-20 | Jobs run per active brand account (`W-D99`): active-account iteration and account context, per-account settings/cadence/timezone, account-scoped media keys, and inactive accounts skipped. |
| v1.16 | 2026-12-21 | W-J1 respects per-account audience state (`W-D100`): due/resume queries require an active owning audience, and inactive-audience campaigns are skipped until reactivated; other jobs remain account-level. |
