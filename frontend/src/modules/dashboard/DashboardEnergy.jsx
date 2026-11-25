/**
 * Energy Dashboard — KPI cards, monthly trend, source mix, renewable split, facility sources and intensity.
 * Energy comes from /dashboard/energy-detail in GJ and is shown in Joules with an auto-scaled prefix.
 */
import React, { useMemo } from 'react';
import { format } from 'date-fns';
import { useAuth } from '../../contexts/AuthContext';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';

import StickyFilterBar from './components/filters/StickyFilterBar';
import SectionCard from './components/layout/SectionCard';
import KpiCard from './components/kpi/KpiCard';
import MonthlyTrendChart from './components/charts/MonthlyTrendChart';
import EnergySourceBreakdown from './components/energy/EnergySourceBreakdown';
import FacilityEnergyChart from './components/energy/FacilityEnergyChart';
import RenewableDonut from './components/energy/RenewableDonut';
import { ENERGY_SOURCES } from './components/energy/energySources';
import { DashboardExportButton } from './pdf-export';
import { Zap, TrendingUp, Factory, Leaf, RefreshCw } from 'lucide-react';
import { useIntensityData } from './hooks/useIntensityData';
import { formatNumber } from './services/numberFormat';
import { gjToJoules, pickJouleUnit, inUnit } from './services/unitScale';
import { previousRange, pctChange } from './services/previousPeriod';
import { useDashboardApi } from './hooks/useDashboardApi';

const GJ_PER_MWH = 3.6;

const TOTAL = '#3F3A36';
const RENEWABLE = '#489672';
const REVENUE = '#9A4A1E';
const NON_RENEWABLE = '#D2783C';
const FACILITY = '#7E5A18';
const PRODUCTION = '#E4B448';

const SOURCE_KEYS = ENERGY_SOURCES.map((s) => s.key);

const toJoulesRow = (row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'number' ? gjToJoules(v) : v]));

function EmptyChart({ message = 'No data available' }) {
  return <div className="flex items-center justify-center h-48 text-xs text-stone-400">{message}</div>;
}

