// The bridge test's report (30 Dec 2026): turns the test's numbers into a short text to copy and send. No camera, no screen, no video.
//
// track = one row for every picture: { t, stage, move, leg, seen, up, why, pct, toes, sure, bridge, speed, hipY, kneeY, ankleY }
// lifts = every lift seen: { move, leg, start, held, counted }

import { middle } from './leg-rules.js';

// The guided moves. rep = should it count? up and stay in ms.
export const MOVES = [
  ['full', '抬高，伸直', 'Lift fully and hold', true, 2000, 4500],
  ['half', '抬一半', 'Lift only HALF way and hold', false, 2000, 4500],
  ['toes', '腳縮後踩地，只翹腳尖', 'Foot back under the chair, on the floor. Lift only the TOES', false, 1500, 4500],
  ['quick', '快快抬高，即刻放低', 'QUICK full lift, straight down again', false, 1000, 300],
  ['spread', '隻腳向外，抬高伸直', 'Leg out to the SIDE, lift fully and hold', true, 2000, 4500],
  ['full', '抬高，伸直', 'Lift fully and hold', true, 2000, 4500],
  ['half', '抬一半', 'Lift only HALF way and hold', false, 2000, 4500],
  ['toes', '腳縮後踩地，只翹腳尖', 'Foot back under the chair, on the floor. Lift only the TOES', false, 1500, 4500],
  ['quick', '快快抬高，即刻放低', 'QUICK full lift, straight down again', false, 1000, 300],
  ['spread', '隻腳向外，抬高伸直', 'Leg out to the SIDE, lift fully and hold', true, 2000, 4500],
].map(([name, chinese, english, rep, up, stay]) => ({ name, chinese, english, rep, up, stay }));

const n = (value, digits = 0) => Number.isFinite(value) ? value.toFixed(digits) : '-';
const mid = numbers => numbers.length ? middle(numbers) : NaN;
const most = numbers => numbers.length ? numbers.reduce((a, b) => Math.max(a, b)) : NaN;
const least = numbers => numbers.length ? numbers.reduce((a, b) => Math.min(a, b)) : NaN;
const of = (rows, key) => rows.map(r => r[key]).filter(Number.isFinite);

// What happened in each guided move, against what should have happened.
export function judgeMoves(track, lifts) {
  const out = [];
  for (const leg of ['right', 'left']) MOVES.forEach((move, index) => {
    // "Measure again" can repeat a leg's moves: only the last try counts.
    let rows = track.filter(r => r.leg === leg && r.move === index);
    if (!rows.length) return;
    const from = rows.findLastIndex((r, i) => i === 0 || r.t - rows[i - 1].t > 5000);
    rows = rows.slice(from);
    const complete = rows.some(r => r.stage === 'down');
    const mine = lifts.filter(l => l.leg === leg && l.move === index && l.start >= rows[0].t - 200);
    const asked = rows.filter(r => r.stage === 'up' || r.stage === 'stay' || r.stage === 'down');
    const stay = rows.filter(r => r.stage === 'stay');
    const reps = mine.filter(l => l.counted).length;
    const high = asked.find(r => r.pct >= 60), began = asked.find(r => r.up);
    const footHalf = asked.find(r => r.pct >= 52.5), bridgeHalf = asked.find(r => r.bridge >= 50);
    out.push({ leg, number: index + 1, move, complete, reps, lifts: mine, early: rows.some(r => r.stage === 'card' && r.why === 'up'),
      ok: complete ? reps === (move.rep ? 1 : 0) : null, held: most([0, ...mine.map(l => l.held)]) / 1000,
      top: most(of(asked, 'pct')), stay: mid(of(stay, 'pct')), toes: mid(of(stay, 'toes')), sure: mid(of(asked, 'sure')), sureLow: least(of(asked, 'sure')),
      bridge: most(of(asked, 'bridge')), startLate: high && began ? (began.t - high.t) / 1000 : NaN,
      bridgeLate: footHalf && bridgeHalf ? (bridgeHalf.t - footHalf.t) / 1000 : NaN,
      blocked: ['resting', 'hidden'].filter(why => asked.filter(r => r.why === why).length >= 5) });
  });
  return out;
}

