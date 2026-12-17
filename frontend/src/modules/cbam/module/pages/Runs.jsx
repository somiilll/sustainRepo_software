import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Play, Plus } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, Empty, ErrorNote, Field, FormSection, Loading, Modal, PageHeader, statusTone } from "../../ui";

function NewRun({ onClose, onCreated }) {
  const inst = useQuery({ queryKey: ["installations"], queryFn: () => api.get("/installations") });
  const [f, setF] = useState({ installation_id: "", route_id: "", reporting_year: new Date().getFullYear() });
  const routes = inst.data?.find((i) => i.id === f.installation_id)?.routes ?? [];
  const m = useMutation({ mutationFn: () => api.post("/runs", f), onSuccess: onCreated });
  return (
    <Modal title="New CBAM Run" onClose={onClose} wide={false}>
      <FormSection title="Run details" subtitle="A run copies the installation's products, processes and route for one reporting period. Quantities, steel data, results, report and verification belong to the run.">
        <div className="space-y-4">
          <Field label="Installation" required>
            <select className="input" value={f.installation_id} onChange={(e) => setF({ ...f, installation_id: e.target.value, route_id: "" })} data-testid="run-installation-select">
              <option value="">Select installation</option>
              {inst.data?.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.country})</option>)}
            </select>
          </Field>
          {routes.length > 0 && (
            <Field label="Production route" required hint="The run covers only this route's processes. Make one run for each final product.">
              <select className="input" value={f.route_id} onChange={(e) => setF({ ...f, route_id: e.target.value })} data-testid="run-route-select">
                <option value="">Select production route</option>
                {routes.map((r) => <option key={r.id} value={r.id} disabled={!r.nodes?.length}>{r.name || "Untitled route"}{r.nodes?.length ? "" : " (no processes)"}</option>)}
              </select>
            </Field>
          )}
          <Field label="Reporting year" required>
            <input type="number" className="input" value={f.reporting_year} onChange={(e) => setF({ ...f, reporting_year: e.target.value })} data-testid="run-year-input" />
          </Field>
        </div>
      </FormSection>
      <ErrorNote error={m.error} />
      <div className="flex justify-end gap-3">
        <button className="btn-outline rounded-full" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={!f.installation_id || (routes.length > 0 && !f.route_id) || !f.reporting_year || m.isPending} onClick={() => m.mutate()} data-testid="run-form-submit">Create run</button>
      </div>
    </Modal>
  );
}

export default function Runs() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ["runs"], queryFn: () => api.get("/runs") });
  return (
    <div>
      <PageHeader icon={<Play size={22} />} title="CBAM Run" subtitle="One run per installation and reporting period · activity data, steel data, results, report and verification"
        actions={<button className="btn-primary" onClick={() => setOpen(true)} data-testid="new-run-btn"><Plus size={16} /> New Run</button>} />
      <div className="p-6">
        <div className="card overflow-x-auto">
          {q.isLoading ? <Loading /> : q.error ? <div className="p-5"><ErrorNote error={q.error} /></div> : !q.data?.length ? (
            <Empty icon={<Play size={22} />} title="No runs yet" body="Create a run to enter a reporting period's quantities and calculate emissions." />
          ) : (
            <table className="w-full">
              <thead><tr>{["Installation", "Production route", "Reporting year", "SEE (tCO₂e/t)", "Net / t", "Verification", "Updated"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>
                {q.data.map((r) => (
                  <tr key={r.id} className="cursor-pointer hover:bg-gray-50/70" onClick={() => nav(`/cbam/runs/${r.id}`)} data-testid={`run-row-${r.id}`}>
                    <td className="td font-semibold">{r.name}</td>
                    <td className="td">{r.route_name || "All"}</td>
                    <td className="td tabular-nums">{r.reporting_year}</td>
                    <td className="td tabular-nums">{r.summary?.map((s) => fmt.n(s.see, 3)).join(", ")}</td>
                    <td className="td font-semibold tabular-nums">{r.summary?.map((s) => fmt.n(s.net_per_t, 3)).join(", ")}</td>
                    <td className="td"><Badge tone={statusTone(r.verification_status)}>{r.verification_status}</Badge></td>
                    <td className="td text-xs text-ink-soft">{fmt.dateTime(r.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      {open && <NewRun onClose={() => setOpen(false)} onCreated={(r) => { qc.invalidateQueries({ queryKey: ["runs"] }); nav(`/cbam/runs/${r.id}`); }} />}
    </div>
  );
}
