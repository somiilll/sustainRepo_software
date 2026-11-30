import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Printer } from "lucide-react";
import { useEffect, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button, fmtDate } from "../../shared";
import { api } from "../api";
const fmt = (n, d = 1) => Number(n).toLocaleString(undefined, {
  maximumFractionDigits: d,
  minimumFractionDigits: d
});
const STAGE = {
  materials: "Materials",
  energy: "Energy",
  transport: "Transport",
  packaging: "Packaging",
  waste: "Waste"
};

/** Print-friendly report. "Save as PDF" in the browser's print dialog gives the PDF. */
export default function Report() {
  const [params] = useSearchParams();
  const year = params.get("year") || "";
  const q = useQuery({
    queryKey: ["dashboard", year ? Number(year) : ""],
    queryFn: () => api.get(`/customer/dashboard${year ? `?year=${year}` : ""}`)
  });
  const me = useQuery({
    queryKey: ["me"],
    queryFn: () => api.get("/customer/me")
  });
  const printed = useRef(false);
  useEffect(() => {
    if (q.data && params.get("print") && !printed.current) {
      printed.current = true;
      window.setTimeout(() => window.print(), 400);
    }
  }, [q.data, params]);
  if (!q.data) return <div className="text-slate-500">Loading...</div>;
  const d = q.data;
  const items = d.by_item.slice(0, 10);
  const gapsBySupplier = Object.entries(d.gaps.reduce((a, g) => ({
    ...a,
    [g.supplier]: (a[g.supplier] || 0) + 1
  }), {})).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const company = me.data?.customer_name || me.data?.customer?.name || "";
  return <div className="mx-auto max-w-4xl bg-white text-slate-900 print:max-w-none">
      <div className="mb-6 flex items-center justify-between print:hidden">
        <Link to="/value-chain" className="flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:underline"><ArrowLeft size={15} />Back to Value Chain Footprint</Link>
        <Button onClick={() => window.print()}><Printer size={16} />Print or save as PDF</Button>
      </div>
      <div className="rounded-xl border border-slate-200 p-8 print:border-0 print:p-0">
        <div className="flex items-start justify-between border-b-2 border-brand-800 pb-4">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wider text-brand-700">SustainRepo · Value Chain Footprint report</div>
            <h1 className="mt-1 text-2xl font-bold">Value Chain Footprint: purchased goods</h1>
            <div className="mt-1 text-sm text-slate-600">{company && <>{company} · </>}{year ? `Reporting year ${year}` : "All reporting years"}</div>
          </div>
          <div className="text-right text-xs text-slate-500">Created {fmtDate(new Date().toISOString())}</div>
        </div>

        <div className="mt-6 grid grid-cols-4 gap-3">
          {[["Total footprint", `${fmt(d.scope3_t)} t`, "tCO₂e, approved footprints"], ["Coverage", `${fmt(d.coverage_pct, 0)}%`, "of product lines"], ["Full coverage estimate", `${fmt(d.extrapolated_t)} t`, "if gaps followed the same pattern"], ["Open gaps", String(d.gaps.length), "supplier shares without a footprint"]].map(([l, v, h]) => <div key={l} className="rounded-lg border border-slate-200 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{l}</div>
                <div className="mt-1 text-xl font-bold tabular-nums">{v}</div>
                <div className="text-[11px] text-slate-500">{h}</div>
              </div>)}
        </div>

        <Section title="Products">
          <Table head={["Product", "Year", "Volume", "kg CO₂e / unit", "tCO₂e", "Coverage"]} right={[2, 3, 4, 5]} rows={d.products.map(p => [p.name, p.reporting_year ?? "–", Number(p.volume).toLocaleString(), fmt(p.per_unit_kg, 1), fmt(p.total_t), `${fmt(p.coverage_pct, 0)}%`])} />
        </Section>

        <div className="grid grid-cols-2 gap-6">
          <Section title="Largest items">
            <Table head={["Item", "tCO₂e", "Share"]} right={[1, 2]} rows={items.map(i => [i.name, fmt(i.t), `${fmt(d.scope3_t ? i.t / d.scope3_t * 100 : 0, 1)}%`])} />
          </Section>
          <Section title="Life-cycle stages">
            <Table head={["Stage", "tCO₂e", "Share"]} right={[1, 2]} rows={d.by_stage.map(s => [STAGE[s.stage] || s.stage, fmt(s.t), `${fmt(s.share * 100, 1)}%`])} />
          </Section>
        </div>

        <div className="grid grid-cols-2 gap-6">
          <Section title="Suppliers">
            <Table head={["Supplier", "Country", "tCO₂e", "Share"]} right={[2, 3]} rows={d.by_supplier.slice(0, 10).map(s => [s.name, s.country || "–", fmt(s.t), `${fmt(s.share * 100, 1)}%`])} />
          </Section>
          <Section title="Where data is missing">
            {d.gaps.length === 0 ? <p className="text-sm text-slate-600">No gaps. Every supplier share has an approved footprint.</p> : <Table head={["Supplier", "Open gaps"]} right={[1]} rows={gapsBySupplier.map(([s, n]) => [s, String(n)])} />}
          </Section>
        </div>

        <Section title="Method">
          <p className="text-xs leading-relaxed text-slate-600">
            Each supplier reports a product carbon footprint for the item it supplies, per declared unit, split by life-cycle stage. The footprint is
            counted only after your team has reviewed and approved it. Item footprint = sum over suppliers of (share of supply × approved footprint).
            Product footprint = sum over items of (quantity × item footprint). Total footprint = sum over products of (product footprint × yearly volume).
            Supplier shares without an approved footprint are reported as gaps and are not in the total.
          </p>
        </Section>
      </div>
    </div>;
}
function Section({
  title,
  children
}) {
  return <section className="mt-6 break-inside-avoid">
      <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-brand-800">{title}</h2>
      {children}
    </section>;
}
function Table({
  head,
  rows,
  right = []
}) {
  return <table className="w-full text-left text-xs">
      <thead><tr className="border-b border-slate-300">{head.map((h, i) => <th key={h} className={`py-1.5 font-semibold text-slate-600 ${right.includes(i) ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, j) => <tr key={j} className="border-b border-slate-100">{r.map((c, i) => <td key={i} className={`py-1.5 ${right.includes(i) ? "text-right tabular-nums" : ""}`}>{c}</td>)}</tr>)}
      </tbody>
    </table>;
}