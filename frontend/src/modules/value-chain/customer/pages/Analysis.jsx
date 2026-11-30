import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronRight, Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, Empty, Kpi, Select, cx } from "../../shared";
import { api } from "../api";
const STAGES = ["materials", "energy", "transport", "packaging", "waste"];
const STAGE_NAME = {
  materials: "Materials",
  energy: "Energy",
  transport: "Transport",
  packaging: "Packaging",
  waste: "Waste"
};
const STAGE_COLOR = {
  materials: "#166534",
  energy: "#d97706",
  transport: "#2563eb",
  packaging: "#7c3aed",
  waste: "#64748b"
};
const DIMS = [{
  id: "product",
  label: "Product",
  plural: "products"
}, {
  id: "item",
  label: "Item",
  plural: "items"
}, {
  id: "supplier",
  label: "Supplier",
  plural: "suppliers"
}, {
  id: "country",
  label: "Country",
  plural: "countries"
}, {
  id: "stage",
  label: "Life-cycle stage",
  plural: "stages"
}];
const NEXT = {
  product: ["item", "supplier"],
  item: ["supplier", "product"],
  supplier: ["item", "product"],
  country: ["supplier", "item"],
  stage: ["item", "supplier"]
};
const PALETTE = ["#166534", "#2563eb", "#d97706", "#7c3aed"];
const fmt = (n, d = 1) => n == null || !isFinite(n) ? "–" : Number(n).toLocaleString(undefined, {
  maximumFractionDigits: d,
  minimumFractionDigits: 0
});
const cut = (s, n) => s.length > n ? s.slice(0, n - 1) + "…" : s;
const keyOf = (r, d) => d === "product" ? r.product_id : d === "item" ? r.item_id : d === "supplier" ? r.supplier_id : r.country;
const nameOf = (r, d) => d === "product" ? r.product : d === "item" ? r.item : d === "supplier" ? r.supplier : r.country || "Unknown";
const value = (r, stage) => stage ? r.stage_t[stage] || 0 : r.t;
function group(rows, d, stage) {
  const m = new Map();
  for (const r of rows) {
    if (d === "stage") continue;
    const k = keyOf(r, d);
    let g = m.get(k);
    if (!g) {
      g = {
        key: k,
        name: nameOf(r, d),
        sub: d === "item" ? r.part_number : d === "supplier" ? r.country : d === "product" ? String(r.year ?? "") : "",
        t: 0,
        stages: {},
        units: 0,
        okUnits: 0,
        measW: 0,
        gaps: 0,
        rows: []
      };
      m.set(k, g);
    }
    add(g, r, stage);
  }
  return [...m.values()];
}
function add(g, r, stage) {
  const v = value(r, stage);
  g.t += v;
  for (const s of STAGES) if (!stage || s === stage) g.stages[s] = (g.stages[s] || 0) + (r.stage_t[s] || 0);
  if (r.share_pct > 0) g.units += r.units;
  if (r.pcf_kg != null) {
    g.okUnits += r.units;
    g.measW += v * (r.measured_pct || 0);
  }
  if (r.gap) g.gaps += 1;
  g.rows.push(r);
}
function stageGroups(rows) {
  return STAGES.map(s => {
    const g = {
      key: s,
      name: STAGE_NAME[s],
      sub: "",
      t: 0,
      stages: {},
      units: 0,
      okUnits: 0,
      measW: 0,
      gaps: 0,
      rows: []
    };
    rows.forEach(r => {
      const v = r.stage_t[s] || 0;
      g.t += v;
      g.stages[s] = (g.stages[s] || 0) + v;
      if (r.pcf_kg != null) g.measW += v * (r.measured_pct || 0);
    });
    return g;
  }).filter(g => g.t > 0);
}
function applyFilters(rows, f) {
  return rows.filter(r => (!f.product || r.product_id === f.product) && (!f.item || r.item_id === f.item) && (!f.supplier || r.supplier_id === f.supplier) && (!f.country || r.country === f.country) && (!f.stage || (r.stage_t[f.stage] || 0) > 0 || r.gap));
}

