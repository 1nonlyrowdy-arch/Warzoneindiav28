// Elite Pass: pure data shared by server and client. The server decides prices, progress and rewards
// (server/pass.js); the client only displays them.
//
// Seasons are computed from the clock, so nobody has to change anything each month:
//   season = floor((now - PASS_EPOCH) / 30 days) + 1   (Season 1, 2, 3 ... forever)
// Season 1..10 have their own theme. From Season 11 the 10 themes repeat with a Roman numeral (II, III ...).

export const PASS_PRICE = 399; // diamonds
export const SEASON_DAYS = 30;
export const SEASON_MS = SEASON_DAYS * 86400000;
export const PASS_TIERS = 20;
export const PP_PER_TIER = 100; // Pass Points needed per tier
export const DEFAULT_EPOCH = Date.UTC(2026, 11, 17); // Season 1 starts here (17 Dec 2026, UTC). Override with env PASS_EPOCH.

// The 10 Elite Pass bundles (one per season, then they repeat). Each is a full soldier set + its own emote.
//   c1 = glow / accent colour, c2 = secondary colour, outfit/outfit2 = body colours, wings = optional wing colour,
//   fx = particle + body-animation style of the bundle's exclusive emote (client/js/game/emoteFx.js, shared/poses.js).
export const THEMES = Object.freeze([
  { name: 'Shadow Emperor', tag: 'Be the Shadow... Rule the Warzone!', glyph: '👑', emote: 'Shadow Rise', fx: 'shadow', c1: '#b44cff', c2: '#5b21b6', outfit: '#120d1f', outfit2: '#5b21b6' },
  { name: 'Cyber Frost', tag: 'Freeze the battlefield.', glyph: '❄️', emote: 'Frost Pulse', fx: 'frost', c1: '#38bdf8', c2: '#1d4ed8', outfit: '#0b1d3a', outfit2: '#1d4ed8' },
  { name: 'Golden Reaper', tag: 'Harvest every victory.', glyph: '⚔️', emote: 'Golden Reap', fx: 'gold', c1: '#ffd34d', c2: '#b8860b', outfit: '#f1ead8', outfit2: '#b8860b', wings: '#ffd34d' },
  { name: 'Galaxy Phantom', tag: 'Strike from the stars.', glyph: '🌌', emote: 'Galaxy Warp', fx: 'galaxy', c1: '#8b5cf6', c2: '#38bdf8', outfit: '#150b3a', outfit2: '#4c1d95' },
  { name: 'Inferno King', tag: 'Burn it all down.', glyph: '🔥', emote: 'Inferno Roar', fx: 'fire', c1: '#ff6a1a', c2: '#ffcc33', outfit: '#2a0a05', outfit2: '#b91c1c' },
  { name: 'Toxic Venom', tag: 'One touch. Pure venom.', glyph: '☣️', emote: 'Venom Burst', fx: 'toxic', c1: '#39ff14', c2: '#166534', outfit: '#0b1f0c', outfit2: '#166534' },
  { name: 'Divine Angel', tag: 'Descend with heavenly power.', glyph: '😇', emote: 'Angel Ascend', fx: 'divine', c1: '#fff3b0', c2: '#d6b85a', outfit: '#f4f1ea', outfit2: '#d6b85a', wings: '#ffffff' },
  { name: 'Thunder Ninja', tag: 'Silent. Fast. Electrifying.', glyph: '⚡', emote: 'Thunder Slash', fx: 'thunder', c1: '#ef1c25', c2: '#facc15', outfit: '#150c0e', outfit2: '#7f1d1d' },
  { name: 'Pharaoh X', tag: 'Rule the sands of war.', glyph: '🔱', emote: 'Pharaoh Pose', fx: 'pharaoh', c1: '#ffd34d', c2: '#22c3d5', outfit: '#1b3a46', outfit2: '#c9a227' },
  { name: 'Abyss Lord', tag: 'Rise from the deep.', glyph: '🌊', emote: 'Abyss Rise', fx: 'abyss', c1: '#22d3ee', c2: '#0e4a7a', outfit: '#04152b', outfit2: '#0e4a7a' },
]);

/** Which of the 10 bundles a season uses (1..10), repeating after Season 10. */
export const bundleIndex = (n) => ((n - 1) % THEMES.length) + 1;
export const passSkinId = (n) => 'ps_b' + bundleIndex(n);

/** Skin definitions for shared/config.js SKINS: full-set bundles (aura, bunny ears, entry animation come from character.js). */
export const PASS_SKINS = Object.freeze(THEMES.map((t, i) => Object.freeze({
  id: 'ps_b' + (i + 1), name: t.name + ' Bundle', rarity: 'legendary', price: null, bundle: true, pass: true,
  outfit: t.outfit, outfit2: t.outfit2, vest: t.outfit, helmet: t.outfit, accent: t.c1, headgear: 'bunny', skinTone: '#c68e63',
  ...(t.wings ? { wings: t.wings } : {}),
})));

