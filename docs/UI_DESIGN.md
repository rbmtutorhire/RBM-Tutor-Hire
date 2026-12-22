# UI Design Specification

Version: Final v1.8 (2026-12-22)

| Field | Value |
| --- | --- |
| Status | Final v1.8. This document owns the Phase 1 visual system, design tokens, component rules, layout patterns and interaction standards. |
| Scope | Light-mode English UI for the public, auth, teacher, school and admin surfaces defined in `docs/SCREENS.md`. |
| One line | Modern edtech navy and amber, spacious for teachers, compact for admin, accessible by default, and honest about missing product surfaces. |
| Authority | `docs/SCREENS.md` owns screen inventory and states. `docs/API.md` owns routes and data. `docs/PERMISSIONS.md` owns role projections. This document owns visual and interaction design. |
| Derived from | `docs/SCREENS.md` v1.7; `docs/TECHNOLOGY.md` v1.0; `docs/API.md` 125 endpoint ids; `docs/PERMISSIONS.md` v1.7; `docs/MESSAGES.md` v1.4; `docs/PIPELINE.md` v1.2; `docs/PRD.md` v1.5; `docs/SCHEMA.md` v1.6; `docs/DECISIONS.md` v1.6. |

## 0. How to use this document

### 0.1 Authority

1. `docs/SCREENS.md` owns what screens exist, who can open them and which states they must handle.
2. `docs/API.md` owns data, routes, errors and field limits.
3. `docs/PERMISSIONS.md` owns what each role may see.
4. `docs/MESSAGES.md` owns notification content. This document owns application UI copy patterns, not message templates.
5. `docs/TECHNOLOGY.md` owns Next.js, Tailwind CSS, shadcn/ui, TanStack Query, React Hook Form and Zod.
6. This document owns palette, type, spacing, components, layout, motion and accessibility.
7. A visual choice must not override a permission, state or API rule.
8. A component must not imply an action that has no route.
9. `docs/UI_DESIGN.md` is the design authority. The sketch files are non-authoritative.
10. `SYSTEM_ARCHITECTURE.md` v1.1 is superseded and is never a design source.

### 0.2 Design decisions fixed by this version

| Decision | Value |
| --- | --- |
| Visual direction | Modern edtech: trustworthy navy base with warm amber CTAs |
| Primary color | Deep navy `#123B66` |
| Accent / CTA | Warm amber `#F59E0B` with navy `#0F172A` text |
| Typography | Inter body and UI with Source Serif 4 display headings |
| Brand assets | Placeholder wordmark and monogram; no supplied logo |
| Theme | Light first; dark mode deferred behind tokens |
| Language | English only |
| Density | Spacious teacher, compact school and admin |
| Motion | Subtle, short, optional under reduced-motion |
| Accessibility | WCAG 2.1 AA minimum |
| Component base | Tailwind CSS and shadcn/ui |
| Icon style | Lucide outline icons |
| Currency display | INR with tabular numerals |
| Timezone | Asia/Kolkata |

### 0.3 What this document is not

- Not a screen inventory. See `docs/SCREENS.md`.
- Not a brand book with supplied logo files.
- Not a marketing site design.
- Not a dark-mode specification. Light mode ships first; tokens are structured so dark mode can be added later without redesigning components.
- Not a localization plan.
- Not an email template design.
- Not a PDF invoice design.
- Not a replacement for accessibility testing with real users.

## 1. Brand and visual direction

### 1.1 Character

- Modern, optimistic and human without losing credibility.
- Education and recruitment appropriate, not corporate-finance cold.
- Trust comes from clarity, consistency and honest states, not decoration.
- Teacher surfaces feel encouraging, warm and uncluttered.
- School surfaces feel efficient and professional.
- Admin surfaces feel dense, precise and audit-friendly.
- Rounded geometry, warm amber highlights and simple illustrations are allowed.
- No neon, glassmorphism, heavy decorative gradients, hype language or mascot-led UI.

### 1.2 Placeholder brand

| Element | Rule |
| --- | --- |
| Product name | `RBMTutorHire` |
| Wordmark | Text wordmark in navy, Source Serif 4, weight 600, tight tracking |
| Monogram | Rounded square, navy background, white `R`, amber dot optional |
| Clear space | At least the height of the `R` on all sides |
| Minimum size | 96 pixels wide for wordmark, 24 pixels for monogram |
| Asset status | Placeholder until real assets are supplied |

Do not stretch, recolor or add effects to a future supplied logo. Replace the placeholder in one place.

### 1.3 Palette intent

- Navy carries authority, navigation, links and secondary brand emphasis.
- Amber carries the primary CTA, active highlights and progress.
- Neutral surfaces keep dense screens readable.
- Status colors are reserved for status, not decoration.
- Amber is never the only signal of an action or state; pair it with text or an icon.
- Amber CTA fills use navy text; never place white text on amber.
- No large saturated color fields behind long text.

## 2. Design tokens

### 2.1 Color tokens

