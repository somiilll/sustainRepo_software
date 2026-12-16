const LINKED = ["intermediate_product", "precursor_product"];

/** Arrows drawn by the system: an intermediate product made by one process and used by another. */
export function productLinks(processes, products) {
  const links = [];
  processes.forEach((to) => (to.inputs ?? []).filter((i) => LINKED.includes(i.type) && i.product_id).forEach((i) => {
    const from = processes.find((p) => p.id !== to.id && (p.outputs ?? []).some((o) => LINKED.includes(o.type) && o.product_id === i.product_id));
    if (from) links.push({ id: `link-${i.id}`, from: from.id, to: to.id, product_id: i.product_id, kind: i.type, label: products.find((p) => p.id === i.product_id)?.name });
  }));
  return links;
}
