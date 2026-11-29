import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  PointLight,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  CatmullRomCurve3,
  Vector3,
} from 'three/webgpu';
import { float, fract, smoothstep, step, uniform, uv, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameContext } from '@/game/context';
import type { FlameEnding } from '@/sim/chronicleState';
import { U } from '@/render/uniforms';
import { WONDER_MODELS } from '@/modules/scenery/SeaWonders';
import { getMaterial } from '@/render/materials/library';
import { LOOKS, mixLook, type StageLook } from '@/render/stageUniforms';
import { hash2 } from '@/sim/random';
import { h } from '@/ui/dom';
import { openReel } from '../reel';
import { FilmStage } from '../FilmStage';
import { orbit, type Framing, type Shot, type V3 } from '../shots';
import { Person3D } from '../actors/person';
import { crowdLook } from '../actors/cast';
import { Flora3D } from '../actors/flora';
import { glow, noShadows, part, soft } from '../actors/rig';
import { BOAT_FLOAT, SEAT, rowboat } from '../actors/boat';
import { INTROS } from '../loading';
import './flame.css';

/**
 * "The Flame" (D-258): the finale, ~50 s, played when the city answers the Chronicle's last question
 * (`chronicleEnding`, Bloom) and replayable after. Bible Part VII, Bloom (`docs/lore/bible.md`): the eternal flame in
 * the Sunken Colonnade is Meridian's last core, and the city chooses what to do with it. Neither answer is judged.
 *
 * I. **The Flame** (dusk into night): the colonnade, its columns to their knees in the sea, the rotunda and its flame.
 * II, as chosen:
 *   - **The Line** (`relit`): a line of light runs from the island over the water to the temple; the old mind speaks
 *     in short, slow questions (DOM, two voices) and Flora answers; the flame steadies and brightens.
 *   - **The Lanterns** (`rest`): the island rows out with lanterns and rings the colonnade; Flora's light over the
 *     water says goodbye in a language none of them knew; the flame dims and goes out; dawn, the reef brighter.
 *
 * The temple is built here (not the wonder's model) so the flame stands where the shots expect it: an inner ring of
 * columns under a dome, an outer ring with broken columns and lintels, a drum above the water for the flame.
 * Physics (D-252): the boats row on open water straight toward the temple and stop on a ring clear of its columns;
 * oars stroke while under way and lie along the gunwales at rest; rowers sit on the thwarts.
 */

const DUSK: StageLook = { ...LOOKS.dusk, env: 0.45, night: 0.45, sunDir: [-0.8, 0.12, -0.4], key: 0xffb27a, keyI: 1.4, rimI: 0.8, hemiI: 0.45, top: 0x2a2f5a, low: 0xf0a07a, zenith: 0x3a4a8a, horizon: 0xffb08a, bloom: 0.8 };
const NIGHT: StageLook = { ...LOOKS.night, env: 0.4, sunDir: [0.35, 0.55, 0.6], key: 0x9fb8ff, keyI: 0.6, rimI: 0.7, hemiI: 0.28, top: 0x040919, low: 0x18305a, zenith: 0x0a1634, horizon: 0x223a62, bloom: 1.1 };
const DAWN: StageLook = { ...LOOKS.dusk, night: 0.15, sunDir: [0.8, 0.15, 0.5], key: 0xffc493, keyI: 2.2, rimI: 1.0, hemiI: 0.8, top: 0x2d4a80, low: 0xffa77a, zenith: 0x6d8fd0, horizon: 0xffc09a, bloom: 0.75 };

/** The temple: inner ring (rotunda) and outer ring radii; the island's shore (z) toward the camera side. */
const T = { inner: 2.4, outer: 6.5, floor: -1.5, drum: 0.45, dome: 2.6 };
const SHORE = 46;
/** The boats' ring round the temple (clear of the outer columns), and how long they row. */
const RING = 10.5;
const ROW = 9;
const PERSON = 0.7;

const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

/** What the old mind asks and Flora answers over many nights (the relit ending). */
const EXCHANGE: [who: 'm' | 'f', text: string, pause: number][] = [
  ['m', 'HOW MANY LIVED.', 900],
  ['f', 'Nearly everyone.', 1300],
  ['m', 'THE MARSHES.', 900],
  ['f', 'Coming back. Slowly.', 1300],
  ['m', 'IS SHE WELL.', 1400],
  ['f', '…I am well.', 1600],
];

