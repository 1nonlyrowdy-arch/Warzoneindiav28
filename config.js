// Shared between server (Node) and client (browser). Pure data + pure functions only.

import { PASS_SKINS } from './pass.js';
export const GAME = Object.freeze({
  NAME: 'WARZONE INDIA',
  VERSION: '0.1.0',
});

export const MODES = Object.freeze({
  solo: Object.freeze({ id: 'solo', label: 'Solo', teamSize: 1, desc: 'Every player for themselves' }),
  duo: Object.freeze({ id: 'duo', label: 'Duo', teamSize: 2, desc: 'Teams of 2' }),
  squad: Object.freeze({ id: 'squad', label: 'Squad', teamSize: 4, desc: 'Teams of 4' }),
  // Clash Squad: 4v4 rounds on a small arena. Real players if available, bots fill the rest.
  cs: Object.freeze({ id: 'cs', label: 'CS 4v4', teamSize: 4, desc: '4v4 rounds, best of 7', gameType: 'cs' }),
});

export const ENVIRONMENTS = Object.freeze({
  day: Object.freeze({ id: 'day', label: 'Day', desc: 'Bright daylight, realistic shadows' }),
  night: Object.freeze({ id: 'night', label: 'Night', desc: 'Moonlight and artificial lights' }),
  snow: Object.freeze({ id: 'snow', label: 'Snow', desc: 'Snow-covered terrain and snowfall' }),
});

// Defaults. The server may override MIN_REAL_PLAYERS / MAX_WAIT_SEC / BOTS_ENABLED via env vars.
export const MATCH = Object.freeze({
  TARGET_PLAYERS: 50,
  MIN_REAL_PLAYERS: 1,
  MAX_WAIT_SEC: 25,
  BOTS_ENABLED: true,
});

export const LIMITS = Object.freeze({
  USERNAME_MIN: 3,
  USERNAME_MAX: 16,
  PASSWORD_MIN: 6,
  PASSWORD_MAX: 64,
  PARTY_MAX: 4,
  FRIENDS_MAX: 100,
  PARTY_INVITE_TTL_SEC: 60,
});

export const STARTER = Object.freeze({
  gold: 1500,
  diamonds: 100,
  skins: ['jungle_commando'],
  weapons: ['ar5_garuda', 'ar3_shakti', 'ar7_vajra', 'sm4_bichhu', 'm1887', 'kukri'],
  equippedSkin: 'jungle_commando',
  equippedWeapon: 'ar5_garuda',
  character: 'fauji',
});

export const AVATARS = Object.freeze([
  { id: 'tiger', name: 'Tiger', glyph: '🐯', colors: ['#ff9a3c', '#c2410c'] },
  { id: 'eagle', name: 'Eagle', glyph: '🦅', colors: ['#38bdf8', '#1d4ed8'] },
  { id: 'cobra', name: 'Cobra', glyph: '🐍', colors: ['#4ade80', '#15803d'] },
  { id: 'wolf', name: 'Wolf', glyph: '🐺', colors: ['#94a3b8', '#334155'] },
  { id: 'rhino', name: 'Rhino', glyph: '🦏', colors: ['#a8a29e', '#57534e'] },
  { id: 'elephant', name: 'Elephant', glyph: '🐘', colors: ['#c4b5fd', '#6d28d9'] },
  { id: 'peacock', name: 'Peacock', glyph: '🦚', colors: ['#2dd4bf', '#0f766e'] },
  { id: 'skull', name: 'Skull', glyph: '💀', colors: ['#f87171', '#7f1d1d'] },
]);