| Token | Value | Usage |
| --- | --- | --- |
| `color.bg.canvas` | `#F8FAFC` | App background |
| `color.bg.surface` | `#FFFFFF` | Cards, tables, panels |
| `color.bg.subtle` | `#F1F5F9` | Secondary panels, hover rows |
| `color.bg.inverse` | `#0F172A` | Rare dark panels, tooltips |
| `color.text.primary` | `#0F172A` | Primary text |
| `color.text.secondary` | `#475569` | Supporting text |
| `color.text.muted` | `#64748B` | Captions, metadata |
| `color.text.inverse` | `#FFFFFF` | Text on navy or dark |
| `color.border.default` | `#E2E8F0` | Default borders |
| `color.border.strong` | `#CBD5E1` | Inputs, dividers needing emphasis |
| `color.primary` | `#123B66` | Navigation, links, secondary buttons, key headings |
| `color.primary.hover` | `#0E2F52` | Primary hover |
| `color.primary.soft` | `#EAF2FA` | Selected nav, primary tint |
| `color.accent` | `#F59E0B` | Primary CTA fill, active highlights, progress |
| `color.accent.hover` | `#D97706` | Accent hover and pressed fill |
| `color.accent.soft` | `#FEF3C7` | Highlight tint, selected rows, accent surfaces |
| `color.accent.text` | `#92400E` | Amber text on light surfaces |
| `color.accent.contrast` | `#0F172A` | Text and icons on amber fills |
| `color.success` | `#15803D` | Success text and icons |
| `color.success.soft` | `#F0FDF4` | Success surface |
| `color.warning` | `#C2410C` | Warning text and icons |
| `color.warning.soft` | `#FFF7ED` | Warning surface |
| `color.danger` | `#B91C1C` | Destructive actions and errors |
| `color.danger.hover` | `#991B1B` | Destructive hover |
| `color.danger.soft` | `#FEF2F2` | Error surface |
| `color.info` | `#1D4ED8` | Informational text and icons |
| `color.info.soft` | `#EFF6FF` | Informational surface |
| `color.focus` | `#B45309` | Focus ring on light surfaces |
| `color.disabled.bg` | `#E2E8F0` | Disabled control background |
| `color.disabled.text` | `#64748B` | Disabled control text |

Rules:

- Use `color.accent` for the main CTA on a screen, with `color.accent.contrast` text.
- Use `color.primary` for navigation, links, secondary actions and brand emphasis.
- Use `color.focus` for the visible focus ring; on navy surfaces use a white ring.
- Links are navy and underlined; hover darkens the navy rather than switching hue.
- Never use danger color for non-destructive emphasis.
- Never use success color for neutral completion.
- Verify every text and background pair with an accessibility contrast checker before release.
- Disabled controls must still meet non-text contrast where they remain perceivable.

Checked pairs: `color.accent` with `color.accent.contrast` is 8.3:1; `color.accent.hover` with `color.accent.contrast` is 5.6:1; `color.accent.text` on white is 7.1:1; `color.focus` on white is 5.0:1. White text on `color.accent` is 2.15:1 and is prohibited.

### 2.2 Neutral scale

| Step | Value |
| --- | --- |
| 50 | `#F8FAFC` |
| 100 | `#F1F5F9` |
| 200 | `#E2E8F0` |
| 300 | `#CBD5E1` |
| 400 | `#94A3B8` |
| 500 | `#64748B` |
| 600 | `#475569` |
| 700 | `#334155` |
| 800 | `#1E293B` |
| 900 | `#0F172A` |
| 950 | `#020617` |

### 2.3 Typography

Display family: `Source Serif 4`, with `Georgia` and serif fallback.
Primary family: `Inter`, with system sans fallback.

Use Source Serif 4 for display and page titles only. Use Inter for section titles, card titles, body, controls, tables and badges.

| Role | Family | Size | Line height | Weight |
| --- | --- | --- | --- | --- |
| Display | Source Serif 4 | 40 | 48 | 600 |
| Page title | Source Serif 4 | 32 | 40 | 600 |
| Section title | Inter | 24 | 32 | 600 |
| Card title | Inter | 20 | 28 | 600 |
| Body large | Inter | 18 | 28 | 400 |
| Body | Inter | 16 | 24 | 400 |
| Body strong | Inter | 16 | 24 | 600 |
| Small | Inter | 14 | 20 | 400 |
| Small strong | Inter | 14 | 20 | 600 |
| Caption | Inter | 12 | 16 | 500 |
| Code | Monospace | 13 | 20 | 500 |

Rules:

- Page titles use sentence case.
- Do not mix serif into controls, tables, badges or long body copy.
- Teacher mobile page titles drop to 28 over 36 at 360 pixels.
- Numeric money and counts use tabular numerals.
- Short codes use a monospace stack and letter spacing of 0.08em.
- Never use all caps for long labels.
- Minimum body size is 16 on teacher surfaces.
- Minimum caption size is 12 and never used for critical instructions.

### 2.4 Spacing

Base unit is 4 pixels.

| Token | Value |
| --- | --- |
| `space.1` | 4 |
| `space.2` | 8 |
| `space.3` | 12 |
| `space.4` | 16 |
| `space.5` | 20 |
| `space.6` | 24 |
| `space.8` | 32 |
| `space.10` | 40 |
| `space.12` | 48 |
| `space.16` | 64 |

Use 16 to 24 for card padding, 24 to 32 between page sections, and 12 to 16 between form fields.

### 2.5 Radius and borders

| Token | Value | Usage |
| --- | --- | --- |
| `radius.sm` | 6 | Inputs, small controls |
| `radius.md` | 10 | Cards, panels |
| `radius.lg` | 14 | Modals, large cards |
| `radius.xl` | 20 | Feature surfaces |
| `radius.full` | 999 | Pills, avatars |

Borders are 1 pixel. Use `color.border.default` for structure and `color.border.strong` for focused or emphasized controls. Do not use heavy outlines as decoration.

### 2.6 Elevation

| Token | Value | Usage |
| --- | --- | --- |
| `shadow.sm` | `0 1px 2px rgba(15, 23, 42, 0.06)` | Cards, dropdowns |
| `shadow.md` | `0 8px 24px rgba(15, 23, 42, 0.10)` | Modals, popovers |
| `shadow.none` | `none` | Dense tables, flat panels |

Prefer borders over shadows. Do not stack multiple shadows.

### 2.7 Layout

