import { useState } from "react";
import { Settings2 } from "lucide-react";
import { Empty } from "../../ui";
import { ActivityRail } from "./ActivityRail";
import { ProcessHeader } from "./ProcessHeader";
import { InputConfig, needsConfig } from "./InputConfig";
import { OutputConfig, needsOutputConfig } from "./OutputConfig";
import { ioCounts } from "./activityStatus";

const GroupLabel = ({ children, tone, gap = "mt-1" }) => (
  <div className={`mb-3 flex items-center gap-3 ${gap}`}>
    <span className={`rounded-[6px] border px-2.5 py-1 text-xs font-semibold uppercase tracking-wider ${tone}`}>{children}</span>
    <span className="h-px flex-1 bg-slate-200/80" />
  </div>
);


/** How each electricity, fuel, heat, raw material, precursor and product is monitored. No quantities here. */
export function ConfigureDataTab({ doc, upd }) {
  const [selected, setSelected] = useState(null);
  const setInput = (proc, id) => (patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, inputs: p.inputs.map((x) => (x.id === id ? { ...x, ...patch } : x)) })) });
  const setOutput = (proc, id) => (patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, outputs: p.outputs.map((x) => (x.id === id ? { ...x, ...patch } : x)) })) });
  const configurable = doc.processes.map((p, index) => ({ p, index, inputs: (p.inputs ?? []).filter((io) => needsConfig(io, doc.processes)), outputs: (p.outputs ?? []).filter(needsOutputConfig) })).filter((x) => x.inputs.length || x.outputs.length);
  if (!configurable.length) return <Empty icon={<Settings2 size={22} />} title="Nothing to configure" body="Add processes with electricity, fuel, heat, raw material, purchased precursor inputs, or product outputs first." />;
  const current = configurable.find((x) => x.p.id === selected) ?? configurable[0];
  const { p, index, inputs, outputs } = current;
  const nav = configurable.map((x) => ({ id: x.p.id, name: x.p.name, done: null, subtitle: ioCounts(x.p) }));
  return (
    <div className="grid gap-5 pt-5 xl:h-[calc(100vh-15rem)] xl:min-h-[30rem] xl:grid-cols-[14rem_minmax(0,1fr)]" data-testid="configure-data">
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
    </div>
  );
}
