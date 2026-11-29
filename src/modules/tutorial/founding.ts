import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  SphereGeometry,
  TubeGeometry,
  PlaneGeometry,
  Vector3,
} from 'three/webgpu';
import { abs, float, mix, mrt, smoothstep, step, uniform, uv, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameContext } from '@/game/context';
import { DIFFICULTIES } from '@/sim/difficulty';
import { hash2 } from '@/sim/random';
import { h } from '@/ui/dom';
import { U } from '@/render/uniforms';
import { bloomMRT } from '@/render/bloomMRT';
import { openReel } from '@/modules/moments/reel';
import { FilmStage } from '@/modules/moments/FilmStage';
import { orbit, type Framing, type Shot, type V3 } from '@/modules/moments/shots';
import { Person3D } from '@/modules/moments/actors/person';
import { CAST, crowdLook } from '@/modules/moments/actors/cast';
import { BOAT_FLOAT, rowboat } from '@/modules/moments/actors/boat';
import { glow, soft } from '@/modules/moments/actors/rig';
import { Cat3D } from '@/modules/charm/cat3d';
import { WONDER_SITES, wonderObstacles } from '@/modules/scenery/sites';
import { LANTERN_Y } from '@/modules/scenery/wonderModels';
import { drawIsland } from './islandMap';
import { mapOfCity } from './cityMap';
import { boatRoute, boatSea, nearestWater, Track, type Obstacle } from './seaPath';
import './founding.css';

/**
 * "First Light" (D-183, in 3D on location since D-197, retold in four chapters in D-251): the film that plays when
 * a fresh island is founded, ~60 s, shot over the player's own island (the real terrain, sea, lighthouse and
 * hamlet, the city camera posed by the film and the hour set for the film only). Its piece of the canon is
 * `docs/lore/bible.md` Part VI (First Light); its fragments point at Halcyon, the Tidekin, the cat, the Seedvault
 * and Flora, and the steward's charge (AGENTS.md §6½):
 *
 * I. **The Storm** (LT 98): the Drift at night; a storm blows Ama Reyes's boat off course, and at dawn she drifts
 *    into a bay where white columns stand in the sea (Halcyon's ruins, set pieces only while the film plays).
 * II. **The Light**: she comes back with solar glass and lights the Tidewatch Lighthouse on the north rock; its
 *    beam turns, and boats follow it home, a small dark cat on her bow.
 * III. **The Seed** (LT 100): the fishers settle; a child plants a seed; light runs from it through the ground to
 *    the hill, where the Seedvault's door opens (a pillar of light), and a ring runs out over the whole island as
 *    the old grid hums back to life.
 * IV. **The Compact**: the settlers meet round a fire on the beach at sunset and choose a steward; a hologram of the
 *    island's real map, then the city's name drops in, "Founded · Day 1", petals fall, and **Begin** ends it.
 *
 * Physically honest (D-252): boats sail water-only courses (`seaPath.ts`) round headlands, ruins, the lighthouse,
 * wonders and shore buildings, rock no further than keeps their rims above the sea (the hull's water mask hides the
 * surface inside), row with their oars and leave a wake; the ruins stand only in water, on the sea floor; the grid's
 * ring drapes over the land; wild trees are cleared from the camp and the seed's spot for the film and come back after.
 *
 * A founding plays it `instant` (D-184): it opens on black over the loading screen and stays black until that screen
 * has gone, so no city frame shows before it; its end hands the camera back before the fly-in (`leaving`) starts.
 * Replayable from Build → Goals → Replays and the gallery (a film, D-181). The city's name reaches the DOM as text.
 */

export interface FilmOptions {
  /** Open on black at once, without fading in (over a loading screen, D-184). */
  instant?: boolean;
  /** Runs as the film starts to fade out (the camera can start its fly-in under it). */
  leaving?: () => void;
}

const PETALS = ['#ffd6e8', '#ffb3cf', '#fff3c4', '#c9f2d4', '#ffffff'];

/** The lantern intro is shown at least this long (spark, flame, bloom), so a fast load never reads as a flash. */
const LANTERN_MIN_MS = 1700;

/**
 * The founding's opening beat while its first shot gets ready: a brass lantern on a dark horizon is lit (a spark, the
 * flame rising, a bloom of light, rings of it running out), embers drift up, its light shimmers on the water, and
 * "Lighting the lantern" writes itself under "The founding of <name>". The name reaches the DOM as text only; the
 * lantern is static SVG we wrote.
 */
function lanternIntro(name: string): HTMLElement {
  const embers = h(
    'div',
    { class: 'ftl-w-embers' },
    ...Array.from({ length: 18 }, () =>
      h('i', {
        style: `--x:${(Math.random() * 16 - 8).toFixed(1)}vmin;--drift:${(Math.random() * 10 - 5).toFixed(1)}vmin;--d:${(0.7 + Math.random() * 2.4).toFixed(2)}s;--t:${(2 + Math.random() * 1.6).toFixed(2)}s;--s:${(0.5 + Math.random() * 0.9).toFixed(2)}`,
      }),
    ),
  );
  const lantern = h('div', { class: 'ftl-w-lantern' }, h('i', { class: 'ftl-w-flame' }, h('i', { class: 'ftl-w-core' })));
  lantern.insertAdjacentHTML('afterbegin', LANTERN_SVG);
  let i = 0;
  const title = h(
    'p',
    { class: 'ftl-w-title' },
    ...'Lighting the lantern'.split(' ').map((w) => h('span', { class: 'ftl-w-word' }, ...[...w].map((ch) => h('span', { style: `--i:${i++}` }, ch)))),
  );
  return h(
    'div',
    { class: 'ftl-wait', role: 'status', 'aria-label': `Lighting the lantern: the founding of ${name}` },
    h(
      'div',
      { class: 'ftl-w-stage' },
      // Everything but the flare in one layer, so the opening fades it as one (its parts run their own animations).
      h(
        'div',
        { class: 'ftl-w-glow' },
        h('i', { class: 'ftl-w-rays' }),
        h('i', { class: 'ftl-w-bloom' }),
        h('i', { class: 'ftl-w-ring' }),
        h('i', { class: 'ftl-w-ring r2' }),
        h('i', { class: 'ftl-w-ring r3' }),
        embers,
        lantern,
        h('i', { class: 'ftl-w-spark' }),
      ),
      h('i', { class: 'ftl-w-flare' }),
    ),
    h('div', { class: 'ftl-w-horizon' }, h('i', { class: 'ftl-w-glint' })),
    h('div', { class: 'ftl-w-words' }, h('p', { class: 'ftl-w-kick' }, `The founding of ${name}`), title),
  );
}

