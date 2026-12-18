import { Workflow } from "lucide-react";
import { Segmented } from "./Segmented";

const MODES = { separate: "Separate processes", joint: "Joint production process" };

/** Treat the whole route as one joint production process. Allowed only when no precursor is sold separately (Guidance 3, section 4.3.1). */
export function JointProcessCard({ doc, joint, upd }) {
  const blockers = joint?.blockers ?? [];
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="joint-process-card">
      <div className="flex flex-wrap items-center gap-4">
        <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-teal-200 bg-teal-50 text-teal-700"><Workflow size={18} /></span>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-emerald-950">Production process mode</h3>
          <p className="text-xs text-stone-500">A joint process attributes all emissions of the route to the goods that leave it. Free allocation still needs the precursor quantities.</p>
        </div>
        <Segmented value={doc.joint_process && !blockers.length ? "joint" : "separate"} options={MODES} tid="joint-process-mode"
          onChange={(m) => { if (m === "separate" || !blockers.length) upd({ joint_process: m === "joint" }); }} />
      </div>
      {!!blockers.length && <p className="mt-3 rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-800" data-testid="joint-process-blocked">Not allowed: {blockers.join(", ")} is partly used outside the route, so it is sold or used separately.</p>}
    </section>
  );
}
