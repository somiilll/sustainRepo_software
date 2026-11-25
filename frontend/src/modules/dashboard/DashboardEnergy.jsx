/**
 * Energy Dashboard — KPI cards, monthly trend, source mix, renewable split, facility sources and intensity.
 * Energy comes from /dashboard/energy-detail in GJ and is shown in Joules with an auto-scaled prefix.
 */
import React, { useEffect, useState, useMemo } from 'react';
import axios from 'axios';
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
import { gjToJoules, pickJouleUnit, inUnit } from './services/energyUnits';

const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const GJ_PER_MWH = 3.6;

const AMBER = '#f59e0b';
const GREEN = '#059669';
const BLUE = '#3b82f6';
const RED = '#f87171';
const PURPLE = '#8b5cf6';
const TEAL = '#14b8a6';

const SOURCE_KEYS = ENERGY_SOURCES.map((s) => s.key);

const pctChange = (current, previous) => (previous ? ((current - previous) / previous) * 100 : null);
const toJoulesRow = (row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === 'number' ? gjToJoules(v) : v]));

/** Same period one month back (single month) or one year back, as on the GHG dashboard. */
function previousRange(dateRange) {
  if (!dateRange?.from || !dateRange?.to) return null;
  const from = new Date(dateRange.from);
  const to = new Date(dateRange.to);
  const singleMonth = from.getFullYear() === to.getFullYear() && from.getMonth() === to.getMonth();
  const shift = (d) => {
    const copy = new Date(d);
    if (singleMonth) copy.setMonth(copy.getMonth() - 1);
    else copy.setFullYear(copy.getFullYear() - 1);
    return copy;
  };
  return { range: { from: shift(from), to: shift(to) }, label: singleMonth ? 'previous month' : 'previous year' };
}

