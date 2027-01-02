'use strict';
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const cfg = Object.assign({ q: 'SMOOTH', fps: 60, show: false, sens: 1, scope: 1, sniper: 1, sfx: 1, music: 0.5, low: false, weather: 'random', diff: 1 }, JSON.parse(localStorage.getItem('bi-cfg') || '{}'));
if (localStorage.getItem('bi-cfg') === null && navigator.deviceMemory && navigator.deviceMemory <= 1) cfg.low = true;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- Audio ---------- */
let ac;
const voicePack = {};
for (const k of ['behind', 'headshot', 'rush', 'revive', 'bomb', 'tea', 'double', 'triple', 'booyah', 'airdrop']) {
  const a = voicePack[k] = new Audio();
  a.preload = 'auto';
  a.onerror = () => {};
  a.src = k + '.mp3';
}
let voiceNow = null, headVoiceAt = 0;
let muted = localStorage.getItem('bi-mute') === '1', master = null;
function bus() {
  if (!master) master = ac.createGain(), master.gain.value = muted ? 0 : 1, master.connect(ac.destination);
  return master;
}
const voiceBuffers = {};
function loadVoices() {
  for (const k in voicePack) if (!(k in voiceBuffers)) {
    voiceBuffers[k] = null;
    fetch(k + '.mp3').then(r => { if (!r.ok) throw r.status; return r.arrayBuffer(); })
      .then(data => new Promise((ok, no) => ac.decodeAudioData(data, ok, no)))
      .then(buffer => { voiceBuffers[k] = buffer; })
      .catch(() => {}); // missing file: stays silent, no retry on every tap
  }
}
['pointerdown', 'touchend', 'click'].forEach(e => addEventListener(e, () => { sound(); if (ac.state !== 'running') ac.resume(); loadVoices(); }, true));
function playVoice(name) {
  if (muted || !+cfg.sfx || !voicePack[name]) return;
  try { voiceNow && (voiceNow.stop ? voiceNow.stop() : voiceNow.pause()); } catch (e) {} // one voice line at a time
  if (ac && voiceBuffers[name]) {
    voiceNow = null;
    const src = ac.createBufferSource(), gain = ac.createGain();
    src.buffer = voiceBuffers[name];
    gain.gain.value = Math.min(1, cfg.sfx);
    src.connect(gain);
    gain.connect(bus());
    voiceNow = src;
    return src.start();
  }
  const v = voicePack[name].cloneNode();
  v.volume = Math.min(1, cfg.sfx);
  voiceNow = v;
  v.play().catch(() => {});
}
function beep(from, to, dur, type = 'sawtooth', vol = 0.1, level = cfg.sfx) {
  if (!ac || !+level) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol * level, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g);
  g.connect(bus());
  o.start();
  o.stop(t + dur);
}

/* ---------- Scene ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, stencil: false, precision: cfg.low ? 'mediump' : 'highp', powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.max(1, Math.min(devicePixelRatio, 1.5)));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ecbff);
scene.fog = new THREE.FogExp2(0x9fc2e4, 0.0018);
const camera = new THREE.PerspectiveCamera(65, 1, 0.2, 600);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
const hemi = new THREE.HemisphereLight(0xbfdcff, 0x6b5a3a, 0.55);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffd59a, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.04;
Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 18, bottom: -18, far: 150 });
scene.add(sun, sun.target);

const mats = {};
const mat = c => mats[c] || (mats[c] = cfg.low ? new THREE.MeshLambertMaterial({ color: c }) : new THREE.MeshStandardMaterial({ color: c, roughness: 0.75 }));
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
function canvasTex(size, base, draw, repeat = 1, color = true) {
  if (cfg.low) size = Math.max(128, size >> 1);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  x.fillStyle = base;
  x.fillRect(0, 0, size, size);
  draw(x, size);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = cfg.low ? 4 : renderer.capabilities.getMaxAnisotropy();
  return t;
}
function speckle(x, size, n, colors, w = 3, h = 3) {
  for (let i = 0; i < n; i++) {
    x.fillStyle = colors[i % colors.length];
    x.fillRect(rand(0, size), rand(0, size), w, h);
  }
}
const grain = canvasTex(256, '#ddd', (x, n) => speckle(x, n, 5000, ['#fff', '#aaa']), 4, false);
function pbr(base, draw, repeat = 1, roughness = 0.9, size = 512) {
  const map = canvasTex(size, base, draw, repeat);
  if (cfg.low) return new THREE.MeshLambertMaterial({ map });
  const bumpMap = map.clone();
  bumpMap.colorSpace = THREE.NoColorSpace;
  return new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 1.5, roughnessMap: grain, roughness });
}
const noisy = colors => (x, n) => speckle(x, n, 9000, colors);
const bricks = (x, n) => {
  speckle(x, n, 5000, ['#0002', '#fff3']);
  x.fillStyle = '#0004';
  for (let r = 0; r < 16; r++) {
    x.fillRect(0, r * 32, n, 3);
    for (let i = r % 2 * 32; i < n; i += 64) x.fillRect(i, r * 32, 3, 32);
  }
};
const planks = (x, n) => {
  speckle(x, n, 2500, ['#0003', '#fc82'], 2, 22);
  x.fillStyle = '#0007';
  for (let i = 0; i < n; i += 64) x.fillRect(i, 0, 4, n);
  x.lineWidth = 18;
  x.strokeStyle = '#0004';
  x.strokeRect(0, 0, n, n);
};
const tiles = (x, n) => {
  speckle(x, n, 3000, ['#0002', '#fff2']);
  x.strokeStyle = '#0006';
  x.lineWidth = 4;
  for (let i = 0; i < n; i += 64) for (let j = 0; j < n; j += 64) x.strokeRect(i, j, 64, 64);
};
const grassMat = pbr('#58852f', (x, n) => {
  speckle(x, n, 25, ['#8a6c4166'], 90, 60);
  speckle(x, n, 14000, ['#3f6b22', '#76a63c', '#8fb54a', '#4d7a29'], 2, 9);
}, 60, 1, 1024);
grassMat.vertexColors = true;
mats[0xd9c48a] = pbr('#d8bd83', noisy(['#c4a56b', '#ecd7a4']), 40, 1);
mats[0xe8d8b8] = pbr('#d9c7a2', bricks);
mats[0xc9d6df] = pbr('#b8c2c8', noisy(['#98a2a8', '#d5dde0']));
mats[0xd9a58b] = pbr('#a9573d', bricks);
mats[0x9c3b2e] = pbr('#8e3428', bricks, 2, 0.6);
mats[0x6b4226] = pbr('#6b4226', planks);
mats[0xb8863b] = pbr('#a87932', planks);
mats[0x9a7b52] = pbr('#8d6d45', planks, 8);
mats[0x8d6e53] = pbr('#9a8a78', tiles, 2, 0.5);
mats[0x9a9a92] = pbr('#9a9a92', tiles, 6);
const hiGfx = !cfg.low && cfg.q !== 'SMOOTH', glossMats = {};
const helmetMat = c => hiGfx ? glossMats[c] || (glossMats[c] = new THREE.MeshPhysicalMaterial({ color: c, metalness: 0.45, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.12 })) : mat(c);
if (!cfg.low) {
  const paint = c => new (hiGfx ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial)({ color: c, metalness: 0.65, roughness: 0.3, bumpMap: grain, bumpScale: 0.2, clearcoat: 1, clearcoatRoughness: 0.15 });
  mats[0x56633a] = paint(0x56633a);
  mats[0x1b7a3a] = paint(0x1b7a3a);
  mats[0xdadada] = pbr('#cfcfcf', noisy(['#b8b8b8', '#e6e6e6']), 2, 0.8);
}
mats[0x3f5f8a] = new THREE.MeshStandardMaterial({ color: 0x3f5f8a, metalness: 0.7, roughness: 0.35 });
for (const c of [0x111111, 0x2a2d33]) mats[c] = new THREE.MeshStandardMaterial({ color: c, metalness: 0.8, roughness: 0.25 });
mats[0x9fd8ff] = new THREE.MeshStandardMaterial({ color: 0x5d93b5, metalness: 0.9, roughness: 0.08, transparent: true, opacity: 0.8 });
mats[0x8fe3ff] = new THREE.MeshStandardMaterial({ color: 0x8fe3ff, emissive: 0x1ab8ff, emissiveIntensity: 0.8, transparent: true, opacity: 0.6 });
mats[0xffb300] = new THREE.MeshStandardMaterial({ color: 0xffb300, side: THREE.DoubleSide });
const waves = canvasTex(512, '#808080', (x, n) => {
  for (let i = 0; i < 500; i++) {
    x.strokeStyle = i % 2 ? '#fff6' : '#0005';
    x.lineWidth = rand(2, 6);
    x.beginPath();
    x.arc(rand(0, n), rand(0, n), rand(10, 40), 3.6, 5.8);
    x.stroke();
  }
}, 60, false);
mats[0x1769aa] = new THREE.MeshStandardMaterial({ color: 0x11679a, metalness: 0.4, roughness: 0.18, bumpMap: waves, bumpScale: 6 });
const roadMats = [];
function roadMat(u, v) {
  const m = pbr('#34373b', noisy(['#222428', '#55585c', '#44474b']), 1, 0.85);
  m.map.repeat.set(u, v);
  roadMats.push(m);
  return m;
}
function mesh(geo, color, x, y, z, parent = scene, shadow = true) {
  const m = new THREE.Mesh(geo, typeof color === 'number' ? mat(color) : color);
  m.position.set(x, y, z);
  m.castShadow = shadow;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}
function box(w, h, d, color, x, y, z, parent, shadow) {
  const m = mesh(boxGeo, color, x, y, z, parent, shadow);
  m.scale.set(w, h, d);
  return m;
}

/* ---------- World ---------- */
const solids = [], walls = [], homes = [];
function tacticalBox(w, h, d, base, x, z, crate) {
  const skin = pbr(base, (c, n) => {
    if (crate) {
      c.fillStyle = '#0006';
      for (let i = 0; i <= n; i += n / 5) c.fillRect(0, i - 2, n, 4);
      c.strokeStyle = '#5a3a18'; c.lineWidth = 18;
      c.strokeRect(9, 9, n - 18, n - 18);
      c.beginPath(); c.moveTo(12, 12); c.lineTo(n - 12, n - 12); c.stroke();
    } else {
      for (let i = 0; i < n; i += n / 14) {
        c.fillStyle = '#fff3'; c.fillRect(i, 0, 5, n);
        c.fillStyle = '#0006'; c.fillRect(i + 9, 0, 6, n);
      }
      c.fillStyle = '#0007'; c.fillRect(0, 0, n, 14); c.fillRect(0, n - 18, n, 18);
    }
    speckle(c, n, 500, ['#0003', '#6b3a1a55', '#fff2'], 3, 5);
  }, 1, 0.6, 256);
  const m = solid(w, h, d, skin, x, h / 2, z);
  m.geometry = boxGeo;
  m.scale.set(w, h, d);
  const edge = crate ? 0xd9ac62 : 0xb8c7d6;
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) box(0.14, h, 0.14, edge, x + a * w / 2, h / 2, z + b * d / 2);
    box(w + 0.14, 0.12, 0.14, edge, x, h - 0.02, z + a * d / 2);
    box(0.14, 0.12, d, edge, x + a * w / 2, h - 0.02, z);
  }
  const soft = canvasTex(64, '#000', (c, n) => {
    c.shadowColor = c.fillStyle = '#fff';
    c.shadowBlur = 12;
    c.fillRect(n * 0.2, n * 0.2, n * 0.6, n * 0.6);
  }, 1);
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.45, d * 1.6),
    new THREE.MeshBasicMaterial({ color: 0x000000, alphaMap: soft, transparent: true, opacity: 0.6, depthWrite: false }));
  shade.rotation.x = -Math.PI / 2;
  shade.position.set(x, 0.02, z);
  shade.raycast = () => {};
  scene.add(shade);
}
function solid(w, h, d, color, x, y, z) {
  const m = box(w, h, d, color, x, y, z);
  if (hiGfx && !m.material.transparent && Math.min(w, h, d) > 0.25) m.geometry = roundedBox(w, h, d), m.scale.set(1, 1, 1);
  solids.push(m);
  walls.push({ x, z, w: w / 2, d: d / 2, m, y0: y - h / 2, y1: y + h / 2 });
  return m;
}
function roundedBox(w, h, d) {
  const cache = roundedBox.cache || (roundedBox.cache = {}), key = w + ',' + h + ',' + d;
  if (cache[key]) return cache[key];
  const b = 0.09, x = w / 2 - b, y = h / 2 - b, s = new THREE.Shape();
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelThickness: b, bevelSize: b, bevelSegments: 1 }).translate(0, 0, b - d / 2);
  // box-style UVs so textures keep the same scale
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) uv.setXY(i, p.getZ(i) / d + 0.5, p.getY(i) / h + 0.5);
    else if (ay >= az) uv.setXY(i, p.getX(i) / w + 0.5, p.getZ(i) / d + 0.5);
    else uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  }
  return cache[key] = geo;
}
function ground(radius, y, color) {
  const geo = new THREE.CircleGeometry(radius, 64);
  const m = mesh(geo, color, 0, y, 0, scene, false);
  m.rotation.x = -Math.PI / 2;
  return m;
}
ground(600, -0.6, 0x1769aa);
ground(182, -0.05, 0xd9c48a);
const grass = new THREE.PlaneGeometry(340, 340, 60, 60).toNonIndexed();
const colors = [], shades = [0xffffff, 0xd6e8c4, 0xfff0c8, 0xc4dcb4].map(c => new THREE.Color(c));
for (let i = 0; i < grass.attributes.position.count; i += 3) {
  const c = shades[Math.floor(rand(0, 4))];
  for (let j = 0; j < 3; j++) colors.push(c.r, c.g, c.b);
}
grass.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
const gp = grass.attributes.position;
for (let i = 0; i < gp.count; i++) {
  const k = Math.min(1, 170 / Math.hypot(gp.getX(i), gp.getY(i)));
  gp.setXY(i, gp.getX(i) * k, gp.getY(i) * k);
}
mesh(grass, grassMat, 0, 0, 0, scene, false).rotation.x = -Math.PI / 2;
box(320, 0.06, 6, roadMat(52, 1), 0, 0.02, 0, scene, false);
box(6, 0.08, 320, roadMat(1, 52), 0, 0.02, 0, scene, false);
for (const side of [-3.8, 3.8]) for (const half of [-82, 82]) {
  box(152, 0.12, 1.4, 0x9a9a92, half, 0.03, side, scene, false);
  box(1.4, 0.12, 152, 0x9a9a92, side, 0.03, half, scene, false);
}
for (let i = -155; i < 160; i += 8) {
  box(3, 0.1, 0.2, 0xf4d35e, i, 0.03, 0, scene, false);
  box(0.2, 0.12, 3, 0xf4d35e, 0, 0.03, i, scene, false);
}
const canopies = [];
const roofGeo = new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4);
function house(x, z, floors, color) {
  homes.push({ x, z });
  const h = floors * 3.2;
  solid(10, h, 0.4, color, x, h / 2, z - 4);
  solid(0.4, h, 8, color, x - 5, h / 2, z);
  solid(0.4, h, 8, color, x + 5, h / 2, z);
  solid(3.8, h, 0.4, color, x - 3.1, h / 2, z + 4);
  solid(3.8, h, 0.4, color, x + 3.1, h / 2, z + 4);
  solids.push(box(2.4, h - 2.5, 0.4, color, x, (h + 2.5) / 2, z + 4)); // above door
  box(1.2, 2.5, 0.1, 0x6b4226, x - 1.8, 1.25, z + 4.3);
  for (let f = 0; f < floors; f++) for (const s of [-1, 1]) {
    box(1.6, 1.2, 0.5, 0x9fd8ff, x + s * 3.1, 1.8 + f * 3.2, z + 4);
    box(0.5, 1.2, 1.6, 0x9fd8ff, x + s * 5, 1.8 + f * 3.2, z);
  }
  if (floors > 1) solids.push(box(9.6, 0.2, 7.6, 0x8d6e53, x, 3.2, z));
  const roof = mesh(roofGeo, 0x9c3b2e, x, h + 1.2, z);
  roof.scale.set(7.6, 2.4, 6.4);
  solids.push(roof);
  solid(1.2, 1.2, 1.2, 0xb8863b, x - 3.8, 0.6, z - 2.8);
  solid(3, 0.8, 1.4, 0x3f5f8a, x + 3, 0.4, z - 3);
  box(1.6, 0.9, 1, 0x7a5230, x + 3.5, 0.45, z);
}
[[-35, -30, 2], [32, -38, 1], [42, 28, 2], [-28, 40, 1], [-60, 8, 1], [15, 62, 2], [18, -15, 1], [-80, -35, 2], [-45, -90, 1], [-92, -80, 2], [110, 40, 1], [90, 115, 2], [-110, 45, 1], [-40, 120, 2], [40, -110, 1], [130, -25, 2]]
  .forEach(([x, z, f], i) => house(x, z, f, [0xe8d8b8, 0xc9d6df, 0xd9a58b][i % 3]));
const floors = [], ramps = [];
function groundAt(s) {
  let g = 0;
  for (const [x0, x1, z0, z1, y] of floors) if (s.x > x0 && s.x < x1 && s.z > z0 && s.z < z1 && y <= s.y + 0.7) g = Math.max(g, y);
  for (const [x, za, zb, y] of ramps) {
    const t = (s.z - za) / (zb - za), h = y + 3.5 * t;
    if (Math.abs(s.x - x) < 1.4 && t >= 0 && t <= 1 && h <= s.y + 0.7) g = Math.max(g, h);
  }
  return g;
}
const block = (w, h, d, c, x, y, z) => solids.push(box(w, h, d, c, x, y, z));
function mansion(x, z) {
  homes.push({ x, z, p: 10 });
  solid(16, 3.5, 0.4, 0xd9a58b, x, 1.75, z - 7);
  for (const k of [-1, 1]) {
    solid(0.4, 3.5, 14, 0xd9a58b, x + k * 8, 1.75, z);
    solid(6, 3.5, 0.4, 0xd9a58b, x + k * 5, 1.75, z + 7);
    solid(0.6, 3.5, 0.6, 0xe8d8b8, x, 5.25, z + k * 7);
    for (const j of [-1, 1]) solid(0.6, 3.5, 0.6, 0xe8d8b8, x + k * 7.8, 5.25, z + j * 6.8);
  }
  block(4, 0.8, 0.4, 0xd9a58b, x, 3, z + 7);
  for (const [w, d, dx, dz] of [[16, 0.4, 0, -7], [16, 0.4, 0, 7], [0.4, 14, -8, 0], [0.4, 14, 8, 0]]) {
    solid(w, 1, d, 0xe8d8b8, x + dx, 4, z + dz);
    block(w, 0.6, d, 0xe8d8b8, x + dx, 6.7, z + dz);
    solid(w, 1, d, 0xc9d6df, x + dx, 7.5, z + dz);
  }
  const slab = (x0, x1, z0, z1, y) => {
    floors.push([x + x0, x + x1, z + z0, z + z1, y]);
    block(x1 - x0, 0.2, z1 - z0, 0x8d6e53, x + (x0 + x1) / 2, y - 0.1, z + (z0 + z1) / 2);
  };
  slab(-8, 5, -7, 7, 3.5); slab(5, 8, 3, 7, 3.5); slab(5, 8, -7, -5, 3.5); slab(-3, 3, 7, 9, 3.5);
  slab(-5, 8, -7, 7, 7); slab(-8, -5, -7, -5, 7); slab(-8, -5, 3, 7, 7);
  for (const [dx, a, b, y] of [[6.5, -5, 3, 0], [-6.5, 3, -5, 3.5]]) {
    ramps.push([x + dx, z + a, z + b, y]);
    for (let i = 0; i < 10; i++) box(2.6, 0.3, 0.8, 0xb8863b, x + dx, y + (i + 0.5) * 0.35, z + a + (i + 0.5) * (b - a) / 10);
  }
}
mansion(-40, -55);
mansion(55, 48);
mansion(-75, 100);
// Clock tower
solid(8, 24, 8, 0xd9a58b, -62, 12, -62);
mesh(roofGeo, 0x9c3b2e, -62, 27, -62).scale.set(7, 6, 7);
for (const k of [-4.1, 4.1]) mesh(new THREE.CircleGeometry(2.2, 24), 0xffffff, -62, 19, -62 + k).rotation.y = k > 0 ? 0 : Math.PI;
// Military warehouse and container yard
homes.push({ x: 85, z: -70, p: 14 });
for (const k of [-1, 1]) {
  solid(0.5, 7, 22, 0xc9d6df, 85 + k * 15, 3.5, -70);
  for (const j of [-1, 1]) solid(11, 7, 0.5, 0xc9d6df, 85 + k * 9.5, 3.5, -70 + j * 11);
  block(8, 2, 0.5, 0xc9d6df, 85, 6, -70 + k * 11);
}
block(31, 0.4, 23, 0x3f5f8a, 85, 7.2, -70);
floors.push([69.5, 100.5, -81.5, -58.5, 7.4]);
[[60, -55], [60, -80], [108, -60], [108, -85], [75, -95], [98, -45]]
  .forEach(([x, z], i) => solid(10, 3, 3.4, [0x9c3030, 0x2f5f9e, 0x4d6b3c][i % 3], x, 1.5, z));
// River and bridges
box(344, 0.04, 14, mats[0x1769aa], 0, 0.07, 75, scene, false);
for (const x of [0, -80]) {
  box(9, 0.1, 16, 0x9a7b52, x, 0.12, 75);
  for (const k of [-4.4, 4.4]) box(0.2, 0.9, 16, 0x6b4226, x + k, 0.6, 75);
}
const trunkGeo = new THREE.CylinderGeometry(0.3, 0.45, 3, 6), leafGeo = new THREE.IcosahedronGeometry(1, 1), rockGeo = new THREE.DodecahedronGeometry(1.3);
for (let i = 0; i < (cfg.low ? 70 : 160); i++) {
  const a = rand(0, 6.3), r = rand(14, 162), x = Math.sin(a) * r, z = Math.cos(a) * r;
  if (Math.abs(x) < 6 || Math.abs(z) < 6 || walls.some(w => Math.hypot(w.x - x, w.z - z) < 9)) continue;
  if (i % 4) {
    solids.push(mesh(trunkGeo, 0x6b4a2b, x, 1.5, z));
    const top = new THREE.Group();
    top.position.set(x, 3, z);
    [[0, 1, 0, 1.8, 0x2f6a2a], [1.1, 0.6, 0.4, 1.2, 0x3f7f30], [-0.9, 1.4, -0.5, 1.3, 0x55913a]]
      .forEach(([a, b, c, r, col], j) => mesh(leafGeo, col, a, b, c, top, !j).scale.setScalar(r));
    scene.add(top);
    canopies.push(top);
    walls.push({ x, z, w: 0.4, d: 0.4 });
  } else {
    solids.push(mesh(rockGeo, 0x7f8387, x, 0.6, z));
    walls.push({ x, z, w: 1, d: 1 });
  }
}
function scatter(geo, color, count, sx, sy) {
  const inst = new THREE.InstancedMesh(geo, mat(color), count), o = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    let x, z;
    do {
      const a = rand(0, 6.3), r = rand(8, 165);
      x = Math.sin(a) * r;
      z = Math.cos(a) * r;
    } while (Math.abs(x) < 5 || Math.abs(z) < 5 || walls.some(w => Math.abs(w.x - x) < w.w + 1 && Math.abs(w.z - z) < w.d + 1));
    const k = rand(0.6, 1.4);
    o.position.set(x, sy * k / 2, z);
    o.scale.set(sx * k, sy * k, sx * k);
    o.rotation.y = rand(0, 3);
    o.updateMatrix();
    inst.setMatrixAt(i, o.matrix);
  }
  inst.receiveShadow = true;
  scene.add(inst);
  return inst;
}
const tufts = scatter(new THREE.ConeGeometry(1, 1, 5), 0x6d9c38, cfg.low ? 600 : 3000, 0.18, 0.55);
scatter(leafGeo, 0x376d2c, cfg.low ? 30 : 110, 0.8, 0.9);
// Spawn island (x = 300) and lobby platform (x = -300)
box(44, 0.5, 44, 0x9a7b52, 300, -0.25, 0);
for (let i = -22; i <= 22; i += 4) for (const s of [-22, 22]) {
  box(0.3, 1.4, 0.3, 0x5b4028, 300 + i, 0.7, s);
  box(0.3, 1.4, 0.3, 0x5b4028, 300 + s, 0.7, i);
}
for (const [x, z] of [[292, -8], [308, 6], [296, 12]]) solid(2.5, 2, 2.5, 0xb8863b, x, 1, z);
mesh(new THREE.CylinderGeometry(3, 3.4, 0.6, 24), 0x2c3440, -300, -0.3, 0);
mesh(new THREE.TorusGeometry(3.05, 0.08, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffb300 }), -300, 0.02, 0).rotation.x = Math.PI / 2;

const world = scene.children.slice();
const plane = new THREE.Group();
box(4, 3.5, 18, 0x66705c, 0, 0, 0, plane);
box(26, 0.3, 4, 0x58614f, 0, 1, 1, plane);
box(10, 0.3, 2.5, 0x58614f, 0, 1, -8, plane);
box(0.3, 4, 2.5, 0x58614f, 0, 3, -8, plane);
box(3, 1.2, 1.5, 0x223344, 0, 0.6, 9, plane);
for (const x of [-8, -4, 4, 8]) box(1.2, 1.2, 2.5, 0x333333, x, 0.6, 2.5, plane);
plane.visible = false;
scene.add(plane);

