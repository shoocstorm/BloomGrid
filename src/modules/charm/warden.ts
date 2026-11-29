import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Mesh,
  type Object3D,
} from 'three/webgpu';
import { glow, hard, part } from '@/modules/moments/actors/rig';
import { BLADE, HUB } from './cat3d';

/**
 * The Kingfisher, Halcyon's Old Warden (canon: `docs/lore/bible.md`, Part I): the bronze guardian of the drowned
 * city's harbour mouth, whose jointed metal wings are the ones the island's cat flies on ("The Stray"). Built from
 * the same blade and hub shapes as the cat's wings, so the gift reads as the same machine, scaled down.
 *
 * Local frame: it faces +z, feet at y = 0, about 2.3 tall and 5 across with its wings spread. `pose` sets the wings
 * (0 folded along its back, 1 spread) and a beat; `light` its eyes, seal and seams; `patina` turns the bronze to
 * a century of sea.
 */

const BOX = new BoxGeometry(1, 1, 1);
const BALL = new SphereGeometry(1, 28, 18);
const LIMB = new CylinderGeometry(1, 0.85, 1, 12, 1).translate(0, -0.5, 0);
/** `part` turned by (rx, ry, rz). */
function turned(g: BufferGeometry, m: Material, parent: Object3D, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx: number, ry: number, rz: number): Mesh {
  const mesh = part(g, m, parent, x, y, z, sx, sy, sz);
  mesh.rotation.set(rx, ry, rz);
  return mesh;
}

const BRONZE = new Color(0xb4874a);
const VERDIGRIS = new Color(0x4f8f7f);
const BLADE_BRONZE = new Color(0xd2a868);
const BLADE_VERDIGRIS = new Color(0x6aa294);
/** Kingfisher colours in enamel: a blue back, a copper breast. */
const ENAMEL = new Color(0x2a86b8);
const ENAMEL_SEA = new Color(0x3f7a78);
const COPPER = new Color(0xd0703a);
const COPPER_SEA = new Color(0x6f8a6a);
const RING = new TorusGeometry(1, 0.04, 6, 36);

interface Wing {
  pivot: Group;
  blades: Group[];
  side: number;
}

export class Warden {
  readonly root = new Group();
  /** The head (it lifts it when it wakes); `eyeAt` reads where its eye is. */
  readonly head = new Group();
  private bronze = hard(BRONZE, 0.32, 0.9);
  private blade = hard(BLADE_BRONZE, 0.28, 0.9);
  private dark = hard(0x2a2f38, 0.42, 0.7);
  private enamel = hard(ENAMEL, 0.22, 0.5);
  private copper = hard(COPPER, 0.3, 0.75);
  /** Eyes, the sun-disc seal on its breast, the seams of its blades: one light, as the cat's wings have. */
  readonly energy = glow(0x9ffff0, 0);
  private wings: Wing[] = [];
  private eye = new Group();

