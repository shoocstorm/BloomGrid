import { buildings } from '@/content';
import type { GameModule } from '@/game/context';
import { PROJECTS, PROJECT_IDS, projectProgress, projectStatus, projectsInView } from '@/sim/projects';
import { choirAnswers } from '@/sim/promiseState';
import { WONDERS } from '@/sim/wonders';
import { MILESTONES, claimableMilestones, milestoneDone, openMilestones } from '@/sim/milestones';
import { h } from '@/ui/dom';
import { icon } from '@/ui/icons';
import { CHARTERS, claimable } from '@/sim/charters';
import { longTermGoals } from './charters';
import { ReadyCall, projectTime, projectVerb } from './ready';
import './goals.css';

const fmt = (n: number) => Math.round(n).toLocaleString();

/**
 * Goals (Phase 16, D-072): the Build panel's second tab (D-153; it was a City Pulse tab) for a growing city. Unlock projects (Sky-lane charter, the Aeroline,
 * Wake Flora) with their criteria ticked live, cost, duration, a Start button and a progress bar; the sea wonders
 * found and what will reveal the rest; and the fishing fleet's stock and income. Rebuilt at 1 Hz while shown, and
 * on project and wonder events. A city without progression (the showcase) says everything is open. Its badge
 * (projects ready to start + milestones to claim) shows on the tab and on the Build launcher.
 */
