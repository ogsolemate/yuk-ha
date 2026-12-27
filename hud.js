// The words on top of the 3D picture (task 13): a sign in each top corner for the numbers, and one message
// between them with the big 3-2-1 countdown in a ring that fills up (16 Dec: user's sketch). Big enough to read from the chair, about 1.5 m away.

import { messageFor, passed } from './ships.js';
import { RING } from './look.js';

// The message's colour (look.js): green = leg up, blue = relax and well done (no yellow: user, 16 Dec), red = mistake.
const COLOURS = { go: 'green', hold: 'green', good: 'blue', bad: 'red' };

const STYLE = `
  .hud { position: absolute; inset: 0; container-type: size; pointer-events: none; text-align: center; }
  .hud .count { position: absolute; top: 2cqw; padding: 1.5cqw 2.7cqw 1.6cqw; font-size: 3.1cqw; font-weight: 500; line-height: 1.15; white-space: nowrap; }
  .hud .count.bridge { left: 2cqw; } .hud .count.cargo { right: 2cqw; }
  .hud .count p { margin: 0; font-size: 3.4cqw; color: var(--ink-soft); }
  .hud .count b { font-size: 6.4cqw; font-weight: 800; line-height: 1.05; color: var(--ink); font-variant-numeric: tabular-nums; }
  .hud .message { position: absolute; top: 2cqw; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 2.4cqw;
    white-space: nowrap; padding: 2cqw 3.6cqw; font-size: 7cqw; line-height: 1.1; }
  .hud .message.hint { font-size: 6cqw; }
  .hud .message:is(.go, .good) { font-size: 9.2cqw; }
  .hud .message.hold { padding: 1.5cqw 2.4cqw 1.5cqw 4cqw; font-size: 9.6cqw; line-height: 1; }
  .hud .ring { width: 14.5cqw; height: 14.5cqw; }
  .hud .frame { position: absolute; inset: 0; border: 1.1cqw solid var(--green); }   /* seen even while watching the ship */
  .hud [hidden] { display: none; }`;

// Put the signs in this page element. Returns the function that brings them up to date.
export function addHud(box) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  const hud = document.createElement('div');
  hud.className = 'hud';
  const sign = (name, words) => `<section class="sign count ${name}">${words}<p><b></b><span></span></p></section>`;
  hud.innerHTML = `<div class="frame"></div>${sign('bridge', '過橋')}${sign('cargo', '貨物')}
    <div class="message"><span></span><div class="ring">${RING}<span></span></div></div>`;
  box.append(hud);
  const [through, limit, cargo, target] = hud.querySelectorAll('.count p > *');
  const message = hud.querySelector('.message'), ring = hud.querySelector('.ring');
  const frame = hud.querySelector('.frame'), full = ring.querySelector('.full'), count = ring.querySelector('span');
  // Only touch the page when the words change: this runs on every screen refresh.
  const write = (element, text) => { if (element.textContent !== text) element.textContent = text; };
  return game => {
    hud.hidden = !game;   // between turns (sets.js)
    if (!game) return;
    write(through, String(passed(game)));
    write(limit, game.limit < Infinity ? ` / ${game.limit}` : '');
    write(cargo, String(game.cargo));
    write(target, ` / ${game.target}`);
    const now = messageFor(game);
    message.hidden = !now;
    frame.hidden = !now?.frame;
    if (!now) return;
    message.className = `message sign ${now.kind} ${COLOURS[now.kind] ?? ''}`;
    write(message.firstChild, now.text);
    ring.hidden = !now.count;
    if (!now.count) return;
    write(count, String(now.count));
    full.style.strokeDasharray = `${now.fill * 100} 200`;   // the length drawn, then a gap longer than the rest
  };
}
