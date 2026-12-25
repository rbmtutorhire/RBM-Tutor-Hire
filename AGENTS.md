# RBMTutorHire agent guide

## Project

pnpm + Turborepo monorepo:

- `apps/api` — Express 5, Prisma 7, PostgreSQL.
- `apps/web` — Next.js App Router, React, Tailwind CSS, TanStack Query.
- `packages/contracts` — shared Zod schemas and API types.
- `packages/config` — shared tooling config.

## Source of truth

Read the relevant document before changing behaviour:

- `docs/API.md` — routes, guards, payloads, errors.
- `docs/SCHEMA.md` — database shape.
- `docs/SCREENS.md` — screens, routes and states.
- `docs/UI_DESIGN.md` — visual system, tokens, components, responsive rules.
- `docs/TECHNOLOGY.md` — stack and architecture.
- `docs/IMPLEMENTATION_PLAN.md` — slice order and scope.
- `docs/whatsapp/` — separate WhatsApp broadcast module (CSV contacts, templates, broadcasts, inbox). Single-tenant and outside the marketplace flow; read `docs/whatsapp/README.md` first.

Do not invent a route, field, error code, permission or screen. If a requirement is ambiguous or the documents are silent, ask before implementing.

## Commands

```bash
pnpm install
pnpm dev          # web on :3001, api on :3000
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```

The API loads `apps/api/.env.local`; the web app reads `API_ORIGIN`. Local web origin must be allowed by the API `WEB_ORIGINS`.

## Notification types (mandatory)

Before adding or changing any notification type, follow the notification settings rules and ask questions first if anything is unclear.

Every new notification must go through this flow:

- Add its key, label, recipient roles and `is_protected` flag to `notificationTypeCatalog` in `packages/contracts/src/notification.ts`.
- Add settings seed rows for every relevant role/type/channel combination and update any required migration.
- Add a `notification_templates` row for each supported key/channel, including Email, In-app and WhatsApp. Availability must come from live template state, never hardcoded UI text.
  - Email requires an active template with non-empty `subject` and `body`; its approval status is `not_required`.
  - In-app requires an active template with non-empty `body`.
  - WhatsApp requires an active template with `approval_status = approved`.
- Enqueue it through the notification service so role/type/channel settings and the outbox apply. Protected keys bypass settings; otherwise respect the specific type setting with the role default fallback. Never add automatic cross-channel fallback.
- Keep switch status truthful for every channel, including Email:
  - Protected rows stay on always. If the channel has no template, show `No template`; if the template exists but is not ready/approved, show `No approved template`.
  - Non-protected channels with no template (Email, In-app or WhatsApp) are disabled and show `Not configured`.
  - Non-protected WhatsApp switches stay usable when a template exists, but show `No approved template` until Meta approval.
  - Approved/ready channels show `On` / `Off`, or `Always on` for protected rows.
- Add tests covering catalog/settings projection, role/type updates, protected behavior, template approval status, enqueue and delivery gating.
- Do not claim WhatsApp delivery works until the notification outbox sender and approved template exist.

Ask the user before implementing when any of these are unclear: recipient roles, protected/always-on status, which channels should send, default enabled state, missing/unapproved templates, recipient field or deep link, retry behavior, or whether actual provider delivery is in scope.

## UI responsiveness (mandatory)

Before any UI change, read `docs/UI_DESIGN.md` §2.8 and §8.

- Teacher surfaces are mobile-first. School and admin surfaces are desktop-first but must remain usable at tablet width.
- Breakpoints: `sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536.
- No teacher core journey may require horizontal scroll at 360 px.
- Tables become stacked cards or scroll containers on small screens; the primary identifier and primary action stay visible.
- Modals become full-height sheets on mobile.
- Sticky action bars must not cover form fields or the on-screen keyboard.
- Teacher touch targets are at least 44 by 44 px.
- Use Tailwind responsive utilities and fluid layouts. Avoid fixed widths and heights that break at 360 px or at 200% zoom.
- Preserve labels, focus states, error announcements and contrast at every breakpoint.
- Check the changed screen at 360, 390, 768, 1024 and 1440 px, plus 200% zoom, before calling it done.
- If the correct responsive behaviour is not specified, ask rather than guessing.

## State and district selection (mandatory)

Any screen, form or filter that selects a location must use a state-first cascade:

- Show State before District. District is disabled until a state is chosen, then lists only that state's districts.
- Fetch states and districts from the backend (`/v1/master/states`, `/v1/master/districts?state_id=...`); never filter a full district list on the client.
- Use the searchable select/combobox for State and District, and for other long option lists, so users can type to search.
- Changing the state clears the selected district and resets pagination to page 1.
- Send `state_id` and `district_id` to list endpoints and filter on the backend; do not filter rows in the browser.
- Keep an explicit empty option ("Any state" / "All districts") where the filter is optional.

## UI implementation completeness (mandatory)

A UI request is an implementation task, not a sketch. Write complete runnable files, not partial snippets.

- "All screen code" means every screen in the requested flow, with its routes, pages, components, hooks, types and shared wiring. It does not mean every screen in `docs/SCREENS.md` unless the user explicitly says so; if scope is unclear, ask.
- Before coding, identify the target screen IDs in `docs/SCREENS.md` and the exact routes/fields in `docs/API.md`. Do not invent screens, routes, fields or permissions.
- Implement all relevant states: loading, empty, error, success, disabled, locked/read-only and permission-denied.
- Forms must include defaults, validation, field-level errors, submit loading, success and failure handling.
- No placeholders, `TODO`, omitted imports, truncated files, "same as above", or instructions for the user to finish the code.
- When output is too large, write the files directly to disk and summarize; never paste partial files.
- Reuse existing UI primitives and follow the project conventions before creating new components.
- Verify with `pnpm lint`, `pnpm typecheck`, `pnpm build` and the relevant tests. Report exactly what passed.
- Final response must list changed files and any remaining limitations.

### Screen checklist

1. Screen ID and route match `docs/SCREENS.md`.
2. Complete files are written and imported; no dead links or unused stubs.
3. Loading, empty, error, success, disabled and locked states exist.
4. Form validation and field errors work; submit cannot double-fire.
5. API calls use existing contracts; no invented response fields.
6. Layout works at 360, 390, 768, 1024 and 1440 px plus 200% zoom.
7. Labels, focus order, keyboard use, error announcements and 44 px touch targets are present.
8. Shared actions, save/exit, back and navigation are wired.
9. Lint, typecheck, build and tests pass.
10. Final summary names the files and verification results.
