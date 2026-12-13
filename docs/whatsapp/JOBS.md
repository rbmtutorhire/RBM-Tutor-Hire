# WhatsApp Broadcast Module — Jobs

| Item | Details |
| --- | --- |
| Document | `docs/whatsapp/JOBS.md` v1.6 |
| Status | v1.6 (2026-12-13) |
| Inherits | In-process scheduling and shutdown rules from `docs/TECHNOLOGY.md` §9.11 and §14, `docs/JOBS.md` |

**One line:** six loops — campaign drip, standalone outbound queue, template sync, media fetch, retention purge and number health. They start with the server and stop with it. Each one is safe to repeat and safe to miss a tick.

## Doc set

Siblings in this module: `docs/whatsapp/README.md`, `docs/whatsapp/PRD.md`, `docs/whatsapp/SCREENS.md`, `docs/whatsapp/API.md`, `docs/whatsapp/SCHEMA.md`, `docs/whatsapp/TECHNOLOGY.md`, `docs/whatsapp/JOBS.md`, `docs/whatsapp/MESSAGES.md`, `docs/whatsapp/DECISIONS.md`, `docs/whatsapp/UI.md`.

## 0. How to read this document

- Jobs run inside the single API process, like the marketplace outbox drain. There is no external scheduler, no systemd timer and no broker.
- Each job is a class with `start()`, `tick()` and `stop()`. `tick()` never throws out of the interval; it logs and returns.
- A missed tick is not an error. Nothing here depends on exact timing except the drip, which simply resumes on the next tick.
- All jobs are registered in `apps/api/src/server.ts` next to the existing outbox start/stop.

## W-J1. Campaign drip

| Item | Value |
| --- | --- |
| Interval | `WA_DRIP_INTERVAL_MS` (default **3000 ms**, range 1000–30000) |
| Batch | **one** recipient per running campaign per tick (`W-D58`); `WA_DRIP_BATCH_SIZE` is removed |
| Trigger | Campaign `status = 'running'` and `scheduled_at <= now()`; due `scheduled` campaigns start only when safe |
| Rate | Token bucket with the configured rate (default 30/s) and burst (default 30) — never more than 30 leaves the bucket in any one second, and Meta allows 80 per number |
| Same number | `WA_SAME_NUMBER_MIN_GAP_SECONDS` (5) — distance from the last send to the same contact |
| Frequency cap | One marketing broadcast per contact per configured marketing cap (default 48 hours, `W-D19`, `W-D57`); contacts who ignored the last 5 marketing broadcasts are excluded (`W-D20`) |
| Warm-up | `WA_WARMUP_DAY1_CAP` (200) days 1, `WA_WARMUP_DAY2_CAP` (500) day 2, `WA_WARMUP_MID_CAP` (1000) days 3-7, then the tier limit (`W-D21`); day 1 starts at the first successful send when no start date is set (`W-D45`) |
| Usage guard | Pause the campaign when sends today reach 75% of the day's cap (`W-D25`); at 100% every campaign is paused and manual inbox replies continue (`W-D44`) |

All `WA_*` values above resolve from the settings row first, then env, then the default, and are re-read each tick.

Algorithm:

1. Resume every `paused` campaign with `paused_reason = 'usage_guard'` and `paused_at` before today's 00:00 IST: set `running`, `paused_reason = NULL`, `paused_at = NULL`. `quality_guard` and `operator` pauses never auto-resume (`W-D50`).
2. `SELECT id FROM wa_campaigns WHERE status = 'scheduled' AND scheduled_at <= now() FOR UPDATE SKIP LOCKED`. For each, if `is_send_blocked` is true or `sends_today` is at least 75% of the daily cap, leave it `scheduled`; the API derives `waiting_reason` (`quality_guard` or `usage_guard`). Otherwise set `running` and `started_at = now()` (`W-D50`).
3. For each `running` campaign, if `sends_today` is at least 75% of the daily cap, set it `paused` with `paused_reason = 'usage_guard'` and `paused_at = now()`, then skip it; if `is_send_blocked`, skip it (`W-J6` owns the quality pause). Otherwise claim **one** `queued` recipient with `next_attempt_at <= now()` and (`claimed_at IS NULL` or `claimed_at < now() - interval '10 minutes'`) `FOR UPDATE SKIP LOCKED`; set `claimed_at = now()` (`W-D48`). Skip a recipient whose contact received a send less than the same-number gap ago; clear its claim and leave it `queued` for the next tick.
4. Fill in the variables from the recipient snapshot. Skip any recipient whose contact is now suppressed and mark it `failed` with `CONTACT_SUPPRESSED`; skip a MARKETING recipient that now breaks the configured marketing cap and mark it `frequency_capped` (`W-D19`, `W-D57`), and one with 5 unanswered marketing sends as `frequency_capped` too (`W-D20`). The cap is re-checked here, not only when the campaign is created.
5. Call `sendTemplate`. On success, set `status='sent'`, `status_rank=1`, `sent_at`, `wamid`, `claimed_at=NULL`, insert the outbound `wa_messages` row with its own `sent_at`, set `wa_contacts.last_sent_at` (and `last_marketing_sent_at` plus `unanswered_marketing_count + 1` for MARKETING), open or attach a conversation, and count the send toward today's cap. If no warm-up start date is stored, set it to this first successful send (`W-D45`).
6. On a Graph failure, set `error_code`, `error_message`, `attempts + 1` and `claimed_at=NULL`. A permanent error fails the recipient at once (`status='failed'`, rank 4). A retryable error (`130429`, `131048`, `131016`, `5xx`) keeps it `queued` and sets `next_attempt_at` to now plus 1, 2, 4, 8 or 16 minutes for attempts 1–5 (`W-D49`). When `attempts` reaches 5 the recipient is failed with `WA_MAX_ATTEMPTS`.
7. When no `queued` recipients are left, set the campaign `completed` with `completed_at`; set it `failed` instead only when at least one recipient exists and every terminal recipient is `failed` (`W-D62`).

