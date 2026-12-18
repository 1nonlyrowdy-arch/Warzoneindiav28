// In-match characters: the local player and every other entity. Re-uses the lobby soldier model,
// adds Wukong features, poses, parachute, shield bubble, bush camouflage and emote bubbles
// (the username floats above the head while an emote plays).
import * as THREE from 'three';
import { createCharacter } from '../character.js';
import { attachAnimatedCharacter } from '../animatedCharacter.js';
import { POSE } from '/shared/game.js';
import { posePremium } from '/shared/poses.js';
import { emoteById } from '/shared/royale.js';
import { createEmoteFx } from './emoteFx.js';

const MAX_ACTIVE = 12;
const FAR = 150;

function textSprite(draw, w, h, scaleX, scaleY) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false });
  const s = new THREE.Sprite(mat);
  s.scale.set(scaleX, scaleY, 1);
  s.renderOrder = 20;
  s.userData.dispose = () => { tex.dispose(); mat.dispose(); };
  return s;
}

export const nameSprite = (name, color = '#ffffff') => textSprite((g, w, h) => {
  g.font = '700 34px Rajdhani, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(name, w / 2, h / 2, w - 8);
  g.fillStyle = color; g.fillText(name, w / 2, h / 2, w - 8);
}, 256, 48, 1.6, 0.3);

export function emoteSprite(emote, name) {
  return textSprite((g, w, h) => {
    g.fillStyle = 'rgba(10,14,20,.78)';
    const r = 26; g.beginPath(); g.moveTo(r, 0); g.arcTo(w, 0, w, h, r); g.arcTo(w, h, 0, h, r); g.arcTo(0, h, 0, 0, r); g.arcTo(0, 0, w, 0, r); g.closePath(); g.fill();
    g.strokeStyle = '#ff9933'; g.lineWidth = 3; g.stroke();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '70px sans-serif'; g.fillText(emote.glyph, w / 2, 62);
    g.font = '700 30px Rajdhani, sans-serif'; g.fillStyle = '#fff'; g.fillText(name, w / 2, 118);
  }, 256, 150, 1.55, 0.9);
}

const mats = {};
function sharedMats() {
  if (mats.ready) return mats;
  mats.ready = true;
  mats.gold = new THREE.MeshStandardMaterial({ color: 0xe0a526, roughness: 0.5, metalness: 0.4 });
  mats.fur = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 1, flatShading: true });
  mats.furDark = new THREE.MeshStandardMaterial({ color: 0x5d3a1a, roughness: 1, flatShading: true });
  mats.shield = new THREE.MeshBasicMaterial({ color: 0xff9933, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide });
  mats.bush = new THREE.MeshStandardMaterial({ color: 0x2f6a2c, roughness: 1, flatShading: true });
  mats.bush2 = new THREE.MeshStandardMaterial({ color: 0x3f8a37, roughness: 1, flatShading: true });
  mats.chute = new THREE.MeshStandardMaterial({ color: 0xff9933, roughness: 0.8, side: THREE.DoubleSide });
  mats.chute2 = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, side: THREE.DoubleSide });
  mats.chute3 = new THREE.MeshStandardMaterial({ color: 0x138808, roughness: 0.8, side: THREE.DoubleSide });
  mats.cord = new THREE.LineBasicMaterial({ color: 0xdddddd });
  mats.pole = new THREE.MeshStandardMaterial({ color: 0xcccccc });
  mats.shieldG = new THREE.SphereGeometry(1.05, 14, 10);
  mats.bushG = new THREE.IcosahedronGeometry(0.55, 0);
  mats.earG = new THREE.SphereGeometry(0.075, 8, 6);
  mats.tailG = new THREE.CylinderGeometry(0.03, 0.05, 0.7, 6);
  mats.bandG = new THREE.TorusGeometry(0.135, 0.018, 6, 16);
  mats.chuteG = [0, 1, 2].map((k) => new THREE.SphereGeometry(2.4, 14, 8, (k * Math.PI * 2) / 3, (Math.PI * 2) / 3, 0, Math.PI / 2));
  return mats;
}

function makeChute() {
  const M = sharedMats();
  const g = new THREE.Group();
  [M.chute, M.chute2, M.chute3].forEach((m, k) => g.add(new THREE.Mesh(M.chuteG[k], m)));
  g.scale.set(1, 0.7, 1);
  g.position.y = 3.1;
  const pts = [];
  for (let i = 0; i < 4; i += 1) {
    const a = (i / 4) * Math.PI * 2 + 0.7;
    pts.push(new THREE.Vector3(Math.cos(a) * 2.2, 3.1, Math.sin(a) * 2.2), new THREE.Vector3(0, 1.4, 0));
  }
  const cord = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), M.cord);
  const out = new THREE.Group(); out.add(g, cord);
  return out;
}

