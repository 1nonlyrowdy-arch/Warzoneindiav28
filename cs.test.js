// Clash Squad rooms (4v4 + 1v1 custom) and the 30 s gloo-wall melt.
import assert from 'node:assert/strict';
import { GameRoom } from '../server/gameRoom.js';
import { C2G, G2C } from '../shared/events.js';
import { GLOO, POSE } from '../shared/game.js';
import { CS, arenaById, arenaCenter, csSpawns } from '../shared/cs.js';

let n = 0;
const ok = (name, fn) => { fn(); n += 1; console.log('ok', name); };

function mk({ humans, bots = 0, teamSize = 1, custom = false, arena = 'godown' }) {
  const log = []; const fin = [];
  const room = new GameRoom({
    id: 'cs1', mode: 'cs', env: 'day', teamSize, target: teamSize * 2, botCount: bots, cs: { arena, custom },
    humans: humans.map(([u, team]) => ({ userId: u, teamId: team, profile: { username: `P${u}`, avatar: 'tiger', skin: 'jungle_commando', character: 'fauji', level: 5, weapon: 'ar5_garuda', settings: {} } })),
    emit: { to: (uid, ev, p) => log.push({ uid, ev, p }) },
    hooks: { onFinish: (u, r) => { fin.push({ u, r }); return null; }, onEmpty() {} },
    cfg: { humansAllied: true, botsCantKill: true }, // CS must ignore both
  });
  for (const [u] of humans) room.handle(u, C2G.READY, {}, () => {});
  return { room, log, fin };
}
const run = (room, sec) => { for (let i = 0; i < sec * 20; i += 1) room.tick(0.05); };
const lastCs = (log, k) => log.filter((l) => l.ev === G2C.CS && l.p.k === k).pop()?.p;

// ---------------- 1v1 custom room ----------------
const { room, log, fin } = mk({ humans: [[1, 1], [2, 2]], custom: true });
const a = room.byUser.get(1); const b = room.byUser.get(2);

ok('ready starts round 1 in freeze, everybody on the ground at their spawn', () => {
  assert.equal(room.phase, 'playing');
  assert.equal(room.cs.round, 1); assert.equal(room.cs.state, 'freeze');
  assert.equal(a.state, 'ground'); assert.equal(b.state, 'ground');
  const arena = arenaById('godown'); const c = arenaCenter(arena);
  for (const e of [a, b]) assert.ok(Math.hypot(e.x - c.cx, e.z - c.cz) < arena.r);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 40, 'teams start far apart');
  assert.ok(a.inv.gun() && a.inv.armor && a.inv.helmet);
  assert.ok(lastCs(log, 'round'));
});
ok('humans never allied in CS even with humansAllied cfg', () => assert.equal(room.cfg.humansAllied, false));
ok('no damage or shooting during the countdown', () => {
  const hp = b.hp;
  assert.equal(room.applyDamage(b, a, 50, {}), 0);
  room.handle(1, C2G.SHOOT, { dx: 0, dy: 0, dz: 1 });
  assert.equal(b.hp, hp);
});
ok('moving is ignored while frozen', () => {
  const x = a.x;
  room.handle(1, C2G.MOVE, { x: a.x + 0.3, y: a.y, z: a.z, yaw: 0, pitch: 0 });
  assert.equal(a.x, x);
});
run(room, CS.FREEZE + 0.2);
ok('round goes live', () => { assert.equal(room.cs.state, 'live'); assert.ok(lastCs(log, 'live')); });
ok('arena wall: players cannot leave the circle', () => {
  const arena = room.cs.arena; const c = arenaCenter(arena);
  a.x = c.cx + arena.r - 3; a.z = c.cz; a.lastMoveT = room.t - 0.5;
  room.handle(1, C2G.MOVE, { x: a.x + 2.5, y: a.y, z: a.z, yaw: 0, pitch: 0 });
  assert.ok(Math.hypot(a.x - c.cx, a.z - c.cz) <= arena.r);
  const sp = csSpawns(arena); a.x = sp.a[0].x; a.z = sp.a[0].z; a.y = sp.a[0].y;
});
ok('first kill wins the round (1v1) and a 4 s pause follows', () => {
  room.applyDamage(b, a, 9999, { weapon: 'ar5_garuda', head: true });
  assert.equal(b.alive, false);
  assert.equal(room.cs.state, 'over'); assert.deepEqual([room.cs.score[1], room.cs.score[2]], [1, 0]);
  const e = lastCs(log, 'end'); assert.equal(e.win, 1); assert.equal(e.over, false);
  assert.equal(room.walls.size, 0);
});
ok('no damage during the pause', () => assert.equal(room.applyDamage(a, b, 50, {}), 0));
run(room, CS.OVER + 0.2);
ok('round 2: both respawn at full health at their own spawn', () => {
  assert.equal(room.cs.round, 2); assert.equal(room.cs.state, 'freeze');
  assert.equal(a.hp, 100); assert.equal(b.hp, 100); assert.equal(b.state, 'ground'); assert.equal(b.pose, POSE.STAND);
  const sp = csSpawns(room.cs.arena);
  assert.ok(sp.a.some((p) => Math.hypot(p.x - a.x, p.z - a.z) < 0.01));
  assert.ok(sp.b.some((p) => Math.hypot(p.x - b.x, p.z - b.z) < 0.01));
  assert.equal(a.kills, 1, 'kills carry over');
});

