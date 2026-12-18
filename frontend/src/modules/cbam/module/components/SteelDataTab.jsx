import { CheckCircle2, CircleAlert, Layers } from "lucide-react";
import { Badge, Empty } from "../../ui";
import { fmtCn } from "./CnSelect";

const FIELDS = {
  reducing_agent: { label: "Main reducing agent" },
  mn_pct: { label: "Manganese (Mn)", unit: "% mass" }, cr_pct: { label: "Chromium (Cr)", unit: "% mass" }, ni_pct: { label: "Nickel (Ni)", unit: "% mass" },
  other_alloys_pct: { label: "Other alloy elements (total)", unit: "% mass" }, carbon_pct: { label: "Carbon", unit: "% mass" },
  scrap_t_per_t: { label: "Scrap used", unit: "t per t product" }, preconsumer_scrap_pct: { label: "Pre-consumer scrap", unit: "% of scrap" },
};
const REDUCING_AGENTS = ["Coke / coal", "Natural gas", "Hydrogen", "Charcoal / biomass", "Electricity (electric arc furnace)", "Other"];

function SteelField({ k, p, hint, onChange }) {
  const { label, unit } = FIELDS[k];
  const value = p.table_3_1?.[k] ?? "";
  return (
    <label className="block" data-testid={`steel-field-${k}-${p.id}`}>
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-stone-500">{label}</span>
      {k === "reducing_agent" ? (
        <select className="input" data-testid={`steel-${k}-${p.id}`} value={value} onChange={(e) => onChange(k, e.target.value)}>
          <option value="">Not set</option>{REDUCING_AGENTS.map((a) => <option key={a}>{a}</option>)}
        </select>
      ) : (
        <div className="relative">
          <input type="number" step="any" min={0} className="input pr-28" data-testid={`steel-${k}-${p.id}`} value={value} onChange={(e) => onChange(k, e.target.value === "" ? "" : Number(e.target.value))} />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400">{unit}</span>
        </div>
      )}
      {hint && <span className="mt-1 block text-xs text-stone-400">{hint}</span>}
    </label>
  );
}

function SteelCard({ p, t, onChange }) {
  const optional = k => k === "reducing_agent" && ["Crude steel", "Iron or steel products"].includes(t.category);
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" data-testid={`steel-data-${p.id}`}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-700"><Layers size={18} /></span>
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-emerald-950">{p.name}</h3>
          <p className="text-xs text-stone-500">{t.category}{p.cn_code ? ` · CN ${fmtCn(p.cn_code)}` : ""}</p>
        </div>
        <span className="ml-auto" data-testid={`steel-status-${p.id}`}>
          {t.missing.length ? <Badge tone="amber"><CircleAlert size={12} className="mr-1 inline" />{t.missing.length} missing</Badge> : <Badge tone="green"><CheckCircle2 size={12} className="mr-1 inline" />Complete</Badge>}
        </span>
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {t.fields.map((k) => <SteelField key={k} k={k} p={p} hint={optional(k) ? "Report it if known" : undefined} onChange={onChange} />)}
      </div>
    </section>
  );
}

/** Extra parameters reported to the importer. Only processes whose CN code needs them are listed. */
export function SteelDataTab({ doc, res, updProc }) {
  const cards = doc.processes.map((p) => ({ p, t: res?.processes.find((r) => r.process_id === p.id)?.table_3_1 })).filter((x) => x.t);
  if (!cards.length) return <Empty icon={<Layers size={22} />} title="No steel data needed" body="None of the processes in this run make a good that needs extra steel parameters. If you changed a CN code, save first." />;
  return (
    <div className="space-y-5" data-testid="steel-data-tab">
      <p className="text-sm text-stone-500">Extra parameters you report to the importer (Guidance 5d, Table 3-1). They do not change the embedded emissions.</p>
      {cards.map(({ p, t }) => <SteelCard key={p.id} p={p} t={t} onChange={(k, v) => updProc(p.id, { table_3_1: { ...(p.table_3_1 ?? {}), [k]: v } })} />)}
    </div>
  );
}