| Token | Value |
| --- | --- |
| Sidebar width | 248 |
| Top bar height | 64 |
| Teacher content max width | 720 |
| School content max width | 1200 |
| Admin content max width | 1440 |
| Page gutter mobile | 16 |
| Page gutter tablet | 24 |
| Page gutter desktop | 32 |

### 2.8 Breakpoints

| Name | Min width |
| --- | --- |
| `sm` | 640 |
| `md` | 768 |
| `lg` | 1024 |
| `xl` | 1280 |
| `2xl` | 1536 |

Teacher is mobile-first. School and admin are desktop-first but must remain usable at tablet width.

### 2.9 Motion

| Token | Value |
| --- | --- |
| `motion.fast` | 120ms |
| `motion.base` | 180ms |
| `motion.slow` | 240ms |
| `ease.standard` | ease-out |

Rules:

- Use motion for state change, not decoration.
- Do not animate page entry on every navigation.
- Do not animate money values.
- Respect `prefers-reduced-motion`.
- No parallax, bounce, confetti or looping animation.

### 2.10 Focus

- Focus ring is 2 pixels of `color.focus` with a 2-pixel offset.
- Focus must be visible on mouse, keyboard and touch.
- Never remove the browser focus outline without a replacement.
- Focus order follows visual order.
- Modal focus is trapped until closed; focus returns to the trigger.

## 3. Layout and navigation

### 3.1 Public and auth

- Centered single-column card, max width 440.
- Wordmark at top.
- One primary action per screen.
- No app navigation before a local user exists.
- Auth screens use the API's generic responses and do not expose whether an email exists on login, resend-verification or forgot-password.

### 3.2 Teacher shell

- Top app bar with wordmark, page title and notification entry.
- Bottom navigation with Home, Requests, Interviews, Jobs and More.
- More opens a sheet with Commissions, Invoices, Profile, Onboarding status, Documents, Agreement and Notifications.
- Content max width 720.
- Primary actions sit in a sticky bottom action bar when the page has one main action.
- Cards are full width with 16-pixel gutters.
- No sidebar on mobile.
- At tablet and above, the bottom navigation may become a top navigation, but the mobile layout remains the reference.

### 3.3 School shell

- Left sidebar 248 pixels with Dashboard, Requirements, Profile and Notifications.
- Top bar with school name, verification or blocked badge and account menu.
- Content max width 1200.
- Tables and pipeline boards are the primary surfaces.
- Sidebar collapses to a sheet below 1024 pixels.
- No money navigation.

### 3.4 Admin shell

- Left sidebar 248 pixels with Dashboard, Approvals, Teachers, Schools, Requirements, Pipeline, Commissions, Invoices, Content and Notifications.
- Approvals contains the pending teacher queue and the onboarding funnel.
- Content contains Templates, Master data and Terms.
- Top bar with environment badge, search where supported and account menu.
- Content max width 1440.
- Dense tables use 44-pixel rows and 12-pixel cell padding.
- Sidebar collapses to a sheet below 1024 pixels.
- The WhatsApp Marketing header maps its wordmark to `/admin/whatsapp`, keeps account and scoped audience selectors inline from `sm` (own row through `md`, top row from `lg`) and uses a compact context sheet below `sm`. Email, `Back to Marketplace` and `Sign out` sit in the account menu at every width.
- Horizontal navigation may scroll; it auto-reveals the active link with an amber underline and shows edge fades only in directions with hidden links. All header controls remain at least 44 by 44 pixels.

### 3.5 Page anatomy

1. Breadcrumb or back link where a detail page needs it.
2. Page title and short description.
3. Primary action at the title row on desktop.
4. Status banner if the account or resource is constrained.
5. Summary cards or filters.
6. Main content.
7. Pagination or load more.

### 3.6 Privacy in layout

- A locked school name renders as “School hidden until joined,” not as a blurred real name.
- A school candidate card never reserves space for phone or email.
- A teacher money card never shows a school-side payer surface.
- An admin-only field is absent from school and teacher DOM, not merely visually hidden.
- Do not place sensitive values in page titles, document titles or browser history.

## 4. Core components

### 4.1 Buttons

| Variant | Use |
| --- | --- |
| Primary | One main action per screen |
| Secondary | Supporting action |
| Ghost | Low-emphasis action |
| Danger | Destructive confirmation |
| Link | Inline navigation |

Sizes: small 32, medium 40, large 48. Teacher touch targets are at least 44 by 44.

Rules:

- Sentence case labels.
- Verb-first labels: “Send request,” “Mark joined,” “Save profile.”
- Loading state keeps the label width and disables repeat clicks.
- Disabled buttons explain why nearby.
- Destructive actions use a confirmation dialog with the object named.
- No icon-only button without an accessible label and tooltip.

### 4.2 Inputs and forms

- Labels sit above inputs.
- Placeholders are examples, never labels.
- Required fields are marked in text, not only with color.
- Help text sits below the label or field.
- Errors sit below the field and are announced.
- On a validation or save failure, scroll the first inline error message (or the error summary when no field error exists) into view with smooth scrolling; do not leave the user at the submit button while the error is off-screen.
- Error summary appears at the top of long forms.
- Inputs are 40 pixels high on desktop and 48 on teacher mobile.
- Use `inputmode` and `autocomplete` correctly.
- Do not use a toast as the only validation feedback.
- Do not disable submit silently; show the unmet gate.

### 4.3 OTP input

- Six single-character boxes.
- Numeric keyboard on mobile.
- Paste fills all boxes.
- Auto-advance and backspace behavior are predictable.
- 48 by 56 pixel boxes on mobile.
- Resend shows a countdown and is disabled until the cooldown ends.
- Never render the OTP in a URL, title or notification history.
- Error text does not repeat the code.

