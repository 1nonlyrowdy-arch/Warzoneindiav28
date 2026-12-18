// Phase 1 server-logic tests. No network, no express/socket.io needed: run with `npm test`.
import assert from 'node:assert/strict';
import { Database } from '../server/database.js';
import { registerUser, loginUser, createSession, authenticateToken, logoutToken, verifyPassword, hashPassword } from '../server/authentication.js';
import { buildProfile, buildCard, buyItem, equipSkin, equipWeapon, setAvatar } from '../server/inventory.js';
import { FriendsService } from '../server/friends.js';
import { PartyManager } from '../server/party.js';
import { Matchmaker, assignTeams } from '../server/matchmaking.js';
import { levelFromXp, xpForLevel, sanitizeSettings, LEVEL_UP_GOLD, LEVEL_UP_DIAMONDS, MAX_LEVEL } from '../shared/config.js';

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed += 1; console.log(`  ok  ${name}`); }
  catch (e) { console.error(`FAIL  ${name}\n`, e); process.exitCode = 1; }
};

class FakePlayers {
  constructor(db) { this.db = db; this.online = new Set(); this.log = []; }
  isOnline(u) { return this.online.has(u); }
  userIdByPlayerId(pid) { const r = this.db.getUserByPlayerId(pid); return r && this.online.has(r.id) ? r.id : null; }
  emitTo(u, ev, p) { this.log.push({ u, ev, p }); }
  card(u) { const r = this.db.getUserById(u); return r ? { ...buildCard(r), online: this.online.has(u) } : null; }
  last(u, ev) { return [...this.log].reverse().find((l) => l.u === u && l.ev === ev)?.p; }
}

async function mkUser(db, name) {
  const r = await registerUser(db, { username: name, password: 'secret123', avatar: 'wolf' });
  assert.ok(r.ok, r.error);
  return r.userId;
}

console.log('Phase 1 tests');

await test('xp / level curve', () => {
  assert.deepEqual(levelFromXp(0), { level: 1, xpIntoLevel: 0, xpForNext: xpForLevel(1) });
  assert.equal(xpForLevel(1), 400);
  const l2 = levelFromXp(xpForLevel(1));
  assert.equal(l2.level, 2);
  assert.equal(l2.xpIntoLevel, 0);
  assert.equal(levelFromXp(1e9).level, 100);
});

await test('level-up pays 2000 gold + 2000 diamonds per level, only once; level 100 gives the emote', async () => {
  const db = new Database(':memory:');
  const uid = await mkUser(db, 'levelguy');
  const g0 = db.getUserById(uid).gold; const d0 = db.getUserById(uid).diamonds;
  db.addRewards(uid, { xp: xpForLevel(1) - 1 }); // not enough yet
  assert.equal(db.getUserById(uid).gold, g0);
  db.addRewards(uid, { xp: 1 }); // level 2
  assert.equal(db.getUserById(uid).gold, g0 + LEVEL_UP_GOLD);
  assert.equal(db.getUserById(uid).diamonds, d0 + LEVEL_UP_DIAMONDS);
  db.addRewards(uid, { xp: 5 }); // same level: nothing
  assert.equal(db.getUserById(uid).gold, g0 + LEVEL_UP_GOLD);
  db.addRewards(uid, { xp: xpForLevel(2) + xpForLevel(3) - 5 }); // two levels at once -> 4000 each more
  assert.equal(db.getUserById(uid).gold, g0 + 3 * LEVEL_UP_GOLD);
  const hasEmote = () => !!db.db.prepare("SELECT 1 FROM events WHERE uid = ? AND k = 'emote:lvl100'").get(uid);
  assert.equal(hasEmote(), false);
  db.addRewards(uid, { xp: 1e9 }); // straight to the cap
  assert.equal(levelFromXp(db.getUserById(uid).xp).level, MAX_LEVEL);
  assert.equal(db.getUserById(uid).gold, g0 + (MAX_LEVEL - 1) * LEVEL_UP_GOLD); // levels 2..100, each once
  assert.equal(db.getUserById(uid).diamonds, d0 + (MAX_LEVEL - 1) * LEVEL_UP_DIAMONDS);
  assert.equal(hasEmote(), true);
  db.addRewards(uid, { xp: 1e9 }); // nothing more at max level
  assert.equal(db.getUserById(uid).gold, g0 + (MAX_LEVEL - 1) * LEVEL_UP_GOLD);
});

