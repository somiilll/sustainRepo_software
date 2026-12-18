import { useMemo, useState } from "react";
import { ChevronDown, Package, Plus, Search, Trash2 } from "lucide-react";
import { Empty } from "../../ui";
import { uid } from "../ids";
import { CnSelect } from "./CnSelect";
import { CARD, CheckList, SidePanel, TYPE_TONE } from "./InstallationUi";

export const PRODUCT_TYPES = {
  raw: "Raw material", intermediate: "Intermediate product", precursor: "Precursor product", final: "Finished product", by_product: "By-product and waste", co_product: "Co-product",
};
const NEEDS_CN = ["intermediate", "precursor", "final"];
const COLS = "grid grid-cols-[1.3fr_1.2fr_1.1fr_1fr_2.5rem] gap-4";

const usedIn = (doc, id) => doc.processes.filter((p) => [...(p.inputs ?? []), ...(p.outputs ?? [])].some((io) => io.product_id === id));

function TypePill({ value, onChange, tid }) {
  const tone = TYPE_TONE[value] ?? TYPE_TONE.raw;
  return (
    <div className="relative inline-block">
      <select className={`appearance-none rounded-full py-2 pl-8 pr-9 text-sm font-medium outline-none ring-1 ${tone.pill}`} value={value} onChange={(e) => onChange(e.target.value)} data-testid={tid}>
        {Object.entries(PRODUCT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      <span className={`pointer-events-none absolute left-3.5 top-1/2 h-2 w-2 -translate-y-1/2 rounded-full ${tone.dot}`} />
      <ChevronDown size={14} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 opacity-60" />
    </div>
  );
}

function TypeSummary({ products }) {
  const counts = Object.keys(PRODUCT_TYPES).map((k) => [k, products.filter((p) => p.type === k).length]).filter(([, n]) => n);
  return (
    <SidePanel title="By type" tid="products-by-type">
      <div className="mb-4 flex h-2.5 overflow-hidden rounded-full bg-slate-100">
        {counts.map(([k, n]) => <span key={k} className={TYPE_TONE[k].bar} style={{ width: `${(n / products.length) * 100}%` }} />)}
      </div>
      <ul className="divide-y divide-slate-100">
        {counts.map(([k, n]) => (
          <li key={k} className="flex items-center gap-3 py-2.5 text-sm text-slate-800" data-testid={`type-count-${k}`}>
            <span className={`h-2.5 w-2.5 rounded-full ${TYPE_TONE[k].dot}`} />{PRODUCT_TYPES[k]}<span className="ml-auto font-semibold">{n}</span>
          </li>
        ))}
        {!counts.length && <li className="py-2 text-sm text-slate-500">No products yet</li>}
      </ul>
    </SidePanel>
  );
}

function ProductRow({ doc, p, i, set, upd }) {
  return (
    <div className={`${COLS} items-center border-b border-slate-100 px-7 py-3 transition-colors last:border-b-0 hover:bg-slate-50/60`} data-testid={`product-row-${i}`}>
      <input className="input" placeholder="Product name" value={p.name} onChange={(e) => set(p.id, { name: e.target.value })} data-testid={`product-name-${i}`} />
      <CnSelect scrap value={p.cn_code} pinned={doc.cn_codes} onChange={(cn_code) => set(p.id, { cn_code })} testid={`product-cn-${i}`} />
      <TypePill value={p.type} onChange={(type) => set(p.id, { type })} tid={`product-type-${i}`} />
      <div className="flex flex-wrap gap-1.5" data-testid={`product-used-${i}`}>
        {usedIn(doc, p.id).map((pr) => <span key={pr.id} className="rounded-md bg-slate-100 px-2.5 py-1 text-xs text-slate-600">{pr.name}</span>)}
      </div>
      <button className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600" aria-label="Delete product" onClick={() => upd({ products: doc.products.filter((x) => x.id !== p.id) })} data-testid={`product-delete-${i}`}><Trash2 size={16} /></button>
    </div>
  );
}

function Filters({ doc, text, setText, kind, setKind }) {
  const chips = [["all", "All"], ...Object.entries(PRODUCT_TYPES).filter(([k]) => doc.products.some((p) => p.type === k))];
  return (
    <div className="flex flex-wrap items-center gap-3 px-7 pb-5">
      <label className="flex w-72 items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm">
        <Search size={16} className="text-slate-400" />
        <input className="w-full bg-transparent outline-none placeholder:text-slate-400" placeholder="Search name or CN code" value={text} onChange={(e) => setText(e.target.value)} data-testid="product-search" />
      </label>
      {chips.map(([k, label]) => {
        const n = k === "all" ? doc.products.length : doc.products.filter((p) => p.type === k).length;
        return (
          <button key={k} type="button" onClick={() => setKind(k)} data-testid={`product-filter-${k}`}
            className={`rounded-full border px-4 py-2 text-sm transition-colors ${kind === k ? "border-emerald-300 bg-emerald-50 font-medium text-emerald-900" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}>
            {label} <span className="ml-1 text-slate-400">{n}</span>
          </button>
        );
      })}
    </div>
  );
}

function productChecks(doc) {
  const noName = doc.products.filter((p) => !p.name.trim()).length;
  const noCn = doc.products.filter((p) => NEEDS_CN.includes(p.type) && !p.cn_code);
  const unused = doc.products.filter((p) => p.name.trim() && !usedIn(doc, p.id).length);
  return [
    { ok: !noName, label: noName ? `${noName} product(s) without a name` : "Every product has a name" },
    { ok: !noCn.length, label: noCn.length ? `${noCn.length} intermediate or final product(s) without a CN code` : "Every intermediate and final product has a CN code", detail: noCn.map((p) => p.name).join(", ") },
    { ok: !unused.length, label: unused.length ? `${unused.length} product(s) not used in a process` : "Every product is used in a process", detail: unused.map((p) => p.name).join(", ") },
  ];
}

export function ProductsTab({ doc, upd }) {
  const [text, setText] = useState("");
  const [kind, setKind] = useState("all");
  const set = (id, patch) => upd({ products: doc.products.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const add = () => { upd({ products: [...doc.products, { id: uid(), name: "", cn_code: "", type: "final" }] }); setText(""); setKind("all"); };
  const q = text.trim().toLowerCase().replace(/\s/g, "");
  const rows = useMemo(() => doc.products.map((p, i) => ({ p, i })).filter(({ p }) => (kind === "all" || p.type === kind)
    && (!q || p.name.toLowerCase().replace(/\s/g, "").includes(q) || (p.cn_code || "").includes(q))), [doc.products, kind, q]);
  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
      <section className={`${CARD} overflow-hidden`} data-testid="products-card">
        <div className="flex items-start justify-between gap-4 p-7 pb-5">
          <div>
            <h3 className="text-2xl font-semibold text-slate-900">Products</h3>
            <p className="mt-1.5 max-w-xl text-[15px] text-slate-500">List every product of this installation: raw, intermediate and final. Processes use these products as inputs and outputs.</p>
          </div>
          <button className="btn-outline shrink-0 rounded-xl px-5 py-2.5" onClick={add} data-testid="add-product-btn"><Plus size={16} />Add product</button>
        </div>
        {!doc.products.length ? (
          <div className="px-7 pb-7"><Empty icon={<Package size={22} />} title="No products yet" body="Add the products first. Then create the processes that use them." /></div>
        ) : (
          <>
            <Filters doc={doc} text={text} setText={setText} kind={kind} setKind={setKind} />
            <div className={`${COLS} border-y border-slate-100 bg-slate-50/70 px-7 py-3.5 text-xs font-semibold uppercase tracking-[0.12em] text-slate-500`}>
              <span>Product name <span className="text-red-500">*</span></span><span>CN code</span><span>Type</span><span>Used in</span><span />
            </div>
            {!rows.length && <p className="px-7 py-10 text-center text-sm text-slate-500" data-testid="products-no-match">No product matches</p>}
            {rows.map(({ p, i }) => <ProductRow key={p.id} doc={doc} p={p} i={i} set={set} upd={upd} />)}
          </>
        )}
      </section>
      <div className="space-y-5">
        <TypeSummary products={doc.products} />
        <SidePanel title="Checks" tid="products-checks"><CheckList checks={productChecks(doc)} tid="products-checklist" /></SidePanel>
      </div>
    </div>
  );
}