// play until somebody has 4 wins: b wins rounds 2,3,4 and a wins round 5? -> keep a ahead: a wins 3 more
function winRound(winner, loser) {
  run(room, CS.FREEZE + 0.2);
  room.applyDamage(room.byUser.get(loser), room.byUser.get(winner), 9999, { weapon: 'ar5_garuda' });
  run(room, CS.OVER + 0.2);
}
winRound(2, 1); // 1-1
ok('score 1-1 after round 2', () => assert.deepEqual([room.cs.score[1], room.cs.score[2]], [1, 1]));
winRound(1, 2); winRound(1, 2); // 3-1
ok('match not over at 3 wins', () => { assert.equal(room.phase, 'playing'); assert.equal(room.cs.round, 5); });
run(room, CS.FREEZE + 0.2);
room.applyDamage(b, a, 9999, { weapon: 'ar5_garuda' }); // 4-1
ok('4th win ends the match immediately after the pause', () => {
  assert.equal(room.cs.over, true);
  assert.equal(lastCs(log, 'end').over, true);
});
run(room, CS.OVER + 0.2);
ok('match ended with correct result and NO rewards for custom rooms', () => {
  assert.equal(room.phase, 'ended');
  const w = fin.find((f) => f.u === 1); const l = fin.find((f) => f.u === 2);
  assert.ok(w.r.won && !l.r.won);
  assert.deepEqual(w.r.cs.score, [4, 1]); assert.deepEqual(l.r.cs.score, [1, 4]);
  assert.equal(w.r.rewards.gold, 0); assert.equal(w.r.custom, true);
  assert.equal(w.r.rewards.diamonds, 500); assert.equal(l.r.rewards.diamonds, 0);
  assert.ok(log.some((x) => x.uid === 1 && x.ev === G2C.END && x.p.won));
});

// ---------------- 4v4 with bots ----------------
const m4 = mk({ humans: [[10, 1]], bots: 7, teamSize: 4 });
ok('4v4: 1 human + 3 bot mates vs 4 bot enemies', () => {
  const r = m4.room;
  assert.equal(r.entities.length, 8);
  assert.equal(r.teams.get(1).members.length, 4); assert.equal(r.teams.get(2).members.length, 4);
  assert.equal(r.teams.get(1).members.filter((x) => !x.bot).length, 1);
  assert.ok(r.cfg.botsCantKill === false);
});
ok('bots fight: simulate until the match ends, rounds advance and bots can kill the human', () => {
  const r = m4.room; let guard = 0;
  while (r.phase !== 'ended' && guard++ < 20 * 60 * 25) {
    r.tick(0.05);
    // the human idles; keep it connected
  }
  assert.equal(r.phase, 'ended', `match should finish (round ${r.cs.round}, score ${r.cs.score[1]}-${r.cs.score[2]})`);
  assert.ok(r.cs.round <= CS.ROUNDS);
  assert.ok(Math.max(r.cs.score[1], r.cs.score[2]) >= CS.WINS || r.cs.round === CS.ROUNDS);
  const me = r.byUser.get(10);
  assert.ok(m4.fin.some((f) => f.u === 10));
  console.log('   4v4 bot match:', r.cs.score[1], '-', r.cs.score[2], 'rounds', r.cs.round, 'human kills', me.kills, 'sim s', Math.round(r.t));
  assert.ok(m4.fin[0].r.rewards.gold > 0, 'matchmaking CS pays rewards');
  assert.equal(m4.fin[0].r.rewards.diamonds, m4.fin[0].r.won ? 500 : 0);
});

