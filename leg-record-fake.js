// A made-up person for checking the recording page without a camera. It proves nothing about real tracking.

const AT = { full: 1, half: 0.5, toesback: 1, toespointed: 1, restback: 1, restforward: 1, halfback: 0.5, halfforward: 0.5, toesonly: -0.2 };
const REST = { restback: -0.2, restforward: 0.25, halfback: -0.2, halfforward: 0.25, toesonly: -0.2 };   // where the foot rests; 0 = knee at 90 degrees

// 0 = foot down, 1 = knee straight.
export function fakeLift(step, time) {
  const rest = REST[step?.movement] ?? 0;
  if (!step?.number) return rest;
  const part = (time - step.start) / (step.end - step.start), top = AT[step.movement];
  return { up: rest + part * (top - rest), hold: top, lower: top - part * (top - rest), down: rest }[step.kind];
}

// The same shape as MediaPipe's answer: 33 flat points and 33 points in metres.
export function fakeResult(step, time) {
  const flat = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.2, z: 0, visibility: 0.9 }));
  const world = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.9 }));
  for (const [leg, side, first] of [['left', 1, 23], ['right', -1, 24]]) {
    const angle = (leg === step?.leg ? fakeLift(step, time) : 0) * Math.PI / 2;
    const knee = { x: side * 0.12, y: 0.05, z: -0.4 };
    const ankle = { x: knee.x, y: knee.y + 0.4 * Math.cos(angle), z: knee.z - 0.4 * Math.sin(angle) };
    const points = [{ x: side * 0.1, y: 0, z: 0 }, knee, ankle, { ...ankle, y: ankle.y + 0.04 }, { ...ankle, y: ankle.y + 0.04, z: ankle.z - 0.15 }];
    points.forEach((p, i) => {
      world[first + i * 2] = { ...p, visibility: 0.9 };
      flat[first + i * 2] = { x: 0.5 + p.x * 0.8, y: 0.5 + p.y * 0.8, z: p.z, visibility: 0.9 };
    });
  }
  return { landmarks: [flat], worldLandmarks: [world] };
}
