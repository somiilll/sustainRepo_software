"""Expanded-panel data for a BRSR/GRI section: questions, assignment and approvers, activity."""
from modules.kpi_source import service as kpi_source
from modules.approval_workflow.approver_chain import normalize_chain
import re
from collections import Counter
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from shared.database.mongo import db
from .models import TrackingFilter
from .service import tracking_service


def _iso(value: Any) -> Optional[str]:
    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError:
            return value or None
    if isinstance(value, datetime):
        return (value if value.tzinfo else value.replace(tzinfo=timezone.utc)).isoformat()
    return None


def _question_status(item: Any) -> str:
    approval = item.approval_status
    if approval in ("pending_approval", "pending"):
        return "pending_approval"
    if approval in ("approved", "rejected"):
        return approval
    if item.progress_status:
        return item.progress_status
    if item.is_completed:
        return "completed"
    return "overdue" if item.is_overdue else "pending"


def _approvers_changed(previous: Dict[str, Any], new: Dict[str, Any]) -> bool:
    return any(k in new and k in previous and new[k] != previous[k] for k in ("approver_id", "approval_chain"))


def _chain(item: Any) -> List[str]:
    return normalize_chain({"approval_chain": item.approval_chain, "approver_id": item.approver_id})


def _question_summary(names: List[str]) -> str:
    names = [n for n in names if n]
    if len(names) <= 2:
        return " and ".join(f"'{n}'" for n in names) or "a question"
    return f"{len(names)} questions ('{names[0]}', '{names[1]}' and {len(names) - 2} more)"


async def _names(user_ids: List[str]) -> Dict[str, Dict[str, str]]:
    ids = [i for i in set(user_ids) if i]
    users = await db.users.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "full_name": 1, "name": 1, "email": 1}).to_list(300)
    return {u["id"]: {"id": u["id"], "name": u.get("full_name") or u.get("name") or u.get("email") or "User", "email": u.get("email", "")} for u in users}


