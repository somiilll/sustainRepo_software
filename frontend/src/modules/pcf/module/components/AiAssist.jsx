/** AI helpers inside the component form: factor suggestions and reading a supplier PCF / EPD PDF. */
import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, FileUp, Loader2, Quote, Sparkles } from "lucide-react";
import { api } from "../api";
import { Badge, ErrorNote } from "../../ui";
import { QualityBadge } from "../shared";
export function useAiStatus() {
  return useQuery({
    queryKey: ["ai-status"],
    queryFn: () => api.get("/ai/status"),
    staleTime: 60_000
  });
}
export function AiBadge({
  source
}) {
  return source === "ai" ? <span className="inline-flex items-center gap-1 rounded bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700"><Sparkles size={10} /> AI</span> : <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-medium text-gray-600" title="AI is off or unavailable – rule-based result">Rule-based</span>;
}
export const aiButton = "btn rounded-full border border-violet-200 bg-gradient-to-r from-violet-50 to-emerald-50 text-violet-700 hover:from-violet-100 hover:to-emerald-100";
export function FactorSuggest({
  name,
  type,
  origin,
  onPick,
  onCbam
}) {
  const m = useMutation({
    mutationFn: () => api.post("/ai/suggest-factor", {
      name,
      type,
      origin
    })
  });
  const [picked, setPicked] = useState(null);
  const r = m.data;
  return <div className="mb-4">
      <button type="button" className={aiButton} disabled={!name.trim() || m.isPending} onClick={() => {
      setPicked(null);
      m.mutate();
    }} title={name.trim() ? "Suggest emission factors from the component name" : "Enter a component name first"}>
        {m.isPending ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} Suggest factor
      </button>
      <ErrorNote error={m.error} />
      {r && <div className="mt-3 rounded-xl border border-violet-100 bg-violet-50/40 p-3">
          <div className="mb-2 flex items-center justify-between text-xs text-ink-soft">
            <span>Suggestions for <b className="text-ink">{name}</b></span><AiBadge source={r.source} />
          </div>
          {!r.suggestions.length && <p className="text-sm text-ink-soft">No match found – search the library below.</p>}
          <div className="space-y-1.5">
            {r.suggestions.map(s => <div key={s.factor_id} className="flex items-center gap-3 rounded-lg border border-line bg-white px-3 py-2 text-[13px]">
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 font-medium"><span className="truncate">{s.factor.name}</span><QualityBadge q={s.factor.quality} /></span>
                  <span className="block text-xs text-ink-soft">{s.reason}</span>
                </span>
                <span className="shrink-0 tabular-nums"><b>{s.factor.co2e}</b> <span className="text-ink-soft">/kg</span></span>
                <Badge tone={s.confidence === "high" ? "green" : s.confidence === "medium" ? "amber" : "gray"} tiny>{s.confidence}</Badge>
                <button type="button" className={picked === s.factor_id ? "btn-primary px-3 py-1 text-xs" : "btn-outline px-3 py-1 text-xs"} onClick={() => {
            setPicked(s.factor_id);
            onPick(s.factor, r.material_class);
          }}>
                  {picked === s.factor_id ? <><Check size={12} /> Used</> : "Use"}
                </button>
              </div>)}
          </div>
          {r.cbam_relevant && r.cn_code && <button type="button" className="mt-2 text-xs font-medium text-brand underline" onClick={() => onCbam(r.cn_code)}>
              CBAM good (CN {r.cn_code}) – look up the CBAM default value instead
            </button>}
          {r.note && <p className="mt-2 text-xs text-ink-soft">{r.note}</p>}
          {r.source === "rules" && r.fallback_reason && <p className="mt-2 text-[11px] text-ink-soft">Keyword match – {r.fallback_reason}.</p>}
        </div>}
    </div>;
}
export function SupplierPdfReader({
  year,
  onUse
}) {
  const [file, setFile] = useState(null);
  const [used, setUsed] = useState(false);
  const m = useMutation({
    mutationFn: f => {
      const fd = new FormData();
      fd.append("file", f);
      return api.form(`/ai/extract-pcf?reference_year=${year}`, fd);
    }
  });
  const x = m.data?.extracted;
  return <div className="mb-4 rounded-xl border border-dashed border-violet-200 bg-violet-50/30 p-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className={`${aiButton} cursor-pointer`}>
          {m.isPending ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />} {m.isPending ? "Reading document…" : "Read supplier PCF / EPD (PDF)"}
          <input type="file" accept="application/pdf" className="hidden" disabled={m.isPending} onChange={e => {
          const f = e.target.files?.[0];
          if (f) {
            setFile(f);
            setUsed(false);
            m.mutate(f);
          }
          e.target.value = "";
        }} />
        </label>
        <span className="text-xs text-ink-soft">{file ? file.name : "AI pulls out the value, boundary, year and standard, and checks them against this footprint's method."}</span>
      </div>
      <ErrorNote error={m.error} />
      {x && m.data && <div className="mt-3 space-y-2 text-[13px]">
          {!x.found ? <p className="text-amber-700">No carbon footprint found in this document.</p> : <>
              <div className="flex items-center justify-between"><b>{x.product_name || "Product"} – {x.supplier_name || "Supplier"}</b><AiBadge source="ai" /></div>
              <dl className="grid grid-cols-3 gap-2 rounded-lg border border-line bg-white p-2.5">
                {[["Stated value", x.pcf_value !== null ? `${x.pcf_value} ${x.pcf_unit}` : "–"], ["Declared unit", x.declared_unit || "–"], ["Per kg", m.data.value_per_kg !== null ? `${+m.data.value_per_kg.toFixed(4)} kgCO₂e/kg` : "needs input"], ["Boundary", x.boundary], ["Standard", x.standard || "–"], ["GWP basis", x.gwp_source], ["Year", x.reference_year ?? "–"], ["Document", x.document_type], ["Verified", x.third_party_verified === null ? "–" : x.third_party_verified ? `Yes${x.verifier ? ` (${x.verifier})` : ""}` : "No"]].map(([k, v]) => <div key={k}><dt className="text-[11px] text-ink-soft">{k}</dt><dd className="font-medium">{v}</dd></div>)}
              </dl>
              {m.data.warnings.map(w => <div key={w} className="flex gap-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900"><AlertTriangle size={13} className="mt-0.5 shrink-0 text-amber-500" />{w}</div>)}
              {x.evidence.length > 0 && <details className="text-xs text-ink-soft"><summary className="cursor-pointer">Evidence from the document ({x.evidence.length})</summary>
                  <ul className="mt-1.5 space-y-1">{x.evidence.map((e, i) => <li key={i} className="flex gap-1.5"><Quote size={11} className="mt-0.5 shrink-0" /><span><b>{e.field}</b>{e.page ? ` (p. ${e.page})` : ""}: “{e.quote}”</span></li>)}</ul>
                </details>}
              {m.data.value_per_kg !== null && <button type="button" className="btn-primary px-4 py-1.5 text-xs" disabled={used} onClick={() => {
          onUse(+m.data.value_per_kg.toFixed(6), `${x.document_type}: ${x.supplier_name || ""} – ${x.product_name || ""}${x.standard ? ` (${x.standard})` : ""}`.trim(), x.reference_year);
          setUsed(true);
        }}>
                  {used ? <><Check size={12} /> Value filled in – check it below</> : `Use ${+m.data.value_per_kg.toFixed(4)} kgCO₂e/kg`}
                </button>}
            </>}
        </div>}
    </div>;
}