# ESG Platform Roadmap

## P0 — Immediate
### Deadline Reminders (multiple days before, e.g. 10 and 7) — P0
- Daily cron endpoint (`POST /api/cron/send-reminders`, registered in `.emergent/crons.yml`) scans open tasks; if `due_at − today` matches a saved offset, emails the right recipients and creates an in-app notification. Convert `reminder_rules` to a list of day offsets (multi-select); log each send so it is never repeated.
- Also: escalation emails (5/10 days overdue) from the same cron.

### Due-Date Changes Must Update Existing Tasks — P0
- `assignment_service_v2` has an empty `pass` where a changed `due_config` should recompute `due_at`. Recompute for pending/overdue/backfill tasks only (keep completed and awaiting-approval), write an Activity entry, then re-sync task status.

### Reminders Go to the Approver When Awaiting Approval — P0
- Recipient by task state: no data → assignees; awaiting approval → current approver; rejected → assignee; completed → nobody. Apply the same rule to the Tracker bell ("Send Reminder"), which currently only emails `assigned_to_user_id`; make it email all active assignees and log it in Activity.

### Due Schedule "Due In N Months After Period End" — DONE (not browser-tested)
- `due_config.month_offset` (0–3) added for monthly/quarterly/half-yearly/yearly; e.g. day 10 + 1 month → March period due 10 April. Applies to newly generated tasks; existing tasks only change once the P0 due-date-change item above is built.



### BRSR Turnover Display Verification
- Verify the Section A turnover matrix for current, previous, and prior financial years using the active reporting-period response. Confirm Employee and Worker rates display in the intended columns and that switching reporting periods never leaves stale values. Testing is paused until explicitly authorized.

### BRSR Training UI Verification
- Verify the P3-E8 table displays the synced `workers_female`, `workers_male`, and `workers_total` values and retains blanks for worker training measures until worker-recipient training records exist. Browser testing is paused until explicitly authorized.

### Training and Unit UI Verification
- Verify Training Total Attendees updates and displays after editing female or male attendees, and verify Social/Governance count validation messages use Number rather than Litres. Browser testing is paused until explicitly authorized.

### BRSR Principle 5 UI Verification
- Verify P5 Human Rights Training shows all six Diversity denominators, POSH shows 2 filed and 1 upheld, and generated reports render the corrected P5 response keys. Browser testing is paused until explicitly authorized.

### P5 Wages and Remuneration UI Verification
- Verify Minimum Wages Total (A) and Remuneration Male/Female count cells show their synced Diversity values, while wage classifications and median-pay cells remain editable/manual. Browser testing is paused until explicitly authorized.

### P6 Resource Units UI Verification
- Verify all four updated Principle 6 tables render their Units column, with J on energy rows and kl on mapped water rows. Browser testing is paused until explicitly authorized.

### P6 Waste Units UI Verification
- Verify Waste Management renders its Units column with MT on physical waste rows, including generated, recovered, and disposed totals. Browser testing is paused until explicitly authorized.

### Principle 9 UI Verification
- Verify Consumer Complaints presents the new separate Restrictive and Unfair Trade inputs and that P9 displays 23/0 under Restrictive and 157 data-breach instances. Browser testing is paused until explicitly authorized.

### Principle 3 and Section A UI Verification
- Verify P3 Total (A) cells display locked Diversity values in all four updated tables and that Section A presents the organization name/corporate address when no BRSR-specific value is saved. Browser testing is paused until explicitly authorized.

### Avoided Green-Energy Emissions Verification
- Verify renewable Scope 2 identification, facility/year factor resolution, kWh/MWh/GWh conversion, date and facility filtering, annual-period proration, equity allocation, empty states, and desktop/mobile KPI layout. Testing remains paused until explicitly authorized.

### GHG Facility Access Verification
- Verify the newly implemented centralized GHG policy with assigned versus unassigned facilities across list/detail/create/update/delete/history, C7, Sinks, dashboard analysis, Base Year, Scope 3 Bulk Upload, OCR evidence finalization, and AI summary aggregation.
- Verify workflow-enabled organizations ignore direct assignments and preserve existing workflow assignment behavior; verify organization admins retain full organization access.
- Verify Super Admin and organization-admin facility pickers, Logs/Analysis-only navigation, direct-route redirection, and responsive desktop/mobile behavior. Testing is intentionally blocked until the user explicitly authorizes it.

### Editable Workforce Total Policy
- Make each workforce grid explicitly choose one total policy: **calculated and locked from detailed rows**, or **manually entered with strict component validation**. Remove any mixed behavior caused by hidden/stale total fields. Existing testing data does not constrain this work and may be normalized as part of the implementation.

### Supplier Questionnaire Section Applicability Scoring
- Fix the new per-question ESG scorer so an absent section is not emitted as `0`. When a questionnaire has no Governance questions and Governance has no configured weight, return Governance as not applicable/blank in score breakdowns, supplier snapshots, rankings, and charts. Do not penalize the ESG total; normalize only scored, weighted sections. Preserve the existing legacy scorer behavior and audit the recalculation impact for affected submitted questionnaires.

### GHG Add/Edit Scope 3 Selection Layout Parity
- Refactor the legacy `EmissionEditForm` Scope 3 source-selection layout to use the same responsive grid behavior as the Add GHG form. Keep Category, Calculation Method, Activity Type/Subcategory where applicable, and Activity in one adaptive selection row whenever viewport space permits; preserve the existing conditional controls, custom-activity flow, form state, and calculations. The Edit form must no longer force Activity into a separate row merely because it uses a different component structure.

### Supplier Reporting Policy
- Make supplier facility allowance an intentional configurable policy instead of a fallback.
- Add a deliberate parent-controlled migration/reassignment flow for existing suppliers when a new immutable assessment-program revision changes supplier GHG permissions (Custom Fuels, Process Emissions, or Flaring). Existing and newly added suppliers must be able to be aligned explicitly without silently changing issued assessments.

