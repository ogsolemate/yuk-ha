// Guided camera test (task 12, 14 Dec, user's idea): open the page with ?game&test. After
// calibration it gives the instructions one by one, records every camera frame's NUMBERS
// (never pictures; kept in memory only, gone when the page closes), and ends with one
// screen to screenshot. A test tool, not part of the game.

import { percent, SIGNALS } from './calibration.js';
import { FOOT_BACK, REASONS, TARGET, RULES_VERSION } from './reps.js';
import { BRIDGE_VERSION, OPEN_ANGLE, CLOSED_BELOW } from './bridge-rules.js';

const READY_MS = 5000;   // time to read each instruction before recording starts
export const PARTS = [   // what to do, and how long it is recorded
  { name: '休息', todo: '放鬆坐好，腳放低', ms: 6000 },
  { name: '腳向後', todo: '腳向後屈，停 3 秒，放返 × 3 次', ms: 20000 },
  { name: '正常舉腳', todo: '伸直膝頭，停 3 秒，放低 × 5 次', ms: 32000 },
  { name: '腳底向鏡頭', todo: '腳底向鏡頭，伸直停 3 秒，放低 × 3 次', ms: 22000 },
  { name: '快舉', todo: '快少少伸直，即刻放低 × 3 次', ms: 12000 }
];

export function newTest(side) {
  return { side, part: 0, partStart: null, recording: false, done: false,
    records: PARTS.map(() => []),   // one list of frames per part
    scores: PARTS.map(() => null)   // reps and crushes during each part
  };
}

// One camera frame's numbers as percentages (null = leg not seen). Also used by shipreport.js.
export function frameNumbers(reading, leg) {
  const numbers = { height: null, knee: null, shin: null, vis: null };
  if (reading) {
    for (const signal of SIGNALS) numbers[signal] = percent(reading[signal], leg.rest[signal], leg.best[signal]);
    numbers.shin = Math.round(reading.shin / leg.rest.shin * 100);
    numbers.vis = reading.vis;
  }
  return numbers;
}

// Call once per camera frame. frame = { leg, reading, counter, lift, angle, fps, modelMs, now }:
// lift = the % the bridge follows, angle = the bridge's angle on screen, fps = screen refreshes per second,
// modelMs = how long the pose model took on this frame.
export function recordFrame(test, { leg, reading, counter, lift, angle, fps, modelMs, now }) {
  if (test.done) return;
  if (test.partStart === null) test.partStart = now;
  const part = PARTS[test.part];
  const time = now - test.partStart - READY_MS;   // below 0 = still reading the instruction
  if (time < 0) return;
  if (!test.recording) {
    test.recording = true;
    test.scores[test.part] = { reps: -counter.reps, crushed: -counter.crushed };
  }
  test.records[test.part].push({ time, ...frameNumbers(reading, leg), pct: counter.pct, lift, reason: counter.reason, angle, fps, modelMs });
  if (time < part.ms) return;
  // This part is over: work out its score and go on to the next one.
  const score = test.scores[test.part];
  score.reps += counter.reps;
  score.crushed += counter.crushed;
  test.part++;
  test.partStart = null;
  test.recording = false;
  test.done = test.part === PARTS.length;
}

// The value a given share of the way up a sorted list (0.5 = the middle one).
const ranked = (list, share) => list.length
  ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))] : null;

// The longest unbroken time (ms) for which test(frame) was true.
export function longest(frames, test) {
  let start = null, most = 0;
  for (const frame of frames) {
    if (!test(frame)) { start = null; continue; }
    if (start === null) start = frame.time;
    most = Math.max(most, frame.time - start);
  }
  return most;
}

// How late the bridge is: from the moment the foot's % reaches 90% until the bridge on the
// screen is (almost) fully open. One number per lift; null = the foot dropped before that.
// It leaves out the camera's and the model's own delay, which the page can't see.
export function bridgeDelays(frames) {
  const delays = [];
  let since = null, up = false;
  for (const { time, pct, angle } of frames) {
    if (pct === null) continue;
    if (pct >= TARGET && !up) { up = true; since = time; }
    if (since !== null && angle >= OPEN_ANGLE * 0.95) { delays.push(time - since); since = null; }
    if (pct < TARGET && up) {
      up = false;
      if (since !== null) { delays.push(null); since = null; }
    }
  }
  return delays;
}

