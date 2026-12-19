// Lantern Post — Dusk Courier
// An original coastal mail flight: thread the lantern rings, drop parcels to
// three villages before dark, then bring the little plane home to the runway.
// Plain canvas, no libraries, no network. Keyboard + mouse.
//
// World axes: x = east, z = north, y = up (metres). Heading 0 = north,
// positive heading turns east. The camera is a chase / cockpit pair built on
// a hand-rolled perspective projection over a procedural heightfield.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

let W = 1280, H = 720, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize); resize();

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;
function angWrap(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
function hash2(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function smooth(t) { return t * t * (3 - 2 * t); }
function noise2(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const a = hash2(xi, zi), b = hash2(xi + 1, zi), c = hash2(xi, zi + 1), d = hash2(xi + 1, zi + 1);
  return lerp(lerp(a, b, smooth(xf)), lerp(c, d, smooth(xf)), smooth(zf));
}

// ---------------------------------------------------------------- course ---
// One evening route: 8 rings, 3 parcel drops interleaved, then the runway.
const RINGS = [
  { x: 0,    y: 185, z: 650,  r: 62 },
  { x: 480,  y: 250, z: 1500, r: 58 },
  { x: 950,  y: 310, z: 2250, r: 56 },
  { x: 520,  y: 265, z: 3350, r: 56 },
  { x: -180, y: 225, z: 4150, r: 58 },
  { x: -720, y: 285, z: 4950, r: 56 },
  { x: -320, y: 245, z: 6350, r: 58 },
  { x: 320,  y: 205, z: 7200, r: 60 },
];
const DROPS = [
  { x: 1180, z: 2750, name: 'Emberwick',  r: 95 },
  { x: -1050, z: 5550, name: 'Gullrock Light', r: 95 },
  { x: 650,  z: 7750, name: 'Saltmarsh',  r: 95 },
];
// Objective list in flying order; each entry points at a ring or a drop.
const COURSE = [
  { kind: 'ring', i: 0 }, { kind: 'ring', i: 1 }, { kind: 'ring', i: 2 },
  { kind: 'drop', i: 0 },
  { kind: 'ring', i: 3 }, { kind: 'ring', i: 4 }, { kind: 'ring', i: 5 },
  { kind: 'drop', i: 1 },
  { kind: 'ring', i: 6 }, { kind: 'ring', i: 7 },
  { kind: 'drop', i: 2 },
  { kind: 'land' },
];
const RUNWAY = { x: 950, z: 9050, len: 980, wid: 64 }; // heading north
const VILLAGES = [
  { x: 1180, z: 2750, n: 26 }, { x: -1050, z: 5550, n: 10 },
  { x: 650, z: 7750, n: 22 }, { x: 950, z: 8450, n: 14 },
];

// ---------------------------------------------------------------- terrain --
function shoreline(z) { return -620 + 340 * Math.sin(z / 1150) + 150 * Math.sin(z / 430 + 1.7); }
function rawTerrainHeight(x, z) {
  const shore = shoreline(z);
  const inland = clamp((x - shore) / 900, 0, 1);          // 0 at sea, 1 inland
  let h = -14 + inland * 46;
  h += Math.pow(clamp((x - 700) / 2600, 0, 1), 1.6) * 440; // eastern ridge
  h += (noise2(x / 620, z / 620) - 0.5) * 130 * inland;
  h += (noise2(x / 190, z / 190) - 0.5) * 26 * inland;
  // Gullrock island around the lighthouse
  const di = Math.hypot(x + 1050, z - 5550);
  h = Math.max(h, 34 * Math.exp(-(di * di) / (2 * 300 * 300)) - 6);
  // Flatten the airfield pad and each village green so landings/drops read.
  const flat = (cx, cz, rad, target) => {
    const d = Math.hypot(x - cx, z - cz);
    if (d < rad) h = lerp(target, h, smooth(clamp((d / rad - 0.42) / 0.58, 0, 1)));
  };
  flat(RUNWAY.x, RUNWAY.z, 1150, 26);
  for (const v of VILLAGES) flat(v.x, v.z, 330, Math.max(8, h * 0.25));
  return h;
}
// Heights are precomputed on a 60 m grid and bilinearly interpolated, so a
// frame of terrain quads, scenery and physics stays cheap.
const HEIGHT_GRID = (() => {
  const step = 60, x0 = -3660, z0 = -1620, nx = 123, nz = 219;
  const data = new Float32Array(nx * nz);
  for (let iz = 0; iz < nz; iz++)
    for (let ix = 0; ix < nx; ix++)
      data[iz * nx + ix] = rawTerrainHeight(x0 + ix * step, z0 + iz * step);
  return { step, x0, z0, nx, nz, data };
})();
function terrainHeight(x, z) {
  const g = HEIGHT_GRID;
  const fx = clamp((x - g.x0) / g.step, 0, g.nx - 1.001);
  const fz = clamp((z - g.z0) / g.step, 0, g.nz - 1.001);
  const ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
  const a = g.data[iz * g.nx + ix], b = g.data[iz * g.nx + ix + 1];
  const c = g.data[(iz + 1) * g.nx + ix], d = g.data[(iz + 1) * g.nx + ix + 1];
  return lerp(lerp(a, b, tx), lerp(c, d, tx), tz);
}
function groundColor(x, z, h) {
  if (h < 1.5) { // sea, deepening westward, dusk sheen bands
    const t = clamp(-h / 16, 0, 1);
    const band = 0.5 + 0.5 * Math.sin(z / 90 + x / 260);
    return `rgb(${Math.round(lerp(64, 26, t) + band * 10)},${Math.round(lerp(96, 58, t))},${Math.round(lerp(140, 108, t))})`;
  }
  if (h < 7) return '#d9b078';                              // sand
  if (h > 430) return '#e8e4da';                            // snow caps
  if (h > 265) return '#8a7a68';                            // rock
  const patch = hash2(Math.floor(x / 300), Math.floor(z / 300));
  const field = ['#5d8a4a', '#6f9a4e', '#87a653', '#b5a05a', '#4f7d46', '#7c9455'][Math.floor(patch * 6) % 6];
  const shade = 0.86 + noise2(x / 150, z / 150) * 0.28;
  const r = parseInt(field.slice(1, 3), 16) * shade, g = parseInt(field.slice(3, 5), 16) * shade, b = parseInt(field.slice(5, 7), 16) * shade;
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

// ------------------------------------------------------------------ state --
const plane = {};
let mode = 'title';        // title | fly | pause | crash | done
let camMode = 'chase';     // chase | cockpit
let objective = 0, score = 0, parcelsLeft = 9, elapsed = 0, message = '', messageT = 0;
let parcels = [], particles = [], birds = [], clouds = [];
let best = Number(localStorage.getItem('lantern-post-best') || 0);
let muted = false, crashReason = '', landGrade = '';
const keys = new Set();
const mouse = { x: 0, y: 0, active: false, down: false };

function resetPlane(x, y, z, heading, speed) {
  Object.assign(plane, {
    x, y, z, heading, pitch: 0, roll: 0, speed,
    throttle: 0.62, vy: 0, prevRingSide: null, stall: false,
  });
}
function startRun() {
  resetPlane(-260, 210, -350, 0.12, 62);
  objective = 0; score = 0; parcelsLeft = 9; elapsed = 0;
  parcels = []; particles = []; mode = 'fly'; camMode = 'chase';
  say('Thread the first lantern ring', 3.5);
  announce('Flight started. Thread the first lantern ring.');
}
function say(text, secs = 3) { message = text; messageT = secs; }
function announce(text) { statusEl.textContent = text; }

// Deterministic scenery scatter (trees, houses, clouds, birds).
for (let i = 0; i < 46; i++) {
  clouds.push({ x: -2600 + hash2(i, 7) * 5600, y: 520 + hash2(i, 8) * 260, z: -600 + hash2(i, 9) * 10800, s: 130 + hash2(i, 10) * 220 });
}
for (let i = 0; i < 26; i++) {
  birds.push({ x: -900 + hash2(i, 21) * 2400, y: 150 + hash2(i, 22) * 220, z: hash2(i, 23) * 9500, ph: hash2(i, 24) * TAU });
}

// ------------------------------------------------------------------ audio --
let audio = null, engineOsc = null, engineGain = null;
function ensureAudio() {
  if (audio || muted) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    engineOsc = audio.createOscillator(); engineOsc.type = 'sawtooth';
    const filt = audio.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 420;
    engineGain = audio.createGain(); engineGain.gain.value = 0;
    engineOsc.connect(filt).connect(engineGain).connect(audio.destination);
    engineOsc.start();
  } catch { audio = null; }
}
function tone(freq, dur, type = 'sine', vol = 0.12, when = 0) {
  if (!audio || muted) return;
  const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + when;
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur + 0.02);
}
const chime = () => { tone(880, 0.35); tone(1318, 0.45, 'sine', 0.1, 0.09); };
const thud = () => tone(82, 0.5, 'triangle', 0.25);

// ------------------------------------------------------------------ input --
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (k === 'enter' && (mode === 'title' || mode === 'crash' || mode === 'done')) { ensureAudio(); startRun(); return; }
  if (k === 'p' || k === 'escape') { if (mode === 'fly') mode = 'pause'; else if (mode === 'pause') mode = 'fly'; return; }
  if (k === 'c' && mode === 'fly') { camMode = camMode === 'chase' ? 'cockpit' : 'chase'; say(camMode === 'cockpit' ? 'Cockpit view' : 'Chase view', 1.4); return; }
  if (k === 'm') { muted = !muted; if (engineGain) engineGain.gain.value = 0; say(muted ? 'Sound off' : 'Sound on', 1.4); return; }
  if (k === ' ' && mode === 'fly') dropParcel();
  keys.add(k);
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove', (e) => {
  mouse.x = (e.clientX / W) * 2 - 1; mouse.y = (e.clientY / H) * 2 - 1; mouse.active = true;
});
canvas.addEventListener('pointerdown', () => {
  ensureAudio(); mouse.down = true;
  if (mode === 'title' || mode === 'crash' || mode === 'done') startRun();
});
window.addEventListener('pointerup', () => { mouse.down = false; });
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  if (mode === 'fly') plane.throttle = clamp(plane.throttle - Math.sign(e.deltaY) * 0.06, 0, 1);
}, { passive: false });

