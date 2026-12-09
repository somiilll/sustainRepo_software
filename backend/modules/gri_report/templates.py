"""GRI report HTML: answers grouped by GRI Standard and ordered by disclosure number."""
import html
import re
from typing import Any, Dict, List

CSS = """
@page { size: A4; margin: 20mm 18mm; }
body { font-family: Arial, Helvetica, sans-serif; font-size: 10.5pt; line-height: 1.5; color: #334155; }
.gri-title { text-align: center; font-size: 22pt; font-weight: bold; color: #0F172A; text-transform: uppercase; letter-spacing: 1.5px; margin: 34px 0 10px 0; }
.gri-org { text-align: center; font-size: 15pt; font-weight: 700; color: #1E3A8A; margin: 4px 0; }
.gri-period { text-align: center; font-size: 11.5pt; color: #475569; margin: 2px 0; }
.gri-ref { text-align: center; font-size: 10pt; font-style: italic; color: #64748B; margin: 2px 0; }
.gri-divider { width: 90px; height: 4px; background: #1E3A8A; margin: 18px auto 26px auto; border-radius: 2px; }
.std-header { font-size: 14pt; font-weight: bold; color: #1E3A8A; margin: 30px 0 12px 0; padding-bottom: 6px; border-bottom: 2px solid #1E3A8A; page-break-after: avoid; }
.disc-header { display: flex; align-items: baseline; font-size: 11pt; font-weight: bold; color: #0F172A; margin: 20px 0 8px 0; padding-bottom: 3px; border-bottom: 1px solid #E2E8F0; page-break-after: avoid; }
.disc-header .rn { flex: 0 0 68px; color: #1E3A8A; }
.gq-item { padding-left: 28px; text-indent: -28px; margin: 10px 0 3px 0; font-weight: 600; color: #1E293B; page-break-after: avoid; }
.gq-item .q-num { display: inline-block; min-width: 28px; text-indent: 0; font-weight: bold; color: #1E3A8A; }
.gq-sub .q-num { display: inline-block; min-width: 24px; text-indent: 0; font-weight: bold; color: #1E3A8A; }
.gq-sub { padding-left: 24px; text-indent: -24px; margin: 8px 0 3px 28px; font-size: 10pt; font-weight: 500; color: #334155; page-break-after: avoid; }
.gq-answer { margin: 2px 0 10px 28px; padding: 3px 0 3px 12px; border-left: 2px solid #CBD5E1; color: #1E293B; }
.gq-answer.sub { margin-left: 48px; }
.omitted { margin: 6px 0 12px 28px; padding: 8px 12px; background: #FFFBEB; border-left: 3px solid #D97706; color: #78350F; }
.om-table { width: 100%; border-collapse: collapse; font-size: 9.5pt; margin-top: 8px; }
.om-table th, .om-table td { border: 1px solid #CBD5E1; padding: 5px 7px; text-align: left; vertical-align: top; }
.om-table th { background: #F1F5F9; color: #0F172A; }
.om-table td.ci-std { background: #EEF2FF; font-weight: bold; color: #1E3A8A; }
.ci-statement { margin: 6px 0; }
.ci-statement a, .om-table a { color: #1E3A8A; text-decoration: none; }
.empty { color: #64748B; font-style: italic; font-size: 10pt; }
"""


def _esc(value: Any) -> str:
    return html.escape(str(value)).replace("\n", "<br>")


def _standard_title(topic_id: str, topic: str) -> str:
    return "GRI 2: General Disclosures" if str(topic_id) == "2" else f"GRI {topic_id}: {topic}"


def _numeric(text: str) -> List[int]:
    return [int(p) if p.isdigit() else 0 for p in re.split(r"[-.]", text or "")]


def _answer(value: Any, sub: bool = False) -> str:
    has_value = value not in (None, "") and str(value).strip() != ""
    body = _esc(value) if has_value else '<span class="empty">Not reported</span>'
    return f'<div class="gq-answer{" sub" if sub else ""}">{body}</div>'


def _marker(question: Dict[str, Any]) -> str:
    suffix = question["question_key"].rsplit("_", 1)[-1]
    return f"{suffix}." if re.fullmatch(r"[a-z]", suffix) else ""


def _question_html(question: Dict[str, Any]) -> str:
    out = f'<div class="gq-item"><span class="q-num">{_esc(_marker(question))}</span> <span class="q-text">{_esc(question.get("description") or "")}</span></div>'
    subs = question.get("sub_questions") or []
    if not subs:
        return out + _answer(question.get("response_value"))
    for sub in subs:
        out += f'<div class="gq-sub"><span class="q-num">{_esc(sub["sub_key"])}.</span> <span class="q-text">{_esc(sub.get("label") or "")}</span></div>'
        out += _answer(sub.get("response_value"), sub=True)
    return out


