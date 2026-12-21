/** The records behind a figure. A click on a row shows all stored fields of that record, with a link to the page where it is kept. */
import { Fragment, useState } from "react";
import { ChevronRight, Loader2 } from "lucide-react";
import { api } from "../api";
const fmtMonth = (m) => /^\d{4}-\d{2}$/.test(m) ? new Date(`${m}-01T00:00:00`).toLocaleString("en-GB", { month: "short", year: "numeric" }) : m;
export function RecordsTable({ sources }) {
    const rows = [...new Map(sources.flatMap((s) => s.records ?? []).map((r) => [r.id, r])).values()];
    const [open, setOpen] = useState(null);
    const [detail, setDetail] = useState({});
    if (!rows.length)
        return null;
    const toggle = (r) => {
        setOpen(open === r.id ? null : r.id);
        if (!detail[r.id])
            api.get("/record", { params: { col: r.col, id: r.id } }).then((res) => setDetail((d) => ({ ...d, [r.id]: res.data.fields }))).catch(() => setDetail((d) => ({ ...d, [r.id]: [] })));
    };
    return (<div data-testid="records-table">
      <div className="mb-2 text-[12px] font-semibold uppercase tracking-wide text-ink-soft">Records behind these figures ({rows.length})</div>
      <div className="overflow-hidden rounded-lg border border-line">
        <table className="w-full text-left text-[12.5px]"><thead className="bg-mint/40 text-[11px] uppercase text-ink-soft"><tr><th className="w-6"/><th className="px-2 py-1">Month</th><th className="px-2 py-1">Facility</th><th className="px-2 py-1">Source</th><th className="px-2 py-1 text-right">Value</th><th className="w-20"/></tr></thead>
          <tbody>{rows.map((r) => (<Fragment key={r.id}>
            <tr onClick={() => toggle(r)} data-testid={`record-row-${r.id}`} className="cursor-pointer border-t border-line hover:bg-gray-50">
              <td className="pl-2"><ChevronRight size={12} className={`transition-transform ${open === r.id ? "rotate-90" : ""}`}/></td>
              <td className="px-2 py-1">{fmtMonth(r.month)}</td><td className="px-2 py-1">{r.facility}</td><td className="px-2 py-1">{r.source}</td>
              <td className="px-2 py-1 text-right">{Number(r.value).toLocaleString("en-IN", { maximumFractionDigits: 3 })} {r.unit}</td>
              <td className="px-2 py-1 text-right"><a href={r.link} data-testid={`record-open-${r.id}`} onClick={(e) => e.stopPropagation()} className="whitespace-nowrap text-brand-700 underline">Open entry</a></td>
            </tr>
            {open === r.id && (<tr className="border-t border-line bg-gray-50/60" data-testid={`record-detail-${r.id}`}><td/><td colSpan={5} className="px-2 py-2">
              {!detail[r.id] ? <Loader2 size={14} className="animate-spin text-ink-soft"/> : (<dl className="grid grid-cols-[minmax(0,11rem)_1fr] gap-x-3 gap-y-1">
                {detail[r.id].map((f) => (<Fragment key={f.label}><dt className="text-ink-soft first-letter:uppercase">{f.label}</dt><dd className="break-words text-ink">{f.value}</dd></Fragment>))}
              </dl>)}
              <a href={r.link} className="mt-2 inline-block text-brand-700 underline">Open this entry in SustainRepo</a>
            </td></tr>)}
          </Fragment>))}</tbody></table>
      </div>
    </div>);
}