/* ---------- Soldier ---------- */
const sphere = new THREE.SphereGeometry(1, 12, 9);
const caps = {};
const capsule = (r, l) => caps[r + '_' + l] || (caps[r + '_' + l] = new THREE.CapsuleGeometry(r, l, 4, 10));
const tapers = {};
const taper = (a, b, l) => tapers[a + '_' + b + '_' + l] || (tapers[a + '_' + b + '_' + l] = new THREE.CylinderGeometry(a, b, l, 8));
const dome = new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.6);
const visorGeo = new THREE.CylinderGeometry(0.25, 0.25, 0.11, 20, 1, true, -1, 2);
const visorMat = new THREE.MeshStandardMaterial({ color: 0x66b8d8, metalness: 1, roughness: 0.05, side: THREE.DoubleSide });
const vcMat = cfg.low ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
// Merges meshes that can share a material into one draw call
function bake(meshes, parent, isWorld) {
  const buckets = new Map();
  for (const m of meshes) {
    const a = m.material;
    const plain = (a.isMeshStandardMaterial || a.isMeshLambertMaterial) && !a.map && !a.bumpMap && !a.transparent && !a.metalness && !a.side && !a.emissive.getHex();
    const material = plain && (isWorld || !m.userData.owner) ? vcMat : a;
    const geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    if (isWorld) m.updateWorldMatrix(true, false);
    else m.updateMatrix();
    geo.applyMatrix4(isWorld ? m.matrixWorld : m.matrix);
    if (material === vcMat) {
      const col = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < col.length; i += 3) a.color.toArray(col, i);
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    const cell = isWorld ? Math.floor(m.matrixWorld.elements[12] / 200) + ':' + Math.floor(m.matrixWorld.elements[14] / 200) : '';
    const key = material.uuid + cell + !!m.userData.head + (m.userData.part || '');
    if (!buckets.has(key)) buckets.set(key, { material, data: m.userData, list: [] });
    buckets.get(key).list.push(geo);
    m.removeFromParent();
  }
  for (const { material, data, list } of buckets.values()) {
    const out = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv', 'color']) {
      if (!list[0].attributes[name]) continue;
      const array = new Float32Array(list.reduce((n, g) => n + g.attributes[name].array.length, 0));
      let at = 0;
      for (const g of list) {
        array.set(g.attributes[name].array, at);
        at += g.attributes[name].array.length;
      }
      out.setAttribute(name, new THREE.BufferAttribute(array, list[0].attributes[name].itemSize));
    }
    const merged = mesh(out, material, 0, 0, 0, parent);
    Object.assign(merged.userData, data);
  }
}
const blobGeo = new THREE.CircleGeometry(0.6, 12).rotateX(-Math.PI / 2);
const blobMat = new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.35, depthWrite: false });
const canopyGeo = new THREE.CylinderGeometry(2.4, 2.4, 1.6, 20, 1, true, -0.9, 1.8).rotateX(-Math.PI / 2);
const canopyMat = new THREE.MeshStandardMaterial({ color: 0x56633a, side: THREE.DoubleSide });
const cordMat = new THREE.LineBasicMaterial({ color: 0x1b1b1b });
mats[0x3c4435] = pbr('#48503a', (x, n) => { x.fillStyle = '#20261a'; for (let y = 20; y < n; y += 40) for (let i = 0; i < n; i += 48) x.fillRect(i, y, 40, 14); }, 1, 0.9, 256);
mats[0x394250] = pbr('#4a5040', (x, n) => speckle(x, n, 90, ['#2f3528', '#6a6a4c', '#3b3a2c'], 34, 20), 1, 1, 256);
const SEG = cfg.low ? 7 : 12, geos = {};
const cached = (k, make) => geos[k] || (geos[k] = make());
// sculpted limb or torso from [radius, height] pairs, bottom to top
const lathe = p => cached('l' + p, () => new THREE.LatheGeometry(p.map(([r, y]) => new THREE.Vector2(r, y)), SEG));
// beveled armour plate
const plate = (w, h, d) => cached('p' + [w, h, d], () => {
  const b = Math.min(w, h, d) * 0.3, x = w / 2 - b, y = h / 2 - b, s = new THREE.Shape();
  s.moveTo(-x, -y); s.lineTo(x, -y); s.lineTo(x, y); s.lineTo(-x, y); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: d - 2 * b, bevelThickness: b, bevelSize: b, bevelSegments: cfg.low ? 1 : 3 }).translate(0, 0, b - d / 2);
});
// vault skin: [armour accent, visor]
const looks = { [0x006a4e]: [0xd81f3c, 0x8fd8ff], [0x101214]: [0x3a3f48, 0xff3344], [0xffc107]: [0x8a5a10, 0xffb020], [0x1de9b6]: [0xd320b8, 0x33ffee] };
const lookOf = c => looks[c] || [0x2f3527, 0x66b8d8];
const visors = {};
const visorFor = c => visors[c] || (visors[c] = Object.assign(visorMat.clone(), { color: new THREE.Color(c), emissive: new THREE.Color(c).multiplyScalar(0.25) }));
const gearColors = [0x3c4434, 0x55492f, 0x2b3038, 0x4d5637], pantsColors = [0x394250, 0x4b5320, 0x5c5346, 0x2f3b46];
const pill = (r, l) => cached('c' + [r, l], () => capsule(r, l));
const folded = profile => cached('f' + profile, () => {
  const points = new THREE.SplineCurve(profile.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(hiGfx ? 20 : 8);
  points.forEach((q, i) => { q.x = Math.max(0.006, q.x * (1 + (hiGfx && i > 2 && i < points.length - 3 ? Math.sin(i * 2.6) * 0.035 : 0))); });
  return new THREE.LatheGeometry(points, SEG);
});
function setSkin(s, c) {
  const [accent, visor] = lookOf(c);
  s.g.traverse(o => {
    const p = o.userData.part;
    if (p === 'skin') o.material = mat(c);
    else if (p === 'accent') o.material = mat(accent);
    else if (p === 'visor') o.material = visorFor(visor);
  });
  s.skin = c;
}
function soldier(skin, name) {
  const g = new THREE.Group(), body = new THREE.Group(), [ac2, vc] = lookOf(skin);
  const you = name === 'You', any = list => you ? list[0] : list[Math.random() * list.length | 0];
  const dark = 0x22262b, gear = any(gearColors), face = 0xd6a27c, pants = any(pantsColors), steel = 0x2a2d33;
  g.add(body);
  const add = (geo, color, x, y, z, parent, sx = 1, sy = 1, sz = 1, part) => {
    const m = mesh(geo, color, x, y, z, parent);
    m.scale.set(sx, sy, sz);
    if (part) m.userData.part = part;
    return m;
  };
  const jersey = (geo, x, y, z, p, sx, sy, sz) => add(geo, skin, x, y, z, p, sx, sy, sz, 'skin');
  const trim = (geo, x, y, z, p, sx, sy, sz) => add(geo, ac2, x, y, z, p, sx, sy, sz, 'accent');
  const ball = (color, r, x, y, z, p, sx = 1, sy = 1, sz = 1) => add(sphere, color, x, y, z, p, r * sx, r * sy, r * sz);
  // torso, hips, vest
  jersey(folded([[0.02, 0], [0.19, 0.03], [0.175, 0.18], [0.25, 0.38], [0.305, 0.53], [0.25, 0.64], [0.08, 0.7]]), 0, 1.02, 0, body, 1, 1, 0.68);
  add(lathe([[0.01, -0.14], [0.17, -0.1], [0.22, 0.03], [0.2, 0.12]]), pants, 0, 0.99, 0, body, 1, 1, 0.72);
  add(plate(0.46, 0.36, 0.1), gear, 0, 1.43, 0.17, body);
  add(plate(0.44, 0.42, 0.09), gear, 0, 1.41, -0.17, body);
  trim(plate(0.2, 0.07, 0.03), 0, 1.54, 0.23, body);
  for (const x of [-0.14, 0, 0.14]) add(plate(0.12, 0.15, 0.08), dark, x, 1.27, 0.24, body);
  add(lathe([[0.21, -0.05], [0.225, 0], [0.21, 0.05]]), dark, 0, 1.08, 0, body, 1, 1, 0.75);
  for (const x of [-0.22, 0.22]) add(plate(0.09, 0.13, 0.11), gear, x, 1.02, 0.09, body);
  for (const x of [-0.19, 0.19]) add(plate(0.07, 0.07, 0.4), dark, x, 1.66, 0, body);
  // backpack: Lv.1 pack, Lv.2 pouches + bedroll, Lv.3 gold frame + antenna
  const bag = new THREE.Group(), bag2 = new THREE.Group(), bag3 = new THREE.Group();
  bag.position.set(0, 1.38, -0.33);
  add(plate(0.36, 0.42, 0.18), 0x5a4a30, 0, 0, 0, bag);
  add(plate(0.28, 0.16, 0.08), 0x4a3c26, 0, -0.09, -0.11, bag);
  for (const x of [-0.23, 0.23]) add(plate(0.1, 0.24, 0.13), 0x4a3c26, x, -0.07, 0, bag2);
  add(pill(0.07, 0.3), gear, 0, 0.27, -0.02, bag2).rotation.z = Math.PI / 2;
  for (const x of [-0.14, 0.14]) add(plate(0.04, 0.5, 0.04), 0xd4af37, x, 0.02, -0.11, bag3);
  add(plate(0.34, 0.05, 0.06), 0xd4af37, 0, 0.18, -0.11, bag3);
  add(taper(0.008, 0.012, 0.45), dark, 0.17, 0.42, -0.04, bag3);
  bag.add(bag2, bag3);
  body.add(bag);
  // head: face, goggles, bandana, helmet
  const headBits = [
    add(pill(0.092, 0.08), face, 0, 1.75, 0, body),
    ball(face, 0.175, 0, 1.91, 0, body, 0.95, 1.1, 1),
    trim(lathe([[0.07, -0.08], [0.15, -0.05], [0.178, 0.03], [0.17, 0.04]]), 0, 1.855, 0.008, body),
    add(plate(0.28, 0.045, 0.02), dark, 0, 1.955, 0.158, body),
    add(visorGeo, visorFor(vc), 0, 1.945, 0, body, 0.75, 0.75, 0.75, 'visor'),
    ball(dark, 0.06, -0.19, 1.93, 0, body, 0.7, 1.2, 1),
    ball(dark, 0.06, 0.19, 1.93, 0, body, 0.7, 1.2, 1),
  ];
  const helmet = add(dome, helmetMat(gear), 0, 1.99, -0.01, body, 0.225, 0.2, 0.24);
  headBits.push(helmet, trim(plate(0.07, 0.04, 0.3), 0, 2.185, -0.01, body));
  if (!you && Math.random() < 0.25) {
    helmet.scale.set(0.2, 0.13, 0.22);
    headBits.push(add(plate(0.22, 0.025, 0.14), gear, 0, 2.005, 0.24, body));
  }
  headBits.push(ball(0x241a14, 0.17, 0, 1.93, -0.035, body, 0.98, 1.02, 0.96));
  if (hiGfx) {
    const chin = add(cached('chin', () => new THREE.TorusGeometry(0.17, 0.011, 4, 18, Math.PI)), dark, 0, 1.93, 0.035, body);
    chin.rotation.z = Math.PI;
    headBits.push(chin, add(plate(0.075, 0.06, 0.035), dark, 0, 2.085, 0.215, body));
    for (const x of [-0.2, 0.2]) headBits.push(add(plate(0.025, 0.035, 0.2), dark, x, 2.03, 0, body));
    // collar, shoulder straps and chest strap
    add(cached('collar', () => new THREE.TorusGeometry(0.105, 0.028, 6, 16)), gear, 0, 1.7, 0, body).rotation.x = Math.PI / 2;
    for (const x of [-0.14, 0.14]) add(plate(0.055, 0.34, 0.025), dark, x, 1.5, 0.23, body).rotation.z = x * 0.9;
    add(plate(0.42, 0.035, 0.025), dark, 0, 1.36, 0.235, body);
  }
  headBits.forEach(m => { m.userData.head = true; });
  // head on its own pivot so it can sway, scaled to adult proportions
  const neck = new THREE.Group();
  neck.position.y = 1.75;
  neck.scale.setScalar(0.88);
  headBits.forEach(m => { m.position.y -= 1.75; neck.add(m); });
  body.add(neck);
  // two-bone limbs
  const limb = (x, y, len, isLeg) => {
    const top = new THREE.Group(), joint = new THREE.Group(), side = Math.sign(x);
    top.position.set(x, y, 0);
    joint.position.y = -len;
    if (isLeg) {
      add(folded([[0.01, -0.47], [0.08, -0.45], [0.095, -0.3], [0.122, -0.12], [0.11, 0], [0.01, 0.05]]), pants, 0, 0, 0, top);
      add(folded([[0.055, -0.4], [0.068, -0.3], [0.098, -0.14], [0.08, 0], [0.01, 0.04]]), pants, 0, 0, 0, joint);
      trim(plate(0.12, 0.13, 0.07), 0, -0.01, 0.075, joint);
      add(lathe([[0.075, -0.1], [0.085, 0], [0.07, 0.1]]), dark, 0, -0.36, 0, joint);
      add(plate(0.15, 0.11, 0.3), dark, 0, -0.44, 0.06, joint);
      add(plate(0.16, 0.04, 0.32), 0x0f0f10, 0, -0.49, 0.06, joint);
      add(plate(0.06, 0.19, 0.14), gear, side * 0.12, -0.2, 0, top);
      if (hiGfx) add(folded([[0.118, -0.02], [0.126, 0.01], [0.118, 0.04]]), dark, 0, -0.22, 0, top);
    } else {
      jersey(folded([[0.01, -0.39], [0.065, -0.36], [0.08, -0.2], [0.09, -0.07], [0.075, 0.02], [0.01, 0.06]]), 0, 0, 0, top);
      trim(dome, side * 0.015, 0, 0, top, 0.125, 0.11, 0.135);
      add(lathe([[0.045, -0.31], [0.058, -0.2], [0.072, -0.05], [0.065, 0.02], [0.01, 0.04]]), face, 0, 0, 0, joint);
      add(lathe([[0.053, -0.31], [0.058, -0.22]]), dark, 0, 0, 0, joint);
      ball(dark, 0.06, 0, -0.37, 0, joint, 0.9, 1.15, 1);
      if (hiGfx) {
        for (const k of [-0.034, 0, 0.034]) add(pill(0.017, 0.045), dark, k, -0.425, 0.028, joint).rotation.x = -0.9;
        trim(plate(0.1, 0.11, 0.05), 0, -0.025, -0.062, joint);
      }
      add(pill(0.022, 0.05), dark, -side * 0.05, -0.36, 0.035, joint);
    }
    top.add(joint);
    body.add(top);
    top.joint = joint;
    return top;
  };
  const legs = [-0.13, 0.13].map(x => limb(x, 0.99, 0.45, true));
  const arms = [-0.34, 0.34].map(x => limb(x, 1.6, 0.36, false));
  // rifle with removable magazine
  const gun = new THREE.Group(), clip = new THREE.Group();
  const tube = (r, len, color, y, z) => { add(cached('t' + [r, len], () => new THREE.CylinderGeometry(r, r, len, SEG)), color, 0, y, z, gun).rotation.x = Math.PI / 2; };
  add(plate(0.09, 0.14, 0.46), steel, 0, 0, 0, gun);
  add(plate(0.1, 0.1, 0.3), steel, 0, 0.005, 0.36, gun);
  tube(0.022, 0.4, 0x111111, 0.025, 0.69);
  tube(0.038, 0.09, 0x111111, 0.025, 0.91);
  tube(0.035, 0.2, 0x111111, 0.13, 0.02);
  add(plate(0.06, 0.15, 0.08), dark, 0, -0.13, -0.1, gun).rotation.x = 0.3;
  add(plate(0.08, 0.13, 0.27), 0x6b4226, 0, -0.035, -0.35, gun);
  add(plate(0.07, 0.24, 0.11), 0x111111, 0, -0.17, 0.11, clip).rotation.x = -0.25;
  gun.add(clip);
  body.add(gun);
  const chute = new THREE.Group();
  const canopy = mesh(canopyGeo, canopyMat, 0, 2.2, 0, chute);
  const ends = [];
  for (const x of [-1, 1]) for (const z of [-1, 1]) ends.push(x * 0.2, 1.65, -0.2, x * 1.88, 3.69, z * 0.8);
  const cords = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(ends, 3)), cordMat);
  canopy.raycast = cords.raycast = () => {};
  chute.add(cords);
  g.add(chute);
  chute.visible = gun.visible = false;
  scene.add(g);
  if (!you) g.scale.setScalar(rand(0.95, 1.06));
  const s = { neck, bag, bag2, bag3, fall: 0, gesture: 0, inspect: 0, helmet, gun, clip, chute, skin, landed: true, path: [], stuck: 0, recoil: 0, g, body, legs, arms, name, x: 0, y: 0, z: 0, yaw: 0, hp: 100, shield: 0, cool: 0, alive: true, walk: 0, idle: rand(0, 6) };
  g.traverse(o => { o.userData.owner = s; });
  const groups = [];
  body.traverse(o => { if (o.isGroup) groups.push(o); });
  groups.forEach(p => bake(p.children.filter(o => o.isMesh && o !== helmet), p));
  s.lod = mesh(pill(0.35, 1.1), skin, 0, 1, 0, g, false);
  s.lod.userData.part = 'skin';
  s.blob = mesh(blobGeo, blobMat, 0, 0.05, 0, g, false);
  s.lod.visible = false;
  s.lod.raycast = s.blob.raycast = () => {};
  setBag(s, 1 + Math.floor(rand(0, 3)));
  return s;
}
const ikT = new THREE.Vector3(), ikU = new THREE.Vector3(), ikP = new THREE.Vector3(), ikE = new THREE.Vector3(), down = new THREE.Vector3(0, -1, 0), ikQ = new THREE.Quaternion();
// places a hand on a point in body space by solving shoulder and elbow
function reach2(arm, target, side) {
  const a = 0.36, b = 0.38;
  ikU.copy(target).sub(arm.position);
  const d = clamp(ikU.length(), 0.08, a + b - 0.002);
  ikU.normalize();
  const c = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  ikP.set(side * 0.7, -1, -0.3);
  ikP.addScaledVector(ikU, -ikP.dot(ikU)).normalize();
  ikE.copy(ikU).multiplyScalar(c).addScaledVector(ikP, Math.sqrt(1 - c * c));
  arm.quaternion.setFromUnitVectors(down, ikE);
  ikE.multiplyScalar(a).add(arm.position);
  ikP.copy(arm.position).addScaledVector(ikU, d).sub(ikE).normalize();
  arm.joint.quaternion.setFromUnitVectors(down, ikP.applyQuaternion(ikQ.copy(arm.quaternion).invert()));
}
function animate(s, moving, dt, crouched) {
  const mine = s === me, run = mine ? sprint : moving && !s.down, sliding = mine && slide.t > 0;
  const dx = s.x - (s.px ?? s.x), dz = s.z - (s.pz ?? s.z), gone = Math.hypot(dx, dz);
  s.px = s.x;
  s.pz = s.z;
  if (gone > 0.001 && gone < 2) {
    s.fwd = (dx * Math.sin(s.yaw) + dz * Math.cos(s.yaw)) / gone;
    s.side = (dx * Math.cos(s.yaw) - dz * Math.sin(s.yaw)) / gone;
  }
  s.spd = (s.spd || 0) + ((gone < 2 ? gone / Math.max(dt, 0.001) : 0) - (s.spd || 0)) * Math.min(1, dt * 8);
  s.lag = (s.lag || 0) + (s.spd - (s.lag || 0)) * Math.min(1, dt * 3);
  const amp = clamp(0.35 + s.spd * 0.075, 0.35, 1.1);
  const turn = Math.atan2(Math.sin(s.yaw - (s.pyaw ?? s.yaw)), Math.cos(s.yaw - (s.pyaw ?? s.yaw))) / Math.max(dt, 0.001);
  s.pyaw = s.yaw;
  s.bank = (s.bank || 0) + (clamp(-turn * 0.035, -0.16, 0.16) * (s.blend || 0) - (s.bank || 0)) * Math.min(1, dt * 6);
  if (!mine && !s.sized) s.g.scale.setScalar(s.sized = rand(0.95, 1.05)); // 74 varied heights
  // network players move in steps, so the phase also has a minimum and maximum speed
  if (moving) s.walk += s.down ? dt * 5 : clamp((gone < 2 ? gone : 0) * (crouched ? 3.6 : 1.65 / Math.sin(amp)), dt * 4, dt * 19);
  s.idle += dt;
  s.recoil = Math.max(0, s.recoil - dt);
  s.blend = (s.blend || 0) + ((moving ? 1 : 0) - (s.blend || 0)) * Math.min(1, dt * 10);
  const sin = Math.sin(s.walk), stride = sin * amp * s.blend;
  const gliding = s.chute.visible, air = !gliding && s.y - groundAt(s) > 0.25, dive = gliding && s.y > 35;
  s.chute.children.forEach(c => { c.visible = !dive; });
  // target pose: lean, drop, then [thigh, knee] per leg
  let lean2 = moving ? (run ? 0.26 : 0.1) : 0.02, drop = moving ? Math.abs(Math.cos(s.walk)) * (0.03 + amp * 0.07) - (0.02 + amp * 0.035) : 0, z = 0;
  const fwd = s.fwd ?? 1, side = s.side ?? 0, reachF = (fwd < 0 ? -1 : 1) * Math.max(0.3, Math.abs(fwd));
  let pose = [0, 1].map(i => { const k = i ? -1 : 1; return [stride * k * reachF, Math.max(0, -Math.cos(s.walk) * k) * (0.5 + amp) * s.blend + 0.06]; });
  if (dive) lean2 = 1.25, drop = 0.2, pose = [[0.25, 0.8], [0.15, 0.9]];
  else if (gliding) lean2 = 0.1 + Math.sin(s.idle * 2) * 0.08, pose = [[-0.5, 0.8], [-0.15, 0.5]];
  else if (s.prone) lean2 = 1.45, drop = 0.2, z = -0.9, pose = [0, 1].map(i => [s.down ? (i ? -sin : sin) * 0.5 : 0.03, s.down ? Math.max(0, i ? sin : -sin) * 1.2 : 0.1]);
  else if (sliding) lean2 = -0.5, drop = -0.55, pose = [[-1, 0.15], [-0.2, 2]];
  else if (air) pose = [[-1, 1.5], [-0.3, 0.9]];
  else if (crouched) lean2 = 0.2, drop = -0.36, pose = pose.map(([t, k], i) => [-1.2 + t * 0.4, 1.9 + k * 0.2]);
  else if (!moving) lean2 = 0.06, drop = -0.035, pose = [[-0.22, 0.3], [0.13, 0.13]];   // ready stance
  const ease = Math.min(1, dt * 14);
  s.lean2 = (s.lean2 || 0) + (lean2 - (s.lean2 || 0)) * ease;
  s.drop = (s.drop || 0) + (drop - (s.drop || 0)) * ease;
  s.body.rotation.set(s.lean2 - s.recoil * 0.5 + (s.prone || gliding ? 0 : clamp((s.spd - s.lag) * 0.025, -0.12, 0.14)), s.blend * sin * 0.1 + (s.down ? sin * 0.15 : 0) + (1 - s.blend) * 0.14, (mine ? -lean * 0.3 : 0) + s.blend * sin * 0.045 + s.bank + Math.sin(s.idle * 0.6) * 0.022 * (1 - s.blend));
  s.body.position.set(s.prone ? 0 : Math.sin(s.walk) * 0.04 * s.blend + Math.sin(s.idle * 0.6) * 0.025 * (1 - s.blend), s.drop + Math.sin(s.idle * 2.2) * 0.006, z);
  s.legs.forEach((leg, i) => {
    leg.rotation.x += (pose[i][0] - (s.prone || gliding || sliding || air ? 0 : s.body.rotation.x) - leg.rotation.x) * ease;
    leg.rotation.z = (i ? 1 : -1) * (dive ? 0.35 : s.prone ? 0.18 : 0.03 + (1 - s.blend) * 0.05) + side * sin * (i ? -0.3 : 0.3) * s.blend;
    leg.joint.rotation.x += (pose[i][1] - leg.joint.rotation.x) * ease;
  });
  if (s.gesture > 0) s.gesture -= dt;
  if (s.inspect > 0) s.inspect -= dt;
  const armed = s.gun.visible && !gliding && !s.down && !(s.healing > 0) && !(s.emote > 0);
  s.gun.children.forEach(c => { c.visible = !gliding && !s.down && !(s.healing > 0) && !(s.emote > 0); });
  const aim = mine ? pitch : 0, ads = mine && scoped;
  const reload = mine && reloading > 0 ? clamp(1 - reloading / 1.6, 0, 1) : 0, swap = Math.sin(clamp((reload - 0.15) / 0.65, 0, 1) * Math.PI);
  const look2 = s.inspect > 0 ? Math.sin((1 - s.inspect / 2) * Math.PI) : 0;
  const gz = (ads ? 0.34 : 0.3) - s.recoil * 0.9, gy = ads ? 0.02 : -0.09;
  if (s.prone) s.gun.position.set(-0.1, 1.95 - s.recoil, 0.14);
  else s.gun.position.set(ads ? -0.07 : -0.12, 1.5 + gy * Math.cos(aim) - gz * Math.sin(aim), gy * Math.sin(aim) + gz * Math.cos(aim));
  s.gun.rotation.set(aim - s.body.rotation.x - s.recoil * 1.6 - (reload ? 0.25 : 0), look2 * 0.9, swap * 0.6 + look2 * Math.sin(s.inspect * 4) * 0.8);
  s.clip.position.set(0, -swap * 0.35, 0);
  s.clip.visible = !gliding && !s.down && !(reload > 0.35 && reload < 0.55);
  const breath = Math.sin(s.idle * 2.1), calm = 1 - s.blend;
  s.neck.position.y = 1.75 + breath * 0.006;
  s.neck.rotation.set(-s.lean2 * 0.5, -s.body.rotation.y + Math.sin(s.idle * 0.7) * 0.12 * calm, 0);
  s.arms.forEach(a => { a.position.y = 1.6 + breath * 0.009 * calm; });
  s.gun.rotation.y -= s.body.rotation.y;
  s.gun.position.x += Math.sin(s.walk) * 0.012 * s.blend;
  s.gun.position.y += Math.cos(s.walk * 2) * 0.014 * s.blend + breath * 0.007 * calm;
  if (!mine && !s.remote && !s.tgt) s.gun.rotation.x += 0.3;   // bots lower the rifle until they spot someone
  s.arms.forEach((a, i) => {
    const side = i ? 1 : -1;
    if (armed) {
      s.gun.updateMatrix();
      ikT.set(i ? 0.04 : 0, i ? -0.07 : -0.13, i ? 0.2 : -0.1).applyMatrix4(s.gun.matrix);
      if (i && swap) ikT.x += swap * 0.12, ikT.y -= swap * 0.38, ikT.z -= swap * 0.05;
      reach2(a, ikT, side);
    } else {
      a.rotation.set(-stride * side * -1.1, 0, side * 0.1);
      a.joint.rotation.set(run && moving ? -1.4 : -0.3, 0, 0);
    }
  });
  const pose2 = (i, x, z2, elbow) => { s.arms[i].rotation.set(x, 0, z2); s.arms[i].joint.rotation.set(elbow, 0, 0); };
  if (gliding) [0, 1].forEach(i => pose2(i, dive ? -2.2 : -2.8, (i ? 1 : -1) * (dive ? 0.9 : 0.25), dive ? -0.6 : -0.3));
  if (s.down) [0, 1].forEach(i => pose2(i, -2.5 + (i ? sin : -sin) * 0.6, (i ? 0.3 : -0.3), -0.7));
  if (s.healing > 0) [0, 1].forEach(i => pose2(i, -1, i ? -0.45 : 0.45, -1.6));
  if (s.gesture > 0) {
    const t = 1 - s.gesture / 0.5;
    pose2(1, -2.6 + t * 2, 0.2, -0.3);
    s.body.rotation.y = -Math.sin(t * Math.PI) * 0.35;
  }
  if (s.emote > 0) {
    s.emote -= dt;
    const type = s.emoteType ?? 1, wag = Math.sin(s.idle * 10);
    if (type === 0) {
      reach2(s.arms[0], ikT.set(-0.58 + wag * 0.2, 2.02, 0.12), -1);
      s.body.rotation.z = wag * 0.04;
    } else if (type === 2) {
      if (s.emote > 1.6) reach2(s.arms[0], ikT.set(-0.17, 2, 0.17), -1);
      else pose2(0, -2.9, -0.35, -0.2), pose2(1, -0.3, 0.7, -1.9);
    } else {
    const beat = Math.sin(s.idle * 9);
    s.arms.forEach((a, i) => pose2(i, -2.3 + (i ? beat : -beat) * 0.7, (i ? 1 : -1) * 0.6, -0.8));
    s.legs.forEach((l, i) => { l.rotation.x = -Math.max(0, i ? beat : -beat) * 0.9; l.joint.rotation.x = Math.max(0, i ? beat : -beat) * 1.5; });
    s.body.rotation.y = Math.sin(s.idle * 4.5) * 0.9;
    s.body.position.y = Math.abs(beat) * 0.14;
    }
  }
  s.g.position.set(s.x, s.y, s.z);
  s.blob.visible = !s.chute.visible && !air;
  s.g.rotation.y = s.yaw;
}

/* ---------- State ---------- */
const skins = [0x4d6b3c, 0x9c3030, 0x2f5f9e, 0x222222];
const me = soldier(skins[0], 'You');
me.x = -300;
let state = 'lobby', timer = 0, bots = [], loot = [], shields = [], clock = 0;
let yaw = 0, pitch = 0.25, lobbySpin = 0.4, firing = false, scoped = false, crouch = false, vy = 0;
let meds = 0, gloos = 0, kills = 0, reloading = 0, zone = 175, dropAt = rand(60, 90), sprint = false, slot = 2;
const aceSet = new Set();
let headshots = 0, matchPlace = 1, hitSrc = null, hitUntil = 0;
// name, damage, delay, magazine, spread, pellets, length
const guns = { mp40: ['MP40', 17, 0.065, 32, 0.026, 1, 0.65], m4: ['M416', 21, 0.09, 30, 0.013, 1, 1.05], ak: ['AKM', 24, 0.12, 30, 0.018, 1, 1], sg: ['M1887', 15, 0.8, 2, 0.06, 7, 0.75], awm: ['AWM', 90, 1.4, 5, 0.002, 1, 1.35] };
const slots = [null, null];
const saved = k => +localStorage.getItem('bi-' + k) || 0;
$('name').value = localStorage.getItem('bi-name') || 'F.R.GAMING';
skins.forEach((c, i) => {
  const b = document.createElement('button');
  b.style.background = '#' + c.toString(16).padStart(6, '0');
  b.setAttribute('aria-label', 'Outfit ' + (i + 1));
  b.className = i ? '' : 'on';
  b.onclick = () => {
    setSkin(me, c);
    document.querySelectorAll('#skins button').forEach(x => x.classList.toggle('on', x === b));
  };
  $('skins').appendChild(b);
});
const zoneWall = mesh(new THREE.CylinderGeometry(1, 1, 40, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0x2979ff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }), 0, 20, 0, scene, false);
zoneWall.visible = false;

function collide(s) {
  if (mode !== 'br' && state !== 'lobby') {
    s.x = clamp(s.x, -29, 29);
    s.z = clamp(s.z, 379, 421);
  } else if (state === 'wait') {
    s.x = clamp(s.x, 279, 321);
    s.z = clamp(s.z, -21, 21);
  } else if (Math.hypot(s.x, s.z) > 170) {
    const k = 170 / Math.hypot(s.x, s.z);
    s.x *= k;
    s.z *= k;
  }
  for (const w of walls) {
    if (s.y + 1.5 <= (w.y0 ?? -9) || s.y >= (w.y1 ?? 99)) continue;
    const dx = s.x - w.x, dz = s.z - w.z, px = w.w + 0.45 - Math.abs(dx), pz = w.d + 0.45 - Math.abs(dz);
    if (px > 0 && pz > 0) {
      if (px < pz) s.x += dx < 0 ? -px : px;
      else s.z += dz < 0 ? -pz : pz;
    }
  }
}
function feed(text) {
  const d = document.createElement('div');
  d.textContent = text;
  $('feed').appendChild(d);
  setTimeout(() => d.remove(), 4000);
}
function tierOf(rp) {
  const tiers = [['Bronze', 0, '#cd7f32'], ['Silver', 100, '#c0c0c0'], ['Gold', 250, '#ffc43d'], ['Platinum', 450, '#5ee6d8'], ['Diamond', 700, '#6ec6ff'], ['Heroic', 1000, '#ff5252'], ['Conqueror', 1400, '#ff4fd8']];
  let tier = tiers[0];
  for (const t of tiers) if (rp >= t[1]) tier = t;
  return tier;
}
function showRank() {
  const rp = saved('rp'), t = tierOf(rp);
  $('rank').textContent = `◆ ${t[0]} ${rp} RP`;
  $('rank').style.color = t[2];
}
function finish(won) {
  state = 'end';
  firing = false;
  const place = won ? 1 : mode === 'br' ? bots.filter(b => b.alive).length + 1 : 2;
  const rp = (mode === 'br' ? (16 - place) * 2 + (won ? 20 : 0) : won ? 30 : 0) + kills * 3 - 5;
  matchPlace = place;
  const gold = (won ? 100 : 20) + kills * 10;
  const before = saved('rp'), after = Math.max(0, before + rp), tier = tierOf(after);
  localStorage.setItem('bi-rp', after);
  pushScore().catch(() => {});
  localStorage.setItem('bi-gold', saved('gold') + gold);
  $('result').textContent = won ? 'বিজয়!' : 'Eliminated';
  $('sub').textContent = won ? 'BOOYAH MAMA!' : 'আবার চেষ্টা কর!';
  if (won) setTimeout(celebrate, 60);
  $('share').hidden = !won;
  if (won) fanfare(), playVoice('booyah');
  $('result').style.color = won ? '#ffc43d' : '#ff5252';
  $('summary').textContent = `${$('name').value}: ${kills} kills${mode === 'br' ? ', place #' + place : ', rounds ' + score.join(' : ')}\nHeadshots ${headshots} · Damage ${Math.round(matchDamage)} · Rank #${place}\n${rp >= 0 ? '+' : ''}${rp} RP, +${gold} Gold`;
  $('endrank').textContent = `◆ ${tier[0]} ${after} RP${tierOf(before)[0] !== tier[0] ? '  RANK UP!' : ''}`;
  $('endrank').style.color = tier[2];
  localStorage.setItem('bi-m', saved('m') + 1);
  localStorage.setItem('bi-k', saved('k') + kills);
  if (won) localStorage.setItem('bi-w', saved('w') + 1);
  track('wins', won ? 1 : 0);
  $('end').hidden = false;
}
function hurt(s, amount, by) {
  if (!s.alive || state !== 'play') return;
  if (by === me && s !== me) {
    popDamage(s, amount, headHit);
    track('damage', Math.min(amount, 100));
    matchDamage += Math.min(amount, 100);
    hitmark(headHit);
  }
  if (s === me && by && by.x !== undefined) dmgArrow(by);
  if (s.remote) return send({ t: 'h', d: amount });
  if (s !== me && by) s.hitBy = by, s.hitAt = elapsed, amount *= s.helm ? 0.9 : 1;
  if (s === me && by) amount *= 1 - me.vest * 0.1 - me.helm * 0.07;
  burst(new THREE.Vector3(s.x, s.y + 1.3, s.z), s.shield > 0 ? 0x55ccff : 0xc4161c, 8);
  const absorbed = Math.min(s.shield, amount);
  s.shield -= absorbed;
  s.hp -= amount - absorbed;
  if (s === me && me.ep > 0 && me.hp > 0) {
    const heal = Math.min(me.ep, 100 - me.hp, 20);
    me.ep -= heal;
    me.hp += heal;
  }
  if (s === me) {
    shake = Math.max(shake, 0.16);
    $('hurt').style.opacity = 1;
    setTimeout(() => { $('hurt').style.opacity = 0; }, 180);
  }
  if (s.hp > 0) return;
  if (mode === 'cs' && !s.down && mates(s).length) return knock(s, by);
  s.alive = s.down = false;
  s.fall = 1.2;
  if (by === me) credit(s), announce();
  firstBlood = true;
  killFeed(by, s, by === me && !!(headHit || (mode === 'duel' && me.lastHead)));
  if (mode === 'train') {
    s.respawn = 2.5;
    return;
  }
  if (mode !== 'br') {
    if (s === me) send({ t: 'd' });
    return checkRound();
  }
  if (s === me) return finish(false);
  addLoot(s.x, s.z, 'box');
  if (bots.every(b => !b.alive)) winSlow();
}
const tint = { bag: 0xb0794a, sil: 0x8e24aa, xmag: 0xffd54f, mp40: 0x40c4ff, mush: 0xffb300, m4: 0xffab40, helm: 0xb0bec5, vest: 0x90a4ae, drink: 0x00e5ff, scope: 0xffffff, frag: 0x7cb342, smoke: 0x9e9e9e, ak: 0xff9800, sg: 0xe040fb, awm: 0xff1744, ammo: 0xffee58, med: 0x66ff88, gloo: 0x40c4ff, box: 0xc9a23a, air: 0xff3d00 };
const glows = {};
for (const k in tint) glows[k] = new THREE.MeshBasicMaterial({ color: tint[k] });
function addLoot(x, z, kind) {
  const g = new THREE.Group(), air = kind === 'air', glow = glows[kind];
  g.position.set(x, air ? 60 : 0, z);
  let chute = null;
  if (guns[kind]) {
    box(0.18, 0.18, 1.1 * guns[kind][6], glow, 0, 0.45, 0, g, false);
    box(0.14, 0.35, 0.2, glow, 0, 0.25, 0.1, g, false);
  } else if (kind === 'mush') {
    mesh(cupGeo, glow, 0, 0.3, 0, g, false);
    box(0.05, 0.4, 0.05, 0xffffff, 0, 0.75, 0, g, false);
  } else box(0.6, 0.45, 0.6, glow, 0, 0.25, 0, g, false);
  if (air || kind === 'box') box(0.15, 14, 0.15, glow, 0, 8, 0, g, false);
  if (air) {
    chute = mesh(sphere, 0xff7043, 0, 4, 0, g);
    chute.scale.set(2.2, 1.2, 2.2);
  }
  scene.add(g);
  loot.push({ g, kind, air, chute });
}
const reach = (l, s, r) => Math.abs(l.g.position.y - (s.y || 0)) < 1.5 && Math.hypot(l.g.position.x - s.x, l.g.position.z - s.z) < r;
function takeLoot(i) {
  const [l] = loot.splice(i, 1);
  scene.remove(l.g);
  return l.kind;
}
function equip(s, type) {
  s.gun.visible = !!type;
  if (type) s.gun.scale.z = guns[type][6];
}
function select(i) {
  if (i < 2 && !slots[i]) return;
  slot = i;
  reloading = 0;
  scoped = false;
  equip(me, slots[i] && slots[i].type);
}
function give(type) {
  let i = slots.indexOf(null);
  if (i < 0) {
    i = slot < 2 ? slot : 0;
    addLoot(me.x, me.z, slots[i].type);
    loot[loot.length - 1].g.position.y = me.y;
  }
  slots[i] = { type, mag: cap(type), res: guns[type][3] * 2 };
  select(i);
}
const refill = () => slots.forEach(w => { if (w) w.res += guns[w.type][3] * 2; });
function pickup(swap) {
  if (performance.now() < pickBlock) return;
  const i = loot.findIndex(l => reach(l, me, 1.8) && (guns[l.kind] ? swap || slots.includes(null) : l.kind !== 'ammo' || slots.some(Boolean)));
  if (i < 0) return;
  const kind = takeLoot(i);
  if (guns[kind]) give(kind);
  else if (gear(kind)) {}
  else if (kind === 'ammo') refill();
  else if (kind === 'med') meds++;
  else if (kind === 'gloo') gloos++;
  else {
    meds++;
    gloos++;
    me.shield = Math.min(100, me.shield + 50);
    refill();
    if (kind === 'air') give('awm'), me.vest = 3, me.shield = 100, meds += 3, gloos += 3, setBag(me, 3), floatText('🔴 AWM + Vest Lv.3 + 4 Medkits + 4 Gloo!');
  }
  beep(500, 1200, 0.12, 'triangle');
}