### User Verification
- Verify GHG period row limits in the live workflow:
  - 10 monthly rows accepted for May and another 10 for June.
  - 11th row for one month rejected.
  - 120 yearly rows accepted for one reporting year when monthly allowance is 10.
  - Bulk Upload preview marks excess rows as errors and saves only valid rows.
- Verify the existing soft-deleted supplier access blocker for login and session refresh.

### Canonical Target-System Consolidation
- Unify Org Config target overrides, Voluntary Targets, and Base Year Target Setting under one target catalog.
- Reconcile `/sustainability-config/target-fields` with `/esg-targets/lookup/categories`.
- Map custom GHG and Energy target fields to canonical `field_code` values without duplicate targets.

## P1 — Upcoming

- **P1 — Verify the new Materiality module end to end:** create each assessment type, run a survey and invitation email, scoring panel, approval, reporting-scope gating of GRI questionnaire/tracker, exports, evidence upload, public pages. Not tested yet.

- **P1 planned — Multi-level location hierarchy (Org → Facility → Warehouse → Department):** Make `facilities` a tree (keep the collection and `facility_id` field; add `parent_id`, `level_type`, `ancestor_ids`), with org-configurable level names and a depth cap (~4–5). Add one descendant-expansion resolver used by KPI engine, dashboards, reports, targets, and Internal AI queries so a node's totals = own + descendants (no overlap). Scope user access, assignments, and approvers to subtrees; replace facility dropdowns with a cascading/tree picker; update bulk upload, OCR facility aliases, and cascade delete. Existing data needs no migration (missing `parent_id` = top-level; existing `facility_id` values stay valid). Open decisions: equity-share inheritance per node; whether org-level (null facility) stays the root; moved nodes keep records at their original path. Estimate: Phase 1 (tree model, UI, resolver, access, core roll-ups) ~1.5–2.5 weeks; Phase 2 (reports, bulk upload, OCR, targets, base year, PCF, AI queries) ~1–2 weeks. Update `db_schema_descriptions.json` and regenerate `DATABASE_SCHEMA.md` when fields are added. No application behavior changed.
### Tenant-Scoped Metadata & Policy Architecture Consolidation
- Consolidate ESG, GHG, KPI Definitions, Organization Config, BRSR/GRI reporting, dashboards, targets, and Supplier Assessment around one versioned, tenant-scoped metadata and policy engine.
- Make built-in and custom fields/KPIs first-class through stable immutable IDs, effective-dated schema versions, lineage, audit history, and non-destructive migrations so later configuration changes never reinterpret historical data.
- Add organization-level mapping policies for every KPI/report destination: enabled/disabled, source KPI, framework/question/path, aggregation, formula, unit conversion, effective dates, and sync mode (`unlinked`, `suggest`, `auto-fill`).
- Add configurable conflict/edit policies: KPI wins, manual answer wins, or approval required; mapped cells can be locked or editable per organization and reporting period.
- Convert the dormant proposal workflow into the reusable `suggest/approval required` policy rather than maintaining it as a separate special-case system.
- Make GHG methodologies, factor priority, organizational boundaries, Scope 3/custom categories, approvals, and report mappings organization-configurable without rewriting historical calculation snapshots.
- Make Supplier Assessment taxonomy, questions, scoring, evidence rules, assignments, approval workflows, GHG permissions, and ESG/KPI/report mappings versioned per organization/program revision.
- Replace module-specific conditionals with registries/strategies for source extraction, calculations, aggregation, transformations, rendering, scoring, and sync policies. Remove business rules duplicated across Python schemas, seed scripts, React configs, and live database documents.
- Add an effective-configuration resolver with precedence: platform default → organization policy/version → program/framework/reporting-period override, plus an admin read-only explanation of the resolved rule and its provenance.
- Deliver through compatibility adapters and staged migrations so existing organization configuration, records, response history, formula snapshots, supplier submissions, and reports continue to work unchanged until explicitly migrated.

### Weighted Annual Data-Breach PII Percentage
- Replace the current unweighted monthly average with `(summed breaches involving customer PII ÷ summed data-breach incidents) × 100` for BRSR P9. Current FY 2026–27 source values indicate `29 ÷ 157 × 100 = 18.471337%`. **Confirmed still open in the code as of this session.**

### LPG / Duplicate-Fuel Allowed-Unit Validation
- `backend/calc_engine/execution.py` `validate_input_unit` (unit_source == "fuel") looks the fuel up by `fuel_name`/`fuel_type` before `fuel_id`, so duplicate fuel names with different allowed units give false unit errors. Prefer `context.fuel_id`/`selectedFuelId` first, then fall back to name. **Confirmed still open in the code as of this session.**

- Retire the overlapping broad Scope 3 `subcategory_selection` mapping for C8/C10/C11/C13/C14: prefer the formula-group-owned C8, C10/C13/C14, and C11 mappings, preserve the broad mapping only while a verified legacy formula version requires it, then archive/delete it.
- Add inline Save validation errors to the monthly ledger so every affected field is shown at once rather than returning one toast at a time.
- Add controlled decision-tree rebind and mapping-clone workflows to Formula Builder/Input Field Mapping, including a mandatory preview of affected category branches before applying either action.
- Fix Scope 3 Category 3 Activity Based Add-form unit defaults: keep the selected `scope3_ef.allowed_units` as valid choices, but initialize new monthly/yearly quantity rows from that activity's `default_unit` (for example, Diesel (average biofuel blend) defaults to `L`, not the first allowed unit `m3`). Preserve valid explicit OCR/spreadsheet units, manual user selections, saved Edit units, and historical records; do not broaden the change to other Scope 3 categories or methods.
- Configure the C8 `floor_area_share` input-field mapping (Decision Tree version 11 and Activity Based/Supplier Method formulas are published). Bulk Upload is deferred.
- Persist Repo Pilot Data Retrieval and Internal Data AI chats with unified conversation sessions, then expose retrievable history in Repo Pilot.
- Add multi-organization membership/context for suppliers that are also standalone customer organizations.
- Add parent-configurable Supplier GHG dashboard widgets, KPIs, and visibility.
- Implement a cleaner Supplier-to-Customer conversion architecture.
- Fix the Supplier Documents `Submit and lock` confirmation dialog trigger.
- Enable the ORG1 Training module in staging after explicit user confirmation.
- Restart the staging backend/pod so the R2 singleton re-reads `R2_BUCKET_SUPPLIER_ASSESSMENT`.
- Fix BRSR Section A stale form data when switching reporting years.
- Document replacement and version-publishing UI.
- Advanced Document response types, including upload-required workflows.
- Custom Dashboard consuming configured KPI cards.
- Target Settings UI for explicit `target_direction` configuration.
- SHA-256 evidence integrity verification.
- Customer organization onboarding wizard.
- Supplier organization onboarding wizard.
- BRSR Word export and previous-year columns.
- Map ESG metrics and GHG results to BRSR/GRI questions as reviewable suggested responses. Users must be able to accept an imported response, reject it and answer manually, or reverse either decision later while preserving immutable response history, source provenance, and stale-source detection.
- MIS schedule preview and report bookmarks.
- Canonical RBAC overhaul phases 1–5 — paused until explicit user instruction.

