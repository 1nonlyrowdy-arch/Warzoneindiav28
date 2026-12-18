// Match entities (real players and bots) and their match inventory.
import { WEAPONS, ITEMS, ATTACHMENTS, AMMO_TYPES, UNLIMITED_AMMO } from '../shared/weapons.js';
import { stackLimit, ammoCap, itemLevel, HP, POSE } from '../shared/game.js';

export const WEAPON_LIST = Object.keys(WEAPONS);

export class Inventory {
  constructor() {
    this.guns = [null, null]; // { id, mag, att: { sight, muzzle, mag, grip } }
    this.melee = 'kukri';
    this.active = 0; // 0,1 = gun slots, 2 = melee
    this.ammo = {};
    this.items = {};
    this.armor = null; // { lvl, hp }
    this.helmet = 0;
    this.backpack = 0;
    this.atts = []; // attachments in the backpack
    this.unlimited = false; // real players: reserve ammo never runs out
  }

  /** Give a huge reserve of every ammo type that never goes down (reloads are free). */
  makeUnlimited() {
    this.unlimited = true;
    for (const id of Object.keys(AMMO_TYPES)) this.ammo[id] = UNLIMITED_AMMO;
  }

  gun() { return this.active < 2 ? this.guns[this.active] : null; }

  heldId() { return this.gun()?.id ?? this.melee; }

  count(id) { return this.items[id] ?? 0; }

  /**
   * Try to add one entry. Returns { taken, drops } where taken is how many of `count` were stored
   * and drops are entries that were swapped out and must be put on the floor.
   */
  add(entry) {
    const drops = [];
    if (entry.kind === 'weapon') return this.#addWeapon(entry, drops);
    if (entry.kind === 'ammo') {
      if (this.unlimited) return { taken: 0, drops, reason: 'Ammo is unlimited' };
      const cap = ammoCap(entry.id, this.backpack);
      const room = Math.max(0, cap - (this.ammo[entry.id] ?? 0));
      const taken = Math.min(room, entry.count ?? 1);
      if (taken > 0) this.ammo[entry.id] = (this.ammo[entry.id] ?? 0) + taken;
      return { taken, drops, reason: taken ? null : 'Ammo full' };
    }
    if (entry.kind === 'attach') {
      if (!ATTACHMENTS[entry.id]) return { taken: 0, drops, reason: 'Unknown item' };
      if (this.atts.length >= 8) return { taken: 0, drops, reason: 'Backpack full' };
      this.atts.push(entry.id);
      return { taken: 1, drops };
    }
    const def = ITEMS[entry.id];
    if (!def) return { taken: 0, drops, reason: 'Unknown item' };
    if (def.kind === 'armor') {
      const lvl = itemLevel(def.id);
      if (this.armor && this.armor.lvl >= lvl) return { taken: 0, drops, reason: 'You have better armor' };
      if (this.armor) drops.push({ kind: 'item', id: `vest_${this.armor.lvl}`, count: 1, hp: this.armor.hp });
      this.armor = { lvl, hp: entry.hp ?? def.armor };
      return { taken: 1, drops };
    }
    if (def.kind === 'helmet') {
      const lvl = itemLevel(def.id);
      if (this.helmet >= lvl) return { taken: 0, drops, reason: 'You have a better helmet' };
      if (this.helmet) drops.push({ kind: 'item', id: `helmet_${this.helmet}`, count: 1 });
      this.helmet = lvl;
      return { taken: 1, drops };
    }
    if (def.kind === 'backpack') {
      const lvl = itemLevel(def.id);
      if (this.backpack >= lvl) return { taken: 0, drops, reason: 'You have a bigger backpack' };
      if (this.backpack) drops.push({ kind: 'item', id: `backpack_${this.backpack}`, count: 1 });
      this.backpack = lvl;
      return { taken: 1, drops };
    }
    const limit = def.fixed ? def.stack : stackLimit(def.stack ?? 5, this.backpack); // fixed: backpack size does not change the cap (medkit = 10)
    const room = Math.max(0, limit - (this.items[def.id] ?? 0));
    const taken = Math.min(room, entry.count ?? 1);
    if (taken > 0) this.items[def.id] = (this.items[def.id] ?? 0) + taken;
    return { taken, drops, reason: taken ? null : 'Stack full' };
  }

