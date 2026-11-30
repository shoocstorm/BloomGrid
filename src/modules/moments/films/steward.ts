import { AdditiveBlending, BoxGeometry, ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicNodeMaterial, PointLight, Vector3 } from 'three/webgpu';
import { float, uv, vec3 } from 'three/tsl';
import type { GameContext } from '@/game/context';
import { isOpen } from '@/sim/growthState';
import { stewardLegacy, type Legacy } from '@/sim/legacy';
import { WONDER_MODELS } from '@/modules/scenery/SeaWonders';
import { getMaterial } from '@/render/materials/library';
import { LOOKS, mixLook, type StageLook } from '@/render/stageUniforms';
import { hash2 } from '@/sim/random';
import { COATS } from '@/modules/charm/art';
import { Cat3D } from '@/modules/charm/cat3d';
import { openReel } from '../reel';
import { FilmStage } from '../FilmStage';
import { orbit, type Framing, type Shot, type V3 } from '../shots';
import { Person3D } from '../actors/person';
import { CAST, crowdLook } from '../actors/cast';
import { BALL, glow, hard, noShadows, part, soft } from '../actors/rig';
import { INTROS } from '../loading';

/**
 * "A New Steward" (D-259): the game over, ~40 s, before the steward's chronicle card. Bible Part VI, the Island
 * Compact (`docs/lore/bible.md`), seen from its other side: the steward is a person and can be replaced, because the
 * settlers did not want a Meridian. Never a punishment: the end of a chapter.
 *
 * I. **The Council** (dusk on the beach): the council round a fire, as on the first day; the two things the Compact
 *    watches, and the one that failed this city (`stewardLegacy(city).cause`).
 * II. **The Lantern**: nobody is angry; they thank the steward and set the steward's lantern down on the sand, at the
 *    empty place in the ring; the steward's cat, if there is one, goes with the steward.
 * III. **Again** (night): the lighthouse turning over the sea, another fire on another shore; the charge, reprised.
 *
 * A set, not the player's island: a sand shore over the sea, the city's own buildings lit on the rise behind, the
 * lighthouse on its rock. The steward is never shown (the player is the steward).
 */

const DUSK: StageLook = { ...LOOKS.dusk, env: 0.5, night: 0.4, sunDir: [-0.85, 0.1, 0.5], key: 0xffa070, keyI: 1.5, rimI: 0.9, hemiI: 0.45, top: 0x2a2f5a, low: 0xf0907a, zenith: 0x3a4a8a, horizon: 0xffa080, bloom: 0.85 };
const NIGHT: StageLook = { ...LOOKS.night, env: 0.4, sunDir: [0.4, 0.55, 0.6], key: 0x9fb8ff, keyI: 0.55, rimI: 0.7, hemiI: 0.26, top: 0x040919, low: 0x18305a, zenith: 0x0a1634, horizon: 0x223a62, bloom: 1.1 };

/** The beach: the sand's top over the ground, where the shore meets the sea (+z), the fire, the ring's radius. */
const SAND = 0.3;
const SHORE = 7;
const RING = 1.5;
const PERSON = 0.5;
/** The empty place in the ring (the steward's), as an angle round the fire: toward the camera side. */
const EMPTY = Math.PI / 2 + 0.35;

const CAUSE: Record<Legacy['cause'], string> = {
  harmony: 'For too long now, the people had not been content.',
  budget: 'For too long now, the city had not paid its way.',
  both: 'For too long now, neither had held.',
  unknown: 'For too long now, the city had stayed in collapse.',
};

const smooth = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

