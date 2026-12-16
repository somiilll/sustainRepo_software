import { useState } from "react";
import { Empty, Segmented } from "../../ui";
import { Workflow } from "lucide-react";
import { FlowDiagram } from "./FlowDiagram";
import { ProcessFlowCanvas } from "./ProcessFlowCanvas";

export function ProcessFlowTab({ doc, upd, dirty }) {
  const [view, setView] = useState("build");
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Segmented pill value={view} onChange={setView} options={[{ value: "build", label: "Build flow" }, { value: "diagram", label: "Diagram" }]} />
        {view === "diagram" && dirty && <span className="text-xs text-amber-600" data-testid="diagram-unsaved">Showing unsaved changes. Press Save to keep them.</span>}
      </div>
      {view === "build" ? <ProcessFlowCanvas doc={doc} upd={upd} /> : doc.processes.length
        ? <FlowDiagram doc={doc} />
        : <Empty icon={<Workflow size={22} />} title="No processes yet" body="Create processes and choose their inputs and outputs first." />}
    </div>
  );
}
