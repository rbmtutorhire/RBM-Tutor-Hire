# RBMTutorHire — Decision Register

| Item | Details |
| --- | --- |
| Product | RBMTutorHire — managed teacher-hiring marketplace, Delhi NCR |
| Doc set | `docs/` v1.1 |
| Derived from | `docs/PRD.md` v1.5, `docs/API.md` v1.5, `docs/SCHEMA.md` v1.6, `docs/TECHNOLOGY.md` v1.0, and the canonical sources pinned in those documents |
| Status | Final v1.7 — decision register for the approved docs set. It records decisions; it does not create new contract behaviour. |
| Owner | [owner — fill at sign-off] |
| Reviewers | [team — fill at sign-off] |
| Last change | 2026-12-09 - PIN-code location direction; distance/geocoding deferred to Phase 2 |
| Previous change | 2026-12-06 — admin master filters; 125 endpoint ids (124 live), 38 tables, 47 codes |

**One line:** one place to find every decision ID, its status, its owner and the document that owns the detail.

## 0. How to use this document

### 0.1 Authority

1. This is an index, not a contract. Product scope stays in `docs/PRD.md`; routes, guards, payloads and errors stay in `docs/API.md`; baseline table shape stays in `docs/SCHEMA.md`; stack, topology, delivery and operations stay in `docs/TECHNOLOGY.md`.
2. This register records decisions already made in those sources. If it conflicts with a source, the source wins and this register is corrected.
3. A new decision requires the owning source to change first, then an entry here. Do not use this file to invent a route, error code, status, field, permission or schema object.
4. Q-IDs are not assigned. This register uses the existing `A`, `D`, `O` and `ADR` IDs; do not renumber them. If Q-IDs are introduced later, they must be additive aliases, not replacements.

### 0.2 Status labels

| Label | Meaning |
| --- | --- |
| Decided | Owner decision is effective. |
| Transition | Direction is approved; a dated cutover or migration remains. |
| Open | Requires an owner decision before the affected feature ships. |
| Closed | The question is resolved; no further decision is needed. |
| Deferred | Explicitly out of Phase 1. |
| Superseded | Replaced by a named decision or document. |
| Historical | Retained for context; not active. |

### 0.3 ID scheme

| Series | Meaning | Source |
| --- | --- | --- |
| `A1`–`A13` | Technology decisions | `docs/TECHNOLOGY.md` §6.1 |
| `D1`, `D2`, `D9`, `D10` | Retained decision IDs | `docs/PRD.md` §10 and `docs/TECHNOLOGY.md` §6.1 |
| `O1`–`O6` | Open questions | `docs/TECHNOLOGY.md` §25.2 |
| `ADR-001`–`ADR-017` | Detailed architecture records | `docs/TECHNOLOGY.md` §26 |

**ID hygiene:** older documents used `D6` for two different questions. In `docs/API.md`, `D6` meant OTP rate-limit enforcement and is closed by S-07. In `docs/PRD.md`, `D6` meant the general rate limiter and is now `A12`. Do not reuse `D6`.

## 1. Product and commercial decisions

| Decision | Resolution | Status | Source |
| --- | --- | --- | --- |
| Product name | RBMTutorHire. | Decided | `docs/PRD.md` §10 |
| Commission payer | Teacher pays; school pays INR 0. | Decided | `docs/PRD.md` §10 |
| Commission rate | 30–50% of first-month gross; minimum INR 6,000; taken from the accepted agreement. | Decided | `docs/PRD.md` §10 |
| Commission eligibility | First salary received **and** 30-day retention completed. | Decided | `docs/PRD.md` §10 |
| Teacher leaves before first salary | No commission. | Decided | `docs/PRD.md` §10 |
| Teacher leaves within 30 days | One strike plus free manual re-source; the replacement carries no new commission. | Decided | `docs/PRD.md` §10 |
| Departure | Not a pipeline status. | Decided | `docs/PRD.md` §10 |
| Payout guard | Removed. | Decided | `docs/PRD.md` §10 |
| Invoice numbering | System-generated `RBM-INV-YYYY-NNNNNN`; per-year counter; concurrency-safe. | Decided | `docs/PRD.md` §10 |
| School-facing money surface | None; the school never sees a commission or invoice. | Decided | `docs/PRD.md` and `docs/API.md` |
| School identity reveal | The teacher does not see the school name before `joined`; `teacher_joined_reveal` is the only teacher template that may reveal it. | Decided | `docs/API.md` §16.1 |
| Ban | Local `users.account_status = 'suspended'` and `teachers` ban state, plus revocation of all `auth_sessions`. | Decided | `docs/API.md` §4.6 and `docs/TECHNOLOGY.md` §11.5 |
| Error contract | 47 registered codes, 43 active, 3 retired, 1 removed; no `422`; generic `500` never leaks internals. | Decided | `docs/API.md` and `docs/API_ERROR_SPECIFICATION.md` v2.7 |
| Signup and consent | Teacher/school registration is role-specific; email verification activates and signs in; terms and privacy versions are accepted and stored. | Decided 2026-12-01 | `docs/API.md` §4.1, §4.10, §5.24 and `docs/SCHEMA.md` §1.4 |

