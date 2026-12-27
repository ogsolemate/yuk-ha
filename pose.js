// Body-point finding with MediaPipe, shown as dots (developer view only).

import { startCalibration, updateCalibration, instruction, percent } from './calibration.js';
import { resetLive, trackLive, resultsHtml, liveCounters } from './results.js';
import { calibrationScreen } from './calibrationscreen.js';
import { buildFigure } from './figure-real.js';   // figure.js = the older, simpler person (backup)
import { oneEuro, SETTINGS, SMOOTH_ON } from './smoothing.js';

// MediaPipe's code, version 1.3.0, stored in the app (task 21, 27 Dec), so the game works without internet.
const MEDIAPIPE = './vendor/mediapipe';
// The "model": the trained file that knows what a body looks like.
// There are Lite, Full and Heavy sizes. We use Heavy: in testing, Full glitched
// more on fast movement. Add &model=full to the address to compare: that one is not stored, so it needs internet.
const SIZE = new URLSearchParams(location.search).get('model') === 'full' ? 'full' : 'heavy';
const MODEL = SIZE === 'heavy' ? './vendor/mediapipe/pose_landmarker_heavy.task'
  : `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_${SIZE}/float16/1/pose_landmarker_${SIZE}.task`;

// The current calibration (null until 開始校準 is pressed). Kept in memory only:
// it is repeated every session, because the rest value changes with the seat.
let calibration = null;

let drawFigure = null;   // moves the person beside the words (figure.js), ready once startPose has built it

// After calibration: hide the corner numbers, show the results panel.
function showResults(html) {
  document.getElementById('numbers').hidden = true;
  const panel = document.getElementById('results');
  panel.innerHTML = html;
  panel.hidden = false;
}

// game = the bridge game (play.js), or null to show the results panel after calibration.
// harbour = the picture behind the calibration figure, or null.
export async function startPose(video, canvas, message, game = null, harbour = null) {
  message.textContent = '正在載入身體偵測…';
  try {
    drawFigure = await buildFigure(document.getElementById('calibrationFigure'), harbour);
    drawFigure({ name: 'rest', side: null }, 0);   // the first drawing is slow, so do it while loading
    // 1. Load MediaPipe and the model.
    const { FilesetResolver, PoseLandmarker } = await import(MEDIAPIPE + '/vision_bundle.mjs');
    const files = await FilesetResolver.forVisionTasks(MEDIAPIPE + '/wasm');
    const landmarker = await PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' },  // GPU = graphics chip
      runningMode: 'VIDEO',  // we give it a moving picture, one frame at a time
      numPoses: 1            // look for one person
    });

    // 2. Make the drawing sheet the same size as the camera picture.
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const pen = canvas.getContext('2d');
    const screen = calibrationScreen();
    let lastFrameTime = -1;
    // The calibration check (check.js), only when the address has ?check.
    const check = new URLSearchParams(location.search).has('check') ? (await import('./check.js')).addCheck(canvas.parentElement, SIZE) : null;

    // 3. Repeat for every new camera frame.
    function nextFrame() {
      if (video.currentTime !== lastFrameTime) {
        lastFrameTime = video.currentTime;
        const modelStart = performance.now();
        const result = landmarker.detectForVideo(video, modelStart);
        const modelMs = performance.now() - modelStart;   // for the guided test (task 12)
        const points = result.landmarks[0];
        const world = result.worldLandmarks[0];
        // Players see only the glowing leg in calibration, no dots.
        drawDots(pen, canvas, game && calibration ? null : points);
        const now = performance.now();
        const readings = {
          right: smoothReading(filters.right, legReading(RIGHT, points, world), now),
          left: smoothReading(filters.left, legReading(LEFT, points, world), now)
        };
        // During calibration, hand this frame's numbers over and show the next instruction.
        const update = () => updateCalibration(calibration, readings, now);
        if (check) check({ calibration, readings, points, now, modelMs, video, update, counters: liveCounters() });   // ?check: the same step, watched
        else if (calibration) update();
        // Finished (and the leg is back down): show the results panel instead.
        const finished = calibration && calibration.done && now >= calibration.doneAt;
        if (finished) {
          screen.hide();
          trackLive(calibration, readings, now);
          if (game) game.playFrame(liveCounters(), { legs: calibration.legs, readings, now, modelMs, modelSize: SIZE, video, points,
            figure: { draw: drawFigure, canvas: document.getElementById('calibrationFigure') } });
          else showResults(resultsHtml(calibration, readings));
        } else {
          if (calibration) {
            const step = instruction(calibration, now);
            screen.show(step, points);
            if (check) drawDots(pen, canvas, points, false);   // ?check: the dots too, on top of the glow (28 Dec, user's request)
            drawFigure(step.pose, now);
          }
          if (!game) showNumbers(readings);   // developer view only (20 Dec: players don't need them)
        }
      }
      requestAnimationFrame(nextFrame);  // "run me again before the next screen refresh"
    }
    nextFrame();

    // The 開始校準 button starts (or restarts) calibration.
    const button = document.getElementById('calibrate');
    button.hidden = false;
    button.onclick = () => {
      calibration = startCalibration(performance.now(), game ? game.ONLY_LEG : null);
      resetLive();
      document.getElementById('results').hidden = true;
      if (game) game.hideBridge();
      document.getElementById('numbers').hidden = false;
    };

    // Everything is running: hide the status line so the page fits without scrolling
    // (6 Dec: user's request). Problems still show in it. The model size is in the console.
    message.hidden = true;
    console.log(`身體偵測已開啟（開發者畫面，模型：${SIZE}，平滑：${SMOOTH_ON ? '開' : '關'}）`);
  } catch (error) {
    console.error(error);
    message.textContent = '無法載入身體偵測，請檢查網絡，然後重新載入網頁';
  }
}

