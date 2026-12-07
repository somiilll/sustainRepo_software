import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle2, Lock } from "lucide-react";
import { panelApi } from "../api";
import { ErrorNote, Loading } from "../../ui";
import { IRO_KIND } from "../shared";
import { Badge } from "../../ui";
import { Shell } from "./SurveyPage";
const DIM_Q = {
    scale: "Scale - how grave is it?", scope: "Scope - how widespread is it?", irremediability: "Irremediability - how hard is it to undo?",
    likelihood: "Likelihood - how likely is it?", magnitude: "Magnitude - how big is the financial effect?",
};
/** Public page for a member of the scoring panel (the personal link is the credential): score each IRO on its inputs.
 *  Answers save as drafts while typing; "Submit" marks the person as done. The median across the panel goes into the register. */
export default function PanelPage() {
    const { token = "" } = useParams();
    const [s, setS] = useState(null);
    const [err, setErr] = useState(null);
    const [vals, setVals] = useState({});
    const [notes, setNotes] = useState({});
    const [saved, setSaved] = useState("");
    const [done, setDone] = useState(false);
    const [busy, setBusy] = useState(false);
    const dirty = useRef(new Set());
    useEffect(() => {
        panelApi.get(token).then((d) => {
            setS(d);
            const all = d.topics.flatMap((t) => t.iros);
            setVals(Object.fromEntries(all.map((i) => [i.id, i.values])));
            setNotes(Object.fromEntries(all.map((i) => [i.id, i.note])));
        }).catch(setErr);
    }, [token]);
    const iros = s?.topics.flatMap((t) => t.iros) ?? [];
    const complete = (i) => i.dims.every((k) => vals[i.id]?.[k] != null);
    const nDone = iros.filter(complete).length;
    const payload = (ids) => ({ scores: ids.map((id) => ({ iro_id: id, values: vals[id] ?? {}, note: notes[id] ?? "" })) });
    const readOnly = !!s?.closed;
    useEffect(() => {
        if (!s || readOnly || !dirty.current.size)
            return;
        const t = setTimeout(async () => {
            const ids = [...dirty.current];
            setSaved("saving");
            try {
                await panelApi.post(token, { ...payload(ids), draft: true });
                ids.forEach((x) => dirty.current.delete(x));
                setSaved("saved");
            }
            catch (e) {
                setErr(e);
                setSaved("");
            }
        }, 800);
        return () => clearTimeout(t);
    }, [vals, notes]); // eslint-disable-line react-hooks/exhaustive-deps
    const pick = (id, k, n) => {
        dirty.current.add(id);
        setSaved("");
        setVals((cur) => { const v = { ...(cur[id] ?? {}) }; if (v[k] === n)
            delete v[k];
        else
            v[k] = n; return { ...cur, [id]: v }; });
    };
    const submit = async () => {
        setBusy(true);
        setErr(null);
        try {
            await panelApi.post(token, payload(iros.map((i) => i.id)));
            dirty.current.clear();
            setDone(true);
        }
        catch (e) {
            setErr(e);
        }
        finally {
            setBusy(false);
        }
    };
    return (<Shell logo={s?.logo} org={s?.organisation}>
      {!s && !err && <Loading />}
      {err != null && !s && <div className="card p-6"><ErrorNote error={err}/></div>}
      {s && (done ? (<div className="card flex flex-col items-center gap-3 p-12 text-center"><CheckCircle2 size={44} className="text-green-600"/><h1 className="text-2xl font-semibold">Thank you, {s.participant}</h1>
          <p className="text-ink-soft">Your scores were submitted. You can reopen your link to change them until the assessment is approved.</p></div>) : (<>
          <div className="card flex flex-col gap-3 p-6">
            <p className="kpi-label">{s.organisation} · scoring panel · {s.fy}</p>
            <h1 className="text-[24px] font-semibold leading-tight">{s.assessment}</h1>
            <p className="text-sm text-ink">Hello {s.participant}. You are one of several people scoring the same list of {s.role === "financial" ? "risks and opportunities" : s.role === "impact" ? "impacts" : "impacts, risks and opportunities"}. Score each one on its own merits, from 1 (lowest) to 5 (highest); the text under each score says what the level means. Nobody else sees your individual scores while you answer: the middle value across the panel is used.</p>
            {s.closed && <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800"><Lock size={14}/> This assessment is approved, so scores can no longer be changed.</p>}
            {s.submitted_at && !s.closed && <p className="rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">You have already submitted. You can change your scores and submit again.</p>}
            <div className="flex items-center justify-between text-xs text-ink-soft"><span>{nDone} of {iros.length} scored</span><span>{saved === "saving" ? "Saving…" : saved === "saved" ? "Saved ✓" : ""}</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-gray-200"><div className="h-full rounded-full bg-brand transition-all" style={{ width: `${(nDone / Math.max(iros.length, 1)) * 100}%` }}/></div>
          </div>
          {!iros.length && <div className="card p-6 text-sm text-ink-soft">There is nothing to score yet: the team has not added any items for your part.</div>}
          {s.topics.map((t) => (<div key={t.id} className="card overflow-hidden">
              <div className="border-b border-line bg-gray-50/60 px-5 py-3"><h2 className="text-[17px] font-semibold">{t.name}</h2>{t.description && <p className="text-[13px] text-ink-soft">{t.description}</p>}</div>
              <div className="divide-y divide-line/70">
                {t.iros.map((i) => (<div key={i.id} className="flex flex-col gap-3 px-5 py-4">
                    <div>
                      <div className="flex flex-wrap items-center gap-2"><Badge tone={IRO_KIND[i.kind].tone}>{IRO_KIND[i.kind].label}</Badge>{i.nature === "potential" && i.kind.startsWith("impact") && <Badge tone="gray" tiny>potential</Badge>}{i.human_rights && <Badge tone="purple" tiny>human rights</Badge>}
                        {complete(i) && <CheckCircle2 size={15} className="text-green-600"/>}</div>
                      <div className="mt-1 text-[15px] font-semibold">{i.title}</div>
                      {i.description && <p className="text-[13px] text-ink-soft">{i.description}</p>}
                      <p className="text-xs capitalize text-ink-soft">{i.locations.join(", ")}{i.horizon ? ` · ${i.horizon}-term` : ""}</p>
                    </div>
                    {i.dims.map((k) => {
                        const cur = vals[i.id]?.[k];
                        return (<div key={k} className="grid items-start gap-x-4 gap-y-1 sm:grid-cols-[220px_auto_1fr]">
                          <span className="pt-1.5 text-[13.5px] font-medium">{DIM_Q[k]}</span>
                          <div className="flex gap-1.5" role="radiogroup" aria-label={DIM_Q[k]}>
                            {[1, 2, 3, 4, 5].map((n) => (<button key={n} role="radio" aria-checked={cur === n} disabled={readOnly} title={s.scales[k]?.[n - 1]} onClick={() => pick(i.id, k, n)} className={`flex h-9 w-9 items-center justify-center rounded-full border text-sm font-semibold transition ${cur === n ? "border-brand bg-brand text-white shadow-card" : "border-line bg-white hover:border-brand/60 hover:bg-brand-50 disabled:hover:bg-white"}`}>{n}</button>))}
                          </div>
                          <span className="pt-1.5 text-[12.5px] leading-snug text-ink-soft">{cur ? s.scales[k]?.[cur - 1] : "Hover over a number to see what it means"}</span>
                        </div>);
                    })}
                    <input className="input text-[13px]" disabled={readOnly} placeholder="Why did you score it this way? (optional, seen by the assessment team)" value={notes[i.id] ?? ""} onChange={(e) => { dirty.current.add(i.id); setSaved(""); setNotes({ ...notes, [i.id]: e.target.value }); }}/>
                  </div>))}
              </div>
            </div>))}
          <ErrorNote error={err}/>
          {!readOnly && iros.length > 0 && (<div className="card flex flex-wrap items-center justify-between gap-3 p-5">
              <span className="text-sm text-ink-soft">{nDone < iros.length ? `${iros.length - nDone} still to score. You can submit now and finish the rest later.` : "Everything is scored."}</span>
              <button className="btn-primary" disabled={busy || !nDone} onClick={submit}>{s.submitted_at ? "Submit changes" : "Submit scores"}</button>
            </div>)}
        </>))}
    </Shell>);
}
