import { fmt } from "../api";
import { ghgQuantity } from "./ghgQuantityUtils";

/** Offers the quantity of the facility's GHG records, taken for this process's allocation share. */
export function UseGhgQuantity({ group, pct, units, current, density, onUse, tid }) {
  if (!group?.records.length) return null;
  const res = ghgQuantity({ records: group.records, units, current, density });
  if (res.reason) return <span className="text-xs text-amber-600" data-testid={`${tid}-ghg-quantity-note`}>{res.reason}</span>;
  if (!Number(pct)) return <span className="text-xs text-ink-soft" data-testid={`${tid}-ghg-quantity-note`}>Enter the allocation % in Configure data to use the GHG Data quantity.</span>;
  const quantity = Number(((res.quantity * pct) / 100).toFixed(6));
  return (
    <button type="button" className="rounded-lg border border-brand px-2.5 py-1 text-xs font-medium text-brand transition-colors hover:bg-mint" data-testid={`${tid}-use-ghg`}
      onClick={() => onUse({ quantity, unit: res.unit, quantity_source: "ghg" })}>
      Use GHG Data: {fmt.n(quantity, 2)} {res.unit}
    </button>
  );
}