function useEnergyDetail(range, selectedFacilities, getAuthHeader) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!range?.from || !range?.to) return undefined;
    let cancelled = false;
    const facParam = selectedFacilities.length > 0 ? `&facility_ids=${selectedFacilities.join(',')}` : '';
    setLoading(true);
    axios.get(`${API}/dashboard/energy-detail?start_date=${format(range.from, 'yyyy-MM')}&end_date=${format(range.to, 'yyyy-MM')}${facParam}`, { headers: getAuthHeader() })
      .then((r) => r.data).catch(() => null)
      .then((d) => { if (!cancelled) { setDetail(d); setLoading(false); } });
    return () => { cancelled = true; };
  }, [range, selectedFacilities, getAuthHeader]);
  return { detail, loading };
}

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
        <Bar dataKey="renewable" name="Renewable" stackId="a" fill={GREEN} barSize={24} />
        <Bar dataKey="non_renewable" name="Non-Renewable" stackId="a" fill={RED} radius={[4, 4, 0, 0]} barSize={24} />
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
  const [esgAnalytics, setEsgAnalytics] = useState(null);

  const previous = useMemo(() => previousRange(dateRange), [dateRange]);
  const { detail, loading } = useEnergyDetail(dateRange, selectedFacilities, getAuthHeader);
  const { detail: previousDetail } = useEnergyDetail(previous?.range, selectedFacilities, getAuthHeader);
  const { turnover, productionQty, productionUnit } = useIntensityData(dateRange, selectedFacilities);
  const { turnover: previousTurnover, productionQty: previousProduction } = useIntensityData(previous?.range, selectedFacilities);

  useEffect(() => {
    if (!dateRange.from || !dateRange.to) return;
    const facParam = selectedFacilities.length > 0 ? `&facility_ids=${selectedFacilities.join(',')}` : '';
    axios.get(`${API}/dashboard/esg-analytics?start_date=${format(dateRange.from, 'yyyy-MM')}&end_date=${format(dateRange.to, 'yyyy-MM')}${facParam}`, { headers: getAuthHeader() })
      .then((r) => setEsgAnalytics(r.data)).catch(() => setEsgAnalytics(null));
  }, [dateRange, selectedFacilities, getAuthHeader]);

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
    { key: 'total', name: 'Total Energy', color: AMBER },
    { key: 'renewable', name: 'Renewable', color: GREEN },
    { key: 'non_renewable', name: 'Non-Renewable', color: RED, dashed: true },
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
    { key: 'intensity_revenue', name: `Revenue Intensity (${trendRevenueScale.unit}/${currency})`, color: BLUE },
    { key: 'intensity_production', name: `Production Intensity (${trendProductionScale.unit}/${productionUnit || 'unit'})`, color: TEAL, dashed: true },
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
              analytics: esgAnalytics,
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
          deltaPct={pctChange(totals.total, previousTotals.total)} comparisonLabel={comparison} icon={Zap} sparkColor={AMBER} />
        <KpiCard title="Energy Intensity (Revenue)" value={revenueIntensity != null ? inUnit(revenueIntensity, revenueUnitScale) : null} unit={`${revenueUnitScale.unit}/${currency}`}
          deltaPct={pctChange(revenueIntensity, previousRevenueIntensity)} comparisonLabel={comparison}
          icon={TrendingUp} sparkColor={BLUE} emptyLabel="Revenue unavailable" />
        <KpiCard title="Energy Intensity (Production)" value={productionIntensity != null ? inUnit(productionIntensity, productionUnitScale) : null}
          unit={`${productionUnitScale.unit}/${productionUnit || 'unit produced'}`}
          deltaPct={pctChange(productionIntensity, previousProductionIntensity)} comparisonLabel={comparison}
          icon={Factory} sparkColor={PURPLE} emptyLabel="Production data unavailable" />
        <KpiCard title="Renewable Energy %" value={renewablePct} unit="%" invertedColor
          deltaPct={pctChange(renewablePct, previousRenewablePct)} comparisonLabel={comparison} icon={Leaf} sparkColor={GREEN} />
      </div>

      {/* ── Monthly trend + source breakdown ── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <SectionCard title="Monthly Energy Consumption Trend" accent={AMBER} testId="section-energy-trend" className="lg:col-span-2">
          {hasEnergy
            ? <MonthlyTrendChart data={monthlyTrend} series={trendSeries} dateRange={dateRange} yLabel={monthlyUnit.unit} height={340} testId="energy-trend-chart" />
            : <EmptyChart message="No monthly energy data" />}
        </SectionCard>

        <SectionCard title="Renewable vs Non-Renewable share" accent={GREEN} testId="section-renewable-donut" contentClassName="flex h-full flex-col">
          {hasEnergy
            ? <RenewableDonut renewable={totals.renewable} nonRenewable={Math.max(totals.total - totals.renewable, 0)} unit={sourceUnit} />
            : <EmptyChart message="No energy data" />}
        </SectionCard>
      </div>

      {/* ── Monthly split + donut ── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <SectionCard title="Renewable vs Non-Renewable" accent={GREEN} testId="section-renew-vs-nonrenew">
          {hasEnergy ? <MonthlyBars rows={monthlyBars} unit={monthlyUnit.unit} /> : <EmptyChart message="No monthly data" />}
        </SectionCard>

        <SectionCard title="Energy source breakdown" accent={BLUE} testId="section-source-breakdown">
          {hasEnergy ? <EnergySourceBreakdown totals={Object.fromEntries(SOURCE_KEYS.map((k) => [k, totals[k] || 0]))} /> : <EmptyChart message="No source breakdown data" />}
        </SectionCard>
      </div>

      {/* ── Facility sources + Intensity trend ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <SectionCard title="Facility-wise Energy Consumption" accent={PURPLE} testId="section-facility-consumption">
          {facilityRows.length > 0 ? <FacilityEnergyChart rows={facilityRows} unit={facilityUnit} /> : <EmptyChart message="No facility data" />}
        </SectionCard>

        <SectionCard title="Energy Intensity Trend" accent={TEAL} testId="section-intensity-trend">
          {(turnover || productionQty)
            ? <MonthlyTrendChart data={intensityTrend} series={intensitySeries} dateRange={dateRange} decimals={4}
              height={300} testId="energy-intensity-chart" />
            : <EmptyChart message="No intensity data — set revenue/production in organization settings" />}
        </SectionCard>
      </div>
    </div>
  );
}
