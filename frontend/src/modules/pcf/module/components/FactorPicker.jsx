import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Search } from "lucide-react";
import { api } from "../api";
import { QualityBadge } from "../shared";

/** Searchable factor list. `category` filters the library; `massOnly` keeps per-kg factors (materials). */
export function FactorPicker({
  value,
  onChange,
  category,
  massOnly = false
}) {
  const [q, setQ] = useState("");
  const all = useQuery({
    queryKey: ["factors"],
    queryFn: () => api.get("/factors")
  });
  const cats = Array.isArray(category) ? category : category ? [category] : null;
  const rows = useMemo(() => (all.data ?? []).filter(f => (!cats || cats.includes(f.category) || f.category === "custom" && !massOnly) && (!massOnly || ["kg", "g", "t"].includes(f.unit)) && (!q || `${f.name} ${f.region} ${f.source}`.toLowerCase().includes(q.toLowerCase()))), [all.data, q, cats?.join(), massOnly]);
  const sel = all.data?.find(f => f.id === value);
  return <div className="rounded-xl border border-line bg-white">
      <div className="relative border-b border-line">
        <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-soft" />
        <input className="w-full rounded-t-xl py-2.5 pl-9 pr-3 text-sm outline-none" placeholder={sel ? sel.name : "Search emission factors…"} value={q} onChange={e => setQ(e.target.value)} />
      </div>
      <div className="max-h-56 overflow-y-auto">
        {rows.slice(0, 80).map(f => <button type="button" key={f.id} onClick={() => onChange(f)} className={`flex w-full items-center gap-3 border-b border-line/60 px-3 py-2 text-left text-[13px] last:border-0 hover:bg-gray-50 ${f.id === value ? "bg-mint/50" : ""}`}>
            <span className="w-4 text-brand">{f.id === value && <Check size={14} />}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{f.name}</span>
              <span className="block truncate text-[11px] text-ink-soft">{f.region} · {f.year} · {f.source}</span>
            </span>
            <span className="shrink-0 text-right tabular-nums"><b>{f.co2e.toLocaleString("en-GB", {
              maximumFractionDigits: 4
            })}</b> <span className="text-ink-soft">/{f.unit}</span></span>
            <QualityBadge q={f.quality} />
          </button>)}
        {!rows.length && <div className="p-4 text-sm text-ink-soft">No factors match. Add a custom factor in Emission Factors.</div>}
      </div>
    </div>;
}