## 2. Technology decisions

| ID | Decision | Status | Consequence |
| --- | --- | --- | --- |
| A1 | Prisma Migrate owns go-forward schema | Transition | v9 becomes `0001_baseline`; Prisma and committed SQL migrations must stay in sync |
| A2 | EC2 Mumbai plus Vercel | Decided | Full India compute and data residency; EC2 operations belong to the team |
| A3 | S3 retained for documents and images | Decided | One private bucket; no client-accessible object store |
| A4 | No Redis or broker in Phase 1 | Decided | Postgres outbox and in-process limits |
| A5 | TypeScript and Node.js 24 LTS | Decided | One language across web, API and shared contracts |
| A6 | Turborepo and pnpm monorepo | Decided | Shared contracts and one CI pipeline |
| A7 | TanStack Query, Tailwind, shadcn/ui, RHF and Zod | Decided | Client-side authenticated panels with shared validation |
| A8 | Vitest, Supertest, Playwright and k6 | Decided | Unit, API integration, browser and load coverage |
| A9 | Pino, Sentry and CloudWatch | Decided | Structured logs, error tracking and alarms |
| A10 | GitHub Actions with AWS OIDC and SSM | Decided | No long-lived AWS keys on GitHub |
| A11 | No PostgREST product access | Superseded by A13 | Client uses the API only; Prisma is the application data path |
| A12 | In-process general rate limiter | Decided for Phase 1 | Works on one instance; must move to shared storage before horizontal scaling |
| A13 | Custom auth on AWS RDS PostgreSQL | Decided 2026-11-30 | Argon2id, 15-minute JWT, rotating 30-day refresh sessions; no Supabase |
| A14 | Signup activation and legal consent | Decided 2026-12-01 | `draft` becomes `active` on email verification; `legal_documents`/`user_consents`; public `GET /v1/legal/current` |
| A15 | Teacher onboarding and review loop | Decided 2026-12-05 | Guided resumable wizard, verified mobile change, document manager with preview, bulk decisions with one shared rejection reason, 24-business-hour target, onboarding events and aggregate funnel |
| A16 | Exact teacher class-subject pairs | Decided 2026-12-06 | `teacher_class_subjects` is the source of truth; `teacher_subjects`/`teacher_classes` are derived unions; admin class + subject filters use the exact pair |
| A17 | School onboarding and verification gate | Decided 2026-12-06 | Prepare-only until approved; draft requirements; verified contact phone/email; optional documents; critical edits require re-review; full verification history; state-first district selectors; existing schools grandfathered |
| A18 | PIN-code location support | Deferred (Phase 2) | PIN code is a support layer, never a match key; matching stays district overlap. Phase 1 direction, pending `docs/API.md` and `docs/SCHEMA.md`: bulk-imported PIN master; validate the school PIN and auto-fill a locked district in onboarding (change PIN to change district); saved teacher home address and home PIN (required in onboarding); per-district launched flag; ignore postal Region/Circle/Division because they are coarser than district. Deferred: per-PIN geocoding (lat/lng) and distance/radius ranking. Data source (MVP): data.gov.in “All India Pincode Directory” CSV (`https://www.data.gov.in/sites/default/files/all_india_pin_code.csv`, downloaded with `Invoke-WebRequest -Uri ... -OutFile ... -UseBasicParsing`); import maps `statename/districtname/pincode/officename` to local `states/districts` and applies only safe 1:1 aliases (e.g. `Gurgaon -> Gurugram`). Renamed/split NCR districts (Shahdara, South East Delhi, Nuh, Palwal, Charkhi Dadri, Baghpat, Hapur, Shamli) were seeded from old parent-district rows (taluk/office rules plus one-time India Post lookups for the Delhi splits) and are now `is_launched=true`; these mappings are best-effort and should be replaced by an ops-reviewed district-accurate DoP extract. The reviewed NCR dataset is committed at `apps/api/prisma/data/ncr-pincodes.csv` and loaded with `pnpm --filter api exec tsx src/scripts/import-pincodes.ts --file apps/api/prisma/data/ncr-pincodes.csv --source dop_20251210`. Extension (2026-12-10): requirements store `pincode` and `address` per posting (multi-campus, defaulted from school); requirement PIN resolves and locks `district_id` like school. Location forms (school, teacher home, requirement) are PIN-first (type PIN → resolve → locked state/district); admin list filters remain state → district → area. |

