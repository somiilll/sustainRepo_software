import { useState } from "react";
import { GripVertical, Plus } from "lucide-react";
import { Badge } from "../../ui";

export function FlowPalette({ processes, placed, onCreate }) {
  const [name, setName] = useState("");
  const create = () => { if (name.trim()) { onCreate(name.trim()); setName(""); } };
  return (
    <>
      <div className="space-y-2 rounded-lg border border-line p-3">
        <p className="text-sm font-semibold">Create process</p>
        <input className="input" placeholder="Process name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} data-testid="flow-new-process-name" />
        <button className="btn-primary w-full justify-center" disabled={!name.trim()} onClick={create} data-testid="flow-create-process-btn"><Plus size={15} />Create</button>
      </div>
      <div className="rounded-lg border border-line p-3">
        <p className="mb-2 text-sm font-semibold">All processes</p>
        {!processes.length && <p className="text-xs text-ink-soft">No processes yet.</p>}
        <div className="space-y-2">
          {processes.map((p) => (
            <div key={p.id} draggable={!placed[p.id]} onDragStart={(e) => e.dataTransfer.setData("text/process", p.id)} data-testid={`flow-palette-${p.id}`}
              className={`flex items-center gap-2 rounded-md border border-line px-2 py-2 text-sm ${placed[p.id] ? "bg-gray-50 text-ink-soft" : "cursor-grab bg-white hover:border-blue-300"}`}>
              <GripVertical size={14} /><span className="flex-1 truncate">{p.name}</span>{placed[p.id] && <Badge tone="green" tiny>On canvas</Badge>}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
