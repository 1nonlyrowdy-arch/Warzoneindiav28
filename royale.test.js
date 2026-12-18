// Tests for the Royale events: Character Royale, Emotes Royale, Faded Wheel, Booyah bonus, lobby emote sharing.
import assert from 'node:assert/strict';
import { Database } from '../server/database.js';
import { registerUser } from '../server/authentication.js';
import { setCharacter } from '../server/inventory.js';
import { spinWheel, royaleView, grandLeft, applyBooyahBonus, registerRoyaleHandlers } from '../server/royale.js';
import { ownsCharacter, ownsEmote } from '../server/ownership.js';
import { canUseEmote, createEventsRouter } from '../server/events.js';
import { ROYALE_COST, ROYALE_PITY, BOOYAH_BONUS_DIAMONDS, ROYALE_EMOTES, FADED_SKIN_IDS, ALL_EMOTES, EVENT_EMOTES } from '../shared/royale.js';
import { CHARACTERS, matchRewards, WIN_DIAMONDS, levelFromXp, LEVEL_UP_DIAMONDS } from '../shared/config.js';
import { C2S, S2C } from '../shared/events.js';

let n = 0;
const ok = async (name, fn) => { try { await fn(); n += 1; console.log('ok', name); } catch (e) { console.error('FAIL', name, e); process.exitCode = 1; } };
const mk = async (db, name, diamonds = 0) => {
  const r = await registerUser(db, { username: name, password: 'secret123', avatar: 'wolf' });
  assert.ok(r.ok, r.error);
  db.db.prepare('UPDATE users SET diamonds = ? WHERE id = ?').run(diamonds, r.userId);
  return r.userId;
};
const never = () => 0.999; // never rolls the 3% grand prize
const always = () => 0; // always rolls it
const dia = (db, u) => db.getUserById(u).diamonds;

await ok('prices: 1 spin = 9 diamonds, 10 spins = 500, 50 spins guaranteed', () => {
  assert.equal(ROYALE_COST[1], 9);
  assert.equal(ROYALE_COST[10], 500);
  assert.equal(ROYALE_PITY, 50);
  assert.equal(BOOYAH_BONUS_DIAMONDS, 2000);
});

await ok('cheetah is a locked hero with a speed skill', () => {
  const c = CHARACTERS.find((x) => x.id === 'cheetah');
  assert.ok(c && c.locked && c.speed > 1 && c.skillName === 'First Speed');
  assert.equal(CHARACTERS.filter((x) => !x.locked).length, 2); // fauji + wukong stay free
});

await ok('spin charges exactly the price and refuses when diamonds are short (nothing changes)', async () => {
  const db = new Database(':memory:'); const u = await mk(db, 'spin1', 20);
  const a = spinWheel(db, u, 'faded', 1, never);
  assert.ok(a.ok); assert.equal(dia(db, u), 20 - 9 + (a.got[0].kind === 'diamonds' ? 5 : 0));
  const before = dia(db, u);
  const b = spinWheel(db, u, 'faded', 10, never); // needs 500
  assert.equal(b.ok, false); assert.equal(dia(db, u), before);
  assert.equal(royaleView(db, u).pity.faded, 1);
});

await ok('10 spins cost 500 and give 10 prizes', async () => {
  const db = new Database(':memory:'); const u = await mk(db, 'spin10', 500);
  const r = spinWheel(db, u, 'faded', 10, never);
  assert.ok(r.ok); assert.equal(r.got.length, 10);
  const bonus = r.got.filter((g) => g.kind === 'diamonds').length * 5;
  const lvUp = (levelFromXp(db.getUserById(u).xp).level - 1) * LEVEL_UP_DIAMONDS; // XP prizes can level you up (+2000 diamonds each)
  assert.equal(dia(db, u), bonus + lvUp);
  assert.equal(royaleView(db, u).pity.faded, 10);
});

await ok('spinning never gives XP, so spins cannot level you up', async () => {
  for (const wheel of ['character', 'emotes', 'faded']) {
    const db = new Database(':memory:'); const u = await mk(db, 'noxp' + wheel, 5000);
    let done = 0;
    for (let i = 0; i < 6; i += 1) { if (spinWheel(db, u, wheel, 10, Math.random).ok) done += 1; } // a wheel can run out of prizes to win
    assert.ok(done >= 1, wheel);
    assert.equal(db.getUserById(u).xp, 0, wheel);
  }
});

await ok('every wheel guarantees a grand prize by the 50th spin', async () => {
  for (const wheel of ['character', 'emotes', 'faded']) {
    const db = new Database(':memory:'); const u = await mk(db, 'pity' + wheel, 9 * 60);
    let grand = null; let spins = 0;
    while (!grand && spins < 60) { const r = spinWheel(db, u, wheel, 1, never); assert.ok(r.ok); spins += 1; grand = r.got.find((g) => g.grand) ?? null; }
    assert.equal(spins, 50, wheel);
    assert.ok(grand);
    assert.equal(royaleView(db, u).pity[wheel], 0);
  }
});

