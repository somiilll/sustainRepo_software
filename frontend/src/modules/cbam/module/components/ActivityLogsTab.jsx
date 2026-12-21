import { useState } from "react";
import { CalendarRange, Pencil } from "lucide-react";
import { useAuth } from "../../../../contexts/AuthContext";
import { fmt } from "../api";
import { Empty, Modal, Segmented } from "../../ui";
import { Num, UnitSelect } from "./QuantityFields";
import { FREQUENCIES, logItems, periodsOf, totalOf } from "./logItems";

const LABEL = "mb-1.5 block text-xs font-medium uppercase tracking-wide text-stone-500";
const GRID = { monthly: "grid-cols-3 sm:grid-cols-4", quarterly: "grid-cols-2 sm:grid-cols-4", annual: "grid-cols-1" };

/** The unit, the period boxes and the total of one log. `period` limits it to a single period. */
function LogGrid({ frequency, year, item, values, setValues, unit, setUnit, period }) {
  const periods = periodsOf(frequency, year).filter((p) => !period || p.key === period);
  const total = totalOf(values);
  const single = periods.length === 1 && !!period;
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm" data-testid="log-grid">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-sm text-stone-500">{item.group} · {year}</span>
        <span className="flex items-center gap-3">
          {item.units && <UnitSelect value={unit} options={item.units} onChange={setUnit} tid="log-unit" />}
          {!single && <span className="text-sm text-stone-500">Total <b className="text-lg text-emerald-950" data-testid="log-entry-total">{total == null ? "–" : total.toLocaleString("en-GB", { maximumFractionDigits: 4 })}</b> {unit}</span>}
        </span>
      </div>
      <div className={`grid gap-3 ${single ? "grid-cols-1" : GRID[frequency]}`}>
        {periods.map((pd) => (
          <label key={pd.key} className="block">
            <span className={LABEL}>{single ? `Quantity (${unit})` : pd.label}</span>
            <Num w="w-full" value={values[pd.key]} onChange={(v) => setValues({ ...values, [pd.key]: v })} placeholder={unit} testid={`log-${pd.key}`} />
          </label>
        ))}
      </div>
    </div>
  );
}

/** One form to start a log: the frequency and item, then the period data. Nothing is created until Save. */
function NewLogModal({ free, year, onClose, onSave }) {
  const [frequency, setFrequency] = useState("monthly");
  const [pick, setPick] = useState("");
  const [values, setValues] = useState({});
  const item = free.find((i) => i.key === pick);
  const [unit, setUnit] = useState("");
  const groups = [...new Set(free.map((i) => i.group))];
  const choose = (key) => { setPick(key); setUnit(free.find((i) => i.key === key)?.unit ?? ""); setValues({}); };
  return (
    <Modal title="Add data log" onClose={onClose} wide={false}>
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <span className={LABEL}>Reporting frequency</span>
          <Segmented pill value={frequency} onChange={(f) => { setFrequency(f); setValues({}); }} options={Object.entries(FREQUENCIES).map(([value, label]) => ({ value, label }))} />
        </div>
        <label className="block">
          <span className={LABEL}>Item</span>
          <select className="input" value={pick} onChange={(e) => choose(e.target.value)} data-testid="log-item-select">
            <option value="">Select electricity, fuel, raw material…</option>
            {groups.map((g) => <optgroup key={g} label={g}>{free.filter((i) => i.group === g).map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}</optgroup>)}
          </select>
        </label>
      </div>
      {item && <LogGrid frequency={frequency} year={year} item={item} values={values} setValues={setValues} unit={unit} setUnit={setUnit} />}
      <div className="flex justify-end gap-3">
        <button className="btn-outline rounded-full" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={!item || totalOf(values) == null} onClick={() => onSave(pick, frequency, values, unit)} data-testid="log-add-btn">Save</button>
      </div>
    </Modal>
  );
}

