import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, PageHeader, Textarea, fmtDate, fmtDateTime } from "../../shared";
import { api } from "../api";
const CAP_TONE = {
  Open: "red",
  "Plan submitted": "amber",
  "In progress": "blue",
  Verification: "purple",
  Closed: "green"
};
const NEXT = {
  Open: "Write your plan and send it",
  "Plan submitted": "Waiting for your customer",
  "In progress": "Do the actions, then ask for a check",
  Verification: "Waiting for your customer",
  Closed: "Done"
};
const uid = () => Math.random().toString(36).slice(2, 10);
export function CapList() {
  const q = useQuery({
    queryKey: ["caps"],
    queryFn: () => api.get("/supplier/caps")
  });
  return <>
      <PageHeader icon={<ShieldAlert size={22} />} title="Action plans" subtitle="Things your customer asked you to improve" />
      {q.data?.length === 0 && <Empty title="Nothing to do here">When your customer asks for an improvement, it shows up on this page.</Empty>}
      <div className="space-y-3">
        {q.data?.map(c => <Link key={c.id} to={`/supplier-assessment/pcf-supplier/caps/${c.id}`} className="block rounded-xl bg-white p-4 shadow-card transition hover:shadow-md">
            <div className="flex flex-wrap items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-slate-900">{c.title}</div>
                <div className="text-sm text-slate-500">{c.item_name || "All your items"}{c.due_date ? ` · due ${fmtDate(c.due_date)}` : ""}{c.overdue ? " · overdue" : ""}</div>
              </div>
              <Badge tone={CAP_TONE[c.status]}>{c.status}</Badge>
            </div>
            <div className="mt-1 text-sm text-slate-600">{NEXT[c.status]}</div>
          </Link>)}
      </div>
    </>;
}
export function CapDetail() {
  const {
    id = ""
  } = useParams();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["cap", id],
    queryFn: () => api.get(`/supplier/caps/${id}`)
  });
  const [root, setRoot] = useState("");
  const [acts, setActs] = useState([]);
  const [comment, setComment] = useState("");
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    if (q.data && !dirty) {
      setRoot(q.data.plan.root_cause);
      setActs(q.data.plan.actions);
    }
  }, [q.data, dirty]);
  const refresh = () => {
    setDirty(false);
    qc.invalidateQueries({
      queryKey: ["cap", id]
    });
    qc.invalidateQueries({
      queryKey: ["caps"]
    });
  };
  const save = useMutation({
    mutationFn: () => api.put(`/supplier/caps/${id}/plan`, {
      root_cause: root,
      actions: acts
    }),
    onSuccess: refresh
  });
  const submit = useMutation({
    mutationFn: async () => {
      await api.put(`/supplier/caps/${id}/plan`, {
        root_cause: root,
        actions: acts
      });
      return api.post(`/supplier/caps/${id}/submit-plan`);
    },
    onSuccess: refresh
  });
  const verify = useMutation({
    mutationFn: async () => {
      await api.put(`/supplier/caps/${id}/plan`, {
        root_cause: root,
        actions: acts
      });
      return api.post(`/supplier/caps/${id}/request-verification`, {
        comment
      });
    },
    onSuccess: refresh
  });
  const c = q.data;
  if (!c) return <div className="text-slate-500">{q.error ? <ErrorNote error={q.error} /> : "Loading..."}</div>;
  const open = c.status === "Open",
    running = c.status === "In progress";
  const edit = (i, patch) => {
    setDirty(true);
    setActs(a => a.map((x, j) => j === i ? {
      ...x,
      ...patch
    } : x));
  };
  return <>
      <Link to="/supplier-assessment/pcf-supplier/caps" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={14} /> Action plans</Link>
      <PageHeader icon={<ShieldAlert size={22} />} title={c.title} subtitle={`${c.item_name || "All your items"}${c.due_date ? " · due " + fmtDate(c.due_date) : ""}`} right={<Badge tone={CAP_TONE[c.status]}>{c.status}</Badge>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="What your customer found">
            <p className="whitespace-pre-wrap text-sm">{c.finding || "No details."}</p>
            <div className="mt-3 text-sm"><b>Target:</b> {c.target_text || "Not set"}</div>
          </Card>
          <Card title="Your plan" subtitle={NEXT[c.status]}>
            <Field label="Why did this happen? (root cause)">
              <Textarea rows={3} disabled={!open} value={root} onChange={e => {
              setDirty(true);
              setRoot(e.target.value);
            }} />
            </Field>
            <div className="mt-4 text-sm font-medium text-slate-700">Actions</div>
            <ul className="mt-2 space-y-2">
              {acts.map((a, i) => <li key={a.id} className="grid items-center gap-2 sm:grid-cols-[1fr_9rem_9rem_auto]">
                  <Input placeholder="What will you do?" disabled={!open} value={a.action} onChange={e => edit(i, {
                action: e.target.value
              })} />
                  <Input placeholder="Who" disabled={!open} value={a.owner} onChange={e => edit(i, {
                owner: e.target.value
              })} />
                  <Input type="date" disabled={!open} value={a.due_date} onChange={e => edit(i, {
                due_date: e.target.value
              })} />
                  <div className="flex items-center gap-2">
                    {running && <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={a.done} onChange={e => edit(i, {
                    done: e.target.checked
                  })} />Done</label>}
                    {!running && a.done && <Badge tone="green">done</Badge>}
                    {open && <button aria-label="Remove action" className="text-slate-400 hover:text-red-600" onClick={() => {
                  setDirty(true);
                  setActs(acts.filter((_, j) => j !== i));
                }}><Trash2 size={16} /></button>}
                  </div>
                </li>)}
            </ul>
            {open && <button className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-brand-700" onClick={() => {
            setDirty(true);
            setActs([...acts, {
              id: uid(),
              action: "",
              owner: "",
              due_date: "",
              done: false
            }]);
          }}><Plus size={14} />Add action</button>}
            <ErrorNote error={save.error || submit.error || verify.error} />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {open && <><Button variant="outline" onClick={() => save.mutate()} disabled={save.isPending}>Save draft</Button><Button onClick={() => submit.mutate()} disabled={submit.isPending}>Send plan to customer</Button></>}
              {running && <Button variant="outline" onClick={() => save.mutate()} disabled={save.isPending || !dirty}>Save progress</Button>}
            </div>
            {running && <div className="mt-4 border-t pt-4">
                <Field label="Tell your customer what changed (optional)"><Textarea rows={2} value={comment} onChange={e => setComment(e.target.value)} /></Field>
                <Button className="mt-2" onClick={() => verify.mutate()} disabled={verify.isPending || acts.some(a => !a.done)}>All actions done: ask for a check</Button>
                {acts.some(a => !a.done) && <div className="mt-1 text-xs text-slate-500">Tick every action first.</div>}
              </div>}
          </Card>
        </div>
        <Card title="History">
          <ul className="space-y-2 text-sm">
            {[...c.history].reverse().map((h, i) => <li key={i}><div className="font-medium">{h.event}</div><div className="text-xs text-slate-500">{fmtDateTime(h.at)}</div>{h.comment && <div className="text-slate-600">“{h.comment}”</div>}</li>)}
          </ul>
        </Card>
      </div>
    </>;
}