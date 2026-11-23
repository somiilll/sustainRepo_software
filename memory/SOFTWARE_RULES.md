# Software Rules

Rules the product follows today, written from the code and from the user's instructions. Any rule the user states, on any topic, is added here. Each rule says where it is enforced:
**[Server]** = the backend refuses or applies it, **[UI]** = only the screen enforces it.
Rules marked **GAP** are known to be missing or only partly enforced.

Roles used below: **Admin** = `admin` or `super_admin`. **Assignee** = user entering data. **Approver** = user in the assignment's approval chain. **Final approver** = last person in the chain.

---

## 1. Assignment rules

### 1.1 Who can create or change assignments
- Create, edit, reassign, delete, bulk-assign and send reminders: **Admin only** [Server].
- Assignee and approver pick-lists show active organization users.

### 1.2 Who an assignment needs
- An assignment needs at least one assignee [UI: the wizard asks for one; not separately checked by the server].
- Approval is optional (switch "Requires approval"). With it on, a single approver or a multi-level chain is required.
- **An approver cannot also be an assignee on the same assignment, and the reverse.** [Server: 400 "An approver cannot also be an assignee on the same assignment"] [UI: a person already chosen on one side is hidden from the other side, in the tracker assign dialog and the assignment wizard]
- Due date must fall inside the reporting period [Server].
- Assignments belong to one reporting period (e.g. `FY 2026-2027`). Tracker progress, stats and awaiting-approval counts show only the selected period's assignments.
- A KPI-fed question (see section 2) cannot be assigned until an admin decides "overwrite" or "use KPI" [Server].

### 1.3 Who can see questions (BRSR / GRI)
| User | Sees |
|---|---|
| Admin | Every question in every section |
| Assignee | Only questions assigned to them. A child key under an assigned parent (e.g. `parent_x`) counts as assigned |
| Approver | Questions where they are in the approval chain (can open and act on them) |
| Anyone else | Nothing; save is refused with 403 "You are not assigned to question ..." |
- A section with no assigned questions is hidden from non-admins.
- For non-admins, section progress, "x of N questions completed" and the group status pill count **only their own** questions. Admins see all.

### 1.4 Who can edit and save an answer
- Admin: can save any answer. A save by an Admin goes straight in (no approval).
- Assignee: can save only assigned questions [Server].
- Approver: can save questions they approve.
- Saves are partial: Section A sends only the fields that changed.
- Save as **Draft** keeps the answer in "Draft"; **Save Response** marks it Completed (or sends it to approval).
- An empty answer is stored as "Pending", never "Completed" or "Draft".
- Only the Admin can send reminders. A reminder goes to the assignee when entry is pending, or to the approver when approval is pending. Completed and Approved questions are not reminded.

### 1.5 What happens on save when approval is on
- **No approval, or no approver set:** last save wins. Other users' drafts are cleared.
- **Approval on, assignee saves:** the answer goes to the approver queue as "Completed, Awaiting Approval". The saved answer is not changed until approved.
- **Admin or the final approver saves:** direct save. It skips "Awaiting approval", and any pending proposals for that question are closed with the reason "Superseded by a direct save by an admin or final approver".
- **A lower-level approver saves (multi-level):** their edit enters the chain at the next level above them.

### 1.6 What other users see while an edit is pending
- If an already approved answer is edited, the edit stays a **proposal**. The stored answer and its status stay untouched.
- Other users keep seeing the last approved value. Only the person who proposed the edit sees their own proposal.

### 1.7 When there are several pending edits
- The approver queue lists competing edits as separate items.
- When one is approved, the others are closed ("superseded") with the reason "Another submission was approved by <name>". That reason appears in version history.

### 1.8 Approver rules
- Only users in the request's current approver list (or an Admin) can approve or reject [Server].
- An approver may **edit the proposed value before approving**. The original submission is kept for the audit trail.
- Multi-level: approving one level hands the request to the next level. Only the final approval makes the answer final.
- **Reject:** the answer returns to the last approved value (`last_approved_value`). A rejected new entry keeps the values last saved by a lower-level approver and is marked Rejected. A reason is recorded in history.
- Evidence uploads for Section A are hidden in the approver queue.