## P2 — Later
- Organization-specific Import Mapping Profiles for OCR and Bulk Upload: create versioned, organization-scoped profiles that map scanned logbooks and non-standard spreadsheets into one canonical import row. Support source-column/header mapping, fixed values, approved facility aliases, date-to-reporting-period transformation, unit normalization, and fixed factor/activity values. Apply the same shared mapping engine after OCR extraction or spreadsheet parsing, then retain profile/version, raw values, transformations, and review exceptions as import provenance. Keep facility ownership, factor/unit compatibility, and normal calculation validation mandatory; do not silently guess ambiguous facility aliases. Seed the existing standard OCR ledger and Scope 3 bulk template as default profiles so the current paths remain supported while custom layouts avoid per-organization code branches.
- Design and execute the production legacy-emission migration for records created before calculation versioning:
  - Preserve stored inputs, outputs, totals, reporting periods, and timestamps without recalculation.
  - Infer missing Scope 1 methodologies from saved field signatures; send ambiguous records to manual review.
  - Treat old Scope 3 Spend Basis records without a currency-method choice as legacy PPP/Inflation where supported by their saved fields/formula lineage.
  - Create immutable legacy formula and decision-tree snapshots, then backfill only calculation metadata and migration provenance.
  - Keep unresolved records calculation-locked and never fabricate historical calculation audit details.
  - Use an idempotent dry-run report, pre-migration backup, aggregate/hash comparisons, and rollback support.
- Database-level Bulk Upload duplicate detection across separate uploads.
- Effective Settings read-only summary for Super Admins.
- Repair pre-existing non-golden backend suite failures, including `test_supplier_training_focused.py`, when testing is unblocked.
- Custom Fuel month-value copy.

## P3 — Future
- Bulk Upload progress indicator for large workbooks.
- Bulk Upload history dashboard with status, row counts, and error-report downloads.
- Dashboard Scope 1 and Scope 3 emissions deduplication.

## Explicitly Deferred
- AI-credit consumption/deduction enforcement.
- Bulk Upload biogenic scope selection.
- Extended Scope 2 custom-fuel parity.
- Broader RBAC changes until the user resumes that program.

