import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { api } from "../api";
import { ErrorNote, Modal } from "../../ui";

/** Pull the installation's latest products, processes and route into a run. The run keeps its quantities. */
export function RefreshStructure({ runId, disabled, onDone }) {
  const [open, setOpen] = useState(false);
  const m = useMutation({ mutationFn: () => api.post(`/runs/${runId}/refresh`, {}), onSuccess: (r) => { setOpen(false); onDone(r); } });
  return (
    <>
      <button className="btn-outline rounded-full" disabled={disabled} title={disabled ? "Save your changes first" : undefined} onClick={() => setOpen(true)} data-testid="refresh-structure-btn"><RefreshCw size={14} />Refresh structure</button>
      {open && (
        <Modal title="Refresh structure" onClose={() => setOpen(false)} wide={false}>
          <p className="text-sm text-slate-600" data-testid="refresh-structure-note">
            This pulls the installation's latest products, processes and production route into this report. Quantities and steel data stay for processes and rows that still exist.
            New rows start empty, and rows or processes removed from the installation are dropped from this report.
          </p>
          <ErrorNote error={m.error} />
          <div className="mt-5 flex justify-end gap-3">
            <button className="btn-outline rounded-full" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn-primary" disabled={m.isPending} onClick={() => m.mutate()} data-testid="refresh-structure-confirm">Refresh</button>
          </div>
        </Modal>
      )}
    </>
  );
}
