// In-match HUD (DOM). Every block has data-hud and can be repositioned in layout-edit mode.
import { el, clear, mmss } from '../ui.js';
import { WEAPONS, ITEMS } from '/shared/weapons.js';
import { CHARACTERS, EMOTES } from '/shared/config.js';

const LS = 'wz_hud_layout_v2';
// default positions: % of viewport width / height (top-left corner of each block)
export const DEFAULTS = {
  stats: [7, 0.5], zone: [38, 0.5], minimap: [90.5, 0.5], feed: [4.7, 27], team: [4.3, 5.5], vitals: [37, 90], weapon: [38, 68], slots: [37, 79],
  joy: [11.4, 60], fire: [77, 60], aim: [86.8, 46.5], jump: [88.7, 63], crouch: [81.9, 82.8], prone: [88.7, 82.8], reload: [73.2, 82.8], gloo: [62.7, 57],
  skill: [70, 49], heal: [5, 57], nade: [60.7, 82.8], emote: [77, 7], run: [26, 66], prompt: [42, 40], menu: [80.5, 0.5], net: [90, 96], inv: [5.8, 82.8], dive: [76, 44], nearby: [66, 28],
};

function loadLayout() { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch { return {}; } }
function saveLayout(l) { try { localStorage.setItem(LS, JSON.stringify(l)); } catch { /* storage unavailable */ } }

