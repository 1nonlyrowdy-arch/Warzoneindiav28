// Fully synthesised audio (Web Audio API): no audio files to download, tiny footprint.
// Combat sound effects are added in Phase 5 using the same engine.

let ctx = null;
let master = null;
let sfxBus = null;
let musicBus = null;
let musicNodes = null;
const vol = { master: 0.8, sfx: 0.8, music: 0.4 };

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  sfxBus = ctx.createGain();
  musicBus = ctx.createGain();
  sfxBus.connect(master);
  musicBus.connect(master);
  master.connect(ctx.destination);
  applyVolumes();
  return ctx;
}

function applyVolumes() {
  if (!ctx) return;
  master.gain.value = vol.master;
  sfxBus.gain.value = vol.sfx;
  musicBus.gain.value = vol.music * 0.35;
}

function tone(freq, { dur = 0.1, type = 'sine', gain = 0.25, slideTo = null, delay = 0 } = {}) {
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(sfxBus);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise({ dur = 0.2, gain = 0.2, from = 2000, to = 200, delay = 0 } = {}) {
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime + delay;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(from, t0);
  f.frequency.exponentialRampToValueAtTime(Math.max(40, to), t0 + dur);
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g).connect(sfxBus);
  src.start(t0);
}

const SOUNDS = {
  click: () => tone(720, { dur: 0.05, type: 'triangle', gain: 0.16, slideTo: 480 }),
  open: () => { tone(380, { dur: 0.08, type: 'triangle', gain: 0.14 }); tone(560, { dur: 0.1, type: 'triangle', gain: 0.12, delay: 0.05 }); },
  confirm: () => { tone(523, { dur: 0.09, type: 'square', gain: 0.1 }); tone(784, { dur: 0.14, type: 'square', gain: 0.1, delay: 0.08 }); },
  error: () => { tone(180, { dur: 0.18, type: 'sawtooth', gain: 0.14, slideTo: 110 }); },
  notify: () => { tone(880, { dur: 0.12, type: 'sine', gain: 0.14 }); tone(1320, { dur: 0.18, type: 'sine', gain: 0.1, delay: 0.09 }); },
  coin: () => { tone(1318, { dur: 0.07, type: 'square', gain: 0.08 }); tone(1760, { dur: 0.16, type: 'square', gain: 0.08, delay: 0.06 }); },
  equip: () => { noise({ dur: 0.09, gain: 0.12, from: 3000, to: 900 }); tone(300, { dur: 0.09, type: 'square', gain: 0.1 }); },
  tick: () => tone(1000, { dur: 0.03, type: 'square', gain: 0.05 }),
  start: () => {
    noise({ dur: 0.5, gain: 0.18, from: 400, to: 4000 });
    tone(200, { dur: 0.5, type: 'sawtooth', gain: 0.12, slideTo: 800 });
    tone(600, { dur: 0.25, type: 'square', gain: 0.08, delay: 0.45 });
  },
  shot: () => { noise({ dur: 0.16, gain: 0.3, from: 3500, to: 300 }); tone(140, { dur: 0.09, type: 'sawtooth', gain: 0.12, slideTo: 60 }); },
  shot_far: () => { noise({ dur: 0.2, gain: 0.1, from: 1200, to: 200 }); },
  shot_sup: () => { noise({ dur: 0.1, gain: 0.07, from: 1800, to: 500 }); },
  shotgun: () => { noise({ dur: 0.32, gain: 0.45, from: 2500, to: 120 }); tone(90, { dur: 0.18, type: 'sawtooth', gain: 0.2, slideTo: 40 }); },
  pump: () => { noise({ dur: 0.07, gain: 0.12, from: 1500, to: 700 }); noise({ dur: 0.08, gain: 0.12, from: 1800, to: 800, delay: 0.14 }); },
  empty: () => tone(240, { dur: 0.04, type: 'square', gain: 0.1 }),
  reload: () => { noise({ dur: 0.06, gain: 0.12, from: 2500, to: 900 }); noise({ dur: 0.08, gain: 0.14, from: 2000, to: 700, delay: 0.5 }); },
  hit: () => tone(1500, { dur: 0.05, type: 'square', gain: 0.09 }),
  headshot: () => { tone(1900, { dur: 0.06, type: 'square', gain: 0.1 }); tone(1300, { dur: 0.08, type: 'square', gain: 0.08, delay: 0.04 }); },
  kill: () => { tone(660, { dur: 0.08, type: 'square', gain: 0.1 }); tone(990, { dur: 0.16, type: 'square', gain: 0.1, delay: 0.07 }); },
  hurt: () => { noise({ dur: 0.12, gain: 0.2, from: 600, to: 150 }); },
  boom: () => { noise({ dur: 0.7, gain: 0.5, from: 900, to: 50 }); tone(60, { dur: 0.5, type: 'sine', gain: 0.4, slideTo: 30 }); },
  pickup: () => { tone(880, { dur: 0.05, type: 'triangle', gain: 0.12 }); tone(1175, { dur: 0.07, type: 'triangle', gain: 0.1, delay: 0.04 }); },
  gloo: () => { noise({ dur: 0.18, gain: 0.18, from: 600, to: 2400 }); tone(420, { dur: 0.14, type: 'triangle', gain: 0.12, slideTo: 700 }); },
  skill: () => { [392, 523, 659, 784].forEach((f, i) => tone(f, { dur: 0.14, type: 'triangle', gain: 0.12, delay: i * 0.06 })); },
  emote: () => { tone(700, { dur: 0.06, type: 'sine', gain: 0.1 }); tone(900, { dur: 0.08, type: 'sine', gain: 0.1, delay: 0.06 }); },
  jump: () => { noise({ dur: 0.4, gain: 0.2, from: 500, to: 2500 }); },
  win: () => { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, { dur: 0.22, type: 'triangle', gain: 0.14, delay: i * 0.13 })); },
  found: () => { [523, 659, 784, 1046].forEach((f, i) => tone(f, { dur: 0.16, type: 'square', gain: 0.1, delay: i * 0.1 })); },
};

