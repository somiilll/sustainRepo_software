const RANK = { verified: 0, not_checked: 1, unverified: 2 };
const DATASET = { ghg: "Emissions", energy: "Energy", water: "Water", waste: "Waste" };
function recordTitle(title) {
    const t = (title ?? "").replace(/^SustainRepo\s+/i, "");
    const m = /^(\w+) data$/i.exec(t);
    return m ? `${DATASET[m[1].toLowerCase()] ?? m[1]} data` : (t || "SustainRepo data");
}
export function groupSources(sources) {
    const groups = new Map();
    sources.forEach((s, i) => {
        const record = s.kind === "record" || !s.doc_id;
        // Records of different searches stay apart; two citations over the same records are one tag.
        const key = record ? `records:${(s.records ?? []).map((r) => r.id).sort().join(",") || i}` : `${s.doc_id}:${s.page}`;
        const g = groups.get(key) ?? {
            key, kind: record ? "records" : "page", doc_id: s.doc_id, page: s.page, ns: [], status: "verified",
            title: record ? recordTitle(s.title) : `${s.doc_title ?? "Document"}, page ${s.page}`, label: record ? recordTitle(s.title) : "",
        };
        g.ns.push(i + 1);
        g.ids = new Set([...(g.ids ?? []), ...(s.records ?? []).map((r) => r.id)]);
        g.count = g.ids.size;
        if (RANK[s.status] > RANK[g.status])
            g.status = s.status;
        groups.set(key, g);
    });
    return Array.from(groups.values());
}
/** "HPCL_BRSR_2024-25" -> "HPCL", "tata_power_..." -> "tata": enough to tell documents apart on a small tag. */
export function shortDoc(title) {
    return (title ?? "").split(/[_\s-]/)[0].slice(0, 12);
}
