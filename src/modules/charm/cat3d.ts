import {
  Bone,
  BoxGeometry,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  TorusGeometry,
  Uint16BufferAttribute,
  Vector3,
  type Material,
} from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Coat } from './art';
import { Blend, Blinker, glow, hard, soft } from '@/modules/moments/actors/rig';

/**
 * The island's cat in 3D (D-196, rebuilt in D-248): the rooftop pet in the city, and the star of "The Stray" and
 * "Hello, World". A winged cat: two big mechanical wings (jointed alloy struts, armoured blade vanes with energy
 * seams, a thruster at each wrist) lie folded on its back and open on their own whenever it leaps or flies
 * (`wing`, `flap`), the seams lighting up as they spread.
 *
 * Built from many small primitives (cranium, cheek ruffs, whisker pads, a jaw with a tongue, cupped ears, eyes with
 * lids, two-bone legs with toes, a nine-bone tail, wings of a dozen blades each), then merged into **one skinned
 * mesh per material** on a rig of bones (rigid weights: each primitive rides one bone). However fine the model gets,
 * it draws as about a dozen meshes, and the pose is a bone upload of ≈4 KB a frame.
 *
 * Posed on the CPU each frame from eased targets (`Blend`): a pose names targets (sit, crouch, bow, tuck, curl,
 * stride, head, ears, jaw, lids, tail, wings…), acts layer motion over time (look about, groom, yawn, stretch,
 * watch, sleep), the feet are placed by two-bone IK (planted while it stands, sits or walks; free in the air), and
 * life on top: breathing, blinks, ear flicks, a tail that never quite stops.
 *
 * Cat units: about 1.2 long, 0.7 to the ears standing, facing +x, paws on y = 0; the owner scales `root`.
 */

export type CatPose =
  // The films' poses (The Stray, Hello, World, the gallery's Film cast hall).
  | 'idle'
  | 'wide'
  | 'creep'
  | 'freeze'
  | 'tiptoe'
  | 'leap'
  | 'land'
  | 'proud'
  | 'trust'
  // The rooftop routine.
  | 'stand'
  | 'sit'
  | 'look'
  | 'groom'
  | 'yawn'
  | 'stretch'
  | 'walk'
  | 'loaf'
  | 'watch'
  | 'pounce'
  | 'sleep'
  | 'wings'
  | 'fly';

/** What a pose leans toward; every value eases to its target, so poses blend. */
export interface Targets {
  /** Sitting on its haunches (0 stands). */
  sit: number;
  /** Lowered body (−0.2 on tiptoe … 1 belly down). */
  crouch: number;
  /** The play bow / big stretch: front low, rear up. */
  bow: number;
  /** Paws tucked under (a loaf). */
  tuck: number;
  /** Curled up asleep, head on its paws, tail round its nose. */
  curl: number;
  /** Walk cycles per second (0 stands). */
  stride: number;
  headPitch: number;
  headYaw: number;
  headTilt: number;
  /** Tail: 0 low behind, 1 straight up with a hooked tip. */
  tailUp: number;
  tailSwish: number;
  /** Tail wrapped round its paws (sitting, loafing, sleeping). */
  tailWrap: number;
  /** Eye size (1 open, 1.3 wide). */
  eye: number;
  /** Pupil width (0.3 slit → 1 round). */
  pupil: number;
  /** Lids (1 open, 0.45 sleepy, 0 shut). */
  lid: number;
  /** Ears flattened back (0 up). */
  earBack: number;
  /** Mouth open (1 a full yawn). */
  jaw: number;
  /** Leap extension (body long, front paws reaching, hind legs pushing). */
  stretch: number;
  /** Left forepaw raised (a freeze). */
  pawUp: number;
  /** Right forepaw at its mouth (grooming). */
  groom: number;
  munch: number;
  /** Wings: 0 folded on its back, 1 spread. */
  wing: number;
  /** Wingbeat strength. */
  flap: number;
  /** Feet free of the ground (in flight): legs reach and trail instead of standing. */
  air: number;
}

const BASE: Targets = {
  sit: 0,
  crouch: 0,
  bow: 0,
  tuck: 0,
  curl: 0,
  stride: 0,
  headPitch: 0,
  headYaw: 0,
  headTilt: 0,
  tailUp: 0.35,
  tailSwish: 0.25,
  tailWrap: 0,
  eye: 1,
  pupil: 0.55,
  lid: 1,
  earBack: 0,
  jaw: 0,
  stretch: 0,
  pawUp: 0,
  groom: 0,
  munch: 0,
  wing: 0,
  flap: 0,
  air: 0,
};

const POSES: Record<CatPose, Partial<Targets>> = {
  idle: { crouch: 0.35, headPitch: 0.05, headYaw: 0.3, tailUp: 0.2, lid: 0.85 },
  wide: { crouch: 0.3, headPitch: 0.25, headYaw: 0.1, tailUp: 0.35, tailSwish: 0.6, eye: 1.3, pupil: 1 },
  creep: { crouch: 0.5, stride: 1.4, headPitch: -0.15, tailUp: 0.05, tailSwish: 0.15, eye: 1.15, pupil: 0.9, earBack: 0.2 },
  freeze: { crouch: 0.3, headPitch: 0.15, tailUp: 0.85, tailSwish: 0, eye: 1.35, pupil: 1, pawUp: 1 },
  tiptoe: { crouch: -0.2, headPitch: 0.3, tailUp: 1, tailSwish: 0, eye: 1.35, pupil: 1, pawUp: 1 },
  leap: { crouch: -0.1, headPitch: 0.15, tailUp: 0.3, tailSwish: 0, eye: 1.2, pupil: 1, stretch: 1, air: 1, wing: 0.85, flap: 0.6 },
  land: { crouch: 0.25, headPitch: -0.25, tailUp: 0.6, tailSwish: 0.4, lid: 0.7, pupil: 0.7, munch: 1 },
  trust: { sit: 1, headPitch: 0.12, tailUp: 0.2, tailWrap: 0.8, lid: 0.9, pupil: 0.6 },
  proud: { sit: 1, headPitch: 0.25, headYaw: 0.8, tailUp: 0.9, tailSwish: 0.35, pupil: 0.45 },

  stand: { tailUp: 0.55 },
  sit: { sit: 1, headPitch: 0.05, tailUp: 0.15, tailWrap: 1, tailSwish: 0.15 },
  look: { sit: 1, headPitch: 0.1, tailUp: 0.15, tailWrap: 0.9, tailSwish: 0.3, eye: 1.08 },
  groom: { sit: 1, groom: 1, headPitch: -0.2, headTilt: 0.25, lid: 0, tailWrap: 1, tailSwish: 0.1 },
  yawn: { sit: 1, headPitch: 0.4, lid: 0, earBack: 0.5, tailWrap: 1, jaw: 0 },
  stretch: { bow: 1, headPitch: 0.25, tailUp: 0.95, tailSwish: 0.1, lid: 0.4, earBack: 0.3 },
  walk: { stride: 1.6, headPitch: -0.05, tailUp: 0.75, tailSwish: 0.3 },
  loaf: { crouch: 1, tuck: 1, headPitch: 0.05, tailWrap: 1, tailSwish: 0.05, lid: 0.45, pupil: 0.4 },
  watch: { crouch: 0.75, headPitch: 0.35, tailUp: 0.1, tailSwish: 0.7, eye: 1.25, pupil: 1, earBack: -0.2 },
  pounce: { crouch: -0.15, stretch: 1, air: 1, headPitch: 0.3, eye: 1.3, pupil: 1, tailUp: 0.4 },
  sleep: { crouch: 1, tuck: 1, curl: 1, headPitch: -0.3, lid: 0, tailWrap: 1, tailSwish: 0.03, pupil: 0.3 },
  wings: { sit: 1, wing: 1, flap: 0, headPitch: 0.15, tailUp: 0.5, eye: 1.1, tailWrap: 0.3 },
  fly: { air: 1, stretch: 0.6, wing: 1, flap: 1, headPitch: 0.1, tailUp: 0.25, eye: 1.15, pupil: 0.8 },
};

