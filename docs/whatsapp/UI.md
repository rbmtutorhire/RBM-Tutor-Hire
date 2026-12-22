# WhatsApp Broadcast Module — UI Notes

| Item | Details |
| --- | --- |
| Document | `docs/whatsapp/UI.md` v1.10 |
| Status | v1.10 (2026-12-22) |
| Inherits | `docs/UI_DESIGN.md` §2.8 (responsive) and §8 (tables, sheets, sticky bars). Where this file is silent, `UI_DESIGN.md` wins. |

**One line:** these are admin screens and work first on desktop. The inbox is fully usable at 390 px, because the operator answers from a phone.

## Doc set

Siblings in this module: `docs/whatsapp/README.md`, `docs/whatsapp/PRD.md`, `docs/whatsapp/SCREENS.md`, `docs/whatsapp/API.md`, `docs/whatsapp/SCHEMA.md`, `docs/whatsapp/TECHNOLOGY.md`, `docs/whatsapp/JOBS.md`, `docs/whatsapp/MESSAGES.md`, `docs/whatsapp/DECISIONS.md`, `docs/whatsapp/UI.md`.

## 1. Reuse before creating

Use the existing primitives in `apps/web/src/components/` (`button`, `logo`, form fields, error region, app shell) and the patterns in `apps/web/src/app/admin/teachers/page.tsx` (filter bar + table + side sheet). Create a new component only for the WhatsApp bubble, the window countdown and the campaign stat card.

## 2. Layout

| Screen | Desktop (≥ lg) | Tablet (768–1023) | Phone (360–767) |
| --- | --- | --- | --- |
| Contacts | Filter bar, archived toggle, table with checkbox column | Filter bar wraps to two rows + table | Stacked cards with checkboxes, filters in a sheet |
| Import wizard | Two columns (steps, preview) | One column, preview below | One column, full-height sheet per step |
| Templates | List + right-rail preview | List, preview in a sheet opened per row | List only; preview via row tap |
| Campaign builder | Sections + sticky preview rail | Sections, preview collapsible | Sections stacked, sticky action bar at the bottom |
| Campaign detail | Five stat cards + recipient table | Stat cards 2 per row + table scroll container | Stat cards 2 per row, recipient rows as cards |
| Inbox | Two panes: list 320 px + thread | List 280 px + thread | One pane at a time; thread is a full route state |

## 3. Specific elements

**Admin header and navigation**

- In WhatsApp Marketing the wordmark links to `/admin/whatsapp` (Overview). Email, `Back to Marketplace` and `Sign out` live in the account menu at every width; the non-marketing headers keep their direct controls.
- Account and (when scoped) Audience selectors sit inline from `sm`, on their own row between `sm` and `lg` and in the top row from `lg`. Below `sm` a single compact context button shows the current values and opens the same searchable selectors in a full-height sheet.
- The context sheet traps focus, locks page scroll, closes on Escape, overlay click or reaching `sm`, and restores focus to the trigger. The account menu closes on Escape or outside click without trapping focus.
- The navigation row scrolls horizontally when links do not fit, auto-reveals and centres the active link, marks it with an amber underline, and shows edge fades only in directions with hidden links. All header controls keep 44 by 44 px targets.

**Overview**

- The health strip is the single place for quality, messaging limit, sends today, status, daily usage, last check and sync. Labels use sentence case. Timestamps format in the selected account's timezone. Sending-blocked guidance appears inside the strip, not in a duplicate banner.
- Metric tiles are compact horizontal rows below `sm` (icon, value, label/detail and chevron), a two-column card grid from `sm` through `lg`, and four columns from `xl`. Pending template review is emphasized in text when above zero. The unread tile distinguishes unread conversations from how many have an open service window.
- Audience breakdown cards show three labelled stats (Contacts, Running campaigns, Unread) with tabular numerals, an `Inactive` badge where applicable and a chevron. They remain links to Contacts for that audience, preserving both `account` and `audience` in the URL.
- Audience-scoped query cache keys include both the selected account and selected audience, so visiting one audience through a breakdown link and then another never reuses the first audience's cached lists. Account-level summary, number-health and settings queries stay keyed by account only.
- Loading skeletons cover the health strip, four metric tiles and the audience breakdown card. Do not add an extra workspace information card or a new primary CTA to Overview.

**WhatsApp message bubbles and inbox chrome**

