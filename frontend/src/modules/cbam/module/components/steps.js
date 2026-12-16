/** A production process holds steps. A step has its own inputs and outputs. */
export const newStep = (uid, n = 1) => ({ id: uid(), name: `Step ${n}`, inputs: [], outputs: [] });
export const newProcess = (uid, name) => ({ id: uid(), name, steps: [newStep(uid)] });

export const stepsOf = (doc) => doc.processes.flatMap((p) => (p.steps ?? []).map((s) => ({ ...s, processId: p.id, processName: p.name })));

/** The installation with every step as an item: what the route builder and the diagram draw. */
export const stepDoc = (doc) => ({ ...doc, processes: stepsOf(doc) });