export function playNewSteward(ctx: GameContext, done: () => void): void {
  const { city } = ctx;
  const legacy = stewardLegacy(city);
  const name = city.growth.name || legacy.name || 'the island';
  const hasCat = isOpen(city.growth, 'cat') && !!ctx.services.tryGet('charm')?.on;
  const catName = ctx.services.tryGet('charm')?.cat.name ?? 'the cat';
  const stage = FilmStage.get(ctx);
  stage.clear();
  const reel = openReel(ctx, { scene: 'ns', label: 'A New Steward', key: -4, leaving: () => stage.close() }, done);

  // ── The set ──
  const cx = city.size / 2;
  const base = Math.max(0, city.grid.heightAt(cx, cx));
  const B = new Vector3(cx, base, cx);
  const top = base + SAND;
  const at = (x: number, y: number, z: number) => new Vector3(B.x + x, top + y, B.z + z);
  stage.frame(at(0, 2, 4), 20, new Vector3(0.3, 0.4, 1), base);
  stage.groundColour(0x2a3a3a);
  stage.addSea(B, base + 0.12, 1400, 0x0e2c48, 0x3a7894);
  stage.setFog(0xffa080, 150, 900);
  stage.look = mixLook(DUSK, DUSK, 0);
  // The sand: a wide slab from the rise behind down to the shore, the sea beyond it.
  // A round shore (no corners to read as a slab): its edge passes SHORE in front of the fire.
  const sand = soft(0xe8d2a0, 0.95, 0.15);
  const isle = { z: SHORE - 38, r: 38 };
  part(new CylinderGeometry(isle.r, isle.r + 5, SAND + 0.6, 96), sand, stage.set, B.x, top - (SAND + 0.6) / 2, B.z + isle.z, 1).receiveShadow = true;
  // Another shore across the bay, where another fire is lit (chapter III).
  const headland = new Vector3(B.x + 70, top, B.z - 6);
  part(new CylinderGeometry(7, 10, SAND + 0.6, 48), sand, stage.set, headland.x, top - (SAND + 0.6) / 2, headland.z, 1);
  // The city on the rise behind: its own buildings, windows lit as the night comes.
  for (const [id, tier, x, z, yaw] of [
    ['garden-residence', 2, -9, -16, 0.2],
    ['living-studio', 1, -3, -14, 0],
    ['canopy-tower', 2, 4, -22, 0],
    ['vertical-forest', 1, 12, -19, -0.2],
    ['helix-spire', 1, -14, -26, 0],
    ['fishing-dock', 1, 9, -6, 0],
  ] as const)
    stage.addBuilding(id, tier, B.x + x, B.z + z, yaw, top);

  // The lighthouse on its rock off the shore, its beam turning once the night is down.
  const light = new Mesh(WONDER_MODELS.lighthouse!(city.size).b.build(), getMaterial('wonder'));
  light.position.set(B.x + 34, base, B.z + 30);
  light.rotation.y = -0.8;
  light.geometry.computeBoundingBox();
  stage.add(light);
  const lampY = base + light.geometry.boundingBox!.max.y * 0.86;
  const beamMat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, fog: false });
  let beamOn = false;
  beamMat.colorNode = vec3(1, 0.92, 0.7).mul(float(0.16).mul(float(1).sub(uv().y)));
  const beam = new Mesh(new ConeGeometry(4, 60, 24, 1, true).translate(0, -30, 0), beamMat);
  beam.rotation.z = Math.PI / 2;
  const beamPivot = new Group();
  beamPivot.position.set(light.position.x, lampY, light.position.z);
  beamPivot.add(beam);
  beamPivot.visible = false;
  stage.add(beamPivot);

  // The fire, and a far one on another shore (chapter III).
  const fire = new Group();
  fire.position.copy(at(0, 0, 0));
  const tongue = part(new ConeGeometry(0.2, 0.65, 12).translate(0, 0.32, 0), glow(0xffa64a, 4), fire, 0, 0, 0, 1);
  for (let i = 0; i < 4; i++) part(new CylinderGeometry(0.05, 0.05, 0.6, 8), soft(0x5a3a22, 0.9, 0.1), fire, 0, 0.05, 0, 1).rotation.set(Math.PI / 2, 0, (i * Math.PI) / 4);
  const fireLight = new PointLight(0xffa050, 5, 8, 1.5);
  fireLight.position.set(0, 0.6, 0);
  fire.add(fireLight);
  stage.add(fire);
  const far = part(BALL, glow(0xffb060, 6), stage.set, headland.x, top + 0.35, headland.z, 0.35);
  far.visible = false;

  // The council round the fire, leaving the steward's place empty; the elder holds the steward's lantern.
  const council = Array.from({ length: 7 }, (_, i) => {
    const a = EMPTY + ((i + 1) / 8) * Math.PI * 2;
    const r = RING + hash2(i, 7) * 0.2;
    const p = new Person3D(i === 0 ? { ...CAST.keeper, prop: 'none' } : { ...crowdLook(i * 13 + 4), prop: 'none' });
    p.root.scale.setScalar(PERSON);
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    p.root.position.copy(at(x, 0, z));
    // People face +x; turned to the fire.
    p.root.rotation.y = Math.atan2(z, -x);
    p.act(i % 2 ? 'sit' : i % 3 === 0 ? 'think' : 'stand');
    noShadows(p.root);
    stage.add(p.root);
    return p;
  });
  const elder = council[0]!;
  // The steward's lantern: in the elder's hands, then set down on the sand at the empty place.
  const lantern = new Group();
  part(new BoxGeometry(0.16, 0.02, 0.16), hard(0x3a2a1a, 0.6, 0.4), lantern, 0, 0, 0, 1);
  part(new BoxGeometry(0.16, 0.02, 0.16), hard(0x3a2a1a, 0.6, 0.4), lantern, 0, 0.24, 0, 1);
  for (const [x, z] of [[-0.07, -0.07], [0.07, -0.07], [-0.07, 0.07], [0.07, 0.07]] as const)
    part(new CylinderGeometry(0.008, 0.008, 0.24, 4), hard(0x3a2a1a, 0.6, 0.4), lantern, x, 0.12, z, 1);
  const lanternGlow = glow(0xffd27a, 2.4);
  part(BALL, lanternGlow, lantern, 0, 0.12, 0, 0.055);
  const lanternLight = new PointLight(0xffc870, 1.2, 3, 2);
  lanternLight.position.y = 0.12;
  lantern.add(lanternLight);
  lantern.scale.setScalar(0.6);
  stage.add(lantern);
  const place = at(Math.cos(EMPTY) * (RING + 0.1), 0, Math.sin(EMPTY) * (RING + 0.1));
  const hands = new Vector3();
  let setDownAt = -1;

  // The steward's cat at the empty place, which gets up and goes (the steward's companion).
  const cat = hasCat ? new Cat3D() : null;
  if (cat) {
    cat.paintCoat(COATS[Math.floor((Math.abs(Math.floor(city.seed)) || 1) / 7) % COATS.length]!);
    cat.root.scale.setScalar(0.3);
    cat.root.position.copy(place).add(new Vector3(0.35, 0, 0.15));
    cat.root.rotation.y = Math.atan2(cat.root.position.z - B.z, -(cat.root.position.x - B.x));
    cat.pose('loaf');
    stage.add(cat.root);
  }
  const catGo = { at: -1, from: new Vector3(), to: new Vector3() };

  // ── Direction ──
  let light0 = { from: DUSK, to: DUSK, at: 0, dur: 1 };
  const grade = (to: StageLook, dur: number) => (light0 = { from: { ...stage.look, sunDir: [...stage.look.sunDir] }, to, at: stage.t, dur });
  stage.onFrame = (t, dt) => {
    stage.grade(light0.from, light0.to, smooth((t - light0.at) / light0.dur));
    tongue.scale.set(1 + Math.sin(t * 13) * 0.08, 1 + Math.sin(t * 9) * 0.15, 1 + Math.sin(t * 11) * 0.08);
    fireLight.intensity = 5 + Math.sin(t * 17) * 0.6;
    for (const p of council) p.update(dt);
    // The lantern: held at the elder's chest, then lowered to the sand at the empty place.
    elder.headAt(hands);
    hands.y -= 0.32 * PERSON * 2;
    hands.lerp(at(0, 0, 0), 0.12);
    const k = setDownAt < 0 ? 0 : smooth((t - setDownAt) / 1.8);
    lantern.position.lerpVectors(hands, place, k);
    lantern.position.y += Math.sin(k * Math.PI) * 0.25;
    if (cat) {
      if (catGo.at >= 0) {
        const c = Math.min(1, (t - catGo.at) / 4.5);
        cat.root.position.lerpVectors(catGo.from, catGo.to, c);
      }
      cat.update(dt);
    }
    beamPivot.visible = beamOn;
    beamPivot.rotation.y = t * 0.55;
  };

  const cut = (from: Framing, to?: Framing, dur = 0, opts: Partial<Shot> = {}) => {
    stage.shots = [{ at: stage.t, dur, from, to, ...opts }];
  };
  const fireV: V3 = [B.x, top + 0.5, B.z];

  const film = async () => {
    // ── I. The Council: dusk on the beach, the ring round the fire. ──
    reel.on('council');
    reel.bed('sea', 0.6, 2);
    reel.bed('wind', 0.25, 2);
    cut(orbit(fireV, 14, 0.5, 0.2, 40), orbit(fireV, 8, 0.35, 0.16, 38), 9);
    if (!(await reel.wait(0))) return;
    stage.open();
    if (!(await stage.ready(reel, INTROS.steward))) return;
    grade(NIGHT, 16);
    reel.chapter('I', 'The Council', `The Steward’s Age · ${name} · day ${legacy.days}`, 3000);
    if (!(await reel.wait(1500))) return;
    reel.say('The council met on the beach, round a fire, as it had on the first day.');
    if (!(await reel.wait(3400))) return;
    reel.say('The Compact had watched two things: whether the people were content, and whether the city could pay its way.');
    reel.clue('They had all heard the stories of Halcyon. They did not want a Meridian. So the steward would be a person, and could be replaced.', 5800, 'The Compact');
    cut(orbit(fireV, 4.2, 2.2, 0.22, 36), orbit(fireV, 3.6, 2.6, 0.18, 34), 8);
    if (!(await reel.wait(4400))) return;
    reel.say(CAUSE[legacy.cause]);
    reel.bed('drone', 0.2, 2);
    elder.act('think', { brows: 0.5, smile: 0 });
    if (!(await reel.wait(3400))) return;

    // ── II. The Lantern: thanks, and the steward's lantern set down at the empty place. ──
    reel.on('lantern');
    reel.chapter('II', 'The Lantern', 'The Island Compact', 2600);
    const pl: V3 = [place.x, place.y + 0.3, place.z];
    cut(orbit(pl, 3.2, EMPTY - Math.PI / 2 + 0.5, 0.35, 36), orbit(pl, 2.6, EMPTY - Math.PI / 2 + 0.3, 0.3, 34), 7);
    if (!(await reel.wait(1400))) return;
    reel.say('Nobody was angry. That was the point of the Compact.');
    if (!(await reel.wait(3000))) return;
    reel.say('They thanked the steward, and set the steward’s lantern down on the sand, for whoever came next.');
    elder.act('stand', { smile: 0.4 });
    setDownAt = stage.t;
    reel.hit('shimmer', 1.6);
    if (!(await reel.wait(4200))) return;
    if (cat) {
      reel.on('cat');
      cat.pose('walk');
      catGo.at = stage.t;
      catGo.from.copy(cat.root.position);
      catGo.to.copy(cat.root.position).add(new Vector3(5, 0, 3.5));
      cat.root.rotation.y = Math.atan2(-(catGo.to.z - catGo.from.z), catGo.to.x - catGo.from.x);
      reel.cue('meow');
      reel.say(`${catName}, as cats do, went with the steward.`);
      if (!(await reel.wait(3400))) return;
    }

    // ── III. Again: night over the sea, the lighthouse turning, another fire on another shore. ──
    reel.on('again');
    reel.say('');
    grade(NIGHT, 1.5);
    beamOn = true;
    reel.chapter('III', 'Again', 'Another shore · First Light', 2600);
    // From over the beach, out across the bay: the lighthouse turning, the far shore where the new fire is lit.
    cut({ pos: [B.x - 16, top + 7, B.z + 30], look: [B.x + 34, top + 8, B.z + 14], fov: 52 }, { pos: [B.x - 20, top + 8, B.z + 34], look: [B.x + 40, top + 7, B.z + 10], fov: 52 }, 10, { ease: 'linear' });
    reel.bed('drone', 0, 2);
    reel.hit('swell', 0.6, 4);
    if (!(await reel.wait(1600))) return;
    far.visible = true;
    reel.say('On another shore, another fire was lit.');
    if (!(await reel.wait(3000))) return;
    reel.say('And the Compact chose again.');
    reel.clue('Make this a city like Halcyon was. And do not let it end like Halcyon did.', 4600, 'The charge');
    if (!(await reel.wait(4200))) return;
    reel.say('');
    reel.on('finale');
    await reel.end({
      kicker: 'The Island Compact',
      title: 'A New Steward',
      drop: true,
      sub: `After ${legacy.days} day${legacy.days === 1 ? '' : 's'} as steward of ${name}.`,
      lines: [legacy.rank.line],
      button: 'Read your chronicle',
    });
  };
  void film();
}
