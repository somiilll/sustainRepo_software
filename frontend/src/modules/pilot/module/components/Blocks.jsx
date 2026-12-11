/** Answer blocks: text, KPI tiles, table and charts. Every figure shown here was checked by the backend. */
import { useMemo, useState } from "react";
import { Hash } from "lucide-react";
import { NameTick } from "./NameTick";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, } from "recharts";
import { ChartCard, KpiCard, LegendRow, Segmented } from "../../ui";
const SERIES = ["#10b981", "#3b82f6", "#8b5cf6", "#f59e0b", "#334155", "#0d9488"];
const KPI_ACCENTS = ["green", "blue", "purple", "amber"];
const CITE = {
    verified: "border-green-200 bg-mint text-green-800 hover:bg-green-200",
    not_checked: "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100",
    unverified: "border-red-200 bg-red-50 text-red-700 hover:bg-red-100",
};
/** "55,13,044" -> 5513044, "(40)" -> -40, "89.8%" -> 89.8. NaN when the text is not one number. */
export function parseNum(text) {
    const t = text.trim();
    const neg = /^\(.*\)$/.test(t) || /^[-–]/.test(t);
    const m = t.replace(/[(),₹$%\s]/g, "").replace(/^[-–+]/, "");
    if (!/^\d+(\.\d+)?$/.test(m))
        return NaN;
    return (neg ? -1 : 1) * Number(m);
}
const tick = (v) => v.toLocaleString("en-IN", { maximumFractionDigits: 2 });
export function Cite({ n, sources, onPick, active }) {
    const s = sources[n - 1];
    if (!s)
        return null;
    const where = s.kind === "record" ? "SustainRepo data" : `${s.doc_title}, page ${s.page}`;
    return (<button onClick={() => onPick(n)} title={`Source ${n}: ${where}`} className={`mx-0.5 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded border px-1 align-[2px] text-[10.5px] font-semibold leading-none transition ${CITE[s.status]} ${active ? "ring-2 ring-brand/40" : ""}`}>
      {n}
    </button>);
}
/** Text with [1] style marks turned into clickable source chips. */
export function Cited({ text, sources, onPick, active }) {
    const parts = text.split(/(\[\d+\])/g);
    return (<>
      {parts.map((p, i) => {
            const m = /^\[(\d+)\]$/.exec(p);
            return m ? <Cite key={i} n={Number(m[1])} sources={sources} onPick={onPick} active={active === Number(m[1])}/> : <span key={i}>{p}</span>;
        })}
    </>);
}
function Refs({ block, sources, onPick, active }) {
    if (!block.sources.length)
        return null;
    return (<span className="inline-flex items-center gap-0.5 text-[11.5px] text-ink-soft">
      Sources {block.sources.map((n) => <Cite key={n} n={n} sources={sources} onPick={onPick} active={active === n}/>)}
    </span>);
}
function DataTable({ block }) {
    const numeric = block.columns.map((_, c) => c > 0 && block.rows.every((r) => !r[c] || !Number.isNaN(parseNum(r[c])) || /^[-–]+$/.test(r[c].trim())));
    return (<div className="overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-sm">
        {block.columns.length > 0 && (<thead className="bg-gray-50">
            <tr>{block.columns.map((c, i) => <th key={i} className={`th ${numeric[i] ? "text-right" : ""}`}>{c}</th>)}</tr>
          </thead>)}
        <tbody>
          {block.rows.map((r, i) => (<tr key={i}>
              {r.map((v, c) => <td key={c} className={`td whitespace-normal ${numeric[c] ? "text-right tabular-nums" : ""} ${c === 0 ? "font-medium" : ""}`}>{v}</td>)}
            </tr>))}
        </tbody>
      </table>
    </div>);
}
function chartData(block) {
    const series = block.columns.slice(1);
    if (!series.length || !block.rows.length)
        return null;
    const data = block.rows.map((r) => {
        const row = { name: r[0] };
        series.forEach((s, i) => { row[s] = (r[i + 1] ?? "") === "" ? null : parseNum(r[i + 1]); });
        return row;
    });
    return data.every((d) => series.every((s) => d[s] === null || !Number.isNaN(d[s]))) && series.some((s) => data.some((d) => d[s] !== null)) ? { data, series } : null;
}
const VIEW_LABEL = { combo: "Two axes", bar: "Bar", line: "Line", donut: "Donut", table: "Table" };
const VIEW_ACCENT = { combo: "green", bar: "green", line: "blue", donut: "purple", table: "slate" };
const PERIOD = /^(fy|cy|q[1-4]|h[12])?\s*'?\d{2,4}([-/]\d{2,4})?$|^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i;
/** Which views a block of figures can be shown in, and which one to open with. */
export function viewsFor(block) {
    const cd = chartData(block);
    if (!cd || cd.data.length < 2 && cd.series.length < 2)
        return { views: ["table"], initial: "table" };
    if (block.type === "combo" && cd.series.length === 2)
        return { views: ["combo", "table"], initial: "combo" };
    const views = ["bar"];
    if (cd.data.length >= 3)
        views.push("line");
    const positive = cd.data.every((d) => d[cd.series[0]] > 0 && d[cd.series[0]] !== null);
    if (cd.series.length === 1 && cd.data.length >= 2 && cd.data.length <= 8 && positive)
        views.push("donut");
    views.push("table");
    let initial = block.type === "table" ? "bar" : block.type;
    if (block.type === "table" && cd.data.length >= 3 && cd.data.every((d) => PERIOD.test(String(d.name).trim())))
        initial = "line";
    if (block.type === "table" && cd.data.length > 12)
        initial = "table"; // too many lines to read as a chart
    return { views, initial: views.includes(initial) ? initial : views[0] };
}
/** X labels for many points: turned so every label stays readable instead of being dropped. */
function AngledTick({ x, y, payload }) {
    const text = String(payload.value);
    return (<g transform={`translate(${x},${y})`}><title>{text}</title><text transform="rotate(-40)" textAnchor="end" dy={10} fontSize={11} fill="#64748b">{text.length > 16 ? `${text.slice(0, 15)}…` : text}</text></g>);
}
function Chart({ block, kind }) {
    const cd = useMemo(() => chartData(block), [block]);
    if (!cd)
        return <DataTable block={block}/>; // values that are not plain numbers are shown as printed
    const { data, series } = cd;
    if (kind === "donut") {
        const key = series[0];
        const total = data.reduce((a, d) => a + d[key], 0);
        return (<div className="grid items-center gap-4 sm:grid-cols-[220px_1fr]">
        <div className="relative h-[200px]">
          <ResponsiveContainer minWidth={0} initialDimension={{ width: 640, height: 260 }}>
            <PieChart>
              <Pie isAnimationActive={false} data={data} dataKey={key} nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={2} stroke="none">
                {data.map((_, i) => <Cell key={i} fill={SERIES[i % SERIES.length]}/>)}
              </Pie>
              <Tooltip formatter={(v) => tick(v)}/>
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="space-y-1.5">
          {data.map((d, i) => (<LegendRow key={i} color={SERIES[i % SERIES.length]} label={String(d.name)} value={`${block.rows[i][1]}${total ? ` · ${((d[key] / total) * 100).toFixed(1)}%` : ""}`}/>))}
        </div>
      </div>);
    }
    const common = { data, margin: { top: 8, right: 12, left: 8, bottom: 0 } };
    const axes = (<>
      <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e5e7eb"/>
      <XAxis dataKey="name" tick={data.length > 8 ? <AngledTick/> : <NameTick max={data.length > 6 ? 9 : data.length > 4 ? 13 : 18} maxLines={3}/>} tickLine={false} axisLine={{ stroke: "#e5e7eb" }} interval={0} height={data.length > 8 ? 84 : 64}/>
      <YAxis tick={{ fontSize: 12, fill: "#64748b" }} tickLine={false} axisLine={false} tickFormatter={tick} width={70}/>
      <Tooltip formatter={(v) => tick(v)} cursor={{ fill: "rgba(16,185,129,.06)" }}/>
      {series.length > 1 && <Legend iconType="circle" wrapperStyle={{ fontSize: 12.5, paddingTop: 6 }}/>}
    </>);
    if (kind === "combo") {
        const [left, right] = series;
        return (<div className="h-[280px]">
        <ResponsiveContainer minWidth={0} initialDimension={{ width: 640, height: 260 }}>
          <ComposedChart {...common} margin={{ top: 8, right: 8, left: 8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e5e7eb"/>
            <XAxis dataKey="name" tick={data.length > 8 ? <AngledTick/> : <NameTick max={data.length > 6 ? 9 : 13} maxLines={3}/>} tickLine={false} axisLine={{ stroke: "#e5e7eb" }} interval={0} height={data.length > 8 ? 84 : 64}/>
            <YAxis yAxisId="left" tick={{ fontSize: 12, fill: SERIES[0] }} tickLine={false} axisLine={false} tickFormatter={tick} width={70}/>
            <YAxis yAxisId="right" orientation="right" tick={{ fontSize: 12, fill: SERIES[1] }} tickLine={false} axisLine={false} tickFormatter={tick} width={70}/>
            <Tooltip formatter={(v) => tick(v)} cursor={{ fill: "rgba(16,185,129,.06)" }}/>
            <Legend iconType="circle" wrapperStyle={{ fontSize: 12.5, paddingTop: 6 }}/>
            <Bar isAnimationActive={false} yAxisId="left" dataKey={left} fill={SERIES[0]} radius={[5, 5, 0, 0]} maxBarSize={46}/>
            <Line isAnimationActive={false} yAxisId="right" type="monotone" dataKey={right} stroke={SERIES[1]} strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false}/>
          </ComposedChart>
        </ResponsiveContainer>
      </div>);
    }
    return (<div className="h-[260px]">
      <ResponsiveContainer minWidth={0} initialDimension={{ width: 640, height: 260 }}>
        {kind === "line" ? (<LineChart {...common}>
            {axes}
            {series.map((s, i) => <Line isAnimationActive={false} key={s} type="monotone" dataKey={s} stroke={SERIES[i % SERIES.length]} strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false}/>)}
          </LineChart>) : (<BarChart {...common} barCategoryGap="28%">
            {axes}
            {series.map((s, i) => <Bar isAnimationActive={false} key={s} dataKey={s} fill={SERIES[i % SERIES.length]} stackId={block.stacked ? "a" : undefined} radius={block.stacked ? 0 : [5, 5, 0, 0]} maxBarSize={46}/>)}
          </BarChart>)}
      </ResponsiveContainer>
    </div>);
}
export function BlockView({ block, sources, onPick, active }) {
    const refs = <Refs block={block} sources={sources} onPick={onPick} active={active}/>;
    if (block.type === "text") {
        return (<div>
        {block.title && <h4 className="mb-1 text-[14px] font-semibold text-ink">{block.title}</h4>}
        <p className="text-[14px] leading-relaxed text-ink"><Cited text={block.text} sources={sources} onPick={onPick} active={active}/></p>
      </div>);
    }
    if (block.type === "kpi") {
        return (<div>
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Math.min(block.rows.length, 4)}, minmax(0, 1fr))` }}>
          {block.rows.map((r, i) => (<KpiCard key={i} label={r[0]} value={r[1]} unit={r[2]} icon={<Hash size={17}/>} accent={KPI_ACCENTS[i % KPI_ACCENTS.length]}/>))}
        </div>
        <div className="mt-2 flex items-center justify-between">{block.text ? <span className="text-[12.5px] text-ink-soft">{block.text}</span> : <span />}{refs}</div>
      </div>);
    }
    return <FigureBlock block={block} refs={refs}/>;
}
/** A table or chart block. Any block whose values are plain numbers can be switched between chart and table. */
function FigureBlock({ block, refs }) {
    const { views, initial } = viewsFor(block);
    const [view, setView] = useState(initial);
    return (<ChartCard title={block.title || "Figures"} subtitle={block.text || undefined} accent={VIEW_ACCENT[view]} right={<div className="flex shrink-0 flex-col items-end gap-2">
          {views.length > 1 && <Segmented options={views.map((v) => ({ value: v, label: VIEW_LABEL[v] }))} value={view} onChange={setView}/>}
          {refs}
        </div>}>
      {view === "table" ? <DataTable block={block}/> : <Chart block={block} kind={view}/>}
    </ChartCard>);
}
