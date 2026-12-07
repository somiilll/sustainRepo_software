import { useEffect, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, Lock, Mail, Pencil } from "lucide-react";
import { SUSTAINREPO_LOGO, survey } from "../api";
import { ErrorNote, Loading } from "../../ui";
const DEFAULT_LABELS = ["Not important", "Slightly important", "Moderately important", "Very important", "Critically important"];
export function Shell({ children, logo, org }) {
    return (<div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-white px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <div className="flex items-center gap-2.5"><img src={SUSTAINREPO_LOGO} alt="SustainRepo" className="h-9 w-9 object-contain"/><span className="text-[18px] font-semibold">SustainRepo</span></div>
          {logo && <img src={logo} alt={org ? `${org} logo` : "Organisation logo"} className="h-10 max-w-[160px] object-contain"/>}
        </div>
      </header>
      <main className="mx-auto max-w-3xl flex flex-col gap-5 p-4 sm:p-6">{children}</main>
    </div>);
}
/** Public entry points:
 *   /materiality/survey/:token          personal link from the invitation email
 *   /materiality/survey/a/:stoken       a shared link (stakeholders, or business reviewers) - the visitor types their invited email */
export function SharedSurveyPage() {
    const { stoken = "" } = useParams();
    const [sp] = useSearchParams();
    const [info, setInfo] = useState(null);
    const [email, setEmail] = useState(sp.get("e") ?? "");
    const [token, setToken] = useState(null);
    const [err, setErr] = useState(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => { survey.get(`a/${stoken}`).then(setInfo).catch(setErr); }, [stoken]);
    if (token)
        return <SurveyPage tokenProp={token}/>;
    const go = async () => {
        setBusy(true);
        setErr(null);
        try {
            setToken((await survey.post(`a/${stoken}/identify`, { email })).token);
        }
        catch (e) {
            setErr(e);
        }
        finally {
            setBusy(false);
        }
    };
    return (<Shell logo={info?.logo} org={info?.organisation}>
      {!info && !err && <Loading />}
      {err != null && !info && <div className="card p-6"><ErrorNote error={err}/></div>}
      {info && (<div className="card flex flex-col gap-4 p-6">
          <p className="kpi-label">{info.organisation} · {info.audience === "business" ? "business review" : "stakeholder survey"} · {info.fy}</p>
          <h1 className="text-[24px] font-semibold">{info.assessment}</h1>
          {info.closed ? <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><Lock size={15}/> This survey is closed - answers can no longer be added or changed.</p> : (<>
              <p className="text-sm text-ink">Enter the email address you were invited with to open your survey. You can return with the same address to change your answers until the survey closes.</p>
              <div className="flex gap-2">
                <div className="relative flex-1"><Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-brand"/>
                  <input type="email" className="input pl-9" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && email && go()}/></div>
                <button className="btn-primary" disabled={!email || busy} onClick={go}>Continue</button>
              </div>
              <ErrorNote error={err}/>
            </>)}
        </div>)}
    </Shell>);
}
/** Public survey: no login, the personal link (token) is the credential.
 *  Welcome page (about the organisation + instructions) -> one topic per screen -> review -> submit.
 *  Answers autosave as drafts; a person who already submitted can edit (until the survey closes) or view. */
