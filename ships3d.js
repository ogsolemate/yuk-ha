// Draws the ships (task 13): puts the pieces built by harbour3d.js where the rules (ships.js)
// say they are. Looks and movements are copied from the approved mock-up.

import { Color, MathUtils, Matrix4, Object3D, Vector3 } from 'three';
import { ease, unloading, SLAM_HIT, BASKETS } from './ships.js';

// The pile on the quay: 3 across, 4 deep, then the next layer on top.
// 27 Dec: 3 m further back and a little closer to the water, or the closer view would cut it off.
const pileSpot = i => new Vector3(15.5 + (i % 3) * 1.05, 2.25 + Math.floor(i / 12) * 0.75, 4.6 - Math.floor((i % 12) / 3) * 1.1);

export class Ships3D {
  constructor(parts) {
    Object.assign(this, parts);   // boats, trolley, hoistCable, carried, pile, splash, setRod (see harbour3d.js)
    const place = new Matrix4();
    for (const mesh of this.pile) {
      for (let i = 0; i < mesh.instanceMatrix.count; i++) mesh.setMatrixAt(i, place.setPosition(pileSpot(i)));
    }
    // The splash: brown splinters first, then white water. Each drop has its own start and speed.
    const spread = (most, least = -most) => MathUtils.randFloat(least, most);
    const brown = new Color(0x6b5a48), foam = new Color(0xeaf8ff);
    this.drops = Array.from({ length: this.splash.instanceMatrix.count }, (_, i) => {
      const wood = i < 22, up = wood ? 6 : 9;
      this.splash.setColorAt(i, wood ? brown : foam);
      return { x: spread(1.6), y: (wood ? 2.5 : 0.3) + spread(1, 0), z: spread(2.4),
        vx: spread(3.5), vy: spread(up, up / 3), vz: spread(3.5), life: spread(1.8, 1) };
    });
  }

  // Show every piece once, so the graphics chip has it ready before the game starts.
  showAll() {
    for (const boat of this.boats) { boat.root.position.set(0, 0, -10); boat.root.visible = boat.wake.visible = true; }
    for (const mesh of this.pile) mesh.count = mesh.instanceMatrix.count;
    for (const basket of this.carried) basket.visible = true;
    this.splash.visible = true;
  }

  // Without a game (the guided test), only the empty harbour shows.
  draw(game, time) {
    this.splash.visible = false;
    for (const basket of this.carried) basket.visible = false;
    for (const mesh of this.pile) mesh.count = game?.cargo ?? 0;
    this.load = null;   // where the basket on the hoist is
    this.boats.forEach((boat, i) => this.drawBoat(boat, game?.ships[i], game, time));
    this.drawHoist();
  }

  drawBoat({ root, body, cargo, flag, wake }, ship, game, time) {
    root.visible = Boolean(ship) && ship.state !== 'away';
    if (!root.visible) return;
    root.position.set(ship.x, 0, ship.z);
    root.rotation.y = ship.heading;
    wake.visible = ship.moving && ship.state !== 'crush';
    wake.material.opacity = 0.65 + Math.sin(time * 9) * 0.1;
    // Bobbing on the water.
    body.position.y = Math.sin(time * 1.7) * 0.06;
    body.rotation.set(Math.sin(time * 1.3) * 0.012, 0, 0);
    body.scale.y = 1;
    if (ship.state === 'crush') this.drawCrush(body, ship);
    const cloth = flag.geometry.attributes.position;
    for (let i = 0; i < cloth.count; i++) cloth.setZ(i, Math.sin(time * 6 - cloth.getX(i) * 6) * 0.12 * cloth.getX(i));
    cloth.needsUpdate = true;

    const gone = ship.state === 'leave' ? BASKETS : ship.state === 'unload' ? unloading(ship).landed + 1 : 0;
    cargo.forEach((basket, i) => { basket.visible = i >= gone; });
    if (ship.state === 'unload') {
      const { landed, share } = unloading(ship);
      const basket = this.carried[landed];
      if (!basket) return;
      root.updateMatrixWorld();
      basket.visible = true;
      basket.position.lerpVectors(cargo[landed].getWorldPosition(new Vector3()), pileSpot(game.cargo), ease(share));
      basket.position.y += Math.sin(share * Math.PI) * 3.5;
      this.load = basket.position;
    }
  }

  // Squashed when the bridge lands, then it tips over and sinks, with a splash.
  drawCrush(body, ship) {
    const t = ship.t - SLAM_HIT;
    if (t < 0) return;
    const sink = ease(Math.min(t / 1.6, 1));
    body.scale.y = 1 - 0.5 * Math.min(t / 0.2, 1);
    body.position.y = -2.4 * sink;
    body.rotation.z = 0.35 * sink;
    this.splash.visible = true;
    const dot = new Object3D();
    this.drops.forEach((drop, i) => {
      const left = Math.max(0, 1 - t / drop.life);   // shrinks to nothing
      dot.position.set(ship.x + drop.x + drop.vx * t, drop.y + drop.vy * t - 4 * t * t, ship.z + drop.z + drop.vz * t);
      dot.scale.setScalar((0.6 + t) * Math.sqrt(left));
      dot.updateMatrix();
      this.splash.setMatrixAt(i, dot.matrix);
    });
    this.splash.instanceMatrix.needsUpdate = true;
  }

  // The trolley runs above the basket, with the cable down to it.
  drawHoist() {
    const { trolley, hoistCable, load } = this;
    const want = load ? MathUtils.clamp(load.x, 11, 20) : 15;
    trolley.position.x += (want - trolley.position.x) * 0.2;
    const top = 8.65 + (trolley.position.x - 10.5) * 0.063;   // the beam slopes a little
    trolley.position.y = top;
    const { x, z } = trolley.position;
    const end = load ? new Vector3(load.x, Math.min(top - 0.5, load.y + 0.4), load.z) : new Vector3(x, 6.5, z);
    this.setRod(hoistCable, trolley.position, end);
  }
}
