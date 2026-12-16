/** The flow is a list of stages. Processes in the same stage run side by side. */
export const emptyFlow = () => ({ stages: [] });
export const stagesOf = (flow) => flow?.stages ?? [];

const without = (stages, pid) => stages.map((s) => ({ ...s, process_ids: s.process_ids.filter((id) => id !== pid) }));
const nonEmpty = (stages) => stages.filter((s) => s.process_ids.length);

/** Put a process in a stage. With no stage id it starts a new stage at the end. */
export function place(flow, pid, stageId, newId) {
  const rest = without(stagesOf(flow), pid);
  const next = stageId == null
    ? [...nonEmpty(rest), { id: newId(), name: `Stage ${nonEmpty(rest).length + 1}`, process_ids: [pid] }]
    : rest.map((s) => (s.id === stageId ? { ...s, process_ids: [...s.process_ids, pid] } : s));
  return { stages: nonEmpty(next) };
}

export const unplace = (flow, pid) => ({ stages: nonEmpty(without(stagesOf(flow), pid)) });
export const renameStage = (flow, id, name) => ({ stages: stagesOf(flow).map((s) => (s.id === id ? { ...s, name } : s)) });
export const removeStage = (flow, id) => ({ stages: stagesOf(flow).filter((s) => s.id !== id) });
export const stageOf = (flow, pid) => stagesOf(flow).find((s) => s.process_ids.includes(pid));
