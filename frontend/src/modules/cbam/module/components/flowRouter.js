const G = 10;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const TURN = 5, NEAR = 2, BORDER = 6;

/** Min-heap of [priority, value] pairs. */
class Heap {
  constructor() { this.a = []; }
  get size() { return this.a.length; }
  push(item) {
    const a = this.a; a.push(item);
    for (let i = a.length - 1; i > 0;) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; }
  }
  pop() {
    const a = this.a, top = a[0], last = a.pop();
    if (a.length) {
      a[0] = last;
      for (let i = 0; ;) {
        let m = i; const l = 2 * i + 1, r = l + 1;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]]; i = m;
      }
    }
    return top;
  }
}

/** Grid router for arrows. `walls` are boxes a line may not cross. `borders` are boxes whose outline a line should not run along. */
export function createRouter({ width, height, walls, borders }) {
  const cols = Math.ceil(width / G), rows = Math.ceil(height / G);
  const blocked = new Uint8Array(cols * rows), cost = new Uint8Array(cols * rows);
  const fill = (grid, r, v) => {
    for (let y = Math.max(0, Math.floor(r.y / G)); y <= Math.min(rows - 1, Math.floor((r.y + r.h - 0.01) / G)); y++)
      for (let x = Math.max(0, Math.floor(r.x / G)); x <= Math.min(cols - 1, Math.floor((r.x + r.w - 0.01) / G)); x++) grid[y * cols + x] = v;
  };
  walls.forEach((r) => fill(blocked, r, 1));
  borders.forEach((r) => [{ x: r.x - 3, y: r.y, w: 6, h: r.h }, { x: r.x + r.w - 3, y: r.y, w: 6, h: r.h }, { x: r.x, y: r.y - 3, w: r.w, h: 6 }, { x: r.x, y: r.y + r.h - 3, w: r.w, h: 6 }].forEach((e) => fill(cost, e, BORDER)));
  const near = new Uint8Array(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (!blocked[y * cols + x]) continue;
    for (let dy = -NEAR; dy <= NEAR; dy++) for (let dx = -NEAR; dx <= NEAR; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) near[ny * cols + nx] = 1;
    }
  }
  const free = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && !blocked[y * cols + x];
  const centre = (c) => c * G + G / 2;

  /** Route from a port to a port. A port is { x, y, out: [dx, 0] } where `out` points away from its box. Returns points or null. */
  return function route(from, to) {
    const start = [Math.floor((from.x + from.out[0] * 15) / G), Math.floor(from.y / G)];
    const goal = [Math.floor((to.x + to.out[0] * 15) / G), Math.floor(to.y / G)];
    if (!free(...start) || !free(...goal)) return null;
    const idx = (x, y, d) => (y * cols + x) * 4 + d;
    const best = new Float32Array(cols * rows * 4).fill(Infinity), parent = new Int32Array(cols * rows * 4).fill(-1);
    const dir0 = DIRS.findIndex(([dx]) => dx === from.out[0]);
    const h = (x, y) => Math.abs(x - goal[0]) + Math.abs(y - goal[1]);
    const heap = new Heap();
    best[idx(...start, dir0)] = 0;
    heap.push([h(...start), idx(...start, dir0)]);
    while (heap.size) {
      const [, s] = heap.pop();
      const d = s % 4, cell = (s - d) / 4, x = cell % cols, y = (cell - x) / cols;
      if (x === goal[0] && y === goal[1]) {
        const pts = [];
        for (let k = s; k !== -1; k = parent[k]) { const kd = k % 4, kc = (k - kd) / 4; pts.push([centre(kc % cols), centre(Math.floor(kc / cols))]); }
        return simplify([[from.x, from.y], ...pts.reverse(), [to.x, to.y]]);
      }
      DIRS.forEach(([dx, dy], nd) => {
        const nx = x + dx, ny = y + dy;
        if (!free(nx, ny)) return;
        const g = best[s] + 1 + (nd === d ? 0 : TURN) + cost[ny * cols + nx] + near[ny * cols + nx];
        const ni = idx(nx, ny, nd);
        if (g < best[ni]) { best[ni] = g; parent[ni] = s; heap.push([g + h(nx, ny), ni]); }
      });
    }
    return null;
  };
}

/** Drop the points that sit in the middle of a straight run. */
function simplify(pts) {
  const out = [];
  pts.forEach((p, i) => {
    const a = out[out.length - 1], b = pts[i + 1];
    if (a && b && ((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]))) return;
    if (a && a[0] === p[0] && a[1] === p[1]) return;
    out.push(p);
  });
  return out;
}
