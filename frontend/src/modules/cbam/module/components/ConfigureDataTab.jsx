import { useState } from "react";
import { Settings2 } from "lucide-react";
import { Empty } from "../../ui";
import { ActivityRail } from "./ActivityRail";
import { Line, Panel } from "./ActivityPanels";
import { ProcessHeader } from "./ProcessHeader";
import { InputConfig, needsConfig } from "./InputConfig";
import { OutputConfig, needsOutputConfig } from "./OutputConfig";
import { allocationStatus } from "./allocation";
import { ioCounts } from "./activityStatus";

const GroupLabel = ({ children, tone, gap = "mt-1" }) => (
  <div className={`mb-3 flex items-center gap-3 ${gap}`}>
    <span className={`rounded-[6px] border px-2.5 py-1 text-xs font-semibold uppercase tracking-wider ${tone}`}>{children}</span>
    <span className="h-px flex-1 bg-slate-200/80" />
  </div>
);


/** Whether the allocations of an input add up to 100% across the processes. */
function AllocationPanel({ inputs, doc }) {
  const rows = inputs.filter((io) => io.tracking === "allocation").flatMap((io) => allocationStatus(io, doc.processes, doc.products));
  const seen = new Set();
  const unique = rows.filter((r) => !seen.has(r.label) && seen.add(r.label));
  if (!unique.length) return null;
  return (
    <Panel title="Allocation check" tid="configure-allocation">
      {unique.map((r) => (
        <Line key={r.label} label={r.label} tid={`configure-allocation-${r.label}`}
          value={<span className={r.over ? "text-red-600" : r.total === 100 ? "text-emerald-700" : "text-amber-600"}>{r.total}%</span>} />
      ))}
      <p className="mt-2 text-xs text-slate-500">Each shared item should add up to 100% across the processes.</p>
    </Panel>
  );
}

const MONITORING = [["Process Level Monitoring", "Measured for one process alone."], ["Installation Level Monitoring", "Measured for the whole installation and split between processes by allocation %."]];

const USE_GUIDE = [["Fully used in this route", "All of it is consumed by other processes of this route. Nothing is sold separately, so its emissions pass on to the products that use it."], ["Partly used outside the route", "Some of it is sold or used outside the route. Enter the quantity used outside and each process's share in Activity Data."]];

/** How each electricity, fuel, heat, raw material, precursor and product is monitored. No quantities here. */
export function ConfigureDataTab({ doc, upd }) {
  const [selected, setSelected] = useState(null);
  const setInput = (proc, id) => (patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, inputs: p.inputs.map((x) => (x.id === id ? { ...x, ...patch } : x)) })) });
  const setOutput = (proc, id) => (patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, outputs: p.outputs.map((x) => (x.id === id ? { ...x, ...patch } : x)) })) });
  const configurable = doc.processes.map((p, index) => ({ p, index, inputs: (p.inputs ?? []).filter((io) => needsConfig(io, doc.processes)), outputs: (p.outputs ?? []).filter(needsOutputConfig) })).filter((x) => x.inputs.length || x.outputs.length);
  if (!configurable.length) return <Empty icon={<Settings2 size={22} />} title="Nothing to configure" body="Add processes with electricity, fuel, heat, raw material, purchased precursor inputs, or product outputs first." />;
  const current = configurable.find((x) => x.p.id === selected) ?? configurable[0];
  const { p, index, inputs, outputs } = current;
  const nav = configurable.map((x) => ({ id: x.p.id, name: x.p.name, done: null, subtitle: `${ioCounts(x.p)} · ${x.inputs.length + x.outputs.length} to set up` }));
  return (
    <div className="grid gap-5 pt-5 xl:h-[calc(100vh-15rem)] xl:min-h-[30rem] xl:grid-cols-[14rem_minmax(0,1fr)_16rem]" data-testid="configure-data">
      <ActivityRail processes={nav} selected={current.p.id} onSelect={setSelected} number={(i) => configurable[i].index + 1} />
      <div className="flex min-h-0 flex-col" data-testid={`configure-${index}`}>
        <ProcessHeader tid="configure-header" avatar={index + 1} title={p.name} subtitle={nav.find((x) => x.id === p.id).subtitle} year={doc.reporting_year} />
        <div className="mt-5 min-h-0 flex-1 overflow-y-auto pb-4 pr-1" data-testid="configure-scroll">
          {!!inputs.length && <GroupLabel tone="border-emerald-200 bg-emerald-50 text-emerald-900">Inputs</GroupLabel>}
          {inputs.map((io, j) => <InputConfig key={io.id} io={io} set={setInput(p, io.id)} products={doc.products} processes={doc.processes} tid={`configure-${index}-${j}`} />)}
          {!!outputs.length && <GroupLabel gap="mt-10" tone="border-teal-200 bg-teal-50 text-teal-900">Outputs</GroupLabel>}
          {outputs.map((io, j) => <OutputConfig key={io.id} io={io} set={setOutput(p, io.id)} products={doc.products} tid={`configure-${index}-out-${j}`} />)}
        </div>
      </div>
      <aside className="flex min-h-0 flex-col gap-4 self-start overflow-y-auto xl:max-h-full" data-testid="configure-panels">
        <Panel title="Setup" tid="configure-setup">
          <Line label="Processes to configure" value={configurable.length} />
          <Line label="Inputs in this process" value={(p.inputs ?? []).length} />
          <Line label="Outputs in this process" value={(p.outputs ?? []).length} />
          <Line label="To set up here" value={inputs.length + outputs.length} />
        </Panel>
        <AllocationPanel inputs={inputs} doc={doc} />
        <Panel title="Monitoring levels" tid="configure-guide">
          {MONITORING.map(([name, text]) => <div key={name} className="py-1.5"><p className="text-sm font-medium text-slate-900">{name}</p><p className="text-xs text-slate-500">{text}</p></div>)}
        </Panel>
        <Panel title="Where a product is used" tid="configure-use-guide">
          {USE_GUIDE.map(([name, text]) => <div key={name} className="py-1.5"><p className="text-sm font-medium text-slate-900">{name}</p><p className="text-xs text-slate-500">{text}</p></div>)}
        </Panel>
      </aside>
    </div>
  );
}