await test('settings are sanitised', () => {
  const s = sanitizeSettings({ quality: 'ultra', master: 5, sensitivity: -3, showFps: 'yes' });
  assert.equal(s.quality, 'medium');
  assert.equal(s.master, 1);
  assert.equal(s.sensitivity, 0.2);
  assert.equal(s.showFps, false);
});

await test('password is hashed, never plain', async () => {
  const h = await hashPassword('hunter22');
  assert.ok(h.startsWith('scrypt$'));
  assert.ok(!h.includes('hunter22'));
  assert.equal(await verifyPassword('hunter22', h), true);
  assert.equal(await verifyPassword('hunter23', h), false);
});

const db = new Database(':memory:');

await test('register validates input and rejects duplicates (case-insensitive)', async () => {
  assert.equal((await registerUser(db, { username: 'ab', password: 'secret123' })).ok, false);
  assert.equal((await registerUser(db, { username: 'bad name', password: 'secret123' })).ok, false);
  assert.equal((await registerUser(db, { username: 'okname', password: '123' })).ok, false);
  const a = await registerUser(db, { username: 'Arjun_01', password: 'secret123', avatar: 'tiger' });
  assert.ok(a.ok);
  const dup = await registerUser(db, { username: 'arjun_01', password: 'secret123' });
  assert.equal(dup.ok, false);
  assert.equal(dup.status, 409);
});

await test('new account gets starter profile + unique 8-digit player id', async () => {
  const row = db.getUserByName('arjun_01');
  const p = buildProfile(db, row);
  assert.match(p.id, /^\d{8}$/);
  assert.equal(p.gold, 1500);
  assert.equal(p.diamonds, 100);
  assert.equal(p.level, 1);
  assert.deepEqual(p.inventory.skins, ['jungle_commando']);
  assert.ok(p.inventory.weapons.includes('ar5_garuda'));
  assert.notEqual(row.pass_hash, 'secret123');
});

await test('login, session token, logout', async () => {
  assert.equal((await loginUser(db, { username: 'arjun_01', password: 'wrong-pass' })).ok, false);
  const ok = await loginUser(db, { username: 'ARJUN_01', password: 'secret123' });
  assert.ok(ok.ok);
  const s = createSession(db, ok.userId, true);
  assert.equal(authenticateToken(db, s.token)?.id, ok.userId);
  assert.equal(authenticateToken(db, 'garbage'), null);
  logoutToken(db, s.token);
  assert.equal(authenticateToken(db, s.token), null);
});

await test('login lockout after repeated failures', async () => {
  await mkUser(db, 'locky');
  for (let i = 0; i < 5; i += 1) await loginUser(db, { username: 'locky', password: 'nope-nope' });
  const r = await loginUser(db, { username: 'locky', password: 'secret123' });
  assert.equal(r.status, 429);
});

await test('shop: server-side price, atomic, no double buy', async () => {
  const id = await mkUser(db, 'shopper');
  assert.equal(buyItem(db, id, 'skin', 'tiranga_ace').error, 'NOT_ENOUGH_DIAMONDS'); // 160 > 100
  assert.equal(buyItem(db, id, 'skin', 'desert_storm').ok, true); // 800 gold
  assert.equal(db.getUserById(id).gold, 700);
  assert.equal(buyItem(db, id, 'skin', 'desert_storm').error, 'ALREADY_OWNED');
  assert.equal(buyItem(db, id, 'skin', 'himalayan_guard').error, 'NOT_ENOUGH_GOLD'); // 2200 > 700
  assert.equal(buyItem(db, id, 'skin', 'jungle_commando').error, 'NOT_FOR_SALE'); // starter item
  assert.equal(buyItem(db, id, 'weapon', 'nonexistent').error, 'INVALID_ITEM');
  assert.equal(db.getUserById(id).gold, 700);
});

