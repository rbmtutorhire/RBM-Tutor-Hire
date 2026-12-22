# WhatsApp Broadcast Module — API Contract

| Item | Details |
| --- | --- |
| Document | `docs/whatsapp/API.md` v1.52 |
| Status | v1.52 (2026-12-21) |
| Base | `/v1/admin/whatsapp` for operator routes; `/whatsapp/webhook` for Meta |
| Inherits | Envelope, errors, list shape, pagination, conventions from `docs/API.md` §2 |

**One line:** 47 active operator routes and public webhook routes. `W07` is retired; IDs are not renumbered. Everything is under `admin` except the webhook, and the payloads use the main-set envelope unchanged. Brand accounts scope every operator route (`W-D99`), and custom audiences scope contacts, imports, templates, campaigns and inbox (`W-D100`).

## Doc set

Siblings in this module: `docs/whatsapp/README.md`, `docs/whatsapp/PRD.md`, `docs/whatsapp/SCREENS.md`, `docs/whatsapp/SCHEMA.md`, `docs/whatsapp/TECHNOLOGY.md`, `docs/whatsapp/JOBS.md`, `docs/whatsapp/MESSAGES.md`, `docs/whatsapp/DECISIONS.md`, `docs/whatsapp/UI.md`.

## W0. How to read this document

- Every operator route needs `Authorization: Bearer <access token>` with `users.role = 'admin'`, exactly like `docs/API.md` §7. A non-admin gets the main-set `403 FORBIDDEN`.
- Codes written as `404 CONTACT_NOT_FOUND` etc. are module codes. They are listed in §W9 and added to `docs/API_ERROR_SPECIFICATION.md` when implemented.
- Success and error bodies use the main envelope as-is, so they are not repeated for each route.
- Timestamps are ISO 8601 UTC; the UI shows IST.
- Phone numbers in responses are masked unless the route is an operator list or a thread the operator owns (which is every route here). Masking applies only to validation errors that echo a value back.
- Every operator route except `W42`-`W44` accepts an optional `account_id` UUID query parameter. Omission resolves the default account (legacy callers); invalid UUIDs return `400 VALIDATION_ERROR`, unknown accounts `404 ACCOUNT_NOT_FOUND`. Account-scoped reads and the SSE stream work for inactive accounts; every non-GET operator request on an inactive account returns `409 ACCOUNT_INACTIVE`. The web app always sends the selected account.
- Operator routes except `W42`-`W44` also accept an optional `audience_id` UUID query parameter. Omission resolves the account default audience (`General`, or whichever audience has `is_default = true`); invalid UUIDs return `400 VALIDATION_ERROR` on `audience_id`, and an unknown or cross-account audience returns `404 AUDIENCE_NOT_FOUND`. The selected audience scopes contacts and imports (`W01`-`W06`, `W31`-`W35`, `W38`, `W40`), template listing, creation and new versions (`W08`, `W09`, `W26`), campaign listing, creation, preview and actions (`W12`, `W13`, `W15`, `W27`) and the inbox (`W17`). Detail and mutation routes addressed by row id remain account-scoped: a template, contact or campaign keeps its own `audience_id`, and an inbox thread follows its contact's audience. Audience management (`W45`-`W47`), template assignment (`W48`), template submit/sync/disable routes, campaign detail/recipients, settings and tags stay account-level.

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
| W38 | POST | `/v1/admin/whatsapp/contacts/tags` | Bulk add/remove tags on selected contacts |
| W39 | POST | `/v1/admin/whatsapp/templates/{id}/disable` | Disable a template locally |
| W40 | POST | `/v1/admin/whatsapp/contacts` | Add one contact individually |
| W41 | GET | `/v1/admin/whatsapp/events` | Authenticated SSE inbox invalidation stream |
| W42 | GET | `/v1/admin/whatsapp/accounts` | List brand accounts |
| W43 | POST | `/v1/admin/whatsapp/accounts` | Create a brand account |
| W44 | PATCH | `/v1/admin/whatsapp/accounts/{id}` | Update name, timezone, default or active state |
| W45 | GET | `/v1/admin/whatsapp/audiences` | List audiences with active contact counts |
| W46 | POST | `/v1/admin/whatsapp/audiences` | Create an active audience |
| W47 | PUT | `/v1/admin/whatsapp/audiences/{id}` | Rename or activate/deactivate an audience |
| W48 | POST | `/v1/admin/whatsapp/templates/{id}/audience` | Assign a template to an active audience |
| WH | GET/POST | `/whatsapp/webhook/{webhook_key}` | Meta verification and delivery callback for one account; `/whatsapp/webhook` remains the default account |

## W2. Common payload shapes

### W2.1 Contact projection

```json
{
  "contact_id": "uuid",
  "audience_id": "uuid or null",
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
  "audience_id": "uuid or null",
  "name": "order_update_v2",
  "language": "en_US",
  "category": "UTILITY",
  "status": "approved",
  "version": 2,
  "meta_template_id": "1234567890",
  "rejection_reason": null,
  "variables": 2,
  "header": { "type": "text", "text": "Order update" },
  "has_media_header": false,
  "body": "Your order {{1}} is {{2}}.",
  "footer": null,
  "buttons": [{ "type": "QUICK_REPLY", "text": "Track" }],
  "created_at": "2026-12-10T09:00:00Z",
  "submitted_at": "2026-12-10T09:30:00Z",
  "approved_at": "2026-12-10T10:00:00Z",
  "last_synced_at": "2026-12-10T10:00:00Z"
}
```

`has_media_header` is `true` when a header exists and its type is not `text`; it is `false` for a text header or no header. The UI uses it to disable media templates before a send is attempted (`W-D61`).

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

**Errors:** `400 VALIDATION_ERROR`; `409 IMPORT_IN_PROGRESS` when another import is running (one import at a time); `409 AUDIENCE_INACTIVE` when the selected audience is inactive.

**Notes:** good rows are saved and bad rows are skipped; the import is `partial` when anything was skipped or rejected (`W-D60`). New contacts are assigned to the selected audience; phone uniqueness remains account-wide, so a phone already present in another audience of the same account is skipped as an existing duplicate, and no import ever moves contacts. Selected tags are applied only to newly created contacts and stored on the import row; existing phone numbers are skipped, never updated. Safe to repeat: posting the same file again imports nothing new. An import left `running` for more than 10 minutes is marked `failed` before the new import starts, so the lock releases itself (see `SCHEMA.md` §3). Imports require an active selected audience.

### W03 `GET /v1/admin/whatsapp/imports`

List of imports for the selected audience: `import_id`, `file_name`, `rows_total`, `imported`, `skipped`, `invalid`, `tags`, `created_at`, `status` (`running`, `completed`, `partial`, `failed`). Paginated per `docs/API.md` §2.3.

## W4. Contacts

### W04 `GET /v1/admin/whatsapp/contacts`

Query: `q` (name or phone contains), `tag` (repeatable), `opt_in` (`true|false`), `suppressed` (`true|false`), `archived` (`true|false`, default `false`), `page`, `limit` (default 50, max 200), `sort` (`created_at|updated_at|full_name|last_interaction_at`, default `created_at` desc).

**Success 200:** list envelope of W2.1 for the selected audience. `archived=false` returns only active contacts; `archived=true` returns only archived contacts. Unassigned contacts are not included in a normal audience contact list; they appear in the inbox under `inbox_scope=unassigned` until assigned.

### W05 `GET /v1/admin/whatsapp/contacts/{id}`

W2.1 plus `recent_thread` (conversation projection or `null`) and `campaign_history` (last 20 recipients). Archived contacts are not returned. The contact is account-scoped, so a detail lookup can return an unassigned contact or a contact in any audience; `audience_id` identifies its owner.