## Completed Recently
- ESG questionnaires now use reusable, year-neutral templates with a dynamic bracketed reporting-year display (for example, **ESG Annual (Standard) [FY 2025-2026]**). Supplier assignment management is period-scoped, while Basic/Standard/Advanced templates remain available for reuse in subsequent years. Focused source/format checks passed; no browser/API workflow testing was run per the user’s earlier instruction.
- Added the Tier 1 workbook-backed **ESG Annual (Basic)** questionnaire bank with 25 questions and 350 total points. It is seeded for all current/future organizations and has an independent Super Admin configuration toggle. Focused static checks passed before the user requested no further testing.
- Required and Not Required Supplier Questionnaire Yes/No questions now display and persist Max points / 0 awards instead of legacy 100 / 0 percentages. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per user instruction.
- Supplier Questionnaire Type C authoring now uses Max points-based **Yes with evidence**, **Yes without evidence**, and **No** point controls in both Add and Edit; the API persists all three awards and the scoring engine consumes them. Production build and focused calculation checks passed before browser/API testing was stopped by user request.
- Isolated OCR Unit/Currency mismatch highlighting from the shared missing-field list, so incompatible-unit errors no longer highlight Facility, Reporting period, Subcategory, Quantity, or Cost. Standard missing-field responses retain their existing multi-field highlighting. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Corrected OCR mismatch highlighting so a valid factor stays unhighlighted and only the incompatible Unit/Currency input receives the required/error treatment. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Corrected OCR mismatch UX: matching factors remain selected while only the incompatible Unit/Currency value is cleared; allowed values are shown and Save stays blocked pending an explicit compatible selection. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Replaced OCR’s unsafe factor-unit fallback with explicit source-unit validation: direct Save and Edit auto-matching now show the selected factor’s allowed units and never substitute an incompatible extracted unit. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Fixed direct OCR Save to use the same first-configured input fallback as Edit after an unambiguous factor match, removing the unnecessary Edit round-trip for valid rows. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Corrected Excel invoice payload handling: stopped generating `ROW-###`, and defensively strips legacy generated placeholders before OCR-to-GHG saves and final provenance generation. Genuine invoice numbers remain untouched. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Corrected OCR defaults and scroll presentation: missing currency now defaults to INR, generated Excel row IDs become blank editable Invoice number fields, and only the neutral custom ledger scrollbar is visible. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Corrected OCR ledger overflow with an explicit column-width content rail, ensuring the GHG-style scrollbar appears whenever required; selected-only OCR actions again appear only after selecting rows. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Simplified the OCR review toolbar: removed All rows and fixed the action-first order of Save/Reject Selected, Save/Reject All, Search, and Scope. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Aligned OCR horizontal scrolling with GHG’s overflow-gated draggable scrollbar and wheel behavior. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Refined OCR Scope 3 cost display and edit defaults: zero/missing costs render as `—`, edit currency defaults to INR through factor selection, and reporting periods display date-only values. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Refined OCR review operations: kept the horizontal scrollbar visible, moved bulk Save/Reject controls into the filter row, styled Clear workspace as a primary action, and hid generated `row-###` invoice placeholders in edit dialogs. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Enforced compact label-to-input stacks for every yearly-field variant, including Quantity Used, and lifted input rows 12px to remove residual blank space without changing annual data or calculations. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Repaired malformed OCR ledger JSX that triggered the application error boundary after successful OCR processing. OCR upload data and extracted rows were not changed. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Aligned OCR’s primary actions with Bulk Upload’s primary color; removed its duplicate refresh-style clear control and redundant bulk-bar Select all checkbox, keeping the ledger header selector. Removed remaining fixed label-height reserves from yearly optional/override inputs. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Removed the Reports-page AI-Powered badge and eliminated the fixed yearly-input label height that created a large gap above Quantity Used. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Refined GHG yearly-entry spacing and reporting labels: changed Organization wording to **Purpose of the GHG Report**, removed the GHG report Available badge, and clarified calculated-emissions rounding. Status is now sortable in the GHG ledger, while Reset widths sits on the far right of the scope controls. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Refined OCR Extraction surfaces and the desktop review ledger: History/Upload Files/Download template now have a distinct light-teal surface, while the ledger supports horizontal scrolling, per-column resize persistence, keyboard scrollbar control, and Reset widths. Mobile remains unchanged. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Fixed C5/C12 Waste Water Treatment’s untyped disposal path: Add/Edit now retain canonical `activity_type: other`, and Scope 3 `activity_value` is recognized as Quantity Used for display. Existing records and audit history were not rewritten. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Prevented stale Scope 3 activity metadata in future direct cross-scope saves. Scope 1, Scope 2, and Biogenic Scope 1 updates now unset only Scope 3 selection fields; audit diffs use scope-aware activity/method logic. Existing records and prior audit entries were intentionally untouched. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Persisted C12 disposal classification in `scope3_ef`: all 184 C12 factors now store base `activity_name`, canonical `activity_type`, and `activity_type_label`, while their original factor IDs, activity strings, units, and formulas are unchanged. Backup: `/app/.emergent/backups/c12-activity-taxonomy-20260923T113634Z`. **MIGRATION EXECUTED; NO FUNCTIONAL TESTING** per the user’s instruction.
- Hardened C12 Activity-first disposal selection for new records. Add/Edit now recognize C12’s code and display-name variants and resolve factors by canonical category identity, so a user selects a base Activity such as **Mixed Plastics** before valid Activity Types. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Extended the C5 Activity-first disposal taxonomy to C12 Add/Edit through one shared resolver. Legacy combined C12 names are presented as base Activity + valid Activity Type, existing records infer type from their saved factor ID, and variantless activities keep the Activity Type hidden without changing factor IDs or formulas. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Corrected records converted into C7 so Save persists canonical Employee Commuting identity/model metadata and clears incompatible prior-category fields. Existing malformed conversions reopen through a safe C7 identity fallback and self-canonicalize on their next Save. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Fixed C7 Edit category conversion so the generic record-level calculator and quantity validator no longer inspect employee-row fields. C7 continues through its dedicated employee-period calculation and submission validation, eliminating the false **Distance Travelled per Day is required** warning. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Completed the R2 draft-only evidence workflow for Organization Details, Facilities, ESG Records, and Sinks. Files remain local with preview/removal until Save; uploads and stored-file deletions begin only after the primary entity save succeeds, and failed record-link operations clean up newly uploaded objects. Sink evidence cleanup now follows its successful database update. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Fixed the Supplier Assessment questionnaire-load regression caused by an unexposed hierarchy helper; no questionnaire data was changed. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING**.
- Added independently answerable/scored one-level subquestions to Supplier ESG Questionnaires. Admins can create multiple always-visible follow-ups, while supplier and parent review views preserve the parent-child hierarchy.
- Added organization-aware annual FY/CY fallback for missing monthly Spend-Based currency, PPP, and inflation values across manual calculation, Bulk Upload, and OCR saves. Exact monthly values retain priority; fallback provenance is labelled.
- Synced all 30 platform reference catalogs from local MongoDB to staging. Document fingerprints match local, including calculation-engine formula and decision-tree version records; no version fields were rewritten.
- Removed the unused Google/Gemini/gRPC dependency chain that caused Python 3.14 deployment resolution failure; regenerated backend requirements, passed pip consistency validation, and corrected malformed `.gitignore` entries. Deployment readiness now passes.
- Reset staging to a clean platform baseline: a full checksum-verified backup was created, 6,491 user/company activity documents were removed from 94 collections while preserving indexes, platform catalog data was retained, and one superadmin account was created. **DATABASE VERIFICATION ONLY; NO API OR BROWSER TESTING**.
- Completed the approved legacy utility cleanup and observability improvement: removed 27 one-off diagnostic/migration/backfill/repair/normalization/seed files while retaining named regression tests. Added structured OCR lifecycle events and Bulk Upload validation/save rejection events. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Completed parent-facing Supplier Assessment unlock controls: removed the generic locked ESG panel from supplier eye detail, surfaced Parts/Components Manufactured and Plant Location, added an Org Information unlock flow with immutable revision history, and added Questionnaire/Document response unlock actions inside their Manage Suppliers dialogs. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Corrected Supplier Document unlock identifiers for grouped document versions and surfaced each submitted Org Information record’s date in parent supplier detail. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Completed remaining Supplier Assessment runtime logging: document requirement/configuration, archive processing, scoring execution and canonical score refresh, program-revision creation, and training/document assignment changes now emit structured developer events. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Updated Supplier Assessment org details: Vendor Code now appears before Company Name on supplier creation, and supplier-facing Revenue Information is now Org Information with persisted Parts/Components Manufactured and Plant Location fields plus parent-context tooltips. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Expanded Supplier Assessment developer runtime logs: invitation, reminder, assignment, and unlock email delivery now records sent/failed/skipped/deduplicated outcomes; GHG, questionnaire, document, revenue, and access lifecycle changes emit explicit locked/unlocked events. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Removed unreferenced completed staging migration/ingestion utilities. A source review confirms no executable backend, frontend, or utility code retains staging Mongo target variables or the staging database name. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Extended 48 Scope 1 liquid-volume fuel records to allow `L`, `kl`, `ml`, `m3`, `cm3`, preserving mass-unit order/defaults and leaving all 406 fuels without liquid-volume units unchanged. Backup: `/app/.emergent/backups/scope1-fuel-liquid-volume-units-20260921T123302Z.json`. **DATABASE CHANGE ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Reordered 100 C10/C11/C13/C14 Scope 3 EF factors that already allowed `L` to `L`, `kl`, `ml`, `m3`, `cm3`, preserving each unit set/default and leaving all 64 non-`L` factors untouched. Backup: `/app/.emergent/backups/c10-c11-c13-c14-existing-l-allowed-units-order-20260921T123020Z.json`. **DATABASE CHANGE ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Reordered 25 C8 Scope 3 EF factors that already allowed `L` to `L`, `kl`, `ml`, `m3`, `cm3`, preserving each unit set/default and leaving all 16 non-`L` C8 factors untouched. Backup: `/app/.emergent/backups/c8-existing-l-allowed-units-order-20260921T122837Z.json`. **DATABASE CHANGE ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Reordered 20 liquid-volume C3 Fuel Scope 3 EF `allowed_units` arrays to `L`, `kl`, `ml`, `m3`, `cm3`; preserved every factor’s unit set and `default_unit`, while leaving 8 mass-only Fuel factors untouched. Backup: `/app/.emergent/backups/c3-fuel-allowed-units-order-20260921T121758Z.json`. **DATABASE CHANGE ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Deleted 30 inactive duplicate Calc Engine input-field mapping records after a cross-scope audit confirmed active same-category replacements and no formula, decision-tree, emission-record, or history references. Active configurations and stored active data were preserved. **DATABASE AUDIT ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Refined Emissions scope navigation into compact rounded pills with a dark-emerald active state and mobile-safe wrapping. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- OCR History Rejected and Rejected All badges now use a consistent orange audit-status color. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Expanded OCR History into a wide file-and-row audit view. Non-cancelled files show extracted item, scope, category, subcategory, reporting period, and per-row Saved/Rejected/Pending Review outcome; resolved rows are retained as safe snapshots for future audits. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- OCR History now records uploader names from user `full_name` for new uploads and backfills legacy display names from stored uploader IDs. It labels file outcomes as Saved, Partially Saved, Rejected All, Event Cancelled, and Error, with Processing/Pending Review retained for open work. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Added OCR History at the OCR Extraction page header. It lists each organization file upload with filename, uploader, timestamp, and status; workspace cleanup now preserves this safe metadata while removing source files and OCR review rows. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- The Emissions Reset widths control is now visible only when at least one column differs from its responsive default width; restoring defaults hides it again. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- OCR Batch Queue is cleared with Clear Workspace. After the last source file resolves through save or reject, the workspace now clears itself automatically, including active upload and stale queue state. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- OCR normalization now recognizes British `kilolitres` as `kL`, and British `millilitre`/`millilitres` inputs convert their numeric quantity to `L`. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- OCR unit handling now canonicalizes tonne/tonnes/MT to `t` and litre/liters/Litres to `L` before edit persistence, factor validation, direct GHG save, and formula payload assembly. This aligns stored OCR values and ledger calculation inputs with Calc Engine symbols. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- The scrollable OCR selected-files box now uses rounded-2xl corners while preserving its file rows and capped scroll behavior. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- OCR defaults to Think on every new workspace visit and API request without a mode. Upload guidance and validation now enforce up to 20 source files per batch, 20MB per file, and explain that the first 15 pages of a PDF are processed. The Fast/Think shell is white, while the selected mode is dark teal. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- OCR file staging now keeps long selections inside a capped scroll container. Each file’s name, size, and validation/provider error are shown inline; errors remain visible beside the affected file in the background queue. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- OCR Fast/Think is now a shortened, pill-shaped dark-teal mode toggle with a readable active state; mode selection behavior and test IDs are unchanged. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- OCR selected-file staging now replaces the empty-state copy with one full-width file row per selection, including filename, file size, selection timestamp, and a remove control. The staged-file footer provides Process *n* files and Upload More Files actions. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- OCR Extraction’s initial upload state is now centered in the page without a surrounding card or dashed border. File selection, drag-and-drop, template download, selected-file controls, and all existing test IDs are unchanged. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Native Think OCR configuration parity: the OpenAI Think path now uses `OPENAI_API_KEY`, matching the uploaded standalone processor and the native OpenAI SDK initialization path. This removes the stale `OPEN_API_KEY_OCR` configuration mismatch introduced during wrapper removal. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Scope 3 C8/C10/C11/C13/C14 now display Subcategory **Grid Power** while retaining the existing `energy` decision value and factor filtering. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Emissions **Reset widths** now sits beside the Scope tabs and keeps the same column-width/scroll reset behavior. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- C3/C5 Bulk Upload now persists resolved factor Activity Type exactly as Manual Add/Edit and OCR do, while preserving C6/C7 spreadsheet-supplied types. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- C5 Add/Edit disposal filtering is now backed by a canonical factor taxonomy: all 184 C5 factors retain their original IDs/activity strings and add base Activity + normalized disposal type fields. C5 presents base Activity before only its valid Activity Type options; `other` factors such as Waste Water Treatment omit the type field. **MIGRATION PREFLIGHT AND STRUCTURAL VALIDATION ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Formula Builder clone destinations now include direct Scope 1 and Scope 2 categories/subcategories alongside approved Scope 3 groups. The clone is independent and never changes a decision tree automatically. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Group-aware Bulk Upload/OCR alignment: resolved Scope 3 activity formulas now carry their formula-group identity into calculation execution, and OCR hydration selects group-owned mapping defaults. Workbook columns and non-activity methods remain unchanged. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Formula Builder now includes formula-impact preview and an independent clone action; both Formula Builder and Input Field Mapping support category filters. Formula Builder warns about active branch impact before publishing; Input Field Mapping identifies group-owned/inactive-history records. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Scope 3 activity-basis formula/configuration isolation: local `test_database` now has the approved ten group-owned formula families and 31 group-owned field mappings. C10/C13/C14 share C10’s canonical activity branch; C6/C8/C11 retain isolated branch families. A non-destructive repair deactivated only duplicate nested migration clones, with all source/current records retained. **STRUCTURAL VALIDATION ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- C4/C9 now honor the configured calculation-field label for `km_travelled`; the category-specific **Distance Travelled** override was removed. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Approved staging GHG reset: emissions, GHG histories, pending GHG approvals, calculation audits, Scope 3 upload traces, Base Year data/history, and GHG supplier submissions are cleared from staging under a restorable backup manifest. R2 objects and `uploaded_files` metadata intentionally remain untouched; organization, facility, supplier, benchmarking, target, sink, and ESG records are preserved. **MIGRATION PREFLIGHT AND STRUCTURAL VALIDATION ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- Staging calculation catalog baseline: current formulas were already version-linked; the missing decision-tree version snapshots and formula-version maps are now present. The 32-factor C3 Activity Type classification was also applied to staging. Existing GHG records and their histories were left untouched. **MIGRATION PREFLIGHT AND STRUCTURAL VALIDATION ONLY; NO FUNCTIONAL TESTING** per the user’s instruction.
- C3 Add/Edit now uses canonical **Fuel**, **Electricity**, and **Steam** Activity Type filtering. A backed-up data migration classified 32 non-biogenic C3 factors in `scope3_ef`; legacy emission records and calculation history remain unchanged. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL TESTING** per the user’s explicit instruction.
- Supplier Assessment correlated logging: Documents, Training, multipart uploads, assignments, Questionnaire changes/submissions, revenue, evidence, manual review, reopen flows, and background media preparation now emit request-correlated structured events with safe entity IDs, counts, and stable failure codes. **SOURCE-REVIEWED ONLY; NOT RUNTIME-TESTED** per the user’s explicit instruction.
- Safe native OCR diagnostics: failed advanced Fast/Think OCR files now retain and log only provider, validated provider request ID, decoded category, status code, and timestamp. Quota/credit exhaustion is separated from rate limits and other provider failures without persisting secrets or raw provider data; customer responses remain generic. **SOURCE-REVIEWED ONLY; NOT RUNTIME-TESTED** per the user’s explicit instruction.
- Think OCR now uses native `AsyncOpenAI` Chat Completions with the existing models/key and uploaded request semantics. `emergentintegrations` and LiteLLM were removed after confirming they had no other code consumers; no `sk-emergent-` value or literal exists in current source/configuration. **SOURCE-REVIEWED ONLY; NOT RUNTIME-TESTED** per the user’s explicit instruction.
- Advanced Fast OCR now calls Anthropic through the native asynchronous SDK, matching the uploaded working processor's provider request format while leaving model IDs, prompts, queue behavior, and Think mode unchanged. **SOURCE-REVIEWED ONLY; NOT RUNTIME-TESTED** per the user’s explicit instruction.
- OCR failure banners are now session-scoped: stale failed-batch storage is cleaned when the workspace opens or a new upload starts, while a current-session upload failure still shows a retry action. This prevents generic OCR errors in an otherwise empty workspace. **SOURCE-REVIEWED ONLY; NOT RUNTIME-TESTED** per the user’s explicit instruction.
- OCR uploads now clear stale browser-stored failed-batch IDs when a replacement batch queues successfully, preventing an earlier provider/configuration failure from incorrectly persisting as the generic OCR error after recovery. **SOURCE-REVIEWED ONLY; NOT RUNTIME-TESTED** per the user’s explicit instruction.
- C6 Business Travel Bulk Upload no longer exposes **No. of Days Travelled**. Any modern or legacy C6 travel-day value is discarded before validation, calculation, and record persistence, while C7 retains the field. **SOURCE-REVIEWED ONLY; NOT RUNTIME-TESTED** per the user’s explicit instruction.
- Scope 3 Activity menus now use measured, adaptive dropdown widths in both Add and Edit: short activity lists retain the control width, while long labels expand the right-aligned menu only as far as required (up to the viewport-safe 34rem cap). **SOURCE-REVIEWED ONLY; NOT RUNTIME-TESTED** per the user’s explicit instruction.
- C6 Business Travel multi-trip entry: the Create form now supports multiple independently detailed trips for each monthly or yearly period. Every trip owns its dynamic inputs, route, air-travel airport details, and evidence attachments; completed trips are calculated and saved as individual emission records in one rollback-protected submission batch. Existing C6 Edit remains one record/trip at a time. **NOT TESTED** per the user’s explicit instruction; implementation was source-reviewed only.
- Added Scope 3 Bulk Upload currency-method inference: spend-only rows use Standard Currency Conversion, while supplied PPP/Inflation values select PPP and Inflation Rate and remain overrides.
- Aligned Scope 1 Bulk Upload Carbon Content, Oxidation Factor, and Quantity Basis EF persistence with manual entry by removing incorrect `is_override` metadata while preserving genuine override fields.
- Added immutable formula and decision-tree version pinning for all new manual/C7/Bulk Upload emissions, historical edit calculation, canonical formula snapshots, and server-side guards against silent upgrades. Older unversioned records remain untouched pending the approved migration design.
- Added configurable monthly, quarterly, and yearly supplier GHG submission cadence. Period submissions lock independently, parent unlock requires a reason with optional instructions and no secondary confirmation, and the shared backend guard blocks supplier writes to locked periods.
- Completed the canonical ESG response migration: all runtime reads/writes now use `organization_esg_responses`, immutable history remains in `esg_responses_versions`, the questionnaire queue is source-isolated, and the empty `esg_responses` collection was dropped after 37/37 migration regressions passed.
- Fixed supplier reminder filtering, completed-item due-date visibility, Annual Revenue required-state retention, and server-side supplier GHG restrictions. Custom fuels, Process Emissions, and Flaring are denied unless the parent program explicitly enables each policy.
- Connected supplier GHG program settings to the shared GHG form so disallowed Flaring, Process Emissions, and Custom Fuel controls are hidden as well as API-blocked; corrected generic supplier POST rejection behavior.
- Unit-driven monthly/yearly Density visibility, requiredness, reverse EF normalization, API guards, and stable Add Emission modal opening.
- Exact parent-program Scope 1/2 enforcement for supplier GHG; Scope 3 and Biogenic are excluded end-to-end.
- Muted, clickable supplier navigation for Dashboard, Sinks, Base Year, and Analysis with full-page premium overlays.
- Hidden supplier-facing GHG history controls while preserving canonical internal history and submission revision lineage.
- Supplier GHG reporting-period lock across Add, Edit, list, and backend create/update paths.
- Required, auditable supplier data-verification acknowledgement for final ESG and GHG submissions.
- Organization-aware Bulk Upload templates and validation.
- Scope 1/2/3 capability parity, Flaring, Process Emissions, and custom-fuel auto-detection.
- Upload preview summary, 24-hour pending-record TTL, save rollback, and file/row stability limits.
- Per-month and per-year GHG row allowance enforcement across manual and Bulk Upload paths.

