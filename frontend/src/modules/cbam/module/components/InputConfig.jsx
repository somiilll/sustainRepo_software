import { Boxes, Flame, PackageCheck, Thermometer, Zap } from "lucide-react";
import { Num } from "./QuantityFields";
import { PercentInput } from "./PercentInput";
import { FuelConfig } from "./FuelConfig";
import { ConfigCard, ConfigField, Segmented } from "./Segmented";
import { IN_TYPES, rowLabel } from "./processIo";
import { TRACKED } from "./ghgMatch";
import { TrackingBlock } from "./TrackingBlock";
import { allocationStatus, isSharedIntermediate } from "./allocation";
import { WasteGasConfig } from "./WasteGasConfig";
import { SupplierSplit } from "./SupplierSplit";

const PRECURSORS = ["intermediate_product", "precursor_product"];
const ELECTRICITY_EF_UNITS = { "tCO2/MWh": "tCO₂e/MWh", "kgCO2/MWh": "kgCO₂e/MWh", "kgCO2/kWh": "kgCO₂e/kWh", "gCO2/kWh": "gCO₂e/kWh" };
const ELECTRICITY_FACTORS = { cea: "Default EF", own: "Custom EF" };
const RAW_MATERIAL_METHODS = { carbon: "Carbon content", ef: "Emission factor" };
const PRECURSOR_DATA = { verified: "Supplier's Verified Data", default: "CBAM Default Value" };
const isCbamGood = (cn) => Boolean(cn) && !String(cn).replace(/\D/g, "").startsWith("7204");

export const isPurchasedPrecursor = (io) => PRECURSORS.includes(io.type) && (io.sources ?? []).includes("purchased");
export const needsConfig = (io, processes) => TRACKED.includes(io.type) || io.type === "waste_gas" || io.type === "raw_material" || isPurchasedPrecursor(io) || isSharedIntermediate(io, processes);