## 3. Retained decision IDs

| ID | Decision | Status | Source |
| --- | --- | --- | --- |
| D1 | Express 5 backend | Decided 2026-11-23 | `docs/TECHNOLOGY.md` §6.1 |
| D2 | GST/TDS and `tax_treatment` | Open; blocks the first real invoice only | `docs/PRD.md` §10 and `docs/TECHNOLOGY.md` §6.1 |
| D9 | In-process drain plus internal job endpoints | Decided | `docs/TECHNOLOGY.md` §6.1 |
| D10 | Whether the INR 6,000 floor is capped | Open; floor is in force | `docs/PRD.md` §10 and `docs/TECHNOLOGY.md` §6.1 |

## 4. O-series questions

| ID | Item | Status | Owner | Blocks |
| --- | --- | --- | --- | --- |
| O1 | Prisma cutover approval and pin update | Closed 2026-11-24 | Engineering | Nothing; pins were updated on approval |
| O2 | Ban duration value | Closed by A13 | - | Ban is indefinite until unban; no duration setting |
| O3 | PITR budget | Open | Owner | Recovery point objective |
| O4 | Meta template approval | Open | Operations | WhatsApp-primary delivery |
| O5 | Domain and DNS owner | Open | Owner | Production launch |
| O6 | Privacy policy and terms review | Open | Legal/Product | Public launch |

`O` items are open questions. They are not the `A1`–`A14` technology decisions. `O1` and `O2` are closed; `O3`–`O6` remain open; `O6` still blocks launch until the placeholder legal documents are reviewed.

## 5. Closed, superseded and launch-gated items

| Item | Status | Resolution | Source |
| --- | --- | --- | --- |
| `D6` in `docs/API.md` (OTP rate-limit enforcement) | Closed | The S-07 pre-launch migration makes the limits Postgres-backed | `docs/API.md` §16.3 and `docs/TECHNOLOGY.md` §25.3 |
| `D6` in `docs/PRD.md` (general rate limiter) | Closed | Renamed `A12`; do not reuse `D6` | `docs/TECHNOLOGY.md` §6.1 |
| `O1` (Prisma approval and pins) | Closed | Approved 2026-11-24; all relevant pins updated | `docs/TECHNOLOGY.md` §25.2 |
| `SYSTEM_ARCHITECTURE.md` v1.1 | Superseded | Replaced by `docs/TECHNOLOGY.md` v1.0 on 2026-11-24 | `SYSTEM_ARCHITECTURE.md` banner |
| `D7`, `D8`, `D11` in the old architecture | Historical | Fixed in the canonical specs; retained for history | `SYSTEM_ARCHITECTURE.md` §17 |
| S-07 (OTP storage and window) | Launch gate | Pre-launch migration: hash, `created_at`, `kind`, index, 48-hour retention | `docs/TECHNOLOGY.md` §25.3 |
| S-08 (outbox claim lease) | Launch gate | Pre-launch migration: `locked_until`, claimable-row and `provider_ref` indexes | `docs/TECHNOLOGY.md` §25.3 |

S-07 and S-08 are implementation gates, not open design questions. They do not add or change an API route, field or error code.

## 6. Architecture records

`ADR-001`–`ADR-017` are the detailed architecture decision records in `docs/TECHNOLOGY.md` §26. They are accepted or transitional there. The `A1`–`A13` table above is the concise decision index; this file does not create a second ADR series.

## 7. Approvals

| Role | Name | Date |
| --- | --- | --- |
| Owner | [fill at sign-off] | [fill] |
| Tech lead | [fill at sign-off] | [fill] |
| Accountant/CA | [fill at sign-off] | [fill] |
| Security reviewer | [fill at sign-off] | [fill] |

The technology blueprint was approved on 2026-11-24. The remaining sign-offs above are placeholders and must be completed by people, not inferred from this register.