## P0 — Active
- **OCR mismatch isolation remains broken in user verification:** ensure a Unit/Currency incompatibility highlights only the incompatible input, never Facility, Reporting Period, Subcategory, Quantity, or Cost. Retain the valid factor selection.
- **Immediate OCR validation clearing:** remove an individual field highlight as soon as that field is corrected; do not defer visual state clearing until another Save attempt.
- **Supplier ESG scorer:** empty, zero-weight sections must render N/A rather than 0; weighted empty sections must be excluded and active section weights re-normalized.

## Recently Completed
- **GHG Emissions Summary Excel export:** Reports now offers a two-sheet `.xlsx` download with editable reporting information, Scope 1/2/3 and biogenic tables, facility-level results, 2-decimal presentation, and formula-driven totals. The export remains available as a blank/partial template without configured base-year data. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Reports-module startup repair:** corrected the malformed Excel number-format literal that could stop the backend during module import/reload and interrupt login availability. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Excel export access:** added a visible Reports-card action that opens the GHG Summary download flow with Excel selected by default. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Scope 3 Excel consistency:** removed the legacy Scope 1–2 filter from the Excel branch so C1–C15 values are included and align with dashboard emission records. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **GHG reporting consistency:** established shared Decimal reporting adjustments for period proration and equity share, then applied the common policy to Dashboard summary/facility outputs, GHG Word reporting, and Excel export. Official user-facing summary rounding is 2 decimal places with `ROUND_HALF_UP`; calculation values remain unrounded through aggregation. Ledger and Base-Year code were intentionally untouched. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Dashboard GHG recovery:** fixed the shared reporting service’s `Decimal × float` equity-factor mismatch that returned a 500 from `/api/dashboard/stats` and resulted in empty/zero dashboard cards. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Dashboard/Excel reconciliation:** scoped category aggregation prevents Biogenic values from leaking into Scope 1/2/3 categories; Total GHG now excludes separately reported Biogenic across dashboard summary, facility, trend, and category display paths. Dashboard GHG presentation is standardized at two decimals. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Excel reporting-information cleanup:** removed redundant Unit and Reporting Year fields from the GHG workbook header. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Reports action layout:** replaced the two horizontal action boxes with three equal responsive cards for GHG Inventory Report, GHG Excel, and AI Executive Summary; this was frontend presentation work only. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Reports build repair:** restored the missing Reports action-grid closing tag that caused Babel to stop at the page’s closing JSX. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Reports card compaction:** removed the Report Contents panel and tightened report-card height, padding, and icon/title layout. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Reports dialog simplification:** removed historical-data and output-format controls; dedicated report cards determine the unchanged existing output format. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Reports action refinement:** Excel bypasses all-facilities confirmation, Word retains its history option, and report-card actions are centered. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Reports spacing refinement:** removed forced vertical card spacing and reduced action-card height. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **OCR template alignment:** the OCR download now follows the supplied 15-column Activity Ledger workbook structure, colors, validations, guide, and hidden lookup sheets. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **OCR template exact-match correction:** rebuilt the template from the uploaded workbook’s actual XML/styles after the first extraction proved incomplete; source sheet order, guide rows, header colors, comments, and ledger dimensions now align with the provided file. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Staging Scope 3 metadata sync:** C12 activity taxonomy and C4/C9 transport activity types are now aligned with local. No further action required for these 336 records.
- **Environment Others entitlement:** Others now locks when Climate Change, Material, and Other Emissions are all unavailable, with matching sidebar and route guards. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **OCR concurrent action state:** line-item Save and Reject loading are now independently keyed by OCR line-item ID across desktop, mobile, and edit-dialog actions. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Organization-level Sinks and ledger polish:** Sinks supports organization-level records alongside facilities, includes them in organization reporting, and uses a stable two-line Description ledger column. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **GHG dashboard visual consistency:** unified action/filter controls with the Scope & Category teal palette, aligned Facility Scope 1 green with Scope Trend, and compacted KPI unit/comparison lines. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Sinks ledger consistency:** evidence is now a compact GHG-style icon, and fixed columns prevent Description width from shifting between empty and populated rows. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Executive dashboard KPI polish:** compacted Reduction Target states, standardized Heatmap controls to teal, and added accented KPI heading icons. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Sinks reporting period UX:** replaced Financial Year/month labels with Reporting Period controls, including a native month-year picker for monthly edits and full FY/CY labels for annual entries. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **KPI spacing:** added slight value-to-comparison separation in executive GHG cards. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Executive GHG presentation:** preserves two-decimal tCO₂e values, adds Biogenic to Scope Breakdown, and aligns analytics chart card corners with the GHG dashboard. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Sinks evidence placement:** moved the compact evidence indicator next to Emissions Reduced. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Supplier list header:** moved search, Add Supplier, and Reporting Period into a responsive GHG-style header; Add Supplier now uses rounded-pill styling. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Supplier GHG header:** moved search, view toggle, and Reporting Period into a responsive GHG-style header; the toggle uses compact pill styling. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Supplier Documents & Training headers:** moved creation/search/period controls into responsive header rows and standardized their rounded controls; Supplier GHG search is narrower for a one-line desktop header. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Supplier GHG desktop fit:** compacted search, tab copy, and period labeling to keep the heading/control toolbar on one line. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Supplier GHG toolbar rebalance:** restored the full summary-tab label and increased Search to 224px while retaining compact title/period treatment. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Supplier GHG heading parity:** restored the common 3xl heading size and tightened the title-to-toolbar gap. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Supplier GHG toolbar alignment:** right-aligned desktop controls to remove trailing header whitespace after Reporting Period. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **Supplier GHG evidence icon:** log entries now use the main GHG ledger’s blue document evidence icon and count tooltip. **SOURCE-REVIEWED ONLY; NO FUNCTIONAL/API/BROWSER TESTING** per user instruction.
- **RBI monthly INR→USD standard conversion:** added exact monthly standard rates from Jan 2025 through Sep 2026, with RBI provenance and monthly resolver keys. No further action required.
- **Staging currency conversion sync:** fully replaced the staging table with all 31 local currency-conversion records after a rollback snapshot; staging content now exactly matches local.
- **C1 DEFRA 2026 factors:** added 60 year-2026 copies of C1 DEFRA templates using the approved factor values; 2025 source records remain unchanged.
- **C2 DEFRA 2026 factors:** added 60 year-2026 copies of C2 DEFRA templates using the approved factor values; 2025 source records remain unchanged.
- **C3 DEFRA 2026 factors:** added 50 year-2026 C3 copies with approved factors, one Bioethanol record, and normalized Heat/Steam source `DEFRA`; 2025 source records remain unchanged.
- **C4 DEFRA 2026 factors:** added 70 matched year-2026 C4 DEFRA copies using the approved factors; 20 unmatched HGV/freight input rows remain pending catalog metadata/template definition.
- **C6 DEFRA 2026 factors:** added 42 year-2026 Business Travel DEFRA copies using approved flight, ferry, road, taxi, bus, and rail factors; 2025 source records remain unchanged.
## P2 – Per-company control of KPI→BRSR/GRI autofill
- Setting (per company, optionally per question) to turn KPI autofill off, or keep the KPI value as a suggestion that the company can overwrite.
- Existing saved answers stay as they are; overwritten values get a "manual" source tag and are covered by audit log / version history.
- Needs: company setting, autofill skip logic, editable questions in BRSR/GRI forms, "manual override" label.