function EntryModal({ log, item, year, period, onClose, onSave, onRemove }) {
  const [values, setValues] = useState(log.values ?? {});
  const [unit, setUnit] = useState(log.unit ?? item.unit);
  const periods = periodsOf(log.frequency, year).filter((p) => !period || p.key === period);
  const single = periods.length === 1 && !!period;
  const subtitle = single ? `${periods[0].label}${log.frequency === "annual" ? "" : ` ${year}`}` : FREQUENCIES[log.frequency];
  return (
    <Modal title={`${item.label} · ${subtitle}`} onClose={onClose} wide={false}>
      <LogGrid frequency={log.frequency} year={year} item={item} values={values} setValues={setValues} unit={unit} setUnit={setUnit} period={period} />
      <div className="flex items-center justify-end gap-3">
        {single
          ? <button className="mr-auto text-sm text-red-600 hover:underline" onClick={() => onSave({ ...values, [period]: "" }, unit)} data-testid="log-entry-clear">Clear entry</button>
          : <button className="mr-auto text-sm text-red-600 hover:underline" onClick={onRemove} data-testid="log-entry-remove">Remove log</button>}
        <button className="btn-outline rounded-full" onClick={onClose}>Cancel</button>
        <button className="btn-primary" onClick={() => onSave(values, unit)} data-testid="log-entry-save">Save</button>
      </div>
    </Modal>
  );
}

const HEADS = [["Reporting period", "w-56"], ["Item", "w-64"], ["Quantity", "w-32"], ["Unit", "w-24"], ["Created by", "w-40"], ["Updated at", "w-44"], ["", "w-16"]];

const HEAD_CELL = "px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500";