/* ---------- Shooting ---------- */
const ray = new THREE.Raycaster(), dir = new THREE.Vector3();
const glowMat = new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
const flash = new THREE.PointLight(0xffb347, 0, 12);
scene.add(flash);
/* ---------- v1.4 combat HUD ---------- */
const css = document.createElement('style');
css.textContent = `#hitarc,#headx{position:fixed;left:50%;top:50%;pointer-events:none;opacity:0;z-index:6}
#hitarc{width:190px;height:190px;margin:-95px 0 0 -95px;filter:drop-shadow(0 0 5px #ff1744)}
#headx{width:54px;height:54px;margin:-27px 0 0 -27px}
.kill.gold{border:1px solid #ffd54f;box-shadow:0 0 10px #ffb300,inset 0 0 8px #ffb30066}
.kill.mine:not(.gold){box-shadow:0 0 8px #00e5ff}
.kill.byreal{border-left:4px solid #ffd54f;background:#3a2a00cc}
.kill.bybot{border-left:4px solid #8a8f98}
.kill .real{color:#ffd54f}.kill .bot{color:#aab0b8}
#banner.ace{color:#ffd54f;font-size:56px;text-shadow:0 0 12px #ffc400,0 0 32px #ff6d00}
.kbadge{margin-left:4px;padding:0 5px;border-radius:8px;font:800 10px sans-serif;color:#221500;background:#ffd54f;box-shadow:0 0 8px #ffc400}`;
document.head.appendChild(css);
const overlay = html => { document.body.insertAdjacentHTML('beforeend', html); return document.body.lastElementChild; };
const hitArc = overlay('<svg id="hitarc" viewBox="0 0 100 100"><path d="M24 17Q50 0 76 17" fill="none" stroke="#ff1744" stroke-width="5" stroke-linecap="round"/><path d="M44 8L50 1L56 8Z" fill="#ff1744"/></svg>');
const headX = overlay('<svg id="headx" viewBox="0 0 40 40"><path d="M5 5L14 14M35 5L26 14M5 35L14 26M35 35L26 26" stroke="#fff" stroke-width="5"/><path d="M6 6L13 13M34 6L27 13M6 34L13 27M34 34L27 27" stroke="#ff1744" stroke-width="3"/></svg>');
const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff3030, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
function drawHitDir() {
  const left = hitUntil - performance.now();
  if (!hitSrc || left <= 0 || state !== 'play') return void (hitArc.style.opacity = 0);
  const dx = hitSrc.x - me.x, dz = hitSrc.z - me.z;
  const a = Math.atan2(-dx * Math.cos(yaw) + dz * Math.sin(yaw), dx * Math.sin(yaw) + dz * Math.cos(yaw));
  hitArc.style.transform = `rotate(${a}rad)`;
  hitArc.style.opacity = Math.min(1, left / 900);
}
const tracers = Array.from({ length: 10 }, () => {
  const line = new THREE.Mesh(boxGeo, glowMat), muzzle = new THREE.Mesh(sphere, glowMat);
  line.visible = muzzle.visible = false;
  const halo = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ color: 0xff8a1e, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.set(3.5, 3.5, 1);
  line.add(halo);
  scene.add(line, muzzle);
  return { line, muzzle, life: 0 };
});
let nextTracer = 0;
function tracer(a, b, quiet) {
  const t = tracers[nextTracer++ % tracers.length], length = a.distanceTo(b);
  t.line.position.copy(a).lerp(b, 0.5);
  t.line.scale.set(0.022, 0.022, length);
  t.line.lookAt(b);
  t.muzzle.position.copy(a).lerp(b, Math.min(1, 1 / length));
  t.muzzle.position.copy(a);
  t.muzzle.scale.set(rand(0.07, 0.12), rand(0.07, 0.12), 0.28);
  t.muzzle.lookAt(b);
  t.line.visible = true;
  t.muzzle.visible = !quiet;
  t.life = 0.07;
  if (!quiet) {
    flash.position.copy(t.muzzle.position);
    flash.intensity = 40;
    burst(a, 0xffe08a, 3, 0.04, 14, 4);
    if (fancy()) burst(a, 0xbbbbbb, 1, 0.14, -0.3, 0.6);
  }
  burst(b, 0xffc14d, 4);
}
function shoot() {
  if (!me.alive || me.down || me.cool > 0 || reloading > 0) return;
  const w = slots[slot], foes = bots.filter(b => b.team !== me.team && b.alive && b.g.visible);
  if (!w) {
    me.cool = 0.5;
    beep(200, 80, 0.1, 'sine');
    const t = foes.find(b => Math.hypot(b.x - me.x, b.z - me.z) < 2.2 && Math.abs(b.y - me.y) < 1.5);
    if (t) hurt(t, 20, me);
    return;
  }
  if (!w.mag) return reload();
  const [, damage, delay, , spread, pellets] = guns[w.type];
  me.cool = delay;
  w.mag--;
  if (mode === 'train') w.mag = cap(w.type);
  me.recoil = 0.14;
  me.emote = me.inspect = 0;
  ejectShell();
  if (me.cloak > 0) endCloak();
  const kick = { ak: 0.014, m4: 0.01, mp40: 0.007, sg: 0.05, awm: 0.08 }[w.type];
  pitch -= kick;
  debt += kick * 0.7;
  yaw += rand(-kick, kick) * 0.4;
  gunSound(w.type, me.sil);
  scene.updateMatrixWorld();
  const targets = solids.concat(foes.map(b => b.g));
  let head = false, any = false;
  for (let p = 0; p < pellets; p++) {
    camera.getWorldDirection(dir);
    const k = (scoped ? spread / 3 : spread) * (locked && headDrag ? 0.2 : 1);
    dir.x += rand(-k, k);
    dir.y += rand(-k, k);
    dir.z += rand(-k, k);
    ray.set(camera.position, dir.normalize());
    ray.near = camera.position.distanceTo(me.g.position) - 0.5;
    ray.far = w.type === 'sg' ? 28 : 220;
    const hit = ray.intersectObjects(targets, true)[0];
    tracer(me.gun.localToWorld(new THREE.Vector3(0, 0.025, 0.96)), hit ? hit.point : camera.position.clone().addScaledVector(dir, ray.far), me.sil);
    if (!p) send({ t: 'f', a: [me.x, me.y + 1.3, me.z], b: (hit ? hit.point : camera.position.clone().addScaledVector(dir, 60)).toArray() });
    const t = hit && hit.object.userData.owner;
    if (hit && !t && !p) burst(hit.point, 0x9a8a70, 5, 0.09, 7, 2);
    if (!t) continue;
    const h = hit.object.userData.head;
    any = true;
    head = head || h;
    headHit = me.lastHead = h;
    me.used = guns[w.type][0];
    hurt(t, h ? (w.type === 'awm' ? 450 : damage * 2.5) : damage, me);
    me.used = '';
    headHit = false;
  }
  flash.intensity = me.sil ? 15 : 85;
  renderer.domElement.animate?.([{ transform: `translateY(${Math.min(9, kick * 160 + 1)}px) scale(1.015)` }, { transform: 'none' }], { duration: 90, easing: 'ease-out' });
  if (head) {
    headshots++;
    beep(2400, 1800, 0.18, 'square', 0.15);
    beep(3300, 3200, 0.3, 'triangle', 0.12);
    feed('HEADSHOT!');
  } else if (any) beep(1400, 900, 0.05, 'square');
}
function reload() {
  const w = slots[slot];
  if (!w || reloading > 0) return;
  if (w.mag === cap(w.type)) { me.inspect = 2; return; }
  if (!w.res) return;
  me.inspect = 0;
  reloading = 1.6;
  beep(300, 600, 0.2, 'triangle');
  dropMag();
}
function wall(x, z, angle, color = 0x8fe3ff) {
  const sideways = Math.abs(Math.sin(angle)) > 0.7;
  const m = solid(sideways ? 0.5 : 3, 2.2, sideways ? 3 : 0.5, color, x + Math.sin(angle) * 2, 1.1, z + Math.cos(angle) * 2);
  if (fancy()) {
    const edge = new THREE.Mesh(boxGeo, edgeMat);
    edge.scale.setScalar(1.08);
    edge.raycast = () => {};
    m.add(edge);
  }
  shields.push({ m, life: 20 });
  beep(200, 900, 0.2, 'triangle');
}
function gloo() {
  if (!gloos || state !== 'play' || !me.alive || me.down) return;
  gloos--;
  wall(me.x, me.z, yaw, glooColors[glooSkin]);
  me.gesture = 0.5;
  if (!me.prone) crouch = true;
  send({ t: 'w', x: me.x, z: me.z, a: yaw });
}

/* ---------- Controls ---------- */
const pointers = new Map(), keys = { x: 0, y: 0 };
let lastLook = 0;
// Applies a finger movement to the camera on the same frame, with no smoothing
function swipe(dx, dy) {
  const sniper = me.zoom > 2 || slots[slot]?.type === 'awm';
  const k = scoped ? (sniper ? 0.002 * cfg.sniper : 0.0035 * cfg.scope) : 0.0105 * cfg.sens;
  yaw -= dx * k;
  pitch = clamp(pitch + dy * k * 0.75, state === 'plane' ? -0.2 : -0.9, 1.45);
  lastLook = performance.now();
}
function touchDown(id, x, y) {
  const stick = (state === 'wait' || state === 'play' || state === 'drop') && x < innerWidth * 0.4;
  pointers.set(id, { stick, x, y });
  if (stick) Object.assign($('joy').style, { display: 'block', left: x + 'px', top: y + 'px' });
}
function touchMove(id, x, y) {
  const p = pointers.get(id);
  if (!p) return;
  const dx = x - p.x, dy = y - p.y;
  if (p.stick) {
    const k = Math.max(1, Math.hypot(dx, dy) / 38);
    keys.x = dx / k / 38;
    keys.y = dy / k / 38;
    $('joy').firstElementChild.style.transform = `translate(${dx / k}px,${dy / k}px)`;
    return;
  }
  p.x = x;
  p.y = y;
  if (state === 'lobby') lobbySpin += dx * 0.012;
  else swipe(dx, dy);
}
function touchUp(id) {
  const p = pointers.get(id);
  if (p && p.stick) {
    keys.x = keys.y = 0;
    $('joy').style.display = 'none';
    $('joy').firstElementChild.style.transform = '';
  }
  pointers.delete(id);
}
// Each finger is tracked on its own through Touch.identifier
for (const [type, fn] of [['touchstart', touchDown], ['touchmove', touchMove], ['touchend', touchUp], ['touchcancel', touchUp]]) {
  $('touch').addEventListener(type, e => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      if (type === 'touchend' || type === 'touchcancel') touchUp(t.identifier);
      else fn(t.identifier, t.clientX, t.clientY);
    }
  }, { passive: false });
}
// Mouse fallback for desktop testing
$('touch').addEventListener('pointerdown', e => {
  if (e.pointerType !== 'mouse') return;
  $('touch').setPointerCapture(e.pointerId);
  touchDown(-1, e.clientX, e.clientY);
});
$('touch').addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && e.buttons) touchMove(-1, e.clientX, e.clientY); });
for (const type of ['pointerup', 'pointercancel']) $('touch').addEventListener(type, e => { if (e.pointerType === 'mouse') touchUp(-1); });
const press = (id, fn) => $(id).addEventListener('pointerdown', e => { if (!editing) fn(e); });
press('fire', e => {
  $('fire').setPointerCapture(e.pointerId);
  firing = true;
  touchAt = { x: e.clientX, y: e.clientY, startY: e.clientY };
});
$('fire').addEventListener('pointermove', e => {
  if (!firing || !touchAt) return;
  swipe(e.clientX - touchAt.x, e.clientY - touchAt.y);
  headDrag = touchAt.startY - e.clientY > 25;
  touchAt.x = e.clientX;
  touchAt.y = e.clientY;
});
for (const type of ['pointerup', 'pointercancel']) $('fire').addEventListener(type, () => { firing = headDrag = false; });
press('jump', () => { if (me.down) return; if (me.prone) me.prone = false; else if (vy === 0) vy = 7; });
press('eject', () => { if (state === 'plane') jumpOut(); });
press('scope', () => { if (slots[slot]) scoped = !scoped; });
press('crouch', () => {
  if (me.down) return;
  const running = Math.hypot(keys.x, keys.y) > 0.6 || sprint;
  if (running && vy === 0 && !me.prone && !crouch && slide.t <= 0 && state === 'play' && !car) {
    const f = sprint && !keys.y ? 1 : -keys.y, dx = Math.sin(yaw) * f - Math.cos(yaw) * keys.x, dz = Math.cos(yaw) * f + Math.sin(yaw) * keys.x, d = Math.hypot(dx, dz) || 1;
    Object.assign(slide, { t: 0.7, dx: dx / d, dz: dz / d });
    beep(250, 80, 0.3, 'sawtooth', 0.08);
    return;
  }
  crouch = !crouch;
  me.prone = false;
});
press('sprint', () => { sprint = !sprint; $('sprint').classList.toggle('on', sprint); });
press('reload', reload);
press('gloo', gloo);
press('pick', () => pickup(true));
[0, 1, 2].forEach(i => press('slot' + i, () => select(i)));
press('med', () => {
  if (meds && me.hp < 100) {
    meds--;
    me.hp = Math.min(100, me.hp + 60);
    beep(400, 800, 0.3, 'sine');
  }
});
document.addEventListener('touchmove', e => { if (e.target.type !== 'range' && !e.target.closest('.scroll')) e.preventDefault(); }, { passive: false });
document.addEventListener('contextmenu', e => e.preventDefault());
$('again').onclick = () => location.reload();
function sound() { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); }
function enter() {
  sound();
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
  closeAll();
  $('vault').hidden = $('weapons').hidden = true;
  if (mate) mate.g.visible = false;
  setWeather(cfg.weather === 'random' ? ['noon', 'sunset', 'mist', 'rain'][Math.floor(rand(0, 4))] : cfg.weather);
  localStorage.setItem('bi-name', $('name').value);
  $('lobby').hidden = true;
  $('hud').hidden = false;
}
function startBR() {
  enter();
  state = 'wait';
  timer = 10;
  me.x = 300;
  select(2);
  yaw = 0;
  for (let i = 1; i <= (cfg.low ? 9 : 15); i++) {
    const b = soldier(skins[i % 4], botNames[nameAt++ % botNames.length]);
    resetBot(b);
    b.x = 300 + rand(-18, 18);
    b.z = rand(-18, 18);
    b.team = i;
    b.boss = i === 1;
    bots.push(b);
  }
}
let redMax = 1;
function boardPlane() {
  state = 'plane';
  timer = 0;
  red = null, redCount = 0, redNext = rand(100, 140), redMax = Math.random() < 0.5 ? 1 : 2;
  dropAt = rand(60, 90);
  yaw = Math.PI / 2 + 0.45, pitch = 0.36;
  fadeIn(0.9);
  plane.visible = true;
  me.g.visible = me.landed = false;
  bots.forEach(b => {
    b.g.visible = b.landed = b.jumped = false;
    b.jumpAt = rand(1, 13);
  });
  homes.forEach((h, i) => {
    addLoot(h.x - 2, h.z, ['ak', 'm4', 'sg', 'awm', 'mp40'][i % 5]);
    const extra = ['helm', 'vest', 'scope', 'drink', 'frag', 'smoke'];
    addLoot(h.x - 1, h.z - 2, extra[i % 6]);
    addLoot(h.x + 2, h.z - 1, extra[(i + 3) % 6]);
    addLoot(h.x + 3, h.z - 2, i % 2 ? 'sil' : 'xmag');
    addLoot(h.x - 3, h.z - 2, ['ak', 'm4', 'mp40'][i % 3]);
    addLoot(h.x + 1, h.z - 3, i % 2 ? 'med' : 'ammo');
    addLoot(h.x + 2, h.z + 2, 'mush');
    addLoot(h.x - 2, h.z + 3, 'bag');
    addLoot(h.x - 1, h.z + 3, 'ammo');
    if (h.p === 10) [3.5, 7].forEach((y, j) => { addLoot(h.x, h.z, j ? 'awm' : 'm4'); loot[loot.length - 1].g.position.y = y; addLoot(h.x + 2, h.z, 'scope'); loot[loot.length - 1].g.position.y = y; });
    addLoot(h.x + 1.5, h.z + 2, i % 2 ? 'ak' : 'sg');
    addLoot(h.x + 1, h.z + 1, 'ammo');
    addLoot(h.x, h.z - 1.5, 'med');
    addLoot(h.x - 3, h.z + 2, 'gloo');
  });
  for (let i = 0; i < 40; i++) {
    const a = rand(0, 6.3), r = rand(10, 150);
    addLoot(Math.sin(a) * r, Math.cos(a) * r, 'mush');
  }
  stalls.forEach(st => {
    addLoot(st.x + 1, st.z - 0.2, 'mush');
    addLoot(st.x - 1, st.z + 1.4, 'mush');
    addLoot(st.x, st.z + 2.2, 'ammo');
  });
  pitch = 0.6;
  yaw = Math.PI / 2;
  keys.x = keys.y = 0;
  sprint = firing = false;
  $('sprint').classList.remove('on');
  pointers.clear();
  $('joy').style.display = 'none';
}
function jumpOut() {
  if (state === 'plane') fadeIn(0.45);
  state = 'drop';
  me.x = plane.position.x;
  me.z = 0;
  me.y = 65;
  me.g.visible = me.chute.visible = true;
}
const porch = h => ({ x: h.x, z: h.z + (h.p || 7) }), inside = h => ({ x: h.x, z: h.z + 2 });
function botJump(b) {
  b.jumped = b.g.visible = b.chute.visible = true;
  b.x = plane.position.x;
  b.z = 0;
  b.y = 65;
  const far = h => Math.hypot(h.x - b.x, h.z);
  b.home = homes.slice().sort((p, q) => far(p) - far(q))[Math.floor(rand(0, 3))];
  b.path = [porch(b.home), inside(b.home)];
}

/* ---------- Updates ---------- */
const camPivot = new THREE.Vector3();
function movePlayer(dt) {
  if (hook) return hookStep(dt);
  const fx = Math.sin(yaw), fz = Math.cos(yaw), f = sprint && !keys.y ? 1 : -keys.y, r = keys.x;
  const speed = state === 'drop' ? 14 : (me.prone ? 1.6 : crouch || scoped ? 3.5 : 10.1 * (slots[slot] ? 1 : 1.15)) * (Math.abs(me.z - 75) < 7 && Math.abs(me.x) > 4.5 && Math.abs(me.x + 80) > 4.5 && me.x < 250 ? 0.55 : 1);
  const boost = speed * (me.skill > 0 ? 1.2 : 1);
  const sliding = slide.t > 0, glide = sliding ? 4 + 14 * (slide.t -= dt) / 0.7 : 0;
  if (sliding) burst(me.g.position, 0xbca27a, 1, 0.22, 2, 1.5);
  if (f || r) me.emote = 0;
  const ease = Math.min(1, dt * (f || r ? 11 : 15));
  me.vx = (me.vx || 0) + ((fx * f - fz * r) * boost - (me.vx || 0)) * ease;
  me.vz = (me.vz || 0) + ((fz * f + fx * r) * boost - (me.vz || 0)) * ease;
  me.x += me.vx * dt * (sliding ? 0 : 1) + slide.dx * glide * dt;
  me.z += me.vz * dt * (sliding ? 0 : 1) + slide.dz * glide * dt;
  me.yaw = yaw;
  if (state === 'drop') {
    const g = groundAt(me);
    me.y = Math.max(g, me.y - (me.y > 35 ? 24 : clamp(me.y * 0.5, 5, 13)) * dt); // free fall, open, soft landing
    me.chute.visible = me.y <= 35;
    if (me.y === g) {
      state = 'play';
      me.chute.visible = false;
      me.landed = true;
      clock = 0;
      zoneWall.visible = true;
      collide(me);
    }
  } else {
    vy -= 20 * dt;
    if (jetting && fuel > 0 && me.alive && !me.down && state === 'play') {
      vy = Math.min(vy + 50 * dt, 8);
      fuel -= 38 * dt;
      me.prone = false;
      burst(me.g.position, 0xff9100, 1, 0.2, 6, 1);
    } else if (fuel < 100) fuel = Math.min(100, fuel + (me.y === 0 ? 30 : 8) * dt);
    const g = groundAt(me);
    me.y += vy * dt;
    if (me.y <= g || (vy < 0 && vy > -1.5 && me.y - g < 0.45)) me.y = g, vy = 0;
    collide(me);
  }
  animate(me, sprint || Math.hypot(keys.x, keys.y) > 0.1, dt, crouch || slide.t > 0);
}
/* ---------- Bot AI: 12 Hz tactical brain, per-frame movement and shooting ---------- */
// reaction s, hit chance, max burst, pause between bursts, gloo use, damage scale
const levels = [[0.85, 0.28, 2, 1.1, 0.2, 0.32], [0.5, 0.42, 4, 0.7, 0.55, 0.42], [0.3, 0.55, 5, 0.48, 0.85, 0.5]];
const lvl = () => levels[cfg.diff] || levels[1];
const botNames = ['BD_Sniper', 'DhakaKing', 'Mamun_FF', 'Rafi_Pro', 'Tiger_99', 'SylhetBoy', 'CTG_Boss', 'Khulna_OP', 'Barishal_X', 'Sakib_YT', 'Noor_Gaming', 'Rajshahi_77', 'Shuvo_FF', 'Tanvir_GG', 'Mehedi_BD', 'Pabna_Hunter'].sort(() => Math.random() - 0.5);
const rank = { mp40: 2, sg: 2, ak: 3, m4: 4, awm: 5 }, range = { sg: 16, mp40: 28, ak: 40, m4: 42, awm: 65 }, prefer = { sg: 5, mp40: 9, ak: 18, m4: 20, awm: 34 };
let nameAt = 0, radioAt = 0;
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z), flip = () => Math.random() < 0.5 ? -1 : 1;
function resetBot(b) {
  Object.assign(b, { tgt: null, hitBy: null, hitAt: 0, seen: 0, healing: 0, cover: null, goal: null, crouch: false, vy: 0, mx: 0, mz: 0, speed: 0, think: rand(0, 0.08), stuck: 0, detour: 0, meds: 1, gloos: Math.max(1, cfg.diff), path: [] });
  if (b.prop) b.prop.visible = false;
}
function botBuy(b) {
  resetBot(b);
  b.cash = Math.min(9000, (b.cash || 0) + 1500);
  const can = [['awm', 2500], ['m4', 1400], ['ak', 1200], ['sg', 1000], ['mp40', 800]].filter(o => o[1] <= b.cash);
  const [type, cost] = can[Math.random() < 0.7 ? 0 : Math.floor(rand(0, can.length))];
  b.cash -= cost;
  b.weapon = type;
  equip(b, type);
  b.shield = b.cash >= 600 ? (b.cash -= 600, 100) : 0;
  b.gloos = 1 + (cfg.diff > 0);
}
function radio(b, i) {
  if (mode !== 'cs' || b.team !== me.team || elapsed < radioAt || gap(b, me) > 35) return;
  radioAt = elapsed + 6;
  say(i, false, b.name);
}
const eye = new THREE.Vector3(), aimAt = new THREE.Vector3();
function sees(b, o) {
  eye.set(b.x, b.y + 1.45, b.z);
  aimAt.set(o.x, o.y + (o.prone ? 0.35 : 1.25), o.z).sub(eye);
  ray.near = 0;
  ray.far = aimAt.length();
  ray.set(eye, aimAt.normalize());
  return !ray.intersectObjects(solids).length;
}
function coverSpot(b, threat) {
  let spot = null, near = 16;
  for (const w of walls) {
    const d = gap(w, b);
    if (d >= near || (w.y0 ?? 0) > 1 || w.w > 5 || w.d > 5) continue;
    const l = gap(w, threat) || 1, off = Math.max(w.w, w.d) + 0.8;
    spot = { x: w.x + (w.x - threat.x) / l * off, z: w.z + (w.z - threat.z) / l * off };
    near = d;
  }
  return spot;
}
function botWall(b, t) {
  if (!(b.gloos > 0) || elapsed < (b.wallAt || 0)) return false;
  b.gloos--;
  b.wallAt = elapsed + 6;
  wall(b.x, b.z, Math.atan2(t.x - b.x, t.z - b.z));
  return true;
}
function goTo(b, p, speed = 5.5) {
  const d = gap(b, p);
  if (d > 0.7) b.mx = (p.x - b.x) / d, b.mz = (p.z - b.z) / d, b.speed = speed;
  return d;
}
function startHeal(b) {
  b.meds--;
  b.healing = 3;
  b.cover = null;
  if (!b.prop) {
    b.prop = new THREE.Group();
    if (Math.random() < 0.5) mesh(cupGeo, 0xb5651d, 0, 0, 0, b.prop);
    else box(0.28, 0.2, 0.14, 0xeeeeee, 0, 0, 0, b.prop), box(0.07, 0.15, 0.16, 0xd32f2f, 0, 0, 0, b.prop);
    b.prop.position.set(0, 1.62, 0.36);
    b.prop.traverse(o => { o.raycast = () => {}; });
    b.body.add(b.prop);
  }
  b.prop.visible = true;
  radio(b, 5);
}
function botLoot(b) {
  let want = null, near = 14;
  for (let i = loot.length - 1; i >= 0; i--) {
    const l = loot[i], k = l.kind, p = l.g.position;
    const useful = guns[k] ? rank[k] > (rank[b.weapon] || 0) : (k === 'vest' && b.shield < 50) || (k === 'helm' && !b.helm) || (k === 'med' && b.meds < 2) || (k === 'gloo' && b.gloos < 2);
    if (!useful || p.y > 0.5) continue;
    if (reach(l, b, 1.5)) {
      takeLoot(i);
      if (guns[k]) b.weapon = k, equip(b, k), b.path = b.home ? [inside(b.home), porch(b.home)] : [];
      else if (k === 'vest') b.shield = 100;
      else if (k === 'helm') b.helm = 1;
      else b[k === 'med' ? 'meds' : 'gloos']++;
      return null;
    }
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    if (d < near) near = d, want = p;
  }
  return want;
}
function brain(b) {
  const [react, , , , glooUse] = lvl(), live = state === 'play' && clock > 8;
  let t = null, best = range[b.weapon] || 24;
  if (live) for (const o of bots.concat(me)) {
    if (o === b || o.team === b.team || !o.alive || o.down || !o.landed || smoked(o) || smoked(b) || (o === me && me.cloak > 0 && gap(b, o) > 6)) continue;
    const d = gap(b, o) - (o === b.hitBy && elapsed - b.hitAt < 4 ? 20 : 0) - (o === b.tgt ? 4 : 0);
    if (d < best) best = d, t = o;
  }
  if (t !== b.tgt) {
    b.tgt = t;
    if (t) b.react = react * rand(0.8, 1.3), b.flank = Math.random() < 0.45 ? flip() : 0, radio(b, 1);
  }
  b.los = !!t && sees(b, t);
  const threat = t || (elapsed - b.hitAt < 3 ? b.hitBy : null);
  if (b.hitAt > b.seen) {
    b.seen = b.hitAt;
    b.strafe = flip();
    b.strafeUntil = elapsed + 0.8;
    if (b.hitBy && b.hp < 75 && Math.random() < glooUse) botWall(b, b.hitBy);
    else if (Math.random() < glooUse * 0.6 && !b.vy) b.vy = 6;
  }
  b.mx = b.mz = b.speed = 0;
  b.crouch = false;
  const next = zonePhases.find(p => clock < p[1]);
  const out = mode === 'br' && state === 'play' && Math.hypot(b.x, b.z) > (next && clock > next[0] - 8 ? Math.min(zone * 0.88, next[2] * 0.9) : zone * 0.88);
  b.outFor = out ? (b.outFor || 0) + 1 / 12 : 0;
  if (out) {
    if (b.outFor > 12 && gap(b, me) > 70) b.x *= 0.98, b.z *= 0.98; // unseen stragglers cannot stay trapped
    if (b.healing > 0) b.healing = 0, b.meds++, b.prop.visible = false;
    goTo(b, { x: 0, z: 0 }, 6.6);
    if (t && b.los) {
      const x = b.mx, z = b.mz, w = Math.sin(elapsed * 3) * 0.45;
      b.mx = x + z * w, b.mz = z - x * w;
    }
    return;
  }
  if (b.healing > 0) return void (b.crouch = true);
  if (b.hp < 40 && (threat || b.meds > 0)) {
    if (b.meds > 0 && (!threat || gap(b, threat) > 35)) return startHeal(b);
    if (!b.cover || elapsed > b.coverUntil + 2) {
      botWall(b, threat);
      b.cover = coverSpot(b, threat) || { x: b.x * 2 - threat.x, z: b.z * 2 - threat.z };
      b.coverUntil = elapsed + 3;
    }
    if (goTo(b, b.cover, 6.5) < 1 || elapsed > b.coverUntil || !sees(b, threat)) {
      b.mx = b.mz = 0;
      if (b.meds > 0) startHeal(b);
      else b.crouch = true;
    }
    return;
  }
  const fallen = mode === 'cs' && state === 'play' && bots.concat(me).find(o => o !== b && o.team === b.team && o.alive && o.down && gap(o, b) < 22);
  b.helping = null;
  if (fallen && (!t || gap(b, t) > 9)) {
    if (t) botWall(b, t);
    if (goTo(b, fallen, 6) < 1.8) b.mx = b.mz = 0, b.helping = fallen, b.crouch = true;
    return;
  }
  if (t && b.weapon) {
    const d = gap(b, t), to = Math.atan2(t.x - b.x, t.z - b.z), ideal = prefer[b.weapon];
    if (!b.los) {
      const a = to + b.flank * 0.9;
      b.mx = Math.sin(a), b.mz = Math.cos(a), b.speed = 5.2;
    } else {
      if (!(elapsed < b.strafeUntil)) b.strafe = flip(), b.strafeUntil = elapsed + rand(0.35, 1.1);
      const fwd = d > ideal * 1.3 ? 1 : d < ideal * 0.6 ? -1 : 0, side = b.strafe * 1.3 + b.flank * 0.5;
      b.mx = Math.sin(to) * fwd + Math.cos(to) * side, b.mz = Math.cos(to) * fwd - Math.sin(to) * side;
      const l = Math.hypot(b.mx, b.mz) || 1;
      b.mx /= l, b.mz /= l, b.speed = 4.2;
      if (d < 10 && (b.weapon === 'sg' || b.weapon === 'mp40') && !b.vy && Math.random() < 0.03 * (cfg.diff + 1)) b.vy = 6.5;
      if (d > 12 && Math.random() < 0.025 * (cfg.diff + 1)) b.crouchUntil = elapsed + 1.2;
      b.crouch = elapsed < b.crouchUntil;
    }
    return;
  }
  if (mode === 'br' && state !== 'wait') {
    const item = botLoot(b);
    if (item && (b.weapon || !b.path.length)) return void goTo(b, item);
  }
  if (b.path.length) {
    if (goTo(b, b.path[0]) < 0.9 || (b.pathTime = (b.pathTime || 0) + 0.08) > 7) b.path.shift(), b.pathTime = 0;
    return;
  }
  if (mode !== 'br') {
    if (state !== 'play') return;
    const lead = b.team === me.team && me.alive && !me.down ? me : bots.find(o => o.team === b.team && o.alive && !o.down && !o.dummy);
    if (lead && lead !== b && gap(b, lead) > 7) return void goTo(b, lead);
    if (!b.goal || gap(b, b.goal) < 2) b.goal = { x: (b.team === side ? 1 : -1) * rand(2, 24), z: 400 + rand(-14, 14) }, radio(b, 0);
  } else if (!b.goal || gap(b, b.goal) < 2 || Math.random() < 0.015) {
    const prey = live && Math.random() < 0.5 && bots.filter(o => o !== b && o.alive && o.landed).sort((p, q) => gap(b, p) - gap(b, q))[0];
    const r = state === 'wait' ? 14 : zone * 0.6;
    b.goal = prey ? { x: prey.x, z: prey.z } : { x: (state === 'wait' ? 300 : 0) + rand(-r, r), z: rand(-r, r) };
  }
  if (b.hitBy && elapsed - b.hitAt < 3) b.goal = { x: b.hitBy.x, z: b.hitBy.z };
  goTo(b, b.goal);
}
const shotDir = new THREE.Vector3();
/* ---------- Spatial combat audio: distance volume, stereo pan, muffling ---------- */
function spatial(x, z) {
  const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz);
  return { d, gain: Math.min(1, 14 / (d + 6)) ** 1.6 * clamp((75 - d) / 40, 0, 1), pan: clamp((-dx * Math.cos(yaw) + dz * Math.sin(yaw)) / (d + 1), -1, 1) * 0.9, cutoff: Math.max(700, 7000 - d * 70) };
}
function boomAt(x, z, range = 60, vol = 1) {
  const sp = spatial(x, z);
  if (sp.d >= range) return;
  sp.gain = vol * (1 - sp.d / range) ** 1.5;
  toneAt(sp, 110, 28, 0.6, 'sawtooth', 0.28);
  noiseAt(sp, 0.45, 0.22, 900);
}
function route(sp) {
  const f = ac.createBiquadFilter(), p = ac.createStereoPanner ? ac.createStereoPanner() : null;
  f.type = 'lowpass';
  f.frequency.value = sp.cutoff;
  if (p) {
    p.pan.value = sp.pan;
    f.connect(p);
    p.connect(bus());
  } else f.connect(bus());
  return f;
}
function toneAt(sp, from, to, dur, type, vol) {
  if (!ac || muted || !+cfg.sfx || sp.gain < 0.02) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol * sp.gain * cfg.sfx, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g);
  g.connect(route(sp));
  o.start();
  o.stop(t + dur);
}
function noiseAt(sp, dur, vol, freq) {
  if (!ac || muted || !+cfg.sfx || sp.gain < 0.02) return;
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  src.buffer = noiseBuf;
  f.type = 'lowpass';
  f.frequency.value = Math.min(freq, sp.cutoff);
  g.gain.setValueAtTime(vol * sp.gain * cfg.sfx, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f);
  f.connect(g);
  g.connect(route(sp));
  src.start();
  src.stop(t + dur);
}
function enemyShot(src, type) {
  const sp = spatial(src.x, src.z), p = gunProfiles[type] || gunProfiles.ak;
  toneAt(sp, p[0], p[1], p[2], p[3], p[4] * 1.2);
  noiseAt(sp, p[5], 0.3, p[6]);
}
function whiz(from, end, shooter) {
  const ex = end.x - from.x, ey = end.y - from.y, ez = end.z - from.z, len2 = ex * ex + ey * ey + ez * ez || 1;
  const t = clamp(((me.x - from.x) * ex + (me.y + 1.3 - from.y) * ey + (me.z - from.z) * ez) / len2, 0, 1);
  const px = from.x + ex * t, py = from.y + ey * t, pz = from.z + ez * t, d = Math.hypot(px - me.x, py - me.y - 1.3, pz - me.z);
  if (d < 3 && Math.hypot(shooter.x - me.x, shooter.z - me.z) > 5) toneAt(spatial(px, pz), 2900, 1300, 0.1, 'sine', 0.12 * (1 - d / 3) + 0.03);
}
function impactAt(point) {
  const sp = spatial(point.x, point.z);
  toneAt(sp, 1900, 650, 0.07, 'square', 0.1);
  noiseAt(sp, 0.06, 0.2, 3500);
  burst(point, 0xffc14d, 4, 0.04, 14, 4);
}
function stepAt(b) {
  const sp = spatial(b.x, b.z);
  if (sp.d < 32) noiseAt(sp, 0.07, 0.35, 500);
}
function botFire(b, t) {
  const [, aim, len, pause, , scale] = lvl(), d = gap(b, t), type = b.weapon;
  if (!type) {
    if (d < 2) b.cool = 1, hurt(t, 8, b);
    return;
  }
  if (d > range[type]) return;
  const single = type === 'sg' || type === 'awm';
  if (!(b.burst > 0)) b.burst = single ? 1 : Math.ceil(rand(1, len));
  b.cool = --b.burst > 0 ? guns[type][2] + 0.02 : pause * rand(0.7, 1.4) + (single ? guns[type][2] : 0);
  const stance = t === me ? (me.prone ? 0.2 : crouch ? 0.12 : 0) + (me.y > 0.4 ? 0.12 : 0) : 0;
  const hit = Math.random() < (type === 'sg' ? aim * 1.3 * (1 - d / 18) : aim * (1 - d / 100)) - stance;
  const from = new THREE.Vector3(b.x, b.y + (b.crouch ? 1.05 : 1.4), b.z), end = new THREE.Vector3(t.x, t.y + (t.prone ? 0.35 : 1.2), t.z);
  if (!hit) end.x += rand(0.5, 1.4) * flip(), end.y += rand(-0.6, 0.8), end.z += rand(0.5, 1.4) * flip();
  const far = gap(b, me) > 45;
  let blocked = null;
  if (shields.length) {
    ray.set(from, shotDir.copy(end).sub(from).normalize());
    ray.near = 0;
    ray.far = from.distanceTo(end);
    blocked = ray.intersectObjects(shields.map(q => q.m))[0];
    if (blocked) end.copy(blocked.point);
  }
  tracer(from, end, far);
  b.recoil = 0.14;
  enemyShot(b, type);
  if (blocked) return impactAt(end);
  whiz(from, end, b);
  if (!hit) return;
  b.used = guns[type][0];
  hurt(t, (type === 'sg' ? 70 : type === 'awm' ? 110 : guns[type][1]) * scale * (far && t !== me ? 0.6 : 1), b);
  b.used = '';
}
const setDiff = () => document.querySelectorAll('[data-diff]').forEach(x => x.classList.toggle('on', +x.dataset.diff === +cfg.diff));
document.querySelectorAll('[data-diff]').forEach(x => {
  x.onclick = () => {
    cfg.diff = +x.dataset.diff;
    document.querySelector('[data-k="diff"]').value = cfg.diff;
    localStorage.setItem('bi-cfg', JSON.stringify(cfg));
    setDiff();
  };
});
document.querySelector('[data-k="diff"]').addEventListener('input', e => { cfg.diff = +e.target.value; setDiff(); });
setDiff();

