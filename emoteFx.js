// Visual effects that play around the soldier during an emote: tears, confetti, flames, sparkles, rings ...
// Pure client-side decoration. It never touches gameplay, so nothing here is sent to the server.
//
//   const fx = createEmoteFx('dance');   // null only if THREE particles cannot be built
//   holder.add(fx.group);                // group is placed at the soldier's feet (local 0,0,0)
//   fx.update(k, dt);                    // every frame while the emote plays (k = seconds since the emote started)
//   fx.dispose();                        // when the emote ends
import * as THREE from 'three';
import { parsePassEmote, themeOf } from '/shared/pass.js';

const TAU = Math.PI * 2;
const R = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const RAINBOW = ['#ff4d4d', '#ff9933', '#ffe14d', '#4dff6a', '#4dd2ff', '#6a5cff', '#e04dff'];

// ---------- spawn helpers: each fills o = { x, y, z, vx, vy, vz } for one new particle ----------
const around = (o, rad, y, vy, spread = 0) => { const a = R(0, TAU), r = R(rad * 0.4, rad); o.x = Math.cos(a) * r; o.z = Math.sin(a) * r; o.y = y; o.vx = R(-spread, spread); o.vz = R(-spread, spread); o.vy = vy; };
const outward = (o, rad, y, speed, vy = 0) => { const a = R(0, TAU); o.x = Math.cos(a) * rad; o.z = Math.sin(a) * rad; o.y = y; o.vx = Math.cos(a) * speed; o.vz = Math.sin(a) * speed; o.vy = vy; };

