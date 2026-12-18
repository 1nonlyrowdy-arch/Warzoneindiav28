// Tests for the Elite Pass: seasons, price, season-only progress, claims, badges, season emote ownership.
import assert from 'node:assert/strict';
import { Database } from '../server/database.js';
import { registerUser } from '../server/authentication.js';
import { createPass } from '../server/pass.js';
import { canUseEmote, createEventsRouter } from '../server/events.js';
import { PASS_PRICE, PASS_TIERS, SEASON_MS, DEFAULT_EPOCH, seasonAt, seasonName, passEmote, parsePassEmote, badgeInfo } from '../shared/pass.js';
import { emoteById } from '../shared/royale.js';

let n = 0;
const ok = async (name, fn) => { try { await fn(); n += 1; console.log('ok', name); } catch (e) { console.error('FAIL', name, e); process.exitCode = 1; } };
const mk = async (db, name, diamonds = 0) => {
  const r = await registerUser(db, { username: name, password: 'secret123', avatar: 'wolf' });
  assert.ok(r.ok, r.error);
  db.db.prepare('UPDATE users SET diamonds = ? WHERE id = ?').run(diamonds, r.userId);
  return r.userId;
};
const dia = (db, u) => db.getUserById(u).diamonds;
const setup = () => { const db = new Database(':memory:'); const clock = { t: DEFAULT_EPOCH + 1000 }; const pass = createPass(db, { now: () => clock.t }); return { db, clock, pass }; };

await ok('price is 399 and seasons roll over every 30 days forever', () => {
  assert.equal(PASS_PRICE, 399);
  assert.equal(seasonAt(DEFAULT_EPOCH).season, 1);
  assert.equal(seasonAt(DEFAULT_EPOCH + SEASON_MS - 1).season, 1);
  assert.equal(seasonAt(DEFAULT_EPOCH + SEASON_MS).season, 2);
  assert.equal(seasonAt(DEFAULT_EPOCH + 9.5 * SEASON_MS).season, 10);
  assert.equal(seasonAt(DEFAULT_EPOCH + 24 * SEASON_MS).season, 25);
  assert.equal(seasonAt(DEFAULT_EPOCH - 5 * SEASON_MS).season, 1); // before the start we just show season 1
  assert.equal(seasonName(1), 'Shadow Emperor'); assert.equal(seasonName(11), 'Shadow Emperor II'); assert.equal(seasonName(10), 'Abyss Lord');
});

await ok('buying needs 399 diamonds, charges exactly once, cannot be bought twice', async () => {
  const { db, pass } = setup(); const u = await mk(db, 'buyer', 398);
  assert.equal(pass.buy(u).ok, false); assert.equal(dia(db, u), 398);
  db.db.prepare('UPDATE users SET diamonds = 500 WHERE id = ?').run(u);
  const r = pass.buy(u); assert.ok(r.ok && r.owned); assert.equal(dia(db, u), 101);
  assert.equal(pass.buy(u).ok, false); assert.equal(dia(db, u), 101);
});

await ok('missions count only matches saved in the current season (via Database.addStats)', async () => {
  const { db, clock, pass } = setup(); const u = await mk(db, 'grinder');
  db.addStats(u, { matches: 1, wins: 1, kills: 7, deaths: 0 });
  let v = pass.view(u);
  assert.equal(v.missions.find((m) => m.id === 'a2').have, 7);
  assert.equal(v.pp, 0);
  for (let i = 0; i < 4; i += 1) db.addStats(u, { matches: 1, wins: 0, kills: 0, deaths: 1 });
  v = pass.view(u); assert.equal(v.missions.find((m) => m.id === 'a1').done, true); assert.equal(v.pp, 100); assert.equal(v.unlocked, 1);
  clock.t += SEASON_MS; // next month: fresh progress, all old numbers gone
  v = pass.view(u); assert.equal(v.season.n, 2); assert.equal(v.pp, 0); assert.equal(v.missions[0].have, 0);
});

