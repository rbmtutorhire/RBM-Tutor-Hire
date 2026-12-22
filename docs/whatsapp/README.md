# WhatsApp Broadcast Module — Document Set

| Item | Details |
| --- | --- |
| Product | RBMTutorHire — WhatsApp Broadcast (multi-brand, admin-only) |
| Doc set | `docs/whatsapp/` v2.50 |
| Status | v2.49 (2026-12-21) — implementation in progress |
| Owner | Platform admins |
| One line | Import contacts from CSV, submit templates to Meta from our own UI, broadcast them in bulk, and answer replies in a customer-service inbox (24 hours by default) — all from `apps/web` `/admin/whatsapp/*`. |

## 0. How to use this document set

### 0.1 What this module is

A private WhatsApp tool for one or more brand accounts, added to the existing admin app. Each account has its own WABA, business number, contacts, templates, broadcasts, inbox and settings; admins can switch between accounts and manage them. Inside an account, admins create named audiences and switch between them on Contacts, Templates, Campaigns and Inbox; contacts, imports, templates, campaigns and inbox threads are audience-scoped, while dashboard totals, tags and template names remain account-wide.

Five areas, and nothing else:

1. **Contacts** — import a CSV, map its columns, add tags, track opt-in, keep a suppression list.
2. **Templates** — create and submit Meta message templates (Marketing / Utility / Authentication) from our UI, and track their approval state.
3. **Broadcasts** — pick an approved template, map `{{1}}…{{n}}` to contact fields, schedule it, send it out slowly within Meta's rate limits, and track Sent / Delivered / Read / Replied / Failed.
4. **Inbox** — one thread per reply, a countdown of the customer-service window (24 hours by default), a free-form reply while the window is open, and a template reply once it is closed.
5. **Settings** — edit content warnings, acknowledgement templates, sending limits and Meta credentials without a redeploy.

### 0.2 What this module is not

- Not self-serve multi-tenant SaaS. No Embedded Signup and no public signup. Admins create brand accounts; each brand needs its own WABA and business number (`W-D99`).
- Not a CRM. No sales pipeline, deal stage, owner assignment or contact scoring.
- Not e-commerce. No catalog sync, no in-chat checkout, no payment links.
- Not an automation builder. No visual flow editor, no keyword router.
- Not a billing surface. No wallet, no markup on conversation cost.
- Not a change to the teacher/school marketplace flow. Nothing in `docs/PRD.md` §3 changes.

Everything above is deferred. `DECISIONS.md` §2 lists what is deferred and why.

### 0.3 Authority for this module

The module documents are authoritative for this module only. They do not override the main doc set, and the main doc set does not describe this module.

| Document | Owns |
| --- | --- |
| `docs/whatsapp/PRD.md` | Scope, personas, capabilities, success criteria, open questions |
| `docs/whatsapp/SCREENS.md` | Screen IDs `SCR-W-01`…`SCR-W-10`, routes, states, responsive intent |
| `docs/whatsapp/API.md` | 47 active routes (`W01`–`W48`; `W07` retired), guards, payloads, errors, webhook callback |
| `docs/whatsapp/SCHEMA.md` | 14 new tables (including `wa_audiences`, `wa_tags`, `wa_number_health`, `wa_outbound_queue`, `wa_settings`), constraints, indexes, migrations |
| `docs/whatsapp/TECHNOLOGY.md` | Graph client, webhook mount, worker, settings/env resolution, failure handling |
| `docs/whatsapp/META_SETUP.md` | Meta Cloud API credentials, permanent token, webhook tunnel and common setup errors |
| `docs/whatsapp/TESTING.md` | Local, simulator and live-message test runbook |
| `docs/whatsapp/JOBS.md` | Background loops: campaign drip, outbound queue, template sync, media fetch, retention purge, number health (`W-J1`–`W-J7`) |
| `docs/whatsapp/MESSAGES.md` | Template variable contract, status catalogue, inbox copy |
| `docs/whatsapp/DECISIONS.md` | `W-D` decision records |
| `docs/whatsapp/UI.md` | Visual and interaction notes specific to these screens |

### 0.4 What this module inherits from the main doc set

These are not repeated in full here. Where the module documents are silent, the main document wins.

