// Guided ships test (task 13, 15 Dec, user's request): open the page with ?game&ships. After
// calibration the normal game runs; the bottom band speaks up only when a ship needs something special.
// After 7 ships one screen to screenshot shows what happened to each ship and why. Keeps
// numbers only (never pictures), in memory, gone when the page closes. A test tool, not part
// of the game.

import { RULES_VERSION, LIFT_START } from './reps.js';
import { BRIDGE_VERSION } from './bridge-rules.js';
import { frontShip, messageFor } from './ships.js';
import { frameNumbers, partLines, speedLine, drawGraph } from './testpanel.js';

const TAIL_MS = 1500;    // keep recording this long after a rep or crush, to see the bridge land
const FOLLOW = '跟上面嘅字做';   // an ordinary ship: the game's own messages say what to do
// todo = the report's name for this ship, want = how it should end, see = words that must appear,
// tell = the instruction at this moment (frame = the latest numbers), only for a ship with something special.
const PLAN = [
  { todo: '跟字做', want: 'rep' },
  { todo: '跟字做', want: 'rep' },
  { todo: '跟字做，「好嘢」之後繼續舉住', want: 'rep', tell: () => '「好嘢」之後，繼續舉住！' },
  { todo: '見到「放低先」先放低', want: 'rep', see: '放低先',
    tell: (ship, frame) => (!ship.outcome && frame.state === 'arrive' && frame.pct >= LIFT_START ? '見到「放低先」先放低' : FOLLOW) },
  { todo: '見到 2 就放低（壓船）', want: 'crush', tell: () => '今次壓船：見到「2」就放低！' },
  { todo: '跟字做', want: 'rep' },
  { todo: '隻腳移出鏡頭，再跟字做', want: 'rep', see: '看不到腳',
    tell: (ship, frame) => {
      if (frame.words === '看不到腳') return '得喇，放返隻腳！';
      return ship.frames.some(f => f.words === '看不到腳') ? FOLLOW : '隻腳移出鏡頭，等「看不到腳」';
    } }
];
const ENDINGS = { rep: '過橋', crush: '壓爛' };

export function newShipTest(side, counter) {
  return { side, reps: counter.reps, crushed: counter.crushed, done: false, ships: [newRecord()] };
}

// frames = one list of numbers per camera frame. arrived = when a hold could first start,
// ended = when the rep or crush came (both in ms since this ship's record began).
const newRecord = () => ({ start: null, frames: [], arrived: null, outcome: null, ended: null, held: 0 });

// Call once per camera frame.
export function recordShip(test, { game, leg, reading, lift, angle, fps, modelMs, now }) {
  if (test.done) return;
  const { counter } = game;
  const ship = test.ships.at(-1);
  if (ship.start === null) ship.start = now;
  const time = now - ship.start;
  if (ship.outcome === null) {
    if (counter.ready && ship.arrived === null) ship.arrived = time;
    ship.held = Math.max(ship.held, counter.holdMs);
    if (counter.reps > test.reps) ship.outcome = 'rep';
    else if (counter.crushed > test.crushed) ship.outcome = 'crush';
    if (ship.outcome) ship.ended = time;
  }
  test.reps = counter.reps;
  test.crushed = counter.crushed;   // can go down: an auto-stop takes back the last crush
  ship.frames.push({ time, ...frameNumbers(reading, leg), pct: counter.pct, lift, reason: counter.reason,
    angle, fps, modelMs, words: messageFor(game)?.text ?? null, state: frontShip(game)?.state ?? null });
  if (ship.outcome === null || time - ship.ended < TAIL_MS) return;
  if (test.ships.length === PLAN.length) test.done = true;
  else test.ships.push(newRecord());
}

const seconds = ms => `${(ms / 1000).toFixed(1)}s`;

