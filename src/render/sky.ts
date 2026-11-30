import type { Node } from 'three/webgpu';
import {
  abs,
  cross,
  dot,
  exp,
  float,
  fwidth,
  length,
  max,
  min,
  mix,
  mx_cell_noise_vec3,
  mx_noise_float,
  normalize,
  pow,
  select,
  sin,
  smoothstep,
  vec2,
  vec3,
} from 'three/tsl';
import { U } from './uniforms';

/**
 * The sky, shared by the dome, the cumulus and the sea's reflection (D-261), so all three agree on what is up
 * there: the time-of-day gradient from the atmosphere's keys, a sunset belt toward the sun and the Belt of Venus
 * opposite it at dusk, an antialiased limb-darkened sun and moon, point stars with a faint Milky Way, and a
 * procedural high cloud deck (altocumulus and cirrus streaks) drifting east with the cumulus.
 *
 * The cloud deck is a plane projected onto the dome (`dir.xz / (dir.y + k)`): perspective packs it toward the
 * horizon for free. Its fBm fades octave by octave to the mean by pixel footprint (D-064), so the horizon and
 * the sea's wave-bent reflection never sparkle. Lighting is the classic 2D cloud trick: one coarser density tap
 * offset toward the light stands in for a light march (Beer), a dual Henyey–Greenstein phase gives silver
 * linings toward the sun, and a low sun lights the deck from below (sunset glow and afterglow).
 */

type F = Node<'float'>;
type V2 = Node<'vec2'>;
type V3 = Node<'vec3'>;

/** The sky's light: the sun by day, the moon (as the atmosphere places it) by night, switched at twilight. */
export function skyLight(): { dir: V3; fade: F } {
  const toMoon = normalize(U.moonDir as unknown as V3);
  const dir = select(U.night.greaterThan(0.5), toMoon, U.sunDir as unknown as V3) as V3;
  // Things that point at the light (glints, silver linings) fade out round the switch so it never pops.
  const fade = smoothstep(0.12, 0.42, abs(U.night.sub(0.5))) as F;
  return { dir, fade };
}

/** Golden-hour weight: the sun low over (or just under) the horizon. */
function lowSun(): F {
  const sy = U.sunDir.y;
  return smoothstep(-0.12, 0.0, sy).mul(smoothstep(0.38, 0.04, sy)) as F;
}

/** Afterglow colour: the sun's own colour while it is up, rose-red once it has set. */
function glowColour(): V3 {
  return mix(vec3(1.0, 0.42, 0.36), U.sunColor as unknown as V3, smoothstep(-0.02, 0.12, U.sunDir.y)) as V3;
}

/** Cosine of the azimuth between a direction and the sun, on the ground plane. */
function sunAzimuth(dir: V3): F {
  const a = dir.xz.div(max(length(dir.xz), 1e-3));
  const s = U.sunDir.xz.div(max(length(U.sunDir.xz), 1e-3));
  return dot(a, s) as F;
}

/**
 * The sky's colour along `dir` without sun disc, moon, stars or clouds: the keyed gradient (both styles) with
 * the sunset belt and the Belt of Venus. Cheap enough for reflections and the cumulus's soft silhouettes.
 */
export function skyGradient(dir: V3): V3 {
  const up = max(dir.y, 0);
  const bloom = mix(U.horizon, U.zenith, up.pow(0.55));
  // Natural (D-243): a deeper zenith over a bright, hazy band at the horizon and a hazy floor below it.
  const below = smoothstep(0.0, -0.2, dir.y);
  const air = mix(U.horizon, U.zenith, up.pow(0.42)).mul(mix(float(0.94), float(1.06), float(1).sub(up).pow(6)));
  const natural = mix(air, U.horizon.mul(0.82), below);
  const base = mix(bloom, natural, U.realism);
  const az = sunAzimuth(dir);
  const low = lowSun();
  // Sunset belt: the horizon toward the sun burns in the sun's colour, hugging the sea.
  const belt = exp(up.mul(-7)).mul(pow(az.mul(0.5).add(0.5), 3)).mul(low).mul(0.42);
  // Belt of Venus at dusk and dawn: a rose band above the anti-solar horizon over the blue of Earth's shadow.
  const anti = pow(max(az.negate(), 0), 1.5).mul(low).mul(U.night.oneMinus().mul(0.7).add(0.3));
  const venus = smoothstep(0.02, 0.09, dir.y).mul(smoothstep(0.32, 0.1, dir.y)).mul(anti);
  const shadow = smoothstep(0.08, 0.0, dir.y).mul(anti);
  return base
    .add(glowColour().mul(belt))
    .add(vec3(0.95, 0.58, 0.66).mul(venus).mul(0.2))
    .mul(mix(vec3(1), vec3(0.8, 0.86, 1.0), shadow.mul(0.6))) as V3;
}

