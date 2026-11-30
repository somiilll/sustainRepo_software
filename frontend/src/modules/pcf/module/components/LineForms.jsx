import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Flame, Globe2, Loader2, MapPin, Plus, Search, Trash2, Truck, Upload, Weight } from "lucide-react";
import { api, fmt } from "../api";
import { ErrorNote, Field, FormSection, Modal } from "../../ui";
import { FactorPicker } from "./FactorPicker";
import { FactorSuggest, SupplierPdfReader } from "./AiAssist";
const UNITS_ENERGY = ["kWh", "MWh", "GJ", "MJ"];
const UNITS_ALL = ["kWh", "MWh", "GJ", "MJ", "L", "kL", "m3", "kg", "t", "g"];
export const SECTION_TITLE = {
  components: "Component",
  manufacturing: "Manufacturing resource",
  distribution: "Distribution leg",
  use: "Use-phase input",
  eol: "End-of-life treatment"
};
export function useSaveLine(product, section, line, onDone) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: body => line ? api.put(`/products/${product.id}/lines/${section}/${line.id}`, body) : api.post(`/products/${product.id}/lines/${section}`, body),
    onSuccess: p => {
      qc.setQueryData(["product", product.id], p);
      qc.invalidateQueries({
        queryKey: ["products"]
      });
      onDone?.();
    }
  });
}
function Footer({
  onClose,
  onSave,
  pending,
  disabled,
  line,
  onDelete
}) {
  return <div className="flex items-center justify-between">
      <div>{line && onDelete && <button className="btn-ghost text-red-600" onClick={onDelete}><Trash2 size={15} /> Delete</button>}</div>
      <div className="flex gap-3">
        <button className="btn-outline" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={disabled || pending} onClick={onSave}>{pending ? "Saving…" : line ? "Save changes" : "Add"}</button>
      </div>
    </div>;
}
export function useDeleteLine(product, section, onDone) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: id => api.del(`/products/${product.id}/lines/${section}/${id}`),
    onSuccess: p => {
      qc.setQueryData(["product", product.id], p);
      qc.invalidateQueries({
        queryKey: ["products"]
      });
      onDone?.();
    }
  });
}
const num = v => v === "" || v === null || v === undefined ? null : Number(v);

// ------------------------------------------------------------------ components

