import { useState } from "react";
import { ArrowDown, Layers, Plus, Trash2, X } from "lucide-react";
import { outputSummary } from "./routeText";
import { place, removeStage, renameStage, stagesOf, unplace } from "./flowStages";

const MIME = "text/process";

function DropZone({ id, onDropProcess, className, children, testid }) {
  const [over, setOver] = useState(false);
  return (
    <div data-testid={testid} className={`${className} ${over ? "ring-2 ring-indigo-400" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const raw = e.dataTransfer.getData(MIME); if (raw) onDropProcess(JSON.parse(raw), id); }}>
      {children}
    </div>
  );
}

function Chip({ proc, index, from, products, onRemove }) {
  return (
    <div draggable onDragStart={(e) => e.dataTransfer.setData(MIME, JSON.stringify({ pid: proc.id, from }))} data-testid={`stage-chip-${proc.id}-${index}`}
      className="flex min-w-[220px] flex-1 cursor-grab items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm">
      <div className="min-w-0"><p className="truncate text-sm font-medium text-slate-800">{proc.name}</p><p className="truncate text-xs text-slate-500">{outputSummary(proc, products)}</p></div>
      <button className="text-slate-400 hover:text-red-500" aria-label="Remove from stage" onClick={onRemove} data-testid={`stage-chip-remove-${proc.id}-${index}`}><X size={14} /></button>
    </div>
  );
}

function Stage({ stage, index, byId, products, onRename, onDelete, onRemove, onDropProcess }) {
  return (
    <DropZone id={stage.id} onDropProcess={onDropProcess} testid={`stage-${index}`} className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 transition">
      <div className="mb-3 flex items-center justify-between gap-3">
        <input className="input w-60" value={stage.name} onChange={(e) => onRename(e.target.value)} data-testid={`stage-name-${index}`} />
        <button className="btn-ghost text-red-600" aria-label="Delete stage" onClick={onDelete} data-testid={`stage-delete-${index}`}><Trash2 size={15} /></button>
      </div>
      <div className="flex flex-wrap gap-3">
        {stage.process_ids.map((id, i) => byId[id] && <Chip key={`${id}-${i}`} proc={byId[id]} index={i} from={{ stageId: stage.id, index: i }} products={products} onRemove={() => onRemove(i)} />)}
      </div>
    </DropZone>
  );
}

export function StageBoard({ flow, processes, products, setFlow, newId, onPreview }) {
  const byId = Object.fromEntries(processes.map((p) => [p.id, p]));
  const stages = stagesOf(flow);
  const drop = (payload, stageId) => setFlow(place(flow, payload.pid, stageId, newId, payload.from));
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="stage-board">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div><h3 className="text-lg font-semibold text-slate-800">Production stages</h3><p className="text-xs text-slate-500">Processes in the same stage run side by side. Arrows are drawn from the products they share. Add a process again to repeat it.</p></div>
        <button className="btn-outline rounded-full" onClick={onPreview} data-testid="show-diagram-btn">Show diagram</button>
      </div>
      <div className="space-y-2">
        {stages.map((s, i) => (
          <div key={s.id}>
            {i > 0 && <div className="flex justify-center py-1.5 text-slate-900"><ArrowDown size={24} strokeWidth={2.5} /></div>}
            <Stage stage={s} index={i} byId={byId} products={products} onDropProcess={drop}
              onRename={(name) => setFlow(renameStage(flow, s.id, name))} onDelete={() => setFlow(removeStage(flow, s.id))} onRemove={(index) => setFlow(unplace(flow, s.id, index))} />
          </div>
        ))}
        <DropZone id={null} onDropProcess={drop} testid="stage-new-zone"
          className="mt-3 flex flex-col items-center gap-1 rounded-2xl border-2 border-dashed border-slate-200 py-8 text-sm text-slate-400 transition">
          {stages.length ? <Plus size={18} /> : <Layers size={20} />}
          {stages.length ? "Drop a process here to start a new stage" : "Drag a process here to start the first stage"}
        </DropZone>
      </div>
    </section>
  );
}