**Errors:** `404 CONTACT_NOT_FOUND` (missing or archived).

### W06 `PUT /v1/admin/whatsapp/contacts/{id}`

Body: any subset of `audience_id`, `full_name` (max 100), `email`, `city`, `tags` (each max 40), `attributes`, `opt_in`, `opt_in_source`, `is_suppressed`, `suppression_reason`. The phone number cannot change; a new number is a new contact. Archived contacts cannot be updated until restored (`W35`). `audience_id` moves the contact to that active audience in the same account; because conversations hang off the contact, its inbox conversations move with it, while historical campaigns keep their original `audience_id` and recipient snapshots. There is no API for assigning a contact to an inactive audience or clearing its audience; assign unassigned contacts with W06 to an active audience.

Setting `opt_in: true` clears suppression and sets `opt_in_source` to `manual` or the supplied source; if the contact previously sent STOP, the UI must show a confirmation warning first (`W-D59`). Setting `is_suppressed: true` requires `suppression_reason`; `is_suppressed: false` clears both. Setting `opt_in: false` only clears consent; it does not suppress by itself.

`W07` is retired; this route is the single contact action for profile, opt-in and suppression (`W-D59`).

**Success 200:** W2.1. **Errors:** `404 CONTACT_NOT_FOUND`; `404 AUDIENCE_NOT_FOUND`; `409 AUDIENCE_INACTIVE`; `400 VALIDATION_ERROR` (`400 PHONE_IMMUTABLE` if `phone_e164` is present; missing `suppression_reason` when `is_suppressed` is true; `full_name` over 100 chars; a tag over 40 chars).

## W5. Templates

### W08 `GET /v1/admin/whatsapp/templates`

Query: `status`, `category`, `language`, `q`, `unassigned` (`true` lists templates with `audience_id = null`; `false` or omitted lists templates assigned to the selected audience, `audience_id = resolved audience`).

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

Rules: `name` matches `^[a-z0-9_]{1,100}$` (`W-D64`); `language` comes from a short list (`en`, `en_US`, `hi`); category is one of three; body is 1–1024 chars; body placeholders start at `{{1}}` and run contiguously from `{{1}}` to the highest position, and any position below 1 or a non-integer position is a validation error (`W-D78`); the header and footer are plain text with no placeholders; at most 10 buttons.

Button objects (`W-D70`):

| Type | Fields | Rule |
| --- | --- | --- |
| `QUICK_REPLY` | `type`, `text` | Text 1-25 chars. Up to 10 quick replies, and they must be contiguous. |
| `URL` | `type`, `text`, `url`, optional `example` | Text 1-25; up to 2 URL buttons. A static URL has no placeholder. A dynamic URL ends with exactly one `{{1}}` and sends `example` as its sample; `example` is required only for a dynamic URL. The URL cannot be only `{{1}}`. |
| `PHONE_NUMBER` | `type`, `text`, `phone_number` | Text 1-25; `phone_number` is 8-20 digits with an optional leading `+`; up to 1. |
| `COPY_CODE` | `type`, `example` | No custom label: WhatsApp shows "Copy code". `example` is 1-20 chars; up to 1. |

All non-quick-reply buttons and all quick replies must each be contiguous, but either group may come first. A whole-link dynamic URL uses the operator's redirect endpoint, for example `https://go.example.com/{{1}}`; Meta does not accept a URL that is only `{{1}}`. UTM parameters and click tracking are campaign settings, not template fields. The builder preview shows website, phone and copy-code buttons individually and collapses quick replies into one generated **See all options** row; that row is not stored or submitted.

`based_on_template_id` is optional. When set, the source must be `approved` or `rejected`, must be the latest version for its name and language (no newer version exists), and must use the submitted `name` and `language`; the new row saves the submitted content with `version + 1` and is a draft. It is the only case where a duplicate `(name, language)` is allowed. A superseded source or an existing newer draft returns `400 VALIDATION_ERROR` on `based_on_template_id`; open the latest draft or version instead.

**Success 201:** W2.2 with `status: "draft"` assigned to the selected audience.
**Errors:** `409 AUDIENCE_INACTIVE` when the selected audience is inactive; `404 AUDIENCE_NOT_FOUND`; `400 VALIDATION_ERROR` with `fields[]` (including `based_on_template_id` when the source is missing, not `approved`/`rejected`, superseded, not in the selected audience, or has a different name/language, and `footer` when it contains placeholders); `409 TEMPLATE_NAME_TAKEN` (a `pending` or `approved` row already exists for this name and language and no `based_on_template_id` was given). Template names and versions remain unique per account across audiences; only the audience ownership is local metadata.

### W10 `POST /v1/admin/whatsapp/templates/{id}/submit`

Checks the template again, then calls Graph `POST /{waba_id}/message_templates`. On success, a submitted new version becomes `pending` while the previous approved row for the same name and language stays `approved` and usable by existing campaigns (`W-D51`). If the Graph call fails, nothing changes and the old row stays approved. Submission is refused while a `draft`, `scheduled`, `running` or `paused` campaign uses the old approved row or while it is configured as the opt-out/opt-in acknowledgement template.

