import { DataTexture, LinearFilter, Mesh, MeshStandardNodeMaterial, PlaneGeometry, RGBAFormat, ClampToEdgeWrapping } from 'three/webgpu';
import type { Node } from 'three/webgpu';
import {
  abs,
  cameraPosition,
  color,
  cos,
  dot,
  float,
  floor,
  fract,
  fwidth,
  hash,
  length,
  max,
  mix,
  mx_noise_float,
  normalize,
  positionLocal,
  positionWorld,
  pow,
  reflect,
  sin,
  smoothstep,
  texture,
  transformNormalToView,
  vec2,
  vec3,
} from 'three/tsl';
import type { Grid } from '@/sim/Grid';
import { U } from '@/render/uniforms';

/**
 * Stylised water: depth-tinted from a baked terrain-height texture (so the surface can rise for
 * floods: depth = water level − ground), an algal-bloom tint, and a sum of directional gravity waves
 * that displace the mesh (the swell) and bend the normals (the chop, where the glitter's slope lives).
 * Weather shows on the surface: storms raise and whiten the sea, rain pocks it with spreading rings.
 * D-120: open water mirrors the live sky — the reflected ray samples the same horizon→zenith gradient
 * the sky dome draws, plus a sun halo — a glitter path blooms at low sun, and a foam line washes up
 * and back over the shallows. Waves animate on `U.clock`, so films, the pause and the scripted demo
 * all step the sea together with the whales, ferries and pods (which the CPU mirrors on it).
 */
/** Stylised gravity for wave dispersion (ω = √(g·k)): a slow, storybook swell. */
const GRAVITY = 3.2;
/** One directional wave: travel direction (normalised), wavelength and design slope amplitude (a·k). */
interface WaveDef {
  readonly dir: readonly [number, number];
  readonly len: number;
  readonly slope: number;
}
/** Long swell, displaced in the mesh: silhouette, shore run-up, crest light. Wavelengths ≥ 4 mesh cells. */
const SWELL: readonly WaveDef[] = [
  { dir: [0.94, 0.34], len: 46, slope: 0.0075 },
  { dir: [-0.42, 0.91], len: 30, slope: 0.009 },
  { dir: [0.37, -0.93], len: 26, slope: 0.0082 },
];
/** Chop, fragment normals only: the short waves own the glint (physically, glint slope lives here). */
const CHOP: readonly WaveDef[] = [
  { dir: [0.83, 0.56], len: 13, slope: 0.05 },
  { dir: [-0.68, -0.73], len: 7.5, slope: 0.034 },
  { dir: [0.11, 0.99], len: 4.7, slope: 0.021 },
];
/** Peak height of the swell sum (world units); crest masks normalise on it. */
const SWELL_H = SWELL.reduce((s, w) => s + w.slope / ((2 * Math.PI) / w.len), 0);
/** Surface mesh cells per side: every swell wavelength stays ≥ 4 cells, so displacement never aliases. */
const SEGS = 320;

/** Beyond the map's UV square the depth texture clamps to its edge: open water there counts as deep, so
 *  the waves (and only the waves) keep rolling past the horizon. Call with the stage's own coordinates. */
function outsideMask(x: Node<'float'>, z: Node<'float'>): Node<'float'> {
  const half = U.mapSize.mul(0.5);
  return smoothstep(half, half.add(8), max(abs(x.sub(half)), abs(z.sub(half))));
}

/** Height and analytic xz-slope of a wave sum. Constants fold at build time; `amp` scales both together. */
function waveField(
  x: Node<'float'>,
  z: Node<'float'>,
  waves: readonly WaveDef[],
  amp: Node<'float'>,
): { h: Node<'float'>; sx: Node<'float'>; sz: Node<'float'> } {
  let h: Node<'float'> = float(0);
  let sx: Node<'float'> = float(0);
  let sz: Node<'float'> = float(0);
  for (const w of waves) {
    const k = (2 * Math.PI) / w.len;
    const phase = x.mul(w.dir[0]).add(z.mul(w.dir[1])).mul(k).sub(U.clock.mul(Math.sqrt(GRAVITY * k)));
    h = h.add(sin(phase).mul(w.slope / k));
    sx = sx.add(cos(phase).mul(w.slope * w.dir[0]));
    sz = sz.add(cos(phase).mul(w.slope * w.dir[1]));
  }
  return { h: h.mul(amp), sx: sx.mul(amp), sz: sz.mul(amp) };
}

