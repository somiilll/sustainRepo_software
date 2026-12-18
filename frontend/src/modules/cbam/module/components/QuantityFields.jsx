import { Badge } from "../../ui";
import { StockCalc } from "./StockCalc";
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

function Tonnes({ io, set, optional, stock, tid }) {
  return (
    <>
      <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder={optional ? "For free allocation" : "Tonnes"} testid={`${tid}-qty`} /><Unit>t</Unit>
      {optional && (io.quantity === "" || io.quantity == null) && <span className="text-xs text-amber-700" data-testid={`${tid}-sefa-hint`}>Needed for free allocation (SEFA), not for SEE</span>}
      {stock && <StockCalc io={io} set={set} tid={tid} />}
      {io.use_scope === "partial" && (
        <>
          <Num value={io.outside_quantity} onChange={(outside_quantity) => set({ outside_quantity })} placeholder="Used outside the route" w="w-52" testid={`${tid}-outside-qty`} /><Unit>t outside the route</Unit>
        </>
      )}
    </>
  );
}

/** Waste gas energy: from volume and net calorific value (Guidance 3, section 4.8.5), or typed in directly as TJ. */
function WasteGas({ io, set, tid }) {
  const fromVolume = (patch) => {
    const next = { ...io, ...patch };
    set({ ...patch, ...(next.volume_nm3 !== "" && next.volume_nm3 != null && next.ncv_mj_nm3 !== "" && next.ncv_mj_nm3 != null ? { quantity: (next.volume_nm3 * next.ncv_mj_nm3) / 1e6 } : {}) });
  };
  return (
    <>
      <Num value={io.volume_nm3} onChange={(volume_nm3) => fromVolume({ volume_nm3 })} placeholder="Volume" w="w-32" testid={`${tid}-volume`} /><Unit>Nm³ ×</Unit>
      <Num value={io.ncv_mj_nm3} onChange={(ncv_mj_nm3) => fromVolume({ ncv_mj_nm3 })} placeholder="NCV" w="w-24" testid={`${tid}-ncv`} /><Unit>MJ/Nm³ =</Unit>
      <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="TJ" testid={`${tid}-qty`} /><Unit>TJ</Unit>
    </>
  );
}

/** The numbers for one chosen input or output, shown by type. */
export function QuantityFields({ io, set, optional = false, stock = false, tid }) {
  switch (io.type) {
    case "electricity": return <><Num value={io.quantity} onChange={(quantity) => set({ quantity, quantity_source: "" })} placeholder="MWh" testid={`${tid}-qty`} /><Unit>MWh</Unit><GhgTag source={io.quantity_source} /></>;
    case "heat": return <WithFactor io={io} set={set} unit="TJ" efPlaceholder="EF tCO₂/TJ" tid={tid} />;
    case "waste_gas": return <WasteGas io={io} set={set} tid={tid} />;
    case "flaring": return <><Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="Volume" w="w-32" testid={`${tid}-qty`} /><Unit>Nm³</Unit><Num value={io.ef} onChange={(ef) => set({ ef })} placeholder="0.00393" w="w-28" testid={`${tid}-ef`} /><Unit>tCO₂/Nm³ (optional)</Unit></>;
    case "process_emissions": return <><Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="tCO₂e" testid={`${tid}-qty`} /><Unit>tCO₂e</Unit></>;
    default: return <Tonnes io={io} set={set} optional={optional} stock={stock} tid={tid} />;
  }
}
