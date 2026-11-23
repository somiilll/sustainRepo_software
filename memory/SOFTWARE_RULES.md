# Software Rules (scenarios)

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

## 1. Who can see / open a question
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

## 2. First entry (no approved value yet), approval ON
| Who enters and saves | What happens | Status shown | Who sees the value | Whose queue |
|---|---|---|---|---|
| **User1** | Goes to level 1 | Completed, Awaiting Approval | Everyone with access sees User1's value (there is no approved value to show instead) | Approver1 (and Admin) |
| Approver1 approves | Moves to level 2 | Still Awaiting Approval | Same | Approver2 (and Admin) |
| Approver2 approves | Final | **Approved** | Everyone sees it | none |
| **Approver1** enters it himself | Enters at level 2 (skips his own level) | Awaiting Approval | Everyone with access | Approver2 |
| **Approver2** enters it | Direct save, no queue | Approved | Everyone | none |
| **Admin** enters it | Direct save, no queue | Approved / Completed | Everyone | none |
| Approval OFF, or no approver set | Last save wins, no queue | Completed | Everyone | none |

### Reject
- Approver1 or Approver2 (or Admin) rejects with a reason → status **Rejected**, reason is in version history.
- A rejected first entry keeps the values last saved by the lower-level approver (if any) and shows Rejected. User1 can edit and save again.

---

## 3. Editing an already **Approved** value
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

### Approver changes a proposal before approving
- Approver1/Approver2 may edit the proposed value before approving. The original submission is kept for audit; the approver's change is recorded in history.

---

## 4. Draft values ("Save as Draft")
| Scenario | What happens |
|---|---|
| User1 saves a **draft** | Saved straight onto the answer with status **Draft**. No approval is started and nothing goes to any queue |
| Who sees the draft | Everyone with access sees the same value with status Draft (last save wins) |
| User2 saves a draft after User1 | Replaces User1's draft value |
| User1 presses **Save Response** later | Normal save: goes through approval (section 2) and **removes other users' drafts and User1's own draft** for that question |
| Empty value | Always stored as Pending, never Draft or Completed |
| **GAP** | Saving a **draft over an Approved value** replaces the stored value directly with no approval (per code). Needs a decision |

---

## 5. KPI overwrite (ESG KPI vs person's answer)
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

## 6. Status meanings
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

## 7. Reminders
- Only Admin sends reminders. A reminder goes to the **assignee** when entry is pending and to the **approver at the current level** when approval is pending.
- Completed and Approved questions can't be reminded; unassigned questions have nobody to remind.

---

## 8. Reporting year (tracker)
- One Reporting Period selector controls the Environment, Social, Governance, BRSR and GRI tabs.
- The year is saved on every assignment and every answer. Progress, stats and awaiting-approval counts show only the selected year.
