/**
 * PremiumKpiCard — Premium KPI card for BRSR Dashboard
 */
import React from 'react';
import { Target, Minus, ArrowUpRight, ArrowDownRight, Activity, UserRound } from 'lucide-react';
import { Card } from '../../../../components/ui/card';
import AnimatedNumber from '../../components/shared/AnimatedNumber';
import TrendArrow from '../../components/shared/TrendArrow';
import { decimalsForUnit, formatNumber } from '../../services/numberFormat';

function Sparkline({ data, color, tall }) {
  const w = 240, h = tall ? 64 : 36;
  const max = Math.max(...data), min = Math.min(...data), span = max - min || 1;
  const pts = data.map((v, i) => [(i / (data.length - 1)) * w, h - 4 - ((v - min) / span) * (h - 8)]);
  const line = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const id = `spark-${color.replace('#', '')}`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className={`mt-4 w-full ${tall ? 'h-16' : 'h-9'}`} preserveAspectRatio="none" aria-hidden="true" data-testid="kpi-sparkline">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity="0.25" /><stop offset="100%" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <polygon points={`0,${h} ${line} ${w},${h}`} fill={`url(#${id})`} />
      <polyline points={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export default function PremiumKpiCard({
  title,
  value,
  unit,
  intensityValue,
  intensityUnit,
  showIntensity = false,
  yoyChange,
  targetValue,
  baseYearReduction,
  secondaryLabel,
  secondaryValue,
  secondaryUnit = '',
  secondaryTestId,
  sparkData = [],
  icon: Icon,
  accentColor = '#10B981',
  loading = false,
  actionSlot,
  invertedTrend = true,
  decimals,
  isCount = false,
  hero = false,
  className = '',
}) {
  const displayValue = showIntensity && intensityValue != null ? intensityValue : value;
  const displayUnit = showIntensity && intensityUnit ? intensityUnit : unit;
  const displayDecimals = decimals ?? (isCount ? 0 : decimalsForUnit(displayUnit));

  const trend = yoyChange == null ? 'flat' : Math.abs(yoyChange) < 0.5 ? 'flat' : yoyChange > 0 ? 'up' : 'down';
  const isPositiveTrend = invertedTrend ? trend === 'down' : trend === 'up';
  const trendColor = trend === 'flat' ? 'text-stone-500' : isPositiveTrend ? 'text-emerald-600' : 'text-rose-600';
  const TrendIcon = trend === 'flat' ? Minus : trend === 'up' ? ArrowUpRight : ArrowDownRight;
  
  // TrendArrow color: for emissions, up is bad (red), down is good (green)
  const trendArrowColor = invertedTrend
    ? (trend === 'up' ? '#EF4444' : '#10B981')
    : (trend === 'up' ? '#10B981' : '#EF4444');
  const secondaryNumericValue = Number(secondaryValue);
  const secondaryStatusDotClass = !Number.isFinite(secondaryNumericValue)
    ? 'bg-stone-400'
    : secondaryNumericValue < 30
      ? 'bg-rose-500'
      : secondaryNumericValue < 50
        ? 'bg-amber-400'
        : 'bg-emerald-500';

  return (
    <Card
      className={`dash-card dash-rise relative overflow-hidden ${hero ? 'p-7' : 'p-5'} group ${className}`}
      data-testid={`kpi-${title.toLowerCase().replace(/\s+/g, '-')}`}
    >
      {actionSlot && (
        <div className="absolute top-3 right-3 z-10" onClick={(e) => e.stopPropagation()}>
          {actionSlot}
        </div>
      )}
      <div className="flex items-center gap-3 mb-4">
        <div
          className="p-2.5 rounded-xl transition-transform group-hover:scale-105"
          style={{ backgroundColor: `${accentColor}15` }}
        >
          <Icon className="w-5 h-5" style={{ color: accentColor }} />
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-stone-500">{title}</p>
      </div>

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {loading ? (
            <div className="h-9 w-28 bg-stone-100 rounded animate-pulse" />
          ) : (
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <span className={`font-num font-semibold text-stone-900 ${hero ? 'text-5xl' : 'text-[28px] leading-9'}`}>
                <AnimatedNumber value={displayValue || 0} decimals={displayDecimals} />
              </span>
              <span className="text-sm text-stone-400 font-medium">{displayUnit}</span>
            </div>
          )}
          
          {yoyChange != null && trend !== 'flat' && (
            <div className={`mt-2 flex items-center gap-1 text-xs font-medium ${trendColor}`}>
              <TrendIcon className="w-3.5 h-3.5" />
              <span>{formatNumber(Math.abs(yoyChange))}%</span>
              <span className="text-stone-400 font-normal">vs prev period</span>
            </div>
          )}
        </div>
        
        {trend !== 'flat' && <TrendArrow trend={trend} color={trendArrowColor} />}
      </div>

      {secondaryLabel && <div className="absolute right-5 top-[3.75rem] text-right"><div className="flex items-center justify-end gap-1.5 text-sm font-medium text-stone-600" data-testid={`${secondaryTestId}-label`}><span>{secondaryLabel}</span><UserRound className="h-4 w-4 text-violet-600" aria-hidden="true" /></div><div className="mt-2 flex items-center justify-end gap-2"><span className={`h-3 w-3 rounded-full ${secondaryStatusDotClass}`} data-testid={`${secondaryTestId}-status`} /><p className="text-xl font-bold text-stone-900 tabular-nums" data-testid={secondaryTestId}>{secondaryValue != null ? `${formatNumber(secondaryNumericValue)}${secondaryUnit}` : '—'}</p></div></div>}

      {targetValue != null && (
        <div className="flex items-center gap-2 text-xs mt-3">
          <Target className="w-3.5 h-3.5 text-stone-400" />
          <span className="text-stone-500">Target:</span>
          <span className="font-semibold text-stone-700">{formatNumber(targetValue)} {unit}</span>
        </div>
      )}

      {sparkData.length > 1 && <Sparkline data={sparkData} color={accentColor} tall={hero} />}

      {baseYearReduction != null && (
        <div className="flex items-center gap-2 text-xs mt-2">
          <Activity className="w-3.5 h-3.5 text-stone-400" />
          <span className="text-stone-500">vs Base Year:</span>
          <span className={`font-semibold ${baseYearReduction <= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
            {baseYearReduction > 0 ? '+' : ''}{formatNumber(baseYearReduction)}%
          </span>
        </div>
      )}

    </Card>
  );
}
