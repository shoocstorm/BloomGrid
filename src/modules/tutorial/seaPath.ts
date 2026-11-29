import type { Grid } from '@/sim/Grid';
import { smooth, type P2 } from '@/modules/ferry/route';

/**
 * Water-only courses for the films' small boats (D-252): a boat never sails across land, through a building on the
 * shore or into a standing obstacle (ruins, the lighthouse, a sea wonder). Routing runs on a grid of `CELL`-tile cells;
 * a cell is open when its centre and corners are all deeper than the boat's draught and no obstacle (plus the boat's
 * half-beam) reaches it. A* prefers wider water, the course is pulled straight where the line stays open, smoothed,
 * and kept only if the smoothing stayed on water. Pure functions of the grid, tested headless (`tests/seaPath.test.ts`).
 */

const CELL = 2;

export interface Obstacle {
  x: number;
  z: number;
  /** Radius it keeps boats from (tiles). */
  r: number;
}

export interface BoatSea {
  n: number;
  open: Uint8Array;
  /** Cells to the nearest closed one (the map's edge counts as open sea). */
  clear: Uint16Array;
}

/**
 * The boat sea at water level `sea`: open where deeper than `draught` everywhere in a cell and at least `beam` from
 * every obstacle's edge; `solid(x, z)` closes a tile outright (a building or a bridge standing in the water).
 */
export function boatSea(
  g: Grid,
  sea: number,
  obstacles: readonly Obstacle[] = [],
  solid: (x: number, z: number) => boolean = () => false,
  draught = 0.5,
  beam = 1,
): BoatSea {
  const n = Math.floor(g.w / CELL);
  const open = new Uint8Array(n * n);
  const deep = sea - draught;
  for (let cz = 0; cz < n; cz++)
    for (let cx = 0; cx < n; cx++) {
      const x0 = cx * CELL;
      const z0 = cz * CELL;
      let ok = g.heightAt(x0 + CELL / 2, z0 + CELL / 2) < deep;
      for (let j = 0; j <= 1 && ok; j++)
        for (let i = 0; i <= 1 && ok; i++) if (g.heightAt(x0 + i * CELL, z0 + j * CELL) >= deep) ok = false;
      // A building or bridge on (or a tile beside) the cell.
      for (let j = -1; j <= CELL && ok; j++)
        for (let i = -1; i <= CELL && ok; i++) if (solid(x0 + i, z0 + j)) ok = false;
      open[cz * n + cx] = ok ? 1 : 0;
    }
  for (const o of obstacles) {
    const reach = o.r + beam + CELL * 0.71;
    const [c0, c1] = [Math.floor((o.x - reach) / CELL), Math.floor((o.x + reach) / CELL)];
    const [r0, r1] = [Math.floor((o.z - reach) / CELL), Math.floor((o.z + reach) / CELL)];
    for (let cz = Math.max(0, r0); cz <= Math.min(n - 1, r1); cz++)
      for (let cx = Math.max(0, c0); cx <= Math.min(n - 1, c1); cx++)
        if (Math.hypot(cx * CELL + CELL / 2 - o.x, cz * CELL + CELL / 2 - o.z) < reach) open[cz * n + cx] = 0;
  }
  const clear = new Uint16Array(n * n).fill(0xffff);
  const queue: number[] = [];
  for (let i = 0; i < n * n; i++)
    if (!open[i]) {
      clear[i] = 0;
      queue.push(i);
    }
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    const x = i % n;
    const z = (i / n) | 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx;
        const nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
        const j = nz * n + nx;
        if (clear[j]! > clear[i]! + 1) {
          clear[j] = clear[i]! + 1;
          queue.push(j);
        }
      }
  }
  return { n, open, clear };
}

const cellOf = (m: BoatSea, p: P2): number =>
  Math.min(m.n - 1, Math.max(0, Math.floor(p[1] / CELL))) * m.n +
  Math.min(m.n - 1, Math.max(0, Math.floor(p[0] / CELL)));
const centre = (m: BoatSea, c: number): P2 => [
  (c % m.n) * CELL + CELL / 2,
  ((c / m.n) | 0) * CELL + CELL / 2,
];

/** Is `p` (tile coordinates) in open water with `keep` cells of room round it? */
export function onWater(m: BoatSea, p: P2, keep = 1): boolean {
  return m.clear[cellOf(m, p)]! >= keep;
}

/** The nearest point to `p` in open water with `keep` cells of room (the centre of that cell, or `p` itself). */
export function nearestWater(m: BoatSea, p: P2, keep = 1): P2 {
  const c0 = cellOf(m, p);
  if (m.clear[c0]! >= keep) return p;
  const [x0, z0] = [c0 % m.n, (c0 / m.n) | 0];
  for (let r = 1; r < m.n; r++)
    for (let dz = -r; dz <= r; dz++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
        const [x, z] = [x0 + dx, z0 + dz];
        if (x >= 0 && z >= 0 && x < m.n && z < m.n && m.clear[z * m.n + x]! >= keep)
          return centre(m, z * m.n + x);
      }
  return p;
}