function makeBush() {
  const M = sharedMats();
  const g = new THREE.Group();
  const spots = [[0, 0.55, 0, 1.3], [0.35, 0.95, 0.1, 1], [-0.3, 1.0, -0.1, 1.05], [0.05, 1.4, 0, 0.85], [0.25, 0.4, 0.3, 0.9], [-0.28, 0.45, 0.28, 0.9]];
  spots.forEach(([x, y, z, s], i) => { const m = new THREE.Mesh(M.bushG, i % 2 ? M.bush : M.bush2); m.position.set(x, y, z); m.scale.setScalar(s); g.add(m); });
  return g;
}

export function makeWukongParts() {
  const M = sharedMats();
  const g = new THREE.Group();
  const earL = new THREE.Mesh(M.earG, M.fur); earL.position.set(-0.17, 1.66, 0); earL.scale.set(1, 1.2, 0.6);
  const earR = earL.clone(); earR.position.x = 0.17;
  const band = new THREE.Mesh(M.bandG, M.gold); band.position.set(0, 1.74, 0); band.rotation.x = Math.PI / 2;
  const tail = new THREE.Mesh(M.tailG, M.furDark); tail.position.set(0, 0.95, -0.3); tail.rotation.x = -0.9;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 5), M.gold); tip.position.set(0, 0.42, -0.5);
  g.add(earL, earR, band, tail, tip);
  g.userData.tail = tail;
  return g;
}

// Cheetah hero (won in Character Royale): tan ears, spotted tail, and speed streaks while "First Speed" is active.
let cheetahMats = null;
export function makeCheetahParts() {
  if (!cheetahMats) {
    cheetahMats = {
      fur: new THREE.MeshStandardMaterial({ color: 0xe0a84a, roughness: 1, flatShading: true }),
      spot: new THREE.MeshStandardMaterial({ color: 0x2a1c0e, roughness: 1, flatShading: true }),
      streak: new THREE.MeshBasicMaterial({ color: 0xffd36b, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
      earG: new THREE.SphereGeometry(0.075, 8, 6),
      tailG: new THREE.CylinderGeometry(0.03, 0.05, 0.75, 6),
      ringG: new THREE.TorusGeometry(0.04, 0.012, 5, 8),
      streakG: new THREE.PlaneGeometry(0.05, 1.5),
    };
  }
  const M = cheetahMats;
  const g = new THREE.Group();
  const earL = new THREE.Mesh(M.earG, M.fur); earL.position.set(-0.15, 1.7, 0); earL.scale.set(1, 1.15, 0.6);
  const earR = earL.clone(); earR.position.x = 0.15;
  const tail = new THREE.Group(); tail.position.set(0, 0.95, -0.3); tail.rotation.x = -0.9;
  const tailBody = new THREE.Mesh(M.tailG, M.fur); tail.add(tailBody);
  for (let i = 0; i < 3; i += 1) { const ring = new THREE.Mesh(M.ringG, M.spot); ring.position.y = -0.18 + i * 0.16; ring.rotation.x = Math.PI / 2; tail.add(ring); }
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 5), M.spot); tip.position.y = -0.38; tail.add(tip);
  const streaks = new THREE.Group();
  [-0.28, 0, 0.28].forEach((x, i) => { const s = new THREE.Mesh(M.streakG, M.streak); s.position.set(x, 0.95 + (i === 1 ? 0.2 : 0), -0.55); s.rotation.x = Math.PI / 2; streaks.add(s); });
  streaks.visible = false;
  g.add(earL, earR, tail, streaks);
  g.userData.tail = tail; g.userData.streaks = streaks;
  return g;
}

function makeFlagProp() {
  const M = sharedMats();
  const g = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 1.7, 5), M.pole); pole.position.set(0.32, 1.7, 0.1);
  const c = document.createElement('canvas'); c.width = 96; c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = '#ff9933'; x.fillRect(0, 0, 96, 21); x.fillStyle = '#fff'; x.fillRect(0, 21, 96, 22); x.fillStyle = '#138808'; x.fillRect(0, 43, 96, 21);
  x.strokeStyle = '#000080'; x.lineWidth = 1.5; x.beginPath(); x.arc(48, 32, 8, 0, 6.3); x.stroke();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.5), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide }));
  cloth.position.set(0.7, 2.35, 0.1);
  g.add(pole, cloth);
  g.userData.dispose = () => { tex.dispose(); cloth.material.dispose(); pole.geometry.dispose(); cloth.geometry.dispose(); };
  g.visible = false;
  return g;
}

