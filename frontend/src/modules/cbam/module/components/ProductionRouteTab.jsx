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
      <div className="mb-7 flex flex-wrap items-center gap-3" data-testid="route-pills">
        {routes.map((r) => (
          <button key={r.id} onClick={() => setActiveId(r.id)} data-testid={`route-pill-${r.id}`}
            className={`rounded-full border px-6 py-3 text-[15px] font-medium transition-colors ${r.id === route.id ? "border-emerald-950 bg-emerald-950 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}>{r.name || "Untitled route"}</button>
        ))}
        <button className="inline-flex items-center gap-2 rounded-full border border-dashed border-slate-300 bg-white px-6 py-3 text-[15px] text-slate-700 transition-colors hover:border-emerald-600 hover:bg-emerald-50/60" onClick={add} data-testid="add-route-btn"><Plus size={14} />Add production route</button>
      </div>
      {!route ? <Empty icon={<Workflow size={22} />} title="No production routes yet" body="A production route shows how your processes lead to one final product. Add one to start." />
        : (
          <>
            <RouteHeader route={route} products={doc.products} processes={doc.processes} onChange={setRoute} onDelete={() => { setRoutes(routes.filter((r) => r.id !== route.id)); setActiveId(null); }} />
            <div className="mb-6 mt-7 flex items-center gap-3">
              <Segmented soft value={view} onChange={setView} options={[{ value: "build", label: "Build route" }, { value: "diagram", label: "Diagram" }]} />
              {view === "diagram" && dirty && <span className="text-xs text-amber-600" data-testid="diagram-unsaved">Showing unsaved changes. Press Save to keep them.</span>}
            </div>
            {view === "build" ? (
              <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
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
