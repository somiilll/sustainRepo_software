import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import { Badge, Empty, FormSection } from "../../ui";
import { uid } from "./ProductsTab";

const IN_TYPES = { fuel: "Fuel", electricity: "Electricity", heat: "Heat", raw_material: "Raw material", intermediate_product: "Intermediate product" };
const OUT_TYPES = { fuel: "Fuel", electricity: "Electricity", heat: "Heat", raw_material: "Raw material", intermediate_product: "Intermediate product", final_product: "Final product" };
const PRODUCT_KIND = { raw_material: "raw", intermediate_product: "intermediate", final_product: "final" };
const UNITS = ["t", "kg", "L", "kl", "m3", "Nm3"];
const ELEC = { grid: "Grid", private: "Private", chp: "CHP" };
const num = (v) => (v === "" ? "" : Number(v));

function Num({ value, onChange, placeholder, testid, w = "w-28" }) {
  return <input type="number" step="any" min={0} className={`input ${w}`} placeholder={placeholder} value={value ?? ""} onChange={(e) => onChange(num(e.target.value))} data-testid={testid} />;
}

function FuelList({ id }) {
  const q = useQuery({ queryKey: ["fuels-stationary"], queryFn: () => api.get("/ef/fuels?stationary=true&limit=500"), staleTime: Infinity });
  return <datalist id={id}>{(q.data || []).map((n) => <option key={n} value={n} />)}</datalist>;
}

