import {
  AdditiveBlending,
  BoxGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  BackSide,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three/webgpu';
import { float, smoothstep, step, uniform, uv, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameContext } from '@/game/context';
import { h } from '@/ui/dom';
import { hash2 } from '@/sim/random';
import { openReel } from '@/modules/moments/reel';
import { FilmStage } from '@/modules/moments/FilmStage';
import { glow, hard, part, soft } from '@/modules/moments/actors/rig';
import { orbit, type Framing, type Shot, type V3 } from '@/modules/moments/shots';
import { LOOKS, mixLook, type StageLook } from '@/render/stageUniforms';
import { BLADE, Cat3D, Fish3D, type CatPose } from './cat3d';
import { Warden } from './warden';
import type { Coat } from './art';
import './cutscene.css';
import { INTROS } from '@/modules/moments/loading';

/** Who plays the stray: the island's own cat, and the island. */
export interface Cast {
  name: string;
  coat: Coat;
  island: string;
}

/**
 * "The Stray" (D-178, in 3D since D-196, a fishers' tale since D-249): how the island's cat got its wings, then how it
 * adopted the steward, ~70 s. The canon is `docs/lore/bible.md` (Part I, "The Kingfisher"). Four acts on the 3D
 * film stage, two sets:
 *
 * 1. **The Guardian** (the bay set, Halcyon at noon): the bronze Kingfisher on its plinth in the harbour mouth spreads
 *    its wings and the sea calms; the Long Tide comes over the walls and takes it down.
 * 2. **The Deep**: a century on the sea floor among the drowned columns, turning to verdigris.
 * 3. **The Stray**: the lighthouse is lit, the fishers come home, and a cat nobody owns lives on the columns in the
 *    bay. The night a seed wakes the old grid, light runs along the sea floor and the Warden's eye opens; the stray
 *    leans to look and falls in; the Warden lifts its head, its wings come apart into light round the sinking cat,
 *    and the cat comes up out of the sea flying on them.
 * 4. **The Rooftop** (the rooftop set, the original film): the good fish, the creep, the pounce, dawn paints its
 *    coat, it spreads its wings, a slow blink, the collar and the card.
 *
 * The tale says what the fishers saw, never why the Warden gave its wings. The star is the procedural cat
 * (`cat3d.ts`) in its shadow coat until dawn; the Warden is `warden.ts`. Captions, pins and the end card are DOM over
 * the 3D frame (the reel kit). Skip with the button or Esc; replayable from Build → Goals → Replays.
 */

/** The stray's colours: almost the night sky, with lamp eyes. */
const SHADOW = { fur: '#1b2130', belly: '#222a3a', mark: '#1b2130', eye: '#ffe27a' };
const PAW_COLOURS = ['#ffcf6a', '#ff9ec4', '#8ef07a', '#9fd8ff', '#ffffff'];

/** Night over the rooftops (moonlight from the west) and the dawn that breaks behind the cat (sun low in the east). */
const NIGHT: StageLook = { ...LOOKS.night, env: 0.45, sunDir: [-0.45, 0.62, 0.4], key: 0x9fb8ff, keyI: 0.75, rimI: 0.7, hemiI: 0.28, top: 0x03070f, low: 0x13284a, bloom: 1.1 };
const DAWN: StageLook = { ...LOOKS.dusk, night: 0.12, sunDir: [0.75, 0.3, 0.45], key: 0xffc493, keyI: 2.5, rimI: 1.2, hemiI: 0.9, top: 0x2d4a80, low: 0xffa77a, bloom: 0.8, zenith: 0x6d8fd0, horizon: 0xffc09a };
/** Halcyon's harbour at noon, the Long Tide's storm, the sea floor, and the bay by moonlight a century on. */
const NOON: StageLook = { ...LOOKS.day, env: 0.7, sunDir: [0.4, 0.7, -0.55], key: 0xfff0d8, keyI: 1.6, rimI: 0.5, hemiI: 0.55, top: 0x3a7ccf, low: 0xa8d2f0, zenith: 0x5fa4ff, horizon: 0xcfe4f2, bloom: 0.35 };
const STORM: StageLook = { ...LOOKS.dusk, env: 0.22, night: 0.55, sunDir: [-0.3, 0.8, 0.4], key: 0x8a9ab0, keyI: 0.45, rimI: 0.3, hemiI: 0.3, top: 0x1c2430, low: 0x46525e, zenith: 0x2a3440, horizon: 0x56606a, bloom: 0.6 };
const DEEP: StageLook = { ...LOOKS.night, env: 0.25, night: 0.7, sunDir: [0.1, 1, 0.2], key: 0x7fd8e8, keyI: 0.7, rimI: 0.25, hemiI: 0.3, top: 0x1d6a88, low: 0x05202e, zenith: 0x1d6a88, horizon: 0x0a3a50, bloom: 0.9 };
const BAY: StageLook = { ...NIGHT, sunDir: [0.3, 0.55, 0.8], keyI: 0.9, rimI: 0.8, hemiI: 0.32, low: 0x16304e, bloom: 1.2 };

/** The cat's size on the rooftop set: a little larger than life against the houses, as a film's star is. */
const CAT = 0.12;
/** In the bay, beside a guardian twenty times its size. */
const CAT_BAY = 0.2;
/** Where the bay set stands: out to sea from the rooftops (+z), behind every rooftop camera. */
const BAY_OFF = 150;
/** The bay's sea floor and the sea over it: shallow under Halcyon, deep after the Long Tide. */
const SHALLOW = 0.35;
const FLOOD = 3.4;
const WARDEN = 1.3;
const BOX = new BoxGeometry(1, 1, 1);

const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

export function playAdoption(ctx: GameContext, cast: Cast, done: () => void): void {
  const stage = FilmStage.get(ctx);
  stage.clear();
  const reel = openReel(ctx, { scene: 'sx', label: 'The stray', key: -2, leak: 'rgba(160, 170, 255, 0.14)', leaving: () => stage.close() }, done);

  // ── The rooftop set: at the island's heart (night windows read the city's activity there), on its ground. ──
  const { city } = ctx;
  const cx = city.size / 2;
  const base = Math.max(0, city.grid.heightAt(cx, cx));
  const O = new Vector3(cx, base, cx);
  // The hero roof: a studio's flat garden roof, the cat's lookout over a street of homes and the towers beyond.
  const roof = stage.addBuilding('living-studio', 0, O.x, O.z, 0, base);
  stage.addBuilding('garden-residence', 0, O.x - 3, O.z + 0.4, Math.PI / 2, base);
  stage.addBuilding('garden-residence', 0, O.x + 3.1, O.z - 0.3, -Math.PI / 2, base);
  stage.addBuilding('garden-residence', 1, O.x - 1.5, O.z - 3.6, 0, base);
  stage.addBuilding('garden-residence', 0, O.x + 1.8, O.z - 3.9, Math.PI, base);
  stage.addBuilding('canopy-tower', 1, O.x + 4.5, O.z - 8.5, 0.4, base);
  stage.addBuilding('canopy-tower', 2, O.x - 7, O.z - 11, -0.3, base);
  stage.addBuilding('wind-turbine', 0, O.x + 10, O.z - 15, 0, base);
  stage.addBuilding('vertical-forest', 0, O.x - 1, O.z - 20, 0, base);

  // The walk: along the hero roof's front, the cat from its hiding spot on the right to the fish on the left.
  const z = (roof.min.z + roof.max.z) / 2 + 0.15;
  const x0 = roof.min.x + (roof.max.x - roof.min.x) * 0.72;
  const xFish = roof.min.x + (roof.max.x - roof.min.x) * 0.3;
  // The deck: the roof's most common height along the walk (panels and pergolas standing on it don't lift the cat).
  const heights = Array.from({ length: 11 }, (_, i) => stage.heightAt(xFish - 0.3 + ((x0 - xFish + 0.6) * i) / 10, z, base)).sort((a, b) => a - b);
  const deck = heights[5]!;
  const top = (_x: number) => deck;
  const catAt = (x: number) => new Vector3(x, top(x), z);

  // ── The bay set: Halcyon's harbour mouth, out to sea from the rooftops. Inland is −z, the open sea +z. ──
  const S = new Vector3(O.x, base, O.z + BAY_OFF);
  const P = (x: number, y: number, zz: number) => new Vector3(S.x + x, base + y, S.z + zz);
  const v3 = (p: Vector3): V3 => [p.x, p.y, p.z];
  const marble = soft(0xe2d8c4, 0.6, 0.2);
  const stone = hard(0xcfc6b4, 0.85);
  // The quay, and a terrace of white houses behind it (the game's own, in Halcyon's marble).
  part(BOX, stone, stage.set, S.x, base + 0.3, S.z - 4, 22, 0.6, 3).receiveShadow = true;
  part(BOX, stone, stage.set, S.x, base + 0.6, S.z - 9, 24, 1.2, 7).receiveShadow = true;
  ['garden-residence', 'lotus-pavilion', 'living-studio', 'moonflower-hall', 'travertine-baths'].forEach((id, i) =>
    stage.addBuilding(id, 0, S.x - 8 + i * 4, S.z - 9.5 + hash2(i, 4) - 0.5, hash2(i, 5) * 0.6 - 0.3, base + 1.2, 1, { col: 0xe6ddcc, k: 0.45 }),
  );
  // The harbour colonnade along the quay (one merged mesh).
  const cols: BufferGeometry[] = [];
  const m4 = new Matrix4();
  for (let i = 0; i < 13; i++) {
    const x = -9 + i * 1.5;
    const hgt = 2;
    cols.push(new CylinderGeometry(0.13, 0.15, hgt, 14).applyMatrix4(m4.makeTranslation(x, 0.6 + hgt / 2, -3)));
    cols.push(new BoxGeometry(0.4, 0.1, 0.4).applyMatrix4(m4.makeTranslation(x, 0.6 + hgt + 0.05, -3)));
  }
  cols.push(new BoxGeometry(18.6, 0.2, 0.45).applyMatrix4(m4.makeTranslation(0, 0.6 + 2.2, -3)));
  const colonnade = new Mesh(mergeGeometries(cols), marble);
  for (const g of cols) g.dispose();
  colonnade.position.set(S.x, base, S.z);
  colonnade.castShadow = colonnade.receiveShadow = true;
  stage.add(colonnade);
  // The Kingfisher's plinth in the harbour mouth.
  part(new CylinderGeometry(0.7, 0.85, 2.2, 28), stone, stage.set, S.x, base + 1.1, S.z + 3, 1).receiveShadow = true;
  part(new CylinderGeometry(1.1, 1.2, 0.25, 28), stone, stage.set, S.x, base + 0.12, S.z + 3, 1);
  // A broken column standing just out of the sea after the Long Tide: the stray's home.
  const perchTop = FLOOD + 0.31;
  const perch = new Group();
  part(new CylinderGeometry(0.22, 0.26, FLOOD + 0.25, 16), marble, perch, S.x - 2.2, base + (FLOOD + 0.25) / 2, S.z + 5, 1);
  part(BOX, marble, perch, S.x - 2.2, base + FLOOD + 0.28, S.z + 5, 0.5, 0.06, 0.5);
  part(new SphereGeometry(1, 20, 12), hard(0x5d6a70, 0.9), perch, S.x - 2.2, base + FLOOD - 0.08, S.z + 5, 0.75, 0.22, 0.6);
  perch.visible = false;
  stage.add(perch);
  const perchPt = P(-2.2, perchTop, 5);
  // The Tidewatch Lighthouse far out on its rock (a century later), its beam turning.
  const lighthouse = new Group();
  const lh = P(16, 0, 40);
  part(new SphereGeometry(1, 20, 12), hard(0x4a5560, 0.9), lighthouse, lh.x, base + FLOOD - 0.2, lh.z, 3, 1.2, 2.4);
  part(new CylinderGeometry(0.6, 0.85, 6, 20), hard(0xf4efe6, 0.5), lighthouse, lh.x, base + FLOOD + 3, lh.z, 1);
  for (let i = 0; i < 3; i++) part(new CylinderGeometry(0.66 + i * 0.07, 0.7 + i * 0.07, 0.6, 20), hard(0xc8402e, 0.5), lighthouse, lh.x, base + FLOOD + 4.6 - i * 1.7, lh.z, 1);
  part(new SphereGeometry(0.45, 16, 12), glow(0xfff0c0, 4), lighthouse, lh.x, base + FLOOD + 6.4, lh.z, 1);
  const beamMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  beamMat.colorNode = vec3(1, 0.9, 0.62).mul(float(0.16).mul(uv().y.mul(uv().y)));
  const beam = new Mesh(new ConeGeometry(3, 34, 20, 1, true).translate(0, -17, 0).rotateZ(Math.PI / 2), beamMat);
  beam.position.set(lh.x, base + FLOOD + 6.4, lh.z);
  lighthouse.add(beam);
  lighthouse.visible = false;
  stage.add(lighthouse);

  // The Kingfisher: standing on its plinth, then fallen on the sea floor.
  const warden = new Warden();
  warden.root.scale.setScalar(WARDEN);
  const STAND = P(0, 2.2, 3);
  const FALLEN = P(1.4, 0.1, 6.2);
  const FALL_R = new Vector3(0.42, 0.5, 0.28);
  warden.root.position.copy(STAND);
  stage.add(warden.root);

  // The sea (raised by the Long Tide), rain, light shafts under the surface.
  const sea = stage.addSea(P(0, 0, 10), base + SHALLOW, 260);
  const rain = stage.addRain(P(0, 0, 2), 14, 12, 2500);
  rain.visible = false;
  const shaftMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  shaftMat.colorNode = vec3(0.5, 0.9, 1).mul(float(0.03).mul(uv().y));
  const shafts = new Group();
  for (let i = 0; i < 6; i++) {
    const sh = part(new ConeGeometry(0.8 + hash2(i, 2), 5, 16, 1, true).translate(0, -2.5, 0), shaftMat, shafts, S.x - 6 + i * 2.6, base + FLOOD + 0.1, S.z + 2 + hash2(i, 3) * 5, 1);
    sh.rotation.z = 0.25;
    sh.castShadow = false;
  }
  shafts.visible = false;
  stage.add(shafts);
  // Under the sea, past the fog: the water itself (else the empty background shows between sea floor and surface).
  const DEEP_WATER = 0x0a3346;
  const backdrop = new Mesh(new SphereGeometry(40, 24, 12), new MeshBasicNodeMaterial({ color: DEEP_WATER, side: BackSide, fog: false, depthWrite: false }));
  backdrop.position.copy(S);
  backdrop.renderOrder = -3;
  backdrop.visible = false;
  stage.add(backdrop);
  // The old grid: three conduits of light from the hills, down the quay and along the sea floor to the Warden.
  const draw = uniform(0);
  const gridMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  const lit = step(uv().x, draw);
  gridMat.colorNode = vec3(0.55, 1, 0.92).mul(lit.mul(0.7).add(smoothstep(draw.sub(0.08), draw, uv().x).mul(lit).mul(2.5)));
  const conduits = [-1, 0, 1].map((d) => {
    const pts = [P(d * 2 - 6, 1.24, -12), P(d * 1.5 - 3, 1.24, -6.5), P(d - 1.5, 0.64, -3.9), P(d * 0.6 - 0.5, 0.05, 0), P(d * 0.3 + 0.6, 0.05, 4.6), P(1.4, 0.3, 6.1)];
    return new TubeGeometry(new CatmullRomCurve3(pts), 80, 0.045, 5);
  });
  const grid = new Mesh(mergeGeometries(conduits), gridMat);
  for (const g of conduits) g.dispose();
  grid.frustumCulled = false;
  stage.add(grid);
  // The gift: the Warden's blades, as light, flying to the cat.
  const giftMat = glow(0xbff8ff, 3);
  const gift = Array.from({ length: 22 }, () => {
    const g = part(BLADE, giftMat, stage.set, S.x, base, S.z, 1, 0.04, 0.28);
    g.castShadow = false;
    g.visible = false;
    return g;
  });
  const giftFrom: Vector3[] = [];

  // ── The cast ──
  const cat = new Cat3D();
  cat.paint(SHADOW, 2.6);
  cat.winged = false;
  cat.root.scale.setScalar(CAT_BAY);
  cat.root.visible = false;
  const fish = new Fish3D(3);
  const fishY = top(xFish) + CAT * 1.25;
  fish.root.position.set(xFish, fishY + 2.2, z);
  fish.root.scale.setScalar(0.42);
  stage.add(cat.root, fish.root);

  // Opens on the bay at noon; the fog is in every shader from the start (far off until the sea floor).
  const bayFrame = () => stage.frame(P(0, 2, 3), 10, new Vector3(0.25, 0.22, 1), base);
  bayFrame();
  stage.look = mixLook(NOON, NOON, 0);
  stage.groundColour(0xc8b48a);
  stage.setFog(DEEP_WATER, 900, 1000);

  // ── Direction: what moves each frame ──
  let act: 'bay' | 'roof' = 'bay';
  let light = { from: NOON, to: NOON, at: 0, dur: 1 };
  const grade = (to: StageLook, dur: number) => {
    light = { from: { ...stage.look, sunDir: [...stage.look.sunDir] }, to, at: stage.t, dur };
  };
  const setLook = (l: StageLook) => {
    light = { from: l, to: l, at: stage.t, dur: 1 };
    stage.look = mixLook(l, l, 0);
  };
  const wing = { from: 0.25, to: 0.25, at: 0, dur: 1, beat: 0 };
  const spread = (to: number, dur: number, beat = 0) => Object.assign(wing, { from: wing.from + (wing.to - wing.from) * smooth((stage.t - wing.at) / wing.dur), to, at: stage.t, dur, beat });
  let floodAt = -1;
  let fallAt = -1;
  let flashAt = -9;
  let nextFlash = 0;
  let patinaAt = -1;
  let gridAt = -1;
  let eyeAt = -1;
  let eyeLevel = 0.6;
  let wakeAt = -1;
  let giftAt = -1;
  // The cat's moves in the bay: from one point to another (an arc lifts it, a spin rolls it), facing its way.
  const path = { from: new Vector3(), to: new Vector3(), t0: 0, dur: 0, arc: 0, spin: 0 };
  const fly = (to: Vector3, dur: number, arc = 0, spin = 0) => {
    path.from.copy(cat.root.position);
    path.to.copy(to);
    Object.assign(path, { t0: stage.t, dur, arc, spin });
  };
  const sit = (p: Vector3, yaw: number) => {
    cat.root.position.copy(p);
    path.from.copy(p);
    path.to.copy(p);
    path.dur = 0;
    path.spin = 0;
    cat.root.rotation.set(0, yaw, 0);
  };
  // The rooftop's moves: the cat glides between marks (and arcs in a leap); the fish drops.
  const mv = { from: x0, to: x0, t0: 0, dur: 0, arc: 0 };
  const fishMv = { from: fishY + 2.2, to: fishY + 2.2, t0: 0, dur: 0.01 };
  let dawnAt = -1;
  let eyeGlow = 2.6;
  const head = new Vector3();
  const _a = new Vector3();
  const _b = new Vector3();
  stage.onFrame = (t, dt) => {
    if (act === 'bay') {
      stage.grade(light.from, light.to, smooth((t - light.at) / light.dur));
      // Lightning: a bright key for a quarter second, on film time.
      const flash = Math.max(0, 1 - (t - flashAt) * 4);
      if (flash > 0) {
        stage.look.keyI += flash * 5;
        stage.look.hemiI += flash * 1.5;
      }
      const w = wing.from + (wing.to - wing.from) * smooth((t - wing.at) / wing.dur);
      warden.pose(w, Math.sin(t * 2.4) * wing.beat);
      if (floodAt >= 0) {
        sea.position.y = base + SHALLOW + (FLOOD - SHALLOW) * smooth((t - floodAt) / 3.4);
        if (t > nextFlash) {
          flashAt = t;
          nextFlash = t + 0.7 + hash2(Math.floor(t * 10), 3) * 1.4;
        }
      }
      if (fallAt >= 0) {
        // It topples off its plinth and comes to rest on the sea floor, nose down.
        const r = Math.min(1, (t - fallAt) / 1.8);
        const e = r * r;
        warden.root.position.lerpVectors(STAND, FALLEN, e);
        warden.root.position.y += Math.sin(Math.PI * r) * 0.6;
        warden.root.rotation.set(FALL_R.x * e, FALL_R.y * e, FALL_R.z * e);
      }
      if (patinaAt >= 0) warden.patina(Math.min(1, (t - patinaAt) / 3));
      if (gridAt >= 0) draw.value = Math.min(1, (t - gridAt) / 2.2);
      if (eyeAt >= 0) {
        const fade = giftAt >= 0 ? Math.max(0.12, 1 - (t - giftAt - 1.4) / 1.4) : 1;
        warden.light(Math.min(1, (t - eyeAt) / 0.8) * fade);
      } else warden.light(eyeLevel);
      if (wakeAt >= 0) {
        // It lifts its head toward the sinking cat.
        const r = smooth((t - wakeAt) / 1.6);
        warden.root.rotation.x = FALL_R.x * (1 - r) - 0.05 * r;
        warden.head.rotation.x = -0.35 * r;
      }
      beam.rotation.y = t * 0.9;
      if (giftAt >= 0) {
        // Each blade comes away as light, swirls in and shrinks onto the cat's back.
        cat.headAt(_b);
        gift.forEach((g, i) => {
          const r = (t - giftAt - i * 0.04) / 1.6;
          g.visible = r > 0 && r < 1 && i < giftFrom.length;
          if (!g.visible) return;
          const e = smooth(r);
          const from = giftFrom[i]!;
          const a = i * 2.4 + r * 5;
          _a.lerpVectors(from, _b, e);
          _a.x += Math.cos(a) * Math.sin(Math.PI * r) * 0.8;
          _a.z += Math.sin(a) * Math.sin(Math.PI * r) * 0.8;
          _a.y += Math.sin(Math.PI * r) * 0.9;
          g.position.copy(_a);
          g.rotation.set(a * 0.7, a, a * 0.4);
          g.scale.set(1.4 * (1 - e) + 0.08, 0.04, 0.3 * (1 - e) + 0.03);
        });
      }
      const k = path.dur > 0 ? Math.min(1, (t - path.t0) / path.dur) : 1;
      const e = path.arc ? k : smooth(k);
      cat.root.position.lerpVectors(path.from, path.to, e);
      cat.root.position.y += Math.sin(Math.PI * k) * path.arc;
      if (path.dur > 0 && k < 1) {
        const dx = path.to.x - path.from.x;
        const dz = path.to.z - path.from.z;
        if (Math.abs(dx) + Math.abs(dz) > 0.05) cat.root.rotation.y = Math.atan2(-dz, dx);
        cat.root.rotation.z = path.spin * k;
      }
    } else {
      const k = mv.dur > 0 ? Math.min(1, (t - mv.t0) / mv.dur) : 1;
      const e = mv.arc ? k : k * k * (3 - 2 * k);
      const x = mv.from + (mv.to - mv.from) * e;
      cat.root.position.set(x, top(x) + Math.sin(Math.PI * k) * mv.arc, z);
      const f = Math.min(1, (t - fishMv.t0) / fishMv.dur);
      const bounce = f < 1 ? 1 - (1 - f) ** 3 + Math.sin(f * Math.PI) * 0.06 : 1;
      fish.root.position.y = fishMv.from + (fishMv.to - fishMv.from) * bounce;
      fish.update(dt);
      if (dawnAt >= 0) {
        const d = Math.min(1, (t - dawnAt) / 2.4);
        stage.grade(NIGHT, DAWN, d);
        if (eyeGlow > 0.15) cat.eye.emissiveIntensity = eyeGlow = Math.max(0.15, 2.6 * (1 - d * 3));
      }
    }
    cat.update(dt);
    stage.anchor.copy(cat.root.position);
  };
  const glide = (to: number, dur: number, arc = 0) => {
    mv.from = cat.root.position.x;
    mv.to = to;
    mv.t0 = stage.t;
    mv.dur = dur;
    mv.arc = arc;
  };
  const pose = (p: CatPose) => cat.pose(p);
  /** Under the sea (fog close, no sky, the deep's light) or back at the surface by moonlight. */
  const under = (on: boolean) => {
    stage.showSky(!on);
    stage.setFog(on ? DEEP_WATER : 0x0b1a30, on ? 0.5 : 40, on ? 13 : 220);
    setLook(on ? DEEP : BAY);
    stage.groundColour(0x2a4a48);
    stage.shake = on ? 0.6 : 1;
    shafts.visible = backdrop.visible = on;
    reel.bed('deep', on ? 1 : 0, 0.3);
    reel.bed('sea', on ? 0 : 0.45, 0.3);
    reel.bed('wind', on ? 0 : 0.2, 0.3);
  };

  // ── Camera: each beat cuts to a shot (positions round a point on the set; `rel` ones track the cat). ──
  const v = (p: Vector3, dy = 0): V3 => [p.x, p.y + dy, p.z];
  const cut = (from: Framing, to?: Framing, dur = 0, opts: Partial<Shot> = {}) => {
    stage.shots = [{ at: stage.t, dur, from, to, ...opts }];
  };
  const H = CAT * 0.6; // the cat's head height on the roof

  // ── DOM over the 3D frame: pins follow a point on the set. ──
  const pins = h('div', { class: 'sx-pins' });
  const bang = h('b', { class: 'sx-pin sx-bang' });
  const munch = h('b', { class: 'sx-pin sx-munch' });
  const heart = h('i', { class: 'sx-pin sx-heart' });
  heart.innerHTML = HEART_SVG;
  const puff = h('div', { class: 'sx-pin sx-puff' });
  const sparkles = h('div', { class: 'sx-pin sx-sparkles' });
  pins.append(bang, munch, heart, puff, sparkles);
  reel.root.insertBefore(pins, reel.root.querySelector('.reel-confetti'));
  const puffPt = new Vector3(xFish, fishY, z);
  const place = (el: HTMLElement, p: Vector3) => {
    const s = stage.project(p);
    el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
  };
  const catMid = new Vector3();
  stage.onPins = () => {
    cat.headAt(head);
    head.y += cat.root.scale.y * 0.35;
    place(bang, head);
    place(munch, head);
    place(heart, head);
    place(puff, puffPt);
    place(sparkles, catMid.copy(cat.root.position).setY(cat.root.position.y + cat.root.scale.y * 0.4));
  };
  const pop = (el: HTMLElement, text?: string) => {
    if (text !== undefined) el.textContent = text;
    reel.pop(el, 'show');
  };
  /** A ring of sparkles round the cat (the gift, the dawn). */
  const burst = () => {
    sparkles.replaceChildren();
    for (let i = 0; i < 26; i++) {
      const a = (Math.PI * 2 * i) / 26 + Math.random() * 0.3;
      const r = 14 + Math.random() * 22;
      sparkles.append(h('i', { style: `--x:${(Math.cos(a) * r).toFixed(1)}vmin;--y:${(Math.sin(a) * r - 6).toFixed(1)}vmin;--d:${(Math.random() * 0.4).toFixed(2)}s` }));
    }
    pop(sparkles);
  };

  const film = async () => {
    // ══ Act 1: The Guardian. Halcyon's harbour at noon. ══
    const harbour = v3(P(0, 2.4, 2));
    cut(orbit(harbour, 16, 1.25, 0.3, 40), orbit(harbour, 12.5, 0.95, 0.22, 38), 4.6);
    reel.bed('sea', 0.5, 2);
    reel.bed('wind', 0.2, 2);
    if (!(await reel.wait(0))) return;
    stage.open();
    if (!(await stage.ready(reel, INTROS.stray))) return;
    reel.hit('gulls', 0.8);
    reel.chapter('I', 'The Guardian', 'LT −250 · Halcyon, the Age of Marble', 3200);
    if (!(await reel.wait(1500))) return;
    reel.say('Long ago, before this city, there was another: Halcyon.');
    if (!(await reel.wait(2400))) return;
    reel.clue('A white city that grew rich on its reef, run by a patient mind that made every day better than the last.', 5000);
    reel.say('And Halcyon had a guardian.');
    if (!(await reel.wait(2600))) return;

    // The Kingfisher, close, its wings opening over the harbour.
    const crown = v3(P(0, 2.2 + 1.5 * WARDEN, 3.4));
    cut(orbit(crown, 5.5, 0.55, -0.12, 36), orbit(crown, 4.2, 0.3, -0.04, 32), 4.8);
    spread(1, 2.4, 0.12);
    eyeLevel = 0.7;
    reel.cue('cs-reveal');
    reel.hit('wings', 0.6);
    reel.hit('choir', 0.4, 2.5);
    reel.say('A kingfisher of bronze and glass, on a plinth in the harbour mouth.');
    reel.clue('On its breast, a sun over a wave, struck through. Divers still find that mark on marble in the bay.', 5200);
    if (!(await reel.wait(2800))) return;
    reel.say('When storms came, it spread its wings, and the sea grew calm.');
    if (!(await reel.wait(2700))) return;

    // The Long Tide: storm, the sea over the walls, and the guardian goes down.
    grade(STORM, 1.2);
    rain.visible = true;
    floodAt = stage.t;
    nextFlash = stage.t + 0.4;
    stage.shake = 2.5;
    spread(1, 0.1, 0.4);
    cut(orbit(harbour, 15, 1.55, 0.34, 42), orbit(harbour, 12, 1.3, 0.26, 40), 4.8);
    reel.bed('rain', 1, 0.8);
    reel.bed('wind', 0.9, 1);
    reel.bed('sea', 1, 1);
    reel.hit('thunder', 0.3);
    reel.hit('riser', 0.2, 1.6);
    reel.say('Then came the Long Tide, higher than any wings could reach.');
    reel.clue('They paved the marshes and sold the reef, and built one more wall each year. Every one was sensible. Together, they drowned a city.', 5600);
    if (!(await reel.wait(1700))) return;
    fallAt = stage.t;
    spread(0, 1.6);
    eyeLevel = 0.1;
    reel.hit('boom', 0.7);
    reel.hit('thunder', 1.6);
    if (!(await reel.wait(3900))) return;

    // ══ Act 2: The Deep. A century on the sea floor. ══
    rain.visible = false;
    floodAt = -1;
    sea.position.y = base + FLOOD;
    fallAt = stage.t - 10;
    perch.visible = true;
    patinaAt = stage.t;
    eyeLevel = 0;
    under(true);
    const fallen = v3(P(1.4, 1.0, 6.2));
    cut(orbit(fallen, 7, 2.3, 0.2, 42), orbit(fallen, 5.6, 2.0, 0.12, 40), 4.6);
    reel.hit('plunge');
    for (const b of ['rain', 'wind'] as const) reel.bed(b, 0, 0.3);
    reel.bed('choir', 0.3, 2);
    reel.hit('bubbles', 1, 2);
    reel.chapter('II', 'The Deep', 'LT 0 · The Long Tide', 3000);
    if (!(await reel.wait(1200))) return;
    reel.say('It went down with the city, and lay for a hundred years under the bay…');
    if (!(await reel.wait(2600))) return;
    reel.clue('Under the same water, in the old temple, one flame never went out.', 4400);
    reel.say('…with nothing left to guard.');
    if (!(await reel.wait(3000))) return;

    // ══ Act 3: The Stray. The bay by moonlight, a century on. ══
    under(false);
    patinaAt = stage.t - 10;
    lighthouse.visible = true;
    reel.bed('choir', 0, 1.5);
    cat.root.visible = true;
    sit(perchPt, 0.75);
    pose('loaf');
    const perchView = v(perchPt, CAT_BAY * 0.5);
    cut(orbit(perchView, 3.6, Math.PI + 0.35, 0.22, 36), orbit(perchView, 2.8, Math.PI + 0.2, 0.16, 34), 4.6);
    reel.chapter('III', 'The Stray', 'LT 98 · First Light', 3000);
    if (!(await reel.wait(1200))) return;
    reel.say('A century later, a light was lit on the north rock, and the fishers came home.');
    reel.clue('Ama Reyes lit it: the first light on the island since the Long Tide.', 4200);
    if (!(await reel.wait(3000))) return;
    pose('watch');
    reel.say('With them came a cat that nobody owned. It lived on the old columns, and fished. Badly.');
    if (!(await reel.wait(1700))) return;
    pose('pounce');
    reel.hit('splash', 0.35);
    if (!(await reel.wait(1000))) return;
    pose('sit');
    reel.cue('cs-freeze');
    if (!(await reel.wait(900))) return;

    // The old grid wakes: light runs along the sea floor to the Warden.
    under(true);
    gridAt = stage.t;
    const gridView = v3(P(0.3, 0.6, 2.5));
    cut(orbit(gridView, 8, Math.PI + 0.95, 0.25, 44), orbit(gridView, 6.5, Math.PI + 0.6, 0.2, 42), 3.4);
    reel.hit('riser', 0, 2.2);
    reel.bed('hum', 0.5, 1.5);
    reel.say('Then one night a child planted a seed, and the old grid under the island woke.');
    reel.clue('In the western hill, a vault sealed in the city’s last hour lit up. Something its maker left inside began, very carefully, to count.', 6000);
    if (!(await reel.wait(3200))) return;
    eyeAt = stage.t;
    const eye = v3(warden.eyeAt(new Vector3()));
    cut(orbit(eye, 3.4, 0.9, 0.15, 32), orbit(eye, 2.7, 0.7, 0.08, 30), 2.4);
    reel.hit('sting', 0.1);
    reel.hit('heartbeat', 0.5);
    reel.say('Under the bay, something woke with it.');
    if (!(await reel.wait(2300))) return;

    // The lean.
    under(false);
    reel.bed('hum', 0.15, 1);
    const catHead = v(perchPt, CAT_BAY * 0.55);
    cut(orbit(catHead, 1.3, Math.PI + 0.75, 0.1, 30), orbit(catHead, 1.05, Math.PI + 0.95, 0.05, 28), 2.8);
    pose('look');
    pop(bang, '?');
    reel.cue('cs-freeze');
    reel.say('The stray saw a light under the water.');
    if (!(await reel.wait(1500))) return;
    pose('watch');
    reel.say('Cats lean. It is what they do.');
    if (!(await reel.wait(1500))) return;
    const entry = P(-1.2, FLOOD - 0.1, 5.7);
    pose('leap');
    fly(entry, 0.6, 0.25);
    reel.cue('cs-whoosh');
    reel.hit('splash', 0.55);
    if (!(await reel.wait(700))) return;

    // Sinking.
    under(true);
    const sinkTo = P(-0.6, 2.0, 5.9);
    cat.root.position.copy(entry).setY(base + FLOOD - 0.3);
    pose('freeze');
    fly(sinkTo, 2.8, 0, 1.1);
    const sinkView = v3(P(-0.5, 2.4, 6));
    cut(orbit(sinkView, 3.2, Math.PI + 0.5, -0.05, 36), orbit(sinkView, 2.6, Math.PI + 0.7, 0, 34), 2.8);
    reel.hit('plunge');
    reel.hit('bubbles', 0.4, 2);
    reel.say('Cats, as a rule, do not swim.');
    if (!(await reel.wait(2100))) return;

    // The gift: the Warden lifts its head, spreads its wings, and gives them.
    wakeAt = stage.t;
    spread(1, 1.4, 0.05);
    const giftView = v3(P(0.4, 1.8, 6.1));
    cut(orbit(giftView, 6.2, Math.PI - 0.75, 0.1, 42), orbit(giftView, 5, Math.PI - 0.45, 0.06, 40), 5.2);
    reel.hit('choir', 0.2, 3);
    reel.bed('choir', 0.6, 2);
    reel.say('The old guardian had nothing left to guard.');
    if (!(await reel.wait(1800))) return;
    warden.root.updateMatrixWorld(true);
    warden.bladesAt(giftFrom);
    warden.bladesShown = false;
    giftAt = stage.t;
    reel.hit('wings', 0);
    reel.hit('shimmer', 0.6);
    reel.hit('swell', 0.2, 2.4);
    if (!(await reel.wait(2400))) return;
    cat.winged = true;
    cat.root.rotation.z = 0;
    path.spin = 0;
    pose('fly');
    burst();
    reel.cue('cs-reveal');
    reel.say('Until now.');
    reel.clue('The Tidekin who stayed swore the sea three promises. Keep them, they said, and the sea gives back.', 5200);
    if (!(await reel.wait(1600))) return;

    // Up out of the sea, on the Warden's wings.
    fly(P(-0.6, FLOOD - 0.25, 5.8), 0.7);
    if (!(await reel.wait(650))) return;
    under(false);
    reel.bed('hum', 0, 1);
    reel.bed('choir', 0.3, 1);
    const surface = P(-0.6, FLOOD, 5.8);
    puffPt.copy(surface);
    sit(surface, Math.PI / 2);
    cat.root.position.y -= 0.25;
    pose('fly');
    fly(P(0.4, FLOOD + 2.6, 6.6), 0.9);
    // Tracking: the camera follows the cat up out of the sea and round the bay.
    cut({ pos: [-1.8, 0.1, -1.9], look: [0, 0.05, 0], fov: 40 }, { pos: [-1.2, 0.45, -2.2], look: [0, 0.1, 0], fov: 40 }, 4.4, { rel: true });
    reel.hit('splash');
    pop(puff);
    reel.hit('wings', 0.3);
    reel.hit('swell', 0.4, 2.5);
    reel.say('And the stray came up out of the sea… with wings.');
    if (!(await reel.wait(950))) return;
    fly(P(-3.8, FLOOD + 2.1, 3.6), 1.4, 0.5);
    reel.hit('wings', 0.5);
    if (!(await reel.wait(1400))) return;
    pose('land');
    fly(perchPt, 0.9, 0.3);
    if (!(await reel.wait(900))) return;
    sit(perchPt, 0.75);
    pose('wings');
    reel.hit('thud');
    if (!(await reel.wait(1500))) return;
    cut(orbit(catHead, 1.7, Math.PI + 0.3, 0.15, 32), orbit(catHead, 1.35, Math.PI + 0.1, 0.12, 30), 3.2);
    pose('proud');
    reel.say('The fishers swear it happened. The cat has never said otherwise.');
    if (!(await reel.wait(3200))) return;

    // ══ Act 4: The Rooftop. ══
    act = 'roof';
    stage.showSky(true);
    stage.setFog(DEEP_WATER, 900, 1000);
    stage.groundColour(null);
    stage.shake = 1;
    sea.visible = lighthouse.visible = false;
    for (const b of ['sea', 'deep', 'choir', 'hum'] as const) reel.bed(b, 0, 1.5);
    stage.frame(new Vector3(O.x, roof.max.y, O.z - 2), 6, new Vector3(-0.3, 0.2, -1), base);
    stage.look = { ...NIGHT, sunDir: [...NIGHT.sunDir] };
    cat.root.scale.setScalar(CAT);
    cat.root.rotation.set(0, Math.PI, 0); // facing −x, toward the fish
    cat.root.position.copy(catAt(x0));
    puffPt.set(xFish, fishY, z);
    pose('idle');
    // Night. Something is watching.
    const eyes: V3 = [x0 - CAT * 0.5, top(x0) + H, z];
    cut(orbit([O.x, roof.max.y - 0.2, z], 6.5, 0.45, 0.22, 38), orbit([x0 - 0.4, roof.max.y, z], 2.2, 0.3, 0.16, 34), 5);
    reel.bed('wind', 0.3, 2);
    reel.bed('drone', 0.12, 3);
    reel.cue('cs-night');
    reel.chapter('IV', 'The Steward', 'The Steward’s Age', 3000);
    if (!(await reel.wait(1300))) return;
    reel.clue('The Compact chose a steward: to make this island shine as Halcyon once did, without walking Halcyon’s road.', 5600, 'The charge');
    reel.say('These days it keeps watch over the city from the rooftops…');
    if (!(await reel.wait(3000))) return;
    cut(orbit(eyes, 0.75, -0.95, 0.06, 30), orbit(eyes, 0.6, -0.9, 0.05, 28), 2.2);
    cat.blink();
    setTimeout(() => reel.alive && cat.blink(), 260);
    reel.cue('cs-blink');
    reel.say('…and lately, it has been watching you.');
    if (!(await reel.wait(1800))) return;

    // Bait.
    fishMv.from = fish.root.position.y;
    fishMv.to = fishY;
    fishMv.t0 = stage.t;
    fishMv.dur = 0.6;
    const mid: V3 = [(x0 + xFish) / 2, top(x0) + CAT * 0.8, z];
    cut(orbit(mid, 2.1, -0.12, 0.16, 34), orbit(mid, 1.85, -0.08, 0.14, 34), 2);
    reel.cue('cs-boing');
    reel.say('Someone left out the good fish.');
    if (!(await reel.wait(700))) return;
    pose('wide');
    if (!(await reel.wait(1300))) return;

    // The creep (a tracking shot alongside), and the freezes.
    cut({ pos: [0.25, 0.16, 0.7], look: [-0.1, 0.06, 0], fov: 34 }, { pos: [0.05, 0.13, 0.62], look: [-0.12, 0.06, 0], fov: 34 }, 3.5, { rel: true });
    pose('creep');
    glide(x0 + (xFish - x0) * 0.32, 1.5);
    reel.cue('cs-sneak');
    reel.say('Stealth level: cat.');
    if (!(await reel.wait(1100))) return;
    fish.twitch = 1;
    pose('freeze');
    glide(cat.root.position.x, 0);
    pop(bang, '!');
    reel.cue('cs-freeze');
    if (!(await reel.wait(900))) return;
    fish.twitch = 0;
    pose('creep');
    glide(x0 + (xFish - x0) * 0.55, 1);
    if (!(await reel.wait(900))) return;
    fish.twitch = 1;
    pose('tiptoe');
    glide(cat.root.position.x, 0);
    pop(bang, '!!');
    reel.cue('cs-freeze');
    reel.say('Very. Very. Still.');
    if (!(await reel.wait(1000))) return;
    fish.twitch = 0;

    // The pounce: a low camera turning round the fish as the cat flies.
    const prey: V3 = [xFish, top(xFish) + CAT * 0.6, z];
    cut(orbit(prey, 0.8, -0.95, 0.04, 36), orbit(prey, 0.68, -0.35, 0.12, 34), 1.6, { ease: 'out' });
    pose('leap');
    glide(xFish + CAT * 0.3, 0.7, 0.3);
    reel.cue('cs-whoosh');
    reel.hit('thud', 0.55);
    reel.say('');
    if (!(await reel.wait(380))) return;
    fish.root.visible = false;
    pop(puff);
    if (!(await reel.wait(420))) return;
    pose('land');
    reel.cue('cs-munch');
    pop(munch, 'munch');
    if (!(await reel.wait(500))) return;
    pop(munch, 'munch munch');
    reel.cue('cs-munch');
    if (!(await reel.wait(650))) return;
    pop(munch, '*hic*');
    reel.say('Nom.');
    if (!(await reel.wait(1100))) return;

    // Dawn breaks behind it, and the coat; the wings catch the light.
    const catEnd = catAt(xFish + CAT * 0.3);
    const hero: V3 = v(catEnd, H * 0.6);
    dawnAt = stage.t;
    cut(orbit(hero, 0.6, -0.55, 0.12, 32), orbit(hero, 1.0, -0.25, 0.2, 34), 2.6);
    reel.hit('swell', 0, 2.4);
    reel.hit('shimmer', 0.4);
    reel.bed('drone', 0, 2);
    reel.root.classList.add('s-dawn');
    burst();
    if (!(await reel.wait(350))) return;
    cat.paintCoat(cast.coat);
    pose('proud');
    reel.cue('cs-reveal');
    reel.say('Oh. You are rather lovely in the light.');
    if (!(await reel.wait(1950))) return;
    cut(orbit(hero, 1.1, -0.1, 0.22, 36), orbit(hero, 1.25, 0.15, 0.25, 36), 2.2);
    pose('wings');
    reel.hit('wings', 0.5);
    reel.say('And so are your wings.');
    if (!(await reel.wait(2000))) return;

    // The slow blink, face to face (the cat faces −x: the camera stands there).
    const face: V3 = v(catEnd, H);
    cut(orbit(face, 0.55, -Math.PI / 2 - 0.2, 0.2, 28), orbit(face, 0.46, -Math.PI / 2 - 0.15, 0.17, 26), 2.4);
    pose('trust');
    cat.blink(0.9, 0.5);
    reel.say('A slow blink. In cat, that means: I trust you.');
    reel.cue('cs-blink');
    if (!(await reel.wait(900))) return;
    pop(heart);
    reel.clue('Some stewards are given a council. You have been given a small genie with whiskers, for the whole long road.', 4600, 'The fishers say');
    if (!(await reel.wait(2600))) return;

    // The collar, then the name and the card, the camera turning slowly round the cat.
    cut(orbit(hero, 0.8, -0.9, 0.12, 32), orbit(hero, 0.95, 0.5, 0.18, 32), 14, { ease: 'linear' });
    cat.collared = true;
    pose('proud');
    reel.cue('cs-bell');
    if (!(await reel.wait(700))) return;
    reel.cue('cs-fanfare');
    await reel.end({
      kicker: 'has decided to adopt you',
      title: cast.name,
      drop: true,
      sub: '(You thought it was the other way round.)',
      lines: [
        `${cast.name} joined ${cast.island || 'the island'}`,
        'Keeps you company on the road back to a golden age',
        'Follows you across the rooftops',
        'Talks to you, and warns you of trouble',
        'Loves a pet (and brings the odd gift)',
        'Flies on the wings of Halcyon’s old guardian, the fishers swear',
      ],
      button: `Welcome home, ${cast.name}`,
      confetti: PAW_COLOURS,
      hold: 12,
    });
  };
  void film();
}

const HEART_SVG = `<svg viewBox="0 0 24 22" aria-hidden="true"><path d="M12 21C5 15.5 1 12 1 7a5.5 5.5 0 0 1 11-1.5A5.5 5.5 0 0 1 23 7c0 5-4 8.5-11 14z" fill="#ff7aa8"/></svg>`;
