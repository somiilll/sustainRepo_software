"""The whole flow for one upload batch (one 'job'):

  files -> normalise -> (sheets: layout map + apply | documents: vision read + cross-checks) -> raw items
        -> group -> classify once per group -> rows (formula fields, companions, splits) -> checks -> review status

Pure orchestration: no web framework, no database other than the Memory interface. Emergent wraps run() in its
background-job runner and stores the returned rows in its staging collection.
"""
from __future__ import annotations

from functools import lru_cache

import re
import time
import uuid
from collections import Counter
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from pathlib import Path

from . import environment, product, rowfacts, wastepair
from . import crosscheck, extract, layout, llm, normalise, rowscan, rowstate, schema, usage
from . import facilities as fac_mod
from .config import load
from .decider.cascade import Classifier
from .decider.factors import _fit, clear_descriptor_notes, row_parts, settle_factor
from .derive import co2_share, companion_specs
from .fields import capacity_conversion
from .fields import build_calc, display_quantity
from .group import UNREADABLE_KEY, group_items
from . import plausibility
from .facilities import apply_choice, resolve as resolve_facility
from .periods import fy_start_year
from .units import detect_decimal_comma, to_canonical
from . import energyrow, fuelfit
from .validate import doc_key, finish, resolve_period, row_checks

UNREADABLE_DECISION = {"activity_id": None, "confidence": 0.0, "source": "none", "context": {}, "alternatives": [],
                       "reason": "The row could not be read, so it was not classified", "question": "This row could not be read - enter or fix its values"}


class JobCancelled(Exception):
    """The customer cancelled the job."""


class OutOfCredits(Exception):
    """The customer's balance ran out during a job."""


CHECKPOINT_EVERY = 200      # distinct items in one part: classified, saved and shown together
READERS, PARTS_AT_ONCE = 4, 2
IGNORED_KEY = "__ignored__"      # credit notes and reversals: never classified
DOUBT_KEY = "__unclear__"        # ditto marks, missing names, moved columns: asked, never guessed
DOUBT_DECISION = {"activity_id": None, "confidence": 0.0, "source": "none", "context": {}, "alternatives": [],
                  "question": "This row is not clear. Enter the item and check the values.", "reason": "Unclear row"}
IGNORED_DECISION = {"activity_id": None, "confidence": 0.0, "source": "none", "context": {}, "alternatives": [], "question": None, "reason": "Ignored line"}


def _answered(decision: dict) -> bool:
    """Only real answers are kept for a retry; a line the AI could not be reached for is tried again."""
    return decision.get("source") != "none" and "AI unavailable" not in (decision.get("reason") or "")


