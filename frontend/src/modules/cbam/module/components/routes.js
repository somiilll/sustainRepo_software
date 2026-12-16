import { stagesOf } from "./flowStages";

/** An installation can have several production routes. A flow saved before routes existed becomes route 1. */
export const routesOf = (doc) => doc.routes ?? (stagesOf(doc.flow).length ? [{ id: "route-legacy", name: "Production route 1", final_product_id: "", stages: stagesOf(doc.flow) }] : []);
export const newRoute = (uid, n) => ({ id: uid(), name: `Production route ${n}`, final_product_id: "", stages: [] });
