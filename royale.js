// "Royale" events: Character Royale, Emotes Royale and Faded Wheel. Pure data, shared by server and client.
// All prices, odds and rolls are enforced on the server (server/royale.js); the client only displays them.
import { EMOTES } from './config.js';
import { parsePassEmote, passEmote } from './pass.js';

// Same price list for every royale wheel.
export const ROYALE_COST = Object.freeze({ 1: 9, 10: 500 }); // diamonds for 1 spin / 10 spins
export const ROYALE_PITY = 50; // a grand prize is guaranteed at the latest on the 50th spin of each wheel
export const ROYALE_GRAND_CHANCE = 0.03; // normal chance of a grand prize on every single spin

// Winning a match ("BOOYAH!") gives this many extra diamonds on top of the normal match rewards.
export const BOOYAH_BONUS_DIAMONDS = 2000;

// Extra emotes won in Emotes Royale. They play in the lobby and in the match like every other emote.
export const ROYALE_EMOTES = Object.freeze([
  { id: 'r_namaste', label: 'Namaste', glyph: '🙏', duration: 4, locked: true },
  { id: 'r_booyah', label: 'Booyah', glyph: '🔥', duration: 4.5, locked: true },
  { id: 'r_dash', label: 'Cheetah Dash', glyph: '🐆', duration: 4, locked: true },
  { id: 'r_tornado', label: 'Tornado', glyph: '🌪️', duration: 4.5, locked: true },
  { id: 'r_shimmy', label: 'Shimmy', glyph: '🥁', duration: 5, locked: true },
  { id: 'r_trophy', label: 'Trophy Jump', glyph: '🏆', duration: 4.5, locked: true },
]);

// Emotes sold directly in the Events screen for diamonds (no luck needed).
export const EVENT_EMOTES = Object.freeze([
  { id: 'throne', label: 'Throne', glyph: '👑', duration: 9, locked: true, price: 1500 },
]);

// Every emote that exists (old Emote Spin ones + royale ones + event shop ones). Use this for lookups by id.
export const ALL_EMOTES = Object.freeze([...EMOTES, ...ROYALE_EMOTES, ...EVENT_EMOTES]);
// Elite Pass season emotes ('ps_1', 'ps_2' ...) are generated from the season number, so they are not in ALL_EMOTES.
export const emoteById = (id) => ALL_EMOTES.find((e) => e.id === id) ?? (parsePassEmote(id) ? passEmote(parsePassEmote(id)) : null);

// Grand prizes of the Faded Wheel: existing diamond skins the player does not own yet.
export const FADED_SKIN_IDS = Object.freeze(['golden_eagle', 'crimson_strike', 'tiranga_ace', 'toofan']);
export const FADED_FALLBACK_DIAMONDS = 500; // when the player already owns every grand prize

export const ROYALES = Object.freeze({
  character: Object.freeze({
    id: 'character', name: 'Character Royale', glyph: '🐆', color: '#f5a623',
    blurb: 'Win the Cheetah hero with the First Speed skill.',
  }),
  emotes: Object.freeze({
    id: 'emotes', name: 'Emotes Royale', glyph: '🕺', color: '#b44bff',
    blurb: 'Win new emotes. Other players see them in the lobby and in the battleground.',
  }),
  faded: Object.freeze({
    id: 'faded', name: 'Faded Wheel', glyph: '🎡', color: '#38bdf8',
    blurb: 'Spin for legendary skins, gold and diamonds.',
  }),
});

// Small prizes shared by all wheels (what you get on a spin that is not a grand prize).
export const ROYALE_SMALL_PRIZES = Object.freeze([
  { w: 40, gold: 50, label: '50 Gold' },
  { w: 25, gold: 75, label: '75 Gold' },
  { w: 15, gold: 150, label: '150 Gold' },
  { w: 12, diamonds: 5, label: '5 Diamonds' },
  { w: 8, gold: 250, label: '250 Gold' },
]);