/** How a coat colours the wings: the energy in their seams (an accent per coat, a dusk glow on the stray). */
const WING_TIPS: Record<string, string> = {
  ginger: '#ffc98a',
  grey: '#c9b8ff',
  tux: '#8ff0d0',
  cream: '#a8dcff',
  calico: '#ffb3c8',
};

/** Stride length of one walk cycle, in cat units (an owner moving the cat matches its speed to this). */
export const STRIDE = 0.32;
/** The paw bone's height over the ground when the pad is down. */
const PAW = 0.062;

// Shared shapes (never disposed: every cat merges copies of them).
const BALL = new SphereGeometry(1, 22, 16);
const SMALL = new SphereGeometry(1, 10, 8);
const HEMI = new SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
const LIMB = new CylinderGeometry(1, 0.85, 1, 12, 1).translate(0, -0.5, 0);
const EAR = new ConeGeometry(1, 1, 14, 1, true).translate(0, 0.5, 0);
const WHISKER = new CylinderGeometry(0.0016, 0.003, 0.22, 4).translate(0, 0.11, 0);
const RING = new TorusGeometry(0.2, 0.03, 8, 28).rotateY(Math.PI / 2);
/**
 * A wing blade: a flat armour vane from its root at x = 0 to its tip at x = −1, tapering, with a chisel tip swept
 * to the trailing side (−z) and a bevelled ridge along its top, so it reads as machined plate, not a feather.
 */
export const BLADE = (() => {
  const g = new BoxGeometry(1, 1, 1, 6, 1, 2).translate(-0.5, 0, 0);
  const p = g.attributes.position!;
  for (let i = 0; i < p.count; i++) {
    const t = -p.getX(i); // 0 root → 1 tip
    let z = p.getZ(i) * (1 - 0.4 * t);
    // Chisel: the leading edge (+z) sweeps back to meet the trailing edge at the tip.
    if (t > 0.7 && z > 0) z *= 1 - ((t - 0.7) / 0.3) * 0.95;
    p.setZ(i, z - 0.12 * t * t);
    // Ridge: the centre line stands proud of the edges on top.
    if (p.getY(i) > 0 && Math.abs(p.getZ(i)) < 0.01) p.setY(i, p.getY(i) * 1.8);
  }
  g.computeVertexNormals();
  return g;
})();
/** A unit box (seams, panel lines). */
const BOX = new BoxGeometry(1, 1, 1);
/** A joint hub: a short drum on the y axis. */
export const HUB = new CylinderGeometry(1, 1, 1, 14, 1);
/** A thruster bell: open at −x, narrow at the root. */
const NOZZLE = new CylinderGeometry(0.6, 1, 1, 14, 1, true).rotateZ(-Math.PI / 2).translate(-0.5, 0, 0);

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _v = new Vector3();
const _s = new Vector3();
const _hip = new Vector3();
const _white = new Color(0xffffff);

/** Collects primitives per material, each tied to one bone, and merges them into skinned meshes. */
class SkinBuilder {
  readonly bones: Bone[] = [];
  private parts = new Map<Material, { geo: BufferGeometry; bone: number }[]>();

  bone(parent: Bone | null, x = 0, y = 0, z = 0): Bone {
    const b = new Bone();
    b.position.set(x, y, z);
    parent?.add(b);
    this.bones.push(b);
    return b;
  }

  /** A primitive at (x, y, z) in `bone`'s frame, scaled (sx, sy, sz) and turned by (rx, ry, rz). */
  part(
    g: BufferGeometry,
    mat: Material,
    bone: Bone,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy = sx,
    sz = sx,
    rx = 0,
    ry = 0,
    rz = 0,
  ): void {
    const geo = g.clone();
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    geo.applyMatrix4(_m.compose(_v.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)));
    const list = this.parts.get(mat) ?? [];
    list.push({ geo, bone: this.bones.indexOf(bone) });
    this.parts.set(mat, list);
  }

  /** Bakes every part into the bind pose (the bones as built) and returns one skinned mesh per material. */
  build(root: Bone): { meshes: SkinnedMesh[]; skeleton: Skeleton } {
    root.updateMatrixWorld(true);
    const skeleton = new Skeleton(this.bones);
    const meshes: SkinnedMesh[] = [];
    for (const [mat, list] of this.parts) {
      const geos = list.map(({ geo, bone }) => {
        geo.applyMatrix4(this.bones[bone]!.matrixWorld);
        const n = geo.attributes.position!.count;
        const idx = new Uint16Array(n * 4);
        const wt = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
          idx[i * 4] = bone;
          wt[i * 4] = 1;
        }
        geo.setAttribute('skinIndex', new Uint16BufferAttribute(idx, 4));
        geo.setAttribute('skinWeight', new Float32BufferAttribute(wt, 4));
        return geo;
      });
      const merged = mergeGeometries(geos);
      for (const g of geos) g.dispose();
      const mesh = new SkinnedMesh(merged, mat);
      // Bounds are the bind pose; wings and leaps reach well past them.
      mesh.frustumCulled = false;
      meshes.push(mesh);
    }
    return { meshes, skeleton };
  }
}

/** Options: `city` drops what is under a pixel at rooftop size (whiskers, toes, catchlights) and casts no shadow. */
export interface CatOptions {
  city?: boolean;
}

