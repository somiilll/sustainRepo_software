import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { api } from "../api";
import { uid } from "../ids";
import { Empty, FormSection } from "../../ui";
import { ElectricityFields, FuelFields, HeatFields, ProductFields } from "./ProcessIoFields";
import { IN_TYPES, OUT_TYPES, PRODUCT_KIND, newRow } from "./processIo";

function FuelOptions({ id }) {
  const q = useQuery({ queryKey: ["fuels-stationary"], queryFn: () => api.get("/ef/fuels?stationary=true&limit=500"), staleTime: Infinity });
  return <datalist id={id}>{(q.data || []).map((n) => <option key={n} value={n} />)}</datalist>;
}

function IoRow({ io, isInput, products, streams, onChange, onDelete, tid }) {
  const set = (patch) => onChange({ ...io, ...patch });
  const kind = PRODUCT_KIND[io.type];
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-white p-2" data-testid={tid}>
      <select className="input w-44" value={io.type} onChange={(e) => onChange({ id: io.id, type: e.target.value })} data-testid={`${tid}-type`}>
        {Object.entries(isInput ? IN_TYPES : OUT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      {io.type === "fuel" && <FuelFields io={io} isInput={isInput} set={set} stream={streams.find((s) => s.id === io.id)} tid={tid} />}
      {io.type === "electricity" && <ElectricityFields io={io} isInput={isInput} set={set} tid={tid} />}
      {io.type === "heat" && <HeatFields io={io} set={set} tid={tid} />}
      {kind && <ProductFields io={io} isInput={isInput} set={set} products={products} kind={kind} tid={tid} />}
      <button className="ml-auto text-red-600" aria-label="Delete row" onClick={onDelete} data-testid={`${tid}-delete`}><Trash2 size={15} /></button>
    </div>
  );
}

function IoList({ isInput, items, products, streams, onChange, index }) {
  const key = isInput ? "inputs" : "outputs";
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-semibold">{isInput ? "Inputs" : "Outputs"}</h4>
        <button className="btn-outline rounded-full" onClick={() => onChange({ [key]: [...items, newRow(isInput, uid)] })} data-testid={`add-${key}-${index}`}><Plus size={14} />Add {isInput ? "input" : "output"}</button>
      </div>
      {!items.length && <p className="text-xs text-ink-soft">{isInput ? "No inputs yet." : "No outputs yet. Add the final or intermediate product this process makes."}</p>}
      {items.map((io, i) => (
        <IoRow key={io.id} io={io} isInput={isInput} products={products} streams={streams} tid={`${key}-${index}-${i}`}
          onChange={(row) => onChange({ [key]: items.map((x) => (x.id === io.id ? row : x)) })} onDelete={() => onChange({ [key]: items.filter((x) => x.id !== io.id) })} />
      ))}
    </div>
  );
}

function ProcessCard({ proc, index, doc, onChange, onDelete }) {
  return (
    <FormSection title={proc.name} subtitle="Inputs go in, outputs come out."
      right={<div className="flex gap-2">
        <input className="input w-56" value={proc.name} onChange={(e) => onChange({ name: e.target.value })} data-testid={`process-name-${index}`} />
        <button className="btn-ghost text-red-600" aria-label="Delete process" onClick={onDelete} data-testid={`process-delete-${index}`}><Trash2 size={15} /></button>
      </div>}>
      <div className="grid gap-5">
        <IoList isInput items={proc.inputs ?? []} products={doc.products} streams={doc.source_streams ?? []} onChange={onChange} index={index} />
        <IoList items={proc.outputs ?? []} products={doc.products} streams={[]} onChange={onChange} index={index} />
      </div>
    </FormSection>
  );
}

export function ProcessesTab({ doc, upd, setTab }) {
  const [name, setName] = useState("");
  const setProc = (id, patch) => upd({ processes: doc.processes.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const add = () => {
    if (!name.trim()) return;
    upd({ processes: [...doc.processes, { id: uid(), name: name.trim(), inputs: [], outputs: [] }] });
    setName("");
  };
  return (
    <div className="space-y-5">
      <FuelOptions id="fuel-options" />
      <FormSection title="Processes" subtitle="Name the process, then add its inputs and outputs. The output product sets the CN code and the activity level.">
        <div className="flex gap-3">
          <input className="input max-w-sm" placeholder="Process name, e.g. Electric arc furnace" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} data-testid="new-process-name" />
          <button className="btn-primary" disabled={!name.trim()} onClick={add} data-testid="add-process-btn"><Plus size={15} />Add process</button>
        </div>
      </FormSection>
      {!doc.processes.length
        ? <Empty icon={<Plus size={22} />} title="No processes yet" body={doc.products.length ? "Add a process above." : "Add products first, then the processes."} />
        : doc.processes.map((p, i) => <ProcessCard key={p.id} proc={p} index={i} doc={doc} onChange={(patch) => setProc(p.id, patch)} onDelete={() => upd({ processes: doc.processes.filter((x) => x.id !== p.id) })} />)}
      {!!doc.processes.length && <div><button className="btn-outline rounded-full" onClick={() => setTab("Process flow")}>Go to process flow</button></div>}
    </div>
  );
}
