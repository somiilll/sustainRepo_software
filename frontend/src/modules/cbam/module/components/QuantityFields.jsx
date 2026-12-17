import { Badge } from "../../ui";
import { TIER_TONE, UNITS } from "./processIo";

export const GhgTag = ({ source }) => (source === "ghg" ? <Badge tone="blue" tiny>GHG Data</Badge> : null);

export function Num({ value, onChange, placeholder, testid, w = "w-28" }) {
  return (
    <input type="number" step="any" min={0} className={`input ${w}`} placeholder={placeholder} value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} data-testid={testid} />
  );
}

const Unit = ({ children }) => <span className="text-xs text-ink-soft">{children}</span>;

/** Quantity and unit of one chosen fuel. The factor source is chosen in Configure data. */
export function FuelQuantity({ datum = {}, units = UNITS, set, stream, tid }) {
  return (
    <>
      <Num value={datum.quantity} onChange={(quantity) => set({ quantity, quantity_source: "" })} placeholder="Quantity" testid={`${tid}-qty`} />
      <select className="input w-24" value={datum.unit ?? "t"} onChange={(e) => set({ unit: e.target.value })}>{units.map((u) => <option key={u}>{u}</option>)}</select>
      <GhgTag source={datum.quantity_source} />
      {stream && <Badge tone={TIER_TONE[stream.ef_tier] ?? "blue"} tiny>{stream.ef_source || "Factor"}</Badge>}
    </>
  );
}

function WithFactor({ io, set, unit, efPlaceholder, tid }) {
  return (
    <>
      <Num value={io.quantity} onChange={(quantity) => set({ quantity, quantity_source: "" })} placeholder={unit} testid={`${tid}-qty`} /><Unit>{unit}</Unit><GhgTag source={io.quantity_source} />
      <Num value={io.ef} onChange={(ef) => set({ ef })} placeholder={efPlaceholder} w="w-40" />
    </>
  );
}

function Tonnes({ io, set, optional, tid }) {
  return (
    <>
      <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder={optional ? "Optional" : "Tonnes"} testid={`${tid}-qty`} /><Unit>t</Unit>
      {io.use_scope === "partial" && (
        <>
          <Num value={io.outside_quantity} onChange={(outside_quantity) => set({ outside_quantity })} placeholder="Used outside the route" w="w-52" testid={`${tid}-outside-qty`} /><Unit>t outside the route</Unit>
        </>
      )}
    </>
  );
}

/** The numbers for one chosen input or output, shown by type. */
export function QuantityFields({ io, set, optional = false, tid }) {
  switch (io.type) {
    case "electricity": return <><Num value={io.quantity} onChange={(quantity) => set({ quantity, quantity_source: "" })} placeholder="MWh" testid={`${tid}-qty`} /><Unit>MWh</Unit><GhgTag source={io.quantity_source} /></>;
    case "heat": return <WithFactor io={io} set={set} unit="TJ" efPlaceholder="EF tCO₂/TJ" tid={tid} />;
    case "waste_gas": return <><Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="TJ" testid={`${tid}-qty`} /><Unit>TJ</Unit></>;
    case "process_emissions": return <><Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="tCO₂e" testid={`${tid}-qty`} /><Unit>tCO₂e</Unit></>;
    default: return <Tonnes io={io} set={set} optional={optional} tid={tid} />;
  }
}
