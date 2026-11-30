import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Workflow as WorkflowIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button, Card, ErrorNote, Field, Input, Select } from "../../shared";
import { api } from "../api";
import { History } from "../History";
import { Header } from "./Section";

/** Only shown when the API runs with DEMO_TOOLS=true. Rebuilds the demo data; the old data is backed up first. */
function DemoReset() {
  const qc = useQueryClient();
  const health = useQuery({
    queryKey: ["health"],
    queryFn: () => api.get("/health")
  });
  const [state, setState] = useState(null);
  const [sure, setSure] = useState(false);
  const timer = useRef();
  useEffect(() => () => window.clearInterval(timer.current), []);
  if (!health.data?.demo_tools) return null;
  const poll = () => {
    timer.current = window.setInterval(async () => {
      try {
        const s = await api.get("/demo/status");
        setState(s);
        if (!s.running) {
          window.clearInterval(timer.current);
          qc.invalidateQueries();
        }
      } catch {/* the API is busy; try again */}
    }, 1500);
  };
  const start = async () => {
    setSure(false);
    setState({
      running: true
    });
    try {
      await api.post("/demo/reset");
      poll();
    } catch (e) {
      setState({
        running: false,
        ok: false,
        log: String(e?.message || e)
      });
    }
  };
  const last = state?.log?.trim().split("\n").filter(Boolean).pop();
  return <Card className="mt-4" accent="#64748b" title="Demo data" subtitle="Rebuild the demo from scratch: products, suppliers, tasks, reviews and CAPs. The current data is backed up first.">
      <div className="flex flex-wrap items-center gap-3">
        {!sure ? <Button variant="outline" disabled={state?.running} onClick={() => setSure(true)}><RotateCcw size={16} />Reset demo data</Button> : <><span className="text-sm text-slate-700">Everything except the emission factors and your login is replaced.</span>
            <Button variant="danger" onClick={start}>Yes, reset</Button><Button variant="ghost" onClick={() => setSure(false)}>Cancel</Button></>}
        {state?.running && <span className="text-sm text-slate-600">Rebuilding... about 30 seconds. {last && <span className="text-slate-400">({last.slice(0, 80)})</span>}</span>}
        {state && !state.running && state.ok && <span className="text-sm text-emerald-700">Demo data is ready. Supplier logins were recreated (password supplier-pass-1).</span>}
        {state && !state.running && state.ok === false && <span className="text-sm text-red-700">The reset failed: {last}</span>}
      </div>
    </Card>;
}
export default function Workflow() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.get("/customer/settings")
  });
  const [f, setF] = useState(null);
  const [ran, setRan] = useState(null);
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);
  const save = useMutation({
    mutationFn: () => api.put("/customer/settings", {
      ...f,
      escalation_email: f.escalation_email || ""
    }),
    onSuccess: () => qc.invalidateQueries({
      queryKey: ["settings"]
    })
  });
  const run = useMutation({
    mutationFn: () => api.post("/customer/workflow/run"),
    onSuccess: r => {
      setRan(r);
      qc.invalidateQueries({
        queryKey: ["outbox"]
      });
    }
  });
  if (!f) return <div className="text-slate-500">Loading...</div>;
  const num = k => <Input type="number" value={f[k]} onChange={e => setF({
    ...f,
    [k]: e.target.value === "" ? "" : Number(e.target.value)
  })} />;
  return <>
      <Header icon={<WorkflowIcon size={22} />} title="Workflow" subtitle="Due dates, reminders, escalation and the rules for suggested CAPs" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Tasks and reminders">
          <div className="space-y-3">
            <Field label="Default time for a supplier to answer (days)">{num("default_due_days")}</Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.auto_reminders} onChange={e => setF({
              ...f,
              auto_reminders: e.target.checked
            })} />Send reminders automatically</label>
            <Field label="Remind every (days)" hint="The first reminder goes out this many days before the due date.">{num("reminder_every_days")}</Field>
            <Field label="Maximum number of reminders">{num("max_reminders")}</Field>
            <Field label="Escalation e-mail" hint="Told once when a task is overdue and all reminders are used up."><Input type="email" value={f.escalation_email} onChange={e => setF({
              ...f,
              escalation_email: e.target.value
            })} placeholder="purchasing-lead@yourcompany.com" /></Field>
          </div>
        </Card>
        <Card title="Rules for suggested CAPs">
          <div className="space-y-3">
            <Field label="Outlier: more than this % above the median of the suppliers of the same item">{num("outlier_pct")}</Field>
            <Field label="Data quality: less than this % measured data">{num("min_measured_pct")}</Field>
            <Field label="Currency of purchase prices" hint="Used for the prices per piece and the costs in the sourcing simulator.">
              <Select value={f.currency || "EUR"} onChange={e => setF({
              ...f,
              currency: e.target.value
            })}>
                {["EUR", "USD", "GBP", "INR", "CHF", "SEK", "PLN", "JPY", "CNY"].map(c => <option key={c}>{c}</option>)}
              </Select>
            </Field>
          </div>
          <div className="mt-6 border-t pt-4">
            <div className="mb-2 text-sm text-slate-600">The check runs every hour. You can run it now.</div>
            <Button variant="outline" onClick={() => run.mutate()} disabled={run.isPending}>Run reminders now</Button>
            {ran && <div className="mt-2 text-sm text-slate-700">{ran.reminders} reminder(s) and {ran.escalations} escalation(s) written to the <Link className="underline" to="/supplier-assessment/pcf/suppliers?tab=outbox">Outbox</Link>.</div>}
          </div>
        </Card>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <Button onClick={() => save.mutate()} disabled={save.isPending}>Save settings</Button>
        {save.isSuccess && <span className="text-sm text-emerald-700">Saved</span>}
      </div>
      <ErrorNote error={save.error || run.error} />
      <History className="mt-6" prefix="settings" title="Settings history" subtitle="Every save, with the values at that time" />
      <DemoReset />
    </>;
}