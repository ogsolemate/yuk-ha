// Calibration (task 6): finds each leg's 0% (relaxed rest) and 100% (comfortable best).
// Order: one 4 s setup slide (坐直), one rest for both legs together, then two holds with the right leg and two with the left.
// Since 20 Dec the app follows the leg instead of a fixed clock (testers: too long, and they lifted and lowered again and
// again): a hold is measured as soon as the leg is up and still, and the next step starts as soon as it is down.
// Both numbers are calibrated: foot height and estimated knee bend.

export const SETUP_MS = 4000;      // the setup slide at the start, not measured
export const REST_MS = 2000;       // record the relaxed rest for 2 s
export const HOLD_MS = 3000;       // record each hold for 3 s (same as a game hold)

// When a step moves on by itself. Claude's starting values (20 Dec), to check on camera.
const READY_MIN = 1500;    // every instruction stays at least this long, so it can be read
const READY_MAX = 5000;    // measure (or go on after lowering) by now, even if the leg never looked still or down
const LIFT_MAX = 8000;     // the same for a lift, for slow or small movements
const STILL_MS = 600;      // the leg is still when, for this long,
const STILL_HEIGHT = 1.5;  //   the height changes by no more than this (% of the picture)
const STILL_KNEE = 10;     //   and the knee by no more than this (degrees)
const UP_HEIGHT = 4;       // the leg is up when the foot is this much above rest
const UP_KNEE = 15;        //   and the knee is this many degrees straighter than at rest
const DROP_MS = 300;       // down for this long during a hold = lowered too early: the hold starts again
const MAX_DROPS = 2;       // after this many, the hold is measured whatever happens, so nobody gets stuck

export const HOLD_GAP_LIMIT = 15;  // holds more than 15% of the range apart → 再做一次
export const SMALL_RANGE = 5;      // rest to best under 5 units → warning
export const MAX_REDOS = 2;        // after 2 re-dos, accept the holds with a warning
const MIN_SAMPLES = 10;            // fewer camera frames than this = the leg wasn't seen
export const MIN_VIS = 50;         // ankle visibility under 50% → that frame isn't recorded

// Shown in the band for SETUP_MS after 開始校準 is pressed, before the rest.
// The second slide (兩腳稍為分開，腳尖微微向外) was removed on 27 Dec: the user finds it no longer necessary.
export const SETUP_CUE = '坐直';

// The two numbers that get a 0% and a 100%.
export const SIGNALS = ['height', 'knee'];
const SIGNAL_NAMES = { height: '高度', knee: '膝' };
const LEG_NAMES = { right: '右', left: '左' };

// Interquartile mean (IQM): sort the list, drop the lowest quarter and the highest
// quarter, and average the middle half. Glitchy frames land at the ends and are dropped,
// like the median, but averaging the middle half gives a steadier value than picking one.
// (6 Dec: user chose IQM over the median. It copes with up to 25% bad frames at each end.)
export function iqm(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const quarter = Math.floor(sorted.length / 4);
  const middle = sorted.slice(quarter, sorted.length - quarter);
  return middle.reduce((sum, value) => sum + value, 0) / middle.length;
}

// % = (now − rest) ÷ (best − rest). Rest is 0%, best is 100%.
// Works for the knee too, where the number goes DOWN as the leg straightens.
// null if rest and best are the same (no range, so no %).
export function percent(now, rest, best) {
  if (best === rest) return null;
  return Math.round((now - rest) / (best - rest) * 100);
}

// How far apart two holds are, as a % of the range (rest to the average of the holds).
export function holdGap(hold1, hold2, rest) {
  const best = (hold1 + hold2) / 2;
  if (best === rest) return null;
  return Math.round(Math.abs(hold1 - hold2) / Math.abs(best - rest) * 100);
}

// A fresh calibration: the setup cue first, then the rest.
// onlyLeg = 'right' or 'left' to calibrate that leg alone (a test option, 15 Dec), or null for both.
export function startCalibration(time, onlyLeg = null) {
  const newLeg = () => ({ rest: null, holds: [], best: null, gap: null, warnings: [],
    failed: [] });   // steps that ended in 看不到腳, and why (developer view, 7 Dec)
  const cal = {
    side: onlyLeg ?? 'right', // which leg is being calibrated (the rest is for both)
    step: 'rest',             // 'rest' or 'hold'
    stage: 'setup',           // 'setup' (the slide), 'ready' (get into position), 'measure' or 'lower'
    since: time,              // when this stage began (milliseconds)
    tracks: {},               // what is recorded for each leg in this step
    drops: 0,                 // times this hold was lowered too early
    downSince: null,
    wasUp: false,             // the leg was really up when the measuring began
    redos: 0,                 // re-dos used for this leg
    note: '',                 // extra line on screen, e.g. 再做一次
    legs: onlyLeg ? { [onlyLeg]: newLeg() } : { right: newLeg(), left: newLeg() },
    complete: false,          // everything is measured; only the last lowering is left
    done: false
  };
  clearTracks(cal);
  return cal;
}