class Engine:
    def __init__(self, memory=None, org: str = "default", org_context: dict | None = None,
                 facilities: list[dict] | None = None, use_ai: bool = True, providers=None, reference_date=None, factors=None, factor_inputs=None, energy_rows: bool = False,
                 discharge_defaults: dict[str, str] | None = None):
        self.memory, self.org = memory, org
        self.discharge_defaults = discharge_defaults or {}      # facility id -> where its water is discharged
        self.reference_date = reference_date          # "today" for date checks; tests pin it
        self.org_context = org_context or {}
        self.facilities = facilities or []
        self.use_ai = use_ai
        self.classifier = Classifier(memory, org, self.org_context, use_ai=use_ai, providers=providers, factors=factors)
        self.factor_inputs = factor_inputs
        self.energy_rows = energy_rows
        self._alias_of = (lambda name: memory.get_facility_alias(org, name)) if memory is not None else None

    # ------------------------------------------------------------------ ingest
    def _ingest_sheet(self, path: Path, src: dict, metrics: dict) -> tuple[list[dict], dict]:
        """Tables are read with their detected layout and every layout row is re-checked against the row itself; everything else
        (and every row that fails the check) is read row by row. Each non-empty row ends with exactly one disposition - none is dropped."""
        info = {"tables": [], "warnings": [], "sheets": [], "source_rows": []}
        items: list[dict] = []
        is_facility = lambda s: fac_mod.names_a_facility(s, self.facilities, self._alias_of)   # noqa: E731
        grids = normalise.read_grids(path)
        limit = load().policy["limits"]["max_excel_rows"]
        if (total := sum(len(normalise.non_empty_rows(g)) for _, g, _ in grids)) > limit:
            raise ValueError(f"This file has {total:,} rows. The limit is {limit:,} rows - split the file.")
        for sheet, grid, hidden in ((s, part, h) for s, g, h in grids for part in normalise.split_side_by_side(g)):
            rows = normalise.non_empty_rows(grid)
            text_of = {no: " | ".join(str(v).strip() for v in cells if v is not None and str(v).strip()) for no, cells in rows}
            ctx = rowscan.Context(sheet=sheet, source=src, hidden=hidden, fy0=fy_start_year(sheet), facilities=self.facilities, alias_of=self._alias_of,
                                  decimal_comma=detect_decimal_comma(str(v) for _, c in rows for v in c if isinstance(v, str)))
            fate: dict[int, tuple[str, str | None]] = {}
            reread: dict[int, list[str]] = {}
            by_layout: list[dict] = []
            european = any(isinstance(v, str) and re.search(r"\d\.\d{3},\d", v) for _, c in rows for v in c)
            for t in normalise.tables_from_grid(sheet, grid, hidden):
                spec = layout.map_table(t, self.org, self.memory, self.use_ai and len(t.rows) >= 3, metrics)
                got = layout.apply_spec(t, spec, src) if spec["shape"] != "unknown" else []
                quality = layout.spec_quality(t, spec, got, is_facility) if got else {"ok": False, "signals": {}, "reasons": []}
                rejected = None
                if got and not quality["ok"]:
                    failed = [k for k, ok in quality["signals"].items() if not ok]
                    rejected = f"layout checks failed ({', '.join(failed)}): " + "; ".join(quality["reasons"][:2])
                elif got:
                    repeated = crosscheck.repeated_descriptions(got) if not spec.get("constant_description") else set()
                    bad: dict[int, list[str]] = {}
                    for it in got:
                        if it.get("doubt"):      # kept as it is: a second reading would have to guess
                            continue
                        res = crosscheck.check_item(it, grid[it["source"]["row"] - 1], ctx, repeated, from_row_text=spec.get("columns", {}).get("description") is not None and spec["shape"] != "column_items")
                        it["read_notes"] += res["notes"]
                        written = (it.get("raw") or {}).get("quantity", "")
                        if european and re.fullmatch(r"\d{1,3}\.\d{3}", written):      # the sheet uses both number styles
                            it["read_notes"].append(f"Quantity '{written}' can mean {it['quantity']:g} or {written.replace('.', '')} - confirm it")
                        if res["issues"]:
                            bad.setdefault(it["source"]["row"], []).extend(res["issues"])
                    if len(bad) >= 0.5 * len({it["source"]["row"] for it in got}):
                        rejected = "row-level cross-check failed: " + "; ".join(next(iter(bad.values()))[:2])
                    else:
                        reread.update(bad)
                        got = [it for it in got if it["source"]["row"] not in bad]
                if rejected:
                    info["warnings"].append(f"Sheet '{sheet}' row {t.first_row}: {rejected} - its rows were read one by one")
                    got = []
                elif got:
                    layout.remember(self.memory, self.org, t, spec)
                    fate.update({no: ("structure", "Column titles or sheet title") for no in t.meta_rows})
                    fate.update({no: ("summary", "Fuel filled is not counted: the fuel consumed column is used") for no in layout.filled_only_rows(t, spec)})
                info["tables"].append({"sheet": t.sheet, "first_row": t.first_row, "rows": len(t.rows), "shape": spec["shape"],
                                       "layout_source": spec["source"], "layout_score": round(spec.get("score", 0), 2), "items": len(got),
                                       "checks": quality["signals"], "rejected": rejected, "reread_rows": len(reread),
                                       "columns": {k: t.header[v] for k, v in spec.get("columns", {}).items() if v is not None and v < t.ncols}})
                info["warnings"] += spec.get("warnings", [])
                by_layout += got
            fate.update({it["source"]["row"]: ("read", None) for it in by_layout})
            left = []
            for no, cells in rows:
                if no in fate:
                    continue
                if layout.is_summary_row(cells, lambda no=no: grid[:no - 1]):
                    fate[no] = ("summary", "Summary row - restates the rows above, so it is not counted again")
                else:
                    left.append((no, cells))
            scanned, zero_rows = rowscan.scan_rows(left, ctx)
            fate.update({no: ("zero", "Every number in the row is 0 - nothing to record") for no in zero_rows})
            rowscan.interpret(scanned, metrics, self.use_ai)
            for it in scanned:
                no = it["source"]["row"]
                if no in reread:
                    it["source"]["reread"] = reread[no][:3]
                fate[no] = ({"extracted": "read_row_by_row", "needs_attention": "needs_attention", "unreadable": "couldnt_read", "failed": "failed"}[it["read_state"]],
                            "; ".join(it["read_notes"][:1]) or None)
            for it in by_layout:
                schema.validate_item(it)
            for no in (n for n, _ in rows if n not in fate):             # cannot happen; if it ever does it is reported, not hidden
                fate[no] = ("unaccounted", "This row was not processed")
            counts = Counter(d for d, _ in fate.values())
            mode = "unstructured" if not by_layout else "structured" if counts["read"] >= 0.8 * len(rows) else "mixed"
            info["sheets"].append({"sheet": sheet, "mode": mode, "non_empty_rows": len(rows), "re_read_rows": len(reread), **counts})
            info["source_rows"] += [{"file": src.get("file"), "sheet": sheet, "row": no, "disposition": d, "reason": why, "text": text_of[no][:200]}
                                    for no, (d, why) in sorted(fate.items()) if d in ("structure", "summary", "zero", "unaccounted")]
            items += by_layout + scanned
        return items, info

    @staticmethod
    def _import_report(docs: list[dict], rows: list[dict], states: dict) -> dict:
        """Source rows, extracted rows, categorised rows, rows needing attention, ignored rows and technical failures - kept apart."""
        sheets = [s for d in docs for s in d.get("sheets", [])]
        if not sheets:
            return {}
        total = lambda k: sum(s.get(k, 0) for s in sheets)          # noqa: E731
        ignored = {k: total(k) for k in ("structure", "summary", "zero")}
        with_records = {(r["source"].get("file"), r["source"].get("sheet"), r["source"].get("row")) for r in rows if not r.get("derived") and r["source"].get("sheet")}
        return {"source_rows": total("non_empty_rows"), "ignored": {**ignored, "total": sum(ignored.values())},
                "rows_with_records": len(with_records), "records": sum(1 for r in rows if not r.get("derived")),
                "extracted": states["extracted"] + states["categorised"], "categorised": states["categorised"],
                "needs_attention": states["needs_attention"], "couldnt_read": states["couldnt_read"], "technical_failures": states["failed"],
                "re_read_rows": total("re_read_rows"), "unaccounted": total("unaccounted"),
                "reconciled": len(with_records) + sum(ignored.values()) == total("non_empty_rows") and not total("unaccounted")}

    def _ingest_document(self, path: Path, src: dict, think: bool, metrics: dict) -> tuple[list[dict], dict]:
        pages, warns = normalise.read_pages(path, load().policy["limits"]["max_pages"])
        info = {"pages": len(pages), "warnings": warns, "quality": [p.quality for p in pages], "invoices": 0, "checks": []}
        bad = sorted({i for p in pages for i in p.quality["issues"]})
        if bad:
            info["warnings"].append("Image quality: " + ", ".join(bad) + (" - a clearer photo would help" if "blurry" in bad else ""))
        if not llm.enabled():
            raise llm.AIUnavailable("Reading documents needs ANTHROPIC_API_KEY")
        data = extract.read_document(pages, think, metrics)
        invs = data.get("invoices") or []
        if not think:
            invs = self._reread_failed(pages, invs, metrics, info)
        info["model"] = data.get("_model")
        if not data.get("readable", True):
            info["warnings"].append(f"Document not readable: {data.get('unreadable_reason')}")
        items = []
        for di, inv in enumerate(invs):
            chk = extract.cross_check(inv)
            info["checks"] += chk
            its = extract.to_items(inv, src, di)
            for it in its:
                it["doc_checks"] = chk
            items += its
        info["invoices"] = len(invs)
        if not invs and data.get("readable", True):
            info["warnings"].append("No invoice, bill or activity data found (for example a procedure, certificate or letter) - nothing to record")
            info["status_note"] = "no_activity"
        info["document_types"] = sorted({inv.get("document_type") for inv in invs if inv.get("document_type")})
        info["languages"] = sorted({inv.get("language") for inv in invs if inv.get("language")})
        return items, info

    @staticmethod
    def _reread_failed(pages: list, invs: list[dict], metrics: dict, info: dict) -> list[dict]:
        """Invoices whose numbers do not add up are re-read once with the stronger model - only their own pages; the
        re-read replaces the invoices on those pages when it has fewer failed checks."""
        crit = lambda xs: sum(1 for x in xs for c in extract.cross_check(x) if c.get("critical"))      # noqa: E731
        bad = [i for i, inv in enumerate(invs) if crit([inv])]
        if not bad:
            return invs
        page_sets = [extract.invoice_pages(invs[i]) for i in bad]
        targets: list[set] = []
        if any(not ps for ps in page_sets):
            targets = [set()]                                             # page unknown: re-read the whole document
        else:
            for ps in page_sets:
                hit = next((t for t in targets if t & ps), None)
                hit.update(ps) if hit else targets.append(set(ps))
        out = {i: [inv] for i, inv in enumerate(invs)}
        for pg in targets:
            old = [i for i, inv in enumerate(invs) if not pg or extract.invoice_pages(inv) & pg]
            data2 = extract.read_document([p for p in pages if not pg or p.index + 1 in pg], True, metrics)
            metrics["llm_calls"][-1]["step"] = "reread"
            new = data2.get("invoices") or []
            if new and crit(new) < crit([invs[i] for i in old]):
                for k, i in enumerate(old):
                    out[i] = new if k == 0 else []
                info["warnings"].append("Numbers did not add up on the first read" + (f" (pages {', '.join(map(str, sorted(pg)))})" if pg else "")
                                        + " - re-read with the stronger model")
        return [x for i in range(len(invs)) for x in out[i]]

    def _factors_after_all(self, part: list[dict], lines: list[dict], found: dict) -> dict:
        """A line thought to be waste that is not a waste record needs an emission factor like any other line."""
        not_waste = {it["group_key"] for it in lines if (it.get("env") or {}).get("kind") not in ("waste", "water")}
        return {g["key"]: self.classifier.classify(g["rep"], factor_for_waste=True)
                for g in part if found.get(g["key"], {}).get("waste_only") and g["key"] in not_waste}

    # ------------------------------------------------------------------ rows
    @staticmethod
    def is_negative(item: dict) -> bool:
        """A credit note / reversal line: it is ignored, not turned into a record."""
        return any(isinstance(item.get(k), (int, float)) and item[k] < 0 for k in ("quantity", "amount"))

    def rows_for_item(self, item: dict, decision: dict, pair: bool = True) -> list[dict]:
        if self.is_negative(item):
            return []
        rows = self._rows_core(item, decision)
        if self.energy_rows:
            idx = self.classifier._index()
            for main in [r for r in rows if not r.get("derived")]:
                er = energyrow.build(main, item, idx)
                if er:
                    er["checks"] = row_checks(er, item)
                    rows.append(finish(er, item))
        if pair:
            rows = wastepair.split(rows, item)
        for r in rows:
            r["match"] = product.match_key(item)
            if item.get("profile"):
                r["product"] = item["profile"]
        return rows

    def _rows_core(self, item: dict, decision: dict) -> list[dict]:
        tax = load().taxonomy
        aid = decision.get("activity_id")
        if decision.get("factor_match"):
            clear_descriptor_notes(item, decision["factor_match"]["name"])
        if aid and tax.get(aid).get("no_record"):
            return []
        base_id = item["item_id"]
        rows = []
        qty, unit, dim = display_quantity(item)
        fac = resolve_facility(item, self.facilities, self._alias_of)
        per = resolve_period(item)
        if aid:
            conv, _, _ = capacity_conversion(tax.get(aid), item)
            if conv is not item:              # show the converted quantity (22.5 kg CO2); raw_quantity keeps the printed one
                qty, unit, dim = display_quantity(conv)

        def make(row_id, activity_id, ghg, calc, label, derived=False, parent=None, amount=None, quantity=qty, unit_=unit, dec=None):
            act = tax.get(activity_id) if activity_id else None
            r = {
                "row_id": row_id, "item_id": base_id, "parent_id": parent, "derived": derived, "group_key": item.get("group_key"),
                "file": item["source"].get("file"), "source": item["source"], "evidence": item.get("evidence", []),
                "extracted_item": label, "original_text": item.get("description"),
                "vendor": item.get("vendor"), "invoice_number": item.get("invoice_number"), "date": item.get("date"),
                "activity_id": activity_id, "activity_label": act["label"] if act else None, "domain": act["domain"] if act else None,
                "modules": act["modules"] if act else [], "ghg": ghg, "calc": calc,
                "quantity": quantity, "unit": unit_, "dimension": dim, "raw_quantity": item.get("quantity"), "raw_unit": item.get("unit"),
                "amount": amount, "spend_amount": (item.get("spend_amount") or amount) if amount is not None and amount == item.get("amount") else amount,
                "currency": item.get("currency") or load().policy["currency_default"],
                "facility": fac, "period": per, "reporting_period": per["reporting_period"],
                "decision": dec or decision,
            }
            if not derived and (env := environment.for_row(item, r["decision"], activity_id, ghg)):
                default = self.discharge_defaults.get((fac or {}).get("id"))
                if default and env.get("stream") == "discharge" and not env.get("destination"):
                    env = {**env, "destination": default}
                r["env"] = env
                r["ghg"] = environment.labelled(r["ghg"], env)
            named = load().factor_name_list(ghg.get("subcategory"), (calc or {}).get("ef_method"))
            if named:
                r["ghg"] = {**ghg, "subcategory_label": named[0]}
            if ghg.get("scope") == "scope_1" and not derived and activity_id:
                idx = self.classifier._index()
                if idx:
                    fuelfit.apply(r, idx.fuel_entry(r["ghg"].get("subcategory_label"), ghg.get("category_label")))
            r["checks"] = row_checks(r, item)
            return finish(r, item)

        if decision.get("factor_match"):
            fm, note = decision["factor_match"], None
            if self.factor_inputs and decision.get("source") != "user":
                alts = [a["factor"] for a in decision.get("alternatives") or [] if a.get("factor")]
                fm2, note = settle_factor(fm, alts, item, self.factor_inputs, self.classifier._index())
                if fm2["id"] != fm["id"]:
                    old_alt = {"activity_id": None, "label": fm["name"], "p": None, "factor": fm}
                    decision = {**decision, "factor_match": fm2, "alternatives": [old_alt, *(a for a in decision.get("alternatives") or [] if (a.get("factor") or {}).get("id") != fm2["id"])],
                                "reason": f"{decision.get('reason') or ''}; switched to '{fm2['name']}' - {note}".lstrip("; ")}
                    fm = fm2
            p = row_parts(fm, item, self.factor_inputs(fm) if self.factor_inputs else None)
            if note and p["calc"]["missing"]:
                p["calc"]["notes"] = [*p["calc"]["notes"], note]
            row = make(f"{base_id}-0", None, p["ghg"], p["calc"], item.get("description_en") or item.get("description") or fm["name"],
                       amount=item.get("amount"), quantity=p["quantity"], unit_=p["unit"], dec=decision)
            row["review"] = p["review"]
            rows = [row]
            if fm["collection"] == "fuel_database" and fm["scope"] in ("scope1", "biogenic") and fm["category"] != "Fugitive Emissions" and load().policy["companions"]["fuel_wtt"]["enabled"]:
                rows.append(self._wtt_row(make, item, row, 1, None, decision, f"Well-to-tank - {row['extracted_item']}"))
            return rows

        if not aid:
            ghg = {"scope": None, "category": None, "subcategory": None, "scope_label": "Unclassified", "category_label": "", "subcategory_label": ""}
            if decision.get("domain") == "waste":      # no factor was chosen: this becomes the Waste KPI line
                c5 = "C5 - Waste Generated in Operations"
                ghg.update(scope="scope_3", category=c5, scope_label="Scope 3", category_label=c5)
            calc = {"formula_id": None, "fields": {}, "missing": ["classification"], "notes": [], "status": "incomplete"}
            return [make(f"{base_id}-0", None, ghg, calc, item.get("description_en") or item.get("description"), amount=item.get("amount"))]

        label = item.get("description_en") or item.get("description") or tax.get(aid)["label"]
        act = tax.get(aid)

        ghg = tax.resolve_ghg(aid, decision.get("context"))

        # argon/CO2 blend: split by CO2 share
        if act.get("split") == "co2_share_of_blend":
            share = co2_share(" ".join(str(item.get(k) or "") for k in ("description", "description_en", "notes")))
            if share and item.get("quantity"):
                co2_item = {**item, "quantity": item["quantity"] * share}
                ar_item = {**item, "quantity": item["quantity"] * (1 - share)}
                q1, _, _ = display_quantity(co2_item)
                q2, _, _ = display_quantity(ar_item)
                rows.append(make(f"{base_id}-0", aid, ghg, build_calc(act, ghg, {**co2_item, "amount": None}),
                                 f"{label} - CO2 share {share:.0%}", amount=None, quantity=q1))
                ar = tax.get("gas.argon")
                g2 = tax.resolve_ghg("gas.argon")
                rows.append(make(f"{base_id}-1", "gas.argon", g2, build_calc(ar, g2, ar_item), f"{label} - argon share {1 - share:.0%}",
                                 derived=True, parent=f"{base_id}-0", amount=item.get("amount"), quantity=q2))
                return rows
        comps = companion_specs({"activity_id": aid, "ghg": ghg, "extracted_item": label}, item)
        main = make(f"{base_id}-0", aid, ghg, build_calc(act, ghg, item), label, amount=item.get("amount"))
        rows.append(main)
        for k, c in enumerate(comps, start=1):
            cg = dict(c["ghg"])
            cg.update(scope_label=tax.raw["scope_labels"][cg["scope"]], category_label=tax.raw["category_labels"].get(cg["category"], cg["category"]),
                      subcategory_label=cg["subcategory"], category_id=None, subcategory_id=None)
            if c["kind"] == "c3_wtt":
                rows.append(self._wtt_row(make, item, main, k, aid, decision, c["label"]))
                continue
            f = load().formulas[c["formula"]]
            key = f["fields"][0]["key"]
            fields = {key: main["quantity"], f"{key}_unit": main["unit"]} if main["quantity"] is not None and main["calc"].get("formula_id") else {}
            calc = {"formula_id": c["formula"] if fields else None, "formula_label": f["label"], "ef_method": "activity",
                    "fields": fields, "missing": [] if fields else [f["fields"][0]["label"]], "notes": [], "status": "ok",
                    "emergent_formula_id": f.get("emergent_formula_id")}
            rows.append(make(f"{base_id}-{k}", aid, cg, calc, c["label"], derived=True, parent=main["row_id"], amount=None,
                             dec={**decision, "reason": f"Auto-added companion of {main['row_id']} ({c['kind']})"}))
        return rows

    @staticmethod
    def _density_bridge(main: dict, wtt: dict, idx) -> tuple[str, float | None, str | None, str | None]:
        """(status, qty, unit, note) after converting the main fuel's mass to volume (or back) with its own density (kg/L)."""
        ref = (main.get("review") or {}).get("factor") or {}
        g = main.get("ghg") or {}
        ent = idx.entry_by_id(ref["id"]) if ref.get("id") else idx.fuel_entry(g.get("subcategory_label"), g.get("category_label"))
        dens = float((ent or {}).get("density") or 0)
        q, u, dim, _ = to_canonical(main["quantity"], main["unit"])
        if not dens or q is None:
            return "mismatch", None, None, None
        if dim == "mass":
            st, q2, u2 = _fit(wtt["allowed_units"], q / dens, "L", "volume")
            note = f"{q:,.0f} kg / {dens:.4g} kg/L = {q / dens:,.0f} L (density of {ent['name']})"
        elif dim == "volume":
            st, q2, u2 = _fit(wtt["allowed_units"], q * dens, "kg", "mass")
            note = f"{q:,.0f} L x {dens:.4g} kg/L = {q * dens:,.0f} kg (density of {ent['name']})"
        else:
            return "mismatch", None, None, None
        return (st, q2, u2, note) if st == "ok" else ("mismatch", None, None, None)

    def _wtt_row(self, make, item: dict, main: dict, k: int, aid: str | None, decision: dict, label: str) -> dict:
        """Scope 3 Cat 3 well-to-tank row of a fuel row: the C3 factor named after the fuel, or 'needs input' listing the equally close ones."""
        tax = load().taxonomy
        pol = load().policy["companions"]["fuel_wtt"]
        f = load().formulas["s3_activity"]
        key = f["fields"][0]["key"]
        idx = self.classifier._index()
        mem = self.classifier.memory
        remembered = mem.get_factor_choice(self.classifier.org, idx.wtt_key(item)) if idx and mem is not None else None
        wtt, tied = idx.fuel_wtt_factor(item, remembered) if idx else (None, [])
        if idx and not wtt:                    # words alone cannot tell (ties, abbreviations): the AI picks from the real WTT factors, once, and it is remembered
            fm = (decision or {}).get("factor_match") or {}
            cands = [e for e in idx.wtt_entries() if e["name"] in tied] if tied else idx.wtt_entries()
            wtt, conf = self.classifier.pick_wtt(item, fm.get("name") or (main.get("ghg") or {}).get("subcategory_label"), cands)
            if wtt and hasattr(mem, "save_factor_choice"):
                mem.save_factor_choice(self.classifier.org, idx.wtt_key(item), wtt["id"], wtt["collection"])
        sub = wtt["name"] if wtt else pol["subcategory_label"]
        cg = {"scope": "scope_3", "category": "cat_3", "subcategory": sub, "subcategory_label": sub, "scope_label": tax.raw["scope_labels"]["scope_3"],
              "category_label": tax.raw["category_labels"].get("cat_3", "cat_3"), "category_id": wtt["category_id"] if wtt else None, "subcategory_id": wtt["id"] if wtt else None}
        st, q2, u2 = _fit(wtt["allowed_units"], main["quantity"], main["unit"], main.get("dimension")) if wtt and main["quantity"] is not None else ("mismatch", None, None)
        bridge = None
        if wtt and st == "mismatch" and main["quantity"] is not None:      # mass vs volume: the fuel's own density bridges them (kg of LPG -> litres)
            st, q2, u2, bridge = self._density_bridge(main, wtt, idx)
        ok = bool(wtt) and st == "ok" and bool(main["calc"].get("formula_id"))
        fields = {key: q2, f"{key}_unit": u2} if ok else {}
        if not wtt:
            missing = ["Well-to-tank factor of this fuel - choose in Edit" + (f" ({', '.join(tied[:4])})" if tied else "")]
        else:
            missing = [] if ok else [f"Quantity in {', '.join(wtt['allowed_units'])}" if st != "details" else "Activity details for this factor - use Edit"]
        calc = {"formula_id": "s3_activity" if ok else None, "formula_label": f["label"], "ef_method": "activity", "fields": fields, "missing": missing,
                "notes": [], "info": [bridge] if bridge and ok else [], "status": "ok", "emergent_formula_id": f.get("emergent_formula_id")}
        row = make(f"{main['row_id'].rsplit('-', 1)[0]}-{k}", aid, cg, calc, label, derived=True, parent=main["row_id"], amount=None,
                   quantity=main["quantity"], unit_=main["unit"], dec={**decision, "reason": f"Auto-added companion of {main['row_id']} (c3_wtt)"})
        row["companion"] = "c3_wtt"
        if wtt:
            ref = {"collection": wtt["collection"], "id": wtt["id"]}
            row["review"] = {**(row.get("review") or {}), "factor": ref, "override": {"scope": "scope3", "category_id": wtt["category_id"], "ef_method": "activity", "factor": ref, "dynamic": None}}
        return row

    # ------------------------------------------------------------------ run
    def run(self, files: list[str | Path], mode: str = "fast", progress=None, job_id: str | None = None,
            budget: float | None = None, cancel=None, facility_choices: dict | None = None,
            checkpoint=None, on_part=None) -> dict:
        """budget: stop (OutOfCredits) once this many credits are spent. Calls made so far stay in self.metrics.
        cancel: a threading.Event; when set the job stops at the next safe point (JobCancelled)."""
        t0 = time.time()
        job_id = job_id or uuid.uuid4().hex[:10]
        think = mode == "think"
        metrics: dict = {"llm_calls": []}
        self.metrics = metrics
        paths = [Path(f) for f in files]
        docs, items = [], []

        live = {"items": 0, "files_done": 0}

        def spent() -> float:
            evs = [usage.from_llm_call(c) for c in list(metrics["llm_calls"])] +                   [usage.from_classifier_call(c) for c in list(self.classifier.calls)]
            return round(sum(e["credits"] for e in evs), 2)

        def guard() -> None:
            if cancel is not None and cancel.is_set():
                raise JobCancelled("Cancelled")
            if budget is not None and spent() > budget:
                raise OutOfCredits(f"Stopped: this extraction used all {budget:g} credits available ({spent():g} spent).")

        def say(stage, done=None, total=None, msg=None):
            guard()
            if progress:
                progress({"stage": stage, "done": done, "total": total, "message": msg, "items": live["items"],
                          "files_total": len(paths), "files_done": live["files_done"], "credits": spent(),
                          "elapsed": round(time.time() - t0, 1)})

        first_by_hash: dict[str, str] = {}               # decided in upload order, so threads cannot race for "first"
        for p in paths:
            first_by_hash.setdefault(normalise.file_hash(p), p.name)

        def ingest(path: Path):
            if cancel is not None and cancel.is_set():
                raise JobCancelled("Cancelled")
            src = {"file": path.name, "path": str(path), "kind": normalise.file_kind(path)}
            d = {"doc_id": uuid.uuid4().hex[:8], "file": path.name, "kind": src["kind"], "status": "ok", "warnings": []}
            try:
                h = normalise.file_hash(path)
                src["file_hash"] = h
                if (load_file := getattr(checkpoint, "load_file", None)) and (kept := load_file(path.name, h)):
                    for it in kept[1]:                     # this run downloaded the file to a new place
                        if "path" in it.get("source", {}):
                            it["source"]["path"] = str(path)
                    return kept                            # read by an earlier run of this job: not paid for again
                if first_by_hash[h] != path.name:
                    d.update(status="duplicate", warnings=[f"Same file as {first_by_hash[h]} in this upload"])
                    return d, []
                if self.memory is not None and (prev := self.memory.seen(self.org, "file:" + h)):
                    d["warnings"].append(f"This exact file was uploaded before ({prev['file_name']}, job {prev['job_id']})")
                    d["duplicate_of_previous"] = True
                if src["kind"] == "sheet":
                    its, info = self._ingest_sheet(path, src, metrics)
                elif src["kind"] == "document":
                    its, info = self._ingest_document(path, src, think, metrics)
                else:
                    d.update(status="error", warnings=[f"Unsupported file type {path.suffix}"])
                    return d, []
                d["warnings"] += info.pop("warnings", [])
                d.update(info)
                unfinished = any(i.get("processing_error") for i in its)
                if (save_file := getattr(checkpoint, "save_file", None)) and d["status"] == "ok" and not unfinished:
                    save_file(path.name, h, d, its)
                return d, its
            except JobCancelled:
                raise
            except Exception as e:                     # one bad file never sinks the batch
                d.update(status="error", warnings=d["warnings"] + [f"{type(e).__name__}: {e}"])
                return d, []

        # Each file is classified as soon as it is read; parts run side by side and water/waste is read inside each part.
        groups_by_key: dict[str, dict] = {}
        by_item: dict[str, dict] = {}
        decisions: dict[str, dict] = {UNREADABLE_KEY: UNREADABLE_DECISION, IGNORED_KEY: IGNORED_DECISION, DOUBT_KEY: DOUBT_DECISION}
        env_cache: dict = {}
        say("reading", 0, len(paths))
        saved = checkpoint.load() if checkpoint else {}      # decisions already paid for by an earlier run of this job
        if self.use_ai:
            self.classifier._index()                         # built once, before the parts need it together

        def classify_part(part: list[dict], lines: list[dict]) -> dict:
            guard()
            found = {g["key"]: saved[g["key"]] for g in part if g["key"] in saved}
            new = self.classifier.classify_groups([g for g in part if g["key"] not in saved])
            found.update(new)
            if self.use_ai:
                metrics["llm_calls"] += environment.read(lines, found, env_cache)
                new.update(found_again := self._factors_after_all(part, lines, found))
                found.update(found_again)
            if checkpoint:
                checkpoint.save({k: v for k, v in new.items() if _answered(v)})
            if on_part:
                on_part(lines, found)
            return found

        readers, classifiers = ThreadPoolExecutor(max_workers=READERS), ThreadPoolExecutor(max_workers=PARTS_AT_ONCE)
        try:
            reading = {readers.submit(ingest, p) for p in paths}
            classifying: dict = {}
            classified, last_read = 0, None
            while reading or classifying:
                ready, _ = wait([*reading, *classifying], timeout=2, return_when=FIRST_COMPLETED)
                for future in ready:
                    if future in classifying:
                        decisions.update(future.result())
                        classified += classifying.pop(future)
                        continue
                    reading.discard(future)
                    d, its = future.result()
                    for k, it in enumerate(its):
                        it["item_id"] = f"{d['doc_id']}-{k}"
                        rowfacts.kvah_to_kwh(it)
                        it.setdefault("evidence", [])
                        by_item[it["item_id"]] = it
                    apply_choice(its, (facility_choices or {}).get(d["file"]), self.facilities)
                    d["items"] = len(its)
                    docs.append(d)
                    items += its
                    last_read = d["file"]
                    live["items"], live["files_done"] = len(items), len(docs)
                    for it in its:
                        if it.get("read_state") == "unreadable":
                            it["group_key"] = UNREADABLE_KEY
                        elif self.is_negative(it):
                            it["group_key"] = IGNORED_KEY
                        elif it.get("doubt"):
                            it["group_key"] = DOUBT_KEY
                    fresh = []
                    for g in group_items([it for it in its if it.get("group_key") not in (UNREADABLE_KEY, IGNORED_KEY, DOUBT_KEY)]):
                        if g["key"] in groups_by_key:                    # the same item was already seen in another file
                            groups_by_key[g["key"]]["item_ids"] += g["item_ids"]
                        else:
                            groups_by_key[g["key"]] = g
                            fresh.append(g)
                    fresh.sort(key=lambda g: product.family_key(g["rep"]) or g["key"])      # one product stays in one part
                    for at in range(0, len(fresh), CHECKPOINT_EVERY):
                        part = fresh[at:at + CHECKPOINT_EVERY]
                        lines = [by_item[i] for g in part for i in g["item_ids"]]
                        classifying[classifiers.submit(classify_part, part, lines)] = len(part)
                say("reading" if reading else "classifying", classified, len(groups_by_key), last_read)
        finally:
            readers.shutdown(cancel_futures=True)
            classifiers.shutdown(cancel_futures=True)

        upload_order = {p.name: n for n, p in enumerate(paths)}      # results keep the order of the upload
        docs.sort(key=lambda d: upload_order[d["file"]])
        items.sort(key=lambda it: upload_order[it["source"]["file"]])
        groups = list(groups_by_key.values())
        for g in groups:
            product.tag([by_item[i] for i in g["item_ids"]], g["rep"])
        say("classifying", len(groups), len(groups), f"{len(items)} lines -> {len(groups)} distinct items")

        say("building rows")
        skipped = (IGNORED_KEY, UNREADABLE_KEY, DOUBT_KEY)      # these lines share one decision each and are never water or waste
        later = [it for it in items if "env" not in it and it.get("group_key") not in skipped]      # e.g. a repeat found in a later file
        metrics["llm_calls"] += environment.read(later, decisions, env_cache) if self.use_ai else []
        environment.route_water([it for it in items if it.get("group_key") not in skipped], decisions)
        rows, skipped = [], []
        by_doc: dict[str, int] = {}
        for it in items:
            dec = decisions[it["group_key"]]
            rs = self.rows_for_item(it, dec)
            if not rs:
                skipped.append({"item_id": it["item_id"], "file": it["source"]["file"], "text": it.get("description_en") or it.get("description"),
                                "amount": it.get("amount"),
                                "reason": "Negative quantity or amount (credit note or reversal) - ignored" if self.is_negative(it) else "Not an emissions activity (tax/fee/permit)"})
            rows += rs
            by_doc[it["item_id"].split("-")[0]] = by_doc.get(it["item_id"].split("-")[0], 0) + len(rs)

        # duplicates across this upload and earlier uploads
        dk_first: dict[str, str] = {}
        rows_of: dict[str, list[dict]] = {}
        for r in rows:
            rows_of.setdefault(r["item_id"], []).append(r)
        seen = lru_cache(maxsize=None)(lambda key: self.memory.seen(self.org, key) if self.memory is not None else None)
        for it in items:
            k = doc_key(it)
            if not k:
                continue
            first = dk_first.setdefault(k, it["source"]["file"])
            prev = seen("doc:" + k)
            msg = None
            if first != it["source"]["file"]:
                msg = f"Same invoice ({it.get('invoice_number')}) also in {first}"
            elif prev and prev["job_id"] != job_id:
                msg = f"Invoice {it.get('invoice_number')} was already uploaded ({prev['file_name']})"
            if msg:
                for r in rows_of.get(it["item_id"], []):
                    r["checks"].append({"code": "duplicate", "level": "warn", "message": msg})
                    finish(r, it)
        item_of = {it["item_id"]: it for it in items}
        plausibility.apply(items, rows, docs, history=lru_cache(maxsize=None)(lambda k: self.memory.get_history(self.org, k)) if self.memory is not None else None,
                           today=self.reference_date)
        for r in rows:
            r["state"] = rowstate.of(r, item_of[r["item_id"]])
            r["shown"] = rowstate.shown(r)
        source_rows = [r for d in docs for r in d.pop("source_rows", [])]
        for d in docs:
            d["rows"] = by_doc.get(d["doc_id"], 0)
        if self.memory is not None:
            names = {d["doc_id"]: d["file"] for d in docs}
            marks: dict[str, str] = {}
            for it in items:
                name = names.get(it["item_id"].split("-")[0])
                if (h := it["source"].get("file_hash")):
                    marks.setdefault("file:" + h, name)
                if (k := doc_key(it)):
                    marks.setdefault("doc:" + k, name)
            for key, name in marks.items():
                self.memory.mark_seen(self.org, key, name, job_id)
            for g in groups:     # confident AI decisions speed up the next upload
                dec = decisions[g["key"]]
                if dec.get("activity_id") and dec["source"] != "memory" and (dec.get("confidence") or 0) >= 0.95:
                    self.classifier.remember(g["rep"], dec, "auto")

        calls = self.classifier.calls
        events = [usage.from_llm_call(c) for c in metrics["llm_calls"]] + [usage.from_classifier_call(c) for c in calls]
        status_counts: dict[str, int] = {}
        for r in rows:
            status_counts[r["review_status"]] = status_counts.get(r["review_status"], 0) + 1
        result = {
            "job_id": job_id, "mode": mode, "documents": docs, "rows": rows, "skipped": skipped, "source_rows": source_rows,
            "items": items, "decisions": decisions,
            "usage": {"events": events, **usage.summarise(events)},
            "metrics": {
                "files": len(paths), "items": len(items), "groups": len(groups), "rows": len(rows),
                "status": status_counts, "row_states": rowstate.counts(rows), "import_report": self._import_report(docs, rows, rowstate.counts(rows)), "seconds": round(time.time() - t0, 1),
                "ai_failures": (metrics.get("ai_failures", []) + [f for c in metrics["llm_calls"] for f in c.get("failures", [])])[:20],
                "classifier_calls": {p: sum(1 for c in calls if c.get("provider") == p and "error" not in c) for p in {c.get("provider") for c in calls}},
                "classifier_errors": [c for c in calls if "error" in c][:10],
                "providers_disabled": dict(self.classifier.disabled),
                "classifier_cost_usd": round(sum(c.get("cost_usd", 0) for c in calls), 5),
                "llm_calls": metrics["llm_calls"],
                "decision_sources": _count(d["source"] for d in decisions.values()),
            },
        }
        say("done")
        return result


def _count(it) -> dict:
    out: dict = {}
    for x in it:
        out[x] = out.get(x, 0) + 1
    return out