class Avatar {
  constructor(scene, info, weaponId, detail) {
    const M = sharedMats();
    this.info = info;
    this.scene = scene;
    this.holder = new THREE.Group();
    this.char = createCharacter({ skinId: info.skin, weaponId, detail });
    // Alternate the included male/female fighter models across roster slots; fallback remains if GLB fails.
    attachAnimatedCharacter(this.char, (Math.abs(info.i | 0) % 2) ? 'female' : 'male');
    this.char.setShadows(detail >= 1);
    this.holder.add(this.char.root);
    this.weaponId = weaponId;
    this.wukong = info.character === 'wukong';
    if (this.wukong) { this.wk = makeWukongParts(); this.holder.add(this.wk); }
    if (info.character === 'cheetah') { this.ch = makeCheetahParts(); this.holder.add(this.ch); }
    this.shield = new THREE.Mesh(M.shieldG, M.shield); this.shield.position.y = 0.9; this.shield.scale.set(0.8, 1.05, 0.8); this.shield.visible = false;
    this.bush = makeBush(); this.bush.visible = false;
    this.chute = makeChute(); this.chute.visible = false;
    this.flagProp = makeFlagProp();
    this.holder.add(this.shield, this.bush, this.chute, this.flagProp);
    this.tag = null;
    if (!info.isSelf) {
      const label = `${info.showTag ? 'TEAM' : info.r ? 'ENEMY' : 'BOT'} · ${info.n}`;
      this.tag = nameSprite(label, info.showTag ? '#5dff6a' : '#ff5a4d');
      this.tag.material.depthTest = !info.showTag; // only team names show through walls
      this.tag.position.y = 2.25; this.holder.add(this.tag);
    }
    this.emoteFx = null; this.emoteSprite = null; this.emoteUntil = 0; this.emoteId = null; this.emoteStart = 0; this.glooAt = -9;
    this.px = null; this.py = 0; this.pz = 0;
    this.speed = 0;
    this.visibleSince = 0;
    scene.add(this.holder);
  }

  /** World position of the gun's barrel tip (for tracers / muzzle flash). */
  muzzleWorld(out) {
    const w = this.char.weapon;
    if (!w?.muzzle) return null;
    w.group.updateWorldMatrix(true, false);
    return out.copy(w.muzzle).applyMatrix4(w.group.matrixWorld);
  }

  setWeapon(id) { if (id !== this.weaponId) { this.weaponId = id; this.char.setWeapon(id); } }

  emote(emote, now) {
    this.clearEmote();
    this.emoteId = emote.id; this.emoteStart = now; this.emoteUntil = now + emote.duration;
    this.emoteSprite = emoteSprite(emote, (this.info.showTag || this.info.isSelf) ? this.info.n : ''); // names are only shown for you + teammates
    this.emoteSprite.position.y = 2.75;
    this.holder.add(this.emoteSprite);
    this.emoteFx = createEmoteFx(emote.id); // particles / rings around the soldier
    if (this.emoteFx) this.holder.add(this.emoteFx.group);
    if (this.tag) this.tag.visible = false;
    if (emote.id === 'flag') this.flagProp.visible = true;
  }

  /** Gloo wall deploy: hands push forward and the body leans into it (0.7s). */
  gloo(now) { this.glooAt = now; this.char.playAction?.('shoot', true); }

  clearEmote() {
    if (this.emoteSprite) { this.holder.remove(this.emoteSprite); this.emoteSprite.userData.dispose(); this.emoteSprite = null; }
    if (this.emoteFx) { this.holder.remove(this.emoteFx.group); this.emoteFx.dispose(); this.emoteFx = null; }
    this.emoteId = null; this.flagProp.visible = false;
    if (this.tag) this.tag.visible = true;
  }

