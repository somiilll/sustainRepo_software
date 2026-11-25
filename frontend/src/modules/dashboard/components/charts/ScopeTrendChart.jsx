/**
 * ScopeTrendChart — smooth per-scope emissions trend across the full selected period.
 * Months with no entries show a dashed "No data" marker; months still to come are shaded "Upcoming".
 */
import React, { useMemo } from 'react';
import { ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceArea } from 'recharts';
import { SCOPE_COLORS } from '../../scopeColors';
import { formatNumber } from '../../services/numberFormat';

const MAX_AXIS_MONTHS = 36;
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SERIES = [
  { key: 'scope1', name: 'Scope 1', color: SCOPE_COLORS.scope1 },
  { key: 'scope2', name: 'Scope 2', color: SCOPE_COLORS.scope2 },
  { key: 'scope3', name: 'Scope 3', color: SCOPE_COLORS.scope3 },
  { key: 'biogenic', name: 'Biogenic', color: SCOPE_COLORS.biogenic },
];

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

function buildRows(data, dateRange) {
  const byPeriod = new Map(data.map((d) => [d.period, d]));
  const currentKey = monthKey(new Date());
  return axisMonths(dateRange, data).map((m, i) => {
    const showYear = i === 0 || m.month === 0;
    const label = showYear ? `${MONTH_NAMES[m.month]} '${String(m.year).slice(2)}` : MONTH_NAMES[m.month];
    const upcoming = m.key > currentKey;
    const entry = byPeriod.get(m.key);
    const hasData = SERIES.some((x) => Number(entry?.[x.key] || 0) > 0);
    const row = { label, key: m.key, upcoming, noData: !upcoming && !hasData };
    SERIES.forEach((s) => { row[s.key] = upcoming ? null : Number(entry?.[s.key] || 0); });
    return row;
  });
}

function TrendTooltip({ active, payload, label, rows }) {
  const row = rows.find((r) => r.key === label);
  if (!active || !row || row.upcoming) return null;
  return (
    <div className="min-w-[170px] rounded-lg border border-stone-200 bg-white p-3 shadow-lg" data-testid="scope-trend-tooltip">
      <p className="text-xs font-semibold text-stone-800">{row.label}{row.noData ? ' · No data' : ''}</p>
      <div className="mt-2 space-y-1">
        {payload.map((item) => (
          <div key={item.dataKey} className="flex items-center justify-between gap-4 text-[11px] text-stone-600">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: item.color }} />{item.name}</span>
            <span className="font-semibold text-stone-800">{formatNumber(Number(item.value || 0))}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ScopeTrendChart({ data = [], hasScope3 = false, dateRange, height = 280 }) {
  const rows = useMemo(() => buildRows(data || [], dateRange), [data, dateRange]);
  const series = SERIES.filter((s) => (s.key !== 'scope3' || hasScope3) && (s.key !== 'biogenic' || (data || []).some((d) => Number(d.biogenic) > 0)));
  const firstUpcoming = rows.find((r) => r.upcoming);
  const rowByKey = new Map(rows.map((r) => [r.key, r]));

  if (!rows.length) {
    return (
      <div className="flex items-center justify-center h-[260px] text-sm text-stone-400" data-testid="scope-trend-empty">
        No emissions trend data
      </div>
    );
  }

  return (
    <div data-testid="scope-trend-chart">
      {firstUpcoming && (
        <style>{`[data-testid="scope-trend-chart"] .recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-label:nth-child(n+${rows.indexOf(firstUpcoming) + 1}) text { fill: #D6D3D1 !important; }`}</style>
      )}
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={rows} margin={{ top: 20, right: 18, left: 0, bottom: 0 }}>
          <defs>
            {series.map((s) => (
              <linearGradient key={s.key} id={`trend-grad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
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
              label={{ value: 'No data', position: 'top', fill: '#A16207', fontSize: 11 }} />
          ))}
          <XAxis dataKey="key" height={30} tickLine={false} axisLine={false} interval={0} tick={{ fontSize: 11, fill: '#57534E' }} tickFormatter={(key) => rowByKey.get(key)?.label} />
          <YAxis stroke="#A8A29E" fontSize={11} width={64} tickLine={false} axisLine={false} label={{ value: 'tCO₂e', angle: -90, position: 'insideLeft', offset: 8, style: { textAnchor: 'middle', fill: '#78716C', fontSize: 10, fontWeight: 600 } }} tickFormatter={(v) => Math.round(v).toLocaleString('en-US')} />
          <Tooltip content={<TrendTooltip rows={rows} />} />
          {series.map((s) => (
            <Area key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2.2}
              fill={`url(#trend-grad-${s.key})`} connectNulls={false}
              dot={{ r: 4, fill: '#fff', stroke: s.color, strokeWidth: 2 }}
              activeDot={{ r: 5, fill: '#fff', stroke: s.color, strokeWidth: 2 }} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
      <div className="mt-1 flex justify-center gap-4 text-[11px]" data-testid="scope-trend-legend">
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5" style={{ color: s.color }}>
            <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.name}
          </span>
        ))}
      </div>
    </div>
  );
}
