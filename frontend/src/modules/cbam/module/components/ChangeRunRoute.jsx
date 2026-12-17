import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Workflow } from "lucide-react";
import { api } from "../api";
import { ErrorNote, Field, Modal } from "../../ui";

/** Move a run to another production route of its installation. */
export function ChangeRunRoute({ run, disabled, onDone }) {
  const [open, setOpen] = useState(false);
  const [routeId, setRouteId] = useState(run.route_id ?? "");
  const inst = useQuery({ queryKey: ["installation", run.run_of], queryFn: () => api.get(`/installations/${run.run_of}`), enabled: open });
  const m = useMutation({ mutationFn: () => api.put(`/runs/${run.id}/route`, { route_id: routeId }), onSuccess: (r) => { setOpen(false); onDone(r); } });
  const routes = inst.data?.routes ?? [];
  return (
    <>
      <button className="btn-outline rounded-full" disabled={disabled} title={disabled ? "Save your changes first" : undefined} onClick={() => { setRouteId(run.route_id ?? ""); setOpen(true); }} data-testid="change-route-btn"><Workflow size={14} />Change route</button>
      {open && (
        <Modal title="Change production route" onClose={() => setOpen(false)} wide={false}>
          <Field label="Production route" required hint="Quantities and steel data stay for processes that are in both routes. Processes only in the old route are dropped from this run.">
            <select className="input" value={routeId} onChange={(e) => setRouteId(e.target.value)} data-testid="change-route-select">
              <option value="">Select production route</option>
              {routes.map((r) => <option key={r.id} value={r.id} disabled={!r.nodes?.length}>{r.name || "Untitled route"}{r.nodes?.length ? "" : " (no processes)"}</option>)}
            </select>
          </Field>
          <ErrorNote error={m.error} />
          <div className="mt-5 flex justify-end gap-3">
            <button className="btn-outline rounded-full" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" disabled={!routeId || routeId === run.route_id || m.isPending} onClick={() => m.mutate()} data-testid="change-route-confirm">Change route</button>
          </div>
        </Modal>
      )}
    </>
  );
}