interface Leg {
  upper: Bone;
  lower: Bone;
  paw: Bone;
  /** Hip / shoulder joint in its parent's frame. */
  front: boolean;
  side: number;
  a: number;
  b: number;
}

interface Wing {
  shoulder: Bone;
  elbow: Bone;
  wrist: Bone;
  primaries: Bone[];
  secondaries: Bone[];
  side: number;
}

export class Cat3D {
  readonly root = new Group();
  // Fur: a velvet sheen at grazing angles, so the coat reads as fur in close-ups rather than plastic.
  readonly fur = soft(0x888888, 0.85, 0.9);
  readonly belly = soft(0xeeeeee, 0.85, 0.9);
  readonly mark = soft(0x666666, 0.85, 0.9);
  readonly eye = new MeshStandardNodeMaterial({ roughness: 0.12, metalness: 0 });
  /** Wing armour: brushed alloy plates. */
  readonly plate = hard(0x9aa3b0, 0.28, 0.9);
  /** Wing frame: dark struts, hubs and thrusters. */
  readonly frame = hard(0x2a2f38, 0.42, 0.7);
  /** Wing energy: the seams, hub rings and thruster cores, in the coat's accent. */
  readonly energy = glow(0xffc98a, 0);
  private dark = new MeshStandardNodeMaterial({ roughness: 0.3, color: 0x07080a });
  private pink = soft(0xe58a9a, 0.6, 0.4);
  private shine = glow(0xffffff, 1.2);
  private whiskerMat = new MeshStandardNodeMaterial({ roughness: 0.5, color: 0xf4f1e8 });
  private collarMat = new MeshStandardNodeMaterial({ roughness: 0.5, color: 0xd8423c });
  private bellMat = new MeshStandardNodeMaterial({ roughness: 0.25, metalness: 0.9, color: 0xf2c45a });

  private body: Bone;
  private pelvis: Bone;
  private chest: Bone;
  private neck: Bone;
  private head: Bone;
  private jaw: Bone;
  private ears: Bone[] = [];
  private eyes: Bone[] = [];
  private pupils: Bone[] = [];
  private lids: [Bone, Bone][] = [];
  private legs: Leg[] = [];
  private tail: Bone[] = [];
  private wings: Wing[] = [];
  private collar: Bone;
  private meshes: SkinnedMesh[] = [];
  private collarMeshes: SkinnedMesh[] = [];
  private wingMeshes: SkinnedMesh[] = [];

  private blend = new Blend<keyof Targets>(BASE);
  private blinker = new Blinker();
  private current: CatPose = 'idle';
  /** Seconds in the current pose (acts animate over it). */
  private poseT = 0;
  private time = Math.random() * 10;
  private phase = 0;
  private flapPhase = 0;
  /** Owner overrides on top of the pose (a flight's phases), re-applied each frame until cleared. */
  private over: Partial<Targets> = {};
  /** A look (yaw, pitch) the head turns to, by weight (the pointer, a butterfly). */
  private look = { yaw: 0, pitch: 0, w: 0 };
  /** Springs: a squash (pet, landing), ear twitches, a tail flick, a mew. */
  private squashV = 0;
  private squashX = 0;
  private earKick = [0, 0];
  private flick = 0;
  private mew = 0;
  private nextEar = 3 + Math.random() * 4;
  /** Body pitch set by the owner (flight: nose up rising, down falling). */
  pitch = 0;
  /** Seconds the hearts have been shown on its eyes after a pet (a happy squint). */
  private happy = 0;

