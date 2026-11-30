import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Library, Pencil, Plus, Search, Trash2, Upload } from "lucide-react";
import { api } from "../api";
import { ErrorNote, Field, FormSection, Loading, Modal, PageHeader, useToast } from "../../ui";
import { QualityBadge } from "../shared";
const CATS = [["", "All"], ["material", "Materials"], ["electricity", "Electricity"], ["fuel", "Fuels"], ["transport", "Transport"], ["waste", "Waste & EoL"], ["water", "Water"], ["refrigerant", "Refrigerants"], ["custom", "Custom"]];
export default function Factors() {
  const qc = useQueryClient();
  const {
    toast,
    node
  } = useToast();
  const [cat, setCat] = useState("");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState(null);
  const [imp, setImp] = useState(false);
  const all = useQuery({
    queryKey: ["factors"],
    queryFn: () => api.get("/factors")
  });
  const rows = useMemo(() => (all.data ?? []).filter(f => (!cat || (cat === "custom" ? !f.builtin : f.category === cat)) && (!q || `${f.name} ${f.region} ${f.source}`.toLowerCase().includes(q.toLowerCase()))), [all.data, cat, q]);
  const del = useMutation({
    mutationFn: id => api.del(`/factors/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["factors"]
      });
      toast("Factor deleted");
    },
    onError: e => toast(e.message)
  });
  const counts = (all.data ?? []).reduce((a, f) => ({
    ...a,
    [f.quality ?? ""]: (a[f.quality ?? ""] ?? 0) + 1
  }), {});
  return <div>
      {node}
      <PageHeader icon={<Library size={22} />} title="Emission Factors" subtitle="Free public factors (IPCC AR6 GWP100) + your own. Every PCF line links to one of these." actions={<>
          <div className="relative"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
            <input className="input w-64 rounded-full pl-9" placeholder="Search factors…" value={q} onChange={e => setQ(e.target.value)} /></div>
          <button className="btn-outline rounded-full" onClick={() => setImp(true)}><Upload size={15} /> Import CSV</button>
          <button className="btn-primary" onClick={() => setEdit({
        category: "material",
        unit: "kg",
        year: 2026,
        region: "India",
        quality: "custom"
      })}><Plus size={16} /> Add factor</button>
        </>} />
      <div className="space-y-4 p-6">
        <div className="card flex flex-wrap items-start gap-6 p-4 text-[13px]">
          <div className="flex items-center gap-2"><QualityBadge q="calculated" /> {counts.calculated ?? 0} computed from IPCC defaults, AR6 GWPs or stoichiometry</div>
          <div className="flex items-center gap-2"><QualityBadge q="official" /> {counts.official ?? 0} official national values (CEA India, UK DESNZ)</div>
          <div className="flex items-center gap-2"><QualityBadge q="indicative" /> {counts.indicative ?? 0} rounded public averages – replace with supplier or licensed data before disclosure</div>
        </div>
        <div className="inline-flex flex-wrap rounded-full border border-line bg-white p-1">
          {CATS.map(([v, l]) => <button key={v} onClick={() => setCat(v)} className={`rounded-full px-4 py-1.5 text-sm ${cat === v ? "bg-brand text-white" : "text-ink hover:bg-gray-50"}`}>{l}</button>)}
        </div>
        <div className="card overflow-x-auto">
          {all.isLoading ? <Loading /> : <table className="w-full">
              <thead><tr>{["Factor", "Category", "Region", "Year", "kgCO₂e / unit", "Source", "Quality", ""].map(h => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>{rows.map(f => <tr key={f.id} className="hover:bg-gray-50/70">
                  <td className="td max-w-[340px] whitespace-normal"><div className="font-medium">{f.name}</div><div className="text-[11px] text-ink-soft">{f.id}</div></td>
                  <td className="td text-[13px]">{f.category}</td><td className="td text-[13px]">{f.region}</td><td className="td text-[13px]">{f.year}</td>
                  <td className="td tabular-nums"><b>{f.co2e.toLocaleString("en-GB", {
                    maximumFractionDigits: 5
                  })}</b> <span className="text-ink-soft">/{f.unit}</span>
                    {!!f.td_loss && <div className="text-[11px] text-ink-soft">T&D loss {(f.td_loss * 100).toFixed(1)}%</div>}
                    {!!f.biogenic_c && <div className="text-[11px] text-lime-700">bio-C {f.biogenic_c} kg/kg</div>}</td>
                  <td className="td max-w-[380px] whitespace-normal text-[12px] text-ink-soft">{f.source}</td>
                  <td className="td"><QualityBadge q={f.quality} /></td>
                  <td className="td">{!f.builtin && <span className="flex gap-1">
                    <button className="btn-ghost px-2" onClick={() => setEdit(f)}><Pencil size={14} /></button>
                    <button className="btn-ghost px-2 text-red-600" onClick={() => confirm(`Delete ${f.name}?`) && del.mutate(f.id)}><Trash2 size={14} /></button></span>}</td>
                </tr>)}</tbody>
            </table>}
        </div>
      </div>
      {edit && <FactorModal f={edit} onClose={() => setEdit(null)} />}
      {imp && <ImportModal onClose={() => setImp(false)} />}
    </div>;
}
function FactorModal({
  f: init,
  onClose
}) {
  const qc = useQueryClient();
  const [f, setF] = useState({
    ...init,
    td_loss_pct: init.td_loss ? init.td_loss * 100 : ""
  });
  const set = k => e => setF({
    ...f,
    [k]: e.target.value
  });
  const m = useMutation({
    mutationFn: () => init.id ? api.put(`/factors/${init.id}`, f) : api.post("/factors", f),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["factors"]
      });
      onClose();
    }
  });
  return <Modal title={init.id ? "Edit custom factor" : "Add emission factor"} onClose={onClose} wide={false}>
      <FormSection title="Factor" subtitle="kg CO₂e per unit, GWP100 AR6, excluding biogenic CO₂.">
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2"><Field label="Name" required><input className="input" value={f.name ?? ""} onChange={set("name")} placeholder="e.g. Hot-rolled coil – supplier X 2025" /></Field></div>
          <Field label="Category"><select className="input" value={f.category} onChange={set("category")}>{CATS.slice(1, -1).map(([v, l]) => <option key={v} value={v}>{l}</option>)}<option value="custom">Other</option></select></Field>
          <Field label="Unit"><select className="input" value={f.unit} onChange={set("unit")}>{["kg", "t", "kWh", "MWh", "GJ", "L", "m3", "tkm", "piece"].map(u => <option key={u}>{u}</option>)}</select></Field>
          <Field label="kgCO₂e per unit" required><input className="input" type="number" min="0" step="any" value={f.co2e ?? ""} onChange={set("co2e")} /></Field>
          <Field label="Quality"><select className="input" value={f.quality} onChange={set("quality")}><option value="custom">Custom</option><option value="primary">Primary (supplier/site)</option><option value="official">Official</option><option value="indicative">Indicative</option></select></Field>
          <Field label="Region"><input className="input" value={f.region ?? ""} onChange={set("region")} /></Field>
          <Field label="Year"><input className="input" type="number" value={f.year ?? ""} onChange={set("year")} /></Field>
          <div className="col-span-2"><Field label="Source / reference"><input className="input" value={f.source ?? ""} onChange={set("source")} /></Field></div>
          {f.category === "material" && <>
            <Field label="Material class"><select className="input" value={f.material_class ?? ""} onChange={set("material_class")}><option value="">Other</option>{["metal", "plastic", "paper", "glass", "wood", "mineral"].map(c => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Biogenic carbon (kgC/kg)"><input className="input" type="number" min="0" step="any" value={f.biogenic_c ?? ""} onChange={set("biogenic_c")} /></Field>
          </>}
          {f.category === "electricity" && <Field label="T&D loss %"><input className="input" type="number" min="0" step="any" value={f.td_loss_pct ?? ""} onChange={set("td_loss_pct")} /></Field>}
        </div>
      </FormSection>
      <ErrorNote error={m.error} />
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={m.isPending} onClick={() => m.mutate()}>Save</button></div>
    </Modal>;
}
function ImportModal({
  onClose
}) {
  const qc = useQueryClient();
  const [file, setFile] = useState(null);
  const m = useMutation({
    mutationFn: () => api.upload("/factors/import", file),
    onSuccess: () => qc.invalidateQueries({
      queryKey: ["factors"]
    })
  });
  return <Modal title="Import factors (CSV)" onClose={onClose} wide={false}>
      <FormSection title="CSV columns" subtitle="name, category, unit, co2e, region, year, source – optional: biogenic_c, material_class, quality">
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line p-6 text-sm text-ink-soft hover:bg-gray-50">
          <Upload size={20} className="text-brand" /> {file ? file.name : "Choose a .csv file"}
          <input type="file" accept=".csv" className="hidden" onChange={e => setFile(e.target.files?.[0] ?? null)} />
        </label>
        {m.data && <div className="mt-3 text-sm">Imported {m.data.created} factors.{m.data.errors.length > 0 && <ul className="mt-1 list-disc pl-5 text-red-600">{m.data.errors.map(e => <li key={e}>{e}</li>)}</ul>}</div>}
      </FormSection>
      <ErrorNote error={m.error} />
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={onClose}>Close</button><button className="btn-primary" disabled={!file || m.isPending} onClick={() => m.mutate()}>Import</button></div>
    </Modal>;
}