**Success 200:** W2.2 with `status: "pending"`.
**Errors:** `404 TEMPLATE_NOT_FOUND`; `409 TEMPLATE_NOT_DRAFT`; `409 TEMPLATE_IN_USE` when a `draft`, `scheduled`, `running` or `paused` campaign uses the previous approved row, or when the previous approved row is the opt-out/opt-in acknowledgement template; `409 SEND_BLOCKED` is not used here (template submission is allowed while sending is blocked); `502 META_TEMPLATE_SUBMIT_FAILED` (the body carries Meta's error code and message, never the token).

An edit to any template needs fresh Meta approval. The previous approved row becomes `disabled` only when Meta approves the new version; if it is rejected, the previous approved row stays approved. If the previous row was `disabled` (for example, locally before the rejection) and no approved row exists, a rejected `pending` version automatically restores the latest lower-version `disabled` row to `approved`. A `disabled` row is never picked for a new campaign and is skipped by the sync job. While a newer version is `pending`, creating or previewing a campaign from the older approved row returns `409 TEMPLATE_NOT_APPROVED` naming the pending version (`W-D51`).

### W11 `POST /v1/admin/whatsapp/templates/{id}/sync`

Pulls this template's status from Graph. `JOBS.md` W-J2 does the same for all templates. On `APPROVED`, the previous approved row for the same name and language is marked `disabled` in the same transaction. On `REJECTED` from `pending`, if no approved row exists, the latest lower-version `disabled` row is restored to `approved` (`W-D51`).

**Success 200:** W2.2. An unsupported Meta status keeps the current local status, refreshes `last_synced_at` and logs a warning (`W-D52`). A `pending` row that Meta does not list refreshes `last_synced_at`, keeps `pending` and returns `502 META_TEMPLATE_NOT_VISIBLE` (`W-D73`); retry after a minute. **Errors:** `404 TEMPLATE_NOT_FOUND`; `502 META_TEMPLATE_NOT_VISIBLE` (pending, not listed yet); `502 META_SYNC_FAILED` (Graph read failure or a non-pending row not returned).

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

**Success 201:** `WhatsappCampaignDetail` (the W14 shape, including `audience`, `audience_id` and `include_non_opt_in`) with `status: "draft"`, or `"scheduled"` when `scheduled_at` is set, plus `audience_preview: { total, suppressed_excluded, frequency_capped, ignored_excluded, non_opt_in }`. The campaign belongs to the selected audience, and its `template_id` must be a template assigned to that same audience.

**Errors:** `409 AUDIENCE_INACTIVE` when the selected audience is inactive; `404 AUDIENCE_NOT_FOUND`; `400 VALIDATION_ERROR` (`name` over 100 chars, malformed mapping, or a duplicate body position/button index); `409 TEMPLATE_NOT_APPROVED` (the template is not approved, is not in the selected audience, or a newer version of its name and language is `pending` Meta review); `409 TEMPLATE_VARIABLES_MISMATCH` when a body position has no mapping, a mapped field does not exist, or a dynamic URL button mapping is missing, duplicated, out of range, points at a static URL, or points at a non-URL button; `400 NON_OPT_IN_NOT_ACKNOWLEDGED` when the audience contains non-opted-in contacts and `include_non_opt_in` is not `true`; `409 SEND_BLOCKED` when number health has blocked sending; `400 MEDIA_TEMPLATE_UNSUPPORTED` when the template has an image/video header (`W-D61`).

**Notes:** recipients are snapshotted in the same transaction from the selected audience only. `audience.type = "all"` therefore means all contacts in that audience, not all account contacts; for pasted phones, a phone already belonging to another audience is not moved or included, and only phones already in the selected audience plus newly created ones participate. `total` is every contact matching the audience before exclusions; `non_opt_in` is matched, non-suppressed contacts that pass the frequency and ignored exclusions and have `opt_in = false` (`W-D94`); it never overlaps `suppressed_excluded`, `frequency_capped` or `ignored_excluded`. Suppressed contacts are always left out and counted. Contacts inside the configured marketing cap (`W-D19`, `W-D57`) and contacts with 5 or more unanswered marketing sends (`W-D20`) are left out of marketing audiences and counted in `audience_preview.frequency_capped` and `audience_preview.ignored_excluded`. Creating a campaign with `scheduled_at` is allowed while usage is high; it waits and starts when safe (`W-D50`).

For `audience.type = "phones"`, a number that is not yet a contact is created in the selected audience with `opt_in = true` and `opt_in_source = "manual"`, because the operator submitted it deliberately (`W-D37`). The optional `tag` is applied, or `pasted-YYYY-MM-DD-HHmm` (IST) when it is absent. A pasted number that already exists in the selected audience is not opted in or out again; one that exists in a different audience is skipped for this campaign.

`button_variables` is separate from body `variables`. `button_index` is the zero-based position in the saved `wa_templates.buttons` array. Every `URL` button ending in `{{1}}` requires exactly one entry; static URL buttons must not appear. Values are fixed, trimmed, non-empty strings with no whitespace and are snapshotted; body `field` mapping does not apply to URL buttons. The Graph adapter maps the saved index to Meta's URL-button parameter index. A `COPY_CODE` button is not part of `button_variables`: the send uses the code saved on that button as the `coupon_code` parameter (`W-D76`).

### W13 `GET /v1/admin/whatsapp/campaigns`

Query: `status`, `q`, `created_from`, `created_to`, `scheduled_from`, `scheduled_to`, `page`, `limit`. `q` is a trimmed, case-insensitive campaign-name search of 1-100 characters and combines with the other filters. The two date ranges are independent (`W-D41`). Returns campaigns in the selected audience only (`audience_id = resolved audience`) as base campaign projections with totals; list rows omit `audience`, `include_non_opt_in` and `webhook_events_received` so a page of campaigns does not carry every audience rule or phone list.

### W14 `GET /v1/admin/whatsapp/campaigns/{id}`

```json
{
  "success": true,
  "data": {
    "campaign_id": "uuid", "audience_id": "uuid", "name": "Dec price list", "status": "running",
    "template_id": "uuid", "template_name": "order_update_v2", "language": "en_US",
    "scheduled_at": "2026-12-11T04:30:00Z", "started_at": "2026-12-11T04:30:02Z",
    "completed_at": null, "paused_reason": null, "paused_at": null, "waiting_reason": null,
    "retry_count": 0,
    "totals": { "queued": 120, "sent": 1120, "delivered": 1090, "read": 402, "failed": 18, "cancelled": 0, "frequency_capped": 0, "replied": 37 },
    "audience": { "type": "tag", "tag": "lead" },
    "include_non_opt_in": true,
    "audience_preview": { "total": 1258, "suppressed_excluded": 4, "frequency_capped": 12, "ignored_excluded": 9, "non_opt_in": 940 },
    "webhook_events_received": true
  }
}
```

`audience` is the stored rule snapshot. For `phones` it contains the saved E.164 list; for `filter` it contains `opt_in` and `tags`. `include_non_opt_in` records whether the operator acknowledged sending to contacts without opt-in. `audience_id` is the campaign's owning audience and is also returned on W13 list rows. W12, W14 and W15 return this detail shape; W13 list rows do not include the rule snapshot. Detail reads are account-scoped, so a campaign from any audience can be opened by id; actions that start or resume sends require its owning audience to be active.

`waiting_reason` is `quality_guard` or `usage_guard` only while a due `scheduled` campaign is waiting; otherwise it is `null` (`W-D50`).

`webhook_events_received` is `true` when this campaign has at least one recipient with a webhook-derived outcome: `delivered` or `read`, `failed` with a `wamid` set (late failure from Meta, not a send-time failure), or `replied = true` (`W-D91`). It is derived from `wa_campaign_recipients`, not from `wa_webhook_events`, so unrelated or purged webhook events do not affect it. When it is `false`, no Delivered, Read, late failure or reply has been recorded for this campaign, so a `completed` campaign with only `sent` counts is not evidence of delivery (`W-D77`). The field is on W14 only; list rows do not include it.

`retry_count` is `0` or `1`. W15 `retry_failed` sets it to `1`; a second retry of the same campaign is refused with `409 CAMPAIGN_RETRY_EXHAUSTED`.

**Errors:** `404 CAMPAIGN_NOT_FOUND`.

### W15 `POST /v1/admin/whatsapp/campaigns/{id}/action`

Body: `{ "action": "start" | "reschedule" | "unschedule" | "pause" | "resume" | "cancel" | "retry_failed", "scheduled_at": "ISO" }`. `scheduled_at` is required with `start` (to schedule) and with `reschedule`; `unschedule` clears it.

Allowed operator moves: `draft → scheduled` (`start`), `scheduled → scheduled` (`reschedule`), `scheduled → draft` (`unschedule`), `running → paused` (`pause`), `paused → running` (`resume`), `scheduled|running|paused → cancelled` (`cancel`), and `running|paused|completed|failed → retry_failed`. Retrying from `running` or `paused` resets recipients without a status change; retrying from `completed` or `failed` also moves the campaign to `running`, clears `completed_at` and pause fields (`W-D96`). `W-J1` alone performs `scheduled → running` when the schedule is due and guards allow it; the operator cannot start a draft immediately or force completion.

`retry_failed` resets recipients whose status is `failed` or `frequency_capped` back to `queued`, once per campaign. It sets `attempts = 0`, `error_code = NULL`, `error_message = NULL`, `claimed_at = NULL`, `next_attempt_at = now()`, and clears `wamid` and `sent_at` while setting `status_at = now()`, so an old delivery status cannot mark the queued row (`W-D49`, `W-D85`). It refuses with `FREQUENCY_CAP_EXCEEDED` when a reset contact would break the configured marketing cap, and with `SEND_BLOCKED` while number health is not `GREEN`. From `completed` or `failed` it also refuses with `DAILY_LIMIT_REACHED` at or above 75% of the daily cap. Every campaign action locks the campaign row (`FOR UPDATE`) before reading its status, and `retry_failed` only resets rows that are still `failed` or `frequency_capped` in that campaign, so a concurrent cancel or retry runs one after the other and cannot leave `queued` rows inside a `cancelled` campaign (`W-D87`).

`cancel` marks every `queued` recipient `cancelled`, but a send already in progress is kept: if Graph was already called, the recipient is recorded as `sent` with its `wamid` and the campaign remains `cancelled` (`W-D82`).

`start`, `resume` and `retry_failed` require the campaign's `audience_id` to be active; otherwise the action returns `409 AUDIENCE_INACTIVE`. `pause`, `cancel`, `reschedule` and `unschedule` remain allowed for an inactive audience so an operator can tidy history. `start`, `resume` and `retry_failed` from `completed`/`failed` are refused with `DAILY_LIMIT_REACHED` when `sends_today` is at least 75% of the daily cap. `pause` sets `paused_at`; `resume` clears `paused_reason` and `paused_at`. A `usage_guard` pause also resumes automatically after 00:00 IST (`W-D50`).

**Success 200:** W14 campaign detail. **Errors:** `404 CAMPAIGN_NOT_FOUND`; `404 AUDIENCE_NOT_FOUND`; `409 AUDIENCE_INACTIVE`; `409 CAMPAIGN_INVALID_TRANSITION`; `409 CAMPAIGN_RETRY_EXHAUSTED` (a second retry of the same failed set); `400 VALIDATION_ERROR` when `scheduled_at` is missing or in the past; `409 SEND_BLOCKED`; `409 DAILY_LIMIT_REACHED`; `409 FREQUENCY_CAP_EXCEEDED`.

### W16 `GET /v1/admin/whatsapp/campaigns/{id}/recipients`

Query: `status`, `replied` (`true` or `false`), `page`, `limit`, `format` (`json` by default, or `csv`). `status` and `replied` combine. CSV is `text/csv` sent as a download, with columns `phone_e164, full_name, status, replied, error_code, error_message, sent_at, status_at`.

## W7. Inbox, dashboard and health (W17–W25)

### W17 `GET /v1/admin/whatsapp/conversations`

Query: `filter` (`all|open|unread|window_open|window_closed`), `inbox_scope` (`audience|all|unassigned`, default `audience`), `q`, `page`, `limit`. `audience` shows threads for contacts owned by the selected audience; `all` shows every thread in the account; `unassigned` shows threads for contacts with `audience_id = null` (unknown inbound numbers awaiting assignment). `unread_total` and `open_window_total` are computed over the same selected scope and filters.

**Success 200:** list envelope of W2.4, plus `unread_total` (the sum of unread messages across threads, not a thread count) and `open_window_total` at the top level of `data`.

### W18 `GET /v1/admin/whatsapp/conversations/{id}`

Query: `before` (ISO cursor for paging older messages).

```json
{
  "success": true,
  "data": {
    "conversation": { },
    "window": { "is_open": true, "expires_at": "2026-12-11T09:05:00Z" },
    "messages": [{ "message_id": "uuid", "direction": "inbound", "kind": "text", "body": "Hi", "media": null, "buttons": [], "wamid": "wamid...", "status": null, "error_code": null, "error_message": null, "sent_by": null, "sent_at": "2026-12-10T09:00:00Z", "created_at": "2026-12-10T09:00:01Z" }],
    "notes": [{ "note_id": "uuid", "body": "Follow up Monday", "author": "admin", "created_at": "2026-12-10T09:01:00Z" }],
    "has_more": false
  }
}
```

`messages[].kind`: `text`, `image`, `document`, `audio`, `video`, `sticker`, `location`, `button_reply`, `list_reply`, `template`, `unsupported`. `messages[].buttons` carries the resolved button snapshot stored on the message at send time (`QUICK_REPLY`, `URL`, `PHONE_NUMBER`, `COPY_CODE`); dynamic URL `{{1}}` placeholders are replaced with the recipient's button value in that snapshot. Legacy template rows without a stored snapshot fall back to the linked template's buttons, and the array is `[]` for non-template messages. `messages[].status` is `sent`, `delivered`, `read`, `failed` or `null` (inbound). When an outbound send fails, `error_code` and `error_message` carry Meta's reason; both are `null` otherwise. `media`: `{ media_id, mime_type, file_name, local_url, download_status }` or `null`. `local_url` is a short-lived signed URL for stored inbound media and `null` otherwise; there is no separate presign route. `messages` and `notes` are separate lists, each ordered by `sent_at` descending. The inbox shows notes in a separate panel, not between messages (`W-D40`). `before` is the `sent_at` of the oldest row already shown.

A `location` message stores `latitude,longitude` text in `body` (`W-D46`); the inbox turns it into a map link.

**Errors:** `404 CONVERSATION_NOT_FOUND`.

### W19 `POST /v1/admin/whatsapp/conversations/{id}/messages`

Body (free-form, window must be open): `{ "kind": "text", "body": "string" }` (1–4,096 chars, `W-D64`).

Body (template, any time): `{ "kind": "template", "template_id": "uuid", "variables": ["Asha", "Noida"], "button_variables": [{ "button_index": 0, "value": "A123" }] }`. `button_variables` may be omitted when the template has no dynamic URL buttons.

Outbound `image` and `document` are deferred for the first release (`W-D32`). A request with those kinds returns `400 VALIDATION_ERROR`. A template with an image/video header returns `400 MEDIA_TEMPLATE_UNSUPPORTED` (`W-D61`). `variables` must contain exactly `variable_count` values; the UI renders one required input per variable (`W-D55`). `button_variables` uses the same shape and validation as W12 (`W-D71`): `button_index` is the zero-based position in the saved `wa_templates.buttons` array, every `URL` button whose URL ends in `{{1}}` needs exactly one fixed, trimmed, non-empty value with no whitespace, and static URLs or non-URL buttons must not appear. The inbox picker includes dynamic URL templates and renders one required value input and resolved-link preview per dynamic URL button. Malformed entries, duplicate indices, whitespace inside a value or an empty value return `400 VALIDATION_ERROR`; missing, extra, out-of-range or static-target mappings return `409 TEMPLATE_VARIABLES_MISMATCH`. A template with a `COPY_CODE` button is allowed and sends the code saved on that button as the coupon code (`W-D76`).

**Success 201:** `{ message_id, wamid, status: "sent", window_expires_at }`.
**Errors:** `404 CONVERSATION_NOT_FOUND`; `404 AUDIENCE_NOT_FOUND`; `409 AUDIENCE_INACTIVE` when the contact's audience is inactive; `409 WINDOW_CLOSED` (free-form outside the window — use a template); `409 CONTACT_SUPPRESSED`; `400 MEDIA_TEMPLATE_UNSUPPORTED`; `409 TEMPLATE_NOT_APPROVED` (the template is not approved, is not assigned to the contact's audience, or the contact is unassigned); `400 VALIDATION_ERROR` for malformed shapes, duplicate button indices or invalid button values; `409 TEMPLATE_VARIABLES_MISMATCH` when the body variable count or URL-button mappings do not match the template; `409 SEND_BLOCKED` when number health is not `GREEN`; `409 FREQUENCY_CAP_EXCEEDED` when a marketing template would break the configured marketing cap; `503 WHATSAPP_NOT_CONFIGURED` when no sender is configured; `502 META_SEND_FAILED` with Meta's code.

