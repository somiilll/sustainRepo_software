import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { BarChart3, ClipboardList, Layers, Plus, Target, Users } from "lucide-react";
import { api, fmt } from "../api";
import { Empty, ErrorNote, KpiCard, Loading, PageHeader } from "../../ui";
import NewAssessment from "../components/NewAssessment";
import { StatusBadge, TypeBadge, usePeriods } from "../shared";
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
      <PageHeader icon={<BarChart3 size={22}/>} title="Assessments" subtitle="Every materiality assessment and its status" actions={<button className="btn-primary" onClick={() => setOpen(true)}><Plus size={16}/> New assessment</button>}/>
      <div className="space-y-5 p-6">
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