const seconds = ms => `${(ms / 1000).toFixed(1)}s`;
const range = (frames, key) => {
  const list = frames.map(f => f[key]).filter(v => v !== null);
  return list.length ? `${Math.min(...list)}~${Math.max(...list)}%（中 ${ranked(list, 0.5)}）` : '—';
};

// The lines of numbers for one part. The first goes next to the part's name.
export function partLines(frames, score) {
  const share = test => `${Math.round(frames.filter(test).length / (frames.length || 1) * 100)}%`;
  const back = f => f.reason === 'footBack';
  const open = f => f.angle > 1;
  const backFrames = frames.filter(back);
  const reasons = Object.keys(REASONS).filter(key => frames.some(f => f.reason === key))
    .map(key => `${REASONS[key].split('，')[0]} ${share(f => f.reason === key)}`).join(' · ');
  const delays = bridgeDelays(frames).map(d => (d === null ? '未開盡' : seconds(d))).join('、');
  return [
    `成功 ${score.reps} · 太早放低 ${score.crushed} · 橋遲：${delays || '—'}`,
    `高 ${range(frames, 'height')} · 膝 ${range(frames, 'knee')}` +
      ` · 脛 ${range(frames, 'shin')} · 踝 ${range(frames, 'vis')}`,
    `橋：最大 ${Math.round(Math.max(0, ...frames.map(f => f.angle)))}° · 打開 ${share(open)}，最長 ${seconds(longest(frames, open))}` +
      ` · 判斷 ≥${CLOSED_BELOW}% ${share(f => f.lift !== null && f.lift >= CLOSED_BELOW)}`,
    `當腳向後：${share(back)}，最長 ${seconds(longest(frames, back))}，其時高 ${range(backFrames, 'height')}`,
    reasons
  ];
}

// Model and screen speed over the whole test.
export function speedLine(test) {
  const all = test.records.flat();
  const ms = all.map(f => f.modelMs);
  const time = test.records.reduce((sum, r) => sum + (r.length ? r.at(-1).time - r[0].time : 0), 0);
  const gaps = test.records.flatMap(r => r.slice(1).map((f, i) => f.time - r[i].time));
  return `模型每格 ${Math.round(ranked(ms, 0.5))}ms（慢 5%：${Math.round(ranked(ms, 0.95))}ms）` +
    ` · 分析 ${(all.length / (time / 1000)).toFixed(1)} 格/秒 · 最長間隔 ${Math.round(Math.max(...gaps))}ms` +
    ` · 畫面 ${Math.round(ranked(all.map(f => f.fps), 0.5))} 次/秒`;
}

// A small graph of one part. Blue area = bridge on screen, green = height, yellow = knee,
// grey = shin, red strip = judged "foot back". Dashed lines at 0% and 90%.
const TOP = 150, BOTTOM = -100;
export function drawGraph(canvas, frames, ms) {
  const pen = canvas.getContext('2d');
  const { width, height } = canvas;
  const x = time => time / ms * width;
  const y = pct => (TOP - Math.max(BOTTOM, Math.min(TOP, pct))) / (TOP - BOTTOM) * height;
  pen.fillStyle = '#10202b';
  pen.fillRect(0, 0, width, height);
  frames.forEach((f, i) => {
    const wide = (frames[i + 1] ? x(frames[i + 1].time) : width) - x(f.time) + 0.5;
    const open = y(f.angle / OPEN_ANGLE * 100);
    pen.fillStyle = '#2f7fb5';
    pen.fillRect(x(f.time), open, wide, y(0) - open);
    if (f.reason === 'footBack') { pen.fillStyle = '#ff5a4a'; pen.fillRect(x(f.time), height - 10, wide, 10); }
  });
  pen.setLineDash([8, 8]);
  pen.strokeStyle = '#8fa3b0';
  for (const pct of [0, TARGET]) {
    pen.beginPath(); pen.moveTo(0, y(pct)); pen.lineTo(width, y(pct)); pen.stroke();
  }
  pen.setLineDash([]);
  pen.lineWidth = 3;
  for (const [key, colour] of [['shin', '#b8b8b8'], ['knee', '#ffd54a'], ['height', '#5dff5d']]) {
    pen.strokeStyle = colour;
    pen.beginPath();
    let drawing = false;   // a gap in the line = leg not seen
    for (const f of frames) {
      if (f[key] === null) { drawing = false; continue; }
      if (drawing) pen.lineTo(x(f.time), y(f[key])); else pen.moveTo(x(f.time), y(f[key]));
      drawing = true;
    }
    pen.stroke();
  }
}

