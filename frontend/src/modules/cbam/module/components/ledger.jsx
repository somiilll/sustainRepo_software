import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ChevronsUpDown, Search, X } from "lucide-react";

/** Search, one filter and column sorting for a table of rows. */
export function useLedger(rows, { search, sorts, filter }) {
  const [text, setText] = useState("");
  const [filterVal, setFilterVal] = useState("all");
  const [sort, setSort] = useState({ key: null, dir: 1 });
  const options = useMemo(() => (filter ? [...new Set(rows.map(filter))].filter(Boolean).sort() : []), [rows, filter]);
  const shown = useMemo(() => {
    const q = text.trim().toLowerCase();
    let out = rows.filter((r) => (!q || search(r).toLowerCase().includes(q)) && (filterVal === "all" || filter(r) === filterVal));
    if (sort.key) out = [...out].sort((a, b) => { const x = sorts[sort.key](a), y = sorts[sort.key](b); return (x > y ? 1 : x < y ? -1 : 0) * sort.dir; });
    return out;
  }, [rows, text, filterVal, sort, search, sorts, filter]);
  const toggle = (key) => setSort((s) => (s.key === key ? (s.dir === 1 ? { key, dir: -1 } : { key: null, dir: 1 }) : { key, dir: 1 }));
  return { rows: shown, total: rows.length, text, setText, filterVal, setFilterVal, options, sort, toggle };
}

export function SortTh({ k, L, children, className = "" }) {
  const on = L.sort.key === k, Icon = !on ? ChevronsUpDown : L.sort.dir === 1 ? ArrowUp : ArrowDown;
  return (
    <th className={`th ${className}`} aria-sort={on ? (L.sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button type="button" className={`inline-flex items-center gap-1.5 uppercase tracking-wider text-[11px] ${on ? "text-emerald-900" : "text-ink-soft hover:text-ink"}`} onClick={() => L.toggle(k)} data-testid={`sort-${k}`}>
        {children}<Icon size={12} className={on ? "" : "opacity-50"} /></button>
    </th>
  );
}

export function LedgerToolbar({ L, placeholder, filterLabel, tid, noSearch = false }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line/70 px-5 py-4" data-testid={`${tid}-toolbar`}>
      {!noSearch && <label className="flex w-72 items-center gap-2 rounded-xl border border-line bg-white px-3.5 py-2 text-sm">
        <Search size={15} className="text-ink-soft" />
        <input className="w-full bg-transparent outline-none placeholder:text-ink-soft" placeholder={placeholder} value={L.text} onChange={(e) => L.setText(e.target.value)} data-testid={`${tid}-search`} />
        {L.text && <button type="button" onClick={() => L.setText("")} aria-label="Clear search"><X size={14} className="text-ink-soft" /></button>}
      </label>}
      {L.options.length > 0 && (
        <select className="rounded-xl border border-line bg-white px-3.5 py-2 text-sm" value={L.filterVal} onChange={(e) => L.setFilterVal(e.target.value)} data-testid={`${tid}-filter`}>
          <option value="all">{filterLabel}: all</option>
          {L.options.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      )}
      <span className="ml-auto text-xs text-ink-soft" data-testid={`${tid}-count`}>{L.rows.length} of {L.total}</span>
    </div>
  );
}

export const LEDGER_HEAD = "bg-slate-50/80 [&_th]:py-3.5";
export const LEDGER_ROW = "cursor-pointer transition-colors hover:bg-emerald-50/40 [&_td]:align-middle";