// Foot height compared with the knee, as a percentage of the picture's height.
// y counts DOWN from the top, so "knee y minus ankle y" is:
//   below 0  the ankle is lower than the knee (foot resting)
//   0        the ankle is level with the knee
//   above 0  the ankle is higher than the knee
export function footHeight(knee, ankle) {
  return oneDecimal((knee.y - ankle.y) * 100);
}

// Round to 1 decimal place, e.g. -18.43 → -18.4. Used while calculating (6 Dec: whole
// numbers made the saved 0% and 100% up to half a unit off, about 6% of a range of 8).
// Whole numbers are only used for what is shown on screen.
export function oneDecimal(value) {
  return Math.round(value * 10) / 10;
}

// Estimated knee bend, in degrees, from MediaPipe's 3D estimates ("world" points).
// Those come in metres from the hip, with x, y and z (z = towards or away from the camera).
// We measure the angle at the knee between the thigh (knee to hip) and the shin
// (knee to ankle). A straight leg is 180° there, so we show 180 minus that:
//   0° = straight leg, 90° = knee bent at a right angle (like a goniometer reading)
export function kneeBend(hip, knee, ankle) {
  const thigh = { x: hip.x - knee.x, y: hip.y - knee.y, z: hip.z - knee.z };
  const shin = { x: ankle.x - knee.x, y: ankle.y - knee.y, z: ankle.z - knee.z };
  const dot = thigh.x * shin.x + thigh.y * shin.y + thigh.z * shin.z;
  const lengths = Math.hypot(thigh.x, thigh.y, thigh.z) * Math.hypot(shin.x, shin.y, shin.z);
  const angleAtKnee = Math.acos(dot / lengths) * 180 / Math.PI;
  return oneDecimal(180 - angleAtKnee);
}

// Shin length in centimetres, from the 3D estimates (knee to ankle).
// Recorded at the rest step for each leg. Developer view shows it as a % of that resting
// length: a much shorter shin can mean the shin points at the camera (bad foot position).
export function shinLength(knee, ankle) {
  return oneDecimal(Math.hypot(ankle.x - knee.x, ankle.y - knee.y, ankle.z - knee.z) * 100);
}

// MediaPipe's point numbers for each side. Odd = the person's left, even = right.
const LEFT  = { hip: 23, knee: 25, ankle: 27 };
const RIGHT = { hip: 24, knee: 26, ankle: 28 };

// This frame's numbers for one leg, or null if nobody was seen.
function legReading(side, points, world) {
  if (!points || !world) return null;
  return {
    height: footHeight(points[side.knee], points[side.ankle]),
    knee: kneeBend(world[side.hip], world[side.knee], world[side.ankle]),
    shin: shinLength(world[side.knee], world[side.ankle]),
    // Visibility: how sure MediaPipe is that it can SEE the ankle (0% to 100%).
    vis: Math.round((points[side.ankle].visibility ?? 1) * 100)
  };
}

