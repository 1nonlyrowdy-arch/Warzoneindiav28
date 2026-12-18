// Small DOM helpers. All text is inserted with textContent / text nodes, never innerHTML,
// so usernames and other user-supplied strings can never inject markup.
import { AVATARS, RARITY_COLORS } from '/shared/config.js';
import { audio } from './audio.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'text') node.textContent = v;
    else if (k in node && !k.includes('-')) node[k] = v;
    else node.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

export const fmt = (n) => Number(n).toLocaleString('en-IN');
export const mmss = (sec) => `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;

// ---------- toasts ----------
export function toast(message, kind = 'info', ms = 2800) {
  const root = $('#toasts');
  if (!root) return;
  const t = el('div', { class: `toast ${kind}`, role: 'status' }, message);
  root.append(t);
  if (kind === 'error') audio.play('error'); else if (kind === 'success') audio.play('confirm'); else audio.play('notify');
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
  while (root.children.length > 4) root.firstChild.remove();
}

// ---------- modals ----------
const modalStack = [];

export function openModal({ title, className = '', onClose } = {}) {
  const body = el('div', { class: 'modal-body' });
  const closeBtn = el('button', { class: 'icon-btn small', type: 'button', 'aria-label': 'Close' }, '✕');
  const modal = el('div', { class: `modal ${className}`, role: 'dialog', 'aria-modal': 'true' },
    el('header', { class: 'modal-head' }, el('h2', {}, title), closeBtn),
    body);
  const backdrop = el('div', { class: 'modal-backdrop' }, modal);
  const handle = {
    root: modal,
    body,
    setTitle(t) { $('h2', modal).textContent = t; },
    close() {
      const i = modalStack.indexOf(handle);
      if (i >= 0) modalStack.splice(i, 1);
      backdrop.classList.add('out');
      setTimeout(() => backdrop.remove(), 160);
      onClose?.();
    },
  };
  closeBtn.addEventListener('click', () => { audio.play('click'); handle.close(); });
  backdrop.addEventListener('pointerdown', (e) => { if (e.target === backdrop) handle.close(); });
  $('#modal-root').append(backdrop);
  modalStack.push(handle);
  audio.play('open');
  return handle;
}

export function closeAllModals() {
  [...modalStack].forEach((m) => m.close());
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && modalStack.length) modalStack[modalStack.length - 1].close();
});

export function confirmBox(message, confirmLabel = 'Confirm') {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    const m = openModal({ title: 'Confirm', className: 'small', onClose: () => finish(false) });
    m.body.append(
      el('p', { class: 'confirm-text' }, message),
      el('div', { class: 'row end' },
        el('button', { class: 'btn ghost', type: 'button', onclick: () => { m.close(); } }, 'Cancel'),
        el('button', { class: 'btn primary', type: 'button', onclick: () => { finish(true); m.close(); } }, confirmLabel)),
    );
  });
}

// ---------- avatar ----------
const AVATAR_MAP = new Map(AVATARS.map((a) => [a.id, a]));
export function avatarEl(id, size = 44) {
  const a = AVATAR_MAP.get(id) ?? AVATARS[0];
  return el('div', {
    class: 'avatar',
    style: { width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.55)}px`, background: `linear-gradient(145deg, ${a.colors[0]}, ${a.colors[1]})` },
    'aria-hidden': 'true',
  }, a.glyph);
}

export const rarityColor = (r) => RARITY_COLORS[r] ?? RARITY_COLORS.common;

/** ratio is 0..1 (bar fill); text is the number shown at the right. */
export function statBar(label, ratio, text) {
  const pct = Math.max(3, Math.min(100, ratio * 100));
  return el('div', { class: 'stat' },
    el('span', { class: 'stat-l' }, label),
    el('span', { class: 'stat-bar' }, el('i', { style: { width: `${pct}%` } })),
    el('span', { class: 'stat-v' }, String(text)));
}

export function priceTag(price) {
  if (!price) return el('span', { class: 'price free' }, 'STARTER');
  if (price.gold) return el('span', { class: 'price gold' }, '🪙 ', fmt(price.gold));
  return el('span', { class: 'price diamond' }, '💎 ', fmt(price.diamonds));
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = el('textarea', { value: text, style: { position: 'fixed', opacity: '0' } });
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* ignore */ }
    ta.remove();
    return ok;
  }
}

export function toggleFullscreen() {
  const d = document;
  if (d.fullscreenElement || d.webkitFullscreenElement) {
    (d.exitFullscreen || d.webkitExitFullscreen)?.call(d);
    return;
  }
  const root = d.documentElement;
  const p = (root.requestFullscreen || root.webkitRequestFullscreen)?.call(root);
  p?.then?.(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
}
