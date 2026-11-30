import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  Vector3,
} from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  Break,
  Fn,
  If,
  Loop,
  attribute,
  cameraPosition,
  distance,
  dot,
  exp,
  float,
  fract,
  hash,
  length,
  max,
  min,
  mix,
  mod,
  mrt,
  mx_noise_float,
  normalize,
  positionGeometry,
  positionWorld,
  pow,
  screenCoordinate,
  smoothstep,
  step,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { hash2 } from '@/sim/random';
import { U } from '@/render/uniforms';
import { bloomMRT } from '@/render/bloomMRT';
import { skyGradient, skyLight } from '@/render/sky';

const CLOUDS = 64;
/** Clouds drift east and wrap inside this band of x (world units), so the sky never empties. */
const X0 = -320;
const SPAN = 1150;
const DRIFT = 0.7;
/** Most march iterations per pixel: leaps through empty box plus fixed steps inside (jittered; TAA averages it). */
const STEPS = 26;
/** Beyond this distance from the lobes (in units of a cloud's half height) no noise reaches: the march leaps. */
const SKIP = 0.42;

type F = Node<'float'>;
type V3 = Node<'vec3'>;

/**
 * Volumetric cumulus (D-262): each cloud is a box raymarched through a density field, all 64 in one draw call
 * (drift, parting and fades from `U.clock` and uniforms, as before). The density is a cumulus envelope, a flat
 * base and a crown that tapers with height, carved by billow noise into cauliflower towers and eroded at the rim
 * into wisps. Lit as a participating medium: two density taps toward the light (Beer, with a powder term that
 * darkens the sunward edges and a floor for multiple scattering), a dual Henyey–Greenstein phase (silver linings
 * toward the sun), sky light from above and the sea's bounce from below, integrated energy-conserving per step.
 * Distance fades them into the sky (aerial perspective). Clouds part along the line from the camera to its focus,
 * so they frame the view instead of hiding the city; storms bring more, darker and denser clouds, and lightning
 * (`U.flash`) lights them from inside.
 *
 * Transparent and in one mesh, so three cannot sort them: `sort` reorders the index buffer back to front on the
 * CPU (mirroring the shader's drift), only when the order changes.
 */
export class Clouds {
  readonly mesh: Mesh;
  /** Camera focus (xz) and the radius kept clear of cloud around it. */
  readonly focus = uniform(new Vector3());
  readonly clear = uniform(120);
  private readonly centres: [number, number, number][] = [];
  private order: number[] = [];
  private sortAt = -1;
  private readonly index: BufferAttribute;

