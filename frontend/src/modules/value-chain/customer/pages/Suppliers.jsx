import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, ClipboardCheck, Plus, Search, Truck, Users } from "lucide-react";
import { Fragment, useMemo, useState } from "react";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Kpi, Modal, Select, STATUS_TONE, fmtDateTime } from "../../shared";
import { api } from "../api";
import { History } from "../History";
import { Header } from "./Section";
function AddSupplier({
  onClose
}) {
  const qc = useQueryClient();
  const avail = useQuery({
    queryKey: ["suppliers-available"],
    queryFn: () => api.get("/customer/suppliers/available")
  });
  const [f, setF] = useState({
    relationship_id: "",
    country: "",
    sector: "Manufacturing"
  });
  const m = useMutation({
    mutationFn: () => api.post("/customer/suppliers", f),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["suppliers"]
      });
      qc.invalidateQueries({
        queryKey: ["suppliers-available"]
      });
      onClose();
    }
  });
  const submit = e => {
    e.preventDefault();
    m.mutate();
  };
  return <Modal title="Add supplier" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" data-testid="vc-add-supplier-form">
        <Field label="Supplier" required hint="Suppliers come from Supplier Assessment, so they sign in with their platform account">
          <Select value={f.relationship_id} onChange={e => setF({
          ...f,
          relationship_id: e.target.value
        })} required data-testid="vc-add-supplier-select">
            <option value="">Select a supplier</option>
            {(avail.data || []).map(a => <option key={a.relationship_id} value={a.relationship_id}>{a.name}</option>)}
          </Select>
        </Field>
        {avail.data?.length === 0 && <p className="text-xs text-slate-500">All your suppliers are already added. Invite new suppliers in Supplier Assessment first.</p>}
        <div className="grid grid-cols-2 gap-4">
          <Field label="Country" hint="Used to pick the electricity factor"><Input value={f.country} onChange={e => setF({
            ...f,
            country: e.target.value
          })} /></Field>
          <Field label="Sector"><Input value={f.sector} onChange={e => setF({
            ...f,
            sector: e.target.value
          })} /></Field>
        </div>
        <ErrorNote error={m.error} />
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={m.isPending || !f.relationship_id}>Add supplier</Button></div>
      </form>
    </Modal>;
}
export default function Suppliers() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => api.get("/customer/suppliers")
  });
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState({});
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const refresh = () => {
    qc.invalidateQueries({
      queryKey: ["suppliers"]
    });
    qc.invalidateQueries({
      queryKey: ["outbox"]
    });
  };
  const supStatus = useMutation({
    mutationFn: v => api.post(`/customer/suppliers/${v.id}/status`, {
      status: v.status
    }),
    onSuccess: refresh
  });
  const all = q.data || [];
  const k = useMemo(() => {
    const users = all.flatMap(s => s.users);
    const tasks = all.reduce((n, s) => n + s.tasks.total, 0);
    const done = all.reduce((n, s) => n + s.tasks.approved, 0);
    return {
      suppliers: all.length,
      active: all.filter(s => s.status === "active").length,
      users: users.filter(u => u.status === "active").length,
      invited: 0,
      noUsers: all.filter(s => s.users.length === 0).length,
      tasks,
      done
    };
  }, [all]);
  const rows = all.filter(s => (!status || s.status === status) && (!search || `${s.name} ${s.country} ${s.sector}`.toLowerCase().includes(search.toLowerCase())));
  return <>
      <Header icon={<Truck size={22} />} title="Suppliers & access" subtitle="Suppliers sign in with their platform account" right={<Button onClick={() => setAdding(true)}><Plus size={16} />Add supplier</Button>} />
      <ErrorNote error={supStatus.error} />
      {q.data?.length === 0 && <Empty title="No suppliers yet">Add a supplier from your Supplier Assessment list. Their users can then enter the data.</Empty>}
      {all.length > 0 && <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Suppliers" value={k.suppliers} icon={<Truck size={14} />} hint={`${k.active} active · ${k.suppliers - k.active} disabled`} />
            <Kpi label="Active users" value={k.users} accent="#2563eb" icon={<Users size={14} />} hint={k.noUsers ? `${k.noUsers} supplier(s) have no user yet` : "Every supplier has a user"} />
            <Kpi label="Without users" value={k.noUsers} accent={k.noUsers ? "#d97706" : "#10b981"} icon={<Users size={14} />} hint="No platform user yet" />
            <Kpi label="Tasks approved" value={k.tasks ? Math.round(k.done / k.tasks * 100) : 0} unit="%" accent="#16a34a" icon={<ClipboardCheck size={14} />} hint={`${k.done} of ${k.tasks} tasks`} />
          </div>

          <Card title="Supplier ledger" subtitle={`${rows.length} of ${all.length} suppliers`} right={<div className="flex gap-2">
              <div className="relative"><Search size={14} className="absolute left-2.5 top-3 text-slate-400" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search" className="!w-48 !pl-8" /></div>
              <Select value={status} onChange={e => setStatus(e.target.value)} className="!w-36"><option value="">All statuses</option><option value="active">Active</option><option value="disabled">Disabled</option></Select>
            </div>}>
            <div className="-mx-5 -mb-5 overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="tbl-head"><tr><th className="w-8 pl-5" /><th>Supplier</th><th>Country</th><th>Sector</th><th>Status</th><th>Users</th><th>Tasks approved</th><th className="pr-5 text-right">Actions</th></tr></thead>
                <tbody>
                  {rows.map(s => {
                const isOpen = !!open[s.id];
                const pct = s.tasks.total ? s.tasks.approved / s.tasks.total * 100 : 0;
                return <Fragment key={s.id}>
                        <tr className="border-t border-slate-100 hover:bg-slate-50">
                          <td className="pl-5"><button aria-label="Show users" onClick={() => setOpen({
                        ...open,
                        [s.id]: !isOpen
                      })} className="rounded p-1 text-slate-500 hover:bg-slate-100">{isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button></td>
                          <td className="py-3 font-medium text-slate-900">{s.name}</td>
                          <td>{s.country || <span className="text-slate-400">not set</span>}</td>
                          <td className="text-slate-600">{s.sector}</td>
                          <td><Badge tone={STATUS_TONE[s.status]}>{s.status}</Badge></td>
                          <td className="tabular-nums">{s.users.length}{s.users.some(u => u.status === "invited") && <span className="ml-1 text-xs text-amber-600">({s.users.filter(u => u.status === "invited").length} invited)</span>}</td>
                          <td className="min-w-[130px]">
                            <div className="flex items-center gap-2"><div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{
                            width: `${pct}%`
                          }} /></div><span className="text-xs tabular-nums text-slate-600">{s.tasks.approved}/{s.tasks.total}</span></div>
                          </td>
                          <td className="whitespace-nowrap pr-5 text-right">
                            <Button variant="ghost" onClick={() => supStatus.mutate({
                        id: s.id,
                        status: s.status === "active" ? "disabled" : "active"
                      })}>{s.status === "active" ? "Disable" : "Enable"}</Button>
                          </td>
                        </tr>
                        {isOpen && <tr className="bg-slate-50/70">
                            <td />
                            <td colSpan={7} className="py-3 pr-5">
                              {s.users.length === 0 ? <span className="text-sm text-slate-500">This supplier has no active platform users yet.</span> : <table className="w-full text-sm">
                                  <tbody>
                                    {s.users.map(u => <tr key={u.id} className="border-t border-slate-200 first:border-0">
                                        <td className="py-1.5">{u.email}{u.name && <span className="text-slate-500"> · {u.name}</span>}</td>
                                        <td><Badge tone={STATUS_TONE[u.status]}>{u.status}</Badge></td>
                                      </tr>)}
                                  </tbody>
                                </table>}
                            </td>
                          </tr>}
                      </Fragment>;
              })}
                  {rows.length === 0 && <tr><td colSpan={8} className="py-8 text-center text-slate-400">No supplier matches the filter</td></tr>}
                </tbody>
              </table>
            </div>
          </Card>
          <History prefix="supplier" showTarget title="Supplier and access history" subtitle="Suppliers added, changed, enabled or disabled" />
        </div>}
      {adding && <AddSupplier onClose={() => setAdding(false)} />}
    </>;
}