function lineOpen(m: BoatSea, a: P2, b: P2, keep: number): boolean {
  const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.35));
  for (let i = 0; i <= steps; i++) {
    const t = steps ? i / steps : 0;
    if (m.clear[cellOf(m, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])]! < keep) return false;
  }
  return true;
}

/**
 * A water-only course from `a` to `b` (tile coordinates; both moved to the nearest open water first): A* over open
 * cells (8 neighbours, narrow water costs more), pulled straight where the line stays open, then smoothed if the
 * smoothed course stays open too. Null when the water doesn't connect them.
 */
export function boatRoute(m: BoatSea, a: P2, b: P2, keep = 1): P2[] | null {
  const pa = nearestWater(m, a, keep);
  const pb = nearestWater(m, b, keep);
  const s = cellOf(m, pa);
  const t = cellOf(m, pb);
  const N = m.n * m.n;
  const gs = new Float32Array(N).fill(Infinity);
  const from = new Int32Array(N).fill(-1);
  const done = new Uint8Array(N);
  const [tx, tz] = [t % m.n, (t / m.n) | 0];
  const hz = (c: number) => Math.hypot((c % m.n) - tx, ((c / m.n) | 0) - tz);
  // A binary heap of [f, cell].
  const heap: [number, number][] = [];
  const push = (f: number, c: number) => {
    heap.push([f, c]);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p]![0] <= heap[i]![0]) break;
      [heap[p], heap[i]] = [heap[i]!, heap[p]!];
      i = p;
    }
  };
  const pop = (): number => {
    const top = heap[0]!;
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let k = i;
        if (l < heap.length && heap[l]![0] < heap[k]![0]) k = l;
        if (r < heap.length && heap[r]![0] < heap[k]![0]) k = r;
        if (k === i) break;
        [heap[k], heap[i]] = [heap[i]!, heap[k]!];
        i = k;
      }
    }
    return top[1];
  };
  gs[s] = 0;
  push(hz(s), s);
  while (heap.length) {
    const c = pop();
    if (done[c]) continue;
    done[c] = 1;
    if (c === t) break;
    const x = c % m.n;
    const z = (c / m.n) | 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dz) continue;
        const nx = x + dx;
        const nz = z + dz;
        if (nx < 0 || nz < 0 || nx >= m.n || nz >= m.n) continue;
        const j = nz * m.n + nx;
        if (done[j] || m.clear[j]! < keep) continue;
        // A diagonal may not cut a closed corner.
        if (dx && dz && (m.clear[z * m.n + nx]! < keep || m.clear[nz * m.n + x]! < keep)) continue;
        const narrow = Math.max(0, 4 - m.clear[j]!) * 0.6;
        const gj = gs[c]! + Math.hypot(dx, dz) * (1 + narrow);
        if (gj < gs[j]!) {
          gs[j] = gj;
          from[j] = c;
          push(gj + hz(j), j);
        }
      }
  }
  if (!done[t]) return null;
  const cells: P2[] = [];
  for (let c = t; c !== -1; c = from[c]!) cells.push(centre(m, c));
  cells.reverse();
  cells[0] = pa;
  cells[cells.length - 1] = pb;
  // Pull straight: from each kept point, the farthest later point in open line of sight.
  const pulled: P2[] = [cells[0]!];
  let i = 0;
  while (i < cells.length - 1) {
    let j = cells.length - 1;
    while (j > i + 1 && !lineOpen(m, cells[i]!, cells[j]!, keep)) j--;
    pulled.push(cells[j]!);
    i = j;
  }
  const smoothed = smooth(pulled, 3, 3);
  for (let k = 1; k < smoothed.length; k++)
    if (!lineOpen(m, smoothed[k - 1]!, smoothed[k]!, keep)) return pulled;
  return smoothed;
}

/** A course to sail along by distance: position and heading (radians round y, 0 = toward +z) at `s` tiles in. */
export class Track {
  readonly length: number;
  private cum: number[] = [0];

  constructor(readonly pts: readonly P2[]) {
    for (let i = 1; i < pts.length; i++)
      this.cum.push(this.cum[i - 1]! + Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]));
    this.length = this.cum[this.cum.length - 1] ?? 0;
  }

  at(s: number, out: { x: number; z: number; heading: number }): { x: number; z: number; heading: number } {
    const d = Math.min(this.length, Math.max(0, s));
    let i = 1;
    while (i < this.pts.length - 1 && this.cum[i]! < d) i++;
    const a = this.pts[i - 1] ?? this.pts[0]!;
    const b = this.pts[i] ?? a;
    const seg = this.cum[i]! - this.cum[i - 1]! || 1;
    const t = (d - this.cum[i - 1]!) / seg;
    out.x = a[0] + (b[0] - a[0]) * t;
    out.z = a[1] + (b[1] - a[1]) * t;
    if (b[0] !== a[0] || b[1] !== a[1]) out.heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
    return out;
  }

  /** The last `len` tiles of the course (the whole course if it is shorter). */
  tail(len: number): Track {
    if (this.length <= len) return this;
    const start = this.length - len;
    const p = this.at(start, { x: 0, z: 0, heading: 0 });
    let i = 1;
    while (i < this.pts.length && this.cum[i]! <= start) i++;
    return new Track([[p.x, p.z], ...this.pts.slice(i)]);
  }
}
