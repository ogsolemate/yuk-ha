// Heat test (task 12): does the laptop slow down when warm? Open the page with ?game&heat.
// After calibration it runs for 11 minutes, about one real session, and lists each minute's
// speed. Keeps numbers only, in memory. A test tool, not part of the game.

import { BRIDGE_VERSION } from './bridge-rules.js';

const MINUTES = 11;
const minutes = [];      // one { gaps, model, hidden } per minute, all in milliseconds
let start = null;        // when the test began
let panel = null;

// The value a given share of the way up a sorted list (0.5 = the middle one).
const ranked = (list, share) => list.length
  ? [...list].sort((a, b) => a - b)[Math.floor((list.length - 1) * share)] : 0;
const thisMinute = () => minutes[Math.floor((performance.now() - start) / 60000)];

// Call once per camera frame after calibration. modelMs = how long the pose model took.
export function heatFrame({ modelMs }) {
  if (start === null) begin();
  thisMinute()?.model.push(modelMs);
}

function begin() {
  start = performance.now();
  for (let i = 0; i < MINUTES; i++) minutes.push({ gaps: [], model: [], hidden: false });
  panel = document.createElement('pre');
  panel.style.cssText = 'position:absolute;top:20cqw;left:1cqw;margin:0;padding:1cqw;border-radius:1cqw;' +
    'background:rgba(0,0,0,0.65);font:1.1cqw/1.5 ui-monospace,monospace;text-align:left';
  document.getElementById('bridge').append(panel);
  document.addEventListener('visibilitychange', () => {
    const minute = thisMinute();
    if (minute) minute.hidden = true;   // the tab was switched: that minute doesn't count
  });
  show();
  let last = start;
  requestAnimationFrame(function refresh() {   // once per screen refresh
    const now = performance.now();
    const minute = thisMinute();
    if (minute) minute.gaps.push(now - last);
    last = now;
    if (minute) requestAnimationFrame(refresh);
  });
  const timer = setInterval(() => { show(); if (!thisMinute()) clearInterval(timer); }, 1000);
}

function show() {
  const passed = performance.now() - start;
  const done = passed >= MINUTES * 60000;
  const left = Math.max(0, Math.ceil(MINUTES * 60 - passed / 1000));
  const rows = minutes.map(({ gaps, model, hidden }, i) => {
    if (!gaps.length) return '';
    const sum = gaps.reduce((a, b) => a + b, 0);
    const cell = (number, width) => String(Math.round(number)).padStart(width);
    return `\n第${String(i + 1).padStart(2)}分鐘 ${cell(gaps.length / sum * 1000, 3)} 格/秒` +
      ` · 慢5% ${cell(ranked(gaps, 0.95), 3)}ms · 最慢 ${cell(ranked(gaps, 1), 4)}ms` +
      ` · 模型 ${cell(ranked(model, 0.5), 2)}ms${hidden ? ' · 切換過分頁' : ''}`;
  });
  panel.textContent = (done ? '發熱測試完成，請截圖' : `發熱測試 · 尚餘 ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`) +
    ` · 橋 ${BRIDGE_VERSION}` + rows.join('');
}
