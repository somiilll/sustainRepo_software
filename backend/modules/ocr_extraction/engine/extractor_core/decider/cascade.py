"""Combines the signals into one decision per group:  org memory -> exact factor name -> Jev -> OpenAI Decisions -> Claude.

Two-stage questions keep every choice list short (Jev's limit is 255): stage 1 picks the domain (16 options) and
answers context questions; stage 2 picks the activity inside that domain. Two models that agree reinforce each
other; when they disagree the confidence drops and the row goes to review.
"""
from __future__ import annotations

import copy

import re
import threading
from concurrent.futures import ThreadPoolExecutor

from .. import limits
from ..config import load
from .. import mapping, naics, product
from ..group import memory_keys
from .base import ProviderError, Question
from . import describe, retrieval
from .factors import is_water_factor, item_text, sector_map, slim
from .providers import PROVIDERS
from .shortlist import shortlist

PURCHASE_DOMAINS = ("purchased_goods", "purchased_services", "capital_goods")
ALTERNATIVES = 8
MAX_CHOICES = 250        # Jev takes at most 255 choices
LONG_LIST_TEXT_CHARS = 100_000         # industry descriptions shared by the long list: Jev rejects requests near 200,000 characters
USE_CONTEXT_Q = {
    "stationary_equipment": "Burned in fixed equipment we own or control: DG set, boiler, furnace, kiln, heater, canteen",
    "company_vehicle": "Fuel for vehicles we own or lease (cars, trucks, buses in our fleet)",
    "offroad_equipment": "Fuel for our forklifts, cranes, hydras, loaders or other mobile site machinery",
    "third_party_vehicle": "Fuel paid for a transporter's or contractor's vehicle that we do not own",
}
DIRECTION_Q = {
    "inbound": "Goods coming to our site from a supplier",
    "outbound_paid_by_us": "Goods we send to customers and we pay the transport",
    "between_own_sites": "Goods moved between our own plants or warehouses",
    "outbound_paid_by_customer": "Goods sent to customers where the customer pays the transport",
    "unknown": "Cannot tell / not a freight item",
}


FACTOR_QUESTION = (
    "Which emission-factor name fits this line best? Judge what the item actually is (material, form, function, application, unit and what the "
    "company does with it), never by shared words alone. A factor per physical quantity (activity) must match the product or its material. A "
    "spend factor names an industry: pick the industry that makes and sells the item, not the buyer's industry or the end use. Do not assume a "
    "material the line does not show. Waste or scrap wording means a waste-treatment factor. Pick the most specific name that is still true. "
    "Each spend factor may give the industry's definition, its products and what it excludes: match the item against them. An industry that "
    "excludes the item is wrong for it. Prefer, in this order: the industry that makes this exact product or part; the industry that makes "
    "this kind of component or material; the industry that makes the parent equipment; a broader industry. This is a preference: the parent "
    "equipment's industry can be the best available choice for a part with no industry of its own.")


def build_state(item: dict, org_context: dict | None) -> str:
    doc = item.get("doc") or {}
    parts = [f"Item: {item.get('description_en') or item.get('description')}"]
    if item.get("description") and item.get("description") != item.get("description_en"):
        parts.append(f"Item as printed: {item['description']}")
    if item.get("hsn"):
        parts.append(f"HSN/SAC code: {item['hsn']}")
    if item.get("quantity") is not None:
        parts.append(f"Quantity: {item['quantity']} {item.get('unit') or ''}".strip())
    if item.get("amount") is not None:
        parts.append(f"Amount: {item['amount']} {item.get('currency') or 'INR'}")
    for k, label in [("vendor", "Vendor"), ("used_in", "Used in"), ("notes", "Notes"), ("context", "Source"),
                     ("waste_type", "Waste type"), ("disposal_method", "Disposal"), ("travel_mode", "Travel mode"),
                     ("freight_mode", "Freight mode"), ("origin", "From"), ("destination", "To"), ("product_details", "Product details")]:
        if item.get(k):
            parts.append(f"{label}: {item[k]}")
    if doc.get("vendor_type"):
        parts.append(f"Vendor type: {doc['vendor_type']}")
    if doc.get("other_lines"):
        parts.append("Other lines on the same document: " + "; ".join(x for x in doc["other_lines"] if x)[:300])
    oc = org_context or {}
    if oc.get("industry"):
        parts.append(f"Reporting company: {oc.get('name', '')} ({oc['industry']})")
    if item.get("_described"):
        d = item["_described"]
        parts.append("Plain-words reading of the item (AI inference, may be wrong" + (", brand not recognised" if d["unknown"] else "") + "): " + d["plain"][:400])
        if profile := product.profile_text(d):
            parts.append("Product profile [source of each fact]: " + profile)
    if oc.get("overview"):
        parts.append("About the company: " + str(oc["overview"])[:400])
    if oc.get("process"):
        parts.append("Company process: " + str(oc["process"])[:400])
    if fac := facility_context(item, oc.get("facilities") or []):
        parts.append(fac)
    return ". ".join(parts)


