import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Check, TriangleAlert } from "lucide-react";

export const TYPE_TONE = {
  raw: { pill: "bg-sky-50 text-sky-800 ring-sky-100", dot: "bg-sky-600", bar: "bg-sky-600" },
  precursor: { pill: "bg-orange-50 text-orange-800 ring-orange-100", dot: "bg-orange-500", bar: "bg-orange-500" },
  intermediate: { pill: "bg-lime-50 text-lime-800 ring-lime-100", dot: "bg-lime-600", bar: "bg-lime-600" },
  final: { pill: "bg-emerald-50 text-emerald-800 ring-emerald-100", dot: "bg-emerald-700", bar: "bg-emerald-800" },
  by_product: { pill: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-500", bar: "bg-slate-500" },
  co_product: { pill: "bg-violet-50 text-violet-800 ring-violet-100", dot: "bg-violet-500", bar: "bg-violet-500" },
};

export const CARD = "rounded-2xl border border-slate-200/70 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]";

/** Installation tabs with a count on each. */
export function TabActions({ children }) {
  const [el, setEl] = useState(null);
  useEffect(() => setEl(document.getElementById("install-tab-actions")), []);
  return el ? createPortal(children, el) : null;
}

export function InstallTabs({ tabs, value, onChange, counts = {} }) {
  return (
    <div className={`${CARD} flex w-fit max-w-full gap-1 overflow-x-auto p-1.5`} role="tablist" data-testid="installation-tabs">
      {tabs.map((t) => {
        const on = t === value;
        return (
          <button key={t} type="button" role="tab" aria-selected={on} onClick={() => onChange(t)} data-testid={`installation-tab-${t.toLowerCase().replace(/\s+/g, "-")}`}
            className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2 text-sm font-medium transition-colors ${on ? "bg-emerald-950 text-white" : "text-slate-600 hover:bg-slate-50"}`}>
            {t}
            {counts[t] != null && <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${on ? "bg-white/15 text-white" : "bg-slate-100 text-slate-500"}`}>{counts[t]}</span>}
          </button>
        );
      })}
    </div>
  );
}

/** A small side panel with an uppercase heading. */
export function SidePanel({ title, tid, children }) {
  return (
    <section className={`${CARD} p-6`} data-testid={tid}>
      <h4 className="mb-4 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">{title}</h4>
      {children}
    </section>
  );
}

/** A list of checks, each ok or needing attention. */
export function CheckList({ checks, tid }) {
  return (
    <ul className="flex flex-col gap-3.5" data-testid={tid}>
      {checks.map((c) => (
        <li key={c.label} className="flex items-start gap-3 text-sm text-slate-800">
          <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${c.ok ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-600"}`}>
            {c.ok ? <Check size={14} /> : <TriangleAlert size={13} />}
          </span>
          <span>{c.label}{c.detail && <span className="mt-0.5 block text-xs text-slate-500">{c.detail}</span>}</span>
        </li>
      ))}
    </ul>
  );
}
