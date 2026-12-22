# WhatsApp Broadcast Module — Product Requirements

| Item | Details |
| --- | --- |
| Product | RBMTutorHire — WhatsApp Broadcast (single-tenant, operator-only) |
| Document | `docs/whatsapp/PRD.md` v3.0 |
| Status | v2.9 (2026-12-21) — scope approved, implementation in progress |
| Owner | Platform operator |
| Inherits | `docs/whatsapp/README.md` §0.4 |

**One line:** admins manage one or more brand accounts; each account imports its own phone list, sends approved Meta templates in bulk and answers replies from its own inbox. There is no self-serve tenant onboarding and no automation.

## Doc set

Siblings in this module: `docs/whatsapp/README.md`, `docs/whatsapp/SCREENS.md`, `docs/whatsapp/API.md`, `docs/whatsapp/SCHEMA.md`, `docs/whatsapp/TECHNOLOGY.md`, `docs/whatsapp/JOBS.md`, `docs/whatsapp/MESSAGES.md`, `docs/whatsapp/DECISIONS.md`, `docs/whatsapp/UI.md`.

## 0. How to read this document

This document owns product intent for the WhatsApp module only. Routes live in `API.md`, tables in `SCHEMA.md`, screens in `SCREENS.md`. If this document promises behaviour that `API.md` cannot express, `API.md` wins and the gap is recorded in §8.

## 1. Brief

### 1.1 Problem

The team needs to reach people it already knows — leads, teachers, schools — over WhatsApp, in volume, from the company number. Doing it by hand means copying numbers into WhatsApp Web one at a time. Delivery state is lost, and replies are never in one place.

### 1.2 Solution

An admin surface for one or more brand accounts, in four blocks per account: contact import, template management, broadcast campaigns, and an inbox. It runs on the official WhatsApp Cloud API, with each independent brand using its own WABA and business number (`W-D99`).

### 1.3 Who uses it

| Persona | Who | Needs | Comfort |
| --- | --- | --- | --- |
| Admin / operator | An admin of one or more brand accounts | Manage accounts, import lists, pick templates, send, watch delivery, answer replies | Desktop, high digital literacy |
| Recipient | Anyone on an imported list | A relevant message, an answer when they reply | Mobile WhatsApp |
| System | Drip worker, webhook, template sync | Send within Meta limits, apply statuses once, keep state monotonic | n/a |

All admins can access every brand account; there is no per-account membership, team assignment or round-robin (`W-D99`).

### 1.4 Success criteria (first 90 days)

- A 500-row CSV imports in under 30 seconds. Duplicates and bad numbers are reported, not silently dropped.
- A broadcast of 1,000 recipients completes. No `429` from Meta reaches the operator as an error.
- Every delivered status is monotonic: no `delivered` overwriting `read`, no duplicate send for one recipient.
- Reply-to-response time is under 15 minutes in working hours, for every conversation inside its customer-service window.

## 2. Governing rules

