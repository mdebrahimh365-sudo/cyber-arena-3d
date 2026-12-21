'use strict';
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- Audio ---------- */
let ac;
function beep(from, to, dur, type = 'sawtooth', vol = 0.1) {
  if (!ac) return;
  const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g);
  g.connect(ac.destination);
  o.start();
  o.stop(t + dur);
}

/* ---------- Scene ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.3));
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ecbff);
scene.fog = new THREE.Fog(0x8ecbff, 90, 320);
const camera = new THREE.PerspectiveCamera(65, 1, 0.2, 600);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();
scene.add(new THREE.HemisphereLight(0xcfe8ff, 0x55703a, 0.75));
const sun = new THREE.DirectionalLight(0xfff1d0, 0.9);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -35, right: 35, top: 35, bottom: -35, far: 150 });
scene.add(sun, sun.target);

const mats = {};
const mat = c => mats[c] || (mats[c] = new THREE.MeshLambertMaterial({ color: c }));
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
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
function solid(w, h, d, color, x, y, z) {
  const m = box(w, h, d, color, x, y, z);
  solids.push(m);
  walls.push({ x, z, w: w / 2, d: d / 2, m });
  return m;
}
function ground(radius, y, color) {
  const geo = new THREE.CircleGeometry(radius, 64);
  const m = mesh(geo, color, 0, y, 0, scene, false);
  m.rotation.x = -Math.PI / 2;
  return m;
}
ground(600, -0.6, 0x1769aa);
ground(112, -0.05, 0xd9c48a);
const grass = new THREE.PlaneGeometry(200, 200, 50, 50).toNonIndexed();
const colors = [], shades = [0x4f8a35, 0x5d9a3c, 0x6fa844, 0x477d30].map(c => new THREE.Color(c));
for (let i = 0; i < grass.attributes.position.count; i += 3) {
  const c = shades[Math.floor(rand(0, 4))];
  for (let j = 0; j < 3; j++) colors.push(c.r, c.g, c.b);
}
grass.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
const gp = grass.attributes.position;
for (let i = 0; i < gp.count; i++) {
  const k = Math.min(1, 100 / Math.hypot(gp.getX(i), gp.getY(i)));
  gp.setXY(i, gp.getX(i) * k, gp.getY(i) * k);
}
mesh(grass, new THREE.MeshLambertMaterial({ vertexColors: true }), 0, 0, 0, scene, false).rotation.x = -Math.PI / 2;
box(180, 0.06, 6, 0x45474d, 0, 0.02, 0, scene, false);
box(6, 0.08, 180, 0x45474d, 0, 0.02, 0, scene, false);
for (let i = -85; i < 90; i += 8) {
  box(3, 0.1, 0.2, 0xf4d35e, i, 0.03, 0, scene, false);
  box(0.2, 0.12, 3, 0xf4d35e, 0, 0.03, i, scene, false);
}
const roofGeo = new THREE.ConeGeometry(1, 1, 4).rotateY(Math.PI / 4);
function house(x, z, floors, color) {
  homes.push({ x, z });
  const h = floors * 3.2;
  solid(10, h, 0.4, color, x, h / 2, z - 4);
  solid(0.4, h, 8, color, x - 5, h / 2, z);
  solid(0.4, h, 8, color, x + 5, h / 2, z);
  solid(3.8, h, 0.4, color, x - 3.1, h / 2, z + 4);
  solid(3.8, h, 0.4, color, x + 3.1, h / 2, z + 4);
  box(2.4, h - 2.5, 0.4, color, x, (h + 2.5) / 2, z + 4); // above door
  box(1.2, 2.5, 0.1, 0x6b4226, x - 1.8, 1.25, z + 4.3);
  for (let f = 0; f < floors; f++) for (const s of [-1, 1]) {
    box(1.6, 1.2, 0.5, 0x9fd8ff, x + s * 3.1, 1.8 + f * 3.2, z + 4);
    box(0.5, 1.2, 1.6, 0x9fd8ff, x + s * 5, 1.8 + f * 3.2, z);
  }
  if (floors > 1) box(9.6, 0.2, 7.6, 0x8d6e53, x, 3.2, z);
  const roof = mesh(roofGeo, 0x9c3b2e, x, h + 1.2, z);
  roof.scale.set(7.6, 2.4, 6.4);
  solid(1.2, 1.2, 1.2, 0xb8863b, x - 3.8, 0.6, z - 2.8);
  solid(3, 0.8, 1.4, 0x3f5f8a, x + 3, 0.4, z - 3);
  box(1.6, 0.9, 1, 0x7a5230, x + 3.5, 0.45, z);
}
[[-35, -30, 2], [32, -38, 1], [42, 28, 2], [-28, 40, 1], [-60, 8, 1], [15, 62, 2], [18, -15, 1]]
  .forEach(([x, z, f], i) => house(x, z, f, [0xe8d8b8, 0xc9d6df, 0xd9a58b][i % 3]));
const trunkGeo = new THREE.CylinderGeometry(0.3, 0.45, 3, 6), leafGeo = new THREE.ConeGeometry(2, 3.5, 7), rockGeo = new THREE.DodecahedronGeometry(1.3);
for (let i = 0; i < 70; i++) {
  const a = rand(0, 6.3), r = rand(14, 94), x = Math.sin(a) * r, z = Math.cos(a) * r;
  if (Math.abs(x) < 6 || Math.abs(z) < 6 || walls.some(w => Math.hypot(w.x - x, w.z - z) < 9)) continue;
  if (i % 4) {
    solids.push(mesh(trunkGeo, 0x6b4a2b, x, 1.5, z));
    mesh(leafGeo, 0x2e6b2f, x, 4, z);
    mesh(leafGeo, 0x3a7f38, x, 5.4, z).scale.setScalar(0.7);
    walls.push({ x, z, w: 0.4, d: 0.4 });
  } else {
    solids.push(mesh(rockGeo, 0x7f8387, x, 0.6, z));
    walls.push({ x, z, w: 1, d: 1 });
  }
}
// Spawn island (x = 300) and lobby platform (x = -300)
box(44, 0.5, 44, 0x9a7b52, 300, -0.25, 0);
for (let i = -22; i <= 22; i += 4) for (const s of [-22, 22]) {
  box(0.3, 1.4, 0.3, 0x5b4028, 300 + i, 0.7, s);
  box(0.3, 1.4, 0.3, 0x5b4028, 300 + s, 0.7, i);
}
for (const [x, z] of [[292, -8], [308, 6], [296, 12]]) solid(2.5, 2, 2.5, 0xb8863b, x, 1, z);
mesh(new THREE.CylinderGeometry(3, 3.4, 0.6, 24), 0x2c3440, -300, -0.3, 0);
mesh(new THREE.TorusGeometry(3.05, 0.08, 6, 40), new THREE.MeshBasicMaterial({ color: 0xffb300 }), -300, 0.02, 0).rotation.x = Math.PI / 2;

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
function soldier(skin, name) {
  const g = new THREE.Group(), body = new THREE.Group(), dark = 0x22262b, face = 0xd6a27c;
  g.add(body);
  box(0.7, 0.75, 0.38, skin, 0, 1.3, 0, body);
  box(0.76, 0.5, 0.46, 0x3c4434, 0, 1.36, 0, body);
  for (const x of [-0.22, 0, 0.22]) box(0.17, 0.2, 0.1, dark, x, 1.14, 0.27, body);
  box(0.55, 0.65, 0.3, 0x5a4a30, 0, 1.35, -0.38, body);
  const head = mesh(sphere, face, 0, 1.93, 0, body);
  head.scale.setScalar(0.23);
  const helmet = mesh(sphere, 0x3c4434, 0, 2.03, -0.02, body);
  helmet.scale.set(0.29, 0.22, 0.3);
  const visor = box(0.36, 0.1, 0.08, 0x111a22, 0, 1.96, 0.22, body);
  head.userData.head = helmet.userData.head = visor.userData.head = true;
  const limb = (x, y, w, len, color, parent) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, y, 0);
    box(w, len, w, color, 0, -len / 2, 0, pivot);
    box(w + 0.03, 0.16, w + 0.1, dark, 0, -len, 0.04, pivot);
    parent.add(pivot);
    return pivot;
  };
  const legs = [-0.2, 0.2].map(x => limb(x, 0.95, 0.27, 0.87, 0x394250, body));
  const arms = [-0.47, 0.47].map(x => limb(x, 1.6, 0.2, 0.68, skin, body));
  const gun = new THREE.Group();
  gun.position.set(0.2, 1.3, 0.55);
  box(0.12, 0.17, 0.75, dark, 0, 0, 0, gun);
  box(0.06, 0.06, 0.5, 0x111111, 0, 0.03, 0.6, gun);
  box(0.09, 0.3, 0.13, 0x111111, 0, -0.2, 0.08, gun);
  box(0.1, 0.13, 0.3, 0x6b4226, 0, -0.04, -0.45, gun);
  box(0.07, 0.09, 0.2, 0x111111, 0, 0.14, 0, gun);
  body.add(gun);
  const chute = mesh(sphere, 0xffb300, 0, 4.5, 0, g);
  chute.scale.set(2.4, 1, 2);
  chute.visible = gun.visible = false;
  chute.raycast = () => {};
  scene.add(g);
  const s = { helmet, gun, chute, landed: true, path: [], stuck: 0, g, body, legs, arms, name, x: 0, y: 0, z: 0, yaw: 0, hp: 100, shield: 0, cool: 0, alive: true, walk: 0 };
  g.traverse(o => { o.userData.owner = s; });
  return s;
}
function animate(s, moving, dt, crouched) {
  s.walk += dt * (moving ? 11 : 0);
  const swing = moving ? Math.sin(s.walk) * 0.8 : 0, air = s.y > 0.1;
  s.legs[0].rotation.x = air ? -0.7 : crouched ? -0.9 + swing / 2 : swing;
  s.legs[1].rotation.x = air ? 0.4 : crouched ? 0.5 - swing / 2 : -swing;
  s.arms.forEach((a, i) => {
    if (s.gun.visible) a.rotation.set(-1.15 + swing * 0.08, 0, i ? 0.15 : -0.75);
    else a.rotation.set(i ? (s.cool > 0.3 ? -1.5 : -swing) : swing, 0, 0);
  });
  s.body.position.y = crouched ? -0.35 : 0;
  s.g.position.set(s.x, s.y, s.z);
  s.g.rotation.y = s.yaw;
}

/* ---------- State ---------- */
const skins = [0x4d6b3c, 0x9c3030, 0x2f5f9e, 0x222222];
const me = soldier(skins[0], 'You');
me.x = -300;
let state = 'lobby', timer = 0, bots = [], loot = [], shields = [], clock = 0;
let yaw = 0, pitch = 0.25, lobbySpin = 0.4, firing = false, scoped = false, crouch = false, vy = 0;
let meds = 0, gloos = 0, kills = 0, reloading = 0, zone = 105, dropAt = 25, sprint = false, slot = 2;
// name, damage, delay, magazine, spread, pellets, length
const guns = { ak: ['AK47', 24, 0.12, 30, 0.018, 1, 1], sg: ['M1887', 13, 0.8, 2, 0.06, 7, 0.75], awm: ['AWM', 90, 1.4, 5, 0.002, 1, 1.35] };
const slots = [null, null];
const saved = k => +localStorage.getItem('bi-' + k) || 0;
$('name').value = localStorage.getItem('bi-name') || 'F.R.GAMING';
skins.forEach((c, i) => {
  const b = document.createElement('button');
  b.style.background = '#' + c.toString(16).padStart(6, '0');
  b.setAttribute('aria-label', 'Outfit ' + (i + 1));
  b.className = i ? '' : 'on';
  b.onclick = () => {
    me.g.traverse(o => { if (o.material === mat(me.skin || skins[0])) o.material = mat(c); });
    me.skin = c;
    document.querySelectorAll('#skins button').forEach(x => x.classList.toggle('on', x === b));
  };
  $('skins').appendChild(b);
});
const zoneWall = mesh(new THREE.CylinderGeometry(1, 1, 40, 48, 1, true), new THREE.MeshBasicMaterial({ color: 0x2979ff, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }), 0, 20, 0, scene, false);
zoneWall.visible = false;

