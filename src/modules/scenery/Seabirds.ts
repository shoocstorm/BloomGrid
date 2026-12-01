import {
  BufferGeometry,
  ConeGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicNodeMaterial,
  OctahedronGeometry,
  SphereGeometry,
} from 'three/webgpu';
import {
  abs,
  atan,
  attribute,
  clamp,
  cos,
  float,
  fract,
  fwidth,
  length,
  max,
  mix,
  normalGeometry,
  positionGeometry,
  sign,
  sin,
  smoothstep,
  step,
  varying,
  vec2,
  vec3,
} from 'three/tsl';
import type { Node } from 'three/webgpu';
import { hash2 } from '@/sim/random';
import { U } from '@/render/uniforms';
import { GeoBuilder, skyShade, tf } from '@/render/bake';

/**
 * The island's gulls (D-263): loose flocks wheeling over the coasts, one mesh, every motion posed in the vertex
 * shader from `U.clock` (no per-frame uploads). They were two flat white triangles that read as paper planes; a gull
 * reads by its body, head and tail ahead of and behind long tapered wings, by its plumage (a grey mantle, a white
 * body, black wingtips with white mirrors, a yellow beak) and above all by how it flies:
 *
 * - **Wings** are closed cambered blades (grey above, white below, black primaries) that bend in the shader: the arm
 *   strokes about the shoulder, the hand bends further from the wrist and curves to the tip (primaries are a fan of
 *   six finger blades that share the tip's bend), with a twist on the stroke.
 * - **Flap and glide**: bursts of about three beats a second (fast downstroke, the hand lagging), then a glide on
 *   the gull's M (arm raised a little, hand dropped), each bird on its own cycle; the body bobs with the stroke.
 * - **Flight**: each bird wheels round its flock's centre on its own radius, drifting in and out, ahead and back,
 *   and swooping, banked into its turn and pitched with its climb, both taken from its own path.
 *
 * Gull units: wingspan 1, forward +z, up +y; birds are 1.4–1.8 across (a gull many times life size, so one reads
 * from the city view, as the old ones were). Kinds of part (`aPart.x`): 0 body, 1 wing, 2 tail.
 */

/**
 * Where the flocks wheel: orbit centre (fractions of the map), radius (units) and angular speed (rad/s, signed);
 * `min` lifts a flock above something taller than the ground (the civic ring's towers).
 */
export const FLOCKS: { at: readonly [number, number]; r: number; w: number; min?: number }[] = [
  { at: [0.18, 0.3], r: 34, w: 0.16 },
  { at: [0.82, 0.42], r: 40, w: -0.14 },
  { at: [0.6, 0.84], r: 30, w: 0.18 },
  { at: [0.32, 0.8], r: 38, w: -0.15 },
  { at: [0.5, 0.16], r: 36, w: 0.17 },
  // Over the city's heart, above the Aurora Gemini: gulls scavenge the plaza, and the steward sees them every day.
  { at: [0.57, 0.435], r: 34, w: 0.19, min: 66 },
];
/** How far each bird strays from a steady circle: angle (rad), radius and height (units), and the slow swoop. */
const WANDER = { angle: 0.1, radius: 2.5, height: 1, swoop: 2 };
/** Seconds either side of now the heading is sampled for the turn (bank). */
const DT = 0.6;
/** Span range across the wings, in units. */
const SIZE = [1.4, 1.8] as const;

// ── Gull anatomy (gull units) ──────────────────────────────────────────────────────────────────────────────────
/** The shoulder (x, y): where the wing meets the back. */
const SH = [0.028, 0.022] as const;
/** Span where the free primaries begin (the fingers reach the half-span, 0.5). */
const TIP = 0.4;
/** Fraction of the shoulder → `TIP` span where the hand starts to bend. */
const WRIST = 0.55;
/** The tail's root (y, z). */
const TAIL_ROOT = [0.012, -0.16] as const;

