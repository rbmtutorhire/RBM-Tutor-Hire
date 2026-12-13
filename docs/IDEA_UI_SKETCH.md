# Idea UI Sketch

| Field | Value |
| --- | --- |
| Status | Historical, non-authoritative UI input. Converted from `docs/archive/idea.docx` on 2026-12-01. |
| Authority | `docs/PRD.md` owns product intent; `docs/SCREENS.md` owns screen inventory and navigation; `docs/API.md` owns routes and payloads; `docs/PIPELINE.md` owns pipeline stages; `docs/UI_DESIGN.md` owns visual design. |
| Use | Reference only. Do not treat the sketch's actions, fields or role assumptions as contract requirements. |

## Audit summary

This sketch describes an early admin-only console. It contains no unique requirement that is missing from the canonical documents. The following items are unsupported or intentionally different:

| Sketch item | Canonical position |
| --- | --- |
| Settings | No API route; unsupported screen. |
| Global search across teachers and schools | No global search route; use the separate admin teacher and school lists. |
| Dashboard revenue, follow-ups and recent activity | No aggregate, revenue, follow-up or activity endpoint. |
| Add Teacher | No teacher-create route; teachers self-register. |
| Request priority filter | No `priority` column or route. |
| Admin `+ New Request` | Requirements are created by schools. |
| Selection and Activity tabs | No activity or audit endpoint; stage history is synthesised. |
| Add Candidate, Add Teachers, Bulk Send Request | No bulk or sourced-pool route; 8.1 sends one teacher at a time. |
| Follow-up, Send Reminder, Call | No follow-up, reminder or call-log route. |
| Four-column pipeline | Simplified view of the canonical 11 pipeline statuses. |

## 1. Global layout

### Structure

```text
+--------------------------------------------------+
| Sidebar | Topbar                                 |
|         |----------------------------------------|
|         | Main Content Area                      |
+--------------------------------------------------+
```

### Sidebar

- Dashboard
- Teachers
- Requests
- Deals
- Settings

Notes:

- Highlight the active page.
- Collapse option for later.

### Topbar

- Search
- Notifications
- Admin

Notes:

- Search covers teachers and schools.
- Notifications are for follow-ups.

## 2. Dashboard page

Purpose: quick overview.

### Summary cards

| Teachers | Requests | Deals | Revenue |
| --- | --- | --- | --- |
| 1200 | 25 | 80 | INR 8L |

### Follow-ups today

- Call ABC School.
- Ravi interview pending.

### Recent activity

- Teacher selected.
- Request created.

## 3. Teachers page

Purpose: manage all teachers.

### Top bar

- Search
- Subject filter
- Location filter
- Status filter
- Add Teacher

### Table

| Name | Subject | Exp | Location | Status | Load | Action |
| --- | --- | --- | --- | --- | --- | --- |
| Ravi | Math | 2y | Delhi | Ready | 2 | View, Edit, Delete |

### Actions

- Click a row to open the side drawer.
- Drawer fields: Name, Phone, Subject, Experience.
- Drawer actions: Update Status, Save.

## 4. Request list page

Purpose: control all hiring.

### Top bar

- Search
- Stage filter
- Priority filter
- New Request

### Table

| School | Subject | Salary | Stage | Priority | Updated | Action |
| --- | --- | --- | --- | --- | --- | --- |
| ABC | Math | 20k | Matching | High | 2h ago | Open |
| XYZ | Eng | 18k | Selection | Med | 1d ago | Open |

## 5. Request detail page

Purpose: inspect and operate one hiring request.

### Layout

```text
+----------------------+--------------------------------------+
| LEFT PANEL           | RIGHT PANEL                          |
|----------------------|--------------------------------------|
| School info          | Tabs: Candidates, Selection, Activity|
+----------------------+--------------------------------------+
```

### Left panel

- School: ABC School
- Subject: Math
- Salary: INR 20k
- Priority: High
- Location: Delhi

Actions:

- Mark Closed
- Cancel

## 6. Final layout (polished)

```text
+---------------------------------------------------------------+
| Back | ABC School - Math Teacher | Stage: Interview            |
+---------------------------------------------------------------+
| LEFT PANEL (30%)             | RIGHT PANEL (70%)                |
| Request info                 | Pipeline workspace               |
| Quick actions                | Main work area                   |
+---------------------------------------------------------------+
```

### Left panel

- School: ABC School
- Subject: Math
- Salary: INR 20,000
- Location: Delhi
- Priority: High
- Stage: Interview
- Created: 2 days ago
- Last update: 1 hour ago

### Quick actions

- Add Candidate
- Mark Closed
- Cancel Request

### UX improvements

- Keep the left panel always visible and sticky.
- Avoid scrolling where possible.

## 7. Candidates tab

Purpose: the main working area.

### Top actions

- Add Teachers
- Bulk Send Request

### Table

| Select | Name | Subject | Response | Status | Follow-up | Action |
| --- | --- | --- | --- | --- | --- | --- |
| Checkbox | Ravi | Math | Yes | Ready | Today | Call, Remove |
| Checkbox | Amit | Math | Pending | New | - | Send Reminder |
| Checkbox | Neha | Math | No | - | - | - |

### UX features

- Checkbox selection.
- Color coding: Yes = green, Pending = yellow, No = red.

## 8. Right panel and pipeline view

Replace tabs with a pipeline view.

### Pipeline stages

```text
[YES Candidates]
      |
      v
[Shortlisted]
      |
      v
[Interview]
      |
      v
[Selected]
```

Each stage is a column, similar to Trello or a CRM.

### Column 1: YES Candidates

- Ravi (2y), Ready, Shortlist, Reject.
- Amit (3y), Pending, Shortlist, Reject.

## 9. Pipeline columns

### Column 2: Shortlisted

- Ravi.
- Interview: Not Scheduled.
- Actions: Schedule, Move Back.

### Column 3: Interview

- Ravi.
- 20 March, 11 AM.
- Status: Scheduled.
- Actions: Mark Selected, Reject.

### Column 4: Selected

- Ravi.
- Salary: INR 20k.
- Action: Confirm Deal.

## 10. Deals page

Purpose: track money.

### Table

| School | Teacher | Amount | Commission | Status | Date |
| --- | --- | --- | --- | --- | --- |
| ABC | Ravi | 20k | 10k | Paid | Today |

### Filter

- Status
- Date