/** Forward-scattering halo round the sun (no disc): the Bloom and Natural looks, gone at night. */
function sunHalo(sd: F, up: F): F {
  const bloom = sd.pow(12).mul(0.35).add(sd.pow(220).mul(0.9)).add(sd.pow(1400).mul(2.5));
  const natural = sd.pow(60).mul(0.45).add(sd.pow(6).mul(0.18).mul(float(1).sub(up))).add(sd.pow(400).mul(0.8));
  return mix(bloom, natural, U.realism).mul(float(1).sub(U.night.mul(0.92))) as F;
}

/**
 * An antialiased disc of angular radius `r` round `toward`, limb-darkened (1 at the centre, `limb` at the rim).
 * `aa` is the angle one pixel covers.
 */
function disc(dir: V3, toward: V3, r: F | number, aa: F, limb: number): F {
  const ang = length(cross(dir, toward));
  const inside = dot(dir, toward).greaterThan(0);
  const k = (typeof r === 'number' ? float(r) : r) as F;
  const edge = smoothstep(k.add(aa), k.sub(aa), ang);
  const t = min(ang.div(k), 1);
  return edge.mul(float(1).sub(t.mul(t).mul(1 - limb))).mul(select(inside, float(1), float(0))) as F;
}

/** fBm over 2D Perlin, each octave rotated and faded to its mean (0) once it is under a couple of pixels. */
function fbm(p: V2, octaves: number, footprint: F): F {
  let sum: F = float(0);
  let q: V2 = p;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    const keep = smoothstep(0.55, 0.18, footprint.mul(freq));
    sum = sum.add(mx_noise_float(q).mul(amp).mul(keep)) as F;
    q = vec2(q.x.mul(0.8).sub(q.y.mul(0.6)), q.x.mul(0.6).add(q.y.mul(0.8))).mul(2.07).add(vec2(5.3, 1.7)) as V2;
    amp *= 0.5;
    freq *= 2.07;
  }
  return sum;
}

export interface CloudOptions {
  /** fBm octaves of the deck's shape (5 on the dome, 3 in reflections). */
  octaves: number;
  /** Light tap toward the sun and the phase function (the dome); off for reflections. */
  light: boolean;
}