// Did this ship go as planned? Returns '' (yes) or what was different.
export function problem(ship, plan) {
  if (!ship?.outcome) return '未完成';
  const wrong = [];
  if (ship.outcome !== plan.want) wrong.push(`應該${ENDINGS[plan.want]}，結果${ENDINGS[ship.outcome]}`);
  if (plan.see && !ship.frames.some(f => f.words === plan.see)) wrong.push(`冇出「${plan.see}」`);
  return wrong.join('；');
}

// How long each message was on the screen, in the order they came.
function wordsLine(frames) {
  const times = new Map();
  frames.forEach((f, i) => {
    if (f.words) times.set(f.words, (times.get(f.words) ?? 0) + ((frames[i + 1]?.time ?? f.time) - f.time));
  });
  return [...times].map(([text, ms]) => `${text} ${seconds(ms)}`).join(' · ') || '—';
}

function shipLines(ship) {
  const { frames, arrived, outcome, ended, held } = ship;
  const score = { reps: outcome === 'rep' ? 1 : 0, crushed: outcome === 'crush' ? 1 : 0 };
  const [first, signals, , , reasons] = partLines(frames, score);
  const after = frames.filter(f => ended !== null && f.time >= ended);
  const lowest = after.length ? `${Math.round(Math.min(...after.map(f => f.angle)))}°` : '—';
  return [
    `${first} · 船到 ${arrived === null ? '—' : seconds(arrived)} · 結果 ${ended === null ? '—' : seconds(ended)}` +
      ` · 計時最長 ${seconds(held)} · 結果後橋最低 ${lowest}`,
    signals,
    `字：${wordsLine(frames)}`,
    `判斷：${reasons}`
  ];
}

const STYLE = `
  /* Read from the chair, about 1.5 m away: a band across the whole bottom. Small for an
     ordinary ship; big, yellow and flashing when this ship has something special to do. */
  #shipTodo { position: absolute; left: 0; right: 0; bottom: 0; padding: 1cqw; text-align: center; white-space: nowrap;
    background: rgba(0, 0, 0, 0.8); font-size: 3cqw; line-height: 1.2; font-weight: bold; }
  #shipTodo.special { font-size: 5.6cqw; color: #ffd54a; animation: shipTodoNew 1.5s; }
  @keyframes shipTodoNew { from, 50% { background: #ffd54a; color: black; } }
  #bridge:has(#shipTodo:not([hidden])) #bridgeBar { bottom: 9.5cqw; }   /* make room for the band */
  #shipTodo[hidden], #shipReport[hidden] { display: none; }
  #shipTodo button { position: absolute; right: 1.5cqw; bottom: 9.5cqw; font-size: 1.6cqw; }
  #shipReport { position: absolute; inset: 0; box-sizing: border-box; padding: 0.6cqw 1cqw; background: #0a1822;
    display: flex; flex-direction: column; justify-content: space-between; font-size: 1.1cqw; line-height: 1.2; }
  #shipReport .ship { display: flex; gap: 1cqw; align-items: center; }
  #shipReport canvas { width: 34cqw; height: 6.2cqw; flex: none; }
  #shipReport .ok { color: #5dff5d; } #shipReport .wrong { color: #ff8a7a; }
  #shipReport button { font-size: 1.3cqw; margin-left: 1cqw; }`;

let todo = null, report = null;