function ElectricityFactor({ io, set, tid }) {
  return (
    <ConfigField label="Emission factor" hint="Default EF is the national grid factor, custom EF is your supplier's factor">
      <Segmented value={io.ef_source} options={ELECTRICITY_FACTORS} tid={`${tid}-ef-source`} onChange={(ef_source) => set({ ef_source, ef: "" })} />
      {io.ef_source === "own" && (
        <>
          <Num value={io.ef} onChange={(ef) => set({ ef })} placeholder="EF" w="w-32" testid={`${tid}-own-ef`} />
          <select className="input w-36" value={io.ef_unit ?? "tCO2/MWh"} onChange={(e) => set({ ef_unit: e.target.value })} data-testid={`${tid}-own-ef-unit`}>
            {Object.entries(ELECTRICITY_EF_UNITS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </>
      )}
    </ConfigField>
  );
}

function EmissionData({ io, set, tid, cn }) {
  const split = (io.suppliers ?? []).some((s) => s.request_id);
  return (
    <>
      <ConfigField label="Source of emission data" hint="Where the embedded emissions come from">
        <Segmented value={io.data_basis} options={PRECURSOR_DATA} tid={`${tid}-data-basis`} onChange={(data_basis) => set({ data_basis })} />
        {io.data_basis === "verified" && !split && (
          <>
            <Num value={io.see_direct} onChange={(see_direct) => set({ see_direct })} placeholder="Direct SEE tCO₂e/t" w="w-44" testid={`${tid}-see-direct`} />
            <Num value={io.see_indirect} onChange={(see_indirect) => set({ see_indirect })} placeholder="Indirect SEE tCO₂e/t" w="w-44" testid={`${tid}-see-indirect`} />
            <Num value={io.sefa} onChange={(sefa) => set({ sefa })} placeholder="SEFA tCO₂e/t" w="w-36" testid={`${tid}-sefa`} />
          </>
        )}
      </ConfigField>
      {io.data_basis === "verified" && (
        <ConfigField label="Suppliers" hint="Choose the suppliers this was bought from and the tonnes from each. Their verified data is filled in">
          <SupplierSplit io={io} set={set} cn={cn} tid={tid} />
        </ConfigField>
      )}
      {io.data_basis === "verified" && (
        <ConfigField label="Carbon content (optional)" hint="Carbon that comes in with this material counts in the direct emissions mass balance">
          <PercentInput value={io.carbon_pct} onChange={(carbon_pct) => set({ carbon_pct })} tid={`${tid}-carbon`} />
        </ConfigField>
      )}
    </>
  );
}

function PrecursorData({ io, set, products, status, tid }) {
  return (
    <ConfigCard icon={PackageCheck} title={rowLabel(io, IN_TYPES, products)} hint="Purchased precursor" tone="precursor" tid={`${tid}-precursor`}>
      <TrackingBlock io={io} set={set} status={status} name={rowLabel(io, IN_TYPES, products)} tid={tid} />
      <EmissionData io={io} set={set} tid={tid} cn={products.find((p) => p.id === io.product_id)?.cn_code} />
    </ConfigCard>
  );
}

const percentOf = (io) => io.carbon_pct ?? (io.carbon_content === undefined || io.carbon_content === null || io.carbon_content === "" ? "" : Number((io.carbon_content * 100).toPrecision(8)));

function RawMaterial({ io, set, products, status, tid }) {
  const method = io.rm_method ?? "carbon";
  const cn = products.find((p) => p.id === io.product_id)?.cn_code;
  const methods = isCbamGood(cn) ? { ...RAW_MATERIAL_METHODS, cbam: "CBAM Value" } : RAW_MATERIAL_METHODS;
  return (
    <ConfigCard icon={Boxes} title={rowLabel(io, IN_TYPES, products)} hint="Raw material" tone="raw" tid={`${tid}-raw-material`}>
      <TrackingBlock io={io} set={set} status={status} name={rowLabel(io, IN_TYPES, products)} tid={tid} />
      <ConfigField label="Emissions based on" hint="Leave empty if the material has no carbon">
        <Segmented value={method} options={methods} tid={`${tid}-rm-method`} onChange={(rm_method) => set({ rm_method, ...(rm_method === "cbam" && !io.data_basis ? { data_basis: "default" } : {}) })} />
        {method === "cbam" ? null : method === "carbon"
          ? <PercentInput value={percentOf(io)} onChange={(carbon_pct) => set({ carbon_pct, carbon_content: "" })} tid={`${tid}-carbon`} />
          : (
            <>
              <Num value={io.ef} onChange={(ef) => set({ ef })} placeholder="EF" w="w-28" testid={`${tid}-rm-ef`} />
              <span className="text-sm text-slate-400">tCO₂/t</span>
            </>
          )}
      </ConfigField>
      {method === "cbam" && <EmissionData io={io} set={set} tid={tid} cn={cn} />}
    </ConfigCard>
  );
}

const ICONS = { electricity: Zap, fuel: Flame, heat: Thermometer };

/** What a run asks for one input: how it is tracked and where its emission factor comes from. */
export function InputConfig({ io, set, products, processes, tid }) {
  const shared = isSharedIntermediate(io, processes);
  const status = io.tracking === "allocation" || shared ? allocationStatus(io, processes, products) : [];
  if (shared) {
    return (
      <ConfigCard icon={PackageCheck} title={rowLabel(io, IN_TYPES, products)} hint="Shared intermediate" tone="shared" tid={`${tid}-shared`}>
        <TrackingBlock io={io} set={set} status={status} allocationOnly tid={tid} />
      </ConfigCard>
    );
  }
  if (io.type === "waste_gas") return <WasteGasConfig io={io} set={set} products={products} tid={tid} />;
  if (io.type === "raw_material") return <RawMaterial io={io} set={set} products={products} status={status} tid={tid} />;
  if (isPurchasedPrecursor(io)) return <PrecursorData io={io} set={set} products={products} status={status} tid={tid} />;
  return (
    <ConfigCard icon={ICONS[io.type]} title={rowLabel(io, IN_TYPES, products)} hint={io.type === "fuel" ? "Fuel" : IN_TYPES[io.type]} tone={io.type} tid={`${tid}-card`}>
      <TrackingBlock io={io} set={set} status={status} name={io.type === "fuel" ? (io.fuels ?? []).join(", ") : undefined} tid={tid} />
      {io.type === "electricity" && <ElectricityFactor io={io} set={set} tid={tid} />}
      {io.type === "fuel" && <FuelConfig io={io} set={set} tid={tid} />}
    </ConfigCard>
  );
}
