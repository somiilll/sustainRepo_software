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

/** Selectable cards for choices that need a short explanation. options: { key: { label, description } }. */
export function OptionCards({ value, options, onChange, tid }) {
  return (
    <div role="radiogroup" className="grid w-full gap-2 sm:grid-cols-2" data-testid={tid}>
      {Object.entries(options).map(([key, { label, description }]) => {
        const on = value === key;
        return (
          <button key={key} type="button" role="radio" aria-checked={on} onClick={() => onChange(key)} data-testid={`${tid}-${key}`}
            className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors ${on ? "border-brand-600 bg-brand-50 shadow-sm" : "border-line bg-white hover:border-slate-300 hover:bg-slate-50"}`}>
            <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${on ? "border-brand bg-brand" : "border-slate-300"}`}>{on && <span className="h-1.5 w-1.5 rounded-full bg-white" />}</span>
            <span><span className="block text-sm font-semibold text-slate-800">{label}</span><span className="mt-0.5 block text-xs text-ink-soft">{description}</span></span>
          </button>
        );
      })}
    </div>
  );
}

const TONES = {
  electricity: "bg-amber-50 text-amber-600 ring-amber-200", fuel: "bg-rose-50 text-rose-600 ring-rose-200", heat: "bg-orange-50 text-orange-600 ring-orange-200",
  raw: "bg-sky-50 text-sky-600 ring-sky-200", precursor: "bg-violet-50 text-violet-600 ring-violet-200", shared: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  output: "bg-teal-50 text-teal-700 ring-teal-200",
};

/** A label with its control, lined up in two columns. */
export function ConfigField({ label, hint, children }) {
  return (
    <div className="grid gap-2 py-4 sm:grid-cols-[15rem_1fr] sm:items-start sm:gap-8">
      <div><p className="text-sm font-medium text-slate-800">{label}</p>{hint && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{hint}</p>}</div>
      <div className="flex flex-wrap items-center gap-2.5">{children}</div>
    </div>
  );
}

/** One input's settings: a coloured icon, its name and kind, and its fields. */
export function ConfigCard({ icon: Icon, title, hint, tone = "output", tid, children }) {
  return (
    <div className="mb-4 overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)] transition-colors last:mb-0 hover:border-slate-300" data-testid={tid}>
      <div className="flex items-center gap-3 border-b border-slate-100 bg-slate-50/60 px-5 py-3">
        <span className={`flex h-9 w-9 items-center justify-center rounded-lg ring-1 ${TONES[tone]}`}><Icon size={17} /></span>
        <p className="min-w-0 truncate text-sm font-semibold text-slate-900">{title}</p>
        {hint && <span className="ml-auto max-w-[50%] truncate rounded-full bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-500 ring-1 ring-slate-200">{hint}</span>}
      </div>
      <div className="divide-y divide-slate-100 px-5">{children}</div>
    </div>
  );
}