// Colours are used by the 3D character builder. price: null = starter / not for sale.
export const BUNDLE_COST = 5000;
export const PARTS = Object.freeze(['head', 'mask', 'body', 'pant', 'shoes']);
const BUNDLE_LIST = [
  { id: 'b_bunny', name: 'Bunny Season 1', rarity: 'legendary', price: null, bundle: true, outfit: '#17131f', outfit2: '#6d28d9', vest: '#17131f', helmet: '#17131f', accent: '#b44cff', headgear: 'bunny', skinTone: '#c68e63' },
  { id: 'b_elite', name: 'Bunny Elite', rarity: 'legendary', price: null, bundle: true, outfit: '#15181d', outfit2: '#e8edf2', vest: '#15181d', helmet: '#15181d', accent: '#22c3f5', headgear: 'bunny', skinTone: '#c68e63' },
  { id: 'b_shadow', name: 'Shadow Bunny', rarity: 'legendary', price: null, bundle: true, outfit: '#141214', outfit2: '#6b1016', vest: '#141214', helmet: '#141214', accent: '#ef1c25', headgear: 'bunny', skinTone: '#c68e63' },
  { id: 'b_gold', name: 'Golden Bunny', rarity: 'legendary', price: null, bundle: true, outfit: '#181510', outfit2: '#b8860b', vest: '#181510', helmet: '#181510', accent: '#ffd34d', headgear: 'bunny', skinTone: '#c68e63' },
  { id: 'b_desi', name: 'Desi Bunny', rarity: 'legendary', price: null, bundle: true, outfit: '#eeeae6', outfit2: '#b3121f', vest: '#eeeae6', helmet: '#eeeae6', accent: '#e0b13a', headgear: 'bunny', skinTone: '#c68e63' },
  { id: 'b_neon', name: 'Neon Bunny', rarity: 'legendary', price: null, bundle: true, outfit: '#111318', outfit2: '#0f6f78', vest: '#111318', helmet: '#111318', accent: '#ff22c8', headgear: 'bunny', skinTone: '#c68e63' },
  { id: 'b_street', name: 'Street Bunny', rarity: 'legendary', price: null, bundle: true, outfit: '#d9d9d9', outfit2: '#1c1c1e', vest: '#d9d9d9', helmet: '#d9d9d9', accent: '#f97316', headgear: 'bunny', skinTone: '#c68e63' },
  { id: 'b_royal', name: 'Royal Bunny', rarity: 'legendary', price: null, bundle: true, outfit: '#1a1420', outfit2: '#4c1d95', vest: '#1a1420', helmet: '#1a1420', accent: '#facc15', headgear: 'bunny', skinTone: '#c68e63' },
  { id: 'b_ninja', name: 'Black Ninja', rarity: 'legendary', price: null, bundle: true, outfit: '#141012', outfit2: '#2a0b0d', vest: '#141012', helmet: '#141012', accent: '#ff2a2a', headgear: 'ninja', skinTone: '#c68e63' },
];
export const BUNDLES = Object.freeze(BUNDLE_LIST);

export const SKINS = Object.freeze([
  ...BUNDLE_LIST,
  ...PASS_SKINS, // Elite Pass bundles (not in BUNDLES: they come from the pass, not from the Events shop)
  {
    id: 'jungle_commando', name: 'Jungle Commando', rarity: 'common', price: null,
    outfit: '#4b5d3a', outfit2: '#3a4a2d', vest: '#2f3a26', helmet: '#3d4a2e', accent: '#c9a227', headgear: 'helmet', skinTone: '#c68e63',
  },
  {
    id: 'desert_storm', name: 'Desert Storm', rarity: 'common', price: { gold: 800 },
    outfit: '#b69a6c', outfit2: '#a38658', vest: '#7d6a45', helmet: '#8d764a', accent: '#f4e3b1', headgear: 'helmet', skinTone: '#b57d55',
  },
  {
    id: 'himalayan_guard', name: 'Himalayan Guard', rarity: 'rare', price: { gold: 2200 },
    outfit: '#e8eef2', outfit2: '#c5d0d8', vest: '#8fa3b0', helmet: '#dfe7ec', accent: '#38bdf8', headgear: 'beanie', skinTone: '#d9a77c',
  },
  {
    id: 'night_raider', name: 'Night Raider', rarity: 'rare', price: { gold: 2600 },
    outfit: '#1b1f27', outfit2: '#12151b', vest: '#0d0f14', helmet: '#111318', accent: '#22d3ee', headgear: 'helmet', skinTone: '#a9714b',
  },
  {
    id: 'toofan', name: 'Toofan (Speed +8%)', rarity: 'legendary', price: { diamonds: 199 }, speed: 1.08,
    outfit: '#0b3d91', outfit2: '#072a66', vest: '#00c2a8', helmet: '#ffd23f', accent: '#ffffff', headgear: 'cap', skinTone: '#c68e63',
  },
  {
    id: 'tiranga_ace', name: 'Tiranga Ace', rarity: 'epic', price: { diamonds: 160 },
    outfit: '#f6f1e6', outfit2: '#138808', vest: '#ff9933', helmet: '#ff9933', accent: '#1e3a8a', headgear: 'cap', skinTone: '#c68e63',
  },
  {
    id: 'crimson_strike', name: 'Crimson Strike', rarity: 'epic', price: { diamonds: 220 },
    outfit: '#5a1212', outfit2: '#3d0c0c', vest: '#240808', helmet: '#7a1818', accent: '#fca5a5', headgear: 'helmet', skinTone: '#d29a70',
  },
  {
    id: 'golden_eagle', name: 'Golden Eagle', rarity: 'legendary', price: { diamonds: 450 },
    outfit: '#2a2418', outfit2: '#1c180f', vest: '#d4a017', helmet: '#e0b030', accent: '#fff2b0', headgear: 'helmet', skinTone: '#c68e63',
  },
]);

