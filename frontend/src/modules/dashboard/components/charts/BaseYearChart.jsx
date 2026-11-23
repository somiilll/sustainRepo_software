// import React, { useMemo } from 'react';
// import {
//   ResponsiveContainer,
//   BarChart,
//   Bar,
//   XAxis,
//   YAxis,
//   CartesianGrid,
//   Tooltip,
//   Cell,
//   Legend,
// } from 'recharts';

// const SCOPE_COLORS = {
//   'Scope 1': {
//     base: '#A7F3D0',
//     reporting: '#10B981',
//   },

//   'Scope 2': {
//     base: '#BFDBFE',
//     reporting: '#3B82F6',
//   },

//   'Scope 3': {
//     base: '#DDD6FE',
//     reporting: '#8B5CF6',
//   },
// };

// export default function BaseYearChart({
//   data = [],
//   height = 385,
// }) {
//   const chartData = useMemo(() => {
//     return data.map((r) => ({
//       ...r,

//       baseColor:
//         SCOPE_COLORS[r.scope]?.base ||
//         '#D6D3D1',

//       reportingColor:
//         SCOPE_COLORS[r.scope]?.reporting ||
//         '#78716C',
//     }));
//   }, [data]);

//   if (!chartData.length) {
//     return (
//       <div className="flex items-center justify-center h-[280px] text-sm text-stone-400">
//         No base year comparison data
//       </div>
//     );
//   }

//   return (
//     <div className="w-full h-full">
//       <ResponsiveContainer
//         width="100%"
//         height={height}
//       >
//         <BarChart
//           data={chartData}
//           barGap={10}
//           barCategoryGap="20%"
//           margin={{
//             top: 20,
//             right: 10,
//             left: -10,
//             bottom: 5,
//           }}
//         >
//           <CartesianGrid
//             strokeDasharray="3 3"
//             vertical={false}
//             stroke="#E7E5E4"
//           />

//           <XAxis
//             dataKey="scope"
//             tick={{
//               fontSize: 12,
//               fill: '#57534E',
//               fontWeight: 600,
//             }}
//             axisLine={false}
//             tickLine={false}
//           />

//           <YAxis
//             tick={{
//               fontSize: 11,
//               fill: '#78716C',
//             }}
//             axisLine={false}
//             tickLine={false}
//             width={70}
//             label={{
//               value: 'tCO₂e',
//               angle: -90,
//               position: 'insideLeft',
//               offset: 15,
//               style: {
//                 textAnchor: 'middle',
//                 fill: '#78716C',
//                 fontSize: 10,
//                 fontWeight: 600,
//               },
//             }}
//           />

//           <Tooltip
//             content={<CustomTooltip />}
//             cursor={{
//               fill: 'rgba(0,0,0,0.03)',
//             }}
//           />

//           {/* <Legend
//             wrapperStyle={{
//               fontSize: 12,
//               paddingTop: 8,
//             }}
//           /> */}

//           {/* BASE YEAR */}
//           {/* <Bar
//             dataKey="baseYear"
//             name="Base Year"
//             radius={[6, 6, 0, 0]}
//             barSize={50}
//           >
//             {chartData.map((entry, idx) => (
//               <Cell
//                 key={`base-${idx}`}
//                 fill={entry.baseColor}
//               />
//             ))}
//           </Bar> */}

//           <Bar
//             dataKey="baseYear"
//             name="Base Year"
//             radius={[6, 6, 0, 0]}
//             shape={(props) => {
//               return (
//                 <rect
//                   x={props.x}
//                   y={props.y}
//                   width={props.width}
//                   height={props.height}
//                   rx={6}
//                   fill={props.payload.baseColor}
//                 />
//               );
//             }}
//           />

//           {/* REPORTING YEAR */}
//           <Bar
//             dataKey="reportingYear"
//             name="Reporting Period"
//             radius={[6, 6, 0, 0]}
//             shape={(props) => {
//               return (
//                 <rect
//                   x={props.x}
//                   y={props.y}
//                   width={props.width}
//                   height={props.height}
//                   rx={6}
//                   fill={props.payload.reportingColor}
//                 />
//               );
//             }}
//           />

//         </BarChart>
//       </ResponsiveContainer>
//     </div>
//   );
// }




