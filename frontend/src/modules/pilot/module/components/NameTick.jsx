/** Axis label for a company name: wraps onto two lines and shortens, so a long name is never clipped or hidden. */
export function NameTick({ x, y, payload, max = 12, maxLines = 2 }) {
    const name = String(payload?.value ?? "");
    const words = name.split(" ");
    const lines = [];
    let cur = "";
    for (const w of words) {
        if (cur && (cur + " " + w).length > max) {
            lines.push(cur);
            cur = w;
        }
        else
            cur = (cur ? cur + " " : "") + w;
    }
    if (cur)
        lines.push(cur);
    const shown = lines.slice(0, maxLines).map((l, i) => (i === maxLines - 1 && lines.length > maxLines ? `${l.slice(0, max - 1)}…` : l.length > max + 1 ? `${l.slice(0, max)}…` : l));
    return (<g transform={`translate(${x},${y})`}>
      <text textAnchor="middle" fill="#334155" fontSize={11.5} fontWeight={500}>
        <title>{name}</title>
        {shown.map((l, i) => <tspan key={i} x={0} dy={i === 0 ? 14 : 13}>{l}</tspan>)}
      </text>
    </g>);
}
