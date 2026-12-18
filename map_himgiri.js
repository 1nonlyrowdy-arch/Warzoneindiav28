// "Himgiri" battle royale map. Generated deterministically from a fixed seed, so the server and every
// client build exactly the same world (terrain, buildings, trees, colliders, loot points).
//
// Colliders are axis-aligned boxes. All structures are built from boxes ("props"), which the client
// renders with instancing (one draw call per material).
import { clamp, lerp, smooth, rayAABB } from './physics.js';
import { WORLD, mulberry32 } from './game.js';

export const MAP_HALF = WORLD.HALF;
export const WATER_Y = -0.6;
export const BRIDGE_Y = 1.4;
export const MAP_NAME = 'Himgiri';
export const ZONE_CENTER_LIMIT = Infinity; // safe-zone centres may be anywhere on this map
const SEED = 20260;

// ---------- deterministic value noise ----------
function hash2(ix, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(SEED, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, z) {
  const ix = Math.floor(x); const iz = Math.floor(z);
  const fx = x - ix; const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx); const sz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz); const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1); const d = hash2(ix + 1, iz + 1);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}
function fbm(x, z) {
  return (vnoise(x, z) * 0.5 + vnoise(x * 2.1, z * 2.1) * 0.25 + vnoise(x * 4.3, z * 4.3) * 0.15 + vnoise(x * 8.7, z * 8.7) * 0.1);
}
const bump = (x, z, cx, cz, r, h) => {
  const d = Math.hypot(x - cx, z - cz) / r;
  return d >= 1 ? 0 : h * (1 - d * d) * (1 - d * d);
};

// ---------- river ----------
export const riverX = (z) => -30 + 70 * Math.sin(z * 0.012 + 0.5) + 25 * Math.sin(z * 0.031);
const RIVER_Z_BRIDGES = [-40, 100];

// ---------- named locations ----------
export const TOWNS = [
  { id: 'rampur', name: 'Rampur Gaon', kind: 'village', x: -185, z: -110, r: 58 },
  { id: 'shakti', name: 'Shakti Base', kind: 'military', x: 150, z: -150, r: 62 },
  { id: 'godown', name: 'Godown Chowk', kind: 'warehouse', x: 140, z: 115, r: 52 },
  { id: 'pahadi', name: 'Pahadi Basti', kind: 'hill', x: -170, z: 140, r: 48 },
  { id: 'bazaar', name: 'Sheher Bazaar', kind: 'market', x: 72, z: -10, r: 52 },
];

const ROADS = [
  [[-185, -110], [-120, -80], [-52, -40], [10, -25], [72, -10]],
  [[-170, 140], [-90, 118], [40, 100], [100, 108], [140, 115]],
  [[72, -10], [110, -80], [150, -150]],
  [[72, -10], [100, 50], [140, 115]],
  [[-185, -110], [-175, 10], [-170, 140]],
];

// flat building zones (terrain is levelled inside, blended outside)
let FLATS = null;
function baseHeight(x, z) {
  let h = (fbm(x * 0.007, z * 0.007) - 0.5) * 22 + 4;
  const e = Math.max(Math.abs(x), Math.abs(z));
  const edge = smooth(210, 300, e);
  h += edge * edge * 75 + edge * 14;
  h += bump(x, z, -170, 140, 95, 28); // hill under Pahadi Basti
  h += bump(x, z, 10, 210, 70, 16);
  h += bump(x, z, -60, -230, 60, 18);
  return h;
}
function flats() {
  if (FLATS) return FLATS;
  FLATS = TOWNS.map((t) => ({ x: t.x, z: t.z, r: t.r, b: 28, level: Math.max(1.4, baseHeight(t.x, t.z)) }));
  for (const zb of RIVER_Z_BRIDGES) FLATS.push({ x: riverX(zb), z: zb, r: 26, b: 22, level: BRIDGE_Y });
  return FLATS;
}

export function heightAt(x, z) {
  let h = baseHeight(x, z);
  const fl = flats();
  for (let i = 0; i < fl.length; i += 1) {
    const f = fl[i];
    const d = Math.hypot(x - f.x, z - f.z);
    if (d < f.r + f.b) h = lerp(f.level, h, smooth(f.r, f.r + f.b, d));
  }
  const dr = Math.abs(x - riverX(z));
  if (dr < 60) {
    // gentle banks, then the channel
    h = lerp(1.4, h, smooth(14, 55, dr));
    h = lerp(-1.6, h, smooth(5, 11, dr));
  }
  return h;
}

