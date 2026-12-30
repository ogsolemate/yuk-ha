// The adjusted leg rule (30 Dec 2026): is this foot lifted, and how far should the bridge open? No camera and no screen here.
// An OPTION, used only by bridge-test.html. The game (reps.js, calibration.js) doesn't use it.
//
//   Starts  when most pictures in the last 0.12 s show the foot at 60% or more, and it doesn't look like a resting foot.
//   Resting look = toes hanging as they do at rest AND the ankle is clearly seen (a foot pulled back under the chair reads high).
//   Unless  the ankle got clearly harder to see just as the foot rose (30Dec-E): a lift with the toes down does that, a foot sliding back doesn't.
//   Stays   resting once it has looked so for 0.15 s, until the toes rise or the foot comes down, even if the ankle gets hard to see (30Dec-F).
//   Hidden  = ankle under 20% sure: the reading is a guess, so it can't start a lift or open the bridge (30Dec-B).
//             Unless the toes are clearly up, 8 or more (31Dec-A): a foot on the floor lifted only its toes 5.5 at most.
//   Then    only foot height counts, so a toe or ankle glitch can't end a lift.
//   Ends    when the foot has read under 60% for 0.25 s.

import { oneEuro, SETTINGS } from './smoothing.js';

export const RULES_VERSION = '31Dec-A';

export const UP = 60;            // % of the calibrated lift
export const START_MS = 120;     // judged over this long...
export const START_SHARE = 0.6;  // ...this share of the pictures must agree...
export const START_LEAST = 3;    // ...and there must be at least this many
export const END_MS = 250;
export const TOES_UP = 5;        // toes this far up from their place at rest, in % of the picture's height, measured against the ankle
export const ANKLE_SURE = 60;    // %
export const ANKLE_DROP = 16;    // points less sure than at rest = a lift. 13 foot slides: 13 at most. The user's late lift, 30 Dec 23:35: 17 to 26
export const SLID_MS = 150;      // after looking like a resting foot for this long, high up, the drop alone no longer counts (at 300, a resting foot got a rep)
export const ANKLE_HIDDEN = 20;  // %, under this the ankle is a guess
export const HIDDEN_TOES = 8;    // ...but toes this far up still show a lift. At 7, a hidden resting foot whose toes read 7 too high opened the bridge twice as long
export const HOLD_MS = 3000;     // held this long = one rep, as in the game
export const LOST_MS = 1000;     // nobody seen for this long ends a lift (the game's limit for a pause)
export const LEAST_RISE = 6;     // calibration: the foot must rise at least this much (% of the picture), or it is refused
// 30Dec-B: signs of a bad measurement. Limits as a share of the shin's length in the picture, so distance doesn't matter.
// Picked after seeing 12 measurements of one person.
export const REST_MOVED = 0.075;  // the resting foot moved more than this (the 2 bad ones: 0.09 and 0.10; good ones: 0.06 or less)
// 30Dec-C: that alone only marks the measurement as doubtful. It refused two good lifts (moved 0.13 and 0.12, rose 0.51 and 0.47).
export const MOVED_OF_RISE = 0.5; // refused only when the resting foot moved more than this share of the rise itself
// 30Dec-G: a player who can't straighten the knee gets their own small range as 100%, if the toes clearly rose too (toes only, foot on the floor: 5 at most).
export const SMALL_RISE = 3;      // % of the picture
export const SMALL_TOES = 8;      // also the toe limit in the game for such a player
export const FOOT_SHORT = 4;      // the foot looks this much shorter than at rest = its sole faces the camera, so not resting, even if the toe dot is wrong (at 2, a resting foot started a lift)
export const RISE_SHARE = 0.3;    // the foot rose less than this (bad one: 0.26; good ones: 0.34 or more)
export const HOLD_MOVED = 0.3;    // the held foot moved more than this (bad one: 0.45; good ones: 0.21 or less)

const POINTS = { right: { knee: 26, ankle: 28, heel: 30, toe: 32 }, left: { knee: 25, ankle: 27, heel: 29, toe: 31 } };

// One picture's numbers for one leg, or null when nobody is seen. y counts down from the top.
export function readLeg(flat, leg) {
  if (!flat) return null;
  const { knee, ankle, heel, toe } = POINTS[leg], a = flat[ankle];
  return { height: (flat[knee].y - a.y) * 100, toes: (a.y - flat[toe].y) * 100, sure: (a.visibility ?? 0) * 100,
    foot: flat[heel] ? Math.hypot((flat[heel].x - flat[toe].x) * 16 / 9, flat[heel].y - flat[toe].y) * 100 : null };
}