async def get_section_detail(org_id: str, domain: str, framework_id: str, section_id: str, reporting_period: str) -> Dict[str, Any]:
    _, items = await tracking_service.get_section_disclosures(
        organization_id=org_id, domain=domain, framework_id=framework_id, section_id=section_id,
        reporting_period=reporting_period, filters=TrackingFilter())
    label = {i.question_key: i.disclosure_name for i in items}
    keys = list(label)
    assignment_ids = list({i.assignment_id for i in items if i.assignment_id})

    assignee_rows = await db.esg_assignment_assignees.find(
        {"assignment_id": {"$in": assignment_ids}, "$or": [{"removed_at": None}, {"removed_at": {"$exists": False}}]},
        {"_id": 0, "user_id": 1, "assignment_id": 1, "assigned_at": 1}).to_list(2000)
    assignments = await db.esg_assignments.find({"id": {"$in": assignment_ids}}, {"_id": 0}).to_list(2000)
    history = await db.esg_assignment_history.find({"assignment_id": {"$in": assignment_ids}}, {"_id": 0}).sort("created_at", -1).to_list(200)
    chains = [_chain(i) for i in items if i.requires_approval]
    levels = max((len(c) for c in chains), default=0)
    level_ids = [[c[n] for c in chains if len(c) > n] for n in range(levels)]
    names = await _names([r["user_id"] for r in assignee_rows] + [u for lvl in level_ids for u in lvl]
                         + [a.get("created_by_user_id") for a in assignments] + [h.get("changed_by_user_id") for h in history]
                         + [i for h in history for i in ((h.get("new_value") or {}).get("user_ids") or []) + ((h.get("previous_value") or {}).get("user_ids") or [])])
    person = lambda uid: names.get(uid, {"id": uid, "name": "User", "email": ""})
    who = lambda uid, fallback="Someone": names.get(uid, {}).get("name") or fallback

    rows_by_assignment: Dict[str, List[Dict[str, Any]]] = {}
    for row in assignee_rows:
        rows_by_assignment.setdefault(row["assignment_id"], []).append(row)

    def owner_of(item: Any) -> Optional[Dict[str, Any]]:
        row = next(iter(rows_by_assignment.get(item.assignment_id, [])), None)
        return {**person(row["user_id"]), "since": _iso(row.get("assigned_at"))} if row else None

    questions = [{
        "question_key": i.question_key, "name": i.disclosure_name, "status": _question_status(i),
        "assigned": i.is_assigned, "due_date": _iso(i.due_date), "updated_at": _iso(i.last_response_updated_at),
        "owner": owner_of(i), "approvers": [person(uid) for uid in _chain(i)] if i.requires_approval else [],
        "disclosure": i.model_dump(mode="json"),
    } for i in items]
    kpi_fed = {c["question_key"]: c for c in await kpi_source.check(org_id, framework_id, [q["question_key"] for q in questions], reporting_period)}
    for question in questions:
        question["kpi_source"] = kpi_fed.get(question["question_key"])

    ref = next((a for a in assignments), {})
    assignment = {
        "requires_approval": any(i.requires_approval for i in items),
        "assignees": [person(uid) for uid in dict.fromkeys(r["user_id"] for r in assignee_rows)],
        "approver_levels": [{"level": n + 1, "users": [person(uid) for uid in dict.fromkeys(ids)]} for n, ids in enumerate(level_ids)],
        "frequency": ref.get("filling_frequency"), "due_date": _iso(ref.get("due_date")),
        "assigned_questions": sum(1 for i in items if i.is_assigned), "total_questions": len(items),
        "reminder_rules": ref.get("reminder_rules") or [], "escalation": ref.get("escalation") or "none",
        "form": {
            "assigned_user_ids": list(dict.fromkeys(r["user_id"] for r in assignee_rows)),
            "due_date": (_iso(ref.get("due_date")) or "")[:10],
            "filling_frequency": ref.get("filling_frequency") or "",
            "reminder_enabled": bool(ref.get("reminder_enabled")),
            "reminder_frequency": ref.get("reminder_frequency") or "",
            "requires_approval": any(i.requires_approval for i in items),
            "approval_chain": [uid for ids in [max(chains, key=len, default=[])] for uid in ids],
        },
    }

    activity: List[Dict[str, Any]] = []
    by_group: Dict[Any, List[str]] = {}
    assignment_label = {a["id"]: label.get(a.get("entity_id"), "") for a in assignments}
    for a in assignments:
        by_group.setdefault((a.get("created_by_user_id"), str(a.get("created_at"))[:16]), []).append(assignment_label[a["id"]])
    seen = set()
    for a in sorted(assignments, key=lambda x: str(x.get("created_at"))):
        group = (a.get("created_by_user_id"), str(a.get("created_at"))[:16])
        if group in seen:
            continue
        seen.add(group)
        creator = who(a.get("created_by_user_id"))
        people = [who(r["user_id"]) for r in assignee_rows if r["assignment_id"] == a["id"]]
        chain = [who(c if isinstance(c, str) else (c or {}).get("approver_id")) for c in (a.get("approval_chain") or [])]
        text = f"{creator} assigned {_question_summary(by_group[group])}"
        if people:
            text += f" to {', '.join(people)}"
        if a.get("requires_approval") and chain:
            text += ", approvers: " + " → ".join(chain)
        activity.append({"at": _iso(a.get("created_at")), "kind": "assign", "actor": creator, "title": text})
    for h in history:
        actor, new_value = who(h.get("changed_by_user_id")), h.get("new_value") or {}
        on = f" on '{assignment_label[h['assignment_id']]}'" if assignment_label.get(h.get("assignment_id")) else ""
        if h.get("action") == "assignees_added" and new_value.get("user_ids"):
            text = f"{actor} added {', '.join(who(i) for i in new_value['user_ids'])} for data entry{on}"
        elif h.get("action") == "assignees_removed" and (h.get("previous_value") or {}).get("user_ids"):
            text = f"{actor} removed {', '.join(who(i) for i in h['previous_value']['user_ids'])} from data entry{on}"
        elif h.get("action") == "version_updated" and _approvers_changed(h.get("previous_value") or {}, new_value):
            ids = lambda v: [c if isinstance(c, str) else (c or {}).get("approver_id") for c in (v.get("approval_chain") or [v.get("approver_id")]) if c]
            show = lambda v: " → ".join(who(i) for i in ids(v)) or "none"
            text = f"{actor} changed approvers{on} from {show(h.get('previous_value') or {})} to {show(new_value)}"
        else:
            continue
        activity.append({"at": _iso(h.get("created_at")), "kind": "update", "actor": actor, "title": text})
    unique = {(e["title"], (e["at"] or "")[:19]): e for e in activity}
    activity = sorted(unique.values(), key=lambda e: e["at"] or "", reverse=True)
    return {"questions": questions, "assignment": assignment, "activity": activity[:100]}


