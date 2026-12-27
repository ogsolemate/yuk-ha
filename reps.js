// Rep counter (task 7): past 90% starts the hold timer, 3 s held = one rep.
// Task 8 adds: range bands per lift, "lowered too early" (a crushed ship), and the
// 1-minute auto-stop. Runs for each leg separately, after calibration. Developer view
// only for now.
//
// Which number to trust (the user's agree/disagree rule, 6 Dec; changed 7 Dec):
//   1. Knee % confirms the leg is up (KNEE_CONFIRM or more)   → use height %
//   2. Knee % says not up, and the shin looks short vs. rest  → the shin points at the
//      camera, so the 3D knee is unreliable                  → use height %
//   3. Knee % says not up, and the shin looks normal          → unclear: pause the timer
// (7 Dec: was "height and knee within 15 points". After a calibration hold at about
// 25° the knee read 112-118% when fully straight, while height read 92-97%, so they
// were "apart" although both said up. User approved: the knee only has to confirm.)
// The rule applies only when height % is at TARGET (90%) or more, where the hold timer
// runs. Below that nothing can become a rep, so height % is used (6 Dec: user
// approved, after resting with the foot slid back read 唔夾 and froze the counter).
// Also unclear (pause): the leg isn't seen, the height % jumps impossibly far in one
// frame, or it is far above the calibrated range (e.g. standing up).
// 14 Dec (task 12, user approved): one more use of the knee. A knee clearly more bent than
// at rest means the foot is slid or bent back, not lifted → leg down. Not when the shin
// looks short: the knee is unreliable then (rule 2). 15 Dec (user approved): at ANY height %
// (was only under 80%: a foot bent back read up to 202%, and the bridge froze partly open),
// except while a hold is being timed: then it pauses as before, so a wrong knee can't
// crush a ship.
// 15 Dec (user approved): during a hold, height % under DOWN (80%) ends the hold only if the knee
// agrees. Knee still at KNEE_CONFIRM or more, with a normal shin = the leg is still straight and
// only the height reading sagged → the hold goes on, and the % is shown as 80 so the bridge
// stays open. Shin short or no knee number: height alone decides, as before.
// 15 Dec (task 13, user approved): ankle visibility under UNSEEN_VIS = MediaPipe is guessing where the
// ankle is → pause with 看不到腳. (At 0% the bridge twitched and a false crush was counted.)
// 15 Dec (task 14, user: a small drop crushed the ship): a hold is lost only when the foot really comes down:
// under CRUSH (60%) for CRUSH_MS. Between 60% and 80% the timer stops and waits (slip), so a rep still needs
// 3 s at 80% or more. Before, one camera frame under 80% was enough.
// Caveat: both numbers use the same ankle dot, so agreeing is not proof of being right.

import { percent, MIN_VIS } from './calibration.js';

// Shown on the guided test's report, so a screenshot proves which rules ran. Change it
// whenever a rule in this file changes.
export const RULES_VERSION = '27Dec-H（校準唔再叫人分開腳）';

// Starting values, to tune at task 9 (check by eye).
export const TARGET = 90;          // % of the calibrated best that counts as "up"
export const DOWN = 80;            // a hold's timer runs only at this or above (7 Dec, from 8b): between
                                   // 80% and 90% a running hold keeps its timer going.
                                   // After a rep the lift must end (0.75 s below 40%), not just
                                   // 80%, before the next hold: one lift = one rep at most
                                   // (7 Dec, task 8, user's rule). After a crush a new hold
                                   // may start in the same lift (a retry).
export const CRUSH = 60;           // during a hold, under this...
export const CRUSH_MS = 300;       // ...for this long = lowered too early
export const HOLD_MS = 3000;       // held this long = one rep
export const GRACE_MS = 1000;      // during a hold the timer keeps running for the first 1 s
                                   // of any pause (a rep can count then), then freezes
                                   // (7 Dec, user approved; worst case a 2 s hold counts)
export const KNEE_CONFIRM = 75;   // knee % at or above this confirms the leg is up
export const SHORT_SHIN = 80;      // shin under 80% of its resting length = "short"
                                   // (calibration: sole facing 63-74%, good pose 85-107%)
export const FOOT_BACK = -10;      // knee % under this = knee more bent than at rest: the foot is
                                   // back, not lifted (14 Dec; a foot slid back read -32%)
export const MAX_JUMP = 40;        // height % change bigger than this in one frame = glitch
                                   // (a real lift moves about 3-5% per frame)
