/** The production route: flow = { placed: [process ids in the order they were added], edges: [{ id, from, to }] }. A step can have several next steps. */
export const emptyFlow = () => ({ placed: [], edges: [] });

const nextOf = (edges, id) => edges.filter((e) => e.from === id).map((e) => e.to);

export function descendants(edges, id, seen = new Set()) {
  nextOf(edges, id).forEach((n) => { if (!seen.has(n)) { seen.add(n); descendants(edges, n, seen); } });
  return seen;
}

export function ancestors(edges, id) {
  const up = new Set(), walk = (x) => edges.filter((e) => e.to === x).forEach((e) => { if (!up.has(e.from)) { up.add(e.from); walk(e.from); } });
  walk(id);
  return up;
}

/** Put a process in the route as a start (parent null) or as a next step of parent. A placed process is moved. A loop is refused. */
export function attach(flow, id, parent, newId) {
  if (parent && (parent === id || descendants(flow.edges, id).has(parent))) return flow;
  const edges = flow.edges.filter((e) => e.to !== id);
  return {
    placed: flow.placed.includes(id) ? flow.placed : [...flow.placed, id],
    edges: parent ? [...edges, { id: newId(), from: parent, to: id }] : edges,
  };
}

/** Add a process after the most recently added step (or as the first step). */
export function append(flow, id, newId) {
  if (flow.placed.includes(id)) return flow;
  return attach(flow, id, flow.placed.at(-1) ?? null, newId);
}

/** Join two steps with an arrow. A step may have several previous steps (a merge). A loop is refused. */
export function link(flow, from, to, newId) {
  if (from === to || descendants(flow.edges, to).has(from) || flow.edges.some((e) => e.from === from && e.to === to)) return flow;
  return { placed: flow.placed.includes(to) ? flow.placed : [...flow.placed, to], edges: [...flow.edges, { id: newId(), from, to }] };
}

/** Set exactly which steps follow a step. */
export function setNext(flow, from, nextIds, newId) {
  const current = flow.edges.filter((e) => e.from === from).map((e) => e.to);
  let next = { ...flow, edges: flow.edges.filter((e) => e.from !== from || nextIds.includes(e.to)) };
  nextIds.filter((id) => !current.includes(id)).forEach((id) => { next = link(next, from, id, newId); });
  return next;
}

/** Take a process out of the route. Its next steps become starts. */
export const detach = (flow, id) => ({ placed: flow.placed.filter((p) => p !== id), edges: flow.edges.filter((e) => e.from !== id && e.to !== id) });

/** Tree for drawing: [{ id, children: [...] }]. A step reached twice is drawn once. */
export function routeTree(flow) {
  const placed = new Set(flow.placed), drawn = new Set();
  const build = (id) => {
    drawn.add(id);
    return { id, children: nextOf(flow.edges, id).filter((n) => placed.has(n) && !drawn.has(n)).map(build) };
  };
  return flow.placed.filter((id) => !flow.edges.some((e) => e.to === id)).map(build);
}
