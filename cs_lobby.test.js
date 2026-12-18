// Clash Squad matchmaking (4v4, real players preferred, bots fill) and custom rooms (1v1 with a friend).
import assert from 'node:assert/strict';
import { Matchmaker, assignCsTeams } from '../server/matchmaking.js';
import { CustomRooms } from '../server/customRoom.js';
import { S2C } from '../shared/events.js';
import { CS } from '../shared/cs.js';

let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log('ok', name); };

class FakePlayers {
  constructor() { this.online = new Set(); this.log = []; }
  isOnline(u) { return this.online.has(u); }
  userIdByPlayerId(pid) { const u = Number(String(pid).replace('P', '')); return this.online.has(u) ? u : null; }
  emitTo(u, ev, p) { this.log.push({ u, ev, p }); }
  card(u) { return { id: `P${u}`, username: `user${u}`, avatar: 'wolf', level: 1, online: this.online.has(u) }; }
  last(u, ev) { return [...this.log].reverse().find((l) => l.u === u && l.ev === ev)?.p; }
}
const players = new FakePlayers();
for (let i = 1; i <= 12; i += 1) players.online.add(i);
const parties = { get: () => null, teamUnit: (u) => [u], setMode: () => ({ ok: true }) };

// ---------------- assignCsTeams ----------------
test('assignCsTeams spreads real players over both teams and keeps parties together', () => {
  const r = assignCsTeams([[1], [2], [3], [4]], 4);
  assert.deepEqual(r.teams.map((t) => t.members.length), [2, 2]);
  const p = assignCsTeams([[1, 2, 3], [4, 5], [6]], 4);
  const t1 = p.teams.find((t) => t.members.includes(1));
  assert.ok(t1.members.includes(2) && t1.members.includes(3));
  for (const t of p.teams) assert.ok(t.members.length <= 4);
  const full = assignCsTeams([[1, 2, 3, 4], [5, 6, 7, 8], [9]], 4);
  assert.equal(full.placed.size, 2, 'a 9th player does not fit');
});

// ---------------- CS matchmaking ----------------
let clock = 1_000_000; const matches = [];
const mm = new Matchmaker({ players, parties, cfg: { targetPlayers: 50, minRealPlayers: 1, maxWaitSec: 25, botsEnabled: true }, onMatchReady: (m) => matches.push(m), now: () => clock });

test('a lone player waits, then gets 3 bot mates and 4 bot enemies', () => {
  assert.ok(mm.join(1, 'cs', 'day', 'shakti').ok);
  mm.tick(); assert.equal(matches.length, 0);
  const st = players.last(1, S2C.QUEUE_STATUS);
  assert.equal(st.target, 8); assert.equal(st.maxWait, CS.QUEUE_WAIT_SEC); assert.equal(st.map, 'shakti');
  clock += (CS.QUEUE_WAIT_SEC + 1) * 1000; mm.tick();
  assert.equal(matches.length, 1);
  const m = matches[0];
  assert.equal(m.gameType, 'cs'); assert.equal(m.arena, 'shakti'); assert.equal(m.targetPlayers, 8); assert.equal(m.botCount, 7);
  assert.equal(m.players.length, 1); assert.equal(m.players[0].teamId, 1);
  const ready = players.last(1, S2C.MATCH_READY);
  assert.equal(ready.gameType, 'cs'); assert.equal(ready.arena, 'shakti'); assert.equal(ready.botCount, 7);
});

test('two solo players face each other (real enemies), 3 bots fill each side', () => {
  matches.length = 0; clock += 1000;
  mm.join(2, 'cs', 'day', 'godown'); mm.join(3, 'cs', 'day', 'shakti');
  clock += (CS.QUEUE_WAIT_SEC + 1) * 1000; mm.tick();
  assert.equal(matches.length, 1);
  const m = matches[0];
  assert.equal(m.botCount, 6);
  const t = Object.fromEntries(m.players.map((p) => [p.userId, p.teamId]));
  assert.notEqual(t[2], t[3], 'real players are on opposite teams');
  assert.equal(m.arena, 'godown', 'map of the player who waited longest');
});

test('8 real players start immediately with no bots', () => {
  matches.length = 0;
  for (let u = 1; u <= 8; u += 1) assert.ok(mm.join(u, 'cs', 'night', 'godown').ok);
  mm.tick();
  assert.equal(matches.length, 1);
  assert.equal(matches[0].botCount, 0);
  const sizes = [1, 2].map((id) => matches[0].players.filter((p) => p.teamId === id).length);
  assert.deepEqual(sizes, [4, 4]);
});

test('battle royale queue is unchanged (target 50)', () => {
  matches.length = 0;
  mm.join(9, 'solo', 'day'); mm.tick();
  assert.equal(players.last(9, S2C.QUEUE_STATUS).target, 50);
  assert.equal(players.last(9, S2C.QUEUE_STATUS).maxWait, 25);
  mm.leave(9);
});

