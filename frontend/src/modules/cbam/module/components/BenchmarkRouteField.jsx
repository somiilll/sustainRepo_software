import { useQuery } from "@tanstack/react-query";
import { Info } from "lucide-react";
import { api } from "../api";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Field } from "../../ui";

/** CN codes of the goods made by the processes in this route. */
export function routeCnCodes(route, processes, products) {
  const inRoute = new Set(route.nodes.map((n) => n.process_id));
  const codes = processes.filter((p) => inRoute.has(p.id)).flatMap((p) => (p.outputs ?? []).map((o) => products.find((x) => x.id === o.product_id)?.cn_code));
  return [...new Set(codes.filter(Boolean).map((c) => c.replace(/\D/g, "")))];
}

function LabelWithInfo({ text, info }) {
  return (
    <span className="inline-flex items-center gap-1">{text}
      <TooltipProvider delayDuration={100}>
        <Tooltip>
          <TooltipTrigger asChild><span className="cursor-help text-slate-400" data-testid="route-benchmark-info"><Info size={13} /></span></TooltipTrigger>
          <TooltipContent>{info}</TooltipContent>
        </Tooltip>
      </TooltipProvider>
    </span>
  );
}

/** Asks for the production route a benchmark depends on, once for the whole production route. Shows nothing when no CN code needs it. */
export function BenchmarkRouteField({ route, processes, products, onChange }) {
  const codes = routeCnCodes(route, processes, products);
  const q = useQuery({ queryKey: ["benchmark-routes", codes.join(",")], queryFn: () => api.get(`/reference/benchmark-routes?cn=${codes.join(",")}`), enabled: codes.length > 0, staleTime: Infinity });
  const options = [...new Map(Object.values(q.data ?? {}).flat().map((o) => [o.value, o])).values()];
  if (!options.length) return null;
  return (
    <Field label={<LabelWithInfo text="Benchmark route" info="Used to pick the benchmark for your free allocation" />}>
      <select className="input w-72" value={route.benchmark_route ?? ""} onChange={(e) => onChange({ benchmark_route: e.target.value })} data-testid="route-benchmark-route">
        <option value="">Select how this route is made</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Field>
  );
}
