"""
Database Index Management

Creates indexes on MongoDB collections for query performance.
Idempotent — safe to run on every startup (create_index is a no-op if index exists).
"""

from motor.motor_asyncio import AsyncIOMotorDatabase
import logging

logger = logging.getLogger(__name__)


def _org_id(*extra, unique=False, options=None):
    return ([("org_id", 1), *extra], {"unique": unique, **(options or {})})


def _token(field):
    return ([(field, 1)], {"unique": True, "partialFilterExpression": {field: {"$type": "string"}}})


# Collections of the add-on modules (Materiality `ma_*`, shared AI `ai_*`, Repo-Pilot `pilot_*`, Peer Benchmarking `peers_*`).
# They are created here if missing, so a new environment has them (and their indexes) from the first start.
ADDON_INDEXES = {
    "ma_assessments": [_org_id(("id", 1), unique=True), _org_id(("fy", 1), ("status", 1)), _token("survey_token"), _token("business_token")],
    "ma_topics": [_org_id(("id", 1), unique=True), _org_id(("assessment_id", 1))],
    "ma_groups": [_org_id(("id", 1), unique=True), _org_id(("assessment_id", 1))],
    "ma_participants": [_org_id(("id", 1), unique=True), _org_id(("assessment_id", 1), ("group_id", 1)), _token("token")],
    "ma_scores": [_org_id(("assessment_id", 1), ("topic_id", 1), ("kind", 1), ("rater", 1)), _org_id(("rater", 1)), _org_id(("topic_id", 1)),
                  _org_id(("group_id", 1))],
    "ma_iros": [_org_id(("id", 1), unique=True), _org_id(("assessment_id", 1)), _org_id(("topic_id", 1)), _org_id(("attachments.id", 1))],
    "ma_iro_scores": [_org_id(("assessment_id", 1), ("rater", 1)), _org_id(("rater", 1))],
    "ma_scopes": [_org_id(("fy", 1), ("status", 1)), _org_id(("assessment_id", 1), ("status", 1)), _org_id(("overrides.id", 1))],
    "ma_versions": [_org_id(("id", 1), unique=True), _org_id(("assessment_id", 1), ("created_at", -1))],
    "ma_audit": [_org_id(("at", -1)), _org_id(("entity", 1), ("entity_id", 1), ("at", -1))],
    "ma_settings": [_org_id(unique=True)],
    "ma_topic_suggestions": [_org_id(("id", 1), unique=True), _org_id(("assessment_id", 1), ("participant_id", 1), ("status", 1))],
    "ai_documents": [_org_id(("id", 1), unique=True), _org_id(("feature", 1), ("updated_at", -1)), _org_id(("sha256", 1))],
    "ai_passages": [_org_id(("doc_id", 1), ("page", 1)), _org_id(("id", 1))],
    "ai_audit": [_org_id(("at", -1)), _org_id(("entity", 1), ("entity_id", 1), ("at", -1))],
    "pilot_aliases": [_org_id(("alias", 1), unique=True)],
    "pilot_answers": [_org_id(("id", 1), unique=True), _org_id(("created_by", 1), ("created_at", -1))],
    "peers_companies": [_org_id(("id", 1), unique=True), _org_id(("fy", 1))],
    "peers_briefings": [_org_id(("fy", 1), unique=True)],
}
ADDON_COLLECTIONS = list(ADDON_INDEXES)