// ---------- presets ----------
// n: particle count, size, life: [min, max] seconds, colors, gravity (+ falls / - rises), swirl (rad/s around the body),
// spawn(o): where a new particle starts, ring: { color, period, radius } expanding ring on the floor.
const PRESETS = {
  lol: { n: 36, size: 0.16, life: [0.9, 1.5], colors: ['#ffe14d', '#ffb02e', '#fff6a0'], gravity: -0.4, spawn: (o) => { around(o, 0.35, 1.8, R(0.8, 1.6), 0.5); } },
  cry: { n: 44, size: 0.1, life: [0.9, 1.3], colors: ['#4dd2ff', '#9be7ff', '#2b8cff'], gravity: 4, spawn: (o) => { o.x = pick([-0.11, 0.11]); o.y = 1.62; o.z = 0.14; o.vx = o.x * 2; o.vy = R(0.1, 0.5); o.vz = R(0, 0.3); } },
  flag: { n: 60, size: 0.14, life: [1.8, 2.6], colors: ['#ff9933', '#ffffff', '#138808'], gravity: -0.1, swirl: 2.2, spawn: (o) => { around(o, 0.95, 0.1, R(0.7, 1.1)); } },
  dance: { n: 60, size: 0.15, life: [1.3, 2.0], colors: RAINBOW, gravity: -0.1, swirl: 3, spawn: (o) => { around(o, 0.9, R(0.1, 0.6), R(0.6, 1.0)); }, ring: { color: '#ff4dd8', period: 1, radius: 1.3 } },
  pushup: { n: 36, size: 0.13, life: [0.5, 0.9], colors: ['#ff4d2e', '#ffb02e', '#d9c9a8'], gravity: 4, spawn: (o) => { around(o, 0.55, 0.08, R(0.5, 1.4), 0.7); }, ring: { color: '#ff4d2e', period: 0.65, radius: 1.1 } },
  backflip: { n: 40, size: 0.14, life: [0.6, 1.1], colors: ['#ffffff', '#7ee8ff', '#b8f3ff'], gravity: 0.5, spawn: (o) => { around(o, 0.55, R(0.3, 1.4), 0, 0.6); }, ring: { color: '#7ee8ff', period: 1.2, radius: 1.6 } },
  freestyle: { n: 70, size: 0.15, life: [1.0, 1.6], colors: RAINBOW, gravity: -0.2, swirl: 6, spawn: (o) => { around(o, 0.8, R(0.1, 0.5), R(1.0, 1.6)); }, ring: { color: '#ffe14d', period: 0.8, radius: 1.4 } },
  lvl100: { n: 64, size: 0.18, life: [1.1, 1.8], colors: ['#ffd23f', '#fff1a8', '#ffb000'], gravity: 4, spawn: (o) => { around(o, 0.3, 1.0, R(2.2, 4.2), 1.4); }, ring: { color: '#ffd23f', period: 1.2, radius: 1.7 } },
  r_namaste: { n: 40, size: 0.17, life: [2.4, 3.4], colors: ['#ffc2e1', '#ffffff', '#ff8fc4'], gravity: -0.05, swirl: 0.8, spawn: (o) => { around(o, 0.75, 0.2, R(0.3, 0.55)); }, ring: { color: '#ffc2e1', period: 2.2, radius: 1.2 } },
  r_booyah: { n: 80, size: 0.2, life: [0.7, 1.2], colors: ['#ff3b1a', '#ff9a1a', '#ffe14d'], gravity: -0.6, spawn: (o) => { around(o, 0.55, 0.05, R(1.4, 2.6), 0.25); }, ring: { color: '#ff6a1a', period: 0.9, radius: 1.4 } },
  r_dash: { n: 50, size: 0.12, life: [0.45, 0.8], colors: ['#7ee8ff', '#ffffff', '#31b6ff'], gravity: 0, spawn: (o) => { outward(o, 0.3, R(0.4, 1.6), R(3, 5)); }, ring: { color: '#31b6ff', period: 0.5, radius: 1.5 } },
  r_tornado: { n: 90, size: 0.15, life: [1.0, 1.5], colors: ['#ffffff', '#bfe9ff', '#7ec8ff'], gravity: -0.2, swirl: 8, spawn: (o) => { around(o, 0.9, 0.05, R(2, 3)); }, ring: { color: '#bfe9ff', period: 0.9, radius: 1.3 } },
  r_shimmy: { n: 50, size: 0.15, life: [0.6, 1.0], colors: ['#ff7ad9', '#ffd23f', '#ffffff'], gravity: 0, spawn: (o) => { around(o, 0.75, R(0.2, 2.0), R(-0.1, 0.4), 0.4); } },
  r_trophy: { n: 70, size: 0.15, life: [1.5, 2.2], colors: ['#ffd23f', '#fff1a8', '#ffffff', '#ff9933'], gravity: 2, spawn: (o) => { around(o, 1.2, R(2.6, 3.4), R(-0.5, 0.4), 0.3); }, ring: { color: '#ffd23f', period: 1.1, radius: 1.5 } },
  throne: { n: 60, size: 0.15, life: [1.6, 2.4], colors: ['#ffd23f', '#fff1a8', '#ff9933'], gravity: -0.1, swirl: 1, spawn: (o) => { around(o, 0.95, R(0.2, 1.2), R(0.4, 0.8)); }, ring: { color: '#ffd23f', period: 2, radius: 1.6 } },
};

