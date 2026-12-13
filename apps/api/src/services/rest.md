Roadmap assumptions
- Scope: WhatsApp module to production, not marketplace work.
- Window: 4 weeks, no hard launch date, 30+ hours/week.
- Development uses the simulator; live Meta validation is a launch gate.
- Inbox priority: reply loop first, then notes/media.
- Existing gaps W15, W14 retry_count, and filtered report export are launch blockers.
- Meta app/WABA, approved template, public webhook and staging are expected within the window.
Week-by-week plan
Week	Outcome
1	Read and triage replies
2	Reply to customers
3	Complete the Inbox
4	Launch gate
Parallel Meta track
Start this in Week 1; it is the highest schedule risk.
1. Confirm Meta app, WABA and test/production number.
2. Configure a public HTTPS webhook and verify-token flow.
3. Get one approved template with variables.
4. Store credentials in settings/environment and verify masking.
5. Run a live send, delivery callback, inbound reply and template reply.
6. Document the exact live smoke procedure and rollback/disable path.
Cross-cutting rules
- Every slice: contract → API → UI → tests → docs changelog.
- No invented route, field, status, screen or permission.
- Test responsive behavior during each week, not only in Week 4.
- Preserve unsent replies on failure; never fake success.
- Keep simulator and live paths contract-identical.
Launch gate
- W17-W22 and W28 complete with tests.
- W15 mismatch resolved and tested.
- W14 retry_count exposed and used by the UI.
- CSV/report export honors active recipient filters.
- pnpm lint, pnpm typecheck, pnpm build, pnpm test pass.
- Browser checks at 360, 390, 768, 1024 and 1440 px plus 200% zoom.
- Axe has no critical violations.
- Staging deploy, smoke and rollback rehearsed.
- Live Meta send, status callback and inbound reply verified.
- Docs, changelog, monitoring and runbook updated.
Explicit non-goals
- Marketplace slices.
- RCS/channel selectors.
- CRM, automation or keyword routing.
- Outbound media.
- Campaign analytics or Interakt-style extras not in the contract.
First three actions
1. Add contracts and failing tests for W17/W18/W21/W28.
2. Implement those four API operations end to end.
3. Build the read-only inbox shell with polling and thread states.
Next step: I can turn this into a tracked Week 1 checklist and start with the Inbox contracts and API.