  constructor(opts: CatOptions = {}) {
    const city = !!opts.city;
    const B = new SkinBuilder();
    const { fur, belly, mark, eye, dark, pink, shine } = this;
    this.body = B.bone(null);
    this.pelvis = B.bone(this.body, -0.2, 0.42, 0);
    const P = this.pelvis;
    /**
     * Tabby stripes on a body ellipsoid (centre cx, cy; radii rx, ry, rz): thin slices of the hull lifted so only a
     * band over the back shows through the fur (never flush with it, so they don't fight it).
     */
    const marks = (bone: Bone, cx: number, cy: number, rx: number, ry: number, rz: number, stripes: number[]) => {
      for (const dx of stripes) {
        const k = Math.sqrt(1 - (dx / rx) ** 2) * 0.985;
        B.part(BALL, mark, bone, cx + dx, cy + 0.024, 0, 0.026, ry * k, rz * k);
      }
    };
    // Rear half: rump, haunches, belly, the saddle and stripes; a bridge to the chest so the back runs smooth.
    B.part(BALL, fur, P, 0.02, 0, 0, 0.3, 0.225, 0.215);
    B.part(BALL, fur, P, 0.2, 0.012, 0, 0.22, 0.228, 0.219);
    for (const s of [1, -1]) B.part(BALL, fur, P, -0.03, -0.06, 0.115 * s, 0.17, 0.19, 0.1);
    B.part(BALL, belly, P, 0.08, -0.1, 0, 0.24, 0.12, 0.15);
    marks(P, 0.02, 0, 0.3, 0.225, 0.215, [-0.17, -0.08, 0.02]);
    marks(P, 0.2, 0.012, 0.2, 0.226, 0.212, [0.08]);

    this.chest = B.bone(P, 0.36, 0.03, 0);
    const C = this.chest;
    B.part(BALL, fur, C, 0.02, 0.01, 0, 0.3, 0.235, 0.215);
    B.part(BALL, belly, C, 0.04, -0.11, 0, 0.24, 0.13, 0.155);
    B.part(BALL, belly, C, 0.24, -0.02, 0, 0.13, 0.17, 0.15);
    marks(C, 0.02, 0.01, 0.3, 0.235, 0.215, [0.0, 0.1]);

    // Neck → head.
    this.neck = B.bone(C, 0.26, 0.1, 0);
    const N = this.neck;
    B.part(BALL, fur, N, 0.02, 0.02, 0, 0.13, 0.15, 0.14);
    B.part(BALL, belly, N, 0.07, -0.05, 0, 0.1, 0.12, 0.12);
    this.collar = B.bone(N, 0.02, 0.0, 0);
    this.head = B.bone(N, 0.1, 0.12, 0);
    const H = this.head;
    // Cranium (a touch wide), cheek ruffs, the muzzle's whisker pads, a chin, the nose and forehead stripes.
    B.part(BALL, fur, H, 0, 0, 0, 0.23, 0.2, 0.225);
    for (const s of [1, -1]) {
      B.part(BALL, fur, H, 0.03, -0.065, 0.12 * s, 0.12, 0.095, 0.1);
      B.part(BALL, fur, H, -0.02, -0.09, 0.15 * s, 0.07, 0.06, 0.06, 0, 0, 0.6);
      B.part(BALL, belly, H, 0.185, -0.07, 0.042 * s, 0.07, 0.058, 0.062);
    }
    B.part(BALL, belly, H, 0.12, -0.085, 0, 0.1, 0.06, 0.1);
    B.part(BALL, pink, H, 0.245, -0.03, 0, 0.022, 0.017, 0.028);
    for (const s of [1, -1]) B.part(SMALL, pink, H, 0.24, -0.022, 0.014 * s, 0.016, 0.015, 0.016);
    B.part(SMALL, dark, H, 0.248, -0.062, 0, 0.004, 0.02, 0.004);
    B.part(BALL, dark, H, 0.17, -0.1, 0, 0.065, 0.025, 0.05);
    B.part(BALL, mark, H, -0.01, 0.15, 0, 0.13, 0.05, 0.03);
    for (const s of [1, -1]) B.part(BALL, mark, H, 0.0, 0.14, 0.05 * s, 0.11, 0.04, 0.025, 0.35 * s, 0, 0);
    // Jaw: a lower lip, the mouth's dark and a tongue, hidden in the muzzle until it opens.
    this.jaw = B.bone(H, 0.1, -0.1, 0);
    B.part(BALL, belly, this.jaw, 0.06, -0.015, 0, 0.075, 0.03, 0.06);
    B.part(BALL, dark, this.jaw, 0.05, 0.005, 0, 0.065, 0.02, 0.048);
    B.part(BALL, pink, this.jaw, 0.06, 0.012, 0, 0.045, 0.012, 0.032);
    for (const s of [1, -1]) {
      // Ears: cupped cones, a pink inside and a pale tuft.
      const ear = B.bone(H, 0.0, 0.14, 0.115 * s);
      B.part(EAR, fur, ear, 0, 0, 0, 0.09, 0.19, 0.06);
      B.part(BALL, fur, ear, 0, 0.02, 0, 0.085, 0.04, 0.055);
      B.part(EAR, pink, ear, 0.022, 0.012, 0, 0.06, 0.14, 0.025);
      B.part(SMALL, belly, ear, 0.03, 0.05, 0, 0.022, 0.04, 0.012);
      this.ears.push(ear);
      // Eyes: a glossy iris, a pupil bone that narrows, two lids that close, two catchlights.
      const e = B.bone(H, 0.17, 0.03, 0.095 * s);
      e.rotation.y = -0.45 * s;
      B.part(BALL, eye, e, 0, 0, 0, 0.042, 0.05, 0.032);
      const pupil = B.bone(e, 0.024, 0, 0);
      B.part(BALL, dark, pupil, 0, 0, 0, 1, 1, 1);
      if (!city) {
        B.part(SMALL, shine, e, 0.036, 0.02, -0.008 * s, 0.009);
        B.part(SMALL, shine, e, 0.036, -0.017, 0.01 * s, 0.004);
      }
      const up = B.bone(e);
      B.part(HEMI, fur, up, -0.002, 0, 0, 0.047, 0.056, 0.038);
      const low = B.bone(e);
      B.part(HEMI, fur, low, -0.002, 0, 0, 0.046, 0.054, 0.037, Math.PI, 0, 0);
      this.eyes.push(e);
      this.pupils.push(pupil);
      this.lids.push([up, low]);
      // Whiskers: three a side from the pads, and two over each eye.
      if (!city) {
        for (let k = 0; k < 3; k++)
          B.part(WHISKER, this.whiskerMat, H, 0.19, -0.06 - k * 0.013, 0.07 * s, 1, 1, 1, s * (1.35 + k * 0.12), 0, -0.1 - k * 0.08);
        for (let k = 0; k < 2; k++) B.part(WHISKER, this.whiskerMat, H, 0.17, 0.08, (0.07 + k * 0.02) * s, 0.6, 0.6, 0.6, s * 0.7, 0, -0.5);
      }
    }

    // Legs: shoulder / hip → elbow / knee → paw, a pale sock and (close up) three toes.
    const leg = (parent: Bone, x: number, y: number, z: number, front: boolean, side: number) => {
      const a = front ? 0.18 : 0.17;
      const b = front ? 0.17 : 0.18;
      const upper = B.bone(parent, x, y, z);
      B.part(BALL, fur, upper, 0, 0, 0, front ? 0.085 : 0.1, 0.1, front ? 0.075 : 0.08);
      B.part(LIMB, fur, upper, 0, 0, 0, front ? 0.068 : 0.075, a, front ? 0.068 : 0.072);
      const lower = B.bone(upper, 0, -a, 0);
      B.part(BALL, fur, lower, 0, 0, 0, 0.06);
      B.part(LIMB, fur, lower, 0, 0, 0, 0.055, b, 0.055);
      const paw = B.bone(lower, 0, -b, 0);
      B.part(BALL, belly, paw, 0.02, -0.018, 0, 0.068, 0.044, 0.062);
      if (!city) for (const tz of [-0.03, 0, 0.03]) B.part(SMALL, belly, paw, 0.072, -0.03, tz, 0.024, 0.022, 0.02);
      this.legs.push({ upper, lower, paw, front, side, a, b });
    };
    for (const s of [1, -1]) leg(C, 0.14, -0.06, 0.105 * s, true, s);
    for (const s of [1, -1]) leg(P, -0.03, -0.06, 0.115 * s, false, s);

    // Tail: nine bones, tapering, the last two in the markings' colour; it rests pointing back (−x).
    let parent = B.bone(P, -0.27, 0.06, 0);
    this.tail.push(parent);
    for (let i = 0; i < 9; i++) {
      const r = 0.05 - i * 0.0022;
      // Each segment overlaps the next, with a ball at the joint, so the tail bends as one smooth rope.
      B.part(BALL, i >= 7 ? mark : fur, parent, -0.0525, 0, 0, 0.095, r, r);
      B.part(SMALL, i >= 7 ? mark : fur, parent, 0, 0, 0, r * 0.97);
      if (i === 8) B.part(BALL, mark, parent, -0.12, 0, 0, 0.04, r * 0.9, r * 0.9);
      if (i < 8) {
        parent = B.bone(parent, -0.105, 0, 0);
        this.tail.push(parent);
      }
    }

    // Wings: big mechanical ones. Shoulder → elbow → wrist on the shoulder blades, spanning out (±z): alloy struts
    // between joint hubs (each with a glowing ring), a thruster under the wrist, and armoured blades sweeping back
    // (−x): a row of short covert plates over the arm, six secondaries and seven long primaries, each with an
    // energy seam along its trailing edge.
    const ARM = 0.2;
    for (const s of [1, -1]) {
      const shoulder = B.bone(C, -0.05, 0.19, 0.08 * s);
      const elbow = B.bone(shoulder, 0, 0, ARM * s);
      const wrist = B.bone(elbow, 0, 0, ARM * s);
      for (const [bone, len, r] of [
        [shoulder, ARM, 0.022],
        [elbow, ARM, 0.018],
        [wrist, 0.1, 0.014],
      ] as const) {
        // Hub at the joint, strut out along ±z, a leading-edge fairing over it.
        B.part(HUB, this.frame, bone, 0, 0, 0, r * 1.7, r * 2.4, r * 1.7);
        if (!city) B.part(HUB, this.energy, bone, 0, 0, 0, r * 1.25, r * 2.6, r * 1.25);
        B.part(LIMB, this.frame, bone, 0, 0, 0, r, len, r, (-Math.PI / 2) * s);
        B.part(BLADE, this.plate, bone, 0.025, 0.008, 0, len * 1.05, 0.02, 0.06, 0, (Math.PI / 2) * s, 0);
      }
      // Thruster under the wrist, pointing back.
      B.part(NOZZLE, this.frame, wrist, 0.03, -0.03, 0.05 * s, 0.09, 0.03, 0.03);
      B.part(SMALL, this.energy, wrist, -0.055, -0.03, 0.05 * s, 0.012, 0.02, 0.02);
      // Coverts: short plates overlapping along the arm.
      for (let k = 0; k < 6; k++) {
        const bone = k < 3 ? shoulder : elbow;
        const z = (0.03 + (k % 3) * 0.06) * s;
        B.part(BLADE, this.plate, bone, -0.01, 0.016, z, 0.14, 0.012, 0.06, 0, s * 0.1, 0);
      }
      const secondaries: Bone[] = [];
      for (let k = 0; k < 6; k++) {
        const f = B.bone(elbow, 0, -0.004 - (k % 2) * 0.004, (0.01 + k * 0.036) * s);
        const len = 0.34 + k * 0.012;
        B.part(BLADE, this.plate, f, 0, 0, 0, len, 0.012, 0.1);
        B.part(BOX, this.energy, f, -len * 0.5, 0, -0.047, len * 0.8, 0.014, 0.006);
        secondaries.push(f);
      }
      const primaries: Bone[] = [];
      for (let k = 0; k < 7; k++) {
        const f = B.bone(wrist, 0, -0.006 - (k % 2) * 0.004, (0.0 + k * 0.02) * s);
        const len = 0.4 + k * 0.045 - (k === 6 ? 0.06 : 0);
        B.part(BLADE, this.plate, f, 0, 0, 0, len, 0.012, 0.11);
        B.part(BOX, this.energy, f, -len * 0.55, 0, -0.052, len * 0.75, 0.014, 0.006);
        if (!city) B.part(BOX, this.frame, f, -len * 0.3, 0.007, 0.01, len * 0.4, 0.004, 0.01);
        primaries.push(f);
      }
      this.wings.push({ shoulder, elbow, wrist, primaries, secondaries, side: s });
    }

    // Collar and bell (shown once the cat is someone's).
    B.part(RING, this.collarMat, this.collar, 0, 0, 0, 0.62, 0.62, 0.62, 0, 0, -0.5);
    B.part(BALL, this.bellMat, this.collar, 0.13, -0.08, 0, 0.035);

    this.root.add(this.body);
    const { meshes, skeleton } = B.build(this.body);
    for (const mesh of meshes) {
      mesh.castShadow = !city;
      mesh.bind(skeleton);
      this.root.add(mesh);
      if (mesh.material === this.collarMat || mesh.material === this.bellMat) this.collarMeshes.push(mesh);
      if (mesh.material === this.plate || mesh.material === this.frame || mesh.material === this.energy) this.wingMeshes.push(mesh);
    }
    this.meshes = meshes;
    this.collared = false;
    this.blinker.auto = true;
    this.pose('idle');
    this.blend.snap();
    this.update(0);
  }