// Elite Pass season emotes: shape by theme, colours from the season's two theme colours.
const PASS_FX = {
  tiranga: (c) => ({ colors: ['#ff9933', '#ffffff', '#138808'], swirl: 2.5, gravity: -0.1, life: [1.8, 2.6], spawn: (o) => around(o, 1, 0.1, R(0.8, 1.2)), ring: { color: '#ff9933', period: 1.5, radius: 1.5 } }),
  neon: (c) => ({ colors: [c[0], c[1], '#ffffff'], swirl: 7, gravity: -0.2, life: [0.9, 1.4], spawn: (o) => around(o, 0.9, R(0.1, 1.6), R(0.2, 0.6)), ring: { color: c[0], period: 0.75, radius: 1.5 } }),
  fire: (c) => ({ colors: [c[0], c[1], '#fff1a8'], gravity: -0.7, life: [0.7, 1.2], spawn: (o) => around(o, 0.6, 0.05, R(1.6, 2.8), 0.3), ring: { color: c[0], period: 0.7, radius: 1.6 } }),
  frost: (c) => ({ colors: [c[0], c[1], '#ffffff'], gravity: 0.6, swirl: 1.2, life: [1.6, 2.4], spawn: (o) => around(o, 1.2, R(2.2, 3), R(-0.5, -0.1)), ring: { color: c[0], period: 1.2, radius: 1.8 } }),
  sand: (c) => ({ colors: [c[0], c[1], '#f3dfa8'], gravity: -0.2, swirl: 6, life: [1, 1.6], spawn: (o) => around(o, 1.1, 0.05, R(0.8, 1.6)) }),
  cyber: (c) => ({ colors: [c[0], c[1], '#ffffff'], gravity: 0, life: [0.3, 0.7], spawn: (o) => around(o, 0.9, R(0.1, 2.0), 0, 1.2), ring: { color: c[0], period: 0.6, radius: 1.3 } }),
  leaf: (c) => ({ colors: [c[0], c[1], '#d9f99d'], gravity: 0.4, swirl: 1.5, life: [1.8, 2.6], spawn: (o) => around(o, 1.1, R(1.8, 2.8), R(-0.4, 0.2), 0.3), ring: { color: c[0], period: 1, radius: 1.5 } }),
  thunder: (c) => ({ colors: [c[0], c[1], '#ffffff'], gravity: 3, life: [0.4, 0.9], spawn: (o) => around(o, 0.5, R(0.1, 1.0), R(1.5, 3.5), 1.4), ring: { color: c[0], period: 1.6, radius: 2.0 } }),
  shadow: (c) => ({ colors: [c[0], '#6d28d9', '#c4b5fd'], gravity: -0.15, swirl: 8, life: [0.9, 1.5], spawn: (o) => around(o, 0.8, R(0.05, 0.8), R(0.5, 1.2)), ring: { color: c[0], period: 1, radius: 1.4 } }),
  gold: (c) => ({ colors: [c[0], '#fff1a8', '#ffffff'], swirl: 3, gravity: -0.25, life: [1.2, 2], spawn: (o) => around(o, 1, R(0.1, 1.8), R(0.5, 1.1)), ring: { color: c[0], period: 1.2, radius: 1.6 } }),
  toxic: (c) => ({ colors: [c[0], c[1], '#b6ff9e'], swirl: 1.5, gravity: -0.5, life: [1.2, 2], spawn: (o) => around(o, 0.9, 0.05, R(0.8, 1.5), 0.2), ring: { color: c[0], period: 0.9, radius: 1.5 } }),
  divine: (c) => ({ colors: ['#ffffff', c[0], '#fff3b0'], swirl: 1, gravity: 0.35, life: [2, 3], spawn: (o) => around(o, 1.3, R(2.2, 3.2), R(-0.3, 0)), ring: { color: c[0], period: 1.8, radius: 1.8 } }),
  pharaoh: (c) => ({ colors: [c[0], c[1], '#f3dfa8'], swirl: 5, gravity: -0.2, life: [1, 1.7], spawn: (o) => around(o, 1.1, 0.05, R(0.9, 1.7)), ring: { color: c[1], period: 1.1, radius: 1.6 } }),
  abyss: (c) => ({ colors: [c[0], '#0ea5e9', '#e0f7ff'], swirl: 6, gravity: -0.3, life: [1, 1.6], spawn: (o) => around(o, 1, 0.05, R(1, 1.9)), ring: { color: c[0], period: 0.9, radius: 1.7 } }),
  galaxy: (c) => ({ colors: [c[0], c[1], '#ffffff', '#fde68a'], gravity: -0.05, swirl: 2, life: [1.8, 2.8], spawn: (o) => around(o, 1.2, R(0.2, 2.2), R(0.1, 0.5)), ring: { color: c[0], period: 1.6, radius: 1.7 } }),
};

