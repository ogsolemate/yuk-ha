// The ships' rules (task 13): when a ship arrives, waits, passes, is crushed and unloads.
// Only numbers and words here; ships3d.js draws the ships and hud.js shows the words.
//
// One ship = one rep or one crush (15 Dec, user approved). The rep counter (reps.js) is the only
// judge: a hold may start only while a ship is at the bridge (counter.ready), the ship moves
// through as the 3-second timer runs, and a rep or a crush decides what happens to it.
// While one ship unloads, the next one is already on its way.

import { HOLD_MS, GRACE_MS, REASONS, DOWN, TARGET, LIFT_START } from './reps.js';

// Places in the 3D world. z runs along the water: the bridge is at 0, the player at about 32.
const FAR_Z = -55;                   // where a ship appears
const WAIT_Z = -10;                  // where it waits for the bridge to open
const PAST_Z = 8.5;                  // just past the bridge: it gets here when the 3 s are up
const DOCK = { x: 12.4, z: 9 };      // beside the hoist
const GONE_Z = 30;                   // out of the picture
const CORNER_Z = 13;                 // its curve to the dock bends around this point

// Times, in seconds. (Arriving takes about 7 s: 15 Dec, user's choice.)
const TURN = 3.5, PER_BASKET = 1.1, SINK = 2.6;
export const SLAM_HIT = 0.3;         // after a crush: the bridge lands on the ship at this moment...
const SLAM_END = 0.9;                // ...and follows the foot again from here
const AHEAD = 0.5;                   // seconds: see 'cross' in moveShip
export const BASKETS = 3;            // cargo on each ship
const TARGET_CARGO = 30;             // 10 ships, when no number of reps is set. Each leg's turn starts with an empty pile (sets.js)

const IN_FRONT = ['arrive', 'wait', 'cross', 'crush'];   // states of the ship the player deals with
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
export const ease = k => k * k * (3 - 2 * k);   // 0 to 1, starting and stopping gently

// A new game for one leg. counter = that leg's rep counter. limit = good reps until no more ships come
// (sets.js); without it the ships keep coming (the guided ships test and game.html).
export function newGame(counter, limit = Infinity) {
  counter.ready = false;
  return {
    counter,
    reps: counter.reps, crushed: counter.crushed,   // as last seen, to notice new ones
    startReps: counter.reps, startCrushed: counter.crushed,   // the counter carries on from earlier turns
    limit,
    target: limit < Infinity ? limit * BASKETS : TARGET_CARGO,   // cargo when all the ships are through
    last: false,                                    // true = time is up: no more ships, and no new hold
    cargo: 0,                                       // baskets on the pile
    note: null,                                     // a short message { text, kind, left }
    almost: 0,                                      // seconds the foot has been stuck half-way up
    unclear: 0,                                     // seconds since the last clear reading
    ships: [newShip(), newShip()]
  };
}

// t = seconds in this state. moving = draw its wake.
const newShip = () => ({ state: 'away', t: 0, x: 0, z: FAR_Z, heading: 0, moving: false });

function go(ship, state) { ship.state = state; ship.t = 0; }

// Good reps and crushed ships in this game.
export const passed = game => game.counter.reps - game.startReps;
export const crushedNow = game => game.counter.crushed - game.startCrushed;
const noMoreShips = game => game.last || passed(game) >= game.limit;

// True when the turn is over and everything that had started (a hold, unloading, a message) is too.
export const finished = game => noMoreShips(game) && !game.note
  && !game.ships.some(ship => ['cross', 'turn', 'unload', 'crush'].includes(ship.state));

// The ship the player is dealing with now (the other one may be unloading).
export const frontShip = game => game.ships.find(ship => IN_FRONT.includes(ship.state));

// True while the bridge must come down on a crushed ship instead of following the foot. A hold
// ends when the foot has been under 60% for 0.3 s, and the bridge may still look partly open then.
export const slamming = game => game.ships.some(ship => ship.state === 'crush' && ship.t < SLAM_END);

// Baskets landed so far by the ship that is unloading, and how far the next one has come (0 to 1).
export function unloading(ship) {
  const landed = Math.min(BASKETS, Math.floor(ship.t / PER_BASKET));
  return { landed, share: ship.t / PER_BASKET - landed };
}

// Move everything on. dt = seconds since the last screen refresh.
export function stepGame(game, dt) {
  const { counter } = game;
  const gotRep = counter.reps > game.reps, gotCrush = counter.crushed > game.crushed;
  game.reps = counter.reps;
  game.crushed = counter.crushed;   // can also go down: the last crush before an auto-stop isn't counted

  const front = frontShip(game);
  if (front && gotRep) { front.from = front.z; go(front, 'turn'); say(game, PRAISE, 'good', 2); }
  else if (front && gotCrush) { front.from = front.z; go(front, 'crush'); say(game, '太早放低', 'bad', SINK); }
  for (const ship of game.ships) moveShip(game, ship, dt);
  if (!frontShip(game) && !noMoreShips(game)) {
    const next = game.ships.find(ship => ship.state === 'away');
    if (next) { Object.assign(next, newShip()); go(next, 'arrive'); }
  }

  const now = frontShip(game)?.state;
  counter.ready = (now === 'wait' && !game.last) || now === 'cross';
  if (game.note && (game.note.left -= dt) <= 0) game.note = null;
  const pct = counter.pct;
  game.unclear = pct === null ? game.unclear + dt : 0;
  game.almost = now === 'wait' && pct !== null && pct >= LIFT_START && pct < TARGET ? game.almost + dt : 0;
}

const SLIP_SHOWN = 500;   // milliseconds
const PRAISE = '好嘢！';
const say = (game, text, kind, seconds) => { game.note = { text, kind, left: seconds }; };

