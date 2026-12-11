import { ModePicker } from "../components/ModePicker";
import { getMode } from "../lib/mode";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowUp, Bot, Check, ChevronDown, Coins, Database, Files, Loader2, Lock, Upload } from "lucide-react";
import { api } from "../api";
import { AnswerCard } from "../components/AnswerCard";
import { SourcePanel } from "../components/SourcePanel";
import { HistoryRail } from "../components/HistoryRail";
import { rememberQuestion, savedQuestion, useSessionState } from "../lib/session";
import { UploadModal, currentFy as getCurrentFy } from "../components/UploadModal";
import { ErrorNote, PageHeader } from "../../ui";
import { CreditsBadge } from "../components/CreditsBadge";
import { useModuleAccess } from "../../../../hooks/useModuleAccess";
const STARTERS = [
    "What were total Scope 1 and Scope 2 emissions in the latest year and the year before?",
    "Who carried out the independent assurance, and what did it cover?",
    "Show our GHG emissions by scope for FY 2025-2026 from SustainRepo data",
    "How did NOx, SOx and particulate matter emissions change between the two years?",
];
/** What to search: your documents, peer reports, everything, or specific documents ticked one by one. */
function DocPicker({ docs, scope, picked, onScope, onPicked }) {
    const [open, setOpen] = useState(false);
    const box = useRef(null);
    useEffect(() => {
        const close = (e) => { if (box.current && !box.current.contains(e.target))
            setOpen(false); };
        document.addEventListener("mousedown", close);
        return () => document.removeEventListener("mousedown", close);
    }, []);
    const own = docs.filter((d) => !d.peers?.length);
    const peers = docs.filter((d) => d.peers?.length);
    const label = scope === "own" ? `Your documents (${own.length})` : scope === "peers" ? `Peer reports (${peers.length})` : scope === "all" ? `Everything (${docs.length})`
        : picked.length === 1 ? (docs.find((d) => d.id === picked[0])?.title ?? "1 document") : `${picked.length} documents`;
    const toggle = (id) => onPicked(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id]);
    const groupOn = (list) => list.length > 0 && list.every((d) => picked.includes(d.id));
    const toggleGroup = (list) => onPicked(groupOn(list) ? picked.filter((id) => !list.some((d) => d.id === id)) : Array.from(new Set([...picked, ...list.map((d) => d.id)])));
    const SCOPES = [["own", "Your documents", own.length], ["peers", "Peer reports", peers.length], ["all", "Everything", docs.length]];
    return (<div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen(!open)} aria-haspopup="listbox" aria-expanded={open} className={`inline-flex max-w-[280px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] transition ${scope === "custom" ? "border-brand bg-brand-50 text-brand" : "border-line text-ink hover:bg-gray-50"}`}>
        <Files size={13} className="shrink-0"/><span className="truncate">{label}</span><ChevronDown size={13} className="shrink-0"/>
      </button>
      {open && (<div className="absolute bottom-full left-0 z-20 mb-2 w-[340px] overflow-hidden rounded-xl border border-line bg-white shadow-xl">
          <div className="border-b border-line p-1.5" role="radiogroup" aria-label="What to search">
            {SCOPES.map(([key, title, count]) => (<button type="button" key={key} role="radio" aria-checked={scope === key} disabled={count === 0} onClick={() => { onScope(key); setOpen(false); }} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-transparent">
                <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${scope === key ? "border-brand" : "border-gray-300"}`}>{scope === key && <span className="h-2 w-2 rounded-full bg-brand"/>}</span>
                <span className="flex-1">{title}</span>
                <span className="text-[11.5px] text-ink-soft">{count} {count === 1 ? "document" : "documents"}</span>
              </button>))}
          </div>
          <div className="flex items-center justify-between px-3 pb-1 pt-2 text-[11.5px] text-ink-soft">
            <span>{scope === "custom" ? `${picked.length} of ${docs.length} chosen` : "Or choose specific documents"}</span>
            {scope === "custom" && <button type="button" className="font-medium text-brand" onClick={() => onScope("own")}>Clear</button>}
          </div>
          <div role="listbox" aria-multiselectable className="max-h-[240px] overflow-y-auto pb-1">
            {docs.length === 0 && <div className="px-3 py-3 text-[12.5px] text-ink-soft">No documents are ready yet.</div>}
            {[["Your documents", own], ["Peer reports", peers]].map(([title, list]) => list.length > 0 && (<div key={title}>
                <div className="flex items-center justify-between px-3 pb-1 pt-2">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-ink-soft">{title}</span>
                  <button type="button" className="text-[11.5px] font-medium text-brand" onClick={() => toggleGroup(list)}>{scope === "custom" && groupOn(list) ? "Deselect" : "Select all"}</button>
                </div>
                {list.map((d) => {
                    const on = scope === "custom" && picked.includes(d.id);
                    return (<button type="button" key={d.id} role="option" aria-selected={on} onClick={() => toggle(d.id)} className="flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] hover:bg-gray-50">
                      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? "border-brand bg-brand text-white" : "border-gray-300"}`}>{on && <Check size={11}/>}</span>
                      <span className="min-w-0 flex-1 truncate" title={d.title}>{d.peers?.length ? `${d.peers[0].name} · ${d.peers[0].fy}` : d.title}</span>
                      <span className="shrink-0 text-[11px] text-ink-soft">{d.pages} p</span>
                    </button>);
                })}
              </div>))}
          </div>
        </div>)}
    </div>);
}
const Turn = memo(function Turn({ answer, active, h }) {
    return (<div className="border-t border-line pt-10 first:border-t-0 first:pt-0" data-testid="chat-turn">
      <AnswerCard answer={answer} active={active} onChoose={(period) => h.choose(answer, period)} onChip={(changes) => h.chip(answer, changes)} onForm={(details) => h.details(answer, details)} onPick={(n) => h.pick(answer.id, n)}/>
    </div>);
});
export default function Ask() {
    const { answerId } = useParams();
    const nav = useNavigate();
    const qc = useQueryClient();
    // These survive moving to another section and coming back (see lib/session.ts)
    const [thread, setThread] = useSessionState("thread");
    const [picked, setPicked] = useSessionState("picked");
    const [sessionId, setSessionId] = useSessionState("sessionId");
    const box = useRef(null);      // the text box is uncontrolled: typing never re-renders the page and its charts
    const [canSend, setCanSend] = useState(() => savedQuestion().trim().length >= 3);
    const [chosen, setChosen] = useSessionState("chosen"); // null until the person picks: then it follows what exists
    const [docIds, setDocIds] = useSessionState("docIds");
    const [appDataChoice, setAppDataChoice] = useSessionState("appData");
    const { hasAccess, loading: accessLoading } = useModuleAccess();
    const docsEnabled = accessLoading || hasAccess("repo_pilot.data_retrieval");
    const dataEnabled = accessLoading || hasAccess("repo_pilot.internal_data_ai");
    const appData = dataEnabled && (appDataChoice || !docsEnabled);
    const setAppData = setAppDataChoice;
    const end = useRef(null);
    const docs = useQuery({ queryKey: ["docs"], queryFn: () => api.get("/documents"), enabled: !accessLoading && docsEnabled });
    const usage = useQuery({ queryKey: ["usage"], queryFn: () => api.get("/usage") });
    const ready = (docs.data ?? []).filter((d) => d.status === "ready");
    const ownCount = ready.filter((d) => !d.peers?.length).length;
    const peerCount = ready.length - ownCount;
    const scope = chosen ?? "own"; // peer reports are searched only when the question asks for a comparison or the user picks them
    const peerIds = ready.filter((d) => d.peers?.length).map((d) => d.id);
    // Opening a past answer from History shows it as the thread.
    const past = useQuery({ queryKey: ["answer", answerId], queryFn: () => api.get(`/answers/${answerId}`), enabled: !!answerId });
    // The chat the opened answer belongs to: all its questions come back, and new ones join it.
    const chatId = past.data ? (past.data.session_id ?? past.data.id) : null;
    const chat = useQuery({ queryKey: ["session", chatId], queryFn: () => api.get(`/sessions/${chatId}`), enabled: !!chatId });
    useEffect(() => {
        if (chat.data) {
            setThread(chat.data.answers);
            setSessionId(chat.data.id);
            setPicked(null);
        }
    }, [chat.data]);
    const ask = useMutation({
        mutationFn: ({ q, period, chip, details }) => chip ? api.post("/ask/chip", chip) : api.post("/ask", {
            session_id: sessionId ?? setNewSession(), question: q, period: period ?? null, details: details ?? null, previous_id: thread.length ? thread[thread.length - 1].id : null, include_app_data: appData, mode: getMode(),
            doc_ids: scope === "custom" ? docIds : scope === "peers" ? peerIds : null, include_peers: scope === "all" || /\b(peers?|compar\w*|benchmark\w*|competitors?)\b/i.test(q ?? ""),
        }),
        onSuccess: (a) => {
            setThread((t) => [...t, a]);
            setPicked(null);
            qc.invalidateQueries({ queryKey: ["usage"] });
            qc.invalidateQueries({ queryKey: ["sessions"] });
        },
    });
    useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [thread.length, ask.isPending]);
    const balance = usage.data?.balance;
    const noCredits = balance !== undefined && balance <= 0;
    const searchable = scope === "custom" ? docIds.length : scope === "peers" ? peerCount : scope === "all" ? ready.length : ownCount;
    const nothingToSearch = !docs.isLoading && searchable === 0 && !appData;
    const send = (q) => {
        const text = q.trim();
        if (text.length < 3 || ask.isPending || noCredits || nothingToSearch)
            return;
        if (box.current)
            box.current.value = "";
        rememberQuestion("");
        setCanSend(false);
        ask.mutate({ q: text });
    };
    const chipEdit = (a, changes) => { if (!ask.isPending)
        ask.mutate({ chip: { answer_id: a.id, changes } }); };
    const sendDetails = (a, details) => { if (!ask.isPending)
        ask.mutate({ q: a.question, details }); };
    const choose = (a, period) => { if (!ask.isPending)
        ask.mutate({ q: a.question, period }); };
    const submit = (e) => { e.preventDefault(); send(box.current?.value ?? ""); };
    const latest = useRef({});
    latest.current = { choose, chipEdit, sendDetails };
    const handlers = useMemo(() => ({ choose: (a, p) => latest.current.choose(a, p), chip: (a, c) => latest.current.chipEdit(a, c), details: (a, d) => latest.current.sendDetails(a, d), pick: (id, n) => setPicked({ id, n }) }), []);
    const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    const setNewSession = () => { const id = newId(); setSessionId(id); return id; };
    const reset = () => { setSessionId(null); setThread([]); setPicked(null); if (box.current)
        box.current.value = ""; rememberQuestion(""); setCanSend(false); ask.reset(); setUploading(false); if (answerId)
        nav("/pilot"); };
    const [uploading, setUploading] = useState(false);
    const pickedAnswer = picked ? thread.find((a) => a.id === picked.id) : undefined;
    return (<div className="flex h-full min-h-0">
      <HistoryRail activeId={sessionId ?? (thread[0]?.session_id ?? thread[0]?.id)} onNew={reset} onDeleted={(sid) => { if (thread.some((a) => (a.session_id ?? a.id) === sid))
        reset(); }}/>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <PageHeader icon={<Bot size={22}/>} title="Repo-Pilot" subtitle="Answers from your documents and SustainRepo data, each with proof." actions={<>
            <CreditsBadge />
            {docsEnabled && <button className="btn-primary" onClick={() => setUploading(true)}><Upload size={15}/> Upload</button>}
          </>}/>

        <div className="min-h-0 flex-1 overflow-y-auto px-7 py-6">
          <div className="mx-auto flex min-h-full max-w-[880px] flex-col space-y-10 [&>*]:shrink-0">
            {thread.length === 0 && !ask.isPending && (<div className="card my-auto p-7">
                <h2 className="text-[17px] font-semibold text-ink">Ask about your reports and data</h2>
                <p className="mt-1 text-sm text-ink-soft">
                  {searchable > 0
                ? `${searchable} document${searchable === 1 ? "" : "s"} ready to search. Every answer links to the page it came from.`
                : "No documents are ready for this choice. Upload a report, or pick another set under the document button below. Questions about SustainRepo data work already."}
                  {peerCount > 0 && " Peer reports are searched only when your question asks for a comparison."}
                </p>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {STARTERS.map((s) => (<button key={s} onClick={() => send(s)} className="rounded-lg border border-line px-3.5 py-3 text-left text-[13.5px] text-ink transition hover:border-brand hover:bg-brand-50">{s}</button>))}
                </div>
                {docsEnabled && ownCount === 0 && <button type="button" onClick={() => setUploading(true)} className="btn-primary mt-5"><Files size={15}/> Upload a document</button>}
              </div>)}
            {thread.map((a) => <Turn key={a.id} answer={a} active={picked?.id === a.id ? picked.n : null} h={handlers}/>)}
            {ask.isPending && (<div className={`space-y-3 ${thread.length ? "border-t border-line pt-10" : ""}`} data-testid="pending-turn">
                <div className="flex justify-end"><div className="max-w-[80%] rounded-2xl rounded-br-md bg-brand px-4 py-2.5 text-[14.5px] text-white">{ask.variables?.q ?? "Running with your changes"}</div></div>
                <div className="card flex items-center gap-3 p-5 text-sm text-ink-soft"><Loader2 size={16} className="animate-spin text-brand"/> Searching, writing the answer and checking each source</div>
              </div>)}
            <ErrorNote error={ask.error ?? past.error}/>
            <div ref={end}/>
          </div>
        </div>

        <form onSubmit={submit} className="shrink-0 px-7 pb-5 pt-2">
          <div className="mx-auto max-w-[880px]">
            <div className="rounded-2xl border border-line bg-white shadow-card transition focus-within:border-brand focus-within:ring-2 focus-within:ring-mint">
              <textarea ref={box} defaultValue={savedQuestion()} onChange={(e) => { rememberQuestion(e.target.value); const ok = e.target.value.trim().length >= 3; if (ok !== canSend)
                setCanSend(ok); }} rows={2} maxLength={2000} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        send(e.currentTarget.value);
    } }} placeholder="Ask a question about your documents or data" aria-label="Question" className="block max-h-40 w-full resize-none rounded-t-2xl bg-transparent px-4 pb-1 pt-3.5 text-[14.5px] outline-none placeholder:text-ink-soft"/>
              <div className="flex items-center gap-2 px-3 pb-2.5 pt-1">
                <div className={appData || !docsEnabled ? "pointer-events-none opacity-45" : ""} aria-disabled={appData || !docsEnabled} title={!docsEnabled ? "Documents are not enabled for your organisation" : appData ? "SustainRepo data is on: documents are not searched" : undefined} data-testid="doc-picker-wrap"><DocPicker docs={ready} scope={scope} picked={docIds} onScope={(k) => { setChosen(k); setDocIds([]); }} onPicked={(ids) => { setChosen("custom"); setDocIds(ids); }}/></div>
                <button type="button" disabled={!dataEnabled || !docsEnabled} data-testid="sustainrepo-data-toggle" onClick={() => setAppData(!appData)} aria-pressed={appData} title={!dataEnabled ? "SustainRepo data is not enabled for your organisation" : !docsEnabled ? "Documents are not enabled, so answers come from SustainRepo data only" : "Answer only from the data entered in SustainRepo. Uploaded documents are not searched while this is on."} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12.5px] transition ${!dataEnabled ? "border-line text-ink-soft opacity-50" : appData ? "border-brand bg-brand-50 text-brand" : "border-line text-ink-soft hover:bg-gray-50"} disabled:cursor-not-allowed`}>
                  {dataEnabled ? <Database size={13}/> : <Lock size={13}/>} SustainRepo data {appData && <Check size={12}/>}
                </button>
                <span className="flex-1"/>
                <ModePicker />
                <button type="submit" disabled={!canSend || ask.isPending || nothingToSearch || noCredits} title="Ask" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand text-white transition hover:bg-brand-600 disabled:opacity-40">
                  <ArrowUp size={17}/>
                </button>
              </div>
            </div>
            {(nothingToSearch || noCredits) && (<p className="mt-2 text-center text-[12.5px] text-amber-700">
                {noCredits ? "No credits left. Ask an administrator to add credits." : "Nothing to search: pick documents, or turn on SustainRepo data."}
              </p>)}
          </div>
        </form>
      </div>
      {uploading && <UploadModal mode="documents" fy={getCurrentFy()} onClose={() => setUploading(false)} onDone={() => { setUploading(false); qc.invalidateQueries({ queryKey: ["docs"] }); qc.invalidateQueries({ queryKey: ["peer-companies"] }); qc.invalidateQueries({ queryKey: ["compare"] }); qc.invalidateQueries({ queryKey: ["usage"] }); }}/>}
      {picked && pickedAnswer && (<SourcePanel answer={pickedAnswer} n={picked.n} onPick={(n) => setPicked({ id: pickedAnswer.id, n })} onClose={() => setPicked(null)}/>)}
    </div>);
}
