import axios from 'axios';

const BASE = `${process.env.REACT_APP_BACKEND_URL}/api/ocr-invoice`;

export const makeOcrApi = (headers) => {
  const get = (path, config = {}) => axios.get(`${BASE}${path}`, { headers, ...config }).then((r) => r.data);
  const send = (method, path, data) => axios({ method, url: `${BASE}${path}`, data, headers }).then((r) => r.data);
  return {
    meta: () => get('/meta'),
    limits: () => get('/limits'),
    usage: (days = 30) => get(`/usage?days=${days}`),
    grant: (credits, note) => send('post', '/usage/grant', { credits, note }),
    jobs: () => get('/jobs'),
    rowsFor: (id, row_ids) => send('post', `/jobs/${id}/rows/query`, { row_ids }),
    reviewPage: (filter) => send('post', '/review/page', filter),
    reviewIds: (filter) => send('post', '/review/ids', filter),
    audit: (id, itemId) => get(`/jobs/${id}/audit`, { params: { item_id: itemId } }),
    preview: (files) => {
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f));
      return axios.post(`${BASE}/preview`, fd, { headers }).then((r) => r.data);
    },
    upload: (file) => {
      const fd = new FormData();
      fd.append('file', file);
      return axios.post(`${BASE}/uploads`, fd, { headers }).then((r) => r.data);
    },
    start: (uploadIds, mode, choices, force) => {
      const fd = new FormData();
      fd.append('uploads', JSON.stringify(uploadIds));
      fd.append('mode', mode);
      if (force) fd.append('force', 'true');
      if (choices && Object.keys(choices).length) fd.append('facilities', JSON.stringify(choices));
      return axios.post(`${BASE}/jobs`, fd, { headers }).then((r) => r.data);
    },
    dischargePending: (jobIds) => send('post', '/discharge/pending', { job_ids: jobIds }),
    dischargeApply: (jobIds, facilityId, destination) => send('post', '/discharge/apply', { job_ids: jobIds, facility_id: facilityId, destination }),
    partial: (id, page) => get(`/jobs/${id}/partial`, { params: { page } }),
    cancel: (id) => send('post', `/jobs/${id}/cancel`),
    retry: (id) => send('post', `/jobs/${id}/retry`),
    remove: (id) => send('delete', `/jobs/${id}`),
    discardRejected: (id, row_ids) => send('post', `/jobs/${id}/discard-rejected`, { row_ids }),
    review: (id, row_ids, state) => send('post', `/jobs/${id}/review`, { row_ids, state }),
    edit: (id, itemId, body) => send('patch', `/jobs/${id}/items/${itemId}`, body),
    page: (id, file, page, q) => axios.get(`${BASE}/jobs/${id}/page`, { headers, params: { file, page, q }, responseType: 'blob' }),
    factors: (id, rowId, q) => get(`/jobs/${id}/rows/${encodeURIComponent(rowId)}/factors`, { params: { q } }),
    similar: (id, itemId) => get(`/jobs/${id}/items/${itemId}/similar`),
    applySimilar: (id, itemId, exclude) => send('post', `/jobs/${id}/items/${itemId}/similar`, { exclude }),
    chooseFactor: (id, rowId, body) => send('post', `/jobs/${id}/rows/${encodeURIComponent(rowId)}/factor`, body),
    editLinked: (id, rowId, body) => send('patch', `/jobs/${id}/rows/${encodeURIComponent(rowId)}/linked`, body),
    waterFields: (id, rowId, stream) => get(`/jobs/${id}/rows/${encodeURIComponent(rowId)}/water-fields`, { params: { stream } }),
    environmentCategories: () => axios.get(`${process.env.REACT_APP_BACKEND_URL}/api/esg-records/categories/environment`, { headers }).then((r) => r.data.categories),
    wasteFields: (id, rowId) => get(`/jobs/${id}/rows/${encodeURIComponent(rowId)}/waste-fields`),
    editConfig: (id, rowId) => get(`/jobs/${id}/rows/${encodeURIComponent(rowId)}/edit-config`),
    factorOptions: (id, rowId, params) => get(`/jobs/${id}/rows/${encodeURIComponent(rowId)}/factor-options`, { params }),
    factorPrefill: (id, rowId, params) => get(`/jobs/${id}/rows/${encodeURIComponent(rowId)}/factor-prefill`, { params }),
    formConfig: (categoryId, scope) => axios.get(`${process.env.REACT_APP_BACKEND_URL}/api/calc-engine/form-config/${categoryId}`, { headers, params: { scope } }).then((r) => r.data),
    saveToGhg: (id, row_ids, pending_only = false) => send('post', `/jobs/${id}/save`, { row_ids, pending_only }),
    memory: () => get('/memory'),
    memoryFactors: (q) => get(`/memory/factors?q=${encodeURIComponent(q)}`),
    forget: (key) => send('post', '/memory/forget', { key }),
    change: (key, activity_id) => send('post', '/memory/change', { key, activity_id }),
    share: (key) => send('post', '/memory/share', { key }),
    clearMemory: () => send('delete', '/memory'),
  };
};

const NO_REPLY = 'No reply from the server (network error). This usually means the upload is above the size limit of the host, the server is restarting, or the connection dropped. Try fewer or smaller files, then try again.';

/** An upload error with the next step for the user. */
export const uploadErrText = (e) => {
  const status = e?.response?.status;
  const ref = e?.response?.headers?.['x-request-id'];
  const text = errText(e);
  const step = {
    401: 'Your session ended. Sign in again, then upload the files.',
    404: 'An uploaded file is no longer available. Choose the files again and upload.',
    422: 'This page is out of date. Reload the page, choose the files again and upload.',
  }[status];
  if (step) return `${step}${ref ? ` (ref ${ref})` : ''}`;
  if (status === 413 && !e.response.data?.detail) return 'The file is too large. Split it into files of 25 MB or less and upload again.';
  if (status >= 500) return `The server could not process the upload. Wait one minute and upload again. If it fails again, send this reference to support: ${ref || status}.`;
  return text;
};

export const errText = (e, fallback = 'Something went wrong') => {
  const res = e?.response;
  const cfg = e?.config || {};
  const d = res?.data;
  const ref = res?.headers?.['x-request-id'] || (d && d.request_id);
  console.error('[ocr] request failed', { method: cfg.method, url: cfg.url, status: res?.status ?? 'no response', code: e?.code, requestId: ref, detail: d instanceof Blob ? '(blob)' : d });
  if (!res) return e?.request ? NO_REPLY : (e?.message || fallback);
  if (d instanceof Blob) return fallback;
  const text = d?.detail || d?.message || e?.message || fallback;
  return `${typeof text === 'string' ? text : fallback}${ref ? ` (ref ${ref})` : ''}`;
};
