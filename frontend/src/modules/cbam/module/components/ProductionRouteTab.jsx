import { useState } from "react";
import { Plus, Workflow } from "lucide-react";
import { Empty, Segmented } from "../../ui";
import { uid } from "../ids";
import { FlowDiagram } from "./FlowDiagram";
import { ProcessList } from "./ProcessList";
import { RouteHeader } from "./RouteHeader";
import { RouteCanvas } from "./RouteCanvas";
import { addNode } from "./routeGraph";
import { newRoute, routesOf } from "./routes";

export function ProductionRouteTab({ doc, upd, dirty }) {
  const [view, setView] = useState("build");
  const [activeId, setActiveId] = useState(null);
  const routes = routesOf(doc);
  const route = routes.find((r) => r.id === activeId) ?? routes[0];
  const setRoutes = (next) => upd({ routes: next });
  const setRoute = (patch) => setRoutes(routes.map((r) => (r.id === route.id ? { ...r, ...patch } : r)));
  const add = () => { const r = newRoute(uid, routes.length + 1); setRoutes([...routes, r]); setActiveId(r.id); setView("build"); };
  const finalName = doc.products.filter((p) => route?.final_product_ids.includes(p.id)).map((p) => p.name).join(", ");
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
            <RouteHeader route={route} products={doc.products} processes={doc.processes} onChange={setRoute} onDelete={() => { setRoutes(routes.filter((r) => r.id !== route.id)); setActiveId(null); }} />
            <div className="flex items-center gap-3">
              <Segmented pill value={view} onChange={setView} options={[{ value: "build", label: "Build route" }, { value: "diagram", label: "Diagram" }]} />
              {view === "diagram" && dirty && <span className="text-xs text-amber-600" data-testid="diagram-unsaved">Showing unsaved changes. Press Save to keep them.</span>}
            </div>
            {view === "build" ? (
              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)]">
                <RouteCanvas route={route} processes={doc.processes} products={doc.products} onChange={(next) => setRoute(next)} newId={uid} />
                <ProcessList processes={doc.processes} products={doc.products} route={route} onAdd={(pid) => setRoute(addNode(route, pid, uid))} />
              </div>
            ) : route.nodes.length ? <FlowDiagram doc={{ ...doc, flow: route }} title={finalName ? `${route.name} → ${finalName}` : route.name} />
              : <Empty icon={<Workflow size={22} />} title="Nothing in this route yet" body="Add processes and connect them in Build route, then the diagram appears here." />}
          </>
        )}
    </div>
  );
}
