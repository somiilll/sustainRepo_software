/** Installation tabs: verification / assurance and the per-shipment ledger. */
import { shipmentGoods } from "./shipmentGoods";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, Link2, Mail, Plus, Save, Trash2, XCircle } from "lucide-react";
import { api, fmt } from "../api";

import { Badge, ErrorNote, Field, FormSection, Loading, statusTone } from "../../ui";

export function VerificationTab({ instId, onChanged, toast }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["verification", instId], queryFn: () => api.get(`/installations/${instId}/verification`) });
  const [v, setV] = useState(null);
  const [invite, setInvite] = useState({ email: "", name: "" });
  const [link, setLink] = useState(null);
  useEffect(() => { if (q.data) setV(q.data); }, [q.data]);
  const save = useMutation({
    mutationFn: () => api.put(`/installations/${instId}/verification`, v),
    onSuccess: (r) => { qc.setQueryData(["verification", instId], r); onChanged(); toast("Verification details saved"); },
  });
  const inv = useMutation({
    mutationFn: () => api.post(`/installations/${instId}/verification/invite`, invite),
    onSuccess: (r) => { setLink(r.link); qc.invalidateQueries({ queryKey: ["verification", instId] }); onChanged(); toast("Verifier invited – link ready to share"); },
  });
  if (q.isLoading || !v) return <Loading />;
  const set = (p) => setV({ ...v, ...p });
  const site = v.site_visit ?? {};
  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]">
        <FormSection title="Verifier & assurance" subtitle="Third-party verification by an accredited verifier (Impl. Reg. 2025/2546)"
          right={<button className="btn-primary" disabled={save.isPending} onClick={() => save.mutate()}><Save size={15} /> Save</button>}>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Verification body"><input className="input" value={v.verifier_body ?? ""} onChange={(e) => set({ verifier_body: e.target.value })} /></Field>
            <Field label="Accreditation number"><input className="input" value={v.accreditation_no ?? ""} onChange={(e) => set({ accreditation_no: e.target.value })} /></Field>
            <Field label="Accreditation valid until" hint="Accreditation lasts up to 5 years"><input type="date" className="input" value={v.accreditation_expiry ?? ""} onChange={(e) => set({ accreditation_expiry: e.target.value })} /></Field>
            <Field label="Report language"><select className="input" value={v.report_language ?? "English"} onChange={(e) => set({ report_language: e.target.value })}>{["English", "Other"].map((x) => <option key={x}>{x}</option>)}</select></Field>
            <Field label="Lead auditor"><input className="input" value={v.lead_auditor ?? ""} onChange={(e) => set({ lead_auditor: e.target.value })} /></Field>
            <Field label="Consecutive verifications by this lead auditor" hint="Max 5, then a 3-year break"><input type="number" min={0} className="input" value={v.lead_auditor_consecutive ?? 0} onChange={(e) => set({ lead_auditor_consecutive: +e.target.value })} /></Field>
            <Field label="Independent reviewer" hint="Must not be the lead auditor"><input className="input" value={v.independent_reviewer ?? ""} onChange={(e) => set({ independent_reviewer: e.target.value })} /></Field>
            <Field label="First verification of this installation?"><select className="input" value={v.first_year ? "yes" : "no"} onChange={(e) => set({ first_year: e.target.value === "yes" })}><option value="yes">Yes</option><option value="no">No</option></select></Field>
            <Field label="Site visit"><select className="input" value={site.type ?? "physical"} onChange={(e) => set({ site_visit: { ...site, type: e.target.value  } })}>
              <option value="physical">Physical</option><option value="virtual">Virtual</option><option value="waived">Waived</option></select></Field>
            <Field label="Site visit date"><input type="date" className="input" value={site.date ?? ""} onChange={(e) => set({ site_visit: { ...site, date: e.target.value } })} /></Field>
            {site.type && site.type !== "physical" && (
              <div className="md:col-span-2"><Field label="Condition relied on" hint="Virtual visits or waivers are only allowed under specific conditions – state which one"><input className="input" value={site.condition ?? ""} onChange={(e) => set({ site_visit: { ...site, condition: e.target.value } })} /></Field></div>
            )}
          </div>
          <ErrorNote error={save.error} />
        </FormSection>
        <FormSection title="Checks" subtitle={`Status: ${v.status}`}>
          <ul className="space-y-2.5">
            {v.checks.map((c) => (
              <li key={c.item} className="flex gap-2 text-[13px]">
                {c.ok ? <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-green-600" /> : <XCircle size={16} className="mt-0.5 shrink-0 text-red-600" />}
                <span><span className="font-medium">{c.item}</span><span className="block text-xs text-ink-soft">{c.detail}</span></span>
              </li>
            ))}
          </ul>
        </FormSection>
      </div>
      <FormSection title="Invite the verifier" subtitle="They get a read-only link to the report, calculation trace and evidence, and submit their opinion there.">
        <div className="grid items-end gap-4 md:grid-cols-[1fr_1fr_auto]">
          <Field label="Verifier e-mail" required icon={<Mail size={15} />}><input className="input" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} /></Field>
          <Field label="Verification body"><input className="input" value={invite.name} onChange={(e) => setInvite({ ...invite, name: e.target.value })} /></Field>
          <button className="btn-primary" disabled={!invite.email || inv.isPending} onClick={() => inv.mutate()}><Link2 size={15} /> Create invite</button>
        </div>
        <ErrorNote error={inv.error} />
        {link && <p className="mt-3 break-all rounded-lg bg-mint/60 p-3 text-sm">Share this link: <a className="font-medium text-brand underline" href={link} target="_blank" rel="noreferrer">{link}</a></p>}
        {v.opinion && (
          <div className="mt-4 rounded-lg border border-line p-4 text-sm">
            <div className="flex items-center gap-2"><b>Verifier opinion:</b> <Badge tone={v.opinion.opinion === "negative" ? "red" : "green"}>{v.opinion.opinion.replace(/_/g, " ")}</Badge></div>
            {v.opinion.comments && <p className="mt-1 text-ink-soft">{v.opinion.comments}</p>}
            {v.materiality.map((m) => <div key={m.cn_code} className="mt-1 text-xs">{m.cn_code}: SEE {fmt.pct(m.see_rel)} · SEFA {fmt.pct(m.sefa_rel)} {m.material ? <Badge tiny tone="red">material</Badge> : <Badge tiny tone="green">below 5%</Badge>}</div>)}
          </div>
        )}
      </FormSection>
    </div>
  );
}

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
      <FormSection title="Shipments to EU buyers" subtitle="Each shipment takes its SEE and SEFA from the CBAM Run of the shipment's year. Create the run first.">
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
