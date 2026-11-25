/**
 * Water Dashboard — Premium KPI cards + 6 charts
 * Reuses esg-analytics + environment-detail APIs (same pattern as Energy/Environment).
 */
import React, { useMemo } from 'react';
import { format } from 'date-fns';
import { useAuth } from '../../contexts/AuthContext';

import StickyFilterBar from './components/filters/StickyFilterBar';
import SectionCard from './components/layout/SectionCard';
import KpiCard from './components/kpi/KpiCard';
import MonthlyTrendChart from './components/charts/MonthlyTrendChart';
import WaterSourceDonut from './components/water/WaterSourceDonut';
import WaterFlowOverview from './components/water/WaterFlowOverview';
import StackedMonthlyBars from './components/charts/StackedMonthlyBars';
import DischargeDestinations from './components/water/DischargeDestinations';
import { sourceColor, WATER_COLORS } from './components/water/waterColors';
import DischargeTreatmentDonut from './components/water/DischargeTreatmentDonut';
import TreatmentByDestination from './components/water/TreatmentByDestination';
import { DashboardExportButton } from './pdf-export';
import {
  Droplets,
  ArrowDownToLine,
  ArrowUpFromLine,
  Recycle,
  RefreshCw,
} from 'lucide-react';
import { pickVolumeUnit, inUnit } from './services/unitScale';
import { previousRange, pctChange } from './services/previousPeriod';
import { useDashboardApi } from './hooks/useDashboardApi';

function EmptyChart({ message = 'No data available' }) {
  return <div className="flex items-center justify-center h-48 text-xs text-stone-400">{message}</div>;
}

function sumWater(water) {
  const total = (key) => water.reduce((sum, w) => sum + (w[key] || 0), 0);
  const withdrawn = total('withdrawn');
  const recycled = total('recycled');
  return {
    withdrawn, consumed: total('consumed'), discharged: total('discharged'), recycled,
    recycledPct: withdrawn > 0 ? Math.min((recycled / withdrawn) * 100, 100) : 0,
  };
}

