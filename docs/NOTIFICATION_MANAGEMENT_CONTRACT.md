# Notification Management Core — Contract Draft

Status: Approved by the owner on 2026-12-22 and integrated into `docs/API.md`, `docs/SCHEMA.md`, `docs/PERMISSIONS.md`, `docs/SCREENS.md`, `docs/MESSAGES.md`, `docs/JOBS.md`, `docs/TECHNOLOGY.md`, `docs/API_ERROR_SPECIFICATION.md` and `docs/DECISIONS.md` (A20). This file is a cross-document contract summary; the owning documents remain authoritative for their sections.

## 1. Scope

Notification management covers:

- Admin-only, role-level channel settings for `admin`, `teacher` and `school`.
- Admin failed-delivery visibility and manual retry for email deliveries.
- No automatic cross-channel fallback.

The first release controls the three existing delivery channels through role settings: `email`, `in_app` and `whatsapp`. Business delivery remains in-app and email, plus existing WhatsApp business sends; OTP and verification rules are unchanged.

Out of scope for this slice:

- Web push (next delivery channel after this core; not a settings value in this slice).
- SMS (deferred; not a settings value in this slice).
- WhatsApp delivery retry (WhatsApp settings are configurable, but WhatsApp log rows remain read-only in this slice).
- Per-user notification preferences, digests, campaigns and marketing consent.
- Template CRUD (10.2-10.4 remain separate).

## 2. Product and delivery rules

1. Settings are role-level, not per-user and not per-template: `admin`, `teacher`, `school`.
2. Configurable channels are `email`, `in_app` and `whatsapp`.
3. Security and verification keys ignore role channel settings:
   - `otp_verification`
   - `auth_verify_email`
   - `auth_reset_password`
   - `auth_admin_invite`
   - `school_contact_verify`
4. All other template keys obey the recipient role's setting for the channel being sent. Existing WhatsApp template approval, recipient verification and template `is_active` gates still apply.
5. A disabled channel is skipped at enqueue when possible. If a row was already enqueued before the setting changed, the worker cancels that row before any provider call with `status = cancelled` and `error_message = 'Channel disabled for role.'` No row is created and no alternate channel is enqueued.
6. A failed or cancelled channel is never automatically replaced by another channel. Each channel row is independent. Manual retry retries the same row and channel only.
7. Manual retry applies to email rows only in this slice and preserves the same `notification_logs.id`, `entity_ref` and idempotency key. It does not create a second row. WhatsApp and in-app rows are visible in the admin log but read-only.
8. WhatsApp template approval, recipient verification and template `is_active` gates remain as documented; channel settings do not bypass them.
9. `to_address` and `payload` are never returned by the admin notification list or retry projection.
10. Admin settings changes and retries log the acting admin in the application log; no schema audit actor is added.

## 3. Schema contract

### 3.1 New table: `notification_channel_settings`

Target table count changes from 38 to 39.

| Column | Type | Null | Default | Notes |
| --- | --- | --- | --- | --- |
| `id` | UUID | no | `gen_random_uuid()` | PK. |
| `role` | TEXT | no | — | CHECK `role IN ('admin','teacher','school')`. |
| `channel` | TEXT | no | — | CHECK `channel IN ('email','in_app','whatsapp')`. |
| `is_enabled` | BOOLEAN | no | `TRUE` | Effective setting. |
| `updated_at` | TIMESTAMP | no | `NOW()` | Set by the server on every update. |

Constraints and seeds:

- `UNIQUE (role, channel)`.
- Migration seeds all nine combinations: three roles x (`email`, `in_app`, `whatsapp`), all `is_enabled = true`.
- Future channels add values by migration; do not add `web_push` or `sms` to this CHECK in this slice.
- No `created_at`, `updated_by` or per-user columns.

### 3.2 Existing `notification_logs` worker lease

The core migration includes the already-approved S-08 hardening needed before retry/worker concurrency:

- Add `notification_logs.locked_until TIMESTAMPTZ NULL`.
- Add a claimable pending-row index using `(status, created_at)` with `status = 'pending'` and `locked_until IS NULL`.
- Add `notification_logs.provider_ref` index for webhook matching.
- Add `notification_logs(user_id, created_at DESC)` for own-history reads (S-10) and `notification_logs(created_at DESC)` for the admin list.
- Manual retry clears `locked_until` when requeueing.

