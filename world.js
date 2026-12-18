// Builds the 3D battlefield from the shared deterministic map (same data the server collides against).
import * as THREE from 'three';
import { getWorld, heightAt, riverX, WATER_Y, MAP_HALF } from '/shared/map.js';

const ENV = {
  day: {
    skyTop: '#3f86d8', skyBottom: '#cfe6ff', fog: '#cfe6ff', fogNear: 80, fogFar: 380, sun: '#fff1d6', sunI: 2.6, hemiSky: '#bfe0ff', hemiGround: '#6b5f4a', hemiI: 1.0, exposure: 1,
    low: '#5d7a3c', mid: '#7d8f4a', high: '#8a8a78', peak: '#d9dde0', water: '#2f7fb5', tree: ['#2f6b34', '#3c7f3d'], trunk: '#5a3d26', rock: '#8a8d90', road: '#7b7468', snow: false,
  },
  night: {
    skyTop: '#050a1c', skyBottom: '#14213f', fog: '#0f1830', fogNear: 40, fogFar: 230, sun: '#8fa8ff', sunI: 0.55, hemiSky: '#2a3a68', hemiGround: '#0d1018', hemiI: 0.6, exposure: 1.05,
    low: '#233322', mid: '#2c3a28', high: '#3a3d44', peak: '#7d8697', water: '#10304f', tree: ['#14301b', '#1a3d22'], trunk: '#2a1d12', rock: '#454a52', road: '#34322f', snow: false, stars: true,
  },
  snow: {
    skyTop: '#8fa7c2', skyBottom: '#e6edf5', fog: '#dde6ef', fogNear: 50, fogFar: 300, sun: '#f4f7ff', sunI: 2.0, hemiSky: '#e8f0ff', hemiGround: '#9aa7b8', hemiI: 1.2, exposure: 1.05,
    low: '#eef3f8', mid: '#e2eaf2', high: '#cfd8e2', peak: '#ffffff', water: '#9fc4dc', tree: ['#2b5a3e', '#356b4a'], trunk: '#4a3626', rock: '#9aa3ad', road: '#b9c2cc', snow: true,
  },
};

const MAT_COLORS = {
  wallWhite: '#e8e4da', wallBrick: '#a8573e', wallSand: '#cdb98d', wallBlue: '#5f86a6', roofRed: '#9b3b2e', roofGray: '#6b7078', roofBlue: '#3f5f82',
  window: '#9fd2ee', door: '#5a3b24', floor: '#8b8478', metal: '#5c636b', wood: '#7a5634', container1: '#b8482f', container2: '#2e6f8e', concrete: '#9a9a96', sand: '#d1b778', tree: '#3a6b36', rock: '#8a8d90',
  sandstone: '#c79a62', marble: '#efe8da', saffron: '#e0802a', rail: '#4b4f57', trainBlue: '#2c5f9e', trainRed: '#9a2e2a',
};
const SNOW_MAT = { roofRed: '#e9eef3', roofGray: '#dfe6ec', roofBlue: '#dfe6ec', floor: '#cfd6dd', concrete: '#c4cbd2', sand: '#e4e9ee', wood: '#8c6a48', sandstone: '#d9c7a8', marble: '#f4f1ea', saffron: '#e9b07a' };

const QUALITY = {
  low: { seg: 80, shadows: false, snow: 250, trees: 0.5, dpr: 0.8 },
  medium: { seg: 110, shadows: false, snow: 500, trees: 0.8, dpr: 1 },
  high: { seg: 150, shadows: true, snow: 1200, trees: 1, dpr: 1.4 },
};
export const qualityOf = (q) => QUALITY[q] ?? QUALITY.medium;

const col = (h) => new THREE.Color(h);

