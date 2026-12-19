/** The per-shipment ledger. */
import { shipmentGoods } from "./shipmentGoods";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, Trash2 } from "lucide-react";
import { api, fmt } from "../api";

import { Badge, ErrorNote, Field, FormSection, Loading, statusTone } from "../../ui";

// ---------------------------------------------------------------- shipments
export function ShipmentsTab({ inst, toast }) {
  const qc = useQueryClient();
  const key = ["shipments", inst.id];
  const q = useQuery({ queryKey: key, queryFn: () => api.get(`/installations/${inst.id}/shipments`) });
  const goods = shipmentGoods(inst.processes);
  const blank = { ref: "", date: "", buyer: "", process_id: goods[0]?.process_id ?? "", cn_code: goods[0]?.cn_code ?? "", quantity_t: "" };
  const [f, setF] = useState(blank);
  const [buyer, setBuyer] = useState("");
  const [period, setPeriod] = useState(String(new Date().getFullYear()));
  const add = useMutation({
    mutationFn: () => api.post(`/installations/${inst.id}/shipments`, { ...f, quantity_t: Number(f.quantity_t) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); setF(blank); toast("Shipment added"); },
  });
  const del = useMutation({ mutationFn: (sid) => api.del(`/installations/${inst.id}/shipments/${sid}`), onSuccess: () => qc.invalidateQueries({ queryKey: key }) });
  const rows = q.data ?? [];
  const buyers = [...new Set(rows.map((r) => r.buyer).filter(Boolean))];
  const y = new Date().getFullYear();
  const years = [...new Set([y, ...rows.map((r) => r.year).filter(Boolean)])].sort();
  const exp = (fmtx) => api.download(`/installations/${inst.id}/communication.${fmtx}?buyer=${encodeURIComponent(buyer)}&period=${period}`,
    `CBAM_communication_${buyer || "all"}_${period}.${fmtx}`);
  return (
    <div className="space-y-5">
      <FormSection title="Shipments to EU buyers" subtitle="Each shipment takes its SEE and SEFA from the Emissions Report of the shipment's year. Create the run first.">
        <div className="mb-4 grid items-end gap-3 md:grid-cols-[1fr_1fr_1.4fr_1.2fr_0.8fr_auto]">
          <Field label="Invoice / shipment no." required><input className="input" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></Field>
          <Field label="Date" required><input type="date" className="input" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Buyer (EU importer)" required><input className="input" list="buyers" value={f.buyer} onChange={(e) => setF({ ...f, buyer: e.target.value })} /><datalist id="buyers">{buyers.map((b) => <option key={b} value={b} />)}</datalist></Field>
          <Field label="Product" required><select className="input" value={`${f.process_id}|${f.cn_code}`} onChange={(e) => { const g = goods.find((x) => x.key === e.target.value); setF({ ...f, process_id: g.process_id, cn_code: g.cn_code }); }}>{goods.map((g) => <option key={g.key} value={g.key}>{g.label}</option>)}</select></Field>
          <Field label="Tonnes" required><input type="number" className="input" value={f.quantity_t} onChange={(e) => setF({ ...f, quantity_t: e.target.value })} /></Field>
          <button className="btn-primary" disabled={!f.ref || !f.date || !f.buyer || !f.quantity_t || add.isPending} onClick={() => add.mutate()}><Plus size={15} /> Add</button>
        </div>
        <ErrorNote error={add.error} />
        {q.isLoading ? <Loading /> : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead><tr>{["Shipment", "Date", "Buyer", "CN", "Tonnes", "SEE dir", "SEE ind", "SEE", "SEFA", "Embedded tCO₂e", ""].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.id}>
                  <td className="td font-medium">{r.ref}{r.error && <div className="text-xs font-normal text-red-600" data-testid={`shipment-error-${r.id}`}>{r.error}</div>}</td><td className="td">{fmt.date(r.date)}</td><td className="td">{r.buyer}</td><td className="td">{r.cn_code}</td>
                  <td className="td tabular-nums">{fmt.n(r.quantity_t, 1)}</td><td className="td tabular-nums">{fmt.n(r.see_direct, 3)}</td><td className="td tabular-nums">{fmt.n(r.see_indirect, 3)}</td>
                  <td className="td tabular-nums">{fmt.n(r.see, 3)}</td><td className="td tabular-nums">{fmt.n(r.sefa, 3)}</td><td className="td font-semibold tabular-nums">{fmt.n(r.embedded, 1)}</td>
                  <td className="td"><button className="text-ink-soft hover:text-red-600" onClick={() => del.mutate(r.id)} aria-label={`Delete ${r.ref}`}><Trash2 size={14} /></button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </FormSection>
      <FormSection title="Emissions data communication" subtitle="Per buyer and period, in the layout of the EC communication template. Verification status is included.">
        <div className="grid items-end gap-4 md:grid-cols-[1fr_1fr_auto_auto]">
          <Field label="Buyer"><select className="input" value={buyer} onChange={(e) => setBuyer(e.target.value)}><option value="">All buyers</option>{buyers.map((b) => <option key={b}>{b}</option>)}</select></Field>
          <Field label="Period"><select className="input" value={period} onChange={(e) => setPeriod(e.target.value)}>
            {years.flatMap((yr) => [String(yr), `${yr}-Q1`, `${yr}-Q2`, `${yr}-Q3`, `${yr}-Q4`]).map((x) => <option key={x}>{x}</option>)}</select></Field>
          <button className="btn-outline rounded-full" onClick={() => exp("xlsx")}><Download size={15} /> XLSX</button>
          <button className="btn-outline rounded-full" onClick={() => exp("pdf")}><Download size={15} /> PDF</button>
        </div>
        <p className="mt-3 text-xs text-ink-soft">Status: <Badge tiny tone={statusTone(inst.verification_status)}>{inst.verification_status}</Badge> – share verified values only.</p>
      </FormSection>
    </div>
  );
}
