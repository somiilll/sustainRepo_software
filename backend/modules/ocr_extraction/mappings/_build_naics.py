"""Builds naics_2017.json from the Census "2017 NAICS 6-Digit Alphabetic Keyword File" (.xlsx).

    python mappings/_build_naics.py path/to/file.xlsx
"""
import json
import sys
from pathlib import Path

import openpyxl

OUT = Path(__file__).with_name("naics_2017.json")
# Factor names that are not a NAICS title word for word, and the codes each one stands for.
ALIASES = {
    "Bus,Transit and Ground Passenger Transportation": ["485111", "485112", "485113", "485119", "485210", "485310", "485320", "485410", "485510", "485991", "485999"],
    "Freight Air Transportation": ["481112", "481212"],
    "Passenger Air Transportation": ["481111", "481211"],
    "Freight Truck Transportation": ["484110", "484121", "484122", "484210", "484220", "484230"],
    "Lessors of Nonresidential Buildings (excpet Miniwarehouses)": ["531120"],
    "Pipeline Transportation of Petroleum and any other products": ["486110", "486910", "486990"],
    "Support Activites for Printing": ["323120"],
    "Water Freight Transportation": ["483111", "483113", "483211"],
    "Water Passenger Transportation": ["483112", "483114", "483212"],
}


def build(source: str) -> dict:
    industries: dict[str, dict] = {}
    rows = openpyxl.load_workbook(source, read_only=True).worksheets[0].iter_rows(min_row=2, values_only=True)
    for _, code, title, entry, *_ in rows:
        code = str(code or "").strip()
        if not (code.isdigit() and title):
            continue
        industry = industries.setdefault(code, {"title": " ".join(str(title).split()), "items": []})
        if entry:
            industry["items"].append(" ".join(str(entry).split()))
    return {"_about": "NAICS 2017 index entries (US Census): what each industry covers.", "edition": 2017,
            "aliases": ALIASES, "industries": industries}


if __name__ == "__main__":
    OUT.write_text(json.dumps(build(sys.argv[1]), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
