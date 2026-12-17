import { useState } from "react";
import { ChevronDown } from "lucide-react";

/** A process card that opens and closes. */
export function ProcessSection({ title, subtitle, tid, children }) {
  const [open, setOpen] = useState(true);
  return (
    <section className="rounded-2xl border border-line bg-white shadow-sm" data-testid={tid}>
      <button className="flex w-full items-center justify-between gap-3 px-6 py-4 text-left" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={`${tid}-toggle`}>
        <span><span className="block text-base font-semibold text-slate-800">{title}</span>{subtitle && <span className="block text-xs text-ink-soft">{subtitle}</span>}</span>
        <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? "" : "-rotate-90"}`} />
      </button>
      {open && <div className="border-t border-line px-6 py-5" data-testid={`${tid}-body`}>{children}</div>}
    </section>
  );
}
