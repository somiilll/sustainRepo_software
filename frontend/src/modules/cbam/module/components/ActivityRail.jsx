import { Chip } from "./ResultsBits";
const Dot = ({ done }) => <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${done ? "bg-emerald-600" : "bg-amber-400"}`} />;

function Item({ active, avatar, title, subtitle, done, badge, onClick, tid }) {
  return (
    <button type="button" onClick={onClick} data-testid={tid} aria-current={active}
      className={`relative flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-colors ${active ? "border-emerald-700 bg-emerald-50/70 shadow-sm ring-1 ring-emerald-700/20" : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"}`}>
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] text-sm font-semibold ${active ? "bg-emerald-900 text-white" : "bg-emerald-50 text-emerald-800"}`}>{avatar}</span>
      <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold leading-tight text-slate-900">{title}</span><span className="block truncate text-xs text-slate-500">{subtitle}</span></span>
      {badge && <Chip tone={badge.tone}>{badge.text}</Chip>}
      {done != null && <Dot done={done} />}
    </button>
  );
}

/** The processes of the route, in order, with whether each has all its quantities. */
export function ActivityRail({ shared, processes, selected, onSelect, title = "Process route", tidPrefix = "activity-nav", number = (i) => i + 1 }) {
  const first = shared && { id: "shared", avatar: "S", title: "Shared inputs", tid: `${tidPrefix}-shared`, ...shared };
  return (
    <nav className="self-start overflow-y-auto rounded-2xl xl:max-h-full border border-slate-200/80 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid="activity-rail">
      <h3 className="mb-4 px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</h3>
      <div className="relative flex flex-col gap-3">
        <span className="absolute bottom-6 left-7 top-6 -z-0 w-px bg-slate-200" aria-hidden />
        {first && <Item tid={first.tid} active={selected === first.id} avatar={first.avatar} title={first.title} subtitle={first.subtitle} done={first.done} onClick={() => onSelect(first.id)} />}
        {processes.map((p, i) => (
          <Item key={p.id} tid={`${tidPrefix}-${p.id}`} active={selected === p.id} avatar={number(i)} title={p.name} subtitle={p.subtitle} done={p.done} badge={p.badge} onClick={() => onSelect(p.id)} />
        ))}
      </div>
    </nav>
  );
}
