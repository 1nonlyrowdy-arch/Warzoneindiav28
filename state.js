// Tiny reactive store shared by the lobby modules.
const subs = new Map();

export const state = {
  profile: null,
  friends: { friends: [], incoming: [], outgoing: [] },
  party: null,
  queue: { state: 'idle' },
  mode: localStorage.getItem('wz_mode') || 'solo',
  env: localStorage.getItem('wz_env') || 'day',
  csMap: localStorage.getItem('wz_csmap') || 'godown',
  brMap: localStorage.getItem('wz_brmap') || 'himgiri', // battle royale map (himgiri | island)
  room: null, // custom room we are in (null = none)
  latency: null,
  connected: false,
};

export function subscribe(topic, fn) {
  if (!subs.has(topic)) subs.set(topic, new Set());
  subs.get(topic).add(fn);
  return () => subs.get(topic)?.delete(fn);
}

export function publish(topic) {
  for (const fn of subs.get(topic) ?? []) {
    try { fn(state); } catch (e) { console.error(`[state] subscriber for ${topic} failed`, e); }
  }
}

export function set(key, value) {
  state[key] = value;
  if (key === 'mode') localStorage.setItem('wz_mode', value);
  if (key === 'env') localStorage.setItem('wz_env', value);
  if (key === 'csMap') localStorage.setItem('wz_csmap', value);
  if (key === 'brMap') localStorage.setItem('wz_brmap', value);
  publish(key);
}