function collide(s) {
  if (state === 'wait') {
    s.x = clamp(s.x, 279, 321);
    s.z = clamp(s.z, -21, 21);
  } else if (Math.hypot(s.x, s.z) > 100) {
    const k = 100 / Math.hypot(s.x, s.z);
    s.x *= k;
    s.z *= k;
  }
  for (const w of walls) {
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
function finish(won) {
  state = 'end';
  firing = false;
  $('result').textContent = won ? 'BOOYAH! WINNER' : 'Eliminated';
  $('result').style.color = won ? '#ffc43d' : '#ff5252';
  $('summary').textContent = `${$('name').value}: ${kills} kills, place #${won ? 1 : bots.filter(b => b.alive).length + 1}`;
  localStorage.setItem('bi-m', saved('m') + 1);
  localStorage.setItem('bi-k', saved('k') + kills);
  if (won) localStorage.setItem('bi-w', saved('w') + 1);
  $('end').hidden = false;
}
function hurt(s, amount, by) {
  if (!s.alive || state !== 'play') return;
  const absorbed = Math.min(s.shield, amount);
  s.shield -= absorbed;
  s.hp -= amount - absorbed;
  if (s === me) {
    $('hurt').style.opacity = 1;
    setTimeout(() => { $('hurt').style.opacity = 0; }, 180);
  }
  if (s.hp > 0) return;
  s.alive = false;
  s.g.visible = false;
  if (by === me) kills++;
  feed(by ? `${by.name} eliminated ${s.name}` : `${s.name} fell to the Blue Zone`);
  if (s === me) return finish(false);
  addLoot(s.x, s.z, 'box');
  if (bots.every(b => !b.alive)) finish(true);
}
const tint = { ak: 0xff9800, sg: 0xe040fb, awm: 0xff1744, ammo: 0xffee58, med: 0x66ff88, gloo: 0x40c4ff, box: 0xc9a23a, air: 0xff3d00 };
const glows = {};
for (const k in tint) glows[k] = new THREE.MeshBasicMaterial({ color: tint[k] });
function addLoot(x, z, kind) {
  const g = new THREE.Group(), air = kind === 'air', glow = glows[kind];
  g.position.set(x, air ? 60 : 0, z);
  let chute = null;
  if (guns[kind]) {
    box(0.18, 0.18, 1.1 * guns[kind][6], glow, 0, 0.45, 0, g, false);
    box(0.14, 0.35, 0.2, glow, 0, 0.25, 0.1, g, false);
  } else box(0.6, 0.45, 0.6, glow, 0, 0.25, 0, g, false);
  if (air || kind === 'box') box(0.15, 14, 0.15, glow, 0, 8, 0, g, false);
  if (air) {
    chute = mesh(sphere, 0xff7043, 0, 4, 0, g);
    chute.scale.set(2.2, 1.2, 2.2);
  }
  scene.add(g);
  loot.push({ g, kind, air, chute });
}
const reach = (l, s, r) => l.g.position.y < 1 && Math.hypot(l.g.position.x - s.x, l.g.position.z - s.z) < r;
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
  }
  slots[i] = { type, mag: guns[type][3], res: guns[type][3] * 2 };
  select(i);
}
const refill = () => slots.forEach(w => { if (w) w.res += guns[w.type][3] * 2; });
function pickup(swap) {
  const i = loot.findIndex(l => reach(l, me, 1.8) && (guns[l.kind] ? swap || slots.includes(null) : l.kind !== 'ammo' || slots.some(Boolean)));
  if (i < 0) return;
  const kind = takeLoot(i);
  if (guns[kind]) give(kind);
  else if (kind === 'ammo') refill();
  else if (kind === 'med') meds++;
  else if (kind === 'gloo') gloos++;
  else {
    meds++;
    gloos++;
    me.shield = Math.min(100, me.shield + 50);
    refill();
    if (kind === 'air') give('awm');
  }
  beep(500, 1200, 0.12, 'triangle');
}

