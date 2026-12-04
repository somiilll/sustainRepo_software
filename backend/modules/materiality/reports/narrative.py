"""Report narrative: the written sections that turn scores into a report people can read and audit.

The structure follows what published materiality sections of large Indian and global reporters have in common (for example Tata Steel,
JSW Steel, Hindalco, Infosys) and what GRI 3-1 / 3-2 / 3-3 ask for: purpose and scope, the standards followed, the steps taken, who was
engaged, why each topic is (or is not) material, where in the value chain it arises, how it will be reported, what changed since last
time, governance and limits. All wording is written for SustainRepo and generated from the assessment's own data - nothing here is
copied from any company's report.
"""
from __future__ import annotations

from statistics import mean

from ..reference import gri_catalog as gri
from ..reference import sector_evidence, sector_rules
from ..reference.topic_descriptions import describe

# One-line sector context (SustainRepo's own summary of what usually drives materiality in the sector; a starting point, not guidance).
SECTOR_CONTEXT: dict[str, str] = {
    "steel_metals": "Steel and metals are energy- and carbon-intensive, so process emissions, energy, water, slag and other waste, air quality and worker safety usually dominate, followed by supply-chain responsibility.",
    "mining": "Mining affects land, water, biodiversity and nearby communities, and carries high safety risk; closure and rehabilitation, tailings and community relations are typical concerns (GRI 14).",
    "oil_gas": "Oil and gas combine high greenhouse-gas emissions, major-incident risk and community and land-rights questions, plus a long-term transition risk (GRI 11).",
    "coal": "Coal's material issues centre on climate transition, safety, air and water impacts, closure and community effects (GRI 12).",
    "agriculture": "Agriculture, aquaculture and fishing depend on land, water, soil and biodiversity, and raise questions of labour conditions, food security and livelihoods (GRI 13).",
    "chemicals": "Chemicals face process safety, emissions, hazardous waste, product stewardship and regulatory exposure across a long value chain.",
    "cement": "Cement and building materials are among the most carbon-intensive industries, with significant energy, dust, water and community considerations.",
    "power_utilities": "Power and utilities are shaped by the energy transition, emissions, water use, reliability and safety, and the effect of plants and lines on communities and ecosystems.",
    "automotive": "Automotive and engineering are exposed to electrification, product safety, materials and supplier due diligence, and emissions across the product's life.",
    "textiles": "Textiles and apparel are shaped by water and chemical use, supply-chain labour conditions and fast-changing product and consumer expectations.",
    "fmcg_food": "FMCG and food depend on agricultural supply chains, packaging, product safety and labelling, with water, waste and supplier practices high on the agenda.",
    "pharma_healthcare": "Pharma and healthcare are defined by product quality and safety, patient privacy, ethical conduct and access, with manufacturing waste and water as environmental themes.",
    "it_services": "IT and business services rely on people and data: talent, diversity, wellbeing, data privacy and security, ethics, and energy use in offices and data centres.",
    "banking_finance": "Banking and financial services have impact mainly through lending and investment: governance, ethics, customer data and fair treatment, inclusion and financed emissions.",
    "construction_infra": "Construction and infrastructure combine high site-safety risk, material and energy use, waste, and community and land effects over long project cycles.",
    "logistics": "Logistics and transport are driven by fuel use and emissions, road and workplace safety, driver and worker conditions and operational reliability.",
    "retail": "Retail and consumer services face supply-chain responsibility, product safety and information, customer data, workforce practices and packaging and waste.",
    "paper_packaging": "Paper, packaging and forest products depend on responsibly sourced fibre and water, and carry energy, emissions, waste and biodiversity considerations.",
    "plastics_rubber": "Plastics, rubber and glass are shaped by energy and emissions, waste and end-of-life of products, process safety and raw-material sourcing.",
    "electronics": "Electronics rely on complex global supply chains, so responsible minerals, supplier labour standards, energy, product safety and e-waste are typical concerns.",
    "clean_energy_equipment": "Clean-energy equipment and batteries bring materials sourcing, end-of-life and recycling, worker safety and supplier due diligence alongside the sector's decarbonisation role.",
    "waste_recycling": "Waste, recycling and environmental services handle hazardous materials, so safety, pollution control, community acceptance and compliance matter most.",
    "gems_jewellery": "Gems and jewellery are shaped by responsible sourcing, traceability, labour conditions in the supply chain and anti-corruption controls.",
    "media_entertainment": "Media, entertainment and advertising are defined by content and marketing responsibility, audience data privacy, workforce diversity and creative talent.",
    "education": "Education organisations are defined by access and quality, student and staff wellbeing and safety, diversity and data privacy.",
    "defence_aerospace": "Defence and aerospace face ethics and anti-corruption, export and product-safety requirements, emissions of aviation products and the supply chain.",
}

