import React, { useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  Activity, CreditCard, Droplets, Leaf, RefreshCw,
  Repeat, Trash2, Users, Zap,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import StickyFilterBar from './components/filters/StickyFilterBar';
import PremiumKpiCard from './components/kpi/PremiumKpiCard';
import { AnalyticsChartCard } from './components/analytics/AnalyticsChartCard';
import { ScopeBreakdownCard } from './components/analytics/ScopeBreakdownCard';
import { useIntensityData } from './hooks/useIntensityData';
import { useDashboardApi } from './hooks/useDashboardApi';
import { summarizeEnvironment } from './components/environment/environmentSummary';
import { gjToJoules, inUnit, pickJouleUnit, pickMassUnit, pickVolumeUnit } from './services/unitScale';
import { ExportPDFButton } from './pdf-export';
import { SCOPE_COLORS } from './scopeColors';
import { ENV_COLORS } from './components/environment/SummaryCards';
import { WATER_COLORS } from './components/water/waterColors';
import { WASTE_COLORS } from './components/waste/wasteColors';

const MONTH = 'monthly';

// ---------------------------------------------------------------------------
// Utility helpers
// ---------------------------------------------------------------------------

const aggregateSeries = (rows, granularity, keys) => {
  if (granularity === MONTH) return rows;
  const groups = new Map();
  rows.forEach((row) => {
    const month = Number(row.period?.slice(5, 7));
    const year = Number(row.period?.slice(0, 4));
    const fy = month >= 4 ? year : year - 1;
    const fyLabel = `FY${fy}-${String(fy + 1).slice(2)}`;
    const group = granularity === 'quarterly' ? `Q${Math.floor(((month + 8) % 12) / 3) + 1} ${fyLabel}` : fyLabel;
    const current = groups.get(group) || { period: group, count: 0 };
    keys.forEach((k) => { current[k] = (current[k] || 0) + Number(row[k] || 0); });
    current.count += 1;
    groups.set(group, current);
  });
  const ratioKeys = new Set(
    keys.filter((k) =>
      k.toLowerCase().includes('pct') ||
      ['turnover', 'ltifr', 'apDays', 'cashConversion'].includes(k),
    ),
  );
  return Array.from(groups.values()).map((row) => ({
    ...row,
    ...Object.fromEntries(
      [...ratioKeys].map((k) => [k, row[k] / row.count]),
    ),
  }));
};

// ---------------------------------------------------------------------------
// Chart row configurations
// ---------------------------------------------------------------------------

const EMISSION_SERIES_BASE = [
  { key: 'scope1', label: 'Scope 1', color: SCOPE_COLORS.scope1 },
  { key: 'scope2', label: 'Scope 2', color: SCOPE_COLORS.scope2 },
  { key: 'scope3', label: 'Scope 3', color: SCOPE_COLORS.scope3 },
];

const ENERGY_SERIES = [
  { key: 'renewable', label: 'Renewable', color: ENV_COLORS.renewable },
  { key: 'nonRenewable', label: 'Non-renewable', color: ENV_COLORS.energy },
];

const MWH_TO_JOULES = 3.6e9;
const BUCKETS_PER_YEAR = { monthly: 12, quarterly: 4, yearly: 1 };

/** Multiplies the keys into a base unit, picks one display unit for the whole chart and rescales to it. */
function autoScale(rows, keys, toBase, pick, stacked = false) {
  const base = rows.map((row) => ({ ...row, ...Object.fromEntries(keys.map((k) => [k, (Number(row[k]) || 0) * toBase])) }));
  const peak = Math.max(0, ...base.map((row) => (stacked ? keys.reduce((t, k) => t + row[k], 0) : Math.max(...keys.map((k) => row[k])))));
  const unit = pick(peak);
  return { unit: unit.unit, rows: base.map((row) => ({ ...row, ...Object.fromEntries(keys.map((k) => [k, inUnit(row[k], unit)])) })) };
}

const WATER_SERIES = [
  { key: 'withdrawn', label: 'Withdrawn', color: WATER_COLORS.withdrawn },
  { key: 'consumed', label: 'Consumed', color: '#5AB4DC' },
  { key: 'recycled', label: 'Recycled', color: WATER_COLORS.recycled },
  { key: 'discharged', label: 'Discharged', color: '#7B66D2', dashed: true },
];

const WASTE_SERIES = [
  { key: 'generated', label: 'Generated', color: WASTE_COLORS.generated },
  { key: 'recovered', label: 'Recovered', color: WASTE_COLORS.recovered },
  { key: 'disposed', label: 'Disposed', color: WASTE_COLORS.disposed },
];

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------

export default function ExecutiveAnalyticsDashboard({ data }) {
  const { getAuthHeader } = useAuth();
  const {
    loading, organization, facilities,
    selectedFacilities, setSelectedFacilities,
    dateRange, setDateRange,
    showFilters, setShowFilters,
    showFacilityDropdown, setShowFacilityDropdown, facilityDropdownRef,
    filteredData, isLive, getCurrentFinancialYear,
  } = data;

  const [granularity, setGranularity] = useState(MONTH);
  const [activeScopes, setActiveScopes] = useState([]);
  const { productionQty, productionUnit } = useIntensityData(dateRange, selectedFacilities);

  // --------------- Shared dashboard data (same hooks as the Environment / Social dashboards) ---------------

  const { data: analytics, loading: analyticsLoading } = useDashboardApi('esg-analytics', dateRange, selectedFacilities, getAuthHeader);
  const { data: envDetail } = useDashboardApi('environment-detail', dateRange, selectedFacilities, getAuthHeader);
  const { data: energyDetail } = useDashboardApi('energy-detail', dateRange, selectedFacilities, getAuthHeader);
  const { data: socialDetail } = useDashboardApi('social-detail', dateRange, selectedFacilities, getAuthHeader);
  const { data: governanceSummary } = useDashboardApi('governance-detail', dateRange, selectedFacilities, getAuthHeader);

  const env = useMemo(() => summarizeEnvironment(analytics, envDetail), [analytics, envDetail]);
  const workforce = socialDetail?.workforce;
  const apDays = governanceSummary?.kpis?.ap_days;

  const metrics = useMemo(() => ({
    emissions: { ghg_emissions: { total_scope1: env.emissions.s1, total_scope2: env.emissions.s2, total_scope3: env.emissions.s3, total: env.emissions.total } },
    energy: { total: env.energy.total, renewable_pct: env.energy.renewablePct },
    water: env.water,
    waste: env.waste,
  }), [env]);
  const summary = useMemo(() => ({
    kpis: {
      total_employees: { value: workforce?.total_employees },
      diversity_pct: { value: workforce?.female_pct },
      turnover_pct: { value: workforce?.turnover_rate },
      ltifr: { value: workforce?.ltifr },
      ap_days: { value: apDays },
    },
  }), [workforce, apDays]);

  // --------------- Derived KPI values ---------------

  const scope12 = env.emissions.s1 + env.emissions.s2;
  const totalEmissions = env.emissions.total;
  const energyTotalJoules = gjToJoules(energyDetail?.totals?.total);
  const energyIntensityJoules = productionQty && energyTotalJoules ? energyTotalJoules / productionQty : null;
  const energyIntensityUnit = pickJouleUnit(energyIntensityJoules);
  const recycledUnit = pickVolumeUnit(env.water.recycled);
  const recoveredUnit = pickMassUnit(env.waste.recovered);
  const ghgIntensity = productionQty ? scope12 / productionQty : null;

  const scopeTotals = {
    scope1: env.emissions.s1,
    scope2: env.emissions.s2,
    scope3: env.emissions.s3,
    biogenic: filteredData?.totals?.biogenic || 0,
  };

  // --------------- Chart data series ---------------

  const analyticsData = analytics || {
    emissions: [], energy: [], water: [], waste: [],
    workforce: [], safety: [], finance: [], breaches: [],
    governance: {},
  };
  const emissionRows = aggregateSeries(analyticsData.emissions, granularity, ['scope1', 'scope2', 'scope3'])
    .map((row) => ({
      ...row,
      totalEmissions: Number(row.scope1 || 0) + Number(row.scope2 || 0) + Number(row.scope3 || 0),
    }));
  const energyRows = aggregateSeries(analyticsData.energy, granularity, ['renewable', 'nonRenewable']);
  const waterRows = aggregateSeries(analyticsData.water, granularity, ['withdrawn', 'consumed', 'discharged', 'recycled']);
  const wasteRows = aggregateSeries(analyticsData.waste, granularity, ['generated', 'recovered', 'disposed']);
  const workforceRows = aggregateSeries(analyticsData.workforce, granularity, ['employees', 'turnover', 'ltifr', 'lostTimeInjuries']);
  const financeRows = aggregateSeries(analyticsData.finance, granularity, ['apDays', 'aging0to30', 'aging31to60', 'aging61to90', 'agingOver90', 'cashConversion']);

  const energyScaled = autoScale(energyRows, ['renewable', 'nonRenewable'], MWH_TO_JOULES, pickJouleUnit, true);
  const waterScaled = autoScale(waterRows, ['withdrawn', 'consumed', 'discharged', 'recycled'], 1, pickVolumeUnit);
  const wasteScaled = autoScale(wasteRows, ['generated', 'recovered', 'disposed'], 1, pickMassUnit);
  const productionPerBucket = productionQty ? productionQty / BUCKETS_PER_YEAR[granularity] : 0;
  const intensityJoules = energyRows.map((row) => {
    const total = (row.renewable + row.nonRenewable) * MWH_TO_JOULES;
    return productionPerBucket && total ? total / productionPerBucket : null;
  });
  const intensityRowUnit = pickJouleUnit(Math.max(0, ...intensityJoules.map((v) => v || 0)));
  const renewableIntensityRows = energyRows.map((row, i) => {
    const total = row.renewable + row.nonRenewable;
    return {
      ...row,
      renewablePct: total ? (row.renewable / total) * 100 : null,
      energyIntensity: intensityJoules[i] ? inUnit(intensityJoules[i], intensityRowUnit) : null,
    };
  });
  const intensityAxisUnit = `${intensityRowUnit.unit}/${productionUnit || 'unit'}`;
  const incidentsRows = aggregateSeries(analyticsData.incidents || [], granularity, ['dataBreaches', 'healthSafety', 'violations']);

  const emissionSeries = EMISSION_SERIES_BASE.filter((s) => !activeScopes.length || activeScopes.includes(s.key));

  // --------------- Interaction helpers ---------------

  const toggleScope = (scope) =>
    setActiveScopes((cur) => cur.includes(scope) ? cur.filter((s) => s !== scope) : [...cur, scope]);

  const filterProps = {
    dateRange, setDateRange, facilities, selectedFacilities, setSelectedFacilities,
    showFacilityDropdown, setShowFacilityDropdown, facilityDropdownRef, getCurrentFinancialYear,
  };

  // --------------- Render ---------------

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center" data-testid="executive-esg-loading">
        <RefreshCw className="h-8 w-8 animate-spin text-emerald-700" />
      </div>
    );
  }


  return (
    <div className="w-full max-w-full min-w-0 space-y-6 overflow-x-visible pb-10" data-testid="executive-esg-dashboard">

      {/* ── Header / Filter Bar ── */}
      <StickyFilterBar
        title={organization?.name ? `${organization.name} · Executive ESG Dashboard` : 'Executive ESG Dashboard'}
        organizationLogo={organization?.logo}
        organizationName={organization?.name}
        subtitle={dateRange.from && dateRange.to ? `Reporting window: ${format(dateRange.from, 'MMM yyyy')} – ${format(dateRange.to, 'MMM yyyy')}` : 'Reporting window'}
        liveBadge={isLive ? <span className="text-[10px] font-semibold text-emerald-700">LIVE</span> : null}
        showFilters={showFilters}
        setShowFilters={setShowFilters}
        filterProps={filterProps}
        showExport
        exportButton={
          <ExportPDFButton
            organization={organization}
            dateRange={dateRange}
            metrics={metrics}
            analytics={analytics}
            summary={summary}
            filteredData={filteredData}
            granularity={granularity}
            productionUnit={productionUnit || 'unit'}
            productionQty={productionQty}
          />
        }
        dashboardType={data.dashboardType}
        setDashboardType={data.setDashboardType}
        esgSection={data.esgSection}
        setEsgSection={data.setEsgSection}
        showDashboardToggle={data.showDashboardToggle}
      />

      {/* ── Row 1: Top KPI Cards ── */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5" data-testid="top-kpi-row">
        <PremiumKpiCard title="Total Emissions" value={totalEmissions} unit="tCO₂e" icon={Leaf} accentColor="#15803D" loading={analyticsLoading} />
        <PremiumKpiCard title="GHG Intensity (Production)" value={ghgIntensity} unit={`tCO₂e/${productionUnit || 'unit produced'}`} icon={Leaf} accentColor="#0F766E" loading={analyticsLoading} />
        <PremiumKpiCard title="Energy Intensity (Production)" value={energyIntensityJoules == null ? null : inUnit(energyIntensityJoules, energyIntensityUnit)} unit={`${energyIntensityUnit.unit}/${productionUnit || 'unit produced'}`} icon={Zap} accentColor="#F59E0B" loading={analyticsLoading} />
        <PremiumKpiCard title="Renewable Energy" value={env.energy.renewablePct} unit="%" icon={Zap} accentColor="#84CC16" loading={analyticsLoading} />
        <PremiumKpiCard title="Water Recycled" value={inUnit(env.water.recycled, recycledUnit)} unit={recycledUnit.unit} icon={Droplets} accentColor="#0284C7" loading={analyticsLoading} />
        <PremiumKpiCard title="Waste Recovery" value={inUnit(env.waste.recovered, recoveredUnit)} unit={recoveredUnit.unit} icon={Trash2} accentColor="#57534E" loading={analyticsLoading} />
        <PremiumKpiCard
          isCount title="Employees" value={workforce?.total_employees}
          secondaryLabel="Female" secondaryValue={workforce?.female_pct}
          secondaryUnit="%" secondaryTestId="kpi-employees-female-workforce"
          unit="" icon={Users} accentColor="#7C3AED"
        />
        <PremiumKpiCard title="LTIFR" value={workforce?.ltifr} unit="" icon={Activity} accentColor="#DC2626" />
        <PremiumKpiCard title="Accounts Payable Days" value={apDays} unit="days" icon={CreditCard} accentColor="#4F46E5" />
        <PremiumKpiCard title="Employee Turnover" value={workforce?.turnover_rate} unit="%" icon={Repeat} accentColor="#F97316" />
      </div>

      {/* ── Row 2: GHG Emissions + Scope Breakdown ── */}
      <div className="grid min-w-0 grid-cols-1 items-stretch gap-6 xl:grid-cols-12">
        
        {/* Left Chart (8 columns) */}
        <div className="flex min-w-0 flex-col xl:col-span-8">
          <AnalyticsChartCard
            className="h-full flex-1"
            title="GHG emission trend"
            yLabel="tCO₂e"
            data={emissionRows}
            series={emissionSeries}
            chartType="bar"
            stacked
            showTotals
            accent={SCOPE_COLORS.scope1}
            unit="tCO₂e"
            testId="ghg-emission-trend"
            loading={analyticsLoading}
            headerAction={
              <div className="flex gap-1 rounded-xl bg-stone-100 p-1" data-testid="emission-granularity-toggle">
                {[['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['yearly', 'Yearly']].map(([value, label]) => (
                  <button
                    type="button" key={value}
                    onClick={() => setGranularity(value)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors duration-200 ${granularity === value ? 'bg-stone-900 text-white shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}
                    data-testid={`emission-granularity-${value}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            }
          />
        </div>

        {/* Right Summary (4 columns) */}
        <div className="flex min-w-0 flex-col xl:col-span-4">
          <ScopeBreakdownCard 
            className="h-full flex-1" 
            totals={scopeTotals} 
            activeScopes={activeScopes} 
            onToggleScope={toggleScope} 
          />
        </div>

      </div>

      {/* ── Row 3: Energy ── */}
      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-2">
        <AnalyticsChartCard title="Energy mix" data={energyScaled.rows} series={ENERGY_SERIES} chartType="bar" stacked accent={ENV_COLORS.energy} unit={energyScaled.unit} yLabel={energyScaled.unit} testId="energy-mix-chart" loading={analyticsLoading} />
        <AnalyticsChartCard title="Renewable % & energy intensity"  data={renewableIntensityRows} series={[{ key: 'renewablePct', label: 'Renewable %', color: ENV_COLORS.renewable, unit: '%' }, { key: 'energyIntensity', label: 'Energy intensity', color: ENV_COLORS.energy, yAxisId: 'right', dashed: true, nullZero: true, unit: intensityAxisUnit }]} chartType="line" areaFirst accent={ENV_COLORS.renewable} yLabel="%" yLabelRight={intensityAxisUnit} testId="renewable-intensity-trend" loading={analyticsLoading} />
      </div>

      {/* ── Row 4: Water & Waste ── */}
      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-2">
        <AnalyticsChartCard title="Water flow" data={waterScaled.rows} series={WATER_SERIES} chartType="line" areaFirst accent={WATER_COLORS.withdrawn} unit={waterScaled.unit} yLabel={waterScaled.unit} testId="water-flow-chart" loading={analyticsLoading} />
        <AnalyticsChartCard title="Waste management" data={wasteScaled.rows} series={WASTE_SERIES} chartType="bar" accent={WASTE_COLORS.generated} unit={wasteScaled.unit} yLabel={wasteScaled.unit} testId="waste-management-chart" loading={analyticsLoading} />
      </div>

      {/* ── Row 5: LTIFR & AP Days ── */}
      <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-2">
        <AnalyticsChartCard title="LTIFR trend" yLabel="per 1M hours" data={workforceRows} series={[{ key: 'ltifr', label: 'LTIFR', color: '#C2552D', nullZero: true }]} chartType="line" accent="#C2552D" testId="ltifr-trend-chart" loading={analyticsLoading}
          singleValue={{ Icon: Activity, tint: '#FBE9E1', color: '#C2552D', value: workforce?.ltifr, label: 'Current LTIFR' }} />
        <AnalyticsChartCard title="Accounts payable days" yLabel="days" data={financeRows} series={[{ key: 'apDays', label: 'AP days', color: '#4F46E5', unit: 'days', nullZero: true }]} chartType="line" accent="#4F46E5" unit="days" testId="ap-days-chart" loading={analyticsLoading}
          singleValue={{ Icon: CreditCard, tint: '#E8E7FB', color: '#4F46E5', value: apDays, label: 'Current AP days' }} />
      </div>

      {/* ── Row 6: Incidents Trend ── */}
      <div className="grid min-w-0 grid-cols-1 gap-6">
        <AnalyticsChartCard title="Incidents trend" yLabel="Incidents" data={incidentsRows} series={[{ key: 'dataBreaches', label: 'Data breaches', color: '#D2544E' }, { key: 'healthSafety', label: 'Health & safety', color: '#D2783C' }, { key: 'violations', label: 'Violations', color: '#665AC6' }]} chartType="bar" accent="#D2544E" testId="incidents-trend-chart" loading={analyticsLoading} />
      </div>

    </div>
  );
}
