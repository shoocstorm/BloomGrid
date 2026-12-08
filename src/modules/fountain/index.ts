import { InstancedBufferAttribute, InstancedMesh, OctahedronGeometry } from 'three/webgpu';
import type { GameModule } from '@/game/context';
import { Building } from '@/ecs/components';
import { FOUNTAIN, getMaterial } from '@/render/materials/library';

/**
 * The Solstice Fountain's water (D-264): five shows that take turns on the clock. Every drop is written once, at the
 * fountain's placement; its flight, the show on stage and the dance of the jets are all closed-form functions of
 * `U.clock` in the `fountainWater` material, so nothing is uploaded per frame. The shows, in order:
 *
 *   0 Ring of Arches    sixteen rim jets throw arches over the basin, a wave running round the ring
 *   1 Dancing Jets      eight basin jets rise and fall out of step, with a tall jet in the middle
 *   2 Tiered Cascade    water spills off each tier's edge into the basin below
 *   3 Crown Geyser      a column from the top tier, with a ring of jets on the middle tier
 *   4 Lumen Mist        a soft ring of mist that takes on a slow palette of colours (best after dark)
 *
 * Drops are emitted in the building's own frame (the recipe's: origin at the centre, ground at y = 0) and placed in
 * world space when the fountain is written. Several fountains share one instanced batch.
 */
const DEF = 'solstice-fountain';
/** Drop capacity across all fountains (≈ 1,900 drops each). */
const CAP = 8192;
const G = FOUNTAIN.gravity;
const TAU = Math.PI * 2;

/** One nozzle: where its drops launch, their launch velocity, how many, and how they move in time. */
interface Jet {
  show: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Seconds for one drop's flight (a jet lands where it left: 2 vy / g). */
  life: number;
  drops: number;
  size: number;
  /** Dance: the velocity swells and sinks by `amp` at `rate` rad/s. */
  amp?: number;
  rate?: number;
  /** Phase of the first drop (0..1) and the spread between drops. */
  phase: number;
  /** Colour (the instance colour; the mist's colour comes from the palette in the shader). */
  color: number;
}

const RGB = (hex: number): [number, number, number] => [
  ((hex >> 16) & 255) / 255,
  ((hex >> 8) & 255) / 255,
  (hex & 255) / 255,
];

/** A jet that lands back where it left, with launch speed `vy` (tiles/s). */
const jetUp = (
  show: number,
  x: number,
  y: number,
  z: number,
  vy: number,
  drops: number,
  size: number,
  color: number,
  phase: number,
  extra: Partial<Jet> = {},
): Jet => ({
  show,
  x,
  y,
  z,
  vx: 0,
  vy,
  vz: 0,
  life: (2 * vy) / G,
  drops,
  size,
  color,
  phase,
  ...extra,
});

/** Every jet of every show, in the fountain's frame. The phases spread drops over each jet's flight. */
function jets(): Jet[] {
  const out: Jet[] = [];
  // 0 Ring of Arches: sixteen rim jets (r 1.12, water at 0.14) throw inward, landing near the centre.
  for (let k = 0; k < 16; k++) {
    const a = (k / 16) * TAU;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const vy = 3.6;
    out.push({
      show: 0,
      x: 1.12 * c,
      y: 0.14,
      z: 1.12 * s,
      vx: -c * 1.0,
      vy,
      vz: -s * 1.0,
      life: (2 * vy) / G,
      drops: 12,
      size: 0.05,
      color: 0xbfefff,
      phase: k / 16,
    });
  }
  // 1 Dancing Jets: eight basin jets, each swelling and sinking at its own rate, and one tall centre jet.
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    out.push(
      jetUp(1, 0.72 * Math.cos(a), 0.14, 0.72 * Math.sin(a), 3.2, 14, 0.036, 0xdaf6ff, k / 8, {
        amp: 0.45,
        rate: 2.2 + 0.3 * (k % 3),
        phase: 0,
      }),
    );
  }
  out.push(jetUp(1, 0, 0.14, 0, 5.4, 12, 0.04, 0xeaf9ff, 0, { amp: 0.22, rate: 1.5 }));
  // 2 Tiered Cascade: streams off each tier's edge, falling into the basin (the Forma model's tier tops: 0.82, 1.15, 1.46).
  for (const [r, z, n, drops, vout, life] of [
    [0.97, 0.82, 16, 8, 0.45, 0.55],
    [0.7, 1.15, 12, 6, 0.35, 0.4],
    [0.46, 1.46, 8, 5, 0.3, 0.45],
  ] as const)
    for (let k = 0; k < n; k++) {
      const a = (k / n) * TAU;
      out.push({
        show: 2,
        x: r * Math.cos(a),
        y: z,
        z: r * Math.sin(a),
        vx: vout * Math.cos(a),
        vy: 0.35,
        vz: vout * Math.sin(a),
        life,
        drops,
        size: 0.044,
        color: 0xcfeaff,
        phase: k / n / drops,
      });
    }
  // 3 Crown Geyser: a tall column from the top tier, and a ring of jets from the middle tier.
  out.push({
    show: 3,
    x: 0,
    y: 1.46,
    z: 0,
    vx: 0,
    vy: 4.6,
    vz: 0,
    life: (2 * 4.6) / G,
    drops: 26,
    size: 0.054,
    color: 0xffffff,
    phase: 0,
  });
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * TAU;
    out.push({
      show: 3,
      x: 0.5 * Math.cos(a),
      y: 1.15,
      z: 0.5 * Math.sin(a),
      vx: 0.3 * Math.cos(a),
      vy: 3.0,
      vz: 0.3 * Math.sin(a),
      life: (2 * 3.0) / G,
      drops: 8,
      size: 0.046,
      color: 0xffffff,
      phase: k / 8 / 8,
    });
  }
  // 4 Lumen Mist: a soft ring of drifting mist around the rim.
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * TAU;
    out.push({
      show: 4,
      x: 1.15 * Math.cos(a),
      y: 0.2,
      z: 1.15 * Math.sin(a),
      vx: 0.12 * Math.cos(a),
      vy: 0.9,
      vz: 0.12 * Math.sin(a),
      life: 2.8,
      drops: 10,
      size: 0.06,
      color: 0xffffff,
      phase: k / 24 / 10,
      amp: 0.3,
      rate: 0.8,
    });
  }
  return out;
}

