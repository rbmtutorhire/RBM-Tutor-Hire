# WhatsApp Broadcast Module — Screens

| Item | Details |
| --- | --- |
| Document | `docs/whatsapp/SCREENS.md` v1.23 |
| Status | v1.23 (2026-12-13) |
| Route area | `/admin/whatsapp` (inside the existing admin area, `docs/SCREENS.md` §0.2) |
| Authority | Routes and payloads from `docs/whatsapp/API.md`; visual rules from `docs/UI_DESIGN.md` |

**One line:** nine admin screens under a new `WhatsApp` nav group. They work first on desktop but stay usable at tablet width, and the inbox works at 390 px.

## Doc set

Siblings in this module: `docs/whatsapp/README.md`, `docs/whatsapp/PRD.md`, `docs/whatsapp/SCREENS.md`, `docs/whatsapp/API.md`, `docs/whatsapp/SCHEMA.md`, `docs/whatsapp/TECHNOLOGY.md`, `docs/whatsapp/JOBS.md`, `docs/whatsapp/MESSAGES.md`, `docs/whatsapp/DECISIONS.md`, `docs/whatsapp/UI.md`.

## 0. How to read this document

- Screen IDs use the prefix `SCR-W`. They are documentation keys, not API ids.
- Every screen has: loading (skeleton rows, not spinners), empty (a sentence plus the primary action), error (message + retry), success, disabled and permission rules.
- Every list is filtered and paginated on the server. No row filtering in the browser.
- Every screen is `admin`-only. A non-admin gets the existing main-set redirect, the same as any other `/admin/*` page.

## 1. Inventory

| ID | Screen | Route | API |
| --- | --- | --- | --- |
| `SCR-W-01` | Contacts | `/admin/whatsapp/contacts` | W04, W05, W06, W31, W32, W33, W34, W35 |
| `SCR-W-02` | Import wizard | `/admin/whatsapp/contacts/import` | W01, W02, W03, W31 |
| `SCR-W-03` | Templates | `/admin/whatsapp/templates` | W08, W09, W10, W11, W26, W36 |
| `SCR-W-04` | Campaigns list | `/admin/whatsapp/campaigns` | W13 |
| `SCR-W-05` | Campaign builder | `/admin/whatsapp/campaigns/new` | W12, W27, W08, W04 |
| `SCR-W-06` | Campaign detail | `/admin/whatsapp/campaigns/[id]` | W14, W15, W16, W36 |
| `SCR-W-07` | Inbox | `/admin/whatsapp/inbox` | W17, W18, W19, W20, W21, W22, W23, W28 |
| `SCR-W-08` | WhatsApp home | `/admin/whatsapp` | W23 |
| `SCR-W-09` | Settings | `/admin/whatsapp/settings` | W29, W30, W08 |

## 2. Navigation

A single **WhatsApp Marketing** toggle in the admin header switches the admin nav between the marketplace tabs and the WhatsApp tabs. It is a navigation switch only: no feature flag, no schema and no API. It is implemented in `apps/web/src/components/app-shell.tsx`.

| State | Header button | Nav shown |
| --- | --- | --- |
| Marketplace (any `/admin/*` route outside `/admin/whatsapp`) | `WhatsApp Marketing` → `/admin/whatsapp` | The existing `adminLinks` |
| WhatsApp (`/admin/whatsapp/*`) | `Back to Marketplace` → `/admin` | `whatsappMarketingLinks` |

The mode is derived from the current path, so it survives a refresh and a direct link.

| Label | Href | Badge |
| --- | --- | --- |
| Overview | `/admin/whatsapp` | — |
| Contacts | `/admin/whatsapp/contacts` | — |
| Templates | `/admin/whatsapp/templates` | count of `pending` from W23 |
| Campaigns | `/admin/whatsapp/campaigns` | — |
| Inbox | `/admin/whatsapp/inbox` | unread count from W23 |
| Settings | `/admin/whatsapp/settings` | — |

The Overview (`SCR-W-08`) links every nav row and every tile once the screen exists. `Settings` is last, below `Inbox`.

`SCR-W-08` shows a health strip above four tiles: `quality_rating`, `messaging_limit_tier`, `sends_today` and a blocked badge from W23. It then shows four tiles: contacts total, approved/pending templates, running campaigns, unread conversations. Each tile links to its screen.

## 3. `SCR-W-01` Contacts

