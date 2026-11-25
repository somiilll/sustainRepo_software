import React, { useMemo } from "react";
import {
  Area, Bar, CartesianGrid, ComposedChart, LabelList, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { formatNumber } from '../../services/numberFormat';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const GRID = '#EEEDEA';
const MUTED = '#A8A29E';

const compact = (v) => (Math.abs(v) >= 10000 ? `${+(v / 1000).toFixed(1)}k` : Number(v).toLocaleString('en-IN', { maximumFractionDigits: 2 }));
const isMonthKey = (p) => /^\d{4}-\d{2}$/.test(p || '');

function Swatch({ item, kind }) {
  if (kind === 'bar') return <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: item.color }} />;
  return <span className="h-0 w-4 border-t-2" style={{ borderColor: item.color, borderStyle: item.dashed ? 'dashed' : 'solid' }} />;
}

function ChartTooltip({ active, payload, label, unit, series }) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((p) => !String(p.dataKey).startsWith('__') && p.value != null);
  if (!rows.length) return null;
  return (
    <div className="rounded-lg bg-stone-900 px-3 py-2 text-xs text-white shadow-lg" data-testid="chart-tooltip">
      <p className="mb-1 font-semibold">{label}</p>
      {rows.map((p) => {
        const item = series.find((s) => s.key === p.dataKey);
        const u = item?.unit ?? unit;
        return (
          <p key={p.dataKey} className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: item?.color || p.color }} />
            <span className="text-stone-300">{p.name}</span>
            <span className="ml-auto pl-3 font-semibold tabular-nums">{formatNumber(Number(p.value))}{u ? ` ${u}` : ''}</span>
          </p>
        );
      })}
    </div>
  );
}

function SingleValue({ single }) {
  const { Icon, tint, color, value, label, decimals = 2 } = single;
  return (
    <div className="flex h-full min-h-[240px] flex-col items-center justify-center text-center" data-testid="chart-single-value">
      <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl" style={{ backgroundColor: tint, color }}><Icon className="h-6 w-6" /></span>
      <p className="text-3xl font-bold text-stone-900">{value == null ? '—' : formatNumber(value, decimals)}</p>
      <p className="mt-1 text-sm font-semibold text-stone-800">{label}</p>
      <p className="mt-3 max-w-[220px] text-xs text-stone-400">No monthly trend reported for the selected filters yet.</p>
    </div>
  );
}

