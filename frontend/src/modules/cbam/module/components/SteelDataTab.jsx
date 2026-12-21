import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, CircleAlert, Layers } from "lucide-react";
import { api } from "../api";
import { RouteMixField } from "./RouteMixField";
import { Badge, Empty } from "../../ui";
import { fmtCn } from "./CnSelect";

const FIELDS = {
  reducing_agent: { label: "Main reducing agent" },
  mn_pct: { label: "Manganese (Mn)", unit: "% mass" }, cr_pct: { label: "Chromium (Cr)", unit: "% mass" }, ni_pct: { label: "Nickel (Ni)", unit: "% mass" },
  other_alloys_pct: { label: "Other alloy elements (total)", unit: "% mass" }, carbon_pct: { label: "Carbon", unit: "% mass" },
  scrap_t_per_t: { label: "Scrap used", unit: "t per t product" }, preconsumer_scrap_pct: { label: "Pre-consumer scrap", unit: "% of scrap" },
};
const MAX = { mn_pct: 100, cr_pct: 100, ni_pct: 100, other_alloys_pct: 100, carbon_pct: 100, preconsumer_scrap_pct: 100, scrap_t_per_t: 1.5 };
const REDUCING_AGENTS = ["Coke / coal", "Natural gas", "Hydrogen", "Charcoal / biomass", "Electricity (electric arc furnace)", "Other"];

function SteelField({ k, cn, values, hint, onChange }) {
  const { label, unit } = FIELDS[k];
  const value = values?.[k] ?? "";
  return (
    <label className="block" data-testid={`steel-field-${k}-${cn}`}>
      <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-stone-500">{label}</span>
      {k === "reducing_agent" ? (
        <select className="input" data-testid={`steel-${k}-${cn}`} value={value} onChange={(e) => onChange(k, e.target.value)}>
          <option value="">Not set</option>{REDUCING_AGENTS.map((a) => <option key={a}>{a}</option>)}
        </select>
      ) : (
        <div className="relative">
          <input type="number" step="any" min={0} max={MAX[k]} className="input pr-24" data-testid={`steel-${k}-${cn}`} value={value} onChange={(e) => onChange(k, e.target.value === "" ? "" : Number(e.target.value))} />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-stone-400">{unit}</span>
        </div>
      )}
      {hint && <span className="mt-1 block text-xs text-stone-400">{hint}</span>}
    </label>
  );
}

function SteelCard({ g, process, values, mix, showMix, onChange, onMix }) {
  const t = g.table_3_1;
  const cn = g.cn_code.replace(/\D/g, "");
  const routes = useQuery({ queryKey: ["benchmark-routes", cn], queryFn: () => api.get(`/reference/benchmark-routes?cn=${cn}`), staleTime: Infinity });
  const optional = (k) => k === "reducing_agent" && ["Crude steel", "Iron or steel products"].includes(t.category);
  const missing = t.fields.filter((k) => !optional(k) && (values[k] ?? "") === "");
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" data-testid={`steel-data-${cn}`}>
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-700"><Layers size={18} /></span>
        <div className="min-w-0">
          <h3 className="text-lg font-semibold text-emerald-950">{g.name}</h3>
          <p className="text-xs text-stone-500">{process.name} · {t.category} · CN {fmtCn(g.cn_code)}</p>
        </div>
        <span className="ml-auto" data-testid={`steel-status-${cn}`}>
          {t.errors?.length ? <Badge tone="red"><CircleAlert size={12} className="mr-1 inline" />Check values</Badge> : missing.length ? <Badge tone="amber"><CircleAlert size={12} className="mr-1 inline" />{missing.length} missing</Badge> : <Badge tone="green"><CheckCircle2 size={12} className="mr-1 inline" />Complete</Badge>}
        </span>
      </div>
      <div className="grid gap-x-4 gap-y-4 md:grid-cols-2 xl:grid-cols-4">
        {t.fields.map((k) => <SteelField key={k} k={k} cn={cn} values={values} hint={optional(k) ? "Report it if known" : undefined} onChange={(key, v) => onChange(cn, { ...values, [key]: v })} />)}
      </div>
      {!!t.errors?.length && <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-red-700" data-testid={`steel-errors-${cn}`}>{t.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
      {showMix && !!routes.data?.[cn]?.length && <RouteMixField options={routes.data[cn]} mix={mix} onChange={onMix} />}
    </section>
  );
}

const GOODS = ["intermediate_product", "precursor_product", "final_product"];

/** A good leaves the route when it is final, partly used outside, or no process of the route takes it as an input. */
const leavesRoute = (o, doc) => o.type === "final_product" || o.use_scope === "partial"
  || !doc.processes.some((q) => (q.inputs ?? []).some((i) => i.product_id === o.product_id));

/** Extra parameters reported to the importer, once for each CN code that leaves the route and needs them (Guidance 3, section 4.9.1.2). */
export function SteelDataTab({ doc, res, upd }) {
  const seen = new Set();
  const cards = doc.processes.flatMap((p) => (res?.processes.find((r) => r.process_id === p.id)?.goods ?? [])
    .filter((g) => g.table_3_1 && (p.outputs ?? []).some((o) => o.product_id === g.product_id && GOODS.includes(o.type) && leavesRoute(o, doc)))
    .map((g) => ({ g, p })))
    .filter(({ g }) => !seen.has(g.cn_code) && seen.add(g.cn_code));
  if (!cards.length) return <Empty icon={<Layers size={22} />} title="No steel data needed" body="No good leaving this route needs extra steel parameters. Goods used only inside the route are not reported. If you changed a CN code, save first." />;
  return (
    <div className="flex flex-col gap-5 pt-5" data-testid="steel-data-tab">
      {cards.map(({ g, p }) => <SteelCard key={g.cn_code} g={g} process={p} showMix={!doc.route_id} values={doc.steel_data?.[g.cn_code.replace(/\D/g, "")] ?? g.table_3_1.values ?? {}} mix={doc.route_mix?.[g.cn_code.replace(/\D/g, "")]} onChange={(cn, values) => upd({ steel_data: { ...doc.steel_data, [cn]: values } })}
        onMix={(rows) => upd({ route_mix: { ...doc.route_mix, [g.cn_code.replace(/\D/g, "")]: rows } })} />)}
    </div>
  );
}
