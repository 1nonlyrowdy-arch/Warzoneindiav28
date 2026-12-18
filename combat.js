// Server-side hit detection. The client only ever reports a firing direction; the server decides what
// was hit using its own positions, applies range falloff, armor and helmets, and reports the result.
import { raycastWorld } from '../shared/map.js';
import { rayOBB, raySphere, rayCylinderV, spreadDir, normalize3 } from '../shared/physics.js';
import { BODY, POSE, bodyHeight, eyeHeight, weaponStats, pelletDamage } from '../shared/game.js';
import { WEAPONS } from '../shared/weapons.js';

const ASSIST_DEG = 5;

export const headPos = (e) => ({ x: e.x, y: e.y + bodyHeight(e.pose) - BODY.headR, z: e.z });
export const eyePos = (e) => ({ x: e.x, y: e.y + eyeHeight(e.pose), z: e.z });

// Enemies are bots. Real players never hit each other (humansAllied), whatever their team id is.
let humansAllied = false;
export const setHumansAllied = (v) => { humansAllied = !!v; };
export const isFriendly = (a, b) => a.team === b.team || (humansAllied && !a.bot && !b.bot && !a.csFight); // csFight: Clash Squad is always team vs team
const targetable = (e, shooter) => e.alive && e.state !== 'plane' && e !== shooter && (!shooter || !isFriendly(e, shooter));

/** Nearest thing along a ray: world geometry, a gloo wall, or an entity (head / body). */
export function traceRay(room, o, d, maxT, shooter) {
  let best = { t: maxT, type: null };
  const w = raycastWorld(o.x, o.y, o.z, d.x, d.y, d.z, maxT);
  if (w && w.t < best.t) best = { t: w.t, type: 'world' };
  for (const wall of room.walls.values()) {
    const t = rayOBB(o.x, o.y, o.z, d.x, d.y, d.z, wall, best.t);
    if (t < best.t) best = { t, type: 'wall', wall };
  }
  for (const e of room.entities) {
    if (!targetable(e, shooter)) continue;
    const dx = e.x - o.x; const dz = e.z - o.z;
    if (dx * dx + dz * dz > (best.t + 2) * (best.t + 2)) continue;
    const h = bodyHeight(e.pose);
    const head = headPos(e);
    const th = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, head.x, head.y, head.z, BODY.headR + 0.04, best.t);
    const tb = rayCylinderV(o.x, o.y, o.z, d.x, d.y, d.z, e.x, e.z, BODY.radius + 0.05, e.y, e.y + h - BODY.headR * 2, best.t);
    const t = Math.min(th, tb);
    if (t < best.t) best = { t, type: 'entity', entity: e, head: th <= tb + 0.05 };
  }
  return best;
}

function blocked(room, o, d, dist) {
  const w = raycastWorld(o.x, o.y, o.z, d.x, d.y, d.z, dist - 0.2);
  if (w) return true;
  for (const wall of room.walls.values()) if (rayOBB(o.x, o.y, o.z, d.x, d.y, d.z, wall, dist - 0.2) < dist - 0.2) return true;
  return false;
}

/** One-tap assist: the enemy head closest to the aim ray (within 5 degrees, in view, in range). */
function assistTarget(room, shooter, o, d, ws) {
  let best = null; let bestAng = (ASSIST_DEG * Math.PI) / 180;
  for (const e of room.entities) {
    if (!targetable(e, shooter)) continue;
    const hp = headPos(e);
    const vx = hp.x - o.x; const vy = hp.y - o.y; const vz = hp.z - o.z;
    const dist = Math.hypot(vx, vy, vz);
    if (dist < 0.6 || dist > ws.range * 0.95) continue;
    const cos = (vx * d.x + vy * d.y + vz * d.z) / dist;
    const ang = Math.acos(Math.min(1, cos));
    if (ang >= bestAng) continue;
    if (blocked(room, o, { x: vx / dist, y: vy / dist, z: vz / dist }, dist)) continue;
    best = { e, dist }; bestAng = ang;
  }
  return best;
}

/** Sticky aim assist: stay on the enemy you are already shooting; pick a new one only when that one is lost. */
function stickyTarget(room, shooter, o, d, ws) {
  const check = (e, deg) => {
    if (!targetable(e, shooter)) return null;
    const p = { x: e.x, y: e.y + bodyHeight(e.pose) * 0.65, z: e.z };
    const v = { x: p.x - o.x, y: p.y - o.y, z: p.z - o.z };
    const dist = Math.hypot(v.x, v.y, v.z);
    if (dist < 0.6 || dist > ws.range * 0.95) return null;
    const n = { x: v.x / dist, y: v.y / dist, z: v.z / dist };
    const ang = Math.acos(Math.min(1, n.x * d.x + n.y * d.y + n.z * d.z)) * 180 / Math.PI;
    return ang < deg && !blocked(room, o, n, dist) ? { e, p, dist, ang } : null;
  };
  const held = room.t - (shooter.lockT ?? -9) < 0.8 && shooter.lockE ? check(shooter.lockE, 15) : null;
  let best = held;
  if (!best) for (const e of room.entities) { const c = check(e, 6); if (c && (!best || c.ang < best.ang)) best = c; }
  shooter.lockE = best?.e ?? null; shooter.lockT = room.t;
  return best;
}

