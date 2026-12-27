// The seated person beside the calibration words: shows what to do, so nobody has to rely on
// reading (15 Dec, user's request). A realistic human model with a skeleton (Microsoft Rocketbox,
// MIT licence, vendor/rocketbox), in the bridge game's sky, light and surfaces (harbour3d.js).
// figure.js is the older, simpler person, kept as a backup.
// It works like a mirror: the player's right leg is on the right of the screen. The leg in use is yellow.

import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';

// Sizes in metres. x = screen right, y = up, z = towards the player.
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const SEAT = 0.385, HEIGHT = 1.68;
const PH = 'vendor/polyhaven/';

// He always faces the player, front and centre, like a mirror (15 Dec, user's decision; was turned 35 degrees).
// Each pose: how the body goes from k = 0 (start) to k = 1 (end). still = no movement.
//   slump 1 = slouching; apart 0-1 = feet together to slightly apart, toes out; lift = knee angle moved
const POSES = {
  sit:   { body: k => ({ slump: 1 - k, apart: 1, lift: 0 }) },
  rest:  { still: true, body: () => ({ slump: 0, apart: 1, lift: 0 }) },
  lift:  { body: k => ({ slump: 0, apart: 1, lift: k }) },
  hold:  { still: true, body: () => ({ slump: 0, apart: 1, lift: 1 }) },
  lower: { body: k => ({ slump: 0, apart: 1, lift: 1 - k }) }
};
const STRAIGHT = 84;   // degrees the shin swings from hanging down to a straight knee

// Each movement is shown once, in milliseconds: wait, move, and then he stays in the end position. It used to repeat,
// and testers copied it: they lifted and lowered again and again (20 Dec).
const WAIT = 400, MOVE = 1100;
const AWAY = 500;   // not drawn for this long = he was off the screen, so the movement starts again

const mix = THREE.MathUtils.lerp, radians = THREE.MathUtils.degToRad;
const ease = k => k * k * (3 - 2 * k);

