/** One answered question: the summary, blocks, source tags, and a note at the foot only when one is needed. */
import { useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, ChevronDown, Coins, Database, FileDown, FileText, Info, Loader2, Lock } from "lucide-react";
import { downloadFile } from "../api";
import { groupSources, shortDoc } from "../lib/groups";
import { BlockView, Cited } from "./Blocks";
/** Status is shown only when a source is NOT confirmed; a confirmed source needs no label. */
export const SOURCE_LABEL = {
    verified: { label: "Verified", cls: "bg-mint text-green-800", dot: null },
    not_checked: { label: "Not checked", cls: "bg-amber-50 text-amber-800", dot: "bg-amber-500" },
    unverified: { label: "Not confirmed", cls: "bg-red-50 text-red-700", dot: "bg-red-500" },
};
export function sourceWhere(s) {
    return s.kind === "record" ? (s.title ?? "SustainRepo data") : `${s.doc_title ?? "Document"} · page ${s.page}`;
}
/** The note at the foot of an answer: the AI's own one-line note (if any) plus what the checks could not match. */
export function answerNotes(a) {
    const own = (a.note ?? "").trim();
    return [...(own ? [own] : []), ...(a.notes ?? [])];
}
const KEEP = "__keep__";
/** A question the system could not plan: a few questions with defaults, answered once, then joined to the original question. Drawn on the page itself so no card can clip it. */
function DetailsForm({ answer, onSubmit, onClose }) {
    const [vals, setVals] = useState(() => Object.fromEntries((answer.form ?? []).map((f) => [f.key, f.default ?? ""])));
    const ready = answer.form.every((f) => vals[f.key]);
    return createPortal(<div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 p-4" data-testid="details-form" role="dialog" aria-modal="true">
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <h3 className="text-[15px] font-semibold text-ink">A few details to answer this</h3>
        <p className="mt-1 text-[12.5px] text-ink-soft">{answer.summary}</p>
        <div className="mt-4 space-y-3">
          {answer.form.map((f) => (<label key={f.key} className="block text-[13px] text-ink">{f.label}
            <select value={vals[f.key]} onChange={(e) => setVals({ ...vals, [f.key]: e.target.value })} data-testid={`details-${f.key}`} className="mt-1 block w-full rounded-lg border border-line bg-white px-2.5 py-2 text-[13px]">
              {!vals[f.key] && <option value="">Choose one…</option>}
              {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select></label>))}
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} data-testid="details-cancel" className="rounded-lg px-3 py-1.5 text-[13px] text-ink-soft hover:bg-gray-100">Cancel</button>
          <button type="button" disabled={!ready} onClick={() => onSubmit(answer.form.map((f) => ({ key: f.key, value: vals[f.key] })))} data-testid="details-submit" className="btn-primary disabled:opacity-40">Answer</button>
        </div>
      </div>
    </div>, document.body);
}
function RecordsButton({ sources, onPick }) {
    const first = sources.findIndex((s) => s.records?.length) + 1;
    const count = new Set(sources.flatMap((s) => (s.records ?? []).map((r) => r.id))).size;
    if (!first)
        return null;
    return (<button type="button" onClick={() => onPick(first)} data-testid="answer-records" className="mt-3 text-[12.5px] text-ink-soft underline decoration-dotted hover:text-brand-700">Records behind these figures ({count})</button>);
}
export function AnswerCard({ answer, active, onPick, onChoose, onChip, onForm, autoOpen }) {
    const notes = answerNotes(answer);
    const groups = groupSources(answer.sources);
    const manyDocs = new Set(groups.filter((g) => g.kind === "page").map((g) => g.doc_id)).size > 1;
    const [busy, setBusy] = useState(false);
    const [openChip, setOpenChip] = useState(null);
    const [pending, setPending] = useState({});
    const [editing, setEditing] = useState([]);
    const [showNotes, setShowNotes] = useState(false);
    const [formClosed, setFormClosed] = useState(!autoOpen);
    const [err, setErr] = useState(null);
    const stale = Object.keys(pending).length > 0;
    const many = (answer.chips?.length ?? 0) > 1;
    const pack = async () => {
        setBusy(true);
        setErr(null);
        try {
            await downloadFile(`/answers/${answer.id}/evidence.pdf`, `evidence-pack-${answer.id}.pdf`);
        }
        catch (e) {
            setErr(e.message);
        }
        finally {
            setBusy(false);
        }
    };
    const chipRow = (chips, qi) => (<div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid={`answer-chips-${qi}`}>{chips.map((c) => {
        const id = `${qi}:${c.key}`;
        const sel = pending[id];
        return (<div key={id} className="relative">
          {c.options ? (<button type="button" onClick={() => setOpenChip(openChip === id ? null : id)} title={c.hint || "Change this"} data-testid={`chip-${c.key}`} className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-medium text-ink-soft transition hover:bg-mint ${sel ? "bg-white ring-2 ring-brand" : "bg-mint/70"}`}>{sel ? sel.label : c.label}<ChevronDown size={11}/></button>)
            : (<span title="Fixed for this question" data-testid={`chip-fixed-${c.key}`} className="inline-flex items-center gap-1 rounded-full border border-dashed border-line px-2.5 py-1 text-[12px] text-ink-soft/80"><Lock size={10}/>{c.label}</span>)}
          {openChip === id && (<><button type="button" aria-label="Close" className="fixed inset-0 z-10 cursor-default" onClick={() => setOpenChip(null)}/>
            <div className="absolute left-0 top-full z-20 mt-1 max-h-64 min-w-[11rem] overflow-auto rounded-lg border border-line bg-white py-1 shadow-lg">
              {c.options.map((o) => (<button key={o.value || "all"} type="button" data-testid={`chip-option-${c.key}`} onClick={() => { setOpenChip(null); setPending((p) => { const n = { ...p }; if (o.value === KEEP || o.label === c.label)
                  delete n[id];
              else
                  n[id] = { qi, key: c.key, value: o.value, label: o.label }; return n; }); }} className="block w-full px-3 py-1.5 text-left text-[12.5px] text-ink hover:bg-mint">{o.label}</button>))}
            </div></>)}
        </div>);
    })}</div>);
    /** One short line with only what differs from the defaults; "Edit filters" opens every chip. */
    const filters = (qi) => {
        const chips = answer.chips?.[qi];
        if (!chips)
            return null;
        const open = editing.includes(qi);
        const line = chips.filter((c) => !c.default || pending[`${qi}:${c.key}`]).map((c) => pending[`${qi}:${c.key}`]?.label ?? c.label);
        return (<div className="mb-3" data-testid={`answer-filters-${qi}`}>
          {many && <div className="mb-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink-soft">Result {qi + 1}</div>}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="text-[12.5px] font-medium text-ink-soft" data-testid={`answer-filter-line-${qi}`}>{line.join(" · ")}</span>
            <button type="button" data-testid={`answer-edit-filters-${qi}`} aria-expanded={open} onClick={() => setEditing((e) => (open ? e.filter((x) => x !== qi) : [...e, qi]))} className="text-[12px] text-brand-700 underline decoration-dotted hover:text-brand">{open ? "Hide filters" : "Edit filters"}</button>
          </div>
          {open && chipRow(chips, qi)}
        </div>);
    };
    const firstBlock = (b, i) => (answer.blocks.findIndex((x) => x.sources?.[0] === b.sources?.[0]) === i ? (b.sources?.[0] ?? 1) - 1 : null);
    return (<div className="space-y-3">
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-[14.5px] text-white">{answer.question}</div>
      </div>
      <div className="card p-5">
        {!many && answer.chips?.length > 0 && filters(0)}
        {!answer.chips?.length && answer.interpretation?.length > 0 && (<div className="mb-3 space-y-1" data-testid="answer-interpretation">
          {answer.interpretation.map((line) => (<div key={line} className="flex flex-wrap gap-1.5">{line.split(" · ").map((part, i) => (<span key={i} className="rounded-full bg-mint/70 px-2.5 py-1 text-[12px] font-medium text-ink-soft">{part}</span>))}</div>))}
        </div>)}
        {stale && (<div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800" data-testid="answer-stale">
          <AlertTriangle size={13}/> You changed a filter. The figures below are from the earlier search and are out of date.
          <button type="button" data-testid="chips-run" onClick={() => { onChip?.(Object.values(pending).map((p) => ({ query_index: p.qi, key: p.key, value: p.value }))); setPending({}); }} className="btn-primary !py-1 !text-[12px]">Run search</button>
          <button type="button" data-testid="chips-reset" onClick={() => setPending({})} className="text-[12px] text-ink-soft hover:underline">Reset</button>
        </div>)}
        <div className={stale ? "opacity-50 transition-opacity" : "transition-opacity"} data-testid="answer-body">
          <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">
            <Cited text={answer.summary} sources={answer.sources} onPick={onPick} active={active}/>
          </p>
          {answer.choices?.length > 0 && (<div className="mt-3 flex flex-wrap gap-2" data-testid="answer-choices">
              {answer.choices.map((c) => (<button type="button" key={c.period} onClick={() => onChoose?.(c.period)} data-testid={`answer-choice-${c.period.replace(/\s+/g, "-")}`} className="rounded-full border border-line bg-white px-3.5 py-1.5 text-[13px] font-medium text-ink transition hover:border-brand hover:bg-mint">{c.label}</button>))}
            </div>)}
          {onForm && answer.form?.length > 0 && formClosed && <button type="button" onClick={() => setFormClosed(false)} data-testid="details-reopen" className="mt-3 rounded-full border border-line px-3.5 py-1.5 text-[13px] font-medium text-ink hover:border-brand hover:bg-mint">Answer the questions</button>}
          {onForm && answer.form?.length > 0 && !formClosed && <DetailsForm answer={answer} onSubmit={(d) => { setFormClosed(true); onForm(d); }} onClose={() => setFormClosed(true)}/>}
          {answer.blocks.length > 0 && (<div className="mt-4 space-y-4">
              {answer.blocks.map((b, i) => (<div key={i}>
                {many && firstBlock(b, i) !== null && <div className="pt-1">{filters(firstBlock(b, i))}</div>}
                <BlockView block={b} sources={answer.sources} onPick={onPick} active={active}/>
              </div>))}
            </div>)}
        </div>
        {(answer.sources.length > 0 || (answer.credits ?? 0) > 0) && (<div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
            {answer.sources.length > 0 && <span className="mr-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-soft">Sources</span>}
            {groups.map((g) => {
                const lab = SOURCE_LABEL[g.status];
                const on = active !== null && g.ns.includes(active);
                const list = g.ns.map((i) => answer.sources[i - 1]);
                return (<button key={g.key} onClick={() => onPick(on ? active : g.ns[0])} data-testid="answer-source-tag" title={`${g.title}\n${g.ns.length} citation${g.ns.length === 1 ? "" : "s"}: ${list.map((s) => (s.cell ? `${s.cell.label}: ${s.cell.value}` : (s.evidence ?? "").slice(0, 60))).join("; ")}${lab.dot ? `\n${lab.label}` : ""}`} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] transition hover:bg-gray-50 ${on ? "border-brand bg-brand-50 text-brand" : "border-line text-ink"}`}>
                  {g.kind === "records" ? <Database size={11} className="text-ink-soft"/> : <FileText size={11} className="text-ink-soft"/>}
                  <span className="font-semibold">{g.kind === "records" ? g.label : `${manyDocs ? `${shortDoc(list[0].doc_title)} ` : ""}p${g.page}`}</span>
                  {g.ns.length > 1 && <span className="text-ink-soft">×{g.ns.length}</span>}
                  {lab.dot && <span className={`h-1.5 w-1.5 rounded-full ${lab.dot}`}/>}
                </button>);
            })}
            <span className="ml-auto flex items-center gap-3">
              {(answer.credits ?? 0) > 0 && (<span className="inline-flex items-center gap-1 text-[11px] text-ink-soft" title="Credits used by this answer"><Coins size={11}/>{answer.credits.toLocaleString("en-IN")} credits</span>)}
              {answer.sources.length > 0 && (<button type="button" onClick={pack} disabled={busy} title="Download this answer with its sources and proof as a PDF" className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[11.5px] font-medium text-ink-soft transition hover:bg-gray-100 hover:text-ink disabled:opacity-60">
                  {busy ? <Loader2 size={12} className="animate-spin"/> : <FileDown size={12}/>} Evidence pack
                </button>)}
            </span>
          </div>)}
        <RecordsButton sources={answer.sources} onPick={onPick}/>
        {err && <div className="mt-2 text-[12px] text-red-600">Could not create the evidence pack: {err}</div>}
        {notes.length > 0 && (<div className="mt-3 text-[12.5px] leading-snug text-ink-soft">
            <button type="button" data-testid="answer-notes-toggle" aria-expanded={showNotes} onClick={() => setShowNotes(!showNotes)} className="inline-flex items-center gap-1.5 hover:text-ink">
              <Info size={13}/> How this was worked out <ChevronDown size={12} className={`transition-transform ${showNotes ? "rotate-180" : ""}`}/>
            </button>
            {showNotes && <ul className="mt-1.5 list-disc space-y-0.5 pl-5" data-testid="answer-notes">{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>}
          </div>)}
      </div>
    </div>);
}