export default function SurveyPage({ tokenProp }) {
    const params = useParams();
    const token = tokenProp ?? params.token ?? "";
    const [s, setS] = useState(null);
    const [err, setErr] = useState(null);
    const [vals, setVals] = useState({});
    const [notes, setNotes] = useState({});
    const [idx, setIdx] = useState(0);
    const [busy, setBusy] = useState(false);
    const [saved, setSaved] = useState("");
    const [done, setDone] = useState(false);
    const [mode, setMode] = useState("edit");
    const [ideas, setIdeas] = useState([""]);
    const [notesOpen, setNotesOpen] = useState({});
    const dirty = useRef(false);
    useEffect(() => {
        survey.get(token).then((d) => {
            setS(d);
            setMode(d.responded_at ? "landing" : "edit");
            setVals(Object.fromEntries(d.topics.map((t) => [t.id, t.values])));
            setNotes(Object.fromEntries(d.topics.map((t) => [t.id, t.comment])));
            setIdeas([...(d.suggestions ?? []), ""].slice(0, 5));
        }).catch(setErr);
    }, [token]);
    const payload = () => ({ suggestions: ideas.map((x) => x.trim()).filter(Boolean), responses: Object.entries(vals).filter(([, v]) => Object.values(v).some((x) => x != null)).map(([topic_id, values]) => ({ topic_id, values, comment: notes[topic_id] ?? "" })) });
    const anyAnswer = Object.values(vals).some((v) => Object.values(v).some((x) => x != null));
    const setIdea = (i, v) => { dirty.current = true; setSaved(""); setIdeas((cur) => { const n = cur.map((x, k) => (k === i ? v : x)); return n.filter(Boolean).length < 5 && n[n.length - 1] !== "" ? [...n, ""] : n; }); };
    const readOnly = !!s?.closed || mode === "view";
    // autosave: a short pause after the last change stores a draft (does not count as submitted)
    useEffect(() => {
        if (!s || readOnly || mode !== "edit" || !dirty.current || !anyAnswer)
            return;
        const t = setTimeout(async () => {
            setSaved("saving");
            try {
                await survey.post(token, { ...payload(), draft: true });
                dirty.current = false;
                setSaved("saved");
            }
            catch (e) {
                setErr(e);
                setSaved("");
            }
        }, 800);
        return () => clearTimeout(t);
    }, [vals, notes, ideas]); // eslint-disable-line react-hooks/exhaustive-deps
    const change = (v, n) => { dirty.current = true; setSaved(""); setVals(v); if (n)
        setNotes(n); };
    const submit = async () => {
        setBusy(true);
        setErr(null);
        try {
            await survey.post(token, payload());
            dirty.current = false;
            setDone(true);
            setS((x) => (x ? { ...x, responded_at: new Date().toISOString() } : x));
        }
        catch (e) {
            setErr(e);
        }
        finally {
            setBusy(false);
        }
    };
    const parts = s?.parts ?? [];
    const topics = s?.topics ?? [];
    const steps = [{ kind: "welcome" }, ...parts.map((p) => ({ kind: "page", part: p.key })), { kind: "review" }];
    const first = readOnly || s?.responded_at ? 1 : 0; // people who already answered skip the welcome page
    const step = steps[Math.max(idx, first)] ?? steps[0];
    const stepNo = Math.max(idx, first);
    const pageSteps = steps.length - 1; // pages the respondent moves through after the welcome page (answer pages + review)
    const doneTopics = Math.max(0, stepNo - 1);
    const submittedOn = s?.responded_at ? new Date(s.responded_at).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
    const go = (n) => { setIdx(Math.min(steps.length - 1, Math.max(0, n))); window.scrollTo({ top: 0 }); };
    const kindLabel = s?.audience === "business" ? "business review" : "stakeholder survey";
    const LABELS = s?.scale_labels ?? DEFAULT_LABELS;
    const Dots = ({ topicId, q }) => {
        const cur = vals[topicId]?.[q.key] ?? null;
        return (<div className="flex shrink-0 gap-1.5" role="radiogroup" aria-label={`${topics.find((t) => t.id === topicId)?.name}: ${q.text}`}>
        {[1, 2, 3, 4, 5].map((n) => (<button key={n} disabled={readOnly} role="radio" aria-checked={cur === n} title={`${n} - ${LABELS[n - 1]}`} onClick={() => change({ ...vals, [topicId]: { ...vals[topicId], [q.key]: cur === n ? null : n } })} className={`flex h-9 w-9 items-center justify-center rounded-full border text-sm font-semibold transition ${cur === n ? "border-brand bg-brand text-white shadow-card" : "border-line bg-white text-ink hover:border-brand/60 hover:bg-brand-50 disabled:hover:bg-white"}`}>{n}</button>))}
      </div>);
    };
    return (<Shell logo={s?.logo} org={s?.organisation}>
      {!s && !err && <Loading />}
      {err != null && !s && <div className="card p-6"><ErrorNote error={err}/></div>}
      {s && (s.closed ? (<div className="card flex flex-col items-center gap-3 p-12 text-center" data-testid="survey-closed"><Lock size={40} className="text-amber-600"/><p className="kpi-label">{s.organisation} · {s.fy}</p><h1 className="text-[22px] font-semibold">{s.assessment}</h1><p className="text-sm text-amber-800">This survey is closed - answers can no longer be changed.</p></div>) : done ? (<div className="card flex flex-col items-center gap-3 p-12 text-center"><CheckCircle2 size={44} className="text-green-600"/><h1 className="text-2xl font-semibold">Thank you, {s.participant}</h1><p className="text-ink-soft">Your answers were submitted. Reopen your link to view or change them until the survey closes.</p></div>) : mode === "landing" ? (<div className="card flex flex-col gap-4 p-8 text-center">
          <CheckCircle2 size={44} className="mx-auto text-green-600"/>
          <p className="kpi-label">{s.organisation} · {kindLabel} · {s.fy}</p>
          <h1 className="text-[24px] font-semibold">Your answers are already filled in</h1>
          <p className="text-sm text-ink-soft">Hello {s.participant}, you submitted your answers to "{s.assessment}" on {submittedOn}.{s.closed ? " The survey is now closed, so they can no longer be changed." : " You can change them until the survey closes."}</p>
          <div className="flex flex-wrap justify-center gap-3">
            {!s.closed && <button className="btn-primary" onClick={() => { setMode("edit"); setIdx(1); }}>Edit my answers</button>}
            <button className={s.closed ? "btn-primary" : "btn-outline"} onClick={() => { setMode("view"); setIdx(1); }}>View my answers</button>
          </div>
        </div>) : (<>
          {s.closed && <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><Lock size={14}/> This survey is closed - answers can no longer be changed.</p>}
          {!s.closed && mode === "view" && <p className="flex flex-wrap items-center gap-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">You are viewing your submitted answers. <button className="font-medium underline" onClick={() => { setMode("edit"); setIdx(1); }}>Edit my answers</button></p>}

          {step.kind !== "welcome" && (<div>
              <div className="mb-1 flex items-center justify-between text-xs text-ink-soft">
                <span>{step.kind === "review" ? "Review" : `Page ${stepNo} of ${pageSteps}`}</span>
                <span>{!readOnly && (saved === "saving" ? "Saving…" : saved === "saved" ? "Saved ✓" : "")}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-gray-200"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${(Math.min(doneTopics, pageSteps) / Math.max(pageSteps, 1)) * 100}%` }}/></div>
            </div>)}

          {step.kind === "welcome" && (<div className="card flex flex-col gap-5 p-6 sm:p-8">
              <div>
                <p className="kpi-label">{s.organisation} · {kindLabel} · {s.fy}</p>
                <h1 className="mt-1 text-[26px] font-semibold leading-tight">{s.assessment}</h1>
                <p className="mt-2 text-sm text-ink-soft">Hello {s.participant}, thank you for taking part.</p>
              </div>
              <section><h2 className="text-[13px] font-semibold uppercase tracking-wider text-ink-soft">About {s.organisation}</h2><p className="mt-1 text-[15px] leading-relaxed">{s.intro.about}</p></section>
              <section><h2 className="text-[13px] font-semibold uppercase tracking-wider text-ink-soft">Why we are asking and how to answer</h2><p className="mt-1 text-[15px] leading-relaxed">{s.intro.instructions}</p></section>
              {s.audience === "business" && <p className="rounded-lg bg-brand-50 px-3 py-2 text-sm text-brand">You will rate each topic on four business lenses: financial, regulatory, reputational and strategic.</p>}
              <ul className="grid gap-2 text-sm text-ink sm:grid-cols-3">
                <li className="flex items-center gap-2 rounded-lg border border-line px-3 py-2"><Clock size={15} className="text-brand"/> About {Math.max(3, Math.round(topics.length * (s.questions.length || 1) * 0.15))} minutes</li>
                <li className="flex items-center gap-2 rounded-lg border border-line px-3 py-2"><Pencil size={15} className="text-brand"/> {topics.length} topics{parts.length > 1 ? `, ${parts.length} short pages` : ", on one page"}</li>
                <li className="flex items-center gap-2 rounded-lg border border-line px-3 py-2"><CheckCircle2 size={15} className="text-brand"/> Saved as you go</li>
              </ul>
              {(s.intro.deadline || s.intro.contact) && <p className="text-sm text-ink-soft">{s.intro.deadline && <>Please answer by <b>{s.intro.deadline}</b>. </>}{s.intro.contact && <>Questions? {s.intro.contact}</>}</p>}
              <button className="btn-primary w-full justify-center sm:w-auto" onClick={() => go(1)}>Start <ArrowRight size={16}/></button>
            </div>)}

          {step.kind === "page" && (() => {
                const qs = s.questions.filter((q) => q.part === step.part);
                const p = parts.find((x) => x.key === step.part);
                const firstPart = parts[0]?.key === step.part;
                const answered = topics.filter((t) => qs.every((q) => vals[t.id]?.[q.key] != null)).length;
                const multi = qs.length > 1;
                return (<div className="card flex flex-col gap-4 p-5 sm:p-7">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    {parts.length > 1 && p && <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand">{p.title}</span>}
                    {!readOnly && <span className="ml-auto text-xs text-ink-soft">{answered} of {topics.length} topics scored</span>}
                  </div>
                  {!multi && <h2 className="mt-2 text-[19px] font-semibold leading-snug">{qs[0]?.text}</h2>}
                  {multi && <><h2 className="mt-2 text-[19px] font-semibold leading-snug">{p?.title}</h2><p className="mt-1 text-sm text-ink-soft">{p?.intro}</p>
                    <ul className="mt-2 flex flex-col gap-1 text-[13px] text-ink-soft">{qs.map((q) => <li key={q.key}><b className="capitalize text-ink">{q.key}</b> - {q.text}</li>)}</ul></>}
                  <p className="mt-2 rounded-lg bg-gray-50 px-3 py-2 text-xs text-ink-soft">1 = {LABELS[0]} · 3 = {LABELS[2]} · 5 = {LABELS[4]}. Tap a score again to clear it. Skip any topic you cannot judge.</p>
                </div>
                <div className="divide-y divide-line/70 rounded-xl border border-line">
                  {topics.map((t) => (<div key={t.id} className="flex flex-col gap-2 px-3 py-3 sm:px-4">
                      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
                        <div className="min-w-0 flex-1 basis-60">
                          <div className="flex flex-wrap items-center gap-2"><span className="text-[15px] font-semibold">{t.name}</span>{t.gri && <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[11px] text-ink-soft">{t.gri}</span>}</div>
                          {t.description && <p className="mt-0.5 text-[13px] leading-snug text-ink-soft">{t.description}</p>}
                        </div>
                        {!multi && qs[0] && <Dots topicId={t.id} q={qs[0]}/>}
                      </div>
                      {multi && <div className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">{qs.map((q) => <div key={q.key} className="flex items-center justify-between gap-2"><span className="text-[13px] capitalize text-ink-soft" title={q.text}>{q.key}</span><Dots topicId={t.id} q={q}/></div>)}</div>}
                      {firstPart && (notesOpen[t.id] || notes[t.id]
                            ? <input className="input text-[13px]" placeholder={readOnly ? "No comment" : "Anything to add about this topic? (optional)"} disabled={readOnly} value={notes[t.id] ?? ""} onChange={(e) => change(vals, { ...notes, [t.id]: e.target.value })}/>
                            : !readOnly && <button className="text-xs text-ink-soft underline" onClick={() => setNotesOpen({ ...notesOpen, [t.id]: true })}>Add a note</button>)}
                    </div>))}
                </div>
              </div>);
            })()}

          {step.kind === "review" && (<div className="card flex flex-col gap-4 p-5 sm:p-7">
              <div><h2 className="text-[21px] font-semibold">{readOnly ? "Your answers" : "Review your answers"}</h2>{!readOnly && <p className="text-sm text-ink-soft">Check your scores. Go back to change any of them, then come back here to submit.</p>}</div>
              <div className="divide-y divide-line/70 rounded-xl border border-line">
                {topics.map((t) => (<button key={t.id} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-gray-50" onClick={() => go(1)}>
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{t.name}</span>
                    <span className="flex gap-1.5">{s.questions.map((q) => { const v = vals[t.id]?.[q.key]; return <span key={q.key} className={`min-w-[2rem] rounded-full px-2 py-0.5 text-center text-xs font-semibold ${v ? "bg-brand text-white" : "bg-gray-100 text-ink-soft"}`} title={q.text}>{v ?? "–"}</span>; })}</span>
                  </button>))}
              </div>
              {s.questions.length > 1 && <p className="text-xs text-ink-soft">Each topic shows {s.questions.length} scores in the order you answered them. "–" means skipped.</p>}
              {(!readOnly || ideas.some(Boolean)) && (<div className="rounded-xl border border-line p-4">
                  <h3 className="text-[15px] font-semibold">Did we miss anything?</h3>
                  <p className="mb-2 text-xs text-ink-soft">{readOnly ? "What you suggested." : "If an important topic or impact is not in the list, tell us in a few words. Optional."}</p>
                  <div className="flex flex-col gap-2">
                    {ideas.filter((x, i) => !readOnly || x || i === 0).map((x, i) => (<input key={i} className="input" maxLength={120} disabled={readOnly} placeholder={i === 0 ? "e.g. Noise from night shifts near the village" : "Another one (optional)"} value={x} onChange={(e) => setIdea(i, e.target.value)}/>))}
                  </div>
                </div>)}
              <ErrorNote error={err}/>
              {!readOnly && <button className="btn-primary" disabled={busy || !anyAnswer} onClick={submit}>{s.responded_at ? "Submit changes" : "Submit answers"}</button>}
            </div>)}

          {step.kind !== "welcome" && (<div className="flex items-center justify-between gap-3">
              <button className="btn-outline" disabled={stepNo <= first} onClick={() => go(stepNo - 1)}><ArrowLeft size={15}/> Back</button>
              {step.kind === "page" && (<button className="btn-primary" onClick={() => go(stepNo + 1)}>{stepNo === steps.length - 2 ? "Review" : "Next"} <ArrowRight size={15}/></button>)}
            </div>)}
          {step.kind === "page" && <ErrorNote error={err}/>}
        </>))}
    </Shell>);
}