// Build the little scene on this canvas. harbour = a still picture of the game's harbour to put behind
// the person, or null (developer view): then only the sky shows. Returns draw(pose, time): pose = { name, side }
// (side 'right', 'left' or null). Call draw once per camera frame.
export async function buildFigure(canvas, harbour = null) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(1);
  renderer.setSize(canvas.width, canvas.height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(22, canvas.width / canvas.height, 0.1, 400);

  // Light: the game's late afternoon (harbour3d.js), with a warm sun over the player's shoulder.
  const hdr = await new RGBELoader().loadAsync(`${PH}kloofendal_43d_clear_puresky_1k.hdr`);
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = scene.environment = hdr;
  scene.backgroundIntensity = 1.25;
  if (harbour) {
    scene.background = new THREE.CanvasTexture(harbour);
    scene.background.colorSpace = THREE.SRGBColorSpace;
    const part = canvas.width / canvas.height / (harbour.width / harbour.height);   // use its middle, never stretched
    scene.background.repeat.x = part;
    scene.background.offset.x = (1 - part) / 2;
    scene.backgroundIntensity = 1;
  }
  scene.environmentIntensity = 0.8;
  scene.add(new THREE.HemisphereLight(0xe4ecf2, 0xa88a68, 0.9));
  const sun = new THREE.DirectionalLight(0xffc07a, 3.2);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(1024);
  Object.assign(sun.shadow.camera, { left: -1.6, right: 1.6, top: 1.8, bottom: -1.6, far: 12 });
  sun.shadow.normalBias = 0.01;
  scene.add(sun, sun.target);

  // Materials: the game's photographed surfaces, and plain cloth and skin.
  const pictures = new THREE.TextureLoader();
  const surface = async (name, repeat, brightness) => {
    const [map, normalMap, roughnessMap] = await Promise.all(['diff', 'nor_gl', 'arm'].map(kind =>
      pictures.loadAsync(`${PH}textures/${name}_${kind}_1k.jpg`)));
    map.colorSpace = THREE.SRGBColorSpace;
    for (const t of [map, normalMap, roughnessMap]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8;
    }
    const m = new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap });
    m.color.setScalar(brightness);
    return m;
  };
  const planks = await surface('weathered_planks', [0.5, 0.5], 1.6);   // one at a time: the Python
  const concrete = await surface('concrete_wall_006', [1.5, 1.5], 2.6);  // server drops many at once
  const red = new THREE.MeshBasicMaterial({ color: 0xe02a12, depthTest: false, toneMapped: false });

  // Still things: the quay and the chair.
  const add = (geometry, material, parent = scene) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const ground = add(new THREE.CircleGeometry(1.7, 64), concrete);
  ground.rotation.x = -Math.PI / 2;
  ground.position.z = 0.25;
  ground.castShadow = false;
  const block = (w, h, d, x, y, z) => add(new THREE.BoxGeometry(w, h, d), planks).position.set(x, y, z);
  block(0.46, 0.04, 0.44, 0, SEAT - 0.02, 0.05);
  for (const x of [-0.2, 0.2]) {
    block(0.045, SEAT, 0.045, x, SEAT / 2 - 0.02, 0.24);
    block(0.045, SEAT + 0.46, 0.045, x, (SEAT + 0.46) / 2, -0.16);
  }
  for (const y of [0.2, 0.31, 0.42]) block(0.4, 0.07, 0.025, 0, SEAT + y, -0.16);

  // The person. Every bone starts each frame in the model's standing pose and is then turned into place.
  const person = await loadPerson();
  scene.add(person.root);
  const { bones } = person;

  // Turn a bone (and everything attached to it) by this much, in the room's directions.
  const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion();
  const turnBy = (bone, turn) => {
    bone.parent.getWorldQuaternion(q1);
    bone.getWorldQuaternion(q2);
    bone.quaternion.copy(q1.invert().multiply(turn).multiply(q2));
    bone.updateWorldMatrix(false, true);
  };
  const spin = (bone, axis, degrees) => turnBy(bone, new THREE.Quaternion().setFromAxisAngle(axis, radians(degrees)));
  const at = bone => bone.getWorldPosition(V(0, 0, 0));
  // Turn a bone so that the next joint along lies in the direction of this point.
  const aim = (bone, next, point) => {
    const from = at(bone);
    turnBy(bone, new THREE.Quaternion().setFromUnitVectors(
      at(next).sub(from).normalize(), point.clone().sub(from).normalize()));
  };
  const X = V(1, 0, 0), Y = V(0, 1, 0);

  // Lengths, measured on the model.
  const length = (a, b) => at(a).distanceTo(at(b));
  const anyLeg = person.legs[0];
  const THIGH = length(anyLeg.thigh, anyLeg.calf), SHIN = length(anyLeg.calf, anyLeg.foot);
  const ANKLE = at(anyLeg.foot).y;                  // height of the ankle when standing
  const KNEE = ANKLE + SHIN;                        // so the foot is flat on the ground when sitting
  const UPPER = length(person.legs[0].upperArm, person.legs[0].forearm);
  const FORE = length(person.legs[0].forearm, person.legs[0].hand);

  // sign = 1 for the right leg (screen right), -1 for the left.
  function legPoints(sign, apart, lift) {
    const bend = radians(STRAIGHT * lift);
    const knee = V(sign * mix(0.1, 0.15, apart), KNEE, THIGH * 0.98);
    const reach = l => V(sign * mix(0.09, 0.18, apart), knee.y - l * Math.cos(bend), knee.z + l * Math.sin(bend));
    return { knee, ankle: reach(SHIN), reach };
  }

  function placeBody({ slump, apart, lift }, { side }, time) {
    for (const [bone, start] of person.standing) bone.quaternion.copy(start);
    const breath = Math.sin(time / 1000 * 2 * Math.PI / 4);         // one breath every 4 s
    const lean = 4 * lift;                                          // the trunk leans back a little
    person.root.position.set(0, 0, 0);
    person.root.updateWorldMatrix(true, true);
    const hipsAt = at(person.legs[0].thigh).add(at(person.legs[1].thigh)).multiplyScalar(0.5);
    person.root.position.set(-hipsAt.x, KNEE + 0.015 - hipsAt.y, -hipsAt.z);
    person.root.updateWorldMatrix(true, true);

    spin(bones.Pelvis, X, mix(-2, -14, slump) - lean * 0.5);
    spin(bones.Spine, X, mix(0, 18, slump) - lean * 0.5);
    spin(bones.Spine1, X, mix(0, 18, slump) + breath * 0.35);
    spin(bones.Spine2, X, mix(1, 16, slump) - breath * 0.5);
    spin(bones.Neck, X, mix(0, 6, slump) + lean * 0.6);
    spin(bones.Head, X, mix(2, -14, slump) + lean * 0.4 + breath * 0.2);

    for (const leg of person.legs) {
      const { sign, name } = leg;
      const inUse = side === name, k = inUse ? lift : 0;
      const points = legPoints(sign, apart, k);
      aim(leg.thigh, leg.calf, points.knee);
      aim(leg.calf, leg.foot, points.ankle);
      const shinWay = at(leg.calf).sub(at(leg.foot)).normalize();
      spin(leg.foot, shinWay, sign * mix(-4, 14, apart));           // toes out
      spin(leg.foot, X, -8 * k);                                    // toes pulled up a little

      // Hands resting on the thighs: bend the elbow so that the wrist reaches its place.
      const shoulder = at(leg.upperArm);
      const wrist = V(sign * mix(0.13, 0.165, apart), KNEE + 0.115, 0.25);
      const way = wrist.clone().sub(shoulder);
      const far = Math.min(way.length(), (UPPER + FORE) * 0.995);
      way.normalize();
      const along = (UPPER ** 2 - FORE ** 2 + far ** 2) / (2 * far);
      const out = Math.sqrt(Math.max(0, UPPER ** 2 - along ** 2));
      const pole = V(sign * 0.75, -0.15, -0.65);
      pole.addScaledVector(way, -pole.dot(way)).normalize();
      aim(leg.upperArm, leg.forearm, shoulder.clone().addScaledVector(way, along).addScaledVector(pole, out));
      aim(leg.forearm, leg.hand, wrist);
      aim(leg.hand, leg.finger, at(leg.hand).add(V(sign * -0.12, -0.2, 1)));
    }
    person.tint.value.set(...person.legs.map(l => side === l.name ? 1 : 0),
      ...person.legs.map(l => side === l.name ? 1 : 0));
  }

  // Red arrows: which way to move. They stay still while the person moves.
  const arrow = points => {
    const group = new THREE.Group(), curve = new THREE.CatmullRomCurve3(points);
    const tip = add(new THREE.ConeGeometry(0.045, 0.09, 24), red, group);
    tip.position.copy(points.at(-1));
    tip.quaternion.setFromUnitVectors(V(0, 1, 0), curve.getTangent(1));
    add(new THREE.TubeGeometry(curve, 24, 0.016, 12), red, group);
    group.traverse(part => { part.castShadow = false; part.renderOrder = 1; });
    group.visible = false;
    scene.add(group);
    return group;
  };
  const arrows = {
    sit: [arrow([V(0.36, 0.8, 0), V(0.36, 1.0, 0), V(0.36, 1.2, 0)])]   // beside him: sit up
  };
  for (const { sign, name } of person.legs) {   // beside the leg in use: up or down
    const path = [0.12, 0.3, 0.48].map(y => V(sign * 0.4, y, 0.4));
    arrows[`lift ${name}`] = [arrow(path)];
    arrows[`lower ${name}`] = [arrow([...path].reverse())];
  }

  // Seen straight from the front, and lit from the viewer's side.
  camera.position.set(0, 1.5, 4.46);
  camera.lookAt(0, 0.575, 0.36);
  sun.position.set(-3.6, 3.2, 4);   // from the left, as in the game

  let shown = '', since = 0, last = 0;   // the pose on screen now, when it started, and the last drawing
  return function draw(pose, time) {
    const key = `${pose.name} ${pose.side}`;
    if (key !== shown || time - last > AWAY) {
      shown = key; since = time;
      for (const [name, group] of Object.entries(arrows)) {
        for (const a of group) a.visible = name === pose.name || name === key;
      }
    }
    last = time;
    const { still, body } = POSES[pose.name];
    placeBody(body(still ? 1 : ease(THREE.MathUtils.clamp((time - since - WAIT) / MOVE, 0, 1))), pose, time);
    renderer.render(scene, camera);
  };
}

