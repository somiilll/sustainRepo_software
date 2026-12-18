import { useState } from "react";
import { Empty, Segmented } from "../../ui";
import { ActivityLogsTab } from "./ActivityLogsTab";
import { logItems } from "./logItems";
import { Database, Plus } from "lucide-react";
import { ActivityPanels } from "./ActivityPanels";
import { ActivityRail } from "./ActivityRail";
import { entryProgress } from "./activityStatus";
import { MASS_UNITS } from "./fuelUnits";
import { IN_TYPES, OUT_TYPES, UNITS, rowLabel } from "./processIo";
import { FuelQuantity, QuantityFields } from "./QuantityFields";
import { GhgDataPanel } from "./GhgDataPanel";
import { UseGhgQuantity } from "./GhgQuantity";
import { TRACKED, ghgMatches } from "./ghgMatch";
import { isDerivedInput, isSharedInput } from "./allocation";
import { shownRows } from "./activityStatus";
import { SharedInputs, sharedGroups } from "./SharedInputs";
import { useGhgRecords } from "./useGhgRecords";

const Row = ({ label, kind, tid, children }) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-slate-100 px-6 py-4 first:border-t-0 [&_.input]:h-11 [&_.input]:rounded-xl" data-testid={tid}>
    <span className="flex w-64 flex-wrap items-center gap-2"><span className="text-[15px] font-semibold text-slate-900">{label}</span>{kind && <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs text-slate-500">{kind}</span>}</span>{children}
  </div>
);

const GroupLabel = ({ children, tone }) => (
  <div className="mb-3 mt-1 flex items-center gap-3">
    <span className={`rounded-md border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${tone}`}>{children}</span>
    <span className="h-px flex-1 bg-slate-200/80" />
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

function DataRows({ title, tone, types, isInput, items, shown, products, streams, onChange, index, ghg }) {
  const key = isInput ? "inputs" : "outputs";
  if (!shown.length) return null;
  const setRow = (io) => (patch) => onChange({ [key]: items.map((x) => (x.id === io.id ? { ...x, ...patch } : x)) });
  return (
    <div data-testid={`data-${key}-${index}`}>
      <GroupLabel tone={tone}>{title}</GroupLabel>
      <div className="mb-6 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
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
    </div>
  );
}

const Header = ({ avatar, title, subtitle, year }) => (
  <header className="flex items-center gap-5 rounded-2xl border border-slate-200/80 bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid="activity-header">
    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-lg font-semibold text-emerald-800 ring-1 ring-emerald-100">{avatar}</span>
    <div className="min-w-0 flex-1"><h2 className="text-2xl font-semibold text-slate-900">{title}</h2><p className="mt-1 text-[15px] text-slate-500">{subtitle}</p></div>
    <span className="rounded-full bg-emerald-50 px-4 py-1.5 text-sm font-semibold text-emerald-900">CY {year}</span>
  </header>
);

const countFilled = (groups, doc) => groups.filter((g) => doc.shared_quantities?.[g.id] !== "" && doc.shared_quantities?.[g.id] != null).length;

function ActivityData({ doc, upd }) {
  const ghg = { records: useGhgRecords(doc), year: doc.reporting_year };
  const [selected, setSelected] = useState(null);
  const setProc = (id, patch) => upd({ processes: doc.processes.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  if (!doc.processes.length) return <Empty icon={<Database size={22} />} title="No processes yet" body="Add processes and choose their inputs and outputs first." />;
  const shared = sharedGroups(doc);
  const nav = doc.processes.map((p) => {
    const progress = entryProgress(p, doc);
    const { inputs, outputs } = shownRows(p, doc);
    const ready = inputs.length + outputs.length > 0;
    return { id: p.id, name: p.name, progress, done: ready && progress.done >= progress.total, subtitle: ready ? `${inputs.length} in · ${outputs.length} out` : "Not configured" };
  });
  const sharedNav = shared.length ? { subtitle: `${shared.map((g) => g.name).join(", ")} · ${shared.length} input${shared.length === 1 ? "" : "s"}`, done: countFilled(shared, doc) === shared.length } : null;
  const current = selected === "shared" && sharedNav ? "shared" : doc.processes.find((p) => p.id === selected)?.id ?? doc.processes[0].id;
  const index = doc.processes.findIndex((p) => p.id === current);
  const p = doc.processes[index];
  return (
    <div className="grid gap-5 xl:grid-cols-[17rem_minmax(0,1fr)_19rem]" data-testid="activity-data">
      <ActivityRail shared={sharedNav} processes={nav} selected={current} onSelect={setSelected} />
      <div data-testid="activity-main">
        {current === "shared" ? (
          <>
            <Header avatar="S" title="Shared inputs" subtitle="Asked once for the run and split between processes by their allocation %" year={doc.reporting_year} />
            <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid="activity-shared"><SharedInputs doc={doc} upd={upd} groups={shared} /></div>
          </>
        ) : (
          <>
            <Header avatar={index + 1} title={p.name} subtitle={`Quantity consumed in CY ${doc.reporting_year}. The finished or intermediate product quantity is the activity level.`} year={doc.reporting_year} />
            <div className="mt-5" data-testid={`activity-${index}`}>
              <DataRows title="Inputs" tone="border-emerald-200 bg-emerald-50 text-emerald-900" types={IN_TYPES} isInput items={p.inputs ?? []} shown={shownRows(p, doc).inputs} products={doc.products} streams={doc.source_streams ?? []} onChange={(patch) => setProc(p.id, patch)} index={index} ghg={ghg} />
              <DataRows title="Outputs" tone="border-teal-200 bg-teal-50 text-teal-900" types={OUT_TYPES} items={p.outputs ?? []} shown={shownRows(p, doc).outputs} products={doc.products} streams={[]} onChange={(patch) => setProc(p.id, patch)} index={index} ghg={ghg} />
              {!(p.inputs?.length || p.outputs?.length) && <p className="text-sm text-slate-500">Choose inputs and outputs in the Processes tab first.</p>}
            </div>
          </>
        )}
      </div>
      <ActivityPanels doc={doc} process={current === "shared" ? null : p} progress={current === "shared" ? { done: countFilled(shared, doc), total: shared.length } : nav[index].progress} subject={current === "shared" ? "the shared inputs" : "this process"} />
    </div>
  );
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
