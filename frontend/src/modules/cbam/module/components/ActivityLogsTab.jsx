import { useState } from "react";
import { CalendarRange, Plus, Trash2 } from "lucide-react";
import { Empty, Segmented } from "../../ui";
import { Num } from "./QuantityFields";
import { FREQUENCIES, logItems, periodsOf, totalOf } from "./logItems";

function LogCard({ log, item, year, onChange, onRemove }) {
  const periods = periodsOf(log.frequency, year);
  const total = totalOf(log.values);
  const cols = log.frequency === "monthly" ? "grid-cols-3 sm:grid-cols-6" : log.frequency === "quarterly" ? "grid-cols-4" : "grid-cols-1 max-w-xs";
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid={`log-${log.key}`}>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h3 className="text-base font-semibold text-emerald-950">{item.label}</h3>
          <p className="text-xs text-stone-500">{item.group} · {FREQUENCIES[log.frequency]} · {item.unit}</p>
        </div>
        <span className="ml-auto text-sm text-stone-500">Total <b className="text-emerald-950" data-testid={`log-total-${log.key}`}>{total == null ? "–" : total.toLocaleString("en-GB", { maximumFractionDigits: 4 })}</b> {item.unit}</span>
        <button className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove log" onClick={onRemove} data-testid={`log-remove-${log.key}`}><Trash2 size={15} /></button>
      </div>
      <div className={`grid gap-3 ${cols}`}>
        {periods.map((pd) => (
          <label key={pd.key} className="block">
            <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-stone-500">{pd.label}</span>
            <Num w="w-full" value={log.values?.[pd.key]} onChange={(v) => onChange({ ...log.values, [pd.key]: v })} placeholder={item.unit} testid={`log-${log.key}-${pd.key}`} />
          </label>
        ))}
      </div>
    </section>
  );
}

/** Period data (monthly, quarterly or annual) for the quantities of the Data tab. The total of each log fills that quantity. */
export function ActivityLogsTab({ doc, upd }) {
  const [frequency, setFrequency] = useState("monthly");
  const [pick, setPick] = useState("");
  const items = logItems(doc);
  const logs = (doc.activity_logs ?? []).filter((l) => items.some((i) => i.key === l.key));
  const free = items.filter((i) => !logs.some((l) => l.key === i.key));
  const groups = [...new Set(free.map((i) => i.group))];
  const add = () => { upd({ activity_logs: [...(doc.activity_logs ?? []), { key: pick, frequency, values: {} }] }); setPick(""); };
  const setValues = (log, item) => (values) => {
    const total = totalOf(values);
    upd({ activity_logs: doc.activity_logs.map((l) => (l.key === log.key ? { ...l, values } : l)), ...(total == null ? {} : item.apply(doc, total)) });
  };
  return (
    <div className="space-y-5" data-testid="activity-logs-tab">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h3 className="mb-1 text-base font-semibold text-emerald-950">Add a data log</h3>
        <p className="mb-4 text-sm text-stone-500">Choose how often you record an item. The total of the periods fills its quantity in the Data tab.</p>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-stone-500">Reporting frequency</span>
            <Segmented pill value={frequency} onChange={setFrequency} options={Object.entries(FREQUENCIES).map(([value, label]) => ({ value, label }))} />
          </div>
          <label className="block">
            <span className="mb-1.5 block text-xs font-medium uppercase tracking-wide text-stone-500">Item</span>
            <select className="input w-72" value={pick} onChange={(e) => setPick(e.target.value)} data-testid="log-item-select">
              <option value="">Select electricity, fuel, raw material…</option>
              {groups.map((g) => <optgroup key={g} label={g}>{free.filter((i) => i.group === g).map((i) => <option key={i.key} value={i.key}>{i.label} ({i.unit})</option>)}</optgroup>)}
            </select>
          </label>
          <button className="btn-primary" disabled={!pick} onClick={add} data-testid="log-add-btn"><Plus size={15} /> Add log</button>
        </div>
      </section>
      {!logs.length ? <Empty icon={<CalendarRange size={22} />} title="No data logs yet" body="Add an item above to record it by month, quarter or year." />
        : logs.map((l) => { const item = items.find((i) => i.key === l.key); return <LogCard key={l.key} log={l} item={item} year={doc.reporting_year} onChange={setValues(l, item)} onRemove={() => upd({ activity_logs: doc.activity_logs.filter((x) => x.key !== l.key) })} />; })}
    </div>
  );
}