| Inherited | Source |
| --- | --- |
| Response envelope, error shape, list shape, status codes, pagination, conventions | `docs/API.md` §2 |
| Roles and guards (`admin` only on every route here) | `docs/API.md` §1.2, `docs/PERMISSIONS.md` |
| Error registry format and UPPER_SNAKE_CASE rule | `docs/API_ERROR_SPECIFICATION.md` |
| Visual tokens, primitives, breakpoints, 44 px targets, sheet-on-mobile | `docs/UI_DESIGN.md` §2.8 and §8 |
| Stack, Express, Prisma, no Redis/BullMQ | `docs/TECHNOLOGY.md` §6, `docs/PRD.md` §9 |
| Outbox-style async delivery, no broker | `docs/TECHNOLOGY.md` §13 |
| Admin route area `/admin` | `docs/SCREENS.md` §0.2 |

### 0.5 Rules for changing this module

1. No code may add a table, column, status, route or screen that is not in these documents.
2. A new capability needs a `W-D` entry in `DECISIONS.md` first, then the owning module document, then code.
3. New error codes go into `API.md` §W9 and must not reuse a main-set code.
4. The Graph API version comes from settings or configuration and is never hard-coded.
5. Anything that would need a broker, a second process, or a schema object outside `SCHEMA.md` is a decision, not an implementation detail.

