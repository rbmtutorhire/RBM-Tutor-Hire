# WhatsApp Broadcast Module — Document Set

| Item | Details |
| --- | --- |
| Product | RBMTutorHire — WhatsApp Broadcast (single-tenant, operator-only) |
| Doc set | `docs/whatsapp/` v2.15 |
| Status | v2.15 (2026-12-13) — implementation in progress |
| Owner | Platform operator (single user) |
| One line | Import contacts from CSV, submit templates to Meta from our own UI, broadcast them in bulk, and answer replies in a customer-service inbox (24 hours by default) — all from `apps/web` `/admin/whatsapp/*`. |

## 0. How to use this document set

### 0.1 What this module is

A private WhatsApp tool for one operator, added to the existing admin app. It lets the operator message imported phone lists (leads, teachers, schools) in bulk and answer whatever those people reply.

Five areas, and nothing else:

1. **Contacts** — import a CSV, map its columns, add tags, track opt-in, keep a suppression list.
2. **Templates** — create and submit Meta message templates (Marketing / Utility / Authentication) from our UI, and track their approval state.
3. **Broadcasts** — pick an approved template, map `{{1}}…{{n}}` to contact fields, schedule it, send it out slowly within Meta's rate limits, and track Sent / Delivered / Read / Replied / Failed.
4. **Inbox** — one thread per reply, a countdown of the customer-service window (24 hours by default), a free-form reply while the window is open, and a template reply once it is closed.
5. **Settings** — edit content warnings, acknowledgement templates, sending limits and Meta credentials without a redeploy.

### 0.2 What this module is not

- Not multi-tenant. No workspace, no Embedded Signup, no per-client token vault. One WABA, one business number, one operator.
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
| `docs/whatsapp/SCREENS.md` | Screen IDs `SCR-W-01`…`SCR-W-09`, routes, states, responsive intent |
| `docs/whatsapp/API.md` | 37 active routes (`W01`–`W06`, `W08`–`W38`; `W07` retired), guards, payloads, errors, webhook callback |
| `docs/whatsapp/SCHEMA.md` | 12 new tables (including `wa_tags`, `wa_number_health`, `wa_outbound_queue`, `wa_settings`), constraints, indexes, migrations |
| `docs/whatsapp/TECHNOLOGY.md` | Graph client, webhook mount, worker, settings/env resolution, failure handling |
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
| v1.8 | 2026-12-11 | Final pre-implementation pass: `W07` retired (29 routes), 10-minute claims and 1/2/4/8/16-minute retries, 3-second send gap, exact STOP/START and merged opt-in, partial imports, template submit ordering, daily-limit wait/auto-resume, media/retention rules, failed campaign, health staleness and input limits. |

