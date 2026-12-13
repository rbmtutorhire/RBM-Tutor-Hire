<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## UI responsiveness

Follow the root `AGENTS.md` and `docs/UI_DESIGN.md` §2.8 and §8 before changing UI.

- Teacher surfaces are mobile-first; school and admin are desktop-first but usable at tablet width.
- Test at 360, 390, 768, 1024 and 1440 px, plus 200% zoom.
- No teacher core journey may require horizontal scroll at 360 px.
- Tables become stacked cards or scroll containers on mobile; primary identifier and action stay visible.
- Modals become full-height sheets on mobile; sticky bars must not cover fields or the keyboard.
- Use Tailwind responsive utilities and fluid layouts, not fixed widths that break at 360 px.
- Preserve labels, focus states, error announcements and contrast.
- If responsive behaviour is not specified, ask before guessing.

