// One battle royale match. The server is authoritative for: positions (validated), health, armor,
// inventories, shooting, damage, loot, crates, gloo walls, skills, safe zone and the winner.
import { C2G, G2C } from '../shared/events.js';
import { canUseEmote } from './events.js';
import { emoteById } from '../shared/royale.js';
import { CHARACTERS, SKINS, EMOTES, matchRewards, rankFromRp } from '../shared/config.js';
import { WEAPONS, ITEMS, ATTACHMENTS, AMMO_TYPES, LOOT_GUNS } from '../shared/weapons.js';
import {
  PLANE, MOVE, POSE, HP, GLOO, BODY, TICK_HZ, MEDKIT_MAX, MEDKIT_DRIP_SEC, planeAt, planZone, zoneAt, bodyHeight, weaponStats, mulberry32, ZONE,
} from '../shared/game.js';
import { getWorld, groundY, collidersNear, clampToMap, MAP_HALF, setMap, isMapId, DEFAULT_MAP, ZONE_CENTER_LIMIT } from '../shared/map.js';
import { pushOutBoxes, pushOutWalls } from '../shared/physics.js';
import { Entity, Inventory, WEAPON_LIST } from './entity.js';
import { CS, arenaById, arenaCenter, arenaZone, csSpawns, clampToArena, csRewards } from '../shared/cs.js';
import { LootSystem } from './lootSystem.js';
import { fireGun, meleeHit, explode, headPos, setHumansAllied } from './combat.js';
import { botName, newBotAI, botThink } from './bots.js';

const SNAP_AOI = 230;
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
const r2 = (v) => Math.round(v * 100) / 100;

export class GameRoom {
  /**
   * @param o.humans [{ userId, teamId, profile: { username, avatar, skin, character, level, weapon, settings } }]
   * @param o.emit   { to(userId, ev, payload) }
   * @param o.hooks  { onFinish(userId, result), onEmpty(room) }
   */
  constructor(o) {
    this.id = o.id;
    this.mapId = isMapId(o.mapId) ? o.mapId : DEFAULT_MAP; // which battle royale map this match is played on
    setMap(this.mapId);
    this.mode = o.mode;
    this.env = o.env;
    this.teamSize = o.teamSize;
    this.targetPlayers = o.target;
    this.cfg = { zoneSpeed: 1, crateTtl: 180, readyTimeout: 15, disconnectGrace: 60, endLinger: 90, humansAllied: false, botsCantKill: true, ...(o.cfg ?? {}) };
    // Clash Squad (rounds on a small arena). null = battle royale.
    this.cs = null;
    if (o.cs) {
      this.cs = { arena: arenaById(o.cs.arena), custom: !!o.cs.custom, round: 0, state: 'loading', until: 0, score: { 1: 0, 2: 0 }, over: false, winner: 0, history: [] };
      this.cfg.humansAllied = false; // CS is always team vs team, real players included
      this.cfg.botsCantKill = false; // bots really fight in CS
      this.cfg.endLinger = Math.min(this.cfg.endLinger, 60);
    } else setHumansAllied(this.cfg.humansAllied);
    this.emit = o.emit;
    this.hooks = o.hooks ?? {};
    this.rnd = o.rnd ?? mulberry32((Date.now() ^ (Math.random() * 1e9)) >>> 0);
    this.world = getWorld();

    this.phase = 'loading'; // loading -> plane -> playing -> ended
    this.t = 0; // seconds since the airplane took off
    this.loadT = 0;
    this.endedAt = -1;
    this.tickNo = 0;

    this.entities = [];
    this.byId = new Map();
    this.byIndex = new Map();
    this.byUser = new Map();
    this.teams = new Map();
    this.walls = new Map();
    this.grenades = [];
    this.loot = new LootSystem(this.rnd, { crateTtl: this.cfg.crateTtl });
    this.seq = 1;
    this.lastAliveKey = '';
    this.zoneKey = '';
    this.zoneTick = 0;
    this.zoneCache = null;
    this.deaths = 0;

    // flight plan + safe-zone plan
    const ang = this.rnd() * Math.PI * 2;
    const dx = Math.cos(ang); const dz = Math.sin(ang);
    const off = (this.rnd() - 0.5) * 160;
    this.plan = { cx: -dz * off, cz: dx * off, dx, dz };
    this.zoneCenters = planZone(this.rnd, ZONE_CENTER_LIMIT);
    this.zoneT0 = PLANE.DURATION + 25;

    this.#createEntities(o.humans, o.botCount ?? 0);
    if (!this.cs) this.loot.populate(this.world.lootPoints); // CS has no loot: everybody gets a fixed loadout each round
  }

