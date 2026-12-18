import { Num } from "./QuantityFields";

/** A number box capped at 100 with a % sign. */
export function PercentInput({ value, onChange, tid, placeholder = "Carbon" }) {
  return (
    <>
      <Num value={value} onChange={(v) => onChange(v === "" ? "" : Math.min(100, v))} placeholder={placeholder} w="w-28" testid={tid} />
      <span className="text-sm text-slate-400">%</span>
    </>
  );
}