1. **Brand accounts and audiences, not a workspace.** One admin app manages multiple brand accounts (`wa_accounts`), each with its own WABA, business number and settings; there is no per-user membership or workspace column (`W-D99`). Inside each account, named audiences separate contacts/imports, templates, campaigns and inbox while sharing tags, template names/versions and dashboard totals (`W-D100`). Audiences are an organisational boundary for one company's brands, not a tenant boundary for external customers.
2. **Template-only first contact.** Outside a customer-service window (default 24 hours), the only message that can be sent is an approved Meta template. Free-form text is allowed only as a reply inside the window (`W-D5`).
3. **Opt-in is tracked, not enforced.** Every contact carries `opt_in` and `opt_in_source`. A broadcast to contacts without opt-in can still run, but the campaign wizard shows the count and requires an acknowledgement checkbox (`W-D4`).
4. **Monotonic statuses.** A recipient status only moves forward: `queued → sent → delivered → read`, and the sender-side outcomes `failed`, `cancelled` and `frequency_capped` rank above `read` so they always win. The one exception is the single operator retry, which puts a `failed` or `frequency_capped` row back to `queued`. `replied` is a separate flag, not a status (`MESSAGES.md` §2).
5. **Idempotency by event key and wamid.** Every outbound send stores its Meta message id, and every webhook event is stored under its own unique key. A redelivery is rejected by the database, not by an earlier lookup.
6. **Suppression is absolute.** A contact with `is_suppressed = true` is never sent to, whatever its opt-in says. An exact inbound `STOP` or `UNSUBSCRIBE` (whole message, case-insensitive, outer spaces trimmed, punctuation not stripped) sets it (`W-D59`).
7. **Template approval is a gate.** A template that is not `approved` cannot be used in a new campaign or send. Submitting a new version keeps the previous approved row usable while the new row is `pending`; Meta approval disables the old row and approves the new one. A rejected new version leaves the old approved, or restores a previously disabled approved version when none is approved (`W-D51`). Submission is blocked while active campaigns use the old row, and a newer pending version blocks new campaigns from using the old row.
8. **No silent data loss.** Import saves good rows, skips bad rows and reports every skip or rejection with a reason (`W-D60`).
9. **Pacing is defensive.** Campaigns send one recipient every 3 seconds by default (editable 1–30 seconds), manual sends stay under 30 per second, two sends to the same number are at least 5 seconds apart, and a backend pause wins over any queued work (`W-D15`, `W-D16`, `W-D18`, `W-D58`).
10. **Errors are classified.** Only retryable Meta errors back off and retry, up to 5 attempts; permanent ones fail the recipient once and are never looped (`W-D17`). There is no broker and no Redis (`W-D3`).
11. **Guards run twice.** The marketing cap (default 48 hours), the 5-ignored-broadcast pruning and suppression are checked when the campaign is built and again at send time, because a contact can change in between.
12. **The quality guard blocks sending, not just running campaigns.** While the rating is not `GREEN`, creating, starting, resuming and sending are all refused. A manual sync (W25) is available so the operator never waits for the schedule.
13. **The daily cap waits, then resumes.** A due scheduled campaign waits at 75% of the cap and starts when safe. A `usage_guard` pause resumes at 00:00 IST; start or resume above 75% is refused (`W-D50`).

## 3. Capabilities

### 3.0 Accounts and audiences (P0)

| ID | Requirement |
| --- | --- |
| ACCT-1 | Admins can create, edit, set the default for, deactivate and reactivate brand accounts; all admins can access every account, and the selected account scopes all business data and settings (`W-D99`, W42–W44). |
| AUD-1 | Every account has a renameable `General` audience created automatically with `is_default = true`. Admins can list, create, rename, activate and deactivate audiences in Settings; names are trimmed, 1–80 characters and unique case-insensitively per account. Audiences are never deleted, at least one must remain active, and the default flag is not editable (`W-D100`, W45–W47). |
| AUD-2 | Contacts (nullable for unassigned inbound senders), imports, templates (nullable for unassigned) and campaigns belong to an audience within the account. Phone numbers and template names/versions remain unique across the whole account, not per audience. |
| AUD-3 | Contacts, imports, templates, campaigns and the inbox default to the selected audience, chosen from a header switcher shown only on those screens and remembered per account. The dashboard, settings and accounts screens stay account-level; the inbox can switch to `All audiences` or `Unassigned`, and the templates list can show `Unassigned templates`. |
| AUD-4 | Deactivating an audience keeps all history and blocks manual add/import/move, template creation/new version/assignment, campaign creation/preview/start/resume/retry and template sends for that audience; its running campaigns pause with `operator` reason and scheduled campaigns wait. Reactivation does not auto-resume paused campaigns. Renaming or switching audiences never moves data. |
| AUD-5 | Moving a contact to another active audience moves its inbox conversations with it; historical campaigns keep their original audience. Unassigned inbound contacts can receive free-form replies inside the window but cannot send templates until assigned to an active audience. |

### 3.1 Contacts (P0)

