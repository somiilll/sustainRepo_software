import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, ClipboardCheck, Search, Send } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, Empty, ErrorNote, Input, PageHeader, STATUS_TONE, Select, fmtDate } from "../../shared";
import { api } from "../api";
const STATUSES = ["", "Assigned", "In progress", "Submitted", "Returned", "Approved"];
const WAITING = ["Assigned", "In progress", "Returned"];
export default function Assignments() {
  const qc = useQueryClient();
  const [status, setStatus] = useState("");
  const [supplier, setSupplier] = useState("");
  const [search, setSearch] = useState("");
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [note, setNote] = useState("");
  const [dueAll, setDueAll] = useState("");
  const refresh = () => ["assignments", "products", "dashboard", "items", "outbox"].forEach(k => qc.invalidateQueries({
    queryKey: [k]
  }));
  const q = useQuery({
    queryKey: ["assignments"],
    queryFn: () => api.get("/customer/assignments")
  });
  const remind = useMutation({
    mutationFn: id => api.post(`/customer/assignments/${id}/remind`),
    onSuccess: r => {
      setNote(`Reminder written to the Outbox (${r.mails} mail).`);
      refresh();
    }
  });
  const remindMany = useMutation({
    mutationFn: async ids => {
      for (const id of ids) await api.post(`/customer/assignments/${id}/remind`);
      return ids.length;
    },
    onSuccess: n => {
      setNote(`${n} reminder(s) written to the Outbox.`);
      refresh();
    }
  });
  const due = useMutation({
    mutationFn: v => api.put(`/customer/assignments/${v.id}/due`, {
      due_date: v.due_date
    }),
    onSuccess: refresh
  });
  const assignAll = useMutation({
    mutationFn: () => api.post("/customer/assign-all", dueAll ? {
      due_date: dueAll
    } : {}),
    onSuccess: r => {
      let n = r.created ? `${r.created} new task(s) sent to suppliers.` : "No new tasks. Every item with shares adding up to 100% already has its tasks.";
      if (r.skipped?.length) n += ` Skipped: ${r.skipped.slice(0, 3).join("; ")}${r.skipped.length > 3 ? ` and ${r.skipped.length - 3} more` : ""}.`;
      setNote(n);
      refresh();
    }
  });
  const all = q.data || [];
  const suppliers = useMemo(() => [...new Set(all.map(a => a.supplier_name))].sort(), [all]);
  const counts = useMemo(() => Object.fromEntries(STATUSES.map(s => [s, s ? all.filter(a => a.status === s).length : all.length])), [all]);
  const overdue = all.filter(a => a.overdue);
  const rows = all.filter(a => (!status || a.status === status) && (!supplier || a.supplier_name === supplier) && (!onlyOverdue || a.overdue) && (!search || `${a.item_name} ${a.part_number} ${a.supplier_name}`.toLowerCase().includes(search.toLowerCase())));
  return <>
      <PageHeader icon={<ClipboardCheck size={22} />} title="Assignments" subtitle="One task per item and supplier" right={<div className="flex items-center gap-2">
          <Input type="date" value={dueAll} onChange={e => setDueAll(e.target.value)} className="!w-40" title="Due date for the new tasks. Empty: the default from Workflow." />
          <Button onClick={() => assignAll.mutate()} disabled={assignAll.isPending}><Send size={16} />Assign to suppliers</Button>
        </div>} />
      <div className="mb-3 flex flex-wrap gap-2">
        {STATUSES.map(s => <button key={s} onClick={() => setStatus(s)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${status === s ? "bg-brand-800 text-white" : "border bg-white text-slate-600 hover:bg-slate-50"}`}>
            {s || "All"} <span className={status === s ? "text-white/70" : "text-slate-400"}>{counts[s] ?? 0}</span>
          </button>)}
      </div>
      {note && <div className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{note}</div>}
      <ErrorNote error={remind.error || remindMany.error || due.error || assignAll.error} />
      {q.data?.length === 0 && <Empty title="No tasks">Set suppliers and shares on a product, then use Assign to suppliers.</Empty>}
      {all.length > 0 && <Card title={`${rows.length} of ${all.length} tasks`} right={<div className="flex flex-wrap items-center justify-end gap-2">
            <div className="relative"><Search size={14} className="absolute left-2.5 top-3 text-slate-400" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Item, part no. or supplier" className="!w-56 !pl-8" /></div>
            <Select value={supplier} onChange={e => setSupplier(e.target.value)} className="!w-48"><option value="">All suppliers</option>{suppliers.map(s => <option key={s}>{s}</option>)}</Select>
            <label className="flex items-center gap-1.5 text-sm text-slate-600"><input type="checkbox" checked={onlyOverdue} onChange={e => setOnlyOverdue(e.target.checked)} />Overdue only ({overdue.length})</label>
            {overdue.length > 0 && <Button variant="outline" disabled={remindMany.isPending} onClick={() => remindMany.mutate(overdue.map(a => a.id))}><BellRing size={15} />Remind all overdue</Button>}
          </div>}>
          <div className="-mx-5 -mb-5 overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="tbl-head"><tr><th className="pl-5">Item</th><th>Supplier</th><th>Status</th><th>Due</th><th className="pr-5" /></tr></thead>
              <tbody>
                {rows.map(a => {
              const open = WAITING.includes(a.status);
              return <tr key={a.id} className="border-t border-slate-100 hover:bg-slate-50">
                      <td className="py-2 pl-5"><div className="font-medium">{a.item_name}</div><div className="text-xs text-slate-500">{a.part_number}</div></td>
                      <td>{a.supplier_name}</td>
                      <td><Badge tone={STATUS_TONE[a.status]}>{a.status}</Badge></td>
                      <td className={a.overdue ? "font-medium text-red-600" : "text-slate-600"}>
                        {open ? <input type="date" value={a.due_date || ""} className="rounded border border-transparent bg-transparent px-1 hover:border-slate-300" onChange={e => e.target.value && due.mutate({
                    id: a.id,
                    due_date: e.target.value
                  })} /> : <span className="px-1">{a.due_date ? fmtDate(a.due_date) : "–"}</span>}
                        {a.overdue && " · overdue"}
                        {a.reminders_sent ? <div className="px-1 text-xs text-slate-400">{a.reminders_sent} reminder(s) sent</div> : null}
                      </td>
                      <td className="space-x-3 whitespace-nowrap pr-5 text-right">
                        {open && <button className="text-xs font-medium text-slate-600 hover:underline" onClick={() => remind.mutate(a.id)}>Remind</button>}
                        {["Submitted", "Approved", "Returned"].includes(a.status) && <Link to={`/supplier-assessment/pcf/review/${a.id}`} className={a.status === "Submitted" ? "rounded-lg bg-brand-800 px-3 py-1 text-xs font-medium text-white" : "text-xs font-medium text-brand-700 hover:underline"}>
                            {a.status === "Submitted" ? "Review" : "View"}
                          </Link>}
                      </td>
                    </tr>;
            })}
                {rows.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-400">No task matches the filters</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>}
    </>;
}