const WHITE = 0xf3f5f4;
const MANTLE = 0xa9b4bc;
const BEAK = 0xf2b02a;
const EYE = 0x15110e;
const FEET = 0xe0926a;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const bell = (x: number, at: number, w: number) => Math.exp(-(((x - at) / w) ** 2));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** Wing planform at span fraction `u` (0 at the shoulder, 1 at `TIP`): chord and the leading edge's z. */
const chordAt = (u: number) => 0.125 * (1 + 0.22 * Math.sin(u * Math.PI)) * (1 - 0.9 * u ** 3) + 0.002;
const leadAt = (u: number) => 0.085 + 0.02 * Math.sin(u * Math.PI * 0.9) - 0.1 * u ** 3;
/** The twist axis, 30 % of the chord behind the leading edge. */
const axisAt = (u: number) => leadAt(u) - 0.3 * chordAt(u);
const thickAt = (u: number) => 0.012 * (1 - 0.7 * u);
const camberAt = (u: number, v: number) => 0.006 * (1 - 0.6 * u) * Math.sin(Math.PI * v);
/** Thickness at chord fraction `v`: a rounded leading edge thinning to a sharp trailing one. */
const edge = (v: number) => Math.sin(Math.PI * v) ** 0.7;

interface Sheet {
  nu: number;
  nv: number;
  /** Chord stations (0 leading edge → 1 trailing edge); evenly spaced when unset. */
  vs?: readonly number[];
  pos: (u: number, v: number, top: boolean) => [number, number, number];
  tint: (u: number, v: number, top: boolean) => number;
  part: (p: readonly [number, number, number], u: number) => [number, number, number, number];
}
interface Shape {
  pos: number[];
  tint: number[];
  part: number[];
  idx: number[];
}
const newShape = (): Shape => ({ pos: [], tint: [], part: [], idx: [] });

/**
 * A closed thin surface from a (span, chord) grid: the top face lit from above and the bottom from below, sharing
 * their edges (the thickness falls to nothing at the leading and trailing edges), so it reads from both sides.
 */
function sheet(out: Shape, s: Sheet): void {
  const vAt = (j: number) => s.vs?.[j] ?? j / s.nv;
  for (const top of [true, false])
    for (let i = 0; i <= s.nu; i++)
      for (let j = 0; j <= s.nv; j++) {
        const [u, v] = [i / s.nu, vAt(j)];
        const p = s.pos(u, v, top);
        out.pos.push(...p);
        out.tint.push(s.tint(u, v, top));
        out.part.push(...s.part(p, u));
      }
  const row = s.nv + 1;
  const half = (s.nu + 1) * row;
  // Indices are local to this sheet; the shape may already hold vertices.
  const base = out.pos.length / 3 - half * 2;
  for (let i = 0; i < s.nu; i++)
    for (let j = 0; j < s.nv; j++) {
      const a = base + i * row + j;
      const [c, d, e] = [a + row, a + 1, a + row + 1];
      out.idx.push(a, c, d, d, c, e); // top faces up
      out.idx.push(half + a, half + d, half + c, half + d, half + e, half + c); // bottom faces down
    }
}

function shapeToGeometry(s: Shape): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(s.pos, 3));
  g.setAttribute('tint', new Float32BufferAttribute(s.tint, 1));
  g.setAttribute('aPart', new Float32BufferAttribute(s.part, 4));
  g.setIndex(s.idx);
  g.computeVertexNormals();
  return g;
}

const partWing = (p: readonly [number, number, number]): [number, number, number, number] => [
  1,
  p[2] - axisAt(Math.min(1, (p[0] - SH[0]) / (TIP - SH[0]))),
  0,
  0,
];