CRIT_NAME = {"financial": "financial", "regulatory": "regulatory", "reputational": "reputational", "strategic": "strategic"}


def sector_names(a: dict) -> tuple[str, str | None, str]:
    """(sector label, sub-sector label or None, source) for the assessment's sector."""
    secs = {s["key"]: s for s in sector_rules.sectors()}
    s = secs.get(a.get("sector") or "")
    if not s:
        return "Not specified", None, ""
    sub = next((x["label"] for x in s["subsectors"] if x["key"] == a.get("subsector")), None)
    return s["label"], sub, s["source"]


def context_paragraphs(a: dict, org_name: str, d: dict, r: dict) -> list[str]:
    sec, sub, source = sector_names(a)
    where = f"{sec} › {sub}" if sub else sec
    out = [f"This report documents the materiality assessment of <b>{org_name}</b> for {a['fy']}. Its purpose is to decide which sustainability topics matter most to the organisation and its stakeholders, "
           f"so that management attention, strategy, targets and reporting effort are focused on them. The result also decides which GRI disclosures and KPIs the organisation collects and reports for the year."]
    if sec != "Not specified":
        ctx = SECTOR_CONTEXT.get(a.get("sector") or "", "")
        sasb = sector_evidence.SASB.get(sector_evidence._SASB_FOR.get((a.get("sector") or "", a.get("subsector") or ""), ""))
        out.append(f"<b>Sector context.</b> The organisation operates in {where}. {ctx} The starting list of topics was drawn from this sector profile"
                   + (f" (based on {source}" + (f" and the disclosure topics of {sasb[0]}" if sasb else "") + ")" if source and source.startswith("GRI")
                      else f" (SustainRepo's own sector profile, cross-checked against the disclosure topics of {sasb[0]})" if sasb else " (SustainRepo's own sector profile, not published guidance)")
                   + " and then tested with the organisation's data and stakeholders.")
    cov = a["settings"].get("value_chain")
    out.append("<b>Scope and boundary.</b> " + (f"The assessment covers {', '.join(cov)}. " if cov and a["type"] == "double" else "The assessment covers the organisation's operations and, where a topic arises there, its value chain. ")
               + f"{len(d['topics'])} topics were assessed.")
    return out


def frameworks(a: dict) -> list[str]:
    base = ["<b>GRI 3: Material Topics 2021</b> - determines material topics (3-1), lists them (3-2) and describes how each is managed (3-3). "
            + ("The topics are ESRS topics (E1 to G1), each linked to the GRI topic standards that cover the same ground, so the GRI disclosures to report can still be switched on." if a["settings"].get("topic_list") == "esrs" else "The GRI topic standards are the topic library.")]
    sec = a.get("sector")
    if sec in sector_rules.SECTOR_STANDARD:
        base.append(f"<b>GRI Sector Standard {sector_rules.SECTOR_STANDARD[sec]}</b> - its list of likely material topics was used as a cross-check against this assessment's own list.")
    if a["type"] == "double":
        base.append("<b>Double-materiality approach</b> - impacts on people and the environment, and risks and opportunities for the organisation, scored on severity, likelihood and magnitude. "
                    + ("The scoring and the topic list follow the ESRS structure (E1 to G1), with SustainRepo's own links to GRI: check them against the final standards before an EU filing." if a["settings"].get("topic_list") == "esrs" else "The scoring follows the concepts used in the European Sustainability Reporting Standards (ESRS), but the topics are GRI topics: this is a GRI-based assessment, not an ESRS-compliant one."))
    elif a["type"] == "financial":
        base.append("<b>Financial materiality</b> - consistent in concept with the IFRS S1 and S2 and SASB idea of what could reasonably affect the organisation's cash flows, performance or cost of capital. It is judged here on GRI topics.")
    else:
        base.append("<b>Stakeholder and business-importance matrix</b> - the classic two-axis approach used in many sustainability reports: importance to stakeholders against importance to the business.")
    return base


