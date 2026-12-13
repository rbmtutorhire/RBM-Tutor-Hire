# WhatsApp Broadcast Module — API Contract

| Item | Details |
| --- | --- |
| Document | `docs/whatsapp/API.md` v1.23 |
| Status | v1.23 (2026-12-13) |
| Base | `/v1/admin/whatsapp` for operator routes; `/whatsapp/webhook` for Meta |
| Inherits | Envelope, errors, list shape, pagination, conventions from `docs/API.md` §2 |

**One line:** 37 active operator routes and one public webhook. `W07` is retired; IDs are not renumbered. Everything is under `admin` except the webhook, and the payloads use the main-set envelope unchanged.

## Doc set

Siblings in this module: `docs/whatsapp/README.md`, `docs/whatsapp/PRD.md`, `docs/whatsapp/SCREENS.md`, `docs/whatsapp/SCHEMA.md`, `docs/whatsapp/TECHNOLOGY.md`, `docs/whatsapp/JOBS.md`, `docs/whatsapp/MESSAGES.md`, `docs/whatsapp/DECISIONS.md`, `docs/whatsapp/UI.md`.

## W0. How to read this document

- Every operator route needs `Authorization: Bearer <access token>` with `users.role = 'admin'`, exactly like `docs/API.md` §7. A non-admin gets the main-set `403 FORBIDDEN`.
- Codes written as `404 CONTACT_NOT_FOUND` etc. are module codes. They are listed in §W9 and added to `docs/API_ERROR_SPECIFICATION.md` when implemented.
- Success and error bodies use the main envelope as-is, so they are not repeated for each route.
- Timestamps are ISO 8601 UTC; the UI shows IST.
- Phone numbers in responses are masked unless the route is an operator list or a thread the operator owns (which is every route here). Masking applies only to validation errors that echo a value back.

## W1. Endpoint index

| # | Method | Path | Purpose |
| --- | --- | --- | --- |
| W01 | POST | `/v1/admin/whatsapp/contacts/import/preview` | Parse CSV, map columns, return a dry-run report |
| W02 | POST | `/v1/admin/whatsapp/contacts/import` | Commit an import |
| W03 | GET | `/v1/admin/whatsapp/imports` | Import history |
| W04 | GET | `/v1/admin/whatsapp/contacts` | Contact list |
| W05 | GET | `/v1/admin/whatsapp/contacts/{id}` | Contact detail |
| W06 | PUT | `/v1/admin/whatsapp/contacts/{id}` | Update contact, tags, opt-in, suppression |
| — | — | — | `W07` retired by `W-D59`; no route, not renumbered |
| W08 | GET | `/v1/admin/whatsapp/templates` | Template list |
| W09 | POST | `/v1/admin/whatsapp/templates` | Create a draft template |
| W10 | POST | `/v1/admin/whatsapp/templates/{id}/submit` | Validate and submit to Meta |
| W11 | POST | `/v1/admin/whatsapp/templates/{id}/sync` | Pull approval status from Meta |
| W12 | POST | `/v1/admin/whatsapp/campaigns` | Create a campaign (audience snapshot) |
| W13 | GET | `/v1/admin/whatsapp/campaigns` | Campaign list |
| W14 | GET | `/v1/admin/whatsapp/campaigns/{id}` | Campaign detail + totals |
| W15 | POST | `/v1/admin/whatsapp/campaigns/{id}/action` | Schedule, reschedule, unschedule, start, pause, resume, cancel, retry-failed |
| W16 | GET | `/v1/admin/whatsapp/campaigns/{id}/recipients` | Recipient list; `?format=csv` exports CSV |
| W17 | GET | `/v1/admin/whatsapp/conversations` | Inbox thread list |
| W18 | GET | `/v1/admin/whatsapp/conversations/{id}` | Thread with messages |
| W19 | POST | `/v1/admin/whatsapp/conversations/{id}/messages` | Send free-form or template reply |
| W20 | POST | `/v1/admin/whatsapp/conversations/{id}/notes` | Internal note |
| W21 | POST | `/v1/admin/whatsapp/conversations/{id}/read` | Mark read |
| W22 | POST | `/v1/admin/whatsapp/conversations/{id}/media/{message_id}/retry` | Retry a failed media download |
| W23 | GET | `/v1/admin/whatsapp/summary` | Nav badge and dashboard counts |
| W24 | GET | `/v1/admin/whatsapp/number-health` | Current health plus the last 20 checks |
| W25 | POST | `/v1/admin/whatsapp/number-health/sync` | Read health from Meta now and apply the guard |
| W26 | PUT | `/v1/admin/whatsapp/templates/{id}` | Edit a draft template in place |
| W27 | POST | `/v1/admin/whatsapp/campaigns/preview` | Audience counts without creating a campaign |
| W28 | POST | `/v1/admin/whatsapp/conversations/{id}/state` | Close or reopen a thread |
| W29 | GET | `/v1/admin/whatsapp/settings` | Read settings with credentials masked |
| W30 | PUT | `/v1/admin/whatsapp/settings` | Update settings |
| W31 | GET | `/v1/admin/whatsapp/tags` | Contact tag suggestions with usage counts |
| W32 | POST | `/v1/admin/whatsapp/tags/action` | Rename, merge or delete a tag across contacts |
| W33 | POST | `/v1/admin/whatsapp/tags` | Add a reusable tag with 0 contacts |
| W34 | POST | `/v1/admin/whatsapp/contacts/archive` | Archive selected contacts or all active contacts with a tag |
| W35 | POST | `/v1/admin/whatsapp/contacts/restore` | Restore archived contacts with one or more tags |
| W36 | GET | `/v1/admin/whatsapp/templates/{id}` | Get one template by id |
| W37 | DELETE | `/v1/admin/whatsapp/conversations/{id}/notes/{note_id}` | Delete an internal note |
| WH | GET/POST | `/whatsapp/webhook` | Meta verification and delivery callback |

## W2. Common payload shapes

### W2.1 Contact projection

```json
{
  "contact_id": "uuid",
  "phone_e164": "+919812345678",
  "full_name": "Asha Sharma",
  "email": null,
  "city": "Noida",
  "tags": ["lead", "ncr"],
  "attributes": { "source_page": "instagram" },
  "opt_in": true,
  "opt_in_source": "csv",
  "is_suppressed": false,
  "suppression_reason": null,
  "last_interaction_at": null,
  "created_at": "2026-12-10T09:00:00Z",
  "updated_at": "2026-12-10T09:00:00Z"
}
```

### W2.2 Template projection

