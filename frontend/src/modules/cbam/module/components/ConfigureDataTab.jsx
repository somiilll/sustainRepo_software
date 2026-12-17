import { useQuery } from "@tanstack/react-query";
import { Settings2 } from "lucide-react";
import { Empty } from "../../ui";
import { api } from "../api";
import { ProcessSection } from "./ProcessSection";
import { InputConfig, needsConfig } from "./InputConfig";

/** How each electricity, fuel and heat input is tracked. No quantities here. */
export function ConfigureDataTab({ doc, upd }) {
  const ghg = useQuery({ queryKey: ["ghg-records", doc.facility_id], queryFn: () => api.get(`/platform/emission-records/${doc.facility_id}`), enabled: !!doc.facility_id });
  const setInput = (proc, id) => (patch) => upd({ processes: doc.processes.map((p) => (p.id !== proc.id ? p : { ...p, inputs: p.inputs.map((x) => (x.id === id ? { ...x, ...patch } : x)) })) });
  if (!doc.processes.length) return <Empty icon={<Settings2 size={22} />} title="No processes yet" body="Add processes and choose their inputs first." />;
  return doc.processes.map((p, i) => {
    const tracked = (p.inputs ?? []).filter(needsConfig);
    return (
      <ProcessSection key={p.id} title={p.name} tid={`configure-${i}`}>
        <h4 className="mb-2 text-sm font-semibold text-ink-soft">Inputs</h4>
        {tracked.map((io, j) => <InputConfig key={io.id} io={io} set={setInput(p, io.id)} records={ghg.data ?? []} year={doc.reporting_year} products={doc.products} tid={`configure-${i}-${j}`} />)}
        {!tracked.length && <p className="text-xs text-ink-soft">This process has nothing to configure: no electricity, fuel, heat or purchased precursor inputs.</p>}
      </ProcessSection>
    );
  });
}
