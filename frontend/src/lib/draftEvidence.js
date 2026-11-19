import axios from 'axios';

export const getEvidenceFileId = (evidence) => (
  evidence?.file_id
  || (!evidence?.is_draft ? evidence?.id : null)
  || evidence?.url?.match(/\/api\/files\/([a-f0-9-]+)/i)?.[1]
  || evidence?.upload_url?.match(/\/api\/files\/([a-f0-9-]+)/i)?.[1]
);

export const createDraftEvidence = (file, extra = {}) => ({
  id: `draft-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
  name: file.name,
  filename: file.name,
  file_type: file.type?.split('/')[1] || file.name.split('.').pop() || 'unknown',
  file_size: file.size,
  size: file.size,
  content_type: file.type,
  file,
  is_draft: true,
  preview_url: URL.createObjectURL(file),
  ...extra,
});

export const ghgDraftEvidence = (file, sha256Hash, reuse = null, reuseStaged = null) => {
  const draftKey = globalThis.crypto?.randomUUID?.() || `draft-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  if (reuse) {
    return { draft_key: draftKey, filename: reuse.filename || file.name, reuse_file_id: reuse.file_id, size: reuse.size || file.size, content_type: reuse.content_type || file.type, is_draft: true, sha256_hash: sha256Hash };
  }
  const draft = { draft_key: draftKey, filename: file.name, file, size: file.size, content_type: file.type, is_draft: true, sha256_hash: sha256Hash };
  if (reuseStaged) draft.reuse_staged = true;
  return draft;
};

export const isCommittableGhgDraft = (evidence) => Boolean(evidence?.is_draft && (evidence.file || evidence.reuse_file_id));

export function commitGhgDraft(apiBaseUrl, emissionId, evidence, headers, { employeeId, periodKey } = {}) {
  const query = new URLSearchParams();
  if (employeeId) query.set('employee_id', employeeId);
  if (periodKey) query.set('period_key', periodKey);
  const suffix = query.size ? `?${query.toString()}` : '';
  if (evidence.reuse_file_id) {
    return axios.post(`${apiBaseUrl}/emissions/${emissionId}/evidence/reuse${suffix}`, { file_id: evidence.reuse_file_id }, { headers });
  }
  const body = new FormData();
  body.append('file', evidence.file);
  if (evidence.sha256_hash) body.append('sha256_hash', evidence.sha256_hash);
  return axios.post(`${apiBaseUrl}/emissions/${emissionId}/evidence${suffix}`, body, { headers: { ...headers, 'Content-Type': 'multipart/form-data' } });
}

// Uploads each distinct file once; drafts that reuse an unsaved file link to the stored copy afterwards
export async function commitGhgDrafts(apiBaseUrl, items, headers) {
  const storedBySha = new Map();
  const results = new Array(items.length);
  const isLinked = (item) => Boolean(item.evidence.reuse_staged && item.evidence.sha256_hash);
  const run = async (item, index, evidence) => {
    try {
      const response = await commitGhgDraft(apiBaseUrl, item.id, evidence, headers, { employeeId: item.employeeId, periodKey: item.periodKey });
      if (evidence.sha256_hash && response?.data?.file_id) storedBySha.set(evidence.sha256_hash, response.data.file_id);
      results[index] = { status: 'fulfilled', value: response };
    } catch (reason) {
      results[index] = { status: 'rejected', reason };
    }
  };
  await Promise.all(items.map((item, index) => (isLinked(item) ? null : run(item, index, item.evidence))));
  await Promise.all(items.map((item, index) => {
    if (!isLinked(item)) return null;
    const fileId = storedBySha.get(item.evidence.sha256_hash);
    return run(item, index, fileId ? { ...item.evidence, reuse_file_id: fileId } : item.evidence);
  }));
  return results;
}

export const persistedEvidence = (items = []) => items.filter((item) => !item?.is_draft);
export const draftEvidence = (items = []) => items.filter((item) => item?.is_draft && item?.file);

export const toEvidencePayload = (item) => {
  const { file, is_draft, preview_url, ...payload } = item;
  return payload;
};

export const revokeDraftEvidence = (item) => {
  if (item?.is_draft && item?.preview_url) URL.revokeObjectURL(item.preview_url);
};

export const revokeDraftEvidences = (items = []) => items.forEach(revokeDraftEvidence);

export async function uploadDraftEvidences({ items, uploadUrl, headers, mapUploaded }) {
  const uploaded = [];
  const failed = [];

  for (const item of draftEvidence(items)) {
    const body = new FormData();
    body.append('file', item.file);
    try {
      const response = await axios.post(uploadUrl, body, {
        headers: { ...headers, 'Content-Type': 'multipart/form-data' },
      });
      uploaded.push(mapUploaded(response.data, item));
    } catch (error) {
      failed.push({ item, error });
    }
  }

  return { uploaded, failed };
}

export async function deleteEvidenceFiles(fileIds, apiBaseUrl, headers) {
  const ids = [...new Set([...fileIds].filter(Boolean))];
  const results = await Promise.allSettled(
    ids.map((fileId) => axios.delete(`${apiBaseUrl}/files/${fileId}`, { headers }))
  );
  return results.filter((result) => result.status === 'rejected').length;
}