No new status value is added. Allowed statuses remain `pending`, `sent`, `delivered`, `failed`, `cancelled`.

## 4. API contract additions

Endpoint count changes from 128 ids / 127 live to 132 ids / 131 live (endpoint 23 remains reserved).
Error-code count changes from 49 codes / 45 active to 50 codes / 46 active (4 inactive); `docs/API_ERROR_SPECIFICATION.md` is aligned to the same registry counts.

### 4.1 10.8 `GET /v1/admin/notification-settings` — role channel settings

**Role:** admin. **Endpoint:** 129.

**Success:** `200`:

```json
{
  "data": {
    "items": [
      {
        "role": "admin",
        "channels": [
          { "channel": "email", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "in_app", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "whatsapp", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" }
        ]
      },
      {
        "role": "teacher",
        "channels": [
          { "channel": "email", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "in_app", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "whatsapp", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" }
        ]
      },
      {
        "role": "school",
        "channels": [
          { "channel": "email", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "in_app", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" },
          { "channel": "whatsapp", "is_enabled": true, "updated_at": "2026-12-22T12:00:00.000Z" }
        ]
      }
    ]
  }
}
```

Items are always ordered `admin`, `teacher`, `school`; channels are ordered `email`, `in_app`, `whatsapp`.

**Errors:** `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN` for a non-admin.

**Notes:** no pagination. Security and verification keys listed in section 2.3 still send when their own template/provider gates allow, regardless of a disabled role channel.

### 4.2 10.9 `PUT /v1/admin/notification-settings/{role}` — update one role

**Role:** admin. **Endpoint:** 130.

Path `role` is one of `admin`, `teacher`, `school`.

Body:

```json
{
  "channels": [
    { "channel": "email", "is_enabled": true },
    { "channel": "in_app", "is_enabled": true },
    { "channel": "whatsapp", "is_enabled": true }
  ]
}
```

Validation:

- `channels` must contain exactly `email`, `in_app` and `whatsapp`, once each.
- `is_enabled` must be boolean.
- Unknown role, channel, duplicate channel, missing channel or extra channel: `400 VALIDATION_ERROR`.

**Action:** update all three rows for the role in one transaction; set `updated_at = now()` on each. The update is idempotent.

**Success:** `200` with one item in the shape of 10.8.

**Errors:** `400 VALIDATION_ERROR`; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN`.

**Notes:** disabling a role/channel does not alter existing `sent` or `delivered` rows. It affects future enqueue checks and pending rows cancelled by the worker, for each of `email`, `in_app` and `whatsapp`. Existing WhatsApp template approval/recipient-verification gates still apply when `whatsapp` is enabled. No automatic alternate channel is created. The five protected keys ignore these settings.

### 4.3 10.10 `GET /v1/admin/notifications` — admin delivery log

**Role:** admin. **Endpoint:** 131.

**Filters:**

- `status`: `pending`, `sent`, `delivered`, `failed` or `cancelled`.
- `channel`: `whatsapp`, `email` or `in_app`.
- `template_key`: exact string; unknown keys return an empty page.
- `role`: `admin`, `teacher` or `school`; matches the recipient `users.role`.
- `page` and `limit`: per API 2.3, default page 1, default limit 50, maximum 200.

Invalid enum values return `400 VALIDATION_ERROR`. Results are ordered `created_at DESC, id DESC`.

**Success:** `200` with the list envelope; each item is:

```json
{
  "id": "uuid",
  "user_id": "uuid|null",
  "role": "admin|teacher|school|null",
  "template_key": "string|null",
  "channel": "whatsapp|email|in_app",
  "status": "pending|sent|delivered|failed|cancelled",
  "attempts": 0,
  "error_message": "string|null",
  "created_at": "timestamp",
  "sent_at": "timestamp|null",
  "can_retry": false
}
```

**Errors:** `400 VALIDATION_ERROR`; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN`.

**Notes:** never includes `to_address`, `payload`, template body or provider request/response bodies. `error_message` is the stored truncated delivery error, rendered by the client as plain text. `can_retry` is true only when:

- the row is `email` and `status` is `failed` or `cancelled`;
- the template row exists, is active, and has a non-empty subject and body;
- the recipient role exists and either the key is protected or that role's `email` setting is enabled.

WhatsApp and in-app rows are read-only in this slice and return `can_retry = false`. A WhatsApp row remains subject to the template active/approval gates and the recipient role's `whatsapp` setting when sent; manual retry is not offered.

### 4.4 10.11 `POST /v1/admin/notifications/{id}/retry` — manual retry

**Role:** admin. **Endpoint:** 132.

**Action:** requeue the same `notification_logs` row for email delivery:

- `status = pending`
- `attempts = 0`
- `error_message = null`
- `provider_ref = null`
- `sent_at = null`
- `locked_until = null`

The row id, `entity_ref`, template key, channel, recipient and `created_at` do not change. No new row is inserted and no other channel is enqueued.

**Success:** `200` with the updated admin delivery-log projection; `status` is `pending`, `attempts` is `0`, `can_retry` is `false`.

**Errors:** `400 VALIDATION_ERROR` for an invalid id; `401 AUTH_INVALID` / `AUTH_EXPIRED`; `403 NO_LOCAL_ACCOUNT`; `403 FORBIDDEN`; `404 NOT_FOUND`; `409 NOTIFICATION_NOT_RETRYABLE` when the row is not retryable under 10.10's `can_retry` rules or a concurrent retry already requeued it.

**Notes:** retry always uses the same channel and template. It never triggers automatic cross-channel fallback. Two concurrent retries cannot both succeed because the requeue is conditional on the row still being retryable.

### 4.5 New error code

| Code | HTTP | Meaning |
| --- | --- | --- |
| `NOTIFICATION_NOT_RETRYABLE` | 409 | 10.11 row is not a retryable email failure, or the channel/template/role prerequisite is not met, or the row was already requeued concurrently. |

## 5. UI contract

Existing admin routes remain: `/admin/templates` for `SCR-A-17` and `/admin/notifications` for `SCR-A-22` own history. Add:

### 5.1 `SCR-A-24` — Notification channel settings

- Route: `/admin/notifications/settings`.
- API: 10.8-10.9.
- Admin only.
- Content: three role cards/rows (`Admin`, `Teacher`, `School / Academy`), each with an Email toggle, an In-app toggle and a WhatsApp toggle, current state and last updated time. Include a note that OTP, email verification, password reset, admin invite and school contact verification ignore these settings.
- Each role has its own `Save changes` button, enabled only when that role has unsaved changes; saving sends 10.9 for that role only. Disable the button and show a spinner while saving; prevent double submission. On success announce "Settings saved." and refresh the row. On failure keep the edited values, show an inline error with `role="alert"`, and preserve field focus.
- States: loading skeleton; load error with Retry; disabled/saving; success; validation/API error. Never show an empty form if the request fails.
- Responsive: desktop-first grid/table; at narrow widths each role becomes a stacked card, toggles remain 44x44 px targets, no horizontal scroll at 360 px and 200% zoom. Toggles have visible labels, keyboard focus and accessible on/off text.
- Copy must not imply web push or SMS are controlled here. WhatsApp settings control business WhatsApp sends only under the existing template approval/recipient-verification gates; protected OTP and verification keys ignore the switch.

### 5.2 `SCR-A-25` — Notification delivery failures

- Route: `/admin/notifications/deliveries`.
- API: 10.10-10.11.
- Admin only.
- Content: filter bar with Status (default `failed`; options failed, cancelled, pending, sent, delivered), Channel (default all), Role (default all), Template key (searchable select populated from 10.2; an explicit "All templates" option), and Refresh. Results table/cards show created time, template key, channel, role, status, attempts, truncated error text and a `Retry` button when `can_retry` is true.
- Retry is per-row, disabled while that row's request is pending, and never sends a bulk retry. On success announce "Notification queued for retry." and refetch; the row leaves the `failed` filter if it becomes `pending`. On `409 NOTIFICATION_NOT_RETRYABLE` show the error message inline, announce via `role="alert"` and refetch the row/list.
- Pagination uses the 10.10 envelope; filters reset to page 1 when changed. Empty state: "No failed notifications." with a clear-filter action when filters are active. Loading skeleton; initial/list error with Retry; per-row action error; no optimistic removal before success.
- Never display `to_address`, `payload`, provider request bodies or secrets in the UI.
- Responsive: table becomes stacked cards on mobile; primary action (`Retry`) stays visible; controls and buttons are at least 44 px; no horizontal overflow at 360, 390, 768, 1024 and 1440 px or 200% zoom.
- No delete, no bulk retry, no cross-channel retry action, no automatic polling other than normal query refetch/focus behavior.