### 4.4 Cards

Teacher request card:

- Status badge.
- Subject and class.
- District.
- Salary range.
- Expiry countdown.
- Short code.
- Primary action “View request.”
- No school identity before joined.

School candidate card:

- Photo or initials.
- Name.
- Subjects and classes.
- Experience.
- Expected salary.
- Verification badge.
- Stage badge.
- Primary action “Open candidate.”
- No contact, documents, strikes or money.

Admin compact card:

- Name and role.
- Key status.
- Last updated or created date.
- One primary action.
- Dense metadata with 12-pixel captions.

### 4.5 Tables

- Header row is sticky where the table scrolls.
- Header text is 12 or 14 pixels, strong, sentence case.
- Row height is 44 compact and 52 comfortable.
- Numeric columns are right aligned and use tabular numerals.
- Status is a badge with text.
- Actions are in a trailing menu or a clear link.
- Do not hide critical actions behind hover.
- Provide a caption or accessible name.
- On mobile, convert to stacked cards or allow horizontal scroll with a visible affordance.
- Do not use zebra striping as the only row separator.

### 4.6 Tabs

- Used for school pipeline stages and admin content sections.
- Active tab uses navy text and a 2-pixel amber underline.
- Counts appear as neutral pills.
- Keyboard arrow navigation is supported.
- Tabs must not hide a required empty state.
- Client-side tabs must state when a filter is applied.

### 4.7 Badges and status

| Family | Usage |
| --- | --- |
| Neutral | `sourced`, `interview_completed`, `expired` |
| Info | `sent` |
| Highlight | `interested`, `selected` |
| Primary | `sent_to_school` |
| Warning | `interview_scheduled`, pending approval |
| Success | `final_selected`, `joined`, approved |
| Danger | `rejected`, blocked, banned |

Every badge has text. Never use color alone. Pipeline badges use the same labels as `docs/SCREENS.md`.

### 4.8 Banners

- Info banner for neutral guidance.
- Warning banner for pending or blocked state.
- Danger banner for rejected, suspended or failed state.
- Success banner for a completed action, used sparingly.
- Banner includes a title, one sentence and an optional action.
- Blocked school banner is persistent across school screens.
- Do not use a banner for field-level validation.

### 4.9 Modals and sheets

- Modal max width 480 for confirmations and 640 for forms.
- Mobile forms become full-height sheets.
- Title names the action and object.
- Destructive confirmation requires an explicit verb.
- Close on Escape and backdrop click unless a form has unsaved changes.
- Focus is trapped and restored.
- Do not nest modals.
- Interview and joined forms may be modals on desktop and sheets on mobile.

### 4.10 Toasts

- Success toast after a confirmed write.
- Error toast only for global errors; field errors stay inline.
- 4 seconds for success, persistent until dismissed for critical failure.
- One toast at a time.
- Toast text includes the object and result.
- Do not use a toast for a state that needs a decision.

### 4.11 Empty states

- Simple line icon or placeholder illustration.
- Short title.
- One sentence explaining why the list is empty.
- One primary action where a valid next step exists.
- No fake data and no disabled action that implies a missing feature.

### 4.12 Loading states

- Skeleton rows match final row height.
- No spinner-only full-page load after the shell is ready.
- Buttons show an inline spinner and keep width.
- Do not show zero counts during first load.
- Do not shift layout when data arrives.

### 4.13 Pagination

- Default page size 20; admin tables may use 50.
- Show range and total when known.
- Preserve filters in the URL.
- Mobile lists may use “Load more” instead of numbered pages.
- Do not use infinite scroll for admin audit tables.

### 4.14 Upload

- Drag and drop on desktop; camera or file picker on mobile.
- Show file name, size and type.
- Progress per file.
- Cancel and retry.
- Validate type and size before requesting a presigned URL.
- Photo: JPG/PNG, 5 MB. Resume: PDF, 10 MB. Certificate: PDF/JPG/PNG, 10 MB.
- Show a short-lived preview after upload for teacher and admin.
- Preview opens from the API presign route; never cache, log or persist the URL.
- No download action exists for teacher, admin or school.
- Replacing a current document keeps history but shows only the current row.
- Failed upload keeps the form state and offers retry; never silently drop the file.

### 4.15 Timeline

- Used for stage history.
- Vertical line with neutral dots; current stage uses amber.
- Date and label per item.
- Missing timestamps show no time, not a fabricated time.
- Label “Stage history,” not “Audit log.”
- No implied completeness.

### 4.16 Kanban

- Admin only.
- Eleven columns in the order defined by `docs/SCREENS.md`.
- Horizontal scroll with a visible scrollbar and sticky column headers.
- Cards are compact and open a detail panel.
- No drag and drop; status changes go through the explicit resync action.
- `sourced` may be hidden if empty; no add-to-pool action.
- Column counts are optional and must not block the board.

### 4.17 Search and filters

- Search is debounced and preserves the query in the URL.
- Only filters supported by the API are shown.
- A filter that requires client-side composition is labeled as such in the design notes.
- Clear-all is available.
- Empty search results state the query and offer reset.
- Do not show qualification or salary-expectation filters for admin teachers if the API does not support them.
- Admin Masters uses one toolbar per list: name search, status `All` / `Active` / `Inactive` with `All` as the default, and a clear-all action showing the result count.
- District lists add a state filter; qualification lists add an exact category filter; class-subject mappings add class and subject filters. Filter options stay stable while searching and inactive options are labeled.
- Master filters run server-side and keep search, status, context, page and page size in the URL. Debounce search.
- Paginate 50 rows per page, maximum 100. Page beyond the last shows an empty state without losing the filters.
- On narrow screens keep search visible and move status/context filters into a bottom sheet with an Apply action and removable filter chips.
- Every location filter and address form is state-first: choose state, then district. Changing state clears the district. District options are limited to that state; only the district id is sent to the API.
- A selector never lists all districts unfiltered, and a disabled district control explains that a state must be chosen first.

