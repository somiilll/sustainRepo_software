# Database Schema

This file lists each MongoDB collection (table) and its fields.
The text is in Simplified Technical English (ASD-STE100).

## How to keep this file correct

- Do not edit the field tables by hand. The script makes them from the database.
- When you add, remove or change a collection or a field, do these steps:
  1. Add or change the one-sentence use of the collection in `scripts/db_schema_descriptions.json`.
  2. Run `cd /app/backend && python ../scripts/generate_db_schema_doc.py`.
  3. Make sure this file shows the change.
- A collection with the text `NOT DESCRIBED YET` needs a sentence in the JSON file.
- The script reads up to 300 documents of each collection. A field that few documents have can be missing. Run the script again after you add data.
- A collection with no documents shows no fields. Add the fields to `empty_collection_fields` in the JSON file if they are important.

## How to read the field tables

- **Type**: the data type in MongoDB. A name with a dot, for example `address.city`, is a field inside an object.
- **Present**: `always` means all sampled documents have the field. `some` means only a part of them have it.

Collections: 197. Last made: 2026-12-04.

## Collection list

| Collection | Use |
| --- | --- |
| [`ai_audit`](#ai_audit) | Stores the audit log of the AI features (Repo-Pilot AI and Peer Benchmarking AI): who changed what and when. The feature field shows which AI feature the record belongs to: repo_pilot, peer_benchmarking, or shared. |
| [`ai_documents`](#ai_documents) | Stores the documents that users upload to the AI features (Repo-Pilot AI and Peer Benchmarking AI): the title, the number of pages, the reading status, and the credits spent. The PDF file itself is in object storage. The feature field shows which AI feature the record belongs to: repo_pilot, peer_benchmarking, or shared. |
| [`ai_passages`](#ai_passages) | Stores the passages that the system cuts from a document so that the AI features can find them. Each passage keeps the page and the position it came from. The feature field shows which AI feature the record belongs to: repo_pilot, peer_benchmarking, or shared. |
| [`airports`](#airports) | Stores airports with their codes and locations. The system uses it to find flight distances. |
| [`approval_history`](#approval_history) | Stores one entry for each approve, reject or edit action on an approval request. |
| [`approval_requests`](#approval_requests) | Stores each item that waits for approval, for example an ESG answer, a record or a GRI omission. Shows the approval chain and the current level. |
| [`approval_workflows`](#approval_workflows) | Stores the approval workflow rules that an organization sets. |
| [`approved_emission_records`](#approved_emission_records) | Stores emission records after an approver approves them. |
| [`audit_logs`](#audit_logs) | Stores the audit trail. Each entry shows who did what, to which item, and when. |
| [`auth_sessions`](#auth_sessions) | Stores the sign-in sessions of users. |
| [`base_year_emissions`](#base_year_emissions) | Stores the base year emission values of each facility. |
| [`base_year_emissions_deletions`](#base_year_emissions_deletions) | Stores base year records that a user deletes, with the reason. |
| [`base_year_history_events`](#base_year_history_events) | Stores each change to a base year record, with the values before and after the change. |
| [`brsr_kpi_import_proposals`](#brsr_kpi_import_proposals) | Stores the values that the system proposes for BRSR questions from KPI data. A user accepts or rejects each value. |
| [`brsr_report_version_counters`](#brsr_report_version_counters) | Stores the last version number of the BRSR report for each organization and year. |
| [`brsr_report_versions`](#brsr_report_versions) | Stores each saved version of a BRSR report. |
| [`bulk_upload_errors`](#bulk_upload_errors) | Stores the errors for each row of a bulk upload. |
| [`bulk_upload_jobs`](#bulk_upload_jobs) | Stores bulk upload jobs and their progress. |
| [`bulk_upload_pending_records`](#bulk_upload_pending_records) | Stores bulk upload rows that wait for a review before the system saves them. |
| [`bulk_upload_sessions`](#bulk_upload_sessions) | Stores the sessions of bulk uploads of data files. |
| [`catalog_sync_log`](#catalog_sync_log) | Stores the result of each catalog data synchronization. |
| [`category_frequency_configs`](#category_frequency_configs) | Stores the data entry frequencies that each category and subcategory allow, for example monthly. |
| [`cbam_audit`](#cbam_audit) | Stores the audit trail of the CBAM module. |
| [`cbam_certificates`](#cbam_certificates) | Stores CBAM certificates. |
| [`cbam_import_lines`](#cbam_import_lines) | Stores the lines of imported goods in CBAM reports. |
| [`cbam_installations`](#cbam_installations) | Stores the production installations for CBAM. |
| [`cbam_org_meta`](#cbam_org_meta) | Stores a flag that shows if the CBAM sample data exists for an organization. |
| [`cbam_scenarios`](#cbam_scenarios) | Stores CBAM cost scenarios. |
| [`cbam_shipments`](#cbam_shipments) | Stores shipments of goods that CBAM covers. |
| [`cbam_supplier_requests`](#cbam_supplier_requests) | Stores the requests that ask suppliers for CBAM emission data. |
| [`cbam_tokens`](#cbam_tokens) | Stores access tokens. A supplier uses a token to answer a CBAM request without an account. |
| [`cbam_verifications`](#cbam_verifications) | Stores the verification records of CBAM emission data. |
| [`ce_calculation_audit_logs`](#ce_calculation_audit_logs) | Stores a log of each calculation that the calculation engine runs. |
| [`ce_compound_units`](#ce_compound_units) | Stores units that combine other units, for example kg per km. |
| [`ce_decision_tree_versions`](#ce_decision_tree_versions) | Stores each saved version of a decision tree. |
| [`ce_decision_trees`](#ce_decision_trees) | Stores the decision trees that choose how the system calculates an emission. |
| [`ce_formula_versions`](#ce_formula_versions) | Stores each saved version of a formula. |
| [`ce_formulas`](#ce_formulas) | Stores the formulas of the calculation engine. |
| [`ce_input_field_mappings`](#ce_input_field_mappings) | Stores the links between form input fields and calculation variables. |
| [`ce_properties`](#ce_properties) | Stores the properties that a formula can use, for example an emission factor, with their units. |
| [`ce_property_source_mappings`](#ce_property_source_mappings) | Stores the source of the value of each property. |
| [`ce_unit_conversions`](#ce_unit_conversions) | Stores the rules that change one unit to another unit. |
| [`ce_variables`](#ce_variables) | Stores the variables that formulas use, with their type and unit. |
| [`competitor_benchmarks`](#competitor_benchmarks) | Stores benchmark data of competitor companies. |
| [`configured_metric_records`](#configured_metric_records) | Stores records for the metrics that an organization configures. |
| [`cron_runs`](#cron_runs) | Stores each run of a scheduled job. |
| [`currency_conversion`](#currency_conversion) | Stores exchange rates and inflation factors between currencies, by year. |
| [`emission_categories`](#emission_categories) | Stores the emission categories, for example fuel combustion. |
| [`emission_configurations`](#emission_configurations) | Stores the settings that link an emission category to a formula and a scope. |
| [`emission_factors`](#emission_factors) | Stores the emission factor values that calculations use. |
| [`emission_history`](#emission_history) | Stores each change to an emission record. |
| [`emission_records`](#emission_records) | Stores the emission data that users enter or that the system calculates. |
| [`environment_record_versions`](#environment_record_versions) | Stores each version of an environment record. |
| [`environment_records`](#environment_records) | Stores the environment data records, for example energy, water and waste. |
| [`esg_assignment_assignees`](#esg_assignment_assignees) | Stores which users do each assignment. |
| [`esg_assignment_history`](#esg_assignment_history) | Stores each change to an assignment. |
| [`esg_assignments`](#esg_assignments) | Stores the assignments of data entry work, with assignees, approvers and periods. |
| [`esg_frameworks`](#esg_frameworks) | Stores the reporting frameworks, for example GRI and BRSR. |
| [`esg_kpi_definitions`](#esg_kpi_definitions) | Stores the definitions of KPIs and how the system calculates them. |
| [`esg_org_configs`](#esg_org_configs) | Stores the ESG settings of each organization, for example the enabled frameworks and the approval workflow. |
| [`esg_question_configs`](#esg_question_configs) | Stores the questions of the frameworks, with their sub-questions and settings. |
| [`esg_questionnaire_responses`](#esg_questionnaire_responses) | Stores older answers of questionnaires, grouped by section. |
| [`esg_record_assignment_history`](#esg_record_assignment_history) | Stores each change to an assignment of a record category. |
| [`esg_record_categories`](#esg_record_categories) | Stores the categories and subcategories of ESG records. |
| [`esg_record_drafts`](#esg_record_drafts) | Stores drafts of ESG records that a user does not submit yet. |
| [`esg_reporting_tasks`](#esg_reporting_tasks) | Stores the tasks that the system creates for each reporting period of an assignment. |
| [`esg_response_drafts`](#esg_response_drafts) | Stores drafts of GRI and BRSR answers that a user saves before the final save. Each document holds the draft answers of one user for one disclosure. |
| [`esg_response_submissions`](#esg_response_submissions) | Stores each answer that a user sends for approval. |
| [`esg_responses_versions`](#esg_responses_versions) | Stores each version of an answer to a question. |
| [`esg_target_versions`](#esg_target_versions) | Stores each version of an ESG target. |
| [`esg_targets`](#esg_targets) | Stores the ESG targets of an organization. |
| [`esg_task_assignees`](#esg_task_assignees) | Stores which users must do each reporting task. |
| [`facilities`](#facilities) | Stores the facilities of organizations. |
| [`framework_question_links`](#framework_question_links) | Stores links between questions of different frameworks. |
| [`fuel_database`](#fuel_database) | Stores fuels with their calorific values and emission factors. |
| [`ghg_energy_sync_history`](#ghg_energy_sync_history) | Stores the history of the transfer of energy data to the GHG module. |
| [`governance_record_versions`](#governance_record_versions) | Stores each version of a governance record. |
| [`governance_records`](#governance_records) | Stores the governance data records. |
| [`gri_omissions`](#gri_omissions) | Stores the GRI disclosures that an organization omits. Each document holds the reason, the justification, the history and the open request for one disclosure and one period. |
| [`gri_report_version_counters`](#gri_report_version_counters) | Stores the last version number of the GRI report for each organization and year. |
| [`gri_report_versions`](#gri_report_versions) | Stores each saved version of a GRI report. |
| [`gwp_config`](#gwp_config) | Stores the global warming potential values of CO2, CH4 and N2O, by source and year. |
| [`hr_workforce_data`](#hr_workforce_data) | Stores the workforce data of each facility and financial year. |
| [`idempotency_cache`](#idempotency_cache) | Stores the keys of requests that the system already handles. This stops duplicate work. |
| [`internal_ai_conversations`](#internal_ai_conversations) | Stores the chats with the internal AI assistant. |
| [`internal_ai_embeddings`](#internal_ai_embeddings) | Stores text and vectors that the internal AI assistant searches. |
| [`kpi_framework_mappings`](#kpi_framework_mappings) | Stores how each KPI maps to a framework question. |
| [`kpi_source_decisions`](#kpi_source_decisions) | Stores the choice of a user on the source of a KPI value. |
| [`login_attempts`](#login_attempts) | Stores sign-in attempts. The system uses it to find repeated failed attempts. |
| [`ma_assessments`](#ma_assessments) | Stores the materiality assessments of organizations. Each assessment has a type (traditional, double, or financial), a financial year, its settings, and its approval status. |
| [`ma_audit`](#ma_audit) | Stores the audit log of changes in the materiality module. |
| [`ma_files`](#ma_files) | Stores the details of evidence files that users attach to an impact, risk, or opportunity. The files are in object storage. |
| [`ma_groups`](#ma_groups) | Stores the stakeholder groups and business groups of an assessment, with their weights. |
| [`ma_iro_scores`](#ma_iro_scores) | Stores the scores that people give to the impacts, risks, and opportunities of an assessment. |
| [`ma_iros`](#ma_iros) | Stores the impacts, risks, and opportunities of a topic in a double materiality assessment, with their scores and evidence files. |
| [`ma_outbox`](#ma_outbox) | Stores a record of each survey invitation email: the recipient, the subject, and whether the email was sent. |
| [`ma_participants`](#ma_participants) | Stores the people who give scores to an assessment: survey respondents, business reviewers, and scoring panel members. Each person has a personal link token. |
| [`ma_scope_overrides`](#ma_scope_overrides) | Stores the disclosures that an admin adds to or removes from the reporting scope, with the reason. |
| [`ma_scopes`](#ma_scopes) | Stores the reporting scope that an approved assessment publishes. The scope is the list of GRI disclosures that the organization must report for a financial year. |
| [`ma_scores`](#ma_scores) | Stores the scores that stakeholders give to the topics of an assessment. |
| [`ma_settings`](#ma_settings) | Stores the materiality settings of an organization, such as its logo, always-on disclosures, and the BRSR Core option. |
| [`ma_tokens`](#ma_tokens) | Stores the survey link tokens of an assessment. |
| [`ma_topic_suggestions`](#ma_topic_suggestions) | Stores the topics that stakeholders suggest in a survey. A user can accept or reject each suggestion. |
| [`ma_topics`](#ma_topics) | Stores the topics that an assessment evaluates, such as GRI topics or custom topics. |
| [`ma_versions`](#ma_versions) | Stores saved copies of an assessment at key points, such as submission and approval. The system uses them for the history and to compare versions. |
| [`material_topics`](#material_topics) | Stores the material topics. |
| [`mis_report_deliveries`](#mis_report_deliveries) | Stores the delivery settings of scheduled MIS reports. |
| [`mis_report_delivery_runs`](#mis_report_delivery_runs) | Stores each run that delivers an MIS report. |
| [`mis_report_history`](#mis_report_history) | Stores each MIS report that the system creates. |
| [`mis_report_schedules`](#mis_report_schedules) | Stores the schedules of MIS reports. |
| [`notifications`](#notifications) | Stores the notifications that users see in the application. |
| [`ocr_ext_audit`](#ocr_ext_audit) | Stores the audit trail of the OCR extraction module. |
| [`ocr_ext_credit_grants`](#ocr_ext_credit_grants) | Stores the OCR credits that an organization receives. |
| [`ocr_ext_decisions`](#ocr_ext_decisions) | Stores the emission activity choices that the OCR module remembers. |
| [`ocr_ext_deleted`](#ocr_ext_deleted) | Stores OCR jobs that a user deletes, with their credit use. |
| [`ocr_ext_facility_aliases`](#ocr_ext_facility_aliases) | Stores the names on invoices that the OCR module matches to facilities. |
| [`ocr_ext_factor_choices`](#ocr_ext_factor_choices) | Stores the emission factor choices of users for OCR rows. |
| [`ocr_ext_history`](#ocr_ext_history) | Stores the history of OCR extraction jobs. |
| [`ocr_ext_jobs`](#ocr_ext_jobs) | Stores the OCR extraction jobs of each organization. |
| [`ocr_ext_layouts`](#ocr_ext_layouts) | Stores the invoice layouts that the OCR module learns. |
| [`ocr_ext_queue`](#ocr_ext_queue) | Stores the OCR jobs that wait in the processing queue. |
| [`ocr_ext_results.chunks`](#ocr_ext_resultschunks) | Stores the parts of the OCR result data. |
| [`ocr_ext_results.files`](#ocr_ext_resultsfiles) | Stores the OCR result files of each job. |
| [`ocr_ext_seen_docs`](#ocr_ext_seen_docs) | Stores the keys of documents that the OCR module already processes. This finds duplicate documents. |
| [`ocr_ext_usage_events`](#ocr_ext_usage_events) | Stores each use of OCR credits. |
| [`ocr_factor_sectors`](#ocr_factor_sectors) | Stores the sector names that the OCR module uses to choose emission factors. |
| [`ocr_invoice_history`](#ocr_invoice_history) | Stores the history of invoice processing in older OCR versions. |
| [`ocr_line_items`](#ocr_line_items) | Stores the line items that the OCR module reads from invoices, with the edits of users. |
| [`ocr_uploads`](#ocr_uploads) | Stores the invoice upload batches of the OCR module. |
| [`organization_config`](#organization_config) | Stores the entitlements and settings of each organization. |
| [`organization_esg_responses`](#organization_esg_responses) | Stores the saved answers to GRI and BRSR questions. One document holds one answer for one question and one reporting year. |
| [`organization_financials`](#organization_financials) | Stores the financial data of organizations, for example turnover. |
| [`organization_framework_details`](#organization_framework_details) | Stores the company details that a framework needs, for example the BRSR general details. |
| [`organization_framework_yearly_data`](#organization_framework_yearly_data) | Stores yearly data that a framework needs. |
| [`organization_yearly_data`](#organization_yearly_data) | Stores yearly data of organizations, for example production and turnover. |
| [`organizations`](#organizations) | Stores the organizations (companies) that use the platform. |
| [`password_resets`](#password_resets) | Stores the tokens that users use to reset a password. |
| [`pcf_audit`](#pcf_audit) | Stores the audit trail of the PCF module. |
| [`pcf_org_meta`](#pcf_org_meta) | Stores a flag that shows if the PCF sample data exists for an organization. |
| [`pcf_products`](#pcf_products) | Stores the products that PCF studies cover. |
| [`pcf_settings`](#pcf_settings) | Stores the PCF settings of each organization. |
| [`peers_briefings`](#peers_briefings) | Stores the executive briefing that the system writes for a financial year of Peer Benchmarking AI: the headline, strengths, gaps, and actions. |
| [`peers_companies`](#peers_companies) | Stores the peer companies for Peer Benchmarking AI. Each record is one peer for one financial year, with the KPI values that the system read from the peer's report and a review status for each value. |
| [`pending_records`](#pending_records) | Stores records that wait for a decision before the system saves them. |
| [`pilot_answers`](#pilot_answers) | Stores the questions that users ask in Repo-Pilot AI, the answers, and the sources with proof for each answer. A deleted answer keeps a deletion mark. |
| [`production_quantities`](#production_quantities) | Stores the production quantity of each facility and period. |
| [`production_quantity_history`](#production_quantity_history) | Stores each change to a production quantity. |
| [`question_audit_log`](#question_audit_log) | Stores the audit trail of GRI and BRSR answers, drafts and submissions. |
| [`repo_pilot_chunks`](#repo_pilot_chunks) | Stores the text parts and vectors of documents in the document assistant. |
| [`repo_pilot_documents`](#repo_pilot_documents) | Stores the documents that users upload to the document assistant, with their processing state. |
| [`report_evidence`](#report_evidence) | Stores the evidence files that users attach to report answers. |
| [`report_evidence_history`](#report_evidence_history) | Stores each change to the evidence files of report answers. |
| [`sbti_targets`](#sbti_targets) | Stores the SBTi targets of organizations. |
| [`schema_migrations`](#schema_migrations) | Stores the result of each data migration that runs at startup. |
| [`scope3_ef`](#scope3_ef) | Stores the emission factors for Scope 3 categories. |
| [`scopes`](#scopes) | Stores the emission scopes: Scope 1, Scope 2 and Scope 3. |
| [`script_migrations`](#script_migrations) | Stores the names of one-time scripts that already run. |
| [`sectors`](#sectors) | Stores the industry sectors. |
| [`sinks`](#sinks) | Stores the carbon sinks of facilities and the emissions that they reduce. |
| [`social_record_versions`](#social_record_versions) | Stores each version of a social record. |
| [`social_records`](#social_records) | Stores the social data records, for example workforce and safety. |
| [`supplier_assessment_programs`](#supplier_assessment_programs) | Stores the supplier assessment programs that a customer creates. |
| [`supplier_document_requirements`](#supplier_document_requirements) | Stores the documents that a customer asks suppliers to give. |
| [`supplier_document_submissions`](#supplier_document_submissions) | Stores the documents that suppliers send. |
| [`supplier_document_versions`](#supplier_document_versions) | Stores each version of a supplier document. |
| [`supplier_document_views`](#supplier_document_views) | Stores each time a user views a supplier document. |
| [`supplier_ghg_submissions`](#supplier_ghg_submissions) | Stores the GHG emission data that suppliers send. |
| [`supplier_notification_deliveries`](#supplier_notification_deliveries) | Stores each notification that the system sends to suppliers. |
| [`supplier_question_banks`](#supplier_question_banks) | Stores the groups of questions for supplier assessments. |
| [`supplier_question_evidence`](#supplier_question_evidence) | Stores the evidence files that suppliers attach to answers. |
| [`supplier_questionnaire_responses`](#supplier_questionnaire_responses) | Stores the answers of suppliers to questionnaires. |
| [`supplier_questionnaires`](#supplier_questionnaires) | Stores the questionnaires that customers send to suppliers. |
| [`supplier_questions`](#supplier_questions) | Stores the questions in the question banks. |
| [`supplier_relationships`](#supplier_relationships) | Stores the links between customers and suppliers. |
| [`supplier_revenue_submissions`](#supplier_revenue_submissions) | Stores the revenue data that suppliers send. |
| [`supplier_training_assignments`](#supplier_training_assignments) | Stores the training that customers assign to suppliers. |
| [`supplier_training_consumption_events`](#supplier_training_consumption_events) | Stores each time a supplier uses a training item. |
| [`supplier_training_contents`](#supplier_training_contents) | Stores the training content that customers create. |
| [`supplier_training_progress`](#supplier_training_progress) | Stores the progress of suppliers in training. |
| [`supplier_training_requirements`](#supplier_training_requirements) | Stores the training that suppliers must complete. |
| [`supplier_training_upload_sessions`](#supplier_training_upload_sessions) | Stores the upload sessions of training files. |
| [`supplier_training_versions`](#supplier_training_versions) | Stores each version of a training item. |
| [`units`](#units) | Stores the measurement units with their symbols and conversion factors. |
| [`uploaded_files`](#uploaded_files) | Stores the information about files that users upload to file storage. |
| [`users`](#users) | Stores the user accounts, with their roles and organization. |
| [`vc_allocations`](#vc_allocations) | Stores the share of each item that each supplier supplies. |
| [`vc_assignments`](#vc_assignments) | Stores the requests that ask suppliers for the PCF of an item. |
| [`vc_audit`](#vc_audit) | Stores the audit trail of the value chain module. |
| [`vc_caps`](#vc_caps) | Stores the corrective action plans for suppliers. |
| [`vc_factors`](#vc_factors) | Stores the emission factors of the value chain module. |
| [`vc_items`](#vc_items) | Stores the items (parts) that customers buy from suppliers. |
| [`vc_outbox`](#vc_outbox) | Stores the messages that the value chain module sends. |
| [`vc_product_lines`](#vc_product_lines) | Stores the lines of the bill of materials of products. |
| [`vc_products`](#vc_products) | Stores the products that customers make. |
| [`vc_settings`](#vc_settings) | Stores the settings of the value chain module. |
| [`vc_supplier_pcfs`](#vc_supplier_pcfs) | Stores the product carbon footprints that suppliers send. |
| [`vc_suppliers`](#vc_suppliers) | Stores the suppliers of the value chain module. |

## Fields of each collection

### ai_audit

Stores the audit log of the AI features (Repo-Pilot AI and Peer Benchmarking AI): who changed what and when. The feature field shows which AI feature the record belongs to: repo_pilot, peer_benchmarking, or shared.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `action` | string | expected |
| `after` | object, object (changing keys) | expected |
| `after.ai` | object | expected |
| `after.created_at` | string | expected |
| `after.created_by` | string | expected |
| `after.credits` | number | expected |
| `after.doc_id` | string | expected |
| `after.doc_title` | string | expected |
| `after.error` | null | expected |
| `after.filename` | string | expected |
| `after.fy` | string | expected |
| `after.id` | string | expected |
| `after.name` | string | expected |
| `after.org_id` | string | expected |
| `after.reader` | string | expected |
| `after.reader_tier` | string | expected |
| `after.sha256` | string | expected |
| `after.size_bytes` | integer | expected |
| `after.source_type` | string | expected |
| `after.status` | string | expected |
| `after.title` | string | expected |
| `after.updated_at` | string | expected |
| `after.values` | object, object (changing keys) | expected |
| `at` | string | expected |
| `before` | null, object | expected |
| `before.created_at` | string | expected |
| `before.created_by` | string | expected |
| `before.doc_id` | string | expected |
| `before.doc_title` | string | expected |
| `before.filename` | string | expected |
| `before.fy` | string | expected |
| `before.id` | string | expected |
| `before.name` | string | expected |
| `before.org_id` | string | expected |
| `before.reader` | string | expected |
| `before.reader_tier` | string | expected |
| `before.sha256` | string | expected |
| `before.size_bytes` | integer | expected |
| `before.source_type` | string | expected |
| `before.status` | string | expected |
| `before.title` | string | expected |
| `before.updated_at` | string | expected |
| `before.values` | object | expected |
| `entity` | string | expected |
| `entity_id` | string | expected |
| `org_id` | string | expected |
| `user` | string | expected |
| `feature` | string | expected |

### ai_documents

Stores the documents that users upload to the AI features (Repo-Pilot AI and Peer Benchmarking AI): the title, the number of pages, the reading status, and the credits spent. The PDF file itself is in object storage. The feature field shows which AI feature the record belongs to: repo_pilot, peer_benchmarking, or shared.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `credits` | number | expected |
| `filename` | string | expected |
| `image_only_pages` | list | expected |
| `note` | string | expected |
| `org_id` | string | expected |
| `pages` | integer | expected |
| `passage_count` | integer | expected |
| `passages_with_unverified_numbers` | integer | expected |
| `reader` | string | expected |
| `reader_pages` | integer | expected |
| `reader_pages_billed` | integer | expected |
| `reader_pages_wanted` | integer | expected |
| `reader_tier` | string | expected |
| `sha256` | string | expected |
| `size_bytes` | integer | expected |
| `status` | string | expected |
| `table_count` | integer | expected |
| `title` | string | expected |
| `updated_at` | string | expected |
| `feature` | string | expected |

### ai_passages

Stores the passages that the system cuts from a document so that the AI features can find them. Each passage keeps the page and the position it came from. The feature field shows which AI feature the record belongs to: repo_pilot, peer_benchmarking, or shared.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `boxes` | list of objects | expected |
| `cells` | list | expected |
| `checked` | boolean | expected |
| `context` | string | expected |
| `doc_id` | string | expected |
| `kind` | string | expected |
| `n` | integer | expected |
| `org_id` | string | expected |
| `page` | integer | expected |
| `row_index` | list | expected |
| `rows` | list | expected |
| `source` | string | expected |
| `text` | string | expected |
| `unverified_numbers` | list | expected |
| `feature` | string | expected |

### airports

Stores airports with their codes and locations. The system uses it to find flight distances.

| Field | Type | Present |
| --- | --- | --- |
| `airport_name` | string | always |
| `city` | string | always |
| `country` | string | always |
| `iata_code` | string | always |
| `latitude` | number | always |
| `longitude` | number | always |

### approval_history

Stores one entry for each approve, reject or edit action on an approval request.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `action` | string | always |
| `actor_email` | string | always |
| `actor_id` | string | always |
| `actor_name` | string | always |
| `actor_role` | string | always |
| `comment` | null, string | always |
| `entity_id` | string | always |
| `entity_subtype` | string | always |
| `entity_type` | string | always |
| `ip_address` | null | always |
| `level` | integer | always |
| `level_name` | null, string | always |
| `new_status` | string | always |
| `organization_id` | string | always |
| `previous_status` | string | always |
| `request_id` | string | always |
| `timestamp` | string | always |
| `user_agent` | null | always |
| `workflow_id` | string | always |

### approval_requests

Stores each item that waits for approval, for example an ESG answer, a record or a GRI omission. Shows the approval chain and the current level.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `_submission_id` | string | some |
| `approval_chain` | list | some |
| `approver_edits` | list of objects | some |
| `approver_modifications` | null, object | some |
| `approver_modifications.modified_at` | string | some |
| `approver_modifications.modified_by` | string | some |
| `approver_modifications.modified_by_email` | string | some |
| `approver_modifications.modified_by_name` | string | some |
| `approver_modifications.modified_data` | object | some |
| `approver_modified` | boolean | some |
| `auto_rejected` | boolean | some |
| `auto_rejected_because` | string | some |
| `created_at` | string | always |
| `current_approvers` | list | always |
| `current_level` | integer | always |
| `edit_history` | list | some |
| `entity_id` | string | always |
| `entity_snapshot` | object, object (changing keys) | always |
| `entity_snapshot.approver_edited` | boolean | some |
| `entity_snapshot.category` | string | some |
| `entity_snapshot.changes_summary` | list of objects | some |
| `entity_snapshot.current_record_data` | object (changing keys) | some |
| `entity_snapshot.disclosure_id` | string | some |
| `entity_snapshot.disclosure_title` | string | some |
| `entity_snapshot.evidence_files` | list, list of objects | some |
| `entity_snapshot.facility_id` | null, string | some |
| `entity_snapshot.field_definitions` | list of objects | some |
| `entity_snapshot.field_values` | object, object (changing keys) | some |
| `entity_snapshot.framework` | string | some |
| `entity_snapshot.is_proposal` | boolean | some |
| `entity_snapshot.justification` | null, string | some |
| `entity_snapshot.notes` | string | some |
| `entity_snapshot.payload` | object | some |
| `entity_snapshot.previous_approval_status` | string | some |
| `entity_snapshot.previous_value` | integer, list of objects, null | some |
| `entity_snapshot.question_key` | string | some |
| `entity_snapshot.reason` | null, string | some |
| `entity_snapshot.reporting_period` | object, string | some |
| `entity_snapshot.reporting_year` | string | some |
| `entity_snapshot.scope` | string | some |
| `entity_snapshot.source_of_information` | string | some |
| `entity_snapshot.sub_subcategory` | null | some |
| `entity_snapshot.subcategory` | string | some |
| `entity_snapshot.total_emissions` | number | some |
| `entity_snapshot.type` | string | some |
| `entity_snapshot.value` | integer, list of objects, string | some |
| `entity_subtype` | string | always |
| `entity_type` | string | always |
| `framework` | string | some |
| `organization_id` | string | always |
| `original_proposal_data` | null, object | some |
| `original_proposal_data.category` | string | some |
| `original_proposal_data.evidence_files` | list, list of objects | some |
| `original_proposal_data.facility_id` | null | some |
| `original_proposal_data.field_definitions` | list of objects | some |
| `original_proposal_data.field_values` | object, object (changing keys) | some |
| `original_proposal_data.notes` | string | some |
| `original_proposal_data.reporting_period` | object | some |
| `original_proposal_data.source_of_information` | string | some |
| `original_proposal_data.sub_subcategory` | null | some |
| `original_proposal_data.subcategory` | string | some |
| `request_type` | string | some |
| `resolution_comment` | null, string | some |
| `resolved_at` | string | some |
| `resolved_by` | string | some |
| `section` | null, string | some |
| `status` | string | always |
| `steps_completed` | list, list of objects | always |
| `submission_comment` | null, string | some |
| `submitted_at` | string | always |
| `submitted_by` | string | always |
| `submitted_by_email` | string | always |
| `submitted_by_name` | string | always |
| `superseded_by` | string | some |
| `total_levels` | integer | always |
| `updated_at` | string | always |
| `workflow_id` | string | always |
| `workflow_name` | string | always |

### approval_workflows

Stores the approval workflow rules that an organization sets.

No documents yet. The fields are not known.

### approved_emission_records

Stores emission records after an approver approves them.

No documents yet. The fields are not known.

### audit_logs

Stores the audit trail. Each entry shows who did what, to which item, and when.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `action` | string | always |
| `changes` | object | some |
| `changes.new_values` | null, object (changing keys) | some |
| `changes.old_values` | null, object (changing keys) | some |
| `created_at` | string | some |
| `description` | string | some |
| `details` | object | some |
| `details.categories` | list | some |
| `details.filename` | string | some |
| `details.saved_rows` | integer | some |
| `details.total_rows` | integer | some |
| `entity_id` | string | some |
| `entity_type` | string | some |
| `metadata` | object | some |
| `metadata.category` | string | some |
| `metadata.facility_id` | string | some |
| `metadata.scope` | string | some |
| `metadata.total_emissions` | integer, number | some |
| `module` | string | some |
| `organization_id` | string | some |
| `resource` | object | some |
| `resource.id` | string | some |
| `resource.name` | string | some |
| `status` | string | some |
| `timestamp` | string | some |
| `user` | object | some |
| `user.email` | string | some |
| `user.id` | string | some |
| `user.role` | string | some |
| `user_email` | string | some |
| `user_id` | string | some |

### auth_sessions

Stores the sign-in sessions of users.

| Field | Type | Present |
| --- | --- | --- |
| `created_at` | datetime | always |
| `ended_at` | datetime | some |
| `expires_at` | datetime | always |
| `last_activity_at` | datetime | always |
| `prev_jti` | null, string | always |
| `refresh_jti` | string | always |
| `rotated_at` | datetime, null | always |
| `sid` | string | always |
| `status` | string | always |
| `user_id` | string | always |

### base_year_emissions

Stores the base year emission values of each facility.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `base_year` | string | always |
| `base_year_type` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `created_by_email` | string | always |
| `created_by_name` | null | always |
| `data_entry_level` | string | always |
| `emissions_data` | list of objects | always |
| `facility_id` | null | always |
| `is_oldest_year` | boolean | always |
| `justification` | string | always |
| `last_synced_at` | string | always |
| `notes` | string | always |
| `organization_id` | string | always |
| `scope_group` | string | always |
| `sinks_data` | null | always |
| `status` | string | always |
| `updated_at` | string | always |
| `updated_by` | string | always |
| `updated_by_email` | string | always |
| `updated_by_name` | string | always |
| `version` | integer | always |
| `version_history` | list of objects | always |

### base_year_emissions_deletions

Stores base year records that a user deletes, with the reason.

No documents yet. The fields are not known.

### base_year_history_events

Stores each change to a base year record, with the values before and after the change.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `actor` | object | always |
| `actor.email` | string | always |
| `actor.id` | string | always |
| `actor.name` | string | always |
| `after` | object | always |
| `after.base_year` | string | always |
| `after.entries` | list of objects | always |
| `after.total_emissions` | number | always |
| `base_year_record_id` | string | always |
| `before` | null, object | always |
| `before.base_year` | string | some |
| `before.entries` | list of objects | some |
| `before.total_emissions` | number | some |
| `entry_changes` | list, list of objects | always |
| `event_type` | string | always |
| `facility_id` | null | always |
| `occurred_at` | string | always |
| `organization_id` | string | always |
| `reason` | string | always |
| `scope_group` | string | always |
| `source_emission` | null, object | always |
| `source_emission.action` | string | some |
| `source_emission.category` | string | some |
| `source_emission.id` | string | some |
| `source_emission.new_emissions` | null | some |
| `source_emission.old_emissions` | number | some |
| `source_emission.reporting_period` | string | some |
| `source_emission.scope` | null | some |
| `source_emission.subcategory` | string | some |
| `source_type` | string | always |
| `version` | integer | always |

### brsr_kpi_import_proposals

Stores the values that the system proposes for BRSR questions from KPI data. A user accepts or rejects each value.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `answer_path` | string | always |
| `created_at` | string | always |
| `mapping_id` | string | always |
| `org_id` | string | always |
| `organization_id` | string | always |
| `proposed_value` | number | always |
| `question_key` | string | always |
| `reporting_period` | string | always |
| `resolved_answer_path` | string | always |
| `source_fingerprint` | string | always |
| `status` | string | always |
| `unit` | string | always |
| `updated_at` | string | always |

### brsr_report_version_counters

Stores the last version number of the BRSR report for each organization and year.

No documents yet. The fields are not known.

### brsr_report_versions

Stores each saved version of a BRSR report.

No documents yet. The fields are not known.

### bulk_upload_errors

Stores the errors for each row of a bulk upload.

| Field | Type | Present |
| --- | --- | --- |
| `column` | string | always |
| `error_type` | string | always |
| `job_id` | string | always |
| `message` | string | always |
| `row` | integer | always |
| `severity` | string | always |
| `sheet` | string | always |
| `suggestion` | null, string | always |

### bulk_upload_jobs

Stores bulk upload jobs and their progress.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `allow_partial_success` | boolean | always |
| `categories_processed` | list | always |
| `created_emission_ids` | list | always |
| `error_count` | integer | always |
| `error_message` | string | some |
| `facility_id` | null | always |
| `filename` | string | always |
| `organization_id` | string | always |
| `skipped_sheets` | list | some |
| `status` | string | always |
| `success_count` | integer | always |
| `total_emissions_tco2e` | number | always |
| `total_rows` | integer | always |
| `uploaded_at` | datetime | always |
| `uploaded_by` | string | always |
| `validate_only` | boolean | some |
| `warning_count` | integer | always |

### bulk_upload_pending_records

Stores bulk upload rows that wait for a review before the system saves them.

No documents yet. The fields are not known.

### bulk_upload_sessions

Stores the sessions of bulk uploads of data files.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `category_summaries` | object | some |
| `category_summaries.C1` | object | some |
| `category_summaries.C10` | object | some |
| `category_summaries.C11` | object | some |
| `category_summaries.C12` | object | some |
| `category_summaries.C13` | object | some |
| `category_summaries.C14` | object | some |
| `category_summaries.C15` | object | some |
| `category_summaries.C2` | object | some |
| `category_summaries.C3` | object | some |
| `category_summaries.C4` | object | some |
| `category_summaries.C5` | object | some |
| `category_summaries.C6` | object | some |
| `category_summaries.C7` | object | some |
| `category_summaries.C8` | object | some |
| `category_summaries.C9` | object | some |
| `completed_at` | string | some |
| `created_at` | string | always |
| `filename` | string | always |
| `invalid_rows` | integer | always |
| `organization_id` | null, string | always |
| `rows` | list, list of objects | always |
| `saved_count` | integer | some |
| `saved_ids` | list | some |
| `saved_rows` | integer | some |
| `status` | string | always |
| `template_type` | string | always |
| `total_rows` | integer | always |
| `uploaded_by` | string | always |
| `uploaded_by_email` | string | always |
| `valid_rows` | integer | always |

### catalog_sync_log

Stores the result of each catalog data synchronization.

| Field | Type | Present |
| --- | --- | --- |
| `finished_at` | string | always |
| `results` | object | always |
| `results.esg_kpi_definitions` | object | always |
| `results.esg_question_configs` | object | always |
| `results.esg_record_categories` | object | always |
| `results.kpi_framework_mappings` | object | always |
| `started_at` | string | always |

### category_frequency_configs

Stores the data entry frequencies that each category and subcategory allow, for example monthly.

| Field | Type | Present |
| --- | --- | --- |
| `allowed_frequencies` | list | always |
| `category` | string | always |
| `default_frequency` | string | always |
| `subcategory` | string | always |

### cbam_audit

Stores the audit trail of the CBAM module.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `action` | string | always |
| `after` | object, object (changing keys) | always |
| `after.basis` | string | some |
| `after.body` | string | some |
| `after.buyer` | string | some |
| `after.carbon_price_paid` | integer | some |
| `after.cn_code` | string | some |
| `after.country` | string | some |
| `after.country_of_origin` | string | some |
| `after.created_at` | string | some |
| `after.created_by` | string | some |
| `after.customs_ref` | string | some |
| `after.date` | string | some |
| `after.description` | string | some |
| `after.facility_id` | string | some |
| `after.id` | string | some |
| `after.import_date` | string | some |
| `after.installation_id` | string | some |
| `after.installation_name` | string | some |
| `after.kind` | string | some |
| `after.name` | string | some |
| `after.net_mass` | integer | some |
| `after.note` | string | some |
| `after.obligation_year` | integer | some |
| `after.org_id` | string | some |
| `after.precursors` | list of objects | some |
| `after.price` | number | some |
| `after.price_eur` | integer | some |
| `after.price_growth` | number | some |
| `after.process_id` | string | some |
| `after.processes` | list of objects | some |
| `after.quantity` | integer | some |
| `after.quantity_t` | integer | some |
| `after.ref` | string | some |
| `after.reporting_year` | integer | some |
| `after.rows` | list of objects | some |
| `after.source_streams` | list of objects | some |
| `after.status` | string | some |
| `after.subject` | string | some |
| `after.supplier_id` | string | some |
| `after.to` | string | some |
| `after.updated_at` | string | some |
| `after.verification_status` | string | some |
| `after.verifier` | string | some |
| `after.volume_growth` | number | some |
| `at` | string | always |
| `before` | null, object (changing keys) | always |
| `entity` | string | always |
| `entity_id` | string | always |
| `org_id` | string | always |
| `user` | string | always |

### cbam_certificates

Stores CBAM certificates.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `date` | string | always |
| `kind` | string | always |
| `note` | string | always |
| `obligation_year` | integer | always |
| `org_id` | string | always |
| `price` | number | always |
| `quantity` | integer | always |
| `updated_at` | string | always |

### cbam_import_lines

Stores the lines of imported goods in CBAM reports.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `basis` | string | always |
| `carbon_price` | object | some |
| `carbon_price.amount_per_t` | integer | some |
| `carbon_price.currency` | string | some |
| `carbon_price.evidence` | string | some |
| `carbon_price.fx_to_eur` | number | some |
| `carbon_price.rebate_per_t` | integer | some |
| `carbon_price.scheme` | string | some |
| `carbon_price.type` | string | some |
| `cn_code` | string | always |
| `country_of_origin` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `customs_ref` | string | always |
| `description` | string | always |
| `evidence` | string | some |
| `import_date` | string | always |
| `installation_name` | string | always |
| `net_mass` | integer | always |
| `org_id` | string | always |
| `see_direct` | number | some |
| `see_indirect` | integer, number | some |
| `sefa` | number | some |
| `status` | string | always |
| `supplier_id` | string | some |
| `updated_at` | string | always |

### cbam_installations

Stores the production installations for CBAM.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `carbon_price_paid` | integer | always |
| `country` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `facility_id` | string | always |
| `name` | string | always |
| `org_id` | string | always |
| `precursors` | list of objects | always |
| `processes` | list of objects | always |
| `reporting_year` | integer | always |
| `source_streams` | list of objects | always |
| `updated_at` | string | always |
| `verification_status` | string | always |
| `verifier` | string | always |

### cbam_org_meta

Stores a flag that shows if the CBAM sample data exists for an organization.

| Field | Type | Present |
| --- | --- | --- |
| `at` | string | always |
| `org_id` | string | always |
| `seeded` | boolean | always |

### cbam_scenarios

Stores CBAM cost scenarios.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `name` | string | always |
| `org_id` | string | always |
| `price_eur` | integer | always |
| `price_growth` | number | always |
| `rows` | list of objects | always |
| `updated_at` | string | always |
| `volume_growth` | number | always |

### cbam_shipments

Stores shipments of goods that CBAM covers.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `buyer` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `date` | string | always |
| `installation_id` | string | always |
| `note` | string | always |
| `org_id` | string | always |
| `process_id` | string | always |
| `quantity_t` | integer | always |
| `ref` | string | always |
| `updated_at` | string | always |

### cbam_supplier_requests

Stores the requests that ask suppliers for CBAM emission data.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `cn_codes` | list | always |
| `country` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `due_date` | string | always |
| `history` | list of objects | some |
| `import_line_ids` | list | always |
| `last_reminded` | null, string | some |
| `message` | string | always |
| `org_id` | string | always |
| `reminders` | integer | some |
| `reporting_year` | integer | always |
| `review_note` | string | some |
| `status` | string | always |
| `submission` | null, object | always |
| `submission.carbon_price` | null | some |
| `submission.carbon_price_paid` | integer | some |
| `submission.carbon_price_warnings` | list | some |
| `submission.goods` | list of objects | some |
| `submission.installation_name` | string | some |
| `submission.precursors` | list | some |
| `submission.route` | string | some |
| `submission.see_direct` | number | some |
| `submission.see_indirect` | number | some |
| `submission.sefa` | number | some |
| `submission.submitted_at` | string | some |
| `submission.verification_report` | string | some |
| `submission.verifier` | string | some |
| `supplier_email` | string | always |
| `supplier_id` | string | always |
| `supplier_name` | string | always |
| `token` | string | always |
| `updated_at` | string | always |

### cbam_tokens

Stores access tokens. A supplier uses a token to answer a CBAM request without an account.

| Field | Type | Present |
| --- | --- | --- |
| `kind` | string | some |
| `org_id` | string | always |
| `request_id` | string | always |
| `token` | string | always |

### cbam_verifications

Stores the verification records of CBAM emission data.

| Field | Type | Present |
| --- | --- | --- |
| `accreditation_expiry` | string | always |
| `accreditation_no` | string | always |
| `first_year` | boolean | always |
| `independent_reviewer` | string | always |
| `installation_id` | string | always |
| `lead_auditor` | string | always |
| `lead_auditor_consecutive` | integer | always |
| `org_id` | string | always |
| `report_language` | string | always |
| `site_visit` | object | always |
| `site_visit.date` | string | always |
| `site_visit.type` | string | always |
| `status` | string | always |
| `updated_at` | string | always |
| `verifier_body` | string | always |

### ce_calculation_audit_logs

Stores a log of each calculation that the calculation engine runs.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `applied_factors` | object | some |
| `applied_factors.co2_gwp_fugitives` | object | some |
| `applied_factors.cv` | object | some |
| `applied_factors.ef_ch4` | object | some |
| `applied_factors.ef_co2` | object | some |
| `applied_factors.ef_n2o` | object | some |
| `applied_factors.ef_quantity_electricity_co2` | object | some |
| `applied_factors.emission_factor` | object | some |
| `applied_factors.gwp_ch4` | object | some |
| `applied_factors.gwp_ch4_non_fossil` | object | some |
| `applied_factors.gwp_co2` | object | some |
| `applied_factors.gwp_n2o` | object | some |
| `applied_factors.inflation_rate` | object | some |
| `applied_factors.ppp` | object | some |
| `audit_log` | list of objects | always |
| `context` | object | always |
| `context.activity` | string | some |
| `context.calculation_method_scope3` | string | some |
| `context.category` | string | some |
| `context.facility_id` | string | some |
| `context.fuel_id` | string | some |
| `context.fuel_name` | string | some |
| `context.scope` | string | some |
| `context.scope3_ef_default_unit` | string | some |
| `context.scope3_ef_id` | string | some |
| `created_at` | string | always |
| `emission_record_id` | null, string | always |
| `formula_id` | string | always |
| `formula_version_id` | string | always |
| `inputs` | object | always |
| `inputs.activity_value` | object | some |
| `inputs.activity_value_supplier_based` | object | some |
| `inputs.ef_quantity` | object | some |
| `inputs.emission_factor_supplier_based` | object | some |
| `inputs.km_travelled` | object | some |
| `inputs.qty` | object | some |
| `inputs.qty_energy` | object | some |
| `inputs.qty_nights` | object | some |
| `inputs.qty_passenger` | object | some |
| `inputs.qty_room` | object | some |
| `inputs.qty_travelled` | object | some |
| `inputs.spent_value` | object | some |
| `org_id` | null | always |
| `outputs` | object | always |
| `outputs.ch4` | object | some |
| `outputs.co2` | object | some |
| `outputs.co2e` | object | always |
| `outputs.n2o` | object | some |

### ce_compound_units

Stores units that combine other units, for example kg per km.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `components` | list of objects | always |
| `created_at` | string | always |
| `derived_dimension_vector` | object | always |
| `derived_dimension_vector.energy` | integer | some |
| `derived_dimension_vector.mass` | integer | some |
| `derived_dimension_vector.mass_co2e` | integer | some |
| `derived_dimension_vector.money` | integer | some |
| `derived_dimension_vector.time` | integer | some |
| `derived_dimension_vector.volume` | integer | some |
| `is_system` | boolean | always |
| `key` | string | always |
| `label` | string | always |
| `updated_at` | string | some |

### ce_decision_tree_versions

Stores each saved version of a decision tree.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `category_id` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `effective_from` | string | always |
| `effective_to` | null, string | some |
| `formula_version_map` | object | always |
| `formula_version_map.04ff02ca-204f-4755-addb-05675cbc1993` | string | some |
| `formula_version_map.06cfeca2-4af7-4958-9231-40c2431f1811` | string | some |
| `formula_version_map.095a43d7-2cd3-4f4b-87f4-c0449989a171` | string | some |
| `formula_version_map.0c143460-6b05-4ced-8106-25b9059fbbc5` | string | some |
| `formula_version_map.1967e2b8-fee4-4801-a750-87328776a239` | string | some |
| `formula_version_map.2970cc05-eac5-432f-a186-665ebe313208` | string | some |
| `formula_version_map.3a7e4e0d-a46a-42b2-b9ed-abd1750d26be` | string | some |
| `formula_version_map.3bb988d6-0434-4ed4-a958-699df95c1a41` | string | some |
| `formula_version_map.411be325-7521-49cd-825e-5a6b6a760158` | string | some |
| `formula_version_map.457ee31c-04ec-4e52-81f4-90c2c2bb605b` | string | some |
| `formula_version_map.45c2f243-081d-4d8c-a31e-b517ee14ef7c` | string | some |
| `formula_version_map.47cdb8ef-4e5c-476f-b223-32a838403960` | string | some |
| `formula_version_map.532a8ae7-3804-43bf-aaac-8f5c2bbb7e07` | string | some |
| `formula_version_map.5389f946-6b62-461e-b229-3a0d142885eb` | string | some |
| `formula_version_map.53e29c61-93fb-426b-aea8-886a89c5987a` | string | some |
| `formula_version_map.548b16c1-547a-450c-b4eb-d0e315416812` | string | some |
| `formula_version_map.5540a11c-8c55-4574-a62e-95e69f28cbfb` | string | some |
| `formula_version_map.56044c9c-eb4a-40dc-9854-8bffae172407` | string | some |
| `formula_version_map.5b885363-3fea-4ba3-becf-a50faacc5880` | string | some |
| `formula_version_map.6325fdd9-de09-4340-8ad0-eab3ad881797` | string | some |
| `formula_version_map.645d4f13-e4f2-41be-a9e8-3b348672b638` | string | some |
| `formula_version_map.64e49c6b-c3ef-4e79-8dc6-335f90775c9f` | string | some |
| `formula_version_map.67fec7ff-0985-4f6f-8e17-baced6eac7b4` | string | some |
| `formula_version_map.6a3c49f2-3cd0-4a6e-ab9a-8ec2f4e1eecb` | string | some |
| `formula_version_map.6b4c82b4-03da-44b8-8413-df127a03c3b1` | string | some |
| `formula_version_map.6f85d615-d5f9-4910-82ed-b974ada0c3ab` | string | some |
| `formula_version_map.70f3e76a-4853-4233-b1ca-0b203c36ee7f` | string | some |
| `formula_version_map.72df336f-a7db-4fce-b153-87e740931970` | string | some |
| `formula_version_map.779782fb-3d57-4a48-a704-cf125d838206` | string | some |
| `formula_version_map.79f0dca2-9559-4ec6-9ab0-0f6c0ca9097b` | string | some |
| `formula_version_map.7fe3ed8e-45df-4a73-8274-ef7870484291` | string | some |
| `formula_version_map.803c8ed4-ed4a-4b1c-8df8-c03d405af5d5` | string | some |
| `formula_version_map.83c810d5-e331-4dd4-a07a-cdcdf2f42238` | string | some |
| `formula_version_map.83e0250c-21e4-43ac-9263-2de415fe6ade` | string | some |
| `formula_version_map.86470e58-b97a-4cde-a839-11ff2bcf964a` | string | some |
| `formula_version_map.8a9150c2-ea89-4f53-9f85-2a62f64d1028` | string | some |
| `formula_version_map.8e0c70b6-fe51-41fc-9819-e9acc52356bb` | string | some |
| `formula_version_map.8fbfe6f0-1f7f-4366-8501-8b23193321e8` | string | some |
| `formula_version_map.90f95e90-4ac8-47a5-9844-e11614518d71` | string | some |
| `formula_version_map.91e4325d-d95c-44d8-bbaa-be827febb73b` | string | some |
| `formula_version_map.9286bc88-4bcb-424c-9bba-8bd8c64caa34` | string | some |
| `formula_version_map.92cd8f51-aabe-47fc-95a4-f0863acf8c94` | string | some |
| `formula_version_map.934f4d54-a1a6-440a-9510-e2f5e5341064` | string | some |
| `formula_version_map.9485220e-f3a1-4c36-8a54-8bfcc09d760e` | string | some |
| `formula_version_map.9602ccd0-6928-4b20-b429-57b04518ac7a` | string | some |
| `formula_version_map.a1bfeca8-5174-436b-bc2d-95f2ccbd0a20` | string | some |
| `formula_version_map.a540d584-83da-4c2c-86db-3b3af607c010` | string | some |
| `formula_version_map.a611742a-0cd2-44ee-9ac9-95fdc31a8b88` | string | some |
| `formula_version_map.a73e8ea7-3bdb-4f00-aad4-bc25a20c2a36` | string | some |
| `formula_version_map.b14ba4cd-0757-4ec9-9e42-19a4dad1b439` | string | some |
| `formula_version_map.b37071d2-bfb9-4c44-b140-86b86d11cd46` | string | some |
| `formula_version_map.b52e732f-c198-4322-9530-7f54afa5d082` | string | some |
| `formula_version_map.b57a6c43-d93e-4cee-abd9-94d3992d76a8` | string | some |
| `formula_version_map.c1531ff6-b7cd-4e86-9be1-f95444ac888a` | string | some |
| `formula_version_map.c15d9c8b-7ddb-4da1-b90b-c365c8686643` | string | some |
| `formula_version_map.c37889ec-b877-41f7-b719-3405e5f39dc9` | string | some |
| `formula_version_map.c571ded2-0326-4cac-86d6-14753e601f89` | string | some |
| `formula_version_map.c6e0a1b1-086d-44ec-b6e8-a773d61d8087` | string | some |
| `formula_version_map.ca7973df-2daa-4f8b-bb46-6ae5ebce31ea` | string | some |
| `formula_version_map.ccad3d3d-3043-41e0-9dda-db48d4bd053d` | string | some |
| `formula_version_map.cdb4561e-1a0b-41b9-9f6f-9e9ebc79bede` | string | some |
| `formula_version_map.d036d035-f2bd-4d4a-949c-e4e6dfedf4ca` | string | some |
| `formula_version_map.d10c79f4-8638-4826-9b1b-ca6d0b72d16b` | string | some |
| `formula_version_map.d1a76a33-2fe1-4b4a-88ff-8bd60142815f` | string | some |
| `formula_version_map.d2e62393-5666-4d4f-8550-298e8a00ec9f` | string | some |
| `formula_version_map.d3c3c96f-be26-40a5-abed-6770e0da1cb4` | string | some |
| `formula_version_map.d5c88230-db1c-4b7d-b357-6fa6c791a938` | string | some |
| `formula_version_map.d615cfab-adea-4607-922a-ca8b6ab7f2e0` | string | some |
| `formula_version_map.e247ef01-6011-4977-8c5d-28a90bfd5991` | string | some |
| `formula_version_map.e3e00ca7-6a5f-4c88-b4b4-a2993ce6dbb8` | string | some |
| `formula_version_map.e5e74c50-1047-4bc9-a99f-37afa4380e7d` | string | some |
| `formula_version_map.ec751e3e-8d41-41d4-8806-b123eb314af3` | string | some |
| `formula_version_map.ed2819e3-8c04-4727-b3d3-969c3a1b7ea4` | string | some |
| `formula_version_map.edd2df03-7b34-4b61-93f6-0fba9390da4c` | string | some |
| `formula_version_map.f636a496-a3f6-4ce6-92bb-f4d6e4794f24` | string | some |
| `formula_version_map.f768cd6e-47d6-481f-8046-e7ebb0403e05` | string | some |
| `formula_version_map.f863ca67-fc8a-42a8-96dd-3044bde9f57c` | string | some |
| `formula_version_map.f883998f-007b-472f-83f1-ee2d3510f04d` | string | some |
| `formula_version_map.f92e28a8-27d0-41c3-950e-996999b50215` | string | some |
| `formula_version_map.fa44c673-4205-4da9-ba21-c4c6e3c964a4` | string | some |
| `formula_version_map.faefb2c8-affd-4bf4-b722-ecbab3cc7e9e` | string | some |
| `formula_version_map.fdad6007-c422-4b8d-94ae-b3ed0e2e9083` | string | some |
| `is_active` | boolean | always |
| `source_tree_id` | string | some |
| `tree` | object | always |
| `tree.allowed_values` | list | some |
| `tree.field_name` | string | some |
| `tree.formula_id` | string | some |
| `tree.options` | object | some |
| `tree.required` | boolean | some |
| `updated_at` | string | some |
| `version_id` | string | always |
| `version_map_backfilled_at` | string | some |
| `version_map_backfilled_by` | string | some |
| `version_number` | integer | always |

### ce_decision_trees

Stores the decision trees that choose how the system calculates an emission.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `category_id` | string | always |
| `created_at` | string | always |
| `created_by` | string | some |
| `effective_from` | string | some |
| `effective_to` | null | some |
| `formula_version_map` | object | always |
| `formula_version_map.04ff02ca-204f-4755-addb-05675cbc1993` | string | some |
| `formula_version_map.06cfeca2-4af7-4958-9231-40c2431f1811` | string | some |
| `formula_version_map.1967e2b8-fee4-4801-a750-87328776a239` | string | some |
| `formula_version_map.3a7e4e0d-a46a-42b2-b9ed-abd1750d26be` | string | some |
| `formula_version_map.3bb988d6-0434-4ed4-a958-699df95c1a41` | string | some |
| `formula_version_map.457ee31c-04ec-4e52-81f4-90c2c2bb605b` | string | some |
| `formula_version_map.45c2f243-081d-4d8c-a31e-b517ee14ef7c` | string | some |
| `formula_version_map.532a8ae7-3804-43bf-aaac-8f5c2bbb7e07` | string | some |
| `formula_version_map.53e29c61-93fb-426b-aea8-886a89c5987a` | string | some |
| `formula_version_map.56044c9c-eb4a-40dc-9854-8bffae172407` | string | some |
| `formula_version_map.5b885363-3fea-4ba3-becf-a50faacc5880` | string | some |
| `formula_version_map.645d4f13-e4f2-41be-a9e8-3b348672b638` | string | some |
| `formula_version_map.67fec7ff-0985-4f6f-8e17-baced6eac7b4` | string | some |
| `formula_version_map.6a3c49f2-3cd0-4a6e-ab9a-8ec2f4e1eecb` | string | some |
| `formula_version_map.72df336f-a7db-4fce-b153-87e740931970` | string | some |
| `formula_version_map.779782fb-3d57-4a48-a704-cf125d838206` | string | some |
| `formula_version_map.83c810d5-e331-4dd4-a07a-cdcdf2f42238` | string | some |
| `formula_version_map.83e0250c-21e4-43ac-9263-2de415fe6ade` | string | some |
| `formula_version_map.8a9150c2-ea89-4f53-9f85-2a62f64d1028` | string | some |
| `formula_version_map.8e0c70b6-fe51-41fc-9819-e9acc52356bb` | string | some |
| `formula_version_map.8fbfe6f0-1f7f-4366-8501-8b23193321e8` | string | some |
| `formula_version_map.90f95e90-4ac8-47a5-9844-e11614518d71` | string | some |
| `formula_version_map.91e4325d-d95c-44d8-bbaa-be827febb73b` | string | some |
| `formula_version_map.9286bc88-4bcb-424c-9bba-8bd8c64caa34` | string | some |
| `formula_version_map.934f4d54-a1a6-440a-9510-e2f5e5341064` | string | some |
| `formula_version_map.a1bfeca8-5174-436b-bc2d-95f2ccbd0a20` | string | some |
| `formula_version_map.b37071d2-bfb9-4c44-b140-86b86d11cd46` | string | some |
| `formula_version_map.b52e732f-c198-4322-9530-7f54afa5d082` | string | some |
| `formula_version_map.c571ded2-0326-4cac-86d6-14753e601f89` | string | some |
| `formula_version_map.c6e0a1b1-086d-44ec-b6e8-a773d61d8087` | string | some |
| `formula_version_map.ca7973df-2daa-4f8b-bb46-6ae5ebce31ea` | string | some |
| `formula_version_map.cdb4561e-1a0b-41b9-9f6f-9e9ebc79bede` | string | some |
| `formula_version_map.d10c79f4-8638-4826-9b1b-ca6d0b72d16b` | string | some |
| `formula_version_map.d3c3c96f-be26-40a5-abed-6770e0da1cb4` | string | some |
| `formula_version_map.d5c88230-db1c-4b7d-b357-6fa6c791a938` | string | some |
| `formula_version_map.e247ef01-6011-4977-8c5d-28a90bfd5991` | string | some |
| `formula_version_map.e3e00ca7-6a5f-4c88-b4b4-a2993ce6dbb8` | string | some |
| `formula_version_map.ec751e3e-8d41-41d4-8806-b123eb314af3` | string | some |
| `formula_version_map.ed2819e3-8c04-4727-b3d3-969c3a1b7ea4` | string | some |
| `formula_version_map.f863ca67-fc8a-42a8-96dd-3044bde9f57c` | string | some |
| `formula_version_map.f883998f-007b-472f-83f1-ee2d3510f04d` | string | some |
| `formula_version_map.faefb2c8-affd-4bf4-b722-ecbab3cc7e9e` | string | some |
| `formula_version_map.fdad6007-c422-4b8d-94ae-b3ed0e2e9083` | string | some |
| `is_active` | boolean | always |
| `tree` | object | always |
| `tree.field_name` | string | some |
| `tree.formula_id` | string | some |
| `tree.options` | object | some |
| `tree.type` | string | some |
| `updated_at` | string | always |
| `updated_by` | string | some |
| `version_id` | string | some |
| `version_map_backfilled_at` | string | always |
| `version_map_backfilled_by` | string | always |
| `version_number` | integer | some |

### ce_formula_versions

Stores each saved version of a formula.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `definition_snapshot` | object | always |
| `definition_snapshot.inputs` | list of objects | always |
| `definition_snapshot.outputs` | list of objects | always |
| `definition_snapshot.properties` | list, list of objects | always |
| `definition_snapshot.steps` | list of objects | always |
| `effective_from` | string | always |
| `effective_to` | null, string | always |
| `formula_id` | string | always |
| `is_active` | boolean | always |
| `version_number` | integer | always |

### ce_formulas

Stores the formulas of the calculation engine.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `activity_formula_group_id` | string | some |
| `category_id` | null, string | always |
| `category_ids` | list | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `deactivated_by` | string | some |
| `definition` | object | always |
| `definition.inputs` | list of objects | always |
| `definition.outputs` | list of objects | always |
| `definition.properties` | list, list of objects | always |
| `definition.steps` | list of objects | always |
| `description` | string | always |
| `is_active` | boolean | always |
| `name` | string | always |
| `scope_ids` | list | always |
| `source_formula_id` | string | some |
| `updated_at` | string | always |
| `version_id` | string | always |
| `version_number` | integer | always |

### ce_input_field_mappings

Stores the links between form input fields and calculation variables.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `activity_formula_group_id` | string | some |
| `allowed_units` | list | some |
| `applies_to_categories` | list | always |
| `applies_to_methods` | list | some |
| `applies_to_scopes` | list | always |
| `compound_with_variable` | null, string | some |
| `created_at` | string | always |
| `created_by` | string | some |
| `default_unit` | string | some |
| `default_value` | integer | some |
| `display_order` | integer | always |
| `field_key` | string | always |
| `field_label` | string | always |
| `field_type` | string | always |
| `help_text` | string | some |
| `is_active` | boolean | always |
| `is_override` | boolean | always |
| `is_required` | boolean | always |
| `maps_to_context` | null, string | always |
| `maps_to_context_value_when_empty` | string | some |
| `maps_to_context_value_when_filled` | string | some |
| `maps_to_variable` | string | always |
| `options` | list, list of objects | always |
| `placeholder` | string | some |
| `source_mapping_id` | null, string | some |
| `unit_source` | string | always |
| `updated_at` | string | some |
| `validation_rules` | object | always |
| `validation_rules.max` | integer | some |
| `validation_rules.min` | integer | some |

### ce_properties

Stores the properties that a formula can use, for example an emission factor, with their units.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `is_system` | boolean | always |
| `key` | string | always |
| `label` | string | always |
| `override_allowed` | boolean | always |
| `unit` | string | always |
| `updated_at` | string | some |
| `variable_id` | string | always |

### ce_property_source_mappings

Stores the source of the value of each property.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `conditions` | list, list of objects | some |
| `created_at` | string | always |
| `default_unit` | null, string | always |
| `default_value` | null | always |
| `description` | string | always |
| `fallback_behavior` | string | some |
| `filter_field` | string | always |
| `filter_value` | string | always |
| `is_active` | boolean | always |
| `lookup_context_key` | string | always |
| `lookup_table_field` | string | always |
| `property_key` | string | always |
| `sort_by` | null | some |
| `sort_order` | string | some |
| `source_field` | string | always |
| `source_table` | string | always |
| `source_unit_field` | string | always |
| `updated_at` | string | some |

### ce_unit_conversions

Stores the rules that change one unit to another unit.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `conversion_type` | string | some |
| `created_at` | string | always |
| `defined_by` | string | always |
| `description` | string | always |
| `dimension` | string | always |
| `factor` | null, number | always |
| `formula` | string | some |
| `from_unit` | string | always |
| `is_active` | boolean | always |
| `property_key` | null, string | some |
| `to_unit` | string | always |
| `updated_at` | string | some |
| `updated_by` | string | some |

### ce_variables

Stores the variables that formulas use, with their type and unit.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `default_unit` | string | always |
| `description` | null, string | always |
| `dimension` | string | always |
| `is_overridable` | boolean, null | some |
| `is_system_defined` | boolean | always |
| `key` | string | always |
| `label` | string | always |
| `type` | string | always |
| `updated_at` | string | some |

### competitor_benchmarks

Stores benchmark data of competitor companies.

No documents yet. The fields are not known.

### configured_metric_records

Stores records for the metrics that an organization configures.

No documents yet. The fields are not known.

### cron_runs

Stores each run of a scheduled job.

No documents yet. The fields are not known.

### currency_conversion

Stores exchange rates and inflation factors between currencies, by year.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `applicability_type` | string | some |
| `conversion_method` | string | some |
| `created_at` | string | always |
| `created_by` | string | always |
| `created_by_email` | string | always |
| `effective_from` | string | some |
| `exchange_rate` | null, number | always |
| `financial_year_end` | integer, null | some |
| `financial_year_start` | integer, null | some |
| `inflation_factor` | null, number | always |
| `is_active` | boolean | always |
| `month_applicable` | integer, null | some |
| `notes` | string | always |
| `period_key` | string | some |
| `purchase_parity` | null, number | always |
| `source` | string | always |
| `source_currency` | string | always |
| `target_currency` | string | always |
| `updated_at` | null, string | always |
| `updated_by` | string | some |
| `updated_by_email` | string | some |
| `year_applicable` | integer | always |

### emission_categories

Stores the emission categories, for example fuel combustion.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `code` | string | always |
| `created_at` | string | always |
| `description` | null, string | always |
| `display_order` | integer | always |
| `is_active` | boolean | always |
| `is_system` | boolean | always |
| `name` | string | always |
| `scope_id` | string | always |

### emission_configurations

Stores the settings that link an emission category to a formula and a scope.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `categories` | list | always |
| `category` | null | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `description` | string | always |
| `formula_id` | string | always |
| `is_active` | boolean | always |
| `name` | string | always |
| `priority` | integer | always |
| `scope` | string | always |
| `updated_at` | string | some |
| `updated_by` | string | some |

### emission_factors

Stores the emission factor values that calculations use.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `category` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `factor` | number | always |
| `is_custom` | boolean | always |
| `justification` | null, string | some |
| `name` | string | always |
| `organization_id` | string | some |
| `references` | null, string | always |
| `region` | string | always |
| `scope` | string | always |
| `source` | string | always |
| `sub_category` | string | always |
| `unit` | string | always |
| `updated_at` | string | some |
| `updated_by` | string | some |

### emission_history

Stores each change to an emission record.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `changed_at` | string | always |
| `changed_by` | string | always |
| `changed_by_email` | string | some |
| `changed_by_name` | string | some |
| `changes` | object | always |
| `changes.action` | string | always |
| `changes.new_values` | object (changing keys) | always |
| `changes.old_values` | null, object (changing keys) | always |
| `emission_id` | string | always |
| `facility_id` | string | some |
| `organization_id` | string | always |

### emission_records

Stores the emission data that users enter or that the system calculates.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `activity` | string | some |
| `activity_type` | string | some |
| `approval_status` | string | some |
| `asset_name` | null | some |
| `biogenic_scope_selection` | null | some |
| `bulk_upload_id` | string | some |
| `c7_data_model_version` | integer, null | some |
| `calc_engine_used` | boolean | some |
| `calculated_ch4` | null, number | some |
| `calculated_co2` | number | some |
| `calculated_co2e` | number | some |
| `calculated_n2o` | null, number | some |
| `calculation_method_scope3` | null, string | some |
| `calculation_methodology` | null, string | some |
| `calorific_value` | null, number | some |
| `calorific_value_justification` | null, string | some |
| `category` | string | always |
| `category_code` | string | some |
| `category_id` | null | some |
| `ch4_emissions` | integer, number | some |
| `ch4_unit` | null, string | some |
| `co2_emissions` | integer, number | some |
| `co2_unit` | string | some |
| `co2e_emissions` | integer, number | some |
| `co2e_unit` | string | some |
| `conversion_factor` | number | some |
| `created_at` | string | always |
| `created_by` | string | always |
| `created_by_email` | string | some |
| `created_by_name` | string | some |
| `custom_fuel_name` | null | some |
| `customer_code` | null | some |
| `customer_name` | null | some |
| `customer_org_id` | string | some |
| `data_verified` | boolean | some |
| `data_verified_at` | string | some |
| `data_verified_by` | string | some |
| `decision_tree_version_id` | null, string | some |
| `density` | null, number | some |
| `density_justification` | null, string | some |
| `dynamic_field_values` | object | some |
| `dynamic_field_values.activity_value` | object | some |
| `dynamic_field_values.activity_value_supplier_based` | object | some |
| `dynamic_field_values.biogenic_scope_selection` | object | some |
| `dynamic_field_values.calculation_method_scope3` | object | some |
| `dynamic_field_values.calculation_methodology` | object | some |
| `dynamic_field_values.co2_gwp_fugitives` | object | some |
| `dynamic_field_values.cv` | object | some |
| `dynamic_field_values.density` | object | some |
| `dynamic_field_values.ef_quantity_electricity_co2` | object | some |
| `dynamic_field_values.emission_factor_supplier_based` | object | some |
| `dynamic_field_values.qty` | object | some |
| `dynamic_field_values.qty_energy` | object | some |
| `dynamic_field_values.scope3_activity` | object | some |
| `dynamic_field_values.scope3_activity_type` | object | some |
| `dynamic_field_values.scope3_ef_id` | object | some |
| `dynamic_field_values.scope3_subcategory` | object | some |
| `ef_unit` | null | some |
| `emission_factor` | null, number | some |
| `emission_factor_ch4` | null, number | some |
| `emission_factor_n2o` | null, number | some |
| `emission_factor_unit` | null, string | some |
| `emission_factor_used` | number | some |
| `employee_id` | null, string | some |
| `employee_name` | null, string | some |
| `employees` | list of objects, null | some |
| `evidence_files` | list, list of objects | some |
| `evidence_reference` | string | some |
| `evidence_url` | null, string | some |
| `facility_id` | string | always |
| `facility_name` | string | some |
| `formula_id` | string | some |
| `formula_name` | string | some |
| `formula_snapshot` | object | some |
| `formula_snapshot.definition` | object | some |
| `formula_snapshot.formula_id` | string | some |
| `formula_snapshot.formula_version_id` | string | some |
| `formula_snapshot.name` | string | some |
| `formula_snapshot.version_number` | integer | some |
| `formula_version_id` | string | some |
| `frequency_type` | string | some |
| `from_location` | null | some |
| `fuel_database_id` | null, string | some |
| `fuel_type` | string | some |
| `is_current_revision` | boolean | some |
| `is_custom_factor` | boolean | some |
| `is_custom_fuel` | boolean | some |
| `justification` | null, string | some |
| `log_acted_max` | integer | some |
| `log_creator_level` | integer | some |
| `log_request_id` | null | some |
| `method` | string | some |
| `monthly_total` | object | some |
| `monthly_total.co2e` | number | some |
| `monthly_total.employee_count` | integer | some |
| `monthly_totals` | null | some |
| `n2o_emissions` | integer, number | some |
| `n2o_unit` | null, string | some |
| `nights_stayed` | null | some |
| `notes` | null, string | some |
| `ocr_file_index` | null | some |
| `ocr_line_item_id` | null | some |
| `ocr_upload_id` | null | some |
| `organization_id` | null, string | always |
| `outputs` | object | some |
| `outputs.ch4` | object | some |
| `outputs.co2` | object | some |
| `outputs.co2e` | object | some |
| `outputs.n2o` | object | some |
| `outputs.total` | object | some |
| `override_calorific_value` | boolean | some |
| `override_density` | boolean | some |
| `parent_visible` | boolean | some |
| `process_descriptions` | list, list of objects | some |
| `process_names` | list | some |
| `process_type` | null | some |
| `quantity` | number | some |
| `quantity_unit` | string | some |
| `record_source` | null, string | some |
| `reopened_at` | string | some |
| `reopened_by` | string | some |
| `reporting_month` | string | some |
| `reporting_period` | string | some |
| `reporting_year` | integer | some |
| `responsible_person` | null, string | some |
| `responsible_person_contact` | null, string | some |
| `responsible_person_designation` | null, string | some |
| `resubmission_of` | string | some |
| `revised_from_record_id` | string | some |
| `revision_lineage_id` | string | some |
| `revision_number` | integer | some |
| `rooms_taken` | null | some |
| `scope` | string | always |
| `scope3_activity` | null, string | some |
| `scope3_activity_type` | null, string | some |
| `scope3_ef_id` | null, string | some |
| `scope3_subcategory` | null | some |
| `scope_id` | string | some |
| `source` | string | some |
| `source_of_information` | string | some |
| `spend_currency_conversion_method` | null | some |
| `status` | string | some |
| `sub_category` | string | some |
| `submission_batch_id` | null, string | some |
| `submission_id` | string | some |
| `submitted_by` | string | some |
| `submitted_to_parent_org` | string | some |
| `supplier_code` | null, string | some |
| `supplier_instructions` | null | some |
| `supplier_name` | null, string | some |
| `supplier_relationship_id` | string | some |
| `to_location` | null | some |
| `total_emissions` | integer, number | some |
| `type_of_product` | null | some |
| `unit` | string | some |
| `unit_conversion_applied` | boolean | some |
| `unlock_reason` | string | some |
| `updated_at` | null, string | some |
| `updated_by` | null, string | some |
| `updated_by_email` | null, string | some |
| `updated_by_name` | null, string | some |
| `upload_id` | string | some |
| `upload_source` | null | some |
| `version` | integer | some |
| `yearly_total` | null | some |

### environment_record_versions

Stores each version of an environment record.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `approved_at` | null, string | some |
| `approved_by` | null, string | some |
| `approved_by_email` | null, string | some |
| `approved_by_name` | null, string | some |
| `approver_edited` | boolean | some |
| `approver_field_diffs` | list | some |
| `change_reason` | null, string | always |
| `change_type` | string | some |
| `changed_by_email` | string | some |
| `changed_by_name` | string | some |
| `changed_fields` | list | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `field_diffs` | list, list of objects | some |
| `organization_id` | string | always |
| `proposal_id` | string | some |
| `record_id` | string | always |
| `record_was_changed` | boolean | some |
| `rejected_at` | null, string | some |
| `rejected_by` | null, string | some |
| `rejected_by_email` | null, string | some |
| `rejected_by_name` | null, string | some |
| `rejection_reason` | null, string | some |
| `requested_at` | string | some |
| `requested_by` | string | some |
| `requested_by_email` | string | some |
| `requested_by_name` | string | some |
| `section` | string | always |
| `snapshot` | object (changing keys) | always |
| `submitted_field_diffs` | list, list of objects | some |
| `version` | integer | always |

### environment_records

Stores the environment data records, for example energy, water and waste.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `approval_status` | string | some |
| `category` | string | always |
| `category_id` | string | always |
| `created_at` | string | always |
| `created_by` | null, string | always |
| `deletion_rejected_at` | string | some |
| `deletion_rejected_by` | string | some |
| `deletion_rejection_reason` | string | some |
| `evidence_files` | list, list of objects | some |
| `facility_id` | null, string | always |
| `facility_name` | string | some |
| `field_values` | object, object (changing keys) | always |
| `field_values.change_in_water_storage` | integer | some |
| `field_values.discharge_non_compliance_incidents` | integer | some |
| `field_values.discharge_non_compliance_incidents_unit` | string | some |
| `field_values.freshwater_withdrawal` | integer | some |
| `field_values.freshwater_withdrawal_unit` | string | some |
| `field_values.fuel_types` | list of objects | some |
| `field_values.grid_electricity` | integer, number | some |
| `field_values.grid_electricity_unit` | string | some |
| `field_values.hazardous_waste_disposed` | integer | some |
| `field_values.hazardous_waste_disposed_unit` | string | some |
| `field_values.hazardous_waste_generated` | integer | some |
| `field_values.hazardous_waste_generated_unit` | string | some |
| `field_values.hazardous_waste_recovered` | integer | some |
| `field_values.hazardous_waste_recovered_unit` | string | some |
| `field_values.non_hazardous_waste_disposed` | integer | some |
| `field_values.non_hazardous_waste_disposed_unit` | string | some |
| `field_values.non_hazardous_waste_generated` | integer | some |
| `field_values.non_hazardous_waste_generated_unit` | string | some |
| `field_values.non_hazardous_waste_recovered` | integer | some |
| `field_values.non_hazardous_waste_recovered_unit` | string | some |
| `field_values.non_renewable_heating` | integer | some |
| `field_values.non_renewable_heating_unit` | string | some |
| `field_values.other_water_withdrawal` | integer | some |
| `field_values.other_water_withdrawal_unit` | string | some |
| `field_values.quantity` | integer, number | some |
| `field_values.quantity_consumed_in_water_stress_area` | integer | some |
| `field_values.quantity_consumed_in_water_stress_area_unit` | string | some |
| `field_values.quantity_discharged_with_treatment_done` | integer | some |
| `field_values.quantity_discharged_with_treatment_done_unit` | string | some |
| `field_values.quantity_unit` | string | some |
| `field_values.renewable_electricity` | integer, number | some |
| `field_values.renewable_electricity_unit` | string | some |
| `field_values.renewable_heating` | integer | some |
| `field_values.renewable_heating_unit` | string | some |
| `field_values.source_record_ids` | list | some |
| `field_values.source_records_count` | integer | some |
| `field_values.test_value` | integer | some |
| `field_values.total_quantity_of_water_recycled` | integer | some |
| `field_values.water_discharged_with_no_treatment_done` | integer | some |
| `field_values.water_discharged_with_no_treatment_done_unit` | string | some |
| `field_values.water_withdrawal_in_water_stress_area` | integer | some |
| `field_values.water_withdrawal_in_water_stress_area_unit` | string | some |
| `frameworks` | list | some |
| `is_current` | boolean | always |
| `is_locked` | boolean | some |
| `last_approved_at` | string | some |
| `last_approved_by` | string | some |
| `log_acted_max` | integer | some |
| `log_creator_level` | integer | some |
| `log_request_id` | string | some |
| `notes` | null, string | always |
| `org_id` | string | always |
| `pending_deletion` | boolean | some |
| `provenance` | object | some |
| `provenance.source_module` | string | some |
| `provenance.source_record_ids` | list | some |
| `provenance.sync_key` | string | some |
| `provenance.sync_strategy` | string | some |
| `provenance.synced_at` | string | some |
| `record_level` | string | always |
| `rejection_reason` | null, string | some |
| `reporting_period` | object | always |
| `reporting_period.calendar_year` | null | some |
| `reporting_period.date` | null | some |
| `reporting_period.financial_year` | null | some |
| `reporting_period.month` | integer, string | always |
| `reporting_period.quarter` | null | some |
| `reporting_period.reporting_type` | string | always |
| `reporting_period.time` | null | some |
| `reporting_period.year` | integer | always |
| `reporting_period.year_type` | null | some |
| `section` | string | always |
| `source_module` | string | some |
| `source_of_information` | null, string | always |
| `source_type` | string | some |
| `status` | string | some |
| `sub_subcategory` | null, string | always |
| `subcategory` | string | always |
| `updated_at` | null, string | always |
| `updated_by` | null, string | always |
| `version` | integer | always |

### esg_assignment_assignees

Stores which users do each assignment.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `assigned_at` | datetime | always |
| `assigned_by_user_id` | string | always |
| `assignment_id` | string | always |
| `organization_id` | string | always |
| `removed_at` | null | always |
| `role` | string | always |
| `user_id` | string | always |

### esg_assignment_history

Stores each change to an assignment.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `action` | string | always |
| `assignment_id` | null, string | always |
| `changed_by_user_id` | string | always |
| `created_at` | datetime | always |
| `new_value` | null, object, object (changing keys) | always |
| `new_value.category` | string | some |
| `new_value.errors` | integer | some |
| `new_value.role` | string | some |
| `new_value.subcategories_created` | integer | some |
| `new_value.subcategories_updated` | integer | some |
| `new_value.subcategory` | string | some |
| `new_value.user_ids` | list | some |
| `previous_value` | null, object | always |
| `previous_value.approval_chain` | list | some |
| `previous_value.approver_id` | string | some |
| `previous_value.assignees` | list | some |
| `previous_value.category` | string | some |
| `previous_value.deleted_count` | integer | some |
| `previous_value.due_config` | null, object | some |
| `previous_value.end_date` | null, string | some |
| `previous_value.facility_snapshot` | object | some |
| `previous_value.filling_frequency` | null, string | some |
| `previous_value.requires_approval` | boolean | some |
| `previous_value.start_date` | null, string | some |
| `previous_value.subcategory` | string | some |
| `previous_value.task_assignees_deactivated` | integer | some |
| `previous_value.user_ids` | list | some |
| `previous_value.version` | integer | some |

### esg_assignments

Stores the assignments of data entry work, with assignees, approvers and periods.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `approval_chain` | list | always |
| `approval_status` | string | some |
| `approved_by_user_id` | string | some |
| `approver_id` | null, string | always |
| `assignment_level` | string | always |
| `assignment_source` | string | always |
| `category` | string | always |
| `completed_at` | datetime, string | some |
| `completed_by_user_id` | string | some |
| `created_at` | datetime | always |
| `created_by_user_id` | string | always |
| `due_at` | datetime, null | some |
| `due_config` | null, object | always |
| `due_config.day_of_month` | integer | some |
| `due_config.month_offset` | integer | some |
| `due_config.time` | string | some |
| `due_config.timezone` | string | some |
| `due_config.type` | string | some |
| `due_date` | null, string | always |
| `end_date` | null, string | always |
| `entity_id` | string | always |
| `entity_type` | string | always |
| `expanded_from_category` | null, string | always |
| `facility_id` | null, string | always |
| `facility_snapshot` | null, object | always |
| `facility_snapshot.captured_at` | datetime | some |
| `facility_snapshot.facility_count` | integer | some |
| `facility_snapshot.facility_ids` | list | some |
| `filling_frequency` | null, string | always |
| `framework_id` | null, string | always |
| `group_assignment_id` | null, string | always |
| `interpretation_snapshot` | object | always |
| `interpretation_snapshot.assignment_level` | string | always |
| `interpretation_snapshot.captured_at` | string | always |
| `interpretation_snapshot.facility_snapshot` | null, object | always |
| `interpretation_snapshot.requires_approval` | boolean | always |
| `interpretation_snapshot.version` | integer | always |
| `last_reminder_sent_at` | datetime | some |
| `organization_id` | string | always |
| `reminder_config` | null | always |
| `reminder_enabled` | boolean | always |
| `reminder_frequency` | null | always |
| `reporting_period` | string | always |
| `requires_approval` | boolean | always |
| `start_date` | null, string | always |
| `status` | string | always |
| `sub_subcategory` | null, string | always |
| `subcategory` | string | always |
| `timezone` | string | always |
| `updated_at` | datetime, string | always |
| `version` | integer | always |

### esg_frameworks

Stores the reporting frameworks, for example GRI and BRSR.

| Field | Type | Present |
| --- | --- | --- |
| `created_at` | datetime | always |
| `description` | string | always |
| `framework_id` | string | always |
| `framework_name` | string | always |
| `is_active` | boolean | always |
| `updated_at` | datetime | always |

### esg_kpi_definitions

Stores the definitions of KPIs and how the system calculates them.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `aggregation_type` | string | always |
| `baseline_mapping_key` | string | some |
| `brsr_reference` | null, string | some |
| `category_name` | string | always |
| `created_at` | string | always |
| `created_by` | null, string | always |
| `created_by_name` | string | always |
| `description` | null, string | always |
| `dimensions` | list | always |
| `display_config` | null, object | always |
| `display_config.category_order` | integer | some |
| `display_config.color` | null | some |
| `display_config.decimal_places` | integer | some |
| `display_config.display_name` | null | some |
| `display_config.display_order` | integer | some |
| `display_config.icon` | null | some |
| `display_config.short_name` | null | some |
| `filters` | list, list of objects | always |
| `formula_config` | null | always |
| `framework_references` | list, list of objects | some |
| `gri_disclosure` | null, string | some |
| `metadata` | null, object | always |
| `metadata.reporting_mapping_role` | string | some |
| `metric_code` | string | always |
| `metric_name` | string | always |
| `output_type` | string | always |
| `section` | string | always |
| `short_name` | string | always |
| `source_config` | null, object | always |
| `source_config.records` | object | some |
| `source_type` | string | always |
| `status` | string | always |
| `sub_subcategory` | null, string | always |
| `subcategory` | string | always |
| `supported_scopes` | list | always |
| `tags` | list | always |
| `target_label` | string | some |
| `target_order` | integer | some |
| `tree_group` | string | some |
| `tree_level` | integer | some |
| `tree_order` | integer | some |
| `tree_parent_key` | null, string | some |
| `unit_config` | object | always |
| `unit_config.allow_unit_conversion` | boolean | always |
| `unit_config.default_unit` | string | always |
| `unit_config.supported_units` | list | always |
| `unit_config.unit_type` | string | some |
| `updated_at` | string | always |
| `updated_by` | null, string | always |
| `updated_by_name` | null, string | always |
| `validation_rules` | list | always |
| `value_field` | string | always |
| `version` | integer | always |
| `visibility` | object | always |
| `visibility.analytics_enabled` | boolean | always |
| `visibility.dashboard_enabled` | boolean | always |
| `visibility.reports_enabled` | boolean | always |
| `visibility.target_enabled` | boolean | always |
| `visibility.tracking_enabled` | boolean | always |

### esg_org_configs

Stores the ESG settings of each organization, for example the enabled frameworks and the approval workflow.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `approval_workflow_enabled` | boolean | always |
| `created_at` | string | always |
| `enabled_frameworks` | list | always |
| `enabled_modules` | list | always |
| `enabled_scopes` | list | always |
| `org_id` | string | always |
| `updated_at` | null | always |

### esg_question_configs

Stores the questions of the frameworks, with their sub-questions and settings.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | some |
| `answer_paths` | list | some |
| `answer_paths_updated_at` | string | some |
| `brsr_principle` | string | some |
| `categories` | list of objects | some |
| `category` | string | some |
| `conditional_config` | object | some |
| `conditional_config.fields` | list of objects | some |
| `conditional_config.show_when` | string | some |
| `conditional_field_label` | string | some |
| `conditional_fields` | list, list of objects | some |
| `config` | object | some |
| `config.no_reasons` | list of objects | some |
| `config.principle_names` | object | some |
| `config.principles` | list | some |
| `config.yes_followup` | list of objects | some |
| `created_at` | datetime, string | always |
| `description` | string | some |
| `disclosure_id` | string | some |
| `disclosure_name` | string | some |
| `disclosure_number` | string | some |
| `field_config` | object | some |
| `field_config.fields` | list of objects | some |
| `fields_config` | list of objects | some |
| `framework` | string | some |
| `frameworks` | list | some |
| `group` | string | some |
| `hidden` | boolean | some |
| `input_type` | string | some |
| `is_required` | boolean | some |
| `legacy_alias_for` | string | some |
| `material_topic` | string | some |
| `material_topic_id` | string | some |
| `nested_config` | object | some |
| `nested_config.show_when` | string | some |
| `nested_config.sub_questions` | list of objects | some |
| `options` | list | some |
| `order` | integer | some |
| `percentage_config` | object | some |
| `percentage_config.description_field` | object | some |
| `percentage_config.max` | integer | some |
| `percentage_config.min` | integer | some |
| `percentage_config.suffix` | string | some |
| `placeholder` | string | some |
| `principle` | string | some |
| `question` | string | some |
| `question_key` | string | always |
| `question_order` | integer | some |
| `required` | boolean | some |
| `response_mode` | string | always |
| `section` | string | always |
| `static_note` | string | some |
| `sub_questions` | list of objects | some |
| `table_columns` | list of objects | some |
| `table_config` | object | some |
| `table_config.allow_add_row` | boolean | some |
| `table_config.allow_remove_row` | boolean | some |
| `table_config.column_groups` | list of objects | some |
| `table_config.column_labels` | object | some |
| `table_config.columns` | list, list of objects | some |
| `table_config.conditional_field` | string | some |
| `table_config.fixed_rows` | list of objects | some |
| `table_config.groups` | list of objects | some |
| `table_config.historical_autofill_config` | object | some |
| `table_config.min_rows` | integer | some |
| `table_config.row_categories` | list of objects | some |
| `table_config.show_table_when` | string | some |
| `table_config.support_weblinks` | boolean | some |
| `table_config.validation` | object | some |
| `tables_config` | list of objects | some |
| `text_config` | object | some |
| `text_config.max_words` | integer | some |
| `text_config.min_length` | integer | some |
| `text_config.placeholder` | string | some |
| `text_config.weblink_label` | string | some |
| `text_config.weblink_optional` | boolean | some |
| `type` | string | some |
| `updated_at` | datetime, string | always |
| `validation_rules` | object | some |
| `validation_rules.max_length` | integer | some |
| `visibility_conditions` | object | some |
| `visibility_conditions.material_topic_required` | string | some |

### esg_questionnaire_responses

Stores older answers of questionnaires, grouped by section.

| Field | Type | Present |
| --- | --- | --- |
| `framework` | string | always |
| `org_id` | string | always |
| `reporting_year` | string | always |
| `responses` | object | always |
| `responses.env_recycled_input_material` | list of objects | always |
| `responses.env_waste_management_practices` | list of objects | always |
| `section` | string | always |
| `updated_at` | datetime | always |

### esg_record_assignment_history

Stores each change to an assignment of a record category.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `action` | string | always |
| `assignment_id` | null, string | always |
| `changed_by_user_id` | string | always |
| `created_at` | datetime | always |
| `new_value` | object | always |
| `new_value.assigned_to` | string | some |
| `new_value.category` | string | some |
| `new_value.role` | null | some |
| `new_value.subcategory` | string | some |
| `previous_value` | null, object | always |
| `previous_value.deleted_count` | integer | some |

### esg_record_categories

Stores the categories and subcategories of ESG records.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `allowed_reporting_types` | list | always |
| `category` | string | always |
| `created_at` | string | always |
| `created_by` | null, string | some |
| `fields` | list of objects | always |
| `frameworks` | list | always |
| `is_active` | boolean | always |
| `order` | integer | always |
| `section` | string | always |
| `sub_subcategory` | string | always |
| `subcategory` | string | always |
| `updated_at` | string | always |
| `updated_by` | null, string | always |

### esg_record_drafts

Stores drafts of ESG records that a user does not submit yet.

No documents yet. The fields are not known.

### esg_reporting_tasks

Stores the tasks that the system creates for each reporting period of an assignment.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `approved_at` | null | always |
| `approved_by_user_id` | null | always |
| `assignment_id` | string | always |
| `assignment_version_at_completion` | integer | some |
| `assignment_version_at_creation` | integer | always |
| `category` | string | always |
| `completed_at` | null | always |
| `completed_by_user_id` | null | always |
| `completed_with_approval_workflow` | boolean | some |
| `completed_with_approver_id` | string | some |
| `completed_with_facility_snapshot` | object | some |
| `completed_with_facility_snapshot.captured_at` | datetime | some |
| `completed_with_facility_snapshot.facility_count` | integer | some |
| `completed_with_facility_snapshot.facility_ids` | list | some |
| `created_at` | datetime | always |
| `created_with_approval_workflow` | boolean | always |
| `created_with_approver_id` | string | always |
| `created_with_facility_snapshot` | null, object | always |
| `created_with_facility_snapshot.captured_at` | datetime | some |
| `created_with_facility_snapshot.facility_count` | integer | some |
| `created_with_facility_snapshot.facility_ids` | list | some |
| `due_at` | datetime | always |
| `facility_id` | null, string | always |
| `is_backfill` | boolean | always |
| `organization_id` | string | always |
| `period_end` | datetime | always |
| `period_key` | string | always |
| `period_label` | string | always |
| `period_start` | datetime | always |
| `status` | string | always |
| `status_synced_at` | datetime | always |
| `sub_subcategory` | null | always |
| `subcategory` | string | always |
| `submitted_at` | datetime, null | always |
| `submitted_by_user_id` | null, string | always |
| `task_type` | string | always |
| `timezone` | string | always |
| `updated_at` | datetime, string | always |

### esg_response_drafts

Stores drafts of GRI and BRSR answers that a user saves before the final save. Each document holds the draft answers of one user for one disclosure.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `organization_id` | string | expected |
| `framework_id` | string | expected |
| `disclosure_id` | string | expected |
| `reporting_period` | string | expected |
| `user_id` | string | expected |
| `user_name` | string | expected |
| `user_email` | string | expected |
| `assignment_id` | string | expected |
| `draft_data` | object (question key to answer) | expected |
| `draft_status` | string (editing, draft or submitted) | expected |
| `is_latest` | boolean | expected |
| `created_at` | datetime | expected |
| `updated_at` | datetime | expected |

### esg_response_submissions

Stores each answer that a user sends for approval.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `approval_request_id` | string | always |
| `approved_at` | null, string | always |
| `approved_by_user_id` | null, string | always |
| `approved_by_user_name` | null, string | always |
| `created_at` | datetime | always |
| `entity_type` | string | always |
| `final_value` | integer, list of objects, string | some |
| `framework` | string | always |
| `organization_id` | string | always |
| `previous_value` | integer, list of objects, null | always |
| `question_key` | string | always |
| `rejection_reason` | null, string | always |
| `reporting_period` | string | always |
| `section` | null, string | always |
| `status` | string | always |
| `submitted_at` | datetime | always |
| `submitted_by_user_email` | string | always |
| `submitted_by_user_id` | string | always |
| `submitted_by_user_name` | string | always |
| `submitted_value` | integer, list of objects, string | always |
| `updated_at` | datetime, string | always |
| `value` | integer, list of objects, string | always |

### esg_responses_versions

Stores each version of an answer to a question.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `actor_id` | string | always |
| `actor_name` | string | always |
| `approver_edited` | boolean | always |
| `change_type` | string | always |
| `created_at` | string | always |
| `final_value` | integer, list of objects, string | always |
| `framework` | string | always |
| `organization_id` | string | always |
| `record_id` | string | always |
| `rejection_reason` | null | always |
| `reporting_year` | string | always |
| `snapshot` | object (changing keys) | always |
| `submitted_value` | integer, list of objects, string | always |

### esg_target_versions

Stores each version of an ESG target.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `changed_fields` | list | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `created_by_name` | string | always |
| `snapshot` | object (changing keys) | always |
| `target_id` | string | always |
| `version` | integer | always |

### esg_targets

Stores the ESG targets of an organization.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `baseline` | null, object | always |
| `baseline.period` | string | some |
| `baseline.value` | number | some |
| `category` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `created_by_name` | string | always |
| `description` | string | always |
| `end_period` | null, string | always |
| `facility_ids` | null | always |
| `goal_type` | string | always |
| `kpi_id` | string | always |
| `kpi_name` | string | always |
| `maximum_value` | null | always |
| `metadata` | null | always |
| `minimum_value` | null | always |
| `organization_id` | string | always |
| `percentage_amount` | null | some |
| `percentage_direction` | null | some |
| `reporting_period` | string | always |
| `reporting_type` | string | always |
| `scope_type` | string | always |
| `section` | string | always |
| `start_period` | null, string | always |
| `status` | string | always |
| `subcategory` | string | always |
| `target_name` | string | always |
| `target_type` | string | always |
| `target_value` | number | always |
| `thresholds` | null | some |
| `tracking_mode` | string | always |
| `tracking_values` | null | always |
| `trajectory` | string | always |
| `unit` | string | always |
| `updated_at` | null, string | always |
| `updated_by` | null, string | always |
| `updated_by_name` | null, string | always |
| `version` | integer | always |

### esg_task_assignees

Stores which users must do each reporting task.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `assigned_by_name` | null | some |
| `assigned_by_user_id` | string | always |
| `assignment_id` | string | always |
| `created_at` | datetime | always |
| `is_active` | boolean | always |
| `organization_id` | string | always |
| `role` | string | always |
| `task_id` | string | always |
| `updated_at` | datetime | always |
| `user_email` | null | some |
| `user_id` | string | always |
| `user_name` | null | some |

### facilities

Stores the facilities of organizations.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `address` | string | always |
| `attachments` | list, list of objects, null | some |
| `city` | string | some |
| `country` | string | some |
| `created_at` | string | always |
| `equity_share_percentage` | integer, number | some |
| `is_active` | boolean | some |
| `machinery_equipment` | null, string | some |
| `machinery_used` | null, string | some |
| `monitoring_frequency` | string | some |
| `name` | string | always |
| `organization_id` | string | some |
| `other_information` | null, string | some |
| `pincode` | string | some |
| `process_description` | null, string | some |
| `product_quantity` | null | some |
| `products_manufactured` | null, string | some |
| `products_services` | string | some |
| `reporting_frequency` | string | always |
| `responsible_person` | null, string | always |
| `responsible_person_contact` | string | some |
| `responsible_person_designation` | string | some |
| `sector` | string | always |
| `state` | null, string | some |
| `sub_sector` | null, string | some |
| `user_id` | string | some |

### framework_question_links

Stores links between questions of different frameworks.

No documents yet. The fields are not known.

### fuel_database

Stores fuels with their calorific values and emission factors.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `allowed_units` | list | always |
| `calorific_value` | null, number | always |
| `calorific_value_unit` | string | always |
| `categories` | list | always |
| `category` | string | always |
| `conversion_factor` | number | always |
| `conversion_unit` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `density` | null, number | always |
| `density_unit` | string | always |
| `emission_factor_basis_quantity` | null, number | some |
| `emission_factor_basis_unit` | string | some |
| `emission_factor_ch4` | null, number | always |
| `emission_factor_ch4_unit` | string | some |
| `emission_factor_co2` | null, number | always |
| `emission_factor_co2_unit` | string | some |
| `emission_factor_n2o` | null, number | always |
| `emission_factor_n2o_unit` | string | some |
| `fuel_name` | string | always |
| `gwp_fugitives` | null, number | some |
| `industry_sector` | string | always |
| `industry_sectors` | list | always |
| `notes` | string | always |
| `references` | string | always |
| `region` | string | always |
| `scope` | string | always |
| `source` | string | always |
| `updated_at` | string | some |
| `updated_by` | string | some |
| `year_applicable` | integer, null | some |

### ghg_energy_sync_history

Stores the history of the transfer of energy data to the GHG module.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `action` | string | always |
| `created_at` | string | always |
| `energy_record_id` | string | always |
| `org_id` | string | always |
| `previous` | null, object (changing keys) | always |
| `snapshot` | object (changing keys) | always |
| `source_record_ids` | list | always |

### governance_record_versions

Stores each version of a governance record.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `change_reason` | null | always |
| `changed_fields` | list | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `organization_id` | string | always |
| `record_id` | string | always |
| `section` | string | always |
| `snapshot` | object (changing keys) | always |
| `version` | integer | always |

### governance_records

Stores the governance data records.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `approval_status` | string | always |
| `category` | string | always |
| `category_id` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `evidence_files` | list | always |
| `facility_id` | null | always |
| `field_values` | object | always |
| `field_values.accounts_payable` | integer | some |
| `field_values.cost_of_goods_services_procured` | integer | some |
| `field_values.no_of_cases` | integer | some |
| `field_values.no_of_cases_unit` | string | some |
| `field_values.no_of_confirmed_corruption_incidents` | integer | some |
| `field_values.no_of_data_breach_where_there_was_leaks_thefts_or_losses_of_customer_data` | integer | some |
| `field_values.no_of_data_breach_where_there_was_leaks_thefts_or_losses_of_customer_data_unit` | string | some |
| `field_values.no_of_data_breach_which_involved_personally_identifiable_information_of_customers` | integer | some |
| `field_values.no_of_data_breach_which_involved_personally_identifiable_information_of_customers_unit` | string | some |
| `field_values.no_of_employees_disciplined` | integer | some |
| `field_values.no_of_employees_dismissed` | integer | some |
| `field_values.no_of_incidents_of_data_breach` | integer | some |
| `field_values.no_of_incidents_of_data_breach_unit` | string | some |
| `field_values.non_compliance_type` | string | some |
| `field_values.percentage_data_breach_involving_customer_pii` | number | some |
| `field_values.percentage_data_breach_involving_customer_pii_unit` | string | some |
| `field_values.total_substantiated_privacy_complaints` | integer | some |
| `field_values.total_substantiated_privacy_complaints_unit` | string | some |
| `frameworks` | list | always |
| `is_current` | boolean | always |
| `notes` | string | always |
| `org_id` | string | always |
| `record_level` | string | always |
| `reporting_period` | object | always |
| `reporting_period.calendar_year` | null | always |
| `reporting_period.date` | null | always |
| `reporting_period.financial_year` | null, string | always |
| `reporting_period.month` | null, string | always |
| `reporting_period.quarter` | null, string | always |
| `reporting_period.reporting_type` | string | always |
| `reporting_period.time` | null | always |
| `reporting_period.year` | integer | always |
| `reporting_period.year_type` | null, string | always |
| `section` | string | always |
| `source_of_information` | string | always |
| `status` | string | always |
| `sub_subcategory` | null | always |
| `subcategory` | string | always |
| `updated_at` | null | always |
| `updated_by` | null | always |
| `version` | integer | always |

### gri_omissions

Stores the GRI disclosures that an organization omits. Each document holds the reason, the justification, the history and the open request for one disclosure and one period.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `action_plan` | null | some |
| `active` | boolean | always |
| `disclosure_id` | string | always |
| `expected_date` | null | some |
| `history` | list of objects | always |
| `justification` | string | always |
| `legal_reference` | null | some |
| `omitted_at` | string | some |
| `omitted_by` | string | some |
| `omitted_by_name` | string | some |
| `organization_id` | string | always |
| `reason` | string | always |
| `removed_at` | null, string | always |
| `removed_by` | string | some |
| `reporting_period` | string | always |
| `request` | null, object | always |
| `request.approval_request_id` | string | some |
| `request.decided_at` | string | some |
| `request.decided_by_name` | string | some |
| `request.decision_reason` | string | some |
| `request.payload` | object | some |
| `request.requested_at` | string | some |
| `request.requested_by` | string | some |
| `request.requested_by_name` | string | some |
| `request.status` | string | some |
| `request.type` | string | some |

### gri_report_version_counters

Stores the last version number of the GRI report for each organization and year.

| Field | Type | Present |
| --- | --- | --- |
| `last_version` | integer | always |
| `org_id` | string | always |
| `reporting_period` | string | always |

### gri_report_versions

Stores each saved version of a GRI report.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `answers` | object | always |
| `answers.gri` | object (changing keys) | always |
| `answers_sha256` | string | always |
| `audit_cutoff` | string | always |
| `audit_pointers` | object (changing keys) | always |
| `created_at` | string | always |
| `created_by` | object | always |
| `created_by.email` | string | always |
| `created_by.id` | string | always |
| `created_by.name` | string | always |
| `docx` | object | always |
| `docx.bucket_type` | string | always |
| `docx.key` | string | always |
| `docx.sha256` | string | always |
| `docx.size` | integer | always |
| `filename` | string | always |
| `filenames` | object | always |
| `filenames.docx` | string | always |
| `filenames.pdf` | string | always |
| `org_id` | string | always |
| `organization_snapshot` | object (changing keys) | always |
| `pdf` | object | always |
| `pdf.bucket_type` | string | always |
| `pdf.key` | string | always |
| `pdf.sha256` | string | always |
| `pdf.size` | integer | always |
| `reporting_period` | string | always |
| `version` | integer | always |

### gwp_config

Stores the global warming potential values of CO2, CH4 and N2O, by source and year.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `ch4_fossil_gwp` | number | always |
| `ch4_gwp` | number | always |
| `ch4_non_fossil_gwp` | number | always |
| `co2_gwp` | number | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `created_by_email` | string | always |
| `is_active` | boolean | always |
| `n2o_gwp` | number | always |
| `notes` | string | always |
| `source_name` | string | always |
| `source_year` | integer | always |
| `time_horizon` | string | always |
| `updated_at` | string | always |
| `updated_by` | string | always |
| `updated_by_email` | string | always |

### hr_workforce_data

Stores the workforce data of each facility and financial year.

| Field | Type | Present |
| --- | --- | --- |
| `created_at` | datetime | always |
| `data` | object | always |
| `data.demographics` | object | always |
| `data.turnover` | object | always |
| `facility_id` | null | always |
| `financial_year` | string | always |
| `org_id` | string | always |
| `updated_at` | datetime | always |
| `updated_by` | string | always |

### idempotency_cache

Stores the keys of requests that the system already handles. This stops duplicate work.

No documents yet. The fields are not known.

### internal_ai_conversations

Stores the chats with the internal AI assistant.

No documents yet. The fields are not known.

### internal_ai_embeddings

Stores text and vectors that the internal AI assistant searches.

| Field | Type | Present |
| --- | --- | --- |
| `embedding` | list | always |
| `entity_id` | string | always |
| `entity_type` | string | always |
| `metadata` | object | always |
| `metadata.category` | string | some |
| `metadata.fuel_name` | string | some |
| `metadata.name` | string | some |
| `organization_id` | string | always |
| `text` | string | always |

### kpi_framework_mappings

Stores how each KPI maps to a framework question.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `aggregation_rule` | string | always |
| `answer_path` | null, string | always |
| `created_at` | string | always |
| `destination_label` | null, string | some |
| `destination_unit` | null, string | always |
| `dimension_field` | string | some |
| `dynamic_rows` | boolean | some |
| `formula_definition` | null, string | always |
| `framework` | string | always |
| `include_unit` | boolean | some |
| `is_active` | boolean | always |
| `kpi_id` | string | always |
| `mapping_role` | string | some |
| `mapping_status` | string | always |
| `period_column_strategy` | string | always |
| `period_columns` | object | some |
| `period_columns.previous_reporting_year` | string | some |
| `period_columns.prior_to_previous_reporting_year` | string | some |
| `period_columns.selected_reporting_year` | string | some |
| `question_key` | null, string | always |
| `reference` | null, string | always |
| `reporting_period_source` | string | some |
| `review_source` | string | some |
| `reviewed_at` | string | some |
| `source_category` | string | always |
| `source_kpi_ids` | list | always |
| `source_metric_code` | string | always |
| `source_metric_name` | string | always |
| `source_sub_subcategory` | null, string | always |
| `source_subcategory` | string | always |
| `source_tag` | string | always |
| `superseded_by_mapping_id` | string | some |
| `unit_conversion_rule` | null, string | always |
| `updated_at` | string | always |

### kpi_source_decisions

Stores the choice of a user on the source of a KPI value.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `decided_at` | string | always |
| `decided_by` | string | always |
| `decided_by_name` | string | always |
| `framework` | string | always |
| `mode` | string | always |
| `organization_id` | string | always |
| `question_key` | string | always |
| `reporting_period` | string | always |

### login_attempts

Stores sign-in attempts. The system uses it to find repeated failed attempts.

| Field | Type | Present |
| --- | --- | --- |
| `failed_attempts` | integer | always |
| `identifier` | string | always |
| `locked_until` | null, string | always |
| `updated_at` | string | always |

### ma_assessments

Stores the materiality assessments of organizations. Each assessment has a type (traditional, double, or financial), a financial year, its settings, and its approval status.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `approval_note` | string | expected |
| `approved_at` | string | expected |
| `approved_by` | string | expected |
| `approved_seq` | integer | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `fy` | string | expected |
| `name` | string | expected |
| `org_id` | string | expected |
| `sector` | string | expected |
| `settings` | object, object (changing keys) | expected |
| `settings.business_mode` | string | expected |
| `settings.criteria_weights` | object | expected |
| `settings.cutoff_rationale` | string | expected |
| `settings.material_rule` | string | expected |
| `settings.modes` | list | expected |
| `settings.scale` | integer | expected |
| `settings.survey_about` | string | expected |
| `settings.survey_contact` | string | expected |
| `settings.survey_deadline` | string | expected |
| `settings.survey_instructions` | string | expected |
| `settings.x_threshold` | number | expected |
| `settings.y_threshold` | number | expected |
| `status` | string | expected |
| `step` | integer | expected |
| `submitted_by` | string | expected |
| `subsector` | string | expected |
| `survey_token` | string | expected |
| `type` | string | expected |
| `updated_at` | string | expected |

### ma_audit

Stores the audit log of changes in the materiality module.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `action` | string | expected |
| `after` | object, object (changing keys) | expected |
| `after.action` | string | expected |
| `after.always_on` | list | expected |
| `after.approved_at` | string | expected |
| `after.approved_by` | string | expected |
| `after.ask` | string | expected |
| `after.ask_financial` | boolean | expected |
| `after.assessment_id` | string | expected |
| `after.assessment_name` | string | expected |
| `after.audience` | string | expected |
| `after.brsr_core` | boolean | expected |
| `after.by` | string | expected |
| `after.count` | integer | expected |
| `after.created_at` | string | expected |
| `after.created_by` | string | expected |
| `after.disclosure` | string | expected |
| `after.disclosures` | list | expected |
| `after.email` | string | expected |
| `after.email_count` | integer | expected |
| `after.entered_by` | string | expected |
| `after.esrs` | list | expected |
| `after.family` | string | expected |
| `after.fy` | string | expected |
| `after.group_id` | string | expected |
| `after.id` | string | expected |
| `after.kind` | string | expected |
| `after.label` | string | expected |
| `after.last_email_at` | null | expected |
| `after.last_email_status` | null | expected |
| `after.material_topics` | list of objects | expected |
| `after.name` | string | expected |
| `after.org_id` | string | expected |
| `after.reason` | string | expected |
| `after.reasons` | list | expected |
| `after.responded_at` | null | expected |
| `after.scope_id` | string | expected |
| `after.sector` | string | expected |
| `after.seq` | integer | expected |
| `after.settings` | object, object (changing keys) | expected |
| `after.snapshot` | object | expected |
| `after.source` | string | expected |
| `after.status` | string | expected |
| `after.step` | integer | expected |
| `after.submitted_by` | string | expected |
| `after.subsector` | string | expected |
| `after.survey_token` | string | expected |
| `after.theme` | string | expected |
| `after.token` | string | expected |
| `after.type` | string | expected |
| `after.updated_at` | string | expected |
| `after.weight` | number | expected |
| `at` | string | expected |
| `before` | null, object | expected |
| `before.created_at` | string | expected |
| `before.created_by` | string | expected |
| `before.fy` | string | expected |
| `before.id` | string | expected |
| `before.name` | string | expected |
| `before.org_id` | string | expected |
| `before.sector` | string | expected |
| `before.settings` | object | expected |
| `before.status` | string | expected |
| `before.step` | integer | expected |
| `before.submitted_by` | string | expected |
| `before.subsector` | string | expected |
| `before.survey_token` | string | expected |
| `before.type` | string | expected |
| `before.updated_at` | string | expected |
| `entity` | string | expected |
| `entity_id` | string | expected |
| `org_id` | string | expected |
| `user` | string | expected |

### ma_files

Stores the details of evidence files that users attach to an impact, risk, or opportunity. The files are in object storage.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `assessment_id` | string | expected |
| `at` | string | expected |
| `bucket_type` | string | expected |
| `by` | string | expected |
| `iro_id` | string | expected |
| `name` | string | expected |
| `org_id` | string | expected |
| `r2_key` | string | expected |
| `size` | integer | expected |
| `type` | string | expected |

### ma_groups

Stores the stakeholder groups and business groups of an assessment, with their weights.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `ask` | string | expected |
| `ask_financial` | boolean | expected |
| `assessment_id` | string | expected |
| `audience` | string | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `name` | string | expected |
| `org_id` | string | expected |
| `updated_at` | string | expected |
| `weight` | number | expected |

### ma_iro_scores

Stores the scores that people give to the impacts, risks, and opportunities of an assessment.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `assessment_id` | string | expected |
| `iro_id` | string | expected |
| `note` | string | expected |
| `org_id` | string | expected |
| `rater` | string | expected |
| `updated_at` | string | expected |
| `values` | object | expected |
| `values.magnitude` | number | expected |

### ma_iros

Stores the impacts, risks, and opportunities of a topic in a double materiality assessment, with their scores and evidence files.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `assessment_id` | string | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `description` | string | expected |
| `human_rights` | boolean | expected |
| `kind` | string | expected |
| `likelihood` | integer | expected |
| `location` | string | expected |
| `locations` | list | expected |
| `magnitude` | integer | expected |
| `nature` | string | expected |
| `org_id` | string | expected |
| `scale` | integer | expected |
| `scope` | integer | expected |
| `scored_by` | string | expected |
| `topic_id` | string | expected |
| `updated_at` | string | expected |

### ma_outbox

Stores a record of each survey invitation email: the recipient, the subject, and whether the email was sent.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `assessment_id` | string | expected |
| `at` | string | expected |
| `body` | string | expected |
| `by` | string | expected |
| `error` | null | expected |
| `org_id` | string | expected |
| `participant_id` | string | expected |
| `status` | string | expected |
| `subject` | string | expected |
| `to` | string | expected |

### ma_participants

Stores the people who give scores to an assessment: survey respondents, business reviewers, and scoring panel members. Each person has a personal link token.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `assessment_id` | string | expected |
| `audience` | string | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `email` | string | expected |
| `email_count` | integer | expected |
| `group_id` | string | expected |
| `last_email_at` | null, string | expected |
| `last_email_status` | null, string | expected |
| `name` | string | expected |
| `org_id` | string | expected |
| `responded_at` | null, string | expected |
| `role` | string | expected |
| `token` | string | expected |
| `updated_at` | string | expected |

### ma_scope_overrides

Stores the disclosures that an admin adds to or removes from the reporting scope, with the reason.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `action` | string | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `disclosure` | string | expected |
| `fy` | string | expected |
| `org_id` | string | expected |
| `reason` | string | expected |
| `updated_at` | string | expected |

### ma_scopes

Stores the reporting scope that an approved assessment publishes. The scope is the list of GRI disclosures that the organization must report for a financial year.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `approved_at` | string | expected |
| `approved_by` | string | expected |
| `assessment_id` | string | expected |
| `assessment_name` | string | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `fy` | string | expected |
| `material_topics` | list of objects | expected |
| `org_id` | string | expected |
| `seq` | integer | expected |
| `status` | string | expected |
| `type` | string | expected |
| `updated_at` | string | expected |

### ma_scores

Stores the scores that stakeholders give to the topics of an assessment.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `assessment_id` | string | expected |
| `comment` | string | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `criterion` | null, string | expected |
| `entered_by` | string | expected |
| `group_id` | null, string | expected |
| `kind` | string | expected |
| `org_id` | string | expected |
| `rater` | string | expected |
| `source` | string | expected |
| `topic_id` | string | expected |
| `updated_at` | string | expected |
| `value` | number | expected |

### ma_settings

Stores the materiality settings of an organization, such as its logo, always-on disclosures, and the BRSR Core option.

| Field | Type | Present |
| --- | --- | --- |
| `always_on` | list | expected |
| `brsr_core` | boolean | expected |
| `org_id` | string | expected |
| `updated_at` | string | expected |

### ma_tokens

Stores the survey link tokens of an assessment.

| Field | Type | Present |
| --- | --- | --- |
| `assessment_id` | string | expected |
| `org_id` | string | expected |
| `participant_id` | string | expected |
| `token` | string | expected |

### ma_topic_suggestions

Stores the topics that stakeholders suggest in a survey. A user can accept or reject each suggestion.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `assessment_id` | string | expected |
| `audience` | string | expected |
| `created_at` | string | expected |
| `group_id` | string | expected |
| `org_id` | string | expected |
| `participant_id` | string | expected |
| `status` | string | expected |
| `text` | string | expected |

### ma_topics

Stores the topics that an assessment evaluates, such as GRI topics or custom topics.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `assessment_id` | string | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `disclosures` | list | expected |
| `esrs` | list | expected |
| `family` | string | expected |
| `name` | string | expected |
| `org_id` | string | expected |
| `reasons` | list | expected |
| `source` | string | expected |
| `theme` | string | expected |
| `updated_at` | string | expected |

### ma_versions

Stores saved copies of an assessment at key points, such as submission and approval. The system uses them for the history and to compare versions.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `assessment_id` | string | expected |
| `by` | string | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `kind` | string | expected |
| `label` | string | expected |
| `org_id` | string | expected |
| `scope_id` | string | expected |
| `snapshot` | object | expected |
| `snapshot.assessment` | object | expected |
| `snapshot.bgroups` | list | expected |
| `snapshot.groups` | list of objects | expected |
| `snapshot.iros` | list | expected |
| `snapshot.participants` | list of objects | expected |
| `snapshot.results` | object | expected |
| `snapshot.scores` | list, list of objects | expected |
| `snapshot.topics` | list of objects | expected |
| `updated_at` | string | expected |

### material_topics

Stores the material topics.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `category` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `description` | string | always |
| `framework` | string | always |
| `is_active` | boolean | always |
| `is_custom` | boolean | always |
| `sector_tags` | list | always |
| `topic_code` | string | always |
| `topic_name` | string | always |
| `updated_at` | null | always |

### mis_report_deliveries

Stores the delivery settings of scheduled MIS reports.

No documents yet. The fields are not known.

### mis_report_delivery_runs

Stores each run that delivers an MIS report.

No documents yet. The fields are not known.

### mis_report_history

Stores each MIS report that the system creates.

No documents yet. The fields are not known.

### mis_report_schedules

Stores the schedules of MIS reports.

No documents yet. The fields are not known.

### notifications

Stores the notifications that users see in the application.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `link` | string | always |
| `message` | string | always |
| `metadata` | object | always |
| `metadata.category` | string | some |
| `metadata.entity_id` | string | some |
| `metadata.framework` | string | some |
| `metadata.kind` | string | some |
| `metadata.proposal_id` | string | some |
| `metadata.reason` | string | some |
| `metadata.request_id` | string | some |
| `metadata.section` | string | some |
| `organization_id` | string | always |
| `read` | boolean | always |
| `title` | string | always |
| `type` | string | always |
| `user_id` | string | always |

### ocr_ext_audit

Stores the audit trail of the OCR extraction module.

| Field | Type | Present |
| --- | --- | --- |
| `action` | string | always |
| `actor` | string | always |
| `changes` | object | always |
| `changes.activity` | list | some |
| `changes.amount` | list | some |
| `changes.category` | list | some |
| `changes.emission_factor` | list | some |
| `changes.emission_records` | list | some |
| `changes.period` | list | some |
| `changes.review_state` | list | some |
| `changes.scope` | list | some |
| `changes.unit` | list | some |
| `changes.use_context` | list | some |
| `item_id` | null, string | always |
| `job_id` | string | always |
| `label` | string | always |
| `note` | null, string | always |
| `organization_id` | string | always |
| `row_id` | null, string | always |
| `ts` | number | always |

### ocr_ext_credit_grants

Stores the OCR credits that an organization receives.

| Field | Type | Present |
| --- | --- | --- |
| `credits` | integer | always |
| `note` | string | always |
| `organization_id` | string | always |
| `source` | string | always |
| `ts` | number | always |

### ocr_ext_decisions

Stores the emission activity choices that the OCR module remembers.

| Field | Type | Present |
| --- | --- | --- |
| `activity_id` | string | always |
| `context` | object | always |
| `context.freight_direction` | string | always |
| `context.use_context` | string | always |
| `hits` | integer | always |
| `key` | string | always |
| `organization_id` | string | always |
| `source` | string | always |
| `updated` | number | always |

### ocr_ext_deleted

Stores OCR jobs that a user deletes, with their credit use.

| Field | Type | Present |
| --- | --- | --- |
| `deleted_at` | number | always |
| `extract_credits` | integer, number | always |
| `job_id` | string | always |
| `mode` | string | always |
| `names` | list | always |
| `organization_id` | string | always |
| `pages` | integer | always |
| `rows` | integer | always |

### ocr_ext_facility_aliases

Stores the names on invoices that the OCR module matches to facilities.

| Field | Type | Present |
| --- | --- | --- |
| `alias` | string | always |
| `facility_id` | string | always |
| `organization_id` | string | always |

### ocr_ext_factor_choices

Stores the emission factor choices of users for OCR rows.

| Field | Type | Present |
| --- | --- | --- |
| `collection` | string | always |
| `factor_id` | string | always |
| `key` | string | always |
| `organization_id` | string | always |

### ocr_ext_history

Stores the history of OCR extraction jobs.

| Field | Type | Present |
| --- | --- | --- |
| `job_id` | string | always |
| `key` | string | always |
| `organization_id` | string | always |
| `period` | string | always |
| `quantity` | integer, number | always |
| `row_id` | string | always |
| `unit` | string | always |

### ocr_ext_jobs

Stores the OCR extraction jobs of each organization.

| Field | Type | Present |
| --- | --- | --- |
| `created` | number | always |
| `created_by` | string | always |
| `created_by_id` | string | always |
| `credits` | number | always |
| `documents` | list of objects | always |
| `error` | null | always |
| `facility_choices` | object | always |
| `facility_choices.01_Multiple_Invoices_Combined.pdf` | object | some |
| `facility_choices.Fire Extinguisher.pdf` | object | some |
| `facility_choices.Sustainability Form - Gagret (Responses).xlsx` | object | some |
| `facility_choices.elec_@.jpg` | object | some |
| `facility_choices.raw_material_purchase_invoice.pdf` | object | some |
| `facility_choices.sustainrepo_invoice_testing_bundle.pdf` | object | some |
| `file_hashes` | list | always |
| `file_keys` | list | always |
| `finished` | number | always |
| `job_id` | string | always |
| `linked` | integer | always |
| `metrics` | object | always |
| `metrics.ai_failures` | list | always |
| `metrics.classifier_calls` | object | always |
| `metrics.classifier_cost_usd` | integer, number | always |
| `metrics.classifier_errors` | list | always |
| `metrics.decision_sources` | object | always |
| `metrics.files` | integer | always |
| `metrics.groups` | integer | always |
| `metrics.import_report` | object | always |
| `metrics.items` | integer | always |
| `metrics.llm_calls` | list, list of objects | always |
| `metrics.providers_disabled` | object | always |
| `metrics.row_states` | object | always |
| `metrics.rows` | integer | always |
| `metrics.seconds` | number | always |
| `metrics.status` | object | always |
| `mode` | string | always |
| `names` | list | always |
| `organization_id` | string | always |
| `review` | object | always |
| `review.approved` | integer | some |
| `review.check` | integer | some |
| `review.input` | integer | some |
| `review.ready` | integer | some |
| `review.unreadable` | integer | some |
| `row_count` | integer | always |
| `scopes` | object | always |
| `scopes.none` | integer | some |
| `scopes.scope_1` | integer | some |
| `scopes.scope_2` | integer | some |
| `scopes.scope_3` | integer | some |
| `skipped` | list | always |
| `status` | string | always |
| `usage` | object | always |
| `usage.by_model` | object | always |
| `usage.by_step` | object | always |
| `usage.total` | object | always |

### ocr_ext_layouts

Stores the invoice layouts that the OCR module learns.

| Field | Type | Present |
| --- | --- | --- |
| `fingerprint` | string | always |
| `organization_id` | string | always |
| `spec` | string | always |
| `updated` | number | always |

### ocr_ext_queue

Stores the OCR jobs that wait in the processing queue.

| Field | Type | Present |
| --- | --- | --- |
| `attempts` | integer | always |
| `cancel_requested` | boolean | always |
| `created` | number | always |
| `credits` | number | always |
| `error` | null | always |
| `est_seconds` | integer | always |
| `finished` | number | always |
| `instance` | string | always |
| `job_id` | string | always |
| `lane` | string | always |
| `mode` | string | always |
| `names` | list | always |
| `organization_id` | string | always |
| `pages` | integer | always |
| `paths` | list | always |
| `queued_at` | number | always |
| `started` | number | always |
| `status` | string | always |

### ocr_ext_results.chunks

Stores the parts of the OCR result data.

| Field | Type | Present |
| --- | --- | --- |
| `data` | bytes | always |
| `files_id` | ObjectId | always |
| `n` | integer | always |

### ocr_ext_results.files

Stores the OCR result files of each job.

| Field | Type | Present |
| --- | --- | --- |
| `chunkSize` | integer | always |
| `filename` | string | always |
| `length` | integer | always |
| `organization_id` | string | always |
| `uploadDate` | datetime | always |

### ocr_ext_seen_docs

Stores the keys of documents that the OCR module already processes. This finds duplicate documents.

| Field | Type | Present |
| --- | --- | --- |
| `doc_key` | string | always |
| `file_name` | string | always |
| `job_id` | string | always |
| `organization_id` | string | always |
| `seen_at` | number | always |

### ocr_ext_usage_events

Stores each use of OCR credits.

| Field | Type | Present |
| --- | --- | --- |
| `calls` | integer | always |
| `cost_basis` | string | always |
| `cost_usd` | number | always |
| `credits` | number | always |
| `estimated` | boolean | always |
| `input_tokens` | integer | always |
| `job_id` | string | always |
| `model` | string | always |
| `ok` | boolean | always |
| `organization_id` | string | always |
| `output_tokens` | integer | always |
| `provider` | string | always |
| `seconds` | integer, number | always |
| `source` | string | always |
| `step` | string | always |
| `ts` | number | always |

### ocr_factor_sectors

Stores the sector names that the OCR module uses to choose emission factors.

| Field | Type | Present |
| --- | --- | --- |
| `name` | string | always |
| `sector` | string | always |

### ocr_invoice_history

Stores the history of invoice processing in older OCR versions.

No documents yet. The fields are not known.

### ocr_line_items

Stores the line items that the OCR module reads from invoices, with the edits of users.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `accepted_values` | null | always |
| `confidence_score` | integer | always |
| `created_at` | string | always |
| `current_values` | object (changing keys) | always |
| `edit_history` | list, list of objects | always |
| `emission_record_ids` | list | always |
| `file_index` | integer | always |
| `filename` | string | always |
| `needs_review` | boolean | always |
| `organization_id` | string | always |
| `original_values` | object (changing keys) | always |
| `status` | string | always |
| `temp_file_key` | string | always |
| `updated_at` | string | always |
| `upload_id` | string | always |

### ocr_uploads

Stores the invoice upload batches of the OCR module.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `cancelled_at` | string | some |
| `cleared_at` | string | some |
| `completed_at` | string | some |
| `created_at` | string | always |
| `errors` | list, list of objects | always |
| `facility_assignment_completed_at` | string | some |
| `file_count` | integer | always |
| `files` | list of objects | always |
| `mode` | string | some |
| `needs_review_count` | integer | always |
| `organization_id` | string | always |
| `pipeline` | string | some |
| `reasoning_model` | string | some |
| `resolved_at` | string | some |
| `retry_count` | integer | some |
| `retry_requested_at` | string | some |
| `started_at` | string | some |
| `status` | string | always |
| `total_line_items` | integer | always |
| `updated_at` | string | always |
| `uploaded_by` | string | always |
| `uploaded_by_name` | string | always |
| `vision_model` | string | some |

### organization_config

Stores the entitlements and settings of each organization.

| Field | Type | Present |
| --- | --- | --- |
| `ai_credits` | integer | some |
| `created_at` | string | always |
| `created_by` | string | always |
| `dashboard` | object | some |
| `dashboard.configuration` | null | some |
| `dashboard.type` | string | some |
| `entitlements` | object, object (changing keys) | always |
| `entitlements.audit_trails` | object | some |
| `entitlements.environment` | object | some |
| `entitlements.evidence_storage` | object | some |
| `entitlements.governance` | object | some |
| `entitlements.materiality` | object | some |
| `entitlements.mis_reports` | object | some |
| `entitlements.peer_benchmarking` | object | some |
| `entitlements.repo_pilot` | object | some |
| `entitlements.reporting` | object | some |
| `entitlements.reports` | object | some |
| `entitlements.social` | object | some |
| `entitlements.supplier_assessment` | object | some |
| `entitlements.targets` | object | some |
| `entitlements.uploads` | object | some |
| `entitlements.workflow` | object | some |
| `features` | object | some |
| `features.set_target` | object | some |
| `ghg_overrides` | object | some |
| `ghg_overrides.capabilityOverrides` | object | some |
| `ghg_overrides.disabledCategories` | list | some |
| `ghg_overrides.processTypeOptions` | list | some |
| `organization_id` | string | always |
| `organization_settings` | object | some |
| `organization_settings.approval_workflow_enabled` | boolean | some |
| `organization_settings.esg_frameworks_enabled` | list | some |
| `organization_settings.multi_level_approval_enabled` | boolean | some |
| `supplier_assessment` | object | some |
| `supplier_assessment.advanced_question_bank_enabled` | boolean | some |
| `supplier_assessment.basic_question_bank_enabled` | boolean | some |
| `supplier_assessment.esg_section_weights` | object | some |
| `supplier_assessment.esg_subcategories` | object | some |
| `supplier_assessment.modules` | object | some |
| `supplier_assessment.standard_question_bank_enabled` | boolean | some |
| `updated_at` | string | always |
| `updated_by` | string | always |

### organization_esg_responses

Stores the saved answers to GRI and BRSR questions. One document holds one answer for one question and one reporting year.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `approval_status` | null, string | some |
| `approved_at` | string | some |
| `approved_by` | string | some |
| `approved_by_name` | string | some |
| `auto_fill` | object | some |
| `auto_fill.coverage` | string | some |
| `auto_fill.synced_at` | string | some |
| `created_at` | string | always |
| `framework` | string | always |
| `kpi_autofill_dynamic_rows` | list | some |
| `kpi_autofill_paths` | list | some |
| `kpi_autofill_updated_at` | string | some |
| `org_id` | string | always |
| `org_profile_value` | object, string | some |
| `org_profile_value.address` | string | some |
| `org_profile_value.city` | string | some |
| `org_profile_value.country` | string | some |
| `org_profile_value.pincode` | string | some |
| `org_profile_value.state` | string | some |
| `organization_id` | string | always |
| `prefilled_at` | string | some |
| `question_key` | string | always |
| `reporting_year` | string | always |
| `resolved_status` | string | always |
| `section` | string | always |
| `status` | string | always |
| `submitted_at` | string | some |
| `submitted_by` | string | some |
| `updated_at` | string | always |
| `updated_by` | string | some |
| `updated_by_name` | string | some |
| `value` | integer, list of objects, number, object, string | some |
| `value.address` | string | some |
| `value.advertising` | object | some |
| `value.bod` | object | some |
| `value.child_labour` | object | some |
| `value.city` | string | some |
| `value.country` | string | some |
| `value.current_fy` | object | some |
| `value.cyber_security` | object | some |
| `value.data_privacy` | object | some |
| `value.days_payables` | object | some |
| `value.delivery_essential` | object | some |
| `value.directors_coi` | object | some |
| `value.discrimination` | object | some |
| `value.disposed_total` | object | some |
| `value.emp_female` | object | some |
| `value.emp_male` | object | some |
| `value.emp_other` | object | some |
| `value.emp_other_female` | object | some |
| `value.emp_other_male` | object | some |
| `value.emp_perm_female` | object | some |
| `value.emp_perm_male` | object | some |
| `value.emp_permanent` | object | some |
| `value.emp_total` | object | some |
| `value.employees` | object | some |
| `value.employees_other` | object | some |
| `value.fatalities_employees` | object | some |
| `value.fatalities_workers` | object | some |
| `value.female` | object | some |
| `value.forced_labour` | object | some |
| `value.groundwater` | object | some |
| `value.health_safety` | object | some |
| `value.high_consequence_employees` | object | some |
| `value.high_consequence_workers` | object | some |
| `value.kmp` | object | some |
| `value.kmps_coi` | object | some |
| `value.ltifr_employees` | object | some |
| `value.male` | object | some |
| `value.nonrenew_electricity` | object | some |
| `value.nonrenew_fuel` | object | some |
| `value.nonrenew_other` | object | some |
| `value.nonrenew_total` | object | some |
| `value.other` | object | some |
| `value.other_female` | object | some |
| `value.other_hr` | object | some |
| `value.other_male` | object | some |
| `value.other_total` | object | some |
| `value.others` | object | some |
| `value.perm_emp_female` | object | some |
| `value.perm_emp_male` | object | some |
| `value.perm_female` | object | some |
| `value.perm_male` | object | some |
| `value.perm_total` | object | some |
| `value.pincode` | string | some |
| `value.posh_upheld` | object | some |
| `value.recordable_injuries_employees` | object | some |
| `value.recordable_injuries_workers` | object | some |
| `value.recovered_total` | object | some |
| `value.renew_electricity` | object | some |
| `value.renew_other` | object | some |
| `value.renew_total` | object | some |
| `value.restrictive_trade` | object | some |
| `value.scope1` | object | some |
| `value.scope2` | object | some |
| `value.scope3_total` | object | some |
| `value.seawater` | object | some |
| `value.sexual_harassment` | object | some |
| `value.state` | string | some |
| `value.surface_water` | object | some |
| `value.third_party` | object | some |
| `value.total` | object | some |
| `value.total_consumption` | object | some |
| `value.total_discharged` | object | some |
| `value.total_energy` | object | some |
| `value.total_generated` | object | some |
| `value.total_reported` | object | some |
| `value.total_withdrawal` | object | some |
| `value.unfair_trade` | object | some |
| `value.wages` | object | some |
| `value.workers` | object | some |
| `value.working_conditions` | object | some |

### organization_financials

Stores the financial data of organizations, for example turnover.

| Field | Type | Present |
| --- | --- | --- |
| `created_at` | datetime | always |
| `currency` | string | some |
| `frequency` | string | some |
| `monthly_data` | null | some |
| `org_id` | string | always |
| `reporting_year` | string | always |
| `turnover` | string | always |
| `updated_at` | datetime | always |
| `updated_by` | string | always |

### organization_framework_details

Stores the company details that a framework needs, for example the BRSR general details.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `assurance_provider` | string | always |
| `assurance_type` | string | always |
| `brsr_contact_email` | string | always |
| `brsr_contact_name` | string | always |
| `brsr_contact_telephone` | string | always |
| `business_activities` | list of objects | always |
| `cin` | string | always |
| `city` | string | always |
| `country` | string | always |
| `created_at` | string | always |
| `customer_types_brief` | string | always |
| `email` | string | always |
| `export_contribution_percentage` | number | always |
| `framework` | string | always |
| `listed_entity_name` | string | always |
| `markets_served` | list of objects | always |
| `org_id` | string | always |
| `paid_up_capital` | number | always |
| `pincode` | string | always |
| `plants_offices` | list of objects | always |
| `products_services` | list of objects | always |
| `registered_address` | string | always |
| `reporting_boundary` | string | always |
| `reporting_period` | string | always |
| `state` | string | always |
| `stock_exchange` | string | always |
| `telephone` | string | always |
| `updated_at` | string | always |
| `website` | string | always |
| `year_of_incorporation` | integer | always |

### organization_framework_yearly_data

Stores yearly data that a framework needs.

No documents yet. The fields are not known.

### organization_yearly_data

Stores yearly data of organizations, for example production and turnover.

| Field | Type | Present |
| --- | --- | --- |
| `created_at` | datetime | always |
| `org_id` | string | always |
| `production_quantity` | string | always |
| `production_unit` | string | always |
| `reporting_year` | string | always |
| `turnover` | string | always |
| `updated_at` | datetime | always |
| `updated_by` | string | always |

### organizations

Stores the organizations (companies) that use the platform.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `approval_workflow_enabled` | boolean | some |
| `attachments` | list, list of objects, null | some |
| `base_year` | integer, null | some |
| `city` | string | some |
| `control_financial` | boolean | some |
| `control_operational` | boolean | some |
| `corporate_address` | string | always |
| `country` | string | some |
| `created_at` | string | always |
| `created_by` | string | some |
| `date_of_joining` | string | some |
| `enabled_access` | list | some |
| `enabled_frameworks` | list | some |
| `equity_share_reported_data_type` | null | some |
| `esg_frameworks_enabled` | list | some |
| `general_description` | null, string | some |
| `ghg_reduction_initiatives` | null, string | some |
| `internal_notes` | string | some |
| `internal_performance_tracking` | null, string | some |
| `invoice_history` | list | some |
| `is_active` | boolean | some |
| `is_deleted` | boolean | always |
| `lead_source` | string | some |
| `logo` | string | some |
| `max_admins` | integer | some |
| `max_facilities` | integer | some |
| `max_users` | integer | some |
| `mission` | null, string | some |
| `multi_level_approval_enabled` | boolean | some |
| `name` | string | always |
| `org_boundaries` | null, string | some |
| `org_boundaries_approach` | string | some |
| `org_boundaries_equity_percentage` | null, number | some |
| `org_type` | string | always |
| `organization_size` | string | some |
| `other_information` | null, string | some |
| `payment_ledger` | list of objects | some |
| `payment_status` | string | some |
| `person_responsible` | string | some |
| `person_responsible_contact` | string | some |
| `person_responsible_designation` | string | some |
| `pincode` | string | some |
| `poc_designation` | string | some |
| `poc_email` | string | some |
| `poc_name` | string | some |
| `poc_phone` | string | some |
| `process_description` | null, string | some |
| `remarks` | null | some |
| `report_purpose` | string | some |
| `reporting_frequency` | string | some |
| `reporting_year_type` | string | some |
| `secondary_contact_email` | string | some |
| `secondary_contact_name` | string | some |
| `secondary_contact_phone` | string | some |
| `selected_plan` | string | some |
| `state` | string | some |
| `subscription_expires_at` | null, string | some |
| `timezone` | string | some |
| `trial_period_end_date` | string | some |
| `uncertainty_assessment` | list | some |
| `vision` | null, string | some |

### password_resets

Stores the tokens that users use to reset a password.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `email` | string | always |
| `expires_at` | string | always |
| `used` | boolean | always |
| `used_at` | string | some |
| `user_id` | string | always |

### pcf_audit

Stores the audit trail of the PCF module.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `action` | string | always |
| `after` | null, object, object (changing keys) | always |
| `after.company_id` | string | some |
| `after.company_name` | string | some |
| `after.cut_off_pct` | number | some |
| `after.eol_mix` | object | some |
| `after.gwp_set` | string | some |
| `at` | string | always |
| `before` | null, object, object (changing keys) | always |
| `before.company_id` | string | some |
| `before.company_name` | string | some |
| `before.cut_off_pct` | number | some |
| `before.eol_mix` | object | some |
| `before.gwp_set` | string | some |
| `entity` | string | always |
| `entity_id` | string | always |
| `org_id` | string | always |
| `user` | string | always |

### pcf_org_meta

Stores a flag that shows if the PCF sample data exists for an organization.

| Field | Type | Present |
| --- | --- | --- |
| `at` | string | always |
| `org_id` | string | always |
| `seeded` | boolean | always |

### pcf_products

Stores the products that PCF studies cover.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `allocation_method` | string | some |
| `boundary` | string | always |
| `category` | string | always |
| `components` | list of objects | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `declared_unit` | string | always |
| `description` | string | always |
| `distribution` | list, list of objects | always |
| `eol` | list, list of objects | always |
| `facility_id` | string | always |
| `lifetime_years` | integer | some |
| `manufacturing` | list of objects | always |
| `manufacturing_location` | string | always |
| `name` | string | always |
| `org_id` | string | always |
| `pcr` | string | some |
| `production_volume` | integer | always |
| `reference_year` | integer | always |
| `sku` | string | always |
| `status` | string | always |
| `unit_weight_kg` | integer, number | always |
| `updated_at` | string | always |
| `use` | list, list of objects | always |
| `use_location` | string | some |
| `verifier` | string | some |

### pcf_settings

Stores the PCF settings of each organization.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `data` | object | always |
| `data.company_id` | string | always |
| `data.company_name` | string | always |
| `data.cut_off_pct` | number | always |
| `data.eol_mix` | object | always |
| `data.gwp_set` | string | always |
| `org_id` | string | always |
| `updated_at` | string | always |

### peers_briefings

Stores the executive briefing that the system writes for a financial year of Peer Benchmarking AI: the headline, strengths, gaps, and actions.

| Field | Type | Present |
| --- | --- | --- |
| `org_id` | string | expected |
| `fy` | string | expected |
| `snapshot.companies` | list | expected |
| `snapshot.rows` | list of objects | expected |
| `snapshot.sources` | list of objects | expected |
| `headline` | string | expected |
| `strengths` | list | expected |
| `gaps` | list | expected |
| `actions` | list | expected |
| `unmatched` | list | expected |
| `fingerprint` | string | expected |
| `mode` | string | expected |
| `generated_by` | string | expected |
| `generated_at` | string | expected |
| `credits` | number | expected |
| `feature` | string | expected |

### peers_companies

Stores the peer companies for Peer Benchmarking AI. Each record is one peer for one financial year, with the KPI values that the system read from the peer's report and a review status for each value.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `ai` | object | expected |
| `ai.calls` | integer | expected |
| `ai.errors` | list | expected |
| `ai.input_tokens` | integer | expected |
| `ai.mode` | string | expected |
| `ai.output_tokens` | integer | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `credits` | number | expected |
| `doc_id` | string | expected |
| `doc_title` | string | expected |
| `error` | null | expected |
| `fy` | string | expected |
| `name` | string | expected |
| `org_id` | string | expected |
| `source_type` | string | expected |
| `status` | string | expected |
| `updated_at` | string | expected |
| `values` | object (changing keys) | expected |
| `feature` | string | expected |

### pending_records

Stores records that wait for a decision before the system saves them.

No documents yet. The fields are not known.

### pilot_answers

Stores the questions that users ask in Repo-Pilot AI, the answers, and the sources with proof for each answer. A deleted answer keeps a deletion mark.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | expected |
| `ai` | object | expected |
| `ai.input_tokens` | integer | expected |
| `ai.mode` | string | expected |
| `ai.model` | string | expected |
| `ai.output_tokens` | integer | expected |
| `blocks` | list of objects | expected |
| `created_at` | string | expected |
| `created_by` | string | expected |
| `doc_ids` | null | expected |
| `found` | boolean | expected |
| `include_app_data` | boolean | expected |
| `include_peers` | boolean | expected |
| `mode` | string | expected |
| `note` | string | expected |
| `notes` | list | expected |
| `org_id` | string | expected |
| `passages_shown` | list | expected |
| `question` | string | expected |
| `sources` | list of objects | expected |
| `status` | string | expected |
| `summary` | string | expected |
| `summary_unverified_numbers` | list | expected |
| `title` | string | expected |
| `updated_at` | string | expected |
| `feature` | string | expected |

### production_quantities

Stores the production quantity of each facility and period.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | datetime | always |
| `created_by` | string | always |
| `deleted_at` | datetime | some |
| `facility_id` | null, string | always |
| `frequency` | string | some |
| `is_deleted` | boolean | always |
| `monthly_data` | null | some |
| `notes` | string | always |
| `organization_id` | string | always |
| `quantity` | number | always |
| `reporting_period` | string | always |
| `unit` | string | always |
| `updated_at` | datetime | always |
| `updated_by` | string | always |

### production_quantity_history

Stores each change to a production quantity.

No documents yet. The fields are not known.

### question_audit_log

Stores the audit trail of GRI and BRSR answers, drafts and submissions.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `action` | string | always |
| `change_details` | object | always |
| `change_details.change_kind` | string | some |
| `change_details.changed_paths` | list | some |
| `change_details.draft_status` | string | some |
| `change_details.field_changed` | string | some |
| `change_details.final_value` | integer, list of objects, string | some |
| `change_details.new_status` | string | some |
| `change_details.new_value` | integer, list of objects, object, string | some |
| `change_details.old_status` | null, string | some |
| `change_details.old_value` | integer, list of objects, null, object, string | some |
| `change_details.questions_updated` | list | some |
| `change_details.rejection_reason` | string | some |
| `change_details.reverted_to_approved` | boolean | some |
| `change_details.submission_id` | string | some |
| `change_details.submitted_by` | string | some |
| `change_details.value` | integer, list of objects, string | some |
| `change_details.was_merged` | boolean | some |
| `disclosure_id` | string | some |
| `draft_id` | string | some |
| `drafts_cleared` | integer | some |
| `framework` | string | some |
| `framework_id` | string | some |
| `idempotency_key` | string | some |
| `integrity_hash` | string | some |
| `organization_id` | string | always |
| `performed_by` | object | always |
| `performed_by.email` | string | some |
| `performed_by.name` | string | always |
| `performed_by.type` | string | some |
| `performed_by.user_id` | null, string | always |
| `question_key` | string | some |
| `reporting_period` | string | always |
| `reporting_year` | string | some |
| `source` | object | some |
| `source.mapping_ids` | list | some |
| `source.source_tags` | list | some |
| `source.triggered_by_user_id` | string | some |
| `source.type` | string | some |
| `timestamp` | datetime, string | always |

### repo_pilot_chunks

Stores the text parts and vectors of documents in the document assistant.

| Field | Type | Present |
| --- | --- | --- |
| `chunk_id` | string | always |
| `doc_id` | string | always |
| `embedding` | list | always |
| `organization_id` | string | always |
| `page_num` | integer | always |
| `text` | string | always |

### repo_pilot_documents

Stores the documents that users upload to the document assistant, with their processing state.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `chunks` | integer | always |
| `created_at` | string | always |
| `doc_id` | string | always |
| `error_message` | null | always |
| `filename` | string | always |
| `image_keys` | object (changing keys) | always |
| `image_urls` | object (changing keys) | always |
| `organization_id` | string | always |
| `pages` | integer | always |
| `progress` | integer | always |
| `r2_key` | string | always |
| `r2_url` | string | always |
| `split_2up` | boolean | always |
| `stage` | string | always |
| `status` | string | always |
| `updated_at` | string | always |
| `uploaded_by` | string | always |

### report_evidence

Stores the evidence files that users attach to report answers.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `file_id` | string | always |
| `filename` | string | always |
| `framework` | string | always |
| `organization_id` | string | always |
| `question_key` | string | always |
| `reporting_period` | string | always |
| `sha256_hash` | string | always |
| `size` | integer | always |
| `uploaded_at` | string | always |
| `uploaded_by` | string | always |
| `uploaded_by_name` | string | always |
| `url` | string | always |

### report_evidence_history

Stores each change to the evidence files of report answers.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `action` | string | always |
| `file_id` | string | always |
| `filename` | string | always |
| `framework` | string | always |
| `organization_id` | string | always |
| `performed_at` | string | always |
| `performed_by` | null, string | always |
| `performed_by_name` | string | always |
| `question_key` | string | always |
| `reporting_period` | string | always |

### sbti_targets

Stores the SBTi targets of organizations.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `base_year` | string | always |
| `base_year_intensity` | null | always |
| `base_year_value` | number | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `description` | string | always |
| `goal_type` | string | always |
| `growth_rate` | number | always |
| `kpi_id` | string | always |
| `kpi_name` | string | always |
| `organization_id` | string | always |
| `reduction_percentage` | number | always |
| `status` | string | always |
| `target_intensity` | null | always |
| `target_name` | string | always |
| `target_type` | string | always |
| `target_value` | number | always |
| `target_year` | string | always |
| `term_type` | string | always |
| `tracking_mode` | string | always |
| `unit` | string | always |
| `updated_at` | string | always |

### schema_migrations

Stores the result of each data migration that runs at startup.

| Field | Type | Present |
| --- | --- | --- |
| `deleted_tasks` | integer | always |
| `finished_at` | datetime | always |
| `regenerated_assignments` | integer | always |
| `started_at` | datetime | always |

### scope3_ef

Stores the emission factors for Scope 3 categories.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `activity` | string | always |
| `activity_name` | null | some |
| `activity_type` | string | some |
| `activity_type_label` | null | some |
| `allowed_units` | list | always |
| `category` | string | always |
| `created_at` | string | always |
| `created_by` | null | some |
| `default_unit` | string | some |
| `emission_factor` | integer, number | always |
| `industry_sectors` | list | always |
| `method` | string | always |
| `notes` | null, string | always |
| `references` | null, string | always |
| `region` | string | always |
| `scope` | string | always |
| `source` | string | always |
| `sub_scope` | string | some |
| `subcategory` | string | some |
| `unit` | string | always |
| `updated_at` | null, string | some |
| `updated_by` | null, string | some |
| `year_applicable` | integer | always |

### scopes

Stores the emission scopes: Scope 1, Scope 2 and Scope 3.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `code` | string | always |
| `created_at` | string | always |
| `description` | string | always |
| `display_order` | integer | always |
| `is_active` | boolean | always |
| `is_system` | boolean | always |
| `name` | string | always |

### script_migrations

Stores the names of one-time scripts that already run.

| Field | Type | Present |
| --- | --- | --- |
| `applied_at` | string | always |
| `name` | string | always |

### sectors

Stores the industry sectors.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `description` | string | always |
| `name` | string | always |

### sinks

Stores the carbon sinks of facilities and the emissions that they reduce.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `description` | string | always |
| `end_date` | string | always |
| `evidence_files` | list, list of objects | some |
| `evidence_urls` | list | some |
| `facility_id` | string | always |
| `frequency_type` | string | always |
| `monthly_data` | null | some |
| `organization_id` | string | always |
| `period_type` | string | always |
| `reporting_period` | string | always |
| `start_date` | string | always |
| `total_emissions_reduced` | number | always |
| `updated_at` | null, string | always |

### social_record_versions

Stores each version of a social record.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `change_reason` | null | always |
| `changed_fields` | list | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `organization_id` | string | always |
| `record_id` | string | always |
| `section` | string | always |
| `snapshot` | object (changing keys) | always |
| `version` | integer | always |

### social_records

Stores the social data records, for example workforce and safety.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `approval_status` | string | always |
| `category` | string | always |
| `category_id` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `evidence_files` | list, list of objects | always |
| `facility_id` | null | always |
| `field_values` | object (changing keys) | always |
| `frameworks` | list | always |
| `is_current` | boolean | always |
| `notes` | string | always |
| `org_id` | string | always |
| `record_level` | string | always |
| `reporting_period` | object | always |
| `reporting_period.calendar_year` | null | always |
| `reporting_period.date` | null | always |
| `reporting_period.financial_year` | null, string | always |
| `reporting_period.month` | null, string | always |
| `reporting_period.quarter` | null | always |
| `reporting_period.reporting_type` | string | always |
| `reporting_period.time` | null | always |
| `reporting_period.year` | integer | always |
| `reporting_period.year_type` | null, string | always |
| `section` | string | always |
| `source_of_information` | string | always |
| `status` | string | always |
| `sub_subcategory` | null | always |
| `subcategory` | string | always |
| `updated_at` | null, string | always |
| `updated_by` | null, string | always |
| `version` | integer | always |

### supplier_assessment_programs

Stores the supplier assessment programs that a customer creates.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `config` | object | always |
| `config.advanced_question_bank_enabled` | boolean | always |
| `config.basic_question_bank_enabled` | boolean | always |
| `config.esg_section_weights` | object | always |
| `config.esg_subcategories` | object | always |
| `config.modules` | object | always |
| `config.standard_question_bank_enabled` | boolean | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `customer_org_id` | string | always |
| `program_id` | string | always |
| `version` | integer | always |

### supplier_document_requirements

Stores the documents that a customer asks suppliers to give.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `assessment_program_id` | string | always |
| `assessment_program_version` | integer | always |
| `assignment_mode` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `customer_org_id` | string | always |
| `deleted_at` | string | some |
| `document_key` | string | always |
| `document_version_id` | string | always |
| `due_date` | null, string | always |
| `excluded_supplier_relationship_ids` | list | some |
| `is_active` | boolean | always |
| `reporting_period` | null, string | always |
| `response_mode` | string | always |
| `response_options` | list | always |
| `supplier_relationship_ids` | list | always |
| `title` | string | always |
| `updated_at` | string | some |

### supplier_document_submissions

Stores the documents that suppliers send.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `accepted_at` | string | some |
| `accepted_by` | string | some |
| `created_at` | string | some |
| `created_by` | string | some |
| `customer_org_id` | string | always |
| `document_requirement_id` | string | always |
| `document_version_id` | string | always |
| `is_current` | boolean | always |
| `parent_visible` | boolean | always |
| `reopened_at` | string | some |
| `reopened_by` | string | some |
| `response_files` | list of objects | some |
| `response_mode` | string | some |
| `revision` | integer | always |
| `status` | string | always |
| `submitted_at` | string | some |
| `submitted_by` | string | some |
| `supplier_org_id` | string | always |
| `supplier_relationship_id` | string | always |
| `updated_at` | string | some |

### supplier_document_versions

Stores each version of a supplier document.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `bucket_type` | string | always |
| `content_type` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `customer_org_id` | string | always |
| `deleted_at` | string | some |
| `document_key` | string | always |
| `file_size` | integer | always |
| `is_deleted` | boolean | some |
| `organization_id` | string | always |
| `original_filename` | string | always |
| `r2_delete_status` | string | some |
| `r2_deleted_at` | string | some |
| `r2_key` | string | always |
| `version_number` | integer | always |

### supplier_document_views

Stores each time a user views a supplier document.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `document_requirement_id` | string | always |
| `document_version_id` | string | always |
| `supplier_org_id` | string | always |
| `supplier_relationship_id` | string | always |
| `updated_at` | string | always |
| `viewed_at` | string | always |
| `viewed_by` | string | always |

### supplier_ghg_submissions

Stores the GHG emission data that suppliers send.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `due_date` | string | always |
| `frequency` | string | always |
| `history` | list of objects | always |
| `parent_organization_id` | string | always |
| `period_end` | string | always |
| `period_key` | string | always |
| `period_start` | string | always |
| `relationship_id` | string | always |
| `reporting_year` | string | always |
| `revision` | integer | always |
| `status` | string | always |
| `submitted_at` | string | always |
| `submitted_by` | string | always |
| `supplier_instructions` | null | always |
| `supplier_organization_id` | string | always |
| `unlock_reason` | null, string | always |
| `unlocked_at` | null, string | always |
| `unlocked_by` | null, string | always |

### supplier_notification_deliveries

Stores each notification that the system sends to suppliers.

| Field | Type | Present |
| --- | --- | --- |
| `created_at` | string | always |
| `event_key` | string | always |
| `module_code` | string | always |
| `processed_at` | string | always |
| `recipient_email` | string | always |
| `relationship_id` | string | always |
| `status` | string | always |

### supplier_question_banks

Stores the groups of questions for supplier assessments.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `description` | string | some |
| `is_active` | boolean | always |
| `name` | string | always |
| `question_count` | integer | always |
| `questions` | list of objects | always |
| `source_sheet` | string | some |
| `tier` | string | some |
| `updated_at` | string | always |

### supplier_question_evidence

Stores the evidence files that suppliers attach to answers.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `bucket_type` | string | always |
| `content_type` | string | always |
| `customer_org_id` | string | always |
| `file_size` | integer | always |
| `is_deleted` | boolean | always |
| `last_unlinked_at` | string | some |
| `normalized_filename` | string | always |
| `organization_id` | string | always |
| `original_filename` | string | always |
| `question_id` | string | always |
| `questionnaire_id` | string | always |
| `r2_key` | string | always |
| `reporting_period` | string | always |
| `sha256_hash` | string | always |
| `supplier_org_id` | string | always |
| `supplier_relationship_id` | string | always |
| `uploaded_at` | string | always |
| `uploaded_by` | string | always |

### supplier_questionnaire_responses

Stores the answers of suppliers to questionnaires.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `answers` | object, object (changing keys) | always |
| `answers.0fed2c27-232f-43f1-b9ce-c36bd3c5ad20` | boolean | some |
| `answers.cd117f24-c0c2-4041-b886-d8f18e6ebf56` | boolean | some |
| `answers.e50b8a70-fe28-4ad0-8d94-60e1d52fe570` | string | some |
| `calculated_score` | null, number | always |
| `clarification_replies` | object | always |
| `clarification_replies.1f5301b3-5bab-48a3-9e67-50266d13b9b4` | object | some |
| `clarification_replies.3376a96b-f8e3-4713-966c-e6f9a6515b0b` | object | some |
| `clarification_replies.62626409-412f-475c-b657-bd412dd49371` | object | some |
| `clarification_replies.7f5ba7f4-170c-4d4b-bd38-eefbd6bd9a6d` | object | some |
| `clarification_replies.e50b8a70-fe28-4ad0-8d94-60e1d52fe570` | object | some |
| `created_at` | string | always |
| `customer_org_id` | string | always |
| `data_verified` | boolean | always |
| `data_verified_at` | null, string | always |
| `data_verified_by` | null, string | always |
| `esg_score` | number | some |
| `has_unlocked_questions` | boolean | some |
| `is_current` | boolean | always |
| `parent_visible` | boolean | always |
| `question_evidence` | object, object (changing keys) | always |
| `question_evidence.1f5301b3-5bab-48a3-9e67-50266d13b9b4` | list | some |
| `question_evidence.3376a96b-f8e3-4713-966c-e6f9a6515b0b` | list | some |
| `question_evidence.59d59d12-fa30-4a47-b31f-e22b52b5cc5c` | list | some |
| `question_evidence.a52a83d3-63c5-4c1c-bbc3-cb8df233532d` | list | some |
| `question_evidence.ab07a072-2be2-49ed-948d-053c17f4c1ce` | list | some |
| `question_evidence.cd117f24-c0c2-4041-b886-d8f18e6ebf56` | list | some |
| `question_evidence.cf74a8d1-e55f-4218-a0f7-8d9e995c9ddf` | list | some |
| `question_evidence.d720f137-af08-4ba3-98c7-2480ff006f61` | list | some |
| `question_evidence.e50b8a70-fe28-4ad0-8d94-60e1d52fe570` | list | some |
| `question_evidence.fdad6366-6850-4bee-839d-928fade16303` | list | some |
| `question_review_drafts` | object | some |
| `question_review_drafts.c6bc8d87-30e8-4306-a7a8-fea221e4355d` | object | some |
| `question_reviews` | object, object (changing keys) | some |
| `question_reviews.3376a96b-f8e3-4713-966c-e6f9a6515b0b` | object | some |
| `question_reviews.62626409-412f-475c-b657-bd412dd49371` | object | some |
| `question_reviews.d720f137-af08-4ba3-98c7-2480ff006f61` | object | some |
| `question_timestamps` | object, object (changing keys) | always |
| `question_timestamps.0fed2c27-232f-43f1-b9ce-c36bd3c5ad20` | object | some |
| `question_timestamps.cd117f24-c0c2-4041-b886-d8f18e6ebf56` | object | some |
| `question_timestamps.e50b8a70-fe28-4ad0-8d94-60e1d52fe570` | object | some |
| `questionnaire_id` | string | always |
| `reopened_at` | string | some |
| `reopened_by` | string | some |
| `reporting_period` | string | always |
| `reused_evidence_by_question` | object, object (changing keys) | always |
| `reused_evidence_by_question.1f5301b3-5bab-48a3-9e67-50266d13b9b4` | list | some |
| `reused_evidence_by_question.3376a96b-f8e3-4713-966c-e6f9a6515b0b` | list | some |
| `reused_evidence_by_question.59d59d12-fa30-4a47-b31f-e22b52b5cc5c` | list | some |
| `reused_evidence_by_question.a52a83d3-63c5-4c1c-bbc3-cb8df233532d` | list | some |
| `reused_evidence_by_question.ab07a072-2be2-49ed-948d-053c17f4c1ce` | list | some |
| `reused_evidence_by_question.cd117f24-c0c2-4041-b886-d8f18e6ebf56` | list | some |
| `reused_evidence_by_question.cf74a8d1-e55f-4218-a0f7-8d9e995c9ddf` | list | some |
| `reused_evidence_by_question.d720f137-af08-4ba3-98c7-2480ff006f61` | list | some |
| `reused_evidence_by_question.e50b8a70-fe28-4ad0-8d94-60e1d52fe570` | list | some |
| `reused_evidence_by_question.fdad6366-6850-4bee-839d-928fade16303` | list | some |
| `review_history` | list of objects | some |
| `review_marks` | object | some |
| `review_marks.c6bc8d87-30e8-4306-a7a8-fea221e4355d` | object | some |
| `revision` | integer | always |
| `score_breakdown` | null, object | always |
| `score_breakdown.calculated_at` | string | some |
| `score_breakdown.esg_score` | object | some |
| `score_breakdown.esg_section_weights` | object | some |
| `score_breakdown.esg_subcategory_weights` | object | some |
| `score_breakdown.notes` | list | some |
| `score_breakdown.overall_weights` | object | some |
| `score_breakdown.question_scores` | list of objects | some |
| `score_breakdown.questionnaire_id` | string | some |
| `score_breakdown.questionnaire_title` | string | some |
| `score_breakdown.section_scores` | object | some |
| `score_breakdown.supplier_id` | string | some |
| `score_breakdown.supplier_name` | string | some |
| `score_breakdown.supplier_score` | object | some |
| `scored_at` | string | some |
| `status` | string | always |
| `submitted_at` | null, string | always |
| `supplier_org_id` | string | always |
| `supplier_relationship_id` | string | always |
| `unlocked_question_ids` | list | some |
| `updated_at` | string | always |

### supplier_questionnaires

Stores the questionnaires that customers send to suppliers.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `assigned_supplier_ids` | list | always |
| `assignment_mode` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `description` | string | always |
| `esg_section_weights` | object | always |
| `esg_section_weights.environment` | number | always |
| `esg_section_weights.governance` | number | always |
| `esg_section_weights.social` | number | always |
| `esg_subcategories` | object | always |
| `esg_subcategories.environment` | list of objects | always |
| `esg_subcategories.governance` | list of objects | always |
| `esg_subcategories.social` | list of objects | always |
| `is_active` | boolean | always |
| `is_deleted` | boolean | always |
| `name` | string | always |
| `organization_id` | string | always |
| `overall_supplier_weights` | object | always |
| `overall_supplier_weights.esg` | integer | always |
| `overall_supplier_weights.ghg` | integer | always |
| `overall_supplier_weights.revenue` | integer | always |
| `question_count` | integer | always |
| `reporting_periods` | list | always |
| `scoring_method` | string | always |
| `section_weights` | object | always |
| `section_weights.environment` | number | always |
| `section_weights.governance` | number | always |
| `section_weights.social` | number | always |
| `system_bank_last_enabled` | boolean | some |
| `system_hidden_by_org` | boolean | some |
| `system_question_bank` | string | always |
| `updated_at` | string | some |

### supplier_questions

Stores the questions in the question banks.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `assessment_type` | string | always |
| `category` | string | always |
| `created_at` | string | always |
| `description` | string | always |
| `evidence_requirement` | string | always |
| `exact_numerical_weight` | number | always |
| `importance` | string | always |
| `is_active` | boolean | always |
| `max_points` | number | always |
| `options` | null | always |
| `order` | integer | always |
| `parent_question_id` | null | always |
| `point_scores` | object | always |
| `point_scores.no_score` | integer | always |
| `point_scores.yes_score` | number | always |
| `point_scores.yes_with_evidence_score` | number | always |
| `point_scores.yes_without_evidence_score` | number | always |
| `question_category` | string | always |
| `question_text` | string | always |
| `questionnaire_id` | string | always |
| `required` | boolean | always |
| `response_type` | string | always |
| `scoring` | object | always |
| `scoring.false_score` | integer | always |
| `scoring.rule` | string | always |
| `scoring.true_score` | integer | always |
| `source_question_id` | null, string | always |
| `system_question_bank` | string | always |
| `weight` | number | always |

### supplier_relationships

Stores the links between customers and suppliers.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `accepted_at` | string | some |
| `access_revoke_date` | string | always |
| `assessment_program_id` | string | always |
| `assessment_program_version` | integer | always |
| `canonical_score_snapshot` | object | some |
| `canonical_score_snapshot.calculated_at` | string | some |
| `canonical_score_snapshot.component_weights` | object | some |
| `canonical_score_snapshot.environment_score` | null, number | some |
| `canonical_score_snapshot.esg_score` | null, number | some |
| `canonical_score_snapshot.ghg_score` | null | some |
| `canonical_score_snapshot.governance_score` | null, number | some |
| `canonical_score_snapshot.is_complete` | boolean | some |
| `canonical_score_snapshot.overall_score` | null, number | some |
| `canonical_score_snapshot.questionnaire_count` | integer | some |
| `canonical_score_snapshot.reporting_period` | string | some |
| `canonical_score_snapshot.revenue_score` | null | some |
| `canonical_score_snapshot.social_score` | null, number | some |
| `canonical_score_snapshot.version` | string | some |
| `company_name` | string | always |
| `contact_email` | string | always |
| `contact_number` | string | always |
| `contact_person` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `created_by_email` | string | always |
| `customer_org_id` | string | always |
| `documents_completion_percent` | number | always |
| `esg_completion_percent` | number | always |
| `esg_score` | null, number | always |
| `financial_year_start_month` | integer | always |
| `ghg_completion_percent` | number | always |
| `ghg_scopes_enabled` | list | always |
| `ghg_score` | null | always |
| `ghg_submission_frequency` | string | always |
| `invitation_status` | string | always |
| `is_active` | boolean | always |
| `last_reminder_sent` | null, string | always |
| `last_scored_at` | string | some |
| `modules_enabled` | list | always |
| `overall_completion_percent` | number | always |
| `overall_score` | null, number | always |
| `parts_components_manufactured` | string | some |
| `plant_location` | string | some |
| `questionnaire_ids` | list | always |
| `reminder_count` | integer | always |
| `reporting_period` | string | always |
| `revenue_amount` | number | some |
| `revenue_currency` | string | some |
| `revenue_percentage` | null, number | always |
| `revenue_required` | boolean | always |
| `revenue_submission_status` | string | always |
| `revenue_submitted_at` | string | some |
| `supplier_org_id` | string | always |
| `tier` | null, string | always |
| `training_completion_percent` | number | always |
| `updated_at` | string | always |
| `vendor_code` | null, string | always |

### supplier_revenue_submissions

Stores the revenue data that suppliers send.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | some |
| `customer_org_id` | string | always |
| `is_current` | boolean | always |
| `parent_visible` | boolean | always |
| `parts_components_manufactured` | string | always |
| `plant_location` | string | always |
| `reopened_at` | string | some |
| `reopened_by` | string | some |
| `replaced_at` | string | some |
| `reporting_period` | string | always |
| `revenue_amount` | number | always |
| `revenue_currency` | string | always |
| `revenue_percentage` | number | always |
| `revision` | integer | always |
| `status` | string | always |
| `submitted_at` | string | some |
| `submitted_by` | string | some |
| `supplier_org_id` | string | always |
| `supplier_relationship_id` | string | always |

### supplier_training_assignments

Stores the training that customers assign to suppliers.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `assigned_at` | string | always |
| `is_active` | boolean | always |
| `organization_id` | string | always |
| `reporting_period` | string | always |
| `requirement_version_id` | string | always |
| `supplier_relationship_id` | string | always |
| `training_requirement_id` | string | always |
| `updated_at` | string | some |

### supplier_training_consumption_events

Stores each time a supplier uses a training item.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `event_type` | string | always |
| `position_seconds` | null, number | always |
| `progress_percent` | number | always |
| `recorded_at` | string | always |
| `recorded_by` | string | always |
| `supplier_org_id` | string | always |
| `supplier_relationship_id` | string | always |
| `training_assignment_id` | string | always |
| `training_version_id` | string | always |
| `unit_index` | integer, null | always |

### supplier_training_contents

Stores the training content that customers create.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `description` | string | always |
| `organization_id` | string | always |
| `title` | string | always |

### supplier_training_progress

Stores the progress of suppliers in training.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `completed_at` | null, string | always |
| `highest_page_index` | integer | some |
| `progress_percent` | number | always |
| `reporting_period` | string | always |
| `status` | string | always |
| `supplier_org_id` | string | always |
| `supplier_relationship_id` | string | always |
| `training_assignment_id` | string | always |
| `training_version_id` | string | always |
| `updated_at` | string | always |
| `updated_by` | string | always |

### supplier_training_requirements

Stores the training that suppliers must complete.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `completion_threshold` | number | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `description` | string | always |
| `due_date` | string | always |
| `is_active` | boolean | always |
| `is_deleted` | boolean | always |
| `organization_id` | string | always |
| `title` | string | always |
| `training_content_id` | string | always |
| `training_version_id` | string | always |
| `upload_session_id` | string | some |

### supplier_training_upload_sessions

Stores the upload sessions of training files.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `bucket_type` | string | always |
| `content_type` | string | always |
| `created_at` | string | always |
| `description` | string | always |
| `due_date` | null, string | always |
| `file_size` | integer | always |
| `filename` | string | always |
| `organization_id` | string | always |
| `part_count` | integer | always |
| `part_size` | integer | always |
| `r2_key` | string | always |
| `status` | string | always |
| `supplier_relationship_ids` | list | always |
| `title` | string | always |
| `training` | object | some |
| `training.assignments` | list | some |
| `training.training` | object | some |
| `training.version` | object | some |
| `upload_id` | string | always |
| `user_id` | string | always |

### supplier_training_versions

Stores each version of a training item.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `bucket_type` | string | always |
| `content_type` | string | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `file_size` | integer | always |
| `organization_id` | string | some |
| `original_filename` | string | always |
| `r2_delete_status` | string | some |
| `r2_deleted_at` | string | some |
| `r2_deleted_keys` | list | some |
| `r2_key` | string | always |
| `training_content_id` | string | always |
| `version_number` | integer | always |
| `viewer_manifest` | object | always |
| `viewer_manifest.duration_seconds` | null, number | some |
| `viewer_manifest.page_count` | integer | some |
| `viewer_manifest.pages` | list of objects | some |
| `viewer_manifest.viewer_type` | string | always |
| `viewer_prepared_at` | string | some |
| `viewer_processing_status` | string | some |

### units

Stores the measurement units with their symbols and conversion factors.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `aliases` | list | always |
| `conversion_factor` | null | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `description` | null, string | some |
| `is_active` | boolean | always |
| `is_base_unit` | boolean | always |
| `name` | string | always |
| `symbol` | string | always |
| `unit_type` | string | always |
| `updated_at` | string | some |
| `updated_by` | string | some |

### uploaded_files

Stores the information about files that users upload to file storage.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `bucket_name` | string | always |
| `bucket_type` | string | always |
| `content_type` | string | always |
| `evidence_scope` | string | some |
| `file_size` | integer | always |
| `organization_id` | string | some |
| `original_filename` | string | always |
| `r2_key` | string | always |
| `sha256_hash` | string | some |
| `stored_filename` | string | always |
| `uploaded_at` | string | always |
| `uploaded_by` | string | always |

### users

Stores the user accounts, with their roles and organization.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `assigned_facilities` | list | some |
| `created_at` | string | always |
| `designation` | null | some |
| `email` | string | always |
| `full_name` | string | always |
| `hashed_password` | string | some |
| `is_active` | boolean | some |
| `is_deleted` | boolean | some |
| `mobile_number` | null | some |
| `name` | string | some |
| `organization_id` | null, string | always |
| `password_hash` | string | always |
| `recovery_email` | null | some |
| `recovery_mobile` | null | some |
| `requires_password_change` | boolean | some |
| `role` | string | always |
| `supplier_access_revoked_at` | string | some |
| `supplier_access_revoked_by_relationship_id` | string | some |
| `updated_at` | null, string | some |
| `user_type` | null, string | some |

### vc_allocations

Stores the share of each item that each supplier supplies.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `customer_id` | string | always |
| `item_id` | string | always |
| `price` | number | always |
| `share_pct` | number | always |
| `supplier_id` | string | always |
| `yearly_qty` | null, number | always |

### vc_assignments

Stores the requests that ask suppliers for the PCF of an item.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `customer_id` | string | always |
| `due_date` | string | always |
| `history` | list of objects | always |
| `item_id` | string | always |
| `last_reminder` | null | always |
| `reminders_sent` | integer | always |
| `status` | string | always |
| `submitted_at` | string | some |
| `supplier_id` | string | always |
| `updated_at` | string | some |

### vc_audit

Stores the audit trail of the value chain module.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `action` | string | always |
| `actor` | string | always |
| `created_at` | string | always |
| `customer_id` | string | always |
| `detail` | object | always |
| `detail.auto_reminders` | boolean | some |
| `detail.carbon_price` | integer | some |
| `detail.created` | integer | some |
| `detail.currency` | string | some |
| `detail.default_due_days` | integer | some |
| `detail.escalation_email` | string | some |
| `detail.item` | string | some |
| `detail.kind` | string | some |
| `detail.market_approved` | boolean, null | some |
| `detail.max_reminders` | integer | some |
| `detail.min_measured_pct` | number | some |
| `detail.mode` | string | some |
| `detail.name` | string | some |
| `detail.outlier_pct` | number | some |
| `detail.prices` | integer | some |
| `detail.product` | string | some |
| `detail.reminder_every_days` | integer | some |
| `detail.suppliers` | integer | some |
| `detail.version` | integer | some |
| `target` | string | always |

### vc_caps

Stores the corrective action plans for suppliers.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `assignment_id` | string | always |
| `baseline_kg` | null | always |
| `created_at` | string | always |
| `created_by` | string | always |
| `customer_id` | string | always |
| `due_date` | string | always |
| `finding` | string | always |
| `history` | list of objects | always |
| `item_id` | string | always |
| `kind` | string | always |
| `plan` | object | always |
| `plan.actions` | list, list of objects | always |
| `plan.root_cause` | string | always |
| `result_kg` | null | always |
| `severity` | string | always |
| `status` | string | always |
| `supplier_id` | string | always |
| `target_text` | string | always |
| `title` | string | always |
| `updated_at` | string | some |

### vc_factors

Stores the emission factors of the value chain module.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `active` | boolean | always |
| `allowed_units` | list | some |
| `batch` | string | always |
| `biogenic_co2` | number | always |
| `category` | string | always |
| `co2e` | number | always |
| `country` | string | always |
| `created_at` | string | always |
| `customer_id` | string | always |
| `density_kg_per_l` | null, number | some |
| `key` | string | always |
| `name` | string | always |
| `notes` | string | always |
| `quality` | string | always |
| `sector` | string | always |
| `source` | string | always |
| `unit` | string | always |
| `version` | integer | always |
| `year` | integer | always |

### vc_items

Stores the items (parts) that customers buy from suppliers.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `alloc_mode` | string | always |
| `created_at` | string | always |
| `customer_id` | string | always |
| `declared_unit` | string | always |
| `description` | string | always |
| `name` | string | always |
| `part_number` | string | always |
| `unit_mass_kg` | number | always |
| `updated_at` | string | always |

### vc_outbox

Stores the messages that the value chain module sends.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `body` | string | always |
| `created_at` | string | always |
| `customer_id` | string | always |
| `kind` | string | always |
| `link` | string | always |
| `status` | string | always |
| `subject` | string | always |
| `to` | string | always |

### vc_product_lines

Stores the lines of the bill of materials of products.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `created_at` | string | always |
| `customer_id` | string | always |
| `item_id` | string | always |
| `position` | string | always |
| `product_id` | string | always |
| `qty` | number | always |

### vc_products

Stores the products that customers make.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `code` | string | always |
| `created_at` | string | always |
| `customer_id` | string | always |
| `name` | string | always |
| `reporting_year` | integer | always |
| `unit` | string | always |
| `volume` | number | always |

### vc_settings

Stores the settings of the value chain module.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `auto_reminders` | boolean | always |
| `carbon_price` | integer | always |
| `created_at` | string | always |
| `currency` | string | always |
| `customer_id` | string | always |
| `default_due_days` | integer | always |
| `escalation_email` | string | always |
| `max_reminders` | integer | always |
| `min_measured_pct` | number | always |
| `outlier_pct` | number | always |
| `reminder_every_days` | integer | always |

### vc_supplier_pcfs

Stores the product carbon footprints that suppliers send.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `assignment_id` | string | always |
| `created_at` | string | always |
| `customer_id` | string | always |
| `inputs` | object | always |
| `inputs.about` | object | always |
| `inputs.electricity_contract` | object | always |
| `inputs.energy` | list of objects | always |
| `inputs.materials` | list of objects | always |
| `inputs.notes` | string | always |
| `inputs.packaging` | list of objects | always |
| `inputs.steps` | list | always |
| `inputs.transport` | list of objects | always |
| `inputs.waste` | list | always |
| `item_id` | string | always |
| `market_approved` | boolean | always |
| `overrides` | object | some |
| `result` | object | always |
| `result.biogenic_kg` | number | always |
| `result.boundary` | string | always |
| `result.complete` | boolean | always |
| `result.electricity` | object | always |
| `result.lines` | list of objects | always |
| `result.measured_share` | number | always |
| `result.per_kg` | number | always |
| `result.stages` | object | always |
| `result.steps` | object | always |
| `result.total` | number | always |
| `result.unit_mass_kg` | number | always |
| `result.unmapped` | list | always |
| `result.warnings` | list, list of objects | always |
| `supplier_id` | string | always |
| `updated_at` | string | some |
| `versions` | list, list of objects | always |

### vc_suppliers

Stores the suppliers of the value chain module.

| Field | Type | Present |
| --- | --- | --- |
| `id` | string | always |
| `contact_email` | string | always |
| `contact_name` | string | always |
| `country` | string | always |
| `created_at` | string | always |
| `customer_id` | string | always |
| `demo` | boolean | some |
| `demo_email` | string | some |
| `name` | string | always |
| `notes` | string | always |
| `relationship_id` | string | some |
| `sector` | string | always |
| `status` | string | always |
| `supplier_org_id` | string | some |
| `updated_at` | string | some |
