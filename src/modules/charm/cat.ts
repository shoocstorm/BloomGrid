import { Group, Vector3 } from 'three/webgpu';
import type { GameContext } from '@/game/context';
import { Building, Service } from '@/ecs/components';
import { placeBuilding } from '@/modules/construction/BuildingRenderer';
import { isRuined } from '@/sim/hazards';
import { h, setText } from '@/ui/dom';
import { icon } from '@/ui/icons';
import { CAT_NAMES, COATS } from './art';
import { Butterfly3D, Cat3D, STRIDE, type CatPose, type Targets } from './cat3d';

/**
 * The island's cat (D-175, lively in D-176, a pet in D-177, a winged 3D cat in the city since D-248): a small
 * character with a routine, not a sticker.
 *
 * It lives in the 3D city, on the rooftops (`Cat3D`, one skinned mesh per material, no shadow). Awake, it picks
 * something to do every few seconds: look about, flick an ear, groom a paw, yawn, stretch, pad about its roof, settle
 * into a loaf, show off its wings, watch a butterfly and pounce, or leap to a neighbouring roof: a crouch, the wings
 * spring open, a few beats up, a glide, a flare and a soft landing as they fold away. It turns to face you, and its
 * head follows the pointer when it comes near. A click pets it (hearts, a meow, a squash, a happy squint; a purr every
 * fifth pet, a gift every tenth). At night it sleeps curled up, with the odd ear twitch and tail flick.
 *
 * It is drawn at a readable size whatever the zoom (its scale follows the camera distance, like the 2D cat it
 * replaced), and an invisible button follows it on screen for the pointer, the keyboard and its speech bubble.
 *
 * A pet (D-177): it follows the view (flying roof to roof toward the screen's middle, or gliding down from the sky
 * when you have gone far), comes to you before it speaks, and talks in a bubble that rides above it (`talk`). Its
 * bond with the steward grows with pets (`BONDS`).
 */
export interface Spot {
  eid: number;
  x: number;
  y: number;
  z: number;
}

/** What the cat needs from the charms module: floating words / hearts, and its run of time. */
export interface CatHost {
  anchor(el: HTMLElement, x: number, y: number, z: number, life: number): void;
}

export type Act =
  | 'sit'
  | 'look'
  | 'twitchL'
  | 'twitchR'
  | 'groom'
  | 'yawn'
  | 'stretch'
  | 'walk'
  | 'loaf'
  | 'wings'
  | 'watch'
  | 'pounce'
  | 'flick'
  | 'stir';

/** Awake acts and how often each is picked. */
const AWAKE: [Act | 'leap' | 'butterfly', number][] = [
  ['sit', 2],
  ['look', 3],
  ['twitchL', 1],
  ['twitchR', 1],
  ['groom', 2],
  ['yawn', 1],
  ['stretch', 1.2],
  ['walk', 3.5],
  ['loaf', 1],
  ['wings', 0.9],
  ['butterfly', 0.9],
  ['leap', 1.6],
];
const ASLEEP: [Act, number][] = [
  ['sit', 3],
  ['twitchL', 1],
  ['twitchR', 1],
  ['flick', 1.5],
  ['stir', 0.5],
];
/** Seconds each act lasts (walks and loafs set their own). */
const LENGTH: Partial<Record<Act, number>> = {
  sit: 2.5,
  look: 3.2,
  twitchL: 0.7,
  twitchR: 0.7,
  groom: 3.4,
  yawn: 2.1,
  stretch: 2.1,
  wings: 2.6,
  watch: 2.6,
  pounce: 0.7,
  flick: 1,
  stir: 2.2,
};
/** The pose each act shows (awake; asleep, everything is curled up but `stir`). */
const POSE_OF: Record<Act, CatPose> = {
  sit: 'sit',
  look: 'look',
  twitchL: 'sit',
  twitchR: 'sit',
  groom: 'groom',
  yawn: 'yawn',
  stretch: 'stretch',
  walk: 'walk',
  loaf: 'loaf',
  wings: 'wings',
  watch: 'watch',
  pounce: 'pounce',
  flick: 'sleep',
  stir: 'loaf',
};
const MEWS = ['mrrp!', 'mew?', 'prrrt', 'meow!', 'mrow', '…mew'];
const BUTTERFLIES = ['#ffd45e', '#ff9ec4', '#9fd8ff', '#c7a6ff', '#ffffff'];
/** Beyond this camera distance the cat would dwarf the roofs: it hides. */
const CAT_FAR = 260;
/** Its height on screen at a middling zoom (px), and the cat's own height (cat units, to the ears). */
const CAT_PX = 40;
const CAT_H = 0.75;
/** Walk speed, in cat lengths per second (the legs match it through `STRIDE`). */
const WALK_SPEED = 0.5;
/** A leap reaches roofs this far (world units); farther, the cat flies off and glides down onto the new roof. */
const LEAP_REACH = 40;
/** Seconds of crouch (and wings opening) before a take-off, and of folding them after a landing. */
const PREP = 0.32;
const FOLD = 0.45;

/** The stray's shadow coat (D-178): it reads as a silhouette with lamp-bright eyes. */
export const STRAY = { fur: '#3a3f4a', belly: '#4b515d', mark: '#3a3f4a', eye: '#ffd75e', tip: '#8f7cff' };

