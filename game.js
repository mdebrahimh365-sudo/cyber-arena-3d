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
const solids = [], walls = [];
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
  scene.add(g);
  const s = { g, body, legs, arms, name, x: 0, y: 0, z: 0, yaw: 0, hp: 100, shield: 0, cool: 0, alive: true, walk: 0 };
  g.traverse(o => { o.userData.owner = s; });
  return s;
}
function animate(s, moving, dt, crouched) {
  s.walk += dt * (moving ? 11 : 0);
  const swing = moving ? Math.sin(s.walk) * 0.8 : 0, air = s.y > 0.1;
  s.legs[0].rotation.x = air ? -0.7 : crouched ? -0.9 + swing / 2 : swing;
  s.legs[1].rotation.x = air ? 0.4 : crouched ? 0.5 - swing / 2 : -swing;
  s.arms.forEach((a, i) => { a.rotation.set(-1.15 + swing * 0.08, 0, i ? 0.15 : -0.75); });
  s.body.position.y = crouched ? -0.35 : 0;
  s.g.position.set(s.x, s.y, s.z);
  s.g.rotation.y = s.yaw;
}

/* ---------- State ---------- */
const skins = [0x4d6b3c, 0x9c3030, 0x2f5f9e, 0x222222];
const me = soldier(skins[0], 'You');
me.x = -300;
let state = 'lobby', timer = 0, bots = [], loot = [], shields = [], clock = 0;
let yaw = 0, pitch = 0.25, lobbySpin = 0.4, firing = false, scoped = false, crouch = false, vy = 0, auto = true;
let ammo = 30, reserve = 90, meds = 1, gloos = 3, awm = 0, kills = 0, reloading = 0, zone = 105, dropAt = 25;
$('name').value = localStorage.getItem('bi-name') || 'Player';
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
  addLoot(s.x, s.z, false);
  if (bots.every(b => !b.alive)) finish(true);
}
function addLoot(x, z, air) {
  const g = new THREE.Group();
  g.position.set(x, air ? 60 : 0, z);
  box(1.1, 0.8, 1.1, air ? 0xc62828 : 0x8d6e2f, 0, 0.4, 0, g);
  const beam = box(0.25, 14, 0.25, new THREE.MeshBasicMaterial({ color: air ? 0xff3d00 : 0xffe066, transparent: true, opacity: 0.5 }), 0, 8, 0, g, false);
  let chute = null;
  if (air) {
    chute = mesh(sphere, 0xff7043, 0, 4, 0, g);
    chute.scale.set(2.2, 1.2, 2.2);
  }
  scene.add(g);
  loot.push({ g, air, chute, beam });
}
function pickup() {
  const i = loot.findIndex(l => l.g.position.y < 1 && Math.hypot(l.g.position.x - me.x, l.g.position.z - me.z) < 2.5);
  if (i < 0) return;
  const l = loot.splice(i, 1)[0];
  scene.remove(l.g);
  if (l.air) awm = 10;
  reserve += 30;
  meds++;
  gloos++;
  me.shield = Math.min(100, me.shield + 50);
  feed(l.air ? 'Picked up AWM (10 rounds)' : 'Looted ammo, medkit, shield');
  beep(500, 1200, 0.15, 'triangle');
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
  if (!awm && !ammo) return reload();
  const sniper = awm > 0;
  me.cool = sniper ? 1.1 : 0.13;
  if (sniper) awm--;
  else ammo--;
  beep(sniper ? 400 : 900, 60, sniper ? 0.4 : 0.1);
  scene.updateMatrixWorld();
  camera.getWorldDirection(dir);
  const spread = sniper || scoped ? 0.004 : 0.018;
  dir.x += rand(-spread, spread);
  dir.y += rand(-spread, spread);
  dir.z += rand(-spread, spread);
  ray.set(camera.position, dir.normalize());
  ray.near = camera.position.distanceTo(me.g.position) - 0.5;
  ray.far = 200;
  const targets = solids.concat(bots.filter(b => b.alive).map(b => b.g));
  const hit = ray.intersectObjects(targets, true)[0];
  const end = hit ? hit.point : camera.position.clone().addScaledVector(dir, 100);
  tracer(new THREE.Vector3(me.x, me.y + (crouch ? 0.95 : 1.3), me.z), end);
  const target = hit && hit.object.userData.owner;
  if (!target) return;
  const headshot = hit.object.userData.head;
  hurt(target, (sniper ? 90 : 22) * (headshot ? 2.2 : 1), me);
  if (headshot) {
    beep(2400, 1800, 0.18, 'square', 0.15);
    feed('HEADSHOT!');
  } else beep(1400, 900, 0.05, 'square');
}
function reload() {
  if (reloading > 0 || ammo === 30 || !reserve) return;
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
press('jump', () => {
  if (state === 'plane') jumpOut();
  else if (me.y === 0) vy = 7;
});
press('scope', () => { scoped = !scoped; });
press('crouch', () => { crouch = !crouch; });
press('reload', reload);
press('gloo', gloo);
press('pick', pickup);
press('auto', () => { auto = !auto; $('auto').textContent = 'Auto loot: ' + (auto ? 'on' : 'off'); });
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
  yaw = 0;
  for (let i = 1; i <= 9; i++) {
    const b = soldier(skins[i % 4], 'Bot_0' + i);
    b.x = 300 + rand(-18, 18);
    b.z = rand(-18, 18);
    bots.push(b);
  }
};
function boardPlane() {
  state = 'plane';
  timer = 0;
  plane.visible = true;
  me.g.visible = false;
  bots.forEach(b => { b.g.visible = false; });
  pitch = 0.6;
  yaw = Math.PI / 2;
  keys.x = keys.y = 0;
  pointers.clear();
  $('joy').style.display = 'none';
}
function jumpOut() {
  state = 'drop';
  me.x = plane.position.x;
  me.z = plane.position.z;
  me.y = 65;
  me.g.visible = true;
  plane.visible = false;
  chuteMesh.visible = true;
  bots.forEach(b => {
    b.x = rand(-70, 70);
    b.z = rand(-70, 70);
    b.y = 0;
    b.g.visible = true;
    collide(b);
  });
}
const chuteMesh = mesh(sphere, 0xffb300, 0, 4.5, 0, me.g);
chuteMesh.scale.set(2.4, 1, 2);
chuteMesh.visible = false;

