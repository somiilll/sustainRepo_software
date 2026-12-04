export const valueOf = (c, k) => k.type === "derived" ? (c.derived[k.id]?.value ?? null)
    : (["verified", "confirmed"].includes(c.values[k.id]?.status) ? (c.values[k.id]?.canonical ?? null) : null);
/** Score of one company on one KPI among the given companies, or null when it has no value or fewer than two have one. */
export function scoreOn(k, c, among) {
    const mine = valueOf(c, k);
    const vals = among.map((x) => valueOf(x, k)).filter((v) => v !== null);
    if (mine === null || vals.length < 2)
        return null;
    const lo = Math.min(...vals), hi = Math.max(...vals);
    if (hi === lo)
        return 100;
    return Math.round(((k.better === "low" ? hi - mine : mine - lo) / (hi - lo)) * 100);
}
/** Average score over every ranked KPI the company has a value for, best first. `total` = KPIs that could be scored at all. */
export function overall(companies, kpis) {
    const ranked = kpis.filter((k) => k.ranked && k.better && companies.filter((c) => valueOf(c, k) !== null).length >= 2);
    const rows = companies.map((c) => {
        const s = ranked.map((k) => scoreOn(k, c, companies)).filter((v) => v !== null);
        return { id: c.id, name: c.name, own: c.own, count: s.length, score: s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : 0 };
    }).filter((r) => r.count > 0);
    return { rows: rows.sort((a, b) => b.score - a.score), total: ranked.length };
}