export const LOWEST = -50;         // height % below this with ankle visibility under MIN_VIS
                                   // = feet out of the picture (pause)
export const UNSEEN_VIS = 10;      // ankle visibility under this = the ankle isn't seen at all (pause).
                                   // Good runs read 84% or more
export const HIGHEST = 250;        // height % above this = not a real reading (standing up read about 300-400%; 7 Dec: was 150,
                                   // but a small calibration range read 178% fully straight)

// Task 8 (7 Dec, user approved).
// A "lift" starts when the trusted % reaches LIFT_START and ends when it drops below
// LIFT_END (10 points lower, so wobble around 50% isn't many lifts). Its highest % puts
// it in a range band. Lifts under 50% aren't counted: a foot slid back at rest read 33%.
export const LIFT_START = 50;
export const LIFT_END = 40;
export const LIFT_END_MS = 750;    // ...and stays below it this long (7 Dec, after trying it:
                                   // with a 9-10 unit range a sag easily dips under 40%, so
                                   // a brief dip no longer ends the lift; was 1 s, felt too
                                   // long, then 0.5 s. 8 Dec: 0.75 s, user approved after the
                                   // sag tests: a held sag took 0.4 s, too close to 0.5 s)
export const BANDS = [             // lowest % of each band, and its label
  [50, '50–79%'], [80, '80–89%'], [90, '90–109%'], [110, '110%+']
];
// Auto-stop: no lift past LIFT_START on either leg for this long (leg resting, or not
// seen at all, counts as no play). &stop=10 in the address = 10 s, for testing only.
const stopParam = typeof location === 'undefined' ? 0
  : Number(new URLSearchParams(location.search).get('stop'));
export const STOP_MS = stopParam > 0 ? stopParam * 1000 : 60000;

// Why a frame was used or paused. Shown in developer view.
export const REASONS = {
  low: '未到 90%',                 // below TARGET: height % alone
  footBack: '腳向後，當放低',      // knee more bent than at rest: leg down
  gap: '保持中（80–90%）',         // 80-90% during a hold: height % alone, timer keeps going
  slip: '跌咗少少，暫停計時',     // under 80% during a hold, but not lowered (see CRUSH)
  sag: '高度跌，膝仍直',           // under 80% during a hold, but the knee is still straight
  agree: '膝確認',                 // rule 1
  shortShin: '脛短，用高度',       // rule 2
  disagree: '唔夾，暫停',          // rule 3
  unseen: '看不到腳，暫停',
  jump: '跳得太快，暫停',
  outside: '超出範圍，暫停',
  stopped: '自動停止，舉腳繼續'    // task 8: shown while auto-stopped (not a frame reason)
};

// Decide whether this frame can be trusted, and which % to use.
// reading = this frame's numbers for the leg (or null); leg = its calibration;
// lastHeight = the UNSMOOTHED height % in the previous frame (or null);
// holding = true while a hold is being timed.
// Returns { pct, reason, height, knee, raw }: pct is null when unclear; raw is this
// frame's unsmoothed height %, for the next frame's jump check.
export function judge(reading, leg, lastHeight, holding = false) {
  if (!reading || reading.vis < UNSEEN_VIS) return { pct: null, reason: 'unseen', height: null, knee: null, raw: null };
  const height = percent(reading.height, leg.rest.height, leg.best.height);
  const knee = percent(reading.knee, leg.rest.knee, leg.best.knee);
  // Task 8b: the jump check compares UNSMOOTHED numbers (smoothing would shrink a glitch
  // until it no longer looks like a jump). rawHeight is missing only in old test data.
  const raw = percent(reading.rawHeight ?? reading.height, leg.rest.height, leg.best.height);
  const result = (pct, reason) => ({ pct, reason, height, knee, raw });

  if (height === null) return result(null, 'outside');           // no range: can't judge
  // Foot back (see the top). Under DOWN a hold has ended anyway, so it applies there too.
  const shinPct = reading.shin / leg.rest.shin * 100;
  const footBack = knee !== null && knee < FOOT_BACK && shinPct >= SHORT_SHIN
    && (height < DOWN || !holding);
  if (height > HIGHEST && !footBack) return result(null, 'outside');
  // Very low AND MediaPipe unsure of the ankle: the feet are probably out of the picture
  // (7 Dec: -693% with 1% visibility when close to the laptop), so don't trust it.
  // Otherwise low visibility alone does NOT pause (above UNSEEN_VIS): normal holds must not freeze.
  if (height < LOWEST && reading.vis < MIN_VIS) return result(null, 'unseen');
  if (lastHeight !== null && raw !== null && Math.abs(raw - lastHeight) > MAX_JUMP) return result(null, 'jump');
  // Below 90% (even very low, e.g. -74%) no rep is possible, so height % alone is used.
  // 7 Dec: below -50% used to pause; a foot slid back at rest read -74% with a small
  // range, so the user approved treating it as "leg down" (the jump check still applies).
  // Foot back = 0%, or lower if the height already reads lower.
  if (footBack) return result(Math.min(height, 0), 'footBack');
  // Height sagged during a hold but the knee is still straight: not lowered (see the top).
  if (holding && height < DOWN && knee !== null && knee >= KNEE_CONFIRM && shinPct >= SHORT_SHIN) {
    return result(DOWN, 'sag');
  }
  if (height < TARGET) return result(height, 'low');
  // No knee range: only one number, so use height.
  if (knee === null || knee >= KNEE_CONFIRM) return result(height, 'agree');
  if (shinPct < SHORT_SHIN) return result(height, 'shortShin');
  return result(null, 'disagree');
}

