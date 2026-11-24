# Software Rules (scenarios)

**Two parts: PART A = BRSR / GRI questions. PART B = ESG metrics (Environment, Social, Governance records).** The two work differently; every rule says which one it is for.

Written from the code and from the user's instructions. Any rule the user states, on any topic, is added here.
Marked **GAP** = the code does not behave the way a rule would expect. Not every line has been tested in the running app.

## Cast used in every scenario
| Name | Role |
|---|---|
| **User1** | Assignee of the question |
| **User2** | Second assignee of the same question (colleague) |
| **Approver1** | Level 1 approver |
| **Approver2** | Level 2 approver (final approver) |
| **Admin** | admin / super_admin |
| **Outsider** | Not assigned, not an approver |

Approval chain used below: **User1 → Approver1 → Approver2**. "Sees" means can open the question and read its value.

---

# PART A - BRSR / GRI questions

## A1. Who can see / open a question
| Person | Sees the question? |
|---|---|
| Admin | Yes, every question |
| User1, User2 | Yes, only if assigned (child keys under an assigned parent count) |
| Approver1, Approver2 | Yes, for questions where they are in the chain |
| Outsider | No (save refused with 403 "You are not assigned to question ...") |

Progress counts, "x of N completed" and group status for a non-admin count **only their own questions**.
An assignee and an approver of the same assignment can never be the same person (UI hides them from the other list, server refuses with 400).
Only Admin can create / edit / delete assignments and send reminders.

---

## A2. First entry (no approved value yet), approval ON
| Who enters and saves | What happens | Status shown | Who sees the value | Whose queue |
|---|---|---|---|---|
| **User1** | Goes to level 1 | Completed, Awaiting Approval | Everyone with access sees User1's value (there is no approved value to show instead) | Approver1 (and Admin) |
| Approver1 approves | Moves to level 2 | Still Awaiting Approval | Same | Approver2 (and Admin) |
| Approver2 approves | Final | **Approved** | Everyone sees it | none |
| **Approver1** enters it himself | Enters at level 2 (skips his own level) | Awaiting Approval | Everyone with access | Approver2 |
| **Approver2** enters it | Direct save, no queue | Approved | Everyone | none |
| **Admin** enters it | Direct save, no queue | Approved / Completed | Everyone | none |
| Approval OFF, or no approver set | Last save wins, no queue | Completed | Everyone | none |

> **Open point (BRSR / GRI only):** For BRSR / GRI questions "Everyone with access" is what the code does today. The user's expectation is the same hiding that ESG metrics already have (B1): a value entered by Approver1 is not visible to User1, and a value entered by Approver2 is not visible to Approver1 or User1. This is **not implemented for BRSR / GRI**; the exact rule is still to be confirmed.

### Reject
- Approver1 or Approver2 (or Admin) rejects with a reason → status **Rejected**, reason is in version history.
- A rejected first entry keeps the values last saved by the lower-level approver (if any) and shows Rejected. User1 can edit and save again.

---

## A3. Editing an already **Approved** value
| Who edits | What happens | What the editor sees | What everyone else sees |
|---|---|---|---|
| **User1** (Section B / C / GRI) | The edit becomes a **proposal**. The stored approved answer is untouched | Own proposal, status Awaiting Approval | The **approved** value |
| **User1** (Section A) | New value is stored but flagged Awaiting Approval; the approved value is kept as `last_approved_value` | New value, Awaiting Approval | The **approved** value (not the new one) |
| **Approver1** | Proposal enters at level 2 | Own proposal | The approved value |
| **Approver2** | Direct save; replaces the answer; any pending proposals are closed ("Superseded by a direct save by an admin or final approver") | New value | New value |
| **Admin** | Direct save, same as Approver2 | New value | New value |

Outcome of the proposal:
- **Approved** (final level) → the proposed value becomes the answer for everyone.
- **Rejected** → the answer goes back to the last approved value (Section A: restored from `last_approved_value`; B/C/GRI: proposal discarded). Reason in history.

### Two people edit at the same time
User1 and User2 each propose a change to the approved value:
- The approver queue lists **both as separate items**.
- Approving one **closes the other** (status superseded) with the reason "Another submission was approved by <name>"; the reason is written in the closed edit's history.

### How history shows a non-final approver's own edit or first entry (Part A)
- Approver1 (Level 1) edits an approved value or creates a response: history shows **"Value updated - submitted for Level 2 of 2 approval"** (or "Response created - submitted for Level 2 ...") with the old and new value. It is **not** shown as "Level 1 Approved & Modified", because the approver did not modify someone else's submission.

### Approver changes a proposal before approving
- Approver1/Approver2 may edit the proposed value before approving. The original submission is kept for audit; the approver's change is recorded in history.

---

