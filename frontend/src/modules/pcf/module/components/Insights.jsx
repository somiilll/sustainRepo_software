/**
 * AI Insights drawer for a product footprint.
 * The summary, observations and ranking of reduction options come from Claude when ANTHROPIC_API_KEY is set; every
 * saving figure is simulated by the calculation engine. Without a key the drawer shows rule-based output instead.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, CheckCircle2, ClipboardList, Leaf, Lightbulb, Loader2, RefreshCw, Sparkles, TrendingDown } from "lucide-react";
import { api, fmt } from "../api";
import { Drawer, ErrorNote } from "../../ui";
import { STAGE, unitLabel } from "../shared";
import { AiBadge } from "./AiAssist";
function deriveInsights(p) {
  const r = p.results;
  const out = [];
  if (!r.total) return [{
    tone: "info",
    text: "Add materials and manufacturing data to get insights."
  }];
  const top = [...r.stages].filter(s => s.in_boundary).sort((a, b) => b.co2e - a.co2e)[0];
  if (top) out.push({
    tone: "info",
    text: <><b>{STAGE[top.key].label}</b> drives {fmt.pct(top.share, 0)} of the footprint ({fmt.kg(top.co2e)} kgCO₂e per {unitLabel(p.declared_unit)}).</>
  });
  const hot = r.hotspots[0] && r.lines.find(l => l.id === r.hotspots[0].id && l.section === r.hotspots[0].section);
  if (hot && hot.section === "use") {
    out.push({
      tone: "info",
      text: <>Use-phase energy (<b>{hot.name}</b>, {fmt.pct(hot.share, 0)}) dominates – product energy efficiency and the grid where it is used matter far more than materials.</>,
      target: {
        section: hot.section,
        id: hot.id
      }
    });
  } else if (hot) {
    const q = hot.ef?.quality ?? "secondary";
    out.push(hot.primary ? {
      tone: "good",
      text: <>The largest line, <b>{hot.name}</b> ({fmt.pct(hot.share, 0)}), already uses primary data.</>,
      target: {
        section: hot.section,
        id: hot.id
      }
    } : {
      tone: "warn",
      text: <>The largest line, <b>{hot.name}</b> ({fmt.pct(hot.share, 0)}), uses {/^[aeiou]/.test(q) ? "an" : "a"} {q} factor. A supplier-specific value here would improve accuracy the most.</>,
      target: {
        section: hot.section,
        id: hot.id
      }
    });
  }
  const gateHot = r.lines.filter(l => !l.excluded && (l.section === "components" || l.section === "manufacturing")).sort((a, b) => b.co2e - a.co2e)[0];
  if (gateHot && gateHot.id !== hot?.id && !gateHot.primary) out.push({
    tone: "warn",
    text: <>Within cradle-to-gate, <b>{gateHot.name}</b> is the biggest contributor and relies on secondary data.</>,
    target: {
      section: gateHot.section,
      id: gateHot.id
    }
  });
  if (r.primary_data_share < 0.5) out.push({
    tone: "warn",
    text: <>Primary data share is {fmt.pct(r.primary_data_share, 0)}. Customers using PACT increasingly expect more than 50% – request PCFs from the top suppliers.</>
  });else out.push({
    tone: "good",
    text: <>Primary data share is {fmt.pct(r.primary_data_share, 0)} – above the 50% level customers typically look for.</>
  });
  if (r.dqr) out.push({
    tone: r.dqr.overall <= 2 ? "good" : "warn",
    text: <>Data quality is <b>{r.dqr.rating}</b> ({r.dqr.overall.toFixed(2)}). Weakest dimension: {[["technological", r.dqr.te], ["geographical", r.dqr.ge], ["temporal", r.dqr.ti]].sort((a, b) => b[1] - a[1])[0][0]}.</>
  });
  const indicative = r.lines.filter(l => !l.excluded && l.ef?.quality === "indicative").reduce((a, l) => a + l.share, 0);
  if (indicative > 0.2) out.push({
    tone: "warn",
    text: <>{fmt.pct(indicative, 0)} of emissions rest on indicative (rounded public) factors – replace them before external claims.</>
  });
  return out;
}
const ICON = {
  info: <Lightbulb size={15} className="text-violet-600" />,
  warn: <AlertTriangle size={15} className="text-amber-500" />,
  good: <CheckCircle2 size={15} className="text-green-600" />
};
export function InsightsDrawer({
  p,
  onClose,
  onOpen
}) {
  const r = p.results;
  const insights = deriveInsights(p);
  const qc = useQueryClient();
  const [applied, setApplied] = useState(null);
  const ai = useQuery({
    queryKey: ["ai-insights", p.id, p.updated_at],
    queryFn: () => api.post(`/products/${p.id}/ai/insights`),
    staleTime: Infinity,
    retry: false
  });
  const apply = useMutation({
    mutationFn: lv => api.post(`/products/${p.id}/levers/${lv.id}/apply`),
    onSuccess: (x, lv) => {
      setApplied(`${lv.title}: ${fmt.kg(lv.saving_kg)} kgCO₂e saved`);
      qc.setQueryData(["product", p.id], x);
      qc.invalidateQueries({
        queryKey: ["products"]
      });
    }
  });
  const u = unitLabel(p.declared_unit);
  return <Drawer title={<span className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-violet-600"><Sparkles size={15} /></span> AI Insights</span>} onClose={onClose}>
      <div className="-mt-1 mb-5 flex items-center justify-between gap-3 text-xs text-ink-soft">
        <span>For {p.name}. {ai.data?.source === "ai" ? "AI-written text – check before sharing. " : ""}Savings are calculated by the engine.</span>
        <button className="flex shrink-0 items-center gap-1 text-brand" onClick={() => ai.refetch()} disabled={ai.isFetching}><RefreshCw size={12} className={ai.isFetching ? "animate-spin" : ""} /> Refresh</button>
      </div>

      <section className="mb-6 rounded-xl border border-violet-100 bg-gradient-to-br from-violet-50/70 to-emerald-50/50 p-4">
        <div className="mb-2 flex items-center justify-between"><h4 className="flex items-center gap-1.5 text-sm font-semibold"><Sparkles size={14} className="text-violet-600" /> Summary</h4>{ai.data && <AiBadge source={ai.data.source} />}</div>
        {ai.isLoading ? <p className="flex items-center gap-2 text-sm text-ink-soft"><Loader2 size={14} className="animate-spin" /> Analysing the footprint…</p> : ai.error ? <ErrorNote error={ai.error} /> : ai.data && <>
            <p className="text-[13.5px] leading-relaxed">{ai.data.summary}</p>
            {ai.data.source === "ai" && ai.data.key_points.length > 0 && <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px]">{ai.data.key_points.map((k, i) => <li key={i}>{k}</li>)}</ul>}
            {ai.data.source === "rules" && <p className="mt-2 text-[11px] text-ink-soft">Rule-based summary – {ai.data.fallback_reason}.</p>}
          </>}
      </section>

      <section className="mb-6">
        <h4 className="mb-1 flex items-center gap-1.5 text-sm font-semibold"><TrendingDown size={14} className="text-green-600" /> Reduction options</h4>
        <p className="mb-2 text-xs text-ink-soft">Each saving is a what-if run through the calculation engine, per {u}. Applying one edits the footprint – save a version first to compare.</p>
        {applied && <div className="mb-2 flex items-center gap-2 rounded-lg bg-mint px-3 py-2 text-[13px] text-green-800"><CheckCircle2 size={14} /> Applied – {applied}</div>}
        <ErrorNote error={apply.error} />
        {ai.data && !ai.data.levers.length && <p className="text-sm text-ink-soft">No simulated reduction options for this product yet.</p>}
        <ul className="space-y-2">
          {ai.data?.levers.map((lv, i) => <li key={lv.id} className="rounded-lg border border-line px-3 py-2.5 text-[13px]">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-green-50 text-[11px] font-semibold text-green-700">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <button className="text-left font-medium hover:text-brand" onClick={() => onOpen(lv.section, lv.line_id)}>{lv.title}</button>
                  {lv.why && <span className="mt-0.5 block text-xs text-ink-soft">{lv.why}</span>}
                </span>
                <span className="shrink-0 text-right tabular-nums"><b className="text-green-700">−{fmt.kg(lv.saving_kg)}</b> <span className="text-xs text-ink-soft">kgCO₂e</span>
                  <span className="block text-xs text-ink-soft">−{fmt.pct(lv.saving_pct, lv.saving_pct < 0.01 ? 2 : 1)}</span></span>
                <button className="btn-outline shrink-0 px-3 py-1 text-xs" disabled={apply.isPending} onClick={() => confirm(`Apply "${lv.title}"? This edits the ${lv.section} line.`) && apply.mutate(lv)}>Apply</button>
              </div>
            </li>)}
        </ul>
        {ai.data && ai.data.all_levers > ai.data.levers.length && <p className="mt-1.5 text-[11px] text-ink-soft">Showing {ai.data.levers.length} of {ai.data.all_levers} simulated options.</p>}
        {ai.data && ai.data.data_actions.length > 0 && <div className="mt-3 rounded-lg border border-line p-3">
            <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold"><ClipboardList size={13} /> Data improvements</div>
            <ul className="list-disc space-y-0.5 pl-5 text-[13px]">{ai.data.data_actions.map((d, i) => <li key={i}>{d}</li>)}</ul>
          </div>}
      </section>

      <section className="mb-6">
        <h4 className="mb-2 text-sm font-semibold">Key checks</h4>
        <ul className="space-y-2">
          {insights.map((x, i) => <li key={i} className="flex gap-2.5 rounded-lg border border-line px-3 py-2.5 text-[13px]">
              <span className="mt-0.5 shrink-0">{ICON[x.tone]}</span>
              <span className="flex-1">{x.text}</span>
              {x.target && <button className="shrink-0 self-center text-brand" title="Open line" onClick={() => onOpen(x.target.section, x.target.id)}><ArrowRight size={15} /></button>}
            </li>)}
        </ul>
      </section>

      <section className="mb-6">
        <h4 className="mb-1 text-sm font-semibold">Open points ({r.warnings.length})</h4>
        <p className="mb-2 text-xs text-ink-soft">Resolve before submitting for verification.</p>
        {r.warnings.length ? <ul className="space-y-1.5 text-[13px]">
            {r.warnings.map((w, i) => <li key={i} className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-amber-900"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-500" />{w}</li>)}
          </ul> : <p className="flex items-center gap-2 text-sm text-green-700"><CheckCircle2 size={15} /> No open points.</p>}
        {r.cut_off.lines_below > 0 && <p className="mt-2 text-xs text-ink-soft">{r.cut_off.lines_below} lines are below the {r.cut_off.threshold_pct}% cut-off ({fmt.pct(r.cut_off.share_below, 2)} of total). They stay included.</p>}
      </section>

      <section>
        <h4 className="mb-1 flex items-center gap-1.5 text-sm font-semibold"><Leaf size={14} className="text-lime-600" /> Reported separately (ISO 14067 §7.2)</h4>
        <p className="mb-3 text-xs text-ink-soft">Not netted into the PCF.</p>
        <dl className="grid grid-cols-2 gap-3 text-[13px]">
          {[["Fossil GHG", r.ghg.fossil, "kgCO₂e"], ["Direct land-use change", r.ghg.dluc, "kgCO₂e"], ["Biogenic removals", r.ghg.biogenic_removals, "kgCO₂"], ["Biogenic emissions", r.ghg.biogenic_emissions, "kgCO₂"], ["Aircraft emissions", r.ghg.aircraft, "kgCO₂e"], ["PCF incl. biogenic", r.ghg.pcf_incl_biogenic, "kgCO₂e"]].map(([l, v, un]) => <div key={l} className="rounded-lg border border-line px-3 py-2"><dt className="text-ink-soft">{l}</dt><dd className="font-semibold tabular-nums">{fmt.kg(v)} <span className="font-normal text-ink-soft">{un}</span></dd></div>)}
        </dl>
      </section>
    </Drawer>;
}