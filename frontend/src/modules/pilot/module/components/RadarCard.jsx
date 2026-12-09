/** Radar of the comparable KPIs. Each axis is scaled between the companies shown: 100 = best of them, 0 = worst. */
import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";
import { scoreOn, valueOf } from "../lib/scores";
import { OWN_COLOUR, PEER_COLOURS } from "../lib/palette";
import { ChartCard } from "../../ui";
import { num } from "../pages/Peers";
const DEFAULT_SHOWN = 6;
const MAX_SHOWN = 8;
// Hovering a company fades the others; the polygons ease between states instead of jumping.
const CSS = `
.radar-wrap .recharts-radar-polygon { transition: fill-opacity .3s ease, stroke-opacity .3s ease, stroke-width .3s ease; }
.radar-wrap .recharts-radar-dots circle { transition: opacity .3s ease; }
@keyframes radar-chip-in { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: none; } }
.radar-chip { animation: radar-chip-in .35s ease both; }
@media (prefers-reduced-motion: reduce) { .radar-chip { animation: none; } .radar-wrap * { transition: none !important; } }
`;
function RadarTip({ active, payload, label, hot }) {
    if (!active || !payload?.length)
        return null;
    const row = payload[0].payload;
    const list = [...payload].sort((a, b) => b.value - a.value);
    return (<div className="min-w-[190px] rounded-xl border border-line bg-white px-3.5 py-3 text-[12.5px] shadow-lg">
      <div className="mb-2 font-semibold text-ink">{label}</div>
      <div className="space-y-1.5">
        {list.map((p) => (<div key={p.name} className={`flex items-center gap-2 ${hot && hot !== p.name ? "opacity-50" : ""}`}>
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }}/>
            <span className="flex-1 truncate text-ink">{p.name}</span>
            <span className="tabular-nums text-ink-soft">{num(row.raw[p.name])} {row.unit}</span>
            <span className="w-8 text-right font-semibold tabular-nums text-ink">{p.value}</span>
          </div>))}
      </div>
      <div className="mt-2 border-t border-line pt-1.5 text-[11px] text-ink-soft">Score 0 to 100 among the companies shown</div>
    </div>);
}
/** Axis label; labels in the lower half sit a little further out so the shapes never touch them. */
function AxisLabel(props) {
    const { x = 0, y = 0, cy = 0, textAnchor = "middle", payload } = props;
    const below = Math.max(0, Math.min(1, (y - cy) / 120)); // 0 at the middle height, 1 at the bottom
    return <text x={x} y={y + below * 16} textAnchor={textAnchor} fontSize={12} fill="#334155">{payload?.value}</text>;
}
export function RadarCard({ d }) {
    const own = d.companies.find((c) => c.own);
    const peers = d.companies.filter((c) => !c.own);
    const [off, setOff] = useState([]); // peers switched off
    const [picked, setPicked] = useState(null); // null = the first six available
    const [hot, setHot] = useState(null); // company being pointed at
    const shown = [...(own ? [own] : []), ...peers.filter((c) => !off.includes(c.id))];
    // Only metrics every company shown has a usable value for are offered: a metric nobody can be scored on is not listed at all.
    const usable = d.kpis.filter((k) => k.ranked && k.better && shown.every((c) => valueOf(c, k) !== null));
    const active = (picked ?? usable.slice(0, DEFAULT_SHOWN).map((k) => k.id)).filter((id) => usable.some((k) => k.id === id)).slice(0, MAX_SHOWN);
    const { rows, colours } = useMemo(() => {
        const colours = {};
        shown.forEach((c, i) => { colours[c.name] = c.own ? OWN_COLOUR : PEER_COLOURS[(i - (own ? 1 : 0)) % PEER_COLOURS.length]; });
        const rows = usable.filter((k) => active.includes(k.id)).map((k) => {
            const row = { metric: k.label, unit: k.unit, raw: {} };
            shown.forEach((c) => {
                row.raw[c.name] = valueOf(c, k);
                row[c.name] = scoreOn(k, c, shown) ?? 0;
            });
            return row;
        });
        return { rows, colours };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [d, off, picked]);
    if (!own || !d.own_has_data || peers.length === 0)
        return null;
    const toggleMetric = (id) => setPicked(active.includes(id) ? active.filter((x) => x !== id) : active.length < MAX_SHOWN ? [...active, id] : active);
    const full = active.length >= MAX_SHOWN;
    const dim = (name) => hot !== null && hot !== name;
    return (<ChartCard title="Benchmarking radar" accent="purple" subtitle="Each axis is scaled between the companies shown: 100 is the best of them, 0 the worst. Lower-is-better KPIs are flipped, so further out is always better.">
      <style>{CSS}</style>
      <div className="radar-wrap grid gap-6 lg:grid-cols-[280px_1fr_190px]">
        <div className="space-y-5 text-[13px]">
          <div>
            <div className="kpi-label mb-2">Metrics: {active.length} shown, 3 to {MAX_SHOWN}</div>
            <div className="flex flex-wrap gap-1.5">
              {usable.map((k, i) => {
            const on = active.includes(k.id);
            const blocked = !on && full;
            return (<button type="button" key={k.id} disabled={blocked} onClick={() => toggleMetric(k.id)} aria-pressed={on} style={{ animationDelay: `${i * 25}ms` }} title={blocked ? `Deselect one first (at most ${MAX_SHOWN})` : k.formula ?? k.label} className={`radar-chip rounded-full border px-3 py-1 text-[12px] transition-all duration-200 disabled:cursor-not-allowed disabled:opacity-40 ${on ? "border-brand bg-brand text-white shadow-sm" : "border-line bg-white text-ink hover:border-brand/50 hover:bg-brand-50"}`}>
                    {k.label}
                  </button>);
        })}
            </div>
          </div>
        </div>
        {rows.length < 3 ? (<div className="flex min-h-[260px] items-center justify-center gap-2 text-sm text-ink-soft"><Info size={15}/> {usable.length < 3 ? "Fewer than three KPIs have a usable value for every company shown." : "Pick at least three metrics."}</div>) : (<div className="h-[380px]">
            <ResponsiveContainer>
              <RadarChart data={rows} outerRadius="64%" margin={{ top: 10, right: 30, bottom: 10, left: 30 }}>
                <PolarGrid gridType="polygon" stroke="#e2e8f0"/>
                <PolarAngleAxis dataKey="metric" tick={<AxisLabel />}/>
                <PolarRadiusAxis angle={90} domain={[0, 100]} tick={false} tickCount={5} axisLine={false}/>
                {shown.map((c, i) => (<Radar key={c.id} name={c.name} dataKey={c.name} stroke={colours[c.name]} fill={colours[c.name]} fillOpacity={dim(c.name) ? 0.03 : c.own ? 0.3 : 0.12} strokeOpacity={dim(c.name) ? 0.25 : 1} strokeWidth={1} dot={{ r: c.own ? 3.5 : 2.5, fill: colours[c.name], stroke: "#fff", strokeWidth: 1 }} animationBegin={i * 140} animationDuration={1000} animationEasing="ease-out"/>))}
                <Tooltip content={<RadarTip hot={hot}/>} cursor={false}/>
              </RadarChart>
            </ResponsiveContainer>
          </div>)}
        <div className="text-[13px] lg:border-l lg:border-line lg:pl-5">
            <div className="kpi-label mb-2">Companies</div>
            <div className="space-y-1">
              <div onMouseEnter={() => setHot(own.name)} onMouseLeave={() => setHot(null)} className="flex items-center gap-2 rounded-lg px-2 py-1.5 transition hover:bg-gray-50">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: OWN_COLOUR }}/><b>{own.name}</b><span className="text-ink-soft">(you)</span>
              </div>
              {peers.map((c) => (<label key={c.id} onMouseEnter={() => setHot(c.name)} onMouseLeave={() => setHot(null)} className={`flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 transition hover:bg-gray-50 ${off.includes(c.id) ? "opacity-50" : ""}`}>
                  <input type="checkbox" className="accent-[#14532d]" checked={!off.includes(c.id)} onChange={() => setOff(off.includes(c.id) ? off.filter((x) => x !== c.id) : [...off, c.id])}/>
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: colours[c.name] ?? "#cbd5e1" }}/>{c.name}
                </label>))}
            </div>
        </div>
      </div>
    </ChartCard>);
}
