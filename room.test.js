import assert from 'node:assert/strict';
import { GameRoom } from '../server/gameRoom.js';
import { C2G, G2C } from '../shared/events.js';
import { GLOO, PLANE, MEDKIT_MAX, MEDKIT_DRIP_SEC } from '../shared/game.js';
import { groundY, collidersNear, inWater } from '../shared/map.js';

// A flat spot with no building within 10 m (the random landing point sometimes made the gloo test flaky).
function openSpot() {
  for (let x = -250; x <= 250; x += 10) for (let z = -250; z <= 250; z += 10) {
    if (inWater(x, z, 50) || Math.abs(groundY(x, z) - groundY(x + 6, z)) > 0.3 || Math.abs(groundY(x, z) - groundY(x, z + 6)) > 0.3) continue;
    if (!collidersNear(x, z, 10).some((c) => c.solid !== false)) return { x, z };
  }
  throw new Error('no open spot');
}

const log = [];
const emit = { to: (uid, ev, p) => log.push({ uid, ev, p }) };
const mk = (humans, bots = 8, teamSize = 1) => new GameRoom({
  id: 'm1', mode: 'solo', env: 'snow', teamSize, target: humans.length + bots, botCount: bots,
  humans: humans.map((u, i) => ({ userId: u, teamId: i + 1, profile: { username: 'P' + u, avatar: 'tiger', skin: 'jungle_commando', character: u === 2 ? 'wukong' : 'fauji', level: 5, weapon: 'm1887', settings: {} } })),
  emit, hooks: { onFinish: (u, r) => { fin.push({ u, r }); return null; }, onEmpty() {} },
  cfg: { crateTtl: 100 },
});
const fin = [];
let n = 0;
const ok = (name, fn) => { fn(); n += 1; console.log('ok', name); };

const room = mk([1, 2]);
const me = room.byUser.get(1);
let init; room.handle(1, C2G.READY, {}, (r) => { init = r; });
room.handle(2, C2G.READY, {}, () => {});
ok('ready starts plane', () => { assert.equal(room.phase, 'plane'); assert.ok(init.init.roster.length === 10); assert.equal(me.state, 'plane'); });

for (let i = 0; i < 20; i++) room.tick(0.05);
room.handle(1, C2G.JUMP, {}, () => {});
ok('jump', () => assert.equal(me.state, 'air'));
// freefall to the ground by simulated honest client
let guard = 0;
while (me.state === 'air' && guard++ < 4000) {
  if (!me.chute && me.y < 140) room.handle(1, C2G.CHUTE, {});
  const v = me.chute ? 7 : 42;
  room.tick(0.05);
  room.handle(1, C2G.MOVE, { x: me.x, y: me.y - v * 0.05, z: me.z, yaw: 0, pitch: 0 });
}
ok('lands', () => assert.equal(me.state, 'ground'));

ok('medkits arrive one at a time, never above the cap of 10', () => {
  me.hp = 100; me.inv.items.medkit = 0; me.nextMedkit = null;
  const runFor = (sec) => { for (let i = 0; i < sec / 0.05; i++) { me.hp = 100; room.tick(0.05); } };
  runFor(1); assert.equal(me.inv.count('medkit'), 0, 'nothing yet');
  runFor(MEDKIT_DRIP_SEC + 1); assert.equal(me.inv.count('medkit'), 1, 'first medkit after the interval');
  runFor(MEDKIT_DRIP_SEC); assert.equal(me.inv.count('medkit'), 2, 'one more per interval');
  me.inv.items.medkit = MEDKIT_MAX; runFor(MEDKIT_DRIP_SEC * 2 + 1); assert.equal(me.inv.count('medkit'), MEDKIT_MAX, 'capped');
  me.backpack = 3; me.inv.items.medkit = 0; const r = me.inv.add({ kind: 'item', id: 'medkit', count: 30 }); assert.equal(r.taken, MEDKIT_MAX, 'looting cannot exceed 10 even with a big backpack');
  me.backpack = 0; me.inv.items.medkit = 0;
});
ok('speed hack corrected', () => {
  const x0 = me.x; log.length = 0;
  room.tick(0.05);
  room.handle(1, C2G.MOVE, { x: me.x + 40, y: me.y, z: me.z, yaw: 0 });
  assert.equal(me.x, x0);
  assert.ok(log.some((l) => l.ev === G2C.CORRECT));
});
ok('gloo max 3 oldest removed', () => {
  const spot = openSpot(); me.x = spot.x; me.z = spot.z; me.y = groundY(spot.x, spot.z); me.yaw = 0;
  const ids = [];
  for (let i = 0; i < 5; i++) { for (let k = 0; k < 14; k++) room.tick(0.05); const r = room.placeGloo(me); if (r.ok) ids.push(r.id); me.x += 0.001; }
  assert.equal(me.walls.length, GLOO.max);
  assert.equal(room.walls.size >= 1 && [...room.walls.values()].filter((w) => w.owner === me.i).length, GLOO.max);
  assert.ok(ids.length >= 4);
  assert.ok(!room.walls.has(ids[0]));
});
ok('fauji skill expires', () => {
  assert.ok(room.useSkill(me).ok);
  assert.equal(me.shield, 40);
  for (let i = 0; i < 230; i++) room.tick(0.05);
  assert.equal(me.skillActive, false); assert.equal(me.shield, 0);
  assert.ok(!room.useSkill(me).ok);
});
ok('kill makes crate with real inventory', () => {
  const victim = room.entities.find((e) => e.bot && e.alive);
  victim.state = 'ground'; victim.inv.add({ kind: 'weapon', id: 'ar5_garuda', count: 1, mag: 30 });
  const ids = victim.inv.toEntries().map((x) => x.id);
  room.applyDamage(victim, me, 9999, { weapon: 'm1887', head: true });
  assert.equal(victim.alive, false);
  const crate = [...room.loot.crates.values()].find((c) => c.name === victim.name);
  assert.ok(crate && ids.every((id) => crate.entries.some((e) => e.id === id)));
  assert.equal(me.kills, 1);
  assert.ok(log.some((l) => l.ev === G2C.KILL && l.p.vr === 0));
});
ok('zone damages outside', () => {
  me.x = 295; me.z = 295; const hp = me.hp;
  room.t = room.zoneT0 + 100; room.zoneCache = null;
  for (let i = 0; i < 25; i++) room.tick(0.05);
  assert.ok(me.hp < hp || me.state === 'dead');
});
ok('win ends match with rewards', () => {
  const r2 = mk([5], 3); r2.handle(5, C2G.READY, {}, () => {});
  const p = r2.byUser.get(5);
  for (const e of r2.entities) if (e !== p) r2.applyDamage(e, p, 9999, {});
  assert.equal(r2.phase, 'ended');
  assert.ok(fin.some((f) => f.u === 5 && f.r.won && f.r.placement === 1));
});
console.log(n, 'room tests passed');
