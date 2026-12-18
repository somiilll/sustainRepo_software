import { useState } from "react";
import { Empty, Segmented } from "../../ui";
import { ActivityLogsTab } from "./ActivityLogsTab";
import { logItems } from "./logItems";
import { Database, Plus } from "lucide-react";
import { ProcessSection } from "./ProcessSection";
import { MASS_UNITS } from "./fuelUnits";
import { IN_TYPES, OUT_TYPES, UNITS, rowLabel } from "./processIo";
import { FuelQuantity, QuantityFields } from "./QuantityFields";
import { GhgDataPanel } from "./GhgDataPanel";
import { UseGhgQuantity } from "./GhgQuantity";
import { TRACKED, ghgMatches } from "./ghgMatch";
import { isDerivedInput, isSharedInput } from "./allocation";
import { SharedInputs } from "./SharedInputs";
import { useGhgRecords } from "./useGhgRecords";

const Row = ({ label, kind, tid, children }) => (
  <div className="flex flex-wrap items-center gap-3 border-t border-line py-2 first:border-t-0" data-testid={tid}>
    <span className="w-56 truncate text-sm font-medium">{label} <span className="text-xs font-normal text-ink-soft">{kind}</span></span>{children}
  </div>
);

function FuelRows({ io, streams, set, tid, groups }) {
  if (!io.fuels?.length) return <Row label="Fuel" kind="Choose fuels in the Processes tab" tid={tid} />;
  return io.fuels.map((fuel) => {
    const own = io.ef_source === "own" || (io.custom_fuels ?? []).includes(fuel);
    const units = own && io.calc_method === "mass_balance" ? MASS_UNITS : UNITS;
    const setFuel = (patch) => set({ data: { ...io.data, [fuel]: { ...io.data?.[fuel], ...patch } } });
    return (
      <Row key={fuel} label={fuel} kind="Fuel" tid={`${tid}-${fuel}`}>
        <FuelQuantity datum={io.data?.[fuel]} units={units} stream={streams.find((s) => s.id === `${io.id}:${fuel}`)} tid={`${tid}-${fuel}`} set={setFuel} />
        <UseGhgQuantity group={groups.find((g) => g.label === fuel)} pct={io.allocation_pct} units={units} current={io.data?.[fuel]?.unit} density={io.data?.[fuel]?.density} onUse={setFuel} tid={`${tid}-${fuel}`} />
      </Row>
    );
  });
}

function DataRows({ title, types, isInput, items, products, processes, streams, onChange, index, ghg }) {
  const key = isInput ? "inputs" : "outputs";
  const shown = isInput ? items.filter((io) => !isDerivedInput(io, processes) && !isSharedInput(io)) : items;
  if (!shown.length) return null;
  const setRow = (io) => (patch) => onChange({ [key]: items.map((x) => (x.id === io.id ? { ...x, ...patch } : x)) });
  return (
    <div>
      <h4 className="mb-2 text-sm font-semibold text-ink-soft">{title}</h4>
      {shown.map((io, i) => {
        const tid = `data-${key}-${index}-${i}`;
        const allocated = isInput && io.tracking === "allocation" && TRACKED.includes(io.type);
        const groups = allocated ? ghgMatches(io, ghg.records, ghg.year) : [];
        const row = io.type === "fuel"
          ? <FuelRows io={io} streams={streams} set={setRow(io)} tid={tid} groups={groups} />
          : (
            <Row label={rowLabel(io, types, products)} kind={types[io.type]} tid={tid}>
              <QuantityFields io={io} set={setRow(io)} optional={!isInput && io.type === "intermediate_product" && io.use_scope !== "partial"} stock={isInput} tid={tid} />
              <UseGhgQuantity group={groups[0]} pct={io.allocation_pct} units={[io.type === "heat" ? "TJ" : "MWh"]} onUse={({ quantity, quantity_source }) => setRow(io)({ quantity, quantity_source, unit: io.type === "heat" ? "TJ" : "MWh" })} tid={tid} />
            </Row>
          );
        return (
          <div key={io.id}>
            {allocated && <GhgDataPanel io={io} records={ghg.records} year={ghg.year} tid={tid} />}
            {row}
          </div>
        );
      })}
    </div>
  );
}

function ActivityData({ doc, upd }) {
  const ghg = { records: useGhgRecords(doc), year: doc.reporting_year };
  const setProc = (id, patch) => upd({ processes: doc.processes.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  if (!doc.processes.length) return <Empty icon={<Database size={22} />} title="No processes yet" body="Add processes and choose their inputs and outputs first." />;
  return [<SharedInputs key="shared" doc={doc} upd={upd} />, ...doc.processes.map((p, i) => (
    <ProcessSection key={p.id} title={p.name} subtitle={`Quantity consumed in CY ${doc.reporting_year}. The finished or intermediate product quantity is the activity level.`} tid={`activity-${i}`}>
      <div className="grid gap-5">
        <DataRows title="Inputs" types={IN_TYPES} isInput items={p.inputs ?? []} products={doc.products} processes={doc.processes} streams={doc.source_streams ?? []} onChange={(patch) => setProc(p.id, patch)} index={i} ghg={ghg} />
        <DataRows title="Outputs" types={OUT_TYPES} items={p.outputs ?? []} products={doc.products} processes={doc.processes} streams={[]} onChange={(patch) => setProc(p.id, patch)} index={i} ghg={ghg} />
        {!(p.inputs?.length || p.outputs?.length) && <p className="text-xs text-ink-soft">Choose inputs and outputs in the Processes tab first.</p>}
      </div>
    </ProcessSection>
  ))];
}

export function ActivityDataTab({ doc, upd }) {
  const [sub, setSub] = useState("Data");
  const [adding, setAdding] = useState(false);
  const noneLeft = logItems(doc).every((i) => (doc.activity_logs ?? []).some((l) => l.key === i.key));
  return (
    <div className="flex flex-col gap-5 pt-5">
      <div className="flex items-center justify-between gap-4">
        <Segmented pill value={sub} onChange={setSub} options={["Data", "Logs"].map((t) => ({ value: t, label: t }))} />
        {sub === "Logs" && <button className="btn-primary" disabled={noneLeft} onClick={() => setAdding(true)} data-testid="log-new-btn"><Plus size={16} /> Add log</button>}
      </div>
      {sub === "Data" ? <ActivityData doc={doc} upd={upd} /> : <ActivityLogsTab doc={doc} upd={upd} adding={adding} setAdding={setAdding} />}
    </div>
  );
}