function moveShip(game, ship, dt) {
  ship.t += dt;
  const before = { x: ship.x, z: ship.z };
  const { counter } = game;
  if (ship.state === 'arrive') {
    // Steady, then slowing down to a stop at the waiting place.
    ship.z = Math.min(WAIT_Z, ship.z + dt * Math.min(7, 1.5 + (WAIT_Z - ship.z) * 0.8));
    if (ship.z >= WAIT_Z) go(ship, 'wait');
  } else if (ship.state === 'wait') {
    ship.z += (WAIT_Z - ship.z) * Math.min(1, dt * 2);   // only after a hold that was cancelled
    if (counter.holding) { ship.speed = 0; go(ship, 'cross'); }
  } else if (ship.state === 'cross') {
    // It sails at the speed that gets it past the bridge just as the 3 s are up. When the foot dips and the timer
    // waits, it doesn't stop or jerk: it only slows down gently (27 Dec, user: the bridge's small drops must not
    // disturb the ship). Before, the timer set its place directly.
    // It aims AHEAD seconds further on, so a dip near the end doesn't stop it either.
    const usual = (PAST_Z - WAIT_Z) / (HOLD_MS / 1000);   // its speed without any dips
    const secondsLeft = Math.max(0, HOLD_MS - counter.holdMs) / 1000 + AHEAD;
    const speed = (PAST_Z + usual * AHEAD - ship.z) / secondsLeft;
    ship.speed += (speed - ship.speed) * Math.min(1, dt * 6);
    ship.z += ship.speed * dt;
    // Neither a rep nor a crush: the auto-stop dropped the hold. Back to the waiting place.
    if (!counter.holding) go(ship, 'wait');
  } else if (ship.state === 'turn') {
    // A curve to the dock, starting at the speed it crossed with.
    const k = 1 - (1 - Math.min(ship.t / TURN, 1)) ** 2, u = 1 - k;
    ship.x = k * k * DOCK.x;
    ship.z = u * u * ship.from + 2 * u * k * CORNER_Z + k * k * DOCK.z;
    const dx = k * DOCK.x, dz = u * (CORNER_Z - ship.from) + k * (DOCK.z - CORNER_Z);
    ship.heading = Math.atan2(dx, dz) * (1 - ease(clamp((k - 0.7) / 0.3, 0, 1)));
    if (ship.t >= TURN) { ship.landed = 0; go(ship, 'unload'); }
  } else if (ship.state === 'unload') {
    const { landed } = unloading(ship);
    game.cargo += landed - ship.landed;
    ship.landed = landed;
    if (landed === BASKETS) go(ship, 'leave');
  } else if (ship.state === 'leave') {
    ship.z += dt * Math.min(8, 1 + ship.t * 6);
    if (ship.z > GONE_Z) {
      go(ship, 'away');
      if (game.cargo >= game.target) game.cargo = 0;
    }
  } else if (ship.state === 'crush') {
    // It carries on until it is under the bridge, so the bridge really lands on it.
    ship.z = ship.from + (clamp(ship.from, -4, 4) - ship.from) * Math.min(1, ship.t / SLAM_HIT);
    if (ship.t >= SINK) go(ship, 'away');
  }
  ship.moving = Math.hypot(ship.x - before.x, ship.z - before.z) > dt * 0.8;
}

// The words for the middle of the screen: { text, kind, count, fill, frame } or null.
// Bright green always means "leg up", and dark blue "relax" (16 Dec: after a green "lift", a blue "hold" read as
// "finished", and the user forgot to hold). frame = also a green frame round the whole picture, during a hold.
// count = the big 3, 2, 1, and fill = how full the ring around it is (0 to 1). kind = go (lift now), hold, good, bad, cue (big) or hint (smaller).
// There is always something to read: wait, lift, hold or lower (15 Dec: the user didn't know when to lift).
export function messageFor(game) {
  const { counter, note } = game;
  const ship = frontShip(game);
  if (counter.reason === 'stopped') return { text: REASONS.stopped, kind: 'cue' };
  if (counter.reason === 'unseen' && game.unclear > GRACE_MS / 1000) return { text: '看不到腳', kind: 'bad' };
  if (ship?.state === 'cross') {
    // The foot sagged and the timer is waiting. Not for a very short dip: the words would flicker.
    if (counter.slipMs > SLIP_SHOWN) return { text: '再高少少', kind: 'go', frame: true };
    return { text: '保持！', kind: 'hold', count: Math.max(1, Math.ceil((HOLD_MS - counter.holdMs) / 1000)),
      fill: Math.min(1, counter.holdMs / HOLD_MS), frame: true };
  }
  // Praise, and what to do next if the leg is still up (older players shouldn't have to guess).
  if (note?.text === PRAISE && counter.pct >= LIFT_START) return { ...note, text: `${PRAISE}放低` };
  if (note) return note;
  if (game.last) return null;   // time is up: the ship that was coming is not for this turn
  // Still up since the last rep: that lift is used, so the leg must come down first.
  const comingOrHere = ship?.state === 'arrive' || ship?.state === 'wait';
  if (comingOrHere && !counter.armed && counter.pct >= LIFT_START) return { text: '放低先', kind: 'cue' };
  if (ship?.state === 'wait') {
    if (game.almost > 0.7) return { text: '再高少少', kind: 'go' };
    return { text: '伸直隻腳！', kind: 'go' };
  }
  if (ship?.state === 'arrive') {
    return counter.pct >= DOWN ? { text: '等等', kind: 'cue' } : { text: '等船到…', kind: 'hint' };
  }
  return null;
}
