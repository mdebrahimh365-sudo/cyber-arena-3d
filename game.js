'use strict';
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const HALF = 20, RADIUS = 0.7, WIN = 10, PREFIX = 'cyarena-';

/* ---------- Audio (Web Audio synthesis) ---------- */
let ac, noiseBuf;
function initAudio() {
  if (!ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = rand(-1, 1);
  }
  ac.resume();
}
function envelope(vol, dur) {
  const g = ac.createGain();
  g.gain.setValueAtTime(vol, ac.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + dur);
  g.connect(ac.destination);
  return g;
}
function sweep(param, from, to, dur) {
  param.setValueAtTime(from, ac.currentTime);
  param.exponentialRampToValueAtTime(to, ac.currentTime + dur);
}
function play(src, node, dur) {
  src.connect(node);
  src.start();
  src.stop(ac.currentTime + dur);
}
function tone(from, to, dur, type, vol) {
  if (!ac) return;
  const o = ac.createOscillator();
  o.type = type;
  sweep(o.frequency, from, to, dur);
  play(o, envelope(vol, dur), dur);
}
function noise(from, to, dur, vol, type) {
  if (!ac) return;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter();
  s.buffer = noiseBuf;
  f.type = type;
  sweep(f.frequency, from, to, dur);
  f.connect(envelope(vol, dur));
  play(s, f, dur);
}
const sfx = {
  shot: () => { tone(950, 110, 0.14, 'sawtooth', 0.1); noise(5000, 800, 0.06, 0.1, 'highpass'); },
  hit: () => tone(1700, 900, 0.07, 'square', 0.12),
  dash: () => noise(300, 4000, 0.25, 0.4, 'bandpass'),
  boom: () => { noise(1600, 50, 0.8, 0.6, 'lowpass'); tone(130, 30, 0.5, 'sine', 0.4); }
};

