// The calibration check: the address ending in ?check. The normal game with its normal rules, plus a panel that records why
// calibration asks to do a step again, and a report to copy or save. Numbers only, never the picture. Nothing is sent anywhere.
//
// Calibration (calibration.js) repeats a step for two reasons:
//   看不到腳，再做一次  a leg had fewer than 10 clear readings in the step
//   再做一次            the two lifts of a leg were too far apart
// During the game it goes on recording: jumps of the ankle point, and a line of numbers for both legs every 0.25 s.
// This file only watches: it compares calibration before and after each frame, and changes nothing in it.

import { MIN_VIS, HOLD_GAP_LIMIT, SMALL_RANGE } from './calibration.js';
import { SHORT_SHIN } from './reps.js';

const NEEDED = 10;     // clear readings a step needs (MIN_SAMPLES in calibration.js)
const EDGE = 0.97;     // an ankle this far across or down the picture is at its edge
const DARK = 50;       // average brightness under this (0 to 255) is dark. Claude's guess
const JUMP = 0.05;     // the ankle point moving more than 5% of the picture between two pictures: a leg doesn't do that. Claude's guess
const ROW_MS = 250, KEEP = 960, COPIED = 240;   // a line this often; keep the last 4 min; the copied report holds the last minute
const JOINTS = { right: { hip: 24, knee: 26, ankle: 28 }, left: { hip: 23, knee: 25, ankle: 27 } };

const middle = list => list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : null;
const percentOf = value => value === null ? '?' : `${Math.round(value * 100)}%`;

// Why did this leg have too few clear readings? frames = what was seen of it in this step. Returns one plain sentence.
export function whyUnseen(frames, seconds, light) {
  const found = frames.filter(Boolean), unclear = found.filter(f => Math.round(f.ankle * 100) < MIN_VIS);
  if (frames.length < NEEDED * 1.5) return `LAPTOP TOO SLOW: only ${frames.length} pictures in ${seconds.toFixed(1)} s (needs ${NEEDED} clear ones)`;
  if (found.length < frames.length / 2) return `NOBODY FOUND in ${frames.length - found.length} of ${frames.length} pictures: whole body in view? enough light?`;
  const x = middle(unclear.map(f => f.x)), y = middle(unclear.map(f => f.y));
  if (y > EDGE || x > EDGE || x < 1 - EDGE) return 'FOOT AT THE EDGE of the picture or outside it: move the laptop back or tilt the screen';
  if (light !== null && light < DARK) return `TOO DARK: brightness ${light} of 255`;
  if (middle(unclear.map(f => f.knee)) < MIN_VIS / 100) return 'WHOLE LEG UNCLEAR, knee too: something in front of it, a blanket, or loose clothes?';
  return 'ANKLE UNCLEAR although it is in the picture: toes pointing at the camera, long trousers, or shoes the colour of the floor?';
}

// Why were the two lifts too far apart? leg = that leg's calibration.
export function whyApart(leg) {
  const [one, two] = leg.holds.slice(-2), reasons = [];
  for (const [key, name, unit] of [['height', 'foot height', ''], ['knee', 'knee bend', '°']]) {
    if (leg.gap[key] > HOLD_GAP_LIMIT) reasons.push(`${name} differs by ${leg.gap[key]}% (limit ${HOLD_GAP_LIMIT}%): ${one[key].toFixed(1)}${unit} then ${two[key].toFixed(1)}${unit}, rest ${leg.rest[key].toFixed(1)}${unit}`);
  }
  const shin = Math.round(Math.min(one.shin, two.shin) / leg.rest.shin * 100);
  if (shin < SHORT_SHIN) reasons.push(`shin looks short (${shin}% of rest): the tracking may be misreading the foot, toes pointing at the camera?`);
  if (Math.abs(leg.best.height - leg.rest.height) < SMALL_RANGE) reasons.push('the lift is very small in the picture, so small differences count a lot');
  return `LIFTS TOO DIFFERENT: ${reasons.join('; ')}`;
}

