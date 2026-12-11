/** One answered question: the summary, blocks, source tags, and a note at the foot only when one is needed. */
import { useState } from "react";
import { Check, ChevronDown, Coins, Database, FileDown, FileText, Info, Loader2, X } from "lucide-react";
import { api, downloadFile } from "../api";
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
export function AnswerCard({ answer, active, onPick, onChoose, onChip }) {
    const notes = answerNotes(answer);
    const groups = groupSources(answer.sources);
    const manyDocs = new Set(groups.filter((g) => g.kind === "page").map((g) => g.doc_id)).size > 1;
    const [busy, setBusy] = useState(false);
    const [openChip, setOpenChip] = useState(null);
    const [verdict, setVerdict] = useState(answer.feedback?.verdict ?? null);
    const rate = (v) => { setVerdict(v); api.post(`/answers/${answer.id}/feedback`, { verdict: v }).catch(() => setVerdict(null)); };
    const [err, setErr] = useState(null);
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
    return (<div className="space-y-3">
      <div className="flex justify-end">
        <div className="max-w-[80%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-[14.5px] text-white">{answer.question}</div>
      </div>
      <div className="card p-5">
        {answer.chips?.length > 0 ? (<div className="mb-3 space-y-1.5" data-testid="answer-chips">
          {answer.chips.map((chips, qi) => (<div key={qi} className="flex flex-wrap gap-1.5">{chips.map((c) => {
              const id = `${qi}:${c.key}`;
              return (<div key={id} className="relative">
                {c.options ? (<button type="button" onClick={() => setOpenChip(openChip === id ? null : id)} data-testid={`chip-${c.key}`} className="inline-flex items-center gap-1 rounded-full bg-mint/70 px-2.5 py-1 text-[12px] font-medium text-ink-soft transition hover:bg-mint">{c.label}<ChevronDown size={11}/></button>)
                  : (<span className="inline-flex rounded-full bg-mint/40 px-2.5 py-1 text-[12px] font-medium text-ink-soft">{c.label}</span>)}
                {openChip === id && (<><button type="button" aria-label="Close" className="fixed inset-0 z-10 cursor-default" onClick={() => setOpenChip(null)}/>
                  <div className="absolute left-0 top-full z-20 mt-1 max-h-64 min-w-[11rem] overflow-auto rounded-lg border border-line bg-white py-1 shadow-lg">
                    {c.options.map((o) => (<button key={o.value || "all"} type="button" data-testid={`chip-option-${c.key}`} onClick={() => { setOpenChip(null); onChip?.(qi, c.key, o.value); }} className="block w-full px-3 py-1.5 text-left text-[12.5px] text-ink hover:bg-mint">{o.label}</button>))}
                  </div></>)}
              </div>);
          })}</div>))}
        </div>) : answer.interpretation?.length > 0 && (<div className="mb-3 space-y-1" data-testid="answer-interpretation">
          {answer.interpretation.map((line) => (<div key={line} className="flex flex-wrap gap-1.5">{line.split(" · ").map((part, i) => (<span key={i} className="rounded-full bg-mint/70 px-2.5 py-1 text-[12px] font-medium text-ink-soft">{part}</span>))}</div>))}
        </div>)}
        <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">
          <Cited text={answer.summary} sources={answer.sources} onPick={onPick} active={active}/>
        </p>
        {answer.choices?.length > 0 && (<div className="mt-3 flex flex-wrap gap-2" data-testid="answer-choices">
            {answer.choices.map((c) => (<button type="button" key={c.period} onClick={() => onChoose?.(c.period)} data-testid={`answer-choice-${c.period.replace(/\s+/g, "-")}`} className="rounded-full border border-line bg-white px-3.5 py-1.5 text-[13px] font-medium text-ink transition hover:border-brand hover:bg-mint">{c.label}</button>))}
          </div>)}
        {answer.blocks.length > 0 && (<div className="mt-4 space-y-4">
            {answer.blocks.map((b, i) => <BlockView key={i} block={b} sources={answer.sources} onPick={onPick} active={active}/>)}
          </div>)}
        {(answer.sources.length > 0 || (answer.credits ?? 0) > 0) && (<div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
            {answer.sources.length > 0 && <span className="mr-0.5 text-[11px] font-medium uppercase tracking-wide text-ink-soft">Sources</span>}
            {groups.map((g) => {
                const lab = SOURCE_LABEL[g.status];
                const on = active !== null && g.ns.includes(active);
                const list = g.ns.map((i) => answer.sources[i - 1]);
                return (<button key={g.key} onClick={() => onPick(on ? active : g.ns[0])} title={`${g.title}\n${g.ns.length} citation${g.ns.length === 1 ? "" : "s"}: ${list.map((s) => (s.cell ? `${s.cell.label}: ${s.cell.value}` : (s.evidence ?? "").slice(0, 60))).join("; ")}${lab.dot ? `\n${lab.label}` : ""}`} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11.5px] transition hover:bg-gray-50 ${on ? "border-brand bg-brand-50 text-brand" : "border-line text-ink"}`}>
                  {g.kind === "records" ? <Database size={11} className="text-ink-soft"/> : <FileText size={11} className="text-ink-soft"/>}
                  <span className="font-semibold">{g.kind === "records" ? "Data" : `${manyDocs ? `${shortDoc(list[0].doc_title)} ` : ""}p${g.page}`}</span>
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
        {answer.found && (<div className="mt-3 flex items-center gap-2 text-[12px] text-ink-soft" data-testid="answer-feedback">
            <span>Was this answer right?</span>
            <button type="button" onClick={() => rate("correct")} data-testid="answer-correct" className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 ${verdict === "correct" ? "border-green-600 bg-mint text-green-800" : "border-line hover:bg-mint"}`}><Check size={12}/> Correct</button>
            <button type="button" onClick={() => rate("wrong")} data-testid="answer-wrong" className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 ${verdict === "wrong" ? "border-red-600 bg-red-50 text-red-700" : "border-line hover:bg-red-50"}`}><X size={12}/> Wrong</button>
          </div>)}
        {err && <div className="mt-2 text-[12px] text-red-600">Could not create the evidence pack: {err}</div>}
        {notes.length > 0 && (<div className="mt-3 flex items-start gap-2 text-[12.5px] leading-snug text-ink-soft">
            <Info size={13} className="mt-0.5 shrink-0"/>
            <span>{notes.join(" ")}</span>
          </div>)}
      </div>
    </div>);
}
