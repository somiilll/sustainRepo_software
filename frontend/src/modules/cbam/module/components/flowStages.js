/** The flow is a list of stages. Processes in the same stage run side by side. A process may be placed more than once (a repeat). */
export const emptyFlow = () => ({ stages: [] });
export const stagesOf = (flow) => flow?.stages ?? [];

const clean = (stages) => stages.filter((s) => s.process_ids.length);
const dropAt = (stages, at) => (at ? stages.map((s) => (s.id === at.stageId ? { ...s, process_ids: s.process_ids.filter((_, i) => i !== at.index) } : s)) : stages);

/** Put a process in a stage (no stage id starts a new one). With `from` the placed copy is moved; without it a new copy is added. */
export function place(flow, pid, stageId, newId, from = null) {
  const rest = dropAt(stagesOf(flow), from);
  if (stageId == null) {
    const kept = clean(rest);
    return { stages: [...kept, { id: newId(), name: `Stage ${kept.length + 1}`, process_ids: [pid] }] };
  }
  return { stages: clean(rest.map((s) => (s.id === stageId ? { ...s, process_ids: [...s.process_ids, pid] } : s))) };
}

export const unplace = (flow, stageId, index) => ({ stages: clean(dropAt(stagesOf(flow), { stageId, index })) });
export const renameStage = (flow, id, name) => ({ stages: stagesOf(flow).map((s) => (s.id === id ? { ...s, name } : s)) });
export const removeStage = (flow, id) => ({ stages: stagesOf(flow).filter((s) => s.id !== id) });
export const stageNamesOf = (flow, pid) => stagesOf(flow).filter((s) => s.process_ids.includes(pid)).map((s) => s.name);
