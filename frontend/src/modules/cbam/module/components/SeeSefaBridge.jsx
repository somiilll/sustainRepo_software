import { ChartCard } from "../../ui";
import { fmt } from "../api";

const SEE_COLORS = ["#0f766e", "#14b8a6", "#5eead4", "#99f6e4"];
const SEFA_COLORS = ["#f59e0b", "#fbbf24", "#fcd34d", "#fde68a"];
const DARK = new Set(["#0f766e", "#d97706", "#5b8def"]);
const stepValue = (steps, start) => (steps ?? []).find((s) => s.label.startsWith(start))?.value ?? 0;

/** The parts of SEE and of SEFA, each in tCO2e per tonne, in the order they are added. */
export function bridgeParts(p) {
  const al = p.activity_level_t || 1;
  const precs = p.precursors ?? [];
  const indTotal = stepValue(p.see_steps, "Precursors indirect") / al;
  const indWeight = precs.reduce((a, x) => a + x.mass_t * (x.see_indirect_used || 0), 0);
  const see = [
    { name: "Process direct", v: stepValue(p.see_steps, "Attributed direct") / al, color: "#5b8def" },
    { name: "Process indirect", v: stepValue(p.see_steps, "Attributed indirect") / al, color: "#b9d3fb" },
    ...precs.map((x, i) => ({ name: x.name, color: SEE_COLORS[i % SEE_COLORS.length],
      v: (x.mass_t * (x.see_direct_used || 0)) / al + (indWeight ? (indTotal * x.mass_t * (x.see_indirect_used || 0)) / indWeight : 0) })),
  ];
  const sefa = [
    { name: "Free allocation of the process", v: stepValue(p.sefa_steps, "Process SFA"), color: "#d97706" },
    ...precs.map((x, i) => ({ name: x.name, color: SEFA_COLORS[i % SEFA_COLORS.length], v: ((x.mass_t || 0) / al) * (x.sefa_used || 0) })),
  ];
  return { see: see.filter((s) => s.v > 1e-6), sefa: sefa.filter((s) => s.v > 1e-6) };
}

function Bar({ parts, max, total, tid }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-9 flex-1 overflow-hidden rounded-lg bg-slate-100" data-testid={tid}>
        {parts.map((s) => {
          const w = (s.v / max) * 100;
          return <div key={s.name} className={`flex items-center justify-center overflow-hidden text-[11px] font-medium ${DARK.has(s.color) ? "text-white" : "text-slate-800"}`} style={{ width: `${w}%`, background: s.color }} title={`${s.name}: ${fmt.n(s.v, 3)} tCO₂e/t`}>{w > 9 ? fmt.n(s.v, 2) : ""}</div>;
        })}
      </div>
      <span className="w-20 shrink-0 text-right text-sm font-semibold tabular-nums">{fmt.n(total, 3)}</span>
    </div>
  );
}

function Legend({ parts, total, tid }) {
  return (
    <div className="space-y-1.5" data-testid={tid}>
      {parts.map((s) => (
        <div key={s.name} className="flex items-center gap-2 text-xs">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} />
          <span className="min-w-0 flex-1 truncate text-slate-700" title={s.name}>{s.name}</span>
          <span className="tabular-nums text-slate-900">{fmt.n(s.v, 3)}</span>
          <span className="w-10 text-right tabular-nums text-ink-soft">{total ? fmt.n((s.v / total) * 100, 0) : 0}%</span>
        </div>
      ))}
    </div>
  );
}

export function SeeSefaBridge({ p }) {
  const { see, sefa } = bridgeParts(p);
  const max = Math.max(p.see, p.sefa, 1e-9);
  const net = p.net_per_t ?? p.see - p.sefa;
  return (
    <ChartCard title="SEE and SEFA build-up" subtitle="tCO₂e per tonne. Both bars use the same scale." accent="teal">
      <div className="space-y-3" data-testid="buildup-bridge">
        <div><div className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-soft">SEE · embedded emissions</div><Bar parts={see} max={max} total={p.see} tid="buildup-see-bar" /></div>
        <div><div className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-soft">SEFA · free allocation</div><Bar parts={sefa} max={max} total={p.sefa} tid="buildup-sefa-bar" /></div>
        <div>
          <div className="mb-1 text-xs font-semibold uppercase tracking-wider text-ink-soft">Net · SEE minus SEFA</div>
          <div className="flex items-center gap-3">
            <div className="flex h-9 flex-1 rounded-lg bg-slate-100" data-testid="buildup-net-bar">
              <div className="flex items-center justify-center rounded-lg text-[11px] font-medium text-white" style={{ width: `${(Math.abs(net) / max) * 100}%`, minWidth: 4, background: net > 0 ? "#dc2626" : "#16a34a" }} />
            </div>
            <span className={`w-20 shrink-0 text-right text-sm font-semibold tabular-nums ${net > 0 ? "text-red-600" : "text-green-700"}`}>{fmt.n(net, 3)}</span>
          </div>
        </div>
        <div className="grid items-start gap-6 pt-2 md:grid-cols-2">
          <Legend parts={see} total={p.see} tid="buildup-see-legend" />
          <Legend parts={sefa} total={p.sefa} tid="buildup-sefa-legend" />
        </div>
      </div>
    </ChartCard>
  );
}
