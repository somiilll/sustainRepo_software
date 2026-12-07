import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CartesianGrid, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { CheckCircle2, Download, FileDown, Info, Lock, Save, Scale, ShieldCheck } from "lucide-react";
import { api } from "../api";
import { Badge, ChartCard, Drawer, ErrorNote, Field, KpiCard, Trace } from "../../ui";
import { GriTag, Hint, SdgTags, ThemeDot } from "../shared";
import { CutoffReasonModal } from "./Cutoffs";
import { BubbleTip, CodedBubble, Drivers, IroOutcomeTable, topicCodes } from "./IroViews";
export default function Results({ a, reload, canEdit }) {
    const dbl = a.type === "double";
    const single = a.type === "financial";
    const st = a.settings;
    const initThr = () => (single ? { fin: st.financial_threshold } : dbl ? { imp: st.impact_threshold, fin: st.financial_threshold } : { x: st.x_threshold, y: st.y_threshold });
    const [thr, setThr] = useState(initThr());
    useEffect(() => setThr(initThr()), [a.updated_at]);
    const t = thr;
    const changed = single ? t.fin !== st.financial_threshold : dbl ? t.imp !== st.impact_threshold || t.fin !== st.financial_threshold : t.x !== st.x_threshold || t.y !== st.y_threshold;
    const params = single ? `financial_threshold=${t.fin}` : dbl ? `impact_threshold=${t.imp}&financial_threshold=${t.fin}` : `x_threshold=${t.x}&y_threshold=${t.y}`;
    const live = useQuery({ queryKey: ["whatif", a.id, params, a.updated_at, a.results.summary.complete], queryFn: () => api.get(`/assessments/${a.id}/results?${params}`), enabled: changed, placeholderData: (p) => p });
    const res = changed && live.data ? live.data : a.results;
    const preview = useQuery({ queryKey: ["scope-preview", a.id, a.updated_at, a.results.summary.material, a.results.summary.overridden], queryFn: () => api.get(`/scope/preview?aid=${a.id}`) });
    const sc = preview.data;
    const [sel, setSel] = useState(null);
    const [focus, setFocus] = useState(null); // double materiality: the bubble whose drivers are shown
    const [askWhy, setAskWhy] = useState(false);
    const saveThr = useMutation({
        mutationFn: (reason) => api.put(`/assessments/${a.id}`, { settings: single ? { financial_threshold: t.fin } : dbl ? { impact_threshold: t.imp, financial_threshold: t.fin } : { x_threshold: t.x, y_threshold: t.y }, ...(reason ? { cutoff_reason: reason } : {}) }),
        onSuccess: () => { setAskWhy(false); reload(); },
    });
    const scored = res.rows.filter((r) => r.complete);
    const clamp = (v) => Math.min(5, Math.max(1, v ?? 1)); // a financial score can fall below 1: keep the dot on the chart
    const xs = (r) => clamp(dbl ? r.financial : r.x);
    const ys = (r) => clamp(dbl ? r.impact : r.y);
    const pts = scored.map((r) => ({ ...r, px: xs(r), py: ys(r) }));
    const xLab = single ? "Likelihood" : dbl ? "Financial materiality (risks & opportunities)" : "Importance to the business";
    const yLab = single ? "Magnitude of financial effect" : dbl ? "Impact materiality (on people & environment)" : "Importance to stakeholders";
    // single materiality: material = magnitude x likelihood / 5 >= cut-off, i.e. above a curve
    const curve = single ? Array.from({ length: 41 }, (_, i) => { const x = Math.max(1, t.fin) + (i / 40) * (5 - Math.max(1, t.fin)); return { px: x, py: Math.min(5, (5 * t.fin) / x) }; }) : [];
    const xT = dbl ? t.fin : t.x, yT = dbl ? t.imp : t.y;
    const mats = res.rows.filter((r) => r.material);
    const codes = topicCodes(res.rows);
    const focusRow = focus ? res.rows.find((r) => r.topic_id === focus) ?? null : null;
    const pick = (r) => (dbl ? setFocus(focus === r.topic_id ? null : r.topic_id) : setSel(r));
    return (<div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4 2xl:grid-cols-7" data-testid="results-kpi-row">
        <KpiCard label="Topics assessed" value={res.summary.complete} unit={`of ${res.summary.topics}`} icon={<Scale size={18}/>} accent="green" bar={res.summary.topics ? res.summary.complete / res.summary.topics : 0}/>
        <KpiCard label="Material topics" value={res.summary.material} icon={<Info size={18}/>} accent="teal" delta={changed ? "What-if thresholds (not saved)" : undefined}/>
        <KpiCard label={single ? "Risks" : dbl ? "Impact only" : "High priority"} value={single ? res.rows.filter((r) => r.direction === "risk").length : dbl ? res.rows.filter((r) => r.perspective === "impact").length : res.rows.filter((r) => r.priority === "High").length} icon={<Info size={18}/>} accent="red"/>
        <KpiCard label="Judgement overrides" value={res.summary.overridden} icon={<Info size={18}/>} accent="amber" delta="Each needs a written justification"/>
        <KpiCard label="KPIs switched on" value={sc ? sc.items.filter((i) => i.id !== "3-3: 2021").length : "–"} icon={<CheckCircle2 size={18}/>} accent="blue"/>
        <KpiCard label="From material topics" value={sc?.counts?.material ?? "–"} icon={<ShieldCheck size={18}/>} accent="green"/>
        <KpiCard label="Always required" value={sc?.counts?.mandatory ?? "–"} icon={<Lock size={18}/>} accent="slate"/>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.35fr_1fr]">
        <ChartCard title={dbl ? "Double-materiality matrix" : single ? "Financial materiality matrix" : "Materiality matrix"} subtitle={`${scored.length} topics plotted · ${dbl ? "select a bubble to see what drives it" : "select a bubble for the detail"}`} accent="green" right={<button className="btn-outline" onClick={() => api.download(`/assessments/${a.id}/export.pdf`, `materiality-${a.fy}.pdf`)}><FileDown size={14}/> PDF</button>}>
          <div className="h-[430px]">
            <ResponsiveContainer>
              <ScatterChart margin={{ top: 10, right: 30, bottom: 30, left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb"/>
                {!dbl && !single && (t.x != null) && <ReferenceArea x1={xT} x2={5} y1={yT} y2={5} fill="#16a34a" fillOpacity={0.07}/>}
                <XAxis type="number" dataKey="px" domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 12 }} label={{ value: xLab, position: "insideBottom", offset: -18, fontSize: 12, fill: "#64748b" }}/>
                <YAxis type="number" dataKey="py" domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={{ fontSize: 12 }} label={{ value: yLab, angle: -90, position: "insideLeft", offset: 10, fontSize: 12, fill: "#64748b", style: { textAnchor: "middle" } }}/>
                <ZAxis range={[90, 90]}/>
                {!single && <ReferenceLine x={xT} stroke="#64748b" strokeDasharray="5 4"/>}
                {!single && <ReferenceLine y={yT} stroke="#64748b" strokeDasharray="5 4"/>}
                {single && <Scatter data={curve} line={{ stroke: "#16a34a", strokeWidth: 2, strokeDasharray: "5 4" }} shape={() => <g />} isAnimationActive={false} legendType="none"/>}
                <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ payload }) => {
            const p = payload?.[0]?.payload;
            if (!p)
                return null;
            return <BubbleTip p={p} code={codes[p.topic_id]} xLab={xLab} yLab={yLab}/>;
        }}/>
                <Scatter data={pts} onClick={(d) => pick((d?.payload ?? d))} shape={(p) => { const r = p.payload; return <CodedBubble cx={p.cx} cy={p.cy} row={r} code={codes[r.topic_id]} faded={!!focus && focus !== r.topic_id} focused={focus === r.topic_id}/>; }}/>
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>

        <div className="flex flex-col gap-5">
          {dbl && focusRow && <Drivers row={focusRow} code={codes[focusRow.topic_id]} iros={a.iros} impactCut={t.imp} finCut={t.fin} onExplain={() => setSel(focusRow)} onClose={() => setFocus(null)}/>}
          <ChartCard title="Thresholds" subtitle="Drag to see which topics become material. Saving applies it to the assessment." accent="amber">
            <div className="flex flex-col gap-4">
              {(single
            ? [["Financial score cut-off (magnitude × likelihood ÷ 5)", "fin"]]
            : dbl
                ? [["Impact materiality cut-off", "imp"], ["Financial materiality cut-off", "fin"]]
                : [["Stakeholder importance cut-off (Y)", "y"], ["Business importance cut-off (X)", "x"]]).map(([label, k]) => (<Field key={k} label={`${label}: ${t[k].toFixed(1)}`}>
                  <input type="range" min={1} max={5} step={0.1} disabled={!canEdit} value={t[k]} className="w-full accent-green-800" onChange={(e) => setThr({ ...thr, [k]: Number(e.target.value) })}/>
                </Field>))}
              {changed && canEdit && <div className="flex gap-2"><button className="btn-primary" onClick={() => (a.scoring_started ? setAskWhy(true) : saveThr.mutate(undefined))} disabled={saveThr.isPending}><Save size={14}/> Save cut-offs</button>
                <button className="btn-outline" onClick={() => setThr(initThr())}>Reset</button></div>}
              {!askWhy && <ErrorNote error={saveThr.error}/>}
              {askWhy && <CutoffReasonModal busy={saveThr.isPending} error={saveThr.error} onClose={() => setAskWhy(false)} onSave={(reason) => saveThr.mutate(reason)}/>}
            </div>
          </ChartCard>
          <ChartCard title={`Material topics (${mats.length})`} subtitle="These decide which KPIs are asked after publishing." accent="green">
            <div className="flex flex-wrap gap-2">{mats.map((r) => <Badge key={r.topic_id} tone={r.overridden ? "amber" : "green"}>{r.name}</Badge>)}{!mats.length && <span className="text-sm text-ink-soft">None yet.</span>}</div>
          </ChartCard>
        </div>
      </div>

      {dbl && a.iros.length > 0 && <IroOutcomeTable rows={res.rows} iros={a.iros} codes={codes} impactCut={t.imp} finCut={t.fin} onPick={(r) => { setFocus(r.topic_id); window.scrollTo({ top: 0, behavior: "smooth" }); }}/>}

      <div className="flex items-end justify-between" data-testid="results-table-heading"><div><h3 className="text-[15px] font-semibold tracking-tight text-stone-900">Topic results</h3><p className="text-xs text-stone-500">{res.rows.length} topics · select a row to see how it was scored</p></div></div>
      <div className="-mt-3 overflow-x-auto rounded-2xl border border-stone-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <table className="w-full">
          <thead className="bg-stone-50/80"><tr>{(single ? ["Topic", "Magnitude", "Likelihood", "Score", "Outcome", ""] : dbl ? ["Topic", "Impact", "Financial", "Perspective", "Stakeholders (impact / financial)", "Outcome", ""] : ["Topic", "Stakeholders (Y)", "Business (X)", "Priority", "Outcome", ""]).map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
          <tbody>
            {res.rows.map((r) => (<tr key={r.topic_id} className="cursor-pointer hover:bg-gray-50/70" onClick={() => setSel(r)}>
                <td className="td"><span className="flex flex-wrap items-center gap-2 font-medium"><span className="flex h-5 min-w-[1.6rem] items-center justify-center rounded-full bg-gray-100 px-1 text-[10px] font-semibold text-ink-soft">{codes[r.topic_id]}</span><ThemeDot theme={r.theme}/>{r.name}<GriTag family={r.family} gri={r.gri_no} esrsCode={r.esrs_code} families={r.families}/><SdgTags sdgs={r.sdgs}/></span></td>
                {single ? <>
                  <td className="td tabular-nums">{r.y?.toFixed(2) ?? "–"}</td><td className="td tabular-nums">{r.x?.toFixed(2) ?? "–"}</td><td className="td tabular-nums">{r.financial?.toFixed(2) ?? "–"}</td>
                </> : dbl ? <>
                  <td className="td tabular-nums">{r.impact?.toFixed(2) ?? "–"}</td><td className="td tabular-nums">{r.financial?.toFixed(2) ?? "–"}</td>
                  <td className="td capitalize">{r.perspective ?? "–"}</td><td className="td tabular-nums">{r.stakeholder_impact != null || r.stakeholder_financial != null ? `${r.stakeholder_impact?.toFixed(1) ?? "–"} / ${r.stakeholder_financial?.toFixed(1) ?? "–"}` : "–"}</td>
                </> : <>
                  <td className="td tabular-nums">{r.y?.toFixed(2) ?? "–"}</td><td className="td tabular-nums">{r.x?.toFixed(2) ?? "–"}</td>
                  <td className="td">{r.priority ? <Badge tone={r.priority === "High" ? "red" : r.priority === "Medium" ? "amber" : "gray"}>{r.priority}</Badge> : "–"}</td>
                </>}
                <td className="td">{!r.complete ? <Badge tone="gray">Not scored</Badge> : (<span className="flex flex-wrap items-center gap-1.5">
                    {r.overridden ? <Badge tone="amber">{r.material ? "Material" : "Not material"} · override</Badge> : r.material ? <Badge tone="green">Material</Badge> : <Badge tone="gray">Not material</Badge>}
                    {r.overridden && <span className="text-[11px] text-amber-700" title={r.override?.justification}>calculated: {r.calc_material ? "material" : "not material"}</span>}
                  </span>)}</td>
                <td className="td text-right text-xs text-blue-600">Explain</td>
              </tr>))}
          </tbody>
        </table>
      </div>
      {sel && <Explain row={res.rows.find((r) => r.topic_id === sel.topic_id) ?? sel} groups={a.groups} dbl={dbl} single={single} canEdit={canEdit} onClose={() => setSel(null)} onChanged={() => { reload(); }}/>}
    </div>);
}
/** Shows what the ledger will say BEFORE the override is saved (calculated -> final), and flags a missing justification. */
function OverridePreview({ calc, saved, mat, why }) {
    const lab = (b) => (b ? "Material" : "Not material");
    const differs = mat !== calc;
    const justified = why.trim().length > 0;
    const pending = !(saved !== null && saved === mat);
    return (<div className={`rounded-xl border-2 p-4 ${differs ? "border-amber-300 bg-amber-50" : "border-line bg-gray-50"}`}>
      <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-soft">{pending ? "If you apply this override" : "Current ledger entry"}</div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Badge tone={calc ? "green" : "gray"}>Calculated: {lab(calc)}</Badge><span>→</span>
        <Badge tone={differs ? "amber" : mat ? "green" : "gray"}>{lab(mat)}{differs ? " · override" : ""}</Badge>
      </div>
      <p className="mt-2 text-[13px] text-ink">
        {differs ? (justified ? "The ledger and report will show this topic as an override, with your justification." : "This changes the calculated result - a written justification is required before it can be saved.")
            : "Same as the calculated result - no override will be recorded."}
      </p>
    </div>);
}
function Explain({ row, groups, dbl, single, canEdit, onClose, onChanged }) {
    const [mat, setMat] = useState(row.override?.material ?? !row.calc_material);
    const [why, setWhy] = useState(row.override?.justification ?? "");
    const set = useMutation({ mutationFn: () => api.put(`/topics/${row.topic_id}`, { override: { material: mat, justification: why } }), onSuccess: () => { onChanged(); onClose(); } });
    const clear = useMutation({ mutationFn: () => api.put(`/topics/${row.topic_id}`, { override: null }), onSuccess: () => { onChanged(); onClose(); } });
    const d = row.detail;
    return (<Drawer title={<span className="flex flex-wrap items-center gap-2"><ThemeDot theme={row.theme}/>{row.name}<GriTag family={row.family} gri={row.gri_no} esrsCode={row.esrs_code} families={row.families}/><SdgTags sdgs={row.sdgs}/></span>} onClose={onClose}>
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap gap-2">
          {row.complete ? <Badge tone={row.material ? "green" : "gray"}>{row.material ? "Material" : "Not material"}</Badge> : <Badge tone="gray">Not scored</Badge>}
          <Badge tone="gray">Calculated: {row.calc_material ? "material" : "not material"}</Badge>
          {row.esrs.map((e) => <Badge key={e} tone="gray" tiny>{e}</Badge>)}
        </div>
        {single ? (<>
            <div className="grid grid-cols-3 gap-3"><KpiCard label="Magnitude" value={row.y?.toFixed(1) ?? "–"} icon={<Info size={16}/>} accent="amber"/><KpiCard label="Likelihood" value={row.x?.toFixed(1) ?? "–"} icon={<Info size={16}/>} accent="blue"/><KpiCard label="Score" value={row.financial?.toFixed(2) ?? "–"} icon={<Info size={16}/>} accent="green"/></div>
            <Trace steps={row.financial != null ? [{ label: "Financial score", formula: `magnitude × likelihood ÷ 5 (${row.y} × ${row.x} ÷ 5)`, value: row.financial, unit: "/ 5" }] : []}/>
          </>) : dbl ? (<>
            <div className="grid grid-cols-2 gap-3"><KpiCard label="Impact" value={row.impact?.toFixed(2) ?? "–"} icon={<Info size={16}/>} accent="red"/><KpiCard label="Financial" value={row.financial?.toFixed(2) ?? "–"} icon={<Info size={16}/>} accent="amber"/></div>
            {d.source === "top-down" ? <Hint>Top-down: scores were entered at topic level.</Hint> : (<Trace steps={d.iros.filter((i) => i.score != null).map((i, n) => ({ label: `IRO ${n + 1} · ${i.side}`, formula: i.rule, value: i.score, unit: "/ 5" }))}/>)}
            {d.iros.filter((i) => i.error).map((i) => <ErrorNote key={i.id} error={i.error}/>)}
            {(row.stakeholder_by_group ?? []).length > 0 && (<div><h4 className="mb-1 text-sm font-semibold">What stakeholders said</h4>
                <p className="mb-2 text-xs text-ink-soft">Evidence for your scores, not part of them. Each group is averaged first, then combined by its weight.</p>
                <div className="divide-y divide-line/70 rounded-lg border border-line text-sm">
                  {row.stakeholder_by_group.map((g) => {
                    const gr = groups.find((x) => x.id === g.group_id);
                    return (<div key={g.group_id} className="flex items-center gap-3 px-3 py-1.5"><span className="flex-1">{gr?.name ?? "Group"} <span className="text-xs text-ink-soft">{gr ? `${gr.weight}%` : ""}</span></span>
                      <span className="tabular-nums">impact {g.impact?.toFixed(1) ?? "–"}</span><span className="tabular-nums text-ink-soft">financial {g.financial?.toFixed(1) ?? "–"}</span></div>);
                })}
                  <div className="flex items-center gap-3 bg-gray-50 px-3 py-1.5 font-medium"><span className="flex-1">Combined</span><span className="tabular-nums">impact {row.stakeholder_impact?.toFixed(1) ?? "–"}</span><span className="tabular-nums">financial {row.stakeholder_financial?.toFixed(1) ?? "–"}</span></div>
                </div>
                {row.stakeholder_impact != null && row.impact != null && Math.abs(row.stakeholder_impact - row.impact) >= 1.5 && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-[13px] text-amber-800">Stakeholders see this impact very differently from your team ({row.stakeholder_impact.toFixed(1)} against {row.impact.toFixed(1)}). Review the score, or record why it stands.</p>}
              </div>)}
          </>) : (<>
            <div className="grid grid-cols-2 gap-3"><KpiCard label="Stakeholders (Y)" value={row.y?.toFixed(2) ?? "–"} icon={<Info size={16}/>} accent="blue"/><KpiCard label="Business (X)" value={row.x?.toFixed(2) ?? "–"} icon={<Info size={16}/>} accent="green"/></div>
            <div><h4 className="mb-2 text-sm font-semibold">By stakeholder group</h4>
              <Trace steps={Object.entries(d.stakeholder_groups).map(([g, v]) => ({ label: `Group ${g.slice(0, 6)}`, formula: "mean of responses", value: v, unit: "/ 5" }))}/></div>
            <div><h4 className="mb-2 text-sm font-semibold">By business criterion</h4>
              <Trace steps={Object.entries(d.criteria).map(([c, v]) => ({ label: c, formula: "mean of scores", value: v, unit: "/ 5" }))}/></div>
          </>)}
        <OverridePreview calc={row.calc_material} saved={row.override ? row.override.material : null} mat={mat} why={why}/>
        <div className="rounded-xl border border-line p-4">
          <h4 className="font-semibold">Judgement override</h4>
          <p className="mb-3 text-sm text-ink-soft">Use when expert judgement or regulation differs from the calculation. A written justification is required and appears in the report.</p>
          <div className="flex flex-col gap-3">
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" className="accent-green-800" disabled={!canEdit} checked={mat} onChange={() => setMat(true)}/> Treat as material</label>
              <label className="flex items-center gap-2"><input type="radio" className="accent-green-800" disabled={!canEdit} checked={!mat} onChange={() => setMat(false)}/> Treat as not material</label>
            </div>
            <textarea className="input" rows={3} disabled={!canEdit} placeholder="Justification (required)" value={why} onChange={(e) => setWhy(e.target.value)}/>
            <ErrorNote error={set.error ?? clear.error}/>
            {canEdit && <div className="flex gap-2"><button className="btn-primary" disabled={!why.trim() || set.isPending} onClick={() => set.mutate()}>Apply override</button>
              {row.override && <button className="btn-outline" onClick={() => clear.mutate()}>Remove override</button>}</div>}
            {row.override && <p className="text-xs text-ink-soft">Set by {row.override.by}</p>}
          </div>
        </div>
      </div>
    </Drawer>);
}
export { Download };
