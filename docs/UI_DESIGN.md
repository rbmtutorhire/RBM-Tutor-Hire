# UI Design Specification

Version: Final v2.2 (2026-12-26)

| Field | Value |
| --- | --- |
| Status | Final v2.2. This document owns the Phase 1 visual system, design tokens, component rules, layout patterns and interaction standards. |
| Scope | Light-mode English UI for the public, auth, teacher, school and admin surfaces defined in `docs/SCREENS.md`. |
| One line | Modern edtech navy and amber, spacious for teachers, compact for admin, accessible by default, and honest about missing product surfaces. |
| Authority | `docs/SCREENS.md` owns screen inventory and states. `docs/API.md` owns routes and data. `docs/PERMISSIONS.md` owns role projections. This document owns visual and interaction design. |
| Derived from | `docs/SCREENS.md` v2.6; `docs/TECHNOLOGY.md` v1.6; `docs/API.md` v1.14 (157 endpoint ids; 156 live); `docs/PERMISSIONS.md` v1.14; `docs/MESSAGES.md` v1.11; `docs/PIPELINE.md` v1.5; `docs/PRD.md` v1.7; `docs/SCHEMA.md` v1.14 (46 tables); `docs/DECISIONS.md` v1.13 (A25); `docs/BUSINESS_RULES.md` v1.4; `docs/ADMIN_SOP.md` v1.8; `docs/JOBS.md` v1.8; `docs/API_ERROR_SPECIFICATION.md` v2.14. |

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
- Frosted glass cards are allowed through the shared Card surface: a translucent white gradient, strong backdrop blur with saturation, a white highlight border and a solid fallback. No neon, heavy decorative gradients, hype language, mascot-led UI or fully clear glass that undermines text contrast.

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

- The shared Card uses a frosted glass surface: a translucent white gradient, strong backdrop blur (`28px`) with saturation, a white highlight border, soft layered elevation and opaque text. Provide an opaque fallback when backdrop blur is unavailable or `prefers-reduced-transparency: reduce`, `prefers-contrast: more` or forced colors is active.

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
- Dashboard, request and response sections use a navy/amber ambient color wash with a subtle dot texture behind glass cards so the blur reads. Keep it light enough that all text contrast is unchanged, and remove it for reduced transparency, high contrast or forced colors.
- On teacher desktop, the wordmark/account row and a centered pill tab row sit in a frosted header. Keep primary tabs limited to must-reach destinations; extra sections belong in More, and any tab overflow scrolls inside the pill row with active-link reveal rather than compressing labels.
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

- Left sidebar 248 pixels. Navigation is permission-aware and built from `admin.permissions`/`admin.capabilities` returned by 4.2: Dashboard (`dashboard`); Approvals (`teachers_pending`, `onboarding_funnel`); Teachers (`teachers`); Schools (`schools`); Requirements (`requirements`); Pipeline (`pipeline`); Commissions (`commissions`); Invoices (`invoices`); Content (`master_data`, `terms`); Notifications (`templates`, `channel_settings`, `email_delivery`, `delivery_failures`, `admin_notifications`); Messages (`admin_messages`); Team & Access (`team_access` fixed capability: Members and Roles & permissions); Audit log (`audit_log` fixed capability); WhatsApp Marketing (`whatsapp_marketing`). Hide groups/items the member lacks; no general Settings entry exists.
- Approvals contains the pending teacher queue and the onboarding funnel.
- Content contains Master data and Terms.
- A direct visit to a route the admin lacks permission for renders the permission-denied state (`403 FORBIDDEN`) with no page data, not a blank shell or redirect loop. The live session is refreshed after any role/permission change, and a stale session (`401 AUTH_INVALID`) goes through refresh/sign-in again.
- If `admin.must_change_password` is true, the shell routes to the forced password-change screen before rendering any admin page; no navigation items or data load until 4.14 succeeds.
- Top bar with environment badge from `NEXT_PUBLIC_APP_ENV` (`local`, `staging` and `production` map to Local, Staging and Production; any other trimmed label up to 24 characters shows as entered; blank, unset or too long shows Admin console) and account menu. The badge is hidden in the compact phone top bar and shown in the mobile navigation sheet header below `sm`.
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

All cards use the shared soft frosted Card surface and an opaque fallback. Dense admin tables and controls stay solid.

Teacher request card:

