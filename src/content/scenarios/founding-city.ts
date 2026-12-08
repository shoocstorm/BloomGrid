import { defineScenario, type ScenarioBuilder, type ZoneKind } from '../types';

/** Map size the founding city was designed on: on larger maps its towns keep this tile size. */
const DESIGN_SIZE = 384;

/** Shrinks a normalised rectangle around its centre so it keeps its DESIGN_SIZE footprint in tiles. */
function fit(size: number, x0: number, z0: number, x1: number, z1: number): [number, number, number, number] {
  const k = Math.min(1, DESIGN_SIZE / size);
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  return [cx - ((x1 - x0) / 2) * k, cz - ((z1 - z0) / 2) * k, cx + ((x1 - x0) / 2) * k, cz + ((z1 - z0) / 2) * k];
}

/** A district: road grid over a rectangle (normalised 0..1 map coords) filled with weighted buildings. */
/** A gridded district; `first` runs once its streets are down, before the lots fill (for buildings that need a pick). */
function district(b: ScenarioBuilder, x0: number, z0: number, x1: number, z1: number, spacing: number, weights: Record<string, number>, density = 0.9, first?: () => void) {
  const S = b.size;
  [x0, z0, x1, z1] = fit(S, x0, z0, x1, z1);
  const [ax, az, bx, bz] = [x0 * S, z0 * S, x1 * S, z1 * S].map(Math.round) as [number, number, number, number];
  for (let z = az; z <= bz; z += spacing) b.road(ax, z, bx, z);
  for (let x = ax; x <= bx; x += spacing) b.road(x, az, x, bz);
  first?.();
  return b.fill(ax, az, bx, bz, weights, density);
}

/**
 * Places `id` on the free street-side lot in tile rect [x0, z0, x1, z1] nearest the sea (Chebyshev distance from
 * its footprint, checked out to 8 tiles; ties go north-west first). Returns the lot's north-west tile, or null.
 */
function byTheSea(b: ScenarioBuilder, [x0, z0, x1, z1]: [number, number, number, number], id: string): [number, number] | null {
  const [w, d] = b.footprint(id);
  const R = 8;
  const seaGap = (x: number, z: number) => {
    for (let r = 1; r <= R; r++)
      for (let j = z - r; j <= z + d - 1 + r; j++)
        for (let i = x - r; i <= x + w - 1 + r; i++) {
          if (j !== z - r && j !== z + d - 1 + r && i !== x - r && i !== x + w - 1 + r) continue;
          if (!b.isLand(i, j)) return r;
        }
    return R + 1;
  };
  const lots: [number, number, number][] = [];
  for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (b.isLand(x, z)) lots.push([seaGap(x, z), x, z]);
  lots.sort((p, q) => p[0] - q[0] || p[2] - q[2] || p[1] - q[1]);
  const lot = lots.find(([, x, z]) => b.fill(x, z, x + 1, z + 1, { [id]: 1 }, 1, 1) > 0);
  return lot ? [lot[1], lot[2]] : null;
}

/** Street spacing of the hero district's grid: blocks of GRID - 1 tiles, the centrepiece's footprint. */
export const GRID = 15;
/** Blocks west/east of the centre block, north of it and south of it (the south edge stops short of downtown). */
export const [GRID_W, GRID_N, GRID_S] = [4, 4, 3];

/**
 * Quarters of the hero district as block rectangles [i0, j0, i1, j1] (block (0, 0) is the Aurora Gemini's, +i east,
 * +j south), each with its heroes in order of importance. A hero takes the free block nearest the spire in
 * its quarter (any block if the quarter is full or flooded on this seed); blocks left over stay empty lots,
 * streets already in place, for future heroes: add an id to a quarter to build one. Quarters follow the render
 * chunks (the spire sits on their corner), and heroes sharing an unusual piece (timber, algae tanks) share a
 * quarter, so each piece type stays one batch in as few chunks as possible (D-034). A pair [workplace, home]
 * puts a big housing hero straight across the street from its workplace: a home sends all its road commuters to
 * the nearest workplace in one stream, which jams every tile of the trip, so that trip must be short.
 */
const QUARTERS: { name: string; zone: ZoneKind; blocks: [number, number, number, number]; heroes: (string | [string, string])[] }[] = [
  // Civic ring around the Aurora Gemini's plaza (D-135); the Solstice Fountain (D-264) takes the block north of the twins.
  { name: 'Civic Ring', zone: 'civic', blocks: [-1, -1, 1, 1], heroes: ['solstice-fountain', 'helix-spire', 'hanging-gardens', 'sky-ark', 'cloud-domes', 'quartz-spire', 'nautilus-library', 'harmony-gate', 'skylane-nexus'] },
  // Skyline hill (north-east): towers, homes and the skyport.
  { name: 'Skyline Hill', zone: 'living', blocks: [1, -4, 4, 0], heroes: ['dragonfly-port', ['glass-pine', 'vertical-forest'], 'moss-monolith', 'coral-arcology', 'lotus-pagoda', 'rain-vortex', 'bloom-eye', 'fog-harp'] },
  // The exchange (south-east), toward downtown: trade, science and the algae works; the Aegis Watch Precinct, the
  // police HQ, looks out toward the bay its drones patrol (D-138).
  { name: 'The Exchange', zone: 'work', blocks: [1, 1, 4, 3], heroes: ['zephyr-airport', 'seedpod-labs', 'bloom-clock', 'starlight-observatory', 'algae-lantern', 'wavecrest-gallery', 'sunset-amphitheatre', 'corkscrew-orchard', 'aegis-precinct'] },
  // Garden quarter (south-west): timber halls, gardens and markets.
  { name: 'Garden Quarter', zone: 'parks', blocks: [-4, 1, -1, 3], heroes: ['elder-banyan', 'levitating-gardens', 'bamboo-cathedral', 'canopy-skywalk', 'moonflower-hall', 'habitat-cascade', 'mycelium-towers', 'solar-sail-bazaar', 'aeolian-reeds'] },
  // Working hills (north-west), by the lake: food, water, energy and baths; the (smaller) Wellspring Spire takes
  // the last block here, well clear of the twins it used to stand in for (D-135).
  { name: 'Working Hills', zone: 'utility', blocks: [-4, -4, -1, 0], heroes: ['great-noria', 'rice-terraces', 'heliostat-array', 'kite-meadow', 'honeycomb-apiary', 'travertine-baths', 'wellspring-spire'] },
];

