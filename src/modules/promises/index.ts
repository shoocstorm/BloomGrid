import type { GameModule } from '@/game/context';
import { settleClock } from '@/game/settle';
import { isOpen } from '@/sim/growthState';
import { PROMISES, promiseReading } from '@/sim/promises';
import { PROMISE_IDS, choirAnswers, type ShortcutId } from '@/sim/promiseState';
import { h, setText } from '@/ui/dom';
import { icon } from '@/ui/icons';
import './promises.css';

/**
 * The Three Promises on screen (plan v9): a card in City Pulse with how each one stands, a notice when one breaks
 * or is mended, and one warning the first time the city tries each of Halcyon's shortcuts (Flora's, once she is
 * awake). Reads `sim/promises.ts`; changes nothing.
 */
const ICONS = { reef: 'drops', catch: 'food', shore: 'wave' } as const;
const STANDING = { kept: 'Kept', strained: 'Strained', broken: 'Broken' } as const;

/** What is said the first time: Flora's words, and the narrator's before she wakes. Neither names Meridian. */
const WARNINGS: Record<ShortcutId, { flora: string; plain: string }> = {
  'reef-lime': {
    flora: 'The reef is your wall. In a day or two you will have sold it.',
    plain: 'The kilns are lit. The drowned city burned its reef for lime, too.',
  },
  'concord-wall': {
    flora: 'It will work this year. The drowned city said that every year.',
    plain: 'The wall is up. The drowned city built one more wall every time.',
  },
  reclaim: {
    flora: 'That ground was the sea’s. Parks and mangroves will sit on it happily; a building there breaks a promise.',
    plain: 'New land, taken from the sea. Parks and mangroves may sit on it; a building there breaks a promise.',
  },
};

export const promisesModule: GameModule = {
  id: 'promises',
  deps: ['hud', 'pulse'],
  init(ctx) {
    const rows = PROMISE_IDS.map((id) => {
      const standing = h('b', { class: 'prm-standing' });
      const reading = h('small');
      const mend = h('p', { class: 'prm-mend' }, PROMISES[id].mend);
      const el = h(
        'div',
        { class: 'prm-row', title: PROMISES[id].line },
        h('span', { class: 'prm-ic' }, icon(ICONS[id])),
        h('div', { class: 'prm-text' }, h('span', {}, PROMISES[id].name), reading, mend),
        standing,
      );
      return { id, el, standing, reading, mend };
    });
    const note = h('small', { class: 'prm-note' });
    const card = h(
      'div',
      { class: 'pulse-sec prm' },
      h('div', { class: 'pulse-title' }, 'Three Promises'),
      ...rows.map((r) => r.el),
      note,
    );
    const body = ctx.services.get('pulse').body;
    // Under System health and Coming up: a standing to check, not an alarm to lead with.
    body.insertBefore(card, body.children[2] ?? null);

    let timer = 1;
    ctx.systems.add({
      id: 'promises.card',
      phase: 'render',
      order: 111,
      update: (c, f) => {
        timer += f.dt;
        if (timer < 0.5 || !card.offsetParent) return;
        timer = 0;
        for (const r of rows) {
          const { standing, reading } = promiseReading(c.city, r.id);
          r.el.dataset.standing = standing;
          setText(r.standing, STANDING[standing]);
          setText(r.reading, reading);
          r.mend.hidden = standing !== 'broken';
        }
        setText(
          note,
          choirAnswers(c.city)
            ? 'The Choir answers a city that keeps all three.'
            : 'The Choir is quiet: no new wonders, dim lights, open Tide Gates.',
        );
      },
    });

    const settling = settleClock(ctx);
    ctx.bus.on('promise:changed', ({ id, kept }) => {
      // Only a growing island is judged, and a city still settling is not news.
      if (!ctx.city.growth.progression || settling()) return;
      ctx.bus.emit('toast', {
        text: kept
          ? `✓ Promise kept again: ${PROMISES[id].name.toLowerCase()}`
          : `⚠ A promise is broken: ${PROMISES[id].name.toLowerCase()}. City Pulse shows how to mend it.`,
        tone: kept ? 'ok' : 'bad',
      });
    });
    ctx.bus.on('shortcut:taken', ({ id }) => {
      if (ctx.loading) return;
      const awake = ctx.city.growth.progression && isOpen(ctx.city.growth, 'flora');
      const w = WARNINGS[id];
      ctx.bus.emit('toast', { text: awake ? `Flora: “${w.flora}”` : w.plain, tone: 'info' });
    });
  },
};