async def save_section_notification_settings(
    org_id: str, domain: str, framework_id: str, section_id: str, reporting_period: str,
    reminder_rules: List[str], escalation: str,
) -> int:
    """Store reminder / escalation choices on every assignment covering the section's questions."""
    from modules.esg_records.tracker_detail_service import ESCALATIONS, REMINDER_RULES
    if escalation not in ESCALATIONS or any(r not in REMINDER_RULES for r in reminder_rules):
        raise ValueError("Invalid reminder or escalation option")
    _, items = await tracking_service.get_section_disclosures(
        organization_id=org_id, domain=domain, framework_id=framework_id, section_id=section_id,
        reporting_period=reporting_period, filters=TrackingFilter())
    assignment_ids = list({i.assignment_id for i in items if i.assignment_id})
    if not assignment_ids:
        return 0
    result = await db.esg_assignments.update_many(
        {"organization_id": org_id, "id": {"$in": assignment_ids}},
        {"$set": {"reminder_rules": [r for r in REMINDER_RULES if r in reminder_rules], "escalation": escalation,
                  "updated_at": datetime.now(timezone.utc)}})
    return result.matched_count


async def _questions_with_unanswered_parts(org_id: str, reporting_period: str, question_keys: List[str]) -> set:
    """Questions made of sub-parts where at least one sub-part has no answer yet."""
    if not question_keys:
        return set()
    configs = await db.esg_question_configs.find(
        {"question_key": {"$in": question_keys}, "sub_questions.0": {"$exists": True}}, {"_id": 0, "question_key": 1, "sub_questions.sub_key": 1}).to_list(500)
    wanted = {f"{c['question_key']}_{sub['sub_key']}": c["question_key"] for c in configs for sub in c["sub_questions"]}
    answered = {r["question_key"] for r in await db.organization_esg_responses.find(
        {"org_id": org_id, "reporting_year": reporting_period, "question_key": {"$in": list(wanted)}, "value": {"$nin": [None, "", [], {}]}},
        {"_id": 0, "question_key": 1}).to_list(5000)}
    return {parent for key, parent in wanted.items() if key not in answered}