/** All hero ids on the grid, for tests. */
export const HERO_IDS = QUARTERS.flatMap((q) => q.heroes.flat());

/** An Aeroline station: its point on the line, the line's axis there, and its street-side building (D-041). */
export interface AerolineStation {
  name: string;
  x: number;
  z: number;
  /** Building north-west tile and rotation (rot turns its local -z, the platform side, toward the line). */
  bx: number;
  bz: number;
  rot: number;
}

/**
 * The Aeroline maglev loop (D-041): an elevated ring on the grid's streets round the hero district, through
 * Hillcrest, Eastgate, Bayfront (out over the bay) and Westbrook. Corners (tile centres of street lines, in loop
 * order) are rounded with `radius`; each station sits mid-block with its building on the loop's inner side.
 */
export function aerolineRoute(size: number): { corners: [number, number][]; radius: number; stations: AerolineStation[] } {
  const sx = Math.round(size / 2 - 7);
  const L = (i: number) => sx - 1 + GRID * i + 0.5;
  const mid = (i: number) => sx - 1 + GRID * i + 8; // centre of the block after line i
  const [w, e, n, s] = [L(-7), L(7), L(-6), L(8)];
  return {
    corners: [
      [w, n],
      [e, n],
      [e, s],
      [w, s],
    ],
    radius: 26,
    stations: [
      { name: 'Hillcrest', x: mid(0), z: n, bx: mid(0) - 3, bz: n + 0.5, rot: 0 },
      { name: 'Eastgate', x: e, z: mid(0), bx: e - 4.5, bz: mid(0) - 3, rot: 1 },
      { name: 'Bayfront', x: mid(-1), z: s, bx: mid(-1) - 3, bz: s - 4.5, rot: 2 },
      { name: 'Westbrook', x: w, z: mid(1), bx: w + 0.5, bz: mid(1) - 3, rot: 3 },
    ],
  };
}

type Mix = (ring: number) => [Record<string, number>, number];
interface Town {
  /** Sides whose streets run on to the shore ('n', 'e', 's', 'w'): waterfront streets, and sites for water works. */
  shore?: string;
  name: string;
  /** Block rectangle [i0, j0, i1, j1] on the hero district's grid. */
  blocks: [number, number, number, number];
  /** Buildings and density by ring (Chebyshev block distance from the spire). */
  mix: Mix;
  /** Percentage of blocks kept as parks. */
  parks: number;
  /** Grid lines that bridge water: column indices i (x) and row indices j (z). */
  bridges?: { x?: number[]; z?: number[] };
  /** Service-lane spacing inside blocks (solar farm rows). */
  lanes?: number;
  /** What the town is for, and its sub-areas planned for something else (named and filled first). */
  zone: ZoneKind;
  zones?: SubZone[];
}

/** A planned sub-area of a town (D-049): its own name, purpose and building mix. */
interface SubZone {
  name: string;
  zone: ZoneKind;
  blocks: [number, number, number, number];
  mix: Mix;
  parks?: number;
}

/**
 * Living zones (D-049, D-155): homes in three densities by ring, so the city reads as one that grew from its
 * centre: inner blocks are a near-continuous street wall of towers with corner studios and a park now and then,
 * the middle rings mix towers and houses, and the edge is houses with gardens between. Jobs live in the work and
 * industry zones; the few studios inside the inner rings are corner shops.
 */
const homes: Mix = (ring) =>
  ring <= 5
    ? [{ 'canopy-tower': 3, 'garden-residence': 3, 'living-studio': 1, 'pocket-park': 1, 'vertical-farm': 1 }, 0.92]
    : ring <= 7
      ? [{ 'canopy-tower': 2, 'garden-residence': 4, 'pocket-park': 2, 'vertical-farm': 1 }, 0.82]
      : [{ 'garden-residence': 5, 'pocket-park': 3 }, 0.68];
const offices: Mix = () => [{ 'greenhouse-hub': 3, 'living-studio': 4, 'vertical-farm': 2, 'pocket-park': 1 }, 0.92];
const factories: Mix = () => [
  { 'mycelium-brickworks': 2, 'kelp-refinery': 1, 'solar-glass-foundry': 2, 'circular-reclaimery': 2, 'drone-fabricator': 2, 'phyto-garden': 3 },
  0.85,
];
const venues: Mix = () => [{ 'lotus-pavilion': 2, 'living-studio': 2, 'eco-playground': 2, 'pocket-park': 2 }, 0.8];
const sport: Mix = () => [{ 'sports-fields': 3, 'climbing-tower': 1, 'pocket-park': 3 }, 0.65];

/**
 * The towns round the hero district, on its grid. Bayfront (downtown) must stay first, Eastgate second and
 * Westbrook third: landmarks are placed in them by index.
 */