await ok('Character Royale unlocks the Cheetah; it can be equipped only after that', async () => {
  const db = new Database(':memory:'); const u = await mk(db, 'chr', 500);
  assert.equal(setCharacter(db, u, 'cheetah').error, 'NOT_OWNED');
  assert.equal(setCharacter(db, u, 'wukong').ok, true);
  const r = spinWheel(db, u, 'character', 1, always);
  assert.equal(r.got[0].kind, 'character'); assert.equal(r.got[0].id, 'cheetah');
  assert.ok(ownsCharacter(db, u, 'cheetah'));
  assert.equal(setCharacter(db, u, 'cheetah').ok, true);
  assert.equal(db.getUserById(u).character, 'cheetah');
  // nothing left to win: spin is refused and costs nothing
  const d = dia(db, u); const again = spinWheel(db, u, 'character', 1, always);
  assert.equal(again.ok, false); assert.equal(dia(db, u), d);
});

await ok('another account cannot use the Cheetah', async () => {
  const db = new Database(':memory:'); const a = await mk(db, 'own', 100); const b = await mk(db, 'other', 100);
  spinWheel(db, a, 'character', 1, always);
  assert.ok(ownsCharacter(db, a, 'cheetah')); assert.equal(ownsCharacter(db, b, 'cheetah'), false);
});

await ok('Emotes Royale: wins new emotes one by one, they become usable in matches and lobby', async () => {
  const db = new Database(':memory:'); const u = await mk(db, 'emo', 9 * ROYALE_EMOTES.length);
  const fakeExpress = { Router: () => ({ use() {}, get() {}, post() {} }), json() {} };
  createEventsRouter(fakeExpress, db); // server start-up does this; it lets gameRoom's canUseEmote read the db
  const em = ROYALE_EMOTES[0];
  assert.equal(ownsEmote(db, u, em), false);
  assert.equal(canUseEmote(u, em), false);
  const seen = new Set();
  for (let i = 0; i < ROYALE_EMOTES.length; i += 1) { const r = spinWheel(db, u, 'emotes', 1, always); assert.ok(r.ok); seen.add(r.got[0].id); }
  assert.equal(seen.size, ROYALE_EMOTES.length); // never the same one twice
  assert.deepEqual(grandLeft(db, u, 'emotes'), []);
  assert.ok(ownsEmote(db, u, em)); assert.ok(canUseEmote(u, em));
  assert.equal(spinWheel(db, u, 'emotes', 1, always).ok, false);
  assert.ok(ALL_EMOTES.length === 8 + ROYALE_EMOTES.length + EVENT_EMOTES.length);
});

await ok('Faded Wheel: grand prize is a skin that goes into the inventory; all owned -> diamonds', async () => {
  const db = new Database(':memory:'); const u = await mk(db, 'fade', 9 * 5);
  for (let i = 0; i < FADED_SKIN_IDS.length; i += 1) {
    const r = spinWheel(db, u, 'faded', 1, always);
    assert.equal(r.got[0].kind, 'skin'); assert.ok(db.hasItem(u, 'skin', r.got[0].id));
  }
  const before = dia(db, u);
  const r = spinWheel(db, u, 'faded', 1, always);
  assert.equal(r.got[0].kind, 'diamonds');
  assert.equal(dia(db, u), before - 9 + 500);
});

await ok('invalid wheel / unknown event is rejected without charging', async () => {
  const db = new Database(':memory:'); const u = await mk(db, 'bad', 100);
  assert.equal(spinWheel(db, u, 'nope', 1).ok, false); assert.equal(dia(db, u), 100);
});

await ok('BOOYAH: a win adds +2000 diamonds on top of the match reward; a loss adds nothing; never twice', () => {
  const win = { won: true, rewards: matchRewards({ placement: 1, kills: 2, survivedSec: 500, won: true }) };
  applyBooyahBonus(win); applyBooyahBonus(win);
  assert.equal(win.rewards.diamonds, WIN_DIAMONDS + BOOYAH_BONUS_DIAMONDS);
  assert.equal(win.rewards.booyahBonus, 2000);
  const loss = { won: false, rewards: matchRewards({ placement: 9, kills: 1, survivedSec: 100, won: false }) };
  applyBooyahBonus(loss);
  assert.equal(loss.rewards.diamonds, 0); assert.equal(loss.rewards.booyahBonus, undefined);
});

