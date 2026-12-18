// Emote screen: all emotes (owned and locked), 8 equip slots for the emote wheel, tap an emote to preview it on your soldier.
import { el } from './ui.js';
import { catalog, isOwned, loadSlots, saveSlots, SLOT_COUNT } from './emoteSlots.js';
import { emoteById } from '/shared/royale.js';

const HOW = (em) => (em.pass ? 'Elite Pass (Tier 10)' : em.id === 'lvl100' ? 'Level 100' : 'Events / Royale se milta hai');

export function openEmotePanel({ play, preview, scene }) {
  document.querySelector('.emp')?.remove();
  const box = el('div', { class: 'emp' });
  document.body.append(box);
  let slots = loadSlots() ?? Array(SLOT_COUNT).fill(null);
  if (!loadSlots()) { // first time: start with the first 8 owned emotes so the wheel looks the same as before
    catalog().filter(isOwned).slice(0, SLOT_COUNT).forEach((em, i) => { slots[i] = em.id; });
  }
  let sel = null; let msg = '';
  const portrait = window.innerWidth < window.innerHeight;
  scene?.setViewShift(portrait ? 0 : (Math.min(560, window.innerWidth * 0.62) + 8) / 2 / window.innerWidth, portrait ? 0.2 : 0);
  document.body.classList.add('focus-stage');
  const close = () => { scene?.setViewShift(0, 0); document.body.classList.remove('focus-stage'); box.remove(); };
  const persist = () => saveSlots(slots);

  const equipTo = (i) => { // put the selected emote in slot i (an emote can only sit in one slot)
    if (!sel || !isOwned(sel)) return;
    slots = slots.map((id) => (id === sel.id ? null : id));
    slots[i] = sel.id; persist();
    msg = `✅ ${sel.label} slot ${i + 1} mein lag gaya`;
    draw();
  };
  const equipFirstFree = () => {
    if (!sel || !isOwned(sel)) return;
    if (slots.includes(sel.id)) { msg = 'Ye pehle se laga hua hai'; draw(); return; }
    const i = slots.indexOf(null);
    if (i < 0) { msg = 'Sab 8 slot bhare hain — jis slot mein lagana hai use dabao'; draw(); return; }
    equipTo(i);
  };
  const unequip = () => { slots = slots.map((id) => (sel && id === sel.id ? null : id)); persist(); msg = `${sel.label} hata diya`; draw(); };

  const choose = (em) => { sel = em; msg = ''; if (isOwned(em)) play(em); else preview(em); draw(); };

  function draw() {
    const equipped = sel && slots.includes(sel.id);
    const owned = sel && isOwned(sel);
    box.replaceChildren(el('div', { class: 'emp-panel' },
      el('div', { class: 'emp-head' }, el('b', {}, '🕺 EMOTES'), el('button', { type: 'button', class: 'emp-x', onclick: close }, '✕')),
      el('p', { class: 'emp-sub' }, 'Wheel ke 8 slot — emote chuno, phir EQUIP dabao ya kisi slot par tap karo'),
      el('div', { class: 'emp-slots' }, ...slots.map((id, i) => {
        const em = id ? emoteById(id) : null;
        return el('button', { type: 'button', class: `emp-slot${em ? ' full' : ''}${sel && owned ? ' target' : ''}`, onclick: () => (sel && owned ? equipTo(i) : em && choose(em)) },
          el('i', {}, String(i + 1)), em ? el('span', {}, em.glyph) : el('span', {}, '＋'), em ? el('small', {}, em.label) : null);
      })),
      msg ? el('p', { class: 'emp-msg' }, msg) : null,
      sel ? el('div', { class: 'emp-bar' },
        el('b', {}, `${sel.glyph} ${sel.label}`),
        el('button', { type: 'button', onclick: () => (owned ? play(sel) : preview(sel)) }, '▶ Dekho'),
        owned ? (equipped ? el('button', { type: 'button', class: 'off', onclick: unequip }, 'Hatao') : el('button', { type: 'button', class: 'go', onclick: equipFirstFree }, 'EQUIP'))
          : el('small', {}, `🔒 ${HOW(sel)}`)) : el('p', { class: 'emp-sub' }, 'Kisi emote par tap karo — wo aapke soldier par chalega'),
      el('div', { class: 'emp-grid' }, ...catalog().map((em) => {
        const has = isOwned(em);
        return el('button', { type: 'button', class: `emp-card${has ? '' : ' lock'}${sel?.id === em.id ? ' on' : ''}${slots.includes(em.id) ? ' eq' : ''}`, onclick: () => choose(em) },
          el('span', {}, em.glyph), el('small', {}, em.label), !has ? el('i', {}, '🔒') : slots.includes(em.id) ? el('i', {}, '✅') : null);
      })),
    ));
  }
  draw();
}
