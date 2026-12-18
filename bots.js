// Server-controlled bot opponents. Bots are separate from real players: they are flagged `bot`, are never
// counted as online players, and use exactly the same combat code (range, damage, armor) as humans.
import { POSE, MOVE, bodyHeight, eyeHeight, weaponStats } from '../shared/game.js';
import { groundY, collidersNear, hasLineOfSight, MAP_HALF, clampToMap } from '../shared/map.js';
import { pushOutBoxes, pushOutWalls, normalize3 } from '../shared/physics.js';
import { WEAPONS } from '../shared/weapons.js';
import { weightedWeapon } from './lootSystem.js';
import { headPos } from './combat.js';

const NAMES = ['Arjun', 'Rohan', 'Vikram', 'Aditya', 'Karan', 'Rahul', 'Sameer', 'Ishaan', 'Kabir', 'Dev', 'Yash', 'Nikhil', 'Harsh', 'Tanmay', 'Aman',
  'Raj', 'Veer', 'Ayaan', 'Dhruv', 'Kunal', 'Manav', 'Rishi', 'Pranav', 'Sahil', 'Tushar', 'Vivek', 'Zayn', 'Neel', 'Om', 'Parth',
  'Aarav', 'Lakshya', 'Rudra', 'Shaurya', 'Atharv', 'Reyansh', 'Vihaan', 'Krish', 'Mohit', 'Gaurav', 'Ankit', 'Deepak', 'Naman', 'Ritesh', 'Sunny',
  'Tiger', 'Cobra', 'Sher', 'Baaz', 'Chita', 'Garuda', 'Bhediya', 'Naag', 'Rana', 'Thakur', 'Pandit', 'Singh', 'Khan', 'Bhai', 'Don'];

export function botName(n) {
  const base = NAMES[n % NAMES.length];
  const tag = ['_X', '07', '_YT', '99', 'OP', '_ff', '786', '_pro'][Math.floor(n / NAMES.length) % 8];
  return `${base}${tag}`;
}

export function giveLoadout(room, bot) {
  const rnd = room.rnd;
  const inv = bot.inv;
  inv.makeUnlimited(); // bots never run dry either
  const r = rnd();
  inv.backpack = r < 0.5 ? 0 : r < 0.85 ? 1 : 2;
  const tier = rnd() < 0.2 ? 3 : rnd() < 0.5 ? 2 : 1;
  const guns = rnd() < 0.75 ? 2 : 1;
  for (let i = 0; i < guns; i += 1) {
    let w = weightedWeapon(rnd, tier);
    for (let k = 0; k < 4 && w.type === 'melee'; k += 1) w = weightedWeapon(rnd, tier);
    if (w.type === 'melee') continue;
    inv.add({ kind: 'weapon', id: w.id, count: 1, mag: w.mag });
    inv.add({ kind: 'ammo', id: w.ammo, count: 40 + Math.floor(rnd() * 90) });
  }
  if (!inv.gun()) { inv.add({ kind: 'weapon', id: 'ar5_garuda', count: 1, mag: 30 }); inv.add({ kind: 'ammo', id: '5.56', count: 90 }); }
  inv.add({ kind: 'item', id: 'bandage', count: 2 + Math.floor(rnd() * 3) });
  if (rnd() < 0.6) inv.add({ kind: 'item', id: 'medkit', count: 1 + Math.floor(rnd() * 2) });
  if (rnd() < 0.4) inv.add({ kind: 'item', id: 'frag_grenade', count: 1 + Math.floor(rnd() * 2) });
  const a = rnd();
  if (a > 0.2) inv.armor = { lvl: a > 0.9 ? 3 : a > 0.65 ? 2 : 1, hp: 0 };
  if (inv.armor) inv.armor.hp = [0, 40, 80, 120][inv.armor.lvl];
  const h = rnd();
  inv.helmet = h < 0.3 ? 0 : h < 0.7 ? 1 : h < 0.92 ? 2 : 3;
  inv.active = inv.guns[0] ? 0 : 1;
}