/* ---------- Shooting ---------- */
const ray = new THREE.Raycaster(), dir = new THREE.Vector3();
function tracer(a, b) {
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: 0xffe08a }));
  scene.add(line);
  setTimeout(() => { scene.remove(line); line.geometry.dispose(); line.material.dispose(); }, 60);
}
function shoot() {
  if (me.cool > 0 || reloading > 0) return;
  const w = slots[slot], foes = bots.filter(b => b.alive && b.g.visible);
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
  beep(w.type === 'ak' ? 900 : 400, 60, w.type === 'ak' ? 0.1 : 0.35);
  scene.updateMatrixWorld();
  const targets = solids.concat(foes.map(b => b.g));
  let head = false, any = false;
  for (let p = 0; p < pellets; p++) {
    camera.getWorldDirection(dir);
    const k = scoped ? spread / 3 : spread;
    dir.x += rand(-k, k);
    dir.y += rand(-k, k);
    dir.z += rand(-k, k);
    ray.set(camera.position, dir.normalize());
    ray.near = camera.position.distanceTo(me.g.position) - 0.5;
    ray.far = w.type === 'sg' ? 28 : 220;
    const hit = ray.intersectObjects(targets, true)[0];
    tracer(new THREE.Vector3(me.x, me.y + (crouch ? 0.95 : 1.3), me.z), hit ? hit.point : camera.position.clone().addScaledVector(dir, ray.far));
    const t = hit && hit.object.userData.owner;
    if (!t) continue;
    const h = hit.object.userData.head;
    any = true;
    head = head || h;
    hurt(t, damage * (h ? 2.2 : 1), me);
  }
  if (head) {
    beep(2400, 1800, 0.18, 'square', 0.15);
    feed('HEADSHOT!');
  } else if (any) beep(1400, 900, 0.05, 'square');
}
function reload() {
  const w = slots[slot];
  if (!w || reloading > 0 || !w.res || w.mag === guns[w.type][3]) return;
  reloading = 1.6;
  beep(300, 600, 0.2, 'triangle');
}
function gloo() {
  if (!gloos || state !== 'play') return;
  gloos--;
  const sideways = Math.abs(Math.sin(yaw)) > 0.7;
  const m = solid(sideways ? 0.5 : 3, 2.2, sideways ? 3 : 0.5, 0x8fe3ff, me.x + Math.sin(yaw) * 2, 1.1, me.z + Math.cos(yaw) * 2);
  shields.push({ m, life: 20 });
  beep(200, 900, 0.2, 'triangle');
}

