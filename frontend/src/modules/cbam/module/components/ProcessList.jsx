import { useMemo, useState } from "react";
import { GripHorizontal, Plus, Search } from "lucide-react";
import { Badge } from "../../ui";
import { outputSummary } from "./routeText";

export function ProcessList({ processes, products, placed, onCreate, onAdd }) {
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const shown = useMemo(() => processes.filter((p) => p.name.toLowerCase().includes(text.trim().toLowerCase())), [processes, text]);
  const create = () => { if (name.trim()) { onCreate(name.trim()); setName(""); } };
  return (
    <section className="flex max-h-[680px] flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="process-list">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-slate-800">Process list</h3>
        <label className="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-sm">
          <input className="w-40 bg-transparent outline-none placeholder:text-slate-400" placeholder="Search by process name" value={text} onChange={(e) => setText(e.target.value)} data-testid="process-list-search" /><Search size={14} className="text-slate-400" />
        </label>
      </div>
      <div className="mb-4 flex gap-2">
        <input className="input" placeholder="New process name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} data-testid="flow-new-process-name" />
        <button className="btn-primary" disabled={!name.trim()} onClick={create} data-testid="flow-create-process-btn"><Plus size={15} />Create</button>
      </div>
      <div className="space-y-3 overflow-y-auto pr-1">
        {!shown.length && <p className="py-6 text-center text-sm text-slate-400">{processes.length ? "No process matches" : "No processes yet. Create one above."}</p>}
        {shown.map((p) => {
          const inRoute = placed.includes(p.id);
          return (
            <div key={p.id} draggable={!inRoute} onDragStart={(e) => e.dataTransfer.setData("text/process", p.id)} data-testid={`flow-palette-${p.id}`}
              className={`flex items-center justify-between gap-3 rounded-2xl border px-5 py-4 transition ${inRoute ? "border-slate-100 bg-slate-50" : "cursor-grab border-slate-200 bg-white shadow-sm hover:-translate-y-0.5 hover:shadow-md"}`}>
              <div className="min-w-0"><p className="truncate text-xs font-medium text-indigo-600">{p.name}</p><p className="mt-1 truncate text-sm text-slate-700">{outputSummary(p, products)}</p></div>
              {inRoute ? <Badge tone="green" tiny>In route</Badge> : (
                <div className="flex shrink-0 items-center gap-2">
                  <button className="btn-outline rounded-full" onClick={() => onAdd(p.id)} data-testid={`flow-add-${p.id}`}><Plus size={14} />Add</button>
                  <GripHorizontal size={18} className="text-slate-400" />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