def process_steps(a: dict, d: dict, r: dict) -> list[tuple[str, str]]:
    st = a["settings"]
    sec, sub, _ = sector_names(a)
    n_part, n_resp = len(d["participants"]), sum(1 for p in d["participants"] if p.get("responded_at"))
    steps = [("Understand the context", f"The organisation's sector ({sec}{' › ' + sub if sub else ''}), size, emissions profile, workforce and supplier base were reviewed to understand where its impacts and exposures are likely to arise.")]
    steps.append(("Identify topics", f"Candidate topics came from the sector profile, the organisation's own data and the GRI topic standards; {len([t for t in d['topics'] if t.get('source') == 'suggested'])} of the {len(d['topics'])} topics were suggested from sector and organisation data, "
                                      f"{len([t for t in d['topics'] if t.get('source') not in ('suggested',)])} were added by the team."))
    if a["type"] == "financial":
        steps.append(("Assess financial effect", "For each topic the team scored the magnitude of the possible financial effect and its likelihood on a 1-5 scale."))
    else:
        if d["groups"]:
            how = f"a survey ({n_resp} of {n_part} invited stakeholders responded)" if st["modes"][0] == "external" else "workshops and consultations, entered by the team for each group"
            steps.append(("Engage stakeholders", f"Views were gathered from {len(d['groups'])} stakeholder groups ({', '.join(g['name'] for g in d['groups'])}) through {how}."))
        if a["type"] == "double":
            steps.append(("Assess impacts, risks and opportunities", f"Impacts were scored on severity (scale, scope and, for negative impacts, irremediability) and likelihood; risks and opportunities on magnitude and likelihood. "
                                                                    f"Assessment approach: {st.get('approach', 'bottom-up')}."))
        else:
            steps.append(("Assess importance", "Stakeholder importance and business importance (financial, regulatory, reputational and strategic) were each scored 1-5."))
    steps.append(("Prioritise", "Topics were placed on the matrix and compared with the cut-offs; those reaching them are material. Cut-offs can be tested in the tool and any change is recorded."))
    steps.append(("Validate", f"{r['summary']['overridden']} judgement override(s) were applied where expert judgement differed from the calculation, each with a written justification." if r["summary"]["overridden"]
                  else "No judgement overrides were applied: the material topics follow directly from the scores."))
    steps.append(("Approve and use", "The result is approved by a designated approver, locked, and used to switch on the matching GRI disclosures and KPIs for the year."))
    return steps


def stakeholder_summary(a: dict, d: dict) -> list[str]:
    out = []
    if not d["groups"]:
        return out
    tot = len(d["participants"])
    resp = sum(1 for p in d["participants"] if p.get("responded_at"))
    if a["settings"]["modes"][0] == "external" and tot:
        out.append(f"{resp} of {tot} invited stakeholders responded ({resp / tot:.0%}). Each group's answers are averaged first and the groups are then combined by the weights shown in the table"
                   + (", so a large group does not outweigh a small one. Stakeholder views are evidence for the team's scores; they do not set them." if a["type"] == "double" else "; this gives the stakeholder axis."))
    return out