async def send_section_reminders(
    org_id: str, domain: str, framework_id: str, section_id: str, reporting_period: str, sender_name: str,
    question_key: Optional[str] = None,
) -> Dict[str, int]:
    """Remind assignees about questions awaiting entry and approvers about questions awaiting approval (email + in-app)."""
    import html
    import os
    from shared.helpers.email import send_email
    from shared.notifications import create_notification

    _, items = await tracking_service.get_section_disclosures(
        organization_id=org_id, domain=domain, framework_id=framework_id, section_id=section_id,
        reporting_period=reporting_period, filters=TrackingFilter())
    assigned = [i for i in items if i.is_assigned and (not question_key or i.question_key == question_key)]
    assignment_ids = list({i.assignment_id for i in assigned if i.assignment_id})
    assignee_rows = await db.esg_assignment_assignees.find(
        {"assignment_id": {"$in": assignment_ids}, "$or": [{"removed_at": None}, {"removed_at": {"$exists": False}}]},
        {"_id": 0, "user_id": 1, "assignment_id": 1}).to_list(2000)
    assignees_by_assignment: Dict[str, List[str]] = {}
    for row in assignee_rows:
        assignees_by_assignment.setdefault(row["assignment_id"], []).append(row["user_id"])
    awaiting_approval = [i for i in assigned if i.approval_status in ("pending_approval", "pending")]
    awaiting_keys = [i.question_key for i in awaiting_approval]
    open_requests = await db.approval_requests.find(
        {"organization_id": org_id, "status": "pending", "entity_type": {"$ne": "gri_omission"},
         "entity_id": {"$regex": "^(" + "|".join(re.escape(k) for k in awaiting_keys) + ")(_|$)"} if awaiting_keys else {"$in": []}},
        {"_id": 0, "entity_id": 1, "current_approvers": 1}).to_list(2000)
    approvers_by_question: Dict[str, List[str]] = {}
    for r in open_requests:
        parent = next((k for k in awaiting_keys if r["entity_id"] == k or r["entity_id"].startswith(f"{k}_")), None)
        if parent:
            approvers_by_question.setdefault(parent, []).extend(a for a in r.get("current_approvers") or [] if a not in approvers_by_question.get(parent, []))
    unanswered = await _questions_with_unanswered_parts(org_id, reporting_period, awaiting_keys)

    entry_work: Dict[str, List[str]] = {}
    approval_work: Dict[str, List[str]] = {}
    for item in assigned:
        is_awaiting = item in awaiting_approval
        if is_awaiting:
            chain = _chain(item)
            for uid in approvers_by_question.get(item.question_key) or chain[:1]:
                approval_work.setdefault(uid, []).append(item.disclosure_name)
        if (is_awaiting and item.question_key in unanswered) or (not is_awaiting and not item.is_completed and item.approval_status not in ("approved", "rejected")):
            for uid in assignees_by_assignment.get(item.assignment_id, []):
                entry_work.setdefault(uid, []).append(item.disclosure_name)

    people = await db.users.find({"id": {"$in": list(set(entry_work) | set(approval_work))}}, {"_id": 0, "id": 1, "email": 1, "full_name": 1}).to_list(500)
    users = {u["id"]: u for u in people}
    app_url = os.environ["FRONTEND_URL"].rstrip("/")
    framework_label = framework_id.upper()

    async def notify(work: Dict[str, List[str]], kind: str) -> int:
        sent = 0
        for uid, names in work.items():
            user = users.get(uid)
            if not user:
                continue
            action = "awaiting your entry" if kind == "entry" else "awaiting your approval"
            link = "/workflow/my-task" if kind == "entry" else "/workflow/approver-queue"
            title = f"Reminder: {len(names)} {framework_label} question{'s' if len(names) != 1 else ''} {action}"
            await create_notification(
                user_id=uid, org_id=org_id, title=title, message=f"{sender_name} sent a reminder for {reporting_period}.",
                notification_type="reminder", link=link, metadata={"framework": framework_id, "section": section_id, "kind": kind})
            if user.get("email"):
                listing = "".join(f"<li>{html.escape(n)}</li>" for n in names[:25])
                more = f"<li>and {len(names) - 25} more</li>" if len(names) > 25 else ""
                body = (f"<p>Hi {html.escape(user.get('full_name') or 'there')},</p><p>{html.escape(sender_name)} sent a reminder: "
                        f"{len(names)} {framework_label} question(s) for {html.escape(reporting_period)} are {action}.</p><ul>{listing}{more}</ul>"
                        f"<p><a href=\"{app_url}{link}\">Open in the app</a></p>")
                await send_email(user["email"], title, body)
            sent += 1
        return sent

    return {
        "assignees_notified": await notify(entry_work, "entry"),
        "approvers_notified": await notify(approval_work, "approval"),
        "questions_awaiting_entry": sum(len(v) for v in entry_work.values()),
        "questions_awaiting_approval": len({n for v in approval_work.values() for n in v}),
    }