await test('equip requires ownership', async () => {
  const id = db.getUserByName('shopper').id;
  assert.equal(equipSkin(db, id, 'golden_eagle').error, 'NOT_OWNED');
  assert.equal(equipSkin(db, id, 'desert_storm').ok, true);
  assert.equal(db.getUserById(id).skin, 'desert_storm');
  assert.equal(equipWeapon(db, id, 'sr1_eagle_eye').error, 'INVALID_ITEM');
  assert.equal(equipWeapon(db, id, 'kukri').ok, true);
  assert.equal(setAvatar(db, id, 'nope').ok, false);
  assert.equal(setAvatar(db, id, 'cobra').ok, true);
});

// ---------- friends / party / matchmaking with fake presence ----------
const a = db.getUserByName('arjun_01');
const b = db.getUserByName('shopper');
const c = db.getUserByName('locky');
const d = db.getUserById(await mkUser(db, 'dave_x'));
const players = new FakePlayers(db);
[a, b, c, d].forEach((u) => players.online.add(u.id));
let matchmaker;
let partyMgr;
const friends = new FriendsService(db, players, (u) => (players.isOnline(u) ? (matchmaker.isQueued(u) ? 'queue' : 'online') : 'offline'));
partyMgr = new PartyManager(players, {
  isQueued: (u) => matchmaker.isQueued(u),
  onLeaveQueue: (u) => matchmaker.leave(u, 'party-changed'),
  onChange: () => {},
});
const matches = [];
let clock = 1_000_000;
matchmaker = new Matchmaker({
  players,
  parties: partyMgr,
  cfg: { targetPlayers: 50, minRealPlayers: 1, maxWaitSec: 10, botsEnabled: true },
  onMatchReady: (m) => matches.push(m),
  now: () => clock,
});

await test('friends: request -> accept; cannot add self / duplicate; presence listed', () => {
  assert.equal(friends.request(a.id, a.username).ok, false);
  assert.equal(friends.request(a.id, 'nobody_here').ok, false);
  assert.equal(friends.request(a.id, b.username).ok, true);
  assert.equal(friends.request(a.id, b.username).error, 'Request already sent.');
  assert.equal(friends.list(b.id).incoming.length, 1);
  assert.equal(friends.respond(a.id, b.player_id, true).ok, false); // requester cannot accept own request
  assert.equal(friends.respond(b.id, a.player_id, true).ok, true);
  assert.equal(friends.areFriends(a.id, b.id), true);
  assert.equal(friends.list(a.id).friends[0].status, 'online');
  // look up by player id
  assert.equal(friends.request(a.id, c.player_id).ok, true);
});

await test('party: invite -> accept; only leader invites; leave promotes leader', () => {
  const inv = partyMgr.invite(a.id, b.player_id);
  assert.ok(inv.ok);
  assert.equal(partyMgr.respond(c.id, inv.inviteId, true).ok, false); // wrong invitee
  assert.equal(partyMgr.respond(b.id, inv.inviteId, true).ok, true);
  assert.equal(partyMgr.get(a.id).members.length, 2);
  assert.equal(partyMgr.invite(b.id, c.player_id).ok, false); // b is not leader
  assert.equal(partyMgr.invite(a.id, b.player_id).ok, false); // already in a party
  assert.equal(partyMgr.leave(a.id).ok, true); // leader leaves -> party of 1 dissolves
  assert.equal(partyMgr.get(b.id), null);
});

