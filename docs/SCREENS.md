# Screens Specification

Version: Final v2.0 (2026-12-18)

| Field | Value |
| --- | --- |
| Status | Final v2.0. This document owns the Phase 1 screen inventory, route areas, role gates, screen states and screen-to-API mapping. |
| Scope | Public, auth, teacher, school, admin and shared operational screens for the Phase 1 web app. |
| One line | The server decides access; screens expose only what the role may read; a missing API surface is a gap, never a reason to invent a screen or action. |
| Authority | `docs/API.md` owns routes, guards, payloads and errors. `docs/PERMISSIONS.md` owns role scopes and projections. This document owns screen composition and navigation. |
| Derived from | `docs/PRD.md` v1.5; `docs/BUSINESS_RULES.md` v1.2; `docs/ADMIN_SOP.md` v1.2; `apps/api/prisma/seed.sql` v8; `apps/api/prisma/migrations/0001_baseline/migration.sql` v9; `docs/API.md` 127 endpoint ids; `docs/PERMISSIONS.md` v1.7; `docs/PIPELINE.md` v1.2; `docs/JOBS.md` v1.4; `docs/MESSAGES.md` v1.4; `docs/TECHNOLOGY.md` v1.0; `docs/SCHEMA.md` v1.6; `docs/DECISIONS.md` v1.6; `docs/UI_DESIGN.md` v1.6. |

## 0. How to use this document

### 0.1 Authority

1. `docs/API.md` is the only source of routes, guards, request fields, response fields and error codes.
2. `docs/PERMISSIONS.md` is the only source of role scope and field exposure.
3. `docs/PIPELINE.md` is the only source of pipeline stage meaning.
4. `docs/MESSAGES.md` is the only source of notification content.
5. `docs/TECHNOLOGY.md` owns the Next.js App Router, route areas, responsive intent, accessibility target and frontend stack.
6. This document owns screen composition, screen identifiers, navigation and screen states. It does not add an API route, field, permission or error code.
7. `docs/UI_DESIGN.md` owns visual tokens, components, spacing, typography and interaction styling. This document does not define visual design.
8. `docs/PRD.md` owns product intent. Where it promises a screen with no API support, section 11 records the gap.
9. The sketch files are non-authoritative. They use older endpoint numbers and must not override this document.
10. `SYSTEM_ARCHITECTURE.md` v1.1 is superseded and is never a screen source.

### 0.2 Route areas and leaf paths

The three authenticated route areas are authoritative from `docs/TECHNOLOGY.md`:

- `/teacher`
- `/school`
- `/admin`

The only explicitly specified leaf path is `/teacher/requests/{id}` from `docs/MESSAGES.md`. Other leaf paths in this document are proposed information architecture, not API contract. They may change without a contract change as long as the route area and role gate stay correct.

### 0.3 Screen identifiers

| Prefix | Area |
| --- | --- |
| `SCR-AUTH` | Public and authenticated account screens |
| `SCR-T` | Teacher |
| `SCR-S` | School |
| `SCR-A` | Admin |
| `SCR-G` | Global shell and shared surfaces |
| `SCR-X` | Unsupported or explicitly excluded |

These identifiers are documentation keys. They are not API operation numbers and do not collide with schema S-IDs.

### 0.4 Source conflicts and interpretations

| Item | Handling in this document |
| --- | --- |
| Sketch files say teacher contact is masked until `sent_to_school`. | Wrong. A school never sees teacher phone or email at any stage. Follow `docs/PERMISSIONS.md`. |
| Sketch files use older endpoint numbers. | Do not use them. All endpoints in this document are from `docs/API.md`. |
| PRD promises an admin failed-notification view and redelivery. | No API route exists. Do not build or link it. |
| PRD promises admin settings or site configuration. | No API route exists. Only terms and templates are writable. |
| PRD promises an admin sourced pool. | No route creates `sourced`. Do not show “Add to pool”; use 8.1 to send. |
| PRD promises admin rejection at any stage with a reason. | 8.22 accepts status only. The reason is logged, not persisted. |
| Dashboards imply aggregate counts. | No aggregate endpoint exists. Compose from paginated lists or add a contract endpoint. |
| School pipeline tabs imply server-side filters. | 8.13 has no status filter. Tabs are client-side and must respect pagination. |
| Admin kanban implies counts per column. | No aggregate endpoint. Use filtered 8.2 calls or full pagination. |
| `stage_history` is presented as history. | It is synthesised from surviving timestamps. Label it “Stage history,” never “Audit log.” |
| 8.16 wording includes `joined`. | Treat `joined` as terminal in the UI. Do not show a school reject action after joining. |
| Replacement commission is inconsistent across sources. | Do not assert a replacement model in the UI. Follow the API and flag the conflict. |
| 8.21 accepts `salary_confirmed` as a boolean. | The UI must require `true`; the service must refuse `false`. |
| Teacher list projection lacks rejection reason. | 7.1 now returns `rejection_reason`; show it only where the API returns it. Do not invent a list reason for other rows. |
| Teacher request projection omits experience and seats. | Do not render fields that 8.3 or 8.4 do not return. |
| Profile completion percentage is requested in prose. | API returns only a boolean and `current_step`. Show completion steps, not a fabricated percentage. |
| Document download and per-document verification are implied. | Teacher/admin preview exists (5.26, 7.13); download and per-document verification do not. Do not build them. |
| Teacher can message the school. | False. Teacher has no free-text send route; the thread is read-only. |
| Unread notification counts are implied. | 10.1 is history only. Do not show an unread badge. |
| Admin can unban a teacher. | No unban route is documented. Show status only; do not add an unban action. |

## 1. Scope and invariants

1. The frontend is a Next.js App Router application with three role areas.
2. The teacher area is mobile-first. The school and admin areas are desktop-first.
3. The server is authoritative for access. Hiding a button is not authorization.
4. No screen performs optimistic writes. Wait for the API response and invalidate affected queries.
5. No screen derives money. Render exact amounts returned by the API.
6. No screen reveals data outside the role projection, even if the data exists in a client cache.
7. No screen invents a route. Unsupported actions are hidden or shown as unavailable with no fake success.
8. No screen adds real-time behaviour. Use refetch on focus and polling only where needed.
9. The client must handle `401`, `403`, `404`, `409`, `429`, `500` and network failure with a defined state.
10. The client must not retry a write blindly. Reuse the same business action only when the contract makes it idempotent.
11. Countdowns use server `expires_at`. At zero, refetch; never locally mark a request expired.
12. Terms render as text, never as HTML.
13. Uploads go directly to S3 through a presigned URL. No file bytes pass through the API.
14. The app meets WCAG 2.1 AA for labels, focus, keyboard use, contrast and error announcements.
15. The teacher core journey must work at 360 pixels wide without horizontal scroll.
16. No screen shows teacher contact details to a school.
17. No screen shows school contact details to a teacher.
18. The school name is shown to a teacher only after `joined`.
19. No school screen shows commission, invoice, payment, rate or payer data.
20. No screen shows OTP values in notification history, logs or error text.

## 2. Screen inventory

### 2.1 Auth and account

| ID | Screen | Gate | Primary endpoints |
| --- | --- | --- | --- |
| `SCR-AUTH-01` | Register | Public | 1 register |
| `SCR-AUTH-02` | Verify email | Public link | 97 verify-email |
| `SCR-AUTH-03` | Login | Public | 94 login |
| `SCR-AUTH-04` | Forgot or reset password | Public | 99 forgot, 100 reset |
| `SCR-AUTH-05` | Verify mobile | Authenticated | 3 verify, 4 resend |
| `SCR-AUTH-06` | Session and sign-out | Authenticated | 2 session, 96 logout |
| `SCR-AUTH-07` | Admin invite accept | Invited email | 102 accept |
| `SCR-AUTH-08` | Change password | Authenticated | 101 change-password |

