// Body animation for unlockable emotes (match + lobby).
import { parsePassEmote, themeOf } from './pass.js';

export function posePremium(r, id, k, baseY) {
  const s = Math.sin, a = Math.abs;
  if (id === 'dance') { r.position.y = baseY + a(s(k * 6)) * 0.15; r.rotation.z = s(k * 6) * 0.25; r.rotation.y += s(k * 3) * 0.6; }
  else if (id === 'pushup') { r.rotation.x = 1.35 + s(k * 5) * 0.12; r.position.y = baseY + 0.12 + s(k * 5) * 0.1; }
  else if (id === 'backflip') { const t = (k % 1.2) / 1.2, g = -t * Math.PI * 2; r.rotation.x = g; r.position.y = baseY + s(t * Math.PI) * 1.2 + 0.9 * (1 - Math.cos(g)); r.position.z = -0.9 * s(g); }
  else if (id === 'freestyle') { r.rotation.y += k * 5; r.position.y = baseY + a(s(k * 8)) * 0.3; r.rotation.z = s(k * 4) * 0.35; }
  else if (id === 'lvl100') { const j = a(s(k * 3)); r.position.y = baseY + j * 0.5; r.rotation.y += k * 2.2; r.rotation.x = -0.15 * j; r.rotation.z = s(k * 6) * 0.08; }
  // ---- Emotes Royale ----
  else if (id === 'r_namaste') { const b = k < 0.8 ? k / 0.8 : k > 3.2 ? Math.max(0, (4 - k) / 0.8) : 1; r.rotation.x = 0.5 * b; r.position.y = baseY - 0.04 * b; }
  else if (id === 'r_booyah') { const j = a(s(k * 4)); r.position.y = baseY + j * 0.55; r.rotation.x = -0.28 * j; r.rotation.z = s(k * 8) * 0.06; }
  else if (id === 'r_dash') { r.rotation.x = 0.38; r.position.y = baseY + a(s(k * 15)) * 0.09; r.rotation.z = s(k * 15) * 0.07; r.position.z = s(k * 2) * 0.12; }
  else if (id === 'r_tornado') { r.rotation.y += k * 9; r.position.y = baseY + Math.min(k, 1) * 0.12 + a(s(k * 3)) * 0.1; }
  else if (id === 'r_shimmy') { r.rotation.z = s(k * 18) * 0.22; r.rotation.y += s(k * 9) * 0.35; r.position.y = baseY + a(s(k * 9)) * 0.06; }
  else if (id === 'throne') { // sit on a golden throne: it spins in, then the king sways and waves
    r.userData.sit = 1;
    const spin = k < 1 ? (1 - (1 - k) ** 3) * Math.PI * 2 : 0;
    r.rotation.y += spin + (k >= 1 ? s(k * 1.1) * 0.35 : 0);
    r.position.y = baseY + (k < 1 ? s(k * Math.PI) * 0.25 : 0);
    r.rotation.x = k >= 1 ? -0.05 + s(k * 2) * 0.03 : 0;
  }
  else if (parsePassEmote(id)) posePass(r, themeOf(parsePassEmote(id)).fx, k, baseY);
  else if (id === 'r_trophy') { const t = (k % 1.1) / 1.1; r.position.y = baseY + s(t * Math.PI) * 0.8; r.rotation.x = -0.18 * s(t * Math.PI); r.rotation.y += s(k * 2.5) * 0.5; }
}

// Elite Pass season emotes: one body animation per season theme (the particle effect is in client/js/game/emoteFx.js).
function posePass(r, fx, k, baseY) {
  const s = Math.sin, a = Math.abs;
  const ease = Math.min(k / 0.6, 1);
  if (fx === 'tiranga') { r.rotation.x = -0.12 * ease; r.rotation.y += s(k * 1.6) * 0.4; r.position.y = baseY + a(s(k * 3)) * 0.12; }
  else if (fx === 'neon') { const t = (k % 1.5) / 1.5; r.rotation.y += t * Math.PI * 2; r.rotation.z = s(t * Math.PI * 2) * 0.3; r.position.y = baseY + s(t * Math.PI) * 0.25; }
  else if (fx === 'fire') { const t = (k % 1.4) / 1.4; r.rotation.x = -0.45 * s(t * Math.PI); r.position.y = baseY + a(s(t * Math.PI)) * 0.1; }
  else if (fx === 'frost') { const t = (k % 1.2) / 1.2; r.position.y = baseY + (t < 0.4 ? s((t / 0.4) * Math.PI) * 0.5 : 0); r.rotation.x = t < 0.4 ? -0.12 : 0.1 * s(t * 12); }
  else if (fx === 'sand') { r.rotation.y += k * 6; r.rotation.z = s(k * 3) * 0.2; r.position.y = baseY + a(s(k * 2)) * 0.15; }
  else if (fx === 'cyber') { const st = Math.floor(k * 10); r.rotation.y += s(st * 7.3) * 0.9; r.rotation.z = s(st * 3.1) * 0.25; r.position.y = baseY + a(s(st * 2.3)) * 0.2; }
  else if (fx === 'leaf') { const t = (k % 1) / 1; r.rotation.x = -0.35 * s(t * Math.PI * 2) ** 2; r.position.y = baseY + a(s(t * Math.PI * 2)) * 0.08; r.rotation.z = s(k * 5) * 0.06; }
  else if (fx === 'thunder') { const t = (k % 1.6) / 1.6; r.position.y = baseY + (t < 0.55 ? s((t / 0.55) * Math.PI) * 1.0 : 0); r.rotation.x = t < 0.55 ? -0.2 : 0.3 * Math.exp(-(t - 0.55) * 6); }
  else if (fx === 'shadow') { r.rotation.y += k * 8; r.position.y = baseY - 0.12 + a(s(k * 4)) * 0.2; r.rotation.x = 0.25; }
  else if (fx === 'gold') { r.rotation.y += s(k * 1.2) * 0.6; r.rotation.x = -0.08; r.position.y = baseY + a(s(k * 2.4)) * 0.15; }
  else if (fx === 'toxic') { r.rotation.z = s(k * 5) * 0.18; r.position.y = baseY - 0.1 + a(s(k * 5)) * 0.15; r.rotation.y += s(k * 2.5) * 0.4; }
  else if (fx === 'divine') { r.position.y = baseY + Math.min(k, 1.2) * 0.7 + s(k * 2.2) * 0.1; r.rotation.y += k * 0.9; r.rotation.z = s(k * 1.4) * 0.1; }
  else if (fx === 'pharaoh') { r.rotation.y += s(k * 2) * 0.7; r.rotation.x = -0.1; r.position.y = baseY + a(s(k * 2)) * 0.08; }
  else if (fx === 'abyss') { const t = (k % 2) / 2; r.position.y = baseY + s(t * Math.PI) * 0.45; r.rotation.y += t * Math.PI * 4; r.rotation.x = -0.15 * s(t * Math.PI); }
  else if (fx === 'galaxy') { r.position.y = baseY + Math.min(k, 1) * 0.55 + s(k * 2) * 0.12; r.rotation.y += k * 1.2; r.rotation.z = s(k * 1.5) * 0.15; }
}
