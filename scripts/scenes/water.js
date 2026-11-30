// The sea close up (D-260): a grazing view over open water toward the sun, the south shore, or the
// overview. `window.VIEW` = 'grazing' (default) | 'shore' | 'overview'; `window.TIME` (time of day, 0.282
// is the morning gold), `window.NIGHT = 1`, `window.STORM` / `window.RAIN` / `window.ALGAE` 0..1 (pinned
// render-only), `window.CLOCK` pins the shader clock (waves roll on `U.clock`), `window.HUD = 1` keeps the
// HUD, `window.NEAR` / `window.YAW` / `window.PITCH` trim the camera. Use `--after 6000`.
(async () => {
  const g = window.bloomgrid;
  g.city.timeOfDay = window.NIGHT ? 0.92 : (window.TIME ?? 0.3);
  if (!window.HUD) document.getElementById('hud')?.classList.add('photo');
  g.engine.speed = 0;
  const c = g.cameraCtl;
  c.cinematic = true;
  // grazing: low over the water south of the island, looking toward the morning sun (glitter path).
  // shore: at the waterline by Bloomtopia's bridge. overview: the whole island from height.
  const eye = { grazing: [200, 2.6, 400], shore: [252, 1.6, 470], overview: [256, 330, 256] }[window.VIEW ?? 'grazing'];
  const look = { grazing: [330, 0.5, 480], shore: [252, 1, 404], overview: [256, 0, 280] }[window.VIEW ?? 'grazing'];
  if (window.NEAR) eye[1] = window.NEAR;
  g.camera.position.set(...eye);
  g.camera.lookAt(...look);
  c.target.set(look[0], look[1], look[2]);
  // Pin weather and the clock with the app's own uniforms module (a fresh import is a second instance, §8).
  const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/render/uniforms.ts'));
  const { U } = await import(/* @vite-ignore */ url);
  const t0 = performance.now();
  const pin = () => {
    if (window.STORM !== undefined) U.storm.value = window.STORM;
    if (window.RAIN !== undefined) U.rain.value = window.RAIN;
    if (window.ALGAE !== undefined) U.algae.value = window.ALGAE;
    if (window.CLOCK !== undefined) U.clock.value = window.CLOCK + (window.RUN ? (performance.now() - t0) / 1000 : 0);
    requestAnimationFrame(pin);
  };
  pin();
  await new Promise((r) => setTimeout(r, 3000));
  return { draws: g.renderer.info.render.drawCalls, tris: g.renderer.info.render.triangles };
})();
