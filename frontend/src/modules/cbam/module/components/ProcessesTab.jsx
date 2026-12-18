import { useState } from "react";
import { ArrowDown, Plus, Trash2, Workflow } from "lucide-react";
import { uid } from "../ids";
import { Empty } from "../../ui";
import { CARD, CheckList, SidePanel } from "./InstallationUi";
import { ProcessIoRow } from "./ProcessIoRow";
import { IN_TYPES, OUT_TYPES, PRODUCT_KIND, newRow, rowLabel } from "./processIo";
import { routesOf } from "./routes";

function IoSection({ title, types, isInput, items, products, onChange, onAddProduct, index }) {
  const key = isInput ? "inputs" : "outputs";
  return (
    <section className={`${CARD} overflow-hidden`} data-testid={`${key}-section-${index}`}>
      <div className="p-6 pb-5">
        <h4 className="mb-4 text-xl font-semibold text-slate-900">{title}</h4>
        <div className="flex flex-wrap gap-2.5">
          {Object.entries(types).map(([type, label]) => (
            <button key={type} className="rounded-full border border-dashed border-slate-300 px-4 py-2 text-sm text-slate-700 transition-colors hover:border-emerald-600 hover:bg-emerald-50/60" onClick={() => onChange({ [key]: [...items, newRow(type, uid)] })} data-testid={`add-${key}-${index}-${type}`}>
              <Plus size={13} className="mr-1.5 inline" />{label}</button>
          ))}
        </div>
      </div>
      {!!items.length && (
        <div className="divide-y divide-slate-100 border-t border-slate-100 bg-slate-50/50 px-6">
          {items.map((io, i) => (
            <ProcessIoRow key={io.id} io={io} label={types[io.type]} isInput={isInput} products={products} tid={`${key}-${index}-${i}`} onAddProduct={onAddProduct}
              onChange={(row) => onChange({ [key]: items.map((x) => (x.id === io.id ? row : x)) })} onDelete={() => onChange({ [key]: items.filter((x) => x.id !== io.id) })} />
          ))}
        </div>
      )}
    </section>
  );
}

function Rail({ doc, sel, setSel, name, setName, add }) {
  const inRoute = (p) => routesOf(doc).some((r) => r.nodes.some((n) => n.process_id === p.id));
  return (
    <aside className={`${CARD} p-6`} data-testid="process-rail">
      <h4 className="mb-4 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Processes</h4>
      <div className="mb-5 flex gap-2.5">
        <input className="input" placeholder="New process, e.g. Electric arc furnace" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} data-testid="new-process-name" />
        <button className="flex h-[42px] w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-900 text-white shadow-md transition-colors hover:bg-emerald-800 disabled:opacity-40" disabled={!name.trim()} onClick={add} aria-label="Add process" data-testid="add-process-btn"><Plus size={18} /></button>
      </div>
      <div className="space-y-3">
        {doc.processes.map((p, i) => {
          const on = i === sel;
          return (
            <button key={p.id} type="button" onClick={() => setSel(i)} data-testid={`process-rail-${i}`}
              className={`flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-colors ${on ? "border-emerald-600 bg-emerald-50/60" : "border-slate-200 hover:bg-slate-50"}`}>
              <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-semibold ${on ? "bg-emerald-950 text-white" : "bg-emerald-50 text-emerald-900"}`}>{i + 1}</span>
              <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-slate-900">{p.name}</span>
                <span className="block text-sm text-slate-500">{(p.inputs ?? []).length} in · {(p.outputs ?? []).length} out{inRoute(p) ? " · In route" : ""}</span></span>
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${inRoute(p) ? "bg-emerald-600" : "bg-slate-300"}`} />
            </button>
          );
        })}
      </div>
      <p className="mt-6 text-sm leading-relaxed text-slate-500">Name the process, then choose its inputs and outputs. Quantities are entered in a CBAM Run, once for each reporting period.</p>
    </aside>
  );
}

