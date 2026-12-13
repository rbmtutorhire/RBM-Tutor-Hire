# Duplicate Documents Report

**Date:** 2026-11-30; updated 2026-12-01  
**Scope:** Root-level source documents and `docs/*.md`  
**Action taken:** Seven obsolete `.docx` files were deleted after approval. On 2026-11-30 `PRD_MVP.txt` v1.11 was merged into `docs/PRD.md` v1.2 and deleted; `ADMIN_SOP.txt` v2.7 was converted to `docs/ADMIN_SOP.md` v1.0 and deleted; `BUSINESS_RULES.txt` v2.8 was converted to `docs/BUSINESS_RULES.md` v1.0 and deleted; `API_SPECIFICATION.txt` v2.9 was reconciled into `docs/API.md` v1.0 and deleted; `NOTIFICATION_INTEGRATION.txt` v2.7 was reconciled into `docs/MESSAGES.md` v1.1, `docs/TECHNOLOGY.md` and `docs/JOBS.md`, then deleted; and `AUTH_ROLES_RBAC.txt` v2.7 was reconciled into `docs/PERMISSIONS.md` v1.1 and deleted. The non-authoritative `final stack.txt`, `school_system.txt` and `teaacher side.txt` were evaluated and deleted. On 2026-12-01 `SYSTEM_ARCHITECTURE.md` was deleted after approval; `idea.docx` was converted to `docs/IDEA_UI_SKETCH.md` and the original was moved to `docs/archive/idea.docx`; `FINAL_DATABASE_CORRECTED_v2.sql` was archived at `docs/archive/FINAL_DATABASE_CORRECTED_v2.sql`, with `apps/api/prisma/migrations/0001_baseline/migration.sql` as the byte-identical executable baseline.

## 1. Bottom line

The `docs/*.md` files are **not copies** of the root `.docx`/`.txt` files. They are newer, rewritten documents that add decisions, contract details and implementation rules. Every version-pinned root source now has a canonical Markdown owner: the PRD in `docs/PRD.md`, the admin playbook in `docs/ADMIN_SOP.md`, the rulebook in `docs/BUSINESS_RULES.md`, the API in `docs/API.md`, notifications in `docs/MESSAGES.md`/`docs/TECHNOLOGY.md`/`docs/JOBS.md`, and roles/permissions in `docs/PERMISSIONS.md`.

**Do not delete the Markdown documents without a replacement decision.** The only genuine duplication is between some `.docx` and `.txt` files of the same name, and even those pairs are not byte-identical. The `.docx` copies were all older versions than their `.txt` counterparts and contained no comments, tracked changes, headers or footnotes; the seven obsolete Word files were deleted after approval. `SYSTEM_ARCHITECTURE.md` was deleted on 2026-12-01; `idea.docx` was converted to `docs/IDEA_UI_SKETCH.md` and archived at `docs/archive/idea.docx`; `FINAL_DATABASE_CORRECTED_v2.sql` was archived at `docs/archive/FINAL_DATABASE_CORRECTED_v2.sql` and the executable baseline now lives at `apps/api/prisma/migrations/0001_baseline/migration.sql`. Each further deletion requires a new review and approval.

## 2. What is actually duplicated

| Group | Files | Relationship | Finding |
| --- | --- | --- | --- |
| PRD | `PRD_MVP.docx`, `PRD_MVP.txt`, `docs/PRD.md` | Source pair plus derivative | `.docx` 1.9 and `.txt` v1.11 were merged into `docs/PRD.md` v1.2 and deleted; `docs/PRD.md` is the sole PRD source. |
| API | `API_SPECIFICATION.docx`, `API_SPECIFICATION.txt`, `docs/API.md` | Source pair plus Markdown replacement | `.txt` was v2.9 with 93 operations; `docs/API.md` v1.0 reconciles it to 102 custom-auth operations. The source was deleted after audit. |
| Auth/RBAC | `AUTH_ROLES_RBAC.docx`, `AUTH_ROLES_RBAC.txt`, `docs/PERMISSIONS.md` | Source pair plus Markdown replacement | `.txt` v2.7 was reconciled into `docs/PERMISSIONS.md` v1.1; deleted after audit. |
| Notifications | `NOTIFICATION_INTEGRATION.docx`, `NOTIFICATION_INTEGRATION.txt`, `docs/MESSAGES.md` | Source pair plus Markdown replacement | `.txt` v2.7 was reconciled into `docs/MESSAGES.md` v1.1, with provider config in `docs/TECHNOLOGY.md` and delivery in `docs/JOBS.md`; deleted after audit. |
| Admin SOP | `ADMIN_SOP.docx`, `ADMIN_SOP.txt` | Source pair plus Markdown replacement | `docs/ADMIN_SOP.md` v1.0 is the converted operations playbook; the `.txt` source was deleted after review and approval. |
| Business rules | `BUSINESS_RULES.docx`, `BUSINESS_RULES.txt` | Source pair plus Markdown replacement | `docs/BUSINESS_RULES.md` v1.0 consolidates the rulebook; the `.txt` source was deleted after review and approval. |
| Tech stack | `final stack.docx`, `final stack.txt`, `docs/TECHNOLOGY.md` | Fragment plus source plus derivative | The `.docx` contained only a short stack fragment; `.txt` was the longer summary; both were retired and `docs/TECHNOLOGY.md` is the approved blueprint. |

