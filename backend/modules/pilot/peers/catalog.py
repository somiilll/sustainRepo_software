"""The KPIs compared between companies.

Extracted KPIs are read from a peer's BRSR report (the BRSR format prints them in fixed tables).
Derived KPIs are worked out by code from extracted ones, so every company is measured the same way.
Only ratios and rates are ranked: absolute totals depend on company size and are shown for context.

`hint` is what the search matches against the report's tables, so it uses the wording of the BRSR template
itself (its row labels), not the wording of the KPI. Tables often have no useful text above them.
"""

SAFETY_HINT = "Safety related incidents Lost Time Injury Frequency Rate (LTIFR) (per one million-person hours worked) Employees Workers Total recordable work-related injuries No. of fatalities"
HEADCOUNT_HINT = ("Permanent (D) Other than Permanent (E) Total employees (D + E) Permanent (F) Other than Permanent (G) "
                  "Total workers (F + G) Male Female No. (B) % (B/A)")
WASTE_HINT = ("Total waste generated Plastic waste (A) E-waste (B) Bio-medical waste (C) Battery waste Other Hazardous waste "
              "Please specify if any Other Non-hazardous waste generated Total (A+B+C+D+E+F+G+H) metric tonnes")

# kind decides the canonical unit (see units.py): money -> INR crore, ghg -> tCO2e, energy -> GJ,
# water -> kL, mass -> tonnes, count / rate / percent -> as printed.
EXTRACTED = [
    {"id": "turnover", "label": "Turnover", "kind": "money", "group": "general", "in_text": True,
     "hint": "turnover of the company in rupees, CSR details, Section A",
     "aka": "Revenue from operations Total revenue Total income Net sales",
     "where": "Section A, CSR details: 'Turnover (in Rs.)', often a sentence such as 'Turnover (in Rs.): 61,542 crore'. "
              "That CSR line is often the standalone company only: when the report also prints consolidated turnover or revenue from operations "
              "elsewhere (product table, financial highlights), use the consolidated figure. "
              "Quote only the figure; the unit is the word after it (crore, lakh) or the bracket before it. "
              "When the report has no turnover line, use 'Revenue from operations' and, failing that, total revenue or total income, "
              "and say in the caveat which one it is."},
    {"id": "employees_total", "label": "Permanent employees", "kind": "count", "group": "general", "hint": HEADCOUNT_HINT,
     "where": "Section A, 'Employees and workers (including differently abled)': row 'Permanent (D)', column Total (A). "
              "Not the table headed 'Differently abled employees and workers'."},
    {"id": "employees_female", "label": "Permanent employees, female", "kind": "count", "group": "general", "hint": HEADCOUNT_HINT,
     "where": "Same row 'Permanent (D)', column Female No. (C)."},
    {"id": "board_women_pct", "label": "Women on the Board", "kind": "percent", "group": "general",
     "hint": "Participation Inclusion Representation of women Board of Directors Key Management Personnel Total (A) No. (B) % (B/A)",
     "where": "Section A, 'Participation/Inclusion/Representation of women': row 'Board of Directors', the '% (B/A)' column."},
    {"id": "employee_turnover", "label": "Employee turnover rate", "kind": "percent", "group": "general",
     "hint": "Turnover rate for permanent employees and workers Permanent Employees Permanent Workers Male Female Total",
     "where": "Section A, 'Turnover rate for permanent employees and workers': row 'Permanent Employees', the Total column "
              "under the reporting year (not the previous years)."},
    {"id": "scope1", "label": "Scope 1 emissions", "kind": "ghg", "group": "climate",
     "hint": "greenhouse gas emissions scope 1 scope 2 intensity total scope 1 emissions",
     "where": "Principle 6: row 'Total Scope 1 emissions'. If the cell lists a gas break-up with a 'Total', cite that cell."},
    {"id": "scope2", "label": "Scope 2 emissions", "kind": "ghg", "group": "climate",
     "hint": "greenhouse gas emissions scope 1 scope 2 intensity total scope 2 emissions",
     "where": "Principle 6: row 'Total Scope 2 emissions'."},
    {"id": "energy_total", "label": "Total energy consumed", "kind": "energy", "group": "climate",
     "hint": "total energy consumption renewable non-renewable sources energy intensity",
     "where": "Principle 6: row 'Total energy consumed (A+B+C+D+E+F)'."},
    {"id": "energy_renewable", "label": "Energy from renewable sources", "kind": "energy", "group": "climate",
     "hint": "total energy consumption renewable non-renewable sources energy intensity",
     "where": "Principle 6: row 'Total energy consumed from renewable sources (A+B+C)'."},
    {"id": "water_withdrawal", "label": "Water withdrawal", "kind": "water", "group": "resources",
     "hint": "water withdrawal by source kilolitres total volume of water withdrawal consumption",
     "where": "Principle 6: row 'Total volume of water withdrawal'."},
    {"id": "water_consumption", "label": "Water consumption", "kind": "water", "group": "resources",
     "hint": "water withdrawal by source kilolitres total volume of water withdrawal consumption",
     "where": "Principle 6: row 'Total volume of water consumption'."},
    {"id": "waste_generated", "label": "Total waste generated", "kind": "mass", "group": "resources", "hint": WASTE_HINT,
     "where": "Principle 6: row 'Total (A+B+C+D+E+F+G+H)' of waste generated, not waste recovered or disposed."},
    {"id": "waste_recovered", "label": "Waste recovered", "kind": "mass", "group": "resources",
     "hint": "For each category of waste generated total waste recovered through recycling re-using or other recovery operations "
             "Category of waste (i) Recycled (ii) Re-used (iii) Other recovery operations Total",
     "where": "Principle 6: the 'Total' row of the table of waste recovered through recycling, re-using or other recovery operations "
              "(Recycled + Re-used + Other recovery operations). Not the waste generated table and not the disposal table."},
    {"id": "ewaste", "label": "E-waste", "kind": "mass", "dash_zero": True, "group": "resources", "hint": WASTE_HINT,
     "where": "Principle 6: row 'E-waste (B)' of waste generated, in metric tonnes. A printed zero or 'Nil' is a figure."},
    {"id": "biomedical_waste", "label": "Bio-medical waste", "kind": "mass", "dash_zero": True, "group": "resources", "hint": WASTE_HINT,
     "where": "Principle 6: row 'Bio-medical waste (C)' of waste generated, in metric tonnes."},
    {"id": "battery_waste", "label": "Battery waste", "kind": "mass", "dash_zero": True, "group": "resources", "hint": WASTE_HINT,
     "where": "Principle 6: row 'Battery waste (E)' of waste generated, in metric tonnes."},
    {"id": "radioactive_waste", "label": "Radioactive waste", "kind": "mass", "dash_zero": True, "group": "resources", "hint": WASTE_HINT,
     "where": "Principle 6: row 'Radioactive waste (F)' of waste generated, in metric tonnes."},
    {"id": "hazardous_waste", "label": "Other hazardous waste", "kind": "mass", "dash_zero": True, "group": "resources", "hint": WASTE_HINT,
     "where": "Principle 6: row 'Other Hazardous waste. Please specify, if any. (G)' of waste generated, in metric tonnes."},
    {"id": "ghg_intensity_printed", "label": "GHG intensity (as printed)", "kind": "ghg_int", "group": "climate",
     "hint": "total scope 1 and scope 2 emission intensity per rupee of turnover tCO2e intensity",
     "where": "Principle 6: the row 'Total Scope 1 and Scope 2 emission intensity per rupee of turnover' (or per crore / per million). "
              "Only when the report prints this ratio; consolidated column first."},
    {"id": "energy_intensity_printed", "label": "Energy intensity (as printed)", "kind": "energy_int", "group": "climate",
     "hint": "energy intensity per rupee of turnover total energy consumed intensity",
     "where": "Principle 6: the row 'Energy intensity per rupee of turnover'. Only when the report prints this ratio."},
    {"id": "renewable_share_printed", "label": "Renewable energy share (as printed)", "kind": "percent", "group": "climate",
     "hint": "percentage share of renewable energy in total energy consumption",
     "where": "A printed percentage of renewable energy in total energy consumed. Leave out when the report prints only absolute figures."},
    {"id": "water_intensity_printed", "label": "Water intensity (as printed)", "kind": "water_int", "group": "climate",
     "hint": "water intensity per rupee of turnover water consumption intensity",
     "where": "Principle 6: the row 'Water intensity per rupee of turnover'. Only when the report prints this ratio."},
    {"id": "waste_intensity_printed", "label": "Waste intensity (as printed)", "kind": "waste_int", "group": "resources", "hint": WASTE_HINT +
     " Waste intensity per rupee of turnover (Total waste generated / Revenue from operations)",
     "where": "Principle 6: the row 'Waste intensity per rupee of turnover' (total waste generated / revenue from operations). "
              "Only when the report prints this ratio; not the PPP, physical-output, recovered or disposed ratios."},
    {"id": "women_share_printed", "label": "Women among permanent employees (as printed)", "kind": "percent", "group": "general",
     "hint": HEADCOUNT_HINT,
     "where": "Section A, 'Employees and workers': row 'Permanent (D)', the percentage printed under Female, '% (C/A)'. "
              "Only when the report prints it; not the Male percentage and not the workers table."},
    {"id": "ltifr", "label": "LTIFR, employees", "kind": "rate", "group": "safety", "hint": SAFETY_HINT,
     "where": "Principle 3: 'Lost Time Injury Frequency Rate (LTIFR)', Employees line."},
    {"id": "ltifr_workers", "label": "LTIFR, workers", "kind": "rate", "group": "safety", "hint": SAFETY_HINT,
     "where": "Principle 3: 'Lost Time Injury Frequency Rate (LTIFR)', Workers line."},
    {"id": "fatalities", "label": "Fatalities, employees", "kind": "count", "group": "safety", "hint": SAFETY_HINT,
     "where": "Principle 3: 'No. of fatalities', Employees line."},
]

