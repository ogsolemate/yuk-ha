// Connects the real foot to the bridge (task 12, step 2). Used when the address has ?game:
// after calibration the bridge covers the camera picture instead of the results panel.

import { REASONS, SHORT_SHIN } from './reps.js';
import { percent } from './calibration.js';
import { loadPicture } from './bridge-rules.js';
import { newGame } from './ships.js';
import { newSession, stepSession, turnNow, canStop, stopGame } from './sets.js';
import { addTurnScreen, eveningOf } from './turnscreen.js';
import { addStopScreen } from './stopscreen.js';
import { saveGame } from './save.js';
import { player } from './start.js';
import { musicFor } from './music.js';
import { autoStopped, restartAutoStop, stopCounting, resumeCounting } from './results.js';

const LEG_NAMES = { right: '右腳', left: '左腳' };

// One-leg test (15 Dec, user's request): &leg=left or &leg=right in the address calibrates and
// tests that leg alone, so there is no walking back to the laptop between legs.
const legParam = new URLSearchParams(location.search).get('leg');
export const ONLY_LEG = legParam in LEG_NAMES ? legParam : null;

let bridge = null;      // the bridge on screen, made the first time it is shown
let side = ONLY_LEG ?? 'right';   // the leg the bridge follows (the sets change it, see setsFrame)

// Load the bridge's picture at the start, so nothing is left to fetch after calibration.
let startBridge = null;
// The guided test (testpanel.js), only when the address has ?game&test.
let panel = null;
let test = null;
// The 11-minute heat test (heattest.js), only when the address has ?game&heat.
let heat = null;
// The guided ships test (shipreport.js), only when the address has ?game&ships.
let shipPanel = null;
let shipTest = null;
// The sets (sets.js, task 14): the normal 3D game. The test tools above keep the 換腳 button instead.
let session = null;
let showTurn = null;   // draws the mirror, rest and end screens
let showStop = null;   // draws 點解停？ and the scores (task 16)
const save = now => saveGame(now, player.name);
const games = {};      // the ships' game for each leg (ships.js, task 13)
// Returns a still picture of the empty harbour for calibration, or null with the 2.5D picture.
export async function loadBridge() {
  document.getElementById('message').textContent = '正在載入遊戲畫面…';
  startBridge = await loadPicture();
  if (new URLSearchParams(location.search).has('test')) panel = await import('./testpanel.js');
  if (new URLSearchParams(location.search).has('heat')) heat = await import('./heattest.js');
  if (new URLSearchParams(location.search).has('ships')) shipPanel = await import('./shipreport.js');
  document.getElementById('switchLeg').hidden = ONLY_LEG !== null;   // the other leg has no calibration
  document.getElementById('switchLeg').onclick = () => {
    side = side === 'right' ? 'left' : 'right';
    test = null;   // one test = one leg
    shipTest = null;
  };
  return startBridge.still ?? null;
}

// Which % the bridge follows (15 Dec, user approved; the bridge only, not rep counting): the
// lower of height and knee. A foot resting slightly back can read 35% height while the knee
// says it isn't lifted. When the shin looks short the knee is unreliable: height only.
export function bridgeLift(pct, reading, leg) {
  if (pct === null || !reading) return null;
  const knee = percent(reading.knee, leg.rest.knee, leg.best.knee);
  const shinPct = reading.shin / leg.rest.shin * 100;
  return knee === null || shinPct < SHORT_SHIN ? pct : Math.min(pct, knee);
}

// Call once per camera frame after calibration. counters = both legs' rep counters: they
// already decide whether this frame can be trusted. pct is null when it can't (leg not
// seen, jumped, knee disagrees), and then the bridge stays still. camera = this frame's
// calibration, readings and speed.
export function playFrame(counters, camera) {
  document.getElementById('bridge').hidden = false;
  if (!bridge) bridge = startBridge('bridgePicture');
  const sets = Boolean(bridge.setGame) && !panel && !heat && !shipPanel;
  document.getElementById('bridgeBar').hidden = sets;
  if (sets) return setsFrame(counters, camera);
  const counter = counters[side];
  const lift = bridgeLift(counter.pct, camera.readings[side], camera.legs[side]);
  bridge.setLift(lift);
  if (bridge.setGame && !panel) bridge.setGame(gameFor(counters));
  document.getElementById('legText').textContent =
    `${LEG_NAMES[side]} ${counter.pct === null ? REASONS[counter.reason] : counter.pct + '%'}`;
  if (panel) testFrame(counter, lift, camera);
  if (shipPanel && bridge.setGame && !panel) shipFrame(games[side], lift, camera);
  if (heat) heat.heatFrame(camera);
}