/** The high cloud deck along `dir`: its colour and coverage (0 = clear sky, ≤ 1). */
export function cloudDeck(dir: V3, o: CloudOptions): { colour: V3; alpha: F } {
  // Plane projection, scaled so the zenith shows a handful of cloud fields; drifts east like the cumulus.
  const plane = dir.xz.div(max(dir.y.add(0.11), 0.03)).mul(1.25);
  const drift = vec2(U.clock.mul(0.0032), U.clock.mul(0.0009));
  const p = plane.add(drift) as V2;
  const foot = length(fwidth(p)).mul(2.6) as F;
  // Streaked along the wind (x), warped so streaks curl, and patchy: some of the sky stays clear.
  const shape = (at: V2, octaves: number): F => {
    const s = vec2(at.x.mul(1.3), at.y.mul(2.6));
    const warp = vec2(mx_noise_float(s.mul(0.45)), mx_noise_float(s.mul(0.45).add(vec2(7.1, 3.3)))).mul(0.55);
    return fbm(s.mul(1.6).add(warp), octaves, foot.mul(1.6)).mul(0.5).add(0.5) as F;
  };
  const region = mx_noise_float(p.mul(0.32).add(vec2(11.0, 4.0)));
  const thr = float(0.5).sub(region.mul(0.16)).sub(U.storm.mul(0.36));
  const f = shape(p, o.octaves);
  const horizon = mix(smoothstep(-0.01, 0.16, dir.y), smoothstep(-0.05, 0.02, dir.y), U.storm);
  const density = smoothstep(thr, thr.add(0.24), f).mul(horizon) as F;
  const alpha = density.mul(mix(float(0.82), float(0.97), U.storm)) as F;

  const { dir: L, fade } = skyLight();
  const night = U.night;
  // Ambient from the sky round the deck: night clouds sit a little brighter than the night sky (moonlit, city glow),
  // never darker blots against it.
  const ambient = mix(U.horizon, U.zenith, 0.55).mul(mix(float(0.62), float(1.12), night)).add(
    vec3(0.06, 0.06, 0.07).mul(night.oneMinus()),
  );
  const lightCol = mix(U.sunColor.mul(1.0), vec3(0.52, 0.6, 0.82).mul(0.32), night);
  let lit: V3;
  // Storm undersides: thick deck darkens toward slate; the light tap deepens it where it is thickest.
  let heavy: F = density;
  if (o.light) {
    // A coarser density tap toward the light stands in for a light march: thick cloud between = shadowed.
    const toward = L.xz.div(max(length(L.xz), 1e-3)).mul(0.16);
    const dl = smoothstep(thr, thr.add(0.2), shape(p.add(toward) as V2, 3));
    const beer = exp(dl.mul(-1.7)).mul(0.7).add(0.3);
    // Dual Henyey–Greenstein in artist units (isotropic = 1), capped so the deck by the sun glows, not burns.
    const mu = dot(dir, L);
    const hg = (g: number) => float(1 - g * g).div(pow(float(1 + g * g).sub(mu.mul(2 * g)), 1.5));
    const phase = min(hg(0.6).mul(0.7).add(hg(-0.25).mul(0.3)), 4.5);
    // Thin edges pass more forward light: silver linings toward the sun.
    const thin = float(1).sub(density);
    const direct = beer.mul(float(0.42).add(phase.mul(0.1).mul(thin.mul(0.7).add(0.3)).mul(fade)));
    lit = ambient.mul(mix(float(1), float(0.82), density)).add(lightCol.mul(direct)) as V3;
    heavy = dl.mul(density) as F;
  } else {
    lit = ambient.add(lightCol.mul(0.45)) as V3;
  }
  // A low sun lights the deck from below: gold at sunrise, rose afterglow after sunset (only toward its side).
  const toSun = sunAzimuth(dir).mul(0.35).add(0.65);
  const glow = glowColour().mul(lowSun()).mul(toSun).mul(0.55);
  // Storms: a slate sheet; lightning lights it from inside.
  const slate = mix(vec3(0.4, 0.43, 0.48), vec3(0.2, 0.22, 0.26), heavy).mul(max(float(0.28), night.oneMinus()));
  const colour = mix(lit.add(glow), slate, U.storm.mul(0.85)).add(
    vec3(0.78, 0.84, 1).mul(U.flash.w.mul(0.55)).mul(density),
  ) as V3;
  return { colour, alpha };
}