### 4.18 Money display

- Prefix with `INR` and a non-breaking space.
- Use tabular numerals and Indian digit grouping.
- Show the exact amount returned by the API.
- Do not calculate commission, tax, totals or balances in the client.
- Negative or refund states are not in Phase 1.
- School surfaces never render money fields.

### 4.19 Dates and times

- Display in Asia/Kolkata.
- Date pattern `DD MMM YYYY`.
- Time pattern `hh:mm A`.
- Use relative time only for recent activity, with an absolute value in the tooltip.
- Countdowns use server `expires_at` and update at a readable interval, not every second.
- Do not announce countdown changes every second to screen readers.

### 4.20 Icons

- Lucide outline icons.
- 16 for inline metadata, 20 for buttons, 24 for navigation.
- Icons never replace a text label unless the action is universally understood and has an accessible name.
- Do not mix filled and outline icons in the same surface.
- Status icons pair with text.

## 5. Screen patterns

### 5.1 Auth

- Centered card, 440 max width.
- One primary action.
- Role choice uses two large radio cards with plain descriptions.
- No admin role option on public sign-up.
- Password rules appear before submission.
- Confirmation screens do not reveal whether an email exists.

### 5.2 Teacher dashboard

- Greeting and mobile-safe title.
- Status banner for mobile verification, pending mobile, profile, documents, approval or agreement.
- Three summary cards: awaiting reply, interviews, commission pending.
- “Next request” card with expiry.
- No school names.
- No pipeline board.

### 5.3 Teacher request detail

- Sticky header with status and expiry.
- Requirement summary.
- Short code in a copyable field.
- YES and NO actions only at `sent`.
- Thread below the decision area.
- Read-only after response or expiry.
- School identity hidden until joined.
- No composer.

### 5.4 School pipeline

- Page title and requirement context.
- Verification or blocked banner.
- Tabs with counts.
- Candidate cards or table depending on width.
- No contact fields.
- Reject, schedule, complete, no-show and mark-joined actions appear only in valid stages.
- Joined candidates have no reject action.

### 5.5 Admin approvals

- Queue table with server-filtered pending teachers, oldest first.
- Show submitted age against the 24-business-hour target, not a countdown.
- Detail panel or page with contact, review checklist, document preview, strikes and history.
- Approve and reject actions in a sticky footer; bulk selection uses the same bar.
- Reject reason is captured in a dialog; bulk reject uses one shared reason.
- Approval and rejection enqueue the documented email and in-app notifications.
- No document download, per-document verification or delete action.

### 5.6 Admin money detail

- Commission summary.
- Eligibility flags.
- Teacher and school identity.
- Agreement acceptance reference.
- Invoice list.
- Action bar changes by status.
- Confirm disabled until salary and retention are true.
- Cancel disabled when an invoice exists.
- Paid invoice cannot cancel.
- No admin agreement reader.
- No replacement model assertion.

### 5.7 Admin kanban

- Full-width board.
- Compact cards with name, requirement and stage age.
- Resync is an explicit menu action.
- No drag and drop.
- No sourced pool creation.
- Card identity fields pending confirmation.

### 5.8 Notifications

- Simple list with title, body, time and optional link.
- No unread badge.
- No read-all action.
- No OTP content.
- Pagination, not infinite scroll.

### 5.9 Teacher onboarding wizard

- Dedicated onboarding shell with no dashboard navigation or footer; content max width 720.
- One step per screen on mobile; two-column form fields only at `lg` and above.
- Step order: mobile verification, personal details, subjects and classes, qualifications, locations, documents, agreement, review.
- Compact progress shows the current step and completed count; a full stepper expands on demand; never a percentage.
- Save-and-exit is always available; it validates and saves the current step before returning to the teacher dashboard. Resume at `current_step`.
- Subjects use per-class cards that expand inline to show only the valid subjects for that class. Every selected class needs at least one subject.
- The locations step requires a home address and a 6-digit home PIN (validated against the PIN master); the resolved PIN locks state and district. Commute districts stay an independent 1-10 multi-select of active launched districts; the list is requested with `launched_only=true` so unlaunched districts are hidden by the server.
- Qualifications require specialization, institute, passing year and percentage for every selected qualification.
- Required fields are marked in text; the review step shows a full summary, an inline readiness checklist and links back to failing steps.
- The mobile action bar holds Back and Continue, uses a full-width primary action, and must clear the on-screen keyboard and safe area.
- Pending and approved profiles are read-only except for mobile change. Rejection shows a warning banner with the reason and a correction checklist, not a dead end.

### 5.10 Teacher document manager

- Three rows: photo, qualification certificate, resume.
- Each row shows current status, filename, uploaded time, preview and replace.
- Upload shows per-file progress and a retry action.
- Replacing opens a confirmation that names the document type; the old row is retained but not shown.
- Preview is a short-lived link; no download control.
- Empty, missing, rejected and pending states are explicit.

### 5.11 Admin review queue

- Desktop table with name, contact, submitted age, documents, qualifications and status.
- Pending is a server filter, oldest first; SLA age is a plain label, not a countdown.
- Row opens detail; bulk selection uses a sticky action bar.
- Bulk approve is idempotent. Bulk reject uses one shared reason dialog and shows per-row results.
- Detail shows a review checklist, document preview, contact and verification history.
- No document download, per-document verification or admin agreement reader.

### 5.12 Admin onboarding funnel