export function newBotAI(room, bot, idx) {
  const rnd = room.rnd;
  bot.ai = {
    jumpAt: 2 + rnd() * 22,
    land: { x: (rnd() - 0.5) * 520, z: (rnd() - 0.5) * 520 },
    readyAt: 0,
    goal: null, goalT: 0,
    enemy: null, engageAt: 0,
    nextLos: rnd() * 0.5,
    strafe: rnd() < 0.5 ? -1 : 1, strafeT: 0,
    burstUntil: 0, pauseUntil: 0,
    stuckT: 0, lx: 0, lz: 0,
    skill: 0.75 + rnd() * 0.25, // aim quality
    nextGloo: 0, fleeUntil: 0,
    idx,
  };
}

function step(room, bot, tx, tz, speed, dt) {
  const dx = tx - bot.x; const dz = tz - bot.z;
  const d = Math.hypot(dx, dz);
  if (d < 0.05) return d;
  const m = Math.min(d, speed * dt);
  bot.x += (dx / d) * m; bot.z += (dz / d) * m;
  bot.x = clampToMap(bot.x); bot.z = clampToMap(bot.z);
  room.arenaClamp?.(bot);
  const near = collidersNear(bot.x, bot.z, 3);
  pushOutBoxes(bot, 0.4, bodyHeight(bot.pose), near);
  if (room.walls.size) pushOutWalls(bot, 0.4, bodyHeight(bot.pose), [...room.walls.values()]);
  bot.y = groundY(bot.x, bot.z, bot.y + 1);
  return d;
}

function pickGoal(room, bot) {
  const ai = bot.ai;
  if (room.cs) {
    // Clash Squad: hunt the nearest living enemy (aim for a spot around it, not exactly on top of it)
    let best = null; let bd = 1e9;
    for (const e of room.entities) {
      if (!e.alive || e.team === bot.team) continue;
      const d = Math.hypot(e.x - bot.x, e.z - bot.z);
      if (d < bd) { bd = d; best = e; }
    }
    if (best) {
      const a = room.rnd() * Math.PI * 2; const r = 3 + room.rnd() * 9;
      ai.goal = { x: clampToMap(best.x + Math.cos(a) * r), z: clampToMap(best.z + Math.sin(a) * r) };
      ai.goalT = room.t + 2 + room.rnd() * 2;
      return;
    }
  }
  const z = room.zoneNow();
  const toCenter = Math.hypot(bot.x - z.cx, bot.z - z.cz);
  // if outside (or near the edge of) the safe zone run inside; otherwise wander to a nearby point
  if (toCenter > z.r - 12 || (z.state === 'shrink' && toCenter > z.next.r)) {
    const a = room.rnd() * Math.PI * 2;
    const rr = Math.max(0, (z.state === 'shrink' ? z.next.r : z.r) - 15) * Math.sqrt(room.rnd());
    const cx = z.state === 'shrink' ? z.next.cx : z.cx; const cz = z.state === 'shrink' ? z.next.cz : z.cz;
    ai.goal = { x: cx + Math.cos(a) * rr, z: cz + Math.sin(a) * rr };
    ai.goalT = room.t + 25;
  } else {
    // a bot teammate of a real player sticks close to that player
    const mate = room.teams.get(bot.team)?.members.find((m) => !m.bot && m.alive && m.state === 'ground');
    if (mate) {
      const a = room.rnd() * Math.PI * 2; const dist = 4 + room.rnd() * 9;
      ai.goal = { x: clampToMap(mate.x + Math.cos(a) * dist), z: clampToMap(mate.z + Math.sin(a) * dist) };
      ai.goalT = room.t + 3 + room.rnd() * 3;
      return;
    }
    const a = room.rnd() * Math.PI * 2; const dist = 25 + room.rnd() * 55;
    ai.goal = { x: clampToMap(bot.x + Math.cos(a) * dist), z: clampToMap(bot.z + Math.sin(a) * dist) };
    ai.goalT = room.t + 6 + room.rnd() * 8;
  }
}

function canSee(room, bot, e) {
  const dist = Math.hypot(e.x - bot.x, e.z - bot.z);
  if (dist > 100) return false;
  if (e.character === 'wukong' && e.skillActive && e.firingFlagUntil < room.t && dist > 10) return false;
  const eye = { x: bot.x, y: bot.y + eyeHeight(bot.pose), z: bot.z };
  const hp = headPos(e);
  return hasLineOfSight(eye.x, eye.y, eye.z, e.x, e.y + 1.0, e.z) || hasLineOfSight(eye.x, eye.y, eye.z, hp.x, hp.y, hp.z);
}