function MonthlyBars({ rows, unit }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={rows} barGap={2} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#f5f5f4" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 9, fill: '#78716c' }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 10, fill: '#78716c' }} axisLine={false} tickLine={false} width={64}
          tickFormatter={(v) => formatNumber(v, 0)}
          label={{ value: unit, angle: -90, position: 'insideLeft', offset: 8, style: { textAnchor: 'middle', fill: '#78716C', fontSize: 10, fontWeight: 600 } }} />
        <Tooltip formatter={(v) => `${formatNumber(Number(v))} ${unit}`} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Bar dataKey="renewable" name="Renewable" stackId="a" fill={RENEWABLE} barSize={24} />
        <Bar dataKey="non_renewable" name="Non-Renewable" stackId="a" fill={NON_RENEWABLE} radius={[4, 4, 0, 0]} barSize={24} />
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ══════════════════════════════════════════════ */
export default function DashboardEnergy({ data }) {
  const { getAuthHeader } = useAuth();
  const {
    dateRange, setDateRange, organization, facilities,
    selectedFacilities, setSelectedFacilities,
    showFilters, setShowFilters,
    showFacilityDropdown, setShowFacilityDropdown, facilityDropdownRef,
  } = data;

  const previous = useMemo(() => previousRange(dateRange), [dateRange]);
  const { data: detail, loading } = useDashboardApi('energy-detail', dateRange, selectedFacilities, getAuthHeader);
  const { data: previousDetail } = useDashboardApi('energy-detail', previous?.range, selectedFacilities, getAuthHeader);
  const { turnover, productionQty, productionUnit } = useIntensityData(dateRange, selectedFacilities);
  const { turnover: previousTurnover, productionQty: previousProduction } = useIntensityData(previous?.range, selectedFacilities);

  const totals = useMemo(() => toJoulesRow(detail?.totals || {}), [detail]);
  const monthly = useMemo(() => (detail?.monthly || []).map(toJoulesRow), [detail]);
  const facilityRows = useMemo(() => (detail?.facilities || []).map(toJoulesRow), [detail]);
  const previousTotals = useMemo(() => toJoulesRow(previousDetail?.totals || {}), [previousDetail]);

  const currency = organization?.currency || 'INR';
  const renewablePct = totals.total > 0 ? (totals.renewable / totals.total) * 100 : 0;
  const previousRenewablePct = previousTotals.total > 0 ? (previousTotals.renewable / previousTotals.total) * 100 : null;
  const revenueIntensity = turnover ? totals.total / turnover : null;
  const productionIntensity = productionQty ? totals.total / productionQty : null;
  const previousRevenueIntensity = previousTurnover && previousTotals.total ? previousTotals.total / previousTurnover : null;
  const previousProductionIntensity = previousProduction && previousTotals.total ? previousTotals.total / previousProduction : null;

  const totalUnit = pickJouleUnit(totals.total);
  const productionUnitScale = pickJouleUnit(productionIntensity);
  const revenueUnitScale = pickJouleUnit(revenueIntensity);
  const monthlyUnit = pickJouleUnit(Math.max(0, ...monthly.map((m) => m.total)));
  const facilityUnit = pickJouleUnit(Math.max(0, ...facilityRows.map((f) => f.total)));

  const monthlyTrend = useMemo(() => monthly.map((m) => ({
    period: m.period,
    total: inUnit(m.total, monthlyUnit),
    renewable: inUnit(m.renewable, monthlyUnit),
    non_renewable: inUnit(m.non_renewable, monthlyUnit),
  })), [monthly, monthlyUnit]);
  const monthlyBars = useMemo(() => monthlyTrend.map((m) => ({ ...m, label: format(new Date(`${m.period}-01`), 'MMM') })), [monthlyTrend]);
  const trendSeries = useMemo(() => [
    { key: 'total', name: 'Total Energy', color: TOTAL },
    { key: 'renewable', name: 'Renewable', color: RENEWABLE },
    { key: 'non_renewable', name: 'Non-Renewable', color: NON_RENEWABLE, dashed: true },
  ], []);

  const intensityMonths = useMemo(() => {
    const monthlyTurnover = (turnover || 0) / 12;
    const monthlyProduction = (productionQty || 0) / 12;
    return monthly.filter((m) => m.total > 0).map((m) => ({
      period: m.period,
      revenue: monthlyTurnover > 0 ? m.total / monthlyTurnover : 0,
      production: monthlyProduction > 0 ? m.total / monthlyProduction : 0,
    }));
  }, [monthly, turnover, productionQty]);
  const trendRevenueScale = pickJouleUnit(Math.max(0, ...intensityMonths.map((m) => m.revenue)));
  const trendProductionScale = pickJouleUnit(Math.max(0, ...intensityMonths.map((m) => m.production)));
  const intensityTrend = useMemo(() => intensityMonths.map((m) => ({
    period: m.period,
    intensity_revenue: inUnit(m.revenue, trendRevenueScale),
    intensity_production: inUnit(m.production, trendProductionScale),
  })), [intensityMonths, trendRevenueScale, trendProductionScale]);
  const intensitySeries = useMemo(() => [
    { key: 'intensity_revenue', name: `Revenue Intensity (${trendRevenueScale.unit}/${currency})`, color: REVENUE },
    { key: 'intensity_production', name: `Production Intensity (${trendProductionScale.unit}/${productionUnit || 'unit'})`, color: PRODUCTION, dashed: true },
  ], [currency, productionUnit, trendRevenueScale, trendProductionScale]);

  const sourceUnit = pickJouleUnit(totals.total);
  const dateRangeLabel = dateRange.from && dateRange.to
    ? `${format(dateRange.from, 'MMM yyyy')} – ${format(dateRange.to, 'MMM yyyy')}`
    : 'All time';

  if (!dateRange.from || !dateRange.to) return null;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="flex flex-col items-center gap-3">
          <RefreshCw className="w-8 h-8 text-amber-500 animate-spin" />
          <p className="text-stone-500 text-sm">Loading Energy Dashboard...</p>
        </div>
      </div>
    );
  }

  const hasEnergy = totals.total > 0;
  const comparison = previous?.label;

  return (
    <div className="space-y-5 pb-8" data-testid="energy-dashboard">
      <StickyFilterBar
        title={organization?.name ? `${organization.name} · Energy` : 'Energy Dashboard'}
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
            dashboardType="energy"
            data={{
              energy: {
                total: Math.round((detail?.totals?.total || 0) / GJ_PER_MWH * 100) / 100,
                renewable_pct: Math.round(renewablePct * 10) / 10,
              },
              productionQty,
              productionUnit,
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
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4" data-testid="energy-kpi-row">
        <KpiCard title="Total Energy Consumed" value={hasEnergy ? inUnit(totals.total, totalUnit) : null} unit={totalUnit.unit}
          deltaPct={pctChange(totals.total, previousTotals.total)} comparisonLabel={comparison} icon={Zap} sparkColor={TOTAL} />
        <KpiCard title="Energy Intensity (Revenue)" value={revenueIntensity != null ? inUnit(revenueIntensity, revenueUnitScale) : null} unit={`${revenueUnitScale.unit}/${currency}`}
          deltaPct={pctChange(revenueIntensity, previousRevenueIntensity)} comparisonLabel={comparison}
          icon={TrendingUp} sparkColor={REVENUE} emptyLabel="Revenue unavailable" />
        <KpiCard title="Energy Intensity (Production)" value={productionIntensity != null ? inUnit(productionIntensity, productionUnitScale) : null}
          unit={`${productionUnitScale.unit}/${productionUnit || 'unit produced'}`}
          deltaPct={pctChange(productionIntensity, previousProductionIntensity)} comparisonLabel={comparison}
          icon={Factory} sparkColor={FACILITY} emptyLabel="Production data unavailable" />
        <KpiCard title="Renewable Energy %" value={renewablePct} unit="%" invertedColor
          deltaPct={pctChange(renewablePct, previousRenewablePct)} comparisonLabel={comparison} icon={Leaf} sparkColor={RENEWABLE} />
      </div>

      {/* ── Monthly trend + source breakdown ── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Monthly Energy Consumption Trend" accent={TOTAL} testId="section-energy-trend" className="lg:col-span-2">
          {hasEnergy
            ? <MonthlyTrendChart data={monthlyTrend} series={trendSeries} dateRange={dateRange} yLabel={monthlyUnit.unit} height={340} testId="energy-trend-chart" />
            : <EmptyChart message="No monthly energy data" />}
        </SectionCard>

        <SectionCard title="Renewable vs Non-Renewable share" accent={RENEWABLE} testId="section-renewable-donut" contentClassName="flex h-full flex-col">
          {hasEnergy
            ? <RenewableDonut renewable={totals.renewable} nonRenewable={Math.max(totals.total - totals.renewable, 0)} unit={sourceUnit} />
            : <EmptyChart message="No energy data" />}
        </SectionCard>
      </div>

      {/* ── Monthly split + donut ── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard title="Renewable vs Non-Renewable" accent={RENEWABLE} testId="section-renew-vs-nonrenew">
          {hasEnergy ? <MonthlyBars rows={monthlyBars} unit={monthlyUnit.unit} /> : <EmptyChart message="No monthly data" />}
        </SectionCard>

        <SectionCard title="Energy source breakdown" accent={REVENUE} testId="section-source-breakdown">
          {hasEnergy ? <EnergySourceBreakdown totals={Object.fromEntries(SOURCE_KEYS.map((k) => [k, totals[k] || 0]))} /> : <EmptyChart message="No source breakdown data" />}
        </SectionCard>
      </div>

      {/* ── Facility sources + Intensity trend ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="Facility-wise Energy Consumption" accent={FACILITY} testId="section-facility-consumption">
          {facilityRows.length > 0 ? <FacilityEnergyChart rows={facilityRows} unit={facilityUnit} /> : <EmptyChart message="No facility data" />}
        </SectionCard>

        <SectionCard title="Energy Intensity Trend" accent={PRODUCTION} testId="section-intensity-trend">
          {(turnover || productionQty)
            ? <MonthlyTrendChart data={intensityTrend} series={intensitySeries} dateRange={dateRange} decimals={4}
              height={300} testId="energy-intensity-chart" />
            : <EmptyChart message="No intensity data — set revenue/production in organization settings" />}
        </SectionCard>
      </div>
    </div>
  );
}
