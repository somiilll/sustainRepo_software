import { useState } from "react";
import { ChevronDown } from "lucide-react";

/** A process card that opens and closes. */
export function ProcessSection({ title, subtitle, index, tid, children }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="mb-5 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" data-testid={tid}>
      <button className="flex w-full items-center gap-4 bg-slate-50/60 px-6 py-4 text-left transition-colors hover:bg-slate-50" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={`${tid}-toggle`}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-100 text-sm font-semibold text-brand ring-1 ring-brand-200">{index == null ? String(title)[0] : index + 1}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-base font-semibold text-slate-900">{title}</span>{subtitle && <span className="block text-xs text-slate-500">{subtitle}</span>}</span>
        <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform duration-200 ${open ? "" : "-rotate-90"}`} />
      </button>
      {open && <div className="border-t border-slate-100 px-6 py-5" data-testid={`${tid}-body`}>{children}</div>}
    </section>
  );
}
