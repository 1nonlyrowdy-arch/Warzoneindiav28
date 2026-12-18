// Account-level inventory (lobby): owned skins / weapons, shop purchases, equipping, profile building.
// Match-level inventory (backpack, ammo, loot crates) is added in Phase 5/6.
import { AVATARS, SKINS, STARTER, DEFAULT_SETTINGS, CHARACTERS, levelFromXp, sanitizeSettings, rankFromRp } from '../shared/config.js';
import { WEAPONS } from '../shared/weapons.js';
import { ownsCharacter } from './ownership.js';

const SKIN_MAP = new Map(SKINS.map((s) => [s.id, s]));
const AVATAR_IDS = new Set(AVATARS.map((a) => a.id));

export function starterItems() {
  return [
    ...STARTER.skins.map((id) => ({ kind: 'skin', id })),
    ...STARTER.weapons.map((id) => ({ kind: 'weapon', id })),
  ];
}

export function isValidAvatar(id) { return AVATAR_IDS.has(id); }

export function parseSettings(json) {
  try { return sanitizeSettings(JSON.parse(json)); } catch { return { ...DEFAULT_SETTINGS }; }
}

/** Full private profile sent only to the owner. */
export function buildProfile(db, userRow) {
  const inv = db.getInventory(userRow.id);
  const lvl = levelFromXp(userRow.xp);
  return {
    id: userRow.player_id,
    username: userRow.username,
    avatar: userRow.avatar,
    skin: userRow.skin,
    weapon: userRow.weapon,
    character: userRow.character || 'fauji',
    rp: userRow.rp || 0,
    rank: rankFromRp(userRow.rp || 0),
    level: lvl.level,
    xp: userRow.xp,
    xpIntoLevel: lvl.xpIntoLevel,
    xpForNext: lvl.xpForNext,
    gold: userRow.gold,
    diamonds: userRow.diamonds,
    stats: {
      matches: userRow.matches_played,
      wins: userRow.wins,
      kills: userRow.kills,
      deaths: userRow.deaths,
    },
    settings: parseSettings(userRow.settings),
    inventory: inv,
    createdAt: userRow.created_at,
  };
}

/** Small public card other players may see. */
export function buildCard(userRow) {
  return {
    id: userRow.player_id,
    username: userRow.username,
    avatar: userRow.avatar,
    skin: userRow.skin,
    weapon: userRow.weapon,
    character: userRow.character || 'fauji',
    level: levelFromXp(userRow.xp).level,
  };
}

export function setAvatar(db, userId, avatarId) {
  if (!isValidAvatar(avatarId)) return { ok: false, error: 'INVALID_AVATAR' };
  db.setAvatar(userId, avatarId);
  return { ok: true };
}

export function equipSkin(db, userId, skinId) {
  const ids = String(skinId).startsWith('mix:') ? String(skinId).slice(4).split(',') : [skinId];
  if (ids.length !== 1 && ids.length !== 5) return { ok: false, error: 'INVALID_ITEM' };
  if (!ids.every((i) => SKIN_MAP.has(i))) return { ok: false, error: 'INVALID_ITEM' };
  if (!ids.every((i) => db.hasItem(userId, 'skin', i))) return { ok: false, error: 'NOT_OWNED' };
  db.setSkin(userId, skinId);
  return { ok: true };
}

export function setCharacter(db, userId, id) {
  if (!CHARACTERS.some((c) => c.id === id)) return { ok: false, error: 'INVALID_ITEM' };
  if (!ownsCharacter(db, userId, id)) return { ok: false, error: 'NOT_OWNED' }; // locked hero: win it in Character Royale
  db.setCharacter(userId, id);
  return { ok: true };
}

export function equipWeapon(db, userId, weaponId) {
  if (!WEAPONS[weaponId]) return { ok: false, error: 'INVALID_ITEM' };
  if (!db.hasItem(userId, 'weapon', weaponId)) return { ok: false, error: 'NOT_OWNED' };
  db.setWeapon(userId, weaponId);
  return { ok: true };
}

/** kind: 'skin' | 'weapon'. Price always comes from the server-side catalogue, never from the client. */
export function buyItem(db, userId, kind, itemId) {
  let def;
  if (kind === 'skin') def = SKIN_MAP.get(itemId);
  else if (kind === 'weapon') def = WEAPONS[itemId];
  else return { ok: false, error: 'INVALID_KIND' };
  if (!def) return { ok: false, error: 'INVALID_ITEM' };
  if (!def.price) return { ok: false, error: 'NOT_FOR_SALE' };
  return db.purchase(userId, kind, itemId, def.price);
}

export function validateSettingsInput(input) {
  return sanitizeSettings(input);
}