// ---------- world generation ----------
const ROT = [(x, z) => [x, z], (x, z) => [-z, x], (x, z) => [-x, -z], (x, z) => [z, -x]];
function rotBox(cx, cz, k, lx0, lx1, lz0, lz1) {
  const [ax, az] = ROT[k](lx0, lz0);
  const [bx, bz] = ROT[k](lx1, lz1);
  return { x0: cx + Math.min(ax, bx), x1: cx + Math.max(ax, bx), z0: cz + Math.min(az, bz), z1: cz + Math.max(az, bz) };
}

let WORLD_CACHE = null;
export function getWorld() {
  if (!WORLD_CACHE) WORLD_CACHE = generate();
  return WORLD_CACHE;
}

function generate() {
  const rng = mulberry32(SEED);
  const R = (a, b) => a + rng() * (b - a);
  const world = {
    half: MAP_HALF, towns: TOWNS, roads: ROADS, props: [], colliders: [], trees: [], rocks: [],
    lootPoints: [], bridges: [], houses: [], flagPoles: [],
  };

  const addProp = (box, y0, y1, mat, solid = true) => {
    const p = { x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1, y0, y1, mat, solid };
    world.props.push(p);
    if (solid) world.colliders.push(p);
    return p;
  };
  const loot = (x, z, y, tier) => world.lootPoints.push({ x: +x.toFixed(2), y: +(y + 0.35).toFixed(2), z: +z.toFixed(2), tier });
  const inRiver = (x, z, pad = 24) => Math.abs(x - riverX(z)) < pad;

  // ----- a small house / shop with a door on its local +z side -----
  function house(cx, cz, k, w, d, opts = {}) {
    const floor = heightAt(cx, cz);
    const h = opts.h ?? 3.2;
    const t = 0.32;
    const dw = opts.door ?? 1.7;
    const wall = opts.wall ?? ['wallWhite', 'wallBrick', 'wallSand', 'wallBlue'][Math.floor(rng() * 4)];
    const roof = opts.roof ?? ['roofRed', 'roofGray', 'roofBlue'][Math.floor(rng() * 3)];
    const seg = (lx0, lx1, lz0, lz1, y0, y1, mat = wall, solid = true) => addProp(rotBox(cx, cz, k, lx0, lx1, lz0, lz1), floor + y0, floor + y1, mat, solid);
    const hw = w / 2; const hd = d / 2;
    seg(-hw, hw, -hd, -hd + t, 0, h); // back
    seg(-hw, -hw + t, -hd, hd, 0, h); // left
    seg(hw - t, hw, -hd, hd, 0, h); // right
    seg(-hw, -dw / 2, hd - t, hd, 0, h); // front left
    seg(dw / 2, hw, hd - t, hd, 0, h); // front right
    seg(-dw / 2, dw / 2, hd - t, hd, 2.3, h); // lintel above the door
    seg(-hw, hw, -hd, hd, -0.05, 0.12, 'floor', false); // floor slab
    seg(-hw - 0.5, hw + 0.5, -hd - 0.5, hd + 0.5, h, h + 0.35, roof, false); // roof slab
    seg(-hw * 0.6, hw * 0.6, -hd * 0.5, hd * 0.5, h + 0.35, h + 0.95, roof, false); // ridge
    seg(hw * 0.35, hw * 0.35 + 0.7, -hd * 0.3, -hd * 0.3 + 0.7, h + 0.35, h + 1.9, 'wallBrick', false); // chimney
    // window frames (decor)
    seg(-hw * 0.55, -hw * 0.55 + 1.2, hd, hd + 0.04, 1.2, 2.2, 'window', false);
    seg(hw * 0.55 - 1.2, hw * 0.55, hd, hd + 0.04, 1.2, 2.2, 'window', false);
    // door decor
    seg(-dw / 2, dw / 2, hd - 0.05, hd, 0, 2.3, 'door', false);
    world.houses.push({ x: cx, z: cz, k, w, d, floor, h });
    if (opts.loot !== false) {
      const tier = opts.tier ?? 1;
      const n = opts.lootN ?? 2;
      for (let i = 0; i < n; i += 1) {
        const [lx, lz] = ROT[k](R(-hw + 1.2, hw - 1.2), R(-hd + 1.2, hd - 1.4));
        loot(cx + lx, cz + lz, floor, tier);
      }
    }
  }

  // ----- warehouse with two big doors -----
  function warehouse(cx, cz, k, w, d, tier = 2) {
    const floor = heightAt(cx, cz);
    const h = 6.5; const t = 0.4; const hw = w / 2; const hd = d / 2;
    const seg = (lx0, lx1, lz0, lz1, y0, y1, mat, solid = true) => addProp(rotBox(cx, cz, k, lx0, lx1, lz0, lz1), floor + y0, floor + y1, mat, solid);
    seg(-hw, hw, -hd, -hd + t, 0, h, 'metal');
    seg(-hw, -hw + t, -hd, hd, 0, h, 'metal');
    seg(hw - t, hw, -hd, hd, 0, h, 'metal');
    const doors = [-hw * 0.35, hw * 0.35];
    let cursor = -hw;
    for (const dx of doors) {
      seg(cursor, dx - 2.6, hd - t, hd, 0, h, 'metal');
      seg(dx - 2.6, dx + 2.6, hd - t, hd, 4.2, h, 'metal');
      cursor = dx + 2.6;
    }
    seg(cursor, hw, hd - t, hd, 0, h, 'metal');
    seg(-hw, hw, -hd, hd, -0.05, 0.12, 'floor', false);
    seg(-hw - 0.4, hw + 0.4, -hd - 0.4, hd + 0.4, h, h + 0.4, 'roofGray', false);
    seg(-hw * 0.8, hw * 0.8, -0.8, 0.8, h + 0.4, h + 1.4, 'roofGray', false);
    // stacked crates inside
    for (let i = 0; i < 7; i += 1) {
      const lx = R(-hw + 2.5, hw - 2.5); const lz = R(-hd + 2, hd - 4);
      const s = R(1.3, 2.2);
      seg(lx - s / 2, lx + s / 2, lz - s / 2, lz + s / 2, 0, s, 'wood');
      if (i % 3 === 0) seg(lx - s / 3, lx + s / 3, lz - s / 3, lz + s / 3, s, s + s * 0.7, 'wood');
    }
    world.houses.push({ x: cx, z: cz, k, w, d, floor, h, warehouse: true });
    for (let i = 0; i < 4; i += 1) {
      const [lx, lz] = ROT[k](R(-hw + 2, hw - 2), R(-hd + 2, hd - 3));
      loot(cx + lx, cz + lz, floor, tier);
    }
  }

  function container(cx, cz, k, mat, stacked = false) {
    const floor = heightAt(cx, cz);
    const b = rotBox(cx, cz, k, -3, 3, -1.25, 1.25);
    addProp(b, floor, floor + 2.6, mat);
    if (stacked) addProp(b, floor + 2.6, floor + 5.2, mat === 'container1' ? 'container2' : 'container1');
  }
  function sandbags(cx, cz, k, len = 6) {
    const floor = heightAt(cx, cz);
    addProp(rotBox(cx, cz, k, -len / 2, len / 2, -0.4, 0.4), floor, floor + 1.05, 'sand');
  }

  // ----- villages: Rampur Gaon, Pahadi Basti -----
  function scatter(town, count, minDist, rMax, fn) {
    const placed = [];
    let tries = 0;
    while (placed.length < count && tries < 400) {
      tries += 1;
      const a = rng() * Math.PI * 2; const d = Math.sqrt(rng()) * rMax;
      const x = town.x + Math.cos(a) * d; const z = town.z + Math.sin(a) * d;
      if (inRiver(x, z, 30)) continue;
      if (world.houses.some((h) => Math.hypot(h.x - x, h.z - z) < minDist)) continue;
      if (placed.some((p) => Math.hypot(p.x - x, p.z - z) < minDist)) continue;
      placed.push({ x, z });
      fn(x, z);
    }
  }
  const T = (id) => TOWNS.find((t) => t.id === id);
  scatter(T('rampur'), 9, 17, 46, (x, z) => house(x, z, Math.floor(rng() * 4), R(7, 9.5), R(6, 8)));
  scatter(T('pahadi'), 7, 17, 38, (x, z) => house(x, z, Math.floor(rng() * 4), R(7, 9), R(6, 7.5), { roof: 'roofBlue' }));

  // ----- Sheher Bazaar: two shop rows along a market street -----
  {
    const b = T('bazaar');
    for (let i = -4; i <= 4; i += 1) {
      house(b.x + i * 10.5, b.z - 11, 0, 8.5, 7, { tier: 2, wall: ['wallBrick', 'wallSand'][i & 1], roof: 'roofRed' });
      if (i !== 0) house(b.x + i * 10.5, b.z + 11, 2, 8.5, 7, { tier: 2, wall: ['wallSand', 'wallBlue'][i & 1], roof: 'roofGray' });
    }
    // market stalls in the street
    for (let i = -3; i <= 3; i += 2) {
      const f = heightAt(b.x + i * 10, b.z);
      addProp({ x0: b.x + i * 10 - 1.4, x1: b.x + i * 10 + 1.4, z0: b.z - 0.8, z1: b.z + 0.8 }, f, f + 1.0, 'wood');
    }
  }

  // ----- Godown Chowk: warehouses + containers -----
  {
    const g = T('godown');
    warehouse(g.x - 26, g.z - 22, 0, 26, 15);
    warehouse(g.x + 20, g.z - 22, 0, 24, 14);
    warehouse(g.x - 24, g.z + 24, 2, 24, 14);
    warehouse(g.x + 22, g.z + 24, 2, 26, 15);
    warehouse(g.x, g.z, 1, 18, 11, 3);
    for (const [dx, dz, k, st] of [[-4, -36, 0, true], [4, 38, 0, false], [-42, 0, 1, true], [42, 2, 1, false], [-8, 14, 0, false], [10, -14, 0, true]]) {
      container(g.x + dx, g.z + dz, k, rng() < 0.5 ? 'container1' : 'container2', st);
    }
  }

  // ----- Shakti Base: walled military compound -----
  {
    const m = T('shakti');
    const half = 38; const t = 0.7; const wh = 3.6;
    const floor = heightAt(m.x, m.z);
    const wallSeg = (x0, x1, z0, z1) => addProp({ x0: m.x + x0, x1: m.x + x1, z0: m.z + z0, z1: m.z + z1 }, floor, floor + wh, 'concrete');
    const gate = 5;
    for (const side of [-1, 1]) {
      // north / south walls with a gate in the middle
      wallSeg(-half, -gate, side * half - t / 2, side * half + t / 2);
      wallSeg(gate, half, side * half - t / 2, side * half + t / 2);
      // west / east walls with a gate
      wallSeg(side * half - t / 2, side * half + t / 2, -half, -gate);
      wallSeg(side * half - t / 2, side * half + t / 2, gate, half);
    }
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      addProp({ x0: m.x + sx * half - 2.6, x1: m.x + sx * half + 2.6, z0: m.z + sz * half - 2.6, z1: m.z + sz * half + 2.6 }, floor, floor + 10, 'concrete');
      addProp({ x0: m.x + sx * half - 3.4, x1: m.x + sx * half + 3.4, z0: m.z + sz * half - 3.4, z1: m.z + sz * half + 3.4 }, floor + 10, floor + 11, 'roofGray', false);
    }
    house(m.x - 22, m.z - 20, 0, 15, 8.5, { wall: 'concrete', roof: 'roofGray', tier: 3, lootN: 3, door: 2.2 });
    house(m.x + 22, m.z - 20, 0, 15, 8.5, { wall: 'concrete', roof: 'roofGray', tier: 3, lootN: 3, door: 2.2 });
    house(m.x - 22, m.z + 22, 2, 15, 8.5, { wall: 'concrete', roof: 'roofGray', tier: 3, lootN: 3, door: 2.2 });
    warehouse(m.x + 22, m.z + 22, 2, 20, 12, 3);
    for (const [dx, dz, k, st] of [[0, -12, 0, false], [-4, 10, 0, true], [8, 6, 1, false], [-12, -2, 1, false]]) {
      container(m.x + dx, m.z + dz, k, rng() < 0.5 ? 'container1' : 'container2', st);
    }
    for (const [dx, dz, k] of [[0, -28, 0], [0, 28, 0], [-28, 0, 1], [28, 0, 1], [14, -6, 0], [-16, 12, 1]]) sandbags(m.x + dx, m.z + dz, k, 6);
    addProp({ x0: m.x - 0.3, x1: m.x + 0.3, z0: m.z - 0.3, z1: m.z + 0.3 }, floor, floor + 14, 'metal');
    world.flagPoles.push({ x: m.x, z: m.z, y: floor + 14 });
    for (let i = 0; i < 4; i += 1) loot(m.x + R(-10, 10), m.z + R(-10, 10), floor, 3);
  }

  // ----- bridges over the river -----
  for (const zb of RIVER_Z_BRIDGES) {
    const cx = riverX(zb);
    world.bridges.push({ x0: cx - 22, x1: cx + 22, z0: zb - 3.4, z1: zb + 3.4, y: BRIDGE_Y });
    for (const s of [-1, 1]) {
      addProp({ x0: cx - 12, x1: cx + 12, z0: zb + s * 3.4 - 0.15, z1: zb + s * 3.4 + 0.15 }, BRIDGE_Y, BRIDGE_Y + 1.0, 'metal');
    }
    // pillars
    for (const px of [-8, 0, 8]) addProp({ x0: cx + px - 0.5, x1: cx + px + 0.5, z0: zb - 3, z1: zb + 3 }, -1.8, BRIDGE_Y - 0.1, 'concrete', false);
  }

  // ----- isolated farm houses and field loot -----
  let farms = 0; let guard = 0;
  while (farms < 10 && guard < 300) {
    guard += 1;
    const x = R(-250, 250); const z = R(-250, 250);
    if (inRiver(x, z, 32)) continue;
    if (TOWNS.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + 30)) continue;
    if (world.houses.some((h) => Math.hypot(h.x - x, h.z - z) < 40)) continue;
    house(x, z, Math.floor(rng() * 4), R(7, 8.5), R(6, 7), { tier: 1 });
    farms += 1;
  }
  let fieldPts = 0; guard = 0;
  while (fieldPts < 45 && guard < 600) {
    guard += 1;
    const x = R(-270, 270); const z = R(-270, 270);
    if (inRiver(x, z, 12)) continue;
    loot(x, z, heightAt(x, z), 1);
    fieldPts += 1;
  }

  // ----- trees and rocks -----
  const freeSpot = (x, z, pad) => {
    if (inRiver(x, z, 16)) return false;
    for (const t of TOWNS) if (Math.hypot(t.x - x, t.z - z) < t.r + 4) return false;
    for (const h of world.houses) if (Math.hypot(h.x - x, h.z - z) < Math.max(h.w, h.d) * 0.5 + pad) return false;
    return true;
  };
  let n = 0; guard = 0;
  while (n < 430 && guard < 4000) {
    guard += 1;
    const x = R(-290, 290); const z = R(-290, 290);
    if (!freeSpot(x, z, 5)) continue;
    const y = heightAt(x, z);
    if (y < WATER_Y + 0.3) continue;
    const s = R(0.85, 1.6);
    const type = rng() < 0.7 ? 0 : 1;
    world.trees.push({ x: +x.toFixed(1), z: +z.toFixed(1), y: +y.toFixed(2), s: +s.toFixed(2), type });
    world.colliders.push({ x0: x - 0.38, x1: x + 0.38, z0: z - 0.38, z1: z + 0.38, y0: y, y1: y + 6 * s, mat: 'tree', solid: true });
    n += 1;
  }
  n = 0; guard = 0;
  while (n < 80 && guard < 1500) {
    guard += 1;
    const x = R(-290, 290); const z = R(-290, 290);
    if (!freeSpot(x, z, 4)) continue;
    const y = heightAt(x, z);
    if (y < WATER_Y + 0.2) continue;
    const s = R(1.2, 3.4);
    world.rocks.push({ x: +x.toFixed(1), z: +z.toFixed(1), y: +y.toFixed(2), s: +s.toFixed(2), r: +R(0, 6).toFixed(2) });
    const hs = s * 0.62;
    world.colliders.push({ x0: x - hs, x1: x + hs, z0: z - hs, z1: z + hs, y0: y, y1: y + s * 1.1, mat: 'rock', solid: true });
    n += 1;
  }

  // spatial grid for fast collider queries (cell = 16 m)
  const CELL = 16;
  const grid = new Map();
  const key = (cx, cz) => cx * 4096 + cz;
  for (const c of world.colliders) {
    for (let gx = Math.floor((c.x0 + 400) / CELL); gx <= Math.floor((c.x1 + 400) / CELL); gx += 1) {
      for (let gz = Math.floor((c.z0 + 400) / CELL); gz <= Math.floor((c.z1 + 400) / CELL); gz += 1) {
        const k = key(gx, gz);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(c);
      }
    }
  }
  world.grid = { CELL, grid, key };
  return world;
}

