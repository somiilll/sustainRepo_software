import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Factory, Plus } from "lucide-react";
import { api, fmt } from "../api";

import { Badge, Empty, ErrorNote, Loading, PageHeader, statusTone } from "../../ui";
import { InstallationForm } from "../components/InstallationForm";
import { fmtCn } from "../components/CnSelect";

export default function Installations() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ["installations"], queryFn: () => api.get("/installations") });
  return (
    <div>
      <PageHeader icon={<Factory size={22} />} title="CBAM Installations" subtitle="Operator side · monitor, attribute and report embedded emissions (SEE) and free allocation (SEFA)"
        actions={<button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16} /> Add Installation</button>} />
      <div className="p-6">
        <div className="card overflow-x-auto">
          {q.isLoading ? <Loading /> : q.error ? <div className="p-5"><ErrorNote error={q.error} /></div> : !q.data?.length ? (
            <Empty icon={<Factory size={22} />} title="No installations" body="Add an installation: choose the facility and the CBAM goods (CN codes) it makes." />
          ) : (
            <table className="w-full">
              <thead><tr>{["Installation", "Country", "Goods (CN)", "SEE (tCO₂e/t)", "SEFA (tCO₂e/t)", "Net / t", "Verification", "Updated"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>
                {q.data.map((i) => (
                  <tr key={i.id} className="cursor-pointer hover:bg-gray-50/70" onClick={() => nav(`/cbam/installations/${i.id}`)}>
                    <td className="td font-semibold">{i.name}</td>
                    <td className="td">{i.country}</td>
                    <td className="td">{i.cn_codes?.map(fmtCn).join(", ") || "–"}</td>
                    <td className="td tabular-nums">{i.summary?.map((s) => fmt.n(s.see, 3)).join(", ")}</td>
                    <td className="td tabular-nums">{i.summary?.map((s) => fmt.n(s.sefa, 3)).join(", ")}</td>
                    <td className="td font-semibold tabular-nums">{i.summary?.map((s) => fmt.n(s.net_per_t, 3)).join(", ")}</td>
                    <td className="td"><Badge tone={statusTone(i.verification_status)}>{i.verification_status}</Badge></td>
                    <td className="td text-xs text-ink-soft">{fmt.dateTime(i.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
      {open && <InstallationForm title="Add Installation" submitLabel="Create installation" onClose={() => setOpen(false)}
        onSave={async (f) => { const r = await api.post("/installations", f); qc.invalidateQueries(); nav(`/cbam/installations/${r.id}`); }} />}
    </div>
  );
}
