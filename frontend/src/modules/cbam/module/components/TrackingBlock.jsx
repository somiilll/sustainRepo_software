import { Badge } from "../../ui";
import { fmt } from "../api";
import { METHODS, ghgMatches, trackingLabel } from "./ghgMatch";

function GhgData({ io, records, tid }) {
  return (
    <div className="mb-2 ml-1 space-y-1.5 rounded-lg bg-sky-50/60 px-3 py-2" data-testid={`${tid}-ghg`}>
      {ghgMatches(io, records).map((g) => (
        <div key={g.label} className="flex flex-wrap items-center gap-2 text-xs text-slate-700" data-testid={`${tid}-ghg-${g.label}`}>
          <span className="font-medium">{g.label}</span>
          {g.records.length ? g.records.map((r) => (
            <span key={r.id} className="flex items-center gap-1.5">
              {r.period} · {fmt.n(r.quantity, 0)} {r.unit} · <b>{fmt.n(r.tco2e, 2)} tCO₂e</b><Badge tone="blue" tiny>GHG Data</Badge>
            </span>
          )) : <span className="text-slate-400">No GHG Data found for this facility</span>}
        </div>
      ))}
    </div>
  );
}

/** How the consumption of an electricity, fuel or heat input is tracked. Allocation shows the facility's GHG data. */
export function TrackingBlock({ io, set, records, tid }) {
  return (
    <div className="mt-3 first:mt-0" data-testid={`${tid}-tracking`}>
      <label className="mb-1.5 flex flex-wrap items-center gap-3 text-sm">
        <span className="font-medium text-slate-700">{trackingLabel(io.type)}</span>
        <select className="input w-56" value={io.tracking ?? ""} onChange={(e) => set({ tracking: e.target.value })} data-testid={`${tid}-tracking-select`}>
          <option value="">Select method</option>
          {Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      {io.tracking === "allocation" && <GhgData io={io} records={records} tid={tid} />}
    </div>
  );
}
