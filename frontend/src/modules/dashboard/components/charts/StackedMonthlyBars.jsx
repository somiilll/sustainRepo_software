import React, { useMemo } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceArea, LabelList } from 'recharts';
import { buildRows } from './MonthlyTrendChart';
import { formatNumber } from '../../services/numberFormat';

const totalOf = (row, series) => series.reduce((s, x) => s + (row[x.key] || 0), 0);

function TrendTooltip({ active, payload, label, rows, unit }) {
  const row = rows.find((r) => r.key === label);
  if (!active || !row || row.upcoming) return null;
  return (
    <div className="min-w-[170px] rounded-lg border border-stone-200 bg-white p-3 shadow-lg" data-testid="stacked-bars-tooltip">
      <p className="text-xs font-semibold text-stone-800">{row.label}{row.noData ? ' · No data' : ''}</p>
      <div className="mt-2 space-y-1">
        {[...payload].filter((p) => p.dataKey !== '__total').reverse().map((p) => (
          <div key={p.dataKey} className="flex items-center justify-between gap-4 text-[11px] text-stone-600">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name}</span>
            <span className="font-semibold text-stone-800">{formatNumber(Number(p.value || 0))} {unit}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Stacked monthly bars by source with legend on top, monthly totals, "No data" and "Upcoming" markers. */
export default function StackedMonthlyBars({ data, series, dateRange, unit, height = 300, testId = 'stacked-monthly-bars', summary = null }) {
  const rows = useMemo(() => buildRows(data, dateRange, series).map((r) => ({ ...r, __total: r.upcoming ? null : totalOf(r, series), __zero: r.upcoming ? null : 0 })), [data, dateRange, series]);
  const firstUpcoming = rows.find((r) => r.upcoming);
  const rowByKey = new Map(rows.map((r) => [r.key, r]));
  return (
    <div data-testid={testId}>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-stone-600">
        <div className="flex flex-wrap gap-x-4 gap-y-1" data-testid={`${testId}-legend`}>
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.name}</span>
          ))}
        </div>
        {summary && <div className="tabular-nums text-stone-500" data-testid={`${testId}-summary`}>{summary}</div>}
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={rows} margin={{ top: 24, right: 12, left: 0, bottom: 0 }} barCategoryGap="22%">
          <CartesianGrid stroke="#F5F5F4" vertical={false} />
          {firstUpcoming && (
            <ReferenceArea x1={firstUpcoming.key} x2={rows[rows.length - 1].key} fill="#F5F7F6" fillOpacity={1} ifOverflow="visible"
              label={{ value: 'Upcoming', position: 'insideTop', fill: '#A8A29E', fontSize: 11 }} />
          )}
          {rows.filter((r) => r.noData).map((r) => (
            <ReferenceLine key={r.key} x={r.key} stroke="#D6B656" strokeDasharray="3 3" label={{ value: 'No data', position: 'top', fill: '#A16207', fontSize: 10 }} />
          ))}
          <XAxis dataKey="key" tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 11, fill: '#57534E' }} tickFormatter={(k) => rowByKey.get(k)?.label} />
          <YAxis tickLine={false} axisLine={false} width={44} tick={{ fontSize: 11, fill: '#A8A29E' }} tickFormatter={(v) => formatNumber(v, Number.isInteger(v) ? 0 : 1)}
            label={{ value: unit, angle: -90, position: 'insideLeft', offset: 8, style: { textAnchor: 'middle', fill: '#78716C', fontSize: 10, fontWeight: 600 } }} />
          <Tooltip cursor={{ fill: 'rgba(0,0,0,0.03)' }} content={<TrendTooltip rows={rows} unit={unit} />} />
          {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.name} stackId="src" fill={s.color} maxBarSize={36} />)}
          <Bar dataKey="__zero" stackId="src" fill="transparent" isAnimationActive={false} legendType="none">
            <LabelList dataKey="__total" position="top" fontSize={10} fontWeight={600} fill="#44403C" formatter={(v) => (v > 0 ? formatNumber(v) : '')} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