/** A brass storm lantern (60 × 96): a ring and handle, a cap, a glass globe in a cage of bars, a weighted base. */
const LANTERN_SVG = `<svg viewBox="0 0 60 96" aria-hidden="true">
<defs>
  <linearGradient id="ftl-brass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#6b4a22"/><stop offset="0.45" stop-color="#e6b766"/><stop offset="0.6" stop-color="#ffdf9a"/><stop offset="1" stop-color="#7a5426"/></linearGradient>
  <radialGradient id="ftl-glass" cx="0.5" cy="0.62" r="0.6"><stop offset="0" stop-color="#ffe6a8" stop-opacity="0.55"/><stop offset="0.6" stop-color="#ffb35c" stop-opacity="0.18"/><stop offset="1" stop-color="#ff9a40" stop-opacity="0.05"/></radialGradient>
</defs>
<path d="M18 16 Q30 -2 42 16" fill="none" stroke="url(#ftl-brass)" stroke-width="2.6"/>
<circle cx="30" cy="5" r="3" fill="none" stroke="url(#ftl-brass)" stroke-width="2"/>
<path d="M14 24 L20 14 H40 L46 24Z" fill="url(#ftl-brass)"/>
<rect x="12" y="23" width="36" height="4" rx="2" fill="url(#ftl-brass)"/>
<path class="ftl-w-glass" d="M15 27 Q10 50 15 73 H45 Q50 50 45 27Z" fill="url(#ftl-glass)" stroke="rgba(255,226,170,0.35)" stroke-width="0.8"/>
<path d="M15 27 Q10 50 15 73 M45 27 Q50 50 45 73 M30 27 V73" fill="none" stroke="url(#ftl-brass)" stroke-width="1.6"/>
<path d="M21 36 Q19 50 21 64" fill="none" stroke="rgba(255,255,255,0.35)" stroke-width="1.2" stroke-linecap="round"/>
<rect x="12" y="72" width="36" height="5" rx="2" fill="url(#ftl-brass)"/>
<path d="M14 77 H46 L42 90 H18Z" fill="url(#ftl-brass)"/>
<rect x="16" y="89" width="28" height="3" rx="1.5" fill="#5a3e1c"/>
</svg>`;

