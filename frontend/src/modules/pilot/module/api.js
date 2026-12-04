/**
 * API client. Inside SustainRepo the host passes its JWT via <PilotModule getToken={...} />;
 * inside SustainRepo it reads the signed-in user's token.
 */
import { useEffect, useState } from "react";
import { getStoredAccessToken } from "../../../lib/authSession";
const HOST = process.env.REACT_APP_BACKEND_URL;
let tokenProvider = null;
let cached = null;
export function setTokenProvider(fn) {
    tokenProvider = fn;
    cached = null;
}
async function token() {
    return tokenProvider ? await tokenProvider() : getStoredAccessToken();
}
export class ApiError extends Error {
}
async function req(method, path, body, isForm = false, base = "/api/pilot") {
    const headers = { Authorization: `Bearer ${await token()}` };
    if (body && !isForm)
        headers["Content-Type"] = "application/json";
    const r = await fetch(`${HOST}${base}${path}`, {
        method, headers, body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
    if (!r.ok) {
        let msg = r.statusText;
        try {
            { const j = await r.json(); msg = j.message ?? j.detail ?? msg; }
        }
        catch { /* not JSON */ }
        throw new ApiError(typeof msg === "string" ? msg : JSON.stringify(msg));
    }
    return r.json();
}
export const api = {
    get: (p) => req("GET", p),
    post: (p, b) => req("POST", p, b),
    patch: (p, b) => req("PATCH", p, b),
    del: (p) => req("DELETE", p),
    upload: (p, file) => {
        const fd = new FormData();
        fd.append("file", file);
        return req("POST", p, fd, true);
    },
};
/** Download a file the API generates (for example the evidence pack), named by the server. */
export async function downloadFile(path, fallbackName, base = "/api/pilot") {
    const r = await fetch(`${HOST}${base}${path}`, { headers: { Authorization: `Bearer ${await token()}` } });
    if (!r.ok) {
        let msg = r.statusText;
        try {
            { const j = await r.json(); msg = j.message ?? j.detail ?? msg; }
        }
        catch { /* not JSON */ }
        throw new ApiError(typeof msg === "string" ? msg : "Download failed");
    }
    const name = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? fallbackName;
    const url = URL.createObjectURL(await r.blob());
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
/** Peer Benchmarking endpoints (same service, /api/peers). */
export const peersApi = {
    get: (p) => req("GET", p, undefined, false, "/api/peers"),
    post: (p, b) => req("POST", p, b ?? {}, false, "/api/peers"),
    patch: (p, b) => req("PATCH", p, b, false, "/api/peers"),
    del: (p) => req("DELETE", p, undefined, false, "/api/peers"),
};
/** Images sit behind the bearer token, so they are fetched as blobs. Returns an object URL, or an error text. */
export function useAuthedImage(path, base = "/api/pilot") {
    const [state, setState] = useState({ url: null, error: null, loading: false });
    useEffect(() => {
        if (!path) {
            setState({ url: null, error: null, loading: false });
            return;
        }
        let alive = true;
        let made = null;
        setState({ url: null, error: null, loading: true });
        (async () => {
            try {
                const r = await fetch(`${HOST}${base}${path}`, { headers: { Authorization: `Bearer ${await token()}` } });
                if (!r.ok)
                    throw new Error(r.status === 410 ? "The document behind this source was deleted." : `Image could not be loaded (${r.status}).`);
                made = URL.createObjectURL(await r.blob());
                if (alive)
                    setState({ url: made, error: null, loading: false });
            }
            catch (e) {
                if (alive)
                    setState({ url: null, error: e.message, loading: false });
            }
        })();
        return () => { alive = false; if (made)
            URL.revokeObjectURL(made); };
    }, [path, base]);
    return state;
}
export const fmt = {
    dateTime: (s) => s ? new Date(s).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "") : "–",
    mb: (bytes) => (bytes ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : "–"),
};