  #addWeapon(entry, drops) {
    const w = WEAPONS[entry.id];
    if (!w) return { taken: 0, drops, reason: 'Unknown item' };
    if (w.type === 'melee') {
      if (this.melee === entry.id) return { taken: 0, drops, reason: 'Already equipped' };
      if (this.melee !== 'kukri') drops.push({ kind: 'weapon', id: this.melee, count: 1 });
      this.melee = entry.id;
      return { taken: 1, drops };
    }
    const gun = { id: entry.id, mag: entry.mag ?? w.mag, att: { ...(entry.att ?? {}) } };
    let slot = this.guns.findIndex((g) => !g);
    if (slot === -1) {
      slot = this.active < 2 ? this.active : 0;
      const old = this.guns[slot];
      drops.push({ kind: 'weapon', id: old.id, count: 1, mag: old.mag, att: old.att });
    }
    this.guns[slot] = gun;
    if (this.active === 2 || !this.guns[this.active]) this.active = slot;
    return { taken: 1, drops };
  }

  /** Everything this inventory holds, as crate / floor entries. */
  toEntries() {
    const out = [];
    for (const g of this.guns) if (g) out.push({ kind: 'weapon', id: g.id, count: 1, mag: g.mag, att: g.att });
    if (this.melee !== 'kukri') out.push({ kind: 'weapon', id: this.melee, count: 1 });
    if (!this.unlimited) for (const [id, n] of Object.entries(this.ammo)) if (n > 0) out.push({ kind: 'ammo', id, count: n });
    for (const [id, n] of Object.entries(this.items)) if (n > 0) out.push({ kind: 'item', id, count: n });
    if (this.armor) out.push({ kind: 'item', id: `vest_${this.armor.lvl}`, count: 1, hp: this.armor.hp });
    if (this.helmet) out.push({ kind: 'item', id: `helmet_${this.helmet}`, count: 1 });
    if (this.backpack) out.push({ kind: 'item', id: `backpack_${this.backpack}`, count: 1 });
    for (const a of this.atts) out.push({ kind: 'attach', id: a, count: 1 });
    return out;
  }

  /** Compact state sent to the owner. */
  view() {
    return {
      guns: this.guns.map((g) => (g ? { id: g.id, mag: g.mag, att: g.att } : null)),
      melee: this.melee,
      active: this.active,
      ammo: this.ammo,
      items: this.items,
      armor: this.armor ? { lvl: this.armor.lvl, hp: Math.round(this.armor.hp) } : null,
      helmet: this.helmet,
      backpack: this.backpack,
      atts: this.atts,
    };
  }
}

let nextIndex = 0;

export class Entity {
  constructor({ id, name, bot, team, character = 'fauji', skin = 'jungle_commando', avatar = 'tiger', level = 1, userId = null }) {
    this.i = nextIndex++ % 65000;
    this.id = id;
    this.name = name;
    this.bot = !!bot;
    this.userId = userId;
    this.team = team;
    this.character = character;
    this.skin = skin;
    this.avatar = avatar;
    this.level = level;

    this.x = 0; this.y = 0; this.z = 0;
    this.yaw = 0; this.pitch = 0;
    this.pose = POSE.PLANE;
    this.state = 'plane'; // plane | air | ground | down | dead
    this.chute = false;

    this.hp = HP.max;
    this.shield = 0;
    this.inv = new Inventory();
    this.kills = 0;
    this.damage = 0;
    this.diedAt = -1;
    this.lastHitBy = null;

    // timers (all in match seconds)
    this.nextShot = 0;
    this.reloadUntil = 0;
    this.reloading = false;
    this.useUntil = 0;
    this.using = null;
    this.lastMoveT = 0;
    this.lastGloo = -10;
    this.lastEmote = -10;
    this.lastFired = -10;
    this.firingFlagUntil = 0;
    this.reviving = null; // { target, until }
    this.revivedBy = null;

    // character skill
    this.skillUntil = 0;
    this.skillReadyAt = 0;
    this.skillActive = false;

    this.aiming = false;
    this.oneTap = false;
    this.connected = true;
    this.dcAt = -1;
    this.dirty = true;
    this.finished = false;
    this.revealUntil = 0;
    this.ready = false;
    this.left = false;
    this.moving = false;
    this.landedAt = -1;
    this.downBy = null;
    this.walls = []; // ids of gloo walls owned (oldest first)
  }

  get alive() { return this.state !== 'dead'; }
  get downed() { return this.state === 'down'; }
  get onGround() { return this.state === 'ground' || this.state === 'down'; }
}