  // ---------------------------------------------------------------- setup
  #createEntities(humans, botCount) {
    let maxTeam = 0;
    for (const h of humans) {
      maxTeam = Math.max(maxTeam, h.teamId);
      const p = h.profile;
      const e = new Entity({
        id: `p${h.userId}`, name: p.username, bot: false, team: h.teamId, character: p.character ?? 'fauji',
        skin: p.skin, avatar: p.avatar, level: p.level, userId: h.userId,
      });
      e.oneTap = !!p.settings?.oneTap;
      e.csWeapon = p.weapon;
      e.inv.makeUnlimited(); // unlimited ammo for every real player
      // starting loadout = the weapon equipped in the lobby (+ two magazines)
      const w = WEAPONS[p.weapon];
      if (w) {
        if (w.type === 'melee') e.inv.melee = w.id;
        else { e.inv.add({ kind: 'weapon', id: w.id, count: 1, mag: w.mag }); e.inv.add({ kind: 'ammo', id: w.ammo, count: w.mag * 3 }); }
      }
      this.#register(e);
    }
    const makeBot = (i, team) => {
      const e = new Entity({
        id: `b${i}`, name: botName(i), bot: true, team, character: this.rnd() < 0.5 ? 'fauji' : 'wukong',
        skin: ['jungle_commando', 'desert_storm', 'himalayan_guard', 'night_raider', 'crimson_strike'][Math.floor(this.rnd() * 5)],
        avatar: 'wolf', level: 1 + Math.floor(this.rnd() * 40),
      });
      newBotAI(this, e, i);
      this.#register(e);
    };
    let bi = 0;
    if (this.cs) {
      // two teams (1 and 2) of `teamSize`; empty seats are bots (real players are always preferred)
      const per = { 1: 0, 2: 0 };
      for (const h of humans) per[h.teamId] = (per[h.teamId] ?? 0) + 1;
      for (const tid of [1, 2]) for (let k = per[tid]; k < this.teamSize && bi < botCount; k += 1) { makeBot(bi, tid); bi += 1; }
      for (const e of this.entities) { e.csFight = true; if (!this.teams.has(e.team)) this.teams.set(e.team, { id: e.team, members: [], place: null }); this.teams.get(e.team).members.push(e); }
      return;
    }
    // 1) Duo / Squad: empty seats in a team of real players are filled with bot TEAMMATES (so a squad is always 4 strong).
    if (this.teamSize > 1) {
      const sizes = new Map();
      for (const h of humans) sizes.set(h.teamId, (sizes.get(h.teamId) ?? 0) + 1);
      for (const [teamId, n] of sizes) {
        for (let k = n; k < this.teamSize && bi < botCount; k += 1) { makeBot(bi, teamId); bi += 1; }
      }
    }
    // 2) every other bot is an ENEMY, in full teams
    let team = maxTeam;
    for (let j = 0; bi < botCount; bi += 1, j += 1) {
      if (j % this.teamSize === 0) team += 1;
      makeBot(bi, team);
    }
    for (const e of this.entities) {
      if (!this.teams.has(e.team)) this.teams.set(e.team, { id: e.team, members: [], place: null });
      this.teams.get(e.team).members.push(e);
    }
  }

  #register(e) {
    this.entities.push(e);
    this.byId.set(e.id, e);
    this.byIndex.set(e.i, e);
    if (e.userId != null) this.byUser.set(e.userId, e);
  }

  get humans() { return this.entities.filter((e) => !e.bot); }
  liveHumans() { return this.entities.filter((e) => !e.bot && e.connected && !e.left); }

  toUser(e, ev, payload) { if (e && !e.bot && e.connected) this.emit.to(e.userId, ev, payload); }

  toAll(ev, payload) { for (const e of this.entities) if (!e.bot) this.toUser(e, ev, payload); }

  toNear(x, z, range, ev, payload) {
    for (const e of this.entities) {
      if (e.bot || !e.connected) continue;
      if (Math.hypot(e.x - x, e.z - z) <= range || !e.alive) this.emit.to(e.userId, ev, payload);
    }
  }

  zoneNow() {
    if (this.zoneCache && this.zoneCache.tick === this.tickNo) return this.zoneCache.z;
    const z = zoneAt(this.zoneCenters, (this.t - this.zoneT0) * this.cfg.zoneSpeed);
    this.zoneCache = { tick: this.tickNo, z };
    return z;
  }

  // ---------------------------------------------------------------- init payloads
  initFor(e) {
    setMap(this.mapId);
    return {
      matchId: this.id, mode: this.mode, env: this.env, bmap: this.mapId, you: e.i, phase: this.phase, t: this.t,
      gameType: this.cs ? 'cs' : 'br', cs: this.cs ? this.#csView(e) : null,
      roster: this.entities.map((x) => ({ i: x.i, n: x.name, tm: x.team, c: x.character, s: x.skin, r: x.bot ? 0 : 1, lv: x.level, av: x.avatar })),
      plan: this.plan,
      zone: { centers: this.zoneCenters, t0: this.zoneT0, speed: this.cfg.zoneSpeed },
      loot: [...this.loot.floor.values()].map(LootSystem.view),
      crates: [...this.loot.crates.values()].map(LootSystem.viewCrate),
      walls: [...this.walls.values()].map((w) => this.#wallView(w)),
      alive: this.#aliveCounts(),
      weapons: WEAPON_LIST,
      you_: this.#youView(e),
    };
  }

  #wallView(w) { return { id: w.id, o: w.owner, x: r2(w.x), y: r2(w.y), z: r2(w.z), yaw: r2(w.yaw), hp: Math.round(w.hp), a: r2(Math.max(0, this.t - (w.born ?? this.t))) }; }

  #aliveCounts() {
    let players = 0; let humans = 0;
    const teams = new Set();
    for (const e of this.entities) if (e.alive) { players += 1; teams.add(e.team); if (!e.bot) humans += 1; }
    const out = { p: players, tm: teams.size, hu: humans };
    if (this.cs) out.a = [1, 2].map((id) => (this.teams.get(id)?.members ?? []).filter((m) => m.alive).length);
    return out;
  }

  #youView(e) {
    const ch = CHARACTERS.find((c) => c.id === e.character);
    return {
      hp: Math.round(e.hp), shield: Math.round(e.shield), inv: e.inv.view(), st: e.state, pose: e.pose,
      kills: e.kills, dmg: Math.round(e.damage), reloading: e.reloading ? e.reloadUntil - this.t : 0,
      skill: { c: e.character, on: e.skillActive ? e.skillUntil - this.t : 0, cd: Math.max(0, e.skillReadyAt - this.t), dur: ch.duration, cool: ch.cooldown },
      team: e.team,
    };
  }

  // ---------------------------------------------------------------- client events
  handle(userId, ev, p, ack = () => {}) {
    setMap(this.mapId);
    const e = this.byUser.get(userId);
    if (!e) return ack({ ok: false, error: 'Not in this match.' });
    p = p ?? {};
    switch (ev) {
      case C2G.READY: return this.#onReady(e, ack);
      case C2G.JUMP: if (e.state === 'plane' && this.phase === 'plane') this.jumpEntity(e); return ack({ ok: true });
      case C2G.CHUTE: if (e.state === 'air' && !e.chute && e.y - groundY(e.x, e.z, e.y) > 12) this.openChute(e); return ack({ ok: true });
      case C2G.MOVE: return this.#onMove(e, p);
      case C2G.SHOOT: return this.#onShoot(e, p);
      case C2G.RELOAD: this.startReload(e); return ack({ ok: true });
      case C2G.SWITCH: return this.#onSwitch(e, p);
      case C2G.PICKUP: return ack(this.#onPickup(e, p));
      case C2G.DROP: return ack(this.#onDrop(e, p));
      case C2G.USE: return ack(this.useItem(e, String(p.item ?? '')));
      case C2G.THROW: return ack(this.#onThrow(e, p));
      case C2G.GLOO: return ack(this.placeGloo(e));
      case C2G.SKILL: return ack(this.useSkill(e));
      case C2G.EMOTE: return ack(this.#onEmote(e, p));
      case C2G.REVIVE: return ack(this.#onRevive(e, p));
      case C2G.ATTACH: return ack(this.#onAttach(e, p));
      case C2G.DETACH: return ack(this.#onDetach(e, p));
      case C2G.CRATE_OPEN: return ack(this.#onCrateOpen(e, p));
      case C2G.CRATE_TAKE: return ack(this.#onCrateTake(e, p));
      case C2G.SETTINGS: e.oneTap = p.oneTap === true; return ack({ ok: true });
      case C2G.VOICE: {
        const to = this.entities.find((x) => x.i === p.to && x !== e && !x.bot && !x.left);
        if (to && p.d) this.toUser(to, G2C.VOICE, { from: e.i, d: p.d });
        return ack({ ok: true });
      }
      case C2G.LEAVE: this.leave(e); return ack({ ok: true });
      default: return ack({ ok: false, error: 'Unknown event.' });
    }
  }

  #onReady(e, ack) {
    e.ready = true;
    e.connected = true;
    ack({ ok: true, init: this.initFor(e) });
    if (this.phase === 'loading' && this.humans.every((h) => h.ready || !h.connected)) this.#startPlane();
  }

  #startPlane() {
    if (this.phase !== 'loading') return;
    if (this.cs) return this.#csBegin();
    this.phase = 'plane';
    this.t = 0;
    const p0 = planeAt(this.plan, 0);
    for (const e of this.entities) {
      e.x = p0.x + (this.rnd() - 0.5) * 6; e.z = p0.z + (this.rnd() - 0.5) * 6; e.y = PLANE.ALT - 3;
      e.state = 'plane'; e.pose = POSE.PLANE;
    }
    this.toAll(G2C.PHASE, { phase: 'plane', t: 0, plan: this.plan });
  }

  /** Connection came back during a match. */
  onReconnect(userId) {
    setMap(this.mapId);
    const e = this.byUser.get(userId);
    if (!e || e.left) return false;
    e.connected = true; e.dcAt = -1; e.dirty = true;
    this.emit.to(userId, G2C.INIT, this.initFor(e));
    return true;
  }

  onDisconnect(userId) {
    setMap(this.mapId);
    const e = this.byUser.get(userId);
    if (!e) return;
    e.connected = false;
    e.dcAt = this.t;
    if (e.reviving) e.reviving = null;
  }

  // ---------------------------------------------------------------- airplane / parachute
  jumpEntity(e) {
    if (e.state !== 'plane') return;
    const p = planeAt(this.plan, this.t);
    e.x = p.x + (this.rnd() - 0.5) * 2; e.z = p.z + (this.rnd() - 0.5) * 2; e.y = PLANE.ALT - 4;
    e.state = 'air'; e.pose = POSE.FREEFALL; e.chute = false; e.lastMoveT = this.t;
    e.dirty = true;
  }

  openChute(e) {
    if (e.state !== 'air' || e.chute) return;
    e.chute = true; e.pose = POSE.CHUTE; e.dirty = true;
  }

  landEntity(e) {
    e.state = 'ground'; e.pose = POSE.STAND; e.chute = false; e.landedAt = this.t; e.dirty = true;
  }

  // ---------------------------------------------------------------- movement (validated)
  #onMove(e, m) {
    if (!e.alive || e.state === 'plane' || this.phase === 'ended') return;
    if (this.cs && this.cs.state !== 'live' && this.cs.state !== 'over') return; // frozen at the spawn during the countdown
    const x = num(m.x, NaN); const y = num(m.y, NaN); const z = num(m.z, NaN);
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return;
    const dt = Math.min(0.5, Math.max(0.03, this.t - e.lastMoveT));
    const dx = x - e.x; const dz = z - e.z;
    const horiz = Math.hypot(dx, dz);
    let maxH; let ok = true;

    if (e.state === 'air') {
      maxH = (e.chute ? MOVE.chute : MOVE.dive) * 1.5;
      const dy = y - e.y;
      const maxDown = (e.chute ? MOVE.chuteV * 2.2 : MOVE.freefallV * 1.5) * dt + 1;
      if (dy > 0.8 || -dy > maxDown) ok = false;
    } else {
      const base = e.state === 'down' ? 1.6 : e.pose === POSE.PRONE ? MOVE.prone : e.pose === POSE.CROUCH ? MOVE.crouch : MOVE.sprint;
      maxH = base * (e.skillActive && e.character === 'wukong' ? 1.2 : 1) * (e.skillActive && e.character === 'cheetah' ? (CHARACTERS.find((c) => c.id === 'cheetah')?.speed ?? 1) : 1) * (SKINS.find((s) => s.id === e.skin)?.speed ?? 1) * 1.5;
    }
    if (horiz > maxH * dt + 0.9) ok = false;

    if (!ok) { this.toUser(e, G2C.CORRECT, { x: r2(e.x), y: r2(e.y), z: r2(e.z) }); e.lastMoveT = this.t; return; }

    e.moving = horiz > 0.03;
    e.x = clampToMap(x); e.z = clampToMap(z);
    this.arenaClamp(e);
    e.yaw = num(m.yaw, e.yaw);
    e.pitch = Math.max(-1.5, Math.min(1.5, num(m.pitch, e.pitch)));
    e.aiming = m.aim === 1;
    e.lastMoveT = this.t;

    if (e.state === 'air') {
      e.y = y;
      const gy = groundY(e.x, e.z, e.y + 1);
      if (e.y <= gy + 0.35) { e.y = gy; this.landEntity(e); }
      return;
    }
    // ground: pose from the client (stand / crouch / prone), height snapped to the terrain
    if (e.state === 'ground') {
      const p = m.pose | 0;
      e.pose = p === POSE.CROUCH || p === POSE.PRONE ? p : POSE.STAND;
    }
    const gy = groundY(e.x, e.z, e.y + 1);
    e.y = y < gy - 0.8 || y > gy + 2.6 ? gy : Math.max(y, gy);
    // only tell the client when its height is really wrong (rounding noise used to trigger this on ~1/3 of packets = rubber-banding)
    if (Math.abs(e.y - y) > 0.6) this.toUser(e, G2C.CORRECT, { x: r2(e.x), y: r2(e.y), z: r2(e.z) });

    // never walk through walls, even if a modified client says so
    const bx = e.x; const bz = e.z;
    pushOutBoxes(e, BODY.radius, bodyHeight(e.pose), collidersNear(e.x, e.z, 3));
    if (this.walls.size) pushOutWalls(e, BODY.radius, bodyHeight(e.pose), [...this.walls.values()]);
    if (Math.hypot(e.x - bx, e.z - bz) > 0.8) this.toUser(e, G2C.CORRECT, { x: r2(e.x), y: r2(e.y), z: r2(e.z) });
    if (e.using && e.moving && e.pose === POSE.PRONE) this.#cancelUse(e);
  }

  // ---------------------------------------------------------------- weapons
  #onSwitch(e, p) {
    if (e.state !== 'ground') return;
    const s = p.slot | 0;
    if (s < 0 || s > 2 || s === e.inv.active) return;
    if (s < 2 && !e.inv.guns[s]) return;
    e.inv.active = s;
    e.reloading = false; e.nextShot = Math.max(e.nextShot, this.t + 0.3);
    this.#cancelUse(e);
    e.dirty = true;
  }

  startReload(e) {
    if (e.state !== 'ground' || e.reloading) return false;
    const g = e.inv.gun();
    if (!g) return false;
    const ws = weaponStats(g);
    if (g.mag >= ws.mag || (!e.inv.unlimited && (e.inv.ammo[ws.ammo] ?? 0) <= 0)) return false;
    e.reloading = true; e.reloadUntil = this.t + ws.reload;
    this.#cancelUse(e);
    e.dirty = true;
    return true;
  }

  #onShoot(e, p) {
    if (e.state !== 'ground' || this.phase === 'ended') return;
    if (this.cs && this.cs.state !== 'live') return;
    const dir = { x: num(p.dx), y: num(p.dy), z: num(p.dz) };
    if (Math.abs(dir.x) + Math.abs(dir.y) + Math.abs(dir.z) < 1e-6) return;
    e.aiming = p.aim === 1;
    this.botFire(e, dir);
  }

  /** Shared fire routine for humans and bots: validates ammo + fire rate, then runs the hit scan. */
  botFire(e, dir) {
    const t = this.t;
    if (e.state !== 'ground') return false;
    if (this.cs && this.cs.state !== 'live') return false;
    if (e.inv.active === 2) {
      if (t < e.nextShot - 0.03) return false;
      const w = WEAPONS[e.inv.melee];
      e.nextShot = t + 60 / w.rpm;
      this.#cancelUse(e);
      meleeHit(this, e, dir);
      this.#fx(e, { w: WEAPON_LIST.indexOf(w.id), melee: 1, o: [r2(e.x), r2(e.y + 1.3), r2(e.z)], tr: [] }, 40);
      return true;
    }
    const g = e.inv.gun();
    if (!g || e.reloading) return false;
    if (g.mag <= 0) { this.startReload(e); return false; }
    const ws = weaponStats(g);
    if (t < e.nextShot - 0.03) return false;
    g.mag -= 1;
    e.nextShot = t + 60 / ws.rpm;
    e.firingFlagUntil = t + 0.25;
    e.revealUntil = t + 1.5;
    this.#cancelUse(e);
    const res = fireGun(this, e, dir);
    this.#fx(e, { w: WEAPON_LIST.indexOf(g.id), o: [r2(res.origin.x), r2(res.origin.y), r2(res.origin.z)], tr: res.tracers, sup: ws.suppressed ? 1 : 0 }, ws.suppressed ? 45 : 170);
    if (g.mag <= 0 && (e.inv.ammo[ws.ammo] ?? 0) > 0) this.startReload(e);
    e.dirty = true;
    return true;
  }

  #fx(e, payload, range) {
    this.toNear(e.x, e.z, range, G2C.SHOT, { i: e.i, ...payload });
  }

  // ---------------------------------------------------------------- damage / death
  applyDamage(target, attacker, dmg, opts = {}) {
    if (!target.alive || this.phase === 'ended' || dmg <= 0) return 0;
    if (this.cs && this.cs.state !== 'live') return 0; // nobody can be hurt during the countdown / after the round is decided
    if (attacker && attacker !== target) {
      if (attacker.team === target.team && !opts.explosion) return 0;
      if (this.cfg.humansAllied && !attacker.bot && !target.bot) return 0; // real players are never enemies
    }
    if (attacker === target && opts.explosion) dmg *= 0.4;
    let d = dmg;
    const spare = this.cfg.botsCantKill && attacker?.bot && !target.bot; // a bot can never finish a real player
    if (target.state === 'down') {
      if (spare) d = Math.min(d, Math.max(0, target.hp - 1));
      target.hp -= d;
    } else {
      if (target.skillActive && target.character === 'fauji') d *= 0.7;
      if (target.shield > 0 && !opts.zone) { const a = Math.min(target.shield, d); target.shield -= a; d -= a; }
      if (!opts.zone) {
        if (opts.head && target.inv.helmet) d *= 1 - ITEMS[`helmet_${target.inv.helmet}`].reduction;
        else if (!opts.head && target.inv.armor) {
          const a = target.inv.armor;
          const absorb = Math.min(a.hp, d * ITEMS[`vest_${a.lvl}`].reduction);
          a.hp -= absorb; d -= absorb;
          if (a.hp <= 0.5) target.inv.armor = null;
        }
      }
      if (spare) d = Math.min(d, Math.max(0, target.hp - 1));
      target.hp -= d;
    }
    target.dirty = true;
    target.lastHitBy = attacker ?? target.lastHitBy;
    this.#cancelUse(target);
    if (target.reviving) target.reviving = null;
    const killed = target.hp <= 0;
    if (attacker && attacker !== target) {
      attacker.damage += d;
      attacker.roundDamage = (attacker.roundDamage ?? 0) + d;
      attacker.dirty = true;
      this.toUser(attacker, G2C.HIT, { i: target.i, d: Math.round(d), h: opts.head ? 1 : 0, k: killed ? 1 : 0 });
    }
    this.toUser(target, G2C.DAMAGED, { d: Math.round(d), x: attacker ? r2(attacker.x) : null, z: attacker ? r2(attacker.z) : null, zone: opts.zone ? 1 : 0 });

    if (killed) {
      if (this.cs || target.state === 'down' || !this.#hasLiveMate(target)) this.#kill(target, attacker, opts.weapon, !!opts.head); // CS: no knock-down, a lost fight is a kill
      else this.#knock(target, attacker);
    }
    return d;
  }

  #hasLiveMate(e) {
    if (this.teamSize <= 1) return false;
    return this.teams.get(e.team).members.some((m) => m !== e && m.alive);
  }

  #knock(e, attacker) {
    e.state = 'down'; e.pose = POSE.DOWN; e.hp = HP.downHp; e.shield = 0;
    e.reloading = false; e.reviving = null; e.downBy = attacker;
    e.dirty = true;
    this.toAll(G2C.DOWN, { i: e.i, by: attacker?.i ?? -1 });
  }

  #kill(e, killer, weaponId, head) {
    if (!e.alive) return;
    this.#cancelUse(e);
    if (e.skillActive) this.#endSkill(e);
    killer = killer && killer !== e ? killer : (e.downBy && e.downBy !== e ? e.downBy : null);
    e.state = 'dead'; e.pose = POSE.DEAD; e.hp = 0; e.shield = 0; e.diedAt = this.t; e.reviving = null; e.reloading = false;
    e.dirty = true;
    this.deaths += 1;
    // crate holding the REAL inventory of the eliminated player
    const crate = this.cs ? null : this.loot.createCrate(e, this.t);
    e.inv = new (e.inv.constructor)();
    if (crate) this.toAll(G2C.CRATE_ADD, LootSystem.viewCrate(crate));
    if (killer) { killer.kills += 1; killer.dirty = true; }
    this.toAll(G2C.KILL, {
      k: killer?.i ?? -1, kn: killer?.name ?? null, kr: killer && !killer.bot ? 1 : 0,
      v: e.i, vn: e.name, vr: e.bot ? 0 : 1, w: weaponId ? WEAPON_LIST.indexOf(weaponId) : -1, wn: weaponId ? null : (killer ? 'fall' : 'zone'),
      h: head ? 1 : 0, kc: killer?.kills ?? 0,
    });
    if (this.cs) { this.#broadcastAlive(); this.#csCheck(); return; }
    // team eliminated?
    const team = this.teams.get(e.team);
    if (team.members.every((m) => !m.alive)) {
      const aliveTeams = [...this.teams.values()].filter((t) => t.place == null && t.members.some((m) => m.alive)).length;
      team.place = aliveTeams + 1;
      for (const m of team.members) if (!m.bot) this.#finish(m, false);
    }
    this.#broadcastAlive();
    this.#checkEnd();
  }

  #broadcastAlive() {
    const a = this.#aliveCounts();
    const key = `${a.p}/${a.tm}/${a.hu}/${a.a ?? ''}`;
    if (key !== this.lastAliveKey) { this.lastAliveKey = key; this.toAll(G2C.ALIVE, a); }
  }

  #checkEnd() {
    if (this.phase === 'ended' || this.phase === 'loading') return;
    const alive = [...this.teams.values()].filter((t) => t.members.some((m) => m.alive));
    const humansAlive = this.entities.some((e) => !e.bot && e.alive);
    const humanTeams = new Set(this.humans.map((h) => h.team));
    const onlyHumansLeft = this.cfg.humansAllied && humansAlive && !this.entities.some((e) => e.bot && e.alive && !humanTeams.has(e.team));
    if (onlyHumansLeft) return this.#endMatch(alive); // every surviving real player wins together
    if (alive.length <= 1 || !humansAlive) this.#endMatch(alive.length === 1 ? alive[0] : null);
  }

  #endMatch(winner) {
    if (this.phase === 'ended') return;
    this.phase = 'ended';
    this.endedAt = this.t;
    const winners = Array.isArray(winner) ? winner : (winner ? [winner] : []);
    for (const w of winners) w.place = 1;
    this.toAll(G2C.PHASE, { phase: 'ended', t: this.t, winner: winners[0]?.id ?? null });
    for (const e of this.humans) if (!e.finished) this.#finish(e, winners.some((w) => w.id === e.team));
  }

  #finish(e, won) {
    if (e.finished) return;
    if (this.cs) return this.#csFinish(e, won);
    e.finished = true;
    const team = this.teams.get(e.team);
    const placement = won ? 1 : (team.place ?? this.#aliveCounts().tm + 1);
    const survived = Math.max(0, Math.round(((e.diedAt >= 0 ? e.diedAt : this.t)) - (PLANE.DURATION * 0.4)));
    const totalTeams = this.teams.size;
    const rewards = matchRewards({ placement, kills: e.kills, survivedSec: survived, won, totalPlayers: totalTeams });
    const top = this.entities.slice().sort((a, b) => b.kills - a.kills || b.damage - a.damage).slice(0, 5)
      .map((x) => ({ n: x.name, k: x.kills, r: x.bot ? 0 : 1, me: x === e ? 1 : 0 }));
    const result = { placement, teams: totalTeams, kills: e.kills, damage: Math.round(e.damage), survived, won, rewards, top };
    let rank = null;
    try { rank = this.hooks.onFinish?.(e.userId, result) ?? null; } catch (err) { console.error('[room] onFinish failed', err); }
    this.toUser(e, G2C.END, { ...result, rank });
  }

  leave(e) {
    setMap(this.mapId);
    if (e.left) return;
    if (e.alive && this.phase !== 'ended') this.#kill(e, null, null, false);
    e.left = true;
    if (this.cs && this.phase !== 'ended') {
      // a team whose real players have all left forfeits the match
      const mates = this.teams.get(e.team).members.filter((m) => !m.bot && !m.left);
      const foes = this.humans.filter((m) => m.team !== e.team && !m.left);
      if (!mates.length && foes.length) this.#csEndMatch(e.team === 1 ? 2 : 1, true);
    }
    this.#finish(e, false);
    if (!this.entities.some((x) => !x.bot && !x.left)) this.hooks.onEmpty?.(this);
  }

  // ---------------------------------------------------------------- items
  #cancelUse(e) {
    if (e.using) { e.using = null; e.useUntil = 0; this.toUser(e, G2C.USING, { id: null }); e.dirty = true; }
  }

  useItem(e, id) {
    if (e.state !== 'ground') return { ok: false, error: 'Cannot use items now.' };
    const def = ITEMS[id];
    if (!def || (def.kind !== 'heal' && def.kind !== 'boost')) return { ok: false, error: 'Cannot use that.' };
    if (e.inv.count(id) <= 0) return { ok: false, error: 'You have none.' };
    if (e.hp >= HP.max) return { ok: false, error: 'Health is full.' };
    if (e.using) return { ok: false, error: 'Already healing.' };
    e.using = id; e.useUntil = this.t + def.useTime; e.reloading = false;
    this.toUser(e, G2C.USING, { id, dur: def.useTime });
    e.dirty = true;
    return { ok: true };
  }

  #onPickup(e, p) {
    if (e.state !== 'ground') return { ok: false, error: 'Cannot pick up now.' };
    const it = this.loot.floor.get(p.id | 0);
    if (!it) return { ok: false, error: 'Item is gone.' };
    if (Math.hypot(it.x - e.x, it.z - e.z) > 3.2 || Math.abs(it.y - e.y) > 3) return { ok: false, error: 'Too far away.' };
    const res = e.inv.add(this.loot.entryOf(it));
    if (res.taken <= 0 && !res.drops.length) return { ok: false, error: res.reason ?? 'Cannot pick up.' };
    if (res.taken >= it.count) { this.loot.floor.delete(it.id); this.toAll(G2C.LOOT_DEL, it.id); }
    else { it.count -= res.taken; this.toAll(G2C.LOOT_SET, [it.id, it.count]); }
    this.#dropEntries(e, res.drops);
    e.dirty = true;
    return { ok: true, taken: res.taken, kind: it.kind, id: it.ref };
  }

  #dropEntries(e, entries) {
    let n = 0;
    for (const en of entries) {
      const a = e.yaw + 1.2 + n * 1.1; n += 1;
      const pos = { x: e.x + Math.sin(a) * 1.1, y: e.y + 0.35, z: e.z + Math.cos(a) * 1.1 };
      const it = this.loot.addFloor(en, pos);
      this.toAll(G2C.LOOT_ADD, LootSystem.view(it));
    }
  }

  #onDrop(e, p) {
    if (e.state !== 'ground') return { ok: false };
    const inv = e.inv;
    const kind = String(p.kind);
    const out = [];
    if (kind === 'gun') {
      const s = p.slot | 0; const g = inv.guns[s];
      if (!g) return { ok: false };
      out.push({ kind: 'weapon', id: g.id, count: 1, mag: g.mag, att: g.att });
      inv.guns[s] = null;
      if (inv.active === s) inv.active = inv.guns[1 - s] ? 1 - s : 2;
    } else if (kind === 'item') {
      const id = String(p.id); const have = inv.count(id);
      const n = Math.min(have, Math.max(1, p.n | 0 || have));
      if (!n) return { ok: false };
      inv.items[id] = have - n; out.push({ kind: 'item', id, count: n });
    } else if (kind === 'ammo') {
      if (inv.unlimited) return { ok: false };
      const id = String(p.id); const have = inv.ammo[id] ?? 0;
      const n = Math.min(have, Math.max(1, p.n | 0 || have));
      if (!n) return { ok: false };
      inv.ammo[id] = have - n; out.push({ kind: 'ammo', id, count: n });
    } else if (kind === 'armor' && inv.armor) {
      out.push({ kind: 'item', id: `vest_${inv.armor.lvl}`, count: 1, hp: inv.armor.hp }); inv.armor = null;
    } else if (kind === 'helmet' && inv.helmet) {
      out.push({ kind: 'item', id: `helmet_${inv.helmet}`, count: 1 }); inv.helmet = 0;
    } else if (kind === 'attach') {
      const i = inv.atts.indexOf(String(p.id));
      if (i < 0) return { ok: false };
      inv.atts.splice(i, 1); out.push({ kind: 'attach', id: String(p.id), count: 1 });
    } else return { ok: false };
    this.#dropEntries(e, out);
    e.reloading = false;
    e.dirty = true;
    return { ok: true };
  }

  #onAttach(e, p) {
    const g = e.inv.guns[p.slot | 0];
    const id = String(p.att);
    const idx = e.inv.atts.indexOf(id);
    const def = ATTACHMENTS[id];
    if (!g || idx < 0 || !def) return { ok: false, error: 'Cannot attach.' };
    const w = WEAPONS[g.id];
    if (def.slot === 'muzzle' && (w.type === 'shotgun' || w.type === 'melee')) return { ok: false, error: 'Not compatible.' };
    if (def.slot === 'grip' && (w.type === 'pistol' || w.type === 'shotgun')) return { ok: false, error: 'Not compatible.' };
    e.inv.atts.splice(idx, 1);
    if (g.att[def.slot]) e.inv.atts.push(g.att[def.slot]);
    g.att[def.slot] = id;
    e.dirty = true;
    return { ok: true };
  }

  #onDetach(e, p) {
    const g = e.inv.guns[p.slot | 0];
    const slot = String(p.type);
    if (!g || !g.att[slot]) return { ok: false };
    if (e.inv.atts.length >= 8) return { ok: false, error: 'Backpack full.' };
    e.inv.atts.push(g.att[slot]);
    delete g.att[slot];
    const ws = weaponStats(g);
    if (g.mag > ws.mag) { e.inv.ammo[ws.ammo] = (e.inv.ammo[ws.ammo] ?? 0) + (g.mag - ws.mag); g.mag = ws.mag; }
    e.dirty = true;
    return { ok: true };
  }

  // ---------------------------------------------------------------- grenades
  #onThrow(e, p) {
    const id = String(p.item);
    const def = ITEMS[id];
    if (e.state !== 'ground' || !def || def.kind !== 'grenade' || e.inv.count(id) <= 0) return { ok: false };
    if (this.cs && this.cs.state !== 'live') return { ok: false };
    const d = { x: num(p.dx), y: num(p.dy), z: num(p.dz) };
    const l = Math.hypot(d.x, d.y, d.z) || 1;
    e.inv.items[id] -= 1;
    const g = {
      id: this.seq++, type: id, owner: e, def,
      x: e.x, y: e.y + 1.5, z: e.z,
      vx: (d.x / l) * 15, vy: (d.y / l) * 15 + 3.5, vz: (d.z / l) * 15, fuse: def.fuse,
    };
    this.grenades.push(g);
    this.toNear(g.x, g.z, 220, G2C.NADE, { id: g.id, t: id, x: r2(g.x), y: r2(g.y), z: r2(g.z), vx: r2(g.vx), vy: r2(g.vy), vz: r2(g.vz), f: def.fuse });
    this.#cancelUse(e);
    e.dirty = true;
    return { ok: true };
  }

  #stepGrenades(dt) {
    for (let i = this.grenades.length - 1; i >= 0; i -= 1) {
      const g = this.grenades[i];
      g.fuse -= dt;
      g.vy -= MOVE.gravity * dt;
      const nx = g.x + g.vx * dt; const nz = g.z + g.vz * dt;
      let hitWall = false;
      for (const c of collidersNear(nx, nz, 2)) {
        if (nx > c.x0 - 0.1 && nx < c.x1 + 0.1 && nz > c.z0 - 0.1 && nz < c.z1 + 0.1 && g.y > c.y0 && g.y < c.y1) { hitWall = true; break; }
      }
      if (hitWall) { g.vx *= -0.35; g.vz *= -0.35; } else { g.x = nx; g.z = nz; }
      g.y += g.vy * dt;
      const gy = groundY(g.x, g.z, g.y + 1);
      if (g.y <= gy + 0.12) { g.y = gy + 0.12; g.vy = Math.abs(g.vy) * 0.3; g.vx *= 0.6; g.vz *= 0.6; if (g.vy < 1) g.vy = 0; }
      if (g.fuse <= 0) {
        this.grenades.splice(i, 1);
        if (g.type === 'frag_grenade') explode(this, g.x, g.y, g.z, g.owner, g.def);
        this.toNear(g.x, g.z, 260, G2C.BOOM, { id: g.id, t: g.type, x: r2(g.x), y: r2(g.y), z: r2(g.z), r: g.def.radius });
      }
    }
  }

  // ---------------------------------------------------------------- gloo wall (unlimited uses, max 3 at once)
  placeGloo(e) {
    if (e.state !== 'ground') return { ok: false, error: 'Cannot build now.' };
    if (this.cs && this.cs.state === 'freeze') return { ok: false, error: 'Round has not started yet.' };
    if (this.t - e.lastGloo < GLOO.cooldown) return { ok: false, error: 'Wait a moment.' };
    const x = e.x + Math.sin(e.yaw) * GLOO.ahead; const z = e.z + Math.cos(e.yaw) * GLOO.ahead;
    if (Math.abs(x) > MAP_HALF - 2 || Math.abs(z) > MAP_HALF - 2) return { ok: false, error: 'Cannot build here.' };
    const y = groundY(x, z, e.y + 1);
    for (const c of collidersNear(x, z, 2)) {
      if (x > c.x0 - 0.2 && x < c.x1 + 0.2 && z > c.z0 - 0.2 && z < c.z1 + 0.2 && y + 1 > c.y0 && y < c.y1 - 0.3) return { ok: false, error: 'Something is in the way.' };
    }
    e.lastGloo = this.t;
    const w = { id: this.seq++, owner: e.i, x, y, z, yaw: e.yaw, hw: GLOO.hw, hh: GLOO.hh, hd: GLOO.hd, hp: GLOO.hp, born: this.t };
    this.walls.set(w.id, w);
    e.walls.push(w.id);
    while (e.walls.length > GLOO.max) { // the oldest wall disappears when a 4th is placed
      const old = e.walls.shift();
      if (this.walls.delete(old)) this.toAll(G2C.GLOO_DEL, old);
    }
    this.toAll(G2C.GLOO_ADD, this.#wallView(w));
    return { ok: true, id: w.id };
  }

  /** Every gloo wall melts away GLOO.life seconds after it was placed (keeps the map from filling up). */
  #meltWalls() {
    if (!this.walls.size) return;
    for (const w of [...this.walls.values()]) {
      if (this.t - w.born < GLOO.life) continue;
      this.walls.delete(w.id);
      const o = this.byIndex.get(w.owner);
      if (o) o.walls = o.walls.filter((id) => id !== w.id);
      this.toAll(G2C.GLOO_DEL, w.id);
    }
  }

  damageWall(w, dmg) {
    w.hp -= dmg;
    if (w.hp <= 0) {
      this.walls.delete(w.id);
      const o = this.byIndex.get(w.owner);
      if (o) o.walls = o.walls.filter((id) => id !== w.id);
      this.toAll(G2C.GLOO_DEL, w.id);
    } else {
      this.toAll(G2C.GLOO_HP, [w.id, Math.round(w.hp)]);
    }
  }

  // ---------------------------------------------------------------- character skills
  canUseSkill(e) { return e.state === 'ground' && !e.skillActive && this.t >= e.skillReadyAt; }

  useSkill(e) {
    if (!this.canUseSkill(e)) return { ok: false, error: 'Skill is not ready.' };
    const ch = CHARACTERS.find((c) => c.id === e.character);
    e.skillActive = true;
    e.skillUntil = this.t + ch.duration;
    e.skillReadyAt = this.t + ch.cooldown;
    if (e.character === 'fauji') e.shield = 40;
    e.dirty = true;
    this.toAll(G2C.SKILL, { i: e.i, c: e.character, d: ch.duration });
    return { ok: true };
  }

  #endSkill(e) {
    e.skillActive = false;
    e.shield = 0; // back to a normal character
    e.dirty = true;
    this.toAll(G2C.SKILL_END, { i: e.i, c: e.character });
  }

  // ---------------------------------------------------------------- emotes / revive / crates
  #onEmote(e, p) {
    const em = emoteById(p.e); // old emotes + Emotes Royale emotes
    if (!em || !e.alive || e.state !== 'ground') return { ok: false };
    if (this.t - e.lastEmote < 1.5) return { ok: false };
    if (!canUseEmote(e.userId, em)) return { ok: false };
    e.lastEmote = this.t;
    this.toNear(e.x, e.z, 120, G2C.EMOTE, { i: e.i, e: em.id });
    return { ok: true };
  }

  #onRevive(e, p) {
    if (p.on === false) { e.reviving = null; return { ok: true }; }
    const t = this.byIndex.get(p.id | 0);
    if (!t || t.team !== e.team || t.state !== 'down' || e.state !== 'ground') return { ok: false, error: 'Cannot revive.' };
    if (Math.hypot(t.x - e.x, t.z - e.z) > 2.6) return { ok: false, error: 'Too close needed.' };
    e.reviving = { target: t, until: this.t + HP.reviveSec };
    e.dirty = true;
    this.toUser(e, G2C.USING, { id: 'revive', dur: HP.reviveSec });
    return { ok: true };
  }

  #onCrateOpen(e, p) {
    const c = this.loot.crates.get(p.id | 0);
    if (!c) return { ok: false, error: 'Crate is gone.' };
    if (Math.hypot(c.x - e.x, c.z - e.z) > 4.5) return { ok: false, error: 'Too far away.' };
    return { ok: true, crate: { id: c.id, name: c.name, entries: c.entries } };
  }

  #onCrateTake(e, p) {
    const c = this.loot.crates.get(p.id | 0);
    if (!c) return { ok: false, error: 'Crate is gone.' };
    if (e.state !== 'ground' || Math.hypot(c.x - e.x, c.z - e.z) > 4.5) return { ok: false, error: 'Too far away.' };
    const keys = p.all ? c.entries.map((x) => x.k) : [p.k | 0];
    let took = 0; let reason = null;
    for (const k of keys) {
      const en = c.entries.find((x) => x.k === k);
      if (!en) continue;
      const res = e.inv.add({ kind: en.kind, id: en.id, count: en.count, mag: en.mag, att: en.att, hp: en.hp });
      if (res.taken <= 0 && !res.drops.length) { reason = res.reason; continue; }
      took += 1;
      if (res.taken >= en.count) c.entries = c.entries.filter((x) => x !== en); else en.count -= res.taken;
      this.#dropEntries(e, res.drops);
    }
    e.dirty = true;
    if (!c.entries.length) { this.loot.crates.delete(c.id); this.toAll(G2C.CRATE_DEL, c.id); } else this.toAll(G2C.CRATE_SET, [c.id, c.entries.length]);
    if (!took && reason) return { ok: false, error: reason, crate: { id: c.id, name: c.name, entries: c.entries } };
    return { ok: true, crate: { id: c.id, name: c.name, entries: c.entries } };
  }

  // ---------------------------------------------------------------- Clash Squad (rounds)
  /** Keeps an entity inside the arena circle (CS only). */
  arenaClamp(e) {
    if (!this.cs) return;
    const c = clampToArena(this.cs.arena, e.x, e.z);
    if (c.hit) { e.x = c.x; e.z = c.z; }
  }

  #csView(e) {
    const cs = this.cs;
    const { cx, cz } = arenaCenter(cs.arena);
    return {
      arena: cs.arena.id, name: cs.arena.name, ar: { cx, cz, r: cs.arena.r },
      round: cs.round, state: cs.state, left: Math.max(0, r2(cs.until - this.t)),
      score: [cs.score[1], cs.score[2]], wins: CS.WINS, rounds: CS.ROUNDS, custom: cs.custom,
      team: e ? e.team : 0, sp: e ? [r2(e.x), r2(e.y), r2(e.z), r2(e.yaw)] : null,
    };
  }

  #csBegin() {
    this.phase = 'playing';
    this.t = 0;
    this.toAll(G2C.PHASE, { phase: 'playing', t: 0 });
    this.#csNewRound();
  }

  /** Everybody (that is still in the match) respawns at their spawn point with a fresh loadout. */
  #csNewRound() {
    const cs = this.cs;
    cs.round += 1; cs.state = 'freeze'; cs.until = this.t + CS.FREEZE;
    for (const id of [...this.walls.keys()]) this.toAll(G2C.GLOO_DEL, id);
    this.walls.clear();
    this.grenades.length = 0;
    const sp = csSpawns(cs.arena);
    for (const tid of [1, 2]) {
      const slots = tid === 1 ? sp.a : sp.b;
      let k = 0;
      for (const e of this.teams.get(tid)?.members ?? []) {
        if (e.left) { e.state = 'dead'; e.pose = POSE.DEAD; e.hp = 0; continue; }
        this.#csReset(e, slots[k % slots.length]); k += 1;
      }
    }
    this.#broadcastAlive();
    for (const e of this.humans) if (!e.left) this.toUser(e, G2C.CS, { k: 'round', ...this.#csView(e) });
  }

  #csReset(e, slot) {
    e.x = slot.x; e.y = slot.y; e.z = slot.z; e.yaw = slot.yaw; e.pitch = 0;
    e.state = 'ground'; e.pose = POSE.STAND; e.chute = false; e.hp = HP.max; e.shield = 0;
    e.reloading = false; e.reloadUntil = 0; e.using = null; e.useUntil = 0; e.reviving = null; e.downBy = null;
    e.skillActive = false; e.skillUntil = 0; e.skillReadyAt = 0; e.lastGloo = -10; e.nextShot = 0; e.walls = [];
    e.moving = false; e.aiming = false; e.firingFlagUntil = 0; e.revealUntil = 0; e.lastMoveT = this.t; e.diedAt = -1;
    e.roundDamage = 0; e.dirty = true;
    this.#csLoadout(e);
    if (e.bot && e.ai) {
      Object.assign(e.ai, { readyAt: this.t + CS.FREEZE + 0.4 + this.rnd() * 0.8, goal: null, goalT: 0, enemy: null, lastSeen: null, fleeUntil: 0, nextGloo: 0, pushUntil: 0, runUntil: 0, burstUntil: 0, pauseUntil: 0, engageAt: 0 });
    }
  }

  /** Same kit every round: a gun (+ a second one), vest, helmet, unlimited ammo. */
  #csLoadout(e) {
    e.inv = new Inventory();
    e.inv.makeUnlimited();
    const give = (id) => { const w = WEAPONS[id]; if (w && w.type !== 'melee') e.inv.add({ kind: 'weapon', id, count: 1, mag: w.mag }); };
    if (e.bot) {
      give(LOOT_GUNS[Math.floor(this.rnd() * LOOT_GUNS.length)]);
      give(LOOT_GUNS[Math.floor(this.rnd() * LOOT_GUNS.length)]);
    } else {
      const main = WEAPONS[e.csWeapon]?.type !== 'melee' && WEAPONS[e.csWeapon] ? e.csWeapon : 'ar5_garuda';
      give(main);
      give(main === 'm1887' ? 'ar5_garuda' : 'm1887');
    }
    if (!e.inv.gun()) give('ar5_garuda');
    e.inv.armor = { lvl: 2, hp: 80 };
    e.inv.helmet = 2;
    e.inv.active = e.inv.guns[0] ? 0 : 1;
  }

  #csTick() {
    const cs = this.cs;
    if (cs.state === 'freeze' && this.t >= cs.until) {
      cs.state = 'live'; cs.until = this.t + CS.ROUND_TIME;
      this.toAll(G2C.CS, { k: 'live', round: cs.round, left: CS.ROUND_TIME });
    } else if (cs.state === 'live' && this.t >= cs.until) {
      this.#csTimeout();
    } else if (cs.state === 'over' && this.t >= cs.until) {
      if (cs.over) this.#csEndMatch(cs.winner);
      else this.#csNewRound();
    }
  }

  #csCheck() {
    const cs = this.cs;
    if (cs.state !== 'live') return;
    const alive = (tid) => (this.teams.get(tid)?.members ?? []).some((m) => m.alive);
    const a = alive(1); const b = alive(2);
    if (a && b) return;
    if (!a && !b) this.#csRoundEnd(0, 'draw');
    else this.#csRoundEnd(a ? 1 : 2, 'elimination');
  }

  /** Time is up: more players alive wins, then more total health, then more damage dealt this round. */
  #csTimeout() {
    const m = (tid) => this.teams.get(tid)?.members ?? [];
    const alive = (tid) => m(tid).filter((x) => x.alive).length;
    const hp = (tid) => m(tid).reduce((sum, x) => sum + (x.alive ? x.hp + x.shield : 0), 0);
    const dmg = (tid) => m(tid).reduce((sum, x) => sum + (x.roundDamage ?? 0), 0);
    let win = 0;
    for (const f of [alive, hp, dmg]) { if (Math.round(f(1)) !== Math.round(f(2))) { win = f(1) > f(2) ? 1 : 2; break; } }
    this.#csRoundEnd(win, 'time');
  }

  #csRoundEnd(winner, reason) {
    const cs = this.cs;
    if (cs.state !== 'live') return;
    cs.state = 'over'; cs.until = this.t + CS.OVER;
    if (winner) cs.score[winner] += 1;
    cs.history.push(winner);
    const lead = Math.max(cs.score[1], cs.score[2]);
    if (lead >= CS.WINS || cs.round >= CS.ROUNDS) {
      cs.over = true;
      cs.winner = cs.score[1] === cs.score[2] ? 0 : (cs.score[1] > cs.score[2] ? 1 : 2);
    }
    this.toAll(G2C.CS, { k: 'end', round: cs.round, win: winner, reason, score: [cs.score[1], cs.score[2]], over: cs.over, winner: cs.winner, left: CS.OVER });
  }

  #csEndMatch(winner, forfeit = false) {
    if (this.phase === 'ended') return;
    const cs = this.cs;
    cs.over = true; cs.winner = winner; cs.state = 'done'; cs.forfeit = forfeit;
    this.phase = 'ended';
    this.endedAt = this.t;
    this.toAll(G2C.PHASE, { phase: 'ended', t: this.t, winner: null });
    for (const e of this.humans) if (!e.finished) this.#finish(e, winner !== 0 && e.team === winner);
  }

  #csFinish(e, won) {
    const cs = this.cs;
    e.finished = true;
    const mine = cs.score[e.team] ?? 0; const theirs = cs.score[e.team === 1 ? 2 : 1] ?? 0;
    const draw = !won && cs.winner === 0 && cs.over && mine === theirs;
    const rewards = csRewards({ won, kills: e.kills, roundsWon: mine, custom: cs.custom });
    const top = this.entities.slice().sort((a, b) => b.kills - a.kills || b.damage - a.damage).slice(0, 6)
      .map((x) => ({ n: x.name, k: x.kills, r: x.bot ? 0 : 1, me: x === e ? 1 : 0, tm: x.team === e.team ? 1 : 0 }));
    const result = {
      placement: won ? 1 : 2, teams: 2, kills: e.kills, damage: Math.round(e.damage), survived: 0, won, rewards, top,
      cs: { score: [mine, theirs], rounds: cs.round, draw, custom: cs.custom, forfeit: !!cs.forfeit },
      custom: cs.custom,
    };
    let rank = null;
    try { rank = this.hooks.onFinish?.(e.userId, result) ?? null; } catch (err) { console.error('[room] onFinish failed', err); }
    this.toUser(e, G2C.END, { ...result, rank });
  }

  // ---------------------------------------------------------------- main loop
  tick(dt = 1 / TICK_HZ) {
    setMap(this.mapId);
    this.tickNo += 1;
    if (this.phase === 'loading') {
      this.loadT += dt;
      if (this.loadT > this.cfg.readyTimeout) this.#startPlane();
      return;
    }
    this.t += dt;
    const t = this.t;

    if (this.phase === 'plane') {
      const p = planeAt(this.plan, t);
      for (const e of this.entities) if (e.state === 'plane') { e.x = p.x; e.y = PLANE.ALT - 3; e.z = p.z; e.yaw = Math.atan2(p.dx, p.dz); }
      if (t >= PLANE.DURATION) {
        for (const e of this.entities) if (e.state === 'plane') this.jumpEntity(e);
        this.phase = 'playing';
        this.toAll(G2C.PHASE, { phase: 'playing', t });
      }
    }

    if (this.cs && this.phase !== 'ended') this.#csTick();
    for (const e of this.entities) {
      if (e.bot) { if (e.alive) botThink(this, e, dt); } else this.#humanTick(e, dt);
      this.#entityTimers(e, dt);
    }
    this.#stepGrenades(dt);
    if (!this.cs) this.#zoneTick(dt);
    this.#meltWalls();

    for (const c of this.loot.expired(t)) { this.loot.crates.delete(c.id); this.toAll(G2C.CRATE_DEL, c.id); }

    if (this.tickNo % 2 === 0) this.#sendSnapshots();
    for (const e of this.entities) if (!e.bot && e.dirty && e.connected) { e.dirty = false; this.toUser(e, G2C.YOU, this.#youView(e)); }

    if (this.phase === 'ended' && t - this.endedAt > this.cfg.endLinger) this.hooks.onEmpty?.(this);
  }

  #humanTick(e, dt) {
    if (!e.connected && e.alive) {
      if (e.state === 'air') { e.chute = true; e.pose = POSE.CHUTE; e.y -= MOVE.chuteV * dt; if (e.y <= groundY(e.x, e.z, e.y + 2) + 0.3) { e.y = groundY(e.x, e.z, e.y + 2); this.landEntity(e); } }
      if (this.t - e.dcAt > this.cfg.disconnectGrace && this.phase !== 'ended') this.leave(e);
    }
    if (e.reviving) {
      const r = e.reviving;
      if (!e.alive || e.state !== 'ground' || r.target.state !== 'down' || Math.hypot(r.target.x - e.x, r.target.z - e.z) > 3.2) e.reviving = null;
      else if (this.t >= r.until) {
        r.target.state = 'ground'; r.target.pose = POSE.STAND; r.target.hp = HP.reviveHp; r.target.dirty = true;
        e.reviving = null; e.dirty = true;
        this.toAll(G2C.REVIVED, { i: r.target.i, by: e.i });
      }
    }
  }

  #entityTimers(e, dt) {
    const t = this.t;
    if (!e.alive) return;
    if (!e.bot && e.state === 'ground') { // medkit drip: one at a time, max MEDKIT_MAX
      if (e.nextMedkit == null) e.nextMedkit = t + MEDKIT_DRIP_SEC;
      else if (t >= e.nextMedkit) {
        e.nextMedkit = t + MEDKIT_DRIP_SEC;
        if (e.inv.count('medkit') < MEDKIT_MAX && e.inv.add({ kind: 'item', id: 'medkit', count: 1 }).taken > 0) {
          e.dirty = true; this.toUser(e, G2C.MSG, { k: 'medkit', n: e.inv.count('medkit') });
        }
      }
    }
    if (e.state === 'down') {
      e.hp -= HP.downBleedPerSec * dt;
      e.dirty = true;
      if (e.hp <= 0) this.#kill(e, null, null, false);
      return;
    }
    if (e.reloading && t >= e.reloadUntil) {
      e.reloading = false;
      const g = e.inv.gun();
      if (g) {
        const ws = weaponStats(g);
        const take = Math.min(ws.mag - g.mag, e.inv.ammo[ws.ammo] ?? 0);
        g.mag += take; if (!e.inv.unlimited) e.inv.ammo[ws.ammo] = (e.inv.ammo[ws.ammo] ?? 0) - take;
      }
      e.dirty = true;
    }
    if (e.using && t >= e.useUntil) {
      const def = ITEMS[e.using];
      if (def && e.inv.count(e.using) > 0) { e.inv.items[e.using] -= 1; e.hp = Math.min(HP.max, e.hp + def.heal); }
      e.using = null; e.useUntil = 0;
      this.toUser(e, G2C.USING, { id: null });
      e.dirty = true;
    }
    if (e.skillActive && t >= e.skillUntil) this.#endSkill(e);
  }

  #zoneTick(dt) {
    if (this.phase === 'loading') return;
    const z = this.zoneNow();
    const key = `${z.phase}:${z.state}`;
    if (key !== this.zoneKey) {
      this.zoneKey = key;
      this.toAll(G2C.MSG, { k: 'zone', phase: z.phase, state: z.state, left: Math.round(z.tLeft) });
    }
    this.zoneTick += dt;
    if (this.zoneTick < 1) return;
    this.zoneTick = 0;
    if (z.dmg <= 0) return;
    for (const e of this.entities) {
      if (!e.alive || e.state === 'plane' || e.state === 'air') continue;
      if (Math.hypot(e.x - z.cx, e.z - z.cz) > z.r) this.applyDamage(e, null, z.dmg, { zone: true, weapon: null });
    }
  }

  // ---------------------------------------------------------------- snapshots
  #flags(e) {
    const t = this.t;
    let f = 0;
    if (e.skillActive && e.character === 'wukong' && e.revealUntil < t) f |= 1;
    if (e.shield > 0) f |= 2;
    if (e.firingFlagUntil > t) f |= 4;
    if (e.reloading) f |= 8;
    if (e.using) f |= 16;
    if (e.reviving) f |= 32;
    if (e.skillActive) f |= 64;
    if (e.chute) f |= 128;
    return f;
  }

  #sendSnapshots() {
    const rows = new Map();
    for (const e of this.entities) {
      if (e.state === 'dead' && this.t - e.diedAt > 5) continue;
      const w = e.inv.gun()?.id ?? e.inv.melee;
      rows.set(e, [e.i, r2(e.x), r2(e.y), r2(e.z), r2(e.yaw), e.pose, Math.max(0, Math.round(e.hp)), this.#flags(e), Math.max(0, WEAPON_LIST.indexOf(w))]);
    }
    for (const me of this.entities) {
      if (me.bot || !me.connected) continue;
      const wide = !me.alive;
      const list = [];
      for (const [e, row] of rows) {
        if (wide || e === me || e.team === me.team || Math.hypot(e.x - me.x, e.z - me.z) <= SNAP_AOI) list.push(row);
      }
      this.emit.to(me.userId, G2C.SNAP, { t: r2(this.t), e: list });
    }
  }

  isFinished() { return this.phase === 'ended' && this.t - this.endedAt > this.cfg.endLinger; }
}

export { rankFromRp, ZONE };