```json
{
  "template_id": "uuid",
  "name": "order_update_v2",
  "language": "en_US",
  "category": "UTILITY",
  "status": "approved",
  "version": 2,
  "meta_template_id": "1234567890",
  "rejection_reason": null,
  "variables": 2,
  "header": { "type": "text", "text": "Order update" },
  "body": "Your order {{1}} is {{2}}.",
  "footer": null,
  "buttons": [{ "type": "QUICK_REPLY", "text": "Track" }],
  "created_at": "2026-12-10T09:00:00Z",
  "submitted_at": "2026-12-10T09:30:00Z",
  "approved_at": "2026-12-10T10:00:00Z"
}
```

### W2.3 Recipient projection

```json
{
  "recipient_id": "uuid",
  "contact_id": "uuid",
  "phone_e164": "+919812345678",
  "status": "delivered",
  "replied": false,
  "wamid": "wamid.HBgM...",
  "error_code": null,
  "error_message": null,
  "sent_at": "2026-12-10T09:05:00Z",
  "status_at": "2026-12-10T09:05:04Z"
}
```

### W2.4 Conversation projection

```json
{
  "conversation_id": "uuid",
  "contact_id": "uuid",
  "phone_e164": "+919812345678",
  "full_name": "Asha Sharma",
  "is_open": true,
  "unread_count": 2,
  "window_expires_at": "2026-12-11T09:05:00Z",
  "last_inbound_at": "2026-12-10T09:05:00Z",
  "last_message_preview": "Yes, send it",
  "last_activity_at": "2026-12-10T09:05:00Z",
  "campaign_id": "uuid",
  "is_suppressed": false
}
```

## W3. Contact import

### W01 `POST /v1/admin/whatsapp/contacts/import/preview`

`multipart/form-data`: `file` (CSV ≤ **5 MB, ≤ 10,000 rows**) and `mapping` (a JSON string, e.g. `{ "phone": "Mobile", "full_name": "Name", "email": "Email", "city": "City", "company": "Company" }`). Each value is a CSV header. The keys `phone`, `full_name`, `email` and `city` map contact fields; every other key is saved as an attribute, up to 10 attribute keys (`W-D60`, `W-D64`).

**Success 200:**

```json
{
  "success": true,
  "data": {
    "headers": ["Mobile", "Name", "Email"],
    "rows_total": 1200,
    "importable": 1140,
    "duplicates_in_file": 12,
    "duplicates_existing": 31,
    "invalid": 17,
    "no_opt_in": 940,
    "missing_name": 4,
    "sample": [{ "phone_e164": "+919812345678", "full_name": "Asha Sharma" }],
    "rejected": [{ "row": 7, "phone": "98123", "reason": "PHONE_NOT_NORMALISABLE" }]
  }
}
```

**Errors:** `400 VALIDATION_ERROR` (missing `file`, missing `phone` mapping, more than 10 attribute keys, > 5 MB, > 10,000 rows, unparseable CSV); `400 CSV_HEADER_MISMATCH` when a mapped header is not in the file.

**Notes:** stateless; it writes nothing (`W-D31`). `Import` re-uploads the same file and mapping to W02. The opt-in checkbox affects new contacts only. Existing phone numbers and later duplicates inside the file are skipped; missing names and invalid phones are rejected; the first row in a file wins (`W-D60`).

### W02 `POST /v1/admin/whatsapp/contacts/import`

`multipart/form-data`, same fields as W01 plus `opt_in` (`true|false`, default `false`) and `tags` (a JSON string array, optional at the API; the web wizard requires at least one). Tags are trimmed, lower-cased and deduplicated; each tag is max 40 characters and at most 40 tags are allowed (`W-D65`, `W-D66`).

**Success 201:** `{ import_id, imported, skipped, invalid, tags, rejected[] }` (first 100 skipped or rejected rows).

**Errors:** `400 VALIDATION_ERROR`; `409 IMPORT_IN_PROGRESS` when another import is running (one import at a time).

**Notes:** good rows are saved and bad rows are skipped; the import is `partial` when anything was skipped or rejected (`W-D60`). Selected tags are applied only to newly created contacts and stored on the import row; existing phone numbers are skipped, never updated. Safe to repeat: posting the same file again imports nothing new. An import left `running` for more than 10 minutes is marked `failed` before the new import starts, so the lock releases itself (see `SCHEMA.md` §3).

### W03 `GET /v1/admin/whatsapp/imports`

List of imports: `import_id`, `file_name`, `rows_total`, `imported`, `skipped`, `invalid`, `tags`, `created_at`, `status` (`running`, `completed`, `partial`, `failed`). Paginated per `docs/API.md` §2.3.

## W4. Contacts

### W04 `GET /v1/admin/whatsapp/contacts`

Query: `q` (name or phone contains), `tag` (repeatable), `opt_in` (`true|false`), `suppressed` (`true|false`), `archived` (`true|false`, default `false`), `page`, `limit` (default 50, max 200), `sort` (`created_at|updated_at|full_name|last_interaction_at`, default `created_at` desc).

**Success 200:** list envelope of W2.1. `archived=false` returns only active contacts; `archived=true` returns only archived contacts.

### W05 `GET /v1/admin/whatsapp/contacts/{id}`

W2.1 plus `recent_thread` (conversation projection or `null`) and `campaign_history` (last 20 recipients). Archived contacts are not returned.

**Errors:** `404 CONTACT_NOT_FOUND` (missing or archived).

### W06 `PUT /v1/admin/whatsapp/contacts/{id}`

Body: any subset of `full_name` (max 100), `email`, `city`, `tags` (each max 40), `attributes`, `opt_in`, `opt_in_source`, `is_suppressed`, `suppression_reason`. The phone number cannot change; a new number is a new contact. Archived contacts cannot be updated until restored (`W35`).

Setting `opt_in: true` clears suppression and sets `opt_in_source` to `manual` or the supplied source; if the contact previously sent STOP, the UI must show a confirmation warning first (`W-D59`). Setting `is_suppressed: true` requires `suppression_reason`; `is_suppressed: false` clears both. Setting `opt_in: false` only clears consent; it does not suppress by itself.

`W07` is retired; this route is the single contact action for profile, opt-in and suppression (`W-D59`).

**Success 200:** W2.1. **Errors:** `404 CONTACT_NOT_FOUND`; `400 VALIDATION_ERROR` (`400 PHONE_IMMUTABLE` if `phone_e164` is present; missing `suppression_reason` when `is_suppressed` is true; `full_name` over 100 chars; a tag over 40 chars).

## W5. Templates

### W08 `GET /v1/admin/whatsapp/templates`

Query: `status`, `category`, `language`, `q`.

**Success 200:** list envelope of W2.2.

### W09 `POST /v1/admin/whatsapp/templates`

Body:

```json
{
  "name": "order_update_v2",
  "language": "en_US",
  "category": "UTILITY",
  "header": { "type": "text", "text": "Order update" },
  "body": "Your order {{1}} is {{2}}.",
  "footer": "RBMTutorHire",
  "buttons": [{ "type": "QUICK_REPLY", "text": "Track" }],
  "based_on_template_id": null
}
```

