// Match panels: backpack, loot crate, pause menu, end screen.
import { el, clear } from '../ui.js';
import { WEAPONS, ITEMS, ATTACHMENTS, AMMO_TYPES } from '/shared/weapons.js';
import { describeEntry } from '/shared/game.js';

function shell(title, onClose, extraClass = '') {
  const body = el('div');
  const p = el('div', { class: `gpanel ${extraClass}` }, el('h3', {}, title, el('button', { type: 'button', class: 'x', onpointerdown: (e) => { e.preventDefault(); close(); } }, 'CLOSE')), body);
  function close() { p.remove(); onClose?.(); }
  return { p, body, close };
}

export function openBag(root, getYou, act) {
  const s = shell('BACKPACK', () => clearInterval(t));
  const draw = () => {
    const y = getYou(); if (!y) return;
    clear(s.body);
    s.body.append(el('div', { class: 'sec-t' }, 'WEAPONS'));
    y.inv.guns.forEach((g, i) => {
      if (!g) { s.body.append(el('div', { class: 'row' }, el('span', {}, `Slot ${i + 1}: empty`))); return; }
      const w = WEAPONS[g.id];
      const atts = Object.values(g.att ?? {});
      s.body.append(el('div', { class: 'row' }, el('span', {}, el('b', {}, w.title ?? w.name), el('small', {}, `  ${g.mag}/${(y.inv.ammo[w.ammo] ?? 0) >= 900 ? '∞' : (y.inv.ammo[w.ammo] ?? 0)}${atts.length ? ` · ${atts.map((a) => ATTACHMENTS[a]?.name).join(', ')}` : ''}`)),
        el('span', {}, el('button', { type: 'button', onpointerdown: () => act('switch', i) }, 'EQUIP'), el('button', { type: 'button', class: 'sec', onpointerdown: () => act('dropGun', i) }, 'DROP'))));
    });
    s.body.append(el('div', { class: 'row' }, el('span', {}, el('b', {}, WEAPONS[y.inv.melee]?.name ?? 'Melee'), el('small', {}, '  melee')), el('button', { type: 'button', onpointerdown: () => act('switch', 2) }, 'EQUIP')));
    s.body.append(el('div', { class: 'sec-t' }, 'GEAR'));
    s.body.append(el('div', { class: 'row' }, el('span', {}, `Armor: ${y.inv.armor ? `Lv.${y.inv.armor.lvl} (${y.inv.armor.hp})` : 'none'} · Helmet: ${y.inv.helmet ? `Lv.${y.inv.helmet}` : 'none'} · Backpack: ${y.inv.backpack ? `Lv.${y.inv.backpack}` : 'none'}`)));
    s.body.append(el('div', { class: 'sec-t' }, 'AMMO'));
    for (const [id, n] of Object.entries(y.inv.ammo)) if (n > 0 && n < 900) s.body.append(el('div', { class: 'row' }, el('span', {}, `${AMMO_TYPES[id]?.label ?? id}: `, el('b', {}, String(n))), el('button', { type: 'button', class: 'sec', onpointerdown: () => act('drop', { kind: 'ammo', id }) }, 'DROP')));
    s.body.append(el('div', { class: 'sec-t' }, 'ITEMS'));
    for (const [id, n] of Object.entries(y.inv.items)) {
      if (n <= 0) continue; const def = ITEMS[id];
      const use = def.kind === 'heal' || def.kind === 'boost'; const nade = def.kind === 'grenade';
      s.body.append(el('div', { class: 'row' }, el('span', {}, `${def.name} × `, el('b', {}, String(n))),
        el('span', {}, use ? el('button', { type: 'button', onpointerdown: () => act('use', id) }, 'USE') : null, nade ? el('button', { type: 'button', onpointerdown: () => { s.close(); act('throw', id); } }, 'THROW') : null,
          el('button', { type: 'button', class: 'sec', onpointerdown: () => act('drop', { kind: 'item', id }) }, 'DROP'))));
    }
    s.body.append(el('div', { class: 'sec-t' }, 'ATTACHMENTS'));
    if (!y.inv.atts.length) s.body.append(el('div', { class: 'row' }, el('span', {}, 'none')));
    y.inv.atts.forEach((a) => {
      const slot = ATTACHMENTS[a].slot;
      s.body.append(el('div', { class: 'row' }, el('span', {}, ATTACHMENTS[a].name, el('small', {}, `  (${slot})`)),
        el('span', {}, ...y.inv.guns.map((g, i) => g ? el('button', { type: 'button', onpointerdown: () => act('attach', { slot: i, att: a }) }, `→ G${i + 1}`) : null),
          el('button', { type: 'button', class: 'sec', onpointerdown: () => act('drop', { kind: 'attach', id: a }) }, 'DROP'))));
    });
    y.inv.guns.forEach((g, i) => { if (g) for (const [slot, a] of Object.entries(g.att ?? {})) s.body.append(el('div', { class: 'row' }, el('span', {}, `G${i + 1}: ${ATTACHMENTS[a]?.name}`), el('button', { type: 'button', class: 'sec', onpointerdown: () => act('detach', { slot: i, type: slot }) }, 'REMOVE'))); });
  };
  draw();
  const t = setInterval(draw, 700);
  root.append(s.p);
  return s;
}

