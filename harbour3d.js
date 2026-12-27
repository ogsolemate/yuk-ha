// The 3D harbour (task 12): everything you see in the bridge game. Copied from the approved
// mock-up, mockups/sea-bridge-3d/realistic.html, with its lighter settings: sharpness 1,
// shadows 1024, water reflection 256. Drawn with Three.js, a free 3D library (vendor/three).
// Nothing moves in this file: bridge3d.js and ships3d.js do the moving.
//
// The houses, bushes and boats are placed with "rnd", random numbers that come out the same
// every time. Adding or removing a rnd() call moves everything built after it.

import * as THREE from 'three';
import { Water } from 'three/addons/objects/Water.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Loading files: at most 3 at a time, and up to 5 tries each. The little Python server drops
// connections when too many files are asked for at once (15 Dec: surfaces went missing).
const AT_ONCE = 3, TRIES = 5;
let loading = 0;
const queue = [];
function load(start) {   // start = a function that begins loading and returns a promise
  return new Promise((done, fail) => { queue.push({ start, done, fail }); next(); });
}
async function next() {
  if (loading >= AT_ONCE || !queue.length) return;
  loading++;
  const { start, done, fail } = queue.shift();
  for (let attempt = 1; ; attempt++) {
    try { done(await start()); break; } catch (error) {
      if (attempt === TRIES) { fail(error); break; }
      await new Promise(resolve => setTimeout(resolve, 200 * attempt));
    }
  }
  loading--;
  next();
}

// Loads pictures through that queue. It has the same load() as Three.js's own TextureLoader,
// so the model loader can use it too. waiting = one promise per picture.
const waiting = [];
const pictures = new THREE.ImageLoader();
const pictureLoader = {
  load(url, onLoad, onProgress, onError) {
    const texture = new THREE.Texture();
    const job = load(() => pictures.loadAsync(url)).then(image => {
      texture.image = image;
      texture.needsUpdate = true;
      onLoad?.(texture);
    }, () => { onError?.(); throw new Error(`${url} did not load`); });
    job.catch(() => {});   // reported when the harbour waits for all pictures
    waiting.push(job);
    return texture;
  }
};

// The light (27 Dec, approved mock-up: mockups/polish/harbour-light.js): late afternoon while playing, evening at the end.
// sky = the colours from the top of the picture down: [how far down, colour].
const AFTERNOON = { sun: 0xffc07a, sunPower: 4, sunAt: [-.75, .5, .75], above: 0xe4ecf2, below: 0xa88a68, around: 1.1, reflections: 1.05,
  exposure: .92, water: 0x3f7f74, fog: 0xf0d3ae, fogFar: 270, windows: 0, lantern: 0x3a0502, lanternPower: 1, trees: 0xffffff, bridge: 0,
  sky: [[0, 0x86b4c8], [.14, 0xbfd5d2], [.3, 0xfbe2b6], [1, 0xf3cb94]] };
const EVENING = { sun: 0xff9a70, sunPower: .9, sunAt: [-.8, .3, .4], above: 0x7f8fd0, below: 0x4a3a48, around: .8, reflections: .42,
  exposure: 1.05, water: 0x24455e, fog: 0x8a6a86, fogFar: 300, windows: 1.5, lantern: 0xff5a1c, lanternPower: 1.1, trees: 0xaea8b4, bridge: .18,
  sky: [[0, 0x2a3a6e], [.12, 0x6a5a94], [.24, 0xf0a583], [1, 0xc98a86]] };