def comments_by_topic(d: dict, limit: int = 3) -> dict[str, list[str]]:
    """Anonymous survey comments (group only), per topic id."""
    gname = {g["id"]: g["name"] for g in d["groups"]}
    out: dict[str, list[str]] = {}
    for s in d["scores"]:
        txt = (s.get("comment") or "").strip()
        if txt and s.get("source") == "survey":
            line = f"“{txt}” - {gname.get(s.get('group_id'), 'stakeholder')}"
            lst = out.setdefault(s["topic_id"], [])
            if line not in lst and len(lst) < limit:
                lst.append(line)
    return out


def _reasons(t: dict, suggested: dict | None = None) -> list[str]:
    own = [x for x in (t.get("reasons") or []) if x]
    rs = [x for x in own if x != "Applies to most organisations"]
    key = t.get("family") or t.get("esrs_code")
    if not rs and suggested and key in suggested:  # topics added by hand are still tied to the sector and organisation where they match
        rs = [x for x in suggested[key] if x != "Applies to most organisations"]
    if not rs and own:
        rs = own
    if not rs:
        src = t.get("source")
        rs = ["Added by the assessment team from the GRI topic library." if src == "library" else "Added by the assessment team as a custom topic." if src == "custom" else "Applies to most organisations."]
    return rs[:4]


def topic_profiles(a: dict, d: dict, r: dict, scope: dict | None, suggested: dict | None = None) -> list[dict]:
    """One profile per topic (material first): description, why, basis, boundary, KPIs, comments."""
    st = a["settings"]
    topics = {t["id"]: t for t in d["topics"]}
    groups = {g["id"]: g["name"] for g in d["groups"]}
    comments = comments_by_topic(d)
    kpis: dict[str, list[str]] = {}
    for i in (scope or {}).get("items", []):
        if i["reason"] == "material" and i["topic"] and not i["id"].startswith("3-3"):
            kpis.setdefault(i["topic"], []).append(i["id"].split(":")[0])
    out = []
    for x in r["rows"]:
        t = topics.get(x["topic_id"], {})
        fam = t.get("family")
        iros = [i for i in d["iros"] if i["topic_id"] == x["topic_id"]]
        why: list[str] = []
        if not x["complete"]:
            why.append("This topic has not been scored yet.")
        elif a["type"] == "traditional":
            det = x["detail"]
            sg = det.get("stakeholder_groups") or {}
            top_g = max(sg, key=sg.get) if sg else None
            cr = det.get("criteria") or {}
            top_c = max(cr, key=cr.get) if cr else None
            why.append(f"Importance to stakeholders {x['y']:.2f} and to the business {x['x']:.2f} (cut-offs {st['y_threshold']} and {st['x_threshold']}), giving {x['priority']} priority.")
            if top_g:
                why.append(f"The group rating it highest was {groups.get(top_g, 'a stakeholder group')} ({sg[top_g]:.1f}); the business criterion scoring highest was {CRIT_NAME.get(top_c, top_c)} ({cr[top_c]:.1f}).")
        elif a["type"] == "double":
            why.append(f"Impact score {_f(x['impact']) if x['impact'] is not None else 'none (no impact recorded)'} (cut-off {st['impact_threshold']}) and financial score {_f(x['financial']) if x['financial'] is not None else 'none (no risk or opportunity recorded)'} (cut-off {st['financial_threshold']}); "
                       + {"both": "material on both the impact and the financial side.", "impact": "material through its impact on people or the environment.",
                          "financial": "material through its financial risks and opportunities."}.get(x.get("perspective") or "", "below both cut-offs."))
            if x.get("stakeholder_impact") is not None:
                why.append(f"Stakeholders rated its impact {x['stakeholder_impact']:.1f} on average ({x['n_stakeholder_impact']} response(s)).")
        else:
            why.append(f"Magnitude {_f(x['y'], 1)} and likelihood {_f(x['x'], 1)} give a financial score of {_f(x['financial'])} against a cut-off of {st['financial_threshold']}.")
        if x["overridden"] and x.get("override"):
            why.append(f"Judgement override: treated as {'material' if x['material'] else 'not material'} - {x['override'].get('justification', '')}")
        bound = None
        if iros:
            seen = {x for i in iros for x in (i.get("locations") or [i.get("location", "own operations")])}
            bound = ", ".join(x for x in ("upstream", "own operations", "downstream") if x in seen)
        out.append({
            "name": x["name"], "gri": (f"ESRS {t['esrs_code']} (GRI {', '.join(t.get('families') or [])})" if t.get("esrs_code") else f"GRI {fam}" if fam and "." not in str(fam) else (f"GRI {str(fam).split('.')[0]} sector topic {fam}" if fam else "Custom topic")),
            "family": fam or t.get("esrs_code"), "material": x["material"], "description": describe(fam, x["name"]) if fam else (t.get("description") or t.get("notes") or "Organisation-specific topic."),
            "why": why, "basis": _reasons(t, suggested), "sector": sector_evidence.for_topic(a.get("sector"), a.get("subsector"), t.get("families") or fam) if (fam or t.get("families")) else None, "iros": [(i["kind"], i.get("nature"), i.get("title") or "(untitled)") for i in iros][:4],
            "boundary": bound, "kpis": list(dict.fromkeys(kpis.get(x["name"], []))), "comments": comments.get(x["topic_id"], []),
        })
    out.sort(key=lambda p: (not p["material"]))
    return out


