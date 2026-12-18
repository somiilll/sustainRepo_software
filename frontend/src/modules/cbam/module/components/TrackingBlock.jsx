import { ConfigField, OptionCards } from "./Segmented";
import { METHODS, trackingLabel } from "./ghgMatch";

/** How the consumption of an electricity, fuel or heat input is tracked. Allocation asks for this process's share. */
export function TrackingBlock({ io, set, status = [], allocationOnly = false, name, tid }) {
  return (
    <>
      {!allocationOnly && (
        <ConfigField label={trackingLabel(io.type, name)}>
          <OptionCards value={io.tracking} options={METHODS} onChange={(tracking) => set({ tracking })} tid={`${tid}-tracking-select`} />
        </ConfigField>
      )}
      {(allocationOnly || io.tracking === "allocation") && (
        <ConfigField label="Allocation % for this process" hint="Share of the total used by this process. All processes together cannot exceed 100%.">
          <div className="relative">
            <input type="number" min={0} max={100} className={`input w-28 pr-8 ${status.some((s) => s.over) ? "border-red-400" : ""}`} placeholder="0" value={io.allocation_pct ?? ""}
              onChange={(e) => set({ ...(allocationOnly && { tracking: "allocation" }), allocation_pct: e.target.value === "" ? "" : Math.min(100, Math.max(0, Number(e.target.value))) })} data-testid={`${tid}-allocation-pct`} />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">%</span>
          </div>
          <div className="w-full space-y-0.5" data-testid={`${tid}-allocation-total`}>
            {status.map((s) => (
              <p key={s.label} className={`text-xs ${s.over ? "font-medium text-red-600" : "text-slate-500"}`}>
                {s.label}: {s.total}% allocated ({s.parts.map((x) => `${x.process} ${x.pct}%`).join(", ")}){s.over && ". More than 100%. Reduce it."}
              </p>
            ))}
          </div>
        </ConfigField>
      )}
    </>
  );
}