# better: which direction is good. None = not ranked.
DERIVED = [
    {"id": "scope12", "label": "Scope 1 + 2 emissions", "unit": "tCO2e", "better": None,
     "formula": "Scope 1 + Scope 2", "needs": ["scope1", "scope2"]},
    {"id": "ghg_intensity", "label": "GHG intensity", "unit": "tCO2e per ₹ crore", "better": "low",
     "formula": "(Scope 1 + Scope 2) ÷ turnover", "needs": ["scope1", "scope2", "turnover"]},
    {"id": "scope1_intensity", "label": "Scope 1 intensity", "unit": "tCO2e per ₹ crore", "better": "low",
     "formula": "Scope 1 ÷ turnover", "needs": ["scope1", "turnover"]},
    {"id": "scope2_intensity", "label": "Scope 2 intensity", "unit": "tCO2e per ₹ crore", "better": "low",
     "formula": "Scope 2 ÷ turnover", "needs": ["scope2", "turnover"]},
    {"id": "energy_intensity", "label": "Energy intensity", "unit": "GJ per ₹ crore", "better": "low",
     "formula": "Total energy ÷ turnover", "needs": ["energy_total", "turnover"]},
    {"id": "renewable_share", "label": "Renewable energy share", "unit": "%", "better": "high",
     "formula": "Renewable energy ÷ total energy × 100", "needs": ["energy_renewable", "energy_total"]},
    {"id": "water_intensity", "label": "Water consumption intensity", "unit": "kL per ₹ crore", "better": "low",
     "formula": "Water consumption ÷ turnover", "needs": ["water_consumption", "turnover"]},
    {"id": "water_withdrawal_intensity", "label": "Water withdrawal intensity", "unit": "kL per ₹ crore", "better": "low",
     "formula": "Water withdrawal ÷ turnover", "needs": ["water_withdrawal", "turnover"]},
    {"id": "waste_intensity", "label": "Waste intensity", "unit": "tonnes per ₹ crore", "better": "low",
     "formula": "Total waste generated ÷ turnover", "needs": ["waste_generated", "turnover"]},
    {"id": "waste_recovery_rate", "label": "Waste recovery rate", "unit": "%", "better": "high",
     "formula": "Waste recovered ÷ total waste generated × 100", "needs": ["waste_recovered", "waste_generated"]},
    {"id": "hazardous_share", "label": "Hazardous waste share", "unit": "%", "better": "low",
     "formula": "Hazardous waste (E-waste + bio-medical + battery + radioactive + other hazardous) ÷ total waste generated × 100",
     "needs": ["ewaste", "biomedical_waste", "battery_waste", "radioactive_waste", "hazardous_waste", "waste_generated"]},
    {"id": "women_share", "label": "Women among permanent employees", "unit": "%", "better": "high",
     "formula": "Female ÷ total permanent employees × 100", "needs": ["employees_female", "employees_total"]},
]