## A4. Draft values ("Save as Draft")
| Scenario | What happens |
|---|---|
| User1 saves a **draft** | Saved straight onto the answer with status **Draft**. No approval is started and nothing goes to any queue |
| Who sees the draft | Everyone with access sees the same value with status Draft (last save wins) |
| User2 saves a draft after User1 | Replaces User1's draft value |
| User1 presses **Save Response** later | Normal save: goes through approval (A2) and **removes other users' drafts and User1's own draft** for that question |
| Empty value | Always stored as Pending, never Draft or Completed |
| **GAP** | Saving a **draft over an Approved value** replaces the stored value directly with no approval (per code). Needs a decision |

---

# PART B - ESG metrics (Environment / Social / Governance records)

A record = one filled entry for a category / subcategory / facility / reporting period (monthly, quarterly, yearly). Same cast and same chain **User1 -> Approver1 -> Approver2**. Approval ON means the assignment "Requires approval".

## B1. Who can see a record (ESG metrics data log / record list)
Category access first, then the **"hidden until acted"** rule decides which records you see.

**Category access**
| Person | Sees |
|---|---|
| Admin | All records |
| Assignee / approver (workflow organization) | Only records in the categories/subcategories assigned to them; a facility-level assignment shows only that facility's records |
| Anyone (organization without approval workflow) | Records they created or edited, plus all records of their assigned facilities |
| Outsider | Nothing |
- Someone else's **Draft** record is invisible. Drafts belong to their creator.

**Hidden until acted (records created through an approval chain)**
Every new record remembers who created it (`log_creator_level`: 0 = an assignee, N = the approver at chain level N) and how far approval has got (`log_acted_max`). Chain: **User1 -> Approver1 (L1) -> Approver2 (L2)**.

| Record created by | User1 / other assignees | Approver1 (L1) | Approver2 (L2) |
|---|---|---|---|
| **User1** (assignee) | Yes (all assignees see assignee-created records, pending ones too) | In the **approval queue** at once; in the data log once Level 1 has acted | In the **approval queue** when it reaches Level 2; in the data log once Level 2 has acted (= fully approved) |
| **Approver1** | **Never** (even after final approval) | Yes (own record) | In the approval queue; in the data log once Level 2 has acted |
| **Approver2** (final approver) | **Never** | **Never** | Yes (own record, saved directly) |
| Any creator, **Admin** viewing | Admin sees everything | | |

- A rejected record: levels up to the one that rejected count as having acted.
- Visibility is **fixed when the record is created**. Later edits, proposals and deletes never change who can see it.
- Older records without these markers, and direct saves by an assignee, stay visible to everyone with category access.
- Applies to ESG metric records and the GHG emission log / KPI record list. **It does not apply to BRSR / GRI questions** (Part A).

## B2. First entry (new record), approval ON
| Who saves | Result | Record status | Whose approval queue |
|---|---|---|---|
| **User1** | Record is created and waits | Awaiting approval (`pending_approval`) | Approver1 (level 1), Admin |
| Approver1 approves | Next level | Awaiting approval | Approver2 |
| Approver2 approves | Final | Approved | none |
| **Approver1** enters the record | Enters at the next level. **User1 cannot see this record** (B1) | Awaiting approval | Approver2 |
| **Approver2** (final approver) enters it | Saved directly, even without being an assignee. **User1 and Approver1 cannot see it** (B1) | Not required / approved | none |
| **Admin** | Saved directly (no assignment needed) | Not required / approved | none |
| Approval OFF | Saved directly | Completed | none |
- A **rejected** record can be edited by the assignee; saving it again **resubmits** it for approval.
- Rejection reason is stored in the version history.

## B3. Editing an already Approved record
| Who edits | What happens | Editor sees | Everyone else sees |
|---|---|---|---|
| **User1** | The record is **not changed**. An edit **proposal** is created (only **one pending proposal per user per record**) | Approved record + own proposal values | The approved record |
| **Approver1** | Proposal enters at level 2 (Approver2) | Own proposal | Approved record |
| **Approver2** (final) | Saved directly | New values | New values |
| **Admin** | Saved directly; pending create/edit requests on that record are **deleted** | New values | New values |
- Approvers (Approver1/Approver2/Admin) see the approved record **plus all pending proposals** in the queue.
- Approved -> the proposal's values replace the record. Rejected -> the proposal is discarded, the approved record stays as it was (no rollback needed).
- Two users propose at once: each proposal is listed; when one is approved the other pending edit is logged as discarded ("another request was approved first").
- Editing a record that is **still waiting for its first approval** (never approved) does not create a new proposal: the existing approval request is **updated in place**.
- An approver may change values before approving; the original submission and the approver's edits are both kept in history.

## B4. Draft (ESG metrics)
| Scenario | What happens |
|---|---|
| User1 saves a **new** record as Draft | Record status Draft, no approval needed; **only User1 can see/open it** |
| User1 opens an existing (approved/completed) record and saves as Draft | A **personal edit draft** is stored for User1 only; everyone else keeps seeing the saved record |
| User1 submits the draft (Save / Complete) | Goes through B2/B3 (proposal or pending approval) |
| Admin | Admin saves are direct; draft rules do not apply to admin overrides |

