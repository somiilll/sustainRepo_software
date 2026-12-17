/** A pill selector for choosing one of a few options. Clicking the chosen option again keeps it. */
export function Segmented({ value, options, onChange, tid }) {
  return (
    <div role="radiogroup" className="inline-flex flex-wrap gap-1 rounded-xl bg-slate-100 p-1" data-testid={tid}>
      {Object.entries(options).map(([key, label]) => {
        const on = value === key;
        return (
          <button key={key} type="button" role="radio" aria-checked={on} onClick={() => onChange(key)} data-testid={`${tid}-${key}`}
            className={`rounded-lg px-3.5 py-1.5 text-sm font-medium transition-colors ${on ? "bg-white text-brand shadow-sm ring-1 ring-line" : "text-slate-500 hover:text-slate-800"}`}>
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** A label with its control, lined up in two columns. */
export function ConfigField({ label, hint, children }) {
  return (
    <div className="grid gap-1.5 py-2.5 sm:grid-cols-[17rem_1fr] sm:items-start sm:gap-4">
      <div><p className="text-sm font-medium text-slate-700">{label}</p>{hint && <p className="text-xs text-ink-soft">{hint}</p>}</div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </div>
  );
}

/** One input's settings: an icon, its name, and its fields. */
export function ConfigCard({ icon: Icon, title, hint, tid, children }) {
  return (
    <div className="mb-3 rounded-xl border border-line bg-white p-4 shadow-[0_1px_2px_rgba(16,24,40,0.04)] last:mb-0" data-testid={tid}>
      <div className="mb-1 flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-mint text-brand"><Icon size={18} /></span>
        <div><p className="text-sm font-semibold text-slate-800">{title}</p>{hint && <p className="text-xs text-ink-soft">{hint}</p>}</div>
      </div>
      <div className="divide-y divide-line/70">{children}</div>
    </div>
  );
}