/** Point stars and a faint Milky Way along `dir` (night only). */
function starfield(dir: V3): V3 {
  const K = 170;
  const g = dir.mul(K);
  const cell = g.floor();
  const rnd = mx_cell_noise_vec3(cell);
  const centre = cell.add(rnd.mul(0.6).add(0.2));
  // Angular distance to the star, in cell units; one pixel's worth from the same derivatives.
  const d = length(cross(dir, normalize(centre))).mul(K);
  const px = length(fwidth(g)).mul(0.75);
  // The Milky Way: a soft band on a tilted great circle, dusty, with more stars inside it.
  const band = exp(pow(dot(dir, normalize(vec3(0.35, 0.55, 0.76))).div(0.2), 2).negate());
  const dust = mx_noise_float(dir.mul(9)).mul(0.5).add(0.5).mul(mx_noise_float(dir.mul(23)).mul(0.3).add(0.7));
  const exists = smoothstep(0.93, 0.935, rnd.x.add(band.mul(0.035)));
  const r = float(0.07);
  const w = max(r, px);
  // Wider than a pixel: draw the disc; smaller: spread the same energy over a pixel (no shimmer, no loss).
  const core = smoothstep(w, w.mul(0.25), d).mul(r.div(w).pow(2));
  const twinkle = sin(U.clock.mul(rnd.y.mul(2.5).add(1.5)).add(rnd.z.mul(40))).mul(0.12).add(0.88);
  const bright = pow(rnd.y, 3).mul(2.2).add(0.35);
  const tint = mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.86, 0.7), rnd.z);
  const stars = tint.mul(core.mul(exists).mul(bright).mul(twinkle));
  const milky = vec3(0.55, 0.6, 0.85).mul(band.mul(dust).mul(0.07));
  const shown = U.night.mul(U.night).mul(smoothstep(0.02, 0.25, dir.y));
  return stars.add(milky).mul(shown).mul(mix(float(1), float(0.55), U.realism)) as V3;
}

/** The dome: gradient, sun, moon, stars and the high cloud deck. */
export function skyDome(dir: V3): V3 {
  const up = max(dir.y, 0);
  const sun = U.sunDir as unknown as V3;
  const moon = normalize(U.moonDir as unknown as V3);
  const sd = max(dot(dir, sun), 0);
  const aa = length(fwidth(dir)).mul(1.2) as F;
  const clouds = cloudDeck(dir, { octaves: 5, light: true });
  const a = clouds.alpha;
  const day = float(1).sub(U.night.mul(0.92));
  // Sun: a limb-darkened disc (smaller and hotter in Natural) over its halo; cloud dims the halo and hides the disc.
  const sunR = mix(float(0.022), float(0.014), U.realism);
  const sunHot = mix(float(5.5), float(12), U.realism);
  const sunDisc = disc(dir, sun, sunR, aa, 0.55).mul(sunHot).mul(day);
  const halo = sunHalo(sd, up);
  // Moon: a pale disc with soft maria and a cool halo, opposite the sun at night.
  const md = max(dot(dir, moon), 0);
  const maria = mx_noise_float(cross(dir, moon).mul(55)).mul(0.5).add(0.5);
  const moonDisc = disc(dir, moon, 0.026, aa, 0.75).mul(float(1.05).sub(smoothstep(0.45, 0.75, maria).mul(0.32)));
  const moonGlow = md.pow(60).mul(0.12).add(md.pow(8).mul(0.05));
  const moonLight = vec3(0.86, 0.9, 1.0).mul(moonDisc).add(vec3(0.5, 0.6, 0.9).mul(moonGlow)).mul(U.night.mul(U.night));
  const clear = float(1).sub(a);
  const sky = skyGradient(dir).add(U.sunColor.mul(halo).mul(float(1).sub(a.mul(0.55))));
  return mix(sky, clouds.colour, a)
    .add(U.sunColor.mul(sunDisc).mul(clear.mul(clear)))
    .add(moonLight.mul(clear.mul(0.8).add(0.2)))
    .add(starfield(dir).mul(clear)) as V3;
}

/**
 * The sky as the sea sees it: gradient, sun halo and a cheaper cloud deck (three octaves, no light tap). The
 * reflected ray's footprint is wide wherever waves bend it, so the deck already fades to its mean there.
 */
export function skyReflection(dir: V3): V3 {
  const up = max(dir.y, 0);
  const sd = max(dot(dir, U.sunDir as unknown as V3), 0);
  const clouds = cloudDeck(dir, { octaves: 3, light: false });
  const sky = skyGradient(dir).add(U.sunColor.mul(sunHalo(sd, up)).mul(float(1).sub(clouds.alpha.mul(0.55))));
  return mix(sky, clouds.colour, clouds.alpha.mul(0.85)) as V3;
}
