import { fmt } from "../api";
import { Badge } from "../../ui";
import { StockCalc } from "./StockCalc";
import { QTY_UNITS, UNITS } from "./processIo";
import { tjFromVolume } from "./wasteGas";

const TAGS = { ghg: ["blue", "GHG Data"], log: ["green", "Activity Log"] };
export const GhgTag = ({ source }) => (TAGS[source] ? <Badge tone={TAGS[source][0]} tiny>{TAGS[source][1]}</Badge> : null);

export function Num({ value, onChange, placeholder, testid, w = "w-28" }) {
  return (
    <input type="number" step="any" min={0} className={`input ${w}`} placeholder={placeholder} value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} data-testid={testid} />
  );
}

const Unit = ({ children }) => <span className="text-xs text-ink-soft">{children}</span>;

/** A small unit dropdown. A missing value means the first option. */
export function UnitSelect({ value, options, onChange, tid }) {
  return <select className="input w-24" value={value ?? options[0]} onChange={(e) => onChange(e.target.value)} data-testid={tid}>{options.map((u) => <option key={u}>{u}</option>)}</select>;
}

/** Quantity and unit of one chosen fuel. The factor source is chosen in Configure data. */
export function FuelQuantity({ datum = {}, units = UNITS, set, tid }) {
  return (
    <>
      <Num value={datum.quantity} onChange={(quantity) => set({ quantity, quantity_source: "" })} placeholder="Quantity" testid={`${tid}-qty`} />
      <select className="input w-24" value={datum.unit ?? "t"} onChange={(e) => set({ unit: e.target.value })}>{units.map((u) => <option key={u}>{u}</option>)}</select>
      <GhgTag source={datum.quantity_source} />
    </>
  );
}

function WithFactor({ io, set, units, efPlaceholder, tid }) {
  return (
    <>
      <Num value={io.quantity} onChange={(quantity) => set({ quantity, quantity_source: "" })} placeholder={io.unit ?? units[0]} testid={`${tid}-qty`} />
      <UnitSelect value={io.unit} options={units} onChange={(unit) => set({ unit })} tid={`${tid}-unit`} /><GhgTag source={io.quantity_source} />
      <Num value={io.ef} onChange={(ef) => set({ ef })} placeholder={efPlaceholder} w="w-40" />
    </>
  );
}

const SHOW_STOCK = false;

function Tonnes({ io, set, optional, stock, tid }) {
  return (
    <>
      <Num value={io.quantity} onChange={(quantity) => set({ quantity, quantity_source: "" })} placeholder={io.use_scope === "partial" ? "Total quantity made" : optional ? "For free allocation" : "Quantity"} testid={`${tid}-qty`} />
      <UnitSelect value={io.unit} options={QTY_UNITS.mass} onChange={(unit) => set({ unit })} tid={`${tid}-unit`} /><GhgTag source={io.quantity_source} />
      {optional && (io.quantity === "" || io.quantity == null) && <span className="text-xs text-amber-700" data-testid={`${tid}-sefa-hint`}>Needed for free allocation (SEFA), not for SEE</span>}
      {SHOW_STOCK && stock && <StockCalc io={io} set={set} tid={tid} />}
      {io.use_scope === "partial" && (
        <>
          <Num value={io.outside_quantity} onChange={(outside_quantity) => set({ outside_quantity })} placeholder="Quantity used outside the route" w="w-64" testid={`${tid}-outside-qty`} />
          <span className="input flex w-24 items-center justify-center bg-slate-50 text-sm text-slate-700" data-testid={`${tid}-outside-unit`}>{io.unit ?? "t"}</span>
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700" data-testid={`${tid}-in-route-qty`}>
            Used in the route: <b className="tabular-nums text-slate-900">{fmt.n(Math.max((Number(io.quantity) || 0) - (Number(io.outside_quantity) || 0), 0), 2)}</b> {io.unit ?? "t"}
          </span>
        </>
      )}
    </>
  );
}

