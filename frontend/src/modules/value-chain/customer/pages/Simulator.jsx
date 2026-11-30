import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, Coins, Layers, RotateCcw, Search, Shuffle, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Badge, Button, Card, Empty, Input, Kpi, PageHeader, Select, cx } from "../../shared";
import { api } from "../api";
import { money } from "../money";
const fmt = (n, d = 1) => Number(n).toLocaleString(undefined, {
  maximumFractionDigits: d,
  minimumFractionDigits: 0
});
const GREEN = "#16a34a",
  RED = "#dc2626",
  BLUE = "#2563eb",
  AMBER = "#d97706";

/** kg per unit with new shares. Only suppliers with an approved footprint count (same rule as the roll-up). */
const itemKg = (it, shares) => it.suppliers.reduce((a, s) => a + (s.pcf_kg == null ? 0 : (shares?.[s.supplier_id] ?? s.share_pct) / 100 * s.pcf_kg), 0);
/** Purchase price per unit with new shares. Unknown (null) when a supplier that holds a share has no price. */
const itemCost = (it, shares) => {
  let c = 0;
  for (const s of it.suppliers) {
    const sh = shares?.[s.supplier_id] ?? s.share_pct;
    if (sh > 0.0001 && s.price == null) return null;
    c += sh / 100 * (s.price || 0);
  }
  return c;
};
const movable = it => it.suppliers.filter(s => s.pcf_kg != null).reduce((a, s) => a + s.share_pct, 0);

/** Set one supplier's share and spread the difference over the other editable suppliers, so the total stays the same. */
function rebalance(it, cur, id, value) {
  const ed = it.suppliers.filter(s => s.pcf_kg != null);
  const total = movable(it);
  const v = Math.max(0, Math.min(total, value));
  const others = ed.filter(s => s.supplier_id !== id);
  const rest = total - v;
  const base = others.reduce((a, s) => a + (cur[s.supplier_id] ?? s.share_pct), 0);
  const out = {
    ...cur,
    [id]: v
  };
  others.forEach(s => {
    out[s.supplier_id] = base > 0 ? (cur[s.supplier_id] ?? s.share_pct) / base * rest : rest / others.length;
  });
  return out;
}

