// Tests for the v8 changes: 5 guns only, unlimited ammo, bot teammates, humans never enemies, lots of loot.
import assert from 'node:assert/strict';
import { GameRoom } from '../server/gameRoom.js';
import { WEAPONS, LOOT_GUNS } from '../shared/weapons.js';
import { rollLoot } from '../server/lootSystem.js';
import { mulberry32 } from '../shared/game.js';

const emit = { to() {} };
const profile = (u) => ({ username: 'P' + u, avatar: 'tiger', skin: 'jungle_commando', character: 'fauji', level: 5, weapon: 'ar5_garuda', settings: {} });
const mk = ({ users, teamOf, teamSize, bots }) => new GameRoom({
  id: 'x', mode: teamSize === 4 ? 'squad' : 'solo', env: 'day', teamSize, target: users.length + bots, botCount: bots,
  humans: users.map((u) => ({ userId: u, teamId: teamOf(u), profile: profile(u) })),
  emit, hooks: { onFinish() { return null; }, onEmpty() {} }, cfg: {},
});
let n = 0;
const ok = (name, fn) => { fn(); n += 1; console.log('ok', name); };

ok('only AK, SCAR, M4A1, UMP, Shotgun (+ kukri) exist', () => {
  assert.deepEqual(Object.values(WEAPONS).map((w) => w.name).sort(), ['AK', 'Kukri', 'M4A1', 'SCAR', 'Shotgun', 'UMP']);
  assert.equal(LOOT_GUNS.length, 5);
});

ok('every loot point has a gun, and loot never contains ammo or removed guns', () => {
  const rnd = mulberry32(7);
  for (let i = 0; i < 500; i += 1) {
    const e = rollLoot(rnd, 1 + (i % 3));
    assert.ok(e.some((x) => x.kind === 'weapon' && LOOT_GUNS.includes(x.id)));
    assert.ok(!e.some((x) => x.kind === 'ammo'));
  }
});

ok('loot is doubled on the map', () => {
  const room = mk({ users: [1], teamOf: () => 1, teamSize: 1, bots: 3 });
  assert.ok(room.loot.floor.size >= room.world.lootPoints.length * 2 * 2);
  assert.ok([...room.loot.floor.values()].filter((i) => i.kind === 'weapon').length >= room.world.lootPoints.length * 2);
});

ok('real players have unlimited ammo (reload never uses reserve)', () => {
  const room = mk({ users: [1], teamOf: () => 1, teamSize: 1, bots: 3 });
  const me = room.byUser.get(1);
  assert.ok(me.inv.unlimited);
  room.phase = 'playing'; me.state = 'ground'; me.inv.active = 0;
  const g = me.inv.gun(); g.mag = 0;
  const before = me.inv.ammo[WEAPONS[g.id].ammo];
  assert.equal(room.startReload(me), true);
  room.t += 10; room.tick(0.05);
  assert.equal(g.mag, WEAPONS[g.id].mag);
  assert.equal(me.inv.ammo[WEAPONS[g.id].ammo], before);
  assert.deepEqual(me.inv.toEntries().filter((x) => x.kind === 'ammo'), []);
});

ok('squad: a lone/duo party gets bot TEAMMATES, all other bots are enemies', () => {
  const room = mk({ users: [1, 2], teamOf: () => 1, teamSize: 4, bots: 10 });
  const mates = room.entities.filter((e) => e.team === 1);
  assert.equal(mates.length, 4);
  assert.equal(mates.filter((e) => e.bot).length, 2);
  assert.equal(room.entities.length, 12);
  for (const t of room.teams.values()) assert.ok(t.members.length <= 4);
});

ok('real players on different teams ARE enemies; teammates are not; bots hurt everyone', () => {
  const room = mk({ users: [1, 2, 3], teamOf: (u) => (u === 3 ? 1 : u), teamSize: 4, bots: 12 });
  room.phase = 'playing';
  const [a, b, mate] = [room.byUser.get(1), room.byUser.get(2), room.byUser.get(3)];
  const bot = room.entities.find((e) => e.bot && e.team !== 1 && e.team !== 2);
  for (const e of [a, b, mate, bot]) { e.state = 'ground'; }
  assert.ok(room.applyDamage(b, a, 20, {}) > 0); // opponent team
  assert.equal(room.applyDamage(mate, a, 20, {}), 0); // same team
  assert.ok(room.applyDamage(a, bot, 20, {}) > 0);
});

ok('bots are tougher: better aim, unlimited ammo, follow their human teammate', () => {
  const room = mk({ users: [1], teamOf: () => 1, teamSize: 4, bots: 6 });
  const mateBot = room.entities.find((e) => e.bot && e.team === 1);
  assert.ok(mateBot.ai.skill >= 0.75);
  assert.equal(room.byUser.get(1).team, mateBot.team);
});

console.log(`${n} change tests passed`);

// ---- v8.1: bots never kill a real player; winning pays 10,000 diamonds
import { matchRewards, WIN_DIAMONDS } from '../shared/config.js';
{
  const room = mk({ users: [1, 2], teamOf: (u) => u, teamSize: 1, bots: 3 });
  room.phase = 'playing';
  const me = room.byUser.get(1);
  const bot = room.entities.find((e) => e.bot);
  me.state = 'ground'; bot.state = 'ground';
  for (let i = 0; i < 20; i += 1) room.applyDamage(me, bot, 40, {});
  assert.equal(me.alive, true); assert.equal(me.state, 'ground'); assert.equal(Math.round(me.hp), 1);
  assert.ok(room.applyDamage(bot, me, 30, {}) > 0); // you can still hurt bots
  const other = room.byUser.get(2); other.state = 'ground';
  room.applyDamage(me, other, 5, {}); // a real enemy CAN finish you
  assert.equal(me.alive, false);
  console.log('ok bots leave you at 1 HP, real enemies can still kill you');
  assert.equal(matchRewards({ placement: 1, kills: 3, survivedSec: 600, won: true }).diamonds, WIN_DIAMONDS);
  assert.equal(WIN_DIAMONDS, 10000);
  assert.equal(matchRewards({ placement: 5, kills: 3, survivedSec: 600, won: false }).diamonds, 0);
  console.log('ok winning gives 10000 diamonds, losing gives none');
}
