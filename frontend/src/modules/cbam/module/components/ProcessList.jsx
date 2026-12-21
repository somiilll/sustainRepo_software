import { useMemo, useState } from "react";
import { GripHorizontal, Plus, Search } from "lucide-react";
import { Badge } from "../../ui";
import { outputSummary } from "./routeText";

export function ProcessList({ processes, products, route, onAdd }) {
  const [text, setText] = useState("");
  const shown = useMemo(() => processes.filter((p) => p.name.toLowerCase().includes(text.trim().toLowerCase())), [processes, text]);
  return (
    <section className="flex max-h-[680px] flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="process-list">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-slate-800">Processes</h3>
        <label className="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-sm">
          <input className="w-24 bg-transparent outline-none placeholder:text-slate-400" placeholder="Search by name" value={text} onChange={(e) => setText(e.target.value)} data-testid="process-list-search" /><Search size={14} className="text-slate-400" />
        </label>
      </div>
      <div className="flex flex-col gap-5 overflow-y-auto pr-1">
        {!shown.length && <p className="py-6 text-center text-sm text-slate-400">{processes.length ? "No process matches" : "No processes yet. Create them in the Processes tab."}</p>}
        {shown.map((p) => {
          const count = route.nodes.filter((n) => n.process_id === p.id).length;
          return (
            <div key={p.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/process", JSON.stringify({ pid: p.id }))} data-testid={`flow-palette-${p.id}`}
              className="flex cursor-grab items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800">{p.name}</p>
                <p className="mt-1 truncate text-xs text-slate-500">{outputSummary(p, products)}</p>
                {!!count && <div className="mt-2"><Badge tone="green" tiny>{count > 1 ? `In route ×${count}` : "In route"}</Badge></div>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <button className="btn-outline rounded-full" onClick={() => onAdd(p.id)} data-testid={`flow-add-${p.id}`}><Plus size={14} />Add</button>
                <GripHorizontal size={18} className="text-slate-400" />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
