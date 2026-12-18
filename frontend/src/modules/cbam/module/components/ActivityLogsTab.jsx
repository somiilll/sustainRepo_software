import { useState } from "react";
import { CalendarRange, Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "../../../../contexts/AuthContext";
import { fmt } from "../api";
import { Empty, Modal, Segmented } from "../../ui";
import { Num } from "./QuantityFields";
import { FREQUENCIES, logItems, periodsOf, totalOf } from "./logItems";

const LABEL = "mb-1.5 block text-xs font-medium uppercase tracking-wide text-stone-500";
const GRID = { monthly: "grid-cols-3 sm:grid-cols-4", quarterly: "grid-cols-2 sm:grid-cols-4", annual: "grid-cols-1" };

function AddLogModal({ free, onClose, onAdd }) {
  const [frequency, setFrequency] = useState("monthly");
  const [pick, setPick] = useState("");
  const groups = [...new Set(free.map((i) => i.group))];
  return (
    <Modal title="Add data log" onClose={onClose} wide={false}>
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <span className={LABEL}>Reporting frequency</span>
          <Segmented pill value={frequency} onChange={setFrequency} options={Object.entries(FREQUENCIES).map(([value, label]) => ({ value, label }))} />
        </div>
        <label className="block">
          <span className={LABEL}>Item</span>
          <select className="input" value={pick} onChange={(e) => setPick(e.target.value)} data-testid="log-item-select">
            <option value="">Select electricity, fuel, raw material…</option>
            {groups.map((g) => <optgroup key={g} label={g}>{free.filter((i) => i.group === g).map((i) => <option key={i.key} value={i.key}>{i.label} ({i.unit})</option>)}</optgroup>)}
          </select>
        </label>
      </div>
      <div className="flex justify-end gap-3">
        <button className="btn-outline rounded-full" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={!pick} onClick={() => onAdd(pick, frequency)} data-testid="log-add-btn">Add log</button>
      </div>
    </Modal>
  );
}

function EntryModal({ log, item, year, onClose, onSave }) {
  const [values, setValues] = useState(log.values ?? {});
  const total = totalOf(values);
  return (
    <Modal title={`${item.label} · ${FREQUENCIES[log.frequency]}`} onClose={onClose} wide={false}>
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-baseline justify-between">
          <span className="text-sm text-stone-500">{item.group} · {year}</span>
          <span className="text-sm text-stone-500">Total <b className="text-lg text-emerald-950" data-testid="log-entry-total">{total == null ? "–" : total.toLocaleString("en-GB", { maximumFractionDigits: 4 })}</b> {item.unit}</span>
        </div>
        <div className={`grid gap-3 ${GRID[log.frequency]}`}>
          {periodsOf(log.frequency, year).map((pd) => (
            <label key={pd.key} className="block">
              <span className={LABEL}>{pd.label}</span>
              <Num w="w-full" value={values[pd.key]} onChange={(v) => setValues({ ...values, [pd.key]: v })} placeholder={item.unit} testid={`log-${pd.key}`} />
            </label>
          ))}
        </div>
      </div>
      <div className="flex justify-end gap-3">
        <button className="btn-outline rounded-full" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={() => onSave(values)} data-testid="log-entry-save">Save log</button>
      </div>
    </Modal>
  );
}

const IconBtn = ({ label, tone, onClick, tid, children }) => (
  <button className={`rounded-lg p-1.5 text-slate-400 transition-colors ${tone}`} aria-label={label} onClick={(e) => { e.stopPropagation(); onClick(); }} data-testid={tid}>{children}</button>
);

/** Period data (monthly, quarterly or annual) as a ledger. The total of each log fills that quantity in the Data tab. */
export function ActivityLogsTab({ doc, upd }) {
  const { user } = useAuth();
  const who = user?.name || user?.full_name || user?.email || "User";
  const [adding, setAdding] = useState(false);
  const [openKey, setOpenKey] = useState(null);
  const items = logItems(doc);
  const all = doc.activity_logs ?? [];
  const logs = all.filter((l) => items.some((i) => i.key === l.key));
  const free = items.filter((i) => !logs.some((l) => l.key === i.key));
  const open = logs.find((l) => l.key === openKey);
  const itemOf = (l) => items.find((i) => i.key === l.key);
  const add = (key, frequency) => {
    const stamp = new Date().toISOString();
    upd({ activity_logs: [...all, { key, frequency, values: {}, created_by: who, created_at: stamp, updated_by: who, updated_at: stamp }] });
    setAdding(false);
    setOpenKey(key);
  };
  const save = (values) => {
    const total = totalOf(values);
    upd({ activity_logs: all.map((l) => (l.key === openKey ? { ...l, values, updated_by: who, updated_at: new Date().toISOString() } : l)), ...(total == null ? {} : itemOf(open).apply(doc, total)) });
    setOpenKey(null);
  };
  return (
    <div className="space-y-4 pt-3" data-testid="activity-logs-tab">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h3 className="text-lg font-semibold text-emerald-950">Data logs</h3>
          <p className="text-sm text-stone-500">Record an item by month, quarter or year. The total fills its quantity in the Data tab.</p>
        </div>
        <button className="btn-primary" disabled={!free.length} onClick={() => setAdding(true)} data-testid="log-new-btn"><Plus size={16} /> Add log</button>
      </div>
      {!logs.length ? <Empty icon={<CalendarRange size={22} />} title="No data logs yet" body="Add a log to record electricity, fuel or raw material data period by period." /> : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full text-left" data-testid="logs-ledger">
            <thead className="bg-stone-50/80">
              <tr>{["Item", "Quantity", "Unit", "Created by", "Updated at", ""].map((h, i) => <th key={i} className={`px-5 py-3 text-xs font-semibold uppercase tracking-wide text-stone-500 ${h === "Quantity" ? "text-right" : ""}`}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => {
                const item = itemOf(l);
                const total = totalOf(l.values);
                return (
                  <tr key={l.key} className="cursor-pointer transition-colors hover:bg-emerald-50/40" onClick={() => setOpenKey(l.key)} data-testid={`log-row-${l.key}`}>
                    <td className="px-5 py-3.5">
                      <div className="text-sm font-semibold text-emerald-950">{item.label}</div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-stone-500">{item.group}<span className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700">{FREQUENCIES[l.frequency]}</span></div>
                    </td>
                    <td className="px-5 py-3.5 text-right text-sm font-semibold tabular-nums text-slate-800" data-testid={`log-total-${l.key}`}>{total == null ? "–" : total.toLocaleString("en-GB", { maximumFractionDigits: 4 })}</td>
                    <td className="px-5 py-3.5 text-sm text-stone-500">{item.unit}</td>
                    <td className="px-5 py-3.5 text-sm text-stone-600">{l.created_by || "–"}</td>
                    <td className="px-5 py-3.5 text-xs text-stone-500">{fmt.dateTime(l.updated_at)}</td>
                    <td className="px-5 py-3.5 text-right">
                      <IconBtn label="Edit log" tone="hover:bg-slate-100 hover:text-emerald-900" onClick={() => setOpenKey(l.key)} tid={`log-edit-${l.key}`}><Pencil size={15} /></IconBtn>
                      <IconBtn label="Remove log" tone="hover:bg-red-50 hover:text-red-600" onClick={() => upd({ activity_logs: all.filter((x) => x.key !== l.key) })} tid={`log-remove-${l.key}`}><Trash2 size={15} /></IconBtn>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {adding && <AddLogModal free={free} onClose={() => setAdding(false)} onAdd={add} />}
      {open && <EntryModal key={open.key} log={open} item={itemOf(open)} year={doc.reporting_year} onClose={() => setOpenKey(null)} onSave={save} />}
    </div>
  );
}