**Notes:** sending a template outside the window does not reopen it. A template must be assigned to the same audience as the contact; unassigned contacts cannot send templates until an operator assigns them an audience. Free-form replies still follow the window, suppression and number-health rules; template sends are refused with `AUDIENCE_INACTIVE` while the contact's audience is inactive. The window reopens only when the contact sends an inbound message. A manual MARKETING template send updates `last_marketing_sent_at` and the unanswered count on first `delivered`/`read`, like a campaign send (`W-D44`, `W-D86`); a failed delivery does not count. Manual inbox replies remain allowed when the day's campaign cap is reached; number-health blocking still applies.

### W20 `POST /v1/admin/whatsapp/conversations/{id}/notes`

Body `{ "body": "string" }` (1–1000 chars, `W-D64`). **Success 201:** `{ note_id, created_at }`. Never sent to WhatsApp.

### W37 `DELETE /v1/admin/whatsapp/conversations/{id}/notes/{note_id}`

Permanently deletes one internal note from the conversation. Only rows created by W20 (`direction = note`) can be deleted. **Success 204.** **Errors:** `404 CONVERSATION_NOT_FOUND`; `404 NOTE_NOT_FOUND`.

### W21 `POST /v1/admin/whatsapp/conversations/{id}/read`

Clears `unread_count`. The inbox calls it when a thread opens; a new inbound message while the thread is open is also treated as read (`W-D54`). **Success 204.**

