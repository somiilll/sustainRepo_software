"""XLSX register: summary, results, IROs, scores, stakeholder comments, reporting scope."""
import io

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill

HEAD = PatternFill("solid", fgColor="14532D")


def _sheet(wb, title, header, rows):
    ws = wb.create_sheet(title)
    ws.append(header)
    for c in ws[1]:
        c.font, c.fill = Font(bold=True, color="FFFFFF"), HEAD
    for r in rows:
        ws.append(r)
    for i, h in enumerate(header, 1):
        ws.column_dimensions[ws.cell(1, i).column_letter].width = max(14, min(60, len(str(h)) + 6))
    return ws


def _reasons_for(t: dict) -> list[str]:
    return [x for x in (t.get("reasons") or []) if x] or ["Selected by the assessment team"]


def build(a: dict, d: dict, r: dict, scope: dict, show_names: bool = False, suggested: dict | None = None) -> bytes:
    from . import narrative as nar

    wb = Workbook()
    ws = wb.active
    ws.title = "Summary"
    st = a["settings"]
    for row in [("Assessment", a["name"]), ("Type", a["type"]), ("Financial year", a["fy"]), ("Status", a["status"]),
                ("Approved by", a.get("approved_by") or ""), ("Topics", r["summary"]["topics"]), ("Material topics", r["summary"]["material"]),
                ("Overridden", r["summary"]["overridden"])] + [(k, str(v)) for k, v in st.items()]:
        ws.append(row)
    ws.column_dimensions["A"].width, ws.column_dimensions["B"].width = 26, 60
    if a["type"] == "financial":
        _sheet(wb, "Results", ["Topic", "GRI", "SDGs", "Magnitude", "Likelihood", "Financial score", "Direction", "Material", "Overridden", "Justification"],
               [[x["name"], x.get("family") or "custom", ", ".join(str(n) for n in x.get("sdgs") or []), x["y"], x["x"], x["financial"], x.get("direction") or "", "Yes" if x["material"] else "No",
                 "Yes" if x["overridden"] else "", (x["override"] or {}).get("justification", "")] for x in r["rows"]])
    elif a["type"] == "traditional":
        _sheet(wb, "Results", ["Topic", "GRI", "SDGs", "Stakeholder importance (Y)", "Business importance (X)", "Priority", "Material", "Overridden", "Justification"],
               [[x["name"], x.get("family") or "custom", ", ".join(str(n) for n in x.get("sdgs") or []), x["y"], x["x"], x["priority"], "Yes" if x["material"] else "No",
                 "Yes" if x["overridden"] else "", (x["override"] or {}).get("justification", "")] for x in r["rows"]])
    else:
        _sheet(wb, "Results", ["Topic", "GRI", "SDGs", "Impact score", "Financial score", "Perspective", "Material", "Overridden", "Justification"],
               [[x["name"], x.get("family") or "custom", ", ".join(str(n) for n in x.get("sdgs") or []), x["impact"], x["financial"], x["perspective"] or "", "Yes" if x["material"] else "No",
                 "Yes" if x["overridden"] else "", (x["override"] or {}).get("justification", "")] for x in r["rows"]])
        names = {t["id"]: t["name"] for t in d["topics"]}
        det = {i["id"]: i for x in r["rows"] for i in x["detail"]["iros"] if "score" in i}
        _sheet(wb, "IROs", ["Topic", "Kind", "Nature", "Title", "Scale", "Scope", "Irremediability", "Magnitude", "Likelihood", "Human rights", "Location", "Horizon", "Score", "Rule", "Scored by", "Evidence / source", "Mitigation", "Financial effect"],
               [[names.get(i["topic_id"]), i["kind"], i["nature"], i.get("title", ""), i.get("scale"), i.get("scope"), i.get("irremediability"), i.get("magnitude"),
                 i.get("likelihood"), "Yes" if i.get("human_rights") else "", ", ".join(i.get("locations") or [i.get("location", "")]), i.get("horizon", ""), det.get(i["id"], {}).get("score"),
                 det.get(i["id"], {}).get("rule"), i.get("scored_by", ""), i.get("evidence", ""), i.get("mitigation", ""), i.get("financial_effect", "")] for i in d["iros"]])
    names = {t["id"]: t["name"] for t in d["topics"]}
    gnames = {g["id"]: g["name"] for g in d["groups"]}
    _sheet(wb, "Scores", ["Topic", "Kind", "Group", "Criterion", "Value", "Source", "Comment"],
           [[names.get(s["topic_id"]), s["kind"], gnames.get(s.get("group_id"), ""), s.get("criterion") or "", s["value"], s["source"], s.get("comment", "")] for s in d["scores"]])
    _sheet(wb, "Basis for topics", ["Topic", "GRI", "Material", "What it covers", "Why material / not", "Why considered", "Typical for the sector?", "Why it matters in this sector", "Basis / source",
                                    "Where it arises", "Disclosures switched on"],
           [[x["name"], x["gri"], "Yes" if x["material"] else "No", x["description"], " ".join(x["why"]), "; ".join(x["basis"]),
             {"core": "Core", "common": "Common", "subsector": "Typical for the sub-sector"}.get((x.get("sector") or {}).get("typicality") or "", "No"),
             (x.get("sector") or {}).get("why", ""), "; ".join((x.get("sector") or {}).get("sources", [])), x["boundary"] or "", ", ".join(x["kpis"])]
            for x in nar.topic_profiles(a, d, r, scope, suggested)])
    # cut-offs: what they are, why, and every change made after scoring had started
    cut = [[nar.CUT_LABEL[k].capitalize(), st[k], st.get("cutoff_rationale", ""), "", "", ""] for k in nar.CUT_LABEL if k in st]
    for ch in a.get("cutoff_changes") or []:
        for k, (old_v, new_v) in ch["changes"].items():
            cut.append([nar.CUT_LABEL.get(k, k).capitalize() + " (changed after scoring started)", new_v, ch["reason"], old_v, ch["by"], ch["at"][:10]])
    _sheet(wb, "Cut-offs", ["Cut-off", "Value", "Reasoning", "Previous value", "Changed by", "Changed on"], cut)
    from ..api.panel import sector_check
    chk = sector_check(a, d, r)
    if chk["items"]:
        _sheet(wb, "Sector cross-check", ["Typical topic", "GRI", "In this assessment", "Why it is typical for the sector", "Basis / source", "Organisation's explanation"],
               [[i["title"], i["family"], {"not_material": "Assessed, not material", "unscored": "Not scored yet"}.get(i["status"], "Not assessed"), i["why"], "; ".join(i["sources"]), i["note"]] for i in chk["items"]])
    panel_rows = [[names.get(i["topic_id"]), i.get("title", ""), dim, v["median"], v["min"], v["max"], i["panel"]["n"], "Yes" if i["panel"].get("divergent") else "",
                   "Team value" if i.get("manual_lock") else "Panel median", i.get(dim)]
                  for i in d["iros"] if i.get("panel") for dim, v in i["panel"]["dims"].items()]
    if panel_rows:
        _sheet(wb, "Scoring panel", ["Topic", "IRO", "Input", "Panel median", "Lowest", "Highest", "Scorers", "Wide spread", "Value in use", "Value used"], panel_rows)
    # BRSR-style table: material issues, whether each is a risk or an opportunity, why, how it is managed, and the financial implication
    det = {i["id"]: i for x in r["rows"] for i in ((x.get("detail") or {}).get("iros") or []) if "score" in i} if a["type"] == "double" else {}
    brsr = []
    by_topic = {t["id"]: t for t in d["topics"]}
    for x in r["rows"]:
        if not x["material"]:
            continue
        own = [i for i in d["iros"] if i["topic_id"] == x["topic_id"] and i["kind"] in ("risk", "opportunity")]
        if own:
            for i in own:
                fin = i.get("financial_effect", "")
                sc_ = det.get(i["id"], {}).get("score") if a["type"] == "double" else None
                brsr.append([x["name"], "Risk" if i["kind"] == "risk" else "Opportunity", i.get("title", "") + (f" - {i['description']}" if i.get("description") else ""),
                             i.get("mitigation", "") if i["kind"] == "risk" else "",
                             ("Negative" if i["kind"] == "risk" else "Positive") + ((": " + fin) if fin else "") + (f" (financial score {sc_:.2f} out of 5)" if sc_ is not None else "")])
        else:
            direction = (by_topic[x["topic_id"]].get("fin_direction") or "").title()
            brsr.append([x["name"], direction or "To be completed", "; ".join(_reasons_for(by_topic[x["topic_id"]])), "", ""])
    # column headings as in SEBI's BRSR format (Annexure I, May 2021), Section A, "Overview of the entity's material responsible business conduct issues"
    _sheet(wb, "BRSR material issues", ["S. No.", "Material issue identified", "Indicate whether risk or opportunity (R/O)", "Rationale for identifying the risk / opportunity",
                                        "In case of risk, approach to adapt or mitigate", "Financial implications of the risk or opportunity (Indicate positive or negative implications)"],
           [[n] + row for n, row in enumerate(brsr, 1)])
    people = {p["id"]: p for p in d["participants"]}
    kinds = {"stakeholder": "Importance", "stakeholder_impact": "Impact", "stakeholder_financial": "Financial effect"}
    seen, com = set(), []
    for s in d["scores"]:
        txt = (s.get("comment") or "").strip()
        if not txt or s.get("source") != "survey" or (s["topic_id"], s.get("rater"), txt) in seen:
            continue
        seen.add((s["topic_id"], s.get("rater"), txt))
        p = people.get(s.get("rater"), {})
        com.append([names.get(s["topic_id"]), gnames.get(s.get("group_id") or p.get("group_id"), ""), (p.get("name") or "") if show_names else "", (p.get("email") or "") if show_names else "",
                    kinds.get(s["kind"], s["kind"]), txt])
    com.sort(key=lambda r: (r[0] or "", r[1]))
    _sheet(wb, "Stakeholder comments", ["Topic", "Group", "Name", "Email", "About", "Comment"], com).column_dimensions["F"].width = 80
    _sheet(wb, "Reporting scope", ["Disclosure (KPI id)", "Title", "Standard", "Topic", "Reason", "Why", "Legacy standard kept"],
           [[i["id"], i["title"], i["standard"], i["topic"] or "", i["reason"], i["why"], "Yes" if i["legacy"] else ""] for i in scope["items"]])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
