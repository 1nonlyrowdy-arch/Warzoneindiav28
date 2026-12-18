// Tiny helpers for things a player has unlocked through events (heroes, emotes). Stored in the
// existing `events` key/value table: 'char:<id>', 'emote:<id>', 'pity:<wheel>'.
import { CHARACTERS } from '../shared/config.js';

const ready = new WeakSet();

export function ensureEventsTable(db) {
  if (ready.has(db)) return;
  db.db.exec('CREATE TABLE IF NOT EXISTS events (uid INTEGER, k TEXT, v INTEGER, PRIMARY KEY (uid, k))');
  ready.add(db);
}

export function getKey(db, uid, k) {
  ensureEventsTable(db);
  return db.db.prepare('SELECT v FROM events WHERE uid = ? AND k = ?').get(uid, k)?.v ?? null;
}

export function putKey(db, uid, k, v) {
  ensureEventsTable(db);
  db.db.prepare('INSERT OR REPLACE INTO events VALUES (?, ?, ?)').run(uid, k, v);
}

/** Free heroes are always usable; locked heroes (Cheetah) only after they were won in Character Royale. */
export function ownsCharacter(db, uid, id) {
  const c = CHARACTERS.find((x) => x.id === id);
  if (!c) return false;
  return !c.locked || getKey(db, uid, `char:${id}`) != null;
}

export function ownsEmote(db, uid, emote) {
  return !emote.locked || getKey(db, uid, `emote:${emote.id}`) != null;
}

export function ownedCharacters(db, uid) {
  return CHARACTERS.filter((c) => ownsCharacter(db, uid, c.id)).map((c) => c.id);
}