function updateBot(b, dt) {
  if (b.remote) return animate(b, Math.hypot(b.x - b.g.position.x, b.z - b.g.position.z) > 0.02, dt, b.crouch);
  if (b.dummy) {
    if (b.mover) b.z = b.home.z + Math.sin(elapsed * 1.2 + b.phase) * 10;
    return animate(b, !!b.mover, dt, false);
  }
  if (b.down) return crawl(b, dt);
  if (b.chute.visible) {
    const p = b.path[0];
    if (p && gap(b, p) > 0.5) {
      const v = Math.min(14 * dt, gap(b, p));
      b.yaw = Math.atan2(p.x - b.x, p.z - b.z);
      b.x += Math.sin(b.yaw) * v;
      b.z += Math.cos(b.yaw) * v;
    }
    b.y = Math.max(0, b.y - 8 * dt);
    if (!b.y) b.landed = true, b.chute.visible = false;
    return animate(b, false, dt);
  }
  if (state !== 'wait' && !b.jumped && mode === 'br') return;
  b.cool -= dt;
  if (mode === 'br') {
    const d = gap(b, me);
    b.g.visible = d < 130;
    b.body.visible = d < (cfg.low ? 20 : cfg.q === 'SMOOTH' ? 28 : 55) / (1 + detail * 0.3);
    b.lod.visible = !b.body.visible;
  }
  if ((b.think -= dt) <= 0) b.think = 1 / 12, brain(b);
  if (b.healing > 0 && (b.healing -= dt) <= 0) b.hp = Math.min(100, b.hp + 50), b.prop.visible = false;
  if (b.helping && b.helping.down && (b.helping.reviving += dt) > 4) revive(b.helping), b.helping = null;
  const speed = b.healing > 0 ? 0 : b.crouch ? Math.min(2.6, b.speed) : b.speed, moving = speed > 0;
  if (moving) {
    const turn = (b.detour -= dt) > 0, ox = b.x, oz = b.z;
    const k = Math.min(1, dt * 9);
    b.vx = (b.vx || 0) + ((turn ? b.mz * b.dodge : b.mx) * speed - (b.vx || 0)) * k;
    b.vz = (b.vz || 0) + ((turn ? -b.mx * b.dodge : b.mz) * speed - (b.vz || 0)) * k;
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    collide(b);
    if (Math.hypot(b.x - ox, b.z - oz) < speed * dt * 0.3) b.stuck += dt;
    else b.stuck = 0;
    if (b.stuck > 0.35) b.stuck = 0, b.detour = 0.8, b.dodge = flip(), b.vy = b.vy || 6;
  }
  if (!moving) b.vx = b.vz = 0;
  const floor = groundAt(b);
  if (b.vy || b.y > floor) {
    b.vy -= 20 * dt;
    b.y += b.vy * dt;
    if (b.y <= floor) b.y = floor, b.vy = 0;
  }
  const t = b.tgt && b.tgt.alive && !b.tgt.down ? b.tgt : null;
  const face = t && b.los ? Math.atan2(t.x - b.x, t.z - b.z) : moving ? Math.atan2(b.mx, b.mz) : b.yaw;
  b.yaw += Math.atan2(Math.sin(face - b.yaw), Math.cos(face - b.yaw)) * Math.min(1, dt * 11);
  if (t && b.los && !(b.healing > 0) && state === 'play' && (b.react -= dt) <= 0 && b.cool <= 0) botFire(b, t);
  animate(b, moving, dt, b.crouch);
}
function updateMatch(dt) {
  clock += dt;
  zone = zoneInfo(clock).r;
  zoneWall.scale.set(zone, 1, zone);
  for (const s of bots.concat(me)) if (s.alive && s.landed && Math.hypot(s.x, s.z) > zone) {
    s.zoneTick = (s.zoneTick || 0) + dt;
    if (s.zoneTick > 1) s.zoneTick = 0, hurt(s, 6);
  }
  if (clock > dropAt) {
    dropAt = Infinity; // one drop per match
    callAirdrop(rand(-zone, zone) * 0.5, rand(-zone, zone) * 0.5);
  }
  for (const l of loot) if (l.air && l.g.position.y > 0) {
    l.g.position.y = Math.max(0, l.g.position.y - 6 * dt);
    if (!l.g.position.y && l.chute) l.chute.visible = false;
  }
  pickup();
  for (let i = shields.length - 1; i >= 0; i--) {
    const s = shields[i];
    if ((s.life -= dt) > 0) continue;
    scene.remove(s.m);
    solids.splice(solids.indexOf(s.m), 1);
    walls.splice(walls.findIndex(w => w.m === s.m), 1);
    shields.splice(i, 1);
  }
}
const map = $('map').getContext('2d');
function hud() {
  const alive = bots.filter(b => b.alive).length + (me.alive ? 1 : 0);
  $('top').textContent = state === 'wait' ? `Match starts in ${Math.ceil(timer)}s` : state === 'plane' ? 'Drag to look around, then eject' : state === 'drop' ? 'Steer with the left stick' : '';
  $('count').textContent = `Alive: ${alive} | Kills: ${kills}`;
  $('map').hidden = mode !== 'br' && mode !== 'cs';
  if (mode === 'br' && state === 'play') $('top').textContent = zoneInfo(clock).text;
  if (mode !== 'br') $('top').textContent = `${mode === 'cs' ? 'Clash Squad' : mode === 'train' ? 'Training Ground' : '1v1'}  ${score[0]} : ${score[1]}${state === 'buy' ? '  Buy ' + Math.ceil(timer) + 's' : ''}`;
  $('frag').textContent = 'Frag ' + frags;
  $('smoke').textContent = 'Smoke ' + smokes;
  $('drive').hidden = !car && !(mode === 'br' && state === 'play' && nearCar());
  $('drive').textContent = car ? 'Exit' : (nearCar() || {}).cng ? 'Drive CNG' : 'Drive';
  $('gas').hidden = $('brake').hidden = $('horn').hidden = !car;
  $('scope').title = ['Iron', 'Red dot', '4x', '8x'][me.zoom];
  $('gear2').textContent = '';
  $('lowhp').classList.toggle('on', me.alive && me.hp > 0 && me.hp < 30 && state === 'play');
  $('shopbtn').hidden = !(state === 'buy' && $('buy').hidden);
  $('trayb').classList.toggle('alert', uavReady || strikeReady);
  $('joyhint').hidden = state === 'plane';
  $('hookn').textContent = hookCd > 0 ? Math.ceil(hookCd) : '';
  $('jetn').textContent = Math.round(fuel);
  $('cloakn').textContent = me.cloak > 0 ? Math.ceil(me.cloak) : cloakCd > 0 ? Math.ceil(cloakCd) : '';
  $('uav').hidden = !uavReady && uavT <= 0;
  $('strike').hidden = !strikeReady;
  $('uavn').textContent = uavT > 0 ? Math.ceil(uavT) : '';
  $('epf').style.width = me.ep + '%';
  $('hpf').style.width = Math.max(0, me.hp) + '%';
  $('skill').textContent = me.skill > 0 ? 'ON' : me.cd > 0 ? Math.ceil(me.cd) : 'Skill';
  $('stats').textContent = `❤ ${Math.max(0, Math.ceil(me.hp))}  🛡 ${Math.ceil(me.shield)}  ⛑${me.helm} 🦺${me.vest} 🔭${$('scope').title}${reloading > 0 ? '  ⟳ reloading' : ''}`;
  slots.forEach((w, i) => { $('slot' + i).textContent = w ? `${guns[w.type][0]} ${w.mag}/${w.res}` : 'Empty'; });
  [0, 1, 2].forEach(i => $('slot' + i).classList.toggle('on', i === slot));
  $('medn').textContent = meds;
  $('gloon').textContent = gloos;
  $('combat').hidden = state === 'plane' || state === 'drop' || !!car;
  $('eject').hidden = state !== 'plane';
  $('pick').hidden = !loot.some(l => guns[l.kind] && reach(l, me, 1.8));
  map.clearRect(0, 0, 110, 110);
  const dot = (x, z, r, color) => {
    map.fillStyle = color;
    map.beginPath();
    map.arc(55 + x * 0.29, 55 + z * 0.29, r, 0, 7);
    map.fill();
  };
  dot(0, 0, 50, '#5d9a3c');
  map.fillStyle = '#2a8fd0';
  map.fillRect(8, 75, 94, 4);
  map.fillStyle = '#fff';
  map.font = '8px sans-serif';
  [['ঘড়ির টাওয়ার', 6, 34], ['কন্টেইনার ইয়ার্ড', 46, 44], ['ইটভাটা', 68, 22], ['টং বাজার', 46, 62], ['পদ্মা সেতু', 52, 90], ['ধানক্ষেত', 4, 64]].forEach(t => map.fillText(...t));
  map.strokeStyle = '#fff';
  map.beginPath();
  map.arc(55, 55, zone * 0.29, 0, 7);
  map.stroke();
  if (red) dot(red.x, red.z, 9, 'rgba(255,40,40,.5)');
  if (uavT > 0) for (const b of bots) if (b.alive && b.landed) dot(b.x, b.z, 2 + Math.abs(Math.sin(elapsed * 6)) * 2, '#ff2e2e');
  radar();
}