const STYLE = `
  #testBand { position: absolute; top: 0; left: 0; right: 0; padding: 1cqw; text-align: center;
    font-weight: bold; font-size: 4.6cqw; line-height: 1.2; background: rgba(0, 0, 0, 0.7); }
  #testBand.measuring { background: rgba(200, 0, 0, 0.8); }
  #testReport { position: absolute; inset: 0; box-sizing: border-box; padding: 0.7cqw 1cqw; background: #0a1822;
    display: flex; flex-direction: column; justify-content: space-between; font-size: 1.2cqw; line-height: 1.22; }
  #testReport .part { display: flex; gap: 1cqw; align-items: center; }
  #testReport canvas { width: 42cqw; height: 9cqw; flex: none; }
  #testReport button { font-size: 1.4cqw; margin-left: 1cqw; }`;

let band = null, report = null;

// Put the instruction band, or the final report, on top of the bridge.
// again(side) = run the test again with that leg. calibrated = the legs that can be tested.
export function showTest(test, leg, now, modelSize, calibrated, again) {
  const stage = document.getElementById('bridge');
  if (!band) {
    const style = document.createElement('style');
    style.textContent = STYLE;
    document.head.append(style);
    band = document.createElement('div');
    band.id = 'testBand';
    report = document.createElement('div');
    report.id = 'testReport';
    report.hidden = true;
    stage.append(band, report);
  }
  band.hidden = test.done;
  if (!test.done) {
    report.hidden = true;
    const part = PARTS[test.part];
    const time = test.partStart === null ? -READY_MS : now - test.partStart - READY_MS;
    const left = Math.ceil((time < 0 ? -time : part.ms - time) / 1000);
    band.classList.toggle('measuring', time >= 0);
    band.innerHTML = `${test.part + 1}/${PARTS.length} ${time < 0 ? '準備' : '記錄中'} · ${left}<br>${part.todo}`;
    return;
  }
  if (!report.hidden) return;   // already drawn: it stays still for the screenshot
  report.hidden = false;
  const saved = (step, signal) => `${step[signal].toFixed(1)}`;
  const name = test.side === 'right' ? '右腳' : '左腳';
  report.innerHTML = `<div><b>${name} · 請截圖</b>
      <button data-side="right">再測右腳</button><button data-side="left">再測左腳</button><br>
    校準 高 ${saved(leg.rest, 'height')} → ${saved(leg.best, 'height')} · 膝 ${saved(leg.rest, 'knee')}° → ${saved(leg.best, 'knee')}°
      · 脛 ${leg.rest.shin.toFixed(1)}cm · 兩次相差 高 ${leg.gap.height ?? '—'}% 膝 ${leg.gap.knee ?? '—'}%
      ${leg.warnings.map(w => `⚠ ${w}`).join(' ')}<br>
    規則 ${RULES_VERSION} · 橋 ${BRIDGE_VERSION} · ${modelSize} · 腳向後界線 ${FOOT_BACK}% · ${speedLine(test)}<br>
    藍 = 橋 · <span style="color:#5dff5d">綠 = 高度</span> · <span style="color:#ffd54a">黃 = 膝</span> · 灰 = 脛 ·
    <span style="color:#ff5a4a">紅 = 當腳向後</span> · 虛線 0% 同 90%</div>` +
    PARTS.map((part, i) => `<div class="part"><canvas width="900" height="180"></canvas>
      <div><b>${i + 1} ${part.name}</b> · ${partLines(test.records[i], test.scores[i]).join('<br>')}</div></div>`).join('');
  report.querySelectorAll('canvas').forEach((canvas, i) => drawGraph(canvas, test.records[i], PARTS[i].ms));
  report.querySelectorAll('button').forEach(button => {
    button.hidden = !calibrated.includes(button.dataset.side);   // one-leg test: only that leg
    button.onclick = () => again(button.dataset.side);
  });
}