/** Drops per jet, by show: the sheets and arches are thick, the mist is a cloud. */
const DENSITY = [2, 2, 2, 2, 3] as const;
const SHAPES = jets().map((j) => ({ ...j, drops: j.drops * DENSITY[j.show]! }));
/** Drops per fountain (the same for each). */
const PER_FOUNTAIN = SHAPES.reduce((n, j) => n + j.drops, 0);

/** A deterministic, cheap jitter for the rest of a drop's launch (a fixed function of its index, never `Math.random`). */
const jitter = (i: number) => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

export const solsticeFountainModule: GameModule = {
  id: 'fountain',
  deps: ['world'],
  init(ctx) {
    const geo = new OctahedronGeometry(1, 0);
    geo.deleteAttribute('uv');
    const origin = new InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
    const vel = new InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
    const mods = new InstancedBufferAttribute(new Float32Array(CAP * 4), 4);
    geo.setAttribute('aOrigin', origin);
    geo.setAttribute('aVel', vel);
    geo.setAttribute('aMod', mods);
    const mesh = new InstancedMesh(geo, getMaterial('fountainWater'), CAP);
    const tint = new InstancedBufferAttribute(new Float32Array(CAP * 3), 3);
    mesh.instanceColor = tint;
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.name = 'solstice-fountains';
    ctx.scene.add(mesh);

    /** Fountains standing now (not veiled by a replay). */
    const fountains: number[] = [];
    const write = () => {
      let n = 0;
      const { grid } = ctx.city;
      for (const eid of fountains) {
        if (n + PER_FOUNTAIN > CAP) break;
        const [w, d] = [Building.w[eid]!, Building.d[eid]!];
        const [x0, z0] = [Building.x[eid]!, Building.z[eid]!];
        const [cx, cz] = [x0 + w / 2, z0 + d / 2];
        const y = grid.padOver(x0, z0, w, d);
        for (const j of SHAPES) {
          const [r, g, b] = RGB(j.color);
          for (let k = 0; k < j.drops; k++, n++) {
            const i = n * 4;
            // The drop's phase: its jet's, plus its place in the jet's stream (jittered a little, so no two line up).
            const ph = (j.phase + (k / j.drops) * 0.999 + jitter(n) * 0.004) % 1;
            origin.array[i] = cx + j.x;
            origin.array[i + 1] = y + j.y;
            origin.array[i + 2] = cz + j.z;
            origin.array[i + 3] = j.show;
            vel.array[i] = j.vx;
            vel.array[i + 1] = j.vy;
            vel.array[i + 2] = j.vz;
            vel.array[i + 3] = j.life;
            mods.array[i] = j.amp ?? 0;
            mods.array[i + 1] = j.rate ?? 0;
            mods.array[i + 2] = ph;
            mods.array[i + 3] = j.size * (0.85 + 0.3 * jitter(n + 7));
            const c = n * 3;
            tint.array[c] = r;
            tint.array[c + 1] = g;
            tint.array[c + 2] = b;
          }
        }
      }
      mesh.count = n;
      for (const a of [origin, vel, mods]) a.needsUpdate = true;
      tint.needsUpdate = true;
    };
    const isFountain = (eid: number) => ctx.city.buildingDef(eid).id === DEF;
    const rebuild = () => {
      fountains.length = 0;
      for (const eid of ctx.city.buildingEntities()) if (isFountain(eid)) fountains.push(eid);
      write();
    };
    // Startup content exists before modules load: mirror it now (AGENTS.md rule 9).
    rebuild();
    ctx.bus.on('building:added', ({ eid }) => {
      if (!isFountain(eid) || fountains.includes(eid)) return;
      fountains.push(eid);
      write();
    });
    ctx.bus.on('building:removed', ({ eid }) => {
      const i = fountains.indexOf(eid);
      if (i < 0) return;
      fountains.splice(i, 1);
      write();
    });
    // A replay's veil (the time-lapse, D-219): the fountain leaves with its basin, and comes back with it.
    ctx.bus.on('building:veiled', ({ eid, veiled }) => {
      if (!isFountain(eid)) return;
      const i = fountains.indexOf(eid);
      if (veiled && i >= 0) fountains.splice(i, 1);
      else if (!veiled && i < 0) fountains.push(eid);
      else return;
      write();
    });
    ctx.bus.on('city:reset', rebuild);
    ctx.bus.on('terrain:changed', write);
  },
};
