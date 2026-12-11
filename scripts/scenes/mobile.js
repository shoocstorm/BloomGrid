// Phone HUD check: run with `bun run snap -- --mobile --eval @scripts/scenes/mobile.js --after 1500`.
// window.SHEET = 'pulse' | 'advisor' | 'lens' | 'goals' | 'info' | 'build' | 'dashboard' | 'gesture' picks what to open
// (the first three open the City Pulse console from the top bar on that tab, D-106; 'goals' the Build sheet's Goals tab, D-153).
// SHEET='build' + window.BUILD = 'drag' | 'rotate' | 'gesture' checks the phone build flow (D-265): the preview follows a
// dragged finger and a drag builds nothing; the banner's Rotate turns it; two fingers still pan while the tool is in hand.
(async () => {
  const g = window.bloomgrid;
  document.querySelector('.help-ok')?.click();
  const sheet = window.SHEET ?? 'info';
  const canvas = g.renderer.domElement;
  const touch = (type, id, x, y) =>
    canvas.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, isPrimary: id === 1, button: 0 }));
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  const cursor = () => {
    const c = g.scene.getObjectByName('ghost-cursor');
    return { x: +c.position.x.toFixed(1), z: +c.position.z.toFixed(1), sx: +c.scale.x.toFixed(1), sz: +c.scale.z.toFixed(1) };
  };
  const tabs = { pulse: 0, lens: 1, advisor: 2 };
  if (sheet === 'goals') g.services.get('build').show('goals');
  if (sheet in tabs) {
    if (document.querySelector('.pulse.collapsed')) document.querySelector('.act-pulse').click();
    document.querySelectorAll('.con-tab')[tabs[sheet]]?.click();
    if (sheet === 'lens') g.services.get('overlays').set('ecology');
  }
  if (sheet === 'dashboard') g.services.get('dashboard').toggle();
  if (sheet === 'info') {
    const eid = g.city.buildingEntities()[40];
    g.bus.emit('selection:changed', { eid });
  }
  if (sheet === 'build' && window.BUILD) {
    g.city.credits = Math.max(g.city.credits, 20000);
    g.services.get('construction').startBuilding(window.DEF ?? (window.BUILD === 'rotate' ? 'living-studio' : 'garden-residence'));
    await wait(400);
    const n0 = g.city.buildingEntities().length;
    const before = cursor();
    const r = canvas.getBoundingClientRect();
    if (window.BUILD === 'drag') {
      let x = r.width / 2, y = r.height / 2;
      touch('pointerdown', 1, x, y);
      await wait(80);
      for (let i = 1; i <= 12; i++) {
        x += 9;
        y += 7;
        touch('pointermove', 1, x, y);
        await wait(40);
      }
      touch('pointerup', 1, x, y);
      await wait(400);
    } else if (window.BUILD === 'rotate') {
      const rot0 = g.services.get('construction').state.rot;
      document.querySelector('.mode-bar .mb-act')?.click();
      await wait(350);
      return { rot0, rot1: g.services.get('construction').state.rot, before, after: cursor(), built: g.city.buildingEntities().length - n0, tool: g.tools.active.id };
    } else {
      const view = g.cameraCtl.getView();
      const cx = 195, cy = 420;
      touch('pointerdown', 1, cx - 40, cy);
      touch('pointerdown', 2, cx + 40, cy);
      for (let i = 1; i <= 10; i++) {
        const rr = 40 + i * 8, a = i * 0.04;
        touch('pointermove', 1, cx - rr * Math.cos(a), cy - rr * Math.sin(a));
        touch('pointermove', 2, cx + rr * Math.cos(a), cy + rr * Math.sin(a));
        await wait(20);
      }
      touch('pointerup', 1, 0, 0);
      touch('pointerup', 2, 0, 0);
      await wait(400);
      const after = g.cameraCtl.getView();
      return {
        before: { d: +view.distance.toFixed(1), yaw: +view.yaw.toFixed(2) },
        after: { d: +after.distance.toFixed(1), yaw: +after.yaw.toFixed(2) },
        ghost: cursor(),
        built: g.city.buildingEntities().length - n0,
        tool: g.tools.active.id,
      };
    }
    return { before, after: cursor(), built: g.city.buildingEntities().length - n0, tool: g.tools.active.id };
  }
  if (sheet === 'build') {
    document.querySelector('.build-fab')?.click();
    document.querySelector('.bd-list .card')?.click();
    const r = canvas.getBoundingClientRect();
    touch('pointerdown', 1, r.width / 2, r.height / 2);
    touch('pointerup', 1, r.width / 2, r.height / 2);
  }
  if (sheet === 'gesture') {
    // Pinch out + twist: the camera should zoom in and rotate; tools must not act.
    const before = { d: g.cameraCtl.getView().distance, yaw: g.cameraCtl.getView().yaw };
    const cx = 195, cy = 420;
    touch('pointerdown', 1, cx - 40, cy);
    touch('pointerdown', 2, cx + 40, cy);
    for (let i = 1; i <= 10; i++) {
      const r = 40 + i * 8, a = i * 0.04;
      touch('pointermove', 1, cx - r * Math.cos(a), cy - r * Math.sin(a));
      touch('pointermove', 2, cx + r * Math.cos(a), cy + r * Math.sin(a));
      await new Promise((res) => setTimeout(res, 20));
    }
    touch('pointerup', 1, 0, 0);
    touch('pointerup', 2, 0, 0);
    const after = g.cameraCtl.getView();
    return { before, after: { d: after.distance, yaw: after.yaw }, gesture: g.input.gesture };
  }
  const n = (s) => document.querySelectorAll(s).length;
  const tab = document.querySelector('.con-tab.on')?.title;
  return { sheet, consoleOpen: n('.pulse:not(.collapsed)') === 1, tab, tool: g.tools.active.id };
})();
