// Which emotes are equipped on the emote wheel (8 slots). Saved on this device (localStorage).
// The server still checks ownership every time an emote is played, so this only decides what the wheel shows.
import { ALL_EMOTES, emoteById } from '/shared/royale.js';
import { passEmote, THEMES } from '/shared/pass.js';
import { ownedEmotes } from './events.js';

export const SLOT_COUNT = 8;
const KEY = 'wz_emote_slots_v1';

/** Every emote that exists, owned or not: normal ones + the 10 Elite Pass bundle emotes. */
export const catalog = () => [...ALL_EMOTES, ...THEMES.map((_, i) => passEmote(i + 1))];
export const isOwned = (em) => !em.locked || ownedEmotes.has(em.id);

export function loadSlots() {
  try {
    const a = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(a)) return Array.from({ length: SLOT_COUNT }, (_, i) => (typeof a[i] === 'string' ? a[i] : null));
  } catch { /* storage blocked or corrupt: fall back to the default wheel */ }
  return null;
}
export function saveSlots(slots) { try { localStorage.setItem(KEY, JSON.stringify(slots)); } catch { /* ignore */ } }

/** What the wheel shows: the equipped slots (only emotes you still own), or everything you own if nothing was equipped yet. */
export function wheelEmotes() {
  const slots = loadSlots();
  if (slots) {
    const list = slots.map((id) => (id ? emoteById(id) : null)).filter((em) => em && isOwned(em));
    if (list.length) return list;
  }
  const list = ALL_EMOTES.filter(isOwned);
  for (const id of ownedEmotes) if (id.startsWith('ps_') && emoteById(id)) list.push(emoteById(id));
  return list;
}