**Layout:** a filter bar (search, searchable tag multi-select, opt-in select, suppressed select), an `Archived` view toggle, a `Manage tags` button, an `Import CSV` primary button and a table. The header shows the active or archived contact count. The archived view keeps the same filters and hides `Open` because archived detail is not available.

**Table columns:** selection checkbox, name, phone, city, tags, opt-in (pill), suppressed (pill), last activity (sorted by `last_interaction_at`, W04), row actions `Open` and `Archive`; archived rows show `Restore` instead.

**Bulk actions:** selecting any row shows a bulk bar with the selected count and `Archive selected` (or `Restore selected` in the archived view) plus `Clear selection`. Manual archive affects the selected rows only. The tag archive action in **Manage tags** is the separate path that archives every active contact with that tag (`W-D67`).

**Archive confirmation:** a sheet that requires typing the exact selected count, or the exact tag for tag mode, before `Archive contacts`. It explains that messages, conversations and campaign history are kept, that broadcasts stop, and that restore is available from the archived view. On success the list, tag counts and archived view refresh.

**Restore:** a sheet that requires 1–40 tags, existing or new, shown with removable chips and W31 suggestions. The chosen tags replace the contact's archived tags; new tags are created in `wa_tags`. Single-row restore pre-fills that contact's tags; bulk restore pre-fills only the tags shared by every selected contact, and the operator must add at least one tag. On success the archived list and tag counts refresh.

**States:**

- Loading: 8 skeleton rows.
- Empty active: “No contacts yet. Import a CSV to get started.” with `Import CSV`.
- Empty archived: “No archived contacts.” with `Back to active contacts`.
- Empty filtered: “No contacts match these filters.” with `Reset filters`.
- Error: banner with retry.
- Row action: opens a side sheet with W05 and edit fields with W06. One **Opt in to marketing** action clears a STOP after a confirmation warning; a separate **Suppress** action asks for a reason. Both use W06 (`W-D59`).

**Tag assignment:** tags appear as read-only chips in the side sheet; `Edit tags` opens an **Assign tags** dialog shared with the inbox contact panel. The dialog shows removable chips for the selected tags, searchable W31 suggestions with usage counts, an inline create option for a new tag, and a `Manage tags` link to the manage-tags modal. `Save changes` sends the full tag list to W06, is disabled while unchanged or saving, and cannot double-submit. Tags are trimmed, lower-cased and de-duplicated by the API; a failure keeps the dialog open with the API message.

**Manage tags modal:** opened by `Manage tags`. It lists tags from W31 with active contact counts, supports typing to search, and adds an **Add a tag** form backed by W33. The value is trimmed, lower-cased, 1–40 characters, and a duplicate shows the API message. `Rename` validates the same limits, refuses an unchanged name, and states that renaming to an existing tag merges them. `Delete` is allowed only when the count is 0; for an in-use tag the inline panel explains the active count, blocks deletion, and offers `Archive N contacts` (W34). Delete still asks for inline confirmation for a zero-count tag and leaves past import history unchanged. On success it refreshes the tag list and contacts, and clears or rewrites any matching active filter. On mobile the modal becomes a full-height sheet.

**Responsive:** below `lg` the table becomes stacked cards: selection checkbox + name + phone on line 1, tags on line 2, pills aligned right. The bulk bar stacks its count and actions. The side sheet, manage-tags, archive and restore sheets become full-height on mobile. Checkbox targets stay at least 44 by 44 px.

## 4. `SCR-W-02` Import wizard (3 steps + result)

1. **Upload** — drop zone or file picker. After a valid file is selected, show the selected file and a **Tags for imported contacts** field; the field opens the tag picker modal (`W-D65`). The browser checks size ≤ **5 MB**, row count ≤ **10,000** and the `.csv` extension; the server checks the rest (`W-D60`).
2. **Map columns** — shows the first 5 parsed rows. Each contact field has a select of CSV headers, and headers left unmapped can be ticked as attributes. `phone` is required.
3. **Preview** — calls W01 and shows `importable`, `duplicates_in_file`, `duplicates_existing`, `invalid`, `missing_name`, `no_opt_in` and the rejected table. Also a compact tags summary with an **Edit tags** action that opens the same modal, and an opt-in checkbox. Preview stores nothing; `Import` re-uploads the same file to W02 (`W-D31`). **At least one tag is required before entering Preview**; the step 2 `Preview import` button stays disabled with an inline message until one is selected, and removing every tag on step 3 disables `Import` (`W-D66`).