export const audio = {
  /** Call from a user gesture (browsers keep audio locked until then). */
  unlock() {
    const c = ensure();
    if (c && c.state === 'suspended') c.resume();
  },
  setVolumes(v) {
    if (typeof v.master === 'number') vol.master = v.master;
    if (typeof v.sfx === 'number') vol.sfx = v.sfx;
    if (typeof v.music === 'number') vol.music = v.music;
    applyVolumes();
  },
  play(name) {
    if (!ctx || ctx.state !== 'running') return;
    try { SOUNDS[name]?.(); } catch { /* audio must never break the UI */ }
  },
  startMusic() {
    const c = ensure();
    if (!c || musicNodes) return;
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const lfo = c.createOscillator();
    const lfoGain = c.createGain();
    lfo.frequency.value = 0.08;
    lfoGain.gain.value = 260;
    lfo.connect(lfoGain).connect(lp.frequency);
    lfo.start();
    const oscs = [];
    // A minor add9 drone
    [110, 164.81, 220, 246.94, 329.63].forEach((f, i) => {
      const o = c.createOscillator();
      o.type = i % 2 ? 'triangle' : 'sawtooth';
      o.frequency.value = f;
      o.detune.value = (i - 2) * 5;
      const g = c.createGain();
      g.gain.value = i === 0 ? 0.22 : 0.09;
      o.connect(g).connect(lp);
      o.start();
      oscs.push(o);
    });
    lp.connect(musicBus);
    musicNodes = { oscs, lfo };
  },
  stopMusic() {
    if (!musicNodes) return;
    musicNodes.oscs.forEach((o) => { try { o.stop(); } catch { /* ignore */ } });
    try { musicNodes.lfo.stop(); } catch { /* ignore */ }
    musicNodes = null;
  },
};

// Unlock on the first touch / click anywhere, then start the lobby ambience.
const unlockOnce = () => {
  audio.unlock();
  window.removeEventListener('pointerdown', unlockOnce);
  window.removeEventListener('keydown', unlockOnce);
};
window.addEventListener('pointerdown', unlockOnce);
window.addEventListener('keydown', unlockOnce);
