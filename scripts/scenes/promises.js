// The Three Promises (plan v9): `bun run snap -- --path "/?scenario=fresh-island&nowizard" --eval
// @scripts/scenes/promises.js --after 3000`. Lights the reef-lime kilns, lands reclaimed ground with a home on it and
// opens City Pulse. `window.VIEW` = 'pulse' (default: the card) | 'policies' (Halcyon's road) | 'gates' (the Tide
// Gates, dimmed; `window.KEEP = 1` for them lit; `window.NIGHT = 1`).
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  while (!document.body.classList.contains('booted')) await wait(200);
  await wait(1500);
  document.querySelector('.help-ok')?.click();
  const g = window.bloomgrid;
  const c = g.city;
  c.credits = 1e6;
  c.stats.population = Math.max(c.stats.population, 600);
  const view = window.VIEW ?? 'pulse';
  if (!window.KEEP) {
    g.commands.execute('setPolicy', { id: 'reef-lime', on: true });
    c.promises.reef = 0.42;
    c.growth.fish = 0.34;
  }
  if (view === 'gates') {
    if (!c.growth.wonders.includes('tideGates')) c.growth.wonders.push('tideGates');
    g.bus.emit('stats:updated');
    g.engine.speed = 1;
    await wait(6000);
    g.city.timeOfDay = window.NIGHT ? 0.92 : 0.4;
    g.engine.speed = 0;
    document.getElementById('hud')?.classList.add('photo');
    const S = c.size;
    const at = { x: 0.14 * S, y: 6, z: 0.92 * S };
    const cam = g.cameraCtl;
    cam.cinematic = true;
    cam.target.set(at.x, at.y, at.z);
    g.camera.position.set(at.x + Math.sin(0.8) * 90, at.y + 28, at.z + Math.cos(0.8) * 90);
    g.camera.lookAt(at.x, at.y, at.z);
    await wait(1500);
  } else {
    g.services.get('pulse').show(view === 'policies' ? 'policies' : 'pulse');
    await wait(1500);
    const pane = document.querySelector(view === 'policies' ? '.p-policies' : '.p-pulse');
    const target = document.querySelector(view === 'policies' ? '.pol-road' : '.prm');
    if (pane && target) target.scrollIntoView({ block: view === 'policies' ? 'start' : 'center' });
    await wait(600);
  }
  return JSON.stringify({ broken: c.promises.broken, reef: c.promises.reef, fish: c.growth.fish, taken: c.promises.taken });
})();