export function playTheFlame(ctx: GameContext, ending: FlameEnding, done: () => void): void {
  const { city } = ctx;
  const relit = ending === 'relit';
  const stage = FilmStage.get(ctx);
  stage.clear();
  const reel = openReel(ctx, { scene: `fl fl-${ending}`, label: 'The Flame', key: -2, leaving: () => stage.close() }, done);

  // ── The set: the temple at the island's heart, the island's shore toward +z, the open sea beyond. ──
  const cx = city.size / 2;
  const SEA = Math.max(0, city.grid.heightAt(cx, cx)) + 2;
  const C = new Vector3(cx, SEA, cx);
  const at = (x: number, y: number, z: number) => new Vector3(C.x + x, SEA + y, C.z + z);
  stage.addSea(C, SEA, 1400, 0x0b2a44, 0x2f6f90);
  stage.frame(at(0, 4, 6), 24, new Vector3(0.3, 0.45, -1), SEA + T.floor);
  stage.groundColour(0x3a4a48);
  stage.setFog(0x223a62, 160, 900);
  stage.look = mixLook(DUSK, DUSK, 0);

  // The temple, one merged mesh of marble: the rotunda's columns, its entablature, the outer ring (four broken) and
  // the lintels that still stand between some of them.
  const marble = soft(0xd8ceba, 0.6, 0.2);
  const parts: BufferGeometry[] = [];
  const column = (x: number, z: number, top: number, r = 0.22) => {
    parts.push(new CylinderGeometry(r, r * 1.12, top - T.floor, 14).translate(x, (top + T.floor) / 2, z));
    parts.push(new BoxGeometry(r * 3, r * 0.7, r * 3).translate(x, top + r * 0.35, z));
  };
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    column(Math.cos(a) * T.inner, Math.sin(a) * T.inner, T.dome - 0.25);
  }
  const outer: [number, number, number][] = [];
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.1;
    const broken = i % 4 === 1;
    const top = broken ? 0.6 + hash2(i, 2) * 1.2 : 3.2;
    outer.push([Math.cos(a) * T.outer, Math.sin(a) * T.outer, top]);
    column(Math.cos(a) * T.outer, Math.sin(a) * T.outer, top, 0.26);
  }
  for (let i = 0; i < 14; i++) {
    const [x0, z0, t0] = outer[i]!;
    const [x1, z1, t1] = outer[(i + 1) % 14]!;
    if (t0 < 3 || t1 < 3) continue;
    const len = Math.hypot(x1 - x0, z1 - z0);
    parts.push(new BoxGeometry(len + 0.5, 0.35, 0.5).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, 3.2 + 0.42, (z0 + z1) / 2));
  }
  parts.push(new CylinderGeometry(0.62, 0.7, T.drum - T.floor, 24).translate(0, (T.drum + T.floor) / 2, 0));
  const temple = new Mesh(mergeGeometries(parts), marble);
  for (const g of parts) g.dispose();
  temple.position.copy(C);
  temple.castShadow = temple.receiveShadow = true;
  stage.add(temple);
  part(new TorusGeometry(T.inner + 0.1, 0.16, 8, 48), marble, stage.set, C.x, SEA + T.dome, C.z, 1).rotation.x = Math.PI / 2;
  part(new SphereGeometry(T.inner + 0.25, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), marble, stage.set, C.x, SEA + T.dome + 0.05, C.z, 1, 0.55, 1);
  // Glowing moss along the outer columns' feet (the reef's light), brighter at dawn in the rest ending.
  const reefK = uniform(0.2);
  const reefMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  reefMat.colorNode = vec3(0.25, 0.9, 0.75).mul(reefK).mul(float(1).sub(smoothstep(0.15, 0.5, uv().y.sub(0.5).abs())));
  const reef = part(new TorusGeometry(T.outer, 0.55, 6, 96), reefMat, stage.set, C.x, SEA + 0.04, C.z, 1);
  reef.rotation.x = Math.PI / 2;
  reef.scale.z = 0.04;
  reef.castShadow = false;

  // The flame on its drum: a tongue and a core, a light, a slow flicker. `flameK` 0 = out, 1 = as it has always
  // burned, more = brighter.
  const flame = new Group();
  flame.position.set(C.x, SEA + T.drum, C.z);
  const tongueMat = glow(0xffb85a, 3);
  const coreMat = glow(0xfff6d0, 4);
  const tongue = part(new ConeGeometry(0.2, 0.75, 16).translate(0, 0.375, 0), tongueMat, flame, 0, 0, 0, 1);
  const core = part(new ConeGeometry(0.1, 0.42, 12).translate(0, 0.21, 0), coreMat, flame, 0, 0, 0, 1);
  const flameLight = new PointLight(0xffb060, 6, 9, 1.5);
  flameLight.position.set(0, 0.7, 0);
  flame.add(flameLight);
  stage.add(flame);
  let flameK = 1;
  let flameTo = { from: 1, to: 1, at: 0, dur: 1 };
  const flameTowards = (to: number, dur: number) => (flameTo = { from: flameK, to, at: stage.t, dur });

  // The island toward +z: a shore, a few of the city's buildings, the lighthouse far off.
  const isle = { z: SHORE + 30, r: 30 };
  part(new CylinderGeometry(isle.r, isle.r + 3, 4, 64), soft(0xd8c89a, 0.9, 0.2), stage.set, C.x, SEA - 1.5, C.z + isle.z, 1).receiveShadow = true;
  part(new CylinderGeometry(isle.r - 2.5, isle.r - 1, 0.3, 64), soft(0x5f8e4f, 0.9, 0.3), stage.set, C.x, SEA + 0.65, C.z + isle.z, 1);
  for (const [id, tier, x, z] of [
    ['garden-residence', 2, -8, SHORE + 6],
    ['living-studio', 1, 4, SHORE + 7],
    ['canopy-tower', 2, -2, SHORE + 14],
    ['helix-spire', 1, 10, SHORE + 18],
    ['vertical-forest', 1, -14, SHORE + 16],
    ['aurora-gemini', 0, 2, SHORE + 30],
  ] as const)
    stage.addBuilding(id, tier, C.x + x, C.z + z, Math.PI, SEA + 0.8);
  const light = new Mesh(WONDER_MODELS.lighthouse!(city.size).b.build(), getMaterial('wonder'));
  light.position.set(C.x + 120, SEA, C.z + 40);
  light.rotation.y = -1.2;
  stage.add(light);

  // ── Relit: the line from the shore to the temple, pulses running out along it. ──
  const draw = uniform(0);
  const lineMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  const lit = step(uv().x, draw);
  const pulse = smoothstep(0.85, 1, fract(uv().x.mul(5).sub(U.clock.mul(0.35))));
  lineMat.colorNode = vec3(1, 0.82, 0.5).mul(lit.mul(pulse.mul(1.6).add(0.45)));
  const lineMesh = new Mesh(
    new TubeGeometry(new CatmullRomCurve3([at(0.4, 0.06, SHORE - 1), at(1.5, 0.06, SHORE * 0.6), at(-0.6, 0.06, SHORE * 0.25), at(0, 0.3, T.outer + 0.6), at(0, T.drum, 0.7)]), 120, 0.05, 5),
    lineMat,
  );
  lineMesh.frustumCulled = false;
  lineMesh.visible = relit;
  stage.add(lineMesh);

  // ── At rest: boats with lanterns, a rower each, rowing out to a ring round the temple. ──
  const N = relit ? 0 : 9;
  const boats = Array.from({ length: N }, (_, i) => {
    const b = rowboat(false);
    b.lamp.emissiveIntensity = 2.6;
    b.root.scale.setScalar(1.1);
    const rower = new Person3D(crowdLook(200 + i * 11));
    rower.root.scale.setScalar(PERSON / 1.1);
    // On the forward thwart, facing the stern (rowers face aft).
    rower.root.position.set(0, SEAT + 0.025 - 0.37 * (PERSON / 1.1), 0.55);
    rower.root.rotation.y = Math.PI / 2;
    rower.act('sit');
    noShadows(rower.root);
    b.root.add(rower.root);
    stage.add(b.root);
    // From along the shore to a place on the ring facing the shore's side of the temple.
    const a = Math.PI / 2 + (i - (N - 1) / 2) * 0.32;
    const to = new Vector3(Math.cos(a) * RING, 0, Math.sin(a) * RING);
    const from = new Vector3(to.x * 2.6 + (hash2(i, 3) - 0.5) * 4, 0, SHORE - 3);
    return { ...b, rower, from, to, delay: hash2(i, 5) * 1.6, phase: hash2(i, 7) * 6 };
  });
  const lead = boats[Math.floor(N / 2)];
  // Flora's light over the water by the lead boat, a thin beam from its lantern up to her.
  const flora = new Flora3D();
  flora.root.scale.setScalar(0.32);
  flora.wake = 1;
  flora.open = 1;
  flora.eyeOpen = 1;
  flora.root.visible = false;
  stage.add(flora.root);
  const beamMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  beamMat.colorNode = vec3(0.37, 0.95, 0.85).mul(float(0.25).mul(uv().y));
  const beam = new Mesh(new ConeGeometry(0.35, 1, 16, 1, true).translate(0, -0.5, 0), beamMat);
  beam.visible = false;
  stage.add(beam);
  const floraAt = new Vector3(0, 1.9, RING - 2.8);

  // ── Direction ──
  let light0 = { from: DUSK, to: DUSK, at: 0, dur: 1 };
  const grade = (to: StageLook, dur: number) => (light0 = { from: { ...stage.look, sunDir: [...stage.look.sunDir] }, to, at: stage.t, dur });
  let rowAt = -1;
  let drawAt = -1;
  let reefTo = { from: 0.2, to: 0.2, at: 0, dur: 1 };
  const _p = new Vector3();
  stage.onFrame = (t, dt) => {
    stage.grade(light0.from, light0.to, smooth((t - light0.at) / light0.dur));
    flameK = flameTo.from + (flameTo.to - flameTo.from) * smooth((t - flameTo.at) / flameTo.dur);
    const fl = 1 + Math.sin(t * 13) * 0.08 + Math.sin(t * 7.3) * 0.06;
    const k = Math.max(0, flameK);
    tongue.scale.set(fl * Math.min(1, k + 0.05), (1 + Math.sin(t * 9) * 0.12) * Math.min(1.3, k), fl * Math.min(1, k + 0.05));
    core.scale.setScalar((1 + Math.sin(t * 11) * 0.06) * Math.min(1.2, k));
    tongue.visible = core.visible = k > 0.02;
    tongueMat.emissiveIntensity = 3 * k;
    coreMat.emissiveIntensity = 4 * k;
    flameLight.intensity = 6 * fl * k;
    reefK.value = reefTo.from + (reefTo.to - reefTo.from) * smooth((t - reefTo.at) / reefTo.dur);
    if (drawAt >= 0) draw.value = Math.min(1.02, (t - drawAt) / 4.5);
    for (const [i, b] of boats.entries()) {
      const r = rowAt < 0 ? 0 : Math.min(1, Math.max(0, (t - rowAt - b.delay) / ROW));
      const e = r * r * r * (r * (r * 6 - 15) + 10);
      _p.lerpVectors(b.from, b.to, e);
      const speed = rowAt < 0 || r >= 1 ? 0 : Math.sin(Math.PI * r);
      b.root.position.set(C.x + _p.x, SEA + BOAT_FLOAT * 0.6 + Math.sin(t * 1.2 + i) * 0.012, C.z + _p.z);
      // Bow (+z) toward the temple while rowing; settled on the ring, facing it.
      b.root.rotation.set(Math.sin(t * 1.1 + i) * 0.015, Math.atan2(b.to.x - b.from.x, b.to.z - b.from.z), Math.sin(t * 0.9 + i * 2) * 0.03);
      const moving = speed > 0.12;
      if (moving) b.phase += dt * 2.6;
      b.oars.forEach((oar, j) => {
        const sd = j === 0 ? 1 : -1;
        oar.rotation.order = 'YXZ';
        if (moving) {
          const pull = Math.sin(b.phase);
          oar.rotation.set(-0.22 - 0.12 * Math.max(0, Math.cos(b.phase)), -sd * (Math.PI / 2 - 0.25) + sd * pull * 0.45, 0);
        } else oar.rotation.set(0.1, 0, sd * 0.12);
      });
      b.rower.update(dt);
    }
    if (flora.root.visible) {
      flora.root.position.set(C.x + floraAt.x, SEA + floraAt.y + Math.sin(t * 0.8) * 0.05, C.z + floraAt.z);
      flora.update(dt);
      if (lead) {
        lead.root.updateWorldMatrix(true, true);
        const lamp = _p.set(0, 0.5, 1.25).applyMatrix4(lead.root.matrixWorld);
        beam.position.copy(flora.root.position);
        beam.scale.set(1, flora.root.position.distanceTo(lamp), 1);
        beam.lookAt(lamp);
        beam.rotateX(-Math.PI / 2);
      }
    }
  };

  // ── DOM: the exchange (relit) ──
  const log = h('div', { class: 'fl-log' });
  reel.set.append(log);
  const type = async (el: HTMLElement, text: string, cps: number) => {
    for (let i = 0; i < text.length; i++) {
      el.textContent += text[i]!;
      if (!(await reel.wait(1000 / cps))) return false;
    }
    return true;
  };

  const cut = (from: Framing, to?: Framing, dur = 0, opts: Partial<Shot> = {}) => {
    stage.shots = [{ at: stage.t, dur, from, to, ...opts }];
  };
  const temple0: V3 = [C.x, SEA + 1.4, C.z];
  const flameAt: V3 = [C.x, SEA + T.drum + 0.4, C.z];

  const film = async () => {
    // ── I. The Flame: the temple at dusk, the night coming on. ──
    reel.on('dusk');
    reel.bed('sea', 0.5, 2);
    reel.bed('wind', 0.2, 2);
    cut(orbit(temple0, 24, 0.35, 0.14, 40), orbit(temple0, 17, 0.12, 0.1, 38), 9);
    if (!(await reel.wait(0))) return;
    stage.open();
    if (!(await stage.ready(reel, INTROS.flame))) return;
    grade(NIGHT, 8);
    reel.chapter('I', 'The Flame', 'The Steward’s Age · Bloom · the Sunken Colonnade', 3000);
    if (!(await reel.wait(1600))) return;
    reel.say('In the drowned temple a flame has burned for a hundred years. The city knows now what it is.');
    reel.clue('The last running core of Meridian, on a geothermal tap under the temple floor. The sea that drowned everything else only cooled it.', 5200);
    if (!(await reel.wait(4400))) return;
    // The flame, close, through the rotunda's columns.
    reel.on('close');
    cut(orbit(flameAt, 4.2, 0.4, 0.18, 34), orbit(flameAt, 3.2, 0.2, 0.12, 32), 7);
    reel.bed('drone', 0.25, 2);
    reel.hit('shimmer', 0.4);
    reel.say('Flora asked the city what it wanted to do. She said she would like to know too.');
    if (!(await reel.wait(4200))) return;
    reel.say('');

    if (relit) {
      // ── II. The Line: a line of light from the island over the water to the temple. ──
      reel.on('line');
      reel.chapter('II', 'The Line', 'Bloom · over many nights', 2800);
      drawAt = stage.t;
      cut({ pos: [C.x + 26, SEA + 13, C.z + 34], look: [C.x, SEA, C.z + 16], fov: 42 }, { pos: [C.x + 20, SEA + 10, C.z + 28], look: [C.x, SEA, C.z + 12], fov: 40 }, 5);
      reel.hit('riser', 0.4, 3.6);
      reel.bed('hum', 0.4, 2);
      if (!(await reel.wait(2000))) return;
      reel.say('The city ran a line out to the colonnade, and let the old mind speak.');
      if (!(await reel.wait(2600))) return;
      // Low along the line to the temple as it arrives; the flame steadies.
      cut({ pos: [C.x + 1.4, SEA + 0.9, C.z + 16], look: [C.x, SEA + 0.9, C.z], fov: 40 }, { pos: [C.x + 1.0, SEA + 1.0, C.z + 9], look: [C.x, SEA + 0.9, C.z], fov: 38 }, 3.5);
      if (!(await reel.wait(2000))) return;
      reel.hit('choir', 0, 2.2);
      flameTowards(1.35, 2);
      // The exchange, over the flame: slow capitals from the temple, Flora's answers.
      reel.on('talk');
      reel.say('It said very little, slowly, over many nights.');
      cut(orbit(flameAt, 3.6, -0.3, 0.14, 34), orbit(flameAt, 3.0, -0.15, 0.1, 32), 14);
      for (const [who, text, pause] of EXCHANGE) {
        const row = h('p', { class: who });
        log.append(row);
        reel.cue('tick');
        if (!(await type(row, text, who === 'm' ? 9 : 26))) return;
        if (!(await reel.wait(pause))) return;
      }
      reel.say('');
      reel.clue('Flora answers it every evening. Nobody else is quite sure what they talk about.', 4600);
      if (!(await reel.wait(4000))) return;
      reel.on('after');
      reel.say('The flame burns a little brighter since, and the Prism Geode hums along with it.');
      cut(orbit(temple0, 12, 0.6, 0.25, 40), orbit(temple0, 22, 0.9, 0.35, 42), 14, { ease: 'linear' });
      if (!(await reel.wait(3600))) return;
    } else {
      // ── II. The Lanterns: the island rows out on a still night and rings the temple. ──
      reel.on('lanterns');
      reel.chapter('II', 'The Lanterns', 'Bloom · one still night', 2800);
      rowAt = stage.t;
      grade(NIGHT, 1);
      cut({ pos: [C.x + 7, SEA + 4.5, C.z + 34], look: [C.x, SEA + 0.6, C.z + 18], fov: 40 }, { pos: [C.x + 5, SEA + 5.5, C.z + 26], look: [C.x, SEA + 0.8, C.z + 8], fov: 40 }, ROW);
      reel.hit('swell', 0.6, 4);
      if (!(await reel.wait(2400))) return;
      reel.say('The city decided the island had one mind already, and that it had learned the lesson the other never did.');
      if (!(await reel.wait(4200))) return;
      reel.say('On a still night, the whole island rowed out with lanterns.');
      if (!(await reel.wait(3200))) return;
      // The ring of lanterns, from above.
      cut(orbit(temple0, 22, 0.25, 0.75, 42), orbit(temple0, 19, 0.45, 0.7, 42), 5);
      reel.say('');
      if (!(await reel.wait(2600))) return;
      // Flora's light over the water, facing the flame.
      reel.on('goodbye');
      flora.root.visible = beam.visible = true;
      flora.root.rotation.y = Math.PI;
      const fa: V3 = [C.x + floraAt.x, SEA + floraAt.y, C.z + floraAt.z];
      cut(orbit(fa, 4.2, 1.25, 0.06, 36), orbit(fa, 3.6, 1.35, 0.05, 34), 6);
      reel.hit('choir', 0.2, 3.4);
      reel.bed('choir', 0.5, 2);
      reel.say('Flora said goodbye in a language none of them knew.');
      for (let i = 0; i < 5; i++) {
        flora.look(Math.sin(i * 1.7) * 0.3, 0.1);
        if (i === 2) flora.blink(0.5, 0.3);
        if (!(await reel.wait(900))) return;
      }
      // The flame dims, and goes out.
      reel.on('out');
      cut(orbit(flameAt, 3.8, 1.0, 0.16, 34), orbit(flameAt, 3.2, 0.9, 0.12, 32), 6);
      flameTowards(0, 4.2);
      reel.bed('choir', 0, 3);
      reel.bed('drone', 0.15, 2);
      reel.say('');
      if (!(await reel.wait(5000))) return;
      // Dawn: the flame out, the reef round the columns brighter than anyone had seen it.
      reel.on('dawn');
      flora.root.visible = beam.visible = false;
      grade(DAWN, 3);
      reefTo = { from: reefK.value, to: 0.75, at: stage.t, dur: 3 };
      for (const b of boats) b.lamp.emissiveIntensity = 0.6;
      cut(orbit(temple0, 14, 0.7, 0.22, 40), orbit(temple0, 20, 0.95, 0.3, 42), 12, { ease: 'linear' });
      reel.hit('open', 0.4);
      reel.bed('sea', 0.7, 2);
      reel.say('In the morning the flame was out.');
      reel.clue('Grandmother Tide was asleep beside the columns, and the reef round them was brighter than anyone had seen it.', 4800);
      if (!(await reel.wait(4400))) return;
    }

    reel.say('');
    reel.on('finale');
    await reel.end({
      kicker: 'The Chronicle · the last page',
      title: relit ? 'The flame relit' : 'The flame at rest',
      drop: true,
      sub: 'The Chronicle never says which was right.',
      lines: [relit ? 'The old mind asks; Flora answers, every evening' : 'One mind on the island, and the reef brighter', `Day ${city.day} · ${Math.round(city.stats.population).toLocaleString('en-US')} residents`],
      button: 'Close the Chronicle',
      confetti: relit ? ['#ffd27a', '#ffb85a', '#ffffff', '#5ff2da'] : ['#5ff2da', '#9ffff0', '#ffffff', '#ffd27a'],
    });
  };
  void film();
}