/* ---------- Scene ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a1020);
scene.fog = new THREE.Fog(0x0a1020, 28, 70);
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

scene.add(new THREE.AmbientLight(0x8899cc, 0.65));
const sun = new THREE.DirectionalLight(0xffffff, 0.9);
sun.position.set(12, 25, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, far: 60 });
sun.shadow.bias = -0.001;
scene.add(sun);

function texture(base, line, step, repeat) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = base;
  x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i++) {
    x.fillStyle = `rgba(255,255,255,${rand(0, 0.07)})`;
    x.fillRect(rand(0, 256), rand(0, 256), 2, 2);
  }
  x.strokeStyle = line;
  x.lineWidth = 4;
  for (let i = 0; i <= 256; i += step) x.strokeRect(i, 0, 0.1, 256), x.strokeRect(0, i, 256, 0.1);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  return t;
}
const mat = (color, extra) => new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.4, ...extra });
const neon = color => mat(color, { emissive: color, emissiveIntensity: 1 });
function mesh(geometry, material, x, y, z, parent = scene) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true;
  parent.add(m);
  return m;
}
const box = (w, h, d, material, x, y, z, parent) => mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z, parent);

const floor = mesh(new THREE.PlaneGeometry(HALF * 2, HALF * 2), mat(0xffffff, { map: texture('#202b45', '#2e8fb0', 128, 10) }), 0, 0, 0);
floor.rotation.x = -Math.PI / 2;
floor.castShadow = false;

const wallMat = mat(0x7b89a6, { map: texture('#8792aa', '#39435c', 64, 1), metalness: 0.7 });
for (const s of [-1, 1]) {
  box(HALF * 2 + 1, 2, 0.6, wallMat, 0, 1, s * (HALF + 0.3));
  box(0.6, 2, HALF * 2, wallMat, s * (HALF + 0.3), 1, 0);
  box(HALF * 2, 0.15, 0.7, neon(0x3df2ff), 0, 2.1, s * (HALF + 0.3));
  box(0.7, 0.15, HALF * 2, neon(0xff4fd8), s * (HALF + 0.3), 2.1, 0);
}

const obstacles = [];
const crateMat = mat(0xffffff, { map: texture('#56657f', '#c99a3b', 256, 1) });
for (const [x, z, s] of [[0, 0, 3], [-7, 2, 2], [7, -2, 2], [-3, -10, 2.2], [3, 10, 2.2], [-13, -7, 2], [13, 7, 2]]) {
  box(s, s * 0.75, s, crateMat, x, s * 0.375, z);
  obstacles.push({ x, z, h: s / 2 });
}
[[-9, -9, 0x3df2ff], [9, 9, 0xff4fd8], [-9, 9, 0x8a6bff], [9, -9, 0x8a6bff]].forEach(([x, z, color], i) => {
  mesh(new THREE.CylinderGeometry(0.5, 0.5, 4, 12), neon(color), x, 2, z).castShadow = false;
  mesh(new THREE.CylinderGeometry(0.8, 0.9, 0.5, 12), wallMat, x, 0.25, z);
  obstacles.push({ x, z, h: 0.8 });
  if (i < 2) { // only two point lights, to stay fast on mid-range phones
    const l = new THREE.PointLight(color, 1.4, 16);
    l.position.set(x, 4.5, z);
    scene.add(l);
  }
});
const flash = new THREE.PointLight(0xffcc66, 0, 9);
scene.add(flash);

/* ---------- Fighters ---------- */
function makeFighter(color) {
  const g = new THREE.Group(), armor = mat(0x97a3ba, { metalness: 0.7 }), dark = mat(0x252c3b), glow = neon(color);
  box(1, 0.85, 0.6, armor, 0, 1.3, 0, g);
  box(0.55, 0.3, 0.1, glow, 0, 1.4, 0.33, g);
  box(0.7, 0.3, 0.5, dark, 0, 0.75, 0, g);
  box(0.6, 0.65, 0.25, dark, 0, 1.35, -0.42, g);
  mesh(new THREE.SphereGeometry(0.34, 14, 10), armor, 0, 2.03, 0, g);
  box(0.46, 0.13, 0.12, glow, 0, 2.06, 0.3, g);
  for (const s of [-1, 1]) box(0.35, 0.35, 0.55, glow, s * 0.67, 1.62, 0, g);
  const legs = [-1, 1].map(s => box(0.3, 0.7, 0.36, armor, s * 0.25, 0.36, 0, g));
  box(0.24, 0.28, 0.8, dark, 0.66, 1.2, 0.35, g);
  mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.6, 8), dark, 0.66, 1.23, 1, g).rotation.x = Math.PI / 2;
  box(0.14, 0.14, 0.08, glow, 0.66, 1.23, 1.32, g);
  scene.add(g);
  const bar = (tint, order) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: tint, depthTest: false, fog: false }));
    s.scale.set(1.6, 0.18, 1);
    s.position.y = 2.9;
    s.renderOrder = order;
    g.add(s);
    return s;
  };
  bar(0x111111, 1);
  return { g, legs, life: bar(color, 2), x: 0, z: 0, a: 0, hp: 100, dead: false, cool: 0, wait: 0 };
}
const me = makeFighter(0x3df2ff), foe = makeFighter(0xff4fd8);

function collide(f) {
  f.x = clamp(f.x, -HALF + 1, HALF - 1);
  f.z = clamp(f.z, -HALF + 1, HALF - 1);
  for (const o of obstacles) {
    const dx = f.x - clamp(f.x, o.x - o.h, o.x + o.h), dz = f.z - clamp(f.z, o.z - o.h, o.z + o.h);
    const d = Math.hypot(dx, dz);
    if (d > 0 && d < RADIUS) {
      f.x += dx / d * (RADIUS - d);
      f.z += dz / d * (RADIUS - d);
    } else if (d === 0) f.x = o.x + (f.x < o.x ? -1 : 1) * (o.h + RADIUS);
  }
}
function move(f, vx, vz, dt) {
  for (let i = 0; i < 3; i++) {
    f.x += vx * dt / 3;
    f.z += vz * dt / 3;
    collide(f);
  }
}
const blocked = (x, z) => Math.abs(x) > HALF || Math.abs(z) > HALF || obstacles.some(o => Math.abs(x - o.x) < o.h && Math.abs(z - o.z) < o.h);