// A fresh counter for one leg.
export function newCounter() {
  return {
    reps: 0,           // reps counted
    holdMs: 0,         // how long the current hold has lasted (pauses don't add time)
    holding: false,    // above TARGET and the timer is running
    slipMs: 0,         // during a hold: how long the foot has been under DOWN
    underSince: null,  // during a hold: when the foot went under CRUSH
    holdStart: null,   // when the current hold started (for the 最近 line)
    pauseMs: 0,        // how long the current pause has lasted
    pauseReason: null, // why the current pause started
    armed: true,       // false after a rep, until the lift ends (below LIFT_END, 40%)
    ready: true,       // false = no ship at the bridge yet, so no hold may start (task 13; set by
                       // ships.js, always true without ships)
    startTime: null,   // time of the first frame after calibration
    lastTime: null,    // time of the previous frame
    lastHeight: null,  // unsmoothed height % in the previous frame (for the jump check)
    lastTrusted: null, // the last trusted % (was the leg up before a pause?)
    reason: null,      // this frame's reason (see REASONS)
    pct: null,         // this frame's trusted % (null when paused)
    peak: null,        // highest trusted % since calibration (replaces the old 最高)
    tally: {},         // how many frames had each reason, to judge the rule at task 9
    events: [],        // the last few things that happened (最近, developer view, 7 Dec)
    crushed: 0,        // holds lowered too early (below 60% before 3 s): a crushed ship
    lastOutcome: null, // the latest rep or crush { kind, time }, for the auto-stop rule
    lift: null,        // the lift in progress: its highest trusted % so far
    lowSince: null,    // when the lift's % went below LIFT_END (it ends after LIFT_END_MS)
    dips: newDips(),   // every drop below LIFT_END during a lift (8b, to judge the 0.75 s rule)
    bands: Object.fromEntries(BANDS.map(([low]) => [low, 0]))   // lifts per range band
  };
}

const MAX_EVENTS = 4;
const seconds = ms => `${(ms / 1000).toFixed(1)}s`;

// Remember something that happened, so a screenshot shows what went wrong and when.
function logEvent(counter, time, text) {
  counter.events.push({ time: time - counter.startTime, text });
  if (counter.events.length > MAX_EVENTS) counter.events.shift();
}