const ROMAN = ['', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/** Which season a point in time belongs to. Before the epoch we simply show Season 1. */
export function seasonAt(now, epoch = DEFAULT_EPOCH) {
  const n = Math.max(1, Math.floor((now - epoch) / SEASON_MS) + 1);
  const start = epoch + (n - 1) * SEASON_MS;
  return { season: n, start, end: start + SEASON_MS };
}

export function themeOf(n) { return THEMES[bundleIndex(n) - 1]; }

export function seasonName(n) {
  const cycle = Math.floor((n - 1) / THEMES.length);
  return themeOf(n).name + (cycle > 0 ? ' ' + (ROMAN[cycle] ?? String(cycle + 1)) : '');
}

// ---------- the season's exclusive emote ----------
export const passEmoteId = (n) => 'ps_' + n;

/** 'ps_7' -> 7, anything else -> null. */
export function parsePassEmote(id) {
  const m = /^ps_(\d{1,4})$/.exec(typeof id === 'string' ? id : '');
  const n = m ? Number(m[1]) : 0;
  return n >= 1 ? n : null;
}

export function passEmote(n) {
  const t = themeOf(n);
  return { id: passEmoteId(n), label: t.emote, glyph: t.glyph, duration: 6, locked: true, pass: true, season: n };
}

// ---------- badges ----------
const BADGE_KINDS = Object.freeze({
  warrior: { name: 'Warrior', glyph: '⚔️' },
  champion: { name: 'Champion', glyph: '🏆' },
  veteran: { name: 'Veteran', glyph: '🎖️' },
  elite: { name: 'Elite', glyph: '💎' },
});

export const badgeId = (n, kind) => `s${n}_${kind}`;

/** 's3_warrior' -> { id, season, kind, name: 'S3 Warrior', glyph, color } or null. */
export function badgeInfo(id) {
  const m = /^s(\d{1,4})_(warrior|champion|veteran|elite)$/.exec(typeof id === 'string' ? id : '');
  if (!m) return null;
  const season = Number(m[1]); const k = BADGE_KINDS[m[2]];
  return { id, season, kind: m[2], name: `S${season} ${k.name}`, glyph: k.glyph, color: themeOf(season).c1 };
}

// ---------- missions (progress counts from the start of the season, so it resets every month) ----------
export function seasonMissions(n) {
  const b = (kind) => badgeId(n, kind);
  return [
    { id: 'a1', text: '5 match khelo', stat: 'matches', need: 5, pp: 100 },
    { id: 'a2', text: '20 kill karo', stat: 'kills', need: 20, pp: 150 },
    { id: 'a3', text: '2 match jeeto', stat: 'wins', need: 2, pp: 150 },
    { id: 'a4', text: '15 match khelo', stat: 'matches', need: 15, pp: 200 },
    { id: 'a5', text: '60 kill karo', stat: 'kills', need: 60, pp: 250 },
    { id: 'a6', text: '5 match jeeto', stat: 'wins', need: 5, pp: 250 },
    { id: 'b1', text: '100 kill karo', stat: 'kills', need: 100, pp: 300, badge: b('warrior') },
    { id: 'b2', text: '10 match jeeto', stat: 'wins', need: 10, pp: 300, badge: b('champion') },
    { id: 'b3', text: '30 match khelo', stat: 'matches', need: 30, pp: 300, badge: b('veteran') },
  ];
}
export const PASS_STATS = Object.freeze(['matches', 'kills', 'wins']);

// ---------- tier rewards ----------
// A reward is { gold?, diamonds?, skin?, emote?, badge? }. Elite tiers pay back part of the 399 diamonds.
export function tierRewards(n) {
  const out = [];
  for (let t = 1; t <= PASS_TIERS; t += 1) {
    const free = t % 5 === 0 ? { diamonds: 20 } : { gold: 50 + t * 10 };
    let elite;
    if (t === 10) elite = { emote: passEmoteId(n), diamonds: 30 };
    else if (t === PASS_TIERS) elite = { badge: badgeId(n, 'elite'), diamonds: 100 };
    else if (t === 15) elite = { skin: passSkinId(n), diamonds: 40 };
    else if (t % 5 === 0) elite = { diamonds: 40 };
    else elite = { gold: 150 + t * 20 };
    out.push({ tier: t, free, elite });
  }
  return out;
}

export function rewardText(r) {
  const parts = [];
  if (r.gold) parts.push(`${r.gold} 🪙`);
  if (r.diamonds) parts.push(`${r.diamonds} 💎`);
  if (r.skin) parts.push('Bundle');
  if (r.emote) parts.push('Emote');
  if (r.badge) parts.push('Badge');
  return parts.join(' + ');
}
