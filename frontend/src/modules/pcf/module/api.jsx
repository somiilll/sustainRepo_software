import { getStoredAccessToken } from "../../../lib/authSession";

export const PCF_API = `${process.env.REACT_APP_BACKEND_URL}/api/pcf`;
/**
 * API client. Inside SustainRepo the host passes its JWT via <PcfModule getToken={...} />;
 * in the standalone test version we fetch a dev token from the add-on backend.
 */
let tokenProvider = null;
export function setTokenProvider(fn) {
  tokenProvider = fn;
}
async function token() {
  return tokenProvider ? await tokenProvider() : getStoredAccessToken();
}
export class ApiError extends Error {}
async function req(method, path, body, isForm = false) {
  const headers = {
    Authorization: `Bearer ${await token()}`
  };
  if (body && !isForm) headers["Content-Type"] = "application/json";
  const r = await fetch(`${PCF_API}${path}`, {
    method,
    headers,
    body: body ? isForm ? body : JSON.stringify(body) : undefined
  });
  if (!r.ok) {
    let msg = r.statusText;
    try {
      msg = (await r.json()).detail ?? msg;
    } catch {}
    throw new ApiError(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return r.json();
}
export const api = {
  get: p => req("GET", p),
  post: (p, b) => req("POST", p, b),
  put: (p, b) => req("PUT", p, b),
  del: p => req("DELETE", p),
  upload: (p, file) => {
    const fd = new FormData();
    fd.append("file", file);
    return req("POST", p, fd, true);
  },
  form: (p, fd) => req("POST", p, fd, true),
  async download(path, filename) {
    const r = await fetch(`${PCF_API}${path}`, {
      headers: {
        Authorization: `Bearer ${await token()}`
      }
    });
    if (!r.ok) throw new ApiError(`Download failed: ${r.status}`);
    const url = URL.createObjectURL(await r.blob());
    const a = Object.assign(document.createElement("a"), {
      href: url,
      download: filename
    });
    a.click();
    URL.revokeObjectURL(url);
  }
};
export const fmt = {
  n: (v, d = 2) => v === null || v === undefined || Number.isNaN(v) ? "–" : v.toLocaleString("en-GB", {
    minimumFractionDigits: d,
    maximumFractionDigits: d
  }),
  eur: (v, d = 0) => v === null || v === undefined ? "–" : "€" + v.toLocaleString("en-GB", {
    minimumFractionDigits: d,
    maximumFractionDigits: d
  }),
  kg: v => v === null || v === undefined || Number.isNaN(v) ? "–" : v.toLocaleString("en-GB", {
    maximumFractionDigits: Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 1 ? 2 : 3,
    minimumFractionDigits: Math.abs(v) >= 100 ? 1 : Math.abs(v) >= 1 ? 2 : 3
  }),
  pct: (v, d = 1) => v === null || v === undefined ? "–" : `${(v * 100).toFixed(d)}%`,
  date: s => s ? new Date(s).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }) : "–",
  dateTime: s => s ? new Date(s).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).replace(",", "") : "–"
};