/** Cost of one tonne saved. Negative: the change saves money as well. */
function PerTonne({
  cost,
  t,
  m
}) {
  if (cost == null) return <span className="text-xs text-slate-400">no price</span>;
  if (t <= 1e-9) return <span className="text-xs text-slate-400">–</span>;
  const v = cost / t;
  return v <= 0 ? <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">saves money</span> : <span className="text-xs font-semibold tabular-nums text-slate-700">{m.big(v)}/t</span>;
}
export default function Simulator() {
  const [params] = useSearchParams();
  const [year, setYear] = useState("");
  const q = useQuery({
    queryKey: ["simulator", year],
    queryFn: () => api.get(`/customer/simulator${year ? `?year=${year}` : ""}`)
  });
  const [scenario, setScenario] = useState({});
  const [sel, setSel] = useState(params.get("item") || "");
  const [search, setSearch] = useState("");
  const [rank, setRank] = useState("t");
  const items = q.data?.items || [];
  const m = money(q.data?.currency || "EUR");
  useEffect(() => {
    setScenario({});
  }, [year]);
  useEffect(() => {
    if (items.length && !items.some(i => i.item_id === sel)) setSel((items.find(i => i.simulatable) || items[0]).item_id);
  }, [items, sel]);
  const deltas = useMemo(() => Object.entries(scenario).map(([id, sh]) => {
    const it = items.find(i => i.item_id === id);
    if (!it) return null;
    const after = itemKg(it, sh);
    const c0 = itemCost(it),
      c1 = itemCost(it, sh);
    return {
      it,
      before: it.item_kg,
      after,
      dt: (after - it.item_kg) * it.units / 1000,
      dc: c0 != null && c1 != null ? (c1 - c0) * it.units : null
    };
  }).filter(x => !!x && Math.abs(x.dt) > 1e-9), [scenario, items]);
  if (!q.data) return <div className="text-slate-500">Loading...</div>;
  const base = q.data.scope3_t;
  const totalDelta = deltas.reduce((a, d) => a + d.dt, 0);
  const after = base + totalDelta;
  const unpriced = deltas.filter(d => d.dc == null).length;
  const costDelta = deltas.reduce((a, d) => a + (d.dc || 0), 0);
  const it = items.find(i => i.item_id === sel);
  const shown = items.filter(i => !search || `${i.name} ${i.part_number}`.toLowerCase().includes(search.toLowerCase())).sort((a, b) => {
    if (rank === "t") return b.potential_t - a.potential_t;
    const ka = a.potential_t > 1e-9 && a.cost_per_t != null ? a.cost_per_t : Infinity;
    const kb = b.potential_t > 1e-9 && b.cost_per_t != null ? b.cost_per_t : Infinity;
    return ka - kb || b.potential_t - a.potential_t;
  });
  const maxPotential = Math.max(...items.map(i => i.potential_t), 1e-9);
  const pricedCount = items.filter(i => i.priced).length;
  const setItem = (id, sh) => setScenario(s => {
    const n = {
      ...s
    };
    if (sh) n[id] = sh;else delete n[id];
    return n;
  });
  const saved = -totalDelta;
  return <>
      <PageHeader icon={<Shuffle size={22} />} title="Sourcing simulator" subtitle="Change who supplies how much and see the effect on your footprint and on cost. Nothing here changes your real shares." right={<Select value={year} onChange={e => setYear(e.target.value ? Number(e.target.value) : "")} className="!w-36"><option value="">All years</option>{q.data.years.map(y => <option key={y} value={y}>{y}</option>)}</Select>} />
      {items.length === 0 ? <Empty title="Nothing to simulate yet">You need items with approved supplier footprints.</Empty> : <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Footprint now" value={fmt(base)} unit="tCO₂e" icon={<Layers size={14} />} accent="#64748b" hint="Approved footprints only" />
            <Kpi label="Footprint in scenario" value={fmt(after)} unit="tCO₂e" icon={<Shuffle size={14} />} accent={BLUE} hint={`${deltas.length} item(s) changed`} />
            <Kpi label="Emissions change" value={`${totalDelta > 0 ? "+" : ""}${fmt(totalDelta)}`} unit="tCO₂e" accent={totalDelta <= 0 ? GREEN : RED} icon={totalDelta <= 0 ? <ArrowDownRight size={14} /> : <ArrowUpRight size={14} />} hint={base ? `${totalDelta > 0 ? "+" : ""}${fmt(totalDelta / base * 100, 1)}% of the total` : ""} />
            <Kpi label="Purchase cost change" value={deltas.length ? m.signed(costDelta) : "–"} unit="per year" icon={<Coins size={14} />} accent={!deltas.length ? "#64748b" : costDelta <= 0 ? GREEN : AMBER} hint={!deltas.length ? `${pricedCount} of ${items.length} items have prices` : unpriced ? `${unpriced} changed item(s) have no price and are left out` : saved > 1e-9 ? costDelta <= 0 ? "Saves money and carbon" : `${m.big(costDelta / saved)} per tonne saved` : ""} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="min-h-[480px]" title="Where the savings are" subtitle="If the item went fully to its lowest approved supplier">
              <div className="flex h-full flex-col">
              <div className="-mt-1 mb-2 flex gap-2">
                <div className="relative flex-1"><Search size={14} className="absolute left-2.5 top-3 text-slate-400" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Find item or part no." className="!pl-8" /></div>
              </div>
              <div className="mb-2 flex rounded-lg border border-slate-200 p-0.5 text-xs">
                {[["t", "Most CO₂e saved"], ["cost", "Cheapest per tonne"]].map(([k, l]) => <button key={k} onClick={() => setRank(k)} className={cx("flex-1 rounded-md px-2 py-1 font-medium", rank === k ? "bg-brand-800 text-white" : "text-slate-600 hover:bg-slate-50")}>{l}</button>)}
              </div>
              <div className="relative -mx-5 -mb-2 min-h-[240px] flex-1">
              <ul className="absolute inset-0 overflow-y-auto">
                {shown.map(i => <li key={i.item_id}>
                    <button onClick={() => setSel(i.item_id)} className={cx("w-full px-5 py-2.5 text-left hover:bg-slate-50", sel === i.item_id && "bg-emerald-50")}>
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="truncate font-medium text-slate-900">{i.name}{scenario[i.item_id] && <span className="ml-1.5 inline-block h-1.5 w-1.5 rounded-full bg-blue-600 align-middle" />}</span>
                        <span className={cx("shrink-0 tabular-nums", i.potential_t > 0 ? "font-semibold text-emerald-700" : "text-slate-400")}>{i.simulatable ? `−${fmt(i.potential_t)} t` : "–"}</span>
                      </div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{
                        width: `${i.potential_t / maxPotential * 100}%`
                      }} /></div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span className="truncate">{i.part_number} · {fmt(i.current_t)} t now{!i.simulatable && " · needs 2 approved footprints"}</span>
                        {i.simulatable && <PerTonne cost={i.potential_cost} t={i.potential_t} m={m} />}
                      </div>
                    </button>
                  </li>)}
              </ul>
              </div>
              </div>
            </Card>

            <div className="space-y-4 lg:col-span-2">
              {it && <ItemEditor it={it} m={m} shares={scenario[it.item_id]} onChange={sh => setItem(it.item_id, sh)} />}
              <Card title="Scenario" subtitle="All changes together, per year" right={deltas.length > 0 && <Button variant="ghost" onClick={() => setScenario({})}><Trash2 size={15} />Clear all</Button>}>
                {deltas.length === 0 ? <p className="text-sm text-slate-500">No changes yet. Move shares on an item to build a scenario.</p> : <div className="-mx-5 -mb-5 overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-sm">
                      <thead className="tbl-head"><tr><th className="pl-5">Item</th><th className="text-right">kg per unit</th><th className="text-right">tCO₂e</th><th className="text-right">Cost</th><th className="text-right">Per tonne saved</th><th className="pr-5" /></tr></thead>
                      <tbody>
                        {deltas.map(d => <tr key={d.it.item_id} className="border-t border-slate-100">
                            <td className="py-2 pl-5"><button className="font-medium text-brand-700 hover:underline" onClick={() => setSel(d.it.item_id)}>{d.it.name}</button></td>
                            <td className="text-right tabular-nums">{fmt(d.before, 2)} → <b>{fmt(d.after, 2)}</b></td>
                            <td className={cx("text-right font-semibold tabular-nums", d.dt <= 0 ? "text-emerald-700" : "text-red-600")}>{d.dt > 0 ? "+" : ""}{fmt(d.dt)}</td>
                            <td className={cx("text-right tabular-nums", d.dc == null ? "text-slate-400" : d.dc <= 0 ? "text-emerald-700" : "text-amber-700")}>{d.dc == null ? "no price" : m.signed(d.dc)}</td>
                            <td className="text-right"><PerTonne cost={d.dc} t={-d.dt} m={m} /></td>
                            <td className="pr-5 text-right"><button aria-label="Undo" className="rounded p-1 text-slate-400 hover:bg-slate-100" onClick={() => setItem(d.it.item_id, null)}><RotateCcw size={14} /></button></td>
                          </tr>)}
                        <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold">
                          <td className="py-2 pl-5">Total</td><td />
                          <td className={cx("text-right tabular-nums", totalDelta <= 0 ? "text-emerald-700" : "text-red-600")}>{totalDelta > 0 ? "+" : ""}{fmt(totalDelta)}</td>
                          <td className={cx("text-right tabular-nums", costDelta <= 0 ? "text-emerald-700" : "text-amber-700")}>{m.signed(costDelta)}{unpriced > 0 && "*"}</td>
                          <td className="text-right"><PerTonne cost={costDelta} t={saved} m={m} /></td><td />
                        </tr>
                      </tbody>
                    </table>
                    {unpriced > 0 && <p className="px-5 pb-3 text-xs text-slate-500">* Without {unpriced} item(s) that have no price. Add prices in the supplier split of the item (Products).</p>}
                  </div>}
              </Card>
            </div>
          </div>
        </div>}
    </>;
}
function ItemEditor({
  it,
  m,
  shares,
  onChange
}) {
  const ed = it.suppliers.filter(s => s.pcf_kg != null);
  const cur = s => shares?.[s.supplier_id] ?? s.share_pct;
  const max = Math.max(...ed.map(s => s.pcf_kg), 1e-9);
  const low = ed.length ? ed.reduce((a, s) => s.pcf_kg < a.pcf_kg ? s : a) : null;
  const high = ed.length ? ed.reduce((a, s) => s.pcf_kg > a.pcf_kg ? s : a) : null;
  const after = itemKg(it, shares);
  const dt = (after - it.item_kg) * it.units / 1000;
  const c0 = itemCost(it),
    c1 = itemCost(it, shares);
  const dc = c0 != null && c1 != null ? (c1 - c0) * it.units : null;
  const set = (id, v) => onChange(rebalance(it, shares || {}, id, v));
  const allToLowest = () => low && onChange(rebalance(it, shares || {}, low.supplier_id, movable(it)));
  const shift10 = () => low && high && low !== high && (() => {
    const take = Math.min(10, cur(high));
    onChange({
      ...(shares || {}),
      [high.supplier_id]: cur(high) - take,
      [low.supplier_id]: cur(low) + take
    });
  })();
  return <Card accent={BLUE} title={`${it.name} · ${it.part_number}`} subtitle={`${fmt(it.units, 0)} ${it.declared_unit}s per year across your products`} right={<div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={!it.simulatable} onClick={shift10}>Shift 10 points to lowest</Button>
        <Button variant="outline" disabled={!it.simulatable} onClick={allToLowest}>All to lowest</Button>
        {shares && <Button variant="ghost" onClick={() => onChange(null)}><RotateCcw size={15} />Reset</Button>}
      </div>}>
      <div className="mb-4 grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-4">
        <div><div className="text-xs text-slate-500">kg CO₂e per unit</div><div className="text-lg font-bold tabular-nums">{fmt(it.item_kg, 2)}</div>{shares && <div className="text-xs tabular-nums text-slate-500">→ {fmt(after, 2)}</div>}</div>
        <div><div className="text-xs text-slate-500">Emissions per year</div><div className={cx("text-lg font-bold tabular-nums", dt <= 0 ? "text-emerald-700" : "text-red-600")}>{dt > 0 ? "+" : ""}{fmt(dt)} t</div></div>
        <div>
          <div className="text-xs text-slate-500">Price per unit</div>
          <div className="text-lg font-bold tabular-nums">{c0 == null ? <span className="text-sm font-normal text-slate-400">no price</span> : m.unit(c0)}</div>{shares && c0 != null && c1 != null && <div className="text-xs tabular-nums text-slate-500">→ {m.unit(c1)}</div>}
        </div>
        <div>
          <div className="text-xs text-slate-500">Cost per year</div>
          <div className={cx("text-lg font-bold tabular-nums", dc == null ? "text-slate-400" : dc <= 0 ? "text-emerald-700" : "text-amber-700")}>{dc == null ? <span className="text-sm font-normal">–</span> : m.signed(dc)}</div>
          {dc != null && dt < -1e-9 && <div className="mt-0.5"><PerTonne cost={dc} t={-dt} m={m} /></div>}
        </div>
      </div>
      <div className="space-y-3">
        {it.suppliers.map(s => {
        const fixed = s.pcf_kg == null;
        const v = cur(s);
        return <div key={s.supplier_id} className={cx("grid grid-cols-12 items-center gap-3 text-sm", fixed && "opacity-60")}>
              <div className="col-span-12 sm:col-span-4">
                <div className="flex items-center gap-1.5 font-medium text-slate-900">{s.name}{low && s.supplier_id === low.supplier_id && ed.length > 1 && <Badge tone="green">lowest CO₂e</Badge>}</div>
                <div className="text-xs text-slate-500">{s.country || "–"} · {s.price != null ? <span className="tabular-nums text-slate-700">{m.unit(s.price)} / {it.declared_unit}</span> : <span className="text-slate-400">no price</span>}</div>
              </div>
              <div className="col-span-5 sm:col-span-3">
                {fixed ? <span className="text-xs text-slate-500">No approved footprint ({s.status.toLowerCase()}), fixed</span> : <div>
                    <div className="text-xs tabular-nums text-slate-600">{fmt(s.pcf_kg, 2)} kg / unit</div>
                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{
                  width: `${s.pcf_kg / max * 100}%`,
                  background: s === low ? GREEN : s === high && ed.length > 1 ? RED : "#94a3b8"
                }} /></div>
                  </div>}
              </div>
              <div className="col-span-5 sm:col-span-4">
                <input type="range" min={0} max={movable(it)} step="any" value={v} disabled={fixed || !it.simulatable} onChange={e => set(s.supplier_id, Number(e.target.value))} className="w-full accent-emerald-700" />
              </div>
              <div className="col-span-2 sm:col-span-1 text-right tabular-nums">
                <span className="font-semibold">{fmt(v, 0)}%</span>
                {Math.abs(v - s.share_pct) > 0.05 && <div className="text-[11px] text-slate-400">was {fmt(s.share_pct, 0)}%</div>}
              </div>
            </div>;
      })}
      </div>
      {!it.simulatable && <p className="mt-3 text-xs text-slate-500">At least two suppliers need an approved footprint before shares can be moved.</p>}
      {!it.priced && <p className="mt-3 text-xs text-slate-500">Add a price per {it.declared_unit} for each supplier to see the cost. <Link to="/supplier-assessment/pcf/products" className="font-medium text-brand-700 hover:underline">Products</Link> → the item → suppliers.</p>}
    </Card>;
}