The opt-in checkbox applies to newly created contacts only. Existing phone numbers and later duplicates inside the file are skipped, never updated; missing names and invalid phones are rejected (`W-D60`). The preview explains that good rows will import and bad rows will be skipped. Selected tags apply to newly created contacts only (`W-D65`).

**Tag picker modal:** opened from the upload step and the preview step. It lists tags from W31 with contact counts, supports typing to search, allows creating a new tag, shows selected tags as removable chips, and caps the list at 40 tags. At least one tag is required by the wizard (`W-D66`). Tags are trimmed, lower-cased and deduplicated; a tag over 40 characters is a field error. On mobile the modal is a full-height sheet. The modal has `Cancel` and `Add tags` actions; `Cancel` discards unsaved changes.

Result screen: counts from W02 (`imported`, `skipped`, `invalid`), the applied `tags`, rejected rows in a scroll container, and a link to `SCR-W-01`.

**States:** steps 1 and 2 are disabled until the previous step is valid. The submit button shows a spinner and cannot fire twice. `409 IMPORT_IN_PROGRESS` shows an inline banner, not a toast.

## 5. `SCR-W-03` Templates

**Layout:** a list with status tabs (`All`, `Draft`, `Pending`, `Approved`, `Rejected`, `Disabled`) and a `New template` button that goes to the full-page builder at `/admin/whatsapp/templates/new`. `/admin/whatsapp/templates/[id]/edit` edits a draft and `/admin/whatsapp/templates/[id]/version` creates a version of an approved or rejected template. The builder is a screen, not a modal; closing it with unsaved changes asks for confirmation.

**Builder step 1:** choose category and template type. **Marketing** and **Utility** are active; **Authentication** is shown disabled with "Coming later". **Buttons** (up to 10 website, phone, copy code or quick reply buttons) and **Simple** (no buttons) are active; **Carousel** and **Pay Checkout** are disabled with "Coming later". Selecting a type reveals step 2. The type can be changed until the draft is submitted; the step 1 summary reports the current category and type.

**Builder step 2 fields:** name, language (searchable select), header (none/text + text, no placeholders, max 60), body (textarea with `{{n}}` insert buttons, 1-1024), footer (max 60, plain text), and a grouped button editor. Header **Image** and **Video** options are shown disabled with "Coming later". The first release offers **Marketing** and **Utility** creation and a text header only; media headers and authentication-template creation are deferred (`W-D68`). A marketing template shows a hint to add a `Stop Promos` quick reply (`W-D23`). Saving a draft returns to the list with a success message.

**Buttons (`W-D70`):** four fixed sections with their own counters and `Add` buttons: Website URL (0/2), Phone number (0/1), Copy code (0/1) and Quick replies (0/10), plus a total counter (0/10). Action buttons are kept before quick replies. Each card can be removed. Website URL cards choose Static or Dynamic; Dynamic appends one `{{1}}` to the end and requires an example value. The URL field hint explains that a whole-link change uses the operator's redirect endpoint, for example `https://go.example.com/{{1}}`. Phone number cards take button text and 8-20 digits with an optional leading `+`. Copy code cards take only a sample code; the label is the fixed "Copy code". Quick replies take button text. Add buttons disable at their type cap or the total cap, and inline errors use `buttons.{index}.{field}`. The preview renders each website, phone and copy-code button as its own row with a matching icon, and collapses all quick replies into one generated **See all options** row; **See all options** is not stored in the template. UTM parameters and click tracking are not template fields.

**Content warnings:** a `UTILITY` template whose body looks promotional, or any body/button URL using a link shortener, shows a compact amber warning above the preview (`W-D24`). The word and domain lists come from `SCR-W-09`. Submitting stays enabled; the warning is advice only. No placeholder is shown when there are no warnings.

**Right rail:** a sticky device preview at `xl` with **Android** / **iOS** toggles, a realistic WhatsApp shell, sample values for every variable, and a **Preview** action below `xl` that opens the same device in a full-height mobile sheet. The preview is the **recipient view**: the business message is an incoming white bubble on the left, the header shows `RBMTutorHire`, and there are no outbound delivery ticks. Android renders at `360x800` and iOS at `390x844`, scaled proportionally only when the available height is shorter; the status bar, app header and reply composer stay fixed while the conversation area scrolls. The date chip and message start at the top of the chat area, leaving space below rather than bottom-aligning as an ongoing chat would. Action buttons appear individually with type icons; quick replies collapse behind the generated **See all options** row. A **Samples** button in the preview header opens a compact, scrollable popover with one input per variable and `Fill samples`; sample values are preview-only and are not saved. Below `xl` the same control opens a bottom drawer inside the preview sheet, keeping the device visible. The preview is illustrative only and never sends a message.