def _omission_details(omission: Dict[str, Any]) -> str:
    parts = [_esc(omission.get("justification") or "")]
    if omission.get("legal_reference"):
        parts.append(f'Legal reference: {_esc(omission["legal_reference"])}')
    if omission.get("action_plan"):
        parts.append(f'Steps being taken: {_esc(omission["action_plan"])}')
    if omission.get("expected_date"):
        parts.append(f'Expected date: {_esc(omission["expected_date"])}')
    return "<br>".join(parts)


def _has(value: Any) -> bool:
    return value not in (None, "") and str(value).strip() != ""


def _disclosure_status(questions: List[Dict[str, Any]]) -> str:
    parts = []
    for question in questions:
        subs = question.get("sub_questions") or []
        parts += [s.get("response_value") for s in subs] if subs else [question.get("response_value")]
    filled = [_has(p) for p in parts]
    if filled and all(filled):
        return "Reported"
    return "Partially reported" if any(filled) else "Not reported"


def _content_index(standards: Dict[str, Dict[str, Any]], omissions: Dict[str, Any], reporting_period: str, statement: str) -> str:
    rows = []
    for topic_id in sorted(standards, key=_numeric):
        std = standards[topic_id]
        title = _standard_title(topic_id, std["topic"])
        rows.append(f'<tr><td class="ci-std" colspan="5">{_esc(title)}</td></tr>')
        for disclosure_id in sorted(std["disclosures"], key=_numeric):
            disc = std["disclosures"][disclosure_id]
            omission = omissions.get(disclosure_id)
            status = "Omitted" if omission else _disclosure_status(disc["questions"])
            location = "-" if omission else f'<a href="#disc-{_esc(disclosure_id)}">{_esc(title)}, {_esc(disclosure_id)}</a>'
            reason = f'<b>{_esc(omission.get("reason_label") or "")}</b><br>{_omission_details(omission)}' if omission else ""
            rows.append(f'<tr><td>{_esc(disclosure_id)}</td><td>{_esc(disc["name"])}</td><td>{status}</td><td>{location}</td><td>{reason}</td></tr>')
    return ('<div class="std-header" id="gri-content-index">GRI Content Index</div>'
            f'<div class="ci-statement"><b>Statement of use:</b> {_esc(statement)}</div>'
            '<div class="ci-statement"><b>GRI 1 used:</b> GRI 1: Foundation 2021</div>'
            '<table class="om-table"><tr><th>Disclosure</th><th>Title</th><th>Status</th><th>Location</th><th>Omission (reason and explanation)</th></tr>'
            + "".join(rows) + '</table>')


def build_gri_html(organization: Dict[str, Any], reporting_period: str, questions: List[Dict[str, Any]], omissions: Dict[str, Any] = None) -> str:
    omissions = omissions or {}
    standards: Dict[str, Dict[str, Any]] = {}
    for question in questions:
        std = standards.setdefault(str(question.get("material_topic_id") or ""), {"topic": question.get("material_topic") or "", "disclosures": {}})
        disc = std["disclosures"].setdefault(question["disclosure_id"], {"name": question.get("disclosure_name") or "", "questions": []})
        disc["questions"].append(question)
    body = [
        '<div class="gri-title">GRI STANDARDS REPORT</div>',
        f'<div class="gri-org">{_esc(organization.get("name") or "")}</div>',
        f'<div class="gri-period">Reporting period: {_esc(reporting_period)}</div>',
        '<div class="gri-ref">Information reported with reference to the GRI Standards</div>',
        '<div class="gri-divider"></div>',
    ]
    for topic_id in sorted(standards, key=_numeric):
        std = standards[topic_id]
        body.append(f'<div class="std-header">{_esc(_standard_title(topic_id, std["topic"]))}</div>')
        for disclosure_id in sorted(std["disclosures"], key=_numeric):
            disc = std["disclosures"][disclosure_id]
            body.append(f'<div class="disc-header" id="disc-{_esc(disclosure_id)}"><span class="rn">{_esc(disclosure_id)}</span><span class="rt">{_esc(disc["name"])}</span></div>')
            omission = omissions.get(disclosure_id)
            if omission:
                body.append(f'<div class="omitted"><b>Omitted - {_esc(omission.get("reason_label") or "")}.</b><br>{_omission_details(omission)}</div>')
                continue
            for question in sorted(disc["questions"], key=lambda q: q.get("question_order") or 0):
                body.append(_question_html(question))
    stated = next((q.get("response_value") for q in questions if q.get("question_key") == "gri_1_8_a" and _has(q.get("response_value"))), None)
    statement = stated or f"The organization has reported the information cited in this GRI content index for the period {reporting_period} with reference to the GRI Standards."
    body.append(_content_index(standards, omissions, reporting_period, statement))
    return f'<!DOCTYPE html><html><head><meta charset="utf-8"><title>GRI Report</title><style>{CSS}</style></head><body>{"".join(body)}</body></html>'
