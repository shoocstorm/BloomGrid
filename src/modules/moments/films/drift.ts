import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three/webgpu';
import { float, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameContext } from '@/game/context';
import { WONDER_MODELS } from '@/modules/scenery/SeaWonders';
import { getMaterial } from '@/render/materials/library';
import { LOOKS, mixLook, type StageLook } from '@/render/stageUniforms';
import { hash2 } from '@/sim/random';
import { h } from '@/ui/dom';
import { openReel } from '../reel';
import { FilmStage } from '../FilmStage';
import { type Framing, type Shot, type V3 } from '../shots';
import { Person3D, type Look } from '../actors/person';
import { Gull3D } from '../actors/gull';
import { CAST, crowdLook } from '../actors/cast';
import { BALL, glow, hard, noShadows, part, soft } from '../actors/rig';
import { BOAT_FLOAT, rowboat } from '../actors/boat';
import { INTROS } from '../loading';
import './drift.css';

/**
 * "The Drift Returns" (D-257): the `cruise` unlock's film, ~50 s, Grove. Bible Parts III and V told by the Drift
 * (`docs/lore/bible.md`): the Brightwater Flotilla comes back to the island, led in by the new Tidesong ferry. A 3D set
 * at sea: the city's own ferry (`ferry.model()`), Captain Marisol Song's fairground flagship with its wheel turning,
 * a market barge and sailboats, the Tide Gates (risen, or a glow where they sleep), and an island with Tidesong Pier.
 *
 * I. **The Flotilla** (dawn): the fleet on the sea, bunting and lanterns, the ferry ahead.
 * II. **The Singer**: over the south-west shoals Saffi Reel sees the Gates, says she knows the place, and sings the
 *    Three Promises as a shanty (DOM lyric card); the crew join in; the light round the rings brightens under the sea.
 * III. **The Pier**: the ferry berths, the flagship comes in to the pier's end, residents wave; the captain's line.
 *
 * Physics (D-252): every vessel sails open water on one straight-on lane clear of the shoals and the island, gathering
 * and losing way with a smootherstep; hulls are closed (barges) or masked (`rowboat`); everyone stands on a deck.
 */

const DAWN: StageLook = { ...LOOKS.dusk, env: 0.6, night: 0.18, sunDir: [0.85, 0.18, 0.4], sun: 0xffe2b8, key: 0xffc890, keyI: 1.9, rimI: 0.9, hemiI: 0.6, top: 0x3a4f8a, low: 0xffc49a, zenith: 0x6d84c0, horizon: 0xffcaa0, bloom: 0.75 };
const MORNING: StageLook = { ...LOOKS.day, env: 0.85, sunDir: [0.55, 0.55, 0.45], key: 0xfff2dc, keyI: 2.3, rimI: 0.8, hemiI: 1.0, top: 0x2f7fd0, low: 0xa8d8f0, zenith: 0x5fa8ff, horizon: 0xd8f0ff, bloom: 0.5 };
const AFTERNOON: StageLook = { ...MORNING, sunDir: [-0.4, 0.5, 0.6], key: 0xffe6c0, keyI: 2.2, low: 0xf0d8b0, horizon: 0xf6e2c0, bloom: 0.55 };

/** Film seconds over which the fleet crosses from the open sea to the pier. */
const VOYAGE = 44;
/** The lane: the flagship's x at the start and end (z is fixed), and the ferry's, which berths sooner. */
const FLEET = { x0: -78, x1: 29, z: -3 };
/** Berthed alongside the pier's north face (half-beam 2.1 × FERRY_K, clear of the deck), its bow short of the shore. */
const SHIP = { x0: -52, x1: 40.5, z: 4.65, by: 38 };
/** The island: centre and radius; Tidesong Pier runs west from its shore along z = 0. */
const ISLE = { x: 88, z: 0, r: 30, top: 1.1 };
const PIER = { x0: 38, x1: 58, w: 2.4, deck: 0.95 };
/** The Tide Gates, off the lane to the north (the south-west shoals of the bible). */
const GATES = { x: -24, z: -62 };
/** People are drawn at this scale (≈0.7 tall); the ferry is drawn larger to sit with them. */
const PERSON = 0.6;
const FERRY_K = 1.5;