const TOWNS: Town[] = [
  {
    name: 'Bayfront',
    blocks: [-3, 4, 4, 7],
    // Downtown: a tower skyline on the bay, studios at the corners.
    mix: () => [{ 'canopy-tower': 4, 'garden-residence': 2, 'living-studio': 1, 'pocket-park': 1, 'vertical-farm': 1 }, 0.9],
    parks: 8,
    bridges: { z: [5, 7] },
    shore: 's',
    zone: 'living',
    // Downtown's east half: offices by the river, and the waterfront venues facing Bloomtopia's bridge.
    zones: [
      { name: 'Harbour Commons', zone: 'work', blocks: [1, 4, 4, 5], mix: offices, parks: 4 },
      { name: 'Lumen Promenade', zone: 'leisure', blocks: [1, 6, 4, 7], mix: venues, parks: 10 },
    ],
  },
  {
    name: 'Eastgate',
    blocks: [5, -3, 9, 3],
    mix: homes,
    parks: 12,
    shore: 'e',
    zone: 'living',
    zones: [{ name: 'Meridian Arena', zone: 'sports', blocks: [5, 2, 9, 3], mix: sport, parks: 6 }],
  },
  {
    name: 'Westbrook',
    blocks: [-10, -1, -5, 3],
    mix: homes,
    parks: 12,
    shore: 'ws',
    zone: 'living',
    // Factories on the west shore by the Foundry Islet bridge, downwind and a short commute from Westbrook.
    zones: [{ name: 'Westport Works', zone: 'industry', blocks: [-10, 1, -9, 3], mix: factories, parks: 0 }],
  },
  { name: 'Hillcrest', blocks: [-3, -8, 3, -5], mix: homes, parks: 14, shore: 'n', zone: 'living' },
];
const subZoneAt = (t: Town, i: number, j: number) =>
  t.zones?.find(({ blocks: [i0, j0, i1, j1] }) => i >= i0 && i <= i1 && j >= j0 && j <= j1);
/** The Sunfield solar farm, north-west of Westbrook (its south street is Westbrook's north street), two block rows deep (D-155). */
const UTILITY: Town[] = [{ name: 'Sunfield', blocks: [-9, -3, -7, -2], mix: () => [{}, 0], parks: 0, lanes: 6, zone: 'utility' }];

/** Steepest step between neighbouring blocks' terraces: streets refuse tiles that climb more than 0.9. */
const TERRACE_STEP = 0.8;

/**
 * Builds the hero district around the centre block at (sx, sz): grades every block into a terrace (each as
 * close to its ground as the TERRACE_STEP limit allows, so the streets between them stay drivable and the
 * empty lots are ready to build on), places the Aurora Gemini (D-135), then the heroes of QUARTERS. Each hero sits
 * flush with the street on its block's side facing away from the centre, long side along it. Returns the blocks
 * (`i,j`) built on, or null if the twins won't fit.
 */
function heroDistrict(b: ScenarioBuilder, sx: number, sz: number): Set<string> | null {
  const n = GRID - 1;
  const ring = (i: number, j: number) => Math.max(Math.abs(i), Math.abs(j)) * 100 + Math.abs(i) + Math.abs(j);
  const blocks = (i0: number, j0: number, i1: number, j1: number) => {
    const out: [number, number][] = [];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) out.push([i, j]);
    return out.sort((p, q) => ring(...p) - ring(...q));
  };
  const all = blocks(-GRID_W, -GRID_N, GRID_W, GRID_S);
  // Terrace heights: each block's mean ground, pulled into a TERRACE_STEP-Lipschitz surface (the midpoint of
  // its lower and upper Lipschitz envelopes) over Chebyshev block distance.
  const mean = all.map(([i, j]) => {
    let [sum, k] = [0, 0];
    for (let z = sz + GRID * j; z <= sz + GRID * j + n; z++)
      for (let x = sx + GRID * i; x <= sx + GRID * i + n; x++) {
        const h = b.height(x, z);
        if (h > 0.05) [sum, k] = [sum + h, k + 1];
      }
    return k ? sum / k : NaN;
  });
  all.forEach(([i, j], a) => {
    if (Number.isNaN(mean[a]!)) return;
    let [lo, hi] = [-Infinity, Infinity];
    all.forEach(([i2, j2], c) => {
      const d = TERRACE_STEP * Math.max(Math.abs(i - i2), Math.abs(j - j2));
      if (Number.isNaN(mean[c]!)) return;
      lo = Math.max(lo, mean[c]! - d);
      hi = Math.min(hi, mean[c]! + d);
    });
    b.level(sx + GRID * i, sz + GRID * j, sx + GRID * i + n - 1, sz + GRID * j + n - 1, 3, (lo + hi) / 2);
  });
  if (!b.building('aurora-gemini', sx, sz, 0)) return null;

  const land = (x: number, z: number, w: number, d: number) => {
    for (let k = z; k < z + d; k++) for (let m = x; m < x + w; m++) if (!b.isLand(m, k)) return false;
    return true;
  };
  /** Where the hero sits flush with side `side` of block (i, j), long side along that street first. */
  const spots = (id: string, i: number, j: number, side: string) => {
    const [x0, z0] = [sx + GRID * i, sz + GRID * j];
    const [w0, d0] = b.footprint(id, 0);
    const alongX = side === 'n' || side === 's';
    return ((alongX ? w0 >= d0 : d0 >= w0) ? [0, 1] : [1, 0]).map((rot) => {
      const [w, d] = b.footprint(id, rot);
      const x = side === 'w' ? x0 : side === 'e' ? x0 + n - w : x0 + Math.floor((n - w) / 2);
      const z = side === 'n' ? z0 : side === 's' ? z0 + n - d : z0 + Math.floor((n - d) / 2);
      return { x, z, rot, ok: land(x, z, w, d) };
    });
  };
  /** Tries the hero in block (i, j): the side facing away from the spire first (toward the towns its workers come from), then the others. */
  const tryBlock = (id: string, i: number, j: number) => {
    const sides = Math.abs(i) > Math.abs(j) ? (i > 0 ? 'ensw' : 'wnse') : j > 0 ? 'swen' : 'nwes';
    for (const side of sides) for (const p of spots(id, i, j, side)) if (p.ok && b.building(id, p.x, p.z, p.rot)) return true;
    return false;
  };
  /** Tries a pair: the workplace on the south side of block (i, j), the home on the north side of the block below. */
  const tryPair = ([work, home]: [string, string], i: number, j: number) => {
    const p = spots(work, i, j, 's').find((s) => s.ok);
    const q = spots(home, i, j + 1, 'n').find((s) => s.ok);
    if (!p || !q || used.has(`${i},${j + 1}`)) return false;
    return b.building(work, p.x, p.z, p.rot) && b.building(home, q.x, q.z, q.rot);
  };
  const used = new Set(['0,0']);
  for (const q of QUARTERS)
    for (const hero of q.heroes)
      for (const [i, j] of [...blocks(...q.blocks), ...all]) {
        if (used.has(`${i},${j}`)) continue;
        if (typeof hero === 'string' ? !tryBlock(hero, i, j) : !tryPair(hero, i, j)) continue;
        used.add(`${i},${j}`);
        if (typeof hero !== 'string') used.add(`${i},${j + 1}`);
        break;
      }
  return used;
}