export function createHud(root, { onAction, character }) {
  const ch = CHARACTERS.find((c) => c.id === character) ?? CHARACTERS[0];
  const hud = el('div', { id: 'hud' });
  const refs = {};
  const block = (id, node, extra = {}) => { node.dataset.hud = id; Object.assign(node, extra); hud.append(node); refs[id] = node; return node; };
  const btn = (id, ic, label, cls = '') => {
    const b = el('button', { type: 'button', class: `hb ${cls}`, 'aria-label': label }, el('span', { class: 'ic' }, ic), label ? el('small', {}, label) : null, el('span', { class: 'cd' }));
    const wrap = el('div', {}, b); block(id, wrap); refs[`${id}Btn`] = b; return b;
  };

  // --- information blocks ---
  const aliveV = el('b', {}, '50'); const killsV = el('b', {}, '0'); const teamsV = el('b', {}, '');
  block('stats', el('div', {}, el('span', { class: 'panel' }, '👥', aliveV), ' ', el('span', { class: 'panel' }, '☠', killsV), ' ', teamsV.parentNode ? '' : ''));
  const zt = el('div', { class: 'zt' }, '--:--'); const zs = el('div', { class: 'zs' }, 'Safe zone');
  block('zone', el('div', {}, el('div', { class: 'panel' }, zt, zs)));
  const mm = el('canvas', { width: 236, height: 236 });
  block('minimap', el('div', {}, mm));
  const feed = block('feed', el('div'));
  const team = block('team', el('div'));
  const hpBar = el('div', { class: 'bar' }, el('i'), el('span')); const shBar = el('div', { class: 'bar shield' }, el('i'), el('span')); const arBar = el('div', { class: 'bar armor' }, el('i'), el('span'));
  block('vitals', el('div', {}, shBar, arBar, hpBar));
  const wName = el('div', { class: 'wn' }); const wAmmo = el('div', { class: 'am' });
  block('weapon', el('div', { class: 'panel' }, wName, wAmmo));
  const slotBtns = [0, 1, 2].map((i) => el('button', { type: 'button', class: 'slot', onpointerdown: (e) => { e.preventDefault(); onAction('switch', i); } }));
  block('slots', el('div', {}, ...slotBtns));
  block('net', el('div', { class: 'panel' }, 'ping --'));
  const prompt = block('prompt', el('div'));
  const nearby = block('nearby', el('div', { class: 'tiles' }));

  // --- action buttons ---
  const hold = (b, name) => {
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture?.(e.pointerId); onAction(name, true); b.classList.add('on'); });
    const up = (e) => { e.preventDefault(); onAction(name, false); b.classList.remove('on'); };
    b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  };
  const tap = (b, name, arg) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); onAction(name, arg); });

  const fire = btn('fire', '🔥', 'FIRE', 'big'); hold(fire, 'fire');
  const aim = btn('aim', '◎', 'AIM'); tap(aim, 'aimToggle');
  const jump = btn('jump', '⤒', 'JUMP'); tap(jump, 'jump');
  const crouch = btn('crouch', '🧎', 'CROUCH'); tap(crouch, 'crouch');
  const prone = btn('prone', '🛌', 'PRONE'); tap(prone, 'prone');
  const reload = btn('reload', '⟳', 'RELOAD'); tap(reload, 'reload');
  const gloo = btn('gloo', '🧱', 'GLOO'); tap(gloo, 'gloo');
  const skill = btn('skill', ch.id === 'wukong' ? '🌿' : ch.id === 'cheetah' ? '⚡' : '🛡', ch.skillName.split(' ')[0].toUpperCase()); tap(skill, 'skill');
  const heal = btn('heal', '✚', 'HEAL'); tap(heal, 'heal');
  const nade = btn('nade', '💣', 'GRENADE'); tap(nade, 'nade');
  const emote = btn('emote', '😂', ''); tap(emote, 'emote');
  const inv = btn('inv', '🎒', 'BAG'); tap(inv, 'bag');
  const run = btn('run', '🏃', 'RUN'); tap(run, 'run');
  const dive = btn('dive', '⏬', 'DIVE'); hold(dive, 'dive');
  const menu = btn('menu', '☰', ''); tap(menu, 'menu');

  // joystick
  const knob = el('i'); const joy = el('div', { class: 'joy' }, knob);
  block('joy', el('div', {}, joy));

  // --- overlays (not movable) ---
  const lookPad = el('div', { id: 'lookPad' });
  const xhair = el('div', { class: 'xhair' }, el('i'));
  const hitmark = el('div', { class: 'hitmark' });
  const vig = el('div', { class: 'vignette' });
  const ddir = el('div', { class: 'dmgdir' }, el('i'));
  const banner = el('div', { class: 'gbanner' });
  const scope = el('div', { class: 'scope-ov' });
  const useBarFill = el('i'); const useLabel = el('div'); const useBar = el('div', { class: 'usebar' }, useLabel, el('div', { class: 'bar' }, useBarFill));
  const editBar = el('div', { id: 'hudEditBar' });
  root.append(lookPad, scope, hud, xhair, hitmark, vig, ddir, banner, useBar, editBar);

  // ---------------- layout ----------------
  let layout = loadLayout();
  let scale = 1; let opacity = 1;
  const place = (id, node) => {
    const p = layout[id] ?? DEFAULTS[id] ?? [50, 50];
    node.style.left = `${p[0]}%`; node.style.top = `${p[1]}%`;
  };
  let sizes = {}; try { sizes = JSON.parse(localStorage.getItem('wz_hudsizes')) || {}; } catch {}
  const applySizes = () => { for (const [id, n] of Object.entries(refs)) if (n.dataset?.hud) { if (sizes[id]) n.style.setProperty('--hs', sizes[id]); else n.style.removeProperty('--hs'); } };
  const applyLayout = () => { applySizes(); for (const [id, node] of Object.entries(refs)) if (node.dataset?.hud) place(id, node); hud.style.setProperty('--hs', scale); hud.style.setProperty('--ho', opacity); };
  const clampAll = () => {
    for (const [id, node] of Object.entries(refs)) {
      if (!node.dataset?.hud) continue;
      const r = node.getBoundingClientRect();
      if (r.right > innerWidth + 2 || r.bottom > innerHeight + 2) {
        const p = layout[id] ?? DEFAULTS[id];
        layout[id] = [Math.min(p[0], ((innerWidth - r.width) / innerWidth) * 100), Math.min(p[1], ((innerHeight - r.height) / innerHeight) * 100)];
        place(id, node);
      }
    }
  };
  let editing = false; let snapshot = null; let curMode = 'plane';
  const dragHandlers = new Map();
  function startEdit(settings, onSave, onCancel) {
    if (editing) return;
    editing = true; snapshot = JSON.stringify(layout);
    for (const n of Object.values(refs)) if (n.dataset?.hud) n.style.display = ''; hud.classList.add('editing'); document.body.classList.add('hud-editing');
    const sc = el('input', { type: 'range', min: 0.7, max: 1.6, step: 0.05, value: scale });
    const op = el('input', { type: 'range', min: 0.3, max: 1, step: 0.05, value: opacity });
    let sel = null; const before = JSON.stringify(sizes); const selName = el('b', {}, 'Pehle button chuno');
    sc.min = 0.5; sc.max = 2; sc.disabled = true;
    sc.oninput = () => { if (!sel) return; sizes[sel] = Number(sc.value); refs[sel].style.setProperty('--hs', sc.value); };
    op.oninput = () => { opacity = Number(op.value); hud.style.setProperty('--ho', opacity); };
    clear(editBar).append(
      el('b', {}, 'EDIT HUD — drag any item'),
      selName, el('label', {}, 'Size', sc), el('label', {}, 'Opacity', op),
      el('button', { type: 'button', onclick: () => { layout = {}; sizes = {}; applyLayout(); } }, 'RESET'),
      el('button', { type: 'button', class: 'sec', onclick: () => { layout = JSON.parse(snapshot); sizes = JSON.parse(before); scale = settings.hudScale ?? 1; opacity = settings.hudOpacity ?? 1; applyLayout(); stopEdit(); onCancel?.(); } }, 'CANCEL'),
      el('button', { type: 'button', onclick: () => { saveLayout(layout); try { localStorage.setItem('wz_hudsizes', JSON.stringify(sizes)); } catch {} stopEdit(); onSave({ hudScale: scale, hudOpacity: opacity }); } }, 'SAVE'),
    );
    editBar.classList.add('on');
    for (const [id, node] of Object.entries(refs)) {
      if (!node.dataset?.hud) continue;
      let sx = 0; let sy = 0; let ox = 0; let oy = 0; let drag = false;
      const down = (e) => { sel = id; sc.disabled = false; sc.value = sizes[id] ?? scale; selName.textContent = id.toUpperCase(); drag = true; node.setPointerCapture(e.pointerId); sx = e.clientX; sy = e.clientY; const p = layout[id] ?? DEFAULTS[id]; ox = p[0]; oy = p[1]; e.preventDefault(); };
      const move = (e) => { if (!drag) return; layout[id] = [ox + ((e.clientX - sx) / innerWidth) * 100, oy + ((e.clientY - sy) / innerHeight) * 100]; place(id, node); };
      const up = () => { drag = false; clampAll(); };
      node.addEventListener('pointerdown', down); node.addEventListener('pointermove', move); node.addEventListener('pointerup', up); node.addEventListener('pointercancel', up);
      dragHandlers.set(node, [down, move, up]);
    }
  }
  function stopEdit() {
    editing = false; api.setMode(curMode); hud.classList.remove('editing'); document.body.classList.remove('hud-editing'); editBar.classList.remove('on');
    for (const [node, [d, m, u]] of dragHandlers) { node.removeEventListener('pointerdown', d); node.removeEventListener('pointermove', m); node.removeEventListener('pointerup', u); node.removeEventListener('pointercancel', u); }
    dragHandlers.clear();
  }

  // ---------------- live updates ----------------
  const api = {
    root, lookPad, joy, knob, minimap: mm, refs, hud, fireBtn: fire,
    get editing() { return editing; },
    setScaleOpacity(s, o) { scale = s; opacity = o; applyLayout(); },
    applyLayout, startEdit,
    setStats({ p, tm, hu }, kills) { aliveV.textContent = String(p); killsV.textContent = String(kills); void tm; void hu; },
    setZone(text, sub, danger) { zt.textContent = text; zs.textContent = sub; refs.zone.classList.toggle('danger', !!danger); },
    setNet(ms) { refs.net.firstChild.textContent = ms == null ? 'ping --' : `ping ${ms} ms`; },
    setYou(y, held) {
      const set = (bar, v, max, txt) => { bar.firstChild.style.width = `${Math.max(0, Math.min(100, (v / max) * 100))}%`; bar.lastChild.textContent = txt; };
      set(hpBar, y.hp, 100, `${y.hp}`); hpBar.classList.toggle('low', y.hp < 30);
      shBar.style.display = y.shield > 0 ? '' : 'none'; set(shBar, y.shield, 100, `Shield ${y.shield}`);
      arBar.style.display = y.inv.armor ? '' : 'none'; if (y.inv.armor) set(arBar, y.inv.armor.hp, ITEMS[`vest_${y.inv.armor.lvl}`]?.armor ?? 100, `Armor Lv.${y.inv.armor.lvl}`);
      const g = y.inv.guns;
      slotBtns.forEach((b, i) => {
        const gun = i < 2 ? g[i] : null;
        b.textContent = i === 2 ? (WEAPONS[y.inv.melee]?.name ?? 'Melee') : (gun ? WEAPONS[gun.id].name : '—');
        b.classList.toggle('on', y.inv.active === i);
      });
      const gun = held;
      if (gun) {
        wName.textContent = WEAPONS[gun.id].name;
        wAmmo.replaceChildren(String(gun.mag), el('small', {}, ` / ${(y.inv.ammo[WEAPONS[gun.id].ammo] ?? 0) >= 900 ? '∞' : (y.inv.ammo[WEAPONS[gun.id].ammo] ?? 0)}`));
      } else { wName.textContent = WEAPONS[y.inv.melee]?.name ?? 'Melee'; wAmmo.textContent = '—'; }
      const heals = (y.inv.items.medkit ?? 0) + (y.inv.items.bandage ?? 0) + (y.inv.items.energy_drink ?? 0);
      heal.querySelector('small').textContent = `HEAL ${heals}`; heal.classList.toggle('dis', heals === 0);
      nade.querySelector('small').textContent = `NADE ${(y.inv.items.frag_grenade ?? 0) + (y.inv.items.smoke_grenade ?? 0)}`;
      reload.classList.toggle('on', !!y.reloading);
      const s = y.skill; const frac = s.on > 0 ? 0 : (s.cd > 0 ? Math.min(100, (s.cd / s.cool) * 100) : 0);
      skill.querySelector('.cd').style.setProperty('--p', `${frac}%`);
      skill.classList.toggle('on', s.on > 0);
      skill.querySelector('small').textContent = s.on > 0 ? `${Math.ceil(s.on)}s` : (s.cd > 0 ? `${Math.ceil(s.cd)}s` : ch.skillName.split(' ')[0].toUpperCase());
    },
    setTeam(list) {
      clear(team);
      for (const m of list) team.append(el('div', { class: `m ${m.down ? 'down' : ''} ${m.dead ? 'dead' : ''}` }, `${m.name}${m.down ? ' (DOWN)' : m.dead ? ' ✖' : ''}`, el('div', { class: 'bar' }, el('i', { style: { width: `${Math.max(0, m.hp)}%` } }))));
    },
    kill(k, myIndex) {
      const line = el('div', { class: 'k' });
      const who = (name, real, me) => el('span', { class: me ? 'me' : real ? 'real' : 'bot' }, `${real ? '★ ' : ''}${name}`);
      if (k.k >= 0) line.append(who(k.kn, k.kr, k.k === myIndex), el('span', { class: 'w' }, `${k.wLabel}${k.h ? ' ⌖' : ''}`));
      else line.append(el('span', { class: 'w' }, k.wn === 'zone' ? 'Zone' : 'Fall'), el('span', { class: 'w' }, '→'));
      line.append(who(k.vn, k.vr, k.v === myIndex));
      feed.prepend(line);
      while (feed.children.length > 5) feed.lastChild.remove();
      setTimeout(() => line.remove(), 7000);
    },
    setNearby(list, onPick) {
      const key = list.map((x) => `${x.kind}${x.id}:${x.count}`).join('|');
      if (nearby._key === key) return; nearby._key = key;
      clear(nearby);
      for (const x of list) {
        const t = el('button', { type: 'button', class: 'tile', style: { borderColor: x.color } }, el('i', { style: { background: x.color } }), el('b', {}, x.name), x.count > 1 ? el('small', {}, `×${x.count}`) : null);
        t.addEventListener('pointerdown', (e) => { e.preventDefault(); onPick(x); });
        nearby.append(t);
      }
    },
    setPrompt(p) {
      clear(prompt);
      if (!p) return;
      const b = el('button', { type: 'button', class: 'hb' }, p.text);
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); onAction(p.action, p.arg); });
      prompt.append(b);
    },
    banner(text, ms = 2600) { banner.textContent = text; banner.classList.add('on'); clearTimeout(banner._t); banner._t = setTimeout(() => banner.classList.remove('on'), ms); },
    hit(head, killed) { hitmark.className = 'hitmark'; void hitmark.offsetWidth; hitmark.className = `hitmark on ${head || killed ? 'head' : ''}`; },
    damage(angleRad, zone) {
      vig.classList.toggle('zone', !!zone); vig.style.opacity = '1'; setTimeout(() => { vig.style.opacity = '0'; }, 250);
      if (angleRad != null) { const i = ddir.firstChild; i.style.transform = `rotate(${angleRad}rad)`; i.classList.remove('on'); void i.offsetWidth; i.classList.add('on'); }
    },
    using(id, dur) {
      if (!id) { useBar.classList.remove('on'); return; }
      useLabel.textContent = id === 'revive' ? 'Reviving…' : `Using ${ITEMS[id]?.name ?? id}`;
      useBar.classList.add('on'); useBarFill.style.transition = 'none'; useBarFill.style.width = '0%'; void useBarFill.offsetWidth;
      useBarFill.style.transition = `width ${dur}s linear`; useBarFill.style.width = '100%';
    },
    setScope(on) { scope.classList.toggle('on', on); },
    setGlooArmed(on) {
      gloo.classList.toggle('armed', !!on); fire.classList.toggle('gloo', !!on);
      const ic = fire.querySelector('.ic'); const lb = fire.querySelector('small');
      if (ic) ic.textContent = on ? '🧱' : '🔥'; if (lb) lb.textContent = on ? 'PLACE' : 'FIRE';
    },
    setAim(on) { aim.classList.toggle('on', on); },
    setRun(on) { run.classList.toggle('on', !!on); },
    setPose(p) { crouch.classList.toggle('on', p === 1); prone.classList.toggle('on', p === 2); },
    setMode(mode) { // plane | air | ground | down
      curMode = mode;
      const show = (ids, on) => ids.forEach((id) => { refs[id].style.display = on ? '' : 'none'; });
      show(['fire', 'aim', 'crouch', 'prone', 'reload', 'gloo', 'skill', 'heal', 'nade', 'emote', 'inv', 'slots', 'weapon', 'nearby', 'run'], mode === 'ground');
      show(['joy'], mode === 'ground' || mode === 'air');
      show(['dive'], mode === 'air');
      show(['vitals', 'team'], mode !== 'plane');
      xhair.style.display = mode === 'ground' ? '' : 'none';
      const jb = jump.querySelector('small'); const ji = jump.querySelector('.ic');
      refs.jump.style.display = mode === 'plane' || mode === 'air' || mode === 'ground' ? '' : 'none';
      if (mode === 'plane') { jb.textContent = 'JUMP!'; ji.textContent = '🪂'; jump.classList.add('big'); }
      else if (mode === 'air') { jb.textContent = 'CHUTE'; ji.textContent = '🪂'; jump.classList.remove('big'); }
      else { jb.textContent = 'JUMP'; ji.textContent = '⤒'; jump.classList.remove('big'); }
      if (mode === 'down') show(['fire', 'aim', 'crouch', 'prone', 'reload', 'gloo', 'skill', 'heal', 'nade', 'emote', 'inv', 'jump', 'dive', 'nearby', 'run'], false);
    },
    emoteGlyph(g) { emote.querySelector('.ic').textContent = g; },
    setSettings(s) { void s; },
    destroy() { stopEdit(); for (const n of [lookPad, scope, hud, xhair, hitmark, vig, ddir, banner, useBar, editBar]) n.remove(); },
    mmmax: 0,
  };
  applyLayout();
  api.emoteGlyph(EMOTES[0].glyph);
  api.setMode('plane');
  window.addEventListener('resize', () => { if (!editing) clampAll(); });
  void mmss;
  return api;
}
