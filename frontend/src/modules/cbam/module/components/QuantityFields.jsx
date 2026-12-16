import { useState } from "react";
import { Badge } from "../../ui";
import { TIER_TONE, UNITS } from "./processIo";

export function Num({ value, onChange, placeholder, testid, w = "w-28" }) {
  return (
    <input type="number" step="any" min={0} className={`input ${w}`} placeholder={placeholder} value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} data-testid={testid} />
  );
}

const Unit = ({ children }) => <span className="text-xs text-ink-soft">{children}</span>;

function FuelQuantity({ io, set, stream, tid }) {
  const [own, setOwn] = useState(Boolean(io.ncv || io.ef));
  return (
    <>
      <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="Quantity" testid={`${tid}-qty`} />
      <select className="input w-24" value={io.unit ?? "t"} onChange={(e) => set({ unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
      <button className="text-xs text-blue-600 underline" onClick={() => setOwn(!own)}>{own ? "Hide" : "Own"} NCV / EF</button>
      {stream && <Badge tone={TIER_TONE[stream.ef_tier] ?? "blue"} tiny>{stream.ef_source || "Factor"}</Badge>}
      {own && <><Num value={io.ncv} onChange={(ncv) => set({ ncv })} placeholder="NCV TJ/unit" w="w-32" /><Num value={io.ef} onChange={(ef) => set({ ef })} placeholder="EF tCO₂/TJ" w="w-32" /></>}
    </>
  );
}

function WithFactor({ io, set, unit, efPlaceholder, tid }) {
  return (
    <>
      <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder={unit} testid={`${tid}-qty`} /><Unit>{unit}</Unit>
      <Num value={io.ef} onChange={(ef) => set({ ef })} placeholder={efPlaceholder} w="w-40" />
    </>
  );
}

function Tonnes({ io, set, isInput, tid }) {
  return (
    <>
      <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="Tonnes" testid={`${tid}-qty`} /><Unit>t</Unit>
      {io.type === "raw_material" && isInput && <Num value={io.carbon_content} onChange={(carbon_content) => set({ carbon_content })} placeholder="Carbon tC/t" w="w-32" />}
    </>
  );
}

/** The numbers for one chosen input or output, shown by type. */
export function QuantityFields({ io, isInput, set, stream, tid }) {
  const grid = isInput && (io.source ?? "grid") === "grid";
  switch (io.type) {
    case "fuel": return <FuelQuantity io={io} set={set} stream={stream} tid={tid} />;
    case "electricity": return <WithFactor io={io} set={set} unit="MWh" efPlaceholder={grid ? "EF (blank = grid)" : "EF tCO₂e/MWh"} tid={tid} />;
    case "heat": return <WithFactor io={io} set={set} unit="TJ" efPlaceholder="EF tCO₂/TJ" tid={tid} />;
    case "waste_gas": return <><Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="TJ" testid={`${tid}-qty`} /><Unit>TJ</Unit></>;
    case "process_emissions": return <><Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="tCO₂e" testid={`${tid}-qty`} /><Unit>tCO₂e</Unit></>;
    default: return <Tonnes io={io} set={set} isInput={isInput} tid={tid} />;
  }
}
