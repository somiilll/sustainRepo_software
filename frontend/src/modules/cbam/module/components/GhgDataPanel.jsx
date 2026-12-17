import { Badge } from "../../ui";
import { fmt } from "../api";
import { ghgMatches } from "./ghgMatch";

/** The facility's GHG records for the calendar year behind an allocated input, with this process's share. */
export function GhgDataPanel({ io, records, year, tid }) {
  const pct = Number(io.allocation_pct) || 0;
  const groups = ghgMatches(io, records, year);
  if (!groups.length) return null;
  return (
    <div className="mb-3 ml-1 space-y-1.5 rounded-lg bg-sky-50/60 px-3 py-2" data-testid={`${tid}-ghg`}>
      {groups.map((g) => {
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