def key_findings(a: dict, d: dict, r: dict, chk: dict | None = None) -> list[str]:
    """Four or five plain sentences a reader should take away, built from the results."""
    rows = [x for x in r["rows"] if x["complete"]]
    out: list[str] = []
    if not rows:
        return out
    if a["type"] == "double":
        imp = max((x for x in rows if x.get("impact") is not None), key=lambda x: x["impact"], default=None)
        fin = max((x for x in rows if x.get("financial") is not None), key=lambda x: x["financial"], default=None)
        if imp:
            out.append(f"The strongest impact on people and the environment is in <b>{imp['name']}</b> (impact score {imp['impact']:.2f} of 5).")
        if fin:
            out.append(f"The largest financial exposure is in <b>{fin['name']}</b> (financial score {fin['financial']:.2f} of 5).")
        per = {k: [x["name"] for x in rows if x["material"] and x.get("perspective") == k] for k in ("both", "impact", "financial")}
        out.append(f"{len(per['both'])} topic(s) are material on both sides" + (f" ({', '.join(per['both'])})" if per["both"] else "") + f", {len(per['impact'])} through impact only and {len(per['financial'])} through financial effects only.")
        sv = max((x for x in rows if x.get("stakeholder_impact") is not None), key=lambda x: x["stakeholder_impact"], default=None)
        if sv:
            out.append(f"Stakeholders rated <b>{sv['name']}</b> highest ({sv['stakeholder_impact']:.1f}); the assessment finds it {'material' if sv['material'] else 'not material'}.")
    elif a["type"] == "traditional":
        top = max(rows, key=lambda x: (x["x"] or 0) + (x["y"] or 0))
        out.append(f"The highest-ranked topic is <b>{top['name']}</b> (stakeholders {top['y']:.2f}, business {top['x']:.2f}).")
        gap = max(rows, key=lambda x: abs((x["y"] or 0) - (x["x"] or 0)))
        if abs(gap["y"] - gap["x"]) >= 0.5:
            out.append(f"Views differ most on <b>{gap['name']}</b>: stakeholders rate it {gap['y']:.2f} and the business {gap['x']:.2f}. "
                       + ("Stakeholders see it as more important than the business does." if gap["y"] > gap["x"] else "The business sees it as more important than stakeholders do."))
        hi = [x["name"] for x in rows if x.get("priority") == "High"]
        if hi:
            out.append(f"{len(hi)} topic(s) have high priority: {', '.join(hi[:6])}{' and others' if len(hi) > 6 else ''}.")
    else:
        top = max(rows, key=lambda x: x["financial"] or 0)
        out.append(f"The largest financial exposure is in <b>{top['name']}</b> (magnitude {top['y']:g}, likelihood {top['x']:g}, score {top['financial']:.2f} of 5).")
    if r["summary"]["overridden"]:
        out.append(f"{r['summary']['overridden']} result(s) were changed by a judgement override; each is listed with its justification.")
    if chk and chk["items"]:
        done = sum(1 for i in chk["items"] if i["note"])
        out.append(f"{len(chk['items'])} topic(s) that are typical for {chk['sector']} are not material here; the organisation has explained {done} of them (see the sector cross-check).")
    elif chk and a.get("sector"):
        out.append(f"Every topic that is typical for {chk['sector']} is material in this assessment.")
    return out