- Step rows with started, completed, dropped and conversion.
- Show submitted, approved, rejected and resubmitted totals.
- No PII and no drill-down to a named teacher.
- When the denominator is zero, show “Not enough data” instead of a percentage.

## 6. Content and microcopy

### 6.1 Voice

- Plain, direct and specific.
- Sentence case.
- Active voice.
- Say what happened and what to do next.
- Do not blame the user.
- Do not promise an action that does not exist.

### 6.2 Labels

- “Sign in,” not “Login.”
- “Create account,” not “Register.”
- “Teaching requests,” not “Leads.”
- “Candidate,” not “Resource.”
- “Mark joined,” not “Convert.”
- “Stage history,” not “Audit log.”
- “School hidden until joined,” not “School unavailable.”

### 6.3 Errors

- State the problem and the next step.
- Include the request id for server errors.
- Do not expose stack traces, SQL, provider bodies or internal tokens.
- Do not use “Something went wrong” alone when the error code is known.
- Field errors name the field.

### 6.4 Empty states

- “No teaching requests yet. New requests will appear here.”
- “No candidates in this stage.”
- “No invoices yet.”
- “No notifications yet.”
- Avoid jokes in operational surfaces.

### 6.5 Destructive confirmations

- Name the object.
- State the consequence.
- Use a danger button with the verb.
- Do not use “OK” as the destructive label.
- Require a reason where the API requires one.

## 7. Accessibility

### 7.1 Requirements

- WCAG 2.1 AA minimum.
- Semantic landmarks and heading order.
- Visible focus.
- Keyboard access to every action.
- Labels for every input.
- Error announcements with `aria-live` where appropriate.
- No color-only status.
- Minimum 44 by 44 touch target on teacher mobile.
- Text resize to 200 percent without loss of function.
- Reduced motion support.
- Captions for any future video; none in Phase 1.

### 7.2 Tables and boards

- Tables have captions or accessible names.
- Sortable headers expose sort state.
- Kanban columns have headings and card counts as text.
- Horizontal scroll regions are keyboard reachable.
- Sticky headers do not trap focus.

### 7.3 Forms

- Error summary links to fields.
- On submission failure, scroll the first inline error message into view and focus its field without scrolling the message out of view.
- Required state is programmatic.
- Help text is associated with the field.
- OTP boxes have individual labels.
- Do not auto-submit on the last OTP digit without a clear confirmation.

### 7.4 Motion

- Respect `prefers-reduced-motion`.
- No essential information is conveyed only by motion.
- No auto-playing animation.
- Loading indicators have text alternatives.

## 8. Responsive rules

| Surface | Mobile | Tablet | Desktop |
| --- | --- | --- | --- |
| Teacher | Bottom nav; 16 gutter; sticky action bar | Top nav allowed; 24 gutter | 720 max content |
| School | Sidebar sheet; stacked cards | Sidebar sheet or rail | 248 sidebar; 1200 content |
| Admin | Sidebar sheet; tables become cards or scroll | Sidebar rail; dense tables | 248 sidebar; 1440 content |
| Modals | Full-height sheet | Modal | Modal |
| Kanban | Horizontal scroll | Horizontal scroll | Full board |
| Tables | Stacked cards or scroll | Scroll | Full table |

Rules:

- No critical action is hidden on mobile.
- No teacher core journey requires horizontal scroll at 360 pixels.
- Admin tables may scroll horizontally, but the primary identifier and action stay visible.
- Sticky elements must not cover form fields or the on-screen keyboard.
- Test with 200 percent zoom and a 360-pixel viewport.

## 9. Trust, privacy and state cues

### 9.1 School name lock

- Before joining, the teacher sees “School hidden until joined.”
- Do not blur or partially reveal a real name.
- Do not put the school name in the page title, URL or metadata before joining.
- After joining, the reveal uses the same card position and a success badge.

### 9.2 Contact details

- School candidate surfaces have no phone or email field.
- Teacher request surfaces have no school contact field.
- Admin detail may show contact where the API allows it.
- Do not render masked contact details that imply future access.

### 9.3 Money

- School surfaces never show commission, invoice, payment or payer data.
- Teacher money surfaces show own data only.
- Admin money surfaces show all data allowed by 9.x.
- Money is never used as a status color.
- Pending, confirmed, invoiced and paid are badges with text.

### 9.4 Blocked school

- Persistent warning banner on school screens.
- Read surfaces remain enabled.
- Write actions are disabled with an explanation.
- Do not show a fake success or optimistic change.
- A 409 refreshes the state and keeps the user in context.

### 9.5 Approval states

- Pending, approved, rejected and blocked are badges plus a banner.
- Rejected states explain what can be edited and show the API `rejection_reason`.
- Resubmission returns the teacher to pending; do not promise a review time as a countdown.
- Admin queue shows submitted age against the 24-business-hour target; no auto-reject.
- Do not show approval percentage.
- A pending mobile change is a separate warning banner and never replaces the verified contact.

### 9.6 Stage history

- Label “Stage history.”
- Use neutral language.
- Do not imply audit completeness.
- Missing timestamps are omitted.
- Do not expose internal actor ids.

## 10. Component and screen acceptance cases

