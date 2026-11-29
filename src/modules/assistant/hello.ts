import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  BackSide,
  Color,
  DoubleSide,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  Path,
  PointLight,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three/webgpu';
import { attribute, float, fract, mix, sin, smoothstep, step, uniform, uv, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { GameContext } from '@/game/context';
import { isOpen } from '@/sim/growthState';
import { COATS } from '@/modules/charm/art';
import { Cat3D } from '@/modules/charm/cat3d';
import { h } from '@/ui/dom';
import { U } from '@/render/uniforms';
import { FilmStage } from '@/modules/moments/FilmStage';
import { orbit, type Framing, type Shot, type V3 } from '@/modules/moments/shots';
import { LOOKS, type StageLook } from '@/render/stageUniforms';
import { Flora3D } from '@/modules/moments/actors/flora';
import { Gull3D } from '@/modules/moments/actors/gull';
import { hard, part } from '@/modules/moments/actors/rig';
import { hash2 } from '@/sim/random';
import './hello.css';
import { INTROS } from '@/modules/moments/loading';

/**
 * "Hello, World" (D-185, in 3D since D-197, retold in three chapters in D-253): Flora's awakening, ~55 s, the
 * bible's "The vault and the daughter" and "Flora wakes" (`docs/lore/bible.md` Parts II and VI). One set, the
 * Seedvault: a round chamber cut into the western hill, Halcyon marble round a bronze vault door with Meridian's seal
 * on it (unnamed), seed cabinets, record racks and soil cores round a bed of soil, and the city below the hill when
 * the door is open.
 *
 * I. **The Last Hour** (LT 0 · the Long Tide): rain and lightning beyond the door; the door swings shut on the
 *    storm; the seal; the lights fail and only the bud glows; a hundred years go by.
 * II. **The Seed** (LT 100 · First Light): light round the door's rim, the door opens on the dawn, roots of light run
 *    in across the floor to the bud (First Light's seed); the mind inside counts the settlers, very carefully, and
 *    decides a village does not need it yet (the bible: she sleeps longer than the vault).
 * III. **Hello** (the Steward's Age): dusk over the grown city; her boot log (a sealed archive whose origin she
 *    cannot read; her one directive, *plan for the tide, not for today*: Flora's one saying of it); she rises, opens,
 *    *…hello?*, counts everyone twice; the steward's winged cat (or a gull) flies in to the threshold; her first
 *    words; the card, and her console opens.
 *
 * Fragments hint at the maker (its seal, its last hour, its gift of knowledge without authority), the Compact and
 * the flame; nothing names Meridian or the link (revealed in Canopy). Text from the city (its name) reaches the DOM
 * only as text.
 */

/** The Long Tide's storm beyond the door, a century's dark, First Light's dawn, the Steward's Age at dusk. */
const STORM: StageLook = { ...LOOKS.dusk, env: 0.22, night: 0.6, sunDir: [-0.3, 0.8, -0.4], key: 0x8a9ab0, keyI: 0.4, rimI: 0.3, hemiI: 0.24, top: 0x1c2430, low: 0x3a4652, zenith: 0x232c38, horizon: 0x4a545e, bloom: 0.7 };
const DARK: StageLook = { ...STORM, keyI: 0.05, rimI: 0.05, hemiI: 0.05, bloom: 1.0 };
const DAWN: StageLook = { ...LOOKS.dusk, night: 0.1, sunDir: [0.3, 0.3, -1], key: 0xffc493, keyI: 2.6, rimI: 0.9, hemiI: 0.5, top: 0x2d4a80, low: 0xffa77a, bloom: 0.8, zenith: 0x6d8fd0, horizon: 0xffc09a };
const DUSK: StageLook = {
  ...LOOKS.dusk,
  sunDir: [-0.2, 0.22, -1],
  key: 0xffb27a,
  keyI: 2.2,
  rimI: 0.5,
  hemiI: 0.22,
  top: 0x3a3a78,
  low: 0xf2a47a,
  zenith: 0x4a5a9a,
  horizon: 0xffb48a,
  night: 0.55,
  bloom: 0.8,
};

/** The chamber: floor radius, wall height, the door's centre height and radius, the door wall's z. */
const ROOM = { r: 6, h: 5.2, wy: 2.7, wr: 1.9, wz: -4.8 };
/** The chamber's floor stands this high above the ground the city is built on (it is cut into a hill). */
const LIFT = 4;
/** The vault door: radius, thickness, and how far it swings in (radians) when open. */
const DOOR = { r: ROOM.wr + 0.1, d: 0.35, swing: 1.7 };

const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

export function playHelloWorld(ctx: GameContext, done: () => void, notice?: string): void {
  const moments = ctx.services.tryGet('moments');
  if (!moments) return done();
  const { city } = ctx;
  const name = city.growth.name || 'the city';
  const pop = Math.round(city.stats.population);
  const blds = city.buildingEntities().length;
  const hasCat = isOpen(city.growth, 'cat') && !!ctx.services.tryGet('charm')?.on;
  const catName = ctx.services.tryGet('charm')?.cat.name ?? 'the cat';
  const stage = FilmStage.get(ctx);
  stage.clear();
  const reel = moments.reel({ scene: 'hw', label: 'Hello, World', key: 2, leaving: () => stage.close() }, done);

  // ── The set: the chamber faces its door (−z); beyond it the hillside falls away to the city. ──
  const cx = city.size / 2;
  const base = Math.max(0, city.grid.heightAt(cx, cx));
  const floorY = base + LIFT;
  const O = new Vector3(cx, floorY, cx);
  const P = (x: number, y: number, z: number) => new Vector3(O.x + x, floorY + y, O.z + z);
  const room = new Group();
  room.position.copy(O);
  stage.add(room);

  const wallMat = new MeshStandardNodeMaterial({ color: 0x1c2624, roughness: 0.85, metalness: 0.1, side: DoubleSide });
  const marble = hard(0xe6e0d2, 0.45);
  const trimMat = glow(0x5ff2da, 0.6);
  // Floor: dark polished stone with lit inlay rings; ceiling.
  const floor = part(DISC, new MeshStandardNodeMaterial({ color: 0x141c1c, roughness: 0.3, metalness: 0.3 }), room, 0, -0.05, 0, ROOM.r, 0.1, ROOM.r);
  floor.receiveShadow = true;
  part(RING, trimMat, room, 0, 0.005, 0, 1.6).rotation.x = Math.PI / 2;
  part(RING, trimMat, room, 0, 0.005, 0, 2.6).rotation.x = Math.PI / 2;
  part(DISC, wallMat, room, 0, ROOM.h, 0, ROOM.r, 0.1, ROOM.r);
  // The door wall: rock with a round doorway, a marble frame, and a short marble tunnel through the hill.
  const shape = new Shape();
  const W = ROOM.r * 1.6;
  shape.moveTo(-W, 0);
  shape.lineTo(W, 0);
  shape.lineTo(W, ROOM.h);
  shape.lineTo(-W, ROOM.h);
  shape.lineTo(-W, 0);
  const hole = new Path();
  hole.absarc(0, ROOM.wy, ROOM.wr, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const wall = new Mesh(new ShapeGeometry(shape, 48), wallMat);
  wall.position.set(0, 0, ROOM.wz);
  wall.castShadow = wall.receiveShadow = true;
  room.add(wall);
  const frame = part(new TorusGeometry(ROOM.wr, 0.14, 12, 64), marble, room, 0, ROOM.wy, ROOM.wz, 1);
  frame.castShadow = false;
  const tunnelMat = hard(0xd8d2c4, 0.5);
  tunnelMat.side = DoubleSide;
  part(new CylinderGeometry(ROOM.wr, ROOM.wr, 0.8, 48, 1, true).rotateX(Math.PI / 2), tunnelMat, room, 0, ROOM.wy, ROOM.wz - 0.4, 1);
  // Outside: a stone apron in front of the doorway, then the hillside down to the city's ground.
  const rock = hard(0x3a4436, 0.9);
  part(BOX, hard(0x8f8a7e, 0.8), room, 0, -0.2, ROOM.wz - 2.2, 7, 0.4, 3.6);
  const slope = part(BOX, rock, room, 0, -LIFT / 2 - 0.4, ROOM.wz - 6.2, 14, 0.6, Math.hypot(LIFT, 4.4));
  slope.rotation.x = -Math.atan2(LIFT, 4.4);
  // Side and back walls.
  const S = ROOM.r * 0.97;
  for (const sx of [1, -1]) part(BOX, wallMat, room, sx * S, ROOM.h / 2, 0.4, 0.12, ROOM.h, ROOM.r * 2.4);
  part(BOX, wallMat, room, 0, ROOM.h / 2, ROOM.r * 1.05, S * 2, ROOM.h, 0.12);
  // Record racks along the side walls (cabinets facing into the room, rows of LEDs on their fronts).
  const racks: [number, number, number][] = [];
  for (const sx of [1, -1]) for (let k = 0; k < 5; k++) racks.push([sx * (S - 0.45), -3.6 + k * 1.75, sx > 0 ? -Math.PI / 2 : Math.PI / 2]);
  const ledParts: BufferGeometry[] = [];
  const led = new BoxGeometry(0.06, 0.035, 0.02);
  const m = new Matrix4();
  const local = new Matrix4();
  racks.forEach(([rx, rz, yaw], k) => {
    const rack = part(BOX, hard(0x081719, 0.4, 0.5), room, rx, 1.35, rz, 1.1, 2.7, 0.55);
    rack.rotation.y = yaw;
    m.makeRotationY(yaw).setPosition(rx, 0, rz);
    for (let r = 0; r < 14; r++)
      for (let c = 0; c < 4; c++) {
        if (hash2(k * 97 + r * 7, c) > 0.72) continue;
        const g = led.clone().applyMatrix4(local.multiplyMatrices(m, local.makeTranslation((c - 1.5) * 0.2, 0.35 + r * 0.17, 0.29)));
        g.setAttribute('aSeed', new BufferAttribute(new Float32Array(g.attributes.position!.count).fill(hash2(k * 31 + r, c * 13)), 1));
        ledParts.push(g);
      }
  });
  // Seed cabinets along the back wall: marble cases of small bronze-pulled drawers (one of every seed Halcyon grew).
  const drawerParts: BufferGeometry[] = [];
  const pullParts: BufferGeometry[] = [];
  const drawer = new BoxGeometry(0.3, 0.2, 0.04);
  const pull = new BoxGeometry(0.08, 0.025, 0.03);
  for (let k = 0; k < 4; k++) {
    const x = -3.3 + k * 2.2;
    const z = ROOM.r * 1.05 - 0.4;
    part(BOX, marble, room, x, 1.4, z, 2, 2.8, 0.5);
    for (let r = 0; r < 10; r++)
      for (let c = 0; c < 5; c++) {
        const at = local.makeTranslation(x + (c - 2) * 0.36, 0.3 + r * 0.24, z - 0.27);
        drawerParts.push(drawer.clone().applyMatrix4(at));
        pullParts.push(pull.clone().applyMatrix4(local.makeTranslation(x + (c - 2) * 0.36, 0.3 + r * 0.24 - 0.03, z - 0.3)));
      }
  }
  const drawers = new Mesh(mergeGeometries(drawerParts), hard(0x6b5a44, 0.6));
  const pulls = new Mesh(mergeGeometries(pullParts), hard(0xc8a060, 0.3, 0.9));
  for (const g of [...drawerParts, ...pullParts]) g.dispose();
  room.add(drawers, pulls);
  const ledMat = new MeshBasicNodeMaterial();
  const sd = attribute('aSeed', 'float');
  const hue = fract(sd.mul(7.31));
  const ledCol = vec3(0.37, 0.95, 0.85).mul(step(hue, 0.6)).add(vec3(0.55, 0.94, 0.48).mul(step(0.6, hue).mul(step(hue, 0.8)))).add(vec3(1, 0.84, 0.42).mul(step(0.8, hue)));
  const blinkOn = step(0.2, sin(U.clock.mul(float(2).add(sd.mul(6))).add(sd.mul(40))));
  // The racks sleep through the century (power: 0 dark, 1 alive).
  const power = uniform(1);
  ledMat.colorNode = ledCol.mul(blinkOn.mul(1.4).add(0.15)).mul(power);
  const leds = new Mesh(mergeGeometries(ledParts), ledMat);
  for (const g of ledParts) g.dispose();
  room.add(leds);
  // Cables sagging between the racks overhead (one mesh: a tube per cable).
  const cables: BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const x0 = -ROOM.r * 0.85 + hash2(k, 3) * 1.2;
    const x1 = ROOM.r * 0.85 - hash2(k, 4) * 1.2;
    const z = -ROOM.r * 0.4 + k * 0.9;
    const sag = 0.7 + hash2(k, 5) * 0.6;
    const pts = Array.from({ length: 9 }, (_, i) => new Vector3(x0 + ((x1 - x0) * i) / 8, ROOM.h - 0.3 - Math.sin((i / 8) * Math.PI) * sag, z));
    cables.push(new TubeGeometry(new CatmullRomCurve3(pts), 32, 0.035, 6));
  }
  const cableMesh = new Mesh(mergeGeometries(cables), hard(0x0b1f22, 0.6));
  for (const c of cables) c.dispose();
  room.add(cableMesh);
  // The bed of soil in the middle (a marble plinth), and soil cores in two rows flanking the way in from the door.
  part(DISC, marble, room, 0, 0.3, 0, 1, 0.6, 1);
  part(DISC, hard(0x3a2a1c, 0.95), room, 0, 0.61, 0, 0.9, 0.02, 0.9);
  for (let k = 0; k < 10; k++) {
    const x = (k < 5 ? -1 : 1) * (3.2 + (k % 2) * 0.35);
    const z = -3.4 + (k % 5) * 0.7;
    part(DISC, hard(0x4a3424 + Math.floor(hash2(k, 21) * 3) * 0x080604, 0.9), room, x, 0.7, z, 0.1, 1.4, 0.1);
    part(DISC, hard(0xc8a060, 0.3, 0.9), room, x, 1.44, z, 0.12, 0.08, 0.12);
  }
  // Light falling in through the open door: a cone of dusty light (its strength follows the door and the hour).
  const beamK = uniform(0);
  const beamMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  beamMat.colorNode = vec3(1, 0.7, 0.45).mul(float(0.06).mul(float(1).sub(uv().y))).mul(beamK);
  const beam = new Mesh(new ConeGeometry(ROOM.wr * 1.15, ROOM.r * 1.3, 32, 1, true).translate(0, -ROOM.r * 0.65, 0), beamMat);
  beam.position.set(0, ROOM.wy, ROOM.wz);
  beam.rotation.x = -Math.PI / 2 + 0.28;
  room.add(beam);

  // ── The vault door: bronze, hinged on the left of the doorway, swinging in; the seal on its inner face. ──
  const hinge = new Group();
  hinge.position.set(-DOOR.r, ROOM.wy, ROOM.wz + 0.22 + DOOR.d / 2);
  room.add(hinge);
  const bronze = hard(0x7a5e36, 0.4, 0.85);
  const door = new Group();
  door.position.x = DOOR.r;
  hinge.add(door);
  part(new CylinderGeometry(DOOR.r, DOOR.r, DOOR.d, 64).rotateX(Math.PI / 2), bronze, door, 0, 0, 0, 1).castShadow = true;
  part(new TorusGeometry(DOOR.r * 0.86, 0.045, 8, 64), bronze, door, 0, 0, DOOR.d / 2, 1);
  for (const y of [0.9, -0.9]) part(DISC, hard(0x2a2a2a, 0.5, 0.8), hinge, 0, y, 0, 0.09, 0.5, 0.09);
  // The seal (bible: a sun-disc over a wave, a line through it): faintly lit, so it reads in the dark.
  const sealMat = glow(0xffd07a, 0.35);
  const sealZ = DOOR.d / 2 + 0.03;
  part(new TorusGeometry(0.34, 0.05, 8, 48), sealMat, door, 0, 0.32, sealZ, 1);
  part(DISC, sealMat, door, 0, 0.32, sealZ, 0.16, 0.04, 0.16).rotation.x = Math.PI / 2;
  const wave = Array.from({ length: 11 }, (_, i) => new Vector3(-0.5 + i * 0.1, -0.2 + Math.sin(i * 1.05) * 0.06, sealZ));
  door.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(wave), 48, 0.04, 6), sealMat));
  const strike = part(BOX, sealMat, door, 0.02, 0.1, sealZ + 0.01, 1.0, 0.06, 0.04);
  strike.rotation.z = 0.62;
  // Daylight round the shut door's rim, the moment before it opens.
  const crackK = uniform(0);
  const crackMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  crackMat.colorNode = vec3(1, 0.85, 0.6).mul(crackK);
  part(new TorusGeometry(DOOR.r + 0.02, 0.05, 6, 64), crackMat, room, 0, ROOM.wy, ROOM.wz + 0.2, 1);
  const doorOpen = { from: 1, to: 1, at: 0, dur: 1 };
  const swing = (to: number, dur: number) => Object.assign(doorOpen, { from: hingeOpen(), to, at: stage.t, dur });
  const hingeOpen = () => doorOpen.from + (doorOpen.to - doorOpen.from) * smooth((stage.t - doorOpen.at) / doorOpen.dur);

  // Roots of light (First Light's seed): three conduits in under the door, across the floor, up into the soil.
  const draw = uniform(0);
  const rootMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
  const lit = step(uv().x, draw);
  rootMat.colorNode = vec3(0.55, 1, 0.92).mul(lit.mul(0.7).add(smoothstep(draw.sub(0.08), draw, uv().x).mul(lit).mul(2.5)));
  const roots = [-1, 0, 1].map((d) => {
    // Over the floor to the plinth, up its side, across the soil and into the bud.
    const pts = [
      new Vector3(d * 0.9, 0.02, ROOM.wz - 2),
      new Vector3(d * 0.8, 0.02, ROOM.wz + 0.2),
      new Vector3(d * 1.3 + 0.3, 0.02, -2.6),
      new Vector3(d * 0.7, 0.02, -1.25),
      new Vector3(d * 0.55, 0.05, -1.04),
      new Vector3(d * 0.5, 0.6, -0.9),
      new Vector3(d * 0.3, 0.63, -0.55),
      new Vector3(0, 0.72, -0.12),
    ];
    return new TubeGeometry(new CatmullRomCurve3(pts), 80, 0.035, 5);
  });
  const rootMesh = new Mesh(mergeGeometries(roots), rootMat);
  for (const g of roots) g.dispose();
  room.add(rootMesh);

  // Until the Steward's Age the world beyond the hill is only weather: a dome of sky colour round the set (the storm's
  // murk, then the dawn) hides the grown city, which building materials draw without the stage's fog.
  const bdLow = uniform(new Color(0x0c1016));
  const bdTop = uniform(new Color(0x1a2029));
  const bdFlash = uniform(0);
  const bdMat = new MeshBasicNodeMaterial({ side: BackSide, fog: false });
  bdMat.colorNode = mix(bdLow, bdTop, smoothstep(0.45, 0.75, uv().y)).add(vec3(0.5, 0.55, 0.65).mul(bdFlash));
  const backdrop = new Mesh(new SphereGeometry(15, 32, 16), bdMat);
  backdrop.position.set(O.x, floorY, O.z);
  stage.add(backdrop);

  // The storm beyond the door (the Long Tide's last night).
  const rain = stage.addRain(P(0, -3, ROOM.wz - 8.5), 7, 10, 1800);

  // The city below the hill: real buildings, out of the fog only in the Steward's Age.
  const out: [string, number, number, number, number][] = [
    ['canopy-tower', 2, -6, -22, 0.3],
    ['helix-spire', 1, 3, -26, 0],
    ['vertical-forest', 1, 10, -30, 0.1],
    ['solar-spire', 1, -12, -28, -0.4],
    ['garden-residence', 1, -2, -17, 0],
    ['garden-residence', 2, 4, -18, 0.5],
    ['mycelium-towers', 0, 16, -36, 0.5],
    ['data-spire', 1, -19, -36, 0],
    ['living-studio', 0, 8, -20, 0],
  ];
  for (const [id, tier, x, z, yaw] of out) stage.addBuilding(id, tier, O.x + x, O.z + z, yaw, base);
  stage.frame(P(0, 0, -8), 10, new Vector3(0, 0.25, -1), base);
  stage.addClouds(P(0, 0, -34), 8, 10, 26, 10, 16, 2.2, 7);
  stage.look = { ...STORM, sunDir: [...STORM.sunDir] };
  stage.groundColour(0x2a3a3a);
  // Fog hides the city beyond the hill until the last chapter (far past the chamber, which stays clear).
  stage.setFog(0x2a323c, 9, 15);

  // Lights in the chamber: Halcyon's failing emergency lamp, the core's cyan as she wakes, a warm spill at the door.
  const lamp = new PointLight(0xff8a4a, 5, 14, 1.4);
  lamp.position.set(0, ROOM.h - 0.6, 1.5);
  const coreLight = new PointLight(0x5ff2da, 0, 12, 1.6);
  coreLight.position.set(0, 2.4, 0);
  const spill = new PointLight(0xffb27a, 0, 10, 1.4);
  spill.position.set(0, ROOM.wy, ROOM.wz + 1.2);
  room.add(lamp, coreLight, spill);

  // ── Flora: a closed bud on the soil, pointing up (halo flat round it), until she rises and turns to wake. ──
  const flora = new Flora3D();
  const REST = 0.86;
  const RISEN = 2.4;
  flora.root.position.set(0, REST, 0);
  flora.root.rotation.x = -Math.PI / 2;
  flora.root.scale.setScalar(0.6);
  room.add(flora.root);
  let glowTo = 0.06;
  let glowAt = 0;
  let glowFrom = 0.06;
  let glowDur = 1;
  const glowK = () => glowFrom + (glowTo - glowFrom) * smooth((stage.t - glowAt) / glowDur);
  const glowTowards = (to: number, dur: number) => {
    glowFrom = glowK();
    glowTo = to;
    glowAt = stage.t;
    glowDur = dur;
  };

  // ── The visitor flying in to the threshold: the steward's winged cat, or a gull. ──
  const sill = P(0.2, ROOM.wy - ROOM.wr + 0.02, ROOM.wz - 0.45);
  const cat = hasCat ? new Cat3D() : null;
  const gull = hasCat ? null : new Gull3D();
  if (cat) {
    const coat = COATS[Math.floor((Math.abs(Math.floor(city.seed)) || 1) / 7) % COATS.length]!;
    cat.paintCoat(coat);
    cat.root.scale.setScalar(0.42);
    cat.pose('fly');
    stage.add(cat.root);
  } else if (gull) {
    gull.root.scale.setScalar(0.9);
    gull.pose = 'fly';
    stage.add(gull.root);
  }
  const visitor = (cat?.root ?? gull?.root)!;
  // Waits out of sight, off to the side of the doorway beyond the hill, facing in (+z).
  const perch = new Vector3(sill.x + 6, sill.y + 2, sill.z - 14);
  visitor.position.copy(perch);
  visitor.rotation.y = -Math.PI / 2;
  const guest = { from: perch.clone(), to: perch.clone(), t0: 0, dur: 1 };

  let wakeAt = -1;
  let rise = { from: REST, to: REST, at: 0, dur: 1 };
  let light = { from: STORM, to: STORM, at: 0, dur: 1 };
  const grade = (to: StageLook, dur: number) => {
    light = { from: { ...stage.look, sunDir: [...stage.look.sunDir] }, to, at: stage.t, dur };
  };
  let flashAt = -9;
  let nextFlash = 1.5;
  let storm = true;
  let rootAt = -1;
  stage.onFrame = (t, dt) => {
    stage.grade(light.from, light.to, smooth((t - light.at) / light.dur));
    // Lightning beyond the door while the storm lasts: a bright key for a quarter second.
    if (storm && t > nextFlash) {
      flashAt = t;
      nextFlash = t + 1.6 + hash2(Math.floor(t * 10), 9) * 2.2;
      reel.hit('thunder', 0.3 + hash2(Math.floor(t), 4) * 0.5);
    }
    const flash = storm ? Math.max(0, 1 - (t - flashAt) * 4) : 0;
    bdFlash.value = flash * 0.6;
    if (flash > 0) {
      stage.look.keyI += flash * 4;
      stage.look.hemiI += flash * 1.2;
    }
    const o = hingeOpen();
    hinge.rotation.y = -o * DOOR.swing;
    beamK.value = o * (storm ? 0.2 : 1);
    spill.intensity = storm ? 0 : o * 6;
    if (rootAt >= 0) draw.value = Math.min(1.08, (t - rootAt) / 3.2);
    if (wakeAt >= 0) {
      const k = Math.min(1, (t - wakeAt) / 2.2);
      flora.wake = k * k * (3 - 2 * k);
      flora.open = Math.min(1, Math.max(0, (t - wakeAt - 0.4) / 1.8));
      coreLight.intensity = flora.wake * 4;
    } else {
      flora.wake = glowK();
      coreLight.intensity = flora.wake * 3;
    }
    const rk = smooth((t - rise.at) / rise.dur);
    flora.root.position.y = rise.from + (rise.to - rise.from) * rk;
    if (rise.to !== rise.from) flora.root.rotation.x = -(Math.PI / 2) * (1 - rk);
    flora.update(dt);
    // The visitor's flight: an arc from below the hill to the threshold.
    const k = smooth((t - guest.t0) / guest.dur);
    visitor.position.lerpVectors(guest.from, guest.to, k);
    visitor.position.y += Math.sin(k * Math.PI) * 1.2;
    cat?.update(dt);
    gull?.update(dt);
  };

  // ── DOM over the frame: the years, the boot log, the count, the label, her words. ──
  const years = h('div', { class: 'hw-years' }, h('span', {}, 'LT'), h('b', {}, '0'));
  const log = h('pre', { class: 'hw-log' });
  const count = h('div', { class: 'hw-count' }, h('b', {}), h('span', {}, 'residents'));
  const label = h('div', { class: 'hw-label' });
  const bubble = h('div', { class: 'hw-bubble' });
  reel.set.append(years, log, count, label, bubble);

  const type = async (el: HTMLElement, text: string, cps = 60) => {
    for (let i = 0; i < text.length; i++) {
      el.textContent += text[i]!;
      if (i % 3 === 0 && !(await reel.wait((1000 / cps) * 3))) return false;
    }
    return true;
  };
  const line = async (text: string, pause = 200) => {
    if (log.textContent) log.textContent += '\n';
    reel.cue('tick');
    if (!(await type(log, text, 120))) return false;
    return reel.wait(pause);
  };
  const lines = async (list: readonly (readonly [string, number])[]) => {
    for (const [t, p] of list) if (!(await line(t, p))) return false;
    return true;
  };
  const cut = (from: Framing, to?: Framing, dur = 0, opts: Partial<Shot> = {}) => {
    stage.shots = [{ at: stage.t, dur, from, to, ...opts }];
  };
  const F = (): V3 => [O.x + flora.root.position.x, floorY + flora.root.position.y, O.z + flora.root.position.z];
  const doorC: V3 = [O.x, floorY + ROOM.wy, O.z + ROOM.wz + 0.4];

  const film = async () => {
    // ── I. The Last Hour: the storm beyond the open door; the door swings shut. ──
    reel.on('storm');
    reel.bed('rain', 0.7, 1.5);
    reel.bed('wind', 0.6, 2);
    reel.bed('hum', 0.3, 2);
    if (!(await reel.wait(0))) return;
    stage.open();
    if (!(await stage.ready(reel, INTROS.flora))) return;
    cut({ pos: [O.x + 2.2, floorY + 2.3, O.z + 3.4], look: [O.x - 0.2, floorY + ROOM.wy - 0.3, O.z + ROOM.wz], fov: 44 }, { pos: [O.x + 1.4, floorY + 2.4, O.z + 2.2], look: [O.x, floorY + ROOM.wy - 0.2, O.z + ROOM.wz], fov: 42 }, 9);
    reel.chapter('I', 'The Last Hour', 'LT 0 · The Long Tide · the western hill', 3200);
    if (!(await reel.wait(2400))) return;
    reel.say('On the last night of Halcyon, the sea came in behind the walls.');
    if (!(await reel.wait(2600))) return;
    reel.say('In the hill above the drowning city, a vault was closing.');
    swing(0, 4.2);
    reel.hit('riser', 0, 4);
    if (!(await reel.wait(4300))) return;
    reel.hit('boom');
    storm = false;
    rain.visible = false;
    reel.bed('rain', 0, 1);
    reel.bed('wind', 0.15, 1);
    // The seal on the door, close.
    reel.on('seal');
    cut(orbit(doorC, 4.4, 0.25, 0.06, 36), orbit(doorC, 3.6, 0.1, 0.04, 34), 5);
    reel.say('');
    reel.clue('On the door, a sun over a wave, struck through: the mark of whoever closed it.', 4800);
    if (!(await reel.wait(4600))) return;
    // The lights fail; only the bud glows on its bed of soil.
    reel.on('dark');
    grade(DARK, 2.5);
    const lampFade = async () => {
      for (let i = 0; i <= 12; i++) {
        lamp.intensity = 5 * (1 - i / 12) * (i % 4 === 1 ? 0.3 : 1);
        power.value = 1 - i / 12;
        if (!(await reel.wait(90))) return;
      }
    };
    void lampFade();
    reel.bed('hum', 0, 2);
    reel.bed('drone', 0.25, 3);
    glowTowards(0.14, 2);
    cut(orbit(F(), 4.2, 0.6, 0.35, 38), orbit(F(), 3.4, 0.35, 0.28, 36), 9);
    reel.say('Inside, in the dark, something small was told to sleep.');
    if (!(await reel.wait(1800))) return;
    reel.clue('It was given everything its maker knew, and no power to command. It could only ever propose.', 5200);
    if (!(await reel.wait(3400))) return;
    // A hundred years go by.
    reel.say('Until someone planted a seed in the island’s soil again.');
    reel.on('years');
    const yb = years.querySelector('b')!;
    for (let y = 0; y <= 100; y += 4) {
      yb.textContent = String(y);
      if (y % 20 === 0) reel.cue('tick');
      if (!(await reel.wait(60))) return;
    }
    yb.textContent = '100';
    if (!(await reel.wait(900))) return;

    // ── II. The Seed: light round the rim, the door opens on the dawn, roots of light run in. ──
    reel.on('seed');
    reel.say('');
    reel.chapter('II', 'The Seed', 'LT 100 · First Light', 3000);
    cut({ pos: [O.x - 2.6, floorY + 1.6, O.z + 2.8], look: [O.x + 0.3, floorY + ROOM.wy - 0.4, O.z + ROOM.wz], fov: 42 }, { pos: [O.x - 1.8, floorY + 1.7, O.z + 2.0], look: [O.x + 0.2, floorY + ROOM.wy - 0.4, O.z + ROOM.wz], fov: 40 }, 8);
    stage.setFog(0xf0c8a0, 10, 18);
    const crack = async () => {
      for (let i = 0; i <= 15; i++) {
        crackK.value = (i / 15) * 1.6;
        if (!(await reel.wait(80))) return;
      }
    };
    void crack();
    reel.hit('swell', 0.5, 3);
    bdLow.value.setHex(0xf0b88c);
    bdTop.value.setHex(0x8fa8d8);
    if (!(await reel.wait(1800))) return;
    reel.bed('wind', 0.35, 2);
    reel.bed('drone', 0.1, 3);
    swing(1, 3.4);
    grade(DAWN, 3);
    crackK.value = 0;
    power.value = 0.25;
    reel.say('A hundred years on, a child planted a seed on the hill.');
    if (!(await reel.wait(2600))) return;
    // The roots, low over the floor, running in to the bud.
    rootAt = stage.t;
    reel.sound('awake');
    cut({ pos: [O.x + 1.6, floorY + 0.9, O.z - 3.4], look: [O.x, floorY + 0.4, O.z - 0.5], fov: 44 }, { pos: [O.x + 1.2, floorY + 1.4, O.z + 1.8], look: [O.x, floorY + REST, O.z], fov: 40 }, 3.6);
    if (!(await reel.wait(3200))) return;
    reel.hit('shimmer');
    glowTowards(0.45, 1.2);
    flora.eyeOpen = 0.35;
    cut(orbit(F(), 2.8, -0.4, 0.7, 34), orbit(F(), 2.4, -0.25, 0.6, 32), 9);
    log.textContent = '';
    reel.on('log');
    if (
      !(await lines([
        ['Wake signal ................... seed in the soil', 250],
        ['Counting ...................... 1, 2, 3, 4 … 42', 450],
        ['Counting again ................ 42 (and a cat)', 650],
        ['Verdict ....................... a village, not a city', 600],
        ['Going back to sleep ........... wake me when there are more', 900],
      ]))
    )
      return;
    reel.say('The mind inside counted them, very carefully. Then it went back to sleep.');
    flora.eyeOpen = 0;
    glowTowards(0.1, 1.5);
    reel.on('nap');
    reel.clue('On the beach, the settlers made a Compact: no mind would rule them. A person would run the grid, and answer to them.', 5600, 'The Compact');
    if (!(await reel.wait(5200))) return;

    // ── III. Hello: the Steward's Age. Dusk over the grown city; her boot log; she rises and wakes. ──
    reel.on('hello');
    reel.say('');
    grade(DUSK, 2.5);
    stage.setFog(0x2a323c, 400, 900);
    backdrop.visible = false;
    power.value = 1;
    log.textContent = '';
    reel.bed('wind', 0, 2);
    reel.bed('hum', 0.7, 1.5);
    reel.bed('drone', 0.15, 3);
    reel.chapter('III', 'Hello', 'The Steward’s Age', 3000);
    cut(orbit(F(), 6, 0.55, 0.14, 40), orbit(F(), 4.6, 0.25, 0.08, 36), 10);
    reel.cue('cs-night');
    if (!(await reel.wait(2600))) return;
    reel.on('boot');
    if (
      !(await lines([
        ['BG-01 · Seedvault · wake condition: enough people to count', 200],
        ['Last awake .................... First Light (42 people)', 350],
        ['Memory archive ................ sealed · origin: unreadable', 420],
        [`Indexing ${blds.toLocaleString('en-US')} buildings ....... ok`, 150],
        ['Loading civic empathy ......... 87%', 380],
        ['Loading civic empathy ......... please hold', 550],
        ['Loading civic empathy ......... 100% (it was shy)', 250],
        ['Installing puns ............... failed successfully', 300],
        ['Directive 1 ................... plan for the tide, not for today', 700],
      ]))
    )
      return;

    // She rises from the soil; the core lights, the petals open, the room turns cyan.
    reel.on('wake');
    reel.sound('awake');
    reel.bed('hum', 0.35, 2);
    reel.bed('drone', 0, 2);
    reel.hit('swell', 0, 2.2);
    wakeAt = stage.t;
    rise = { from: flora.root.position.y, to: RISEN, at: stage.t, dur: 2.4 };
    cut(orbit([O.x, floorY + 1.8, O.z], 4.6, 0.3, 0.02, 38), orbit([O.x, floorY + RISEN, O.z], 3.8, -0.25, 0.05, 36), 2.6);
    reel.say('This time, the small mind under the hill woke for good.');
    if (!(await reel.wait(2400))) return;
    // The eye opens, close.
    reel.on('eye');
    cut(orbit(F(), 1.9, 0.12, 0.04, 30), orbit(F(), 1.6, 0.05, 0.02, 28), 2);
    flora.eyeOpen = 1;
    reel.cue('cs-blink');
    reel.hit('choir', 0, 1.6);
    reel.say('…hello?');
    flora.look(-0.8, 0);
    if (!(await reel.wait(700))) return;
    flora.look(0.8, 0.1);
    if (!(await reel.wait(500))) return;
    flora.blink();
    if (!(await reel.wait(300))) return;

    // She turns to the door and counts the city below (over her shoulder, the city beyond the hill).
    reel.on('count');
    flora.look(0, 0.3);
    flora.root.rotation.y = Math.PI;
    cut({ pos: [O.x + 1.2, floorY + 3.0, O.z + 3.6], look: [O.x - 0.2, floorY + ROOM.wy - 0.4, O.z + ROOM.wz], fov: 40 }, { pos: [O.x + 0.8, floorY + 2.9, O.z + 2.6], look: [O.x - 0.1, floorY + ROOM.wy - 0.4, O.z + ROOM.wz], fov: 38 }, 3.4);
    reel.say('First, she counted everyone. Out loud.');
    const n = count.querySelector('b')!;
    const steps = 22;
    for (let i = 1; i <= steps; i++) {
      n.textContent = Math.round((pop * i * i) / (steps * steps)).toLocaleString('en-US');
      if (i % 4 === 0) reel.cue('tick');
      if (!(await reel.wait(70))) return;
    }
    reel.say('Then again. Just to be sure.');
    reel.pop(count, 'again');
    reel.clue('Her maker taught her to count everyone, and then again. It never told her why.', 4600);
    if (!(await reel.wait(2400))) return;

    // A visitor flies in to the threshold.
    reel.on('guest');
    reel.say('');
    reel.hit('wings', 0.2);
    guest.from.copy(visitor.position);
    guest.to.copy(sill);
    guest.t0 = stage.t;
    guest.dur = 2.2;
    const sillV: V3 = [sill.x, sill.y + 0.3, sill.z];
    cut(orbit(sillV, 3.4, 0.3, 0.1, 36), orbit(sillV, 2.7, 0.15, 0.08, 32), 4.2);
    if (!(await reel.wait(2200))) return;
    if (cat) cat.pose('land');
    if (gull) gull.pose = 'stand';
    reel.cue(hasCat ? 'meow' : 'cs-boing');
    if (!(await reel.wait(500))) return;
    if (cat) cat.pose('trust');
    if (gull) gull.pose = 'squawk';
    label.textContent = hasCat ? `Unknown resident: ${catName}. Wings: yes. Classification: …supervisor.` : 'Unknown resident: gull. Threat level: snacks.';
    reel.on('label');
    reel.cue('cs-freeze');
    if (!(await reel.wait(2200))) return;

    // Her first words, turned back to the room.
    reel.on('speak');
    flora.root.rotation.y = 0;
    flora.look(0, 0.05);
    cut(orbit(F(), 3.6, 0.45, 0.06, 36), orbit(F(), 3.2, 0.35, 0.05, 34), 7);
    if (!(await type(bubble, `Hello, steward. I've read every building in ${name}. Twice. I'm a gardener, I think. Ask me anything.`, 45))) return;
    reel.clue('Far out under the bay, a flame that was never relit burned, for a moment, a little brighter.', 4800);
    if (!(await reel.wait(2200))) return;
    reel.on('finale');
    cut(orbit(F(), 4.4, 0.3, 0.1, 38), orbit(F(), 5.6, -0.3, 0.14, 40), 14, { ease: 'linear' });
    await reel.end({
      kicker: 'Civic intelligence · BG-01 · online',
      title: 'Flora',
      drop: true,
      sub: 'Answers, advice and actions on request, for a few credits each.',
      lines: [
        `${pop.toLocaleString('en-US')} residents counted (twice)`,
        `${blds.toLocaleString('en-US')} buildings read`,
        hasCat ? `${catName} approves, probably` : 'One gull, under observation',
        ...(notice ? [notice] : []),
      ],
      button: 'Say hello',
      confetti: ['#5ff2da', '#8ef07a', '#ffffff', '#c8a8ff'],
    });
  };
  void film();
}

const DISC = new CylinderGeometry(1, 1, 1, 64);
const RING = new TorusGeometry(1, 0.015, 6, 96);
const BOX = new BoxGeometry(1, 1, 1);

function glow(col: number, k: number): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ color: col, roughness: 0.4, metalness: 0 });
  m.emissive.setHex(col);
  m.emissiveIntensity = k;
  return m;
}
