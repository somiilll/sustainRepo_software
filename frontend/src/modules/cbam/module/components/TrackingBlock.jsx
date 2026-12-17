import { ConfigField, Segmented } from "./Segmented";
import { METHODS, trackingLabel } from "./ghgMatch";

/** How the consumption of an electricity, fuel or heat input is tracked. Allocation asks for this process's share. */
export function TrackingBlock({ io, set, tid }) {
  return (
    <>
      <ConfigField label={trackingLabel(io.type)}>
        <Segmented value={io.tracking} options={METHODS} onChange={(tracking) => set({ tracking })} tid={`${tid}-tracking-select`} />
      </ConfigField>
      {io.tracking === "allocation" && (
        <ConfigField label="Allocation % for this process" hint="Share of the facility total used by this process">
          <div className="relative">
            <input type="number" min={0} max={100} className="input w-28 pr-8" placeholder="0" value={io.allocation_pct ?? ""}
              onChange={(e) => set({ allocation_pct: e.target.value === "" ? "" : Math.min(100, Math.max(0, Number(e.target.value))) })} data-testid={`${tid}-allocation-pct`} />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-400">%</span>
          </div>
        </ConfigField>
      )}
    </>
  );
}
