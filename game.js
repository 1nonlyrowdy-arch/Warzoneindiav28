// Gameplay constants and pure rules shared by the authoritative server and the client.
import { WEAPONS, ITEMS, ATTACHMENTS, AMMO_TYPES } from './weapons.js';

export const TICK_HZ = 20;
export const SNAP_HZ = 15;

export const WORLD = Object.freeze({ HALF: 300 });

export const PLANE = Object.freeze({ ALT: 300, SPEED: 26, DURATION: 28, WAIT: 8 });

export const MOVE = Object.freeze({
  walk: 4.6, sprint: 7.2, crouch: 2.6, prone: 1.3,
  chute: 15, dive: 26, freefallV: 42, chuteV: 7, openAlt: 110,
  jumpV: 6.2, gravity: 18, wade: 0.6,
});

export const POSE = Object.freeze({ STAND: 0, CROUCH: 1, PRONE: 2, FREEFALL: 3, CHUTE: 4, DOWN: 5, DEAD: 6, PLANE: 7 });

export const BODY = Object.freeze({ radius: 0.4, hStand: 1.75, hCrouch: 1.25, hProne: 0.6, headR: 0.2 });

export function bodyHeight(pose) {
  if (pose === POSE.CROUCH) return BODY.hCrouch;
  if (pose === POSE.PRONE || pose === POSE.DOWN) return BODY.hProne;
  return BODY.hStand;
}
export const eyeHeight = (pose) => bodyHeight(pose) - 0.12;

export const HP = Object.freeze({ max: 100, downHp: 100, downBleedPerSec: 3, reviveSec: 4, reviveHp: 40 });

// life: every gloo wall melts away this many seconds after it was placed (the last `melt` seconds show it melting)
export const GLOO = Object.freeze({ max: 3, hp: 450, hw: 1.6, hh: 1.3, hd: 0.2, ahead: 2.4, cooldown: 0.6, life: 30, melt: 3 });

export const BACKPACK_MULT = [1, 1.5, 2, 3];
export const AMMO_CAP_MULT = [0.5, 0.75, 1, 1.5];

// Safe zone: Free-Fire style timeline of waiting + shrinking phases.
export const ZONE = Object.freeze({
  start: { cx: 0, cz: 0, r: 340 },
  phases: [
    { wait: 70, shrink: 45, r: 210, dmg: 2 },
    { wait: 55, shrink: 40, r: 140, dmg: 3 },
    { wait: 45, shrink: 35, r: 90, dmg: 5 },
    { wait: 35, shrink: 30, r: 50, dmg: 8 },
    { wait: 25, shrink: 25, r: 25, dmg: 12 },
    { wait: 15, shrink: 20, r: 6, dmg: 20 },
  ],
});

/** Build random centres so each new circle lies inside the previous one. */
export function planZone(rnd, centerLimit = Infinity) {
  const centers = [];
  let prev = ZONE.start;
  for (const ph of ZONE.phases) {
    const maxOff = Math.max(0, prev.r - ph.r - 4);
    let c = null;
    // centreLimit keeps every zone circle centred on land (islands): retry, else stay on the previous centre
    for (let tries = 0; tries < 30 && !c; tries += 1) {
      const a = rnd() * Math.PI * 2;
      const d = Math.sqrt(rnd()) * maxOff;
      const cand = { cx: prev.cx + Math.cos(a) * d, cz: prev.cz + Math.sin(a) * d, r: ph.r };
      if (Math.hypot(cand.cx, cand.cz) <= centerLimit) c = cand;
    }
    if (!c) c = { cx: prev.cx, cz: prev.cz, r: ph.r };
    centers.push(c);
    prev = c;
  }
  return centers;
}

/** Zone state at `t` seconds after the zone timeline started (t < 0 = before). */
export function zoneAt(centers, t) {
  const phases = ZONE.phases;
  let from = ZONE.start;
  let time = t;
  if (time < 0) {
    return { phase: 0, state: 'pre', cx: from.cx, cz: from.cz, r: from.r, next: centers[0], tLeft: -time, dmg: 0 };
  }
  for (let i = 0; i < phases.length; i += 1) {
    const to = centers[i];
    const ph = phases[i];
    if (time < ph.wait) {
      return { phase: i + 1, state: 'wait', cx: from.cx, cz: from.cz, r: from.r, next: to, tLeft: ph.wait - time, dmg: ph.dmg };
    }
    time -= ph.wait;
    if (time < ph.shrink) {
      const k = time / ph.shrink;
      return {
        phase: i + 1, state: 'shrink',
        cx: from.cx + (to.cx - from.cx) * k, cz: from.cz + (to.cz - from.cz) * k, r: from.r + (to.r - from.r) * k,
        next: to, tLeft: ph.shrink - time, dmg: ph.dmg,
      };
    }
    time -= ph.shrink;
    from = to;
  }
  const last = centers[centers.length - 1];
  return { phase: phases.length, state: 'final', cx: last.cx, cz: last.cz, r: last.r, next: last, tLeft: 0, dmg: phases[phases.length - 1].dmg };
}

// ---------- flight plan of the airplane ----------
export function planeAt(plan, t) {
  const k = Math.max(0, Math.min(1, t / PLANE.DURATION));
  const len = PLANE.SPEED * PLANE.DURATION;
  const s = (k - 0.5) * len;
  return { x: plan.cx + plan.dx * s, y: PLANE.ALT, z: plan.cz + plan.dz * s, k, dx: plan.dx, dz: plan.dz };
}

// ---------- weapon maths ----------
export function weaponStats(gun) {
  const w = WEAPONS[gun.id];
  const att = gun.att ?? {};
  const mag = att.mag ? Math.round(w.mag * ATTACHMENTS[att.mag].magMult) : w.mag;
  const recoil = w.recoil * (att.grip ? ATTACHMENTS[att.grip].recoilMult : 1);
  const zoom = att.sight ? ATTACHMENTS[att.sight].zoom : 1;
  return { ...w, mag, recoil, zoom, suppressed: !!att.muzzle };
}

/** Damage of one pellet at distance d. */
export function pelletDamage(w, d, head) {
  if (d > w.range) return 0;
  const full = w.range * 0.6;
  const fall = d <= full ? 1 : 1 - 0.65 * ((d - full) / (w.range - full));
  return w.damage * fall * (head ? w.headshot : 1);
}

// Medkit auto-supply: every MEDKIT_DRIP_SEC seconds a human player on the ground gets +1 medkit, never more than MEDKIT_MAX.
export const MEDKIT_MAX = 10;
export const MEDKIT_DRIP_SEC = 30;
export const stackLimit = (base, backpack) => Math.max(1, Math.floor(base * BACKPACK_MULT[backpack]));
export const ammoCap = (type, backpack) => Math.floor(AMMO_TYPES[type].stack * AMMO_CAP_MULT[backpack]);

export const itemLevel = (id) => Number(String(id).split('_')[1] || 0);

export const ITEM_KIND_ORDER = ['weapon', 'ammo', 'item', 'attach'];

export function describeEntry(e) {
  if (e.kind === 'weapon') return WEAPONS[e.id]?.name ?? e.id;
  if (e.kind === 'ammo') return `${AMMO_TYPES[e.id]?.label ?? e.id} ammo`;
  if (e.kind === 'attach') return ATTACHMENTS[e.id]?.name ?? e.id;
  return ITEMS[e.id]?.name ?? e.id;
}

// small deterministic RNG used for map generation and zone planning
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
