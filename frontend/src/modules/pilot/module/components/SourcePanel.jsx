/** Proof for a group of citations: one page screenshot with every cited place highlighted, or the SustainRepo records. */
import { useState } from "react";
import { ChevronLeft, ChevronRight, Database, Download, FileText, Loader2, Maximize2, Minimize2, X } from "lucide-react";
import { useAuthedImage } from "../api";
import { groupSources } from "../lib/groups";
import { SOURCE_LABEL } from "./AnswerCard";
import { RecordsTable } from "./RecordsTable";
function Row({ n, s, active, onPick }) {
    const lab = SOURCE_LABEL[s.status];
    return (<button type="button" onClick={() => onPick(n)} className={`flex w-full items-start gap-2.5 rounded-lg border px-3 py-2 text-left text-[13px] transition hover:bg-gray-50 ${active ? "border-brand bg-brand-50" : "border-line"}`}>
      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded bg-gray-100 text-[11px] font-semibold text-ink">{n}</span>
      <span className="min-w-0 flex-1">
        {s.cell ? (<>
            <span className="block truncate text-ink-soft" title={`${s.cell.label} · ${s.cell.header}`}>{[s.cell.label, s.cell.header].filter(Boolean).join(" · ") || "Table cell"}</span>
            <span className="block font-semibold tabular-nums text-ink">{s.cell.value}</span>
          </>) : (<span className="line-clamp-3 text-ink">{s.kind === "record" ? s.evidence : s.quote || s.evidence}</span>)}
        {s.kind === "record" && s.filters && (<span className="mt-1 flex flex-wrap gap-1">
            {Object.entries(s.filters).filter(([, v]) => v).map(([k, v]) => <span key={k} className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-ink-soft">{k}: <b className="text-ink">{v}</b></span>)}
          </span>)}
        {s.kind === "record" && s.record_count > 0 && (<span className="mt-1 block text-[11.5px] text-ink-soft" data-testid="evidence-summary">
            {s.evidence_count > 0 ? `Evidence attached to ${s.evidence_count} of ${s.record_count} records.` : "No evidence file is attached to these records."}
            {s.evidence_files?.length > 0 && (<span className="mt-1 flex flex-col gap-0.5">
                {s.evidence_files.map((f) => <a key={f.record_id} href={f.url} target="_blank" rel="noreferrer" className="truncate text-brand-700 underline" onClick={(e) => e.stopPropagation()}>Evidence for record {f.record_id.slice(0, 8)}</a>)}
              </span>)}
            {s.evidence_count > 0 && !s.evidence_files?.length && " Ask for the evidence or proof to list the files."}
          </span>)}
        {s.status !== "verified" && <span className={`mt-1 block text-[12px] ${s.status === "unverified" ? "text-red-700" : "text-amber-700"}`}>{lab.label}: {s.reason}</span>}
      </span>
    </button>);
}
export function SourcePanel({ answer, n, onPick, onClose }) {
    const groups = groupSources(answer.sources);
    const gi = Math.max(0, groups.findIndex((g) => g.ns.includes(n)));
    const g = groups[gi];
    const [full, setFull] = useState(false);
    const isPage = !!g && g.kind === "page";
    const located = isPage && g.ns.some((i) => (answer.sources[i - 1].boxes?.length ?? 0) > 0);
    const hasSupport = isPage && g.ns.some((i) => (answer.sources[i - 1].support_boxes?.length ?? 0) > 0);
    const img = useAuthedImage(isPage ? `/answers/${answer.id}/sources/image?ns=${g.ns.join(",")}&crop=${located && !full}` : null);
    if (!g)
        return null;
    const goto = (k) => onPick(groups[k].ns[0]);
    return (<aside className="fixed inset-y-0 right-0 z-30 flex w-full max-w-[520px] flex-col border-l border-line bg-white shadow-2xl min-[1800px]:static min-[1800px]:z-auto min-[1800px]:h-full min-[1800px]:w-[520px] min-[1800px]:shrink-0 min-[1800px]:shadow-none">
      <div className="flex items-center gap-2 border-b border-line px-4 py-3">
        <span className="flex h-7 min-w-[28px] items-center justify-center rounded bg-gray-100 px-1.5 text-[12.5px] font-semibold">{g.ns.length === 1 ? g.ns[0] : `×${g.ns.length}`}</span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[14.5px] font-semibold text-ink" title={g.title}>{g.title}</div>
          <div className="text-[11.5px] text-ink-soft">{g.ns.length} citation{g.ns.length === 1 ? "" : "s"}{groups.length > 1 ? ` · ${gi + 1} of ${groups.length} ${groups.length === 1 ? "place" : "places"}` : ""}</div>
        </div>
        <button className="rounded p-1.5 text-ink-soft hover:bg-gray-100 disabled:opacity-30" disabled={gi <= 0} onClick={() => goto(gi - 1)} title="Previous page"><ChevronLeft size={17}/></button>
        <button className="rounded p-1.5 text-ink-soft hover:bg-gray-100 disabled:opacity-30" disabled={gi >= groups.length - 1} onClick={() => goto(gi + 1)} title="Next page"><ChevronRight size={17}/></button>
        <button className="rounded p-1.5 text-ink-soft hover:bg-gray-100" onClick={onClose} title="Close"><X size={17}/></button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        <div>
          <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-ink-soft">
            {isPage ? <FileText size={13}/> : <Database size={13}/>} Cited here
          </div>
          <div className="space-y-1.5">
            {g.ns.map((i) => <Row key={i} n={i} s={answer.sources[i - 1]} active={i === n} onPick={onPick}/>)}
          </div>
          {!isPage && <p className="mt-2 text-[12px] text-ink-soft">Added up by SustainRepo from its log records, not by the AI.</p>}
        </div>
        {!isPage && <RecordsTable sources={g.ns.map((i) => answer.sources[i - 1])}/>}

        {isPage && (<div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12.5px] font-medium text-ink">Page {g.page}{located && !full ? " (evidence area)" : ""}</span>
              <span className="flex items-center gap-1">
                {located && (<button className="btn-ghost px-2 py-1 text-[12px]" onClick={() => setFull(!full)}>
                    {full ? <><Minimize2 size={13}/> Evidence only</> : <><Maximize2 size={13}/> Whole page</>}
                  </button>)}
                {img.url && (<a className="btn-ghost px-2 py-1 text-[12px]" href={img.url} download={`page-${g.page}-sources-${g.ns.join("-")}.png`}><Download size={13}/> Save</a>)}
              </span>
            </div>
            {img.loading && <div className="flex h-40 items-center justify-center rounded-lg border border-line text-sm text-ink-soft"><Loader2 size={16} className="mr-2 animate-spin"/> Loading page</div>}
            {img.error && <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[13px] text-red-700">{img.error}</div>}
            {img.url && <img src={img.url} alt={`Page ${g.page} with the cited places highlighted`} className="w-full rounded-lg border border-line"/>}
            {located && (<div className="mt-2 flex items-center gap-4 text-[11.5px] text-ink-soft">
                <span className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-sm border border-yellow-600 bg-yellow-300/60"/> Cited value or sentence</span>
                {hasSupport && <span className="flex items-center gap-1.5"><span className="h-3 w-4 rounded-sm border border-green-700 bg-emerald-400/30"/> Row label and column header</span>}
              </div>)}
            {!located && !img.loading && !img.error && <p className="mt-2 text-[12px] text-ink-soft">The cited places could not be located on the page, so the whole page is shown without a highlight.</p>}
          </div>)}
      </div>
    </aside>);
}