### W22 `POST /v1/admin/whatsapp/conversations/{id}/media/{message_id}/retry`

Runs the media download again (`JOBS.md` W-J3 logic, for one file). **Success 200:** `{ "download_status": "stored" | "failed" }`; already-stored media returns `stored` without downloading again. **Errors:** `404 MESSAGE_NOT_FOUND`; `409 MEDIA_EXPIRED` when Meta returns 404 for the media id (Meta media URLs expire); `422 MEDIA_TOO_LARGE` when the file exceeds 16 MB; `503 WHATSAPP_NOT_CONFIGURED` when no access token is configured.

### W23 `GET /v1/admin/whatsapp/summary`

`{ "unread_total": 3, "window_open_total": 5, "running_campaigns": 1, "contacts_total": 4218, "templates_approved": 4, "templates_pending": 2, "quality_rating": "GREEN", "messaging_limit_tier": "TIER_1K", "sends_today": 412, "daily_cap": 1000, "usage_percent": 41, "is_send_blocked": false, "stale": false, "health_stale": false, "audience_breakdown": [{ "audience_id": "uuid", "name": "General", "is_active": true, "contacts_total": 3200, "running_campaigns": 1, "unread_total": 3 }] }`. The top-level totals stay account-wide regardless of the selected audience. `audience_breakdown` lists every audience for the account (default first, then creation order) with active contact count, running campaign count and unread message count scoped to its contacts; inactive audiences are included with `is_active: false`. `unread_total` is unread messages, not threads (`W-D40`). `stale` is true when a running campaign has made no progress for 10 minutes; `health_stale` is true when the latest health check is older than 15 minutes (`W-D63`). Drives the nav badges, the health strip and the audience breakdown on `SCR-W-08`.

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

**Success 200:** `{ audience_preview: { total, suppressed_excluded, frequency_capped, ignored_excluded, non_opt_in } }`. Counts are scoped to the selected audience and only contacts in the selected audience's template. `total` is all matched contacts; `non_opt_in` is matched, non-suppressed contacts without opt-in after frequency and ignored exclusions (`W-D94`).
**Errors:** the validation and audience errors of W12 (`AUDIENCE_INACTIVE`, `AUDIENCE_NOT_FOUND`), including `MEDIA_TEMPLATE_UNSUPPORTED` and `TEMPLATE_NOT_APPROVED` when the template is not in the selected audience or a newer version is `pending`, except that `SEND_BLOCKED` and `NON_OPT_IN_NOT_ACKNOWLEDGED` are not raised; the preview only reports counts.

### W28 `POST /v1/admin/whatsapp/conversations/{id}/state`

Body `{ "is_open": true|false }`. Closes or reopens the thread. Close is manual and does not clear messages or change the customer-service window. A new inbound message on a closed thread reopens it automatically and marks it unread (`W-D54`).

**Success 200:** the W2.4 conversation projection.
**Errors:** `404 CONVERSATION_NOT_FOUND`; `400 VALIDATION_ERROR`.

### W29 `GET /v1/admin/whatsapp/settings`

Returns settings (`W-D39`). Credentials are never returned in full: `whatsapp_access_token`, `whatsapp_app_secret` and `whatsapp_verify_token` appear as `{ "configured": true, "masked": "…abcd" }`; the ID fields appear as plain values. Each value also reports its source: `settings`, `env` or `default`.

### W30 `PUT /v1/admin/whatsapp/settings`

Body: any subset of `promotional_words`, `short_link_domains`, `optout_words`, `optin_words`, `optout_template_id`, `optin_template_id`, `send_rate_per_second`, `send_burst`, `drip_interval_ms`, `window_hours`, `same_number_min_gap_seconds`, `marketing_cap_hours`, `warmup_day1_cap`, `warmup_day2_cap`, `warmup_mid_cap`, `warmup_started_at`, `whatsapp_phone_number_id`, `whatsapp_waba_id`, `whatsapp_access_token`, `whatsapp_app_secret`, `whatsapp_verify_token`, `meta_graph_version`. An explicit `null` clears a value and falls back to env then the default. An empty credential string is treated as `null`.

**Success 200:** W29 shape.
**Errors:** `400 VALIDATION_ERROR` (out-of-range limits; `drip_interval_ms` outside 1000–30000; `window_hours` or `marketing_cap_hours` outside 1–168; an empty opt-out/opt-in list; a non-approved acknowledgement template; a template that is not UTILITY; an acknowledgement template whose name and language have a newer version `pending` Meta review).

### W31 `GET /v1/admin/whatsapp/tags`

Returns every reusable tag from `wa_tags` plus every tag used on an active contact, with usage counts and optional presentation metadata for the import tag picker and the contacts tag manager. Archived contacts do not contribute to `contact_count`; their usage is reported separately as `archived_count`. A reusable tag with no active contacts, including a tag retained after archiving all its contacts, has `contact_count: 0`. `color` is one of `neutral`, `primary`, `success`, `warning`, `danger`, `info` or `accent`; both `color` and `description` are `null` when unset. Sort by `contact_count` descending, then `tag` ascending.

**Success 200:** `{ "tags": [{ "tag": "vip", "contact_count": 42, "archived_count": 3, "color": "warning", "description": "High-value customers" }, { "tag": "priority", "contact_count": 0, "archived_count": 0, "color": null, "description": null }] }`.

### W32 `POST /v1/admin/whatsapp/tags/action`

Renames, updates metadata or deletes one tag across every contact and in the reusable-tag registry. Tags are trimmed and lower-cased before the match. Import history (`wa_imports.tags`) is not changed.

Body (rename): `{ "action": "rename", "tag": "vip", "new_tag": "priority" }`.
Body (update): `{ "action": "update", "tag": "vip", "color": "warning", "description": "High-value customers" }`. Both `color` and `description` are optional; omit a field to leave it unchanged, or send `null` to clear it. `color` must be one of `neutral`, `primary`, `success`, `warning`, `danger`, `info` or `accent`; `description` is trimmed and limited to 120 characters.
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

### W39 `POST /v1/admin/whatsapp/templates/{id}/disable`

Marks a template `disabled` locally. It does **not** call Meta; the template stays in the WABA and can be removed there separately. Allowed for `pending`, `approved` and `rejected`, so a `pending` template that Meta never lists can still be cleaned up (`W-D73`); disabling an already `disabled` template is idempotent. The row becomes history only: it cannot be edited, submitted, synced, re-enabled or used in a new campaign.

