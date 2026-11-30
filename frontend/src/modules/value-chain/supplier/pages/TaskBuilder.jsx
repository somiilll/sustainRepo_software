import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Check, CheckCircle2, HelpCircle, Info, XCircle } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useParams } from "react-router-dom";
import { Badge, Button, Card, ErrorNote, Input, STATUS_TONE, fmtDate } from "../../shared";
import { api } from "../api";
import { AboutStep, EnergyStep, MaterialsStep, PackWasteStep, TransportStep } from "../builder/Steps";
import { emptyInputs, fromServer, toServer } from "../builder/types";
const STEPS = [{
  key: "about",
  label: "About"
}, {
  key: "materials",
  label: "Materials"
}, {
  key: "energy",
  label: "Energy"
}, {
  key: "transport",
  label: "Transport"
}, {
  key: "packaging",
  label: "Packaging & waste"
}, {
  key: "review",
  label: "Review & send"
}];
const STAGE_LABEL = {
  materials: "Materials",
  energy: "Energy",
  transport: "Transport",
  packaging: "Packaging",
  waste: "Waste"
};
const STAGE_COLOR = {
  materials: "#10b981",
  energy: "#3b82f6",
  transport: "#f59e0b",
  packaging: "#8b5cf6",
  waste: "#64748b"
};
const fmt = v => v >= 100 ? v.toFixed(0) : v >= 1 ? v.toFixed(2) : v.toPrecision(2);
function HelpPanel({
  topic,
  taskId,
  context
}) {
  const [q, setQ] = useState("");
  const m = useMutation({
    mutationFn: () => api.post("/supplier/ai/help", {
      topic,
      question: q,
      context
    })
  });
  const hint = useQuery({
    queryKey: ["hint", topic],
    queryFn: () => api.post("/supplier/ai/help", {
      topic,
      question: "What do I enter here?",
      context: ""
    }),
    staleTime: Infinity
  });
  return <Card title={<span className="flex items-center gap-2"><HelpCircle size={16} />Need help?</span>} className="text-sm">
      <p className="text-slate-600">{hint.data?.answer}</p>
      <div className="mt-3 flex gap-2"><Input placeholder="Ask in your own words" value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === "Enter" && q && m.mutate()} /><Button variant="outline" disabled={!q || m.isPending} onClick={() => m.mutate()}>Ask</Button></div>
      {m.data && <p className="mt-3 rounded-lg bg-slate-50 p-3 text-slate-800">{m.data.answer}{!m.data.available && <span className="mt-1 block text-xs text-slate-500">The AI helper is off. This is the standard hint.</span>}</p>}
      <ErrorNote error={m.error} />
    </Card>;
}
function ResultBox({
  result
}) {
  if (!result) return <Card title="Your result" accent="#10b981"><p className="text-sm text-slate-500">Fill in the steps. The result appears here and updates as you type.</p></Card>;
  const stages = Object.entries(result.stages).filter(([, v]) => v > 0);
  const total = result.total || 1;
  return <Card title="Your result" subtitle="Cradle to gate, for one piece" accent="#10b981">
      <div className="text-3xl font-bold text-slate-900">{result.total ? fmt(result.total) : "0"}<span className="ml-1 text-sm font-normal text-slate-500">kg CO₂e per piece</span></div>
      {result.per_kg != null && result.total > 0 && <div className="text-xs text-slate-500">{fmt(result.per_kg)} kg CO₂e per kg of product</div>}
      <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100">{stages.map(([k, v]) => <div key={k} style={{
        width: `${v / total * 100}%`,
        background: STAGE_COLOR[k]
      }} title={STAGE_LABEL[k]} />)}</div>
      <ul className="mt-2 space-y-1 text-xs">{stages.map(([k, v]) => <li key={k} className="flex justify-between"><span className="flex items-center gap-1.5"><i className="inline-block h-2 w-2 rounded-full" style={{
            background: STAGE_COLOR[k]
          }} />{STAGE_LABEL[k]}</span><span>{fmt(v)} <span className="text-slate-400">({Math.round(v / total * 100)}%)</span></span></li>)}</ul>
      {result.total > 0 && <p className="mt-3 text-xs text-slate-500">{Math.round(result.measured_share * 100)}% of this comes from bills or records.</p>}
    </Card>;
}
function Review({
  result,
  onSubmit,
  submitting,
  canSubmit,
  editable,
  err
}) {
  if (!result) return <p className="text-slate-500">Nothing entered yet. Go back and fill in the first steps.</p>;
  const icon = l => l === "error" ? <XCircle size={16} className="text-red-600" /> : l === "warn" ? <AlertTriangle size={16} className="text-amber-600" /> : <Info size={16} className="text-blue-600" />;
  return <>
      <h2 className="mb-3 text-xl font-semibold text-slate-900">Review and send</h2>
      {result.warnings.length === 0 && result.unmapped.length === 0 ? <p className="mb-4 flex items-center gap-2 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 size={16} />No problems found.</p> : <ul className="mb-4 space-y-2">
          {result.warnings.map((w, i) => <li key={i} className="flex items-start gap-2 rounded-lg bg-white p-3 text-sm shadow-card">{icon(w.level)}{w.text}</li>)}
          {result.unmapped.map(u => <li key={u.id} className="flex items-start gap-2 rounded-lg bg-red-50 p-3 text-sm text-red-800"><XCircle size={16} className="mt-0.5 shrink-0" /><span><b>{u.label}</b>: {u.reason}</span></li>)}
        </ul>}
      <Card title="What is in your number" subtitle="Each line adds to the total">
        <table className="w-full text-left text-sm">
          <thead className="tbl-head"><tr><th className="pb-2">Input</th><th>Part</th><th>Step</th><th className="text-right">kg CO₂e</th></tr></thead>
          <tbody>
            {result.lines.map(l => <tr key={l.id} className="border-t border-slate-100">
                <td className="py-1.5">{l.label}</td><td className="text-slate-500">{STAGE_LABEL[l.section]}</td><td className="text-slate-500">{l.step}</td>
                <td className="text-right font-mono">{fmt(l.kg)} {!l.measured && <span className="text-[10px] text-amber-600">est.</span>}</td>
              </tr>)}
          </tbody>
        </table>
      </Card>
      {result.electricity?.market_kg != null && <p className="mt-3 text-xs text-slate-500">Your green electricity: {fmt(result.electricity.market_kg)} kg CO₂e with your contract, {fmt(result.electricity.location_kg)} with the grid average. Your customer decides which counts.</p>}
      <ErrorNote error={err} />
      {editable && <div className="mt-6 flex items-center gap-3"><Button disabled={!canSubmit || submitting} onClick={onSubmit}><Check size={16} />{submitting ? "Sending..." : "Send to my customer"}</Button>{!canSubmit && <span className="text-sm text-slate-500">Fix the red points first.</span>}</div>}
    </>;
}
export default function TaskBuilder() {
  const {
    id = ""
  } = useParams();
  const qc = useQueryClient();
  const task = useQuery({
    queryKey: ["task", id],
    queryFn: () => api.get(`/supplier/tasks/${id}`)
  });
  const catq = useQuery({
    queryKey: ["catalog"],
    queryFn: () => api.get("/supplier/catalog")
  });
  const [step, setStep] = useState(0);
  const [inputs, setInputs] = useState(null);
  const [result, setResult] = useState(null);
  const [saved, setSaved] = useState("");
  const [saveErr, setSaveErr] = useState(null);
  const dirty = useRef(false);
  useEffect(() => {
    if (task.data && !inputs) {
      setInputs(fromServer(task.data.inputs, task.data.item.unit_mass_kg));
      setResult(task.data.result);
    }
  }, [task.data, inputs]);
  const save = useMutation({
    mutationFn: i => api.put(`/supplier/tasks/${id}/inputs`, {
      inputs: toServer(i)
    }),
    onMutate: () => setSaved("saving"),
    onSuccess: r => {
      setResult(r);
      setSaved("saved");
      setSaveErr(null);
      qc.invalidateQueries({
        queryKey: ["tasks"]
      });
    },
    onError: e => {
      setSaved("error");
      setSaveErr(e);
    }
  });
  // Save a moment after the last change, so every step is kept as a draft.
  useEffect(() => {
    if (!inputs || !dirty.current || !task.data?.editable) return;
    const t = setTimeout(() => save.mutate(inputs), 900);
    return () => clearTimeout(t);
  }, [inputs]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = f => {
    dirty.current = true;
    setInputs(cur => f(cur ?? emptyInputs()));
  };
  const submit = useMutation({
    mutationFn: async () => {
      if (dirty.current && inputs) await save.mutateAsync(inputs);
      return api.post(`/supplier/tasks/${id}/submit`);
    },
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["task", id]
      });
      qc.invalidateQueries({
        queryKey: ["tasks"]
      });
      qc.invalidateQueries({
        queryKey: ["history"]
      });
    }
  });
  const cat = catq.data;
  const ctx = useMemo(() => inputs ? `${inputs.materials.length} materials, ${inputs.energy.length} energy lines` : "", [inputs]);
  if (task.error) return <p className="text-slate-600">Task not found. <Link className="underline" to="/supplier-assessment/pcf-supplier/">Back to my tasks</Link></p>;
  if (!task.data || !inputs || !cat) return <p className="text-slate-500">Loading...</p>;
  if (!cat.factors_loaded) return <p className="rounded-lg bg-amber-50 p-4 text-amber-900">Your customer has not finished the set-up yet. Please try again later.</p>;
  const t = task.data;
  const editable = t.editable;
  const p = {
    inputs,
    set,
    cat,
    taskId: id,
    editable
  };
  const lastComment = [...t.history].reverse().find(h => h.comment);
  return <>
      <Link to="/supplier-assessment/pcf-supplier/" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={14} />My tasks</Link>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div><h1 className="text-2xl font-bold text-slate-900">{t.item.name}</h1><p className="text-sm text-slate-500">{t.item.part_number || "no part number"} · per {t.item.declared_unit} · due {fmtDate(t.due_date)}</p></div>
        <div className="flex items-center gap-3"><Badge tone={STATUS_TONE[t.status]}>{t.status}</Badge>{editable && <span className="text-xs text-slate-500">{saved === "saving" ? "Saving..." : saved === "saved" ? "Draft saved" : saved === "error" ? "Not saved" : ""}</span>}</div>
      </div>
      {t.status === "Returned" && lastComment && <p className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-800"><b>Your customer asks for changes:</b> {lastComment.comment}</p>}
      {t.status === "Submitted" && <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Sent. Your customer is checking it. You can look but not change it now.</p>}
      {t.status === "Approved" && <p className="mb-4 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">Approved by your customer. Thank you.</p>}

      <ol className="mb-6 flex flex-wrap gap-2">
        {STEPS.map((s, i) => <li key={s.key}><button onClick={() => setStep(i)} className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium ${i === step ? "bg-brand-800 text-white" : "border bg-white text-slate-600 hover:bg-slate-50"}`}>
            <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] ${i === step ? "bg-white/20" : "bg-slate-100"}`}>{i + 1}</span>{s.label}</button></li>)}
      </ol>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div>
          {step === 0 && <AboutStep {...p} />}
          {step === 1 && <MaterialsStep {...p} />}
          {step === 2 && <EnergyStep {...p} />}
          {step === 3 && <TransportStep {...p} />}
          {step === 4 && <PackWasteStep {...p} />}
          {step === 5 && <Review result={result} editable={editable} canSubmit={!!result?.complete} submitting={submit.isPending} onSubmit={() => submit.mutate()} err={submit.error || saveErr} />}
          {step < 5 && <ErrorNote error={saveErr} />}
          <div className="mt-8 flex justify-between">
            <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
            {step < 5 && <Button onClick={() => setStep(step + 1)}>Next</Button>}
          </div>
        </div>
        <aside className="space-y-4">
          <ResultBox result={result} />
          <HelpPanel topic={STEPS[step].key} taskId={id} context={ctx} />
        </aside>
      </div>
    </>;
}