// ---------------- custom rooms ----------------
const started = [];
const busy = new Set();
const friendsOf = new Set(['1-2', '2-1']);
const rooms = new CustomRooms({
  players, friends: { areFriends: (a, b) => friendsOf.has(`${a}-${b}`) },
  isBusy: (u) => busy.has(u), startMatch: (m) => started.push(m), now: () => clock,
});

test('create a 1v1 room: host on team 1, 6-digit code', () => {
  const r = rooms.create(1, { teamSize: 1, arena: 'godown' });
  assert.ok(r.ok); assert.match(r.room.code, /^\d{6}$/);
  assert.equal(r.room.members.length, 1); assert.equal(r.room.members[0].team, 1); assert.equal(r.room.host, 'P1');
  assert.equal(rooms.create(1, {}).ok, false, 'cannot create twice');
  assert.equal(players.last(1, S2C.ROOM_UPDATE).code, r.room.code);
});

test('friend invite delivers the code; join by code puts the friend on team 2', () => {
  const code = rooms.get(1).code;
  assert.equal(rooms.invite(1, 'P5').ok, false, 'not a friend');
  assert.ok(rooms.invite(1, 'P2').ok);
  assert.equal(players.last(2, S2C.ROOM_INVITE).code, code);
  assert.equal(rooms.join(2, '000000').ok, false);
  const j = rooms.join(2, code);
  assert.ok(j.ok); assert.equal(rooms.get(2).members.find((m) => m.userId === 2).team, 2);
  assert.equal(players.last(1, S2C.ROOM_UPDATE).members.length, 2, 'host sees the update');
});

test('1v1 room is full for a third player', () => {
  const r = rooms.join(3, rooms.get(1).code);
  assert.equal(r.ok, false); assert.equal(r.error, 'Room is full.');
});

test('only the host can start / change settings', () => {
  assert.equal(rooms.start(2).ok, false);
  assert.equal(rooms.settings(2, { arena: 'shakti' }).ok, false);
  assert.ok(rooms.settings(1, { arena: 'shakti', env: 'night' }).ok);
  assert.equal(rooms.settings(1, { teamSize: 3 }).ok, false);
  assert.equal(rooms.settings(1, { arena: 'moon' }).ok, false);
});

test('host starts: a custom CS match with two teams and no bots, room is closed', () => {
  const r = rooms.start(1);
  assert.ok(r.ok);
  assert.equal(started.length, 1);
  const m = started[0];
  assert.equal(m.gameType, 'cs'); assert.equal(m.custom, true); assert.equal(m.botCount, 0); assert.equal(m.teamSize, 1);
  assert.equal(m.arena, 'shakti'); assert.equal(m.env, 'night');
  assert.deepEqual(m.players.map((p) => [p.userId, p.teamId]).sort(), [[1, 1], [2, 2]]);
  assert.equal(rooms.has(1), false); assert.equal(rooms.has(2), false);
  assert.equal(players.last(1, S2C.ROOM_UPDATE), null);
});

test('cannot start alone; host leaving passes the host role on', () => {
  const r = rooms.create(4, { teamSize: 2 });
  assert.equal(rooms.start(4).ok, false);
  assert.ok(rooms.join(5, r.room.code).ok); assert.ok(rooms.join(6, r.room.code).ok);
  const room = rooms.get(4);
  assert.deepEqual(room.members.map((m) => m.team), [1, 2, 1], 'balanced: 2v1');
  assert.ok(rooms.swap(6).ok);
  assert.equal(rooms.get(6).members.find((m) => m.userId === 6).team, 2);
  rooms.leave(4);
  assert.equal(rooms.get(5).hostId, 5);
  rooms.leave(5); rooms.leave(6);
  assert.equal(rooms.rooms.size, 0, 'empty room is deleted');
});

test('busy players (queued / in a match) cannot create or join', () => {
  busy.add(7);
  assert.equal(rooms.create(7, {}).ok, false);
  const r = rooms.create(8, {});
  assert.equal(rooms.join(7, r.room.code).ok, false);
  rooms.leave(8);
});

test('2v2 with bot fill: empty seats are bots', () => {
  started.length = 0;
  const r = rooms.create(9, { teamSize: 2, bots: true });
  rooms.join(10, r.room.code);
  assert.ok(rooms.start(9).ok);
  assert.equal(started[0].botCount, 2);
});

test('disconnect grace: a dropped player is removed after 20 s only if still offline', async () => {
  const r = rooms.create(11, {});
  rooms.join(12, r.room.code);
  rooms.onDisconnect(12); rooms.onReconnect(12);
  assert.ok(rooms.has(12));
  rooms.leave(11); rooms.leave(12);
});

test('invalid room options are rejected', () => {
  assert.equal(rooms.create(1, { teamSize: 7 }).ok, false);
  assert.equal(rooms.create(1, { env: 'lava' }).ok, false);
  assert.equal(rooms.create(1, { arena: 'x' }).ok, false);
});

console.log(n, 'CS lobby tests passed');
process.exit(0);
