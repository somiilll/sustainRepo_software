import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { fmt } from "../api";

const TONES = { green: "bg-emerald-50 text-emerald-800", amber: "bg-amber-50 text-amber-800", red: "bg-red-50 text-red-700", slate: "bg-slate-100 text-slate-600" };

export const Chip = ({ tone = "slate", children, tid }) => <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`} data-testid={tid}>{children}</span>;

/** One line per finished product: its SEE, SEFA and what is left to pay for. */
export function VerdictStrip({ goods }) {
  if (!goods.length) return null;
  return (
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="verdict-strip">
      {goods.map((g) => {
        const covered = g.net <= 0;
        return (
          <div key={g.id} className="rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid={`verdict-${g.id}`}>
            <div className="flex items-center justify-between gap-2"><p className="truncate text-sm font-semibold text-slate-900">{g.name}</p><Chip tone={covered ? "green" : "red"}>{covered ? "Covered by free allocation" : "Certificates due"}</Chip></div>
            <p className="mt-2 text-sm text-slate-500">SEE <b className="text-slate-800">{fmt.n(g.see, 3)}</b> · SEFA <b className="text-slate-800">{fmt.n(g.sefa, 3)}</b> · Net <b className={covered ? "text-emerald-700" : "text-red-600"}>{fmt.n(g.net, 3)}</b> tCO₂e/t</p>
          </div>
        );
      })}
    </div>
  );
}

/** A card that shows a title and a one-line total, and opens to show the working. */
export function Collapsible({ title, summary, tid, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid={tid}>
      <button type="button" className="flex w-full items-center gap-3 px-5 py-4 text-left" aria-expanded={open} onClick={() => setOpen(!open)} data-testid={`${tid}-toggle`}>
        <span className="flex-1 text-base font-semibold text-slate-900">{title}</span>
        <span className="text-sm font-medium text-emerald-800" data-testid={`${tid}-summary`}>{summary}</span>
        <ChevronDown size={18} className={`text-slate-400 transition-transform ${open ? "" : "-rotate-90"}`} />
      </button>
      {open && <div className="border-t border-slate-100 p-5">{children}</div>}
    </section>
  );
}
