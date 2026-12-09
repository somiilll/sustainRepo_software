"""GRI catalog (IDs, short titles, effective dates) - the join key for SustainRepo's KPI master.

KPIs in SustainRepo are identified as "<disclosure>: <year>", e.g. "201-1: 2016", so every disclosure here is emitted
in exactly that form (`disc_id`).

Data source: `gri_data.json`, generated from the full set of GRI Standards PDFs (disclosure numbers and titles taken from
each standard's table of contents; sector-standard topics and their cross-references from GRI 11-14). Only ids and short
titles are stored - GRI's requirement wording is NOT reproduced.

Versioning
- A *family* is the legacy topic number (e.g. "305"). Some are superseded: GRI 101 Biodiversity 2024 (replaces 304),
  GRI 102 Climate Change 2025 (replaces 305 and 201-2) and GRI 103 Energy 2025 (replaces 302).
- Effective dates in those standards are for *reports published on or after* the date (101: 1 Jan 2026; 102/103: 1 Jan 2027).
  A financial year's report is always published after the year ends, so a standard applies to a FY when the FY's last day
  is on/after the effective date (FY2025-26 ends 31 Mar 2026 -> GRI 101; FY2026-27 ends 31 Mar 2027 -> GRI 102/103).
- Sector-standard topics (GRI 11-14) without a GRI topic standard (Tailings, Land and resource rights, ...) are exposed
  as pseudo-families keyed by their topic number (e.g. "14.6").
"""
from __future__ import annotations

import json
import re
from datetime import date, datetime
from pathlib import Path

_DATA = json.loads((Path(__file__).with_name("gri_data.json")).read_text(encoding="utf-8"))
_STD: dict[str, list[dict]] = _DATA["standards"]
SECTOR_STANDARDS: dict[str, dict] = _DATA["sector"]

# family -> (theme, ESRS topic tags). ESRS tags are indicative (used for DMA labels only).
_META: dict[str, tuple[str, list[str]]] = {
    "201": ("Economic", ["G1"]), "202": ("Economic", ["S1"]), "203": ("Economic", ["S3"]), "204": ("Economic", ["G1"]),
    "101": ("Environment", ["E4"]), "102": ("Environment", ["E1"]), "103": ("Environment", ["E1"]),
    "205": ("Governance", ["G1"]), "206": ("Governance", ["G1"]), "207": ("Economic", ["G1"]),
    "301": ("Environment", ["E5"]), "302": ("Environment", ["E1"]), "303": ("Environment", ["E3"]), "304": ("Environment", ["E4"]),
    "305": ("Environment", ["E1", "E2"]), "306": ("Environment", ["E5"]), "306-2016": ("Environment", ["E2", "E3"]), "308": ("Environment", ["E1", "E2", "E3", "E4", "E5"]),
    "401": ("Social", ["S1"]), "402": ("Social", ["S1"]), "403": ("Social", ["S1"]), "404": ("Social", ["S1"]), "405": ("Social", ["S1"]),
    "406": ("Social", ["S1"]), "407": ("Social", ["S1", "S2"]), "408": ("Social", ["S1", "S2"]), "409": ("Social", ["S1", "S2"]),
    "410": ("Social", ["S3"]), "411": ("Social", ["S3"]), "413": ("Social", ["S3"]), "414": ("Social", ["S2"]), "415": ("Governance", ["G1"]),
    "416": ("Social", ["S4"]), "417": ("Social", ["S4"]), "418": ("Social", ["S4"]),
}
# legacy family -> replacing standard number (GRI 101/102/103 are topics of their own, as in GRI Reporting; used to translate legacy ids)
_REPLACED_BY = {"304": "101", "305": "102", "302": "103"}
RETAINED = {"305": ["305-6", "305-7"]}
# the legacy-standard year used (GRI 306 exists as 2016 and 2020; 2020 is in force)
_LEGACY_YEAR = {"306": "2020", "306-2016": "2016"}   # 306-2016: the earlier Effluents and Waste standard, a topic of its own