### 2.2 Teacher

| ID | Screen | Gate | Primary endpoints |
| --- | --- | --- | --- |
| `SCR-T-01` | Dashboard | Teacher | 8.3, 8.6, 9.6 |
| `SCR-T-02` | Teaching Requests | Teacher | 8.3 |
| `SCR-T-03` | Request detail | Teacher, own row | 8.4, 8.5, 8.7, 8.11 |
| `SCR-T-04` | My Responses | Teacher | 8.3 filtered client-side |
| `SCR-T-05` | Interviews | Teacher | 8.6 |
| `SCR-T-06` | My Jobs | Teacher | 8.3, 9.6, 9.7, 9.11, 9.12 |
| `SCR-T-07` | Onboarding wizard | Teacher | 5.1-5.7, 5.27 |
| `SCR-T-08` | Documents | Teacher | 5.25 list, 5.26 preview, 5.5 presign, 5.6 register |
| `SCR-T-09` | Agreement | Teacher | 5.21 read, 5.22 accept |
| `SCR-T-10` | Commissions | Teacher | 9.6, 9.7 |
| `SCR-T-11` | Invoices | Teacher | 9.11, 9.12 |
| `SCR-T-12` | Notifications | Teacher | 10.1 |
| `SCR-T-13` | Message thread | Teacher, own request | 8.7, 8.11 |
| `SCR-T-14` | Onboarding status and resubmit | Teacher | 5.1, 5.7, 5.25, 5.27 |
| `SCR-T-15` | Change mobile | Teacher | 4.17, 3 verify, 4 resend |

### 2.3 School

| ID | Screen | Gate | Primary endpoints |
| --- | --- | --- | --- |
| `SCR-S-01` | Dashboard | School | 6.2, 8.13, 10.1 |
| `SCR-S-02` | Requirements | School | 6.2 |
| `SCR-S-03` | Create Requirement | School, not blocked | 6.1, 6.5 |
| `SCR-S-04` | Requirement pipeline | School, own requirement | 6.3, 8.13 |
| `SCR-S-05` | Candidate detail | School, own requirement | 8.14-8.21 |
| `SCR-S-06` | Schedule interview | School, `selected` | 8.17 |
| `SCR-S-07` | Interview result or no-show | School, `interview_scheduled` | 8.18, 8.19 |
| `SCR-S-08` | Mark joined | School, `final_selected` | 8.21 |
| `SCR-S-09` | School profile | School | 5.8, 5.9, 5.29-5.37 |
| `SCR-S-10` | Messages and notes | School, own requirement | 8.10, 8.11, 8.14 |
| `SCR-S-11` | Notifications | School | 10.1 |
| `SCR-S-12` | Verification or blocked state | School | 5.8, 5.9, 6.2, 8.13 |
| `SCR-S-13` | School onboarding wizard | School, `onboarding_version = 2` | 5.8, 5.9, 5.29-5.37, 5.10, 5.11 |

### 2.4 Admin

| ID | Screen | Gate | Primary endpoints |
| --- | --- | --- | --- |
| `SCR-A-01` | Dashboard | Admin | 6.2, 7.1, 8.2, 9.1, 9.9 |
| `SCR-A-02` | Teacher approvals | Admin | 7.1-7.4, 7.12-7.13 |
| `SCR-A-03` | Teacher search and pool | Admin | 7.1 |
| `SCR-A-04` | Teacher detail | Admin | 7.2-7.6, 7.13 |
| `SCR-A-05` | School list | Admin | 7.7 |
| `SCR-A-06` | School detail and verification | Admin | 7.8-7.11 |
| `SCR-A-07` | Requirements | Admin | 6.2, 6.4, 6.5 |
| `SCR-A-08` | Send request | Admin | 8.1 |
| `SCR-A-09` | Requests and pipeline | Admin | 8.2 |
| `SCR-A-10` | Pipeline card and resync | Admin | 8.2, 8.22 |
| `SCR-A-11` | Send to school | Admin | 8.12 |
| `SCR-A-12` | Messages | Admin | 8.8, 8.9 |
| `SCR-A-13` | Commissions | Admin | 9.1 |
| `SCR-A-14` | Commission detail | Admin | 9.2-9.5, 9.8, 9.15, 9.16 |
| `SCR-A-15` | Invoices | Admin | 9.9 |
| `SCR-A-16` | Invoice detail | Admin | 9.10, 9.13, 9.14 |
| `SCR-A-17` | Notification templates | Admin | 10.2-10.4 |
| `SCR-A-18` | Master data | Admin | 5.15-5.20, 121-125 |
| `SCR-A-19` | Terms | Admin | 5.23 |
| `SCR-A-20` | Admin invite | Admin | 4.5 |
| `SCR-A-21` | Ban modal | Admin | 4.6 |
| `SCR-A-22` | Notifications | Admin | 10.1 |
| `SCR-A-23` | Onboarding funnel | Admin | 7.14 |

### 2.5 Global and shared

| ID | Area | Gate | Purpose |
| --- | --- | --- | --- |
| `SCR-G-01` | App shell and role navigation | Authenticated | Role-aware layout, route guard and sign-out |
| `SCR-G-02` | Notification bell and history | Authenticated | Open 10.1 history |
| `SCR-G-03` | Loading, empty, error and conflict states | All | Shared state contract |

### 2.6 Unsupported screens

| ID | Screen | Status |
| --- | --- | --- |
| `SCR-X-01` | Failed notifications and redelivery | No API route; do not build |
| `SCR-X-02` | Settings or site configuration | No API route; do not build |
| `SCR-X-03` | Sourced pool management | No route creates `sourced`; do not build |
| `SCR-X-04` | Admin agreement reader | No admin read route; do not build |
| `SCR-X-05` | Teacher create, delete, role change, admin self-profile, school profile edit | No API routes; do not build |

## 3. Navigation model

### 3.1 Auth

```text
/auth
  /auth/register
  /auth/verify-email
  /auth/login
  /auth/forgot-password
  /auth/reset-password
  /auth/verify-mobile
  /auth/change-password
  /auth/invite
```

### 3.2 Teacher

Mobile-first bottom navigation:

- Home
- Requests
- Interviews
- Jobs
- More

More contains Commissions, Invoices, Onboarding and Notifications. Documents and Agreement live inside onboarding.

Proposed leaf paths:

```text
/teacher
/teacher/requests
/teacher/requests/{id}
/teacher/responses
/teacher/interviews
/teacher/jobs
/teacher/commissions
/teacher/invoices
/onboarding/teacher
/onboarding/teacher/{step}
/teacher/notifications
```

### 3.3 School

Desktop-first sidebar:

- Dashboard
- Requirements
- Profile
- Notifications

Messages and notes live inside requirement and candidate contexts. There is no standalone inbox.

Proposed leaf paths:

```text
/school
/school/requirements
/school/requirements/new
/school/requirements/{id}
/school/requirements/{id}/candidates/{candidateId}
/school/profile
/school/notifications
```

### 3.4 Admin

Desktop-first sidebar:

- Dashboard
- Approvals
- Teachers
- Schools
- Requirements
- Pipeline
- Commissions
- Invoices
- Content
- Notifications