**Row actions:** `Edit` (draft only, W26), `Submit to Meta` (draft only), `Sync status` (pending/rejected), `New version` (approved or rejected). An approved template is read-only in place: editing it opens a new version. Submitting that version calls Meta first; only after Meta accepts it are the old version disabled and the new one pending. If Meta rejects the new version, the old stays disabled; if the submit call fails, the old stays approved (`W-D51`). A `Disabled` row is history only: no edit, submit or sync action.

**States:** a row-level spinner on submit and sync. `502 META_*` shows the Meta message inline on that row. `409 TEMPLATE_NAME_TAKEN` is a field error on name. `409 TEMPLATE_IN_USE` shows a banner listing the campaigns that still use the old version; links to those campaigns arrive with `SCR-W-04` (`W-D68`). A template with an image/video header can be viewed but not selected for a campaign or inbox send (`W-D61`). Edit and version pages load W36 with a loader; a `404` shows a not-found notice with a way back, while other failures show an error with retry. A non-draft edit or a non-approved/rejected version shows an explanatory notice instead of the builder.

**Builder errors:** a failed save shows an error summary in the form plus the global error snackbar. The builder scrolls to and focuses the first invalid field; client-side validation uses the same reveal without a snackbar. On mobile the page itself scrolls; the device preview is not rendered inline and opens as a full-height sheet from the step 2 **Preview** button.

**Responsive:** the builder is two columns from `xl` (fields and a sticky `430px` preview rail) and stacks below it. Between `sm` and `xl`, warnings stay in the normal flow, the preview opens from the **Preview** button, and sample values live in that preview sheet. On mobile, step cards stack, the preview sheet fills the screen without a decorative bezel, and only the conversation area scrolls while the message header and composer stay fixed. Sample values open as an in-sheet drawer; Escape closes that drawer before the sheet. The action bar is a normal block at the end of the form rather than a fixed bar that could cover a focused field. The sheet closes on Escape, traps focus, returns focus to the trigger, and uses at least 44 by 44 px touch targets.

## 6. `SCR-W-04` Campaigns list

**Columns:** name, template, status pill, attempted (`sent + delivered + read + failed`, with the audience total beneath), delivered %, read %, replied %, scheduled/started at, and row actions `Copy ID`, `CSV` and `Open`.

**Filter:** a campaign-name search (`q`, case-insensitive), status select, a **Created** date range and a separate **Scheduled** date range (`W-D41`). The search and date ranges combine. Results use numbered pagination with previous/next controls. **Primary action:** `New broadcast` → `SCR-W-05`.

**Responsive:** below `lg` the table becomes stacked cards with name, template, status, attempted, delivered, read, replied, scheduled/started date, and the same copy/report/open actions. Card actions stay at least 44 by 44 px.

**Empty:** “No broadcasts yet.” with `New broadcast`.

**Blocked number:** when `is_send_blocked` is true (W23), a persistent banner explains that number quality left `GREEN` (showing `YELLOW` or `RED`), that running campaigns were paused, and that `New broadcast` is disabled until quality returns. Each paused campaign row carries a `Paused - number health` badge.

**Daily limit:** a due campaign waiting for usage headroom shows `Waiting - daily limit`; one waiting for quality shows `Waiting - number health`. A `usage_guard` pause shows `Paused - daily limit` and says it resumes after 00:00 IST; start/resume is blocked while usage is at or above 75% (`W-D50`).

## 7. `SCR-W-05` Campaign builder

One page with four sections and a sticky action bar that does not overlap fields on tablet:

1. **Template** — pick from approved text templates only. Templates with an image/video header are shown but disabled with “Media templates are not supported yet” (`W-D61`). The language follows the template.
2. **Variables** — one row per body `{{n}}`: `Fixed value` or `Contact field` (searchable select of `full_name`, `city`, `email`, attributes). Below those, one fixed-value row per dynamic URL button, labelled with the button text and `button_index`; static URL buttons do not appear. Every dynamic URL button is required, values are non-empty with no whitespace, and duplicate indices are rejected (`W-D71`). Live preview of three sample recipients.
3. **Audience** — radio: All contacts, Tag, Paste numbers, Filter. Shows `total`, `suppressed_excluded`, `non_opt_in`, `frequency_capped` and `ignored_excluded` from W27 as the audience changes. `total` is everyone matching before exclusions, and `non_opt_in` is every matched contact without opt-in (`W-D53`); the screen shows the final send count separately. If `non_opt_in > 0`, an acknowledgement checkbox is required; without it the button is disabled with an explanation.

   The last two counts mean the contact already got a marketing broadcast inside the configured marketing cap (default 48 hours), or ignored the last 5 (`W-D19`, `W-D20`, `W-D57`). They are shown as excluded, with a short explanation line, so the operator sees the real send count before submitting. There is no saved-filter entity.

   **Paste numbers:** unknown numbers are saved as contacts with `opt_in = true` (`W-D37`). The step has an optional `Tag these contacts` field; empty applies `pasted-YYYY-MM-DD-HHmm` in IST.
4. **Schedule** — `Send now` or a date-time picker (typed in IST, stored in UTC).

**Submit:** W12. On `409 TEMPLATE_NOT_APPROVED` or `409 TEMPLATE_VARIABLES_MISMATCH`, the failing section is highlighted and scrolled to. `409 SEND_BLOCKED` shows a banner and leaves the form filled, so nothing is lost.

**Usage guard:** when a running campaign pauses at 75% of the day's cap (`W-D25`), its row shows `Paused - daily limit` and explains that it resumes automatically after 00:00 IST; start or resume is blocked until then (`W-D50`). A due scheduled campaign shows `Waiting - daily limit` or `Waiting - number health` and starts by itself when safe.

**Responsive:** sections stack. The preview panel moves below the variables. The sticky bar stays at the bottom on `sm` and above.

## 8. `SCR-W-06` Campaign detail

**Header:** name, status, template, schedule, and the actions allowed for the current status (`Pause`, `Resume`, `Cancel`, `Retry failed`), plus `Refresh` and `Download report` for every status. Only allowed actions are shown; the others are left out rather than shown disabled.

**Body:** five clickable stat cards (Sent, Delivered, Read, Failed, Replied), a progress bar for `queued` remaining, a template preview loaded from W36 with variables shown as placeholders, and the recipient table with status/replied filters and `Export CSV` (W16 `format=csv`). Clicking Sent, Delivered, Read or Failed filters recipients by that status; Replied applies W16 `replied=true`. Clicking the same filter card keeps the table filtered; `Clear filter` resets it.

**Responsive:** stat cards sit two-up from `sm` and five-up from `xl`; the template preview stays within the content column, and the recipient table becomes stacked cards below `lg`.

**Permissions/limits:** `Retry failed` appears only when `failed > 0` and `retry_count = 0`. A second retry is left out, with a one-line note. `failed` is a terminal campaign status used only when every recipient failed; a partial run ends `completed` (`W-D62`).

**Live:** totals refresh every 15 seconds while `status = 'running'`. While the number is blocked (W23), the header shows the `Paused - number health` badge and the saved `paused_reason`; `Resume` is refused by the API with `409 SEND_BLOCKED` until quality is restored. At or above 75% of the daily cap, `Start`/`Resume` is refused with `409 DAILY_LIMIT_REACHED`; a `usage_guard` pause resumes after 00:00 IST (`W-D50`).

**Health strip:** `quality_rating`, `messaging_limit_tier`, `sends_today / daily_cap`, and a `Sync now` button (W25) that refreshes health on demand instead of waiting for `W-J6`. When `health_stale` is true (last check over 15 minutes ago), the strip shows “Health data may be stale” (`W-D63`).

## 9. `SCR-W-07` Inbox

**Layout:** two panes at `≥ lg` — the conversation list (320 px) and the thread. At `≥ xl` a third contact-details pane (320 px) sits beside the thread; below `xl` a `Contact` button in the thread header opens the same panel as a right-side sheet. The panel shows the contact profile, marketing opt-in, suppression state, tags, recent notes, conversation window and campaign history, with `View details`, `Edit`, `View all` notes and `Manage contact` actions that open the contacts sheet. It does not invent fields outside the contact model (for example WhatsApp user name/id, order history or a spam flag). The panel's tags `Edit` action uses the shared **Assign tags** dialog. Below `lg` the list is the page, and the thread is a full-screen route state with a back button.