/** Drill-down and compare views. They live as tabs on the dashboard and share its year filter. */
export function AnalysisView({
  tab,
  year,
  start
}) {
  const q = useQuery({
    queryKey: ["analysis", year],
    queryFn: () => api.get(`/customer/analysis${year ? `?year=${year}` : ""}`)
  });
  const rows = q.data?.rows || [];
  const startDim = DIMS.find(d => d.id === start)?.id || "product";
  if (!q.data) return <div className="text-slate-500">Loading...</div>;
  if (rows.length === 0) return <Empty title="No data yet">Add products and suppliers first.</Empty>;
  return tab === "drill" ? <Drill key={startDim} rows={rows} start={startDim} /> : <Compare rows={rows} />;
}

/* ------------------------------------------------------------------ drill down */
function Drill({
  rows,
  start
}) {
  const [dim, setDim] = useState(start);
  const [f, setF] = useState({});
  const [path, setPath] = useState([]);
  const [sort, setSort] = useState({
    col: "t",
    desc: true
  });
  const total = useMemo(() => rows.reduce((a, r) => a + r.t, 0), [rows]);
  const sel = useMemo(() => applyFilters(rows, f), [rows, f]);
  const groups = useMemo(() => dim === "stage" ? stageGroups(sel) : group(sel, dim, f.stage), [sel, dim, f.stage]);
  const all = groups.reduce((a, g) => {
    a.t += g.t;
    a.units += g.units;
    a.okUnits += g.okUnits;
    a.measW += g.measW;
    a.gaps += g.gaps;
    return a;
  }, {
    t: 0,
    units: 0,
    okUnits: 0,
    measW: 0,
    gaps: 0
  });
  const gapCount = sel.filter(r => r.gap).length;
  const cov = g => g.units ? g.okUnits / g.units * 100 : null;
  const meas = g => g.t ? g.measW / g.t : null;
  const metric = g => sort.col === "t" ? g.t : sort.col === "meas" ? meas(g) ?? -1 : sort.col === "cov" ? cov(g) ?? -1 : g.gaps;
  const sorted = [...groups].sort((a, b) => sort.desc ? metric(b) - metric(a) : metric(a) - metric(b));
  const max = Math.max(...groups.map(g => g.t), 1e-9);
  const dimInfo = DIMS.find(d => d.id === dim);
  const used = new Set(path.map(p => p.dim));
  const nextDim = from => NEXT[from].find(d => !used.has(d) && d !== from) || DIMS.map(d => d.id).find(d => d !== "stage" && !used.has(d) && d !== from) || null;
  const drill = g => {
    const nd = nextDim(dim);
    if (!nd) return;
    setF(x => ({
      ...x,
      [dim]: g.key
    }));
    setPath(p => [...p, {
      dim,
      key: g.key,
      name: g.name
    }]);
    setDim(nd);
  };
  const back = i => {
    const keep = path.slice(0, i);
    const nf = {};
    keep.forEach(p => nf[p.dim] = p.key);
    setF(nf);
    setDim(i < path.length ? path[i].dim : dim);
    setPath(keep);
  };
  const canDrill = !!nextDim(dim);
  const scopeLabel = path.length ? path.map(p => p.name).join(" › ") : "All purchased goods";
  const headers = [{
    col: "t",
    label: "tCO₂e"
  }, {
    col: "meas",
    label: "Measured"
  }, {
    col: "cov",
    label: "Coverage"
  }, {
    col: "gaps",
    label: "Gaps"
  }];
  const stageRows = STAGES.map(s => ({
    s,
    v: groups.reduce((a, g) => a + (g.stages[s] || 0), 0)
  })).filter(x => x.v > 0);
  const stageSum = stageRows.reduce((a, x) => a + x.v, 0);

  // Pareto over the current groups
  let cum = 0;
  const pareto = [...groups].sort((a, b) => b.t - a.t).filter(g => g.t > 0).slice(0, 15).map(g => {
    cum += g.t;
    return {
      name: g.name,
      t: g.t,
      cum: all.t ? cum / all.t * 100 : 0
    };
  });
  const n80 = (() => {
    let c = 0;
    const s = [...groups].sort((a, b) => b.t - a.t);
    for (let i = 0; i < s.length; i++) {
      c += s[i].t;
      if (all.t && c / all.t >= 0.8) return i + 1;
    }
    return s.length;
  })();
  return <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-white px-4 py-3 text-sm shadow-card">
        <button onClick={() => back(0)} className={cx("rounded-md px-2 py-1 font-medium", path.length ? "text-brand-700 hover:bg-slate-50" : "text-slate-900")}>All purchased goods</button>
        {path.map((p, i) => <span key={i} className="flex items-center gap-1.5">
            <ChevronRight size={14} className="text-slate-400" />
            <button onClick={() => back(i + 1)} className={cx("rounded-md px-2 py-1", i === path.length - 1 ? "font-semibold text-slate-900" : "font-medium text-brand-700 hover:bg-slate-50")}>
              <span className="text-xs font-normal text-slate-500">{DIMS.find(d => d.id === p.dim).label}: </span>{p.name}
            </button>
          </span>)}
        <span className="ml-auto flex items-center gap-2 text-xs text-slate-500">Group by
          <Select value={dim} onChange={e => setDim(e.target.value)} className="!w-40 !py-1">{DIMS.filter(d => !used.has(d.id)).map(d => <option key={d.id} value={d.id}>{d.label}</option>)}</Select>
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Emissions in view" value={fmt(all.t)} unit="tCO₂e" accent="#166534" hint={`${fmt(total ? all.t / total * 100 : 0, 1)}% of the total${f.stage ? ` · ${STAGE_NAME[f.stage]} only` : ""}`} />
        <Kpi label="Supply with approved data" value={fmt(cov(all), 0)} unit="%" accent={(cov(all) ?? 0) >= 80 ? "#16a34a" : "#d97706"} hint="Share of supplied units with an approved footprint" />
        <Kpi label="Measured data" value={fmt(meas(all), 0)} unit="%" accent="#2563eb" hint="Weighted by emissions" />
        <Kpi label="Open gaps" value={gapCount} accent={gapCount ? "#dc2626" : "#16a34a"} hint={`${n80} of ${groups.length} ${dimInfo.plural} make 80% of the emissions`} />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2" title={`By ${dimInfo.label.toLowerCase()}`} subtitle={`${scopeLabel} · ${groups.length} ${dimInfo.plural}${canDrill ? " · click a row to go deeper" : ""}`}>
          <div className="-mx-5 -mb-5 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="tbl-head">
                <tr>
                  <th className="pl-5">{dimInfo.label}</th>
                  {headers.slice(0, 1).map(h => <SortTh key={h.col} h={h} sort={sort} setSort={setSort} />)}
                  <th className="w-[26%]">Split by stage</th>
                  {headers.slice(1).map(h => <SortTh key={h.col} h={h} sort={sort} setSort={setSort} />)}
                  <th className="pr-5" />
                </tr>
              </thead>
              <tbody>
                {sorted.map(g => <tr key={g.key} onClick={() => canDrill && drill(g)} className={cx("border-t border-slate-100", canDrill && "cursor-pointer hover:bg-emerald-50/50")}>
                    <td className="py-2.5 pl-5"><div className="font-medium text-slate-900">{g.name}</div>{g.sub && <div className="text-xs text-slate-500">{g.sub}</div>}</td>
                    <td className="text-right tabular-nums"><div className="font-semibold">{fmt(g.t)}</div><div className="text-xs text-slate-500">{fmt(all.t ? g.t / all.t * 100 : 0, 1)}%</div></td>
                    <td className="px-3">
                      <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100" style={{
                    width: `${Math.max(g.t / max * 100, 2)}%`
                  }} title={STAGES.filter(s => g.stages[s]).map(s => `${STAGE_NAME[s]} ${fmt(g.stages[s])} t`).join(" · ")}>
                        {STAGES.map(s => g.stages[s] ? <div key={s} style={{
                      width: `${g.stages[s] / Math.max(g.t, 1e-9) * 100}%`,
                      background: STAGE_COLOR[s]
                    }} /> : null)}
                      </div>
                    </td>
                    <td className="text-right tabular-nums text-slate-600">{meas(g) == null ? "–" : `${fmt(meas(g), 0)}%`}</td>
                    <td className="text-right tabular-nums"><span className={(cov(g) ?? 100) < 80 ? "text-amber-700" : "text-slate-600"}>{cov(g) == null ? "–" : `${fmt(cov(g), 0)}%`}</span></td>
                    <td className="text-right tabular-nums">{g.gaps ? <span className="font-medium text-red-600">{g.gaps}</span> : <span className="text-slate-400">0</span>}</td>
                    <td className="pr-5 text-right text-slate-300">{canDrill && <ChevronRight size={16} className="inline" />}</td>
                  </tr>)}
              </tbody>
            </table>
          </div>
          <div className="mt-8 border-t border-slate-100 pt-4">
            <div className="mb-2 flex items-baseline justify-between text-xs">
              <span className="font-semibold text-slate-700">Life-cycle stages</span>
              <span className="text-slate-500">{f.stage ? <>Showing {STAGE_NAME[f.stage]} only · <button className="font-medium text-brand-700 hover:underline" onClick={() => setF(x => ({
                  ...x,
                  stage: undefined
                }))}>Show all stages</button></> : "Click a stage to look at it alone"}</span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-100">
              {stageRows.map(({
              s,
              v
            }) => <div key={s} style={{
              width: `${v / Math.max(stageSum, 1e-9) * 100}%`,
              background: STAGE_COLOR[s]
            }} />)}
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {stageRows.map(({
              s,
              v
            }) => <button key={s} disabled={dim === "stage"} onClick={() => setF(x => ({
              ...x,
              stage: x.stage === s ? undefined : s
            }))} className={cx("flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs", f.stage === s ? "border-brand-700 bg-emerald-50" : "border-slate-200 hover:bg-slate-50", dim === "stage" && "cursor-default hover:bg-white")}>
                  <span className="h-2.5 w-2.5 rounded-sm" style={{
                background: STAGE_COLOR[s]
              }} />
                  <span className="text-slate-700">{STAGE_NAME[s]}</span>
                  <span className="tabular-nums text-slate-500">{fmt(v)} t · {fmt(stageSum ? v / stageSum * 100 : 0, 0)}%</span>
                </button>)}
            </div>
          </div>
        </Card>

        <Card title="Concentration" subtitle={`Biggest ${dimInfo.plural} and the running total`}>
          <div className="flex h-full flex-col">
            {pareto.length === 0 ? <div className="py-6 text-center text-sm text-slate-400">No emissions in view</div> : <div className="relative min-h-[230px] flex-1">
                <div className="absolute inset-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={pareto} margin={{
                  top: 6,
                  right: 0,
                  left: -18,
                  bottom: 0
                }}>
                      <CartesianGrid vertical={false} stroke="#e2e8f0" />
                      <XAxis dataKey="name" tick={false} height={6} />
                      <YAxis yAxisId="t" tick={{
                    fontSize: 10
                  }} />
                      <YAxis yAxisId="c" orientation="right" domain={[0, 100]} tick={{
                    fontSize: 10
                  }} tickFormatter={v => `${v}%`} width={34} />
                      <Tooltip isAnimationActive={false} formatter={(v, n) => n === "cum" ? [`${fmt(v, 0)}%`, "Running total"] : [`${fmt(v)} t`, "tCO₂e"]} />
                      <Bar yAxisId="t" dataKey="t" fill="#166534" radius={[3, 3, 0, 0]} isAnimationActive={false} />
                      <Line yAxisId="c" dataKey="cum" stroke="#d97706" strokeWidth={2} dot={{
                    r: 2
                  }} isAnimationActive={false} />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>}
            <p className="mt-2 text-xs text-slate-500"><b className="text-slate-800">{n80}</b> of {groups.length} {dimInfo.plural} make 80% of the emissions in view. Start there.</p>
          </div>
        </Card>
      </div>
    </div>;
}
function SortTh({
  h,
  sort,
  setSort
}) {
  const on = sort.col === h.col;
  return <th className="text-right">
      <button className={cx("inline-flex items-center gap-1", on && "text-slate-900")} onClick={() => setSort({
      col: h.col,
      desc: on ? !sort.desc : true
    })}>
        {h.label}{on && (sort.desc ? <ArrowDown size={12} /> : <ArrowUp size={12} />)}
      </button>
    </th>;
}