Rules: `name` matches `^[a-z0-9_]{1,100}$` (`W-D64`); `language` comes from a short list (`en`, `en_US`, `hi`); category is one of three; body is 1–1024 chars; body placeholders run contiguously `{{1}}…{{n}}`; the header is plain text with no placeholders; at most 10 buttons.

Button objects (`W-D70`):

| Type | Fields | Rule |
| --- | --- | --- |
| `QUICK_REPLY` | `type`, `text` | Text 1-25 chars. Up to 10 quick replies, and they must be contiguous. |
| `URL` | `type`, `text`, `url`, optional `example` | Text 1-25; up to 2 URL buttons. A static URL has no placeholder. A dynamic URL ends with exactly one `{{1}}` and sends `example` as its sample; `example` is required only for a dynamic URL. The URL cannot be only `{{1}}`. |
| `PHONE_NUMBER` | `type`, `text`, `phone_number` | Text 1-25; `phone_number` is 8-20 digits with an optional leading `+`; up to 1. |
| `COPY_CODE` | `type`, `example` | No custom label: WhatsApp shows "Copy code". `example` is 1-20 chars; up to 1. |

All non-quick-reply buttons and all quick replies must each be contiguous, but either group may come first. A whole-link dynamic URL uses the operator's redirect endpoint, for example `https://go.example.com/{{1}}`; Meta does not accept a URL that is only `{{1}}`. UTM parameters and click tracking are campaign settings, not template fields. The builder preview shows website, phone and copy-code buttons individually and collapses quick replies into one generated **See all options** row; that row is not stored or submitted.

`based_on_template_id` is optional. When set, the source must be `approved` or `rejected` and use the submitted `name` and `language`; the new row saves the submitted content with `version + 1` and is a draft. It is the only case where a duplicate `(name, language)` is allowed.

**Success 201:** W2.2 with `status: "draft"`.
**Errors:** `400 VALIDATION_ERROR` with `fields[]`; `409 TEMPLATE_NAME_TAKEN` (a `pending` or `approved` row already exists for this name and language and no `based_on_template_id` was given).

### W10 `POST /v1/admin/whatsapp/templates/{id}/submit`

Checks the template again, then calls Graph `POST /{waba_id}/message_templates`. On success, when the submitted row is a new version, the previous approved row for the same name and language is marked `disabled` and the new row becomes `pending` in the same transaction. If the Graph call fails, the old row stays approved (`W-D51`).