/* ---------- Controls ---------- */
const pointers = new Map(), keys = { x: 0, y: 0 };
$('touch').addEventListener('pointerdown', e => {
  const stick = (state === 'wait' || state === 'play' || state === 'drop') && e.clientX < innerWidth * 0.4;
  pointers.set(e.pointerId, { stick, x: e.clientX, y: e.clientY });
  $('touch').setPointerCapture(e.pointerId);
  if (stick) Object.assign($('joy').style, { display: 'block', left: e.clientX + 'px', top: e.clientY + 'px' });
});
$('touch').addEventListener('pointermove', e => {
  const p = pointers.get(e.pointerId);
  if (!p) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y;
  if (p.stick) {
    const k = Math.max(1, Math.hypot(dx, dy) / 45);
    keys.x = dx / k / 45;
    keys.y = dy / k / 45;
    $('joy').firstElementChild.style.transform = `translate(${dx / k}px,${dy / k}px)`;
    return;
  }
  p.x = e.clientX;
  p.y = e.clientY;
  if (state === 'lobby') lobbySpin += dx * 0.012;
  else {
    const sens = scoped ? 0.002 : 0.006;
    yaw -= dx * sens;
    pitch = clamp(pitch + dy * sens, state === 'plane' ? -0.2 : -0.9, 1.45);
  }
});
for (const type of ['pointerup', 'pointercancel']) $('touch').addEventListener(type, e => {
  const p = pointers.get(e.pointerId);
  if (p && p.stick) {
    keys.x = keys.y = 0;
    $('joy').style.display = 'none';
    $('joy').firstElementChild.style.transform = '';
  }
  pointers.delete(e.pointerId);
});
const press = (id, fn) => $(id).addEventListener('pointerdown', fn);
press('fire', e => { $('fire').setPointerCapture(e.pointerId); firing = true; });
for (const type of ['pointerup', 'pointercancel']) $('fire').addEventListener(type, () => { firing = false; });
press('jump', () => { if (me.y === 0) vy = 7; });
press('eject', () => { if (state === 'plane') jumpOut(); });
press('scope', () => { if (slots[slot]) scoped = !scoped; });
press('crouch', () => { crouch = !crouch; });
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
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', e => e.preventDefault());
$('again').onclick = () => location.reload();
$('start').onclick = () => {
  ac = ac || new (window.AudioContext || window.webkitAudioContext)();
  localStorage.setItem('bi-name', $('name').value);
  $('lobby').hidden = true;
  $('hud').hidden = false;
  state = 'wait';
  timer = 12;
  me.x = 300;
  select(2);
  yaw = 0;
  for (let i = 1; i <= 11; i++) {
    const b = soldier(skins[i % 4], 'Bot_' + String(i).padStart(2, '0'));
    b.x = 300 + rand(-18, 18);
    b.z = rand(-18, 18);
    bots.push(b);
  }
};
function boardPlane() {
  state = 'plane';
  timer = 0;
  plane.visible = true;
  me.g.visible = me.landed = false;
  bots.forEach(b => {
    b.g.visible = b.landed = b.jumped = false;
    b.jumpAt = rand(1.5, 19);
  });
  homes.forEach((h, i) => {
    addLoot(h.x - 2, h.z, ['ak', 'sg', 'awm'][i % 3]);
    addLoot(h.x + 1.5, h.z + 2, i % 2 ? 'ak' : 'sg');
    addLoot(h.x + 1, h.z + 1, 'ammo');
    addLoot(h.x, h.z - 1.5, 'med');
    addLoot(h.x - 3, h.z + 2, 'gloo');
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
  state = 'drop';
  me.x = plane.position.x;
  me.z = 0;
  me.y = 65;
  me.g.visible = me.chute.visible = true;
}
const porch = h => ({ x: h.x, z: h.z + 7 }), inside = h => ({ x: h.x, z: h.z + 2 });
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
function movePlayer(dt) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), f = sprint && !keys.y ? 1 : -keys.y, r = keys.x;
  const speed = state === 'drop' ? 14 : crouch || scoped ? 3.5 : 7.5;
  me.x += (fx * f - fz * r) * speed * dt;
  me.z += (fz * f + fx * r) * speed * dt;
  me.yaw = yaw;
  if (state === 'drop') {
    me.y = Math.max(0, me.y - 13 * dt);
    if (!me.y) {
      state = 'play';
      me.chute.visible = false;
      me.landed = true;
      clock = 0;
      zoneWall.visible = true;
      collide(me);
    }
  } else {
    vy -= 20 * dt;
    me.y = Math.max(0, me.y + vy * dt);
    if (!me.y) vy = 0;
    collide(me);
  }
  animate(me, sprint || Math.hypot(keys.x, keys.y) > 0.1, dt, crouch);
}
function updateBot(b, dt) {
  const ground = state === 'wait';
  if (!ground) {
    if (!b.jumped) return;
    if (b.y > 0) {
      const p = b.path[0], dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz);
      if (d > 0.5) {
        const v = Math.min(14 * dt, d);
        b.x += dx / d * v;
        b.z += dz / d * v;
        b.yaw = Math.atan2(dx, dz);
      }
      b.y = Math.max(0, b.y - 8 * dt);
      if (!b.y) b.landed = true, b.chute.visible = false;
      return animate(b, false, dt);
    }
    if (!b.weapon) {
      const i = loot.findIndex(l => guns[l.kind] && reach(l, b, 1.5));
      if (i >= 0) {
        b.weapon = takeLoot(i);
        equip(b, b.weapon);
        b.path = [inside(b.home), porch(b.home)];
      }
    }
  }
  b.cool -= dt;
  let target = null, best = b.weapon === 'sg' ? 16 : 32;
  if (state === 'play' && clock > 8) for (const o of bots.concat(me)) {
    const d = Math.hypot(o.x - b.x, o.z - b.z);
    if (o !== b && o.alive && o.landed && d < best) best = d, target = o;
  }
  if (!b.path.length && !ground && !b.weapon) {
    const l = loot.find(l => guns[l.kind] && reach(l, b.home, 6));
    if (l) b.path = [{ x: l.g.position.x, z: l.g.position.z }];
    else {
      const next = homes[Math.floor(rand(0, homes.length))];
      b.path = [porch(b.home), porch(next), inside(next)];
      b.home = next;
    }
  }
  if (!b.goal || Math.hypot(b.goal.x - b.x, b.goal.z - b.z) < 2 || Math.random() < dt * 0.2) {
    const r = ground ? 14 : zone * 0.6;
    b.goal = { x: (ground ? 300 : 0) + rand(-r, r), z: rand(-r, r) };
  }
  const to = target && b.weapon ? target : b.path[0] || b.goal;
  if (to === b.path[0] && ((b.stuck += dt) > 6 || Math.hypot(to.x - b.x, to.z - b.z) < 0.8)) b.path.shift(), b.stuck = 0;
  const moving = !(target && b.weapon && best < 16);
  b.yaw = Math.atan2(to.x - b.x, to.z - b.z);
  if (moving) {
    b.x += Math.sin(b.yaw) * 4.5 * dt;
    b.z += Math.cos(b.yaw) * 4.5 * dt;
    collide(b);
  }
  if (target && b.cool <= 0) {
    b.cool = rand(0.6, 1.2);
    if (!b.weapon) {
      if (best < 2) hurt(target, 8, b);
    } else {
      const from = new THREE.Vector3(b.x, 1.4, b.z), end = new THREE.Vector3(target.x, 1.2, target.z);
      ray.set(from, end.clone().sub(from).normalize());
      ray.near = 0;
      ray.far = from.distanceTo(end);
      if (!ray.intersectObjects(solids).length) {
        tracer(from, end);
        if (best < 20) beep(500, 70, 0.08, 'sawtooth', 0.04);
        if (Math.random() < 0.65 - best / 80 - (target === me && crouch ? 0.15 : 0)) hurt(target, b.weapon === 'ak' ? 9 : 16, b);
      }
    }
  }
  animate(b, moving, dt, false);
}
function updateMatch(dt) {
  clock += dt;
  zone = Math.max(8, 105 - Math.max(0, clock - 20) * 0.6);
  zoneWall.scale.set(zone, 1, zone);
  for (const s of bots.concat(me)) if (s.alive && s.landed && Math.hypot(s.x, s.z) > zone) {
    s.zoneTick = (s.zoneTick || 0) + dt;
    if (s.zoneTick > 1) s.zoneTick = 0, hurt(s, 6);
  }
  if (clock > dropAt) {
    dropAt += 45;
    addLoot(rand(-zone, zone) * 0.5, rand(-zone, zone) * 0.5, 'air');
    feed('Supply airdrop incoming');
  }
  for (const l of loot) if (l.g.position.y > 0) {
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
  $('stats').textContent = `HP ${Math.max(0, Math.ceil(me.hp))}  Shield ${Math.ceil(me.shield)}${reloading > 0 ? '  Reloading' : ''}`;
  slots.forEach((w, i) => { $('slot' + i).textContent = w ? `${guns[w.type][0]} ${w.mag}/${w.res}` : 'Empty'; });
  [0, 1, 2].forEach(i => $('slot' + i).classList.toggle('on', i === slot));
  $('medn').textContent = meds;
  $('gloon').textContent = gloos;
  $('combat').hidden = state === 'plane' || state === 'drop';
  $('eject').hidden = state !== 'plane';
  $('pick').hidden = !loot.some(l => guns[l.kind] && reach(l, me, 1.8));
  map.clearRect(0, 0, 110, 110);
  const dot = (x, z, r, color) => {
    map.fillStyle = color;
    map.beginPath();
    map.arc(55 + x / 2, 55 + z / 2, r, 0, 7);
    map.fill();
  };
  dot(0, 0, 50, '#5d9a3c');
  map.strokeStyle = '#fff';
  map.beginPath();
  map.arc(55, 55, zone / 2, 0, 7);
  map.stroke();
  for (const l of loot) if (l.air) dot(l.g.position.x, l.g.position.z, 4, '#ff3d00');
  const p = state === 'plane' ? plane.position : me;
  if (state !== 'wait') dot(p.x, p.z, 3, '#ffeb3b');
}

/* ---------- Main loop ---------- */
const time = new THREE.Clock(), look = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(time.getDelta(), 0.05);
  if (state === 'lobby') {
    me.yaw = lobbySpin;
    animate(me, false, dt, false);
    camera.position.set(-300, 1.9, 4.6);
    camera.lookAt(-300, 1.2, 0);
  } else if (state !== 'end') {
    me.cool -= dt;
    const w = slots[slot];
    if (reloading > 0 && (reloading -= dt) <= 0 && w) {
      const n = Math.min(guns[w.type][3] - w.mag, w.res);
      w.mag += n;
      w.res -= n;
    }
    if (state !== 'wait') {
      timer += dt;
      plane.position.set(-90 + timer * 9, 70, 0);
      plane.rotation.y = Math.PI / 2;
      plane.visible = timer < 21;
      bots.forEach(b => { if (!b.jumped && timer >= b.jumpAt) botJump(b); });
      if (state === 'plane' && timer > 20) jumpOut();
    }
    if (state !== 'plane') movePlayer(dt);
    bots.forEach(b => { if (b.alive) updateBot(b, dt); });
    if (state === 'wait' && (timer -= dt) <= 0) boardPlane();
    if (state === 'play') updateMatch(dt);
    if (state === 'play' && firing) shoot();
    const flying = state === 'plane', p = flying ? plane.position : me.g.position;
    const dist = flying ? 28 : scoped ? 2.2 : 5.5, side = flying ? 0 : 0.9;
    dir.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    camera.position.copy(p).addScaledVector(dir, -dist);
    camera.position.x -= Math.cos(yaw) * side;
    camera.position.z += Math.sin(yaw) * side;
    camera.position.y += flying ? 0 : crouch ? 1.6 : 2.1;
    camera.position.y = Math.max(0.4, camera.position.y);
    camera.lookAt(look.copy(camera.position).add(dir));
    const fov = scoped && !flying ? (slots[slot] && slots[slot].type === 'awm' ? 20 : 38) : 65;
    if (camera.fov !== fov) camera.fov = fov, camera.updateProjectionMatrix();
    hud();
  }
  const focus = state === 'plane' ? plane.position : me.g.position;
  sun.position.set(focus.x + 30, 60, focus.z + 20);
  sun.target.position.set(focus.x, 0, focus.z);
  renderer.render(scene, camera);
}
let uid = localStorage.getItem('bi-uid');
if (!uid) localStorage.setItem('bi-uid', uid = String(Math.floor(rand(1e7, 1e8))));
const total = { m: saved('m'), k: saved('k'), w: saved('w') };
$('uid').textContent = 'UID ' + uid;
$('lvl').textContent = 'Lv. ' + (1 + Math.floor(total.k / 10));
$('gold').textContent = total.k * 50;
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
  $('vault').hidden = panel !== 'vault';
  $('weapons').hidden = panel !== 'weapons';
};
document.querySelectorAll('[data-gun]').forEach(b => { b.onclick = () => equip(me, b.dataset.gun); });
const helmets = [0xffc43d, 0xeeeeee, 0x7b1fa2, 0x3c4434];
let helmet = 0;
$('helmet').onclick = () => { me.helmet.material = mat(helmets[helmet++ % 4]); };
equip(me, 'ak');
frame();