/** Plays "First Light"; `done` runs when it has faded out (ended or skipped). */
export function playFounding(ctx: GameContext, done: () => void, opts: FilmOptions = {}): void {
  const { city } = ctx;
  const name = city.growth.name || 'Your city';
  const stage = FilmStage.get(ctx);
  stage.clear();
  /** Puts back what the film moved out of the way (wild trees round the camp). */
  let restore = () => {};
  const reel = openReel(
    ctx,
    {
      scene: 'ftl',
      label: `the founding of ${name}`,
      instant: opts.instant,
      leak: 'rgba(255, 190, 120, 0.18)',
      key: 0,
      leaving: () => {
        document.body.classList.remove('film-covers');
        restore();
        stage.close();
        opts.leaving?.();
      },
    },
    done,
  );
  // Over a loading screen the film opens on its own first beat while its first shot gets ready (`hold`): a lantern lit
  // on a dark horizon, embers rising, its light on the water, and the film then opens as an iris out of that light.
  // All of it animates on the compositor (transform / opacity), so it keeps moving while shaders compile.
  if (opts.instant) {
    reel.root.classList.add('hold');
    reel.root.append(lanternIntro(name));
  }

  // ── Where things are on this island ──
  const g = city.grid;
  const S = city.size;
  const NONE = city.buildingAt(-9, -9);
  const sea = () => U.waterLevel.value as number;
  const ground = (x: number, z: number) => Math.max(sea(), g.heightAt(x, z));
  const es = city.buildingEntities();
  const hamlet = new Vector3(S / 2, 0, S / 2);
  if (es.length) {
    hamlet.set(0, 0, 0);
    for (const e of es) {
      const r = city.buildingRecord(e);
      hamlet.x += r.x + 1;
      hamlet.z += r.z + 1;
    }
    hamlet.multiplyScalar(1 / es.length);
  }
  hamlet.y = ground(hamlet.x, hamlet.z);
  // The nearest open sea from the hamlet (water all the way out, not a lagoon): the boats come in from there.
  const wet = (x: number, z: number) => x < 0 || z < 0 || x > S || z > S || g.heightAt(x, z) < sea() - 0.4;
  const dir = new Vector3(0, 0, 1);
  let shore = 1e9;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    for (let d = 4; d < 200; d += 2) {
      const x = hamlet.x + dx * d;
      const z = hamlet.z + dz * d;
      if (x < 0 || z < 0 || x > S || z > S) break;
      if ([0, 6, 20, 45, 70, 95].every((k) => wet(x + dx * k, z + dz * k))) {
        if (d < shore) {
          shore = d;
          dir.set(dx, 0, dz);
        }
        break;
      }
    }
  }
  if (shore > 1e8) shore = 30;
  const side = new Vector3(dir.z, 0, -dir.x);
  const yawSea = Math.atan2(dir.x, dir.z);
  const at = (d: number, s = 0) => new Vector3(hamlet.x + dir.x * d + side.x * s, sea(), hamlet.z + dir.z * d + side.z * s);
  const dry = (x: number, z: number) => g.heightAt(x, z) > sea() + 0.08 && city.buildingAt(Math.floor(x), Math.floor(z)) === NONE;
  // The beach: the last open dry ground on the way from the hamlet to the sea (the Compact's fire), and a spot a few
  // steps inland from it where the child plants the seed.
  let beachD = 0;
  for (let d = shore; d >= 0; d -= 0.5) {
    const p = at(d);
    if (dry(p.x, p.z)) {
      beachD = d;
      break;
    }
  }
  // The fire: the nearest spot to the water where a ring of eight people all stand on dry, open ground.
  const ringDry = (c: Vector3) => Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2 + 0.3).every((a) => dry(c.x + Math.cos(a) * 1.7, c.z + Math.sin(a) * 1.7));
  let beach = at(beachD);
  search: for (let d = beachD; d > beachD - 14; d -= 0.5)
    for (const s of [0, 2, -2, 4, -4]) {
      const c = at(d, s);
      if (dry(c.x, c.z) && ringDry(c)) {
        beach = c;
        break search;
      }
    }
  beach.y = ground(beach.x, beach.z);
  let plant = beach.clone();
  for (const [d, s] of [
    [-3, 2],
    [-4, -2],
    [-2, 4],
    [-5, 0],
    [-1, -4],
    [-6, 3],
  ] as const) {
    const p = at(beachD + d, s);
    if (dry(p.x, p.z)) {
      plant = p;
      break;
    }
  }
  plant.y = ground(plant.x, plant.z);
  // The vault: the highest ground near the hamlet.
  const vault = hamlet.clone();
  for (let i = 0; i < 160; i++) {
    const a = (i / 160) * Math.PI * 2 * 7;
    const r = 4 + (i / 160) * 30;
    const x = hamlet.x + Math.cos(a) * r;
    const z = hamlet.z + Math.sin(a) * r;
    const y = ground(x, z);
    if (y > vault.y) vault.set(x, y, z);
  }
  const lighthouseSite = WONDER_SITES.lighthouse as readonly [number, number];
  const light = new Vector3(lighthouseSite[0] * S, sea() + LANTERN_Y, lighthouseSite[1] * S);
  const v = (p: Vector3, dy = 0): V3 => [p.x, p.y + dy, p.z];
  /** A camera point `up` over whatever is under it, land or sea. */
  const over = (p: Vector3, up: number): V3 => [p.x, ground(p.x, p.z) + up, p.z];

  // ── Halcyon's columns in the bay (only while the film plays): white marble standing out of the sea. ──
  const cols: BufferGeometry[] = [];
  const m4 = new Matrix4();
  const colAt: (Vector3 | null)[] = [];
  const obstacles: Obstacle[] = wonderObstacles(S).map(([x, z]) => ({ x, z, r: 2.5 }));
  for (let i = 0; i < 11; i++) {
    const p = at(shore + 16 + hash2(i, 3) * 16, (i - 5) * 2.6 + (hash2(i, 4) - 0.5) * 1.5);
    const bed = g.heightAt(p.x, p.z);
    // Only where the sea is deep enough to have drowned them: never on a beach or a sandbar.
    if (bed > sea() - 0.6) {
      colAt.push(null);
      continue;
    }
    obstacles.push({ x: p.x, z: p.z, r: 0.5 });
    const top = sea() + 0.8 + hash2(i, 5) * 2.4 * (i % 3 === 0 ? 0.4 : 1);
    const hgt = Math.max(0.5, top - bed);
    cols.push(new CylinderGeometry(0.32, 0.36, hgt, 14).applyMatrix4(m4.makeTranslation(p.x, bed + hgt / 2, p.z)));
    if (i % 3 !== 0) cols.push(new BoxGeometry(0.9, 0.22, 0.9).applyMatrix4(m4.makeTranslation(p.x, top + 0.11, p.z)));
    colAt.push(p.setY(top));
  }
  // Two lintels still spanning their columns.
  for (const [a, b] of [
    [3, 4],
    [6, 7],
  ] as const) {
    const pa = colAt[a];
    const pb = colAt[b];
    if (!pa || !pb || pa.distanceTo(pb) > 5) continue;
    for (let k = 1; k < 4; k++) obstacles.push({ x: pa.x + ((pb.x - pa.x) * k) / 4, z: pa.z + ((pb.z - pa.z) * k) / 4, r: 0.5 });
    const mid = pa.clone().lerp(pb, 0.5);
    const len = pa.distanceTo(pb) + 0.8;
    const y = Math.min(pa.y, pb.y) + 0.3;
    const lintel = new BoxGeometry(len, 0.3, 0.6).rotateY(-Math.atan2(pb.z - pa.z, pb.x - pa.x));
    cols.push(lintel.applyMatrix4(m4.makeTranslation(mid.x, y, mid.z)));
  }
  if (cols.length) {
    const ruins = new Mesh(mergeGeometries(cols), soft(0xe8e0cf, 0.6, 0.2));
    for (const c of cols) c.dispose();
    ruins.castShadow = ruins.receiveShadow = true;
    stage.add(ruins);
  }
  // The water the boats may use: deep enough, clear of the ruins, wonders, shore buildings and bridges.
  const water = boatSea(g, sea(), obstacles, (x, z) => g.inBounds(Math.floor(x), Math.floor(z)) && (city.buildingAt(Math.floor(x), Math.floor(z)) !== NONE || g.road[g.index(Math.floor(x), Math.floor(z))] !== 0));
  const wet2 = (p: Vector3, keep = 1): Vector3 => {
    const [x, z] = nearestWater(water, [p.x, p.z], keep);
    return new Vector3(x, sea(), z);
  };
  /** A water-only course from a to b, its last `len` tiles (a straight line if the water doesn't connect them). */
  const course = (a: Vector3, b: Vector3, len: number): Track => {
    const r = boatRoute(water, [a.x, a.z], [b.x, b.z]);
    return new Track(r ?? [[a.x, a.z], [b.x, b.z]]).tail(len);
  };

  // ── The cast ──
  // Ama Reyes at the bow of her boat, holding her lantern up, a small dark cat on the bow; three boats follow her.
  const boats = [rowboat(true), rowboat(false), rowboat(false), rowboat(false)];
  const lead = boats[0]!;
  for (const b of boats) {
    b.root.scale.setScalar(0.55);
    b.lamp.emissiveIntensity = 2.4;
    stage.add(b.root);
  }
  // Wakes: a V of foam spreading behind each boat while it moves (fading with distance), lying on the water.
  const wakeGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5);
  const wakes = boats.map(() => {
    const on = uniform(0);
    const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const u = uv().x.sub(0.5).abs().mul(2);
    const along = uv().y;
    const arm = float(1).sub(smoothstep(0, 0.09, abs(u.sub(along.mul(0.85)))));
    const churn = float(1).sub(smoothstep(0, 0.18, u)).mul(float(1).sub(smoothstep(0, 0.35, along)));
    const op = arm.add(churn.mul(0.6)).min(1).mul(float(1).sub(along)).mul(on).mul(0.55);
    m.colorNode = vec3(0.9, 0.96, 1).mul(mix(float(1), float(0.4), U.night));
    m.opacityNode = op;
    bloomMRT(m, mrt({ emissive: vec4(vec3(0), op) }));
    const w = new Mesh(wakeGeo, m);
    w.renderOrder = 2;
    w.scale.set(3, 1, 7);
    w.frustumCulled = false;
    stage.add(w);
    return { mesh: w, on };
  });
  const ama = new Person3D(CAST.keeper);
  ama.root.position.set(0, -0.3, 0.55);
  ama.root.rotation.y = -Math.PI / 2;
  ama.act('hold');
  ama.pose.snap();
  lead.root.add(ama.root);
  const cat = new Cat3D();
  cat.paint({ fur: '#1b2130', belly: '#222a3a', mark: '#1b2130', eye: '#ffe27a' }, 2.6);
  cat.winged = false;
  cat.root.scale.setScalar(0.34);
  cat.root.position.set(0, -0.26, 1.12);
  cat.root.rotation.y = -Math.PI / 2;
  cat.pose('sit');
  lead.root.add(cat.root);
  const sailors: Person3D[] = [];
  boats.forEach((b, j) => {
    for (let i = 0; i < 2; i++) {
      const p = new Person3D({ ...crowdLook(j * 7 + i * 3 + 2), hat: 'beanie', prop: 'none' });
      p.root.scale.setScalar(0.9);
      p.root.position.set((i - 0.5) * 0.5, -0.42, -0.7 + i * 0.3);
      p.root.rotation.y = -Math.PI / 2;
      p.act('sit', { headPitch: -0.1 });
      p.pose.snap();
      b.root.add(p.root);
      sailors.push(p);
    }
  });
  // The Compact round a fire on the beach: Ama, the fishers, a child.
  const fire = new Group();
  fire.position.copy(beach);
  const tongue = new Mesh(new ConeGeometry(0.18, 0.6, 12).translate(0, 0.3, 0), glow(0xffa64a, 4));
  fire.add(tongue);
  const logMat = soft(0x5a3a22, 0.9, 0.1);
  for (let i = 0; i < 4; i++) {
    const log = new Mesh(new CylinderGeometry(0.05, 0.05, 0.6, 8), logMat);
    log.rotation.set(Math.PI / 2, 0, (i * Math.PI) / 4);
    log.position.y = 0.05;
    fire.add(log);
  }
  fire.visible = false;
  stage.add(fire);
  const folk = Array.from({ length: 8 }, (_, i) => {
    const p = new Person3D(i === 0 ? CAST.keeper : { ...crowdLook(i * 5 + 1), prop: 'none' });
    const a = (i / 8) * Math.PI * 2 + 0.3;
    const r = 1.35 + hash2(i, 7) * 0.25;
    const x = beach.x + Math.cos(a) * r;
    const z = beach.z + Math.sin(a) * r;
    p.root.scale.setScalar(i === 7 ? 0.3 : 0.45);
    p.root.position.set(x, ground(x, z), z);
    // People face +x; turned to face the fire.
    p.root.rotation.y = Math.atan2(-(beach.z - z), beach.x - x);
    p.act(i === 0 ? 'point' : i % 3 === 0 ? 'think' : 'stand');
    p.pose.snap();
    p.root.visible = false;
    stage.add(p.root);
    return p;
  });
  // The child who plants the seed, crouched over it, facing the sea.
  const child = new Person3D({ ...crowdLook(23), prop: 'none' });
  child.root.scale.setScalar(0.3);
  child.root.position.copy(plant).add(new Vector3(-dir.x * 0.25, 0, -dir.z * 0.25));
  child.root.rotation.y = Math.atan2(-dir.z, dir.x);
  child.act('sit', { headPitch: -0.4 });
  child.pose.snap();
  child.root.visible = false;
  stage.add(child.root);

  // Wild trees off the camp and the seed's spot while the film plays (a trunk through the fire, or the child, is
  // the kind of thing an eye catches); they grow back as they were when it ends.
  const flora = ctx.services.tryGet('world')?.flora;
  if (flora) {
    const cleared: number[] = [];
    const clearRound = (c: Vector3, r: number) => {
      for (let z = Math.floor(c.z - r); z <= Math.ceil(c.z + r); z++)
        for (let x = Math.floor(c.x - r); x <= Math.ceil(c.x + r); x++) {
          if (!g.inBounds(x, z) || Math.hypot(x + 0.5 - c.x, z + 0.5 - c.z) > r + 0.7) continue;
          const idx = g.index(x, z);
          flora.hideTile(idx);
          cleared.push(idx);
        }
    };
    clearRound(beach, 2.8);
    clearRound(plant, 1.6);
    restore = () => {
      for (const idx of cleared) flora.showTile(idx, false);
      restore = () => {};
    };
  }

  // ── Light: the lighthouse lamp and beam; the seed; its roots of light to the hill; the vault's pillar; the ring. ──
  const lampMat = glow(0xfff0c0, 0);
  const lamp = new Mesh(new SphereGeometry(1.1, 20, 14), lampMat);
  lamp.position.copy(light);
  const beamOn = uniform(0);
  const beamMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  beamMat.colorNode = vec3(1, 0.9, 0.62).mul(float(0.2).mul(uv().y.mul(uv().y)).mul(beamOn));
  const beam = new Mesh(new ConeGeometry(6, 90, 24, 1, true).translate(0, -45, 0).rotateZ(Math.PI / 2), beamMat);
  beam.position.copy(light);
  beam.frustumCulled = false;
  stage.add(lamp, beam);
  const seed = new Mesh(new SphereGeometry(0.05, 16, 10), glow(0xfff2c0, 3));
  seed.position.copy(plant).add(new Vector3(0, 0.12, 0));
  seed.visible = false;
  const draw = uniform(0);
  const rootMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  const lit = step(uv().x, draw);
  rootMat.colorNode = vec3(0.65, 1, 0.6).mul(lit.mul(0.45).add(smoothstep(draw.sub(0.06), draw, uv().x).mul(lit).mul(2)));
  const roots = [-1, 0, 1].map((k) => {
    const pts = Array.from({ length: 12 }, (_, i) => {
      const f = i / 11;
      const p = plant.clone().lerp(vault, f);
      const wob = Math.sin(f * Math.PI) * (2 + k * 1.6) * (1 - f * 0.3);
      p.x += side.x * wob;
      p.z += side.z * wob;
      p.y = ground(p.x, p.z) + 0.04;
      return p;
    });
    return new TubeGeometry(new CatmullRomCurve3(pts), 120, 0.025, 5);
  });
  const rootMesh = new Mesh(mergeGeometries(roots), rootMat);
  for (const r of roots) r.dispose();
  rootMesh.frustumCulled = false;
  const ringOn = uniform(0);
  const ringMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  ringMat.colorNode = vec3(0.6, 1, 0.55).mul(ringOn.mul(2.5));
  ringMat.side = DoubleSide;
  // A ribbon round the vault that lies on the land (and the sea) as it runs out: re-draped each frame from the heights.
  const RING_N = 360;
  const ringPos = new Float32Array((RING_N + 1) * 2 * 3);
  const ringGeo = new BufferGeometry();
  ringGeo.setAttribute('position', new BufferAttribute(ringPos, 3));
  const ringIdx: number[] = [];
  for (let k = 0; k < RING_N; k++) {
    const a = k * 2;
    ringIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  ringGeo.setIndex(ringIdx);
  const ring = new Mesh(ringGeo, ringMat);
  ring.frustumCulled = false;
  ring.visible = false;
  const drape = (r: number) => {
    const w = Math.max(0.3, r * 0.012);
    for (let k = 0; k <= RING_N; k++) {
      const a = (k / RING_N) * Math.PI * 2;
      const [c, sn] = [Math.cos(a), Math.sin(a)];
      for (let j = 0; j < 2; j++) {
        const rr = r + (j ? w : -w);
        const x = vault.x + c * rr;
        const z = vault.z + sn * rr;
        const o = (k * 2 + j) * 3;
        ringPos[o] = x;
        ringPos[o + 1] = ground(x, z) + 0.3;
        ringPos[o + 2] = z;
      }
    }
    ringGeo.attributes.position!.needsUpdate = true;
  };
  const pillarOn = uniform(0);
  const pillarMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  pillarMat.colorNode = vec3(1, 0.85, 0.5).mul(pillarOn.mul(float(1).sub(uv().y).pow(2)).mul(0.5));
  const pillar = new Mesh(new CylinderGeometry(0.5, 1.4, 60, 32, 1, true).translate(0, 30, 0), pillarMat);
  pillar.position.copy(vault);
  pillar.visible = false;
  // The storm: rain that follows the boat.
  const rain = stage.addRain(at(shore + 100), 16, 14, 2500);
  rain.visible = false;
  stage.add(seed, rootMesh, ring, pillar);

  // ── Per frame: the boats sail and rock (hard in the storm); the hour moves; the lamp, the roots, the ring. ──
  /** Each boat sails a course: `dur` seconds from `t0`, easing in from rest and out to a stop. */
  type Voyage = { track: Track; t0: number; dur: number; heading: number; phase: number; speed: number };
  const voyages: Voyage[] = boats.map(() => ({ track: new Track([[0, 0]]), t0: 0, dur: 0, heading: 0, phase: 0, speed: 0 }));
  const go = (i: number, track: Track, t0: number, dur: number) => {
    const v = voyages[i]!;
    v.track = track;
    v.t0 = t0;
    v.dur = dur;
    v.heading = track.at(0.5, { x: 0, z: 0, heading: v.heading }).heading;
  };
  /** Holds a boat at rest at `p`, bow toward `heading`. */
  const moor = (i: number, p: Vector3, heading: number) => {
    const v = voyages[i]!;
    v.track = new Track([[p.x, p.z]]);
    v.dur = 0;
    v.heading = heading;
  };
  const pos = { x: 0, z: 0, heading: 0 };
  /** Smootherstep progress: a boat gathers way and loses it, never jumps to speed. */
  const way = (k: number) => k * k * k * (k * (k * 6 - 15) + 10);
  let storm = 0;
  let hour = { from: 0.02, to: 0.02, at: 0, dur: 1 };
  let litAt = -1;
  let rootsAt = -1;
  let bloomAt = -1;
  let ringAt = -1;
  let ringGrow = 24;
  const hourTo = (to: number, dur: number) => {
    hour = { from: stage.timeOfDay ?? 0.02, to, at: stage.t, dur };
  };
  const hourNow = (to: number) => {
    hour = { from: to, to, at: stage.t, dur: 1 };
  };
  stage.onFrame = (t, dt) => {
    boats.forEach((b, i) => {
      const v = voyages[i]!;
      const k = v.dur > 0 ? Math.min(1, Math.max(0, (t - v.t0) / v.dur)) : 1;
      const s0 = v.track.length * way(k);
      v.track.at(s0, pos);
      b.root.position.set(pos.x, 0, pos.z);
      // Speed (tiles/s) from the eased progress; the bow turns toward the course gradually, as a boat steers.
      const k2 = v.dur > 0 ? Math.min(1, Math.max(0, (t + 0.05 - v.t0) / v.dur)) : 1;
      v.speed = dt > 0 ? (v.track.length * (way(k2) - way(k))) / 0.05 : v.speed;
      if (v.speed > 0.05) {
        let d = pos.heading - v.heading;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        v.heading += d * Math.min(1, dt * 2.5);
      }
      b.root.rotation.order = 'YXZ';
      b.root.rotation.y = v.heading;
      // Afloat: the origin rides BOAT_FLOAT over the sea; heave, roll and pitch stay small enough that the rim never
      // dips under the surface (the storm's motion comes mostly from roll and pitch, as a small boat's does).
      const rough = storm;
      b.root.position.y = sea() + BOAT_FLOAT * 0.55 + Math.sin(t * (1.3 + rough * 1.2) + i) * (0.01 + rough * 0.035);
      b.root.rotation.z = Math.sin(t * (0.9 + rough * 0.8) + i * 2) * (0.035 + rough * 0.15) - Math.min(0.06, v.speed * 0.01);
      b.root.rotation.x = Math.sin(t * (1.1 + rough) + i) * (0.015 + rough * 0.07);
      // Oars: a stroke while under way (blade in on the pull, feathered up on the return); at rest along the gunwales.
      const moving = v.speed > 0.15 && b !== lead;
      if (moving) v.phase += dt * 2.6;
      b.oars.forEach((oar, j) => {
        const sd = j === 0 ? 1 : -1;
        oar.rotation.order = 'YXZ';
        if (moving) {
          const pull = Math.sin(v.phase);
          oar.rotation.set(-0.22 - 0.12 * Math.max(0, Math.cos(v.phase)), -sd * (Math.PI / 2 - 0.25) + sd * pull * 0.45, 0);
        } else oar.rotation.set(0.1, 0, sd * 0.12);
      });
      const w = wakes[i]!;
      w.on.value += (Math.min(1, v.speed / 2.5) - w.on.value) * Math.min(1, dt * 3);
      w.mesh.position.set(pos.x - Math.sin(v.heading) * 0.6, sea() + 0.02, pos.z - Math.cos(v.heading) * 0.6);
      w.mesh.rotation.y = v.heading;
    });
    ama.update(dt);
    cat.update(dt);
    for (const p of sailors) p.update(dt);
    for (const p of folk) if (p.root.visible) p.update(dt);
    if (child.root.visible) child.update(dt);
    rain.position.copy(lead.root.position);
    const hk = Math.min(1, (t - hour.at) / hour.dur);
    stage.setTime(hour.from + (hour.to - hour.from) * (hk * hk * (3 - 2 * hk)));
    if (litAt >= 0 && (stage.timeOfDay ?? 0) > 0.2 && (stage.timeOfDay ?? 0) < 0.8) {
      // Day: the lamp burns low and its beam is gone.
      lampMat.emissiveIntensity = 0;
      beamOn.value = 0;
    } else if (litAt >= 0) {
      const l = Math.min(1, (t - litAt) / 0.8);
      lampMat.emissiveIntensity = l * 6 * (1 + Math.sin(t * 7) * 0.05);
      beamOn.value = l;
      beam.rotation.y = (t - litAt) * 0.8;
    }
    if (fire.visible) tongue.scale.set(1 + Math.sin(t * 13) * 0.08, 1 + Math.sin(t * 9) * 0.15, 1 + Math.sin(t * 11) * 0.08);
    if (rootsAt >= 0) {
      const r = (t - rootsAt) / 2.6;
      seed.visible = r < 0.25;
      seed.position.y = plant.y + 0.12 - Math.min(1, r * 4) * 0.12;
      draw.value = Math.min(1, Math.max(0, r));
    }
    if (bloomAt >= 0) {
      const b = t - bloomAt;
      pillar.visible = true;
      pillarOn.value = Math.min(1, b * 2) * Math.max(0, 1 - (b - 3) / 3);
    }
    if (ringAt >= 0) {
      const b = t - ringAt;
      ring.visible = true;
      drape(2 + b * ringGrow);
      ringOn.value = Math.min(1, b * 3) * Math.max(0, 1 - b / 4.5);
    }
    stage.anchor.copy(lead.root.position);
  };
  const cut = (from: Framing, to?: Framing, dur = 0, o: Partial<Shot> = {}) => {
    stage.shots = [{ at: stage.t, dur, from, to, ...o }];
  };

  // ── DOM over the frame: lightning, the hologram of the island's real map, the name, petals. ──
  const bolt = h('div', { class: 'ftl-bolt' });
  const map = h('canvas', { class: 'ftl-map' }) as HTMLCanvasElement;
  drawIsland(map, city.seed, city.size, mapOfCity(city));
  const here = h(
    'div',
    { class: 'ftl-here', style: `left:${(6 + (88 * hamlet.x) / S).toFixed(2)}%;top:${(6 + (88 * hamlet.z) / S).toFixed(2)}%` },
    h('i', {}),
    h('b', {}, name),
  );
  const holo = h(
    'div',
    { class: 'ftl-holo' },
    h('div', { class: 'ftl-scan' }),
    h('div', { class: 'ftl-plate' }, map, h('div', { class: 'ftl-grid' }), here, h('div', { class: 'ftl-tag' }, h('i', {}), `Island #${city.seed} · Seedvault grid online`)),
  );
  const flash = h('div', { class: 'ftl-flash' });
  const petals = h('div', { class: 'ftl-petals' });
  const title = h('div', { class: 'ftl-title' });
  reel.set.append(bolt, holo, flash, petals, title);
  let thunder = 0;
  /** Lightning now and then while the storm lasts, its thunder a moment later. */
  const lightning = async () => {
    while (reel.alive && storm > 0) {
      if (!(await reel.wait(1400 + hash2(thunder++, 9) * 1800))) return;
      if (storm <= 0) return;
      reel.pop(bolt);
      reel.hit('thunder', 0.25 + hash2(thunder, 4) * 0.5);
    }
  };

  // The storm: the lead boat blown in from far out, across the wind; the others wait out of sight.
  // Blown in on a water-only course: its last 42 tiles end seaward of the ruins.
  const blownTo = wet2(at(shore + 46, 6), 2);
  const stormTrack = course(at(shore + 150, -40), blownTo, 42);
  for (let i = 1; i < boats.length; i++) moor(i, wet2(at(shore + 170 + i * 10, 30 + i * 4), 2), yawSea + Math.PI);
  go(0, stormTrack, 1e9, 16);
  stage.setFog(null);
  const film = async () => {
    reel.cue('cs-night');
    reel.bed('sea', 0.9, 2);
    reel.bed('wind', 0.8, 2);
    reel.bed('rain', 0.8, 2);
    reel.bed('drone', 0.2, 3);
    if (!(await reel.wait(0))) return;
    stage.openLocation(0.02);
    storm = 1;
    rain.visible = true;
    go(0, stormTrack, stage.t, 16);
    // Low beside the boat in the storm, the island a dark line ahead.
    // Framed in the boat's own axes (bow f, beam r): beside and astern, looking past the bow.
    const h0 = voyages[0]!.heading;
    const [fx, fz, rx, rz] = [Math.sin(h0), Math.cos(h0), Math.cos(h0), -Math.sin(h0)];
    const sx = rx * 4.6 - fx * 2.6;
    const sz = rz * 4.6 - fz * 2.6;
    cut({ pos: [sx, 1.7, sz], look: [fx * 1.2, 0.45, fz * 1.2], fov: 40 }, { pos: [sx * 0.85, 1.5, sz * 0.85], look: [fx * 1.6, 0.5, fz * 1.6], fov: 38 }, 6, { rel: true });
    if (opts.instant) {
      // Held only until the first shot is ready: its shaders built and a few frames of it drawn, so the film opens on a
      // moving picture, not a compile stall. The loading screen under it (a founding: D-184) may still be finishing
      // its last stages; the film covers it from here (`film-covers` hides it) rather than waiting for its fade.
      const held = performance.now();
      try {
        await ctx.services.get('render').postfx.precompile();
      } catch {
        /* compiled on first draw instead */
      }
      const f0 = ctx.engine.frames;
      for (let i = 0; i < 80 && ctx.engine.frames < f0 + 4; i++) if (!(await reel.wait(50))) return;
      document.body.classList.add('film-covers');
      // The lantern gets its moment (lit and blooming) however quickly the shot was ready.
      const lit0 = performance.now() - held;
      if (lit0 < LANTERN_MIN_MS && !(await reel.wait(LANTERN_MIN_MS - lit0))) return;
      reel.root.classList.remove('hold');
      console.info('[film] first light held on black ms', Math.round(performance.now() - held));
      // Once the loading screen has finished under the film, it no longer needs hiding.
      void (async () => {
        for (let i = 0; i < 300 && document.querySelector('.boot-screen:not(.bt-gone)'); i++) await new Promise((r) => setTimeout(r, 100));
        document.body.classList.remove('film-covers');
      })();
    }

    // ══ I. The Storm ══
    void lightning();
    reel.chapter('I', 'The Storm', 'LT 98 · The Drift', 3200);
    if (!(await reel.wait(1600))) return;
    reel.say('Before the city, there was only the sea, and the Drift: boats that never stop moving.');
    if (!(await reel.wait(3000))) return;
    reel.clue('Her mother was a Tidekin reef-singer who left this island as a girl. Ama never believed a word of her stories.', 5400);
    reel.say('One spring night, a storm blew a fisher named Ama Reyes far off her course…');
    if (!(await reel.wait(3400))) return;

    // Dawn after the storm: from behind the columns, the boat drifting in.
    storm = 0;
    rain.visible = false;
    reel.bed('rain', 0, 2);
    reel.bed('wind', 0.25, 2);
    reel.bed('sea', 0.5, 2);
    reel.bed('drone', 0, 2);
    hourTo(0.26, 3.4);
    reel.hit('swell', 0.4, 3);
    reel.hit('gulls', 2);
    // Behind and above the boat as it drifts the last of its course, the ruins and the island ahead.
    cut({ pos: over(at(shore + 74, -8), 3.4), look: v(at(shore + 30, 2), 0.6), fov: 38 }, { pos: over(at(shore + 68, -7), 3), look: v(at(shore + 27, 1), 0.7), fov: 36 }, 5);
    reel.say('…and at dawn she drifted into a bay where white columns stood in the sea.');
    if (!(await reel.wait(2700))) return;
    reel.clue('The stories were true. Under the bay lay Halcyon, the marble city the sea had taken a hundred years before.', 5400);
    if (!(await reel.wait(3200))) return;

    // ══ II. The Light ══
    hourNow(0.93);
    const lhYaw = Math.atan2(light.x - S / 2, light.z - S / 2);
    cut(orbit(v(light, -6), 70, lhYaw, 0.1, 34), orbit(v(light, -6), 58, lhYaw + 0.18, 0.08, 32), 6);
    reel.bed('sea', 0.6, 1.5);
    reel.bed('wind', 0.35, 1.5);
    reel.chapter('II', 'The Light', 'LT 98 · The north rock', 3000);
    if (!(await reel.wait(1500))) return;
    reel.say('She came back in spring with a crate of solar glass, and on the north rock she built a light.');
    if (!(await reel.wait(3200))) return;
    litAt = stage.t;
    reel.pop(flash, 'go');
    reel.cue('cs-reveal');
    reel.hit('shimmer', 0);
    reel.hit('swell', 0.2, 3);
    reel.say('The first light on the island in a hundred years.');
    reel.clue('Coral red and pearl white, band by band, so that on a grey morning a sailor can count the stripes and know where home is.', 5200);
    if (!(await reel.wait(3400))) return;

    // The boats follow it home.
    // Moorings in open water off the beach, a few boat-lengths apart; each boat rows in on its own water-only course,
    // a little after the one ahead, all at the same pace (so they never close on each other).
    const home: Vector3[] = [];
    for (const [d, s0] of [
      [6, 1],
      [7, -3.5],
      [8, 4.5],
      [9, -7],
    ] as const) {
      let p = wet2(at(shore + d, s0), 1);
      for (let tries = 0; tries < 6 && home.some((q) => q.distanceTo(p) < 3); tries++) p = wet2(at(shore + d + 2 + tries * 2, s0 + (s0 < 0 ? -2 : 2)), 1);
      home.push(p);
    }
    const tracks = home.map((p, i) => course(at(shore + 90 + i * 6, (i % 2 ? -1 : 1) * i * 4), p, 36));
    boats.forEach((_, i) => go(i, tracks[i]!, stage.t + i * 1.1, 12));
    reel.bed('choir', 0.25, 2);
    cut({ pos: over(at(shore + 98, 10), 9), look: v(hamlet, 4), fov: 42 }, { pos: over(at(shore + 80, 8), 7), look: v(hamlet, 4), fov: 40 }, 4);
    reel.say('One boat followed it home. Then another. Then a handful more.');
    if (!(await reel.wait(3000))) return;
    // On the lead boat's bow: Ama's lantern, and a cat nobody remembers bringing.
    const h1 = voyages[0]!.heading;
    const [bx, bz, sx1, sz1] = [Math.sin(h1), Math.cos(h1), Math.cos(h1), -Math.sin(h1)];
    const bowX = bx * 2.1 + sx1 * 0.9;
    const bowZ = bz * 2.1 + sz1 * 0.9;
    cut({ pos: [bowX, 0.6, bowZ], look: [bx * 0.55, 0.25, bz * 0.55], fov: 34 }, { pos: [bowX * 0.85, 0.55, bowZ * 0.85], look: [bx * 0.6, 0.22, bz * 0.6], fov: 32 }, 3.6, { rel: true });
    cat.pose('look');
    cat.blink();
    reel.cue('cs-blink');
    reel.say('');
    reel.clue('There was a small dark cat on her bow. Nobody remembers bringing it.', 3800);
    if (!(await reel.wait(3600))) return;

    // ══ III. The Seed ══
    hourNow(0.3);
    reel.bed('choir', 0, 1.5);
    reel.cue('day');
    // The boats are drawn up on the shore now.
    // Moored where they came in, bows to the beach.
    boats.forEach((_, i) => moor(i, home[i]!, Math.atan2(-dir.x, -dir.z) + (i - 1.5) * 0.25));
    cat.root.visible = false;
    ama.root.visible = false;
    cut(orbit(v(hamlet, 2), 26, yawSea - 0.35, 0.28, 40), orbit(v(hamlet, 2), 21, yawSea - 0.15, 0.24, 38), 4);
    reel.chapter('III', 'The Seed', 'LT 100 · First Light', 3000);
    if (!(await reel.wait(1500))) return;
    reel.say('They fished, mended nets and built a few homes by the water. Nobody meant to found a city.');
    if (!(await reel.wait(3400))) return;

    // A child plants a seed.
    child.root.visible = seed.visible = true;
    const plantView = v(plant, 0.25);
    cut(orbit(plantView, 2.4, yawSea + 1.1, 0.35, 34), orbit(plantView, 1.8, yawSea + 0.9, 0.3, 32), 3.2);
    reel.say('Then a child planted a seed.');
    if (!(await reel.wait(1600))) return;
    rootsAt = stage.t;
    reel.hit('thud', 0);
    reel.hit('shimmer', 0.3);
    reel.hit('riser', 0.4, 2.2);
    if (!(await reel.wait(1300))) return;

    // Its roots of light run through the ground to the hill; the vault opens.
    cut(orbit(v(vault, 3), 40, yawSea + 0.3, 0.35, 44), orbit(v(vault, 3), 34, yawSea + 0.45, 0.32, 42), 4);
    reel.say('Its roots touched the old soil, and deep in the hill, a door shut for a hundred years swung open.');
    if (!(await reel.wait(1500))) return;
    bloomAt = ringAt = stage.t;
    reel.cue('cs-reveal');
    reel.hit('boom', 0);
    reel.hit('choir', 0.3, 3);
    reel.clue('Inside: every seed Halcyon ever grew, a map of all the island’s water, and something asleep that would one day count everyone. Twice.', 6000);
    if (!(await reel.wait(3300))) return;

    // The ring runs out over the whole island: the old grid wakes.
    hourTo(0.42, 3);
    reel.bed('hum', 0.45, 1.5);
    // A second, wider ring: out over the whole island.
    ringAt = stage.t;
    ringGrow = S * 0.12;
    const mid: V3 = [S / 2, sea(), S / 2];
    cut(orbit(mid, S * 0.75, yawSea, 0.75, 44), orbit(mid, S * 0.68, yawSea + 0.12, 0.8, 44), 3.6);
    reel.say('Under the whole island, the old grid hummed back to life.');
    if (!(await reel.wait(3300))) return;

    // ══ IV. The Compact ══
    hourNow(0.72);
    reel.bed('hum', 0, 1.5);
    reel.bed('sea', 0.4, 1.5);
    child.root.visible = false;
    rootMesh.visible = false;
    fire.visible = true;
    for (const p of folk) p.root.visible = true;
    const circle = v(beach, 0.35);
    cut(orbit(circle, 4.2, yawSea + 0.4, 0.24, 38), orbit(circle, 3.6, yawSea + 1.5, 0.2, 36), 9, { ease: 'linear' });
    reel.chapter('IV', 'The Compact', 'LT 100 · Day 1', 3000);
    if (!(await reel.wait(1500))) return;
    reel.say('The settlers met round a fire on the beach. They had all heard what became of Halcyon.');
    if (!(await reel.wait(3400))) return;
    reel.say('They wanted no mind to rule them: a person, answerable to them all.');
    reel.clue('Make this a city like Halcyon was. And do not let it end like Halcyon did.', 5000, 'The charge');
    if (!(await reel.wait(3600))) return;
    folk.forEach((p, i) => p.act(i % 2 ? 'cheer' : 'wave'));
    reel.hit('crowd', 0);
    reel.say('So the Island Compact chose a steward.');
    if (!(await reel.wait(2400))) return;

    // The island's map, the grid online.
    reel.on('holo');
    hourTo(0.66, 3);
    reel.cue('ready');
    reel.hit('shimmer', 0.2);
    cut(orbit(mid, S * 0.75, yawSea + 0.3, 0.75, 44), orbit(mid, S * 0.7, yawSea + 0.42, 0.8, 44), 3);
    reel.say('Someone to run the old grid, and keep it running.');
    if (!(await reel.wait(2800))) return;

    // The name, over the hamlet in the evening sun.
    reel.on('named');
    reel.pop(flash, 'go');
    cut(orbit(v(hamlet, 3), 40, yawSea - 0.3, 0.4, 42), orbit(v(hamlet, 3), 48, yawSea + 0.5, 0.45, 42), 16, { ease: 'linear' });
    const diff = DIFFICULTIES[city.steward.difficulty]?.label;
    // Letters drop one by one, but words stay whole (a long name wraps between words, and shrinks to fit).
    let li = 0;
    const words = name.split(/\s+/).filter(Boolean);
    const longest = Math.max(...words.map((w) => w.length), 4);
    title.replaceChildren(
      h('div', { class: 'ftl-kick' }, 'Founded · Day 1', diff ? ` · ${diff} difficulty` : ''),
      h(
        'div',
        { class: 'ftl-name', style: `--len:${longest};--all:${Math.max(10, name.length)}` },
        ...words.map((w) => h('span', { class: 'ftl-word' }, ...[...w].map((ch) => h('span', { style: `--i:${li++}` }, ch)))),
      ),
      h('p', { class: 'ftl-sub' }, 'The Island Compact chose you, steward. Make it shine, and make it last.'),
      h('button', { class: 'ftl-go', onClick: () => reel.finish() }, 'Begin'),
    );
    title.classList.add('show');
    reel.cue('cs-fanfare');
    reel.hit('resolve', 0.3);
    reel.say('');
    for (let i = 0; i < 40; i++)
      petals.append(
        h('i', {
          style: `left:${(Math.random() * 100).toFixed(1)}%;--d:${(Math.random() * 2.2).toFixed(2)}s;--r:${(Math.random() * 540 - 270).toFixed(0)}deg;--s:${(0.6 + Math.random() * 0.8).toFixed(2)};--c:${PETALS[i % PETALS.length]};--sway:${(Math.random() * 14 - 7).toFixed(1)}vw`,
        }),
      );
    petals.classList.add('show');
    reel.root.querySelector('.reel-skip')?.classList.add('hidden');
    (title.querySelector('.ftl-go') as HTMLElement | null)?.focus({ preventScroll: true });
    if (!(await reel.wait(14000))) return;
    reel.finish();
  };
  void film();
}
