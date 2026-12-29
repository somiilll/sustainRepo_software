import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { errText } from './api';

export const PER = 50;

// Row ids are only unique inside one extraction, so the screen uses "job:row"
export const tagRows = (jobId, list) => list.map((r) => ({ ...r, _job: jobId, _rid: r.row_id, row_id: `${jobId}:${r.row_id}`, parent_id: r.parent_id ? `${jobId}:${r.parent_id}` : r.parent_id }));
const tagKeys = (jobId, map) => Object.fromEntries(Object.entries(map).map(([k, v]) => [`${jobId}:${k}`, v]));

export const splitByJob = (ids) => ids.reduce((out, id) => {
  const at = id.indexOf(':');
  (out[id.slice(0, at)] = out[id.slice(0, at)] || []).push(id.slice(at + 1));
  return out;
}, {});

const useDebounced = (value, ms) => {
  const [out, setOut] = useState(value);
  useEffect(() => { const t = setTimeout(() => setOut(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return out;
};

export const useReviewPage = (api, { filesSel, status, scope, q, page }) => {
  const [jobList, setJobList] = useState(null);
  const [data, setData] = useState(null);
  const latest = useRef(0);
  const search = useDebounced(q, 300);

  const filterBody = useCallback((over = {}) => ({ job_ids: [...new Set([...filesSel].map((key) => key.split(':')[0]))], files: [...filesSel], status, scope, q: search, page, per: PER, ...over }), [filesSel, status, scope, search, page]);

  const reload = useCallback(async () => {
    const seq = (latest.current += 1);
    const res = await api.reviewPage(filterBody());
    if (seq !== latest.current) return;       // a newer request is already on its way
    const rows = res.groups.flatMap((g) => tagRows(g.job_id, g.rows));
    const energy = Object.assign({}, ...res.groups.map((g) => tagKeys(g.job_id, g.energy)));
    setData({ ...res, rows, energy });
  }, [api, filterBody]);

  const matchingIds = useCallback(async (over) => {
    const { jobs } = await api.reviewIds(filterBody(over));
    return Object.entries(jobs).flatMap(([job, ids]) => ids.map((id) => `${job}:${id}`));
  }, [api, filterBody]);

  useEffect(() => {
    api.jobs()
      .then((jobs) => setJobList(jobs.filter((j) => j.status === 'done').sort((a, b) => (b.created || 0) - (a.created || 0))))
      .catch((e) => toast.error(errText(e, 'Could not load the extraction')));
  }, [api, data?.counts.all]);

  useEffect(() => { reload().catch((e) => toast.error(errText(e, 'Could not load the extraction'))); }, [reload]);

  return { jobList, data, reload, matchingIds };
};