  constructor() {
    const pos = new Float32Array(CLOUDS * 8 * 3);
    const aCloud = new Float32Array(CLOUDS * 8 * 4);
    const aSize = new Float32Array(CLOUDS * 8 * 4);
    const idx = new Uint16Array(CLOUDS * 36);
    // Unit box corners and its 12 triangles (outward winding; drawn back faces, so the camera may sit inside).
    const corner = (v: number) => [v & 1 ? 1 : -1, v & 2 ? 1 : -1, v & 4 ? 1 : -1];
    const faces = [
      0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7,
      5,
    ];
    for (let c = 0; c < CLOUDS; c++) {
      const h = (k: number) => hash2(c, k, 9137);
      const size = 0.7 + h(4) * 0.8;
      // Half extents: long along the wind, deep, and a little taller for the bigger ones (towering cumulus).
      const hx = (30 + h(7) * 16) * size;
      const hz = (17 + h(8) * 8) * size;
      const hy = (10 + h(9) * 7) * size * (0.85 + size * 0.25);
      const cx = X0 + h(1) * SPAN;
      const cz = -260 + h(2) * 1030;
      // The cloud base sits where the old puffs' bases did; the box centre is half a height above it.
      const cy = 56 + h(3) * 50 + hy;
      this.centres.push([cx, cy, cz]);
      for (let v = 0; v < 8; v++) {
        const i = c * 8 + v;
        pos.set(corner(v), i * 3);
        aCloud.set([cx, cy, cz, h(6)], i * 4);
        aSize.set([hx, hy, hz, size], i * 4);
      }
      for (let f = 0; f < 36; f++) idx[c * 36 + f] = c * 8 + faces[f]!;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(pos, 3));
    geo.setAttribute('aCloud', new BufferAttribute(aCloud, 4));
    geo.setAttribute('aSize', new BufferAttribute(aSize, 4));
    this.index = new BufferAttribute(idx, 1);
    geo.setIndex(this.index);
    this.order = Array.from({ length: CLOUDS }, (_, i) => i);

    const cloud = attribute('aCloud', 'vec4');
    const dims = attribute('aSize', 'vec4');
    const half = dims.xyz;
    // Drift with wrap-around; fade at the wrap ends, around the focus and near the camera.
    const wx = mod(cloud.x.sub(X0).add(U.clock.mul(DRIFT)), float(SPAN));
    const centre = vec3(wx.add(X0), cloud.y, cloud.z);
    const ends = smoothstep(0, 140, wx).mul(smoothstep(SPAN, SPAN - 140, wx));
    // Clear a capsule from the focus back to the camera (xz), so nothing hangs between the eye and the city.
    const a = vec2(this.focus.x, this.focus.z);
    const ab = vec2(cameraPosition.x, cameraPosition.z).sub(a);
    const ap = vec2(centre.x, centre.z).sub(a);
    const t = dot(ap, ab)
      .div(max(dot(ab, ab), 1))
      .clamp(0, 1);
    const off = length(ap.sub(ab.mul(t)));
    const parted = smoothstep(this.clear.mul(0.55), this.clear, off);
    const near = smoothstep(25, 70, distance(cameraPosition, centre));
    const cover = step(cloud.w, float(0.62).add(U.storm.mul(0.38)));
    const fade = ends.mul(parted).mul(near).mul(cover);

    const m = new MeshBasicNodeMaterial({ side: BackSide, transparent: true, depthWrite: false, fog: false });
    // A faded-out cloud collapses to its centre: no pixels, no march.
    m.positionNode = centre.add(positionGeometry.mul(half).mul(step(0.01, fade)));

    const { dir: L, fade: lightFade } = skyLight();
    const night = U.night;
    const storm = U.storm;
    const seed = vec3(cloud.w.mul(173.1), cloud.w.mul(71.7), cloud.w.mul(311.3));

    // Shape (D-262): six seeded lobes per cloud, in units of the box's half height H, spread along the wind
    // (tallest and biggest mid-cloud, low ones at the ends) and smooth-unioned into a cumulus with turrets.
    const H = half.y;
    const room = half.div(H);
    const rnd = (k: number) => hash(cloud.w.mul(4099).add(k * 7.31));
    const LOBES = 6;
    const makeLobes = () => {
      const lobes: { c: V3; r: F }[] = [];
      for (let k = 0; k < LOBES; k++) {
        const t = k / (LOBES - 1) - 0.5;
        const mid = 1 - Math.abs(t) * 2;
        const r = rnd(10 + k)
          .mul(0.18)
          .add(0.32 + 0.34 * mid);
        const x = room.x
          .sub(r)
          .sub(0.3)
          .max(0.1)
          .mul(t * 2)
          .add(
            rnd(20 + k)
              .sub(0.5)
              .mul(0.35),
          );
        const z = room.z
          .sub(r)
          .sub(0.3)
          .max(0)
          .mul(
            rnd(30 + k)
              .sub(0.5)
              .mul(1.3),
          );
        const y = rnd(40 + k)
          .mul(0.3)
          .add(-0.6 + 0.5 * mid)
          .sub(r.sub(0.5).mul(0.3));
        lobes.push({ c: vec3(x, y, z).toVar() as unknown as V3, r: r.toVar() as unknown as F });
      }
      return lobes;
    };
    const smin = (a: F, b: F, k: number): F => {
      const hh = b.sub(a).div(k).mul(0.5).add(0.5).clamp(0, 1);
      return mix(b, a, hh).sub(hh.mul(float(1).sub(hh)).mul(k)) as F;
    };

    // Density at world point p: lobes carved by billows (cauliflower crowns), wisps eroded from the lower rim. Noise
    // is in units of H, so small and large clouds carry the same detail. `detail` = false is the light taps'
    // cheaper field (lobes and the big billows only).
    // Distance (in H) from w to the lobes' smooth union: a bound (Lipschitz ≤ 1), so the march can leap through the
    // empty box by it.
    const lobeDist = (lobes: { c: V3; r: F }[], w: V3): F => {
      let d: F = length(w.sub(lobes[0]!.c)).sub(lobes[0]!.r) as F;
      for (let k = 1; k < lobes.length; k++)
        d = smin(d, length(w.sub(lobes[k]!.c)).sub(lobes[k]!.r) as F, 0.28);
      return d;
    };
    const density = (lobes: { c: V3; r: F }[], p: V3, detail: boolean, known?: F): F => {
      const w = p.sub(centre).div(H);
      const lp = w.add(seed);
      const d = known ?? lobeDist(lobes, w);
      // Height in the cloud: 0 at the flat base, 1 at the top of the box.
      const y01 = w.y.add(1).mul(0.5);
      const crown = smoothstep(0.2, 0.9, y01);
      const billow = float(1).sub(mx_noise_float(lp.mul(1.7)).abs());
      let shape: F = d.negate().add(billow.sub(0.6).mul(mix(float(0.3), float(0.55), crown))) as F;
      if (detail) {
        const fine = float(1)
          .sub(mx_noise_float(lp.mul(4.1)).abs())
          .sub(0.6)
          .mul(mix(float(0.08), float(0.2), crown));
        const wisp = mx_noise_float(lp.mul(9.0)).mul(0.08).mul(float(1).sub(crown));
        shape = shape.add(fine).add(wisp) as F;
      }
      // A flat base with a soft underside, as cumulus have at their condensation level.
      const base = smoothstep(0.03, 0.13, y01);
      return shape.mul(7).clamp(0, 1).mul(base).mul(fade) as F;
    };

    const march = Fn(() => {
      const lobes = makeLobes();
      const ro = cameraPosition;
      const rd = normalize(positionWorld.sub(cameraPosition));
      // Ray against the box (slabs in the cloud's frame; distances stay in world units).
      const o = ro.sub(centre).div(half);
      const d = rd.div(half);
      const inv = vec3(1).div(d);
      const t0 = vec3(-1).sub(o).mul(inv);
      const t1 = vec3(1).sub(o).mul(inv);
      const tmin = min(t0, t1);
      const tmax = max(t0, t1);
      const enter = max(max(max(tmin.x, tmin.y), tmin.z), 0);
      const exit = min(min(tmax.x, tmax.y), tmax.z);
      // Inside the cloud: a fixed step in units of its height; outside: leaps by the lobes' distance (below).
      const ds = H.mul(0.15);
      // Interleaved gradient noise, moving with TAA's frame counter (still without TAA), against slicing bands.
      const px = screenCoordinate.xy.add(U.frame.mul(5.588238));
      const jitter = fract(fract(dot(px, vec2(0.06711056, 0.00583715))).mul(52.9829189));
      const sigma = float(0.2).mul(storm.mul(0.6).add(1));
      // Phase toward the light in artist units (isotropic = 1), capped, faded round the sun/moon switch.
      const mu = dot(rd, L);
      const hg = (g: number) => float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5));
      const phase = mix(float(1), min(hg(0.65).mul(0.75).add(hg(-0.2).mul(0.25)), 5), lightFade);
      const lightCol = mix(U.sunColor.mul(1.35), vec3(0.55, 0.63, 0.86).mul(0.4), night).mul(
        storm.mul(-0.7).add(1),
      );
      // Sky light from above, the sea's blue-grey bounce from below; night clouds sit a touch brighter than the sky.
      const ambK = mix(float(0.52), float(1.1), night).mul(storm.mul(-0.35).add(1));
      const skyTop = mix(U.horizon, U.zenith, 0.6)
        .mul(ambK)
        .add(vec3(0.05, 0.05, 0.06).mul(night.oneMinus()));
      const bounce = U.horizon
        .mul(0.22)
        .mul(ambK)
        .add(vec3(0.02, 0.025, 0.03));
      const T = float(1).toVar();
      const acc = vec3(0).toVar();
      const tt = enter.add(ds.mul(jitter)).toVar();
      Loop(STEPS, () => {
        const p = ro.add(rd.mul(tt));
        const dl = lobeDist(lobes, p.sub(centre).div(H));
        // Noise lifts the surface at most ≈0.38 H off the lobes: farther out there is nothing, leap ahead.
        If(dl.greaterThan(SKIP), () => {
          tt.addAssign(max(dl.sub(SKIP - 0.02).mul(H), ds.mul(0.5)));
        }).Else(() => {
          const dens = density(lobes, p, true, dl);
          If(dens.greaterThan(0.002), () => {
            // One cheap tap toward the light stands in for a light march (it weighs the whole path to it).
            const d1 = density(lobes, p.add(L.mul(H.mul(0.55))), false);
            const tau = sigma.mul(d1.mul(0.75).add(dens.mul(0.15)).mul(H));
            const beer = max(exp(tau.negate()), exp(tau.mul(-0.25)).mul(0.22));
            const powder = float(1).sub(exp(dens.mul(sigma).mul(-14)));
            const sun = lightCol.mul(beer.mul(mix(float(1), powder, 0.45))).mul(phase);
            const y01 = p.y.sub(centre.y).div(half.y).mul(0.5).add(0.5).clamp(0, 1);
            const amb = mix(bounce, skyTop, pow(y01, 1.2));
            const S = sun.add(amb);
            const ext = dens.mul(sigma);
            const step1 = exp(ext.mul(ds).negate());
            acc.addAssign(S.mul(T).mul(float(1).sub(step1)));
            T.mulAssign(step1);
          });
          tt.addAssign(ds);
        });
        If(tt.greaterThan(exit).or(T.lessThan(0.03)), () => {
          Break();
        });
      });
      const alpha = float(1).sub(T);
      const lit = acc.div(max(alpha, 1e-3)) as unknown as V3;
      // Storm: slate; lightning lights the clouds near the strike from inside.
      const slate = vec3(0.3, 0.33, 0.38).mul(max(float(0.3), night.oneMinus()));
      const stormy = mix(
        lit,
        slate.mul(
          lit
            .dot(vec3(0.3, 0.59, 0.11))
            .mul(1.6)
            .add(0.4),
        ),
        storm.mul(0.7),
      );
      const reach = smoothstep(
        U.flash.z,
        U.flash.z.mul(0.2),
        distance(vec2(centre.x, centre.z), vec2(U.flash.x, U.flash.y)),
      );
      const flashed = stormy.add(vec3(0.78, 0.84, 1).mul(U.flash.w.mul(reach.mul(0.85).add(0.15))));
      // Aerial perspective: distant clouds melt into the sky behind them.
      const far = smoothstep(380, 1400, enter).mul(0.65);
      return vec4(mix(flashed, skyGradient(rd as unknown as V3), far), alpha);
    });
    const out = march();
    m.colorNode = out.xyz;
    m.opacityNode = out.w;
    // Transparent over the glow of things behind: blend into the bloom target with our own alpha (D-236).
    bloomMRT(m, mrt({ emissive: vec4(0, 0, 0, out.w) }));
    this.mesh = new Mesh(geo, m);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'clouds';
  }

  /**
   * Draws the clouds back to front from `eye` (the shader's drift mirrored from `U.clock`): rewrites the index
   * buffer only when the order changes, at most four times a second.
   */
  sort(eye: Vector3, now: number): void {
    if (now - this.sortAt < 0.25) return;
    this.sortAt = now;
    const clock = U.clock.value;
    const dist = this.centres.map(([cx, cy, cz]) => {
      const wx = (((cx - X0 + clock * DRIFT) % SPAN) + SPAN) % SPAN;
      const dx = wx + X0 - eye.x;
      const dy = cy - eye.y;
      const dz = cz - eye.z;
      return dx * dx + dy * dy + dz * dz;
    });
    const next = this.order.slice().sort((a, b) => dist[b]! - dist[a]!);
    if (next.every((v, i) => v === this.order[i])) return;
    const prev = (this.index.array as Uint16Array).slice();
    const idx = this.index.array as Uint16Array;
    // Each cloud's 36 indices move as a block; `prev` holds them in the old order.
    const slot = new Map(this.order.map((c, i) => [c, i]));
    next.forEach((c, i) => idx.set(prev.subarray(slot.get(c)! * 36, slot.get(c)! * 36 + 36), i * 36));
    this.order = next;
    this.index.clearUpdateRanges();
    this.index.addUpdateRange(0, idx.length);
    this.index.needsUpdate = true;
  }
}