/** A stray's visits (real seconds while the charms show): the first after founding, between visits, each visit. */
const STRAY_FIRST: [number, number] = [50, 80];
const STRAY_AWAY: [number, number] = [90, 160];
const STRAY_STAY: [number, number] = [25, 40];

/** How close the cat feels to the steward, by pets (D-177). */
export const BONDS = [
  { pets: 0, name: 'Shy' },
  { pets: 3, name: 'Friend' },
  { pets: 12, name: 'Buddy' },
  { pets: 30, name: 'Best friend' },
] as const;
export const bondOf = (pets: number): number => BONDS.reduce((b, l, i) => (pets >= l.pets ? i : b), 0);
/** Following: the cat moves when it sits farther than this share of the short screen side from the middle. */
const FOLLOW_AT = 0.3;

export interface TalkOptions {
  /** Seconds the bubble stays (real time). */
  ttl?: number;
  /** A button in the bubble ("Show me"). */
  action?: { label: string; run: () => void };
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(table: [T, number][]): T => {
  let r = Math.random() * table.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of table) if ((r -= w) <= 0) return v;
  return table[0]![0];
};
/** An angle wrapped into (−π, π]. */
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = (t: number) => t * t * (3 - 2 * t);

export interface SpotOptions {
  /** Tallest roof (world units). */
  maxH?: number;
  /** Only roofs within a leap of here. */
  near?: Spot | null;
  /** Any building's roof, not only homes' (the cat follows the view anywhere, D-177). */
  any?: boolean;
  /** Following: only roofs closer to the screen centre than this (px), the closest most likely. */
  toward?: number;
}

/** A small roof in view, nearer the screen middle more often (or within a leap of `near`). */
export function homeSpot(ctx: GameContext, exclude: number | null, opts: SpotOptions = {}): Spot | null {
  const { city, camera } = ctx;
  const { maxH = 18, near = null, any = false, toward } = opts;
  const ndc = _ndc;
  const cand: { eid: number; w: number }[] = [];
  const half = Math.min(innerWidth, innerHeight) / 2;
  for (const eid of city.buildingEntities()) {
    if (eid === exclude) continue;
    const def = city.buildingDef(eid);
    if ((!any && def.category !== 'residential') || def.landmark) continue;
    if (isRuined(city, eid) || (Service.condition[eid] ?? 1) < 0.5) continue;
    const cx = Building.x[eid]! + Building.w[eid]! / 2;
    const cz = Building.z[eid]! + Building.d[eid]! / 2;
    const d = near ? Math.hypot(cx - near.x, cz - near.z) : 0;
    if (near && (d > LEAP_REACH || d < 2)) continue;
    ndc.set(cx, city.grid.heightAt(cx, cz) + 3, cz).project(camera);
    if (ndc.z > 1 || Math.abs(ndc.x) > 0.75 || ndc.y > 0.55 || ndc.y < -0.7) continue;
    let w = near ? 1 / (4 + d) : 1.2 - Math.hypot(ndc.x, ndc.y) * 0.8;
    if (toward !== undefined) {
      const px = Math.hypot((ndc.x * innerWidth) / 2, (ndc.y * innerHeight) / 2);
      if (px > toward - 30) continue;
      w = 1 / (0.15 + px / half) ** 3;
    }
    cand.push({ eid, w });
    if (cand.length > 300) break;
  }
  for (let tries = 0; tries < 6 && cand.length; tries++) {
    let r = Math.random() * cand.reduce((s, c) => s + c.w, 0);
    const i = Math.max(
      0,
      cand.findIndex((c) => (r -= c.w) <= 0),
    );
    const { eid } = cand.splice(i, 1)[0]!;
    const rec = city.buildingRecord(eid);
    const p = placeBuilding(city.grid, city.buildingDef(eid), rec.x, rec.z, rec.rot);
    if (p.template.height > maxH) continue;
    const e = p.base.elements;
    return { eid, x: e[12]!, y: e[13]! + p.template.height, z: e[14]! };
  }
  return null;
}
const _ndc = new Vector3();
const _ray = new Vector3();

/** A flight: a leap between roofs, a glide down from the sky onto one, or a take-off out of sight. */
interface Flight {
  kind: 'leap' | 'arrive' | 'leave';
  from: Vector3;
  to: Vector3;
  /** Seconds since it began (the crouch first, then the air). */
  t: number;
  prep: number;
  dur: number;
  /** Arc height (world units). */
  h: number;
  spot: Spot | null;
}

/** Reused override objects (the flight's phases, a hover, none). */
const AIR: Partial<Targets> = { air: 1, wing: 1, flap: 1, stretch: 1, crouch: 0, sit: 0 };
const CROUCH: Partial<Targets> = { crouch: 0.6, sit: 0, wing: 1, flap: 0, earBack: 0.3, eye: 1.2, pupil: 1 };
const FOLDING: Partial<Targets> = { wing: 1, flap: 0 };
const HOVER: Partial<Targets> = { eye: 1.15, pupil: 0.9, earBack: -0.15, tailUp: 0.8 };
const NONE: Partial<Targets> = {};