**Conversation list row:** name or phone, preview, relative time, unread badge, `Window` chip (open/closed). Filter chips: All, Open, Unread, Window open, Window closed.

**Thread header:** name, phone (copy button), `suppressed` pill if applicable, window countdown as `12h 04m` updating every 30 s, and `Close`/`Reopen` (W28). Opening a thread marks it read (W21); a new reply on a closed thread reopens it automatically and marks it unread (`W-D54`).

**Message bubble:** inbound on the left with a timestamp; outbound on the right with status ticks (`sent`, `delivered`, `read`, `failed` with Meta's reason shown inline and on hover/focus). `location` shows the coordinates and a map link. A media bubble shows the file name or MIME type and status: `stored` media renders an image/sticker preview, audio player, video player or an **Open document** link from the signed `local_url`; `pending` says "Downloading"; `expired` says "Media expired"; `failed` says "Download failed" with a 44 px **Retry download** action (W22). A retry that stays failed keeps the action available; `MEDIA_EXPIRED`, `MEDIA_TOO_LARGE` and configuration errors are announced inline and through the global error region.

**Notes:** a separate panel or tab (`W-D40`), not a bubble in the message timeline. Each note shows its body, author, time and a `Delete` action with a confirmation dialog (W37); deleting refreshes the list. The panel has a note form (`body`, trimmed, 1-1000 characters) with a live counter, submit loading, a field error for an empty body and a success refresh of the notes list; notes do not appear in the message timeline.

**Composer:**

- Window open: text area and `Send`. `Enter` sends, `Shift+Enter` makes a new line. Outbound image/document is deferred (`W-D32`); there is no attach control in the first release.
- Window closed: text area disabled with “Customer-service window closed — only an approved template can be sent”, and a `Send template` button that opens the template picker.
- Template picker: approved text templates only; media templates are disabled (`W-D61`). Templates with dynamic URL buttons are hidden because W19 has no button value (`W-D71`); send those from a campaign. It shows one required input per variable (`Variable 1…n`) with a live preview, and Send stays disabled until all are filled (`W-D55`).
- Contact suppressed: composer disabled with `Contact opted out`.
- At the daily cap: campaign sending is paused, but the inbox still sends replies (`W-D44`).

**States:** loading skeleton, empty (“No conversations yet”), error with retry. `409 WINDOW_CLOSED` switches the composer to template mode with an inline notice. `502 META_SEND_FAILED` shows the Meta message under the composer and keeps the draft.

**Responsive:** at 390 px every control is at least 44 by 44. The composer sticks above the keyboard using `sticky` with `env(safe-area-inset-bottom)`. No horizontal scroll.

## 10. `SCR-W-09` Settings

**Layout:** one form in sections, with a single `Save changes` action.

- **Templates:** searchable selects for the approved UTILITY template used for STOP and for START acknowledgements.
- **Opt-out and opt-in words:** editable tag lists with defaults `STOP`, `UNSUBSCRIBE` and `START`. Matching is the whole trimmed message, case-insensitive, without stripping punctuation; an empty list is rejected (`W-D59`).
- **Content warnings:** editable tag lists for promotional words and short-link domains (W29). Empty means no warning.
- **Sending limits:** rate per second, burst, drip interval (1000–30000 ms, default 3000), window hours (1–168, default 24), same-number gap, marketing cap hours (1–168, default 48), warm-up day 1/day 2/mid caps, warm-up start date. There is no batch-size field (`W-D58`).
- **Meta configuration:** phone number id, WABA id, access token, app secret, verify token and Graph version. Token, secret and verify token are password-style inputs that show only `configured` and a masked suffix after saving.

**States:** loading skeleton, success toast after save, `400 VALIDATION_ERROR` with field errors, `role="alert"` for a failed save. Credentials are never rendered in full (`W-D39`). A blank credential falls back to env.

**Responsive:** sections stack; the save bar stays reachable without covering fields.

## 11. Cross-screen rules

- Actions that send ask for confirmation only when they are bulk actions (retry, cancel, import commit). Single sends do not.
- Errors are announced through the existing error region (`role="alert"`).
- Dates render in IST (`Asia/Kolkata`); storage is UTC.
- Every numeric badge uses `tabular-nums`.
- No screen added here appears for a teacher or school role.

## 12. Gaps

| Gap | Handling |
| --- | --- |
| No real-time websocket in scope | The inbox polls W18 every 10 s while the tab is visible. Campaign detail polls W14 every 15 s while running. Revisit if polling is not enough. |
| Media upload for outbound images | Deferred for the first release (`W-D32`). Inbound media is still fetched and shown. |

## 13. Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.4 | 2026-12-11 | Added W24/W25 health strip, paused badges, `MEDIA_TOO_LARGE` copy and campaign retry limits. |
| v1.5 | 2026-12-11 | Gap-closing pass: 9th screen Settings (`SCR-W-09`), draft edit and new-version actions, separate notes panel, deferred outbound media, campaign audience preview (`W27`), pasted-number opt-in and tagging, separate created/scheduled campaign date filters and thread close/reopen (`W28`). |
| v1.7 | 2026-12-12 | Import tag picker on upload and preview, W31 suggestions, import result tags. |
| v1.8 | 2026-12-12 | Searchable tag filter, Manage tags modal (W32), required import tag before Preview, and inline merge/delete confirmation. |
| v1.9 | 2026-12-12 | Contacts multi-select, archive/restore sheets (W34/W35), archived view, in-use tag block with archive action, and add-tag form (W33). |
| v1.10 | 2026-12-12 | Recorded the first template release scope: Marketing/Utility creation and text-only headers, with image/video and authentication creation deferred (`W-D68`). |
| v1.11 | 2026-12-12 | Moved the template builder to full-page `/new`, `/[id]/edit` and `/[id]/version` routes, added the two-step category/type flow and disabled reference options, and documented W36 loading and error states. |
| v1.12 | 2026-12-12 | Clarified builder save errors focus the first invalid field, `404` template loads are distinct from retryable errors, and mobile builder pages scroll without a nested preview scroller. |
| v1.13 | 2026-12-12 | Expanded the button builder to website URL, phone number, copy code and quick replies: 10 total, grouped sections with counters, dynamic URL sample, and the campaign-level UTM/click-tracking note (`W-D70`). |
| v1.14 | 2026-12-12 | Replaced the inline bubble with an Interakt-style device preview: Android/iOS toggle, sticky `xl` rail, full-height mobile preview sheet, compact warnings above and sample values below. |
| v1.15 | 2026-12-12 | Made the preview recipient-facing: incoming white bubble on the left, real `360x800` / `390x844` device sizes, a `430px` desktop rail, proportional height scaling, and a fixed header/composer with only the conversation scrolling. |
| v1.16 | 2026-12-12 | Top-aligned the preview message and date chip so the full template and buttons are visible without an empty gap above them. |
| v1.17 | 2026-12-13 | Moved sample values into the preview: a header `Samples` popover on desktop and an in-sheet drawer on smaller screens, with a two-column form and `Fill samples`. |
| v1.18 | 2026-12-13 | Added W-D71 dynamic URL-button rows to the campaign builder Variables section, with required fixed values and duplicate-index rejection. |
| v1.19 | 2026-12-13 | Campaign list gains name search, attempted/read/replied performance columns, numbered pagination and copy/report/open row actions. Campaign detail gains clickable stat cards, W36 template preview, replied filtering, and refresh/download actions. |
| v1.20 | 2026-12-13 | Documented the inbox notes form (W20) and stored-media rendering with the failed-download retry action (W22). |
| v1.21 | 2026-12-13 | Clarified that the inbox template picker hides templates with dynamic URL buttons; they are sent from a campaign. |
| v1.22 | 2026-12-13 | Added the inbox contact-details pane/sheet with profile, tags, notes, conversation window and campaign history. |
| v1.23 | 2026-12-13 | Replaced the comma-separated contact tag input with read-only chips and a shared **Assign tags** dialog, also used by the inbox contact panel; it links to **Manage tags** and saves with W06. |
| v1.24 | 2026-12-13 | Added the per-note delete action with confirmation (W37) to the inbox notes panel. |
| v1.6 | 2026-12-11 | Final pre-implementation pass: merged contact opt-in action, partial-import preview and result, template-in-use and media-template blocks, waiting/daily-limit badges, audience total definitions, failed campaign, closed-thread reopen and read-on-open, template variable inputs, opt-out/opt-in words, no batch-size field, and health-stale notice. |

