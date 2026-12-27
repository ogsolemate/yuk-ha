// The bridge's rules (task 12): how the foot's lift % becomes a bridge angle. Both pictures use
// them: the 3D one (bridge3d.js) and the old 2.5D one (bridge.js, add &flat to the address).

export const FLAT = new URLSearchParams(location.search).has('flat');
// Shown on the guided test's report: change it whenever the bridge's rules or picture change.
// 15Dec-F = same rules as 15Dec-E, with the 3D picture added. 15Dec-G = ships added (3D only). 15Dec-J = sets (task 14).
// 15Dec-K = the ship waits with 再高少少 when the foot sags during a hold. 27Dec-N = it slows down gently instead of stopping.
export const BRIDGE_VERSION = FLAT ? '15Dec-F 2.5D' : '27Dec-N 3D';

// Starting values, to tune by eye.
// 15 Dec (user approved): the bridge kept moving while the leg was still, because a small
// calibration range turns a tiny wobble into 10% or more. So the two ends are wider, and
// small changes in between are ignored. This is only the picture: reps.js still counts
// with its own levels (a hold starts at 90% and is lost below 60%).
export const CLOSED_BELOW = 25;   // lift % under this = fully closed (was 10)
export const OPEN_AT = 80;        // lift % at or above this = fully open (was 90)
export const IGNORE_UNDER = 8;    // a change smaller than this many points doesn't move it
export const OPEN_ANGLE = 75;     // how far each half tips up when fully open, in degrees
export const SPEED = 100;         // fastest the bridge may turn, in degrees per second (15 Dec,
                                  // user's choice by eye: 70 lagged, 150 was too fast)

// The lift % the bridge should show: the last one, unless the foot has really moved.
// At the two ends it always goes the whole way, so it never stops almost closed or almost open.
export function steadyLift(last, pct) {
  if (pct <= CLOSED_BELOW) return CLOSED_BELOW;
  if (pct >= OPEN_AT) return OPEN_AT;
  return Math.abs(pct - last) < IGNORE_UNDER ? last : pct;
}

// Turn a lift % into a bridge angle: closed up to CLOSED_BELOW, then evenly up to fully
// open at OPEN_AT.
export function bridgeAngle(pct) {
  const share = (pct - CLOSED_BELOW) / (OPEN_AT - CLOSED_BELOW);
  return Math.max(0, Math.min(1, share)) * OPEN_ANGLE;
}

// The bridge's next angle: towards the target, but no faster than SPEED.
// ms = milliseconds since the last screen refresh.
export function turnTowards(angle, target, ms) {
  const most = SPEED * ms / 1000;   // the furthest it may turn this time
  return angle + Math.max(-most, Math.min(most, target - angle));
}

// Load the chosen picture's code. Returns its "start" function: give that the id of the page
// element to draw in, and it returns the bridge (setLift, angle, fps).
export async function loadPicture() {
  if (!FLAT) {
    const { build3D } = await import('./bridge3d.js');
    return build3D();   // builds the whole harbour now, so nothing is left to load later
  }
  await new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'vendor/phaser.min.js';
    script.onload = resolve;
    script.onerror = () => reject(new Error('Phaser did not load'));
    document.head.append(script);
  });
  return (await import('./bridge.js')).startBridge;   // needs Phaser, so it comes second
}