/** One wing (the right one, +x): the inner section from the shoulder to `TIP`, then six primaries fanned back. */
function wing(): BufferGeometry {
  const out = newShape();
  const span = (u: number) => SH[0] + u * (TIP - SH[0]);
  sheet(out, {
    nu: 9,
    nv: 4,
    // Bunched at the leading edge, which rounds over its first tenth.
    vs: [0, 0.1, 0.3, 0.6, 1],
    pos: (u, v, top) => [
      span(u),
      SH[1] + camberAt(u, v) + (top ? 1 : -1) * thickAt(u) * 0.5 * edge(v),
      leadAt(u) - v * chordAt(u),
    ],
    // Grey coverts above with black primaries from the wrist out and a white mirror in the black near the tip;
    // white below (a pale grey at the root) with the same black and mirror; a pale trailing edge on the inner
    // wing above. (The mirror is one vertex's lightening: a soft spot the size the mesh can carry.)
    tint: (u, v, top) => {
      const mirror = bell(u, 0.92, 0.05) * bell(v, 0.62, 0.12);
      const trail = smooth(0.86, 0.97, v) * (1 - smooth(0.5, 0.6, u));
      if (!top) return lerp(lerp(0.82, -0.86, smooth(0.62, 0.78, u)), 0.9, mirror * 0.85);
      return lerp(lerp(lerp(0, -0.86, smooth(0.58, 0.74, u)), 0.92, mirror), 0.4, trail);
    },
    part: partWing,
  });
  // Primaries: each a slim blade from the tip's chord, swept back further the further in it lies; white mirrors
  // on the second and third from the outside, above.
  const SWEEP = [10, 24, 38, 52, 66, 80];
  const LEN = [0.1, 0.105, 0.105, 0.095, 0.08, 0.065];
  const [c1, l1] = [chordAt(1), leadAt(1)];
  SWEEP.forEach((deg, k) => {
    const a = (deg * Math.PI) / 180;
    const L = LEN[k]!;
    const zb = l1 - ((k + 0.5) / SWEEP.length) * c1;
    sheet(out, {
      nu: 1,
      nv: 1,
      pos: (u, v, top) => {
        const [x, z] = [u * L, -v * (0.015 * (1 - u) ** 0.7 + 0.0015)];
        return [
          TIP + x * Math.cos(a) + z * Math.sin(a),
          SH[1] + (top ? 1 : -1) * (0.0035 * (1 - u) + 0.0005) * 0.5 * edge(v),
          zb - x * Math.sin(a) + z * Math.cos(a),
        ];
      },
      // Black; the second and third from the outside carry a white mirror at their base, above.
      tint: (u, _v, top) => (top && (k === 1 || k === 2) ? lerp(0.55, -0.86, smooth(0.1, 0.8, u)) : -0.86),
      part: partWing,
    });
  });
  return shapeToGeometry(out);
}

/** The left wing: the right one mirrored (winding turned round so the normals stay outward). */
function mirrored(g: BufferGeometry): BufferGeometry {
  const m = g.clone();
  const p = m.attributes.position!;
  const n = m.attributes.normal!;
  for (let i = 0; i < p.count; i++) {
    p.setX(i, -p.getX(i));
    n.setX(i, -n.getX(i));
  }
  const idx = m.index!;
  for (let i = 0; i < idx.count; i += 3) {
    const b = idx.getX(i + 1);
    idx.setX(i + 1, idx.getX(i + 2));
    idx.setX(i + 2, b);
  }
  return m;
}

