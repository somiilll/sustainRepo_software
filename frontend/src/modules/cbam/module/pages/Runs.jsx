import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Pencil, Play, Plus } from "lucide-react";
import { api, fmt } from "../api";
import { LEDGER_HEAD, LEDGER_ROW, LedgerToolbar, SortTh, useLedger } from "../components/ledger";
import { Badge, Empty, ErrorNote, Field, FormSection, Loading, Modal, PageHeader, statusTone } from "../../ui";

function RunForm({ initial, onClose, onSaved }) {
  const inst = useQuery({ queryKey: ["installations"], queryFn: () => api.get("/installations") });
  const edit = !!initial;
  const [f, setF] = useState({ installation_id: initial?.run_of ?? "", route_id: initial?.route_id ?? "", reporting_year: initial?.reporting_year ?? new Date().getFullYear() });
  const routes = inst.data?.find((i) => i.id === f.installation_id)?.routes ?? [];
  const m = useMutation({ mutationFn: () => (edit ? api.put(`/runs/${initial.id}/details`, f) : api.post("/runs", f)), onSuccess: onSaved });
  return (
    <Modal title={edit ? "Edit Emissions Report" : "New Emissions Report"} onClose={onClose} wide={false}>
      <FormSection title="Report details" subtitle={edit ? "Changing the route or year keeps quantities and steel data of processes that stay in the report. Processes only in the old route are dropped." : "A run copies the installation's products, processes and route for one reporting period. Quantities, steel data, results, report and verification belong to the run."}>
        <div className="space-y-4">
          <Field label="Installation" required>
            <select className="input" disabled={edit} value={f.installation_id} onChange={(e) => setF({ ...f, installation_id: e.target.value, route_id: "" })} data-testid="run-installation-select">
              <option value="">Select installation</option>
              {inst.data?.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.country})</option>)}
            </select>
          </Field>
          {routes.length > 0 && (
            <Field label="Production route" required hint="The report covers only this route's processes. Make one report for each final product.">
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
        <button className="btn-primary" disabled={!f.installation_id || (routes.length > 0 && !f.route_id) || !f.reporting_year || m.isPending} onClick={() => m.mutate()} data-testid="run-form-submit">{edit ? "Save report" : "Create report"}</button>
      </div>
    </Modal>
  );
}

export default function Runs() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const q = useQuery({ queryKey: ["runs"], queryFn: () => api.get("/runs") });
  const L = useLedger(q.data ?? [], { search: (r) => `${r.name} ${r.route_name ?? ""} ${r.reporting_year}`, filter: (r) => r.status,
    sorts: { name: (r) => r.name.toLowerCase(), route: (r) => (r.route_name ?? "").toLowerCase(), year: (r) => +r.reporting_year, status: (r) => r.status, see: (r) => r.summary?.[0]?.see ?? 0, net: (r) => r.summary?.[0]?.net_per_t ?? 0, updated: (r) => r.updated_at ?? "" } });
  return (
    <div>
      <PageHeader icon={<Play size={22} />} title="Emissions Report"
        actions={<button className="btn-primary" onClick={() => setOpen(true)} data-testid="new-run-btn"><Plus size={16} /> New Emissions Report</button>} />
      <div className="pt-6">
        <div className="card overflow-hidden">
          {q.isLoading ? <Loading /> : q.error ? <div className="p-5"><ErrorNote error={q.error} /></div> : !q.data?.length ? (
            <Empty icon={<Play size={22} />} title="No emissions reports yet" body="Create an emissions report to enter a reporting period's quantities and calculate emissions." />
          ) : (
            <>
            <LedgerToolbar L={L} placeholder="Search installation, route or year" filterLabel="Status" tid="runs" />
            <div className="overflow-x-auto"><table className="w-full">
              <thead className={LEDGER_HEAD}><tr><SortTh k="name" L={L}>Installation</SortTh><SortTh k="route" L={L}>Production route</SortTh><SortTh k="year" L={L}>Reporting year</SortTh><SortTh k="status" L={L}>Status</SortTh>
                <SortTh k="see" L={L}>SEE (tCO₂e/t)</SortTh><SortTh k="net" L={L}>Net / t</SortTh><SortTh k="updated" L={L}>Updated</SortTh><th className="th" /></tr></thead>
              <tbody>
                {!L.rows.length && <tr><td className="td py-10 text-center text-ink-soft" colSpan={8}>No emissions report matches</td></tr>}
                {L.rows.map((r) => (
                  <tr key={r.id} className={LEDGER_ROW} onClick={() => nav(`/cbam/runs/${r.id}`)} data-testid={`run-row-${r.id}`}>
                    <td className="td font-semibold text-slate-900">{r.name}</td>
                    <td className="td">{r.route_name || "All"}</td>
                    <td className="td tabular-nums">{r.reporting_year}</td>
                    <td className="td"><Badge tone={statusTone(r.status)}>{r.status}</Badge></td>
                    <td className="td tabular-nums">{r.summary?.map((s) => fmt.n(s.see, 3)).join(", ")}</td>
                    <td className={`td font-semibold tabular-nums ${(r.summary?.[0]?.net_per_t ?? 0) > 0 ? "text-red-600" : "text-emerald-700"}`}>{r.summary?.map((s) => fmt.n(s.net_per_t, 3)).join(", ")}</td>
                    <td className="td text-xs text-ink-soft">{fmt.dateTime(r.updated_at)}</td>
                    <td className="td w-10"><button className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-900" aria-label="Edit emissions report" onClick={(e) => { e.stopPropagation(); setEditing(r); }} data-testid={`run-edit-${r.id}`}><Pencil size={15} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            </>
          )}
        </div>
      </div>
      {open && <RunForm onClose={() => setOpen(false)} onSaved={(r) => { qc.invalidateQueries({ queryKey: ["runs"] }); nav(`/cbam/runs/${r.id}`); }} />}
      {editing && <RunForm initial={editing} onClose={() => setEditing(null)} onSaved={() => { qc.invalidateQueries(); setEditing(null); }} />}
    </div>
  );
}