**Success 200:** W2.2 with `status: "pending"`.
**Errors:** `404 TEMPLATE_NOT_FOUND`; `409 TEMPLATE_NOT_DRAFT`; `409 TEMPLATE_IN_USE` when a `draft`, `scheduled`, `running` or `paused` campaign uses the row being replaced; `409 SEND_BLOCKED` is not used here (template submission is allowed while sending is blocked); `502 META_TEMPLATE_SUBMIT_FAILED` (the body carries Meta's error code and message, never the token).

An edit to any template needs fresh Meta approval. The previous approved row becomes `disabled` only after Meta accepts the new submission. If the new row is rejected, the old row stays disabled. A `disabled` row is never picked for a new campaign and is skipped by the sync job.

### W11 `POST /v1/admin/whatsapp/templates/{id}/sync`

Pulls this template's status from Graph. `JOBS.md` W-J2 does the same for all templates.

**Success 200:** W2.2. An unsupported Meta status keeps the current local status, refreshes `last_synced_at` and logs a warning (`W-D52`). **Errors:** `404 TEMPLATE_NOT_FOUND`; `502 META_SYNC_FAILED`.

### W36 `GET /v1/admin/whatsapp/templates/{id}`

Returns one template in the W2.2 projection. The full-page builder uses it to load an edit or new-version draft, including a refresh after another operator changes the row.

**Success 200:** W2.2. **Errors:** `404 TEMPLATE_NOT_FOUND`.

## W6. Campaigns

### W12 `POST /v1/admin/whatsapp/campaigns`

Body:

```json
{
  "name": "Dec price list",
  "template_id": "uuid",
  "audience": { "type": "tag", "tag": "lead" },
  "variables": [
    { "position": 1, "source": "fixed", "value": "Asha" },
    { "position": 2, "source": "field", "field": "city" }
  ],
  "button_variables": [
    { "button_index": 0, "value": "A123" }
  ],
  "include_non_opt_in": true,
  "scheduled_at": "2026-12-11T04:30:00Z"
}
```

`audience.type`: `all`, `tag`, `phones` (`{ type: "phones", phones: ["+91..."], tag?: "walkin" }`), `filter` (`{ type: "filter", opt_in: true, tags: [...] }`). There is no saved-filter entity.

**Success 201:** campaign projection (W14 shape) with `status: "draft"`, or `"scheduled"` when `scheduled_at` is set, plus `audience_preview: { total, suppressed_excluded, frequency_capped, ignored_excluded, non_opt_in }`.

**Errors:** `400 VALIDATION_ERROR` (`name` over 100 chars, malformed mapping, or a duplicate body position/button index); `409 TEMPLATE_NOT_APPROVED`; `409 TEMPLATE_VARIABLES_MISMATCH` when a body position has no mapping, a mapped field does not exist, or a dynamic URL button mapping is missing, duplicated, out of range, points at a static URL, or points at a non-URL button; `400 NON_OPT_IN_NOT_ACKNOWLEDGED` when the audience contains non-opted-in contacts and `include_non_opt_in` is not `true`; `409 SEND_BLOCKED` when number health has blocked sending; `400 MEDIA_TEMPLATE_UNSUPPORTED` when the template has an image/video header (`W-D61`).

**Notes:** recipients are snapshotted in the same transaction. `total` is every contact matching the audience before exclusions; `non_opt_in` is every matched contact with `opt_in = false` (`W-D53`). Suppressed contacts are always left out and counted. Contacts inside the configured marketing cap (`W-D19`, `W-D57`) and contacts with 5 or more unanswered marketing sends (`W-D20`) are left out of marketing audiences and counted in `audience_preview.frequency_capped` and `audience_preview.ignored_excluded`. Creating a campaign with `scheduled_at` is allowed while usage is high; it waits and starts when safe (`W-D50`).

For `audience.type = "phones"`, a number that is not yet a contact is created with `opt_in = true` and `opt_in_source = "manual"`, because the operator submitted it deliberately (`W-D37`). The optional `tag` is applied, or `pasted-YYYY-MM-DD-HHmm` (IST) when it is absent. A pasted number that already exists is not opted in or out again.

`button_variables` is separate from body `variables`. `button_index` is the zero-based position in the saved `wa_templates.buttons` array. Every `URL` button ending in `{{1}}` requires exactly one entry; static URL buttons must not appear. Values are fixed, trimmed, non-empty strings with no whitespace and are snapshotted; body `field` mapping does not apply to URL buttons. The Graph adapter maps the saved index to Meta's URL-button parameter index.

### W13 `GET /v1/admin/whatsapp/campaigns`

Query: `status`, `q`, `created_from`, `created_to`, `scheduled_from`, `scheduled_to`, `page`, `limit`. `q` is a trimmed, case-insensitive campaign-name search of 1-100 characters and combines with the other filters. The two date ranges are independent (`W-D41`). Returns campaign projections with totals.

### W14 `GET /v1/admin/whatsapp/campaigns/{id}`

```json
{
  "success": true,
  "data": {
    "campaign_id": "uuid", "name": "Dec price list", "status": "running",
    "template_id": "uuid", "template_name": "order_update_v2", "language": "en_US",
    "scheduled_at": "2026-12-11T04:30:00Z", "started_at": "2026-12-11T04:30:02Z",
    "completed_at": null, "paused_reason": null, "paused_at": null, "waiting_reason": null,
    "retry_count": 0,
    "totals": { "queued": 120, "sent": 1120, "delivered": 1090, "read": 402, "failed": 18, "cancelled": 0, "frequency_capped": 0, "replied": 37 },
    "audience_preview": { "total": 1258, "suppressed_excluded": 4, "frequency_capped": 12, "ignored_excluded": 9, "non_opt_in": 940 }
  }
}
```

`waiting_reason` is `quality_guard` or `usage_guard` only while a due `scheduled` campaign is waiting; otherwise it is `null` (`W-D50`).

`retry_count` is `0` or `1`. W15 `retry_failed` sets it to `1`; a second retry of the same campaign is refused with `409 CAMPAIGN_RETRY_EXHAUSTED`.

**Errors:** `404 CAMPAIGN_NOT_FOUND`.

### W15 `POST /v1/admin/whatsapp/campaigns/{id}/action`

Body: `{ "action": "start" | "reschedule" | "unschedule" | "pause" | "resume" | "cancel" | "retry_failed", "scheduled_at": "ISO" }`. `scheduled_at` is required with `start` (to schedule) and with `reschedule`; `unschedule` clears it.

Allowed operator moves: `draft → scheduled` (`start`), `scheduled → scheduled` (`reschedule`), `scheduled → draft` (`unschedule`), `running → paused` (`pause`), `paused → running` (`resume`), `scheduled|running|paused → cancelled` (`cancel`), and `running|paused → retry_failed` (recipient reset without a status change). `W-J1` alone performs `scheduled → running` when the schedule is due and guards allow it; the operator cannot start a draft immediately or force completion.

`retry_failed` resets recipients whose status is `failed` or `frequency_capped` back to `queued`, once per campaign. It sets `attempts = 0`, `error_code = NULL`, `error_message = NULL`, `claimed_at = NULL` and `next_attempt_at = now()` (`W-D49`). It refuses with `FREQUENCY_CAP_EXCEEDED` when a reset contact would break the configured marketing cap, and with `SEND_BLOCKED` while number health is not `GREEN`.

`start` and `resume` are refused with `DAILY_LIMIT_REACHED` when `sends_today` is at least 75% of the daily cap. `pause` sets `paused_at`; `resume` clears `paused_reason` and `paused_at`. A `usage_guard` pause also resumes automatically after 00:00 IST (`W-D50`).

**Success 200:** campaign projection.
**Errors:** `404 CAMPAIGN_NOT_FOUND`; `409 CAMPAIGN_INVALID_TRANSITION`; `409 CAMPAIGN_RETRY_EXHAUSTED` (a second retry of the same failed set); `400 VALIDATION_ERROR` when `scheduled_at` is missing or in the past; `409 SEND_BLOCKED`; `409 DAILY_LIMIT_REACHED`; `409 FREQUENCY_CAP_EXCEEDED`.

### W16 `GET /v1/admin/whatsapp/campaigns/{id}/recipients`

Query: `status`, `replied` (`true` or `false`), `page`, `limit`, `format` (`json` by default, or `csv`). `status` and `replied` combine. CSV is `text/csv` sent as a download, with columns `phone_e164, full_name, status, replied, error_code, error_message, sent_at, status_at`.

## W7. Inbox, dashboard and health (W17–W25)

### W17 `GET /v1/admin/whatsapp/conversations`

Query: `filter` (`all|open|unread|window_open|window_closed`), `q`, `page`, `limit`.

**Success 200:** list envelope of W2.4, plus `unread_total` (the sum of unread messages across threads, not a thread count) and `open_window_total` at the top level of `data`.

### W18 `GET /v1/admin/whatsapp/conversations/{id}`

Query: `before` (ISO cursor for paging older messages).

```json
{
  "success": true,
  "data": {
    "conversation": { },
    "window": { "is_open": true, "expires_at": "2026-12-11T09:05:00Z" },
    "messages": [{ "message_id": "uuid", "direction": "inbound", "kind": "text", "body": "Hi", "media": null, "wamid": "wamid...", "status": null, "error_code": null, "error_message": null, "sent_by": null, "sent_at": "2026-12-10T09:00:00Z", "created_at": "2026-12-10T09:00:01Z" }],
    "notes": [{ "note_id": "uuid", "body": "Follow up Monday", "author": "admin", "created_at": "2026-12-10T09:01:00Z" }],
    "has_more": false
  }
}
```

`messages[].kind`: `text`, `image`, `document`, `audio`, `video`, `sticker`, `location`, `button_reply`, `list_reply`, `template`, `unsupported`. `messages[].status` is `sent`, `delivered`, `read`, `failed` or `null` (inbound). When an outbound send fails, `error_code` and `error_message` carry Meta's reason; both are `null` otherwise. `media`: `{ media_id, mime_type, file_name, local_url, download_status }` or `null`. `local_url` is a short-lived signed URL for stored inbound media and `null` otherwise; there is no separate presign route. `messages` and `notes` are separate lists, each ordered by `sent_at` descending. The inbox shows notes in a separate panel, not between messages (`W-D40`). `before` is the `sent_at` of the oldest row already shown.

A `location` message stores `latitude,longitude` text in `body` (`W-D46`); the inbox turns it into a map link.

**Errors:** `404 CONVERSATION_NOT_FOUND`.

### W19 `POST /v1/admin/whatsapp/conversations/{id}/messages`

Body (free-form, window must be open): `{ "kind": "text", "body": "string" }` (1–4,096 chars, `W-D64`).

Body (template, any time): `{ "kind": "template", "template_id": "uuid", "variables": ["Asha", "Noida"] }`.

Outbound `image` and `document` are deferred for the first release (`W-D32`). A request with those kinds returns `400 VALIDATION_ERROR`. A template with an image/video header returns `400 MEDIA_TEMPLATE_UNSUPPORTED` (`W-D61`). `variables` must contain exactly `variable_count` values; the UI renders one required input per variable (`W-D55`). A template with a dynamic URL button cannot be sent here because W19 has no button value; the picker hides it and the API returns `409 TEMPLATE_VARIABLES_MISMATCH` if it is submitted directly.

**Success 201:** `{ message_id, wamid, status: "sent", window_expires_at }`.
**Errors:** `404 CONVERSATION_NOT_FOUND`; `409 WINDOW_CLOSED` (free-form outside the window — use a template); `409 CONTACT_SUPPRESSED`; `400 MEDIA_TEMPLATE_UNSUPPORTED`; `409 TEMPLATE_NOT_APPROVED`; `409 TEMPLATE_VARIABLES_MISMATCH` when the variable count is wrong; `409 SEND_BLOCKED` when number health is not `GREEN`; `409 FREQUENCY_CAP_EXCEEDED` when a marketing template would break the configured marketing cap; `503 WHATSAPP_NOT_CONFIGURED` when no sender is configured; `502 META_SEND_FAILED` with Meta's code.

**Notes:** sending a template outside the window does not reopen it. The window reopens only when the contact sends an inbound message. A manual MARKETING template send updates `last_marketing_sent_at` and the unanswered count like a campaign send (`W-D44`). Manual inbox replies remain allowed when the day's campaign cap is reached; number-health blocking still applies.

### W20 `POST /v1/admin/whatsapp/conversations/{id}/notes`

Body `{ "body": "string" }` (1–1000 chars, `W-D64`). **Success 201:** `{ note_id, created_at }`. Never sent to WhatsApp.

### W37 `DELETE /v1/admin/whatsapp/conversations/{id}/notes/{note_id}`

Permanently deletes one internal note from the conversation. Only rows created by W20 (`direction = note`) can be deleted. **Success 204.** **Errors:** `404 CONVERSATION_NOT_FOUND`; `404 NOTE_NOT_FOUND`.

### W21 `POST /v1/admin/whatsapp/conversations/{id}/read`

Clears `unread_count`. The inbox calls it when a thread opens; a new inbound message while the thread is open is also treated as read (`W-D54`). **Success 204.**

### W22 `POST /v1/admin/whatsapp/conversations/{id}/media/{message_id}/retry`

Runs the media download again (`JOBS.md` W-J3 logic, for one file). **Success 200:** `{ "download_status": "stored" | "failed" }`; already-stored media returns `stored` without downloading again. **Errors:** `404 MESSAGE_NOT_FOUND`; `409 MEDIA_EXPIRED` when Meta returns 404 for the media id (Meta media URLs expire); `422 MEDIA_TOO_LARGE` when the file exceeds 16 MB; `503 WHATSAPP_NOT_CONFIGURED` when no access token is configured.

### W23 `GET /v1/admin/whatsapp/summary`

`{ "unread_total": 3, "window_open_total": 5, "running_campaigns": 1, "contacts_total": 4218, "templates_approved": 4, "templates_pending": 2, "quality_rating": "GREEN", "messaging_limit_tier": "TIER_1K", "sends_today": 412, "daily_cap": 1000, "usage_percent": 41, "is_send_blocked": false, "stale": false, "health_stale": false }`. `unread_total` is unread messages, not threads (`W-D40`). `stale` is true when a running campaign has made no progress for 10 minutes; `health_stale` is true when the latest health check is older than 15 minutes (`W-D63`). Drives the nav badges and the health strip on `SCR-W-08`.

### W24 `GET /v1/admin/whatsapp/number-health`

Returns the current state (the latest `wa_number_health` row), `health_stale` (latest check older than 15 minutes, `W-D63`), and the last 20 checks. Each row: `quality_rating`, `messaging_limit_tier`, `throughput`, `is_send_blocked`, `blocked_reason`, `checked_at`. Drives the health strip on `SCR-W-08` and `SCR-W-06`.

### W25 `POST /v1/admin/whatsapp/number-health/sync`

Reads `GET /{phone_number_id}` from Graph and runs the `W-J6` guard now, so the operator need not wait for the schedule. Writes a new `wa_number_health` row when a value changed, pauses every running campaign when the rating is not `GREEN`, and returns the same shape as W24.

**Success 200:** W24 shape.
**Errors:** `502 META_SYNC_FAILED`.

## W7b. Added operator routes (W26-W35)

### W26 `PUT /v1/admin/whatsapp/templates/{id}`

Edits a template that is still a draft. Body is the same content fields as W09 (`header`, `body`, `footer`, `buttons`); `name` and `language` cannot change. No Meta call is made.

**Success 200:** W2.2 with `status: "draft"`.
**Errors:** `404 TEMPLATE_NOT_FOUND`; `409 TEMPLATE_NOT_DRAFT` when the template is not a draft; `400 VALIDATION_ERROR` with `fields[]`.

### W27 `POST /v1/admin/whatsapp/campaigns/preview`

Body: `template_id`, `audience`, `include_non_opt_in`. Performs the same template and audience validations as W12 but writes nothing; it does not accept or require body or URL-button mappings because it computes counts only.

**Success 200:** `{ audience_preview: { total, suppressed_excluded, frequency_capped, ignored_excluded, non_opt_in } }`. `total` is all matched contacts; `non_opt_in` is all matched contacts without opt-in (`W-D53`).
**Errors:** the validation and template errors of W12, including `MEDIA_TEMPLATE_UNSUPPORTED`, except that `SEND_BLOCKED` and `NON_OPT_IN_NOT_ACKNOWLEDGED` are not raised; the preview only reports counts.

### W28 `POST /v1/admin/whatsapp/conversations/{id}/state`

Body `{ "is_open": true|false }`. Closes or reopens the thread. Close is manual and does not clear messages or change the customer-service window. A new inbound message on a closed thread reopens it automatically and marks it unread (`W-D54`).

**Success 200:** the W2.4 conversation projection.
**Errors:** `404 CONVERSATION_NOT_FOUND`; `400 VALIDATION_ERROR`.

### W29 `GET /v1/admin/whatsapp/settings`

Returns settings (`W-D39`). Credentials are never returned in full: `whatsapp_access_token`, `whatsapp_app_secret` and `whatsapp_verify_token` appear as `{ "configured": true, "masked": "…abcd" }`; the ID fields appear as plain values. Each value also reports its source: `settings`, `env` or `default`.

### W30 `PUT /v1/admin/whatsapp/settings`

Body: any subset of `promotional_words`, `short_link_domains`, `optout_words`, `optin_words`, `optout_template_id`, `optin_template_id`, `send_rate_per_second`, `send_burst`, `drip_interval_ms`, `window_hours`, `same_number_min_gap_seconds`, `marketing_cap_hours`, `warmup_day1_cap`, `warmup_day2_cap`, `warmup_mid_cap`, `warmup_started_at`, `whatsapp_phone_number_id`, `whatsapp_waba_id`, `whatsapp_access_token`, `whatsapp_app_secret`, `whatsapp_verify_token`, `meta_graph_version`. An explicit `null` clears a value and falls back to env then the default. An empty credential string is treated as `null`.

**Success 200:** W29 shape.
**Errors:** `400 VALIDATION_ERROR` (out-of-range limits; `drip_interval_ms` outside 1000–30000; `window_hours` or `marketing_cap_hours` outside 1–168; an empty opt-out/opt-in list; a non-approved acknowledgement template; a template that is not UTILITY).

### W31 `GET /v1/admin/whatsapp/tags`

Returns every reusable tag from `wa_tags` plus every tag used on an active contact, with usage counts and optional presentation metadata for the import tag picker and the contacts tag manager. Archived contacts do not contribute to `contact_count`; their usage is reported separately as `archived_count`. A reusable tag with no active contacts, including a tag retained after archiving all its contacts, has `contact_count: 0`. `color` is one of `neutral`, `primary`, `success`, `warning`, `danger`, `info` or `accent`; both `color` and `description` are `null` when unset. Sort by `contact_count` descending, then `tag` ascending.

**Success 200:** `{ "tags": [{ "tag": "vip", "contact_count": 42, "archived_count": 3, "color": "warning", "description": "High-value customers" }, { "tag": "priority", "contact_count": 0, "archived_count": 0, "color": null, "description": null }] }`.

### W32 `POST /v1/admin/whatsapp/tags/action`

Renames, updates metadata or deletes one tag across every contact and in the reusable-tag registry. Tags are trimmed and lower-cased before the match. Import history (`wa_imports.tags`) is not changed.

Body (rename): `{ "action": "rename", "tag": "vip", "new_tag": "priority" }`.
Body (update): `{ "action": "update", "tag": "vip", "color": "warning", "description": "High-value customers" }`. Both `color` and `description` are optional; omit or send `null` to leave a field unchanged. `color` must be one of `neutral`, `primary`, `success`, `warning`, `danger`, `info` or `accent`; `description` is trimmed and limited to 120 characters.
Body (delete): `{ "action": "delete", "tag": "vip" }`.

A rename to a tag that already exists merges both tags on each affected contact, deduplicates the array and keeps one reusable tag; the surviving reusable tag keeps its metadata. An update changes only `wa_tags` metadata and does not rewrite contacts. A delete removes the tag from archived contacts and from the registry, but is blocked while any active contact still uses it. A registry-only or archived-only tag can be deleted with `contacts_updated` equal to the archived rows rewritten (or `0`).

**Success 200:** rename returns `{ "action": "rename", "tag": "vip", "new_tag": "priority", "contacts_updated": 42, "color": null, "description": null }`; update returns `{ "action": "update", "tag": "vip", "new_tag": null, "contacts_updated": 0, "color": "warning", "description": "High-value customers" }`; delete returns `new_tag: null` with `color` and `description` `null`.
**Errors:** `400 VALIDATION_ERROR` when a tag is empty or over 40 characters, when `new_tag` equals `tag`, or when `color`/`description` is invalid; `404 TAG_NOT_FOUND` when neither a contact nor the registry has the tag; `409 TAG_IN_USE` when active contacts still use the tag.

### W33 `POST /v1/admin/whatsapp/tags`

Adds a reusable tag that can exist with 0 contacts. The value is trimmed and lower-cased. Use this from **Manage tags**; creating a tag does not assign it to any contact.

Body: `{ "tag": "priority", "color": "success", "description": "Follow up this week" }`. `color` and `description` are optional; `color` must be one of `neutral`, `primary`, `success`, `warning`, `danger`, `info` or `accent`; `description` is trimmed and limited to 120 characters.

**Success 201:** `{ "tag": "priority", "contact_count": 0, "archived_count": 0, "color": "success", "description": "Follow up this week" }`.

**Errors:** `400 VALIDATION_ERROR` when the tag is empty or over 40 characters, or when `color`/`description` is invalid; `409 TAG_ALREADY_EXISTS` when the tag is already in the registry or already used by any contact.

### W34 `POST /v1/admin/whatsapp/contacts/archive`

Archives contacts instead of deleting them. Archived contacts are hidden from W04 (unless `archived=true`), W05, W06, W31 counts and broadcast audiences. Messages, conversations, campaign history and import records are kept. The archive is reversible with `W35`.

Body (selected rows): `{ "mode": "selected", "contact_ids": ["uuid"], "confirm_count": 1 }`. `contact_ids` is deduplicated and limited to 200; `confirm_count` must equal the deduplicated id count and the number of active contacts found, otherwise the request is rejected so a stale selection cannot archive the wrong rows.

Body (tag): `{ "mode": "tag", "tag": "vip", "confirm_tag": "vip" }`. Archives every active contact with the tag; `confirm_tag` must match the normalized tag. Tags used by archived contacts are retained in `wa_tags` with `contact_count: 0`.

**Success 200:** `{ "archived": 12, "skipped": 0 }`. Tag mode returns `skipped: 0`.
**Errors:** `400 VALIDATION_ERROR` when the body is invalid, `confirm_count` or `confirm_tag` does not match, or the selection changed; `404 TAG_NOT_FOUND` when tag mode finds neither a reusable tag nor any contact carrying it.

### W35 `POST /v1/admin/whatsapp/contacts/restore`

Restores archived contacts and requires at least one tag. The supplied tags replace the contact's tags, are trimmed, lower-cased and deduplicated, and are created in `wa_tags` if new. Non-archived ids are skipped.

Body: `{ "contact_ids": ["uuid"], "tags": ["priority"] }`. `contact_ids` is deduplicated and limited to 200; `tags` is 1–40 values.

**Success 200:** `{ "restored": 2, "skipped": 0 }`.
**Errors:** `400 VALIDATION_ERROR` when no tags are supplied or the body is invalid; `404 CONTACT_NOT_FOUND` when none of the ids are archived.

### W38 `POST /v1/admin/whatsapp/contacts/tags`

Adds tags to and/or removes tags from up to 200 selected contacts in one request. Tags are trimmed, lower-cased and deduplicated. Add tags are created in `wa_tags` if new; removed tags stay in the registry. Archived contacts and contacts that would not change are skipped. At least one of `add_tags` or `remove_tags` is required.

Body: `{ "contact_ids": ["uuid"], "add_tags": ["vip"], "remove_tags": ["cold"] }`. `contact_ids` is deduplicated and limited to 200; each tag list is limited to 40 tags.

**Success 200:** `{ "updated": 12, "skipped": 1, "added": ["vip"], "removed": ["cold"] }`. `updated` counts contacts whose tags changed; `skipped` counts archived, unchanged or missing ids; `added` and `removed` echo the normalized tags applied.
**Errors:** `400 VALIDATION_ERROR` when neither `add_tags` nor `remove_tags` is supplied, or a tag is empty or over 40 characters.

## W8. Webhook (public)

### WH-GET `/whatsapp/webhook`

Query `hub.mode`, `hub.verify_token`, `hub.challenge`.

**Success 200:** the raw `hub.challenge` as `text/plain`, with no envelope, and only when `hub.mode=subscribe` and the token equals the configured verify token (settings first, then env).
**Errors:** `403 FORBIDDEN` otherwise; `503 WHATSAPP_NOT_CONFIGURED` when no verify token exists.

### WH-POST `/whatsapp/webhook`

**Authentication:** `X-Hub-Signature-256` = `sha256=<hex HMAC of the raw body with the configured app secret>` (settings first, then env). Compare in constant time. A bad or missing signature → `403 FORBIDDEN` and no state change.

**Handled event types** (`entry[].changes[].field`):

| Field | Handling |
| --- | --- |
| `messages` | `value.messages[]` = inbound; `value.statuses[]` = delivery events |
| anything else | ignored, `200` |

**Inbound message** (`messages[]`):

1. Check `metadata.phone_number_id` against the configured phone number id (settings first, then env); a mismatch is logged and ignored with `200`.
2. Insert into `wa_webhook_events` keyed on the event. A `23505` unique violation means a redelivery and is answered `200` with no further work. This is the dedupe; the earlier `wamid` lookup is only an optimisation.
3. Upsert the contact by `from`; create the thread if it is missing; insert into `wa_messages` with `direction = inbound` and `sent_at` = the Meta timestamp.
4. Set `thread.last_inbound_at = timestamp` and mirror it onto `wa_contacts.last_inbound_at` and `last_interaction_at`; reset `unanswered_marketing_count = 0`. This starts the customer-service window.
5. If the text, after trimming outer spaces and ignoring case, equals a configured `optout_words` entry (default `STOP`, `UNSUBSCRIBE`), or a button/list reply is `Stop Promos`: when the contact was not already suppressed, set `is_suppressed = true`, `suppression_reason = 'opt_out'`, `opt_in = false`, `opt_in_source = 'inbound_reply'`, and queue one acknowledgement in `wa_outbound_queue` when an approved acknowledgement template is configured. Punctuation is not stripped, so `STOP!` does not match (`W-D59`). A repeated STOP writes the message but sends no second acknowledgement (`W-D43`).
6. If the text equals a configured `optin_words` entry (default `START`) and the contact is suppressed, clear suppression, set `opt_in = true`, `opt_in_source = 'inbound_reply'`, and queue one `wa_optin_ack` when that template is approved.
7. If the text is a button reply or list reply, store it with that kind; a location stores `latitude,longitude` in `body`.
8. Media messages store the media id; `JOBS.md` W-J3 fetches the file. The raw Meta URL is never fetched inside the webhook request.

**Delivery event** (`statuses[]`):

1. Find the campaign recipient row by `statuses[].id` (`wamid`); a queue acknowledgement with that `wamid` updates only its `wa_messages` row. An id that matches neither is unknown. Unknown → answer `502` so Meta redelivers; the send may not have committed yet (`JOBS.md` W-J1).
2. Apply only forward moves from `MESSAGES.md` §2. `delivered` after `read` is ignored; `failed` after `read` is ignored.
3. Update `recipient.status` and `status_at`, and on failure `error_code` and `error_message`. Update the matching `wa_messages` row by `wamid` with the same status (`W-D42`). A non-retryable failure also suppresses the contact when the code is `131026` (`W-D22`), with reason `undeliverable`.
4. Mark `replied = TRUE` on exactly one recipient: the campaign message referenced by `context.id` when present. Otherwise use the latest campaign message sent to that contact in the 24 hours before the inbound message. If neither matches, no campaign is credited (`W-D56`).

**Success 200:** `{ "received": true }` for every authenticated, well-formed callback.

**Errors:** `400 VALIDATION_ERROR` (malformed JSON); `403 FORBIDDEN` (bad signature). There is no other status for an authenticated, well-formed callback except `502` for a status whose `wamid` is not yet known, which asks Meta to redeliver once the send has committed.

**Notes:** the webhook makes no Graph calls and downloads no media; it only writes. It is mounted with a raw body parser before the global `express.json` (see `TECHNOLOGY.md` §2.1).

## W9. Error codes (module)

| Code | HTTP | Meaning |
| --- | --- | --- |
| `CONTACT_NOT_FOUND` | 404 | No active contact with that id, or no archived contact for restore |
| `TAG_NOT_FOUND` | 404 | Neither a contact nor the registry has the tag being renamed, deleted or archived |
| `TAG_ALREADY_EXISTS` | 409 | The tag is already in the registry or already used by a contact |
| `TAG_IN_USE` | 409 | Active contacts still use the tag; archive or rename them first |
| `CONVERSATION_NOT_FOUND` | 404 | No conversation with that id |
| `TEMPLATE_NOT_FOUND` | 404 | No local template with that id |
| `CAMPAIGN_NOT_FOUND` | 404 | No campaign with that id |
| `MESSAGE_NOT_FOUND` | 404 | No message with that id in that conversation |
| `NOTE_NOT_FOUND` | 404 | No internal note with that id in that conversation |
| `PHONE_IMMUTABLE` | 400 | Attempt to change `phone_e164` |
| `CSV_HEADER_MISMATCH` | 400 | A mapped column is not in the file |
| `PHONE_NOT_NORMALISABLE` | 400 | A row's phone cannot become E.164 (reported per row) |
| `IMPORT_IN_PROGRESS` | 409 | Another import holds the single-import lock |
| `TEMPLATE_NAME_TAKEN` | 409 | The same name + language already exists for this WABA |
| `TEMPLATE_NOT_DRAFT` | 409 | Submit called on a template that is not a draft |
| `TEMPLATE_NOT_APPROVED` | 409 | A campaign or send uses a template Meta has not approved |
| `TEMPLATE_VARIABLES_MISMATCH` | 409 | Body positions or URL-button mappings do not match the template |
| `NON_OPT_IN_NOT_ACKNOWLEDGED` | 400 | Audience has non-opted-in contacts without acknowledgement |
| `CAMPAIGN_INVALID_TRANSITION` | 409 | Action not allowed in the current status |
| `CAMPAIGN_RETRY_EXHAUSTED` | 409 | The failed set was already retried once |
| `MEDIA_TOO_LARGE` | 422 | A downloaded media file exceeds `WA_MEDIA_MAX_BYTES` |
| `WHATSAPP_NOT_CONFIGURED` | 503 | Required credentials are absent from both settings and env |
| `WINDOW_CLOSED` | 409 | Free-form send outside the customer-service window |
| `CONTACT_SUPPRESSED` | 409 | Send to a suppressed contact |
| `MEDIA_EXPIRED` | 409 | Meta no longer serves the media id |
| `MEDIA_TEMPLATE_UNSUPPORTED` | 400 | Template has an image/video header, which is not supported yet (`W-D61`) |
| `SEND_BLOCKED` | 409 | Number health is blocked after a quality drop (`W-D18`) |
| `DAILY_LIMIT_REACHED` | 409 | Start or resume at or above 75% of the daily cap (`W-D50`) |
| `TEMPLATE_IN_USE` | 409 | A campaign still uses the template being replaced (`W-D51`) |
| `FREQUENCY_CAP_EXCEEDED` | 409 | A retry or manual send would break the configured marketing cap (`W-D19`, `W-D57`) |
| `META_SEND_FAILED` | 502 | Graph send returned an error |
| `META_TEMPLATE_SUBMIT_FAILED` | 502 | Graph template creation failed |
| `META_SYNC_FAILED` | 502 | Graph status read failed |

All use the main envelope with one `code`, one `message` and `fields[]` on `400`.

Two values appear in `wa_campaign_recipients.error_code` that are not HTTP responses and never reach the client as an error body: `CAMPAIGN_CANCELLED` (written when a cancel fails queued rows) and `WA_UNKNOWN_STATUS` (a status Meta sent that the module does not map). They use the `WA_` prefix so they cannot be mistaken for a Meta code. A stale claim is retried, not written as an error (`W-D48`).

## W10. Rate limits

Operator routes follow `docs/API.md` §15.2. The webhook is exempt from API rate limiting, so Meta retries can never be blocked into a permanent failure; a bad signature is rejected before any work.

## W11. Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.0 | 2026-12-10 | Initial API contract `W01`–`W23`, webhook, module error codes. |
| v1.1 | 2026-12-10 | Added `SEND_BLOCKED` and `FREQUENCY_CAP_EXCEEDED`; audience preview gains `frequency_capped` and `ignored_excluded`; W23 gains health fields. |
| v1.2 | 2026-12-11 | Anti-ban pass: pacing, error classes, warm-up, usage guard. |
| v1.3 | 2026-12-11 | Bug-audit fixes: W24/W25 number health; reschedule and unschedule; no forced completion; retry and cap errors on W15; `last_interaction_at` sort; `MEDIA_TOO_LARGE`; stale-claim and cancel codes documented; webhook `502` for unknown `wamid`, own dedupe key, reply rule tightened, imported-import lock timeout. |
| v1.4 | 2026-12-11 | Gap-closing pass: 30 routes with W26–W30; draft edit, audience preview, thread state and settings; stateless import preview; phone-audience contact creation and tagging; separate campaign created/scheduled filters; inbox unread is messages; notes separate; outbound media deferred; STOP/START acknowledgement queue; status updates on both recipient and message; webhook credentials from settings or env; `WHATSAPP_NOT_CONFIGURED`. |
| v1.5 | 2026-12-11 | Final pre-implementation pass: 29 routes with W07 retired; partial imports and no update path; exact STOP/START words; manual opt-in on W06; 3-second drip and no batch setting; daily-limit start block and midnight auto-resume; template submit/rejection ordering and `TEMPLATE_IN_USE`; media-template block; `health_stale`; reply attribution by context; audience totals; thread reopen/read; and new error codes. |
| v1.6 | 2026-12-11 | Implementation clarification: extra import mapping keys become attributes (max 10); contact projection exposes `last_interaction_at` for the list sort. |
| v1.7 | 2026-12-12 | Import tags: W02 accepts normalized tags, W03 returns import tags, and W31 lists contact tag suggestions with usage counts. |
| v1.8 | 2026-12-12 | Added W32 tag rename/delete with merge behaviour, `TAG_NOT_FOUND`, and 31 active operator routes. The web import wizard now requires at least one tag before preview. |
| v1.9 | 2026-12-12 | Added W33 reusable tag creation, `wa_tags` in W31/W32, `TAG_ALREADY_EXISTS`, and 32 active routes. |
| v1.10 | 2026-12-12 | Added W34 contact archive (selected rows or tag), W35 restore with required tags, `archived` list filter, active-only tag counts, `TAG_IN_USE` for deleting in-use tags, and 34 active routes. |
| v1.11 | 2026-12-12 | Clarified template implementation: W09 version sources must be approved or rejected and keep the same name/language; W11 keeps the local status, refreshes `last_synced_at` and logs a warning for an unknown Meta status (`W-D52`). |
| v1.12 | 2026-12-12 | Added W36 single-template detail for the full-page builder and 35 active operator routes. |
| v1.13 | 2026-12-12 | Added W-D70 button objects to W09/W26: quick reply, URL, phone number and copy code; 10 total, 2 URL, 1 phone, 1 copy code, grouped ordering, dynamic URL `{{1}}` and example rules. |
| v1.14 | 2026-12-13 | Added W-D71 campaign `button_variables` to W12 and clarified W27 does not require mappings; URL-button mismatches reuse `TEMPLATE_VARIABLES_MISMATCH`. |
| v1.15 | 2026-12-13 | Clarified WH-POST status handling for `wa_outbound_queue` acknowledgements: they update the matching `wa_messages` row and do not return `502` when no campaign recipient exists. |
| v1.16 | 2026-12-13 | Added case-insensitive `q` campaign-name search to W13 and `replied=true|false` recipient filtering to W16. |
| v1.17 | 2026-12-13 | Added `template` to the W18 `messages[].kind` list to match persisted campaign sends and the schema constraint. |
| v1.18 | 2026-12-13 | Documented `TEMPLATE_VARIABLES_MISMATCH` and `WHATSAPP_NOT_CONFIGURED` as W19 errors. |
| v1.19 | 2026-12-13 | Clarified W22 success values, idempotent stored media, signed `local_url` exposure on stored inbound media, and `MEDIA_TOO_LARGE`/`WHATSAPP_NOT_CONFIGURED` errors. |
| v1.20 | 2026-12-13 | Corrected W15 transitions: `start` schedules a draft, only `W-J1` moves `scheduled → running`, and `cancel` is limited to scheduled, running or paused campaigns. |
| v1.21 | 2026-12-13 | Clarified that W19 cannot send templates with dynamic URL buttons; the picker hides them and direct sends return `TEMPLATE_VARIABLES_MISMATCH`. |
| v1.22 | 2026-12-13 | Added W37 delete internal note; documented failed-message `error_code` / `error_message` on W18. |
| v1.23 | 2026-12-13 | Tag colour and description metadata on W31/W32/W33, the W32 `update` action, tag auto-registration from W06 and imports, and W38 bulk add/remove tags on selected contacts. |




