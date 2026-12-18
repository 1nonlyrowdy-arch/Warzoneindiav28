// Clash Squad (CS) rules shared by server and client: round timings, the small arenas cut out of the
// big Himgiri map, the arena boundary clamp and the team spawn points.
import { TOWNS, groundY, collidersNear, hasLineOfSight } from './map.js';

export const CS = Object.freeze({
  ROUNDS: 7, // at most 7 rounds
  WINS: 4, // first team to win 4 rounds takes the match (the rest can no longer change the result)
  FREEZE: 5, // seconds at the spawn before each round ("get ready")
  ROUND_TIME: 100, // seconds per round
  OVER: 4, // pause after a round before everybody respawns
  CUSTOM_IDLE_SEC: 600, // an unused custom room is closed after this long
  QUEUE_WAIT_SEC: 12, // matchmaking waits this long for real players, then bots fill every empty seat
});

export const CS_ARENAS = Object.freeze([
  { id: 'godown', name: 'Godown Chowk', town: 'godown', r: 52, desc: 'Warehouses and containers' },
  { id: 'shakti', name: 'Shakti Base', town: 'shakti', r: 56, desc: 'Military compound, sandbags' },
]);

export const arenaById = (id) => CS_ARENAS.find((a) => a.id === id) ?? CS_ARENAS[0];

export function arenaCenter(arena) {
  const t = TOWNS.find((x) => x.id === arena.town);
  return { cx: t.x, cz: t.z };
}

/** Keeps (x, z) inside the arena circle. Returns { x, z, hit } where hit tells whether it had to push back. */
export function clampToArena(arena, x, z, pad = 1) {
  const { cx, cz } = arenaCenter(arena);
  const dx = x - cx; const dz = z - cz;
  const d = Math.hypot(dx, dz);
  const lim = arena.r - pad;
  if (d <= lim) return { x, z, hit: false };
  const k = lim / d;
  return { x: cx + dx * k, z: cz + dz * k, hit: true };
}

/** The "zone" object the client draws as the arena wall / on the minimap (a fixed circle). */
export function arenaZone(arena) {
  const { cx, cz } = arenaCenter(arena);
  return { cx, cz, r: arena.r, state: 'final', phase: 1, tLeft: 0, dmg: 0, next: null };
}

// ---------- spawn points ----------
const free = (x, z) => {
  const y = groundY(x, z);
  for (const c of collidersNear(x, z, 3)) {
    if (c.solid === false) continue;
    if (x > c.x0 - 1.1 && x < c.x1 + 1.1 && z > c.z0 - 1.1 && z < c.z1 + 1.1 && y + 2.2 > c.y0 && y < c.y1) return false;
  }
  return true;
};

/** Nearest free point to (x, z), searching outwards in rings. */
function nearestFree(x, z, arena) {
  const { cx, cz } = arenaCenter(arena);
  for (let ring = 0; ring <= 14; ring += 1) {
    const n = ring === 0 ? 1 : ring * 6;
    for (let k = 0; k < n; k += 1) {
      const a = (k / n) * Math.PI * 2;
      const px = x + Math.cos(a) * ring * 1.2; const pz = z + Math.sin(a) * ring * 1.2;
      if (Math.hypot(px - cx, pz - cz) > arena.r - 4) continue;
      if (free(px, pz)) return { x: px, z: pz };
    }
  }
  return null;
}

const cache = new Map();

/**
 * Two spawn groups, one on each side of the arena. The facing angle with the best cover between the two
 * sides (no straight line of sight) and room for 4 free slots each is picked once, deterministically.
 * Returns { a: [{x,y,z,yaw}...], b: [...] } with 4 slots per team.
 */
export function csSpawns(arena) {
  if (cache.has(arena.id)) return cache.get(arena.id);
  const { cx, cz } = arenaCenter(arena);
  let best = null;
  for (let deg = 0; deg < 360; deg += 10) {
    const th = (deg * Math.PI) / 180;
    const mk = (ang) => {
      const bx = cx + Math.cos(ang) * arena.r * 0.72; const bz = cz + Math.sin(ang) * arena.r * 0.72;
      const tx = -Math.sin(ang); const tz = Math.cos(ang); // tangent: slots are spread along it
      const slots = [];
      for (let k = 0; k < 4; k += 1) {
        const off = (k - 1.5) * 3.2;
        const p = nearestFree(bx + tx * off, bz + tz * off, arena);
        if (!p) return null;
        slots.push(p);
      }
      return slots;
    };
    const A = mk(th); const B = mk(th + Math.PI);
    if (!A || !B) continue;
    const ca = A[1]; const cb = B[1];
    const sight = hasLineOfSight(ca.x, groundY(ca.x, ca.z) + 1.5, ca.z, cb.x, groundY(cb.x, cb.z) + 1.5, cb.z);
    const spread = A.reduce((s, p, i) => s + (i ? Math.hypot(p.x - A[i - 1].x, p.z - A[i - 1].z) : 0), 0);
    const score = (sight ? 0 : 100) + spread;
    if (!best || score > best.score) best = { score, A, B };
  }
  if (!best) throw new Error(`no valid spawns for arena ${arena.id}`);
  const face = (p, q) => Math.atan2(q.x - p.x, q.z - p.z);
  const mid = { x: cx, z: cz };
  const fin = (slots) => slots.map((p) => ({ x: p.x, y: groundY(p.x, p.z), z: p.z, yaw: face(p, mid) }));
  const out = { a: fin(best.A), b: fin(best.B) };
  cache.set(arena.id, out);
  return out;
}

/** Rewards for one finished CS match. Custom rooms pay only the 500-diamond win bonus (no gold/xp/rank). */
export const CS_WIN_DIAMONDS = 500;
export function csRewards({ won, kills, roundsWon, custom }) {
  const diamonds = won ? CS_WIN_DIAMONDS : 0; // winning any CS match pays 500 diamonds
  if (custom) return { rp: 0, xp: 0, gold: 0, diamonds };
  return {
    rp: (won ? 20 : 4) + Math.min(kills, 12),
    xp: Math.round(40 + kills * 12 + roundsWon * 10 + (won ? 80 : 0)),
    gold: Math.round(30 + kills * 8 + roundsWon * 6 + (won ? 100 : 0)),
    diamonds,
  };
}
