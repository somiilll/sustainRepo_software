export const NODE = { w: 210, h: 64 };

const LINKED = ["intermediate_product", "precursor_product"];

/** Dashed arrows: an intermediate product made by one process and used by another. */
export function productLinks(processes, products) {
  const links = [];
  processes.forEach((to) => (to.inputs ?? []).filter((i) => LINKED.includes(i.type) && i.product_id).forEach((i) => {
    const from = processes.find((p) => p.id !== to.id && (p.outputs ?? []).some((o) => LINKED.includes(o.type) && o.product_id === i.product_id));
    if (from) links.push({ id: `link-${i.id}`, from: from.id, to: to.id, label: products.find((p) => p.id === i.product_id)?.name });
  }));
  return links;
}

/** Start (right side of the source node) and end (left side of the target node) of an arrow. */
export function arrowPath(a, b) {
  if (!a || !b) return null;
  const x1 = a.x + NODE.w, y1 = a.y + NODE.h / 2, x2 = b.x, y2 = b.y + NODE.h / 2, cx = (x1 + x2) / 2;
  return { d: `M${x1},${y1} C${cx},${y1} ${cx},${y2} ${x2 - 6},${y2}`, labelX: cx, labelY: (y1 + y2) / 2 - 6 };
}
