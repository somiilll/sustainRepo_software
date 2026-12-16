import { useState } from "react";
import { Badge } from "../../ui";
import { ELECTRICITY_SOURCES, TIER_TONE, UNITS } from "./processIo";

export function Num({ value, onChange, placeholder, testid, w = "w-28" }) {
  return (
    <input type="number" step="any" min={0} className={`input ${w}`} placeholder={placeholder} value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} data-testid={testid} />
  );
}

const Unit = ({ children }) => <span className="text-xs text-ink-soft">{children}</span>;

export function FuelFields({ io, isInput, set, stream, tid }) {
  const [own, setOwn] = useState(Boolean(io.ncv || io.ef));
  return (
    <>
      <input className="input w-56" list="fuel-options" placeholder="Choose fuel" value={io.fuel ?? ""} onChange={(e) => set({ fuel: e.target.value })} data-testid={`${tid}-fuel`} />
      {!isInput ? (
        <><Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="Energy (TJ)" testid={`${tid}-qty`} /><Unit>TJ (waste gas / fuel leaving)</Unit></>
      ) : (
        <>
          <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="Quantity" testid={`${tid}-qty`} />
          <select className="input w-24" value={io.unit ?? "t"} onChange={(e) => set({ unit: e.target.value })}>{UNITS.map((u) => <option key={u}>{u}</option>)}</select>
          <button className="text-xs text-blue-600 underline" onClick={() => setOwn(!own)}>{own ? "Hide" : "Own"} NCV / EF</button>
          {stream && <Badge tone={TIER_TONE[stream.ef_tier] ?? "blue"} tiny>{stream.ef_source || "Factor"}</Badge>}
          {own && <><Num value={io.ncv} onChange={(ncv) => set({ ncv })} placeholder="NCV TJ/unit" w="w-32" /><Num value={io.ef} onChange={(ef) => set({ ef })} placeholder="EF tCO₂/TJ" w="w-32" /></>}
        </>
      )}
    </>
  );
}

export function ElectricityFields({ io, isInput, set, tid }) {
  const source = io.source ?? "grid";
  return (
    <>
      {isInput && <select className="input w-32" value={source} onChange={(e) => set({ source: e.target.value })} data-testid={`${tid}-source`}>
        {Object.entries(ELECTRICITY_SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}
      <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="MWh" testid={`${tid}-qty`} /><Unit>MWh</Unit>
      <Num value={io.ef} onChange={(ef) => set({ ef })} placeholder={isInput && source === "grid" ? "EF (blank = grid)" : "EF tCO₂e/MWh"} w="w-40" />
      {isInput && source === "chp" && <span className="text-xs text-amber-700">CHP: enter the EF from your monitoring plan.</span>}
    </>
  );
}

export function HeatFields({ io, set, tid }) {
  return (
    <>
      <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="TJ" testid={`${tid}-qty`} /><Unit>TJ</Unit>
      <Num value={io.ef} onChange={(ef) => set({ ef })} placeholder="EF tCO₂/TJ" w="w-32" />
    </>
  );
}

export function ProductFields({ io, isInput, set, products, kind, tid }) {
  const options = products.filter((p) => p.type === kind);
  return (
    <>
      <select className="input w-56" value={io.product_id ?? ""} onChange={(e) => set({ product_id: e.target.value })} data-testid={`${tid}-product`}>
        <option value="">Select product…</option>{options.map((p) => <option key={p.id} value={p.id}>{p.name || "(no name)"}</option>)}</select>
      <Num value={io.quantity} onChange={(quantity) => set({ quantity })} placeholder="Tonnes" testid={`${tid}-qty`} /><Unit>t</Unit>
      {io.type === "raw_material" && isInput && <Num value={io.carbon_content} onChange={(carbon_content) => set({ carbon_content })} placeholder="Carbon tC/t" w="w-32" />}
      {!options.length && <span className="text-xs text-amber-700">Add a {kind} product in the Products tab first.</span>}
    </>
  );
}
