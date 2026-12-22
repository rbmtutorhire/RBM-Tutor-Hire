# WhatsApp Broadcast Module — Messages and Statuses

| Item | Details |
| --- | --- |
| Document | `docs/whatsapp/MESSAGES.md` v1.8 |
| Status | v1.8 (2026-12-20) |
| Inherits | Envelope and copy conventions from `docs/API.md` §2 |

**One line:** the variable contract, the status ranking, the inbound handling table and the text the operator sees.

## Doc set

Siblings in this module: `docs/whatsapp/README.md`, `docs/whatsapp/PRD.md`, `docs/whatsapp/SCREENS.md`, `docs/whatsapp/API.md`, `docs/whatsapp/SCHEMA.md`, `docs/whatsapp/TECHNOLOGY.md`, `docs/whatsapp/JOBS.md`, `docs/whatsapp/MESSAGES.md`, `docs/whatsapp/DECISIONS.md`, `docs/whatsapp/UI.md`.

## 0. How to read this document

This module sends two kinds of thing:

- **Meta templates the operator created** — the content lives in `wa_templates` and the operator owns it.
- **A few system-policy acknowledgements** — listed in §4.

It does not reuse marketplace notification templates (`notification_templates`), which stay owned by the main set's `MESSAGES.md` (`W-D6`).

## 1. Template variable contract