function FlowPanel({ proc, products }) {
  const names = (items, types) => items.map((io) => rowLabel(io, types, products));
  const Box = ({ label, i }) => <li key={`${label}-${i}`} className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-2.5 text-sm text-slate-800">{label}</li>;
  const ins = names(proc.inputs ?? [], IN_TYPES), outs = names(proc.outputs ?? [], OUT_TYPES);
  return (
    <SidePanel title="Flow" tid="process-flow">
      <ul className="space-y-2">{ins.map((l, i) => <Box key={i} label={l} i={i} />)}</ul>
      <ArrowDown size={16} className="mx-auto my-3 text-slate-400" />
      <div className="rounded-xl bg-emerald-950 px-4 py-3.5 text-center font-semibold text-white">{proc.name}</div>
      <ArrowDown size={16} className="mx-auto my-3 text-slate-400" />
      <ul className="space-y-2">{outs.map((l, i) => <Box key={i} label={l} i={i} />)}</ul>
    </SidePanel>
  );
}

function processChecks(doc, proc) {
  const rows = [...(proc.inputs ?? []), ...(proc.outputs ?? [])];
  const unchosen = rows.filter((io) => PRODUCT_KIND[io.type] && !io.product_id).length;
  const route = routesOf(doc).find((r) => r.nodes.some((n) => n.process_id === proc.id));
  return [
    { ok: !!(proc.inputs ?? []).length, label: `${(proc.inputs ?? []).length} input(s) defined` },
    { ok: !!(proc.outputs ?? []).length, label: `${(proc.outputs ?? []).length} output(s) defined` },
    { ok: !unchosen, label: unchosen ? `${unchosen} row(s) without a product` : "All products chosen" },
    { ok: !!route, label: route ? `In ${route.name}` : "Not in a production route yet" },
  ];
}

function Editor({ proc, index, doc, onChange, onDelete, onAddProduct }) {
  return (
    <div className="space-y-5">
      <section className={`${CARD} flex items-center gap-4 p-6`}>
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-emerald-50 text-xl font-semibold text-emerald-900">{index + 1}</span>
        <div className="min-w-0 flex-1">
          <input className="w-full bg-transparent text-2xl font-semibold text-slate-900 outline-none" value={proc.name} onChange={(e) => onChange({ name: e.target.value })} data-testid={`process-name-${index}`} />
          <p className="text-[15px] text-slate-500">Choose what goes in and what comes out.</p>
        </div>
        <button className="flex items-center gap-2 rounded-lg px-3 py-2 font-medium text-red-600 transition-colors hover:bg-red-50" aria-label="Delete process" onClick={onDelete} data-testid={`process-delete-${index}`}><Trash2 size={16} />Delete</button>
      </section>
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
  const [name, setName] = useState("");
  const [picked, setPicked] = useState(0);
  const sel = Math.min(picked, doc.processes.length - 1);
  const proc = doc.processes[sel];
  const setProc = (id, patch) => upd({ processes: doc.processes.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const add = () => {
    if (!name.trim()) return;
    upd({ processes: [...doc.processes, { id: uid(), name: name.trim(), inputs: [], outputs: [] }] });
    setPicked(doc.processes.length);
    setName("");
  };
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[23rem_minmax(0,1fr)_20rem]">
      <Rail doc={doc} sel={sel} setSel={setPicked} name={name} setName={setName} add={add} />
      {!proc
        ? <div className="xl:col-span-2"><Empty icon={<Workflow size={22} />} title="No processes yet" body={doc.products.length ? "Add a process on the left." : "Add products first, then the processes."} /></div>
        : (
          <>
            <Editor proc={proc} index={sel} doc={doc} onChange={(patch) => setProc(proc.id, patch)} onAddProduct={() => setTab("Products")}
              onDelete={() => upd({ processes: doc.processes.filter((x) => x.id !== proc.id) })} />
            <div className="space-y-5">
              <FlowPanel proc={proc} products={doc.products} />
              <SidePanel title="Checks" tid="process-checks"><CheckList checks={processChecks(doc, proc)} tid="process-checklist" /></SidePanel>
            </div>
          </>
        )}
    </div>
  );
}