Approvals contains the pending teacher queue and the onboarding funnel. Content contains Templates, Master data and Terms. Admin invites and bans are actions inside the relevant screens, not primary navigation.

Proposed leaf paths:

```text
/admin
/admin/approvals
/admin/onboarding/funnel
/admin/teachers
/admin/teachers/{id}
/admin/schools
/admin/schools/{id}
/admin/requirements
/admin/requests
/admin/commissions
/admin/commissions/{id}
/admin/invoices
/admin/invoices/{id}
/admin/templates
/admin/masters
/admin/terms
/admin/notifications
```

### 3.5 Navigation rules

| State | Navigation |
| --- | --- |
| No session | Public auth routes only |
| Session | Normal role routes |
| Teacher or school draft (not submitted) | Onboarding wizard; operational routes redirect until submitted |
| Teacher unverified | Teacher shell; request actions blocked |
| Teacher pending or rejected | Teacher shell; sourcing hidden; profile shows status |
| School pending | School shell; requirements allowed; candidate sourcing hidden |
| School blocked | School shell; reads available; write actions disabled |
| Suspended or banned | Sign-out or blocked state; no role shell |
| Wrong role | Redirect to own route area or 403 screen |
| Admin | Admin shell only |

No screen may expose another role's navigation. No client route guard replaces the server guard.

## 4. Global screen contract

### 4.1 Loading

- Use skeletons that preserve layout.
- Disable submit actions while a write is in flight.
- Do not show zero counts before the first load.
- Do not show an empty state before the first response.

### 4.2 Empty

- Each list has a specific empty message and a primary next action where one exists.
- An empty pipeline column is not an error.
- An empty notification history is not an error.
- An empty search result states that no match exists.

### 4.3 Errors

| Condition | Behaviour |
| --- | --- |
| `401 AUTH_INVALID` or `AUTH_EXPIRED` | Refresh once; retry original request; on failure sign out to `/auth` |
| `403 NO_LOCAL_ACCOUNT` | Sign out; show support message; no retry loop |
| `403 FORBIDDEN` | Hide or disable the action; do not reveal resource existence |
| `404` | “Not found or not available”; no metadata leakage |
| `409` | Map the code to an inline state conflict; refresh the affected query |
| `429` | Honour `Retry-After`; disable submit; show countdown |
| `500` or `502` | Generic message with request id; retry allowed |
| Network failure | Preserve form state; show retry |
| Validation `400` | Show field errors from the server |

### 4.4 Success

- Invalidate affected queries.
- Show a toast or inline confirmation.
- Navigate only when the source flow requires it.
- Do not show a success state before the server confirms.

### 4.5 Money and terms

- Render money exactly as returned.
- Do not calculate commission, tax, totals or balances in the client.
- Render terms as text.
- Do not render user-supplied HTML.

### 4.6 Uploads

- Request a presigned URL from 5.5.
- Upload directly to S3.
- Register the key through 5.6.
- Show progress, cancel and retry.
- Do not send file bytes through the API.

### 4.7 Accessibility and responsiveness

- WCAG 2.1 AA.
- Visible focus, labelled controls, keyboard order and announced errors.
- Teacher core journey usable at 360 pixels.
- School and admin tables usable at 1280 pixels without hidden critical actions.
- No horizontal scroll for core teacher actions.

### 4.8 Refresh

- No WebSocket, SSE or real-time subscription.
- Refetch on window focus.
- Poll only where a pending state must change without user action.
- A countdown uses server `expires_at`; at zero refetch and show the server state.

## 5. Auth and onboarding screens

### 5.1 Screen details

| ID | Purpose | Actions | Shows | Hides and states |
| --- | --- | --- | --- | --- |
| `SCR-AUTH-01` | Create account and choose teacher or school | 103 legal current; 1 register | Email, password, mobile, role; teacher `full_name`; school `school_name` and `contact_person`; required terms/privacy consent with links | No local user before submit; email/mobile duplicate, weak password, stale legal version, check-inbox; no admin self-selection |
| `SCR-AUTH-02` | Verify email | 97 verify-email | Token from email; resend 98; on success session created and role onboarding opens | Success or expired/used link; resend available; no separate sign-in step; no app data before success |
| `SCR-AUTH-03` | Sign in | 94 login | Email, password | No mobile or OTP login; invalid credentials, unverified email, suspended, locked |
| `SCR-AUTH-04` | Reset password | 99 forgot, 100 reset | Email; new password from link | Generic success; no account enumeration; reset revokes all sessions |
| `SCR-AUTH-05` | Verify mobile | 3 verify, 4 resend | Masked mobile, OTP field, cooldown | Invalid, expired, rate-limited; resend disabled during cooldown |
| `SCR-AUTH-06` | Session and sign-out | 2 session, 96 logout | Role-aware shell | Expired access refreshes once; `NO_LOCAL_ACCOUNT` signs out; no local user creation here |
| `SCR-AUTH-07` | Admin invite accept | 102 accept | Invite context, password | No self-serve admin registration; invalid/expired invite |
| `SCR-AUTH-08` | Change password | 101 change-password | Current and new password | Revokes other sessions; current-password failure |

### 5.2 Teacher onboarding flow

| Step | Screens | API | Result | Gate |
| --- | --- | --- | --- | --- |
| 1 | `SCR-AUTH-01` | 1 register | Local user and draft teacher | None |
| 2 | `SCR-AUTH-02` | 97 verify-email | Email verified, account active, access token and refresh cookie; redirect to onboarding | Valid token |
| 3 | `SCR-AUTH-05` / `SCR-T-07` | 3 and 4 | `whatsapp_verified`; wizard can start | Valid OTP |
| 4 | `SCR-T-07` | 5.2 base, 5.3 domain, 5.4/5.11b locations (home area), 5.21/5.22 agreement | Saved sections; resumable from `current_step` | Auth; agreement accepted before submit |
| 5 | `SCR-T-08` | 5.25, 5.26, 5.5, 5.6 | Current photo, certificate and resume; preview, retry, replace | Auth; allowlisted type and size |
| 6 | `SCR-T-07` / `SCR-T-14` | 5.7 submit | `pending`; `submitted_for_review_at` set; confirmation and 24-business-hour expectation | All base fields except `about`, at least one qualification, documents, agreement |
| 7 | `SCR-T-14` | 5.1, 5.7 | Approved, rejected with reason, or pending; rejected teacher follows guided correction and resubmits | Approved/rejected state |

The wizard is linear on first completion but every saved section is resumable. Show progress by completed steps and `current_step`, never as a fabricated percentage. Mobile verification is step 1 of the wizard, not a separate dead-end screen.

### 5.3 School onboarding flow

| Step | Screens | API | Result | Gate |
| --- | --- | --- | --- | --- |
| 1 | `SCR-AUTH-01` | 1 register | Local user and draft school | None |
| 2 | `SCR-AUTH-02` | 97 verify-email | Email verified, account active, access token and refresh cookie; redirect to onboarding | Valid token |
| 3 | `SCR-S-13` | 5.8 | Identity: legal name, school type, board, website, established year; saved section | Auth; name required |
| 4 | `SCR-S-13` | 5.10, 5.11, 5.11b, 5.8 | Location: state, then district, then area (PIN); saved section | Auth; district optional until submit |
| 5 | `SCR-S-13` | 5.8, 5.29-5.32 | Authorized contact: contact person, phone and email; verify both; saved section | Auth; phone and email verified before submit |
| 6 | `SCR-S-13` | 5.33-5.37 | Optional documents: registration certificate, board recognition, address proof, signatory ID; upload, preview, replace, remove | Auth; allowlisted type and size |
| 7 | `SCR-S-13` | 5.8, 5.9 | Review and submit: full summary, readiness checklist, submit | Required fields and verified contacts; documents optional |
| 8 | `SCR-S-12` | 5.1, 5.9 | `pending` until 7.9 approves or rejects; rejected shows reason and correction links; approved unlocks publishing | Approved or rejected state |
| 9 | `SCR-S-02` / `SCR-S-03` | 6.1, 6.5 | Draft a requirement before approval; explicit publish after approval | `draft`; `open` requires `approved` |

