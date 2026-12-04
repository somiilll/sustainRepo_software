/** Axis label for a company name: wraps onto two lines and shortens, so a long name is never clipped or hidden. */
export function NameTick({ x, y, payload }) {
    const name = String(payload?.value ?? "");
    const words = name.split(" ");
    const lines = [];
    let cur = "";
    for (const w of words) {
        if (cur && (cur + " " + w).length > 12) {
            lines.push(cur);
            cur = w;
        }
        else
            cur = (cur ? cur + " " : "") + w;
    }
    if (cur)
        lines.push(cur);
    const shown = lines.slice(0, 2).map((l, i) => (i === 1 && lines.length > 2 ? `${l.slice(0, 11)}…` : l.length > 13 ? `${l.slice(0, 12)}…` : l));
    return (<g transform={`translate(${x},${y})`}>
      <text textAnchor="middle" fill="#334155" fontSize={11.5} fontWeight={500}>
        <title>{name}</title>
        {shown.map((l, i) => <tspan key={i} x={0} dy={i === 0 ? 14 : 13}>{l}</tspan>)}
      </text>
    </g>);
}
