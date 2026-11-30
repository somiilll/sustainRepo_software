import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Clock, FileDown, FileSpreadsheet, Layers, LayoutDashboard, ShieldAlert } from "lucide-react";
import { createElement, useContext, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AnalysisView } from "./Analysis";
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Sankey, Tooltip, XAxis, YAxis } from "recharts";
import { Badge, Button, Card, Empty, Kpi, Modal, PageHeader, ReadOnlyContext, Select, STATUS_TONE, cx } from "../../shared";
import { api } from "../api";
const GREEN = "#16a34a",
  SLATE = "#64748b",
  BLUE = "#2563eb",
  AMBER = "#d97706",
  RED = "#dc2626";
const STAGE_NAMES = {
  materials: "Materials",
  energy: "Energy",
  transport: "Transport",
  packaging: "Packaging",
  waste: "Waste"
};
const fmt = (n, d = 2) => n == null ? "–" : Number(n).toLocaleString(undefined, {
  maximumFractionDigits: d
});
function NodeLabel({
  x,
  y,
  bold,
  name
}) {
  return createElement("text", {
    x,
    y,
    dy: 4,
    fontSize: 11,
    fontWeight: bold ? 700 : 400,
    fill: "#334155"
  }, cut(name, 26));
}
const cut = (v, n = 22) => {
  const s = String(v);
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
};
function Pills({
  options,
  value,
  onChange
}) {
  return <div className="flex flex-wrap gap-1.5">
      {options.map(o => <button key={o.id} onClick={() => onChange(o.id)} className={cx("rounded-full px-3 py-1 text-xs font-medium", value === o.id ? "bg-brand-800 text-white" : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50")}>{o.label}</button>)}
    </div>;
}

/** fill: take the height of the parent (the parent needs a height), otherwise grow with the number of rows. */
function HBar({
  data,
  x,
  label,
  color = GREEN,
  unit = "tCO₂e",
  row = 28,
  fill = false
}) {
  if (!data.length) return <div className="py-8 text-center text-sm text-slate-400">No approved data yet</div>;
  return <ResponsiveContainer width="100%" height={fill ? "100%" : data.length * row + 34}>
      <BarChart data={data} layout="vertical" margin={{
      left: 4,
      right: 20,
      top: 0,
      bottom: 0
    }} barCategoryGap={fill ? "28%" : 6} maxBarSize={fill ? 34 : undefined}>
        <CartesianGrid horizontal={false} stroke="#e2e8f0" />
        <XAxis type="number" tick={{
        fontSize: 11
      }} tickFormatter={v => v >= 1000 ? `${v / 1000}k` : String(v)} />
        <YAxis type="category" dataKey={label} width={150} tick={{
        fontSize: 12
      }} tickFormatter={v => cut(v)} interval={0} />
        <Tooltip isAnimationActive={false} wrapperStyle={{
        pointerEvents: "none",
        zIndex: 30
      }} formatter={v => [`${fmt(v, 3)} ${unit}`, ""]} />
        <Bar dataKey={x} fill={color} radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>;
}
const TABS = [{
  id: "product",
  label: "Product"
}, {
  id: "supplier",
  label: "Supplier"
}, {
  id: "item",
  label: "Item"
}, {
  id: "stage",
  label: "Life-cycle stage"
}, {
  id: "country",
  label: "Country"
}];
function Breakdown({
  d
}) {
  const [tab, setTab] = useState("supplier");
  const [all, setAll] = useState(false);
  const cfg = {
    product: {
      data: d.products.filter(p => p.total_t > 0),
      x: "total_t",
      label: "name",
      color: GREEN
    },
    supplier: {
      data: d.by_supplier,
      x: "t",
      label: "name",
      color: BLUE
    },
    item: {
      data: d.by_item.filter(i => i.t > 0),
      x: "t",
      label: "name",
      color: GREEN
    },
    stage: {
      data: d.by_stage.map(s => ({
        ...s,
        name: STAGE_NAMES[s.stage] || s.stage
      })),
      x: "t",
      label: "name",
      color: SLATE
    },
    country: {
      data: d.by_country,
      x: "t",
      label: "country",
      color: AMBER
    }
  };
  const c = cfg[tab];
  const sorted = [...c.data].sort((a, b) => b[c.x] - a[c.x]);
  const LIMIT = 5;
  const shown = sorted.slice(0, LIMIT);
  const tabLabel = TABS.find(t => t.id === tab).label;
  return <Card className="h-full" title="Emissions breakdown" subtitle={`tCO₂e, counted part only · ${sorted.length} ${TABS.find(t => t.id === tab).label.toLowerCase()}${sorted.length === 1 ? "" : "s"}`} right={<Pills options={TABS} value={tab} onChange={v => {
    setTab(v);
    setAll(false);
  }} />}>
      <div className="flex h-full min-h-[220px] flex-col">
        <div className="min-h-0 flex-1"><HBar data={shown} x={c.x} label={c.label} color={c.color} fill /></div>
        <div className="mt-1 flex items-center justify-between text-xs font-medium">
          {sorted.length > LIMIT ? <button onClick={() => setAll(true)} className="text-brand-700 hover:underline">Show all {sorted.length}</button> : <span />}
          <Link to={`/supplier-assessment/pcf/analysis?view=drill&by=${tab}`} className="text-brand-700 hover:underline">Analyse in depth →</Link>
        </div>
      </div>
      {all && <Modal wide title={`All ${tabLabel.toLowerCase()}s · tCO₂e`} onClose={() => setAll(false)}><div className="rounded-xl bg-white p-4"><HBar data={sorted} x={c.x} label={c.label} color={c.color} /></div></Modal>}
    </Card>;
}
function ItemCompare({
  items
}) {
  const [iid, setIid] = useState(items[0]?.item_id || "");
  const q = useQuery({
    queryKey: ["compare", iid],
    queryFn: () => api.get(`/customer/items/${iid}/compare`),
    enabled: !!iid
  });
  const rows = (q.data?.suppliers || []).filter(s => s.pcf_kg != null);
  return <Card className="h-full" title="Supplier comparison" subtitle="kg CO₂e per unit of one item, approved only" right={<Select value={iid} onChange={e => setIid(e.target.value)} className="!w-48">{items.map(i => <option key={i.item_id} value={i.item_id}>{i.name}</option>)}</Select>}>
      {rows.length === 0 ? <div className="py-8 text-center text-sm text-slate-400">No approved footprint for this item yet</div> : <ResponsiveContainer width="100%" height={rows.length * 40 + 56}>
          <BarChart data={rows} layout="vertical" margin={{
        left: 4,
        right: 20,
        top: 22,
        bottom: 0
      }}>
            <CartesianGrid horizontal={false} stroke="#e2e8f0" />
            <XAxis type="number" tick={{
          fontSize: 11
        }} />
            <YAxis type="category" dataKey="name" width={150} tick={{
          fontSize: 12
        }} tickFormatter={v => cut(v, 22)} interval={0} />
            <Tooltip isAnimationActive={false} wrapperStyle={{
          pointerEvents: "none",
          zIndex: 30
        }} formatter={v => [`${fmt(v, 3)} kg CO₂e`, ""]} />
            {q.data?.median != null && <ReferenceLine x={q.data.median} stroke={SLATE} strokeDasharray="4 4" label={{
          value: "median",
          fontSize: 11,
          fill: SLATE,
          position: "top"
        }} />}
            <Bar dataKey="pcf_kg" radius={[0, 4, 4, 0]}>{rows.map(r => <Cell key={r.supplier_id} fill={r.outlier ? RED : GREEN} />)}</Bar>
          </BarChart>
        </ResponsiveContainer>}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        {rows.some(r => r.outlier) ? <span className="text-red-700">Red: more than 25% above the median.</span> : <span />}
        {rows.length > 1 && <Link className="font-medium text-brand-700 hover:underline" to={`/supplier-assessment/pcf/simulator?item=${iid}`}>Open the simulator →</Link>}
      </div>
    </Card>;
}

/** Keep only the chosen product / supplier, then only the biggest items, and renumber the nodes. */
function filterSankey(d, product, supplier, topN) {
  const nodes = d.nodes;
  const links = d.links;
  let pi = links.filter(l => nodes[l.source].kind === "p");
  let is = links.filter(l => nodes[l.source].kind === "i");
  if (product) pi = pi.filter(l => l.source === Number(product));
  if (supplier) is = is.filter(l => l.target === Number(supplier));
  const fromProduct = new Set(pi.map(l => l.target));
  const score = new Map();
  is.filter(l => fromProduct.has(l.source)).forEach(l => score.set(l.source, (score.get(l.source) || 0) + l.value));
  const keep = new Set([...score.keys()].sort((a, b) => (score.get(b) || 0) - (score.get(a) || 0)).slice(0, topN));
  pi = pi.filter(l => keep.has(l.target));
  is = is.filter(l => keep.has(l.source));
  const used = [...pi, ...is];
  const ids = [...new Set(used.flatMap(l => [l.source, l.target]))];
  const map = new Map(ids.map((id, n) => [id, n]));
  return {
    data: {
      nodes: ids.map(id => nodes[id]),
      links: used.map(l => ({
        source: map.get(l.source),
        target: map.get(l.target),
        value: l.value
      }))
    },
    totalItems: new Set([...fromProduct].filter(i => links.some(l => l.source === i))).size,
    shownItems: keep.size
  };
}
function Flow({
  sankey
}) {
  const [product, setProduct] = useState("");
  const [supplier, setSupplier] = useState("");
  const [topN, setTopN] = useState(10);
  const [sel, setSel] = useState(null);
  const [tip, setTip] = useState(null);
  const box = useRef(null);
  const prods = sankey.nodes.map((n, i) => ({
    ...n,
    i
  })).filter(n => n.kind === "p");
  const sups = sankey.nodes.map((n, i) => ({
    ...n,
    i
  })).filter(n => n.kind === "s").sort((a, b) => a.name.localeCompare(b.name));
  const f = useMemo(() => filterSankey(sankey, product, supplier, topN), [sankey, product, supplier, topN]);
  // everything on a path through the clicked node: upstream and downstream
  const lit = useMemo(() => {
    if (sel == null) return null;
    const nodes = new Set([sel]);
    for (const dir of ["down", "up"]) {
      const queue = [sel];
      while (queue.length) {
        const n = queue.pop();
        for (const l of f.data.links) {
          const [from, to] = dir === "down" ? [l.source, l.target] : [l.target, l.source];
          if (from === n && !nodes.has(to)) {
            nodes.add(to);
            queue.push(to);
          }
        }
      }
    }
    return nodes;
  }, [sel, f]);
  const nodeTotal = i => Math.max(f.data.links.filter(l => l.source === i).reduce((a, l) => a + l.value, 0), f.data.links.filter(l => l.target === i).reduce((a, l) => a + l.value, 0));
  // the tooltip follows the mouse (the built-in one is pinned to the middle of a ribbon)
  const show = (e, title, value) => {
    const r = box.current.getBoundingClientRect();
    setTip({
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      title,
      value
    });
  };
  const height = Math.min(560, Math.max(320, f.data.nodes.length * 26));
  return <Card className="my-4" title="Flow: product → item → supplier" subtitle={f.data.links.length ? `tCO₂e · showing ${f.shownItems} of ${f.totalItems} items · click a block to follow its path` : "tCO₂e"} right={<div className="flex flex-wrap justify-end gap-2">
        <Select value={product} onChange={e => {
      setProduct(e.target.value);
      setSel(null);
    }} className="!w-40"><option value="">All products</option>{prods.map(p => <option key={p.i} value={p.i}>{p.name}</option>)}</Select>
        <Select value={supplier} onChange={e => {
      setSupplier(e.target.value);
      setSel(null);
    }} className="!w-40"><option value="">All suppliers</option>{sups.map(s => <option key={s.i} value={s.i}>{s.name}</option>)}</Select>
        {sel != null && <button onClick={() => setSel(null)} className="rounded-lg border border-slate-300 px-3 text-sm text-slate-600 hover:bg-slate-50">Clear highlight</button>}
        <Select value={topN} onChange={e => {
      setTopN(Number(e.target.value));
      setSel(null);
    }} className="!w-28"><option value={5}>Top 5</option><option value={10}>Top 10</option><option value={20}>Top 20</option><option value={999}>All items</option></Select>
      </div>}>
      {f.data.links.length === 0 ? <div className="py-10 text-center text-sm text-slate-400">No flow for this selection</div> : <div ref={box} className="relative" onMouseLeave={() => setTip(null)}>
        <ResponsiveContainer width="100%" height={height}>
          <Sankey data={f.data} nodePadding={14} nodeWidth={12} margin={{
          left: 4,
          right: 170,
          top: 4,
          bottom: 4
        }} link={p => {
          const l = f.data.links[p.index];
          const on = !lit || lit.has(l.source) && lit.has(l.target);
          // sourceY / targetY are already the centre line of the ribbon
          const y1 = p.sourceY,
            y2 = p.targetY;
          const from = f.data.nodes[l.source].kind === "p" ? GREEN : SLATE,
            to = f.data.nodes[l.source].kind === "p" ? SLATE : BLUE;
          const gid = `flow-g-${p.index}`;
          return <g onMouseMove={e => show(e, `${f.data.nodes[l.source].name} → ${f.data.nodes[l.target].name}`, l.value)} onMouseLeave={() => setTip(null)}>
                  <defs><linearGradient id={gid} gradientUnits="userSpaceOnUse" x1={p.sourceX} x2={p.targetX} y1="0" y2="0"><stop offset="0" stopColor={from} /><stop offset="1" stopColor={to} /></linearGradient></defs>
                  <path d={`M${p.sourceX},${y1} C${p.sourceControlX},${y1} ${p.targetControlX},${y2} ${p.targetX},${y2}`} fill="none" stroke={on ? `url(#${gid})` : "#cbd5e1"} strokeOpacity={on ? lit ? 0.6 : 0.32 : 0.2} strokeWidth={Math.max(p.linkWidth, 1)} />
                </g>;
        }} node={({
          x,
          y,
          width,
          height: h,
          payload,
          index
        }) => {
          const on = !lit || lit.has(index);
          const color = payload.kind === "p" ? GREEN : payload.kind === "i" ? SLATE : BLUE;
          return <g style={{
            cursor: "pointer"
          }} opacity={on ? 1 : 0.25} onClick={() => setSel(sel === index ? null : index)} onMouseMove={e => show(e, payload.name, nodeTotal(index))} onMouseLeave={() => setTip(null)}>
                  <rect x={x} y={y} width={width} height={h} fill={color} stroke={sel === index ? "#0f172a" : "none"} strokeWidth={2} />
                  <NodeLabel x={x + width + 6} y={y + h / 2} bold={sel === index} name={payload.name} />
                </g>;
        }}>
          </Sankey>
        </ResponsiveContainer>
        {tip && <div className="pointer-events-none absolute z-30 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs shadow-lg" style={{
        left: tip.x + 14,
        top: tip.y + 14
      }}>
            <div className="font-semibold text-slate-900">{tip.title}</div>
            <div className="text-slate-600">{fmt(tip.value, 3)} tCO₂e</div>
          </div>}
        </div>}
    </Card>;
}
function GapRows({
  rows
}) {
  return <table className="w-full min-w-[520px] text-left text-sm">
      <thead className="tbl-head"><tr><th className="pl-5">Product · item</th><th>Supplier</th><th className="pr-6 text-right">Share</th><th className="pr-5">Why</th></tr></thead>
      <tbody>
        {rows.map((g, i) => <tr key={i} className="border-t border-slate-100">
            <td className="py-2 pl-5"><Link className="hover:underline" to={`/supplier-assessment/pcf/products/${g.product_id}`}>{g.product} · {g.item}</Link></td>
            <td>{g.supplier}</td>
            <td className="pr-6 text-right tabular-nums">{fmt(g.share_pct, 0)}%</td>
            <td className="pr-5"><Badge tone={STATUS_TONE[g.status] || "slate"}>{g.reason}</Badge></td>
          </tr>)}
      </tbody>
    </table>;
}
function Gaps({
  gaps
}) {
  const [all, setAll] = useState(false);
  return <div id="gaps">
      <Card title="Gaps" subtitle={`${gaps.length} not in the total`} right={gaps.length > 8 ? <button onClick={() => setAll(true)} className="text-xs font-medium text-brand-700 hover:underline">Show all {gaps.length}</button> : undefined}>
        <div className="-mx-5 -mb-5 overflow-x-auto"><GapRows rows={gaps.slice(0, 8)} /></div>
      </Card>
      {all && <Modal wide title={`All gaps (${gaps.length})`} onClose={() => setAll(false)}><div className="overflow-x-auto rounded-xl bg-white py-2"><GapRows rows={gaps} /></div></Modal>}
    </div>;
}
const VIEWS = [{
  id: "overview",
  label: "Overview"
}, {
  id: "drill",
  label: "Drill down"
}, {
  id: "compare",
  label: "Compare"
}];
export default function Dashboard() {
  const [year, setYear] = useState("");
  const [params, setParams] = useSearchParams();
  const view = VIEWS.find(v => v.id === params.get("view"))?.id || "overview";
  const setView = v => setParams(v === "overview" ? {} : {
    view: v
  }, {
    replace: true
  });
  const q = useQuery({
    queryKey: ["dashboard", year],
    queryFn: () => api.get(`/customer/dashboard${year ? `?year=${year}` : ""}`)
  });
  const d = q.data;
  if (!d) return <div className="text-slate-500">Loading...</div>;
  const empty = d.products.length === 0;
  const sankey = d.sankey.links.length ? d.sankey : null;
  const funnel = ["Assigned", "In progress", "Submitted", "Returned", "Approved"].map(s => ({
    status: s,
    n: d.funnel[s] || 0
  }));
  const funnelColor = {
    Assigned: SLATE,
    "In progress": BLUE,
    Submitted: AMBER,
    Returned: RED,
    Approved: GREEN
  };
  return <>
      <PageHeader icon={<LayoutDashboard size={22} />} title="PCF Footprint" subtitle="Purchased goods, from approved supplier footprints only." right={<div className="flex flex-wrap items-center gap-2">

          {!empty && <ExportButtons year={year} />}
          <Select value={year} onChange={e => setYear(e.target.value ? Number(e.target.value) : "")} className="!w-36"><option value="">All years</option>{d.years.map(y => <option key={y} value={y}>{y}</option>)}</Select>
        </div>} />
      {!empty && <div className="mb-5 flex gap-1 border-b border-slate-200">
          {VIEWS.map(v => <button key={v.id} onClick={() => setView(v.id)} className={cx("-mb-px border-b-2 px-4 py-2 text-sm font-medium", view === v.id ? "border-brand-800 text-brand-800" : "border-transparent text-slate-500 hover:text-slate-800")}>{v.label}</button>)}
          <span className="ml-auto self-center pb-1 text-xs text-slate-400">{view === "overview" ? "" : view === "drill" ? "Click a row to go one level deeper" : "Put 2 to 4 side by side"}</span>
        </div>}
      {empty ? <Empty title="No products yet">Create a product, split its items between suppliers and assign it.<DemoLoader /></Empty> : view !== "overview" ? <AnalysisView key={`${view}-${params.get("by") || ""}`} tab={view} year={year} start={params.get("by") || ""} /> : <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Kpi label="Total footprint" value={fmt(d.scope3_t, 1)} unit="tCO₂e" icon={<Layers size={14} />} hint={d.coverage_pct < 99.9 ? "Counted part only" : undefined} />
            <Kpi label="Coverage" value={fmt(d.coverage_pct, 0)} unit="%" accent={d.coverage_pct >= 80 ? GREEN : AMBER} />
            <Kpi label="Waiting for review" value={d.awaiting_review} accent={AMBER} icon={<ClipboardCheck size={14} />} hint={<Link className="underline" to="/supplier-assessment/pcf/assignments">Open assignments</Link>} />
            <Kpi label="Overdue tasks" value={d.overdue} accent={d.overdue ? RED : GREEN} icon={<Clock size={14} />} />
            <Kpi label="Open CAPs" value={d.caps.open} accent={d.caps.overdue ? RED : BLUE} icon={<ShieldAlert size={14} />} hint={<><Link className="underline" to="/supplier-assessment/pcf/suppliers?tab=caps">{d.caps.overdue} overdue</Link> · {fmt(d.caps.emissions_t, 1)} tCO₂e</>} />
          </div>

          <div className="grid items-stretch gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2"><Breakdown d={d} /></div>
            <Card className="h-full" title="Products" subtitle="Top 5 by tCO₂e per year · coverage" right={<Link className="text-xs font-medium text-brand-700 hover:underline" to="/supplier-assessment/pcf/products">View all</Link>}>
              <ul className="-my-2 divide-y divide-slate-100">
                {[...d.products].sort((a, b) => b.total_t - a.total_t).slice(0, 5).map(p => <li key={p.id} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <div className="min-w-0"><Link className="block truncate font-medium text-brand-700 hover:underline" to={`/supplier-assessment/pcf/products/${p.id}`}>{p.name}</Link><div className="text-xs text-slate-500">{fmt(p.per_unit_kg, 1)} kg per unit · {fmt(p.volume, 0)} {p.unit}</div></div>
                    <div className="flex shrink-0 items-center gap-2"><span className="font-medium tabular-nums">{fmt(p.total_t, 1)}</span><Badge tone={p.coverage_pct >= 99.9 ? "green" : p.coverage_pct > 0 ? "amber" : "red"}>{fmt(p.coverage_pct, 0)}%</Badge></div>
                  </li>)}
              </ul>
            </Card>
          </div>

          <div className="grid items-stretch gap-4 lg:grid-cols-3">
            <div className="lg:col-span-2">{d.by_item.length > 0 && <ItemCompare items={d.by_item} />}</div>
            <Card className="h-full" title="Task progress" subtitle="Tasks by status">
              <div className="relative h-full min-h-[170px]"><div className="absolute inset-0"><ResponsiveContainer width="100%" height="100%">
                <BarChart data={funnel} margin={{
              top: 4,
              left: -20,
              right: 4
            }}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="status" tick={{
                fontSize: 10
              }} interval={0} tickFormatter={v => v === "In progress" ? "Active" : v} />
                  <YAxis allowDecimals={false} tick={{
                fontSize: 11
              }} />
                  <Tooltip isAnimationActive={false} wrapperStyle={{
                pointerEvents: "none"
              }} />
                  <Bar dataKey="n" radius={[4, 4, 0, 0]}>{funnel.map(f => <Cell key={f.status} fill={funnelColor[f.status]} />)}</Bar>
                </BarChart>
              </ResponsiveContainer></div></div>
            </Card>
          </div>

          {sankey && <Flow sankey={sankey} />}

          {d.gaps.length > 0 && <Gaps gaps={d.gaps} />}
        </div>}
    </>;
}
function DemoLoader() {
  const qc = useQueryClient();
  const readOnly = useContext(ReadOnlyContext);
  const [state, setState] = useState("idle");
  const [err, setErr] = useState("");
  if (readOnly) return null;
  const load = async () => {
    setState("running");
    setErr("");
    try {
      await api.post("/customer/demo/load");
      for (;;) {
        await new Promise(r => setTimeout(r, 3000));
        const st = await api.get("/customer/demo/status");
        if (st.state === "done") break;
        if (st.state === "failed") throw new Error(st.log.join(" "));
      }
      qc.invalidateQueries();
      setState("done");
    } catch (e) {
      setErr(e.message);
      setState("idle");
    }
  };
  return <div className="mt-4">
      <Button onClick={load} disabled={state === "running"} data-testid="pcf-load-demo-button">{state === "running" ? "Loading demo data..." : "Load demo data"}</Button>
      {err && <p className="mt-2 text-sm text-red-600">{err}</p>}
    </div>;
}
function ExportButtons({
  year
}) {
  const nav = useNavigate();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const excel = async () => {
    setBusy(true);
    setErr("");
    try {
      await api.download(`/customer/export.xlsx${year ? `?year=${year}` : ""}`, "value-chain-footprint.xlsx");
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return <>
      {err && <span className="text-xs text-red-600">{err}</span>}
      <Button variant="outline" disabled={busy} onClick={excel}><FileSpreadsheet size={15} />{busy ? "Preparing..." : "Excel"}</Button>
      <Button variant="outline" onClick={() => nav(`/supplier-assessment/pcf/report?print=1${year ? `&year=${year}` : ""}`)}><FileDown size={15} />PDF report</Button>
    </>;
}