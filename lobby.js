// Lobby screen controller: profile card, currencies, mode selection, party bar, invites, start button.
import { openEvents, loadEmotes } from './events.js';
import { openPass } from './pass.js';
import { openEmotePanel } from './emotePanel.js';
import { MODES, ENVIRONMENTS, AVATARS } from '/shared/config.js';
import { C2S, S2C } from '/shared/events.js';
import { net } from './multiplayer.js';
import { state, set, subscribe } from './state.js';
import { audio } from './audio.js';
import { startSearch } from './matchmaking.js';
import { openMapPicker, openCustomRoom, initCs, csMapName } from './cs.js';
import { mapName } from '/shared/map.js';
import { openLoadout, openWeapons, openWardrobe, openSettings, openFriends, openAvatarPicker, openCharacters } from './panels.js';
import { openEmoteWheel } from './game/emoteWheel.js';
import { openRoyale, loadRoyale } from './royale.js';
import { emoteById } from '/shared/royale.js';
import { $, el, clear, fmt, toast, avatarEl, copyText, toggleFullscreen } from './ui.js';

const ENV_ICON = { day: '☀️', night: '🌙', snow: '❄️' };
let ctx = null;
let lastGold = null;
let lastDiamonds = null;

function pop(node) {
  node.classList.remove('pop');
  void node.offsetWidth; // restart animation
  node.classList.add('pop');
}

const amLeader = () => !state.party || state.party.leader === state.profile?.id;

// ---------- profile + wallet ----------
function renderProfile() {
  const p = state.profile;
  if (!p) return;
  clear($('#profileAvatar')).append(avatarEl(p.avatar, 54));
  $('#pcName').textContent = p.username;
  $('#pcLevel').textContent = `Lv.${p.level}`;
  const max = p.xpForNext === 0;
  $('#pcXpFill').style.width = max ? '100%' : `${Math.min(100, (p.xpIntoLevel / p.xpForNext) * 100)}%`;
  $('#pcXpText').textContent = max ? 'MAX LEVEL' : `${fmt(p.xpIntoLevel)} / ${fmt(p.xpForNext)} XP`;
  $('#pcId').textContent = `ID ${p.id}`;
  const rk = p.rank;
  if (rk) {
    const r = $('#pcRank'); r.style.color = rk.color; clear(r);
    r.append(`${rk.name} · ${p.rp} RP`, el('i', {}, el('b', { style: { width: `${Math.round(rk.progress * 100)}%` } })));
  }
  ctx.scene?.setCharacter(p.character);

  $('#goldVal').textContent = fmt(p.gold);
  $('#diamondVal').textContent = fmt(p.diamonds);
  if (lastGold !== null && p.gold !== lastGold) pop($('#goldVal'));
  if (lastDiamonds !== null && p.diamonds !== lastDiamonds) pop($('#diamondVal'));
  lastGold = p.gold;
  lastDiamonds = p.diamonds;
}

// ---------- network indicator ----------
function renderNet() {
  const n = $('#netIndicator');
  n.className = 'net';
  if (!state.connected) { n.classList.add('off'); $('#netText').textContent = 'OFFLINE'; return; }
  if (state.latency == null) { $('#netText').textContent = '…'; return; }
  n.classList.add(state.latency < 90 ? 'good' : state.latency < 180 ? 'ok' : 'bad');
  $('#netText').textContent = `${state.latency} ms`;
}

// ---------- mode / environment selection ----------
function renderSelectors() {
  const locked = !amLeader();
  const modeSeg = clear($('#modeSeg'));
  for (const m of Object.values(MODES)) {
    modeSeg.append(el('button', {
      type: 'button', role: 'radio', 'aria-checked': String(state.mode === m.id),
      class: state.mode === m.id ? 'on' : '', disabled: locked || state.queue.state === 'searching',
      onclick: () => chooseMode(m.id, undefined),
    }, m.label));
  }
  const envSeg = clear($('#envSeg'));
  for (const e of Object.values(ENVIRONMENTS)) {
    envSeg.append(el('button', {
      type: 'button', role: 'radio', 'aria-checked': String(state.env === e.id), title: e.desc,
      class: state.env === e.id ? 'on' : '', disabled: locked || state.queue.state === 'searching',
      onclick: () => chooseMode(undefined, e.id),
    }, el('span', {}, ENV_ICON[e.id]), e.label));
  }

  const start = $('#btnStart');
  $('#startSub').textContent = `${MODES[state.mode].label.toUpperCase()}${state.mode === 'cs' ? ` · ${csMapName(state.csMap).toUpperCase()}` : ''} · ${ENVIRONMENTS[state.env].label.toUpperCase()}`;
  $('#mapSub').textContent = state.mode === 'cs' ? `CS 4v4 · ${csMapName(state.csMap)}` : `Battle Royale · ${mapName(state.brMap)}`;
  const partySize = state.party?.members.length ?? 1;
  const tooBig = partySize > MODES[state.mode].teamSize;
  start.disabled = locked || tooBig || state.queue.state === 'searching' || !state.connected;
  $('.start-main', start).textContent = locked ? 'WAITING FOR LEADER' : tooBig ? 'PARTY TOO LARGE' : 'START';
  start.classList.toggle('wait', locked || tooBig);

  ctx.scene?.setEnvironment(state.env);
}

