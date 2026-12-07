import { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Sparkles, XCircle } from "lucide-react";
import { Badge, ChartCard } from "../../ui";
import { THEME_COLOR } from "../shared";
/* Shared pieces for the double-materiality results: coded bubbles (E1, S2 ...), the "what drives this topic" panel
   and the IRO outcome table (type, value-chain stages, time horizon). */
const LETTER = { Environment: "E", Social: "S", Governance: "G", Economic: "Ec", Custom: "X" };
const THEME_ORDER = ["Environment", "Social", "Governance", "Economic", "Custom"];
export const STAGES = ["upstream", "own operations", "downstream"];
const STAGE_LABEL = { upstream: "Upstream", "own operations": "Own operations", downstream: "Downstream" };
const HORIZON = { short: { w: "34%", label: "Short term" }, medium: { w: "67%", label: "Medium term" }, long: { w: "100%", label: "Long term" } };
export const themeColor = (theme) => THEME_COLOR[theme ?? "Custom"] ?? THEME_COLOR.Custom;
/** Stable short code per topic (E1, E2, S1 ...): numbered inside its theme by GRI number, so a topic keeps its code when scores change. */
export function topicCodes(rows) {
    const out = {};
    for (const theme of THEME_ORDER) {
        rows.filter((r) => (r.theme ?? "Custom") === theme || (theme === "Custom" && !THEME_ORDER.includes(r.theme ?? "Custom")))
            .sort((a, b) => String(a.family ?? "zz").localeCompare(String(b.family ?? "zz"), undefined, { numeric: true }) || a.name.localeCompare(b.name))
            .forEach((r, i) => { out[r.topic_id] = `${LETTER[theme]}${i + 1}`; });
    }
    for (const r of rows)
        if (r.esrs_code)
            out[r.topic_id] = r.esrs_code; // an ESRS topic keeps its own code (E1, S2, G1)
    return out;
}
/** Bubble for the matrix: theme colour when material, hollow when not; amber ring = judgement override. */
export function BubbleTip({ p, code, xLab, yLab }) {
    const col = themeColor(p.theme);
    return (<div className="min-w-[200px] max-w-[260px] rounded-xl border border-stone-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur" data-testid="matrix-tooltip">
      <div className="flex items-center gap-2">
        {code && <span className="flex h-5 min-w-[1.6rem] items-center justify-center rounded-full px-1.5 font-mono text-[10px] font-bold text-white" style={{ background: col }}>{code}</span>}
        <span className="text-[13px] font-semibold leading-tight text-stone-900">{p.name}</span>
      </div>
      {p.theme && <div className="mt-1 text-[11px] text-stone-500">{p.theme}</div>}
      {xLab && p.px != null && <div className="mt-2 flex justify-between gap-4"><span className="text-stone-500">{xLab.split(" (")[0]}</span><span className="font-mono font-semibold tabular-nums text-stone-900">{p.px.toFixed(2)}</span></div>}
      {yLab && p.py != null && <div className="flex justify-between gap-4"><span className="text-stone-500">{yLab.split(" (")[0]}</span><span className="font-mono font-semibold tabular-nums text-stone-900">{p.py.toFixed(2)}</span></div>}
      <div className="mt-2 flex items-center gap-1.5"><span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${p.material ? "bg-emerald-50 text-emerald-700" : "bg-stone-100 text-stone-600"}`}>{p.material ? "Material" : "Not material"}</span>{p.overridden && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">override</span>}</div>
    </div>);
}
export function CodedBubble({ cx, cy, row, code, faded, focused }) {
    const col = themeColor(row.theme);
    return (<g style={{ cursor: "pointer", opacity: faded ? 0.25 : 1, transition: "opacity .3s" }}>
      {focused && <circle cx={cx} cy={cy} r={19} fill="none" stroke={col} strokeWidth={2} strokeDasharray="4 3"><animateTransform attributeName="transform" type="rotate" from={`0 ${cx} ${cy}`} to={`360 ${cx} ${cy}`} dur="12s" repeatCount="indefinite"/></circle>}
      <circle cx={cx} cy={cy} r={13} fill={row.material ? col : "#fff"} stroke={row.overridden ? "#f59e0b" : row.material ? "#fff" : col} strokeWidth={row.overridden ? 3 : 2} style={{ transition: "fill .35s, stroke .35s" }}/>
      <text x={cx} y={cy + 3.5} textAnchor="middle" fontSize={code.length > 2 ? 9 : 10.5} fontWeight={600} fill={row.material ? "#fff" : "#334155"} style={{ pointerEvents: "none", transition: "fill .35s" }}>{code}</text>
    </g>);
}
export function CodeLegend({ rows, codes, focus, onPick }) {
    const sorted = [...rows].sort((a, b) => THEME_ORDER.indexOf(a.theme ?? "Custom") - THEME_ORDER.indexOf(b.theme ?? "Custom") || codes[a.topic_id].localeCompare(codes[b.topic_id], undefined, { numeric: true }));
    return (<div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-line pt-3">
      {sorted.map((r) => (<button key={r.topic_id} onClick={() => onPick(r)} title={r.complete ? (r.material ? "Material" : "Not material") : "Not scored yet"} className={`flex items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2 text-xs transition ${focus === r.topic_id ? "bg-gray-100 ring-1 ring-line" : "hover:bg-gray-50"} ${r.complete ? "" : "opacity-50"}`}>
          <span className="flex h-5 min-w-[1.6rem] items-center justify-center rounded-full px-1 text-[10px] font-semibold" style={r.material ? { background: themeColor(r.theme), color: "#fff" } : { border: `1.5px solid ${themeColor(r.theme)}`, color: "#334155" }}>{codes[r.topic_id]}</span>
          <span className="text-ink">{r.name}</span>
        </button>))}
      <span className="ml-auto flex items-center gap-3 text-[11px] text-ink-soft"><span>Filled = material</span><span>Hollow = not material</span><span className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-full border-2 border-amber-500"/>override</span></span>
    </div>);
}
export function IroIcon({ kind, size = 16 }) {
    if (kind === "impact_pos")
        return <span title="Positive impact"><CheckCircle2 size={size} className="text-green-600"/></span>;
    if (kind === "impact_neg")
        return <span title="Negative impact"><XCircle size={size} className="text-red-600"/></span>;
    if (kind === "risk")
        return <span title="Risk"><AlertCircle size={size} className="text-slate-800"/></span>;
    return <span title="Opportunity"><Sparkles size={size} className="text-blue-600"/></span>;
}
/** Bar that grows from zero when it appears (and animates when the value changes). */
function GrowBar({ value, color, cut }) {
    const [w, setW] = useState(0);
    useEffect(() => { const t = setTimeout(() => setW(Math.max(0, Math.min(5, value)) / 5), 30); return () => clearTimeout(t); }, [value]);
    return (<div className="relative h-2.5 w-full rounded-full bg-gray-100">
      <div className="h-full rounded-full" style={{ width: `${w * 100}%`, background: color, transition: "width .6s cubic-bezier(.2,.8,.2,1)" }}/>
      <div className="absolute -top-1 h-[18px] w-px bg-slate-500" style={{ left: `${(cut / 5) * 100}%` }} title={`Cut-off ${cut.toFixed(1)}`}/>
    </div>);
}
function scoredIros(row, iros) {
    const det = Object.fromEntries((row.detail?.iros ?? []).map((d) => [d.id, d]));
    return iros.filter((i) => i.topic_id === row.topic_id).map((i) => ({ ...i, score: det[i.id]?.score ?? null, rule: det[i.id]?.rule }));
}
/** Opens when a bubble is clicked: which impact / risk / opportunity put the topic where it is. */
export function Drivers({ row, code, iros, impactCut, finCut, onExplain, onClose }) {
    const items = scoredIros(row, iros);
    const sides = [
        { key: "impact", label: "Impact on people and environment", cut: impactCut, total: row.impact, list: items.filter((i) => i.kind.startsWith("impact")), stake: row.stakeholder_impact, none: row.confirmed_none?.includes("impact") },
        { key: "financial", label: "Financial effect on the organisation", cut: finCut, total: row.financial, list: items.filter((i) => !i.kind.startsWith("impact")), stake: row.stakeholder_financial, none: row.confirmed_none?.includes("financial") },
    ];
    const col = themeColor(row.theme);
    return (<ChartCard title={<span className="flex items-center gap-2"><span className="flex h-6 min-w-[1.9rem] items-center justify-center rounded-full px-1 text-[11px] font-semibold text-white" style={{ background: col }}>{code}</span>{row.name}</span>} subtitle="What puts this topic where it is on the matrix" accent="blue" right={<button className="btn-outline px-3 py-1" onClick={onClose}>Close</button>}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          <Badge tone={row.material ? "green" : "gray"}>{row.material ? "Material" : "Not material"}{row.perspective ? ` · ${row.perspective === "both" ? "both sides" : row.perspective + " side"}` : ""}</Badge>
          {row.overridden && <Badge tone="amber">Judgement override</Badge>}
        </div>
        {sides.map((s) => {
            const top = s.list.reduce((m, i) => (i.score != null && (m == null || i.score > (m.score ?? 0)) ? i : m), null);
            return (<div key={s.key}>
              <div className="mb-1.5 flex items-baseline justify-between"><h4 className="text-sm font-semibold">{s.label}</h4><span className="text-sm tabular-nums">{s.total != null ? <><b>{s.total.toFixed(2)}</b> <span className="text-ink-soft">/ cut-off {s.cut.toFixed(1)}</span></> : <span className="text-ink-soft">{s.none ? "none found" : "not assessed"}</span>}</span></div>
              <div className="flex flex-col gap-2">
                {s.list.map((i) => (<div key={i.id} title={i.rule}>
                    <div className="mb-1 flex items-center gap-2 text-[13px]"><IroIcon kind={i.kind} size={15}/><span className="min-w-0 flex-1 truncate">{i.title || "(untitled)"}</span>
                      {top?.id === i.id && s.list.length > 1 && <span className="rounded bg-gray-100 px-1.5 text-[10px] text-ink-soft">decides the score</span>}
                      <span className="tabular-nums font-medium">{i.score != null ? i.score.toFixed(2) : "–"}</span></div>
                    <GrowBar value={i.score ?? 0} color={i.score != null && i.score >= s.cut ? col : "#cbd5e1"} cut={s.cut}/>
                  </div>))}
                {!s.list.length && <p className="text-[13px] text-ink-soft">{s.none ? "Your team considered this side and found nothing significant." : "Nothing recorded on this side yet."}</p>}
                {s.stake != null && <p className="text-xs text-blue-700">Stakeholders' view: {s.stake.toFixed(1)}{s.total != null && Math.abs(s.stake - s.total) >= 1.5 ? " - very different from your team's score" : ""}</p>}
              </div>
            </div>);
        })}
        <button className="btn-outline" onClick={onExplain}>Explain &amp; override</button>
      </div>
    </ChartCard>);
}
/** One row per impact, risk and opportunity: type, where in the value chain it arises, when, and its score. */
export function IroOutcomeTable({ rows, iros, codes, impactCut, finCut, onPick }) {
    const anyMaterial = rows.some((r) => r.material);
    const [onlyMat, setOnlyMat] = useState(anyMaterial);
    const [kind, setKind] = useState("all");
    const shown = rows.filter((r) => (!onlyMat || r.material)).sort((a, b) => codes[a.topic_id].localeCompare(codes[b.topic_id], undefined, { numeric: true }));
    const match = (i) => kind === "all" || (kind === "impact" ? i.kind.startsWith("impact") : i.kind === kind);
    const groups = shown.map((r) => ({ r, items: scoredIros(r, iros).filter(match) })).filter((g) => g.items.length);
    const count = (f) => iros.filter((i) => shown.some((r) => r.topic_id === i.topic_id) && f(i)).length;
    const Pill = ({ k, label, n }) => (<button onClick={() => setKind(k)} className={`rounded-full border px-3 py-1 text-xs ${kind === k ? "border-brand bg-brand text-white" : "border-line bg-white hover:bg-gray-50"}`}>{label} <span className="opacity-75">{n}</span></button>);
    return (<div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3">
        <div><h3 className="text-[16px] font-semibold">Impacts, risks and opportunities across the value chain</h3><p className="text-xs text-ink-soft">Where each one arises, when it is expected, and how it scored.</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Pill k="all" label="All" n={count(() => true)}/><Pill k="impact" label="Impacts" n={count((i) => i.kind.startsWith("impact"))}/><Pill k="risk" label="Risks" n={count((i) => i.kind === "risk")}/><Pill k="opportunity" label="Opportunities" n={count((i) => i.kind === "opportunity")}/>
          <label className="ml-2 flex items-center gap-1.5 text-xs text-ink-soft"><input type="checkbox" className="accent-green-800" checked={onlyMat} onChange={(e) => setOnlyMat(e.target.checked)}/>Material topics only</label>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] table-fixed">
          <thead><tr>
            <th className="th w-[210px]">Topic</th><th className="th w-8"/><th className="th">Impact, risk or opportunity</th>
            {STAGES.map((s) => <th key={s} className="th w-[112px] whitespace-normal px-1 text-center leading-tight">{STAGE_LABEL[s]}</th>)}
            <th className="th w-[120px]">Time horizon</th><th className="th w-[70px] text-right">Score</th>
          </tr></thead>
          <tbody>
            {groups.map(({ r, items }) => items.map((i, n) => {
            const col = themeColor(r.theme);
            const locs = i.locations?.length ? i.locations : [i.location ?? "own operations"];
            const cut = i.kind.startsWith("impact") ? impactCut : finCut;
            const hz = HORIZON[i.horizon ?? ""];
            return (<tr key={i.id} className={n === 0 ? "border-t-2 border-line" : ""}>
                  {n === 0 && <td className="td cursor-pointer whitespace-normal align-top hover:bg-gray-50" rowSpan={items.length} onClick={() => onPick(r)}>
                    <span className="flex items-start gap-2"><span className="mt-0.5 flex h-5 min-w-[1.6rem] shrink-0 items-center justify-center rounded-full px-1 text-[10px] font-semibold" style={r.material ? { background: col, color: "#fff" } : { border: `1.5px solid ${col}`, color: "#334155" }}>{codes[r.topic_id]}</span>
                      <span className="font-medium leading-snug">{r.name}</span></span></td>}
                  <td className="td px-1"><IroIcon kind={i.kind}/></td>
                  <td className="td whitespace-normal text-[13px]">{i.title || "(untitled)"}{i.human_rights && <span className="ml-1.5 rounded bg-purple-50 px-1.5 text-[10px] text-purple-700">human rights</span>}{i.nature === "potential" && i.kind.startsWith("impact") && <span className="ml-1.5 rounded bg-gray-100 px-1.5 text-[10px] text-ink-soft">potential</span>}</td>
                  {STAGES.map((s, k) => {
                    const on = locs.includes(s), prev = k > 0 && locs.includes(STAGES[k - 1]), next = k < 2 && locs.includes(STAGES[k + 1]);
                    return <td key={s} className="td px-0"><div className="h-3" style={on ? { background: col, opacity: 0.8, borderRadius: `${prev ? 0 : 999}px ${next ? 0 : 999}px ${next ? 0 : 999}px ${prev ? 0 : 999}px`, marginLeft: prev ? 0 : 8, marginRight: next ? 0 : 8 } : undefined} title={on ? STAGE_LABEL[s] : undefined}/></td>;
                })}
                  <td className="td">{hz ? <div title={hz.label}><div className="h-2 rounded-full bg-gray-100"><div className="h-full rounded-full bg-slate-500" style={{ width: hz.w }}/></div><div className="mt-0.5 text-[10.5px] text-ink-soft">{hz.label}</div></div> : <span className="text-xs text-ink-soft">–</span>}</td>
                  <td className="td text-right tabular-nums"><span className={i.score != null && i.score >= cut ? "font-semibold text-green-700" : "text-ink"} title={i.rule}>{i.score != null ? i.score.toFixed(2) : "–"}</span></td>
                </tr>);
        }))}
            {!groups.length && <tr><td className="td text-sm text-ink-soft" colSpan={8}>Nothing to show for this filter.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-4 border-t border-line px-5 py-2.5 text-[11.5px] text-ink-soft">
        <span className="flex items-center gap-1"><IroIcon kind="impact_pos" size={13}/> Positive impact</span><span className="flex items-center gap-1"><IroIcon kind="impact_neg" size={13}/> Negative impact</span>
        <span className="flex items-center gap-1"><IroIcon kind="risk" size={13}/> Risk</span><span className="flex items-center gap-1"><IroIcon kind="opportunity" size={13}/> Opportunity</span>
        <span>Green score = at or above its cut-off</span>
      </div>
    </div>);
}