/* ------------------------------------------------------------------ compare */

const SUB = {
  product: "item",
  supplier: "item",
  item: "supplier"
};
function intensity(d, g) {
  if (d === "product") {
    const vol = g.rows[0]?.volume || 0;
    return {
      v: vol ? g.t * 1000 / vol : null,
      unit: "kg CO₂e per product"
    };
  }
  if (d === "item") return {
    v: g.okUnits ? g.t * 1000 / g.okUnits : null,
    unit: `kg CO₂e per ${g.rows[0]?.declared_unit || "unit"} (approved supply)`
  };
  return {
    v: null,
    unit: ""
  };
}
function Compare({
  rows
}) {
  const [d, setD] = useState("product");
  const [picked, setPicked] = useState([]);
  const [pct, setPct] = useState(false);
  const all = useMemo(() => group(rows, d).sort((a, b) => b.t - a.t), [rows, d]);
  const sel = picked.length ? picked : all.slice(0, 2).map(g => g.key);
  const groups = sel.map(k => all.find(g => g.key === k)).filter(Boolean);
  const label = DIMS.find(x => x.id === d);
  const sub = SUB[d];
  const stageData = STAGES.map(s => {
    const o = {
      stage: STAGE_NAME[s]
    };
    groups.forEach(g => {
      const v = g.stages[s] || 0;
      // % of the footprint; for suppliers tCO2e; for products and items the per-unit figure split by stage
      o[g.key] = pct ? g.t ? v / g.t * 100 : 0 : d === "supplier" ? v : g.t ? v / g.t * (intensity(d, g).v ?? 0) : 0;
    });
    return o;
  }).filter(o => groups.some(g => o[g.key] > 0));

  // detail: the sub-dimension rows, side by side
  const subKeys = new Map();
  groups.forEach(g => g.rows.forEach(r => subKeys.set(keyOf(r, sub), nameOf(r, sub))));
  const subVal = (g, k) => {
    const rs = g.rows.filter(r => keyOf(r, sub) === k);
    if (!rs.length) return null;
    if (d === "item") {
      const r = rs.find(x => x.pcf_kg != null);
      return r ? r.pcf_kg : rs.some(x => x.gap) ? NaN : null;
    }
    if (d === "product") {
      const vol = rs[0].volume || 1;
      const t = rs.reduce((a, r) => a + r.t, 0);
      return rs.every(r => r.gap || r.share_pct === 0) ? NaN : t * 1000 / vol;
    }
    const t = rs.reduce((a, r) => a + r.t, 0);
    return rs.every(r => r.gap) ? NaN : t;
  };
  const subUnit = d === "item" ? "kg CO₂e per unit" : d === "product" ? "kg CO₂e per product" : "tCO₂e";
  const subRows = [...subKeys.entries()].map(([k, name]) => ({
    k,
    name,
    vals: groups.map(g => subVal(g, k))
  })).sort((a, b) => Math.max(...b.vals.map(v => v && isFinite(v) ? v : 0)) - Math.max(...a.vals.map(v => v && isFinite(v) ? v : 0)));
  const shared = subRows.filter(r => r.vals.filter(v => v != null).length > 1).length;
  return <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 rounded-xl bg-white px-4 py-3 shadow-card">
          <span className="mr-1 text-sm font-semibold text-slate-900">Compare</span>
          <div className="flex rounded-lg border border-slate-200 p-0.5">
            {["product", "supplier", "item"].map(x => <button key={x} onClick={() => {
          setD(x);
          setPicked([]);
        }} className={cx("rounded-md px-3 py-1.5 text-sm font-medium", d === x ? "bg-brand-800 text-white" : "text-slate-600 hover:bg-slate-50")}>{DIMS.find(y => y.id === x).label}s</button>)}
          </div>
          {groups.map((g, i) => <span key={g.key} className="flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm" style={{
        borderColor: PALETTE[i]
      }}>
              <span className="h-2 w-2 rounded-full" style={{
          background: PALETTE[i]
        }} />{cut(g.name, 28)}
              {groups.length > 1 && <button aria-label="Remove" onClick={() => setPicked(sel.filter(k => k !== g.key))} className="text-slate-400 hover:text-slate-700"><X size={13} /></button>}
            </span>)}
          {groups.length < 4 && <span className="flex items-center gap-1"><Plus size={14} className="text-slate-400" />
              <Select value="" onChange={e => e.target.value && setPicked([...sel, e.target.value])} className="!w-44 !py-1">
                <option value="">{d === "item" ? "Add an item" : `Add a ${label.label.toLowerCase()}`}</option>
                {all.filter(g => !sel.includes(g.key)).map(g => <option key={g.key} value={g.key}>{g.name}{g.sub ? ` (${g.sub})` : ""}</option>)}
              </Select>
            </span>}
      </div>

      <div className="grid gap-3" style={{
      gridTemplateColumns: `repeat(${Math.max(groups.length, 1)}, minmax(0, 1fr))`
    }}>
        {groups.map((g, i) => {
        const inten = intensity(d, g);
        const cov = g.units ? g.okUnits / g.units * 100 : 0;
        return <div key={g.key} className="rounded-xl bg-white p-4 shadow-card" style={{
          borderTop: `3px solid ${PALETTE[i]}`
        }}>
              <div className="truncate font-semibold text-slate-900">{g.name}</div>
              <div className="text-xs text-slate-500">{g.sub || " "}</div>
              <div className="mt-3 text-2xl font-bold tabular-nums">{fmt(g.t)} <span className="text-sm font-medium text-slate-500">tCO₂e</span></div>
              {inten.v != null && <div className="text-sm tabular-nums text-slate-700">{fmt(inten.v, 2)} <span className="text-xs text-slate-500">{inten.unit}</span></div>}
              <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs">
                <div><div className="text-slate-500">Coverage</div><div className="font-semibold tabular-nums">{fmt(cov, 0)}%</div></div>
                <div><div className="text-slate-500">Measured</div><div className="font-semibold tabular-nums">{g.t ? `${fmt(g.measW / g.t, 0)}%` : "–"}</div></div>
                <div><div className="text-slate-500">Gaps</div><div className={cx("font-semibold tabular-nums", g.gaps > 0 && "text-red-600")}>{g.gaps}</div></div>
              </div>
            </div>;
      })}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Card title="Life-cycle stages" subtitle={pct ? "Share of each footprint" : d === "supplier" ? "tCO₂e" : intensity(d, groups[0] || {
        rows: []
      }).unit} right={<label className="flex items-center gap-1.5 text-xs text-slate-600"><input type="checkbox" checked={pct} onChange={e => setPct(e.target.checked)} />Show as %</label>}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={stageData} margin={{
            top: 4,
            right: 8,
            left: -12,
            bottom: 0
          }}>
              <CartesianGrid vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="stage" tick={{
              fontSize: 11
            }} interval={0} />
              <YAxis tick={{
              fontSize: 10
            }} tickFormatter={v => pct ? `${v}%` : fmt(v, 1)} />
              <Tooltip isAnimationActive={false} formatter={(v, k) => [pct ? `${fmt(v, 1)}%` : fmt(v, 2), groups.find(g => g.key === k)?.name || k]} />
              <Legend formatter={k => cut(groups.find(g => g.key === k)?.name || k, 24)} wrapperStyle={{
              fontSize: 12
            }} />
              {groups.map((g, i) => <Bar key={g.key} dataKey={g.key} fill={PALETTE[i]} radius={[3, 3, 0, 0]} isAnimationActive={false} />)}
            </BarChart>
          </ResponsiveContainer>
        </Card>

        <Card title={`By ${DIMS.find(x => x.id === sub).label.toLowerCase()}`} subtitle={`${subUnit} · ${shared} in common`}>
          <div className="-mx-5 -mb-5 max-h-[300px] overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="tbl-head sticky top-0"><tr><th className="pl-5">{DIMS.find(x => x.id === sub).label}</th>{groups.map((g, i) => <th key={g.key} className="text-right last:pr-5"><span className="inline-block h-2 w-2 rounded-full" style={{
                    background: PALETTE[i]
                  }} /> {cut(g.name, 14)}</th>)}</tr></thead>
              <tbody>
                {subRows.map(r => {
                const nums = r.vals.filter(v => v != null && isFinite(v));
                const lo = nums.length > 1 ? Math.min(...nums) : null;
                const hi0 = nums.length > 1 ? Math.max(...nums) : null;
                const hi = hi0 != null && lo != null && hi0 - lo > Math.abs(hi0) * 0.005 ? hi0 : lo; // within 0.5%: the same
                return <tr key={r.k} className="border-t border-slate-100">
                      <td className="py-2 pl-5">{r.name}</td>
                      {r.vals.map((v, i) => <td key={i} className={cx("text-right tabular-nums last:pr-5", v != null && isFinite(v) && v === lo && lo !== hi && "font-semibold text-emerald-700", v != null && isFinite(v) && v === hi && lo !== hi && "font-semibold text-red-600")}>
                          {v == null ? <span className="text-slate-300">–</span> : !isFinite(v) ? <span className="text-xs text-amber-700">gap</span> : fmt(v, 2)}
                        </td>)}
                    </tr>;
              })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <p className="text-xs text-slate-500">Green is the lowest and red the highest value in a row, where more than one has a value. "gap": supplied, but no approved footprint yet. "–": not part of it.</p>
    </div>;
}