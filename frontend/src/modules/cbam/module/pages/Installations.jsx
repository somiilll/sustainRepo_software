import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Factory, Pencil, Plus, Route } from "lucide-react";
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
              <thead className={LEDGER_HEAD}><tr><SortTh k="name" L={L} className="pl-6">Installation</SortTh><SortTh k="country" L={L}>Country</SortTh><th className="th text-[11px] uppercase tracking-wider text-ink-soft">Finished products (CN)</th>
                <SortTh k="routes" L={L}>Production routes</SortTh><SortTh k="status" L={L}>Status</SortTh><SortTh k="updated" L={L}>Updated</SortTh><th className="th" /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {!L.rows.length && <tr><td className="td py-10 text-center text-ink-soft" colSpan={7}>No installation matches</td></tr>}
                {L.rows.map((i) => {
                  const cns = [...new Set((i.products ?? []).filter((x) => x.cn_code && x.type === "final").map((x) => x.cn_code))];
                  return (
                    <tr key={i.id} className={`group ${LEDGER_ROW} [&_td]:py-4`} onClick={() => nav(`/cbam/installations/${i.id}`)} data-testid={`installation-row-${i.id}`}>
                      <td className="td pl-6">
                        <div className="flex items-center gap-3.5">
                          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-800 ring-1 ring-emerald-100"><Factory size={18} /></span>
                          <span className="font-semibold text-slate-900">{i.name}</span>
                        </div>
                      </td>
                      <td className="td text-slate-700">{i.country || "–"}</td>
                      <td className="td" data-testid={`installation-cn-${i.id}`}>
                        {cns.length ? <div className="flex max-w-[22rem] flex-wrap gap-1.5">{cns.map((c) => <span key={c} className="rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-xs tabular-nums text-slate-700">{fmtCn(c)}</span>)}</div> : <span className="text-slate-400">No finished product yet</span>}
                      </td>
                      <td className="td" data-testid={`installation-routes-${i.id}`}>
                        {i.routes?.length ? <div className="flex flex-wrap gap-1.5">{i.routes.map((r) => <span key={r.id} className="inline-flex items-center gap-1.5 text-sm text-slate-700"><Route size={13} className="text-emerald-700" />{r.name || "Untitled route"}</span>)}</div> : <span className="text-slate-400">–</span>}
                      </td>
                      <td className="td"><Badge tone={statusTone(i.status)}>{i.status}</Badge></td>
                      <td className="td whitespace-nowrap text-xs text-ink-soft">{fmt.dateTime(i.updated_at)}</td>
                      <td className="td w-12 pr-5"><button className="rounded-lg p-2 text-slate-400 opacity-60 transition-all hover:bg-white hover:text-emerald-900 hover:shadow-sm group-hover:opacity-100" aria-label="Edit installation" onClick={(e) => { e.stopPropagation(); setEditing(i); }} data-testid={`installation-edit-${i.id}`}><Pencil size={15} /></button></td>
                    </tr>
                  );
                })}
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