// ---------- queries ----------
/** Colliders near (x,z) within `r` metres. Returns a de-duplicated array (re-used buffer-free). */
export function collidersNear(x, z, r = 3) {
  const w = getWorld();
  const { CELL, grid, key } = w.grid;
  const out = [];
  const seen = new Set();
  for (let gx = Math.floor((x - r + 400) / CELL); gx <= Math.floor((x + r + 400) / CELL); gx += 1) {
    for (let gz = Math.floor((z - r + 400) / CELL); gz <= Math.floor((z + r + 400) / CELL); gz += 1) {
      const list = grid.get(key(gx, gz));
      if (!list) continue;
      for (const c of list) if (!seen.has(c)) { seen.add(c); out.push(c); }
    }
  }
  return out;
}

export function onBridge(x, z) {
  const w = getWorld();
  for (const b of w.bridges) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b;
  return null;
}

/** Walkable ground height. `y` is the entity's current feet height (lets you walk under bridges). */
export function groundY(x, z, y = Infinity) {
  const t = heightAt(x, z);
  const b = onBridge(x, z);
  if (b && y >= 0.2) return Math.max(t, b.y);
  return t;
}

export const inWater = (x, z, y) => groundY(x, z, y) < WATER_Y;

/**
 * Cast a ray against terrain + solid colliders. Returns { t, kind } (kind: 'terrain' | 'prop') or null.
 * Used for bullets and line of sight.
 */