export const goalsModule: GameModule = {
  id: 'goals',
  deps: ['build', 'hud'],
  init(ctx) {
    const { city } = ctx;
    const el = h('div', { class: 'goals' });
    const tab = ctx.services.get('build').addTab('goals', 'Goals', 'star', el);
    let key = '';
    // Charters, era, legacy and a challenge (plan v5, Phase 28): every city, the showcase included.
    const long = longTermGoals(ctx);
    const call = new ReadyCall(ctx);
    /** Replays (D-181): every film this city has earned, as one-click chips. */
    const replays = (): HTMLElement[] => {
      // The time-lapse has its own featured card (D-220); the rest are chips.
      const films = (ctx.services.tryGet('moments')?.films() ?? []).filter((f) => f.id !== 'timelapse');
      if (!films.length) return [];
      return [
        h('div', { class: 'pulse-title' }, `Replays · ${films.length}`),
        h(
          'div',
          { class: 'gl-replays' },
          ...films.map((f) =>
            h(
              'button',
              { class: 'gl-replay', title: `Watch “${f.title}” again`, onClick: () => ctx.services.get('moments').replay(f.id) },
              icon(f.icon),
              h('span', {}, f.title),
              icon('play'),
            ),
          ),
        ),
      ];
    };
    const tl = () => ctx.services.tryGet('timelapse');
    /** The time-lapse's featured card (D-220): first in the tab, so the player sees their island's story is there. */
    const feature = (): HTMLElement[] => {
      const c = tl()?.card();
      return c ? [c] : [];
    };
    const filmsKey = () =>
      `${(ctx.services.tryGet('moments')?.films() ?? []).map((f) => f.id).join()}|${tl()?.earned() ? `${tl()!.isNew ? 1 : 0}:${city.day}` : '-'}`;
    /** Read by the 1 Hz refresh: only while its tab is open. */
    const shown = () => tab.selected;

    /**
     * What the tab shows, as text: the tab is rebuilt only when this changes (not every second), and never while
     * the pointer is on one of its buttons, so a Start or Claim press is never swallowed by a rebuild.
     */
    const signature = () => {
      const g = city.growth;
      const firsts = ctx.services.tryGet('juice')?.firsts() ?? [];
      const parts: (string | number)[] = [filmsKey(), ctx.services.tryGet('charm')?.cat.name ?? '', long.signature(), firsts.filter((f) => f.earned).length, g.milestones.length, g.wonders.join(), Math.round(g.fish * 100), city.stats.fishing.toFixed(1), Math.round(g.fishIncome)];
      const view = projectsInView(city);
      parts.push(view.done.join(), view.later, view.next);
      for (const id of view.shown) {
        const st = projectStatus(city, id);
        parts.push(st);
        const run = g.projects.find((r) => r.id === id);
        if (st === 'running' && run) parts.push(Math.round(projectProgress(city, run) * 100), Math.round((run.endTick - city.tick) / 10));
        else if (st !== 'open') parts.push(...PROJECTS[id].criteria(city).map((c) => `${c.ok ? 1 : 0}${c.label}`));
      }
      for (const m of openMilestones(city).slice(0, 4)) {
        const p = m.progress(city);
        parts.push(m.id, Math.round(Math.min(1, p.have / p.need) * 100), milestoneDone(city, m) ? 1 : 0);
      }
      return parts.join('|');
    };

    const render = (force = false) => {
      const g = city.growth;
      el.classList.toggle('gl-open', !g.progression);
      if (!force && el.querySelector('button:hover')) return;
      if (!g.progression) {
        const k = `open|${long.signature()}|${filmsKey()}`;
        if (k === key) return;
        key = k;
        el.replaceChildren(
          ...feature(),
          ...long.render(),
          ...replays(),
          h('div', { class: 'pulse-title' }, 'Unlocks'),
          h(
            'p',
            { class: 'gl-note' },
            'Everything is open in this city: the sky-lanes, the Aeroline, Flora, the Aegis Watch, the Tidesong, the Sky Guard and every sea wonder. Found a fresh island (Settings → Found a new city) to earn them.',
          ),
        );
        return;
      }
      const sig = signature();
      if (sig === key) return;
      key = sig;
      // Only what the city can reach soon (D-180): done ones fold into one line, far ones into a count.
      const view = projectsInView(city);
      const projects = view.shown.map((id) => {
        const def = PROJECTS[id];
        const status = projectStatus(city, id);
        const run = g.projects.find((r) => r.id === id);
        const crit = def.criteria(city);
        const card = h(
          'div',
          { class: `gl-card ${status}` },
          h(
            'div',
            { class: 'gl-head' },
            h('span', { class: 'gl-ico' }, icon(def.icon)),
            h('b', {}, def.name),
            h(
              'span',
              { class: 'gl-state' },
              status === 'open'
                ? 'Done'
                : status === 'running'
                  ? 'Under way'
                  : status === 'ready'
                    ? 'Ready'
                    : 'Locked',
            ),
          ),
          h('p', { class: 'gl-desc' }, def.description),
          h('p', { class: 'gl-unlocks' }, h('span', {}, 'Unlocks '), def.unlocks),
        );
        if (status === 'running' && run) {
          const k = projectProgress(city, run);
          const left = Math.max(0, (run.endTick - city.tick) / 10);
          card.append(
            h('div', { class: 'gl-bar' }, h('i', { style: `width:${Math.round(k * 100)}%` })),
            h(
              'p',
              { class: 'gl-note' },
              `${Math.round(k * 100)}% · ${left > 90 ? `${Math.round(left / 60)} min` : `${Math.round(left)} s`} of sim time left`,
            ),
          );
        } else if (status !== 'open') {
          card.append(
            h(
              'ul',
              { class: 'gl-crit' },
              ...crit.map((c) =>
                h(
                  'li',
                  { class: c.ok ? 'ok' : '' },
                  icon(c.ok ? 'st-ok' : 'st-off'),
                  c.label,
                  // One click to pick up what meets it (D-092).
                  !c.ok && c.build && buildings.has(c.build)
                    ? h(
                        'button',
                        {
                          class: 'gl-do',
                          title: `Build a ${buildings.get(c.build).name}`,
                          // Picking it up switches the panel to its Build tab, on the building's category.
                          onClick: () => {
                            ctx.services.get('build').open(buildings.get(c.build!).category);
                            ctx.services.get('construction').startBuilding(c.build!);
                          },
                        },
                        icon('build'),
                        'Build',
                      )
                    : null,
                ),
              ),
            ),
            h(
              'div',
              { class: 'gl-foot' },
              h('span', {}, def.days > 0 ? `◈${fmt(def.cost)} · ${projectTime(id)} of work` : `◈${fmt(def.cost)}`),
              h(
                'button',
                {
                  class: 'gl-start',
                  disabled: status !== 'ready',
                  title:
                    status === 'ready'
                      ? `${projectVerb(ctx, id)}: start the project`
                      : city.credits < def.cost
                        ? 'Not enough credits'
                        : 'Meet every criterion first',
                  onClick: () => ctx.commands.execute('startProject', { id }),
                },
                // In the project's own words (D-181): "Adopt Mochi", "Wake Flora".
                projectVerb(ctx, id),
              ),
            ),
          );
        }
        return card;
      });
      // Found wonders, then the next two to look for; the rest stay a mystery.
      const unfound = WONDERS.filter((w) => !g.wonders.includes(w.id));
      const hidden = Math.max(0, unfound.length - 2);
      const wonders = WONDERS.filter((w) => g.wonders.includes(w.id) || unfound.indexOf(w) < 2).map((w) => {
        const found = g.wonders.includes(w.id);
        return h(
          'div',
          { class: `gl-wonder ${found ? 'found' : ''}` },
          icon(found ? 'st-ok' : 'st-off'),
          h('b', {}, found ? w.name : '???'),
          h(
            'span',
            {},
            w.choir && !choirAnswers(city) ? (found ? 'Dimmed: a promise is broken' : 'Waiting: a promise is broken') : found ? 'Discovered' : w.hint,
          ),
        );
      });
      // Steward milestones (D-118): the next few, with a Claim button once reached.
      const milestones = openMilestones(city)
        .slice(0, 4)
        .map((m) => {
          const p = m.progress(city);
          const done = milestoneDone(city, m);
          return h(
            'div',
            { class: `gl-ms ${done ? 'ready' : ''}` },
            h('span', { class: 'gl-ico' }, icon(m.icon)),
            h('div', { class: 'gl-ms-text' }, h('b', {}, m.title), h('span', {}, m.hint), h('div', { class: 'gl-bar' }, h('i', { style: `width:${Math.round(Math.min(1, p.have / p.need) * 100)}%` }))),
            done
              ? h(
                  'button',
                  { class: 'gl-start gl-claim', title: 'Claim the reward', onClick: () => ctx.commands.execute('claimMilestone', { id: m.id }, false) },
                  `◈${fmt(m.reward)}`,
                )
              : h('span', { class: 'gl-ms-reward' }, `◈${fmt(m.reward)}`),
          );
        });
      // Firsts (D-173): badges for a fresh island's discoveries; the ones still to find show their title, dimmed.
      const firsts = ctx.services.tryGet('juice')?.firsts() ?? [];
      const firstsEl = firsts.length
        ? [
            h('div', { class: 'pulse-title' }, `Firsts · ${firsts.filter((f) => f.earned).length} / ${firsts.length}`),
            h(
              'div',
              { class: 'gl-firsts' },
              ...firsts.map((f) =>
                h(
                  'span',
                  { class: `gl-first ${f.earned ? 'got' : ''}`, title: f.earned ? f.line : `Not yet: ${f.title}` },
                  icon(f.icon),
                  f.title,
                ),
              ),
            ),
          ]
        : [];
      const s = city.stats;
      const kids: (HTMLElement | null)[] = [
        ...feature(),
        ...long.render(),
        h('div', { class: 'pulse-title' }, `Milestones · ${g.milestones.length} / ${MILESTONES.length}`),
        ...(milestones.length ? milestones : [h('p', { class: 'gl-note' }, 'Every milestone claimed. The island is in good hands.')]),
        ...firstsEl,
        ...replays(),
        h('div', { class: 'pulse-title' }, `Unlock projects · ${view.done.length} / ${PROJECT_IDS.length}`),
        ...projects,
        view.done.length
          ? h('p', { class: 'gl-done' }, icon('st-ok'), h('span', {}, 'Done: '), view.done.map((id) => PROJECTS[id].name).join(' · '))
          : null,
        view.later
          ? h('p', { class: 'gl-note' }, `${view.later} more open up as the island grows${view.next ? ` (the next at ${fmt(view.next)} residents)` : ''}.`)
          : null,
        h('div', { class: 'pulse-title' }, `Sea wonders · ${g.wonders.length} / ${WONDERS.length}`),
        h('div', { class: 'gl-wonders' }, ...wonders),
        h('p', { class: 'gl-note' }, 'The Choir raises wonders only while all Three Promises are kept (City Pulse).'),
        hidden ? h('p', { class: 'gl-note' }, `${hidden} more still hidden in the deep.`) : null,
        h('div', { class: 'pulse-title' }, 'Fishing fleet'),
        h(
          'div',
          { class: 'gl-fish' },
          h('span', {}, 'Fish stock'),
          h('b', {}, `${Math.round(g.fish * 100)}%`),
          h('span', {}, 'Catch'),
          h('b', {}, `+${s.fishing.toFixed(1)}/s`),
          h('span', {}, 'Earned'),
          h('b', {}, `◈${fmt(g.fishIncome)}`),
        ),
      ];
      el.replaceChildren(...kids.filter((x) => x !== null));
      if (g.fish < 0.45)
        el.append(
          h(
            'p',
            { class: 'gl-note warn' },
            'The sea is overfished: fewer boats (or a cleaner coast) let the stock recover.',
          ),
        );
    };

    const badge = () => {
      const g = city.growth;
      const ready =
        (g.progression
          ? PROJECT_IDS.filter((id) => projectStatus(city, id) === 'ready').length + claimableMilestones(city).length
          : 0) +
        CHARTERS.reduce((a, c) => a + (claimable(city, c.id) > 0 ? 1 : 0), 0) +
        // The island's own story, never watched yet (D-220).
        (tl()?.unseen ? 1 : 0);
      tab.setBadge(ready ? String(ready) : '', ready ? 'warn' : '');
      // A project ready to start calls out on every screen (D-181).
      call.tick();
    };
    let timer = 0;
    let wasShown = false;
    ctx.systems.add({
      id: 'goals',
      phase: 'render',
      order: 112,
      update(_c, f) {
        // Fresh the moment the tab is opened, then once a second.
        const now = shown();
        if (now && !wasShown) render();
        wasShown = now;
        timer += f.dt;
        if (timer < 1) return;
        timer = 0;
        badge();
        if (shown()) render();
      },
    });
    for (const ev of [
      'project:start',
      'project:done',
      'wonder:discovered',
      'milestone:claimed',
      'charter:changed',
      'charter:claimed',
      'charter:reached',
      'era:advanced',
      'objective:won',
      'objective:lost',
      'city:reset',
      'load:done',
    ] as const)
      ctx.bus.on(ev, () => ((key = ''), render(true), badge()));
    ctx.bus.on('project:done', ({ id }) =>
      ctx.bus.emit('toast', { text: `✓ ${PROJECTS[id].name} complete: ${PROJECTS[id].unlocks}`, tone: 'ok' }),
    );
    render();
  },
};