**Success 200:** the template with `status: "disabled"`.
**Errors:** `404 TEMPLATE_NOT_FOUND`; `409 TEMPLATE_NOT_DISABLEABLE` when the template is a `draft`; `409 TEMPLATE_IN_USE` when a `draft`, `scheduled`, `running` or `paused` campaign uses it, or it is set as the opt-out/opt-in acknowledgement template in Settings.

### W40 `POST /v1/admin/whatsapp/contacts`

Adds one contact from the Contacts screen into the selected audience. The phone must be E.164 (`whatsappPhoneSchema`); the sheet composes `+91` from a 10-digit national number, ignoring spaces and a leading 0. The number must not already exist in the account, including archived contacts and contacts in other audiences; add/import require the selected audience to be active. New tags are registered in `wa_tags`; `opt_in_source` is set to `manual` when `opt_in` is true and `null` otherwise. The new contact gets `audience_id = selected audience`.

Body: `{ "phone_e164": "+919812345678", "full_name": "Asha Sharma", "email": "asha@example.com", "tags": ["lead"], "opt_in": true }`. `full_name` is required and limited to 100 characters; `email` is optional; `tags` is optional and limited to 40 values; `attributes` is optional. `opt_in` defaults to `false`.

**Success 201:** W2.1 contact projection.

**Errors:** `409 AUDIENCE_INACTIVE` when the selected audience is inactive; `404 AUDIENCE_NOT_FOUND`; `400 VALIDATION_ERROR` when the body is invalid or the phone cannot be normalised; `409 CONTACT_EXISTS` when the number already belongs to a contact, with `details: { "contact_id": "uuid", "archived": false }` so the UI can open the existing contact. When `archived` is true, restore the contact with `W35` instead.

## W7c. Real-time inbox event stream (W41)

### W41 `GET /v1/admin/whatsapp/events`

An authenticated Server-Sent Events stream. The client sends `Authorization: Bearer <access token>` (and `Accept: text/event-stream`); the token is never placed in the query string. The route uses the existing admin auth guard, so an unauthenticated request is `401` and a non-admin is `403`.

**Response 200:** `Content-Type: text/event-stream; charset=utf-8`, `Cache-Control: no-cache, no-transform`, `Connection: keep-alive` and `X-Accel-Buffering: no`. The server immediately writes `retry: 5000` and a `: connected` comment, sends `: heartbeat` comments every 15 seconds while the connection is open, and writes one `data:` JSON frame for each inbox-changing commit:

```json
{
  "type": "inbox.updated",
  "account_id": "uuid",
  "conversation_id": "uuid",
  "scope": "inbox",
  "occurred_at": "2026-12-20T09:01:02.345Z"
}
```

- `type` is always `inbox.updated`.
- `account_id` identifies the account whose data changed. The stream is scoped by the optional `account_id` query parameter (default account when omitted), and only events for that account are delivered.
- `conversation_id` identifies the affected conversation.
- `scope` is `inbox` when list totals, the nav summary and the matching thread may have changed (new inbound/outbound message, read state, open/closed state, queue/campaign send), or `thread` when only that conversation's messages/notes changed (notes, media retry/status updates, delivery status).
- `occurred_at` is the server commit/time of publication in ISO 8601 UTC.

**Delivery rules:** events are invalidation hints, not data payloads and not a durable log. They are published after the owning transaction commits and never for rolled-back work. Clients refetch through W17/W18/W23; `scope: inbox` invalidates the conversation list, summary and matching thread, while `scope: thread` invalidates only that thread. There is no replay and no `Last-Event-ID`; after any reconnect the client invalidates the list, summary and thread queries to recover changes missed while disconnected. The web client keeps a single ref-counted stream for the admin WhatsApp area and falls back to visible-tab polling while disconnected or reconnecting.

**Single-instance scope:** the event hub is in-process. A second API instance requires moving publication/subscription to Redis Pub/Sub or PostgreSQL `LISTEN/NOTIFY` (`W-D97`, `TECHNOLOGY.md` 7b).

## W7d. Brand accounts (W42–W44)

Account management is not itself account-scoped: these routes always operate on the full account list. `account_id` is the public identifier (the database primary key). The webhook path is returned ready to paste into Meta and includes the account's `webhook_key`; the key cannot be changed or chosen by the client.

```json
{
  "account_id": "uuid",
  "name": "RBMTutorHire",
  "timezone": "Asia/Kolkata",
  "is_default": true,
  "is_active": true,
  "webhook_path": "/whatsapp/webhook/<64 hex chars>",
  "created_at": "2026-12-20T09:00:00.000Z",
  "updated_at": "2026-12-20T09:00:00.000Z"
}
```

### W42 `GET /v1/admin/whatsapp/accounts`

Lists all accounts, default first and then by name. Includes inactive accounts.

**Success 200:** `{ "accounts": [account] }`.

### W43 `POST /v1/admin/whatsapp/accounts`

Creates an active, non-default account with a generated webhook key and its own settings row.

Body: `{ "name": "Brand Two", "timezone": "Asia/Kolkata" }`. `name` is trimmed, 1–80 characters, unique case-insensitively; `timezone` is an optional valid IANA timezone and defaults to `Asia/Kolkata`.

**Success 201:** the account.
**Errors:** `400 VALIDATION_ERROR`; `409 ACCOUNT_NAME_EXISTS`.

### W44 `PATCH /v1/admin/whatsapp/accounts/{id}`

Partially updates `name`, `timezone`, `is_default` or `is_active`. At least one field is required; omitted fields are unchanged.

- Setting `is_default: true` atomically clears the previous default. The account must be active.
- The current default cannot be deactivated or made non-default (`409 ACCOUNT_DEFAULT_REQUIRED`); promote another active account first.
- Deactivating an account pauses its `running` campaigns with `paused_reason = operator`. Reactivating does not auto-resume them.
- Accounts are never hard-deleted.

**Success 200:** the updated account.
**Errors:** `400 VALIDATION_ERROR`; `404 ACCOUNT_NOT_FOUND`; `409 ACCOUNT_NAME_EXISTS`; `409 ACCOUNT_DEFAULT_REQUIRED`; `409 ACCOUNT_INACTIVE` when promoting an inactive account.

## W7e. Audiences and template assignment (W45-W48)

Audiences are separated inside one account (`W-D100`). Each account starts with a renameable `General` audience marked `is_default = true`; new accounts get one when created, and the migration backfilled every existing account's data into its default audience. At least one active audience must remain per account. Audiences are never hard-deleted: deactivation keeps contacts, templates, campaigns, imports, conversations and history, pauses that audience's running campaigns with `paused_reason = 'operator'`, blocks new sends and makes the audience unavailable for manual contact add/import and template/campaign creation until reactivated. Reactivation does not auto-resume paused campaigns.

```json
{
  "audience_id": "uuid",
  "name": "General",
  "is_default": true,
  "is_active": true,
  "contacts_total": 3200,
  "created_at": "2026-12-21T09:00:00.000Z",
  "updated_at": "2026-12-21T09:00:00.000Z"
}
```

`contacts_total` counts active (non-archived) contacts in the audience. These routes are account-scoped (`account_id`), not audience-scoped; they operate on every audience in the selected account.

### W45 `GET /v1/admin/whatsapp/audiences`

Lists all audiences in the selected account, default first and then creation order, including inactive audiences. **Success 200:** `{ "audiences": [audience] }`.

### W46 `POST /v1/admin/whatsapp/audiences`

Creates an active, non-default audience. Body: `{ "name": "NEET 2026" }`. `name` is trimmed, 1-80 characters and unique case-insensitively within the account. New audiences start with no contacts or templates.

