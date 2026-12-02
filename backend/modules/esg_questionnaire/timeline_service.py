"""Read-only, reporting-year-safe timeline resolver for BRSR and GRI responses."""
from datetime import datetime, timezone
from typing import Any

import re

from shared.database.mongo import db
from .timeline_contracts import QuestionResponseTimeline, QuestionTimelineEvent, TimelineActor, TimelineEvidenceState


AUTO_APPROVED_MARKER = "approved at that level"


class QuestionResponseTimelineService:
    """Normalizes existing questionnaire data sources without creating or migrating data."""

    SUPPORTED_FRAMEWORKS = {"BRSR", "GRI"}
    MULTI_YEAR_QUESTIONS = {"brsr_a_turnover_rate"}

    @staticmethod
    def _previous_year(reporting_year: str) -> str | None:
        match = re.search(r"(\d{4})-(\d{4})", reporting_year or "")
        return f"FY {int(match[1]) - 1}-{int(match[1])}" if match else None

    @staticmethod
    def _actor(name: Any = None, email: Any = None) -> TimelineActor | None:
        if not name and not email:
            return None
        return TimelineActor(name=name or None, email=email or None)

    @staticmethod
    def _timestamp(value: Any) -> str | None:
        if isinstance(value, datetime):
            value = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
            return value.isoformat()
        return value

    @classmethod
    def build_timeline(
        cls,
        *,
        framework: str,
        question_key: str,
        reporting_year: str,
        current_response: dict | None,
        submissions: list[dict],
        audit_events: list[dict],
        approval_requests: list[dict],
        version_events: list[dict],
        excluded_unscoped_events: int = 0,
        evidence_events: list[dict] | None = None,
        omission_events: list[dict] | None = None,
    ) -> QuestionResponseTimeline:
        events: list[QuestionTimelineEvent] = []
        from modules.esg_questionnaire.gri_omissions import REASONS
        omission_types = {"omitted": "OMISSION_ADDED", "updated": "OMISSION_CHANGED", "removed": "OMISSION_REMOVED", "requested": "OMISSION_REQUESTED", "request_rejected": "OMISSION_REQUEST_REJECTED"}
        for entry in omission_events or []:
            reason = REASONS.get(entry.get("reason"), entry.get("reason"))
            action, request_type = entry.get("action"), entry.get("request_type")
            if action == "requested":
                event_type = {"remove": "OMISSION_REPORT_REQUESTED", "edit": "OMISSION_CHANGE_REQUESTED"}.get(request_type, "OMISSION_REQUESTED")
            elif action == "removed" and entry.get("via_request"):
                event_type = "OMISSION_REPORTING_ACCEPTED"
            elif action == "level_approved":
                event_type = "OMISSION_LEVEL_APPROVED"
            else:
                event_type = omission_types.get(action, "OMISSION_UPDATED")
            events.append(QuestionTimelineEvent(
                event_type=event_type,
                timestamp=cls._timestamp(entry.get("at")),
                requester=cls._actor(entry.get("by"), None),
                final_value=(f"Approved at Level {entry.get('level')}" if action == "level_approved" else None) or ((f"{reason}: {entry.get('justification')}" if reason and entry.get("justification") else "")
                             + (f"\nAnswer removed: {entry['removed_text']}" if entry.get("removed_text") else "")) or None,
                rejection_reason=entry.get("rejection_reason"),
                source="gri_omissions",
            ))
        evidence_types = {"added": "EVIDENCE_ADDED", "reused": "EVIDENCE_LINKED", "removed": "EVIDENCE_REMOVED", "remove_requested": "EVIDENCE_REMOVAL_PROPOSED", "discarded": "EVIDENCE_DISCARDED", "restored": "EVIDENCE_RESTORED", "approved": "EVIDENCE_APPROVED"}
        for entry in evidence_events or []:
            events.append(QuestionTimelineEvent(
                event_type=evidence_types.get(entry.get("action"), "EVIDENCE_UPDATED"),
                timestamp=cls._timestamp(entry.get("performed_at")),
                requester=cls._actor(entry.get("performed_by_name"), None),
                source="report_evidence_history",
                evidence_filename=entry.get("filename"),
            ))
        by_id = {submission.get("id"): submission for submission in submissions}
        approver_submissions = {
            request.get("_submission_id") for request in approval_requests
            if any(AUTO_APPROVED_MARKER in (step.get("comment") or "") for step in request.get("steps_completed") or [])
        }
        for submission in submissions:
            if submission.get("id") in approver_submissions:
                continue
            events.append(QuestionTimelineEvent(
                event_type="SUBMITTED",
                timestamp=cls._timestamp(submission.get("submitted_at") or submission.get("created_at")),
                requester=cls._actor(submission.get("submitted_by_user_name"), submission.get("submitted_by_user_email")),
                submitted_value=submission.get("previous_value"),
                final_value=submission.get("submitted_value", submission.get("value")),
                source="esg_response_submissions",
                evidence_state=TimelineEvidenceState.FOUND,
            ))

        for audit in audit_events:
            detail = audit.get("change_details") or {}
            action = audit.get("action")
            requester = cls._actor(detail.get("submitted_by"), None)
            approver_data = audit.get("performed_by") or {}
            approver = cls._actor(approver_data.get("name"), approver_data.get("email"))
            if action in {"submission_approved", "approved"}:
                events.append(QuestionTimelineEvent(
                    event_type="APPROVED",
                    timestamp=cls._timestamp(audit.get("timestamp")),
                    requester=requester,
                    approver=approver,
                    submitted_value=detail.get("old_value"),
                    final_value=detail.get("final_value", detail.get("new_value")),
                    approver_edited=bool(detail.get("was_merged")),
                    source="question_audit_log",
                ))
            elif action in {"submission_rejected", "rejected"}:
                events.append(QuestionTimelineEvent(
                    event_type="REJECTED",
                    timestamp=cls._timestamp(audit.get("timestamp")),
                    requester=requester,
                    approver=approver,
                    rejection_reason=detail.get("rejection_reason") or audit.get("rejection_reason"),
                    source="question_audit_log",
                    evidence_state=TimelineEvidenceState.FOUND_PARTIAL if detail.get("submitted_by") is None else TimelineEvidenceState.FOUND,
                ))
            elif action == "kpi_override_reverted":
                events.append(QuestionTimelineEvent(
                    event_type="KPI_OVERRIDE_REVERTED",
                    timestamp=cls._timestamp(audit.get("timestamp")),
                    requester=cls._actor(approver_data.get("name"), approver_data.get("email")),
                    submitted_value=detail.get("old_value"),
                    final_value=detail.get("new_value"),
                    source="question_audit_log",
                ))
            elif action == "framework_linked":
                events.append(QuestionTimelineEvent(
                    event_type="FRAMEWORK_LINKED",
                    timestamp=cls._timestamp(audit.get("timestamp")),
                    requester=cls._actor(approver_data.get("name"), approver_data.get("email")),
                    submitted_value=detail.get("old_value"),
                    final_value=detail.get("new_value"),
                    source="question_audit_log",
                ))
            elif action == "org_profile_synced":
                events.append(QuestionTimelineEvent(
                    event_type="ORG_PROFILE_SYNCED",
                    timestamp=cls._timestamp(audit.get("timestamp")),
                    requester=cls._actor(approver_data.get("name"), None),
                    submitted_value=detail.get("old_value"),
                    final_value=detail.get("new_value"),
                    source="question_audit_log",
                ))
            elif action == "kpi_synced":
                events.append(QuestionTimelineEvent(
                    event_type="KPI_SYNCED",
                    timestamp=cls._timestamp(audit.get("timestamp")),
                    requester=cls._actor(approver_data.get("name"), None),
                    submitted_value=detail.get("old_value"),
                    final_value=detail.get("new_value"),
                    source="question_audit_log",
                ))
            elif action in {"created", "updated"}:
                actor = cls._actor(approver_data.get("name"), approver_data.get("email"))
                events.append(QuestionTimelineEvent(
                    event_type="CREATED" if action == "created" else "UPDATED",
                    timestamp=cls._timestamp(audit.get("timestamp")),
                    requester=actor,
                    submitted_value=detail.get("old_value"),
                    final_value=detail.get("new_value"),
                    source="question_audit_log",
                ))

        def _parse(ts):
            try:
                return datetime.fromisoformat(str(ts).replace("Z", "+00:00"))
            except ValueError:
                return None

        for request in approval_requests:
            total = request.get("total_levels") or 1
            if total < 2:
                continue
            submitter = cls._actor(request.get("submitted_by_name"), request.get("submitted_by_email"))
            edits = {e.get("level"): e for e in request.get("approver_edits") or []}
            for step in request.get("steps_completed") or []:
                if step.get("action") == "approve" and (step.get("level") or 1) < total:
                    edit = edits.get(step.get("level"))
                    if AUTO_APPROVED_MARKER in (step.get("comment") or ""):
                        proposal = by_id.get(request.get("_submission_id"))
                        if proposal:
                            events.append(QuestionTimelineEvent(
                                event_type="APPROVER_SUBMITTED", timestamp=cls._timestamp(step.get("timestamp")),
                                requester=cls._actor(step.get("actor_name"), step.get("actor_email")),
                                level=step.get("level"), total_levels=total, source="approval_requests",
                                submitted_value=proposal.get("previous_value"),
                                final_value=proposal.get("submitted_value", proposal.get("value")),
                            ))
                        continue
                    events.append(QuestionTimelineEvent(
                        event_type="LEVEL_APPROVED", timestamp=cls._timestamp(step.get("timestamp")),
                        requester=submitter, approver=cls._actor(step.get("actor_name"), step.get("actor_email")),
                        level=step.get("level"), total_levels=total, source="approval_requests",
                        submitted_value=edit.get("old_value") if edit else None,
                        final_value=edit.get("new_value") if edit else None,
                        approver_edited=bool(edit),
                    ))
            resolved = _parse(request.get("resolved_at"))
            for event in events:
                stamp = _parse(event.timestamp)
                if event.event_type == "APPROVED" and resolved and stamp and abs((stamp - resolved).total_seconds()) < 120:
                    event.level, event.total_levels = total, total

        # Versions are included ONLY as fallback when no audit event covers the same action.
        # Audit events are richer (have actor, values), so they take precedence.
        audit_event_types = {e.event_type for e in events}
        for version in version_events:
            snapshot = version.get("snapshot") or {}
            version_year = version.get("reporting_year") or snapshot.get("reporting_year")
            if version_year != reporting_year:
                continue
            vtype = str(version.get("change_type", "VERSION")).upper()
            # Skip if audit already covers this event type
            if vtype in audit_event_types:
                continue
            events.append(QuestionTimelineEvent(
                event_type=vtype,
                timestamp=cls._timestamp(version.get("created_at")),
                source="esg_responses_versions",
                evidence_state=TimelineEvidenceState.FOUND_PARTIAL,
            ))

        events.sort(key=lambda event: event.timestamp or "", reverse=True)
        sources = []
        for source, rows in (("organization_esg_responses", [current_response] if current_response else []), ("esg_response_submissions", submissions), ("question_audit_log", audit_events), ("approval_requests", approval_requests), ("esg_responses_versions", version_events), ("report_evidence_history", evidence_events or []), ("gri_omissions", omission_events or [])):
            if rows:
                sources.append(source)
        state = TimelineEvidenceState.NOT_FOUND if not events and not current_response else (
            TimelineEvidenceState.FOUND_PARTIAL if excluded_unscoped_events else TimelineEvidenceState.FOUND
        )
        return QuestionResponseTimeline(
            framework=framework,
            question_key=question_key,
            reporting_year=reporting_year,
            evidence_state=state,
            current_response=current_response or {},
            events=events,
            sources_used=sources,
            excluded_unscoped_events=excluded_unscoped_events,
        )

    async def get_timeline(self, organization_id: str, framework: str, question_key: str, reporting_year: str) -> QuestionResponseTimeline:
        normalized_framework = framework.upper()
        if normalized_framework not in self.SUPPORTED_FRAMEWORKS:
            raise ValueError("Only BRSR and GRI timelines are supported")
        current_response = await db.organization_esg_responses.find_one(
            {"$or": [{"org_id": organization_id}, {"organization_id": organization_id}], "framework": {"$regex": f"^{normalized_framework}$", "$options": "i"}, "question_key": question_key, "reporting_year": reporting_year},
            {"_id": 0},
        )
        submissions = await db.esg_response_submissions.find(
            {"organization_id": organization_id, "framework": {"$regex": f"^{normalized_framework}$", "$options": "i"}, "question_key": question_key, "reporting_period": reporting_year},
            {"_id": 0},
        ).to_list(100)
        audit_events = await db.question_audit_log.find(
            {"$and": [
                {"$or": [{"organization_id": organization_id}, {"org_id": organization_id}]},
                {"question_key": question_key},
                {"$or": [{"reporting_period": reporting_year}, {"reporting_year": reporting_year}]},
            ]},
            {"_id": 0},
        ).to_list(100)
        approval_requests = await db.approval_requests.find(
            {"organization_id": organization_id, "entity_type": "esg_response", "entity_id": question_key, "framework": {"$regex": f"^{normalized_framework}$", "$options": "i"}, "entity_snapshot.reporting_year": reporting_year},
            {"_id": 0},
        ).to_list(100)
        version_events = await db.esg_responses_versions.find(
            {"record_id": question_key},
            {"_id": 0},
        ).to_list(100)
        evidence_events = await db.report_evidence_history.find(
            {"organization_id": organization_id, "framework": normalized_framework.lower(), "question_key": question_key, "reporting_period": reporting_year},
            {"_id": 0},
        ).to_list(200)
        omission_events = []
        if normalized_framework.lower() == "gri":
            from modules.esg_questionnaire.gri_omissions import disclosure_of
            disclosure_id = await disclosure_of(question_key)
            omission_doc = disclosure_id and await db.gri_omissions.find_one(
                {"organization_id": organization_id, "reporting_period": reporting_year, "disclosure_id": disclosure_id}, {"_id": 0, "history": 1})
            omission_events = []
            for entry in (omission_doc or {}).get("history") or []:
                removed = [r["value"] for r in entry.get("removed_answers") or []
                           if r["question_key"] == question_key or r["question_key"].startswith(question_key + "_")]
                omission_events.append({**entry, "removed_text": "; ".join(removed)})
        unscoped_approval_events = await db.approval_history.count_documents(
            {"organization_id": organization_id, "entity_type": "esg_response", "entity_id": question_key, "reporting_year": {"$exists": False}}
        )
        timeline = self.build_timeline(
            framework=normalized_framework,
            question_key=question_key,
            reporting_year=reporting_year,
            current_response=current_response,
            submissions=submissions,
            audit_events=audit_events,
            approval_requests=approval_requests,
            version_events=version_events,
            excluded_unscoped_events=unscoped_approval_events,
            evidence_events=evidence_events,
            omission_events=omission_events,
        )
        if question_key in self.MULTI_YEAR_QUESTIONS:
            await self._add_earlier_year_events(timeline, organization_id, normalized_framework, question_key, reporting_year)
        return timeline

    async def _add_earlier_year_events(self, timeline: QuestionResponseTimeline, organization_id: str, framework: str, question_key: str, reporting_year: str) -> None:
        """Questions saved as separate rows per year also show the previous two years' changes, labelled by year."""
        previous = self._previous_year(reporting_year)
        prior = self._previous_year(previous) if previous else None
        for label, period in (("Previous FY", previous), ("Prior FY", prior)):
            if not period:
                continue
            audit_events = await db.question_audit_log.find(
                {"$and": [
                    {"$or": [{"organization_id": organization_id}, {"org_id": organization_id}]},
                    {"question_key": question_key},
                    {"$or": [{"reporting_period": period}, {"reporting_year": period}]},
                ]},
                {"_id": 0},
            ).to_list(100)
            earlier = self.build_timeline(
                framework=framework, question_key=question_key, reporting_year=period, current_response=None,
                submissions=[], audit_events=audit_events, approval_requests=[], version_events=[],
            )
            user_ids = {(a.get("performed_by") or {}).get("user_id") for a in audit_events if not (a.get("performed_by") or {}).get("name")} - {None}
            users = {u["id"]: u async for u in db.users.find({"id": {"$in": list(user_ids)}}, {"_id": 0, "id": 1, "full_name": 1, "name": 1, "email": 1})}
            names = {uid: self._actor(u.get("full_name") or u.get("name"), u.get("email")) for uid, u in users.items()}
            by_stamp = {self._timestamp(a.get("timestamp")): (a.get("performed_by") or {}).get("user_id") for a in audit_events}
            period_label = f"{label} ({period.replace('FY ', '')})"
            for event in earlier.events:
                event.period_label = period_label
                if not event.requester:
                    event.requester = names.get(by_stamp.get(event.timestamp))
                for field in ("submitted_value", "final_value"):
                    value = getattr(event, field)
                    if isinstance(value, dict) and "current_fy" in value:
                        setattr(event, field, {period_label if k == "current_fy" else k: v for k, v in value.items()})
            timeline.events.extend(earlier.events)
            if earlier.events and "question_audit_log" not in timeline.sources_used:
                timeline.sources_used.append("question_audit_log")
        timeline.events.sort(key=lambda event: event.timestamp or "", reverse=True)


question_response_timeline_service = QuestionResponseTimelineService()