// Smoothing (task 8b, 7 Dec, user chose option A): one One Euro filter per number per
// leg, used everywhere (calibration and counting), so 0% and 100% are set from the same
// kind of number the counter reads. Ankle visibility is not smoothed. The unsmoothed
// height is kept as rawHeight for the jump check: smoothing would shrink a glitch until
// it no longer looks like a jump.
const SMOOTHED = ['height', 'knee', 'shin'];
const newFilters = () => Object.fromEntries(SMOOTHED.map(key => [key, oneEuro(SETTINGS[key])]));
const filters = { right: newFilters(), left: newFilters() };

export function smoothReading(legFilters, reading, timeMs) {
  if (!reading) return null;   // not seen: the filters keep their last value and catch up
                               // with the next reading (a long gap makes them follow it)
  const smoothed = { ...reading, rawHeight: reading.height };
  if (!SMOOTH_ON) return smoothed;
  for (const key of SMOOTHED) {
    smoothed[key] = oneDecimal(legFilters[key](reading[key], timeMs / 1000));
  }
  return smoothed;
}

// The lines of numbers for one leg. — means nobody was seen.
// leg = that leg's calibration results (empty until calibration has run).
function legNumbers(name, reading, leg) {
  if (!reading) return `${name}腳 —`;
  // "→ 42%" after the raw number, once that leg has a rest and a best.
  const pct = (signal) => {
    if (!leg || !leg.best) return '';
    const value = percent(reading[signal], leg.rest[signal], leg.best[signal]);
    return value === null ? ' → ?' : ` → ${value}%`;
  };
  const lines = [
    `${name}腳高度 ${reading.height}${pct('height')}`,
    `${name}膝 ${reading.knee}°${pct('knee')}`
  ];
  if (leg && leg.rest) {
    lines.push(`${name}脛 ${Math.round(reading.shin / leg.rest.shin * 100)}%`);
  }
  if (leg && leg.gap) {
    lines.push(`兩次相差 高${leg.gap.height ?? '?'}% 膝${leg.gap.knee ?? '?'}%`);
  }
  if (leg) lines.push(...leg.warnings.map(warning => `⚠ ${warning}`));
  lines.push(`${name}踝可見度 ${reading.vis}%`);
  return lines.join('\n');
}

// Write the numbers on the screen.
function showNumbers(readings) {
  const legs = calibration ? calibration.legs : {};
  document.getElementById('leftFoot').textContent =
    legNumbers('左', readings.left, legs.left);
  document.getElementById('rightFoot').textContent =
    legNumbers('右', readings.right, legs.right);
}

// Draw one dot on each body point from the shoulders down to the ankles. Not the heels and toes (29 to 32):
// the toe dot seemed to jump when the sole faces the camera, and the game doesn't use them (27 Dec, user's request).
const LAST_DOT = 28;   // the right ankle
// wipe = false draws on top of what is there already (the glowing leg, in the calibration check).
export function drawDots(pen, canvas, points, wipe = true) {
  if (wipe) pen.clearRect(0, 0, canvas.width, canvas.height);  // wipe the last frame's dots
  if (!points) return;                               // nobody in the picture

  // MediaPipe numbers 33 points. 0 to 10 are on the face, so we start at 11.
  for (let i = 11; i <= LAST_DOT; i++) {
    // x and y come as fractions (0 to 1) of the picture, so multiply by its size.
    const x = points[i].x * canvas.width;
    const y = points[i].y * canvas.height;
    // Visibility: how sure MediaPipe is that it can see this point (0 to 1).
    // A less sure point is drawn fainter, and below 0.5 as a hollow ring.
    const seen = points[i].visibility ?? 1;
    pen.globalAlpha = Math.max(0.25, seen);
    pen.beginPath();
    pen.arc(x, y, 8, 0, 2 * Math.PI);                // a circle with radius 8
    // Odd numbers are the person's LEFT side, even numbers their RIGHT.
    const colour = (i % 2 === 1) ? 'orange' : 'lime';
    if (seen < 0.5) {
      pen.lineWidth = 3;
      pen.strokeStyle = colour;
      pen.stroke();                                  // hollow ring: "not sure"
    } else {
      pen.fillStyle = colour;
      pen.fill();                                    // solid dot: "can see it"
    }
  }
  pen.globalAlpha = 1;                               // back to normal for next time
}