Guards:

- A `429` or `130429` from Graph sets `blockedUntil = now + 60s`, doubling on each repeat up to 10 minutes. The tick returns without marking anything failed.
- When the day's warm-up cap is reached, the tick returns; `usage_guard` pauses resume after 00:00 IST (`W-D50`).
- When `sends_today` reaches 75% of the day's cap, every `running` campaign is set to `paused` with `paused_reason = 'usage_guard'` and `paused_at = now()` (`W-D25`, `W-D50`). It resumes automatically after 00:00 IST. Starting or resuming by hand while usage is at or above 75% is refused with `409 DAILY_LIMIT_REACHED`.
- When the day's cap itself is reached, no further campaign send is claimed and running campaigns pause. Manual inbox replies and queued acknowledgements still count and are still allowed (`W-D44`).
- A due `scheduled` campaign never starts while quality is blocked or usage is at or above 75%; it stays `scheduled` and shows a waiting badge (`W-D50`).
- A claim older than 10 minutes is eligible again; a retry waits for `next_attempt_at` (`W-D48`, `W-D49`).
- A `131026` bounce suppresses the contact automatically with reason `undeliverable` (`W-D22`).
- The webhook can arrive before step 4 commits (a very fast `sent` status). The outbound message and the `wamid` are written in the same transaction as `status='sent'`, so a normal webhook finds the row. If the webhook arrives first, it is answered `502` and Meta redelivers after the commit (`API.md` WH-POST).
- `pause` stops new claims; sends already in flight finish. `cancel` sets every `queued` recipient to `cancelled` (rank 5) with `error_code = 'CAMPAIGN_CANCELLED'` (visible to the operator) and sets the campaign to `cancelled`.

## W-J2. Template status sync

| Item | Value |
| --- | --- |
| Interval | every 15 minutes while any template is `pending`; once a day otherwise |
| Batch | one Graph list call per WABA |

1. `listTemplates(wabaId)`.
2. For each local row with a `meta_template_id`, map Meta `APPROVED` → `approved`, `REJECTED` → `rejected`, `PENDING` → `pending`, `PAUSED`/`DISABLED` → `disabled`, `IN_APPEAL` → `pending`; an unknown status keeps the local value and is logged (`W-D52`). Update `rejection_reason`, `approved_at` and `last_synced_at` when they changed.
3. A local `pending` row that is missing from Meta for more than 24 hours is logged, not failed. A local `approved` row missing from Meta becomes `disabled` after one confirming sync.
4. A `409`/`502` from Graph is logged, and the job retries on the next interval.

## W-J3. Inbound media fetch

| Item | Value |
| --- | --- |
| Interval | every 30 seconds |
| Batch | 20 messages with `download_status = 'pending'` older than 5 seconds |

1. `getMedia(media_id)` gives a temporary URL, then download the bytes. Max 16 MB; anything larger is marked `failed` with `error_code = 'MEDIA_TOO_LARGE'`.
2. Store in S3 with key `wa/inbound/{conversation_id}/{message_id}`; set `storage_key` and `download_status = 'stored'`.
3. A `404` from Meta means `expired`, because Meta does not serve old media.
4. Any other failure increments `download_attempts` and retries on the next tick. After **3 attempts** the row is `failed`. A terminal `MEDIA_TOO_LARGE` failure also stores `download_error_code = 'MEDIA_TOO_LARGE'`. The inbox offers a manual retry (W22). A media file older than 30 days is deleted by `W-J4` (`W-D61`).

## W-J4. Retention purge

| Item | Value |
| --- | --- |
| Interval | daily at 02:30 IST |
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
4. If `quality_rating` is anything other than `GREEN` (`YELLOW`, `RED` or null), pause every `running` campaign with `paused_reason = 'quality_guard'` and set `is_send_blocked` (`W-D18`). Nothing auto-resumes. Until the first check returns non-`GREEN`, sends are allowed.
5. Reset warm-up caps only from the stored start date; the ramp never restarts on its own.
6. The same logic runs on demand through W25, which the operator can press from `SCR-W-08`.

## W-J7. Standalone outbound queue

| Item | Value |
| --- | --- |
| Interval | same tick as W-J1 (default 3000 ms) |
| Batch | up to the remaining token-bucket capacity per tick |
| Trigger | rows in `wa_outbound_queue` with `status = 'queued'`, `next_attempt_at <= now()`, and (`claimed_at IS NULL` or `claimed_at < now() - interval '10 minutes'`) |

1. Claim rows `FOR UPDATE SKIP LOCKED`, set `claimed_at = now()`, and use the same token bucket as W-J1.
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
| W-J6 | tick logs | Blocked state is stale | Next interval |

## 2. Observability

- Each job logs one structured line per tick with `job`, `processed`, `failed` and `duration_ms`.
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
| v1.6 | 2026-12-13 | W-J3 documented against `download_attempts` and `download_error_code`, including terminal `MEDIA_TOO_LARGE` and the 3-attempt cap. |