/**
 * Levels the islet round (cx, cz) and opens Bloomtopia (36 × 16) on it, gate north toward the bridge, nudging
 * it a few tiles if the islet's shore cuts a corner on this seed. Returns its north-west tile, or null.
 */
function bloomtopia(b: ScenarioBuilder, cx: number, cz: number): [number, number] | null {
  const [w, d] = b.footprint('bloomtopia');
  for (const [ox, oz] of [[0, 0], [0, -2], [0, 2], [-2, 0], [2, 0], [-3, -2], [3, -2], [-3, 2], [3, 2]] as const) {
    const [x, z] = [cx - w / 2 + ox, cz - d / 2 + 1 + oz];
    let dry = true;
    for (let k = z; k < z + d && dry; k++) for (let m = x; m < x + w && dry; m++) dry = b.isLand(m, k);
    if (!dry) continue;
    b.level(x, z, x + w - 1, z + d - 1, 2);
    if (b.building('bloomtopia', x, z, 0)) return [x, z];
  }
  return null;
}

/**
 * The founding city: one planned grid round the Aurora Gemini twin towers, with the hero district at its heart, Bayfront
 * (downtown) down the river to the bay, Eastgate, Westbrook and Hillcrest round it (TOWNS), the Sunfield solar farm,
 * an industrial islet and Bloomtopia on bridged islets. Laid out on the 512 map's tile grid (only the industrial islet
 * still uses `fit`). Deliberately left a little short on water so the steward has something to fix in the first
 * minutes.
 */