// Call once per camera frame after calibration.
export function updateCounter(counter, reading, leg, time) {
  const frame = judge(reading, leg, counter.lastHeight, counter.holding);
  if (counter.startTime === null) counter.startTime = time;
  const elapsed = counter.lastTime === null ? 0 : time - counter.lastTime;
  // 80-90% while a hold is running: the gap, the timer keeps going.
  const inGap = frame.pct !== null && frame.pct >= DOWN && frame.pct < TARGET && counter.holding;
  if (inGap && frame.reason !== 'sag') frame.reason = 'gap';
  counter.lastTime = time;
  counter.lastHeight = frame.raw;   // unsmoothed, for the jump check
  counter.reason = frame.reason;
  counter.pct = frame.pct;
  counter.tally[frame.reason] = (counter.tally[frame.reason] ?? 0) + 1;

  if (frame.pct === null) {         // unclear: pause
    if (counter.pauseMs === 0) counter.pauseReason = frame.reason;
    const before = counter.pauseMs;
    counter.pauseMs += elapsed;
    // During a hold the timer keeps running for the first GRACE_MS of the pause (a rep
    // can count then), then freezes: it keeps the time so far but adds none.
    if (counter.holding && counter.slipMs === 0) {
      const counted = Math.min(counter.pauseMs, GRACE_MS) - Math.min(before, GRACE_MS);
      if (counted > 0) addHoldTime(counter, counted, time);
    }
    return;
  }
  // Clear again. A pause over 1 s while the leg was up is worth knowing about.
  if (counter.pauseMs > GRACE_MS && counter.lastTrusted !== null && counter.lastTrusted >= DOWN) {
    logEvent(counter, time, `${REASONS[counter.pauseReason].split('，')[0]} ${seconds(counter.pauseMs)}`);
  }
  counter.pauseMs = 0;
  counter.lastTrusted = frame.pct;
  if (counter.peak === null || frame.pct > counter.peak) counter.peak = frame.pct;
  trackLift(counter, frame.pct, time);

  if (frame.pct < DOWN) {           // below 80%
    // Lowered too early: a hold had started and the leg came down (trusted readings under
    // CRUSH for CRUSH_MS) before 3 s. In the game this crushes the ship. A smaller or
    // shorter drop only stops the timer.
    if (counter.holding) {
      counter.slipMs += elapsed;
      if (frame.pct >= CRUSH) counter.underSince = null;
      else counter.underSince ??= time;
      if (counter.underSince === null || time - counter.underSince < CRUSH_MS) {
        counter.tally[frame.reason]--;
        counter.reason = 'slip';
        counter.tally.slip = (counter.tally.slip ?? 0) + 1;
        return;
      }
      counter.crushed++;
      counter.lastOutcome = { kind: 'crush', time };
      logEvent(counter, time, `太早放低 ${seconds(counter.holdMs)}（${frame.pct}%）`);
    }
    counter.holding = false;
    counter.holdMs = 0;
    counter.slipMs = 0;
    counter.underSince = null;
    // Re-arm only when the lift is over (0.75 s below 40%): one lift gives at most one rep.
    // A crush leaves it armed, so the tester can retry in the same lift.
    if (counter.lift === null && frame.pct < LIFT_END) counter.armed = true;
    return;
  }
  counter.slipMs = 0;
  counter.underSince = null;
  if (frame.pct < TARGET && !counter.holding) return;  // 80-90%, no hold: nothing starts
  if (!counter.armed) return;       // still up after a rep: lower the leg below 40% first
  if (!counter.ready && !counter.holding) return;   // the ship isn't here yet: the timer waits for it
  if (counter.holding) addHoldTime(counter, elapsed, time);
  else { counter.holding = true; counter.holdMs = 0; counter.holdStart = time; }
}

// Add time to the running hold; at 3 s count one rep. The 最近 line shows how long the
// rep really took (longer than 3 s if a pause froze the timer).
function addHoldTime(counter, ms, time) {
  counter.holdMs += ms;
  if (counter.holdMs >= HOLD_MS) {
    counter.reps++;
    counter.lastOutcome = { kind: 'rep', time };
    logEvent(counter, time, `第 ${counter.reps} 下 ✓ ${seconds(time - counter.holdStart)}`);
    counter.holding = false;
    counter.holdMs = 0;
    counter.armed = false;
  }
}

// Dips (task 8b, 7 Dec, user's request): to judge the "0.75 s below 40%" rule, every drop
// below 40% during a lift is recorded: how long it stayed below 40% and how low it went.
//   held  (撐過) = back above 40% within 0.75 s: the lift carried on
//   split (分開) = 0.75 s or more: the lift ended. Timing carries on until the leg is back
//                  above 40% (up to DIP_MAX_MS), so a short real dip (e.g. 0.7 s) can be
//                  told apart from a real rest. ≥3s = the leg really rested
export const DIP_MAX_MS = 3000;
const DIP_RECENT = 3;              // how many recent dips the panel lists

function newDips() {
  return { held: 0, split: 0, longestHeld: 0, lowestHeld: null,
    open: null,      // the dip in progress { start, low, split }
    recent: [] };    // the last few finished dips { ms, low, split }, newest last
}

function trackDip(counter, pct, time) {
  const dips = counter.dips;
  const open = dips.open;
  if (pct < LIFT_END) {
    if (open) { open.low = Math.min(open.low, pct); }
    else if (counter.lift !== null) dips.open = { start: time, low: pct, split: false };
    // A split dip stops being timed after DIP_MAX_MS: the leg is resting.
    if (dips.open && dips.open.split && time - dips.open.start >= DIP_MAX_MS) finishDip(dips, time);
    return;
  }
  if (open) finishDip(dips, time);  // back above 40%
}