// Build the scene and return the parts that move, plus what is needed to draw it.
export async function buildHarbour() {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  let seed = 7;
  const rnd = (a = 1, b = 0) => { seed = (seed * 16807) % 2147483647; return b + (seed / 2147483647) * (a - b); };
  const pick = (list) => list[Math.floor(rnd(list.length))];

  /* ---------- renderer, camera, sky, light ---------- */
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xffffff, 40, 270);
  const camera = new THREE.PerspectiveCamera(46, 1, 0.5, 2000);
  // Closer in than the first version, so the bridge and ships are bigger (27 Dec, user). The view also moves a little to
  // the right, or the cargo pile would be cut off. Shares of the whole view: how far right and how far down.
  const CLOSER = 1.2, RIGHT = 0.06, DOWN = 0.055;
  // Fit the picture to a box of this many pixels.
  function resize(width, height) {
    renderer.setSize(width, height);
    camera.aspect = width / height;
    camera.fov = Math.max(44, 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(34)) / camera.aspect) * 180 / Math.PI);
    const w = width * CLOSER, h = height * CLOSER;
    camera.setViewOffset(w, h, (w - width) / 2 + w * RIGHT, (h - height) / 2 + h * DOWN, width, height);
  }
  resize(1280, 720);
  camera.position.set(2.5, 10.5, 32);
  camera.lookAt(0.8, 5, -8);
  camera.layers.enable(1);

  function canvasTex(w, h, draw, repeatX = 1, repeatY = 1) {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }
  const speckle = (g, w, h, n, alpha) => {
    for (let i = 0; i < n; i++) {
      g.fillStyle = rnd() > .5 ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
      g.fillRect(rnd(w), rnd(h), rnd(3, 1), rnd(3, 1));
    }
  };

  /* ---------- building helpers ---------- */
  const plain = new Map();      // same colour = same material, so parts can be merged
  const mat = (color, o) => {
    if (!o && plain.has(color)) return plain.get(color);
    const m = new THREE.MeshStandardMaterial({ color, roughness: .75, metalness: .05, ...o });
    if (!o) plain.set(color, m);
    return m;
  };
  // join all still parts that share a material into one, so the laptop draws far fewer pieces
  function bake(root, skip = []) {
    root.updateMatrixWorld(true);
    const inv = root.matrixWorld.clone().invert(), groups = new Map(), old = [];
    const walk = (o) => {
      if (skip.includes(o)) return;
      if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material)) {
        const key = o.material.uuid + o.castShadow;
        if (!groups.has(key)) groups.set(key, { m: o.material, shadow: o.castShadow, geos: [] });
        const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
        g.applyMatrix4(inv.clone().multiply(o.matrixWorld));
        groups.get(key).geos.push(g); old.push(o);
      }
      o.children.forEach(walk);
    };
    walk(root);
    old.forEach(o => o.removeFromParent());
    groups.forEach(({ m, shadow, geos }) => mesh(mergeGeometries(geos), m, 0, 0, 0, root, shadow));
  }
  function mesh(geo, m, x = 0, y = 0, z = 0, parent = scene, shadow = true) {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = shadow;
    parent.add(o);
    return o;
  }
  const box = (w, h, d, m, x, y, z, parent, shadow) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent, shadow);
  const cyl = (r1, r2, h, m, x, y, z, parent, seg = 10) => mesh(new THREE.CylinderGeometry(r1, r2, h, seg), m, x, y, z, parent);
  const rodGeo = new THREE.CylinderGeometry(.5, .5, 1, 6);
  function setRod(o, a, b) {
    const d = b.clone().sub(a), len = d.length();
    o.position.copy(a).addScaledVector(d, .5);
    o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    o.scale.y = len;
  }
  function rod(a, b, t, m, parent) {
    const o = mesh(rodGeo, m, 0, 0, 0, parent);
    o.scale.x = o.scale.z = t;
    setRod(o, a, b);
    return o;
  }

  /* ---------- real photographed surfaces and sky (Poly Haven, CC0, stored in vendor) ---------- */
  const PH = 'vendor/polyhaven/';
  const loadTex = (url, colour) => {
    const t = pictureLoader.load(url);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const surface = (name, o = {}) => {
    const f = (k) => `${PH}textures/${name}_${k}_1k.jpg`;
    const arm = loadTex(f('arm'));
    return new THREE.MeshStandardMaterial({ map: loadTex(f('diff'), true), normalMap: loadTex(f('nor_gl')), roughnessMap: arm,
      roughness: 1, metalness: 0, vertexColors: true, side: THREE.DoubleSide, ...o });
  };
  const T = {
    tin: surface('worn_corrugated_iron'), tinNew: surface('corrugated_iron', { metalness: .25 }),
    rust: surface('rusty_corrugated_iron'), plaster: surface('grey_plaster_02'), cracked: surface('cracked_concrete_wall'),
    boards: surface('distressed_painted_planks'), blueBoards: surface('blue_painted_planks'),
    planks: surface('weathered_planks'), concrete: surface('concrete_wall_006'), grass: surface('leafy_grass'),
  };
  // some photos are of very dark walls: brighten them to sunny Tai O levels
  T.concrete.color.setScalar(2.6); T.plaster.color.setScalar(1.75); T.planks.color.setScalar(1.6); T.tin.color.setScalar(1.5); T.cracked.color.setScalar(1.15); T.boards.color.setScalar(1.3); T.rust.color.setScalar(1.6);
  const hdr = await load(() => new RGBELoader().loadAsync(`${PH}kloofendal_43d_clear_puresky_1k.hdr`));
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  scene.environment = hdr;   // for reflections and soft light only: the sky you see is painted (setLight below)
  // find the sun in the sky picture, then turn the sky so it shines from behind the player
  { const { data, width: w, height: h } = hdr.image; let best = 0, at = 0;
    for (let i = 0; i < w * h; i++) if (data[i * 4] > best) { best = data[i * 4]; at = i; }
    const az = ((at % w) / w - .5) * 2 * Math.PI, want = Math.atan2(1, .12);
    scene.environmentRotation.y = az - want; }
  const sun = new THREE.DirectionalLight(), around = new THREE.HemisphereLight();   // colours: setLight, below
  scene.add(around);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(1024);
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 40, bottom: -40, far: 220 });
  sun.shadow.bias = -.0005; sun.shadow.normalBias = .03;
  scene.add(sun);

  // colour each corner of a part: a tint, plus damp and dirt that depends on height
  const c0 = new THREE.Color();
  function tint(geo, color = 0xffffff, dirt) {
    c0.set(color);
    const p = geo.attributes.position, out = [];
    for (let i = 0; i < p.count; i++) { const k = dirt ? dirt(p.getY(i)) : 1; out.push(c0.r * k, c0.g * k, c0.b * k); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(out, 3));
    return geo;
  }
  // box whose photo texture keeps its real size (tile = width of one photo in the world)
  function tbox(w, h, d, m, x, y, z, parent = scene, { color, tile = 2.4, turn = false, dirty = false } = {}) {
    const g = new THREE.BoxGeometry(w, h, d, 1, dirty ? 4 : 1, 1), uv = g.attributes.uv, n = g.attributes.normal;
    const ou = rnd(), ov = rnd();
    for (let i = 0; i < uv.count; i++) {
      const [a, b] = Math.abs(n.getX(i)) > .5 ? [d, h] : Math.abs(n.getY(i)) > .5 ? [w, d] : [w, h];
      const u = uv.getX(i) * a / tile + ou, v = uv.getY(i) * b / tile + ov;
      turn ? uv.setXY(i, v, u) : uv.setXY(i, u, v);
    }
    tint(g, color, dirty && (py => .72 + .28 * Math.min(1, (py + h / 2) / (h * .3)) - .12 * Math.max(0, py / (h / 2))));
    return mesh(g, m, x, y, z, parent);
  }
  // one wooden pole between two points; wet and dark near the water
  function pole(a, b, t, parent, color = 0xffffff, m = T.planks) {
    const d = b.clone().sub(a), len = d.length();
    const g = new THREE.CylinderGeometry(t * .85, t, len, 7, 5), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * .35 + t, uv.getY(i) * len / 2.4);
    const low = Math.min(a.y, b.y), steep = Math.abs(d.y) / len;
    tint(g, color, py => low < 0 ? THREE.MathUtils.clamp(.22 + (py * steep + (a.y + b.y) / 2 - .35) * .6, .2, 1) : 1);
    const o = mesh(g, m, 0, 0, 0, parent);
    o.position.copy(a).addScaledVector(d, .5);
    o.quaternion.setFromUnitVectors(V(0, 1, 0), d.normalize());
    return o;
  }

  /* ---------- real 3D models for the clutter ---------- */
  const gltfLoader = new GLTFLoader(), models = {};
  gltfLoader.register(parser => { parser.textureLoader = pictureLoader; return { name: 'queue' }; });
  const names = ['old_tyre', 'plastic_crate_02', 'barrel_03', 'wooden_bucket_01', 'potted_plant_04', 'plastic_monobloc_chair_01', 'exterior_aircon_unit', 'wicker_basket_02'];
  for (const n of names) {   // one model at a time
    const g = (await load(() => gltfLoader.loadAsync(`${PH}models/${n}/${n}_1k.gltf`))).scene;
    models[n] = g.children.map(c => {
      c.position.set(0, 0, 0); c.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(c), mid = b.getCenter(V(0, 0, 0)), parts = [];
      c.traverse(o => { if (o.isMesh) { const q = o.geometry.clone().applyMatrix4(o.matrixWorld).translate(-mid.x, -b.min.y, -mid.z); parts.push({ geo: q, m: o.material }); } });
      return { parts, size: b.getSize(V(0, 0, 0)) };
    }).filter(v => v.parts.length);
  }
  const wanted = {};
  const dummy = new THREE.Object3D();
  function put(name, parent, x, y, z, s = 1.1, ry = rnd(6.28), rx = 0) {
    dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, 0); dummy.scale.setScalar(s); dummy.updateMatrix();
    parent.updateMatrixWorld(true);
    (wanted[name] ??= []).push(parent.matrixWorld.clone().multiply(dummy.matrix));
  }
  function placeAll() {
    for (const [name, list] of Object.entries(wanted)) models[name][0].parts.forEach(({ geo, m }) => {
      const im = new THREE.InstancedMesh(geo, m, list.length);
      list.forEach((mx, i) => im.setMatrixAt(i, mx));
      im.castShadow = im.receiveShadow = true;
      im.layers.set(1);                     // small things are left out of the water reflection, for speed
      scene.add(im);
    });
  }

  /* ---------- water ---------- */
  const waterNormals = (() => {
    const N = 256;
    const waves = Array.from({ length: 22 }, () => {
      const kx = Math.round(rnd(14, -14)), ky = Math.round(rnd(14, -14));
      return { kx, ky, p: rnd(6.28), a: 1 / (1 + Math.hypot(kx, ky)) };
    });
    const t = canvasTex(N, N, (g) => {
      const img = g.createImageData(N, N);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        let dx = 0, dy = 0;
        for (const w of waves) {
          const c = Math.cos(6.2832 * (w.kx * x + w.ky * y) / N + w.p) * w.a;
          dx += c * w.kx; dy += c * w.ky;
        }
        const n = V(-dx * .16, -dy * .16, 1).normalize(), i = (y * N + x) * 4;
        img.data.set([(n.x + 1) * 127.5, (n.y + 1) * 127.5, (n.z + 1) * 127.5, 255], i);
      }
      g.putImageData(img, 0, 0);
    });
    t.colorSpace = THREE.NoColorSpace;
    return t;
  })();
  const water = new Water(new THREE.PlaneGeometry(1600, 1600), {
    textureWidth: 256, textureHeight: 256, waterNormals,
    distortionScale: .45, fog: true,
  });
  water.rotation.x = -Math.PI / 2;
  water.material.uniforms.size.value = 13;
  water.material.fragmentShader = water.material.fragmentShader.replace('float rf0 = 0.3;', 'float rf0 = 0.06;')
    .replace('max( 0.0, dot( surfaceNormal, eyeDirection ) ) * waterColor', '( 0.45 + 0.55 * max( 0.0, dot( surfaceNormal, eyeDirection ) ) ) * waterColor');  // less like a mirror
  scene.add(water);

  /* ---------- quay on the right, land behind ---------- */
  function bank(x0, x1, z0, z1) {
    tbox(x1 - x0, 4, z1 - z0, T.concrete, (x0 + x1) / 2, -.2, (z0 + z1) / 2, scene, { tile: 4, color: 0xe6e2d6 });
  }
  bank(-90, -10, -75, 40); bank(10, 90, -75, 3); bank(15, 90, 3, 40);
  const tyre = (x, z) => { dummy.position.set(x - .08, .8, z); dummy.rotation.set(0, 0, Math.PI / 2); dummy.scale.setScalar(1.9); dummy.updateMatrix(); (wanted.old_tyre ??= []).push(dummy.matrix.clone()); };
  for (let z = -12; z < 26; z += 3.4) { tyre(-9.4, z); tyre(z < 3 ? 9.8 : 14.8, z); }

  /* ---------- stilt houses (棚屋), after the photo ---------- */
  const glass = mat(0x11191d, { roughness: .15, metalness: .3, envMapIntensity: 1.4 });
  const dark = mat(0x0c0b0a, { roughness: 1, envMapIntensity: .1 });
  const trimWhite = mat(0xcfd2cc, { roughness: .6 });
  const wire = mat(0x22262a, { roughness: .8 });
  const alu = mat(0xa9b0b3, { metalness: .6, roughness: .4 });
  const cloths = [0xe9e6df, 0x2f5fa8, 0xb23a33, 0xe0c14e, 0x3b3f46, 0x7fb0c4, 0xd98a9a].map(c => mat(c, { side: THREE.DoubleSide, roughness: 1 }));
  const tarp = mat(0x1f7a55, { side: THREE.DoubleSide, roughness: .8 }), tarpBlue = mat(0x2a66b0, { side: THREE.DoubleSide, roughness: .8 });
  const railPaint = [0xa8382c, 0xd8b23a, 0xbfd3b4, 0xd9d9d2, 0x7fa6b8].map(c => mat(c, { roughness: .7 }));

  // Everything is built facing +x (the channel), then turned for the right bank.
  function windowAt(g, x, y, z, w, h, facing = 'x') {
    const b = (a, bb, c, m, dx, dy, dz) => facing === 'x' ? box(c, bb, a, m, x + dz, y + dy, z + dx, g) : box(a, bb, c, m, x + dx, y + dy, z + dz, g);
    b(w, h, .06, glass, 0, 0, .02);
    b(w + .12, .07, .12, trimWhite, 0, h / 2, .03); b(w + .12, .07, .16, trimWhite, 0, -h / 2, .04);
    for (const s of [-.5, 0, .5]) b(.055, h, .1, trimWhite, s * w, 0, .03);
    if (rnd() > .5) for (let i = -2; i <= 2; i++) b(.025, h, .025, wire, i * w / 5, 0, .13);   // window bars
  }
  function antenna(g, x, y, z) {
    const h = rnd(3, 1.8);
    rod(V(x, y, z), V(x, y + h, z), .045, alu, g);
    rod(V(x - .7, y + h, z), V(x + .7, y + h, z), .03, alu, g);
    for (let i = -3; i <= 3; i++) rod(V(x + i * .2, y + h, z - .35), V(x + i * .2, y + h, z + .35), .02, alu, g);
  }
  function ladder(g, x, z) {
    const top = V(x - .25, 2.3, z), foot = V(x + .95, -.9, z);
    for (const s of [-.28, .28]) pole(foot.clone().add(V(0, 0, s)), top.clone().add(V(0, .5, s)), .05, g);
    for (let i = 1; i < 9; i++) { const p = foot.clone().lerp(top, i / 9); pole(p.clone().add(V(0, 0, -.34)), p.clone().add(V(0, 0, .34)), .035, g); }
  }
  function stiltHouse(xFront, z, side, L, detail) {
    const g = new THREE.Group();
    g.position.set(xFront, 0, z); g.rotation.y = (side > 0 ? Math.PI : 0) + rnd(.07, -.07);
    scene.add(g); g.updateMatrixWorld(true);
    const Y = rnd(2.45, 2.05), D = 8, ver = rnd(2, 1.2), H = rnd(2.7, 2.3);
    // piles and braces
    for (let pz = -L / 2 + .15; pz <= L / 2; pz += rnd(1, .65)) for (const px of detail ? [-.15, -1.8, -3.6] : [-.15, -2]) {
      const lean = rnd(.16, -.16);
      pole(V(px + lean, -1.2, pz + rnd(.14, -.14)), V(px, Y + .05, pz), rnd(.13, .08), g, pick([0xffffff, 0xd8cfc4, 0xb9ac9e]));
    }
    for (let i = 0; i < (detail ? 4 : 1); i++) { const a = rnd(L / 2, -L / 2); pole(V(-.05, -.2, a), V(-.05, Y, a + rnd(1.6, -1.6)), .055, g); }
    box(.1, 2.6, L, dark, -5, .8, 0, g, false);
    // deck
    tbox(D, .14, L, T.planks, -D / 2, Y, 0, g, { tile: 1.8, turn: true });
    tbox(.12, .24, L + .2, T.planks, 0, Y - .08, 0, g, { tile: 2, color: 0xb8ada0 });
    // ground floor walls
    const wallM = pick([T.tin, T.tin, T.tinNew, T.plaster, T.boards, T.cracked, T.blueBoards]), wc = pick([0xffffff, 0xf2eee6, 0xdfe6ea, 0xd2cfc8]);
    const wx = -ver - 2.6, front = -ver;
    tbox(5.2, H, L - .3, wallM, wx, Y + H / 2, 0, g, { color: wc, dirty: true });
    // dark open doorway and windows on the channel side
    const dz = rnd(L / 4, -L / 4);
    box(.1, 2, 1.15, dark, front + .03, Y + 1.05, dz, g, false);
    tbox(.08, 2.1, .1, T.planks, front + .08, Y + 1.05, dz - .62, g); tbox(.08, 2.1, .1, T.planks, front + .08, Y + 1.05, dz + .62, g);
    for (const s of [-1, 1]) if (Math.abs(dz + s * 1.9) < L / 2 - .7) windowAt(g, front, Y + 1.45, dz + s * 1.9, rnd(1.2, .8), .95);
    windowAt(g, wx + .8, Y + 1.5, (L - .3) / 2, 1.1, .95, 'z');
    // patches of other sheet metal: houses here are mended, not designed
    for (let i = 0; i < 2; i++) tbox(.05, rnd(1.6, .7), rnd(1.5, .7), pick([T.rust, T.tinNew, T.tin, T.boards]), front + .02, Y + rnd(1.7, .8), rnd(L / 2 - .9, -L / 2 + .9), g, { color: 0xddd8d0 });
    // lean-to roof over the veranda
    const cover = rnd() < .22 ? null : pick([T.tin, T.tin, T.rust, T.tinNew]);
    const roofW = ver + 1.1, ry = Y + H + .05;
    const r = cover ? tbox(roofW, .05, L + .2, cover, -ver / 2 + .1, ry - .12, 0, g, { turn: true, color: 0xe4e0da }) : box(roofW, .04, L, pick([tarp, tarpBlue]), -ver / 2 + .1, ry - .12, 0, g);
    r.rotation.z = -.2;
    for (let pz = -L / 2 + .2; pz <= L / 2; pz += (L - .4) / 3) pole(V(-.12, Y, pz), V(-.12, ry - .42, pz), .055, g);
    // main roof or upper floor
    const two = rnd() > .42;
    if (two) {
      const h2 = rnd(2.5, 2.1), l2 = L * rnd(.9, .65), m2 = pick([T.plaster, T.plaster, T.cracked, T.tinNew]);
      tbox(5.5, .18, L, T.concrete, wx, Y + H + .05, 0, g, { color: 0xdedbd2 });
      tbox(4.4, h2, l2, m2, wx - .3, Y + H + h2 / 2 + .1, 0, g, { color: pick([0xffffff, 0xf4f4f0, 0xe3eaec]), dirty: true });
      tbox(5, .16, l2 + .6, T.concrete, wx - .25, Y + H + h2 + .16, 0, g, { color: 0xeae7df });
      for (const s of [-1, 1]) windowAt(g, wx + 1.9, Y + H + 1.35, s * l2 / 4, .95, .9);
      windowAt(g, wx, Y + H + 1.35, l2 / 2, 1, .9, 'z');
      if (detail) put('exterior_aircon_unit', g, wx + 2.15, Y + H + .35, rnd(.4, -.4), .85, Math.PI / 2);
      antenna(g, wx - 1, Y + H + h2 + .2, rnd(1, -1));
    } else {
      const m2 = pick([T.tin, T.rust, T.tin]);
      for (const s of [-1, 1]) { const q = tbox(3, .05, L + .3, m2, wx + s * 1.35, Y + H + .38, 0, g, { turn: true, color: 0xe8e4de }); q.rotation.z = -s * .28; }
      if (rnd() > .4) antenna(g, wx, Y + H + .5, rnd(1.5, -1.5));
    }
    // bamboo poles sticking up above the roofs
    for (let i = 0; i < (detail ? 3 : 1); i++) { const pz = rnd(L / 2, -L / 2); pole(V(.1, rnd(1, -1), pz), V(rnd(.3, -.5), rnd(6.8, 4.5), pz + rnd(.9, -.9)), .045, g, 0xd9c9a4); }
    // railing, laundry and clutter
    const rp = pick(railPaint), rl = L * .5, rz = rnd() > .5 ? L / 4 : -L / 4;
    for (let pz = rz - rl / 2; pz <= rz + rl / 2 + .01; pz += rl / 12) box(.035, .85, .035, rp, -.12, Y + .5, pz, g);
    for (const yy of [.12, .93]) box(.06, .06, rl, rp, -.12, Y + yy, rz, g);
    if (!detail) return;
    rod(V(-.3, Y + 1.95, -L / 2 + .3), V(-.3, Y + 1.95, L / 2 - .3), .02, wire, g);
    for (let i = 0; i < 5; i++) {
      const cw = rnd(.6, .35), ch = rnd(.9, .5), pg = new THREE.PlaneGeometry(cw, ch, 5, 3), pp = pg.attributes.position;
      for (let k = 0; k < pp.count; k++) pp.setZ(k, Math.sin(pp.getX(k) * 14 + i) * .05 * (1 - pp.getY(k)));
      const cl = mesh(pg, pick(cloths), -.3, Y + 1.92 - ch / 2, -rz + rnd(L / 4, -L / 4), g); cl.rotation.y = Math.PI / 2;
    }
    put('plastic_crate_02', g, -.6, Y + .07, rnd(L / 2 - .4, 0)); put('barrel_03', g, -.75, Y + .07, rnd(0, -L / 2 + .5), 1);
    put('potted_plant_04', g, -.4, Y + .07, rnd(L / 2 - .3, -L / 2 + .3), 2.4); put('potted_plant_04', g, -.4, Y + .07, rnd(L / 2 - .3, -L / 2 + .3), 1.9);
    put('wooden_bucket_01', g, -.5, Y + .07, rnd(L / 2 - .3, -L / 2 + .3)); if (rnd() > .5) put('plastic_monobloc_chair_01', g, -.9, Y + .07, rnd(1, -1));
    ladder(g, .05, -rz);
  }
  for (let z = -13; z > -66; z -= 5.6) for (const side of [-1, 1]) stiltHouse(side * rnd(9.5, 8.8), z, side, rnd(5.3, 4.7), z > -32);

  /* ---------- shop buildings: same places, sizes and colours as before ---------- */
  function house(x, z, w, h, d, colour, ry) {
    const g = new THREE.Group(); g.position.set(x, 1.8, z); g.rotation.y = ry; scene.add(g);
    const floors = Math.max(2, Math.round(h / 2.3)), fh = h / floors, zf = d / 2;
    tbox(w, h, d, T.plaster, 0, h / 2, 0, g, { color: colour, tile: 3.2, dirty: true });
    for (const s of [-1, 1]) tbox(.28, h, .12, T.plaster, s * (w / 2 - .14), h / 2, zf + .05, g, { color: 0xe9e4d8, dirty: true });
    tbox(w + .35, .22, d + .35, T.concrete, 0, h + .08, 0, g, { color: 0xf0ece2 });
    for (const [pw, pd, px, pz] of [[w + .3, .14, 0, zf + .08], [w + .3, .14, 0, -zf - .08], [.14, d + .3, w / 2 + .08, 0], [.14, d + .3, -w / 2 - .08, 0]])
      tbox(pw, .6, pd, T.plaster, px, h + .45, pz, g, { color: colour });
    tbox(1.5, 1.3, 1.5, T.concrete, rnd(1, -1), h + .8, -.6, g, { color: 0xe2e6e4 });
    antenna(g, rnd(w / 3, -w / 3), h + .2, .8);
    const bays = Math.round(w / 2);
    for (let f = 0; f < floors; f++) for (let b = 0; b < bays; b++) {
      const bx = (b + .5) * w / bays - w / 2;
      if (f === 0) {                                             // shopfronts: open, or with the shutter down
        const open = rnd() > .4;
        open ? box(w / bays - .5, 1.75, .06, dark, bx, .95, zf + .02, g, false) : tbox(w / bays - .5, 1.75, .06, T.tinNew, bx, .95, zf + .02, g, { turn: true, tile: 1.6, color: 0xc9d2cf });
        if (open) { put('plastic_crate_02', g, bx - .3, .1, zf + .5, 1.3); put(pick(['barrel_03', 'wooden_bucket_01', 'potted_plant_04']), g, bx + .35, .1, zf + .5, 1.1); }
      } else windowAt(g, bx, f * fh + fh * .52, zf, 1.15, fh * .52, 'z');
    }
    for (const s of [-1, 1]) for (let f = 0; f < floors; f++) for (const o of [-d / 4, d / 4]) {   // side windows
      const n = new THREE.Group(); n.rotation.y = s > 0 ? 0 : Math.PI; g.add(n); windowAt(n, w / 2, f * fh + fh * .52, o * s, .95, fh * .45);
    }
    for (let f = 1; f < floors; f++) {
      const y = f * fh;
      tbox(w + .1, .16, .95, T.concrete, 0, y, zf + .47, g, { color: 0xece7dc });
      for (let px = -w / 2 + .03; px <= w / 2; px += .24) box(.03, .75, .03, wire, px, y + .44, zf + .9, g);
      box(w + .1, .055, .055, wire, 0, y + .82, zf + .9, g);
      put('potted_plant_04', g, rnd(w / 2 - .4, -w / 2 + .4), y + .08, zf + .65, 2.2);
      for (let k = 0; k < 2; k++) { const c = mesh(new THREE.PlaneGeometry(rnd(.55, .35), rnd(.75, .5)), pick(cloths), rnd(w / 2 - .5, -w / 2 + .5), y + 1.35, zf + .75, g); c.rotation.y = rnd(.15, -.15); }
    }
    put('exterior_aircon_unit', g, rnd(w / 2 - .9, 0), fh + fh * .72, zf + .22, .75, 0);
    rod(V(w / 2 - .4, 0, zf + .1), V(w / 2 - .4, h, zf + .1), .07, alu, g);                        // drain pipe
    const aw = tbox(w, .05, 1.8, T.tinNew, 0, 2, zf + .85, g, { color: pick([0x3f9a8c, 0xc9503c, 0x4f7fc0]), tile: 1.8 }); aw.rotation.x = .28;
    for (const s of [-1, 1]) rod(V(s * (w / 2 - .1), 1.35, zf), V(s * (w / 2 - .1), 1.8, zf + 1.65), .035, wire, g);
  }
  house(-17, 9, 8, 7.5, 6, '#e0603e', Math.PI / 2.6);
  house(-18, -1, 7, 9, 6, '#f3eee2', Math.PI / 2.4);
  house(-19, -10, 8, 6.5, 6, '#eebb45', Math.PI / 2.4);
  house(-22, 20, 9, 6, 6, '#9acbce', Math.PI / 2.6);
  house(18, -5, 7, 8, 6, '#efbb3a', -Math.PI / 2.5);
  house(19, -14, 8, 6, 6, '#ee9586', -Math.PI / 2.5);
  house(24, 3, 8, 7, 6, '#dd6450', -Math.PI / 2.6);
  house(28, 16, 8, 6, 6, '#f0eada', -Math.PI / 2.4);

  /* ---------- the same street details ---------- */
  const railBlue = mat(0x6fa9c2, { metalness: .3, roughness: .55 });
  function railing(x, z0, z1) {
    for (let z = z0; z <= z1; z += 1.2) rod(V(x, 1.8, z), V(x, 3, z), .08, railBlue, scene);
    for (const y of [2.5, 3]) rod(V(x, y, z0), V(x, y, z1), .07, railBlue, scene);
  }
  railing(-10.2, 4.5, 26); railing(-10.2, -13, -3.5); railing(10.2, -13, -3.5); railing(15.2, 17, 26);
  const silk = mat(0xb5281b, { roughness: .6, emissive: 0x3a0502 }), gold = mat(0xb08a3c, { metalness: .5, roughness: .4 });
  function lanterns(a, b, n) {
    rod(a, b, .025, wire, scene);
    for (let i = 1; i < n; i++) {
      const p = a.clone().lerp(b, i / n), lg = new THREE.SphereGeometry(.3, 24, 12), q = lg.attributes.position;
      for (let k = 0; k < q.count; k++) { const an = Math.atan2(q.getZ(k), q.getX(k)), f = 1 - .07 * Math.abs(Math.sin(an * 6)); q.setXYZ(k, q.getX(k) * f, q.getY(k) * .8, q.getZ(k) * f); }
      lg.computeVertexNormals(); const y = p.y - .38;
      mesh(lg, silk, p.x, y, p.z); for (const s of [-1, 1]) cyl(.12, .12, .06, gold, p.x, y + s * .24, p.z); cyl(.035, .05, .22, gold, p.x, y - .38, p.z);
    }
  }
  for (const x of [-10.6, 10.6]) pole(V(x, 1.8, -12), V(x, 8.8, -12), .07, scene, 0xbfc4c4);
  lanterns(V(-10.6, 8.8, -12), V(10.6, 8.8, -12), 16);
  lanterns(V(-12.5, 5, 3), V(-13.5, 5, 15), 9);
  const dried = mat(0xb79f72, { metalness: .25, roughness: .45 }), paste = mat(0x7d4250, { roughness: .9 });
  for (const z of [14, 16.4]) {
    for (const x of [-15.4, -11.6]) pole(V(x, 1.8, z), V(x, 4, z), .05, scene);
    pole(V(-15.4, 4, z), V(-11.6, 4, z), .04, scene);
    for (let x = -15; x < -11.8; x += .3) {                       // split fish with tails
      const f = mesh(new THREE.SphereGeometry(.13, 10, 8), dried, x, 3.52, z); f.scale.set(.5, 2.8, 1); f.rotation.y = rnd(.8, -.8);
      const tl = mesh(new THREE.ConeGeometry(.1, .2, 6), dried, x, 3.14, z); tl.scale.set(.3, 1, 1);
    }
  }
  for (let i = 0; i < 9; i++) {
    const x = -15 + (i % 3) * 1.5, z = 18.6 + Math.floor(i / 3) * 1.5;
    cyl(.68, .62, .14, mat(0x94734a, { roughness: 1 }), x, 2.0, z, scene, 28); cyl(.6, .6, .04, paste, x, 2.07, z, scene, 28);
  }
  for (let i = 0; i < 14; i++) put(pick(['plastic_crate_02', 'plastic_crate_02', 'barrel_03']), scene, rnd(21, 16.5), 1.8, rnd(34, 19), rnd(1.7, 1.2));
  const skin = mat(0xb98560, { roughness: .7 }), hair = mat(0x17130f, { roughness: .8 }), straw = mat(0xbfa36a, { roughness: 1 });
  function person(x, z, shirt, y = 1.8, parent = scene, sit = false) {
    const g = new THREE.Group(), m = mat(shirt, { roughness: 1 }), trousers = mat(pick([0x2b3340, 0x4a4438, 0x22262a]), { roughness: 1 });
    g.position.set(x, sit ? y - .38 : y, z); g.rotation.y = rnd(6.28); if (sit) g.rotation.y = rnd(.4, -.4); parent.add(g);
    const body = mesh(new THREE.CapsuleGeometry(.17, .36, 6, 14), m, 0, 1.18, 0, g); body.scale.set(1.15, 1, .72);
    for (const s of [-1, 1]) {
      sit ? rod(V(s * .1, .86, 0), V(s * .13, .84, .42), .16, trousers, g) : rod(V(s * .09, .02, rnd(.12, -.12)), V(s * .09, .9, 0), .16, trousers, g);
      const el = V(s * .29, 1.08, .06); rod(V(s * .2, 1.4, 0), el, .1, m, g); rod(el, V(s * .24, .86, .2), .075, skin, g);
    }
    cyl(.05, .06, .12, skin, 0, 1.54, 0, g); const hd = mesh(new THREE.SphereGeometry(.115, 16, 12), skin, 0, 1.69, .01, g); hd.scale.y = 1.2;
    rnd() > .5 ? mesh(new THREE.ConeGeometry(.3, .16, 18), straw, 0, 1.83, 0, g) : mesh(new THREE.SphereGeometry(.125, 14, 10), hair, 0, 1.73, -.02, g);
  }
  [[-11.4, 6, 0xe6e4de], [-12.6, 10.5, 0x3d7a64], [-11, -5, 0xa8443c], [11.3, -4.5, 0x3f638c], [12, -8, 0xc9a548], [17, 18, 0xe9e7e1], [16.4, 21, 0xa3506b]].forEach(p => person(...p));

  function sign(text, bg, fg, w, x, y, z, ry) {
    const tex = canvasTex(512, 192, (g, cw, ch) => {
      g.fillStyle = bg; g.fillRect(0, 0, cw, ch);
      g.fillStyle = fg; g.font = 'bold 120px "PingFang HK", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, cw / 2, ch / 2 + 6);
      for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${pick(['90,60,40', '230,225,215'])},${rnd(.35, .05)})`; g.fillRect(rnd(cw), rnd(ch), rnd(14, 2), rnd(60, 3)); }
    });
    mesh(new THREE.BoxGeometry(w, w * .375, .06), new THREE.MeshStandardMaterial({ map: tex, roughness: .8 }), x, y, z).rotation.y = ry;
  }
  sign('大澳', '#1d5fa8', '#ffffff', 4.2, -12.6, 5.3, 8, Math.PI / 2.6);
  sign('蝦醬鹹魚', '#a3261e', '#f5dfa0', 4.6, -13.4, 5.2, -2, Math.PI / 2.4);
  sign('茶粿', '#e9dbb8', '#7a2116', 3, 13.4, 5, -5, -Math.PI / 2.5);

  /* ---------- hills covered in real bushes ---------- */
  // tree1-4.png are pictures of two real 3D trees (Poly Haven, CC0); thousands stand on the hills
  const bushPics = [1, 2, 3, 4].map(n => { const t = loadTex(`${PH}trees/tree${n}.png`, true); t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t; });
  const spots = bushPics.map(() => []);
  const bush = (x, y, z, s, k = 1) => pick(spots).push([x, y, z, s, k]);
  const bump = (u, v) => Math.sin(u * 3.1 + 1) * Math.cos(v * 2.7) + .5 * Math.sin(u * 7.3 + v * 5.1) + .25 * Math.sin(u * 15 - v * 12);
  [[-125, -190, 95, 44, 2300], [-20, -260, 130, 34, 1500], [105, -200, 110, 58, 2600], [210, -170, 95, 44, 300], [-235, -140, 110, 52, 300], [45, -310, 130, 50, 700]].forEach(([x, z, r, h, n]) => {
    const g = new THREE.SphereGeometry(1, 90, 36, 0, Math.PI * 2, 0, Math.PI / 2), p = g.attributes.position;
    const at = (a, y, b) => { const k = bump(a * 2 + x, b * 2 + z); return V(x + a * r * (1 + k * .06), -1 + Math.pow(y, 1.5) * h * (1 + k * .12), z + b * r * (1 + k * .06)); };
    for (let i = 0; i < p.count; i++) { const q = at(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, q.x, q.y, q.z); }
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 40, uv.getY(i) * 14);
    g.computeVertexNormals(); tint(g, 0x4c5c2a);
    mesh(g, T.grass, 0, 0, 0, scene, false);
    for (let i = 0; i < n; i++) {
      const a = rnd(Math.PI), y = Math.pow(rnd(), .8), c = Math.sqrt(1 - y * y), q = at(Math.cos(a) * c, y, Math.sin(a) * c);
      if (bump(q.x * .05, q.z * .05) < -1.1) continue;                        // leave some grassy clearings
      const s = rnd(12, 7); bush(q.x, q.y - s * .38, q.z, s, rnd(1.25, .75));
    }
  });
  for (let i = 0; i < 420; i++) { const s = rnd() > .5 ? 1 : -1; const k = rnd(8, 5); bush(s * rnd(75, 24), 1.8 - k * .22, rnd(24, -105), k, rnd(1.2, .8)); }
  const trees = [];
  spots.forEach((list, v) => {
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ map: bushPics[v], alphaTest: .4, side: THREE.DoubleSide }), list.length);
    list.forEach(([x, y, z, s, k], i) => {
      dummy.position.set(x, y, z); dummy.rotation.set(0, Math.atan2(camera.position.x - x, camera.position.z - z), 0);
      dummy.scale.set(s * (rnd() > .5 ? 1 : -1) * 1.15, s, 1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
      im.setColorAt(i, c0.setRGB(k * rnd(1.75, 1.25), k * 1.95, k * rnd(1.1, .7)));
    });
    im.frustumCulled = false; scene.add(im); trees.push(im.material);
  });

  /* ---------- the Tai O lifting bridge ---------- */
  const steelPaint = (c) => new THREE.MeshStandardMaterial({ roughness: .55, metalness: .15, map: canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = c; g.fillRect(0, 0, w, h); speckle(g, w, h, 5000, .06);
    for (let i = 0; i < 90; i++) {                             // rust spots with streaks running down
      const x = rnd(w), y = rnd(h), r = rnd(7, 1);
      g.fillStyle = `rgba(112,58,28,${rnd(.75, .25)})`; g.beginPath(); g.ellipse(x, y, r, r * .7, 0, 0, 7); g.fill();
      g.fillStyle = `rgba(112,62,34,${rnd(.28, .08)})`; g.fillRect(x - r * .5, y, r, rnd(90, 15));
    }
  }) });
  const paleBlue = steelPaint('#5fa6c6'), deepBlue = steelPaint('#2f7d9f'), steel = wire;
  const PIVOT = 8.2, LEAF = 8.15, DECK = 2.35;
  const cables = [];
  const leaves = [-1, 1].map(side => {
    // concrete pier with piles, and the tall blue gantry standing on it
    tbox(2.6, 1, 6.4, T.concrete, side * 9.3, 1.55, 0, scene, { tile: 3, color: 0xe8e4da });
    for (const z of [-2.6, 0, 2.6]) for (const x of [8.5, 10]) pole(V(side * x, -1.5, z), V(side * x, 1.2, z), .24, scene, 0xe0dcd2, T.concrete);
    for (const z of [-2.7, 2.7]) {
      box(.62, 7.6, .62, paleBlue, side * 9, 5.85, z);
      box(.95, .35, .95, deepBlue, side * 9, 9.8, z);
      mesh(new THREE.ConeGeometry(.55, .7, 4), deepBlue, side * 9, 10.3, z).rotation.y = Math.PI / 4;
      rod(V(side * 9, 8.2, z), V(side * 12.2, 2, z), .22, paleBlue, scene);
    }
    box(.45, .55, 5.8, paleBlue, side * 9, 9, 0);
    box(.3, .3, 5.8, paleBlue, side * 9, 7.6, 0);
    for (const z of [-1.6, 1.6]) rod(V(side * 9, 7.6, z), V(side * 9, 9, -z), .14, paleBlue, scene);
    tbox(1.6, .3, 4.4, T.concrete, side * 10.6, 2.1, 0, scene, { tile: 3 });

    const pivot = new THREE.Group();
    pivot.position.set(side * PIVOT, DECK, 0);
    scene.add(pivot);
    const dir = -side, mid = dir * LEAF / 2;
    tbox(LEAF, .16, 4, T.planks, mid, 0, 0, pivot, { tile: 1.8, color: 0xe6dfd4 });
    for (const z of [-2.1, 2.1]) {
      box(LEAF, .4, .22, deepBlue, mid, -.1, z, pivot);
      rod(V(0, 1.25, z), V(dir * LEAF, 1.25, z), .15, paleBlue, pivot);
      for (let i = 0; i <= 7; i++) {
        const x = dir * i * LEAF / 7;
        rod(V(x, 0, z), V(x, 1.3, z), .13, paleBlue, pivot);
        if (i < 7) {
          const x1 = dir * (i + 1) * LEAF / 7;
          rod(V(x, .1, z), V(x1, 1.2, z), .06, paleBlue, pivot);
          rod(V(x, 1.2, z), V(x1, .1, z), .06, paleBlue, pivot);
        }
      }
      cables.push({ line: rod(V(0, 0, 0), V(0, 1, 0), .09, steel, scene), from: V(side * 9, 9.5, z * 1.28), end: V(dir * LEAF * .86, .05, z), pivot });
    }
    return { pivot, side };
  });
  leaves.forEach(l => bake(l.pivot));

  /* ---------- boats: open wooden sampans ---------- */
  const paintTex = (top, main, stripe, low) => canvasTex(1024, 256, (g, w, h) => {
    [[top, 0, .1], [main, .1, .62], [stripe, .62, .72], [low, .72, 1]].forEach(([c, a, b]) => { g.fillStyle = c; g.fillRect(0, a * h, w, (b - a) * h + 1); });
    for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${pick(['235,235,225', '40,35,30', '120,90,60'])},${rnd(.3, .04)})`; g.fillRect(rnd(w), rnd(h), rnd(70, 4), rnd(3, .6)); }
    for (let i = 0; i < 50; i++) { g.fillStyle = `rgba(70,60,40,${rnd(.25, .05)})`; g.fillRect(rnd(w), h * rnd(.7, .3), rnd(5, 1), rnd(70, 20)); }
  });
  const hullPaint = {
    blue: paintTex('#9fb9c9', '#1c55b4', '#e6e6dc', '#2c8f93'), navy: paintTex('#c9b27a', '#173f86', '#d8d8cf', '#7d3329'),
    yellow: paintTex('#e8dfc2', '#d9a72a', '#2c63ab', '#2c8f93'), green: paintTex('#d8c98a', '#22694a', '#e0dccb', '#7d3329'), red: paintTex('#d8b25a', '#a8281d', '#e8dcc0', '#24463c'),
  };
  Object.keys(hullPaint).forEach(k => hullPaint[k] = new THREE.MeshStandardMaterial({ map: hullPaint[k], roughness: .5, side: THREE.DoubleSide }));
  function sampan(paint, len, beam, h, parent) {
    const N = 30, half = (t) => beam / 2 * (t < .45 ? .8 + .2 * Math.sin(t / .9 * Math.PI) : Math.max(.03, 1 - Math.pow((t - .45) / .55, 2.3)));
    const rim = (t) => h * (1 + .6 * Math.pow(t, 3)), keel = (t) => -.28 + h * .75 * Math.pow(t, 5);
    // cross-section from rim to keel: [share of half-width, share of height]
    const ring = [[1, 1], [.99, .88], [.95, .55], [.86, .22], [.6, .04], [0, 0]], sec = [...ring, ...ring.slice(0, -1).reverse().map(([a, b]) => [-a, b])];
    const surf = (k, lift, m) => {
      const pos = [], uv = [], idx = [], W = sec.length;
      for (let i = 0; i <= N; i++) { const t = i / N; for (const [a, b] of sec) { pos.push(a * half(t) * k, Math.max(keel(t) + (rim(t) - keel(t)) * b, lift), (t - .5) * len * (k < 1 ? .985 : 1)); uv.push(t * 2, b); } }
      for (let i = 0; i < N; i++) for (let j = 0; j < W - 1; j++) { const q = i * W + j; idx.push(q, q + 1, q + W, q + 1, q + W + 1, q + W); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      return mesh(m === T.planks ? tint(g, 0xcdbfa8) : g, m, 0, 0, 0, parent);
    };
    surf(1, -9, paint); surf(.93, .16, T.planks);
    for (const s of [-1, 1]) for (let i = 0; i < N; i++) {                      // wooden rail round the top
      const a = i / N, b = (i + 1) / N; pole(V(s * half(a) * .97, rim(a) + .02, (a - .5) * len), V(s * half(b) * .97, rim(b) + .02, (b - .5) * len), .055, parent, 0xd8c8ac);
    }
    tbox(half(0) * 2, h + .2, .08, T.planks, 0, h / 2, -len / 2, parent);
    for (const t of [.2, .45, .7]) tbox(half(t) * 1.85, .07, .42, T.planks, 0, rim(t) * .74, (t - .5) * len, parent, { turn: true });
    return { half, rim };
  }
  const engineMat = [0x24282b, 0x9aa1a3, 0x1f2b3d].map(c => mat(c, { roughness: .35, metalness: .3 }));
  function outboard(parent, z, up) {
    const g = new THREE.Group(); g.position.set(0, .85, z); g.rotation.x = up ? -.95 : 0; parent.add(g);
    const m = pick(engineMat);
    const cowl = mesh(new THREE.CapsuleGeometry(.24, .3, 5, 12), m, 0, .32, -.1, g); cowl.scale.set(.85, 1, 1.15);
    box(.16, 1.1, .22, m, 0, -.4, -.12, g); box(.04, .3, .42, m, 0, -.95, -.2, g); rod(V(0, .25, .1), V(0, .35, .75), .06, wire, g);
  }
  const netMat = [0x1d6b58, 0x23282b, 0x2f7f9b].map(c => mat(c, { roughness: 1, flatShading: true }));
  function heap(parent, x, y, z, s) {
    const g = new THREE.IcosahedronGeometry(s, 4), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = .8 + .25 * Math.sin(p.getX(i) * 19 + p.getZ(i) * 13) * Math.cos(p.getY(i) * 17 + p.getX(i) * 7); p.setXYZ(i, p.getX(i) * k * 1.3, p.getY(i) * k * .5, p.getZ(i) * k); }
    g.computeVertexNormals(); mesh(g, pick(netMat), x, y, z, parent);
  }
  function coveredBoat(parent, paint, len, cloth) {
    const beam = len * .34, k = len / 8.8, { half, rim } = sampan(hullPaint[paint], len, beam, 1 * k ** .5, parent);
    for (const t of [.12, .34, .56]) for (const s of [-1, 1]) pole(V(s * half(t) * .88, .4, (t - .5) * len), V(s * half(t) * .8, 2.75 * k ** .5, (t - .5) * len), .045, parent);
    const R = 2.1 * k, cg = new THREE.CylinderGeometry(R, R, 4.9 * k, 16, 10, true, -.66, 1.32), cp = cg.attributes.position;
    for (let i = 0; i < cp.count; i++) cp.setZ(i, cp.getZ(i) - .07 * Math.abs(Math.sin(cp.getY(i) * 2)));   // cloth sags between poles
    cg.computeVertexNormals(); cg.rotateX(-Math.PI / 2);
    mesh(cg, cloth, 0, 2.85 * k ** .5 - R * .9, -1.45 * k, parent);
    outboard(parent, -len / 2 - .15, false);
    for (const s of [-1, 1]) for (const t of [.25, .5]) { const o = mesh(new THREE.TorusGeometry(.24, .09, 10, 18), wire, s * (half(t) + .06), .6 * k, (t - .5) * len, parent); o.rotation.y = Math.PI / 2; }
    for (const t of [.2, .36, .5]) person(0, (t - .5) * len, pick([0xe6e4de, 0xa8443c, 0x3f638c, 0xc9a548]), .55 * k - .05, parent, true);
  }
  const canopy = mat(0x2e8f96, { side: THREE.DoubleSide, roughness: .85 }), canopyPale = mat(0xd8d4c6, { side: THREE.DoubleSide, roughness: .9 });
  [[-7.4, -20, 'navy'], [7.6, -31, 'green'], [-7.2, -44, 'red']].forEach(([x, z, c]) => {          // same three moored boats
    const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rnd(.12, -.12); scene.add(g); coveredBoat(g, c, 5.8, canopyPale);
  });
  placeAll();

  /* ---------- unloading hoist ---------- */
  const HOIST_Z = 9;   // beside the dock in ships.js. Was 12.5 in the mock-up, where the cargo pile was out of the picture
  for (const x of [16, 18.5]) rod(V(x, 1.9, HOIST_Z), V(17.2, 9, HOIST_Z), .3, deepBlue, scene);
  rod(V(10.5, 8.6, HOIST_Z), V(20, 9.2, HOIST_Z), .3, paleBlue, scene);
  const trolley = box(.6, .35, .6, deepBlue, 15, 8.93, HOIST_Z);
  const hoistCable = box(.05, 1, .05, steel, 15, 7.72, HOIST_Z);
  bake(scene, [water, trolley, hoistCable, ...leaves.map(l => l.pivot), ...cables.map(c => c.line)]);   // everything so far stands still

  /* ---------- birds ---------- */
  const white = new THREE.MeshBasicMaterial({ color: 0xfbf8f0, side: THREE.DoubleSide });
  const wingGeo = new THREE.BufferGeometry().setFromPoints([V(0, 0, .18), V(1.1, 0, -.15), V(0, 0, -.18)]);
  const gulls = Array.from({ length: 7 }, (_, i) => {
    const g = new THREE.Group();
    const a = new THREE.Mesh(wingGeo, white), b = new THREE.Mesh(wingGeo, white);
    b.scale.x = -1; g.add(a, b); scene.add(g);
    return { g, a, b, r: rnd(20, 7), y: rnd(17, 11), p: i * 1.7, sp: rnd(.35, .18) };
  });

  /* ---------- ships and cargo (task 13) ---------- */
  const goods = [mat(0xb9bcb4, { metalness: .5, roughness: .3 }), mat(0xc9683a, { roughness: .5 }), mat(0x8c9a94, { metalness: .4, roughness: .35 })];
  // one basket of fish: the basket's own parts, and 14 fish joined into one piece
  const basketSize = models.wicker_basket_02[0].size, bk = 1.05 / Math.max(basketSize.x, basketSize.z);
  const basketParts = models.wicker_basket_02[0].parts.map(({ geo, m }) => ({ geo: geo.clone().scale(bk, bk, bk).translate(0, -.42, 0), m }));
  const fishGeo = mergeGeometries(Array.from({ length: 14 }, () => {
    dummy.position.set(rnd(.24, -.24), -.42 + basketSize.y * bk * .62 + rnd(.12), rnd(.2, -.2));
    dummy.rotation.set(rnd(.4, -.4), rnd(6.28), rnd(.4, -.4)); dummy.scale.setScalar(1); dummy.updateMatrix();
    return new THREE.SphereGeometry(.2, 12, 8).scale(1.5, .35, .5).applyMatrix4(dummy.matrix);
  }));
  // small = left out of the water reflection, for speed
  const small = o => { o.layers.set(1); return o; };
  function basket(i, parent, x = 0, y = 0, z = 0) {
    const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g);
    for (const { geo, m } of basketParts) small(mesh(geo, m, 0, 0, 0, g));
    small(mesh(fishGeo, goods[i], 0, 0, 0, g));
    return g;
  }
  const wakeTex = canvasTex(128, 512, (g, w, h) => {
    for (let i = 0; i < 1400; i++) {
      const t = rnd(), spread = 8 + t * 54, x = 64 + (rnd() > .5 ? 1 : -1) * spread * rnd(1, .6);
      g.fillStyle = `rgba(255,255,255,${(1 - t) * rnd(.4, .05)})`; g.beginPath(); g.arc(x, t * h, rnd(2.6, .6), 0, 7); g.fill();
    }
  });
  function makeShip(paint) {
    const root = new THREE.Group(), body = new THREE.Group(); scene.add(root); root.add(body);
    coveredBoat(body, paint, 8.8, canopy);
    pole(V(0, .5, 1), V(0, 5.4, .9), .05, body);
    bake(body);
    const cargo = [[-.52, 1.5], [.52, 1.5], [0, 2.55]].map(([x, z], i) => basket(i, body, x, .66, z));
    const flag = mesh(new THREE.PlaneGeometry(1, .62, 8, 1).translate(.5, 0, 0), mat(0xb3261e, { side: THREE.DoubleSide, roughness: 1 }), 0, 5, .9, body);
    const wake = mesh(new THREE.PlaneGeometry(6, 15), new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, depthWrite: false }), 0, .05, -11, root, false);
    wake.rotation.x = -Math.PI / 2;
    return { root, body, cargo, flag, wake };
  }
  const boats = [makeShip('red'), makeShip('blue')];      // two are enough: one unloads while the next arrives
  const carried = goods.map((_, i) => basket(i, scene));  // the basket on the hoist
  // many copies of one shape, drawn in one go; count = how many show
  function copies(geo, m, n) {
    const im = small(new THREE.InstancedMesh(geo, m, n));
    im.frustumCulled = false; im.castShadow = im.receiveShadow = true; scene.add(im);
    return im;
  }
  const MOST_CARGO = 60;   // room for 20 reps, the most the start screen allows
  const pileFish = copies(fishGeo, mat(0xffffff, { metalness: .4, roughness: .4 }), MOST_CARGO);
  for (let i = 0; i < MOST_CARGO; i++) pileFish.setColorAt(i, goods[i % 3].color);
  const pile = [...basketParts.map(({ geo, m }) => copies(geo, m, MOST_CARGO)), pileFish];
  const splash = copies(new THREE.SphereGeometry(.3, 10, 8), mat(0xffffff, { roughness: 1 }), 56);
  splash.castShadow = false;

  /* ---------- the light: afternoon (0) to evening (1) ---------- */
  const sky = canvasTex(8, 512, () => {}), skyPen = sky.image.getContext('2d');
  sky.generateMipmaps = false; sky.minFilter = THREE.LinearFilter;
  scene.background = sky;
  glass.emissive.set(0xffa040);   // lamps behind the windows
  for (const m of [paleBlue, deepBlue]) { m.emissive.set(0xa9cfe0); }   // keeps the bridge pale in the evening (user, 27 Dec)
  const day = new THREE.Color(), night = new THREE.Color();
  function evening(k) {
    const n = name => THREE.MathUtils.lerp(AFTERNOON[name], EVENING[name], k);
    const blend = (a, b) => day.set(a).lerp(night.set(b), k), c = name => blend(AFTERNOON[name], EVENING[name]);
    sun.color.copy(c('sun')); sun.intensity = n('sunPower');
    sun.position.set(...AFTERNOON.sunAt).lerp(V(...EVENING.sunAt), k).normalize();
    const { sunDirection, sunColor, waterColor } = water.material.uniforms;
    sunDirection.value.copy(sun.position); sunColor.value.copy(sun.color); waterColor.value.copy(c('water'));
    sun.position.multiplyScalar(90);
    around.color.copy(c('above')); around.groundColor.copy(c('below')); around.intensity = n('around');
    scene.environmentIntensity = n('reflections'); renderer.toneMappingExposure = n('exposure');
    scene.fog.color.copy(c('fog')); scene.fog.far = n('fogFar');
    glass.emissiveIntensity = n('windows');
    silk.emissive.copy(c('lantern')); silk.emissiveIntensity = n('lanternPower');
    for (const m of trees) m.color.copy(c('trees'));
    for (const m of [paleBlue, deepBlue]) m.emissiveIntensity = n('bridge');
    const paint = skyPen.createLinearGradient(0, 0, 0, 512);
    AFTERNOON.sky.forEach(([at, colour], i) => {
      const [later, dusk] = EVENING.sky[i];
      paint.addColorStop(THREE.MathUtils.lerp(at, later, k), `#${blend(colour, dusk).getHexString()}`);
    });
    skyPen.fillStyle = paint; skyPen.fillRect(0, 0, 8, 512); sky.needsUpdate = true;
  }
  evening(0);

  await Promise.all(waiting);   // wait until every picture is here
  return { renderer, scene, camera, resize, evening, water, leaves, cables, gulls, setRod,
    shipParts: { boats, carried, trolley, hoistCable, pile, splash, setRod } };
}