export const RARITY_COLORS = Object.freeze({
  common: '#9aa4ad',
  rare: '#3b9bff',
  epic: '#b44bff',
  legendary: '#ffb020',
});

export const DEFAULT_SETTINGS = Object.freeze({
  quality: 'medium', // low | medium | high
  master: 0.8,
  sfx: 0.8,
  music: 0.4,
  sensitivity: 1.0,
  showFps: false,
  oneTap: false, // drag / one-tap headshot assist (semi-auto weapons and shotguns)
  hudOpacity: 0.85,
  hudScale: 1.0,
});

export const MAX_LEVEL = 100;

// Leveling speed: XP needed from `level` to `level + 1` = LEVEL_BASE_XP + (level - 1) * LEVEL_STEP_XP.
// Raise these two numbers to make leveling slower, lower them to make it faster.
export const LEVEL_BASE_XP = 400;
export const LEVEL_STEP_XP = 100;

// Every level-up pays this once (levels 2..100). Level 100 also unlocks the Level 100 emote.
export const LEVEL_UP_GOLD = 2000;
export const LEVEL_UP_DIAMONDS = 2000;

export function xpForLevel(level) {
  // XP required to go from `level` to `level + 1`.
  return LEVEL_BASE_XP + (level - 1) * LEVEL_STEP_XP;
}

export function levelFromXp(totalXp) {
  let level = 1;
  let remaining = Math.max(0, Math.floor(totalXp));
  while (level < MAX_LEVEL && remaining >= xpForLevel(level)) {
    remaining -= xpForLevel(level);
    level += 1;
  }
  const xpForNext = level >= MAX_LEVEL ? 0 : xpForLevel(level);
  return { level, xpIntoLevel: remaining, xpForNext };
}

export function sanitizeSettings(input) {
  const out = { ...DEFAULT_SETTINGS };
  if (!input || typeof input !== 'object') return out;
  if (['low', 'medium', 'high'].includes(input.quality)) out.quality = input.quality;
  for (const key of ['master', 'sfx', 'music']) {
    const v = Number(input[key]);
    if (Number.isFinite(v)) out[key] = Math.min(1, Math.max(0, v));
  }
  const s = Number(input.sensitivity);
  if (Number.isFinite(s)) out.sensitivity = Math.min(3, Math.max(0.2, s));
  if (typeof input.showFps === 'boolean') out.showFps = input.showFps;
  if (typeof input.oneTap === 'boolean') out.oneTap = input.oneTap;
  const ho = Number(input.hudOpacity);
  if (Number.isFinite(ho)) out.hudOpacity = Math.min(1, Math.max(0.3, ho));
  const hs = Number(input.hudScale);
  if (Number.isFinite(hs)) out.hudScale = Math.min(1.6, Math.max(0.7, hs));
  return out;
}