The `.docx`/`.txt` pairs are near-duplicates, not exact duplicates. Visible-text similarity ranged from about 0.84 to 0.97 for the main source pairs. The extraction can miss tables, text boxes or formatting, so Word-only content may still exist.

## 3. Root file assessment

| File | Role | Markdown counterpart | Delete now? | Recommendation |
| --- | --- | --- | --- | --- |
| `PRD_MVP.txt` | Canonical PRD source v1.11 | `docs/PRD.md` v1.2 | Deleted 2026-11-30 | Merged into `docs/PRD.md` after approval; no unique content remains. |
| `PRD_MVP.docx` | Older Word copy of the PRD | `docs/PRD.md` | Deleted 2026-11-30 | Removed after approval; `.txt` v1.11 was later merged and deleted too. |
| `API_SPECIFICATION.txt` | Canonical API source v2.9 | `docs/API.md` v1.0 | Deleted 2026-11-30 | Reconciled and audited; source removed after approval. |
| `API_SPECIFICATION.docx` | Older Word copy of the API spec | `docs/API.md` v1.0 | Deleted 2026-11-30 | Removed after approval; `.txt` v2.9 was later reconciled and deleted too. |
| `AUTH_ROLES_RBAC.txt` | Canonical RBAC source v2.7 | `docs/PERMISSIONS.md` v1.1 | Deleted 2026-11-30 | Reconciled and audited; `docs/PERMISSIONS.md` now owns the role, trust-state and route-access rules. |
| `AUTH_ROLES_RBAC.docx` | Older Word copy | `docs/PERMISSIONS.md` | Deleted 2026-11-30 | Removed after approval; `.txt` v2.7 was later reconciled and deleted too. |
| `NOTIFICATION_INTEGRATION.txt` | Canonical notification source v2.7 | `docs/MESSAGES.md` v1.1; `docs/TECHNOLOGY.md`; `docs/JOBS.md` | Deleted 2026-11-30 | Reconciled and audited; provider setup, templates and delivery mechanics now have canonical owners. |
| `NOTIFICATION_INTEGRATION.docx` | Older Word copy | `docs/MESSAGES.md` | Deleted 2026-11-30 | Removed after approval; `.txt` v2.7 was later reconciled and deleted too. |
| `ADMIN_SOP.txt` | Canonical operations playbook v2.7 | `docs/ADMIN_SOP.md` v1.0 | Deleted 2026-11-30 | Converted and reconciled to the current contracts; source removed after approval. |
| `ADMIN_SOP.docx` | Older Word copy | `docs/ADMIN_SOP.md` v1.0 | Deleted 2026-11-30 | Removed after approval; `.txt` v2.7 was later converted and deleted too. |
| `BUSINESS_RULES.txt` | Canonical business-rules source v2.8 | `docs/BUSINESS_RULES.md` v1.0 | Deleted 2026-11-30 | Converted and reconciled to the current contracts; source removed after approval. |
| `BUSINESS_RULES.docx` | Older Word copy | `docs/BUSINESS_RULES.md` v1.0 | Deleted 2026-11-30 | Removed after approval; `.txt` v2.8 was later converted and deleted too. |
| `final stack.txt` | Non-authoritative stack summary | `docs/TECHNOLOGY.md` | Deleted 2026-11-30 | Superseded; no unique content remained. |
| `final stack.docx` | Short fragment, not the full text | `docs/TECHNOLOGY.md` | Deleted 2026-11-30 | Removed after approval; `.txt` retained. |
| `SYSTEM_ARCHITECTURE.md` | Superseded architecture v1.1 | `docs/TECHNOLOGY.md` | Deleted 2026-12-01 | Deleted after approval; `docs/TECHNOLOGY.md` is the architecture authority. |
| `docs/API_ERROR_SPECIFICATION.md` | Current error specification v2.3 | None | No | Keep. It is a live contract input, not a duplicate. |
| `docs/archive/FINAL_DATABASE_CORRECTED_v2.sql` | Archived database baseline v9 | `apps/api/prisma/migrations/0001_baseline/migration.sql` | Moved 2026-12-01 | Moved from the root; the byte-identical executable copy is `0001_baseline`. `docs/SCHEMA.md` remains the human-readable reference. |
| `apps/api/prisma/seed.sql` | Seed baseline v8 | `docs/MESSAGES.md`, `docs/SCHEMA.md` | Moved 2026-12-01 | Moved from the root; run with `pnpm --filter @rbm/api db:seed`. It is the row-level baseline, not a migration. |
| `idea.docx` | Original idea/visual input; no extracted paragraphs | `docs/IDEA_UI_SKETCH.md` | Converted 2026-12-01 | Converted to Markdown and moved to `docs/archive/idea.docx`; the sketch is historical and non-authoritative. |
| `school_system.txt` | Raw school-side notes | `docs/SCREENS.md`, `docs/UI_DESIGN.md` | Deleted 2026-11-30 | Evaluated; its rules and conflicts are recorded in the screen docs. |
| `teaacher side.txt` | Raw teacher-side notes | `docs/SCREENS.md`, `docs/UI_DESIGN.md` | Deleted 2026-11-30 | Evaluated; its rules and conflicts are recorded in the screen docs. |