// Show the instruction for this ship, or the final report. again(side) = test again with that leg.
export function showShipTest(test, { leg, modelSize, calibrated, again }) {
  if (!todo) {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
    todo = document.createElement('div');
    todo.id = 'shipTodo';
    todo.innerHTML = '<span></span><button>出報告</button>';   // the button ends the test early
    report = document.createElement('div');
    report.id = 'shipReport';
    report.hidden = true;
    document.getElementById('bridge').append(todo, report);
  }
  todo.hidden = test.done;
  if (!test.done) {
    report.hidden = true;
    const number = test.ships.length;
    const plan = PLAN[number - 1];
    const ship = test.ships.at(-1);
    const told = plan.tell && ship.frames.length ? plan.tell(ship, ship.frames.at(-1)) : FOLLOW;
    const text = `${number}/${PLAN.length} ${told}`;
    if (todo.firstChild.textContent !== text) {
      todo.firstChild.textContent = text;
      todo.classList.remove('special');
      void todo.offsetWidth;           // makes the browser play the flash again
      todo.classList.toggle('special', told !== FOLLOW);
    }
    todo.lastChild.onclick = () => { test.done = true; };
    return;
  }
  if (!report.hidden) return;   // already drawn: it stays still for the screenshot
  report.hidden = false;
  drawReport(test, { leg, modelSize, calibrated, again });
}

function drawReport(test, { leg, modelSize, calibrated, again }) {
  const all = test.ships.flatMap(ship => ship.frames);
  const stops = all.filter((f, i) => f.reason === 'stopped' && all[i - 1]?.reason !== 'stopped').length;
  const count = kind => test.ships.filter(ship => ship.outcome === kind).length;
  const good = PLAN.filter((plan, i) => !problem(test.ships[i], plan)).length;
  const saved = (step, signal) => step[signal].toFixed(1);
  report.innerHTML = `<div><b>${test.side === 'right' ? '右腳' : '左腳'} · 船測試 · 請截圖 · ${good}/${PLAN.length} 如計劃
      · 過橋 ${count('rep')} · 壓爛 ${count('crush')} · 自動停止 ${stops}</b>
      ${calibrated.map(side => `<button data-side="${side}">再測${side === 'right' ? '右腳' : '左腳'}</button>`).join('')}<br>
    校準 高 ${saved(leg.rest, 'height')} → ${saved(leg.best, 'height')} · 膝 ${saved(leg.rest, 'knee')}° → ${saved(leg.best, 'knee')}°
      · 脛 ${saved(leg.rest, 'shin')}cm ${leg.warnings.map(w => `⚠ ${w}`).join(' ')}
      · 規則 ${RULES_VERSION} · 橋 ${BRIDGE_VERSION} · ${modelSize}<br>
    ${test.ships[0].frames.length ? speedLine({ records: test.ships.map(ship => ship.frames) }) : ''}<br>
    藍 = 橋 · <span style="color:#5dff5d">綠 = 高度</span> · <span style="color:#ffd54a">黃 = 膝</span> · 灰 = 脛
      · 白線 = 船到 · <span style="color:#ff5ad0">粉紅線 = 過橋／壓爛</span> · 虛線 0% 同 90%</div>` +
    PLAN.map((plan, i) => {
      const ship = test.ships[i], wrong = problem(ship, plan);
      return `<div class="ship"><canvas width="900" height="164"></canvas><div>
        <b class="${wrong ? 'wrong' : 'ok'}">${wrong ? '✗' : '✓'} ${i + 1} ${plan.todo}${wrong ? `（${wrong}）` : ''}</b><br>
        ${ship?.frames.length ? shipLines(ship).join('<br>') : ''}</div></div>`;
    }).join('');
  report.querySelectorAll('canvas').forEach((canvas, i) => {
    const ship = test.ships[i];
    if (ship?.frames.length > 1) drawShip(canvas, ship);
  });
  report.querySelectorAll('button').forEach(button => { button.onclick = () => again(button.dataset.side); });
}

// The guided test's graph, plus a line where the ship arrived and one where it passed or was crushed.
function drawShip(canvas, { frames, arrived, ended }) {
  const ms = frames.at(-1).time;
  drawGraph(canvas, frames, ms);
  const pen = canvas.getContext('2d');
  for (const [time, colour] of [[arrived, 'white'], [ended, '#ff5ad0']]) {
    if (time === null) continue;
    pen.fillStyle = colour;
    pen.fillRect(time / ms * canvas.width - 2, 0, 4, canvas.height);
  }
}
