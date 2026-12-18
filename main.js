// Entry point: boot -> (auto-login | auth screen) -> lobby. Owns the socket lifecycle and the 3D lobby scene.
import { DEFAULT_SETTINGS, LEVEL_UP_GOLD, LEVEL_UP_DIAMONDS, MAX_LEVEL } from '/shared/config.js';
import { loadEmotes } from './events.js';
import { S2C } from '/shared/events.js';
import { api, session } from './api.js';
import { net } from './multiplayer.js';
import { state, set } from './state.js';
import { audio } from './audio.js';
import { initAuth } from './auth.js';
import { initLobby, enterLobby, leaveLobby } from './lobby.js';
import { initMatchmaking } from './matchmaking.js';
import { $, toast, closeAllModals } from './ui.js';
import { loadWeaponGlbs } from './weaponGlb.js';

loadWeaponGlbs(); // GLB gun models (5 small files); block guns are used until they arrive or if loading fails

const bootText = (t) => { const n = $('#bootText'); if (n) n.textContent = t; };

function hideBoot() {
  const b = $('#boot');
  b.classList.add('out');
  setTimeout(() => b.remove(), 500);
}

function showBanner(text) {
  const b = $('#banner');
  if (!text) { b.classList.add('hidden'); return; }
  b.textContent = text;
  b.classList.remove('hidden');
}

const cachedSettings = () => {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('wz_settings') || '{}') }; } catch { return { ...DEFAULT_SETTINGS }; }
};

// ---------- shared context given to the UI modules ----------
const ctx = {
  scene: null,
  applySettings(s) {
    audio.setVolumes(s);
    ctx.scene?.setQuality(s.quality);
    $('#fpsBox').classList.toggle('hidden', !s.showFps);
  },
  async logout() {
    const token = session.token;
    session.clear();
    net.disconnect();
    if (token) api.logout(token);
    resetToLogin();
  },
};

let auth = null;

function resetToLogin(message) {
  closeAllModals();
  leaveLobby();
  state.profile = null;
  set('connected', false);
  set('party', null);
  set('queue', { state: 'idle' });
  showBanner('');
  $('#queue').classList.add('hidden');
  $('#auth').classList.remove('hidden');
  auth.reset();
  if (message) auth.notify(message);
}

// ---------- start a logged-in session ----------
async function startSession(token, profile) {
  set('profile', profile);
  ctx.applySettings(state.profile.settings);
  try {
    await net.connect(token);
  } catch (e) {
    if (e.message === 'AUTH_REQUIRED') { session.clear(); resetToLogin('Session expired. Please log in again.'); return false; }
    resetToLogin('Could not connect to the game server. Try again.');
    return false;
  }
  set('connected', true);
  enterLobby();
  return true;
}

function wireNetwork() {
  net.on(S2C.PROFILE_UPDATE, (p) => {
    const prev = state.profile?.level;
    set('profile', p);
    if (prev && p.level > prev) {
      const n = p.level - prev;
      toast(`LEVEL UP! Lv.${p.level} · +${LEVEL_UP_GOLD * n} 🪙 +${LEVEL_UP_DIAMONDS * n} 💎`, 'success', 5000);
      if (p.level >= MAX_LEVEL) { loadEmotes(); toast('💯 Level 100 emote unlocked! (Events → Mere emotes)', 'success', 6000); }
    }
  });
  net.on(S2C.FRIENDS_UPDATE, (f) => set('friends', f));
  net.on(S2C.PARTY_UPDATE, (p) => set('party', p));
  net.on('latency', (ms) => set('latency', ms));
  net.on('connected', () => { set('connected', true); showBanner(''); });
  net.on('reconnecting', () => showBanner('Connection lost. Reconnecting…'));
  net.on('disconnected', (reason) => {
    set('connected', false);
    set('latency', null);
    if (reason === 'io client disconnect') return;
    if (reason === 'io server disconnect') return; // handled by session:replaced / auth-failed
    showBanner('Connection lost. Reconnecting…');
  });
  net.on('auth-failed', () => { session.clear(); resetToLogin('Session expired. Please log in again.'); });
  net.on(S2C.SESSION_REPLACED, () => { session.clear(); net.disconnect(); resetToLogin('You logged in from another device.'); });
  net.on(S2C.TOAST, (t) => toast(t.message, t.kind ?? 'info'));
}

// ---------- 3D scene (lazy-loaded so the login screen appears instantly) ----------
async function loadScene(settings) {
  bootText('Loading 3D engine…');
  const { createLobbyScene } = await import('./lobbyScene.js');
  const scene = createLobbyScene($('#stage'), {
    quality: settings.quality,
    env: state.env,
    skinId: 'jungle_commando',
    weaponId: 'ar5_garuda',
    onTap: () => { if (state.profile && !$('#lobby').classList.contains('hidden') && !document.querySelector('.modal-backdrop, .wheel')) import('./lobby.js').then((m) => m.lobbyEmote()); },
    onFps: (fps) => { const f = $('#fpsBox'); if (!f.classList.contains('hidden')) f.textContent = `${fps} FPS`; },
  });
  scene.start();
  return scene;
}

async function boot() {
  auth = initAuth({
    onSuccess: ({ token, profile }) => startSession(token, profile),
  });
  initLobby(ctx);
  initMatchmaking(ctx);
  wireNetwork();

  window.addEventListener('error', (e) => console.error('[window.error]', e.message));
  window.addEventListener('unhandledrejection', (e) => console.error('[unhandledrejection]', e.reason));

  try {
    ctx.scene = await loadScene(cachedSettings());
  } catch (e) {
    console.error('[3d] failed to start', e);
    toast('3D graphics are not available on this device/browser. The menu still works.', 'error', 6000);
  }

  const token = session.token;
  if (token) {
    bootText('Signing you in…');
    const res = await api.me(token);
    if (res.ok) {
      hideBoot();
      await startSession(token, res.profile);
      return;
    }
    // Only drop the token if the server said it's invalid; keep it on network errors.
    if (res.status === 401) session.clear();
  }
  hideBoot();
  $('#auth').classList.remove('hidden');
}

boot().catch((e) => {
  console.error('[boot] fatal', e);
  bootText('Something went wrong. Reload the page.');
});