/** Re-bakes the ground-height texel rectangle the water shader reads (after terrain edits). */
export function updateWaterDepth(water: Mesh, grid: Grid, x0 = 0, z0 = 0, x1 = grid.w, z1 = grid.h): void {
  const tex = water.userData.depth as DataTexture;
  const data = tex.image.data as Uint8Array;
  const W = grid.w + 1;
  for (let z = Math.max(0, z0); z <= Math.min(grid.h, z1); z++)
    for (let x = Math.max(0, x0); x <= Math.min(grid.w, x1); x++) {
      const h = grid.corner(x, z);
      // Encoded ground height: (h + 4) / 8 covers -4..4 world units.
      data[(z * W + x) * 4] = Math.round(Math.max(0, Math.min(1, (h + 4) / 8)) * 255);
      data[(z * W + x) * 4 + 3] = 255;
    }
  tex.needsUpdate = true;
}

export function createWater(grid: Grid): Mesh {
  const W = grid.w + 1;
  const data = new Uint8Array(W * W * 4);
  const tex = new DataTexture(data, W, W, RGBAFormat);
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.wrapS = tex.wrapT = ClampToEdgeWrapping;
  tex.needsUpdate = true;

  // No depth write: fish drawn after the water show through it, tinted by their depth (D-126). Nothing else
  // transparent sits below the surface.
  const m = new MeshStandardNodeMaterial({ roughness: 0.06, metalness: 0.15, transparent: true, depthWrite: false });
  const x = positionWorld.x;
  const z = positionWorld.z;
  const mapUV = vec2(x, z).div(U.mapSize);
  const ground = texture(tex, mapUV).r.mul(8).sub(4);
  const depthRaw = U.waterLevel.sub(ground); // world units; negative under land
  const depth = depthRaw.div(2).clamp(0, 1); // the colour ramp's normalised depth, as before
  // Waves die at the waterline (crests never stand above the beach they wash onto) and grow offshore.
  const damp = smoothstep(0.04, 0.6, max(depthRaw, outsideMask(x, z)));
  const swellAmp = float(1).add(U.storm.mul(2.0));

  // ── Displacement (vertex) ── the same wave sum the fragment evaluates, damped the same way, so the
  // normals always match the geometry. Vertex-stage texture reads sample at level 0 on both backends,
  // and every input comes from `positionLocal` (referencing `positionWorld` here would be a cycle).
  const wx = positionLocal.x.add(grid.w / 2);
  const wz = positionLocal.z.add(grid.h / 2);
  const groundV = texture(tex, vec2(wx, wz).div(U.mapSize)).r.mul(8).sub(4);
  const dampV = smoothstep(0.04, 0.6, max(U.waterLevel.sub(groundV), outsideMask(wx, wz)));
  const swellV = waveField(wx, wz, SWELL, swellAmp.mul(dampV));
  m.positionNode = positionLocal.add(vec3(float(0), swellV.h, float(0)));

  // ── Normals (fragment) ── swell + chop slopes; chop fades to the mean slope before it is sub-pixel
  // (D-064) and storms steepen it. The roughness ramp below takes over for the lost slope energy.
  // World units per pixel: fine patterns fade to their mean before they turn sub-pixel and shimmer (D-064).
  const px = max(fwidth(x), fwidth(z));
  const chopFade = smoothstep(1.8, 0.45, px);
  const swell = waveField(x, z, SWELL, swellAmp.mul(damp));
  const chop = waveField(x, z, CHOP, float(1).add(U.storm.mul(1.5)).mul(chopFade));
  const n = normalize(vec3(swell.sx.add(chop.sx).negate(), float(1), swell.sz.add(chop.sz).negate()));
  m.normalNode = transformNormalToView(n);
  // Crest height −1..1 of the swell sum: foam, whitecaps and the night crest glow key on it.
  const hN = swell.h.div(float(SWELL_H).mul(swellAmp));

  // Storms speed the ripples up and raise them.
  const ripple = mx_noise_float(vec3(x.mul(0.6), U.clock.mul(0.35), z.mul(0.6)));
  const ripple2 = mx_noise_float(vec3(x.mul(2.2), U.clock.mul(0.8), z.mul(2.2)));
  // The Natural style (D-243): a greener, less luminous shallows and a deep blue-black sea.
  const shallow = mix(color(0x7fe3d2), color(0x4f9f94), U.realism);
  const deep = mix(color(0x1d6a86), color(0x0b3249), U.realism);
  // Algal bloom: slow-drifting patches with streaks of scum, not a flat tint.
  const patch = smoothstep(-0.25, 0.45, mx_noise_float(vec3(x.mul(0.03), U.clock.mul(0.015), z.mul(0.03))));
  const streak = smoothstep(0.35, 0.7, mx_noise_float(vec3(x.mul(0.14), U.clock.mul(0.03), z.mul(0.5)))).mul(
    smoothstep(1.2, 0.3, px),
  );
  const algae = U.algae.mul(patch.mul(0.75).add(0.2)).add(U.algae.mul(streak).mul(patch).mul(0.3)).min(float(0.95));
  const calm = mix(mix(shallow, deep, smoothstep(0.0, 0.7, depth)), color(0x5aa83e), algae.mul(0.7));
  // Stormy sea: darker, slate grey.
  // At night the water goes dark and deep (D-230): moonlight is bright for play (D-203), and the pale shallows lit by
  // it read as daytime turquoise, the brightest thing in a night frame. Lamps and windows should outshine the sea.
  const base = mix(calm, color(0x2a4a57), U.storm.mul(0.45)).mul(mix(float(1), vec3(0.27, 0.33, 0.44), U.night));
  // Caustic shimmer on the shallows: an artistic animated pattern brightening the thin water over sand
  // (not a refraction-Jacobian caustic), gone with depth, night and pixel size.
  const caustic = smoothstep(0.25, 0.75, mx_noise_float(vec3(x.mul(1.3), U.clock.mul(0.55), z.mul(1.3))))
    .mul(smoothstep(0.03, 0.14, depthRaw))
    .mul(smoothstep(0.7, 0.25, depthRaw))
    .mul(U.night.oneMinus())
    .mul(smoothstep(1.0, 0.3, px));
  // Light through the crests toward a low sun: turquoise backs the waves the viewer looks across
  // (an artistic single-scatter stand-in, not a volume integrator).
  const view = normalize(cameraPosition.sub(positionWorld));
  const toward = pow(max(dot(view, U.sunDir).negate(), 0), 3);
  const sss = smoothstep(0.22, 0.7, hN).mul(toward).mul(U.night.oneMinus()).mul(U.storm.oneMinus());
  // Rain rings: one drop per 1.6-unit cell at a time, each ring spreads and fades, then restarts elsewhere.
  const cellUV = vec2(x, z).div(1.6);
  const cell = floor(cellUV);
  const seed = hash(cell.x.mul(157).add(cell.y.mul(311)).add(1000));
  const phase = fract(U.clock.mul(1.1).add(seed));
  const off = vec2(hash(seed.mul(997).add(1)), hash(seed.mul(613).add(7))).sub(0.5).mul(0.5);
  const dist = length(fract(cellUV).sub(0.5).sub(off));
  const ring = smoothstep(0.05, 0.0, dist.sub(phase.mul(0.42)).abs())
    .mul(phase.oneMinus())
    .mul(U.rain)
    .mul(smoothstep(0.12, 0.04, px));
  // Ripples fade with depth so open ocean reads calm from the overview camera.
  const rippleAmt = mix(float(0.04), float(0.012), smoothstep(0.3, 1.0, depth)).mul(U.storm.mul(1.6).add(1));
  // Shore foam: a wet band the swell runs onto — the wave height carries it up the sand and off again.
  const runup = depthRaw.sub(swell.h);
  const foam = smoothstep(0.17, 0.02, runup).mul(smoothstep(-0.25, 0.5, ripple2));
  // Whitecaps on open water in a storm: the swell's own crests, broken up by the chop.
  const caps = smoothstep(0.28, 0.62, hN)
    .mul(smoothstep(0.1, 0.5, depth))
    .mul(U.storm.sub(0.25).max(0).mul(1.5).min(1))
    .mul(smoothstep(-0.2, 0.5, ripple2))
    .mul(smoothstep(2.5, 0.8, px));
  // Shore wash: a foam line that runs up the shallows and slips back (≈11 s), broken by the ripples.
  const washAt = sin(U.clock.mul(0.55).add(x.mul(0.045)).add(z.mul(0.03))).mul(0.07).add(0.11);
  const wash = smoothstep(0.028, 0.0, abs(depthRaw.sub(washAt).add(ripple.mul(0.016))))
    .mul(smoothstep(0.26, 0.08, depthRaw))
    .mul(smoothstep(-0.3, 0.4, ripple2))
    .mul(smoothstep(1.2, 0.4, px));
  const white = foam.mul(0.8).add(caps.mul(0.45)).add(wash.mul(0.55)).min(float(1));
  // Sky reflection: the reflected ray samples the sky dome's own gradient (horizon → zenith by
  // elevation) with a forward-scatter halo round the sun — dusk seas blush where the sky does.
  const rv = reflect(view.negate(), n);
  const rElev = max(rv.y, 0);
  const skyGrad = mix(U.horizon, U.zenith, pow(rElev, 0.5));
  const sd = max(dot(rv, U.sunDir), 0);
  const halo = pow(sd, 10).mul(0.28).add(pow(sd, 80).mul(0.9));
  const skyCol = skyGrad
    .add(U.sunColor.mul(halo).mul(mix(float(1), float(0.15), U.night)))
    .mul(mix(float(1), float(0.55), U.storm));
  // Schlick's water fresnel (≈2 % head-on, a mirror at grazing angles) on the wave normal; the
  // storybook style keeps its softer curve (D-243), and shallows read as bottom, not mirror.
  const facing = float(1).sub(max(dot(n, view), 0));
  const fres = mix(pow(facing, 4).mul(0.62).add(0.035), pow(facing, 5).mul(0.92).add(0.02), U.realism).mul(
    smoothstep(0.15, 0.6, depth),
  );
  const lit = mix(
    base
      .add(ripple.mul(rippleAmt))
      .add(vec3(caustic).mul(0.13))
      .add(color(0x18bfae).mul(sss).mul(0.55))
      .add(ring.mul(0.22)),
    skyCol,
    fres.mul(float(1).sub(U.storm.mul(0.5))),
  );
  m.colorNode = mix(lit, mix(color(0xf4fffb), color(0x8fb4c4), U.night.mul(0.6)), white);
  // Sun glitter: a path of sparkles toward a low sun, broken by the ripples and faded before it is
  // sub-pixel; at night it dims to a moon path (the atmosphere points `sunDir` at the moon then).
  const lowSun = smoothstep(0.85, 0.1, U.sunDir.y).mul(0.7).add(0.3);
  const glint = pow(max(dot(rv, U.sunDir), 0), 90)
    .mul(smoothstep(0.1, 0.55, ripple2))
    .mul(mix(float(1), float(0.22), U.night))
    .mul(U.storm.oneMinus())
    .mul(lowSun)
    .mul(smoothstep(1.5, 0.4, px));
  // Bioluminescence: the crest tops glow faint cyan at night, tracing the swell in the dark.
  const crestBio = smoothstep(0.32, 0.68, hN).mul(U.night).mul(smoothstep(0.1, 0.5, depth)).mul(smoothstep(2.5, 0.8, px));
  m.opacityNode = smoothstep(0.0, 0.08, depth).mul(0.75).add(0.2).add(foam.mul(0.3)).min(float(0.96));
  // Unresolved waves become roughness (D-064): far water and storms lose the tight mirror.
  m.roughnessNode = float(0.05)
    .add(U.storm.mul(0.28))
    .add(ring.mul(0.25))
    .add(smoothstep(0.5, 2.2, px).mul(0.16));
  m.emissiveNode = color(0x2fd0ff)
    .mul(U.night)
    .mul(0.025)
    .add(color(0x9ff7ff).mul(foam.add(wash.mul(0.5))).mul(U.night).mul(0.18))
    .add(color(0x53e8d8).mul(crestBio).mul(0.1))
    .add(U.sunColor.mul(glint).mul(1.1));

  const geo = new PlaneGeometry(grid.w * 4, grid.h * 4, SEGS, SEGS).rotateX(-Math.PI / 2);
  const mesh = new Mesh(geo, m);
  mesh.position.set(grid.w / 2, 0, grid.h / 2); // y follows U.waterLevel (floods)
  mesh.receiveShadow = true;
  mesh.name = 'water';
  mesh.userData.depth = tex;
  updateWaterDepth(mesh, grid);
  mesh.renderOrder = 1;
  return mesh;
}
