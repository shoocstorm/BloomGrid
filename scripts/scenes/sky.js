// The sky and its clouds (D-261): `window.VIEW` = 'horizon' (default: low over the south sea, looking up toward the
// sun across the cloud deck) | 'city' (a typical steward's view with sky above the island) | 'up' (straight into the
// high cloud) | 'away' (back to the sun: lit cloud faces) | 'moon' (from the
// sea, aimed at the moon: use with `NIGHT`). `window.TIME` (time of day: 0.27 sunrise gold, 0.5 noon,
// 0.72 dusk), `window.NIGHT = 1`, `window.STORM` 0..1 (pinned render-only), `window.CLOCK` pins the shader clock
// (`window.RUN = 1` lets it run from there), `window.HUD = 1` keeps the HUD. Use `--after 6000`.
(async () => {
  const g = window.bloomgrid;
  g.city.timeOfDay = window.NIGHT ? 0.92 : (window.TIME ?? 0.3);
  if (!window.HUD) document.getElementById('hud')?.classList.add('photo');
  g.engine.speed = 0;
  const c = g.cameraCtl;
  c.cinematic = true;
  const view = window.VIEW ?? 'horizon';
  const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/render/uniforms.ts'));
  const { U } = await import(/* @vite-ignore */ url);
  if (view === 'moon') await new Promise((r) => setTimeout(r, 300)); // let the atmosphere place the moon
  const eye = { horizon: [200, 6, 420], city: [140, 120, 470], up: [256, 20, 256], away: [330, 8, 480], moon: [250, 6, 500] }[view];
  const m = U.moonDir?.value ?? { x: 0, y: 1, z: 0 };
  const look = {
    horizon: [330, 60, 520],
    city: [256, 30, 230],
    up: [420, 300, 330],
    away: [200, 50, 380],
    moon: [eye[0] + m.x * 300, eye[1] + m.y * 300, eye[2] + m.z * 300],
  }[view];
  g.camera.position.set(...eye);
  g.camera.lookAt(...look);
  c.target.set(look[0], look[1], look[2]);
  const t0 = performance.now();
  const pin = () => {
    if (window.STORM !== undefined) U.storm.value = window.STORM;
    if (window.CLOCK !== undefined) U.clock.value = window.CLOCK + (window.RUN ? (performance.now() - t0) / 1000 : 0);
    requestAnimationFrame(pin);
  };
  pin();
  await new Promise((r) => setTimeout(r, 3000));
  return { draws: g.renderer.info.render.drawCalls, tris: g.renderer.info.render.triangles };
})();
