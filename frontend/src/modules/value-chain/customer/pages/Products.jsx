import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, Plus } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button, Card, Empty, ErrorNote, Field, Input, Modal, PageHeader } from "../../shared";
import { api } from "../api";
export function ProductForm({
  initial,
  onClose
}) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [f, setF] = useState({
    name: initial?.name ?? "",
    code: initial?.code ?? "",
    reporting_year: initial?.reporting_year ?? new Date().getFullYear(),
    volume: initial?.volume ?? "",
    unit: initial?.unit ?? "pcs"
  });
  const m = useMutation({
    mutationFn: () => {
      const body = {
        ...f,
        reporting_year: Number(f.reporting_year),
        volume: Number(f.volume)
      };
      return initial ? api.put(`/customer/products/${initial.id}`, body) : api.post("/customer/products", body);
    },
    onSuccess: r => {
      qc.invalidateQueries({
        queryKey: ["products"]
      });
      qc.invalidateQueries({
        queryKey: ["product", initial?.id]
      });
      onClose();
      if (!initial) nav(`/supplier-assessment/pcf/products/${r.id}`);
    }
  });
  const submit = e => {
    e.preventDefault();
    m.mutate();
  };
  return <Modal title={initial ? "Edit product" : "New product"} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Product name" required><Input value={f.name} onChange={e => setF({
          ...f,
          name: e.target.value
        })} required autoFocus placeholder="e.g. Car model X" /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Product code"><Input value={f.code} onChange={e => setF({
            ...f,
            code: e.target.value
          })} /></Field>
          <Field label="Reporting year" required><Input type="number" value={f.reporting_year} onChange={e => setF({
            ...f,
            reporting_year: e.target.value
          })} required /></Field>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Units made per year" required hint="Total emissions = emissions per unit × this number"><Input type="number" min="0" step="any" value={f.volume} onChange={e => setF({
            ...f,
            volume: e.target.value
          })} required /></Field>
          <Field label="Unit"><Input value={f.unit} onChange={e => setF({
            ...f,
            unit: e.target.value
          })} /></Field>
        </div>
        <ErrorNote error={m.error} />
        <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="submit" disabled={m.isPending}>{initial ? "Save" : "Create product"}</Button></div>
      </form>
    </Modal>;
}
export default function Products() {
  const q = useQuery({
    queryKey: ["products"],
    queryFn: () => api.get("/customer/products")
  });
  const [adding, setAdding] = useState(false);
  return <>
      <PageHeader icon={<Package size={22} />} title="Products" subtitle="What you make, the items inside, and who supplies them" right={<Button onClick={() => setAdding(true)}><Plus size={16} />New product</Button>} />
      {q.data?.length === 0 && <Empty title="No products yet">Create a product (for example a car), then add its items and suppliers.</Empty>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {q.data?.map(p => <Link key={p.id} to={`/supplier-assessment/pcf/products/${p.id}`}>
            <Card accent="#10b981" className="transition hover:shadow-md">
              <div className="text-lg font-semibold text-slate-900">{p.name}</div>
              <div className="text-xs text-slate-500">{p.code || "no code"} · {p.reporting_year}</div>
              <div className="mt-3 flex gap-6 text-sm text-slate-700">
                <div><div className="text-xl font-bold">{p.item_count}</div><div className="text-xs text-slate-500">items</div></div>
                <div><div className="text-xl font-bold">{Number(p.volume).toLocaleString()}</div><div className="text-xs text-slate-500">{p.unit} / year</div></div>
              </div>
            </Card>
          </Link>)}
      </div>
      {adding && <ProductForm onClose={() => setAdding(false)} />}
    </>;
}