export function openCrate(root, crate, act) {
  const s = shell(`${crate.name}'s LOOT BOX`, null);
  let cur = crate;
  const draw = () => {
    clear(s.body);
    if (!cur.entries.length) { s.body.append(el('div', { class: 'row' }, el('span', {}, 'Empty'))); return; }
    s.body.append(el('div', { class: 'row' }, el('span', {}, `${cur.entries.length} items`), el('button', { type: 'button', onpointerdown: () => act('takeAll', cur.id, (c) => { cur = c ?? { entries: [] }; draw(); }) }, 'TAKE ALL')));
    for (const e of cur.entries) {
      const extra = e.kind === 'weapon' && e.mag != null ? ` (${e.mag} rounds)` : '';
      s.body.append(el('div', { class: 'row' }, el('span', {}, el('b', {}, describeEntry(e)), el('small', {}, `  ×${e.count}${extra}`)),
        el('button', { type: 'button', onpointerdown: () => act('take', cur.id, (c) => { cur = c ?? { entries: [] }; draw(); }, e.k) }, 'TAKE')));
    }
  };
  draw();
  root.append(s.p);
  s.update = (c) => { cur = c; draw(); };
  return s;
}

export function openPause(root, { settings, onResume, onEditHud, onLeave, onOneTap, onSens }) {
  const s = shell('PAUSED', null);
  const one = el('input', { type: 'checkbox', checked: !!settings.oneTap, onchange: (e) => onOneTap(e.target.checked) });
  const sens = el('input', { type: 'range', min: 0.2, max: 3, step: 0.1, value: settings.sensitivity, oninput: (e) => onSens(Number(e.target.value)) });
  s.body.append(
    el('div', { class: 'row tog' }, el('span', {}, el('b', {}, 'One-Tap assist'), el('small', {}, '  Drag-headshot help for shotguns & semi-auto guns')), one),
    el('div', { class: 'row tog' }, el('span', {}, 'Camera sensitivity'), sens),
    el('div', { class: 'row' }, el('span', {}, 'Move / resize HUD buttons'), el('button', { type: 'button', onpointerdown: () => { s.close(); onEditHud(); } }, 'EDIT HUD')),
    el('div', { class: 'row' }, el('button', { type: 'button', onpointerdown: () => { s.close(); onResume(); } }, 'RESUME'), el('button', { type: 'button', class: 'sec', onpointerdown: () => { if (confirm('Leave the match? You will be eliminated.')) { s.close(); onLeave(); } } }, 'LEAVE MATCH')),
  );
  root.append(s.p);
  return s;
}

