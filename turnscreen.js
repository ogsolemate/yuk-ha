// The screens between the ships (task 14): the mirror that shows which leg to use, the man who shows it
// again when the wrong leg goes up, the rest and the end (a celebration, see addCelebration). The order and the timing are in sets.js.
// The mirror shows the live camera picture. It is never saved or sent.

import { MIRROR_MS, turnNow } from './sets.js';
import { RODS, hangLanterns } from './look.js';

// MediaPipe's points along each leg: hip, knee, ankle, toes.
const JOINTS = { right: [24, 26, 28, 32], left: [23, 25, 27, 31] };
const FOLLOW = 0.4;   // how fast the glow follows the leg (1 = at once, but it shakes)

const STYLE = `
  #turn { position: absolute; inset: 0; text-align: center; font-weight: 800; color: var(--ink); }
  #turnPicture { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; transform: scaleX(-1); background: var(--ink); }
  #turnWords { position: absolute; left: 50%; transform: translateX(-50%); white-space: nowrap; line-height: 1.2; padding: 1.4cqw 4cqw; }
  /* The man from calibration, when the wrong leg is up. Not the mirror: it would show the wrong leg lifting. */
  #turn.wrong { background: var(--ink); }
  #turnMan { position: absolute; bottom: 2%; left: 50%; transform: translateX(-50%); height: 70%; aspect-ratio: 2 / 3;
    box-sizing: border-box; border: 0.8cqw solid var(--cream); border-radius: 1.2cqw; background: #cfe0e8; }
  /* Which leg, and the wrong leg: large words on the left, beside the player or the man (27 Dec, user: too small on top).
     The sign ends above the corner buttons. */
  :is(#turn.mirror, #turn.wrong) #turnWords { top: 2cqw; left: 2cqw; transform: none; width: 33cqw; padding: 1.6cqw 0; font-size: 12.5cqw; line-height: 1.12; white-space: pre; }
  #turn.mirror #turnWords .count { font-size: 12.5cqw; }
  #turn.mirror #turnWords.unseen { font-size: 7.2cqw; }   /* 看不到腳 on one line */
  #turn.rest #turnWords { top: 50%; transform: translate(-50%, -50%); padding: 2.4cqw 5cqw; font-size: 5cqw; }
  #turnWords div:empty { display: none; }
  #turnWords .count { font-size: 14cqw; line-height: 1; font-variant-numeric: tabular-nums; }
  /* After each leg's turn (#turnDone) and at the end (#turnEnd): a hung sign between the lanterns, with fireworks.
     The evening light itself is in harbour3d.js; eveningOf below says how far it has come. */
  :is(#turnEnd, #turnDone), :is(#turnEnd, #turnDone) :is(canvas, .lanterns) { position: absolute; inset: 0; width: 100%; height: 100%; }
  #turn .board { position: absolute; top: 2cqw; left: 0; right: 0; display: flex; justify-content: center; }
  #turn .hung { padding: 1.6cqw 4.6cqw 1.8cqw; white-space: nowrap; line-height: 1.2; }
  #turn h2 { margin: 0; font-size: 6.2cqw; line-height: 1.12; }
  #turn .hung .text { font-weight: 500; font-size: 3cqw; }
  #turn .hung b { font-weight: 800; font-size: 5.6cqw; line-height: 1.05; font-variant-numeric: tabular-nums; }
  #turnEnd .totals { display: flex; justify-content: center; margin-top: 0.6cqw; padding-top: 0.9cqw; border-top: 0.16cqw solid rgba(29, 43, 54, 0.4); }
  #turnEnd .totals div { flex: 1; font-size: 2.5cqw; font-weight: 500; padding: 0 1.8cqw; }
  #turnEnd .totals div + div { border-left: 0.16cqw solid rgba(29, 43, 54, 0.4); }
  #turnEnd .totals b { display: block; }
  #turnDone .hung { padding-inline: 3.8cqw; }
  #turnDone .ships { font-size: 3cqw; font-weight: 500; }
  #turnDone .next { margin-top: 0.6cqw; padding-top: 0.9cqw; border-top: 0.16cqw solid rgba(29, 43, 54, 0.4); font-size: 4.4cqw; }
  #turnDone .lantern.new.lit { scale: 1.3; }`;

