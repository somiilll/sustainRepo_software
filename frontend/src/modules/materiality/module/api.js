import { getStoredAccessToken } from "../../../lib/authSession";
/**
 * API client. Inside SustainRepo the host passes its JWT via <MaterialityModule getToken={...} />;
 * in the standalone test version we fetch a dev token from the add-on backend.
 */
let tokenProvider = null;
let cached = null;
const BASE = `${process.env.REACT_APP_BACKEND_URL}/api/materiality`;
export function setTokenProvider(fn) {
    tokenProvider = fn;
    cached = null;
}
async function token() {
    return tokenProvider ? await tokenProvider() : getStoredAccessToken();
}
export class ApiError extends Error {
}
async function parse(r) {
    if (!r.ok) {
        let msg = r.statusText;
        try {
            const j = await r.json();
            const d = j.detail ?? msg;
            msg = typeof d === "string" ? d : d?.message ? `${d.message}${d.incomplete ? ": " + d.incomplete.join(", ") : ""}` : Array.isArray(d) ? d.map((x) => x.msg).join("; ") : JSON.stringify(d);
        }
        catch { }
        throw new ApiError(String(msg));
    }
    return r.json();
}
async function req(method, path, body) {
    const headers = { Authorization: `Bearer ${await token()}` };
    if (body !== undefined)
        headers["Content-Type"] = "application/json";
    return parse(await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined }));
}
export const api = {
    get: (p) => req("GET", p),
    post: (p, b) => req("POST", p, b ?? {}),
    put: (p, b) => req("PUT", p, b ?? {}),
    del: (p) => req("DELETE", p),
    async download(path, filename) {
        const r = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${await token()}` } });
        if (!r.ok)
            throw new ApiError(`Download failed: ${r.status}`);
        const url = URL.createObjectURL(await r.blob());
        Object.assign(document.createElement("a"), { href: url, download: filename }).click();
        URL.revokeObjectURL(url);
    },
};
/** Scoring-panel page (public: the personal link is the credential). */
export const panelApi = {
    get: (t) => fetch(`${BASE}/panel/${t}`).then((r) => parse(r)),
    post: (t, body) => fetch(`${BASE}/panel/${t}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => parse(r)),
};
/** Token-authenticated public survey calls (no JWT). */
export const survey = {
    get: (t) => fetch(`${BASE}/survey/${t}`).then((r) => parse(r)),
    post: (t, body) => fetch(`${BASE}/survey/${t}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).then((r) => parse(r)),
};
export const fmt = {
    n: (v, d = 2) => (v === null || v === undefined || Number.isNaN(v) ? "–" : v.toFixed(d)),
    date: (s) => (s ? new Date(s).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "–"),
    dateTime: (s) => s ? new Date(s).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(",", "") : "–",
};
/** SustainRepo's own mark, served from the add-on's public folder. */
export const SUSTAINREPO_LOGO = "/sustainrepo-logo.png";
/** Read an image file as a data URL (for the organisation logo). */
export function readImage(file, maxBytes = 1_500_000) {
    return new Promise((resolve, reject) => {
        if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type))
            return reject(new Error("Upload a PNG, JPEG, WebP or SVG image"));
        if (file.size > maxBytes)
            return reject(new Error("The logo is larger than 1.5 MB - please upload a smaller file"));
        const r = new FileReader();
        r.onload = () => resolve(String(r.result));
        r.onerror = () => reject(new Error("The image could not be read"));
        r.readAsDataURL(file);
    });
}
