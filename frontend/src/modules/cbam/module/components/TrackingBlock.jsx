import { Badge } from "../../ui";
import { fmt } from "../api";
import { METHODS, ghgMatches, trackingLabel } from "./ghgMatch";

function GhgData({ io, records, year, tid }) {
  const pct = Number(io.allocation_pct) || 0;
  return (
    <div className="mb-2 ml-1 space-y-1.5 rounded-lg bg-sky-50/60 px-3 py-2" data-testid={`${tid}-ghg`}>
      {ghgMatches(io, records, year).map((g) => {
        const total = g.records.reduce((n, r) => n + (Number(r.tco2e) || 0), 0);
        return (
          <div key={g.label} className="flex flex-wrap items-center gap-2 text-xs text-slate-700" data-testid={`${tid}-ghg-${g.label}`}>
            <span className="font-medium">{g.label}</span>
            {g.records.map((r) => (
              <span key={r.id} className="flex items-center gap-1.5">
                {r.period} · {fmt.n(r.quantity, 0)} {r.unit} · <b>{fmt.n(r.tco2e, 2)} tCO₂e</b><Badge tone="blue" tiny>GHG Data</Badge>
              </span>
            ))}
            {g.records.length > 1 && <span className="text-slate-500" data-testid={`${tid}-ghg-total-${g.label}`}>· CY {year} total: <b>{fmt.n(total, 2)} tCO₂e</b></span>}
            {!g.records.length && <span className="text-slate-400" data-testid={`${tid}-ghg-none`}>No GHG Data for CY {year}{g.other.length ? `. Only fiscal-year records found (${g.other.join(", ")}).` : ""}</span>}
            {!!g.records.length && !!pct && <span className="text-slate-500" data-testid={`${tid}-allocated`}>· {pct}% allocated to this process: <b>{fmt.n((total * pct) / 100, 2)} tCO₂e</b></span>}
          </div>
        );
      })}
    </div>
  );
}

/** How the consumption of an electricity, fuel or heat input is tracked. Allocation asks for the share and shows the facility's GHG data. */
export function TrackingBlock({ io, set, records, year, tid }) {
  return (
    <div className="mt-3 first:mt-0" data-testid={`${tid}-tracking`}>
      <label className="mb-1.5 flex flex-wrap items-center gap-3 text-sm">
        <span className="font-medium text-slate-700">{trackingLabel(io.type)}</span>
        <select className="input w-56" value={io.tracking ?? ""} onChange={(e) => set({ tracking: e.target.value })} data-testid={`${tid}-tracking-select`}>
          <option value="">Select method</option>
          {Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      {io.tracking === "allocation" && (
        <>
          <label className="mb-1.5 flex flex-wrap items-center gap-3 text-sm">
            <span className="text-slate-600">Allocation % for this process</span>
            <input type="number" min={0} max={100} className="input w-28" placeholder="%" value={io.allocation_pct ?? ""}
              onChange={(e) => set({ allocation_pct: e.target.value === "" ? "" : Math.min(100, Math.max(0, Number(e.target.value))) })} data-testid={`${tid}-allocation-pct`} />
          </label>
          <GhgData io={io} records={records} year={year} tid={tid} />
        </>
      )}
    </div>
  );
}