/* ---------- Bullets and sparks ---------- */
const bullets = [], sparks = [];
const bulletGeo = new THREE.BoxGeometry(0.16, 0.16, 0.9), sparkGeo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
const basic = color => new THREE.MeshBasicMaterial({ color });
const myBullet = basic(0x9ffaff), foeBullet = basic(0xff8ae6), sparkMat = basic(0xffc14d);
function burst(x, y, z, count) {
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(sparkGeo, sparkMat);
    m.position.set(x, y, z);
    scene.add(m);
    sparks.push({ m, v: new THREE.Vector3(rand(-6, 6), rand(1, 8), rand(-6, 6)), life: rand(0.2, 0.6) });
  }
}
function fire(f, angle) {
  if (f.cool > 0 || f.dead || over) return false;
  f.cool = 0.22;
  const dx = Math.sin(angle), dz = Math.cos(angle);
  const m = new THREE.Mesh(bulletGeo, f === me ? myBullet : foeBullet);
  m.position.set(f.x + dx * 0.9, 1.25, f.z + dz * 0.9);
  m.rotation.y = angle;
  scene.add(m);
  bullets.push({ m, owner: f, vx: dx * 30, vz: dz * 30, life: 1.2 });
  flash.position.set(f.x + dx * 1.4, 1.5, f.z + dz * 1.4);
  flash.intensity = 3;
  sfx.shot();
  return true;
}
function updateBullets(dt) {
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i], p = b.m.position, target = b.owner === me ? foe : me;
    let gone = (b.life -= dt) <= 0;
    for (let s = 0; s < 3 && !gone; s++) {
      p.x += b.vx * dt / 3;
      p.z += b.vz * dt / 3;
      if (blocked(p.x, p.z)) gone = true;
      else if (!target.dead && Math.hypot(p.x - target.x, p.z - target.z) < 0.85) {
        gone = true;
        if (b.owner === me) sfx.hit();
        // Online, each player decides damage to their own fighter
        if (mode === 'bot' || target === me) damage(target, 10);
      }
      if (gone) burst(p.x, p.y, p.z, 6);
    }
    if (gone) scene.remove(b.m), bullets.splice(i, 1);
  }
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i];
    s.v.y -= 20 * dt;
    s.m.position.addScaledVector(s.v, dt);
    if ((s.life -= dt) <= 0) scene.remove(s.m), sparks.splice(i, 1);
  }
}

/* ---------- Match state ---------- */
let mode = null, over = false, score = [0, 0], dashTime = 0, dashCool = 0, dashX = 0, dashZ = 0;
let peer, conn, netTimer = 0, botStrafe = 1, botTimer = 0;
const send = msg => { if (conn && conn.open) conn.send(msg); };
const online = () => mode === 'host' || mode === 'guest';

function spawn(f, x, z) {
  Object.assign(f, { x, z, hp: 100, dead: false, a: x < 0 ? Math.PI / 2 : -Math.PI / 2 });
  f.g.position.set(x, 0, z);
  f.g.rotation.y = f.a;
  f.g.visible = true;
}
const respawn = f => spawn(f, Math.random() < 0.5 ? -16 : 16, Math.random() < 0.5 ? -16 : 16);
function damage(f, amount) {
  if (f.dead || over) return;
  f.hp -= amount;
  if (f === me && navigator.vibrate) navigator.vibrate(30);
  if (f.hp <= 0) die(f);
}
function die(f) {
  f.dead = true;
  f.hp = 0;
  f.wait = 1.5;
  f.g.visible = false;
  burst(f.x, 1.2, f.z, 40);
  sfx.boom();
  score[f === me ? 1 : 0]++;
  if (f === me && online()) send({ t: 'dead' });
  hud();
  if (Math.max(...score) >= WIN) {
    over = true;
    $('result').textContent = score[0] >= WIN ? 'Victory!' : 'Defeat';
    $('over').classList.remove('hidden');
  }
}
function hud() {
  $('score').textContent = `You ${score[0]} : ${score[1]} ${mode === 'bot' ? 'Bot' : 'Rival'}`;
}
function reset() {
  score = [0, 0];
  over = false;
  dashTime = dashCool = 0;
  bullets.splice(0).forEach(b => scene.remove(b.m));
  const side = mode === 'guest' ? 14 : -14;
  spawn(me, side, 0);
  spawn(foe, -side, 0);
  $('over').classList.add('hidden');
  hud();
}
function start(newMode) {
  mode = newMode;
  $('lobby').classList.add('hidden');
  $('hud').classList.remove('hidden');
  reset();
}