export const AnalyticsChartCard = ({
  className = "", headerAction, title, subtitle, data = [], series = [], chartType = "area", stacked = false,
  accent = "#1A4D2E", unit = "", yLabel = "", yLabelRight = "", testId, loading = false, showTotals = false, areaFirst = false, singleValue = null,
}) => {
  const kind = chartType === 'bar' ? 'bar' : 'line';
  const usesRight = series.some((s) => s.yAxisId === 'right');
  const rightSeries = series.find((s) => s.yAxisId === 'right');

  const { rows, lastIdx, distinct, points } = useMemo(() => {
    const last = data.reduce((acc, row, i) => (series.some((s) => Number(row[s.key]) > 0) ? i : acc), -1);
    const manyYears = data.length > 12;
    const out = data.map((row, i) => {
      const next = { ...row, label: isMonthKey(row.period) ? `${MONTHS[Number(row.period.slice(5, 7)) - 1]}${manyYears ? ` ${row.period.slice(2, 4)}` : ''}` : row.period };
      if (kind === 'line') series.forEach((s) => { if (i > last || (s.nullZero && !Number(row[s.key]))) next[s.key] = null; });
      if (showTotals) next.__total = series.reduce((t, s) => t + (Number(row[s.key]) || 0), 0);
      return next;
    });
    const values = new Set(data.flatMap((row) => series.map((s) => Number(row[s.key])).filter((v) => v > 0).map((v) => v.toFixed(4))));
    return { rows: out, lastIdx: last, distinct: values.size, points: data.filter((row) => series.some((s) => Number(row[s.key]) > 0)).length };
  }, [data, series, kind, showTotals]);

  const empty = lastIdx < 0;
  const useSingle = singleValue && !loading && (points < 2 || distinct < 2);
  const now = new Date();
  const currentKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const firstUpcoming = rows.find((r) => isMonthKey(r.period) && r.period > currentKey);
  const shaded = firstUpcoming ? [firstUpcoming.period, rows[rows.length - 1].period] : null;

  const labelOf = useMemo(() => new Map(rows.map((r) => [r.period, r.label])), [rows]);

  const renderSeries = () => series.map((item, i) => {
    const common = { key: item.key, dataKey: item.key, name: item.label, yAxisId: item.yAxisId || 'left' };
    if (kind === 'bar') {
      const isLast = i === series.length - 1;
      return (
        <Bar {...common} fill={item.color} stackId={stacked ? 'stack' : undefined} radius={stacked ? (isLast ? [5, 5, 0, 0] : 0) : [4, 4, 0, 0]} maxBarSize={stacked ? 38 : 22}>
          {stacked && showTotals && isLast && (
            <LabelList dataKey="__total" position="top" formatter={(v) => (v ? Number(v).toLocaleString('en-IN', { maximumFractionDigits: 0 }) : '')} style={{ fontSize: 11, fontWeight: 600, fill: '#44403C' }} />
          )}
        </Bar>
      );
    }
    const dot = { r: 3.5, fill: '#fff', stroke: item.color, strokeWidth: 2 };
    if (areaFirst && i === 0) {
      return <Area {...common} type="monotone" stroke={item.color} strokeWidth={2.5} fill={`url(#fill-${testId})`} dot={dot} activeDot={{ r: 5 }} connectNulls={!!item.nullZero} />;
    }
    return <Line {...common} type="monotone" stroke={item.color} strokeWidth={2.5} strokeDasharray={item.dashed ? '5 4' : undefined} dot={dot} activeDot={{ r: 5 }} connectNulls={!!item.nullZero} />;
  });

  const body = loading ? (
    <div className="h-full min-h-[260px] w-full animate-pulse rounded-md bg-stone-100" />
  ) : useSingle ? (
    <SingleValue single={singleValue} />
  ) : empty ? (
    <div className="flex h-full min-h-[260px] items-center justify-center text-sm text-stone-400">No reported data for these filters</div>
  ) : (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={rows} margin={{ top: 22, right: usesRight ? 4 : 12, left: 0, bottom: 4 }}>
        <defs>
          <linearGradient id={`fill-${testId}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={series[0]?.color} stopOpacity={0.28} />
            <stop offset="100%" stopColor={series[0]?.color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={GRID} />
        {shaded && <ReferenceArea yAxisId="left" x1={shaded[0]} x2={shaded[1]} fill="#F6F5F2" fillOpacity={1} ifOverflow="extendDomain" label={{ value: 'Upcoming', position: 'insideTop', fill: '#A8A29E', fontSize: 11 }} />}
        <XAxis dataKey="period" tickLine={false} axisLine={false} tick={{ fill: '#78716C', fontSize: 11 }} tickFormatter={(p) => labelOf.get(p) ?? p} interval={0} height={30} />
        <YAxis yAxisId="left" tickLine={false} axisLine={false} tick={{ fill: MUTED, fontSize: 11 }} tickFormatter={compact} width={yLabel ? 64 : 48}
          label={yLabel ? { value: yLabel, angle: -90, position: 'insideLeft', offset: 2, style: { textAnchor: 'middle', fill: '#78716C', fontSize: 10, fontWeight: 600 } } : undefined} />
        {usesRight && <YAxis yAxisId="right" orientation="right" tickLine={false} axisLine={false} tick={{ fill: rightSeries?.color || MUTED, fontSize: 11 }} tickFormatter={compact} width={yLabelRight ? 64 : 48}
          label={yLabelRight ? { value: yLabelRight, angle: 90, position: 'insideRight', offset: 2, style: { textAnchor: 'middle', fill: rightSeries?.color || '#78716C', fontSize: 10, fontWeight: 600 } } : undefined} />}
        <Tooltip content={<ChartTooltip unit={unit} series={series} />} cursor={{ fill: 'rgba(120,113,108,0.06)' }} />
        {renderSeries()}
      </ComposedChart>
    </ResponsiveContainer>
  );

  return (
    <section data-testid={testId} className={`relative flex min-w-0 flex-col overflow-hidden rounded-2xl border border-stone-200/70 bg-white p-6 shadow-sm ${className}`}>
      <div className="absolute inset-x-0 top-0 h-[3px]" style={{ background: `linear-gradient(90deg, ${accent}, ${accent}22)` }} />
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-stone-900">{title}</h3>
          {subtitle && <p className="mt-1 text-xs text-stone-500">{subtitle}</p>}
        </div>
        {headerAction}
      </div>
      <div className="min-h-[280px] min-w-0 flex-1">{body}</div>
      {!useSingle && series.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs text-stone-600" data-testid={`${testId}-legend`}>
          {series.map((s) => <span key={s.key} className="flex items-center gap-1.5"><Swatch item={s} kind={kind} />{s.label}</span>)}
        </div>
      )}
    </section>
  );
};
