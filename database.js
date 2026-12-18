import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { levelFromXp, MAX_LEVEL, LEVEL_UP_GOLD, LEVEL_UP_DIAMONDS } from '../shared/config.js';

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  player_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  username_lower TEXT NOT NULL UNIQUE,
  pass_hash TEXT NOT NULL,
  avatar TEXT NOT NULL DEFAULT 'tiger',
  skin TEXT NOT NULL,
  weapon TEXT NOT NULL,
  xp INTEGER NOT NULL DEFAULT 0,
  gold INTEGER NOT NULL DEFAULT 0,
  diamonds INTEGER NOT NULL DEFAULT 0,
  settings TEXT NOT NULL DEFAULT '{}',
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  kills INTEGER NOT NULL DEFAULT 0,
  deaths INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_login INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  item_id TEXT NOT NULL,
  acquired_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, item_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_exp ON sessions(expires_at);

-- One row per friendship pair, user_a < user_b.
CREATE TABLE IF NOT EXISTS friends (
  user_a INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_b INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  requested_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_a, user_b)
);
CREATE INDEX IF NOT EXISTS idx_friends_b ON friends(user_b);

CREATE TABLE IF NOT EXISTS level_rewards (
  user_id INTEGER NOT NULL,
  level INTEGER NOT NULL,
  PRIMARY KEY (user_id, level)
);
CREATE TABLE IF NOT EXISTS events (uid INTEGER, k TEXT, v INTEGER, PRIMARY KEY (uid, k));
`;

export class Database {
  constructor(dataDir, fileName = 'warzone.db') {
    if (dataDir === ':memory:') {
      this.db = new DatabaseSync(':memory:');
    } else {
      fs.mkdirSync(dataDir, { recursive: true });
      this.db = new DatabaseSync(path.join(dataDir, fileName));
    }
    this.db.exec(SCHEMA);
    this.#migrate();
    this.#prepare();
  }

  // Adds columns / starter items introduced after the first release (safe on old databases).
  #migrate() {
    const cols = this.db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
    if (!cols.includes('character')) this.db.exec("ALTER TABLE users ADD COLUMN character TEXT NOT NULL DEFAULT 'fauji'");
    if (!cols.includes('rp')) this.db.exec('ALTER TABLE users ADD COLUMN rp INTEGER NOT NULL DEFAULT 0');
    // Only AK / SCAR / M4A1 / UMP / Shotgun / Kukri exist now: give them to every account, drop the removed guns.
    const keep = ['ar5_garuda', 'ar3_shakti', 'ar7_vajra', 'sm4_bichhu', 'm1887', 'kukri'];
    const ins = this.db.prepare("INSERT OR IGNORE INTO inventory (user_id, kind, item_id, acquired_at) SELECT id, 'weapon', ?, ? FROM users");
    for (const w of keep) ins.run(w, Date.now());
    const marks = keep.map(() => '?').join(',');
    this.db.prepare(`DELETE FROM inventory WHERE kind = 'weapon' AND item_id NOT IN (${marks})`).run(...keep);
    this.db.prepare(`UPDATE users SET weapon = 'ar5_garuda' WHERE weapon NOT IN (${marks})`).run(...keep);
  }

  #prepare() {
    const p = (sql) => this.db.prepare(sql);
    this.q = {
      insertUser: p(`INSERT INTO users (player_id, username, username_lower, pass_hash, avatar, skin, weapon, xp, gold, diamonds, settings, created_at, last_login)
                     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, '{}', ?, ?)`),
      userById: p('SELECT * FROM users WHERE id = ?'),
      userByName: p('SELECT * FROM users WHERE username_lower = ?'),
      userByPlayerId: p('SELECT * FROM users WHERE player_id = ?'),
      playerIdExists: p('SELECT 1 AS x FROM users WHERE player_id = ?'),
      touchLogin: p('UPDATE users SET last_login = ? WHERE id = ?'),
      setAvatar: p('UPDATE users SET avatar = ? WHERE id = ?'),
      setSkin: p('UPDATE users SET skin = ? WHERE id = ?'),
      setWeapon: p('UPDATE users SET weapon = ? WHERE id = ?'),
      setSettings: p('UPDATE users SET settings = ? WHERE id = ?'),
      setCharacter: p('UPDATE users SET character = ? WHERE id = ?'),
      addRp: p('UPDATE users SET rp = MAX(0, rp + ?) WHERE id = ?'),
      addInv: p('INSERT OR IGNORE INTO inventory (user_id, kind, item_id, acquired_at) VALUES (?, ?, ?, ?)'),
      invByUser: p('SELECT kind, item_id FROM inventory WHERE user_id = ?'),
      hasInv: p('SELECT 1 AS x FROM inventory WHERE user_id = ? AND kind = ? AND item_id = ?'),
      spendGold: p('UPDATE users SET gold = gold - ? WHERE id = ? AND gold >= ?'),
      spendDiamonds: p('UPDATE users SET diamonds = diamonds - ? WHERE id = ? AND diamonds >= ?'),
      claimLevel: p('INSERT OR IGNORE INTO level_rewards (user_id, level) VALUES (?, ?)'),
      grantKey: p('INSERT OR REPLACE INTO events (uid, k, v) VALUES (?, ?, 1)'),
      addCurrency: p('UPDATE users SET gold = gold + ?, diamonds = diamonds + ?, xp = xp + ? WHERE id = ?'),
      addStats: p('UPDATE users SET matches_played = matches_played + ?, wins = wins + ?, kills = kills + ?, deaths = deaths + ? WHERE id = ?'),
      insSession: p('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)'),
      getSession: p('SELECT user_id, expires_at FROM sessions WHERE token_hash = ?'),
      delSession: p('DELETE FROM sessions WHERE token_hash = ?'),
      purgeSessions: p('DELETE FROM sessions WHERE expires_at < ?'),
      friendRow: p('SELECT * FROM friends WHERE user_a = ? AND user_b = ?'),
      friendInsert: p('INSERT INTO friends (user_a, user_b, status, requested_by, created_at) VALUES (?, ?, ?, ?, ?)'),
      friendAccept: p("UPDATE friends SET status = 'accepted' WHERE user_a = ? AND user_b = ?"),
      friendDelete: p('DELETE FROM friends WHERE user_a = ? AND user_b = ?'),
      friendsOf: p('SELECT * FROM friends WHERE user_a = ? OR user_b = ?'),
      friendCount: p("SELECT COUNT(*) AS n FROM friends WHERE (user_a = ? OR user_b = ?) AND status = 'accepted'"),
    };
  }

  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try { this.db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    }
  }

  // ---------- users ----------
  generatePlayerId() {
    for (let i = 0; i < 20; i += 1) {
      const id = String(randomInt(10_000_000, 99_999_999));
      if (!this.q.playerIdExists.get(id)) return id;
    }
    throw new Error('Could not allocate a unique player id');
  }

  createUser({ username, passHash, avatar, skin, weapon, gold, diamonds, items }) {
    return this.transaction(() => {
      const now = Date.now();
      const playerId = this.generatePlayerId();
      const res = this.q.insertUser.run(playerId, username, username.toLowerCase(), passHash, avatar, skin, weapon, gold, diamonds, now, now);
      const id = Number(res.lastInsertRowid);
      for (const it of items) this.q.addInv.run(id, it.kind, it.id, now);
      return id;
    });
  }

  getUserById(id) { return this.q.userById.get(id) ?? null; }
  getUserByName(name) { return this.q.userByName.get(String(name).toLowerCase()) ?? null; }
  getUserByPlayerId(pid) { return this.q.userByPlayerId.get(String(pid)) ?? null; }
  touchLogin(id) { this.q.touchLogin.run(Date.now(), id); }
  setAvatar(id, avatar) { this.q.setAvatar.run(avatar, id); }
  setSkin(id, skin) { this.q.setSkin.run(skin, id); }
  setWeapon(id, weapon) { this.q.setWeapon.run(weapon, id); }
  setCharacter(id, c) { this.q.setCharacter.run(c, id); }
  addRp(id, delta) { this.q.addRp.run(delta, id); }
  setSettings(id, settingsObj) { this.q.setSettings.run(JSON.stringify(settingsObj), id); }

  // ---------- inventory ----------
  getInventory(userId) {
    const out = { skins: [], weapons: [] };
    for (const row of this.q.invByUser.all(userId)) {
      if (row.kind === 'skin') out.skins.push(row.item_id);
      else if (row.kind === 'weapon') out.weapons.push(row.item_id);
    }
    return out;
  }

  hasItem(userId, kind, itemId) { return !!this.q.hasInv.get(userId, kind, itemId); }

  // Atomic purchase: deducts exactly one currency and grants the item, or does nothing.
  purchase(userId, kind, itemId, price) {
    return this.transaction(() => {
      if (this.hasItem(userId, kind, itemId)) return { ok: false, error: 'ALREADY_OWNED' };
      let res;
      if (price.gold) res = this.q.spendGold.run(price.gold, userId, price.gold);
      else if (price.diamonds) res = this.q.spendDiamonds.run(price.diamonds, userId, price.diamonds);
      else return { ok: false, error: 'NOT_FOR_SALE' };
      if (res.changes !== 1) return { ok: false, error: price.gold ? 'NOT_ENOUGH_GOLD' : 'NOT_ENOUGH_DIAMONDS' };
      this.q.addInv.run(userId, kind, itemId, Date.now());
      return { ok: true };
    });
  }

  addRewards(userId, { gold = 0, diamonds = 0, xp = 0 }) {
    const xpBefore = xp > 0 ? (this.q.userById.get(userId)?.xp ?? 0) : 0;
    this.q.addCurrency.run(gold, diamonds, xp, userId);
    if (xp > 0) this.#payLevelUps(userId, levelFromXp(xpBefore).level, levelFromXp(xpBefore + xp).level);
  }

  /** Each level (2..100) pays LEVEL_UP_GOLD + LEVEL_UP_DIAMONDS exactly once per player; level 100 also unlocks the Level 100 emote. */
  #payLevelUps(userId, from, to) {
    for (let lv = from + 1; lv <= to; lv += 1) {
      if (this.q.claimLevel.run(userId, lv).changes !== 1) continue; // already paid before
      this.q.addCurrency.run(LEVEL_UP_GOLD, LEVEL_UP_DIAMONDS, 0, userId);
      if (lv >= MAX_LEVEL) this.q.grantKey.run(userId, 'emote:lvl100');
    }
  }
  addStats(userId, { matches = 0, wins = 0, kills = 0, deaths = 0 }) {
    this.q.addStats.run(matches, wins, kills, deaths, userId);
    try { this.onStats?.(userId, { matches, wins, kills, deaths }); } catch (err) { console.error('[pass] stats hook failed', err); } // Elite Pass season counters
  }

  // ---------- sessions ----------
  createSession(userId, tokenHash, expiresAt) { this.q.insSession.run(tokenHash, userId, Date.now(), expiresAt); }
  findSession(tokenHash) { return this.q.getSession.get(tokenHash) ?? null; }
  deleteSession(tokenHash) { this.q.delSession.run(tokenHash); }
  purgeExpiredSessions() { return Number(this.q.purgeSessions.run(Date.now()).changes); }

  // ---------- friends ----------
  static pair(a, b) { return a < b ? [a, b] : [b, a]; }
  getFriendRow(a, b) { const [x, y] = Database.pair(a, b); return this.q.friendRow.get(x, y) ?? null; }
  insertFriendRequest(from, to) { const [x, y] = Database.pair(from, to); this.q.friendInsert.run(x, y, 'pending', from, Date.now()); }
  acceptFriend(a, b) { const [x, y] = Database.pair(a, b); this.q.friendAccept.run(x, y); }
  deleteFriend(a, b) { const [x, y] = Database.pair(a, b); this.q.friendDelete.run(x, y); }
  listFriendRows(userId) { return this.q.friendsOf.all(userId, userId); }
  countFriends(userId) { return this.q.friendCount.get(userId, userId).n; }

  close() { this.db.close(); }
}
