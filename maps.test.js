// Several battle royale maps side by side: every room keeps its own map, even when rooms run interleaved.
import assert from 'node:assert/strict';
import { GameRoom } from '../server/gameRoom.js';
import { Matchmaker } from '../server/matchmaking.js';
import { C2G } from '../shared/events.js';
import { planZone, mulberry32 } from '../shared/game.js';
import { MAPS, DEFAULT_MAP, isMapId, setMap, currentMapId, groundY, heightAt, getWorld, TOWNS, ZONE_CENTER_LIMIT, inWater } from '../shared/map.js';

let n = 0;
const ok = (name, fn) => { fn(); n += 1; console.log('ok', name); };

const mk = (id, mapId) => new GameRoom({
  id, mode: 'solo', env: 'day', mapId, teamSize: 1, target: 6, botCount: 5,
  humans: [{ userId: 1, teamId: 1, profile: { username: 'P1', avatar: 'tiger', skin: 'jungle_commando', character: 'fauji', level: 5, weapon: 'm1887', settings: {} } }],
  emit: { to() {} }, hooks: { onFinish: () => null, onEmpty() {} }, cfg: { crateTtl: 100 },
});

ok('map list: default exists, ids are valid, bad ids fall back to the default', () => {
  assert.ok(MAPS.length >= 2);
  assert.ok(isMapId(DEFAULT_MAP));
  assert.equal(isMapId('nope'), false);
  setMap('nope'); assert.equal(currentMapId(), DEFAULT_MAP);
});

ok('the two maps really differ (towns, terrain, loot)', () => {
  setMap('himgiri'); const wa = getWorld(); const ta = TOWNS.map((t) => t.id).join(); const ha = heightAt(0, 250);
  setMap('island'); const wb = getWorld(); const tb = TOWNS.map((t) => t.id).join(); const hb = heightAt(0, 250);
  assert.notEqual(wa, wb); assert.notEqual(ta, tb); assert.notEqual(ha, hb);
  assert.ok(wb.lootPoints.length > 100 && wa.lootPoints.length > 100);
  for (const id of ['godown', 'shakti']) assert.ok(TOWNS.some((t) => t.id === id), 'Clash Squad arena town missing: ' + id);
  setMap('himgiri'); for (const id of ['godown', 'shakti']) assert.ok(TOWNS.some((t) => t.id === id));
});

ok('island: every loot point and house is on land, zone centres stay on the island', () => {
  setMap('island'); const w = getWorld();
  assert.equal(w.lootPoints.filter((l) => inWater(l.x, l.z, 50)).length, 0);
  assert.equal(w.houses.filter((h) => heightAt(h.x, h.z) < 0.3).length, 0);
  assert.equal(ZONE_CENTER_LIMIT, 150);
  for (let s = 1; s <= 300; s += 1) {
    for (const c of planZone(mulberry32(s), ZONE_CENTER_LIMIT)) assert.ok(Math.hypot(c.cx, c.cz) <= 150 + 1e-6, 'zone centre in the sea');
  }
  setMap('himgiri');
});

ok('two rooms on different maps run interleaved without mixing worlds', () => {
  const a = mk('A', 'himgiri'); const b = mk('B', 'island');
  assert.equal(a.mapId, 'himgiri'); assert.equal(b.mapId, 'island');
  assert.notEqual(a.world, b.world);
  for (const r of [a, b]) r.handle(1, C2G.READY, {}, () => {});
  for (let i = 0; i < 40; i += 1) {
    a.tick(0.05); assert.equal(currentMapId(), 'himgiri');
    b.tick(0.05); assert.equal(currentMapId(), 'island');
  }
  // let the human of each room jump and land, alternating rooms every step
  const meA = a.byUser.get(1); const meB = b.byUser.get(1);
  a.handle(1, C2G.JUMP, {}, () => {}); b.handle(1, C2G.JUMP, {}, () => {});
  let guard = 0;
  while ((meA.state === 'air' || meB.state === 'air') && guard++ < 4000) {
    for (const [r, me] of [[a, meA], [b, meB]]) {
      if (me.state !== 'air') continue;
      if (!me.chute && me.y < 140) r.handle(1, C2G.CHUTE, {});
      const v = me.chute ? 7 : 42;
      r.tick(0.05);
      r.handle(1, C2G.MOVE, { x: me.x, y: me.y - v * 0.05, z: me.z, yaw: 0, pitch: 0 });
    }
  }
  assert.equal(meA.state, 'ground'); assert.equal(meB.state, 'ground');
  setMap('himgiri'); assert.ok(Math.abs(meA.y - groundY(meA.x, meA.z)) < 1.5, 'room A ground height is from Himgiri');
  setMap('island'); assert.ok(Math.abs(meB.y - groundY(meB.x, meB.z)) < 1.5, 'room B ground height is from Neel Dweep');
  assert.ok(b.initFor(meB).bmap === 'island' && a.initFor(meA).bmap === 'himgiri');
});

ok('matchmaking carries the chosen map (battle royale only; bad value -> default)', () => {
  const sent = []; const matches = [];
  const players = { isOnline: () => true, emitTo: (u, ev, p) => sent.push({ u, ev, p }), card: (u) => ({ id: u, username: 'u' + u, avatar: 'tiger', level: 1 }) };
  const parties = { get: () => null, teamUnit: (u) => [u], setMode: () => ({ ok: true }) };
  const mm = new Matchmaker({ players, parties, cfg: { targetPlayers: 1, minRealPlayers: 1, maxWaitSec: 1, botsEnabled: false }, onMatchReady: (m) => matches.push(m), now: () => 1 });
  assert.ok(mm.join(1, 'solo', 'day', undefined, 'island').ok); mm.tick();
  assert.equal(matches.at(-1).bmap, 'island');
  assert.ok(mm.join(2, 'solo', 'day', undefined, 'garbage').ok); mm.tick();
  assert.equal(matches.at(-1).bmap, DEFAULT_MAP);
  assert.ok(mm.join(3, 'squad', 'day', undefined, 'island').ok); mm.tick();
  assert.equal(matches.at(-1).bmap, 'island');
  assert.ok(sent.filter((s) => s.ev && s.p?.matchId).every((s) => 'bmap' in s.p), 'MATCH_READY includes bmap');
});

console.log(`${n} map tests passed`);