// Load the human model and dress it. It faces the player; "right" is the side on the right of the screen (a mirror).
async function loadPerson() {
  const FOLDER = 'vendor/rocketbox/';
  const pictures = new THREE.TextureLoader();
  const picture = async (file, colour) => {
    const t = await pictures.loadAsync(FOLDER + file);
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const root = new THREE.Group();
  // The model file names big original pictures that aren't stored here; a blank stands in for them.
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => url.endsWith('.fbx') ? url : 'data:image/gif;base64,R0lGODlhAQABAAAAACw=');
  const model = await new FBXLoader(manager).loadAsync(FOLDER + 'Male_Adult_10.fbx');
  root.add(model);

  // The file holds the same person at several levels of detail. Keep the finest.
  const meshes = [];
  model.traverse(part => { if (part.isMesh) meshes.push(part); });
  for (const mesh of meshes) if (!mesh.name.includes('hipoly')) mesh.removeFromParent();
  const kept = meshes.filter(mesh => mesh.parent);
  const bone = name => kept[0].skeleton.bones.find(b => b.name.replace(/[ _]/g, '') === `Bip01${name}`);

  const tint = { value: new THREE.Vector4() };   // right leg, left leg, right foot, left foot: 1 = yellow
  const body = new THREE.MeshStandardMaterial({ map: await picture('body.jpg', true),
    normalMap: await picture('body_normal.jpg'), roughness: 0.85 });
  body.onBeforeCompile = shader => {
    shader.uniforms.tint = tint;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 part; varying vec4 vPart;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = part;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 tint; varying vec4 vPart;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float yellow = clamp(dot(vPart, tint), 0.0, 1.0);
        float shade = clamp(0.62 + dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 4.0, 0.0, 1.25);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.45, 0.0) * shade, smoothstep(0.35, 0.65, yellow));`);
  };
  const head = new THREE.MeshStandardMaterial({ map: await picture('head.jpg', true),
    normalMap: await picture('head_normal.jpg'), roughness: 0.7 });
  const hair = new THREE.MeshStandardMaterial({ map: await picture('hair.png', true), roughness: 0.8,
    alphaTest: 0.35, side: THREE.DoubleSide });
  const dress = material => /body/.test(material.name) ? body : /head/.test(material.name) ? head : hair;
  for (const mesh of kept) {
    mesh.material = Array.isArray(mesh.material) ? mesh.material.map(dress) : dress(mesh.material);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    // How much each point of the skin belongs to each leg and foot.
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    const names = mesh.skeleton.bones.map(b => b.name.replace(/[ _]/g, '').replace('Bip01', ''));
    const groups = names.map(n => /^[LR](Thigh|Calf)/.test(n) ? (n[0] === 'L' ? 0 : 1) : /^[LR](Foot|Toe)/.test(n) ? (n[0] === 'L' ? 2 : 3) : -1);
    const part = new Float32Array(skinIndex.count * 4);
    for (let i = 0; i < skinIndex.count; i++) for (let j = 0; j < 4; j++) {
      const g = groups[skinIndex.getComponent(i, j)];
      if (g >= 0) part[i * 4 + g] += skinWeight.getComponent(i, j);
    }
    mesh.geometry.setAttribute('part', new THREE.BufferAttribute(part, 4));
  }

  // Size in metres, standing on the ground.
  root.updateWorldMatrix(true, true);
  const box = new THREE.Box3().setFromObject(kept[0], true);
  model.scale.multiplyScalar(HEIGHT / (box.max.y - box.min.y));
  root.updateWorldMatrix(true, true);
  model.position.y -= new THREE.Box3().setFromObject(kept[0], true).min.y;
  root.updateWorldMatrix(true, true);

  // The model's own left is on the right of the screen, because it faces the player.
  const legs = [[1, 'right', 'L'], [-1, 'left', 'R']].map(([sign, name, s]) => ({ sign, name,
    thigh: bone(`${s}Thigh`), calf: bone(`${s}Calf`), foot: bone(`${s}Foot`), upperArm: bone(`${s}UpperArm`),
    forearm: bone(`${s}Forearm`), hand: bone(`${s}Hand`), finger: bone(`${s}Finger2`) }));
  const bones = Object.fromEntries(['Pelvis', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'].map(n => [n, bone(n)]));
  const standing = kept[0].skeleton.bones.map(b => [b, b.quaternion.clone()]);
  return { root, legs, bones, standing, tint, kept, names: meshes.map(m => m.name) };
}
