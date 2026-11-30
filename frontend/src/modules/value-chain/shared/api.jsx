import { getStoredAccessToken } from "../../../lib/authSession";

export const VC_API = `${process.env.REACT_APP_BACKEND_URL}/api/value-chain`;

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function messageFrom(body, fallback) {
  const d = body?.detail;
  if (typeof d === "string") return d;
  if (Array.isArray(d) && d.length) return d.map(x => `${(x.loc || []).slice(1).join(".")}: ${x.msg}`).join("; ");
  return fallback;
}

export function createApi(portal) {
  const headers = () => {
    const h = { Authorization: `Bearer ${getStoredAccessToken()}` };
    if (portal === "supplier") {
      const c = sessionStorage.getItem("vc-customer");
      if (c) h["X-VC-Customer"] = c;
    }
    return h;
  };
  async function request(method, path, body, form) {
    const h = headers();
    if (body !== undefined) h["Content-Type"] = "application/json";
    const res = await fetch(`${VC_API}${path}`, { method, headers: h, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = null; }
    if (!res.ok) throw new ApiError(res.status, messageFrom(data, `Request failed (${res.status})`));
    return data;
  }
  async function download(path, fallbackName) {
    const res = await fetch(`${VC_API}${path}`, { headers: headers() });
    if (!res.ok) throw new ApiError(res.status, `Download failed (${res.status})`);
    const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] || fallbackName;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  return {
    download,
    get: p => request("GET", p),
    post: (p, b) => request("POST", p, b ?? {}),
    put: (p, b) => request("PUT", p, b ?? {}),
    del: p => request("DELETE", p),
    upload: (p, f) => request("POST", p, undefined, f)
  };
}