async def ensure_indexes(db: AsyncIOMotorDatabase):
    """Create all required indexes. Idempotent."""

    index_specs = {
        # Auth
        "users": [
            ([("email", 1)], {"unique": True}),
            ([("organization_id", 1)], {}),
        ],

        # Evidence duplicate lookup (org + content hash + category scope)
        "uploaded_files": [
            ([("organization_id", 1), ("sha256_hash", 1), ("evidence_scope", 1)], {}),
        ],
        "report_evidence": [
            ([("organization_id", 1), ("framework", 1), ("question_key", 1)], {}),
            ([("organization_id", 1), ("file_id", 1)], {}),
        ],

        # Organizations
        "organizations": [
            ([("id", 1)], {"unique": True}),
        ],

        # Facilities
        "facilities": [
            ([("id", 1)], {"unique": True}),
            ([("organization_id", 1)], {}),
        ],

        # Emission Records (most queried collection)
        "emission_records": [
            ([("organization_id", 1), ("scope", 1), ("reporting_period", 1)], {}),
            ([("facility_id", 1), ("scope", 1), ("reporting_period", 1)], {}),
            ([("facility_id", 1), ("reporting_period", 1)], {}),
            ([("id", 1)], {}),
            ([("supplier_relationship_id", 1), ("source", 1), ("reporting_period", 1)], {}),
            ([("submission_batch_id", 1)], {}),
        ],

        # ESG Targets
        "esg_targets": [
            ([("id", 1)], {"unique": True}),
            ([("organization_id", 1), ("section", 1), ("status", 1)], {}),
        ],

        # KPI Definitions
        "esg_kpi_definitions": [
            ([("id", 1)], {"unique": True}),
            ([("section", 1), ("status", 1)], {}),
            ([("metric_code", 1)], {}),
        ],

        "brsr_kpi_import_proposals": [
            ([('id', 1)], {"unique": True}),
            ([('org_id', 1), ('reporting_period', 1), ('mapping_id', 1)], {"unique": True}),
            ([('org_id', 1), ('reporting_period', 1), ('status', 1)], {}),
        ],

        "kpi_framework_mappings": [
            ([('id', 1)], {"unique": True}),
            ([('kpi_id', 1), ('framework', 1), ('reference', 1)], {"name": "kpi_framework_reference_lookup"}),
            ([('kpi_id', 1), ('framework', 1), ('question_key', 1), ('answer_path', 1)], {
                "name": "unique_active_kpi_framework_destination",
                "unique": True,
                "partialFilterExpression": {
                    "is_active": True,
                    "question_key": {"$type": "string"},
                    "answer_path": {"$type": "string"},
                },
            }),
        ],

        # Production Quantities
        "production_quantities": [
            ([("organization_id", 1), ("facility_id", 1), ("reporting_period", 1)], {}),
        ],

        # Organization Financials
        "organization_financials": [
            ([("org_id", 1), ("reporting_year", 1)], {}),
        ],

        # ESG Records (environment, social, governance)
        "environment_records": [
            ([("organization_id", 1), ("category", 1), ("subcategory", 1)], {}),
            ([("org_id", 1), ("category", 1)], {}),
            ([("org_id", 1), ("facility_id", 1)], {}),
        ],
        "social_records": [
            ([("organization_id", 1), ("category", 1)], {}),
            ([("org_id", 1), ("facility_id", 1)], {}),
        ],
        "governance_records": [
            ([("organization_id", 1), ("category", 1)], {}),
            ([("org_id", 1), ("facility_id", 1)], {}),
        ],
        "sinks": [
            ([("organization_id", 1), ("facility_id", 1)], {}),
        ],

        # Base Year Emissions
        "base_year_emissions": [
            ([("organization_id", 1), ("scope_group", 1)], {}),
        ],

        # Emission History
        "emission_history": [
            ([("emission_id", 1)], {}),
            ([("organization_id", 1)], {}),
        ],

        # Approval Workflow
        "approval_requests": [
            ([("organization_id", 1), ("status", 1)], {}),
        ],

        # ESG Assignments
        "esg_assignments": [
            ([("organization_id", 1), ("status", 1)], {}),
            ([("assigned_to", 1)], {}),
        ],

        # Audit Logs
        "audit_logs": [
            ([("organization_id", 1), ("created_at", -1)], {}),
        ],

        # Notifications
        "notifications": [
            ([("user_id", 1), ("organization_id", 1), ("read", 1), ("created_at", -1)], {}),
        ],

        # SBTi Targets
        "sbti_targets": [
            ([("organization_id", 1), ("term_type", 1)], {}),
        ],
        "supplier_question_evidence": [
            ([("customer_org_id", 1), ("supplier_relationship_id", 1), ("questionnaire_id", 1), ("reporting_period", 1), ("sha256_hash", 1)], {}),
            ([("customer_org_id", 1), ("supplier_relationship_id", 1), ("questionnaire_id", 1), ("reporting_period", 1), ("normalized_filename", 1)], {}),
        ],

        # Supplier relationships (ranking, review-list, dashboard aggregations)
        "supplier_relationships": [
            ([("id", 1)], {}),
            ([("customer_org_id", 1), ("is_active", 1)], {}),
            ([("customer_org_id", 1), ("is_active", 1), ("reporting_period", 1)], {}),
            ([("supplier_org_id", 1)], {}),
        ],

        # Supplier questionnaires (assignment + review eligibility reads)
        "supplier_questionnaires": [
            ([("id", 1)], {}),
            ([("organization_id", 1), ("is_active", 1)], {}),
        ],

        # Supplier questions (per-questionnaire question loads)
        "supplier_questions": [
            ([("id", 1)], {}),
            ([("questionnaire_id", 1), ("is_active", 1)], {}),
        ],

        # Supplier questionnaire responses (review list, clarification, scoring)
        "supplier_questionnaire_responses": [
            ([("supplier_relationship_id", 1), ("questionnaire_id", 1), ("reporting_period", 1)], {}),
            ([("questionnaire_id", 1), ("is_current", 1), ("status", 1)], {}),
            ([("supplier_relationship_id", 1), ("reporting_period", 1), ("status", 1)], {}),
        ],

        # Supplier revenue submissions (completion + ranking reads)
        "supplier_revenue_submissions": [
            ([("supplier_relationship_id", 1), ("reporting_period", 1)], {}),
            ([("supplier_relationship_id", 1), ("reporting_period", 1), ("status", 1), ("is_current", 1)], {}),
            ([("customer_org_id", 1), ("reporting_period", 1)], {}),
        ],

        # Supplier question banks (bank lookups by id)
        "supplier_question_banks": [
            ([("id", 1)], {}),
        ],

        # Category frequency configs (org + global lookups)
        "category_frequency_configs": [
            ([("org_id", 1), ("category", 1), ("subcategory", 1)], {}),
            ([("category", 1), ("subcategory", 1)], {}),
        ],

        # One response per org/question/period/framework so parallel KPI syncs cannot create duplicates
        "organization_esg_responses": [
            ([("org_id", 1), ("question_key", 1), ("reporting_year", 1), ("framework", 1)], {"unique": True}),
        ],

        # Immutable BRSR report versions (one per org/period/version)
        "brsr_report_versions": [
            ([("org_id", 1), ("reporting_period", 1), ("version", 1)], {"unique": True}),
        ],
        "brsr_report_version_counters": [
            ([("org_id", 1), ("reporting_period", 1)], {"unique": True}),
        ],

        # Append-only audit trail (version history reads + idempotent system writes)
        "question_audit_log": [
            ([("organization_id", 1), ("reporting_period", 1), ("question_key", 1), ("timestamp", -1)], {}),
            ([("idempotency_key", 1)], {"unique": True, "sparse": True}),
        ],

        # Bulk upload jobs / staging / errors (job-scoped reads)
        "bulk_upload_jobs": [
            ([("id", 1)], {}),
            ([("organization_id", 1)], {}),
        ],
        "bulk_upload_pending_records": [
            ([("job_id", 1)], {}),
        ],
        "bulk_upload_errors": [
            ([("job_id", 1)], {}),
        ],
        "kpi_source_decisions": [
            ([("organization_id", 1), ("framework", 1), ("reporting_period", 1), ("question_key", 1)], {"unique": True}),
        ],
        **ADDON_INDEXES,
    }

    existing = set(await db.list_collection_names())
    for name in ADDON_COLLECTIONS:
        if name not in existing:
            try:
                await db.create_collection(name)
            except Exception as e:
                logger.warning(f"Collection creation failed for {name}: {e}")

    total = 0
    for collection_name, indexes in index_specs.items():
        for keys, options in indexes:
            try:
                await db[collection_name].create_index(keys, **options)
                total += 1
            except Exception as e:
                logger.warning(f"Index creation failed for {collection_name}: {e}")

    logger.info(f"Ensured {total} indexes across {len(index_specs)} collections")
