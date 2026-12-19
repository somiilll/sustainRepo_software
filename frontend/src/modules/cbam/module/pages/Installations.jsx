import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Factory, Pencil, Plus } from "lucide-react";
import { api, fmt } from "../api";

import { Badge, Empty, ErrorNote, Loading, PageHeader, statusTone } from "../../ui";
import { LEDGER_HEAD, LEDGER_ROW, LedgerToolbar, SortTh, useLedger } from "../components/ledger";
import { InstallationForm } from "../components/InstallationForm";
import { fmtCn } from "../components/CnSelect";

export default function Installations() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const q = useQuery({ queryKey: ["installations"], queryFn: () => api.get("/installations") });
  const L = useLedger(q.data ?? [], { search: (i) => `${i.name} ${i.country} ${(i.routes ?? []).map((r) => r.name).join(" ")}`, filter: (i) => i.status,
    sorts: { name: (i) => i.name.toLowerCase(), country: (i) => (i.country ?? "").toLowerCase(), routes: (i) => (i.routes ?? []).length, status: (i) => i.status, updated: (i) => i.updated_at ?? "" } });
  return (
    <div>
      <PageHeader icon={<Factory size={22} />} title="CBAM Installations"
        actions={<button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> Add Installation</button>} />
      <div className="pt-6">
        <div className="card overflow-hidden">
          {q.isLoading ? <Loading /> : q.error ? <div className="p-5"><ErrorNote error={q.error} /></div> : !q.data?.length ? (
            <Empty icon={<Factory size={22} />} title="No installations" body="Add an installation: choose the facility and the CBAM goods (CN codes) it makes." />
          ) : (
            <>
            <LedgerToolbar L={L} placeholder="Search installation, country or route" filterLabel="Status" tid="installations" />
            <div className="overflow-x-auto"><table className="w-full">
              <thead className={LEDGER_HEAD}><tr><SortTh k="name" L={L}>Installation</SortTh><SortTh k="country" L={L}>Country</SortTh><th className="th text-[11px] uppercase tracking-wider text-ink-soft">Goods (CN)</th>
                <SortTh k="routes" L={L}>Production route(s)</SortTh><SortTh k="status" L={L}>Status</SortTh><SortTh k="updated" L={L}>Updated</SortTh><th className="th" /></tr></thead>
              <tbody>
                {!L.rows.length && <tr><td className="td py-10 text-center text-ink-soft" colSpan={7}>No installation matches</td></tr>}
                {L.rows.map((i) => (
                  <tr key={i.id} className={LEDGER_ROW} onClick={() => nav(`/cbam/installations/${i.id}`)}>
                    <td className="td font-semibold">{i.name}</td>
                    <td className="td">{i.country}</td>
                    <td className="td">{[...new Set((i.products ?? []).filter((x) => x.cn_code && x.type !== "raw").map((x) => fmtCn(x.cn_code)))].join(", ") || i.cn_codes?.map(fmtCn).join(", ") || "–"}</td>
                    <td className="td" data-testid={`installation-routes-${i.id}`}>{i.routes?.map((r) => r.name).join(", ") || "–"}</td>
                    <td className="td"><Badge tone={statusTone(i.status)}>{i.status}</Badge></td>
                    <td className="td text-xs text-ink-soft">{fmt.dateTime(i.updated_at)}</td>
                    <td className="td w-10"><button className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-900" aria-label="Edit installation" onClick={(e) => { e.stopPropagation(); setEditing(i); }} data-testid={`installation-edit-${i.id}`}><Pencil size={15} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table></div>
            </>
          )}
        </div>
      </div>
      {editing && <InstallationForm title="Edit installation details" submitLabel="Save details" initial={editing} onClose={() => setEditing(null)}
        onSave={async (f) => { await api.put(`/installations/${editing.id}`, f); qc.invalidateQueries(); setEditing(null); }} />}
      {open && <InstallationForm title="Add Installation" submitLabel="Create installation" onClose={() => setOpen(false)}
        onSave={async (f) => { const r = await api.post("/installations", f); qc.invalidateQueries(); nav(`/cbam/installations/${r.id}`); }} />}
    </div>
  );
}