// Put the screens in this page element. Returns show(session, camera) to bring them up to date.
export function addTurnScreen(box) {
  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);
  const screen = document.createElement('div');
  screen.id = 'turn';
  screen.innerHTML = `<canvas id="turnPicture"></canvas><canvas id="turnMan" width="640" height="960"></canvas>
    <div id="turnWords" class="sign"><div class="text"></div><div class="count"></div></div>`;
  box.append(screen);
  const picture = screen.firstElementChild;
  const man = screen.querySelector('#turnMan'), manPen = man.getContext('2d');
  const parts = screen.querySelectorAll('#turnWords div');
  const write = (...texts) => texts.forEach((text, i) => { if (parts[i].textContent !== text) parts[i].textContent = text; });
  const drawMirror = mirrorOn(picture);
  const celebrate = addCelebration(screen), cheer = addCheer(screen);

  // figure = the moving man (figure-real.js): it draws on its own canvas, copied here.
  return (session, { video, points, figure, now }) => {
    const { phase, ms, wrong } = session;
    const mirror = phase === 'mirror';
    screen.hidden = !wrong && !['mirror', 'done', 'rest', 'end'].includes(phase);
    if (screen.hidden) return;
    screen.className = wrong ? 'wrong' : phase;
    picture.hidden = !mirror;
    man.hidden = !wrong;
    const sign = screen.querySelector('#turnWords');
    sign.hidden = phase === 'end' || phase === 'done';
    sign.classList.toggle('unseen', mirror && !wrong && !session.seen);
    celebrate(phase === 'end' ? session : null);
    cheer(phase === 'done' ? session : null);
    if (wrong) {
      figure.draw({ name: 'lift', side: turnNow(session).side }, now);
      manPen.clearRect(0, 0, man.width, man.height);
      // The middle of his picture: it is wider in calibration than here.
      const from = figure.canvas, width = from.height * man.width / man.height;
      manPen.drawImage(from, (from.width - width) / 2, 0, width, from.height, 0, 0, man.width, man.height);
      write('用呢\n隻腳', '');
    } else if (mirror) {
      drawMirror(video, points, turnNow(session).side);
      const left = Math.max(1, Math.ceil((MIRROR_MS - ms) / 1000));
      if (!session.seen) write('看不到腳', '');
      else write('用呢\n隻腳', String(left));
    } else if (phase === 'rest') {
      write(`第 ${turnNow(session).set} 組完成，唞一唞`, String(Math.max(0, Math.ceil(session.plan.rest - ms / 1000))));
    }
  };
}

