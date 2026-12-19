import { useState } from "react";
import { Plus, Trash2, Undo2, Workflow } from "lucide-react";
import { uid } from "../ids";
import { Empty, Modal } from "../../ui";
import { CARD } from "./InstallationUi";
import { ProcessIoRow } from "./ProcessIoRow";
import { IN_TYPES, OUT_TYPES, newRow } from "./processIo";
import { routesOf } from "./routes";

function IoSection({ title, types, isInput, items, products, onChange, onAddProduct, index }) {
  const key = isInput ? "inputs" : "outputs";
  return (
    <section className={CARD} data-testid={`${key}-section-${index}`}>
      <div className="p-6 pb-5">
        <h4 className="mb-3 text-base font-semibold text-slate-900">{title}</h4>
        <div className="flex flex-wrap gap-2.5">
          {Object.entries(types).map(([type, label]) => (
            <button key={type} className="rounded-full border border-dashed border-slate-300 px-4 py-2 text-sm text-slate-700 transition-colors hover:border-emerald-600 hover:bg-emerald-50/60" onClick={() => onChange({ [key]: [...items, newRow(type, uid)] })} data-testid={`add-${key}-${index}-${type}`}>
              <Plus size={13} className="mr-1.5 inline" />{label}</button>
          ))}
        </div>
      </div>
      {!!items.length && (
        <div className="divide-y divide-slate-100 border-t border-slate-100 px-6">
          {items.map((io, i) => (
            <ProcessIoRow key={io.id} io={io} label={types[io.type]} isInput={isInput} products={products} tid={`${key}-${index}-${i}`} onAddProduct={onAddProduct}
              onChange={(row) => onChange({ [key]: items.map((x) => (x.id === io.id ? row : x)) })} onDelete={() => onChange({ [key]: items.filter((x) => x.id !== io.id) })} />
          ))}
        </div>
      )}
    </section>
  );
}

