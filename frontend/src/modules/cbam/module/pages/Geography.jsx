import { useState } from "react";
import { CartesianGrid, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis } from "recharts";
import { Globe2 } from "lucide-react";
import { fmt } from "../api";
import { DashboardFrame, SEQ, inkOn, seqColor, useDashboard } from "../dashboard";
import { groupGoods, useRunRows } from "../runData";
import { Badge, ChartCard, Empty, ErrorNote, Loading, Segmented } from "../../ui";
import { Choropleth } from "../../ui/Choropleth";

const METRIC = {
  embedded: { label: "Embedded tCO₂e", f: (v) => fmt.n(v, 0) },
  see: { label: "tCO₂e / t", f: (v) => fmt.n(v, 3) },
  netT: { label: "Net above free allocation tCO₂e", f: (v) => fmt.n(v, 0) },
};

export default function Geography() {
  const d = useDashboard();
  const [metric, setMetric] = useState("embedded");
  const { q, runs, goods } = useRunRows(d.year);
  const frame = (body) => <DashboardFrame title="CBAM · Supplier geography" d={d} hideFilters subtitle={`Where the emissions of your emissions reports come from, reporting year ${d.year}`}>{body}</DashboardFrame>;
  if (q.isLoading) return frame(<Loading />);
  if (q.error) return frame(<div className="p-6"><ErrorNote error={q.error} /></div>);
  if (!goods.length) return frame(<div className="p-6"><Empty icon={<Globe2 size={22} />} title={`No finished products for ${d.year}`} body="Enter quantities in a Emissions Report to see its emissions here." /></div>);

  const byCountry = groupGoods(goods, (g) => g.country).map((c) => ({ ...c, country: c.key, iso: goods.find((g) => g.country === c.key)?.iso }));
  const max = Math.max(...byCountry.map((c) => c[metric]), 0);
  const values = Object.fromEntries(byCountry.filter((c) => c.iso).map((c) => [c.iso, { value: c[metric], row: c }]));
  const products = [...new Set(goods.map((g) => g.name))];
  const byInstall = groupGoods(goods, (g) => g.installation).map((c) => ({ ...c, name: c.key, country: goods.find((g) => g.installation === c.key)?.country }));
  const cells = new Map(groupGoods(goods, (g) => `${g.installation}|${g.name}`).map((c) => [c.key, c.embedded]));
  const cellMax = Math.max(...cells.values(), 0);
  const ranking = groupGoods(goods, (g) => g.runId).map((r) => ({ ...r, run: runs.find((x) => x.run.id === r.key)?.run })).filter((r) => r.run);
  const points = goods.map((g) => ({ name: g.name, country: g.country, mass: g.quantity, intensity: g.see, embedded: g.direct + g.indirect }));

  return frame(
    <div className="space-y-5 p-6">
      <ChartCard title="Where embedded emissions come from" subtitle="Country of the installation that produces the goods" accent="green"
        right={<Segmented value={metric} onChange={setMetric} options={Object.keys(METRIC).map((m) => ({ value: m, label: METRIC[m].label }))} />}>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div data-testid="geo-map">
            <Choropleth values={values} selected={new Set(byCountry.map((c) => c.iso).filter(Boolean))} color={(v) => seqColor(v, max)}
              tooltip={(c) => (
                <div className="space-y-0.5">
                  <div className="font-semibold">{c.country}</div>
                  <div className="flex justify-between gap-4"><span className="text-ink-soft">Embedded</span><span className="tabular-nums">{fmt.n(c.embedded, 0)} tCO₂e</span></div>
                  <div className="flex justify-between gap-4"><span className="text-ink-soft">Intensity</span><span className="tabular-nums">{fmt.n(c.see, 3)} t/t</span></div>
                  <div className="flex justify-between gap-4"><span className="text-ink-soft">Tonnes</span><span className="tabular-nums">{fmt.n(c.quantity, 0)} t</span></div>
                </div>
              )} />
            <div className="mt-2 flex items-center gap-2 text-[11px] text-ink-soft">
              <span>{METRIC[metric].label}</span>
              <div className="flex h-2.5 w-56 overflow-hidden rounded">{SEQ.slice(1).map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</div>
            </div>
          </div>
          <div className="divide-y divide-line" data-testid="geo-countries">
            {byCountry.map((c, i) => (
              <div key={c.country} className="flex items-center gap-3 py-2">
                <span className="w-5 text-right text-xs tabular-nums text-ink-soft">{i + 1}</span>
                <span className="h-3 w-3 shrink-0 rounded-sm border border-line" style={{ background: seqColor(c[metric], max) }} />
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{c.country}</span>
                <span className="text-[13px] font-semibold tabular-nums">{METRIC[metric].f(c[metric])}</span>
              </div>
            ))}
          </div>
        </div>
      </ChartCard>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <ChartCard title="Heat matrix · installation × Finished Products" subtitle="Embedded tCO₂e per cell; darker = more" accent="teal">
          <div className="overflow-x-auto" data-testid="geo-heat">
            <div className="grid gap-[2px] text-[12px]" style={{ gridTemplateColumns: `minmax(110px,1.2fr) repeat(${products.length}, minmax(76px,1fr))` }}>
              <span />
              {products.map((c) => <span key={c} className="truncate px-1 pb-1 text-center text-[11px] font-semibold text-ink-soft" title={c}>{c}</span>)}
              {byInstall.map((r) => (
                <div key={r.name} className="contents">
                  <span className="truncate py-2 pr-2 font-medium" title={`${r.name} · ${r.country}`}>{r.name}</span>
                  {products.map((c) => {
                    const v = cells.get(`${r.name}|${c}`) ?? 0, bg = seqColor(v, cellMax);
                    return <span key={c} title={`${r.name} · ${c}: ${fmt.n(v, 0)} tCO₂e`} className="flex items-center justify-center rounded py-2 tabular-nums" style={{ background: bg, color: inkOn(bg) }}>{v ? fmt.n(v, 0) : ""}</span>;
                  })}
                </div>
              ))}
            </div>
          </div>
        </ChartCard>

        <ChartCard title="Volume vs intensity" subtitle="Each bubble is a finished product; size = embedded emissions." accent="purple">
          <div className="h-[300px]" data-testid="geo-scatter">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 10, right: 16, bottom: 18, left: 0 }}>
                <CartesianGrid strokeDasharray="4 4" stroke="#e5e7eb" />
                <XAxis type="number" dataKey="mass" name="Tonnes" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} tickFormatter={(v) => fmt.n(v, 0)}
                  label={{ value: "Tonnes of product", position: "insideBottom", offset: -8, fontSize: 11, fill: "#64748b" }} />
                <YAxis type="number" dataKey="intensity" name="Intensity" tick={{ fontSize: 11, fill: "#64748b" }} tickLine={false} width={44} domain={["auto", "auto"]}
                  label={{ value: "tCO₂e/t", angle: -90, position: "insideLeft", fontSize: 11, fill: "#64748b" }} />
                <ZAxis type="number" dataKey="embedded" range={[80, 900]} />
                <Tooltip cursor={{ strokeDasharray: "3 3" }} content={({ payload }) => {
                  const p = payload?.[0]?.payload;
                  return p ? <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-lg"><div className="font-semibold">{p.name}</div><div>{p.country}</div>
                    <div className="tabular-nums">{fmt.n(p.mass, 0)} t · {fmt.n(p.intensity, 3)} t/t · {fmt.n(p.embedded, 0)} tCO₂e</div></div> : null;
                }} />
                <Scatter data={points} fill="#1e3a8a" fillOpacity={0.6} stroke="#fff" strokeWidth={2} />
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </ChartCard>
      </div>

      <ChartCard title="Supplier ranking" subtitle="Installations ranked by the embedded emissions of their finished products" accent="orange">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] [&_td]:px-3 [&_th]:px-3" data-testid="geo-ranking">
            <thead><tr><th className="th">#</th><th className="th">Installation</th><th className="th">Route</th><th className="th">Country</th><th className="th">Products</th>
              <th className="th text-right">Tonnes</th><th className="th text-right">t/t</th><th className="th text-right">SEFA</th><th className="th text-right">Embedded</th><th className="th">Data</th></tr></thead>
            <tbody>
              {ranking.map((r, i) => (
                <tr key={r.key} className="hover:bg-gray-50">
                  <td className="td text-ink-soft tabular-nums">{i + 1}</td>
                  <td className="td font-medium">{r.run.name}</td>
                  <td className="td">{r.run.route_name}</td>
                  <td className="td">{r.run.country}</td>
                  <td className="td max-w-[220px] truncate" title={r.names}>{r.names}</td>
                  <td className="td text-right tabular-nums">{fmt.n(r.quantity, 0)}</td>
                  <td className="td text-right tabular-nums">{fmt.n(r.see, 3)}</td>
                  <td className="td text-right tabular-nums">{fmt.n(r.sefa, 3)}</td>
                  <td className="td text-right font-semibold tabular-nums">{fmt.n(r.embedded, 0)}</td>
                  <td className="td"><Badge tiny tone={r.run.verification_status === "Verified" ? "green" : "blue"}>{r.run.verification_status}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {byCountry.some((c) => !c.iso) && <p className="mt-3 flex items-center gap-1.5 text-xs text-amber-700"><Globe2 size={13} />Some countries could not be placed on the map. Check the country of the installation.</p>}
      </ChartCard>
    </div>,
  );
}