  /** Colours a coat; `glow` lights the eyes (lamp eyes in the dark). `tip` colours the wings' energy seams. */
  paint(c: { fur: string; belly: string; mark: string; eye?: string; tip?: string }, glow = 0): void {
    for (const [m, col] of [
      [this.fur, c.fur],
      [this.belly, c.belly],
      [this.mark, c.mark],
    ] as const) {
      m.color.set(col);
      m.sheenColor.set(col).lerp(_white, 0.45);
    }
    const eye = new Color(c.eye ?? (glow > 0 ? '#ffe27a' : '#c9e86a'));
    this.eye.color.copy(eye);
    this.eye.emissive.copy(eye);
    this.eye.emissiveIntensity = glow;
    // Wings: bright alloy tinted a little by the coat (gunmetal on a shadow coat); energy in the coat's accent.
    const dusk = glow > 1;
    this.plate.color.set(dusk ? '#4a4f5e' : '#9aa3b0').lerp(new Color(c.fur), 0.1);
    const tip = new Color(c.tip ?? (dusk ? '#8f7cff' : '#ffc98a'));
    this.energy.color.copy(tip);
    this.energy.emissive.copy(tip);
  }

  paintCoat(coat: Coat): void {
    // In the light, eyes are green-gold on every coat (a dark coat's bright eye colour reads the same).
    this.paint({ fur: coat.fur, belly: coat.belly, mark: coat.mark, eye: coat.eye ?? '#b8d65a', tip: WING_TIPS[coat.id] }, 0.15);
  }

  set collared(on: boolean) {
    for (const m of this.collarMeshes) m.visible = on;
  }

  get collared(): boolean {
    return !!this.collarMeshes[0]?.visible;
  }

  /** The wings (on by default): "The Stray" hides them until the Old Warden gives them. */
  set winged(on: boolean) {
    for (const m of this.wingMeshes) m.visible = on;
  }

  get winged(): boolean {
    return !!this.wingMeshes[0]?.visible;
  }

  get posed(): CatPose {
    return this.current;
  }

  pose(p: CatPose): void {
    if (p !== this.current) this.poseT = 0;
    this.current = p;
    this.blend.to(POSES[p], BASE);
  }

  /** Owner overrides layered over the pose until replaced (`{}` clears them). */
  set(t: Partial<Targets>): void {
    // Back to the pose's own goals first, so a value the last override named does not linger.
    if (t !== this.over) this.blend.to(POSES[this.current], BASE);
    this.over = t;
  }

  /** Turns the head toward (yaw, pitch) in the cat's frame, by `w` (0 lets the pose lead). */
  lookAt(yaw: number, pitch: number, w?: number): void {
    this.look.yaw = yaw;
    this.look.pitch = pitch;
    if (w !== undefined) this.look.w = w;
  }

