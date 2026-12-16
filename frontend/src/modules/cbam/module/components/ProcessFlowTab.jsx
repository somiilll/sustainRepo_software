import { useState } from "react";
import { Workflow } from "lucide-react";
import { Empty, Segmented } from "../../ui";
import { uid } from "../ids";
import { FlowDiagram } from "./FlowDiagram";
import { ProcessList } from "./ProcessList";
import { ProcessRoute } from "./ProcessRoute";
import { append, emptyFlow } from "./flowRoute";

export function ProcessFlowTab({ doc, upd, dirty }) {
  const [view, setView] = useState("build");
  const flow = { ...emptyFlow(), ...doc.flow };
  const setFlow = (next) => upd({ flow: next });
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Segmented pill value={view} onChange={setView} options={[{ value: "build", label: "Build route" }, { value: "diagram", label: "Diagram" }]} />
        {view === "diagram" && dirty && <span className="text-xs text-amber-600" data-testid="diagram-unsaved">Showing unsaved changes. Press Save to keep them.</span>}
      </div>
      {view === "build" ? (
        <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
          <ProcessRoute flow={flow} processes={doc.processes} products={doc.products} setFlow={setFlow} onPreview={() => setView("diagram")} />
          <ProcessList processes={doc.processes} products={doc.products} placed={flow.placed} onAdd={(id) => setFlow(append(flow, id, uid))}
            onCreate={(name) => upd({ processes: [...doc.processes, { id: uid(), name, inputs: [], outputs: [] }] })} />
        </div>
      ) : doc.processes.length ? <FlowDiagram doc={{ ...doc, flow }} />
        : <Empty icon={<Workflow size={22} />} title="No processes yet" body="Create processes and choose their inputs and outputs first." />}
    </div>
  );
}