const STYLE = `
  #check { position: absolute; right: 2.4cqw; top: 2.4cqw; z-index: 3; width: 33cqw; box-sizing: border-box; padding: 1cqw 1.2cqw; border-radius: 0.8cqw;
    background: rgba(16, 24, 32, 0.82); color: white; font: 500 max(11px, 1.15cqw)/1.4 var(--font); text-align: left; }
  #check.small { top: 42%; width: auto; } #check.small :is(.live, .log) { display: none; }
  #check .live { white-space: pre-line; font-variant-numeric: tabular-nums; }
  #check .log { margin: 0.6cqw 0; max-height: 15cqw; overflow-y: auto; border-top: 1px solid rgba(255, 255, 255, 0.35); }
  #check .log div { margin-top: 0.5cqw; } #check .bad { color: #ffd54a; }
  #check button { margin: 0 0.6cqw 0 0; padding: 0.5cqw 1cqw; border: 0; border-radius: 0.5cqw; font: 800 max(12px, 1.3cqw)/1.2 var(--font); cursor: pointer; }`;

// Adds the panel. Returns frame(), called once for every camera picture; update() is calibration's own step.
export function addCheck(stage, modelSize) {
  document.head.append(Object.assign(document.createElement('style'), { textContent: STYLE }));
  const panel = document.createElement('div');
  panel.id = 'check';
  panel.innerHTML = '<div class="live"></div><div class="log"></div><button class="copy">複製報告 Copy report</button><button class="save">儲存 Save</button>';
  stage.append(panel);
  const find = selector => panel.querySelector(selector);

  const events = [], speeds = [], modelTimes = [];
  const eye = Object.assign(document.createElement('canvas'), { width: 32, height: 18 }).getContext('2d', { willReadFrequently: true });
  let began = null, attempts = 0, last = null, shown = 0, light = null, camera = '', latest = {}, known = null;
  let frames = { right: [], left: [] };   // this step, while it is being measured
  const rows = [], jumps = { right: { all: 0, swapped: 0, play: 0 }, left: { all: 0, swapped: 0, play: 0 } };
  let previous = {}, row = null, legCounters = null;

  // The ankle point jumped? "Swapped" = it landed nearer to where the OTHER ankle was.
  function watchJumps(now, playing, pictureShape) {
    const apart = (a, b) => Math.hypot((a.x - b.x) * pictureShape, a.y - b.y);
    for (const side of ['right', 'left']) {
      const foot = latest[side], was = previous[side], other = previous[side === 'right' ? 'left' : 'right'];
      if (!foot || !was) continue;
      const moved = apart(foot, was);
      row[side].moved = Math.max(row[side].moved, moved);
      if (moved < JUMP) continue;
      const swapped = apart(foot, other) < moved && apart(foot, other) < JUMP * 1.5;
      jumps[side].all++;
      if (swapped) jumps[side].swapped++;
      if (playing) jumps[side].play++;
      if (jumps[side].all <= 40) log(now, `${side} ANKLE POINT JUMPED ${percentOf(moved)} of the picture${swapped ? ', onto the other foot' : ''}: from ${percentOf(was.x)} across ${percentOf(was.y)} down to ${percentOf(foot.x)} across ${percentOf(foot.y)} down; sure ${percentOf(was.ankle)} then ${percentOf(foot.ankle)}`, true);
    }
    previous = latest;
  }

  // One line for every ROW_MS: stage | each leg: height lowest~highest, knee bend, shin, lowest sureness, biggest step, % and reason in the game
  function watchRows(now, stage, readings) {
    for (const side of ['right', 'left']) {
      const reading = readings[side], r = row[side];
      if (!reading) { r.lost++; continue; }
      const height = reading.rawHeight ?? reading.height;
      Object.assign(r, { low: Math.min(r.low, height), high: Math.max(r.high, height), knee: reading.knee, shin: reading.shin, vis: Math.min(r.vis, reading.vis) });
    }
    if (now - row.since < ROW_MS) return;
    const leg = (name, side) => {
      const r = row[side], counter = legCounters?.[side];
      const game = counter && stage === 'game' ? ` ${counter.pct ?? '-'}% ${counter.reason}` : '';
      return `${name} ${r.low === Infinity ? 'nobody' : `h${r.low}~${r.high} k${Math.round(r.knee)} s${Math.round(r.shin)} v${r.vis} m${(r.moved * 100).toFixed(1)}`}${game}`;
    };
    rows.push(`${((now - began) / 1000).toFixed(1)} ${stage} | ${leg('R', 'right')} | ${leg('L', 'left')}`);
    if (rows.length > KEEP) rows.shift();
    row = null;
  }

  function log(now, text, bad) {
    events.push({ at: ((now - began) / 1000).toFixed(1), text, bad });
    const line = Object.assign(document.createElement('div'), { textContent: `${events.at(-1).at} s  ${text}`, className: bad ? 'bad' : '' });
    find('.log').append(line);
    line.scrollIntoView({ block: 'nearest' });
  }

  const details = (list, side) => {
    const found = list.filter(Boolean), ankles = found.map(f => f.ankle);
    return `${side}: ${list.length} pictures, ${found.filter(f => Math.round(f.ankle * 100) >= MIN_VIS).length} clear, ${list.length - found.length} without a person; `
      + `sure of ankle ${percentOf(ankles.length ? Math.min(...ankles) : null)} to ${percentOf(ankles.length ? Math.max(...ankles) : null)}, usually ${percentOf(middle(ankles))}; knee ${percentOf(middle(found.map(f => f.knee)))}, hip ${percentOf(middle(found.map(f => f.hip)))}; `
      + `ankle at ${percentOf(middle(found.map(f => f.x)))} across, ${percentOf(middle(found.map(f => f.y)))} down`;
  };

  function report(lines) {
    const count = word => events.filter(event => event.text.includes(word)).length;
    return ['郁吓 calibration check (numbers only, no picture)', new Date().toString(), `Browser: ${navigator.userAgent}`,
      `Camera ${camera}; window ${innerWidth} x ${innerHeight}; ${navigator.hardwareConcurrency ?? '?'} processor cores; model ${modelSize}`,
      `Speed: usually ${middle(speeds) ?? '?'} pictures a second, slowest second ${speeds.length ? Math.min(...speeds) : '?'}; body tracking ${Math.round(middle(modelTimes) ?? 0)} ms each`,
      `Brightness: ${light ?? '?'} of 255`, '',
      `Calibrations started: ${attempts}. 看不到腳 (each foot counted): ${count('看不到腳')}. Lifts too different: ${count('TOO DIFFERENT')}. Lowered too early: ${count('LOWERED')}. Finished: ${count('FINISHED')}`, '',
      ...['right', 'left'].map(side => `${side} ankle point jumped ${jumps[side].all} times (${jumps[side].play} in the game, ${jumps[side].swapped} onto the other foot)`
        + (legCounters ? `; reps ${legCounters[side].reps}; pictures by reason ${JSON.stringify(legCounters[side].tally)}` : '')), '',
      ...events.map(event => `${event.at} s  ${event.text}`), '',
      'Every 0.25 s: seconds, stage | leg: h height lowest~highest, k knee bend, s shin cm, v sure of ankle %, m biggest step %, then % and reason in the game',
      ...rows.slice(-lines)].join('\n');
  }

  find('.copy').onclick = async event => {
    const button = event.target, text = report(COPIED);
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = '已複製 Copied';
    } catch (error) {
      button.textContent = '用「儲存」 Use Save';
    }
    setTimeout(() => { button.textContent = '複製報告 Copy report'; }, 2500);
  };
  find('.save').onclick = () => {
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([report(KEEP)], { type: 'text/plain' })), download: 'yuk-ha-check.txt' });
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  };

  return function frame({ calibration: cal, readings, points, now, modelMs, video, update, counters }) {
    began ??= now;
    if (cal !== known) {
      known = cal;
      frames = { right: [], left: [] };
      if (cal) { attempts++; log(now, `CALIBRATION ${attempts} started`); }
    }
    // What is seen of each leg in this picture; null = nobody.
    const seen = side => {
      if (!points) return null;
      const { hip, knee, ankle } = JOINTS[side], sure = i => points[i].visibility ?? 1;
      return { hip: sure(hip), knee: sure(knee), ankle: sure(ankle), x: points[ankle].x, y: points[ankle].y };
    };
    latest = { right: seen('right'), left: seen('left') };
    legCounters = counters;
    const stage = !cal ? 'before' : cal.done ? 'game' : `${cal.step}-${cal.stage}${cal.step === 'hold' ? `-${cal.side}` : ''}`;
    const fresh = () => ({ low: Infinity, high: -Infinity, knee: 0, shin: 0, vis: 100, moved: 0, lost: 0 });
    row ??= { since: now, right: fresh(), left: fresh() };
    watchJumps(now, stage === 'game', video.videoWidth / video.videoHeight);
    watchRows(now, stage, readings);

    if (cal && !cal.done) {
      const { stage: was, step, side, drops, since, tracks } = cal;
      const before = Object.fromEntries(Object.entries(cal.legs).map(([name, leg]) => [name, { failed: leg.failed.length, holds: leg.holds.length }]));
      if (was === 'measure') for (const name of Object.keys(tracks)) frames[name].push(latest[name]);
      update();
      const what = step === 'rest' ? 'rest (both legs)' : `${side} leg lift`, seconds = (now - since) / 1000;
      let logged = false;
      for (const [name, leg] of Object.entries(cal.legs)) {
        if (leg.failed.length > before[name].failed) {
          log(now, `看不到腳 in ${what}, ${name} foot. ${whyUnseen(frames[name], seconds, light)}`, true);
          log(now, details(frames[name], name));
          logged = true;
        }
        if (leg.holds.length > before[name].holds) {
          const hold = leg.holds.at(-1), gap = leg.holds.length > 1 ? `; differs from the one before: height ${leg.gap.height}%, knee ${leg.gap.knee}%` : '';
          log(now, `${name} lift ${leg.holds.length} measured: height ${hold.height.toFixed(1)}, knee ${hold.knee.toFixed(1)}°, ${hold.frames} clear pictures${gap}`);
          if (cal.note === '再做一次') log(now, `再做一次, ${name} leg. ${whyApart(leg)}`, true);
          else if (leg.warnings.length) log(now, `${name} leg accepted with a warning: ${leg.warnings.join(', ')}`, true);
          logged = true;
        }
      }
      if (cal.drops > drops) log(now, `${what} LOWERED TOO EARLY: the lift starts again`, true);
      else if (was === 'measure' && cal.stage !== 'measure' && !logged) log(now, `${what} measured: ${Object.keys(tracks).map(name => details(frames[name], name)).join(' | ')}`);
      if (cal.stage !== 'measure') frames = { right: [], left: [] };
      if (cal.done) {
        log(now, 'CALIBRATION FINISHED');
        // A small range makes the bridge shake: every small wobble of the ankle point becomes many %.
        for (const [name, leg] of Object.entries(cal.legs)) {
          const range = leg.best.height - leg.rest.height;
          log(now, `${name} leg: rest height ${leg.rest.height.toFixed(1)}, best ${leg.best.height.toFixed(1)}, range ${range.toFixed(1)} (a wobble of 1 = ${range ? Math.round(100 / Math.abs(range)) : '?'}% of the bridge); `
            + `knee ${leg.rest.knee.toFixed(0)}° to ${leg.best.knee.toFixed(0)}°${leg.warnings.length ? `; warnings: ${leg.warnings.join(', ')}` : ''}`, range < SMALL_RANGE * 2);
        }
      }
    } else if (cal) update();

    // Once a second: speed, light and the live lines.
    shown++;
    modelTimes.push(modelMs);
    if (modelTimes.length > 600) modelTimes.shift();
    if (last === null) { last = now; shown = 0; }
    if (now - last < 1000) return;
    speeds.push(Math.round(shown / (now - last) * 1000));
    [last, shown] = [now, 0];
    camera = `${video.videoWidth} x ${video.videoHeight}`;
    eye.drawImage(video, 0, 0, 32, 18);
    const { data } = eye.getImageData(0, 0, 32, 18);
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
    light = Math.round(sum / (data.length / 4));
    const line = (name, foot) => `${name}: ${foot ? `ankle ${percentOf(foot.ankle)} ${Math.round(foot.ankle * 100) >= MIN_VIS ? '✓' : '✗ (needs 50%)'}, ${percentOf(foot.y)} down` : 'nobody seen ✗'}`;
    const jumped = side => jumps[side].all ? `, jumped ${jumps[side].all}×` : '';
    find('.live').textContent = [line('右腳 right', latest.right) + jumped('right'), line('左腳 left', latest.left) + jumped('left'),
      `${speeds.at(-1)} pictures a second${speeds.at(-1) < 8 ? ' ✗ slow' : ''}, brightness ${light}${light < DARK ? ' ✗ dark' : ''}`].join('\n');
    panel.classList.toggle('small', Boolean(cal?.done));   // out of the way once the game starts
  };
}