/* ---------- Multiplayer (PeerJS, 1 vs 1) ---------- */
const status = text => { $('status').textContent = text; };
function wire(connection, role) {
  conn = connection;
  conn.on('open', () => start(role));
  conn.on('data', m => {
    if (m.t === 's') {
      foe.tx = m.x;
      foe.tz = m.z;
      foe.a = m.a;
      foe.hp = m.hp;
      if (foe.dead && m.hp > 0) {
        foe.dead = false;
        foe.g.visible = true;
        foe.x = m.x;
        foe.z = m.z;
      }
    } else if (m.t === 'fire') {
      foe.x = m.x;
      foe.z = m.z;
      foe.cool = 0;
      fire(foe, m.a);
    } else if (m.t === 'dead' && !foe.dead) die(foe);
    else if (m.t === 'again') reset();
  });
  conn.on('close', () => {
    alert('Your friend disconnected.');
    location.reload();
  });
}
function connect(role, code) {
  if (!window.Peer) return status('Multiplayer needs an internet connection.');
  if (peer) peer.destroy();
  conn = null;
  status('Connecting…');
  peer = role === 'host' ? new Peer(PREFIX + code) : new Peer();
  peer.on('error', e => status(e.type === 'peer-unavailable' ? 'Room not found. Check the code.' : `Connection problem (${e.type}). Try again.`));
  peer.on('open', () => {
    if (role === 'guest') return wire(peer.connect(PREFIX + code, { reliable: true }), 'guest');
    $('code').textContent = code;
    $('room').classList.remove('hidden');
    status('Share the code and keep this screen open.');
  });
  if (role === 'host') peer.on('connection', c => (conn ? c.on('open', () => c.close()) : wire(c, 'host')));
}
$('create').onclick = () => {
  initAudio();
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  connect('host', Array.from({ length: 5 }, () => chars[Math.floor(rand(0, chars.length))]).join(''));
};
$('join').onclick = () => {
  initAudio();
  const code = $('joinCode').value.trim().toUpperCase();
  if (code.length !== 5) return status('Enter the 5-character Room ID.');
  $('room').classList.add('hidden');
  connect('guest', code);
};
$('copy').onclick = () => {
  const fail = () => status('Copy blocked. Long-press the code instead.');
  if (!navigator.clipboard) return fail();
  navigator.clipboard.writeText($('code').textContent).then(() => status('Code copied.'), fail);
};
$('practice').onclick = () => {
  initAudio();
  if (peer) peer.destroy();
  start('bot');
};
$('again').onclick = () => { send({ t: 'again' }); reset(); };
$('menu').onclick = () => location.reload();

