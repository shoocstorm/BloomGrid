// The sky's seabirds (D-263): `window.FLOCK` = 0..5 (which flock), `window.VIEW` = 'flock' (default: the whole flock
// from the steward's angle, above and to the side) | 'above' (one bird from the steward's angle; `window.BIRD` = its
// index, `window.NEAR` = height, default 60, `window.ANGLE` = how far to the side, default 0.5) | 'close' (one bird
// from the side, `NEAR` = distance, default 4) | 'top' (one bird from above) | 'below' (one from beneath) | 'city'
// (the steward's default view). `window.CLOCK` pins the shader clock (`window.RUN = 1` lets it run on from there),
// `window.TIME` (time of day), `window.NIGHT = 1`, `window.HUD = 1` keeps the HUD. The camera follows the bird as the
// clock changes. Use `--after 3000`.
(async () => {
  const g = window.bloomgrid;
  const S = g.city.size;
  g.city.timeOfDay = window.NIGHT ? 0.92 : (window.TIME ?? 0.3);
  if (!window.HUD) document.getElementById('hud')?.classList.add('photo');
  g.engine.speed = 0;
  const c = g.cameraCtl;
  c.cinematic = true;
  const resources = performance.getEntriesByType('resource').map((e) => e.name);
  const { U } = await import(/* @vite-ignore */ resources.find((n) => n.includes('/src/render/uniforms.ts')));
  // Pure helpers: a plain import does.
  const { flockBirds, seabirdAt } = await import('/src/modules/scenery/Seabirds.ts');
  const f = window.FLOCK ?? 0;
  const view = window.VIEW ?? 'flock';
  const i = window.BIRD ?? 0;
  const near = window.NEAR ?? 4;
  const birds = flockBirds(S, (x, z) => g.city.grid.heightAt(x, z))[f];
  const t0 = performance.now();
  // The flock is strung out along its way round: frame the birds' middle, not the circle's centre.
  const middle = (t) => {
    const m = [0, 0, 0];
    for (const b of birds) {
      const p = seabirdAt(b, t);
      for (let k = 0; k < 3; k++) m[k] += p[k] / birds.length;
    }
    return m;
  };
  const frame = (t) => {
    const p = seabirdAt(birds[i], t);
    const m = middle(t);
    const [d, a] = [window.NEAR ?? 60, window.ANGLE ?? 0.5];
    const eye = {
      flock: [m[0] + 70, m[1] + 75, m[2] + 70],
      above: [p[0] + d * a, p[1] + d, p[2] + d * a],
      close: [p[0] + near, p[1] + near * 0.12, p[2] + near],
      top: [p[0] + 0.02, p[1] + near, p[2] + near * 0.12],
      below: [p[0] + 0.02, p[1] - near, p[2] + near * 0.12],
    }[view];
    if (!eye) return p;
    const look = view === 'flock' ? m : p;
    g.camera.position.set(...eye);
    g.camera.lookAt(...look);
    c.target.set(...look);
    return p;
  };
  let lastShown = 0;
  let last;
  let lastDt = 1 / 60;
  const pin = () => {
    // The engine advances the clock by a frame after this, so frame the bird where the next frame draws it.
    const shown = U.clock.value;
    if (window.CLOCK !== undefined) U.clock.value = window.CLOCK + (window.RUN ? (performance.now() - t0) / 1000 : 0);
    else if (shown - lastShown < 1) lastDt = Math.max(1e-3, shown - lastShown);
    lastShown = shown;
    last = frame(window.CLOCK !== undefined && !window.RUN ? shown : U.clock.value + lastDt);
    requestAnimationFrame(pin);
  };
  pin();
  await new Promise((r) => setTimeout(r, 1500));
  return { birds: birds.length, at: last?.map((x) => +x.toFixed(2)), middle: middle(U.clock.value).map((x) => +x.toFixed(1)) };
})();