/* ---------- Main loop ---------- */
let boom = 6, farCur = 200, fogMul = 2.4, detail = 0, due = 0, frames = 0, since = 0, hudTick = 0;
const _head = new THREE.Vector3(), _to = new THREE.Vector3();
function think(b, dt) {
  b.acc = (b.acc || 0) + dt;
  if (!b.remote && b.acc < (cfg.low ? 1 / 12 : 1 / 16) && Math.hypot(b.x - me.x, b.z - me.z) > 30) return;
  const lx = b.x, lz = b.z;
  updateBot(b, b.acc);
  if (b.alive && b.y < 0.3 && Math.hypot(b.x - lx, b.z - lz) > 0.02 && (b.stepT = (b.stepT || 0) - b.acc) <= 0) {
    b.stepT = 0.34;
    stepAt(b);
  }
  b.acc = 0;
}
const time = new THREE.Clock(), look = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  if (innerHeight > innerWidth || document.hidden) return;
  const now = performance.now();
  if (now < due - 6) return;
  due = Math.max(due + 1000 / (state === 'lobby' ? Math.min(cfg.fps, 30) : cfg.fps), now);
  frames++;
  if (now - since > 500) {
    const rate = Math.round(frames * 1000 / (now - since));
    $('fps').textContent = `${rate} FPS, ${renderer.info.render.calls} draw calls`;
    if (state === 'lobby') $('badge').textContent = `⚡ ULTRA-LITE · ${rate} FPS`;
    frames = 0;
    since = now;
  }
  const real = Math.min(time.getDelta(), 0.05), dt = real * (slow > 0 ? 0.25 : 1);
  if (slow > 0 && (slow -= real) <= 0) finish(true);
  if (state === 'lobby') {
    me.yaw = lobbySpin;
    animate(me, false, dt, false);
    if (mate) {
      mate.yaw = lobbySpin;
      animate(mate, false, dt, false);
    }
    camera.position.set(-300, 1.9, 4.6);
    camera.lookAt(-300, 1.2, 0);
  } else if (state !== 'end' && ($('settings').hidden || conn)) {
    me.cool -= dt;
    const w = slots[slot];
    if (reloading > 0 && (reloading -= dt) <= 0 && w) {
      const n = Math.min(cap(w.type) - w.mag, w.res);
      w.mag += n;
      w.res -= n;
    }
    if (mode === 'br' && state !== 'wait') {
      timer += dt;
      plane.position.set(-170 + timer * 24, 70, 0);
      plane.rotation.y = Math.PI / 2;
      plane.visible = timer < 15;
      bots.forEach(b => { if (!b.jumped && timer >= b.jumpAt) botJump(b); });
      if (state === 'plane' && timer > 14) jumpOut();
    }
    if (state !== 'plane' && state !== 'buy' && me.alive) car ? drive(dt) : movePlayer(dt);
    throwables(dt);
    tick(dt);
    if (state !== 'buy' && state !== 'round') bots.forEach(b => { if (b.alive) think(b, dt); });
    else if ((timer -= dt) <= 0) state === 'buy' ? fight() : startRound();
    if (conn && (sync -= dt) <= 0) {
      sync = 0.07;
      send({ t: 's', x: me.x, z: me.z, y: me.y, a: me.yaw, c: crouch, pr: me.prone, k: me.cloak > 0, g: slots[slot] && slots[slot].type });
    }
    if (state === 'wait' && (timer -= dt) <= 0) boardPlane();
    if (state === 'play' && mode === 'br') updateMatch(dt);
    if (state === 'play' && firing && !car) shoot();
    const flying = state === 'plane', p = flying ? plane.position : car ? me.g.position : camPivot.lerp(me.g.position, camPivot.distanceToSquared(me.g.position) > 9 ? 1 : Math.min(1, dt * 18));
    const dist = flying ? 26 : car ? 9 : scoped ? 2.2 : 5.5, side = flying ? 0 : 0.9;
    dir.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    camera.position.copy(p).addScaledVector(dir, -dist);
    camera.position.x -= Math.cos(yaw) * (side + (flying ? 0 : lean * 1.1));
    camera.position.z += Math.sin(yaw) * (side + (flying ? 0 : lean * 1.1));
    camera.position.y += flying ? 6 : me.prone ? 0.8 : slide.t > 0 ? 1.1 : crouch ? 1.6 : 2.1;
    camera.position.y = Math.max(0.4, camera.position.y);
    if (!flying) {
      const head = _head.set(p.x - Math.cos(yaw) * lean * 0.7, p.y + (me.prone ? 0.8 : 1.7), p.z + Math.sin(yaw) * lean * 0.7), to = _to.copy(camera.position).sub(head), len = to.length();
      ray.set(head, to.normalize());
      ray.near = 0;
      ray.far = len + 0.3;
      const hit = ray.intersectObjects(solids)[0];
      const want = hit ? Math.max(0.25, hit.distance - 0.3) : len;
      boom = want < boom ? want : boom + (want - boom) * Math.min(1, dt * 6);
      camera.position.copy(head).addScaledVector(to, boom);
      me.g.visible = (me.alive || me.fall > 0) && !car && boom > 0.9;
    }
    if (!flying && !car && !scoped) camera.position.y += Math.sin(me.walk * 2) * 0.035 * (me.blend || 0);
    if (shake > 0) {
      camera.position.x += rand(-1, 1) * shake * 0.4;
      camera.position.y += rand(-1, 1) * shake * 0.4;
      shake = Math.max(0, shake - dt * 1.5);
    }
    camera.lookAt(look.copy(camera.position).add(dir));
    const fov = slow > 0 ? 42 : scoped && !flying ? [48, 40, 18, 9][slots[slot]?.type === 'awm' ? 3 : me.zoom] : 68 + speedFx * 10;
    if (Math.abs(camera.fov - fov) > 0.05) camera.fov = scoped || slow > 0 ? fov : camera.fov + (fov - camera.fov) * Math.min(1, dt * 9), camera.updateProjectionMatrix();
    if ((hudTick -= dt) <= 0) hudTick = 0.1, hud();
  }
  const focus = state === 'plane' ? plane.position : me.g.position;
  sun.position.set(focus.x + sunOff.x, sunOff.y, focus.z + sunOff.z);
  sun.target.position.set(focus.x, 0, focus.z);
  effects(dt);
  updateFlight();
  zoneWarning();
  liveExtras();
  renderView(dt);
  postFx(dt);
}
let uid = localStorage.getItem('bi-uid');
if (!uid) localStorage.setItem('bi-uid', uid = String(Math.floor(rand(1e7, 1e8))));
const total = { m: saved('m'), k: saved('k'), w: saved('w') };
$('uid').textContent = 'UID ' + uid;
$('lvl').textContent = 'Lv. ' + (1 + Math.floor(total.k / 10));
$('gold').textContent = saved('gold');
showRank();
$('gems').textContent = total.w * 5;
$('copy').onclick = () => {
  if (!navigator.clipboard) return;
  navigator.clipboard.writeText(uid).then(() => { $('copy').textContent = 'Copied'; }, () => {});
};
$('avatar').onclick = () => {
  $('stat').textContent = `UID ${uid}\nMatches ${total.m}\nKills ${total.k}\nBooyahs ${total.w}\nK/D ${(total.k / Math.max(1, total.m - total.w)).toFixed(2)}`;
  $('profile').hidden = false;
};
$('close').onclick = () => { $('profile').hidden = true; };
for (const [tab, panel] of [['tabVault', 'vault'], ['tabWeapon', 'weapons']]) $(tab).onclick = () => {
  const open = !$(panel).hidden;
  $('vault').hidden = panel !== 'vault' || open;
  $('weapons').hidden = panel !== 'weapons' || open;
};
document.querySelectorAll('[data-gun]').forEach(b => { b.onclick = () => equip(me, b.dataset.gun); });
const helmets = [0xffc43d, 0xeeeeee, 0x7b1fa2, 0x3c4434];
let helmet = 0;
$('helmet').onclick = () => { me.helmet.material = helmetMat(helmets[helmet++ % 4]); };
const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: { t: { value: 0 }, hor: { value: new THREE.Color(0xd9ad84) }, top: { value: new THREE.Color(0x1447ad) }, sc: { value: new THREE.Color(0xffbf66) }, sd: { value: new THREE.Vector3(30, 60, 20).normalize() } },
  vertexShader: 'varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform float t;uniform vec3 hor,top,sc,sd;varying vec3 d;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
  float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
  void main(){vec3 v=normalize(d);
  vec3 c=mix(hor,top,pow(max(v.y,0.),.5));
  vec2 p=v.xz/(v.y+.15)*2.+t*.02;
  float k=n(p)*.55+n(p*2.3)*.3+n(p*5.1)*.15;
  c=mix(c,vec3(1.,.95,.9),smoothstep(.5,.8,k)*smoothstep(0.,.2,v.y));
  float s=max(dot(v,sd),0.);
  c+=sc*(pow(s,900.)*6.+pow(s,24.)*.4);
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`
}));
const envScene = new THREE.Scene();
envScene.add(sky.clone());
const pmrem = new THREE.PMREMGenerator(renderer);
if (!cfg.low) scene.environment = pmrem.fromScene(envScene, 0, 0.1, 1000).texture;
scene.add(sky);
const foam = mesh(new THREE.RingGeometry(181, 185, 80), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true }), 0, -0.4, 0, scene, false);
foam.rotation.x = -Math.PI / 2;
const stripes = canvasTex(256, '#246', (x, n) => speckle(x, n, 60, ['#9df'], 3, 60), 1);
stripes.repeat.set(40, 2);
Object.assign(zoneWall.material, { map: stripes, opacity: 0.45, blending: THREE.AdditiveBlending });
const particles = [], spare = [], fxMats = {};
function burst(at, color, count, size = 0.05, gravity = 12, speed = 3) {
  const m = fxMats[color] || (fxMats[color] = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
  const limit = (cfg.low ? 20 : cfg.q === 'SMOOTH' ? 35 : 100) >> detail;
  for (let i = 0; i < count && particles.length < limit; i++) {
    const q = spare.pop() || { p: new THREE.Mesh(sphere, m), v: new THREE.Vector3() };
    if (!q.p.parent) scene.add(q.p);
    q.p.visible = true;
    q.p.material = m;
    q.p.position.copy(at);
    q.p.scale.setScalar(size);
    q.v.set(rand(-speed, speed), rand(0, speed), rand(-speed, speed));
    q.gravity = gravity;
    q.life = gravity < 0 ? 2 : 0.4;
    particles.push(q);
  }
}
let elapsed = 0, smoke = 0;
function effects(dt) {
  elapsed += dt;
  weatherTick(dt);
  adapt(dt);
  sky.position.copy(camera.position);
  sky.material.uniforms.t.value = elapsed;
  drawHitDir();
  tagStep();
  beaconMat.opacity = 0.25 + 0.4 * Math.abs(Math.sin(elapsed * 3));
  waves.offset.set(elapsed * 0.02, elapsed * 0.012);
  foam.material.opacity = 0.4 + Math.sin(elapsed * 1.8) * 0.25;
  stripes.offset.y = -elapsed * 0.4;
  canopies.forEach((c, i) => { c.rotation.z = Math.sin(elapsed * 1.4 + i) * 0.035; });
  flash.intensity = Math.max(0, flash.intensity - 600 * dt);
  if ((smoke -= dt) <= 0) {
    smoke = 0.2;
    for (const l of loot) l.g.visible = l.air || Math.hypot(l.g.position.x - camera.position.x, l.g.position.z - camera.position.z) < 45;
  }
  for (let i = particles.length - 1; i >= 0; i--) {
    const q = particles[i];
    q.v.y -= q.gravity * dt;
    q.p.position.addScaledVector(q.v, dt);
    if ((q.life -= dt) <= 0) q.p.visible = false, spare.push(q), particles.splice(i, 1);
  }
  for (const t of tracers) if ((t.life -= dt) <= 0) t.line.visible = t.muzzle.visible = false;
}
// shadow size, view distance (sharpness is the same on every preset)
const presets = { SMOOTH: [0, 200], STANDARD: [1024, 300], ULTRA: [2048, 600] };
function applySettings() {
  const [shadow, far] = presets[cfg.low ? 'SMOOTH' : cfg.q] || presets.SMOOTH;
  renderer.setPixelRatio(Math.max(1, Math.min(devicePixelRatio, cfg.low ? 1 : 1.5)));
  resize();
  const shadowOn = shadow > 0 && detail < 2 && !cfg.low;
  sun.castShadow = shadowOn;
  if (renderer.shadowMap.enabled !== shadowOn) {
    renderer.shadowMap.enabled = shadowOn;
    scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }
  if (shadow && sun.shadow.mapSize.x !== shadow) {
    sun.shadow.mapSize.set(shadow, shadow);
    if (sun.shadow.map) sun.shadow.map.dispose();
    sun.shadow.map = null;
  }
  camera.far = far * [1, 0.8, 0.65, 0.5][detail] * (cfg.low ? 0.85 : 1);
  camera.updateProjectionMatrix();
  farCur = far * [1, 0.8, 0.65, 0.5][detail] * (cfg.low ? 0.85 : 1);
  scene.fog.density = 0.9 / (far * 0.95 * fogMul);
  sky.scale.setScalar(Math.min(1, far * 0.9 / 500));
  tufts.count = (cfg.low ? 150 : cfg.q === 'SMOOTH' ? 500 : 3000) >> detail;
  $('fps').hidden = !cfg.show;
  localStorage.setItem('bi-cfg', JSON.stringify(cfg));
}
document.querySelectorAll('[data-k]').forEach(el => {
  const k = el.dataset.k, check = el.type === 'checkbox';
  el[check ? 'checked' : 'value'] = cfg[k];
  el.oninput = () => {
    cfg[k] = check ? el.checked : k === 'q' || k === 'weather' ? el.value : +el.value;
    applySettings();
  };
});
document.querySelectorAll('[data-tab]').forEach(b => {
  b.onclick = () => document.querySelectorAll('.tab').forEach(t => { t.hidden = t.id !== b.dataset.tab; });
});
$('gear').onclick = $('pause').onclick = () => {
  $('settings').hidden = false;
  firing = false;
};
$('done').onclick = () => { $('settings').hidden = true; };
document.addEventListener('pointerdown', () => { sound(); }, { once: true });
let note = 0;
setInterval(() => {
  if (state !== 'lobby') return;
  const f = [220, 277, 330, 440, 330, 277][note++ % 6];
  beep(f, f, 0.38, 'triangle', 0.07, cfg.music);
}, 400);
applySettings();
equip(me, 'ak');
/* ---------- Vehicles, gear and throwables ---------- */
Object.assign(me, { vest: 0, helm: 0, zoom: 0, boost: 0, prone: false });
let car = null, gas = false, brake = false, frags = 0, smokes = 0, aim = null;
const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.45, 14).rotateZ(Math.PI / 2);
const cars = [[14, 1.5], [-70, -1.5], [1.5, -60], [-1.5, 110]].map(([x, z], i) => {
  const g = new THREE.Group();
  box(2.2, 0.7, 4, 0x56633a, 0, 0.95, 0, g);
  box(2.1, 0.35, 1.3, 0x3f5f8a, 0, 1.45, 1.2, g);
  box(2, 0.7, 0.1, 0x9fd8ff, 0, 1.85, 0.5, g);
  for (const k of [-1, 1]) {
    box(0.12, 1.1, 0.12, 0x111111, k, 1.85, -1.4, g);
    box(0.12, 0.12, 1.9, 0x111111, k, 2.35, -0.45, g);
    for (const j of [-1.3, 1.3]) mesh(wheelGeo, 0x22262b, k * 1.2, 0.55, j, g);
  }
  const c = { g, x, z, y: 0, v: 0, yaw: i < 2 ? Math.PI / 2 : 0 };
  g.position.set(x, 0, z);
  g.rotation.y = c.yaw;
  scene.add(g);
  return c;
});
const nearCar = () => cars.find(c => Math.hypot(c.x - me.x, c.z - me.z) < 3.5 && me.y < 1);
function drive(dt) {
  car.v = clamp(car.v + ((gas ? 18 : 0) - (brake ? 22 : 0) - car.v * 0.5) * dt, -8, car.cng ? 20 : 26);
  car.yaw -= keys.x * (car.cng ? 2.4 : 1.8) * dt * clamp(car.v / 6, -1, 1);
  const x = car.x + Math.sin(car.yaw) * car.v * dt, z = car.z + Math.cos(car.yaw) * car.v * dt;
  car.x = x;
  car.z = z;
  collide(car);
  if (Math.hypot(car.x - x, car.z - z) > 0.01) car.v *= -0.3;
  for (const b of bots) if (b.alive && b.landed && Math.abs(car.v) > 6 && Math.hypot(b.x - car.x, b.z - car.z) < 2.4) hurt(b, Math.abs(car.v) * 7, me);
  if ((hum -= dt) <= 0) {
    hum = car.cng ? 0.1 : 0.14;
    beep(55 + Math.abs(car.v) * (car.cng ? 7 : 4), 50 + Math.abs(car.v) * 3, 0.12, car.cng ? 'square' : 'sawtooth', 0.045);
  }
  if (Math.abs(car.v) > 3 && (puffT -= dt) <= 0) {
    puffT = 0.06;
    tirePoint.set(car.x - Math.sin(car.yaw) * 1.5, 0.15, car.z - Math.cos(car.yaw) * 1.5);
    if (wet > 0.3) {
      burst(tirePoint, 0xbfd8ff, 2, 0.12, 9, 2.5);
      spawnRipple(tirePoint.x, tirePoint.z);
    }
    else burst(tirePoint, 0xbca27a, 1, 0.2, 2, 1.5);
  }
  Object.assign(me, { x: car.x, z: car.z, y: 0, yaw: car.yaw });
  yaw += Math.atan2(Math.sin(car.yaw - yaw), Math.cos(car.yaw - yaw)) * Math.min(1, dt * 2);
  car.g.position.set(car.x, 0, car.z);
  car.g.rotation.y = car.yaw;
  me.g.position.set(me.x, 0, me.z);
}
press('drive', () => {
  if (car) {
    me.x += 2.5;
    collide(me);
    car.v = 0;
    car = null;
  } else {
    car = nearCar() || null;
    firing = scoped = me.prone = false;
  }
});
for (const [id, set] of [['gas', v => { gas = v; }], ['brake', v => { brake = v; }]]) {
  press(id, e => { $(id).setPointerCapture(e.pointerId); set(true); });
  for (const type of ['pointerup', 'pointercancel']) $(id).addEventListener(type, () => set(false));
}
press('prone', () => { if (me.down) return; me.prone = !me.prone; crouch = false; });
function gear(k) {
  const level = 1 + Math.floor(rand(0, 3));
  if (k === 'helm' || k === 'vest') {
    me[k] = Math.max(me[k], level);
    feed(`Picked up Lv.${level} ${k === 'helm' ? 'Helmet' : 'Vest'}`);
  } else if (k === 'drink') me.boost = 60;
  else if (k === 'bag') {
    const lv = 1 + Math.floor(rand(0, 3));
    if (lv > me.bagLv) setBag(me, lv);
    feed(`Picked up Lv.${lv} Backpack`);
  } else if (k === 'sil') me.sil = true, feed('Silencer equipped');
  else if (k === 'xmag') me.xmag = true, feed('Extended mag equipped');
  else if (k === 'mush') {
    me.ep = Math.min(100, me.ep + 40);
    me.hp = Math.min(100, me.hp + 25);
    floatText('+ চা পাওয়ার!');
  }
  else if (k === 'scope') me.zoom = Math.min(3, me.zoom + 1);
  else if (k === 'frag') frags++;
  else if (k === 'smoke') smokes++;
  else return false;
  return true;
}
const nades = [], clouds = [];
const arc = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffeb3b }));
arc.frustumCulled = arc.visible = false;
scene.add(arc);
const smoked = s => clouds.some(c => Math.hypot(c.p.x - s.x, c.p.z - s.z) < 4);
const origin = () => [me.x, me.y + 1.6, me.z];
const velocity = () => [Math.sin(yaw) * Math.cos(pitch) * 17, 6 - Math.sin(pitch) * 14, Math.cos(yaw) * Math.cos(pitch) * 17];
function launch(kind, p, v, mine) {
  const m = mesh(sphere, kind === 'frag' ? 0x56633a : 0x9a9a92, ...p);
  m.scale.setScalar(0.16);
  nades.push({ m, kind, mine, fuse: 2.2, v: new THREE.Vector3(...v) });
}
for (const kind of ['frag', 'smoke']) {
  press(kind, e => {
    if (state !== 'play' || !me.alive || me.down || !(kind === 'frag' ? frags : smokes)) return;
    $(kind).setPointerCapture(e.pointerId);
    aim = kind;
  });
  $(kind).addEventListener('pointercancel', () => { aim = null; });
  $(kind).addEventListener('pointerup', () => {
    if (aim !== kind) return;
    aim = null;
    if (state !== 'play' || !me.alive) return;
    if (kind === 'frag') frags--;
    else smokes--;
    const p = origin(), v = velocity();
    launch(kind, p, v, true);
    send({ t: 'n', k: kind, p, v });
  });
}
function throwables(dt) {
  arc.visible = !!aim;
  if (aim) {
    const p = new THREE.Vector3(...origin()), v = new THREE.Vector3(...velocity()), points = [];
    for (let i = 0; i < 30 && p.y > 0; i++) {
      points.push(p.clone());
      v.y -= 18 * 0.07;
      p.addScaledVector(v, 0.07);
    }
    arc.geometry.dispose();
    arc.geometry.setFromPoints(points);
  }
  for (let i = nades.length - 1; i >= 0; i--) {
    const n = nades[i], p = n.m.position;
    n.v.y -= 18 * dt;
    p.addScaledVector(n.v, dt);
    if (p.y < 0.16) p.y = 0.16, n.v.y *= -0.4, n.v.x *= 0.6, n.v.z *= 0.6;
    if ((n.fuse -= dt) > 0) continue;
    scene.remove(n.m);
    nades.splice(i, 1);
    if (n.kind === 'smoke') clouds.push({ p: p.clone(), life: 10 });
    else {
      burst(p, 0xff8a00, 30, 0.35, 4, 9);
      boomAt(p.x, p.z);
      if (n.mine) for (const s of bots.concat(me)) {
        const d = p.distanceTo(s.g.position);
        if (d < 7 && (s === me || (s.team !== me.team && s.landed))) hurt(s, 130 * (1 - d / 7), s === me ? { name: 'Grenade' } : me);
      }
    }
  }
  for (let i = clouds.length - 1; i >= 0; i--) {
    burst(clouds[i].p, 0xb8bcc2, 1, 1.2, -0.2, 2.5);
    if ((clouds[i].life -= dt) <= 0) clouds.splice(i, 1);
  }
  if (me.boost > 0 && me.alive) {
    me.boost -= 4 * dt;
    me.hp = Math.min(100, me.hp + 4 * dt);
  }
}

/* ---------- CODM extras: slide, hitmarker, scorestreaks ---------- */
const slide = { t: 0, dx: 0, dz: 0 };
let streak = 0, uavReady = false, strikeReady = false, uavT = 0;
const strikes = [], rings = [], rockets = [], blast = new THREE.Vector3();
for (let i = 0; i < 3; i++) {
  const ring = mesh(new THREE.RingGeometry(3, 4, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff2e2e, transparent: true, opacity: 0.7, side: THREE.DoubleSide }), 0, 0.1, 0, scene, false);
  const rocket = box(0.3, 0.3, 2.2, glows.awm, 0, 0, 0, scene, false);
  rocket.rotation.x = Math.PI / 2;
  ring.visible = rocket.visible = false;
  ring.raycast = rocket.raycast = () => {};
  rings.push(ring);
  rockets.push(rocket);
}
function grantStreak(n) {
  if (n === 3) uavReady = true, feed('3 kills: UAV ready');
  if (n === 5) strikeReady = true, feed('5 kills: Predator Airstrike ready');
}
function hitmark(head) {
  const el = $('hit');
  el.className = '';
  void el.offsetWidth;
  el.className = head ? 'on head' : 'on';
  if (head) headX.animate?.([{ opacity: 1, transform: 'scale(1.6)' }, { opacity: 1, transform: 'scale(1)', offset: 0.4 }, { opacity: 0, transform: 'scale(1)' }], 260);
  beep(head ? 2600 : 2000, head ? 2600 : 2000, 0.04, 'square', 0.07);
}
function strikeUpdate(dt) {
  for (let i = strikes.length - 1; i >= 0; i--) {
    const k = strikes[i];
    rings[k.i].visible = rockets[k.i].visible = true;
    rings[k.i].position.set(k.x, 0.1, k.z);
    rings[k.i].scale.setScalar(1 + Math.sin(elapsed * 12) * 0.1);
    rockets[k.i].position.set(k.x, Math.max(0, k.t) * 45 + 1, k.z);
    if ((k.t -= dt) > 0) continue;
    rings[k.i].visible = rockets[k.i].visible = false;
    strikes.splice(i, 1);
    blast.set(k.x, 0.5, k.z);
    burst(blast, 0xff8a00, 30, 0.45, 4, 10);
    burst(blast, 0x555555, 6, 1.2, -0.3, 3);
    flash.position.set(k.x, 3, k.z);
    flash.intensity = 80;
    boomAt(k.x, k.z);
    for (const b of bots) {
      const d = Math.hypot(b.x - k.x, b.z - k.z);
      if (b.alive && b.landed && b.team !== me.team && d < 12) hurt(b, 40 + 130 * (1 - d / 12), me);
    }
  }
}
press('uav', () => {
  if (!uavReady || state !== 'play') return;
  uavReady = false;
  uavT = 15;
  feed('UAV online: enemies marked on the minimap');
  beep(600, 1400, 0.5, 'triangle', 0.15);
});
press('strike', () => {
  if (!strikeReady || state !== 'play') return;
  strikeReady = false;
  let target = null, best = 130;
  for (const b of bots) {
    const d = Math.hypot(b.x - me.x, b.z - me.z);
    if (b.alive && b.landed && b.team !== me.team && d < best) best = d, target = b;
  }
  const x = target ? target.x : me.x + Math.sin(yaw) * 30, z = target ? target.z : me.z + Math.cos(yaw) * 30;
  for (let i = 0; i < 3; i++) strikes.push({ i, t: 1.6 + i * 0.45, x: x + rand(-8, 8), z: z + rand(-8, 8) });
  feed('Predator Airstrike inbound');
  beep(200, 900, 0.6, 'sawtooth', 0.15);
});

/* ---------- Skill, aim assist, feedback and revive ---------- */
Object.assign(me, { ep: 0, skill: 0, cd: 0, emote: 0, down: false });
let headDrag = false, headHit = false, locked = null, debt = 0, touchAt = null, holding = false;
let firstBlood = false, chain = 0, roundKills = 0, lastKill = 0, popIndex = 0, bannerTimer;
const aimPoint = new THREE.Vector3(), popPoint = new THREE.Vector3();
const aura = mesh(new THREE.RingGeometry(0.7, 1.05, 32, 1, 0, 5.4), new THREE.MeshBasicMaterial({ color: 0xffc400, transparent: true, opacity: 0.8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0.08, 0, me.g, false);
aura.rotation.x = -Math.PI / 2;
aura.visible = false;
aura.raycast = () => {};
const pops = Array.from({ length: 14 }, () => document.body.appendChild(document.createElement('div')));
function popDamage(s, amount, head) {
  popPoint.set(s.x, s.y + 2.2, s.z).project(camera);
  if (popPoint.z > 1) return;
  const el = pops[popIndex++ % pops.length];
  el.textContent = '-' + Math.round(amount);
  el.style.fontSize = head ? '42px' : '22px';
  if (head && performance.now() > headVoiceAt) headVoiceAt = performance.now() + 3000, playVoice('headshot');
  el.style.left = (popPoint.x + 1) / 2 * innerWidth + rand(-25, 25) + 'px';
  el.style.top = (1 - popPoint.y) / 2 * innerHeight + rand(-10, 10) + 'px';
  el.className = '';
  void el.offsetWidth;
  el.className = head ? 'pop head' : 'pop';
}
function announce() {
  kills++;
  track('kills', 1);
  if (mode === 'br') grantStreak(++streak);
  roundKills++;
  chain = performance.now() - lastKill < 10000 ? chain + 1 : 1;
  lastKill = performance.now();
  const text = mode === 'cs' && aceSet.size === 4 ? 'ACE!' : chain > 1 ? ['DOUBLE KILL!', 'TRIPLE KILL!', 'RAMPAGE!', 'BOOYAH MAMA!'][Math.min(chain, 5) - 2] : headHit || (mode === 'duel' && me.lastHead) ? 'HEADSHOT MAMA!' : firstBlood ? '' : 'ফার্স্ট ব্লাড!';
  firstBlood = true;
  if (!text) return;
  $('banner').textContent = text;
  $('banner').classList.toggle('ace', text === 'ACE!');
  $('banner').hidden = true;
  void $('banner').offsetWidth;
  $('banner').hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { $('banner').hidden = true; }, 2200);
  $('banner').animate?.([{ filter: 'brightness(1)' }, { filter: 'brightness(1.5) drop-shadow(0 0 14px #ff6d00)' }], { duration: 320, iterations: 6, direction: 'alternate' });
  if (chain > 1) playVoice(chain === 2 ? 'double' : chain < 5 ? 'triple' : 'booyah');
  beep(400, 1000, 0.4, 'square', 0.15);
}
const mates = s => bots.concat(me).filter(o => o !== s && o.team === s.team && o.alive && !o.down);
function credit(s) {
  if (mode !== 'cs' || s.team === me.team || aceSet.has(s)) return;
  aceSet.add(s);
  cash = Math.min(9000, cash + 300);
  $('cash').textContent = cash;
  feed('+$300');
}
function knock(s, by) {
  if (by === me) credit(s);
  Object.assign(s, { down: true, prone: true, hp: 60, reviving: 0 });
  if (s === me) firing = scoped = false, me.emote = me.skill = 0;
  feed(`${by ? by.name : 'Zone'} knocked ${s.name}`);
  if (s !== me) radio(s, 3);
}
function revive(s) {
  Object.assign(s, { down: false, prone: false, hp: 40, reviving: 0 });
  feed(`${s.name} was revived`);
}
function approach(b, to, speed, dt) {
  b.yaw = Math.atan2(to.x - b.x, to.z - b.z);
  b.x += Math.sin(b.yaw) * speed * dt;
  b.z += Math.cos(b.yaw) * speed * dt;
  collide(b);
}
function crawl(b, dt) {
  const friend = mates(b)[0];
  if (friend && Math.hypot(friend.x - b.x, friend.z - b.z) > 1.5) approach(b, friend, 1, dt);
  animate(b, true, dt, false);
}
function assist(dt) {
  locked = null;
  if (!slots[slot] || !(firing || scoped) || state !== 'play' || !me.alive || me.down || car) return;
  if (!headDrag && performance.now() - lastLook < 120) return;
  camera.getWorldDirection(dir);
  let best = headDrag ? 0.975 : 0.99;
  const height = b => b.prone ? 0.35 : headDrag ? 1.93 : 1.3;
  for (const b of bots) {
    if (!b.alive || !b.g.visible || b.team === me.team) continue;
    aimPoint.set(b.x, b.y + height(b), b.z).sub(camera.position);
    if (aimPoint.length() > 60) continue;
    const match = aimPoint.normalize().dot(dir);
    if (match > best) best = match, locked = b;
  }
  if (!locked) return;
  aimPoint.set(locked.x, locked.y + height(locked), locked.z).sub(camera.position);
  const distance = aimPoint.length();
  ray.set(camera.position, aimPoint.normalize());
  ray.near = 0;
  ray.far = distance - 0.5;
  if (ray.intersectObjects(solids).length) {
    locked = null;
    return;
  }
  const pull = Math.min(1, dt * (headDrag ? 14 : 4)), turn = Math.atan2(aimPoint.x, aimPoint.z) - yaw;
  yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * pull;
  pitch += (-Math.asin(aimPoint.y) - pitch) * pull;
}
function tick(dt) {
  uavT -= dt;
  extras(dt);
  strikeUpdate(dt);
  me.cd -= dt;
  if (me.skill > 0) {
    me.skill -= dt;
    if (me.alive) me.hp = Math.min(100, me.hp + 5 * dt);
  }
  aura.visible = me.skill > 0;
  aura.rotation.z += dt * 4;
  if (debt > 0 && !firing) {
    const back = Math.min(debt, dt * 0.2);
    pitch += back;
    debt -= back;
  }
  assist(dt);
  const squad = mode === 'cs' && state === 'play';
  if (squad) for (const s of bots.concat(me)) if (s.alive && s.down && (s.hp -= 3 * dt) <= 0) hurt(s, 1, { name: 'Bleed-out' });
  const mate = squad && me.alive && !me.down && bots.find(b => b.team === me.team && b.alive && b.down && Math.hypot(b.x - me.x, b.z - me.z) < 2.2);
  $('revive').hidden = !mate;
  if (mate && holding && (mate.reviving += dt) >= 3) revive(mate);
  if (mate) $('revive').textContent = holding ? `Reviving ${Math.min(100, Math.round(mate.reviving / 3 * 100))}%` : 'Hold to revive';
}
press('skill', () => {
  if (me.cd > 0 || !me.alive || me.down) return;
  me.skill = 8;
  me.cd = 40;
  beep(300, 1200, 0.5, 'triangle', 0.15);
});
press('revive', e => { $('revive').setPointerCapture(e.pointerId); holding = true; });
for (const type of ['pointerup', 'pointercancel']) $('revive').addEventListener(type, () => { holding = false; });

/* ---------- Rank rewards, peek, red zone, attachments, backpack ---------- */
Object.assign(me, { sil: false, xmag: false });
let slow = 0, lean = 0, leanTarget = 0, red = null, redNext = rand(75, 110), redCount = 0, shake = 0, pickBlock = 0, heart = 0;
const cap = type => Math.round(guns[type][3] * (me.xmag ? 1.5 : 1));
function winSlow() {
  if (slow > 0 || state === 'end') return;
  slow = 2;
  firing = false;
}
function tagStep() {
  for (const b of bots) {
    let t = b.tag;
    if (!t) {
      t = b.tag = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, fog: false }));
      t.raycast = () => {};
      t.scale.set(1.9, 0.475, 1);
      b.g.add(t);
      if (b.remote || b.boss) setSkin(b, b.remote ? 0x1de9b6 : 0xffc107), b.helmet.material = helmetMat(0xffc43d);
    }
    const mate = mode === 'cs' && b.team === me.team, down = mate && b.down;
    t.visible = b.alive && (mate || gap(b, me) < 30);
    if (!t.visible) continue;
    t.material.depthTest = !mate; // only teammates show through walls
    t.position.y = b.down || b.prone ? 1.2 : 2.55;
    const text = down ? (b.reviving > 0 ? '✚ REVIVING ' : '✚ KNOCKED ') + b.name : `${b.remote ? '👑 [PRO]' : b.boss ? '[BOSS]' : '[BOT]'} ${b.name}`;
    if (text === t.userData.text) continue;
    t.userData.text = text;
    const c = document.createElement('canvas'), x = c.getContext('2d');
    c.width = 256;
    c.height = 64;
    x.font = '800 27px sans-serif';
    x.textAlign = 'center';
    x.lineWidth = 5;
    x.strokeStyle = '#000c';
    x.fillStyle = down ? '#ff5252' : b.remote ? '#00e5ff' : b.boss ? '#ffc43d' : '#aab0b8';
    x.strokeText(text, 128, 42, 250);
    x.fillText(text, 128, 42, 250);
    t.material.map?.dispose();
    t.material.map = new THREE.CanvasTexture(c);
    t.material.needsUpdate = true;
  }
}
function dmgArrow(by) {
  hitSrc = by;
  hitUntil = performance.now() + 1300;
}
for (const [id, v] of [['peekl', -1], ['peekr', 1]]) {
  press(id, e => { $(id).setPointerCapture(e.pointerId); leanTarget = v; });
  for (const type of ['pointerup', 'pointercancel']) $(id).addEventListener(type, () => { leanTarget = 0; });
}
const shells = Array.from({ length: 6 }, () => {
  const m = box(0.3, 0.3, 1.6, glows.awm, 0, 0, 0, scene, false);
  m.rotation.x = Math.PI / 2;
  m.visible = false;
  m.raycast = () => {};
  return { m, t: 0, x: 0, z: 0 };
});
function bomb(x, z) {
  blast.set(x, 0.5, z);
  burst(blast, 0xff8a00, 20, 0.4, 4, 8);
  const d = Math.hypot(me.x - x, me.z - z);
  boomAt(x, z, 45, 0.5);
  if (d < 40) shake = Math.max(shake, 1 - d / 40);
  for (const s of bots.concat(me)) if (s.alive && s.landed && Math.hypot(s.x - x, s.z - z) < 6) hurt(s, 35, { name: 'Red Zone' });
}
function extras(dt) {
  gadgets(dt);
  charFx(dt);
  lean += (leanTarget - lean) * Math.min(1, dt * 14);
  if (me.alive && me.hp > 0 && me.hp < 30 && state === 'play' && (heart -= dt) <= 0) {
    heart = 0.8;
    beep(70, 45, 0.16, 'sine', 0.5);
    setTimeout(() => beep(60, 40, 0.18, 'sine', 0.4), 170);
  }
  if (pingT > 0) {
    pingT -= dt;
    popPoint.copy(pingAt).project(camera);
    $('ping').hidden = pingT <= 0 || popPoint.z > 1;
    $('ping').style.left = (popPoint.x + 1) / 2 * innerWidth + 'px';
    $('ping').style.top = (1 - popPoint.y) / 2 * innerHeight + 'px';
  }
  if (mode === 'train') trainTick(dt);
  if (mode !== 'br' || state !== 'play') return;
  if (!red && redCount < redMax && zone > 40 && (redNext -= dt) <= 0) {
    redCount++;
    const a = rand(0, 6.3), r = rand(0, zone * 0.7);
    red = { x: Math.sin(a) * r, z: Math.cos(a) * r, t: 0, acc: 0 };
    feed('Red Zone marked: get out of the red area!');
  }
  if (red) {
    red.t += dt;
    if (red.t < 6) { if (Math.floor(red.t) !== Math.floor(red.t - dt) && Math.hypot(me.x - red.x, me.z - red.z) < 60) beep(500 + red.t * 80, 800, 0.2, 'square', 0.04); }
    else if (red.t < 16 && (red.acc += dt) > 0.9) {
      red.acc = 0;
      const s = shells.find(q => !q.m.visible);
      if (s) Object.assign(s, { x: red.x + rand(-22, 22), z: red.z + rand(-22, 22), t: 1 }), s.m.visible = true;
    } else if (red.t >= 16 && !shells.some(q => q.m.visible)) {
      red = null;
      redNext = rand(150, 210);
    }
  }
  for (const s of shells) if (s.m.visible) {
    s.t -= dt;
    s.m.position.set(s.x, Math.max(0, s.t) * 35 + 1, s.z);
    if (s.t <= 0) s.m.visible = false, bomb(s.x, s.z);
  }
}
const useMed = () => {
  if (meds && me.hp < 100) {
    meds--;
    me.hp = Math.min(100, me.hp + 60);
    beep(400, 800, 0.3, 'sine');
  }
};
const pack = [
  { n: 'Ammo', c: () => slots.reduce((t, w) => t + (w ? w.res : 0), 0), drop: () => { const w = slots.find(q => q && q.res >= 10); if (w) return w.res -= 10, 'ammo'; } },
  { n: 'Medkit', c: () => meds, use: useMed, drop: () => meds > 0 && (meds--, 'med') },
  { n: 'Gloo Wall', c: () => gloos, use: gloo, drop: () => gloos > 0 && (gloos--, 'gloo') },
  { n: 'Frag', c: () => frags, drop: () => frags > 0 && (frags--, 'frag') },
  { n: 'Smoke', c: () => smokes, drop: () => smokes > 0 && (smokes--, 'smoke') },
  { n: 'Silencer', c: () => +me.sil, drop: () => me.sil && (me.sil = false, 'sil') },
  { n: 'Ext. Mag', c: () => +me.xmag, drop: () => me.xmag && (me.xmag = false, slots.forEach(w => { if (w) w.mag = Math.min(w.mag, cap(w.type)); }), 'xmag') },
];
function renderPack() {
  $('packlist').innerHTML = pack.map((p, i) => `<div><span>${p.n} x${p.c()}</span>${p.use ? `<button data-use="${i}">Use</button>` : ''}<button data-drop="${i}">Drop</button></div>`).join('');
}
$('packlist').onclick = e => {
  const { use, drop } = e.target.dataset;
  if (use !== undefined) pack[use].use();
  if (drop !== undefined) {
    const kind = pack[drop].drop();
    if (kind) {
      addLoot(me.x + Math.sin(yaw) * 2.5, me.z + Math.cos(yaw) * 2.5, kind);
      loot[loot.length - 1].g.position.y = me.y;
      pickBlock = performance.now() + 2500;
    }
  }
  renderPack();
};
press('bag', () => { renderPack(); $('pack').hidden = false; });
$('packclose').onclick = () => { $('pack').hidden = true; };
const owned = new Set(JSON.parse(localStorage.getItem('bi-own') || '[]'));
function unlock(id, cost) {
  if (owned.has(id)) return true;
  const gold = saved('gold');
  if (!isFinite(cost)) {
    $('vmsg').textContent = 'Win this in Luck Royale';
    return false;
  }
  if (gold < cost) {
    $('vmsg').textContent = `Needs ${cost} Gold (you have ${gold})`;
    return false;
  }
  localStorage.setItem('bi-gold', gold - cost);
  localStorage.setItem('bi-own', JSON.stringify([...owned.add(id)]));
  $('gold').textContent = gold - cost;
  $('vmsg').textContent = '';
  return true;
}
const hex = c => '#' + c.toString(16).padStart(6, '0');
[[0xf57c00, 300], [0xc2185b, 500], [0x00acc1, 800], [0x6a1b9a, Infinity], [0xfdd835, Infinity], [0x006a4e, 400], [0x101214, 600], [0xffc107, 900], [0x1de9b6, 1200]].forEach(([c, cost]) => {
  const b = document.createElement('button');
  b.style.background = hex(c);
  b.textContent = owned.has('o' + c) ? '' : '🔒';
  b.title = isFinite(cost) ? `${cost} Gold` : 'Luck Royale only';
  b.dataset.id = 'o' + c;
  b.onclick = () => {
    if (!unlock('o' + c, cost)) return;
    b.textContent = '';
    setSkin(me, c);
  };
  $('skins').appendChild(b);
});
let gunMat = mats[0x2a2d33];
[[0xd4af37, 600], [0x00e5ff, 400], [0xb71c1c, 400], [0xe6a100, 700]].forEach(([c, cost]) => {
  const b = document.createElement('button');
  b.style.background = hex(c);
  b.textContent = owned.has('g' + c) ? '' : '🔒';
  b.title = `Gun skin, ${cost} Gold`;
  b.dataset.id = 'g' + c;
  b.onclick = () => {
    if (!unlock('g' + c, cost)) return;
    b.textContent = '';
    const next = c === 0xe6a100 ? tigerMat : new THREE.MeshStandardMaterial({ color: c, metalness: 0.9, roughness: 0.2, emissive: c, emissiveIntensity: 0.35 });
    me.gun.traverse(o => { if (o.isMesh && o.material === gunMat) o.material = next; });
    gunMat = next;
  };
  $('weapons').appendChild(b);
});

/* ---------- v2: weather, Luck Royale, missions, training, HUD editor, quick chat ---------- */
const sunOff = new THREE.Vector3(30, 60, 20), skyU = sky.material.uniforms, tmpC = new THREE.Color(), tmpV = new THREE.Vector3();
const weathers = {
  noon: { top: 0x1560c8, hor: 0xbfd8ee, sc: 0xfff2d0, dir: [20, 90, 15], light: 0xfff3d6, power: 2.8, hemi: 0xbfdcff, gc: 0x4a5a78, fog: 0x9fc2e4, mul: 2.4, exp: 1.0, wet: 0, lamp: 0, mist: 0, name: 'Sunny Noon' },
  sunset: { top: 0x2b3a8a, hor: 0xf4a259, sc: 0xffa040, dir: [90, 22, 30], light: 0xff9a4d, power: 2.2, hemi: 0xffc9a0, gc: 0x4b3a5a, fog: 0xe8b48a, mul: 1.8, exp: 1.1, wet: 0, lamp: 0.6, mist: 0, name: 'Golden Sunset' },
  mist: { top: 0x7f93a6, hor: 0xcfd8de, sc: 0xdde6f0, dir: [30, 40, 20], light: 0xdde6f0, power: 1.4, hemi: 0xdfe8f0, gc: 0x5a6a7a, fog: 0x93aec8, mul: 1.6, exp: 1.0, wet: 0.15, lamp: 0.3, mist: 0, name: 'Cloudy Morning' },
  rain: { top: 0x0b1426, hor: 0x2a3a52, sc: 0x9fb4e0, dir: [-20, 50, 10], light: 0x8fa8d8, power: 0.6, hemi: 0x3b4c6b, gc: 0x1a2030, fog: 0x1d2838, mul: 0.55, exp: 0.95, wet: 1, lamp: 1, mist: 0.12, rain: true, name: 'Rainy Night' }
};
let wx = weathers.noon;
function setWeather(key) {
  wx = weathers[key];
  feed('Weather: ' + wx.name);
  setTimeout(refreshEnv, 3500);
}
function weatherTick(dt) {
  const k = Math.min(1, dt * 0.7);
  skyU.top.value.lerp(tmpC.set(wx.top), k);
  skyU.hor.value.lerp(tmpC.set(wx.hor), k);
  skyU.sc.value.lerp(tmpC.set(wx.sc), k);
  tmpV.set(...wx.dir).normalize();
  skyU.sd.value.lerp(tmpV, k).normalize();
  sunOff.lerp(tmpV.multiplyScalar(70), k);
  sun.color.lerp(tmpC.set(wx.light), k);
  sun.intensity += (wx.power - sun.intensity) * k;
  hemi.color.lerp(tmpC.set(wx.hemi), k);
  hemi.groundColor.lerp(tmpC.set(wx.gc), k);
  renderer.toneMappingExposure += (wx.exp - renderer.toneMappingExposure) * k;
  scene.fog.color.lerp(tmpC.set(wx.fog), k);
  fogMul += (wx.mul - fogMul) * k;
  scene.fog.density = (state === 'plane' || state === 'drop' ? 0.3 : 1) * 0.9 / (farCur * 0.95 * fogMul);
  skyFx(k, dt);
}

const today = new Date().toISOString().slice(0, 10);
let mis = JSON.parse(localStorage.getItem('bi-mis') || '{}');
const saveMis = () => localStorage.setItem('bi-mis', JSON.stringify(mis));
if (mis.day !== today) {
  mis = { day: today, kills: 0, damage: 0, wins: 0, claimed: [] };
  saveMis();
}
function track(k, n) {
  if (mode === 'train' || !n) return;
  mis[k] += n;
  saveMis();
}
const missionDefs = [['kills', 'Eliminate 3 enemies', 3, 60, 10], ['damage', 'Deal 500 damage', 500, 80, 10], ['wins', 'Win 1 match', 1, 150, 30]];
function renderMissions() {
  $('mlist').innerHTML = missionDefs.map(([k, text, goal, gold, rp]) => {
    const v = Math.min(goal, Math.floor(mis[k])), done = mis.claimed.includes(k), ready = v >= goal && !done;
    return `<div><span>${text} (${v}/${goal})<br><small>+${gold} Gold, +${rp} RP</small></span><button data-claim="${k}" class="${ready ? 'glow' : ''}" ${ready ? '' : 'disabled'}>${done ? 'Claimed' : 'CLAIM'}</button></div>`;
  }).join('');
}
$('mlist').onclick = e => {
  const k = e.target.dataset.claim, d = missionDefs.find(m => m[0] === k);
  if (!d || mis.claimed.includes(k) || mis[k] < d[2]) return;
  mis.claimed.push(k);
  localStorage.setItem('bi-gold', saved('gold') + d[3]);
  localStorage.setItem('bi-rp', saved('rp') + d[4]);
  saveMis();
  $('gold').textContent = saved('gold');
  showRank();
  renderMissions();
};
const prizes = [['Gold Dragon gun', 'g', 0xd4af37], ['Neon Cyan gun', 'g', 0x00e5ff], ['Crimson Dragon gun', 'g', 0xb71c1c], ['Amber Ops outfit', 'o', 0xf57c00], ['Violet Ghost outfit', 'o', 0x6a1b9a], ['Solar Flare outfit', 'o', 0xfdd835], ['+50 Gold', 'b', 50]];
const cells = prizes.map(p => $('reel').appendChild(Object.assign(document.createElement('div'), { textContent: p[0] })));
let spinning = false;
function award([name, kind, v]) {
  let text;
  if (kind === 'b') {
    localStorage.setItem('bi-gold', saved('gold') + v);
    text = `You won ${name}!`;
  } else if (owned.has(kind + v)) {
    localStorage.setItem('bi-gold', saved('gold') + 40);
    text = `${name}: duplicate, +40 Gold`;
  } else {
    localStorage.setItem('bi-own', JSON.stringify([...owned.add(kind + v)]));
    const lock = document.querySelector(`[data-id="${kind + v}"]`);
    if (lock) lock.textContent = '';
    text = `Unlocked ${name}! Equip it in the Vault or Weapon tab.`;
  }
  $('luckmsg').textContent = text;
  $('gold').textContent = saved('gold');
}
$('spin').onclick = () => {
  const gold = saved('gold');
  if (spinning) return;
  if (gold < 100) {
    $('luckmsg').textContent = `Need 100 Gold (you have ${gold})`;
    return;
  }
  localStorage.setItem('bi-gold', gold - 100);
  $('gold').textContent = gold - 100;
  spinning = true;
  const pick = Math.floor(rand(0, prizes.length)), total = 21 + pick;
  let step = 0;
  const run = () => {
    cells.forEach((c, j) => c.classList.toggle('on', j === step % 7));
    beep(500 + (step % 7) * 90, 500 + (step % 7) * 90, 0.04, 'square', 0.06);
    if (step++ < total) return void setTimeout(run, 50 + step * step * 0.3);
    spinning = false;
    beep(600, 1600, 0.4, 'triangle', 0.15);
    award(prizes[pick]);
  };
  run();
};
$('tabLuck').onclick = () => { $('luckmsg').textContent = 'Spin costs 100 Gold'; $('luck').hidden = false; };
$('tabMis').onclick = () => { renderMissions(); $('missions').hidden = false; };
document.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => { $(b.dataset.close).hidden = true; }; });
$('leave').onclick = () => location.reload();

const racks = [];
let rackTimer = 0;
function trainTick(dt) {
  gloos = 99;
  pickup();
  for (const s of bots.concat(me)) if (!s.alive && s.respawn !== undefined && (s.respawn -= dt) <= 0) {
    s.respawn = undefined;
    place(s, s.team, s.home.x, s.home.z);
  }
  if ((rackTimer -= dt) <= 0) {
    rackTimer = 1;
    for (const r of racks) if (!loot.some(l => l.rack === r)) {
      addLoot(r.x, r.z, r.kind);
      loot[loot.length - 1].rack = r;
    }
  }
}
function startTrain() {
  mode = 'train';
  enter();
  zone = 40;
  clock = 100;
  score = [0, 0];
  [['ak', 390], ['m4', 395], ['sg', 400], ['mp40', 405], ['awm', 410]].forEach(([kind, z]) => racks.push({ kind, x: -24, z }));
  const add = (name, x, z, extra) => {
    const b = soldier(extra.dummy ? skins[3] : skins[1], name);
    Object.assign(b, { team: 1, home: { x, z } }, extra);
    bots.push(b);
    return b;
  };
  add('Dummy_1', 22, 394, { dummy: true });
  add('Dummy_2', 22, 406, { dummy: true });
  add('Mover_1', 25, 400, { dummy: true, mover: true, phase: 0 });
  add('Mover_2', 16, 400, { dummy: true, mover: true, phase: 2 });
  for (let i = 0; i < 3; i++) equip(add(botNames[nameAt++ % botNames.length], 14, 392 + i * 8, { weapon: 'ak' }), 'ak');
  me.home = { x: -14, z: 400 };
  place(me, 0, -14, 400);
  bots.forEach(b => { place(b, 1, b.home.x, b.home.z); if (!b.dummy) resetBot(b); });
  yaw = Math.PI / 2;
  pitch = 0.2;
  state = 'play';
  $('buy').hidden = true;
}

const editable = ['fire', 'jump', 'crouch', 'prone', 'scope', 'gloo', 'skill', 'med', 'reload'];
let editing = false;
if (localStorage.getItem('bi-hudv') !== '3') {
  localStorage.removeItem('bi-hud');
  localStorage.setItem('bi-hudv', '3');
}
let layout = Object.assign({ size: 1, op: 1, pos: {} }, JSON.parse(localStorage.getItem('bi-hud') || '{}'));
function applyHud() {
  for (const id of editable) {
    const el = $(id), p = layout.pos[id];
    Object.assign(el.style, p ? { left: p[0] + 'px', top: p[1] + 'px', right: 'auto', bottom: 'auto' } : { left: '', top: '', right: '', bottom: '' });
    el.style.opacity = layout.op;
    el.style.transform = `scale(${layout.size})`;
  }
}
for (const id of editable) {
  const el = $(id);
  let grab = null;
  el.addEventListener('pointerdown', e => {
    if (!editing) return;
    const r = el.getBoundingClientRect();
    grab = { x: e.clientX - r.left, y: e.clientY - r.top };
    el.setPointerCapture(e.pointerId);
  });
  el.addEventListener('pointermove', e => {
    if (!editing || !grab) return;
    const left = e.clientX - grab.x - el.offsetWidth * (1 - layout.size) / 2, top = e.clientY - grab.y - el.offsetHeight * (1 - layout.size) / 2;
    layout.pos[id] = [left, top];
    applyHud();
  });
  for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, () => { grab = null; });
}
$('customhud').onclick = () => {
  $('settings').hidden = true;
  editing = true;
  document.body.classList.add('editing');
  $('hud').hidden = false;
  $('hudbar').hidden = false;
  $('hsize').value = layout.size;
  $('hop').value = layout.op;
};
$('hsize').oninput = () => { layout.size = +$('hsize').value; applyHud(); };
$('hop').oninput = () => { layout.op = +$('hop').value; applyHud(); };
$('hsave').onclick = () => {
  localStorage.setItem('bi-hud', JSON.stringify(layout));
  editing = false;
  document.body.classList.remove('editing');
  $('hudbar').hidden = true;
  if (state === 'lobby') $('hud').hidden = true;
};
$('hreset').onclick = () => {
  layout = { size: 1, op: 1, pos: {} };
  localStorage.removeItem('bi-hud');
  $('hsize').value = $('hop').value = 1;
  applyHud();
};
applyHud();

const sayings = ['🔥 রাশ কর মামা!', '⚠️ পিছে এনিমি!', '🎯 মামা হেডশট!', '❤️ ভাই রিভাইভ দে!', '💣 বোম মারলাম!', '☕ আগে চা খাই!'];
let sayTimer, pingAt = new THREE.Vector3(), pingT = 0;
function say(i, mine = true, who = 'Friend') {
  $('saybar').textContent = (mine ? 'You: ' : who + ': ') + sayings[i];
  $('saybar').hidden = false;
  $('saybar').className = '';
  void $('saybar').offsetWidth;
  $('saybar').className = 'pop';
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { $('saybar').hidden = true; }, 2500);
  beep(1300, 1300, 0.06, 'square', 0.08);
  playVoice(['rush', 'behind', 'headshot', 'revive', 'bomb', 'tea'][i]);
  setTimeout(() => beep(900, 900, 0.08, 'square', 0.08), 90);
  if (!mine) return;
  if (i === 1) {
    camera.getWorldDirection(dir);
    ray.set(camera.position, dir);
    ray.near = 0;
    ray.far = 120;
    const hit = ray.intersectObjects(solids.concat(bots.filter(b => b.alive && b.g.visible).map(b => b.g)), true)[0];
    pingAt.copy(hit ? hit.point : camera.position).addScaledVector(dir, hit ? 0 : 40);
    pingT = 5;
  }
  send({ t: 'c', i });
}
press('chat', () => { $('quick').hidden = !$('quick').hidden; });
document.querySelectorAll('[data-say]').forEach(b => { b.onclick = () => { say(+b.dataset.say); $('quick').hidden = true; }; });

/* ---------- Signature gadgets: hook, jetpack, cloak ---------- */
Object.assign(me, { cloak: 0 });
let hook = null, hookT = 0, hookCd = 0, fuel = 100, jetting = false, cloakCd = 0;
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const rope = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3)), new THREE.LineBasicMaterial({ color: 0x66ffcc }));
rope.frustumCulled = rope.visible = false;
rope.raycast = () => {};
scene.add(rope);
const cloakMat = new THREE.MeshStandardMaterial({ color: 0x66ffee, emissive: 0x22ccbb, emissiveIntensity: 0.8, transparent: true, opacity: 0.3, depthWrite: false });
function endCloak() {
  me.cloak = 0;
  me.body.visible = true;
  me.lod.visible = false;
  me.lod.material = mat(me.skin || skins[0]);
}
function hookStep(dt) {
  const dx = hook.x - me.x, dy = hook.y - me.y, dz = hook.z - me.z, d = Math.hypot(dx, dy, dz), step = Math.min(d, 42 * dt);
  hookT += dt;
  if (d > 0.01) {
    me.x += dx / d * step;
    me.y += dy / d * step;
    me.z += dz / d * step;
  }
  collide(me);
  me.yaw = yaw;
  vy = 0;
  const p = rope.geometry.attributes.position;
  p.setXYZ(0, me.x, me.y + 1.4, me.z);
  p.setXYZ(1, hook.x, hook.y, hook.z);
  p.needsUpdate = true;
  rope.visible = true;
  animate(me, true, dt, false);
  if (d < 1.2 || hookT > 2) {
    hook = null;
    hookT = 0;
    rope.visible = false;
  }
}
function gadgets(dt) {
  hookCd -= dt;
  cloakCd -= dt;
  if (me.cloak > 0) {
    cloakMat.opacity = 0.22 + Math.sin(elapsed * 10) * 0.12;
    if ((me.cloak -= dt) <= 0) endCloak();
  }
}
press('hook', () => {
  if (hookCd > 0 || hook || !me.alive || me.down || car || state !== 'play') return;
  camera.getWorldDirection(dir);
  ray.set(camera.position, dir);
  ray.near = camera.position.distanceTo(me.g.position) - 0.5;
  ray.far = ray.near + 75;
  const hit = ray.intersectObjects(solids)[0];
  let target = null;
  if (hit) {
    const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    target = hit.point.clone();
    if (n.y <= 0.5) {
      const top = new THREE.Box3().setFromObject(hit.object).max.y;
      target.addScaledVector(n, -0.6);
      target.y = top - hit.point.y < 14 ? top : Math.max(0, hit.point.y - 1.2);
    }
  } else target = ray.ray.intersectPlane(groundPlane, new THREE.Vector3());
  if (!target || target.distanceTo(camera.position) > ray.far) return feed('Hook: no target in range');
  hook = target;
  hookCd = 6;
  beep(300, 900, 0.25, 'sawtooth', 0.12);
});
press('jet', e => { $('jet').setPointerCapture(e.pointerId); jetting = true; });
for (const type of ['pointerup', 'pointercancel']) $('jet').addEventListener(type, () => { jetting = false; });
press('cloak', () => {
  if (cloakCd > 0 || me.cloak > 0 || !me.alive || me.down || state !== 'play') return;
  me.cloak = 5;
  cloakCd = 25;
  me.body.visible = false;
  me.lod.material = cloakMat;
  me.lod.visible = true;
  beep(900, 200, 0.4, 'sine', 0.1);
});

/* ---------- Dhaka Clash: landmarks, CNG, culture ---------- */
const markBD = scene.children.length, stalls = [];
let hum = 0;
const cupGeo = new THREE.CylinderGeometry(0.22, 0.16, 0.3, 10);
mats[0x006a4e] = pbr('#006a4e', (x, n) => { x.fillStyle = '#f42a41'; x.beginPath(); x.arc(n / 2, n / 2, n * 0.18, 0, 7); x.fill(); }, 1, 0.8, 256);
const tigerMat = new THREE.MeshStandardMaterial({ map: canvasTex(256, '#e6a100', (x, n) => { x.fillStyle = '#111'; for (let i = 0; i < 16; i++) x.fillRect(rand(0, n), 0, rand(4, 10), n); }), metalness: 0.7, roughness: 0.3 });
const flagMat = new THREE.MeshStandardMaterial({ map: canvasTex(128, '#006a4e', (x, n) => { x.fillStyle = '#f42a41'; x.beginPath(); x.arc(n * 0.45, n / 2, n * 0.22, 0, 7); x.fill(); }), side: THREE.DoubleSide });
const tin = [0xc0392b, 0x2c5fa8].map(c => pbr(hex(c), (x, n) => { x.fillStyle = '#0005'; for (let i = 0; i < n; i += 16) x.fillRect(i, 0, 5, n); }, 2, 0.45, 256));
function tong(x, z, i) {
  stalls.push({ x, z });
  for (const a of [-1.8, 1.8]) for (const b of [-1.2, 1.2]) block(0.12, 2.4, 0.12, 0x6b4226, x + a, 1.2, z + b);
  const roof = box(4, 0.1, 3, tin[i % 2], x, 2.55, z);
  roof.rotation.x = 0.18;
  solids.push(roof);
  solid(2.6, 1, 0.7, 0xb8863b, x, 0.5, z - 0.9);
  block(2.2, 0.45, 0.5, 0x8d6e2f, x, 0.25, z + 1.3);
  mesh(sphere, glows.ak, x, 2.1, z, scene, false).scale.setScalar(0.13);
}
[[15, 12], [-18, -12], [40, -8], [-45, 18]].forEach(([x, z], i) => tong(x, z, i));
function padma(x, z0) {
  box(16, 0.25, 26, 0x9a9a92, x, 0.14, z0, scene, false);
  const wire = [];
  for (const k of [-1, 1]) {
    solid(0.35, 1.1, 26, 0x9a9a92, x + k * 8, 0.7, z0);
    box(0.2, 0.12, 26, glows.med, x + k * 8, 1.3, z0, scene, false);
    solid(1.2, 16, 1.2, 0xdadada, x + k * 8.8, 8, z0);
    block(3.2, 0.3, 3.2, 0xdadada, x + k * 8.8, 8, z0);
    floors.push([x + k * 8.8 - 1.6, x + k * 8.8 + 1.6, z0 - 1.6, z0 + 1.6, 8.15]);
    for (let d = -12; d <= 12; d += 2) if (Math.abs(d) > 1.5) wire.push(x + k * 8.8, 16, z0, x + k * 8, 1.3, z0 + d);
  }
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)), new THREE.LineBasicMaterial({ color: 0xeeeeee })));
}
padma(70, 75);
function kiln(x, z) {
  homes.push({ x, z, p: 12 });
  solid(3.2, 22, 3.2, 0xd9a58b, x, 11, z - 5);
  solid(24, 2.5, 0.5, 0xd9a58b, x, 1.25, z - 9);
  for (const k of [-1, 1]) {
    solid(0.5, 2.5, 18, 0xd9a58b, x + k * 12, 1.25, z);
    solid(10, 2.5, 0.5, 0xd9a58b, x + k * 7, 1.25, z + 9);
  }
  solid(0.5, 3, 16, 0xd9a58b, x + 17, 1.5, z);
  solid(0.5, 3, 16, 0xd9a58b, x + 19.2, 1.5, z);
  [[-6, 3], [6, 4], [8, -3]].forEach(([a, b]) => solid(3, 1.2, 1.4, 0xd9a58b, x + a, 0.6, z + b));
}
kiln(95, -115);
mansion(125, -100);
[[-115, 5], [-115, 35], [125, 20], [-30, -125]].forEach(([x, z]) => {
  const paddy = mesh(new THREE.PlaneGeometry(34, 24), pbr('#7cb342', (c, n) => {
    c.fillStyle = '#4e8f2f';
    for (let i = 0; i < n; i += 24) c.fillRect(0, i, n, 10);
    c.fillStyle = '#5aa9d688';
    for (let i = 12; i < n; i += 24) c.fillRect(0, i, n, 4);
  }, 3, 0.4, 512), x, 0.05, z, scene, false);
  paddy.rotation.x = -Math.PI / 2;
});
[[-52, -62], [62, -88], [58, 70], [95, -103], [10, 8], [0, -2]].forEach(([x, z]) => {
  box(0.1, 6, 0.1, 0x999999, x, 3, z, scene, false);
  mesh(new THREE.PlaneGeometry(2.4, 1.5), flagMat, x + 1.25, 5.2, z, scene, false);
});
const groves = [];
function spots(n) {
  const out = [];
  while (out.length < n) {
    const a = rand(0, 6.3), r = rand(10, 165), x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (Math.abs(x) < 6 || Math.abs(z) < 6 || Math.abs(z - 75) < 9 || walls.some(w => Math.abs(w.x - x) < w.w + 2 && Math.abs(w.z - z) < w.d + 2)) continue;
    out.push([x, z]);
  }
  return out;
}
function grove(n, h, trunkColor, crownColor, spread) {
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.25, 0.35, 1, 6), mat(trunkColor), n);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), mat(crownColor), n), o = new THREE.Object3D();
  spots(n).forEach(([x, z], i) => {
    const k = rand(0.8, 1.25);
    o.position.set(x, h * k / 2, z);
    o.scale.set(1, h * k, 1);
    o.rotation.set(0, rand(0, 3), rand(-0.1, 0.1));
    o.updateMatrix();
    trunk.setMatrixAt(i, o.matrix);
    o.position.set(x, h * k, z);
    o.scale.set(spread * k, spread * k * 0.3, spread * k);
    o.rotation.set(0, 0, 0);
    o.updateMatrix();
    crown.setMatrixAt(i, o.matrix);
  });
  scene.add(trunk, crown);
  groves.push(trunk, crown);
}
grove(cfg.low ? 25 : 90, 7, 0x8d6e53, 0x2e7d32, 2.6);
grove(cfg.low ? 20 : 70, 3, 0x7cb342, 0x9ccc65, 1.8);
world.push(...scene.children.slice(markBD));
const cngWheel = wheelGeo.clone().scale(0.6, 0.6, 0.6), lamp = new THREE.MeshBasicMaterial({ color: 0xfff3b0 }), cngRoof = new THREE.MeshStandardMaterial({ color: 0x1b7a3a, side: THREE.DoubleSide });
function makeCng(x, z, yaw) {
  const g = new THREE.Group();
  box(1.3, 0.8, 2.2, 0x1b7a3a, 0, 0.85, 0, g);
  box(1.32, 0.12, 2.22, 0x111111, 0, 0.95, 0, g);
  mesh(canopyGeo, cngRoof, 0, 0.95, -0.2, g).scale.set(0.45, 0.35, 0.9);
  for (const a of [-0.6, 0.6]) box(0.08, 0.35, 0.08, 0x111111, a, 1.4, 0.5, g);
  for (const a of [-0.35, 0.35]) box(0.2, 0.15, 0.1, lamp, a, 0.85, 1.12, g);
  mesh(cngWheel, 0x22262b, 0, 0.35, 1, g);
  for (const a of [-0.75, 0.75]) mesh(cngWheel, 0x22262b, a, 0.35, -0.8, g);
  g.position.set(x, 0, z);
  g.rotation.y = yaw;
  scene.add(g);
  cars.push({ g, x, z, y: 0, v: 0, yaw, cng: true });
}
makeCng(24, -1.5, Math.PI / 2);
makeCng(-30, 1.5, -Math.PI / 2);
makeCng(2, 30, 0);
makeCng(-20, 8, Math.PI / 2);
press('horn', () => {
  beep(520, 520, 0.12, 'square', 0.18);
  setTimeout(() => beep(520, 520, 0.14, 'square', 0.18), 170);
});
function floatText(text) {
  const el = pops[popIndex++ % pops.length];
  el.textContent = text;
  el.style.left = '50%';
  el.style.top = '52%';
  el.className = '';
  void el.offsetWidth;
  el.className = 'pop cha';
  beep(700, 1100, 0.25, 'triangle', 0.12);
}
function celebrate() {
  const c = $('fx'), x = c.getContext('2d'), ps = [], colors = ['#f42a41', '#00a86b', '#ffc400', '#ffffff'];
  let t = 0;
  c.width = innerWidth;
  c.height = innerHeight;
  const spawn = (px, py, vx, vy, life) => ps.push({ x: px, y: py, vx, vy, life, c: colors[Math.floor(rand(0, 4))] });
  (function loop() {
    if ($('end').hidden) return;
    requestAnimationFrame(loop);
    x.clearRect(0, 0, c.width, c.height);
    if (t++ % 45 === 0) {
      const bx = rand(0.2, 0.8) * c.width, by = rand(0.15, 0.5) * c.height;
      for (let i = 0; i < 36; i++) {
        const a = i / 36 * 6.28, v = rand(1.5, 4.5);
        spawn(bx, by, Math.cos(a) * v, Math.sin(a) * v, 70);
      }
    }
    for (let i = 0; i < 3; i++) spawn(rand(0, c.width), -10, rand(-0.5, 0.5), rand(1, 3), 200);
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.05;
      x.fillStyle = p.c;
      x.fillRect(p.x, p.y, 5, 5);
      if (--p.life <= 0 || p.y > c.height) ps.splice(i, 1);
    }
  })();
}

/* ---------- Clean HUD tray, districts, share card ---------- */
let matchDamage = 0;
for (const id of ['hook', 'jet', 'cloak', 'frag', 'smoke', 'emote', 'peekl', 'peekr', 'uav', 'strike', 'chat', 'bag']) $('tray').appendChild($(id));
press('trayb', () => { $('tray').hidden = !$('tray').hidden; });
$('tray').addEventListener('pointerup', e => {
  const b = e.target.closest('button');
  if (b && !['jet', 'peekl', 'peekr'].includes(b.id)) setTimeout(() => { $('tray').hidden = true; }, 220);
});
const districts = ['Bagerhat', 'Bandarban', 'Barguna', 'Barishal', 'Bhola', 'Bogura', 'Brahmanbaria', 'Chandpur', 'Chapainawabganj', 'Chattogram', 'Chuadanga', "Cox's Bazar", 'Cumilla', 'Dhaka', 'Dinajpur', 'Faridpur', 'Feni', 'Gaibandha', 'Gazipur', 'Gopalganj', 'Habiganj', 'Jamalpur', 'Jashore', 'Jhalokati', 'Jhenaidah', 'Joypurhat', 'Khagrachhari', 'Khulna', 'Kishoreganj', 'Kurigram', 'Kushtia', 'Lakshmipur', 'Lalmonirhat', 'Madaripur', 'Magura', 'Manikganj', 'Meherpur', 'Moulvibazar', 'Munshiganj', 'Mymensingh', 'Naogaon', 'Narail', 'Narayanganj', 'Narsingdi', 'Natore', 'Netrokona', 'Nilphamari', 'Noakhali', 'Pabna', 'Panchagarh', 'Patuakhali', 'Pirojpur', 'Rajbari', 'Rajshahi', 'Rangamati', 'Rangpur', 'Satkhira', 'Shariatpur', 'Sherpur', 'Sirajganj', 'Sunamganj', 'Sylhet', 'Tangail', 'Thakurgaon'];
districts.forEach(d => $('district').add(new Option(d, d)));
$('district').value = localStorage.getItem('bi-district') || 'Dhaka';
$('district').onchange = () => localStorage.setItem('bi-district', $('district').value);
// Swap this function for a server call to make the leaderboard live
function boardRows() {
  const mine = $('district').value, rp = saved('rp');
  return districts.map(d => {
    let h = 0;
    for (const ch of d) h = (h * 31 + ch.charCodeAt(0)) % 7919;
    return { d, score: 1500 + h * 3 + (d === mine ? rp : 0) };
  }).sort((a, b) => b.score - a.score);
}
$('tabBoard').onclick = () => {
  const rows = boardRows(), mine = $('district').value;
  $('blist').innerHTML = rows.slice(0, 10).map((r, i) => `<div class="${r.d === mine ? 'me' : ''}"><span>#${i + 1} ${r.d}</span><b>${r.score}</b></div>`).join('') + `<p>Your district, ${mine}: #${rows.findIndex(r => r.d === mine) + 1} of 64</p><small>Demo scores: other districts are simulated until a server is connected.</small>`;
  $('board').hidden = false;
};
function shareCard() {
  const c = document.createElement('canvas'), x = c.getContext('2d'), t = tierOf(saved('rp')), font = '"Noto Sans Bengali","Hind Siliguri","Nirmala UI",sans-serif';
  c.width = 1080;
  c.height = 1350;
  const g = x.createLinearGradient(0, 0, 1080, 1350);
  g.addColorStop(0, '#006a4e');
  g.addColorStop(1, '#7a0f1e');
  x.fillStyle = g;
  x.fillRect(0, 0, 1080, 1350);
  x.fillStyle = '#f42a41';
  x.beginPath();
  x.arc(540, 330, 190, 0, 7);
  x.fill();
  x.textAlign = 'center';
  x.fillStyle = '#ffd54f';
  x.shadowColor = '#ffc400';
  x.shadowBlur = 40;
  x.font = `900 190px ${font}`;
  x.fillText('বিজয়!', 540, 395);
  x.shadowBlur = 0;
  x.fillStyle = '#fff';
  x.font = `800 64px ${font}`;
  x.fillText('BOOYAH MAMA!', 540, 560);
  x.font = `700 70px ${font}`;
  x.fillText($('name').value || 'Player', 540, 700);
  x.font = `500 40px ${font}`;
  x.fillText(`UID ${uid}  ·  ${$('district').value}`, 540, 765);
  x.fillStyle = '#00000066';
  x.fillRect(90, 830, 900, 290);
  [['KILLS', kills], ['HEADSHOTS', headshots], ['DAMAGE', Math.round(matchDamage)], ['RANK', '#' + matchPlace]].forEach(([label, value], i) => {
    const px = i % 2 ? 765 : 315, py = i < 2 ? 915 : 1055;
    x.fillStyle = '#ffd54f';
    x.font = `700 32px ${font}`;
    x.fillText(label, px, py - 30);
    x.fillStyle = '#fff';
    x.font = `900 72px ${font}`;
    x.fillText(value, px, py + 42);
  });
  x.fillStyle = t[2];
  x.font = `900 72px ${font}`;
  x.fillText(`◆ ${t[0]}  ${saved('rp')} RP`, 540, 1200);
  x.fillStyle = '#ffffffaa';
  x.font = `500 36px ${font}`;
  x.fillText('Dhaka Clash 3D', 540, 1280);
  // built synchronously so the tap still counts as a user gesture for the share sheet
  const bytes = Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), ch => ch.charCodeAt(0));
  deliverCard(new File([bytes], 'dhaka-clash-victory.png', { type: 'image/png' }));
}
let sharing = false;
async function deliverCard(file) {
  if (sharing) return;
  sharing = true;
  try {
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Dhaka Clash 3D', text: 'বিজয়! BOOYAH MAMA!' });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } finally {
    sharing = false;
  }
}
$('share').onclick = shareCard;

