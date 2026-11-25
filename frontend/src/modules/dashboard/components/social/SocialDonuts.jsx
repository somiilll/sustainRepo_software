import React from 'react';
import { ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';
import { formatNumber } from '../../services/numberFormat';

const pct = (value, total) => (total > 0 ? (value / total) * 100 : 0);

function Donut({ parts, centerLabel, centerValue, height = 210, testId }) {
  return (
    <div className="relative" data-testid={testId}>
      <ResponsiveContainer width="100%" height={height}>
        <PieChart>
          <Pie data={parts} dataKey="value" nameKey="name" innerRadius="68%" outerRadius="100%" startAngle={90} endAngle={-270} stroke="#fff" strokeWidth={3}>
            {parts.map((p) => <Cell key={p.name} fill={p.color} />)}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[10px] font-medium uppercase tracking-[0.18em] text-stone-400">{centerLabel}</span>
        <span className="text-3xl font-bold tabular-nums text-stone-900">{centerValue}</span>
      </div>
    </div>
  );
}

function LegendRow({ part, total, testId }) {
  return (
    <li className="flex items-center gap-3 py-2.5 text-sm" data-testid={testId}>
      <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: part.color }} />
      <span className="flex-1 text-stone-700">{part.name}</span>
      <span className="tabular-nums text-stone-500">{formatNumber(part.value, 0)}</span>
      <span className="w-14 text-right font-bold tabular-nums text-stone-900">{formatNumber(pct(part.value, total), 1)}%</span>
    </li>
  );
}

const STATUS_LABELS = { closed: 'Filed', pending: 'Resolution pending' };
const STATUS_COLORS = { closed: '#2F6F7E', pending: '#E8963A' };

/** `status` is [{name, value}] with Closed / Pending rows. */
export function ComplaintStatusDonut({ status }) {
  const parts = status.map((s) => ({ name: STATUS_LABELS[s.name.toLowerCase()] || s.name, value: s.value, color: STATUS_COLORS[s.name.toLowerCase()] || '#A8A29E' }));
  const total = parts.reduce((t, p) => t + p.value, 0);
  return (
    <div data-testid="complaint-status-donut">
      <Donut parts={parts} centerLabel="Complaints" centerValue={formatNumber(total, 0)} testId="complaint-status-chart" />
      <ul className="mt-2 divide-y divide-stone-100">{parts.map((p, i) => <LegendRow key={p.name} part={p} total={total} testId={`complaint-status-row-${i}`} />)}</ul>
    </div>
  );
}

const ATTENDEE_COLORS = ['#4558D6', '#2F6F7E', '#E8963A', '#8B5CF6', '#14B8A6', '#D2544E'];

/** `types` is [{name, value}]; the donut sits left with the legend on the right. */
export function TrainingAttendeeDonut({ types }) {
  const parts = types.map((t, i) => ({ ...t, color: ATTENDEE_COLORS[i % ATTENDEE_COLORS.length] }));
  const total = parts.reduce((t, p) => t + p.value, 0);
  return (
    <div className="grid grid-cols-1 items-center gap-4 sm:grid-cols-2" data-testid="training-attendee-donut">
      <Donut parts={parts} centerLabel="Trainings" centerValue={formatNumber(total, 0)} height={220} testId="training-attendee-chart" />
      <ul className="divide-y divide-stone-100">{parts.map((p, i) => <LegendRow key={p.name} part={p} total={total} testId={`training-attendee-row-${i}`} />)}</ul>
    </div>
  );
}

const GENDER = [['male', 'Male', '#4558D6'], ['female', 'Female', '#EC4899']];

/** Board split by gender: donut on the left, compact legend on the right. */
export function BoardDiversityCard({ board }) {
  const parts = GENDER.map(([key, name, color]) => ({ name, value: board[key] || 0, color }));
  const total = parts.reduce((t, p) => t + p.value, 0);
  return (
    <div className="flex items-center gap-3" data-testid="board-diversity">
      <div className="w-[48%] shrink-0">
        <Donut parts={parts} centerLabel="Board" centerValue={formatNumber(total, 0)} height={150} testId="board-diversity-chart" />
      </div>
      <ul className="flex-1 space-y-3">
        {parts.map((p) => (
          <li key={p.name} className="group relative cursor-default" data-testid={`board-${p.name.toLowerCase()}`}>
            <span className="flex items-center gap-1.5 text-sm text-stone-700">
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: p.color }} />
              {p.name} : <b className="tabular-nums text-stone-900">{formatNumber(pct(p.value, total), 1)}%</b>
            </span>
            <span className="pointer-events-none absolute left-0 top-full z-10 mt-1 whitespace-nowrap rounded-md bg-stone-900 px-2 py-1 text-xs text-white opacity-0 shadow transition-opacity group-hover:opacity-100" data-testid={`board-${p.name.toLowerCase()}-count`}>
              {p.value} {p.value === 1 ? 'member' : 'members'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