The wizard is linear on first completion but every saved section is resumable. Show progress by completed steps, never as a fabricated percentage. Contact verification is a step of the wizard, not a separate dead-end screen. Existing `onboarding_version = 1` schools use `SCR-S-09` without the new gate or document step. The progress card shows the server `updated_at` as "Last saved"; unsaved form changes prompt before internal navigation and browser Back, while Save and exit saves first.

### 5.4 Gate matrix

| Action | Gate | Error | UI treatment |
| --- | --- | --- | --- |
| 5.7 submit | Mobile verified, all base fields except `about`, one qualification, current documents, agreement accepted | `400` or `409` | Inline checklist; disable submit |
| 5.9 school submit | Required fields, verified contact phone and email; documents optional | `400 VALIDATION_ERROR` | Inline checklist; disable submit; link to contact verification |
| Operational routes before onboarding submit | Teacher/school has submitted (5.7/5.9); `submitted_at` set | `409 ONBOARDING_INCOMPLETE` | Redirect to onboarding wizard; profile, documents, agreement and settings stay reachable |
| 6.1 draft | School submitted and not blocked | `409 ONBOARDING_INCOMPLETE` / `409 SCHOOL_BLOCKED` | Save draft; explain drafts are private |
| 6.1/6.5 publish | School approved and not blocked | `409 SCHOOL_NOT_VERIFIED` / `409 SCHOOL_BLOCKED` | Disable publish; show verification/block banner |
| 5.29-5.32 contact verify | Saved phone/email; OTP or token valid | `400`, `429` | Resend countdown; field-level errors |
| 5.33-5.37 documents | Allowlisted type/MIME/size; current rows only for school | `400`, `403`, `404` | Optional checklist; replace/remove confirms re-review |
| 5.26 / 7.13 preview | Document belongs to the teacher; current only for teacher | `404` | Open short-lived URL; never cache or expose it |
| 7.12 bulk approve | Admin; already approved is idempotent | `409` per item only | Per-row result; do not roll back successful rows |
| 7.12 bulk reject | Admin; pending only; one shared reason | `ALREADY_EXISTS` per non-pending item | One reason field; per-row result |
| 8.1 send | Teacher approved, school approved, agreement, open requirement, no duplicate | `TEACHER_NOT_APPROVED`, `SCHOOL_NOT_VERIFIED`, `AGREEMENT_REQUIRED`, `REQUIREMENT_CLOSED`, duplicate | Disable action and explain |
| 8.12 send to school | `interested`, teacher approved, school approved | `409` | Disable and show gate |
| 8.21 mark joined | `final_selected`, both approved, agreement | `409` | Block modal |
| 9.5 confirm | Salary and retention confirmed, agreement | `409` | Show missing flags |
| 6.1, 6.4, 6.5 | School not blocked | `SCHOOL_BLOCKED` | Read-only banner |
| 8.15-8.21 | School not blocked | `SCHOOL_BLOCKED` | Disable actions |

## 6. Teacher screens

### 6.1 Screen details

| ID | Purpose | Actions and endpoints | Shows | Hides and states |
| --- | --- | --- | --- | --- |
| `SCR-T-01` | Landing and shortcuts | Read 8.3, 8.6, 9.6 | New requests, awaiting reply, interviews, pending commission | No school name pre-joined; no pipeline; counts composed client-side |
| `SCR-T-02` | Assigned requests | 8.3; open detail | Subject, class, district, salary range, expiry countdown, short code, status | No school identity; no contact; empty, loading, error |
| `SCR-T-03` | Decide and track | 8.4, 8.5, 8.7, 8.11 | Requirement subset, status, timestamps, code, thread, interview, rejection | School name null pre-joined; no composer; YES or NO only at `sent` |
| `SCR-T-04` | Track responses | 8.3 filtered client-side | Interested, not interested, waiting, later neutral stages | No raw pipeline names; no school identity pre-joined |
| `SCR-T-05` | Interview response | 8.6 | Date, time, mode, notes, status | Only at `interview_scheduled`; no school name |
| `SCR-T-06` | Joined jobs and money | 8.3, 9.6, 9.7, 9.11, 9.12 | School name, joined date, salary, commission, invoice | Own only; no other teacher data |
| `SCR-T-07` | Guided onboarding wizard | 5.1, 5.2-5.4, 5.11b, 5.21, 5.22, 5.7, 5.27, 5.28 | Dedicated shell; mobile verification, base, per-class subject accordion, qualification details, locations (active launched district multi-select plus required home address and home PIN that resolves and locks state/district), documents, agreement, full review; compact progress; save-and-exit; `current_step` resume | No fabricated percentage; no school or admin fields; save-and-resume at every step; every selected class needs at least one subject; qualification details required |
| `SCR-T-08` | Document manager | 5.25, 5.26, 5.5, 5.6 | Photo, qualification certificate, resume, current status, upload progress, preview, retry, replace | No Aadhaar; no download; no per-document verification; no `storage_key` |
| `SCR-T-09` | Agreement | 5.21, 5.22 | Terms text, band, rate, minimum INR 6,000, payer, retention rules | Must accept before submit; no version history |
| `SCR-T-10` | Commissions | 9.6, 9.7 | Rate, amount, status, eligibility flags, school after joined | Own only; no other teacher data |
| `SCR-T-11` | Invoices | 9.11, 9.12 | Number, amount, status, due date, payment mode and reference | Own only; no school identity |
| `SCR-T-12` | Notifications | 10.1 | Notification history and payload | No unread state; no OTP contents |
| `SCR-T-13` | Thread | 8.7, 8.11 | School and admin messages | No composer; no free-text send |
| `SCR-T-14` | Onboarding status and resubmit | 5.1, 5.7, 5.25, 5.27 | Pending, approved or rejected; rejection reason; full summary; readiness checklist; correction links; resubmit | Rejection reason only from `rejection_reason`; no admin notes; resubmit only when rejected/draft; no step edits while pending/approved except mobile change |
| `SCR-T-15` | Change mobile | 4.17, 3, 4 | Current masked number; new number; OTP verification; pending state | Re-verification required; no admin-only change; other sessions revoke after approval |

### 6.2 Teacher status display

| API status | Teacher label | Action |
| --- | --- | --- |
| `sourced` | Not visible | None |
| `sent` | Waiting for your reply | YES or NO |
| `interested` | Interested | Wait |
| `sent_to_school` | In progress | None |
| `selected` | In progress | None |
| `interview_scheduled` | Interview scheduled | Accept or decline |
| `interview_completed` | Interview completed | Wait |
| `final_selected` | Final selected | Wait |
| `joined` | Joined | View job and money |
| `rejected` with teacher source | Not interested | Read-only |
| `rejected` with school or admin source | Not selected | Show reason and source |
| `expired` | Expired | Read-only |