function presetFor(id) {
  const season = parsePassEmote(id);
  if (season) {
    const t = themeOf(season);
    return { n: 70, size: 0.17, ...PASS_FX[t.fx]([t.c1, t.c2]) };
  }
  return PRESETS[id] ?? { n: 30, size: 0.15, life: [1, 1.6], colors: ['#ffffff', '#ffd23f'], gravity: -0.2, spawn: (o) => around(o, 0.8, 0.5, R(0.5, 1)) };
}

let dotTexture = null;
function getDot() { // soft round sprite (shared by every effect); absent in headless tests
  if (dotTexture || typeof document === 'undefined') return dotTexture;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.45, 'rgba(255,255,255,0.8)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  dotTexture = new THREE.CanvasTexture(c);
  return dotTexture;
}

export function createEmoteFx(id) {
  const P = presetFor(id);
  const n = P.n;
  const group = new THREE.Group();
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const vel = new Float32Array(n * 3), age = new Float32Array(n), life = new Float32Array(n), base = new Float32Array(n * 3);
  const palette = P.colors.map((c) => new THREE.Color(c));
  const o = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 };

  const spawn = (i, delayed) => {
    P.spawn(o);
    pos[i * 3] = o.x; pos[i * 3 + 1] = o.y; pos[i * 3 + 2] = o.z;
    vel[i * 3] = o.vx; vel[i * 3 + 1] = o.vy; vel[i * 3 + 2] = o.vz;
    life[i] = R(P.life[0], P.life[1]);
    age[i] = delayed ? -R(0, life[i]) : 0; // first spawn is spread out so the effect does not appear as one blob
    const c = pick(palette); base[i * 3] = c.r; base[i * 3 + 1] = c.g; base[i * 3 + 2] = c.b;
  };
  for (let i = 0; i < n; i += 1) spawn(i, true);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.PointsMaterial({
    size: P.size * 3, map: getDot(), vertexColors: true, transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; points.renderOrder = 15;
  group.add(points);

  let ring = null;
  if (P.ring) {
    const rg = new THREE.RingGeometry(0.86, 1, 48);
    const rm = new THREE.MeshBasicMaterial({ color: P.ring.color, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
    ring = new THREE.Mesh(rg, rm);
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.04; ring.renderOrder = 14;
    group.add(ring);
  }

  const swirl = P.swirl ?? 0, g = P.gravity ?? 0;
  function update(k, dt) {
    dt = Math.min(Math.max(dt, 0), 0.05);
    const cs = Math.cos(swirl * dt), sn = Math.sin(swirl * dt);
    for (let i = 0; i < n; i += 1) {
      age[i] += dt;
      if (age[i] >= life[i]) spawn(i, false);
      const a = age[i];
      if (a < 0) { col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0; continue; } // not born yet
      const j = i * 3;
      vel[j + 1] -= g * dt;
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      if (swirl) { const x = pos[j], z = pos[j + 2]; pos[j] = x * cs - z * sn; pos[j + 2] = x * sn + z * cs; }
      if (pos[j + 1] < 0.02 && g > 0) { pos[j + 1] = 0.02; vel[j + 1] *= -0.3; } // bounce on the floor
      const t = a / life[i];
      const f = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85; // quick fade in, slow fade out
      col[j] = base[j] * f; col[j + 1] = base[j + 1] * f; col[j + 2] = base[j + 2] * f;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    if (ring) {
      const t = (k % P.ring.period) / P.ring.period;
      const s = 0.25 + t * P.ring.radius;
      ring.scale.set(s, s, 1);
      ring.material.opacity = (1 - t) * 0.85 * Math.min(1, k / 0.2);
    }
  }

  return {
    group, update,
    dispose() { geo.dispose(); mat.dispose(); if (ring) { ring.geometry.dispose(); ring.material.dispose(); } },
  };
}
