// The order of a whole game (task 14): sets, leg changes, rests and the end. Only numbers here;
// turnscreen.js draws the mirror, rest and end screens, and play.js connects it to the game.
//
// One set = a turn for the right leg, a turn for the left leg, then a rest (none after the last set).
// Each turn: mirror (which leg) -> play (10 good reps, or as many as the plan says; crushed ships don't count) -> done (a cheer) -> next.
// After the last turn the end screen comes instead of the cheer.
// Then the person watching gives two scores (task 16): rpe (how hard) -> pain -> over.
// A stop (停一停, or 1 minute without a lift) can come at any time before the end: stopped (點解停？), and
// then either back to the game, or the scores. After 痛 there is no going back: only the pain score, then over.

import { percent, MIN_VIS } from './calibration.js';
import { LIFT_START, LIFT_END, UNSEEN_VIS, FOOT_BACK } from './reps.js';
import { newGame, finished, passed, crushedNow } from './ships.js';

// Short settings for testing, e.g. ?game&reps=2&rest=10&limit=30&sets=1
const address = new URLSearchParams(typeof location === 'undefined' ? '' : location.search);
const setting = (name, normal) => Number(address.get(name)) > 0 ? Number(address.get(name)) : normal;
// The plan: the therapist changes it on the last start screen (start.js; 27 Dec, user's request). These are the usual numbers.
// Each game keeps its own copy, in session.plan.
export const plan = { sets: setting('sets', 3), reps: setting('reps', 10), rest: setting('rest', 60) };   // reps = good reps in
                                                       // each leg's turn, rest = seconds between two sets
// A turn never goes on longer than this, so a tired player can stop: 4 min (Claude's starting guess, 15 Dec), and
// more when there are more than 10 reps, at the same pace.
export const limitMs = ({ reps }) => setting('limit', Math.max(240, reps * 24)) * 1000;
export const MIRROR_MS = 5000;
export const DONE_MS = 5000;   // the cheer after a turn (16 Dec)
export const END_MS = 20000;   // the celebration, unless 下一步 is pressed sooner

// Reading the resting position again, in the last part of the mirror.
const SAMPLE_MS = 2000, MIN_SAMPLES = 10;
const STEADY = 20;         // the height may wobble by this much (% of the range)
const KNEE_REST = 30;      // the knee must read under this %, or the leg isn't resting
const MOST_SHIFT = 40;     // a bigger change (% of the range) is not believed

const WRONG_MS = 500;      // the wrong leg must be up this long before the man shows the correct one

// sides = the calibrated legs, in order. counters = both legs' rep counters.
export function newSession(sides, counters) {
  const turns = [];
  for (let set = 1; set <= plan.sets; set++) for (const side of sides) turns.push({ set, side });
  return { plan: { ...plan }, turns, index: 0, counters, phase: 'mirror', ms: 0, time: null, game: null,
    samples: [], results: [], wrong: false, wrongMs: 0, seen: false,
    playMs: 0,          // how long this turn had lasted when it was stopped
    before: null,       // what a stop interrupted: { phase, ms }
    stops: [],          // every stop: { by: 'button' or 'auto', why: 'pain', 'tired', 'weak' or 'other', set, side, reps, during }
    rpe: null, pain: null,
    startedAt: Date.now(), saved: null };   // for save.js (task 17)
}

export const turnNow = session => session.turns[session.index];

function enter(session, phase) {
  Object.assign(session, { phase, ms: 0, samples: [], wrong: false, wrongMs: 0 });
}

// Call once per camera frame. legs = the calibration, stopped = the 1-minute auto-stop is on.
export function stepSession(session, { legs, readings, now, stopped }) {
  const gap = session.time === null ? 0 : Math.min(now - session.time, 500);   // a freeze doesn't use up time
  session.time = now;
  const { side } = turnNow(session), reading = readings[side];
  if (session.phase !== 'play') for (const counter of Object.values(session.counters)) counter.ready = false;

  if (session.phase === 'mirror') {
    // Time runs only while the leg is seen: without it there is no glow to look at.
    session.seen = Boolean(reading) && reading.vis >= UNSEEN_VIS;
    if (!session.seen) return;
    session.ms += gap;
    if (session.ms >= MIRROR_MS - SAMPLE_MS) session.samples.push(reading);
    if (session.ms >= MIRROR_MS) startTurn(session, legs[side]);
  } else if (session.phase === 'play') {
    if (!stopped) session.ms += gap;
    if (session.ms >= limitMs(session.plan)) session.game.last = true;   // a hold that has started may still finish
    checkWrongLeg(session, gap);
    if (finished(session.game)) endTurn(session);
  } else if (session.phase === 'done') {
    session.ms += gap;
    if (session.ms >= DONE_MS) nextTurn(session);
  } else if (session.phase === 'rest') {
    session.ms += gap;
    if (session.ms >= session.plan.rest * 1000) { session.index++; enter(session, 'mirror'); }
  } else if (session.phase === 'end') {
    session.ms += gap;
    if (session.ms >= END_MS) enter(session, 'rpe');
  }   // stopped, rpe, pain and over wait for a press (stopscreen.js)
}

