import { useMemo, useState } from "react";
import { GripHorizontal, Search } from "lucide-react";
import { Badge } from "../../ui";
import { outputSummary } from "./routeText";
import { stageNamesOf, stagesOf } from "./flowStages";

export function ProcessList({ processes, products, flow, onPlace }) {
  const [text, setText] = useState("");
  const shown = useMemo(() => processes.filter((p) => p.name.toLowerCase().includes(text.trim().toLowerCase())), [processes, text]);
  return (
    <section className="flex max-h-[680px] flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="process-list">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold text-slate-800">Processes</h3>
        <label className="flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1.5 text-sm">
          <input className="w-36 bg-transparent outline-none placeholder:text-slate-400" placeholder="Search by name" value={text} onChange={(e) => setText(e.target.value)} data-testid="process-list-search" /><Search size={14} className="text-slate-400" />
        </label>
      </div>
      <div className="space-y-3 overflow-y-auto pr-1">
        {!shown.length && <p className="py-6 text-center text-sm text-slate-400">{processes.length ? "No process matches" : "No processes yet. Create them in the Processes tab."}</p>}
        {shown.map((p) => {
          const names = stageNamesOf(flow, p.id);
          return (
            <div key={p.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/process", JSON.stringify({ pid: p.id }))} data-testid={`flow-palette-${p.id}`}
              className="flex cursor-grab items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-800">{p.name}</p>
                <p className="mt-1 truncate text-xs text-slate-500">{outputSummary(p, products)}</p>
                {!!names.length && <div className="mt-2 flex flex-wrap gap-1">{names.map((n, i) => <Badge key={i} tone="green" tiny>{n}</Badge>)}</div>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <select className="input w-28 text-xs" value="" onChange={(e) => onPlace(p.id, e.target.value === "new" ? null : e.target.value)} data-testid={`flow-add-${p.id}`} aria-label="Add to stage">
                  <option value="" disabled>Add to…</option>
                  <option value="new">New stage</option>
                  {stagesOf(flow).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
                <GripHorizontal size={18} className="text-slate-400" />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