/* ---------- Adaptive performance, sound pack, daily bonus, friends and voice ---------- */
let lowTime = 0, noiseBuf = null;
function adapt(dt) {
  for (const c of cars) if (c.blob) c.blob.visible = !renderer.shadowMap.enabled;
  if (state !== 'play') return void (lowTime = 0);
  lowTime = dt > 1 / 38 ? lowTime + dt : Math.max(0, lowTime - dt);
  if (lowTime > 3 && detail < 3) {
    detail++;
    lowTime = 0;
    groves.forEach(g => { g.visible = detail < 2; });
    applySettings();
    feed('Auto performance level ' + detail);
  }
}
function puff(dur, vol, freq) {
  if (!ac || !+cfg.sfx) return;
  if (!noiseBuf) {
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const src = ac.createBufferSource(), filter = ac.createBiquadFilter(), gain = ac.createGain(), t = ac.currentTime;
  src.buffer = noiseBuf;
  filter.type = 'lowpass';
  filter.frequency.value = freq;
  gain.gain.setValueAtTime(vol * cfg.sfx, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(bus());
  src.start();
  src.stop(t + dur);
}
const gunProfiles = { ak: [1000, 90, 0.16, 'sawtooth', 0.11, 0.14, 4000], m4: [1250, 130, 0.11, 'sawtooth', 0.09, 0.1, 5000], mp40: [1500, 220, 0.07, 'square', 0.07, 0.07, 6000], sg: [320, 45, 0.35, 'sawtooth', 0.16, 0.3, 2500], awm: [260, 35, 0.6, 'sawtooth', 0.2, 0.5, 3000] };
function gunSound(type, silenced) {
  if (silenced) {
    puff(0.08, 0.15, 1800);
    return beep(500, 200, 0.06, 'sine', 0.04);
  }
  const p = gunProfiles[type] || gunProfiles.ak;
  beep(p[0], p[1], p[2], p[3], p[4]);
  puff(p[5], 0.25, p[6]);
}
function fanfare() {
  [523, 659, 784, 1047, 1319].forEach((f, i) => setTimeout(() => beep(f, f, 0.25, 'triangle', 0.15), i * 160));
}
const dayKey = new Date().toISOString().slice(0, 10), yesterday = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
const loginState = () => JSON.parse(localStorage.getItem('bi-login') || '{"day":"","streak":0}');
function dailyInfo() {
  const l = loginState(), ready = l.day !== dayKey, next = ready ? Math.min(7, (l.day === yesterday ? l.streak : 0) + 1) : l.streak;
  return { ready, next, gold: 40 + next * 20 };
}
$('tabDaily').classList.toggle('glow', dailyInfo().ready);
$('tabDaily').onclick = () => {
  const d = dailyInfo();
  $('dtext').textContent = d.ready ? `Day ${d.next} reward: ${d.gold} Gold` : `Claimed today (day ${d.next}). Come back tomorrow!`;
  $('dclaim').disabled = !d.ready;
  $('daily').hidden = false;
};
$('dclaim').onclick = () => {
  const d = dailyInfo();
  if (!d.ready) return;
  localStorage.setItem('bi-login', JSON.stringify({ day: dayKey, streak: d.next }));
  localStorage.setItem('bi-gold', saved('gold') + d.gold);
  $('gold').textContent = saved('gold');
  $('tabDaily').classList.remove('glow');
  $('dtext').textContent = `+${d.gold} Gold claimed!`;
  $('dclaim').disabled = true;
  beep(600, 1500, 0.3, 'triangle', 0.15);
};

let lobbyPeer = null, link = null, mate = null, mic = null, friends = JSON.parse(localStorage.getItem('bi-friends') || '[]');
const requests = [], status = {}, voice = new Audio(), say2 = t => { $('fmsg').textContent = t; };
const peerId = u => 'dc-' + u, myName = () => $('name').value || 'Player';
const esc = t => String(t).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const where = { lobby: 'In Lobby', match: 'In Match', online: 'Online' };
let ftab = 'friends', found = null, seeking = '', loud = 0;
voice.autoplay = true;
function addFriend(id, name) {
  if (!friends.some(f => f.uid === id)) friends.push({ uid: id, name });
  localStorage.setItem('bi-friends', JSON.stringify(friends));
  renderFriends();
}
function showMate(name) {
  if (!mate) mate = soldier(skins[2], name);
  Object.assign(mate, { name, x: -298.25, z: 0 });
  mate.g.visible = true;
  say2(`${name} is standing beside you`);
}
function handle(c) {
  c.on('data', m => {
    if (m.t === 'ping') return c.send({ t: 'pong', uid, name: myName(), s: state === 'lobby' ? 'lobby' : 'match' });
    if (m.t === 'pong') {
      status[m.uid] = m.s;
      if (m.uid === seeking) found = m, seeking = '', say2('');
      setTimeout(() => c.close(), 200);
    } else if (m.t === 'req' || m.t === 'inv') {
      if (m.t === 'inv' && state !== 'lobby') return c.send({ t: 'no', name: myName() });
      const invite = m.t === 'inv';
      if (!requests.some(r => r.uid === m.uid && r.invite === invite)) requests.push({ uid: m.uid, name: m.name, invite, c });
    } else if (m.t === 'acc') addFriend(m.uid, m.name);
    else if (m.t === 'no') say2(`${m.name} declined or is busy`);
    else if (m.t === 'join') link = c, showMate(m.name);
    renderFriends();
  });
  c.on('close', () => { if (c === link) { link = null; if (mate) mate.g.visible = false; } });
  c.on('error', () => {});
}
function dial(id, onOpen) {
  const c = lobbyPeer.connect(peerId(id));
  handle(c);
  c.on('open', () => onOpen(c));
  return c;
}
function refreshStatus() {
  if (lobbyPeer) friends.forEach(f => { delete status[f.uid]; dial(f.uid, c => { status[f.uid] = 'online'; c.send({ t: 'ping' }); renderFriends(); }); });
  renderFriends();
}
const person = (name, sub, s, buttons) => `<div class="friend"><i class="dot-${s || 'off'}"></i><span>${esc(name)}<small>${esc(sub)}</small></span>${buttons}</div>`;
function renderFriends() {
  $('myuid').textContent = 'Your UID: ' + uid;
  for (const t of ['friends', 'add', 'req']) $('p-' + t).hidden = t !== ftab, $('f-' + t).classList.toggle('on', t === ftab);
  $('f-req').classList.toggle('alert', requests.length > 0);
  $('tabFriends').classList.toggle('alert', requests.length > 0);
  $('flist').innerHTML = friends.map((f, i) => person(f.name, where[status[f.uid]] || 'Offline', status[f.uid], `<button class="invite" data-act="inv" data-i="${i}">+ INVITE</button><button data-act="del" data-i="${i}" aria-label="Remove">✕</button>`)).join('') || '<p>No friends yet. Search a UID in the Add tab.</p>';
  $('rlist').innerHTML = requests.map((r, i) => person(r.name, r.invite ? 'Squad invite' : 'Friend request', 'online', `<button class="yes" data-act="ok" data-i="${i}">✓</button><button class="nope" data-act="no" data-i="${i}">✕</button>`)).join('') || '<p>No pending requests.</p>';
  $('found').innerHTML = found ? person(found.name, where[found.s], found.s, '<button class="invite" data-act="add">+ ADD</button>') : '';
}
function startLobbyPeer() {
  if (!window.Peer) return;
  lobbyPeer = new Peer(peerId(uid));
  lobbyPeer.on('error', e => { if (e.type !== 'peer-unavailable') say2(e.type === 'unavailable-id' ? 'Friends are active in another tab' : 'Friend service unavailable'); else if (Date.now() < loud) say2('Player is offline or UID not found'); });
  lobbyPeer.on('connection', handle);
  lobbyPeer.on('call', call => {
    call.answer(mic || undefined);
    call.on('stream', st => { voice.srcObject = st; voice.play().catch(() => {}); });
  });
}
$('tabFriends').onclick = () => { $('friends').hidden = false; refreshStatus(); };
setInterval(() => { if (!$('friends').hidden) refreshStatus(); }, 12000);
for (const t of ['friends', 'add', 'req']) $('f-' + t).onclick = () => { ftab = t; say2(''); renderFriends(); };
$('fadd').onclick = () => {
  const id = $('fuid').value.trim();
  if (!lobbyPeer) return say2('Friend service unavailable');
  if (id.length !== 8 || id === uid) return say2("Enter your friend's 8-digit UID");
  seeking = id; found = null; loud = Date.now() + 8000;
  say2('Searching…');
  dial(id, c => c.send({ t: 'ping' }));
};
$('friends').addEventListener('click', e => {
  const { act, i } = e.target.dataset;
  if (!act) return;
  if (act === 'add') {
    dial(found.uid, c => { c.send({ t: 'req', uid, name: myName() }); say2('Request sent'); });
    found = null;
  } else if (act === 'del') friends.splice(i, 1), localStorage.setItem('bi-friends', JSON.stringify(friends));
  else if (act === 'no') {
    const [r] = requests.splice(i, 1);
    if (r.invite && r.c.open) r.c.send({ t: 'no', name: myName() });
  } else if (act === 'ok') {
    const [r] = requests.splice(i, 1);
    if (!r.invite) {
      addFriend(r.uid, r.name);
      dial(r.uid, c => c.send({ t: 'acc', uid, name: myName() }));
    } else if (r.c.open) {
      link = r.c;
      r.c.send({ t: 'join', name: myName() });
      showMate(r.name);
    } else say2('That invite has expired');
  } else if (act === 'inv') {
    loud = Date.now() + 8000;
    dial(friends[i].uid, c => { c.send({ t: 'inv', uid, name: myName() }); say2('Invite sent'); });
  }
  renderFriends();
});
$('mic').onclick = async () => {
  if (mic) {
    mic.getTracks().forEach(t => t.stop());
    mic = null;
    return void $('mic').classList.remove('on');
  }
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: true });
    $('mic').classList.add('on');
    if (link && lobbyPeer) lobbyPeer.call(link.peer, mic).on('stream', st => { voice.srcObject = st; voice.play().catch(() => {}); });
  } catch (err) {
    say2('Microphone permission denied');
  }
};
$('spk').onclick = () => {
  voice.muted = !voice.muted;
  $('spk').classList.toggle('on', !voice.muted);
};
startLobbyPeer();

/* ---------- Modals: close buttons, scrim, scrolling ---------- */
const modals = ['pack', 'settings', 'profile', 'friends', 'luck', 'missions', 'board', 'daily'].map($);
function closeAll() {
  modals.forEach(m => { m.hidden = true; });
}
function addClose(el, fn) {
  const x = document.createElement('button');
  x.className = 'x';
  x.textContent = '✕';
  x.setAttribute('aria-label', 'Close');
  x.onclick = fn;
  el.prepend(x);
}
modals.forEach(m => {
  m.classList.add('scroll');
  addClose(m, () => { m.hidden = true; });
  new MutationObserver(() => { $('scrim').hidden = modals.every(q => q.hidden); }).observe(m, { attributes: true, attributeFilter: ['hidden'] });
});
$('scrim').onclick = closeAll;
addEventListener('keydown', e => { if (e.key === 'Escape') closeAll(); });
for (const id of ['vault', 'weapons']) addClose($(id), () => { $(id).hidden = true; });
addClose($('buy'), () => { $('buy').hidden = true; });
$('shopbtn').onclick = () => { $('buy').hidden = false; };
function exitEdit() {
  layout = Object.assign({ size: 1, op: 1, pos: {} }, JSON.parse(localStorage.getItem('bi-hud') || '{}'));
  applyHud();
  editing = false;
  document.body.classList.remove('editing');
  $('hudbar').hidden = true;
  if (state === 'lobby') $('hud').hidden = true;
}
addClose($('hudbar'), exitEdit);

/* ---------- Launch: manifest, fullscreen, landscape, low-end toggle ---------- */
mats[0xffc107] = cfg.low ? new THREE.MeshLambertMaterial({ color: 0xd4a017 }) : new THREE.MeshStandardMaterial({ color: 0xd4a017, metalness: 0.9, roughness: 0.25 });
{
  const manifest = { name: 'Dhaka Clash 3D', short_name: 'Dhaka Clash', display: 'fullscreen', orientation: 'landscape', start_url: location.href.split('#')[0], background_color: '#0a1020', theme_color: '#0a1020' };
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }));
  document.head.appendChild(link);
}
$('play').onclick = async () => {
  sound();
  try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch (e) { /* not supported or refused */ }
  try { await screen.orientation.lock('landscape'); } catch (e) { /* needs fullscreen support */ }
  $('splash').hidden = true;
};
$('lowtoggle').addEventListener('change', () => setTimeout(() => location.reload(), 250));

