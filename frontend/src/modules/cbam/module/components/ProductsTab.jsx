import { Package, Plus, Trash2 } from "lucide-react";
import { Empty } from "../../ui";
import { uid } from "../ids";
import { CnSelect } from "./CnSelect";
import { CARD } from "./InstallationUi";
import { LEDGER_HEAD, LedgerToolbar, useLedger } from "./ledger";

export const PRODUCT_TYPES = {
  raw: "Raw material", intermediate: "Intermediate product", precursor: "Precursor product", final: "Finished product", by_product: "By-product and waste", co_product: "Co-product",
};
const usedIn = (doc, id) => doc.processes.filter((p) => [...(p.inputs ?? []), ...(p.outputs ?? [])].some((io) => io.product_id === id));

function ProductRow({ doc, p, i, set, upd }) {
  const used = usedIn(doc, p.id);
  return (
    <tr className="transition-colors hover:bg-slate-50/60 [&_td]:align-middle" data-testid={`product-row-${i}`}>
      <td className="td pl-7"><input className="input" placeholder="Product name" value={p.name} onChange={(e) => set(p.id, { name: e.target.value })} data-testid={`product-name-${i}`} /></td>
      <td className="td"><CnSelect scrap value={p.cn_code} pinned={doc.cn_codes} onChange={(cn_code) => set(p.id, { cn_code })} testid={`product-cn-${i}`} /></td>
      <td className="td">
        <select className="input" value={p.type} onChange={(e) => set(p.id, { type: e.target.value })} data-testid={`product-type-${i}`}>
          {Object.entries(PRODUCT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </td>
      <td className="td max-w-0 truncate text-sm text-slate-700" title={used.map((pr) => pr.name).join(", ")} data-testid={`product-used-${i}`}>{used.length ? used.map((pr) => pr.name).join(", ") : <span className="text-slate-400">Shown once assigned to a process</span>}</td>
      <td className="td pr-5 text-right"><button className="rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600" aria-label="Delete product" onClick={() => upd({ products: doc.products.filter((x) => x.id !== p.id) })} data-testid={`product-delete-${i}`}><Trash2 size={16} /></button></td>
    </tr>
  );
}

export function ProductsTab({ doc, upd }) {
  const all = doc.products.map((p, i) => ({ p, i }));
  const L = useLedger(all, { search: ({ p }) => `${p.name} ${p.cn_code ?? ""}`, filter: ({ p }) => PRODUCT_TYPES[p.type], sorts: {} });
  const set = (id, patch) => upd({ products: doc.products.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const add = () => { upd({ products: [{ id: uid(), name: "", cn_code: "", type: "final" }, ...doc.products] }); L.setText(""); L.setFilterVal("all"); };
  return (
    <section className={CARD} data-testid="products-card">
      <div className="flex justify-end px-7 pt-5 pb-4">
        <button className="btn-outline shrink-0 rounded-xl px-5 py-2.5" onClick={add} data-testid="add-product-btn"><Plus size={16} />Add product</button>
      </div>
      {!doc.products.length ? (
        <div className="px-7 pb-7"><Empty icon={<Package size={22} />} title="No products yet" body="Add the products first. Then create the processes that use them." /></div>
      ) : (
        <>
          <div className="border-t border-slate-100"><LedgerToolbar L={L} placeholder="Search name or CN code" filterLabel="Type" tid="products" /></div>
          <div><table className="w-full table-fixed">
            <colgroup><col className="w-[24%]" /><col className="w-[22%]" /><col className="w-[16rem]" /><col /><col className="w-16" /></colgroup>
            <thead className={LEDGER_HEAD}><tr className="text-left text-[11px] uppercase tracking-wider text-ink-soft">
              <th className="th pl-7">Product name <span className="text-red-500">*</span></th><th className="th">CN code</th><th className="th">Type</th><th className="th">Used in</th><th className="th" />
            </tr></thead>
            <tbody className="divide-y divide-slate-100">
              {!L.rows.length && <tr><td className="td py-10 text-center text-slate-500" colSpan={5} data-testid="products-no-match">No product matches</td></tr>}
              {L.rows.map(({ p, i }) => <ProductRow key={p.id} doc={doc} p={p} i={i} set={set} upd={upd} />)}
            </tbody>
          </table></div>
        </>
      )}
    </section>
  );
}