/** The body: a lofted egg, plump at the breast and tapering to the tail, white but for the grey mantle. */
function body(): BufferGeometry {
  const rings = 9;
  const segs = 8;
  const pos: number[] = [];
  const tint: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const bulge = Math.sin(Math.PI * t ** 0.9);
    const [rx, ry] = [0.004 + 0.038 * bulge, 0.003 + 0.037 * bulge];
    const [yc, z] = [0.002 + 0.02 * t ** 3, -0.165 + 0.265 * t];
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const s = Math.sin(a);
      pos.push(Math.cos(a) * rx, yc + ry * s * (s < 0 ? 0.92 : 1), z);
      // The mantle is grey over the back from behind the shoulders to the rump; the neck, rump and all below are white.
      const mantle = smooth(-0.5, 0.3, s) * smooth(0.92, 0.6, t) * smooth(0.04, 0.22, t);
      tint.push(0.82 * (1 - mantle));
    }
  }
  const row = segs + 1;
  for (let i = 0; i < rings; i++)
    for (let j = 0; j < segs; j++) {
      const a = i * row + j;
      idx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('tint', new Float32BufferAttribute(tint, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The tail: a thin fan that spreads (the shader widens it while flapping), turned to run back from its root. */
function tail(): BufferGeometry {
  const out = newShape();
  sheet(out, {
    nu: 2,
    nv: 2,
    pos: (u, v, top) => [
      u * 0.085,
      (top ? 1 : -1) * 0.003 * (1 - 0.7 * u) * edge(v),
      (0.5 - v) * (0.03 + 0.045 * u),
    ],
    tint: () => 0,
    part: () => [2, 0, 0, 0],
  });
  // Blade +x (the span) runs back to −z; the chord lies across.
  return shapeToGeometry(out).applyMatrix4(tf(0, TAIL_ROOT[0], TAIL_ROOT[1], -0.06, Math.PI / 2, 0));
}

const EYE_AT = [0.029, 0.048, 0.15] as const;
let parts: {
  body: BufferGeometry;
  head: BufferGeometry;
  beak: BufferGeometry;
  wing: [BufferGeometry, BufferGeometry];
  tail: BufferGeometry;
  eye: BufferGeometry;
  foot: BufferGeometry;
} | null = null;
function gullParts() {
  if (parts) return parts;
  const w = wing();
  const tiny = new OctahedronGeometry(1, 0);
  parts = {
    body: body(),
    head: new SphereGeometry(1, 6, 4).scale(0.036, 0.034, 0.042).translate(0, 0.04, 0.125),
    // Pointing forward and a little down.
    beak: new ConeGeometry(0.0085, 0.06, 5).rotateX(Math.PI / 2 + 0.08).translate(0, 0.036, 0.187),
    wing: [w, mirrored(w)],
    tail: tail(),
    eye: tiny.clone().scale(0.0065, 0.0065, 0.0065).translate(EYE_AT[0], EYE_AT[1], EYE_AT[2]),
    // Webbed feet trailing under the tail.
    foot: tiny.clone().scale(0.011, 0.003, 0.022).rotateY(0.35).translate(0.014, 0.003, -0.2),
  };
  return parts;
}

// ── Flocks ───────────────────────────────────────────────────────────────────────────────────────────────────────
/** One bird: `orbit` = centre x, z, radius, angular speed (signed); `bird` = angle round the centre, radial offset, height, seed. */
export interface Bird {
  orbit: [number, number, number, number];
  bird: [number, number, number, number];
}

/**
 * Every bird of every flock. Each circles its flock's centre on its own radius and angle, strung out along the way
 * round, and flocks fly clear of the ground under their whole circle.
 */
export function flockBirds(S: number, ground: (x: number, z: number) => number): Bird[][] {
  return FLOCKS.map((f, fi) => {
    const h = (k: number) => hash2(fi, k, 3301);
    const [cx, cz] = [f.at[0] * S, f.at[1] * S];
    let top = ground(cx, cz);
    for (let k = 0; k < 4; k++)
      top = Math.max(top, ground(cx + Math.cos(k * 1.57) * f.r, cz + Math.sin(k * 1.57) * f.r));
    const H = Math.max(f.min ?? 22, top + 13) + h(1) * 6;
    const n = 6 + Math.floor(h(2) * 4);
    const start = h(3) * 6.28;
    const birds: Bird[] = [];
    for (let i = 0; i < n; i++) {
      const k = (q: number) => hash2(fi * 23 + i, q, 3307);
      birds.push({
        orbit: [cx, cz, f.r, f.w],
        bird: [
          start + (n > 1 ? i / (n - 1) - 0.5 : 0) * 0.55 + (k(1) - 0.5) * 0.15,
          (k(2) - 0.5) * 11,
          H + (k(3) - 0.5) * 4.5,
          fi * 10 + i + 0.37,
        ],
      });
    }
    return birds;
  });
}

/**
 * Per-bird randomness shared by the shader and the CPU mirror: `k` picks a value in 0..1 from the seed as the
 * fraction of `seed × c`, with `c` the square root of a prime less its integer part. These are rationally independent,
 * so the values spread evenly over the birds (a Weyl sequence), and the product stays small: in f32 it is exact to a
 * few millionths, where the usual `fract(sin(x) · 43758)` hash loses its fraction to rounding and the GPU and the CPU
 * draw different numbers. `k` is one of `R`.
 */
const WEYL = [
  Math.SQRT2 - 1,
  Math.sqrt(3) - 1,
  Math.sqrt(5) - 2,
  Math.sqrt(7) - 2,
  Math.sqrt(11) - 3,
  Math.sqrt(13) - 3,
  Math.sqrt(17) - 4,
  Math.sqrt(19) - 4,
  Math.sqrt(23) - 4,
  Math.sqrt(29) - 5,
  Math.sqrt(31) - 5,
  Math.sqrt(37) - 6,
  Math.sqrt(41) - 6,
] as const;
/** What each hash from the seed decides (the shader uses the same numbers). */
const R = {
  angleRate: 0,
  anglePhase: 1,
  radiusRate: 2,
  radiusPhase: 3,
  heightRate: 4,
  heightPhase: 5,
  swoopPhase: 6,
  cycle: 7,
  burst: 8,
  cyclePhase: 9,
  beatRate: 10,
  beatPhase: 11,
  size: 12,
} as const;
const rnd = (seed: number, k: number) => {
  const x = Math.fround(Math.fround(seed) * Math.fround(WEYL[k]!));
  return x - Math.floor(x);
};

/** Where bird `b` is at `clock` (the shader's path on the CPU), for scripts and anything that points at a gull. */
export function seabirdAt(b: Bird, clock: number): [number, number, number] {
  const [cx, cz, , w] = b.orbit;
  const [phi, rho, h, seed] = b.bird;
  const [w1, w2, w3] = [
    rnd(seed, R.angleRate) * 0.06 + 0.09,
    rnd(seed, R.radiusRate) * 0.07 + 0.11,
    rnd(seed, R.heightRate) * 0.08 + 0.13,
  ];
  const [p1, p2, p3, p4] = [
    rnd(seed, R.anglePhase) * 6.2832,
    rnd(seed, R.radiusPhase) * 6.2832,
    rnd(seed, R.heightPhase) * 6.2832,
    rnd(seed, R.swoopPhase) * 6.2832,
  ];
  const th = phi + clock * w + WANDER.angle * Math.sin(clock * w1 + p1);
  const rad = b.orbit[2] + rho + WANDER.radius * Math.sin(clock * w2 + p2);
  const y = h + WANDER.height * Math.sin(clock * w3 + p3) + WANDER.swoop * Math.sin(clock * 0.07 + p4);
  return [cx + rad * Math.cos(th), y, cz + rad * Math.sin(th)];
}

/** Rotates `v` by roll (about z), then pitch (nose up about x), then yaw to the heading (`tx`, `tz`). */
function pose(
  v: Node<'vec3'>,
  roll: Node<'float'>,
  pitch: Node<'float'>,
  tx: Node<'float'>,
  tz: Node<'float'>,
): Node<'vec3'> {
  const [cr, sr, cp, sp] = [cos(roll), sin(roll), cos(pitch), sin(pitch)];
  const x1 = v.x.mul(cr).sub(v.y.mul(sr));
  const y1 = v.x.mul(sr).add(v.y.mul(cr));
  const y2 = y1.mul(cp).add(v.z.mul(sp));
  const z2 = v.z.mul(cp).sub(y1.mul(sp));
  return vec3(x1.mul(tz).add(z2.mul(tx)), y2, x1.mul(tx.negate()).add(z2.mul(tz)));
}

let shared: MeshBasicNodeMaterial | null = null;

/** The gull material (see the module comment). */
function material(): MeshBasicNodeMaterial {
  if (shared) return shared;
  const O = attribute('aOrbit', 'vec4');
  const B = attribute('aBird', 'vec4');
  const P = attribute('aPart', 'vec4');
  const g = positionGeometry;
  const n0 = normalGeometry as unknown as Node<'vec3'>;
  const t = U.clock;
  const seed = B.w;
  const rndNode = (k: number) => fract(seed.mul(WEYL[k]!));
  const r = R;

  // ── The path: round the flock's centre on the bird's own radius and angle, both drifting, with a slow swoop.
  // (Evaluated three times: now, and either side of now for the heading and the turn.)
  const [w1, w2, w3] = [
    rndNode(r.angleRate).mul(0.06).add(0.09),
    rndNode(r.radiusRate).mul(0.07).add(0.11),
    rndNode(r.heightRate).mul(0.08).add(0.13),
  ];
  const ph1 = rndNode(r.anglePhase).mul(6.2832);
  const ph2 = rndNode(r.radiusPhase).mul(6.2832);
  const ph3 = rndNode(r.heightPhase).mul(6.2832);
  const ph4 = rndNode(r.swoopPhase).mul(6.2832);
  const at = (time: Node<'float'>) => {
    const a1 = time.mul(w1).add(ph1);
    const a2 = time.mul(w2).add(ph2);
    const a3 = time.mul(w3).add(ph3);
    const a4 = time.mul(0.07).add(ph4);
    const th = B.x.add(time.mul(O.w)).add(sin(a1).mul(WANDER.angle));
    const dth = O.w.add(cos(a1).mul(WANDER.angle).mul(w1));
    const r = O.z.add(B.y).add(sin(a2).mul(WANDER.radius));
    const dr = cos(a2).mul(WANDER.radius).mul(w2);
    const vy = cos(a3).mul(WANDER.height).mul(w3).add(cos(a4).mul(WANDER.swoop).mul(0.07));
    const [ct, st] = [cos(th), sin(th)];
    return {
      x: O.x.add(r.mul(ct)),
      y: B.z.add(sin(a3).mul(WANDER.height)).add(sin(a4).mul(WANDER.swoop)),
      z: O.y.add(r.mul(st)),
      vx: dr.mul(ct).sub(r.mul(st).mul(dth)),
      vz: dr.mul(st).add(r.mul(ct).mul(dth)),
      vy,
    };
  };
  const now = at(t);
  const [behind, ahead] = [at(t.sub(DT)), at(t.add(DT))];
  const speed = length(vec2(now.vx, now.vz));
  // Heading as the angle from +z toward +x.
  const psi = atan(now.vx, now.vz);
  // The turn as the signed sine of the heading's swing from behind to ahead (positive: turning right, which is
  // toward −x for a bird facing +z), over the two samples: bank into it, as a real bank (centripetal over gravity).
  const [s0, s1] = [length(vec2(behind.vx, behind.vz)), length(vec2(ahead.vx, ahead.vz))];
  const turnSin = behind.vx
    .mul(ahead.vz)
    .sub(behind.vz.mul(ahead.vx))
    .div(max(s0.mul(s1), 1e-5));
  // Bank into it, a little gentler than a true bank at this speed and radius (a steep one shows the wings edge-on
  // from the city view).
  const roll = clamp(
    atan(
      turnSin
        .div(2 * DT)
        .mul(speed)
        .mul(0.7),
    ),
    -0.9,
    0.9,
  );
  const pitch = clamp(atan(now.vy, speed), -0.45, 0.45);

  // ── Flap and glide: a burst of beats (fast downstroke, the hand lagging), then a glide on the M.
  const burst = fract(t.div(rndNode(r.cycle).mul(6).add(7)).add(rndNode(r.cyclePhase))).div(
    rndNode(r.burst).mul(0.3).add(0.28),
  );
  const env = smoothstep(0, 0.12, burst).mul(float(1).sub(smoothstep(0.82, 1, burst)));
  const ph = t.mul(rndNode(r.beatRate).mul(6.2832).add(16.336)).add(rndNode(r.beatPhase).mul(6.2832));
  const beat = sin(ph).add(sin(ph.mul(2)).mul(0.22));
  const glide = float(1).sub(env);
  const arm = env
    .mul(0.45)
    .mul(beat)
    .add(glide.mul(float(0.1).add(sin(t.mul(0.9).add(seed)).mul(0.05))));
  const hand = env
    .mul(0.55)
    .mul(sin(ph.sub(0.7)))
    .add(glide.mul(float(-0.5).add(sin(t.mul(1.1).add(seed.mul(2))).mul(0.08))));
  const twist = env.mul(cos(ph)).mul(0.25);

  // ── Wing: twist about its pitch axis, the arm's stroke about the shoulder, the hand's bend from the wrist.
  const kind = P.x;
  const isWing = step(0.5, kind).mul(step(kind, 1.5));
  const isTail = step(1.5, kind);
  const side = sign(g.x);
  const span = max(abs(g.x).sub(SH[0]), 0);
  const u = span.div(TIP - SH[0]);
  const yp = g.y.sub(SH[1]);
  const dz = P.y;
  const [ct, st] = [cos(twist), sin(twist)];
  const yt = yp.mul(ct).sub(dz.mul(st));
  const zt = g.z.sub(dz).add(dz.mul(ct)).add(yp.mul(st));
  const [ca, sa] = [cos(arm), sin(arm)];
  const b = hand.mul(smoothstep(WRIST, 1, u));
  const isHand = step(WRIST, u);
  const [cb, sb] = [cos(b), sin(b)];
  const xw = float(WRIST * (TIP - SH[0]));
  const dx = span.sub(xw);
  const hx1 = dx.mul(cb).sub(yt.mul(sb));
  const hy1 = dx.mul(sb).add(yt.mul(cb));
  const xr = mix(span.mul(ca).sub(yt.mul(sa)), xw.mul(ca).add(hx1.mul(ca).sub(hy1.mul(sa))), isHand);
  const yr = mix(span.mul(sa).add(yt.mul(ca)), xw.mul(sa).add(hx1.mul(sa).add(hy1.mul(ca))), isHand);
  const wingP = vec3(side.mul(xr.add(SH[0])), yr.add(SH[1]), zt);
  // Normals: the twist as the positions; the stroke mirrored on the left wing.
  const nyt = n0.y.mul(ct).sub(n0.z.mul(st));
  const nzt = n0.z.mul(ct).add(n0.y.mul(st));
  const ang = side.mul(arm.add(b.mul(isHand)));
  const [cn, sn] = [cos(ang), sin(ang)];
  const wingN = vec3(n0.x.mul(cn).sub(nyt.mul(sn)), n0.x.mul(sn).add(nyt.mul(cn)), nzt);

  // ── Tail: spread and lowered a little while flapping, about its root.
  const tp = env.mul(-0.12);
  const [cpt, spt] = [cos(tp), sin(tp)];
  const [ty, tzc] = [g.y.sub(TAIL_ROOT[0]), g.z.sub(TAIL_ROOT[1])];
  const tailP = vec3(
    g.x.mul(env.mul(0.35).add(1)),
    ty.mul(cpt).sub(tzc.mul(spt)).add(TAIL_ROOT[0]),
    tzc.mul(cpt).add(ty.mul(spt)).add(TAIL_ROOT[1]),
  );

  // Assemble: the body bobs with the stroke; scale, then fly.
  const local = mix(mix(g, wingP, isWing), tailP, isTail).add(
    vec3(0, env.mul(sin(ph.sub(1.1))).mul(0.02), 0),
  );
  const size = rndNode(r.size)
    .mul(SIZE[1] - SIZE[0])
    .add(SIZE[0]);
  const [tx, tz] = [sin(psi), cos(psi)];
  const world = vec3(now.x, now.y, now.z).add(pose(local.mul(size), roll, pitch, tx, tz));
  const worldN = pose(mix(n0, wingN, isWing), roll, pitch, tx, tz);

  // An eye is a few pixels across at most from the city view: fade it into the head before it shrinks under a
  // pixel (no dark speck stepping between pixels), and keep it whole up close.
  const vEye = varying(P.w);
  const px = length(fwidth(positionGeometry));
  const col = mix(attribute('color', 'vec3'), vec3(0.95, 0.96, 0.96), vEye.mul(smoothstep(0.012, 0.03, px)));

  const m = new MeshBasicNodeMaterial({ side: DoubleSide });
  m.positionNode = world;
  m.colorNode = skyShade(col, worldN);
  shared = m;
  return m;
}

/** Adds one gull to `b`, flying the orbit `bird` describes. */
function addGull(b: GeoBuilder, bird: Bird): void {
  const p = gullParts();
  const ex = { aOrbit: [...bird.orbit], aBird: [...bird.bird] };
  const body = { ...ex, aPart: [0, 0, 0, 0] };
  b.add(p.body, tf(0, 0, 0), MANTLE, 0, body);
  b.add(p.head, tf(0, 0, 0), WHITE, 0, body);
  b.add(p.beak, tf(0, 0, 0), BEAK, 0, body);
  b.add(p.foot, tf(0, 0, 0), FEET, 0, body);
  b.add(p.foot, tf(0, 0, 0, 0, 0, 0, -1, 1, 1), FEET, 0, body);
  b.add(p.tail, tf(0, 0, 0), WHITE, 0, { ...ex, aPart: [2, 0, 0, 0] });
  for (const s of [1, -1]) {
    b.add(p.eye, tf(0, 0, 0, 0, 0, 0, s, 1, 1), EYE, 0, { ...ex, aPart: [0, 0, 0, 1] });
    // The wings carry their own span and chord data per vertex.
    b.add(p.wing[s > 0 ? 0 : 1]!, tf(0, 0, 0), MANTLE, 0, ex);
  }
}

/** One gull at the origin, at rest (the model as the flocks bake it; for tests). */
export function gullModel(): BufferGeometry {
  const b = new GeoBuilder({ aOrbit: 4, aBird: 4, aPart: 4 });
  addGull(b, { orbit: [0, 0, 1, 0], bird: [0, 0, 0, 0.37] });
  return b.build();
}

/**
 * Every gull over the island: one mesh, one draw call. `ground` gives the terrain height so the flocks clear it.
 */
export class Seabirds {
  readonly mesh: Mesh;

  constructor(S: number, ground: (x: number, z: number) => number) {
    const b = new GeoBuilder({ aOrbit: 4, aBird: 4, aPart: 4 });
    for (const flock of flockBirds(S, ground)) for (const bird of flock) addGull(b, bird);
    this.mesh = new Mesh(b.build(), material());
    this.mesh.frustumCulled = false;
    this.mesh.name = 'seabirds';
  }
}

/** A small flock wheeling round the origin (the model gallery's stage): six gulls in a 5-unit circle 1.6 up. */
export function gullFlock(): Mesh {
  const b = new GeoBuilder({ aOrbit: 4, aBird: 4, aPart: 4 });
  const birds: Bird[] = [];
  for (let i = 0; i < 6; i++) {
    const k = (q: number) => hash2(i, q, 3307);
    birds.push({
      orbit: [0, 0, 2.4, 0.42],
      bird: [
        0.2 + (i / 5 - 0.5) * 0.5 + (k(1) - 0.5) * 0.1,
        (k(2) - 0.5) * 0.8,
        1.6 + (k(3) - 0.5) * 0.6,
        i + 0.37,
      ],
    });
  }
  for (const bird of birds) addGull(b, bird);
  const mesh = new Mesh(b.build(), material());
  mesh.frustumCulled = false;
  mesh.name = 'gallery.gull';
  return mesh;
}