  /** How much the look leads the head (eased by the owner). */
  set lookWeight(w: number) {
    this.look.w = w;
  }

  /** A blink: `len` s to close and open, `hold` s shut between (a slow blink holds). */
  blink(len = 0.18, hold = 0): void {
    this.blinker.start(len, hold);
  }

  /** A squash and stretch (a pet, a landing); `k` its size. */
  squish(k = 1): void {
    this.squashV -= 7 * k;
  }

  /** An ear flick (0 its left, 1 its right). */
  twitch(side: 0 | 1): void {
    this.earKick[side] = 1;
  }

  /** A tail flick. */
  flickTail(): void {
    this.flick = 1;
  }

  /** A mew: the mouth opens and closes. */
  meow(): void {
    this.mew = 1;
  }

  /** Eyes squeezed happy for a moment (after a pet). */
  beam(s = 1.2): void {
    this.happy = s;
  }

  /** Draws (or not) as one: the skinned meshes hold no geometry of their own to cull. */
  set visible(on: boolean) {
    this.root.visible = on;
  }

  /** The head's world position (for screen pins), into `out`. */
  headAt<T extends { setFromMatrixPosition(m: Matrix4): T }>(out: T): T {
    this.head.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(this.head.matrixWorld);
  }

  update(dt: number): void {
    this.time += dt;
    this.poseT += dt;
    const t = this.time;
    const T = this.poseT;
    this.blend.to(this.over);
    this.blend.step(dt);
    const n = this.blend.v;

    // ── Acts layered over time ──
    let headYaw = n.headYaw;
    let headPitch = n.headPitch;
    let headTilt = n.headTilt;
    let jaw = n.jaw + Math.sin(t * 14) * 0.18 * n.munch;
    let lid = n.lid;
    let groomLift = 0;
    let bowK = n.bow;
    let wiggle = 0;
    switch (this.current) {
      case 'idle':
      case 'trust':
      case 'proud':
        headYaw += n.headYaw * (Math.sin(t * 0.5) * 0.6 - 0.75);
        break;
      case 'look': {
        // Looks one way, then the other, with a pause between (and a little tilt at what it found).
        const k = Math.sin(T * 1.05);
        headYaw = Math.sign(k) * Math.min(1, Math.abs(k) * 1.6) * 0.85;
        headTilt = Math.sin(T * 0.7) * 0.18;
        break;
      }
      case 'groom': {
        // Licks the paw (strokes), then wipes it over the face and ear.
        const stroke = Math.sin(T * 7) * 0.5 + 0.5;
        groomLift = stroke;
        jaw = 0.25 + stroke * 0.2;
        headPitch = -0.2 - stroke * 0.12 + (T % 3.4 > 2.2 ? 0.35 : 0);
        headTilt = 0.25 + (T % 3.4 > 2.2 ? 0.25 : 0);
        break;
      }
      case 'yawn': {
        // Opens wide (up to 0.7 s), holds, closes; then a little shake of the head.
        const open = T < 0.7 ? T / 0.7 : T < 1.2 ? 1 : Math.max(0, 1 - (T - 1.2) / 0.4);
        jaw = open * open * (3 - 2 * open);
        headPitch = 0.1 + 0.35 * jaw;
        if (T > 1.6) headYaw = Math.sin((T - 1.6) * 30) * 0.12 * Math.max(0, 1 - (T - 1.6) * 3);
        break;
      }
      case 'stretch': {
        // Into a long bow and out again.
        bowK = n.bow * Math.min(1, Math.sin(Math.min(1, T / 2.1) * Math.PI) * 1.6);
        jaw = Math.max(0, Math.sin((T - 0.4) * 2.4)) * 0.35;
        break;
      }
      case 'watch':
        // A butt wiggle before the pounce.
        if (T > 1.6) wiggle = Math.sin(T * 24) * 0.12;
        break;
      case 'sleep':
        headYaw = 0.5;
        break;
      default:
        break;
    }
    // Pointer / butterfly look.
    const lw = this.look.w;
    if (lw > 0) {
      headYaw += (this.look.yaw - headYaw) * lw;
      headPitch += (this.look.pitch - headPitch) * lw;
    }

    // Life: blinks, the odd ear flick, a mew.
    lid *= this.blinker.lid(dt);
    if (this.happy > 0) {
      this.happy -= dt;
      lid = Math.min(lid, 0.15);
    }
    if ((this.nextEar -= dt) <= 0) {
      this.nextEar = 3 + Math.random() * 6;
      this.earKick[Math.random() < 0.5 ? 0 : 1] = n.curl > 0.5 ? 0.6 : 1;
    }
    if (this.mew > 0) {
      this.mew = Math.max(0, this.mew - dt * 2.6);
      jaw = Math.max(jaw, Math.sin(this.mew * Math.PI) * 0.55);
    }

    // ── Squash spring (pets, landings) ──
    this.squashV += (-this.squashX * 180 - this.squashV * 14) * dt;
    this.squashX += this.squashV * dt;
    const sq = Math.max(-0.35, Math.min(0.35, this.squashX * 0.06));
    this.body.scale.set(1 - sq * 0.6, 1 + sq, 1 - sq * 0.6);

    // ── Spine ──
    const walk = Math.min(1, n.stride);
    this.phase += dt * n.stride * Math.PI * 2;
    const breathRate = n.curl > 0.5 ? 1.3 : 2.4;
    const breath = Math.sin(t * breathRate) * (0.006 + n.curl * 0.008);
    const sit = n.sit;
    const low = Math.max(0, n.crouch);
    const tip = Math.max(0, -n.crouch);
    const py = 0.42 - low * 0.19 - sit * 0.2 + tip * 0.04 + bowK * 0.03 + Math.abs(Math.sin(this.phase)) * 0.014 * walk;
    const pPitch = sit * 0.66 - bowK * 0.42 + n.stretch * 0.05 + this.pitch;
    const cPitch = -sit * 0.52 - bowK * 0.12 + n.curl * 0.1 - low * 0.05;
    this.pelvis.position.set(-0.2 + sit * 0.05, py + breath * 0.3, 0);
    this.pelvis.rotation.set(wiggle * 0.4, wiggle, pPitch);
    this.chest.rotation.set(0, n.curl * 0.55, cPitch);
    this.chest.scale.set(1, 1 + breath, 1 + breath);
    // Stretched in a leap.
    this.chest.position.x = 0.36 + n.stretch * 0.06 + bowK * 0.04;

    // Neck and head: the head stays near level whatever the spine does; it turns, tilts, pitches.
    const spine = pPitch + cPitch;
    const idleSway = (Math.sin(t * 0.37) * 0.05 + Math.sin(t * 0.91) * 0.03) * (1 - lw);
    this.neck.rotation.set(0, headYaw * 0.35 + n.curl * 0.6, headPitch * 0.4 - spine * 0.8 - n.curl * 0.6);
    this.head.rotation.set(headTilt + n.curl * 0.4, headYaw * 0.65 + idleSway + n.curl * 0.5, headPitch * 0.6 - spine * 0.15 + Math.sin(t * 14) * 0.04 * n.munch);
    this.jaw.rotation.z = -jaw * 0.6;

    // Ears: up and a little out; flattened back; flicks.
    for (let i = 0; i < 2; i++) {
      const ear = this.ears[i]!;
      const s = i === 0 ? 1 : -1;
      const kick = this.earKick[i]!;
      this.earKick[i] = Math.max(0, kick - dt * 5);
      const flickA = Math.sin(kick * Math.PI) * 0.5;
      ear.rotation.set(s * (0.3 + n.earBack * 0.9 + flickA), s * -n.earBack * 0.4, -0.12 - n.earBack * 0.5 - flickA * 0.4);
    }

    // Eyes: size, pupils, lids.
    for (let i = 0; i < 2; i++) {
      this.eyes[i]!.scale.setScalar(n.eye);
      const p = this.pupils[i]!;
      p.scale.set(0.012 * (0.4 + n.pupil * 0.9), 0.04, 0.012 * (0.4 + n.pupil * 1.6));
      const [up, lo] = this.lids[i]!;
      const open = Math.max(0, Math.min(1, lid));
      up.rotation.z = -0.1 + 1.62 * open;
      lo.rotation.z = -(-0.1 + 1.62 * Math.sqrt(open));
    }

    // ── Legs: two-bone IK in the cat's side plane; feet planted, or free in the air ──
    this.body.updateMatrix();
    this.pelvis.updateMatrix();
    this.chest.updateMatrix();
    const rootPitch = 0;
    for (let i = 0; i < 4; i++) {
      const L = this.legs[i]!;
      const parentPitch = rootPitch + pPitch + (L.front ? cPitch : 0);
      // The joint in the cat's frame.
      _hip.copy(L.upper.position).applyMatrix4(this.pelvis.matrix);
      if (L.front) _hip.copy(L.upper.position).applyMatrix4(this.chest.matrix).applyMatrix4(this.pelvis.matrix);
      _hip.applyMatrix4(this.body.matrix);
      // Where the foot goes.
      const left = L.side > 0;
      let fx: number;
      let fy = PAW;
      if (L.front) fx = 0.32 - sit * 0.13 - n.tuck * 0.02 + bowK * 0.3 + low * 0.02;
      else fx = -0.22 + sit * 0.17 + n.tuck * 0.1 - bowK * 0.02;
      if (n.tuck > 0) fy = n.tuck * (L.front ? 0.05 : 0.05);
      // Walk: lateral sequence (LH, LF, RH, RF), stance sweeps back, swing lifts forward.
      if (walk > 0) {
        const off = (L.front ? 0.25 : 0) + (left ? 0 : 0.5);
        const p = (((this.phase / (Math.PI * 2) + off) % 1) + 1) % 1;
        const A = STRIDE / 2;
        let dx: number;
        let dy = 0;
        if (p < 0.7) dx = A * (1 - (2 * p) / 0.7);
        else {
          const q = (p - 0.7) / 0.3;
          dx = A * (-1 + 2 * q * q * (3 - 2 * q));
          dy = Math.sin(Math.PI * q) * 0.07;
        }
        fx += dx * walk;
        fy += dy * walk;
      }
      // A raised forepaw (a freeze) and the grooming paw at the mouth.
      if (L.front && left && n.pawUp > 0) {
        fx += n.pawUp * 0.1;
        fy += n.pawUp * 0.15;
      }
      if (L.front && !left && n.groom > 0) {
        fx = fx + (0.42 - fx) * n.groom;
        fy = fy + (0.5 + groomLift * 0.08 - fy) * n.groom;
      }
      // Solve.
      const dxh = fx - _hip.x;
      const dyh = fy - _hip.y;
      const d = Math.max(Math.abs(L.a - L.b) + 0.01, Math.min(L.a + L.b - 0.002, Math.hypot(dxh, dyh)));
      const phi = Math.atan2(dyh, dxh);
      const alpha = Math.acos(Math.max(-1, Math.min(1, (L.a * L.a + d * d - L.b * L.b) / (2 * L.a * d))));
      // Front legs bend backward at the elbow, hind legs forward at the knee.
      const th1 = phi + (L.front ? -alpha : alpha);
      const kx = _hip.x + Math.cos(th1) * L.a;
      const ky = _hip.y + Math.sin(th1) * L.a;
      const th2 = Math.atan2(fy - ky, fx - kx);
      let up = th1 + Math.PI / 2 - parentPitch;
      let lo = th2 - th1;
      // In the air: front paws reach, hind legs trail.
      const air = n.air;
      if (air > 0) {
        const reach = n.stretch;
        const fu = L.front ? 0.9 + reach * 0.5 - pPitch : -0.9 - reach * 0.4 - pPitch;
        const fl = L.front ? -0.3 + reach * 0.2 : 0.6 - reach * 0.3;
        up += (fu - up) * air;
        lo += (fl - lo) * air;
      }
      // Tucked under (a loaf): folded flat whatever IK found.
      if (n.tuck > 0.01) {
        const tu = L.front ? 1.5 : -1.3;
        const tl = L.front ? -2.6 : 2.5;
        up += (tu - pPitch - up) * n.tuck;
        lo += (tl - lo) * n.tuck;
      }
      L.upper.rotation.z = up;
      L.lower.rotation.z = lo;
      // The paw stays flat on the ground (tilted on tiptoe, curled when lifted).
      const flat = -(parentPitch + up + lo);
      const curlPaw = (L.front && left ? n.pawUp : 0) * -0.9 + (L.front && !left ? n.groom * -1.2 : 0) + air * (L.front ? -0.5 : 0.6);
      L.paw.rotation.z = flat * (1 - air * 0.6) + curlPaw + tip * 0.5;
    }

    // ── Tail ──
    const up = n.tailUp;
    const wrap = n.tailWrap;
    this.flick = Math.max(0, this.flick - dt * 2.5);
    const flickA = Math.sin(this.flick * Math.PI * 2) * this.flick;
    for (let i = 0; i < this.tail.length; i++) {
      const seg = this.tail[i]!;
      const k = i / (this.tail.length - 1);
      // Up: the base lifts, the tip hooks over (a question mark). Down: a low curve that lifts at the end.
      let z: number;
      if (i === 0) z = (0.55 - up * 1.95 - pPitch * 0.6 + sit * 0.35) * (1 - wrap) + wrap * (0.5 - pPitch);
      else z = (-0.06 + up * (k > 0.7 ? 0.32 : 0.02)) * (1 - wrap) + wrap * (i === 1 ? -0.42 : 0.0);
      const swish = Math.sin(t * 2.2 - i * 0.65) * n.tailSwish * 0.22 * (0.4 + k);
      const tipFlick = k > 0.5 ? flickA * 0.6 : 0;
      // Wrapped: it curls sideways round the paws, lying on the ground.
      const y = wrap * (i === 0 ? 0.5 : i === 1 ? 0 : 0.36) + swish + tipFlick;
      seg.rotation.set(0, y, z);
    }

    // ── Wings ──
    const wing = Math.max(0, Math.min(1, n.wing));
    const flap = n.flap * wing;
    this.flapPhase += dt * (5.2 + n.flap * 1.5) * Math.PI * 2 * Math.min(1, flap * 3);
    let beat = Math.sin(this.flapPhase);
    if (this.current === 'wings') {
      // Two lazy beats a little after they open, then held.
      const k = T > 0.6 && T < 1.9 ? Math.sin((T - 0.6) * Math.PI * 1.55) : 0;
      beat = k;
    }
    const b = this.current === 'wings' ? beat * 0.9 : beat * flap;
    for (const w of this.wings) {
      const s = w.side;
      // Folded: the arm lies back along the spine, small; spread: out to the side, raised a little, beating.
      // Folded, it rolls down to hug the flank like a little cape.
      w.shoulder.scale.setScalar(0.5 + wing * 0.9);
      w.shoulder.rotation.set(s * (0.75 * (1 - wing) - wing * 0.3 - b * 0.75), -s * (1.45 * (1 - wing) + wing * 0.25), -0.15 * (1 - wing));
      w.elbow.rotation.set(-s * b * 0.3 * wing, s * (0.55 * (1 - wing)), 0);
      w.wrist.rotation.set(-s * Math.sin(this.flapPhase - 0.9) * flap * 0.35, -s * (0.35 * (1 - wing) - wing * 0.12), 0);
      // Blades: stacked along the arm when folded, fanned when spread (primaries from back to out).
      for (let k = 0; k < w.primaries.length; k++) {
        const f = k / (w.primaries.length - 1);
        const spread = 0.1 + f * 1.3;
        const folded = 1.2 + f * 0.06;
        w.primaries[k]!.rotation.set(0, s * (folded + (spread - folded) * wing), 0);
      }
      for (let k = 0; k < w.secondaries.length; k++) {
        const f = k / (w.secondaries.length - 1);
        w.secondaries[k]!.rotation.set(0, s * (-0.25 + f * 0.05 + (0.02 + f * 0.1 + 0.25 - f * 0.05) * wing), 0);
      }
    }
    // The seams power up as the wings open (and burn brighter in flight); a faint idle glow while folded.
    this.energy.emissiveIntensity = 0.08 + wing * (0.5 + flap * 0.7);
  }

