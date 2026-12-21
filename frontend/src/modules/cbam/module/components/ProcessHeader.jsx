/** The title card of the process being edited. */
export const ProcessHeader = ({ avatar, title, subtitle, year, tid }) => (
  <header className="flex shrink-0 items-center gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid={tid}>
    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-base font-semibold text-emerald-800 ring-1 ring-emerald-100">{avatar}</span>
    <div className="min-w-0 flex-1"><h2 className="text-xl font-semibold text-slate-900">{title}</h2>{subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}</div>
    <span className="rounded-full bg-emerald-50 px-3.5 py-1 text-sm font-semibold text-emerald-900">CY {year}</span>
  </header>
);