- Use WhatsApp's chat look for inbox threads: `#EFEAE2` chat background with a subtle white dot pattern, incoming bubbles on the left in white, outgoing bubbles on the right in `#D9FDD3`, 7.5 px radius with a small 2 px top tail and a light `rgba(11,20,26,0.13)` shadow. Message text is 12 px with 17 px line height in `#111B21`; bubbles use compact padding and full-width CTA buttons use 12 px labels while keeping a 44 px target.
- Template CTA buttons sit below the body as full-width rounded white cards with a light border, shadow, centered `#027EB5` label and type icon. Media corners follow the bubble radius.
- Timestamp and status ticks use a muted 10 px `#5B6B73` line aligned right. Date chips use compact 10 px text. Ticks: `sent` one check, `delivered` two checks, `read` two checks in `#53BDEB`, `failed` a red exclamation. The error text shows on focus/hover and in a visible line for screen readers.
- The thread header and composer bar use `#F0F2F5`; the contact avatar uses `#DFE5E7` with `#3B4A54` initials. Selected conversation rows use the header grey, and unread badges use `#008069` with white text for contrast.
- The reply composer is a white pill-shaped field with `#008069` rounded send buttons and white text (never icon-only). Template fields and preview sit as white cards on `#F0F2F5`.
- Inbox updates are silent: W41 SSE invalidations refresh lists, badges and the open thread without toasts, skeleton flashes, scroll jumps or moving focus. Polling fallback stays invisible; the connection state is not shown as a banner or badge because the screen stays usable while reconnecting.

**Window countdown**

- Text `12h 04m` with `tabular-nums`. It turns amber under 2 hours and red with a lock icon at zero.
- Announced politely (`aria-live="polite"`) only when it turns amber or red, not every 30 seconds.

**Campaign stat cards**

- Five cards: Sent, Delivered, Read, Failed, Replied. Each shows a percentage under the count. Failed is red when greater than zero.

**CSV import**

- Drop zone reachable by keyboard, with a labelled file input. Accepts `.csv` only. The file size and the 5 MB / 10,000-row limit are shown before upload.
- Rejected rows sit in a scroll container with a sticky header, 200 px max height. Each row has a `Copy` button.
- At least one tag is required before Preview; the disabled Preview button keeps an inline explanation visible.

**Manage tags**

- The Contacts screen opens a searchable tag list in a sheet, with an **Add a tag** form at the top (1–40 characters, lower-cased, duplicate message). Rename and Delete are visible row actions. Show the active contact count, and state that a rename to an existing tag merges them and that import history is unchanged.
- A tag with active contacts cannot be deleted: the inline panel explains the count, disables delete, and offers `Archive N contacts`. A zero-count tag deletes after inline confirmation.
- Use plain copy: “Rename: if the new name already exists, both tags become one. Delete: removes the tag from all contacts. Past imports still show the original tags.”

**Archive and restore**

- Selecting rows shows an inline bulk bar with the count, `Archive selected` (or `Restore selected` in the archived view) and `Clear selection`. The bar wraps below the filters on small screens; it is not sticky over form fields.
- Archive confirmation is a full-height sheet on mobile and requires typing the exact count or tag. The destructive action uses the danger variant; the copy states that history is kept and the action is reversible.
- Restore uses the same tag picker as import, with removable chips and suggestions. At least one tag is required. Single restore pre-fills that contact's tags; bulk restore pre-fills only tags shared by every selected contact.
- Archived rows show `Restore` and no `Open`. The empty archived state offers `Back to active contacts`.

**Paused and waiting banner**

- A single amber bar above the campaign header: `Paused - number health`, `Paused - daily limit`, `Waiting - number health` or `Waiting - daily limit` (`W-D18`, `W-D25`, `W-D50`). A quality pause offers `Open settings`; a daily-limit pause states that it resumes after 00:00 IST and offers no Resume; a waiting campaign states that it starts automatically. It is the only element that uses the amber surface.

**Template variable inputs**

- One input per variable, stacked, with a `Variable 1`, `Variable 2` label and a 44 px touch target. The preview updates as the agent types. Send is disabled until every input has a value (`W-D55`).

**Content warning**

- The template builder warning (`W-D24`) is an amber inline note above the bubble preview, with an `aria-describedby` link from the body field. Never a toast, never blocking.

## 4. Accessibility and interaction

- Every icon button has an `aria-label`. The send button is not icon-only.
- Focus order in the inbox: list → thread header → messages → composer. New inbound messages are announced with `aria-live="polite"` when the thread is open.
- Touch targets are at least 44 by 44 px on the inbox, the import wizard, and the Contacts selection checkboxes.
- The composer sticky bar uses `env(safe-area-inset-bottom)` and never covers the last message. The thread scrolls with padding equal to the bar height.
- Colour is never the only signal: status uses text plus colour, and pills carry a label.

## 5. Loading, empty and error

- Lists show skeleton rows the same height as real rows, so nothing shifts.
- Empty states name the action: “Import a CSV”, “Create a template”, “New broadcast”, “Back to active contacts”.
- Errors render in the existing `role="alert"` region, keep the user's input, and offer `Retry` where repeating the action is safe.
- Submit buttons disable and show a spinner while a request is in flight, so a second click cannot fire.

## 6. Checks before calling any screen done

360, 390, 768, 1024 and 1440 px, plus 200% zoom, with no horizontal scroll on the inbox or Contacts at 360 px.
