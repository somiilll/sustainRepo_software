import { fmt } from "../api";

const HEADS = ["Good", "CN code", "Tonnes", "SEE (tCO₂e/t)", "Benchmark", "SEFA (tCO₂e/t)", "Net / t"];

/** A process that makes several goods: they share one SEE, and each has the free allocation of its own CN code (Guidance 5d, Tables 4-5 and 4-6). */
export function GoodsTable({ goods, see }) {
  if ((goods?.length ?? 0) < 2) return null;
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm" data-testid="results-goods">
      <div className="border-b border-slate-100 px-5 py-3.5">
        <h4 className="text-sm font-semibold text-emerald-950">Goods of this process</h4>
        <p className="text-xs text-stone-500">All goods share the same SEE. Free allocation follows the benchmark of each CN code.</p>
      </div>
      <table className="w-full text-left">
        <thead className="bg-stone-50/80"><tr>{HEADS.map((h) => <th key={h} className="px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-stone-500">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-100">
          {goods.map((g) => (
            <tr key={g.cn_code} data-testid={`results-good-${g.cn_code}`}>
              <td className="px-5 py-3 text-sm font-semibold text-emerald-950">{g.name}</td>
              <td className="px-5 py-3 text-sm text-stone-600">{g.cn_code}</td>
              <td className="px-5 py-3 text-sm tabular-nums">{fmt.n(g.quantity, 0)}</td>
              <td className="px-5 py-3 text-sm tabular-nums">{fmt.n(see, 3)}</td>
              <td className="px-5 py-3 text-sm tabular-nums">{fmt.n(g.bm_a, 3)}</td>
              <td className="px-5 py-3 text-sm font-semibold tabular-nums">{fmt.n(g.sefa, 3)}</td>
              <td className="px-5 py-3 text-sm tabular-nums">{fmt.n(g.net_per_t, 3)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
