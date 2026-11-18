import axios from 'axios';

export const calculateFileSha256 = async (file) => {
  if (!globalThis.crypto?.subtle || !file?.arrayBuffer) return null;
  const digest = await globalThis.crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('');
};

export const findRecordedDuplicate = async (sha256Hash, scope) => {
  if (!sha256Hash || !scope) return null;
  try {
    const response = await axios.get(`${process.env.REACT_APP_BACKEND_URL}/api/evidence/duplicates`, { params: { sha256: sha256Hash, scope }, timeout: 3000 });
    return response.data?.duplicates?.[0] || null;
  } catch (error) {
    console.warn('[Evidence] Duplicate lookup failed', error);
    return null;
  }
};

export const esgEvidenceScope = (section, category) => `esg:${section}:${category || 'general'}`;