School-side stages must not be shown as a pipeline. They are neutral “In progress” states.

### 6.3 Teacher dashboard counts

- Awaiting reply is the `sent` count.
- Interviews is the `interview_scheduled` count.
- Commission pending is the 9.6 `pending` count.
- No aggregate endpoint exists. Paginate and aggregate or add a contract endpoint.
- Do not show zero before the first response.
- Do not show school names before joined.

### 6.4 Teacher request actions

- YES and NO only at `sent`.
- A late response after expiry returns `409`; show the refreshed state.
- The short code is visible so the teacher can match the WhatsApp message.
- The thread is read-only; mark-seen is allowed.
- The teacher cannot cancel, withdraw, re-open or resend a request.
- The teacher cannot report a no-show; only the school can.

### 6.5 Teacher onboarding status

| API state | Teacher label | Action |
| --- | --- | --- |
| `draft` | Finish your profile | Resume wizard at `current_step` |
| `pending` | Under review | Wait; show submitted time and 24-business-hour expectation |
| `approved` | Verified | Browse requests |
| `rejected` | Changes needed | Show `rejection_reason`; guide correction and resubmit |
| `is_deleted` | Unavailable | Sign out; no self-service recovery |

- A rejected teacher keeps access, sees the reason and resubmits through 5.7.
- An approved teacher may change mobile with re-verification; the change does not reopen approval.
- Never show a completion percentage or an admin-only note.

## 7. School screens

### 7.1 Screen details

| ID | Purpose | Actions and endpoints | Shows | Hides and states |
| --- | --- | --- | --- | --- |
| `SCR-S-01` | Landing and status | Read 6.2, 8.13, 10.1 | Requirement counts, pipeline counts, verification or blocked banner | No money; no global pool; counts composed client-side |
| `SCR-S-02` | Manage requirements | 6.2; open create or pipeline | Title, subject, class, district, status, created date | Own only; no candidate contact; empty state |
| `SCR-S-03` | Post requirement | 6.1, 6.5 | Title, subject, posting PIN (resolves and locks state/district), full address, seats, salary range, experience, hiring type, notes, draft/publish state | Draft allowed while pending or rejected; publish requires `approved`; blocked returns `409`; PIN derives locked district (change PIN to change district) |
| `SCR-S-04` | Pipeline by shared stage | 6.3, 8.13 | Candidate cards with placement profile and stage | No contact, documents, strikes or money; blocked reads allowed |
| `SCR-S-05` | Candidate review and actions | 8.14-8.21 | Placement profile, stage history, interview, thread | Foreign candidate `404`; no contact or money |
| `SCR-S-06` | Schedule interview | 8.17 | Date, time, online or offline, notes | Notes are not persisted |
| `SCR-S-07` | Complete interview or no-show | 8.18, 8.19 | Outcome, feedback field | Feedback not persisted; no-show creates rejection and strike |
| `SCR-S-08` | Mark joined | 8.21 | Joined date, salary confirmation, salary amount | `salary_confirmed` must be true; response is non-financial |
| `SCR-S-09` | School profile | 5.8, 5.9, 5.11a, 5.29-5.37 | Name, board, posting PIN (resolves and locks state/district), address, contact and verification state, optional documents, status | Editable while blocked; critical edits reopen review; no admin notes |
| `SCR-S-10` | Notes and thread | 8.10, 8.11, 8.14 | Requirement and candidate messages | No standalone inbox; blocked mark-seen returns `409` |
| `SCR-S-11` | Notifications | 10.1 | Notification history | Own only; no unread state |
| `SCR-S-12` | Verification or blocked state | 5.8, 5.9, 6.2, 8.13 | Pending, approved, rejected, re-review required or blocked badge; rejection reason | Reads open; publishing and marketplace writes refused until approved |
| `SCR-S-13` | School onboarding wizard | 5.8, 5.9, 5.11a, 5.29-5.37, 5.10, 5.11 | Identity, posting PIN (resolves and locks state/district), full address, authorized contact verification, optional documents, review, submit; resumable sections | No fabricated percentage; no admin review actions; no publishing before approval; documents optional |

### 7.2 Pipeline tabs

| Tab | Statuses | Actions |
| --- | --- | --- |
| Candidates | `sent_to_school` | Select 8.15, reject 8.16 |
| Selected | `selected` | Schedule 8.17, reject 8.16 |
| Interviews | `interview_scheduled`, `interview_completed`, `no_show` | Complete 8.18, no-show 8.19 |
| Final Selected | `final_selected` | Mark joined 8.21 |
| Joined | `joined` | No action; contact admin for departure |
| Rejected | `rejected` with school source | Read-only |

8.13 has no status filter. Tabs require client-side filtering. With pagination, this needs all pages or a contract filter.

### 7.3 School candidate rules

- Candidate data is placement-only.
- Show name, photo, subjects, classes, experience, expected salary, verification status, stage, interview and messages.
- Never show teacher phone, email, documents, strikes or money.
- `selected` is a school choice.
- `final_selected` is the final hire intent.
- `joined` creates the commission, but the school sees only a non-financial acknowledgement.
- A joined candidate has no reject action.
- A foreign or out-of-scope candidate returns `404`, not `403`.
- A blocked school can read the pipeline but cannot act.

### 7.4 School dashboard counts

- Requirement counts come from 6.2.
- Pipeline counts come from 8.13.
- No aggregate endpoint exists.
- Do not show money.
- Show the verification or blocked banner before the counts.

## 8. Admin screens

### 8.1 Screen details

