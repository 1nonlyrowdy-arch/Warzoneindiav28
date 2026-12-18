// Procedural 3D soldier with a skeleton-like joint hierarchy, two-bone arm IK (hands grip the weapon),
// idle / walk / run animation. Original low-poly design, no external assets.
// Facing: +Z. Origin: between the feet on the ground.
import * as THREE from 'three';
import { SKINS } from '/shared/config.js';
import { WEAPONS } from '/shared/weapons.js';
import { buildWeaponModel } from './weaponModels.js';
import { onWeaponGlbsReady } from './weaponGlb.js';

const SKIN_MAP = new Map(SKINS.map((s) => [s.id, s]));

const HIP_Y = 0.93;
const THIGH = 0.43;
const SHIN = 0.43;
const UPPER = 0.31;
const FORE = 0.29;
const SHOULDER = { x: 0.225, y: 0.47 };

const DOWN = new THREE.Vector3(0, -1, 0);
const _v = new THREE.Vector3();

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (x) => x * x * (3 - 2 * x);

/** Two-bone IK in the parent (spine) space. Rotates `upper` and `fore` so the hand reaches `target`. */
function solveArm(upper, fore, shoulder, target, pole) {
  const d = _v.copy(target).sub(shoulder);
  let dist = d.length();
  const maxReach = UPPER + FORE - 0.002;
  const minReach = Math.abs(UPPER - FORE) + 0.01;
  dist = clamp(dist, minReach, maxReach);
  const dir = d.normalize().clone();
  const x = (dist * dist + UPPER * UPPER - FORE * FORE) / (2 * dist);
  const h = Math.sqrt(Math.max(0, UPPER * UPPER - x * x));
  const poleN = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (poleN.lengthSq() < 1e-6) poleN.set(0, -1, 0);
  poleN.normalize();
  const elbow = shoulder.clone().addScaledVector(dir, x).addScaledVector(poleN, h);
  const hand = shoulder.clone().addScaledVector(dir, dist);

  const uDir = elbow.clone().sub(shoulder).normalize();
  const qU = new THREE.Quaternion().setFromUnitVectors(DOWN, uDir);
  upper.quaternion.copy(qU);
  const fDir = hand.clone().sub(elbow).normalize().applyQuaternion(qU.clone().invert());
  fore.quaternion.setFromUnitVectors(DOWN, fDir);
}

function limb(radius, length, material, seg) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.001, length - radius * 2), 3, seg), material);
  m.position.y = -length / 2;
  return m;
}