/**
 * Fire the shooter's active gun once. Returns { tracers, origin }.
 * Magazine / fire rate / reload checks are done by the caller.
 */
export function fireGun(room, shooter, dirIn) {
  const gun = shooter.inv.gun();
  const ws = weaponStats(gun);
  const o = eyePos(shooter);
  const d = normalize3(dirIn);
  const poseF = shooter.pose === POSE.PRONE ? 0.6 : shooter.pose === POSE.CROUCH ? 0.8 : 1;
  const spread = ws.spread * (shooter.aiming ? 0.5 : 1) * poseF * (shooter.moving ? 1.25 : 1);
  const assist = shooter.oneTap && !ws.auto ? assistTarget(room, shooter, o, d, ws) : null;
  const lock = !assist && !shooter.bot ? stickyTarget(room, shooter, o, d, ws) : null;

  const per = new Map();
  const tracers = [];
  for (let p = 0; p < ws.pellets; p += 1) {
    let dir; let hit;
    if (assist) {
      const hp = headPos(assist.e);
      dir = normalize3({ x: hp.x - o.x, y: hp.y - o.y, z: hp.z - o.z });
      hit = { type: 'entity', entity: assist.e, head: true, t: assist.dist };
    } else if (lock) {
      dir = normalize3({ x: lock.p.x - o.x, y: lock.p.y - o.y, z: lock.p.z - o.z });
      hit = { type: 'entity', entity: lock.e, head: false, t: lock.dist };
    } else {
      dir = spreadDir(d, spread, room.rnd);
      hit = traceRay(room, o, dir, ws.range, shooter);
    }
    const t = hit.type ? hit.t : ws.range;
    if (tracers.length < 4) tracers.push([+(o.x + dir.x * t).toFixed(2), +(o.y + dir.y * t).toFixed(2), +(o.z + dir.z * t).toFixed(2), hit.type === 'entity' ? 1 : hit.type ? 2 : 0]);
    if (hit.type === 'entity') {
      const acc = per.get(hit.entity) ?? { dmg: 0, head: false };
      acc.dmg += pelletDamage(ws, hit.t, hit.head);
      acc.head = acc.head || hit.head;
      per.set(hit.entity, acc);
    } else if (hit.type === 'wall') {
      room.damageWall(hit.wall, pelletDamage(ws, hit.t, false) * 1.2);
    }
  }
  for (const [e, acc] of per) room.applyDamage(e, shooter, acc.dmg, { head: acc.head, weapon: gun.id });
  return { tracers, origin: o };
}

export function meleeHit(room, shooter, dirIn) {
  const w = WEAPONS[shooter.inv.melee];
  const d = normalize3(dirIn);
  const o = eyePos(shooter);
  let best = null; let bd = w.range;
  for (const e of room.entities) {
    if (!targetable(e, shooter)) continue;
    const vx = e.x - o.x; const vz = e.z - o.z;
    const dist = Math.hypot(vx, vz);
    if (dist > w.range + 0.4) continue;
    const dot = (vx * d.x + vz * d.z) / (dist || 1);
    if (dot < 0.45) continue;
    if (dist < bd + 0.4) { bd = dist; best = e; }
  }
  if (best) room.applyDamage(best, shooter, w.damage, { head: false, weapon: w.id });
  return best;
}

/** Area damage (frag grenade). Linear falloff to the edge of the radius. */
export function explode(room, x, y, z, owner, def) {
  for (const e of room.entities) {
    if (!e.alive || e.state === 'plane') continue;
    const d = Math.hypot(e.x - x, e.y + 0.9 - y, e.z - z);
    if (d > def.radius) continue;
    const dmg = def.damage * (1 - (d / def.radius) * 0.85);
    room.applyDamage(e, owner, dmg, { head: false, weapon: 'frag_grenade', explosion: true });
  }
  for (const w of [...room.walls.values()]) {
    const d = Math.hypot(w.x - x, w.y - y, w.z - z);
    if (d <= def.radius) room.damageWall(w, def.damage * 2 * (1 - d / def.radius));
  }
}