function dropParcel() {
  if (parcelsLeft <= 0) { say('No parcels left in the hold', 2); return; }
  parcelsLeft--;
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  parcels.push({
    x: plane.x, y: plane.y - 4, z: plane.z,
    vx: fx * plane.speed * 0.92, vz: fz * plane.speed * 0.92, vy: plane.vy - 2,
    age: 0, landed: false, scored: false,
  });
  tone(520, 0.18, 'triangle', 0.08);
  say('Parcel away', 1.6);
}

// --------------------------------------------------------------- physics ---
function currentTarget() {
  const o = COURSE[objective];
  if (!o) return null;
  if (o.kind === 'ring') { const r = RINGS[o.i]; return { ...r, kind: 'ring', label: `Lantern ring ${o.i + 1} of 8` }; }
  if (o.kind === 'drop') { const d = DROPS[o.i]; return { x: d.x, y: terrainHeight(d.x, d.z) + 6, z: d.z, kind: 'drop', label: `Drop for ${d.name}` }; }
  return { x: RUNWAY.x, y: 30, z: RUNWAY.z - RUNWAY.len / 2, kind: 'land', label: 'Land on home runway' };
}
function burst(x, y, z, color, n = 26) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, sp = 12 + Math.random() * 42;
    particles.push({ x, y, z, vx: Math.cos(a) * sp, vy: Math.random() * 34, vz: Math.sin(a) * sp, life: 1.4, color });
  }
}
function advanceObjective(points, text) {
  score += points; objective++; plane.prevRingSide = null;
  chime(); say(text, 3.6); announce(text);
  if (objective >= COURSE.length) { /* landing finishes the run */ }
}
function update(dt, t) {
  if (messageT > 0) messageT -= dt;
  for (const p of particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= 26 * dt; }
  particles = particles.filter((p) => p.life > 0);
  if (mode !== 'fly') { if (engineGain) engineGain.gain.value = 0; return; }
  elapsed += dt;

  // Steering: keys, or hold the mouse off-centre to bank / climb.
  let rollIn = 0, pitchIn = 0;
  if (keys.has('a') || keys.has('arrowleft')) rollIn -= 1;
  if (keys.has('d') || keys.has('arrowright')) rollIn += 1;
  if (keys.has('w') || keys.has('arrowup')) pitchIn += 1;
  if (keys.has('s') || keys.has('arrowdown')) pitchIn -= 1;
  if (mouse.down && mouse.active) {
    rollIn += clamp(mouse.x * 1.6, -1, 1);
    pitchIn += clamp(-mouse.y * 1.4, -1, 1);
  }
  if (keys.has('r') || keys.has('shift')) plane.throttle = clamp(plane.throttle + dt * 0.55, 0, 1);
  if (keys.has('f') || keys.has('control')) plane.throttle = clamp(plane.throttle - dt * 0.55, 0, 1);

  const targetRoll = clamp(rollIn, -1, 1) * 0.95;
  plane.roll += (targetRoll - plane.roll) * Math.min(1, dt * 4.2);
  plane.heading = angWrap(plane.heading + Math.sin(plane.roll) * dt * 0.62 * clamp(64 / Math.max(plane.speed, 24), 0.55, 1.5));
  const targetPitch = clamp(pitchIn, -1, 1) * 0.42;
  plane.pitch += (targetPitch - plane.pitch) * Math.min(1, dt * 3.4);

  // Energy: throttle pushes, climbing and banking bleed speed, diving gains.
  const thrust = plane.throttle * 46;
  const drag = 0.0038 * plane.speed * plane.speed + Math.abs(Math.sin(plane.roll)) * 7;
  plane.speed = clamp(plane.speed + (thrust - drag - Math.sin(plane.pitch) * 30) * dt, 16, 118);
  plane.stall = plane.speed < 34;
  const gust = Math.sin(t * 0.7 + plane.z / 700) * 1.6;
  plane.vy = Math.sin(plane.pitch) * plane.speed * 0.82 - (plane.stall ? 13 : 2.2) + gust;
  plane.x += Math.sin(plane.heading) * plane.speed * dt;
  plane.z += Math.cos(plane.heading) * plane.speed * dt;
  plane.y += plane.vy * dt;
  plane.y = Math.min(plane.y, 980);
  plane.x = clamp(plane.x, -3400, 3400); plane.z = clamp(plane.z, -1400, 11200);

  if (engineOsc && !muted) {
    engineOsc.frequency.value = 52 + plane.throttle * 74 + plane.speed * 0.12;
    engineGain.gain.value = 0.028 + plane.throttle * 0.03;
  }

  // Parcels fall, then drift under a little canopy.
  for (const p of parcels) {
    if (p.landed) continue;
    p.age += dt;
    if (p.age > 0.55) { p.vy = Math.max(p.vy - 30 * dt, -11); p.vx *= (1 - dt * 1.7); p.vz *= (1 - dt * 1.7); }
    else p.vy -= 42 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    const g = terrainHeight(p.x, p.z);
    if (p.y <= g + 2) {
      p.y = g + 2; p.landed = true;
      const o = COURSE[objective];
      if (o && o.kind === 'drop' && !p.scored) {
        p.scored = true;
        const d = DROPS[o.i], dist = Math.hypot(p.x - d.x, p.z - d.z);
        if (dist <= d.r) {
          burst(p.x, p.y + 8, p.z, '#ffd98a', 34);
          advanceObjective(Math.round(420 - dist * 2.4), `Delivered to ${d.name} — ${Math.round(dist)} m from the green`);
        } else if (parcelsLeft > 0) say(`Missed ${d.name} by ${Math.round(dist)} m — line up and drop again`, 3.4);
        else { mode = 'crash'; crashReason = `The hold is empty and ${d.name} is still waiting.`; thud(); }
      } else say('Parcel down', 1.8);
    }
  }

  // Ring threading: crossing the ring plane inside its radius.
  const o = COURSE[objective];
  if (o && o.kind === 'ring') {
    const r = RINGS[o.i];
    const next = COURSE[objective + 1];
    const ahead = next && next.kind === 'ring' ? RINGS[next.i]
      : next && next.kind === 'drop' ? DROPS[next.i] : { x: RUNWAY.x, z: RUNWAY.z };
    let nx = ahead.x - r.x, nz = ahead.z - r.z;
    const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
    const side = (plane.x - r.x) * nx + (plane.z - r.z) * nz;
    const radial = Math.hypot(plane.x - r.x - side * nx, plane.y - r.y, plane.z - r.z - side * nz);
    if (plane.prevRingSide !== null && plane.prevRingSide < 0 && side >= 0 && radial <= r.r) {
      burst(r.x, r.y, r.z, '#ffb45e', 30);
      advanceObjective(radial < 20 ? 380 : 260, radial < 20 ? 'Dead centre through the lanterns' : 'Through the ring');
    }
    plane.prevRingSide = side;
  }

  // Ground contact: a landing, a bounce warning, or a crash.
  const ground = terrainHeight(plane.x, plane.z);
  if (plane.y <= ground + 5) {
    const onRunway = Math.abs(plane.x - RUNWAY.x) < RUNWAY.wid / 2 + 8 &&
      Math.abs(plane.z - RUNWAY.z) < RUNWAY.len / 2;
    const aligned = Math.abs(angWrap(plane.heading)) < 0.34 || Math.abs(Math.abs(angWrap(plane.heading)) - Math.PI) < 0.34;
    if (onRunway && aligned && plane.speed < 74 && plane.vy > -11) {
      plane.y = ground + 5;
      if (o && o.kind === 'land') {
        const soft = plane.vy > -5, centred = Math.abs(plane.x - RUNWAY.x) < 16;
        landGrade = soft && centred ? 'A feather landing' : soft ? 'Down safely' : 'Firm, but home';
        score += (soft ? 500 : 300) + (centred ? 200 : 0) + Math.max(0, 600 - Math.round(elapsed));
        mode = 'done'; thud(); chime();
        if (score > best) { best = score; localStorage.setItem('lantern-post-best', String(best)); }
        announce(`Landed. ${landGrade}. Score ${score}.`);
      } else {
        plane.y = ground + 26; plane.vy = Math.abs(plane.vy) * 0.4;
        say('Not yet — finish the route, then land', 3);
      }
    } else {
      mode = 'crash'; thud();
      crashReason = ground < 2 ? 'You ditched in the evening sea.'
        : onRunway && plane.speed >= 74 ? 'Too fast — you ran out of runway.'
        : onRunway ? 'You came down too hard on the strip.'
        : 'You clipped the darkening hillside.';
      burst(plane.x, plane.y + 6, plane.z, '#ff9a5e', 40);
      announce(crashReason);
    }
  }
}