- Action variant (Teaching Requests and dashboard Next request):
  - Status badge and expiry countdown in a top row separated by a divider.
  - Icon tile, title and salary pill.
  - Tinted class, subject and district chips using existing soft tokens.
  - Short code with copy action and primary View request action in the bottom row.
  - Closed-without-reply requests are read-only cards in Teaching Requests: status badge, closed timestamp, requirement details, reason when provided and an outline View request action. No expiry countdown or short code.
- Outcome variant (My Responses):
  - Status badge and responded timestamp in a top row separated by a divider.
  - Icon tile, title and salary pill.
  - Tinted class, subject and district chips using existing soft tokens.
  - Interview cue with date, time and mode when scheduled.
  - Outline View request action in the bottom row. No short code or expiry countdown.
- No school identity before joined.
- At mobile width, salary and chips wrap and actions stack with a full-width button.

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

- Own history (`SCR-T-12`, `SCR-S-11`, `SCR-A-22`) is a simple paginated list (not infinite scroll) with server-rendered title/body, time, distinct read/unread state, optional approved relative deep-link and mark-read/mark-all-read actions. Never render raw payload, OTP content, absolute/scheme-relative links or dead routes; when `deep_link` is null show no link.
- The teacher and school shell bell badge shows server `unread_count` only: hidden at zero, exact count 1–9, `9+` above 9. Never derive it from the current page or fake it. No optimistic updates: mark-read/read-all update UI only after the API response; opening an unread item with a deep link marks it read first, then navigates.
- At 360 px the history list stays single-column without horizontal scroll; read/unread and mark-read controls keep 44 by 44 px touch targets, visible focus and announced status changes.
- Admin `SCR-A-24` channel settings is desktop-first: three role cards (`admin`, `teacher`, `school`) each with `email`, `in_app` and `whatsapp` toggles. Save waits for the response; never optimistically flip a toggle. Show loading, inline field error, saved confirmation and retry on error. Persistent note: the five protected verification keys ignore these settings. No per-user or per-template control and no template approval.
- Admin `SCR-A-25` delivery failures is a compact paginated table with server filters for `status`, `channel`, `template_key` and `role`; columns show id, user_id, role, template_key, channel, status, attempts, error_message, created_at, sent_at and `can_retry`. The only row action is “Retry email” when `can_retry` is true. Never render `to_address`, `payload`, template body or provider request/response bodies. No bulk, WhatsApp or in-app retry; pending, sent, delivered and non-email rows are read-only.
- Admin `SCR-A-26` email delivery settings is one global settings form: active provider (`Resend` or `Amazon SES`), shared From address and provider credential fields, with a configured/unconfigured status badge. Stored credentials are shown only as masked presence indicators; credential inputs are write-only and blank means keep the stored value, never echo the secret back. Save waits for the response, disables double-submit and shows loading, inline field errors, saved confirmation and retry on failure. Note that changing provider affects pending rows and manual retries only and never requeues failed rows or falls back automatically.
- At `sm` and below the admin notification screens stack cards or a scroll-contained list while keeping id, status and the primary action visible; filters, long template/error values and provider fields wrap without horizontal page scroll. The email delivery form stacks to one column on mobile and keeps every control at least 44 by 44 pixels with keyboard focus and inline error announcements.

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

### 5.13 Admin Team & Access, audit log and inbox