## DONE - Tracker per-period breakdown shows stale overdue (fixed; period-status now computed, detailed-progress matches quarters, monthly records satisfy quarterly tasks)
- `GET /api/esg-records/tasks/period-status/{assignment_id}` (esg_records/router.py) reads the stored `esg_reporting_tasks.status` and never checks data, so a quarter with a completed record (e.g. Q2) still shows overdue.
- Fix: compute each period's status with `completion_service.get_task_status` so it matches the tracker row counts.
- Also: `sync_task_statuses_with_data` is imported by the router but missing from `task_engine.py` (admin sync endpoint would fail); `refresh_overdue_tasks` is a stub.
- Related (not fixed): progress due date uses `due_config.day_of_month` of the quarter's last month, ignoring `quarter_end`, so a quarter can show overdue before it ends.

## P2 - GHG form refactor (remaining)
- Run the testing agent on the three hooks already split out of `EmissionEntryForm.js` (evidence handlers, C7 employee calculation, edit hydration): add emission, edit emission, evidence upload + duplicate warning, commuting flow. Not yet verified in the app.
- Split the rest of `EmissionEntryForm.js` (2,223 lines) and `EmissionEditForm.jsx` (about 1,770 lines), one section at a time, testing after each step:
  - Category / fuel / activity options (`standardCategoriesForScope`, `filteredScope3Activities`, `fuelsForCategory`, `handleCategoryChange`, `buildDecisionInputs`). A first attempt was reverted because these depend on values declared in an interleaved order, so they need reordering first.
  - Quantity and period inputs, Scope 3 method fields, Scope 1/2 fuel fields, submit and validation.
