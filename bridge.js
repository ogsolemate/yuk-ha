// The OLD 2.5D bridge picture (task 12), kept until the 3D one (bridge3d.js) passes the heat
// test. Add &flat to the address to see it. Drawn with Phaser, a free 2D game library
// (vendor/phaser.min.js, loaded by bridge-rules.js).

import { CLOSED_BELOW, steadyLift, bridgeAngle, turnTowards } from './bridge-rules.js';

// Where things go. The picture is 1920 x 1080 and is shrunk to fit the window.
// Positions and sizes are copied from the approved preview, art/bridge-game-svg.html.
const HINGE = { left: 560, right: 1360, y: 520 };   // the pins the two halves turn on
const SIZE = 1.2;                 // towers and bridge thickness, compared with the drawings
const LEAF_LENGTH = 1.29;         // bridge halves are longer, so they meet in the middle
const CABLE_REACH = 314 * LEAF_LENGTH * 0.85;       // where a cable is tied, from the hinge

// A "scene" is one screen of the game. Phaser runs preload once, then create once,
// then update before every screen refresh (about 60 times a second).
export class BridgeScene extends Phaser.Scene {
  constructor() {
    super('bridge');
    this.lift = CLOSED_BELOW;   // the steadied lift %, set from outside with setLift
    this.unclear = false;       // true = the latest reading can't be trusted
    this.angle = 0;   // the bridge's angle now, in degrees
  }

  // Tell the bridge how high the foot is (0 = resting, 100 = calibrated best), or null
  // when the reading is unclear: then the bridge stays exactly where it is.
  setLift(pct) {
    this.unclear = pct === null;
    if (!this.unclear) this.lift = steadyLift(this.lift, pct);
  }

  // Screen refreshes per second.
  get fps() { return this.game?.loop?.actualFps ?? 0; }

  preload() {
    this.load.svg('harbour', 'art/harbour-svg.svg', { width: 1920, height: 1080 });
    // Loaded at twice their size so they stay sharp.
    this.load.svg('bank', 'art/bridge-bank.svg', { width: 420, height: 540 });
    this.load.svg('leaf', 'art/bridge-leaf.svg', { width: 680, height: 168 });
  }

  create() {
    this.add.image(0, 0, 'harbour').setOrigin(0, 0);
    this.addPart('bank', HINGE.left, 210, 270, 180, 64, SIZE, false);
    this.addPart('bank', HINGE.right, 210, 270, 180, 64, SIZE, true);
    this.leftLeaf = this.addPart('leaf', HINGE.left, 340, 84, 22, 44, LEAF_LENGTH, false);
    this.rightLeaf = this.addPart('leaf', HINGE.right, 340, 84, 22, 44, LEAF_LENGTH, true);
    this.cables = this.add.graphics();   // a blank sheet for drawing lines
    this.drawBridge();
  }

  // Add a drawing with its hinge point sitting on the bridge's hinge, so that turning it
  // turns it around the pin. mirrored = the right-hand copy.
  addPart(name, x, width, height, pinX, pinY, stretch, mirrored) {
    const pinShare = pinX / width;
    return this.add.image(x, HINGE.y, name)
      .setOrigin(mirrored ? 1 - pinShare : pinShare, pinY / height)
      .setDisplaySize(width * stretch, height * SIZE)
      .setFlipX(mirrored);
  }

  // delta = milliseconds since the last refresh.
  update(time, delta) {
    if (this.unclear) return;
    this.angle = turnTowards(this.angle, bridgeAngle(this.lift), delta);
    this.drawBridge();
  }

  drawBridge() {
    this.leftLeaf.setAngle(-this.angle);
    this.rightLeaf.setAngle(this.angle);
    const turn = this.angle * Math.PI / 180;
    const across = CABLE_REACH * Math.cos(turn);
    const tieY = HINGE.y - CABLE_REACH * Math.sin(turn) - 6;
    this.cables.clear().lineStyle(5, 0x2c3138);
    this.cables.lineBetween(HINGE.left - 20, HINGE.y - 70, HINGE.left + across, tieY);
    this.cables.lineBetween(HINGE.right + 20, HINGE.y - 70, HINGE.right - across, tieY);
  }
}

// Start the game inside the page element with this id. Returns the scene.
export function startBridge(parentId) {
  const scene = new BridgeScene();
  const game = new Phaser.Game({
    type: Phaser.AUTO,   // use the graphics chip if there is one
    parent: parentId,
    width: 1920,
    height: 1080,
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    audio: { noAudio: true },
    banner: false,
    scene
  });
  // Refit the picture whenever its box changes size. Phaser tries to do this itself, but it
  // can miss a change that lands while it is measuring (14 Dec: the picture stayed small).
  new ResizeObserver(() => {
    if (!game.isBooted) return;
    game.scale.getParentBounds();   // measure the box
    game.scale.refresh();           // then fit the picture to it
  }).observe(document.getElementById(parentId));
  return scene;
}