- **`SCR-A-27` Team & Access members (`/admin/team`):** desktop-first dense table with server search, status/role filters and pagination. Columns: member (name or "Profile incomplete", email read-only, mobile), role, status badge (`invited`, `active`, `suspended`, `revoked`), profile completeness, pending-invite expiry where applicable, and row actions. Header action opens invite/direct-create modal; mode switch shows invite email explanation vs temporary-password field with one-time reveal and copy. Row actions are permission- and state-aware: edit name/mobile/role, suspend, reactivate, revoke (role + temporary password), reset password, resend/cancel invite. Disable impossible/self actions and explain why; still handle `409 SELF_ACTION_NOT_ALLOWED`, `409 LAST_OWNER_REQUIRED`, `409 INVALID_MEMBER_TRANSITION`, `409 ROLE_ARCHIVED`, `409 ALREADY_EXISTS` inline. On `<md`, table becomes stacked cards with primary identity and primary action visible; modals become full-height sheets and never lose the generated temporary password before the admin confirms it was copied.
- **`SCR-A-28` Roles & permissions (`/admin/team/roles`):** role cards/table with name, description, built-in/custom badge, member count and archived state. Create/edit opens a drawer or modal with name, description and a checkbox group of the 18 `permission_catalog.pages` keys; fixed capabilities render as read-only explanatory badges, never checkboxes. Validate at least one page permission for custom roles, show duplicate-name `409 ROLE_NAME_EXISTS` at the name field, disable archive while `member_count > 0` (and show `409 ROLE_IN_USE` if raced), disable edit/assign for archived roles, and show built-in protections as disabled controls with helper text (Owner immutable; built-in Admin name/description locked and permissions editable only by Owner). Restore is explicit; successful changes show confirmation and refresh the current session when self-role was affected.
- **`SCR-A-29` Audit log (`/admin/audit-logs`):** read-only desktop-first table with URL-backed server filters (`q`, category, action, actor, entity type/id, date range) and pagination resetting to page 1 on filter change. Columns: time, actor, action, category, entity, summary. Row opens a detail drawer with actor metadata, IP, user agent, request id and pretty-printed redacted `before_data`/`after_data`; no un-redact, edit, delete or export action exists. Long JSON scrolls within the drawer, wraps on mobile and never causes page-level horizontal scroll; loading, empty, filtered-empty, error and not-found states are distinct.
- **`SCR-A-12` Admin inbox (`/admin/messages`):** master-detail layout on desktop (thread list with search/filter/pagination and unread indicator; selected thread pane with read-only history and message list), stacked list-to-detail on mobile/tablet. Lists existing conversations only; no new-thread button. Mark seen is an explicit action on the thread (`POST /v1/admin/messages/threads/seen`); never auto-mark on list fetch. Lists refresh after mark-seen; failures leave the unread badge unchanged. New messages are composed only from requirement/candidate screens via 8.8. Use the same message bubble, time, role and empty/error patterns as teacher/school threads; no attachments, typing or presence.
- **Shared responsive and accessibility rules:** these screens use solid dense surfaces (not frosted cards), 44×44 px minimum controls, visible keyboard focus, labelled filters and announced errors. Check at 360, 390, 768, 1024 and 1440 px plus 200% zoom. Tables scroll horizontally or stack cards while keeping identity and primary action reachable; sticky bars never cover fields or the on-screen keyboard.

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
| AC-DS-39 | Admin opens Notification delivery failures | Redacted log only; no address, payload, template body or provider bodies |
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
| 11.11 | Admin failed-notification screen was absent | Now contracted | Build only `SCR-A-25` redacted log and single email retry; no bulk or non-email retry |
| 11.12 | General settings screen absent | No visual surface | Do not design; only role-level channel settings `SCR-A-24` exist |
| 11.13 | Sourced pool absent | No visual surface | Do not design |
| 11.14 | Admin agreement reader absent | No visual surface | Do not design |
| 11.15 | Teacher unban absent | No visual action | Show status only |
| 11.16 | Document download absent | Preview exists; no download | Do not design a download control |
| 11.17 | Notification unread state | Resolved by `notification_logs.read_at` and 10.1 `unread_count` | Show server-backed unread badge and 10.1a/10.1b read actions; never fake counts |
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
| `docs/UI_DESIGN.md` | v2.2 | This document |
| `docs/SCREENS.md` | v2.6 | Screen inventory, states and navigation |
| `docs/API.md` | v1.14 (157 endpoint ids; 156 live) | Routes, data and errors |
| `docs/PERMISSIONS.md` | v1.14 | Dynamic admin RBAC, role scopes and projections |
| `docs/MESSAGES.md` | v1.11 | Notification content |
| `docs/PIPELINE.md` | v1.5 | Stage meaning and labels |
| `docs/TECHNOLOGY.md` | v1.6 | Frontend stack and accessibility target |
| `docs/PRD.md` | v1.7 | Product requirements |
| `docs/SCHEMA.md` | v1.14 | v9 baseline and approved 46-table target schema |
| `docs/JOBS.md` | v1.8 | Delivery and health reference |
| `docs/DECISIONS.md` | v1.13 | Decision register |
| `docs/BUSINESS_RULES.md` | v1.4 | Business constraints |
| `docs/ADMIN_SOP.md` | v1.8 | Admin operations |
| `docs/API_ERROR_SPECIFICATION.md` | v2.14 | Error envelope and 101-code registry |
| `SYSTEM_ARCHITECTURE.md` | v1.1 | Superseded; historical only |

### 12.3 Change log