/* ---------- Cinematic atmosphere: wet roads, lamps, rain, mist, glow ---------- */
let wet = 0, lampK = 0, mistK = 0, puffT = 0;
const tirePoint = new THREE.Vector3();
const fancy = () => !cfg.low && cfg.q !== 'SMOOTH';
const radial = canvasTex(64, '#0000', (x, n) => {
  const g = x.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.35, '#ffd98a88');
  g.addColorStop(1, '#0000');
  x.fillStyle = g;
  x.fillRect(0, 0, n, n);
});
const additive = opacity => new THREE.MeshBasicMaterial({ map: radial, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity });
const haloMat = additive(0.2), streakMat = additive(0), edgeMat = new THREE.MeshBasicMaterial({ color: 0x66e0ff, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false });
const glowQuad = new THREE.PlaneGeometry(1, 1);
tin.forEach(m => { if (m.isMeshStandardMaterial) m.metalness = 0.7; });
if (!cfg.low) {
  const spots2 = [];
  for (let i = -150; i <= 150; i += 22) if (Math.abs(i) > 10) {
    const side = i % 44 ? 4.4 : -4.4;
    spots2.push([i, side], [side, i]);
  }
  const n = spots2.length, o = new THREE.Object3D();
  const pole = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.09, 5, 6), mat(0x3a3d42), n);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff2c0 }), n);
  const halos = [0, 1].map(r => new THREE.InstancedMesh(new THREE.PlaneGeometry(2.2, 2.2).rotateY(r * Math.PI / 2), haloMat, n));
  const streaks = new THREE.InstancedMesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), streakMat, n);
  spots2.forEach(([x, z], i) => {
    o.rotation.set(0, 0, 0);
    o.scale.set(1, 1, 1);
    o.position.set(x, 2.5, z);
    o.updateMatrix();
    pole.setMatrixAt(i, o.matrix);
    o.position.set(x, 5.1, z);
    for (const h of halos) h.setMatrixAt(i, o.matrix);
    o.scale.setScalar(0.28);
    o.updateMatrix();
    head.setMatrixAt(i, o.matrix);
    o.scale.set(1, 1, 1);
    o.position.set(x * 0.7, 0.1, z * 0.7);
    o.updateMatrix();
    streaks.setMatrixAt(i, o.matrix);
  });
  [pole, head, ...halos, streaks].forEach(m => { m.raycast = () => {}; scene.add(m); });
}
const RAIN = 320, rainPos = new Float32Array(RAIN * 6), rainSeed = Array.from({ length: RAIN }, () => [rand(-1, 1), rand(0, 1), rand(-1, 1)]);
const rain = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(rainPos, 3)), new THREE.LineBasicMaterial({ color: 0xaac8ff, transparent: true, opacity: 0.35 }));
rain.frustumCulled = rain.visible = false;
rain.raycast = () => {};
scene.add(rain);
function rainStep(dt) {
  for (let i = 0; i < RAIN; i++) {
    const d = rainSeed[i], q = i * 6;
    if ((d[1] -= dt * 1.6) < 0) d[1] += 1;
    const x = camera.position.x + d[0] * 24, y = d[1] * 20, z = camera.position.z + d[2] * 24;
    rainPos[q] = x;
    rainPos[q + 1] = y;
    rainPos[q + 2] = z;
    rainPos[q + 3] = x - 0.15;
    rainPos[q + 4] = y + 0.9;
    rainPos[q + 5] = z;
  }
  rain.geometry.attributes.position.needsUpdate = true;
}
const mistTex = canvasTex(256, '#0000', (x, n) => {
  for (let i = 0; i < 28; i++) {
    const px = rand(0, n), py = rand(0, n), r = rand(30, 80), g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, '#ffffff77');
    g.addColorStop(1, '#ffffff00');
    x.fillStyle = g;
    x.fillRect(0, 0, n, n);
  }
}, 3);
const mistLayers = [0, 1].map(i => {
  const t = mistTex.clone();
  t.needsUpdate = true;
  const m = mesh(new THREE.PlaneGeometry(500, 500), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0, depthWrite: false }), 0, 5 + i * 9, 0, scene, false);
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  m.raycast = () => {};
  return m;
});
function skyFx(k, dt) {
  const on = fancy();
  wet += ((on ? wx.wet : 0) - wet) * k;
  lampK += (wx.lamp - lampK) * k;
  mistK += ((on ? wx.mist : 0) - mistK) * k;
  haloMat.opacity = 0.15 + lampK * 0.75;
  streakMat.opacity = wet * 0.6;
  for (const m of roadMats.concat(mats[0x9a9a92])) if (m.isMeshStandardMaterial) {
    m.roughness = 0.9 - 0.75 * wet;
    m.metalness = 0.4 * wet;
  }
  mistLayers.forEach((l, i) => {
    l.visible = mistK > 0.02;
    l.material.opacity = mistK;
    l.position.x = camera.position.x;
    l.position.z = camera.position.z;
    l.material.map.offset.x += dt * 0.004 * (i + 1);
  });
  rain.visible = on && !!wx.rain;
  if (rain.visible) rainStep(dt);
}
function refreshEnv() {
  if (cfg.low) return;
  const old = scene.environment;
  scene.environment = pmrem.fromScene(envScene, 0, 0.1, 1000).texture;
  if (old) old.dispose();
}
if (cfg.weather !== 'random') wx = weathers[cfg.weather];
document.querySelector('[data-k="weather"]').addEventListener('input', () => { if (cfg.weather !== 'random') setWeather(cfg.weather); });

/* ---------- Characters: backpack levels, collapse, casings, footsteps ---------- */
mats[0x1de9b6] = cfg.low ? new THREE.MeshLambertMaterial({ color: 0x1de9b6, emissive: 0x00a890 }) : new THREE.MeshStandardMaterial({ color: 0x1de9b6, emissive: 0x00ffcc, emissiveIntensity: 0.6, metalness: 0.5, roughness: 0.35 });
function setBag(s, lv) {
  s.bagLv = lv;
  s.bag.scale.setScalar(0.9 + 0.12 * lv);
  s.bag2.visible = lv >= 2;
  s.bag3.visible = lv >= 3;
}
setBag(me, 1);
const brass = new THREE.MeshBasicMaterial({ color: 0xd4a017 });
const mkPart = (w, h, d, m) => {
  const part = { m: box(w, h, d, m, 0, 0, 0, scene, false), v: new THREE.Vector3(), t: 0 };
  part.m.visible = false;
  part.m.raycast = () => {};
  return part;
};
const casings = Array.from({ length: 8 }, () => mkPart(0.04, 0.04, 0.1, brass));
const mags = Array.from({ length: 3 }, () => mkPart(0.08, 0.2, 0.12, mat(0x111111)));
const shellGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.085, 8).rotateX(Math.PI / 2);
casings.forEach(p => { p.m.geometry = shellGeo; p.m.scale.set(1, 1, 1); });
let casingIdx = 0, magIdx = 0, wake = 0, foot = 0, rippleIdx = 0;
function launchPart(pool, idx, side, up, life, lift) {
  const p = pool[idx % pool.length], rx = -Math.cos(yaw), rz = Math.sin(yaw);
  p.m.position.set(me.x + rx * 0.4 + Math.sin(yaw) * 0.5, me.y + lift, me.z + rz * 0.4 + Math.cos(yaw) * 0.5);
  p.v.set(rx * side + rand(-0.5, 0.5), up, rz * side + rand(-0.5, 0.5));
  p.m.rotation.set(rand(0, 3), rand(0, 3), 0);
  p.t = life;
  p.m.visible = true;
}
function ejectShell() { launchPart(casings, casingIdx++, 2.5, 2.5, 0.9, me.prone ? 0.4 : crouch ? 0.95 : 1.3); }
function dropMag() { launchPart(mags, magIdx++, 0.8, 1, 1.4, 1.1); }
const ripples = Array.from({ length: 8 }, () => {
  const m = new THREE.Mesh(new THREE.RingGeometry(0.15, 0.2, 18).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.visible = false;
  m.raycast = () => {};
  m.userData.t = 1;
  scene.add(m);
  return m;
});
function spawnRipple(x, z) {
  const r = ripples[rippleIdx++ % ripples.length];
  r.position.set(x, 0.1, z);
  r.userData.t = 0;
  r.visible = true;
}
function fallStep(c, dt) {
  if (!(c.fall > 0)) return;
  c.fall -= dt;
  const t = 1 - Math.max(0, c.fall) / 1.2, k = Math.min(1, t / 0.3), f = clamp((t - 0.2) / 0.5, 0, 1) ** 2;
  const bounce = t > 0.7 ? Math.sin((t - 0.7) / 0.3 * Math.PI) * 0.08 : 0;
  c.body.rotation.set(-1.5 * f + bounce, 0, f * 0.15);
  c.body.position.set(0, f * 0.2 - k * (1 - f) * 0.3, 0);
  c.legs.forEach((l, i) => { l.rotation.set(-k * (1 - f) * 0.7 - f * (i ? 0.3 : 0), 0, (i ? 1 : -1) * f * 0.2); l.joint.rotation.x = k * (1 - f) * 1.3 + f * (i ? 0.7 : 0.1); });
  c.arms.forEach((a, i) => { a.rotation.set(-Math.sin(t * Math.PI) * 1.4, 0, (i ? 1 : -1) * f * (i ? 1.4 : 1)); a.joint.rotation.set(-0.5 * (1 - f), 0, 0); });
  if (c.fall <= 0) {
    c.g.visible = false;
    c.body.rotation.set(0, 0, 0);
    c.body.position.set(0, 0, 0);
  }
}
function charFx(dt) {
  for (const p of casings.concat(mags)) if (p.m.visible) {
    p.v.y -= 14 * dt;
    p.m.position.addScaledVector(p.v, dt);
    if (p.m.position.y > 0.05) p.m.rotation.x += dt * 14, p.m.rotation.z += dt * 9;
    if (p.m.position.y < 0.04) p.m.position.y = 0.04, p.v.set(0, 0, 0);
    if ((p.t -= dt) <= 0) p.m.visible = false;
  }
  for (const r of ripples) if (r.visible) {
    r.userData.t += dt * 1.6;
    r.scale.setScalar(1 + r.userData.t * 6);
    r.material.opacity = Math.max(0, 0.8 - r.userData.t);
    if (r.userData.t >= 1) r.visible = false;
  }
  if (car && wet > 0.3 && state === 'play' && (gas || brake) && (wake -= dt) <= 0) wake = 0.12, spawnRipple(car.x, car.z);
  for (const b of bots) fallStep(b, dt);
  fallStep(me, dt);
  if (state === 'play' && me.alive && !car && me.y < 0.3 && (Math.hypot(keys.x, keys.y) > 0.25 || slide.t > 0) && (slide.t > 0 || Math.floor(me.walk / Math.PI) !== foot)) {
    foot = Math.floor(me.walk / Math.PI);
    if (!(slide.t > 0)) noiseAt(spatial(me.x, me.z), 0.06, rand(0.14, 0.2), rand(380, 600));
    const side = Math.sin(me.walk) > 0 ? 0.15 : -0.15, at = new THREE.Vector3(me.x + Math.cos(yaw) * side, me.y + 0.08, me.z - Math.sin(yaw) * side);
    if (wet > 0.3) spawnRipple(at.x, at.z);
    else burst(at, 0xbca27a, slide.t > 0 ? 1 : 3, 0.09, 1.5, 0.8);
  }
}

/* ---------- Clash Squad and 1v1 ---------- */
let mode = 'br', score = [0, 0], cash = 0, side = 0, conn = null, peer = null, sync = 0;
const price = { ak: 1200, sg: 1000, awm: 2500, mp40: 800, m4: 1400, frag: 300, smoke: 200, vest: 600, med: 300, gloo: 200 };
const mark = scene.children.length;
box(62, 0.5, 46, 0x9a9a92, 0, -0.25, 400);
for (const k of [-1, 1]) {
  solid(61, 3, 0.5, 0xd9a58b, 0, 1.5, 400 + k * 22);
  solid(0.5, 3, 44, 0xc9d6df, k * 30, 1.5, 400);
  solid(1, 3, 9, 0xd9a58b, k * 11, 1.5, 400 + k * 6);
  tacticalBox(8, 2.4, 3, '#2f5f9e', k * 4, 400 - k * 11);
  tacticalBox(2.4, 2, 2.4, '#a8773a', k * 18, 400 - k * 5, true);
}
solid(4, 3, 4, 0xc9d6df, 0, 1.5, 400);
world.push(...scene.children.slice(mark));
function send(msg) { if (conn && conn.open) conn.send(msg); }
function place(s, team, x, z) {
  Object.assign(s, { team, x, z, y: 0, hp: 100, shield: s === me && s.alive ? s.shield : 0, alive: true, fall: 0, down: false, prone: false, reviving: 0, landed: true, jumped: true, path: [], cool: 0, yaw: team === side ? Math.PI / 2 : -Math.PI / 2 });
  s.yaw = x < 0 ? Math.PI / 2 : -Math.PI / 2;
  s.g.visible = true;
  s.chute.visible = false;
  animate(s, false, 0, false);
}
function startRound() {
  try { voiceNow && (voiceNow.stop ? voiceNow.stop() : voiceNow.pause()); } catch (e) {}
  aceSet.clear();
  clearTimeout(bannerTimer);
  $('banner').hidden = true;
  hitSrc = null;
  fadeIn(0.45);
  firstBlood = false;
  chain = roundKills = 0;
  me.prone = false;
  zone = 40;
  while (loot.length) takeLoot(0);
  shields.splice(0).forEach(w => {
    scene.remove(w.m);
    solids.splice(solids.indexOf(w.m), 1);
    walls.splice(walls.findIndex(o => o.m === w.m), 1);
  });
  if (!me.alive) slots[0] = slots[1] = null, select(2);
  slots.forEach(w => { if (w) w.mag = cap(w.type); });
  const start = side ? 26 : -26;
  place(me, side, start, 400);
  yaw = me.yaw;
  pitch = 0.2;
  let mate = 0, enemy = 0;
  bots.forEach(b => {
    if (b.remote) return place(b, b.team, -start, 400);
    const n = b.team === side ? mate++ : enemy++;
    place(b, b.team, b.team === side ? -26 : 26, 400 + [-12, 7, 14, -5][n]);
    botBuy(b);
  });
  state = 'buy';
  timer = 10;
  cash = Math.min(9000, cash + 1000);
  $('cash').textContent = cash;
  $('buy').hidden = false;
}
function fight() {
  state = 'play';
  clock = 100;
  $('buy').hidden = true;
}
function checkRound() {
  const up = team => (me.team === team && me.alive && !me.down) || bots.some(b => b.team === team && b.alive && !b.down);
  if (up(side) && up(1 - side)) return;
  const won = up(side);
  score[won ? 0 : 1]++;
  feed(won ? 'Round won' : 'Round lost');
  if (Math.max(...score) >= 4) return score[0] >= 4 ? winSlow() : finish(false);
  cash = Math.min(9000, cash + (won ? 1000 : 500));
  $('cash').textContent = cash;
  feed(`Round bonus +$${won ? 1000 : 500}`);
  state = 'round';
  timer = 3;
  firing = false;
}
function startArena(kind) {
  mode = kind;
  enter();
  cash = 500;
  if (kind === 'cs') for (let i = 1; i < 8; i++) {
    const b = soldier(skins[i < 4 ? 2 : 1], botNames[nameAt++ % botNames.length]);
    b.team = i < 4 ? 0 : 1;
    b.boss = i === 4;
    bots.push(b);
  }
  startRound();
}
document.querySelectorAll('[data-buy]').forEach(btn => {
  btn.onclick = () => {
    const k = btn.dataset.buy;
    if (cash < price[k] || state !== 'buy') return;
    cash -= price[k];
    $('cash').textContent = cash;
    if (guns[k]) give(k);
    else if (k === 'vest') me.shield = 100;
    else if (k === 'med') meds++;
    else if (k === 'frag') frags++;
    else if (k === 'smoke') smokes++;
    else gloos++;
  };
});
function wire(c, team) {
  conn = c;
  c.on('open', () => {
    side = team;
    const rival = soldier(skins[1], 'Friend');
    Object.assign(rival, { remote: true, team: 1 - team });
    bots = [rival];
    startArena('duel');
  });
  c.on('data', m => {
    const r = bots[0];
    if (!r) return;
    if (m.t === 's') {
      Object.assign(r, { x: m.x, z: m.z, y: m.y, yaw: m.a, crouch: m.c, prone: m.pr });
      if (r.alive) r.g.visible = !m.k;
      equip(r, m.g);
      r.weapon = m.g;
    } else if (m.t === 'h') hurt(me, m.d, r);
    else if (m.t === 'f') {
      tracer(new THREE.Vector3(...m.a), new THREE.Vector3(...m.b));
      enemyShot({ x: m.a[0], z: m.a[2] }, r.weapon || 'ak');
    }
    else if (m.t === 'w') wall(m.x, m.z, m.a);
    else if (m.t === 'n') launch(m.k, m.p, m.v, false);
    else if (m.t === 'c') say(m.i, false);
    else if (m.t === 'd' && r.alive) {
      r.alive = r.g.visible = false;
      announce();
      checkRound();
    }
  });
  c.on('close', () => {
    if (state !== 'end') alert('Your friend disconnected.');
    location.reload();
  });
}
function room(host) {
  sound();
  const say = t => { $('status').textContent = t; };
  const code = host ? String(Math.floor(rand(1000, 10000))) : $('code').value.trim();
  if (!window.Peer || code.length !== 4) return say(window.Peer ? 'Enter the 4-digit code.' : 'No connection to PeerJS.');
  if (peer) peer.destroy();
  conn = null;
  say('Connecting…');
  peer = host ? new Peer('bi3d-room-' + code) : new Peer();
  peer.on('error', e => say(e.type === 'peer-unavailable' ? 'Room not found.' : 'Connection error. Try again.'));
  peer.on('open', () => {
    if (!host) return wire(peer.connect('bi3d-room-' + code, { reliable: true }), 1);
    say('Room code: ' + code + '. Waiting for your friend.');
  });
  if (host) peer.on('connection', c => { if (!conn) wire(c, 0); });
}
$('create').onclick = () => room(true);
$('join').onclick = () => room(false);
let picked = 'br';
document.querySelectorAll('[data-mode]').forEach(b => {
  b.onclick = () => {
    picked = b.dataset.mode;
    $('room').hidden = picked !== 'duel';
    $('start').hidden = picked === 'duel';
    document.querySelectorAll('[data-mode]').forEach(o => o.classList.toggle('on', o === b));
  };
});
$('start').onclick = () => {
  if (peer) peer.destroy();
  if (picked === 'br') startBR();
  else if (picked === 'train') startTrain();
  else startArena('cs');
};
bake(world.flatMap(o => o.isGroup ? o.children.slice() : o).filter(o => o.isMesh && !o.isInstancedMesh), scene, true);
canopies.length = 0;
cars.forEach(c => {
  bake(c.g.children.slice(), c.g);
  c.blob = mesh(blobGeo, blobMat, 0, 0.05, 0, c.g, false);
  c.blob.scale.set(1.8, 1, 2.6);
  c.blob.raycast = () => {};
  if (!cfg.low) for (const side of [-1, 1]) {
    const lamp = new THREE.Mesh(glowQuad, haloMat);
    lamp.position.set(side * (c.cng ? 0.35 : 0.8), 0.9, c.cng ? 1.25 : 2.15);
    lamp.scale.setScalar(c.cng ? 0.9 : 1.3);
    lamp.raycast = () => {};
    c.g.add(lamp);
  }
});
/* ---------- Rooftop twilight lobby (its own scene: no ocean, world not drawn) ---------- */
const lobbyScene = new THREE.Scene(), roof = new THREE.Group();
lobbyScene.fog = new THREE.FogExp2(0x4a2350, 0.012);
roof.position.x = -300;
lobbyScene.add(roof, new THREE.HemisphereLight(0x8a7dff, 0x3a2418, 1.1));
const dusk = new THREE.DirectionalLight(0xffa25a, 2.6), rimL = new THREE.DirectionalLight(0x35e0ff, 1.8);
dusk.position.set(-295, 7, 5); rimL.position.set(-305, 4, -6);
dusk.target.position.set(-300, 0, 0); rimL.target.position.set(-300, 1, 0);
Object.assign(dusk.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 });
dusk.shadow.mapSize.set(1024, 1024);
lobbyScene.add(dusk, dusk.target, rimL, rimL.target);
const put = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); roof.add(o); return o; };
const basic = (color, extra) => new THREE.MeshBasicMaterial({ color, ...extra });
const neon = (color, opacity = 1) => basic(color, { transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
const std = (color, metalness = 0.3, roughness = 0.6) => cfg.low ? new THREE.MeshLambertMaterial({ color }) : new THREE.MeshStandardMaterial({ color, metalness, roughness });
const glow = (color, opacity, x, y, z, w, h) => { const m = additive(opacity); m.color.set(color); m.fog = false; put(glowQuad, m, x, y, z).scale.set(w, h, 1); };
put(new THREE.SphereGeometry(80, 24, 16), basic(0xffffff, { side: THREE.BackSide, fog: false, depthWrite: false, map: canvasTex(256, '#160f3a', (x, n) => {
  const g = x.createLinearGradient(0, 0, 0, n);
  [[0, '#0b0a28'], [0.33, '#33205e'], [0.45, '#a83b6b'], [0.5, '#ff9a4a'], [0.56, '#4a1f48'], [1, '#0a0818']].forEach(s => g.addColorStop(...s));
  x.fillStyle = g; x.fillRect(0, 0, n, n);
}) }), 0, 0, 0).renderOrder = -1;
glow(0xffb45a, 0.9, -16, 3, -68, 34, 34);
// skyline with warm windows
const windows = canvasTex(128, '#120d26', (x, n) => { for (let i = 6; i < n; i += 12) for (let j = 6; j < n; j += 10) if (Math.random() < 0.38) { x.fillStyle = ['#ffd27a', '#ffb057', '#8fdcff'][Math.random() * 3 | 0]; x.fillRect(i, j, 5, 4); } });
const towers = new THREE.InstancedMesh(boxGeo, basic(0xffffff, { map: windows }), cfg.low ? 34 : 60), dummy = new THREE.Object3D();
for (let i = 0; i < towers.count; i++) {
  const h = rand(10, 27);
  dummy.position.set(-60 + (i / towers.count) * 120 + rand(-2, 2), -20 + h / 2, -rand(48, 62));
  dummy.scale.set(rand(2.5, 5), h, 3);
  dummy.updateMatrix();
  towers.setMatrixAt(i, dummy.matrix);
}
roof.add(towers);
// Padma Bridge: deck, pylons, glowing cables, reflections
put(boxGeo, std(0x241a38), 0, -3.2, -32).scale.set(90, 0.5, 2);
const cable = [];
for (let px = -36; px <= 36; px += 18) {
  put(boxGeo, std(0x35264c), px, -1.6, -32).scale.set(0.6, 8, 0.6);
  for (let k = -8; k <= 8; k += 2) if (k) cable.push(px, 2.3, -32, px + k, -3, -32);
  glow(0xff4d6d, 0.9, px, 2.5, -31.5, 1.6, 1.6);
}
roof.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(cable, 3)), new THREE.LineBasicMaterial({ color: 0xffc869 })));
for (let x = -44; x <= 44; x += 4) glow(0xffc869, 0.8, x, -2.7, -31, 0.9, 0.9), glow(0xff9a3c, 0.35, x + rand(-1, 1), -7, -31, 0.7, rand(4, 7));
for (const [c, z, y] of [[0xc0558a, -40, -5], [0x6b4bd0, -22, -7], [0xff8a5c, -55, -2]]) glow(c, 0.22, 0, y, z, 120, 11);
// helipad roof, edge lights and neon pedestals
const pad = canvasTex(512, '#1c2030', (x, n) => {
  speckle(x, n, 2500, ['#252a3c', '#161926']);
  x.strokeStyle = '#ffc43d'; x.lineWidth = 8;
  for (const r of [0.44, 0.3]) { x.beginPath(); x.arc(n / 2, n / 2, n * r, 0, 7); x.stroke(); }
  x.fillStyle = '#cfd8ff55'; x.font = `900 ${n * 0.36}px sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('H', n / 2, n / 2);
});
put(new THREE.CylinderGeometry(7, 7, 0.4, 48), [std(0x262b40), basic(0x9a9ab0, { map: pad }), std(0x262b40)], 0, -0.45, -0.5).receiveShadow = true;
put(boxGeo, std(0x171a28), 0, -3.2, -1).scale.set(17, 5, 15);
for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; glow(i % 2 ? 0x35e0ff : 0xffb347, 1, Math.cos(a) * 6.8, -0.1, Math.sin(a) * 6.8 - 0.5, 0.45, 0.45); }
const spinners = [];
function pedestal(x, color) {
  const g = new THREE.Group();
  g.position.x = x;
  const add = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; g.add(o); return o; };
  add(new THREE.CylinderGeometry(0.85, 0.98, 0.24, 40), std(0x20253a, 0.8, 0.3), -0.13).receiveShadow = true;
  add(new THREE.TorusGeometry(0.86, 0.025, 6, 48).rotateX(Math.PI / 2), neon(color), 0);
  add(new THREE.TorusGeometry(1.01, 0.018, 6, 48).rotateX(Math.PI / 2), neon(0xffc43d), -0.22);
  for (let i = 0; i < 3; i++) spinners.push(add(new THREE.RingGeometry(1.1, 1.17, 16, 1, i * 2.09, 1.3).rotateX(-Math.PI / 2), neon(color, 0.8), -0.2));
  add(new THREE.CylinderGeometry(0.84, 0.84, 0.5, 40, 1, true), neon(color, 0.09), 0.25);
  roof.add(g);
  return g;
}
pedestal(0, 0x35e0ff);
const matePad = pedestal(1.75, 0xff4fd8);
// golden embers
const emberCount = cfg.low ? 50 : 130, ember = new Float32Array(emberCount * 3);
for (let i = 0; i < ember.length; i += 3) ember.set([rand(-8, 8), rand(0, 6), rand(-9, 3)], i);
const embers = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(ember, 3)), new THREE.PointsMaterial({ color: 0xffc85a, size: 0.07, map: radial, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
embers.frustumCulled = false;
roof.add(embers);
const tags = [0, 1].map(() => $('lobby').appendChild(Object.assign(document.createElement('div'), { className: 'tag', hidden: true })));
const tagPos = new THREE.Vector3();
let lobbyShadow = null;
function renderView(dt) {
  const inLobby = state === 'lobby' && !$('lobby').hidden, home = inLobby ? lobbyScene : scene;
  if (me.g.parent !== home) home.add(me.g);
  if (mate && mate.g.parent !== home) home.add(mate.g);
  [me, mate].forEach((s, i) => {
    if (!s) return;
    const air = inLobby ? Math.sin(elapsed * 2.2 + i * 2) : 0;
    s.body.scale.set(1 + air * 0.007, 1 + air * 0.011, 1 + air * 0.018);
    if (inLobby && !(s.emote > 0)) s.body.rotation.y = Math.sin(elapsed * 0.6 + i) * 0.07;
  });
  if (!inLobby) return renderer.render(scene, camera);
  if (!cfg.low) lobbyScene.environment = scene.environment;
  if (lobbyShadow !== renderer.shadowMap.enabled) {
    lobbyShadow = dusk.castShadow = renderer.shadowMap.enabled;
    lobbyScene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => { m.needsUpdate = true; }); });
  }
  renderer.toneMappingExposure = 1.1;
  spinners.forEach(s => { s.rotation.y += dt * 0.8; });
  for (let i = 1; i < ember.length; i += 3) if ((ember[i] += dt * (0.15 + (i % 7) * 0.04)) > 6) ember[i] = 0;
  embers.geometry.attributes.position.needsUpdate = true;
  camera.position.set(-300 + Math.sin(elapsed * 0.25) * 0.2, 1.9 + Math.sin(elapsed * 0.4) * 0.06, 4.6 + Math.sin(elapsed * 0.17) * 0.15);
  camera.lookAt(-300, 1.2, 0);
  camera.updateMatrixWorld();
  const friend = mate && mate.g.visible;
  matePad.visible = !!friend;
  [me, friend && mate].forEach((s, i) => {
    tags[i].hidden = !s;
    if (!s) return;
    const label = i ? s.name : clanTag() + ($('name').value || 'You');
    if (tags[i].dataset.n !== label) tags[i].dataset.n = label, tags[i].innerHTML = `${esc(label)}<b>✓ READY</b>`;
    tagPos.set(s.x, 2.45, s.z).project(camera);
    tags[i].style.left = (tagPos.x + 1) * 50 + '%';
    tags[i].style.top = (1 - tagPos.y) * 50 + '%';
  });
  renderer.render(lobbyScene, camera);
}

/* ---------- Vector icons on every button ---------- */
const icons = {
  mute: 'M3 9h4l5-5v16l-5-5H3zM16 9l6 6M22 9l-6 6', skull: 'M5 11a7 7 0 0 1 14 0v4h-3v4H8v-4H5zM9 11h.01M15 11h.01M11 19v-3M13 19v-3',
  shirt: 'M8 3L3 7l3 4 2-1v11h8V10l2 1 3-4-5-4q-4 3-8 0z', gun: 'M2 8h18v4h-8l-1 3H9l-2 5H4l2-8H2zM16 5v3', wheel: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M12 3v18M3 12h18M6 6l12 12M18 6L6 18',
  target: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0M8 12a4 4 0 1 0 8 0a4 4 0 1 0-8 0M12 12h.01', cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4q0 5 4 5M17 6h3q0 5-4 5M12 14v5M8 20h8',
  users: 'M5 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0M2 21q1-7 7-7t7 7M16 4q4 2 0 8M18 14q4 2 4 7', gift: 'M3 9h18v4H3zM5 13v8h14v-8M12 9v12M12 9C4 9 6 0 12 9c6-9 8 0 0 0',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11a7 7 0 0 0 14 0M12 18v4', spk: 'M3 9h4l5-5v16l-5-5H3zM16 8q3 4 0 8M19 5q6 7 0 14', gear: 'M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0M12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3',
  play: 'M7 4l13 8-13 8z', bolt: 'M13 2L4 14h7l-1 8 9-12h-7z', bomb: 'M5 14a7 7 0 1 0 14 0a7 7 0 1 0-14 0M10 7V3h5l4 3', cloud: 'M7 19a5 5 0 0 1 0-10 6 6 0 0 1 11 2 4 4 0 0 1-1 8z',
  car: 'M3 17v-5l3-6h12l3 6v5zM3 12h18M6 17v3M18 17v3', horn: 'M3 10v4h4l9 5V5l-9 5zM19 9v6', up: 'M12 21V4M5 11l7-7 7 7', stop: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM8 12h8',
  cart: 'M3 4h3l3 11h9l3-8H7M10 20h.01M17 20h.01', plus: 'M12 4v16M4 12h16', chute: 'M3 10q9-13 18 0zM3 10l9 9 9-9M12 19v3', check: 'M4 12l5 6L20 6', x: 'M5 5l14 14M19 5L5 19', search: 'M4 10a6 6 0 1 0 12 0a6 6 0 1 0-12 0M15 15l6 6', share: 'M12 15V3M7 8l5-5 5 5M5 13v8h14v-8', copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
};
const uri = d => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='${d}'/></svg>`)}")`;
const iconMap = [['#tabVault', 'shirt', 'Vault'], ['#tabWeapon', 'gun', 'Weapon'], ['#tabLuck', 'wheel', 'Luck Royale'], ['#tabMis', 'target', 'Missions'], ['#tabBoard', 'cup', 'Districts'], ['#tabFriends', 'users', 'Friends'], ['#tabDaily', 'gift', 'Daily Bonus'],
  ['#mic', 'mic', ''], ['#spk', 'spk', ''], ['#pause', 'gear', ''], ['[data-mode="br"]', 'chute'], ['[data-mode="cs"]', 'users'], ['[data-mode="duel"]', 'target'], ['[data-mode="train"]', 'gun'], ['#start,#again', 'play'], ['#play', 'play', 'PLAY'],
  ['#skill,[data-diff]', 'bolt'], ['[data-gloo]', 'shirt'], ['[data-board]', 'cup'], ['#frag', 'bomb'], ['#smoke', 'cloud'], ['#drive', 'car'], ['#horn', 'horn'], ['#gas', 'up'], ['#brake', 'stop'], ['#slots button,[data-gun],[data-buy]', 'gun'], ['#shopbtn', 'cart', 'Shop'], ['#revive,[data-use]', 'plus'], ['#eject', 'chute'],
  ['#copy', 'copy'], ['#helmet', 'shirt'], ['#create,#fadd', 'plus'], ['#join,#dclaim,#hsave', 'check'], ['#spin', 'wheel'], ['#share', 'share'], ['[data-close],#done,#close,#packclose,#leave,[data-drop]', 'x'], ['[data-tab],#customhud,#hreset', 'gear'], ['#fadd', 'search'], ['#f-friends', 'users'], ['#f-add', 'search'], ['#f-req', 'gift']];
function decorate() {
  for (const [sel, icon, label] of iconMap) document.querySelectorAll(sel).forEach(b => {
    if (label !== undefined && !b.classList.contains('ico')) b.textContent = label;
    if (label === '') b.classList.add('solo');
    b.classList.add('ico');
    b.style.setProperty('--i', uri(icons[icon]));
  });
}
decorate();
new MutationObserver(decorate).observe($('packlist'), { childList: true });
if (cfg.low) document.body.classList.add('low');

/* ---------- Behind-you callout and airdrop smoke ---------- */
let behindAt = 0;
function liveExtras() {
  if (state !== 'play') return;
  if (performance.now() > behindAt && bots.some(b => b.alive && !b.down && b.tgt === me && b.los && gap(b, me) < 14 && (b.x - me.x) * Math.sin(yaw) + (b.z - me.z) * Math.cos(yaw) < -0.4 * gap(b, me))) {
    behindAt = performance.now() + 12000;
    playVoice('behind');
  }
  for (const l of loot) if (l.air && performance.now() > (l.puff || 0)) {
    l.puff = performance.now() + 110;
    burst(l.g.position.clone().setY(l.g.position.y + rand(0, 28)), 0xff2a2a, 2, 0.6, -3.5, 0.7);
  }
}

/* ---------- Gloo wall skins ---------- */
let glooSkin = +localStorage.getItem('bi-gloo') || 0;
const glooColors = [0x8fe3ff, 0x006a4f, 0xffc409];
const GlooMat = cfg.low ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial;
mats[0x006a4f] = new GlooMat({ map: canvasTex(128, '#006a4e', (x, n) => { x.fillStyle = '#f42a41'; x.beginPath(); x.arc(n / 2, n / 2, n * 0.27, 0, 7); x.fill(); }), emissive: 0x003322, transparent: true, opacity: 0.88 });
mats[0xffc409] = new GlooMat({ color: 0xffc423, ...(cfg.low ? {} : { metalness: 0.7, roughness: 0.25 }), emissive: 0x6a4300, transparent: true, opacity: 0.85 });
const markGloo = () => document.querySelectorAll('[data-gloo]').forEach(b => b.classList.toggle('on', +b.dataset.gloo === glooSkin));
document.querySelectorAll('[data-gloo]').forEach(b => { b.onclick = () => { glooSkin = +b.dataset.gloo; localStorage.setItem('bi-gloo', glooSkin); markGloo(); }; });
markGloo();