| ID | Requirement |
| --- | --- |
| CONTACT-1 | Upload a CSV up to **5 MB / 10,000 rows**. Parsing supports quoted fields, CRLF and UTF-8 BOM. |
| CONTACT-2 | Map CSV columns to contact fields: `phone` (required), `full_name`, `email`, `city`, plus up to 10 custom columns stored as attributes. |
| CONTACT-3 | Normalise phone to E.164, defaulting to India (`+91`) when no country code is present. Reject rows whose phone cannot be normalised. |
| CONTACT-4 | Save good rows and skip bad rows: existing phones and later duplicates in the file are skipped, missing names and invalid phones are rejected. Report `imported`, `skipped`, `invalid` and the first 100 rejected rows with reasons; status is `partial` when anything was skipped. |
| CONTACT-5 | Tags: free-text labels, many per contact, filterable. A reusable tag can exist with zero contacts; a tag used by active contacts cannot be deleted (`TAG_IN_USE`). |
| CONTACT-6 | Opt-in: `opt_in` boolean and `opt_in_source` (`csv`, `manual`, `inbound_reply`). |
| CONTACT-7 | Custom attributes keyed by column name, shown on the contact detail. |
| CONTACT-8 | List with search by name/phone, filter by tag, opt-in state, suppression and active/archived view, paginated. |
| CONTACT-9 | One **Opt in to marketing** action (with a warning when clearing a STOP) and a separate **Suppress** action with a reason; both use `W06` (`W-D59`). |
| CONTACT-10 | During CSV import, assign tags from a modal on the upload and preview steps. Suggest existing tags with usage counts (`W31`) and allow creating new ones. At least one tag is required before Preview (`W-D66`). Tags apply only to newly created contacts and are stored on the import record (`W-D65`). |
| CONTACT-11 | On Contacts, open a **Manage tags** modal to search existing tags, add a reusable tag, rename tags across all contacts, or delete an unused tag. A rename to an existing tag merges both; a tag used by active contacts is blocked from deletion and offers archive instead; past import records keep their original tags (`W-D66`, `W-D67`, `W32`, `W33`). |
| CONTACT-12 | Archive instead of deleting contacts. Select rows and archive the selection, or archive every active contact with a tag from **Manage tags**. Require typed confirmation (count or tag). Archived contacts are hidden from lists, tag counts and broadcasts but keep messages, campaign history and import records. An **Archived** view restores selected contacts with 1–40 existing or new tags; the chosen tags replace their archived tags (`W-D67`, `W34`, `W35`). |
| CONTACT-13 | Add one contact from Contacts without a CSV: name, a `+91` phone number, optional email, optional tags and an explicit WhatsApp opt-in choice. The phone must be unique across the account, including archived contacts and contacts in other audiences; a duplicate is a `409 CONTACT_EXISTS` that offers the existing contact. The contact is created in the selected active audience; new tags are registered automatically (`W40`, `W-D75`, `W-D100`). |

### 3.2 Templates (P0)

