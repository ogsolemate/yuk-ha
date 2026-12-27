// Smoothing (task 8b): the One Euro filter, to stop the numbers flickering.
// (Casiez, Roussel and Vogel, 2012. Written here from the published description.)
//
// How it works, in plain words:
//   - Each new number is blended with the last smoothed number. The blend decides how
//     much of the new number to take (a little = very smooth, a lot = follows quickly).
//   - When the number is barely changing (leg still), it takes only a little of each new
//     number, so small wobbles are averaged away.
//   - When the number is changing fast (leg lifting), it takes almost all of each new
//     number, so a real movement is only a few hundredths of a second late.
//
// Settings (starting values, tune at task 9):
//   minCutoff  how smooth when still (lower = smoother but slower), in hertz
//   beta       how quickly it speeds up when the number moves fast. Each number moves at
//              its own speed (height in % of the picture, knee in degrees, shin in cm), so
//              each gets its own beta
//   dCutoff    smoothing of the speed estimate itself (the usual value is 1)

// Blend weight for a cutoff (hertz) over dt seconds: 0 = keep the old value, 1 = take the new.
function weight(cutoff, dt) {
  const tau = 1 / (2 * Math.PI * cutoff);
  return 1 / (1 + tau / dt);
}

export function oneEuro({ minCutoff = 1, beta = 0, dCutoff = 1 } = {}) {
  let last = null;       // last smoothed value
  let lastSpeed = 0;     // last smoothed speed (units per second)
  let lastTime = null;   // seconds
  return function smooth(value, time) {
    if (last === null || time <= lastTime) {   // first number: nothing to blend with yet
      last = value;
      lastTime = time;
      return value;
    }
    const dt = time - lastTime;
    const speed = (value - last) / dt;
    lastSpeed += weight(dCutoff, dt) * (speed - lastSpeed);
    const cutoff = minCutoff + beta * Math.abs(lastSpeed);
    last += weight(cutoff, dt) * (value - last);
    lastTime = time;
    return last;
  };
}

// Settings per number (starting values, 7 Dec; tune at task 9).
// A lift moves height about 20 units/s and the knee about 120°/s; with these betas the
// filter then follows at about 5 Hz (a few hundredths of a second behind).
export const SETTINGS = {
  height: { minCutoff: 1, beta: 0.2 },
  knee:   { minCutoff: 1, beta: 0.03 },
  shin:   { minCutoff: 1, beta: 0.1 }
};

// &smooth=off in the address turns smoothing off, to compare (7 Dec, user's choice).
export const SMOOTH_ON = typeof location === 'undefined'
  || new URLSearchParams(location.search).get('smooth') !== 'off';