### 1.9 Conditional follow-up answers
- When a Yes/No answer changes so a follow-up field no longer applies (e.g. Yes → No hides "Agency name"), the follow-up value is removed on the next save (new saves only; old history is unchanged).

### 1.10 Status rules (shown in the tracker and reports)
- Pending = nothing entered. In progress = partly entered. Completed = fully entered. Awaiting approval = completed and waiting. Approved = final. Rejected = refused by an approver.
- Computed values (e.g. a women-representation percentage) alone never count as "In progress".
- Workforce matrices count as Completed only when all 12 expected cells are filled.
- A table with only labels and `percentage: 0` counts as empty.
- **GAP:** The tracker reads a stored `resolved_status`; the reporting page recalculates. The KPI sync does not refresh the stored value, so the two can differ until the next save.

### 1.11 Status colours (tracker)
Pending grey, Draft slate, In progress yellow, Completed blue, Awaiting approval purple, Approved green, Rejected and Overdue red. (Palette file: `frontend/src/components/tracker/statusPalette.js`.)

---

## 2. Overwrite rules (ESG KPI vs a person's answer)

A BRSR/GRI question can be filled automatically from ESG KPI data (the "KPI sync"). Each question, per organization and reporting period, is in one of two modes:
- **KPI mode (default):** the KPI sync owns the answer. People cannot overwrite it silently.
- **Manual mode:** a person owns the answer; the KPI no longer updates it.

### 2.1 Who may overwrite
- **Only an Admin** can switch a KPI-fed question to Manual [Server].
- A non-admin who saves a KPI-fed question is refused: "This answer is filled from ESG KPI - <category>. Ask an admin to overwrite it first." (409 `KPI_FILLED`)

### 2.2 Overwrite on save
- When an Admin saves their own answer to a KPI-fed question, the server returns 409 `KPI_OVERRIDE_REQUIRED`; the screen shows **"Overwrite ESG KPI data?"** with three choices:
  - **Overwrite with my response** - saves the answer and switches the question to Manual for that period.
  - **Keep KPI data** - nothing is saved; the KPI value stays.
  - **Cancel** (or closing the dialog) - nothing is saved; the Admin's edits stay on screen.
- The decision is stored per question and period with who decided and when.

### 2.3 Overwrite when assigning
- Assigning a KPI-fed question needs an explicit decision per question:
  - **overwrite** - the question becomes Manual and a person is assigned.
  - **kpi** - the question stays KPI mode and **is not assigned at all** (any existing assignment is deleted).
  - No decision on a KPI-mode question: it is skipped, not assigned.

### 2.4 "Match with KPI" (compare and revert)
- For a manually answered KPI-fed question, an Admin can open a side-by-side comparison of the manual answer and what the KPI would fill.
- **Use KPI response:** switches back to KPI mode. Open proposals on that question are cancelled ("Closed because <admin> switched this question back to the KPI answer"), pending submissions are marked superseded, and an audit entry `kpi_override_reverted` is written.
- **Keep my response:** leaves it Manual.
- Row labels and computed percentages do not count as real data when comparing.

### 2.5 Turnover and multi-year answers
- Manual overwrites are excluded from live auto-fill.
- Previous and prior years are read from their own records.
- All three years go in one approval request. There is no "Total" row.

### 2.6 Known gaps
- **GAP:** Section A parts I-III saves use a plain save and do not show the overwrite dialog; a KPI-fed question there shows an error instead.
- **GAP:** On the GRI disclosure-level save, a refused (cancelled/kept) question still lets the others save and shows a green "N response(s) saved" with no mention of the refusal.
- **GAP:** BRSR Section A multi-question save reloads the form after a refusal, so unsaved edits are lost.

---

## 3. Reporting year and tracker rules
- One Reporting Period selector controls all tracker tabs (Environment, Social, Governance, BRSR, GRI).
- The year is saved on every assignment and every question response.
- Filters on the BRSR/GRI tabs (Search, Status, Assignment, Assignee) work on whole sections. Environment/Social/Governance filters hide rows that do not match.

## 4. Other standing rules from instructions
- Approver queue and history must show rejection and supersede reasons.
- Section A group I uses the numbered table layout; groups II-VII keep the old layout until changed.
- The user instruction "don't change" means answer only; make no code changes.