export class Cat {
  readonly el: HTMLButtonElement;
  name = 'Miso';
  pets = 0;
  at: Spot | null = null;
  /** The 3D cat and the group that places it in the city. */
  readonly model = new Cat3D({ city: true });
  private holder = new Group();
  private v = new Vector3();
  private head = new Vector3();
  /** Where its paws are (world), which way it faces (yaw about +y; 0 faces +x) and its world scale. */
  private pos = new Vector3();
  private yaw = 0;
  private faceYaw = 0;
  private scale = 2;
  /** Pop in / out (0…1) when it appears from or leaves for out of sight. */
  private appear = 0;
  /** Screen position of the cat last frame (px), for the pointer and following. */
  private sx = 0;
  private sy = 0;
  private pxPerUnit = 1;
  private visible = false;
  private shown = true;

  // Behaviour.
  private act: Act = 'sit';
  private actLeft = 0;
  private gap = 1.5;
  private busy = 0;
  private asleep = false;
  private hover = false;
  private findIn = 0;
  /** Walking: where on the roof it is heading (world), and the roof's walkable half-extent (world units). */
  private walkTo: { x: number; z: number } | null = null;
  private range = 0;
  private flight: Flight | null = null;
  private folding = 0;
  /** A pounce's hop (seconds left). */
  private hop = 0;
  private butterfly: Butterfly3D | null = null;
  private bfAt = new Vector3();
  private lookW = 0;

  // A pet (D-177): following and talking.
  private followIn = 1;
  private chasing = false;
  private offFor = 0;
  private talkEl = h('div', { class: 'ch-talk hidden', role: 'status', 'aria-live': 'polite' });
  private talkName = h('b', {});
  private talkText = h('span', { class: 'ch-talk-t' });
  private talkAct = h('div', { class: 'ch-talk-act' });
  private talkLeft = 0;
  /** The bubble's shift to stay on screen (px). */
  private bx = 0;
  private lastBox = '';
  private pendingTalk: (() => void) | null = null;
  /** The module's hooks: a chase starts (it may say "wait for me"), the bond grows. */
  onFollow: (() => void) | null = null;
  /** A stray was clicked (D-178). */
  onShy: (() => void) | null = null;
  /** Before adoption: a shadow with glowing eyes, no name, keeps its distance. */
  stray = false;
  private strayIn = 60;
  private strayStay = 0;
  private coat: (typeof COATS)[number] = COATS[0]!;
  onBond: ((level: number) => void) | null = null;