const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * c * (c * (c * 6 - 15) + 10);
};

/** The shanty Saffi Reel sings: the Three Promises, the way the Drift remembers them. */
const SHANTY = [
  'Keep the reef, and the reef keeps you,',
  'take what it spares, and the nets come through,',
  'and never build where the water wants to be:',
  'that’s the way, that’s the way of the sea.',
];

export function playDriftReturns(ctx: GameContext, done: () => void): void {
  const { city } = ctx;
  const stage = FilmStage.get(ctx);
  stage.clear();
  const reel = openReel(ctx, { scene: 'dr', label: 'The Drift Returns', key: 5, leaving: () => stage.close() }, done);
  const gatesUp = !city.growth.progression || city.growth.wonders.includes('tideGates');

  // ── The set: open sea round the island's heart; the island and its pier to the east (+x). ──
  const cx = city.size / 2;
  const SEA = Math.max(0, city.grid.heightAt(cx, cx)) + 2;
  const B = new Vector3(cx, SEA, cx);
  const at = (x: number, y: number, z: number) => new Vector3(B.x + x, SEA + y, B.z + z);
  stage.addSea(B, SEA, 1400, 0x1a4f74, 0x5ca8c8);
  stage.frame(at(0, 6, -10), 30, new Vector3(-0.3, 0.25, 1), SEA - 18);
  stage.groundColour(0x2a3a3a);
  stage.addClouds(at(0, 0, -40), 14, 90, 260, 26, 50, 7, 57);
  stage.setFog(0xffcaa0, 180, 900);
  stage.look = mixLook(DAWN, DAWN, 0);

  // The island: a sandy rim, a green top, a few of the city's own buildings, and the pier on piles.
  const sand = soft(0xe8d6a8, 0.9, 0.2);
  part(new CylinderGeometry(ISLE.r, ISLE.r + 3, ISLE.top + 3, 64), sand, stage.set, B.x + ISLE.x, SEA + (ISLE.top - 3) / 2, B.z + ISLE.z, 1).receiveShadow = true;
  part(new CylinderGeometry(ISLE.r - 2.5, ISLE.r - 1, 0.3, 64), soft(0x7fae5f, 0.9, 0.3), stage.set, B.x + ISLE.x, SEA + ISLE.top + 0.1, B.z + ISLE.z, 1).receiveShadow = true;
  const isleY = SEA + ISLE.top + 0.25;
  for (const [id, tier, x, z, yaw, k] of [
    ['fishing-dock', 1, 64, -9, Math.PI, 1],
    ['living-studio', 1, 68, 8, 0, 1],
    ['garden-residence', 1, 72, -3, 0.3, 1],
    ['garden-residence', 2, 76, 6, -0.2, 1],
    ['solar-sail-bazaar', 0, 84, -14, 0.2, 0.7],
    ['canopy-tower', 1, 92, 4, 0, 1],
    ['bloomtopia', 0, 96, 13, Math.PI / 2, 0.45],
  ] as const)
    stage.addBuilding(id, tier, B.x + x, B.z + z, yaw, isleY, k);
  const pierMat = hard(0x8a6a4a, 0.8);
  const pierParts: BufferGeometry[] = [new BoxGeometry(PIER.x1 - PIER.x0, 0.18, PIER.w).translate((PIER.x0 + PIER.x1) / 2, PIER.deck, 0)];
  for (let x = PIER.x0 + 0.6; x < PIER.x1; x += 2.4)
    for (const z of [-PIER.w / 2 + 0.2, PIER.w / 2 - 0.2]) pierParts.push(new CylinderGeometry(0.14, 0.14, 2.6, 8).translate(x, PIER.deck - 1.3, z));
  const pier = new Mesh(mergeGeometries(pierParts), pierMat);
  for (const g of pierParts) g.dispose();
  pier.position.set(B.x, SEA, B.z + ISLE.z);
  pier.castShadow = pier.receiveShadow = true;
  stage.add(pier);
  // Lamps along the pier.
  for (let x = PIER.x0 + 1; x < PIER.x1; x += 5) {
    part(new CylinderGeometry(0.05, 0.05, 1.3, 6), hard(0x2a2a2a, 0.5, 0.6), stage.set, B.x + x, SEA + PIER.deck + 0.65, B.z + PIER.w / 2 - 0.15, 1);
    part(BALL, glow(0xffe2a0, 1.2), stage.set, B.x + x, SEA + PIER.deck + 1.35, B.z + PIER.w / 2 - 0.15, 0.11);
  }
  // The lighthouse far off, the island's first light.
  const light = new Mesh(WONDER_MODELS.lighthouse!(city.size).b.build(), getMaterial('wonder'));
  light.position.set(B.x + 150, SEA, B.z - 110);
  light.rotation.y = 2.2;
  stage.add(light);

  // The Tide Gates on the shoals to the north (risen, or asleep under the water), and the light round their rings.
  if (gatesUp) {
    const gates = new Mesh(WONDER_MODELS.tideGates!(city.size).b.build(), getMaterial('wonder'));
    gates.position.set(B.x + GATES.x, SEA, B.z + GATES.z);
    gates.rotation.y = 0.2;
    gates.castShadow = gates.receiveShadow = true;
    stage.add(gates);
  }
  const answer = uniform(0);
  const ringMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  // A soft ring on the water: brightest at its middle, fading to nothing at both edges (by uv across the tube).
  ringMat.colorNode = vec3(0.45, 1, 0.9).mul(answer.mul(0.9).add(0.15)).mul(float(1).sub(smoothstep(0.2, 0.5, uv().y.sub(0.5).abs())));
  for (let i = 0; i < 3; i++) {
    const r = part(new TorusGeometry(4 + i * 1.5, 0.5, 6, 64), ringMat, stage.set, B.x + GATES.x - 9 + i * 9, SEA + 0.05, B.z + GATES.z + (i % 2) * 2, 1);
    r.rotation.x = Math.PI / 2;
    r.scale.z = 0.05;
    r.castShadow = false;
  }

  // ── The fleet ──
  const timber = soft(0x9a6a44, 0.7, 0.2);
  const red = soft(0xe85a4f, 0.6, 0.2);
  /** A closed barge hull (no inside to flood): a box with a round bow, a painted band, its deck at `deck`. */
  const barge = (len: number, beam: number, paint: number, deck = 0.8): Group => {
    const g = new Group();
    const hullH = deck + 0.6;
    part(new BoxGeometry(len, hullH, beam), timber, g, -beam / 4, deck - hullH / 2, 0, 1);
    part(new CylinderGeometry(beam / 2, beam / 2, hullH, 24, 1, false, 0, Math.PI), timber, g, len / 2 - beam / 4, deck - hullH / 2, 0, 1);
    part(new BoxGeometry(len + 0.04, 0.18, beam + 0.04), soft(paint, 0.6, 0.2), g, -beam / 4, deck - 0.35, 0, 1);
    part(new BoxGeometry(len, 0.06, beam - 0.2), hard(0xc8a878, 0.8), g, -beam / 4, deck + 0.03, 0, 1);
    return g;
  };
  /** Bunting from `a` to `b` (local), a sagging line of little flags in three colours. */
  const bunting = (g: Group, a: Vector3, b: Vector3) => {
    const flags: BufferGeometry[][] = [[], [], []];
    const n = Math.max(4, Math.round(a.distanceTo(b) / 0.45));
    for (let i = 0; i < n; i++) {
      const k = (i + 0.5) / n;
      const p = a.clone().lerp(b, k);
      p.y -= Math.sin(k * Math.PI) * 0.5;
      flags[i % 3]!.push(new ConeGeometry(0.12, 0.28, 3).rotateX(Math.PI).translate(p.x, p.y - 0.14, p.z));
    }
    [0xf2c23a, 0xe85a4f, 0x7fd1c7].forEach((c, i) => {
      if (!flags[i]!.length) return;
      const m = new Mesh(mergeGeometries(flags[i]!), soft(c, 0.7, 0.2));
      for (const f of flags[i]!) f.dispose();
      g.add(m);
    });
    g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3([a, a.clone().lerp(b, 0.5).add(new Vector3(0, -0.5, 0)), b]), 16, 0.015, 4), hard(0x3a3a3a, 0.8)));
  };

  // The flagship: a fairground ship with a wheel on its deck, turning.
  const flag = barge(14, 5, 0xe85a4f);
  const wheel = new Group();
  wheel.position.set(-3.5, 0.8 + 3.2, 0);
  flag.add(wheel);
  const wheelR = 2.6;
  part(new TorusGeometry(wheelR, 0.07, 8, 48), hard(0xf4f1e8, 0.4, 0.3), wheel, 0, 0, 0, 1);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const s = part(new CylinderGeometry(0.035, 0.035, wheelR, 6), hard(0xf4f1e8, 0.4, 0.3), wheel, (Math.cos(a) * wheelR) / 2, (Math.sin(a) * wheelR) / 2, 0, 1);
    s.rotation.z = a + Math.PI / 2;
    const cab = part(BALL, i % 2 ? red : soft(0xf2c23a, 0.6, 0.2), wheel, Math.cos(a) * wheelR, Math.sin(a) * wheelR, 0, 0.26);
    cab.userData.cab = true;
  }
  for (const z of [-0.5, 0.5]) {
    for (const sx of [-1, 1]) {
      const leg = part(new CylinderGeometry(0.07, 0.09, 3.6, 8), hard(0xf4f1e8, 0.4, 0.3), flag, -3.5 + sx * 0.9, 0.8 + 1.6, z, 1);
      leg.rotation.z = sx * 0.28;
    }
  }
  // A mast forward, bunting to the wheel's top, lanterns along the rail.
  part(new CylinderGeometry(0.08, 0.1, 5, 8), timber, flag, 4.2, 0.8 + 2.5, 0, 1);
  bunting(flag, new Vector3(4.2, 5.5, 0), new Vector3(-3.5, 6.8, 0));
  bunting(flag, new Vector3(4.2, 5.2, 0), new Vector3(6.6, 1.2, 0));
  for (let i = 0; i < 6; i++) part(BALL, glow(0xffd27a, 0.9), flag, -6 + i * 2.2, 1.25, 2.4, 0.06);

  // The market barge: striped awnings over stalls.
  const market = barge(11, 4.4, 0x7fd1c7);
  for (let i = 0; i < 4; i++) {
    const x = -4.5 + i * 2.6;
    part(new BoxGeometry(1.6, 0.8, 1.6), timber, market, x, 1.2, 0, 1);
    part(new ConeGeometry(1.3, 0.9, 4), i % 2 ? red : soft(0xf2c23a, 0.6, 0.2), market, x, 2.1, 0, 1).rotation.y = Math.PI / 4;
  }
  bunting(market, new Vector3(-5.5, 3, 0), new Vector3(4.5, 3, 0));

  const boats = [0, 1, 2, 3].map(() => {
    const b = rowboat(true);
    b.root.scale.setScalar(1.3);
    b.lamp.emissiveIntensity = 2;
    return b;
  });
  // Where each vessel sails relative to the flagship (all on the lane's north side, clear of the ferry's).
  const fleet: { g: Group; dx: number; dz: number; yaw: number; float: number; seed: number }[] = [
    { g: flag, dx: 0, dz: 0, yaw: 0, float: 0, seed: 1 },
    { g: market, dx: -15, dz: -8, yaw: 0, float: 0, seed: 2 },
    ...boats.map((b, i) => ({ g: b.root, dx: -6 - i * 6, dz: -15 - (i % 2) * 5, yaw: Math.PI / 2, float: BOAT_FLOAT * 1.3, seed: 3 + i })),
  ];
  for (const f of fleet) stage.add(f.g);

  // The Tidesong ferry, leading them in (the city's own model; skipped if the ferry module is absent).
  const ferry = ctx.services.tryGet('ferry')?.model() ?? null;
  if (ferry) {
    ferry.scale.setScalar(FERRY_K);
    stage.add(ferry);
  }

  // ── The cast: the captain at the flagship's wheelhouse rail, the singer forward, crew; residents on the pier. ──
  const person = (look: number | Look, parent: Group | null, x: number, y: number, z: number, yaw: number) => {
    const p = new Person3D(typeof look === 'number' ? crowdLook(look) : look);
    p.root.scale.setScalar(PERSON);
    p.root.position.set(x, y, z);
    p.root.rotation.y = yaw;
    noShadows(p.root);
    if (parent) parent.add(p.root);
    else stage.add(p.root);
    return p;
  };
  // Facing the pier side (+x, +z: person yaw θ faces (cos θ, 0, −sin θ)).
  const captain = person(CAST.captain, flag, 1.6, 0.86, 0.9, -Math.PI / 4);
  const singer = person(CAST.singer, flag, 5.2, 0.86, -0.4, -0.2);
  const crew = [person(31, flag, 0.4, 0.86, -1.4, -Math.PI / 2), person(44, flag, -0.8, 0.86, 1.2, 0.4), person(57, market, -1, 0.86, 1.6, 0.2), person(62, market, 2.4, 0.86, -1.5, Math.PI)];
  const folk = Array.from({ length: 7 }, (_, i) =>
    person(70 + i * 7, null, B.x + PIER.x0 + 3 + i * 2.2 + hash2(i, 2), SEA + PIER.deck + 0.09, B.z + (i % 2 ? 0.55 : -0.55), Math.PI + (hash2(i, 5) - 0.5) * 1.2),
  );
  const gulls = [0, 1].map(() => {
    const g = new Gull3D();
    g.root.scale.setScalar(0.8);
    g.pose = 'glide';
    stage.add(g.root);
    return g;
  });

  // ── Motion ──
  const fleetX = (t: number) => FLEET.x0 + (FLEET.x1 - FLEET.x0) * smooth(t / VOYAGE);
  const shipX = (t: number) => SHIP.x0 + (SHIP.x1 - SHIP.x0) * smooth(t / SHIP.by);
  let light0 = { from: DAWN, to: DAWN, at: 0, dur: 1 };
  let crewSings = -1;
  let answerAt = -1;
  stage.onFrame = (t, dt) => {
    stage.grade(light0.from, light0.to, smooth((t - light0.at) / light0.dur));
    const fx = fleetX(t);
    for (const f of fleet) {
      const sway = hash2(f.seed, 3) * 6;
      f.g.position.set(B.x + fx + f.dx, SEA + f.float + Math.sin(t * 0.9 + sway) * 0.05, B.z + FLEET.z + f.dz);
      f.g.rotation.set(Math.sin(t * 0.7 + sway) * 0.02, f.yaw, Math.sin(t * 0.8 + sway * 2) * 0.025);
    }
    stage.anchor.copy(flag.position);
    wheel.rotation.z = t * 0.25;
    for (const c of wheel.children) if (c.userData.cab) c.rotation.z = -t * 0.25;
    if (ferry) {
      ferry.position.set(B.x + shipX(t), SEA + Math.sin(t * 0.6) * 0.03, B.z + SHIP.z);
      ferry.rotation.x = Math.sin(t * 0.5) * 0.006;
    }
    gulls.forEach((g, i) => {
      const a = t * (0.35 + i * 0.1) + i * 2;
      g.root.position.set(flag.position.x + Math.cos(a) * (6 + i * 2), SEA + 7 + i * 1.5 + Math.sin(t + i) * 0.4, flag.position.z + Math.sin(a) * (5 + i));
      g.root.rotation.set(0, -a, Math.sin(a) * 0.3);
      g.update(dt);
    });
    if (answerAt >= 0) answer.value = Math.min(1, (t - answerAt) / 2.5) * (0.75 + Math.sin(t * 2.2) * 0.25);
    const sing = crewSings >= 0 ? 1 : 0;
    for (const p of [captain, singer, ...crew, ...folk]) {
      if (sing && crew.includes(p)) p.talk = 0.6;
      p.update(dt);
    }
  };
  const grade = (to: StageLook, dur: number) => {
    light0 = { from: { ...stage.look, sunDir: [...stage.look.sunDir] }, to, at: stage.t, dur };
  };

  // ── DOM: speech bubbles pinned over heads, and the shanty's lyric card. ──
  const pins = h('div', { class: 'dr-pins' });
  reel.root.insertBefore(pins, reel.root.querySelector('.reel-confetti'));
  type Who = 'captain' | 'singer';
  const speakers: Record<Who, Person3D> = { captain, singer };
  const bubbles = new Map<Who, { el: HTMLElement; text: HTMLElement; until: number }>();
  const speak = (who: Who, text: string, ms = 1800 + text.length * 45) => {
    let b = bubbles.get(who);
    if (!b) {
      const t = h('span', {});
      const el = h('div', { class: `dr-bubble by-${who}` }, h('div', { class: 'dr-b' }, t));
      pins.append(el);
      bubbles.set(who, (b = { el, text: t, until: 0 }));
    }
    b.text.textContent = text;
    b.until = stage.t + ms / 1000;
    reel.pop(b.el, 'show');
    speakers[who].talk = 1;
  };
  const pinAt = new Vector3();
  stage.onPins = () => {
    for (const [who, b] of bubbles) {
      const on = stage.t < b.until;
      b.el.classList.toggle('gone', !on);
      if (!on) {
        speakers[who].talk = 0;
        continue;
      }
      speakers[who].headAt(pinAt).y += 0.32;
      const p = stage.project(pinAt);
      b.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    }
  };
  const song = h('div', { class: 'dr-song' }, ...SHANTY.map((l) => h('p', {}, l)));
  reel.set.append(song);

  const cut = (from: Framing, to?: Framing, dur = 0, opts: Partial<Shot> = {}) => {
    stage.shots = [{ at: stage.t, dur, from, to, ...opts }];
  };
  const head = (p: Person3D, dy = 0): V3 => {
    const q = p.headAt(new Vector3());
    return [q.x, q.y + dy, q.z];
  };

  const film = async () => {
    // ── I. The Flotilla: dawn, low over the water, the fleet coming on with the ferry ahead. ──
    reel.on('fleet');
    reel.bed('sea', 0.8, 2);
    reel.bed('wind', 0.35, 2);
    // Low over the water off the flagship's bow on the south side (the ferry's lane is to the north of it).
    cut({ pos: [22, 2.4, -12], look: [0, 2.6, -3], fov: 42 }, { pos: [17, 2.0, -10], look: [-1, 2.8, -3], fov: 40 }, 8, { rel: true });
    if (!(await reel.wait(0))) return;
    stage.open();
    if (!(await stage.ready(reel, INTROS.drift))) return;
    reel.hit('gulls', 0.8);
    reel.hit('crowd', 2.5);
    reel.chapter('I', 'The Flotilla', 'The Steward’s Age · Grove · off the south-east', 2800);
    if (!(await reel.wait(1400))) return;
    reel.say('Every summer the Drift follows the seasons round the Shelf Sea: fairground ships, floating markets, fishing fleets.');
    if (!(await reel.wait(3600))) return;
    reel.say('This year, for the first time in a long while, they turned towards the island.');
    reel.clue('When the coasts flooded, many people moved onto the water and never came back. The Tidekin were their cousins.', 4800, 'The Drift');
    // Wide and high: the whole flotilla, the Tidesong leading, the island a line on the horizon.
    cut({ pos: [-26, 14, 30], look: [14, 0, -4], fov: 44 }, { pos: [-18, 16, 34], look: [18, 0, -2], fov: 44 }, 6, { rel: true });
    reel.hit('swell', 0.3, 3);
    if (!(await reel.wait(4600))) return;

    // ── II. The Singer: the shoals to the north; Saffi Reel at the bow. ──
    reel.on('singer');
    reel.say('');
    grade(MORNING, 3);
    reel.chapter('II', 'The Singer', 'Grove · over the south-west shoals', 2600);
    cut({ pos: [9.5, 2.2, 2.6], look: [4.8, 1.45, -0.6], fov: 36 }, { pos: [8.8, 2.0, 2.2], look: [5, 1.45, -0.6], fov: 34 }, 4, { rel: true });
    singer.act('stand', { smile: 0.4 });
    if (!(await reel.wait(1800))) return;
    reel.say('Saffi Reel had sung the old song since she was six. She had never seen the place it was about.');
    if (!(await reel.wait(2200))) return;
    // Over her shoulder: the shoals, and what stands (or sleeps) on them.
    singer.act('point', { brows: 0.8, mouth: 0.4 });
    singer.look(-0.6, 0.1);
    const g: V3 = [B.x + GATES.x, SEA + 4, B.z + GATES.z];
    // Over her shoulder, riding with the ship (relative to the flagship; the shoals are far enough not to swim).
    const A = flag.position;
    const sh = head(singer, 0.1);
    const rs: V3 = [sh[0] - A.x, sh[1] - A.y, sh[2] - A.z];
    const rg: V3 = [g[0] - A.x, g[1] - A.y, g[2] - A.z];
    cut({ pos: [rs[0] + 1.2, rs[1] + 0.4, rs[2] + 2.6], look: rg, fov: 40 }, { pos: [rs[0] + 0.9, rs[1] + 0.35, rs[2] + 2.2], look: rg, fov: 36 }, 4, { rel: true });
    reel.cue('cs-reveal');
    reel.hit('choir', 0.4, 2);
    reel.say('');
    speak('singer', gatesUp ? 'I know that place. That’s my grandmother’s song.' : 'There. Under the water. That’s my grandmother’s song.');
    if (!(await reel.wait(3400))) return;
    // She sings; the crew join in.
    reel.on('song');
    singer.act('stand', { mouth: 0.8, smile: 0.7, headPitch: 0.25 });
    singer.talk = 1;
    cut({ pos: [7.5, 2.2, 4.5], look: [3, 1.8, -0.4], fov: 40 }, { pos: [6.5, 2.4, 5.5], look: [2.5, 2, -0.4], fov: 42 }, 7, { rel: true });
    reel.bed('choir', 0.5, 2);
    reel.hit('swell', 0, 4);
    for (let i = 0; i < SHANTY.length; i++) {
      song.children[i]!.classList.add('on');
      reel.cue('tick');
      if (i === 1) {
        crewSings = stage.t;
        for (const c of crew) c.act('cheer', { mouth: 0.6, smile: 1 });
        captain.act('wave', { smile: 1 });
      }
      if (!(await reel.wait(1500))) return;
    }
    reel.clue('Every Drift flotilla carries one singer, and every Drift child learns the Three Promises. Most of them think it is just a shanty.', 5200, 'The Drift');
    if (!(await reel.wait(2400))) return;
    // Out on the shoals the light answers.
    reel.on('answer');
    answerAt = stage.t;
    cut({ pos: [g[0] + 26, SEA + 7, g[2] + 30], look: [g[0], SEA + 1.5, g[2]], fov: 42 }, { pos: [g[0] + 22, SEA + 6, g[2] + 26], look: [g[0], SEA + 2, g[2]], fov: 40 }, 5);
    reel.hit('shimmer', 0.3);
    reel.hit('choir', 0.6, 2.4);
    reel.say('Out on the shoals, something heard.');
    reel.clue('The reef-singers found that a low note, held under water, made the light gather. Nobody had sung to it in fifty years.', 4600, 'The Tidekin');
    if (!(await reel.wait(4400))) return;

    // ── III. The Pier: the Tidesong berths; the flagship comes in to the pier's end; the island waves. ──
    reel.on('pier');
    reel.say('');
    crewSings = -1;
    for (const c of crew) c.act('stand');
    grade(AFTERNOON, 3);
    reel.bed('choir', 0.2, 2);
    reel.chapter('III', 'The Pier', 'Grove · Tidesong Pier', 2600);
    for (const f of folk) f.act(hash2(folk.indexOf(f), 7) > 0.5 ? 'cheer' : 'wave');
    reel.hit('crowd', 0.4);
    const pierEnd: V3 = [B.x + PIER.x0 + 4, SEA + PIER.deck + 0.6, B.z];
    // From the south, over the flagship's side: the pier, its people, the Tidesong berthed beyond.
    cut({ pos: [pierEnd[0] + 9, pierEnd[1] + 5, pierEnd[2] - 13], look: [pierEnd[0] + 1, pierEnd[1], pierEnd[2] + 1], fov: 44 }, { pos: [pierEnd[0] + 6, pierEnd[1] + 4.2, pierEnd[2] - 11], look: [pierEnd[0] - 1, pierEnd[1], pierEnd[2] + 1], fov: 42 }, 7);
    if (!(await reel.wait(1600))) return;
    reel.say('The Tidesong came in to her new pier, and the island came down to meet her.');
    if (!(await reel.wait(3200))) return;
    // The captain at the flagship's rail, the pier behind.
    captain.act('wave', { smile: 0.8, headYaw: -0.3 });
    const C = flag.position;
    const ch = head(captain);
    const rc: V3 = [ch[0] - C.x, ch[1] - C.y, ch[2] - C.z];
    // In front of her, off her shoulder: the pier and its people behind her.
    cut({ pos: [rc[0] + 2.6, rc[1] + 0.4, rc[2] + 1.0], look: [rc[0], rc[1] + 0.05, rc[2]], fov: 34 }, { pos: [rc[0] + 2.3, rc[1] + 0.35, rc[2] + 0.8], look: [rc[0], rc[1] + 0.05, rc[2]], fov: 32 }, 4, { rel: true });
    reel.say('');
    speak('captain', 'Ama Reyes was one of ours. We came to see what she started.', 3600);
    if (!(await reel.wait(3800))) return;
    reel.clue('Bloomtopia on the south islet began as a Drift fairground. The Drift still calls it the one that stayed.', 4400, 'The Drift');
    cut({ pos: [B.x + PIER.x0 - 12, SEA + 9, B.z + 22], look: [B.x + PIER.x0 + 8, SEA + 2, B.z], fov: 44 }, { pos: [B.x + PIER.x0 - 20, SEA + 12, B.z + 30], look: [B.x + PIER.x0 + 10, SEA + 2, B.z], fov: 46 }, 14, { ease: 'linear' });
    if (!(await reel.wait(4200))) return;
    reel.on('finale');
    await reel.end({
      kicker: 'Unlock · the Drift returns',
      title: 'Tidesong',
      drop: true,
      sub: 'The cruise ferry sails from Tidesong Pier to the sea wonders, with a Drift singer aboard.',
      lines: ['Cruise ferry commissioned', 'Tidesong Pier open', `Saffi Reel has already taught the harbour the song`],
      button: 'All aboard',
      confetti: ['#f2c23a', '#e85a4f', '#7fd1c7', '#ffffff'],
    });
  };
  void film();
}
