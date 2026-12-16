import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { uid } from "../ids";
import { Empty, FormSection } from "../../ui";
import { ProcessIoRow } from "./ProcessIoRow";
import { IN_TYPES, OUT_TYPES, newRow } from "./processIo";
import { newProcess, newStep } from "./steps";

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

function StepBlock({ step, index, products, onChange, onDelete, onAddProduct, canDelete }) {
  return (
    <div className="space-y-5 rounded-xl border border-slate-200 bg-slate-50/50 p-4" data-testid={`step-${index}`}>
      <div className="flex items-center justify-between gap-3">
        <input className="input w-64" value={step.name} onChange={(e) => onChange({ name: e.target.value })} data-testid={`step-name-${index}`} />
        {canDelete && <button className="btn-ghost text-red-600" aria-label="Delete step" onClick={onDelete} data-testid={`step-delete-${index}`}><Trash2 size={15} /></button>}
      </div>
      <IoSection title="Step Inputs" types={IN_TYPES} isInput items={step.inputs ?? []} products={products} onChange={onChange} onAddProduct={onAddProduct} index={index} />
      <IoSection title="Step Outputs" types={OUT_TYPES} items={step.outputs ?? []} products={products} onChange={onChange} onAddProduct={onAddProduct} index={index} />
    </div>
  );
}

function ProcessCard({ proc, index, products, onChange, onDelete, onAddProduct }) {
  const setStep = (id, patch) => onChange({ steps: proc.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  return (
    <FormSection title={`Production process · ${proc.name}`} subtitle="A production process makes one kind of good. Split it into steps if it has several stages."
      right={<div className="flex gap-2">
        <input className="input w-56" value={proc.name} onChange={(e) => onChange({ name: e.target.value })} data-testid={`process-name-${index}`} />
        <button className="btn-ghost text-red-600" aria-label="Delete process" onClick={onDelete} data-testid={`process-delete-${index}`}><Trash2 size={15} /></button>
      </div>}>
      <div className="space-y-4">
        {proc.steps.map((st, i) => (
          <StepBlock key={st.id} step={st} index={`${index}-${i}`} products={products} canDelete={proc.steps.length > 1} onAddProduct={onAddProduct}
            onChange={(patch) => setStep(st.id, patch)} onDelete={() => onChange({ steps: proc.steps.filter((x) => x.id !== st.id) })} />
        ))}
        <button className="btn-outline rounded-full" onClick={() => onChange({ steps: [...proc.steps, newStep(uid, proc.steps.length + 1)] })} data-testid={`add-step-${index}`}><Plus size={14} />Add step</button>
      </div>
    </FormSection>
  );
}

export function ProcessesTab({ doc, upd, setTab }) {
  const [name, setName] = useState("");
  const setProc = (id, patch) => upd({ processes: doc.processes.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const add = () => {
    if (!name.trim()) return;
    upd({ processes: [...doc.processes, newProcess(uid, name.trim())] });
    setName("");
  };
  return (
    <div className="space-y-5">
      <FormSection title="Production processes" subtitle="Name the production process. Each has one step to start with. Add more steps, then choose the inputs and outputs of each step. Enter quantities in the Activity data tab.">
        <div className="flex gap-3">
          <input className="input max-w-sm" placeholder="Process name, e.g. Production process 1" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} data-testid="new-process-name" />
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