// After each leg's turn except the last, which has the celebration below (16 Dec: user's request).
// Shows what was done and how far the player has come. Crushed ships are not mentioned.
// Returns show(session), or show(null) to put it away.
const LIGHT_UP = 600;                      // the new lantern lights up at this moment
// One of these is picked at random. None comes twice in a game while there are others left for that moment.
// The wording is the user's choice (16 Dec).
const CHEERS = {
  first: ['好開始！', '開咗個好頭！'],
  middle: ['越做越順！', '你得㗎！', '一步一步嚟！', '好叻呀！'],
  half: ['已經完成一半！'],
  last: ['就快到終點啦！'],
  tired: ['慢慢嚟，唔使急！', '盡咗力就會有進步！'],   // the turn ran out of time
};
function cheerFor(done, all, outOfTime, used) {
  const kind = outOfTime ? 'tired' : all - done === 1 ? 'last' : done * 2 === all ? 'half' : done === 1 ? 'first' : 'middle';
  const fresh = CHEERS[kind].filter(text => !used.includes(text));
  const from = fresh.length ? fresh : CHEERS[kind];
  return from[Math.floor(Math.random() * from.length)];
}
function addCheer(screen) {
  const box = document.createElement('div');
  box.id = 'turnDone';
  box.innerHTML = `<canvas width="1280" height="720"></canvas><div class="lanterns"></div>
    <div class="board"><div class="hung sign screws">${RODS}<h2></h2><div class="ships"><b></b> 隻船過咗橋</div><div class="next"></div></div></div>`;
  screen.append(box);
  const find = name => box.querySelector(name);
  const sky = find('canvas').getContext('2d'), lanterns = find('.lanterns');
  return session => {
    box.hidden = !session;
    if (!session) return;
    const { ms, turns, index, results } = session, { reps, outOfTime } = results[index], done = index + 1;
    if (lanterns.childElementCount !== turns.length) hangLanterns(lanterns, turns.length, 17);
    [...lanterns.children].forEach((lantern, i) => {
      lantern.classList.toggle('new', i === index);
      lantern.classList.toggle('lit', i < index || (i === index && ms > LIGHT_UP));
    });
    find('h2').textContent = `${turns[index].side === 'right' ? '右' : '左'}腳做得好好！`;
    find('.ships').hidden = !reps;   // "0 ships" would not cheer anybody up
    find('b').textContent = Math.round(share(ms, LIGHT_UP, 1000) * reps);
    // Picked once for each turn, and kept with its result so it stays the same while it shows.
    results[index].cheer ??= cheerFor(done, turns.length, outOfTime, results.map(result => result.cheer));
    find('.next').textContent = results[index].cheer;
    drawFireworks(sky, ms - LIGHT_UP);
  };
}

// The end, in milliseconds after it starts.
const DUSK = 1500;                         // evening has fallen
const LANTERN = 400;                       // the time between two lanterns
const COUNT_UP = 1500;                     // how long the totals take to count up
// Have the totals finished counting? Then 下一步 appears (stopscreen.js).
export const totalsShown = ({ ms, turns }) => ms >= DUSK + turns.length * LANTERN + COUNT_UP;
const FIREWORKS_END = 60000;               // no new fireworks after this, to spare the laptop
const share = (ms, from, length) => Math.max(0, Math.min(1, (ms - from) / length));

// How far the evening has come: 0 = afternoon, 1 = evening. A little after each leg, and all the way at the end.
// It fades in and out over a moment, so the light never jumps. In between, the game is played in the afternoon light.
const LIGHT_MOVES = 1000;
export function eveningOf({ phase, ms, turns, index }) {
  const little = 0.5 * (index + 1) / turns.length;
  if (phase === 'done') return little * share(ms, 0, LIGHT_MOVES);
  if (phase === 'rest') return little * (1 - share(ms, 0, LIGHT_MOVES));
  return phase === 'end' ? share(ms, 0, DUSK) : 0;
}

// The player's reward. Crushed ships are not shown here: this is the moment to celebrate what went well.
// Returns show(session), or show(null) to put it away.
function addCelebration(screen) {
  const end = document.createElement('div');
  end.id = 'turnEnd';
  end.innerHTML = `<canvas width="1280" height="720"></canvas><div class="lanterns"></div>
    <div class="board"><div class="hung sign screws">${RODS}<h2>做得好好！</h2><div class="text"></div>
      <div class="totals"><div><b></b>隻船過咗橋</div><div><b></b>件貨送到</div></div></div></div>`;
  screen.append(end);
  const find = name => end.querySelector(name);
  const sky = find('canvas').getContext('2d'), lanterns = find('.lanterns'), text = find('.text');
  const [ships, cargo] = end.querySelectorAll('b');
  return session => {
    end.hidden = !session;
    if (!session) return;
    const { ms, turns, results } = session;
    if (lanterns.childElementCount !== turns.length) hangLanterns(lanterns, turns.length, 22);
    [...lanterns.children].forEach((lantern, i) => lantern.classList.toggle('lit', ms > DUSK + i * LANTERN));
    const lit = DUSK + turns.length * LANTERN;
    // A player who ran out of time in a turn worked just as hard.
    text.textContent = results.some(turn => turn.outOfTime) ? '你好努力！' : '全部完成！';
    text.style.visibility = ms < lit ? 'hidden' : 'visible';   // its room is kept, so the sign doesn't change size
    const counted = share(ms, lit, COUNT_UP);
    const total = key => Math.round(counted * results.reduce((sum, turn) => sum + turn[key], 0));
    ships.textContent = total('reps');
    cargo.textContent = total('cargo');
    drawFireworks(sky, ms - DUSK);
  };
}

