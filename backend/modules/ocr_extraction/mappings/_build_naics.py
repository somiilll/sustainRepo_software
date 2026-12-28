"""Builds naics_2017.json from three US Census files (https://www.census.gov/naics/):

    2017 NAICS 6-Digit Alphabetic Keyword File (.xlsx)  -> products of each industry
    2017_NAICS_Descriptions.xlsx                        -> industry definitions and illustrative examples
    2017_NAICS_Manual.pdf                               -> excluded activities ("Cross-References"), needs pdftotext

    python mappings/_build_naics.py keywords.xlsx descriptions.xlsx manual.pdf
"""
import json
import re
import subprocess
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
FURNITURE = re.compile(r"^(\d{1,6}|T|T—.*|census\.gov/naics|NORTH AMERICAN INDUSTRY CLASSIFICATION SYSTEM)?$")
SECTION = re.compile(r"^(\d{6}) [A-Z]")
SECTION_END = re.compile(r"^(This (U\.S\. )?(industry|industry group|subsector) comprises|The Sector as a Whole|See industry description)")
CROSS_REFERENCE = re.compile(r"^(?:Establishments primarily engaged in )?(.+?)(?:-{1,2}| )(?:are|is) classified\b(.*)$")


def _clean(text) -> str:
    return " ".join(re.sub(r"[\uf000-\uf8ff]", " ", str(text or "")).split())      # the manual's list bullets are private-use glyphs


def _title(text) -> str:
    return re.sub(r"(?<=[a-z)])T$", "", _clean(text))      # "T" marks titles shared with Canada and Mexico


def _rows(path: str):
    return openpyxl.load_workbook(path, read_only=True).worksheets[0].iter_rows(min_row=2, values_only=True)


def products(path: str) -> dict[str, dict]:
    industries: dict[str, dict] = {}
    for _, code, title, entry, *_ in _rows(path):
        code = _clean(code)
        if not (code.isdigit() and title):
            continue
        industry = industries.setdefault(code, {"title": _title(title), "items": []})
        if entry:
            industry["items"].append(_clean(entry))
    return industries


def definitions(path: str) -> dict[str, tuple[str, str, list[str]]]:
    """code -> (title, definition, illustrative examples), for every level of the classification."""
    out = {}
    for code, title, text, *_ in _rows(path):
        body = str(text or "").split("Cross-References")[0]
        definition, _, examples = body.partition("Illustrative Examples:")
        out[_clean(code)] = (_title(title), _clean(definition), [_clean(e) for e in examples.split("\n") if _clean(e)])
    return out


def _sections(manual: str) -> dict[str, list[str]]:
    text = subprocess.run(["pdftotext", manual, "-"], capture_output=True, check=True, text=True).stdout
    sections: dict[str, list[str]] = {}
    current = None
    for line in (_clean(x) for x in text.split("\n")):
        if header := SECTION.match(line):
            current = sections.setdefault(header[1], [])
        elif SECTION_END.match(line) and current and any("Cross-References" in x for x in current):
            current = None
        elif current is not None and not FURNITURE.match(line):
            current.append(line)
    return sections


def cross_references(manual: str) -> dict[str, list[list[str]]]:
    """code -> [[excluded activity, code of the industry it belongs to], ...]."""
    out = {}
    for code, lines in _sections(manual).items():
        _, found, block = _clean(" ".join(lines)).partition("Cross-References.")
        block = block.replace("U.S.", "US")
        _, listed, after = block.partition("Establishments primarily engaged in--")
        if listed:
            block = after      # the PDF's columns can put illustrative examples between the heading and the list
        elif "Establishments" in block:
            block = block[block.index("Establishments"):]
        excluded = []
        for sentence in re.split(r"(?<=[;.]) (?=[A-Z])", block) if found else []:
            if match := CROSS_REFERENCE.match(sentence.strip()):
                target = re.search(r"\b\d{2,6}\b", match[2])
                excluded.append([match[1].strip(" ,"), target[0] if target else ""])
        if excluded:
            out[code] = excluded
    return out


def _tokens(text: str) -> set[str]:
    return set(re.findall(r"[a-z]+", re.sub(r"\(except[^)]*\)", " ", text.lower()))) - {"manufacturing", "and", "or", "from", "of"}


def _contradicts(activity: str, items: list[str]) -> bool:
    """An industry cannot exclude a product it lists itself: such a row is a layout error of the PDF."""
    wanted = _tokens(activity)
    return any(wanted <= _tokens(item) for item in items)


def build(keywords: str, descriptions: str, manual: str) -> dict:
    industries, defined, excluded = products(keywords), definitions(descriptions), cross_references(manual)
    for code, (title, definition, examples) in defined.items():
        if len(code) != 6 or not code.isdigit():
            continue
        industry = industries.setdefault(code, {"title": title, "items": []})
        known = {i.lower() for i in industry["items"]}
        industry["definition"] = definition
        industry["items"] += [e for e in examples if e.lower() not in known]
        industry["excludes"] = [row for row in excluded.get(code, []) if not _contradicts(row[0], industry["items"])]
    referenced = {see for rows in excluded.values() for _, see in rows}
    return {"_about": "NAICS 2017 (US Census): definition, products and excluded activities of each industry.", "edition": 2017,
            "aliases": ALIASES, "titles": {c: defined[c][0] for c in sorted(referenced) if c in defined}, "industries": industries}


if __name__ == "__main__":
    OUT.write_text(json.dumps(build(*sys.argv[1:4]), ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