/* ══════════════════════════════════════════════ */
export default function DashboardWater({ data }) {
  const { getAuthHeader } = useAuth();
  const {
    dateRange, setDateRange, organization, facilities,
    selectedFacilities, setSelectedFacilities,
    showFilters, setShowFilters,
    showFacilityDropdown, setShowFacilityDropdown, facilityDropdownRef,
  } = data;

  const { data: esgAnalytics, loading: analyticsLoading } = useDashboardApi('esg-analytics', dateRange, selectedFacilities, getAuthHeader);
  const { data: envDetail, loading: detailLoading } = useDashboardApi('environment-detail', dateRange, selectedFacilities, getAuthHeader);
  const loading = analyticsLoading || detailLoading;

  /* ── derived data ────────────────────────── */
  const water = esgAnalytics?.water || [];

  const previous = useMemo(() => previousRange(dateRange), [dateRange]);
  const { data: previousAnalytics } = useDashboardApi('esg-analytics', previous?.range, selectedFacilities, getAuthHeader);
  const totals = useMemo(() => sumWater(water), [water]);
  const previousTotals = useMemo(() => sumWater(previousAnalytics?.water || []), [previousAnalytics]);

  const monthlyUnit = pickVolumeUnit(Math.max(0, ...water.flatMap((w) => [w.withdrawn, w.consumed, w.discharged, w.recycled].map((v) => v || 0))));
  const monthlyTrend = useMemo(() => water.map((w) => ({
    period: w.period,
    withdrawn: inUnit(w.withdrawn, monthlyUnit),
    consumed: inUnit(w.consumed, monthlyUnit),
    discharged: inUnit(w.discharged, monthlyUnit),
    recycled: inUnit(w.recycled, monthlyUnit),
  })), [water, monthlyUnit]);
  const trendSeries = useMemo(() => [
    { key: 'withdrawn', name: 'Withdrawn', color: WATER_COLORS.withdrawn },
    { key: 'consumed', name: 'Consumed', color: WATER_COLORS.consumed },
    { key: 'discharged', name: 'Discharged', color: WATER_COLORS.discharged, dashed: true },
    { key: 'recycled', name: 'Recycled', color: WATER_COLORS.recycled },
  ], []);

  const rawSources = envDetail?.water_sources || [];
  const rawDischarge = envDetail?.water_discharge_sources || [];
  const treatmentByDest = envDetail?.water_discharge_treatment || [];
  const treatmentOverall = envDetail?.water_discharge_treatment_overall || { treated: 0, untreated: 0 };
  const rawMonthlySources = envDetail?.water_monthly_sources || [];
  const sourceNames = useMemo(() => {
    const keys = new Set();
    rawMonthlySources.forEach((d) => Object.keys(d).forEach((k) => { if (k !== 'period') keys.add(k); }));
    return [...keys];
  }, [rawMonthlySources]);
  const sourceTrendUnit = pickVolumeUnit(Math.max(0, ...rawMonthlySources.flatMap((d) => sourceNames.map((k) => d[k] || 0))));
  const sourceTrend = useMemo(() => rawMonthlySources.map((d) => ({
    period: d.period,
    ...Object.fromEntries(sourceNames.map((k) => [k, inUnit(d[k], sourceTrendUnit)])),
  })), [rawMonthlySources, sourceNames, sourceTrendUnit]);
  const sourceTrendSeries = useMemo(() => sourceNames.map((name, i) => ({ key: name, name, color: sourceColor(name, i) })), [sourceNames]);

  const dateRangeLabel = dateRange.from && dateRange.to
    ? `${format(dateRange.from, 'MMM yyyy')} – ${format(dateRange.to, 'MMM yyyy')}`
    : 'All time';

  if (!dateRange.from || !dateRange.to) return null;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="w-8 h-8 text-sky-500 animate-spin" />
          <p className="text-stone-500 text-sm">Loading Water Dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-8" data-testid="water-dashboard">
      <StickyFilterBar
        title={organization?.name ? `${organization.name} · Water` : 'Water Dashboard'}
        organizationLogo={organization?.logo}
        organizationName={organization?.name}
        subtitle={`Reporting: ${dateRangeLabel}`}
        showFilters={showFilters}
        setShowFilters={setShowFilters}
        filterProps={{
          facilities, selectedFacilities, setSelectedFacilities,
          dateRange, setDateRange,
          showFacilityDropdown, setShowFacilityDropdown, facilityDropdownRef,
        }}
        showExport={true}
        exportButton={
          <DashboardExportButton
            dashboardType="water"
            data={{
              water: {
                withdrawn: totals.withdrawn,
                consumed: totals.consumed,
                discharged: totals.discharged,
                recycled: totals.recycled,
              },
              analytics: esgAnalytics,
            }}
            organization={organization}
            dateRange={dateRange}
            facilities={facilities}
          />
        }
        dashboardType={data.dashboardType}
        setDashboardType={data.setDashboardType}
        esgSection={data.esgSection}
        setEsgSection={data.setEsgSection}
        showDashboardToggle={data.showDashboardToggle}
      />

      {/* ── KPI Row ────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4" data-testid="water-kpi-row">
        {[
          { key: 'withdrawn', title: 'Total Water Withdrawal', icon: ArrowDownToLine, color: WATER_COLORS.withdrawn },
          { key: 'consumed', title: 'Total Water Consumed', icon: Droplets, color: WATER_COLORS.consumed },
          { key: 'discharged', title: 'Total Water Discharged', icon: ArrowUpFromLine, color: WATER_COLORS.discharged },
        ].map((card) => {
          const unit = pickVolumeUnit(totals[card.key]);
          return (
            <KpiCard key={card.key} title={card.title} value={inUnit(totals[card.key], unit)} unit={unit.unit}
              deltaPct={pctChange(totals[card.key], previousTotals[card.key])} comparisonLabel={previous?.label}
              icon={card.icon} sparkColor={card.color} />
          );
        })}
        <KpiCard title="Water Recycled %" value={totals.recycledPct} unit="%" invertedColor
          deltaPct={pctChange(totals.recycledPct, previousTotals.recycledPct)} comparisonLabel={previous?.label}
          icon={Recycle} sparkColor={WATER_COLORS.recycled} />
      </div>

      {/* ── Row 1: Monthly Trend (large) ───── */}
      <SectionCard title="Monthly Water Trend" subtitle="Withdrawal, Consumption, Discharge & Recycled" accent={WATER_COLORS.withdrawn} testId="section-water-trend">
        {monthlyTrend.some((d) => d.withdrawn > 0 || d.consumed > 0 || d.discharged > 0 || d.recycled > 0)
          ? <MonthlyTrendChart data={monthlyTrend} series={trendSeries} dateRange={dateRange} yLabel={monthlyUnit.unit} height={300} testId="water-trend-chart" />
          : <EmptyChart message="No monthly water data recorded" />}
      </SectionCard>

      {/* ── Row 2: Source Donut + Source Trend ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="Water Withdrawal by Source" subtitle="Volume by source type" accent={sourceColor('ground water')} testId="section-water-sources">
          {rawSources.length > 0
            ? <WaterSourceDonut sources={rawSources} />
            : <EmptyChart message="No water source data recorded" />}
        </SectionCard>

        <SectionCard title="Withdrawal Source Trend" subtitle="Monthly withdrawal by source" accent={sourceColor('seawater / desalinated')} testId="section-water-source-trend">
          {sourceTrend.length > 0 && sourceNames.length > 0 ? (
            <StackedMonthlyBars data={sourceTrend} series={sourceTrendSeries} dateRange={dateRange} unit={sourceTrendUnit.unit} height={300} testId="water-source-trend-chart" />
          ) : <EmptyChart message="No monthly source breakdown" />}
        </SectionCard>
      </div>

      {/* ── Row 3: Water Flow + Discharge Destinations ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="Water Flow Overview" subtitle="Withdrawal → Consumption → Discharge → Recycle" accent={WATER_COLORS.withdrawn} testId="section-water-flow">
          <WaterFlowOverview
            withdrawn={totals.withdrawn}
            consumed={totals.consumed}
            discharged={totals.discharged}
            recycled={totals.recycled}
          />
        </SectionCard>

        <SectionCard title="Discharge Destinations" subtitle="Where water is discharged" accent={WATER_COLORS.discharged} testId="section-discharge-dest">
          {rawDischarge.length > 0
            ? <DischargeDestinations destinations={rawDischarge} />
            : <EmptyChart message="No discharge destination data" />}
        </SectionCard>
      </div>

      {/* ── Row 4: Discharge treatment ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="Discharge Treatment" subtitle="Treated vs not treated" accent={WATER_COLORS.treated} testId="section-discharge-treatment" contentClassName="flex h-full flex-col">
          {treatmentOverall.treated + treatmentOverall.untreated > 0
            ? <DischargeTreatmentDonut treated={treatmentOverall.treated} untreated={treatmentOverall.untreated} byDestination={treatmentByDest} />
            : <EmptyChart message="No discharge treatment data" />}
        </SectionCard>

        <SectionCard title="Treatment by Destination" subtitle="Treated vs not treated per discharge destination" accent={WATER_COLORS.untreated} testId="section-treatment-by-destination">
          {treatmentByDest.length > 0
            ? <TreatmentByDestination destinations={treatmentByDest} />
            : <EmptyChart message="No per-destination treatment data" />}
        </SectionCard>
      </div>
    </div>
  );
}