  dispose(): void {
    for (const m of this.meshes) m.geometry.dispose();
    this.root.removeFromParent();
  }
}

/** The bait: a fish on a string, hanging from `length` above its nose (+y up), with a sway and a twitch. */
export class Fish3D {
  readonly root = new Group();
  private body = new Group();
  private time = 0;
  twitch = 0;

  constructor(length: number) {
    const m = (c: number, r = 0.35, metal = 0.2) => new MeshStandardNodeMaterial({ color: c, roughness: r, metalness: metal });
    // Tied by the tail, nose down.
    const string = new Mesh(new CylinderGeometry(0.004, 0.004, length, 4).translate(0, length / 2, 0), m(0xe9e4d4, 0.9, 0));
    string.position.y = 0.2;
    this.root.add(string, this.body);
    const b = new Mesh(BALL, m(0x9fd0e8));
    b.scale.set(0.05, 0.13, 0.035);
    const tail = new Mesh(new ConeGeometry(0.06, 0.08, 4).rotateZ(Math.PI), m(0x7fb6d2));
    tail.position.y = 0.16;
    tail.scale.z = 0.4;
    const eye = new Mesh(BALL, m(0x1d2a33, 0.3, 0));
    eye.position.set(0.02, -0.08, 0.026);
    eye.scale.setScalar(0.012);
    for (const mesh of [b, tail, eye]) mesh.castShadow = true;
    this.body.add(b, tail, eye);
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    this.root.rotation.z = Math.sin(t * 1.3) * 0.08 + Math.sin(t * 31) * 0.12 * this.twitch;
    this.body.rotation.y = Math.sin(t * 0.9) * 0.6;
  }
}

