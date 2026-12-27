// Saving the results (task 17): only in this browser, on this laptop. Nothing is sent anywhere.
// The numbers and the nickname only, never the picture. records.js shows them.

import { passed, crushedNow } from './ships.js';

const KEY = 'rehab-records';   // the name of our list in the browser's storage

export function loadRecords() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? [];
  } catch (error) {
    console.error(error);
    return [];
  }
}

export const deleteRecords = () => localStorage.removeItem(KEY);

// One leg's numbers, all its turns together. null = this leg never played.
function total(session, side) {
  const turns = session.results.filter(result => result.side === side);
  // A turn that is stopped but not finished yet counts too.
  const { game } = session;
  if (game && session.turns[session.index].side === side) turns.push({ reps: passed(game), crushed: crushedNow(game) });
  if (!turns.length) return null;
  const sum = what => turns.reduce((all, turn) => all + turn[what], 0);
  return { reps: sum('reps'), crushed: sum('crushed') };
}

export function makeRecord(session, name) {
  return { time: session.startedAt, name, game: 'bridge', target: session.plan.sets * session.plan.reps, plan: session.plan,
    right: total(session, 'right'), left: total(session, 'left'), rpe: session.rpe, pain: session.pain,
    stops: session.stops.map(({ why, set, side }) => ({ why, set, side })), finished: session.phase === 'over' };
}

// Save this game, or replace what was saved of it before. Called after each leg's turn and each press on the
// watcher's screens, so leaving early loses little. A game with nothing to keep yet isn't saved, and neither
// is a game without a nickname (the test addresses).
// session.saved: null = not saved, true = saved, false = the browser refused.
export function saveGame(session, name) {
  const worthIt = session.saved !== null || session.results.length > 0 || session.phase === 'over'
    || session.stops.some(stop => stop.why === 'pain');
  if (!name || !worthIt) return;
  try {
    const others = loadRecords().filter(record => record.time !== session.startedAt);
    localStorage.setItem(KEY, JSON.stringify([...others, makeRecord(session, name)]));
    session.saved = true;
  } catch (error) {
    console.error(error);
    session.saved = false;
  }
}