/* ---------- Online leaderboard + clans (Firebase REST, free tier) ---------- */
// paste your own two values here; empty = offline demo board
const FIREBASE = { apiKey: '', databaseURL: '' };
let session = null, boardTab = 'players', online = null;
const fbReady = () => FIREBASE.apiKey && FIREBASE.databaseURL;
async function fbJson(url, options) {
  const r = await fetch(url, options);
  if (!r.ok) throw new Error(r.status);
  return r.json();
}
async function fbSession() {
  if (session && Date.now() < session.until) return session;
  const refresh = localStorage.getItem('bi-fb');
  const r = refresh
    ? await fbJson(`https://securetoken.googleapis.com/v1/token?key=${FIREBASE.apiKey}`, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refresh }) })
    : await fbJson(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${FIREBASE.apiKey}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' });
  localStorage.setItem('bi-fb', r.refresh_token || r.refreshToken);
  return session = { id: r.user_id || r.localId, token: r.id_token || r.idToken, until: Date.now() + 3000000 };
}
async function pushScore() {
  if (!fbReady()) return;
  const s = await fbSession();
  await fbJson(`${FIREBASE.databaseURL}/players/${s.id}.json?auth=${s.token}`, { method: 'PUT', body: JSON.stringify({ name: ($('name').value || 'Player').slice(0, 16), district: $('district').value, clan: $('clan').value.trim().toUpperCase().slice(0, 5), rp: saved('rp'), t: { '.sv': 'timestamp' } }) });
}
function drawBoard() {
  document.querySelectorAll('[data-board]').forEach(b => b.classList.toggle('on', b.dataset.board === boardTab));
  const row = (label, score, mine, i) => `<div class="${mine ? 'me' : ''}"><span>#${i + 1} ${esc(label)}</span><b>${score}</b></div>`;
  const district = $('district').value, clan = $('clan').value.trim().toUpperCase();
  if (!online) {
    $('bmsg').textContent = fbReady() ? 'লোড হচ্ছে…' : 'অফলাইন ডেমো স্কোর (Firebase সেট করা হয়নি)';
    $('blist').innerHTML = boardTab === 'districts' ? boardRows().slice(0, 10).map((r, i) => row(r.d, r.score, r.d === district, i)).join('') : '';
    return;
  }
  $('bmsg').textContent = `লাইভ: সেরা ${online.length} জন প্লেয়ার`;
  if (boardTab === 'players') {
    $('blist').innerHTML = online.slice(0, 20).map((p, i) => row(`${p.clan ? '[' + p.clan + '] ' : ''}${p.name} · ${p.district}`, +p.rp || 0, p.id === session?.id, i)).join('');
    return;
  }
  const key = boardTab === 'clans' ? 'clan' : 'district', total = {};
  online.forEach(p => { if (p[key]) total[p[key]] = (total[p[key]] || 0) + (+p.rp || 0); });
  $('blist').innerHTML = Object.entries(total).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([n, v], i) => row(n, v, n === (key === 'clan' ? clan : district), i)).join('') || '<p>এখনো কোনো ক্ল্যান নেই।</p>';
}
async function loadBoard() {
  drawBoard();
  if (!fbReady()) return;
  try {
    await pushScore();
    const data = await fbJson(`${FIREBASE.databaseURL}/players.json?orderBy=%22rp%22&limitToLast=200`);
    online = Object.entries(data || {}).map(([id, p]) => ({ ...p, id })).sort((a, b) => b.rp - a.rp);
    drawBoard();
  } catch (e) {
    $('bmsg').textContent = 'সার্ভারে সংযোগ হলো না। Firebase সেটিং দেখুন।';
  }
}
$('clan').value = localStorage.getItem('bi-clan') || '';
$('clan').onchange = () => { localStorage.setItem('bi-clan', $('clan').value.trim()); loadBoard(); };
document.querySelectorAll('[data-board]').forEach(b => { b.onclick = () => { boardTab = b.dataset.board; drawBoard(); }; });
$('tabBoard').onclick = () => { $('board').hidden = false; loadBoard(); };

/* ---------- Cargo plane airdrop ---------- */
let flight = null;
const columnMat = new THREE.MeshBasicMaterial({ color: 0xff2020, fog: false, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide });
const columnGeo = new THREE.CylinderGeometry(3.2, 0.4, 75, 10, 1, true);
const chuteMat = new THREE.MeshBasicMaterial({ color: 0xffc12e });
const chuteHalo = new THREE.MeshBasicMaterial({ color: 0xffa000, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false });
function engineSound() {
  if (!ac || !+cfg.sfx) return null;
  const gain = ac.createGain(), filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 320;
  gain.gain.value = 0;
  const oscs = [62, 66, 124].map(f => {
    const o = ac.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.connect(filter);
    o.start();
    return o;
  });
  filter.connect(gain);
  gain.connect(bus());
  return { gain, stop: () => { oscs.forEach(o => o.stop()); gain.disconnect(); } };
}
function callAirdrop(x, z) {
  if (flight) return;
  const craft = plane.clone();
  craft.visible = true;
  craft.rotation.set(0, Math.PI / 2, 0);
  craft.scale.setScalar(0.7);
  scene.add(craft);
  flight = { craft, x, z, start: clock, dropped: false, engine: engineSound() };
  feed('🔴 কার্গো প্লেন আসছে! AWM + Vest Lv.3 + Medkit + Gloo');
  playVoice('airdrop');
}
function dropCrate(x, z) {
  addLoot(x, z, 'air');
  const l = loot[loot.length - 1];
  l.g.position.y = 46;
  l.chute.material = chuteMat;
  const halo = new THREE.Mesh(sphere, chuteHalo), column = new THREE.Mesh(columnGeo, columnMat);
  halo.scale.setScalar(1.25);
  l.chute.add(halo);
  column.position.y = 37.5;
  const beacon = new THREE.Mesh(sphere, beaconMat);
  beacon.scale.setScalar(0.4);
  beacon.position.y = 0.9;
  beacon.raycast = column.raycast = () => {};
  l.g.add(beacon);
  l.g.add(column);
}
function updateFlight() {
  if (!flight) return;
  const t = clock - flight.start, x = flight.x - 140 + t * 35;
  if (mode !== 'br' || state !== 'play' || t > 8) {
    scene.remove(flight.craft);
    flight.engine?.stop();
    flight = null;
    return;
  }
  flight.craft.position.set(x, 52, flight.z);
  if (flight.engine) flight.engine.gain.gain.value = 0.16 * cfg.sfx * clamp(1 - Math.hypot(x - me.x, flight.z - me.z) / 90, 0, 1);
  if (!flight.dropped && x >= flight.x) flight.dropped = true, dropCrate(flight.x, flight.z);
}

/* ---------- Emotes ---------- */
function playEmote(type) {
  if (!me.alive || me.down || car) return;
  me.emoteType = type;
  me.emote = 3.6;
  $('emotepick').hidden = true;
}
press('emote', () => { $('emotepick').hidden = !$('emotepick').hidden; });
document.querySelectorAll('[data-emote]').forEach(b => { b.onclick = () => playEmote(+b.dataset.emote); });

/* ---------- Clan tag + live board ---------- */
const clanTag = () => { const t = $('clan').value.trim().toUpperCase().slice(0, 5); return t ? `[${t}] ` : ''; };
setInterval(() => { if (!$('board').hidden && fbReady()) loadBoard(); }, 15000);

/* ---------- Kill feed ---------- */
function killFeed(by, victim, head) {
  const real = o => o === me || o.remote;
  const nm = o => `<span class="${real(o) ? 'real' : 'bot'}">${real(o) ? '👑' : o.boss ? '[BOSS]' : '[BOT]'} ${esc(o === me ? clanTag() + ($('name').value || 'You') : o.name)}</span>`;
  const gunName = by && (by.used || (by === me ? '' : 'Fists'));
  const icon = d => `<i class="kico" style="--i:${uri(d).replace(/'/g, '%27').replace(/"/g, "'")}"></i>`;
  const row = document.createElement('div');
  row.className = 'kill' + (by === me ? ' mine' : victim === me ? ' dead' : '') + (by ? real(by) ? ' byreal' : ' bybot' : '');
  row.innerHTML = `<b>${by ? nm(by) : 'Blue Zone'}</b>${by ? icon(gunName ? icons.gun : icons.bomb) + `<small>${gunName || 'Explosive'}</small>` : ''}${head ? icon(icons.skull) : ''}<b>${nm(victim)}</b>`;
  const badge = t => row.insertAdjacentHTML('beforeend', `<span class="kbadge">${t}</span>`);
  if (head) row.classList.add('gold'), badge('★ HEADSHOT');
  if (by === me && chain > 1) badge('x' + chain);
  $('feed').appendChild(row);
  while ($('feed').children.length > 4) $('feed').firstChild.remove();
  setTimeout(() => row.remove(), 4500);
}

/* ---------- Glowing gun skins ---------- */
const skinGlow = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.BackSide, blending: THREE.AdditiveBlending, depthWrite: false });
for (const [w, h, d, z] of [[0.13, 0.19, 0.52, 0], [0.14, 0.14, 0.34, 0.36]]) {
  const shell = new THREE.Mesh(boxGeo, skinGlow);
  shell.scale.set(w, h, d);
  shell.position.z = z;
  shell.raycast = () => {};
  me.gun.add(shell);
}
const gunSkins = [
  { id: 'emerald', name: 'Emerald BD', cost: 800, glow: 0x00ff9c, base: '#007a52', draw: (x, n) => { x.fillStyle = '#f42a41'; for (let i = -n; i < n; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 9, 0); x.lineTo(i + 9 + n, n); x.lineTo(i + n, n); x.fill(); } } },
  { id: 'dragon', name: 'Golden Dragon', cost: 1500, glow: 0xffa000, base: '#d9a520', draw: (x, n) => { x.strokeStyle = '#6b2a00'; x.lineWidth = 3; for (let j = 0; j < n + 16; j += 14) for (let i = (j / 14 % 2) * 10; i < n + 16; i += 20) { x.beginPath(); x.arc(i, j, 10, 0, Math.PI); x.stroke(); } } },
];
for (const s of gunSkins) {
  const b = document.createElement('button');
  const label = () => { b.textContent = owned.has('g' + s.id) ? s.name : `🔒 ${s.name} · ${s.cost}`; };
  b.style.borderColor = hex(s.glow);
  b.onclick = () => {
    if (!unlock('g' + s.id, s.cost)) return;
    label();
    if (!s.mat) {
      const map = canvasTex(128, s.base, s.draw);
      s.mat = new (hiGfx ? THREE.MeshPhysicalMaterial : cfg.low ? THREE.MeshLambertMaterial : THREE.MeshStandardMaterial)({ ...(hiGfx ? { clearcoat: 1, metalness: 0.6, roughness: 0.25 } : {}), map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.55 });
    }
    me.gun.traverse(o => { if (o.isMesh && o.material === gunMat) o.material = s.mat; });
    gunMat = s.mat;
  };
  label();
  $('weapons').appendChild(b);
}

/* ---------- Phased Blue Zone ---------- */
// [shrink starts, shrink ends, new radius]
const zonePhases = [[30, 50, 110], [70, 90, 65], [110, 130, 32], [150, 170, 10]];
function zoneInfo(t) {
  let r = 175;
  for (const [a, b, to] of zonePhases) {
    if (t < a) return { r, text: `Zone shrinks in ${Math.ceil(a - t)}s` };
    if (t < b) return { r: r + (to - r) * (t - a) / (b - a), text: `⚠ Zone closing: ${Math.ceil(b - t)}s` };
    r = to;
  }
  return { r, text: 'Final zone' };
}

/* ---------- Minimap arrows and crates ---------- */
function radar() {
  const cs = mode === 'cs', k = cs ? 1.7 : 0.29, oz = cs ? 400 : 0;
  const arrow = (s, angle, color, size) => {
    map.save();
    map.translate(55 + s.x * k, 55 + (s.z - oz) * k);
    map.rotate(-angle);
    map.fillStyle = color;
    map.strokeStyle = '#000';
    map.beginPath();
    map.moveTo(0, size);
    map.lineTo(-size * 0.75, -size * 0.7);
    map.lineTo(0, -size * 0.3);
    map.lineTo(size * 0.75, -size * 0.7);
    map.closePath();
    map.fill();
    map.stroke();
    map.restore();
  };
  if (cs) map.clearRect(0, 0, 110, 110), map.fillStyle = '#263238', map.fillRect(5, 19, 100, 72);
  for (const b of bots) if (b.alive && b.landed) {
    if (b.team === me.team) arrow(b, b.yaw, '#2dff7a', 5);
    else if (gap(b, me) < (cs ? 18 : 35)) arrow(b, b.yaw, '#ff3030', 5);
  }
  if (!cs) for (const l of loot) if (l.air) {
    const x = 55 + l.g.position.x * k, y = 55 + l.g.position.z * k, s = 4 + Math.sin(elapsed * 6);
    map.fillStyle = '#ff8f00';
    map.strokeStyle = '#fff';
    map.fillRect(x - s, y - s, s * 2, s * 2);
    map.strokeRect(x - s, y - s, s * 2, s * 2);
    map.beginPath();
    map.arc(x, y - s - 1, s, Math.PI, 0);
    map.stroke();
  }
  if (state !== 'wait') arrow(state === 'plane' ? plane.position : me, yaw, '#ffeb3b', 6);
}
let tickAt = 0;
function zoneWarning() {
  const out = mode === 'br' && state === 'play' && me.alive && me.landed && Math.hypot(me.x, me.z) > zone;
  $('zonefx').classList.toggle('on', out);
  if (out && performance.now() > tickAt) tickAt = performance.now() + 700, beep(1600, 1200, 0.05, 'square', 0.14);
  const skin = gunSkins.find(s => s.mat && s.mat === gunMat);
  skinGlow.opacity = skin ? 0.3 + Math.sin(elapsed * 4) * 0.12 : 0;
  if (skin) skinGlow.color.set(skin.glow);
}

/* ---------- Master mute ---------- */
function applyMute() {
  if (master) master.gain.value = muted ? 0 : 1;
  voice.volume = muted ? 0 : 1;
  voice.muted = muted || !$('spk').classList.contains('on');
  $('mute').style.setProperty('--i', uri(muted ? icons.mute : icons.spk));
  $('mute').setAttribute('aria-pressed', muted);
}
$('mute').onclick = () => {
  muted = !muted;
  localStorage.setItem('bi-mute', muted ? '1' : '0');
  applyMute();
};
applyMute();

/* ---------- Cinematic graphics ---------- */
const scenery = new THREE.Group();   // STANDARD / ULTRA scenery, hidden in SMOOTH
scene.add(scenery);
// value noise, then ridged and domain-warped for eroded-looking hills
const hash = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), u = (x - i) ** 2 * (3 - 2 * (x - i)), v = (z - j) ** 2 * (3 - 2 * (z - j));
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}
function ridged(x, z) {
  let sum = 0, amp = 0.55, f = 1;
  x += vnoise(x * 0.6, z * 0.6) * 1.6;
  for (let o = 0; o < 5; o++, f *= 2.1, amp *= 0.5) sum += amp * (1 - Math.abs(vnoise(x * f, z * f) * 2 - 1)) ** 2;
  return sum;
}
if (hiGfx) {
  const geo = new THREE.RingGeometry(206, 285, 160, 10).rotateX(-Math.PI / 2), p = geo.attributes.position, col = [], c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z);
    // open to east and west for the river, spawn island and plane route
    const env = Math.sin(clamp((r - 206) / 79, 0, 1) * Math.PI) * clamp(Math.abs(z / r) * 2 - 0.5, 0, 1);
    p.setY(i, -1 + env * ridged(x / 38, z / 38) * 46);
  }
  geo.computeVertexNormals();
  const n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), light = 0.55 + 0.6 * Math.max(0, n.getX(i) * 0.5 + n.getY(i) * 0.6 + n.getZ(i) * 0.3);
    c.set(y < 3 ? 0x8a7a4a : n.getY(i) < 0.75 ? 0x6e5a48 : 0x3f6b35).multiplyScalar(light);
    col.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  // haze takes the live fog colour, so sunset, noon and rain all change the distance
  scenery.add(new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexColors: true, side: THREE.DoubleSide, uniforms: { haze: { value: scene.fog.color } },
    vertexShader: 'varying vec3 c;varying float h;void main(){c=color;h=position.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'uniform vec3 haze;varying vec3 c;varying float h;void main(){gl_FragColor=vec4(mix(c,haze,clamp(.3-h/140.,.05,.3)),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })));
}
// layered soft clouds: many camera-facing puffs in one draw call
const cloudMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { lit: { value: new THREE.Color(0xfff1dc) }, shade: { value: sky.material.uniforms.hor.value } },
  vertexShader: 'attribute vec4 puff;varying vec2 u;varying float s;void main(){u=position.xy;s=fract(puff.w*.37);vec4 m=modelViewMatrix*vec4(puff.xyz,1.);m.xy+=position.xy*puff.w*vec2(1.5,.8);gl_Position=projectionMatrix*m;}',
  fragmentShader: 'uniform vec3 lit,shade;varying vec2 u;varying float s;void main(){float r=length(u)+.13*sin(u.x*7.+s*40.)*sin(u.y*6.+s*19.);float a=smoothstep(1.,.15,r)*.55;gl_FragColor=vec4(mix(shade,lit,smoothstep(-.6,.7,u.y)),a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' });
{
  const geo = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(2, 2), puffs = [];
  geo.index = quad.index;
  geo.setAttribute('position', quad.attributes.position);
  for (let k = 0; k < 13; k++) {
    const a = rand(0, 6.3), r = rand(60, 210), y = rand(75, 110);
    for (let i = 0; i < 6; i++) puffs.push(Math.cos(a) * r + rand(-18, 18), y + rand(-4, 7), Math.sin(a) * r + rand(-12, 12), rand(8, 18));
  }
  geo.setAttribute('puff', new THREE.InstancedBufferAttribute(new Float32Array(puffs), 4));
  geo.instanceCount = puffs.length / 4;
  const clouds3d = new THREE.Mesh(geo, cloudMat);
  clouds3d.frustumCulled = false;
  scenery.add(clouds3d);
}
// golden-hour scattering band on the horizon
sky.material.fragmentShader = sky.material.fragmentShader.replace('c+=sc*', 'c=mix(c,sc,pow(1.-min(abs(v.y),1.),7.)*(.05+.35*pow(s,3.)));c+=sc*');
sky.material.needsUpdate = true;
// animated waves: bend the normal so the sky reflects and glints
const waterTime = { value: 0 };
if (!cfg.low) {
  const water = mats[0x1769aa];
  water.bumpMap = null;
  water.roughness = 0.12;
  water.metalness = 0.55;
  water.onBeforeCompile = sh => {
    sh.uniforms.uT = waterTime;
    sh.vertexShader = 'varying vec3 wp;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nwp=(modelMatrix*vec4(transformed,1.)).xyz;');
    sh.fragmentShader = 'uniform float uT;varying vec3 wp;\n' + sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec2 g=vec2(0.);
      for(int i=0;i<4;i++){float k=float(i),f=.35+k*.45;vec2 d=vec2(cos(k*2.3),sin(k*2.3));g+=d*cos(dot(wp.xz,d)*f+uT*(1.1+k*.5))*(.09/(1.+k*.6));}
      normal=normalize((viewMatrix*vec4(-g.x,1.,-g.y,0.)).xyz);`);
  };
  water.needsUpdate = true;
}
// normal maps painted from a height canvas, plus damp patches on the roads
function normalTex(draw, repeat, strength) {
  const n = 256, src = canvasTex(n, '#808080', draw, 1, false).image.getContext('2d').getImageData(0, 0, n, n).data;
  const out = document.createElement('canvas');
  out.width = out.height = n;
  const ctx = out.getContext('2d'), img = ctx.createImageData(n, n), h = (x, y) => src[(((y + n) % n) * n + (x + n) % n) * 4] / 255;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const nx = (h(x - 1, y) - h(x + 1, y)) * strength, ny = (h(x, y + 1) - h(x, y - 1)) * strength, l = Math.hypot(nx, ny, 1);
    img.data.set([128 + 127 * nx / l, 128 + 127 * ny / l, 128 + 127 / l, 255], (y * n + x) * 4);
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(out);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  return t;
}
const deck = roadMat(2, 4);
for (const x of [0, -80]) {
  box(8.4, 0.02, 16, deck, x, 0.18, 75, scene, false);
  box(0.18, 0.02, 16, 0xf4d35e, x, 0.2, 75, scene, false);
  for (const k of [-3.9, 3.9]) box(0.16, 0.02, 16, 0xf2f2f2, x + k, 0.2, 75, scene, false);
}
if (hiGfx) {
  const cracks = (x, n) => {
    speckle(x, n, 2600, ['#999', '#666'], 2, 2);
    x.strokeStyle = '#333';
    for (let i = 0; i < 14; i++) { let a = rand(0, n), b = rand(0, n); x.beginPath(); x.moveTo(a, b); for (let j = 0; j < 6; j++) x.lineTo(a += rand(-16, 16), b += rand(-16, 16)); x.stroke(); }
  };
  const asphalt = normalTex(cracks, 3, 2), concrete = normalTex(cracks, 2, 1.2);
  const damp = canvasTex(256, '#fff', (x, n) => { for (let i = 0; i < 26; i++) { x.fillStyle = '#aaa6'; x.beginPath(); x.ellipse(rand(0, n), rand(0, n), rand(8, 34), rand(5, 20), rand(0, 3), 0, 7); x.fill(); } }, 2, false);
  for (const m of roadMats) if (m.isMeshStandardMaterial) m.bumpMap = null, m.normalMap = asphalt, m.roughnessMap = damp, m.needsUpdate = true;
  vcMat.normalMap = concrete;
  vcMat.normalScale.set(0.35, 0.35);
  vcMat.needsUpdate = true;
}
// street lamps, LED cove strips on the bridges, neon signs
const warm = new THREE.MeshBasicMaterial({ color: 0xffd08a }), steelMat = mat(0x2a2d33), lampSpots = [];
for (let d = -150; d <= 150; d += 30) if (Math.abs(d) > 12) {
  if (Math.abs(d - 75) > 10) lampSpots.push([7.5, d], [-7.5, d]);
  lampSpots.push([d, 7.5], [d, -7.5]);
}
for (const [geo, material, y] of [[new THREE.CylinderGeometry(0.07, 0.1, 5, 6), steelMat, 2.5], [new THREE.SphereGeometry(0.28, 8, 6), warm, 5.1]]) {
  const inst = new THREE.InstancedMesh(geo, material, lampSpots.length), m = new THREE.Matrix4();
  lampSpots.forEach(([x, z], i) => inst.setMatrixAt(i, m.makeTranslation(x, y, z)));
  scenery.add(inst);
}
for (const x of [0, -80]) {
  const cables = [];
  for (const k of [-5.2, 5.2]) {
    box(0.6, 12, 0.6, 0xb0b4bc, x + k, 6, 75, scenery);
    box(0.08, 11, 0.08, warm, x + k + (k > 0 ? -0.34 : 0.34), 6, 75.34, scenery);
    box(0.08, 0.08, 16, warm, x + k * 0.85, 1.1, 75, scenery);
    for (const z of [-8, -4, 4, 8]) cables.push(x + k, 11.8, 75, x + k * 0.85, 1.1, 75 + z);
  }
  scenery.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(cables, 3)), new THREE.LineBasicMaterial({ color: 0xffd9a0 })));
}
function neonSign(text, color, w, parent, x, y, z) {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 128;
  const g = c.getContext('2d');
  g.font = '900 68px "Noto Sans Bengali", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.shadowColor = color;
  g.shadowBlur = 26;
  g.strokeStyle = g.fillStyle = color;
  g.lineWidth = 6;
  g.strokeRect(16, 16, 480, 96);
  g.fillText(text, 256, 68);
  g.fillText(text, 256, 68);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / 4), new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide }));
  m.position.set(x, y, z);
  parent.add(m);
}
neonSign('চা ☕ টং দোকান', '#ffb020', 5, scenery, 9, 4, 9);
neonSign('পদ্মা সেতু →', '#35e0ff', 6, scenery, -8, 4.5, 62);
// lobby rooftop: signage, planters, barricades, LED cove
neonSign('ঢাকা CLASH', '#ff4fd8', 3.4, roof, -3.9, 2.4, -3.6);
neonSign('BOOYAH MAMA', '#35e0ff', 2.8, roof, 4.3, 2.7, -4.2);
for (const x of [-3.9, 4.3]) put(boxGeo, std(0x20253a), x, 1, -4).scale.set(0.12, 2.4, 0.12);
for (const [x, z] of [[-4.6, -2], [5, -2.4], [-2.7, -5], [3, -5.2]]) {
  put(boxGeo, std(0x6b4226), x, 0, z).scale.set(0.7, 0.55, 0.7);
  for (const [a, y, r] of [[0, 0.65, 0.45], [0.2, 0.95, 0.3], [-0.2, 0.9, 0.28]]) put(leafGeo, std(0x2f6a2a), x + a, y, z).scale.setScalar(r);
}
for (const x of [-3.2, 3.4]) for (let i = 0; i < 4; i++) put(boxGeo, std(i % 2 ? 0xf2f2f2 : 0xd32f2f), x + i * 0.3 - 0.45, 0.05, -2.8).scale.set(0.3, 0.3, 0.14);
for (const z of [-6.5, 4]) put(boxGeo, neon(0x35e0ff), 0, -0.55, z).scale.set(16, 0.06, 0.06);
// contact shadows so vehicles sit on the ground
for (const car2 of cars) {
  const s = new THREE.Mesh(blobGeo, blobMat);
  s.position.y = 0.09;
  s.scale.set(car2.cng ? 2 : 3.2, 1, car2.cng ? 3 : 5);
  s.raycast = () => {};
  car2.g.add(s);
}
// bloom, colour grade, vignette and sprint streak, drawn over the finished frame (MSAA kept)
const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), quadScene = new THREE.Scene(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
quadScene.add(quad);
const pass = (uniforms, body) => new THREE.ShaderMaterial({ uniforms, depthTest: false, depthWrite: false,
  vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D t,b;uniform vec2 d;uniform float speed;varying vec2 v;void main(){' + body + '}' });
const bright = pass({ t: { value: null }, d: { value: new THREE.Vector2() } }, 'vec3 c=(texture2D(t,v+d).rgb+texture2D(t,v-d).rgb+texture2D(t,v+vec2(d.x,-d.y)).rgb+texture2D(t,v-vec2(d.x,-d.y)).rgb)*.25;gl_FragColor=vec4(c*smoothstep(.82,1.,dot(c,vec3(.299,.587,.114))),1.);');
const blur = pass({ t: { value: null }, d: { value: new THREE.Vector2() } }, 'vec3 c=texture2D(t,v).rgb*.227;c+=(texture2D(t,v+d*1.385).rgb+texture2D(t,v-d*1.385).rgb)*.316;c+=(texture2D(t,v+d*3.23).rgb+texture2D(t,v-d*3.23).rgb)*.07;gl_FragColor=vec4(c,1.);');
const grade = pass({ t: { value: null }, b: { value: null }, speed: { value: 0 } }, `vec2 o=v-.5;float e=dot(o,o);vec3 c=texture2D(t,v).rgb;
  if(speed>.01){for(int i=1;i<5;i++)c+=texture2D(t,v-o*e*speed*.022*float(i)).rgb;c/=5.;}
  c+=texture2D(b,v).rgb*.55;float l=dot(c,vec3(.299,.587,.114));c=mix(vec3(l),c,1.18);c=(c-.5)*1.12+.5;
  c*=mix(vec3(.96,.99,1.05),vec3(1.04,1.,.95),l);gl_FragColor=vec4(c*(1.-e*.45),1.);`);
const bufferSize = new THREE.Vector2(), copyAt = new THREE.Vector2(), lastPos = new THREE.Vector2();
let frameTex = null, rtA = null, rtB = null, postOk = true, speedFx = 0;
function draw(material, target) {
  quad.material = material;
  renderer.setRenderTarget(target);
  renderer.render(quadScene, quadCam);
}
function postFx(dt) {
  waterTime.value = elapsed;
  scenery.visible = !cfg.low && cfg.q !== 'SMOOTH';
  const speed = state === 'play' && dt > 0 ? Math.hypot(me.x - lastPos.x, me.z - lastPos.y) / dt : 0;
  lastPos.set(me.x, me.z);
  speedFx += (clamp((speed - 6.5) / 9, 0, 1) - speedFx) * Math.min(1, dt * 6);
  if (!postOk || !scenery.visible || detail > 1) return;
  renderer.getDrawingBufferSize(bufferSize);
  const w = bufferSize.x, h = bufferSize.y;
  if (!frameTex || frameTex.image.width !== w || frameTex.image.height !== h) {
    frameTex?.dispose(); rtA?.dispose(); rtB?.dispose();
    frameTex = new THREE.FramebufferTexture(w, h);
    frameTex.minFilter = frameTex.magFilter = THREE.LinearFilter;
    const small = () => new THREE.WebGLRenderTarget(w >> 2, h >> 2, { depthBuffer: false });
    rtA = small(); rtB = small();
    renderer.getContext().getError();
    renderer.copyFramebufferToTexture(copyAt, frameTex);
    if (renderer.getContext().getError()) return void (postOk = false);
  } else renderer.copyFramebufferToTexture(copyAt, frameTex);
  bright.uniforms.t.value = frameTex;
  bright.uniforms.d.value.set(1 / w, 1 / h);
  draw(bright, rtA);
  blur.uniforms.t.value = rtA.texture;
  blur.uniforms.d.value.set(4 / w, 0);
  draw(blur, rtB);
  blur.uniforms.t.value = rtB.texture;
  blur.uniforms.d.value.set(0, 4 / h);
  draw(blur, rtA);
  grade.uniforms.t.value = frameTex;
  grade.uniforms.b.value = rtA.texture;
  grade.uniforms.speed.value = speedFx;
  draw(grade, null);
}
if (!cfg.low) refreshEnv();

/* ---------- Scene transitions ---------- */
const fader = document.body.appendChild(document.createElement('div'));
fader.style.cssText = 'position:fixed;inset:0;background:#05070d;opacity:0;pointer-events:none;z-index:4';
function fadeIn(seconds) {
  fader.animate([{ opacity: 1 }, { opacity: 0 }], { duration: seconds * 1000, easing: 'ease-in' });
}

/* ---------- Realism: fabric, leather, skin, soft contact shadows ---------- */
{
  const soft = canvasTex(64, '#000', (x, n) => {
    const g = x.createRadialGradient(n / 2, n / 2, 2, n / 2, n / 2, n / 2);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.5, '#999');
    g.addColorStop(1, '#000');
    x.fillStyle = g;
    x.fillRect(0, 0, n, n);
  }, 1, false);
  blobMat.alphaMap = soft;
  blobMat.opacity = 0.6;
  blobMat.needsUpdate = true;
  // one instanced draw call grounds every tree, crate and barrier
  const props = walls.filter(w => (w.y0 ?? 0) < 0.3 && w.w < 3 && w.d < 3);
  const shade = new THREE.InstancedMesh(blobGeo, blobMat, props.length), at = new THREE.Object3D();
  props.forEach((w, i) => {
    at.position.set(w.x, 0.06, w.z);
    at.scale.set((w.w * 2 + 0.9) / 1.1, 1, (w.d * 2 + 0.9) / 1.1);
    at.updateMatrix();
    shade.setMatrixAt(i, at.matrix);
  });
  shade.raycast = () => {};
  scene.add(shade);
}
if (hiGfx) {
  const weave = normalTex((x, n) => {
    for (let i = 0; i < n; i += 6) x.fillStyle = '#b8b8b8', x.fillRect(i, 0, 3, n), x.fillStyle = '#4448', x.fillRect(0, i, n, 3);
  }, 5, 1.4);
  const grain = normalTex((x, n) => speckle(x, n, 1800, ['#aaa', '#555'], 5, 5), 3, 1.6);
  const threads = canvasTex(128, '#fff', (x, n) => speckle(x, n, 2600, ['#d6d6d6', '#ececec', '#c8c8c8'], 2, 2), 4);
  const skinTone = canvasTex(128, '#fff', (x, n) => speckle(x, n, 260, ['#f4d9cc33', '#d9a89033', '#fff4ea44'], 9, 9), 1);
  const dress = (color, props) => {
    const m = mat(color);
    if (!m.isMeshStandardMaterial) return;
    Object.assign(m, props);
    m.bumpMap = null;
    m.needsUpdate = true;
  };
  for (const c of [...skins, 0x006a4e, 0x101214, 0xffc107, 0x1de9b6, ...gearColors, ...pantsColors]) {
    const m = mat(c);
    dress(c, { normalMap: weave, roughness: Math.min(m.roughness ?? 0.85, 0.85), map: m.map || threads });
  }
  for (const c of [0x22262b, 0x0f0f10, 0x6b4226]) dress(c, { normalMap: grain, roughness: 0.62, metalness: 0.08 });
  dress(0xd6a27c, { map: skinTone, roughness: 0.58, emissive: new THREE.Color(0x1c0b06) });
}

frame();

/* ---------- Update checker (silent when offline) ---------- */
const APP_VERSION = '1.6'; // the build overwrites this from version.json
const VERSION_URL = 'https://raw.githubusercontent.com/mdebrahimh365-sudo/cyber-arena-3d/main/version.json';
const newer = (a, b) => String(a).localeCompare(String(b), undefined, { numeric: true }) > 0;
fetch(VERSION_URL + '?t=' + Date.now(), { cache: 'no-store' })
  .then(r => r.ok ? r.json() : null)
  .then(v => {
    if (!v || !newer(v.versionName, APP_VERSION) || !String(v.apkUrl).startsWith('https://github.com/')) return;
    $('upnotes').textContent = `v${v.versionName}: ${v.notes || ''}`;
    $('upurl').href = v.apkUrl;
    $('uplater').onclick = () => { $('update').hidden = true; };
    $('update').hidden = false;
  })
  .catch(() => {});

/* ---------- Quick shop ---------- */
$('buy').insertAdjacentHTML('beforeend', '<button id="qbuy">⚡ Quick Buy</button><button id="ready">▶ Ready</button>');
$('qbuy').onclick = () => {
  const tap = k => document.querySelector(`[data-buy="${k}"]`)?.click();
  const best = ['awm', 'm4', 'ak', 'sg', 'mp40'].find(k => cash >= price[k]);
  if (best) tap(best);
  if (me.shield < 100) tap('vest');
  tap('gloo');
};
$('ready').onclick = () => { if (state === 'buy' && !conn) timer = 0; };
