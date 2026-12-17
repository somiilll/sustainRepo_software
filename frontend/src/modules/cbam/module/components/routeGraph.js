/** A production route is a graph: nodes are placed processes, links say "this output feeds that input". */
const withProduct = (rows) => (rows ?? []).filter((r) => r.product_id);
const NEEDED = ["intermediate_product", "precursor_product"];
const ENERGY_FLOWS = { waste_gas: "Waste gas", electricity: "Electricity" };
const bought = (i) => (i.sources ?? []).includes("purchased");

/** Waste gas and electricity carry no product, so a link between them is named by the kind of flow. */
export const FLOW_LABELS = Object.fromEntries(Object.entries(ENERGY_FLOWS).map(([type, label]) => [`flow:${type}`, label]));

/** Products a process must get from another process of the route. Bought ones come from outside. */
export const requiredOf = (p) => new Set(withProduct(p.inputs).filter((i) => NEEDED.includes(i.type) && !bought(i)).map((i) => i.product_id));
const flowsIn = (p) => (p.inputs ?? []).filter((i) => i.type === "waste_gas" || (i.type === "electricity" && i.source === "private")).map((i) => `flow:${i.type}`);

export const usesOf = (p) => new Set([...requiredOf(p), ...flowsIn(p)]);
export const makesOf = (p) => new Set([...withProduct(p.outputs).map((o) => o.product_id), ...(p.outputs ?? []).filter((o) => o.type in ENERGY_FLOWS).map((o) => `flow:${o.type}`)]);
const idsOf = (rows, types) => withProduct(rows).filter((r) => types.includes(r.type)).map((r) => r.product_id);

/** A by-product or scrap one process makes that another takes back in as a raw material. It carries no embedded emissions. */
export const recycledOf = (from, to) => idsOf(from.outputs, ["by_product", "co_product"]).filter((id) => idsOf(to.inputs, ["raw_material"]).includes(id));

/** Products that pass embedded emissions from one process to the next. */
export const chainOf = (from, to) => [...makesOf(from)].filter((id) => !(id in FLOW_LABELS) && usesOf(to).has(id));

export const sharedProducts = (from, to) => [...new Set([...[...makesOf(from)].filter((id) => usesOf(to).has(id)), ...recycledOf(from, to)])];

const carriesEmissions = (from, to) => chainOf(from, to).length > 0;
const chainLinks = (route, procOf) => route.links.filter((l) => procOf(l.from) && procOf(l.to) && carriesEmissions(procOf(l.from), procOf(l.to)));

const reaches = (links, start) => {
  const seen = new Set(), todo = [start];
  while (todo.length) {
    const at = todo.pop();
    for (const l of links) if (l.from === at && !seen.has(l.to)) { seen.add(l.to); todo.push(l.to); }
  }
  return seen;
};

/** Add a link if the output really is the other process's input. Returns { route } or { error }. */
export function tryLink(route, procOf, from, to, newId) {
  const a = procOf(from), b = procOf(to);
  if (!a || !b || from === to) return { error: "Choose a different process to connect to." };
  if (route.links.some((l) => l.from === from && l.to === to)) return { error: `${a.name} is already connected to ${b.name}.` };
  if (carriesEmissions(a, b) && reaches(chainLinks(route, procOf), to).has(from)) return { error: `${a.name} → ${b.name} would make a loop of products. Scrap or by-products taken back in as a raw material are allowed to loop.` };
  if (!sharedProducts(a, b).length) return { error: `${a.name} makes nothing that ${b.name} uses as an input.` };
  return { route: { ...route, links: [...route.links, { id: newId(), from, to }] } };
}

export const addNode = (route, processId, newId, at) => {
  const n = route.nodes.length;
  return { ...route, nodes: [...route.nodes, { id: newId(), process_id: processId, x: at?.x ?? 40 + (n % 3) * 280, y: at?.y ?? 40 + Math.floor(n / 3) * 130 }] };
};
export const removeNode = (route, id) => ({ ...route, nodes: route.nodes.filter((n) => n.id !== id), links: route.links.filter((l) => l.from !== id && l.to !== id) });
export const removeLink = (route, id) => ({ ...route, links: route.links.filter((l) => l.id !== id) });

/** Products a node needs that no incoming link supplies. */
export function openInputs(route, procOf, node) {
  const fed = new Set(route.links.filter((l) => l.to === node.id).flatMap((l) => sharedProducts(procOf(l.from), procOf(node.id))));
  return [...requiredOf(procOf(node.id))].filter((id) => !fed.has(id));
}

/** Nodes grouped by how far they are from the start of the route. Product links decide first. Energy and recycle links count only when they do not close a loop. */
export function depthGroups(route, procOf) {
  const usable = chainLinks(route, procOf);
  route.links.filter((l) => !usable.includes(l) && l.from !== l.to).forEach((l) => { if (!reaches(usable, l.to).has(l.from)) usable.push(l); });
  const depth = {};
  const of = (id, trail = new Set()) => {
    if (depth[id] !== undefined) return depth[id];
    if (trail.has(id)) return 0;
    const d = Math.max(-1, ...usable.filter((l) => l.to === id).map((l) => of(l.from, new Set([...trail, id])))) + 1;
    depth[id] = d;
    return d;
  };
  const groups = [];
  route.nodes.forEach((n) => { (groups[of(n.id)] ??= []).push(n); });
  return groups.filter(Boolean).map((g) => g.sort((a, b) => a.y - b.y || a.x - b.x));
}

/** Old routes were lists of stages. Each stage becomes a column of nodes, linked to the nearest earlier stage that makes what they need. */
export function legacyToGraph(route, processes) {
  const byId = Object.fromEntries(processes.map((p) => [p.id, p]));
  const nodes = route.stages.flatMap((s, c) => s.process_ids.filter((id) => byId[id]).map((pid, r) => ({ id: `${s.id}-${r}`, process_id: pid, stage: c, x: 40 + c * 280, y: 40 + r * 130 })));
  const links = new Map();
  nodes.forEach((to) => usesOf(byId[to.process_id]).forEach((product) => {
    for (let c = to.stage - 1; c >= 0; c--) {
      const from = nodes.filter((n) => n.stage === c && makesOf(byId[n.process_id]).has(product));
      if (from.length) { from.forEach((f) => links.set(`${f.id}>${to.id}`, { id: `${f.id}>${to.id}`, from: f.id, to: to.id })); break; }
    }
  }));
  const { stages, ...rest } = route;
  return { ...rest, nodes: nodes.map(({ stage, ...n }) => n), links: [...links.values()] };
}