function finishDip(dips, time) {
  const dip = { ms: time - dips.open.start, low: dips.open.low, split: dips.open.split };
  dips.open = null;
  if (dip.split) dips.split++;
  else {
    dips.held++;
    dips.longestHeld = Math.max(dips.longestHeld, dip.ms);
    dips.lowestHeld = dips.lowestHeld === null ? dip.low : Math.min(dips.lowestHeld, dip.low);
  }
  dips.recent.push(dip);
  if (dips.recent.length > DIP_RECENT) dips.recent.shift();
}

// Range bands: follow the current lift, and put it in its band when it ends.
function trackLift(counter, pct, time) {
  trackDip(counter, pct, time);
  if (counter.lift === null) {
    if (pct >= LIFT_START) counter.lift = pct;
    return;
  }
  counter.lift = Math.max(counter.lift, pct);
  // The lift ends only after 0.75 s below 40% (trusted frames; a pause doesn't reset it).
  if (pct >= LIFT_END) counter.lowSince = null;
  else if (counter.lowSince === null) counter.lowSince = time;
  else if (time - counter.lowSince >= LIFT_END_MS) {
    if (counter.dips.open) counter.dips.open.split = true;
    endLift(counter, time);
  }
}

function endLift(counter, time) {
  if (counter.lift === null) return;
  const band = BANDS.filter(([low]) => counter.lift >= low).pop()[0];
  counter.bands[band]++;
  // Lifts that never reached 90% would otherwise leave no trace in 最近.
  if (counter.lift < TARGET) logEvent(counter, time, `舉到 ${counter.lift}%`);
  counter.lift = null;
  counter.lowSince = null;
}

// Auto-stop (task 8), for both legs together.
export function newStop() {
  return { lastPlay: null, stopped: false, held: false, count: 0, uncounted: 0 };
}

// Call once per camera frame, BEFORE updating the counters. While stopped, a lift past
// LIFT_START on either leg resumes counting. Returns true if still stopped (then don't
// update the counters: they stay frozen).
// held = the normal game asks 點解停？ (task 16): only 繼續 resumes, so a leg that moves in pain can't.
export function checkResume(stop, readings, legs, time) {
  if (!stop.stopped) return false;
  if (stop.held) return true;
  for (const side of Object.keys(legs)) {
    const frame = judge(readings[side], legs[side], null);
    if (frame.pct !== null && frame.pct >= LIFT_START) {
      stop.stopped = false;
      stop.lastPlay = time;
      return false;
    }
  }
  return true;
}

// Call once per camera frame, AFTER updating the counters.
export function checkStop(stop, counters, time) {
  if (stop.stopped) return;
  const all = Object.values(counters);
  if (stop.lastPlay === null || all.some(c => c.pct !== null && c.pct >= LIFT_START)) {
    stop.lastPlay = time;
    return;
  }
  if (time - stop.lastPlay < STOP_MS) return;
  stop.count++;
  stopNow(stop, counters, time, '自動停止');
}

// Stop counting on both legs: after the minute above, or when 停一停 is pressed (task 16).
export function stopNow(stop, counters, time, text) {
  const all = Object.values(counters);
  stop.stopped = true;
  // The plan: after an auto-stop the last crush isn't counted as a failed rep (the
  // tester may have stopped because of pain or tiredness).
  const latest = all.filter(c => c.lastOutcome)
    .sort((a, b) => b.lastOutcome.time - a.lastOutcome.time)[0];
  if (latest && latest.lastOutcome.kind === 'crush') {
    latest.crushed--;
    stop.uncounted++;
    logEvent(latest, time, '最後一次太早放低唔計');
  }
  // Freeze each leg cleanly: an open lift is put in its band, a hold frozen by a long
  // pause is dropped (not a crush), and the next frame starts fresh (no jump check, no
  // time added for the stopped minute).
  for (const c of all) {
    endLift(c, time);
    c.dips.open = null;   // a dip cut short by the auto-stop isn't recorded
    c.lastOutcome = null;
    c.holding = false;
    c.holdMs = 0;
    c.slipMs = 0;
    c.underSince = null;
    c.pauseMs = 0;
    c.lastTime = null;
    c.lastHeight = null;
    c.pct = null;
    c.reason = 'stopped';
    logEvent(c, time, text);
  }
}
