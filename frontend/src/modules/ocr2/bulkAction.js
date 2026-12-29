import { useSyncExternalStore } from 'react';
import { errText } from './api';
import { splitByJob } from './useReviewPage';

// Kept outside React so a running approval stays visible when the reviewer switches tab or page
const STEPS = 100;          // the progress bar moves in about this many steps
const MIN_BATCH = 25;
const MAX_BATCH = 500;      // keeps one request short enough
const SAVE_ROUNDS = 60;

let state = null;
const listeners = new Set();
const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
const update = (changes) => { state = { ...state, ...changes }; listeners.forEach((l) => l()); };
const warnBeforeLeaving = (e) => { e.preventDefault(); e.returnValue = ''; };

export const useBulkAction = () => useSyncExternalStore(subscribe, () => state);

export const dismissBulkAction = () => {
  if (state?.running) return;
  state = null;
  listeners.forEach((l) => l());
};

const inBatches = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

// The server saves within a time budget, so it is asked again until nothing is left
const finishSaving = async (api, job, rowIds, first) => {
  const out = { saved: 0, failed: [] };
  let save = first;
  for (let i = 0; save && i < SAVE_ROUNDS; i += 1) {
    out.saved += save.saved;
    out.failed.push(...save.failed);
    if (!save.remaining) break;
    save = await api.saveToGhg(job, rowIds, true);
  }
  return out;
};

const runBatch = async (api, job, rowIds, action) => {
  const res = await api.review(job, rowIds, action);
  const { saved, failed } = await finishSaving(api, job, rowIds, res.save);
  const pending = new Set(state.pending);
  rowIds.forEach((id) => pending.delete(`${job}:${id}`));
  update({
    pending, done: state.done + rowIds.length, saved: state.saved + saved, failed: [...state.failed, ...failed],
    updated: state.updated + (res.updated || 0), blocked: state.blocked + (res.blocked?.length || 0),
    notAdded: state.notAdded + (res.not_added?.length || 0), locked: state.locked + (res.locked?.length || 0),
  });
};

/** Approve or reject the given "job:row" ids, reporting progress as it goes. */
export const startBulkAction = async (api, ids, action) => {
  if (state?.running) return;
  const size = Math.min(MAX_BATCH, Math.max(MIN_BATCH, Math.ceil(ids.length / STEPS)));
  update({ running: true, action, total: ids.length, done: 0, pending: new Set(ids), updated: 0, saved: 0, failed: [], blocked: 0, notAdded: 0, locked: 0, error: '' });
  window.addEventListener('beforeunload', warnBeforeLeaving);
  try {
    for (const [job, rowIds] of Object.entries(splitByJob(ids))) {
      for (const part of inBatches(rowIds, size)) await runBatch(api, job, part, action);
    }
  } catch (e) {
    update({ error: errText(e) });
  } finally {
    window.removeEventListener('beforeunload', warnBeforeLeaving);
    update({ running: false, pending: new Set() });
  }
};