// Can the game be stopped now? Not once it is over.
export const canStop = session => ['mirror', 'play', 'done', 'rest'].includes(session.phase);

export function stopGame(session, by) {
  const { phase, ms, game } = session;
  if (phase === 'play') session.playMs = ms;
  session.before = { phase, ms };
  session.stops.push({ by, why: null, ...turnNow(session), reps: game ? passed(game) : null, during: phase });
  enter(session, 'stopped');
}

export function chooseWhy(session, why) {
  session.stops.at(-1).why = why;
  if (why === 'pain') enter(session, 'pain');
}

export const stoppedForPain = session => Boolean(session.before) && session.stops.at(-1).why === 'pain';

// 繼續: a turn starts again with the mirror, because the player may have moved. Its ships and reps are kept.
// A rest or a cheer goes on where it was.
export function continueGame(session) {
  const { phase, ms } = session.before;
  session.before = null;
  enter(session, phase === 'play' ? 'mirror' : phase);
  if (phase === 'rest' || phase === 'done') session.ms = ms;
}

// 完成, or 下一步 after the celebration.
export const finishGame = session => enter(session, 'rpe');

export function scoreGiven(session, score) {
  session[session.phase] = score;   // rpe or pain
  if (session.phase === 'rpe') return enter(session, 'pain');
  if (stoppedForPain(session)) session.rpe = null;
  // The turn that was cut short counts too.
  if (session.game) addResult(session, session.playMs, true);
  enter(session, 'over');
}

// 返回, after a wrong press.
export function goBack(session) {
  if (session.phase === 'pain' && !stoppedForPain(session)) return enter(session, 'rpe');
  session.stops.at(-1).why = null;
  enter(session, 'stopped');
}

function startTurn(session, leg) {
  session.shift = readRestAgain(leg, session.samples);
  // So that an auto-stop in this turn can't take back a crush from an earlier one.
  for (const counter of Object.values(session.counters)) counter.lastOutcome = null;
  session.game ??= newGame(session.counters[turnNow(session).side], session.plan.reps);   // after a stop, the same game goes on
  enter(session, 'play');
  session.ms = session.playMs;
}

// stopped = the turn was cut short by 點解停？
function addResult(session, ms, stopped) {
  const { game } = session, reps = passed(game);
  session.results.push({ ...turnNow(session), reps, crushed: crushedNow(game), cargo: game.cargo,
    ms, outOfTime: !stopped && reps < session.plan.reps, stopped, shift: session.shift });
  session.game = null;
  session.playMs = 0;
}

function endTurn(session) {
  addResult(session, session.ms, false);
  enter(session, session.turns[session.index + 1] ? 'done' : 'end');
}

function nextTurn(session) {
  if (session.turns[session.index + 1].set !== turnNow(session).set) return enter(session, 'rest');
  session.index++;
  enter(session, 'mirror');
}

// The other leg goes up while a ship waits: the man shows the correct leg until the wrong one is down, or
// the correct one goes up. No penalty.
function checkWrongLeg(session, gap) {
  const { side } = turnNow(session);
  const other = session.counters[side === 'right' ? 'left' : 'right'].pct, own = session.counters[side].pct;
  const ownUp = own !== null && own >= LIFT_START;
  const waiting = session.game.ships.some(ship => ship.state === 'wait');
  if (!waiting || ownUp || (other !== null && other < LIFT_END)) { session.wrong = false; session.wrongMs = 0; return; }
  if (other !== null && other >= LIFT_START) session.wrongMs += gap;
  if (session.wrongMs >= WRONG_MS) session.wrong = true;
}

const middle = numbers => [...numbers].sort((a, b) => a - b)[Math.floor(numbers.length / 2)];

// The user or the seat moves during a game, and then every height reads too low or too high. So 0% and
// 100% move together to the new resting height. Always compared with the calibration, so small changes
// can't add up. Returns the change in % of the range, or null if the old numbers stay.
export function readRestAgain(leg, samples) {
  const first = leg.first ??= { rest: leg.rest.height, best: leg.best.height };
  const range = first.best - first.rest;
  const clear = samples.filter(s => s.vis >= MIN_VIS);
  if (clear.length < MIN_SAMPLES || !range) return null;
  const heights = clear.map(s => s.height).sort((a, b) => a - b);
  const at = share => heights[Math.floor((heights.length - 1) * share)];
  if ((at(0.9) - at(0.1)) / Math.abs(range) * 100 > STEADY) return null;        // not still
  const knee = percent(middle(clear.map(s => s.knee)), leg.rest.knee, leg.best.knee);
  if (knee === null || knee < FOOT_BACK || knee >= KNEE_REST) return null;      // not resting, or the foot is back
  const change = middle(heights) - first.rest, shift = change / range * 100;
  if (Math.abs(shift) > MOST_SHIFT) return null;
  leg.rest.height = first.rest + change;
  leg.best.height = first.best + change;
  return Math.round(shift);
}