## B5. Overwrite / KPI
- The "Overwrite ESG KPI data?" dialog and Match with KPI do **not** exist for ESG metrics. ESG metrics are the **source** (KPIs); only BRSR/GRI questions are filled from them (rules in A5).

## B6. Tasks and period status (ESG metrics only)
- Each assignment generates one task per reporting period (e.g. each month). A task is Filled when its record is saved/approved, Awaiting approval when the record is pending, Overdue after its due date, otherwise Pending.
- Overdue/awaiting counts shown in the tracker are for the selected reporting year only.

---

# PART A (continued)

## A5. KPI overwrite (ESG KPI vs person's answer) - BRSR / GRI only
A question fed by ESG KPI starts in **KPI mode** (the KPI sync owns the answer). A person can own it only after an **Admin overwrites** it → **Manual mode** (per question, per reporting period).

| Scenario | Result |
|---|---|
| **User1 / any non-admin** saves a KPI-fed question | Refused: "This answer is filled from ESG KPI - <category>. Ask an admin to overwrite it first." |
| **Admin** saves a KPI-fed question | Dialog "Overwrite ESG KPI data?": **Overwrite with my response** (saves, switches to Manual) / **Keep KPI data** (nothing saved, KPI value stays) / **Cancel** (nothing saved, edits stay on screen) |
| After overwrite | KPI no longer updates it. Everyone with access sees the manual answer |
| Admin assigns a KPI-fed question | Must choose per question: **overwrite** → switches to Manual and assigns; **kpi** → stays KPI and the question is **not assigned** (existing assignment deleted) |
| Assign with no decision | KPI-mode question is skipped (not assigned) |
| Admin opens **Match with KPI** | Side-by-side manual vs KPI answer. **Use KPI response** → back to KPI mode, open proposals cancelled ("Closed because <admin> switched this question back to the KPI answer"). **Keep my response** → stays Manual |
| Turnover rate | Manual overwrites are excluded from live auto-fill; previous/prior years come from their own records; all three years go in **one** approval request; no "Total" |

### Known gaps
- **GAP:** Section A parts I-III use a plain save: a KPI-fed question there shows an error, not the overwrite dialog.
- **GAP:** On a GRI disclosure save, a refused question still lets the others save and shows a green "N response(s) saved" with no mention of the refusal.
- **GAP:** BRSR Section A multi-question save reloads the form after a refusal, so unsaved edits are lost.
- **GAP:** Tracker reads a stored `resolved_status`; the reporting page recalculates. The KPI sync doesn't refresh the stored value, so they can differ.

---

## A6. Status meanings (both parts use the same colours in the tracker)
| Status | Meaning | Colour (tracker) |
|---|---|---|
| Pending | Nothing entered | Grey |
| Draft | Saved as draft | Slate |
| In progress | Partly entered | Yellow |
| Completed | Fully entered | Blue |
| Completed, Awaiting Approval | Entered, waiting in an approver queue | Purple |
| Approved | Final | Green |
| Rejected / Overdue | Refused by approver / past due | Red |

- Computed values alone (e.g. women-representation percentage) never make a question "In progress".
- Workforce matrices are Completed only when all 12 expected cells are filled.
- A table with only labels and `percentage: 0` is empty.
- When a Yes/No answer changes so a follow-up no longer applies (Yes → No), the follow-up value (e.g. Agency Name) is removed on the next save. Old history is unchanged.

---

## Both parts: Reminders
- Only Admin sends reminders. A reminder goes to the **assignee** when entry is pending and to the **approver at the current level** when approval is pending.
- Completed and Approved questions can't be reminded; unassigned questions have nobody to remind.

---

## Both parts: Reporting year (tracker)
- One Reporting Period selector controls the Environment, Social, Governance, BRSR and GRI tabs.
- The year is saved on every assignment and every answer. Progress, stats and awaiting-approval counts show only the selected year.

## Sessions & inactivity (server-enforced)
- Every login/signup creates a server session (`auth_sessions`: sid, user_id, status, last_activity_at, expires_at, refresh_jti). Access and refresh tokens carry the `sid`; tokens without one are rejected.
- Inactivity limit is 15 minutes (`SESSION_INACTIVITY_MINUTES`). Past it the session is marked expired and can never become active again; the user must log in with credentials.
- Access token lifetime stays 1 hour, but never overrides the 15-minute inactivity rule. Refresh cookie stays 30 days, HttpOnly.
- Authenticated API calls refresh `last_activity_at` (throttled to once per 30s). Requests sent with `X-Passive-Request: 1` (browser sends it when there was no user input for 60s, e.g. polling) and `/auth/refresh` do NOT count as activity.
- The browser sends a heartbeat (`POST /auth/activity`) at most once a minute while the user is interacting, in any tab (activity is shared across tabs via localStorage).
- `/auth/refresh` rotates the refresh token id (30s grace for concurrent tabs) and refuses if the session is expired/revoked. `/auth/logout` revokes the session server-side.
- Dashboard WebSocket also requires an active session. The frontend 15-minute timer and wake-from-sleep check only speed up the logout; the server is the authority.