import React, { useMemo } from 'react';
import { Settings2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../../../components/ui/button';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';

const SCOPE_COLORS = {
  'Scope 1': {
    base: '#FED7AA',
    reporting: '#F97316',
  },

  'Scope 2': {
    base: '#BFDBFE',
    reporting: '#2563EB',
  },

  'Scope 3': {
    base: '#DDD6FE',
    reporting: '#7C3AED',
  },
};

function CustomTooltip({
  active,
  payload,
  label,
}) {
  if (!active || !payload?.length) {
    return null;
  }

  const row = payload?.[0]?.payload;

  return (
    <div className="bg-white border border-stone-200 rounded-xl shadow-lg p-3 min-w-[220px]">
      <p className="text-sm font-semibold text-stone-900 mb-2">
        {label}
      </p>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="text-stone-500">
            {row.baseYearLabel}
          </span>

          <span className="font-semibold text-stone-900">
            {row.baseYear.toFixed(2)} tCO₂e
          </span>
        </div>

        <div className="flex items-center justify-between gap-4 text-xs">
          <span className="text-stone-500">
            Reporting Period
          </span>

          <span className="font-semibold text-stone-900">
            {row.reportingYear.toFixed(2)} tCO₂e
          </span>
        </div>

        <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
          <span className="text-xs text-stone-500">
            Change
          </span>

          <span
            className={`text-xs font-bold ${
              row.changePct > 0
                ? 'text-red-500'
                : 'text-emerald-600'
            }`}
          >
            {row.changePct > 0 ? '+' : ''}
            {row.changePct.toFixed(1)}%
          </span>
        </div>
      </div>
    </div>
  );
}

export default function BaseYearChart({
  data = [],
  height = 340,
}) {
  const navigate = useNavigate();
  const chartData = useMemo(() => {
    return data.map((r) => ({
      ...r,

      baseColor:
        SCOPE_COLORS[r.scope]?.base ||
        '#D6D3D1',

      reportingColor:
        SCOPE_COLORS[r.scope]?.reporting ||
        '#78716C',
    }));
  }, [data]);

  if (!chartData.length) {
    return (
      <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center" data-testid="base-year-comparison-empty">
        <Settings2 className="mb-3 h-7 w-7 text-teal-600" aria-hidden="true" />
        <p className="text-sm font-medium text-stone-700" data-testid="base-year-comparison-empty-message">No base year comparison data</p>
        <p className="mt-1 max-w-sm text-xs leading-5 text-stone-500">Set a base year to compare your current emissions progress by scope.</p>
        <Button
          size="sm"
          className="mt-4 bg-primary text-white hover:bg-primary/90"
          onClick={() => navigate('/ghg/base-year')}
          data-testid="configure-base-year-button"
        >
          Configure Base Year
        </Button>
      </div>
    );
  }

  const maxValue = Math.max(...chartData.flatMap((r) => [r.baseYear, r.reportingYear]), 1);
  const fmt = (v) => Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  const pct = (v) => `${Math.max((Number(v || 0) / maxValue) * 100, v > 0 ? 2 : 0)}%`;

  const BarRow = ({ label, value, color, testId }) => (
    <div className="grid grid-cols-[130px_minmax(0,1fr)_96px] items-center gap-3" data-testid={testId}>
      <span className="truncate text-[11px] text-stone-500" title={label}>{label}</span>
      <div className="h-5 rounded-sm bg-stone-100">
        <div className="h-full rounded-sm transition-[width] duration-500" style={{ width: pct(value), background: color }} />
      </div>
      <span className="text-right text-xs font-semibold tabular-nums text-stone-800">{fmt(value)}</span>
    </div>
  );

  return (
    <div className="w-full space-y-4" data-testid="base-year-comparison-chart">
      {chartData.map((r) => {
        const decreased = r.changePct <= 0;
        return (
          <div key={r.scope} className="pb-4 border-b border-stone-100 last:border-b-0 last:pb-0" data-testid={`base-year-row-${r.scope.replace(' ', '').toLowerCase()}`}>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-sm font-semibold text-stone-800">{r.scope}</span>
              {r.hasBase === false ? null : (
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${decreased ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`} data-testid={`base-year-change-${r.scope.replace(' ', '').toLowerCase()}`}>
                  {r.changePct > 0 ? '+' : ''}{r.changePct}%
                </span>
              )}
            </div>
            {r.hasBase === false ? (
              <>
                <p className="mb-1.5 text-xs text-stone-500" data-testid="base-year-missing-note">No base year has been set for {r.scope}, so there is nothing to compare against.</p>
                <BarRow label={r.reportingYearLabel} value={r.reportingYear} color={r.reportingColor} testId={`base-year-reporting-${r.scope.replace(' ', '').toLowerCase()}`} />
              </>
            ) : (
              <div className="space-y-1.5">
                <BarRow label={r.baseYearLabel} value={r.baseYear} color={r.baseColor} testId={`base-year-base-${r.scope.replace(' ', '').toLowerCase()}`} />
                <BarRow label={r.reportingYearLabel} value={r.reportingYear} color={r.reportingColor} testId={`base-year-reporting-${r.scope.replace(' ', '').toLowerCase()}`} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
