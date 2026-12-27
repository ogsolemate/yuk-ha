// Results panel (developer view, task 6): everything calibration saved, plus live checks
// over the last few seconds, so one screenshot holds all the data needed to judge it.

import { percent, SIGNALS, MIN_VIS } from './calibration.js';
import { newCounter, updateCounter, REASONS, HOLD_MS, BANDS, STOP_MS, newStop, checkResume, checkStop, stopNow,
  LIFT_END, DIP_MAX_MS } from './reps.js';

const seconds = ms => `${(ms / 1000).toFixed(1)}s`;

const LIVE_WINDOW_MS = 3000;   // "3 秒內": lowest and highest % over the last 3 s
// Screen order: the mirror shows the person's left leg on the left of the screen.
const LEGS = [['left', '左'], ['right', '右']];
const UNITS = { height: '', knee: '°' };

let history = { left: [], right: [] };   // the last 3 s of live %, for each leg
let peak = { left: {}, right: {} };      // highest % since calibration, trusted frames only
let counters = { left: newCounter(), right: newCounter() };   // rep counter per leg (task 7)
let stop = newStop();                    // 1-minute auto-stop, both legs together (task 8)

// Clear the live checks and the rep counts (when calibration starts again).
export function resetLive() {
  history = { left: [], right: [] };
  peak = { left: {}, right: {} };
  counters = { left: newCounter(), right: newCounter() };
  stop = newStop();
}

// Both legs' rep counters, for the game (task 12). Don't change them outside,
// except "ready", which the ships set (task 13).
export const liveCounters = () => counters;

// For the sets (sets.js): is the auto-stop on, and start its minute again (the mirror and the rest don't count).
export const autoStopped = () => stop.stopped;
export const restartAutoStop = () => { stop.lastPlay = null; };
// For 點解停？ (task 16): stop counting until 繼續 is pressed, and start again.
export function stopCounting() {
  if (!stop.stopped) stopNow(stop, counters, performance.now(), '按停');
  stop.held = true;
}
export function resumeCounting() { Object.assign(stop, { stopped: false, held: false, lastPlay: null }); }

// This frame's % for one leg: { height, knee }, each null if that number has no range.
function livePercent(leg, reading) {
  const pct = {};
  for (const signal of SIGNALS) pct[signal] = percent(reading[signal], leg.rest[signal], leg.best[signal]);
  return pct;
}

// Call once per camera frame after calibration: remember this frame's %.
export function trackLive(cal, readings, time) {
  // Auto-stopped: the counters stay frozen until a lift past 50% on either leg.
  const stopped = checkResume(stop, readings, cal.legs, time);
  for (const [side] of LEGS) {
    if (!cal.legs[side]) continue;                          // not calibrated (one-leg test)
    const reading = readings[side];
    if (!stopped) updateCounter(counters[side], reading, cal.legs[side], time);
    if (!reading) continue;                                 // leg not seen in this frame
    const pct = livePercent(cal.legs[side], reading);
    history[side].push({ time, pct });
    history[side] = history[side].filter(entry => time - entry.time <= LIVE_WINDOW_MS);
    // 最高 counts only frames the rep rule trusts (task 7 fix: it used to count every
    // frame, e.g. standing up, and read 289-400%).
    if (counters[side].pct === null) continue;
    for (const signal of SIGNALS) {
      const value = pct[signal];
      if (value !== null && (peak[side][signal] === undefined || value > peak[side][signal])) {
        peak[side][signal] = value;
      }
    }
  }
  checkStop(stop, counters, time);
}

const round = Math.round;
// A saved value with its steadiness, e.g. "-27 (-28~-26)": IQM (lowest~highest).
const saved = (step, signal) =>
  `${round(step[signal])}${UNITS[signal]} (${round(step.spread[signal][0])}~${round(step.spread[signal][1])})`;
const pctText = (value) => (value === null || value === undefined ? '—' : `${value}%`);

