import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "react-router-dom";
import { CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, BarChart3, Filter, ImagePlus, Layers, Plus, Target, Users } from "lucide-react";
import { api, fmt } from "../api";
import { Badge, ChartCard, Empty, ErrorNote, KpiCard, Loading } from "../../ui";
import { CodeLegend, CodedBubble, topicCodes } from "../components/IroViews";
import { FY_OPTIONS, StatusBadge, ThemeDot, TypeBadge, typeLabel } from "../shared";
import LogoModal, { LogoTile, useOrgLogo } from "../components/LogoModal";
import NewAssessment from "../components/NewAssessment";
export default function Analysis() {
    const nav = useNavigate();
    const [fy, setFy] = useState("");
    const [logo, setLogo] = useState(false);
    const [creating, setCreating] = useState(false);
    const q = useQuery({ queryKey: ["analysis", fy], queryFn: () => api.get(`/analysis${fy ? `?fy=${fy}` : ""}`) });
    const org = useOrgLogo();
    const d = q.data;
    const cur = d?.current;
    const dbl = cur?.type === "double";
    const single = cur?.type === "financial";
    const st = cur?.settings;
    const xT = dbl ? st?.financial_threshold : st?.x_threshold, yT = dbl ? st?.impact_threshold : st?.y_threshold;
    const fT = st?.financial_threshold ?? 3;
    const curve = single ? Array.from({ length: 41 }, (_, i) => { const x = Math.max(1, fT) + (i / 40) * (5 - Math.max(1, fT)); return { px: x, py: Math.min(5, (5 * fT) / x) }; }) : [];
    const pts = (cur?.rows ?? []).filter((r) => r.complete).map((r) => ({ ...r, px: Math.min(5, Math.max(1, (dbl ? r.financial : r.x) ?? 1)), py: Math.min(5, Math.max(1, (dbl ? r.impact : r.y) ?? 1)) }));
    const mats = (cur?.rows ?? []).filter((r) => r.material);
    const codes = topicCodes((cur?.rows ?? []));
    return (<div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-white px-7 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <button title={org.data?.logo ? "Change logo" : "Upload your logo"} onClick={() => setLogo(true)}><LogoTile logo={org.data?.logo} size={48}/></button>
          <div className="min-w-0">
            <h1 className="text-[22px] font-semibold text-ink">Materiality Analysis</h1>
            <p className="truncate text-xs text-ink-soft">{cur ? `${cur.name} · ${cur.fy} · ${typeLabel(cur.type)}` : "Which topics matter - and which KPIs follow"}</p>
          </div>
          {cur && <StatusBadge s={cur.status}/>}
        </div>
        <div className="flex items-center gap-3">
          <select className="input w-36 rounded-full" value={fy} onChange={(e) => setFy(e.target.value)}><option value="">Latest</option>{FY_OPTIONS.map((f) => <option key={f}>{f}</option>)}</select>
          <button className="btn-primary" onClick={() => setCreating(true)}><Plus size={16}/> New assessment</button>
        </div>
      </div>
      <div className="space-y-5 p-6">
        {d && !d.has_logo && (<div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-brand/40 bg-brand-50 px-4 py-3">
            <div className="flex items-center gap-3 text-sm"><ImagePlus size={18} className="text-brand"/><span><b>Add your organisation's logo.</b> It appears on report covers and on the stakeholder survey page.</span></div>
            <button className="btn-primary" onClick={() => setLogo(true)}>Upload logo</button>
          </div>)}
        {q.isLoading ? <Loading /> : q.error ? <ErrorNote error={q.error}/> : !cur ? (<div className="card"><Empty icon={<BarChart3 size={22}/>} title="No assessment yet" body="Run a materiality assessment to decide which topics matter. Once it is approved, only the KPIs and reports for those topics are asked." action={<button className="btn-primary" onClick={() => setCreating(true)}><Plus size={16}/> Start an assessment</button>}/></div>) : (<>
            {cur.status !== "approved" && (<div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
                <span>Showing the assessment in progress - nothing is approved yet{fy ? ` for ${fy}` : ""}, so no KPIs are hidden.</span>
                <Link to={`/materiality/a/${cur.id}`} className="font-medium underline">Continue</Link>
              </div>)}
            <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
              <KpiCard label="Material topics" value={cur.summary.material} unit={`of ${cur.summary.topics}`} icon={<Target size={18}/>} accent="green" bar={cur.summary.topics ? cur.summary.material / cur.summary.topics : 0} delta={cur.summary.overridden ? `${cur.summary.overridden} by judgement override` : "All from calculated scores"}/>
              <KpiCard label={d.previous ? `Change vs ${d.previous.fy}` : "Change vs last year"} value={d.changes ? `+${d.changes.added.length} / −${d.changes.removed.length}` : "–"} icon={<Layers size={18}/>} accent="purple" delta={d.changes ? `${d.changes.unchanged} unchanged` : "No earlier approved assessment"}/>
              <KpiCard label={d.participation?.mode === "external" ? "Survey responses" : "Stakeholder groups"} value={d.participation?.mode === "external" ? d.participation.responded : d.participation?.by_group.length ?? 0} unit={d.participation?.mode === "external" ? `of ${d.participation.invited}` : ""} icon={<Users size={18}/>} accent="blue" bar={d.participation?.mode === "external" && d.participation.invited ? d.participation.responded / d.participation.invited : undefined} delta={d.participation?.mode === "external" ? (d.participation.survey_closed ? "Survey closed" : "Survey open") : "Entered manually by the team"}/>
              <KpiCard label="KPIs switched on" value={d.scope ? d.scope.total : "–"} icon={<Filter size={18}/>} accent="teal" delta={d.scope ? `${d.scope.material} from material topics · ${d.scope.mandatory} always required` : "Appears once approved"}/>
            </div>
            <div className="grid gap-5 xl:grid-cols-[1.4fr_1fr]">
              <ChartCard title={dbl ? "Double-materiality matrix" : single ? "Financial materiality matrix" : "Materiality matrix"} subtitle={`${cur.name} · ${pts.length} topics plotted · green = material`} accent="green" right={<button className="btn-outline" onClick={() => nav(`/materiality/a/${cur.id}`)}>Open assessment</button>}>
                <div className="h-[400px]">
                  <ResponsiveContainer>
                    <ScatterChart margin={{ top: 10, right: 30, bottom: 30, left: 10 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb"/>
                      {!dbl && !single && xT != null && <ReferenceArea x1={xT} x2={5} y1={yT} y2={5} fill="#16a34a" fillOpacity={0.07}/>}
                      <XAxis type="number" dataKey="px" domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 12 }} label={{ value: single ? "Likelihood" : dbl ? "Financial materiality" : "Importance to the business", position: "insideBottom", offset: -18, fontSize: 12, fill: "#64748b" }}/>
                      <YAxis type="number" dataKey="py" domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 12 }} label={{ value: single ? "Magnitude of financial effect" : dbl ? "Impact materiality" : "Importance to stakeholders", angle: -90, position: "insideLeft", offset: 10, fontSize: 12, fill: "#64748b", style: { textAnchor: "middle" } }}/>
                      <ZAxis range={[80, 80]}/>
                      {!single && xT != null && <ReferenceLine x={xT} stroke="#64748b" strokeDasharray="5 4"/>}
                      {!single && yT != null && <ReferenceLine y={yT} stroke="#64748b" strokeDasharray="5 4"/>}
                      {single && <Scatter data={curve} line={{ stroke: "#16a34a", strokeWidth: 2, strokeDasharray: "5 4" }} shape={() => <g />} isAnimationActive={false} legendType="none"/>}
                      <Tooltip content={({ payload }) => { const p = payload?.[0]?.payload; return p ? <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow"><div className="font-semibold">{p.name}</div><div>{p.material ? "Material" : "Not material"}</div></div> : null; }}/>
                      <Scatter data={pts} onClick={(d) => nav(`/materiality/a/${cur.id}`)} shape={(p) => <CodedBubble cx={p.cx} cy={p.cy} row={p.payload} code={codes[p.payload.topic_id]}/>}/>
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
                <CodeLegend rows={cur.rows} codes={codes} onPick={() => nav(`/materiality/a/${cur.id}`)}/>
              </ChartCard>
              <div className="space-y-5">
                <ChartCard title={`Material topics (${mats.length})`} subtitle={cur.status === "approved" ? `Approved by ${cur.approved_by} · ${fmt.date(cur.approved_at)}` : "Not approved yet"} accent="teal">
                  <div className="divide-y divide-line/70">
                    {mats.map((r) => (<div key={r.topic_id} className="flex items-center gap-2 py-2 text-sm"><ThemeDot theme={r.theme}/><span className="flex-1 font-medium">{r.name}</span>
                        {r.overridden && <Badge tone="amber" tiny>override</Badge>}
                        <Badge tone="gray" tiny>{single ? (r.financial != null ? r.financial.toFixed(1) : "") : dbl ? (r.perspective ?? "") : (r.priority ?? "")}</Badge></div>))}
                    {!mats.length && <p className="py-2 text-sm text-ink-soft">None yet.</p>}
                  </div>
                </ChartCard>
                {d.changes && (d.changes.added.length > 0 || d.changes.removed.length > 0) && (<ChartCard title={`What changed since ${d.previous?.fy}`} accent="purple">
                    <div className="space-y-2 text-sm">
                      {d.changes.added.map((n) => <div key={n} className="flex items-center gap-2 text-green-700"><ArrowUpRight size={15}/> {n} <span className="text-xs text-ink-soft">became material</span></div>)}
                      {d.changes.removed.map((n) => <div key={n} className="flex items-center gap-2 text-red-600"><ArrowDownRight size={15}/> {n} <span className="text-xs text-ink-soft">no longer material</span></div>)}
                    </div>
                  </ChartCard>)}
                {d.participation && d.participation.mode === "external" && d.participation.by_group.length > 0 && (<ChartCard title="Survey participation" subtitle="Responses by stakeholder group" accent="blue">
                    <div className="space-y-2.5">
                      {d.participation.by_group.map((g) => (<div key={g.group}><div className="mb-1 flex justify-between text-sm"><span>{g.group}</span><span className="text-ink-soft">{g.responded}/{g.invited}</span></div>
                          <div className="h-1.5 rounded-full bg-gray-100"><div className="h-1.5 rounded-full bg-blue-500" style={{ width: `${g.invited ? (g.responded / g.invited) * 100 : 0}%` }}/></div></div>))}
                    </div>
                  </ChartCard>)}
              </div>
            </div>
            {d.in_progress.filter((x) => x.id !== cur.id).length > 0 && (<div className="card p-5">
                <h3 className="mb-3 text-[15px] font-semibold">In progress</h3>
                <div className="divide-y divide-line/70">
                  {d.in_progress.filter((x) => x.id !== cur.id).map((x) => (<Link key={x.id} to={`/materiality/a/${x.id}`} className="flex items-center gap-3 py-2.5 text-sm hover:bg-gray-50"><span className="flex-1 font-medium">{x.name}</span><TypeBadge t={x.type}/><span className="text-ink-soft">{x.fy}</span><StatusBadge s={x.status}/></Link>))}
                </div>
              </div>)}
          </>)}
      </div>
      {logo && <LogoModal onClose={() => setLogo(false)}/>}
      {creating && <NewAssessment onClose={() => setCreating(false)}/>}
    </div>);
}