export function buildReport({ about, measured, track, lifts, events, answers }) {
  const lines = [], moves = judgeMoves(track, lifts), done = moves.filter(m => m.complete);
  const add = (...text) => lines.push(...text);
  add('LEG TEST REPORT (numbers only, no video, no names)', about);

  const should = done.filter(m => m.move.rep), not = done.filter(m => !m.move.rep);
  add('', 'RESULT');
  if (done.length) add(`Should count: ${should.filter(m => m.reps === 1).length} of ${should.length} counted once. Should not count: ${not.filter(m => m.reps).length} of ${not.length} counted wrongly.`);
  const loose = lifts.filter(l => l.move === null);
  add(`Free lifts: ${loose.length} seen, ${loose.filter(l => l.counted).length} counted.`);

  add('', 'MEASURED (heights in % of the picture; share = rise / shin)');
  for (const m of measured) add(`${n(m.time / 1000)}s ${m.leg}: ${m.refused ? `REFUSED ${m.refused}` : m.doubt ? `KEPT, DOUBTFUL ${m.doubt}` : 'ok'}${m.small && !m.refused ? ' (own small range)' : ''} | rest ${n(m.rest, 1)} rise ${n(m.best - m.rest, 1)} share ${n(m.riseShare, 2)} | moved at rest ${n(m.restMoved, 2)}, in hold ${n(m.holdMoved, 2)} | toes rose ${n(m.toesRise)} | ankle ${n(m.sureRest)}/${n(m.sureHold)} | pictures ${m.pictures}`);

  if (moves.length) add('', 'MOVES (foot % top/while holding, toes against rest, ankle % middle/lowest, bridge % top, late = lift start/bridge in s)');
  for (const m of moves) {
    const answer = answers.moves?.[`${m.leg}${m.number}`];
    add(`${m.ok === null ? 'unfinished' : m.ok ? 'ok' : 'WRONG'} | ${m.leg} ${m.number} ${m.move.name}, ${m.move.rep ? 'rep' : 'no rep'} wanted, ${m.reps} counted | lifts ${m.lifts.length} held ${n(m.held, 1)} | foot ${n(m.top)}/${n(m.stay)} toes ${n(m.toes, 1)} ankle ${n(m.sure)}/${n(m.sureLow)} bridge ${n(m.bridge)} late ${n(m.startLate, 2)}/${n(m.bridgeLate, 2)}`
      + (m.blocked.length ? ` | blocked: ${m.blocked}` : '') + (m.early ? ' | up before asked' : '') + (answer ? ` | tester: ${answer}` : ''));
  }
  if (loose.length) add('', 'FREE LIFTS', ...loose.map(l => `${n(l.start / 1000, 1)}s ${l.leg} held ${n(l.held / 1000, 1)} ${l.counted ? 'counted' : 'not counted'}`));

  add('', 'CAMERA');
  const gaps = track.slice(1).map((r, i) => r.t - track[i].t), seen = track.filter(r => r.seen);
  add(`Pictures a second: ${n(1000 / mid(gaps))}. Longest gap: ${n(most(gaps))} ms. Person seen: ${n(seen.length / track.length * 100)}%.`);
  for (const leg of ['right', 'left']) {
    const rest = seen.filter(r => r.leg === leg && r.stage === 'rest');
    if (rest.length) add(`${leg} at rest, down from the top of the picture: hip ${n(mid(of(rest, 'hipY')))}%, knee ${n(mid(of(rest, 'kneeY')))}%, ankle ${n(mid(of(rest, 'ankleY')))}%.`);
  }

  add('', 'TESTER', `Better bridge speed: ${answers.speed || '-'}. Pain or stopped: ${answers.pain || '-'}.`, `Notes: ${answers.notes?.trim() || '-'}`);
  add('', 'EVENTS', events.filter(e => !['ready', 'rest', 'lift', 'hold', 'lower', 'start', 'rep', 'end', 'card', 'up', 'stay', 'down', 'measured', 'speed'].includes(e.what)).map(e => `${n(e.time / 1000)}s ${e.what}`).join(', '));

  // The raw heights while each leg was being measured: shows why a lift was refused.
  add('', 'MEASURING every 0.5 s: second, leg, stage, foot height, toes, ankle %, knee and ankle place down the picture %');
  let half = null, group = [];
  const raw = () => {
    if (group.length) add(`${n(half / 2, 1)} ${group[0].leg[0]} ${group.at(-1).stage} ${n(mid(of(group, 'height')), 1)} ${n(mid(of(group, 'rawToes')), 1)} ${n(mid(of(group, 'sure')))} ${n(mid(of(group, 'kneeY')))} ${n(mid(of(group, 'ankleY')))}`);
    group = [];
  };
  for (const r of track) {
    if (!['rest', 'lift', 'hold'].includes(r.stage)) continue;
    if (Math.floor(r.t / 500) !== half) { raw(); half = Math.floor(r.t / 500); }
    group.push(r);
  }
  raw();

  // Every half second: enough to see what the rule saw, without the 2 MB file.
  add('', 'TIMELINE every 0.5 s: second, leg+move, stage, foot %, toes, ankle %, bridge %, what the rule says, toe dot place across/down the picture %');
  let slot = null, rows = [];
  const flush = () => {
    if (!rows.length) return;
    const r = rows.at(-1), whys = [...new Set(rows.map(x => x.why))].join('>');
    add(`${n(slot / 2, 1)} ${r.leg[0]}${r.move === null ? '' : r.move + 1} ${r.stage} ${n(mid(of(rows, 'pct')))} ${n(mid(of(rows, 'toes')))} ${n(mid(of(rows, 'sure')))} ${n(r.bridge)} ${whys} ${n(mid(of(rows, 'toeX')))}/${n(mid(of(rows, 'toeY')))}`);
  };
  for (const r of track) {
    if (!r.why) continue;   // before the leg is measured
    if (Math.floor(r.t / 500) !== slot) { flush(); rows = []; slot = Math.floor(r.t / 500); }
    rows.push(r);
  }
  flush();
  return lines.join('\n');
}