| ID | Scenario | Expected result |
| --- | --- | --- |
| AC-DS-01 | Brand placeholder is rendered | Wordmark and monogram follow section 1.2 |
| AC-DS-02 | Primary action is rendered | One amber primary CTA per screen; navy for secondary actions |
| AC-DS-03 | Link or focus is rendered | Amber focus ring is visible with offset |
| AC-DS-04 | Status is rendered | Badge has text and does not rely on color alone |
| AC-DS-05 | Danger action is rendered | Danger variant and named confirmation |
| AC-DS-06 | Form field is rendered | Label above, help and error associated |
| AC-DS-07 | OTP is entered | Six numeric boxes, paste works, code is not logged |
| AC-DS-08 | Request card is rendered | No school identity before joined |
| AC-DS-09 | Joined teacher card is rendered | School name revealed with success badge |
| AC-DS-10 | School candidate card is rendered | No phone, email, documents, strikes or money |
| AC-DS-11 | Admin table is rendered | 44-pixel rows, sticky header, right-aligned numbers |
| AC-DS-12 | Table is opened on mobile | Stacked cards or scroll with visible affordance |
| AC-DS-13 | School pipeline tabs are rendered | Active tab has navy text and amber underline |
| AC-DS-14 | Kanban is opened | Eleven columns; no drag and drop |
| AC-DS-15 | Sourced column is empty | Empty column or hidden; no add action |
| AC-DS-16 | Blocked school banner is shown | Persistent warning; reads remain available |
| AC-DS-17 | Blocked write is attempted | Action disabled; 409 maps to banner |
| AC-DS-18 | Pending approval is shown | Warning badge and banner; no percentage |
| AC-DS-19 | Commission pending is shown | Badge with text; no school money surface |
| AC-DS-20 | Invoice is rendered | INR amount, tabular numerals, exact API value |
| AC-DS-21 | Countdown is rendered | Uses server expiry; no per-second screen-reader announcement |
| AC-DS-22 | Empty list is rendered | Title, sentence and valid next action |
| AC-DS-23 | Loading list is rendered | Skeletons preserve row height |
| AC-DS-24 | API returns 401 | Refresh once, retry, else sign out |
| AC-DS-25 | API returns 403 | Action hidden or disabled; no resource leakage |
| AC-DS-26 | API returns 404 | Generic not-found state |
| AC-DS-27 | API returns 409 | Inline conflict state; query refreshed |
| AC-DS-28 | API returns 429 | Countdown respects `Retry-After` |
| AC-DS-29 | API returns 500 | Generic message with request id |
| AC-DS-30 | Terms are rendered | Text only; no HTML injection |
| AC-DS-31 | Upload is started | Presigned S3 upload with progress, retry and file-type limits |
| AC-DS-32 | Modal is opened | Focus trapped and restored |
| AC-DS-33 | Reduced motion is enabled | Motion is removed or shortened |
| AC-DS-34 | Teacher journey is opened at 360 pixels | No horizontal scroll for core actions |
| AC-DS-35 | Admin table is zoomed to 200 percent | Content remains usable |
| AC-DS-36 | Toast is shown | One at a time; success auto-dismisses |
| AC-DS-37 | Stage history is shown | Label is Stage history; no audit claim |
| AC-DS-38 | Teacher thread is opened | No composer |
| AC-DS-39 | Admin failed-notification link is sought | No link and no screen |
| AC-DS-40 | Dark mode is requested | Not available in Phase 1; tokens are prepared for later |
| AC-DS-41 | Non-English copy is requested | English only in Phase 1 |
| AC-DS-42 | School contact is sought by teacher | No field and no masked placeholder |
| AC-DS-43 | Teacher contact is sought by school | No field and no masked placeholder |
| AC-DS-44 | Invoice proof is requested | Manual URL only; no upload action |
| AC-DS-45 | Admin agreement reader is sought | No action; no screen |
| AC-DS-46 | Teacher resumes onboarding | Wizard opens at `current_step`; completed steps stay saved |
| AC-DS-47 | Teacher opens review step | Checklist names every missing field and links back |
| AC-DS-48 | Teacher replaces a document | Confirmation names the type; current row updates; history hidden |
| AC-DS-49 | Teacher previews a document | Short-lived URL opens; no download; URL not cached |
| AC-DS-50 | Teacher is rejected | Reason and correction checklist visible; resubmit action present |
| AC-DS-51 | Admin opens approvals | Pending server filter; oldest first; SLA age visible |
| AC-DS-52 | Admin bulk selects teachers | Sticky action bar; approve and one-reason reject |
| AC-DS-53 | Admin previews a document | Short-lived URL opens; no download; no per-document verify |
| AC-DS-54 | Admin opens funnel | Step totals and conversion; no PII; zero denominator says “Not enough data” |
| AC-DS-55 | Teacher changes mobile | New number is pending until OTP; verified contact does not change early |

## 11. Open items and risks

| ID | Item | Impact | Handling |
| --- | --- | --- | --- |
| 11.1 | No supplied logo or brand assets | Placeholder identity | Replace wordmark and monogram when assets arrive |
| 11.2 | Font licensing | Inter and Source Serif 4 are open source but confirm delivery | Self-host or use approved loader |
| 11.3 | Dark mode deferred | Future token work | Add dark token values and test before release; do not ship a partial dark theme |
| 11.4 | Localization deferred | English-only layouts | Keep strings externalizable; no RTL work now |
| 11.5 | Illustration set absent | Empty states use simple icons | Replace with approved illustrations later |
| 11.6 | Email templates not designed | Notification email visuals unspecified | Out of scope; `MESSAGES.md` owns content |
| 11.7 | Invoice PDF not designed | No print artifact | Out of scope unless added |
| 11.8 | Data visualization palette | Dashboards use counts, not charts | Add a chart palette only with a real chart requirement |
| 11.9 | Admin card shape under-specified | Kanban card fields uncertain | Confirm before visual lock |
| 11.10 | Dashboard aggregates absent | Counts composed from lists | Do not fake totals |
| 11.11 | Admin failed-notification screen absent | No visual surface | Do not design |
| 11.12 | Settings screen absent | No visual surface | Do not design |
| 11.13 | Sourced pool absent | No visual surface | Do not design |
| 11.14 | Admin agreement reader absent | No visual surface | Do not design |
| 11.15 | Teacher unban absent | No visual action | Show status only |
| 11.16 | Document download absent | Preview exists; no download | Do not design a download control |
| 11.17 | Notification unread state absent | No unread badge | Do not fake one |
| 11.18 | Interview feedback persistence absent | Do not show as saved | Display as notification-only |
| 11.19 | Date and money display approval | Formatting may change | Confirm with product and copy |
| 11.20 | Accessibility audit pending | WCAG claim untested | Run axe and manual keyboard and screen-reader checks before launch |
| 11.21 | Mobile device matrix pending | Real-device coverage unknown | Test iOS Safari and Android Chrome at 360 and 390 |
| 11.22 | Contrast verification pending | Token pairs need tooling | Check every text and background pair before release |
| 11.23 | Approval/rejection email design absent | Content exists; visual shell unspecified | Keep transactional email plain; `MESSAGES.md` owns content |
| 11.24 | Upload retry on poor mobile networks | Large files may fail | Show progress, resume/retry and a clear error; never lose the form state |

