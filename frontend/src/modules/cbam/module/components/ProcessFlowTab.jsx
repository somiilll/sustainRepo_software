import { useState } from "react";
import { Workflow } from "lucide-react";
import { Empty, Segmented } from "../../ui";
import { uid } from "../ids";
import { FlowDiagram } from "./FlowDiagram";
import { ProcessList } from "./ProcessList";
import { StageBoard } from "./StageBoard";
import { place, stagesOf } from "./flowStages";

export function ProcessFlowTab({ doc, upd, dirty }) {
  const [view, setView] = useState("build");
  const flow = { stages: stagesOf(doc.flow) };
  const setFlow = (next) => upd({ flow: next });
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Segmented pill value={view} onChange={setView} options={[{ value: "build", label: "Build stages" }, { value: "diagram", label: "Diagram" }]} />
        {view === "diagram" && dirty && <span className="text-xs text-amber-600" data-testid="diagram-unsaved">Showing unsaved changes. Press Save to keep them.</span>}
      </div>
      {view === "build" ? (
        <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
          <StageBoard flow={flow} processes={doc.processes} products={doc.products} setFlow={setFlow} newId={uid} onPreview={() => setView("diagram")} />
          <ProcessList processes={doc.processes} products={doc.products} flow={flow} onPlace={(pid, stageId) => setFlow(place(flow, pid, stageId, uid))} />
        </div>
      ) : flow.stages.length ? <FlowDiagram doc={{ ...doc, flow }} />
        : <Empty icon={<Workflow size={22} />} title="No stages yet" body="Add processes to stages in Build stages, then the diagram appears here." />}
    </div>
  );
}