export function showEnd(root, r, { won, onLobby, onWatch, rankInfo }) {
  const top = r.top.map((t) => el('div', { class: t.me ? 'real' : '' }, `${t.r ? '★ ' : ''}${t.n} — ${t.k} kills`));
  const rk = rankInfo?.after;
  const rows = [
    el('h1', { class: won ? 'win' : 'lose' }, won ? 'BOOYAH!' : `#${r.placement} / ${r.teams}`),
    el('div', { class: won ? 'jai' : '' }, won ? '🇮🇳 JAY HIND! JAY BHARAT! 🇮🇳' : 'You were eliminated'),
    el('div', { class: 'grid' }, el('div', {}, el('b', {}, `#${r.placement}`), el('span', {}, 'Placement')), el('div', {}, el('b', {}, String(r.kills)), el('span', {}, 'Kills')), el('div', {}, el('b', {}, String(r.damage)), el('span', {}, 'Damage')), el('div', {}, el('b', {}, `${Math.floor(r.survived / 60)}:${String(r.survived % 60).padStart(2, '0')}`), el('span', {}, 'Survived'))),
    el('div', { class: 'rw' }, el('span', {}, `🪙 +${r.rewards.gold}`), r.rewards.diamonds ? el('span', { class: 'dia' }, `💎 +${r.rewards.diamonds.toLocaleString()}`) : null, el('span', {}, `⭐ +${r.rewards.xp} XP`), el('span', {}, `🏅 ${r.rewards.rp >= 0 ? '+' : ''}${r.rewards.rp} RP`)),
    r.rewards.booyahBonus ? el('div', { class: 'rw' }, el('span', { class: 'dia' }, `🔥 BOOYAH BONUS +${r.rewards.booyahBonus.toLocaleString()} 💎 (included above)`)) : null,
    rk ? el('div', { class: 'rank' }, el('b', { style: { color: rk.color } }, rk.name), rankInfo.before.name !== rk.name ? el('div', {}, `RANK UP! ${rankInfo.before.name} → ${rk.name}`) : null, el('div', { class: 'rankbar' }, el('i', { style: { width: `${Math.round(rk.progress * 100)}%` } }))) : null,
    el('div', { class: 'top' }, el('b', {}, 'TOP KILLERS'), ...top),
    el('div', {}, el('button', { type: 'button', onclick: onLobby }, 'BACK TO LOBBY'), onWatch ? el('button', { type: 'button', class: 'sec', onclick: () => { wrap.remove(); onWatch(); } }, 'WATCH') : null),
  ].filter(Boolean);
  const wrap = el('div', { class: 'endscreen' }, el('div', { class: 'card' }, ...rows));
  root.append(wrap);
  if (won) { // shout it out loud
    try {
      const u = new SpeechSynthesisUtterance('Booyah! Jai Hind! Jai Bharat!');
      u.lang = 'hi-IN'; u.rate = 0.95; u.pitch = 1.1;
      window.speechSynthesis.cancel(); window.speechSynthesis.speak(u);
    } catch { /* speech is optional */ }
  }
  return wrap;
}

/** Clash Squad result: VICTORY for the winning side, DEFEAT for the other, with a button back to the main menu. */
export function showCsEnd(root, r, { onLobby }) {
  const c = r.cs;
  const won = r.won; const draw = c.draw;
  const top = r.top.map((t) => el('div', { class: t.me ? 'real' : '' }, `${t.tm ? '🟢' : '🔴'} ${t.r ? '★ ' : ''}${t.n} — ${t.k} kills`));
  const rw = r.rewards;
  const rows = [
    el('h1', { class: draw ? '' : won ? 'win' : 'lose' }, draw ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT'),
    el('div', { class: won ? 'jai' : '' }, c.forfeit ? (won ? 'Your opponent left the match' : 'You left the match') : `Final score  ${c.score[0]} - ${c.score[1]}`),
    el('div', { class: 'grid' },
      el('div', {}, el('b', {}, `${c.score[0]} - ${c.score[1]}`), el('span', {}, 'Rounds')),
      el('div', {}, el('b', {}, String(r.kills)), el('span', {}, 'Kills')),
      el('div', {}, el('b', {}, String(r.damage)), el('span', {}, 'Damage'))),
    c.custom && !rw.diamonds ? el('div', { class: 'muted' }, 'Custom room match') : el('div', { class: 'rw' },
      rw.gold ? el('span', {}, `🪙 +${rw.gold}`) : null,
      rw.diamonds ? el('span', { class: 'dia' }, `💎 +${rw.diamonds.toLocaleString()}`) : null,
      rw.xp ? el('span', {}, `⭐ +${rw.xp} XP`) : null,
      rw.rp ? el('span', {}, `🏅 +${rw.rp} RP`) : null),
    el('div', { class: 'top' }, el('b', {}, 'SCOREBOARD'), ...top),
    el('div', {}, el('button', { type: 'button', onclick: onLobby }, 'BACK TO MENU')),
  ].filter(Boolean);
  const wrap = el('div', { class: 'endscreen cs-end' }, el('div', { class: 'card' }, ...rows));
  root.append(wrap);
  return wrap;
}