/* ---------- Updates ---------- */
function movePlayer(dt) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw), f = -keys.y, r = keys.x;
  const speed = state === 'drop' ? 14 : crouch || scoped ? 3.5 : 7.5;
  me.x += (fx * f - fz * r) * speed * dt;
  me.z += (fz * f + fx * r) * speed * dt;
  me.yaw = yaw;
  if (state === 'drop') {
    me.y = Math.max(0, me.y - 13 * dt);
    if (!me.y) {
      state = 'play';
      chuteMesh.visible = false;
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
  animate(me, Math.hypot(keys.x, keys.y) > 0.1, dt, crouch);
}
function updateBot(b, dt) {
  b.cool -= dt;
  let target = null, best = 32;
  if (state === 'play' && clock > 6) for (const o of bots.concat(me)) {
    const d = Math.hypot(o.x - b.x, o.z - b.z);
    if (o !== b && o.alive && d < best) best = d, target = o;
  }
  const home = state === 'wait' ? 300 : 0;
  if (!b.goal || Math.hypot(b.goal.x - b.x, b.goal.z - b.z) < 2 || Math.random() < dt * 0.2) {
    const r = state === 'wait' ? 18 : zone * 0.7;
    b.goal = { x: home + rand(-r, r) * 0.7, z: rand(-r, r) * 0.7 };
  }
  const moving = !target || best > 18;
  const to = target || b.goal;
  b.yaw = Math.atan2(to.x - b.x, to.z - b.z);
  if (moving) {
    b.x += Math.sin(b.yaw) * 4 * dt;
    b.z += Math.cos(b.yaw) * 4 * dt;
    collide(b);
  }
  if (target && b.cool <= 0) {
    b.cool = rand(0.6, 1.2);
    const from = new THREE.Vector3(b.x, 1.4, b.z), end = new THREE.Vector3(target.x, target.y + 1.2, target.z);
    ray.set(from, end.clone().sub(from).normalize());
    ray.near = 0;
    ray.far = from.distanceTo(end);
    if (ray.intersectObjects(solids).length) return;
    tracer(from, end);
    if (best < 20) beep(500, 70, 0.08, 'sawtooth', 0.04);
    if (Math.random() < 0.65 - best / 80 - (target === me && crouch ? 0.15 : 0)) hurt(target, 9, b);
  }
  animate(b, moving, dt, false);
}
function updateMatch(dt) {
  clock += dt;
  zone = Math.max(8, 105 - Math.max(0, clock - 20) * 0.6);
  zoneWall.scale.set(zone, 1, zone);
  for (const s of bots.concat(me)) if (s.alive && Math.hypot(s.x, s.z) > zone) {
    s.zoneTick = (s.zoneTick || 0) + dt;
    if (s.zoneTick > 1) s.zoneTick = 0, hurt(s, 6);
  }
  if (clock > dropAt) {
    dropAt += 45;
    addLoot(rand(-zone, zone) * 0.5, rand(-zone, zone) * 0.5, true);
    feed('Supply airdrop incoming');
  }
  for (const l of loot) if (l.g.position.y > 0) {
    l.g.position.y = Math.max(0, l.g.position.y - 6 * dt);
    if (!l.g.position.y && l.chute) l.chute.visible = false;
  }
  if (auto) pickup();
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
  $('top').textContent = state === 'wait' ? `Match starts in ${Math.ceil(timer)}s` : state === 'plane' ? 'Drag to look around, then tap Jump' : state === 'drop' ? 'Parachuting: steer with the left stick' : `Alive ${alive}, kills ${kills}`;
  $('stats').textContent = `HP ${Math.max(0, Math.ceil(me.hp))}  Shield ${Math.ceil(me.shield)}  ${awm ? 'AWM ' + awm : reloading > 0 ? 'Reloading' : ammo + '/' + reserve}  Med ${meds}  Gloo ${gloos}`;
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
    camera.lookAt(-300.9, 1.2, 0);
  } else if (state !== 'end') {
    me.cool -= dt;
    if (reloading > 0 && (reloading -= dt) <= 0) {
      const n = Math.min(30 - ammo, reserve);
      ammo += n;
      reserve -= n;
    }
    if (state === 'plane') {
      timer += dt;
      plane.position.set(-90 + timer * 9, 70, 0);
      plane.rotation.y = Math.PI / 2;
      if (timer > 20) jumpOut();
    } else {
      movePlayer(dt);
      bots.forEach(b => b.alive && updateBot(b, dt));
      if (state === 'wait' && (timer -= dt) <= 0) boardPlane();
      if (state === 'play') {
        updateMatch(dt);
        if (firing && state === 'play') shoot();
      }
    }
    const flying = state === 'plane', p = flying ? plane.position : me.g.position;
    const dist = flying ? 28 : scoped ? 2.2 : 5.5, side = flying ? 0 : 0.9;
    dir.set(Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    camera.position.copy(p).addScaledVector(dir, -dist);
    camera.position.x -= Math.cos(yaw) * side;
    camera.position.z += Math.sin(yaw) * side;
    camera.position.y += flying ? 0 : crouch ? 1.6 : 2.1;
    camera.position.y = Math.max(0.4, camera.position.y);
    camera.lookAt(look.copy(camera.position).add(dir));
    const fov = scoped && !flying ? (awm ? 20 : 38) : 65;
    if (camera.fov !== fov) camera.fov = fov, camera.updateProjectionMatrix();
    hud();
  }
  const focus = state === 'plane' ? plane.position : me.g.position;
  sun.position.set(focus.x + 30, 60, focus.z + 20);
  sun.target.position.set(focus.x, 0, focus.z);
  renderer.render(scene, camera);
}
frame();
