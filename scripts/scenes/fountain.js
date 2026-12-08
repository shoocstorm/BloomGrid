// The Solstice Fountain close up (D-264). `window.SHOW` = 0..4 picks the show on stage (0 Ring of Arches, 1 Dancing
// Jets, 2 Tiered Cascade, 3 Crown Geyser, 4 Lumen Mist; default 0), `window.T` the seconds into it (default 6).
// `window.NIGHT = 1` lights the city for the mist and the lamp caps, `window.YAW` / `window.PITCH` / `window.NEAR`
// frame it (defaults 0.6 / 0.28 / 13), `window.HUD = 1` keeps the HUD. Holds the simulation still. Use `--after 6000`.
(async () => {
  const g = window.bloomgrid;
  const c = g.city;
  const eid = c.buildingEntities().find((e) => c.buildingDef(e).id === 'solstice-fountain');
  if (eid === undefined) return { error: 'no solstice-fountain in this city' };
  const rec = c.buildingRecord(eid);
  const [cx, cz] = [rec.x + 1.5, rec.z + 1.5];
  const cy = c.grid.padOver(rec.x, rec.z, 3, 3) + 0.6;
  c.timeOfDay = window.NIGHT ? 0.92 : (window.TIME ?? 0.4);
  if (!window.HUD) document.getElementById('hud')?.classList.add('photo');
  g.engine.speed = 0;
  const cam = g.cameraCtl;
  const [yaw, pitch, d] = [window.YAW ?? 0.6, window.PITCH ?? 0.28, window.NEAR ?? 13];
  cam.cinematic = true;
  cam.target.set(cx, cy, cz);
  g.camera.position.set(cx + Math.sin(yaw) * Math.cos(pitch) * d, cy + Math.sin(pitch) * d, cz + Math.cos(yaw) * Math.cos(pitch) * d);
  g.camera.lookAt(cx, cy, cz);
  // Pin the app's own uniforms module (a fresh import is a second instance, see AGENTS.md §8): the show clock.
  const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/render/uniforms.ts'));
  const { U } = await import(url);
  const clock = (window.SHOW ?? 0) * 12 + (window.T ?? 6);
  const pin = () => {
    U.clock.value = clock;
    requestAnimationFrame(pin);
  };
  pin();
  await new Promise((r) => setTimeout(r, 2500));
  return { eid, draws: g.renderer.info.render.drawCalls, clock };
})();