| Rule | Detail |
| --- | --- |
| Syntax | `{{1}}`, `{{2}}`, … with no spaces inside the braces |
| Numbering | Contiguous from 1 in the body. The header is plain text and contains no placeholders (`W-D35`); a URL button may append one variable at the end (`W-D70`) |
| Count | `variable_count` = highest contiguous body placeholder. Header variables do not exist; a URL button variable is not part of this count and must be mapped separately at send time (`W-D70`) |
| Mapping source | Body variables: `fixed` (literal string) or `field` (`full_name`, `city`, `email`, or an attribute key present on at least one contact in the audience). URL-button variables: a fixed value only; contact fields are not allowed (`W-D71`) |
| Empty value | A mapped body field that is null renders as an empty string; the send still goes ahead. A missing body mapping or URL-button mapping is a `409 TEMPLATE_VARIABLES_MISMATCH` at campaign creation |
| Length | Body 1–1024 characters; header text 1–60; footer 1–60; quick-reply button text 1–25; URL button text 1–25 |
| Button types | Quick reply and URL text 1-25; phone number 8-20 digits with an optional leading `+`; copy code 1-20. At most 10 buttons, 2 URLs, 1 phone and 1 copy code (`W-D70`). Quick replies and non-quick-reply buttons are each contiguous |
| Button URL variable | A dynamic URL ends with exactly one `{{1}}`; the campaign supplies one fixed, non-empty value with no whitespace per dynamic URL button, keyed by the zero-based `button_index` in the template's `buttons` array (`W-D71`). Every dynamic URL button needs an entry; a static URL must not have one. The sample is only used for review and is not sent. A whole-link URL uses a redirect endpoint such as `https://go.example.com/{{1}}` |
| Copy-code value | A `COPY_CODE` button needs a `coupon_code` on every send. This release sends the code saved on the template button (the builder's sample code), so it is fixed per approved template version (`W-D76`). The inbox template send uses the same value |
| Category | `MARKETING`, `UTILITY`, `AUTHENTICATION`, picked by the operator. Meta may recategorise, and the sync stores the new value |

## 2. Recipient status ranking

| Status | rank | May follow |
| --- | --- | --- |
| `queued` | 0 | — |
| `sent` | 1 | `queued` |
| `delivered` | 2 | `sent` |
| `read` | 3 | `delivered` |
| `failed` | 4 | any; written by the sender on a permanent error, or by `W-J1` after 5 retryable attempts |
| `cancelled` | 5 | any; written when a campaign is cancelled |
| `frequency_capped` | 6 | any; written when the send-time check drops a marketing row |

`replied` is a boolean flag. It is set on the single recipient whose campaign message is referenced by WhatsApp `context.id` when present. Without a context id, it is set on the latest campaign message sent to that contact in the 24 hours before the inbound reply. If neither matches, no campaign is credited. It never changes `status` (`W-D56`).

An event with a lower rank does nothing. Three outcomes rank above `read`, so a `failed` or `cancelled` row can never be reopened by a late `delivered`. The one downward move is W15 `retry_failed`, which sets `failed` and `frequency_capped` rows back to `queued` once and clears the old `wamid`, `sent_at` and `status_at` (`W-D85`).

A status event updates both the campaign recipient row and the matching inbox message row by `wamid` (`W-D42`). Status times use the Meta status `timestamp`, falling back to receipt time and clamping future values to receipt time (`W-D93`). The inbox message row uses the same `sent`, `delivered`, `read`, `failed` values; it has no `queued` state because it is written when the send happens.

## 3. Inbound message kinds

| Meta type | Stored `kind` | Display |
| --- | --- | --- |
| `text` | `text` | Bubble with body |
| `image` | `image` | Thumbnail + caption |
| `document` | `document` | File row with name and size |
| `audio` | `audio` | Player |
| `video` | `video` | Player |
| `sticker` | `sticker` | Image |
| `location` | `location` | Coordinates + map link; stored as `latitude,longitude` text in `body` (`W-D46`) |
| `button` | `button_reply` | “Replied: {text}” |
| `interactive.list_reply` | `list_reply` | “Chose: {title}” |
| anything else | `unsupported` | “Unsupported message type” with the raw type |

Reactions and system events are ignored with `200`.

## 4. System-policy acknowledgements

Each of these is sent once per event, in the language of the template that last reached the contact (default `en`).

| Key | Trigger | Copy | Channel |
| --- | --- | --- | --- |
| `wa_optout_ack` | First inbound exact opt-out word, or a `Stop Promos` button/list reply | “You have been unsubscribed. You will not receive further messages from us. Reply START to re-subscribe.” | Template (UTILITY) |
| `wa_optin_ack` | Inbound exact `START` on a suppressed contact | “You are subscribed again. Thank you.” | Template (UTILITY) |

**Matching rule (`W-D59`).** A text reply is opt-out or opt-in only when the **whole message**, after trimming outer spaces and ignoring case, equals one of the configured words. Punctuation is not stripped: `STOP!` and `stop.` do **not** match; `Stop` and ` stop ` do. Defaults are `stop` and `unsubscribe` for opt-out and `start` for opt-in; the lists are editable on Settings. A quick-reply or list reply whose title or payload is `Stop Promos` also opts out, even though it is not a text exact match.

**Manual opt-in.** An operator can opt a contact in from `SCR-W-01`; if the contact previously sent STOP, the UI shows a confirmation warning first. Confirming clears `is_suppressed`, sets `opt_in = true` and `opt_in_source = 'manual'`. `W07` is retired; `W06` performs this update (`W-D59`).

The acknowledgement templates are chosen on `SCR-W-09` (`W29`/`W30`) and must be approved UTILITY templates. Until both are chosen and approved, the suppression still takes effect and the acknowledgement is logged as skipped (`reason: template_missing`). It is never retried blindly. Only the first STOP acknowledges; a repeated STOP stays silent (`W-D43`). Acknowledgements are queued in `wa_outbound_queue` and sent by `W-J7`.

## 5. Operator-facing copy

| Context | Copy |
| --- | --- |
| Inbox, window closed | “Customer-service window closed — only an approved template can be sent.” |
| Inbox, contact suppressed | “Contact opted out. Opt in on the contact to message them.” |
| Campaign builder, non-opt-in | “{n} contacts have not opted in. Tick the box to include them.” |
| Campaign builder, capped | “{m} contacts already received a marketing broadcast in the last {h} hours and {k} ignored the last 5. They are left out.” |
| Number blocked | “Number quality is {YELLOW/RED}. Running campaigns are paused and new sends are blocked. Resume once quality is back to GREEN.” |
| Campaign paused by health | “Paused - number health.” |
| Campaign paused by usage | “Paused - daily limit. It resumes after 00:00 IST; starting or resuming now is blocked.” |
| Campaign waiting, quality | “Waiting - number health. It will start when quality returns to GREEN.” |
| Campaign waiting, usage | “Waiting - daily limit. It will start after 00:00 IST.” |
| Template builder, short link | “Link shorteners get flagged by Meta. Use your own domain.” |
| Template builder, Utility with an offer | “Offers belong in Marketing templates. A Utility template with a promotion can be paused.” |
| Campaign detail, no failures | “No failed recipients.” |
| Import result, all valid | “All rows imported.” |
| Import result, partial | “{imported} imported, {skipped} skipped, {invalid} rejected.” |
| Template pending | “Submitted to Meta. Approval usually takes minutes to 24 hours.” |
| Template rejected | “Meta rejected this template: {reason}” |
| Meta send failed | Mapped by code: `131047` → “Outside the 24-hour window.”; `131026` → “Recipient is not on WhatsApp.”; `132000` / `132012` → “Template variables do not match.”; `131042` → “Payment issue on the WhatsApp account.”; `131016` → “WhatsApp service is unavailable. Retrying.”; `130429` / `131048` → “Too many messages. Sending will resume in a few seconds.”; `131056` → “Too many messages to this number. Sending will retry shortly.”; otherwise Meta's message as-is |

## 6. Error messages (user-facing)

Each module error code in `API.md` §W9 has exactly one message. The UI does not invent copy. Examples:

- `WINDOW_CLOSED` — “The customer-service window has closed. Send an approved template instead.”
- `TEMPLATE_NOT_APPROVED` — “This template is not approved by Meta yet.”
- `CONTACT_SUPPRESSED` — “This contact opted out.”
- `CONTACT_ARCHIVED` — “This contact is archived.”
- `NON_OPT_IN_NOT_ACKNOWLEDGED` — “Confirm you want to message contacts without opt-in.”
- `SEND_BLOCKED` — “Sending is blocked because number quality is not GREEN.”
- `FREQUENCY_CAP_EXCEEDED` — “This contact already received a marketing broadcast in the last {h} hours.”
- `MEDIA_TOO_LARGE` — “This file is larger than the 16 MB limit and was not saved.”
- `CAMPAIGN_INVALID_TRANSITION` — “That action is not available while the campaign is {status}.”
- `DAILY_LIMIT_REACHED` — “Today's sending limit is reached. Try again after 00:00 IST.”
- `TEMPLATE_IN_USE` — “This template is still used by the campaign "<name>". Please finish or cancel it before submitting the new version.” For several campaigns, names up to 10 as “these campaigns: <names>” and says “finish or cancel them”; the same sentence ends “before disabling it” for `W39`.
- `MEDIA_TEMPLATE_UNSUPPORTED` — “Templates with an image or video cannot be sent yet. Choose a text template.”

## 7. Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.0 | 2026-12-10 | Initial message contract. |
| v1.1 | 2026-12-10 | Added capped-audience and number-health copy; retryable error translations; `SEND_BLOCKED` and `FREQUENCY_CAP_EXCEEDED`. |
| v1.2 | 2026-12-10 | Usage-guard pause copy and template content warnings (`W-D24`, `W-D25`). |
| v1.3 | 2026-12-11 | Status ranks for `failed`, `cancelled` and `frequency_capped`; reply window defined; copy for `MEDIA_TOO_LARGE` and `CAMPAIGN_INVALID_TRANSITION`. |
| v1.4 | 2026-12-11 | Gap-closing pass: plain-text headers with no header variables, status updates on both recipient and inbox rows, location stored as coordinates, STOP/START first-reply and button-list rules, acknowledgement templates chosen in Settings and sent through the outbound queue. |
| v1.5 | 2026-12-11 | Exact-message STOP/START matching without punctuation stripping, default STOP/UNSUBSCRIBE and START lists, manual opt-in warning, exact-context reply attribution, waiting copy, partial-import copy, and new error copy for daily limit, template-in-use and media templates. |
| v1.6 | 2026-12-12 | Added W-D70 button types and limits, separated the URL button variable from `variable_count`, and documented campaign-time mapping plus the redirect pattern for whole-link URLs. |
| v1.7 | 2026-12-13 | Added W-D71: campaign URL-button values are fixed, keyed by zero-based `button_index`, and every dynamic URL button must be mapped. |
| v1.8 | 2026-12-20 | Updated `TEMPLATE_IN_USE` copy to name up to 10 blocking campaigns and tell the operator to finish or cancel them before submitting a new version or disabling the template (`W-D80`). |