| ID | Requirement |
| --- | --- |
| TPL-1 | Create a template: name (lowercase snake_case), language code, category (`MARKETING`, `UTILITY`, `AUTHENTICATION`), header (optional plain text or none; no placeholders), body with `{{1}}…{{n}}`, footer (optional), buttons (optional: up to 10 total across quick reply, URL, phone number and copy code, with 2 URL, 1 phone and 1 copy code; `W-D70`). |
| TPL-2 | Validate locally before submitting: name pattern, body length, placeholder numbering contiguous from 1, button counts and grouping, phone number shape, copy-code length, URL validity and the single trailing `{{1}}` rule, and the body variable count. Warn, but do not block, when a `UTILITY` template reads as promotional or a URL uses a link shortener. `W-D24`, `W-D70`. |
| TPL-3 | Submit to Meta from the UI. Store `draft`, `pending`, `approved`, `rejected`, `disabled` and the Meta rejection reason. Meta `PAUSED`/`DISABLED` show as `disabled`; `IN_APPEAL` shows as `pending` (`W-D52`). |
| TPL-4 | Edit a `draft` in place. Resubmit any other template as a new version. Meta is called first; on acceptance the new row becomes `pending` and the old approved row stays approved and usable. When Meta approves the new version, it becomes `approved` and the old approved row is disabled; if Meta rejects the new version, the old approved row stays approved or, if it was disabled, is restored. Block submit while an active campaign uses the old row or it is an acknowledgement template. While a newer version is pending, creating or previewing a campaign with the old approved row is blocked. `W-D51`. |
| TPL-5 | Preview the rendered template as a read-only WhatsApp bubble showing the current form values with body placeholders literal. Each section (Header, Body, Footer, Buttons) has a `Preview` action that highlights and scrolls the bubble to that block; empty sections are disabled with a reason. Every template row and mobile card on the Templates list also has a `Preview` action that opens a full-page read-only view of the builder for the saved template: read-only template fields (Name, Language, Header, Body, Footer, Buttons) plus the shared recipient device preview, with step 1, Save/Cancel/Submit, step-change and editing controls omitted; clicking the row or card also opens it while the `Preview` action remains the keyboard-accessible trigger (`W-D98`). Campaign preview fills variables from a sample recipient. |
| TPL-6 | Local registry only. Templates created here belong to this module, not to the marketplace templates in `notification_templates`. |
| TPL-7 | Marketing templates should carry a quick-reply `Stop Promos` button. It is a content guideline shown in the builder, not enforced. `W-D23`. |
| TPL-8 | Templates are listed and created within the selected audience; an unassigned template can be assigned to any active audience in the same account (W48). Template names and versions stay unique account-wide, and deactivating an audience blocks new template creation/versions/assignment for it while existing templates remain visible (`W-D100`). |

### 3.3 Broadcasts (P0)

| ID | Requirement |
| --- | --- |
| BCAST-1 | Create a campaign from one approved template, one language, and an audience rule: all contacts, a tag, a pasted list of numbers, or an inline filter, all scoped to the selected audience. The template must belong to that same audience. Preview the audience with W27 before creating; there is no saved filter (`W-D100`). |
| BCAST-2 | Map each `{{n}}` to either a fixed value or a contact field (`full_name`, `city`, `email`, any attribute). Show the template filled from the first sample recipient and list the sample values used for field mappings. |
| BCAST-3 | Recipients are frozen into a snapshot at creation, so later contact edits do not change a running campaign. |
| BCAST-4 | Schedule now or at a future time (stored in UTC, shown in IST). Pause, resume and cancel a campaign. Cancel stops unsent recipients and leaves sent ones alone. |
| BCAST-5 | Show `total` as every matched contact before exclusions and `no_opt_in` as every matched contact without opt-in. Exclude suppressed contacts and, optionally, contacts with no opt-in; show the frequency-capped and ignored counts before creating the campaign (`W-D53`). |
| BCAST-6 | Track each recipient as `queued`, `sent`, `delivered`, `read`, `failed`, `cancelled` or `frequency_capped`, plus a `replied` flag. Roll this up into campaign totals and a per-template history. |
| BCAST-7 | Failed recipients show the Meta error code and message. The operator may retry the failed subset once per campaign run. |
| BCAST-8 | Export the recipient list as CSV, with statuses. |
| BCAST-9 | Send at most 30 messages per second, and never two messages to the same phone number less than 5 seconds apart. `W-D15`, `W-D16`. |
| BCAST-10 | Leave out contacts who already received a marketing broadcast inside the configured marketing cap (default 48 hours). Show that count before creating the campaign. `W-D19`, `W-D57`. |
| BCAST-11 | Suppress a contact automatically when Meta returns `131026` (recipient cannot receive). Leave out contacts who ignored the last 5 marketing broadcasts, and let the operator prune them. `W-D20`. |
| BCAST-12 | On a new number, ramp the daily send volume over 7 days: 200 on day 1, 500 on day 2, 1,000 on days 3-7, then the messaging limit tier. `W-D21`. |
| BCAST-13 | Pause the campaign automatically when daily sends reach 75% of that day's cap, so the number never runs at its edge. A `usage_guard` pause resumes at 00:00 IST; start or resume above 75% is refused. `W-D25`, `W-D50`. |
| BCAST-14 | A due scheduled campaign waits while quality is blocked or usage is above 75%, shows why, and starts automatically when safe. `W-D50`. |
| BCAST-15 | End `failed` only when every recipient failed; if any message was sent, end `completed` with partial counts. `W-D62`. |

