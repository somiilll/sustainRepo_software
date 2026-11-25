/**
 * MonthlyTrendChart — smooth multi-series monthly trend across the full selected period.
 * Months with no data show a dashed "No data" marker; months still to come are shaded "Upcoming".
 */
import React, { useMemo } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceArea } from 'recharts';
import { formatNumber } from '../../services/numberFormat';

const MAX_AXIS_MONTHS = 36;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthKey = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;

function axisMonths(dateRange, data) {
  const from = dateRange?.from ? new Date(dateRange.from) : null;
  const to = dateRange?.to ? new Date(dateRange.to) : null;
  if (from && to) {
    const months = [];
    const cursor = new Date(from.getFullYear(), from.getMonth(), 1);
    while (cursor <= to && months.length <= MAX_AXIS_MONTHS) {
      months.push({ key: monthKey(cursor), year: cursor.getFullYear(), month: cursor.getMonth() });
      cursor.setMonth(cursor.getMonth() + 1);
    }
    if (months.length <= MAX_AXIS_MONTHS) return months;
  }
  return data.map((d) => ({ key: d.period, year: Number(d.period.slice(0, 4)), month: Number(d.period.slice(5, 7)) - 1 }));
}

export function buildRows(data, dateRange, series) {
  const byPeriod = new Map(data.map((d) => [d.period, d]));
  const currentKey = monthKey(new Date());
  return axisMonths(dateRange, data).map((m, i) => {
    const showYear = i === 0 || m.month === 0;
    const label = showYear ? `${MONTH_NAMES[m.month]} '${String(m.year).slice(2)}` : MONTH_NAMES[m.month];
    const upcoming = m.key > currentKey;
    const entry = byPeriod.get(m.key);
    const hasData = entry?.__hasData ?? series.some((x) => Number(entry?.[x.key] || 0) > 0);
    const row = { label, key: m.key, upcoming, noData: !upcoming && !hasData };
    series.forEach((s) => { row[s.key] = upcoming || !hasData ? null : Number(entry?.[s.key] || 0); });
    return row;
  });
}

function TrendTooltip({ active, payload, label, rows, decimals }) {
  const row = rows.find((r) => r.key === label);
  if (!active || !row || row.upcoming) return null;
  return (
    <div className="min-w-[170px] rounded-lg border border-stone-200 bg-white p-3 shadow-lg" data-testid="monthly-trend-tooltip">
      <p className="text-xs font-semibold text-stone-800">{row.label}{row.noData ? ' · No data' : ''}</p>
      <div className="mt-2 space-y-1">
        {payload.map((item) => (
          <div key={item.dataKey} className="flex items-center justify-between gap-4 text-[11px] text-stone-600">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: item.color }} />{item.name}</span>
            <span className="font-semibold text-stone-800">{formatNumber(Number(item.value || 0), decimals)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function MonthlyTrendChart({ data = [], series = [], dateRange, yLabel, decimals = 2, height = 280, testId = 'monthly-trend-chart', emptyMessage = 'No trend data', legendTop = false, compact = false }) {
  const rows = useMemo(() => buildRows(data || [], dateRange, series), [data, dateRange, series]);
  const firstUpcoming = rows.find((r) => r.upcoming);
  const rowByKey = new Map(rows.map((r) => [r.key, r]));

  const legend = (
      <div className={`flex gap-4 text-[11px] ${legendTop ? 'mb-2' : 'mt-1 justify-center'}`} data-testid={`${testId}-legend`}>
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5" style={{ color: s.color }}>
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name}
          </span>
        ))}
      </div>
  );

  if (!rows.length) {
    return (
      <div className="flex items-center justify-center h-[260px] text-sm text-stone-400" data-testid={`${testId}-empty`}>
        {emptyMessage}
      </div>
    );
  }

  return (
    <div data-testid={testId}>
      {legendTop && legend}
      {firstUpcoming && (
        <style>{`[data-testid="${testId}"] .recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-label:nth-child(n+${rows.indexOf(firstUpcoming) + 1}) text { fill: #D6D3D1 !important; }`}</style>
      )}
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={rows} margin={{ top: 20, right: 18, left: 0, bottom: 0 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`trend-grad-${testId}-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity={0.18} />
                <stop offset="100%" stopColor={s.color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid stroke="#F5F5F4" vertical={false} />
          {firstUpcoming && (
            <ReferenceArea x1={firstUpcoming.key} x2={rows[rows.length - 1].key} fill="#F5F7F6" fillOpacity={1} ifOverflow="visible"
              label={{ value: 'Upcoming', position: 'insideTop', fill: '#A8A29E', fontSize: 11 }} />
          )}
          {rows.filter((r) => r.noData).map((r) => (
            <ReferenceLine key={r.key} x={r.key} stroke="#D6B656" strokeDasharray="3 3"
              label={{ value: 'No data', position: 'top', fill: '#A16207', fontSize: compact ? 7 : 11 }} />
          ))}
          <XAxis dataKey="key" height={30} tickLine={false} axisLine={false} interval={0} tick={{ fontSize: compact ? 8 : 11, fill: '#57534E' }} tickFormatter={(key) => rowByKey.get(key)?.label} />
          <YAxis stroke="#A8A29E" fontSize={compact ? 9 : 11} width={compact ? 44 : 64} tickLine={false} axisLine={false} label={compact ? undefined : { value: yLabel, angle: -90, position: 'insideLeft', offset: 8, style: { textAnchor: 'middle', fill: '#78716C', fontSize: 10, fontWeight: 600 } }} tickFormatter={(v) => formatNumber(v, decimals > 2 ? 2 : 0)} />
          <Tooltip content={<TrendTooltip rows={rows} decimals={decimals} />} />
          {series.map((s) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.2} strokeDasharray={s.dashed ? '5 4' : undefined}
              fill={`url(#trend-grad-${testId}-${s.key})`} connectNulls={false}
              dot={{ r: 4, fill: '#fff', stroke: s.color, strokeWidth: 2 }}
              activeDot={{ r: 5, fill: '#fff', stroke: s.color, strokeWidth: 2 }} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
      {!legendTop && legend}
    </div>
  );
}