  constructor() {
    const R = this.root;
    const b = this.bronze;
    // Body: a sleek armoured torso leaning forward, blue enamel back, copper breast, banded like a machine.
    const torso = new Group();
    torso.position.set(0, 0.9, 0);
    torso.rotation.x = -0.55;
    R.add(torso);
    part(BALL, b, torso, 0, 0, 0, 0.4, 0.44, 0.92);
    part(BALL, this.enamel, torso, 0, 0.1, -0.06, 0.38, 0.38, 0.86);
    part(BALL, this.copper, torso, 0, -0.12, 0.2, 0.33, 0.33, 0.66);
    for (const zz of [-0.5, -0.1, 0.32]) {
      const k = Math.sqrt(1 - (zz / 0.95) ** 2);
      part(RING, this.dark, torso, 0, 0, zz, 0.42 * k, 0.46 * k, 1);
    }
    for (let k = 0; k < 4; k++) turned(BLADE, this.blade, torso, 0, 0.38 - k * 0.02, 0.3 - k * 0.25, 0.3, 0.025, 0.08, 0.3, Math.PI / 2, 0);
    // Meridian's sun-disc seal on the breast.
    const seal = part(new TorusGeometry(0.13, 0.025, 8, 32), this.energy, R, 0, 1.08, 0.5, 1);
    seal.rotation.x = -0.4;
    part(BALL, this.energy, R, 0, 1.08, 0.51, 0.05);
    // Head: blue cap, copper cheek, a long dark beak, eyes in hubs, a crest of three blades.
    this.head.position.set(0, 1.5, 0.4);
    R.add(this.head);
    part(BALL, this.enamel, this.head, 0, 0, 0, 0.3, 0.3, 0.42);
    part(BALL, this.copper, this.head, 0, -0.1, 0.06, 0.27, 0.18, 0.34);
    part(new ConeGeometry(0.1, 1.15, 14), this.dark, this.head, 0, -0.05, 0.9, 1).rotation.x = Math.PI / 2;
    for (const s of [1, -1]) {
      part(HUB, this.dark, this.head, 0.24 * s, 0.05, 0.14, 0.09, 0.05, 0.09).rotation.z = Math.PI / 2;
      part(BALL, this.energy, this.head, 0.27 * s, 0.05, 0.14, 0.05);
    }
    this.eye.position.set(0.28, 0.05, 0.14);
    this.head.add(this.eye);
    for (let k = 0; k < 3; k++) turned(BLADE, this.blade, this.head, 0, 0.22 - k * 0.06, -0.15 - k * 0.05, 0.55 - k * 0.1, 0.03, 0.12, 0.25 + k * 0.15, -Math.PI / 2, 0);
    // Tail: a fan of blades down and back.
    for (let k = -1; k <= 1; k++) turned(BLADE, this.blade, R, k * 0.1, 0.5, -0.6, 0.9, 0.03, 0.16, -0.6, -Math.PI / 2 + k * 0.18, 0);
    // Legs and claws gripping the plinth.
    for (const s of [1, -1]) {
      part(LIMB, this.dark, R, 0.18 * s, 0.45, 0.12, 0.05, 0.42, 0.05);
      part(BOX, this.dark, R, 0.18 * s, 0.03, 0.2, 0.14, 0.06, 0.26);
    }
    // Wings: a strut out to the side, hubs at the root and the wrist, eleven blades fanning back from it.
    for (const s of [1, -1]) {
      const pivot = new Group();
      pivot.position.set(0.4 * s, 1.08, -0.05);
      R.add(pivot);
      part(HUB, this.dark, pivot, 0, 0, 0, 0.12, 0.16, 0.12);
      part(HUB, this.energy, pivot, 0, 0, 0, 0.09, 0.17, 0.09);
      turned(LIMB, this.dark, pivot, 0, 0, 0, 0.05, 1.5, 0.05, 0, 0, (s * Math.PI) / 2);
      // The leading edge: a long blade along the arm.
      turned(BLADE, this.blade, pivot, 0, 0.04, 0.08, 1.6, 0.05, 0.16, 0, s > 0 ? Math.PI : 0, 0);
      part(HUB, this.dark, pivot, 1.5 * s, 0, 0, 0.08, 0.12, 0.08);
      const blades: Group[] = [];
      for (let k = 0; k < 11; k++) {
        const g = new Group();
        g.position.set((0.12 + k * 0.135) * s, -0.02 - (k % 2) * 0.02, 0);
        pivot.add(g);
        const len = 0.85 + k * 0.09 - (k === 10 ? 0.12 : 0);
        turned(BLADE, this.blade, g, 0, 0, 0, len, 0.035, 0.24, 0, -Math.PI / 2, 0);
        part(BOX, this.energy, g, 0.09, 0, -len * 0.55, 0.02, 0.04, len * 0.75);
        blades.push(g);
      }
      this.wings.push({ pivot, blades, side: s });
    }
    this.pose(0, 0);
  }

  /** Wings: `spread` 0 folded along the back, 1 open; `beat` (−1…1) lifts and drops them. */
  pose(spread: number, beat = 0): void {
    for (const w of this.wings) {
      const s = w.side;
      // Rz lifts the arm (applied first), Ry folds it back along the body.
      w.pivot.rotation.set(0, s * (Math.PI / 2) * 0.92 * (1 - spread), s * (0.12 + 0.3 * spread + beat * 0.35));
      w.blades.forEach((g, k) => {
        const f = k / (w.blades.length - 1);
        // Folded, the blades lie along the arm; spread, they fan out, the outer ones swinging wide.
        g.rotation.set(0, -s * (0.05 + f * 1.05) * spread - s * 0.05, 0);
      });
    }
  }

  /** Its wing blades (the arms stay): "The Stray" hides them as they fly off to the cat. */
  set bladesShown(on: boolean) {
    for (const w of this.wings) for (const g of w.blades) g.visible = on;
  }

  /** Eyes, seal and seams (0 dark … 1 awake). */
  light(k: number): void {
    this.energy.emissiveIntensity = k * 2.4;
  }

  /** A century under the sea: 0 polished bronze, 1 verdigris. */
  patina(k: number): void {
    this.bronze.color.copy(BRONZE).lerp(VERDIGRIS, k);
    this.enamel.color.copy(ENAMEL).lerp(ENAMEL_SEA, k);
    this.copper.color.copy(COPPER).lerp(COPPER_SEA, k);
    this.blade.color.copy(BLADE_BRONZE).lerp(BLADE_VERDIGRIS, k);
  }

  /** World positions of its blades (the gift flies from them). */
  bladesAt(out: Vector3[]): Vector3[] {
    let i = 0;
    for (const w of this.wings)
      for (const g of w.blades) {
        out[i] ??= new Vector3();
        g.getWorldPosition(out[i]!);
        i++;
      }
    out.length = i;
    return out;
  }

  eyeAt(out: Vector3): Vector3 {
    return this.eye.getWorldPosition(out);
  }

  get object(): Object3D {
    return this.root;
  }
}