function Ledger({ frequency, rows, groups, filter, setFilter, onOpen }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid={`ledger-${frequency}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <div>
          <h4 className="text-base font-semibold text-slate-900">{FREQUENCIES[frequency]} ledger</h4>
          <p className="text-sm text-slate-500" data-testid={`ledger-${frequency}-count`}>{rows.length} {rows.length === 1 ? "entry" : "entries"}</p>
        </div>
        <div className="flex flex-wrap gap-2" data-testid={`ledger-${frequency}-filter`}>
          {["All", ...groups].map((g) => (
            <button key={g} type="button" onClick={() => setFilter(g)} data-testid={`ledger-filter-${g.toLowerCase().replace(/\s+/g, "-")}`}
              className={`rounded-full border px-3.5 py-1 text-sm transition-colors ${filter === g ? "border-emerald-700 bg-emerald-50 font-medium text-emerald-900" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>{g}</button>
          ))}
        </div>
      </div>
      <table className="w-full table-fixed text-left">
        <thead className="bg-emerald-50/50">
          <tr>{HEADS.map(([h, w]) => <th key={h || "actions"} className={`${w} ${HEAD_CELL} ${h === "Quantity" ? "text-right" : ""}`}>{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r) => (
            <tr key={r.id} className="cursor-pointer transition-colors hover:bg-emerald-50/40" onClick={() => onOpen(r.log.key, r.order === "~" ? null : r.order)} data-testid={`log-row-${r.id}`}>
              <td className="px-5 py-4 text-sm font-medium text-slate-700">{r.period}</td>
              <td className="px-5 py-4"><div className="text-sm font-semibold text-slate-900">{r.item.label}</div><div className="text-xs text-slate-500">{r.item.group}</div></td>
              <td className="px-5 py-4 text-right text-sm font-semibold tabular-nums text-slate-800" data-testid={`log-qty-${r.id}`}>{r.qty == null ? <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700">Not entered</span> : Number(r.qty).toLocaleString("en-GB", { maximumFractionDigits: 4 })}</td>
              <td className="px-5 py-4 text-sm text-slate-700">{r.log.unit ?? r.item.unit}</td>
              <td className="px-5 py-4 text-sm text-slate-600">{r.log.created_by || "–"}</td>
              <td className="px-5 py-4 text-sm text-slate-500">{fmt.dateTime(r.log.updated_at)}</td>
              <td className="px-5 py-4 text-right"><button className="rounded-[10px] p-1.5 text-slate-400 hover:bg-slate-100 hover:text-emerald-900" aria-label="Edit log" onClick={(e) => { e.stopPropagation(); onOpen(r.log.key, r.order === "~" ? null : r.order); }} data-testid={`log-edit-${r.id}`}><Pencil size={16} /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const Stat = ({ label, value, note, tid }) => (
  <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-[0_1px_3px_rgba(15,23,42,0.04)]" data-testid={tid}>
    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
    <p className="mt-2 text-2xl font-semibold text-slate-900">{value}</p>
    <p className="mt-1 truncate text-sm text-slate-500">{note}</p>
  </div>
);

/** Entries, last update, how much of the data is covered and what is still empty. */
function LedgerSummary({ logs, rows, itemCount }) {
  const latest = [...logs].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))[0];
  const empty = rows.filter((r) => r.qty == null).length;
  const people = new Set(logs.map((l) => l.created_by).filter(Boolean)).size;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="ledger-summary">
      <Stat tid="ledger-stat-entries" label="Entries" value={rows.length} note={`${logs.length} ${logs.length === 1 ? "log" : "logs"} across all frequencies`} />
      <Stat tid="ledger-stat-updated" label="Last update" value={latest ? fmt.dateTime(latest.updated_at).split(" ").slice(0, 3).join(" ") : "–"} note={latest ? `${latest.updated_by || latest.created_by || "–"} · ${latest.updated_at ? fmt.dateTime(latest.updated_at).split(" ").pop() : ""}` : "No entries yet"} />
      <Stat tid="ledger-stat-items" label="Items logged" value={`${logs.length} of ${itemCount}`} note="Items that can have period data" />
      <Stat tid="ledger-stat-empty" label="Not entered" value={empty} note={empty ? "Entries waiting for a quantity" : `${people} ${people === 1 ? "contributor" : "contributors"}`} />
    </div>
  );
}

/** One row for every period that has data, or one "Not entered" row for a log with no data yet. */
function ledgerRows(logs, frequency, items, year) {
  return logs.filter((l) => l.frequency === frequency).flatMap((l) => {
    const item = items.find((i) => i.key === l.key);
    const entered = periodsOf(frequency, year).filter((p) => l.values?.[p.key] !== "" && l.values?.[p.key] != null);
    const rows = entered.length ? entered.map((p) => ({ order: p.key, period: `${p.label}${frequency === "annual" ? "" : ` ${year}`}`, qty: l.values[p.key] })) : [{ order: "~", period: "–", qty: null }];
    return rows.map((r) => ({ ...r, id: `${l.key}|${r.order}`, log: l, item }));
  }).sort((a, b) => a.order.localeCompare(b.order) || a.item.label.localeCompare(b.item.label));
}

/** Period data (monthly, quarterly or annual) as a ledger. The total of each log fills that quantity in the Data tab. */
export function ActivityLogsTab({ doc, upd, adding, setAdding }) {
  const { user } = useAuth();
  const who = user?.name || user?.full_name || user?.email || "User";
  const [opened, setOpened] = useState(null);
  const [filter, setFilter] = useState("All");
  const openKey = opened?.key;
  const items = logItems(doc);
  const all = doc.activity_logs ?? [];
  const logs = all.filter((l) => items.some((i) => i.key === l.key));
  const free = items.filter((i) => !logs.some((l) => l.key === i.key));
  const open = logs.find((l) => l.key === openKey);
  const itemOf = (l) => items.find((i) => i.key === l.key);
  const create = (key, frequency, values, unit) => {
    const stamp = new Date().toISOString();
    const item = items.find((i) => i.key === key);
    upd({ activity_logs: [...all, { key, frequency, values, unit, created_by: who, created_at: stamp, updated_by: who, updated_at: stamp }], ...item.apply(doc, totalOf(values) ?? "", unit) });
    setAdding(false);
  };
  const save = (values, unit) => {
    const total = totalOf(values);
    upd({ activity_logs: all.map((l) => (l.key === openKey ? { ...l, values, unit, updated_by: who, updated_at: new Date().toISOString() } : l)), ...itemOf(open).apply(doc, total ?? "", unit) });
    setOpened(null);
  };
  return (
    <div className="flex flex-col gap-5" data-testid="activity-logs-tab">
      {!logs.length ? <Empty icon={<CalendarRange size={22} />} title="No data logs yet" body="Add a log to record electricity, fuel or raw material data period by period." />
        : (
          <>
            <LedgerSummary logs={logs} itemCount={items.length} rows={Object.keys(FREQUENCIES).flatMap((f) => ledgerRows(logs, f, items, doc.reporting_year))} />
            {Object.keys(FREQUENCIES).filter((f) => logs.some((l) => l.frequency === f)).map((f) => {
              const all = ledgerRows(logs, f, items, doc.reporting_year);
              const groups = [...new Set(all.map((r) => r.item.group))];
              const active = groups.includes(filter) ? filter : "All";
              return <Ledger key={f} frequency={f} groups={groups} filter={active} setFilter={setFilter} rows={all.filter((r) => active === "All" || r.item.group === active)} onOpen={(key, period) => setOpened({ key, period })} />;
            })}
          </>
        )}
      {adding && <NewLogModal free={free} year={doc.reporting_year} onClose={() => setAdding(false)} onSave={create} />}
      {open && <EntryModal key={`${open.key}|${opened.period}`} log={open} item={itemOf(open)} year={doc.reporting_year} period={opened.period} onClose={() => setOpened(null)} onSave={save} onRemove={() => { upd({ activity_logs: all.filter((x) => x.key !== openKey) }); setOpened(null); }} />}
    </div>
  );
}
