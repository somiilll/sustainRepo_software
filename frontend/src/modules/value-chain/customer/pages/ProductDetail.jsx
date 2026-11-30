import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Badge, Button, Card, Empty, ErrorNote, Field, Input, Modal, PageHeader, Select, STATUS_TONE } from "../../shared";
import { api } from "../api";
import { History } from "../History";
import { ProductForm } from "./Products";
const UNITS = ["piece", "kg", "m", "m2", "L", "set"];
function AddLine({
  pid,
  onClose
}) {
  const qc = useQueryClient();
  const items = useQuery({
    queryKey: ["items"],
    queryFn: () => api.get("/customer/items")
  });
  const [existing, setExisting] = useState("");
  const [it, setIt] = useState({
    name: "",
    part_number: "",
    declared_unit: "piece",
    unit_mass_kg: ""
  });
  const [qty, setQty] = useState("1");
  const [pos, setPos] = useState("");
  const m = useMutation({
    mutationFn: () => api.post(`/customer/products/${pid}/lines`, {
      qty: Number(qty),
      position: pos,
      ...(existing ? {
        item_id: existing
      } : {
        new_item: {
          ...it,
          unit_mass_kg: it.unit_mass_kg ? Number(it.unit_mass_kg) : null
        }
      })
    }),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["product", pid]
      });
      qc.invalidateQueries({
        queryKey: ["items"]
      });
      qc.invalidateQueries({
        queryKey: ["products"]
      });
      onClose();
    }
  });
  const submit = e => {
    e.preventDefault();
    m.mutate();
  };
  return <Modal title="Add item to product" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {!!items.data?.length && <Field label="Use an item you already have" hint="The same item can be used again, also in other products. Its suppliers stay the same.">
            <Select value={existing} onChange={e => setExisting(e.target.value)}>
              <option value="">- create a new item -</option>
              {items.data.map(i => <option key={i.id} value={i.id}>{i.name} {i.part_number && `(${i.part_number})`}</option>)}
            </Select>
          </Field>}
        {!existing && <>
            <Field label="Item name" required><Input value={it.name} onChange={e => setIt({
            ...it,
            name: e.target.value
          })} required autoFocus placeholder="e.g. Windshield" /></Field>
            <div className="grid grid-cols-3 gap-4">
              <Field label="Part number"><Input value={it.part_number} onChange={e => setIt({
              ...it,
              part_number: e.target.value
            })} /></Field>
              <Field label="Measured per"><Select value={it.declared_unit} onChange={e => setIt({
              ...it,
              declared_unit: e.target.value
            })}>{UNITS.map(u => <option key={u}>{u}</option>)}</Select></Field>
              <Field label="Weight (kg)" hint="Optional"><Input type="number" step="any" min="0" value={it.unit_mass_kg} onChange={e => setIt({
              ...it,
              unit_mass_kg: e.target.value
            })} /></Field>
            </div>
          </>}
        <div className="grid grid-cols-2 gap-4">
          <Field label="How many in one product" required hint="4 for four wheels"><Input type="number" step="any" min="0" value={qty} onChange={e => setQty(e.target.value)} required /></Field>
          <Field label="Position (optional)"><Input value={pos} onChange={e => setPos(e.target.value)} placeholder="front, rear..." /></Field>
        </div>
        <ErrorNote error={m.error} />
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={m.isPending}>Add item</Button></div>
      </form>
    </Modal>;
}
function SplitModal({
  item,
  onClose,
  pid
}) {
  const qc = useQueryClient();
  const sups = useQuery({
    queryKey: ["suppliers"],
    queryFn: () => api.get("/customer/suppliers")
  });
  const [mode, setMode] = useState(item.alloc.mode);
  const settings = useQuery({
    queryKey: ["settings"],
    queryFn: () => api.get("/customer/settings")
  });
  const cur = settings.data?.currency || "EUR";
  const [rows, setRows] = useState(item.allocations.map(a => ({
    supplier_id: a.supplier_id,
    share_pct: a.share_pct != null ? String(+a.share_pct.toFixed(4)) : "",
    yearly_qty: a.yearly_qty != null ? String(a.yearly_qty) : "",
    price: a.price != null ? String(a.price) : ""
  })));
  const chosen = new Set(rows.map(r => r.supplier_id));
  const total = mode === "share" ? rows.reduce((s, r) => s + (Number(r.share_pct) || 0), 0) : rows.reduce((s, r) => s + (Number(r.yearly_qty) || 0), 0);
  const ok = mode === "share" ? Math.abs(total - 100) < 0.01 : total > 0;
  const m = useMutation({
    mutationFn: () => api.put(`/customer/items/${item.id}/allocations`, {
      mode,
      rows: rows.map(r => ({
        supplier_id: r.supplier_id,
        price: r.price === "" ? null : Number(r.price),
        ...(mode === "share" ? {
          share_pct: Number(r.share_pct) || 0
        } : {
          yearly_qty: Number(r.yearly_qty) || 0
        })
      }))
    }),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["product", pid]
      });
      qc.invalidateQueries({
        queryKey: ["items"]
      });
      onClose();
    }
  });
  const free = sups.data?.filter(s => !chosen.has(s.id) && s.status === "active") ?? [];
  const setRow = (i, patch) => setRows(rows.map((r, j) => j === i ? {
    ...r,
    ...patch
  } : r));
  return <Modal wide title={`Suppliers of "${item.name}"`} onClose={onClose}>
      <div className="flex gap-2">
        {["share", "quantity"].map(k => <button key={k} onClick={() => setMode(k)} className={`rounded-full px-4 py-1.5 text-sm font-medium ${mode === k ? "bg-brand-800 text-white" : "border bg-white text-slate-600"}`}>
            {k === "share" ? "Share in %" : "Yearly quantity"}
          </button>)}
      </div>
      {mode === "quantity" && <p className="text-xs text-slate-500">Enter how many pieces you buy from each supplier per year. The % is worked out for you.</p>}
      <p className="text-xs text-slate-500">Price per {item.declared_unit || "piece"} is optional. It lets the sourcing simulator show the cost of each change. Suppliers never see it.</p>
      <div className="space-y-2">
        {rows.map((r, i) => {
        const s = sups.data?.find(x => x.id === r.supplier_id);
        const pct = mode === "quantity" && total ? (Number(r.yearly_qty) || 0) / total * 100 : null;
        return <div key={r.supplier_id} className="flex items-center gap-3 rounded-lg bg-white p-2 shadow-card">
              <div className="flex-1 text-sm font-medium">{s?.name ?? "?"}<div className="text-xs font-normal text-slate-500">{s?.country}</div></div>
              {mode === "share" ? <div className="flex items-center gap-1"><Input className="w-24 text-right" type="number" min="0" max="100" step="any" value={r.share_pct} onChange={e => setRow(i, {
              share_pct: e.target.value
            })} />%</div> : <div className="flex items-center gap-2"><Input className="w-28 text-right" type="number" min="0" step="any" value={r.yearly_qty} onChange={e => setRow(i, {
              yearly_qty: e.target.value
            })} /><span className="w-14 text-xs text-slate-500">{pct != null ? `${pct.toFixed(1)} %` : ""}</span></div>}
              <div className="flex items-center gap-1" title={`Purchase price per ${item.declared_unit || "piece"}`}>
                <span className="text-xs text-slate-500">{cur}</span>
                <Input className="!w-28 text-right" type="number" min="0" step="any" placeholder="price" value={r.price} onChange={e => setRow(i, {
              price: e.target.value
            })} />
                <span className="whitespace-nowrap text-xs text-slate-500">/ {item.declared_unit || "piece"}</span>
              </div>
              <Button variant="ghost" aria-label="Remove supplier" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 size={16} /></Button>
            </div>;
      })}
      </div>
      {free.length > 0 ? <Select value="" onChange={e => e.target.value && setRows([...rows, {
      supplier_id: e.target.value,
      share_pct: rows.length ? "" : "100",
      yearly_qty: "",
      price: ""
    }])}>
          <option value="">+ add a supplier...</option>
          {free.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select> : rows.length === 0 && <p className="text-sm text-amber-700">No supplier yet. Add suppliers under "Suppliers & access" first.</p>}
      <div className={`rounded-lg px-3 py-2 text-sm font-medium ${ok ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
        {mode === "share" ? `Total ${+total.toFixed(2)}% ${ok ? "- complete" : "- must be 100%"}` : `Total ${total.toLocaleString()} pieces per year`}
      </div>
      <ErrorNote error={m.error} />
      <div className="flex justify-end gap-2"><Button variant="outline" onClick={onClose}>Cancel</Button><Button disabled={m.isPending || !ok} onClick={() => m.mutate()}>Save split</Button></div>
    </Modal>;
}
export default function ProductDetail() {
  const {
    id = ""
  } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["product", id],
    queryFn: () => api.get(`/customer/products/${id}`)
  });
  const [modal, setModal] = useState("");
  const [split, setSplit] = useState(null);
  const [due, setDue] = useState("");
  const [msg, setMsg] = useState(null);
  const refresh = () => {
    qc.invalidateQueries({
      queryKey: ["product", id]
    });
    qc.invalidateQueries({
      queryKey: ["items"]
    });
    qc.invalidateQueries({
      queryKey: ["assignments"]
    });
    qc.invalidateQueries({
      queryKey: ["products"]
    });
  };
  const assign = useMutation({
    mutationFn: () => api.post(`/customer/products/${id}/assign`, due ? {
      due_date: due
    } : {}),
    onSuccess: r => {
      setMsg(r);
      refresh();
    }
  });
  const del = useMutation({
    mutationFn: () => api.del(`/customer/products/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({
        queryKey: ["products"]
      });
      nav("/supplier-assessment/pcf/products");
    }
  });
  const rmLine = useMutation({
    mutationFn: lid => api.del(`/customer/products/${id}/lines/${lid}`),
    onSuccess: refresh
  });
  const setQty = useMutation({
    mutationFn: v => api.put(`/customer/products/${id}/lines/${v.lid}`, {
      qty: v.qty
    }),
    onSuccess: refresh
  });
  if (q.error) return <Empty title="Product not found"><Link className="underline" to="/supplier-assessment/pcf/products">Back to products</Link></Empty>;
  if (!q.data) return <p className="text-slate-500">Loading...</p>;
  const p = q.data;
  const toAssign = p.lines.filter(l => l.item.alloc.complete && l.item.allocations.some(a => !a.assignment)).length;
  return <>
      <Link to="/supplier-assessment/pcf/products" className="mb-2 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft size={14} />Products</Link>
      <PageHeader title={p.name} subtitle={`${p.code || "no code"} · ${p.reporting_year} · ${Number(p.volume).toLocaleString()} ${p.unit} per year`} right={<>
          <Button variant="outline" onClick={() => setModal("edit")}><Pencil size={16} />Edit</Button>
          <Button variant="danger" onClick={() => window.confirm(`Delete "${p.name}"? The items stay in the catalogue.`) && del.mutate()}><Trash2 size={16} />Delete</Button>
        </>} />
      <ErrorNote error={assign.error || del.error || rmLine.error || setQty.error} />
      <Card title="Items" subtitle="Click the supplier column to set who delivers the item and in which share" right={<Button onClick={() => setModal("line")}><Plus size={16} />Add item</Button>}>
        {p.lines.length === 0 ? <Empty title="No items yet">Add the parts this product is made of.</Empty> : <table className="w-full text-left text-sm">
            <thead className="tbl-head"><tr><th className="pb-2">Item</th><th>Per product</th><th>Suppliers</th><th>Tasks</th><th /></tr></thead>
            <tbody>
              {p.lines.map(l => <tr key={l.id} className="border-t border-slate-100 align-top">
                  <td className="py-3 pr-3"><div className="font-medium">{l.item.name}</div><div className="text-xs text-slate-500">{l.item.part_number || "no part number"} · per {l.item.declared_unit}{l.position && ` · ${l.position}`}</div></td>
                  <td className="pr-3"><input className="w-16 rounded border border-slate-300 px-2 py-1 text-right" type="number" min="0" step="any" defaultValue={l.qty} onBlur={e => Number(e.target.value) > 0 && Number(e.target.value) !== l.qty && setQty.mutate({
                lid: l.id,
                qty: Number(e.target.value)
              })} /></td>
                  <td className="pr-3">
                    <button className="text-left" onClick={() => setSplit(l.item)}>
                      {l.item.allocations.length === 0 ? <Badge tone="amber">Set suppliers</Badge> : <div className="space-y-0.5">
                          {l.item.allocations.map(a => <div key={a.id} className="text-xs">{a.supplier_name} <b>{+a.share_pct.toFixed(1)}%</b></div>)}
                          {!l.item.alloc.complete && <Badge tone="amber">{l.item.alloc.total_pct}% - not 100</Badge>}
                        </div>}
                    </button>
                  </td>
                  <td className="pr-3">{l.item.allocations.map(a => a.assignment ? <div key={a.id}><Badge tone={STATUS_TONE[a.assignment.status]}>{a.assignment.status}</Badge></div> : null)}</td>
                  <td className="text-right"><Button variant="ghost" aria-label="Remove from product" onClick={() => rmLine.mutate(l.id)}><Trash2 size={16} /></Button></td>
                </tr>)}
            </tbody>
          </table>}
      </Card>
      <Card className="mt-6" title="Send to suppliers" subtitle={toAssign ? `${toAssign} item(s) are ready: shares add up to 100% and no task exists yet.` : "Nothing waiting. Set suppliers with shares adding up to 100% first."}>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Due date" hint="Empty = default from workflow settings"><Input type="date" value={due} onChange={e => setDue(e.target.value)} /></Field>
          <Button disabled={!toAssign || assign.isPending} onClick={() => assign.mutate()}><Send size={16} />Assign to suppliers</Button>
        </div>
        {msg && <div className="mt-3 text-sm"><b>{msg.created}</b> task(s) created. {msg.skipped.map(s => <div key={s} className="text-amber-700">{s}</div>)}</div>}
      </Card>
      <History className="mt-6" targets={[p.id, ...p.lines.map(l => l.id), ...p.lines.map(l => l.item.id), ...p.lines.flatMap(l => l.item.allocations.map(a => a.assignment?.id).filter(Boolean))]} showTarget subtitle="This product, its items, supplier splits, prices and tasks" />
      {modal === "line" && <AddLine pid={id} onClose={() => setModal("")} />}
      {modal === "edit" && <ProductForm initial={p} onClose={() => setModal("")} />}
      {split && <SplitModal item={split} pid={id} onClose={() => setSplit(null)} />}
    </>;
}