| Version | Date | Change |
| --- | --- | --- |
| v2.2 (admin RBAC, Team & Access, audit and inbox UI) | 2026-12-26 | Made the admin shell permission-aware from live `admin.permissions`/`admin.capabilities`, added forced change-password routing, permission-denied state, Team & Access members `SCR-A-27`, Roles & permissions `SCR-A-28`, Audit log `SCR-A-29` and admin inbox `SCR-A-12` patterns (including fixed-capability badges, no auto mark-seen, read-only redacted audit JSON and responsive/accessibility rules). Re-pinned SCREENS v2.6, API v1.14, PERMISSIONS v1.14, MESSAGES v1.11, TECHNOLOGY v1.6, SCHEMA v1.14, JOBS v1.8, DECISIONS v1.13, ADMIN_SOP v1.8 and error spec v2.14. No teacher or school screen change. |
| v2.1 (notification history read UI) | 2026-12-25 | Replaced the no-unread-badge rule with server-backed `unread_count` bell badges (hidden at 0, exact 1–9, `9+`), read/unread history states, mark-read/read-all actions without optimistic updates, and safe relative deep links only. Updated item 11.17, pins and mobile rules; no new screen route. |
| v2.0 (email delivery settings UI) | 2026-12-23 | Added admin global email delivery settings (`SCR-A-26`), Notifications navigation entry and masked/write-only credential rules; aligned pins and responsive behavior. |
| v1.9 (notification management UI) | 2026-12-22 | Added admin role channel settings (`SCR-A-24`) and redacted delivery-failure log with single email retry (`SCR-A-25`), Notifications navigation group and responsive rules; removed no-screen contradiction; updated shared pins. |
| v1.8 (WhatsApp admin header) | 2026-12-22 | Documented the WhatsApp Marketing header layout: wordmark to Overview, account menu for email/Back to Marketplace/Sign out, inline account and audience selectors from `sm`, compact context sheet below `sm`, auto-revealed active nav with an amber underline, and overflow-only edge fades. No route, field, permission or screen was added. |
| v1.7 (inline error visibility) | 2026-12-18 | Validation and save failures now scroll the first inline error message (or error summary) into view and focus its field. Documented the teacher locations step requirement for a home address and 6-digit home PIN that locks state and district. |
| v1.6 (admin master filters UI) | 2026-12-06 | Added the admin Masters filter toolbar, stable facets, 50-row pagination, URL-backed filter state and mobile filter sheet. Updated shared references to `SCREENS.md` v1.7, `API.md` 125 endpoint ids and `PERMISSIONS.md` v1.7. |
| v1.5 (admin master data UI) | 2026-12-06 | Added the admin Masters surface: boards/school types/reference lists, create/edit, active toggle, display order, district parent, qualification category and class-subject mappings. Updated shared references to `API.md` 123 endpoint ids, `PERMISSIONS.md` v1.6 and `SCHEMA.md` v1.6. |
| v1.4 (school verification UI) | 2026-12-06 | Added state-first location controls, school onboarding/document guidance and draft/publish verification states. Updated shared references to `SCREENS.md` v1.6, `API.md` 120 operations, `PERMISSIONS.md` v1.5, `MESSAGES.md` v1.4, `SCHEMA.md` v1.5 and `DECISIONS.md` v1.5. |
| v1.3 (onboarding UI) | 2026-12-06 | Added the dedicated onboarding shell, compact expandable progress, save-and-exit validation, per-class subject accordion, required qualification details, full review summaries, fixed mobile action bar and read-only pending/approved states except mobile change. Updated shared references to `SCREENS.md` v1.5, `API.md` 111 operations, `PERMISSIONS.md` v1.4, `SCHEMA.md` v1.4 and `DECISIONS.md` v1.4. |
| v1.2 (onboarding) | 2026-12-05 | Added the guided teacher wizard/resume, document manager with short-lived preview, rejection/resubmit cues, pending-mobile state, admin review queue with bulk decisions and SLA age, and the aggregate onboarding funnel. Updated upload and approval-state rules. |
| v1.1 | 2026-12-04 | Records the chosen theme: modern edtech with deep navy `#123B66`, warm amber `#F59E0B` CTAs, Inter body with Source Serif 4 display headings, and light-first delivery with dark tokens deferred. Replaces the teal accent, adds accent text/contrast tokens and updates focus, tab, timeline, badge and acceptance rules. Adds no route, field, permission or screen. |
| v1.0 | 2026-11-25 | Initial UI design specification. Fixes trust-first navy and teal, light mode, English-only copy, spacious teacher and compact admin density, placeholder branding, tokens, components, layouts, accessibility rules, responsive behaviour, 45 acceptance cases and 22 open items. Adds no route, field, permission or screen. |