export function createCharacter({ skinId = 'jungle_commando', weaponId = 'ar5_garuda', detail = 1, hero = false } = {}) {
  const seg = detail >= 1 ? 8 : 6;
  const root = new THREE.Group();
  root.name = 'character';

  const M = {
    outfit: new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05, flatShading: true }),
    outfit2: new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.05, flatShading: true }),
    vest: new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.1, flatShading: true }),
    helmet: new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.25, flatShading: true }),
    accent: new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.3, flatShading: true, emissiveIntensity: 0.35 }),
    pant: new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }),
    pant2: new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true }),
    hood: new THREE.MeshStandardMaterial({ roughness: 0.6, flatShading: true }),
    trim: new THREE.MeshStandardMaterial({ roughness: 0.4, emissiveIntensity: 0.6 }),
    mask: new THREE.MeshStandardMaterial({ color: 0x0c0c0e, roughness: 0.8 }),
    sole: new THREE.MeshStandardMaterial({ roughness: 0.4, emissiveIntensity: 0.8 }),
    skin: new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0.0 }),
    boots: new THREE.MeshStandardMaterial({ color: 0x1a1512, roughness: 0.8, metalness: 0.1, flatShading: true }),
    gloves: new THREE.MeshStandardMaterial({ color: 0x15171a, roughness: 0.7, metalness: 0.1, flatShading: true }),
    dark: new THREE.MeshStandardMaterial({ color: 0x101214, roughness: 0.5, metalness: 0.4 }),
    eye: new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.3 }),
  };

  // ---------- hips + legs ----------
  const hips = new THREE.Group();
  hips.position.y = HIP_Y;
  root.add(hips);
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.21), M.outfit2);
  pelvis.material = M.pant2;
  pelvis.position.y = 0.02;
  hips.add(pelvis);

  const soles = [];
  function makeLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.1, -0.02, 0);
    hip.add(limb(0.078, THIGH, M.pant, seg));
    const knee = new THREE.Group();
    knee.position.y = -THIGH;
    hip.add(knee);
    knee.add(limb(0.066, SHIN, M.pant2, seg));
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.05), M.vest);
    pad.position.set(0, 0.02, 0.06);
    knee.add(pad);
    const foot = new THREE.Group();
    foot.position.y = -SHIN;
    knee.add(foot);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.1, 0.27), M.boots);
    boot.position.set(0, 0.0, 0.05);
    foot.add(boot);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.08, 0.1, seg), M.boots);
    cuff.position.set(0, 0.08, 0);
    foot.add(cuff);
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.03, 0.285), M.sole);
    sole.position.set(0, -0.05, 0.05);
    foot.add(sole);
    soles.push(sole);
    hips.add(hip);
    return { hip, knee, foot };
  }
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // ---------- spine / torso ----------
  const spine = new THREE.Group();
  spine.position.y = 0.09;
  hips.add(spine);

  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.44, 0.21), M.outfit);
  chest.position.y = 0.27;
  spine.add(chest);
  const vest = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.34, 0.25), M.vest);
  vest.position.y = 0.31;
  spine.add(vest);
  for (const sx of [-0.1, 0.1]) {
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.09, 0.05), M.vest);
    pouch.position.set(sx, 0.2, 0.15);
    spine.add(pouch);
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.27), M.accent);
    strap.position.set(sx * 1.45, 0.52, 0);
    spine.add(strap);
  }
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.39, 0.05, 0.23), M.dark);
  belt.position.y = 0.05;
  spine.add(belt);
  const pack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.15), M.vest);
  pack.position.set(0, 0.33, -0.2);
  spine.add(pack);
  const packTop = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.13), M.outfit2);
  packTop.position.set(0, 0.55, -0.2);
  spine.add(packTop);
  const packStripe = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.03, 0.155), M.accent);
  packStripe.position.set(0, 0.38, -0.2);
  spine.add(packStripe);

  // ---------- neck + head ----------
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.08, seg), M.skin);
  neck.position.y = 0.52;
  spine.add(neck);
  const head = new THREE.Group();
  head.position.y = 0.64;
  spine.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.108, seg + 4, seg + 2), M.skin);
  skull.scale.set(0.95, 1.12, 1.0);
  head.add(skull);
  for (const sx of [-0.04, 0.04]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 5), M.eye);
    eye.position.set(sx, 0.015, 0.098);
    head.add(eye);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, 0.01), M.eye);
    brow.position.set(sx, 0.045, 0.1);
    head.add(brow);
  }
  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.025), M.skin);
  nose.position.set(0, -0.012, 0.108);
  head.add(nose);

  const mask = new THREE.Mesh(new THREE.CylinderGeometry(0.113, 0.085, 0.085, 10), M.mask);
  mask.position.set(0, -0.06, 0.008);
  head.add(mask);

  let headgear = null;
  const ears = []; // bunny ears, wiggle in update()
  let bundleOn = false;
  let intro = -1; // entry animation time, -1 = not playing

  // bundle aura: glowing rings + sparks. Shown in the lobby AND in-match (teammates + enemies), fewer sparks in-match
  const aura = new THREE.Group();
  const auraMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false });
  const rings = [0.55, 0.42].map((r) => {
    const o = new THREE.Mesh(new THREE.TorusGeometry(r, 0.012, 6, 40, Math.PI * 1.6), auraMat);
    o.rotation.x = Math.PI / 2;
    aura.add(o);
    return o;
  });
  const sparkGeo = new THREE.OctahedronGeometry(0.025);
  const sparks = Array.from({ length: hero ? 22 : detail >= 1 ? 10 : 4 }, () => { const o = new THREE.Mesh(sparkGeo, auraMat); aura.add(o); return o; });
  aura.visible = false;
  root.add(aura);
  // wings (Golden Reaper, Divine Angel): a fan of feathers on the back that flaps slowly
  const wings = new THREE.Group();
  const wingMat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.5, transparent: true, opacity: 0.92 });
  const wingSides = [-1, 1].map((side) => {
    const w = new THREE.Group();
    w.position.set(side * 0.1, 0.4, -0.15);
    for (let i = 0; i < 5; i += 1) {
      const len = 0.78 - i * 0.1;
      const pivot = new THREE.Group();
      pivot.rotation.z = side * (0.95 - i * 0.3);
      const f = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.014), wingMat);
      f.position.x = side * len / 2;
      pivot.add(f); w.add(pivot);
    }
    wings.add(w);
    return { w, side };
  });
  wings.visible = false;
  spine.add(wings);
  let fxOn = true; // match code hides the aura while the player is down / dead / prone
  function buildHeadgear(kind) {
    if (headgear) { head.remove(headgear); headgear.traverse((o) => o.geometry?.dispose()); }
    headgear = new THREE.Group();
    ears.length = 0;
    const mesh = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); headgear.add(o); return o; };
    if (kind === 'bunny') {
      mesh(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), M.hood, 0, 0.025, -0.005);
      mesh(new THREE.BoxGeometry(0.25, 0.19, 0.07), M.hood, 0, -0.02, -0.095);
      for (const sx of [-1, 1]) {
        const ear = mesh(new THREE.SphereGeometry(0.045, 8, 8), M.hood, sx * 0.085, 0.27, -0.02);
        ear.scale.set(0.9, 3.2, 0.5); ear.rotation.z = -sx * 0.3;
        const inner = mesh(new THREE.SphereGeometry(0.025, 8, 8), M.trim, sx * 0.085, 0.27, 0.002);
        inner.scale.set(0.9, 4, 0.3); inner.rotation.z = -sx * 0.3;
        ears.push({ o: ear, sx }, { o: inner, sx });
      }
    } else if (kind === 'ninja') {
      for (let i = 0; i < 7; i += 1) {
        const spike = mesh(new THREE.ConeGeometry(0.045, 0.12, 5), M.hood, (i - 3) * 0.033, 0.13 - Math.abs(i - 3) * 0.012, -0.01);
        spike.rotation.z = -(i - 3) * 0.28;
      }
      mesh(new THREE.CylinderGeometry(0.114, 0.114, 0.04, 12), M.trim, 0, 0.065, 0);
      for (const [y, a] of [[0.07, -1.25], [0.03, -1.85]]) mesh(new THREE.BoxGeometry(0.03, 0.18, 0.008), M.trim, 0.17, y, -0.08).rotation.z = a;
    } else if (kind === 'helmet') {
      const shell = new THREE.Mesh(new THREE.SphereGeometry(0.13, seg + 4, seg, 0, Math.PI * 2, 0, Math.PI * 0.55), M.helmet);
      shell.scale.set(1.0, 1.0, 1.08);
      shell.position.y = 0.02;
      headgear.add(shell);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.01, 5, seg + 8), M.dark);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.012;
      rim.scale.set(1, 1.08, 1);
      headgear.add(rim);
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.015, 0.26), M.accent);
      band.position.y = 0.147;
      headgear.add(band);
      const goggle = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.045, 0.04), M.dark);
      goggle.position.set(0, 0.066, 0.115);
      goggle.rotation.x = -0.4;
      headgear.add(goggle);
    } else if (kind === 'cap') {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.118, seg + 2, seg, 0, Math.PI * 2, 0, Math.PI * 0.5), M.helmet);
      dome.position.y = 0.02;
      dome.scale.set(1, 1, 1.05);
      headgear.add(dome);
      const brim = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.012, 0.09), M.helmet);
      brim.position.set(0, 0.035, 0.14);
      brim.rotation.x = 0.12;
      headgear.add(brim);
      const logo = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.035, 0.01), M.accent);
      logo.position.set(0, 0.085, 0.125);
      logo.rotation.x = -0.35;
      headgear.add(logo);
    } else {
      // beanie
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.119, seg + 2, seg, 0, Math.PI * 2, 0, Math.PI * 0.56), M.helmet);
      dome.position.y = 0.015;
      dome.scale.set(1, 1.05, 1.04);
      headgear.add(dome);
      const fold = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.016, 5, seg + 8), M.accent);
      fold.rotation.x = Math.PI / 2;
      fold.position.y = 0.035;
      headgear.add(fold);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), M.accent);
      pom.position.y = 0.155;
      headgear.add(pom);
    }
    head.add(headgear);
  }

  // ---------- arms ----------
  function makeArm(side) {
    const upper = new THREE.Group();
    upper.position.set(side * SHOULDER.x, SHOULDER.y, 0);
    upper.add(limb(0.058, UPPER, M.outfit, seg));
    const pad = new THREE.Mesh(new THREE.SphereGeometry(0.075, seg, 6), M.vest);
    pad.scale.set(1, 0.8, 1);
    upper.add(pad);
    const fore = new THREE.Group();
    fore.position.y = -UPPER;
    upper.add(fore);
    fore.add(limb(0.05, FORE, M.outfit2, seg));
    const glove = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.1, 0.1), M.gloves);
    glove.position.y = -FORE;
    fore.add(glove);
    spine.add(upper);
    return { upper, fore };
  }
  const armL = makeArm(-1);
  const armR = makeArm(1);

  // ---------- weapon ----------
  const weaponHolder = new THREE.Group(); // positioned in spine space
  spine.add(weaponHolder);
  let weapon = null;
  const shoulderL = new THREE.Vector3(-SHOULDER.x, SHOULDER.y, 0);
  const shoulderR = new THREE.Vector3(SHOULDER.x, SHOULDER.y, 0);
  const poleL = new THREE.Vector3(-0.6, -1, -0.35);
  const poleR = new THREE.Vector3(0.6, -1, -0.35);

  let weaponId_ = null;
  function setWeapon(id) {
    weaponId_ = id;
    if (weapon) { weaponHolder.remove(weapon.group); weapon.group.traverse((o) => o.geometry?.dispose()); }
    weapon = buildWeaponModel(WEAPONS[id] ? id : 'ar5_garuda');
    weaponHolder.add(weapon.group);
    return weapon;
  }

  // ---------- throne (sit emote): chair prop that appears while root.userData.sit is set ----------
  const throneMats = [
    new THREE.MeshStandardMaterial({ color: 0xe0a526, roughness: 0.35, metalness: 0.7, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x7a0f1c, roughness: 0.8, flatShading: true }),
    new THREE.MeshStandardMaterial({ color: 0x2a1b14, roughness: 0.7, flatShading: true }),
  ];
  const throne = new THREE.Group();
  {
    const [gold, red, wood] = throneMats;
    const add = (g, m, x, y, z) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); throne.add(o); return o; };
    add(new THREE.BoxGeometry(0.66, 0.3, 0.58), wood, 0, 0.17, -0.02); // base
    add(new THREE.BoxGeometry(0.58, 0.07, 0.5), red, 0, 0.36, 0); // cushion
    add(new THREE.BoxGeometry(0.66, 1.3, 0.1), red, 0, 0.95, -0.31); // back
    add(new THREE.BoxGeometry(0.74, 0.1, 0.14), gold, 0, 1.62, -0.31); // crest
    add(new THREE.BoxGeometry(0.1, 1.35, 0.14), gold, -0.35, 0.95, -0.31); add(new THREE.BoxGeometry(0.1, 1.35, 0.14), gold, 0.35, 0.95, -0.31); // back posts
    for (const sx of [-1, 1]) {
      add(new THREE.BoxGeometry(0.1, 0.1, 0.52), gold, sx * 0.39, 0.62, -0.02); // armrest
      add(new THREE.BoxGeometry(0.08, 0.3, 0.08), gold, sx * 0.39, 0.46, 0.2); // arm support
      add(new THREE.SphereGeometry(0.07, 8, 6), gold, sx * 0.35, 1.7, -0.31); // finial
    }
    add(new THREE.ConeGeometry(0.09, 0.22, 4), gold, 0, 1.75, -0.31); // crown tip
  }
  throne.visible = false;
  root.add(throne);

  function setSkin(id) {
    const def = SKINS.find((x) => !x.bundle);
    const ids = String(id).startsWith('mix:') ? String(id).slice(4).split(',') : [id, id, id, id, id];
    const [h, m, s, p, f] = ids.map((i) => SKIN_MAP.get(i) ?? def);
    M.outfit.color.set(s.outfit);
    M.outfit2.color.set(s.outfit2);
    M.vest.color.set(s.vest);
    M.accent.color.set(s.accent);
    M.accent.emissive.set(s.accent);
    M.pant.color.set(p.outfit);
    M.pant2.color.set(p.bundle ? p.outfit : p.outfit2);
    M.helmet.color.set(h.helmet);
    M.hood.color.set(h.helmet);
    M.trim.color.set(h.accent);
    M.trim.emissive.set(h.accent);
    M.skin.color.set(s.skinTone);
    mask.visible = !!m.bundle;
    M.boots.color.set(f.bundle ? f.outfit2 : 0x1a1512);
    M.sole.color.set(f.accent);
    M.sole.emissive.set(f.accent);
    soles.forEach((o) => { o.visible = !!f.bundle; });
    buildHeadgear(h.headgear);
    bundleOn = ids.some((i) => SKIN_MAP.get(i)?.bundle);
    const wc = ids.map((i) => SKIN_MAP.get(i)?.wings).find(Boolean);
    wings.visible = !!wc;
    if (wc) { wingMat.color.set(wc); wingMat.emissive.set(wc); }
    aura.visible = bundleOn && fxOn;
    auraMat.color.set(s.accent);
    intro = bundleOn ? 0 : -1;
  }

  setSkin(skinId);
  setWeapon(weaponId);
  const offGlb = onWeaponGlbsReady(() => setWeapon(weaponId_)); // GLB guns finished loading after this soldier was built

  // ---------- animation ----------
  const anim = {
    gloo: 0,
    sit: 0,
    state: 'idle', // 'idle' | 'walk' | 'run'
    blend: 0, // 0 = idle, 1 = moving
    runBlend: 0,
    phase: 0,
    nextGesture: 4 + Math.random() * 3,
    gestureT: -1,
    lookTarget: 0,
    look: 0,
    nextLook: 2,
  };

  const IDLE_HOLD = {
    pos: new THREE.Vector3(0.13, 0.3, 0.16),
    rotX: 0.32,
    rotY: -0.14,
  };
  const _tmpR = new THREE.Vector3();
  const _tmpL = new THREE.Vector3();

  function update(dt, t) {
    const moving = anim.state !== 'idle' ? 1 : 0;
    anim.blend += (moving - anim.blend) * Math.min(1, dt * 8);
    anim.runBlend += ((anim.state === 'run' ? 1 : 0) - anim.runBlend) * Math.min(1, dt * 6);

    const speed = 1.6 + anim.runBlend * 1.1; // strides per second
    anim.phase += dt * speed * Math.PI * 2 * anim.blend;
    const ph = anim.phase;
    const amp = 0.42 + anim.runBlend * 0.38;
    const kneeAmp = 0.7 + anim.runBlend * 0.7;
    const b = anim.blend;

    // legs
    const idleShift = Math.sin(t * 0.35) * 0.03 * (1 - b);
    for (const [leg, off] of [[legL, 0], [legR, Math.PI]]) {
      const p = ph + off;
      const swing = Math.sin(p);
      leg.hip.rotation.x = swing * amp * b + (off ? 0.02 : -0.01) + idleShift * (off ? 1 : -1);
      leg.knee.rotation.x = (Math.max(0, -Math.cos(p)) * kneeAmp + 0.04) * b + 0.03 * (1 - b);
      leg.foot.rotation.x = -leg.knee.rotation.x * 0.45 + swing * 0.25 * b;
    }

    // sit emote: posePremium() sets root.userData.sit each frame; legs fold, hips drop onto the throne seat
    const sitTarget = root.userData.sit ? 1 : 0; root.userData.sit = 0;
    anim.sit += (sitTarget - anim.sit) * Math.min(1, dt * 9);
    if (anim.sit < 0.002) anim.sit = 0;
    const sk = anim.sit;
    if (sk > 0) {
      for (const leg of [legL, legR]) {
        leg.hip.rotation.x += (-1.5 - leg.hip.rotation.x) * sk;
        leg.knee.rotation.x += (1.5 - leg.knee.rotation.x) * sk;
        leg.foot.rotation.x += (0 - leg.foot.rotation.x) * sk;
      }
    }
    throne.visible = sk > 0.01;
    throne.scale.setScalar(0.3 + 0.7 * sk);

    // body bob / lean
    const bob = Math.abs(Math.cos(ph)) * (0.025 + anim.runBlend * 0.025) * b;
    const breathe = Math.sin(t * 1.7) * 0.006 * (1 - b);
    hips.position.y = (HIP_Y - 0.02 * b + bob + breathe) * (1 - sk) + (SHIN + 0.12 + breathe) * sk;
    hips.position.x = Math.sin(t * 0.35) * 0.012 * (1 - b);
    hips.rotation.y = Math.sin(ph) * 0.08 * b;
    spine.rotation.x = 0.02 + anim.runBlend * 0.12 + Math.sin(t * 1.7) * 0.012 * (1 - b);
    spine.rotation.y = -Math.sin(ph) * 0.1 * b + Math.sin(t * 0.5) * 0.02 * (1 - b);

    // occasional look-around + weapon check (idle only)
    anim.nextLook -= dt;
    if (anim.nextLook <= 0) {
      anim.lookTarget = (Math.random() - 0.5) * 0.9;
      anim.nextLook = 2.5 + Math.random() * 3;
    }
    anim.look += (anim.lookTarget * (1 - b) - anim.look) * Math.min(1, dt * 2.5);
    head.rotation.y = anim.look - spine.rotation.y * 0.6;
    head.rotation.x = Math.sin(t * 0.9) * 0.02 - 0.03;

    anim.nextGesture -= dt;
    if (anim.nextGesture <= 0 && anim.gestureT < 0 && b < 0.1) { anim.gestureT = 0; anim.nextGesture = 8 + Math.random() * 5; }
    let g = 0;
    if (anim.gestureT >= 0) {
      anim.gestureT += dt;
      const k = anim.gestureT / 1.6;
      if (k >= 1) anim.gestureT = -1;
      else g = Math.sin(k * Math.PI);
    }

    // weapon holder (low-ready, raised for the check gesture, bounced while moving)
    const sway = Math.sin(t * 1.7) * 0.004 * (1 - b);
    weaponHolder.position.set(
      IDLE_HOLD.pos.x - g * 0.02,
      IDLE_HOLD.pos.y + sway + bob * 0.8 + g * 0.07,
      IDLE_HOLD.pos.z + g * 0.05,
    );
    weaponHolder.rotation.set(IDLE_HOLD.rotX - g * 0.5 + anim.runBlend * 0.12, IDLE_HOLD.rotY + g * 0.12 + Math.sin(ph) * 0.03 * b, 0);
    if (weapon && !weapon.twoHanded) {
      // one-handed melee hangs at the right side
      weaponHolder.position.set(0.3, 0.05 + bob * 0.5 + g * 0.2, 0.22 + g * 0.1);
      weaponHolder.rotation.set(1.05 - g * 0.8, 0.0, 0.0);
    }
    if (anim.gloo > 0) { weaponHolder.position.y -= 0.12 * anim.gloo; weaponHolder.rotation.x += 0.7 * anim.gloo; } // weapon dips while both hands push the wall out
    const posed = hero && b < 0.1 && weapon?.gripL && anim.gloo <= 0;
    if (posed) { // lobby: gun held across the chest, muzzle down to one side
      weaponHolder.rotation.order = 'YXZ';
      weaponHolder.position.set(-0.06, 0.3 + sway, 0.25);
      weaponHolder.rotation.set(0.5, 1.2, 0);
    } else weaponHolder.rotation.order = 'XYZ';
    weaponHolder.updateMatrix();

    // bundle animations: ear wiggle, aura, and a jump + spin when a bundle is put on
    const flick = Math.max(0, Math.sin(t * 2.3)) ** 6 * 0.22;
    for (const { o, sx } of ears) o.rotation.z = -sx * (0.3 + Math.sin(t * 3) * 0.05 + flick);
    if (wings.visible) for (const { w, side } of wingSides) w.rotation.y = side * (0.5 + Math.sin(t * 2.2) * 0.13);
    if (bundleOn) {
      rings[0].rotation.z = t * 1.8;
      rings[1].rotation.z = -t * 2.6;
      rings[0].position.y = 0.05;
      rings[1].position.y = 0.12 + (Math.sin(t * 1.5) + 1) * 0.08;
      sparks.forEach((o, i) => {
        const k = (t * 0.35 + i / sparks.length) % 1;
        const a = i * 2.4 + t * 1.2;
        o.position.set(Math.cos(a) * 0.5, k * 1.8, Math.sin(a) * 0.5);
        o.scale.setScalar((1 - k) * 1.4);
        o.rotation.y = a * 2;
      });
    }
    if (intro >= 0) {
      intro += dt;
      const k = Math.min(1, intro / 1.3);
      hips.rotation.y += (1 - (1 - k) ** 3) * Math.PI * 2;
      hips.position.y += Math.sin(k * Math.PI) * 0.35;
      aura.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.6);
      if (k >= 1) { intro = -1; aura.scale.setScalar(1); }
    }

    // arms via IK
    if (weapon) {
      _tmpR.copy(weapon.gripR).applyMatrix4(weaponHolder.matrix);
      if (weapon.gripL) _tmpL.copy(weapon.gripL).applyMatrix4(weaponHolder.matrix);
      else _tmpL.set(-0.26, 0.2 + bob * 0.3, 0.02 + Math.sin(ph) * 0.18 * b); // free arm swings naturally
      if (anim.gloo > 0) { // Free Fire style gloo throw: both palms thrust forward
        const k = anim.gloo; const lift = Math.sin(k * Math.PI) * 0.06;
        _tmpR.lerp(_v.set(0.13, 0.5 + lift, 0.52), k);
        _tmpL.lerp(_v.set(-0.13, 0.5 + lift, 0.52), k);
      }
      if (posed) { _v.copy(_tmpR); _tmpR.copy(_tmpL); _tmpL.copy(_v); }
      solveArm(armR.upper, armR.fore, shoulderR, _tmpR, poleR);
      solveArm(armL.upper, armL.fore, shoulderL, _tmpL, poleL);
    }
  }

  function setGloo(k) { anim.gloo = k; }

  function setState(state) {
    anim.state = state;
  }

  function setShadows(on) {
    root.traverse((o) => { if (o.isMesh) { o.castShadow = on; o.receiveShadow = false; } });
    aura.traverse((o) => { if (o.isMesh) o.castShadow = false; }); // glow never casts a shadow
  }

  function setFx(on) { fxOn = on; aura.visible = bundleOn && on; }
  setShadows(true);

  update(0.016, 0);

  return {
    root,
    setSkin,
    setWeapon,
    setState,
    setGloo,
    setShadows,
    setFx,
    update,
    get weapon() { return weapon; },
    dispose() {
      offGlb();
      root.traverse((o) => { o.geometry?.dispose(); });
      Object.values(M).forEach((m) => m.dispose());
      auraMat.dispose();
      wingMat.dispose();
      throneMats.forEach((m) => m.dispose());
    },
  };
}