## 12. Approvals, pins and change log

### 12.1 Approvals

| Role | Name | Date |
| --- | --- | --- |
| Owner | [fill at sign-off] | [fill] |
| Design | [fill at sign-off] | [fill] |
| Engineering | [fill at sign-off] | [fill] |

### 12.2 Pins

| Document | Version | Role |
| --- | --- | --- |
| `docs/UI_DESIGN.md` | v1.6 | This document |
| `docs/SCREENS.md` | v1.7 | Screen inventory, states and navigation |
| `docs/API.md` | 125 endpoint ids (124 live) | Routes, data and errors |
| `docs/PERMISSIONS.md` | v1.7 | Role scopes and projections |
| `docs/MESSAGES.md` | v1.4 | Notification content |
| `docs/PIPELINE.md` | v1.2 | Stage meaning and labels |
| `docs/TECHNOLOGY.md` | v1.0 | Frontend stack and accessibility target |
| `docs/PRD.md` | v1.5 | Product intent |
| `docs/SCHEMA.md` | v1.6 | v9 baseline schema reference |
| `docs/JOBS.md` | v1.4 | Delivery and health reference |
| `docs/DECISIONS.md` | v1.6 | Decision register |
| `docs/PRD.md` | v1.5 | Product requirements |
| `docs/BUSINESS_RULES.md` | v1.2 | Business constraints |
| `docs/ADMIN_SOP.md` | v1.2 | Admin operations |
| `SYSTEM_ARCHITECTURE.md` | v1.1 | Superseded; historical only |

### 12.3 Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.8 (WhatsApp admin header) | 2026-12-22 | Documented the WhatsApp Marketing header layout: wordmark to Overview, account menu for email/Back to Marketplace/Sign out, inline account and audience selectors from `sm`, compact context sheet below `sm`, auto-revealed active nav with an amber underline, and overflow-only edge fades. No route, field, permission or screen was added. |
| v1.7 (inline error visibility) | 2026-12-18 | Validation and save failures now scroll the first inline error message (or error summary) into view and focus its field. Documented the teacher locations step requirement for a home address and 6-digit home PIN that locks state and district. |
| v1.6 (admin master filters UI) | 2026-12-06 | Added the admin Masters filter toolbar, stable facets, 50-row pagination, URL-backed filter state and mobile filter sheet. Updated shared references to `SCREENS.md` v1.7, `API.md` 125 endpoint ids and `PERMISSIONS.md` v1.7. |
| v1.5 (admin master data UI) | 2026-12-06 | Added the admin Masters surface: boards/school types/reference lists, create/edit, active toggle, display order, district parent, qualification category and class-subject mappings. Updated shared references to `API.md` 123 endpoint ids, `PERMISSIONS.md` v1.6 and `SCHEMA.md` v1.6. |
| v1.4 (school verification UI) | 2026-12-06 | Added state-first location controls, school onboarding/document guidance and draft/publish verification states. Updated shared references to `SCREENS.md` v1.6, `API.md` 120 operations, `PERMISSIONS.md` v1.5, `MESSAGES.md` v1.4, `SCHEMA.md` v1.5 and `DECISIONS.md` v1.5. |
| v1.3 (onboarding UI) | 2026-12-06 | Added the dedicated onboarding shell, compact expandable progress, save-and-exit validation, per-class subject accordion, required qualification details, full review summaries, fixed mobile action bar and read-only pending/approved states except mobile change. Updated shared references to `SCREENS.md` v1.5, `API.md` 111 operations, `PERMISSIONS.md` v1.4, `SCHEMA.md` v1.4 and `DECISIONS.md` v1.4. |
| v1.2 (onboarding) | 2026-12-05 | Added the guided teacher wizard/resume, document manager with short-lived preview, rejection/resubmit cues, pending-mobile state, admin review queue with bulk decisions and SLA age, and the aggregate onboarding funnel. Updated upload and approval-state rules. |
| v1.1 | 2026-12-04 | Records the chosen theme: modern edtech with deep navy `#123B66`, warm amber `#F59E0B` CTAs, Inter body with Source Serif 4 display headings, and light-first delivery with dark tokens deferred. Replaces the teal accent, adds accent text/contrast tokens and updates focus, tab, timeline, badge and acceptance rules. Adds no route, field, permission or screen. |
| v1.0 | 2026-11-25 | Initial UI design specification. Fixes trust-first navy and teal, light mode, English-only copy, spacious teacher and compact admin density, placeholder branding, tokens, components, layouts, accessibility rules, responsive behaviour, 45 acceptance cases and 22 open items. Adds no route, field, permission or screen. |