// Quiet fireworks: one soft burst after another, behind the sign. Worked out from the time alone, so there is
// nothing to remember between two drawings.
const BURSTS = [[235, 215, '#ffd9a0'], [1060, 190, '#ffb0a0'], [150, 150, '#bfe0ff'], [1140, 260, '#ffe6b8']];   // x, y, colour
const EVERY = 1100, BURST = 2600, SPARKS = 44;   // milliseconds, and sparks in each
function drawFireworks(pen, ms) {
  pen.clearRect(0, 0, pen.canvas.width, pen.canvas.height);
  pen.lineCap = 'round';
  const newest = Math.floor(Math.min(ms, FIREWORKS_END) / EVERY);
  for (let i = Math.max(0, newest - Math.ceil(BURST / EVERY)); i <= newest; i++) {
    const t = (ms - i * EVERY) / BURST;   // 0 = it bursts, 1 = it has faded
    if (t < 0 || t > 1) continue;
    const [x, y, colour] = BURSTS[i % BURSTS.length], grow = 1 - (1 - t) ** 3, tail = 9 * (1 - t);
    pen.strokeStyle = colour;
    pen.globalAlpha = (1 - t) ** 1.3 * 0.9;
    pen.lineWidth = 2.2 * (1 - t * 0.6);
    pen.beginPath();
    for (let s = 0; s < SPARKS; s++) {
      const angle = s * 2.399, far = 92 * Math.sqrt((s + 0.5) / SPARKS) * grow;
      pen.moveTo(x + Math.cos(angle) * (far - tail), y + Math.sin(angle) * (far - tail) + 26 * t * t);
      pen.lineTo(x + Math.cos(angle) * far, y + Math.sin(angle) * far + 28 * t * t);
    }
    pen.stroke();
  }
  pen.globalAlpha = 1;
}

// Draw the camera picture, a little darker, with one leg glowing yellow.
function mirrorOn(picture) {
  const pen = picture.getContext('2d'), glow = glowOn(pen);
  return (video, points, side) => {
    const w = video.videoWidth, h = video.videoHeight;
    if (!w) return;
    if (picture.width !== w || picture.height !== h) { picture.width = w; picture.height = h; }
    pen.drawImage(video, 0, 0, w, h);
    pen.fillStyle = 'rgba(0, 0, 0, 0.4)';
    pen.fillRect(0, 0, w, h);
    glow(points, side, w, h);
  };
}

// Make one leg glow yellow on this drawing sheet (w by h). Also used in calibration (calibrationscreen.js).
// Without points (nobody seen) or a side (both legs resting) nothing glows.
export function glowOn(pen) {
  let leg = null, legSide = null;   // the glow's smoothed points
  return (points, side, w, h) => {
    if (!points || !side) { leg = null; return; }
    const now = JOINTS[side].map(i => ({ x: points[i].x * w, y: points[i].y * h }));
    leg = leg && legSide === side
      ? leg.map((p, i) => ({ x: p.x + (now[i].x - p.x) * FOLLOW, y: p.y + (now[i].y - p.y) * FOLLOW })) : now;
    legSide = side;
    const hips = Math.hypot((points[23].x - points[24].x) * w, (points[23].y - points[24].y) * h);
    pen.save();
    pen.lineCap = pen.lineJoin = 'round';
    pen.shadowColor = '#ffd21f';
    pen.shadowBlur = 50;
    pen.strokeStyle = 'rgba(255, 205, 20, 0.7)';
    pen.lineWidth = Math.max(h * 0.06, hips * 0.5);
    pen.beginPath();
    leg.forEach((p, i) => i ? pen.lineTo(p.x, p.y) : pen.moveTo(p.x, p.y));
    pen.stroke();
    pen.restore();
  };
}