export function middle(numbers) {
  const sorted = [...numbers].sort((a, b) => a - b), half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

// rest and lift = the readings of a still foot and of a held lift.
// Returns the leg's 0% and 100%, or { refused: why }. doubt = why the measurement looks wrong, or null.
// strict = refuse a doubtful one too. Without it, only a hopeless one is refused.
const wobble = numbers => {   // how far apart the middle 80% of the numbers are
  const sorted = [...numbers].sort((a, b) => a - b), pick = share => sorted[Math.floor((sorted.length - 1) * share)];
  return pick(0.9) - pick(0.1);
};
// 30Dec-H: lifted too early, during "keep still"? Then only the pictures before the toes rose are the resting foot.
function beforeEarlyLift(rest) {
  if (rest.length < 20) return rest;
  const from = middle(rest.slice(0, 10).map(r => r.toes)) + TOES_UP;
  const cut = rest.findIndex((_, i) => i + 10 <= rest.length && rest.slice(i, i + 10).filter(r => r.toes >= from).length >= 8);
  return cut >= 25 ? rest.slice(0, cut - 5) : rest;
}
export function calibrate(rest, lift, strict = false) {
  rest = beforeEarlyLift(rest);
  if (rest.length < 20 || lift.length < 20) return { refused: 'unseen' };
  const at = { rest: middle(rest.map(r => r.height)), best: middle(lift.map(r => r.height)), toes: middle(rest.map(r => r.toes)), sure: middle(rest.map(r => r.sure)),
    foot: middle(rest.map(r => r.foot)) };
  const shin = Math.abs(at.rest), rise = at.best - at.rest;
  at.restMoved = wobble(rest.map(r => r.height)) / shin;
  at.holdMoved = wobble(lift.map(r => r.height)) / shin;
  at.riseShare = rise / shin;
  at.toesRise = middle(lift.map(r => r.toes)) - at.toes;
  at.doubt = at.riseShare < RISE_SHARE ? 'low' : at.holdMoved > HOLD_MOVED ? 'unsteady' : at.restMoved > REST_MOVED ? 'moved' : null;
  const clearLift = rise >= SMALL_RISE && at.toesRise >= SMALL_TOES;   // the toes prove it, so a slightly restless foot doesn't matter
  if (!clearLift && at.restMoved > REST_MOVED && at.restMoved > MOVED_OF_RISE * at.riseShare) return { ...at, refused: 'moved' };
  at.small = rise < LEAST_RISE || at.riseShare < RISE_SHARE;
  if (at.small) return rise < SMALL_RISE || (at.toesRise < SMALL_TOES && (strict || rise < LEAST_RISE)) ? { ...at, refused: 'low' } : { ...at, doubt: at.holdMoved > HOLD_MOVED ? 'unsteady' : null };
  const bad = at.doubt !== 'moved' || !clearLift && at.restMoved > MOVED_OF_RISE * at.riseShare;
  return strict && at.doubt && bad ? { ...at, refused: at.doubt } : at;
}

// Follows one leg. at = what calibrate() returned. Call it with every picture; time in ms.
export function followLeg(at) {
  const smooth = oneEuro(SETTINGS.height);
  let recent = [], up = false, since = 0, lowSince = null, counted = false, seenAt = 0, highSince = null, slid = false;
  const share = test => recent.filter(test).length / recent.length;
  return function next(reading, time) {
    if (!reading) {
      const lost = up && time - seenAt >= LOST_MS, held = up ? time - since : 0;
      if (lost) { up = false; recent = []; }
      return { up, seen: false, pct: null, bridge: null, held, counted, event: lost ? 'end' : null };
    }
    seenAt = time;
    const percent = height => (height - at.rest) / (at.best - at.rest) * 100;
    const pct = percent(reading.height);
    const toesLow = reading.toes - at.toes < (at.small ? SMALL_TOES : TOES_UP) && (at.small || !(at.foot - reading.foot >= FOOT_SHORT));
    const toesDown = toesLow && reading.sure >= ANKLE_SURE;
    const dropped = at.sure - reading.sure >= ANKLE_DROP;
    if (up || pct < 25) { highSince = null; slid = false; }
    else if (toesDown && !dropped) { highSince ??= time; slid ||= time - highSince >= SLID_MS; }
    else if (!slid) highSince = null;
    const resting = slid ? toesLow : toesDown && !dropped;   // 30Dec-F: once it looked resting, a fading ankle no longer counts as a lift
    const hidden = reading.sure < ANKLE_HIDDEN && reading.toes - at.toes < HIDDEN_TOES;
    recent.push({ time, still: resting || hidden, lifted: pct >= UP && !resting && !hidden });
    recent = recent.filter(r => time - r.time <= START_MS);
    let event = null, held = up ? time - since : 0;
    if (!up) {
      if (recent.length >= START_LEAST && share(r => r.lifted) >= START_SHARE) {
        up = true; since = time; lowSince = null; counted = false; event = 'start';
      }
    } else if (pct >= UP) lowSince = null;
    else {
      lowSince ??= time;
      if (time - lowSince >= END_MS) { up = false; recent = []; event = 'end'; }
    }
    if (up && !counted && lowSince === null && held >= HOLD_MS) { counted = true; event = 'rep'; }
    // The bridge follows the foot. Before a lift has started, a foot that looks like it is resting, or is hidden, keeps it closed.
    const shown = percent(smooth(reading.height, time / 1000));
    const bridge = !up && share(r => r.still) >= 0.5 ? 0 : shown;
    const why = up ? 'up' : pct < UP ? 'low' : hidden ? 'hidden' : resting ? 'resting' : 'starting';   // for the panel and the report
    return { up, seen: true, why, pct, shown, resting, bridge, held, counted, event };
  };
}