### 3.4 Inbox (P0)

| ID | Requirement |
| --- | --- |
| INBOX-1 | One thread per contact phone. The list is sorted by last activity; the selected audience is the default scope, with `All audiences` and `Unassigned` alternatives, and can be filtered by `all`, `open`, `unread`, `window_open`, `window_closed` (`W-D100`). |
| INBOX-2 | Every thread shows a live countdown of the remaining customer-service window (default 24 hours, editable 1–168), measured from the last inbound message, and a `locked` state once it expires. |
| INBOX-3 | Inside the window, send free-form text only; outbound image/document is deferred (`W-D32`). Outside it, only approved text templates can be sent, and the composer says so. Media-header templates are blocked (`W-D61`). |
| INBOX-4 | Inbound media is downloaded and stored locally; download retries 3 times and files are kept 30 days. If the download fails, the thread shows a placeholder with a retry. |
| INBOX-5 | An exact inbound `STOP`/`UNSUBSCRIBE`, or a “Stop Promos” button/list reply, sets `is_suppressed`, clears opt-in, and is acknowledged once; a repeated STOP stays silent. Exact `START` unsuppresses and opts the contact back in. Suppression is shown on the thread. `W-D43`, `W-D59`. |
| INBOX-6 | Threads support internal notes (max 1,000 chars) that are never sent to WhatsApp; notes stay in a separate panel, not in the message timeline. `W-D40`. |
| INBOX-7 | Unread badge in the admin navigation. Opening a thread marks it read; new messages while it is open stay read. `W-D54`. |
| INBOX-8 | Threads started by a broadcast show which campaign sent the first message; a reply is credited to the exact campaign message when WhatsApp provides `context.id`, else the latest campaign message in 24 hours. `W-D56`. |
| INBOX-9 | Close and reopen a thread from the thread header; a new reply reopens a closed thread automatically. `W-D54`. |
| INBOX-10 | Show a shared location as coordinates stored in `body` with a map link. `W-D46`. |
| INBOX-11 | The template picker shows only approved templates assigned to the contact's audience, one required input per variable with a live preview, and Send stays disabled until all are filled. Unassigned contacts cannot send templates until assigned to an active audience (`W-D55`, `W-D100`). |

### 3.5 Settings (P0)

| ID | Requirement |
| --- | --- |
| SET-1 | One settings screen edits content-warning words and domains, the exact opt-out and opt-in word lists, the STOP and START acknowledgement templates, every sending limit (including the 3-second drip gap and 1–168-hour windows) and the Meta credentials. `W-D39`, `W-D57`, `W-D58`, `W-D59`. |
| SET-2 | A stored value overrides env, then the default. Settings apply without a redeploy. |
| SET-3 | Credentials are masked in the UI and never returned in full; a blank field falls back to env. |
| SET-4 | Only an admin can read or write settings, and every read or write is scoped to the selected account. |
| SET-5 | Settings includes the account-level **Audiences** manager: list with default/active/selected badges and active contact counts, create, inline rename, and activate/deactivate with confirmation and the last-active guard (`W-D100`). |

### 3.6 Out of scope (this module, all phases for now)

Multi-tenant onboarding and Embedded Signup; per-client tokens; flow builder; catalog and checkout; Shopify/Woo links; AI auto-reply; wallet and billing; round-robin or multi-agent assignment; conversation tags separate from contact tags; voice notes and in-thread payment. See `DECISIONS.md` §2.

## 4. End-to-end flows