export function botThink(room, bot, dt) {
  const ai = bot.ai;
  const t = room.t;
  if (room.cs && room.cs.state !== 'live') return; // Clash Squad: bots wait at the spawn during the countdown and after the round
  if (bot.state === 'plane') {
    if (t >= ai.jumpAt) room.jumpEntity(bot);
    return;
  }
  if (bot.state === 'air') {
    const dx = ai.land.x - bot.x; const dz = ai.land.z - bot.z;
    const d = Math.hypot(dx, dz) || 1;
    const gy = groundY(bot.x, bot.z, bot.y);
    if (!bot.chute && bot.y - gy < MOVE.openAlt) room.openChute(bot);
    const hs = bot.chute ? MOVE.chute * 0.8 : MOVE.dive * 0.85;
    const m = Math.min(d, hs * dt);
    bot.x = clampToMap(bot.x + (dx / d) * m); bot.z = clampToMap(bot.z + (dz / d) * m);
    bot.y -= (bot.chute ? MOVE.chuteV : MOVE.freefallV) * dt;
    bot.yaw = Math.atan2(dx, dz);
    if (bot.y <= groundY(bot.x, bot.z, bot.y + 2) + 0.3) {
      bot.y = groundY(bot.x, bot.z, bot.y + 2);
      room.landEntity(bot);
      ai.readyAt = t + 2 + room.rnd() * 4;
      giveLoadout(room, bot);
    }
    return;
  }
  if (bot.state !== 'ground' || t < ai.readyAt) return;
  if (bot.useUntil > t) return; // busy healing

  const gun = bot.inv.gun();
  // ---- target acquisition (staggered line-of-sight checks) ----
  if (t >= ai.nextLos) {
    ai.nextLos = t + 0.4 + room.rnd() * 0.2;
    let best = null; let bd = 1e9;
    for (const e of room.entities) {
      if (!e.alive || e.team === bot.team || e.state === 'plane') continue;
      const d = Math.hypot(e.x - bot.x, e.z - bot.z);
      if (d < bd && d < 100 && canSee(room, bot, e)) { bd = d; best = e; }
    }
    if (best) ai.lastSeen = { x: best.x, z: best.z, t };
    if (best && best !== ai.enemy) ai.engageAt = t + 0.25 + room.rnd() * 0.35;
    ai.enemy = best;
  }
  const en = ai.enemy && ai.enemy.alive && ai.enemy.state !== 'plane' ? ai.enemy : null;

  // ---- heal when safe ----
  if (!en && bot.hp < 55 && !bot.using) {
    if (bot.inv.count('medkit') > 0) { room.useItem(bot, 'medkit'); return; }
    if (bot.inv.count('bandage') > 0) { room.useItem(bot, 'bandage'); return; }
  }

  let wantX = bot.x; let wantZ = bot.z; let speed = MOVE.walk * 0.9;
  if (en) {
    const dx = en.x - bot.x; const dz = en.z - bot.z;
    const dist = Math.hypot(dx, dz) || 1;
    bot.yaw = Math.atan2(dx, dz);
    if (t > ai.strafeT) { ai.strafe = room.rnd() < 0.5 ? -1 : 1; ai.strafeT = t + 0.8 + room.rnd() * 1.6; }
    const px = -dz / dist; const pz = dx / dist;
    const ideal = gun && gun.id && WEAPONS[gun.id] ? Math.min(WEAPONS[gun.id].range * 0.5, 14) : 3;
    const fwd = dist > ideal + 6 ? 1 : dist < ideal - 6 ? -1 : 0;
    wantX = bot.x + (dx / dist) * fwd * 5 + px * ai.strafe * 3;
    wantZ = bot.z + (dz / dist) * fwd * 5 + pz * ai.strafe * 3;
    speed = MOVE.walk * 0.8;
    if (t < ai.fleeUntil) {
      // after dropping its single gloo wall the bot just runs away (no shooting), so it can be chased and killed
      bot.yaw = Math.atan2(-dx, -dz);
      wantX = bot.x - (dx / dist) * 10; wantZ = bot.z - (dz / dist) * 10;
      speed = MOVE.sprint * 0.9;
    } else if (bot.hp < 60 && t > ai.nextGloo && !(bot.walls?.length > 0)) {
      ai.nextGloo = t + 30;
      if (room.placeGloo(bot)?.ok) ai.fleeUntil = t + 5; // exactly ONE wall, then run
    }
    // hit and run: push in and shoot, sprint off to the side, then come back
    if (!ai.pushUntil || t > ai.pushUntil + 3) ai.pushUntil = t + 2.5 + room.rnd() * 1.5;
    else if (t > ai.pushUntil) { ai.runUntil = t + 1.5 + room.rnd(); ai.pushUntil = ai.runUntil + 2.5 + room.rnd() * 1.5; }
    const running = t < (ai.runUntil ?? 0) && t >= ai.fleeUntil;
    if (running) {
      wantX = bot.x - (dx / dist) * 7 + px * ai.strafe * 7; wantZ = bot.z - (dz / dist) * 7 + pz * ai.strafe * 7;
      bot.yaw = Math.atan2(wantX - bot.x, wantZ - bot.z);
      speed = MOVE.sprint * 0.9;
    }
    if (bot.hp < 50 && room.canUseSkill(bot)) room.useSkill(bot);

    if (t >= ai.engageAt && gun && t >= ai.fleeUntil && !running) {
      if (gun.mag <= 0 && !bot.reloading) { room.startReload(bot); }
      else if (!bot.reloading && t >= bot.nextShot && t >= ai.pauseUntil) {
        if (t > ai.burstUntil) { ai.burstUntil = t + 0.8 + room.rnd() * 1.4; ai.pauseUntil = 0; }
        const ws = weaponStats(gun);
        const head = room.rnd() < 0.25 * ai.skill;
        const tp = head ? headPos(en) : { x: en.x, y: en.y + 1.15, z: en.z };
        const eye = { x: bot.x, y: bot.y + eyeHeight(bot.pose), z: bot.z };
        const err = (1.5 + dist * 0.05) / ai.skill + (en.moving ? 1.2 : 0);
        const base = normalize3({ x: tp.x - eye.x, y: tp.y - eye.y, z: tp.z - eye.z });
        const a1 = (room.rnd() - 0.5) * 2 * err * (Math.PI / 180);
        const a2 = (room.rnd() - 0.5) * 2 * err * (Math.PI / 180);
        const dir = normalize3({ x: base.x + Math.cos(bot.yaw) * a1, y: base.y + a2, z: base.z - Math.sin(bot.yaw) * a1 });
        room.botFire(bot, dir);
        if (t > ai.burstUntil) ai.pauseUntil = t + 0.4 + room.rnd() * 0.8;
        void ws;
      }
    }
  } else {
    if (ai.lastSeen && t - ai.lastSeen.t < 6) { // lost sight of an enemy: go to where it was last seen
      if (Math.hypot(ai.lastSeen.x - bot.x, ai.lastSeen.z - bot.z) < 4) ai.lastSeen = null;
      else { ai.goal = { x: ai.lastSeen.x, z: ai.lastSeen.z }; ai.goalT = t + 1; speed = MOVE.sprint * 0.85; }
    }
    if (!ai.goal || t > ai.goalT || Math.hypot(ai.goal.x - bot.x, ai.goal.z - bot.z) < 2) pickGoal(room, bot);
    wantX = ai.goal.x; wantZ = ai.goal.z;
    bot.yaw = Math.atan2(wantX - bot.x, wantZ - bot.z);
    if (gun && gun.mag < WEAPONS[gun.id].mag * 0.4 && !bot.reloading && (bot.inv.ammo[WEAPONS[gun.id].ammo] ?? 0) > 0) room.startReload(bot);
  }

  const before = { x: bot.x, z: bot.z };
  step(room, bot, wantX, wantZ, speed, dt);
  bot.moving = Math.hypot(bot.x - before.x, bot.z - before.z) > 0.01;
  // stuck detection: pick a new goal when blocked by a wall for too long
  if (!en) {
    if (Math.hypot(bot.x - ai.lx, bot.z - ai.lz) < speed * dt * 0.25) ai.stuckT += dt; else ai.stuckT = 0;
    ai.lx = bot.x; ai.lz = bot.z;
    if (ai.stuckT > 1.2) { ai.goal = null; ai.stuckT = 0; pickGoal(room, bot); }
  }
  void MAP_HALF;
}