### 5.3 Navigation

Under the admin Notifications area:

- Templates -> `/admin/templates`
- Channel settings -> `/admin/notifications/settings`
- Delivery failures -> `/admin/notifications/deliveries`
- My notifications -> `/admin/notifications`

Only show these links to admins; teacher and school APIs remain limited to their own 10.1 history.

## 6. Acceptance cases

| ID | Case | Expected |
| --- | --- | --- |
| AC-NM-01 | Migration runs on a fresh database | 39 tables; nine `notification_channel_settings` rows, all enabled: `email`, `in_app` and `whatsapp` for all three roles |
| AC-NM-02 | Admin reads settings | 200; ordered roles and channels; no pagination; non-admin 403 |
| AC-NM-03 | Admin updates one role | 200; only that role's rows change; `updated_at` changes; repeat PUT is idempotent |
| AC-NM-04 | Invalid role/channel/body | 400 `VALIDATION_ERROR`; no rows change |
| AC-NM-05 | Protected key with its role channel disabled | OTP (`whatsapp`), auth/email and school-contact-verification keys still send under their own template/provider gates regardless of email/in-app/whatsapp switches |
| AC-NM-06 | Business email with role email disabled at enqueue | No email row is created; no WhatsApp/in-app fallback row is created by this mechanism |
| AC-NM-07 | Pending row after its role/channel disabled | Worker cancels it before provider call with `Channel disabled for role.`; no fallback. Applies to email, in-app and WhatsApp pending rows |
| AC-NM-15 | Business WhatsApp send with role `whatsapp` disabled | No WhatsApp row is created when skipped at enqueue or it is cancelled before provider call; protected `otp_verification` still sends |
| AC-NM-08 | Admin delivery list | Admin only; paginated; filters work; sorted newest first; no `to_address`, `payload` or provider body fields |
| AC-NM-09 | Retry failed email | Same row id/entity ref; status pending; attempts 0; error/provider ref/sent_at/locked_until cleared; can_retry false |
| AC-NM-10 | Retry sent/delivered/pending or WhatsApp/in-app row | 409 `NOTIFICATION_NOT_RETRYABLE`; no change |
| AC-NM-11 | Retry with email setting disabled or inactive template | `can_retry=false`; 409 `NOTIFICATION_NOT_RETRYABLE` |
| AC-NM-12 | Concurrent retry | At most one succeeds; the other receives 409 `NOTIFICATION_NOT_RETRYABLE`; one pending row, no duplicate send |
| AC-NM-13 | Settings or delivery screen at 360, 390, 768, 1024 and 1440 px plus 200% zoom | No horizontal overflow; actions and labels usable; touch targets 44 px; focus and errors announced |
| AC-NM-14 | Slow/failed settings or list request | Button disabled and spinner shown; error with Retry; edits retained on settings failure; no double-submit |

## 7. Approved decisions

1. Settings are strictly role-level (three roles x `email`, `in_app`, `whatsapp`), not per-template or per-user. WhatsApp was included in the approved channel settings.
2. The five named security/verification keys are exempt from role channel settings.
3. Manual retry applies to failed/cancelled email rows only; WhatsApp and in-app rows are visible in the admin log but read-only even though their settings are configurable.
4. The core uses the new `notification_channel_settings` table and does not rely on any automatic cross-channel fallback. Existing prose promising automatic email fallback is replaced by the no-automatic-cross-channel-fallback rule in section 2.6.
5. Endpoint ids 129-132, error `NOTIFICATION_NOT_RETRYABLE` (409), routes `/admin/notifications/settings` and `/admin/notifications/deliveries`, table name `notification_channel_settings`, and separate settings and delivery-failure screens are approved.
6. Web push and SMS are not part of this management slice; adding either channel later requires a migration and corresponding document updates.
