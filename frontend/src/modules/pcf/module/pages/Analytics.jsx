import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Boxes, CheckCircle2, Flame, Leaf, ShieldCheck } from "lucide-react";
import { api, fmt } from "../api";
import { ChartCard, DashboardHeader, ErrorNote, KpiCard, Loading, LegendRow } from "../../ui";
import { QualityBadge, STAGE } from "../shared";
const GATE = ["materials", "packaging", "inbound_transport", "manufacturing"];
export default function Analytics() {
  const nav = useNavigate();
  const q = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => api.get("/dashboard")
  });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <div className="p-6"><ErrorNote error={q.error} /></div>;
  const d = q.data;
  const intens = d.products.filter(p => p.gate_intensity_per_kg !== null).map(p => ({
    name: p.sku || p.name,
    full: p.name,
    id: p.id,
    v: +(p.gate_intensity_per_kg ?? 0).toFixed(3)
  })).sort((a, b) => b.v - a.v);
  const mix = d.products.map(p => ({
    name: p.sku || p.name,
    id: p.id,
    ...Object.fromEntries(GATE.map(k => [k, p.gate_total ? +(p.stages[k] / p.gate_total * 100).toFixed(1) : 0]))
  }));
  const pie = GATE.map(k => ({
    key: k,
    name: STAGE[k].label,
    value: +((d.gate_mix[k] ?? 0) * 100).toFixed(1)
  }));
  return <div>
      <DashboardHeader title="Org1 · Product Carbon Footprint Dashboard" subtitle="Reference year 2026 · ISO 14067 · cradle-to-gate comparison across products" />
      <div className="space-y-5 p-6">
        <div className="grid grid-cols-2 gap-5 xl:grid-cols-5">
          <KpiCard label="Products assessed" value={d.count} icon={<Boxes size={18} />} accent="green" delta={`${d.products.filter(p => p.boundary === "cradle-to-grave").length} cradle-to-grave · ${d.products.filter(p => p.boundary !== "cradle-to-grave").length} cradle-to-gate`} />
          <KpiCard label="Verified" value={d.verified} unit={`of ${d.count}`} icon={<ShieldCheck size={18} />} accent="teal" bar={d.count ? d.verified / d.count : 0} delta={`${d.products.filter(p => p.status === "In review").length} in review · ${d.products.filter(p => p.status === "Draft").length} draft`} />
          <KpiCard label="Avg primary data share" value={fmt.pct(d.avg_pds, 0)} icon={<CheckCircle2 size={18} />} accent="blue" bar={d.avg_pds} delta="Share of cradle-to-gate emissions from supplier or site data" />
          <KpiCard label="Avg data quality" value={d.avg_dqr ? d.avg_dqr.toFixed(2) : "–"} unit="DQR" icon={<Leaf size={18} />} accent="lime" delta="1 = best, 3 = worst" />
          <KpiCard label="Highest gate intensity" value={intens[0] ? fmt.kg(intens[0].v) : "–"} unit="kgCO₂e/kg" icon={<Flame size={18} />} accent="orange" delta={intens[0]?.full} />
        </div>
        <div className="grid items-stretch gap-5 xl:grid-cols-3">
          <ChartCard title="Carbon intensity by product" subtitle="Cradle-to-gate kgCO₂e per kg of product – comparable across boundaries" accent="orange" className="h-full xl:col-span-2">
            <div className="min-h-[18rem] flex-1">
              <ResponsiveContainer>
                <BarChart data={intens} layout="vertical" margin={{
                left: 20,
                right: 30
              }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#e5e7eb" />
                  <XAxis type="number" tick={{
                  fontSize: 12
                }} />
                  <YAxis type="category" dataKey="name" tick={{
                  fontSize: 12
                }} width={110} />
                  <Tooltip formatter={v => [`${v} kgCO₂e/kg`, "Intensity"]} labelFormatter={(_, pl) => pl?.[0]?.payload.full} />
                  <Bar dataKey="v" maxBarSize={30} radius={[0, 6, 6, 0]} fill="#16a34a" cursor="pointer" onClick={x => nav(`/pcf-studio/products/${x.id}`)} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
          <ChartCard title="Where cradle-to-gate emissions come from" subtitle="Average stage share across products" accent="purple" className="h-full">
            <div className="relative h-44">
              <ResponsiveContainer>
                <PieChart><Pie data={pie} dataKey="value" innerRadius={55} outerRadius={80} paddingAngle={1}>{pie.map(x => <Cell key={x.key} fill={STAGE[x.key].color} />)}</Pie>
                  <Tooltip formatter={v => `${v}%`} /></PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-auto space-y-1.5 pt-3">{pie.map(x => <LegendRow key={x.key} color={STAGE[x.key].color} label={x.name} value={`${x.value}%`} />)}</div>
          </ChartCard>
        </div>
        <div className="grid items-stretch gap-5 xl:grid-cols-3">
          <ChartCard title="Stage mix per product" subtitle="Share of each product's cradle-to-gate footprint" accent="blue" className="h-full xl:col-span-2">
            <div className="min-h-[18rem] flex-1">
              <ResponsiveContainer>
                <BarChart data={mix} margin={{
                right: 10
              }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
                  <XAxis dataKey="name" tick={{
                  fontSize: 12
                }} /><YAxis unit="%" tick={{
                  fontSize: 12
                }} domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} allowDataOverflow />
                  <Tooltip formatter={(v, k) => [`${v}%`, STAGE[k]?.label ?? k]} />
                  <Legend formatter={k => STAGE[k]?.label ?? k} wrapperStyle={{
                  fontSize: 12
                }} />
                  {GATE.map(k => <Bar key={k} dataKey={k} stackId="a" maxBarSize={70} fill={STAGE[k].color} />)}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>
          <ChartCard title="Material hotspots" subtitle="Factors driving the most emissions across products" accent="red" className="h-full">
            <div className="space-y-2">
              {d.material_hotspots.slice(0, 5).map(m => <div key={m.name} className="rounded-lg border border-line px-3 py-2 text-[13px]">
                  <div className="flex items-center justify-between gap-2"><span className="truncate font-medium" title={m.name}>{m.name}</span><QualityBadge q={m.quality} /></div>
                  <div className="mt-1.5 flex items-center gap-2"><div className="h-1.5 flex-1 rounded-full bg-gray-100"><div className="h-1.5 rounded-full bg-red-500" style={{
                    width: `${Math.min(100, m.co2e_share_sum / (d.count || 1) * 100)}%`
                  }} /></div>
                    <span className="w-24 text-right text-xs text-ink-soft">{m.products} product{m.products > 1 ? "s" : ""}</span></div>
                </div>)}
            </div>
          </ChartCard>
        </div>
      </div>
    </div>;
}