## 8. Pins

| Document | Version | Role |
| --- | --- | --- |
| `docs/DECISIONS.md` | v1.7 | This register |
| `docs/PRD.md` | v1.5 | Product scope and product decisions |
| `docs/API.md` | v1.5 | API contract |
| `docs/SCHEMA.md` | v1.6 | v9 baseline plus exact-pair, school-verification and admin-master target schema |
| `docs/TECHNOLOGY.md` | v1.0 | Approved technology blueprint |
| `docs/PERMISSIONS.md` | v1.7 | Access-control specification |
| `docs/PIPELINE.md` | v1.2 | Pipeline state and transition reference |
| `docs/JOBS.md` | v1.4 | Scheduled jobs and recurring process reference |
| `docs/MESSAGES.md` | v1.4 | Message templates and channel reference |
| `docs/SCREENS.md` | v1.7 | Screen inventory and navigation reference |
| `docs/UI_DESIGN.md` | v1.6 | Visual system and component-styling reference |
| `docs/API_ERROR_SPECIFICATION.md` | v2.7 | Envelope and error registry; custom-auth, legal, onboarding and master-data codes |
| `apps/api/prisma/migrations/0001_baseline/migration.sql` | v9 | Baseline schema; initial Prisma migration |
| `apps/api/prisma/seed.sql` | v8 | Reference data; auth and onboarding migrations add 5 keys / 7 rows; school verification adds 2 keys / 3 rows for 22 keys / 50 rows |
| `docs/BUSINESS_RULES.md` | v1.2 | Pipeline, commission, strike and replacement rules |
| `docs/ADMIN_SOP.md` | v1.2 | Admin operations |
| `docs/whatsapp/` | v1.0 | Separate WhatsApp broadcast module doc set; it keeps its own `W-D` series, outside this register |

## 9. Change log

| Version | Date | Change |
| --- | --- | --- |
| v1.7 (PIN location) | 2026-12-09 | Added A18: PIN code as a support layer, with Phase 1 validation/find/launched direction pending API and schema; geocoding and distance/radius ranking deferred to Phase 2. No contract behaviour added. |
| v1.6 (admin master filters) | 2026-12-06 | Aligned pins to API v1.5 (125 endpoint ids; 124 live), PERMISSIONS v1.7, SCREENS v1.7, UI_DESIGN v1.6 and JOBS v1.4. No decision changed. |
| v1.5 (school gate) | 2026-12-06 | Added A17 school onboarding and verification gate; updated counts to 120/35/47. |
| v1.4 (exact pairs) | 2026-12-06 | Added A16 exact teacher class-subject pairs; updated counts to 111/33/47. |
| v1.3 (onboarding) | 2026-12-05 | Added A15 teacher onboarding and review loop; updated counts to 110/32/47 and pinned v1.3/v1.2/v1.1 docs. |
| v1.2 (signup/legal) | 2026-12-01 | Added A14 signup activation and legal consent; role-specific registration, `legal_documents`/`user_consents`, `GET /v1/legal/current`; updated counts to 103/31/47. |
| v1.1 (custom auth) | 2026-11-30 | Added A13/ADR-017: AWS RDS PostgreSQL and custom auth; superseded A11/ADR-006; closed O2; updated ban, error counts, pins and 102/29/46 targets. |
| v1.0 (ui design alignment) | 2026-11-25 | Added `docs/UI_DESIGN.md` v1.0 to pins after the UI design review. No decision changed. |
| v1.0 (screens alignment) | 2026-11-25 | Added `docs/SCREENS.md` v1.0 to pins after the screens review. No decision changed. |
| v1.0 (messages alignment) | 2026-11-25 | Added `docs/MESSAGES.md` v1.0 to pins after the messages review. No decision changed. |
| v1.0 (jobs alignment) | 2026-11-25 | Added `docs/JOBS.md` v1.0 to pins after the jobs review. No decision changed. |
| v1.0 (pipeline alignment) | 2026-11-25 | Added `docs/PIPELINE.md` v1.0 to pins after the pipeline review. No decision changed. |
| v1.0 (permissions alignment) | 2026-11-25 | Added `docs/PERMISSIONS.md` v1.0 to pins after the access-control review. No decision changed. |
| v1.0 | 2026-11-24 | Initial decision register. Records product and commercial decisions, A1–A12 technology decisions, retained D-series IDs, O1–O6, the D6 ID collision, superseded and launch-gated items, approvals and pins. No new contract behaviour. |