// The legs measured in this step: both at rest, one in a hold.
const sidesNow = cal => cal.step === 'rest' ? Object.keys(cal.legs) : [cal.side];

function clearTracks(cal) {
  cal.tracks = Object.fromEntries(sidesNow(cal).map(side => [side, {
    samples: [],              // the numbers recorded during this step
    dropped: 0,               // frames left out this step (ankle visibility under MIN_VIS)
    unseen: 0,                // frames this step where nobody was seen
    lowestVis: null,          // lowest ankle visibility this step
    recent: []                // the last STILL_MS, to tell whether the leg is still
  }]));
  cal.downSince = null;
}

function enter(cal, stage, time) {
  cal.stage = stage;
  cal.since = time;
  clearTracks(cal);
}

function goTo(cal, step, stage, time) {
  cal.step = step;
  cal.drops = 0;
  enter(cal, stage, time);
}

const spreadOf = (list, key) => Math.max(...list.map(r => r[key])) - Math.min(...list.map(r => r[key]));

// Has the leg been seen, and hardly moved, for the last STILL_MS?
function isStill({ recent }, time) {
  return recent.length >= 5 && time - recent[0].time >= STILL_MS * 0.8
    && spreadOf(recent, 'height') <= STILL_HEIGHT && spreadOf(recent, 'knee') <= STILL_KNEE;
}

// Up and down are judged against this leg's own rest. Both numbers must agree, so a glitch in one changes nothing.
const isUp = (leg, reading) =>
  reading.height >= leg.rest.height + UP_HEIGHT && reading.knee <= leg.rest.knee - UP_KNEE;
const isDown = (leg, reading) =>
  reading.height < leg.rest.height + UP_HEIGHT && reading.knee > leg.rest.knee - UP_KNEE;

// Call once per camera frame. readings = { right, left }, each { height, knee, shin }
// or null if that leg wasn't seen in this frame.
export function updateCalibration(cal, readings, time) {
  if (cal.done) return;
  const waited = time - cal.since;
  if (cal.stage === 'setup') {
    if (waited >= SETUP_MS) enter(cal, 'ready', time);
    return;
  }
  for (const [side, track] of Object.entries(cal.tracks)) remember(track, readings[side], time, cal.stage === 'measure');
  const leg = cal.legs[cal.side], reading = readings[cal.side];
  const seen = reading && reading.vis >= MIN_VIS;

  if (cal.stage === 'ready') {
    const tracks = Object.values(cal.tracks);
    const still = tracks.every(track => isStill(track, time));
    const ready = still && (cal.step === 'rest' || (seen && isUp(leg, reading)));
    // Nobody in the picture: no use waiting longer, the measuring then says 看不到腳.
    const longest = cal.step === 'hold' && tracks[0].recent.length ? LIFT_MAX : READY_MAX;
    if ((ready && waited >= READY_MIN) || waited >= longest) {
      cal.wasUp = cal.step === 'hold' && Boolean(seen) && isUp(leg, reading);
      enter(cal, 'measure', time);
    }
  } else if (cal.stage === 'measure') {
    // Lowered too early: the same lift again, with the ring empty.
    if (cal.wasUp && cal.drops < MAX_DROPS && seen) {
      cal.downSince = isDown(leg, reading) ? cal.downSince ?? time : null;
      if (cal.downSince !== null && time - cal.downSince >= DROP_MS) {
        cal.drops++;
        return enter(cal, 'ready', time);
      }
    }
    if (waited >= stepLength(cal.step)) finishStep(cal, time);
  } else if (cal.stage === 'lower') {
    const down = seen && isDown(leg, reading) && isStill(cal.tracks[cal.side], time);
    if ((down && waited >= READY_MIN) || waited >= READY_MAX) afterLowering(cal, time);
  }
}

// Keep this frame's numbers, unless MediaPipe isn't sure it can see the ankle (6 Dec, brought
// forward from 8b): then the frame is left out and counted.
function remember(track, reading, time, measuring) {
  track.recent = track.recent.filter(old => time - old.time <= STILL_MS);
  const clear = reading && reading.vis >= MIN_VIS;
  if (clear) track.recent.push({ time, height: reading.height, knee: reading.knee });
  if (!measuring) return;
  if (clear) track.samples.push(reading);
  else if (reading) track.dropped++;
  else track.unseen++;                                     // nobody seen in this frame
  if (reading && (track.lowestVis === null || reading.vis < track.lowestVis)) track.lowestVis = reading.vis;
}

function stepLength(step) {
  return step === 'rest' ? REST_MS : HOLD_MS;
}

// The leg is down again: the next hold, the other leg, or finished.
function afterLowering(cal, time) {
  if (cal.complete) { cal.done = true; cal.doneAt = time; return; }
  if (cal.next) { cal.side = cal.next; cal.next = null; cal.redos = 0; }
  goTo(cal, 'hold', 'ready', time);
}

