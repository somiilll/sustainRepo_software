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
from .. import product
from ..group import dimension, memory_keys
from .base import ProviderError, Question
from . import describe
from .factors import item_text, sector_map, slim
from .providers import PROVIDERS

SHORTLIST = 6
ALTERNATIVES = 8
MAX_CHOICES = 250        # Jev takes at most 255 choices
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
    "material the line does not show. Waste or scrap wording means a waste-treatment factor. Pick the most specific name that is still true.")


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
                     ("freight_mode", "Freight mode"), ("origin", "From"), ("destination", "To")]:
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
        if profile := product.profile_of(d):
            parts.append("Product profile (AI inference): " + "; ".join(f"{k}: {v}" for k, v in profile.items()))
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

    def _choose_factor(self, item: dict, dom: str, cands: list[dict]) -> dict:
        """Jev picks the sector and narrows the factor names to a shortlist; Haiku makes the final factor choice."""
        idx = self._index()
        state = build_state(item, self.org_context)
        sectors, _ = sector_map()
        by_sec: dict[str, list[dict]] = {}
        for c in cands:
            by_sec.setdefault(idx.sector_of(c) or "other_manufacturing", []).append(c)
        rd = item.get("_described") or {}
        extra = " ".join([rd.get("plain", ""), *rd.get("synonyms", [])])
        sec = "all"
        if dom in ("purchased_goods", "purchased_services", "capital_goods") and len(cands) > 150 and len(by_sec) > 1:
            q = Question("sector", "Which sector does this purchase belong to? Decide what the product or service really is and what this company does with it.",
                         {k: sectors.get(k, k) for k in by_sec})
            a, _ = self._ask(state, [q])
            sec = a["sector"].choice
            near = list(dict.fromkeys([sec, *(k for k, v in sorted(a["sector"].probabilities.items(), key=lambda kv: -kv[1]) if k in by_sec and v)]))[:3]
            # sector is a hint, not a gate: names sharing a word anywhere + every name in Jev's likeliest sectors, so the choice is by meaning
            merged = [*idx.rank(item, cands, extra, matching_only=True)[:20]]
            for k in near:
                merged += idx.rank(item, by_sec[k], extra)
            pool = list({c["id"]: c for c in merged}.values())[:MAX_CHOICES]
        elif len(by_sec) == 1:
            sec = next(iter(by_sec))                   # freight, waste and travel lists are short and are not grouped by industry
        if sec == "all" or len(by_sec) == 1:
            pool = idx.rank(item, cands, extra)[:MAX_CHOICES]
        show_sector = len(by_sec) > 1 and sec != "all"
        per = lambda c: f", per {'/'.join(c['allowed_units'][:3])}" if c["method"] == "activity" and c.get("allowed_units") else ""
        choices = {f"f{i}": f"{c['name']} ({c['category'].split(' - ')[0]}, {c['method']}{per(c)}" + (f", {sectors.get(idx.sector_of(c) or '', '')[:40]}" if show_sector else "") + ")"
                   for i, c in enumerate(pool)}
        choices["none"] = "None of these names describes the item"
        q = Question("factor", FACTOR_QUESTION, choices)
        a, p = self._ask(state, [q])
        ans = a["factor"]
        tags = ["jev_pick"] + (["unknown_brand"] if rd.get("unknown") else [])
        order = [k for k, v in sorted(ans.probabilities.items(), key=lambda kv: -kv[1]) if k in choices and k != "none" and v]
        short_keys = list(dict.fromkeys(([ans.choice] if ans.choice in choices and ans.choice != "none" else []) + order))[:SHORTLIST]
        short_keys = short_keys or [f"f{i}" for i in range(min(SHORTLIST, len(pool)))]
        jev_top = int(short_keys[0][1:])
        hq_choices = {k: choices[k] for k in short_keys}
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
        question = "Please confirm what this item is." if level in ("uncertain", "guess") else None
        if unresolved:
            level, tags = "uncertain", [*tags, "variant_unspecified"]
            question = "The item does not say which variant it is - please choose the right one."
        return self._factor_decision(picked, p.name, f"{p.name} identified '{picked['name']}' (sector {sec})", alts, level, tags, question)

    # ------------------------------------------------------------------ one group
    def _read(self, item: dict) -> dict:
        rd = describe.lookup(describe.text_of(item)) if self.use_ai else None
        return {**item, "_described": rd} if rd else item

    def known(self, item: dict) -> dict | None:
        """A decision that needs no AI: a person's earlier answer, an exact factor name, or a remembered confident answer."""
        ek, dk = memory_keys(item)
        mem = None
        keys = [(ek, 0.99), (dk, 0.95)]
        if family := product.family_key(item, item.get("_described")):
            keys.append(("f:" + family, 0.93))
        scope_of = lambda key: "the same product" if key.startswith("f:") else "all vendors" if key == dk else "this vendor"
        if self.memory is not None:
            found = [(key, base, self.memory.get_decision(self.org, key)) for key, base in keys]
            found = [f for f in found if f[2] and (not f[0].startswith("f:") or f[2]["source"] == "user")]   # only a person's answer carries over to equivalent products
            for key, base, m in sorted(found, key=lambda f: f[2]["source"] != "user"):                       # and it outranks a remembered AI answer
                if str(m["activity_id"]).startswith("factor:"):
                    idx = self._index()
                    ent = idx.entry_by_id(m["activity_id"][7:]) if idx else None
                    if ent:
                        mem = {**self._factor_decision(ent, "memory", "Remembered factor choice", [], "certain",
                                                       ["confirmed_by_you"] if m["source"] == "user" else ["remembered_ai_answer"]),
                               "memory_source": m["source"], "memory_scope": scope_of(key)}
                        break
                if m["activity_id"] in self.tax.activities:
                    conf = base if m["source"] == "user" else base - 0.03
                    mem = {"activity_id": m["activity_id"], "confidence": conf, "source": "memory", "memory_source": m["source"],
                           "memory_scope": scope_of(key), "context": m["context"], "reason": f"Remembered ({'your correction' if m['source'] == 'user' else 'earlier confident decision'}, used {m['hits']}x)",
                           "alternatives": [], "question": None}
                    break
        if mem and mem["memory_source"] == "user":
            return mem
        return self._factor_first(item) or mem

    def classify(self, item: dict) -> dict:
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
        texts = []
        for g in groups:
            rep = g["rep"]
            m = idx.match(rep)
            ek, dk = memory_keys(rep)
            known = self.memory is not None and (self.memory.get_decision(self.org, ek) or self.memory.get_decision(self.org, dk))
            if not (m and m["status"] == "strong") and not known:
                texts.append(describe.text_of(rep))
        if texts:
            describe.describe_missing(texts, build_state({}, self.org_context))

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
        decision = self._families.get(family)
        if decision is None:                    # the most fully described line speaks for the product
            best = max(open_groups, key=lambda g: len(describe.text_of(g["rep"])))
            decision = self.classify(best["rep"])
            if decision.get("source") != "none":
                self._families[family] = decision
        out.update({g["key"]: copy.deepcopy(decision) for g in open_groups})
        return out

    def remember(self, item: dict, decision: dict, source: str = "auto", scope: str = "vendor") -> None:
        """A correction is remembered for that vendor only; scope='all' also applies it to the same wording from any vendor."""
        aid = decision.get("activity_id") or (f"factor:{decision['factor_match']['id']}" if decision.get("factor_match") else None)
        if self.memory is None or not aid:
            return
        ek, dk = memory_keys(item)
        self.memory.save_decision(self.org, ek, aid, decision.get("context"), source)
        if source == "user" and (family := item.get("family")):
            self.memory.save_decision(self.org, "f:" + family, aid, decision.get("context"), source)
        if source == "user" and scope == "all":
            self.memory.save_decision(self.org, dk, aid, decision.get("context"), source)