**Success 201:** the audience projection. **Errors:** `400 VALIDATION_ERROR`; `409 AUDIENCE_NAME_EXISTS`.

### W47 `PUT /v1/admin/whatsapp/audiences/{id}`

Partially updates `name` and/or `is_active`; at least one field is required. Renaming keeps the same `is_default` flag, so the default audience stays identifiable even after `General` is renamed. Setting `is_active: false` is refused with `409 AUDIENCE_LAST_ACTIVE` when it is the only active audience; otherwise, in the same transaction, it pauses that audience's `running` campaigns with `paused_reason = 'operator'` and `paused_at = now()`. Inactive audiences block manual contact add/import and move, template creation/new version and assignment, campaign creation/preview and campaign `start`/`resume`/`retry_failed`; scheduled campaigns in the audience are skipped by W-J1 until reactivated. Existing templates remain listed under the audience but cannot be used for new campaigns or sends. Reactivating does not resume paused campaigns.

**Success 200:** the audience projection. **Errors:** `400 VALIDATION_ERROR`; `404 AUDIENCE_NOT_FOUND`; `409 AUDIENCE_NAME_EXISTS`; `409 AUDIENCE_LAST_ACTIVE`.

### W48 `POST /v1/admin/whatsapp/templates/{id}/audience`

Assigns a template to an active audience in the same account. Body: `{ "audience_id": "uuid" }`. The template keeps its name, language, status, versions and Meta identity; only local ownership metadata changes. Any template status can be assigned, including `draft`, `pending`, `approved`, `rejected` or `disabled`, and reassignment does not contact Meta. A template with `audience_id = null` is shown under **Unassigned templates** (`W08?unassigned=true`) until assigned; the template must be assigned to an audience before a campaign or inbox send can use it.

**Success 200:** the updated W2.2 template projection. **Errors:** `404 TEMPLATE_NOT_FOUND`; `404 AUDIENCE_NOT_FOUND`; `409 AUDIENCE_INACTIVE`.

## W8. Webhook (public)

### WH-GET `/whatsapp/webhook/{webhook_key}`

Query `hub.mode`, `hub.verify_token`, `hub.challenge`. The key selects the account and its verify token; the legacy path `/whatsapp/webhook` (no key) resolves the default account.

**Success 200:** the raw `hub.challenge` as `text/plain`, with no envelope, and only when `hub.mode=subscribe` and the token equals the configured verify token (settings first, then env).
**Errors:** `403 FORBIDDEN` otherwise; `404 ACCOUNT_NOT_FOUND` for an unknown key; `409 ACCOUNT_INACTIVE` for an inactive account; `503 WHATSAPP_NOT_CONFIGURED` when no verify token exists.

### WH-POST `/whatsapp/webhook/{webhook_key}`

The key selects the account, its app secret and its data; the legacy path `/whatsapp/webhook` resolves the default account. The key is not a secret sufficient by itself for trust: the signature is still verified. An inactive account answers `409 ACCOUNT_INACTIVE` and changes nothing.

