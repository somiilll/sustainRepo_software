import { useQuery } from "@tanstack/react-query";
import { Settings2 } from "lucide-react";
import { Empty } from "../../ui";
import { api } from "../api";
import { ProcessSection } from "./ProcessSection";
import { TRACKED } from "./ghgMatch";
import { TrackingBlock } from "./TrackingBlock";

/** How each electricity, fuel and heat input is tracked. No quantities here. */
export function ConfigureDataTab({ doc, upd }) {
  const ghg = useQuery({ queryKey: ["ghg-records", doc.facility_id], queryFn: () => api.get(`/platform/emission-records/${doc.facility_id}`), enabled: !!doc.facility_id });
  const setInput = (proc, id) => (patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, inputs: p.inputs.map((x) => (x.id === id ? { ...x, ...patch } : x)) })) });
  if (!doc.processes.length) return <Empty icon={<Settings2 size={22} />} title="No processes yet" body="Add processes and choose their inputs first." />;
  return doc.processes.map((p, i) => {
    const tracked = (p.inputs ?? []).filter((io) => TRACKED.includes(io.type));
    return (
      <ProcessSection key={p.id} title={p.name} tid={`configure-${i}`}>
        <h4 className="mb-2 text-sm font-semibold text-ink-soft">Inputs</h4>
        {tracked.map((io, j) => <TrackingBlock key={io.id} io={io} set={setInput(p, io.id)} records={ghg.data ?? []} year={doc.reporting_year} tid={`configure-${i}-${j}`} />)}
        {!tracked.length && <p className="text-xs text-ink-soft">This process has no electricity, fuel or heat inputs.</p>}
      </ProcessSection>
    );
  });
}