await test('matchmaking: join, duplicate guard, cancel', () => {
  assert.equal(matchmaker.join(a.id, 'bogus', 'day').ok, false);
  assert.equal(matchmaker.join(a.id, 'solo', 'bogus').ok, false);
  assert.equal(matchmaker.join(a.id, 'solo', 'day').ok, true);
  assert.equal(matchmaker.join(a.id, 'solo', 'day').ok, false); // duplicate entry prevented
  assert.equal(matchmaker.queuedPlayers, 1);
  const st = players.last(a.id, 'queue:status');
  assert.equal(st.state, 'searching');
  assert.equal(st.waiting, 1);
  assert.equal(matchmaker.leave(a.id), true);
  assert.equal(matchmaker.queuedPlayers, 0);
  assert.equal(players.last(a.id, 'queue:status').state, 'idle');
});

await test('matchmaking: waits, then starts after max wait with bots NOT counted as real players', () => {
  matchmaker.join(a.id, 'solo', 'night');
  matchmaker.join(c.id, 'solo', 'night');
  clock += 5000; matchmaker.tick();
  assert.equal(matches.length, 0);
  assert.equal(players.last(a.id, 'queue:status').waiting, 2);
  clock += 6000; matchmaker.tick();
  assert.equal(matches.length, 1);
  const m = matches[0];
  assert.equal(m.players.length, 2);
  assert.equal(m.botCount, 48);
  assert.equal(m.players.length + m.botCount, 50);
  assert.equal(matchmaker.queuedPlayers, 0);
  assert.equal(players.last(a.id, 'match:ready').realPlayers, 2);
});

await test('matchmaking: everyone in the same mode lands in ONE match (any map); other modes stay separate', () => {
  matches.length = 0;
  matchmaker.join(a.id, 'solo', 'day');
  matchmaker.join(b.id, 'solo', 'snow');
  matchmaker.join(c.id, 'duo', 'day');
  clock += 11000; matchmaker.tick();
  assert.equal(matches.length, 2);
  const solo = matches.find((m) => m.mode === 'solo');
  assert.equal(solo.players.length, 2);
  assert.equal(solo.env, 'day'); // map of the player who waited longest
  assert.equal(matches.find((m) => m.mode === 'duo').players.length, 1);
});

await test('matchmaking: party size must fit the mode; only leader can queue; disconnect cancels', () => {
  matches.length = 0;
  const inv = partyMgr.invite(a.id, b.player_id);
  partyMgr.respond(b.id, inv.inviteId, true);
  assert.match(matchmaker.join(a.id, 'solo', 'day').error, /allows 1/);
  assert.match(matchmaker.join(b.id, 'duo', 'day').error, /leader/);
  assert.equal(matchmaker.join(a.id, 'duo', 'day').ok, true);
  assert.equal(matchmaker.queuedPlayers, 2);
  assert.equal(partyMgr.invite(a.id, c.player_id).ok, false); // cannot invite while searching
  matchmaker.leave(b.id, 'disconnected'); // any member leaving cancels the whole party search
  assert.equal(matchmaker.queuedPlayers, 0);
  partyMgr.leave(b.id);
});

await test('assignTeams keeps parties together and respects team size', () => {
  const teams = assignTeams([[1, 2], [3], [4], [5, 6, 7], [8]], 4);
  for (const t of teams) assert.ok(t.members.length <= 4);
  const t1 = teams.find((t) => t.members.includes(1));
  assert.ok(t1.members.includes(2));
  assert.equal(teams.flatMap((t) => t.members).length, 8);
  assert.equal(assignTeams([[1], [2], [3]], 1).length, 3);
});

await test('full lobby starts immediately', () => {
  matches.length = 0;
  const big = new Matchmaker({
    players,
    parties: partyMgr,
    cfg: { targetPlayers: 3, minRealPlayers: 1, maxWaitSec: 999, botsEnabled: false },
    onMatchReady: (m) => matches.push(m),
    now: () => clock,
  });
  big.join(a.id, 'solo', 'day'); big.join(b.id, 'solo', 'day');
  big.tick();
  assert.equal(matches.length, 0);
  big.join(c.id, 'solo', 'day');
  big.tick();
  assert.equal(matches.length, 1);
  assert.equal(matches[0].botCount, 0);
});

console.log(`\n${passed} tests passed${process.exitCode ? ' (with failures)' : ''}`);