  /** s: { x,y,z,yaw,pose,flags } smoothed position already applied by the caller. */
  apply(dt, now, s, local) {
    const h = this.holder;
    const dx = this.px == null ? 0 : s.x - this.px; const dz = this.px == null ? 0 : s.z - this.pz;
    const v = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
    this.speed += (v - this.speed) * Math.min(1, dt * 10);
    this.px = s.x; this.pz = s.z;
    h.position.set(s.x, s.y, s.z);
    h.rotation.set(0, s.yaw, 0);
    const pose = s.pose;
    const flags = s.flags | 0;
    const camo = (flags & 1) !== 0;
    const air = pose === POSE.FREEFALL || pose === POSE.CHUTE;
    const lying = pose === POSE.PRONE || pose === POSE.DOWN || pose === POSE.DEAD;

    const r = this.char.root;
    r.rotation.set(0, 0, 0); r.position.set(0, 0, 0); r.scale.set(1, 1, 1);
    if (pose === POSE.CROUCH) { r.scale.y = 0.74; }
    if (pose === POSE.PRONE || pose === POSE.DOWN) { r.rotation.x = Math.PI / 2; r.position.set(0, 0.22, 0.05); }
    if (pose === POSE.DEAD) { r.rotation.z = Math.PI / 2; r.position.set(0.5, 0.2, 0); }
    if (pose === POSE.FREEFALL) { r.rotation.x = Math.PI / 2; r.position.set(0, 0.9, 0); }
    if (pose === POSE.CHUTE) { r.position.y = 0.2; }

    let st = air ? 'jump' : 'idle';
    if (!lying && !air) st = this.speed > 5.2 ? 'run' : this.speed > 0.6 ? 'walk' : 'idle';
    if (pose === POSE.PRONE && this.speed > 0.4) st = 'walk';
    this.char.setState(st);

    // emotes
    if (this.emoteId) {
      const k = now - this.emoteStart;
      if (now > this.emoteUntil || lying || air || this.speed > 1.5) this.clearEmote();
      else if (this.emoteId === 'lol') { r.position.y += Math.abs(Math.sin(k * 11)) * 0.07; r.rotation.z = Math.sin(k * 16) * 0.05; r.rotation.x = Math.sin(k * 11) * 0.08; }
      else if (this.emoteId === 'cry') { r.rotation.x = 0.22 + Math.sin(k * 14) * 0.03; r.position.z = 0.02; }
      else if (this.emoteId === 'flag') { r.position.y += Math.sin(k * 3) * 0.015; this.flagProp.children[1].rotation.y = Math.sin(k * 6) * 0.25; }
      if (this.emoteId) { posePremium(r, this.emoteId, k, r.position.y); this.emoteFx?.update(k, dt); }
      if (this.emoteSprite) { this.emoteSprite.position.y = 2.65 + Math.sin(k * 4) * 0.04 + (pose === POSE.CROUCH ? -0.3 : 0); }
    }

    const gk = now - this.glooAt; let push = 0;
    if (gk >= 0 && gk < 0.7 && !lying && !air) {
      push = gk < 0.12 ? gk / 0.12 : gk < 0.45 ? 1 : (0.7 - gk) / 0.25;
      push = Math.max(0, Math.min(1, push));
      r.rotation.x += 0.22 * push; r.position.z += 0.07 * push; r.position.y -= 0.03 * push;
    }
    this.char.setGloo(push);
    if (local || !s.far || (this.skip = !this.skip)) this.char.update(dt, now);

    this.char.setFx(!lying && !camo); // bundle aura + sparks follow the player in-match (everyone sees it)
    this.bush.visible = camo && !air;
    r.visible = !(camo && !air) && !(local && camo);
    if (local && camo) { this.bush.visible = true; }
    this.shield.visible = (flags & 2) !== 0 && pose !== POSE.DEAD;
    this.chute.visible = pose === POSE.CHUTE;
    if (this.wk) { this.wk.visible = r.visible; this.wk.rotation.copy(r.rotation); this.wk.position.copy(r.position); this.wk.scale.copy(r.scale); this.wk.userData.tail.rotation.z = Math.sin(now * 3 + this.info.i) * 0.25; }
    if (this.ch) {
      this.ch.visible = r.visible; this.ch.rotation.copy(r.rotation); this.ch.position.copy(r.position); this.ch.scale.copy(r.scale);
      const fast = (flags & 64) !== 0 && !lying && !air; // First Speed active
      this.ch.userData.tail.rotation.z = Math.sin(now * (fast ? 14 : 3) + this.info.i) * (fast ? 0.35 : 0.25);
      this.ch.userData.streaks.visible = fast && this.speed > 3;
      if (this.ch.userData.streaks.visible) this.ch.userData.streaks.children.forEach((s, i) => { s.scale.y = 0.8 + 0.4 * Math.abs(Math.sin(now * 20 + i * 2)); });
    }
    if (this.tag) this.tag.visible = !this.emoteId && !camo && pose !== POSE.DEAD && (this.info.showTag || !!s.close);
  }

  dispose() {
    this.scene.remove(this.holder);
    this.clearEmote();
    this.char.dispose();
    this.flagProp.userData.dispose?.();
    this.tag?.userData.dispose?.();
  }
}