const TJ_PER = { TJ: 1, GJ: 1e-3, MWh: 0.0036 };
const filled = (v) => v !== "" && v != null;
const tj = (v) => (filled(v) ? Number(v).toLocaleString("en-GB", { maximumFractionDigits: 6 }) : "–");

/** Waste gas energy in TJ: a volume in Nm³ (its NCV is set in Configure data), or the energy typed in as TJ, GJ or MWh (Guidance 3, section 4.8.5). */
function WasteGas({ io, set, tid }) {
  const mode = io.wg_unit ?? (io.volume_nm3 == null && filled(io.quantity) ? "TJ" : "Nm3");
  const energyValue = io.energy_value ?? (mode === "TJ" ? io.quantity : "");
  const fromVolume = (patch) => set({ ...patch, quantity_source: "", quantity: tjFromVolume(io, patch) });
  const fromEnergy = (value, unit) => set({ wg_unit: unit, energy_value: value, quantity_source: "", quantity: filled(value) ? value * TJ_PER[unit] : "" });
  const pick = (unit) => (unit === "Nm3" ? fromVolume({ wg_unit: "Nm3" }) : fromEnergy(energyValue, unit));
  const modeSelect = <select className="input w-24" value={mode} onChange={(e) => pick(e.target.value)} data-testid={`${tid}-unit`}><option value="Nm3">Nm³</option><option>TJ</option><option>GJ</option><option>MWh</option></select>;
  if (mode === "Nm3") {
    return (
      <>
        <Num value={io.volume_nm3} onChange={(volume_nm3) => fromVolume({ volume_nm3 })} placeholder="Volume" w="w-32" testid={`${tid}-volume`} />{modeSelect}
        <Unit>=</Unit><span className="text-sm font-medium tabular-nums text-slate-700" data-testid={`${tid}-qty`}>{tj(io.quantity)}</span><Unit>TJ</Unit><GhgTag source={io.quantity_source} />
        {filled(io.volume_nm3) && !filled(io.quantity) && <span className="text-xs text-amber-700" data-testid={`${tid}-ncv-missing`}>Set the net calorific value in Configure data</span>}
      </>
    );
  }
  return (
    <>
      <Num value={energyValue} onChange={(v) => fromEnergy(v, mode)} placeholder="Energy" w="w-32" testid={`${tid}-energy`} />{modeSelect}
      {mode !== "TJ" && <Unit>= <span data-testid={`${tid}-qty`}>{tj(io.quantity)}</span> TJ</Unit>}
      <GhgTag source={io.quantity_source} />
    </>
  );
}

/** The numbers for one chosen input or output, shown by type. */
export function QuantityFields({ io, set, optional = false, stock = false, tid }) {
  switch (io.type) {
    case "electricity": return <><Num value={io.quantity} onChange={(quantity) => set({ quantity, quantity_source: "" })} placeholder={io.unit ?? "MWh"} testid={`${tid}-qty`} /><UnitSelect value={io.unit} options={QTY_UNITS.electricity} onChange={(unit) => set({ unit })} tid={`${tid}-unit`} /><GhgTag source={io.quantity_source} /></>;
    case "heat": return <WithFactor io={io} set={set} units={QTY_UNITS.heat} efPlaceholder="EF tCO₂/TJ" tid={tid} />;
    case "waste_gas": return <WasteGas io={io} set={set} tid={tid} />;
    case "flaring": return <><Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="Volume" w="w-32" testid={`${tid}-qty`} /><Unit>Nm³</Unit><Num value={io.ef} onChange={(ef) => set({ ef })} placeholder="0.00393" w="w-28" testid={`${tid}-ef`} /><Unit>tCO₂/Nm³ (optional)</Unit></>;
    case "process_emissions": return <><Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="tCO₂e" testid={`${tid}-qty`} /><Unit>tCO₂e</Unit></>;
    default: return <Tonnes io={io} set={set} optional={optional} stock={stock} tid={tid} />;
  }
}