// The normal game: the sets decide which leg plays, and when there are no ships (task 14).
function setsFrame(counters, camera) {
  // A new calibration makes new counters, so it also starts the sets again.
  if (session?.counters !== counters) session = newSession(['right', 'left'].filter(leg => camera.legs[leg]), counters);
  if (canStop(session) && autoStopped()) stop('auto');
  const turnsDone = session.results.length;
  stepSession(session, { ...camera, stopped: autoStopped() });
  if (session.results.length > turnsDone) save(session);
  side = turnNow(session).side;
  const playing = session.phase === 'play';
  if (!playing) restartAutoStop();
  if (playing) for (const leg of Object.keys(counters)) if (leg !== side) counters[leg].ready = false;
  const game = playing ? session.game : null;   // after a stop, the game waits behind the mirror
  if (bridge.game !== game) bridge.setGame(game);
  bridge.setLift(playing ? bridgeLift(counters[side].pct, camera.readings[side], camera.legs[side]) : 0);
  bridge.setEvening?.(eveningOf(session));
  showTurn ??= addTurnScreen(document.getElementById('bridge'));
  showTurn(session, camera);
  showStop ??= addStopScreen(document.getElementById('bridge'), resumeCounting, save);
  showStop(session);
  musicFor(session.phase);
  const pause = document.getElementById('pause');
  pause.hidden = !canStop(session);
  pause.onclick = () => { if (canStop(session)) { stop('button'); pause.hidden = true; showStop(session); musicFor(session.phase); } };
  document.getElementById('corner').hidden = session.phase === 'over';   // that screen has its own 返回主頁
}

// by = 'button' (停一停) or 'auto' (1 minute without a lift).
function stop(by) {
  // A crushed ship is taken back only if it was in this turn.
  if (session.phase !== 'play') for (const counter of Object.values(session.counters)) counter.lastOutcome = null;
  stopCounting();
  stopGame(session, by);
}

// The ships (task 13): in the 3D picture only, and not in the guided test, which measures the
// bridge alone. A new calibration makes new counters, so it also starts a new game.
function gameFor(counters) {
  const counter = counters[side];
  // The resting leg must not collect reps: no ship is waiting for it.
  for (const other of Object.values(counters)) if (other !== counter) other.ready = false;
  if (games[side]?.counter !== counter) games[side] = newGame(counter);
  return games[side];
}

function testFrame(counter, lift, { legs, readings, now, modelMs, modelSize }) {
  if (!test) test = panel.newTest(side);
  const leg = legs[test.side];
  panel.recordFrame(test, { leg, reading: readings[test.side], counter, lift, angle: bridge.angle,
    fps: bridge.fps, modelMs, now });
  panel.showTest(test, leg, now, modelSize, Object.keys(legs), next => { side = next; test = null; });
}

function shipFrame(game, lift, { legs, readings, now, modelMs, modelSize }) {
  if (!shipTest) shipTest = shipPanel.newShipTest(side, game.counter);
  const leg = legs[side];
  shipPanel.recordShip(shipTest, { game, leg, reading: readings[side], lift, angle: bridge.angle,
    fps: bridge.fps, modelMs, now });
  shipPanel.showShipTest(shipTest, { leg, modelSize, calibrated: Object.keys(legs),
    again: next => { side = next; shipTest = null; delete games[next]; } });
}

// When calibration starts again.
export function hideBridge() {
  document.getElementById('bridge').hidden = true;
  document.getElementById('pause').hidden = true;
  document.getElementById('corner').hidden = false;
  musicFor('calibration');
  test = null;   // a new calibration starts the guided test again
  shipTest = null;
}
