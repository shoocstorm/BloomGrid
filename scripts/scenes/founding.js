// "First Light" (D-183/D-184), the founding film, on `?scenario=fresh-island&nowizard` (`--after 8000`): plays it as
// a replay and freezes it `window.AT` ms in (its clock and every CSS animation), so the capture shows that exact
// moment (headless screenshots land seconds late otherwise). Chapters (D-251, 3D on location): ~3500 I The Storm,
// ~11500 dawn among the columns, ~16000 II The Light (lit ~19500), ~23500 the boats, ~28500 the cat on the bow,
// ~32500 III The Seed, ~37500 the child, ~42500 the vault opens, ~45500 the grid, ~49500 IV The Compact,
// ~56500 Island OS, ~59500 the name.
// `window.INSTANT = 1` plays it as a founding does (opening on black); `window.NAME` renames the city first; `window.GALLERY = 'cat' | 'film:founding'`
// opens that gallery exhibit instead (`window.LEVEL` for the cat's coat). Evaluated by scripts/snap.mjs.
(async () => {
  const g = window.bloomgrid;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  if (window.GALLERY) {
    g.services.get('gallery').open(window.GALLERY, window.LEVEL ?? 0);
    await wait(window.AT ?? 2500);
    return { exhibit: document.querySelector('.gal-flat')?.innerText?.slice(0, 200) };
  }
  // The app's own module instance (a plain import would load a second copy).
  const url = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/src/modules/tutorial/founding.ts'));
  if (window.NAME) g.commands.execute('nameCity', { name: window.NAME }, false);
  const t0 = performance.now();
  if (window.INSTANT) (await import(url ?? '/src/modules/tutorial/founding.ts')).playFounding(g, () => {}, { instant: true });
  else g.services.get('moments').replay('founding');
  await wait((window.AT ?? 9000) - (performance.now() - t0));
  // Freeze the film (its clock, the 3D stage's, and the CSS) at this moment.
  g.services.get('moments').clock.held = true;
  for (const a of document.getAnimations()) a.pause();
  const root = document.querySelector('.reel.ftl');
  return { stages: root?.className, caption: document.querySelector('.reel-cap')?.textContent, time: g.services.get('world').timeOverride };
})();
