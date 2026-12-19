import { massCheck } from "./activityStatus";

const fmtT = (n) => Math.round(n).toLocaleString("en-GB");

export const Panel = ({ title, tid, children }) => (
  <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid={tid}>
    <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</h3>
    {children}
  </section>
);

export const Line = ({ label, value, big, tid }) => (
  <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
    <span className="text-slate-500">{label}</span>
    <span className={`text-right tabular-nums ${big ? "text-xl font-semibold text-emerald-900" : "font-medium text-slate-900"}`} data-testid={tid}>{value}</span>
  </div>
);

/** The side panels of Activity Data: progress, a mass check and the reporting basis. */
export function ActivityPanels({ doc, process, progress, subject }) {
  const mass = process ? massCheck(process, doc) : null;
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <aside className="flex flex-col gap-4" data-testid="activity-panels">
      <Panel title="Data entry" tid="activity-progress">
        <p className="mb-3"><span className="text-2xl font-semibold text-slate-900" data-testid="activity-progress-count">{progress.done} of {progress.total}</span> <span className="text-sm text-slate-500">quantities entered</span></p>
        <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-2 rounded-full bg-emerald-700 transition-all duration-300" style={{ width: `${pct}%` }} /></div>
        <p className="mt-3 text-sm text-slate-500">{progress.done >= progress.total ? `All quantities entered for ${subject}.` : `${progress.total - progress.done} still to enter for ${subject}.`}</p>
      </Panel>
      {mass && (
        <Panel title="Mass check" tid="activity-mass-check">
          <p className="mb-2 text-sm text-slate-500">{process.name}, mass inputs vs output</p>
          <Line label="Inputs (t)" value={fmtT(mass.inT)} tid="mass-inputs" />
          <Line label="Output (t)" value={fmtT(mass.outT)} tid="mass-output" />
          <Line label="Output / input" value={`${mass.ratio.toFixed(1)}%`} big tid="mass-ratio" />
        </Panel>
      )}
      <Panel title="Reporting basis" tid="activity-basis">
        <Line label="Calendar year" value={`CY ${doc.reporting_year}`} />
        <Line label="Activity level" value="Finished or intermediate product quantity" />
      </Panel>
    </aside>
  );
}
