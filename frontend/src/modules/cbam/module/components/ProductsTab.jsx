import { Package, Plus, Trash2 } from "lucide-react";
import { Empty, Field, FormSection } from "../../ui";
import { CnSelect } from "./CnSelect";

export const uid = () => Math.random().toString(16).slice(2, 14);
export const PRODUCT_TYPES = { raw: "Raw product", intermediate: "Intermediate product", final: "Final product" };
export const PRODUCT_SOURCES = { internal: "Came from within installation", supplier: "Came from supplier", other_installation: "Came from different installation" };

export function ProductsTab({ doc, upd }) {
  const set = (id, patch) => upd({ products: doc.products.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  const add = () => upd({ products: [...doc.products, { id: uid(), name: "", cn_code: "", type: "final", source: "internal" }] });
  return (
    <FormSection title="Products" subtitle="List every product of this installation: raw, intermediate and final. Processes use these products as inputs and outputs."
      right={<button className="btn-outline rounded-full" onClick={add} data-testid="add-product-btn"><Plus size={15} />Add product</button>}>
      {!doc.products.length ? (
        <Empty icon={<Package size={22} />} title="No products yet" body="Add the products first. Then create the processes that use them." />
      ) : (
        <div className="space-y-3">
          {doc.products.map((p, i) => (
            <div key={p.id} className="grid grid-cols-[1.2fr_1.6fr_1fr_1.2fr_auto] items-end gap-4 rounded-lg border border-line p-4" data-testid={`product-row-${i}`}>
              <Field label="Product name" required><input className="input" value={p.name} onChange={(e) => set(p.id, { name: e.target.value })} data-testid={`product-name-${i}`} /></Field>
              <Field label="CN code" hint={p.type === "raw" ? "Optional for raw products" : undefined}>
                <CnSelect value={p.cn_code} pinned={doc.cn_codes} onChange={(cn_code) => set(p.id, { cn_code })} testid={`product-cn-${i}`} />
              </Field>
              <Field label="Type"><select className="input" value={p.type} onChange={(e) => set(p.id, { type: e.target.value })} data-testid={`product-type-${i}`}>
                {Object.entries(PRODUCT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="Data source"><select className="input" value={p.source} onChange={(e) => set(p.id, { source: e.target.value })} data-testid={`product-source-${i}`}>
                {Object.entries(PRODUCT_SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <button className="btn-ghost text-red-600" aria-label="Delete product" onClick={() => upd({ products: doc.products.filter((x) => x.id !== p.id) })} data-testid={`product-delete-${i}`}><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </FormSection>
  );
}