**Authentication:** `X-Hub-Signature-256` = `sha256=<hex HMAC of the raw body with the configured app secret>` (that account's settings first, then env). Compare in constant time. A bad or missing signature → `403 FORBIDDEN` and no state change.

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

1. Find the campaign recipient row by `statuses[].id` (`wamid`); a queue acknowledgement with that `wamid` updates only its `wa_messages` row. An id that matches neither is unknown. Unknown → answer `502` so Meta redelivers; the send may not have committed yet (`JOBS.md` W-J1). The unknown status is still stored in `wa_webhook_events` as `unmatched:status:<wamid>:<status>:<timestamp>`, one row per event regardless of redeliveries, so the callback is deduped and retained for diagnosis (`W-D83`); it does not set `webhook_events_received` because no campaign recipient matched.
2. Apply only forward moves from `MESSAGES.md` §2. `delivered` after `read` is ignored; `failed` after `read` is ignored.
3. Update `recipient.status` and `status_at`, and on failure `error_code` and `error_message`. Update the matching `wa_messages` row by `wamid` with the same status (`W-D42`). When a failure leaves the campaign with at least one recipient and no recipient whose status is not `failed`, move a `running`, `paused` or `completed` campaign to `failed` (`W-D95`); `cancelled` campaigns are unchanged. `status_at`, the message `updated_at` and marketing/contact timestamps use the Meta status `timestamp` (falling back to receipt time and clamping future values to receipt time, `W-D93`); `wa_webhook_events.received_at` stays at receipt time. A non-retryable failure also suppresses the contact when the code is `131026` (`W-D22`), with reason `undeliverable`.
4. Mark `replied = TRUE` on exactly one recipient: the campaign message referenced by `context.id` when present. Otherwise use the latest campaign message sent to that contact in the 24 hours before the inbound message. If neither matches, no campaign is credited (`W-D56`).

**Success 200:** `{ "received": true }` for every authenticated, well-formed callback.

**Errors:** `400 VALIDATION_ERROR` (malformed JSON); `403 FORBIDDEN` (bad signature); `404 ACCOUNT_NOT_FOUND` (unknown key); `409 ACCOUNT_INACTIVE` (inactive account). There is no other status for an authenticated, well-formed callback on an active account except `502` for a status whose `wamid` is not yet known, which asks Meta to redeliver once the send has committed.

**Notes:** the webhook makes no Graph calls and downloads no media; it only writes. It is mounted with a raw body parser before the global `express.json` (see `TECHNOLOGY.md` §2.1).

## W9. Error codes (module)

| Code | HTTP | Meaning |
| --- | --- | --- |
| `CONTACT_NOT_FOUND` | 404 | No active contact with that id in the selected account, or no archived contact for restore |
| `ACCOUNT_NOT_FOUND` | 404 | No account with that id or webhook key, or no account is configured |
| `ACCOUNT_NAME_EXISTS` | 409 | Another account already uses that name (case-insensitive) |
| `ACCOUNT_DEFAULT_REQUIRED` | 409 | The current default cannot be made non-default or inactive until another active account is default |
| `ACCOUNT_INACTIVE` | 409 | The account is inactive, or an inactive account is being made default; reads stay allowed, writes and webhook work are blocked |
| `AUDIENCE_NOT_FOUND` | 404 | No audience with that id in the selected account, or the audience does not belong to the account |
| `AUDIENCE_NAME_EXISTS` | 409 | Another audience in the account already uses that name (case-insensitive) |
| `AUDIENCE_INACTIVE` | 409 | The audience is inactive; reads and history stay allowed, but creating/moving contacts, imports, new templates/versions, campaign creation/preview/start/resume/retry and template sends are blocked |
| `AUDIENCE_LAST_ACTIVE` | 409 | The audience is the only active audience in the account and cannot be deactivated |
| `CONTACT_EXISTS` | 409 | The phone number already belongs to a contact (`details.contact_id`, `details.archived`) |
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
| `TEMPLATE_NAME_TAKEN` | 409 | The same name + language already has a `pending` or `approved` row |
| `TEMPLATE_NOT_DRAFT` | 409 | Submit called on a template that is not a draft |
| `TEMPLATE_NOT_APPROVED` | 409 | A campaign or send uses a template Meta has not approved, or a campaign uses an older approved version while a newer version is `pending` |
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
| DAILY_LIMIT_REACHED | 409 | Start, resume or retry from `completed`/`failed` at or above 75% of the daily cap (`W-D50`, `W-D96`) |
| `TEMPLATE_IN_USE` | 409 | A campaign still uses the template being replaced or disabled, or it is an acknowledgement template. On submit, the message names up to 10 blocking active campaigns and tells the operator to finish or cancel them before submitting the new version; it returns no campaign ids (`W-D51`, `W-D80`). |
| `FREQUENCY_CAP_EXCEEDED` | 409 | A retry or manual send would break the configured marketing cap (`W-D19`, `W-D57`) |
| `META_SEND_FAILED` | 502 | Graph send returned an error |
| `META_TEMPLATE_SUBMIT_FAILED` | 502 | Graph template creation failed |
| `META_SYNC_FAILED` | 502 | Graph status read failed, or a non-pending template was not returned |
| `META_TEMPLATE_NOT_VISIBLE` | 502 | A pending template was not returned by Meta yet; retry after a minute (`W-D73`) |

All use the main envelope with one `code`, one `message` and `fields[]` on `400`.

Four values appear in `wa_campaign_recipients.error_code` that are not HTTP responses and never reach the client as an error body: `CAMPAIGN_CANCELLED` (written when a cancel fails queued rows), `WA_UNKNOWN_STATUS` (a status Meta sent that the module does not map), `WA_SEND_UNKNOWN` (a queued recipient whose worker claim was older than 10 minutes; the message may already have been accepted by Meta, so it is not resent automatically and can be retried once with `retry_failed`), and `CONTACT_ARCHIVED` (a snapshotted recipient whose contact was archived before the drip reached it; it is not sent, `W-D88`). They use the `WA_`/module prefix so they cannot be mistaken for a Meta code. A stale claim on the outbound queue is still retried (`W-D48`); campaign recipients are failed instead (`W-D84`).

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
| v1.24 | 2026-12-13 | Added W39 local template disable for approved/rejected templates with `TEMPLATE_NOT_DISABLEABLE` and `TEMPLATE_IN_USE` guards; 38 active operator routes. |
| v1.25 | 2026-12-13 | Added `META_TEMPLATE_NOT_VISIBLE` for a pending template Meta has not listed yet, exposed `last_synced_at` in W2.2, and allowed W39 to disable pending templates (`W-D73`). |
| v1.26 | 2026-12-16 | Added W40 single-contact creation with E.164 phone validation, tag auto-registration and `CONTACT_EXISTS` carrying `details.contact_id` / `details.archived`; 39 active operator routes. |
| v1.27 | 2026-12-16 | W12/W19 sends now include the saved `COPY_CODE` button value as the Meta `coupon_code` parameter, fixing `131008` for approved copy-code templates (`W-D76`). |
| v1.28 | 2026-12-16 | W14 exposes `webhook_events_received` so the campaign screen can mark delivery as unconfirmed when no webhook event has ever arrived (`W-D77`). |
| v1.29 | 2026-12-16 | W2.2 exposes `has_media_header`; W12/W14/W15 return the detail shape with `audience` and `include_non_opt_in`, while W13 list rows stay on the base projection; template body placeholders starting at `{{0}}` are rejected (`W-D78`, `W-D79`). |
| v1.30 | 2026-12-16 | Clarified that `TEMPLATE_IN_USE` names up to 10 blocking campaigns and returns no campaign ids, so screens link to Broadcasts rather than to individual campaigns (`W-D80`). |
| v1.31 | 2026-12-16 | Corrected W32 update semantics: omitting `color` or `description` leaves it unchanged, while an explicit `null` clears it. |
| v1.32 | 2026-12-16 | W15 `cancel` no longer drops an in-flight send: a message already accepted by Meta is recorded as `sent` while the campaign stays `cancelled` (`W-D82`). |
| v1.33 | 2026-12-16 | W8 stores unmatched status callbacks as `unmatched:status:...` events before answering `502`, so `webhook_events_received` stays truthful and redelivery still works (`W-D83`). |
| v1.34 | 2026-12-16 | W-J1 stale campaign claims now become `failed` with `WA_SEND_UNKNOWN` instead of being resent; a late success for that row is still recorded (`W-D84`). |
| v1.35 | 2026-12-16 | W15 `retry_failed` clears the recipient's old `wamid`/`sent_at` and resets `status_at`; W8 only applies statuses to recipients already sent (`W-D85`). |
| v1.36 | 2026-12-16 | Marketing frequency cap and unanswered count are recorded on first delivery/read, not when Meta accepts the send (`W-D86`). |
| v1.37 | 2026-12-16 | W15 campaign actions lock the campaign row and retry only resets rows still failed/capped, preventing queued rows inside a cancelled campaign (`W-D87`). |
| v1.38 | 2026-12-16 | A snapshotted campaign recipient whose contact was archived before sending fails with `CONTACT_ARCHIVED` instead of being sent (`W-D88`). |
| v1.39 | 2026-12-16 | A `paused` campaign with no `queued` recipients is completed on the next drip tick, clearing its pause fields (`W-D89`). |
| v1.40 | 2026-12-16 | W14 `webhook_events_received` is per campaign, derived from recipient delivery outcomes or replies instead of any stored webhook event (`W-D91`). |
| v1.41 | 2026-12-16 | W8 status updates use the Meta status timestamp for `status_at`, message update and marketing/contact times (`W-D93`). |
| v1.42 | 2026-12-16 | W12/W27 `non_opt_in` counts only contacts that pass suppression and marketing exclusions, so exclusions do not overlap (`W-D94`). |
| v1.43 | 2026-12-16 | W8 status failures mark the campaign `failed` when every recipient has failed (`W-D95`). |
| v1.44 | 2026-12-16 | W15 `retry_failed` also works on `completed` and `failed` campaigns, moving them to `running`, clearing `completed_at` and enforcing daily-cap/send-block guards (`W-D96`). |
| v1.45 | 2026-12-20 | W18 inbox messages include `buttons` from the linked template (`[]` for non-template or unlinked rows). |
| v1.46 | 2026-12-20 | W18 `messages[].buttons` now returns the resolved button snapshot stored at send time, falling back to the linked template only for legacy rows without stored buttons. |
| v1.47 | 2026-12-20 | W19 inbox template sends accept `button_variables` for dynamic URL buttons using the W12 shape and validation; the inbox picker includes those templates and snapshots the resolved links. |
| v1.48 | 2026-12-20 | Added W41 authenticated SSE inbox invalidation stream (`inbox.updated` events with `inbox`/`thread` scopes, post-commit publication, heartbeat and reconnect recovery); 40 active operator routes (`W-D97`). |
| v1.49 | 2026-12-20 | Clarified the template version path: only the latest source can create a version, superseded sources return `based_on_template_id` validation, footer placeholders are rejected, and W10 refuses `TEMPLATE_IN_USE` while the previous approved row is an acknowledgement template. |
| v1.50 | 2026-12-20 | Changed version transitions: a new version stays `pending` while the previous approved row stays usable; approval disables the old row; rejection restores a disabled prior row when none is approved. W10 names active campaigns in `TEMPLATE_IN_USE`; W12/W27 reject an older approved template while a newer version is pending; W30 rejects acknowledgement templates with a newer pending version. |
| v1.51 | 2026-12-20 | Added brand accounts (`W-D99`): W42–W44 account CRUD/default/deactivate with four account errors, optional `account_id` scope on all other operator routes, `account_id` on SSE events, and keyed per-account webhook paths (legacy path resolves the default). |
| v1.52 | 2026-12-21 | Added per-account audiences (`W-D100`): W45-W48 audience list/create/update and template assignment; 47 active operator routes; optional `audience_id` query scope; `audience_id` on contacts, templates and campaigns; selected-audience scoping for contacts, imports, templates, campaigns and inbox (`inbox_scope`); unassigned inbound contacts and templates; `audience_breakdown` on W23; audience inactive validation; and four audience error codes. |




