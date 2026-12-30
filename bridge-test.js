// The bridge test page (30 Dec 2026): the adjusted leg rule (leg-rules.js) with the live 3D bridge and a rep counter. No ships.
// A test tool, to judge by eye before the game changes. The game doesn't use it.
// Numbers only. The picture is never kept, and the page sends nothing. The numbers leave it only when the tester presses Copy or Save.
// 30Dec-B: guided moves (bridge-report.js), a live panel, a report to copy, and a bad measuring lift is asked for again.
//
//   bridge-test.html          camera
//   bridge-test.html?fake     a made-up person, to check the page (not proof that a camera works)
//   bridge-test.html?fake=restless   the same, but the first measurement of each leg is bad
//   bridge-test.html?fake=hidden     never sits still while measured, and the ankle is hidden in every move
//   bridge-test.html?fake=low        the measuring lift always reads too low, and the feet are low in the picture

import { readLeg, middle, calibrate, followLeg, RULES_VERSION, HOLD_MS, SMALL_RISE, SMALL_TOES } from './leg-rules.js';
import { MOVES, judgeMoves, buildReport } from './bridge-report.js';
import { CLOSED_BELOW, OPEN_ANGLE, steadyLift, bridgeAngle } from './bridge-rules.js';
import { build3D } from './bridge3d.js';

const VERSION = '31Dec-A';
const FAKE = new URLSearchParams(location.search).has('fake');
const MEDIAPIPE = './vendor/mediapipe';   // the same stored version and model as the game (pose.js)
const MODEL = 'pose_landmarker_heavy.task';
const SPEEDS = [100, 130];                // degrees per second, to compare by eye
const SWAP_AFTER = 3;                     // lifts
const FEET_LOW = 0.93;                    // an ankle further down the picture than this gets a warning (good runs: 0.90 to 0.92; the bad one: 0.94)
const ASK_AGAIN = 2;                      // a bad measuring lift is asked for again this many times. Then a doubtful one is kept, and a hopeless one skips the leg (30Dec-C: it used to repeat for ever)

// The points kept for every picture, in the same order as the recording page.
const POINTS = { rightHip: 24, rightKnee: 26, rightAnkle: 28, rightHeel: 30, rightToe: 32, leftHip: 23, leftKnee: 25, leftAnkle: 27, leftHeel: 29, leftToe: 31 };
const EACH = ['x', 'y', 'z', 'sure'];

// Before the free lifts: what is asked for, and for how long. rest and hold are measured.
const PLAN = [['ready', 8000], ['rest', 3000], ['lift', 2500], ['hold', 3000], ['lower', 3000]];
const NAMES = { right: ['右腳', 'Right leg'], left: ['左腳', 'Left leg'] };

const $ = id => document.getElementById(id);
const view = $('view'), pen = view.getContext('2d');
const frames = [], events = [], results = [];   // results: every finished lift
let person = null, leg = 'right', bridge = null, sound = null, zero = null, saved = true, finished = false;
let stage = null;        // { name, began, until }
const track = [], lifts = [], measured = [];   // for the report (see bridge-report.js)
let guided = true, firstLeg = 'right', tries = 0, current = null;
let feetLow = false;
let samples = {}, at = null, follow = null, counts = { reps: 0, lifts: 0 }, last = '';
let speed = SPEEDS[0], swapping = true, sinceSwap = 0;
let lift = CLOSED_BELOW, moved = null;

const note = (what, more) => { if (zero !== null && !finished) events.push({ time: Math.round(performance.now() - zero), what, ...more }); };
document.addEventListener('visibilitychange', () => note(document.hidden ? 'page hidden' : 'page back'));
addEventListener('beforeunload', event => { if (!saved) event.preventDefault(); });

function beep(pitch) {
  if (!sound) return;
  const tone = sound.createOscillator(), volume = sound.createGain(), now = sound.currentTime;
  tone.frequency.value = pitch;
  volume.gain.setValueAtTime(0.25, now);
  volume.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
  tone.connect(volume).connect(sound.destination);
  tone.start(now);
  tone.stop(now + 0.3);
}