| ID | Purpose | Actions and endpoints | Shows | Hides and states |
| --- | --- | --- | --- | --- |
| `SCR-A-01` | Operations landing | Read 6.2, 7.1, 8.2, 9.1, 9.9 | Requirement, pipeline, pending, commission and invoice counts | No aggregate; no failed notifications; no “today” filter |
| `SCR-A-02` | Teacher approvals | 7.1-7.4, 7.12, 7.13 | Server-side pending queue, oldest-first, contact, submitted time, SLA age, document metadata, preview, bulk approve, bulk reject with one reason | No client-side pending filter; no document download; no per-document verification |
| `SCR-A-03` | Teacher search and pool | 7.1 | Name, mobile, email, state → district → area (home PIN), class then class-filtered subject, approval status, submitted time | No qualification or salary-expectation filters; no sourced pool; class + subject means an exact teaching pair |
| `SCR-A-04` | Teacher detail | 7.2-7.6, 7.13 | Summary, subjects grouped by class, contact, commute districts, home address and home PIN, documents with preview, checklist, strikes, history, rejection reason | No delete; no document download; no per-document verify |
| `SCR-A-05` | School list | 7.7 | Name, state → district → area (PIN) filter, board, approval, submitted time and status | No bulk actions; no draft requirements |
| `SCR-A-06` | School detail and verification | 7.8-7.11, 5.36 | School, verified contacts, documents and preview, verification history, published requirements, backlog, block reason | No school profile edit; no per-document verification; no draft requirements |
| `SCR-A-07` | Requirements | 6.2, 6.4, 6.5 | All published requirements, school, status, state → district → area (PIN) filter derived from the requirement's school | No admin create; no draft requirements; no today filter |
| `SCR-A-08` | Send request | 8.1 | Requirement, teacher, personal note, 48-hour expiry | Gates; note not persisted |
| `SCR-A-09` | Requests and pipeline | 8.2 | 11 status columns and cards | `sourced` empty; no aggregate; card shape under-specified |
| `SCR-A-10` | Pipeline card and resync | 8.2, 8.22 | Card and stage history | Status only; no reason, money or interview side effects |
| `SCR-A-11` | Send to school | 8.12 | Teacher, requirement, school | Teacher and school must be approved; first school notification |
| `SCR-A-12` | Messages | 8.8, 8.9 | Thread | No admin-wide inbox; no teacher free-text |
| `SCR-A-13` | Commissions | 9.1 | Status, school, teacher, eligibility, dates | No overdue filter; no totals |
| `SCR-A-14` | Commission detail | 9.2-9.5, 9.8, 9.15, 9.16 | Commission, invoices, teacher, school, agreement acceptance | No admin agreement reader; replacement model unresolved |
| `SCR-A-15` | Invoices | 9.9 | Status, teacher, commission | No overdue filter |
| `SCR-A-16` | Invoice detail | 9.10, 9.13, 9.14 | Invoice, commission, teacher | Verifier mandatory; proof URL manual |
| `SCR-A-17` | Notification templates | 10.2-10.4 | 22 keys, 50 rows, approval state | No delete; inactive is not sent |
| `SCR-A-18` | Master data | 5.15-5.20, 121-125 | Boards, school types, states, districts, subjects, classes, qualifications, mappings; create/edit, display order, active toggle; search, status, district state, qualification category and paginated mapping groups | Duplicate name `409`; deactivate instead of delete; duplicate mapping `409`; no bulk import |
| `SCR-A-19` | Terms | 5.23 | Version, band, rate, minimum, text | No admin GET; versions immutable |
| `SCR-A-20` | Admin invite | 4.5 and 102 | Email; invitee sets password on 102 | No invite list |
| `SCR-A-21` | Ban modal | 4.6 | Reason, target | Teacher only; ban and unban; ban revokes all sessions |
| `SCR-A-22` | Notifications | 10.1 | Own history | No all-admin log; no read-all |
| `SCR-A-23` | Onboarding funnel | 7.14 | Step started/completed/dropped, conversion rate, submitted/approved/rejected/resubmitted totals | No PII; no percentage when denominator is zero |

### 8.2 Admin kanban

- Columns: `sourced`, `sent`, `interested`, `sent_to_school`, `selected`, `interview_scheduled`, `interview_completed`, `final_selected`, `joined`, `rejected`, `expired`.
- `sourced` has no creating route. Show an empty column or hide it.
- Do not add “Add to pool.”
- Counts need one 8.2 call per status or full pagination.
- Card identity shape is under-specified. Confirm exact fields before designing cards.
- Resync changes status only. Do not expose reason, money or interview edits in the resync action.

### 8.3 Admin money rules

- Confirm commission only when salary and retention are true and the agreement is accepted.
- Issue at most one active invoice per commission.
- Cancel is not allowed for a paid invoice.
- Cancel commission is not allowed while an invoice exists.
- Mark paid requires a verifier.
- No replacement-specific UI until the commission conflict is decided.
- No school-facing money surface exists.

### 8.4 Admin teacher review

- The pending queue is server-filtered by `approval_status=pending`, oldest `submitted_for_review_at` first.
- Show submitted age against the 24-business-hour target; never auto-reject on age.
- Detail shows contact, base profile, qualifications, locations, current documents and preview, strikes and verification history.
- The review checklist is: identity and photo, qualification certificate, resume, base fields, at least one qualification, mobile verified, agreement accepted.
- Bulk approve is idempotent. Bulk reject applies one shared reason to selected pending rows and reports per-row failures.
- A rejected teacher returns to `pending` only through 5.7; the admin does not edit the profile silently.
- No document download, per-document verification or admin agreement reader.

## 9. Shared surfaces

### 9.1 Notification history

- 10.1 returns history only.
- No unread or read-all state.
- No OTP content.
- The bell may show a dot only if a future contract adds unread state; do not fake it.
- Opening a notification may deep-link only to an approved route.

### 9.2 Message threads

- Teacher reads; no composer.
- School sends notes on own requirement; no standalone inbox.
- Admin sends and reads admin threads.
- Mark-seen is available where the API allows it.
- Blocked school mark-seen returns `409`.
- No attachments in Phase 1.
- No real-time typing or presence.

### 9.3 Stage history

- Label as “Stage history,” not “Audit log.”
- Do not fabricate missing timestamps.
- Show only what the API returns.
- Do not claim completeness.

### 9.4 Status banners

| Banner | Audience | Trigger |
| --- | --- | --- |
| Verify mobile | Teacher | Mobile not verified |
| Mobile change pending | Teacher | `pending_mobile` set and awaiting OTP |
| Profile incomplete | Teacher | `profile_completed = false` |
| Approval pending | Teacher or school | Pending approval |
| Approval rejected | Teacher | Rejected; show `rejection_reason` and correction checklist |
| Agreement required | Teacher | No current acceptance |
| Documents incomplete | Teacher | Missing current photo, certificate or resume |
| School blocked | School | `schools.is_active = false` |
| School not verified | School | Sourcing attempted while pending |
| Commission pending | Teacher | Commission status `pending` |
| Invoice overdue | Teacher | Due date passed and not paid |

Banners explain state; they never replace a server guard.

## 10. Screen-level permission and privacy

| Data or action | Teacher | School | Admin |
| --- | --- | --- | --- |
| Own profile | Read and write | Read and write | No self-profile |
| Teacher directory | None | Placement only through shared stages | List includes contact; detail adds review |
| Teacher contact | Own | Never at any stage | Detail 7.2 |
| Teacher documents | Upload own; list and preview own current documents | Never | Metadata and short-lived preview; no download |
| School identity | Hidden until joined | Own | All |
| Pipeline | Never | Shared stages only | All |
| Money | Own commission and invoices | Never | All |
| Messages | Read own thread; no send | Send on own requirement; read own thread | Send and read admin threads |
| Master data | Read | Read | Read and write |
| Terms | Read current and accept | None | Publish; no read route |
| Notifications | Own | Own | Own |
| Onboarding analytics | None | None | Aggregate funnel only; no PII |
| Verification | Own status and rejection reason | Own status | Approve, reject, bulk decide, block and verify |
| Blocked school | Not applicable | Reads open; writes refused | Unblock |
| Failed notifications | Not applicable | Not applicable | No screen |

Hard rules:

1. School name appears to a teacher only at `joined`.
2. A school never sees teacher contact details, documents, strikes or money.
3. A teacher never sees school contact details.
4. Foreign or out-of-scope ids return `404`.
5. The teacher has no free-text send route.
6. Admin money actions require server-verified actor identity.
7. A blocked school keeps reads and loses the enumerated writes.
8. An unverified school can create requirements but cannot receive candidates.
9. The client never derives permission from a hidden button.
10. The client never caches another role's data in a shared store.
11. Preview URLs are short-lived, opened directly, never logged, never persisted and never shared with a school.
12. The onboarding funnel returns aggregates only; never join it to a named teacher in the UI.
13. Rejection reasons come only from `rejection_reason`; admin notes are not teacher-visible.
14. A pending mobile number is never shown as the verified contact.

## 11. Unsupported screen promises

