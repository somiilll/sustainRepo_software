import { useEffect, useRef } from "react";

/** The steps of a emissions report as numbered tabs. The row scrolls sideways when the screen is narrow, and the open step stays in view. */
export function StepTabs({ steps, value, onChange }) {
  const box = useRef(null);
  useEffect(() => { box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" }); }, [value]);
  return (
    <div ref={box} className="flex gap-1 overflow-x-auto [scrollbar-width:thin] rounded-2xl border border-slate-200/80 bg-white p-2 shadow-[0_1px_3px_rgba(15,23,42,0.04)]" role="tablist" data-testid="run-steps">
      {steps.map((label, i) => {
        const on = label === value;
        return (
          <button key={label} type="button" role="tab" aria-selected={on} onClick={() => onChange(label)} data-testid={`run-step-${i + 1}`}
            className={`flex flex-1 shrink-0 items-center gap-3 whitespace-nowrap rounded-xl border px-4 py-3 text-left text-sm font-medium transition-colors ${on ? "border-emerald-700 bg-emerald-50/70 text-slate-900 ring-1 ring-emerald-700/20" : "border-transparent text-slate-600 hover:bg-slate-50"}`}>
            <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold ${on ? "border-emerald-900 bg-emerald-900 text-white" : "border-slate-300 text-slate-500"}`}>{i + 1}</span>
            {label}
          </button>
        );
      })}
    </div>
  );
}