await ok('lobby emote: party mates receive it, strangers do not, locked emotes need to be owned, spam is limited', async () => {
  const db = new Database(':memory:');
  const a = await mk(db, 'emote_a'); const b = await mk(db, 'emote_b'); const c = await mk(db, 'emote_c');
  const log = [];
  const players = { emitTo: (u, ev, p) => log.push({ u, ev, p }) };
  const parties = { teamUnit: (u) => (u === a || u === b ? [a, b] : [u]) };
  const handlers = {};
  const sock = (uid) => ({ data: { userId: uid }, on: (ev, fn) => { handlers[`${uid}:${ev}`] = fn; } });
  for (const u of [a, b, c]) registerRoyaleHandlers(sock(u), { db, players, parties });
  const send = (u, e) => { let res; handlers[`${u}:${C2S.LOBBY_EMOTE}`]({ e }, (r) => { res = r; }); return res; };

  assert.equal(send(a, 'lol').ok, true); // free emote
  assert.equal(log.length, 1);
  assert.deepEqual(log[0], { u: b, ev: S2C.LOBBY_EMOTE, p: { id: db.getUserById(a).player_id, e: 'lol' } });
  assert.equal(send(c, 'lol').ok, true); assert.equal(log.length, 1); // c has no party: nobody else gets it
  assert.equal(send(b, 'r_booyah').ok, false); // not owned
  assert.equal(send(b, 'nonsense').ok, false);
  assert.equal(send(a, 'cry').ok, false); // within 1s of the last one
});

// ---------- in-match: Cheetah First Speed + Royale emotes ----------
import { GameRoom } from '../server/gameRoom.js';
import { MOVE } from '../shared/game.js';
import { G2C, C2G } from '../shared/events.js';
import { putKey } from '../server/ownership.js';

const sent = [];
const emit = { to: (uid, ev, p) => sent.push([ev, p]) };
const room = (character) => new GameRoom({
  id: 'r', mode: 'solo', env: 'day', teamSize: 1, target: 4, botCount: 3,
  humans: [{ userId: 1, teamId: 1, profile: { username: 'P1', avatar: 'tiger', skin: 'jungle_commando', character, level: 5, weapon: 'ar5_garuda', settings: {} } }],
  emit, hooks: { onFinish() { return null; }, onEmpty() {} }, cfg: {},
});

await ok('Cheetah First Speed: 35% faster sprint is accepted only while the skill is on', () => {
  const r = room('cheetah'); const me = r.byUser.get(1);
  r.phase = 'playing'; me.state = 'ground'; me.pose = 0;
  const dist = MOVE.sprint * 1.5 * 0.5 * 1.2 + 0.9; // more than a normal runner may travel in 0.5s, less than a Cheetah
  const x0 = me.x;
  me.lastMoveT = r.t - 0.5;
  r.handle(1, C2G.MOVE, { x: x0 + dist, y: me.y, z: me.z, yaw: 0 });
  assert.equal(me.x, x0, 'without the skill the move is rejected');
  assert.deepEqual(r.useSkill(me), { ok: true });
  me.lastMoveT = r.t - 0.5;
  r.handle(1, C2G.MOVE, { x: x0 + dist, y: me.y, z: me.z, yaw: 0 });
  assert.ok(Math.abs(me.x - (x0 + dist)) < 0.01, 'with First Speed the move is accepted');
  assert.equal(CHARACTERS.find((c) => c.id === 'cheetah').duration, 8);
});

await ok('Cheetah skill ends after 8 seconds and respects its cooldown', () => {
  const r = room('cheetah'); const me = r.byUser.get(1);
  r.phase = 'playing'; me.state = 'ground';
  assert.ok(r.useSkill(me).ok); assert.equal(r.useSkill(me).ok, false);
  r.t += 8.5; r.tick(0.05);
  assert.equal(me.skillActive, false);
  assert.equal(r.useSkill(me).ok, false); // cooldown 40s
  r.t += 40; assert.ok(r.useSkill(me).ok);
});

await ok('match: a Royale emote is broadcast only to its owner, and old emotes still work', () => {
  const db = new Database(':memory:');
  const fakeExpress = { Router: () => ({ use() {}, get() {}, post() {} }), json() {} };
  createEventsRouter(fakeExpress, db);
  const r = room('fauji'); const me = r.byUser.get(1);
  r.phase = 'playing'; me.state = 'ground'; me.connected = true;
  sent.length = 0;
  r.handle(1, C2G.EMOTE, { e: 'lol' });
  assert.ok(sent.some(([ev, p]) => ev === G2C.EMOTE && p.e === 'lol'), 'old emote');
  sent.length = 0; r.t += 5;
  r.handle(1, C2G.EMOTE, { e: 'r_booyah' });
  assert.equal(sent.filter(([ev]) => ev === G2C.EMOTE).length, 0, 'not owned');
  putKey(db, 1, 'emote:r_booyah', 1); // player 1 wins the emote in Emotes Royale
  r.t += 5;
  r.handle(1, C2G.EMOTE, { e: 'r_booyah' });
  assert.ok(sent.some(([ev, p]) => ev === G2C.EMOTE && p.e === 'r_booyah'), 'owned royale emote reaches nearby players');
});

console.log(`${n} royale tests passed`);