| Promise | Source | Treatment |
| --- | --- | --- |
| Failed-notification view and redelivery | `docs/ADMIN_SOP.md`, technology prose | No API route. Do not build. Use logs and internal health. |
| Settings or site configuration | PRD | No API route. Do not build. |
| Sourced pool | PRD ADM-3 | No route creates `sourced`. Do not build. |
| Admin rejection reason at any stage | PRD F4.5 | 8.22 is status-only. Do not persist or display a reason. |
| Admin agreement reader | AUTH permissions | No admin read route. Do not build. |
| Teacher create, delete or role change | AUTH permissions | No API routes. Do not build. |
| Admin school-profile edit | AUTH permissions | No API route. Do not build. |
| Admin self-profile | AUTH permissions | No API route. Do not build. |
| Admin notification read-all | AUTH permissions | No API route. Admin sees own notifications only. |
| Template delete | AUTH permissions | No API route. Use `is_active = false`. |
| Document download | PRD and sketches | Preview exists (5.26, 7.13); no download route. Do not build a download action. |
| Per-document verification | Sketches | No route. Do not build. |
| Teacher no-show reporting | Sketches | Only school 8.19 exists. Do not build a teacher action. |
| Teacher-school two-way chat | Sketches | Teacher has no send route. Read-only thread. |
| Notification unread count | Sketches | 10.1 is history only. Do not fake unread. |
| Teacher approval percentage | PRD | API returns a boolean and `current_step`. Show steps, not a percentage. |
| Admin requirements “today” filter | PRD | No date filter. Use client-side filtering or add a contract field. |
| Admin teacher qualification and salary filters | PRD | Not in 7.1. Do not invent query fields. |
| School standalone messages inbox | Sketches | No route. Messages live on requirement and candidate. |
| Teacher request experience and seats | PRD | Not in 8.3 or 8.4 projection. Do not show. |
| Interview feedback persistence | Sketches | 8.18 feedback is notification-only. Do not show as saved. |
| Personal note persistence | API 8.1 prose | Notification-only. Do not show in history. |
| Invoice proof upload | Sketches | 9.14 accepts a URL; no presign route. Manual URL only. |
| Teacher unban | Admin SOP | No unban route. Show status only. |

## 12. Acceptance cases

| ID | Scenario | Expected result |
| --- | --- | --- |
| AC-UI-01 | Unauthenticated protected route | Redirect to `/auth/login` |
| AC-UI-02 | Expired access token | Refresh once, retry, else sign out |
| AC-UI-03 | Valid token, no local user | `403 NO_LOCAL_ACCOUNT`; sign out with support message |
| AC-UI-04 | School opens foreign candidate | `404`; no name, contact or metadata |
| AC-UI-05 | Blocked school reads dashboard or pipeline | Reads succeed; blocked banner visible |
| AC-UI-06 | Blocked school attempts a write | `409 SCHOOL_BLOCKED`; action disabled; no optimistic change |
| AC-UI-07 | Unverified school attempts sourcing | `409 SCHOOL_NOT_VERIFIED` |
| AC-UI-08 | Teacher views a pre-joined request | No school name or contact in UI or page title |
| AC-UI-09 | Teacher views a joined job | School name revealed; commission and invoice visible |
| AC-UI-10 | School views a candidate card | No contact, documents, strikes or money |
| AC-UI-11 | Teacher opens a thread | Read-only; no composer |
| AC-UI-12 | Teacher views later school stages | Neutral “In progress,” not pipeline names |
| AC-UI-13 | School switches pipeline tabs | Correct statuses per tab; client-side filtering |
| AC-UI-14 | School marks joined | Non-financial response; repeat is idempotent |
| AC-UI-15 | Admin send gates fail | Action disabled or `409` with the specific gate |
| AC-UI-16 | Admin resyncs a card | Only status changes; no reason or money edit |
| AC-UI-17 | Admin opens kanban | `sourced` empty; no add-to-pool action |
| AC-UI-18 | Admin confirms a commission | Requires salary, retention and agreement; otherwise `409` |
| AC-UI-19 | Admin issues an invoice | One active invoice; repeat returns existing; conflict `409` |
| AC-UI-20 | Admin marks an invoice paid | Verifier required; proof URL manual |
| AC-UI-21 | Admin cancels a paid invoice | Refused |
| AC-UI-22 | Admin cancels a commission with an invoice | Refused with `INVOICE_EXISTS` |
| AC-UI-23 | Teacher views invoices | Own only; no school identity |
| AC-UI-24 | User opens notification history | No OTP contents; no unread badge |
| AC-UI-25 | Admin deactivates a template | New sends skipped; history retained |
| AC-UI-26 | Admin creates duplicate master data | `409`; inline conflict |
| AC-UI-27 | Admin publishes terms | Immutable version; teacher must re-accept |
| AC-UI-28 | User looks for failed notifications | No screen and no link |
| AC-UI-29 | User looks for settings | No screen and no link |
| AC-UI-30 | Teacher core journey at 360 pixels | No horizontal scroll; actions usable |
| AC-UI-31 | API returns `500` or `502` | Request id shown; retry works |
| AC-UI-32 | API returns `429` | Countdown respects `Retry-After` |
| AC-UI-33 | Request countdown reaches zero | Refetch; server state decides |
| AC-UI-34 | Upload fails midway | Progress stops; retry or cancel available |
| AC-UI-35 | Terms contain HTML | Rendered as text; no injection |
| AC-UI-36 | Money is displayed | Exact API amount; no client arithmetic |
| AC-UI-37 | Admin opens teacher detail | Contact visible; documents preview only; no download |
| AC-UI-38 | Admin opens school detail | No school profile edit action |
| AC-UI-39 | Admin opens commission detail | No admin agreement reader |
| AC-UI-40 | Admin opens notification history | Own notifications only; no read-all |
| AC-UI-41 | Teacher opens profile | No fabricated completion percentage |
| AC-UI-42 | Teacher opens request list | No experience or seats fields if absent from projection |
| AC-UI-43 | School opens standalone messages | No standalone inbox route |
| AC-UI-44 | Teacher looks for no-show action | No teacher no-show action |
| AC-UI-45 | Teacher looks for message composer | No composer |
| AC-UI-46 | Admin looks for sourced pool | No pool screen or add action |
| AC-UI-47 | Admin looks for template delete | No delete action |
| AC-UI-48 | Admin looks for unban | No unban action |
| AC-UI-49 | Stage history is shown | Label is “Stage history,” not audit log |
| AC-UI-50 | 8.21 salary confirmation is false | Action blocked; server returns validation error |
| AC-UI-51 | Teacher returns mid-onboarding | Wizard resumes at `current_step`; saved sections remain |
| AC-UI-52 | Teacher opens documents | Current status per type; preview, retry and replace; no storage key |
| AC-UI-53 | Teacher is rejected | Reason visible; correction checklist links to the failing section; resubmit returns to pending |
| AC-UI-54 | Teacher changes mobile before approval | OTP verifies pending number; old number remains until success |
| AC-UI-55 | Teacher changes mobile after approval | OTP verifies; other sessions revoke; current contact updates only after success |
| AC-UI-56 | Admin opens approvals | Pending queue is server-filtered and oldest-first; SLA age visible |
| AC-UI-57 | Admin bulk approves | Already-approved rows are idempotent; no duplicate history |
| AC-UI-58 | Admin bulk rejects | One shared reason; non-pending rows fail individually |
| AC-UI-59 | Admin previews a document | Short-lived URL opens; no download action; URL is not cached |
| AC-UI-60 | Admin opens onboarding funnel | Step totals and conversion; no PII; zero denominator shows no percentage |

## 13. Open items and risks