CUT_LABEL = {"x_threshold": "business importance", "y_threshold": "stakeholder importance", "impact_threshold": "impact", "financial_threshold": "financial"}


def cutoffs(a: dict) -> list[str]:
    """The cut-offs, the reasoning recorded for them, and every change made after scoring had started (with its reason)."""
    st = a["settings"]
    cur = ", ".join(f"{CUT_LABEL[k]} {st[k]:g}" for k in CUT_LABEL if k in st)
    why = (st.get("cutoff_rationale") or "").strip()
    out = [f"<b>Cut-offs used:</b> {cur}. " + (f"<b>Reasoning:</b> {why}" if why else "No reasoning for the cut-offs was recorded.")]
    for ch in a.get("cutoff_changes") or []:
        moved = "; ".join(f"{CUT_LABEL.get(k, k)} {v[0]:g} to {v[1]:g}" for k, v in ch["changes"].items())
        out.append(f"<b>Changed after scoring had started</b> ({ch['at'][:10]}, {ch['by']}): {moved}. Reason given: {ch['reason']}")
    if not a.get("cutoff_changes"):
        out.append("The cut-offs were not changed after scoring started.")
    return out


def panel_summary(d: dict) -> str | None:
    """One paragraph on the scoring panel, when one was used."""
    scored = [i for i in d["iros"] if i.get("panel")]
    if not scored:
        return None
    n = max(i["panel"]["n"] for i in scored)
    div = [i for i in scored if i["panel"].get("divergent")]
    own = [i for i in scored if i.get("manual_lock")]
    return (f"{len(scored)} of {len(d['iros'])} impacts, risks and opportunities were scored independently by a panel (up to {n} scorers each). The median of the panel's scores is used for each input. "
            + (f"For {len(div)} of them the scorers differed by two points or more on at least one input; these are marked 'wide spread' and were reviewed by the team. " if div else "The scorers were within one point of each other on every input. ")
            + (f"For {len(own)} the team set its own value in place of the panel median." if own else ""))


def _f(v, dec=2):
    return "–" if v is None else f"{v:.{dec}f}"


def changes(prev: dict | None, rows: list[dict], fy: str) -> str | None:
    """prev = {fy, name, material: [names]} of the previous approved assessment."""
    if not prev:
        return None
    now = {r["name"] for r in rows if r["material"]}
    old = set(prev["material"])
    added, removed = sorted(now - old), sorted(old - now)
    if not added and not removed:
        return f"The list of material topics is unchanged from the previous assessment ({prev['fy']})."
    parts = []
    if added:
        parts.append("newly material: " + ", ".join(added))
    if removed:
        parts.append("no longer material: " + ", ".join(removed))
    return f"Compared with the previous assessment ({prev['fy']}) - " + "; ".join(parts) + f". {len(now & old)} topic(s) remain material."


def governance_and_limits(a: dict) -> list[str]:
    out = ["<b>Governance.</b> The assessment is prepared by the sustainability team and approved by a designated approver before it is used; approval locks it and an administrator must give a reason to reopen it. Every change is recorded in an audit trail.",
           "<b>Review cycle.</b> The assessment should be reviewed each financial year and refreshed in full when the business, its value chain, stakeholder expectations or regulation change significantly."]
    lim = ["Scores reflect the views of the people who took part; a topic that few stakeholders were asked about may be under-represented.",
           "Topic suggestions from the sector profile and organisation data are a starting point and do not replace the organisation's own judgement."]
    if a["type"] == "financial":
        lim.append("Financial materiality was scored by the team and does not directly include stakeholders' views of impacts on people and the environment.")
    out.append("<b>Limitations.</b> " + " ".join(lim))
    return out