_MONTHS = {m: i for i, m in enumerate(["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], 1)}


def _parse_date(s: str | None, default: str = "2016-07-01") -> str:
    if not s:
        return default
    d, m, y = s.split()
    return date(int(y), _MONTHS[m], int(d)).isoformat()


def disc_id(no: str, year: str) -> str:
    """The KPI-master key format, e.g. '201-1: 2016'."""
    return f"{no}: {year}"


def _disclosures(std: dict) -> list[dict]:
    return [{"no": d["no"], "id": disc_id(d["no"], std["year"]), "title": d["title"]} for d in std["disclosures"]]


# sector-only topic -> theme (so the library can colour/filter them)
_SECTOR_THEME = {
    "tailings": "Environment", "soil": "Environment", "pesticides": "Environment", "animal": "Environment", "closure": "Environment",
    "asset integrity": "Environment", "critical incident": "Social", "land": "Social", "artisanal": "Social", "conflict": "Social",
    "food security": "Social", "living income": "Social",
}

# How a sector-standard topic maps onto GRI topic families (curated from the cross-references in GRI 11-14; the raw
# cross-references include "see also" noise, e.g. air emissions -> customer health). Titles are matched by keyword.
SECTOR_TOPIC_MAP: list[tuple[str, list[str]]] = [
    ("food security", []), ("conflict-affected", []),
    ("climate change", ["305", "302"]), ("climate adaptation", ["305"]), ("emissions", ["305"]), ("air emissions", ["305"]),
    ("natural ecosystem", ["304"]), ("biodiversity", ["304"]), ("waste", ["306"]), ("water", ["303"]),
    ("economic impacts", ["201", "202", "203", "204"]), ("economic inclusion", ["201", "203", "204"]), ("supply chain traceability", ["204"]),
    ("local communities", ["413"]), ("indigenous", ["411"]), ("security", ["410"]), ("occupational health", ["403"]),
    ("employment practices", ["401", "402", "404"]), ("non-discrimination", ["405", "406"]), ("forced", ["409"]), ("child labor", ["408"]),
    ("freedom of association", ["407"]), ("anti-corruption", ["205"]), ("anti-competitive", ["206"]), ("payments to governments", ["207", "201"]),
    ("public policy", ["415"]), ("food safety", ["416"]),
]


def _build() -> tuple[dict[str, dict], dict[str, dict]]:
    fams: dict[str, dict] = {}
    for fam, (theme, esrs) in _META.items():
        number = fam.split("-")[0]
        legacy = next(s for s in _STD[number] if s["year"] == _LEGACY_YEAR.get(fam, s["year"]))
        # 304 has no PDF (withdrawn from the consolidated set) - handled below
        fams[fam] = {"family": fam, "kind": "gri", "title": legacy["title"], "theme": theme, "esrs": esrs,
                     "versions": [{"standard": f"GRI {number}", "year": legacy["year"], "effective_from": _parse_date(legacy.get("effective")),
                                   "provisional": False,
                                   "disclosures": [d for d in _disclosures(legacy) if fam != "306-2016" or d["no"] == "306-3"]}]}
    # sector-specific pseudo-families (topics with no GRI topic standard)
    for num, sec in SECTOR_STANDARDS.items():
        for t in sec["topics"]:
            if _gri_for_sector_topic(t["title"]):
                continue
            low = t["title"].lower()
            theme = next((v for k, v in _SECTOR_THEME.items() if k in low), "Social")
            fams[t["topic"]] = {"family": t["topic"], "kind": "sector", "title": f"{t['title']} (GRI {num})", "theme": theme, "esrs": [],
                                "sector_std": num, "versions": [{"standard": f"GRI {num}", "year": sec["year"], "effective_from": "2022-01-01", "provisional": False,
                                                                   "disclosures": [{"no": i, "id": disc_id(i, sec["year"]), "title": f"Additional sector disclosure {i}"} for i in t["sector_disclosures"]]}]}
    general = {
        "GRI 2": {"year": "2021", "disclosures": _disclosures(_STD["2"][0])},
        "GRI 3": {"year": "2021", "disclosures": _disclosures(_STD["3"][0])},
    }
    return fams, general


def _gri_for_sector_topic(title: str) -> list[str]:
    low = title.lower()
    for key, fams in SECTOR_TOPIC_MAP:
        if key in low:
            return fams
    return []


def gri_families_for_sector_topic(title: str) -> list[str]:
    return _gri_for_sector_topic(title)


# GRI 304 (2016) was withdrawn from the consolidated set; its disclosures are kept so existing KPIs still match.
_STD.setdefault("304", [{"standard": "GRI 304", "year": "2016", "title": "Biodiversity", "effective": "1 July 2018", "disclosures": [
    {"no": "304-1", "title": "Operational sites in or adjacent to protected areas"},
    {"no": "304-2", "title": "Significant impacts of activities, products and services on biodiversity"},
    {"no": "304-3", "title": "Habitats protected or restored"},
    {"no": "304-4", "title": "IUCN Red List species and national conservation list species"}]}])

FAMILIES, GENERAL = _build()
GRI3_NO_MGMT = "3-3: 2021"


def active_standard(family: str, today: date | None = None) -> dict:
    """The standard in force TODAY for this family (what the library shows). Reports are published after year end,
    so a financial year's scope uses standard_for(family, fy_end(fy)) instead."""
    return standard_for(family, today or date.today())


def remap(families: list[str], fy: str | None = None) -> list[str]:
    """Translate legacy topic ids (from sector rules / ESRS lists) to the topics GRI Reporting has: 304 -> 101; 305 -> 102 + 305 and
    302 -> 103 once those standards are in force for the FY (305-6/305-7 stay in 305; GRI 103 fully replaces 302)."""
    end = fy_end(fy) if fy else date.today()
    in_force = lambda n: date.fromisoformat(_parse_date(_STD[n][0].get("effective"))) <= end  # noqa: E731
    out: list[str] = []
    for f in families:
        t = ["101"] if f == "304" else (["102", "305"] if in_force("102") else ["305"]) if f == "305" else (["103"] if in_force("103") else ["302"]) if f == "302" else [f]
        out += [x for x in t if x not in out]
    return out


def std_no(family: str | None, fy: str | None = None) -> str | None:
    """Number shown for a topic: the standard in force for the FY ('102' for family 305 in FY 2026-27); sector topics keep their own id."""
    if not family or family not in FAMILIES or "." in str(family):
        return family
    return standard_for(family, fy_end(fy) if fy else date.today())["standard"].replace("GRI ", "")


def library(fy: str | None = None) -> list[dict]:
    """All topic families for the topic picker, showing the standard in force for the FY (today when no FY is given): GRI topic
    standards first, then sector-specific topics."""
    out = []
    for f in FAMILIES.values():
        v = standard_for(f["family"], fy_end(fy) if fy else date.today())
        out.append({"family": f["family"], "kind": f["kind"], "title": f["title"], "theme": f["theme"], "esrs": f["esrs"],
                    "standard": v["standard"], "year": v["year"], "disclosure_count": len(v["disclosures"])})
    return sorted(out, key=lambda x: (x["kind"] != "gri", [int(p) for p in re.split(r"[.-]", x["family"])]))


def fy_end(fy: str) -> date:
    """'FY 2026-2027' (Indian FY, Apr-Mar) -> 2027-03-31; 'CY 2026' (calendar year) -> 2026-12-31."""
    digits = "".join(ch if ch.isdigit() else " " for ch in fy).split()
    year = int(digits[0])
    if year < 100:
        year += 2000
    return date(year, 12, 31) if fy.strip().upper().startswith("CY") else date(year + 1, 3, 31)


def fy_start(fy: str) -> date:
    e = fy_end(fy)
    return date(e.year, 1, 1) if fy.strip().upper().startswith("CY") else date(e.year - 1, 4, 1)


def standard_for(family: str, ref: date) -> dict:
    """Newest version of the family whose effective date is on or before `ref` (use fy_end(fy): reports are published after year end)."""
    fam = FAMILIES[family]
    chosen = fam["versions"][0]
    for v in fam["versions"][1:]:
        if date.fromisoformat(v["effective_from"]) <= ref:
            chosen = v
    return chosen


def legacy_disclosures(family: str) -> list[dict]:
    return FAMILIES[family]["versions"][0]["disclosures"]


def family_disclosure_ids(family: str) -> list[str]:
    return [d["id"] for d in legacy_disclosures(family)]


def sector_topics(num: str) -> list[dict]:
    """Topics of a sector standard with the GRI families they map to (for suggestions)."""
    out = []
    for t in SECTOR_STANDARDS[num]["topics"]:
        fams = _gri_for_sector_topic(t["title"])
        out.append({"topic": t["topic"], "title": t["title"], "families": fams or [t["topic"]], "sector_only": not fams})
    return out
