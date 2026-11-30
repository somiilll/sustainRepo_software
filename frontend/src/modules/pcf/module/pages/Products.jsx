import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Boxes, Building2, CalendarDays, CheckCircle2, Gauge, Package, Plus, Search, ShieldCheck, Weight } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, Empty, ErrorNote, Field, FormSection, KpiCard, Loading, Modal, PageHeader, statusTone } from "../../ui";
import { BoundaryBadge, DqrBadge, StageBar, unitLabel } from "../shared";
export default function Products() {
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("All");
  const list = useQuery({
    queryKey: ["products"],
    queryFn: () => api.get("/products")
  });
  const rows = useMemo(() => (list.data ?? []).filter(p => (status === "All" || p.status === status) && (!q || `${p.name} ${p.sku ?? ""} ${p.category ?? ""}`.toLowerCase().includes(q.toLowerCase()))), [list.data, q, status]);
  const all = list.data ?? [];
  const verified = all.filter(p => p.status === "Verified").length;
  const avgPds = all.length ? all.reduce((a, p) => a + p.summary.primary_data_share, 0) / all.length : 0;
  return <div>
      <PageHeader icon={<Package size={22} />} title="Product Carbon Footprints" subtitle="ISO 14067 · per declared unit · GWP100 IPCC AR6" actions={<>
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input className="input w-64 rounded-full pl-9" placeholder="Search products…" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> New PCF</button>
        </>} />
      <div className="space-y-5 p-6">
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <KpiCard label="Products" value={all.length} icon={<Boxes size={18} />} accent="green" delta={`${all.filter(p => p.boundary === "cradle-to-grave").length} cradle-to-grave`} />
          <KpiCard label="Verified PCFs" value={verified} unit={`of ${all.length}`} icon={<ShieldCheck size={18} />} accent="teal" bar={all.length ? verified / all.length : 0} />
          <KpiCard label="Avg primary data share" value={fmt.pct(avgPds, 0)} icon={<CheckCircle2 size={18} />} accent="blue" bar={avgPds} delta="Cradle-to-gate emissions from supplier or site data" />
          <KpiCard label="Open data points" value={all.reduce((a, p) => a + p.summary.warnings, 0)} icon={<Gauge size={18} />} accent="amber" delta="Warnings across all products" />
        </div>
        <div className="flex items-center gap-3">
          <div className="inline-flex rounded-full border border-line bg-white p-1">
            {["All", "Draft", "In review", "Verified"].map(s => <button key={s} onClick={() => setStatus(s)} className={`rounded-full px-4 py-1.5 text-sm ${status === s ? "bg-brand text-white" : "text-ink hover:bg-gray-50"}`}>{s}</button>)}
          </div>
        </div>
        <div className="card overflow-x-auto">
          {list.isLoading ? <Loading /> : list.error ? <div className="p-5"><ErrorNote error={list.error} /></div> : !rows.length ? <Empty icon={<Package size={22} />} title={all.length ? "No products match" : "No product footprints yet"} body="Create a PCF from a bill of materials, site energy from your GHG logs and supplier data." action={<button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> New PCF</button>} /> : <table className="w-full">
              <thead><tr>{["Product", "Facility", "Boundary", "PCF", "Intensity", "Stage mix", "Data quality", "Primary data", "Status", "Updated"].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>
                {rows.map(p => <tr key={p.id} className="cursor-pointer hover:bg-gray-50/70" onClick={() => nav(`/pcf-studio/products/${p.id}`)}>
                    <td className="td">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-50 text-purple-600"><Boxes size={16} /></span>
                        <div><div className="font-semibold">{p.name}</div><div className="text-xs text-ink-soft">{p.sku} · {p.category}</div></div>
                      </div>
                    </td>
                    <td className="td">{p.facility_name ?? "–"}<div className="text-xs text-ink-soft">{p.manufacturing_location}</div></td>
                    <td className="td"><BoundaryBadge b={p.boundary} /></td>
                    <td className="td"><span className="font-semibold tabular-nums">{fmt.kg(p.summary.total)}</span> <span className="text-xs text-ink-soft">kgCO₂e/{unitLabel(p.declared_unit)}</span></td>
                    <td className="td tabular-nums">{fmt.kg(p.summary.intensity_per_kg)} <span className="text-xs text-ink-soft">/kg</span></td>
                    <td className="td w-40"><StageBar stages={p.summary.stages} /></td>
                    <td className="td"><DqrBadge dqr={p.summary.dqr} /></td>
                    <td className="td tabular-nums">{fmt.pct(p.summary.primary_data_share, 0)}</td>
                    <td className="td"><Badge tone={statusTone(p.status === "In review" ? "pending" : p.status)}>{p.status}</Badge>
                      {p.summary.warnings > 0 && <span className="ml-1.5 text-xs text-amber-600">{p.summary.warnings} open</span>}</td>
                    <td className="td text-xs text-ink-soft">{fmt.dateTime(p.updated_at)}</td>
                  </tr>)}
              </tbody>
            </table>}
        </div>
      </div>
      {open && <NewProduct onClose={() => setOpen(false)} onDone={id => nav(`/pcf-studio/products/${id}`)} />}
    </div>;
}
export function NewProduct({
  onClose,
  onDone
}) {
  const qc = useQueryClient();
  const fac = useQuery({
    queryKey: ["facilities"],
    queryFn: () => api.get("/platform/facilities")
  });
  const [f, setF] = useState({
    name: "",
    sku: "",
    category: "",
    facility_id: "",
    reference_year: "2026",
    declared_unit: "piece",
    unit_weight_kg: "",
    boundary: "cradle-to-gate",
    production_volume: "",
    lifetime_years: "",
    description: ""
  });
  const set = k => e => setF({
    ...f,
    [k]: e.target.value
  });
  const m = useMutation({
    mutationFn: () => api.post("/products", {
      ...f,
      reference_year: +f.reference_year,
      unit_weight_kg: f.declared_unit === "kg" ? 1 : f.unit_weight_kg || null,
      production_volume: f.production_volume || null,
      lifetime_years: f.lifetime_years || null
    }),
    onSuccess: r => {
      qc.invalidateQueries({
        queryKey: ["products"]
      });
      onDone(r.id);
    }
  });
  return <Modal title="Create Product Footprint" onClose={onClose}>
      <FormSection title="Primary information" subtitle="What is the product, where is it made, and what is the declared unit?">
        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2"><Field label="Product name" required icon={<Package size={15} />}><input className="input" value={f.name} onChange={set("name")} placeholder="e.g. LED Panel Light 36W" /></Field></div>
          <Field label="SKU / product code"><input className="input" value={f.sku} onChange={set("sku")} /></Field>
          <Field label="Manufacturing facility" required icon={<Building2 size={15} />} hint="Location and GHG logs come from this facility">
            <select className="input" value={f.facility_id} onChange={set("facility_id")}>
              <option value="">Select facility</option>
              {fac.data?.map(d => <option key={d.id} value={d.id}>{d.name} – {d.type} ({d.country})</option>)}
            </select>
          </Field>
          <Field label="Product category"><input className="input" value={f.category} onChange={set("category")} placeholder="e.g. Lighting" /></Field>
          <Field label="Reference year" required icon={<CalendarDays size={15} />}><select className="input" value={f.reference_year} onChange={set("reference_year")}>{["2025", "2026", "2027"].map(y => <option key={y}>{y}</option>)}</select></Field>
        </div>
      </FormSection>
      <FormSection title="Scope" subtitle="ISO 14067 declared unit and system boundary. You can change these later.">
        <div className="space-y-4">
          <div>
            <span className="label">System boundary <span className="text-red-500">*</span></span>
            <div className="grid grid-cols-2 gap-3">
              {[["cradle-to-gate", "Cradle-to-gate", "Raw materials, inbound transport and manufacturing. What B2B customers and PACT exchanges ask for."], ["cradle-to-grave", "Cradle-to-grave", "Adds distribution, use phase and end of life. For consumer products and EPD-style claims."]].map(([v, l, d]) => <label key={v} className={`cursor-pointer rounded-xl border p-3.5 ${f.boundary === v ? "border-brand bg-mint/40" : "border-line bg-white"}`}>
                  <span className="flex items-center gap-2 text-sm font-medium"><input type="radio" className="accent-green-700" checked={f.boundary === v} onChange={() => setF({
                  ...f,
                  boundary: v
                })} /> {l}</span>
                  <span className="mt-1 block pl-5 text-xs text-ink-soft">{d}</span>
                </label>)}
            </div>
          </div>
          <div className="grid grid-cols-4 gap-4">
            <Field label="Declared unit" required>
              <select className="input" value={f.declared_unit} onChange={set("declared_unit")}><option value="piece">1 piece (unit)</option><option value="kg">1 kg of product</option></select>
            </Field>
            {f.declared_unit === "piece" && <Field label="Product weight (kg)" icon={<Weight size={15} />} hint="Net weight of one unit, excl. packaging"><input className="input" type="number" min="0" step="any" value={f.unit_weight_kg} onChange={set("unit_weight_kg")} /></Field>}
            <Field label="Production volume / year" hint="Units made in the reference year – used to allocate site energy"><input className="input" type="number" min="0" value={f.production_volume} onChange={set("production_volume")} /></Field>
            {f.boundary === "cradle-to-grave" && <Field label="Lifetime (years)"><input className="input" type="number" min="0" step="any" value={f.lifetime_years} onChange={set("lifetime_years")} /></Field>}
          </div>
          <Field label="Description"><textarea className="input" rows={2} value={f.description} onChange={set("description")} /></Field>
        </div>
      </FormSection>
      <ErrorNote error={m.error} />
      <div className="flex justify-end gap-3">
        <button className="btn-outline" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={!f.name || !f.facility_id || m.isPending} onClick={() => m.mutate()}>{m.isPending ? "Creating…" : "Create PCF"}</button>
      </div>
    </Modal>;
}