def _fac_line(f: dict) -> str:
    bits = [f"sector {f['sector']}" if f.get("sector") else "", f"makes {f['products']}" if f.get("products") else "",
            f"machinery {f['machinery']}" if f.get("machinery") else ""]
    return ", ".join(b for b in bits if b)


def facility_context(item: dict, facilities: list[dict]) -> str | None:
    """The facility the row names (profile), otherwise a short list of all facilities, so the model knows what the plant does."""
    hint = str(item.get("facility_hint") or "").strip().lower()
    hit = next((f for f in facilities if hint and f["name"].strip().lower() == hint), None)
    if hit and _fac_line(hit):
        return f"Facility {hit['name']}: {_fac_line(hit)}"
    lines = [f"{f['name']} ({_fac_line(f)})" for f in facilities[:8] if _fac_line(f)]
    return ("Facilities: " + "; ".join(lines))[:500] if lines else None


class Classifier:
    def __init__(self, memory=None, org: str = "default", org_context: dict | None = None, use_ai: bool = True,
                 chain: list[str] | None = None, providers: dict | None = None, factors=None):
        cfg = load()
        self.tax, self.policy = cfg.taxonomy, cfg.policy
        self.memory, self.org, self.org_context = memory, org, org_context or {}
        self._factors = factors
        names = [n for n in (chain or self.policy["classifier_chain"]) if n in PROVIDERS]
        self.providers = providers if providers is not None else [PROVIDERS[n]() for n in names]
        self.use_ai = use_ai
        self.calls: list[dict] = []
        self._lock = threading.Lock()
        self._families: dict[str, dict] = {}      # one decision per product within a job
        self._family_locks: dict[str, threading.Lock] = {}
        self._fails: dict[str, int] = {}     # consecutive failures per provider
        self.disabled: dict[str, str] = {}   # provider -> why it was switched off for the rest of this job

    # ------------------------------------------------------------------ AI
    def _ask(self, state: str, questions: list[Question], only: list[str] | None = None, exclude: str | None = None):
        errors = []
        for p in ([PROVIDERS[n]() for n in only] if only else self.providers):
            if not p.available() or p.name in self.disabled or p.name == exclude:
                continue
            try:
                with limits.gate("classifier"):
                    ans, usage = p.decide(state, questions)
                with self._lock:
                    self.calls.append({**usage, "questions": [q.name for q in questions]})
                    self._fails[p.name] = 0
                return ans, p
            except ProviderError as e:
                msg = str(e)
                errors.append(f"{p.name}: {msg}")
                with self._lock:
                    self.calls.append({"provider": p.name, "error": msg[:200]})
                    self._fails[p.name] = self._fails.get(p.name, 0) + 1
                    # circuit breaker: a bad key / no credit never recovers inside a job; flaky timeouts get 3 tries
                    if re.search(r"HTTP (401|402|403)|insufficient_quota|no credits", msg) or self._fails[p.name] >= 3:
                        self.disabled.setdefault(p.name, msg[:160])
        raise ProviderError("; ".join(errors) or "no classifier available (set OPENROUTER_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY)")

    def _ai(self, item: dict, exclude: str | None = None) -> dict:
        state = build_state(item, self.org_context)
        q1 = [Question("domain", "Which kind of activity is this line item?", self.tax.domains),
              Question("use_context", "If this is a fuel, where was it burned? (choose the closest even if not a fuel)", USE_CONTEXT_Q),
              Question("freight_direction", "If this is goods transport, which direction and who pays?", DIRECTION_Q)]
        a1, p1 = self._ask(state, q1, exclude=exclude)
        dom = a1["domain"].choice
        reader = item.get("nature")
        if {reader, dom} == {"freight", "waste"}:
            dom = reader            # a split part: the reader says whether it moves the material (freight) or treats it (waste)
        acts = self.tax.by_domain.get(dom)
        if not acts:         # purchases, waste, freight, travel...: chosen from the real factor names, not from an activity list
            return {"factor_domain": dom, "domain_confidence": a1["domain"].confidence, "provider": p1.name, "alternatives": []}
        if len(acts) == 1:
            act, p_act, probs, prov = acts[0]["id"], 1.0, {}, p1
        else:
            a2, prov = self._ask(state, [Question("activity", f"Which specific activity is it? ({self.tax.domains[dom]})",
                                                  {a["id"]: a["label"] for a in acts})], exclude=exclude)
            act, p_act, probs = a2["activity"].choice, a2["activity"].confidence, a2["activity"].probabilities
        conf = a1["domain"].confidence * p_act
        alts = sorted(((k, v) for k, v in probs.items() if k != act and v), key=lambda kv: -kv[1])[:3]
        return {"activity_id": act, "confidence": conf, "provider": prov.name, "domain": dom,
                "domain_confidence": a1["domain"].confidence,
                "use_context": (a1["use_context"].choice, a1["use_context"].confidence),
                "freight_direction": (a1["freight_direction"].choice, a1["freight_direction"].confidence),
                "alternatives": [{"activity_id": k, "p": round(v, 3)} for k, v in alts]}

    def pick_wtt(self, item: dict, fuel_label: str | None, candidates: list[dict]) -> tuple[dict | None, float]:
        """The well-to-tank factor of the fuel a line burns, chosen by the AI from a closed list (never invented). (entry, confidence)."""
        if not candidates or not self.use_ai:
            return None, 0.0
        state = build_state(item, self.org_context) + f"\nThe line burns: {fuel_label or 'a fuel'}"
        q = Question("wtt_factor", "Which upstream (well-to-tank) emission factor belongs to the fuel this line burns? Choose the closest fuel. "
                                   "Answer 'none' only if no option can be that fuel (for example the line is electricity, not a fuel).",
                     {**{c["id"]: c["name"] for c in candidates}, "none": "None of these"})
        try:
            ans, _ = self._ask(state, [q])
        except ProviderError:
            return None, 0.0
        a = ans["wtt_factor"]
        pick = next((c for c in candidates if c["id"] == a.choice), None)
        fam = lambda n: re.split(r"\s*[(\-]", n)[0].strip().lower()     # noqa: E731  'Petrol (average...)' / 'Petrol (100%...)' are one fuel
        names = {c["id"]: c["name"] for c in candidates}
        mass: dict[str, float] = {}
        for k, v in (a.probabilities or {}).items():
            if k in names:
                mass[fam(names[k])] = mass.get(fam(names[k]), 0.0) + v
        top = max(mass.values(), default=a.confidence)
        # near-duplicate variants split the probability, so judge the fuel (family) as well as the single factor
        sure = pick and (a.confidence >= 0.4 or (fam(pick["name"]) in mass and mass[fam(pick["name"])] >= 0.6))
        return (pick, max(a.confidence, top)) if sure else (None, a.confidence)

    # ------------------------------------------------------------------ DB factor names first
    def _index(self):
        try:
            return self._factors() if self._factors else None
        except Exception as e:                       # the factor tables are unreachable: fall back to the taxonomy
            self.calls.append({"provider": "factor_db", "error": f"factor names unavailable: {e}"[:200]})
            return None

    @staticmethod
    def _factor_decision(entry: dict, source: str, reason: str, alts: list[dict], level: str, tags: list[str], question: str | None = None) -> dict:
        return {"activity_id": None, "factor_match": slim(entry), "confidence": None, "level": level, "tags": tags, "source": source, "context": {},
                "reason": reason, "alternatives": [{"activity_id": None, "label": a["name"], "p": None, "factor": slim(a)} for a in alts[:ALTERNATIVES]], "question": question}

    def _factor_first(self, item: dict) -> dict | None:
        """Stage 1: an exact factor name is used as it is. Anything else goes on to classification + Haiku identification."""
        idx = self._index()
        r = (idx.match_gas(item) or idx.match(item)) if idx else None
        if not r or r["status"] != "strong":
            return None
        return self._factor_decision(r["entry"], "factor_names", r["reason"], [c for c in r["candidates"] if c["id"] != r["entry"]["id"]], "certain", ["exact_name"])

    def _factor_by_domain(self, item: dict, dom: str) -> dict | None:
        """Classification (Jev) gave the item type: the factor is chosen among those the line's data can feed. When no physical
        factor describes the item, the spend factors are tried, since the amount can still be calculated."""
        idx = self._index()
        cands = idx.candidates(item, dom) if idx else []
        if not cands:
            return None
        chosen = self._choose_factor(item, dom, cands)
        if "no_good_option" not in chosen["tags"] or item.get("amount") is None or all(c["method"] == "spend" for c in cands):
            return chosen
        spend = idx.spend_candidates(item, dom)
        fallback = self._choose_factor(item, dom, spend) if spend else None
        if not fallback or "no_good_option" in fallback["tags"]:
            return chosen
        return {**fallback, "tags": [*fallback["tags"], "spend_fallback"]}

    def _add_up(self, spent: list[dict]) -> None:
        """One usage record per model: a single meaning search is so small that on its own it would round to 0 credits."""
        with self._lock:
            for use in spent:
                total = next((c for c in self.calls if c.get("provider") == use["provider"] and c.get("model") == use["model"]), None)
                if total is None:
                    self.calls.append(dict(use))
                    continue
                for k in ("calls", "input_tokens", "seconds"):
                    total[k] += use[k]

    def _likely_sectors(self, state: str, dom: str, cands: list[dict], by_sec: dict[str, list[dict]]) -> tuple[str, list[str]]:
        """(sector shown for the line, up to three likely sectors). Only long purchase lists need the question."""
        if len(by_sec) == 1:                      # freight, waste and travel lists are short and are not grouped by industry
            return next(iter(by_sec)), []
        if dom not in PURCHASE_DOMAINS or len(cands) <= 150:
            return "all", []
        sectors, _ = sector_map()
        q = Question("sector", "Which sector does this purchase belong to? Decide what the product or service really is and what this company does with it.",
                     {k: sectors.get(k, k) for k in by_sec})
        a, _ = self._ask(state, [q])
        sec = a["sector"].choice
        ranked = (k for k, v in sorted(a["sector"].probabilities.items(), key=lambda kv: -kv[1]) if k in by_sec and v)
        return sec, list(dict.fromkeys([sec, *ranked]))[:3]

    def _choose_factor(self, item: dict, dom: str, cands: list[dict]) -> dict:
        """Several searches build the factor list, Jev ranks it, and Haiku makes the final choice from the leading names."""
        idx = self._index()
        state = build_state(item, self.org_context)
        sectors, _ = sector_map()
        by_sec: dict[str, list[dict]] = {}
        for c in cands:
            by_sec.setdefault(idx.sector_of(c) or "other_manufacturing", []).append(c)
        rd = item.get("_described") or {}
        sec, near = self._likely_sectors(state, dom, cands, by_sec)
        suggestion = mapping.global_suggestion(self.memory, item, cands)
        spent: list[dict] = []
        pool = retrieval.candidate_pool(idx, item, cands, [by_sec[k] for k in near if k in by_sec], MAX_CHOICES, spent, suggestion)
        self._add_up(spent)
        show_sector = len(by_sec) > 1 and sec != "all"
        wanted = retrieval.wanted_words(item)
        suggested = next((f"f{i}" for i, c in enumerate(pool) if suggestion and c["id"] == suggestion["id"]), None)

        def excluded(entry: dict) -> str | None:
            return naics.exclusion(entry["name"], wanted) if entry["method"] == "spend" else None

        def label(key: str, text_chars: int | None) -> str:
            c = pool[int(key[1:])]
            per = f", per {'/'.join(c['allowed_units'][:3])}" if c["method"] == "activity" and c.get("allowed_units") else ""
            sector = f", {sectors.get(idx.sector_of(c) or '', '')[:40]}" if show_sector else ""
            about = naics.describe(c["name"], wanted, text_chars) if c["method"] == "spend" else ""
            warning = f" [does not cover this item: {why}]" if (why := excluded(c)) else ""
            hint = " [suggestion: experts confirmed this factor for the same product]" if key == suggested else ""
            return f"{c['name']} ({c['category'].split(' - ')[0]}, {c['method']}{per}{sector}){warning}{hint}{' ' + about if about else ''}"

        share = LONG_LIST_TEXT_CHARS // max(len(pool), 1)
        choices = {f"f{i}": label(f"f{i}", share) for i in range(len(pool))}
        choices["none"] = "None of these names describes the item"
        q = Question("factor", FACTOR_QUESTION, choices)
        a, p = self._ask(state, [q])
        ans = a["factor"]
        tags = ["jev_pick"] + (["unknown_brand"] if rd.get("unknown") else [])
        order = [k for k, v in sorted(ans.probabilities.items(), key=lambda kv: -kv[1]) if k in choices and k != "none" and v]
        size = self.policy["shortlist"]
        short_keys = shortlist(ans.choice, ans.probabilities, [k for k in choices if k != "none"],
                               coverage=size["coverage"], minimum=size["min"], maximum=size["max"])
        if suggested and suggested not in short_keys:
            short_keys.append(suggested)
        jev_top = int(short_keys[0][1:])
        hq_choices = {k: label(k, None) for k in short_keys}      # the final choice reads every description
        hq_choices["none"] = choices["none"]
        hq = Question("factor", q.instructions + " Jev has already narrowed the list; you make the final choice.", hq_choices)
        try:
            ha, p = self._ask(state, [hq], only=["claude"])
            ans, tags = ha["factor"], ["haiku_final", *tags]
            level = ans.level if ans.level in ("certain", "likely", "uncertain", "guess") else "uncertain"
            tags += [t for t in ans.tags if t not in tags]
        except ProviderError:                          # Haiku unavailable: Jev's own pick stands
            rev = self.policy["review"]
            c = ans.confidence or 0
            level = "certain" if c >= rev["ready_threshold"] else "likely" if c >= rev["ask_below"] else "uncertain"
        if ans.choice == "none" or ans.choice not in choices:
            return self._factor_decision(pool[jev_top], p.name, f"{p.name}: no factor name clearly fits - best guess shown",
                                         [pool[int(k[1:])] for k in short_keys[1:]], "guess",
                                         ["no_good_option", *tags], "Please confirm what this item is.")
        picked = pool[int(ans.choice[1:])]
        alts = [pool[int(k[1:])] for k in (short_keys + order) if k != ans.choice and k in choices and k != "none"]
        sibs, unresolved = idx.variants(picked, cands, item_text(item))
        alts = list(({x["id"]: x for x in [*sibs, *alts, *pool] if x["id"] != picked["id"]}).values())[:ALTERNATIVES]
        question = None
        if level in ("uncertain", "guess"):
            question = (f"Several emission factors fit this line - check that '{picked['name']}' is right."
                        if "ambiguous_between_options" in tags else "Please confirm what this item is.")
        if why := excluded(picked):
            level, tags = "uncertain", [*tags, "excluded_by_definition"]
            question = f"The industry definition may not cover this item ({why}). Please check the factor."
        if unresolved:
            level, tags = "uncertain", [*tags, "variant_unspecified"]
            question = "The item does not say which variant it is - please choose the right one."
        return self._factor_decision(picked, p.name, f"{p.name} identified '{picked['name']}' (sector {sec})", alts, level, tags, question)

    # ------------------------------------------------------------------ one group
    def _read(self, item: dict) -> dict:
        rd = describe.lookup(item) if self.use_ai else None
        return {**item, "_described": rd} if rd else item

    def _remembered(self, item: dict) -> dict | None:
        """The most specific earlier answer that still applies; a person's answer outranks a remembered AI one."""
        if self.memory is None:
            return None
        found = [(key, base, scope, m) for key, base, scope, by_person in mapping.lookup_keys(item)
                 if (m := self.memory.get_decision(self.org, key)) and (m["source"] == "user" or not by_person)]
        for _key, base, scope, m in sorted(found, key=lambda f: f[3]["source"] != "user"):
            if decision := self._from_memory(item, m, base, scope):
                return decision
        return None

    def _from_memory(self, item: dict, m: dict, base: float, scope: str) -> dict | None:
        by_person, value = m["source"] == "user", str(m["activity_id"])
        saved = m.get("record") or {}
        origin = {"memory_source": m["source"], "memory_scope": scope,
                  "mapping": {"scope": scope, "confirmed_by": saved.get("confirmed_by"), "confirmed_at": saved.get("confirmed_at")} if by_person else None}
        if value.startswith("factor:"):
            idx = self._index()
            entry = idx.entry_by_id(value[7:]) if idx else None
            if not entry or is_water_factor(entry["name"]) or not mapping.still_applies(saved, item, entry):
                return None
            return {**self._factor_decision(entry, "memory", "Remembered factor choice", [], "certain" if by_person else "likely",
                                            ["confirmed_by_you" if by_person else "remembered_ai_answer"]), **origin}
        if value not in self.tax.activities:
            return None
        return {"activity_id": value, "confidence": base if by_person else base - 0.03, "source": "memory", "context": m["context"],
                "reason": f"Remembered ({'your correction' if by_person else 'earlier confident decision'}, used {m['hits']}x)",
                "alternatives": [], "question": None, **origin}

    def known(self, item: dict) -> dict | None:
        """A decision that needs no AI: a person's earlier answer, an exact factor name, or a remembered confident answer."""
        mem = self._remembered(item)
        if mem and mem["memory_source"] == "user":
            return mem
        return self._factor_first(item) or mem

    def classify(self, item: dict, factor_for_waste: bool = False) -> dict:
        item = self._read(item)
        if decided := self.known(item):
            return decided
        fd = {"inbound": "inbound", "outbound": "outbound_paid_by_us", "between_own_sites": "between_own_sites"}.get(str(item.get("freight_direction") or "").lower())
        ctx: dict = {"freight_direction": fd or "unknown"}       # as printed on the document, if the reader found it
        ctx_conf: dict = {"freight_direction": 0.85 if fd else 0.6}

        ai, ai_err = None, None
        if self.use_ai:
            try:
                ai = self._ai(item)
            except ProviderError as e:
                ai_err = str(e)
            if ai and ai.get("factor_domain") == "waste" and not factor_for_waste:
                from .. import wastepair      # imported here: wastepair depends on modules that import this one
                if not wastepair.WITH_EMISSION:
                    return {"activity_id": None, "domain": "waste", "waste_only": True, "factor_match": None, "confidence": ai["domain_confidence"],
                            "source": ai["provider"], "context": ctx, "alternatives": [], "question": None,
                            "reason": "Waste is reported as a Waste KPI: no emission factor is chosen"}
            if ai and ai.get("factor_domain"):
                try:
                    if d := self._factor_by_domain(item, ai["factor_domain"]):
                        return d
                except ProviderError as e:
                    ai_err = str(e)
                ai = None

        if not ai:
            idx = self._index()
            fuel = idx.match_fuel(item, None) if idx else None
            if fuel:
                return self._factor_decision(fuel["entry"], "factor_names", fuel["reason"], [], "certain", ["exact_name"])
            return {"activity_id": None, "confidence": 0.0, "source": "none", "context": ctx, "alternatives": [],
                    "reason": "Not identified" + (f"; AI unavailable: {ai_err[:120]}" if ai_err else ""),
                    "question": "What is this item? Pick the activity it belongs to."}

        act, conf, source = ai["activity_id"], ai["confidence"], ai["provider"]
        reason = f"{ai['provider']}: domain {ai['domain']} ({ai['domain_confidence']:.0%})"
        if act and conf < self.policy["review"]["ready_threshold"]:
            try:                                    # one model alone is not sure: a second, different model decides if a person must look
                ai2 = self._ai(item, exclude=ai["provider"])
            except ProviderError:
                ai2 = None
            if ai2 and ai2.get("activity_id") and ai2["provider"] != ai["provider"]:
                if ai2["activity_id"] == act:
                    conf = min(0.99, 1 - (1 - conf) * (1 - ai2["confidence"]))
                    source, reason = f"{ai['provider']}+{ai2['provider']}", f"{ai['provider']} and {ai2['provider']} agree on {act}"
                else:
                    conf = max(conf, ai2["confidence"]) * 0.75
                    reason = f"{ai['provider']} chose {act}, {ai2['provider']} chose {ai2['activity_id']} - please check"
                    ai["alternatives"] = [{"activity_id": ai2["activity_id"], "p": round(ai2["confidence"], 3)}] + ai["alternatives"]

        for k in ("use_context", "freight_direction"):
            v, c = ai[k]
            # the AI answers these even for non-fuel items, so it must be clearly sure
            bar = 0.7 if k == "use_context" else self.policy["review"]["ready_threshold"]
            if c >= bar and c > ctx_conf.get(k, 0) and not (k == "freight_direction" and v == "unknown"):
                ctx[k], ctx_conf[k] = v, c
        question = None
        if self.tax.context_key(act) == "use_context" and ctx_conf.get("use_context", 0) < 0.7:
            conf = min(conf, 0.75)
            question = "Where was this fuel used: our own equipment (DG set/boiler), our own vehicles or forklifts, or a transporter's vehicle?"
        if conf < self.policy["review"]["ask_below"] and not question:
            question = "Please confirm what this item is."
        alts = ai["alternatives"]
        return {"activity_id": act, "confidence": round(conf, 3), "source": source, "context": ctx,
                "context_confidence": ctx_conf, "reason": reason, "alternatives": alts, "question": question}

    # ------------------------------------------------------------------ many groups
    def prepare(self, groups: list[dict]) -> None:
        """Haiku writes the internal plain-words reading, 10 items per call, only for items with no exact factor name and no remembered answer."""
        idx = self._index()
        if not (self.use_ai and idx):
            return
        unread = []
        for g in groups:
            rep = g["rep"]
            m = idx.match(rep)
            ek, dk = memory_keys(rep)
            known = self.memory is not None and (self.memory.get_decision(self.org, ek) or self.memory.get_decision(self.org, dk))
            if not (m and m["status"] == "strong") and not known:
                unread.append(rep)
        if unread:
            describe.describe_missing(unread, build_state({}, self.org_context), self.org)

    def classify_groups(self, groups: list[dict], progress=None) -> dict[str, dict]:
        """Lines of one product share one decision; lines a person or an exact name already decided keep their own."""
        self.prepare(groups)
        clusters: dict[str, list[dict]] = {}
        for g in groups:
            clusters.setdefault(product.family_key(g["rep"]) or "g:" + g["key"], []).append(g)
        out: dict[str, dict] = {}
        conc = self.policy["jev"]["concurrency"]
        done = [0]

        def run(cluster):
            family, members = cluster
            found = self._classify_cluster(family, members)
            with self._lock:
                done[0] += len(members)
                if progress:
                    progress(done[0], len(groups))
            return found

        with ThreadPoolExecutor(max_workers=max(1, min(conc, len(clusters)))) as ex:
            for found in ex.map(run, clusters.items()):
                out.update(found)
        return out

    def _classify_cluster(self, family: str, members: list[dict]) -> dict[str, dict]:
        out, open_groups = {}, []
        for g in members:
            decided = self.known(self._read(g["rep"]))
            if decided:
                out[g["key"]] = decided
            else:
                open_groups.append(g)
        if not open_groups:
            return out
        with self._lock:
            one_at_a_time = self._family_locks.setdefault(family, threading.Lock())
        with one_at_a_time:                     # two parts running side by side give one product the same answer
            decision = self._families.get(family)
            if decision is None:                # the most fully described line speaks for the product
                best = max(open_groups, key=lambda g: len(describe.text_of(g["rep"])))
                decision = self.classify(best["rep"])
                if decision.get("source") != "none":
                    self._families[family] = decision
        out.update({g["key"]: copy.deepcopy(decision) for g in open_groups})
        return out

    def remember(self, item: dict, decision: dict, source: str = "auto", scope: str = "vendor", confirmed_by: str | None = None) -> None:
        """A correction is remembered for that vendor and the same product; scope='all' also applies it to the wording from any vendor."""
        aid = decision.get("activity_id") or (f"factor:{decision['factor_match']['id']}" if decision.get("factor_match") else None)
        if self.memory is None or not aid:
            return
        idx = self._index() if aid.startswith("factor:") else None
        saved = mapping.record(item, idx.entry_by_id(aid[7:]) if idx else None, confirmed_by) if source == "user" else None
        exact, wording = memory_keys(item)
        keys = mapping.learning_keys(item) if source == "user" else [exact]
        if source == "user" and scope == "all":
            keys.append(wording)
        for key in keys:
            self.memory.save_decision(self.org, key, aid, decision.get("context"), source, saved)
