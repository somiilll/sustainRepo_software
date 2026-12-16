import { useState } from "react";
import { Workflow } from "lucide-react";
import { Empty, Segmented } from "../../ui";
import { uid } from "../ids";
import { FlowDiagram } from "./FlowDiagram";
import { ProcessList } from "./ProcessList";
import { ProcessRoute } from "./ProcessRoute";
import { append, emptyFlow } from "./flowRoute";
import { stepDoc } from "./steps";

export function ProcessFlowTab({ doc, upd, dirty }) {
  const [view, setView] = useState("build");
  const flow = { ...emptyFlow(), ...doc.flow };
  const steps = stepDoc(doc);
  const setFlow = (next) => upd({ flow: next });
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Segmented pill value={view} onChange={setView} options={[{ value: "build", label: "Build route" }, { value: "diagram", label: "Diagram" }]} />
        {view === "diagram" && dirty && <span className="text-xs text-amber-600" data-testid="diagram-unsaved">Showing unsaved changes. Press Save to keep them.</span>}
      </div>
      {view === "build" ? (
        <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
          <ProcessRoute flow={flow} processes={steps.processes} products={doc.products} setFlow={setFlow} onPreview={() => setView("diagram")} />
          <ProcessList steps={steps.processes} products={doc.products} placed={flow.placed} onAdd={(id) => setFlow(append(flow, id, uid))} />
        </div>
      ) : steps.processes.length ? <FlowDiagram doc={{ ...steps, flow }} />
        : <Empty icon={<Workflow size={22} />} title="No processes yet" body="Create production processes and choose the inputs and outputs of their steps first." />}
    </div>
  );
}
