import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, BarChart3, History as HistoryIcon, Lock } from "lucide-react";
import { api } from "../api";
import { ErrorNote, Loading, PageHeader } from "../../ui";
import { Stepper, StatusBadge, TypeBadge } from "../shared";
import Setup from "../components/Setup";
import Topics from "../components/Topics";
import Stakeholders from "../components/Stakeholders";
import Scoring from "../components/Scoring";
import Business from "../components/Business";
import Results from "../components/Results";
import Approval from "../components/Approval";
import { StepHistory, VersionHistory } from "../components/History";
export default function Workspace() {
    const { id } = useParams();
    const qc = useQueryClient();
    const [step, setStep] = useState("setup");
    const [hist, setHist] = useState(false);
    const q = useQuery({
        queryKey: ["assessment", id], queryFn: () => api.get(`/assessments/${id}`),
        // survey answers arrive on their own: poll gently while the team is looking at the steps that show them
        refetchInterval: (query) => ((step === "stakeholders" || step === "scoring") && query.state.data?.settings.modes[0] === "external" && query.state.data?.status !== "approved" ? 30000 : false),
    });
    const me = useQuery({ queryKey: ["me"], queryFn: () => api.get("/me") });
    if (q.isLoading || me.isLoading)
        return <Loading />;
    if (q.error || !q.data)
        return <div><ErrorNote error={q.error}/></div>;
    const a = q.data;
    const role = me.data?.user.role ?? "viewer";
    const locked = a.status === "approved";
    const reload = () => { qc.invalidateQueries({ queryKey: ["assessment", id] }); qc.invalidateQueries({ queryKey: ["assessments"] }); qc.invalidateQueries({ queryKey: ["scope"] }); };
    const ctx = { a, reload, locked, canEdit: !locked && (role === "admin" || role === "assessor"), role, go: setStep, refresh: () => { q.refetch(); }, refreshing: q.isFetching, updatedAt: q.dataUpdatedAt };
    const r = a.results;
    const hasScores = r.summary.topics > 0 && r.summary.complete === r.summary.topics;
    const fin = a.type === "financial";
    const steps = [
        { key: "setup", label: "Setup", done: true },
        { key: "topics", label: "Topics", done: a.topics.length > 0 },
        ...(fin ? [] : [{ key: "stakeholders", label: "Stakeholders", done: a.groups.length > 0 }]),
        ...(a.type === "traditional" && a.settings.business_mode === "survey" ? [{ key: "business", label: "Business", done: a.participants.some((x) => x.audience === "business") }] : []),
        { key: "scoring", label: a.type === "double" ? "Impacts, risks & opportunities" : fin ? "Financial scoring" : "Scoring", done: hasScores },
        { key: "results", label: "Results", done: hasScores },
    ];
    return (<div>
      <PageHeader icon={<BarChart3 size={22}/>} title={a.name} subtitle={`${a.fy} · ${a.type === "double" ? `Double materiality · ${a.settings.framework}` : a.type === "financial" ? "Financial materiality · magnitude and likelihood" : "Traditional matrix"}`} actions={<><TypeBadge t={a.type}/><StatusBadge s={a.status}/><Link to="/materiality/assessments" className="btn-outline"><ArrowLeft size={15}/> All assessments</Link><button className="btn-outline" onClick={() => setHist(true)}><HistoryIcon size={15}/> Version history</button></>}/>
      <div className="flex flex-col gap-7 pt-7">
        {locked && (<div className="flex items-center gap-2 rounded-lg border border-green-200 bg-mint px-4 py-2.5 text-sm text-green-800">
            <Lock size={15}/> Approved{a.approved_by ? ` by ${a.approved_by}` : ""} - the assessment is locked and its reporting scope is live for {a.fy}. An admin can reopen it at the bottom of the Results step.
          </div>)}
        <div className="flex flex-wrap items-center justify-between gap-3"><Stepper steps={steps} value={steps.some((x) => x.key === step) ? step : "setup"} onChange={setStep}/><StepHistory a={a} step={step}/></div>
        {step === "setup" && <Setup {...ctx}/>}
        {step === "topics" && <Topics {...ctx}/>}
        {step === "stakeholders" && <Stakeholders {...ctx}/>}
        {step === "business" && <Business {...ctx}/>}
        {step === "scoring" && <Scoring {...ctx}/>}
        {step === "results" && (<>
          <Results {...ctx}/>
          <section className="flex flex-col gap-7 border-t border-stone-200 pt-7" data-testid="materiality-approve-section">
            <h2 className="text-xl font-bold text-emerald-950">Approve and publish</h2>
            <Approval {...ctx}/>
          </section>
        </>)}
        {hist && <VersionHistory a={a} canEdit={ctx.canEdit} onClose={() => setHist(false)}/>}
      </div>
    </div>);
}