## 4. Why the Markdown files must stay

1. `docs/PRD.md`, `docs/API.md`, `docs/PERMISSIONS.md`, `docs/MESSAGES.md`, `docs/SCHEMA.md`, `docs/TECHNOLOGY.md` and the other Markdown files are the current implementation contract.
2. They contain changes the root sources do not: 103 operations, custom auth on AWS RDS, 31 tables, 47 error codes, 18 templates, signup/legal consent and the revised delivery plan.
3. Every version-pinned root source has now been converted or reconciled into a canonical Markdown document.
4. The PRD, admin playbook, business rules, API, notifications and permissions now have canonical Markdown owners. The SQL files and `docs/API_ERROR_SPECIFICATION.md` still have no equivalent Markdown replacement.

## 5. Deletion readiness check

The Word files were checked for version numbers, comments, tracked changes, headers and footnotes. All seven source `.docx` files are older than their `.txt` counterparts; no Word-only review material was found.

| Word file | Word version | Text source | Text version | Finding |
| --- | --- | --- | --- | --- |
| `PRD_MVP.docx` | 1.9 | `PRD_MVP.txt` | 1.11 | Older; superseded |
| `API_SPECIFICATION.docx` | 2.7 | `API_SPECIFICATION.txt` | 2.9 | Older; superseded |
| `AUTH_ROLES_RBAC.docx` | 2.5 | `AUTH_ROLES_RBAC.txt` | 2.7 | Older; superseded |
| `NOTIFICATION_INTEGRATION.docx` | 2.5 | `NOTIFICATION_INTEGRATION.txt` | 2.7 | Older; superseded |
| `ADMIN_SOP.docx` | 2.5 | `ADMIN_SOP.txt` | 2.7 | Older; superseded |
| `BUSINESS_RULES.docx` | 2.6 | `BUSINESS_RULES.txt` | 2.8 | Older; superseded |
| `final stack.docx` | none | `final stack.txt` | none | Short fragment; all paragraphs match the `.txt` |
| `idea.docx` | none | `docs/IDEA_UI_SKETCH.md` | Converted 2026-12-01 | Unique visual/source file; converted and archived, not a duplicate |

No Markdown update is required before deleting the older `.docx` copies: the Markdown files were derived from the newer `.txt` sources, not from the older Word files.

