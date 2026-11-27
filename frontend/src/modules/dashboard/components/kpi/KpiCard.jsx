/**
 * KpiCard — premium card with title, animated value, trend % vs previous period.
 */
import React from 'react';
import { TrendingUp, TrendingDown, Minus, ArrowUpRight, ArrowDownRight } from 'lucide-react';
import AnimatedNumber from '../shared/AnimatedNumber';
import { decimalsForUnit, formatNumber } from '../../services/numberFormat';

export default function KpiCard({
  title,
  value,
  unit = 'tCO₂e',
  decimals,
  deltaPct = null,           // % change vs previous period
  invertedColor = false,     // for "Total Sinks" — positive delta is GOOD (green up arrow ok)
  sparkData = [],
  sparkColor = '#10B981',
  icon: Icon,
  rightSlot = null,
  rightSlotBelow = false,
  loading = false,
  ariaLabel,
  comparisonLabel,
  emptyLabel = 'Not available',
}) {
  const trend =
    deltaPct == null ? 'flat' :
    Math.abs(deltaPct) < 0.5 ? 'flat' :
    deltaPct > 0 ? 'up' : 'down';

  // For emissions, going UP is bad (red); for sinks/reductions, up is good.
  const isPositiveTrend = invertedColor ? trend === 'up' : trend === 'down';
  const trendColor =
    trend === 'flat' ? 'text-stone-500' :
    isPositiveTrend ? 'text-emerald-600' : 'text-rose-600';

  const TrendIcon = trend === 'flat' ? Minus : (trend === 'up' ? ArrowUpRight : ArrowDownRight);

  return (
    <div
      className="dash-card dash-rise relative overflow-hidden p-4 group"
      data-testid={`kpi-card-${title.toLowerCase().replace(/\s+/g, '-')}`}
      aria-label={ariaLabel || title}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {Icon && <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg" style={{ backgroundColor: `${sparkColor}15` }}><Icon className="h-4 w-4" style={{ color: sparkColor }} aria-hidden="true" /></div>}
          <p className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">{title}</p>
        </div>
        {!rightSlotBelow && rightSlot}
      </div>
      {rightSlotBelow && rightSlot && (
        <div className="absolute right-3 top-10 w-[84px]" data-testid={`kpi-control-${title.toLowerCase().replace(/\s+/g, '-')}`}>
          {rightSlot}
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-baseline gap-x-1.5">
        <div className="min-w-0">
          <div className="font-num text-[28px] font-semibold leading-9 text-stone-900" data-testid={`kpi-value-${title.toLowerCase().replace(/\s+/g, '-')}`}>
            {loading ? (
              <span className="inline-block h-8 w-24 bg-stone-200 rounded animate-pulse" />
            ) : value == null || !Number.isFinite(Number(value)) ? (
              <span className="text-base font-medium text-stone-400">{emptyLabel}</span>
            ) : (
              <AnimatedNumber value={value} decimals={decimals ?? decimalsForUnit(unit)} />
            )}
          </div>
        </div>
        {!loading && value != null && Number.isFinite(Number(value)) && <span className="text-[11px] font-medium text-stone-500">{unit}</span>}
      </div>
      {deltaPct != null && (
        <div className={`mt-1.5 flex items-center gap-1 whitespace-nowrap text-[9px] font-medium ${trendColor}`} data-testid={`kpi-comparison-delta-${title.toLowerCase().replace(/\s+/g, '-')}`}>
          <TrendIcon className="h-3 w-3 shrink-0" />
          <span>{formatNumber(Math.abs(deltaPct))}%</span>
          <span className="font-normal text-stone-400">{comparisonLabel ? `vs ${comparisonLabel.replace(/^Compared with\s*/i, '')}` : 'vs previous period'}</span>
        </div>
      )}
    </div>
  );
}

export { TrendingUp, TrendingDown };