async function chooseMode(mode, env) {
  audio.play('click');
  if (mode) set('mode', mode);
  if (env) set('env', env);
  if (state.party) {
    const r = await net.request(C2S.PARTY_SET_MODE, { mode, env });
    if (!r.ok) toast(r.error, 'error');
  }
  renderSelectors();
}

// ---------- party ----------
function renderParty() {
  const bar = clear($('#partyBar'));
  const p = state.party;
  const members = p?.members ?? [];
  const me = state.profile;

  const slots = [];
  const mine = members.find((m) => m.id === me.id) ?? { id: me.id, username: me.username, avatar: me.avatar, level: me.level };
  slots.push(mine, ...members.filter((m) => m.id !== me.id));

  ctx.scene?.setMates(p ? members.filter((m) => m.id !== me.id) : []); // friends stand next to you on the stage

  for (let i = 0; i < 4; i += 1) {
    const m = slots[i];
    if (m) {
      const leader = p ? p.leader === m.id : true;
      const canKick = p && p.leader === me.id && m.id !== me.id;
      bar.append(el('div', { class: `pslot filled ${m.id === me.id ? 'me' : ''}` },
        avatarEl(m.avatar, 38),
        el('div', { class: 'pname' }, m.username, leader && p ? el('span', { class: 'crown', title: 'Party leader' }, '👑') : null),
        canKick ? el('button', {
          class: 'pkick', type: 'button', 'aria-label': `Kick ${m.username}`,
          onclick: async () => { const r = await net.request(C2S.PARTY_KICK, { id: m.id }); if (!r.ok) toast(r.error, 'error'); },
        }, '✕') : null));
    } else {
      bar.append(el('button', {
        class: 'pslot empty', type: 'button', 'aria-label': 'Invite a friend',
        onclick: () => { audio.play('click'); openFriends(); },
      }, el('span', { class: 'plus' }, '+'), el('span', { class: 'pname' }, 'Invite')));
    }
  }
  if (p) {
    bar.append(el('button', {
      class: 'pleave', type: 'button',
      onclick: async () => { const r = await net.request(C2S.PARTY_LEAVE, {}); if (!r.ok) toast(r.error, 'error'); else toast('You left the party.', 'info'); },
    }, 'LEAVE PARTY'));
  }
}

function onPartyChange() {
  const p = state.party;
  // Non-leaders follow the leader's choice.
  if (p && p.leader !== state.profile.id) {
    if (MODES[p.mode]) set('mode', p.mode);
    if (ENVIRONMENTS[p.env]) set('env', p.env);
  }
  renderParty();
  renderSelectors();
}

// ---------- party invites ----------
function showInvite({ inviteId, from, ttl }) {
  audio.play('notify');
  const box = $('#invites');
  const bar = el('i', { style: { animationDuration: `${ttl}s` } });
  const card = el('div', { class: 'invite', dataset: { id: inviteId } },
    avatarEl(from.avatar, 44),
    el('div', { class: 'inv-text' }, el('b', {}, from.username), el('span', {}, `Lv.${from.level} invites you to a team`)),
    el('div', { class: 'inv-actions' },
      el('button', {
        class: 'btn primary small', type: 'button',
        onclick: async () => {
          card.remove();
          const r = await net.request(C2S.PARTY_RESPOND, { inviteId, accept: true });
          if (!r.ok) toast(r.error, 'error'); else toast(`Joined ${from.username}'s team`, 'success');
        },
      }, 'JOIN'),
      el('button', {
        class: 'btn ghost small', type: 'button',
        onclick: () => { card.remove(); net.request(C2S.PARTY_RESPOND, { inviteId, accept: false }); },
      }, 'NO')),
    el('div', { class: 'inv-timer' }, bar));
  box.append(card);
  setTimeout(() => card.remove(), ttl * 1000);
}

// ---------- friends badge ----------
function renderFriendBadge() {
  const n = state.friends.incoming.length;
  const b = $('#friendBadge');
  b.textContent = String(n);
  b.classList.toggle('hidden', n === 0);
}