export class Avatars {
  constructor(scene, roster, weapons, selfIndex, myTeam, detail = 0) {
    this.scene = scene; this.weapons = weapons; this.self = selfIndex; this.detail = detail;
    this.info = new Map();
    for (const r of roster) this.info.set(r.i, { ...r, skin: r.s, character: r.c, isSelf: r.i === selfIndex, showTag: r.i !== selfIndex && r.tm === myTeam });
    this.av = new Map();
    this.state = new Map(); // i -> smoothed render state
  }

  nameOf(i) { return this.info.get(i)?.n ?? '?'; }

  isReal(i) { return !!this.info.get(i)?.r; }

  /** Feed a snapshot row [i,x,y,z,yaw,pose,hp,flags,weaponIdx]. */
  push(row, now) {
    const [i, x, y, z, yaw, pose, hp, flags, w] = row;
    let s = this.state.get(i);
    if (!s) { s = { i, x, y, z, yaw, pose, hp, flags, w, tx: x, ty: y, tz: z, tyaw: yaw, seen: now }; this.state.set(i, s); return; }
    s.tx = x; s.ty = y; s.tz = z; s.tyaw = yaw; s.pose = pose; s.hp = hp; s.flags = flags; s.w = w; s.seen = now;
  }

  forceSelf(i, p) { const s = this.state.get(i); if (s) { s.x = s.tx = p.x; s.y = s.ty = p.y; s.z = s.tz = p.z; } }

  gloo(i, now) { this.#ensure(i)?.gloo(now); }

  /** Barrel tip of player i's gun in world space, or null if that avatar isn't drawn. */
  muzzlePos(i, out) { const a = this.av.get(i); return a && a.holder.visible ? a.muzzleWorld(out) : null; }

  emote(i, id, now) {
    const e = emoteById(id); // old emotes + Emotes Royale emotes
    const av = this.#ensure(i);
    if (av && e) av.emote(e, now);
  }

  #ensure(i) {
    let a = this.av.get(i);
    if (a) return a;
    const info = this.info.get(i);
    const s = this.state.get(i);
    if (!info || !s) return null;
    if (this.av.size >= MAX_ACTIVE && !info.showTag && !info.r) return null; // real players and teammates always get a model + name tag
    a = new Avatar(this.scene, info, this.weapons[s.w] ?? 'kukri', i === this.self ? 1 : this.detail);
    this.av.set(i, a);
    return a;
  }

  update(dt, now, camPos, hideSelf = false) {
    const k = Math.min(1, dt * 14);
    let created = 0;
    for (const [i, s] of this.state) {
      const self = i === this.self;
      const dxc = s.x - camPos.x; const dzc = s.z - camPos.z;
      const mate = this.info.get(i)?.showTag;
      const far = !self && dxc * dxc + dzc * dzc > (mate ? 400 * 400 : FAR * FAR);
      if (!self) {
        const near = Math.hypot(s.tx - s.x, s.tz - s.z);
        const kk = near > 6 ? 1 : k;
        s.x += (s.tx - s.x) * kk; s.y += (s.ty - s.y) * kk; s.z += (s.tz - s.z) * kk;
        let dy = s.tyaw - s.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); s.yaw += dy * k;
      }
      let a = this.av.get(i);
      if (s.pose === POSE.PLANE) { if (a) a.holder.visible = false; continue; }
      if (far || now - s.seen > 4 || (s.pose === POSE.DEAD && now - s.seen > 6)) { if (a) a.holder.visible = false; continue; }
      if (!a && created < 2) { a = this.#ensure(i); if (a) created += 1; }
      if (!a) continue;
      a.holder.visible = !(self && hideSelf);
      a.setWeapon(this.weapons[s.w] ?? a.weaponId);
      s.far = !self && dxc * dxc + dzc * dzc > 60 * 60;
      const dist = Math.hypot(dxc, dzc);
      s.close = dist < 40; // enemy names only nearby
      if (mate && a.tag) { const k2 = Math.max(1, dist / 18); a.tag.scale.set(1.6 * k2, 0.3 * k2, 1); } // readable from far
      a.apply(dt, now, s, self);
    }
    // free avatars that have been far away
    if (this.av.size >= MAX_ACTIVE - 1) {
      for (const [i, a] of this.av) {
        if (i === this.self) continue;
        if (!a.holder.visible) { a.visibleSince += dt; if (a.visibleSince > 8) { a.dispose(); this.av.delete(i); } } else a.visibleSince = 0;
      }
    }
  }

  dispose() { for (const a of this.av.values()) a.dispose(); this.av.clear(); this.state.clear(); }
}
