import { Num } from "./QuantityFields";
import { ConfigField, Segmented } from "./Segmented";
import { BIOMASS_CRITERIA, ENERGY_EF_UNITS, FUEL_METHODS, MASS_UNITS, NCV_UNITS, OWN_KEYS, QUANTITY_EF_UNITS } from "./fuelUnits";

const FUEL_FACTORS = { ipcc_defra: "IPCC / DEFRA", own: "Own" };

const Mini = ({ label, children }) => (
  <div className="text-xs text-slate-500"><p className="mb-1">{label}</p><div className="flex items-center gap-1.5">{children}</div></div>
);

function UnitSelect({ value, units, fallback, onChange, tid }) {
  return (
    <select className="input w-44" value={value ?? fallback} onChange={(e) => onChange(e.target.value)} data-testid={tid}>
      {Object.entries(units).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  );
}

const EfField = ({ d, set, units, fallback, tid }) => (
  <Mini label="Emission factor">
    <Num value={d.ef} onChange={(ef) => set({ ef })} placeholder="EF" w="w-28" testid={`${tid}-ef`} />
    <UnitSelect value={d.ef_unit} units={units} fallback={fallback} onChange={(ef_unit) => set({ ef_unit })} tid={`${tid}-ef-unit`} />
  </Mini>
);

function OwnParameters({ d, method, set, tid }) {
  if (method === "mass_balance") {
    return (
      <>
        <Mini label="Carbon content">
          <Num value={d.carbon_content} onChange={(carbon_content) => set({ carbon_content: carbon_content === "" ? "" : Math.min(100, carbon_content) })} placeholder="Carbon" w="w-28" testid={`${tid}-cc`} />
          <span className="text-sm text-slate-400">%</span>
        </Mini>
        <Mini label="Density override (optional)">
          <Num value={d.density} onChange={(density) => set({ density })} placeholder="Density" w="w-28" testid={`${tid}-density`} />
          <span className="text-sm text-slate-400">kg/L</span>
        </Mini>
      </>
    );
  }
  return (
    <>
      {method === "ncv_ef" && (
        <Mini label="NCV">
          <Num value={d.ncv} onChange={(ncv) => set({ ncv })} placeholder="NCV" w="w-28" testid={`${tid}-ncv`} />
          <UnitSelect value={d.ncv_unit} units={NCV_UNITS} fallback="TJ/unit" onChange={(ncv_unit) => set({ ncv_unit })} tid={`${tid}-ncv-unit`} />
        </Mini>
      )}
      {method === "ncv_ef"
        ? <EfField d={d} set={set} units={ENERGY_EF_UNITS} fallback="tCO2/TJ" tid={tid} />
        : <EfField d={d} set={set} units={QUANTITY_EF_UNITS} fallback="tCO2/unit" tid={tid} />}
      <Mini label="Oxidation factor">
        <Num value={d.of} onChange={(of) => set({ of })} placeholder="1" w="w-24" testid={`${tid}-of`} />
      </Mini>
    </>
  );
}

function FuelParameters({ fuel, d, own, custom, method, set, tid }) {
  return (
    <ConfigField label={fuel} hint={custom ? "Custom fuel: enter its own parameters" : own ? "Own parameters" : "Factor from IPCC / DEFRA"}>
      <div className="flex flex-wrap items-end gap-x-5 gap-y-3" data-testid={`${tid}-fuel-${fuel}`}>
        {(own || custom) && <OwnParameters d={d} method={method} set={set} tid={`${tid}-${fuel}`} />}
        {(own || custom) && (
          <>
            <Mini label="Biomass share (optional)">
              <Num value={d.biomass_pct} onChange={(biomass_pct) => set({ biomass_pct: biomass_pct === "" ? "" : Math.min(100, biomass_pct) })} placeholder="0" w="w-24" testid={`${tid}-${fuel}-biomass`} />
              <span className="text-sm text-slate-400">%</span>
            </Mini>
            {Number(d.biomass_pct) > 0 && (
              <Mini label="Sustainability criteria">
                <Segmented value={d.biomass_criteria} options={BIOMASS_CRITERIA} onChange={(biomass_criteria) => set({ biomass_criteria })} tid={`${tid}-${fuel}-criteria`} />
              </Mini>
            )}
          </>
        )}
      </div>
    </ConfigField>
  );
}

/** Where a fuel's emission factor comes from, how an own factor is calculated, and any biomass share. */
export function FuelConfig({ io, set, tid }) {
  const own = io.ef_source === "own";
  const custom = io.custom_fuels ?? [];
  const method = io.calc_method ?? "ncv_ef";
  const setFuel = (fuel, patch) => set({ data: { ...io.data, [fuel]: { ...io.data?.[fuel], ...patch } } });
  const withoutOwn = (unit) => Object.fromEntries((io.fuels ?? []).map((f) => {
    if (custom.includes(f)) return [f, io.data?.[f] ?? {}];
    const kept = Object.fromEntries(Object.entries(io.data?.[f] ?? {}).filter(([k]) => !OWN_KEYS.includes(k)));
    return [f, unit && !MASS_UNITS.includes(kept.unit) ? { ...kept, unit } : kept];
  }));
  const pickSource = (ef_source) => set({ ef_source, data: withoutOwn() });
  const pickMethod = (calc_method) => set({ calc_method, data: withoutOwn(calc_method === "mass_balance" ? "t" : undefined) });
  return (
    <>
      <ConfigField label="Emission factor" hint="Used to convert consumption to emissions">
        <Segmented value={io.ef_source} options={FUEL_FACTORS} tid={`${tid}-ef-source`} onChange={pickSource} />
      </ConfigField>
      {(own || custom.length > 0) && (
        <ConfigField label="Calculation method" hint="Mass balance uses the carbon in the fuel and needs the quantity in kg, g or t">
          <Segmented value={method} options={FUEL_METHODS} tid={`${tid}-calc-method`} onChange={pickMethod} />
        </ConfigField>
      )}
      {(io.fuels ?? []).map((fuel) => (
        <FuelParameters key={fuel} fuel={fuel} d={io.data?.[fuel] ?? {}} own={own} custom={custom.includes(fuel)} method={method} set={(patch) => setFuel(fuel, patch)} tid={tid} />
      ))}
    </>
  );
}