function flagTexture() {
  const c = document.createElement('canvas'); c.width = 96; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ff9933'; g.fillRect(0, 0, 96, 21);
  g.fillStyle = '#ffffff'; g.fillRect(0, 21, 96, 22);
  g.fillStyle = '#138808'; g.fillRect(0, 43, 96, 21);
  g.strokeStyle = '#000080'; g.lineWidth = 1.4; g.beginPath(); g.arc(48, 32, 8, 0, Math.PI * 2); g.stroke();
  for (let i = 0; i < 12; i += 1) { const a = (i / 12) * Math.PI * 2; g.beginPath(); g.moveTo(48, 32); g.lineTo(48 + Math.cos(a) * 8, 32 + Math.sin(a) * 8); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export function buildWorld(scene, envName, quality) {
  const env = ENV[envName] ?? ENV.day;
  let q = qualityOf(quality);
  // Low / Medium use the much cheaper Lambert shading (big FPS gain on phones); High keeps full PBR.
  const fancy = quality === 'high';
  const M = (params) => {
    if (fancy) return new THREE.MeshStandardMaterial(params);
    const { roughness, metalness, ...rest } = params; void roughness; void metalness;
    return new THREE.MeshLambertMaterial(rest);
  };
  const world = getWorld();
  const root = new THREE.Group();
  root.name = 'world';
  scene.add(root);
  const disposables = [];
  const track = (o) => { disposables.push(o); return o; };

  scene.background = col(env.skyBottom);
  scene.fog = new THREE.Fog(col(env.fog), env.fogNear, env.fogFar);

  // ---- sky dome ----
  const skyMat = track(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: col(env.skyTop) }, bottom: { value: col(env.skyBottom) } },
    vertexShader: 'varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float vY; void main(){ float k = smoothstep(-0.05, 0.7, vY); gl_FragColor = vec4(mix(bottom, top, k), 1.0); }',
  }));
  const sky = new THREE.Mesh(track(new THREE.SphereGeometry(700, 24, 14)), skyMat);
  sky.frustumCulled = false;
  root.add(sky);

  if (env.stars) {
    const n = 500; const p = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2; const e = Math.random() * 1.3 + 0.1;
      p[i * 3] = Math.cos(a) * Math.cos(e) * 650; p[i * 3 + 1] = Math.sin(e) * 650; p[i * 3 + 2] = Math.sin(a) * Math.cos(e) * 650;
    }
    const g = track(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const stars = new THREE.Points(g, track(new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false })));
    stars.frustumCulled = false; root.add(stars);
    const moon = new THREE.Mesh(track(new THREE.SphereGeometry(18, 16, 12)), track(new THREE.MeshBasicMaterial({ color: 0xf1f4ff, fog: false })));
    moon.position.set(-300, 380, -420); root.add(moon);
  }

  // ---- lights ----
  const hemi = new THREE.HemisphereLight(col(env.hemiSky), col(env.hemiGround), env.hemiI);
  const sun = new THREE.DirectionalLight(col(env.sun), env.sunI);
  sun.position.set(-60, 110, 50);
  sun.target = new THREE.Object3D();
  root.add(hemi, sun, sun.target);
  const setShadows = (on) => {
    sun.castShadow = on;
    if (on) {
      sun.shadow.mapSize.set(1024, 1024);
      const c = sun.shadow.camera; c.left = -45; c.right = 45; c.top = 45; c.bottom = -45; c.near = 10; c.far = 260;
      sun.shadow.bias = -0.0006;
    }
  };

  // ---- terrain ----
  const SIZE = MAP_HALF * 2 + 40;
  const geo = track(new THREE.PlaneGeometry(SIZE, SIZE, q.seg, q.seg));
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const cLow = col(env.low); const cMid = col(env.mid); const cHigh = col(env.high); const cPeak = col(env.peak);
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i); const z = pos.getZ(i);
    const h = heightAt(x, z);
    pos.setY(i, h);
    const n = (Math.sin(x * 0.21) * Math.cos(z * 0.17) + Math.sin(x * 0.05 + z * 0.07)) * 0.03;
    if (h < 0.3) tmp.copy(col(env.snow ? '#d8e2ea' : '#b9a67a'));
    else if (h < 7) tmp.copy(cLow).lerp(cMid, h / 7);
    else if (h < 24) tmp.copy(cMid).lerp(cHigh, (h - 7) / 17);
    else tmp.copy(cHigh).lerp(cPeak, Math.min(1, (h - 24) / 30));
    tmp.offsetHSL(0, 0, n);
    colors[i * 3] = tmp.r; colors[i * 3 + 1] = tmp.g; colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const terrain = new THREE.Mesh(geo, track(M({ vertexColors: true, roughness: 0.95, metalness: 0, flatShading: false })));
  terrain.receiveShadow = true;
  root.add(terrain);

  // ---- water (the river and low spots) ----
  const water = new THREE.Mesh(track(new THREE.PlaneGeometry(SIZE, SIZE)), track(M({
    color: col(env.water), roughness: env.snow ? 0.25 : 0.12, metalness: 0.1, transparent: true, opacity: env.snow ? 0.92 : 0.82,
  })));
  water.rotation.x = -Math.PI / 2; water.position.y = WATER_Y;
  root.add(water);

  // ---- buildings & structures: boxes grouped per material into instanced meshes ----
  const unit = track(new THREE.BoxGeometry(1, 1, 1));
  const byMat = new Map();
  for (const p of world.props) { if (!byMat.has(p.mat)) byMat.set(p.mat, []); byMat.get(p.mat).push(p); }
  const m4 = new THREE.Matrix4(); const sc = new THREE.Vector3(); const ps = new THREE.Vector3(); const qt = new THREE.Quaternion();
  for (const [mat, list] of byMat) {
    const hex = (env.snow && SNOW_MAT[mat]) || MAT_COLORS[mat] || '#999999';
    const m = track(M({
      color: col(hex), roughness: mat === 'metal' ? 0.5 : 0.9, metalness: mat === 'metal' ? 0.5 : 0,
      emissive: mat === 'window' && envName === 'night' ? col('#ffcf6b') : 0x000000, emissiveIntensity: mat === 'window' && envName === 'night' ? 0.9 : 0,
    }));
    const im = new THREE.InstancedMesh(unit, m, list.length);
    list.forEach((p, i) => {
      sc.set(p.x1 - p.x0, p.y1 - p.y0, p.z1 - p.z0);
      ps.set((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, (p.z0 + p.z1) / 2);
      m4.compose(ps, qt, sc); im.setMatrixAt(i, m4);
    });
    im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
    root.add(im);
  }
  // bridge decks (visual)
  for (const b of world.bridges) {
    const d = new THREE.Mesh(unit, track(M({ color: col('#6b5a45'), roughness: 0.9 })));
    d.scale.set(b.x1 - b.x0, 0.5, b.z1 - b.z0); d.position.set((b.x0 + b.x1) / 2, b.y - 0.25, (b.z0 + b.z1) / 2); d.receiveShadow = true; root.add(d);
  }

  // ---- trees ----
  const trunkGeo = track(new THREE.CylinderGeometry(0.18, 0.28, 2.4, 6)); trunkGeo.translate(0, 1.2, 0);
  const coneGeo = track(new THREE.ConeGeometry(1.6, 4.2, 7)); coneGeo.translate(0, 4.2, 0);
  const coneGeo2 = track(new THREE.ConeGeometry(1.2, 3.2, 7)); coneGeo2.translate(0, 6.0, 0);
  const ballGeo = track(new THREE.IcosahedronGeometry(1.9, 0)); ballGeo.translate(0, 4.0, 0);
  const keep = q.trees;
  const trees = world.trees.filter((_, i) => (i % 100) / 100 < keep);
  const pines = trees.filter((t) => t.type === 0); const round = trees.filter((t) => t.type !== 0);
  const trunkM = track(M({ color: col(env.trunk), roughness: 1 }));
  const leafM = track(M({ color: col(env.tree[0]), roughness: 0.9, flatShading: true }));
  const leafM2 = track(M({ color: col(env.tree[1]), roughness: 0.9, flatShading: true }));
  const snowCapM = track(M({ color: 0xf4f8fc, roughness: 1, flatShading: true }));
  const place = (im, list, i, t) => { ps.set(t.x, t.y - 0.1, t.z); qt.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (t.x * 7.3 + t.z * 3.1) % 6.28); sc.set(t.s, t.s, t.s); m4.compose(ps, qt, sc); im.setMatrixAt(i, m4); };
  const mk = (g, m, list) => { const im = new THREE.InstancedMesh(g, m, Math.max(1, list.length)); im.count = list.length; list.forEach((t, i) => place(im, list, i, t)); im.castShadow = true; im.frustumCulled = false; root.add(im); return im; };
  mk(trunkGeo, trunkM, trees);
  mk(coneGeo, leafM, pines); mk(coneGeo2, leafM2, pines);
  mk(ballGeo, leafM, round);
  if (env.snow) {
    const capG = track(new THREE.ConeGeometry(1.25, 1.4, 7)); capG.translate(0, 6.7, 0);
    mk(capG, snowCapM, pines);
  }

  // ---- rocks ----
  const rockG = track(new THREE.DodecahedronGeometry(1, 0));
  const rockM = track(M({ color: col(env.rock), roughness: 1, flatShading: true }));
  const rocks = new THREE.InstancedMesh(rockG, rockM, Math.max(1, world.rocks.length)); rocks.count = world.rocks.length;
  world.rocks.forEach((r, i) => { ps.set(r.x, r.y + r.s * 0.3, r.z); qt.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r.r); sc.set(r.s * 0.7, r.s * 0.6, r.s * 0.7); m4.compose(ps, qt, sc); rocks.setMatrixAt(i, m4); });
  rocks.castShadow = true; rocks.frustumCulled = false; root.add(rocks);

  // ---- roads (ribbons that follow the terrain) ----
  const verts = []; const idx = [];
  for (const road of world.roads) {
    const pts = [];
    for (let i = 0; i < road.length - 1; i += 1) {
      const [ax, az] = road[i]; const [bx, bz] = road[i + 1];
      const len = Math.hypot(bx - ax, bz - az); const steps = Math.ceil(len / 6);
      for (let s = 0; s < steps; s += 1) pts.push([ax + ((bx - ax) * s) / steps, az + ((bz - az) * s) / steps]);
    }
    pts.push(road[road.length - 1]);
    const base = verts.length / 3;
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[Math.max(0, i - 1)]; const b = pts[Math.min(pts.length - 1, i + 1)];
      let dx = b[0] - a[0]; let dz = b[1] - a[1]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      for (const side of [-1, 1]) {
        const x = pts[i][0] - dz * 2.6 * side; const z = pts[i][1] + dx * 2.6 * side;
        verts.push(x, Math.max(heightAt(x, z), -0.2) + 0.07, z);
      }
      if (i > 0) { const k = base + i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
  }
  const roadG = track(new THREE.BufferGeometry());
  roadG.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3)); roadG.setIndex(idx); roadG.computeVertexNormals();
  const roadM = new THREE.Mesh(roadG, track(M({ color: col(env.road), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
  roadM.receiveShadow = true; root.add(roadM);

  // ---- Indian flags on the poles ----
  const flagTex = flagTexture();
  const flagM = track(new THREE.MeshBasicMaterial({ map: flagTex, side: THREE.DoubleSide }));
  const flags = [];
  for (const f of world.flagPoles) {
    const m = new THREE.Mesh(track(new THREE.PlaneGeometry(2.4, 1.6, 6, 1)), flagM);
    m.position.set(f.x + 1.2, f.y - 0.9, f.z); root.add(m); flags.push(m);
  }

  // ---- snowfall / dust ----
  const snowN = env.snow ? q.snow : 0;
  const sp = new Float32Array(Math.max(3, snowN * 3));
  for (let i = 0; i < snowN; i += 1) { sp[i * 3] = (Math.random() - 0.5) * 70; sp[i * 3 + 1] = Math.random() * 40; sp[i * 3 + 2] = (Math.random() - 0.5) * 70; }
  const sg = track(new THREE.BufferGeometry()); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const snow = new THREE.Points(sg, track(new THREE.PointsMaterial({ color: 0xffffff, size: 0.22, transparent: true, opacity: 0.85, depthWrite: false })));
  snow.frustumCulled = false; snow.visible = snowN > 0; root.add(snow);

  setShadows(q.shadows);

  let time = 0;
  return {
    root, env, quality: q, dpr: q.dpr,
    update(dt, cam) {
      time += dt;
      sky.position.copy(cam.position);
      sun.position.set(cam.position.x - 60, cam.position.y + 110, cam.position.z + 50);
      sun.target.position.copy(cam.position);
      sun.target.updateMatrixWorld();
      if (snowN) {
        const a = sg.attributes.position;
        for (let i = 0; i < snowN; i += 1) {
          let y = a.getY(i) - dt * (2.4 + (i % 7) * 0.15);
          let x = a.getX(i) + Math.sin(time * 0.6 + i) * dt * 0.5 - dt * 0.8;
          let z = a.getZ(i);
          if (y < -2) y = 38;
          if (x < -35) x = 35; if (x > 35) x = -35; if (z < -35) z = 35; if (z > 35) z = -35;
          a.setXYZ(i, x, y, z);
        }
        a.needsUpdate = true;
        snow.position.set(cam.position.x, cam.position.y - 12, cam.position.z);
      }
      for (let i = 0; i < flags.length; i += 1) flags[i].rotation.y = Math.sin(time * 2 + i) * 0.18;
    },
    dispose() {
      scene.remove(root);
      for (const d of disposables) d.dispose?.();
      root.traverse((o) => { if (o.isInstancedMesh) o.dispose?.(); });
      flagTex.dispose();
    },
  };
}
export { riverX };