function ProcessPicker({ doc, sel, setSel, add }) {
  const inRoute = (p) => routesOf(doc).some((r) => r.nodes.some((n) => n.process_id === p.id));
  return (
    <section className={`${CARD} p-6`} data-testid="process-rail">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className="text-xl font-semibold text-slate-900">Processes</h3>
          <p className="mt-1 text-sm text-slate-500">{doc.processes.length ? `${doc.processes.length} process${doc.processes.length === 1 ? "" : "es"} in this facility. Pick one to edit its inputs and outputs.` : "A process turns inputs into outputs."}</p>
        </div>
        <button className="btn-primary shrink-0 rounded-xl px-5 py-2.5" onClick={add} data-testid="add-process-btn"><Plus size={16} />Add process</button>
      </div>
      {!!doc.processes.length && (
        <div className="mt-5 flex flex-wrap gap-2.5">
          {doc.processes.map((p, i) => (
            <button key={p.id} type="button" onClick={() => setSel(i)} data-testid={`process-rail-${i}`}
              className={`inline-flex max-w-full items-center gap-2.5 rounded-xl border px-4 py-2.5 text-sm transition-colors ${i === sel ? "border-emerald-600 bg-emerald-50 text-emerald-900 shadow-sm ring-1 ring-emerald-600/20" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
              <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs font-semibold ${i === sel ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"}`}>{i + 1}</span>
              <span className="truncate font-medium">{p.name || "Untitled process"}</span>
              {inRoute(p) && <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${"bg-emerald-600"}`} title="In a production route" />}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

function DeleteProcess({ proc, route, onCancel, onConfirm }) {
  const rows = (proc.inputs ?? []).length + (proc.outputs ?? []).length;
  return (
    <Modal title="Delete this process?" wide={false} onClose={onCancel}>
      <p className="text-sm text-slate-600" data-testid="process-delete-message">
        {proc.name || "This process"} and its {rows} input and output row(s), with the quantities entered for them, will be removed.
        {route ? ` It is part of ${route.name}.` : ""} You can undo this right after, until you leave this page.
      </p>
      <div className="flex justify-end gap-3">
        <button className="btn-outline rounded-xl" onClick={onCancel} data-testid="process-delete-cancel">Cancel</button>
        <button className="rounded-xl bg-red-600 px-5 py-2 text-sm font-medium text-white hover:bg-red-700" onClick={onConfirm} data-testid="process-delete-confirm">Delete process</button>
      </div>
    </Modal>
  );
}

const NEW_NAME = "New process";

function Editor({ proc, index, doc, onChange, onDelete, onAddProduct }) {
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="flex flex-col gap-6">
      <section className={`${CARD} flex items-center gap-4 p-6`}>
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-100 text-xl font-semibold text-slate-700">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <input className="w-full bg-transparent text-xl font-semibold text-slate-900 outline-none placeholder:text-slate-400" placeholder="Name this process" autoFocus={!proc.name || proc.name === NEW_NAME} onFocus={(e) => proc.name === NEW_NAME && e.target.select()} value={proc.name} onChange={(e) => onChange({ name: e.target.value })} data-testid={`process-name-${index}`} />
        </div>
        <button className="rounded-lg p-2.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600" aria-label="Delete process" title="Delete process" onClick={() => setConfirm(true)} data-testid={`process-delete-${index}`}><Trash2 size={18} /></button>
      </section>
      {confirm && <DeleteProcess proc={proc} route={routesOf(doc).find((r) => r.nodes.some((n) => n.process_id === proc.id))} onCancel={() => setConfirm(false)} onConfirm={() => { setConfirm(false); onDelete(); }} />}
      <section className={`${CARD} p-6`}>
        <div className="mb-3 flex items-center gap-3"><span className="font-semibold text-slate-900">Physical units</span><span className="rounded-full bg-slate-100 px-3 py-0.5 text-xs text-slate-500">Optional</span></div>
        <input className="input" value={proc.units ?? ""} placeholder="e.g. hot rolling, cold rolling, rail mill" onChange={(e) => onChange({ units: e.target.value })} data-testid={`process-units-${index}`} />
      </section>
      <IoSection title="Process inputs" types={IN_TYPES} isInput items={proc.inputs ?? []} products={doc.products} onChange={onChange} onAddProduct={onAddProduct} index={index} />
      <IoSection title="Process outputs" types={OUT_TYPES} items={proc.outputs ?? []} products={doc.products} onChange={onChange} onAddProduct={onAddProduct} index={index} />
    </div>
  );
}

export function ProcessesTab({ doc, upd, setTab }) {
  const [picked, setPicked] = useState(0);
  const [undo, setUndo] = useState(null);
  const sel = Math.min(picked, doc.processes.length - 1);
  const proc = doc.processes[sel];
  const setProc = (id, patch) => upd({ processes: doc.processes.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const add = () => {
    upd({ processes: [...doc.processes, { id: uid(), name: NEW_NAME, inputs: [], outputs: [] }] });
    setPicked(doc.processes.length);
  };
  return (
    <div className="flex flex-col gap-6">
      {undo && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="process-undo-bar">
          <span className="min-w-0 flex-1 truncate">Deleted {undo.name || "the process"}.</span>
          <button className="inline-flex items-center gap-1.5 font-semibold underline" onClick={() => { upd({ processes: undo.processes }); setUndo(null); }} data-testid="process-undo"><Undo2 size={14} />Undo</button>
          <button className="text-amber-700 hover:text-amber-900" onClick={() => setUndo(null)} aria-label="Dismiss" data-testid="process-undo-dismiss">✕</button>
        </div>
      )}
      <ProcessPicker doc={doc} sel={sel} setSel={setPicked} add={add} />
      {!proc
        ? <Empty icon={<Workflow size={22} />} title="No processes yet" body={doc.products.length ? "Choose Add process to create the first one." : "Add products first, then the processes."} />
        : <Editor key={proc.id} proc={proc} index={sel} doc={doc} onChange={(patch) => setProc(proc.id, patch)} onAddProduct={() => setTab("Products")}
            onDelete={() => { setUndo({ processes: doc.processes, name: proc.name }); upd({ processes: doc.processes.filter((x) => x.id !== proc.id) }); }} />}
    </div>
  );
}
