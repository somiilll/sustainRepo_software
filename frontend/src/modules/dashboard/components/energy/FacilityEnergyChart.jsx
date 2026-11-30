import React from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts';
import { formatNumber } from '../../services/numberFormat';
import { sourcesWithData } from './energySources';

function FacilityTooltip({ active, payload, unit }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="min-w-[190px] rounded-lg border border-stone-200 bg-white p-3 shadow-xl" data-testid="facility-energy-tooltip">
      <p className="text-xs font-semibold text-stone-800">{row.name}</p>
      <div className="mt-2 space-y-1">
        {payload.filter((p) => p.value > 0).map((p) => (
          <div key={p.dataKey} className="flex items-center justify-between gap-4 text-[11px] text-stone-600">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name}</span>
            <span className="font-semibold text-stone-800">{formatNumber(p.value)} {unit}</span>
          </div>
        ))}
      </div>
      <p className="mt-2 border-t border-stone-100 pt-1.5 text-[11px] text-stone-500">Total {formatNumber(row.total)} {unit} · Renewable {formatNumber(row.renewable_pct, 1)}%</p>
    </div>
  );
}

/** `rows` hold joules per source; values are shown in the given {unit, divisor}. */
export default function FacilityEnergyChart({ rows, unit }) {
  const sources = sourcesWithData(rows);
  const data = rows.map((r) => ({
    name: r.name,
    total: r.total / unit.divisor,
    renewable_pct: r.total > 0 ? (r.renewable / r.total) * 100 : 0,
    ...Object.fromEntries(sources.map((s) => [s.key, (r[s.key] || 0) / unit.divisor])),
  }));
  return (
    <div data-testid="facility-energy-chart">
      <ResponsiveContainer width="100%" height={Math.max(240, rows.length * 48 + 100)}>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 20, left: 10, bottom: 4 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#f5f5f4" horizontal={false} />
          <XAxis type="number" height={44} tick={{ fontSize: 10, fill: '#78716c' }} axisLine={false} tickLine={false}
            label={{ value: unit.unit, position: 'insideBottom', offset: 0, style: { fill: '#78716C', fontSize: 10, fontWeight: 600 } }} />
          <YAxis type="category" dataKey="name" tick={{ fontSize: 10, fill: '#78716c' }} width={100} axisLine={false} tickLine={false} />
          <Tooltip content={<FacilityTooltip unit={unit.unit} />} cursor={{ fill: 'rgba(0,0,0,0.03)' }} />
          <Legend verticalAlign="bottom" wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
          {sources.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} stackId="facility" fill={s.color} stroke="#fff" strokeWidth={1.5}
              barSize={22} radius={i === sources.length - 1 ? [0, 4, 4, 0] : 0} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