// ---- The picture (as in leg-record.js) ----
async function openCamera() {
  const { FilesetResolver, PoseLandmarker } = await import(MEDIAPIPE + '/vision_bundle.mjs');
  const files = await FilesetResolver.forVisionTasks(MEDIAPIPE + '/wasm');
  const landmarker = await PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${MEDIAPIPE}/${MODEL}`, delegate: 'GPU' }, runningMode: 'VIDEO', numPoses: 1 });
  const video = document.createElement('video');
  video.muted = video.playsInline = true;
  video.srcObject = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
  for (let attempt = 1; ; attempt++) {               // Safari sometimes cancels the first try (see index.html)
    try { await video.play(); break; } catch (error) {
      if (error.name !== 'AbortError' || attempt === 5) throw error;
      await new Promise(resolve => setTimeout(resolve, 300));
    }
  }
  view.width = video.videoWidth;
  view.height = video.videoHeight;
  video.srcObject.getVideoTracks()[0].onended = () => note('camera stopped');
  let shown = -1;
  const next = () => {
    if (video.currentTime === shown) return null;
    shown = video.currentTime;
    pen.drawImage(video, 0, 0);
    return landmarker.detectForVideo(video, performance.now());
  };
  next.stop = () => video.srcObject.getTracks().forEach(track => track.stop());
  return next;
}
// The made-up person lifts when asked, then repeats: a full lift, a half lift, a lift held too short.
async function openFake() {
  const { fakeResult, fakeLift } = await import('./leg-record-fake.js');
  const loop = [['down', 'full', 2000], ['up', 'full', 1500], ['hold', 'full', 4000], ['lower', 'full', 1500],
    ['down', 'half', 2000], ['up', 'half', 1500], ['hold', 'half', 4000], ['lower', 'half', 1500],
    ['down', 'full', 2000], ['up', 'full', 800], ['hold', 'full', 1500], ['lower', 'full', 800]];
  const next = () => {
    pen.fillStyle = '#567';
    pen.fillRect(0, 0, view.width, view.height);
    const now = performance.now();
    let step = { leg, kind: 'down', movement: 'full', number: 1, start: now, end: now + 1 };
    if (stage?.move !== undefined && stage.move !== null) {
      const movement = { toes: 'toesonly', half: 'half' }[MOVES[stage.move].name] ?? 'full';
      step = { leg, kind: { card: 'down', up: 'up', stay: 'hold', down: 'lower' }[stage.name], movement, number: 1, start: stage.began, end: stage.until };
    } else if (stage?.name === 'free') {
      let time = (now - stage.began) % loop.reduce((sum, part) => sum + part[2], 0);
      const [kind, movement, ms] = loop.find(part => (time -= part[2]) < 0);
      step = { ...step, kind, movement, start: now - time - ms, end: now - time };
    } else if (['lift', 'hold', 'lower'].includes(stage?.name)) {
      step = { ...step, kind: stage.name === 'lift' ? 'up' : stage.name, start: stage.began, end: stage.until };
    }
    const result = fakeResult(step, now), up = fakeLift(step, now);
    result.landmarks[0][leg === 'right' ? 32 : 31].y -= 0.15 * Math.max(0, up);   // the sole turns to the camera, so the toes go up
    const trouble = new URLSearchParams(location.search).get('fake');
    if (trouble === 'hidden' && stage?.move != null) result.landmarks[0][leg === 'right' ? 28 : 27].visibility = 0.1;
    if (trouble === 'low') for (const point of result.landmarks[0]) point.y += 0.1;
    if (trouble === 'low' && ['lift', 'hold'].includes(stage?.name)) result.landmarks[0][leg === 'right' ? 28 : 27].y = 0.92;   // rises only 4
    if ((trouble === 'hidden' || (trouble === 'restless' && tries === 0)) && stage?.name === 'rest') result.landmarks[0][leg === 'right' ? 28 : 27].y += 0.03 * Math.sin(now / 200);
    return result;
  };
  next.stop = () => {};
  return next;
}

// Lime = right leg, orange = left, yellow = the leg being tested. Hollow = under 50% sure.
function drawLegs(flat) {
  if (!flat) return;
  const size = view.width / 90;
  for (const [side, colour] of [['right', 'lime'], ['left', 'orange']]) {
    const spots = ['Hip', 'Knee', 'Ankle', 'Heel', 'Toe'].map(name => flat[POINTS[side + name]]);
    pen.strokeStyle = pen.fillStyle = side === leg ? '#ffd54a' : colour;
    pen.lineWidth = size / 2;
    pen.beginPath();
    spots.forEach(p => pen.lineTo(p.x * view.width, p.y * view.height));
    pen.stroke();
    for (const p of spots) {
      pen.beginPath();
      pen.arc(p.x * view.width, p.y * view.height, size, 0, 7);
      if ((p.visibility ?? 0) < 0.5) pen.stroke(); else pen.fill();
    }
  }
}

// ---- What the player reads ----
function showCue(big, small, up = false) {
  const html = `${big}<small>${small}</small>`;
  if (showCue.last !== html) $('cue').innerHTML = showCue.last = html;
  $('cue').className = up ? 'up' : '';
}
function showStage(now) {
  const left = Math.ceil((stage.until - now) / 1000), [name, english] = NAMES[leg];
  switch (stage.name) {
    case 'ready': return showCue(`坐好 ${left}`, `${stage.why ? `${stage.why}<br>` : ''}${feetLow ? '隻腳太低，將個芒向下傾少少 Feet too low: tilt the screen down a little<br>' : ''}${english} next. Foot flat, knee about 90°`);
    case 'rest': return showCue(`唔好郁 ${left}`, 'Keep still');
    case 'lift': return showCue(`抬起${name}`, 'As straight as is comfortable', true);
    case 'hold': return showCue(`停住 ${left}`, 'Hold', true);
    case 'lower': return showCue('慢慢放低', 'Lower slowly');
  }
  const move = MOVES[stage.move], place = `${english} · move ${stage.move + 1} of ${MOVES.length} · reps ${counts.reps}`;
  switch (stage.name) {
    case 'card': return showCue(`${move.chinese}<br>等 ${left}`, `NEXT: ${move.english}. Wait for the beep.<br>${place}`);
    case 'up': return showCue(`${name}：${move.chinese}`, `NOW: ${move.english}<br>${place}`, true);
    case 'stay': return showCue(move.name === 'quick' ? '放低' : `停住 ${left}`, `${move.name === 'quick' ? 'Down' : 'Hold'}<br>${place}`, true);
    case 'down': return showCue('放低，休息', `Lower and rest<br>${place}`);
  }
}
function showCount(now, state) {
  const held = state.up ? Math.min(HOLD_MS, state.held) / 1000 : 0;
  const line = !state.seen ? '睇唔到你' : state.up ? (state.counted ? '得！放低' : `停住 ${held.toFixed(1)}`) : '抬起' + NAMES[leg][0];
  showCue(`<span class="count">${counts.reps}</span>${line}`, `Reps · ${NAMES[leg][1]} · lifts seen: ${counts.lifts}<br>${last || '&nbsp;'}`, state.up);
}
function showSpeed() {
  $('speed').hidden = false;
  $('speed').textContent = `橋速 ${speed}`;
  for (const button of document.querySelectorAll('[data-speed]')) button.setAttribute('aria-pressed', button.dataset.speed === (swapping ? 'swap' : String(speed)));
}
function setSpeed(value) {
  speed = value;
  sinceSwap = 0;
  note('speed', { speed });
  showSpeed();
}

// ---- The test ----
function go(name, why = '', { ms, move = null } = {}) {
  const now = performance.now();
  stage = { name, why, move, began: now, until: now + (ms ?? PLAN.find(([step]) => step === name)?.[1] ?? Infinity) };
  note(name, { leg, ...(move !== null && { move: MOVES[move].name, number: move + 1 }) });
  beep({ lift: 880, up: 880, lower: 330, down: 330 }[name] ?? 550);
}
function startLeg(which, why) {
  if (current) closeLift(performance.now() - current.began);   // a lift cut short by a button
  if (!why) tries = 0;
  leg = which;
  samples = { rest: [], hold: [] };
  at = follow = null;
  counts = { reps: 0, lifts: 0 };
  last = '';
  lift = CLOSED_BELOW;
  go('ready', why);
}
const REFUSED = {
  low: '鏡頭見到隻腳升得唔夠，再試<br>The camera saw too little movement. Lift as far as is comfortable, toes up. It need not be straight',
  unseen: '睇唔到隻腳，再試<br>The foot was not seen. Sit further back',
  moved: '放低隻腳嗰陣郁咗，再試<br>The foot moved while resting. Keep it flat and still',
  unsteady: '抬高嗰陣唔夠定，再試<br>The leg moved during the hold. Lift, then keep it still',
};
const CARD_MS = 4500, DOWN_MS = 3000;
const goMove = move => go('card', '', { move, ms: CARD_MS });
function afterMove() {
  const { name, move } = stage;
  if (name === 'card') return go('up', '', { move, ms: MOVES[move].up });
  if (name === 'up') return go('stay', '', { move, ms: MOVES[move].stay });
  if (name === 'stay') return go('down', '', { move, ms: DOWN_MS });
  if (move < MOVES.length - 1) return goMove(move + 1);
  if (leg === firstLeg) return startLeg(leg === 'right' ? 'left' : 'right');
  finish();
}
function afterStage() {
  if (stage.move !== null) return afterMove();
  const place = PLAN.findIndex(([name]) => name === stage.name);
  if (place < PLAN.length - 1) return go(PLAN[place + 1][0]);
  at = calibrate(samples.rest, samples.hold, tries < ASK_AGAIN);
  const sure = readings => readings.length ? middle(readings.map(r => r.sure)) : null;
  measured.push({ time: performance.now() - zero, leg, ...at, sureRest: sure(samples.rest), sureHold: sure(samples.hold), pictures: `${samples.rest.length}/${samples.hold.length}` });
  note('measured', { leg, ...at });
  if (at.refused) {
    const seen = Number.isFinite(at.best) ? `<br>Foot rose ${(at.best - at.rest).toFixed(1)}, needs ${SMALL_RISE}. Toes rose ${at.toesRise.toFixed(0)}, a small lift needs ${SMALL_TOES}` : '';
    const why = `${REFUSED[at.refused]}${seen}`;
    if (++tries <= ASK_AGAIN) return startLeg(leg, `${why}<br>Try ${tries + 1} of ${ASK_AGAIN + 1}`);
    note('leg skipped: could not be measured', { leg });
    if (!guided || leg !== firstLeg) return finish();
    tries = 0;
    return startLeg(leg === 'right' ? 'left' : 'right', `${NAMES[leg][0]}量唔到，試另一隻<br>${NAMES[leg][1]} could not be measured. Trying the other leg`);
  }
  follow = followLeg(at);
  if (guided) goMove(0); else go('free');
}
function closeLift(held) {
  current.held = Math.round(held);
  current = null;
}
function onLift(state, now) {
  if (!state.event) return;
  if (state.event === 'start') lifts.push(current = { move: stage.move, leg, start: now - zero, held: 0, counted: false, began: now });
  if (state.event === 'rep' && current) current.counted = true;
  if (state.event === 'end' && current) closeLift(state.held);
  note(state.event, { leg, speed, held: Math.round(state.held) });
  if (state.event === 'start') counts.lifts++;
  if (state.event === 'rep') { counts.reps++; beep(1200); }
  if (state.event === 'end') {
    const seconds = (state.held / 1000).toFixed(1);
    last = state.counted ? `Last lift: ${seconds} s, counted` : `Last lift: ${seconds} s, too short, not counted`;
    results.push({ leg, speed, held: Math.round(state.held), counted: state.counted });
    sinceSwap++;
  }
}

// Turns the bridge here, not in bridge3d.js, because the game's speed is fixed there. bridge.unclear = true makes that code leave the angle alone.
function moveBridge(now) {
  const ms = Math.min(now - (moved ?? now), 100), target = bridgeAngle(lift), most = speed * ms / 1000;
  moved = now;
  bridge.angle += Math.max(-most, Math.min(most, target - bridge.angle));
  bridge.turnLeaves();
  if (swapping && sinceSwap >= SWAP_AFTER && bridge.angle === 0) setSpeed(SPEEDS.find(s => s !== speed));   // only while closed
}

const round = (value, digits) => Number.isFinite(value) ? Number(value.toFixed(digits)) : null;
const recent = [];
function picture(result, now) {
  const flat = result.landmarks[0];
  drawLegs(flat);
  if (flat) feetLow = Math.max(flat[POINTS.rightAnkle].y, flat[POINTS.leftAnkle].y) > FEET_LOW;
  recent.push(now);
  while (now - recent[0] > 1000) recent.shift();
  const reading = readLeg(flat, leg);
  let state = null;
  if (stage) {
    if (reading && samples[stage.name]) samples[stage.name].push(reading);
    if (follow) {
      state = follow(reading, now);
      if (state.bridge !== null) lift = steadyLift(lift, state.bridge);
      onLift(state, now);
      if (stage.name === 'free') showCount(now, state);
    }
    track.push({ t: now - zero, stage: stage.name, move: stage.move, leg, seen: Boolean(reading), up: Boolean(state?.up), why: state ? (state.seen ? state.why : 'unseen') : null,
      height: reading?.height ?? NaN, rawToes: reading?.toes ?? NaN, pct: state?.pct ?? NaN, toes: reading && at ? reading.toes - at.toes : NaN, sure: reading?.sure ?? NaN, bridge: bridge.angle / OPEN_ANGLE * 100, speed,
      ...(flat && Object.fromEntries(['hip', 'knee', 'ankle', 'toe'].flatMap(joint => ['x', 'y'].map(axis => [joint + axis.toUpperCase(), flat[POINTS[leg + joint[0].toUpperCase() + joint.slice(1)]][axis] * 100])))) });
    frames.push([Math.round(now - zero), stage.name, leg, speed, round(bridge.angle, 1), flat ? Object.values(POINTS).flatMap(i =>
      [round(flat[i].x, 5), round(flat[i].y, 5), round(flat[i].z, 4), round(flat[i].visibility, 3)]) : null]);
  }
  showPanel(reading, state);
}

// ---- The live panel: what the computer sees and why it does or doesn't call it a lift ----
const WHY = { up: '抬起咗 Leg is up', low: '未夠高 Foot under 60%', resting: '似踩住地 Looks like a resting foot', hidden: '睇唔清腳踝 Ankle hidden', starting: '開始緊 Starting', unseen: '睇唔到你 Nobody seen' };
function showPanel(reading, state) {
  const slow = recent.length < 15, last = measured.findLast(m => m.leg === leg), number = value => Number.isFinite(value) ? Math.round(value) : '–';
  const rows = [
    ['電腦睇到 Computer says', state ? WHY[state.seen ? state.why : 'unseen'] : reading ? '見到你 Sees you' : WHY.unseen, !reading],
    ['腳喺畫面 Feet in picture', !reading ? '–' : feetLow ? '太低 Too low' : 'OK', reading && feetLow],
    ['腳高度 Foot height', state?.seen ? `${number(state.pct)}%` : '–'],
    ['腳踝清楚 Ankle seen', reading ? `${number(reading.sure)}%` : '–', reading && reading.sure < 60],
    ['橋 Bridge open', `${number(bridge.angle / OPEN_ANGLE * 100)}%`],
    ['量度 Measuring lift', !last ? '–' : last.refused ? '再試 Again' : last.doubt ? '有疑問 Doubtful' : 'OK', last && (last.refused || last.doubt)],
    ['每秒畫面 Pictures/s', slow ? `${recent.length} 太慢 Close other tabs` : recent.length, slow],
  ];
  $('facts').innerHTML = rows.map(([name, value, bad]) => `<dt>${name}</dt><dd${bad ? ' class="bad"' : ''}>${value}</dd>`).join('');
}

$('setup').onsubmit = event => {
  event.preventDefault();
  const form = new FormData(event.target);
  person = form.get('person');
  guided = form.get('kind') === 'guided';
  firstLeg = form.get('leg');
  zero = performance.now();
  saved = false;
  sound = new AudioContext();
  sound.resume();
  navigator.wakeLock?.request('screen').catch(() => {});   // keep the screen on
  $('setup').hidden = true;
  $('cue').hidden = $('buttons').hidden = false;
  setSpeed(speed);
  startLeg(form.get('leg'));
};
$('buttons').onclick = ({ target }) => {
  const { speed: chosen, do: action } = target.dataset;
  if (chosen) {
    swapping = chosen === 'swap';
    setSpeed(swapping ? speed : Number(chosen));
  }
  if (action === 'other') startLeg(leg === 'right' ? 'left' : 'right');
  if (action === 'again') startLeg(leg);
  if (action === 'stop') finish();
};

const answers = { moves: {} };
function browserName() {   // only the name and version, not the whole description of the computer
  const text = navigator.userAgent;
  return ['Edg', 'Firefox', 'Chrome', 'Version'].map(name => text.match(new RegExp(`${name}/(\\d+)`)) && `${{ Edg: 'Edge', Version: 'Safari' }[name] ?? name} ${RegExp.$1}`).find(Boolean) ?? 'unknown browser';
}
const two = n => String(n).padStart(2, '0');
const stamp = (now = new Date()) => ({ day: `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`, hour: `${two(now.getHours())}${two(now.getMinutes())}` });
let ended = null;
const report = () => buildReport({
  about: `${FAKE ? 'MADE-UP PERSON. ' : ''}Person ${person}, ${ended.day} ${ended.hour}, ${guided ? 'guided' : 'free'}, first leg ${firstLeg}, page ${VERSION}, rule ${RULES_VERSION}, ${browserName()}, camera ${view.width}x${view.height}`,
  measured, track, lifts, events, answers });

function finish() {
  if (finished) return;
  if (current) closeLift(performance.now() - current.began);
  note('stopped');
  finished = true;
  ended = stamp();
  $('screen').hidden = true;
  $('end').hidden = false;
  const row = side => { const mine = lifts.filter(l => l.leg === side); return `${NAMES[side].join(' ')}: ${mine.length} lifts seen, ${mine.filter(l => l.counted).length} counted`; };
  const odd = judgeMoves(track, lifts).filter(m => m.ok === false);
  $('end').innerHTML = `<h1>${FAKE ? 'MADE-UP PERSON, NOT A CAMERA. ' : ''}做完，唔該晒！ Test finished, thank you</h1>
    <p>${row('right')}<br>${row('left')}</p>
    ${measured.length && measured.every(m => m.refused) ? '<p>量唔到你隻腳，唔係你做錯。請傳返份報告。 The page could not measure your legs. That is not your fault: please still send the report.</p>' : ''}
    ${odd.length ? '<h2>呢啲動作，你有冇跟住做？ Did you do these as asked?</h2>' : ''}
    ${odd.map(m => `<label class="ask">${NAMES[m.leg].join(' ')}, move ${m.number}: ${m.move.chinese} ${m.move.english}
      <select data-move="${m.leg}${m.number}"><option value="">?</option><option value="did it as asked">有 Yes</option><option value="did it differently">冇 No, differently</option><option value="not sure">唔肯定 Not sure</option></select></label>`).join('')}
    <label class="ask">邊個橋速好啲？ Which bridge speed looked better?
      <select data-answer="speed"><option value="">–</option><option>100</option><option>130</option><option value="no difference">冇分別 No difference</option></select></label>
    <label class="ask">有冇痛或者要停？ Any pain, or had to stop?
      <select data-answer="pain"><option value="">–</option><option value="no">冇 No</option><option value="yes">有 Yes</option></select></label>
    <label for="after">有冇嘢唔對路？ Anything wrong or strange? (唔好寫名 no names)</label>
    <textarea id="after" rows="3"></textarea>
    <div class="row"><button id="copy">複製報告 Copy report</button> <button id="save" class="plain">儲存詳細數據 Save full numbers (only if asked)</button></div>
    <p id="told" role="status">按「複製報告」，然後貼喺訊息度傳返。 Press Copy report, then paste it in a message to the person who sent you this page. Nothing is sent by itself.</p>
    <details><summary>睇報告 See the report</summary><textarea id="report" rows="16" readonly></textarea></details>`;
  const refresh = () => {
    answers.notes = $('after').value;
    for (const list of $('end').querySelectorAll('select')) {
      if (list.dataset.move) answers.moves[list.dataset.move] = list.value; else answers[list.dataset.answer] = list.value;
    }
    $('report').value = report();
  };
  $('end').oninput = refresh;
  refresh();
  $('save').onclick = save;
  $('copy').onclick = async () => {
    refresh();
    try {
      await navigator.clipboard.writeText($('report').value);
      saved = true;
      $('told').textContent = '已複製，去訊息度貼上。 Copied. Now paste it in a message and send it.';
    } catch {
      $('end').querySelector('details').open = true;
      $('report').select();
      $('told').textContent = '請自己複製下面嘅字。 Copying was blocked: press Cmd+C or Ctrl+C now, then paste it in a message.';
    }
  };
}
function save() {
  const { day, hour } = ended;
  const file = { what: 'Bridge test, after one measured lift per leg.', version: VERSION, rules: RULES_VERSION, saved: `${day} ${hour}`,
    source: FAKE ? 'made-up person' : 'camera', browser: browserName(), model: MODEL, camera: { width: view.width, height: view.height }, person, guided,
    notesAfter: $('after').value, answers, measured, report: report(), events, results,
    frameColumns: ['time ms', 'stage', 'leg', 'bridge speed', 'bridge angle', 'points, or null when nobody was seen'], points: Object.keys(POINTS), eachPoint: EACH, frames };
  const link = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' })), download: `bridge-test-${person}-${day}-${hour}${FAKE ? '-FAKE' : ''}.json` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  saved = true;
  $('told').textContent = `Saved to Downloads: ${link.download}. Check that it is there before closing.`;
}

async function run() {
  let next = null;
  try {
    const start = await build3D();
    next = await (FAKE ? openFake() : openCamera());
    bridge = start('harbour');
    bridge.unclear = true;
    $('cue').hidden = true;
    $('setup').hidden = false;
    if (location.hostname !== 'localhost') $('setup').elements.person.value = 'B';   // on the web link it is probably not the user
    while (!finished) {
      await new Promise(requestAnimationFrame);
      const now = performance.now();
      if (stage && now >= stage.until) afterStage();
      if (stage && stage.name !== 'free') showStage(now);
      const result = finished ? null : next();
      if (result) picture(result, now);
      moveBridge(now);
    }
  } catch (error) {
    console.error(error);
    note(`error: ${error.message}`);
    if (frames.length && !finished) finish();        // keep what was recorded
    $('cue').hidden = false;
    $('cue').textContent = error.name === 'NotAllowedError' ? '請允許使用鏡頭，然後重新載入' : `Error: ${error.message}`;
  }
  next?.stop();                                      // the camera goes off
}
run();
