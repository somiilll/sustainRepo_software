/** One choice for each good a shipment can be of: a process may make several goods, each with its own CN code and free allocation. */
export const shipmentGoods = (processes) => processes.flatMap((p) => (p.goods?.length ? p.goods : [{ name: p.name, cn_code: p.cn_code }])
  .map((g) => ({ key: `${p.id}|${g.cn_code}`, process_id: p.id, cn_code: g.cn_code, label: `${p.name} · ${g.name} (${g.cn_code})` }))).filter((g) => g.cn_code);