/* ---------- Touch joysticks ---------- */
function joystick(zone) {
  const state = { x: 0, y: 0, id: null, tap: false }, base = zone.firstElementChild, knob = base.firstElementChild;
  let ox = 0, oy = 0, dragged = false;
  zone.addEventListener('pointerdown', e => {
    if (state.id !== null) return;
    state.id = e.pointerId;
    zone.setPointerCapture(e.pointerId);
    ox = e.clientX;
    oy = e.clientY;
    dragged = false;
    Object.assign(base.style, { display: 'block', left: ox + 'px', top: oy + 'px' });
  });
  zone.addEventListener('pointermove', e => {
    if (e.pointerId !== state.id) return;
    const dx = e.clientX - ox, dy = e.clientY - oy, d = Math.hypot(dx, dy), k = d > 50 ? 50 / d : 1;
    if (d > 10) dragged = true;
    state.x = dx * k / 50;
    state.y = dy * k / 50;
    knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
  });
  const end = e => {
    if (e.pointerId !== state.id) return;
    if (!dragged && e.type === 'pointerup') state.tap = true;
    state.id = null;
    state.x = state.y = 0;
    base.style.display = 'none';
    knob.style.transform = '';
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
  return state;
}
const left = joystick($('moveZone')), right = joystick($('aimZone'));
document.addEventListener('touchmove', e => e.preventDefault(), { passive: false });
document.addEventListener('contextmenu', e => e.preventDefault());
$('dash').addEventListener('pointerdown', () => {
  if (dashCool > 0 || me.dead || over) return;
  const d = Math.hypot(left.x, left.y);
  dashX = d > 0.1 ? left.x / d : Math.sin(me.a);
  dashZ = d > 0.1 ? left.y / d : Math.cos(me.a);
  dashTime = 0.18;
  dashCool = 2.5;
  sfx.dash();
});

/* ---------- Bot ---------- */
function clearShot(a, b) {
  for (let i = 1; i < 20; i++) if (blocked(a.x + (b.x - a.x) * i / 20, a.z + (b.z - a.z) * i / 20)) return false;
  return true;
}
function updateBot(dt) {
  const dx = me.x - foe.x, dz = me.z - foe.z, d = Math.hypot(dx, dz) || 1, sees = clearShot(foe, me);
  if ((botTimer -= dt) <= 0) botTimer = rand(0.6, 1.8), botStrafe = Math.random() < 0.5 ? -1 : 1;
  const push = !sees || d > 10 ? 1 : d < 6 ? -1 : 0;
  move(foe, (dx * push - dz * botStrafe) / d * 4.5, (dz * push + dx * botStrafe) / d * 4.5, dt);
  foe.a = Math.atan2(dx, dz);
  if (sees && d < 18 && !me.dead && fire(foe, foe.a + rand(-0.12, 0.12))) foe.cool = 0.65;
}

/* ---------- Main loop ---------- */
const clock = new THREE.Clock(), look = new THREE.Vector3();
function animateFighter(f, dt) {
  const moving = Math.hypot(f.x - f.g.position.x, f.z - f.g.position.z) > 0.01;
  f.legs.forEach((leg, i) => { leg.rotation.x = moving ? Math.sin(clock.elapsedTime * 14 + i * Math.PI) * 0.6 : 0; });
  f.g.position.set(f.x, 0, f.z);
  const turn = Math.atan2(Math.sin(f.a - f.g.rotation.y), Math.cos(f.a - f.g.rotation.y));
  f.g.rotation.y += turn * Math.min(1, dt * 18);
  const ratio = Math.max(0.001, f.hp / 100);
  f.life.scale.x = 1.6 * ratio;
  f.life.center.x = 0.5 / ratio; // keeps the bar's left edge fixed
}
function update(dt) {
  for (const f of [me, foe]) {
    f.cool -= dt;
    if (f.dead && (f === me || mode === 'bot') && (f.wait -= dt) <= 0) respawn(f);
  }
  dashCool -= dt;
  $('dash').textContent = dashCool > 0 ? dashCool.toFixed(1) : 'Dash';
  if (!me.dead) {
    if (dashTime > 0) dashTime -= dt, move(me, dashX * 28, dashZ * 28, dt);
    else move(me, left.x * 7, left.y * 7, dt);
    const aim = Math.hypot(right.x, right.y);
    if (aim > 0.15) me.a = Math.atan2(right.x, right.y);
    else if (Math.hypot(left.x, left.y) > 0.1) me.a = Math.atan2(left.x, left.y);
    if ((aim > 0.6 || right.tap) && fire(me, me.a)) send({ t: 'fire', x: me.x, z: me.z, a: me.a });
  }
  right.tap = left.tap = false;
  if (mode === 'bot') {
    if (!foe.dead) updateBot(dt);
  } else {
    const k = Math.min(1, dt * 15);
    foe.x += ((foe.tx ?? foe.x) - foe.x) * k;
    foe.z += ((foe.tz ?? foe.z) - foe.z) * k;
    if ((netTimer -= dt) <= 0) {
      netTimer = 0.05;
      send({ t: 's', x: me.x, z: me.z, a: me.a, hp: me.hp });
    }
  }
}
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  if (mode && !over) update(dt);
  updateBullets(dt);
  animateFighter(me, dt);
  animateFighter(foe, dt);
  flash.intensity = Math.max(0, flash.intensity - 25 * dt);
  const zoom = camera.aspect < 1 ? 1.35 : 1, focusX = mode ? me.x : 0, focusZ = mode ? me.z : 0;
  look.lerp({ x: focusX, y: 0, z: focusZ }, Math.min(1, dt * 6));
  camera.position.set(look.x, 17 * zoom, look.z + 12 * zoom);
  camera.lookAt(look);
  renderer.render(scene, camera);
}
spawn(me, -5, 5);
spawn(foe, 5, 5);
frame();