function IoRow({ io, isInput, products, streams, onChange, onDelete, tid }) {
  const t = io.type, kind = PRODUCT_KIND[t];
  const opts = products.filter((p) => p.type === kind);
  const stream = streams.find((s) => s.id === io.id);
  const [adv, setAdv] = useState(false);
  useEffect(() => { if (io.ncv || io.ef) setAdv(true); }, []);
  const set = (patch) => onChange({ ...io, ...patch });
  const typeSel = (
    <select className="input w-44" value={t} onChange={(e) => onChange({ id: io.id, type: e.target.value })} data-testid={`${tid}-type`}>
      {Object.entries(isInput ? IN_TYPES : OUT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
  );
  const productSel = (
    <select className="input w-56" value={io.product_id ?? ""} onChange={(e) => set({ product_id: e.target.value })} data-testid={`${tid}-product`}>
      <option value="">Select product…</option>{opts.map((p) => <option key={p.id} value={p.id}>{p.name || "(no name)"}</option>)}</select>
  );
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-2" data-testid={tid}>
      {typeSel}
      {t === "fuel" && (
        <>
          <input className="input w-56" list="fuel-options" placeholder="Choose fuel" value={io.fuel ?? ""} onChange={(e) => set({ fuel: e.target.value })} data-testid={`${tid}-fuel`} />
          {isInput ? (
            <>
              <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="Quantity" testid={`${tid}-qty`} />
              <select className="input w-24" value={io.unit ?? "t"} onChange={(e) => set({ unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
              <button className="text-xs text-blue-600 underline" onClick={() => setAdv(!adv)}>{adv ? "Hide" : "Own"} NCV / EF</button>
              {stream && <Badge tone={stream.ef_tier === "none" ? "amber" : stream.ef_tier === "custom" ? "purple" : stream.ef_tier === "user" ? "gray" : "blue"} tiny>{stream.ef_source || "Factor"}</Badge>}
              {adv && <><Num value={io.ncv} onChange={(ncv) => set({ ncv })} placeholder="NCV TJ/unit" w="w-32" /><Num value={io.ef} onChange={(ef) => set({ ef })} placeholder="EF tCO₂/TJ" w="w-32" /></>}
            </>
          ) : <><Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="Energy (TJ)" testid={`${tid}-qty`} /><span className="text-xs text-ink-soft">TJ (waste gas / fuel leaving)</span></>}
        </>
      )}
      {t === "electricity" && (
        <>
          {isInput && <select className="input w-32" value={io.source ?? "grid"} onChange={(e) => set({ source: e.target.value })} data-testid={`${tid}-source`}>{Object.entries(ELEC).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
          <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="MWh" testid={`${tid}-qty`} /><span className="text-xs text-ink-soft">MWh</span>
          <Num value={io.ef} onChange={(ef) => set({ ef })} placeholder={isInput && (io.source ?? "grid") === "grid" ? "EF (blank = grid)" : "EF tCO₂e/MWh"} w="w-40" />
          {isInput && io.source === "chp" && <span className="text-xs text-amber-700">CHP: enter the EF from your monitoring plan.</span>}
        </>
      )}
      {t === "heat" && (
        <><Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="TJ" testid={`${tid}-qty`} /><span className="text-xs text-ink-soft">TJ</span>
          <Num value={io.ef} onChange={(ef) => set({ ef })} placeholder="EF tCO₂/TJ" w="w-32" /></>
      )}
      {kind && (
        <>
          {productSel}
          <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="Tonnes" testid={`${tid}-qty`} /><span className="text-xs text-ink-soft">t</span>
          {t === "raw_material" && isInput && <Num value={io.carbon_content} onChange={(carbon_content) => set({ carbon_content })} placeholder="Carbon tC/t" w="w-32" />}
          {!opts.length && <span className="text-xs text-amber-700">Add a {kind} product in the Products tab first.</span>}
        </>
      )}
      <button className="ml-auto text-red-600" aria-label="Delete row" onClick={onDelete} data-testid={`${tid}-delete`}><Trash2 size={15} /></button>
    </div>
  );
}

function IoList({ title, isInput, items, products, streams, onChange, pid }) {
  const key = isInput ? "inputs" : "outputs";
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between"><h4 className="text-sm font-semibold">{title}</h4>
        <button className="btn-outline rounded-full" onClick={() => onChange({ [key]: [...items, { id: uid(), type: isInput ? "fuel" : "final_product" }] })} data-testid={`add-${key}-${pid}`}><Plus size={14} />Add {isInput ? "input" : "output"}</button></div>
      {!items.length && <p className="text-xs text-ink-soft">{isInput ? "No inputs yet." : "No outputs yet. Add the final or intermediate product this process makes."}</p>}
      {items.map((io, i) => (
        <IoRow key={io.id} io={io} isInput={isInput} products={products} streams={streams} tid={`${key}-${pid}-${i}`}
          onChange={(n) => onChange({ [key]: items.map((x) => (x.id === io.id ? n : x)) })} onDelete={() => onChange({ [key]: items.filter((x) => x.id !== io.id) })} />
      ))}
    </div>
  );
}

export function ProcessesTab({ doc, upd, setTab }) {
  const [name, setName] = useState("");
  const setProc = (id, patch) => upd({ processes: doc.processes.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const add = () => { if (name.trim()) { upd({ processes: [...doc.processes, { id: uid(), name: name.trim(), inputs: [], outputs: [] }] }); setName(""); } };
  return (
    <div className="space-y-5">
      <FuelList id="fuel-options" />
      <FormSection title="Processes" subtitle="Name the process, then add its inputs and outputs. The output product sets the CN code and the activity level.">
        <div className="flex gap-3">
          <input className="input max-w-sm" placeholder="Process name, e.g. Electric arc furnace" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} data-testid="new-process-name" />
          <button className="btn-primary" disabled={!name.trim()} onClick={add} data-testid="add-process-btn"><Plus size={15} />Add process</button>
        </div>
      </FormSection>
      {!doc.processes.length ? <Empty icon={<Plus size={22} />} title="No processes yet" body={doc.products.length ? "Add a process above." : "Add products first, then the processes."} /> : doc.processes.map((p, i) => (
        <FormSection key={p.id} title={p.name} subtitle="Inputs go in, outputs come out."
          right={<div className="flex gap-2"><input className="input w-56" value={p.name} onChange={(e) => setProc(p.id, { name: e.target.value })} data-testid={`process-name-${i}`} />
            <button className="btn-ghost text-red-600" aria-label="Delete process" onClick={() => upd({ processes: doc.processes.filter((x) => x.id !== p.id) })} data-testid={`process-delete-${i}`}><Trash2 size={15} /></button></div>}>
          <div className="grid gap-5">
            <IoList title="Inputs" isInput items={p.inputs ?? []} products={doc.products} streams={doc.source_streams ?? []} onChange={(patch) => setProc(p.id, patch)} pid={i} />
            <IoList title="Outputs" items={p.outputs ?? []} products={doc.products} streams={[]} onChange={(patch) => setProc(p.id, patch)} pid={i} />
          </div>
        </FormSection>
      ))}
      {!!doc.processes.length && <div><button className="btn-outline rounded-full" onClick={() => setTab("Process flow")}>Go to process flow</button></div>}
    </div>
  );
}
