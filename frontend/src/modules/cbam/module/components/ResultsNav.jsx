import { Chip } from "./ResultsBits";

function Tab({ active, avatar, title, subtitle, badge, onClick, tid }) {
  return (
    <button type="button" onClick={onClick} data-testid={tid} aria-current={active}
      className={`flex min-w-[10rem] shrink-0 items-center gap-3 rounded-xl border px-3.5 py-2.5 text-left transition-colors ${active ? "border-emerald-700 bg-emerald-50/70 ring-1 ring-emerald-700/20" : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"}`}>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-sm font-semibold ${active ? "bg-emerald-900 text-white" : "bg-emerald-50 text-emerald-800"}`}>{avatar}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-900">{title}</span>{subtitle && <span className="block truncate text-xs text-slate-500">{subtitle}</span>}</span>
      {badge && <Chip tone={badge.tone}>{badge.text}</Chip>}
    </button>
  );
}

/** Overview and each process of the route as a row of tabs above the results. */
export function ResultsNav({ overview, processes, selected, onSelect }) {
  return (
    <nav className="flex gap-3 overflow-x-auto rounded-2xl border border-slate-200/80 bg-white p-3 shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid="results-nav">
      <Tab tid={overview.tid} active={selected === overview.id} avatar={overview.avatar} title={overview.title} subtitle={overview.subtitle} onClick={() => onSelect(overview.id)} />
      {processes.map((p, i) => <Tab key={p.id} tid={`results-nav-${p.id}`} active={selected === p.id} avatar={i + 1} title={p.name} subtitle={p.subtitle} badge={p.badge} onClick={() => onSelect(p.id)} />)}
    </nav>
  );
}