export default defineScenario({
  id: 'founding-city',
  name: 'The Founding City',
  description: 'A young island city around the bay: thriving, but its water and food supply are already stretched.',
  credits: 12000,
  build(b) {
    const S = b.size;
    const SP = 14;
    const sx = Math.round(S / 2 - SP / 2);
    const sz = sx;
    const lineX = (i: number) => sx - 1 + GRID * i;
    const lineZ = (j: number) => sz - 1 + GRID * j;
    const P = (x: number, z: number): [number, number] => [Math.round(x * S), Math.round(z * S)];
    type Rect = [number, number, number, number];
    /** Tiles of block rectangle [i0, j0, i1, j1], inside its streets. */
    const tiles = ([i0, j0, i1, j1]: Rect): Rect => [lineX(i0) + 1, lineZ(j0) + 1, lineX(i1 + 1) - 1, lineZ(j1 + 1) - 1];
    const fillRect = ([x0, z0, x1, z1]: Rect, weights: Record<string, number>, density = 1, limit = Infinity) => b.fill(x0, z0, x1 + 1, z1 + 1, weights, density, limit);

    // Bridges to the islets. The south islet is Bloomtopia, the amusement park: fenced, its gate facing the
    // bridge from downtown's bay street (its forecourt is drawn last, so the utility sweeps leave the gate alone).
    const park = bloomtopia(b, ...P(0.493, 0.862));
    if (park) b.road(park[0] + 18, lineZ(6), park[0] + 18, park[1] - 1, true);

    // The hero district: one street grid of GRID-tile blocks centred on the Aurora Gemini, which fills block
    // (0, 0) at the island's exact centre where the river rises; the Wellspring Spire moved out to the Working Hills.
    // Heroes are placed now (so the utility sweeps count them) but the grid's streets are drawn last, so the
    // sweeps never fill its lots.
    const heroBlocks = heroDistrict(b, sx, sz);
    const spire = heroBlocks !== null;

    // The towns continue the hero district's grid on every side, so the island reads as one planned city: blocks
    // are lined with buildings round a green courtyard, densest by the centre and the bay, thinning toward the
    // coast, with a park block here and there. The corners between them stay countryside.
    const all = [...TOWNS, ...UTILITY];
    for (const t of all) {
      const [i0, j0, i1, j1] = t.blocks;
      for (let i = i0; i <= i1 + 1; i++) b.road(lineX(i), lineZ(j0), lineX(i), lineZ(j1 + 1), t.bridges?.x?.includes(i));
      for (let j = j0; j <= j1 + 1; j++) b.road(lineX(i0), lineZ(j), lineX(i1 + 1), lineZ(j), t.bridges?.z?.includes(j));
      // Service lanes inside the solar farm's blocks: rows of panels.
      if (t.lanes)
        for (let k = lineX(i0) + t.lanes; k < lineX(i1 + 1); k += t.lanes) {
          if ((k - lineX(0)) % GRID) b.road(k, lineZ(j0), k, lineZ(j1 + 1));
        }
      // Mid-block service lanes through the work, industry and entertainment zones (D-049): four lots per block (wide enough
      // for a factory), and every workplace gets more entrances, so the morning arrivals spread over more road.
      for (const z of t.zones ?? []) {
        if (z.zone !== 'work' && z.zone !== 'industry' && z.zone !== 'leisure') continue;
        const [a0, c0, a1, c1] = z.blocks;
        for (let i = a0; i <= a1; i++) b.road(lineX(i) + 7, lineZ(c0), lineX(i) + 7, lineZ(c1 + 1));
        for (let j = c0; j <= c1; j++) b.road(lineX(a0), lineZ(j) + 7, lineX(a1 + 1), lineZ(j) + 7);
      }
    }
    // Waterfront streets: the outer streets run on until the shore.
    const shoreRoads: [x: number, z: number, dx: number, dz: number, n: number][] = [];
    const toShore = (x: number, z: number, dx: number, dz: number) => {
      let n = 0;
      while (n < 90 && b.isLand(x + dx * (n + 1), z + dz * (n + 1))) n++;
      if (n > 0) b.road(x, z, x + dx * n, z + dz * n);
      shoreRoads.push([x, z, dx, dz, n]);
    };
    for (const t of TOWNS) {
      const [i0, j0, i1, j1] = t.blocks;
      for (const side of t.shore ?? '') {
        if (side === 'n' || side === 's') for (let i = i0; i <= i1 + 1; i++) toShore(lineX(i), lineZ(side === 'n' ? j0 : j1 + 1), 0, side === 'n' ? -1 : 1);
        else for (let j = j0; j <= j1 + 1; j++) toShore(lineX(side === 'w' ? i0 : i1 + 1), lineZ(j), side === 'w' ? -1 : 1, 0);
      }
    }
    // Islet bridges leave from the towns' corners: west to the industrial islet, north-east to the rustic one.
    b.road(lineX(-10), lineZ(4), ...P(0.1, 0.66), true);
    b.road(lineX(10), lineZ(-3), ...P(0.84, 0.2), true);

    // Landmarks first, while their land is open: the Supertree Grove in downtown's west, the Lotus Arts Pavilion
    // on the bay, Pod Docks, the Drone Hive downtown and an Eco-Playground in Westbrook.
    const [down, west] = [TOWNS[0]!, TOWNS[2]!];
    // Aeroline stations (the line itself is drawn above the streets by the aeroline module).
    const line = aerolineRoute(S);
    for (const st of line.stations) b.building('aeroline-station', st.bx, st.bz, st.rot);
    // The two lot rows either side of the line take only low buildings, so nothing rises into the viaduct: inside
    // the towns' and quarters' blocks only (D-155). Where the line crosses open country the rows stay open: homes
    // out there are beyond every dock's reach, and a row of them walking to work is one stream on one street.
    const low = { 'garden-residence': 3, 'pocket-park': 2, 'greenhouse-hub': 1 };
    const blockRects = [...TOWNS.map((t) => tiles(t.blocks)), ...QUARTERS.map((q) => tiles(q.blocks))];
    const fillInBlocks = (r: Rect) => {
      for (const [bx0, bz0, bx1, bz1] of blockRects) {
        const [x0, z0, x1, z1] = [Math.max(r[0], bx0), Math.max(r[1], bz0), Math.min(r[2], bx1), Math.min(r[3], bz1)];
        if (x0 <= x1 && z0 <= z1) fillRect([x0, z0, x1, z1], low);
      }
    };
    for (let i = 0; i < line.corners.length; i++) {
      const [a, c] = [line.corners[i]!, line.corners[(i + 1) % line.corners.length]!].map(([x, z]) => [Math.floor(x), Math.floor(z)]) as [number, number][];
      const [x0, x1, z0, z1] = [Math.min(a[0], c[0]), Math.max(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[1], c[1])];
      for (const k of [-2, 1]) {
        if (z0 === z1) fillInBlocks([x0, z0 + k, x1, z0 + k + 1]);
        else fillInBlocks([x0 + k, z0, x0 + k + 1, z1]);
      }
    }
    // The sky-lane rosette (D-234): Pod Interchanges on two rings round the Skylane Nexus, while their lots are open.
    // The network links them as a flower (`sim/skylanes.ts`): spokes from the Nexus to the inner ring, each ring
    // round itself, and the outer hubs in line with the inner ones or as petal tips between them. The inner ring is
    // a circle through the Dragonfly Skyport (a hub of its own), the outer an ellipse like the island, half a
    // step turned so every other tip falls between two inner hubs. A hub goes on the nearest open lot to its spot.
    const nexus = b.centre('skylane-nexus');
    const port = b.centre('dragonfly-port');
    /** Spots with no lot yet (open country with no street in reach): tried again once the wind farms' roads run. */
    const pendingHubs: [number, number][] = [];
    /** Where each ring hub went (north-west tile), for its access road once the countryside's roads are laid. */
    const placedHubs: [number, number][] = [];
    const hub = (tx: number, tz: number, reach = 9) => {
      for (let r = 0; r <= reach; r++)
        for (let dz = -r; dz <= r; dz++)
          for (let dx = -r; dx <= r; dx++) {
            if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
            const [x, z] = [Math.round(tx - 2) + dx, Math.round(tz - 2) + dz];
            if (b.isLand(x + 2, z + 2) && b.building('pod-interchange', x, z, 0)) return placedHubs.push([x, z]), true;
          }
      return false;
    };
    /**
     * A hub out in open country gets an access road: straight out from the middle of one of its sides to the nearest
     * street within reach (a hub off the road network never opens). Run once the countryside's roads are laid.
     */
    function access(x: number, z: number): void {
      const sides: [number, number, number, number][] = [
        [x + 2, z - 1, 0, -1],
        [x + 2, z + 4, 0, 1],
        [x - 1, z + 2, -1, 0],
        [x + 4, z + 2, 1, 0],
      ];
      for (const [sx2, sz2] of sides) if (b.roadAt(sx2, sz2)) return;
      let best: [number, number, number, number, number] | null = null;
      for (const [sx2, sz2, dx, dz] of sides)
        for (let n = 1; n <= 60; n++) {
          const [px, pz] = [sx2 + dx * n, sz2 + dz * n];
          if (!b.isLand(px, pz)) break;
          if (b.roadAt(px, pz)) {
            if (!best || n < best[4]) best = [sx2, sz2, px - dx, pz - dz, n];
            break;
          }
        }
      if (best) b.road(best[0], best[1], best[2], best[3]);
    }
    if (nexus) {
      const [nx, nz] = nexus;
      const a0 = port ? Math.atan2(port[1] - nz, port[0] - nx) : Math.PI / 6;
      const r1 = port ? Math.min(60, Math.max(40, Math.hypot(port[0] - nx, port[1] - nz))) : 50;
      for (let k = 1; k < 6; k++) {
        const a = a0 + (k * Math.PI) / 3;
        hub(nx + Math.cos(a) * r1, nz + Math.sin(a) * r1);
      }
      if (!port) hub(nx + Math.cos(a0) * r1, nz + Math.sin(a0) * r1);
      for (let k = 0; k < 12; k++) {
        const a = a0 + (k * Math.PI) / 6;
        const [tx, tz] = [nx + Math.cos(a) * 150, nz + Math.sin(a) * 104];
        if (!hub(tx, tz)) pendingHubs.push([tx, tz]);
      }
    }
    fillRect(tiles([-3, 4, -2, 5]), { 'supertree-grove': 1 }, 1, 1);
    b.fill(0.46 * S, 0.66 * S, 0.66 * S, 0.8 * S, { 'lotus-pavilion': 1 }, 1, 1);
    // Meridian Arena's venues first, while their blocks are open: the stadium, the pools and the velodrome.
    // Each takes the first candidate block it fits (terrain and shore vary by seed).
    const arena: [number, number][] = [[7, 2], [6, 2], [8, 2], [7, 3], [6, 3], [8, 3], [5, 2], [9, 2], [5, 3], [9, 3]];
    for (const id of ['bloom-stadium', 'aquatic-centre', 'wind-velodrome'])
      arena.some(([i, j]) => fillRect(tiles([i, j, i, j]), { [id]: 1 }, 1, 1) > 0);
    // Ember Watch stations (D-050) about every fourth block of each town, whatever its zone (reach ≈ 2 blocks).
    // The islets beyond and the open countryside stay uncovered: fires there need the steward's crews.
    for (const t of TOWNS) {
      const [i0, j0, i1, j1] = t.blocks;
      for (let j = j0 + 1; j <= j1; j += 4) for (let i = i0 + 1; i <= i1; i += 4) fillRect(tiles([i, j, i, j]), { 'ember-watch': 1 }, 1, 1);
    }
    // The towns' Pod Interchanges are the sky-lane rosette's (above, D-234): every third block of each living
    // town used to take one, and the trunks between them were a tangle from above (D-049).
    // Pod Docks on every living block: a home's road commuters travel in one stream to the nearest workplace,
    // and with jobs zoned away from homes those streams would jam the streets between, so most fly instead.
    // Work, industry, venue and sport blocks need none (docks lift commuters from homes). A dock reaches 12
    // tiles, so they stand mid-side (D-155): north and south of the dense inner blocks, north elsewhere
    // (D-165: twice that was a dock on every street, and the sky a tangle of lanes); a home beyond every dock's
    // reach walks, and a block of towers walking is the stream that jams a street.
    const dockSides = (i: number, j: number, sides: string) => {
      const [x0, z0, x1, z1] = tiles([i, j, i, j]);
      let n = 0;
      for (const side of sides) {
        const [x, z] =
          side === 'n' ? [x0 + 6, z0] : side === 's' ? [x0 + 6, z1 - 1] : side === 'w' ? [x0, z0 + 6] : [x1 - 1, z0 + 6];
        if (b.building('pod-dock', x, z, 0)) n++;
        else n += fillRect([x0, z0, x1, z1], { 'pod-dock': 1 }, 1, 1);
      }
      return n;
    };
    for (const t of TOWNS) {
      const [i0, j0, i1, j1] = t.blocks;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          if (subZoneAt(t, i, j)) continue;
          const ring = Math.max(Math.abs(i), Math.abs(j));
          dockSides(i, j, ring <= 5 ? 'ns' : 'n');
        }
    }
    fillRect(tiles(down.blocks), { 'flora-hive': 1 }, 1, 1);
    fillRect(tiles(west.blocks), { 'eco-playground': 1 }, 1, 1);
    // Fireworks (D-068): a factory on the Westport waterfront (and one on Foundry Islet below), on the lots
    // nearest the sea, so the nightly shows go up over the water. The works' blocks sit inland, so the factory
    // may take a lot on the waterfront streets west of them: that lot is named Westport Wharf, an industry area.
    const [wi0, wj0, wi1, wj1] = west.zones!.find((z) => z.zone === 'industry')!.blocks;
    const wharfLot = byTheSea(b, [lineX(wi0) - 45, lineZ(wj0) + 1, lineX(wi1 + 1) - 1, lineZ(wj1 + 1) - 1], 'fireworks-factory');
    for (const t of TOWNS) {
      const [i0, j0, i1, j1] = t.blocks;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const ring = Math.max(Math.abs(i), Math.abs(j));
          const sub = subZoneAt(t, i, j);
          const parkBlock = ((((i + 31) * 73856093) ^ ((j + 31) * 19349663)) >>> 0) % 100 < (sub?.parks ?? t.parks);
          const [weights, density] = parkBlock ? [{ 'pocket-park': 3, 'garden-residence': sub ? 0 : 1 }, 0.35] : (sub?.mix ?? t.mix)(ring);
          fillRect(tiles([i, j, i, j]), weights, density);
        }
    }
    // Industrial islet: factories on lots wide enough for them, bioreactors paired with phyto-gardens (clean).
    const isletRect = fit(S, 0.05, 0.6, 0.15, 0.72).map((v) => Math.round(v * S)) as Rect;
    district(b, 0.05, 0.6, 0.15, 0.72, 7, { bioreactor: 2, 'phyto-garden': 3, 'kelp-refinery': 1, 'circular-reclaimery': 1, 'drone-fabricator': 1, 'solar-spire': 1 }, 0.75, () =>
      byTheSea(b, isletRect, 'fireworks-factory'),
    );

    // Wind (D-047): turbines both sides of a road, staggered about a rotor's width apart so blades never cross.
    // Each road joins the highway network, so the farms feed the city grid.
    // About half the founding city's power; the solar sweep below tops up the rest with the usual thin margin.
    const ROTOR_GAP = 9;
    const WIND_TURBINES = 170; // the industry zones draw ≈1 000 more power than the old mixed towns; the spaced Sunfield holds fewer spires (D-165)
    let turbines = 0;
    const turbine = (x: number, z: number) => turbines < WIND_TURBINES && b.building('wind-turbine', x, z) && turbines++;
    /** Turbines beside road tiles `from`..`to` (steps from x, z along dx, dz); both stay beside the road. */
    const windAlong = (x: number, z: number, dx: number, dz: number, from: number, to: number) => {
      for (let k = from; k + 5 <= to; k += ROTOR_GAP) {
        const [ax, az] = [x + dx * k, z + dz * k];
        const [bx, bz] = [x + dx * (k + 4), z + dz * (k + 4)];
        const [ox, oz] = dz === 0 ? [0, 1] : [1, 0];
        turbine(ax - 2 * ox, az - 2 * oz);
        turbine(bx + ox, bz + oz);
      }
    };
    // Windward Isle: the north-east islet becomes a wind farm, three spines off the bridge landing.
    const [wx, wz] = P(0.84, 0.2);
    const isle: Rect = [wx - 38, wz - 15, wx + 36, wz + 16];
    b.road(wx, isle[1] + 5, wx, isle[3] - 5);
    for (const dz of [-9, 0, 9]) {
      let [w, e] = [0, 0];
      while (w < 40 && b.isLand(wx - w - 1, wz + dz)) w++;
      while (e < 40 && b.isLand(wx + e + 1, wz + dz)) e++;
      if (w + e < 8) continue;
      b.road(wx - w + 2, wz + dz, wx + e - 2, wz + dz);
      windAlong(wx - w + 2, wz + dz, 1, 0, 1, w + e - 4);
    }
    // Sea-breeze rows along the longest waterfront streets, past the last town block.
    for (const [x, z, dx, dz, n] of [...shoreRoads].sort((p, q) => q[4] - p[4])) if (n >= 16) windAlong(x, z, dx, dz, 8, n);
    const islet = isletRect;
    fillRect(islet, { 'ember-watch': 1 }, 1, 1);

    // The rosette's outer hubs in open country, now that the wind farms' roads reach them (D-234).
    for (const [tx, tz] of pendingHubs) hub(tx, tz, 14);
    for (const [x, z] of placedHubs) access(x, z);

    // A city that grew from its centre (D-155): the hero district and the blocks round it stand at level 3, the
    // middle rings at level 2 and the edge at level 1, the steps feathered so no street is a hard line between
    // levels. Applied before the sweeps below, which then size power, jobs and food for the grown city. The
    // outlying works (Sunfield, the islets, the wind farm) stay as built.
    if (spire) b.tier(lineX(-GRID_W) + 1, lineZ(-GRID_N) + 1, lineX(GRID_W + 1) - 1, lineZ(GRID_S + 1) - 1, 2);
    for (const t of TOWNS) {
      const [i0, j0, i1, j1] = t.blocks;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const ring = Math.max(Math.abs(i), Math.abs(j));
          const [tier, chance] = ring <= 5 ? [2, 1] : ring === 6 ? [2, 0.55] : ring === 7 ? [1, 1] : ring === 8 ? [1, 0.5] : [0, 0];
          if (tier > 0) b.tier(...tiles([i, j, i, j]), tier, chance);
          // What the feathering left at the lower level keeps the level below it, not level 1.
          if (ring === 6 && chance < 1) b.tier(...tiles([i, j, i, j]), 1);
        }
    }

    // Balance: jobs for most of the labour force, power with a thin margin; water and food left short. Utilities go
    // to their own places: solar panels to the Sunfield, water works to any town or utility shore.
    const towns = TOWNS.map((t) => tiles(t.blocks));
    const sun = tiles(UTILITY[0]!.blocks);
    /** Adds one building per area per sweep until `ok()` or nothing more fits. */
    const sweep = (id: string, ok: () => boolean, where: Rect[]) => {
      while (!ok()) {
        let placed = 0;
        for (const r of where) {
          if (ok()) break;
          placed += fillRect(r, { [id]: 1 }, 1, 1);
        }
        if (!placed) break;
      }
    };
    const t = () => b.totals();
    // Jobs top up in the work and industry zones only, so the living zones stay homes (D-049).
    const zoned = (kind: ZoneKind) => all.flatMap((tw) => (tw.zones ?? []).filter((z) => z.zone === kind).map((z) => tiles(z.blocks)));
    const jobsOk = () => t().jobs > t().population * 0.65 * 0.85;
    sweep('living-studio', jobsOk, [...zoned('work'), ...zoned('leisure')]);
    sweep('greenhouse-hub', jobsOk, zoned('work'));
    sweep('drone-fabricator', jobsOk, [...zoned('industry'), islet]);
    sweep('circular-reclaimery', jobsOk, [...zoned('industry'), islet]);
    // Food: vertical farms in the towns, then as urban farm towers in whatever work-zone lots remain.
    sweep('vertical-farm', () => t().food > t().population * 0.55, [...towns, ...zoned('work')]);
    // 1.12× planned demand: the factories run near full shifts, so live use sits close to the plan.
    // Spires stand a tile apart (never shoulder to shoulder), rows between the farm's service lanes.
    const spaced = (id: string, ok: () => boolean, [x0, z0, x1, z1]: Rect) => {
      const [w, d] = b.footprint(id);
      for (let z = z0; z <= z1 - d + 1 && !ok(); z++)
        for (let x = x0; x <= x1 - w + 1 && !ok(); x++)
          if (b.noBuilding(x - 1, z - 1, x + w, z + d)) b.building(id, x, z);
    };
    const powerOk = () => t().energyProduced > t().energyUsed * 1.16;
    spaced('solar-spire', powerOk, sun);
    spaced('solar-spire', powerOk, islet);
    sweep('water-works', () => t().waterProduced > t().waterUsed * 0.88, [[0, 0, S - 1, S - 1]]);

    if (park) b.road(park[0] + 8, park[1] - 1, park[0] + 28, park[1] - 1, true);

    // Streets of the hero district (gaps where they meet the lake or river; two avenues bridge the river).
    if (spire) {
      const [x0, x1, z0, z1] = [lineX(-GRID_W), lineX(GRID_W + 1), lineZ(-GRID_N), lineZ(GRID_S + 1)];
      for (let i = -GRID_W; i <= GRID_W + 1; i++) b.road(lineX(i), z0, lineX(i), z1);
      for (let j = -GRID_N; j <= GRID_S + 1; j++) b.road(x0, lineZ(j), x1, lineZ(j), j === 2 || j === GRID_S + 1);
      // The hero district's streets are Bloom Boulevards (D-096).
      b.roadLevel(x0, z0, x1, z1, 2);
      // Transit for the whole hero district (D-155): an interchange in every quarter's middle and a dock in every
      // block, now that the streets reach the lots. The Civic Ring and the Garden Quarter house thousands in the
      // Sky Ark, the twins and the Habitat Cascade, and without a dock in reach they walk to the nearest hiring
      // hero in one stream that jams the centre's boulevards.
      // Only blocks a hero stands on: the spare blocks stay empty graded lots for the steward's heroes.
      for (const q of QUARTERS) {
        const [i0, j0, i1, j1] = q.blocks;
        const built: [number, number][] = [];
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (heroBlocks!.has(`${i},${j}`)) built.push([i, j]);
        built.sort((p, q2) => Math.max(Math.abs(p[0]), Math.abs(p[1])) - Math.max(Math.abs(q2[0]), Math.abs(q2[1])));
        // (Their interchanges are the rosette's inner ring, D-234.)
        for (const [i, j] of built) dockSides(i, j, 'n');
      }
      // An Ember Watch station for the centre's living and work quarters.
      for (const q of QUARTERS.filter((qq) => qq.zone === 'living' || qq.zone === 'work')) fillRect(tiles(q.blocks), { 'ember-watch': 1 }, 1, 1);
    }

    // Named areas for the inventory and the inspector, most specific first; their streets included.
    const streets = ([i0, j0, i1, j1]: Rect): Rect => [lineX(i0), lineZ(j0), lineX(i1 + 1), lineZ(j1 + 1)];
    // The towns' inner rings are Bloom Boulevards too (D-155): the grown blocks round the centre fill their
    // streets, and a boulevard carries more before it jams.
    for (const t of TOWNS) {
      const [i0, j0, i1, j1] = t.blocks;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) if (Math.max(Math.abs(i), Math.abs(j)) <= 6) b.roadLevel(...streets([i, j, i, j]), 2);
    }
    if (wharfLot) {
      const n = Math.max(...b.footprint('fireworks-factory'));
      b.nameArea('Westport Wharf', wharfLot[0] - 1, wharfLot[1] - 1, wharfLot[0] + n, wharfLot[1] + n, 'industry');
    }
    if (spire) for (const q of QUARTERS) b.nameArea(q.name, ...streets(q.blocks), q.zone);
    if (park) b.nameArea('Bloomtopia', park[0], park[1], park[0] + b.footprint('bloomtopia')[0] - 1, park[1] + b.footprint('bloomtopia')[1] - 1, 'leisure');
    // Sub-zones before their towns, so their tiles take the more specific name.
    for (const t of all) for (const z of t.zones ?? []) b.nameArea(z.name, ...streets(z.blocks), z.zone);
    for (const t of all) b.nameArea(t.name, ...streets(t.blocks), t.zone);
    // Lots fill from their north-west tile, so a factory on the islet's east or south edge overhangs the rect:
    // the name covers the overhang (the islet is ringed by sea, so nothing else is there).
    b.nameArea('Foundry Islet', islet[0], islet[1], islet[2] + 5, islet[3] + 5, 'industry');
    b.nameArea('Windward Isle', ...isle, 'utility');
  },
});
