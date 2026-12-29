import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { goodsRows, processRows, totals } from "./components/resultsOverviewUtils";

/** The emissions reports of one reporting year, each with the goods that leave its route. */
export function useRunRows(year) {
  const q = useQuery({ queryKey: ["runs-dashboard"], queryFn: () => api.get("/runs-dashboard") });
  const runs = (q.data ?? []).filter((r) => String(r.reporting_year) === String(year)).map((run) => {
    const procs = processRows(run.results), goods = goodsRows(run).map((g) => ({
      ...g, runId: run.id, run: run.route_name || run.name, installation: run.name, country: run.country || "–", iso: run.iso_num,
      direct: g.quantity * g.seeDirect, indirect: g.quantity * g.seeIndirect,
    }));
    return { run, procs, goods, t: totals(procs, goods) };
  });
  return { q, runs, goods: runs.flatMap((r) => r.goods) };
}

/** Sum rows by a key, adding up tonnes and emissions and weighting SEE by tonnes. */
export function groupGoods(goods, keyOf) {
  const map = new Map();
  goods.forEach((g) => {
    const k = keyOf(g);
    const a = map.get(k) ?? { key: k, quantity: 0, direct: 0, indirect: 0, sefaT: 0, netT: 0, names: new Set() };
    a.quantity += g.quantity; a.direct += g.direct; a.indirect += g.indirect; a.sefaT += g.quantity * g.sefa; a.netT += g.quantity * Math.max(g.net, 0); a.names.add(g.name);
    map.set(k, a);
  });
  return [...map.values()].map((a) => ({ ...a, names: [...a.names].join(", "), embedded: a.direct + a.indirect, seeDirect: a.quantity ? a.direct / a.quantity : 0,
    seeIndirect: a.quantity ? a.indirect / a.quantity : 0, see: a.quantity ? (a.direct + a.indirect) / a.quantity : 0, sefa: a.quantity ? a.sefaT / a.quantity : 0 }))
    .sort((x, y) => y.embedded - x.embedded);
}
