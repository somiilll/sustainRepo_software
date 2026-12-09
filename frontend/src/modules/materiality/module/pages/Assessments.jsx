import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { BarChart3, ClipboardList, Layers, Plus, RefreshCw, Target, Users } from "lucide-react";
import { api, fmt } from "../api";
import { Empty, ErrorNote, KpiCard, Loading, PageHeader } from "../../ui";
import NewAssessment from "../components/NewAssessment";
import { StatusBadge, TypeBadge, usePeriods } from "../shared";
function CarriedScope({ onNew }) {
    const qc = useQueryClient();
    const periods = usePeriods();
    const me = useQuery({ queryKey: ["me"], queryFn: () => api.get("/me") });
    const fy = periods.current;
    const scope = useQuery({ queryKey: ["scope", fy], queryFn: () => api.get(`/scope?fy=${encodeURIComponent(fy)}`), enabled: !!fy });
    const reconfirm = useMutation({ mutationFn: () => api.post("/scope/reconfirm", { fy }), onSuccess: () => { qc.invalidateQueries({ queryKey: ["scope"] }); qc.invalidateQueries({ queryKey: ["assessments"] }); } });
    const from = scope.data?.carried_from;
    if (!from)
        return null;
    return (<div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" data-testid="materiality-carried-scope">
      <RefreshCw size={16} className="shrink-0"/>
      <p className="min-w-0 flex-1">The reporting scope for <b>{fy}</b> is carried forward from <b>{from}</b>. If your material topics have not changed, reconfirm it; otherwise start a new assessment.</p>
      {me.data?.user?.role === "admin" && <button className="btn-primary rounded-full" disabled={reconfirm.isPending} onClick={() => reconfirm.mutate()} data-testid="materiality-reconfirm-btn">Reconfirm for {fy}</button>}
      <button className="btn-outline rounded-full" onClick={onNew}>Start new assessment</button>
      <ErrorNote error={reconfirm.error}/>
    </div>);
}
export default function Assessments() {
    const periodLabel = usePeriods().label;
    const nav = useNavigate();
    const [open, setOpen] = useState(false);
    const list = useQuery({ queryKey: ["assessments"], queryFn: () => api.get("/assessments") });
    const all = list.data ?? [];
    const approved = all.filter((a) => a.status === "approved");
    const latest = approved[0];
    const resp = all.reduce((a, x) => a + x.responded, 0);
    const inv = all.reduce((a, x) => a + x.participants, 0);
    return (<div>
      <PageHeader icon={<BarChart3 size={22}/>} title="Assessments" actions={<button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16}/> New assessment</button>}/>
      <div className="flex flex-col gap-7 pt-7">
        <CarriedScope onNew={() => setOpen(true)}/>
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
          <KpiCard label="Assessments" value={all.length} icon={<ClipboardList size={18}/>} accent="green" delta={`${approved.length} approved`}/>
          <KpiCard label="Material topics (latest approved)" value={latest ? latest.summary.material : "–"} unit={latest ? `of ${latest.summary.topics}` : ""} icon={<Target size={18}/>} accent="teal" delta={latest ? `${latest.fy} · ${latest.name}` : "No approved assessment yet"} bar={latest ? latest.summary.material / Math.max(1, latest.summary.topics) : undefined}/>
          <KpiCard label="Survey responses" value={resp} unit={`of ${inv}`} icon={<Users size={18}/>} accent="blue" bar={inv ? resp / inv : 0} delta="External stakeholder links"/>
          <KpiCard label="KPI scope live for" value={approved.map((a) => a.fy).filter((v, i, s) => s.indexOf(v) === i).join(", ") || "None"} icon={<Layers size={18}/>} accent="purple" delta="Financial years where non-material KPIs are hidden"/>
        </div>
        <div className="card overflow-x-auto">
          {list.isLoading ? <Loading /> : list.error ? <div className="p-5"><ErrorNote error={list.error}/></div> : !all.length ? (<Empty icon={<BarChart3 size={22}/>} title="No assessments yet" body="Start with a traditional matrix or a double-materiality assessment. Once approved, SustainRepo only asks for the KPIs of your material topics." action={<button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16}/> New assessment</button>}/>) : (<table className="w-full">
              <thead><tr>{["Assessment", "Type", periodLabel, "Topics", "Material", "Scored", "Survey", "Status", "Updated"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>
                {all.map((a) => (<tr key={a.id} className="cursor-pointer hover:bg-gray-50/70" onClick={() => nav(`/materiality/a/${a.id}`)}>
                    <td className="td font-semibold">{a.name}</td>
                    <td className="td"><TypeBadge t={a.type}/></td>
                    <td className="td">{a.fy}</td>
                    <td className="td tabular-nums">{a.summary.topics}</td>
                    <td className="td font-semibold tabular-nums">{a.summary.material}</td>
                    <td className="td tabular-nums">{a.summary.complete}/{a.summary.topics}</td>
                    <td className="td tabular-nums">{a.participants ? `${a.responded}/${a.participants}` : "–"}</td>
                    <td className="td"><StatusBadge s={a.status}/></td>
                    <td className="td text-ink-soft">{fmt.dateTime(a.updated_at)}</td>
                  </tr>))}
              </tbody>
            </table>)}
        </div>
      </div>
      {open && <NewAssessment onClose={() => setOpen(false)}/>}
    </div>);
}