// One leg's table. 7 Dec: cut to fit the screen and to show what went wrong. Removed:
// shin cm and shin per hold (calibration settled), 畫面數, and 不計 / 再做 when zero.
// Merged: 100% with 幅度, 而家 with 3 秒內, shin and ankle visibility on one line.
// Added: 最近, the last few events (reps, holds ended early, pauses over 1 s).
function legTable(side, name, leg, reading) {
  const rows = [];
  const row = (label, height, knee) =>
    rows.push(`<tr><th>${label}</th><td>${height}</td><td>${knee}</td></tr>`);
  const line = (text) => rows.push(`<tr><td colspan="3">${text}</td></tr>`);

  row(`${name}腳`, '高度', '膝');
  row('起 0%', saved(leg.rest, 'height'), saved(leg.rest, 'knee'));
  leg.holds.forEach((hold, i) => row(`第 ${i + 1} 次`, saved(hold, 'height'), saved(hold, 'knee')));
  row('100% · 幅度', `${round(leg.best.height)} · ${round(Math.abs(leg.best.height - leg.rest.height))}`,
    `${round(leg.best.knee)}° · ${round(Math.abs(leg.best.knee - leg.rest.knee))}°`);
  row('兩次相差', pctText(leg.gap.height), pctText(leg.gap.knee));

  // Live checks: now, with the lowest~highest over the last 3 s in brackets.
  const now = reading ? livePercent(leg, reading) : {};
  const recent = (signal) => {
    const values = history[side].map(entry => entry.pct[signal]).filter(v => v !== null);
    return values.length ? ` (${Math.min(...values)}~${Math.max(...values)})` : '';
  };
  row('而家 (3 秒內)', pctText(now.height) + recent('height'), pctText(now.knee) + recent('knee'));
  row('最高', pctText(peak[side].height), pctText(peak[side].knee));

  // Shin now (short shin → rule 2) and ankle visibility, on one line.
  const shinNow = reading ? `${round(reading.shin / leg.rest.shin * 100)}%` : '—';
  const lowestHoldVis = Math.min(...leg.holds.map(hold => hold.spread.vis[0]));
  line(`脛 ${shinNow} · 踝可見度 起 ${leg.rest.spread.vis[0]}% 保持 ${lowestHoldVis}% 而家 ${reading ? reading.vis + '%' : '—'}`);

  // Calibration problems, only when there were any.
  const steps = [leg.rest, ...leg.holds];
  const problems = [];
  if (leg.holds.length > 2) problems.push(`再做 ${leg.holds.length - 2} 次（100% 用最後兩次）`);
  if (steps.some(step => step.dropped)) problems.push(`不計（踝 <${MIN_VIS}%）${steps.map(step => step.dropped).join('/')}`);
  if (problems.length) line(problems.join(' · '));
  for (const warning of leg.warnings) line(`⚠ ${warning}`);
  // Steps that ended in 看不到腳 (7 Dec, diagnostic).
  for (const f of leg.failed) {
    const where = f.step === 'rest' ? '起' : `第 ${f.hold} 次保持`;
    line(`看不到腳：${where}，用到 ${f.used} 格，踝 <${MIN_VIS}% ${f.dropped} 格，` +
      `完全看不到 ${f.unseen} 格，最低 ${f.lowestVis ?? '—'}%`);
  }

  // Task 8: crushed ships (lowered too early) and how many lifts fell in each range band.
  const counter = counters[side];
  line(`太早放低 ${counter.crushed} · 幅度分佈 ${BANDS.map(([low, label]) => `${label} ${counter.bands[low]}`).join(' · ')}`);

  // Task 8b (7 Dec, user's request): drops below 40% during a lift, to judge the
  // "lift ends after 0.75 s below 40%" rule. e.g. "跌穿 40%：撐過 3（最長 0.4s，最低 22%）·
  // 分開 1 · 近：0.7s 18% 分開；0.3s 31% 撐過". A split dip of only a little over 0.75 s
  // probably cut one real lift in two.
  const dips = counter.dips;
  const dipTime = d => (d.split && d.ms >= DIP_MAX_MS ? `≥${DIP_MAX_MS / 1000}s` : seconds(d.ms));
  const heldText = dips.held ? `（最長 ${seconds(dips.longestHeld)}，最低 ${dips.lowestHeld}%）` : '';
  const recentDips = [...dips.recent].reverse()
    .map(d => `${dipTime(d)} ${d.low}% ${d.split ? '分開' : '撐過'}`).join('；');
  line(`跌穿 ${LIFT_END}%：撐過 ${dips.held}${heldText} · 分開 ${dips.split}` +
    (recentDips ? ` · 近：${recentDips}` : ''));

  // How often each part of the rule was used since calibration (to judge it at task 9).
  const tally = counters[side].tally;
  const total = Object.values(tally).reduce((sum, n) => sum + n, 0) || 1;
  line(`判斷：${Object.keys(REASONS).filter(key => tally[key])
    .map(key => `${REASONS[key]} ${Math.round(tally[key] / total * 100)}%`).join('，')}`);
  // The last few events, newest first, with seconds since calibration.
  const events = [...counters[side].events].reverse();
  line(`最近：${events.length ? events.map(e => `${Math.round(e.time / 1000)}s ${e.text}`).join('；') : '—'}`);

  return `<table class="${side}">${rows.join('')}</table>`;
}

// The big line for one leg, readable from the chair: reps, the hold timer, and
// whether the rule is trusting this frame. e.g. "右腳 3 次 · 保持 1.8 秒".
function counterLine(side, name) {
  const counter = counters[side];
  let state;
  if (counter.pct === null) state = REASONS[counter.reason];
  else if (counter.holding) state = `保持 ${(counter.holdMs / 1000).toFixed(1)} / ${HOLD_MS / 1000} 秒`;
  else if (!counter.armed) state = '放低隻腳';
  else state = `${counter.pct}%`;
  return `<div class="counter ${side}${counter.pct === null ? ' paused' : ''}">` +
    `${name}腳 ${counter.reps} 次<br>${state}</div>`;
}

// The whole panel: the rep counters on top, then both legs' tables side by side.
export function resultsHtml(cal, readings) {
  const counterRow = LEGS.map(([side, name]) => counterLine(side, name)).join('');
  const tables = LEGS.map(([side, name]) => legTable(side, name, cal.legs[side], readings[side])).join('');
  // Auto-stop summary (task 8), only once it has happened.
  const stopLine = stop.count ? `<div class="stops">自動停止（${STOP_MS / 1000} 秒冇舉腳）${stop.count} 次` +
    (stop.uncounted ? `，${stop.uncounted} 次太早放低唔計` : '') + '</div>' : '';
  return `<div class="counters">${counterRow}</div>${stopLine}<div class="tables">${tables}</div>`;
}
