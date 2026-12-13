# WhatsApp Broadcast Module — UI Notes

| Item | Details |
| --- | --- |
| Document | `docs/whatsapp/UI.md` v1.4 |
| Status | v1.4 (2026-12-12) |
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

**WhatsApp bubble preview**

- Background `#E7FFDB` for outbound, white for inbound. Rounded 8 px with a 2 px tail on the top corner.
- Timestamp and status ticks in a muted 11 px line, aligned right.
- Ticks: `sent` one check, `delivered` two checks, `read` two checks in blue, `failed` a red exclamation. The error text shows on focus/hover and in a visible line for screen readers.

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