# extracted KPIs that are already comparable between companies
RANKED_DIRECT = {"ltifr": "low", "ltifr_workers": "low", "board_women_pct": "high", "employee_turnover": "low"}

# a part cannot be larger than the whole it belongs to; a figure more than JUMP times its previous year is probably a unit slip
PARTS = [("energy_renewable", "energy_total"), ("employees_female", "employees_total"),
         ("hazardous_waste", "waste_generated"), ("waste_recovered", "waste_generated")]
HAZARDOUS = ("ewaste", "biomedical_waste", "battery_waste", "radioactive_waste", "hazardous_waste")
JUMP = 10

BY_ID = {k["id"]: k for k in EXTRACTED}
GROUPS = ["general", "climate", "resources", "safety"]
PERCENT_DERIVED = {"renewable_share", "waste_recovery_rate", "hazardous_share", "women_share"}


def derive(values: dict[str, float | None]) -> dict[str, float | None]:
    """Derived KPIs from canonical values. A missing or zero input gives None, never a guess.

    A share above 100% means a number was read from the wrong row; it is dropped rather than shown.
    """
    v = values.get

    def ratio(num: float | None, den: float | None, scale: float = 1.0) -> float | None:
        return None if num is None or not den else num / den * scale

    s12 = None if v("scope1") is None or v("scope2") is None else v("scope1") + v("scope2")
    out = {
        "scope12": s12,
        "ghg_intensity": ratio(s12, v("turnover")),
        "scope1_intensity": ratio(v("scope1"), v("turnover")),
        "scope2_intensity": ratio(v("scope2"), v("turnover")),
        "energy_intensity": ratio(v("energy_total"), v("turnover")),
        "renewable_share": ratio(v("energy_renewable"), v("energy_total"), 100),
        "water_intensity": ratio(v("water_consumption"), v("turnover")),
        "water_withdrawal_intensity": ratio(v("water_withdrawal"), v("turnover")),
        "waste_intensity": ratio(v("waste_generated"), v("turnover")),
        "waste_recovery_rate": ratio(v("waste_recovered"), v("waste_generated"), 100),
        "hazardous_share": ratio(None if any(v(k) is None for k in HAZARDOUS) else sum(v(k) for k in HAZARDOUS), v("waste_generated"), 100),
        "women_share": ratio(v("employees_female"), v("employees_total"), 100),
    }
    for k in PERCENT_DERIVED:
        if out[k] is not None and not (0 <= out[k] <= 100):
            out[k] = None
    return out