  constructor(
    private ctx: GameContext,
    private host: CatHost,
  ) {
    this.talkEl.append(this.talkName, this.talkText, this.talkAct);
    this.el = h('button', { class: 'ch-cat hidden' }, this.talkEl) as HTMLButtonElement;
    // The bubble is the cat's, but a click on it is not a pet: it dismisses (or runs its button).
    this.talkEl.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hush();
    });
    this.el.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.el.addEventListener('click', (e) => {
      e.stopPropagation();
      this.pet();
    });
    this.el.addEventListener('pointerenter', () => {
      this.hover = true;
      this.el.classList.add('hover');
    });
    this.el.addEventListener('pointerleave', () => {
      this.hover = false;
      this.el.classList.remove('hover');
    });
    this.holder.add(this.model.root);
    this.holder.name = 'island-cat';
    // In the scene from the start, so the boot's shader warm-up compiles its materials (no hitch when it first
    // shows); the first frame hides it until it has a roof.
    ctx.scene.add(this.holder);
  }

  /**
   * The stray keeps away (no visits; one on a roof leaves): its project, "Befriend the stray", is still locked, so
   * there is no stray to see yet.
   */
  away = false;

  /** This island's cat: name and coat from the seed, pets from this viewer's count. */
  adopt(seed: number, pets: number, stray = false): void {
    const k = Math.abs(Math.floor(seed)) || 1;
    this.name = CAT_NAMES[k % CAT_NAMES.length]!;
    this.coat = COATS[Math.floor(k / 7) % COATS.length]!;
    this.stray = stray;
    this.paint();
    this.pets = pets;
    this.titleIt();
    setText(this.talkName, stray ? '???' : this.name);
    this.hush();
    this.clearButterfly();
    this.at = null;
    this.flight = null;
    this.findIn = 2;
    this.strayIn = rand(...STRAY_FIRST);
    this.el.classList.add('hidden');
    this.setAct('sit', 1);
  }

  /** The coat, or before adoption the stray's shadow with glowing eyes and dusk wings (D-178); a collar once adopted. */
  private paint(): void {
    if (this.stray) this.model.paint(STRAY, 1.4);
    else this.model.paintCoat(this.coat);
    this.model.collared = !this.stray;
    this.el.classList.toggle('stray', this.stray);
  }

  /** The coat it shows once adopted. */
  get colours() {
    return this.coat;
  }

  /** Adopted (D-178): its own colours, its name, and from now on a pet. */
  befriend(): void {
    this.stray = false;
    this.paint();
    this.titleIt();
    setText(this.talkName, this.name);
  }

  /**
   * Back to a stray (D-178): the city it is on hasn't befriended it (a new island founded over an old one). It
   * leaves at once and only visits later.
   */
  unfriend(): void {
    this.stray = true;
    this.paint();
    this.titleIt();
    setText(this.talkName, '???');
    this.hush();
    this.endAct();
    this.clearButterfly();
    this.flight = null;
    this.at = null;
    this.strayIn = rand(...STRAY_FIRST);
    this.el.classList.add('hidden');
  }

  /** A stray's visit ends: up and away. */
  private leave(): void {
    this.endAct();
    this.hush();
    this.fly('leave', null);
  }

  /** Hover title and label, with the bond. */
  private titleIt(): void {
    if (this.stray) {
      this.el.title = 'A shy stray. It might stay if the island had fish and a sunny garden…';
      this.el.setAttribute('aria-label', 'A shy stray cat');
      return;
    }
    const bond = BONDS[bondOf(this.pets)]!.name;
    this.el.title = `${this.name}, the island's cat · ${bond}`;
    this.el.setAttribute('aria-label', `Pet ${this.name}`);
  }

  get bond(): number {
    return bondOf(this.pets);
  }

  get asleepNow(): boolean {
    return this.asleep;
  }

  // ── Talking (D-177) ──

  /** Says `text` in a bubble above the cat; if it is out of sight, it comes into view first. */
  talk(text: string, opts: TalkOptions = {}): void {
    const show = () => {
      setText(this.talkText, text);
      this.talkAct.replaceChildren();
      const a = opts.action;
      if (a)
        this.talkAct.append(
          h(
            'button',
            {
              class: 'ch-talk-btn',
              onClick: (e: Event) => {
                e.stopPropagation();
                a.run();
                this.hush();
              },
            },
            a.label,
          ),
        );
      this.talkEl.classList.remove('hidden', 'pop');
      void this.talkEl.offsetWidth;
      this.talkEl.classList.add('pop');
      this.talkLeft = opts.ttl ?? Math.min(9, 3.5 + text.length / 18) + (a ? 3 : 0);
      if (!this.asleep) this.model.meow();
    };
    if (this.visible && this.at && !this.flight) return show();
    this.pendingTalk = show;
    if (!this.come()) this.pendingTalk = null;
  }

  hush(): void {
    this.talkLeft = 0;
    this.pendingTalk = null;
    this.talkEl.classList.add('hidden');
  }

  get talking(): boolean {
    return this.talkLeft > 0 || !!this.pendingTalk;
  }

  /** Into view near the middle of the screen (a glide down); true when it is (or now will be) in view. */
  come(): boolean {
    if (this.stray && this.away) return false;
    if (this.flight && this.flight.kind !== 'leave') return true;
    if (this.visible && this.at) return true;
    const spot = homeSpot(this.ctx, this.at?.eid ?? null, { any: true });
    if (!spot) return false;
    this.endAct();
    this.fly('arrive', spot);
    return true;
  }

  // ── Moving between roofs ──

  /** To a roof in view: a leap when one is near, otherwise up and away, gliding down onto the other. */
  wander(): boolean {
    if (this.flight) return false;
    const from = this.at;
    const near = from && this.visible ? homeSpot(this.ctx, from.eid, { near: from, any: true }) : null;
    if (from && near) return this.leapTo(near);
    const spot = homeSpot(this.ctx, from?.eid ?? null, { any: true });
    if (!spot) return false;
    this.endAct();
    this.fly('arrive', spot);
    return true;
  }

  private leapTo(to: Spot): boolean {
    this.endAct();
    this.clearButterfly();
    this.fly('leap', to);
    return true;
  }

  /** Starts a flight (see `Flight`); the cat faces where it goes. */
  private fly(kind: Flight['kind'], spot: Spot | null): void {
    const to = new Vector3();
    const from = this.pos.clone();
    if (kind === 'leave') {
      // Up and out, away from the camera.
      const cam = this.ctx.camera.position;
      const away = this.v.set(from.x - cam.x, 0, from.z - cam.z).normalize();
      to.copy(from).addScaledVector(away, 6 * this.scale).add(this.v.set(0, 8 * this.scale, 0));
    } else to.set(spot!.x, spot!.y, spot!.z);
    if (kind === 'arrive') {
      // Sized for where it lands (it may not have been on screen for a while).
      this.scale = this.scaleFor(to.distanceTo(this.ctx.camera.position));
      // From the sky over the near side of the roof, gliding down in a curve.
      const cam = this.ctx.camera.position;
      const side = this.v.set(cam.z - to.z, 0, to.x - cam.x).normalize();
      if (Math.random() < 0.5) side.negate();
      from.copy(to).addScaledVector(side, 6 * this.scale).add(this.v.set(0, 7 * this.scale, 0));
      this.pos.copy(from);
      this.appear = 0;
    }
    const s = this.scale;
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    const flight: Flight = {
      kind,
      from,
      to,
      t: 0,
      prep: kind === 'arrive' ? 0 : PREP,
      dur: kind === 'leap' ? Math.min(1.8, 0.8 + d * 0.022) : kind === 'arrive' ? 1.3 : 1.1,
      h: kind === 'leap' ? 1.2 * s + d * 0.18 : kind === 'arrive' ? 0.6 * s : 1.5 * s,
      spot,
    };
    this.flight = flight;
    if (d > 0.01) this.faceYaw = Math.atan2(-(to.z - from.z), to.x - from.x);
    if (kind === 'arrive') this.yaw = this.faceYaw;
    this.walkTo = null;
    this.busy = flight.prep + flight.dur + 0.3;
    this.model.pose(kind === 'arrive' ? 'fly' : 'stand');
    this.el.classList.remove('hidden');
  }

  /** One frame of a flight; returns true when it has ended. */
  private stepFlight(f: Flight, dt: number): boolean {
    f.t += dt;
    const m = this.model;
    if (f.t < f.prep) {
      // Crouch, wings springing open, eyes on the target.
      m.set(CROUCH);
      m.pitch = 0;
      return false;
    }
    const t = Math.min(1, (f.t - f.prep) / f.dur);
    if (m.posed !== 'fly') m.pose('fly');
    const pos = this.pos;
    const prevY = pos.y;
    const px = pos.x;
    const pz = pos.z;
    if (f.kind === 'arrive') {
      // A glide down: fast at first, settling softly.
      const e = 1 - (1 - t) * (1 - t);
      pos.lerpVectors(f.from, f.to, e);
      pos.y += Math.sin(Math.PI * t) * f.h;
    } else {
      pos.lerpVectors(f.from, f.to, f.kind === 'leave' ? t * t : t);
      pos.y += 4 * f.h * t * (1 - t);
    }
    if (f.kind === 'arrive') this.appear = Math.min(1, t / 0.18);
    if (f.kind === 'leave') this.appear = Math.max(0, Math.min(1, (1 - t) / 0.3));
    // Wingbeats: hard on the climb, a glide over the top, a flare before touching down.
    AIR.flap = f.kind === 'arrive' ? (t < 0.75 ? 0.35 : 0.9) : t < 0.45 ? 1 : t < 0.72 ? 0.3 : 0.85;
    AIR.stretch = t < 0.55 ? 1 : 0.15;
    m.set(AIR);
    // Nose along the path (gently).
    if (dt > 0) {
      const vy = (pos.y - prevY) / dt;
      const vh = Math.hypot(pos.x - px, pos.z - pz) / dt;
      m.pitch = Math.max(-0.55, Math.min(0.55, Math.atan2(vy, Math.max(vh, 0.5 * this.scale)) * 0.6));
    }
    if (t < 1) return false;
    m.pitch = 0;
    if (f.kind === 'leave') {
      this.at = null;
      this.appear = 0;
      return true;
    }
    this.at = f.spot;
    this.pos.copy(f.to);
    m.set(FOLDING);
    m.pose('sit');
    m.squish(0.9);
    this.folding = FOLD;
    this.gap = rand(0.8, 1.6);
    return true;
  }

  // ── Acts ──

  private setAct(act: Act, length = LENGTH[act] ?? 2): void {
    this.act = act;
    this.actLeft = length;
    const m = this.model;
    if (this.asleep && act !== 'stir') m.pose('sleep');
    else m.pose(POSE_OF[act]);
    if (act === 'twitchL') m.twitch(0);
    if (act === 'twitchR') m.twitch(1);
    if (act === 'flick') m.flickTail();
  }

  private endAct(): void {
    this.act = 'sit';
    this.actLeft = 0;
    this.walkTo = null;
    if (!this.flight) this.model.pose(this.asleep ? 'sleep' : 'sit');
  }

  /** The next thing to do. */
  private choose(): void {
    if (this.asleep) {
      this.setAct(pick(ASLEEP));
      this.gap = rand(3, 7);
      return;
    }
    this.perform(pick(AWAKE));
  }

  /** Does `next` now (scripts name one: `charm.act('groom')`). */
  perform(next: Act | 'leap' | 'butterfly'): void {
    if (!this.at || this.flight) return;
    this.endAct();
    const s = this.scale;
    if ((next === 'walk' || next === 'loaf') && this.range < 0.5 * s) next = 'look';
    if (next === 'butterfly' && this.ctx.city.timeOfDay > 0.8) next = 'groom';
    if (next === 'leap') {
      if (!this.wander()) this.setAct('look');
      return;
    }
    if (next === 'butterfly') return this.watchButterfly();
    if (next === 'walk') {
      // Pad to another spot on the roof.
      const r = this.range;
      const at = this.at;
      let x = at.x;
      let z = at.z;
      for (let i = 0; i < 6; i++) {
        x = at.x + rand(-r, r);
        z = at.z + rand(-r, r);
        if (Math.hypot(x - this.pos.x, z - this.pos.z) > 0.9 * s) break;
      }
      this.walkTo = { x, z };
      const d = Math.hypot(x - this.pos.x, z - this.pos.z);
      this.setAct('walk', d / (WALK_SPEED * 1.2 * s) + 1.5);
      this.gap = rand(0.4, 1.2);
      return;
    }
    this.setAct(next, next === 'loaf' ? rand(6, 10) : undefined);
    this.gap = rand(0.8, 2.6);
  }

  private watchButterfly(): void {
    this.clearButterfly();
    const b = new Butterfly3D(BUTTERFLIES[Math.floor(Math.random() * BUTTERFLIES.length)]!);
    this.holder.add(b.root);
    this.butterfly = b;
    this.setAct('watch');
    this.gap = 0;
    this.after = () => {
      this.setAct('pounce');
      this.hop = 0.5;
      b.leave();
      this.after = () => {
        this.clearButterfly();
        this.gap = rand(1, 2);
      };
    };
  }

  private after: (() => void) | null = null;

  private clearButterfly(): void {
    this.butterfly?.root.removeFromParent();
    this.butterfly = null;
    if (this.act === 'watch' || this.act === 'pounce') this.after = null;
  }

  // ── Petting ──

  /** Petting: hearts and a meow; a purr every fifth pet, a gift every tenth. */
  private pet(): void {
    const at = this.at;
    if (!at || this.busy > 0 || this.flight) return;
    if (this.stray) {
      // Too shy to be touched: it darts off, and the module says what might win it over.
      this.onShy?.();
      this.busy = 1;
      setTimeout(() => this.wander(), 350);
      return;
    }
    const { ctx } = this;
    const bond = this.bond;
    this.pets++;
    this.onPet?.(this.pets);
    this.titleIt();
    if (this.bond > bond) setTimeout(() => this.onBond?.(this.bond), 1400);
    this.endAct();
    this.clearButterfly();
    this.after = null;
    this.model.headAt(this.head);
    this.host.anchor(
      h('div', { class: 'ch-hearts' }, ...[0, 1, 2].map((i) => h('i', { style: `--i:${i}` }, icon('happy')))),
      this.head.x,
      this.head.y + 0.3 * this.scale,
      this.head.z,
      1.6,
    );
    this.model.squish(1);
    this.model.beam(1.1);
    if (this.asleep) {
      ctx.bus.emit('juice', { sound: 'purr' });
      this.say(`${this.name} stretches, yawns, and goes back to sleep.`);
      this.setAct('stir');
      this.busy = 1.5;
      return;
    }
    if (this.pets % 10 === 0) {
      // A gift: a resident's tip on the cat's roof (the sim pays it, like any tip).
      const before = ctx.city.credits;
      const ok = ctx.commands.execute('collectTip', { uid: Building.uid[at.eid]!, combo: 1 }, false);
      const amount = Math.round(ctx.city.credits - before);
      ctx.bus.emit('juice', { sound: 'meow' });
      if (ok && amount > 0) {
        ctx.bus.emit('juice', { sound: 'coin' });
        this.say(`${this.name} found ◈${amount} under a bench and brought it to you!`, 'gift');
      } else this.say(`${this.name} brought you a leaf. It is a very good leaf.`, 'gift');
      this.setAct('wings', 2.2);
      this.busy = 2.2;
    } else if (this.pets % 5 === 0) {
      ctx.bus.emit('juice', { sound: 'purr' });
      this.say(`${this.name} purrs. ${this.name} likes you.`);
      this.setAct('loaf', 3);
      this.busy = 1.6;
    } else {
      ctx.bus.emit('juice', { sound: 'meow' });
      this.say(`${this.name}: ${MEWS[this.pets % MEWS.length]}`);
      this.busy = 0.9;
      // Cats don't stay put: off to another roof once the hearts are up.
      if (Math.random() < 0.5) setTimeout(() => this.at && !this.flight && this.wander(), 1000);
    }
    this.gap = rand(1, 2);
  }

  /** Set by the module: count and First. */
  onPet: ((pets: number) => void) | null = null;

  /** A short line from a pet: the bubble, briefly (a gift line stays a little longer). */
  private say(text: string, tone = ''): void {
    this.talk(text, { ttl: tone === 'gift' ? 4.5 : 2.4 });
  }

  /**
   * Stays with the steward: asleep, it only turns up again once it has been out of sight a while; awake, it glides
   * in when out of sight and otherwise leaps roof by roof toward the middle of the screen.
   */
  private follow(vis: boolean, far: boolean): void {
    if (far || this.flight || this.busy > 0 || this.hover || !this.at) return;
    // A stray keeps its distance: it visits on its own schedule (`update`), never follows.
    if (this.stray) return;
    if (!vis) {
      if (this.offFor > (this.asleep ? 4 : 0.6)) this.come();
      return;
    }
    if (this.asleep) return;
    const dc = Math.hypot(this.sx - innerWidth / 2, this.sy - innerHeight / 2);
    if (dc < FOLLOW_AT * Math.min(innerWidth, innerHeight)) {
      this.chasing = false;
      return;
    }
    const next = homeSpot(this.ctx, this.at.eid, { near: this.at, any: true, toward: dc });
    if (!next) {
      this.chasing = false;
      return;
    }
    if (!this.chasing) this.onFollow?.();
    this.chasing = true;
    this.leapTo(next);
  }

  // ── Frame ──

  /** Hides the 3D cat while the charms are off or something else holds the screen (the module calls it). */
  conceal(): void {
    if (this.shown) {
      this.holder.visible = false;
      this.shown = false;
    }
  }

  /** The roof's walkable half-extent round its centre (world units), for a cat of scale `s`. */
  private roofRange(at: Spot, s: number): number {
    const r = (Math.min(Building.w[at.eid] ?? 2, Building.d[at.eid] ?? 2) / 2) * 0.8;
    return Math.max(0, r - 0.45 * s);
  }

  /** The world scale that draws the cat about `CAT_PX` tall at this distance (smaller far out, as the 2D cat). */
  private scaleFor(dist: number): number {
    const cam = this.ctx.camera;
    const tanHalf = Math.tan(((cam.fov ?? 45) * Math.PI) / 360);
    this.pxPerUnit = innerHeight / (2 * Math.max(1, dist) * tanHalf);
    const px = CAT_PX * Math.min(1.25, Math.max(0.55, 70 / dist));
    return Math.max(0.5, Math.min(10, px / (CAT_H * this.pxPerUnit)));
  }

  update(dt: number, night: boolean, pointer: { x: number; y: number }): void {
    const { ctx } = this;
    const m = this.model;
    if (this.busy > 0) this.busy -= dt;
    if (night !== this.asleep) {
      this.asleep = night;
      this.el.classList.toggle('sleep', night);
      this.clearButterfly();
      this.after = null;
      this.endAct();
    }
    if (this.stray && this.away) {
      if (this.at && !this.flight && this.busy <= 0) this.leave();
      this.strayIn = rand(...STRAY_FIRST);
    } else if (this.stray) {
      // A stray visits (D-178): first a while after the island is founded, then now and then, for half a minute.
      if (this.at && !this.flight) {
        if ((this.strayStay -= dt) <= 0 && !this.hover && !this.talking && this.busy <= 0) {
          this.leave();
          this.strayIn = rand(...STRAY_AWAY);
        }
      } else if (!this.at && !this.flight && (this.strayIn -= dt) <= 0) {
        this.strayIn = 5;
        if (this.come()) this.strayStay = rand(...STRAY_STAY);
      }
    } else if (!this.at && !this.flight && (this.findIn -= dt) <= 0) {
      this.findIn = 3;
      this.wander();
    }

    // Where it is: on a roof, or in the air.
    const f = this.flight;
    if (f && this.stepFlight(f, dt)) this.flight = null;
    if (!this.flight && !this.at) {
      this.el.classList.add('hidden');
      this.conceal();
      return;
    }
    const pos = this.pos;
    if (!this.flight && this.at) pos.y = this.at.y;
    const cam = ctx.camera;
    const dist = this.v.copy(pos).distanceTo(cam.position);
    const target = this.scaleFor(dist);
    // Ease the size (zooming), quicker on a big change; held during a flight so the arc stays the arc.
    if (!this.flight) this.scale += (target - this.scale) * Math.min(1, dt * 5);
    const s = this.scale;
    _ndc.set(pos.x, pos.y + 0.4 * s, pos.z).project(cam);
    const vis = dist < CAT_FAR && _ndc.z < 1 && Math.abs(_ndc.x) < 1.1 && Math.abs(_ndc.y) < 1.1;
    this.visible = vis;
    this.sx = ((_ndc.x + 1) * innerWidth) / 2;
    this.sy = ((1 - _ndc.y) * innerHeight) / 2;

    // The routine.
    this.range = this.at && !this.flight ? this.roofRange(this.at, s) : 0;
    if (!this.flight && this.at) {
      if (this.folding > 0 && (this.folding -= dt) <= 0) m.set(NONE);
      if (this.act === 'walk' && this.walkTo) {
        // Turn toward the spot and pad there, the legs matching the speed.
        const dx = this.walkTo.x - pos.x;
        const dz = this.walkTo.z - pos.z;
        const d = Math.hypot(dx, dz);
        this.faceYaw = Math.atan2(-dz, dx);
        const err = Math.abs(wrap(this.faceYaw - this.yaw));
        const speed = WALK_SPEED * 1.2 * s * Math.max(0, Math.cos(err));
        const step = Math.min(d, speed * dt);
        if (d > 0.01) {
          pos.x += (dx / d) * step;
          pos.z += (dz / d) * step;
        }
        m.set(this.stride(speed, err));
        if (d < 0.05 * s) {
          this.walkTo = null;
          this.actLeft = 0.01;
        }
      } else if (this.folding <= 0) m.set(this.hover && !this.asleep ? HOVER : NONE);
      if (this.actLeft > 0 && (this.actLeft -= dt) <= 0) {
        this.endAct();
        const then = this.after;
        this.after = null;
        then?.();
      } else if (this.actLeft <= 0 && this.busy <= 0 && !this.hover && vis && (this.gap -= dt) <= 0) this.choose();
      // Following the steward (D-177): off screen, or drifted from the middle of it.
      if ((this.followIn -= dt) <= 0) {
        this.followIn = this.chasing ? 0.25 : 0.8;
        this.follow(vis, dist >= CAT_FAR);
      }
      // Facing: seated, it turns three-quarters toward you (cats like to keep an eye on their person).
      if (this.act !== 'walk' && !this.asleep && this.act !== 'stretch') {
        const toCam = Math.atan2(-(cam.position.z - pos.z), cam.position.x - pos.x);
        const a = wrap(toCam - this.faceYaw);
        if (Math.abs(a) > 1.2) this.faceYaw = toCam - Math.sign(a) * 0.65;
      }
    }
    this.offFor = vis ? 0 : this.offFor + dt;
    // Turning: quick while walking or flying, an unhurried shuffle while seated.
    const turn = this.act === 'walk' || this.flight ? 5 : 1.8;
    const dy = wrap(this.faceYaw - this.yaw);
    this.yaw += Math.sign(dy) * Math.min(Math.abs(dy), turn * dt);
    if (!this.flight && this.act !== 'walk' && Math.abs(dy) > 0.15 && !this.asleep && this.folding <= 0)
      m.set(this.stride(0.25 * s, 0));

    // A pounce's little hop toward the butterfly.
    let hopY = 0;
    if (this.hop > 0) {
      this.hop = Math.max(0, this.hop - dt);
      const k = 1 - this.hop / 0.5;
      hopY = Math.sin(Math.PI * k) * 0.35 * s;
    }

    // The butterfly flutters by its head (in the cat's frame, so it rides with it), and the cat watches it.
    const bf = this.butterfly;
    if (bf) {
      bf.update(dt, this.bfAt);
      bf.root.position.copy(this.bfAt);
      if (bf.gone) this.clearButterfly();
    }

    // Eyes and head on the pointer when it comes near (and on the butterfly while there is one).
    let lw = 0;
    if (bf) {
      m.lookAt(Math.atan2(-this.bfAt.z, this.bfAt.x - 0.5) * 0.9, Math.atan2(this.bfAt.y - 0.65, 0.4));
      lw = 1;
    } else if (vis && !this.asleep && !this.flight) {
      const ddx = pointer.x - this.sx;
      const ddy = pointer.y - this.sy;
      if (Math.hypot(ddx, ddy) < 280 || this.hover) {
        // A point down the pointer's ray, halfway to the cat: it looks at you, toward where the pointer is.
        _ray.set((pointer.x / innerWidth) * 2 - 1, 1 - (pointer.y / innerHeight) * 2, 0.5).unproject(cam).sub(cam.position);
        _ray.normalize().multiplyScalar(dist * 0.55).add(cam.position);
        this.head.set(pos.x, pos.y + 0.65 * s, pos.z);
        const lx = _ray.x - this.head.x;
        const lz = _ray.z - this.head.z;
        const yawL = wrap(Math.atan2(-lz, lx) - this.yaw);
        const pitchL = Math.atan2(_ray.y - this.head.y, Math.hypot(lx, lz));
        m.lookAt(Math.max(-1.3, Math.min(1.3, yawL)), Math.max(-0.5, Math.min(0.6, pitchL)));
        lw = 1;
      }
    }
    this.lookW += (lw - this.lookW) * Math.min(1, dt * 6);
    m.lookWeight = this.lookW;

    // Appear / vanish.
    if (!this.flight) this.appear = Math.min(1, this.appear + dt * 5);

    // Place and pose the 3D cat.
    const show = vis && this.appear > 0.001;
    if (show !== this.shown) {
      this.holder.visible = show;
      this.shown = show;
    }
    if (show) {
      this.holder.position.set(pos.x, pos.y + hopY, pos.z);
      this.holder.rotation.y = this.yaw;
      this.holder.scale.setScalar(s * smooth(this.appear));
      m.update(dt);
    }

    // The button over it: the pointer's target, and the bubble's anchor.
    this.el.classList.toggle('off', !vis);
    if (vis) {
      const w = Math.max(28, 1.3 * s * this.pxPerUnit + 12);
      const hh = Math.max(26, 0.95 * s * this.pxPerUnit + 10);
      const box = `${this.sx.toFixed(0)}|${this.sy.toFixed(0)}|${w.toFixed(0)}|${hh.toFixed(0)}`;
      if (box !== this.lastBox) {
        this.lastBox = box;
        const st = this.el.style;
        st.transform = `translate3d(${this.sx.toFixed(0)}px, ${this.sy.toFixed(0)}px, 0)`;
        st.width = `${w.toFixed(0)}px`;
        st.height = `${hh.toFixed(0)}px`;
      }
    }
    // The bubble: waits for the cat to be in view, then counts down.
    if (this.pendingTalk && vis && !this.flight && this.at) {
      const show = this.pendingTalk;
      this.pendingTalk = null;
      show();
    } else if (this.pendingTalk && this.offFor > 3) this.pendingTalk = null;
    if (this.talkLeft > 0 && !this.hover && (this.talkLeft -= dt) <= 0) this.talkEl.classList.add('hidden');
    // Keep the bubble on screen near an edge (its tail still points at the cat).
    if (this.talkLeft > 0 && vis) {
      const half = Math.min(125, innerWidth / 2 - 8);
      const bx = Math.round(Math.min(innerWidth - 8 - half, Math.max(8 + half, this.sx)) - this.sx);
      if (bx !== this.bx) {
        this.bx = bx;
        this.el.style.setProperty('--bx', `${bx}px`);
      }
    }
  }

  /** A walk's overrides: its stride rate for `speed` (world units / s); turning in place takes small steps. */
  private strideOver: Partial<Targets> = { stride: 0 };
  private stride(speed: number, err: number): Partial<Targets> {
    const s = this.scale;
    this.strideOver.stride = Math.max(err > 0.4 ? 1.1 : 0, speed / (STRIDE * s));
    return this.strideOver;
  }
}