// -------------------------------------------------------------- rendering --
let cam = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };
function updateCamera() {
  const fx = Math.sin(plane.heading), fz = Math.cos(plane.heading);
  if (camMode === 'cockpit') {
    cam = { x: plane.x + fx * 3, y: plane.y + 3.2, z: plane.z + fz * 3, heading: plane.heading, pitch: plane.pitch * 0.85 };
  } else {
    cam = {
      x: plane.x - fx * 46, y: plane.y + 15 - plane.pitch * 18, z: plane.z - fz * 46,
      heading: plane.heading, pitch: plane.pitch * 0.55 - 0.045,
    };
  }
  cam.y = Math.max(cam.y, terrainHeight(cam.x, cam.z) + 7);
}
function project(x, y, z) {
  const dx = x - cam.x, dy = y - cam.y, dz = z - cam.z;
  const sh = Math.sin(cam.heading), ch = Math.cos(cam.heading);
  const cx = dx * ch - dz * sh;            // right
  const cz = dx * sh + dz * ch;            // forward
  if (cz < 4) return null;
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const cy = dy * cp - cz * sp;
  const f = H * 0.92;
  return { x: W / 2 + (cx / cz) * f, y: H * 0.52 - (cy / cz) * f, z: cz, s: f / cz };
}
function poly(points, fill) {
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}
function drawSky(t) {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.72);
  g.addColorStop(0, '#232c5c'); g.addColorStop(0.42, '#5a4a7d');
  g.addColorStop(0.72, '#c96f5a'); g.addColorStop(1, '#f2a65e');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // Stars fading in overhead
  ctx.fillStyle = 'rgba(255,244,214,0.8)';
  for (let i = 0; i < 90; i++) {
    const sx = hash2(i, 31) * W, sy = hash2(i, 32) * H * 0.34;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.8 + i));
    ctx.globalAlpha = tw * (1 - sy / (H * 0.4));
    ctx.fillRect(sx, sy, 1.8, 1.8);
  }
  ctx.globalAlpha = 1;
  // Low sun, west of the nose at the start of the route
  const sun = project(cam.x - 5200, 420, cam.z + 2600);
  if (sun) {
    const rg = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 190);
    rg.addColorStop(0, 'rgba(255,214,140,0.95)'); rg.addColorStop(0.25, 'rgba(255,166,88,0.55)');
    rg.addColorStop(1, 'rgba(255,140,80,0)');
    ctx.fillStyle = rg; ctx.beginPath(); ctx.arc(sun.x, sun.y, 190, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd98c'; ctx.beginPath(); ctx.arc(sun.x, sun.y, 34, 0, TAU); ctx.fill();
  }
  // Moon rising in the east
  const moon = project(cam.x + 5200, 1500, cam.z + 1800);
  if (moon) {
    ctx.fillStyle = '#f4ecd8'; ctx.beginPath(); ctx.arc(moon.x, moon.y, 21, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(90,74,125,0.85)'; ctx.beginPath(); ctx.arc(moon.x - 9, moon.y - 4, 18, 0, TAU); ctx.fill();
  }
}
function drawTerrain() {
  const step = 140, ext = 2520;
  const gx = Math.round(cam.x / step) * step, gz = Math.round(cam.z / step) * step;
  const quads = [];
  for (let x = gx - ext; x < gx + ext; x += step) {
    for (let z = gz - ext; z < gz + ext; z += step) {
      const corners = [[x, z], [x + step, z], [x + step, z + step], [x, z + step]];
      const hs = corners.map(([cx, cz]) => Math.max(terrainHeight(cx, cz), 0));
      const pts = corners.map(([cx, cz], i) => project(cx, hs[i], cz));
      if (pts.some((p) => !p)) continue;
      const depth = pts.reduce((s, p) => s + p.z, 0) / 4;
      if (depth > 2900) continue;
      const rawH = corners.reduce((s, [cx, cz]) => s + terrainHeight(cx, cz), 0) / 4;
      quads.push({ pts, depth, color: groundColor(x + step / 2, z + step / 2, rawH) });
    }
  }
  quads.sort((a, b) => b.depth - a.depth);
  for (const q of quads) { poly(q.pts, q.color); ctx.strokeStyle = q.color; ctx.lineWidth = 1.2; ctx.stroke(); }
}
function drawRunway(t) {
  const { x, z, len, wid } = RUNWAY, y = 27;
  const c = [[x - wid / 2, z - len / 2], [x + wid / 2, z - len / 2], [x + wid / 2, z + len / 2], [x - wid / 2, z + len / 2]]
    .map(([px, pz]) => project(px, y, pz));
  if (c.some((p) => !p)) return;
  poly(c, '#3c414d');
  // Centreline dashes + threshold bars
  ctx.strokeStyle = 'rgba(245,240,220,0.9)';
  for (let i = 0; i < 12; i++) {
    const z0 = z - len / 2 + 40 + i * (len - 80) / 12;
    const a = project(x, y + 0.4, z0), b = project(x, y + 0.4, z0 + 34);
    if (a && b) { ctx.lineWidth = Math.max(1, a.s * 2.2); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
  }
  // Edge lights, lit for the dusk arrival
  for (let i = 0; i <= 10; i++) {
    for (const side of [-1, 1]) {
      const p = project(x + side * (wid / 2 + 5), y + 2, z - len / 2 + (i * len) / 10);
      if (!p) continue;
      const glow = 0.65 + 0.35 * Math.sin(t * 2.4 + i);
      ctx.fillStyle = `rgba(255,205,110,${glow})`;
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 2.4, 1.2, 5), 0, TAU); ctx.fill();
    }
  }
  // Approach lights leading in from the south
  for (let i = 1; i <= 5; i++) {
    const p = project(x, y + 2, z - len / 2 - i * 70);
    if (!p) continue;
    ctx.fillStyle = 'rgba(160,230,255,0.9)';
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 2.2, 1.2, 4.5), 0, TAU); ctx.fill();
  }
}
function drawRing(r, active, done, t) {
  const o = COURSE[objective];
  const pts = [];
  // Ring faces the incoming route: its plane is across the direction of travel.
  const idx = RINGS.indexOf(r);
  const prev = idx === 0 ? { x: plane.x, z: plane.z } : RINGS[idx - 1];
  let nx = r.x - prev.x, nz = r.z - prev.z;
  const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
  const rx = nz, rz = -nx; // ring's horizontal axis
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * TAU;
    const px = r.x + rx * Math.cos(a) * r.r, py = r.y + Math.sin(a) * r.r, pz = r.z + rz * Math.cos(a) * r.r;
    const p = project(px, py, pz);
    if (!p) return;
    pts.push(p);
  }
  const pulse = active ? 0.75 + 0.25 * Math.sin(t * 4) : 1;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = done ? 'rgba(140,220,170,0.35)' : active ? `rgba(255,${Math.round(176 * pulse)},84,0.98)` : 'rgba(255,190,120,0.45)';
  ctx.lineWidth = clamp(pts[0].s * (active ? 5 : 3.4), 2, 13);
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
  // Lanterns strung around the hoop
  for (let i = 0; i < 12; i++) {
    const p = pts[Math.floor((i / 12) * 40)];
    ctx.fillStyle = done ? 'rgba(160,230,190,0.5)' : '#ffe3a1';
    ctx.beginPath(); ctx.arc(p.x, p.y, clamp(p.s * 3.4, 1.6, 7), 0, TAU); ctx.fill();
  }
  if (active) {
    const c = project(r.x, r.y, r.z);
    if (c) {
      ctx.fillStyle = 'rgba(255,227,161,0.95)';
      ctx.beginPath(); ctx.arc(c.x, c.y, clamp(c.s * 3, 2, 6), 0, TAU); ctx.fill();
    }
  }
  void o;
}
function drawDropTarget(d, active, t) {
  const y = terrainHeight(d.x, d.z) + 2;
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const a = (i / 36) * TAU;
    const p = project(d.x + Math.cos(a) * d.r, y, d.z + Math.sin(a) * d.r);
    if (!p) return;
    pts.push(p);
  }
  ctx.strokeStyle = active ? `rgba(255,217,138,${0.7 + 0.3 * Math.sin(t * 4)})` : 'rgba(255,217,138,0.35)';
  ctx.lineWidth = clamp(pts[0].s * 4, 1.6, 8);
  ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
  const inner = [];
  for (let i = 0; i <= 28; i++) {
    const a = (i / 28) * TAU;
    const p = project(d.x + Math.cos(a) * d.r * 0.45, y, d.z + Math.sin(a) * d.r * 0.45);
    if (p) inner.push(p);
  }
  if (inner.length > 4) {
    ctx.strokeStyle = 'rgba(255,240,200,0.55)'; ctx.lineWidth = clamp(inner[0].s * 3, 1.2, 6);
    ctx.beginPath(); inner.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
  }
  // A column of light so the village green can be found from altitude
  const base = project(d.x, y, d.z), top = project(d.x, y + 300, d.z);
  if (active && base && top) {
    const g = ctx.createLinearGradient(base.x, base.y, top.x, top.y);
    g.addColorStop(0, 'rgba(255,214,130,0.34)'); g.addColorStop(1, 'rgba(255,214,130,0)');
    ctx.strokeStyle = g; ctx.lineWidth = clamp(base.s * 26, 4, 44);
    ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  }
}
function drawHouse(x, z, seed, t) {
  const y = terrainHeight(x, z);
  const base = project(x, y, z);
  if (!base || base.z > 2400) return;
  const w = clamp(base.s * 15, 1, 60), hgt = clamp(base.s * 11, 1, 46);
  const wall = ['#e8dcc4', '#d9c6a8', '#cbb59a', '#e3d3b8'][Math.floor(seed * 4) % 4];
  ctx.fillStyle = wall;
  ctx.fillRect(base.x - w / 2, base.y - hgt, w, hgt);
  ctx.fillStyle = ['#9a4a3a', '#7d4a52', '#5d5a7a'][Math.floor(seed * 7) % 3];
  ctx.beginPath();
  ctx.moveTo(base.x - w * 0.62, base.y - hgt); ctx.lineTo(base.x, base.y - hgt * 1.55);
  ctx.lineTo(base.x + w * 0.62, base.y - hgt); ctx.closePath(); ctx.fill();
  // Windows lit against the dusk
  if (w > 7) {
    ctx.fillStyle = `rgba(255,${205 + Math.floor(30 * Math.sin(t * 2 + seed * 9))},110,0.95)`;
    ctx.fillRect(base.x - w * 0.3, base.y - hgt * 0.68, w * 0.2, hgt * 0.3);
    ctx.fillRect(base.x + w * 0.12, base.y - hgt * 0.68, w * 0.2, hgt * 0.3);
  }
}
function drawTree(x, z, seed) {
  const y = terrainHeight(x, z);
  if (y < 6) return;
  const base = project(x, y, z);
  if (!base || base.z > 2200) return;
  const hgt = clamp(base.s * (20 + seed * 14), 1.5, 90);
  ctx.strokeStyle = '#5a4632'; ctx.lineWidth = clamp(base.s * 2, 0.6, 5);
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, base.y - hgt * 0.45); ctx.stroke();
  ctx.fillStyle = seed > 0.5 ? '#2f5d3a' : '#3c6e42';
  ctx.beginPath();
  ctx.moveTo(base.x - hgt * 0.34, base.y - hgt * 0.35);
  ctx.lineTo(base.x, base.y - hgt);
  ctx.lineTo(base.x + hgt * 0.34, base.y - hgt * 0.35);
  ctx.closePath(); ctx.fill();
}
function drawScenery(t) {
  const items = [];
  // Village houses in deterministic rings around each green
  for (const v of VILLAGES) {
    for (let i = 0; i < v.n; i++) {
      const a = hash2(i, v.x) * TAU, d = 120 + hash2(i, v.z) * 230;
      const x = v.x + Math.cos(a) * d, z = v.z + Math.sin(a) * d;
      const p = project(x, terrainHeight(x, z), z);
      if (p) items.push({ z: p.z, fn: () => drawHouse(x, z, hash2(i, v.x + 3), t) });
    }
  }
  // Pines scattered on land cells near the camera
  const cell = 260;
  const cx0 = Math.floor((cam.x - 2300) / cell), cx1 = Math.floor((cam.x + 2300) / cell);
  const cz0 = Math.floor((cam.z - 2300) / cell), cz1 = Math.floor((cam.z + 2300) / cell);
  for (let cx = cx0; cx <= cx1; cx++) {
    for (let cz = cz0; cz <= cz1; cz++) {
      const seed = hash2(cx, cz);
      if (seed < 0.42) continue;
      const x = cx * cell + hash2(cx, cz + 50) * cell;
      const z = cz * cell + hash2(cx + 50, cz) * cell;
      const h = terrainHeight(x, z);
      if (h < 8 || h > 300) continue;
      if (Math.abs(x - RUNWAY.x) < 160 && Math.abs(z - RUNWAY.z) < 700) continue;
      const p = project(x, h, z);
      if (p) items.push({ z: p.z, fn: () => drawTree(x, z, seed) });
    }
  }
  items.sort((a, b) => b.z - a.z);
  for (const it of items) it.fn();
  drawLighthouse(t);
}
function drawLighthouse(t) {
  const x = -1050, z = 5550, y = terrainHeight(x, z);
  const base = project(x, y, z), top = project(x, y + 74, z);
  if (!base || !top || base.z > 3200) return;
  const w = clamp(base.s * 13, 1.5, 44);
  for (let i = 0; i < 4; i++) {
    const y0 = lerp(base.y, top.y, i / 4), y1 = lerp(base.y, top.y, (i + 1) / 4);
    const w0 = w * (1 - i * 0.11), w1 = w * (1 - (i + 1) * 0.11);
    poly([{ x: base.x - w0 / 2, y: y0 }, { x: base.x + w0 / 2, y: y0 },
          { x: base.x + w1 / 2, y: y1 }, { x: base.x - w1 / 2, y: y1 }],
         i % 2 ? '#c94f43' : '#f2ead8');
  }
  ctx.fillStyle = '#333a4d';
  ctx.fillRect(top.x - w * 0.34, top.y - clamp(base.s * 9, 2, 26), w * 0.68, clamp(base.s * 9, 2, 26));
  // Rotating beam sweeping the water
  const lampY = top.y - clamp(base.s * 6, 2, 18);
  const ang = t * 0.55;
  for (const s of [1, -1]) {
    const ex = top.x + Math.cos(ang) * s * W * 0.42, ey = lampY + Math.sin(ang) * s * H * 0.1;
    const g = ctx.createLinearGradient(top.x, lampY, ex, ey);
    g.addColorStop(0, 'rgba(255,232,170,0.5)'); g.addColorStop(1, 'rgba(255,232,170,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(top.x, lampY);
    ctx.lineTo(ex, ey - H * 0.045); ctx.lineTo(ex, ey + H * 0.045);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(top.x, lampY, clamp(base.s * 4.5, 2, 11), 0, TAU); ctx.fill();
}
function drawCloudsAndBirds(t) {
  for (const c of clouds) {
    const p = project(c.x + Math.sin(t * 0.02 + c.z) * 40, c.y, c.z);
    if (!p || p.z > 4200) continue;
    const w = clamp(p.s * c.s * 0.78, 12, 340);
    ctx.fillStyle = 'rgba(246,205,190,0.36)';
    for (const [ox, oy, r] of [[-0.32, 0.05, 0.3], [0, -0.08, 0.42], [0.34, 0.04, 0.32], [0.1, 0.12, 0.36]]) {
      ctx.beginPath(); ctx.ellipse(p.x + ox * w, p.y + oy * w, r * w, r * w * 0.42, 0, 0, TAU); ctx.fill();
    }
    ctx.fillStyle = 'rgba(120,96,150,0.35)';
    ctx.beginPath(); ctx.ellipse(p.x, p.y + w * 0.13, w * 0.46, w * 0.13, 0, 0, TAU); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(40,36,60,0.85)'; ctx.lineWidth = 2;
  for (const b of birds) {
    const bx = b.x + Math.sin(t * 0.14 + b.ph) * 190;
    const bz = b.z + Math.cos(t * 0.11 + b.ph) * 160;
    const p = project(bx, b.y + Math.sin(t * 0.9 + b.ph) * 9, bz);
    if (!p || p.z > 1600) continue;
    const w = clamp(p.s * 7, 2, 17), flap = Math.sin(t * 7 + b.ph) * w * 0.55;
    ctx.beginPath();
    ctx.moveTo(p.x - w, p.y - flap); ctx.quadraticCurveTo(p.x - w * 0.3, p.y + w * 0.24, p.x, p.y);
    ctx.quadraticCurveTo(p.x + w * 0.3, p.y + w * 0.24, p.x + w, p.y - flap);
    ctx.stroke();
  }
}
function drawParcelsAndParticles() {
  for (const p of parcels) {
    const s = project(p.x, p.y, p.z);
    if (!s) continue;
    const w = clamp(s.s * 7, 2, 26);
    if (!p.landed && p.age > 0.55) { // canopy
      ctx.fillStyle = '#e8e2d2';
      ctx.beginPath(); ctx.arc(s.x, s.y - w * 1.5, w * 1.15, Math.PI, 0); ctx.fill();
      ctx.strokeStyle = 'rgba(240,235,220,0.8)'; ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(s.x - w * 1.1, s.y - w * 1.5); ctx.lineTo(s.x, s.y);
      ctx.moveTo(s.x + w * 1.1, s.y - w * 1.5); ctx.lineTo(s.x, s.y);
      ctx.stroke();
    }
    ctx.fillStyle = '#b5814e'; ctx.fillRect(s.x - w / 2, s.y - w / 2, w, w * 0.8);
    ctx.strokeStyle = '#7d5836'; ctx.strokeRect(s.x - w / 2, s.y - w / 2, w, w * 0.8);
  }
  for (const p of particles) {
    const s = project(p.x, p.y, p.z);
    if (!s) continue;
    ctx.globalAlpha = clamp(p.life / 1.4, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(s.x, s.y, clamp(s.s * 3.2, 1.4, 7), 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// The little mail plane, drawn from behind in chase view.
function drawPlane(t) {
  const cx = W / 2, cy = (mode === 'title' ? H * 0.8 : H * 0.58 + plane.pitch * H * 0.1);
  const u = Math.min(W, H) / 720; // unit scale
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.roll * 0.92);
  const bob = Math.sin(t * 9) * 1.6 * u;
  ctx.translate(0, bob);
  // Tailplane + fin
  ctx.fillStyle = '#c94f43';
  poly([{ x: -86 * u, y: 34 * u }, { x: 86 * u, y: 34 * u }, { x: 66 * u, y: 52 * u }, { x: -66 * u, y: 52 * u }], '#c94f43');
  poly([{ x: -7 * u, y: 40 * u }, { x: 0, y: -34 * u }, { x: 9 * u, y: 40 * u }], '#a83e35');
  ctx.fillStyle = '#ffe3a1';
  ctx.beginPath(); ctx.arc(0, -30 * u, 4.5 * u, 0, TAU); ctx.fill();
  // Main wing with cream tips and a lantern stripe
  const wing = [{ x: -218 * u, y: 6 * u }, { x: -58 * u, y: -16 * u }, { x: 58 * u, y: -16 * u },
                { x: 218 * u, y: 6 * u }, { x: 206 * u, y: 30 * u }, { x: -206 * u, y: 30 * u }];
  poly(wing, '#e8e0cc');
  poly([{ x: -218 * u, y: 6 * u }, { x: -196 * u, y: 1 * u }, { x: -190 * u, y: 29 * u }, { x: -238 * u, y: 30 * u }], '#c94f43');
  poly([{ x: 218 * u, y: 6 * u }, { x: 196 * u, y: 1 * u }, { x: 190 * u, y: 29 * u }, { x: 238 * u, y: 30 * u }], '#c94f43');
  ctx.fillStyle = 'rgba(90,74,60,0.55)';
  ctx.fillRect(-150 * u, 12 * u, 300 * u, 3.4 * u);
  // Fuselage
  const body = ctx.createLinearGradient(-34 * u, 0, 34 * u, 0);
  body.addColorStop(0, '#b9ac92'); body.addColorStop(0.5, '#f4ecd8'); body.addColorStop(1, '#a99a80');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 16 * u, 35 * u, 62 * u, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#c94f43';
  ctx.beginPath(); ctx.ellipse(0, 58 * u, 30 * u, 20 * u, 0, 0, Math.PI); ctx.fill();
  // Canopy glass catching the sunset
  const glass = ctx.createLinearGradient(0, -52 * u, 0, 6 * u);
  glass.addColorStop(0, '#ffd9a0'); glass.addColorStop(0.55, '#7d86b8'); glass.addColorStop(1, '#3d466e');
  ctx.fillStyle = glass;
  ctx.beginPath(); ctx.ellipse(0, -22 * u, 21 * u, 34 * u, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(60,50,44,0.7)'; ctx.lineWidth = 2.4 * u;
  ctx.beginPath(); ctx.ellipse(0, -22 * u, 21 * u, 34 * u, 0, 0, TAU); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-21 * u, -22 * u); ctx.lineTo(21 * u, -22 * u); ctx.stroke();
  // Parcel slung under the belly while the hold is full
  if (parcelsLeft > 0 && mode === 'fly') {
    ctx.fillStyle = '#b5814e'; ctx.fillRect(-15 * u, 66 * u, 30 * u, 22 * u);
    ctx.strokeStyle = '#7d5836'; ctx.lineWidth = 2 * u; ctx.strokeRect(-15 * u, 66 * u, 30 * u, 22 * u);
    ctx.beginPath(); ctx.moveTo(-15 * u, 77 * u); ctx.lineTo(15 * u, 77 * u); ctx.stroke();
  }
  // Gear comes down when slow and low
  const agl = plane.y - terrainHeight(plane.x, plane.z);
  if (agl < 190 && plane.speed < 86) {
    ctx.strokeStyle = '#4a4238'; ctx.lineWidth = 5 * u;
    for (const s of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(s * 26 * u, 52 * u); ctx.lineTo(s * 44 * u, 92 * u); ctx.stroke();
      ctx.fillStyle = '#2c2c30';
      ctx.beginPath(); ctx.ellipse(s * 46 * u, 98 * u, 9 * u, 14 * u, 0, 0, TAU); ctx.fill();
    }
  }
  // Navigation lights: red left, green right, strobing white tail
  const blink = (t % 1.1) < 0.12;
  ctx.fillStyle = '#ff5a4e'; ctx.beginPath(); ctx.arc(-216 * u, 16 * u, 5.5 * u, 0, TAU); ctx.fill();
  ctx.fillStyle = '#5ee88a'; ctx.beginPath(); ctx.arc(216 * u, 16 * u, 5.5 * u, 0, TAU); ctx.fill();
  if (blink) { ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 76 * u, 6 * u, 0, TAU); ctx.fill(); }
  ctx.restore();
}

// Cockpit: lit gauges over a dusk dashboard, yoke following your hands.
function gauge(x, y, r, frac, label, value, color = '#ffd98a') {
  ctx.fillStyle = '#20263c';
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.65)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = 'rgba(240,232,210,0.75)'; ctx.lineWidth = i % 5 ? 1.2 : 2.4;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
    ctx.lineTo(x + Math.cos(a) * r * 0.93, y + Math.sin(a) * r * 0.93);
    ctx.stroke();
  }
  const na = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
  ctx.strokeStyle = color; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(na) * r * 0.78, y + Math.sin(na) * r * 0.78); ctx.stroke();
  ctx.fillStyle = '#f4ecd8'; ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(244,236,216,0.85)';
  ctx.font = `600 ${Math.max(10, r * 0.24)}px system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.fillText(label, x, y + r * 0.52);
  ctx.fillStyle = '#ffd98a';
  ctx.font = `700 ${Math.max(12, r * 0.34)}px system-ui, sans-serif`;
  ctx.fillText(value, x, y + r * 0.82);
}
function drawCockpit(t) {
  const dashY = H * 0.74;
  // Nose + spinning prop arc ahead
  ctx.fillStyle = '#e8e0cc';
  ctx.beginPath(); ctx.ellipse(W / 2, dashY + 6, W * 0.085, H * 0.075, 0, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#c94f43';
  ctx.beginPath(); ctx.ellipse(W / 2, dashY + 6, W * 0.085, H * 0.03, 0, Math.PI, 0); ctx.fill();
  ctx.strokeStyle = 'rgba(230,225,210,0.28)'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.arc(W / 2, dashY - H * 0.02, H * 0.19, t * 22 % TAU, (t * 22 % TAU) + 2.1); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, dashY - H * 0.02, H * 0.19, (t * 22 % TAU) + Math.PI, (t * 22 % TAU) + Math.PI + 2.1); ctx.stroke();
  // Windshield frame
  ctx.strokeStyle = 'rgba(32,34,48,0.92)'; ctx.lineWidth = Math.max(10, W * 0.014);
  ctx.beginPath();
  ctx.moveTo(W * 0.04, H); ctx.lineTo(W * 0.16, dashY - H * 0.34); ctx.lineTo(W * 0.84, dashY - H * 0.34); ctx.lineTo(W * 0.96, H);
  ctx.stroke();
  ctx.beginPath(); ctx.moveTo(W / 2, dashY - H * 0.34); ctx.lineTo(W / 2, dashY - H * 0.1); ctx.stroke();
  // Dashboard
  const g = ctx.createLinearGradient(0, dashY, 0, H);
  g.addColorStop(0, '#39405c'); g.addColorStop(1, '#1d2236');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, H); ctx.lineTo(0, dashY + H * 0.05);
  ctx.quadraticCurveTo(W / 2, dashY - H * 0.055, W, dashY + H * 0.05);
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, dashY + H * 0.05);
  ctx.quadraticCurveTo(W / 2, dashY - H * 0.055, W, dashY + H * 0.05);
  ctx.stroke();
  const knots = Math.round(plane.speed * 1.42);
  const feet = Math.round(Math.max(0, plane.y - terrainHeight(plane.x, plane.z)) * 3.28);
  const r = Math.min(W, H) * 0.085, gy = dashY + H * 0.115;
  gauge(W * 0.30, gy, r, knots / 175, 'KNOTS', String(knots));
  gauge(W * 0.415, gy, r, feet / 3000, 'ALT FT', String(feet));
  gauge(W * 0.585, gy, r, (plane.vy + 22) / 44, 'VERT', (plane.vy >= 0 ? '+' : '') + Math.round(plane.vy * 3.28 * 60 / 100) * 100, '#9ad6ff');
  gauge(W * 0.70, gy, r, plane.throttle, 'THROTTLE', Math.round(plane.throttle * 100) + '%', '#ffb45e');
  // Artificial horizon in the middle
  const hx = W / 2, hy = gy, hr = r * 1.08;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.clip();
  ctx.translate(hx, hy); ctx.rotate(-plane.roll);
  ctx.fillStyle = '#7d86b8'; ctx.fillRect(-hr * 1.6, -hr * 1.6 + plane.pitch * hr * 1.7, hr * 3.2, hr * 1.6);
  ctx.fillStyle = '#8a6a4a'; ctx.fillRect(-hr * 1.6, plane.pitch * hr * 1.7, hr * 3.2, hr * 1.6);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,217,138,0.8)'; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(hx, hy, hr, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#ffd98a'; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(hx - hr * 0.62, hy); ctx.lineTo(hx - hr * 0.2, hy); ctx.lineTo(hx, hy + hr * 0.16);
  ctx.lineTo(hx + hr * 0.2, hy); ctx.lineTo(hx + hr * 0.62, hy);
  ctx.stroke();
  // Yoke
  ctx.save();
  ctx.translate(W / 2, H * 0.965); ctx.rotate(plane.roll * 0.8);
  ctx.strokeStyle = '#141824'; ctx.lineWidth = Math.max(9, W * 0.011); ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-W * 0.085, 0); ctx.quadraticCurveTo(-W * 0.05, -H * 0.045, 0, -H * 0.03);
  ctx.quadraticCurveTo(W * 0.05, -H * 0.045, W * 0.085, 0);
  ctx.stroke();
  ctx.restore();
}

// -------------------------------------------------------------------- HUD --
function panel(x, y, w, h, alpha = 0.52) {
  ctx.fillStyle = `rgba(18,22,40,${alpha})`;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.38)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.stroke();
}
function fmtTime(s) {
  const m = Math.floor(s / 60), ss = Math.floor(s % 60);
  return `${m}:${String(ss).padStart(2, '0')}`;
}
function headingDeg() { return ((plane.heading * 180 / Math.PI) % 360 + 360) % 360; }
function drawHUD(t) {
  const knots = Math.round(plane.speed * 1.42);
  const feet = Math.round(Math.max(0, plane.y - terrainHeight(plane.x, plane.z)) * 3.28);
  const hdg = Math.round(headingDeg());
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';

  // Compass tape across the top
  const tapeW = Math.min(520, W * 0.52), tx = W / 2 - tapeW / 2;
  panel(tx, 14, tapeW, 44, 0.5);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(tx + 4, 16, tapeW - 8, 40, 9); ctx.clip();
  const pxPerDeg = tapeW / 110;
  for (let raw = Math.floor((hdg - 60) / 5) * 5; raw <= hdg + 60; raw += 5) {
    const deg = ((raw % 360) + 360) % 360;
    const x = W / 2 + (raw - hdg) * pxPerDeg;
    const major = deg % 30 === 0;
    ctx.strokeStyle = major ? '#ffd98a' : 'rgba(240,232,210,0.55)';
    ctx.lineWidth = major ? 2.2 : 1.2;
    ctx.beginPath(); ctx.moveTo(x, 34); ctx.lineTo(x, major ? 44 : 40); ctx.stroke();
    if (major) {
      const label = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[deg] || String(deg / 10).padStart(2, '0');
      ctx.fillStyle = label.length === 1 ? '#ffd98a' : 'rgba(244,236,216,0.85)';
      ctx.font = '700 14px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText(label, x, 30);
    }
  }
  // Objective bug on the tape
  const target = currentTarget();
  if (target) {
    const bearing = Math.atan2(target.x - plane.x, target.z - plane.z) * 180 / Math.PI;
    let rel = ((bearing - hdg + 540) % 360) - 180;
    rel = clamp(rel, -52, 52);
    const bx = W / 2 + rel * pxPerDeg;
    ctx.fillStyle = '#ffb45e';
    ctx.beginPath();
    ctx.moveTo(bx, 57); ctx.lineTo(bx - 7, 48); ctx.lineTo(bx + 7, 48);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(18,22,40,0.92)';
  ctx.beginPath(); ctx.roundRect(W / 2 - 34, 8, 68, 24, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(255,205,130,0.7)'; ctx.lineWidth = 1.4;
  ctx.beginPath(); ctx.roundRect(W / 2 - 34, 8, 68, 24, 7); ctx.stroke();
  ctx.fillStyle = '#fff3d6'; ctx.font = '800 15px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText(`${String(hdg).padStart(3, '0')}°`, W / 2, 25);
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.moveTo(W / 2, 40); ctx.lineTo(W / 2 - 6, 32); ctx.lineTo(W / 2 + 6, 32); ctx.closePath(); ctx.fill();

  // Left: speed / altitude / vertical speed
  panel(16, 74, 168, 118);
  ctx.textAlign = 'left';
  const rows = [
    ['SPEED', `${knots} kt`], ['ALTITUDE', `${feet} ft`],
    ['VERTICAL', `${plane.vy >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(plane.vy * 197))} fpm`],
  ];
  rows.forEach(([label, value], i) => {
    const y = 104 + i * 36;
    ctx.fillStyle = 'rgba(244,236,216,0.66)'; ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText(label, 30, y - 13);
    ctx.fillStyle = '#fff3d6'; ctx.font = '800 21px system-ui, sans-serif';
    ctx.fillText(value, 30, y + 9);
  });
  if (plane.stall && mode === 'fly') {
    ctx.fillStyle = (t % 0.7) < 0.42 ? '#ff6a55' : 'rgba(255,106,85,0.35)';
    ctx.font = '900 19px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('STALL — NOSE DOWN', W / 2, H * 0.3);
  }

  // Right: objective card
  if (target && mode !== 'title') {
    const dist = Math.hypot(target.x - plane.x, target.z - plane.z);
    panel(W - 252, 74, 236, 118);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(244,236,216,0.66)'; ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText(`OBJECTIVE ${Math.min(objective + 1, COURSE.length)} / ${COURSE.length}`, W - 236, 98);
    ctx.fillStyle = '#fff3d6'; ctx.font = '800 18px system-ui, sans-serif';
    ctx.fillText(target.label, W - 236, 124);
    ctx.fillStyle = '#ffd98a'; ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText(dist > 1000 ? `${(dist / 1000).toFixed(1)} km ahead` : `${Math.round(dist)} m ahead`, W - 236, 150);
    ctx.fillStyle = 'rgba(244,236,216,0.8)'; ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(target.kind === 'drop' ? 'Space drops the parcel' :
      target.kind === 'land' ? 'Slow, aligned, gentle' : 'Fly through the hoop', W - 236, 174);
  }

  // Bottom-left: score, time, parcels, throttle
  panel(16, H - 104, 300, 88);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff3d6'; ctx.font = '800 20px system-ui, sans-serif';
  ctx.fillText(`Score ${score}`, 30, H - 72);
  ctx.fillStyle = 'rgba(244,236,216,0.85)'; ctx.font = '700 14px system-ui, sans-serif';
  ctx.fillText(`Time ${fmtTime(elapsed)}    Parcels in hold: ${parcelsLeft}`, 30, H - 48);
  ctx.fillStyle = 'rgba(244,236,216,0.25)';
  ctx.beginPath(); ctx.roundRect(30, H - 38, 220, 10, 5); ctx.fill();
  ctx.fillStyle = '#ffb45e';
  ctx.beginPath(); ctx.roundRect(30, H - 38, 220 * plane.throttle, 10, 5); ctx.fill();
  ctx.fillStyle = 'rgba(244,236,216,0.75)'; ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(`THROTTLE ${Math.round(plane.throttle * 100)}%`, 258, H - 29);

  drawMinimap(target);
  // Centre message toast
  if (messageT > 0 && message) {
    ctx.font = '800 21px system-ui, sans-serif';
    const w = ctx.measureText(message).width + 44;
    panel(W / 2 - w / 2, H * 0.16, w, 46, 0.62);
    ctx.fillStyle = '#ffe9bd'; ctx.textAlign = 'center';
    ctx.fillText(message, W / 2, H * 0.16 + 30);
  }
  // Off-screen objective arrow at the screen edge
  if (target && mode === 'fly') {
    const p = project(target.x, target.y, target.z);
    const bearing = Math.atan2(target.x - plane.x, target.z - plane.z);
    const rel = angWrap(bearing - plane.heading);
    if (!p || Math.abs(rel) > 0.62) {
      const ax = W / 2 + Math.sin(clamp(rel, -1.25, 1.25)) * W * 0.4;
      const ay = H * 0.42 - Math.cos(clamp(rel, -1.25, 1.25)) * H * 0.1;
      ctx.save(); ctx.translate(ax, ay); ctx.rotate(clamp(rel, -1.4, 1.4));
      ctx.fillStyle = '#ffb45e';
      ctx.beginPath();
      ctx.moveTo(0, -20); ctx.lineTo(13, 12); ctx.lineTo(0, 5); ctx.lineTo(-13, 12);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
}
function drawMinimap(target) {
  const mw = 148, mh = 196, mx = W - mw - 16, my = H - mh - 16;
  panel(mx, my, mw, mh, 0.55);
  const toMap = (x, z) => [mx + ((x + 1900) / 3800) * mw, my + mh - ((z + 700) / 10800) * mh];
  // Coastline
  ctx.strokeStyle = 'rgba(140,190,235,0.8)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let z = -700; z <= 10100; z += 300) {
    const [px, py] = toMap(shoreline(z), z);
    z === -700 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.stroke();
  // Route dots
  for (const o of COURSE) {
    let pt = null;
    if (o.kind === 'ring') pt = RINGS[o.i];
    else if (o.kind === 'drop') pt = DROPS[o.i];
    else pt = RUNWAY;
    const [px, py] = toMap(pt.x, pt.z);
    ctx.fillStyle = o.kind === 'land' ? '#9ad6ff' : o.kind === 'drop' ? '#ffd98a' : 'rgba(255,180,94,0.85)';
    ctx.beginPath(); ctx.arc(px, py, o.kind === 'land' ? 4.4 : 3.4, 0, TAU); ctx.fill();
  }
  if (target) {
    const [px, py] = toMap(target.x, target.z);
    ctx.strokeStyle = '#ffe9bd'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(px, py, 8 + Math.sin(performance.now() / 240) * 2, 0, TAU); ctx.stroke();
  }
  const [px, py] = toMap(plane.x, plane.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(plane.heading);
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(244,236,216,0.75)'; ctx.font = '700 10px system-ui, sans-serif';
  ctx.textAlign = 'left'; ctx.fillText('DUSK COAST', mx + 10, my + 16);
}

// --------------------------------------------------------------- overlays --
function centrePanel(w, h) {
  panel(W / 2 - w / 2, H / 2 - h / 2, w, h, mode === 'title' ? 0.7 : 0.8);
  return [W / 2, H / 2 - h / 2];
}
function drawTitle() {
  const [cx, top] = centrePanel(Math.min(660, W * 0.92), 430);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd98a'; ctx.font = '700 15px system-ui, sans-serif';
  ctx.fillText('✦  THE EVENING MAIL RUN  ✦', cx, top + 52);
  ctx.fillStyle = '#fff3d6'; ctx.font = '900 58px Georgia, serif';
  ctx.fillText('Lantern Post', cx, top + 116);
  ctx.fillStyle = '#ffb45e'; ctx.font = 'italic 700 21px Georgia, serif';
  ctx.fillText('Dusk Courier', cx, top + 150);
  ctx.fillStyle = 'rgba(244,236,216,0.92)'; ctx.font = '600 16.5px system-ui, sans-serif';
  const lines = [
    'Eight lantern rings, three villages waiting on parcels,',
    'and one runway lit for your return. Beat the dark.',
    '',
    'W A S D / arrows — climb, dive, bank      R / F — throttle',
    'Space — drop parcel      C — cockpit      P — pause      M — sound',
    'Hold the mouse off-centre to steer · wheel sets throttle',
  ];
  lines.forEach((line, i) => ctx.fillText(line, cx, top + 196 + i * 27));
  const pulse = 0.72 + 0.28 * Math.sin(performance.now() / 380);
  ctx.fillStyle = `rgba(255,217,138,${pulse})`; ctx.font = '900 21px system-ui, sans-serif';
  ctx.fillText('Press Enter or click to take off', cx, top + 392);
  if (best > 0) {
    ctx.fillStyle = 'rgba(244,236,216,0.7)'; ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText(`Best score ${best}`, cx, top + 418);
  }
}
function drawEnd() {
  const won = mode === 'done';
  const [cx, top] = centrePanel(Math.min(600, W * 0.92), 340);
  ctx.textAlign = 'center';
  ctx.fillStyle = won ? '#ffd98a' : '#ff9a7a'; ctx.font = '900 44px Georgia, serif';
  ctx.fillText(won ? 'Home before dark' : 'The run ends here', cx, top + 78);
  ctx.fillStyle = 'rgba(244,236,216,0.94)'; ctx.font = '600 18px system-ui, sans-serif';
  ctx.fillText(won ? landGrade + ' — every parcel delivered.' : crashReason, cx, top + 122);
  ctx.fillStyle = '#fff3d6'; ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillText(`Score ${score}    Time ${fmtTime(elapsed)}`, cx, top + 176);
  ctx.fillStyle = 'rgba(244,236,216,0.8)'; ctx.font = '600 15.5px system-ui, sans-serif';
  ctx.fillText(won
    ? 'Centre the rings and grease the landing to climb higher.'
    : `You reached objective ${Math.min(objective + 1, COURSE.length)} of ${COURSE.length}. The coast will wait for another evening.`,
    cx, top + 214);
  if (best > 0) ctx.fillText(`Best score ${best}`, cx, top + 244);
  const pulse = 0.72 + 0.28 * Math.sin(performance.now() / 380);
  ctx.fillStyle = `rgba(255,217,138,${pulse})`; ctx.font = '900 20px system-ui, sans-serif';
  ctx.fillText('Press Enter or click to fly again', cx, top + 300);
}
function drawPause() {
  const [cx, top] = centrePanel(420, 210);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff3d6'; ctx.font = '900 36px Georgia, serif';
  ctx.fillText('Holding pattern', cx, top + 80);
  ctx.fillStyle = 'rgba(244,236,216,0.9)'; ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillText('P or Esc to resume · Enter restarts from the title', cx, top + 126);
  ctx.fillText('W A S D steer · R / F throttle · Space drops', cx, top + 156);
}

// ------------------------------------------------------------------- loop --
let lastMs = performance.now(), simT = 0;
const shotMode = new URLSearchParams(location.search).get('shot');
function frame(nowMs) {
  requestAnimationFrame(frame);
  let dt = Math.min((nowMs - lastMs) / 1000, 0.05);
  lastMs = nowMs;
  if (shotMode) dt = 0; // screenshot presets hold a composed frame
  simT += dt;
  const t = shotMode ? shotTime : simT;
  update(dt, t);
  updateCamera();
  drawSky(t);
  drawTerrain();
  drawRunway(t);
  const o = COURSE[objective];
  RINGS.forEach((r, i) => {
    const done = COURSE.findIndex((c) => c.kind === 'ring' && c.i === i) < objective;
    if (!done && Math.hypot(r.x - plane.x, r.z - plane.z) < 2800) drawRing(r, !!(o && o.kind === 'ring' && o.i === i), done, t);
  });
  DROPS.forEach((d, i) => { if (Math.hypot(d.x - plane.x, d.z - plane.z) < 2800) drawDropTarget(d, !!(o && o.kind === 'drop' && o.i === i), t); });
  drawScenery(t);
  drawCloudsAndBirds(t);
  drawParcelsAndParticles();
  if (camMode === 'cockpit' && mode !== 'title') drawCockpit(t);
  else drawPlane(t);
  if (mode !== 'title') drawHUD(t);
  if (mode === 'title') drawTitle();
  else if (mode === 'pause') drawPause();
  else if (mode === 'crash' || mode === 'done') drawEnd();
}

// Screenshot presets: real states of the same simulation, posed for the
// cover and the store shots (?shot=cover|rings|drop|landing).
let shotTime = 14;
function poseShot(name) {
  if (name === 'cover') {
    mode = 'title'; resetPlane(-110, 265, 60, 0.06, 64); objective = 0; score = 0; elapsed = 0;
  } else if (name === 'rings') {
    mode = 'fly'; resetPlane(300, 242, 1080, 0.42, 74); plane.roll = 0.34; plane.pitch = 0.06;
    objective = 1; score = 380; elapsed = 74; parcelsLeft = 9;
    say('Through the ring', 99);
  } else if (name === 'drop') {
    mode = 'fly'; resetPlane(760, 375, 1980, 0.48, 66); plane.roll = -0.12; plane.pitch = -0.02;
    objective = 3; score = 1140; elapsed = 168; parcelsLeft = 8;
    parcels = [{ x: 945, y: 225, z: 2440, vx: 4, vz: 6, vy: -11, age: 2.2, landed: false, scored: false }];
    say('Parcel away — Emberwick below', 99);
  } else if (name === 'landing') {
    mode = 'fly'; camMode = 'cockpit';
    resetPlane(905, 150, 8060, 0.045, 52); plane.throttle = 0.34; plane.pitch = -0.05; plane.vy = -4;
    objective = 11; score = 2980; elapsed = 402; parcelsLeft = 4;
    say('Runway in sight — bring her home', 99);
  }
  messageT = Math.max(messageT, 99);
}
resetPlane(-110, 265, 60, 0.06, 64);
if (shotMode) poseShot(shotMode);
requestAnimationFrame(frame);