const SOURCES = [{
  v: "library",
  label: "Library factor",
  hint: "Public average factor"
}, {
  v: "supplier",
  label: "Supplier PCF",
  hint: "Primary data from the supplier"
}, {
  v: "cbam_dv",
  label: "CBAM default value",
  hint: "From the CBAM add-on, by CN code"
}, {
  v: "cbam_installation",
  label: "CBAM installation",
  hint: "Actual SEE from a CBAM installation"
}, {
  v: "custom",
  label: "Custom value",
  hint: "Your own kgCO₂e/kg"
}];
export function ComponentModal({
  product,
  line,
  onClose
}) {
  const save = useSaveLine(product, "components", line, onClose);
  const del = useDeleteLine(product, "components", onClose);
  const sup = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => api.get("/platform/suppliers")
  });
  const [f, setF] = useState({
    name: "",
    type: "component",
    quantity: 1,
    unit_mass: "",
    mass_unit: "kg",
    origin: "",
    supplier_id: "",
    waste_pct: 0,
    ef_source: "library",
    ef_id: null,
    factor_value: "",
    factor_ref: "",
    factor_year: product.reference_year,
    factor_meta: {},
    transport_mode: "auto",
    transport_legs: [{
      mode: "road",
      distance_km: 300
    }],
    material_class: "",
    ...line
  });
  const set = (k, v) => setF(s => ({
    ...s,
    [k]: v
  }));
  const [efName, setEfName] = useState("");
  const src = f.ef_source;
  const body = () => ({
    ...f,
    quantity: num(f.quantity) ?? 1,
    unit_mass: num(f.unit_mass),
    waste_pct: num(f.waste_pct) ?? 0,
    factor_value: src === "library" ? null : num(f.factor_value),
    ef_id: src === "library" ? f.ef_id : null,
    factor_year: num(f.factor_year),
    material_class: f.material_class || null,
    supplier_id: f.supplier_id || null,
    transport_legs: f.transport_mode === "manual" ? f.transport_legs.map(l => ({
      ...l,
      distance_km: num(l.distance_km) ?? 0
    })) : []
  });
  return <Modal title={line ? `Edit ${line.name}` : "Add component"} onClose={onClose}>
      <FormSection title="Primary information" subtitle="What goes into one declared unit of the product?">
        <div className="grid grid-cols-4 gap-4">
          <div className="col-span-2"><Field label="Component name" required><input className="input" value={f.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Aluminium frame" /></Field></div>
          <Field label="Type">
            <select className="input" value={f.type} onChange={e => set("type", e.target.value)}>
              <option value="component">Component</option><option value="material">Raw material</option><option value="packaging">Packaging</option>
            </select>
          </Field>
          <Field label="Quantity per unit"><input className="input" type="number" min="0" step="any" value={f.quantity} onChange={e => set("quantity", e.target.value)} /></Field>
          <Field label="Weight of one item" required icon={<Weight size={15} />}>
            <div className="flex gap-2"><input className="input" type="number" min="0" step="any" value={f.unit_mass} onChange={e => set("unit_mass", e.target.value)} />
              <select className="input w-20" value={f.mass_unit} onChange={e => set("mass_unit", e.target.value)}><option>kg</option><option>g</option><option>t</option></select></div>
          </Field>
          <Field label="Production scrap %" hint="Extra material bought per unit (cut, offcuts)"><input className="input" type="number" min="0" max="99" step="any" value={f.waste_pct} onChange={e => set("waste_pct", e.target.value)} /></Field>
          <Field label="Origin (city, country)" icon={<MapPin size={15} />}><input className="input" value={f.origin} onChange={e => set("origin", e.target.value)} placeholder="e.g. Shenzhen, China" /></Field>
          <Field label="Supplier">
            <select className="input" value={f.supplier_id ?? ""} onChange={e => set("supplier_id", e.target.value)}>
              <option value="">–</option>{sup.data?.map(s => <option key={s.id} value={s.id}>{s.name} ({s.country})</option>)}
            </select>
          </Field>
        </div>
      </FormSection>
      <FormSection title="Emission factor" subtitle="Cradle-to-gate kgCO₂e per kg of this component. Primary data improves the data quality rating.">
        <div className="mb-4 grid grid-cols-5 gap-2">
          {SOURCES.map(s => <button type="button" key={s.v} onClick={() => set("ef_source", s.v)} className={`rounded-xl border px-3 py-2.5 text-left ${src === s.v ? "border-brand bg-mint/40" : "border-line bg-white hover:bg-gray-50"}`}>
              <span className="flex items-center gap-2 text-[13px] font-medium"><span className={`h-3 w-3 rounded-full border-2 ${src === s.v ? "border-brand bg-brand" : "border-gray-300"}`} />{s.label}</span>
              <span className="mt-0.5 block pl-5 text-[11px] text-ink-soft">{s.hint}</span>
            </button>)}
        </div>
        {src === "library" && <FactorSuggest name={f.name} type={f.type} origin={f.origin} onPick={(x, cls) => {
        setF(s => ({
          ...s,
          ef_id: x.id,
          material_class: cls || s.material_class
        }));
        setEfName(x.name);
      }} onCbam={cn => setF(s => ({
        ...s,
        ef_source: "cbam_dv",
        factor_value: "",
        factor_meta: {
          cn,
          country: (s.origin || "").split(",").pop()?.trim()
        }
      }))} />}
        {src === "supplier" && <SupplierPdfReader year={product.reference_year} onUse={(v, ref, yr) => setF(s => ({
        ...s,
        factor_value: v,
        factor_ref: ref,
        factor_year: yr ?? s.factor_year
      }))} />}
        {src === "library" && <FactorPicker massOnly category="material" value={f.ef_id} onChange={x => {
        set("ef_id", x.id);
        setEfName(x.name);
      }} />}
        {src === "library" && efName && <p className="mt-2 text-xs text-ink-soft">Selected: {efName}</p>}
        {(src === "supplier" || src === "custom") && <div className="grid grid-cols-4 gap-4">
            <Field label="kgCO₂e per kg" required><input className="input" type="number" min="0" step="any" value={f.factor_value} onChange={e => set("factor_value", e.target.value)} /></Field>
            <div className="col-span-2"><Field label="Reference" hint={src === "supplier" ? "e.g. supplier PCF report / PACT id" : "Where the value comes from"}><input className="input" value={f.factor_ref} onChange={e => set("factor_ref", e.target.value)} /></Field></div>
            <Field label="Data year"><input className="input" type="number" value={f.factor_year ?? ""} onChange={e => set("factor_year", e.target.value)} /></Field>
            <Field label="Material class" hint="Drives the end-of-life scenario">
              <select className="input" value={f.material_class ?? ""} onChange={e => set("material_class", e.target.value)}>
                <option value="">Other</option>{["metal", "plastic", "paper", "glass", "wood", "mineral"].map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
          </div>}
        {src === "cbam_dv" && <CbamDvLookup f={f} setF={setF} />}
        {src === "cbam_installation" && <CbamInstallationPick f={f} setF={setF} />}
      </FormSection>
      <FormSection title="Inbound transport" subtitle="From the component's origin to the manufacturing site.">
        <div className="mb-3 inline-flex gap-1.5">
          {[["auto", "Auto (estimate from locations)"], ["manual", "Enter legs"], ["none", "Not applicable"]].map(([v, l]) => <button type="button" key={v} onClick={() => set("transport_mode", v)} className={`rounded-md border px-3 py-1.5 text-xs font-medium ${f.transport_mode === v ? "border-brand bg-brand text-white" : "border-line bg-white"}`}>{l}</button>)}
        </div>
        {f.transport_mode === "auto" && <p className="text-xs text-ink-soft">Distance and mode are estimated from the origin and {product.manufacturing_location || "the manufacturing site"} (road within a region, otherwise sea with road legs to and from port).</p>}
        {f.transport_mode === "manual" && <div className="space-y-2">
            {f.transport_legs.map((l, i) => <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <select className="input" value={l.mode} onChange={e => set("transport_legs", f.transport_legs.map((x, j) => j === i ? {
            ...x,
            mode: e.target.value
          } : x))}>
                  {["road", "rail", "sea", "inland", "air"].map(m => <option key={m}>{m}</option>)}
                </select>
                <input className="input" type="number" min="0" placeholder="km" value={l.distance_km} onChange={e => set("transport_legs", f.transport_legs.map((x, j) => j === i ? {
            ...x,
            distance_km: e.target.value
          } : x))} />
                <button type="button" className="btn-ghost" onClick={() => set("transport_legs", f.transport_legs.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              </div>)}
            <button type="button" className="btn-outline" onClick={() => set("transport_legs", [...f.transport_legs, {
          mode: "road",
          distance_km: 100
        }])}><Plus size={14} /> Add leg</button>
          </div>}
      </FormSection>
      <ErrorNote error={save.error || del.error} />
      <Footer onClose={onClose} onSave={() => save.mutate(body())} pending={save.isPending} line={line} onDelete={() => del.mutate(line.id)} disabled={!f.name || !num(f.unit_mass) || (src === "library" ? !f.ef_id : num(f.factor_value) === null)} />
    </Modal>;
}
function CbamDvLookup({
  f,
  setF
}) {
  const [cn, setCn] = useState(f.factor_meta?.cn ?? "");
  const [country, setCountry] = useState(f.factor_meta?.country ?? (f.origin?.split(",").pop()?.trim() || ""));
  const m = useMutation({
    mutationFn: () => api.get(`/integrations/cbam/dv?cn=${encodeURIComponent(cn)}&country=${encodeURIComponent(country)}`),
    onSuccess: r => setF(s => ({
      ...s,
      factor_value: r.value,
      factor_ref: `CBAM default value – CN ${r.cn} (${r.country_table})`,
      factor_year: 2026,
      material_class: ["Iron and steel", "Aluminium"].includes(r.sector) ? "metal" : r.sector === "Cement" ? "mineral" : "other",
      factor_meta: {
        cn: r.cn,
        country: r.country_table,
        sector: r.sector,
        indirect_missing: r.indirect_missing,
        direct: r.direct,
        indirect: r.indirect,
        route: r.route,
        description: r.description,
        ref: "Impl. Reg. (EU) 2025/2621 corr. 2026/1740"
      }
    }))
  });
  return <div className="space-y-3">
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
        <Field label="CN code" required><input className="input" value={cn} onChange={e => setCn(e.target.value)} placeholder="e.g. 7604 29 90" /></Field>
        <Field label="Country of origin" icon={<Globe2 size={15} />}><input className="input" value={country} onChange={e => setCountry(e.target.value)} placeholder="e.g. India" /></Field>
        <button type="button" className="btn-outline h-[38px]" disabled={!cn || m.isPending} onClick={() => m.mutate()}>{m.isPending ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />} Look up</button>
      </div>
      <ErrorNote error={m.error} />
      {f.factor_value !== "" && f.factor_meta?.cn && <div className="rounded-lg border border-line bg-gray-50 p-3 text-[13px]">
          <div className="font-medium">{f.factor_meta.description}</div>
          <div className="mt-1 text-ink-soft">{f.factor_meta.sector} · {f.factor_meta.country} · route {f.factor_meta.route || "–"} · direct {f.factor_meta.direct ?? "–"} · indirect {f.factor_meta.indirect ?? "n/a"}</div>
          <div className="mt-1"><b>{f.factor_value}</b> kgCO₂e/kg (= tCO₂e/t)</div>
          {f.factor_meta.indirect_missing && <div className="mt-2 rounded bg-amber-50 px-2 py-1.5 text-xs text-amber-800">CBAM default values for this sector cover direct emissions only. Upstream electricity is not included – the PCF will understate this component unless you add it.</div>}
        </div>}
    </div>;
}
function CbamInstallationPick({
  f,
  setF
}) {
  const q = useQuery({
    queryKey: ["cbam-installations"],
    queryFn: () => api.get("/integrations/cbam/installations"),
    retry: false
  });
  if (q.isLoading) return <div className="text-sm text-ink-soft">Loading CBAM installations…</div>;
  if (q.error) return <ErrorNote error={q.error} />;
  if (!q.data?.length) return <p className="text-sm text-ink-soft">No CBAM installation has a computed SEE yet.</p>;
  return <div className="overflow-hidden rounded-lg border border-line">
      {q.data.map(r => {
      const key = `${r.installation_id}:${r.cn_code}`;
      const on = f.factor_meta?.key === key;
      return <button type="button" key={key} onClick={() => setF(s => ({
        ...s,
        factor_value: r.see,
        factor_ref: `CBAM installation SEE – ${r.installation} (${r.process})`,
        factor_year: r.reporting_year,
        material_class: "metal",
        factor_meta: {
          key,
          installation_id: r.installation_id,
          cn: r.cn_code,
          country: r.country,
          verification: r.verification_status,
          ref: `CY${r.reporting_year}`
        }
      }))} className={`flex w-full items-center justify-between border-t border-line px-3 py-2.5 text-left text-[13px] first:border-0 ${on ? "bg-mint/50" : "hover:bg-gray-50"}`}>
            <span><b>{r.installation}</b> · {r.process} · CN {r.cn_code}<span className="block text-xs text-ink-soft">{r.country} · CY{r.reporting_year} · {r.verification_status}</span></span>
            <span className="tabular-nums"><b>{fmt.n(r.see, 3)}</b> tCO₂e/t</span>
          </button>;
    })}
    </div>;
}

// ------------------------------------------------------------------ manufacturing & use phase
const KINDS = [["electricity", "Electricity"], ["fuel", "Fuel"], ["process", "Process emissions"], ["refrigerant", "Refrigerant / gas"], ["water", "Water"], ["waste", "Waste"], ["other", "Other"]];
const KIND_CAT = {
  fuel: ["fuel"],
  refrigerant: ["refrigerant"],
  water: ["water"],
  waste: ["waste"],
  process: ["custom"],
  other: ["material", "custom"]
};
export function ResourceModal({
  product,
  section,
  line,
  onClose
}) {
  const save = useSaveLine(product, section, line, onClose);
  const del = useDeleteLine(product, section, onClose);
  const countries = useQuery({
    queryKey: ["meta"],
    queryFn: () => api.get("/reference/meta")
  });
  const defCountry = (section === "use" ? product.use_location : product.manufacturing_location)?.split(",").pop()?.trim() || "India";
  const [f, setF] = useState({
    kind: "electricity",
    name: "",
    amount: "",
    unit: "kWh",
    basis: section === "use" ? "total" : "per_unit",
    allocation_pct: 100,
    country: defCountry,
    td_loss_pct: "",
    contract_ef: "",
    contract_label: "",
    ef_id: null,
    ef_source: "library",
    factor_value: "",
    factor_ref: "",
    lifetime_years: product.lifetime_years ?? "",
    ...line
  });
  const set = (k, v) => setF(s => ({
    ...s,
    [k]: v
  }));
  const isElec = f.kind === "electricity";
  const custom = f.ef_source === "custom";
  const body = () => ({
    ...f,
    amount: num(f.amount),
    allocation_pct: num(f.allocation_pct),
    td_loss_pct: isElec ? num(f.td_loss_pct) : null,
    contract_ef: isElec ? num(f.contract_ef) : null,
    factor_value: custom ? num(f.factor_value) : null,
    ef_id: isElec || custom ? null : f.ef_id,
    lifetime_years: num(f.lifetime_years)
  });
  const per = section === "manufacturing" && f.basis === "per_period";
  return <Modal title={line ? `Edit ${line.name}` : section === "use" ? "Add use-phase input" : "Add manufacturing resource"} onClose={onClose}>
      <FormSection title="Primary information" subtitle={section === "use" ? "Energy and consumables over the product's life, per declared unit." : "Energy, fuels, process emissions, water and waste at the manufacturing site."}>
        <div className="mb-4 flex flex-wrap gap-4">
          {KINDS.filter(([k]) => section === "manufacturing" || ["electricity", "fuel", "water", "other"].includes(k)).map(([k, l]) => <label key={k} className="flex items-center gap-2 text-sm"><input type="radio" className="accent-green-700" checked={f.kind === k} onChange={() => setF(s => ({
            ...s,
            kind: k,
            unit: k === "electricity" ? "kWh" : k === "fuel" ? "L" : k === "water" ? "m3" : "kg",
            ef_id: null
          }))} /> {l}</label>)}
        </div>
        <div className="grid grid-cols-4 gap-4">
          <div className="col-span-2"><Field label="Name" required><input className="input" value={f.name} onChange={e => set("name", e.target.value)} placeholder={isElec ? "e.g. Grid electricity – assembly line" : "e.g. Diesel for forklifts"} /></Field></div>
          <Field label="Amount" required>
            <div className="flex gap-2"><input className="input" type="number" min="0" step="any" value={f.amount} onChange={e => set("amount", e.target.value)} />
              <select className="input w-24" value={f.unit} onChange={e => set("unit", e.target.value)}>{(isElec ? UNITS_ENERGY : UNITS_ALL).map(u => <option key={u}>{u}</option>)}</select></div>
          </Field>
          {section === "manufacturing" ? <Field label="Amount is…">
              <select className="input" value={f.basis} onChange={e => set("basis", e.target.value)}><option value="per_unit">per declared unit</option><option value="per_period">site total for the year</option></select>
            </Field> : <Field label="Amount is…">
              <select className="input" value={f.basis} onChange={e => set("basis", e.target.value)}><option value="total">total over lifetime</option><option value="per_year">per year of use</option></select>
            </Field>}
          {per && <Field label="Allocated to this product %" hint={`Divided by ${fmt.n(product.production_volume ?? 0, 0)} units/yr`}><input className="input" type="number" min="0" max="100" value={f.allocation_pct} onChange={e => set("allocation_pct", e.target.value)} /></Field>}
          {section === "use" && f.basis === "per_year" && <Field label="Lifetime (years)"><input className="input" type="number" min="0" step="any" value={f.lifetime_years} onChange={e => set("lifetime_years", e.target.value)} /></Field>}
        </div>
      </FormSection>
      <FormSection title="Emission factor" subtitle={isElec ? "Location-based national grid average plus T&D losses. Enter a contract factor for renewable PPAs or green tariffs (market-based)." : "Pick a library factor or enter your own."}>
        {isElec ? <div className="grid grid-cols-4 gap-4">
            <Field label="Grid country" icon={<Globe2 size={15} />}>
              <select className="input" value={f.country} onChange={e => set("country", e.target.value)}>{countries.data?.countries.map(c => <option key={c}>{c}</option>)}</select>
            </Field>
            <Field label="T&D loss %" hint="Blank = country default"><input className="input" type="number" min="0" max="99" step="any" value={f.td_loss_pct ?? ""} onChange={e => set("td_loss_pct", e.target.value)} /></Field>
            <Field label="Contract EF (kgCO₂e/kWh)" hint="Optional, e.g. 0 for certified renewables"><input className="input" type="number" min="0" step="any" value={f.contract_ef ?? ""} onChange={e => set("contract_ef", e.target.value)} /></Field>
            <Field label="Contract / instrument"><input className="input" value={f.contract_label ?? ""} onChange={e => set("contract_label", e.target.value)} placeholder="e.g. I-REC, PPA" /></Field>
          </div> : <>
            <label className="mb-3 flex items-center gap-2 text-sm text-orange-600"><Flame size={15} /><input type="checkbox" className="accent-orange-500" checked={custom} onChange={e => set("ef_source", e.target.checked ? "custom" : "library")} /> Use a custom factor</label>
            {custom ? <div className="grid grid-cols-3 gap-4">
                <Field label={`kgCO₂e per ${f.unit}`} required><input className="input" type="number" min="0" step="any" value={f.factor_value ?? ""} onChange={e => set("factor_value", e.target.value)} /></Field>
                <div className="col-span-2"><Field label="Reference"><input className="input" value={f.factor_ref ?? ""} onChange={e => set("factor_ref", e.target.value)} /></Field></div>
              </div> : <FactorPicker category={KIND_CAT[f.kind] ?? undefined} value={f.ef_id} onChange={x => set("ef_id", x.id)} />}
          </>}
      </FormSection>
      <ErrorNote error={save.error || del.error} />
      <Footer onClose={onClose} onSave={() => save.mutate(body())} pending={save.isPending} line={line} onDelete={() => del.mutate(line.id)} disabled={!f.name || num(f.amount) === null || !isElec && (custom ? num(f.factor_value) === null : !f.ef_id)} />
    </Modal>;
}

// ------------------------------------------------------------------ distribution
export function DistributionModal({
  product,
  line,
  onClose
}) {
  const save = useSaveLine(product, "distribution", line, onClose);
  const del = useDeleteLine(product, "distribution", onClose);
  const [f, setF] = useState({
    name: "",
    mode: "road",
    distance_km: "",
    mass_kg: "",
    ef_id: "",
    ...line
  });
  const set = (k, v) => setF(s => ({
    ...s,
    [k]: v
  }));
  return <Modal title={line ? `Edit ${line.name}` : "Add distribution leg"} onClose={onClose} wide={false}>
      <FormSection title="Transport to customer" subtitle="Gross shipped mass defaults to product + packaging.">
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2"><Field label="Name" required icon={<Truck size={15} />}><input className="input" value={f.name} onChange={e => set("name", e.target.value)} placeholder="e.g. Plant → regional DC" /></Field></div>
          <Field label="Mode"><select className="input" value={f.mode} onChange={e => setF(s => ({
            ...s,
            mode: e.target.value,
            ef_id: ""
          }))}>{["road", "rail", "sea", "inland", "air"].map(m => <option key={m}>{m}</option>)}</select></Field>
          <Field label="Distance (km)" required><input className="input" type="number" min="0" value={f.distance_km} onChange={e => set("distance_km", e.target.value)} /></Field>
          <Field label="Shipped mass (kg)" hint="Blank = product incl. packaging"><input className="input" type="number" min="0" step="any" value={f.mass_kg ?? ""} onChange={e => set("mass_kg", e.target.value)} /></Field>
        </div>
        <div className="mt-4"><span className="label">Vehicle / factor (optional)</span><FactorPicker category="transport" value={f.ef_id} onChange={x => set("ef_id", x.id)} /></div>
      </FormSection>
      <ErrorNote error={save.error || del.error} />
      <Footer onClose={onClose} onSave={() => save.mutate({
      ...f,
      distance_km: num(f.distance_km),
      mass_kg: num(f.mass_kg),
      ef_id: f.ef_id || null
    })} pending={save.isPending} line={line} onDelete={() => del.mutate(line.id)} disabled={!f.name || num(f.distance_km) === null} />
    </Modal>;
}

// ------------------------------------------------------------------ end of life
export function EolModal({
  product,
  line,
  onClose
}) {
  const save = useSaveLine(product, "eol", line, onClose);
  const del = useDeleteLine(product, "eol", onClose);
  const [f, setF] = useState({
    name: "",
    material_class: "plastic",
    treatment: "landfill",
    mass_kg: "",
    ef_id: "",
    biogenic_c: "",
    ...line
  });
  const set = (k, v) => setF(s => ({
    ...s,
    [k]: v
  }));
  return <Modal title={line ? `Edit ${line.name}` : "Add end-of-life treatment"} onClose={onClose} wide={false}>
      <FormSection title="Treatment" subtitle="Cut-off approach: recycling carries only collection and sorting, with no credit.">
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2"><Field label="Name" required><input className="input" value={f.name} onChange={e => set("name", e.target.value)} /></Field></div>
          <Field label="Material class"><select className="input" value={f.material_class} onChange={e => set("material_class", e.target.value)}>{["metal", "plastic", "paper", "glass", "wood", "mineral", "other"].map(c => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Treatment"><select className="input" value={f.treatment} onChange={e => set("treatment", e.target.value)}>{["recycling", "landfill", "incineration"].map(c => <option key={c}>{c}</option>)}</select></Field>
          <Field label="Mass (kg)" required><input className="input" type="number" min="0" step="any" value={f.mass_kg} onChange={e => set("mass_kg", e.target.value)} /></Field>
          <Field label="Biogenic carbon (kgC/kg)" hint="Paper ≈ 0.40, wood ≈ 0.50"><input className="input" type="number" min="0" step="any" value={f.biogenic_c ?? ""} onChange={e => set("biogenic_c", e.target.value)} /></Field>
        </div>
        <div className="mt-4"><span className="label">Factor (optional – blank picks one from class and treatment)</span><FactorPicker category="waste" value={f.ef_id} onChange={x => set("ef_id", x.id)} /></div>
      </FormSection>
      <ErrorNote error={save.error || del.error} />
      <Footer onClose={onClose} onSave={() => save.mutate({
      ...f,
      mass_kg: num(f.mass_kg),
      biogenic_c: num(f.biogenic_c),
      ef_id: f.ef_id || null
    })} pending={save.isPending} line={line} onDelete={() => del.mutate(line.id)} disabled={!f.name || num(f.mass_kg) === null} />
    </Modal>;
}

// ------------------------------------------------------------------ imports
export function BomUploadModal({
  product,
  onClose
}) {
  const qc = useQueryClient();
  const [file, setFile] = useState(null);
  const m = useMutation({
    mutationFn: () => api.upload(`/products/${product.id}/bom`, file),
    onSuccess: r => {
      qc.setQueryData(["product", product.id], r.product);
      qc.invalidateQueries({
        queryKey: ["products"]
      });
      if (!r.errors.length) onClose();
    }
  });
  return <Modal title="Upload bill of materials" onClose={onClose} wide={false}>
      <FormSection title="CSV file" subtitle="Columns: name, type, quantity, unit_mass_kg, origin, factor_id, waste_pct, supplier_pcf_kgco2e_per_kg">
        <button className="btn-outline mb-3" onClick={() => api.download("/bom-template.csv", "pcf_bom_template.csv")}>Download template</button>
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-line p-6 text-sm text-ink-soft hover:bg-gray-50">
          <Upload size={20} className="text-brand" /> {file ? file.name : "Choose a .csv file"}
          <input type="file" accept=".csv" className="hidden" onChange={e => setFile(e.target.files?.[0] ?? null)} />
        </label>
        {m.data && <div className="mt-3 text-sm">Added {m.data.added} components.{m.data.errors.length > 0 && <ul className="mt-1 list-disc pl-5 text-red-600">{m.data.errors.map(e => <li key={e}>{e}</li>)}</ul>}</div>}
      </FormSection>
      <ErrorNote error={m.error} />
      <div className="flex justify-end gap-3"><button className="btn-outline" onClick={onClose}>Close</button>
        <button className="btn-primary" disabled={!file || m.isPending} onClick={() => m.mutate()}>Upload</button></div>
    </Modal>;
}