// ---------- characters (2 playable heroes, each with one active skill) ----------
export const CHARACTERS = Object.freeze([
  {
    id: 'fauji', name: 'Fauji', title: 'The Soldier', color: '#4b9a3a',
    skillName: 'Tiranga Kavach', duration: 10, cooldown: 45,
    skillDesc: 'Active skill: for 10 seconds gain a 40 HP shield and take 30% less damage. Then back to a normal soldier.',
  },
  {
    id: 'wukong', name: 'Wukong', title: 'The Monkey King', color: '#e0a526',
    skillName: 'Cloud Camouflage', duration: 10, cooldown: 45,
    skillDesc: 'Active skill: for 10 seconds turn into a bush (enemies can hardly see you) and run 20% faster. Shooting reveals you for 1.5s. Then back to normal.',
  },
  {
    // Not free: won in the Character Royale event (locked until the player owns it).
    id: 'cheetah', name: 'Cheetah', title: 'The Sprinter', color: '#f5a623', locked: true, speed: 1.35,
    skillName: 'First Speed', duration: 8, cooldown: 40,
    skillDesc: 'Active skill: for 8 seconds sprint 35% faster than everyone else. Then back to normal.',
  },
]);

export const EMOTES = Object.freeze([
  { id: 'lol', label: 'LOL', glyph: '😂', duration: 3.2 },
  { id: 'cry', label: 'Cry', glyph: '😭', duration: 3.2 },
  { id: 'flag', label: 'India', glyph: '🇮🇳', duration: 4.0 },
  { id: 'dance', label: 'Dance', glyph: '💃', duration: 5, locked: true },
  { id: 'pushup', label: 'Push up', glyph: '💪', duration: 5, locked: true },
  { id: 'backflip', label: 'Backflip', glyph: '🤸', duration: 2.4, locked: true },
  { id: 'freestyle', label: 'Freestyle', glyph: '🕺', duration: 6, locked: true },
  // Reward emote: given automatically at level 100 (never in the emote spin).
  { id: 'lvl100', label: 'Level 100', glyph: '💯', duration: 5, locked: true, reward: true },
]);

// ---------- ranked ladder ----------
export const RANKS = Object.freeze([
  ['Bronze I', 0, '#b87333'], ['Bronze II', 100, '#b87333'], ['Bronze III', 200, '#b87333'],
  ['Silver I', 300, '#c0c8d0'], ['Silver II', 420, '#c0c8d0'], ['Silver III', 540, '#c0c8d0'],
  ['Gold I', 680, '#ffc933'], ['Gold II', 820, '#ffc933'], ['Gold III', 960, '#ffc933'], ['Gold IV', 1100, '#ffc933'],
  ['Platinum I', 1300, '#5fe0d0'], ['Platinum II', 1500, '#5fe0d0'], ['Platinum III', 1700, '#5fe0d0'], ['Platinum IV', 1900, '#5fe0d0'],
  ['Diamond I', 2150, '#6aa8ff'], ['Diamond II', 2400, '#6aa8ff'], ['Diamond III', 2650, '#6aa8ff'], ['Diamond IV', 2900, '#6aa8ff'],
  ['Heroic', 3200, '#ff5a3c'], ['Grandmaster', 3800, '#ff2d95'],
].map(([name, min, color]) => Object.freeze({ name, min, color })));

export function rankFromRp(rp) {
  const v = Math.max(0, Math.floor(rp || 0));
  let idx = 0;
  for (let i = 0; i < RANKS.length; i += 1) if (v >= RANKS[i].min) idx = i;
  const cur = RANKS[idx];
  const next = RANKS[idx + 1] ?? null;
  return {
    index: idx, name: cur.name, color: cur.color, min: cur.min,
    next: next ? next.min : null,
    progress: next ? (v - cur.min) / (next.min - cur.min) : 1,
  };
}

/** Rank points + rewards for one finished match. placement: 1 = winner. */
export const WIN_DIAMONDS = 10000; // diamonds for winning a match

export function matchRewards({ placement, kills, survivedSec, won, totalPlayers = 50 }) {
  const p = placement;
  const placePts = p === 1 ? 45 : p === 2 ? 35 : p === 3 ? 28 : p <= 5 ? 22 : p <= 10 ? 14 : p <= 20 ? 6 : p <= Math.ceil(totalPlayers * 0.7) ? 0 : -8;
  const rp = placePts + Math.min(kills, 15) * 3;
  const xp = Math.round(30 + kills * 25 + survivedSec / 6 + (won ? 120 : 0));
  const gold = Math.round(20 + kills * 10 + (survivedSec / 60) * 5 + (won ? 150 : 0));
  return { rp, xp, gold, diamonds: won ? WIN_DIAMONDS : 0 };
}
