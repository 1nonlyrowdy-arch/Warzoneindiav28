// 3D lobby stage: the soldier on a lit platform, environment presets (day / night / snow), drag-to-rotate.
import * as THREE from 'three';
import { posePremium } from '/shared/poses.js';
import { makeWukongParts, makeCheetahParts, emoteSprite, nameSprite } from './game/avatars.js';
import { createCharacter } from './character.js';
import { attachAnimatedCharacter } from './animatedCharacter.js';
import { createEmoteFx } from './game/emoteFx.js';

const ENVS = {
  day: {
    skyTop: '#4f9be8', skyBottom: '#cfe9ff', fog: '#cfe9ff', key: '#fff1d2', keyI: 2.8, hemiSky: '#bfe0ff', hemiGround: '#7a6a55', hemiI: 0.9,
    rim: '#ffb36b', rimI: 1.4, ring: '#ff9933', ground: '#6f7b55', mountain: '#52705f', platform: '#2b3036', exposure: 1.0, snow: 0, dust: '#fff2c9',
  },
  night: {
    skyTop: '#04060f', skyBottom: '#1a2a52', fog: '#0a1226', key: '#8fb2ff', keyI: 1.1, hemiSky: '#2a3d77', hemiGround: '#0a0d18', hemiI: 0.45,
    rim: '#22d3ee', rimI: 2.4, ring: '#22d3ee', ground: '#10151f', mountain: '#0c1426', platform: '#14181f', exposure: 0.95, snow: 0, dust: '#9bd7ff',
  },
  snow: {
    skyTop: '#8da6bd', skyBottom: '#f0f6fb', fog: '#dce8f2', key: '#eaf2ff', keyI: 2.2, hemiSky: '#e6f0fa', hemiGround: '#aab8c6', hemiI: 1.1,
    rim: '#9fd8ff', rimI: 1.6, ring: '#7dd3fc', ground: '#eef4f9', mountain: '#d7e3ee', platform: '#39424c', exposure: 1.05, snow: 1, dust: '#ffffff',
  },
};

const QUALITY = {
  low: { dpr: 1, shadows: false, shadowSize: 512, particles: 40, detail: 0 },
  medium: { dpr: 1.5, shadows: true, shadowSize: 1024, particles: 110, detail: 1 },
  high: { dpr: 2, shadows: true, shadowSize: 2048, particles: 220, detail: 1 },
};

const col = (hex) => new THREE.Color(hex);

function makeRingTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function createLobbyScene(canvas, { quality = 'medium', skinId, weaponId, env = 'day', onFps, onTap } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xcfe9ff, 9, 70);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);

  // ----- sky dome -----
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: col('#4f9be8') }, bottom: { value: col('#cfe9ff') } },
    vertexShader: 'varying float vY; void main(){ vY = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying float vY; void main(){ float k = smoothstep(-0.05, 0.75, vY); gl_FragColor = vec4(mix(bottom, top, k), 1.0); }',
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 16), skyMat);
  scene.add(sky);

  // ----- lights -----
  const hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 0.9);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffffff, 2.5);
  key.position.set(-3.2, 5.5, 4.2);
  key.target.position.set(0, 1, 0);
  key.shadow.camera.left = -3; key.shadow.camera.right = 3; key.shadow.camera.top = 3.5; key.shadow.camera.bottom = -1.5;
  key.shadow.camera.near = 1; key.shadow.camera.far = 18;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xffffff, 1.4);
  rim.position.set(3.5, 3.2, -4.5);
  scene.add(rim);
  const ringLight = new THREE.PointLight(0xff9933, 6, 6, 2);
  ringLight.position.set(0, 0.35, 0);
  scene.add(ringLight);

  // ----- platform -----
  const stage = new THREE.Group();
  scene.add(stage);
  const platformMat = new THREE.MeshStandardMaterial({ color: 0x2b3036, metalness: 0.7, roughness: 0.45, flatShading: true });
  const platform = new THREE.Mesh(new THREE.CylinderGeometry(1.45, 1.55, 0.14, 40), platformMat);
  platform.position.y = -0.07;
  platform.receiveShadow = true;
  stage.add(platform);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xff9933 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.46, 0.02, 8, 64), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.003;
  stage.add(ring);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.008, 6, 64), ringMat);
  ring2.rotation.x = Math.PI / 2;
  ring2.position.y = 0.003;
  stage.add(ring2);
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(4.2, 4.2),
    new THREE.MeshBasicMaterial({ map: makeRingTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xff9933 }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = 0.01;
  stage.add(glow);
  // ticks around the rim
  const tickMat = new THREE.MeshStandardMaterial({ color: 0x14171b, metalness: 0.6, roughness: 0.5 });
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    const tick = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.02, 0.22), tickMat);
    tick.position.set(Math.cos(a) * 1.22, 0.012, Math.sin(a) * 1.22);
    tick.rotation.y = -a + Math.PI / 2;
    stage.add(tick);
  }

  // ----- ground + backdrop -----
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x6f7b55, roughness: 1, metalness: 0, flatShading: true });
  const ground = new THREE.Mesh(new THREE.CircleGeometry(90, 48), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.16;
  ground.receiveShadow = true;
  scene.add(ground);

  const mountainMat = new THREE.MeshStandardMaterial({ color: 0x52705f, roughness: 1, flatShading: true });
  const mountains = new THREE.Group();
  const rng = (() => { let s = 7; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  for (let i = 0; i < 26; i += 1) {
    const a = (i / 26) * Math.PI * 2 + rng() * 0.2;
    const r = 52 + rng() * 22;
    const h = 10 + rng() * 22;
    const m = new THREE.Mesh(new THREE.ConeGeometry(7 + rng() * 9, h, 6 + Math.floor(rng() * 3)), mountainMat);
    m.position.set(Math.cos(a) * r, h / 2 - 0.2, Math.sin(a) * r);
    m.rotation.y = rng() * 6;
    mountains.add(m);
  }
  scene.add(mountains);

  // props behind the platform: crates, barrels, sandbags, a banner pole
  const props = new THREE.Group();
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x6b5233, roughness: 0.9, flatShading: true });
  const crateTrim = new THREE.MeshStandardMaterial({ color: 0x3b2c1a, roughness: 0.9, flatShading: true });
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x395a3b, roughness: 0.6, metalness: 0.4, flatShading: true });
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xb59f72, roughness: 1, flatShading: true });
  function crate(x, y, z, s, ry) {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), crateMat);
    g.add(b);
    for (const dy of [-0.5, 0.5]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(s * 1.02, s * 0.1, s * 1.02), crateTrim);
      t.position.y = dy * s * 0.9;
      g.add(t);
    }
    g.position.set(x, y + s / 2 - 0.16, z);
    g.rotation.y = ry;
    props.add(g);
  }
  crate(-4.2, 0, -5.2, 1.3, 0.3);
  crate(-3.0, 0, -5.8, 1.0, -0.2);
  crate(-3.5, 1.3, -5.4, 0.9, 0.5);
  crate(4.6, 0, -5.0, 1.2, -0.4);
  crate(5.9, 0, -4.2, 0.9, 0.2);
  for (const [x, z] of [[3.4, -5.6], [3.9, -5.0], [-5.6, -4.0]]) {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.95, 10), barrelMat);
    b.position.set(x, 0.32, z);
    props.add(b);
  }
  for (let row = 0; row < 3; row += 1) {
    for (let i = 0; i < 7 - row; i += 1) {
      const s = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.62, 3, 8), sandMat);
      s.rotation.z = Math.PI / 2;
      s.position.set(-3 + i * 0.95 + row * 0.45, -0.02 + row * 0.3, -6.8);
      props.add(s);
    }
  }
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 6, 6), new THREE.MeshStandardMaterial({ color: 0x9aa4ad, metalness: 0.8, roughness: 0.4 }));
  pole.position.set(6.8, 2.8, -6);
  props.add(pole);
  // tricolour-style banner (original abstract design: three horizontal bands)
  const bannerGroup = new THREE.Group();
  const bandColors = [0xff9933, 0xf4f1e8, 0x138808];
  bandColors.forEach((c, i) => {
    const band = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.42, 8, 1), new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 0.9 }));
    band.position.set(0.9, -i * 0.42, 0);
    bannerGroup.add(band);
  });
  bannerGroup.position.set(6.84, 5.5, -6);
  props.add(bannerGroup);
  scene.add(props);
  props.traverse((o) => { if (o.isMesh) o.castShadow = false; });

  // ----- particles (dust / embers / snow) -----
  const MAX_P = 260;
  const pPos = new Float32Array(MAX_P * 3);
  const pVel = new Float32Array(MAX_P * 3);
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ color: 0xfff2c9, size: 0.05, transparent: true, opacity: 0.8, depthWrite: false, sizeAttenuation: true });
  const points = new THREE.Points(pGeo, pMat);
  points.frustumCulled = false;
  scene.add(points);
  function resetParticle(i, initial) {
    pPos[i * 3] = (Math.random() - 0.5) * 16;
    pPos[i * 3 + 1] = initial ? Math.random() * 7 : 7 + Math.random();
    pPos[i * 3 + 2] = (Math.random() - 0.5) * 14 - 1;
    pVel[i * 3] = (Math.random() - 0.5) * 0.15;
    pVel[i * 3 + 1] = 0.05 + Math.random() * 0.1;
    pVel[i * 3 + 2] = (Math.random() - 0.5) * 0.15;
  }
  for (let i = 0; i < MAX_P; i += 1) resetParticle(i, true);

  // ----- character -----
  let q = QUALITY[quality] ?? QUALITY.medium;
  const character = createCharacter({ skinId, weaponId, detail: q.detail, hero: true });
  attachAnimatedCharacter(character, 'male'); // use the included male fighter in the main lobby
  scene.add(character.root);

  // ----- character type (Wukong parts) + emotes -----
  let wk = null;
  let emote = null;
  function setCharacterType(id) {
    if (wk) { character.root.remove(wk); wk = null; }
    if (id === 'wukong') { wk = makeWukongParts(); character.root.add(wk); }
    if (id === 'cheetah') { wk = makeCheetahParts(); character.root.add(wk); }
  }
  function endEmote(e) { // remove an emote's bubble and particle effect from the stage
    scene.remove(e.sprite); e.sprite.userData.dispose?.();
    if (e.fx) { scene.remove(e.fx.group); e.fx.dispose(); }
  }
  function playEmote(em, name) {
    if (emote) endEmote(emote);
    const sprite = emoteSprite(em, name);
    sprite.position.set(0, 2.65, 0); scene.add(sprite);
    const fx = createEmoteFx(em.id); if (fx) scene.add(fx.group);
    emote = { id: em.id, t0: time, until: time + em.duration, sprite, fx };
  }

  // ----- party mates: friends in your party stand next to you on the stage -----
  const mates = new Map(); // player id -> { char, wk, sprite, skin, weapon, character, baseYaw, off }
  const MATE_POS = { 1: [[1.15, -0.4]], 2: [[-1.15, -0.4], [1.15, -0.4]], 3: [[-1.15, -0.4], [1.15, -0.4], [-2.2, -1.1]] };
  function removeMate(m) {
    if (m.emote) { endEmote(m.emote); m.emote = null; }
    scene.remove(m.char.root); m.sprite.userData.dispose?.(); m.char.dispose();
  }
  function setMates(list) {
    const want = (list ?? []).slice(0, 3);
    const ids = new Set(want.map((m) => m.id));
    for (const [id, m] of mates) if (!ids.has(id)) { removeMate(m); mates.delete(id); }
    const pos = MATE_POS[want.length] ?? [];
    want.forEach((info, i) => {
      let m = mates.get(info.id);
      if (!m) {
        const char = createCharacter({ skinId: info.skin, weaponId: info.weapon || 'm1887', detail: q.detail });
        attachAnimatedCharacter(char, 'male');
        char.setShadows(q.shadows);
        const sprite = nameSprite(info.username, '#9be37a'); sprite.position.y = 2.2; char.root.add(sprite);
        m = { char, sprite, wk: null, skin: info.skin, weapon: info.weapon || 'm1887', character: 'fauji', baseYaw: 0, off: i * 0.7 };
        scene.add(char.root); mates.set(info.id, m);
      }
      if (info.skin && info.skin !== m.skin) { m.skin = info.skin; m.char.setSkin(info.skin); }
      if (info.weapon && info.weapon !== m.weapon) { m.weapon = info.weapon; m.char.setWeapon(info.weapon); }
      const ch = info.character || 'fauji';
      if (ch !== m.character) {
        if (m.wk) { m.char.root.remove(m.wk); m.wk = null; }
        if (ch === 'wukong') { m.wk = makeWukongParts(); m.char.root.add(m.wk); }
        if (ch === 'cheetah') { m.wk = makeCheetahParts(); m.char.root.add(m.wk); }
        m.character = ch;
      }
      const [x, z] = pos[i] ?? [0, -1];
      m.char.root.position.set(x, 0, z);
      m.pos = [x, z];
      m.baseYaw = x < 0 ? 0.32 : -0.32; // turn slightly towards the centre
    });
    resize();
  }

  // A party mate played an emote (sent by the server): show it on their soldier + a bubble above them.
  function playMateEmote(playerId, em) {
    const m = mates.get(playerId);
    if (!m || !em) return;
    if (m.emote) endEmote(m.emote);
    const sprite = emoteSprite(em, '');
    scene.add(sprite);
    const fx = createEmoteFx(em.id);
    if (fx) { fx.group.position.set(m.pos?.[0] ?? 0, 0, m.pos?.[1] ?? 0); scene.add(fx.group); }
    m.emote = { id: em.id, t0: time, until: time + em.duration, sprite, fx };
  }
  function emotePose(r, id, k, baseY) {
    if (id === 'lol') { r.position.y = Math.abs(Math.sin(k * 11)) * 0.07; r.rotation.z = Math.sin(k * 16) * 0.05; r.rotation.x = Math.sin(k * 11) * 0.08; }
    else if (id === 'cry') { r.rotation.x = 0.22 + Math.sin(k * 14) * 0.03; }
    else if (id === 'flag') { r.position.y = Math.sin(k * 3) * 0.015; }
    else posePremium(r, id, k, baseY);
  }

  // ----- environment blending -----
  const cur = {
    skyTop: col('#4f9be8'), skyBottom: col('#cfe9ff'), fog: col('#cfe9ff'), key: col('#fff1d2'), hemiSky: col('#bfe0ff'), hemiGround: col('#7a6a55'),
    rim: col('#ffb36b'), ring: col('#ff9933'), ground: col('#6f7b55'), mountain: col('#52705f'), platform: col('#2b3036'), dust: col('#fff2c9'),
    keyI: 2.8, hemiI: 0.9, rimI: 1.4, exposure: 1, snow: 0,
  };
  let target = ENVS[env] ?? ENVS.day;
  let currentEnv = env;
  function applyEnvNow(e) {
    target = ENVS[e] ?? ENVS.day;
    currentEnv = e;
    for (const k of ['skyTop', 'skyBottom', 'fog', 'key', 'hemiSky', 'hemiGround', 'rim', 'ring', 'ground', 'mountain', 'platform', 'dust']) cur[k].set(target[k]);
    for (const k of ['keyI', 'hemiI', 'rimI', 'exposure', 'snow']) cur[k] = target[k];
    applyEnvToScene();
  }
  function applyEnvToScene() {
    skyMat.uniforms.top.value.copy(cur.skyTop);
    skyMat.uniforms.bottom.value.copy(cur.skyBottom);
    scene.fog.color.copy(cur.fog);
    key.color.copy(cur.key); key.intensity = cur.keyI;
    hemi.color.copy(cur.hemiSky); hemi.groundColor.copy(cur.hemiGround); hemi.intensity = cur.hemiI;
    rim.color.copy(cur.rim); rim.intensity = cur.rimI;
    ringMat.color.copy(cur.ring); glow.material.color.copy(cur.ring); ringLight.color.copy(cur.ring);
    groundMat.color.copy(cur.ground);
    mountainMat.color.copy(cur.mountain);
    platformMat.color.copy(cur.platform);
    pMat.color.copy(cur.dust);
    renderer.toneMappingExposure = cur.exposure;
  }
  function stepEnv(dt) {
    const k = Math.min(1, dt * 3);
    for (const name of ['skyTop', 'skyBottom', 'fog', 'key', 'hemiSky', 'hemiGround', 'rim', 'ring', 'ground', 'mountain', 'platform', 'dust']) {
      cur[name].lerp(col(target[name]), k);
    }
    for (const name of ['keyI', 'hemiI', 'rimI', 'exposure', 'snow']) cur[name] += (target[name] - cur[name]) * k;
    applyEnvToScene();
  }
  applyEnvNow(env);

  // ----- quality -----
  let activeParticles = q.particles;
  function setQuality(name) {
    q = QUALITY[name] ?? QUALITY.medium;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.dpr));
    renderer.shadowMap.enabled = q.shadows;
    key.castShadow = q.shadows;
    if (q.shadows) {
      key.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
    character.setShadows(q.shadows);
    for (const m of mates.values()) m.char.setShadows(q.shadows);
    platform.receiveShadow = q.shadows;
    ground.receiveShadow = q.shadows;
    activeParticles = q.particles;
    pGeo.setDrawRange(0, activeParticles);
    // materials need recompiling when shadows toggle
    scene.traverse((o) => { if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.needsUpdate = true; }); } });
    resize();
  }

  // ----- sizing -----
  const viewShift = { x: 0, y: 0 };
  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the full character in frame on both wide and narrow screens
    const needH = 2.55;
    const fovRad = (camera.fov * Math.PI) / 180;
    const distV = needH / 2 / Math.tan(fovRad / 2);
    const needW = mates.size >= 3 ? 5.6 : mates.size === 2 ? 4.4 : mates.size === 1 ? 4.0 : 3.1;
    const distH = needW / 2 / (Math.tan(fovRad / 2) * camera.aspect);
    const dist = Math.max(distV, distH);
    camera.position.set(0, 1.28, dist);
    camera.lookAt(0, 0.98, 0);
    camera.updateProjectionMatrix();
    // a full-screen panel (Elite Pass / Emotes) covers part of the screen: slide the stage into the free area
    if (viewShift.x || viewShift.y) camera.setViewOffset(w, h, -w * viewShift.x, h * viewShift.y, w, h); else camera.clearViewOffset();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 250));

  // ----- drag to rotate -----
  const rot = { yaw: -0.35, vel: 0, dragging: false, lastX: 0, idle: 0 };
  character.root.rotation.y = rot.yaw;
  let allowDrag = true;
  let tapDown = null;
  const onDown = (e) => {
    tapDown = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (!allowDrag) return;
    rot.dragging = true; rot.lastX = e.clientX; rot.vel = 0; rot.idle = 0;
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    if (!rot.dragging) return;
    const dx = e.clientX - rot.lastX;
    rot.lastX = e.clientX;
    rot.yaw += dx * 0.011;
    rot.vel = dx * 0.011 * 60;
    rot.idle = 0;
  };
  const onUp = (e) => {
    rot.dragging = false; canvas.releasePointerCapture?.(e.pointerId);
    if (e.type === 'pointerup' && tapDown && Math.hypot(e.clientX - tapDown.x, e.clientY - tapDown.y) < 10 && performance.now() - tapDown.t < 400) onTap?.();
    tapDown = null;
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  // ----- context loss -----
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); running = false; });
  canvas.addEventListener('webglcontextrestored', () => { setQuality(currentQuality); if (wantRun) start(); });

  // ----- loop -----
  let running = false;
  let wantRun = false;
  let raf = 0;
  let last = 0;
  let time = 0;
  let fpsFrames = 0;
  let fpsT = 0;
  let currentQuality = quality;

  function frame(now) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    time += dt;

    // rotation: inertia after drag, then slow auto-rotate
    if (!rot.dragging) {
      rot.yaw += rot.vel * dt;
      rot.vel *= Math.pow(0.04, dt);
      rot.idle += dt;
      if (rot.idle > 2.5 && Math.abs(rot.vel) < 0.05) rot.yaw += dt * 0.35;
    }
    character.root.rotation.y = rot.yaw;
    character.root.position.set(0, 0, 0); character.root.rotation.x = 0; character.root.rotation.z = 0;
    if (emote) {
      const k = time - emote.t0;
      if (time > emote.until) { endEmote(emote); emote = null; }
      else {
        const r = character.root;
        if (emote.id === 'lol') { r.position.y = Math.abs(Math.sin(k * 11)) * 0.07; r.rotation.z = Math.sin(k * 16) * 0.05; r.rotation.x = Math.sin(k * 11) * 0.08; }
        else if (emote.id === 'cry') { r.rotation.x = 0.22 + Math.sin(k * 14) * 0.03; }
        else if (emote.id === 'flag') { r.position.y = Math.sin(k * 3) * 0.015; }
        else posePremium(r, emote.id, k, 0);
        emote.sprite.position.y = 2.65 + Math.sin(k * 4) * 0.04;
        emote.fx?.update(k, dt);
      }
    }
    let mi = 0;
    for (const m of mates.values()) {
      m.char.root.rotation.y = m.baseYaw + Math.sin(time * 0.6 + mi) * 0.05;
      if (m.emote) {
        const r = m.char.root; const [bx, bz] = m.pos ?? [0, 0]; const k = time - m.emote.t0;
        r.rotation.x = 0; r.rotation.z = 0; r.position.set(0, 0, 0);
        if (time > m.emote.until) { endEmote(m.emote); m.emote = null; }
        else { emotePose(r, m.emote.id, k, 0); m.emote.sprite.position.set(bx, 2.65 + Math.sin(k * 4) * 0.04, bz); m.emote.fx?.update(k, dt); }
        r.position.x += bx; r.position.z += bz;
      }
      m.char.update(dt, time + m.off);
      if (m.wk) m.wk.userData.tail.rotation.z = Math.sin(time * 3 + mi) * 0.25;
      mi += 1;
    }
    character.update(dt, time);
    if (wk) wk.userData.tail.rotation.z = Math.sin(time * 3) * 0.25;
    stepEnv(dt);

    ring.rotation.z += dt * 0.15;
    ring2.rotation.z -= dt * 0.3;
    glow.material.opacity = 0.75 + Math.sin(time * 2) * 0.15;
    ringLight.intensity = 5 + Math.sin(time * 2) * 1.2;
    bannerGroup.children.forEach((b, i) => {
      const p = b.geometry.attributes.position;
      for (let v = 0; v < p.count; v += 1) {
        const x = p.getX(v) + 0.9;
        p.setZ(v, Math.sin(time * 3 + x * 2.4 + i * 0.4) * 0.06 * x);
      }
      p.needsUpdate = true;
    });

    // particles
    const snowy = cur.snow;
    pMat.size = 0.05 + snowy * 0.03;
    for (let i = 0; i < activeParticles; i += 1) {
      const j = i * 3;
      if (snowy > 0.5) {
        pPos[j] += (Math.sin(time * 0.7 + i) * 0.25) * dt;
        pPos[j + 1] -= (0.7 + (i % 5) * 0.12) * dt;
      } else {
        pPos[j] += pVel[j] * dt;
        pPos[j + 1] += pVel[j + 1] * dt;
        pPos[j + 2] += pVel[j + 2] * dt;
      }
      if (pPos[j + 1] < -0.1 || pPos[j + 1] > 8) {
        resetParticle(i, false);
        pPos[j + 1] = snowy > 0.5 ? 7 + Math.random() : -0.05;
      }
    }
    pGeo.attributes.position.needsUpdate = true;

    renderer.render(scene, camera);

    fpsFrames += 1;
    fpsT += dt;
    if (fpsT >= 1) {
      onFps?.(Math.round(fpsFrames / fpsT));
      fpsFrames = 0; fpsT = 0;
    }
  }

  function start() {
    wantRun = true;
    if (running) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    wantRun = false;
    running = false;
    cancelAnimationFrame(raf);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { running = false; cancelAnimationFrame(raf); } else if (wantRun) { running = false; start(); }
  });

  setQuality(quality);

  return {
    start,
    stop,
    setQuality(name) { currentQuality = name; setQuality(name); },
    setEnvironment(name) { target = ENVS[name] ?? ENVS.day; currentEnv = name; },
    setSkin: (id) => character.setSkin(id),
    setViewShift(x = 0, y = 0) { viewShift.x = x; viewShift.y = y; resize(); },
    setWeapon: (id) => character.setWeapon(id),
    setDragEnabled(v) { allowDrag = v; },
    setCharacter: setCharacterType,
    setMates,
    playEmote,
    playMateEmote,
    get environment() { return currentEnv; },
    character,
  };
}