## 1. Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.0 | 2026-12-10 | Initial module doc set. Single-tenant; CSV contacts; template submission from UI; bulk broadcast; 24-hour inbox; no broker. |
| v1.1 | 2026-12-10 | Added single-tenant anti-ban rules: throttled sends, same-number gap, retryable vs permanent errors, quality auto-pause (`wa_number_health`, `W-J6`), 48-hour marketing cap, contact hygiene and number warm-up. |
| v1.2 | 2026-12-10 | Warm-up runs over 7 days (`W-D21`, `WQ-5` closed), 75% usage guard (`W-D25`), opt-out button guideline (`W-D23`), Utility/short-link content warnings (`W-D24`). |
| v1.3 | 2026-12-10 | `WQ-4` closed: the quality guard pauses only when `GREEN` is lost (`W-D18`). 75% usage guard kept. |
| v1.4 | 2026-12-10 | Same-number gap confirmed at 5 s (`W-D16`). |
| v1.5 | 2026-12-10 | `W-D18` tightened: any non-`GREEN` quality rating (including `YELLOW`) pauses campaigns and blocks sends. |
| v1.6 | 2026-12-11 | Bug audit fixed across the set: `wa_webhook_events` dedupe table, status ranks for `failed`/`cancelled`/`frequency_capped` with a one-way retry, saved cap counts, `paused_reason`, retry cap of 5, send-time guard re-check, `W24`/`W25` number health, import-lock timeout. |
| v1.7 | 2026-12-11 | Gap-closing pass: 9 screens, 30 routes, 11 tables, `W-J7` outbound queue, Settings surface with masked credentials, template status simplification and versioning, separate notes, text-only outbound inbox, STOP/START queue and campaign date filters. |
| v1.9 | 2026-12-12 | Import tags: picker on upload and preview, W31 tag suggestions with usage counts, tags saved on the import row, 30 active routes. |
| v2.0 | 2026-12-12 | Tag management: import wizard requires at least one tag before Preview; W32 renames/merges or deletes tags across contacts; `TAG_NOT_FOUND`; 31 active routes. |
| v2.1 | 2026-12-12 | Reusable tags: `wa_tags` registry, W33 adds a tag with 0 contacts, W31 merges registry and contact counts, W32 updates both, `TAG_ALREADY_EXISTS`; 32 routes and 12 tables. |
| v2.2 | 2026-12-12 | Contact safety: W34 archives selected contacts or all contacts with a tag, W35 restores archived contacts with existing/new tags, archived contacts are hidden from lists/tags/broadcasts, W32 blocks deleting in-use tags with `TAG_IN_USE`; 34 active routes. |
| v2.3 | 2026-12-12 | Full-page template builder: `/templates/new`, `/templates/[id]/edit` and `/templates/[id]/version`, two-step category/type flow, W36 template detail, and 35 active routes. |
| v2.4 | 2026-12-12 | Template buttons expanded to website URL, phone number, copy code and quick replies, with 10-button total and per-type caps (`W-D70`). |
| v2.5 | 2026-12-12 | Template preview now uses an Interakt-style device with Android/iOS toggles, a sticky `xl` rail, a full-height mobile sheet, compact warnings, and sample values below. |
| v2.6 | 2026-12-12 | Template preview now shows the recipient view with a top-aligned incoming white bubble, real device sizes, fixed header/composer, and a scrolling conversation area. |
| v2.7 | 2026-12-13 | Sample values moved into the preview: desktop header popover and mobile in-sheet drawer. |
| v2.8 | 2026-12-13 | Added W-D71 campaign URL-button mapping: fixed per-campaign values keyed by zero-based `button_index`, documented in API, messages, screens and schema. |
| v2.9 | 2026-12-13 | Added the dev-only `WA_GRAPH_MODE=simulator` transport while production remains live Graph; TECHNOLOGY v1.5. |
| v2.10 | 2026-12-13 | API v1.15 clarified status webhooks for `wa_outbound_queue` acknowledgements. |
| v2.11 | 2026-12-13 | API v1.17 added `template` to the W18 message-kind list. |
| v2.12 | 2026-12-13 | API v1.18 documented the W19 variable-mismatch and configuration errors. |
| v2.13 | 2026-12-13 | Implemented W20 notes and W22 media retry with signed stored-media URLs; clarified W15 transitions; added WhatsApp inbox browser and axe coverage. |
| v2.14 | 2026-12-13 | Implemented the W-J3 30-second inbound media fetch job with a persisted 3-attempt cap, expired handling, and `MEDIA_TOO_LARGE`; added `wa_messages` media attempt columns. |
| v2.15 | 2026-12-13 | Tag metadata and bulk editing: W31 tags carry `color`/`description`/`archived_count`, W32 gains an `update` action, W33 accepts metadata, W06 and imports auto-register tags, and W38 bulk add/remove tags on selected contacts; the tag picker now shows matches only while typing. |
| v2.16 | 2026-12-13 | Added W39 manual local template disable for approved/rejected templates, with confirmation, in-use guards and one-way history; 38 active routes. |
| v2.17 | 2026-12-13 | Pending template sync reports `META_TEMPLATE_NOT_VISIBLE` with an inline retry notice, pending templates can be disabled, W2.2 exposes `last_synced_at`, and phone buttons use a country-code select (`W-D73`, `W-D74`). |
| v2.18 | 2026-12-13 | Added `META_SETUP.md` (credentials, permanent token, webhook) and indexed `TESTING.md` in the document table. |
| v2.19 | 2026-12-16 | Added single-contact creation on Contacts: W40 with E.164 normalisation, tag auto-registration, explicit opt-in and `CONTACT_EXISTS` details; 39 active routes. |
| v2.20 | 2026-12-16 | Added W-D76: campaign and inbox template sends include the saved `COPY_CODE` button value as the Meta `coupon_code`, fixing `131008` on approved copy-code templates. |
| v2.21 | 2026-12-16 | Added W-D77: `completed` renders as **Processed**, and a **Delivery not confirmed** warning appears on campaign detail when delivery was never reported or no webhook event has arrived. |
| v2.22 | 2026-12-16 | Added W-D78 and W-D79: W2.2 `has_media_header`, `{{1}}`-first placeholder validation, campaign review without draft, client phone normalisation, unsaved guard, `xl` preview rail, and `audience` / `include_non_opt_in` on campaign detail only. |
| v2.23 | 2026-12-16 | Added W-D80 and template/inbox polish: in-use banner names campaigns and opens Broadcasts, inbox disables media-header templates, inbox panes widen at `xl`, and inbox/template controls meet 44 px targets. |
| v2.24 | 2026-12-16 | Contacts search is name/phone only, import results distinguish skipped and invalid rows, Settings gains an unsaved-changes guard and explicit credential clearing, and Contacts/Import/Settings controls meet 44 px targets; W32 `null` clearing semantics documented. |
| v2.25 | 2026-12-16 | Overview and nav-badge polling pause while the tab is hidden, and overview error/health fallbacks keep actionable messages visible. |
| v2.26 | 2026-12-16 | Restored rendered 44 px targets throughout WhatsApp admin despite compact density, enlarged template status tabs, fixed contacts detail definition-list semantics, and added Playwright target, overflow and axe coverage for all WhatsApp screens at five breakpoints plus 200% zoom. |
| v2.28 | 2026-12-16 | Refined W-D81: the campaign preview now focuses on the message, collapsible operator-only button links, readiness and errors; audience counts, exclusions and campaign/template/audience/schedule details moved into the Review summary, and sample cards no longer repeat the filled message. |
| v2.27 | 2026-12-16 | Added W-D81 and the campaign builder's recipient-facing preview: synced sample recipients, compact quick-reply/action buttons, operator-only resolved URL links, prominent final count with always-excluded breakdown, neutral readiness jump checklist, unavailable/retry preview error states, and a close-only mobile preview sheet. |
| v2.29 | 2026-12-16 | Added W-D82: cancel no longer loses an in-flight send; a recipient already sent to is recorded as `sent` under the cancelled campaign. |
| v2.30 | 2026-12-16 | Added W-D83: unmatched webhook status callbacks are recorded before answering `502`, keeping webhook receipt visible and redelivery intact. |
| v2.31 | 2026-12-16 | Added W-D84: a campaign recipient still claimed after 10 minutes fails as `WA_SEND_UNKNOWN` instead of being sent again; a late success is still recorded. |
| v2.32 | 2026-12-16 | Added W-D85: retry clears old delivery identity; late statuses never update a queued recipient. |
| v2.33 | 2026-12-16 | Added W-D86: marketing frequency cap and unanswered count are counted on first delivery, not on send acceptance. |
| v2.34 | 2026-12-16 | Added W-D87: campaign actions lock the campaign row so concurrent retry/cancel cannot leave queued rows in a cancelled campaign. |
| v2.35 | 2026-12-16 | Added W-D88: contacts archived after a campaign snapshot are skipped with `CONTACT_ARCHIVED`. |
| v2.36 | 2026-12-16 | Added W-D89: paused campaigns with nothing left to send complete instead of staying paused. |
| v2.37 | 2026-12-16 | Added W-D90: scheduler jobs run only on the API instance holding a Postgres advisory lock. |
| v2.38 | 2026-12-16 | Added W-D91: campaign webhook confirmation is per campaign, derived from recipient delivery outcomes. |
| v2.39 | 2026-12-16 | Added W-D92: stale number-health data blocks campaign sends until refreshed. |
| v2.40 | 2026-12-16 | Added W-D93: status webhooks use the Meta status timestamp instead of receipt time. |
| v2.41 | 2026-12-16 | Added W-D94: `non_opt_in` excludes suppressed and marketing-excluded contacts. |
| v2.42 | 2026-12-16 | Added W-D95: webhook failures mark a campaign `failed` when every recipient failed. |
| v2.43 | 2026-12-16 | Added W-D96: failed recipients can be retried from `completed` and `failed` campaigns. |
| v2.44 | 2026-12-20 | Updated template versioning (`W-D35`, `W-D51`): a new pending version coexists with the approved row, approval disables the old row, rejection restores a prior disabled row, and active campaigns/settings guard transitions. |
| v2.45 | 2026-12-20 | Template builder preview is read-only with literal placeholders, a `Read-only preview` badge, and per-section `Preview` actions that highlight, scroll and open the mobile sheet at that section; builder sample-value inputs were removed (`W-D70`). |
| v2.46 | 2026-12-20 | Added the template list preview (`W-D98`): every row and card opens the shared read-only device preview for the saved template, in a centred dialog or mobile sheet. |
| v2.47 | 2026-12-20 | Changed the template list preview (`W-D98`) to a full-page read-only builder view with saved template fields and the device preview; step 1, save/submit and editing controls are omitted. |
| v2.48 | 2026-12-20 | Clicking a template row or mobile card opens the list preview (`W-D98`); clicks on actions, links, fields and selected text are ignored, and the `Preview` button remains the keyboard trigger. |
| v2.49 | 2026-12-20 | Added multi-brand accounts (`W-D99`): account-scoped data, per-account encrypted settings, account management screen, account context and callback keys, deactivation lifecycle and per-account jobs. |
| v2.50 | 2026-12-21 | Added per-account audiences (`W-D100`): W45–W48 audience management and template assignment, selected-audience scoping across contacts/imports/templates/campaigns/inbox, unassigned contacts and templates, inactive-audience guards, dashboard breakdown, and updated API/SCHEMA/SCREENS/PRD/TECHNOLOGY/JOBS/DECISIONS. |
| v1.8 | 2026-12-11 | Final pre-implementation pass: `W07` retired (29 routes), 10-minute claims and 1/2/4/8/16-minute retries, 3-second send gap, exact STOP/START and merged opt-in, partial imports, template submit ordering, daily-limit wait/auto-resume, media/retention rules, failed campaign, health staleness and input limits. |