// One value per number: the IQM of everything recorded in this step.
// Also kept for the results panel: the lowest and highest value (how steady the step
// was), how many camera frames were recorded, and how many were left out.
function summary({ samples, dropped }) {
  const value = { spread: {}, frames: samples.length, dropped };
  for (const key of Object.keys(samples[0])) {
    const values = samples.map(sample => sample[key]);
    value[key] = iqm(values);
    value.spread[key] = [Math.min(...values), Math.max(...values)];
  }
  return value;
}

// The recording for this step is over: save it, run the checks, choose the next step.
function finishStep(cal, time) {
  const leg = cal.legs[cal.side], { tracks } = cal;
  let unseen = false;
  for (const [side, track] of Object.entries(tracks)) {
    if (track.samples.length >= MIN_SAMPLES) continue;
    unseen = true;
    // Keep a record of why, for the results panel (the retry overwrites this step's data).
    cal.legs[side].failed.push({ step: cal.step, hold: cal.legs[side].holds.length + 1, used: track.samples.length,
      dropped: track.dropped, unseen: track.unseen, lowestVis: track.lowestVis });
  }
  if (unseen) {
    cal.note = '看不到腳，再做一次';                        // same step again
    return goTo(cal, cal.step, cal.step === 'rest' ? 'ready' : 'lower', time);
  }
  cal.note = '';

  if (cal.step === 'rest') {
    for (const [side, track] of Object.entries(tracks)) cal.legs[side].rest = summary(track);   // includes the resting shin length
    return goTo(cal, 'hold', 'ready', time);
  }

  leg.holds.push(summary(tracks[cal.side]));
  goTo(cal, 'hold', 'lower', time);
  if (leg.holds.length < 2) return;                        // second hold next

  // Compare the two most recent holds, for both numbers.
  const [hold1, hold2] = leg.holds.slice(-2);
  leg.best = {};
  leg.gap = {};
  for (const signal of SIGNALS) {
    leg.best[signal] = (hold1[signal] + hold2[signal]) / 2;   // 100% = average of the holds
    leg.gap[signal] = holdGap(hold1[signal], hold2[signal], leg.rest[signal]);
  }

  // Check 1: holds too far apart → 再做一次 (up to MAX_REDOS times).
  const tooFarApart = SIGNALS.some(signal => leg.gap[signal] > HOLD_GAP_LIMIT);
  if (tooFarApart && cal.redos < MAX_REDOS) {
    cal.redos++;
    cal.note = '再做一次';
    return;
  }

  // Warnings (developer view only for now).
  leg.warnings = [];
  if (tooFarApart) leg.warnings.push('兩次相差太大');
  // Check 2: movement too small to measure reliably.
  for (const signal of SIGNALS) {
    if (Math.abs(leg.best[signal] - leg.rest[signal]) < SMALL_RANGE) {
      leg.warnings.push(`${SIGNAL_NAMES[signal]}幅度太細，未必準`);
    }
  }

  // This leg is done. Right → left, then finished (both once the leg is down).
  if (cal.side === 'right' && cal.legs.left) cal.next = 'left';
  else cal.complete = true;
}

// The words to show on screen for the current step (15 Dec, user: must be very clear, the players are
// likely to be elderly; 20 Dec, testers: fewer words). Same signals as the game: green = leg up, blue = leg down.
// Lifting and holding share one message, so nobody thinks the leg should go up and down: only the ring is added.
//   kind   = go (green: leg up), hold (blue: sit still) or '' (dark: relax or lower)
//   status = the line above, e.g. 好嘢！
//   note   = extra message, e.g. 再做一次 (or empty)
//   action = what to do now
//   count  = seconds left, shown ONLY while measuring, and fill = how full the ring around it is (0 to 1)
//   pose   = what the figure beside the words does (figure-real.js): { name, side }
export function instruction(cal, time) {
  const show = (name, side, kind, status, action) => {
    const measuring = cal.stage === 'measure', all = stepLength(cal.step), gone = time - cal.since;
    return { pose: { name, side }, kind, status, note: cal.note, action,
      count: measuring ? Math.max(1, Math.ceil((all - gone) / 1000)) : '', fill: measuring ? Math.min(1, gone / all) : 0 };
  };
  if (cal.stage === 'setup') return show('sit', null, '', '', SETUP_CUE);
  // No praise when the hold has to be repeated: the note says why.
  if (cal.stage === 'lower') return show('lower', cal.side, '', cal.note ? '' : cal.complete ? '完成！' : '好嘢！', '放低');
  if (cal.step === 'rest') {
    return cal.stage === 'measure' ? show('rest', null, 'hold', '', '唔好郁') : show('rest', null, '', '', '放鬆');
  }
  return show(cal.stage === 'measure' ? 'hold' : 'lift', cal.side, 'go', '', `伸直${LEG_NAMES[cal.side]}腳，\n唔好放低`);
}