export function raycastWorld(ox, oy, oz, dx, dy, dz, maxT) {
  const w = getWorld();
  let best = Infinity;
  let kind = null;
  // props: walk along the ray in 16 m cells and test candidate boxes
  const { CELL, grid, key } = w.grid;
  const seen = new Set();
  const steps = Math.ceil(maxT / (CELL * 0.8));
  for (let s = 0; s <= steps; s += 1) {
    const t = Math.min(maxT, s * CELL * 0.8);
    const px = ox + dx * t; const pz = oz + dz * t;
    for (let gx = Math.floor((px - 2 + 400) / CELL); gx <= Math.floor((px + 2 + 400) / CELL); gx += 1) {
      for (let gz = Math.floor((pz - 2 + 400) / CELL); gz <= Math.floor((pz + 2 + 400) / CELL); gz += 1) {
        const list = grid.get(key(gx, gz));
        if (!list) continue;
        for (const c of list) {
          if (seen.has(c)) continue;
          seen.add(c);
          const th = rayAABB(ox, oy, oz, dx, dy, dz, c, Math.min(best, maxT));
          if (th < best) { best = th; kind = 'prop'; }
        }
      }
    }
  }
  // terrain: march in 1.5 m steps
  const limit = Math.min(best, maxT);
  for (let t = 1; t <= limit; t += 1.5) {
    const x = ox + dx * t; const z = oz + dz * t; const y = oy + dy * t;
    if (y < heightAt(x, z)) { if (t < best) { best = t; kind = 'terrain'; } break; }
  }
  return kind ? { t: best, kind } : null;
}

/** True if nothing solid blocks the straight line between two points. */
export function hasLineOfSight(ax, ay, az, bx, by, bz) {
  const dx = bx - ax; const dy = by - ay; const dz = bz - az;
  const len = Math.hypot(dx, dy, dz);
  if (len < 0.01) return true;
  const hit = raycastWorld(ax, ay, az, dx / len, dy / len, dz / len, len - 0.2);
  return !hit;
}

export const clampToMap = (v) => clamp(v, -MAP_HALF + 2, MAP_HALF - 2);
