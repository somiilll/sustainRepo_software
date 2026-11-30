import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Lightbulb, Plus, ShieldAlert } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Modal, PageHeader, Select, Textarea, fmtDate, fmtDateTime } from "../../shared";
import { api } from "../api";
import { Header } from "./Section";
const STATUSES = ["", "Open", "Plan submitted", "In progress", "Verification", "Closed"];
const CAP_TONE = {
  Open: "slate",
  "Plan submitted": "amber",
  "In progress": "blue",
  Verification: "purple",
  Closed: "green"
};
const SEV_TONE = {
  low: "slate",
  medium: "amber",
  high: "red"
};
const KIND_NAME = {
  data_quality: "Data quality",
  outlier: "Outlier",
  engagement: "Engagement",
  manual: "Manual"
};
const fmt = n => n == null ? "–" : Number(n).toLocaleString(undefined, {
  maximumFractionDigits: 3
});
function NewCap({
  preset,
  onClose
}) {
  const qc = useQueryClient();
  const sups = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => api.get("/customer/suppliers")
  });
  const items = useQuery({
    queryKey: ["items"],
    queryFn: () => api.get("/customer/items")
  });
  const [f, setF] = useState({
    supplier_id: preset?.supplier_id || "",
    item_id: preset?.item_id || "",
    kind: preset?.kind || "manual",
    severity: preset?.severity || "medium",
    title: preset?.title || "",
    finding: preset?.finding || "",
    target_text: preset?.target_text || "",
    due_date: "",
    baseline_kg: preset?.baseline_kg ?? null
  });
  const set = (k, v) => setF(p => ({
    ...p,
    [k]: v
  }));
  const save = useMutation({
    mutationFn: () => api.post("/customer/caps", f),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["caps"]
      });
      qc.invalidateQueries({
        queryKey: ["cap-suggestions"]
      });
      qc.invalidateQueries({
        queryKey: ["dashboard"]
      });
      onClose();
    }
  });
  return <Modal title="Request a CAP" onClose={onClose} wide>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Supplier" required>
          <Select value={f.supplier_id} onChange={e => set("supplier_id", e.target.value)}><option value="">Choose</option>{sups.data?.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        </Field>
        <Field label="Item (optional)">
          <Select value={f.item_id} onChange={e => set("item_id", e.target.value)}><option value="">Whole supplier</option>{items.data?.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}</Select>
        </Field>
        <Field label="Type"><Select value={f.kind} onChange={e => set("kind", e.target.value)}>{Object.entries(KIND_NAME).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Severity"><Select value={f.severity} onChange={e => set("severity", e.target.value)}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></Select></Field>
      </div>
      <div className="mt-3 space-y-3">
        <Field label="Title" required><Input value={f.title} onChange={e => set("title", e.target.value)} /></Field>
        <Field label="What we found" hint="The supplier reads this text. Do not name other suppliers."><Textarea rows={3} value={f.finding} onChange={e => set("finding", e.target.value)} /></Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Target"><Input value={f.target_text} onChange={e => set("target_text", e.target.value)} placeholder="e.g. Reduce by 10%" /></Field>
          <Field label="Due date"><Input type="date" value={f.due_date} onChange={e => set("due_date", e.target.value)} /></Field>
        </div>
      </div>
      <ErrorNote error={save.error} />
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>Cancel</Button>
        <Button disabled={!f.supplier_id || !f.title.trim() || save.isPending} onClick={() => save.mutate()}>Send to supplier</Button>
      </div>
    </Modal>;
}
export function CapList() {
  const [status, setStatus] = useState("");
  const [modal, setModal] = useState(null);
  const q = useQuery({
    queryKey: ["caps", status],
    queryFn: () => api.get(`/customer/caps?status=${encodeURIComponent(status)}`)
  });
  const sug = useQuery({
    queryKey: ["cap-suggestions"],
    queryFn: () => api.get("/customer/caps/suggestions")
  });
  return <>
      <Header icon={<ShieldAlert size={22} />} title="CAPs" subtitle="Corrective action plans (CAPs) with suppliers" right={<Button onClick={() => setModal({})}><Plus size={16} className="mr-1 inline" />New CAP</Button>} />
      {!!sug.data?.length && <Card title={<span className="flex items-center gap-2"><Lightbulb size={16} className="text-amber-600" />Suggested ({sug.data.length})</span>} subtitle="Found by the rules in your workflow settings. Nothing is sent until you confirm." accent="#f59e0b" className="mb-4">
          <ul className="divide-y divide-slate-100">
            {sug.data.map((s, i) => <li key={i} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <Badge tone={SEV_TONE[s.severity]}>{KIND_NAME[s.kind]}</Badge>
                <div className="min-w-0 flex-1"><div className="font-medium">{s.supplier} · {s.title}</div><div className="text-slate-500">{s.finding}</div></div>
                <Button variant="outline" onClick={() => setModal({
            preset: s
          })}>Review</Button>
              </li>)}
          </ul>
        </Card>}
      <div className="mb-4 flex flex-wrap gap-2">
        {STATUSES.map(s => <button key={s} onClick={() => setStatus(s)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${status === s ? "bg-brand-800 text-white" : "border bg-white text-slate-600"}`}>{s || "All"}</button>)}
      </div>
      {q.data?.length === 0 && <Empty title="No CAPs yet">Create one when a supplier needs to fix data quality or lower its footprint.</Empty>}
      {!!q.data?.length && <Card>
          <table className="w-full text-left text-sm">
            <thead className="tbl-head"><tr><th className="pb-2">Title</th><th>Supplier</th><th>Type</th><th>Status</th><th>Actions</th><th>Due</th></tr></thead>
            <tbody>
              {q.data.map(c => <tr key={c.id} className="border-t border-slate-100">
                  <td className="py-2"><Link className="font-medium text-brand-700 hover:underline" to={`/supplier-assessment/pcf/caps/${c.id}`}>{c.title}</Link><div className="text-xs text-slate-500">{c.item_name}</div></td>
                  <td>{c.supplier_name}</td>
                  <td><Badge tone={SEV_TONE[c.severity]}>{KIND_NAME[c.kind]}</Badge></td>
                  <td><Badge tone={CAP_TONE[c.status]}>{c.status}</Badge></td>
                  <td className="tabular-nums">{c.actions_done}/{c.actions_total}</td>
                  <td className={c.overdue ? "font-medium text-red-600" : "text-slate-600"}>{fmtDate(c.due_date)}{c.overdue && " · overdue"}</td>
                </tr>)}
            </tbody>
          </table>
        </Card>}
      {modal && <NewCap preset={modal.preset} onClose={() => setModal(null)} />}
    </>;
}
export function CapDetail() {
  const {
    id = ""
  } = useParams();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["cap", id],
    queryFn: () => api.get(`/customer/caps/${id}`)
  });
  const [comment, setComment] = useState("");
  const move = useMutation({
    mutationFn: path => api.post(`/customer/caps/${id}/${path}`, {
      comment
    }),
    onSuccess: () => {
      setComment("");
      qc.invalidateQueries({
        queryKey: ["cap", id]
      });
      qc.invalidateQueries({
        queryKey: ["caps"]
      });
      qc.invalidateQueries({
        queryKey: ["dashboard"]
      });
    }
  });
  const c = q.data;
  if (!c) return <div className="text-slate-500">{q.error ? <ErrorNote error={q.error} /> : "Loading..."}</div>;
  const plan = c.plan || {
    root_cause: "",
    actions: []
  };
  const delta = c.baseline_kg && c.result_kg != null ? (c.result_kg / c.baseline_kg - 1) * 100 : null;
  return <>
      <Link to="/supplier-assessment/pcf/suppliers?tab=caps" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={14} /> CAPs</Link>
      <PageHeader icon={<ShieldAlert size={22} />} title={c.title} subtitle={`${c.supplier_name}${c.item_name ? " · " + c.item_name : ""} · due ${c.due_date ? fmtDate(c.due_date) : "not set"}${c.overdue ? " · overdue" : ""}`} right={<Badge tone={CAP_TONE[c.status]}>{c.status}</Badge>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card title="Finding and target">
            <p className="whitespace-pre-wrap text-sm">{c.finding || "–"}</p>
            <div className="mt-3 text-sm"><b>Target:</b> {c.target_text || "–"}</div>
            {(c.baseline_kg != null || c.result_kg != null) && <div className="mt-3 flex gap-6 text-sm">
                <div>Before: <b>{fmt(c.baseline_kg)}</b> kg CO₂e</div>
                <div>After: <b>{fmt(c.result_kg)}</b> kg CO₂e{delta != null && <Badge tone={delta <= 0 ? "green" : "red"}>{delta > 0 ? "+" : ""}{delta.toFixed(0)}%</Badge>}</div>
              </div>}
          </Card>
          <Card title="Supplier plan" subtitle={`${c.actions_done} of ${c.actions_total} actions done`}>
            {!plan.root_cause && !plan.actions.length ? <div className="text-sm text-slate-500">The supplier has not written a plan yet.</div> : <>
                <div className="text-sm"><b>Root cause:</b> {plan.root_cause}</div>
                <ul className="mt-3 divide-y divide-slate-100 text-sm">
                  {plan.actions.map(a => <li key={a.id} className="flex items-center gap-3 py-2">
                      <span className={`grid h-5 w-5 place-items-center rounded-full text-xs ${a.done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-400"}`}>{a.done ? "✓" : ""}</span>
                      <div className="flex-1"><div>{a.action}</div><div className="text-xs text-slate-500">{a.owner || "no owner"} · {a.due_date ? fmtDate(a.due_date) : "no date"}</div></div>
                    </li>)}
                </ul>
              </>}
          </Card>
        </div>
        <div className="space-y-4">
          {["Plan submitted", "Verification"].includes(c.status) && <Card title="Your decision" accent="#f59e0b">
              <Textarea rows={3} placeholder="Comment for the supplier" value={comment} onChange={e => setComment(e.target.value)} />
              <div className="mt-3 flex flex-wrap gap-2">
                {c.status === "Plan submitted" ? <>
                    <Button onClick={() => move.mutate("accept-plan")}>Accept plan</Button>
                    <Button variant="outline" disabled={!comment.trim()} onClick={() => move.mutate("reject-plan")}>Send back</Button>
                  </> : <>
                    <Button onClick={() => move.mutate("close")}>Close</Button>
                    <Button variant="outline" disabled={!comment.trim()} onClick={() => move.mutate("reopen")}>Reopen</Button>
                  </>}
              </div>
              <ErrorNote error={move.error} />
            </Card>}
          <Card title="History">
            <ul className="space-y-2 text-sm">
              {[...c.history].reverse().map((h, i) => <li key={i}><div className="font-medium">{h.event}</div><div className="text-xs text-slate-500">{fmtDateTime(h.at)} · {h.by}</div>{h.comment && <div className="text-slate-600">“{h.comment}”</div>}</li>)}
            </ul>
          </Card>
        </div>
      </div>
    </>;
}