### B1 — Import a list and broadcast a template

1. Operator chooses the account and audience in the header, opens `SCR-W-02`, uploads a CSV, assigns optional tags on the upload or preview step, maps columns, and sees `imported / skipped / invalid` with the rejected rows. New contacts are created in the selected audience; existing account phones are skipped as duplicates.
2. Operator opens `SCR-W-05`, picks an approved template assigned to the selected audience, maps body variables and every dynamic URL button, picks an audience rule (contacts in that audience), and sees the W27 counts (suppressed, no opt-in, capped, ignored). They tick the acknowledgement box if any are included.
3. Operator schedules the send for a future time. The campaign is `scheduled`, then `W-J1` moves it to `running` when due.
4. `JOBS.md` W-J1 sends recipients within the rate budget. Each send writes a `wamid` and sets the status to `sent`.
5. The webhook applies `delivered`, `read` and `failed` in order. `SCR-W-06` reflects this live.

### B2 — A stranger replies

1. An inbound message arrives from a phone with no contact row in the account.
2. The webhook creates an **unassigned** contact (`audience_id = null`, `opt_in_source = inbound_reply`, `opt_in = true`) and a thread. It appears under the inbox's `Unassigned` scope until an admin assigns it to an active audience.
3. The inbox opens the window, and the operator replies free-form; template replies are blocked until the contact is assigned.
4. If the reply is `STOP`, the contact is suppressed and acknowledged once.

### B3 — Template rejected by Meta

1. Operator submits a template from `SCR-W-03`.
2. The status becomes `pending`. The daily sync pulls `rejected` with a reason.
3. The template cannot be picked in a campaign. The operator edits it into a new version and resubmits. While Meta reviews the new version, the old approved row remains usable; Meta approval promotes the new version and disables the old row, while rejection leaves the old row approved or restores a disabled prior approved row (`W-D51`).

## 5. Status models

| Object | Values |
| --- | --- |
| Contact | `active`, `suppressed` (`is_suppressed` boolean plus reason) |
| Template | `draft`, `pending`, `approved`, `rejected`, `disabled` |
| Campaign | `draft`, `scheduled`, `running`, `paused`, `completed`, `cancelled`, `failed`; `failed` only when every recipient failed (`W-D62`) |
| Recipient | `queued`, `sent`, `delivered`, `read`, `failed`, `cancelled`, `frequency_capped` (+ `replied` flag) |
| Thread | `open`, `closed` (+ derived `unread`, `window_open`) |
| Audience | `is_active` boolean (+ `is_default` flag, never deleted) |

## 6. Success metrics

- Import success rate above 95% on well-formed lists.
- Delivery rate above 85% on opted-in marketing lists.
- Reply rate recorded per template, so the operator can retire weak templates.
- Zero duplicate sends per recipient per campaign.

## 7. Assumptions

- Each independent brand has its own business number, Meta app and `whatsapp_business_messaging` access; credentials can be saved per account.
- The company pays Meta conversation pricing directly. This module does not meter it.
- Admins manage all brand accounts; no per-account membership exists.
- Each account has at least one active audience; audiences separate work streams and data views inside a brand without changing account-wide phone/template uniqueness.
- Times are stored in UTC; each account has an IANA timezone (default `Asia/Kolkata`) for daily limits and midnight auto-resume, while the web displays dates in the account timezone.

## 8. Open questions

| ID | Question | Blocks |
| --- | --- | --- |
| WQ-1 | Should a broadcast to contacts with no opt-in be allowed by default, or always behind the acknowledgement checkbox? Current rule: checkbox, per `W-D4`. | Nothing; rule is in force |
| WQ-2 | Should inbound messages also feed the marketplace teacher flow (`YES <code>`)? Current: no, separate pipeline; revisit if the numbers overlap. | Phase 2 |
| WQ-3 | Retention for inbound media and message bodies. Current: message bodies and imports 24 months; inbound media files 30 days; health rows 30 days; terminal queue rows 7 days (`W-D61`). | Nothing |
| WQ-4 | Should the quality guard pause on `YELLOW` as well as when `GREEN` is lost? Closed: yes, any rating other than `GREEN` pauses sends (`W-D18`). | Nothing |
| WQ-5 | Exact ramp beyond the first 7 days. Closed: the tier limit applies from day 8 (`W-D21`). | Nothing |

