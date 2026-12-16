import { useEffect, useState } from "react";
import { Search } from "lucide-react";
import { api } from "../api";
import { Badge, Field } from "../../ui";

const TONE = { custom: "purple", library: "blue", user: "gray", none: "amber" };
const LABEL = { custom: "Custom factor", library: "IPCC / DEFRA library", user: "Entered by user", none: "No factor found" };

export function FactorLookup({ s, country, onChange }) {
  const [opts, setOpts] = useState([]);
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => api.get(`/ef/fuels?q=${encodeURIComponent(s.fuel || "")}`).then(setOpts).catch(() => setOpts([])), 250);
    return () => clearTimeout(t);
  }, [s.fuel]);

  const look = async () => {
    setBusy(true);
    try {
      const r = await api.get(`/ef/resolve?fuel=${encodeURIComponent(s.fuel)}&unit=${encodeURIComponent(s.unit || "")}&country=${encodeURIComponent(country || "")}`);
      setMsg(r);
      if (r.found) onChange({ ...s, kind: r.kind, ncv: r.ncv, ef: r.ef, ef_source: r.source, ef_tier: r.tier });
    } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-wrap items-end gap-3 border-b border-line bg-gray-50/60 px-4 py-3" data-testid={`factor-lookup-${s.id}`}>
      <div className="w-64">
        <Field label="Fuel / material (for factor lookup)">
          <input className="input" list={`fuels-${s.id}`} placeholder="e.g. Natural Gas, Coking Coal" value={s.fuel ?? ""} onChange={(e) => onChange({ ...s, fuel: e.target.value })} data-testid={`factor-fuel-${s.id}`} />
          <datalist id={`fuels-${s.id}`}>{opts.map((o) => <option key={o} value={o} />)}</datalist>
        </Field>
      </div>
      <button className="btn-outline rounded-full" disabled={!s.fuel || busy} onClick={look} data-testid={`factor-lookup-btn-${s.id}`}><Search size={15} />Look up factor</button>
      <div className="flex min-w-[220px] flex-1 flex-col gap-1 text-xs text-ink-soft">
        <span>Order: your own value, then your custom factor, then IPCC / DEFRA library.</span>
        <span className="flex flex-wrap items-center gap-2" data-testid={`factor-source-${s.id}`}>
          <Badge tone={TONE[s.ef_tier || "user"]} tiny>{LABEL[s.ef_tier || "user"]}</Badge>{s.ef_source && <span>{s.ef_source}</span>}
        </span>
        {msg?.warnings?.map((w) => <span key={w} className="text-amber-700">{w}</span>)}
        {msg && !msg.found && (
          <span className="flex flex-wrap items-center gap-1">No exact match for "{msg.fuel}".
            {msg.suggestions?.map((n) => <button key={n} className="rounded border border-line px-1.5 py-0.5 hover:bg-white" onClick={() => onChange({ ...s, fuel: n })}>{n}</button>)}
          </span>
        )}
      </div>
    </div>
  );
}