- Remove the leftover unused destructured values (value/setter pairs) in `EmissionEntryForm.js` and `Emissions.js`.
- Add the duplicate-evidence check to `ESGRecords.js` (older ESG records page); tag old ESG uploads with an evidence scope.

## TO DO (staging + prod data) - Energy rows copied from GHG have no category_id
- Code fix is in place (sync now takes `category_id` from `esg_record_categories` by name; the record dialog finds the category by name if the id is missing; fuel dropdown reads the Scope 1 fuel database at read time, so it needs no data change).
- Existing rows in staging and prod were not touched. Backfill once per environment: set `category_id` on `environment_records` (also social and governance) where it is null or missing, matching `esg_record_categories` on section + category + subcategory + sub_subcategory (fall back to sub_subcategory empty). Run it before relying on the Energy record dialog there.
- Done in the preview database only (23 `ghg_derived` Energy rows).
- Also check in staging/prod: the Energy list page rewrites "Last Updated" on every load (cause not yet investigated).

- Staging/prod: add Water > Recycled category (field "Total Water recycled", units Litres/KiloLitres/MegaLitres, key total_quantity_of_water_recycled) and KPI "Water Recycled (Total)" (ENV_WATER_CONSUPTION_COPY_1) — added in preview DB only; ship via catalog bundle export or add in setup UI.