## 9. Launch checklist

1. `SCHEMA.md` migration applied; tables exist.
2. Env vars set per `TECHNOLOGY.md` §4, or the same values saved on `SCR-W-09`. Webhook registered in Meta, and the challenge handshake returns 200.
3. One template approved end to end.
4. A 50-recipient test broadcast to the operator's own number completes with correct statuses.
5. Inbox receives, displays and replies inside the window.
6. `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm test` pass.
7. A 1,000-recipient test broadcast stays under 30 sends per second, never breaches the same-number gap, and no `429` surfaces to the operator.

## 10. Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.5 | 2026-12-11 | Scope approved; implementation not started. |
| v1.6 | 2026-12-11 | Gap-closing pass: template statuses and versioning, W27 audience preview, no saved filter, text-only outbound inbox, first-STOP rule, separate notes, settings requirements, plain-text headers. |
| v1.7 | 2026-12-11 | Final pre-implementation pass: exact STOP/START, merged opt-in action, partial imports and 5 MB/10,000-row limits, template submit ordering, 3-second drip, daily-limit wait/auto-resume, audience totals, closed-thread reopen and read-on-open, template variable inputs, media/retention rules, failed campaign and health staleness. |
| v1.8 | 2026-12-12 | Added CONTACT-10: import tags from a modal on upload and preview, W31 suggestions with counts, new-only application, and import-record storage. |
| v1.9 | 2026-12-12 | Made one import tag mandatory before Preview and added CONTACT-11 tag management: search, rename/merge and delete across contacts (W32). |
| v2.0 | 2026-12-12 | Added CONTACT-12: multi-select and archive-by-tag, archived view, restore with required existing/new tags, and in-use tag deletion blocking (W34, W35, `TAG_IN_USE`). |
| v2.1 | 2026-12-13 | Added W-D71: campaign creation maps dynamic URL buttons separately from body variables. |
| v2.2 | 2026-12-13 | Corrected the broadcast story: an operator schedules for a future time and `W-J1` starts the campaign when due. |
| v2.3 | 2026-12-16 | Campaign authoring has no draft action: the operator reviews and sends or schedules. Documented client phone normalisation, the unsaved-work guard, the `xl` preview rail, and the campaign-detail audience summary (`W-D79`). |
| v2.4 | 2026-12-20 | Updated template versioning: the approved version stays available while a new version is pending, approval promotes the new version and disables the old one, rejection preserves/restores the old approved version, and active campaigns block submission (`W-D51`). |
| v2.5 | 2026-12-20 | Updated TPL-5: the template builder preview is read-only with literal placeholders and per-section `Preview` actions; builder sample-value inputs were removed. |
| v2.6 | 2026-12-20 | Added the template list preview (`W-D98`) to TPL-5: every row and card opens the shared read-only device preview for saved template content. |
| v2.7 | 2026-12-20 | Changed the template list preview to a full-page read-only builder view with saved template fields and the device preview, omitting step 1, save/submit and editing controls (`W-D98`). |
| v2.8 | 2026-12-20 | Clicking a template row or mobile card also opens the list preview; the `Preview` button stays the keyboard-accessible trigger (`W-D98`). |
| v2.9 | 2026-12-20 | Added multi-brand accounts (`W-D99`): account-scoped contacts, templates, campaigns, inbox and settings; encrypted per-account credentials; account management screen; deactivation lifecycle. |
| v3.0 | 2026-12-21 | Added per-account audiences (`W-D100`): account/audience capabilities, audience-scoped contacts/imports/templates/campaigns/inbox, unassigned inbound contacts and templates, inactive-audience blocks, contact moves, and Settings audience management. |