**Deleted after approval:** the first seven `.docx` files in the table above (2026-11-30), plus `PRD_MVP.txt`, `ADMIN_SOP.txt`, `BUSINESS_RULES.txt`, `API_SPECIFICATION.txt`, `NOTIFICATION_INTEGRATION.txt` and `AUTH_ROLES_RBAC.txt` after their Markdown replacements were approved, plus the evaluated `final stack.txt`, `school_system.txt` and `teaacher side.txt`, plus `SYSTEM_ARCHITECTURE.md` on 2026-12-01.  
**Converted:** `idea.docx` to `docs/IDEA_UI_SKETCH.md`; original archived at `docs/archive/idea.docx`.  
**Kept:** `.sql`, `docs/API_ERROR_SPECIFICATION.md` and `docs/*.md`.

## 6. Cleanup status

**Completed**

- The SQL files and every `docs/*.md` remain.
- `SYSTEM_ARCHITECTURE.md` was deleted on 2026-12-01 after approval; `docs/TECHNOLOGY.md` is the architecture authority.
- `idea.docx` was converted to `docs/IDEA_UI_SKETCH.md`; the original is archived at `docs/archive/idea.docx`.
- Run the documentation validator and search for broken file references after any future move.

**Remaining rule**

- Delete a source file only after confirming the replacement Markdown contains all substantive content and no Word-only tables, comments or tracked changes matter.
- Never delete both members of a source pair without an approved Markdown replacement that contains all substantive content.
- Never delete `*.sql` or `docs/API_ERROR_SPECIFICATION.md` without an explicit replacement decision.

## 7. Archive layout (not used)

```text
archive/
  source-docs/
    PRD_MVP.docx
    API_SPECIFICATION.docx
    AUTH_ROLES_RBAC.docx
    NOTIFICATION_INTEGRATION.docx
    ADMIN_SOP.docx
    BUSINESS_RULES.docx
    final stack.docx
  historical/
    SYSTEM_ARCHITECTURE.md
```

No archive copy was created; the seven obsolete `.docx` files were deleted under the approved option. The layout below is retained as a future option only.

## 8. Decision made

Option 1 was selected on 2026-11-30: the seven obsolete `.docx` files were deleted, while `idea.docx`, the SQL files, `SYSTEM_ARCHITECTURE.md` and all Markdown were kept. No Markdown update was required for those deletions.

On 2026-12-01, `SYSTEM_ARCHITECTURE.md` was deleted after approval. `idea.docx` was audited against `docs/PRD.md` and `docs/SCREENS.md`, converted to `docs/IDEA_UI_SKETCH.md`, and the original was moved to `docs/archive/idea.docx`. The audit found no unique canonical requirement.

`PRD_MVP.txt` v1.11 was then merged into `docs/PRD.md` v1.2 and deleted on 2026-11-30 with approval. `PRD_MVP.docx` had already been deleted. `docs/PRD.md` is now the sole PRD source.

`ADMIN_SOP.txt` v2.7 was converted to `docs/ADMIN_SOP.md` v1.0 and deleted on 2026-11-30 with approval. The playbook now uses the custom-auth, current-endpoint and 18/43-template contracts.

`BUSINESS_RULES.txt` v2.8 was converted to `docs/BUSINESS_RULES.md` v1.0 and deleted on 2026-11-30 with approval. The rulebook now uses custom auth, current endpoints, system-generated invoice numbering and 18/43 notifications, and records the remaining API gaps.

`API_SPECIFICATION.txt` v2.9 was reconciled into `docs/API.md` v1.0 and deleted on 2026-11-30 with approval. The audit mapped 93 source operations to 102 custom-auth operations, retired the Supabase auth model and recorded the removed source-only endpoints in `docs/API.md` section 16.1.

`NOTIFICATION_INTEGRATION.txt` v2.7 was reconciled into `docs/MESSAGES.md` v1.1, `docs/TECHNOLOGY.md` and `docs/JOBS.md` and deleted on 2026-11-30 with approval.

`AUTH_ROLES_RBAC.txt` v2.7 was reconciled into `docs/PERMISSIONS.md` v1.1 and deleted on 2026-11-30 with approval. The multi-device rule was retained; stale Supabase and extra-permission claims remain documented as retired-source gaps.

`final stack.txt`, `school_system.txt` and `teaacher side.txt` were evaluated and deleted on 2026-11-30 with approval. Their unique screen rules were already represented in `docs/SCREENS.md` and `docs/UI_DESIGN.md`; the stack summary had no unique content beyond `docs/TECHNOLOGY.md`.
