// The 3D bridge (task 12): opens and closes the bridge in the harbour from harbour3d.js, and
// draws the picture about 30-60 times a second. game.html moves it with a test slider;
// play.js moves it with the real foot. The ships' rules are in ships.js (task 13).

import { MathUtils } from 'three';
import { buildHarbour } from './harbour3d.js';
import { Ships3D } from './ships3d.js';
import { stepGame, slamming } from './ships.js';
import { addHud } from './hud.js';
import { CLOSED_BELOW, steadyLift, bridgeAngle, turnTowards } from './bridge-rules.js';

const LONGEST_STEP = 100;   // ms: after a freeze, the bridge carries on instead of jumping
const SLAM_ANGLE = 5;        // a crush: how far down the bridge comes, in degrees...
const SLAM_SPEED = 260;      // ...and how fast, in degrees per second (the foot's limit is 100)

// Build the harbour. Returns the function that puts it on the page.
export async function build3D() {
  const harbour = await buildHarbour();
  const bridge = new Bridge3D(harbour);
  bridge.draw();
  const still = stillPicture(harbour.renderer.domElement);   // the empty harbour, for calibration (figure.js)
  bridge.ships.showAll();
  bridge.draw();   // the first drawing is slow (it sends everything to the graphics chip),
                   // so it is done here, before the game starts
  const start = parentId => {
    bridge.showIn(document.getElementById(parentId));
    return bridge;
  };
  return Object.assign(start, { still });
}

// Copy the middle of the picture, as wide as the man's picture in calibration (figure-real.js cuts it to fit). Small on purpose: it goes soft when
// enlarged, like a photo background, so the person in front stands out.
function stillPicture(picture) {
  const copy = document.createElement('canvas');
  copy.width = 280;
  copy.height = 240;
  const width = picture.height * copy.width / copy.height;
  copy.getContext('2d').drawImage(picture, (picture.width - width) / 2, 0, width, picture.height, 0, 0, copy.width, copy.height);
  return copy;
}

class Bridge3D {
  constructor(harbour) {
    this.harbour = harbour;
    this.lift = CLOSED_BELOW;   // the steadied lift %, set from outside with setLift
    this.unclear = false;       // true = the latest reading can't be trusted
    this.angle = 0;             // the bridge's angle now, in degrees
    this.time = 0;              // seconds of play, for the water and the birds
    this.fps = 0;               // screen refreshes per second, averaged over about a second
    this.ships = new Ships3D(harbour.shipParts);
    this.game = null;           // the ships' game (ships.js), or null = no ships
    this.evening = 0;           // see setEvening
    this.turnLeaves();
  }

  setGame(game) {
    this.game = game;
    if (!game) this.updateHud?.(null);   // no ships: no signs either
  }

  // Tell the bridge how high the foot is (0 = resting, 100 = calibrated best), or null
  // when the reading is unclear: then the bridge stays exactly where it is.
  setLift(pct) {
    this.unclear = pct === null;
    if (!this.unclear) this.lift = steadyLift(this.lift, pct);
  }

  // The light: 0 = late afternoon, 1 = evening (the ending, turnscreen.js).
  setEvening(k) {
    if (k === this.evening) return;
    this.evening = k;
    this.harbour.evening(k);
  }

  // Put the picture in this page element, keep it the same size, and start moving.
  showIn(box) {
    const { renderer, resize } = this.harbour;
    renderer.domElement.style.display = 'block';
    box.append(renderer.domElement);
    this.box = box;
    new ResizeObserver(() => {
      if (box.clientWidth && box.clientHeight) resize(box.clientWidth, box.clientHeight);
    }).observe(box);
    let last = performance.now();
    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const gap = now - last;
      last = now;
      if (!box.clientWidth) return;   // hidden (calibrating again): don't draw for nothing
      if (gap > 0) this.fps += (1000 / gap - this.fps) * Math.min(1, gap / 1000);
      this.move(Math.min(gap, LONGEST_STEP));
      this.draw();
    });
  }

  // ms = milliseconds since the last refresh.
  move(ms) {
    if (this.game) {
      stepGame(this.game, ms / 1000);
      this.updateHud ??= addHud(this.box);
      this.updateHud(this.game);
    }
    if (this.game && slamming(this.game)) {
      this.angle = Math.max(Math.min(this.angle, SLAM_ANGLE), this.angle - SLAM_SPEED * ms / 1000);
      this.turnLeaves();
    } else if (!this.unclear) {
      this.angle = turnTowards(this.angle, bridgeAngle(this.lift), ms);
      this.turnLeaves();
    }
    this.time += ms / 1000;
    this.ships.draw(this.game, this.time);
    this.harbour.water.material.uniforms.time.value = this.time * 0.5;
    for (const bird of this.harbour.gulls) {
      const a = bird.p + this.time * bird.sp;   // where it is on its circle
      bird.g.position.set(Math.cos(a) * bird.r, bird.y + Math.sin(a * 2), -14 + Math.sin(a) * bird.r * 0.6);
      bird.g.rotation.y = -a;
      bird.a.rotation.z = Math.sin(this.time * 7 + bird.p) * 0.5;   // flapping
      bird.b.rotation.z = -bird.a.rotation.z;
    }
  }

  // Tip both halves to the bridge's angle and stretch the cables to reach them.
  turnLeaves() {
    const { leaves, cables, setRod } = this.harbour;
    for (const { pivot, side } of leaves) {
      pivot.rotation.z = -side * MathUtils.degToRad(this.angle);
      pivot.updateMatrixWorld();
    }
    for (const { line, from, end, pivot } of cables) setRod(line, from, pivot.localToWorld(end.clone()));
  }

  draw() {
    const { renderer, scene, camera } = this.harbour;
    renderer.render(scene, camera);
  }
}