// ---------- init ----------
export function initLobby(context) {
  ctx = context;

  $('#profileAvatar').addEventListener('click', () => { audio.play('click'); openAvatarPicker(); });
  $('#pcId').addEventListener('click', async () => {
    const ok = await copyText(state.profile.id);
    toast(ok ? 'Player ID copied' : 'Could not copy ID', ok ? 'success' : 'error');
  });
  $('#btnFriends').addEventListener('click', () => { audio.play('click'); openFriends(); });
  $('#btnMap').addEventListener('click', () => { audio.play('click'); openMapPicker({ onChange: renderSelectors }); });
  $('#btnMapPill').addEventListener('click', () => { audio.play('click'); openMapPicker({ onChange: renderSelectors }); });
  $('#btnRoom').addEventListener('click', () => { audio.play('click'); openCustomRoom(); });
  initCs();
  $('#btnSettings').addEventListener('click', () => { audio.play('click'); openSettings(ctx); });
  $('#btnFullscreen').addEventListener('click', () => { audio.play('click'); toggleFullscreen(); });
  $('#btnLoadout').addEventListener('click', () => { audio.play('click'); openLoadout(ctx); });
  $('#btnWeapons').addEventListener('click', () => { audio.play('click'); openWeapons(ctx); });
  $('#btnCharacters').addEventListener('click', () => { audio.play('click'); openCharacters(ctx); });
  loadEmotes();
  loadRoyale(); // owned Royale heroes / emotes (Cheetah, new emotes)
  ctx.openRoyale = (tab) => openRoyale(ctx, playOnStage, tab);
  $('#btnRoyale').addEventListener('click', () => { audio.play('click'); ctx.openRoyale('character'); });
  $('#btnEvents').onclick = () => openEvents((em) => { playOnStage(em); }, (p) => { set('profile', p); ctx.scene?.setSkin(p.skin); });
  $('#btnBundle').addEventListener('click', () => { audio.play('click'); openWardrobe(ctx); });
  $('#btnPass').addEventListener('click', () => {
    audio.play('click');
    openPass({ scene: ctx.scene, skin: () => state.profile.skin, onProfile: (p) => { set('profile', p); } });
  });
  $('#btnEmotes').addEventListener('click', () => { // Emote screen: preview any emote and equip it on the wheel
    audio.play('click');
    openEmotePanel({
      scene: ctx.scene,
      play: (em) => playOnStage(em), // owned: plays for you and your party
      preview: (em) => { audio.play('emote'); ctx.scene?.playEmote(em, state.profile.username); }, // locked: only you see the preview
    });
  });
  $('#btnStart').addEventListener('click', async () => {
    const btn = $('#btnStart');
    if (btn.disabled) return;
    btn.disabled = true;
    await startSearch();
    renderSelectors();
  });

  subscribe('profile', () => { if (state.profile) { renderProfile(); renderParty(); } });
  subscribe('friends', renderFriendBadge);
  subscribe('party', onPartyChange);
  subscribe('queue', renderSelectors);
  subscribe('csMap', renderSelectors);
  subscribe('brMap', renderSelectors);
  subscribe('latency', renderNet);
  subscribe('connected', () => { renderNet(); renderSelectors(); });

  net.on(S2C.PARTY_INVITE, showInvite);
  net.on(S2C.LOBBY_EMOTE, ({ id, e }) => { // a party mate played an emote
    const em = emoteById(e);
    if (em && !$('#lobby').classList.contains('hidden')) { audio.play('emote'); ctx.scene?.playMateEmote(id, em); }
  });
  net.on(S2C.PARTY_INVITE_CANCEL, ({ inviteId }) => {
    $('#invites').querySelectorAll('.invite').forEach((n) => { if (n.dataset.id === inviteId) n.remove(); });
  });
}

/** Play an emote on your own soldier and tell your party mates so they see it on their stage too. */
function playOnStage(em) {
  audio.play('emote');
  ctx.scene?.playEmote(em, state.profile.username);
  if (state.party) net.emit(C2S.LOBBY_EMOTE, { e: em.id });
}

export function lobbyEmote() {
  openEmoteWheel((em) => playOnStage(em));
}

export function enterLobby() {
  $('#auth').classList.add('hidden');
  $('#lobby').classList.remove('hidden');
  const p = state.profile;
  ctx.scene?.setSkin(p.skin);
  ctx.scene?.setWeapon(p.weapon);
  ctx.scene?.setCharacter(p.character);
  lastGold = null;
  lastDiamonds = null;
  renderProfile();
  renderParty();
  renderFriendBadge();
  renderNet();
  renderSelectors();
  audio.startMusic();
}

export function leaveLobby() {
  $('#lobby').classList.add('hidden');
  $('#invites').replaceChildren();
  audio.stopMusic();
}

export { AVATARS };