/** A butterfly for the cat to watch (three meshes, only while it is out): flutters round a point, then flies off. */
export class Butterfly3D {
  readonly root = new Group();
  private wings: Mesh[] = [];
  private t = 0;
  private away = -1;

  constructor(col: string) {
    const wingMat = new MeshStandardNodeMaterial({ color: col, roughness: 0.6, side: 2 });
    wingMat.emissive = new Color(col);
    wingMat.emissiveIntensity = 0.15;
    const body = new Mesh(SMALL, new MeshStandardNodeMaterial({ color: 0x3a2d1e, roughness: 0.7 }));
    body.scale.set(0.012, 0.012, 0.05);
    this.root.add(body);
    for (const s of [1, -1]) {
      const pivot = new Group();
      const w = new Mesh(SMALL, wingMat);
      w.scale.set(0.06, 0.004, 0.045);
      w.position.set(0.055 * s, 0, 0.01);
      pivot.add(w);
      this.root.add(pivot);
      this.wings.push(pivot as unknown as Mesh);
    }
  }

  /** Flies off (up and away). */
  leave(): void {
    if (this.away < 0) this.away = 0;
  }

  /** Flutter offset round its anchor (cat units), into `out`. */
  update(dt: number, out: Vector3): Vector3 {
    this.t += dt;
    const t = this.t;
    for (let i = 0; i < 2; i++) this.wings[i]!.rotation.z = (i === 0 ? 1 : -1) * (0.2 + Math.sin(t * 30) * 0.9);
    out.set(Math.sin(t * 1.3) * 0.35 + 0.45, 0.75 + Math.sin(t * 2.1) * 0.12, Math.cos(t * 0.9) * 0.3);
    if (this.away >= 0) {
      this.away += dt;
      out.x += this.away * 1.5;
      out.y += this.away * this.away * 2;
    }
    this.root.rotation.y = Math.sin(t * 0.7) * 1.2;
    return out;
  }

  get gone(): boolean {
    return this.away > 1.4;
  }
}