// ---------------- forfeit ----------------
const f1 = mk({ humans: [[20, 1], [21, 2]], custom: true });
run(f1.room, CS.FREEZE + 1);
f1.room.leave(f1.room.byUser.get(21));
ok('leaving a 1v1 gives the other player the win', () => {
  assert.equal(f1.room.phase, 'ended');
  const w = f1.fin.find((f) => f.u === 20);
  assert.ok(w && w.r.won && w.r.cs.forfeit);
});

// ---------------- round timeout ----------------
const t1 = mk({ humans: [[30, 1], [31, 2]], custom: true });
run(t1.room, CS.FREEZE + 0.2);
t1.room.byUser.get(31).hp = 40; // player 31 is weaker
run(t1.room, CS.ROUND_TIME + 0.2);
ok('time out: team with more health wins the round', () => {
  assert.equal(t1.room.cs.score[1], 1); assert.equal(lastCs(t1.log, 'end').reason, 'time');
});

// ---------------- gloo wall melt (battle royale rules) ----------------
const br = new GameRoom({
  id: 'br1', mode: 'solo', env: 'day', teamSize: 1, target: 3, botCount: 2,
  humans: [{ userId: 40, teamId: 1, profile: { username: 'P40', avatar: 'tiger', skin: 'jungle_commando', character: 'fauji', level: 1, weapon: 'm1887', settings: {} } }],
  emit: { to: () => {} }, hooks: {}, cfg: {},
});
const events = [];
br.emit = { to: (uid, ev, p) => events.push({ ev, p }) };
const me = br.byUser.get(40);
me.state = 'ground'; me.pose = POSE.STAND; me.x = -100; me.z = -100; me.y = 3; br.phase = 'playing';
ok('gloo wall carries its age and melts exactly after GLOO.life seconds', () => {
  assert.equal(GLOO.life, 30);
  const r = br.placeGloo(me); assert.ok(r.ok);
  const id = r.id;
  for (let i = 0; i < 20 * 29; i += 1) br.tick(0.05);
  assert.ok(br.walls.has(id), 'still standing at 29 s');
  for (let i = 0; i < 20 * 2; i += 1) br.tick(0.05);
  assert.ok(!br.walls.has(id), 'gone after 30 s');
  assert.ok(events.some((e) => e.ev === G2C.GLOO_DEL && e.p === id));
  assert.equal(me.walls.length, 0);
});
ok('every wall melts on its own timer (staggered placement)', () => {
  const ids = [];
  for (let k = 0; k < 3; k += 1) { me.x += 4; const r = br.placeGloo(me); assert.ok(r.ok); ids.push(r.id); for (let i = 0; i < 20 * 5; i += 1) br.tick(0.05); }
  // placed at t0, t0+5, t0+10; now t0+15 -> all alive; at +30.2 first gone, others still there
  for (let i = 0; i < 20 * 15.2; i += 1) br.tick(0.05);
  assert.ok(!br.walls.has(ids[0]) && br.walls.has(ids[1]) && br.walls.has(ids[2]));
  for (let i = 0; i < 20 * 10; i += 1) br.tick(0.05);
  assert.equal(br.walls.size, 0);
});

console.log(n, 'CS tests passed');
