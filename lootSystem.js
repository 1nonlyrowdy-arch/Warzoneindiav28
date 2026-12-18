// Server-side loot: floor items spawned from map loot points, and loot crates created when a
// player or bot is eliminated (a crate holds the REAL inventory of the eliminated entity).
import { WEAPONS, ATTACHMENTS, LOOT_GUNS } from '../shared/weapons.js';
import { groundY } from '../shared/map.js';

function pick(rnd, list) { return list[Math.floor(rnd() * list.length)]; }

/** Random gun definition (uniform over the 5 guns). `tier` is kept for the old call signature. */
export function weightedWeapon(rnd, tier) {
  void tier;
  return WEAPONS[pick(rnd, LOOT_GUNS)];
}

/** Roll the entries for one loot point. Ammo is unlimited, so it is never rolled. */
export function rollLoot(rnd, tier) {
  const out = [];
  const w = weightedWeapon(rnd, tier);
  out.push({ kind: 'weapon', id: w.id, count: 1, mag: w.mag }); // a gun at EVERY loot point
  const extra = 1 + (rnd() < 0.6 ? 1 : 0) + (tier >= 2 && rnd() < 0.5 ? 1 : 0);
  for (let i = 0; i < extra; i += 1) {
    const r = rnd();
    if (r < 0.3) {
      const k = rnd();
      if (k < 0.45) out.push({ kind: 'item', id: 'bandage', count: 2 + Math.floor(rnd() * 3) });
      else if (k < 0.8) out.push({ kind: 'item', id: 'medkit', count: 1 });
      else out.push({ kind: 'item', id: 'energy_drink', count: 1 + Math.floor(rnd() * 2) });
    } else if (r < 0.6) {
      const kind = pick(rnd, ['vest', 'helmet', 'backpack']);
      const q = rnd();
      let lvl;
      if (tier === 1) lvl = q < 0.7 ? 1 : 2;
      else if (tier === 2) lvl = q < 0.35 ? 1 : q < 0.8 ? 2 : 3;
      else lvl = q < 0.4 ? 2 : 3;
      out.push({ kind: 'item', id: `${kind}_${lvl}`, count: 1 });
    } else if (r < 0.8) {
      out.push({ kind: 'item', id: rnd() < 0.75 ? 'frag_grenade' : 'smoke_grenade', count: 1 + Math.floor(rnd() * 2) });
    } else {
      out.push({ kind: 'attach', id: pick(rnd, Object.keys(ATTACHMENTS)), count: 1 });
    }
  }
  return out;
}

export const LOOT_MULT = 2;

export class LootSystem {
  constructor(rnd, { crateTtl = 180 } = {}) {
    this.rnd = rnd;
    this.crateTtl = crateTtl;
    this.floor = new Map(); // id -> { id, kind, ref, count, mag, att, hp, x, y, z }
    this.crates = new Map(); // id -> { id, x, y, z, name, entries: [{k, ...}], expireAt, nextK }
    this.seq = 1;
  }

  /** Every loot point is rolled twice (LOOT_MULT) so guns and supplies are easy to find. */
  populate(points, mult = LOOT_MULT) {
    for (const p of points) {
      for (let round = 0; round < mult; round += 1) {
        const entries = rollLoot(this.rnd, p.tier);
        const off = round * 1.4;
        entries.forEach((e, idx) => {
          const a = (idx / entries.length) * Math.PI * 2 + this.rnd() + round * 1.7;
          const spread = entries.length > 1 || round > 0 ? 0.55 + off : 0;
          this.addFloor(e, { x: p.x + Math.cos(a) * spread, y: p.y, z: p.z + Math.sin(a) * spread });
        });
      }
    }
  }

  addFloor(entry, pos) {
    const id = this.seq++;
    const item = { id, kind: entry.kind, ref: entry.id, count: entry.count ?? 1, x: pos.x, y: pos.y, z: pos.z };
    if (entry.mag != null) item.mag = entry.mag;
    if (entry.att) item.att = entry.att;
    if (entry.hp != null) item.hp = entry.hp;
    this.floor.set(id, item);
    return item;
  }

  /** Compact floor item for the client. */
  static view(it) {
    return [it.id, it.kind, it.ref, it.count, +it.x.toFixed(2), +it.y.toFixed(2), +it.z.toFixed(2), it.mag ?? -1];
  }

  entryOf(it) {
    const e = { kind: it.kind, id: it.ref, count: it.count };
    if (it.mag != null) e.mag = it.mag;
    if (it.att) e.att = it.att;
    if (it.hp != null) e.hp = it.hp;
    return e;
  }

  nearestFloor(x, y, z, maxDist) {
    let best = null; let bd = maxDist;
    for (const it of this.floor.values()) {
      const d = Math.hypot(it.x - x, it.z - z) + Math.abs(it.y - y) * 0.3;
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  createCrate(entity, now) {
    const entries = entity.inv.toEntries();
    if (!entries.length) return null;
    const id = this.seq++;
    const crate = {
      id, x: entity.x, y: groundY(entity.x, entity.z, entity.y + 1), z: entity.z, name: entity.name, bot: entity.bot,
      entries: [], expireAt: now + this.crateTtl, nextK: 1,
    };
    for (const e of entries) crate.entries.push({ k: crate.nextK++, ...e });
    this.crates.set(id, crate);
    return crate;
  }

  /** Move items out of the eliminated entity into the crate and clear its inventory. */
  static viewCrate(c) {
    return [c.id, +c.x.toFixed(2), +c.y.toFixed(2), +c.z.toFixed(2), c.name, c.entries.length];
  }

  expired(now) {
    const out = [];
    for (const c of this.crates.values()) if (now >= c.expireAt) out.push(c);
    return out;
  }
}
