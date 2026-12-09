"""UN Sustainable Development Goals linked to GRI topic standards.

Source: GRI, "Linking the SDGs and the GRI Standards" (last updated March 2020), the disclosure-level tables per goal.
A GRI topic is linked to a goal when at least one of its disclosures appears under that goal. The goal list per standard below was read
from that document, not written from memory. GRI 308 and 412 are not in the document, so they carry no SDG link.
"""
from __future__ import annotations

import re

SDG_NAMES = {
    1: "No poverty", 2: "Zero hunger", 3: "Good health and well-being", 4: "Quality education", 5: "Gender equality", 6: "Clean water and sanitation",
    7: "Affordable and clean energy", 8: "Decent work and economic growth", 9: "Industry, innovation and infrastructure", 10: "Reduced inequalities",
    11: "Sustainable cities and communities", 12: "Responsible consumption and production", 13: "Climate action", 14: "Life below water",
    15: "Life on land", 16: "Peace, justice and strong institutions", 17: "Partnerships for the goals",
}

BY_GRI: dict[str, list[int]] = {
    "201": [8, 9, 13], "202": [1, 5, 8], "203": [1, 3, 5, 8, 9, 11], "204": [8], "205": [16], "206": [16], "207": [1, 10, 17],
    "101": [6, 14, 15], "102": [3, 12, 13, 14, 15], "103": [7, 8, 12, 13], "301": [8, 12], "302": [7, 8, 12, 13], "303": [6, 12], "304": [6, 14, 15], "305": [3, 12, 13, 14, 15], "306": [3, 6, 12, 14, 15], "306-2016": [3, 6, 12, 14, 15], "307": [16],
    "401": [3, 5, 8, 10], "402": [8], "403": [3, 8, 16], "404": [4, 5, 8, 10], "405": [5, 8, 10], "406": [5, 8], "407": [8], "408": [8, 16], "409": [8],
    "410": [16], "411": [2], "413": [1, 2], "414": [5, 8, 16], "415": [16], "416": [16], "417": [12, 16], "418": [16],
}


def sdgs_for(*families) -> list[int]:
    """SDG numbers for one or more GRI topic families ('305', or a list of them). Unknown families give nothing."""
    out: set[int] = set()
    for f in families:
        for x in (f if isinstance(f, (list, tuple)) else [f]):
            if x:
                out.update(BY_GRI.get(re.split(r"[.-]", str(x))[0], []))
    return sorted(out)