await ok('claiming: free works for everyone, elite needs the pass, tiers must be unlocked, no double claim', async () => {
  const { db, pass } = setup(); const u = await mk(db, 'claimer', 1000);
  assert.equal(pass.claim(u, 1, 'free').ok, false); // tier locked
  db.addStats(u, { matches: 5, wins: 0, kills: 0, deaths: 5 }); // 100 pp -> tier 1
  const g0 = db.getUserById(u).gold;
  assert.ok(pass.claim(u, 1, 'free').ok); assert.equal(db.getUserById(u).gold, g0 + 60);
  assert.equal(pass.claim(u, 1, 'free').ok, false); assert.equal(db.getUserById(u).gold, g0 + 60);
  assert.equal(pass.claim(u, 1, 'elite').ok, false); // not bought
  pass.buy(u);
  const g1 = db.getUserById(u).gold;
  assert.ok(pass.claim(u, 1, 'elite').ok); assert.equal(db.getUserById(u).gold, g1 + 170);
  assert.equal(pass.claim(u, 99, 'free').ok, false); assert.equal(pass.claim(u, 1, 'vip').ok, false);
});

await ok('full season: 20 tiers, elite tier 10 gives the season emote, tier 20 the elite badge, claimAll pays everything once', async () => {
  const { db, pass } = setup(); const u = await mk(db, 'maxer', 399);
  createEventsRouter({ Router: () => ({ use() {}, get() {}, post() {} }), json() {} }, db); // lets canUseEmote read the db
  pass.buy(u);
  const em = passEmote(1);
  assert.equal(canUseEmote(u, em), false);
  db.addStats(u, { matches: 30, wins: 10, kills: 100, deaths: 20 });
  const v = pass.view(u);
  assert.equal(v.pp, PASS_TIERS * 100); assert.equal(v.unlocked, PASS_TIERS);
  const before = dia(db, u);
  const r = pass.claimAll(u);
  assert.equal(r.claimedAll.length, PASS_TIERS * 2);
  assert.ok(canUseEmote(u, em), 'season emote is usable after tier 10');
  assert.ok(r.emote.owned && r.ownedPassEmotes.includes('ps_1'));
  assert.ok(dia(db, u) > before);
  const names = r.badges.map((b) => b.id);
  for (const id of ['s1_warrior', 's1_champion', 's1_veteran', 's1_elite']) assert.ok(names.includes(id), id);
  assert.ok(db.hasItem(u, 'skin', 'ps_b1'), 'tier 15 gives the Shadow Emperor bundle');
  assert.equal(r.bundles.length, 10); assert.equal(r.bundles[0].owned, true); assert.equal(r.bundles[1].owned, false); assert.equal(r.current, 1);
  const after = dia(db, u);
  assert.equal(pass.claimAll(u).claimedAll.length, 0); assert.equal(dia(db, u), after);
});

await ok('badges stay forever and an old season emote still works next season; the new pass must be bought again', async () => {
  const { db, clock, pass } = setup(); const u = await mk(db, 'keeper', 399);
  pass.buy(u); db.addStats(u, { matches: 30, wins: 10, kills: 100, deaths: 20 }); pass.claimAll(u);
  clock.t += SEASON_MS;
  const v = pass.view(u);
  assert.equal(v.owned, false); assert.equal(v.badges.length, 4); assert.ok(v.ownedPassEmotes.includes('ps_1')); assert.equal(v.emote.id, 'ps_2');
  assert.equal(pass.claim(u, 1, 'elite').ok, false);
});

await ok('season emote ids resolve like normal emotes (match + lobby) and bad ids do not', () => {
  assert.equal(parsePassEmote('ps_12'), 12); assert.equal(parsePassEmote('ps_0'), null); assert.equal(parsePassEmote('ps_x'), null); assert.equal(parsePassEmote('ps_99999'), null);
  assert.equal(emoteById('ps_4').label, 'Galaxy Warp'); assert.equal(emoteById('ps_4').locked, true);
  assert.equal(badgeInfo('s2_warrior').name, 'S2 Warrior'); assert.equal(badgeInfo('s2_hacker'), null);
});



await ok('bundle skins are real skins: equip needs ownership, free users cannot equip them', async () => {
  const { db, pass } = setup(); const u = await mk(db, 'skinner', 399);
  const { equipSkin } = await import('../server/inventory.js');
  assert.equal(equipSkin(db, u, 'ps_b1').ok, false); // not owned yet
  pass.buy(u); db.addStats(u, { matches: 30, wins: 10, kills: 100, deaths: 0 }); pass.claimAll(u);
  assert.equal(equipSkin(db, u, 'ps_b1').ok, true);
  assert.equal(equipSkin(db, u, 'ps_b2').ok, false); // another season's bundle
});
console.log(`${n} pass tests passed`);
