// Circular emote picker, used in the lobby (tap your soldier) and in the match (emote button).
import { el } from '../ui.js';
import { wheelEmotes } from '../emoteSlots.js';

export function openEmoteWheel(onPick) {
  document.querySelector('.wheel')?.remove();
  const ring = el('div', { class: 'ring' });
  const wheel = el('div', { class: 'wheel', onpointerdown: (e) => { if (e.target === wheel) wheel.remove(); } }, ring);
  const list = wheelEmotes(); // the emotes you equipped in the Emote screen (or everything you own, if you never equipped)
  const n = list.length; const R = 92;
  if (n > 8) { // too many for one circle: scrolling grid
    const pick = (em) => (e) => { e.preventDefault(); e.stopPropagation(); wheel.remove(); onPick(em); };
    const grid = el('div', { class: 'egrid' }, ...list.map((em) => {
      const b = el('button', { type: 'button', class: 'eopt' }, el('span', {}, em.glyph), em.label);
      b.addEventListener('pointerdown', pick(em));
      return b;
    }));
    const box = el('div', { class: 'ebox' }, grid, el('button', { type: 'button', class: 'eclose', onpointerdown: (e) => { e.preventDefault(); wheel.remove(); } }, 'CLOSE'));
    wheel.replaceChildren(box);
    document.body.append(wheel);
    return wheel;
  }
  list.forEach((em, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const b = el('button', { type: 'button', class: 'opt', style: { left: `${130 + Math.cos(a) * R}px`, top: `${130 + Math.sin(a) * R}px` } }, el('span', {}, em.glyph), em.label);
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); wheel.remove(); onPick(em); });
    ring.append(b);
  });
  ring.append(el('button', { type: 'button', class: 'ctr', onpointerdown: (e) => { e.preventDefault(); wheel.remove(); } }, 'CLOSE'));
  document.body.append(wheel);
  return wheel;
}
