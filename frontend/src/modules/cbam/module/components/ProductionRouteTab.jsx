import { useState } from "react";
import { Plus, Workflow } from "lucide-react";
import { Empty, Segmented } from "../../ui";
import { uid } from "../ids";
import { FlowDiagram } from "./FlowDiagram";
import { ProcessList } from "./ProcessList";
import { RouteHeader } from "./RouteHeader";
import { StageBoard } from "./StageBoard";
import { place } from "./flowStages";
import { newRoute, routesOf } from "./routes";

export function ProductionRouteTab({ doc, upd, dirty }) {
  const [view, setView] = useState("build");
  const [activeId, setActiveId] = useState(null);
  const routes = routesOf(doc);
  const route = routes.find((r) => r.id === activeId) ?? routes[0];
  const setRoutes = (next) => upd({ routes: next });
  const setRoute = (patch) => setRoutes(routes.map((r) => (r.id === route.id ? { ...r, ...patch } : r)));
  const add = () => { const r = newRoute(uid, routes.length + 1); setRoutes([...routes, r]); setActiveId(r.id); setView("build"); };
  const setFlow = (flow) => setRoute({ stages: flow.stages });
  const finalName = doc.products.find((p) => p.id === route?.final_product_id)?.name;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" data-testid="route-pills">
        {routes.map((r) => (
          <button key={r.id} onClick={() => setActiveId(r.id)} data-testid={`route-pill-${r.id}`}
            className={`rounded-full border px-4 py-1.5 text-sm transition ${r.id === route.id ? "border-emerald-900 bg-emerald-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{r.name || "Untitled route"}</button>
        ))}
        <button className="btn-outline rounded-full" onClick={add} data-testid="add-route-btn"><Plus size={14} />Add production route</button>
      </div>
      {!route ? <Empty icon={<Workflow size={22} />} title="No production routes yet" body="A production route shows how your processes lead to one final product. Add one to start." />
        : (
          <>
            <RouteHeader route={route} products={doc.products} onChange={setRoute} onDelete={() => { setRoutes(routes.filter((r) => r.id !== route.id)); setActiveId(null); }} />
            <div className="flex items-center gap-3">
              <Segmented pill value={view} onChange={setView} options={[{ value: "build", label: "Build stages" }, { value: "diagram", label: "Diagram" }]} />
              {view === "diagram" && dirty && <span className="text-xs text-amber-600" data-testid="diagram-unsaved">Showing unsaved changes. Press Save to keep them.</span>}
            </div>
            {view === "build" ? (
              <div className="grid items-start gap-6 lg:grid-cols-[1.1fr_1fr]">
                <StageBoard flow={route} processes={doc.processes} products={doc.products} setFlow={setFlow} newId={uid} onPreview={() => setView("diagram")} />
                <ProcessList processes={doc.processes} products={doc.products} flow={route} onPlace={(pid, stageId) => setFlow(place(route, pid, stageId, uid))} />
              </div>
            ) : route.stages.length ? <FlowDiagram doc={{ ...doc, flow: route }} title={finalName ? `${route.name} → ${finalName}` : route.name} />
              : <Empty icon={<Workflow size={22} />} title="No stages yet" body="Add processes to stages in Build stages, then the diagram appears here." />}
          </>
        )}
    </div>
  );
}