| ID | Item | Impact | Handling |
| --- | --- | --- | --- |
| 13.1 | Visual implementation not started | Tokens and components may drift from the specification | Build against `docs/UI_DESIGN.md` v1.6; audit before launch |
| 13.2 | Admin failed-notification view | No route | Do not build; needs contract change |
| 13.3 | Admin settings | No route | Do not build |
| 13.4 | Sourced pool | No route | Do not build |
| 13.5 | Admin rejection reason | Not persisted | Status-only resync |
| 13.6 | Teacher list rejection reason | 7.1 now returns it | Show only where present |
| 13.7 | Teacher experience and seats | Not in projection | Do not show |
| 13.8 | Dashboard aggregates | No endpoint | Compose or add contract |
| 13.9 | School pipeline filter | No 8.13 filter | Client-side tabs |
| 13.10 | Admin kanban counts | No aggregate | Filtered calls or full pagination |
| 13.11 | Admin pipeline card shape | Under-specified | Confirm before card design |
| 13.12 | Document download | No route | Preview only; never download |
| 13.13 | Per-document verification | No route | Do not build |
| 13.14 | Profile completion percentage | Boolean and `current_step` only | Show steps |
| 13.15 | Interview feedback persistence | No column | Do not claim saved |
| 13.16 | Personal note persistence | Notification only | Do not show in history |
| 13.17 | Invoice proof upload | URL only | Manual URL |
| 13.18 | Teacher unban | No route | Status only |
| 13.19 | Notification unread state | No field | No unread badge |
| 13.20 | Teacher-school chat symmetry | Teacher read-only | No composer |
| 13.21 | Replacement commission UI | Conflict unresolved | Do not assert a model |
| 13.22 | `joined` rejection ambiguity | API wording includes joined | Hide reject after joined |
| 13.23 | Stage history completeness | Synthesised | Label correctly |
| 13.24 | Terms admin read | No route | Publish only |
| 13.25 | Admin notification read-all | No route | Own only |
| 13.26 | Template delete | No route | Deactivate only |
| 13.27 | Email deliverability for approval/rejection | Templates and provider exist; domain auth still open | Track in `MESSAGES.md`; do not claim delivered until provider accepts |
| 13.28 | Bulk reject reason | One shared reason only | Do not build per-row reasons |
| 13.29 | SLA enforcement | 24 business hours is a target, not an automated deadline | Show age; never auto-reject |

## 14. Approvals, pins and change log

### 14.1 Approvals

| Role | Name | Date |
| --- | --- | --- |
| Owner | [fill at sign-off] | [fill] |
| Product | [fill at sign-off] | [fill] |
| Design | [fill at sign-off] | [fill] |

### 14.2 Pins

| Document | Version | Role |
| --- | --- | --- |
| `docs/SCREENS.md` | v2.0 | This document |
| `docs/UI_DESIGN.md` | v1.6 | Visual system and component styling |
| `docs/API.md` | 127 endpoint ids (126 live) | Routes, guards, payloads and errors |
| `docs/PERMISSIONS.md` | v1.7 | Role scopes and projections |
| `docs/PIPELINE.md` | v1.2 | Stage meaning and visibility |
| `docs/MESSAGES.md` | v1.4 | Notification content and channels |
| `docs/JOBS.md` | v1.4 | Background delivery and health |
| `docs/PRD.md` | v1.5 | Product intent |
| `docs/SCHEMA.md` | v1.6 | v9 baseline plus school-verification and admin-master schema |
| `docs/TECHNOLOGY.md` | v1.0 | Frontend stack, route areas and accessibility |
| `docs/DECISIONS.md` | v1.6 | Decision register |
| `docs/PRD.md` | v1.5 | Product requirements |
| `docs/BUSINESS_RULES.md` | v1.2 | Business constraints |
| `docs/ADMIN_SOP.md` | v1.2 | Admin operations |
| `SYSTEM_ARCHITECTURE.md` | v1.1 | Superseded; historical only |

### 14.3 Change log

| Version | Date | Change |
| --- | --- | --- |
| v2.0 (PIN and launch hardening) | 2026-12-18 | Teacher onboarding locations now offer launched districts only and require a home address plus an active home PIN that resolves and locks state/district (`SCR-T-07`); admin teacher detail shows commute districts, home address and home PIN (`SCR-A-04`). Admin master districts show launch status and allow toggling `is_launched`; school requirement publish/move is gated to launched districts; master PIN lookups and district lists enforce active/launch rules. Adds scroll-to-first-error focus behavior on long forms. No route, field or permission was invented. |
| v1.9 (admin area filters) | 2026-12-10 | Admin teacher, school and requirement lists now use the state → district → area (PIN) filter: `SCR-A-03` sends `home_pincode` (7.1), `SCR-A-05` sends `pincode` (7.7), and `SCR-A-07` sends `pincode` derived from the requirement's school (6.2). No route was added; the new `pincode` filters were added to the documented list endpoints. |
| v1.8 (area picker) | 2026-12-10 | School location (`SCR-S-09`, `SCR-S-13`) is now state → district → area (PIN) using the new district-PIN read (5.11b). District options show launched districts, with all Delhi districts always shown. No new screen or role was added. |
| v1.7 (admin master filters) | 2026-12-06 | Added server-side search, status, district state, qualification category and pagination to `SCR-A-18`, plus grouped class-subject mappings. Updated shared references to `API.md` 125 endpoint ids, `PERMISSIONS.md` v1.7 and `UI_DESIGN.md` v1.5. No route or field was invented. |
| v1.6 (school verification UI) | 2026-12-06 | Added `SCR-S-13` school onboarding wizard, verified contacts, optional documents, draft/publish requirement states, critical-edit re-review and admin verification history/preview. All district selectors are state-first. The wizard shows `updated_at` as Last saved and guards unsaved internal navigation and browser Back. No route or field was invented. |
| v1.5 (onboarding UI) | 2026-12-06 | Added the dedicated onboarding shell, compact expandable progress, save-and-exit validation, per-class subject accordion, required qualification details, full review summaries and read-only pending/approved states except mobile change. Updated shared reference to `UI_DESIGN.md` v1.3. No route or field was invented. |
| v1.4 (exact pairs) | 2026-12-06 | Teacher onboarding now selects subjects per class and review groups them by class. Admin teacher detail and list show exact pairs; the admin class + subject filter is class-first and exact when both are chosen. No route or field was invented. |
| v1.3 (onboarding) | 2026-12-05 | Added the guided teacher wizard/resume, document manager with preview, rejection/resubmit status, mobile change, server-side pending queue, bulk decisions, SLA age, admin document preview and onboarding funnel; removed stale no-read and client-side pending assumptions. |
| v1.2 (signup/legal) | 2026-12-01 | Role-specific signup fields, required terms/privacy consent, auto-login after email verification and onboarding redirect; removed the extra sign-in step. |
| v1.1 (custom auth) | 2026-11-30 | Mapped auth screens to register, verify-email, login, refresh/session, logout, reset, change-password and invite accept; removed the bootstrap step. |
| v1.0 (ui design alignment) | 2026-11-25 | Pinned `docs/UI_DESIGN.md` v1.0 as the visual system and component-styling reference. Records placeholder branding, trust-first navy and teal, light mode, English-only copy, density rules and accessibility standards. No screen, route, field or permission changed. |
| v1.0 | 2026-11-25 | Initial screens specification. Defines the auth, teacher, school, admin, shared and unsupported screen inventory; route areas and navigation; screen-to-API mapping; role gates; global states; privacy rules; 50 acceptance cases and open gaps. Adds no route, field, permission or visual token. |
