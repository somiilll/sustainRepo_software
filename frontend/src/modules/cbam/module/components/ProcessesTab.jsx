import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { uid } from "../ids";
import { Empty, FormSection } from "../../ui";
import { ProcessIoRow } from "./ProcessIoRow";
import { IN_TYPES, OUT_TYPES, newRow } from "./processIo";

function IoSection({ title, types, isInput, items, products, onChange, onAddProduct, index }) {
  const key = isInput ? "inputs" : "outputs";
  return (
    <div className="space-y-3" data-testid={`${key}-section-${index}`}>
      <h4 className="text-sm font-semibold text-ink-soft">{title}</h4>
      <div className="flex flex-wrap gap-2">
        {Object.entries(types).map(([type, label]) => (
          <button key={type} className="rounded-full bg-gray-100 px-3 py-1.5 text-sm hover:bg-gray-200" onClick={() => onChange({ [key]: [...items, newRow(type, uid)] })} data-testid={`add-${key}-${index}-${type}`}>
            <Plus size={13} className="mr-1 inline" />{label}</button>
        ))}
      </div>
      <div>
        {items.map((io, i) => (
          <ProcessIoRow key={io.id} io={io} label={types[io.type]} isInput={isInput} products={products} tid={`${key}-${index}-${i}`} onAddProduct={onAddProduct}
            onChange={(row) => onChange({ [key]: items.map((x) => (x.id === io.id ? row : x)) })} onDelete={() => onChange({ [key]: items.filter((x) => x.id !== io.id) })} />
        ))}
      </div>
    </div>
  );
}

function ProcessCard({ proc, index, products, onChange, onDelete, onAddProduct }) {
  return (
    <FormSection title={proc.name} subtitle="Choose what goes in and what comes out."
      right={<div className="flex gap-2">
        <input className="input w-56" value={proc.name} onChange={(e) => onChange({ name: e.target.value })} data-testid={`process-name-${index}`} />
        <button className="btn-ghost text-red-600" aria-label="Delete process" onClick={onDelete} data-testid={`process-delete-${index}`}><Trash2 size={15} /></button>
      </div>}>
      <div className="grid gap-6">
        <label className="block max-w-xl"><span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-stone-500">Physical units (optional)</span>
          <input className="input" value={proc.units ?? ""} placeholder="e.g. hot rolling, cold rolling, rail mill" onChange={(e) => onChange({ units: e.target.value })} data-testid={`process-units-${index}`} /></label>
        <IoSection title="Process Inputs" types={IN_TYPES} isInput items={proc.inputs ?? []} products={products} onChange={onChange} onAddProduct={onAddProduct} index={index} />
        <IoSection title="Process Outputs" types={OUT_TYPES} items={proc.outputs ?? []} products={products} onChange={onChange} onAddProduct={onAddProduct} index={index} />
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
      <FormSection title="Processes" subtitle="Name the process, then choose its inputs and outputs. Quantities are entered in a CBAM Run, once for each reporting period.">
        <div className="flex gap-3">
          <input className="input max-w-sm" placeholder="Process name, e.g. Electric arc furnace" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} data-testid="new-process-name" />
          <button className="btn-primary" disabled={!name.trim()} onClick={add} data-testid="add-process-btn"><Plus size={15} />Add process</button>
        </div>
      </FormSection>
      {!doc.processes.length
        ? <Empty icon={<Plus size={22} />} title="No processes yet" body={doc.products.length ? "Add a process above." : "Add products first, then the processes."} />
        : doc.processes.map((p, i) => (
          <ProcessCard key={p.id} proc={p} index={i} products={doc.products} onChange={(patch) => setProc(p.id, patch)} onAddProduct={() => setTab("Products")}
            onDelete={() => upd({ processes: doc.processes.filter((x) => x.id !== p.id) })} />
        ))}
    </div>
  );
}
